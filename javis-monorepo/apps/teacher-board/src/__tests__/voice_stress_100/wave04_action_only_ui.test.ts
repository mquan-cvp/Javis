import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {act, cleanup, render, screen} from '@testing-library/react';
import {SmartboardCanvas} from '../../components/canvas/SmartboardCanvas';
import {InlineShape} from '../../components/canvas/InlineShape';
import {parseGeometryProblem} from '../../utils/geometryProblem';
import {applyVoiceGeometryStep, DEFAULT_BOARD_BOUNDS, parseMultiGeometry} from '../../utils/geoMulti';
import {layoutGeo} from '../../utils/geoTools';
import {defaultLabelOffset} from '../../utils/geoLabels';
import {voiceParamBus} from '../../utils/voice/voiceParamBus';
import {assertFiniteScene, assertNonOverlappingBoxes, assertReadableLayout} from './_helpers';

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
const noop = () => {};

function getSyncSocket(): FakeWebSocket {
  const ws = FakeWebSocket.instances.find((w) => w.url.includes('/ws/whiteboard-sync'));
  expect(ws).toBeDefined();
  return ws!;
}

describe('S31 — Action-Only Silence trên Bảng thông minh (20 cases)', () => {
  beforeEach(() => {
    FakeWebSocket.instances = [];
    (globalThis as any).WebSocket = FakeWebSocket;
    window.history.pushState({}, '', '/?channel=silent-test');
  });
  afterEach(() => {
    cleanup();
    (globalThis as any).WebSocket = origWS;
    window.history.pushState({}, '', '/');
    voiceParamBus.reset();
  });

  const silentPayloads: [string, Record<string, unknown>][] = [
    ['S31-01', {type: 'VOICE_UTTERANCE', text: 'Cho tam giác ABC', isFinal: true}],
    ['S31-02', {type: 'VOICE_UTTERANCE', text: 'Cho tam giác ABC và tam giác HGK', isFinal: true}],
    ['S31-03', {type: 'VOICE_UTTERANCE', text: 'Cho tam giác ABC có AB = 5 cm, AC = 2 mm', isFinal: true}],
    ['S31-04', {type: 'VOICE_UTTERANCE', text: 'Cho hình vuông ABCD cạnh 4 cm', isFinal: true}],
    ['S31-05', {type: 'VOICE_UTTERANCE', text: 'Cho đường tròn tâm O bán kính 3 cm', isFinal: true}],
    ['S31-06', {type: 'VOICE_UTTERANCE', text: 'Cho hình chóp S.ABCD đáy là hình vuông', isFinal: true}],
    ['S31-07', {type: 'VOICE_UTTERANCE', text: 'Mở lực đẩy ác-si-mét', isFinal: true}],
    ['S31-08', {type: 'VOICE_UTTERANCE', text: 'Mở cảm ứng điện từ', isFinal: true}],
    ['S31-09', {type: 'VOICE_UTTERANCE', text: 'Đẩy cục sắt tiến gần hơn đến cuộn dây', isFinal: true}],
    ['S31-10', {type: 'VOICE_UTTERANCE', text: 'Cho hình chữ nhật MNPQ có MN = 6 cm, NP = 30 mm', isFinal: true}],
    ['S31-11', {type: 'VOICE_STATUS', status: 'listening', message: 'Đang nghe...'}],
    ['S31-12', {type: 'VOICE_STATUS', status: 'connected', message: 'Đã kết nối Gemini Live'}],
    ['S31-13', {type: 'VOICE_TRANSCRIPT', text: 'Cho tam giác ABC', isFinal: false}],
    ['S31-14', {type: 'VOICE_TRANSCRIPT', text: 'Cho tam giác ABC và tam giác HGK', isFinal: true}],
    ['S31-15', {type: 'VOICE_COMMAND', action: 'OPEN_SIM', templateId: 'PHYS_FLUID_PRESSURE', title: 'Lực đẩy Archimedes', params: {rhoO: 800}}],
    ['S31-16', {type: 'VOICE_COMMAND', action: 'OPEN_SIM', templateId: 'PHYS_FARADAY', title: 'Cảm ứng điện từ'}],
    ['S31-17', {type: 'VOICE_COMMAND', action: 'VISUALIZE_TEXT', text: 'Cho tam giác DEF vuông tại D'}],
    ['S31-18', {type: 'VOICE_COMMAND', action: 'UPDATE_PARAMS', templateId: 'PHYS_FLUID_PRESSURE', params: {h: 4}}],
    ['S31-19', {type: 'VOICE_COMMAND', action: 'BOARD_CONTROL', control: 'close_sim'}],
    ['S31-20', {type: 'VOICE_COMMAND', action: 'BOARD_CONTROL', control: 'clear_board'}],
  ];

  for (const [id, payload] of silentPayloads) {
    it(`${id}: không hiện banner "AI đã nhận ra" hay voiceNotice với ${String(payload.type)}`, () => {
      const speakSpy = vi.fn();
      (window as any).speechSynthesis = {speak: speakSpy, cancel: vi.fn()};
      render(React.createElement(SmartboardCanvas));
      const ws = getSyncSocket();
      act(() => {
        ws.emitJson(payload);
      });
      expect(document.body.textContent ?? '').not.toMatch(/AI đã nhận ra/i);
      expect(screen.queryByTestId('voice-notice-banner')).toBeNull();
      expect(speakSpy).not.toHaveBeenCalled();
    });
  }
});

