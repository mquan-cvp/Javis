"""
Module M2: IR Gesture Detection (PROMPT 02)
- One Euro Filter for low-latency coordinate smoothing
- Ramer-Douglas-Peucker polygon simplification
- Multi-criteria Circle / Semi-Closed Lasso Detector:
  1. Cumulative turning angle (handles ovals & rounded rectangles, not just ideal circles)
  2. Closure ratio (allows semi-closed circles with gap < 25% of perimeter)
  3. Area / perimeter compactness & minimum bounding box size (rejects small 'O'/'0' & flat lines)
  4. Palm / eraser / scribble rejection
Target latency: < 20ms per stroke.
"""
from __future__ import annotations

import math
import time
import uuid
from typing import List, Optional, Tuple

from .schemas import BBox, GestureResult, RawPoint, RawStroke


class _LowPassFilter:
    def __init__(self, alpha: float = 1.0) -> None:
        self.y: float | None = None
        self.alpha = alpha

    def filter(self, x: float, alpha: float) -> float:
        if self.y is None:
            self.y = x
        else:
            self.y = alpha * x + (1.0 - alpha) * self.y
        return self.y


class OneEuroFilter2D:
    """Standard One Euro Filter tuned for normalized (0..1) 2D IR pointer trajectories."""

    def __init__(self, min_cutoff: float = 4.5, beta: float = 0.6, d_cutoff: float = 1.5) -> None:
        self.min_cutoff = min_cutoff
        self.beta = beta
        self.d_cutoff = d_cutoff
        self.fx = _LowPassFilter()
        self.fy = _LowPassFilter()
        self.dx = _LowPassFilter()
        self.dy = _LowPassFilter()
        self.prev_x: float | None = None
        self.prev_y: float | None = None
        self.prev_t: float | None = None

    @staticmethod
    def _alpha(cutoff: float, dt: float) -> float:
        tau = 1.0 / (2.0 * math.pi * max(cutoff, 1e-4))
        return 1.0 / (1.0 + tau / max(dt, 1e-4))

    def filter(self, x: float, y: float, t_sec: float) -> Tuple[float, float]:
        if self.prev_t is None or self.prev_x is None or self.prev_y is None:
            self.prev_x, self.prev_y, self.prev_t = x, y, t_sec
            return self.fx.filter(x, 1.0), self.fy.filter(y, 1.0)

        dt = max(t_sec - self.prev_t, 1.0 / 240.0)
        vx = (x - self.prev_x) / dt
        vy = (y - self.prev_y) / dt
        a_d = self._alpha(self.d_cutoff, dt)
        edx = self.dx.filter(vx, a_d)
        edy = self.dy.filter(vy, a_d)
        speed = math.hypot(edx, edy)
        cutoff = self.min_cutoff + self.beta * speed
        a = self._alpha(cutoff, dt)
        sx = self.fx.filter(x, a)
        sy = self.fy.filter(y, a)
        self.prev_x, self.prev_y, self.prev_t = x, y, t_sec
        return sx, sy


def _perp_dist(pt: Tuple[float, float], a: Tuple[float, float], b: Tuple[float, float]) -> float:
    dx, dy = b[0] - a[0], b[1] - a[1]
    denom = math.hypot(dx, dy)
    if denom < 1e-9:
        return math.hypot(pt[0] - a[0], pt[1] - a[1])
    return abs(dx * (a[1] - pt[1]) - (a[0] - pt[0]) * dy) / denom


def rdp_simplify(points: List[Tuple[float, float]], epsilon: float = 0.006) -> List[Tuple[float, float]]:
    """Iterative Ramer-Douglas-Peucker simplification."""
    if len(points) <= 2:
        return list(points)
    keep = [False] * len(points)
    keep[0] = True
    keep[-1] = True
    stack = [(0, len(points) - 1)]
    while stack:
        s, e = stack.pop()
        max_d = -1.0
        idx = -1
        for i in range(s + 1, e):
            d = _perp_dist(points[i], points[s], points[e])
            if d > max_d:
                max_d = d
                idx = i
        if max_d > epsilon and idx != -1:
            keep[idx] = True
            stack.append((s, idx))
            stack.append((idx, e))
    return [points[i] for i, k in enumerate(keep) if k]


