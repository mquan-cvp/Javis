# HANDOFF — Dự án Javis (Dual-Screen AI Smartboard)

> **Cập nhật:** 2026-12-30  
> **Workspace duy nhất:** `D:\Javis`  
> **GitHub Repo (chính chủ):** `https://github.com/mquan-cvp/Javis` (`origin main`)  
> **Commit mới nhất:** `dde35ee` (`feat(voice): pass 400/400 (20x20) Gemini-generated voice test suite across presets, motion, 2D/3D geometry, and backend tools`)

---

## 1. Quy tắc cứng & Ràng buộc an toàn (BẮT BUỘC cho mọi AI tiếp nhận)
1. **Cô lập repo tuyệt đối:** Chỉ làm việc trong `D:\Javis` và chỉ push lên `https://github.com/mquan-cvp/Javis` (`origin main`). **CẤM** chạm tới `D:\EdTech` hoặc push lên repo của `dinhmanhcvp`.
2. **Bảo mật khóa API:** **KHÔNG** đọc, in, dán, hay commit file `.env` hoặc làm lộ `GEMINI_API_KEY`.
3. **Chế độ giọng nói im lặng (`Action-Only`, `tts=0`):** Tuyệt đối **KHÔNG** thêm banner/toast trả lời AI hay phát loa làm ồn lớp học trên cả 2 bảng (`whiteboard/index.html` và `SmartboardCanvas.tsx`). Nghe lệnh xong chỉ thực thi trực tiếp.
4. **Không tự bịa nhãn đỉnh hình học:** Khi nắn hình hoặc dựng hình học 2D/3D, chỉ hiển thị đúng các điểm/nhãn do giáo viên hoặc đề bài nêu.
5. **Quy ước bảng trắng thật:** Nét vẽ trên `D:\Javis\whiteboard\index.html` **không bao giờ tự dịch chuyển** khi người dùng tác động/kéo. Bật `Bút` = chỉ viết; tắt `Bút` = chế độ tương tác (`interact`) để kéo lõi sắt (`IRON_CORE`) hoặc bấm công tắc (`SWITCH`) gửi sang Javis Board.
6. **Quy ước Git:** Sau mỗi lần chỉnh code và test xanh, commit rõ ràng và `git push origin main` lên `mquan-cvp/Javis`. Kiểm tra `git status` không dính `.env` hay file rác.

---

## 2. Kiến trúc tổng thể (3 lớp)

```text
[Bảng trắng: D:\Javis\whiteboard\index.html]
   │  • Mô phỏng bảng thật (Bút bật/tắt, Tẩy nhỏ/to, Xóa vùng, Xóa hết, Micro)
   │  • WS /ws/whiteboard-sync?role=writer&channel=<ch>  (tọa độ chuẩn hóa 0..1)
   │  • WS /ws/voice-live?channel=<ch>&source=whiteboard&tts=0  (PCM s16le 16kHz mono)
   ▼
[AI Engine: D:\Javis\javis-monorepo\services\ai-engine]  (FastAPI, port 8000)
   │  • routers/whiteboard_sync_ws.py : Đồng bộ nét 60fps, M2/M3 lasso, ENTITY_SYNC, PHYSICS_INTERACTION_STREAM
   │  • routers/voice_live_ws.py      : Gemini Live Interactions (v1beta, store=False) + 5 tools Function Calling
   │  • javis_pipeline/               : M2 (One Euro + RDP + Lasso), M3 (Ray-casting ROI), M4–M6 (Classify/SymPy/FSM)
   │  • data/preset_catalog.json      : Danh mục 225+ mô hình STEM có sẵn
   ▼
[Bảng thông minh: D:\Javis\javis-monorepo\apps\teacher-board]  (Next.js 14, port 3001)
      • WS /ws/whiteboard-sync?role=board&channel=<ch>
      • SmartboardCanvas.tsx          : Điều phối nhận nét, khoanh tròn, giọng nói, dựng hình 2D/3D, hologram 60fps
      • utils/geometryProblem.ts      : Bộ máy phân tích & giải hình học giải tích 2D/3D bằng tiếng Việt
      • utils/geoPhrasing.ts          : Mở rộng & chuẩn hóa cách diễn đạt hình học tiếng Việt
      • utils/geoCircleLore.ts        : Xử lý đường tròn, dây cung, tiếp tuyến
      • utils/voice/                  : speechGeneric.ts, voiceMotion.ts, voiceParamBus.ts, useVoiceParams.ts
      • components/canvas/InlineShape.tsx : Vẽ SVG hình học 2D/3D, nét khuất đứt nét, nhãn đỉnh & số đo cạnh
```

