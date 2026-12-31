/**
 * WAVE 1 (L01–L10 | 200 cases): Hình cơ bản, giữ đúng tỉ lệ vẽ tay & nhãn đỉnh.
 */
import {describe, it, expect} from 'vitest';
import type {Point} from '../../utils/lassoGeometry';
import {beautifyGeometryStrokes} from '../../utils/beautifyGeometry';
import {detectCircleSketch, detectPlaneShapeFromStrokes, detectRoundSketch} from '../../utils/sketchSolid';
import {renderScene} from '../../utils/geometryProblem';
import {
  analyzeSketchWithDimensions,
  parseVertexLabelText,
  solveScaledFromVisionAnalysis,
  type VisionGeometrySketchAnalysis,
} from '../../utils/sketchMetricScale';
import {
  euclideanDist,
  rotatePoints,
  synthCircle,
  synthDimensionCluster,
  synthGlyphCluster,
  synthLine,
  synthPolygonOneStroke,
  synthPolygonSeparate,
  synthPolygonTwoStrokes,
} from './_strokeSynth';

const triBase = (cx = 460, cy = 360, w = 220, h = 180): Point[] => [
  {x: cx - w / 2, y: cy + h / 2},
  {x: cx + w / 2, y: cy + h / 2},
  {x: cx, y: cy - h / 2},
];

const triRight = (cx = 460, cy = 360, w = 220, h = 170): Point[] => [
  {x: cx - w / 2, y: cy + h / 2},
  {x: cx + w / 2, y: cy + h / 2},
  {x: cx - w / 2, y: cy - h / 2},
];

const triEq = (cx = 460, cy = 360, side = 220): Point[] => {
  const h = (side * Math.sqrt(3)) / 2;
  return [
    {x: cx - side / 2, y: cy + h / 3},
    {x: cx + side / 2, y: cy + h / 3},
    {x: cx, y: cy - (2 * h) / 3},
  ];
};

const triObtuse = (cx = 460, cy = 360): Point[] => [
  {x: cx - 120, y: cy + 80},
  {x: cx + 130, y: cy + 80},
  {x: cx - 190, y: cy - 60},
];

// =========================================================================
// L01: Tam giác vẽ bằng 1 nét liền (có nhiễu tay) — 20 cases
// =========================================================================
describe('L01 — Tam giác vẽ bằng 1 nét liền (có nhiễu tay)', () => {
  const configs: {name: string; verts: Point[]; jitter: number; bow: number; gap: number; rot: number}[] = [];
  for (let i = 0; i < 20; i++) {
    const mod = i % 5;
    const base =
      mod === 0 ? triBase(460, 360, 210 + (i % 4) * 20, 175) :
      mod === 1 ? triRight(460, 360, 200 + (i % 3) * 25, 165) :
      mod === 2 ? triEq(460, 360, 210 + (i % 3) * 18) :
      mod === 3 ? triObtuse(460, 360) :
      triBase(440 + i * 3, 340, 240, 160);
    const rot = (i * 17) % 180;
    configs.push({
      name: `L01-${String(i + 1).padStart(2, '0')}: 1-stroke triangle mod=${mod} rot=${rot}°`,
      verts: rotatePoints(base, 460, 360, rot),
      jitter: (i % 4) * 0.8,
      bow: (i % 3) * 1.6,
      gap: (i % 3) * 3,
      rot,
    });
  }

  for (const cfg of configs) {
    it(cfg.name, () => {
      const s = synthPolygonOneStroke('t1', cfg.verts, {
        seed: 1000 + cfg.rot,
        jitter: cfg.jitter,
        bow: cfg.bow,
        gapPx: cfg.gap,
      });
      const pl = detectPlaneShapeFromStrokes([s]);
      expect(pl).not.toBeNull();
      expect(pl!.vertices2D.length).toBe(3);
      const b = beautifyGeometryStrokes([s]);
      expect(b).not.toBeNull();
      expect(b!.strokes[0].points.length).toBe(4);
    });
  }
});