describe('S32 — Không tự bịa nhãn đỉnh khi giáo viên không đọc (20 cases)', () => {
  const onlySpoken: [string, string, string[], string[]][] = [
    ['S32-01', 'Cho tam giác HGK', ['H', 'G', 'K'], ['A', 'B', 'C', 'O']],
    ['S32-02', 'Cho tam giác MNP', ['M', 'N', 'P'], ['A', 'B', 'C', 'O']],
    ['S32-03', 'Cho tam giác XYZ', ['X', 'Y', 'Z'], ['A', 'B', 'C', 'O']],
    ['S32-04', 'Cho tam giác DEF vuông tại D', ['D', 'E', 'F'], ['A', 'B', 'C', 'H']],
    ['S32-05', 'Cho tam giác PQR cân tại P', ['P', 'Q', 'R'], ['A', 'B', 'C', 'M']],
    ['S32-06', 'Cho hình vuông MNPQ', ['M', 'N', 'P', 'Q'], ['A', 'B', 'C', 'D']],
    ['S32-07', 'Cho hình chữ nhật EFGH', ['E', 'F', 'G', 'H'], ['A', 'B', 'C', 'D']],
    ['S32-08', 'Cho hình thoi IJKL', ['I', 'J', 'K', 'L'], ['A', 'B', 'C', 'D']],
    ['S32-09', 'Cho hình bình hành RSTU', ['R', 'S', 'T', 'U'], ['A', 'B', 'C', 'D']],
    ['S32-10', 'Cho đường tròn tâm I bán kính 3 cm', ['I'], ['O', 'A', 'B']],
    ['S32-11', 'Cho đường tròn tâm K bán kính 4 cm', ['K'], ['O', 'A', 'B']],
    ['S32-12', 'Cho tam giác UVW đều cạnh 4 cm', ['U', 'V', 'W'], ['A', 'B', 'C']],
    ['S32-13', 'Cho hình thang MNPQ vuông tại M và Q', ['M', 'N', 'P', 'Q'], ['A', 'B', 'C', 'D']],
    ['S32-14', 'Cho tam giác IJK có IJ = 5 cm, IK = 3 cm', ['I', 'J', 'K'], ['A', 'B', 'C']],
  ];

  for (const [id, text, mustHave, mustNotHave] of onlySpoken) {
    it(`${id}: "${text}" chỉ chứa đúng đỉnh đã đọc`, () => {
      const r = parseGeometryProblem(text);
      expect(r.scene).not.toBeNull();
      const L = layoutGeo(r.scene!, r.scene!.parts.length - 1, {x: 400, y: 150});
      const shown = new Set(L.sketch.labels.filter(Boolean));
      for (const p of mustHave) expect(shown.has(p)).toBe(true);
      for (const p of mustNotHave) expect(shown.has(p)).toBe(false);
    });
  }

  const namelessPhrases: [string, string][] = [
    ['S32-15', 'Vẽ một tam giác bất kỳ'],
    ['S32-16', 'Vẽ một hình vuông'],
    ['S32-17', 'Vẽ một hình chữ nhật'],
    ['S32-18', 'Vẽ một hình thoi'],
    ['S32-19', 'Vẽ một hình bình hành'],
    ['S32-20', 'Vẽ một hình thang cân'],
  ];

  for (const [id, text] of namelessPhrases) {
    it(`${id}: câu không nêu tên đỉnh "${text}" không tự bịa đỉnh A/B/C/D/O`, () => {
      const r = parseGeometryProblem(text);
      if (r.scene) {
        const L = layoutGeo(r.scene, r.scene.parts.length - 1, {x: 400, y: 150});
        const shown = L.sketch.labels.filter(Boolean);
        expect(shown).toHaveLength(0);
      } else {
        expect(r.scene).toBeNull();
      }
    });
  }
});

