"""Tests for Gemini Live real-time voice control (`routers/voice_live_ws.py`) and whiteboard sync relay."""
import asyncio
import base64
from contextlib import asynccontextmanager
import json
import os
import sys
from typing import Any, Dict, List

import pytest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from fastapi.testclient import TestClient

from main import app
from routers import voice_live_ws, whiteboard_sync_ws


class FakeBoardSocket:
    """In-loop mock WebSocket registered in `whiteboard_sync_ws._boards[channel]`."""

    def __init__(self) -> None:
        self.received: List[Dict[str, Any]] = []

    async def send_text(self, payload: str) -> None:
        self.received.append(json.loads(payload))


class FakeLiveInteractionSession:
    """Mock Live Interactions API (`v1beta`) session emitting predetermined wire events."""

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
            await asyncio.sleep(0.01)

    async def detach(self) -> None:
        self.detached = True

    async def complete(self) -> None:
        self.completed = True


@pytest.fixture
def clean_env(monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "AIzaFakeTestKeyForUnitTestsOnly12345")
    monkeypatch.delenv("GEMINI_LIVE_API_KEY", raising=False)
    monkeypatch.delenv("GEMINI_LIVE_MODEL", raising=False)
    monkeypatch.delenv("GEMINI_LIVE_THINKING_LEVEL", raising=False)
    monkeypatch.delenv("GEMINI_LIVE_TRANSPORT", raising=False)
    monkeypatch.delenv("VOICE_LIVE_ENABLED", raising=False)
    monkeypatch.delenv("VOICE_LIVE_MAX_CONCURRENT", raising=False)
    monkeypatch.delenv("CORS_ORIGINS", raising=False)
    voice_live_ws._budget.reset()
    return TestClient(app)


def test_status_reflects_env_and_models(monkeypatch):
    c = TestClient(app)
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    monkeypatch.delenv("GEMINI_API_KEYS", raising=False)
    monkeypatch.delenv("GEMINI_LIVE_API_KEY", raising=False)
    monkeypatch.delenv("GEMINI_LIVE_MODEL", raising=False)
    monkeypatch.delenv("VOICE_LIVE_ENABLED", raising=False)

    r0 = c.get("/api/v1/voice-live/status").json()
    assert r0 == {
        "available": False,
        "mode": None,
        "model": "gemini-live-1",
        "fallback": "browser_web_speech",
    }

    monkeypatch.setenv("GEMINI_API_KEY", "AIzaTestStatusKey12345")
    r1 = c.get("/api/v1/voice-live/status").json()
    assert r1["available"] is True
    assert r1["mode"] == "live_interactions"
    assert r1["model"] == "gemini-live-1"

    monkeypatch.setenv("GEMINI_LIVE_MODEL", "gemini-4-live")
    r2 = c.get("/api/v1/voice-live/status").json()
    assert r2["mode"] == "bidi_live" and r2["model"] == "gemini-4-live"

    monkeypatch.setenv("GEMINI_LIVE_MODEL", "gemini-transcribe-live-1")
    r3 = c.get("/api/v1/voice-live/status").json()
    assert r3["mode"] == "bidi_transcribe" and r3["model"] == "gemini-transcribe-live-1"

    monkeypatch.setenv("VOICE_LIVE_ENABLED", "false")
    assert c.get("/api/v1/voice-live/status").json()["available"] is False


def test_thinking_level_casing_and_custom_vocabulary(monkeypatch):
    monkeypatch.delenv("GEMINI_LIVE_THINKING_LEVEL", raising=False)
    # Live Interactions must be lowercase; Duplex 1 rejects "minimal"
    assert voice_live_ws._thinking_level_for_surface("gemini-live-1", "live_interactions") == "minimal"
    assert voice_live_ws._thinking_level_for_surface("gemini-live-duplex-1", "live_interactions") == "low"
    # BidiGenerateContent must be UPPERCASE
    assert voice_live_ws._thinking_level_for_surface("gemini-4-live", "bidi") == "MINIMAL"

    monkeypatch.setenv("GEMINI_LIVE_THINKING_LEVEL", "low")
    assert voice_live_ws._thinking_level_for_surface("gemini-live-1", "live_interactions") == "low"
    assert voice_live_ws._thinking_level_for_surface("gemini-4-live", "bidi") == "LOW"

    vocab = voice_live_ws.build_custom_vocabulary(limit=1000)
    assert 0 < len(vocab) <= 1000
    assert "Archimedes" in vocab
    assert "Ác-si-mét" in vocab


