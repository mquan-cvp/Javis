import React from 'react';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {act, cleanup, render, screen} from '@testing-library/react';
import {SmartboardCanvas, mapWhiteboardPoint} from '../components/canvas/SmartboardCanvas';
import {voiceParamBus} from '../utils/voice/voiceParamBus';
import {detectPreset} from '../utils/voice/speechGeneric';
import {interpretSpeech} from '../utils/voice/speechModels';
import {parseRelativeVoiceMotion} from '../utils/voice/voiceMotion';
import {parseRichestGeometry} from '../utils/geometryProblem';

class FakeWebSocket {
  static instances: FakeWebSocket[] = [];
  static OPEN = 1;
  url: string;
  readyState = FakeWebSocket.OPEN;
  onopen: ((ev: any) => void) | null = null;
  onmessage: ((ev: {data: string}) => void) | null = null;
  onclose: ((ev: any) => void) | null = null;
  onerror: ((ev: any) => void) | null = null;
  sent: string[] = [];

  constructor(url: string) {
    this.url = url;
    FakeWebSocket.instances.push(this);
  }

  send(data: string) {
    this.sent.push(data);
  }

  close() {
    this.readyState = 3;
  }

  emitJson(payload: Record<string, unknown>) {
    this.onmessage?.({data: JSON.stringify(payload)});
  }
}

const origWS = globalThis.WebSocket;

beforeEach(() => {
  FakeWebSocket.instances = [];
  (globalThis as any).WebSocket = FakeWebSocket;
  window.history.pushState({}, '', '/?channel=lop-10a');
});

afterEach(() => {
  cleanup();
  (globalThis as any).WebSocket = origWS;
  window.history.pushState({}, '', '/');
  vi.useRealTimers();
  voiceParamBus.reset();
});

const sliderVal = (k: string) => Number((screen.getByTestId(`scene-param-${k}`) as HTMLInputElement).value);

function getSyncSocket(): FakeWebSocket {
  const ws = FakeWebSocket.instances.find((w) => w.url.includes('/ws/whiteboard-sync'));
  expect(ws, 'Expected SmartboardCanvas to open /ws/whiteboard-sync').toBeDefined();
  return ws!;
}

describe('Nhận diện phiên âm tiếng Việt lệch cho lực đẩy Archimedes', () => {
  it.each([
    'mở lực đẩy ascimet',
    'cho xem lực đẩy ác-si-mét',
    'lực đẩy acsinmet',
    'ac si met',
    'ác si mét',
    'lực đẩy ác si mét',
  ])('"%s" → PHYS_FLUID_PRESSURE', (phrase) => {
    expect(detectPreset(phrase)).toBe('PHYS_FLUID_PRESSURE');
    expect(interpretSpeech(phrase)?.templateId).toBe('PHYS_FLUID_PRESSURE');
  });

  it('trích xuất đúng khối lượng riêng vật, chất lỏng và độ sâu', () => {
    const r1 = interpretSpeech('Lực đẩy ác-si-mét, khối lượng riêng vật 800, chất lỏng 1000');
    expect(r1?.templateId).toBe('PHYS_FLUID_PRESSURE');
    expect(r1?.params.rhoO).toBe(800);
    expect(r1?.params.rho).toBe(1000);

    const r2 = interpretSpeech('tăng độ sâu lên 5 mét', 'PHYS_FLUID_PRESSURE');
    expect(r2?.templateId).toBe('PHYS_FLUID_PRESSURE');
    expect(r2?.params.h).toBe(5);
  });
});

