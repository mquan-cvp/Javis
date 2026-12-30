"""
4 Backend Suites x 20 cases = 80 Gemini-generated voice backend test cases (T16-T19).
Paired with frontend `voiceGemini400.test.ts` (320 cases) -> 20 x 20 = 400 cases total.
"""
from __future__ import annotations

import asyncio
import json
import math
from pathlib import Path
from typing import Any, Dict, List
from unittest.mock import AsyncMock, patch

import pytest

from routers.voice_live_ws import (
    _clean_params,
    build_custom_vocabulary,
    build_system_instruction,
    execute_voice_tool,
    is_leading_zero_pcm,
)

DATA_PATH = Path(__file__).resolve().parent / "gemini_voice_80_data.json"
SUITES: List[Dict[str, Any]] = json.loads(DATA_PATH.read_text(encoding="utf-8"))


def _cases_for(suite_id: str) -> List[Dict[str, Any]]:
    for s in SUITES:
        if s.get("id") == suite_id:
            return list(s.get("cases") or [])
    return []


def _run_tool(name: str, args: Dict[str, Any]) -> Dict[str, Any]:
    with patch("routers.voice_live_ws.broadcast_to_boards", new=AsyncMock(return_value=1)):
        result, _ = asyncio.run(
            execute_voice_tool(
                channel="test-gemini-400",
                source="whiteboard",
                name=name,
                raw_args=args,
                session_state={},
            )
        )
        return result


@pytest.mark.parametrize("case", _cases_for("T16"), ids=lambda c: c["cid"])
def test_t16_open_simulation(case: Dict[str, Any]) -> None:
    args: Dict[str, Any] = {"template_id": case.get("template_id", "")}
    if isinstance(case.get("params"), dict) and case["params"]:
        args["params"] = case["params"]
    res = _run_tool("open_simulation", args)
    assert bool(res.get("ok")) is bool(case["expect_ok"]), f"{case['cid']}: got {res}"


@pytest.mark.parametrize("case", _cases_for("T17"), ids=lambda c: c["cid"])
def test_t17_update_simulation_params(case: Dict[str, Any]) -> None:
    raw_args = dict(case.get("args") or {})
    tid = case.get("template_id")
    if tid and "template_id" not in raw_args:
        raw_args["template_id"] = tid
    # Normalize Gemini shorthand keys to real tool schema
    if "target" in raw_args and "targets" not in raw_args:
        tval = raw_args.pop("target")
        raw_args["targets"] = {"x": tval}
    if "delta" in raw_args and "deltas" not in raw_args:
        dval = raw_args.pop("delta")
        raw_args["deltas"] = dval if isinstance(dval, dict) else {"x": dval}
    # Convert string "NaN"/"Inf" to actual float nan/inf when testing invalid params
    if isinstance(raw_args.get("params"), dict):
        cleaned = {}
        for k, v in raw_args["params"].items():
            if v == "NaN":
                cleaned[k] = float("nan")
            elif v == "Inf":
                cleaned[k] = float("inf")
            else:
                cleaned[k] = v
        raw_args["params"] = cleaned

    res = _run_tool("update_simulation_params", raw_args)
    assert bool(res.get("ok")) is bool(case["expect_ok"]), f"{case['cid']}: args={raw_args} got={res}"


@pytest.mark.parametrize("case", _cases_for("T18"), ids=lambda c: c["cid"])
def test_t18_other_tools(case: Dict[str, Any]) -> None:
    tool = str(case["tool"])
    args = dict(case.get("args") or {})
    if tool == "visualize_expression" and "text" not in args and "expression" in args:
        args["text"] = args.pop("expression")
    res = _run_tool(tool, args)
    assert bool(res.get("ok")) is bool(case["expect_ok"]), f"{case['cid']}: tool={tool} args={args} got={res}"


@pytest.mark.parametrize("case", _cases_for("T19"), ids=lambda c: c["cid"])
def test_t19_action_only_and_pcm(case: Dict[str, Any]) -> None:
    sub = case["subkind"]
    if sub == "pcm":
        inp = case["input"]
        if isinstance(inp, list):
            raw = bytes(int(b) & 0xFF for b in inp)
        elif isinstance(inp, str):
            raw = bytes.fromhex(inp.replace(" ", "")) if inp and all(ch in "0123456789abcdefABCDEF " for ch in inp) and len(inp.replace(" ", "")) % 2 == 0 else inp.encode("latin1")
        else:
            raw = b""
        assert is_leading_zero_pcm(raw) is bool(case["expect"]), f"{case['cid']}: raw={raw!r}"
    elif sub == "clean_params":
        inp = case["input"]
        if isinstance(inp, dict):
            parsed_in = {
                k: (float("nan") if v == "NaN" else float("inf") if v == "Inf" else v)
                for k, v in inp.items()
            }
        else:
            parsed_in = inp
        out = _clean_params(parsed_in)
        assert all(not isinstance(v, bool) and math.isfinite(v) for v in out.values())
        if isinstance(case.get("expect"), dict):
            assert out == case["expect"], f"{case['cid']}: got {out}, expected {case['expect']}"
    else:
        inst = build_system_instruction(tts_enabled=False)
        vocab = [w.lower() for w in build_custom_vocabulary()]
        assert "action-only" in inst.lower() or "im lặng" in inst.lower()
        assert any("tam giác" in w or "archimedes" in w or "lực đẩy" in w for w in vocab)