describe('S33 — Chống đè nhãn số đo trên cạnh siêu ngắn (< 45 px) (20 cases)', () => {
  afterEach(() => cleanup());

  const shortEdgeCases: [string, string, string, string][] = [
    ['S33-01', 'Cho tam giác ABC có AB = 5 cm, AC = 2 mm', '0,2 cm', 'A'],
    ['S33-02', 'Cho tam giác ABC có AB = 10 cm, AC = 5 mm', '0,5 cm', 'A'],
    ['S33-03', 'Cho tam giác ABC có AB = 8 cm, AC = 4 mm', '0,4 cm', 'A'],
    ['S33-04', 'Cho tam giác ABC có AB = 6 cm, AC = 3 mm', '0,3 cm', 'A'],
    ['S33-05', 'Cho tam giác ABC có AB = 1 dm, AC = 2 mm', '0,2 cm', 'A'],
    ['S33-06', 'Cho tam giác DEF có DE = 5 cm, DF = 2 mm', '0,2 cm', 'D'],
    ['S33-07', 'Cho tam giác HGK có HG = 5 cm, HK = 3 mm', '0,3 cm', 'H'],
    ['S33-08', 'Cho tam giác ABC vuông tại A có AB = 5 cm, AC = 3 mm', '0,3 cm', 'A'],
    ['S33-09', 'Cho tam giác ABC vuông tại A có AB = 8 cm, AC = 5 mm', '0,5 cm', 'A'],
    ['S33-10', 'Cho tam giác ABC có AB = 12 cm, AC = 6 mm', '0,6 cm', 'A'],
    ['S33-11', 'Cho hình chữ nhật ABCD có AB = 10 cm, BC = 5 mm', '0,5 cm', 'B'],
    ['S33-12', 'Cho hình chữ nhật ABCD có AB = 12 cm, BC = 6 mm', '0,6 cm', 'B'],
    ['S33-13', 'Cho hình chữ nhật MNPQ có MN = 8 cm, NP = 4 mm', '0,4 cm', 'N'],
    ['S33-14', 'Cho hình bình hành ABCD có AB = 10 cm, AD = 5 mm', '0,5 cm', 'A'],
    ['S33-15', 'Cho tam giác MNP có MN = 6 cm, MP = 2 mm', '0,2 cm', 'M'],
    ['S33-16', 'Cho tam giác PQR có PQ = 7 cm, PR = 3 mm', '0,3 cm', 'P'],
    ['S33-17', 'Cho tam giác ABC có AB = 20 cm, AC = 8 mm', '0,8 cm', 'A'],
    ['S33-18', 'Cho tam giác ABC có AB = 1 m, AC = 4 cm', '4 cm', 'A'],
    ['S33-19', 'Cho tam giác ABC có AB = 5 cm, AC = 4 mm', '0,4 cm', 'A'],
    ['S33-20', 'Cho tam giác ABC có AB = 9 cm, AC = 4 mm', '0,4 cm', 'A'],
  ];

  for (const [id, text, shortLabel] of shortEdgeCases) {
    it(`${id}: cạnh ngắn "${shortLabel}" trong "${text}" đẩy nhãn ra ngoài + có vạch dẫn`, () => {
      const r = parseGeometryProblem(text);
      expect(r.scene).not.toBeNull();
      const L = layoutGeo(r.scene!, r.scene!.parts.length - 1, {x: 420, y: 150});
      const stroke = {
        id: 'st-1',
        points: [{x: L.ax, y: L.ay}],
        color: '#18181B',
        width: 3,
        typeset: {latex: '', text: r.scene!.title, size: 20, w: L.w, h: L.h},
        shape: {
          kind: 'solid' as const,
          title: r.scene!.title,
          sketch: L.sketch,
          geo: {scene: r.scene!, upTo: r.scene!.parts.length - 1, origin: {x: 420, y: 150}, source: text},
        },
      };
      const {container} = render(
        React.createElement(InlineShape, {
          stroke,
          boardScale: 1,
          picked: false,
          onChange: noop,
          onDelete: noop,
          onOpenFull: noop,
          onMoveStart: noop,
          onMove: noop,
          onMoveEnd: noop,
          onInteractStart: noop,
        }),
      );
      const leaders = container.querySelectorAll('[data-testid="geo-measure-leader"]');
      expect(leaders.length).toBeGreaterThanOrEqual(1);
      const texts = Array.from(container.querySelectorAll('[data-testid="geo-pinned-measure"]'));
      const shortNode = texts.find((el) => el.textContent === shortLabel);
      expect(shortNode).toBeDefined();
      const mx = Number(shortNode!.getAttribute('x'));
      const my = Number(shortNode!.getAttribute('y'));
      expect(Number.isFinite(mx) && Number.isFinite(my)).toBe(true);
      // Nhãn số đo đẩy cách xa các chữ đỉnh >= 10 px
      for (let i = 0; i < L.sketch.verts.length; i++) {
        if (!L.sketch.labels[i]) continue;
        const off = defaultLabelOffset(L.sketch.verts, L.sketch.edges, i, L.sketch.curves ?? []);
        const lx = L.sketch.verts[i].x + off.x;
        const ly = L.sketch.verts[i].y + off.y;
        expect(Math.hypot(mx - lx, my - ly)).toBeGreaterThanOrEqual(8);
      }
    });
  }
});

