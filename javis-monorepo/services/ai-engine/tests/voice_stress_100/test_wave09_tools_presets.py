"""Wave 9 (S81-S90, 200 cases): Backend 5 Tools, 225+ Preset STEM Catalog, Dirty Param Filtering & Safe Fallback."""
import asyncio
import json
import math
import os
import sys
from typing import Any, Dict, List

import pytest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))

from routers import voice_live_ws, whiteboard_sync_ws


class FakeBoard:
    def __init__(self) -> None:
        self.received: List[Dict[str, Any]] = []

    async def send_text(self, payload: str) -> None:
        self.received.append(json.loads(payload))


def _attach_board(channel: str) -> FakeBoard:
    board = FakeBoard()
    whiteboard_sync_ws._boards[channel] = {board}  # type: ignore[assignment]
    return board


def _detach_board(channel: str) -> None:
    whiteboard_sync_ws._boards.pop(channel, None)


def _run_tool(chan: str, source: str, name: str, raw_args: Any, state: Dict[str, Any]):
    return asyncio.run(voice_live_ws.execute_voice_tool(chan, source, name, raw_args, state))


# ============================================================
# S81 (20 cases): open_simulation — Cơ học & Chất lưu
# ============================================================
S81_CASES = [
    ("S81-01", "PHYS_FLUID_PRESSURE", {"rhoO": 800, "rho": 1000, "h": 3}),
    ("S81-02", "PHYS_MOMENT_LEVER", {"d1": 2, "m1": 10, "d2": 4, "m2": 5}),
    ("S81-03", "PHYS_NEWTON_LAWS", {"F": 20, "m": 4}),
    ("S81-04", "PHYS_SPRING_HOOKE", {"k": 100, "m": 2}),
    ("S81-05", "PHYS_FREE_FALL", {"h": 45, "g": 9.8}),
    ("S81-06", "PHYS_KINEMATICS_1D", {"v0": 10, "a": 2}),
    ("S81-07", "PHYS_RELATIVE_VELOCITY", {"v1": 12, "v2": 5}),
    ("S81-08", "PHYS_FORCE_COMPOSITION", {"F1": 30, "F2": 40}),
    ("S81-09", "PHYS_WORK_ENERGY", {"m": 5, "h": 10}),
    ("S81-10", "PHYS_COLLISION_1D", {"m1": 2, "m2": 3}),
    ("S81-11", "PHYS_CIRCULAR_MOTION", {"r": 4, "v": 8}),
    ("S81-12", "PHYS_SHM", {"A": 5, "omega": 2}),
    ("S81-13", "PHYS_WAVE_MECH", {"f": 2, "lambda": 4}),
    ("S81-14", "PHYS_NEWTON_CRADLE", {"n": 5}),
    ("S81-15", "PHYS_LAB_PENDULUM_G", {"L": 1.2}),
    ("S81-16", "PHYS_LAB_HOOKE", {"k": 50}),
    ("S81-17", "PHYS_LAB_FRICTION", {"mu": 0.3}),
    ("S81-18", "PHYS_LAB_PROJECTILE_HORIZONTAL", {"v0": 15}),
    ("S81-19", "PHYS_LAB_BOYLE", {"P": 101.3}),
    ("S81-20", "PHYS_LAB_LEVER_MOMENT", {"d1": 1.5}),
]


@pytest.mark.parametrize("case_id,tid,params", S81_CASES, ids=[c[0] for c in S81_CASES])
def test_s81_mechanics_fluids_presets(case_id: str, tid: str, params: Dict[str, float]):
    chan = f"s81-{case_id}"
    board = _attach_board(chan)
    try:
        state: Dict[str, Any] = {}
        res, is_err = _run_tool(chan, "whiteboard", "open_simulation", {"template_id": tid, "params": params}, state)
        assert is_err is False
        assert res["ok"] is True
        assert res["template_id"] == tid
        assert state["open_template_id"] == tid
        cmds = [m for m in board.received if m.get("type") == "VOICE_COMMAND"]
        assert len(cmds) == 1
        assert cmds[0]["action"] == "OPEN_SIM"
        assert cmds[0]["templateId"] == tid
        assert cmds[0]["params"] == params
    finally:
        _detach_board(chan)


