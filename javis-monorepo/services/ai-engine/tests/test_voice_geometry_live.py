"""Adversarial & contract tests for Vietnamese Voice Geometry over Gemini Live (`routers/voice_live_ws.py`)."""
import asyncio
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
    monkeypatch.setenv("GEMINI_API_KEY", "AIzaFakeTestKeyForGeoLiveTests12345")
    monkeypatch.delenv("GEMINI_LIVE_API_KEY", raising=False)
    monkeypatch.delenv("GEMINI_LIVE_MODEL", raising=False)
    monkeypatch.delenv("GEMINI_LIVE_THINKING_LEVEL", raising=False)
    monkeypatch.delenv("GEMINI_LIVE_TRANSPORT", raising=False)
    monkeypatch.delenv("VOICE_LIVE_ENABLED", raising=False)
    monkeypatch.delenv("VOICE_LIVE_MAX_CONCURRENT", raising=False)
    monkeypatch.delenv("CORS_ORIGINS", raising=False)
    voice_live_ws._budget.reset()
    return TestClient(app)


def test_system_instruction_enforces_action_only_silent_mode():
    silent_prompt = voice_live_ws.build_system_instruction(tts_enabled=False)
    assert "Action-Only" in silent_prompt
    assert "tts=0" in silent_prompt
    assert "TUYỆT ĐỐI KHÔNG" in silent_prompt

    tts_prompt = voice_live_ws.build_system_instruction(tts_enabled=True)
    assert "TUYỆT ĐỐI KHÔNG trò chuyện" not in tts_prompt
    assert "xác nhận ngắn gọn" in tts_prompt


def test_system_instruction_routes_geometry_and_multiturn_followups_to_visualize_expression():
    prompt = voice_live_ws.build_system_instruction(tts_enabled=False)
    assert "visualize_expression" in prompt
    assert "hình học" in prompt.lower()
    # Must explicitly instruct Gemini Live to route multi-turn geometry follow-ups (e.g. midpoint, altitude, tangent)
    # to `visualize_expression` instead of ignoring or answering verbally.
    lower = prompt.lower()
    has_multiturn_geo_guidance = (
        ("trung điểm" in lower or "đường cao" in lower or "tam giác" in lower)
        and "visualize_expression" in prompt
    )
    assert has_multiturn_geo_guidance, (
        "System instruction should give explicit examples of geometry & multi-turn follow-ups "
        "(e.g. 'Cho tam giác ABC vuông tại A', 'D là trung điểm của AB', 'kẻ đường cao AH') "
        "routed to visualize_expression."
    )


def test_live_geometry_multiturn_broadcasts_visualize_text_and_stays_silent(clean_env, monkeypatch):
    """
    Mock `gemini-live-1` calling:
      1. visualize_expression("Cho tam giác ABC vuông tại A")
      2. visualize_expression("D là trung điểm của AB")
    Also emit a stray model transcript delta to verify tts=0 suppresses speaker=='model' transcripts.
    """
    fake_session = FakeLiveInteractionSession(
        events=[
            {"_wait_audio": True},
            {
                "event_type": "output.transcript.delta",
                "transcript_id": "u1",
                "source": "user",
                "transcription_type": "final",
                "text": "Cho tam giác ABC vuông tại A",
            },
            {
                "event_type": "function_call",
                "call_id": "geo-1",
                "name": "visualize_expression",
                "arguments": {"text": "Cho tam giác ABC vuông tại A"},
            },
            {
                "event_type": "output.transcript.delta",
                "transcript_id": "m1",
                "source": "model",
                "transcription_type": "final",
                "text": "Đã vẽ tam giác ABC vuông tại A.",
            },
            {
                "event_type": "output.transcript.delta",
                "transcript_id": "u2",
                "source": "user",
                "transcription_type": "final",
                "text": "D là trung điểm của AB",
            },
            {
                "event_type": "function_call",
                "call_id": "geo-2",
                "name": "visualize_expression",
                "arguments": {"text": "D là trung điểm của AB"},
            },
        ]
    )

    async def fake_create(api_key, model, system_instruction, tools, generation_config):
        return "inter-geo-001"

    @asynccontextmanager
    async def fake_open(api_key, interaction_id):
        assert interaction_id == "inter-geo-001"
        yield fake_session

    monkeypatch.setattr(voice_live_ws, "_create_live_interaction", fake_create)
    monkeypatch.setattr(voice_live_ws, "_open_live_interaction_session", fake_open)

    fake_board = FakeBoardSocket()
    chan = "room-geo-live"
    whiteboard_sync_ws._boards.setdefault(chan, set()).add(fake_board)  # type: ignore[arg-type]
    client_messages: List[Dict[str, Any]] = []
    try:
        with clean_env.websocket_connect(f"/ws/voice-live?channel={chan}&source=whiteboard&tts=0") as voice_ws:
            ready = voice_ws.receive_json()
            assert ready == {"type": "ready", "mode": "live_interactions", "model": "gemini-live-1"}
            voice_ws.send_bytes(b"\x01\x02" * 1600)
            for _ in range(30):
                try:
                    client_messages.append(voice_ws.receive_json())
                except Exception:
                    break
    finally:
        whiteboard_sync_ws._boards.get(chan, set()).discard(fake_board)  # type: ignore[arg-type]

    # Verify both VISUALIZE_TEXT commands arrived at the Teacher Board in exact order
    viz_cmds = [
        m for m in fake_board.received
        if m.get("type") == "VOICE_COMMAND" and m.get("action") == "VISUALIZE_TEXT"
    ]
    assert [c["text"] for c in viz_cmds] == [
        "Cho tam giác ABC vuông tại A",
        "D là trung điểm của AB",
    ]
    assert all(c["channel"] == chan and c["source"] == "whiteboard" for c in viz_cmds)

    # Verify Action-Only silent mode: ZERO speaker == "model" VOICE_TRANSCRIPT emitted when tts=0
    board_model_transcripts = [
        m for m in fake_board.received
        if m.get("type") == "VOICE_TRANSCRIPT" and m.get("speaker") == "model"
    ]
    client_model_transcripts = [
        m for m in client_messages
        if m.get("type") == "VOICE_TRANSCRIPT" and m.get("speaker") == "model"
    ]
    assert board_model_transcripts == []
    assert client_model_transcripts == []

    # Verify function_result acks were sent back to Gemini Live for both calls
    fn_results = [s for s in fake_session.sent if s.get("event_type") == "function_result"]
    assert {r.get("call_id") for r in fn_results} >= {"geo-1", "geo-2"}


