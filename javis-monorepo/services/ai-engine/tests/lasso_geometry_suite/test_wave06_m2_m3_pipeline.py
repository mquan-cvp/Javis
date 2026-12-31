"""
WAVE 6 (L51–L60 | 200 cases): Backend Pipeline M2 / M3 / M4 / M5 / M6 + 1-Call Vision Parser.
"""
from __future__ import annotations

import json
import pytest

from javis_pipeline.m2_gesture import detect_circle_gesture, detect_multistroke_circle_gesture
from javis_pipeline.m3_extract import extract_roi_strokes, point_in_polygon
from javis_pipeline.m4_classify import classify_roi_content
from javis_pipeline.m6_decision import IntentDecisionEngine
from javis_pipeline.schemas import BBox, ContentClassificationResult, ModelMatchingResult, RawPoint, RawStroke, ROIExtractionResult, SuitabilityResult
from routers.recognize_ink import parse_geometry_sketch_json

from ._stroke_synth import synth_circle_points, synth_glyph_strokes, synth_line_stroke, synth_polygon_strokes


# L51: Vòng khoanh 1 nét kín ở mọi kích thước — 20 cases
@pytest.mark.parametrize("i", range(20))
def test_l51_closed_lasso_detection(i: int) -> None:
    r = 0.08 + (i % 6) * 0.035
    cx = 0.35 + (i % 5) * 0.08
    cy = 0.35 + (i // 5) * 0.08
    pts = synth_circle_points(cx=cx, cy=cy, rx=r, ry=r * 0.92, cover_deg=355.0, seed=5100 + i)
    res = detect_circle_gesture(pts, stroke_id=f"c-{i}")
    assert res.is_circle_gesture is True, f"L51-{i+1} failed: {res.reason}"


# L52: Vòng khoanh 1 nét hở (285°–345°) — 20 cases
@pytest.mark.parametrize("i", range(20))
def test_l52_open_arc_lasso_detection(i: int) -> None:
    if i < 15:
        cover = 285.0 + (i % 5) * 15.0
        pts = synth_circle_points(cx=0.5, cy=0.5, rx=0.22, ry=0.20, cover_deg=cover, start_deg=i * 17.0, seed=5200 + i)
        res = detect_circle_gesture(pts, stroke_id=f"op-{i}")
        assert res.is_circle_gesture is True, f"L52-{i+1} cover={cover} failed: {res.reason}"
    else:
        # Vòng quá hở (< 170°) phải từ chối
        cover = 90.0 + (i - 15) * 12.0
        pts = synth_circle_points(cx=0.5, cy=0.5, rx=0.22, ry=0.20, cover_deg=cover, start_deg=0.0, seed=5250 + i)
        res = detect_circle_gesture(pts, stroke_id=f"bad-{i}")
        assert res.is_circle_gesture is False, f"L52-{i+1} cover={cover} should reject"


# L53: Ghép vòng khoanh 2 nét cung rời — 20 cases
@pytest.mark.parametrize("i", range(20))
def test_l53_multistroke_stitched_lasso(i: int) -> None:
    rot = i * 18.0
    p1 = synth_circle_points(cx=0.5, cy=0.5, rx=0.22, ry=0.20, cover_deg=180.0, start_deg=rot, n_pts=24, seed=5300 + i)
    p2 = synth_circle_points(cx=0.5, cy=0.5, rx=0.22, ry=0.20, cover_deg=180.0, start_deg=rot + 180.0, n_pts=24, seed=5350 + i)
    s1 = RawStroke(id=f"arc1-{i}", points=p1)
    s2 = RawStroke(id=f"arc2-{i}", points=p2)
    stitched = detect_multistroke_circle_gesture(s2, [s1])
    assert stitched is not None, f"L53-{i+1} failed to stitch 2 arcs"
    gest, ids = stitched
    assert gest.is_circle_gesture is True
    assert set(ids) == {s1.id, s2.id}


# L54: Ray-casting M3 tách sạch ROI gồm hình + đường phụ + nhãn — 20 cases
@pytest.mark.parametrize("i", range(20))
def test_l54_m3_roi_extraction_clean(i: int) -> None:
    lasso_pts = synth_circle_points(cx=0.5, cy=0.5, rx=0.28, ry=0.26, cover_deg=355.0, seed=5400 + i)
    gest = detect_circle_gesture(lasso_pts, stroke_id="lasso")
    assert gest.is_circle_gesture is True
    tri = synth_polygon_strokes(f"t-{i}", [(0.38, 0.62), (0.62, 0.62), (0.48, 0.36)])
    alt = [synth_line_stroke(f"ah-{i}", (0.48, 0.36), (0.48, 0.62))]
    outside = [synth_line_stroke(f"out-{i}", (0.05, 0.05), (0.12, 0.05))]
    roi = extract_roi_strokes(gest, tri + alt + outside + [RawStroke(id="lasso", points=lasso_pts)])
    assert not roi.is_empty_region
    assert "lasso" not in roi.enclosed_stroke_ids
    assert f"out-{i}" not in roi.enclosed_stroke_ids
    assert f"ah-{i}" in roi.enclosed_stroke_ids
    assert len(roi.enclosed_stroke_ids) == 4


# L55: Bảo toàn chữ cái nằm sát mép trong vòng khoanh — 20 cases
@pytest.mark.parametrize("i", range(20))
def test_l55_m3_edge_labels_preserved(i: int) -> None:
    lasso_pts = synth_circle_points(cx=0.5, cy=0.5, rx=0.26, ry=0.26, cover_deg=345.0, seed=5500 + i)
    gest = detect_circle_gesture(lasso_pts, stroke_id="lasso")
    ang = (i * 18.0) * 3.14159265 / 180.0
    import math
    lx = 0.5 + math.cos(ang) * 0.21
    ly = 0.5 + math.sin(ang) * 0.21
    glyph = synth_glyph_strokes(f"lbl-{i}", lx, ly, size=0.028)
    roi = extract_roi_strokes(gest, glyph)
    assert roi.stroke_count == len(glyph), f"L55-{i+1} dropped edge glyph"


# L56: M4 phân loại GEOMETRY vs PHYSICS vs CHEMISTRY vs GRAPH — 20 cases
@pytest.mark.parametrize("i", range(20))
def test_l56_m4_classification(i: int) -> None:
    cases = [
        ("tam giac ABC vuong tai A", "GEOMETRY"),
        ("duong tron tam O ban kinh 3 cm", "GEOMETRY"),
        ("y = x^2 - 2x + 1", "GRAPH"),
        ("F = m * a", "PHYSICS_FORMULA"),
        ("P = U * I", "PHYSICS_FORMULA"),
        ("Fe + HCl -> FeCl2 + H2", "CHEMISTRY_FORMULA"),
        ("H2O", "CHEMISTRY_FORMULA"),
        ("dinh luat hooke lo xo", "PHYSICS_FORMULA"),
        ("hinh chop S.ABCD", "GEOMETRY"),
        ("U = I * R", "PHYSICS_FORMULA"),
    ]
    text, expected = cases[i % len(cases)]
    roi = ROIExtractionResult(
        trace_id=f"tr-{i}",
        gesture_id=f"g-{i}",
        roi_bbox=BBox(x0=0.2, y0=0.2, x1=0.6, y1=0.6),
        polygon=[],
        raw_strokes=[],
        enclosed_stroke_ids=[],
        stroke_count=3,
        is_empty_region=False,
        extracted_text=text,
        extracted_latex=text,
        local_confidence=0.92,
    )
    cls = classify_roi_content(roi)
    assert cls.content_category == expected, f"L56-{i+1} '{text}': got {cls.content_category}, expected {expected}"


# L57: M6 FSM hủy khi tẩy xóa vùng đang gợi ý — 20 cases
@pytest.mark.parametrize("i", range(20))
def test_l57_m6_erase_cancellation(i: int) -> None:
    eng = IntentDecisionEngine()
    ch = f"chan-{i}"
    bx = BBox(x0=0.2, y0=0.2, x1=0.5, y1=0.5)
    st = eng._state(ch)
    st.fsm_state = "SUGGESTED"
    st.active_suggestion_id = f"sug-{i}"
    st.active_roi_bbox = bx
    st.active_model_id = "phys_newton2"
    evt = eng.check_erase_cancellation(ch, [(0.35, 0.35)], 0.05)
    assert evt is not None
    assert evt.decision == "CANCEL_SUGGESTION"
    assert st.active_suggestion_id is None


# L58: 1-Call Vision parser chuẩn hóa hình & đường phụ — 20 cases
@pytest.mark.parametrize("i", range(20))
def test_l58_parse_geometry_sketch_json_valid(i: int) -> None:
    units = ["", "mm", "cm", "dm", "m", "dam", "hm", "km"]
    u = units[i % len(units)]
    payload = json.dumps({
        "is_geometry": True,
        "shape": "triangle_right" if i % 2 == 0 else "triangle",
        "vertices": [
            {"label": "A", "x": 0.2, "y": 0.8},
            {"label": "B", "x": 0.8, "y": 0.8},
            {"label": "C", "x": 0.2 if i % 2 == 0 else 0.5, "y": 0.2},
        ],
        "edges": [
            {"from": 0, "to": 1, "length": 4, "unit": u},
            {"from": 0, "to": 2, "length": 3, "unit": u},
        ],
        "constructions": [{"kind": "altitude", "from": 2, "to_from": 0, "to_to": 1, "label": "H"}] if i % 3 == 0 else [],
        "circle": None,
    })
    parsed = parse_geometry_sketch_json(f"```json\n{payload}\n```")
    assert parsed is not None
    assert parsed["is_geometry"] is True
    assert parsed["edges"][0]["unit"] == u
    assert len(parsed["vertices"]) == 3


# L59: 1-Call Vision parser chặn đầu vào rác/nhãn bịa/đơn vị lạ — 20 cases
@pytest.mark.parametrize("i", range(20))
def test_l59_parse_geometry_sketch_json_sanitized(i: int) -> None:
    if i < 5:
        assert parse_geometry_sketch_json("not json at all") is None
    elif i < 10:
        assert parse_geometry_sketch_json('{"is_geometry": false}') == {"is_geometry": False}
    else:
        payload = json.dumps({
            "is_geometry": True,
            "shape": "triangle",
            "vertices": [
                {"label": "badlabel", "x": -5.0, "y": 2.0},
                {"label": "B", "x": 0.8, "y": 0.8},
                {"label": "123", "x": 0.5, "y": 0.2},
            ],
            "edges": [
                {"from": 0, "to": 1, "length": -10, "unit": "parsec"},
                {"from": 1, "to": 99, "length": 5, "unit": "cm"},
            ],
        })
        parsed = parse_geometry_sketch_json(payload)
        assert parsed is not None
        assert parsed["vertices"][0]["label"] == ""
        assert 0.0 <= parsed["vertices"][0]["x"] <= 1.0
        assert 0.0 <= parsed["vertices"][0]["y"] <= 1.0
        assert parsed["vertices"][2]["label"] == ""
        assert parsed["edges"][0]["length"] is None
        assert parsed["edges"][0]["unit"] == ""
        assert len(parsed["edges"]) == 1


# L60: Kiểm tra point_in_polygon chuẩn & cô lập channel trên M6 — 20 cases
@pytest.mark.parametrize("i", range(20))
def test_l60_channel_isolation_and_pip(i: int) -> None:
    poly = [(0.2, 0.2), (0.8, 0.2), (0.8, 0.8), (0.2, 0.8)]
    assert point_in_polygon(0.5, 0.5, poly) is True
    assert point_in_polygon(0.05, 0.05, poly) is False
    eng = IntentDecisionEngine()
    ch_a = f"room-a-{i}"
    ch_b = f"room-b-{i}"
    eng._state(ch_a).fsm_state = "SUGGESTED"
    eng._state(ch_a).active_suggestion_id = f"sug-a-{i}"
    eng._state(ch_a).active_roi_bbox = BBox(x0=0.2, y0=0.2, x1=0.6, y1=0.6)
    eng._state(ch_b).fsm_state = "SUGGESTED"
    eng._state(ch_b).active_suggestion_id = f"sug-b-{i}"
    eng._state(ch_b).active_roi_bbox = BBox(x0=0.2, y0=0.2, x1=0.6, y1=0.6)
    evt = eng.check_erase_cancellation(ch_a, [(0.4, 0.4)], 0.05)
    assert evt is not None
    assert eng._state(ch_a).active_suggestion_id is None
    assert eng._state(ch_b).active_suggestion_id == f"sug-b-{i}"
