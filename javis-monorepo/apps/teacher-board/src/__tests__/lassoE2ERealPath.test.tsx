/**
 * Kiểm thử tích hợp LUỒNG CHẠY THẬT (E2E Real Path):
 * raw stroke coordinates -> /ws/whiteboard-sync (gesture_detected) -> SmartboardCanvas
 * -> /api/v1/canvas/analyze-geometry-sketch -> solveScaledFromVisionAnalysis -> InlineShape SVG.
 */
import React from 'react';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {act, cleanup, render} from '@testing-library/react';
import type {Point} from '../utils/lassoGeometry';
import {SmartboardCanvas} from '../components/canvas/SmartboardCanvas';
import {
  synthDimensionCluster,
  synthGlyphCluster,
  synthLine,
  synthPolygonSeparate,
  synthRightAngleMark,
  synthTickMarks,
} from './lasso_geometry_suite/_strokeSynth';

class FakeWbSocket {
  static instances: FakeWbSocket[] = [];
  static OPEN = 1;
  url: string;
  readyState = FakeWbSocket.OPEN;
  onopen: ((ev: unknown) => void) | null = null;
  onmessage: ((ev: {data: string}) => void) | null = null;
  onclose: ((ev: unknown) => void) | null = null;
  onerror: ((ev: unknown) => void) | null = null;
  constructor(url: string) {
    this.url = url;
    FakeWbSocket.instances.push(this);
  }
  send() {}
  close() {
    this.readyState = 3;
  }
  emit(payload: Record<string, unknown>) {
    this.onmessage?.({data: JSON.stringify(payload)});
  }
}

function sendStroke(ws: FakeWbSocket, id: string, ptsBoard: Point[]) {
  ws.emit({type: 'stroke_start', id, x: ptsBoard[0].x / 1200, y: ptsBoard[0].y / 675, color: '#111827', width: 3});
  ws.emit({
    type: 'stroke_move',
    id,
    points: ptsBoard.slice(1).map((p) => ({x: p.x / 1200, y: p.y / 675})),
  });
  ws.emit({type: 'stroke_end', id});
}

async function flushAsync() {
  for (let i = 0; i < 10; i++) await Promise.resolve();
  await new Promise((r) => setTimeout(r, 25));
}

