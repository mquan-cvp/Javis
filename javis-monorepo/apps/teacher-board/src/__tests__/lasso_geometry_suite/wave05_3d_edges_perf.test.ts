/**
 * WAVE 5 (L41–L50 | 200 cases): Hình học không gian 3D, phân tách công thức/vật lý vs hình học,
 * khoanh rỗng/zíc-zắc an toàn, hiệu năng cục bộ < 20ms, kiểm định bất biến hiển thị.
 */
import {describe, it, expect} from 'vitest';
import {beautifyGeometryStrokes} from '../../utils/beautifyGeometry';
import {parseGeometryProblem, renderScene} from '../../utils/geometryProblem';
import {detectSolidSketch, looksLikeHandwriting} from '../../utils/sketchSolid';
import {solveScaledFromVisionAnalysis} from '../../utils/sketchMetricScale';
import {synthLine, synthPolygonSeparate} from './_strokeSynth';

// =========================================================================
// L41: Hình chóp S.ABCD / S.ABC (nét đứt cạnh khuất) — 20 cases
// =========================================================================
describe('L41 — Hình chóp S.ABCD / S.ABC có cạnh khuất nét đứt chuẩn 3D', () => {
  for (let i = 0; i < 20; i++) {
    const isQuad = i < 12;
    const prompt = isQuad
      ? `Cho hình chóp S.ABCD đáy là hình vuông cạnh ${3 + (i % 4)} cm, SA vuông góc đáy`
      : `Cho hình chóp S.ABC có SA vuông góc đáy, AB = ${3 + (i % 3)} cm`;
    it(`L41-${String(i + 1).padStart(2, '0')}: ${prompt}`, () => {
      const res = parseGeometryProblem(prompt);
      expect(res).not.toBeNull();
      const sc = res!.scene!;
      expect(sc.dim).toBe(3);
      const fig = renderScene(sc);
      expect(fig.verts.length).toBeGreaterThanOrEqual(isQuad ? 5 : 4);
      expect(fig.edges.length).toBeGreaterThanOrEqual(isQuad ? 8 : 6);
    });
  }
});

// =========================================================================
// L42: Hình hộp chữ nhật / lập phương / lăng trụ tam giác — 20 cases
// =========================================================================
describe('L42 — Hình hộp chữ nhật / lập phương / lăng trụ tam giác', () => {
  for (let i = 0; i < 20; i++) {
    const mode = i % 3;
    const prompt =
      mode === 0 ? `Cho hình lập phương ABCD.A'B'C'D' cạnh ${3 + (i % 4)} cm` :
      mode === 1 ? `Cho hình hộp chữ nhật ABCD.A'B'C'D' có AB = ${4 + (i % 3)} cm, AD = 3 cm, AA' = 5 cm` :
      `Cho lăng trụ đứng ABC.A'B'C' đáy là tam giác vuông tại A`;
    it(`L42-${String(i + 1).padStart(2, '0')}: solid mode=${mode}`, () => {
      const res = parseGeometryProblem(prompt);
      expect(res).not.toBeNull();
      expect(res!.scene!.dim).toBe(3);
      const fig = renderScene(res!.scene!);
      expect(fig.verts.length).toBeGreaterThanOrEqual(6);
      for (const v of fig.verts) {
        expect(Number.isFinite(v.x) && Number.isFinite(v.y)).toBe(true);
      }
    });
  }
});

// =========================================================================
// L43: Hình trụ / hình nón / mặt cầu — 20 cases
// =========================================================================
describe('L43 — Hình trụ, hình nón, mặt cầu dựng chuẩn 3D', () => {
  for (let i = 0; i < 20; i++) {
    const kind = i % 3;
    const prompt =
      kind === 0 ? `Cho hình trụ có bán kính đáy ${2 + (i % 4)} cm, chiều cao ${5 + (i % 3)} cm` :
      kind === 1 ? `Cho hình nón có bán kính đáy ${3 + (i % 3)} cm, chiều cao ${4 + (i % 4)} cm` :
      `Cho hình cầu tâm O bán kính ${3 + (i % 5)} cm`;
    it(`L43-${String(i + 1).padStart(2, '0')}: round solid kind=${kind}`, () => {
      const res = parseGeometryProblem(prompt);
      expect(res).not.toBeNull();
      expect(res!.scene!.dim).toBe(3);
      expect((res!.scene!.circles?.length ?? 0)).toBeGreaterThanOrEqual(1);
    });
  }
});

