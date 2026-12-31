/**
 * Bộ sinh nét vẽ tay giả lập (Hand-Drawn Stroke Synthesizer) có seed cố định để tái lập 100%.
 * Mô phỏng sát tay giáo viên viết bảng thật:
 *  - rung nét sinusoidal/Gaussian (jitter)
 *  - cong nhẹ cạnh thẳng (bowing)
 *  - vẽ lố / hơi hụt ở đỉnh (overshoot / undershoot)
 *  - đa kiểu vẽ (1 nét liền, 2 nét, 3+ nét rời)
 *  - ký hiệu góc vuông ∟ (1 nét chữ L / 2 nét ngắn), vạch bằng nhau (|, ||), tâm đường tròn
 *  - nhãn đỉnh & cụm kích thước đặt sát cạnh hoặc thành dòng ở dưới hình
 *  - vòng khoanh 1 nét kín, 1 nét hở (210°–330°), 2 cung rời
 */
import type {Point, Stroke} from '../../utils/lassoGeometry';

export function makeRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s += 0x6d2b79f5;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface SynthOpts {
  seed?: number;
  jitter?: number; // px
  bow?: number; // px max mid-curve deflection
  overshoot?: number; // px extension at endpoints
  color?: string;
  width?: number;
  steps?: number;
}

export function synthLine(
  id: string,
  a: Point,
  b: Point,
  opts: SynthOpts = {}
): Stroke {
  const rng = makeRng(opts.seed ?? 1);
  const jitter = opts.jitter ?? 0;
  const bow = opts.bow ?? 0;
  const overshoot = opts.overshoot ?? 0;
  const steps = opts.steps ?? 16;

  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const L = Math.hypot(dx, dy) || 1;
  const ux = dx / L;
  const uy = dy / L;
  const nx = -uy;
  const ny = ux;

  const ext0 = overshoot ? (rng() - 0.3) * overshoot : 0;
  const ext1 = overshoot ? (rng() - 0.3) * overshoot : 0;
  const sx = a.x - ux * ext0;
  const sy = a.y - uy * ext0;
  const ex = b.x + ux * ext1;
  const ey = b.y + uy * ext1;
  const bowSign = rng() < 0.5 ? -1 : 1;

  const pts: Point[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const arch = Math.sin(Math.PI * t) * bow * bowSign;
    const jx = jitter ? (rng() - 0.5) * 2 * jitter : 0;
    const jy = jitter ? (rng() - 0.5) * 2 * jitter : 0;
    pts.push({
      x: sx + (ex - sx) * t + nx * arch + jx,
      y: sy + (ey - sy) * t + ny * arch + jy,
    });
  }
  return {
    id,
    points: pts,
    color: opts.color ?? '#111827',
    width: opts.width ?? 3,
  };
}

/** Đa giác vẽ bằng N nét rời (mỗi cạnh 1 nét). */
export function synthPolygonSeparate(
  prefix: string,
  verts: Point[],
  opts: SynthOpts = {}
): Stroke[] {
  const baseSeed = opts.seed ?? 100;
  return verts.map((v, i) =>
    synthLine(`${prefix}-e${i}`, v, verts[(i + 1) % verts.length], {
      ...opts,
      seed: baseSeed + i * 37,
    })
  );
}

/** Đa giác vẽ bằng 1 nét liền (có thể hơi hở nhẹ ở điểm đóng). */
export function synthPolygonOneStroke(
  id: string,
  verts: Point[],
  opts: SynthOpts & {gapPx?: number} = {}
): Stroke {
  const rng = makeRng(opts.seed ?? 200);
  const gap = opts.gapPx ?? 0;
  const all: Point[] = [];
  const n = verts.length;
  for (let i = 0; i < n; i++) {
    const a = verts[i];
    const b = verts[(i + 1) % n];
    const seg = synthLine(`${id}-s${i}`, a, b, {
      ...opts,
      seed: (opts.seed ?? 200) + i * 41,
      overshoot: 0,
      steps: 10,
    });
    if (i < n - 1) {
      all.push(...seg.points.slice(0, -1));
    } else {
      if (gap > 0 && seg.points.length >= 3) {
        const last = seg.points[seg.points.length - 1];
        const prev = seg.points[seg.points.length - 2];
        const d = Math.hypot(last.x - prev.x, last.y - prev.y) || 1;
        seg.points[seg.points.length - 1] = {
          x: last.x - ((last.x - prev.x) / d) * Math.min(gap, d * 0.8),
          y: last.y - ((last.y - prev.y) / d) * Math.min(gap, d * 0.8),
        };
      }
      // slight close jitter
      if (opts.jitter) {
        seg.points[seg.points.length - 1].x += (rng() - 0.5) * opts.jitter;
        seg.points[seg.points.length - 1].y += (rng() - 0.5) * opts.jitter;
      }
      all.push(...seg.points);
    }
  }
  return {
    id,
    points: all,
    color: opts.color ?? '#111827',
    width: opts.width ?? 3,
  };
}