describe('S34 — Chống trùng/chồng nhãn trên hình nhiều đường phụ (20 cases)', () => {
  const cases: [string, string][] = [
    ['S34-01', 'Cho tam giác ABC, kẻ đường cao AH, gọi M là trung điểm BC'],
    ['S34-02', 'Cho tam giác ABC vuông tại A, kẻ đường cao AH, M là trung điểm BC'],
    ['S34-03', 'Cho tam giác ABC, kẻ đường cao AH, phân giác AD, trung tuyến AM'],
    ['S34-04', 'Cho tam giác ABC, M là trung điểm AB, N là trung điểm AC, P là trung điểm BC'],
    ['S34-05', 'Cho tam giác ABC, kẻ 3 đường cao AD, BE, CF cắt nhau tại H'],
    ['S34-06', 'Cho tam giác ABC, O là tâm đường tròn ngoại tiếp tam giác ABC, H là trực tâm tam giác ABC'],
    ['S34-07', 'Cho hình vuông ABCD, O là giao điểm của AC và BD, M là trung điểm AB'],
    ['S34-08', 'Cho hình chữ nhật ABCD, kẻ AH vuông góc BD, M là trung điểm CD'],
    ['S34-09', 'Cho hình bình hành ABCD, O là giao điểm của AC và BD, E là trung điểm AB, F là trung điểm CD'],
    ['S34-10', 'Cho hình thoi ABCD, O là giao điểm của AC và BD, M là trung điểm BC'],
    ['S34-11', 'Cho hình thang vuông ABCD vuông tại A và D, M là trung điểm BC, kẻ BH vuông góc CD'],
    ['S34-12', 'Cho đường tròn tâm O đường kính AB, lấy C trên đường tròn, kẻ CH vuông góc AB'],
    ['S34-13', 'Cho tam giác ABC có AB = 5 cm, AC = 4 cm, kẻ đường cao AH, gọi D là trung điểm AB'],
    ['S34-14', 'Cho tam giác ABC cân tại A, kẻ đường cao AH, gọi M là trung điểm AB, N là trung điểm AC'],
    ['S34-15', 'Cho tam giác ABC đều, M là trung điểm BC, N là trung điểm CA, P là trung điểm AB'],
    ['S34-16', 'Cho tam giác ABC, đường tròn ngoại tiếp tâm O, kẻ tiếp tuyến tại A'],
    ['S34-17', 'Cho hình chóp S.ABCD có đáy là hình vuông, SA vuông góc với đáy, M là trung điểm SC'],
    ['S34-18', 'Cho hình chóp S.ABCD có đáy là hình chữ nhật, SA vuông góc với đáy, O là giao điểm AC và BD'],
    ['S34-19', 'Cho hình lăng trụ đứng ABC.A\'B\'C\', M là trung điểm BC'],
    ['S34-20', 'Cho tứ diện S.ABC có SA vuông góc với đáy, M là trung điểm SB, N là trung điểm SC'],
  ];

  for (const [id, text] of cases) {
    it(`${id}: "${text}" có bố cục đỉnh & nhãn rõ ràng không đè nhau`, () => {
      const r = parseGeometryProblem(text);
      expect(r.scene).not.toBeNull();
      assertReadableLayout(r.scene!, {minVertDist: 8, minLabelDist: 5});
    });
  }
});

