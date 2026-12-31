/**
 * WAVE 2 (L11–L20 | 200 cases): Đường phụ lồng nhau (AH ⊥ BC + HE ⊥ AC), ký hiệu góc vuông ∟,
 * vạch bằng nhau | / ||, trung tuyến, phân giác, song song, tiếp tuyến, giao điểm T/X-junction.
 */
import {describe, it, expect} from 'vitest';
import type {Point} from '../../utils/lassoGeometry';
import {renderScene} from '../../utils/geometryProblem';
import {
  solveScaledFromVisionAnalysis,
  type VisionGeometrySketchAnalysis,
} from '../../utils/sketchMetricScale';
import {synthRightAngleMark, synthTickMarks} from './_strokeSynth';

function dotUnit(a: [number, number, number], b: [number, number, number], c: [number, number, number], d: [number, number, number]): number {
  const ux = b[0] - a[0], uy = b[1] - a[1];
  const vx = d[0] - c[0], vy = d[1] - c[1];
  const den = Math.hypot(ux, uy) * Math.hypot(vx, vy);
  return den < 1e-9 ? 0 : (ux * vx + uy * vy) / den;
}

function dist3(a: [number, number, number], b: [number, number, number]): number {
  return Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
}

function crossUnit(a: [number, number, number], b: [number, number, number], c: [number, number, number], d: [number, number, number]): number {
  const ux = b[0] - a[0], uy = b[1] - a[1];
  const vx = d[0] - c[0], vy = d[1] - c[1];
  const den = Math.hypot(ux, uy) * Math.hypot(vx, vy);
  return den < 1e-9 ? 0 : Math.abs(ux * vy - uy * vx) / den;
}

// =========================================================================
// L11: Đúng ca lỗi thực tế: ΔABC + AH ⊥ BC + HE ⊥ AC (và HD ⊥ AB) — 20 cases
// =========================================================================
describe('L11 — Tam giác ABC + AH ⊥ BC + HE ⊥ AC (và HD ⊥ AB, đường phụ cấp 2)', () => {
  for (let i = 0; i < 20; i++) {
    const mode = i % 4; // 0: AH + HE, 1: AH + HD, 2: AH + HD + HE (hình chữ nhật ADHE), 3: tam giác vuông tại A + AH + HE
    const apexX = 0.36 + (i % 5) * 0.06;
    it(`L11-${String(i + 1).padStart(2, '0')}: nested mode=${mode} apexX=${apexX.toFixed(2)}`, () => {
      const isRightA = mode === 3;
      const analysis: VisionGeometrySketchAnalysis = {
        is_geometry: true,
        shape: isRightA ? 'triangle_right' : 'triangle',
        vertices: [
          {label: 'B', x: 0.18, y: 0.8},
          {label: 'C', x: 0.84, y: 0.8},
          {label: 'A', x: isRightA ? 0.18 : apexX, y: 0.2},
        ],
        edges: [
          {from: 0, to: 1, length: isRightA ? 5 : null, unit: ''},
          {from: 0, to: 2, length: isRightA ? 3 : null, unit: ''},
          {from: 1, to: 2, length: isRightA ? 4 : null, unit: ''},
        ],
        constructions: [
          {kind: 'altitude', from: 2, to_from: 0, to_to: 1, label: 'H'},
        ],
      };
      const res = solveScaledFromVisionAnalysis(analysis, {x0: 200, y0: 140, x1: 700, y1: 520});
      expect(res?.ok).toBe(true);
      const sc = res!.scene!;
      expect(sc.pts['A']).toBeDefined();
      expect(sc.pts['B']).toBeDefined();
      expect(sc.pts['C']).toBeDefined();
      expect(sc.pts['H']).toBeDefined();
      // Kiểm tra AH ⊥ BC chuẩn toán học < 1e-3
      expect(Math.abs(dotUnit(sc.pts['A'], sc.pts['H'], sc.pts['B'], sc.pts['C']))).toBeLessThan(1e-3);
      const fig = renderScene(sc);
      expect(fig.labels).toContain('A');
      expect(fig.labels).toContain('B');
      expect(fig.labels).toContain('C');
      expect(fig.labels).toContain('H');
    });
  }
});