/** Đa giác vẽ bằng 2 nét (vd 2 cạnh rồi cạnh còn lại). */
export function synthPolygonTwoStrokes(
  prefix: string,
  verts: Point[],
  opts: SynthOpts = {}
): Stroke[] {
  const split = Math.max(1, Math.floor(verts.length / 2));
  const p1: Point[] = [];
  for (let i = 0; i < split; i++) {
    const s = synthLine(`${prefix}-a${i}`, verts[i], verts[i + 1], {...opts, seed: (opts.seed ?? 300) + i * 19, overshoot: 0});
    p1.push(...(i < split - 1 ? s.points.slice(0, -1) : s.points));
  }
  const p2: Point[] = [];
  for (let i = split; i < verts.length; i++) {
    const s = synthLine(`${prefix}-b${i}`, verts[i], verts[(i + 1) % verts.length], {...opts, seed: (opts.seed ?? 300) + i * 29, overshoot: 0});
    p2.push(...(i < verts.length - 1 ? s.points.slice(0, -1) : s.points));
  }
  return [
    {id: `${prefix}-p1`, points: p1, color: opts.color ?? '#111827', width: opts.width ?? 3},
    {id: `${prefix}-p2`, points: p2, color: opts.color ?? '#111827', width: opts.width ?? 3},
  ];
}

/** Đường tròn / elip vẽ tay (hỗ trợ hở góc `coverDeg` < 360° và méo elip). */
export function synthCircle(
  id: string,
  cx: number,
  cy: number,
  rx: number,
  ry: number = rx,
  opts: SynthOpts & {coverDeg?: number; startDeg?: number; rotRad?: number} = {}
): Stroke {
  const rng = makeRng(opts.seed ?? 400);
  const n = opts.steps ?? 52;
  const cover = (opts.coverDeg ?? 360) * (Math.PI / 180);
  const start = (opts.startDeg ?? 0) * (Math.PI / 180);
  const rot = opts.rotRad ?? 0;
  const co = Math.cos(rot);
  const si = Math.sin(rot);
  const jitter = opts.jitter ?? 0;
  const pts: Point[] = [];
  for (let i = 0; i <= n; i++) {
    const ang = start + (cover * i) / n;
    const u = Math.cos(ang) * rx;
    const v = Math.sin(ang) * ry;
    const wob = jitter ? (rng() - 0.5) * 2 * jitter : 0;
    pts.push({
      x: cx + u * co - v * si + wob,
      y: cy + u * si + v * co + (jitter ? (rng() - 0.5) * 2 * jitter : 0),
    });
  }
  return {
    id,
    points: pts,
    color: opts.color ?? '#111827',
    width: opts.width ?? 3,
  };
}

/** Ký hiệu góc vuông ∟ vẽ tay (1 nét chữ L hoặc 2 nét rời). */
export function synthRightAngleMark(
  prefix: string,
  vertex: Point,
  dirU: Point,
  dirV: Point,
  size = 14,
  oneStroke = true
): Stroke[] {
  const lu = Math.hypot(dirU.x, dirU.y) || 1;
  const lv = Math.hypot(dirV.x, dirV.y) || 1;
  const u = {x: dirU.x / lu, y: dirU.y / lu};
  const v = {x: dirV.x / lv, y: dirV.y / lv};
  const p1 = {x: vertex.x + u.x * size, y: vertex.y + u.y * size};
  const p2 = {x: vertex.x + (u.x + v.x) * size, y: vertex.y + (u.y + v.y) * size};
  const p3 = {x: vertex.x + v.x * size, y: vertex.y + v.y * size};
  if (oneStroke) {
    return [
      {
        id: `${prefix}-ra`,
        points: [p1, p2, p3],
        color: '#111827',
        width: 2.2,
      },
    ];
  }
  return [
    synthLine(`${prefix}-ra1`, p1, p2, {steps: 4, width: 2.2}),
    synthLine(`${prefix}-ra2`, p2, p3, {steps: 4, width: 2.2}),
  ];
}

