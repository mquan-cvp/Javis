"""
Backend E2E Real Path tests for equilateral triangle with tick marks + 3cm,
nested level-2 constructions (AH ⊥ BC + HE ⊥ AC), and M2/M3 extraction.
"""
from __future__ import annotations

import json

from javis_pipeline.m2_gesture import detect_circle_gesture
from javis_pipeline.m3_extract import extract_roi_strokes
from routers.recognize_ink import parse_geometry_sketch_json

from tests.lasso_geometry_suite._stroke_synth import (
    synth_circle_points,
    synth_glyph_strokes,
    synth_line_stroke,
    synth_polygon_strokes,
)


def test_case0_equilateral_with_ticks_and_3cm_roi() -> None:
    verts = [(0.36, 0.65), (0.64, 0.65), (0.50, 0.34)]
    tri = synth_polygon_strokes("tri", verts)
    ticks = [
        synth_line_stroke("tk0", (0.50, 0.63), (0.50, 0.67)),
        synth_line_stroke("tk1", (0.56, 0.49), (0.59, 0.51)),
        synth_line_stroke("tk2", (0.41, 0.51), (0.44, 0.49)),
    ]
    labels = (
        synth_glyph_strokes("A", 0.50, 0.29)
        + synth_glyph_strokes("B", 0.32, 0.68)
        + synth_glyph_strokes("C", 0.68, 0.68)
        + synth_glyph_strokes("3cm", 0.58, 0.72, size=0.04)
    )
    lasso = synth_circle_points(cx=0.50, cy=0.52, rx=0.28, ry=0.30, cover_deg=335.0, seed=7)
    gest = detect_circle_gesture(lasso, stroke_id="lasso")
    assert gest.is_circle_gesture is True

    roi = extract_roi_strokes(gest, tri + ticks + labels)
    assert roi.stroke_count == len(tri + ticks + labels)

    parsed = parse_geometry_sketch_json(json.dumps({
        "is_geometry": True,
        "shape": "triangle_equilateral",
        "vertices": [{"label": "B", "x": 0.2, "y": 0.8}, {"label": "C", "x": 0.8, "y": 0.8}, {"label": "A", "x": 0.5, "y": 0.2}],
        "edges": [{"from": 0, "to": 1, "length": 3, "unit": "cm"}],
        "constructions": [],
        "circle": None,
    }))
    assert parsed is not None
    assert parsed["shape"] == "triangle_equilateral"
    assert parsed["edges"][0]["length"] == 3.0


def test_case1_nested_level2_constructions_parser() -> None:
    parsed = parse_geometry_sketch_json(json.dumps({
        "is_geometry": True,
        "shape": "triangle",
        "vertices": [{"label": "B", "x": 0.2, "y": 0.8}, {"label": "C", "x": 0.8, "y": 0.8}, {"label": "A", "x": 0.44, "y": 0.2}],
        "edges": [],
        "constructions": [
            {"kind": "altitude", "from": 2, "to_from": 0, "to_to": 1, "label": "H"},
            {"kind": "altitude", "from": 0, "from_label": "H", "to_from": 2, "to_to": 1, "label": "E"},
        ],
    }))
    assert parsed is not None
    assert len(parsed["constructions"]) == 2
    assert parsed["constructions"][1]["from_label"] == "H"
    assert parsed["constructions"][1]["label"] == "E"