# ============================================================
# S82 (20 cases): open_simulation — Điện từ, Quang học & Nhiệt
# ============================================================
S82_CASES = [
    ("S82-01", "PHYS_ELECTROMAGNET", {"x": -10, "I": 3, "N": 400}),
    ("S82-02", "PHYS_EM_INDUCTION", {"v": 4}),
    ("S82-03", "PHYS_DC_CIRCUIT", {"U": 12, "R": 6}),
    ("S82-04", "PHYS_ELECTRIC_FIELD", {"q1": 5, "q2": -5}),
    ("S82-05", "PHYS_MAGNETIC_FIELD", {"B": 0.5}),
    ("S82-06", "PHYS_YOUNG_INTERFERENCE", {"a": 1.0, "D": 2.0}),
    ("S82-07", "PHYS_CAPACITOR", {"C": 100}),
    ("S82-08", "PHYS_OSCILLOSCOPE", {"f": 50}),
    ("S82-09", "PHYS_EM_WAVE_3D", {"f": 10}),
    ("S82-10", "PHYS_EM_SPECTRUM", {"lambda": 550}),
    ("S82-11", "PHYS_TRANSFORMER_GRID", {"N1": 200, "N2": 400}),
    ("S82-12", "PHYS_HEAT_CALORIMETRY", {"m": 1, "T": 80}),
    ("S82-13", "PHYS_THERMOMETER", {"T": 37}),
    ("S82-14", "PHYS_KINETIC_GAS_PARTICLES", {"T": 300}),
    ("S82-15", "PHYS_STATES_OF_MATTER", {"T": 100}),
    ("S82-16", "PHYS_LAB_OHM_LAW", {"U": 6}),
    ("S82-17", "PHYS_LAB_EM_INDUCTION", {"v": 2}),
    ("S82-18", "PHYS_LAB_MAGNETIC_FORCE", {"I": 2.5}),
    ("S82-19", "PHYS_LAB_WAVE_INTERFERENCE", {"f": 15}),
    ("S82-20", "PHYS_LAB_CAPACITOR_RC", {"R": 10}),
]


@pytest.mark.parametrize("case_id,tid,params", S82_CASES, ids=[c[0] for c in S82_CASES])
def test_s82_em_optics_thermal_presets(case_id: str, tid: str, params: Dict[str, float]):
    chan = f"s82-{case_id}"
    board = _attach_board(chan)
    try:
        state: Dict[str, Any] = {}
        res, is_err = _run_tool(chan, "whiteboard", "open_simulation", {"template_id": tid, "params": params}, state)
        assert is_err is False
        assert res["ok"] is True
        assert res["template_id"] == tid
        cmds = [m for m in board.received if m.get("type") == "VOICE_COMMAND"]
        assert cmds and cmds[0]["templateId"] == tid
    finally:
        _detach_board(chan)


# ============================================================
# S83 (20 cases): open_simulation — Hóa học & Sinh học
# ============================================================
S83_CASES = [
    ("S83-01", "CHEM_LAB_BENCH"),
    ("S83-02", "CHEM_LAB_NA_MG_WATER"),
    ("S83-03", "CHEM_LAB_RATE_TEMP"),
    ("S83-04", "CHEM_LAB_CL2_I2_STARCH"),
    ("S83-05", "CHEM_LAB_CARBONATE_ACID"),
    ("S83-06", "CHEM_LAB_CONDUCTIVITY"),
    ("S83-07", "CHEM_LAB_REDOX_FE"),
    ("S83-08", "CHEM_LAB_NEUTRAL_TEMP"),
    ("S83-09", "CHEM_LAB_RATE_CONC"),
    ("S83-10", "CHEM_LAB_HCL_METALS"),
    ("S83-11", "BIO_LAB_BIOMOLECULES"),
    ("S83-12", "BIO_LAB_CELL_OBSERVE"),
    ("S83-13", "BIO_LAB_PLASMOLYSIS"),
    ("S83-14", "BIO_LAB_ENZYME"),
    ("S83-15", "BIO_LAB_MITOSIS_SLIDE"),
    ("S83-16", "BIO_LAB_LEAF_STARCH"),
    ("S83-17", "BIO_LAB_DNA_EXTRACT"),
    ("S83-18", "BIO_LAB_CHROMOSOME_MUTATION"),
    ("S83-19", "BIO_LAB_MINI_ECOSYSTEM"),
    ("S83-20", "BIO_ECOLOGICAL_LIMITS"),
]


