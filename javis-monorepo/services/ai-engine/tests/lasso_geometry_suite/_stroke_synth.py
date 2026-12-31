"""
Deterministic Hand-Drawn Stroke Synthesizer for Backend M2/M3/M4/M5/M6 Pipeline Tests.
All coordinates are normalized (0..1) matching /ws/whiteboard-sync RawPoint / RawStroke.
"""
from __future__ import annotations

import math
import random
from typing import List, Tuple

from javis_pipeline.schemas import RawPoint, RawStroke


def synth_circle_points(
    cx: float = 0.5,
    cy: float = 0.5,
    rx: float = 0.22,
    ry: float = 0.20,
    cover_deg: float = 355.0,
    start_deg: float = 0.0,
    n_pts: int = 44,
    jitter: float = 0.0,
    seed: int = 1,
    t0: float = 0.0,
    dt: float = 0.016,
) -> List[RawPoint]:
    rng = random.Random(seed)
    pts: List[RawPoint] = []
    start = math.radians(start_deg)
    cover = math.radians(cover_deg)
    for i in range(n_pts):
        ang = start + cover * i / max(1, n_pts - 1)
        x = cx + math.cos(ang) * rx + (rng.uniform(-jitter, jitter) if jitter else 0.0)
        y = cy + math.sin(ang) * ry + (rng.uniform(-jitter, jitter) if jitter else 0.0)
        pts.append(RawPoint(x=max(0.0, min(1.0, x)), y=max(0.0, min(1.0, y)), t=t0 + i * dt))
    return pts


def synth_line_stroke(
    stroke_id: str,
    a: Tuple[float, float],
    b: Tuple[float, float],
    n_pts: int = 12,
    jitter: float = 0.0,
    seed: int = 1,
) -> RawStroke:
    rng = random.Random(seed)
    pts: List[RawPoint] = []
    for i in range(n_pts):
        t = i / max(1, n_pts - 1)
        x = a[0] + (b[0] - a[0]) * t + (rng.uniform(-jitter, jitter) if jitter else 0.0)
        y = a[1] + (b[1] - a[1]) * t + (rng.uniform(-jitter, jitter) if jitter else 0.0)
        pts.append(RawPoint(x=max(0.0, min(1.0, x)), y=max(0.0, min(1.0, y)), t=i * 0.015))
    return RawStroke(id=stroke_id, points=pts)


def synth_polygon_strokes(
    prefix: str,
    verts: List[Tuple[float, float]],
    jitter: float = 0.0,
    seed: int = 10,
) -> List[RawStroke]:
    return [
        synth_line_stroke(f"{prefix}-e{i}", verts[i], verts[(i + 1) % len(verts)], jitter=jitter, seed=seed + i * 17)
        for i in range(len(verts))
    ]


def synth_glyph_strokes(prefix: str, cx: float, cy: float, size: float = 0.03) -> List[RawStroke]:
    r = size * 0.45
    return [
        synth_line_stroke(f"{prefix}-g0", (cx - r, cy + r), (cx, cy - r), n_pts=5),
        synth_line_stroke(f"{prefix}-g1", (cx, cy - r), (cx + r, cy + r), n_pts=5),
    ]