describe('Bảng thông minh nhận lệnh giọng nói từ Bảng trắng qua /ws/whiteboard-sync', () => {
  it('kết nối đúng kênh ?channel= và xử lý VOICE_COMMAND OPEN_SIM + UPDATE_PARAMS (kèm kẹp thang)', () => {
    render(<SmartboardCanvas />);
    const ws = getSyncSocket();
    expect(ws.url).toContain('role=board');
    expect(ws.url).toContain('channel=lop-10a');

    // 1. OPEN_SIM với tham số ban đầu
    act(() => {
      ws.emitJson({
        type: 'VOICE_COMMAND',
        action: 'OPEN_SIM',
        templateId: 'PHYS_FLUID_PRESSURE',
        title: 'Áp suất chất lỏng và lực đẩy Archimedes',
        params: {rhoO: 800, rho: 1000},
        source: 'whiteboard',
      });
    });

    expect(screen.getByTestId('scene-lab').getAttribute('data-preset')).toBe('PHYS_FLUID_PRESSURE');
    expect(sliderVal('rhoO')).toBe(800);
    expect(sliderVal('rho')).toBe(1000);

    // 2. UPDATE_PARAMS nối tiếp không truyền templateId (dùng mô hình đang mở)
    act(() => {
      ws.emitJson({
        type: 'VOICE_COMMAND',
        action: 'UPDATE_PARAMS',
        params: {h: 5},
        source: 'whiteboard',
      });
    });
    expect(sliderVal('h')).toBe(5);

    // 3. Tham số vượt thang bị kẹp đúng max (10 m)
    act(() => {
      ws.emitJson({
        type: 'VOICE_COMMAND',
        action: 'UPDATE_PARAMS',
        params: {h: 99},
        source: 'whiteboard',
      });
    });
    expect(sliderVal('h')).toBe(10);

    // 4. templateId không tồn tại bị bỏ qua an toàn, không đóng mô hình hiện tại
    act(() => {
      ws.emitJson({
        type: 'VOICE_COMMAND',
        action: 'OPEN_SIM',
        templateId: 'FAKE_PRESET_DOES_NOT_EXIST',
        source: 'whiteboard',
      });
    });
    expect(screen.getByTestId('scene-lab').getAttribute('data-preset')).toBe('PHYS_FLUID_PRESSURE');

    // 5. BOARD_CONTROL close_sim tắt mô hình
    act(() => {
      ws.emitJson({
        type: 'VOICE_COMMAND',
        action: 'BOARD_CONTROL',
        control: 'close_sim',
        source: 'whiteboard',
      });
    });
    expect(screen.queryByTestId('scene-lab')).toBeNull();
  });

  it('nhận VOICE_UTTERANCE("lực đẩy ascimet") ở chế độ dự phòng → mở PHYS_FLUID_PRESSURE và đẩy tham số vào voiceParamBus', () => {
    render(<SmartboardCanvas />);
    const ws = getSyncSocket();

    act(() => {
      ws.emitJson({
        type: 'VOICE_UTTERANCE',
        text: 'mở lực đẩy ascimet',
        isFinal: true,
        source: 'whiteboard',
      });
    });
    expect(screen.getByTestId('scene-lab').getAttribute('data-preset')).toBe('PHYS_FLUID_PRESSURE');

    act(() => {
      ws.emitJson({
        type: 'VOICE_UTTERANCE',
        text: 'lực đẩy acsinmet, khối lượng riêng vật 800, chất lỏng 1000',
        isFinal: true,
        source: 'whiteboard',
      });
    });
    expect(sliderVal('rhoO')).toBe(800);
    expect(sliderVal('rho')).toBe(1000);

    act(() => {
      ws.emitJson({
        type: 'VOICE_UTTERANCE',
        text: 'tăng độ sâu lên 5 mét',
        isFinal: true,
        source: 'whiteboard',
      });
    });
    expect(sliderVal('h')).toBe(5);
  });

  it('xử lý VOICE_COMMAND ASK_BOARD và ẩn banner phản hồi AI ở chế độ thực thi im lặng', () => {
    render(<SmartboardCanvas />);
    const ws = getSyncSocket();

    act(() => {
      ws.emitJson({
        type: 'VOICE_TRANSCRIPT',
        speaker: 'user',
        text: 'Giải thích vì sao vật nổi?',
        isFinal: true,
      });
    });
    expect(screen.queryByTestId('voice-notice-banner')).toBeNull();

    act(() => {
      ws.emitJson({
        type: 'VOICE_COMMAND',
        action: 'ASK_BOARD',
        question: 'Giải thích vì sao vật nổi?',
        source: 'whiteboard',
      });
    });
    expect(screen.getByTestId('board-ask-card')).toBeTruthy();
  });

  it('trượt mượt 60fps khi nói "cuộn sắt tiến gần hơn đến với cuộn dây" trên Nam châm điện', () => {
    vi.useFakeTimers();
    const rCloser = parseRelativeVoiceMotion('cuộn sắt tiến gần hơn đến với cuộn dây', 'PHYS_ELECTROMAGNET');
    expect(rCloser?.templateId).toBe('PHYS_ELECTROMAGNET');
    expect(rCloser?.command.targets).toEqual({x: 'closer'});

    const rCenter = parseRelativeVoiceMotion('đẩy lõi sắt vào giữa cuộn dây', 'PHYS_ELECTROMAGNET');
    expect(rCenter?.command.targets).toEqual({x: 'center'});

    const rFar = parseRelativeVoiceMotion('kéo lõi sắt ra xa', 'PHYS_ELECTROMAGNET');
    expect(rFar?.command.targets).toEqual({x: 'farther'});

    const rFlip = parseRelativeVoiceMotion('đảo chiều dòng điện', 'PHYS_ELECTROMAGNET');
    expect(rFlip?.command.targets).toEqual({I: 'flip'});

    render(<SmartboardCanvas />);
    const ws = getSyncSocket();

    // 1. Mở Nam châm điện (mặc định x = -14 cm)
    act(() => {
      ws.emitJson({
        type: 'VOICE_COMMAND',
        action: 'OPEN_SIM',
        templateId: 'PHYS_ELECTROMAGNET',
        source: 'whiteboard',
      });
    });
    expect(screen.getByTestId('scene-lab').getAttribute('data-preset')).toBe('PHYS_ELECTROMAGNET');
    expect(sliderVal('x')).toBe(-14);

    // 2. Nói "cuộn sắt tiến gần hơn đến với cuộn dây" -> trượt mượt dần từ -14 về -8 (không nhảy đột ngột)
    act(() => {
      ws.emitJson({
        type: 'VOICE_UTTERANCE',
        text: 'cuộn sắt tiến gần hơn đến với cuộn dây',
        isFinal: true,
        source: 'whiteboard',
      });
    });

    // Giữa hành trình (~550ms): lõi sắt đang trượt mượt ở giữa -14 và -8
    act(() => {
      vi.advanceTimersByTime(550);
    });
    const midX = sliderVal('x');
    expect(midX).toBeGreaterThan(-14);
    expect(midX).toBeLessThan(-8);

    // Kết thúc hành trình (~1200ms): chốt gọn ở -8 cm
    act(() => {
      vi.advanceTimersByTime(700);
    });
    expect(sliderVal('x')).toBe(-8);

    // 3. Nói tiếp "tiến gần hơn nữa" -> trượt tiếp từ -8 về -2 cm
    act(() => {
      ws.emitJson({
        type: 'VOICE_UTTERANCE',
        text: 'tiến gần hơn nữa',
        isFinal: true,
        source: 'whiteboard',
      });
    });
    act(() => {
      vi.advanceTimersByTime(1250);
    });
    expect(sliderVal('x')).toBe(-2);

    // 4. Lệnh VOICE_COMMAND UPDATE_PARAMS targets={'x': 'center'} -> trượt vào đúng tâm cuộn dây (0 cm)
    act(() => {
      ws.emitJson({
        type: 'VOICE_COMMAND',
        action: 'UPDATE_PARAMS',
        templateId: 'PHYS_ELECTROMAGNET',
        targets: {x: 'center'},
        animate: true,
        durationMs: 800,
        source: 'whiteboard',
      });
    });
    act(() => {
      vi.advanceTimersByTime(950);
    });
    expect(sliderVal('x')).toBe(0);
  });

  it('trực quan hình học bằng lời nói: "cho hình tròn tâm O", "cho tam giác ABC vuông tại A" và nối tiếp "D là trung điểm của AB"', () => {
    const c = parseRichestGeometry(['cho hình tròn tâm O']);
    expect(c?.scene).toBeTruthy();
    expect(c?.scene.circles?.length ?? 0).toBeGreaterThanOrEqual(1);

    const t = parseRichestGeometry(['cho tam giác ABC vuông tại A, kẻ đường cao AH']);
    expect(t?.scene).toBeTruthy();

    const merged = parseRichestGeometry(['cho tam giác ABC vuông tại A, kẻ đường cao AH; D là trung điểm của AB']);
    expect(merged?.scene).toBeTruthy();
    expect(merged?.scene.pts.D).toBeTruthy();
    expect(Object.keys(merged!.scene.pts).length).toBeGreaterThan(Object.keys(t!.scene.pts).length);
  });

  it('giữ nguyên tỉ lệ hình tròn khi gửi từ bảng trắng 600×900 sang bảng thông minh 1200×675 và chừa safe-area trên cùng >= 64px', () => {
    const srcW = 600;
    const srcH = 900;
    const srcAspect = srcW / srcH;
    const cx = 300;
    const cy = 220;
    const r = 120;
    const pts = Array.from({length: 36}, (_, i) => {
      const a = (2 * Math.PI * i) / 36;
      return mapWhiteboardPoint((cx + Math.cos(a) * r) / srcW, (cy + Math.sin(a) * r) / srcH, srcAspect);
    });
    const xs = pts.map((p) => p.x);
    const ys = pts.map((p) => p.y);
    const width = Math.max(...xs) - Math.min(...xs);
    const height = Math.max(...ys) - Math.min(...ys);
    const minY = Math.min(...ys);
    expect(Math.abs(width - height) / width).toBeLessThan(0.02);
    expect(minY).toBeGreaterThanOrEqual(64);
  });
});