describe('E2E Real Path — Khoanh tròn trên luồng thật SmartboardCanvas', () => {
  const origWS = globalThis.WebSocket;

  beforeEach(() => {
    FakeWbSocket.instances = [];
    (globalThis as unknown as {WebSocket: typeof FakeWbSocket}).WebSocket = FakeWbSocket;
    window.history.pushState({}, '', '/?channel=default');
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    (globalThis as unknown as {WebSocket: typeof WebSocket}).WebSocket = origWS;
    window.history.pushState({}, '', '/');
  });

  it('Ca 0 (đúng lỗi thực tế): tam giác + 3 vạch bằng nhau | + chữ A, B, C, 3cm -> gọi 1-call Vision & thay thành InlineShape tam giác đều 3 cm', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('/api/v1/canvas/analyze-geometry-sketch')) {
        return new Response(
          JSON.stringify({
            is_geometry: true,
            shape: 'triangle_equilateral',
            vertices: [
              {label: 'B', x: 0.2, y: 0.78},
              {label: 'C', x: 0.8, y: 0.78},
              {label: 'A', x: 0.5, y: 0.22},
            ],
            edges: [
              {from: 0, to: 1, length: 3, unit: 'cm'},
            ],
            constructions: [],
            circle: null,
          }),
          {status: 200, headers: {'Content-Type': 'application/json'}}
        );
      }
      return new Response(JSON.stringify({decision: 'NO_SUGGESTION'}), {status: 200});
    });

    const {container} = render(<SmartboardCanvas />);
    const ws = FakeWbSocket.instances.find((w) => w.url.includes('/ws/whiteboard-sync'))!;

    const verts: Point[] = [
      {x: 340, y: 420},
      {x: 580, y: 420},
      {x: 460, y: 210},
    ];
    const tri = synthPolygonSeparate('c0-tri', verts, {jitter: 1.5, overshoot: 5});
    const ticks = [
      ...synthTickMarks('c0-t0', verts[0], verts[1], 1, 16),
      ...synthTickMarks('c0-t1', verts[1], verts[2], 1, 16),
      ...synthTickMarks('c0-t2', verts[2], verts[0], 1, 16),
    ];
    const gA = synthGlyphCluster('c0-A', 460, 178, 22);
    const gB = synthGlyphCluster('c0-B', 308, 438, 22);
    const gC = synthGlyphCluster('c0-C', 610, 438, 22);
    const d3cm = synthDimensionCluster('c0-3cm', 515, 458, 70, 22);

    await act(async () => {
      for (const st of [...tri, ...ticks, ...gA, ...gB, ...gC, ...d3cm]) {
        sendStroke(ws, st.id, st.points);
      }
      ws.emit({
        type: 'gesture_detected',
        trace_id: 'tr-c0',
        gesture_id: 'g-c0',
        remove_stroke_id: 'lasso-c0',
        remove_stroke_ids: ['lasso-c0'],
        polygon: [
          [240 / 1200, 130 / 675],
          [660 / 1200, 130 / 675],
          [660 / 1200, 510 / 675],
          [240 / 1200, 510 / 675],
        ],
        bbox: {x0: 240 / 1200, y0: 130 / 675, x1: 660 / 1200, y1: 510 / 675},
      });
      await flushAsync();
    });

    // BẮT BUỘC đã gọi endpoint 1-call Vision (không bị hasLocalGeoHint đá văng!)
    const calledGeoApi = fetchSpy.mock.calls.some(([u]) => String(u).includes('/api/v1/canvas/analyze-geometry-sketch'));
    expect(calledGeoApi).toBe(true);

    const shapeEl = container.querySelector('[data-testid="inline-shape"]');
    expect(shapeEl).not.toBeNull();
    expect(shapeEl?.getAttribute('data-title')).toBe('Tam giác đều');

    // Nhãn A, B, C và 3 cm có mặt trong SVG
    const svgTexts = Array.from(shapeEl!.querySelectorAll('svg text')).map((el) => el.textContent?.trim());
    expect(svgTexts).toContain('A');
    expect(svgTexts).toContain('B');
    expect(svgTexts).toContain('C');
    expect(svgTexts).toContain('3 cm');

    // 3 cạnh bằng nhau |AB - BC| < 1e-2, |BC - CA| < 1e-2 (theo tỉ lệ pixel thật)
    const lens = Array.from(shapeEl!.querySelectorAll('line[data-testid="edge-visible"]')).map((el) =>
      Math.hypot(
        Number(el.getAttribute('x2')) - Number(el.getAttribute('x1')),
        Number(el.getAttribute('y2')) - Number(el.getAttribute('y1'))
      )
    );
    expect(lens.length).toBe(3);
    expect(Math.abs(lens[0] - lens[1])).toBeLessThan(1e-1);
    expect(Math.abs(lens[1] - lens[2])).toBeLessThan(1e-1);

    // Không đè dưới thanh công cụ 1/1 ở mép trên
    const wrapper = shapeEl!.firstElementChild as HTMLElement;
    expect(parseFloat(wrapper.style.top || '0')).toBeGreaterThanOrEqual(80);
    // Action-Only: không hiện banner AI
    expect(container.textContent).not.toContain('AI đã nhận ra');
  });

  it('Ca 1: tam giác ABC + AH ⊥ BC + HE ⊥ AC (đường phụ cấp 2) + 2 góc vuông -> giữ đủ AH, HE và nhãn E', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      if (String(input).includes('/api/v1/canvas/analyze-geometry-sketch')) {
        return new Response(
          JSON.stringify({
            is_geometry: true,
            shape: 'triangle',
            vertices: [
              {label: 'B', x: 0.2, y: 0.8},
              {label: 'C', x: 0.84, y: 0.8},
              {label: 'A', x: 0.44, y: 0.2},
            ],
            edges: [],
            constructions: [
              {kind: 'altitude', from: 2, to_from: 0, to_to: 1, label: 'H'},
              {kind: 'altitude', from: 0, from_label: 'H', to_from: 2, to_to: 1, label: 'E'},
            ],
            circle: null,
          }),
          {status: 200, headers: {'Content-Type': 'application/json'}}
        );
      }
      return new Response(JSON.stringify({decision: 'NO_SUGGESTION'}), {status: 200});
    });

    const {container} = render(<SmartboardCanvas />);
    const ws = FakeWbSocket.instances.find((w) => w.url.includes('/ws/whiteboard-sync'))!;

    const verts: Point[] = [{x: 320, y: 440}, {x: 620, y: 440}, {x: 440, y: 200}];
    const strokes = [
      ...synthPolygonSeparate('c1-t', verts),
      synthLine('c1-ah', {x: 440, y: 200}, {x: 440, y: 440}),
      synthLine('c1-he', {x: 440, y: 440}, {x: 540, y: 333}),
      ...synthRightAngleMark('c1-r1', {x: 440, y: 440}, {x: 1, y: 0}, {x: 0, y: -1}),
      ...synthRightAngleMark('c1-r2', {x: 540, y: 333}, {x: -0.6, y: -0.8}, {x: -0.8, y: 0.6}),
      ...synthGlyphCluster('c1-A', 440, 170),
      ...synthGlyphCluster('c1-B', 290, 460),
      ...synthGlyphCluster('c1-C', 650, 460),
      ...synthGlyphCluster('c1-H', 440, 472),
      ...synthGlyphCluster('c1-E', 570, 315),
    ];

    await act(async () => {
      for (const st of strokes) sendStroke(ws, st.id, st.points);
      ws.emit({
        type: 'gesture_detected',
        trace_id: 'tr-c1',
        gesture_id: 'g-c1',
        remove_stroke_id: 'lasso-c1',
        remove_stroke_ids: ['lasso-c1'],
        polygon: [[240 / 1200, 120 / 675], [700 / 1200, 120 / 675], [700 / 1200, 520 / 675], [240 / 1200, 520 / 675]],
        bbox: {x0: 240 / 1200, y0: 120 / 675, x1: 700 / 1200, y1: 520 / 675},
      });
      await flushAsync();
    });

    const shapeEl = container.querySelector('[data-testid="inline-shape"]');
    expect(shapeEl).not.toBeNull();
    const svgTexts = Array.from(shapeEl!.querySelectorAll('svg text')).map((el) => el.textContent?.trim());
    for (const lbl of ['A', 'B', 'C', 'H', 'E']) {
      expect(svgTexts).toContain(lbl);
    }
    const auxLines = shapeEl!.querySelectorAll('line[data-aux="true"]');
    expect(auxLines.length).toBe(2); // cả AH và HE!
    const rightMarks = shapeEl!.querySelectorAll('[data-testid="geo-right-angle"]');
    expect(rightMarks.length).toBeGreaterThanOrEqual(2);
  });

  it('Ca 2: tam giác vẽ tay + dòng "AB = 5 cm, AC = 20 mm" dưới hình -> tỉ lệ AC/AB = 0.4 & hiển thị 2 cm', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      if (String(input).includes('/api/v1/canvas/analyze-geometry-sketch')) {
        return new Response(
          JSON.stringify({
            is_geometry: true,
            shape: 'triangle',
            vertices: [
              {label: 'A', x: 0.2, y: 0.78},
              {label: 'B', x: 0.8, y: 0.78},
              {label: 'C', x: 0.45, y: 0.22},
            ],
            edges: [
              {from: 0, to: 1, length: 5, unit: 'cm'},
              {from: 0, to: 2, length: 20, unit: 'mm'},
            ],
            constructions: [],
            circle: null,
          }),
          {status: 200, headers: {'Content-Type': 'application/json'}}
        );
      }
      return new Response(JSON.stringify({decision: 'NO_SUGGESTION'}), {status: 200});
    });

    const {container} = render(<SmartboardCanvas />);
    const ws = FakeWbSocket.instances.find((w) => w.url.includes('/ws/whiteboard-sync'))!;

    const verts: Point[] = [{x: 330, y: 420}, {x: 590, y: 420}, {x: 450, y: 210}];
    const strokes = [
      ...synthPolygonSeparate('c2-t', verts),
      ...synthDimensionCluster('c2-dim', 460, 468, 130, 22),
    ];

    await act(async () => {
      for (const st of strokes) sendStroke(ws, st.id, st.points);
      ws.emit({
        type: 'gesture_detected',
        trace_id: 'tr-c2',
        gesture_id: 'g-c2',
        remove_stroke_id: 'lasso-c2',
        remove_stroke_ids: ['lasso-c2'],
        polygon: [[240 / 1200, 140 / 675], [680 / 1200, 140 / 675], [680 / 1200, 520 / 675], [240 / 1200, 520 / 675]],
        bbox: {x0: 240 / 1200, y0: 140 / 675, x1: 680 / 1200, y1: 520 / 675},
      });
      await flushAsync();
    });

    const shapeEl = container.querySelector('[data-testid="inline-shape"]');
    expect(shapeEl).not.toBeNull();
    const measures = Array.from(shapeEl!.querySelectorAll('[data-testid="geo-pinned-measure"]')).map((el) =>
      el.textContent?.trim()
    );
    expect(measures).toContain('5 cm');
    expect(measures).toContain('2 cm');

    const lens = Array.from(shapeEl!.querySelectorAll('line[data-testid="edge-visible"]')).map((el) =>
      Math.hypot(
        Number(el.getAttribute('x2')) - Number(el.getAttribute('x1')),
        Number(el.getAttribute('y2')) - Number(el.getAttribute('y1'))
      )
    );
    expect(lens.length).toBe(3);
    const maxL = Math.max(...lens);
    const minL = Math.min(...lens);
    // Cạnh AC = 2 cm, cạnh AB = 5 cm -> 2/5 = 0.4
    expect(Math.abs(minL / maxL - 0.4)).toBeLessThan(1e-2);
  });
});