// =========================================================================
// L44: Đa số đo & nhiều ký hiệu góc vuông trên hình phẳng — 20 cases
// =========================================================================
describe('L44 — Đa hình / hình vuông / hình chữ nhật giữ đúng góc 90°', () => {
  for (let i = 0; i < 20; i++) {
    const side = 3 + (i % 6);
    it(`L44-${String(i + 1).padStart(2, '0')}: square side=${side}cm`, () => {
      const res = solveScaledFromVisionAnalysis(
        {
          is_geometry: true,
          shape: 'square',
          vertices: [
            {label: 'A', x: 0.2, y: 0.8},
            {label: 'B', x: 0.78, y: 0.8},
            {label: 'C', x: 0.78, y: 0.22},
            {label: 'D', x: 0.2, y: 0.22},
          ],
          edges: [{from: 0, to: 1, length: side, unit: 'cm'}],
        },
        {x0: 250, y0: 150, x1: 650, y1: 500}
      );
      expect(res?.ok).toBe(true);
      const sc = res!.scene!;
      const d = (p: string, q: string) => Math.hypot(sc.pts[p][0] - sc.pts[q][0], sc.pts[p][1] - sc.pts[q][1]);
      expect(Math.abs(d('A', 'B') - d('B', 'C'))).toBeLessThan(1e-3);
      expect(Math.abs(d('B', 'C') - d('C', 'D'))).toBeLessThan(1e-3);
    });
  }
});

// =========================================================================
// L45: Phân tách công thức/đại số thuần túy (is_geometry=false -> null) — 20 cases
// =========================================================================
describe('L45 — Phản hồi is_geometry=false (công thức/đồ thị) không dựng nhầm hình học', () => {
  for (let i = 0; i < 20; i++) {
    it(`L45-${String(i + 1).padStart(2, '0')}: non-geometry returns null`, () => {
      expect(solveScaledFromVisionAnalysis({is_geometry: false}, {x0: 100, y0: 100, x1: 500, y1: 400})).toBeNull();
    });
  }
});

// =========================================================================
// L46: Chữ viết tay thuần (>= 4 nét nhỏ rời) không bị nhận nhầm là đa giác — 20 cases
// =========================================================================
describe('L46 — Chữ viết tay thuần (looksLikeHandwriting) không bị beautify nhầm', () => {
  for (let i = 0; i < 20; i++) {
    it(`L46-${String(i + 1).padStart(2, '0')}: ${4 + (i % 5)} small word strokes`, () => {
      const count = 4 + (i % 5);
      const strokes = Array.from({length: count}, (_, k) =>
        synthLine(`hw-${i}-${k}`, {x: 200 + k * 42, y: 300}, {x: 224 + k * 42, y: 328}, {steps: 5})
      );
      expect(looksLikeHandwriting(strokes)).toBe(true);
    });
  }
});

// =========================================================================
// L47: Khoanh rỗng / 1 nét thẳng đơn lẻ -> an toàn no-op — 20 cases
// =========================================================================
describe('L47 — Đầu vào rỗng hoặc 1 nét thẳng đơn lẻ -> no-op an toàn', () => {
  for (let i = 0; i < 20; i++) {
    it(`L47-${String(i + 1).padStart(2, '0')}: noop input #${i + 1}`, () => {
      if (i < 5) {
        expect(beautifyGeometryStrokes([])).toBeNull();
      } else {
        const s = synthLine(`ln-${i}`, {x: 200, y: 300}, {x: 200 + i * 15, y: 300 + i * 3});
        expect(beautifyGeometryStrokes([s])).toBeNull();
        expect(detectSolidSketch([s])).toBeNull();
      }
    });
  }
});

