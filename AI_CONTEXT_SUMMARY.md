# JAVIS — AI Context & Architecture Handoff Summary

> **Dành cho AI Agent khác đọc để hiểu ngay toàn bộ dự án Javis, kiến trúc 3 lớp, quy tắc bắt buộc và trạng thái hiện tại.**

## 1. Tổng quan & Quy tắc bắt buộc
- **Dự án:** **Javis** — hệ thống bảng dạy học STEM thông minh 2 màn hình:
  1. **Bảng trắng (`D:\Javis\whiteboard\index.html`):** mô phỏng bảng phấn/bảng bút hồng ngoại thật (nét vẽ không tự biến mất khi khoanh).
  2. **Bảng thông minh (`D:\Javis\javis-monorepo\apps\teacher-board`):** Next.js 14 (cổng `3001`), hiển thị 225 mô phỏng STEM 2D/3D tương tác, hình học động, đồ thị, hóa học và vật lý 2D 60fps.
  3. **AI Engine (`D:\Javis\javis-monorepo\services\ai-engine`):** FastAPI + WebSocket (cổng `8000`).
- **Git & Bảo mật (BẮT BUỘC):**
  - Repo riêng của chủ dự án: **`https://github.com/mquan-cvp/Javis`** (Public, nhánh `main`, thư mục gốc `D:\Javis`).
  - **Mỗi lần chỉnh code xong cần commit và `git push origin main` lên `mquan-cvp/Javis`.**
  - **TUYỆT ĐỐI KHÔNG** đụng vào `D:\EdTech` hay push lên repo của `dinhmanhcvp`.
  - **TUYỆT ĐỐI KHÔNG** commit `.env` hay lộ `GEMINI_API_KEY` ra frontend/git (đã chặn bởi `D:\Javis\.gitignore`).
- **Tài liệu chuẩn bên trong repo:** `.ai/ARCHITECTURE.md`, `.ai/INTERFACES.md`, `.ai/HANDOFF.md`.

---

## 2. Kiến trúc 3 lớp & Luồng dữ liệu

### Lớp A — AI Engine (`D:\Javis\javis-monorepo\services\ai-engine`)
- **`routers/whiteboard_sync_ws.py` (`WS /ws/whiteboard-sync?role=writer|board&channel=default`):**
  - Chuyển tiếp 60fps nét viết (`stroke_start/move/end`), 4 chế độ xóa (`erase`, `erase_region`, `clear_board`), thực thể vật lý 2D (`ENTITY_SYNC`, `PHYSICS_INTERACTION_STREAM`, `BOARD_ACTION`, `STATE_SNAPSHOT`), trạng thái mô hình đang mở (`BOARD_STATE` → `get_board_open_template(channel)`), và sự kiện giọng nói (`VOICE_COMMAND`, `VOICE_UTTERANCE`).
  - Xuất helper `broadcast_to_boards(channel, payload)` và `broadcast_to_writers(channel, payload)`.
  - Trên `stroke_end`: chạy M2 phát hiện vòng khoanh (`javis_pipeline/m2_gesture.py`) hỗ trợ cả **1 nét kín**, **1 nét hở** (`max_closure_ratio=0.36`, góc ≥ `205°`), và **ghép 2 nét cung rời** (`detect_multistroke_circle_gesture`). Gửi `gesture_detected` (kèm `remove_stroke_ids`) sang Bảng thông minh và `gesture_ack` về Bảng trắng.