@pytest.mark.parametrize("case_id,tid", S83_CASES, ids=[c[0] for c in S83_CASES])
def test_s83_chem_bio_presets(case_id: str, tid: str):
    chan = f"s83-{case_id}"
    board = _attach_board(chan)
    try:
        state: Dict[str, Any] = {}
        res, is_err = _run_tool(chan, "whiteboard", "open_simulation", {"template_id": tid}, state)
        assert is_err is False
        assert res["ok"] is True
        assert res["title"]
        cmds = [m for m in board.received if m.get("type") == "VOICE_COMMAND"]
        assert len(cmds) == 1 and cmds[0]["templateId"] == tid
    finally:
        _detach_board(chan)


# ============================================================
# S84 (20 cases): open_simulation — Toán học & Đồ thị
# ============================================================
S84_CASES = [
    ("S84-01", "MATH_UNIT_CIRCLE"),
    ("S84-02", "MATH_TRIANGLE_SOLVER"),
    ("S84-03", "MATH_VECTOR_2D"),
    ("S84-04", "MATH_VECTOR_3D"),
    ("S84-05", "MATH_ANALYTIC_LINE_CIRCLE"),
    ("S84-06", "MATH_CONIC_LAB"),
    ("S84-07", "MATH_SET_LOGIC"),
    ("S84-08", "MATH_COUNTING_TREE"),
    ("S84-09", "MATH_STAT_DESCRIPTIVE"),
    ("S84-10", "MATH_APPROX_ERROR"),
    ("S84-11", "MATH_SEQUENCE_LAB"),
    ("S84-12", "MATH_LIMIT_CONTINUITY"),
    ("S84-13", "MATH_SPACE_RELATIONS"),
    ("S84-14", "MATH_DERIVATIVE_LAB"),
    ("S84-15", "MATH_FUNCTION_STUDY"),
    ("S84-16", "MATH_INTEGRAL_AREA"),
    ("S84-17", "MATH_QUADRIC_SURFACES"),
    ("S84-18", "MATH_QUADRATIC"),
    ("S84-19", "MATH_EXP_LOG"),
    ("S84-20", "MATH_PROBABILITY_LAB"),
]


@pytest.mark.parametrize("case_id,tid", S84_CASES, ids=[c[0] for c in S84_CASES])
def test_s84_math_presets(case_id: str, tid: str):
    chan = f"s84-{case_id}"
    board = _attach_board(chan)
    try:
        state: Dict[str, Any] = {}
        res, is_err = _run_tool(chan, "whiteboard", "open_simulation", {"template_id": tid}, state)
        assert is_err is False
        assert res["ok"] is True
        cmds = [m for m in board.received if m.get("type") == "VOICE_COMMAND"]
        assert cmds[0]["templateId"] == tid
    finally:
        _detach_board(chan)