/** Vạch đánh dấu bằng nhau (|, ||) tại trung điểm cạnh AB. */
export function synthTickMarks(
  prefix: string,
  a: Point,
  b: Point,
  count: 1 | 2 = 1,
  len = 10
): Stroke[] {
  const mx = (a.x + b.x) * 0.5;
  const my = (a.y + b.y) * 0.5;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const L = Math.hypot(dx, dy) || 1;
  const tx = dx / L;
  const ty = dy / L;
  const nx = -ty;
  const ny = tx;
  const out: Stroke[] = [];
  for (let i = 0; i < count; i++) {
    const off = (i - (count - 1) * 0.5) * 5;
    const cx = mx + tx * off;
    const cy = my + ty * off;
    out.push(
      synthLine(
        `${prefix}-tk${i}`,
        {x: cx - nx * len * 0.5, y: cy - ny * len * 0.5},
        {x: cx + nx * len * 0.5, y: cy + ny * len * 0.5},
        {steps: 3, width: 2.2}
      )
    );
  }
  return out;
}

/** Cụm nét chữ nhỏ mô phỏng nhãn đỉnh (A..Z, O', H, E, M...). */
export function synthGlyphCluster(prefix: string, cx: number, cy: number, size = 20): Stroke[] {
  const r = size * 0.45;
  return [
    synthLine(`${prefix}-g0`, {x: cx - r, y: cy + r}, {x: cx, y: cy - r}, {steps: 5, width: 2.4}),
    synthLine(`${prefix}-g1`, {x: cx, y: cy - r}, {x: cx + r, y: cy + r}, {steps: 5, width: 2.4}),
    synthLine(`${prefix}-g2`, {x: cx - r * 0.6, y: cy + r * 0.1}, {x: cx + r * 0.6, y: cy + r * 0.1}, {steps: 4, width: 2.2}),
  ];
}

/** Cụm nét ngang mô phỏng chuỗi kích thước ("5 cm", "AB = 5 cm", "60°") tại tâm (cx, cy). */
export function synthDimensionCluster(
  prefix: string,
  cx: number,
  cy: number,
  widthPx = 68,
  heightPx = 22
): Stroke[] {
  const count = Math.max(2, Math.min(5, Math.round(widthPx / 22)));
  const step = widthPx / count;
  const xStart = cx - widthPx * 0.5;
  const strokes: Stroke[] = [];
  for (let i = 0; i < count; i++) {
    const gx = xStart + step * (i + 0.5);
    const halfH = heightPx * 0.42;
    strokes.push(
      synthLine(`${prefix}-d${i}`, {x: gx - 4, y: cy - halfH}, {x: gx + 4, y: cy + halfH}, {steps: 4, width: 2.2})
    );
  }
  return strokes;
}

/** Vòng khoanh tròn (kín / hở / 2 cung rời) bao quanh một hộp bao pixel bảng. */
export function synthLasso(
  bbox: {x0: number; y0: number; x1: number; y1: number},
  pad = 28,
  coverDeg = 350,
  startDeg = 0
): Point[] {
  const cx = (bbox.x0 + bbox.x1) * 0.5;
  const cy = (bbox.y0 + bbox.y1) * 0.5;
  const rx = (bbox.x1 - bbox.x0) * 0.5 + pad;
  const ry = (bbox.y1 - bbox.y0) * 0.5 + pad;
  const s = synthCircle('lasso', cx, cy, rx, ry, {coverDeg, startDeg, steps: 48});
  return s.points;
}

/** Xoay mảng đỉnh quanh tâm (cx, cy) một góc `deg` độ. */
export function rotatePoints(pts: Point[], cx: number, cy: number, deg: number): Point[] {
  const rad = (deg * Math.PI) / 180;
  const co = Math.cos(rad);
  const si = Math.sin(rad);
  return pts.map((p) => {
    const dx = p.x - cx;
    const dy = p.y - cy;
    return {x: cx + dx * co - dy * si, y: cy + dx * si + dy * co};
  });
}

/** Đo khoảng cách Euclidean pixel của từng cạnh trên scene đã chiếu. */
export function euclideanDist(a: Point, b: Point): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}
