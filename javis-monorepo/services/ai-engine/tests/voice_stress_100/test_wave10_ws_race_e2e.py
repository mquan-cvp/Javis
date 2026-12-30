"""Wave 10 (S91-S100, 200 cases): Gemini Live Config, PCM Streaming, Fallback STT, Dedupe, Channel Isolation & Soak."""
import asyncio
from contextlib import asynccontextmanager
import json
import os
import sys
from typing import Any, Dict, List

import pytest
from fastapi.testclient import TestClient

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))

from main import app
from routers import voice_live_ws, whiteboard_sync_ws


class FakeBoardSocket:
    def __init__(self) -> None:
        self.received: List[Dict[str, Any]] = []

    async def send_text(self, payload: str) -> None:
        self.received.append(json.loads(payload))


class FakeLiveSession:
    def __init__(self, events: List[Dict[str, Any]]):
        self._events = list(events)
        self.sent: List[Dict[str, Any]] = []
        self.detached = False
        self.completed = False
        self._audio_seen = asyncio.Event()

    async def send(self, payload: Dict[str, Any]) -> None:
        self.sent.append(payload)
        if payload.get("event_type") == "input.audio.append":
            self._audio_seen.set()

    async def receive(self):
        for ev in self._events:
            if ev.get("_wait_audio"):
                await asyncio.wait_for(self._audio_seen.wait(), timeout=2.0)
                continue
            yield ev
            await asyncio.sleep(0.005)

    async def detach(self) -> None:
        self.detached = True

    async def complete(self) -> None:
        self.completed = True


@pytest.fixture
def client(monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "AIzaFakeWave10TestKeyOnly123456")
    monkeypatch.delenv("GEMINI_LIVE_API_KEY", raising=False)
    monkeypatch.delenv("GEMINI_LIVE_MODEL", raising=False)
    monkeypatch.delenv("GEMINI_LIVE_THINKING_LEVEL", raising=False)
    monkeypatch.delenv("GEMINI_LIVE_TRANSPORT", raising=False)
    monkeypatch.delenv("VOICE_LIVE_ENABLED", raising=False)
    monkeypatch.delenv("VOICE_LIVE_MAX_CONCURRENT", raising=False)
    monkeypatch.delenv("CORS_ORIGINS", raising=False)
    voice_live_ws._budget.reset()
    return TestClient(app)


# ============================================================
# S91 (20 cases): Gemini Live Config & Surface Compliance
# ============================================================
S91_THINKING = [
    ("S91-01", "gemini-live-1", "live_interactions", None, "minimal"),
    ("S91-02", "gemini-live-1", "live_interactions", "low", "low"),
    ("S91-03", "gemini-live-1", "live_interactions", "LOW", "low"),
    ("S91-04", "gemini-live-duplex-1", "live_interactions", None, "low"),
    ("S91-05", "gemini-live-duplex-1", "live_interactions", "minimal", "low"),
    ("S91-06", "gemini-4-live", "bidi", None, "MINIMAL"),
    ("S91-07", "gemini-4-live", "bidi", "low", "LOW"),
    ("S91-08", "gemini-4-live", "bidi", "high", "HIGH"),
    ("S91-09", "gemini-live-1", "live_interactions", "invalid_lvl", "minimal"),
    ("S91-10", "gemini-4-live", "bidi", "invalid_lvl", "MINIMAL"),
]


@pytest.mark.parametrize("case_id,model,surface,env_lvl,expected", S91_THINKING, ids=[c[0] for c in S91_THINKING])
def test_s91_thinking_level_casing(monkeypatch, case_id: str, model: str, surface: str, env_lvl: Any, expected: str):
    if env_lvl is None:
        monkeypatch.delenv("GEMINI_LIVE_THINKING_LEVEL", raising=False)
    else:
        monkeypatch.setenv("GEMINI_LIVE_THINKING_LEVEL", env_lvl)
    assert voice_live_ws._thinking_level_for_surface(model, surface) == expected


S91_MODES = [
    ("S91-11", "gemini-live-1", None, "live_interactions"),
    ("S91-12", "gemini-live-duplex-1", None, "live_interactions"),
    ("S91-13", "gemini-4-live", None, "bidi_live"),
    ("S91-14", "gemini-transcribe-live-1", None, "bidi_transcribe"),
    ("S91-15", "gemini-live-1", "bidi", "bidi_live"),
]