# ============================================================
# S85 (20 cases): visualize_expression — Biểu thức Toán/Hóa/Hình học
# ============================================================
S85_VALID = [
    ("S85-01", "y = x^2 - 2x + 1"),
    ("S85-02", "y = sin(2x)"),
    ("S85-03", "y = cos(x) + 1"),
    ("S85-04", "y = 2x + 3"),
    ("S85-05", "Fe + 2HCl -> FeCl2 + H2"),
    ("S85-06", "H2SO4 + BaCl2 -> BaSO4 + 2HCl"),
    ("S85-07", "NaOH + HCl -> NaCl + H2O"),
    ("S85-08", "Cu + 2AgNO3 -> Cu(NO3)2 + 2Ag"),
    ("S85-09", "Cho tam giác ABC có AB = 5 cm, AC = 2 mm"),
    ("S85-10", "Cho tam giác ABC và tam giác HGK"),
    ("S85-11", "Kẻ đường cao AH"),
    ("S85-12", "D là trung điểm của AB"),
    ("S85-13", "O' là tâm đường tròn nội tiếp"),
    ("S85-14", "AC bằng 2 mm"),
    ("S85-15", "Cho hình chóp S.ABCD có SA vuông góc với đáy"),
    ("S85-16", "Cho hình hộp chữ nhật ABCD.A'B'C'D' có AB = 40 mm, AD = 3 cm, AA' = 0,5 dm"),
    ("S85-17", "Cho đường tròn tâm O bán kính 30 mm"),
    ("S85-18", "y = log2(x)"),
]


@pytest.mark.parametrize("case_id,expr", S85_VALID, ids=[c[0] for c in S85_VALID])
def test_s85_visualize_expression_valid(case_id: str, expr: str):
    chan = f"s85-{case_id}"
    board = _attach_board(chan)
    try:
        res, is_err = _run_tool(chan, "whiteboard", "visualize_expression", {"text": expr}, {})
        assert is_err is False
        assert res["ok"] is True
        assert res["text"] == expr
        cmds = [m for m in board.received if m.get("type") == "VOICE_COMMAND"]
        assert len(cmds) == 1
        assert cmds[0]["action"] == "VISUALIZE_TEXT"
        assert cmds[0]["text"] == expr
    finally:
        _detach_board(chan)


@pytest.mark.parametrize("case_id,bad", [("S85-19", ""), ("S85-20", "   \t\n ")], ids=["S85-19", "S85-20"])
def test_s85_visualize_expression_rejects_empty(case_id: str, bad: str):
    chan = f"s85-{case_id}"
    board = _attach_board(chan)
    try:
        res, is_err = _run_tool(chan, "whiteboard", "visualize_expression", {"text": bad}, {})
        assert is_err is True
        assert res["ok"] is False
        assert len(board.received) == 0
    finally:
        _detach_board(chan)


# ============================================================
# S86 (20 cases): board_control — Đóng, 2D/3D, Xóa, Hoàn tác, Trang mới & Chặn lệnh lạ
# ============================================================
S86_CASES = [
    ("S86-01", {"action": "close_sim"}, False, "close_sim", None),
    ("S86-02", {"action": "toggle_3d", "mode": "3d"}, False, "toggle_3d", "3d"),
    ("S86-03", {"action": "toggle_3d", "mode": "2d"}, False, "toggle_3d", "2d"),
    ("S86-04", {"action": "toggle_3d", "mode": "toggle"}, False, "toggle_3d", "toggle"),
    ("S86-05", {"action": "toggle_3d", "mode": "3D"}, False, "toggle_3d", "3d"),
    ("S86-06", {"action": "toggle_3d", "mode": "2D"}, False, "toggle_3d", "2d"),
    ("S86-07", {"action": "toggle_3d", "mode": "invalid"}, False, "toggle_3d", "toggle"),
    ("S86-08", {"action": "toggle_3d"}, False, "toggle_3d", "toggle"),
    ("S86-09", {"action": "clear_board"}, False, "clear_board", None),
    ("S86-10", {"action": "undo"}, False, "undo", None),
    ("S86-11", {"action": "next_page"}, False, "next_page", None),
    ("S86-12", {"action": "close_sim", "mode": "3d"}, False, "close_sim", None),
    ("S86-13", {"action": "clear_board", "mode": "2d"}, False, "clear_board", None),
    ("S86-14", {"action": "undo", "mode": "toggle"}, False, "undo", None),
    ("S86-15", {"action": "delete_all"}, True, None, None),
    ("S86-16", {"action": "shutdown"}, True, None, None),
    ("S86-17", {"action": ""}, True, None, None),
    ("S86-18", {"action": "zoom_in"}, True, None, None),
    ("S86-19", {"action": "eval"}, True, None, None),
    ("S86-20", {}, True, None, None),
]


