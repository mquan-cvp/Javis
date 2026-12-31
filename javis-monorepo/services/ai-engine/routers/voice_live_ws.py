"""
Router: Real-time Voice Control via Gemini Live API (`WS /ws/voice-live`, `GET /api/v1/voice-live/status`).

Architecture & `gemini-live-api-dev` compliance:
- Keeps `GEMINI_API_KEY` strictly on the server (never exposed to browser clients).
- Uses the new `google-genai >= 3.7.0` SDK with `api_version="v1beta"` pinned everywhere.
- Default Paid tier: `gemini-live-1` over Live Interactions API (`v1beta`, `store=False`,
  lowercase `thinking_level`, array `speech_config=[{"voice": "Fola", "language": "vi-VN"}]`,
  Function Calling with instant `function_result` replies, clean `interaction.requires_reconnection`
  detach + reconnect to the same `interaction.id`, and leading <=4-byte zero PCM filtering).
- Optional Free tier: `gemini-4-live` over `BidiGenerateContent` (`v1beta`, UPPERCASE `thinking_level`,
  `behavior="NON_BLOCKING"` when thinking is enabled).
- Lightweight STT fallback: `gemini-transcribe-live-1` over `BidiGenerateContent` (`v1beta`,
  `mode="SMART"`, `custom_vocabulary` auto-loaded from `data/preset_catalog.json` + Vietnamese STEM terms).
- Default `tts=0` (quiet classroom mode: no speaker audio; only live captions + deterministic board commands).
- Broadcasts `VOICE_COMMAND`, `VOICE_TRANSCRIPT`, and `VOICE_STATUS` to Javis Teacher Board(s) and
  Whiteboard(s) connected to `/ws/whiteboard-sync?channel=<channel>`.
"""
from __future__ import annotations

import asyncio
import base64
from contextlib import asynccontextmanager
import importlib.util
import json
import math
import os
from pathlib import Path
import re
import time
from typing import Any, AsyncIterator, Dict, List, Optional, Tuple

from fastapi import APIRouter, WebSocket, WebSocketDisconnect

from routers.whiteboard_sync_ws import (
    _norm_channel,
    broadcast_to_boards,
    broadcast_to_writers,
    get_board_open_template,
)

router = APIRouter(tags=["Voice Live Control"])

BYTES_PER_SECOND = 16000 * 2  # PCM s16le mono 16 kHz
MAX_RECONNECTS = 4
ALLOWED_BOARD_CONTROLS = frozenset({"close_sim", "toggle_3d", "clear_board", "undo", "next_page"})
ALLOWED_3D_MODES = frozenset({"toggle", "2d", "3d"})
ALLOWED_RELATIVE_OPS = frozenset({"closer", "farther", "center", "oscillate", "stop", "increase", "decrease", "min", "max", "flip", "reset"})

_CATALOG_PATH = Path(__file__).resolve().parent.parent / "data" / "preset_catalog.json"
_CATALOG_CACHE: Optional[Dict[str, Dict[str, Any]]] = None
_VOCAB_CACHE: Optional[List[str]] = None

# Curated Vietnamese STEM & phonetic vocabulary (used in system prompt + transcribe custom_vocabulary)
_BASE_STEM_TERMS: List[str] = [
    "Archimedes", "Ác-si-mét", "lực đẩy Archimedes", "áp suất chất lỏng",
    "đòn bẩy", "cánh tay đòn", "mômen lực", "điểm tựa",
    "nam châm điện", "cảm ứng điện từ", "định luật Faraday", "lực Lorentz",
    "định luật Ohm", "mạch điện", "điện trở", "cường độ dòng điện", "hiệu điện thế",
    "định luật Newton", "lò xo", "định luật Hooke", "định luật Coulomb",
    "thấu kính hội tụ", "thấu kính phân kì", "con lắc đơn", "con lắc lò xo", "ném xiên",
    "khối lượng riêng", "khối lượng riêng vật", "khối lượng riêng chất lỏng", "độ sâu",
    "quang hợp", "nguyên phân", "giảm phân", "nhiễm sắc thể", "định luật Mendel", "ADN", "ARN",
    "phương trình hóa học", "phản ứng oxi hóa khử", "axit", "bazơ", "muối", "pH", "tốc độ phản ứng",
    "đồ thị hàm số", "parabol", "hình chóp", "hình lăng trụ", "đạo hàm", "tích phân",
    "tam giác", "tam giác vuông", "tam giác cân", "tam giác đều", "tứ giác",
    "hình vuông", "hình chữ nhật", "hình bình hành", "hình thoi",
    "hình thang", "hình thang vuông", "hình thang cân", "tứ diện",
    "đường tròn", "bán kính", "đường kính", "dây cung", "tiếp tuyến", "tiếp điểm", "cát tuyến",
    "trung điểm", "đường cao", "đường trung tuyến", "đường phân giác", "đường trung trực",
    "trọng tâm", "trực tâm", "giao điểm", "vuông góc", "song song", "hình chiếu",
    "nội tiếp", "ngoại tiếp",
    "Javis", "chuyển sang 3D", "về 2D", "tắt mô hình", "xóa hết bảng", "hoàn tác",
]

# Slider parameter cheat-sheet for the most commonly spoken models so Gemini Live emits exact slider keys
_SLIDER_HINTS = """
Tham số thanh trượt chuẩn của các mô hình hay dùng (dùng ĐÚNG tên khóa khi truyền `params`/`deltas`/`targets`):
- PHYS_ELECTROMAGNET (Nam châm điện: đưa lõi sắt qua ống dây): `x` (vị trí lõi sắt lệch tâm ống, cm, -18..18, tâm cuộn dây ở x=0, mặc định -14 ở bên trái), `I` (dòng điện, A, -5..5, âm = đổi chiều), `N` (số vòng dây, 100..1000)
- PHYS_FLUID_PRESSURE (Áp suất chất lỏng & lực đẩy Archimedes): `rho` (khối lượng riêng chất lỏng, kg/m³, 700..13600), `rhoO` (khối lượng riêng vật, kg/m³, 200..8000), `h` (độ sâu, m, 0..10)
- PHYS_MOMENT_LEVER (Đòn bẩy / mômen lực): `d1` (cánh tay đòn trái, m), `d2` (cánh tay đòn phải, m), `m1` (khối lượng trái, kg), `m2` (khối lượng phải, kg)
- PHYS_OHM_CIRCUIT / PHYS_CIRCUIT_SERIES_PARALLEL (Mạch điện): `U` hoặc `E` (V), `R1`, `R2` (Ω)
- PHYS_PROJECTILE (Chuyển động ném xiên): `v0` (vận tốc đầu, m/s), `angle` (góc ném, độ)
- PHYS_PENDULUM / PHYS_SIMPLE_PENDULUM (Con lắc đơn): `L` (chiều dài dây, m), `theta0` (góc lệch, độ)
- PHYS_CONVERGING_LENS (Thấu kính hội tụ): `f` (tiêu cự, cm), `d` (khoảng cách vật, cm)
- PHYS_HOOKE_SPRING (Định luật Hooke / lò xo): `k` (độ cứng, N/m), `m` (khối lượng, kg)
""".strip()


# ---------------------------------------------------------------- Environment & Budget helpers
def _int_env(name: str, fallback_name: Optional[str], default: int) -> int:
    raw = os.getenv(name, "")
    if not raw and fallback_name:
        raw = os.getenv(fallback_name, "")
    try:
        return max(1, int(raw or default))
    except ValueError:
        return default