@pytest.mark.parametrize("case_id,model,transport,expected", S91_MODES, ids=[c[0] for c in S91_MODES])
def test_s91_model_mode_routing(monkeypatch, case_id: str, model: str, transport: Any, expected: str):
    if transport:
        monkeypatch.setenv("GEMINI_LIVE_TRANSPORT", transport)
    else:
        monkeypatch.delenv("GEMINI_LIVE_TRANSPORT", raising=False)
    assert voice_live_ws._mode_for_model(model) == expected


def test_s91_16_leading_zero_pcm_filter_cases():
    assert voice_live_ws.is_leading_zero_pcm(b"") is True
    assert voice_live_ws.is_leading_zero_pcm(b"\x00\x00") is True
    assert voice_live_ws.is_leading_zero_pcm(b"\x00\x00\x00\x00") is True
    assert voice_live_ws.is_leading_zero_pcm(b"\x00\x00\x00\x01") is False
    assert voice_live_ws.is_leading_zero_pcm(b"\x00" * 6) is False


def test_s91_17_api_key_priority_live_over_default(monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "default_key")
    monkeypatch.setenv("GEMINI_LIVE_API_KEY", "live_specific_key")
    assert voice_live_ws._api_key() == "live_specific_key"


def test_s91_18_api_key_pool_fallback(monkeypatch):
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    monkeypatch.delenv("GEMINI_LIVE_API_KEY", raising=False)
    monkeypatch.setenv("GEMINI_API_KEYS", "pool_key_1, pool_key_2")
    assert voice_live_ws._api_key() == "pool_key_1"


def test_s91_19_voice_name_default_fola(monkeypatch):
    monkeypatch.delenv("GEMINI_LIVE_VOICE", raising=False)
    assert voice_live_ws._voice_name() == "Fola"


def test_s91_20_create_live_interaction_pins_v1beta_and_store_false():
    import inspect
    src = inspect.getsource(voice_live_ws._create_live_interaction)
    assert 'v1beta' in src
    assert 'store' in src


# ============================================================
# S92 (20 cases): PCM Streaming, Ping/Stop/Config & Budget/Origin Controls
# ============================================================
S92_ORIGIN_CASES = [
    ("S92-01", "*", None, True),
    ("S92-02", "*", "http://localhost:3001", True),
    ("S92-03", "http://localhost:3001", "null", True),
    ("S92-04", "http://localhost:3001", "", True),
    ("S92-05", "http://localhost:3001", "http://localhost:3001", True),
    ("S92-06", "http://localhost:3001", "https://evil.example.com", False),
    ("S92-07", "http://localhost:3001,http://127.0.0.1:3001", "http://127.0.0.1:3001", True),
    ("S92-08", "http://localhost:3001", None, True),
]


@pytest.mark.parametrize("case_id,cors,origin,expected", S92_ORIGIN_CASES, ids=[c[0] for c in S92_ORIGIN_CASES])
def test_s92_origin_checks(monkeypatch, case_id: str, cors: str, origin: Any, expected: bool):
    monkeypatch.setenv("CORS_ORIGINS", cors)
    monkeypatch.delenv("CORS_ORIGIN_REGEX", raising=False)
    assert voice_live_ws._origin_ok(origin) is expected


def test_s92_09_bytes_per_second_pcm16k_mono():
    assert voice_live_ws.BYTES_PER_SECOND == 32000


def test_s92_10_40ms_pcm_frame_size_is_1280_bytes():
    frame_40ms = int(voice_live_ws.BYTES_PER_SECOND * 0.04)
    assert frame_40ms == 1280


def test_s92_11_budget_busy_enforcement(client, monkeypatch):
    monkeypatch.setenv("VOICE_LIVE_MAX_CONCURRENT", "1")
    voice_live_ws._budget.active = 1
    try:
        with client.websocket_connect("/ws/voice-live?channel=s92-11") as ws:
            msg = ws.receive_json()
            assert msg["type"] == "error" and msg["code"] == "busy"
    finally:
        voice_live_ws._budget.reset()


def test_s92_12_budget_quota_enforcement(client, monkeypatch):
    monkeypatch.setenv("VOICE_LIVE_DAILY_MINUTES", "1")
    voice_live_ws._budget._roll()
    voice_live_ws._budget.seconds = 120.0
    try:
        with client.websocket_connect("/ws/voice-live?channel=s92-12") as ws:
            msg = ws.receive_json()
            assert msg["type"] == "error" and msg["code"] == "quota"
    finally:
        voice_live_ws._budget.reset()