---

## 3. Các file trọng tâm & Trách nhiệm

| Lớp | Đường dẫn | Vai trò chính |
| :--- | :--- | :--- |
| **Bảng trắng** | `D:\Javis\whiteboard\index.html` | Giao diện bảng trắng độc lập (chạy trực tiếp bằng `file://`). Nét vẽ đứng yên 100%; nút `Bút` bật/tắt chế độ viết vs kéo tương tác (`interact`) gửi `PHYSICS_INTERACTION_STREAM` sang Javis; thu âm `AudioWorklet`/fallback `ScriptProcessorNode` → PCM 16kHz; fallback Web Speech API (`VOICE_UTTERANCE`). |
| **Backend Sync** | `javis-monorepo/services/ai-engine/routers/whiteboard_sync_ws.py` | Hub WebSocket `/ws/whiteboard-sync`. Export `broadcast_to_boards(channel, payload)` và `broadcast_to_writers(channel, payload)`. Chạy M2/M3 khi `stroke_end`. |
| **Backend Voice** | `javis-monorepo/services/ai-engine/routers/voice_live_ws.py` | `GET /api/v1/voice-live/status` & `WS /ws/voice-live`. Model mặc định `gemini-live-1` (Live Interactions `v1beta`, `store=False`, `thinking_level` chữ thường, `speech_config` mảng `[{'voice':'Fola','language':'vi-VN'}]`). Hỗ trợ `gemini-4-live` (Bidi) & `gemini-transcribe-live-1`. Lọc bỏ `bool`/NaN/Inf trong `_clean_params`. Hỗ trợ `ALLOWED_RELATIVE_OPS` gồm cả `oscillate` và `stop`. |
| **Pipeline M2–M6** | `javis-monorepo/services/ai-engine/javis_pipeline/` | `m2_gesture.py` (One Euro Filter, RDP, Circle/Semi-closed/2-stroke Lasso), `m3_extract.py` (Ray-casting tách ROI, loại nét khoanh), `m4_classify.py`, `m5_matching.py` (SymPy), `m6_decision.py` (FSM hủy khi xóa). |
| **Teacher Board** | `javis-monorepo/apps/teacher-board/src/components/canvas/SmartboardCanvas.tsx` | Nhận `VOICE_COMMAND`, `VOICE_UTTERANCE`, `gesture_detected`, `ENTITY_SYNC`, `PHYSICS_INTERACTION_STREAM`. Chứa `tryVoiceGeometry` (ghép nối tiếp `tryMergeIntoLatest` & thay thế hình cũ `replaceIds`, không chồng nhãn), guard bỏ qua nét thẳng đơn lẻ trong vòng khoanh khi vẽ cục sắt, và chặn fallback mở đồ thị `y = 2x + 1` khi nói câu hình học. |
| **Hình học 2D/3D** | `javis-monorepo/apps/teacher-board/src/utils/geometryProblem.ts` | `normalizeVoiceStt` (số chữ tiếng Việt `"ba xăng ti mét"`→`3 cm`, `"O phẩy"`→`O'`, `"chấm"`→`.`, `"hình chóp s a b c d"`→`S.ABCD`, `"của a c và b d"`→`AC và BD`, từ đồng âm STT), `buildBase`, `addExtras`, tự ghim `scene.measures` (`unit: 'cm'|'dm'|'mm'|'m'`). |
| **Diễn đạt & Đường tròn** | `utils/geoPhrasing.ts`, `utils/geoCircleLore.ts` | Chuẩn hóa `"gọi giao của BD và AC là E"`, `"đường cao từ A vuông góc với BC tại H"`, nhiều điểm thuộc đường tròn, tiếp tuyến `tới`/`đến`/`với`/`của`. |
| **Renderer Hình học** | `components/canvas/InlineShape.tsx` | Vẽ hình 2D/3D, nét liền/nét đứt cho cạnh khuất, góc vuông/vạch bằng nhau, và hiển thị nhãn độ dài ghim (`3 cm`, `5 cm`, `2,5 cm`). |
| **Giọng nói & 60fps** | `utils/voice/{speechGeneric,voiceMotion,voiceParamBus,useVoiceParams}.ts` | `normalizeVoicePhonetics` (`ascimet`→`archimedes`, `định luật ôm`→`ohm`, `niutơn`→`newton`, `húc`→`hooke`...), `parseRelativeVoiceMotion` (chặn nhầm `"sau"` trong `"độ sâu"` thành số 6), `useVoiceParams` (cubic ease-in-out + dao động điều hòa `oscillate` & `stop` 60fps). |

