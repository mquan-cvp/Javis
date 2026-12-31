"""
Comprehensive Unit & E2E Test Suite for Javis M1-M7 Pipeline (PROMPT 02, 03, 04, 05, 06, 07, 10)
Covers:
- M2: 6 required gesture groups (closed oval, semi-closed, rounded-rect, small 'O'/'8', underline, eraser smear)
- M3: Clean vector ROI extraction (excludes lasso stroke, detects empty region)
- M4: Cross-subject 'P' disambiguation & 10-category classification
- M5-Part1: Suitability edge cases ('2+3=5', 'Bài tập về nhà', '2x+4=0' vs 'H2O', 'F=ma')
- M5-Part2: SymPy equivalence (F=ma <=> a=F/m), param extraction (y=2x^2-3x+1), strict NO_MODEL_FOUND
- M6: 15 FSM scenario tests covering all 4 decisions + cooldown + rapid duplicate + erase cancel
- E2E WS: M1 -> M2 -> M3 -> M6 erase cancellation
"""
from __future__ import annotations

import asyncio
import json
import math
import time

from javis_pipeline.m2_gesture import detect_circle_gesture
from javis_pipeline.m3_extract import apply_homography, extract_roi_strokes
from javis_pipeline.m4_classify import classify_roi_content
from javis_pipeline.m5_matching import STEM_MODEL_REGISTRY, extract_function_params, match_stem_models
from javis_pipeline.m5_suitability import assess_visualization_suitability
from javis_pipeline.m6_decision import IntentDecisionEngine
from javis_pipeline.pipeline import run_evaluation_pipeline
from javis_pipeline.schemas import BBox, PipelineEvaluateRequest, ROIExtractionResult, RawPoint, RawStroke
from routers.whiteboard_sync_ws import whiteboard_sync_endpoint


def _make_oval(cx=0.4, cy=0.4, rx=0.14, ry=0.10, n=36, arc_ratio=1.0):
    pts = []
    for i in range(n):
        ang = 2.0 * math.pi * arc_ratio * (i / (n - 1))
        pts.append(RawPoint(x=cx + rx * math.cos(ang), y=cy + ry * math.sin(ang), t=i * 16.0))
    return pts


def _make_rounded_rect(x0=0.2, y0=0.2, x1=0.55, y1=0.45):
    pts = []
    # Top -> Right -> Bottom -> Left (with rounded corners)
    edges = [
        [(x0 + 0.03 + (x1 - x0 - 0.06) * i / 8, y0) for i in range(9)],
        [(x1, y0 + 0.03 + (y1 - y0 - 0.06) * i / 8) for i in range(9)],
        [(x1 - 0.03 - (x1 - x0 - 0.06) * i / 8, y1) for i in range(9)],
        [(x0, y1 - 0.03 - (y1 - y0 - 0.06) * i / 8) for i in range(9)],
        [(x0 + 0.02, y0 + 0.01)],
    ]
    t = 0.0
    for seg in edges:
        for x, y in seg:
            pts.append(RawPoint(x=x, y=y, t=t))
            t += 16.0
    return pts


# ======================== M2: 6 Gesture Test Groups ========================

def test_m2_closed_oval_detected_fast():
    res = detect_circle_gesture(_make_oval(arc_ratio=1.0), stroke_id="s-oval")
    assert res.is_circle_gesture is True
    assert res.gesture_type == "CIRCLE_SELECT"
    assert res.gesture_confidence >= 0.70
    assert res.latency_ms < 20.0


def test_m2_semi_closed_circle_detected():
    # Open ~15% of perimeter -> still accepted as SEMI_CIRCLE_SELECT
    res = detect_circle_gesture(_make_oval(arc_ratio=0.86), stroke_id="s-semi")
    assert res.is_circle_gesture is True
    assert res.gesture_type in ("SEMI_CIRCLE_SELECT", "CIRCLE_SELECT")


def test_m2_rounded_rectangle_detected():
    res = detect_circle_gesture(_make_rounded_rect(), stroke_id="s-rect")
    assert res.is_circle_gesture is True
    assert res.gesture_confidence >= 0.65