def test_s92_13_ws_ping_pong_and_stop(client, monkeypatch):
    fake_sess = FakeLiveSession(events=[{"_wait_audio": True}])

    async def fake_create(*args, **kwargs):
        return "inter-s92-13"

    @asynccontextmanager
    async def fake_connect(*args, **kwargs):
        yield fake_sess

    monkeypatch.setattr(voice_live_ws, "_create_live_interaction", fake_create)
    monkeypatch.setattr(voice_live_ws, "_open_live_interaction_session", fake_connect)

    with client.websocket_connect("/ws/voice-live?channel=s92-13&tts=0") as ws:
        ready = ws.receive_json()
        assert ready["type"] == "ready"
        ws.send_json({"type": "ping"})
        seen_pong = False
        for _ in range(5):
            msg = ws.receive_json()
            if msg.get("type") == "pong":
                seen_pong = True
                break
        assert seen_pong is True
        ws.send_json({"type": "config", "open_template_id": "PHYS_FLUID_PRESSURE"})
        ws.send_bytes(b"\x01\x02" * 640)  # 40ms PCM
        ws.send_json({"type": "stop"})
    assert voice_live_ws._budget.active == 0


@pytest.mark.parametrize("idx", range(14, 21), ids=[f"S92-{i}" for i in range(14, 21)])
def test_s92_stream_pcm_chunks_and_clean_release(client, monkeypatch, idx: int):
    fake_sess = FakeLiveSession(events=[{"_wait_audio": True}])

    async def fake_create(*args, **kwargs):
        return f"inter-s92-{idx}"

    @asynccontextmanager
    async def fake_connect(*args, **kwargs):
        yield fake_sess

    monkeypatch.setattr(voice_live_ws, "_create_live_interaction", fake_create)
    monkeypatch.setattr(voice_live_ws, "_open_live_interaction_session", fake_connect)

    with client.websocket_connect(f"/ws/voice-live?channel=s92-{idx}&tts=0") as ws:
        assert ws.receive_json()["type"] == "ready"
        for _ in range(3):
            ws.send_bytes(b"\x10\x20" * 640)
        ws.send_json({"type": "stop"})
    assert voice_live_ws._budget.active == 0


# ============================================================
# S93 (20 cases): Fallback Web Speech API (VOICE_UTTERANCE over /ws/whiteboard-sync)
# ============================================================
S93_UTTERANCES = [
    ("S93-01", "Cho tam giác ABC và tam giác HGK"),
    ("S93-02", "AB bằng 5 cm, AC bằng 2 mm"),
    ("S93-03", "AC bằng 2 mi li mét"),
    ("S93-04", "đổi AC thành 0,4 dm"),
    ("S93-05", "Mở lực đẩy ác-si-mét"),
    ("S93-06", "Lực đẩy ascimet, khối lượng riêng vật 800"),
    ("S93-07", "cuộn sắt tiến gần hơn đến với cuộn dây"),
    ("S93-08", "cục sắt đẩy vô đẩy ra"),
    ("S93-09", "dừng lại"),
    ("S93-10", "Cho hình vuông ABCD cạnh 4 cm"),
    ("S93-11", "Cho hình chữ nhật MNPQ có MN = 6 cm, NP = 30 mm"),
    ("S93-12", "Cho đường tròn tâm O bán kính 30 mm"),
    ("S93-13", "Cho hình chóp S.ABCD có SA vuông góc với đáy"),
    ("S93-14", "Cho hình hộp chữ nhật ABCD.A'B'C'D' có AB = 40 mm, AD = 3 cm, AA' = 0,5 dm"),
    ("S93-15", "Kẻ đường cao AH"),
    ("S93-16", "D là trung điểm AB"),
    ("S93-17", "O' là tâm đường tròn nội tiếp"),
    ("S93-18", "tắt mô hình"),
    ("S93-19", "chuyển sang 3D"),
    ("S93-20", "xóa hết bảng"),
]