def _api_key() -> str:
    direct = (os.getenv("GEMINI_LIVE_API_KEY") or os.getenv("GEMINI_API_KEY") or "").strip()
    if direct:
        return direct
    pool = (os.getenv("GEMINI_API_KEYS") or "").strip()
    if pool:
        first = pool.split(",")[0].strip()
        if first:
            return first
    return ""


def _live_model() -> str:
    return (os.getenv("GEMINI_LIVE_MODEL") or "gemini-live-1").strip() or "gemini-live-1"


def _voice_name() -> str:
    return (os.getenv("GEMINI_LIVE_VOICE") or "Fola").strip() or "Fola"


def _sdk_available() -> bool:
    try:
        return importlib.util.find_spec("google.genai") is not None
    except Exception:
        return False


def _mode_for_model(model: str) -> str:
    m = (model or "").strip().lower()
    if m.startswith("gemini-transcribe"):
        return "bidi_transcribe"
    if m == "gemini-4-live" or m.startswith("gemini-4-live-"):
        return "bidi_live"
    if (os.getenv("GEMINI_LIVE_TRANSPORT") or "").strip().lower() == "bidi":
        return "bidi_live"
    return "live_interactions"


def _enabled() -> bool:
    flag = (os.getenv("VOICE_LIVE_ENABLED", "true") or "true").strip().lower()
    if flag in ("0", "false", "no", "off"):
        return False
    return bool(_api_key()) and _sdk_available()


def _thinking_level_for_surface(model: str, surface: str) -> str:
    default = "low" if "duplex" in (model or "").lower() else "minimal"
    raw = (os.getenv("GEMINI_LIVE_THINKING_LEVEL") or default).strip().lower()
    if raw not in ("minimal", "low", "medium", "high"):
        raw = default
    # `gemini-live-duplex-1` rejects "minimal" with INVALID_ARGUMENT
    if "duplex" in (model or "").lower() and raw == "minimal":
        raw = "low"
    # Live Interactions requires lowercase; BidiGenerateContent requires UPPERCASE
    return raw.upper() if surface == "bidi" else raw.lower()


def _origin_ok(origin: Optional[str]) -> bool:
    allowed = [o.strip() for o in os.getenv("CORS_ORIGINS", "*").split(",") if o.strip()]
    regex = os.getenv("CORS_ORIGIN_REGEX") or ""
    if "*" in allowed:
        return True
    # CLI, tests, and local `file:///D:/Javis/whiteboard/index.html` send empty or "null" Origin
    if not origin or origin.strip().lower() == "null":
        return True
    return origin in allowed or bool(regex and re.fullmatch(regex, origin))


class _Budget:
    def __init__(self) -> None:
        self.active = 0
        self.day = ""
        self.seconds = 0.0

    def _roll(self) -> None:
        today = time.strftime("%Y-%m-%d")
        if today != self.day:
            self.day, self.seconds = today, 0.0

    def try_open(self) -> Optional[str]:
        self._roll()
        max_conc = _int_env("VOICE_LIVE_MAX_CONCURRENT", "STT_MAX_CONCURRENT", 2)
        max_daily_s = _int_env("VOICE_LIVE_DAILY_MINUTES", "STT_DAILY_MINUTES", 600) * 60
        if self.active >= max_conc:
            return "busy"
        if self.seconds >= max_daily_s:
            return "quota"
        self.active += 1
        return None

    def add(self, seconds: float) -> bool:
        self._roll()
        self.seconds += max(0.0, seconds)
        max_daily_s = _int_env("VOICE_LIVE_DAILY_MINUTES", "STT_DAILY_MINUTES", 600) * 60
        return self.seconds < max_daily_s

    def close(self) -> None:
        self.active = max(0, self.active - 1)

    def reset(self) -> None:
        self.active = 0
        self.day = ""
        self.seconds = 0.0


_budget = _Budget()


# ---------------------------------------------------------------- Preset Catalog & Prompt
def load_preset_catalog() -> Dict[str, Dict[str, Any]]:
    """Load and cache `data/preset_catalog.json` keyed by `id`."""
    global _CATALOG_CACHE
    if _CATALOG_CACHE is not None:
        return _CATALOG_CACHE
    catalog: Dict[str, Dict[str, Any]] = {}
    if _CATALOG_PATH.exists():
        try:
            items = json.loads(_CATALOG_PATH.read_text(encoding="utf-8"))
            if isinstance(items, list):
                for item in items:
                    if isinstance(item, dict) and item.get("id"):
                        pid = str(item["id"]).strip()
                        catalog[pid] = {
                            "id": pid,
                            "title": str(item.get("title") or pid).strip(),
                            "engine": str(item.get("engine") or "").strip(),
                            "family": str(item.get("family") or "").strip(),
                        }
        except Exception:
            pass
    _CATALOG_CACHE = catalog
    return catalog


def build_custom_vocabulary(limit: int = 1000) -> List[str]:
    """Auto-build up to `limit` unique STEM terms from `preset_catalog.json` + Vietnamese dictionary."""
    global _VOCAB_CACHE
    if _VOCAB_CACHE is not None and len(_VOCAB_CACHE) <= limit:
        return _VOCAB_CACHE

    seen = set()
    terms: List[str] = []

    def _add(term: str) -> None:
        clean = re.sub(r"\s+", " ", term).strip(" ,.;:()\"'–-")
        if len(clean) < 2 or len(clean) > 64:
            return
        key = clean.lower()
        if key not in seen and len(terms) < limit:
            seen.add(key)
            terms.append(clean)

    for base in _BASE_STEM_TERMS:
        _add(base)

    for item in load_preset_catalog().values():
        title = item.get("title") or ""
        # Add concise segments from each preset title (split on : , ; – -)
        for part in re.split(r"[:;–—()]+", title):
            part = re.sub(r"^Thực hành\s*", "", part, flags=re.IGNORECASE).strip()
            if 3 <= len(part) <= 48:
                _add(part)
        if len(terms) >= limit:
            break

    _VOCAB_CACHE = terms[:limit]
    return _VOCAB_CACHE