def _polygon_area(pts: List[Tuple[float, float]]) -> float:
    if len(pts) < 3:
        return 0.0
    area = 0.0
    n = len(pts)
    for i in range(n):
        x1, y1 = pts[i]
        x2, y2 = pts[(i + 1) % n]
        area += x1 * y2 - x2 * y1
    return abs(area) * 0.5


def _cumulative_turning_angle_deg(pts: List[Tuple[float, float]]) -> Tuple[float, float]:
    """
    Returns (signed_angle_deg, abs_angle_deg).
    A clean circle/oval/rounded-rect drawn in one direction has |signed| close to 360 deg
    and |signed| / abs_total close to 1.0 (unlike figure-8 or scribbles).
    """
    if len(pts) < 4:
        return 0.0, 0.0
    signed = 0.0
    total_abs = 0.0
    prev_ang: float | None = None
    for i in range(1, len(pts)):
        dx = pts[i][0] - pts[i - 1][0]
        dy = pts[i][1] - pts[i - 1][1]
        if math.hypot(dx, dy) < 1e-5:
            continue
        ang = math.atan2(dy, dx)
        if prev_ang is not None:
            diff = ang - prev_ang
            while diff > math.pi:
                diff -= 2.0 * math.pi
            while diff < -math.pi:
                diff += 2.0 * math.pi
            signed += diff
            total_abs += abs(diff)
        prev_ang = ang
    return math.degrees(signed), math.degrees(total_abs)


def _count_sharp_polygon_corners(pts: List[Tuple[float, float]], w: float, h: float) -> Tuple[int, int]:
    """
    Phát hiện đa giác góc nhọn (tam giác, tứ giác, hình chữ nhật vẽ 1 nét liền) để KHÔNG nhận nhầm làm vòng khoanh lasso.
    Trả về (vertex_count, sharp_corner_count) sau khi giản lược mạnh bằng RDP.
    """
    eps = max(0.010, min(w, h) * 0.055)
    simp = rdp_simplify(pts, epsilon=eps)
    # Bỏ điểm cuối nếu trùng/gần trùng điểm đầu để tạo vòng đỉnh khép kín
    if len(simp) >= 2 and math.hypot(simp[-1][0] - simp[0][0], simp[-1][1] - simp[0][1]) <= max(0.02, eps * 2.5):
        simp = simp[:-1]
    n = len(simp)
    if n < 3 or n > 4:
        return n, 0
    sharp = 0
    for i in range(n):
        p_prev = simp[(i - 1) % n]
        p_cur = simp[i]
        p_next = simp[(i + 1) % n]
        v1x, v1y = p_cur[0] - p_prev[0], p_cur[1] - p_prev[1]
        v2x, v2y = p_next[0] - p_cur[0], p_next[1] - p_cur[1]
        l1 = math.hypot(v1x, v1y)
        l2 = math.hypot(v2x, v2y)
        if l1 < 1e-5 or l2 < 1e-5:
            continue
        cos_turn = max(-1.0, min(1.0, (v1x * v2x + v1y * v2y) / (l1 * l2)))
        turn_deg = math.degrees(math.acos(cos_turn))
        # Góc rẽ sắc >= 55° (tam giác đều rẽ 120°, hình vuông rẽ 90°, tam giác tù vẫn có 2 góc rẽ rất sắc)
        if turn_deg >= 55.0:
            sharp += 1
    return n, sharp