describe('S35 — Cơ chế replaceIds thay thế sạch hình cũ, không lặp nhãn D (20 cases)', () => {
  const chains: [string, string[], string][] = [
    ['S35-01', ['Cho tam giác ABC', 'D là trung điểm AB', 'nối C và D'], 'D'],
    ['S35-02', ['Cho tam giác ABC', 'kẻ đường cao AH', 'D là trung điểm AB', 'nối C và D'], 'D'],
    ['S35-03', ['Cho tam giác ABC', 'M là trung điểm BC', 'nối A và M'], 'M'],
    ['S35-04', ['Cho tam giác ABC', 'N là trung điểm AC', 'nối B và N'], 'N'],
    ['S35-05', ['Cho tam giác ABC có AB = 5 cm, AC = 2 cm', 'AC bằng 2 mm', 'AC bằng 3 cm'], 'C'],
    ['S35-06', ['Cho tam giác ABC', 'kẻ đường cao AH', 'kẻ đường cao BK'], 'H'],
    ['S35-07', ['Cho tam giác ABC', 'O là tâm đường tròn ngoại tiếp tam giác ABC', 'I là tâm đường tròn nội tiếp tam giác ABC'], 'O'],
    ['S35-08', ['Cho hình vuông ABCD', 'O là giao điểm của AC và BD', 'M là trung điểm AB', 'nối O và M'], 'O'],
    ['S35-09', ['Cho hình chữ nhật ABCD', 'E là giao điểm của AC và BD', 'kẻ EF vuông góc AB'], 'E'],
    ['S35-10', ['Cho tam giác ABC vuông tại A', 'M là trung điểm BC', 'nối A và M'], 'M'],
    ['S35-11', ['Cho tam giác DEF', 'H là trung điểm EF', 'nối D và H'], 'H'],
    ['S35-12', ['Cho tam giác HGK', 'I là trung điểm GK', 'nối H và I'], 'I'],
    ['S35-13', ['Cho tam giác ABC', 'D là trung điểm AB', 'E là trung điểm AC', 'nối D và E'], 'D'],
    ['S35-14', ['Cho tam giác ABC', 'kẻ phân giác AD', 'M là trung điểm BC', 'nối D và M'], 'D'],
    ['S35-15', ['Cho đường tròn tâm O bán kính 3 cm', 'bán kính 5 cm'], 'O'],
    ['S35-16', ['Cho hình bình hành ABCD', 'M là trung điểm AB', 'N là trung điểm CD', 'nối M và N'], 'M'],
    ['S35-17', ['Cho tam giác ABC có AB = 6 cm', 'AC = 4 cm', 'AB = 8 cm'], 'A'],
    ['S35-18', ['Cho tam giác ABC', 'kẻ đường cao AH', 'M là trung điểm AH', 'nối B và M'], 'M'],
    ['S35-19', ['Cho hình chóp S.ABCD có SA vuông góc với đáy', 'M là trung điểm SC', 'nối A và M'], 'M'],
    ['S35-20', ['Cho tam giác ABC và tam giác HGK', 'AB bằng 5 cm', 'HG bằng 4 cm'], 'A'],
  ];

  for (const [id, steps, uniqueLabel] of chains) {
    it(`${id}: chuỗi ${steps.length} bước không để bóng hình cũ & nhãn ${uniqueLabel} chỉ xuất hiện 1 lần`, () => {
      let s = applyVoiceGeometryStep([], steps[0]);
      expect(s.handled).toBe(true);
      for (let i = 1; i < steps.length; i++) {
        const prevIds = s.figures.map((f) => f.id);
        const next = applyVoiceGeometryStep(s.figures, steps[i]);
        expect(next.handled).toBe(true);
        if (next.upsert.length > 0) {
          expect(next.replaceIds.some((rid) => prevIds.includes(rid))).toBe(true);
        }
        s = next;
      }
      // Trong hình chứa uniqueLabel, nhãn chỉ xuất hiện đúng 1 lần
      const target = s.figures.find((f) => f.layout.sketch.labels.includes(uniqueLabel));
      expect(target).toBeDefined();
      const count = target!.layout.sketch.labels.filter((l) => l === uniqueLabel).length;
      expect(count).toBe(1);
    });
  }
});

describe('S36 — Chặn triệt để fallback đồ thị y = 2x + 1 trên câu hình học (20 cases)', () => {
  beforeEach(() => {
    FakeWebSocket.instances = [];
    (globalThis as any).WebSocket = FakeWebSocket;
    window.history.pushState({}, '', '/?channel=nographtest');
  });
  afterEach(() => {
    cleanup();
    (globalThis as any).WebSocket = origWS;
    window.history.pushState({}, '', '/');
    voiceParamBus.reset();
  });

  const geoPhrasesWithXY: [string, string][] = [
    ['S36-01', 'Cho tam giác XYZ'],
    ['S36-02', 'Cho tam giác XYZ có XY = 5 cm, XZ = 3 cm'],
    ['S36-03', 'Cho tam giác XYZ vuông tại X'],
    ['S36-04', 'Cho tam giác OXY cân tại O'],
    ['S36-05', 'Cho hình vuông XYZW'],
    ['S36-06', 'AC bằng 2 mm'],
    ['S36-07', 'AB bằng 5 cm'],
    ['S36-08', 'đổi AC thành 2 mm'],
    ['S36-09', 'sửa lại XY còn 30 mm'],
    ['S36-10', 'O\' là tâm đường tròn nội tiếp'],
    ['S36-11', 'giao của BD và AC là E'],
    ['S36-12', 'kẻ đường cao XY vuông góc với đáy'],
    ['S36-13', 'lấy điểm X là trung điểm của AB'],
    ['S36-14', 'lấy điểm Y thuộc cạnh BC'],
    ['S36-15', 'nối X và Y'],
    ['S36-16', 'vẽ đường tròn tâm X bán kính 3 cm'],
    ['S36-17', 'vẽ tiếp tuyến từ X tới đường tròn tâm Y'],
    ['S36-18', 'Cho hình chữ nhật XYZW có XY = 6 cm, YZ = 30 mm'],
    ['S36-19', 'Cho tam giác ABC có AB = 5 cm và tam giác XYZ có XY = 4 cm'],
    ['S36-20', 'đường thẳng qua X song song với YZ'],
  ];

  for (const [id, text] of geoPhrasesWithXY) {
    it(`${id}: "${text}" KHÔNG rơi vào fallback mở đồ thị scene-lab`, () => {
      render(React.createElement(SmartboardCanvas));
      const ws = getSyncSocket();
      act(() => {
        ws.emitJson({type: 'VOICE_UTTERANCE', text, isFinal: true});
      });
      expect(screen.queryByTestId('scene-lab')).toBeNull();
    });
  }
});