def build_system_instruction(tts_enabled: bool = False) -> str:
    catalog = load_preset_catalog()
    lines = [
        f"- {pid}: {meta['title']} [{meta['engine']}/{meta['family']}]"
        for pid, meta in catalog.items()
    ]
    catalog_block = "\n".join(lines)
    reply_rule = (
        "Sau khi gọi công cụ xong, xác nhận ngắn gọn 1 câu tự nhiên bằng tiếng Việt (tối đa 12 từ)."
        if tts_enabled
        else "CHẾ ĐỘ THỰC THI IM LẶNG (Action-Only, tts=0): TUYỆT ĐỐI KHÔNG trò chuyện, KHÔNG chào hỏi, KHÔNG giải thích, KHÔNG xác nhận lại bằng lời. Nghe xong ý định giáo viên thì CHỈ gọi đúng công cụ ngay lập tức rồi im lặng."
    )
    return (
        "Bạn là trợ lý điều khiển giọng nói thời gian thực cho hệ thống Bảng trắng & Bảng thông minh Javis.\n"
        "Giáo viên nói tiếng Việt tự nhiên (có thể phát âm lệch hoặc phiên âm Việt hóa). Hãy hiểu đúng ý định STEM và gọi công cụ tương ứng NGAY LẬP TỨC:\n"
        "1. Khi giáo viên muốn mở một mô phỏng/thí nghiệm trong danh mục bên dưới → gọi `open_simulation(template_id, params?, spoken_summary?)`.\n"
        "   CHỈ ĐƯỢC chọn `template_id` có thật trong danh mục. Hiểu các cách phát âm/phiên âm tiếng Việt:\n"
        "   - 'ascimet', 'acsimet', 'acsinmet', 'ác-si-mét', 'ác xi mét', 'lực đẩy ac' → `PHYS_FLUID_PRESSURE`\n"
        "   - 'niutơn', 'niu tơn' → mô hình Newton; 'húc' → Hooke; 'cu-lông' → Coulomb; 'ôm' → Ohm; 'fa-ra-đây' → Faraday; 'lô-ren' → Lorentz; 'men-đen' → Mendel.\n"
        "2. Khi giáo viên nói nối tiếp để chỉnh thông số hoặc DI CHUYỂN/ĐIỀU KHIỂN mô hình đang mở như có người kéo trực tiếp → gọi `update_simulation_params` với `animate=true`:\n"
        "   - Có số cụ thể (vd: 'tăng độ sâu lên 5 mét', 'đổi khối lượng riêng vật thành 800') → truyền `params`.\n"
        "   - Lệnh tương đối / định tính không nêu số cụ thể → truyền `targets` (giá trị thuộc: 'closer', 'farther', 'center', 'oscillate', 'stop', 'increase', 'decrease', 'min', 'max', 'flip', 'reset') hoặc `deltas`:\n"
        "     * 'cục sắt đẩy vô đẩy ra' / 'đẩy vào đẩy ra' / 'đưa lõi sắt vào ra liên tục' / 'di chuyển qua lại' → `update_simulation_params(template_id='PHYS_ELECTROMAGNET', targets={'x': 'oscillate'}, animate=true, duration_ms=7600)`\n"
        "     * 'dừng lại' / 'ngừng đẩy cục sắt' → `update_simulation_params(template_id='PHYS_ELECTROMAGNET', targets={'x': 'stop'}, animate=true)`\n"
        "     * 'cuộn sắt tiến gần hơn đến với cuộn dây' / 'cục sắt tiến gần' / 'đẩy cục sắt vô' / 'đưa lõi sắt lại gần hơn' → `update_simulation_params(template_id='PHYS_ELECTROMAGNET', targets={'x': 'closer'}, animate=true)`\n"
        "     * 'đẩy lõi sắt vào giữa cuộn dây' / 'đưa lõi sắt vào trong ống dây' → `update_simulation_params(template_id='PHYS_ELECTROMAGNET', targets={'x': 'center'}, animate=true)`\n"
        "     * 'cục sắt lùi ra xa' / 'kéo lõi sắt ra xa' / 'rút lõi sắt ra ngoài' → `update_simulation_params(template_id='PHYS_ELECTROMAGNET', targets={'x': 'farther'}, animate=true)`\n"
        "     * 'đảo chiều dòng điện' → `update_simulation_params(template_id='PHYS_ELECTROMAGNET', targets={'I': 'flip'}, animate=true)`\n"
        "     * 'tăng dòng điện lên' / 'tăng độ sâu thêm một chút' → `targets={'I': 'increase'}` hoặc `targets={'h': 'increase'}`.\n"
        "3. Khi giáo viên yêu cầu vẽ đồ thị/hàm số/phương trình hóa học/hình học cụ thể không khớp preset cố định (vd: 'vẽ đồ thị y = sin 2x', 'viết phản ứng Fe cộng HCl', 'cho tam giác ABC có AB dài 3 cm, AC dài 5 cm') → gọi `visualize_expression(text)`.\n"
        "   - Với hình học nhiều bước: CHỈ truyền đúng mệnh đề mới giáo viên vừa nói (vd: 'Kẻ đường cao AH', 'D là trung điểm của AB', 'Nối C và D', 'AB dài 3 cm, AC dài 5 cm', \"O' là tâm đường tròn nội tiếp\") để bảng tự ghép vào hình hiện có; BẮT BUỘC giữ nguyên chính xác mọi tên điểm (kể cả dấu phẩy như O', A', M') và độ dài cạnh + đơn vị (cm, dm, m, mm, dam, hm, km).\n"
        "4. Khi giáo viên đặt câu hỏi kiến thức cần giải thích theo ngữ cảnh bảng (vd: 'giải thích vì sao vật nổi?') → gọi `ask_board(question)`.\n"
        "5. Khi giáo viên ra lệnh điều khiển bảng:\n"
        "   - 'tắt mô hình' / 'đóng mô phỏng' → `board_control(action='close_sim')`\n"
        "   - 'chuyển sang 3D' → `board_control(action='toggle_3d', mode='3d')`; 'về 2D' → `board_control(action='toggle_3d', mode='2d')`; 'đổi 2D 3D' → `board_control(action='toggle_3d', mode='toggle')`\n"
        "   - 'xóa hết bảng' → `board_control(action='clear_board')`\n"
        "   - 'hoàn tác' / 'quay lại' → `board_control(action='undo')`\n"
        "   - 'trang mới' / 'sang trang' → `board_control(action='next_page')`\n"
        f"{reply_rule}\n\n"
        f"{_SLIDER_HINTS}\n\n"
        f"DANH MỤC MÔ HÌNH HỢP LỆ ({len(catalog)} mô hình):\n"
        f"{catalog_block}"
    )