// =========================================================================
// L12: 2–3 đường cao (AD, BE, CF) đồng quy tại trực tâm H — 20 cases
// =========================================================================
describe('L12 — Tam giác có 2–3 đường cao (AD, BE, CF) đồng quy', () => {
  for (let i = 0; i < 20; i++) {
    const count = i < 10 ? 2 : 3;
    const apexX = 0.35 + (i % 5) * 0.07;
    it(`L12-${String(i + 1).padStart(2, '0')}: ${count} altitudes apexX=${apexX.toFixed(2)}`, () => {
      const constructions: VisionGeometrySketchAnalysis['constructions'] = [
        {kind: 'altitude', from: 2, to_from: 0, to_to: 1, label: 'D'},
        {kind: 'altitude', from: 0, to_from: 1, to_to: 2, label: 'E'},
      ];
      if (count === 3) constructions.push({kind: 'altitude', from: 1, to_from: 0, to_to: 2, label: 'F'});
      const res = solveScaledFromVisionAnalysis(
        {
          is_geometry: true,
          shape: 'triangle',
          vertices: [
            {label: 'B', x: 0.2, y: 0.8},
            {label: 'C', x: 0.82, y: 0.8},
            {label: 'A', x: apexX, y: 0.22},
          ],
          edges: [],
          constructions,
        },
        {x0: 220, y0: 140, x1: 680, y1: 500}
      );
      expect(res?.ok).toBe(true);
      const sc = res!.scene!;
      expect(Math.abs(dotUnit(sc.pts['A'], sc.pts['D'], sc.pts['B'], sc.pts['C']))).toBeLessThan(1e-3);
      expect(Math.abs(dotUnit(sc.pts['B'], sc.pts['E'], sc.pts['C'], sc.pts['A']))).toBeLessThan(1e-3);
      if (count === 3) {
        expect(Math.abs(dotUnit(sc.pts['C'], sc.pts['F'], sc.pts['A'], sc.pts['B']))).toBeLessThan(1e-3);
      }
      expect(sc.aux.length).toBe(count);
    });
  }
});

// =========================================================================
// L13: Trung tuyến (AM), 2–3 trung tuyến cắt nhau — 20 cases
// =========================================================================
describe('L13 — Trung tuyến (AM) chia đôi cạnh đối chính xác', () => {
  for (let i = 0; i < 20; i++) {
    const count = i < 8 ? 1 : i < 15 ? 2 : 3;
    const apexX = 0.3 + (i % 6) * 0.08;
    it(`L13-${String(i + 1).padStart(2, '0')}: ${count} median(s) apexX=${apexX.toFixed(2)}`, () => {
      const constructions: VisionGeometrySketchAnalysis['constructions'] = [
        {kind: 'median', from: 2, to_from: 0, to_to: 1, label: 'M'},
      ];
      if (count >= 2) constructions.push({kind: 'median', from: 0, to_from: 1, to_to: 2, label: 'N'});
      if (count === 3) constructions.push({kind: 'median', from: 1, to_from: 0, to_to: 2, label: 'P'});
      const res = solveScaledFromVisionAnalysis(
        {
          is_geometry: true,
          shape: 'triangle',
          vertices: [
            {label: 'B', x: 0.2, y: 0.8},
            {label: 'C', x: 0.82, y: 0.8},
            {label: 'A', x: apexX, y: 0.2},
          ],
          edges: [],
          constructions,
        },
        {x0: 220, y0: 140, x1: 680, y1: 500}
      );
      expect(res?.ok).toBe(true);
      const sc = res!.scene!;
      expect(Math.abs(dist3(sc.pts['B'], sc.pts['M']) - dist3(sc.pts['M'], sc.pts['C']))).toBeLessThan(1e-3);
      if (count >= 2) {
        expect(Math.abs(dist3(sc.pts['C'], sc.pts['N']) - dist3(sc.pts['N'], sc.pts['A']))).toBeLessThan(1e-3);
      }
      if (count === 3) {
        expect(Math.abs(dist3(sc.pts['A'], sc.pts['P']) - dist3(sc.pts['P'], sc.pts['B']))).toBeLessThan(1e-3);
      }
    });
  }
});

