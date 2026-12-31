"""
Router: WS /ws/whiteboard-sync (Module M1 Ingest + M2 Gesture Detection + M3 ROI Trigger)
- Real-time zero-lag relay of ink & eraser events from Whiteboard HTML (simulated IR frame)
  to Javis Teacher Board.
- Automatically detects Circle / Semi-Closed Lasso gestures on `stroke_end` (< 5ms).
- Never drops or blocks ink sync even if AI evaluation encounters an error (PROMPT 09).
- Automatically cancels active Passive Badges when teacher erases content inside the ROI.
"""
from __future__ import annotations

import json
import math
from typing import Any, Dict, List, Optional, Set

from fastapi import APIRouter, WebSocket, WebSocketDisconnect

from javis_pipeline.m2_gesture import detect_circle_gesture, detect_multistroke_circle_gesture, is_circumcircle_for_strokes
from javis_pipeline.m3_extract import extract_roi_strokes
from javis_pipeline.m6_decision import global_decision_engine
from javis_pipeline.schemas import RawPoint, RawStroke

router = APIRouter(tags=["Whiteboard Sync"])

MAX_STROKES_PER_CHANNEL = 500

# channel -> set of connected WebSockets
_boards: Dict[str, Set[WebSocket]] = {}
_writers: Dict[str, Set[WebSocket]] = {}
# channel -> live normalized strokes (0..1) drawn via M1 writers
_channel_strokes: Dict[str, Dict[str, RawStroke]] = {}
# channel -> live recognized 2D interactive physics/circuit entities (COIL, IRON_CORE, BATTERY, BULB, SWITCH, RESISTOR, WIRE)
_channel_entities: Dict[str, Dict[str, dict]] = {}
# channel -> latest Smartboard UI state (e.g. currently open preset template_id)
_channel_board_state: Dict[str, Dict[str, Any]] = {}


async def _broadcast(targets: Set[WebSocket], payload: str) -> int:
    dead = []
    sent = 0
    for ws in list(targets):
        try:
            await ws.send_text(payload)
            sent += 1
        except Exception:
            dead.append(ws)
    for ws in dead:
        targets.discard(ws)
    return sent


def _norm_channel(channel: str) -> str:
    return (channel or "default").strip()[:64] or "default"


async def broadcast_to_boards(channel: str, payload: dict) -> int:
    """Broadcast a JSON event from backend routers (e.g. voice_live_ws) to all Smartboards on `channel`."""
    boards = _boards.get(_norm_channel(channel))
    if not boards:
        return 0
    return await _broadcast(boards, json.dumps(payload, ensure_ascii=False))


async def broadcast_to_writers(channel: str, payload: dict) -> int:
    """Broadcast a JSON event from backend routers (e.g. voice_live_ws) to all Whiteboards on `channel`."""
    writers = _writers.get(_norm_channel(channel))
    if not writers:
        return 0
    return await _broadcast(writers, json.dumps(payload, ensure_ascii=False))


def get_board_open_template(channel: str) -> Optional[str]:
    """Return the latest open preset `templateId` reported by the Smartboard on `channel`, if any."""
    state = _channel_board_state.get(_norm_channel(channel))
    if not state:
        return None
    tid = state.get("open_template_id")
    return str(tid) if tid else None


def _erase_channel_strokes(store: Dict[str, RawStroke], pts: List[tuple], r: float) -> None:
    if not pts or not store:
        return
    r2 = r * r
    to_delete = []
    for sid, st in store.items():
        remaining = [
            p for p in st.points
            if not any((p.x - ex) ** 2 + (p.y - ey) ** 2 <= r2 for ex, ey in pts)
        ]
        if len(remaining) < 2:
            to_delete.append(sid)
        else:
            st.points = remaining
    for sid in to_delete:
        store.pop(sid, None)


def _erase_channel_strokes_region(
    store: Dict[str, RawStroke], x0: float, y0: float, x1: float, y1: float
) -> None:
    if not store:
        return
    lo_x, hi_x = min(x0, x1), max(x0, x1)
    lo_y, hi_y = min(y0, y1), max(y0, y1)
    to_delete = []
    for sid, st in store.items():
        remaining = [
            p for p in st.points
            if not (lo_x <= p.x <= hi_x and lo_y <= p.y <= hi_y)
        ]
        if len(remaining) < 2:
            to_delete.append(sid)
        else:
            st.points = remaining
    for sid in to_delete:
        store.pop(sid, None)