# ---------------------------------------------------------------- Tool Declarations
def _raw_tool_specs() -> List[Dict[str, Any]]:
    return [
        {
            "name": "open_simulation",
            "description": (
                "Mở ngay một mô hình trực quan tương tác có sẵn trong danh mục Javis trên Bảng thông minh "
                "và tùy chọn áp đặt luôn giá trị các thanh trượt."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "template_id": {
                        "type": "string",
                        "description": "Mã template_id chính xác có trong danh mục mô hình (vd: PHYS_FLUID_PRESSURE).",
                    },
                    "params": {
                        "type": "object",
                        "description": "Các cặp khóa thanh trượt -> giá trị số (vd: {\"rhoO\": 800, \"rho\": 1000, \"h\": 5}).",
                        "additionalProperties": {"type": "number"},
                    },
                    "spoken_summary": {
                        "type": "string",
                        "description": "Tóm tắt rất ngắn mô hình và tham số đã mở bằng tiếng Việt.",
                    },
                },
                "required": ["template_id"],
            },
        },
        {
            "name": "update_simulation_params",
            "description": (
                "Cập nhật hoặc trượt mượt tham số của mô hình đang mở trên Bảng thông minh theo lời nói nối tiếp "
                "(hỗ trợ cả giá trị tuyệt đối `params`, độ dịch tương đối `deltas`, và hướng định tính `targets` như tiến gần/kéo xa/vào giữa/tăng/giảm/đảo chiều)."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "params": {
                        "type": "object",
                        "description": "Giá trị tuyệt đối cần đặt (vd: {\"h\": 5, \"I\": 0}).",
                        "additionalProperties": {"type": "number"},
                    },
                    "deltas": {
                        "type": "object",
                        "description": "Độ dịch tương đối cộng vào giá trị hiện tại (vd: {\"x\": 6}).",
                        "additionalProperties": {"type": "number"},
                    },
                    "targets": {
                        "type": "object",
                        "description": (
                            "Lệnh điều chỉnh định tính theo giá trị hiện tại: "
                            "'closer' | 'farther' | 'center' | 'oscillate' | 'stop' | 'increase' | 'decrease' | 'min' | 'max' | 'flip' | 'reset' "
                            "(vd: {\"x\": \"oscillate\"} khi nói 'cục sắt đẩy vô đẩy ra', {\"x\": \"closer\"} khi nói 'cục sắt tiến gần', {\"x\": \"farther\"} khi nói 'cục sắt lùi ra xa')."
                        ),
                        "additionalProperties": {"type": "string"},
                    },
                    "amounts": {
                        "type": "object",
                        "description": "Độ lớn bước tùy chọn cho `targets` (vd: {\"x\": 4} khi nói 'tiến gần thêm 4 cm').",
                        "additionalProperties": {"type": "number"},
                    },
                    "animate": {
                        "type": "boolean",
                        "description": "True (mặc định) để mô hình trượt mượt 60fps như có người kéo trực tiếp.",
                    },
                    "duration_ms": {
                        "type": "integer",
                        "description": "Thời gian trượt mượt tính bằng ms (mặc định 1100).",
                    },
                    "template_id": {
                        "type": "string",
                        "description": "Mã mô hình tùy chọn nếu cần chỉ rõ mô hình đích (vd: PHYS_ELECTROMAGNET).",
                    },
                },
                "required": [],
            },
        },
        {
            "name": "visualize_expression",
            "description": "Vẽ đồ thị hàm số, phương trình hóa học, hoặc biểu thức/hình học tự do không nằm trong preset cố định.",
            "parameters": {
                "type": "object",
                "properties": {
                    "text": {
                        "type": "string",
                        "description": "Biểu thức, công thức hoặc mô tả cần trực quan hóa (vd: 'y = sin(2x)', 'Fe + HCl').",
                    },
                },
                "required": ["text"],
            },
        },
        {
            "name": "ask_board",
            "description": "Mở thẻ Hỏi đáp AI trên Bảng thông minh để giải thích câu hỏi kiến thức của giáo viên/học sinh.",
            "parameters": {
                "type": "object",
                "properties": {
                    "question": {
                        "type": "string",
                        "description": "Câu hỏi cần giải thích bằng tiếng Việt.",
                    },
                },
                "required": ["question"],
            },
        },
        {
            "name": "board_control",
            "description": "Thực hiện lệnh điều khiển nhanh trên Bảng thông minh.",
            "parameters": {
                "type": "object",
                "properties": {
                    "action": {
                        "type": "string",
                        "enum": ["close_sim", "toggle_3d", "clear_board", "undo", "next_page"],
                        "description": "Hành động điều khiển bảng.",
                    },
                    "mode": {
                        "type": "string",
                        "enum": ["toggle", "2d", "3d"],
                        "description": "Chế độ 2D/3D khi action là 'toggle_3d'.",
                    },
                },
                "required": ["action"],
            },
        },
    ]


def build_live_interaction_tools() -> List[Dict[str, Any]]:
    """Live Interactions API (`v1beta`) tool format: `{"type": "function", ...}`."""
    return [{"type": "function", **spec} for spec in _raw_tool_specs()]


def build_bidi_tools(non_blocking: bool = False) -> List[Any]:
    """BidiGenerateContent (`v1beta`) tool declarations using `google.genai.types`."""
    from google.genai import types

    decls = []
    for spec in _raw_tool_specs():
        kwargs: Dict[str, Any] = {
            "name": spec["name"],
            "description": spec["description"],
            "parameters_json_schema": spec["parameters"],
        }
        if non_blocking:
            kwargs["behavior"] = "NON_BLOCKING"
        decls.append(types.FunctionDeclaration(**kwargs))
    return [types.Tool(function_declarations=decls)]


# ---------------------------------------------------------------- Utilities (PCM hygiene, event helpers)
def is_leading_zero_pcm(chunk: bytes) -> bool:
    """Per `gemini-live-api-dev` Best Practice #7: discard empty or <=4-byte all-zero leading 24 kHz PCM chunks."""
    if not chunk:
        return True
    return len(chunk) <= 4 and all(b == 0 for b in chunk)


def _field(obj: Any, name: str, default: Any = None) -> Any:
    if obj is None:
        return default
    if isinstance(obj, dict):
        return obj.get(name, default)
    return getattr(obj, name, default)


def _clean_params(raw: Any) -> Dict[str, float]:
    if not isinstance(raw, dict):
        return {}
    out: Dict[str, float] = {}
    for k, v in raw.items():
        key = str(k).strip()
        if not key or isinstance(v, bool):
            continue
        try:
            num = float(v)
        except (TypeError, ValueError):
            continue
        if math.isfinite(num):
            out[key] = num
    return out


async def _safe_send_ws(ws: WebSocket, payload: Dict[str, Any]) -> bool:
    try:
        await ws.send_text(json.dumps(payload, ensure_ascii=False))
        return True
    except Exception:
        return False


def _format_params_label(params: Dict[str, float]) -> str:
    if not params:
        return ""
    parts = []
    for k, v in params.items():
        val = int(v) if float(v).is_integer() else round(v, 3)
        parts.append(f"{k}={val}")
    return f" ({', '.join(parts)})"