// =========================================================================
// L02: Tam giác vẽ bằng 3 nét rời (hở đỉnh / vẽ lố overshoot) — 20 cases
// =========================================================================
describe('L02 — Tam giác vẽ bằng 3 nét rời (hở đỉnh / overshoot)', () => {
  for (let i = 0; i < 20; i++) {
    const id = `L02-${String(i + 1).padStart(2, '0')}`;
    const useTwo = i >= 16;
    const overshoot = 2 + (i % 5) * 2.2;
    const jitter = (i % 3) * 0.9;
    const rot = (i * 23) % 360;
    it(`${id}: ${useTwo ? '2-stroke' : '3-stroke'} overshoot=${overshoot.toFixed(1)}px rot=${rot}°`, () => {
      const base = i % 3 === 0 ? triEq() : i % 3 === 1 ? triRight() : triBase();
      const verts = rotatePoints(base, 460, 360, rot);
      const strokes = useTwo
        ? synthPolygonTwoStrokes(`s-${id}`, verts, {seed: 2000 + i, jitter, bow: 1.5})
        : synthPolygonSeparate(`s-${id}`, verts, {seed: 2000 + i, jitter, overshoot, bow: 1.2});
      const pl = detectPlaneShapeFromStrokes(strokes);
      expect(pl).not.toBeNull();
      expect(pl!.vertices2D.length).toBe(3);
      const b = beautifyGeometryStrokes(strokes);
      expect(b).not.toBeNull();
      expect(b!.replaceIds.size).toBe(strokes.length);
    });
  }
});

// =========================================================================
// L03: Tứ giác chuẩn (vuông, chữ nhật, bình hành, thoi, thang) — 20 cases
// =========================================================================
describe('L03 — Tứ giác chuẩn (vuông, chữ nhật, bình hành, thoi, thang)', () => {
  const quads: {label: string; verts: Point[]; expectKind: string}[] = [
    ...Array.from({length: 4}, (_, k) => ({
      label: `vuông #${k + 1}`,
      verts: [
        {x: 360, y: 440},
        {x: 540 + k * 10, y: 440},
        {x: 540 + k * 10, y: 260 - k * 10},
        {x: 360, y: 260 - k * 10},
      ],
      expectKind: 'square',
    })),
    ...Array.from({length: 4}, (_, k) => ({
      label: `chữ nhật #${k + 1}`,
      verts: [
        {x: 320, y: 420},
        {x: 600 + k * 15, y: 420},
        {x: 600 + k * 15, y: 270 - k * 6},
        {x: 320, y: 270 - k * 6},
      ],
      expectKind: 'rectangle',
    })),
    ...Array.from({length: 4}, (_, k) => ({
      label: `bình hành #${k + 1}`,
      verts: [
        {x: 320, y: 420},
        {x: 560 + k * 10, y: 420},
        {x: 620 + k * 10, y: 270 - k * 5},
        {x: 380, y: 270 - k * 5},
      ],
      expectKind: 'parallelogram',
    })),
    ...Array.from({length: 4}, (_, k) => {
      const rx = 145 + k * 10;
      const ry = 75 + k * 6;
      return {
        label: `thoi #${k + 1}`,
        verts: [
          {x: 460 - rx, y: 350},
          {x: 460, y: 350 + ry},
          {x: 460 + rx, y: 350},
          {x: 460, y: 350 - ry},
        ],
        expectKind: 'rhombus',
      };
    }),
    ...Array.from({length: 4}, (_, k) => ({
      label: `thang #${k + 1}`,
      verts: [
        {x: 320, y: 420},
        {x: 600 + k * 10, y: 420},
        {x: 520 + k * 5, y: 270},
        {x: 390 - k * 5, y: 270},
      ],
      expectKind: 'trapezoid',
    })),
  ];

  quads.forEach((q, i) => {
    it(`L03-${String(i + 1).padStart(2, '0')}: ${q.label}`, () => {
      const strokes = i % 2 === 0
        ? [synthPolygonOneStroke(`q1-${i}`, q.verts, {seed: 3000 + i, jitter: 0.6})]
        : synthPolygonSeparate(`q4-${i}`, q.verts, {seed: 3000 + i, jitter: 0.6, overshoot: 2});
      const pl = detectPlaneShapeFromStrokes(strokes);
      expect(pl).not.toBeNull();
      expect(pl!.vertices2D.length).toBe(4);
      expect(pl!.kind).toBe(q.expectKind);
    });
  });
});