def test_execute_voice_tool_visualize_expression_multiturn_chain():
    fake_board = FakeBoardSocket()
    chan = "room-geo-direct"
    whiteboard_sync_ws._boards.setdefault(chan, set()).add(fake_board)  # type: ignore[arg-type]
    session_state: Dict[str, Any] = {}
    utterances = [
        "Cho đường tròn tâm O bán kính R",
        "Lấy điểm A nằm ngoài đường tròn (O)",
        "Kẻ tiếp tuyến AB với đường tròn (O)",
    ]
    try:
        for text in utterances:
            session_state["last_user_transcript"] = text
            res, is_err = asyncio.run(
                voice_live_ws.execute_voice_tool(
                    channel=chan,
                    source="whiteboard",
                    name="visualize_expression",
                    raw_args={"text": text},
                    session_state=session_state,
                )
            )
            assert is_err is False
            assert res["ok"] is True
            assert res["text"] == text
            assert res["boards_notified"] == 1
    finally:
        whiteboard_sync_ws._boards.get(chan, set()).discard(fake_board)  # type: ignore[arg-type]

    viz_cmds = [
        m for m in fake_board.received
        if m.get("type") == "VOICE_COMMAND" and m.get("action") == "VISUALIZE_TEXT"
    ]
    assert [c["text"] for c in viz_cmds] == utterances


def test_execute_voice_tool_visualize_expression_rejects_empty_text():
    fake_board = FakeBoardSocket()
    chan = "room-geo-empty"
    whiteboard_sync_ws._boards.setdefault(chan, set()).add(fake_board)  # type: ignore[arg-type]
    try:
        res, is_err = asyncio.run(
            voice_live_ws.execute_voice_tool(
                channel=chan,
                source="whiteboard",
                name="visualize_expression",
                raw_args={"text": "   "},
                session_state={},
            )
        )
        assert is_err is True
        assert res["ok"] is False
        assert res["error"] == "empty_text"
        assert fake_board.received == []
    finally:
        whiteboard_sync_ws._boards.get(chan, set()).discard(fake_board)  # type: ignore[arg-type]


def test_custom_vocabulary_includes_vietnamese_geometry_terms():
    vocab = voice_live_ws.build_custom_vocabulary(limit=1000)
    assert 0 < len(vocab) <= 1000
    lower_vocab = {t.lower() for t in vocab}
    # Core Vietnamese geometry terms should be boosted in STT custom_vocabulary
    expected_terms = {"tam giác", "đường tròn", "trung điểm", "đường cao", "tiếp tuyến"}
    missing = expected_terms - lower_vocab
    assert not missing, f"Missing Vietnamese geometry terms in custom_vocabulary: {sorted(missing)}"