# ---------------------------------------------------------------- Tool Execution -> Board Broadcast
async def execute_voice_tool(
    channel: str,
    source: str,
    name: str,
    raw_args: Any,
    session_state: Dict[str, Any],
    client_ws: Optional[WebSocket] = None,
) -> Tuple[Dict[str, Any], bool]:
    """
    Validate and dispatch a Gemini Live function call to `/ws/whiteboard-sync` boards & writers.
    Returns `(result_payload, is_error)` to send back immediately as `function_result`.
    """
    chan = _norm_channel(channel)
    if isinstance(raw_args, str):
        try:
            args = json.loads(raw_args)
        except ValueError:
            args = {}
    elif isinstance(raw_args, dict):
        args = raw_args
    else:
        args = {}

    catalog = load_preset_catalog()
    transcript = str(session_state.get("last_user_transcript") or "").strip()

    async def _notify_status(message: str, **extra: Any) -> None:
        evt = {
            "type": "VOICE_STATUS",
            "status": "command_sent",
            "message": message,
            "source": source,
            "channel": chan,
            **extra,
        }
        await broadcast_to_boards(chan, evt)
        await broadcast_to_writers(chan, evt)
        if client_ws is not None:
            await _safe_send_ws(client_ws, evt)

    if name == "open_simulation":
        tid = str(args.get("template_id") or "").strip()
        if not tid or tid not in catalog:
            return (
                {
                    "ok": False,
                    "error": "unknown_template_id",
                    "template_id": tid,
                    "message": f"template_id '{tid}' không tồn tại trong danh mục preset_catalog.json.",
                },
                True,
            )
        meta = catalog[tid]
        params = _clean_params(args.get("params"))
        spoken_summary = str(args.get("spoken_summary") or "").strip()
        session_state["open_template_id"] = tid

        cmd = {
            "type": "VOICE_COMMAND",
            "action": "OPEN_SIM",
            "templateId": tid,
            "title": meta["title"],
            "params": params,
            "spokenSummary": spoken_summary,
            "transcript": transcript,
            "source": source,
            "channel": chan,
        }
        reached = await broadcast_to_boards(chan, cmd)
        confirm = f"Đã mở trên bảng thông minh: {meta['title']}{_format_params_label(params)}"
        await _notify_status(confirm, action="OPEN_SIM", templateId=tid, title=meta["title"], params=params)
        return (
            {
                "ok": True,
                "template_id": tid,
                "title": meta["title"],
                "params": params,
                "boards_notified": reached,
            },
            False,
        )

    if name == "update_simulation_params":
        tid = str(
            args.get("template_id")
            or session_state.get("open_template_id")
            or get_board_open_template(chan)
            or ""
        ).strip()
        if tid and tid not in catalog:
            return (
                {
                    "ok": False,
                    "error": "unknown_template_id",
                    "template_id": tid,
                },
                True,
            )
        params = _clean_params(args.get("params"))
        deltas = _clean_params(args.get("deltas"))
        amounts = {k: v for k, v in _clean_params(args.get("amounts")).items() if v > 0}
        raw_targets = args.get("targets")
        targets: Dict[str, str] = {}
        if isinstance(raw_targets, dict):
            for k, v in raw_targets.items():
                key = str(k).strip()
                op = str(v or "").strip().lower()
                if key and op in ALLOWED_RELATIVE_OPS:
                    targets[key] = op

        if not params and not deltas and not targets:
            return ({"ok": False, "error": "empty_params", "message": "Không có tham số hợp lệ."}, True)
        if tid:
            session_state["open_template_id"] = tid

        animate_raw = args.get("animate")
        animate = bool(animate_raw) if isinstance(animate_raw, bool) else True
        default_dur = 7600 if "oscillate" in targets.values() else 1100
        try:
            duration_ms = max(0, min(15000, int(args.get("duration_ms") if args.get("duration_ms") is not None else default_dur)))
        except (TypeError, ValueError):
            duration_ms = default_dur

        target_summary = ", ".join(f"{k}:{op}" for k, op in targets.items())
        delta_summary = ", ".join(f"{k}{'+' if v >= 0 else ''}{int(v) if float(v).is_integer() else round(v, 3)}" for k, v in deltas.items())
        extra_bits = ", ".join(x for x in (target_summary, delta_summary) if x)
        confirm = f"Đang điều chỉnh mô hình{_format_params_label(params)}{f' ({extra_bits})' if extra_bits else ''}"

        cmd = {
            "type": "VOICE_COMMAND",
            "action": "UPDATE_PARAMS",
            "templateId": tid or None,
            "params": params,
            "deltas": deltas,
            "targets": targets,
            "amounts": amounts,
            "animate": animate,
            "durationMs": duration_ms,
            "message": confirm,
            "transcript": transcript,
            "source": source,
            "channel": chan,
        }
        reached = await broadcast_to_boards(chan, cmd)
        await _notify_status(
            confirm,
            action="UPDATE_PARAMS",
            templateId=tid or None,
            params=params,
            deltas=deltas,
            targets=targets,
            animate=animate,
        )
        return (
            {
                "ok": True,
                "template_id": tid or None,
                "params": params,
                "deltas": deltas,
                "targets": targets,
                "animate": animate,
                "boards_notified": reached,
            },
            False,
        )

    if name == "visualize_expression":
        text = str(args.get("text") or "").strip()
        if not text:
            return ({"ok": False, "error": "empty_text"}, True)
        cmd = {
            "type": "VOICE_COMMAND",
            "action": "VISUALIZE_TEXT",
            "text": text,
            "transcript": transcript or text,
            "source": source,
            "channel": chan,
        }
        reached = await broadcast_to_boards(chan, cmd)
        await _notify_status(f"Đang trực quan trên bảng thông minh: {text}", action="VISUALIZE_TEXT", text=text)
        return ({"ok": True, "text": text, "boards_notified": reached}, False)

    if name == "ask_board":
        question = str(args.get("question") or "").strip()
        if not question:
            return ({"ok": False, "error": "empty_question"}, True)
        cmd = {
            "type": "VOICE_COMMAND",
            "action": "ASK_BOARD",
            "question": question,
            "transcript": transcript or question,
            "source": source,
            "channel": chan,
        }
        reached = await broadcast_to_boards(chan, cmd)
        await _notify_status(f"Đã mở Hỏi đáp AI: {question}", action="ASK_BOARD", question=question)
        return ({"ok": True, "question": question, "boards_notified": reached}, False)

    if name == "board_control":
        action = str(args.get("action") or "").strip()
        if action not in ALLOWED_BOARD_CONTROLS:
            return ({"ok": False, "error": "unknown_control_action", "action": action}, True)
        mode = str(args.get("mode") or "toggle").strip().lower()
        if mode not in ALLOWED_3D_MODES:
            mode = "toggle"
        if action == "close_sim":
            session_state["open_template_id"] = None
        cmd = {
            "type": "VOICE_COMMAND",
            "action": "BOARD_CONTROL",
            "control": action,
            "mode": mode if action == "toggle_3d" else None,
            "transcript": transcript,
            "source": source,
            "channel": chan,
        }
        reached = await broadcast_to_boards(chan, cmd)
        labels = {
            "close_sim": "Đã tắt mô hình trên bảng thông minh",
            "toggle_3d": f"Đã chuyển góc nhìn ({mode.upper()})" if mode in ("2d", "3d") else "Đã đổi chế độ 2D/3D",
            "clear_board": "Đã xóa hết bảng thông minh",
            "undo": "Đã hoàn tác trên bảng thông minh",
            "next_page": "Đã chuyển sang trang bảng mới",
        }
        await _notify_status(labels[action], action="BOARD_CONTROL", control=action, mode=cmd["mode"])
        return ({"ok": True, "control": action, "mode": cmd["mode"], "boards_notified": reached}, False)

    return ({"ok": False, "error": "unknown_tool", "name": name}, True)


# ---------------------------------------------------------------- SDK Session Factories (mockable in pytest)
async def _create_live_interaction(
    api_key: str,
    model: str,
    system_instruction: str,
    tools: List[Dict[str, Any]],
    generation_config: Dict[str, Any],
) -> str:
    """Create a Live Interaction on `v1beta` with `store=False` and return `interaction.id`."""
    from google import genai

    client = genai.Client(api_key=api_key, http_options={"api_version": "v1beta"})
    kwargs = dict(
        model=model,
        store=False,
        system_instruction=system_instruction,
        tools=tools,
        generation_config=generation_config,
        api_version="v1beta",
    )
    if hasattr(client.aio, "interactions") and hasattr(client.aio.interactions, "create"):
        interaction = await client.aio.interactions.create(**kwargs)
    else:
        interaction = await asyncio.to_thread(client.interactions.create, **kwargs)
    return str(interaction.id)


@asynccontextmanager
async def _open_live_interaction_session(api_key: str, interaction_id: str) -> AsyncIterator[Any]:
    """Open a Live Interactions WebSocket session on `v1beta` for `interaction_id`."""
    from google import genai

    client = genai.Client(api_key=api_key, http_options={"api_version": "v1beta"})
    async with client.aio.interactions.connect(interaction_id, api_version="v1beta") as session:
        yield session


@asynccontextmanager
async def _open_bidi_session(api_key: str, model: str, config: Any) -> AsyncIterator[Any]:
    """Open a `BidiGenerateContent` WebSocket session on `v1beta`."""
    from google import genai

    client = genai.Client(api_key=api_key, http_options={"api_version": "v1beta"})
    async with client.aio.live.connect(model=model, config=config) as session:
        yield session


# ---------------------------------------------------------------- Shared Transcript Helper
async def _emit_transcript(
    channel: str,
    source_client: str,
    speaker: str,
    text: str,
    is_final: bool,
    transcript_id: Optional[str],
    client_ws: WebSocket,
) -> None:
    clean = text.strip()
    if not clean:
        return
    evt = {
        "type": "VOICE_TRANSCRIPT",
        "speaker": speaker,
        "text": clean,
        "isFinal": is_final,
        "transcriptId": transcript_id,
        "source": source_client,
        "channel": channel,
    }
    await _safe_send_ws(client_ws, evt)
    await broadcast_to_boards(channel, evt)
    await broadcast_to_writers(channel, evt)