// =========================================================================
// L04: Đường tròn (1 nét kín, hở nhẹ, hơi méo) + bán kính/đường kính/dây — 20 cases
// =========================================================================
describe('L04 — Đường tròn vẽ tay (kín, hở, hơi méo) kèm bán kính/đường kính', () => {
  for (let i = 0; i < 20; i++) {
    const id = `L04-${String(i + 1).padStart(2, '0')}`;
    const r = 65 + (i % 5) * 16;
    const cover = i < 10 ? 360 : 310 + (i % 5) * 9;
    const ellipRatio = i % 4 === 0 ? 1.05 : 1.0;
    it(`${id}: circle r=${r} cover=${cover}° ellip=${ellipRatio}`, () => {
      const c = synthCircle(`c-${i}`, 480, 330, r, r * ellipRatio, {
        seed: 4000 + i,
        jitter: 1.0,
        coverDeg: cover,
        startDeg: i * 19,
      });
      const extra =
        i % 3 === 1
          ? [synthLine(`rad-${i}`, {x: 480, y: 330}, {x: 480 + r, y: 330})]
          : i % 3 === 2
            ? [synthLine(`dia-${i}`, {x: 480 - r, y: 330}, {x: 480 + r, y: 330})]
            : [];
      const all = [c, ...extra];
      const det = detectCircleSketch(all);
      expect(det).not.toBeNull();
      expect(Math.abs(det!.r - r) / r).toBeLessThan(0.12);
      const b = beautifyGeometryStrokes(all);
      expect(b).not.toBeNull();
    });
  }
});

// =========================================================================
// L05: Đa giác lồi 5–6 cạnh & hình elip — 20 cases
// =========================================================================
describe('L05 — Đa giác lồi 5–6 cạnh & hình elip', () => {
  for (let i = 0; i < 20; i++) {
    const id = `L05-${String(i + 1).padStart(2, '0')}`;
    if (i < 12) {
      const sides = i < 6 ? 5 : 6;
      const r = 100 + (i % 4) * 14;
      const verts: Point[] = Array.from({length: sides}, (_, k) => {
        const a = (2 * Math.PI * k) / sides - Math.PI / 2 + (i * 0.12);
        return {x: 480 + Math.cos(a) * r, y: 340 + Math.sin(a) * r};
      });
      it(`${id}: ${sides}-gon regular r=${r}`, () => {
        const s = synthPolygonOneStroke(`p-${i}`, verts, {seed: 5000 + i, jitter: 0.4});
        const pl = detectPlaneShapeFromStrokes([s]);
        expect(pl).not.toBeNull();
        expect(pl!.vertices2D.length).toBe(sides);
      });
    } else {
      const rx = 130 + (i % 4) * 15;
      const ry = 65 + (i % 3) * 12;
      const rot = ((i - 12) * 15 * Math.PI) / 180;
      it(`${id}: ellipse rx=${rx} ry=${ry} rot=${Math.round((rot * 180) / Math.PI)}°`, () => {
        const e = synthCircle(`el-${i}`, 480, 340, rx, ry, {seed: 5500 + i, jitter: 0.8, rotRad: rot});
        const rd = detectRoundSketch([e]);
        expect(rd).not.toBeNull();
        expect(rd!.kind).toBe('ellipse');
      });
    }
  }
});

