"""
Javis Pipeline Orchestrator (Optional Gemini Vision OCR -> M4 -> M5-Part1 -> M5-Part2 -> M6)
Provides structured `trace_id` logging, latency breakdown, and graceful degradation.
"""
from __future__ import annotations

import base64
from collections import OrderedDict
import hashlib
import io
import os
import threading
import time
import uuid
from typing import Dict, Optional, Tuple

from .m4_classify import classify_roi_content
from .m5_matching import match_stem_models
from .m5_suitability import assess_visualization_suitability
from .m6_decision import IntentDecisionEngine, global_decision_engine
from .schemas import M6DecisionEvent, PipelineEvaluateRequest, ROIExtractionResult

_OCR_CACHE_MAX = 128
_OCR_CACHE: "OrderedDict[str, Tuple[str, str, float]]" = OrderedDict()
_OCR_CACHE_LOCK = threading.Lock()
_LOCAL_OCR_MIN_CONF = float(os.getenv("JAVIS_LOCAL_OCR_MIN_CONF", "0.72"))


def _ocr_cache_get(key: str) -> Optional[Tuple[str, str, float]]:
    with _OCR_CACHE_LOCK:
        hit = _OCR_CACHE.get(key)
        if hit is not None:
            _OCR_CACHE.move_to_end(key)
            return hit
    return None


def _ocr_cache_put(key: str, val: Tuple[str, str, float]) -> None:
    with _OCR_CACHE_LOCK:
        _OCR_CACHE[key] = val
        _OCR_CACHE.move_to_end(key)
        while len(_OCR_CACHE) > _OCR_CACHE_MAX:
            _OCR_CACHE.popitem(last=False)


def _try_local_rapidocr(img_bytes: bytes) -> Optional[Tuple[str, float]]:
    """
    Ultra-fast local ONNX OCR via `ocr_engine.RAPIDOCR_ENGINE` (~50-180ms on CPU, zero network latency).
    Downscales large crops to <= 512px before inference.
    """
    try:
        from ocr_engine import RAPIDOCR_ENGINE
    except Exception:
        return None
    if RAPIDOCR_ENGINE is None:
        return None
    try:
        import numpy as np
        from PIL import Image

        im = Image.open(io.BytesIO(img_bytes)).convert("RGB")
        w, h = im.size
        max_side = max(w, h)
        if max_side > 512:
            scale = 512.0 / max_side
            im = im.resize((max(1, round(w * scale)), max(1, round(h * scale))), Image.BILINEAR)
        arr = np.asarray(im)
        result, _ = RAPIDOCR_ENGINE(arr, use_cls=False)
        if not result:
            return None
        texts = []
        confs = []
        for item in result:
            if isinstance(item, (list, tuple)) and len(item) >= 3:
                t = str(item[1] or "").strip()
                if t:
                    texts.append(t)
                    try:
                        confs.append(float(item[2]))
                    except (TypeError, ValueError):
                        confs.append(0.75)
        if not texts:
            return None
        joined = " ".join(texts).strip()
        avg_conf = sum(confs) / len(confs) if confs else 0.75
        return joined, avg_conf
    except Exception:
        return None


def _decode_data_url(raw_b64: str) -> Optional[bytes]:
    if not raw_b64:
        return None
    s = raw_b64.strip()
    if "," in s and s.lower().startswith("data:"):
        s = s.split(",", 1)[1]
    if not s or s == "mock":
        return None
    try:
        data = base64.b64decode(s, validate=False)
        return data if len(data) >= 64 else None
    except Exception:
        return None