@pytest.mark.parametrize("case_id,args,exp_err,exp_ctrl,exp_mode", S86_CASES, ids=[c[0] for c in S86_CASES])
def test_s86_board_control(case_id: str, args: Dict[str, Any], exp_err: bool, exp_ctrl: Any, exp_mode: Any):
    chan = f"s86-{case_id}"
    board = _attach_board(chan)
    try:
        state: Dict[str, Any] = {"open_template_id": "PHYS_FLUID_PRESSURE"}
        res, is_err = _run_tool(chan, "whiteboard", "board_control", args, state)
        assert is_err is exp_err
        if not exp_err:
            assert res["ok"] is True
            assert res["control"] == exp_ctrl
            assert res["mode"] == exp_mode
            if exp_ctrl == "close_sim":
                assert state["open_template_id"] is None
            cmds = [m for m in board.received if m.get("type") == "VOICE_COMMAND"]
            assert cmds[0]["action"] == "BOARD_CONTROL"
            assert cmds[0]["control"] == exp_ctrl
        else:
            assert res["ok"] is False
            assert len(board.received) == 0
    finally:
        _detach_board(chan)


# ============================================================
# S87 (20 cases): ask_board & Action-Only Silence (tts=0)
# ============================================================
S87_QUESTIONS = [
    ("S87-01", "Vì sao vật nổi trong nước?"),
    ("S87-02", "Giải thích lực đẩy Archimedes"),
    ("S87-03", "Vì sao xuất hiện dòng điện cảm ứng khi đẩy nam châm?"),
    ("S87-04", "Định luật Ohm cho toàn mạch phát biểu thế nào?"),
    ("S87-05", "Tại sao trọng tâm chia trung tuyến theo tỉ lệ 2:1?"),
    ("S87-06", "Bất đẳng thức tam giác là gì?"),
    ("S87-07", "Khi nào hai tam giác đồng dạng?"),
    ("S87-08", "Công thức tính thể tích hình chóp là gì?"),
    ("S87-09", "Vì sao cần chất xúc tác MnO2 cho H2O2?"),
    ("S87-10", "Giải thích hiện tượng giao thoa ánh sáng"),
    ("S87-11", "Điều kiện cân bằng của đòn bẩy là gì?"),
    ("S87-12", "Vì sao đường cao trong tam giác tù nằm ngoài tam giác?"),
    ("S87-13", "Góc nội tiếp chắn nửa đường tròn bằng bao nhiêu độ?"),
    ("S87-14", "Công thức định luật Hooke là gì?"),
    ("S87-15", "Phân biệt nguyên phân và giảm phân"),
]


@pytest.mark.parametrize("case_id,q", S87_QUESTIONS, ids=[c[0] for c in S87_QUESTIONS])
def test_s87_ask_board_valid(case_id: str, q: str):
    chan = f"s87-{case_id}"
    board = _attach_board(chan)
    try:
        res, is_err = _run_tool(chan, "whiteboard", "ask_board", {"question": q}, {})
        assert is_err is False
        assert res["ok"] is True
        cmds = [m for m in board.received if m.get("type") == "VOICE_COMMAND"]
        assert cmds[0]["action"] == "ASK_BOARD"
        assert cmds[0]["question"] == q
    finally:
        _detach_board(chan)


def test_s87_16_ask_board_rejects_empty():
    res, is_err = _run_tool("s87-16", "whiteboard", "ask_board", {"question": ""}, {})
    assert is_err is True and res["error"] == "empty_question"