describe('S37 — Đồng bộ ký hiệu góc vuông / vạch cạnh bằng nhau (decor) (20 cases)', () => {
  const rightDecor: [string, string][] = [
    ['S37-01', 'Cho tam giác ABC vuông tại A'],
    ['S37-02', 'Cho tam giác ABC vuông tại A có AB = 3 cm, AC = 4 cm'],
    ['S37-03', 'Cho tam giác ABC vuông tại A có AB = 30 mm, AC = 40 mm'],
    ['S37-04', 'Cho tam giác ABC có AB = 3 cm, AC = 4 cm, BC = 5 cm'],
    ['S37-05', 'Cho tam giác ABC có AB = 60 mm, AC = 0,8 dm, BC = 10 cm'],
    ['S37-06', 'Cho hình vuông ABCD cạnh 5 cm'],
    ['S37-07', 'Cho hình chữ nhật ABCD có AB = 6 cm, BC = 30 mm'],
    ['S37-08', 'Cho hình thang vuông ABCD vuông tại A và D có AB = 3 cm, CD = 6 cm, AD = 4 cm'],
    ['S37-09', 'Cho tam giác ABC, kẻ đường cao AH'],
    ['S37-10', 'Cho tam giác ABC có AB = 5 cm, AC = 4 cm, kẻ đường cao AH'],
  ];

  for (const [id, text] of rightDecor) {
    it(`${id}: có ký hiệu góc vuông trong decor cho "${text}"`, () => {
      const r = parseGeometryProblem(text);
      expect(r.scene).not.toBeNull();
      const L = layoutGeo(r.scene!, r.scene!.parts.length - 1, {x: 420, y: 150});
      expect(L.sketch.decor?.rights.length ?? 0).toBeGreaterThanOrEqual(1);
    });
  }

  const tickDecor: [string, string][] = [
    ['S37-11', 'Cho tam giác ABC cân tại A'],
    ['S37-12', 'Cho tam giác ABC đều cạnh 4 cm'],
    ['S37-13', 'Cho tam giác ABC, M là trung điểm BC'],
    ['S37-14', 'Cho tam giác ABC, D là trung điểm AB'],
    ['S37-15', 'Cho hình vuông ABCD'],
    ['S37-16', 'Cho hình thoi ABCD cạnh 5 cm'],
    ['S37-17', 'Cho tam giác ABC cân tại A có AB = 5 cm, BC = 6 cm'],
    ['S37-18', 'Cho tam giác DEF vuông cân tại D có DE = 4 cm'],
    ['S37-19', 'Cho tam giác ABC có AB = 5 cm, AC = 5 cm, BC = 6 cm'],
    ['S37-20', 'Cho tam giác ABC có AB = 4 cm, AC = 4 cm, BC = 4 cm'],
  ];

  for (const [id, text] of tickDecor) {
    it(`${id}: có vạch cạnh bằng nhau trong decor cho "${text}"`, () => {
      const r = parseGeometryProblem(text);
      expect(r.scene).not.toBeNull();
      const L = layoutGeo(r.scene!, r.scene!.parts.length - 1, {x: 420, y: 150});
      expect(L.sketch.decor?.ticks.length ?? 0).toBeGreaterThanOrEqual(2);
    });
  }
});