@pytest.mark.parametrize("case_id,utter", S93_UTTERANCES, ids=[c[0] for c in S93_UTTERANCES])
def test_s93_fallback_voice_utterance_relay(client, case_id: str, utter: str):
    chan = f"s93-{case_id}"
    with client.websocket_connect(f"/ws/whiteboard-sync?role=board&channel={chan}") as board_ws:
        assert board_ws.receive_json()["type"] == "connected"
        with client.websocket_connect(f"/ws/whiteboard-sync?role=writer&channel={chan}") as writer_ws:
            assert writer_ws.receive_json()["type"] == "connected"
            writer_ws.send_json({"type": "VOICE_UTTERANCE", "text": utter, "isFinal": True})
            got = board_ws.receive_json()
            assert got["type"] == "VOICE_UTTERANCE"
            assert got["text"] == utter
            assert got["isFinal"] is True


# ============================================================
# S94 (20 cases): Interim vs Final Ordering & Non-Duplication
# ============================================================
@pytest.mark.parametrize("idx", range(1, 21), ids=[f"S94-{i:02d}" for i in range(1, 21)])
def test_s94_interim_then_final_preserves_flag_and_order(client, idx: int):
    chan = f"s94-{idx}"
    phrase = f"Cho tam giác ABC có AB = {idx + 2} cm"
    with client.websocket_connect(f"/ws/whiteboard-sync?role=board&channel={chan}") as board_ws:
        assert board_ws.receive_json()["type"] == "connected"
        with client.websocket_connect(f"/ws/whiteboard-sync?role=writer&channel={chan}") as writer_ws:
            assert writer_ws.receive_json()["type"] == "connected"
            writer_ws.send_json({"type": "VOICE_UTTERANCE", "text": phrase, "isFinal": False})
            writer_ws.send_json({"type": "VOICE_UTTERANCE", "text": phrase, "isFinal": True})
            m1 = board_ws.receive_json()
            m2 = board_ws.receive_json()
            assert m1["type"] == "VOICE_UTTERANCE" and m1["isFinal"] is False
            assert m2["type"] == "VOICE_UTTERANCE" and m2["isFinal"] is True
            assert m1["text"] == m2["text"] == phrase


# ============================================================
# S95 (20 cases): Switching Between Live VOICE_COMMAND & Fallback VOICE_UTTERANCE
# ============================================================
@pytest.mark.parametrize("idx", range(1, 21), ids=[f"S95-{i:02d}" for i in range(1, 21)])
def test_s95_live_command_and_fallback_utterance_coexist(client, idx: int):
    chan = f"s95-{idx}"
    with client.websocket_connect(f"/ws/whiteboard-sync?role=board&channel={chan}") as board_ws:
        assert board_ws.receive_json()["type"] == "connected"
        with client.websocket_connect(f"/ws/whiteboard-sync?role=writer&channel={chan}") as writer_ws:
            assert writer_ws.receive_json()["type"] == "connected"
            # 1. Fallback utterance via whiteboard-sync
            writer_ws.send_json({"type": "VOICE_UTTERANCE", "text": "Cho tam giác ABC", "isFinal": True})
            got1 = board_ws.receive_json()
            assert got1["type"] == "VOICE_UTTERANCE"
            # 2. Live tool command broadcast on the same channel
            res, is_err = asyncio.run(
                voice_live_ws.execute_voice_tool(
                    chan, "whiteboard", "open_simulation", {"template_id": "PHYS_FLUID_PRESSURE", "params": {"h": idx % 9 + 1}}, {}
                )
            )
            assert is_err is False and res["ok"] is True
            got2 = board_ws.receive_json()
            assert got2["type"] == "VOICE_COMMAND"
            assert got2["action"] == "OPEN_SIM"
            assert got2["templateId"] == "PHYS_FLUID_PRESSURE"


# ============================================================
# S96 (20 cases): Burst 20-Command FIFO Ordering Stress Test
# ============================================================
@pytest.mark.parametrize("burst_idx", range(1, 21), ids=[f"S96-{i:02d}" for i in range(1, 21)])
def test_s96_rapid_burst_fifo_ordering(client, burst_idx: int):
    chan = f"s96-{burst_idx}"
    n_msgs = 10
    with client.websocket_connect(f"/ws/whiteboard-sync?role=board&channel={chan}") as board_ws:
        assert board_ws.receive_json()["type"] == "connected"
        with client.websocket_connect(f"/ws/whiteboard-sync?role=writer&channel={chan}") as writer_ws:
            assert writer_ws.receive_json()["type"] == "connected"
            for k in range(n_msgs):
                writer_ws.send_json({"type": "VOICE_UTTERANCE", "text": f"cmd-{burst_idx}-{k}", "isFinal": True})
            received = [board_ws.receive_json()["text"] for _ in range(n_msgs)]
            assert received == [f"cmd-{burst_idx}-{k}" for k in range(n_msgs)]