def _run_vision_ocr_if_needed(
    req: PipelineEvaluateRequest,
) -> Tuple[str, str, float, float]:
    """
    Falls back to Javis's built-in Gemini Vision recognizer (`routers.recognize_ink`)
    when an ROI crop image is provided and offline recognition did not produce a
    confident STEM template match (e.g., handwritten Vietnamese like "ném xiên").
    Returns (text, latex, confidence, ocr_ms).
    """
    text = (req.extracted_text or "").strip()
    latex = (req.extracted_latex or "").strip()
    conf = float(req.local_confidence or 0.0)

    # Fast local path: already matched a confident instant blueprint or no crop image supplied
    if not req.roi_image_base64 or (req.local_template_id and conf >= 0.85):
        return text, latex, conf, 0.0

    img_bytes = _decode_data_url(req.roi_image_base64)
    if not img_bytes:
        return text, latex, conf, 0.0

    # Tier 0: Exact image hash cache (< 2ms)
    cache_key = hashlib.sha1(img_bytes).hexdigest()
    cached = _ocr_cache_get(cache_key)
    if cached is not None:
        c_text, c_latex, c_conf = cached
        return c_text, c_latex, max(conf, c_conf), 0.5

    t0 = time.perf_counter()

    # Tier 1: Local ONNX RapidOCR — only when explicitly enabled OR offline (no Gemini API key),
    # because on low-power CPUs ONNX PP-OCRv4 can take 3-5s (slower than tuned Gemini Flash ~1.5s).
    use_local_ocr = os.getenv("JAVIS_PIPELINE_USE_RAPIDOCR", "").strip().lower() in ("1", "true", "yes")
    has_gemini_key = bool((os.getenv("GEMINI_API_KEY") or os.getenv("GEMINI_API_KEYS") or "").strip())
    if use_local_ocr or not has_gemini_key:
        local_res = _try_local_rapidocr(img_bytes)
        if local_res is not None:
            l_text, l_conf = local_res
            if l_text and l_conf >= _LOCAL_OCR_MIN_CONF:
                ocr_ms = round((time.perf_counter() - t0) * 1000.0, 3)
                out = (l_text, l_text, max(conf, min(0.95, l_conf)))
                _ocr_cache_put(cache_key, out)
                return out[0], out[1], out[2], ocr_ms

    # Tier 2: Cloud Gemini Vision fallback (only when local OCR unavailable or uncertain)
    try:
        from routers.recognize_ink import recognize_with_gemini

        res = recognize_with_gemini(img_bytes, hint="", api_key="")
        ocr_ms = round((time.perf_counter() - t0) * 1000.0, 3)
        if isinstance(res, dict):
            lines = res.get("lines") or []
            v_texts = [str(ln.get("text") or "").strip() for ln in lines if isinstance(ln, dict)]
            v_latex = [str(ln.get("latex") or "").strip() for ln in lines if isinstance(ln, dict)]
            v_confs = [float(ln.get("confidence") or 0.85) for ln in lines if isinstance(ln, dict)]
            joined_text = " ".join(t for t in v_texts if t).strip()
            joined_latex = " ".join(lx for lx in v_latex if lx).strip()
            if joined_text or joined_latex:
                avg_conf = sum(v_confs) / len(v_confs) if v_confs else 0.88
                out = (
                    joined_text or joined_latex,
                    joined_latex or joined_text,
                    max(conf, min(0.98, avg_conf)),
                )
                _ocr_cache_put(cache_key, out)
                return out[0], out[1], out[2], ocr_ms
        return text, latex, conf, ocr_ms
    except Exception as exc:
        ocr_ms = round((time.perf_counter() - t0) * 1000.0, 3)
        print(f"[javis-pipeline] Vision OCR fallback skipped/failed: {exc}")
        return text, latex, conf, ocr_ms


def run_evaluation_pipeline(
    req: PipelineEvaluateRequest,
    decision_engine: Optional[IntentDecisionEngine] = None,
) -> M6DecisionEvent:
    """
    Executes Optional Vision OCR -> M4 -> M5-Part1 -> M5-Part2 -> M6
    and returns a frozen M6DecisionEvent ready for M7 Passive Badge UI.
    """
    engine = decision_engine or global_decision_engine
    trace_id = req.trace_id or f"tr-{uuid.uuid4().hex[:10]}"
    gesture_id = req.gesture_id or f"gest-{uuid.uuid4().hex[:8]}"

    eff_text, eff_latex, eff_conf, ocr_vision_ms = _run_vision_ocr_if_needed(req)

    roi = ROIExtractionResult(
        trace_id=trace_id,
        gesture_id=gesture_id,
        roi_bbox=req.roi_bbox,
        polygon=req.polygon,
        stroke_count=req.stroke_count,
        is_empty_region=req.is_empty_region,
        extracted_text=eff_text,
        extracted_latex=eff_latex,
        detected_shape=req.detected_shape,
        local_template_id=req.local_template_id,
        local_confidence=eff_conf,
        latency_ms=req.m3_latency_ms,
    )

    m4 = classify_roi_content(roi)
    m5_suit = assess_visualization_suitability(m4)
    m5_match = match_stem_models(
        m4,
        m5_suit,
        local_template_id=req.local_template_id,
        local_confidence=eff_conf,
    )

    breakdown: Dict[str, float] = {
        "m2_ms": round(req.m2_latency_ms, 3),
        "m3_ms": round(req.m3_latency_ms, 3),
        "m4_ms": m4.latency_ms,
        "m5_suitability_ms": m5_suit.latency_ms,
        "m5_matching_ms": m5_match.latency_ms,
    }
    if ocr_vision_ms > 0:
        breakdown["ocr_vision_ms"] = ocr_vision_ms

    event = engine.evaluate(
        channel=req.channel,
        trace_id=trace_id,
        gesture_id=gesture_id,
        gesture_confidence=req.gesture_confidence,
        roi_bbox=req.roi_bbox,
        is_empty_region=req.is_empty_region,
        classification=m4,
        suitability=m5_suit,
        matching=m5_match,
        latency_breakdown_ms=breakdown,
    )

    top_id = event.candidates[0].template_id if event.candidates else None
    print(
        f"[javis-pipeline] trace={trace_id} text={eff_text!r} cat={m4.content_category} "
        f"suit={m5_suit.suitability_label} decision={event.decision} top={top_id} "
        f"ocr={ocr_vision_ms:.0f}ms total={event.total_latency_ms:.1f}ms"
    )
    return event