def test_leading_zero_pcm_helper():
    assert voice_live_ws.is_leading_zero_pcm(b"") is True
    assert voice_live_ws.is_leading_zero_pcm(b"\x00") is True
    assert voice_live_ws.is_leading_zero_pcm(b"\x00\x00\x00\x00") is True
    assert voice_live_ws.is_leading_zero_pcm(b"\x01\x00\x00\x00") is False
    assert voice_live_ws.is_leading_zero_pcm(b"\x00" * 8) is False


def test_not_configured_returns_error_immediately(monkeypatch):
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    monkeypatch.delenv("GEMINI_API_KEYS", raising=False)
    monkeypatch.delenv("GEMINI_LIVE_API_KEY", raising=False)
    c = TestClient(app)
    with c.websocket_connect("/ws/voice-live?channel=no-key") as ws:
        msg = ws.receive_json()
        assert msg["type"] == "error"
        assert msg["code"] == "not_configured"


def test_budget_enforces_concurrency_cap(clean_env, monkeypatch):
    monkeypatch.setenv("VOICE_LIVE_MAX_CONCURRENT", "1")
    voice_live_ws._budget.active = 1
    try:
        with clean_env.websocket_connect("/ws/voice-live?channel=busy-ch") as ws:
            msg = ws.receive_json()
            assert msg["type"] == "error"
            assert msg["code"] == "busy"
    finally:
        voice_live_ws._budget.reset()