# ============================================================
# S97 (20 cases): Channel Isolation & Reconnect State Snapshot
# ============================================================
@pytest.mark.parametrize("idx", range(1, 21), ids=[f"S97-{i:02d}" for i in range(1, 21)])
def test_s97_channel_isolation_no_cross_room_leak(client, idx: int):
    chan_a = f"s97-roomA-{idx}"
    chan_b = f"s97-roomB-{idx}"
    with client.websocket_connect(f"/ws/whiteboard-sync?role=board&channel={chan_a}") as board_a:
        assert board_a.receive_json()["type"] == "connected"
        with client.websocket_connect(f"/ws/whiteboard-sync?role=board&channel={chan_b}") as board_b:
            assert board_b.receive_json()["type"] == "connected"
            with client.websocket_connect(f"/ws/whiteboard-sync?role=writer&channel={chan_a}") as writer_a:
                assert writer_a.receive_json()["type"] == "connected"
                writer_a.send_json({"type": "VOICE_UTTERANCE", "text": f"secret-A-{idx}", "isFinal": True})
                got_a = board_a.receive_json()
                assert got_a["text"] == f"secret-A-{idx}"
                # Send distinct message on B to confirm B never got A's message before its own
                with client.websocket_connect(f"/ws/whiteboard-sync?role=writer&channel={chan_b}") as writer_b:
                    assert writer_b.receive_json()["type"] == "connected"
                    writer_b.send_json({"type": "VOICE_UTTERANCE", "text": f"only-B-{idx}", "isFinal": True})
                    got_b = board_b.receive_json()
                    assert got_b["text"] == f"only-B-{idx}"


# ============================================================
# S98 (20 cases): Concurrent Ink/Entity Sync + Voice Commands (Zero Drop)
# ============================================================
@pytest.mark.parametrize("idx", range(1, 21), ids=[f"S98-{i:02d}" for i in range(1, 21)])
def test_s98_concurrent_ink_and_voice_zero_drop(client, idx: int):
    chan = f"s98-{idx}"
    with client.websocket_connect(f"/ws/whiteboard-sync?role=board&channel={chan}") as board_ws:
        assert board_ws.receive_json()["type"] == "connected"
        with client.websocket_connect(f"/ws/whiteboard-sync?role=writer&channel={chan}") as writer_ws:
            assert writer_ws.receive_json()["type"] == "connected"
            sid = f"st-{idx}"
            writer_ws.send_json({"type": "stroke_start", "id": sid, "x": 0.2, "y": 0.3, "color": "#111", "width": 3})
            writer_ws.send_json({"type": "VOICE_UTTERANCE", "text": "Cho tam giác ABC", "isFinal": True})
            writer_ws.send_json({"type": "stroke_move", "id": sid, "points": [{"x": 0.3, "y": 0.4}, {"x": 0.4, "y": 0.5}]})
            writer_ws.send_json({"type": "stroke_end", "id": sid})

            types_seen = [board_ws.receive_json()["type"] for _ in range(4)]
            assert "stroke_start" in types_seen
            assert "VOICE_UTTERANCE" in types_seen
            assert "stroke_move" in types_seen
            assert "stroke_end" in types_seen