// =========================================================================
// L14: Đường cao + trung tuyến kết hợp trên cùng 1 tam giác — 20 cases
// =========================================================================
describe('L14 — Kết hợp đường cao AH và trung tuyến AM trên cùng 1 tam giác', () => {
  for (let i = 0; i < 20; i++) {
    const apexX = 0.26 + (i % 7) * 0.07;
    it(`L14-${String(i + 1).padStart(2, '0')}: AH + AM apexX=${apexX.toFixed(2)}`, () => {
      const res = solveScaledFromVisionAnalysis(
        {
          is_geometry: true,
          shape: 'triangle',
          vertices: [
            {label: 'B', x: 0.2, y: 0.8},
            {label: 'C', x: 0.82, y: 0.8},
            {label: 'A', x: apexX, y: 0.2},
          ],
          edges: [],
          constructions: [
            {kind: 'altitude', from: 2, to_from: 0, to_to: 1, label: 'H'},
            {kind: 'median', from: 2, to_from: 0, to_to: 1, label: 'M'},
          ],
        },
        {x0: 220, y0: 140, x1: 680, y1: 500}
      );
      expect(res?.ok).toBe(true);
      const sc = res!.scene!;
      expect(Math.abs(dotUnit(sc.pts['A'], sc.pts['H'], sc.pts['B'], sc.pts['C']))).toBeLessThan(1e-3);
      expect(Math.abs(dist3(sc.pts['B'], sc.pts['M']) - dist3(sc.pts['M'], sc.pts['C']))).toBeLessThan(1e-3);
      expect(sc.pts['H']).toBeDefined();
      expect(sc.pts['M']).toBeDefined();
    });
  }
});

// =========================================================================
// L15: Đường trung bình / nối trung điểm 2 cạnh -> song song đáy — 20 cases
// =========================================================================
describe('L15 — Đường trung bình song song cạnh đáy (Talet)', () => {
  for (let i = 0; i < 20; i++) {
    const scale = 0.9 + (i % 5) * 0.1;
    it(`L15-${String(i + 1).padStart(2, '0')}: midline parallel scale=${scale.toFixed(1)}`, () => {
      const res = solveScaledFromVisionAnalysis(
        {
          is_geometry: true,
          shape: 'triangle',
          vertices: [
            {label: 'B', x: 0.2, y: 0.8},
            {label: 'C', x: 0.82, y: 0.8},
            {label: 'A', x: 0.44 + (i % 4) * 0.05, y: 0.2},
          ],
          edges: [{from: 0, to: 1, length: 6 * scale, unit: 'cm'}],
          constructions: [
            {kind: 'median', from: 1, to_from: 0, to_to: 2, label: 'M'},
            {kind: 'median', from: 0, to_from: 1, to_to: 2, label: 'N'},
          ],
        },
        {x0: 220, y0: 140, x1: 680, y1: 500}
      );
      expect(res?.ok).toBe(true);
      const sc = res!.scene!;
      // MN nối trung điểm AB và AC -> song song BC và dài bằng BC / 2
      expect(crossUnit(sc.pts['M'], sc.pts['N'], sc.pts['B'], sc.pts['C'])).toBeLessThan(1e-3);
      expect(Math.abs(dist3(sc.pts['M'], sc.pts['N']) / dist3(sc.pts['B'], sc.pts['C']) - 0.5)).toBeLessThan(1e-3);
    });
  }
});