---

## 4. Hợp đồng giao thức WebSocket chính

1. **`WS /ws/whiteboard-sync?role=writer|board&channel=default`**
   - Nét & tẩy: `stroke_start`, `stroke_move`, `stroke_end`, `erase`, `erase_region`, `clear_board`
   - Thực thể & Vật lý: `ENTITY_SYNC` (`UPSERT`/`DELETE`), `PHYSICS_INTERACTION_STREAM` (`entityId`, `position`, `velocity`, `insertionRatio`, `magneticFluxChange`, `isActive`, `isVirtual`), `BOARD_ACTION` (`CLEAR_ALL`, `ERASE_ENTITIES`, `TOGGLE_SWITCH`)
   - Cử chỉ: `gesture_detected` → Bảng thông minh; `gesture_ack` → Bảng trắng (Bảng trắng vẫn giữ nguyên nét khoanh)
   - Giọng nói: `VOICE_COMMAND` (`OPEN_SIM`, `UPDATE_PARAMS`, `VISUALIZE_TEXT`, `ASK_BOARD`, `BOARD_CONTROL`), `VOICE_UTTERANCE` (fallback Web Speech API)
2. **`WS /ws/voice-live?channel=default&source=whiteboard&tts=0`**
   - Audio nhị phân PCM s16le 16kHz mono + JSON `{type: "stop" | "ping" | "config"}`
   - 5 Tool chuẩn của Gemini Live: `open_simulation`, `update_simulation_params`, `visualize_expression`, `ask_board`, `board_control`

---

## 5. Các tính năng & Bản vá đã hoàn tất gần đây (mới nhất ở trên)