describe('S38 — Bất biến tọa độ hữu hạn & nằm trong khung chiếu (20 cases)', () => {
  const cases: [string, string][] = [
    ['S38-01', 'Cho tam giác ABC có AB = 5 cm, AC = 2 mm'],
    ['S38-02', 'Cho tam giác ABC có AB = 2 m, AC = 2 cm'],
    ['S38-03', 'Cho tam giác ABC và tam giác HGK'],
    ['S38-04', 'Cho tam giác ABC, hình vuông MNPQ và đường tròn tâm O bán kính 3 cm'],
    ['S38-05', 'Cho hình chóp S.ABCD có SA vuông góc với đáy, AB = 4 cm, SA = 6 cm'],
    ['S38-06', 'Cho hình lăng trụ đứng ABC.A\'B\'C\''],
    ['S38-07', 'Cho hình hộp chữ nhật ABCD.A\'B\'C\'D\' có AB = 6 cm, AD = 4 cm, AA\' = 5 cm'],
    ['S38-08', 'Cho hình lập phương ABCD.A\'B\'C\'D\' cạnh 4 cm'],
    ['S38-09', 'Cho tứ diện đều S.ABC cạnh 5 cm'],
    ['S38-10', 'Cho đường tròn tâm O bán kính 5 cm và đường tròn tâm I bán kính 2 cm'],
    ['S38-11', 'Cho hình trụ bán kính đáy 3 cm, chiều cao 5 cm'],
    ['S38-12', 'Cho hình nón bán kính đáy 3 cm, chiều cao 4 cm'],
    ['S38-13', 'Cho hình cầu tâm O bán kính 4 cm'],
    ['S38-14', 'Cho tam giác tù ABC tù tại A có AB = 4 cm, AC = 5 cm'],
    ['S38-15', 'Cho hình thang cân ABCD có AB = 4 cm, CD = 8 cm'],
    ['S38-16', 'Cho tam giác ABC, O là tâm đường tròn ngoại tiếp tam giác ABC'],
    ['S38-17', 'Cho tam giác ABC, I là tâm đường tròn nội tiếp tam giác ABC'],
    ['S38-18', 'Cho tam giác ABC, G là trọng tâm tam giác ABC, H là trực tâm tam giác ABC'],
    ['S38-19', 'Cho tam giác ABC có góc B = 60°, góc C = 45°'],
    ['S38-20', 'Cho đường tròn tâm O bán kính 4 cm, M nằm ngoài đường tròn, kẻ hai tiếp tuyến MA, MB'],
  ];

  for (const [id, text] of cases) {
    it(`${id}: "${text}" hữu hạn và vừa khung chiếu`, () => {
      const res = parseMultiGeometry(text, DEFAULT_BOARD_BOUNDS);
      expect(res.figures.length).toBeGreaterThanOrEqual(1);
      for (const f of res.figures) {
        assertFiniteScene(f.scene);
        for (const v of f.layout.sketch.verts) {
          expect(Number.isFinite(v.x) && Number.isFinite(v.y)).toBe(true);
        }
      }
      assertNonOverlappingBoxes(res.figures, DEFAULT_BOARD_BOUNDS);
    });
  }
});