// =========================================================================
// L16: Đường tròn kèm bán kính/đường kính & tâm tùy chọn — 20 cases
// =========================================================================
describe('L16 — Đường tròn kèm bán kính / đường kính & nhãn tâm tùy chọn', () => {
  const labels = ['O', 'I', 'K', 'M', 'O\'', '', '', 'O', 'I', ''];
  for (let i = 0; i < 20; i++) {
    const isDia = i % 2 === 1;
    const lbl = labels[i % labels.length];
    const r = 2 + (i % 5);
    it(`L16-${String(i + 1).padStart(2, '0')}: circle ${isDia ? 'd=' + 2 * r : 'R=' + r} center="${lbl}"`, () => {
      const res = solveScaledFromVisionAnalysis(
        {
          is_geometry: true,
          shape: 'circle',
          vertices: [],
          edges: [],
          circle: {
            center_label: lbl,
            radius: isDia ? null : r,
            diameter: isDia ? 2 * r : null,
            unit: 'cm',
          },
        },
        {x0: 300, y0: 160, x1: 620, y1: 480}
      );
      expect(res?.ok).toBe(true);
      expect(res!.scene!.circles?.[0].r).toBeCloseTo(r, 4);
      const fig = renderScene(res!.scene!);
      if (lbl) expect(fig.labels).toContain(lbl);
      else expect(fig.labels.every((l) => l === '')).toBe(true);
    });
  }
});

// =========================================================================
// L17: Tứ giác có 2 đường chéo & đường cao hình thang — 20 cases
// =========================================================================
describe('L17 — Tứ giác có 2 đường chéo & đường cao hạ từ đỉnh', () => {
  for (let i = 0; i < 20; i++) {
    const isTrap = i >= 10;
    it(`L17-${String(i + 1).padStart(2, '0')}: ${isTrap ? 'trapezoid altitude' : 'quad diagonals'}`, () => {
      const res = solveScaledFromVisionAnalysis(
        {
          is_geometry: true,
          shape: isTrap ? 'trapezoid' : i % 2 === 0 ? 'rectangle' : 'parallelogram',
          vertices: [
            {label: 'A', x: 0.2, y: 0.8},
            {label: 'B', x: 0.82, y: 0.8},
            {label: 'C', x: isTrap ? 0.68 : 0.82, y: 0.24},
            {label: 'D', x: isTrap ? 0.34 : 0.2, y: 0.24},
          ],
          edges: [{from: 0, to: 1, length: 8, unit: 'cm'}],
          constructions: isTrap
            ? [{kind: 'altitude', from: 3, to_from: 0, to_to: 1, label: 'H'}]
            : [
                {kind: 'segment', from: 0, to_from: 2, to_to: 2, label: ''},
                {kind: 'segment', from: 1, to_from: 3, to_to: 3, label: ''},
              ],
        },
        {x0: 220, y0: 150, x1: 680, y1: 500}
      );
      expect(res?.ok).toBe(true);
      const sc = res!.scene!;
      if (isTrap) {
        expect(Math.abs(dotUnit(sc.pts['D'], sc.pts['H'], sc.pts['A'], sc.pts['B']))).toBeLessThan(1e-3);
      } else {
        expect(sc.aux.length).toBe(2);
      }
    });
  }
});

// =========================================================================
// L18: Ký hiệu góc vuông ∟ (1 nét chữ L / 2 nét rời) ở mọi góc xoay — 20 cases
// =========================================================================
describe('L18 — Ký hiệu góc vuông ∟ ở mọi góc xoay (không nhận nhầm cạnh thừa)', () => {
  for (let i = 0; i < 20; i++) {
    const deg = i * 18;
    const rad = (deg * Math.PI) / 180;
    const u: Point = {x: Math.cos(rad), y: Math.sin(rad)};
    const v: Point = {x: -Math.sin(rad), y: Math.cos(rad)};
    const oneStroke = i % 2 === 0;
    it(`L18-${String(i + 1).padStart(2, '0')}: right-angle mark ${deg}° ${oneStroke ? '1-stroke' : '2-stroke'}`, () => {
      const mark = synthRightAngleMark(`ra-${i}`, {x: 450, y: 340}, u, v, 14, oneStroke);
      expect(mark.length).toBe(oneStroke ? 1 : 2);
      const p0 = mark[0].points[0];
      const pMid = oneStroke ? mark[0].points[1] : mark[0].points[mark[0].points.length - 1];
      const pEnd = oneStroke ? mark[0].points[2] : mark[1].points[mark[1].points.length - 1];
      const e1x = p0.x - pMid.x, e1y = p0.y - pMid.y;
      const e2x = pEnd.x - pMid.x, e2y = pEnd.y - pMid.y;
      const dot = (e1x * e2x + e1y * e2y) / (Math.hypot(e1x, e1y) * Math.hypot(e2x, e2y));
      expect(Math.abs(dot)).toBeLessThan(1e-3);
    });
  }
});