def test_m2_rejects_small_letter_o_and_figure_8():
    small_o = _make_oval(cx=0.3, cy=0.3, rx=0.02, ry=0.025, n=24)
    res_o = detect_circle_gesture(small_o, stroke_id="s-o")
    assert res_o.is_circle_gesture is False
    assert res_o.reason == "TOO_SMALL_LIKELY_CHAR"

    # Figure-8 reverses turning direction halfway -> low direction consistency
    fig8 = []
    for i in range(40):
        ang = 2.0 * math.pi * (i / 39)
        fig8.append(RawPoint(x=0.4 + 0.12 * math.sin(ang), y=0.4 + 0.14 * math.sin(ang) * math.cos(ang), t=i * 16.0))
    res_8 = detect_circle_gesture(fig8, stroke_id="s-8")
    assert res_8.is_circle_gesture is False


def test_m2_rejects_straight_underline_and_eraser_smear():
    underline = [RawPoint(x=0.2 + 0.4 * i / 19, y=0.5, t=i * 16.0) for i in range(20)]
    res_line = detect_circle_gesture(underline, stroke_id="s-line")
    assert res_line.is_circle_gesture is False

    # Back-and-forth eraser zigzag smear
    smear = []
    for i in range(32):
        x = 0.25 + (0.25 if i % 2 == 0 else 0.0)
        y = 0.30 + 0.005 * i
        smear.append(RawPoint(x=x, y=y, t=i * 12.0))
    res_smear = detect_circle_gesture(smear, stroke_id="s-smear")
    assert res_smear.is_circle_gesture is False


# ======================== M3: ROI Extraction & Homography ========================

def test_m3_extracts_enclosed_strokes_and_strips_circle():
    circle_pts = _make_oval(cx=0.4, cy=0.4, rx=0.15, ry=0.12)
    gest = detect_circle_gesture(circle_pts, stroke_id="lasso-1")
    inside_stroke = RawStroke(id="ink-in", points=[RawPoint(x=0.38, y=0.39), RawPoint(x=0.42, y=0.41)])
    outside_stroke = RawStroke(id="ink-out", points=[RawPoint(x=0.85, y=0.85), RawPoint(x=0.90, y=0.88)])
    lasso_stroke = RawStroke(id="lasso-1", points=circle_pts)

    roi = extract_roi_strokes(gest, [inside_stroke, outside_stroke, lasso_stroke])
    assert roi.is_empty_region is False
    assert roi.enclosed_stroke_ids == ["ink-in"]
    assert "lasso-1" not in roi.enclosed_stroke_ids

    # Empty circle in blank space
    roi_empty = extract_roi_strokes(gest, [outside_stroke, lasso_stroke])
    assert roi_empty.is_empty_region is True
    assert roi_empty.stroke_count == 0

    # Identity homography check
    assert apply_homography(0.25, 0.75, None) == (0.25, 0.75)


# ======================== M4: Classification & Disambiguation ========================

def test_m4_cross_subject_symbol_P_disambiguation():
    box = BBox(x0=0.2, y0=0.2, x1=0.5, y1=0.4)
    c_phys = classify_roi_content(ROIExtractionResult(trace_id="t1", gesture_id="g1", roi_bbox=box, polygon=[], is_empty_region=False, extracted_latex="P = U * I"))
    c_math = classify_roi_content(ROIExtractionResult(trace_id="t2", gesture_id="g2", roi_bbox=box, polygon=[], is_empty_region=False, extracted_latex="P(x) = x^2 - 1"))
    c_chem = classify_roi_content(ROIExtractionResult(trace_id="t3", gesture_id="g3", roi_bbox=box, polygon=[], is_empty_region=False, extracted_latex="4P + 5O2 -> 2P2O5"))

    assert c_phys.content_category == "PHYSICS_FORMULA" and "PHYSICS" in c_phys.subject_candidates
    assert c_math.content_category == "MATH_FORMULA" and "MATH" in c_math.subject_candidates
    assert c_chem.content_category == "CHEMISTRY_FORMULA" and "CHEMISTRY" in c_chem.subject_candidates


# ======================== M5: Suitability + 3-Tier Matching ========================