@router.websocket("/ws/whiteboard-sync")
async def whiteboard_sync_endpoint(
    websocket: WebSocket,
    role: str = "writer",
    channel: str = "default",
) -> None:
    await websocket.accept()
    chan = (channel or "default").strip()[:64] or "default"
    is_board = role == "board"
    pool = _boards.setdefault(chan, set()) if is_board else _writers.setdefault(chan, set())
    pool.add(websocket)
    store = _channel_strokes.setdefault(chan, {})
    ent_store = _channel_entities.setdefault(chan, {})

    try:
        await websocket.send_text(json.dumps({"type": "connected", "role": role, "channel": chan}))
        if is_board and ent_store:
            await websocket.send_text(
                json.dumps({
                    "type": "STATE_SNAPSHOT",
                    "room": chan,
                    "entities": list(ent_store.values()),
                })
            )
        while True:
            raw = await websocket.receive_text()
            if len(raw) > 120_000:
                continue
            try:
                msg = json.loads(raw)
            except Exception:
                continue

            mtype = msg.get("type")
            if mtype == "ping":
                await websocket.send_text('{"type":"pong"}')
                continue

            boards = _boards.get(chan)

            if mtype == "stroke_start":
                sid = str(msg.get("id") or "")
                if sid:
                    pt = RawPoint(
                        x=float(msg.get("x", 0.0)),
                        y=float(msg.get("y", 0.0)),
                        t=float(msg["t"]) if msg.get("t") is not None else None,
                        p=float(msg["p"]) if msg.get("p") is not None else None,
                    )
                    store[sid] = RawStroke(
                        id=sid,
                        points=[pt],
                        color=str(msg.get("color") or "#111827"),
                        width=float(msg.get("width") or 3.0),
                    )
                    if len(store) > MAX_STROKES_PER_CHANNEL:
                        oldest = next(iter(store))
                        store.pop(oldest, None)
                if boards:
                    await _broadcast(boards, raw)

            elif mtype == "stroke_move":
                sid = str(msg.get("id") or "")
                pts_raw = msg.get("points")
                if sid and sid in store and isinstance(pts_raw, list):
                    for q in pts_raw:
                        if isinstance(q, dict) and "x" in q and "y" in q:
                            store[sid].points.append(
                                RawPoint(
                                    x=float(q["x"]),
                                    y=float(q["y"]),
                                    t=float(q["t"]) if q.get("t") is not None else None,
                                    p=float(q["p"]) if q.get("p") is not None else None,
                                )
                            )
                if boards:
                    await _broadcast(boards, raw)

            elif mtype == "stroke_end":
                sid = str(msg.get("id") or "")
                if boards:
                    await _broadcast(boards, raw)

                # Run M2 (Circle / Open-Arc / 2-Stroke Stitched Gesture Detection) + M3 (ROI Check)
                if sid and sid in store:
                    try:
                        st = store[sid]
                        remove_ids = [sid]
                        gesture = detect_circle_gesture(st.points, stroke_id=sid)
                        if not gesture.is_circle_gesture:
                            others = [s for k, s in store.items() if k != sid]
                            stitched = detect_multistroke_circle_gesture(st, others)
                            if stitched is not None:
                                gesture, remove_ids = stitched
                        if gesture.is_circle_gesture:
                            remove_set = set(remove_ids)
                            candidate_strokes = [s for k, s in store.items() if k not in remove_set]
                            roi = extract_roi_strokes(gesture, candidate_strokes)
                            # Phân biệt đường tròn ngoại tiếp tam giác/tứ giác vs vòng khoanh lasso:
                            # Nếu có >= 3 đỉnh đa giác bên trong nằm sát chu vi đường tròn -> KHÔNG xóa làm lasso!
                            if not roi.is_empty_region and is_circumcircle_for_strokes(gesture.polygon, roi.raw_strokes):
                                continue
                            # Broadcast candidate gesture to Javis Board; Javis confirms enclosed strokes
                            # (including any strokes drawn directly on Javis) and removes all circle strokes!
                            if not roi.is_empty_region:
                                for rid in remove_ids:
                                    store.pop(rid, None)
                            gesture_evt = {
                                "type": "gesture_detected",
                                "trace_id": gesture.trace_id,
                                "gesture_id": gesture.gesture_id,
                                "gesture_type": gesture.gesture_type,
                                "remove_stroke_id": sid,
                                "remove_stroke_ids": remove_ids,
                                "polygon": gesture.polygon,
                                "bbox": roi.roi_bbox.model_dump(),
                                "enclosed_stroke_ids": roi.enclosed_stroke_ids,
                                "server_is_empty": roi.is_empty_region,
                                "gesture_confidence": gesture.gesture_confidence,
                                "m2_latency_ms": gesture.latency_ms,
                                "m3_latency_ms": roi.latency_ms,
                                **({"aspectRatio": float(msg["aspectRatio"])} if msg.get("aspectRatio") is not None else {}),
                            }
                            if boards:
                                await _broadcast(boards, json.dumps(gesture_evt))
                            if not roi.is_empty_region:
                                try:
                                    await websocket.send_text(
                                        json.dumps({
                                            "type": "gesture_ack",
                                            "stroke_id": sid,
                                            "stroke_ids": remove_ids,
                                            "trace_id": gesture.trace_id,
                                        })
                                    )
                                except Exception:
                                    pass
                    except Exception:
                        # Graceful degradation: never disrupt normal whiteboard sync
                        pass

            elif mtype == "erase":
                pts_raw = msg.get("points")
                r = float(msg.get("r") or 0.015)
                pts_tuples: List[tuple] = []
                if isinstance(pts_raw, list):
                    for q in pts_raw:
                        if isinstance(q, dict) and "x" in q and "y" in q:
                            pts_tuples.append((float(q["x"]), float(q["y"])))
                _erase_channel_strokes(store, pts_tuples, r)
                if boards:
                    await _broadcast(boards, raw)
                    # M6: Cancel active suggestion if teacher erased inside active ROI
                    cancel_evt = global_decision_engine.check_erase_cancellation(chan, pts_tuples, r)
                    if cancel_evt is not None:
                        await _broadcast(
                            boards,
                            json.dumps({"type": "m6_decision", "event": cancel_evt.model_dump()}),
                        )

            elif mtype == "erase_region":
                x0 = float(msg.get("x0", 0.0))
                y0 = float(msg.get("y0", 0.0))
                x1 = float(msg.get("x1", 0.0))
                y1 = float(msg.get("y1", 0.0))
                _erase_channel_strokes_region(store, x0, y0, x1, y1)
                if boards:
                    await _broadcast(boards, raw)
                    cx = (x0 + x1) / 2.0
                    cy = (y0 + y1) / 2.0
                    rad = math.hypot(x1 - x0, y1 - y0) / 2.0
                    cancel_evt = global_decision_engine.check_erase_cancellation(chan, [(cx, cy)], max(0.02, rad))
                    if cancel_evt is not None:
                        await _broadcast(
                            boards,
                            json.dumps({"type": "m6_decision", "event": cancel_evt.model_dump()}),
                        )

            elif mtype == "ENTITY_SYNC":
                op = msg.get("operation")
                if op == "UPSERT" and isinstance(msg.get("entity"), dict):
                    ent = msg["entity"]
                    eid = str(ent.get("id") or "")
                    if eid:
                        ent_store[eid] = ent
                elif op == "DELETE":
                    eid = str(msg.get("entityId") or (msg.get("entity") or {}).get("id") or "")
                    if eid:
                        ent_store.pop(eid, None)
                if boards:
                    await _broadcast(boards, raw)

            elif mtype == "PHYSICS_INTERACTION_STREAM":
                if not msg.get("isVirtual"):
                    eid = str(msg.get("entityId") or "")
                    pos = msg.get("position")
                    if eid and eid in ent_store and isinstance(pos, dict):
                        core = ent_store[eid]
                        if core.get("type") == "IRON_CORE" and isinstance(core.get("bounds"), dict):
                            bw = float(core["bounds"].get("w", 0.14))
                            bh = float(core["bounds"].get("h", 0.06))
                            px = float(pos.get("x", 0.5))
                            py = float(pos.get("y", 0.5))
                            core["center"] = {"x": px, "y": py}
                            core["bounds"] = {"x": px - bw / 2.0, "y": py - bh / 2.0, "w": bw, "h": bh}
                if boards:
                    await _broadcast(boards, raw)

            elif mtype == "BOARD_ACTION":
                action = msg.get("action")
                payload = msg.get("payload") if isinstance(msg.get("payload"), dict) else {}
                if action == "CLEAR_ALL":
                    store.clear()
                    ent_store.clear()
                    _channel_board_state.setdefault(chan, {})["open_template_id"] = None
                elif action == "ERASE_ENTITIES" and isinstance(payload.get("entityIds"), list):
                    for eid in payload["entityIds"]:
                        ent_store.pop(str(eid), None)
                elif action == "TOGGLE_SWITCH" and payload.get("switchId"):
                    sw = ent_store.get(str(payload["switchId"]))
                    if sw and sw.get("type") == "SWITCH":
                        props = dict(sw.get("properties") or {})
                        if isinstance(payload.get("isClosed"), bool):
                            props["isClosed"] = payload["isClosed"]
                        else:
                            props["isClosed"] = not bool(props.get("isClosed"))
                        sw["properties"] = props
                if boards:
                    await _broadcast(boards, raw)

            elif mtype == "VOICE_UTTERANCE":
                text = str(msg.get("text") or "").strip()
                if text and boards:
                    evt = {
                        "type": "VOICE_UTTERANCE",
                        "text": text,
                        "isFinal": bool(msg.get("isFinal", True)),
                        "source": str(msg.get("source") or "whiteboard"),
                        "channel": chan,
                    }
                    await _broadcast(boards, json.dumps(evt, ensure_ascii=False))

            elif mtype == "BOARD_STATE":
                tid = str(msg.get("openTemplateId") or "").strip() or None
                _channel_board_state.setdefault(chan, {})["open_template_id"] = tid

            elif mtype == "VOICE_STATUS":
                if boards:
                    await _broadcast(boards, raw)

            elif mtype == "clear_board":
                store.clear()
                ent_store.clear()
                _channel_board_state.setdefault(chan, {})["open_template_id"] = None
                if boards:
                    await _broadcast(boards, raw)
                    cancel_evt = global_decision_engine.check_erase_cancellation(chan, [(0.5, 0.5)], 1.0)
                    if cancel_evt is not None:
                        await _broadcast(
                            boards,
                            json.dumps({"type": "m6_decision", "event": cancel_evt.model_dump()}),
                        )
    except WebSocketDisconnect:
        pass
    except Exception:
        pass
    finally:
        pool.discard(websocket)