def test_s87_17_system_instruction_tts0_action_only():
    prompt = voice_live_ws.build_system_instruction(tts_enabled=False)
    assert "Action-Only" in prompt
    assert "tts=0" in prompt
    assert "TUYỆT ĐỐI KHÔNG trò chuyện" in prompt


def test_s87_18_system_instruction_tts1_short_confirm():
    prompt = voice_live_ws.build_system_instruction(tts_enabled=True)
    assert "tối đa 12 từ" in prompt


def test_s87_19_system_instruction_mentions_unit_preservation():
    prompt = voice_live_ws.build_system_instruction(tts_enabled=False)
    assert "cm, dm, m, mm" in prompt


def test_s87_20_system_instruction_mentions_prime_point_preservation():
    prompt = voice_live_ws.build_system_instruction(tts_enabled=False)
    assert "O'" in prompt


# ============================================================
# S88 (20 cases): 5-Tool Declarations, Boundaries & Malformed Inputs
# ============================================================
def test_s88_01_exactly_five_tools():
    specs = voice_live_ws._raw_tool_specs()
    names = [s["name"] for s in specs]
    assert names == ["open_simulation", "update_simulation_params", "visualize_expression", "ask_board", "board_control"]


def test_s88_02_live_interaction_tools_format():
    tools = voice_live_ws.build_live_interaction_tools()
    assert len(tools) == 5
    for t in tools:
        assert t["type"] == "function"
        assert "name" in t and "parameters" in t


def test_s88_03_open_sim_requires_template_id():
    spec = next(s for s in voice_live_ws._raw_tool_specs() if s["name"] == "open_simulation")
    assert "template_id" in spec["parameters"]["required"]


def test_s88_04_visualize_requires_text():
    spec = next(s for s in voice_live_ws._raw_tool_specs() if s["name"] == "visualize_expression")
    assert "text" in spec["parameters"]["required"]


def test_s88_05_ask_board_requires_question():
    spec = next(s for s in voice_live_ws._raw_tool_specs() if s["name"] == "ask_board")
    assert "question" in spec["parameters"]["required"]


def test_s88_06_board_control_enum_matches_allowed():
    spec = next(s for s in voice_live_ws._raw_tool_specs() if s["name"] == "board_control")
    assert set(spec["parameters"]["properties"]["action"]["enum"]) == set(voice_live_ws.ALLOWED_BOARD_CONTROLS)


def test_s88_07_board_control_mode_enum_matches_allowed():
    spec = next(s for s in voice_live_ws._raw_tool_specs() if s["name"] == "board_control")
    assert set(spec["parameters"]["properties"]["mode"]["enum"]) == set(voice_live_ws.ALLOWED_3D_MODES)


def test_s88_08_update_params_schema_has_targets_deltas_amounts():
    spec = next(s for s in voice_live_ws._raw_tool_specs() if s["name"] == "update_simulation_params")
    props = spec["parameters"]["properties"]
    for k in ("params", "deltas", "targets", "amounts", "animate", "duration_ms", "template_id"):
        assert k in props


def test_s88_09_prompt_routes_geometry_to_visualize_expression():
    prompt = voice_live_ws.build_system_instruction(tts_enabled=False)
    assert "cho tam giác ABC" in prompt
    assert "visualize_expression" in prompt


def test_s88_10_prompt_routes_archimedes_phonetics():
    prompt = voice_live_ws.build_system_instruction(tts_enabled=False)
    for tok in ("ascimet", "acsinmet", "PHYS_FLUID_PRESSURE"):
        assert tok in prompt


def test_s88_11_prompt_routes_oscillate_iron_core():
    prompt = voice_live_ws.build_system_instruction(tts_enabled=False)
    assert "oscillate" in prompt and "PHYS_ELECTROMAGNET" in prompt