def is_circumcircle_for_strokes(
    polygon: List[Tuple[float, float]],
    inner_strokes: List[RawStroke],
) -> bool:
    """
    Phân biệt đường tròn ngoại tiếp tam giác/tứ giác với vòng khoanh chọn lasso:
    Nếu các nét dài bên trong có >= 3 đỉnh phân biệt nằm SÁT chu vi đường tròn
    (|dist(v, center) - radius| <= 0.16 * radius) -> đây là đường tròn ngoại tiếp, KHÔNG được xóa làm lasso!
    """
    if len(polygon) < 6 or not inner_strokes:
        return False
    cx = sum(p[0] for p in polygon) / len(polygon)
    cy = sum(p[1] for p in polygon) / len(polygon)
    radii = [math.hypot(p[0] - cx, p[1] - cy) for p in polygon]
    r = sum(radii) / len(radii)
    if r < 0.03:
        return False
    # Chỉ xét các nét đủ dài (cạnh của tam giác/đa giác), bỏ qua chữ cái nhỏ A/B/C/O
    rim_pts: List[Tuple[float, float]] = []
    for st in inner_strokes:
        if len(st.points) < 2:
            continue
        chord = math.hypot(st.points[-1].x - st.points[0].x, st.points[-1].y - st.points[0].y)
        if chord < r * 0.45:
            continue
        for ep in (st.points[0], st.points[-1]):
            d = math.hypot(ep.x - cx, ep.y - cy)
            if abs(d - r) <= r * 0.16:
                rim_pts.append((ep.x, ep.y))
    # Gom các đầu mút trùng nhau (đỉnh chung của 2 cạnh) để đếm số đỉnh phân biệt
    distinct: List[Tuple[float, float]] = []
    for p in rim_pts:
        if all(math.hypot(p[0] - q[0], p[1] - q[1]) > r * 0.20 for q in distinct):
            distinct.append(p)
    return len(distinct) >= 3