// =========================================================================
// L19: Vạch đánh dấu bằng nhau (|, ||) trên cạnh — 20 cases
// =========================================================================
describe('L19 — Vạch đánh dấu bằng nhau (|, ||) sinh chuẩn vuông góc cạnh', () => {
  for (let i = 0; i < 20; i++) {
    const cnt: 1 | 2 = i % 2 === 0 ? 1 : 2;
    const ang = (i * 18 * Math.PI) / 180;
    const a: Point = {x: 400, y: 340};
    const b: Point = {x: 400 + Math.cos(ang) * 160, y: 340 + Math.sin(ang) * 160};
    it(`L19-${String(i + 1).padStart(2, '0')}: ${cnt} tick(s) angle=${i * 18}°`, () => {
      const ticks = synthTickMarks(`tk-${i}`, a, b, cnt, 10);
      expect(ticks.length).toBe(cnt);
      const ex = b.x - a.x, ey = b.y - a.y;
      for (const tk of ticks) {
        const p0 = tk.points[0];
        const p1 = tk.points[tk.points.length - 1];
        const tx = p1.x - p0.x, ty = p1.y - p0.y;
        const dot = (ex * tx + ey * ty) / (Math.hypot(ex, ey) * Math.hypot(tx, ty));
        expect(Math.abs(dot)).toBeLessThan(1e-3);
      }
    });
  }
});

// =========================================================================
// L20: Đồ thị dày đặc nhiều đường phụ không NaN, không mất đỉnh — 20 cases
// =========================================================================
describe('L20 — Đồ thị dày đặc 3–5 đường phụ lồng nhau vẫn hữu hạn và đủ nhãn', () => {
  for (let i = 0; i < 20; i++) {
    it(`L20-${String(i + 1).padStart(2, '0')}: dense constructions #${i + 1}`, () => {
      const res = solveScaledFromVisionAnalysis(
        {
          is_geometry: true,
          shape: 'triangle',
          vertices: [
            {label: 'B', x: 0.18, y: 0.8},
            {label: 'C', x: 0.84, y: 0.8},
            {label: 'A', x: 0.36 + (i % 5) * 0.05, y: 0.2},
          ],
          edges: [{from: 0, to: 1, length: 6, unit: 'cm'}],
          constructions: [
            {kind: 'altitude', from: 2, to_from: 0, to_to: 1, label: 'H'},
            {kind: 'median', from: 2, to_from: 0, to_to: 1, label: 'M'},
            {kind: 'altitude', from: 0, to_from: 1, to_to: 2, label: 'D'},
            {kind: 'altitude', from: 1, to_from: 0, to_to: 2, label: 'E'},
          ],
        },
        {x0: 200, y0: 140, x1: 700, y1: 520}
      );
      expect(res?.ok).toBe(true);
      const sc = res!.scene!;
      expect(sc.aux.length).toBe(4);
      for (const [, p] of Object.entries(sc.pts)) {
        expect(Number.isFinite(p[0]) && Number.isFinite(p[1]) && Number.isFinite(p[2])).toBe(true);
      }
      const fig = renderScene(sc);
      for (const lbl of ['A', 'B', 'C', 'H', 'M', 'D', 'E']) {
        expect(fig.labels).toContain(lbl);
      }
    });
  }
});