# ---------------------------------------------------------------- Mode 1: Live Interactions (`gemini-live-1`)
async def _run_live_interactions_bridge(
    ws: WebSocket,
    api_key: str,
    model: str,
    channel: str,
    source: str,
    session_state: Dict[str, Any],
    started: float,
) -> None:
    thinking_level = _thinking_level_for_surface(model, surface="live_interactions")
    gen_cfg: Dict[str, Any] = {
        "thinking_level": thinking_level,  # lowercase on Live Interactions
        "speech_config": [{"voice": _voice_name(), "language": "vi-VN"}],  # MUST be array
    }
    system_instruction = build_system_instruction(tts_enabled=bool(session_state["tts"]))
    tools = build_live_interaction_tools()

    interaction_id = await _create_live_interaction(
        api_key=api_key,
        model=model,
        system_instruction=system_instruction,
        tools=tools,
        generation_config=gen_cfg,
    )

    max_session_s = _int_env("VOICE_LIVE_MAX_SESSION_S", "STT_MAX_SESSION_S", 600)
    client_stop = asyncio.Event()
    audio_queue: asyncio.Queue[Optional[bytes]] = asyncio.Queue(maxsize=128)

    async def read_client() -> None:
        try:
            while not client_stop.is_set():
                msg = await ws.receive()
                if msg.get("type") == "websocket.disconnect":
                    client_stop.set()
                    return
                data = msg.get("bytes")
                if data:
                    if not _budget.add(len(data) / BYTES_PER_SECOND):
                        await _safe_send_ws(ws, {
                            "type": "error",
                            "code": "quota",
                            "message": "Đã hết hạn mức giọng nói hôm nay.",
                        })
                        client_stop.set()
                        return
                    if time.monotonic() - started > max_session_s:
                        await _safe_send_ws(ws, {
                            "type": "error",
                            "code": "too_long",
                            "message": "Phiên micro đã quá thời lượng tối đa, hãy bật lại mic.",
                        })
                        client_stop.set()
                        return
                    if audio_queue.full():
                        try:
                            audio_queue.get_nowait()
                        except asyncio.QueueEmpty:
                            pass
                    await audio_queue.put(data)
                    continue
                text = msg.get("text")
                if text:
                    try:
                        ctrl = json.loads(text)
                    except ValueError:
                        continue
                    ctype = ctrl.get("type")
                    if ctype == "ping":
                        await _safe_send_ws(ws, {"type": "pong"})
                    elif ctype == "config":
                        if isinstance(ctrl.get("tts"), bool):
                            session_state["tts"] = ctrl["tts"]
                        if isinstance(ctrl.get("open_template_id"), str):
                            session_state["open_template_id"] = ctrl["open_template_id"].strip() or None
                    elif ctype == "stop":
                        client_stop.set()
                        return
        except WebSocketDisconnect:
            client_stop.set()
        finally:
            try:
                audio_queue.put_nowait(None)
            except asyncio.QueueFull:
                pass

    reader_task = asyncio.create_task(read_client())
    reconnects = 0
    transcript_buffers: Dict[str, str] = {}

    try:
        while not client_stop.is_set():
            reconnect_requested = False
            seen_nonzero_audio = False

            async with _open_live_interaction_session(api_key, interaction_id) as session:
                ready_evt = {
                    "type": "VOICE_STATUS",
                    "status": "listening",
                    "mode": "live_interactions",
                    "model": model,
                    "tts": bool(session_state["tts"]),
                    "message": "Đang nghe bằng Gemini Live…",
                    "source": source,
                    "channel": channel,
                }
                await _safe_send_ws(ws, {"type": "ready", "mode": "live_interactions", "model": model})
                await _safe_send_ws(ws, ready_evt)
                await broadcast_to_boards(channel, ready_evt)

                session_done = asyncio.Event()

                async def pump_audio() -> None:
                    while not client_stop.is_set() and not session_done.is_set():
                        try:
                            chunk = await asyncio.wait_for(audio_queue.get(), timeout=0.25)
                        except asyncio.TimeoutError:
                            continue
                        if chunk is None:
                            return
                        await session.send({
                            "event_type": "input.audio.append",
                            "data": base64.b64encode(chunk).decode("ascii"),
                        })

                async def pump_events() -> None:
                    nonlocal reconnect_requested, seen_nonzero_audio
                    async for ev in session.receive():
                        if client_stop.is_set():
                            return
                        etype = _field(ev, "event_type") or ""

                        if etype == "interaction.requires_reconnection":
                            reconnect_requested = True
                            try:
                                detach = getattr(session, "detach", None)
                                if callable(detach):
                                    res = detach()
                                    if asyncio.iscoroutine(res):
                                        await res
                            except Exception:
                                pass
                            reconn_evt = {
                                "type": "VOICE_STATUS",
                                "status": "reconnecting",
                                "message": "Đang nối lại phiên Gemini Live…",
                                "source": source,
                                "channel": channel,
                            }
                            await _safe_send_ws(ws, reconn_evt)
                            return

                        if etype in ("output.transcript.start", "output.transcript.delta", "output.transcript.stop"):
                            tid = str(_field(ev, "transcript_id") or "")
                            speaker = str(_field(ev, "source") or "user")
                            ttype = str(_field(ev, "transcription_type") or "")
                            delta = str(_field(ev, "text") or "")
                            is_final = (etype == "output.transcript.stop") or (ttype == "final")
                            if etype == "output.transcript.start":
                                transcript_buffers[tid] = delta
                            elif delta:
                                if ttype == "final" or etype == "output.transcript.stop":
                                    transcript_buffers[tid] = delta
                                else:
                                    transcript_buffers[tid] = transcript_buffers.get(tid, "") + delta
                            full_text = transcript_buffers.get(tid, delta).strip()
                            if speaker == "user" and full_text:
                                session_state["last_user_transcript"] = full_text
                            # Chế độ thực thi im lặng (tts=0): không gửi câu trả lời của AI (`speaker == "model"`) ra bảng
                            if full_text and (speaker == "user" or session_state["tts"]):
                                await _emit_transcript(channel, source, speaker, full_text, is_final, tid or None, ws)
                            if etype == "output.transcript.stop":
                                transcript_buffers.pop(tid, None)
                            continue

                        if etype == "function_call":
                            call_id = str(_field(ev, "call_id") or "")
                            fname = str(_field(ev, "name") or "")
                            fargs = _field(ev, "arguments")
                            result, is_error = await execute_voice_tool(
                                channel=channel,
                                source=source,
                                name=fname,
                                raw_args=fargs,
                                session_state=session_state,
                                client_ws=ws,
                            )
                            await session.send({
                                "event_type": "function_result",
                                "call_id": call_id,
                                "name": fname,
                                "is_error": is_error,
                                "result": result,
                            })
                            continue

                        if etype in ("output.audio.start", "output.audio.stop"):
                            seen_nonzero_audio = False
                            continue

                        if etype == "output.interrupted":
                            seen_nonzero_audio = False
                            if session_state["tts"]:
                                await _safe_send_ws(ws, {"type": "VOICE_AUDIO_STOP"})
                            continue

                        if etype == "output.audio.append":
                            if not session_state["tts"]:
                                continue
                            b64 = _field(ev, "data") or ""
                            if not isinstance(b64, str) or not b64:
                                continue
                            try:
                                raw_pcm = base64.b64decode(b64)
                            except Exception:
                                continue
                            if not seen_nonzero_audio and is_leading_zero_pcm(raw_pcm):
                                continue
                            seen_nonzero_audio = True
                            await _safe_send_ws(ws, {
                                "type": "VOICE_AUDIO",
                                "data": b64,
                                "sampleRate": 24000,
                            })
                            continue

                        if etype == "error":
                            err_obj = _field(ev, "error") or {}
                            code = str(_field(err_obj, "code") or "upstream")
                            msg_txt = str(_field(err_obj, "message") or "Phiên Gemini Live gặp sự cố.")
                            await _safe_send_ws(ws, {"type": "error", "code": code, "message": msg_txt})
                            client_stop.set()
                            return

                        if etype in ("interaction.completed", "interaction.cancelled"):
                            client_stop.set()
                            return

                t_audio = asyncio.create_task(pump_audio())
                t_events = asyncio.create_task(pump_events())
                try:
                    await asyncio.wait({t_audio, t_events, reader_task}, return_when=asyncio.FIRST_COMPLETED)
                finally:
                    session_done.set()
                    for t in (t_audio, t_events):
                        if not t.done():
                            t.cancel()
                    await asyncio.gather(t_audio, t_events, return_exceptions=True)

                if client_stop.is_set() and not reconnect_requested:
                    try:
                        complete = getattr(session, "complete", None)
                        if callable(complete):
                            res = complete()
                            if asyncio.iscoroutine(res):
                                await res
                    except Exception:
                        pass

            if reconnect_requested and not client_stop.is_set():
                reconnects += 1
                if reconnects > MAX_RECONNECTS:
                    await _safe_send_ws(ws, {
                        "type": "error",
                        "code": "upstream",
                        "message": "Phiên Gemini Live mất kết nối nhiều lần, hãy bật lại mic.",
                    })
                    break
                continue
            break
    finally:
        if not reader_task.done():
            reader_task.cancel()
        await asyncio.gather(reader_task, return_exceptions=True)