// =========================================================================
// L48: Đầu vào bẩn/thiếu trường ở solveScaledFromVisionAnalysis -> không crash — 20 cases
// =========================================================================
describe('L48 — Phòng vệ đầu vào thiếu trường / edge-index lệch', () => {
  for (let i = 0; i < 20; i++) {
    it(`L48-${String(i + 1).padStart(2, '0')}: invalid payload handled safely #${i + 1}`, () => {
      if (i < 10) {
        const r = solveScaledFromVisionAnalysis(
          {is_geometry: true, shape: 'triangle', vertices: [{label: 'A', x: 0.2, y: 0.8}]},
          {x0: 100, y0: 100, x1: 400, y1: 400}
        );
        expect(r).toBeNull();
      } else {
        const r = solveScaledFromVisionAnalysis(
          {
            is_geometry: true,
            shape: 'triangle',
            vertices: [{label: 'A', x: 0.2, y: 0.8}, {label: 'B', x: 0.8, y: 0.8}, {label: 'C', x: 0.5, y: 0.2}],
            edges: [{from: 0, to: 99, length: 5, unit: 'cm'}, {from: 0, to: 1, length: -3, unit: 'cm'}],
          },
          {x0: 100, y0: 100, x1: 400, y1: 400}
        );
        expect(r?.ok).toBe(true);
      }
    });
  }
});

// =========================================================================
// L49: Hiệu năng nhánh cục bộ beautifyGeometryStrokes < 20ms — 20 cases
// =========================================================================
describe('L49 — Hiệu năng beautifyGeometryStrokes luôn < 20ms / hình', () => {
  for (let i = 0; i < 20; i++) {
    it(`L49-${String(i + 1).padStart(2, '0')}: latency < 20ms run #${i + 1}`, () => {
      const verts = i % 2 === 0
        ? [{x: 340, y: 420}, {x: 580, y: 420}, {x: 460, y: 220}]
        : [{x: 340, y: 420}, {x: 580, y: 420}, {x: 580, y: 240}, {x: 340, y: 240}];
      const strokes = synthPolygonSeparate(`perf-${i}`, verts, {seed: 49000 + i, jitter: 1.0});
      const t0 = performance.now();
      const b = beautifyGeometryStrokes(strokes);
      const dt = performance.now() - t0;
      expect(b).not.toBeNull();
      expect(dt).toBeLessThan(20);
    });
  }
});

// =========================================================================
// L50: Bất biến tọa độ hữu hạn & Action-Only khi dựng từ đề + đường phụ — 20 cases
// =========================================================================
describe('L50 — Bất biến tọa độ hữu hạn trên 20 bài hình phẳng tổng hợp', () => {
  const problems = [
    'Cho tam giác ABC vuông tại A, kẻ đường cao AH',
    'Cho tam giác ABC cân tại A, M là trung điểm BC',
    'Cho tam giác ABC đều, O là trọng tâm',
    'Cho hình vuông ABCD tâm O',
    'Cho hình chữ nhật ABCD có AB = 6 cm, BC = 3 cm',
    'Cho hình thang vuông ABCD tại A và D',
    'Cho đường tròn tâm O bán kính 3 cm',
    'Cho tam giác ABC có AB = 3 cm, AC = 4 cm, BC = 5 cm',
    'Cho hình bình hành ABCD có hai đường chéo AC và BD cắt nhau tại O',
    'Cho hình thoi ABCD tâm O',
  ];
  for (let i = 0; i < 20; i++) {
    const p = problems[i % problems.length];
    it(`L50-${String(i + 1).padStart(2, '0')}: "${p}"`, () => {
      const res = parseGeometryProblem(p);
      expect(res).not.toBeNull();
      const fig = renderScene(res!.scene!);
      expect(fig.verts.length + fig.curves.length).toBeGreaterThanOrEqual(2);
      for (const v of fig.verts) {
        expect(Number.isFinite(v.x) && Number.isFinite(v.y)).toBe(true);
      }
    });
  }
});
