"""
Module M3: Coordinate Mapping (Homography) & Clean Vector ROI Content Extraction (PROMPT 03)
- Supports 4-point Homography mapping (defaults to Identity for digital whiteboard;
  ready to swap in physical IR frame calibration matrix without changing downstream modules).
- Vector-first extraction (Method A): selects all strokes enclosed inside the circle polygon
  while EXCLUDING the circling stroke itself, so the lasso loop never pollutes OCR/HMER or the board.
- Accurately detects empty regions (`is_empty_region = True`) so drawing a new geometric circle
  in blank space is kept as normal ink and never triggers a false suggestion.
Target latency: < 10ms.
"""
from __future__ import annotations

import time
from typing import Dict, List, Optional, Tuple

from .schemas import BBox, GestureResult, ROIExtractionResult, RawPoint, RawStroke


def apply_homography(
    x: float,
    y: float,
    matrix: Optional[List[float]] = None,
) -> Tuple[float, float]:
    """Maps normalized (x, y) through a 3x3 row-major homography matrix (Identity if None)."""
    if not matrix or len(matrix) != 9:
        return x, y
    h0, h1, h2, h3, h4, h5, h6, h7, h8 = matrix
    w = h6 * x + h7 * y + h8
    if abs(w) < 1e-9:
        return x, y
    return (h0 * x + h1 * y + h2) / w, (h3 * x + h4 * y + h5) / w


def point_in_polygon(px: float, py: float, polygon: List[Tuple[float, float]]) -> bool:
    """Ray-casting point-in-polygon test."""
    n = len(polygon)
    if n < 3:
        return False
    inside = False
    j = n - 1
    for i in range(n):
        xi, yi = polygon[i]
        xj, yj = polygon[j]
        if ((yi > py) != (yj > py)) and (px < (xj - xi) * (py - yi) / (yj - yi + 1e-12) + xi):
            inside = not inside
        j = i
    return inside


def _stroke_bbox(stroke: RawStroke) -> BBox:
    if not stroke.points:
        return BBox(x0=0.0, y0=0.0, x1=0.0, y1=0.0)
    xs = [p.x for p in stroke.points]
    ys = [p.y for p in stroke.points]
    return BBox(x0=min(xs), y0=min(ys), x1=max(xs), y1=max(ys))


def _bbox_overlap_ratio(inner: BBox, outer: BBox) -> float:
    ox0 = max(inner.x0, outer.x0)
    oy0 = max(inner.y0, outer.y0)
    ox1 = min(inner.x1, outer.x1)
    oy1 = min(inner.y1, outer.y1)
    if ox1 <= ox0 or oy1 <= oy0:
        return 0.0
    inter = (ox1 - ox0) * (oy1 - oy0)
    area = inner.width * inner.height
    if area <= 1e-9:
        return 1.0
    return inter / area


def extract_roi_strokes(
    gesture: GestureResult,
    board_strokes: List[RawStroke],
    homography_matrix: Optional[List[float]] = None,
) -> ROIExtractionResult:
    """
    Extracts all existing board strokes enclosed within `gesture.polygon`,
    strictly excluding `gesture.stroke_id` (the lasso circle itself).
    """
    t0 = time.perf_counter()

    mapped_poly = [apply_homography(px, py, homography_matrix) for px, py in gesture.polygon]
    if mapped_poly:
        xs = [p[0] for p in mapped_poly]
        ys = [p[1] for p in mapped_poly]
        roi_bbox = BBox(
            x0=max(0.0, min(xs)),
            y0=max(0.0, min(ys)),
            x1=min(1.0, max(xs)),
            y1=min(1.0, max(ys)),
        )
    else:
        roi_bbox = gesture.bbox

    # Slightly expand bbox by 3.5% for dot accents/subscripts/vertex labels near circle edge or One Euro Filter lag
    pad_box = BBox(
        x0=max(0.0, roi_bbox.x0 - 0.035),
        y0=max(0.0, roi_bbox.y0 - 0.035),
        x1=min(1.0, roi_bbox.x1 + 0.035),
        y1=min(1.0, roi_bbox.y1 + 0.035),
    )

    enclosed: List[RawStroke] = []
    enclosed_ids: List[str] = []

    for st in board_strokes:
        if st.id == gesture.stroke_id or not st.points:
            continue
        sbox = _stroke_bbox(st)
        # Fast bbox rejection
        if sbox.x1 < pad_box.x0 or sbox.x0 > pad_box.x1 or sbox.y1 < pad_box.y0 or sbox.y0 > pad_box.y1:
            continue

        # Criterion 1: >= 30% of stroke points inside the circle polygon
        inside_pts = sum(1 for pt in st.points if point_in_polygon(pt.x, pt.y, mapped_poly))
        pt_ratio = inside_pts / len(st.points)

        # Criterion 2: Bounding box overlap >= 45% (or >= 30% for short glyph strokes near rim/open gap)
        ov_ratio = _bbox_overlap_ratio(sbox, pad_box)
        ov_thresh = 0.30 if len(st.points) <= 6 else 0.45

        if pt_ratio >= 0.30 or ov_ratio >= ov_thresh:
            enclosed.append(st)
            enclosed_ids.append(st.id)

    return ROIExtractionResult(
        trace_id=gesture.trace_id,
        gesture_id=gesture.gesture_id,
        roi_bbox=roi_bbox,
        polygon=mapped_poly,
        raw_strokes=enclosed,
        enclosed_stroke_ids=enclosed_ids,
        stroke_count=len(enclosed),
        is_empty_region=(len(enclosed) == 0),
        latency_ms=round((time.perf_counter() - t0) * 1000, 3),
    )