// =========================================================================
// L06: KHÔNG viết nhãn đỉnh → tuyệt đối KHÔNG tự bịa A, B, C, O — 20 cases
// =========================================================================
describe('L06 — Hình không viết nhãn đỉnh → tuyệt đối không tự bịa A, B, C, O', () => {
  const shapes: VisionGeometrySketchAnalysis['shape'][] = [
    'triangle',
    'triangle_right',
    'triangle_isosceles',
    'triangle_equilateral',
    'rectangle',
    'square',
    'parallelogram',
    'rhombus',
    'trapezoid',
    'circle',
  ];
  for (let i = 0; i < 20; i++) {
    const sh = shapes[i % shapes.length]!;
    it(`L06-${String(i + 1).padStart(2, '0')}: ${sh} không nhãn đỉnh -> hidden all labels`, () => {
      const analysis: VisionGeometrySketchAnalysis =
        sh === 'circle'
          ? {
              is_geometry: true,
              shape: 'circle',
              vertices: [],
              edges: [],
              circle: {center_label: '', radius: 3 + (i % 4), diameter: null, unit: 'cm'},
            }
          : sh === 'triangle' || sh === 'triangle_right' || sh === 'triangle_isosceles' || sh === 'triangle_equilateral'
            ? {
                is_geometry: true,
                shape: sh,
                vertices: [
                  {label: '', x: 0.2, y: 0.8},
                  {label: '', x: 0.8, y: 0.8},
                  {label: '', x: sh === 'triangle_right' ? 0.2 : 0.5, y: 0.2},
                ],
                edges: [{from: 0, to: 1, length: 4 + (i % 3), unit: 'cm'}],
              }
            : {
                is_geometry: true,
                shape: sh,
                vertices: [
                  {label: '', x: 0.2, y: 0.8},
                  {label: '', x: 0.8, y: 0.8},
                  {label: '', x: sh === 'trapezoid' ? 0.68 : 0.8, y: 0.2},
                  {label: '', x: sh === 'trapezoid' ? 0.32 : 0.2, y: 0.2},
                ],
                edges: [{from: 0, to: 1, length: 6, unit: 'cm'}],
              };
      const res = solveScaledFromVisionAnalysis(analysis, {x0: 250, y0: 150, x1: 650, y1: 500});
      expect(res?.ok).toBe(true);
      const fig = renderScene(res!.scene!);
      expect(fig.labels.every((l) => l === '')).toBe(true);
    });
  }
});

// =========================================================================
// L07: CÓ viết nhãn đỉnh → giữ đúng 100% tên đỉnh giáo viên viết — 20 cases
// =========================================================================
describe('L07 — Hình có viết nhãn đỉnh → giữ đúng 100% tên đỉnh', () => {
  const triples = [
    ['A', 'B', 'C'], ['M', 'N', 'P'], ['H', 'G', 'K'], ['D', 'E', 'F'], ['X', 'Y', 'Z'],
    ['P', 'Q', 'R'], ['S', 'A', 'B'], ['I', 'J', 'K'], ['A\'', 'B\'', 'C\''], ['K', 'L', 'M'],
    ['O', 'A', 'B'], ['C', 'B', 'A'], ['N', 'M', 'P'], ['E', 'F', 'G'], ['T', 'U', 'V'],
    ['R', 'S', 'T'], ['B', 'C', 'D'], ['Q', 'R', 'S'], ['A', 'M', 'N'], ['H', 'K', 'L'],
  ];
  triples.forEach((lbls, i) => {
    it(`L07-${String(i + 1).padStart(2, '0')}: giữ đúng bộ nhãn ${lbls.join('')}`, () => {
      for (const l of lbls) expect(parseVertexLabelText(l)).toBe(l);
      const res = solveScaledFromVisionAnalysis(
        {
          is_geometry: true,
          shape: 'triangle',
          vertices: [
            {label: lbls[0], x: 0.2, y: 0.8},
            {label: lbls[1], x: 0.82, y: 0.78},
            {label: lbls[2], x: 0.48, y: 0.2},
          ],
          edges: [{from: 0, to: 1, length: 5, unit: 'cm'}],
        },
        {x0: 250, y0: 150, x1: 650, y1: 500}
      );
      expect(res?.ok).toBe(true);
      const fig = renderScene(res!.scene!);
      for (const l of lbls) {
        expect(fig.labels).toContain(l);
      }
    });
  });
});