def test_live_interactions_tool_calls_broadcast_to_board_and_reject_invalid_id(clean_env, monkeypatch):
    captured_create: Dict[str, Any] = {}
    fake_session = FakeLiveInteractionSession(
        events=[
            {"_wait_audio": True},
            {
                "event_type": "output.transcript.delta",
                "transcript_id": "t1",
                "source": "user",
                "transcription_type": "final",
                "text": "Lực đẩy ác-si-mét, khối lượng riêng vật 800, chất lỏng 1000",
            },
            {
                "event_type": "function_call",
                "call_id": "c-valid",
                "name": "open_simulation",
                "arguments": {
                    "template_id": "PHYS_FLUID_PRESSURE",
                    "params": {"rhoO": 800, "rho": 1000},
                    "spoken_summary": "Mở lực đẩy Archimedes",
                },
            },
            {
                "event_type": "function_call",
                "call_id": "c-invalid",
                "name": "open_simulation",
                "arguments": {"template_id": "DOES_NOT_EXIST_999"},
            },
            {
                "event_type": "function_call",
                "call_id": "c-update",
                "name": "update_simulation_params",
                "arguments": {"params": {"h": 5}},
            },
            {
                "event_type": "function_call",
                "call_id": "c-ctrl",
                "name": "board_control",
                "arguments": {"action": "toggle_3d", "mode": "3d"},
            },
            {
                "event_type": "function_call",
                "call_id": "c-ask",
                "name": "ask_board",
                "arguments": {"question": "Giải thích vì sao vật nổi?"},
            },
            {
                "event_type": "function_call",
                "call_id": "c-viz",
                "name": "visualize_expression",
                "arguments": {"text": "y = sin(2x)"},
            },
        ]
    )

    async def fake_create(api_key, model, system_instruction, tools, generation_config):
        captured_create.update(
            model=model,
            system_instruction=system_instruction,
            tools=tools,
            generation_config=generation_config,
        )
        return "inter-test-001"

    @asynccontextmanager
    async def fake_open(api_key, interaction_id):
        assert interaction_id == "inter-test-001"
        yield fake_session

    monkeypatch.setattr(voice_live_ws, "_create_live_interaction", fake_create)
    monkeypatch.setattr(voice_live_ws, "_open_live_interaction_session", fake_open)

    fake_board = FakeBoardSocket()
    chan = "room-voice"
    whiteboard_sync_ws._boards.setdefault(chan, set()).add(fake_board)  # type: ignore[arg-type]
    try:
        with clean_env.websocket_connect(f"/ws/voice-live?channel={chan}&source=whiteboard&tts=0") as voice_ws:
            ready = voice_ws.receive_json()
            assert ready == {"type": "ready", "mode": "live_interactions", "model": "gemini-live-1"}
            voice_ws.send_bytes(b"\x01\x02" * 1600)
            # Drain until the mock session completes and closes the voice socket
            for _ in range(30):
                try:
                    voice_ws.receive_json()
                except Exception:
                    break
    finally:
        whiteboard_sync_ws._boards.get(chan, set()).discard(fake_board)  # type: ignore[arg-type]

    # Verify Live Interactions creation contract (v1beta, lowercase thinking_level, array speech_config)
    assert captured_create["model"] == "gemini-live-1"
    assert captured_create["generation_config"]["thinking_level"] == "minimal"
    assert captured_create["generation_config"]["speech_config"] == [{"voice": "Fola", "language": "vi-VN"}]
    assert "PHYS_FLUID_PRESSURE" in captured_create["system_instruction"]
    assert any(t["type"] == "function" and t["name"] == "open_simulation" for t in captured_create["tools"])

    # Verify board pool `_boards[channel]` received every valid VOICE_COMMAND and NEVER received invalid template_id
    board_msgs = fake_board.received
    voice_cmds = [m for m in board_msgs if m.get("type") == "VOICE_COMMAND"]
    open_cmds = [m for m in voice_cmds if m.get("action") == "OPEN_SIM"]
    assert len(open_cmds) == 1
    assert open_cmds[0]["templateId"] == "PHYS_FLUID_PRESSURE"
    assert open_cmds[0]["params"] == {"rhoO": 800.0, "rho": 1000.0}
    assert open_cmds[0]["source"] == "whiteboard"

    update_cmds = [m for m in voice_cmds if m.get("action") == "UPDATE_PARAMS"]
    assert len(update_cmds) == 1
    assert update_cmds[0]["templateId"] == "PHYS_FLUID_PRESSURE"
    assert update_cmds[0]["params"] == {"h": 5.0}

    ctrl_cmds = [m for m in voice_cmds if m.get("action") == "BOARD_CONTROL"]
    assert ctrl_cmds[0]["control"] == "toggle_3d" and ctrl_cmds[0]["mode"] == "3d"

    ask_cmds = [m for m in voice_cmds if m.get("action") == "ASK_BOARD"]
    assert ask_cmds[0]["question"] == "Giải thích vì sao vật nổi?"

    viz_cmds = [m for m in voice_cmds if m.get("action") == "VISUALIZE_TEXT"]
    assert viz_cmds[0]["text"] == "y = sin(2x)"

    # Verify VOICE_TRANSCRIPT reached the board
    assert any(
        m.get("type") == "VOICE_TRANSCRIPT" and "ác-si-mét" in m.get("text", "")
        for m in board_msgs
    )

    # Verify function_result replies sent back to Gemini Live immediately
    fn_results = {m["call_id"]: m for m in fake_session.sent if m.get("event_type") == "function_result"}
    assert fn_results["c-valid"]["is_error"] is False
    assert fn_results["c-valid"]["result"]["ok"] is True
    assert fn_results["c-valid"]["result"]["boards_notified"] == 1
    assert fn_results["c-invalid"]["is_error"] is True
    assert fn_results["c-invalid"]["result"]["error"] == "unknown_template_id"

    # Verify audio chunk was forwarded as base64 input.audio.append
    audio_events = [m for m in fake_session.sent if m.get("event_type") == "input.audio.append"]
    assert len(audio_events) == 1
    assert base64.b64decode(audio_events[0]["data"]) == b"\x01\x02" * 1600


