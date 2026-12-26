"""
Module M6: Intent Decision Engine (PROMPT 07)
Final gatekeeper implementing a deterministic Finite State Machine (FSM):
  States: IDLE -> EVALUATING -> SUGGESTED -> CONFIRMED / DISMISSED / EXPIRED / CANCELLED
  Outputs (strictly 4):
    - SHOW_BADGE
    - NO_SUGGESTION
    - WAIT_FOR_MORE_INFORMATION
    - CANCEL_SUGGESTION
Guarantees:
  - AI NEVER emits OPEN_MODEL automatically (teacher must tap the Passive Badge).
  - Cooldown / Suppression after teacher dismissal or duplicate rapid gestures (< 0.8s).
  - Cancels active suggestion cleanly if content inside the ROI is erased.
"""
from __future__ import annotations

import time
import uuid
from dataclasses import dataclass, field
from typing import Dict, List, Optional

from .schemas import (
    BBox,
    ContentClassificationResult,
    DecisionAction,
    FSMState,
    M6DecisionEvent,
    ModelMatchingResult,
    SuitabilityResult,
)


def bbox_iou(a: BBox, b: BBox) -> float:
    ix0, iy0 = max(a.x0, b.x0), max(a.y0, b.y0)
    ix1, iy1 = min(a.x1, b.x1), min(a.y1, b.y1)
    if ix1 <= ix0 or iy1 <= iy0:
        return 0.0
    inter = (ix1 - ix0) * (iy1 - iy0)
    area_a = a.width * a.height
    area_b = b.width * b.height
    union = area_a + area_b - inter
    return inter / union if union > 1e-9 else 0.0


@dataclass
class DismissRecord:
    model_id: str
    roi_bbox: BBox
    dismissed_at: float


@dataclass
class ChannelDecisionState:
    fsm_state: FSMState = "IDLE"
    active_suggestion_id: Optional[str] = None
    active_roi_bbox: Optional[BBox] = None
    active_model_id: Optional[str] = None
    last_gesture_at: float = 0.0
    last_gesture_bbox: Optional[BBox] = None
    dismiss_history: List[DismissRecord] = field(default_factory=list)