@pytest.mark.parametrize(
    "case_id,tool_name,raw_args",
    [
        ("S88-12", "unknown_tool", {"x": 1}),
        ("S88-13", "", {"x": 1}),
        ("S88-14", "exec_shell", {"cmd": "ls"}),
        ("S88-15", "open_simulation", "not-valid-json{"),
        ("S88-16", "open_simulation", None),
        ("S88-17", "open_simulation", [1, 2, 3]),
        ("S88-18", "visualize_expression", "not-json"),
        ("S88-19", "ask_board", 12345),
        ("S88-20", "board_control", None),
    ],
    ids=[f"S88-{i}" for i in range(12, 21)],
)
def test_s88_unknown_tool_and_malformed_args(case_id: str, tool_name: str, raw_args: Any):
    res, is_err = _run_tool(f"s88-{case_id}", "whiteboard", tool_name, raw_args, {})
    assert is_err is True
    assert res["ok"] is False


# ============================================================
# S89 (20 cases): _clean_params & update_simulation_params Dirty Inputs
# ============================================================
S89_CLEAN_CASES = [
    ("S89-01", {"x": 5, "y": True, "z": False}, {"x": 5.0}),
    ("S89-02", {"a": float("nan"), "b": 3.5}, {"b": 3.5}),
    ("S89-03", {"a": float("inf"), "b": float("-inf"), "c": -2}, {"c": -2.0}),
    ("S89-04", {"a": None, "b": "abc", "c": "4.25"}, {"c": 4.25}),
    ("S89-05", {"": 10, "   ": 20, " h ": 5}, {"h": 5.0}),
    ("S89-06", {"a": [1, 2], "b": {"k": 1}, "c": 0}, {"c": 0.0}),
    ("S89-07", None, {}),
    ("S89-08", "invalid", {}),
    ("S89-09", [1, 2, 3], {}),
    ("S89-10", {"rhoO": "800", "rho": 1000, "h": "2.5"}, {"rhoO": 800.0, "rho": 1000.0, "h": 2.5}),
]


@pytest.mark.parametrize("case_id,raw,expected", S89_CLEAN_CASES, ids=[c[0] for c in S89_CLEAN_CASES])
def test_s89_clean_params(case_id: str, raw: Any, expected: Dict[str, float]):
    cleaned = voice_live_ws._clean_params(raw)
    assert cleaned == expected
    for v in cleaned.values():
        assert math.isfinite(v)


S89_UPDATE_CASES = [
    ("S89-11", {"targets": {"x": "closer", "y": "hack_op"}}, False, {"x": "closer"}, {}),
    ("S89-12", {"targets": {"x": "OSCILLATE"}}, False, {"x": "oscillate"}, {}),
    ("S89-13", {"targets": {"x": "STOP"}}, False, {"x": "stop"}, {}),
    ("S89-14", {"targets": {"x": "invalid_only"}}, True, {}, {}),
    ("S89-15", {"params": {"x": True, "y": float("nan")}}, True, {}, {}),
    ("S89-16", {"targets": {"x": "closer"}, "amounts": {"x": -5, "y": 0}}, False, {"x": "closer"}, {}),
    ("S89-17", {"targets": {"x": "closer"}, "amounts": {"x": 4}}, False, {"x": "closer"}, {"x": 4.0}),
    ("S89-18", {"deltas": {"x": 6, "bad": float("inf")}}, False, {}, {}),
    ("S89-19", {"params": {"h": 5}, "duration_ms": 999999}, False, {}, {}),
    ("S89-20", {"params": {"h": 5}, "duration_ms": -500}, False, {}, {}),
]


@pytest.mark.parametrize("case_id,args,exp_err,exp_targets,exp_amounts", S89_UPDATE_CASES, ids=[c[0] for c in S89_UPDATE_CASES])
def test_s89_update_simulation_params_sanitization(
    case_id: str, args: Dict[str, Any], exp_err: bool, exp_targets: Dict[str, str], exp_amounts: Dict[str, float]
):
    chan = f"s89-{case_id}"
    board = _attach_board(chan)
    try:
        state: Dict[str, Any] = {"open_template_id": "PHYS_ELECTROMAGNET"}
        res, is_err = _run_tool(chan, "whiteboard", "update_simulation_params", args, state)
        assert is_err is exp_err
        if not exp_err:
            cmds = [m for m in board.received if m.get("type") == "VOICE_COMMAND"]
            assert len(cmds) == 1
            assert cmds[0]["targets"] == exp_targets
            assert cmds[0]["amounts"] == exp_amounts
            assert 0 <= cmds[0]["durationMs"] <= 15000
    finally:
        _detach_board(chan)