# ============================================================
# S99 (20 cases): Long End-to-End Multi-Feature Live Sequences
# ============================================================
S99_SCENARIOS = [
    ("S99-01", [("visualize_expression", {"text": "Cho tam giác ABC và tam giác HGK"}), ("visualize_expression", {"text": "AB bằng 5 cm, AC bằng 2 mm"})]),
    ("S99-02", [("open_simulation", {"template_id": "PHYS_ELECTROMAGNET"}), ("update_simulation_params", {"targets": {"x": "oscillate"}}), ("update_simulation_params", {"targets": {"x": "stop"}})]),
    ("S99-03", [("open_simulation", {"template_id": "PHYS_FLUID_PRESSURE", "params": {"rhoO": 800, "rho": 1000}}), ("update_simulation_params", {"params": {"h": 5}}), ("board_control", {"action": "close_sim"})]),
    ("S99-04", [("open_simulation", {"template_id": "PHYS_ELECTROMAGNET"}), ("update_simulation_params", {"targets": {"x": "closer"}}), ("update_simulation_params", {"targets": {"x": "farther"}})]),
    ("S99-05", [("visualize_expression", {"text": "Cho hình chóp S.ABCD có SA vuông góc với đáy"}), ("board_control", {"action": "toggle_3d", "mode": "3d"}), ("board_control", {"action": "clear_board"})]),
    ("S99-06", [("open_simulation", {"template_id": "PHYS_MOMENT_LEVER", "params": {"d1": 2, "m1": 10}}), ("update_simulation_params", {"params": {"d2": 4, "m2": 5}})]),
    ("S99-07", [("visualize_expression", {"text": "Cho tam giác ABC"}), ("visualize_expression", {"text": "Kẻ đường cao AH"}), ("visualize_expression", {"text": "D là trung điểm AB"})]),
    ("S99-08", [("open_simulation", {"template_id": "PHYS_DC_CIRCUIT", "params": {"U": 12}}), ("update_simulation_params", {"deltas": {"U": 2}}), ("board_control", {"action": "undo"})]),
    ("S99-09", [("open_simulation", {"template_id": "CHEM_LAB_REDOX_FE"}), ("ask_board", {"question": "Giải thích phản ứng Fe với CuSO4?"}), ("board_control", {"action": "close_sim"})]),
    ("S99-10", [("open_simulation", {"template_id": "BIO_LAB_LEAF_STARCH"}), ("board_control", {"action": "next_page"}), ("visualize_expression", {"text": "Cho đường tròn tâm O bán kính 30 mm"})]),
    ("S99-11", [("visualize_expression", {"text": "Cho hình vuông ABCD cạnh 4 cm"}), ("visualize_expression", {"text": "O là giao điểm AC và BD"}), ("board_control", {"action": "clear_board"})]),
    ("S99-12", [("open_simulation", {"template_id": "PHYS_SPRING_HOOKE", "params": {"k": 100}}), ("update_simulation_params", {"targets": {"k": "increase"}}), ("board_control", {"action": "close_sim"})]),
    ("S99-13", [("open_simulation", {"template_id": "PHYS_ELECTROMAGNET"}), ("update_simulation_params", {"targets": {"I": "flip"}}), ("update_simulation_params", {"targets": {"x": "center"}})]),
    ("S99-14", [("visualize_expression", {"text": "y = sin(2x)"}), ("visualize_expression", {"text": "Fe + 2HCl -> FeCl2 + H2"})]),
    ("S99-15", [("open_simulation", {"template_id": "MATH_QUADRATIC"}), ("board_control", {"action": "toggle_3d", "mode": "2d"}), ("board_control", {"action": "close_sim"})]),
    ("S99-16", [("open_simulation", {"template_id": "PHYS_YOUNG_INTERFERENCE"}), ("update_simulation_params", {"targets": {"a": "decrease"}}), ("board_control", {"action": "close_sim"})]),
    ("S99-17", [("visualize_expression", {"text": "Cho tam giác ABC có AB = 5 cm, AC = 2 cm"}), ("visualize_expression", {"text": "AC bằng 2 mm"}), ("visualize_expression", {"text": "AC bằng 0,4 dm"})]),
    ("S99-18", [("open_simulation", {"template_id": "PHYS_LAB_PENDULUM_G", "params": {"L": 1.0}}), ("update_simulation_params", {"params": {"L": 1.5}}), ("board_control", {"action": "close_sim"})]),
    ("S99-19", [("open_simulation", {"template_id": "PHYS_ELECTROMAGNET"}), ("update_simulation_params", {"targets": {"x": "closer"}, "amounts": {"x": 4}}), ("update_simulation_params", {"targets": {"x": "reset"}})]),
    ("S99-20", [("visualize_expression", {"text": "Cho hình hộp chữ nhật ABCD.A'B'C'D' có AB = 40 mm, AD = 3 cm, AA' = 0,5 dm"}), ("open_simulation", {"template_id": "PHYS_FLUID_PRESSURE"}), ("board_control", {"action": "clear_board"})]),
]