def test_requires_reconnection_detaches_and_reconnects_same_interaction_id(clean_env, monkeypatch):
    seen_ids: List[str] = []
    s1 = FakeLiveInteractionSession(events=[{"event_type": "interaction.requires_reconnection"}])
    s2 = FakeLiveInteractionSession(
        events=[
            {
                "event_type": "function_call",
                "call_id": "c-after-reconn",
                "name": "open_simulation",
                "arguments": {"template_id": "PHYS_FLUID_PRESSURE"},
            }
        ]
    )
    sessions = [s1, s2]

    async def fake_create(*_args, **_kwargs):
        return "inter-reconn-777"

    @asynccontextmanager
    async def fake_open(_api_key, interaction_id):
        seen_ids.append(interaction_id)
        yield sessions.pop(0)

    monkeypatch.setattr(voice_live_ws, "_create_live_interaction", fake_create)
    monkeypatch.setattr(voice_live_ws, "_open_live_interaction_session", fake_open)

    fake_board = FakeBoardSocket()
    chan = "reconn-ch"
    whiteboard_sync_ws._boards.setdefault(chan, set()).add(fake_board)  # type: ignore[arg-type]
    try:
        with clean_env.websocket_connect(f"/ws/voice-live?channel={chan}&tts=0") as voice_ws:
            assert voice_ws.receive_json()["type"] == "ready"
            for _ in range(20):
                try:
                    voice_ws.receive_json()
                except Exception:
                    break
    finally:
        whiteboard_sync_ws._boards.get(chan, set()).discard(fake_board)  # type: ignore[arg-type]

    assert s1.detached is True
    assert seen_ids == ["inter-reconn-777", "inter-reconn-777"]
    assert any(
        m.get("type") == "VOICE_COMMAND" and m.get("templateId") == "PHYS_FLUID_PRESSURE"
        for m in fake_board.received
    )


def test_tts_filters_leading_zero_pcm_and_quiet_mode_suppresses_audio(clean_env, monkeypatch):
    zero_4 = base64.b64encode(b"\x00\x00\x00\x00").decode("ascii")
    real_pcm = base64.b64encode(b"\x10\x20\x30\x40\x50\x60").decode("ascii")

    async def fake_create(*_args, **_kwargs):
        return "inter-tts"

    # Case 1: tts=1 filters leading 4-byte zero chunk, forwards real PCM
    @asynccontextmanager
    async def fake_open_tts(*_args, **_kwargs):
        yield FakeLiveInteractionSession(
            events=[
                {"event_type": "output.audio.start"},
                {"event_type": "output.audio.append", "data": zero_4},
                {"event_type": "output.audio.append", "data": real_pcm},
                {"event_type": "output.audio.stop"},
            ]
        )

    monkeypatch.setattr(voice_live_ws, "_create_live_interaction", fake_create)
    monkeypatch.setattr(voice_live_ws, "_open_live_interaction_session", fake_open_tts)

    received: List[Dict[str, Any]] = []
    with clean_env.websocket_connect("/ws/voice-live?channel=tts-ch&tts=1") as ws:
        for _ in range(10):
            try:
                received.append(ws.receive_json())
            except Exception:
                break
    audio_msgs = [m for m in received if m.get("type") == "VOICE_AUDIO"]
    assert len(audio_msgs) == 1
    assert audio_msgs[0]["data"] == real_pcm
    assert audio_msgs[0]["sampleRate"] == 24000

    # Case 2: tts=0 suppresses all output audio
    received_quiet: List[Dict[str, Any]] = []
    with clean_env.websocket_connect("/ws/voice-live?channel=tts-ch&tts=0") as ws:
        for _ in range(10):
            try:
                received_quiet.append(ws.receive_json())
            except Exception:
                break
    assert not any(m.get("type") == "VOICE_AUDIO" for m in received_quiet)


