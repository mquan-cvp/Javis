"""
Router: /api/v1/javis/pipeline/* (PROMPT 09 Integration API)
Exposes M4 -> M5 -> M6 evaluation, M7 -> M6 teacher feedback, and M5 STEM Model Registry.
"""
from __future__ import annotations

import asyncio
from typing import Any, Dict

from fastapi import APIRouter

from javis_pipeline.m5_matching import STEM_MODEL_REGISTRY
from javis_pipeline.m6_decision import global_decision_engine
from javis_pipeline.pipeline import run_evaluation_pipeline
from javis_pipeline.schemas import (
    M6DecisionEvent,
    PipelineEvaluateRequest,
    TeacherFeedbackRequest,
)

router = APIRouter(prefix="/api/v1/javis/pipeline", tags=["Javis Pipeline M1-M7"])


@router.post("/evaluate", response_model=M6DecisionEvent)
async def evaluate_roi(req: PipelineEvaluateRequest) -> M6DecisionEvent:
    """Evaluates extracted ROI content through Optional Vision OCR -> M4 -> M5 -> M6 without blocking WS relay."""
    return await asyncio.to_thread(run_evaluation_pipeline, req, global_decision_engine)


@router.post("/feedback")
def record_teacher_feedback(req: TeacherFeedbackRequest) -> Dict[str, Any]:
    """Records teacher interaction (CONFIRMED / DISMISSED / EXPIRED / CANCELLED) back into M6 FSM."""
    next_state = global_decision_engine.record_feedback(
        channel=req.channel,
        suggestion_id=req.suggestion_id,
        action=req.action,
        model_id=req.model_id,
        roi_bbox=req.roi_bbox,
    )
    return {"ok": True, "suggestion_id": req.suggestion_id, "fsm_state": next_state}


@router.get("/registry")
def get_stem_registry() -> Dict[str, Any]:
    """Returns the 20 curated MVP STEM models registered in M5."""
    return {"count": len(STEM_MODEL_REGISTRY), "models": STEM_MODEL_REGISTRY}