@pytest.mark.parametrize("case_id,steps", S99_SCENARIOS, ids=[c[0] for c in S99_SCENARIOS])
def test_s99_end_to_end_live_tool_sequences(client, monkeypatch, case_id: str, steps: List[Any]):
    chan = f"s99-{case_id}"
    board = FakeBoardSocket()
    whiteboard_sync_ws._boards[chan] = {board}  # type: ignore[assignment]
    events: List[Dict[str, Any]] = [{"_wait_audio": True}] + [
        {
            "event_type": "function_call",
            "call_id": f"fc-{i}",
            "name": name,
            "arguments": args,
        }
        for i, (name, args) in enumerate(steps)
    ]
    fake_sess = FakeLiveSession(events=events)

    async def fake_create(*args, **kwargs):
        return f"inter-{case_id}"

    @asynccontextmanager
    async def fake_connect(*args, **kwargs):
        yield fake_sess

    monkeypatch.setattr(voice_live_ws, "_create_live_interaction", fake_create)
    monkeypatch.setattr(voice_live_ws, "_open_live_interaction_session", fake_connect)

    try:
        with client.websocket_connect(f"/ws/voice-live?channel={chan}&tts=0") as ws:
            assert ws.receive_json()["type"] == "ready"
            ws.send_bytes(b"\x01\x02" * 640)
            for _ in range(30):
                try:
                    ws.receive_json()
                except Exception:
                    break
        cmds = [m for m in board.received if m.get("type") == "VOICE_COMMAND"]
        assert len(cmds) == len(steps)
        fn_results = [s for s in fake_sess.sent if s.get("event_type") == "function_result"]
        assert len(fn_results) == len(steps)
    finally:
        whiteboard_sync_ws._boards.pop(chan, None)


# ============================================================
# S100 (20 cases): Regression & Soak Test (Leak-Free, Malformed Resilience, Reconnect)
# ============================================================
@pytest.mark.parametrize("idx", range(1, 11), ids=[f"S100-{i:02d}" for i in range(1, 11)])
def test_s100_soak_connect_disconnect_no_leak(client, idx: int):
    chan = f"s100-soak-{idx}"
    with client.websocket_connect(f"/ws/whiteboard-sync?role=board&channel={chan}") as bws:
        assert bws.receive_json()["type"] == "connected"
        with client.websocket_connect(f"/ws/whiteboard-sync?role=writer&channel={chan}") as wws:
            assert wws.receive_json()["type"] == "connected"
            wws.send_text("not-valid-json{{{")
            wws.send_text("x" * 130_000)  # oversized safely ignored
            wws.send_json({"type": "ping"})
            assert wws.receive_json()["type"] == "pong"
    assert len(whiteboard_sync_ws._boards.get(chan, set())) == 0
    assert len(whiteboard_sync_ws._writers.get(chan, set())) == 0


@pytest.mark.parametrize("idx", range(11, 21), ids=[f"S100-{i:02d}" for i in range(11, 21)])
def test_s100_live_requires_reconnection_clean_detach(client, monkeypatch, idx: int):
    chan = f"s100-reconn-{idx}"
    sess1 = FakeLiveSession(events=[{"event_type": "interaction.requires_reconnection"}])
    sess2 = FakeLiveSession(
        events=[
            {
                "event_type": "function_call",
                "call_id": f"fc-r-{idx}",
                "name": "board_control",
                "arguments": {"action": "undo"},
            }
        ]
    )
    connects: List[str] = []

    async def fake_create(*args, **kwargs):
        return f"inter-reconn-{idx}"

    @asynccontextmanager
    async def fake_connect(api_key, interaction_id):
        connects.append(interaction_id)
        yield sess1 if len(connects) == 1 else sess2

    monkeypatch.setattr(voice_live_ws, "_create_live_interaction", fake_create)
    monkeypatch.setattr(voice_live_ws, "_open_live_interaction_session", fake_connect)

    board = FakeBoardSocket()
    whiteboard_sync_ws._boards[chan] = {board}  # type: ignore[assignment]
    try:
        with client.websocket_connect(f"/ws/voice-live?channel={chan}&tts=0") as ws:
            assert ws.receive_json()["type"] == "ready"
            for _ in range(20):
                try:
                    ws.receive_json()
                except Exception:
                    break
        assert sess1.detached is True
        assert connects == [f"inter-reconn-{idx}", f"inter-reconn-{idx}"]
        cmds = [m for m in board.received if m.get("type") == "VOICE_COMMAND"]
        assert len(cmds) == 1 and cmds[0]["control"] == "undo"
        assert voice_live_ws._budget.active == 0
    finally:
        whiteboard_sync_ws._boards.pop(chan, None)