// =========================================================================
// L08: Bảo toàn tỉ lệ & kích thước hiển thị (aspect ratio ±15%) — 20 cases
// =========================================================================
describe('L08 — Bảo toàn tỉ lệ & kích thước hiển thị khi chưa ghi số đo', () => {
  for (let i = 0; i < 20; i++) {
    const w = 150 + (i % 5) * 45;
    const h = 110 + (Math.floor(i / 5) % 4) * 38;
    const cx = 480;
    const cy = 340;
    const verts: Point[] = [
      {x: cx - w / 2, y: cy + h / 2},
      {x: cx + w / 2, y: cy + h / 2},
      {x: cx + w / 2, y: cy - h / 2},
      {x: cx - w / 2, y: cy - h / 2},
    ];
    it(`L08-${String(i + 1).padStart(2, '0')}: preserve aspect ratio ${w}×${h}`, () => {
      const s = synthPolygonSeparate(`ar-${i}`, verts, {seed: 8000 + i, jitter: 0.5});
      const b = beautifyGeometryStrokes(s);
      expect(b).not.toBeNull();
      const pts = b!.strokes[0].points;
      const bw = Math.max(...pts.map((p) => p.x)) - Math.min(...pts.map((p) => p.x));
      const bh = Math.max(...pts.map((p) => p.y)) - Math.min(...pts.map((p) => p.y));
      expect(bw).toBeGreaterThan(w * 0.8);
      expect(bh).toBeGreaterThan(h * 0.8);
      expect(Math.abs(bw / bh - w / h) / (w / h)).toBeLessThan(0.15);
    });
  }
});

// =========================================================================
// L09: Chữ cái đỉnh sát góc / sát mép hở vòng khoanh -> phân loại vertex — 20 cases
// =========================================================================
describe('L09 — Nhãn đỉnh nằm sát góc / gần rìa vòng khoanh vẫn tách đúng role=vertex', () => {
  for (let i = 0; i < 20; i++) {
    const angleDeg = i * 18;
    const r = 24 + (i % 3) * 8;
    it(`L09-${String(i + 1).padStart(2, '0')}: glyph tại góc lệch ${angleDeg}° cách đỉnh ${r}px`, () => {
      const tri = synthPolygonSeparate(`vtx-${i}`, triRight(460, 360, 220, 180), {seed: 9000 + i});
      const corner = triRight(460, 360, 220, 180)[i % 3];
      const rad = (angleDeg * Math.PI) / 180;
      const gx = corner.x + Math.cos(rad) * r;
      const gy = corner.y + Math.sin(rad) * r;
      const g = synthGlyphCluster(`g-${i}`, gx, gy, 18);
      const midLbl = synthDimensionCluster(`d-${i}`, 460, 482, 54, 18);
      const analyzed = analyzeSketchWithDimensions([...tri, ...g, ...midLbl]);
      expect(analyzed).not.toBeNull();
      const gCluster = analyzed!.labelClusters.find((c) => c.strokes.some((s) => s.id.startsWith(`g-${i}`)));
      expect(gCluster).toBeDefined();
      expect(gCluster!.role).toBe('vertex');
    });
  }
});

// =========================================================================
// L10: Nét vẽ run mạnh / cạnh vẽ chuẩn -> gộp thành 1 cạnh sạch — 20 cases
// =========================================================================
describe('L10 — Nét vẽ run tay mạnh vẫn nhận đúng số đỉnh và độ dài ổn định', () => {
  for (let i = 0; i < 20; i++) {
    const jitter = 1.2 + (i % 5) * 0.45;
    const bow = 2.0 + (i % 4) * 1.2;
    it(`L10-${String(i + 1).padStart(2, '0')}: jitter=${jitter.toFixed(2)} bow=${bow.toFixed(1)}`, () => {
      const verts = i % 2 === 0 ? triEq(460, 360, 230) : triRight(460, 360, 240, 190);
      const strokes = synthPolygonSeparate(`jb-${i}`, verts, {seed: 10000 + i, jitter, bow, overshoot: 5});
      const b = beautifyGeometryStrokes(strokes);
      expect(b).not.toBeNull();
      const pts = b!.strokes[0].points;
      expect(pts.length).toBe(4);
      expect(euclideanDist(pts[0], pts[3])).toBeLessThan(1e-3);
      for (const p of pts) {
        expect(Number.isFinite(p.x) && Number.isFinite(p.y)).toBe(true);
      }
    });
  }
});