# ============================================================
# S90 (20 cases): Invalid / Non-existent Preset Rejection & Catalog Integrity
# ============================================================
S90_BAD_IDS = [
    ("S90-01", "NON_EXISTENT_PRESET"),
    ("S90-02", "PHYS_ARCHIMEDES_FAKE"),
    ("S90-03", "PHYS_ASCIMET"),
    ("S90-04", "MATH_TRIANGLE_DRAW"),
    ("S90-05", ""),
    ("S90-06", "   "),
    ("S90-07", "phys_fluid_pressure"),
    ("S90-08", "CHEM_FAKE_999"),
    ("S90-09", "BIO_FAKE_999"),
    ("S90-10", "../etc/passwd"),
    ("S90-11", "PHYS_FLUID_PRESSURE; DROP TABLE"),
    ("S90-12", "null"),
]


@pytest.mark.parametrize("case_id,bad_id", S90_BAD_IDS, ids=[c[0] for c in S90_BAD_IDS])
def test_s90_open_sim_rejects_unknown_id(case_id: str, bad_id: str):
    chan = f"s90-{case_id}"
    board = _attach_board(chan)
    try:
        res, is_err = _run_tool(chan, "whiteboard", "open_simulation", {"template_id": bad_id}, {})
        assert is_err is True
        assert res["ok"] is False
        assert res["error"] == "unknown_template_id"
        assert len(board.received) == 0
    finally:
        _detach_board(chan)


@pytest.mark.parametrize(
    "case_id,bad_id",
    [("S90-13", "FAKE_SIM_1"), ("S90-14", "FAKE_SIM_2"), ("S90-15", "PHYS_UNKNOWN")],
    ids=["S90-13", "S90-14", "S90-15"],
)
def test_s90_update_params_rejects_unknown_template(case_id: str, bad_id: str):
    chan = f"s90-{case_id}"
    board = _attach_board(chan)
    try:
        res, is_err = _run_tool(chan, "whiteboard", "update_simulation_params", {"template_id": bad_id, "params": {"x": 1}}, {})
        assert is_err is True
        assert res["error"] == "unknown_template_id"
        assert len(board.received) == 0
    finally:
        _detach_board(chan)


def test_s90_16_catalog_has_at_least_220_presets():
    cat = voice_live_ws.load_preset_catalog()
    assert len(cat) >= 220


def test_s90_17_catalog_all_items_have_valid_metadata():
    cat = voice_live_ws.load_preset_catalog()
    for pid, meta in cat.items():
        assert pid == meta["id"]
        assert meta["title"]
        assert meta["engine"] in {"PHYSICS", "CHEMISTRY", "BIOLOGY", "MATH"}


def test_s90_18_custom_vocab_respects_limit():
    vocab = voice_live_ws.build_custom_vocabulary(limit=500)
    assert 50 <= len(vocab) <= 500


def test_s90_19_custom_vocab_contains_core_stem_terms():
    vocab = set(voice_live_ws.build_custom_vocabulary(limit=1000))
    for term in ("Archimedes", "Ác-si-mét", "đòn bẩy", "nam châm điện", "tam giác", "đường tròn"):
        assert term in vocab


def test_s90_20_open_sim_accepts_json_string_args():
    chan = "s90-20"
    board = _attach_board(chan)
    try:
        raw = json.dumps({"template_id": "PHYS_FLUID_PRESSURE", "params": {"h": 4}})
        res, is_err = _run_tool(chan, "whiteboard", "open_simulation", raw, {})
        assert is_err is False and res["ok"] is True and res["params"] == {"h": 4.0}
    finally:
        _detach_board(chan)