- **`routers/voice_live_ws.py` (`GET /api/v1/voice-live/status`, `WS /ws/voice-live?channel=default&source=whiteboard&tts=0`):**
  - Dùng SDK `google-genai >= 3.7.0` (giữ nguyên `google-generativeai` cho router cũ), pin `api_version="v1beta"`, `store=False`.
  - Hỗ trợ 3 chế độ qua `GEMINI_LIVE_MODEL`: mặc định `gemini-live-1` (Live Interactions `v1beta`, `thinking_level` chữ thường `"minimal"`/`"low"`, `speech_config: [{"voice":"Fola","language":"vi-VN"}]`, tự tách & nối lại khi nhận `interaction.requires_reconnection`, lọc chunk PCM đầu `<= 4` byte toàn 0), tùy chọn `gemini-4-live` (`BidiGenerateContent`, `thinking_level` VIẾT HOA, `behavior="NON_BLOCKING"`), và `gemini-transcribe-live-1` (`mode="SMART"`, `custom_vocabulary` ≤ 1.000 từ từ `data/preset_catalog.json`).
  - **Chế độ thực thi im lặng (Action-Only, `tts=0`):** không phát loa, không gửi `VOICE_TRANSCRIPT` của AI (`speaker == "model"`), chỉ gọi 5 công cụ chuẩn hóa:
    1. `open_simulation(template_id, params?, spoken_summary?)` (chỉ nhận `template_id` hợp lệ trong 225 preset của `data/preset_catalog.json`).
    2. `update_simulation_params(params?, deltas?, targets?, amounts?, animate=true, duration_ms=1100, template_id?)` — hỗ trợ cả số tuyệt đối lẫn lệnh tương đối mượt (`closer`, `farther`, `center`, `increase`, `decrease`, `min`, `max`, `flip`, `reset`).
    3. `visualize_expression(text)`
    4. `ask_board(question)`
    5. `board_control(action: "close_sim"|"toggle_3d"|"clear_board"|"undo"|"next_page", mode?)`
- **`javis_pipeline/pipeline.py` & `routers/javis_pipeline_api.py`:**
  - Cache SHA-1 ảnh ROI (`< 2 ms`), nhánh Gemini Vision Cloud tối ưu (`INK_IMAGE_MAX_SIDE=512`, `INK_HEDGE_AFTER_S=1.5`, `INK_GEMINI_CALL_TIMEOUT_S=5`, ưu tiên `gemini-3.5-flash-lite` / `gemini-3-flash-preview`), và `rapidocr-onnxruntime` chỉ bật làm dự phòng khi offline (không có API key).

### Lớp B — Bảng trắng (`D:\Javis\whiteboard\index.html`)
- File HTML độc lập 2 canvas (`#board` + `#overlay`), đồng bộ 60fps với AI Engine qua `/ws/whiteboard-sync?role=writer&channel=<chan>` (hỗ trợ `?server=`, `?host=`, `?channel=`).
- **Công cụ:** Bút, Tẩy nhỏ, Tẩy to, Xóa vùng, Xóa hết (`Esc` hoặc giữ 4 ngón 1,5s), gạch zíc-zắc xóa nhanh, và nút **Giọng nói (`Alt+M`)**.
- **Giọng nói:** thu PCM s16le 16 kHz mono gói **40 ms** (640 mẫu) qua `AudioWorklet` (dự phòng `ScriptProcessorNode` cho `file://`) gửi lên `/ws/voice-live`; tự rơi về Web Speech API (`vi-VN`, gửi sớm `interim` sau 180 ms) qua `/ws/whiteboard-sync` khi cần. Giao diện **im lặng Action-Only** (không hiện toast phản hồi AI, chỉ đổi màu nút mic và báo lỗi khi thiếu quyền micro).
- **Nhận diện vật lý 2D theo ngữ cảnh:** `COIL`, `IRON_CORE` (hình chữ nhật 1–4 nét chỉ nhận diện/kéo khi trên bảng có `COIL`, tự quét ngược `reclassifyContextualIronCores` nếu vẽ lõi sắt trước rồi vẽ cuộn dây sau), `BATTERY`, `BULB`, `SWITCH`, `RESISTOR`, `WIRE`; hỗ trợ kéo lõi sắt 60fps (chạm trực tiếp hoặc `Shift+Kéo` / 3 ngón tạo lõi ảo) và chống kẹt `pointerId=1` trên chuột.