- **`dde35ee`** — Vượt qua bộ test giọng nói mở rộng **400/400 (20×20)** sinh bởi Gemini trên presets, chuyển động, hình học 2D/3D và backend tools.
- **`1bdcd52`** — Bộ test **200/200 (10×20)** hình học không gian **3D khó, dài** + kiểm định độ dễ nhìn cho học sinh (nét đứt cạnh khuất, khung chiếu `110–980 × 100–760 px`, tách đỉnh ≥ 10 px, tách nhãn ≥ 6 px): [voice3DGeometryDeep.test.ts](file:///D:/Javis/javis-monorepo/apps/teacher-board/src/__tests__/voice3DGeometryDeep.test.ts). Hỗ trợ `"tâm đáy O"`, `"A phẩy B phẩy C phẩy D phẩy"`, `"chấm"`, `"hình chóp s a b c d"`, `"của a c và b d"`, `"lăng chu"`→`"lăng trụ"`.
- **`3910d7c`** — Hỗ trợ **vẽ hình theo độ dài cạnh bằng giọng nói** (cả số & chữ tiếng Việt, đơn vị `cm/dm/mm/m`), tự ghim nhãn số đo lên cạnh, và cập nhật độ dài nối tiếp nhiều câu.
- **`7f4003b`** — **Bảng trắng thật**: nét vẽ không bao giờ di chuyển; bấm lại nút `Bút` để tắt bút sang chế độ tương tác, chạm kéo cục sắt chỉ di chuyển bên Javis Board.
- **`3edbd2f`** — Bỏ qua nét thẳng đơn lẻ bên trong vòng khoanh để không nhận nhầm khi vẽ khung hình chữ nhật / cục sắt cạnh cuộn dây.
- **`bfbc73c`** — Thêm chuyển động 60fps **`oscillate`** (*"cục sắt đẩy vô đẩy ra"*), **`stop`** (*"dừng lại"*), **`closer`/`farther`** (*"tiến gần"*, *"lùi ra xa"*, *"đẩy cục sắt vô"*).
- **`ebc4143`** — Hỗ trợ `"gọi giao (điểm) của BD và AC là E"` trước khi tách mệnh đề theo chữ `"và"`.
- **`44d5aa7`** — Chặn fallback tự bật đồ thị `y = 2x + 1` không liên quan khi đang vẽ hình học bằng giọng nói.
- **`754ce33`** — Chuẩn hóa `"O phẩy"` → `O'` và giữ nguyên tên tâm đường tròn nội/ngoại tiếp (`O`, `O'`).
- **`68c8c82`** — Thay thế hình học cũ (`replaceIds`) để không chồng 2 hình/trùng nhãn `D`, hỗ trợ `"nối C và D"` / `"nối C với D"`.
- **`db7c437`** — Multi-agent QA/Fixer đạt **58/58** test hình học phẳng giọng nói ([voiceGeometryDeep.test.ts](file:///D:/Javis/javis-monorepo/apps/teacher-board/src/__tests__/voiceGeometryDeep.test.ts)) + **0 lỗi TypeScript**.

---

## 6. Trạng thái Working Tree hiện tại (chưa commit)
Có 3 file chưa track liên quan tới đợt QA/Dev 140-case:
- `.ai/voice_all_handoff.md` (file handoff tạm giữa Agent QA và Agent Dev — có thể xóa sau khi Agent QA xác nhận chốt)
- `javis-monorepo/apps/teacher-board/src/__tests__/voiceFullSuite.test.ts` (87 test FE)
- `javis-monorepo/services/ai-engine/tests/test_voice_full_suite.py` (53 test BE)

*(Lưu ý: 3 bản sửa cho `G2-12` `định luật ôm`, `G3-20` `độ sâu`, `G7-05` `bool` trong `_clean_params` đã được đưa vào commit `dde35ee`.)*

---

## 7. Cách chạy hệ thống & Kiểm thử (Windows PowerShell 5.1)

### Khởi động 2 máy chủ + Bảng trắng
```powershell
# Terminal 1 — AI Engine (port 8000)
Set-Location D:\Javis\javis-monorepo\services\ai-engine; python -m uvicorn main:app --host 0.0.0.0 --port 8000 --loop asyncio

# Terminal 2 — Teacher Board (port 3001)
Set-Location D:\Javis\javis-monorepo\apps\teacher-board; npm run dev
```
- Mở Bảng thông minh: `http://localhost:3001/?channel=default`
- Mở Bảng trắng: `D:\Javis\whiteboard\index.html`

### Biến môi trường cần có ở `services/ai-engine/.env` (KHÔNG đọc/commit)
- `GEMINI_API_KEY` — khóa Gemini API
- `GEMINI_LIVE_MODEL` — mặc định `gemini-live-1` (tùy chọn `gemini-4-live` hoặc `gemini-transcribe-live-1`)

### Lệnh kiểm thử chuẩn
```powershell
# Frontend (Vitest + TypeScript)
Set-Location D:\Javis\javis-monorepo\apps\teacher-board
npx vitest run --pool=threads --maxWorkers=1 --testTimeout=20000 src/__tests__/voiceWhiteboardSync.test.tsx src/__tests__/voiceGeometryDeep.test.ts src/__tests__/voice3DGeometryDeep.test.ts src/__tests__/geometryProblem.test.ts
npx tsc --noEmit

# Backend (Pytest)
Set-Location D:\Javis\javis-monorepo\services\ai-engine
python -m pytest tests/test_voice_live_ws.py tests/test_voice_geometry_live.py tests/test_stt_ws.py tests/test_javis_pipeline_m1_m7.py -q
```

---

## 8. Tài liệu tham khảo liên quan trong repo
- `.ai/ARCHITECTURE.md` — Ranh giới module hệ thống
- `.ai/INTERFACES.md` — Hợp đồng API / WebSocket chi tiết
- `AI_CONTEXT_SUMMARY.md` — Bản tóm tắt ngữ cảnh ngắn gọn trước đó