# ---------------------------------------------------------------- Mode 2: BidiGenerateContent (`gemini-4-live`)
async def _run_bidi_live_bridge(
    ws: WebSocket,
    api_key: str,
    model: str,
    channel: str,
    source: str,
    session_state: Dict[str, Any],
    started: float,
) -> None:
    from google.genai import types

    thinking_level = _thinking_level_for_surface(model, surface="bidi")  # UPPERCASE on BidiGenerateContent
    non_blocking = thinking_level != "MINIMAL"
    config = types.LiveConnectConfig(
        response_modalities=[types.Modality.AUDIO],
        input_audio_transcription=types.AudioTranscriptionConfig(),
        output_audio_transcription=types.AudioTranscriptionConfig(),
        speech_config=types.SpeechConfig(
            voice_config=types.VoiceConfig(
                prebuilt_voice_config=types.PrebuiltVoiceConfig(voice_name=_voice_name())
            )
        ),
        thinking_config=types.ThinkingConfig(thinking_level=thinking_level),
        system_instruction=types.Content(
            parts=[types.Part(text=build_system_instruction(tts_enabled=bool(session_state["tts"])))]
        ),
        tools=build_bidi_tools(non_blocking=non_blocking),
    )

    max_session_s = _int_env("VOICE_LIVE_MAX_SESSION_S", "STT_MAX_SESSION_S", 600)
    seen_nonzero_audio = False

    async with _open_bidi_session(api_key, model, config) as session:
        ready_evt = {
            "type": "VOICE_STATUS",
            "status": "listening",
            "mode": "bidi_live",
            "model": model,
            "tts": bool(session_state["tts"]),
            "message": f"Đang nghe ({model})…",
            "source": source,
            "channel": channel,
        }
        await _safe_send_ws(ws, {"type": "ready", "mode": "bidi_live", "model": model})
        await _safe_send_ws(ws, ready_evt)
        await broadcast_to_boards(channel, ready_evt)

        async def pump_up() -> None:
            while True:
                msg = await ws.receive()
                if msg.get("type") == "websocket.disconnect":
                    return
                data = msg.get("bytes")
                if data:
                    if not _budget.add(len(data) / BYTES_PER_SECOND):
                        await _safe_send_ws(ws, {"type": "error", "code": "quota", "message": "Hết hạn mức giọng nói hôm nay."})
                        return
                    if time.monotonic() - started > max_session_s:
                        await _safe_send_ws(ws, {"type": "error", "code": "too_long", "message": "Phiên nghe quá dài, bật mic lại."})
                        return
                    await session.send_realtime_input(
                        audio=types.Blob(data=data, mime_type="audio/pcm;rate=16000")
                    )
                    continue
                text = msg.get("text")
                if text:
                    try:
                        ctrl = json.loads(text)
                    except ValueError:
                        continue
                    ctype = ctrl.get("type")
                    if ctype == "ping":
                        await _safe_send_ws(ws, {"type": "pong"})
                    elif ctype == "config":
                        if isinstance(ctrl.get("tts"), bool):
                            session_state["tts"] = ctrl["tts"]
                        if isinstance(ctrl.get("open_template_id"), str):
                            session_state["open_template_id"] = ctrl["open_template_id"].strip() or None
                    elif ctype == "stop":
                        return

        async def pump_down() -> None:
            nonlocal seen_nonzero_audio
            async for resp in session.receive():
                sc = _field(resp, "server_content")
                if sc is not None:
                    inp_t = _field(sc, "input_transcription")
                    if inp_t and _field(inp_t, "text"):
                        txt = str(_field(inp_t, "text"))
                        session_state["last_user_transcript"] = txt.strip()
                        await _emit_transcript(channel, source, "user", txt, True, None, ws)
                    out_t = _field(sc, "output_transcription")
                    if out_t and _field(out_t, "text") and session_state["tts"]:
                        await _emit_transcript(channel, source, "model", str(_field(out_t, "text")), True, None, ws)
                    if _field(sc, "interrupted"):
                        seen_nonzero_audio = False
                        if session_state["tts"]:
                            await _safe_send_ws(ws, {"type": "VOICE_AUDIO_STOP"})
                    if _field(sc, "turn_complete"):
                        seen_nonzero_audio = False
                    model_turn = _field(sc, "model_turn")
                    if session_state["tts"] and model_turn is not None:
                        for part in (_field(model_turn, "parts") or []):
                            inline = _field(part, "inline_data")
                            raw = _field(inline, "data") if inline is not None else None
                            if isinstance(raw, (bytes, bytearray)):
                                b_raw = bytes(raw)
                                if not seen_nonzero_audio and is_leading_zero_pcm(b_raw):
                                    continue
                                seen_nonzero_audio = True
                                await _safe_send_ws(ws, {
                                    "type": "VOICE_AUDIO",
                                    "data": base64.b64encode(b_raw).decode("ascii"),
                                    "sampleRate": 24000,
                                })

                tc = _field(resp, "tool_call")
                if tc is not None:
                    fcalls = _field(tc, "function_calls") or []
                    responses = []
                    for fc in fcalls:
                        cid = str(_field(fc, "id") or "")
                        fname = str(_field(fc, "name") or "")
                        fargs = _field(fc, "args") or {}
                        result, _is_err = await execute_voice_tool(
                            channel=channel,
                            source=source,
                            name=fname,
                            raw_args=fargs,
                            session_state=session_state,
                            client_ws=ws,
                        )
                        responses.append(
                            types.FunctionResponse(id=cid, name=fname, response=result)
                        )
                    if responses:
                        await session.send_tool_response(function_responses=responses)

        t_up = asyncio.create_task(pump_up())
        t_down = asyncio.create_task(pump_down())
        try:
            await asyncio.wait({t_up, t_down}, return_when=asyncio.FIRST_COMPLETED)
        finally:
            for t in (t_up, t_down):
                if not t.done():
                    t.cancel()
            await asyncio.gather(t_up, t_down, return_exceptions=True)