### Lớp C — Bảng thông minh (`D:\Javis\javis-monorepo\apps\teacher-board`)
- **`src/components/canvas/SmartboardCanvas.tsx`:**
  - Nối `/ws/whiteboard-sync?role=board&channel=<chan>` (mặc định `default`), gửi ngược `BOARD_STATE` khi đổi mô hình đang mở.
  - **Khoanh tròn → Trực quan:**
    1. Nếu là hình học phẳng (`!looksLikeHandwriting`) → gọi `src/utils/beautifyGeometry.ts` nắn đường tròn, bán kính/chữ L, đa giác, elip **sắc nét tại chỗ (< 20 ms)**, **KHÔNG tự bịa tên điểm `A, B, O`**, giữ nguyên chữ viết tay của giáo viên.
    2. Nếu là công thức/mô hình rõ nét cục bộ (`confidence >= 0.8`) → trực quan ngay `< 30 ms`.
    3. Còn lại → gọi `/api/v1/javis/pipeline/evaluate` (tự mở mô hình hoặc chuyển `extracted_label` sang `visualizeText`).
  - **Giọng nói Action-Only (không hiện banner phản hồi AI):**
    - `VOICE_COMMAND` & `VOICE_UTTERANCE` (có chống lặp thông minh `fromInterim` để không chặn lệnh lặp có chủ đích).
    - **Chịu lỗi phát âm tiếng Việt:** `src/utils/voice/speechGeneric.ts` (`normalizeVoicePhonetics`) + `src/utils/presets/lyScene1.ts` (vd: *"ascimet" / "acsinmet" / "ác-si-mét"* → `PHYS_FLUID_PRESSURE`).
    - **Chuyển động trượt mượt 60fps:** `src/utils/voice/voiceParamBus.ts` (`animate`), `src/utils/voice/useVoiceParams.ts` (`resolveMotionTarget`, cubic ease-in-out), `src/utils/voice/voiceMotion.ts` (`parseRelativeVoiceMotion`), `src/engines/families/SceneLab.tsx` (vd: *"cuộn sắt tiến gần hơn đến với cuộn dây"* trượt mượt `x` về `0` ở 60fps; chạm tay/chuột là nhường quyền ngay; nghe `javis:view3d` cho 2D/3D).
    - **Dựng hình học nối tiếp nhiều câu nói:** `tryVoiceGeometry` + `src/utils/geometryProblem.ts` (hỗ trợ `"hình tròn tâm O"` và tự ghép câu nối tiếp như *"Cho tam giác ABC, kẻ đường cao AH"* → *"D là trung điểm của AB"* vào đúng hình đang có).
- **`src/components/canvas/LivePhysicsOverlay.tsx`:** lớp phủ 2D nền trong suốt (light-mode) tự thay thế các nét vẽ đã nhận diện (`_consumedStrokeIds`) mà vẫn giữ nguyên chữ viết tay chỗ khác.

---

## 3. Khởi động, Cấu hình & Kiểm thử

- **Biến môi trường cục bộ (`D:\Javis\javis-monorepo\services\ai-engine\.env`, đã gitignore):**
  `GEMINI_API_KEY`, `GEMINI_API_KEYS`, `GEMINI_LIVE_MODEL=gemini-live-1`, `INK_IMAGE_MAX_SIDE=512`, `INK_HEDGE_AFTER_S=1.5`, `INK_GEMINI_CALL_TIMEOUT_S=5`, `GEMINI_VISION_MODELS=gemini-3.5-flash-lite,gemini-3-flash-preview,gemini-3.6-flash,gemini-3.1-flash-lite`.
- **Chạy local (Windows PowerShell):**
  - AI Engine: `Set-Location D:\Javis\javis-monorepo\services\ai-engine; python -m uvicorn main:app --host 0.0.0.0 --port 8000 --loop asyncio`
  - Bảng thông minh: `Set-Location D:\Javis\javis-monorepo\apps\teacher-board; npm run dev` → `http://localhost:3001/?channel=default`
  - Bảng trắng: mở `file:///D:/Javis/whiteboard/index.html?channel=default`
- **Kiểm thử tự động (tất cả đang xanh):**
  - Backend: `python -m pytest tests/test_voice_live_ws.py tests/test_stt_ws.py tests/test_javis_pipeline_m1_m7.py` (**33/33 passed**)
  - Frontend: `npx vitest run --pool=threads --maxWorkers=1 --testTimeout=20000 src/__tests__/voiceWhiteboardSync.test.tsx src/__tests__/voiceColloquial.test.ts src/__tests__/voiceCanvasLever.test.tsx src/__tests__/presetRegistry.test.tsx` + `npx tsc --noEmit` (**0 lỗi**)