def test_whiteboard_sync_relays_voice_utterance_fallback(clean_env):
    fake_board = FakeBoardSocket()
    chan = "fb-chan"
    whiteboard_sync_ws._boards.setdefault(chan, set()).add(fake_board)  # type: ignore[arg-type]
    try:
        with clean_env.websocket_connect(f"/ws/whiteboard-sync?role=writer&channel={chan}") as writer_ws:
            assert writer_ws.receive_json()["type"] == "connected"
            writer_ws.send_text(json.dumps({"type": "VOICE_UTTERANCE", "text": "lực đẩy ascimet"}))
            writer_ws.send_text(json.dumps({"type": "ping"}))
            assert writer_ws.receive_json()["type"] == "pong"
    finally:
        whiteboard_sync_ws._boards.get(chan, set()).discard(fake_board)  # type: ignore[arg-type]

    assert fake_board.received == [
        {
            "type": "VOICE_UTTERANCE",
            "text": "lực đẩy ascimet",
            "isFinal": True,
            "source": "whiteboard",
            "channel": "fb-chan",
        }
    ]


def test_board_state_and_relative_animated_update_params(clean_env, monkeypatch):
    """Board reports PHYS_ELECTROMAGNET open manually; Gemini Live calls relative `targets={'x': 'closer'}`."""
    chan = "em-motion-ch"
    # 1. Board reports its currently open template via BOARD_STATE
    with clean_env.websocket_connect(f"/ws/whiteboard-sync?role=board&channel={chan}") as bws:
        assert bws.receive_json()["type"] == "connected"
        bws.send_text(json.dumps({"type": "BOARD_STATE", "openTemplateId": "PHYS_ELECTROMAGNET"}))
        bws.send_text(json.dumps({"type": "ping"}))
        assert bws.receive_json()["type"] == "pong"

    assert whiteboard_sync_ws.get_board_open_template(chan) == "PHYS_ELECTROMAGNET"

    # 2. Gemini Live emits relative motion without explicit template_id -> inherits PHYS_ELECTROMAGNET
    fake_session = FakeLiveInteractionSession(
        events=[
            {
                "event_type": "function_call",
                "call_id": "c-em-closer",
                "name": "update_simulation_params",
                "arguments": {"targets": {"x": "closer"}, "animate": True, "duration_ms": 1100},
            }
        ]
    )

    async def fake_create(*_args, **_kwargs):
        return "inter-em-001"

    @asynccontextmanager
    async def fake_open(*_args, **_kwargs):
        yield fake_session

    monkeypatch.setattr(voice_live_ws, "_create_live_interaction", fake_create)
    monkeypatch.setattr(voice_live_ws, "_open_live_interaction_session", fake_open)

    fake_board = FakeBoardSocket()
    whiteboard_sync_ws._boards.setdefault(chan, set()).add(fake_board)  # type: ignore[arg-type]
    try:
        with clean_env.websocket_connect(f"/ws/voice-live?channel={chan}&tts=0") as voice_ws:
            assert voice_ws.receive_json()["type"] == "ready"
            for _ in range(15):
                try:
                    voice_ws.receive_json()
                except Exception:
                    break
    finally:
        whiteboard_sync_ws._boards.get(chan, set()).discard(fake_board)  # type: ignore[arg-type]

    cmds = [m for m in fake_board.received if m.get("type") == "VOICE_COMMAND" and m.get("action") == "UPDATE_PARAMS"]
    assert len(cmds) == 1
    assert cmds[0]["templateId"] == "PHYS_ELECTROMAGNET"
    assert cmds[0]["targets"] == {"x": "closer"}
    assert cmds[0]["animate"] is True
    assert cmds[0]["durationMs"] == 1100

