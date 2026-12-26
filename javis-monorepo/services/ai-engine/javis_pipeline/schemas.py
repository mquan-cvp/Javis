"""
Frozen Data Contracts (PROMPT 09) across Javis Modules M1 -> M7.
Every message carries `trace_id` for end-to-end latency profiling & error attribution.
"""
from __future__ import annotations

from typing import Any, Dict, List, Literal, Optional, Tuple
from pydantic import BaseModel, Field


class RawPoint(BaseModel):
    x: float
    y: float
    t: Optional[float] = None  # timestamp in ms
    p: Optional[float] = None  # pressure 0..1


class RawStroke(BaseModel):
    id: str
    points: List[RawPoint]
    color: str = "#111827"
    width: float = 3.0


class BBox(BaseModel):
    x0: float
    y0: float
    x1: float
    y1: float

    @property
    def width(self) -> float:
        return max(0.0, self.x1 - self.x0)

    @property
    def height(self) -> float:
        return max(0.0, self.y1 - self.y0)


# --- M2 Output ---
class GestureResult(BaseModel):
    trace_id: str
    gesture_id: str
    stroke_id: str
    is_circle_gesture: bool
    gesture_type: Literal["CIRCLE_SELECT", "SEMI_CIRCLE_SELECT", "NONE"] = "NONE"
    polygon: List[Tuple[float, float]] = Field(default_factory=list)
    bbox: BBox
    gesture_confidence: float = 0.0
    closure_ratio: float = 1.0
    turning_angle_deg: float = 0.0
    compactness: float = 0.0
    reason: str = ""
    timestamp: float
    latency_ms: float = 0.0


# --- M3 Output ---
class ROIExtractionResult(BaseModel):
    trace_id: str
    gesture_id: str
    roi_bbox: BBox
    polygon: List[Tuple[float, float]]
    raw_strokes: List[RawStroke] = Field(default_factory=list)
    enclosed_stroke_ids: List[str] = Field(default_factory=list)
    stroke_count: int = 0
    is_empty_region: bool = True
    extracted_text: str = ""
    extracted_latex: str = ""
    detected_shape: Optional[str] = None
    local_template_id: Optional[str] = None
    local_confidence: float = 0.0
    latency_ms: float = 0.0


# --- M4 Output ---
ContentCategory = Literal[
    "MATH_FORMULA",
    "PHYSICS_FORMULA",
    "CHEMISTRY_FORMULA",
    "GEOMETRY",
    "GRAPH",
    "DIAGRAM",
    "BIOLOGY_ILLUSTRATION",
    "TECHNOLOGY_CONTENT",
    "PLAIN_TEXT",
    "UNKNOWN",
]

SubjectName = Literal["MATH", "PHYSICS", "CHEMISTRY", "BIOLOGY", "TECHNOLOGY", "GENERAL"]


class ContentClassificationResult(BaseModel):
    trace_id: str
    content_category: ContentCategory
    subject_candidates: List[SubjectName] = Field(default_factory=list)
    extracted_latex: str = ""
    extracted_text: str = ""
    detected_shape: Optional[str] = None
    classification_confidence: float = 0.0
    disambiguation_note: str = ""
    latency_ms: float = 0.0


# --- M5-Part1 Output ---
SuitabilityLabel = Literal["SUITABLE", "BORDERLINE", "NOT_SUITABLE", "UNCERTAIN"]


class SuitabilityResult(BaseModel):
    trace_id: str
    suitability_label: SuitabilityLabel
    visualization_suitability_score: float = 0.0
    pedagogical_reasons: List[str] = Field(default_factory=list)
    rejected_rule: Optional[str] = None
    latency_ms: float = 0.0


# --- M5-Part2 Output ---
class MatchedModel(BaseModel):
    model_id: str
    title: str
    subject: SubjectName
    render_type: Literal["JAVIS_PRESET", "JAVIS_GRAPH", "JAVIS_GEO_SOLID", "JAVIS_CHEM", "JAVIS_PHYS", "JAVIS_BIO"]
    template_id: str
    match_confidence: float
    match_tier: Literal["TIER1_SYMBOLIC", "TIER2_SEMANTIC", "TIER3_LOCAL_HINT"]
    extracted_params: Dict[str, Any] = Field(default_factory=dict)
    expression: Optional[str] = None


class ModelMatchingResult(BaseModel):
    trace_id: str
    status: Literal["MATCHED", "NO_MODEL_FOUND"]
    matched_models: List[MatchedModel] = Field(default_factory=list)
    top_confidence: float = 0.0
    extracted_params: Dict[str, Any] = Field(default_factory=dict)
    latency_ms: float = 0.0


# --- M6 Output (Event sent to M7) ---
DecisionAction = Literal[
    "SHOW_BADGE",
    "NO_SUGGESTION",
    "WAIT_FOR_MORE_INFORMATION",
    "CANCEL_SUGGESTION",
]

FSMState = Literal[
    "IDLE",
    "EVALUATING",
    "SUGGESTED",
    "CONFIRMED",
    "DISMISSED",
    "EXPIRED",
    "CANCELLED",
]


class M6DecisionEvent(BaseModel):
    trace_id: str
    suggestion_id: str
    gesture_id: str
    decision: DecisionAction
    fsm_state: FSMState
    reason: str
    roi_bbox: BBox
    content_category: ContentCategory
    suitability_label: SuitabilityLabel
    extracted_label: str = ""
    candidates: List[MatchedModel] = Field(default_factory=list)
    auto_dismiss_ms: int = 12000
    latency_breakdown_ms: Dict[str, float] = Field(default_factory=dict)
    total_latency_ms: float = 0.0
    timestamp: float


# --- API Request / Feedback Models ---
class PipelineEvaluateRequest(BaseModel):
    trace_id: Optional[str] = None
    gesture_id: Optional[str] = None
    channel: str = "default"
    gesture_confidence: float = 0.9
    roi_bbox: BBox
    polygon: List[Tuple[float, float]] = Field(default_factory=list)
    is_empty_region: bool = False
    stroke_count: int = 1
    extracted_text: str = ""
    extracted_latex: str = ""
    detected_shape: Optional[str] = None
    local_template_id: Optional[str] = None
    local_confidence: float = 0.0
    roi_image_base64: Optional[str] = None
    m2_latency_ms: float = 0.0
    m3_latency_ms: float = 0.0


class TeacherFeedbackRequest(BaseModel):
    channel: str = "default"
    suggestion_id: str
    action: Literal["CONFIRMED", "DISMISSED", "EXPIRED", "CANCELLED"]
    model_id: Optional[str] = None
    roi_bbox: Optional[BBox] = None