def detect_circle_gesture(
    points: List[RawPoint],
    stroke_id: str = "",
    trace_id: str | None = None,
    min_width: float = 0.075,
    min_height: float = 0.065,
    max_closure_ratio: float = 0.36,
) -> GestureResult:
    """
    Detects whether a normalized (0..1) stroke is a Circle / Semi-Closed Lasso selection gesture.
    Distinguishes real selection loops from letters ('O', '0', '8', 'a'), underlines, and eraser smears.
    """
    t0 = time.perf_counter()
    tid = trace_id or f"tr-{uuid.uuid4().hex[:10]}"
    gid = f"gest-{uuid.uuid4().hex[:8]}"
    now = time.time()

    if not points or len(points) < 8:
        bx = BBox(x0=0.0, y0=0.0, x1=0.0, y1=0.0)
        return GestureResult(
            trace_id=tid,
            gesture_id=gid,
            stroke_id=stroke_id,
            is_circle_gesture=False,
            bbox=bx,
            reason="TOO_FEW_POINTS",
            timestamp=now,
            latency_ms=round((time.perf_counter() - t0) * 1000, 3),
        )

    # 1. Smooth via One Euro Filter
    oef = OneEuroFilter2D()
    smoothed: List[Tuple[float, float]] = []
    t_base = points[0].t if points[0].t is not None else 0.0
    for idx, pt in enumerate(points):
        t_sec = ((pt.t - t_base) / 1000.0) if pt.t is not None else (idx * (1.0 / 60.0))
        sx, sy = oef.filter(float(pt.x), float(pt.y), t_sec)
        smoothed.append((sx, sy))

    xs = [p[0] for p in smoothed]
    ys = [p[1] for p in smoothed]
    bbox = BBox(x0=min(xs), y0=min(ys), x1=max(xs), y1=max(ys))
    w, h = bbox.width, bbox.height

    # Path length (perimeter)
    perimeter = sum(
        math.hypot(smoothed[i][0] - smoothed[i - 1][0], smoothed[i][1] - smoothed[i - 1][1])
        for i in range(1, len(smoothed))
    )
    if perimeter < 1e-4:
        return GestureResult(
            trace_id=tid,
            gesture_id=gid,
            stroke_id=stroke_id,
            is_circle_gesture=False,
            bbox=bbox,
            reason="ZERO_LENGTH",
            timestamp=now,
            latency_ms=round((time.perf_counter() - t0) * 1000, 3),
        )

    # 2. Size filter: reject tiny letters ('o', '0', 'a') & overly flat underlines
    if w < min_width or h < min_height:
        return GestureResult(
            trace_id=tid,
            gesture_id=gid,
            stroke_id=stroke_id,
            is_circle_gesture=False,
            bbox=bbox,
            reason="TOO_SMALL_LIKELY_CHAR",
            timestamp=now,
            latency_ms=round((time.perf_counter() - t0) * 1000, 3),
        )

    aspect = max(w / max(h, 1e-5), h / max(w, 1e-5))
    if aspect > 5.2:
        return GestureResult(
            trace_id=tid,
            gesture_id=gid,
            stroke_id=stroke_id,
            is_circle_gesture=False,
            bbox=bbox,
            reason="TOO_FLAT_LINE",
            timestamp=now,
            latency_ms=round((time.perf_counter() - t0) * 1000, 3),
        )

    # 3. Closure ratio (use raw start/end to avoid filter lag distorting genuine closure)
    raw_end_gap = math.hypot(points[-1].x - points[0].x, points[-1].y - points[0].y)
    closure_ratio = raw_end_gap / perimeter

    # 4. Simplify polygon & compute turning angle + compactness
    poly = rdp_simplify(smoothed, epsilon=max(0.004, min(w, h) * 0.025))
    signed_deg, abs_deg = _cumulative_turning_angle_deg(poly)
    abs_signed = abs(signed_deg)
    # Direction consistency: 1.0 = smooth single-direction loop; low = figure-8 or zigzag/eraser smear
    direction_consistency = abs_signed / max(abs_deg, 1e-3)

    area = _polygon_area(poly)
    # Isoperimetric quotient (4*pi*A / P^2): circle=1.0, square=0.785, oval~0.5-0.8, line/smear~0.0
    compactness = (4.0 * math.pi * area) / max(perimeter * perimeter, 1e-6)

    # 5. Multi-criteria evaluation
    # Kiểm tra góc nhọn trên nét GỐC (chưa bị One Euro Filter làm tròn góc) để chặn 100% tam giác/tứ giác 1 nét kín!
    raw_pts = [(p.x, p.y) for p in points]
    n_corners, sharp_corners = _count_sharp_polygon_corners(raw_pts, w, h)
    if closure_ratio > max_closure_ratio:
        reason = "OPEN_STROKE"
        ok = False
    elif 3 <= n_corners <= 4 and sharp_corners >= 3:
        # Đa giác góc nhọn (tam giác ABC, hình vuông/chữ nhật vẽ 1 nét kín) -> CẤM nhận nhầm là vòng khoanh lasso!
        reason = "SHARP_POLYGON_NOT_LASSO"
        ok = False
    elif abs_signed < 205.0 or abs_signed > 540.0:
        # Reject non-loops (<205 deg) and multi-spin scribbles (>540 deg)
        reason = "TURNING_ANGLE_OUT_OF_RANGE"
        ok = False
    elif direction_consistency < 0.62:
        # Reject figure-8 ('8') and back-and-forth eraser smears
        reason = "INCONSISTENT_WINDING_LIKELY_8_OR_ERASER"
        ok = False
    elif compactness < 0.22:
        reason = "LOW_COMPACTNESS_LIKELY_SCRIBBLE"
        ok = False
    else:
        ok = True
        reason = "VALID_CIRCLE_GESTURE"

    if not ok:
        return GestureResult(
            trace_id=tid,
            gesture_id=gid,
            stroke_id=stroke_id,
            is_circle_gesture=False,
            polygon=poly,
            bbox=bbox,
            gesture_confidence=0.0,
            closure_ratio=round(closure_ratio, 4),
            turning_angle_deg=round(abs_signed, 1),
            compactness=round(compactness, 4),
            reason=reason,
            timestamp=now,
            latency_ms=round((time.perf_counter() - t0) * 1000, 3),
        )

    # Compute calibrated confidence score (0.65 .. 0.99)
    close_score = max(0.0, 1.0 - closure_ratio / max_closure_ratio)
    angle_score = max(0.0, 1.0 - abs(abs_signed - 340.0) / 220.0)
    compact_score = min(1.0, compactness / 0.72)
    consistency_score = min(1.0, direction_consistency / 0.90)

    confidence = 0.30 * close_score + 0.30 * angle_score + 0.20 * compact_score + 0.20 * consistency_score
    confidence = round(max(0.55, min(0.99, 0.35 + 0.64 * confidence)), 3)
    gtype = "SEMI_CIRCLE_SELECT" if closure_ratio > 0.12 else "CIRCLE_SELECT"

    return GestureResult(
        trace_id=tid,
        gesture_id=gid,
        stroke_id=stroke_id,
        is_circle_gesture=True,
        gesture_type=gtype,
        polygon=poly,
        bbox=bbox,
        gesture_confidence=confidence,
        closure_ratio=round(closure_ratio, 4),
        turning_angle_deg=round(abs_signed, 1),
        compactness=round(compactness, 4),
        reason=reason,
        timestamp=now,
        latency_ms=round((time.perf_counter() - t0) * 1000, 3),
    )