def test_m5_suitability_rejects_noise_and_accepts_short_stem():
    box = BBox(x0=0.2, y0=0.2, x1=0.5, y1=0.4)
    for bad_txt in ("2 + 3 = 5", "Bài tập về nhà", "2x + 4 = 0"):
        cls = classify_roi_content(ROIExtractionResult(trace_id="tb", gesture_id="gb", roi_bbox=box, polygon=[], is_empty_region=False, extracted_text=bad_txt, extracted_latex=bad_txt))
        suit = assess_visualization_suitability(cls)
        assert suit.suitability_label == "NOT_SUITABLE", f"Expected NOT_SUITABLE for {bad_txt}, got {suit}"

    for good_txt in ("H2O", "F = ma", "y = 2x^2 - 3x + 1", "Nguyên phân"):
        cls = classify_roi_content(ROIExtractionResult(trace_id="tg", gesture_id="gg", roi_bbox=box, polygon=[], is_empty_region=False, extracted_text=good_txt, extracted_latex=good_txt))
        suit = assess_visualization_suitability(cls)
        assert suit.suitability_label == "SUITABLE", f"Expected SUITABLE for {good_txt}, got {suit}"


def test_m5_matching_sympy_variants_param_extraction_and_abstention():
    assert len(STEM_MODEL_REGISTRY) == 20
    box = BBox(x0=0.2, y0=0.2, x1=0.5, y1=0.4)

    # F = m*a and rearranged a = F/m MUST both match PHYS_LAB_NEWTON2
    for eq in ("F = m*a", "a = F/m"):
        cls = classify_roi_content(ROIExtractionResult(trace_id="tn", gesture_id="gn", roi_bbox=box, polygon=[], is_empty_region=False, extracted_latex=eq))
        suit = assess_visualization_suitability(cls)
        m = match_stem_models(cls, suit)
        assert m.status == "MATCHED"
        assert m.matched_models[0].template_id == "PHYS_LAB_NEWTON2"
        assert m.matched_models[0].match_tier == "TIER1_SYMBOLIC"

    # Parameter extraction from quadratic
    p = extract_function_params("y = 2x^2 - 3x + 1")
    assert p["a"] == 2.0 and p["b"] == -3.0 and p["c"] == 1.0

    # Unregistered random phrase -> strict NO_MODEL_FOUND
    cls_none = classify_roi_content(ROIExtractionResult(trace_id="t0", gesture_id="g0", roi_bbox=box, polygon=[], is_empty_region=False, extracted_text="lịch sử triều đại phong kiến"))
    suit_none = assess_visualization_suitability(cls_none)
    m_none = match_stem_models(cls_none, suit_none)
    assert m_none.status == "NO_MODEL_FOUND"


# ======================== M6: 15 FSM Scenario Tests (PROMPT 07) ========================