# ---------------------------------------------------------------- Mode 3: BidiGenerateContent STT (`gemini-transcribe-live-1`)
async def _run_bidi_transcribe_bridge(
    ws: WebSocket,
    api_key: str,
    model: str,
    channel: str,
    source: str,
    session_state: Dict[str, Any],
    started: float,
) -> None:
    from google.genai import types

    vocab = build_custom_vocabulary(limit=1000)
    # Never pass `word_timestamp` or `diarization` on `gemini-transcribe-live-1` (400 INVALID_ARGUMENT)
    config = types.LiveConnectConfig(
        response_modalities=["TEXT"],
        input_audio_transcription=types.AudioTranscriptionConfig(
            mode="SMART",
            custom_vocabulary=vocab,
        ),
    )

    max_session_s = _int_env("VOICE_LIVE_MAX_SESSION_S", "STT_MAX_SESSION_S", 600)
    document_buffer = ""

    async with _open_bidi_session(api_key, model, config) as session:
        ready_evt = {
            "type": "VOICE_STATUS",
            "status": "listening",
            "mode": "bidi_transcribe",
            "model": model,
            "tts": False,
            "message": "Đang nghe (chế độ phiên âm STEM)…",
            "source": source,
            "channel": channel,
        }
        await _safe_send_ws(ws, {"type": "ready", "mode": "bidi_transcribe", "model": model})
        await _safe_send_ws(ws, ready_evt)
        await broadcast_to_boards(channel, ready_evt)

        async def pump_up() -> None:
            while True:
                msg = await ws.receive()
                if msg.get("type") == "websocket.disconnect":
                    return
                data = msg.get("bytes")
                if data:
                    if not _budget.add(len(data) / BYTES_PER_SECOND):
                        await _safe_send_ws(ws, {"type": "error", "code": "quota", "message": "Hết hạn mức giọng nói hôm nay."})
                        return
                    if time.monotonic() - started > max_session_s:
                        await _safe_send_ws(ws, {"type": "error", "code": "too_long", "message": "Phiên nghe quá dài, bật mic lại."})
                        return
                    await session.send_realtime_input(
                        audio=types.Blob(data=data, mime_type="audio/pcm;rate=16000")
                    )
                    continue
                text = msg.get("text")
                if text:
                    try:
                        ctrl = json.loads(text)
                    except ValueError:
                        continue
                    ctype = ctrl.get("type")
                    if ctype == "ping":
                        await _safe_send_ws(ws, {"type": "pong"})
                    elif ctype == "stop":
                        try:
                            await session.send_realtime_input(audio_stream_end=True)
                        except Exception:
                            pass
                        return

        async def pump_down() -> None:
            nonlocal document_buffer
            async for resp in session.receive():
                sc = _field(resp, "server_content")
                if sc is None:
                    continue
                interim = _field(sc, "interim_input_transcription")
                if interim and _field(interim, "text"):
                    await _emit_transcript(channel, source, "user", str(_field(interim, "text")), False, None, ws)
                final_t = _field(sc, "input_transcription")
                if final_t is not None:
                    # SMART mode replaces the cumulative buffer (do NOT append!)
                    document_buffer = str(_field(final_t, "text") or "").strip()
                    if document_buffer:
                        session_state["last_user_transcript"] = document_buffer
                        await _emit_transcript(channel, source, "user", document_buffer, True, None, ws)
                        await broadcast_to_boards(channel, {
                            "type": "VOICE_UTTERANCE",
                            "text": document_buffer,
                            "isFinal": True,
                            "source": source,
                            "channel": channel,
                        })

        t_up = asyncio.create_task(pump_up())
        t_down = asyncio.create_task(pump_down())
        try:
            await asyncio.wait({t_up, t_down}, return_when=asyncio.FIRST_COMPLETED)
            if t_up.done() and not t_down.done():
                await asyncio.wait({t_down}, timeout=2.5)
        finally:
            for t in (t_up, t_down):
                if not t.done():
                    t.cancel()
            await asyncio.gather(t_up, t_down, return_exceptions=True)


# ---------------------------------------------------------------- HTTP Status Endpoint
@router.get("/api/v1/voice-live/status")
def voice_live_status() -> Dict[str, Any]:
    model = _live_model()
    available = _enabled()
    return {
        "available": available,
        "mode": _mode_for_model(model) if available else None,
        "model": model,
        "fallback": "browser_web_speech",
    }


# ---------------------------------------------------------------- WebSocket Endpoint
@router.websocket("/ws/voice-live")
async def voice_live_endpoint(
    ws: WebSocket,
    channel: str = "default",
    source: str = "whiteboard",
    tts: int = 0,
) -> None:
    if not _origin_ok(ws.headers.get("origin")):
        await ws.close(code=4403)
        return

    await ws.accept()
    chan = _norm_channel(channel)
    src = (source or "whiteboard").strip()[:32] or "whiteboard"

    if not _enabled():
        await _safe_send_ws(ws, {
            "type": "error",
            "code": "not_configured",
            "message": "Máy chủ chưa cấu hình GEMINI_API_KEY cho Gemini Live. Chuyển sang nhận giọng nói trình duyệt.",
        })
        await ws.close(code=4503)
        return

    refuse = _budget.try_open()
    if refuse:
        await _safe_send_ws(ws, {
            "type": "error",
            "code": refuse,
            "message": "Hết hạn mức giọng nói hôm nay." if refuse == "quota" else "Máy chủ đang bận phiên giọng nói khác.",
        })
        await ws.close(code=4429)
        return

    model = _live_model()
    mode = _mode_for_model(model)
    started = time.monotonic()
    session_state: Dict[str, Any] = {
        "tts": bool(tts),
        "open_template_id": None,
        "last_user_transcript": "",
    }

    try:
        key = _api_key()
        if mode == "live_interactions":
            await _run_live_interactions_bridge(ws, key, model, chan, src, session_state, started)
        elif mode == "bidi_live":
            await _run_bidi_live_bridge(ws, key, model, chan, src, session_state, started)
        else:
            await _run_bidi_transcribe_bridge(ws, key, model, chan, src, session_state, started)
    except WebSocketDisconnect:
        pass
    except Exception as exc:
        err_msg = str(exc) or "Không nối được Gemini Live."
        # Never risk leaking API keys in error messages
        err_msg = re.sub(r"AIza[0-9A-Za-z_\-]{10,}", "[REDACTED]", err_msg)
        await _safe_send_ws(ws, {
            "type": "error",
            "code": "upstream",
            "message": f"Gemini Live tạm gián đoạn: {err_msg[:180]}",
        })
    finally:
        _budget.close()
        end_evt = {
            "type": "VOICE_STATUS",
            "status": "stopped",
            "message": "",
            "source": src,
            "channel": chan,
        }
        await broadcast_to_boards(chan, end_evt)
        try:
            await ws.close()
        except Exception:
            pass