def _stroke_path_len(pts: List[RawPoint]) -> float:
    return sum(
        math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y)
        for i in range(1, len(pts))
    )


def detect_multistroke_circle_gesture(
    latest: RawStroke,
    recent_strokes: List[RawStroke],
) -> Optional[Tuple[GestureResult, List[str]]]:
    """
    Stitches 2 separate curved arcs (e.g., a left C-arc + right closing ')' arc with small gaps)
    drawn by a teacher into a unified Circle / Semi-Closed Lasso selection gesture.
    Returns `(GestureResult, [prev_stroke_id, latest_stroke_id])` if matched, else `None`.
    """
    if len(latest.points) < 6 or not recent_strokes:
        return None
    len_latest = _stroke_path_len(latest.points)
    if len_latest < 0.08:
        return None

    for prev in reversed(recent_strokes[-3:]):
        if prev.id == latest.id or len(prev.points) < 6:
            continue
        len_prev = _stroke_path_len(prev.points)
        if len_prev < 0.08:
            continue
        combined_len = len_prev + len_latest

        p0, p1 = prev.points[0], prev.points[-1]
        q0, q1 = latest.points[0], latest.points[-1]

        # Option A: prev -> latest (same winding direction)
        gap_a1 = math.hypot(p1.x - q0.x, p1.y - q0.y)
        gap_a2 = math.hypot(q1.x - p0.x, q1.y - p0.y)
        # Option B: prev -> reversed(latest) (opposite winding directions, e.g., '(' then ')')
        gap_b1 = math.hypot(p1.x - q1.x, p1.y - q1.y)
        gap_b2 = math.hypot(q0.x - p0.x, q0.y - p0.y)

        if (gap_b1 + gap_b2) < (gap_a1 + gap_a2):
            gap1, gap2 = gap_b1, gap_b2
            ordered_latest = list(reversed(latest.points))
        else:
            gap1, gap2 = gap_a1, gap_a2
            ordered_latest = list(latest.points)

        # Both gaps between the two arcs must be small relative to the total oval perimeter
        if max(gap1, gap2) / combined_len > 0.24 or (gap1 + gap2) / combined_len > 0.36:
            continue

        # Normalize timestamps to None so OneEuroFilter2D steps smoothly across the stitched seam
        stitched = [RawPoint(x=p.x, y=p.y) for p in prev.points] + [
            RawPoint(x=p.x, y=p.y) for p in ordered_latest
        ]
        res = detect_circle_gesture(
            stitched,
            stroke_id=latest.id,
            max_closure_ratio=0.38,
        )
        if res.is_circle_gesture:
            res.gesture_type = "SEMI_CIRCLE_SELECT"
            return res, [prev.id, latest.id]

    return None