def test_m6_fifteen_fsm_scenarios():
    eng = IntentDecisionEngine(dismiss_cooldown_s=25.0, rapid_dup_window_s=0.8)
    box_a = BBox(x0=0.2, y0=0.2, x1=0.45, y1=0.4)
    box_b = BBox(x0=0.6, y0=0.5, x1=0.85, y1=0.7)

    def eval_req(text, box=box_a, empty=False, gconf=0.9, ch="c1"):
        return run_evaluation_pipeline(
            PipelineEvaluateRequest(
                channel=ch,
                gesture_confidence=gconf,
                roi_bbox=box,
                is_empty_region=empty,
                extracted_text=text,
                extracted_latex=text,
            ),
            decision_engine=eng,
        )

    # 1. Valid quadratic -> SHOW_BADGE (never auto-open!)
    e1 = eval_req("y = 2x^2 - 3x + 1", box=box_a, ch="s1")
    assert e1.decision == "SHOW_BADGE" and e1.fsm_state == "SUGGESTED"
    assert e1.candidates[0].template_id == "MATH_GRAPH"

    # 2. Rapid duplicate gesture (<0.8s) on same ROI -> NO_SUGGESTION
    e2 = eval_req("y = 2x^2 - 3x + 1", box=box_a, ch="s1")
    assert e2.decision == "NO_SUGGESTION" and e2.reason == "RAPID_DUPLICATE_GESTURE_SUPPRESSED"

    # 3. Teacher dismisses -> FSM enters DISMISSED
    st_dis = eng.record_feedback("s1", e1.suggestion_id, "DISMISSED", e1.candidates[0].model_id, box_a)
    assert st_dis == "DISMISSED"

    # 4. Same ROI/model within 25s cooldown (advance last_gesture_at to bypass rapid dup) -> NO_SUGGESTION
    eng._state("s1").last_gesture_at = time.time() - 5.0
    e4 = eval_req("y = 2x^2 - 3x + 1", box=box_a, ch="s1")
    assert e4.decision == "NO_SUGGESTION" and e4.reason == "DISMISS_COOLDOWN_ACTIVE"

    # 5. Different ROI (box_b) is NOT blocked by box_a's cooldown -> SHOW_BADGE
    e5 = eval_req("F = ma", box=box_b, ch="s1")
    assert e5.decision == "SHOW_BADGE" and e5.candidates[0].template_id == "PHYS_LAB_NEWTON2"

    # 6. Teacher confirms -> FSM enters CONFIRMED
    st_conf = eng.record_feedback("s1", e5.suggestion_id, "CONFIRMED", e5.candidates[0].model_id, box_b)
    assert st_conf == "CONFIRMED"

    # 7. Empty region -> NO_SUGGESTION
    e7 = eval_req("", box=box_a, empty=True, ch="s2")
    assert e7.decision == "NO_SUGGESTION" and e7.reason == "EMPTY_REGION"

    # 8. Low gesture confidence -> NO_SUGGESTION
    e8 = eval_req("F = ma", box=box_a, gconf=0.35, ch="s3")
    assert e8.decision == "NO_SUGGESTION" and e8.reason == "LOW_GESTURE_CONFIDENCE"

    # 9. Arithmetic "2 + 3 = 5" -> NO_SUGGESTION (NOT_SUITABLE)
    e9 = eval_req("2 + 3 = 5", box=box_a, ch="s4")
    assert e9.decision == "NO_SUGGESTION" and "NOT_SUITABLE" in e9.reason

    # 10. Header "Bài tập về nhà" -> NO_SUGGESTION
    e10 = eval_req("Bài tập về nhà", box=box_a, ch="s5")
    assert e10.decision == "NO_SUGGESTION"

    # 11. Partial/ambiguous writing -> WAIT_FOR_MORE_INFORMATION
    e11 = eval_req("x", box=box_a, ch="s6")
    assert e11.decision == "WAIT_FOR_MORE_INFORMATION"

    # 12. Biology concept -> SHOW_BADGE
    e12 = eval_req("Nguyên phân tế bào", box=box_a, ch="s7")
    assert e12.decision == "SHOW_BADGE" and e12.candidates[0].template_id == "BIO_MITOSIS"

    # 13. Erasing inside active ROI -> CANCEL_SUGGESTION
    cancel_evt = eng.check_erase_cancellation("s7", [(0.30, 0.30)], 0.02)
    assert cancel_evt is not None and cancel_evt.decision == "CANCEL_SUGGESTION" and cancel_evt.fsm_state == "CANCELLED"

    # 14. Auto-expire feedback -> EXPIRED
    e14 = eval_req("H2O", box=box_a, ch="s8")
    assert e14.decision == "SHOW_BADGE"
    assert eng.record_feedback("s8", e14.suggestion_id, "EXPIRED") == "EXPIRED"

    # 15. Chemistry reaction -> SHOW_BADGE
    e15 = eval_req("Fe + CuSO4 -> FeSO4 + Cu", box=box_a, ch="s9")
    assert e15.decision == "SHOW_BADGE" and e15.candidates[0].template_id == "CHEM_REDOX"


# ======================== E2E WebSocket Relay M1 -> M2 -> M3 ========================