class IntentDecisionEngine:
    """
    Stateful M6 Policy & FSM Engine per board channel.
    """

    def __init__(
        self,
        dismiss_cooldown_s: float = 25.0,
        rapid_dup_window_s: float = 0.8,
        min_gesture_conf: float = 0.60,
        min_classify_conf: float = 0.55,
        min_match_conf: float = 0.60,
    ) -> None:
        self.dismiss_cooldown_s = dismiss_cooldown_s
        self.rapid_dup_window_s = rapid_dup_window_s
        self.min_gesture_conf = min_gesture_conf
        self.min_classify_conf = min_classify_conf
        self.min_match_conf = min_match_conf
        self._channels: Dict[str, ChannelDecisionState] = {}

    def _state(self, channel: str) -> ChannelDecisionState:
        return self._channels.setdefault(channel or "default", ChannelDecisionState())

    def _prune_cooldowns(self, st: ChannelDecisionState, now: float) -> None:
        st.dismiss_history = [
            rec for rec in st.dismiss_history if (now - rec.dismissed_at) < self.dismiss_cooldown_s
        ]

    def _is_suppressed(self, st: ChannelDecisionState, model_id: str, roi_bbox: BBox, now: float) -> bool:
        self._prune_cooldowns(st, now)
        for rec in st.dismiss_history:
            if rec.model_id == model_id and bbox_iou(rec.roi_bbox, roi_bbox) >= 0.35:
                return True
            if bbox_iou(rec.roi_bbox, roi_bbox) >= 0.55:
                return True
        return False

    def evaluate(
        self,
        channel: str,
        trace_id: str,
        gesture_id: str,
        gesture_confidence: float,
        roi_bbox: BBox,
        is_empty_region: bool,
        classification: ContentClassificationResult,
        suitability: SuitabilityResult,
        matching: ModelMatchingResult,
        latency_breakdown_ms: Optional[Dict[str, float]] = None,
        now: Optional[float] = None,
    ) -> M6DecisionEvent:
        t0 = time.perf_counter()
        ts = now if now is not None else time.time()
        st = self._state(channel)
        st.fsm_state = "EVALUATING"
        sid = f"sug-{uuid.uuid4().hex[:8]}"
        lat = dict(latency_breakdown_ms or {})
        label_preview = (classification.extracted_latex or classification.extracted_text or classification.detected_shape or "").strip()[:60]

        def emit(decision: DecisionAction, next_fsm: FSMState, reason: str, cands=None) -> M6DecisionEvent:
            st.fsm_state = next_fsm
            if decision == "SHOW_BADGE" and cands:
                st.active_suggestion_id = sid
                st.active_roi_bbox = roi_bbox
                st.active_model_id = cands[0].model_id
            elif decision in ("CANCEL_SUGGESTION", "NO_SUGGESTION") and next_fsm != "SUGGESTED":
                if decision == "CANCEL_SUGGESTION":
                    st.active_suggestion_id = None
                    st.active_roi_bbox = None
                    st.active_model_id = None
            lat["m6_ms"] = round((time.perf_counter() - t0) * 1000, 3)
            total_ms = round(sum(lat.values()), 3)
            return M6DecisionEvent(
                trace_id=trace_id,
                suggestion_id=sid,
                gesture_id=gesture_id,
                decision=decision,
                fsm_state=next_fsm,
                reason=reason,
                roi_bbox=roi_bbox,
                content_category=classification.content_category,
                suitability_label=suitability.suitability_label,
                extracted_label=label_preview,
                candidates=cands or [],
                latency_breakdown_ms=lat,
                total_latency_ms=total_ms,
                timestamp=ts,
            )

        # 1. Rapid duplicate gesture suppression (< 0.8s on overlapping region)
        if (
            st.last_gesture_bbox is not None
            and (ts - st.last_gesture_at) < self.rapid_dup_window_s
            and bbox_iou(st.last_gesture_bbox, roi_bbox) >= 0.40
        ):
            return emit("NO_SUGGESTION", st.fsm_state if st.active_suggestion_id else "IDLE", "RAPID_DUPLICATE_GESTURE_SUPPRESSED")

        st.last_gesture_at = ts
        st.last_gesture_bbox = roi_bbox

        # 2. Empty region -> never suggest
        if is_empty_region:
            return emit("NO_SUGGESTION", "IDLE", "EMPTY_REGION")

        # 3. Gesture confidence too low
        if gesture_confidence < self.min_gesture_conf:
            return emit("NO_SUGGESTION", "IDLE", "LOW_GESTURE_CONFIDENCE")

        # 4. Content explicitly NOT suitable for visualization
        if suitability.suitability_label == "NOT_SUITABLE":
            return emit("NO_SUGGESTION", "IDLE", f"NOT_SUITABLE:{suitability.rejected_rule or 'RUBRIC'}")

        # 5. Ambiguous / incomplete writing -> wait for more info rather than annoying teacher
        if suitability.suitability_label == "UNCERTAIN" or classification.classification_confidence < self.min_classify_conf:
            return emit("WAIT_FOR_MORE_INFORMATION", "IDLE", "UNCERTAIN_CONTENT_NEED_MORE_INFO")

        # 6. No matching STEM model found -> strict abstention
        if matching.status != "MATCHED" or not matching.matched_models:
            if suitability.suitability_label == "BORDERLINE":
                return emit("WAIT_FOR_MORE_INFORMATION", "IDLE", "BORDERLINE_NO_STRONG_MODEL")
            return emit("NO_SUGGESTION", "IDLE", "NO_MODEL_FOUND")

        top_model = matching.matched_models[0]

        # 7. Borderline suitability requires very strong model match (>= 0.85)
        required_match = 0.85 if suitability.suitability_label == "BORDERLINE" else self.min_match_conf
        if top_model.match_confidence < required_match:
            return emit("WAIT_FOR_MORE_INFORMATION", "IDLE", "MATCH_CONFIDENCE_BELOW_THRESHOLD")

        # 8. Anti-spam cooldown check if teacher recently dismissed this model/region
        if self._is_suppressed(st, top_model.model_id, roi_bbox, ts):
            return emit("NO_SUGGESTION", "IDLE", "DISMISS_COOLDOWN_ACTIVE")

        # 9. All gates passed -> emit Passive Badge (NEVER auto-open!)
        return emit("SHOW_BADGE", "SUGGESTED", "ALL_GATES_PASSED", cands=matching.matched_models)

    def record_feedback(
        self,
        channel: str,
        suggestion_id: str,
        action: str,
        model_id: Optional[str] = None,
        roi_bbox: Optional[BBox] = None,
        now: Optional[float] = None,
    ) -> FSMState:
        ts = now if now is not None else time.time()
        st = self._state(channel)
        if action == "CONFIRMED":
            st.fsm_state = "CONFIRMED"
        elif action == "DISMISSED":
            st.fsm_state = "DISMISSED"
            mid = model_id or st.active_model_id or ""
            box = roi_bbox or st.active_roi_bbox or BBox(x0=0.0, y0=0.0, x1=0.0, y1=0.0)
            st.dismiss_history.append(DismissRecord(model_id=mid, roi_bbox=box, dismissed_at=ts))
        elif action == "EXPIRED":
            st.fsm_state = "EXPIRED"
        elif action == "CANCELLED":
            st.fsm_state = "CANCELLED"

        if st.active_suggestion_id == suggestion_id or action in ("CONFIRMED", "DISMISSED", "EXPIRED", "CANCELLED"):
            st.active_suggestion_id = None
            st.active_roi_bbox = None
            st.active_model_id = None
        return st.fsm_state

    def check_erase_cancellation(self, channel: str, erase_points: List[tuple], erase_r: float) -> Optional[M6DecisionEvent]:
        """If teacher erases content inside an active suggestion's ROI, emit CANCEL_SUGGESTION."""
        st = self._state(channel)
        if st.fsm_state != "SUGGESTED" or not st.active_suggestion_id or not st.active_roi_bbox:
            return None
        box = st.active_roi_bbox
        hit = any(
            (box.x0 - erase_r) <= px <= (box.x1 + erase_r) and (box.y0 - erase_r) <= py <= (box.y1 + erase_r)
            for px, py in erase_points
        )
        if not hit:
            return None
        old_id = st.active_suggestion_id
        st.fsm_state = "CANCELLED"
        st.active_suggestion_id = None
        st.active_roi_bbox = None
        st.active_model_id = None
        return M6DecisionEvent(
            trace_id=f"cancel-{uuid.uuid4().hex[:8]}",
            suggestion_id=old_id,
            gesture_id="",
            decision="CANCEL_SUGGESTION",
            fsm_state="CANCELLED",
            reason="ROI_CONTENT_ERASED",
            roi_bbox=box,
            content_category="UNKNOWN",
            suitability_label="NOT_SUITABLE",
            timestamp=time.time(),
        )


# Global singleton decision engine instance for FastAPI runtime
global_decision_engine = IntentDecisionEngine()