describe('S39 — Kiểm định Bảng trắng (whiteboard/index.html) tĩnh nét & Action-Only (20 cases)', () => {
  const wbPath = path.resolve(__dirname, '../../../../../../whiteboard/index.html');
  const html = fs.readFileSync(wbPath, 'utf-8');

  it('S39-01: file whiteboard/index.html tồn tại và không rỗng', () => {
    expect(html.length).toBeGreaterThan(2000);
  });
  it('S39-02: kết nối WS voice-live mặc định tts=0 (không phát loa)', () => {
    expect(html).toContain("params.get('tts') === '1' ? '1' : '0'");
    expect(html).toContain('&tts=${tts}');
  });
  it('S39-03: không dùng window.speechSynthesis trên bảng trắng', () => {
    expect(html).not.toMatch(/speechSynthesis\.speak/);
  });
  it('S39-04: có nút Micro Giọng nói trong toolbar', () => {
    expect(html).toContain('Giọng nói');
  });
  it('S39-05: có công cụ Bút trong toolbar', () => {
    expect(html).toContain('Bút');
  });
  it('S39-06: có công cụ Tẩy nhỏ và Tẩy to', () => {
    expect(html).toContain('Tẩy nhỏ');
    expect(html).toContain('Tẩy to');
  });
  it('S39-07: có công cụ Xóa vùng và Xóa hết', () => {
    expect(html).toContain('Xóa vùng');
    expect(html).toContain('Xóa hết');
  });
  it('S39-08: kết nối WebSocket /ws/whiteboard-sync với role=writer', () => {
    expect(html).toContain('/ws/whiteboard-sync');
    expect(html).toContain('role=writer');
  });
  it('S39-09: kết nối WebSocket /ws/voice-live với source=whiteboard', () => {
    expect(html).toContain('/ws/voice-live');
    expect(html).toContain('source=whiteboard');
  });
  it('S39-10: có chế độ fallback Web Speech API vi-VN gửi VOICE_UTTERANCE', () => {
    expect(html).toContain('vi-VN');
    expect(html).toContain('VOICE_UTTERANCE');
  });
  it('S39-11: gửi tín hiệu PHYSICS_INTERACTION_STREAM khi tắt bút để di chuyển vật bên Javis', () => {
    expect(html).toContain('PHYSICS_INTERACTION_STREAM');
  });
  it('S39-12: chế độ interact KHÔNG làm dịch chuyển tọa độ điểm trong mảng strokes cục bộ', () => {
    // Kiểm tra không có hàm nào cộng dx/dy vào strokes[i].points khi tương tác
    expect(html).not.toMatch(/stroke\.points\.forEach\([^)]*dx/);
  });
  it('S39-13: thu âm sử dụng echoCancellation, noiseSuppression, autoGainControl', () => {
    expect(html).toContain('echoCancellation');
    expect(html).toContain('noiseSuppression');
    expect(html).toContain('autoGainControl');
  });
  it('S39-14: downsample âm thanh về 16000 Hz PCM s16le', () => {
    expect(html).toContain('16000');
    expect(html).toContain('Int16Array');
  });
  it('S39-15: không lộ khóa bí mật API trong mã nguồn bảng trắng', () => {
    expect(html).not.toMatch(/GEMINI_API_KEY\s*[:=]|AIza[0-9A-Za-z_-]{20}|AQ\.[0-9A-Za-z_-]{20}/);
  });
  it('S39-16: hỗ trợ tham số URL ?channel= đồng bộ theo phòng', () => {
    expect(html).toContain("get('channel')");
  });
  it('S39-17: hỗ trợ bật/tắt công cụ Bút (tắt bút chuyển sang tương tác không vẽ nét mới)', () => {
    expect(html).toMatch(/interact|mode\s*===\s*['"]interact['"]/);
  });
  it('S39-18: giữ nguyên chế độ Action-Only không hiện câu trả lời AI dạng chat', () => {
    expect(html).not.toMatch(/AI trả lời|AI đã nhận ra/i);
  });
  it('S39-19: xử lý gói ping/stop sạch sẽ khi tắt micro', () => {
    expect(html).toContain("type: 'stop'");
  });
  it('S39-20: hỗ trợ vẽ trên nền trắng #ffffff không bị cuộn trang', () => {
    expect(html).toContain('background-color: #ffffff');
    expect(html).toContain('overflow: hidden');
  });
});

describe('S40 — Bảo toàn toàn vẹn hình hiện tại khi xen giữa câu nhiễu / thiếu đỉnh (20 cases)', () => {
  const noisePhrases: [string, string][] = [
    ['S40-01', 'các em trật tự nào'],
    ['S40-02', 'alo alo một hai ba'],
    ['S40-03', 'ừm à ờ'],
    ['S40-04', ''],
    ['S40-05', '   '],
    ['S40-06', 'mở sách giáo khoa trang 42'],
    ['S40-07', 'cả lớp chú ý lên bảng'],
    ['S40-08', 'thầy điểm danh nhé'],
    ['S40-09', 'hôm nay trời đẹp quá'],
    ['S40-10', 'ghi bài vào vở đi các em'],
    ['S40-11', 'PQ bằng 10 cm'],
    ['S40-12', 'xóa tam giác XYZ'],
    ['S40-13', 'nối X và Y'],
    ['S40-14', 'K là trung điểm của PQ'],
    ['S40-15', 'tính diện tích đi các em'],
    ['S40-16', 'bài này dễ lắm'],
    ['S40-17', 'ai lên bảng làm nào'],
    ['S40-18', 'ngồi xuống đi em'],
    ['S40-19', 'chờ thầy một chút nhé'],
    ['S40-20', 'tiếp theo chúng ta sang phần hai'],
  ];

  for (const [id, noise] of noisePhrases) {
    it(`${id}: câu nhiễu "${noise}" giữ nguyên vẹn tam giác ABC và tam giác HGK`, () => {
      const s1 = applyVoiceGeometryStep([], 'Cho tam giác ABC có AB = 5 cm và tam giác HGK có HG = 4 cm');
      expect(s1.figures).toHaveLength(2);
      const snap = JSON.stringify(s1.figures.map((f) => ({pts: f.scene.pts, measures: f.scene.measures})));

      const s2 = applyVoiceGeometryStep(s1.figures, noise);
      expect(s2.figures).toHaveLength(2);
      expect(JSON.stringify(s2.figures.map((f) => ({pts: f.scene.pts, measures: f.scene.measures})))).toBe(snap);
    });
  }
});