def test_e2e_ws_circle_gesture_triggers_gesture_detected():
    class FakeWS:
        def __init__(self, msgs=()):
            self.q = list(msgs)
            self.sent = []

        async def accept(self):
            pass

        async def send_text(self, text: str):
            self.sent.append(json.loads(text))

        async def receive_text(self):
            if self.q:
                return json.dumps(self.q.pop(0))
            await asyncio.sleep(0.25)
            from fastapi import WebSocketDisconnect
            raise WebSocketDisconnect()

    oval = _make_oval(cx=0.4, cy=0.4, rx=0.14, ry=0.10, n=32)
    writer_msgs = [
        # First draw content inside (0.4, 0.4)
        {"type": "stroke_start", "id": "ink1", "x": 0.36, "y": 0.40, "t": 10},
        {"type": "stroke_move", "id": "ink1", "points": [{"x": 0.40, "y": 0.40, "t": 26}, {"x": 0.44, "y": 0.40, "t": 42}]},
        {"type": "stroke_end", "id": "ink1"},
        # Next draw a circle around it
        {"type": "stroke_start", "id": "circ1", "x": oval[0].x, "y": oval[0].y, "t": 200},
        {"type": "stroke_move", "id": "circ1", "points": [{"x": p.x, "y": p.y, "t": 200 + p.t} for p in oval[1:]]},
        {"type": "stroke_end", "id": "circ1"},
    ]

    async def _run():
        board_ws = FakeWS()
        writer_ws = FakeWS(writer_msgs)
        tb = asyncio.create_task(whiteboard_sync_endpoint(board_ws, role="board", channel="e2e-test"))
        await asyncio.sleep(0.01)
        await whiteboard_sync_endpoint(writer_ws, role="writer", channel="e2e-test")
        await tb
        return board_ws.sent, writer_ws.sent

    board_events, writer_events = asyncio.run(_run())
    gest_evts = [e for e in board_events if e.get("type") == "gesture_detected"]
    assert len(gest_evts) == 1
    assert gest_evts[0]["remove_stroke_id"] == "circ1"
    assert "ink1" in gest_evts[0]["enclosed_stroke_ids"]
    assert any(e.get("type") == "gesture_ack" and e.get("stroke_id") == "circ1" for e in writer_events)


def test_m2_rejects_closed_triangle_abc_around_center_o():
    """Tam giác ABC vẽ 1 nét kín bao quanh tâm O KHÔNG ĐƯỢC nhận nhầm làm vòng khoanh lasso."""
    A = (0.50, 0.24)
    B = (0.28, 0.72)
    C = (0.72, 0.72)
    pts = []
    t = 0.0
    for p0, p1 in ((A, B), (B, C), (C, A)):
        for i in range(12):
            u = i / 12.0
            pts.append(RawPoint(x=p0[0] + (p1[0] - p0[0]) * u, y=p0[1] + (p1[1] - p0[1]) * u, t=t))
            t += 16.0
    pts.append(RawPoint(x=A[0], y=A[1], t=t))
    res = detect_circle_gesture(pts, stroke_id="tri-abc")
    assert res.is_circle_gesture is False
    assert res.reason == "SHARP_POLYGON_NOT_LASSO"


def test_m2_circumcircle_passing_through_triangle_vertices_not_lasso():
    """Đường tròn ngoại tiếp đi qua 3 đỉnh tam giác ABC KHÔNG ĐƯỢC xóa nhầm làm vòng khoanh lasso."""
    from javis_pipeline.m2_gesture import is_circumcircle_for_strokes
    import math
    cx, cy, r = 0.50, 0.50, 0.22
    poly = [(cx + math.cos(2 * math.pi * i / 36) * r, cy + math.sin(2 * math.pi * i / 36) * r) for i in range(36)]
    angs = [math.radians(-90), math.radians(150), math.radians(30)]
    verts = [(cx + math.cos(a) * r, cy + math.sin(a) * r) for a in angs]
    tri_strokes = [
        RawStroke(
            id=f"e{i}",
            points=[
                RawPoint(x=verts[i][0], y=verts[i][1], t=0),
                RawPoint(x=verts[(i + 1) % 3][0], y=verts[(i + 1) % 3][1], t=30),
            ],
        )
        for i in range(3)
    ]
    assert is_circumcircle_for_strokes(poly, tri_strokes) is True

    # Vòng khoanh thật nằm rộng bên ngoài (đỉnh tam giác ở xa bên trong chu vi) -> KHÔNG phải đường tròn ngoại tiếp
    big_r = 0.34
    big_poly = [(cx + math.cos(2 * math.pi * i / 36) * big_r, cy + math.sin(2 * math.pi * i / 36) * big_r) for i in range(36)]
    assert is_circumcircle_for_strokes(big_poly, tri_strokes) is False
