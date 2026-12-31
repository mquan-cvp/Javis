/**
 * Nhận diện hình vẽ tay phác tượng trưng có ghi độ dài cạnh (dưới/bên cạnh các cạnh) trên Bảng trắng
 * và dựng lại hình học sắc nét ĐÚNG TỈ LỆ THẬT trên Bảng thông minh (Metric Geometry Solver).
 *
 * - Thuần tính toán (không phụ thuộc React/DOM) để kiểm thử dễ dàng và dùng chung cho mọi luồng:
 *   1) Tự động sau khi giáo viên dừng tay viết độ dài dưới cạnh hình trên Bảng trắng (`stroke_end`).
 *   2) Khi giáo viên khoanh tròn vùng chứa hình + chữ độ dài (`gesture_detected`).
 *   3) Khi giáo viên viết thêm hoặc sửa độ dài cạnh thứ 2/thứ 3 cạnh một hình đã dựng.
 * - Hỗ trợ đầy đủ 7 đơn vị đo độ dài hệ mét: mm, cm, dm, m, dam, hm, km.
 * - KHÔNG tự bịa nhãn đỉnh (A, B, C, O...) khi giáo viên không viết tên đỉnh (`hiddenLabels`).
 * - Kiểm tra bất đẳng thức tam giác / hình học chặt: từ chối dựng hình vô lý, giữ nguyên trạng thái hợp lệ cũ.
 */
import type {Point, Stroke} from './lassoGeometry';
import {
  convertLengthToCm,
  type GeoCircle,
  type GeoScene,
  type MetricUnit,
} from './geometryProblem';
import {addFoot, addPointOnSegment, addSegment, layoutGeo} from './geoTools';
import {
  buildGraph,
  detectCircleSketch,
  detectPlaneShapeFromStrokes,
  dropFlatCorners,
  frameStrokes,
  looksLikeHandwriting,
  type PlaneShapeKind,
  type SketchPt,
} from './sketchSolid';
import type {V3} from './solids';

export interface ParsedSketchLength {
  value: number;
  unit: MetricUnit;
  valueCm: number;
  /** Đơn vị hiển thị gọn trên nhãn hình: 'km' | 'hm' | 'dam' cho đơn vị lớn, 'cm' cho mm/cm/dm/m, '' khi giáo viên chỉ ghi số trần (3, 4, 5) */
  displayUnit: MetricUnit | '';
  role: 'side' | 'radius' | 'diameter';
  /** Tên đoạn nếu giáo viên ghi rõ (vd "AB = 5 cm"), thường rỗng khi chỉ ghi "5 cm" dưới cạnh */
  namedSegment?: [string, string];
  rawText: string;
}

export interface LabelCluster {
  id: string;
  strokes: Stroke[];
  bbox: {x0: number; y0: number; x1: number; y1: number};
  center: Point;
  /** Cạnh gần nhất (chỉ số 0..n-1 trên đa giác, hoặc 0 cho đường tròn) */
  edgeIndex: number;
  distToEdge: number;
  /** Phân loại hình học: 'vertex' = nhãn đỉnh nằm sát góc (A, B, C), 'edge' = độ dài cạnh nằm gần giữa cạnh */
  role?: 'edge' | 'vertex';
  /** Chỉ số đỉnh gần nhất trong `vertsBoard` (0..n-1) */
  nearestVertexIndex?: number;
}

export type SketchShapeFamily =
  | 'triangle'
  | 'triangle_right'
  | 'triangle_isosceles'
  | 'triangle_equilateral'
  | 'rectangle'
  | 'square'
  | 'parallelogram'
  | 'rhombus'
  | 'trapezoid'
  | 'trapezoid_right'
  | 'trapezoid_isosceles'
  | 'quadrilateral'
  | 'circle';

export interface AnalyzedSketchFrame {
  family: SketchShapeFamily;
  rawPlaneKind?: PlaneShapeKind;
  /** Tọa độ đỉnh theo pixel bảng (y hướng xuống), sắp thứ tự chu trình kín (rỗng với đường tròn) */
  vertsBoard: Point[];
  /** Thông số đường tròn nếu family === 'circle' */
  circle?: {cx: number; cy: number; r: number};
  /** Tâm & đường chéo hình phác (px bảng) */
  center: Point;
  bbox: {x0: number; y0: number; x1: number; y1: number};
  diag: number;
  /** Các nét thuộc khung hình */
  frameStrokes: Stroke[];
  /** Các cụm nhãn chữ nằm sát cạnh/dưới cạnh (chưa chạy OCR) */
  labelClusters: LabelCluster[];
  /** Chỉ số cạnh đáy (để giữ đúng hướng hình phác của giáo viên) */
  baseEdgeIndex: number;
}

export interface EdgeLengthSpec {
  edgeIndex: number;
  parsed: ParsedSketchLength;
}

export interface MetricSolveResult {
  ok: boolean;
  scene?: GeoScene;
  /** Vị trí góc gốc `origin` trên bảng để đặt hình đúng tâm của hình phác gốc */
  origin?: Point;
  /** Mã lỗi khi dữ liệu số đo vi phạm bất đẳng thức hình học */
  error?: 'VIOLATES_TRIANGLE_INEQUALITY' | 'INVALID_TRAPEZOID_SIDES' | 'INVALID_LENGTH' | 'UNSUPPORTED_SHAPE';
  /** Tóm tắt các cạnh đã áp độ dài */
  appliedMeasures?: EdgeLengthSpec[];
}

const dist = (a: Point, b: Point) => Math.hypot(b.x - a.x, b.y - a.y);

function bboxOfPoints(pts: Point[]): {x0: number; y0: number; x1: number; y1: number} {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const p of pts) {
    if (p.x < x0) x0 = p.x;
    if (p.x > x1) x1 = p.x;
    if (p.y < y0) y0 = p.y;
    if (p.y > y1) y1 = p.y;
  }
  return {x0, y0, x1, y1};
}

function bboxOfStrokesLocal(strokes: Stroke[]): {x0: number; y0: number; x1: number; y1: number} {
  return bboxOfPoints(strokes.flatMap((s) => s.points));
}

function distToSegment(p: Point, a: Point, b: Point): {d: number; t: number; proj: Point} {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const l2 = dx * dx + dy * dy;
  if (l2 < 1e-9) return {d: dist(p, a), t: 0, proj: a};
  const rawT = ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2;
  const t = Math.max(0, Math.min(1, rawT));
  const proj = {x: a.x + dx * t, y: a.y + dy * t};
  return {d: dist(p, proj), t: rawT, proj};
}

function segmentsCross(a: Point, b: Point, c: Point, d: Point): boolean {
  const cross = (o: Point, p: Point, q: Point) => (p.x - o.x) * (q.y - o.y) - (p.y - o.y) * (q.x - o.x);
  const d1 = cross(a, b, c);
  const d2 = cross(a, b, d);
  const d3 = cross(c, d, a);
  const d4 = cross(c, d, b);
  return d1 * d2 < 0 && d3 * d4 < 0;
}

function polySignedAreaBoard(verts: Point[]): number {
  // Trong hệ tọa độ bảng (y hướng xuống): diện tích có dấu > 0 ứng với chiều kim đồng hồ trên màn hình
  // (tức ngược chiều kim đồng hồ trong hệ toán y hướng lên).
  let s = 0;
  for (let i = 0; i < verts.length; i++) {
    const a = verts[i];
    const b = verts[(i + 1) % verts.length];
    s += a.x * b.y - b.x * a.y;
  }
  return s * 0.5;
}

function unitDisplayFor(unit: MetricUnit): MetricUnit {
  return unit === 'km' || unit === 'hm' || unit === 'dam' ? unit : 'cm';
}

// ------------------------------------------------------------------ 1. Parser chuỗi độ dài viết tay (7 đơn vị hệ mét + sửa lỗi OCR)

const SPOKEN_OR_OCR_UNITS: [RegExp, MetricUnit][] = [
  [/\b(?:ki[\s-]*l[oô][\s-]*m[eé]t|kilomet|c[aâ]y\s*s[oố]|k\s*m|krn|k\s*rn)\b/giu, 'km'],
  [/\b(?:h[eé]c[\s-]*t[oô][\s-]*m[eé]t|hectomet|h\s*m|hrn|h\s*rn)\b/giu, 'hm'],
  [/\b(?:[đd][eềê][\s-]*ca[\s-]*m[eé]t|decamet|d\s*a\s*m|darn)\b/giu, 'dam'],
  [/\b(?:mi[\s-]*li[\s-]*m[eé]t|milimet|m\s*m|rnm|mrn)\b/giu, 'mm'],
  [/\b(?:x[aă]ng[\s-]*ti[\s-]*m[eé]t|xen[\s-]*ti[\s-]*m[eé]t|centimet|c\s*m|crn|clm)\b/giu, 'cm'],
  [/\b(?:[đd][eề][\s-]*xi[\s-]*m[eé]t|deximet|d\s*m|drn)\b/giu, 'dm'],
  [/\b(?:m[eé]t|met)\b/giu, 'm'],
];

/**
 * Đọc tên đỉnh hình học do giáo viên tự viết ở góc (vd "A", "B", "C", "M", "H", "A'").
 * Chỉ chấp nhận đúng 1 chữ cái in hoa (có thể kèm dấu phẩy `'`).
 */
export function parseVertexLabelText(raw: string): string | null {
  if (!raw || !raw.trim()) return null;
  const cleaned = raw
    .replace(/\\text\{([^}]*)\}/g, '$1')
    .replace(/\\mathrm\{([^}]*)\}/g, '$1')
    .replace(/[\\${}\s]/g, '')
    .replace(/[’′`]/g, "'");
  const m = /^([A-Z]'?)$/.exec(cleaned);
  return m ? m[1] : null;
}

/** Đổi tên đỉnh trong `GeoScene` hai pha (tránh đụng độ khi A↔C) và CHỈ hiện những đỉnh giáo viên thật sự đã viết tên. */
function applyTeacherVertexLabels(
  scene: GeoScene,
  origIndices: number[],
  vertexLabels?: Record<number, string>
): GeoScene {
  if (!vertexLabels || Object.keys(vertexLabels).length === 0) return scene;
  const defaultNames = scene.order;
  const used = new Set<string>();
  const finalNames: string[] = [];
  const hidden: string[] = [];

  for (let i = 0; i < defaultNames.length; i++) {
    const teacherName = vertexLabels[origIndices[i]];
    if (teacherName && !used.has(teacherName)) {
      used.add(teacherName);
      finalNames.push(teacherName);
    } else {
      // Giữ tên nội bộ không trùng và ẩn nó (không tự bịa nhãn đỉnh!)
      let tmp = defaultNames[i];
      if (used.has(tmp)) {
        tmp = `_${i}`;
      }
      used.add(tmp);
      finalNames.push(tmp);
      hidden.push(tmp);
    }
  }

  const mapName = new Map<string, string>();
  defaultNames.forEach((oldN, i) => mapName.set(oldN, finalNames[i]));
  const r = (n: string) => mapName.get(n) ?? n;

  const pts: Record<string, V3> = {};
  const ptPart: Record<string, number> = {};
  for (const oldN of defaultNames) {
    const nn = r(oldN);
    pts[nn] = scene.pts[oldN];
    ptPart[nn] = scene.ptPart[oldN] ?? 0;
  }

  const next: GeoScene = {
    ...scene,
    pts,
    ptPart,
    order: defaultNames.map(r),
    edges: scene.edges.map(([a, b]) => [r(a), r(b)]),
    aux: scene.aux.map(([a, b, p]) => [r(a), r(b), p]),
    marks: scene.marks.map(r),
    polys: scene.polys.map((p) => ({...p, names: p.names.map(r)})),
    ...(scene.measures
      ? {measures: scene.measures.map((m) => ({...m, pts: m.pts.map(r)}))}
      : {}),
  };
  if (hidden.length > 0) next.hiddenLabels = hidden;
  else delete next.hiddenLabels;
  return next;
}

/**
 * Đọc chuỗi độ dài từ chữ viết tay (local OCR hoặc Gemini Vision OCR).
 * Hỗ trợ đủ 7 đơn vị hệ mét (`mm`, `cm`, `dm`, `m`, `dam`, `hm`, `km`),
 * dấu thập phân phẩy/chấm, tiền tố `R =`, `d =`, `AB =`, và lỗi OCR tay phổ biến (`crn`, `rnm`, `S→5`, `l→1`, `O→0`).
 */
export function parseSketchLengthText(raw: string, opts?: {allowUnitless?: boolean}): ParsedSketchLength | null {
  if (!raw || !raw.trim()) return null;
  let text = raw
    .replace(/\\text\{([^}]*)\}/g, '$1')
    .replace(/\\mathrm\{([^}]*)\}/g, '$1')
    .replace(/[\\${}]/g, '')
    .replace(/[–—−]/g, '-')
    .replace(/≈|≃|~|:/g, '=')
    .replace(/\s+/g, ' ')
    .trim();

  if (!text || text.length > 64) return null;

  // Chuẩn hóa các biến thể đơn vị & lỗi OCR (rn → m) ở phần hậu tố đơn vị
  // Xử lý cả trường hợp viết liền không dấu cách sau số: "5crn", "20rnm", "3krn", "4hrn", "2darn", "5drn"
  text = text
    .replace(/([0-9OoIl|SZ,])\s*(?:crn|clm|c\s*m)\b/gi, '$1 cm')
    .replace(/([0-9OoIl|SZ,])\s*(?:rnm|mrn|m\s*m)\b/gi, '$1 mm')
    .replace(/([0-9OoIl|SZ,])\s*(?:drn|d\s*m)\b/gi, '$1 dm')
    .replace(/([0-9OoIl|SZ,])\s*(?:krn|k\s*m)\b/gi, '$1 km')
    .replace(/([0-9OoIl|SZ,])\s*(?:hrn|h\s*m)\b/gi, '$1 hm')
    .replace(/([0-9OoIl|SZ,])\s*(?:darn|d\s*a\s*m)\b/gi, '$1 dam')
    .replace(/([0-9OoIl|SZ,])\s*(mm|cm|dm|dam|hm|km|m)\b/gi, '$1 $2');

  for (const [re, u] of SPOKEN_OR_OCR_UNITS) {
    text = text.replace(re, u);
  }

  // Tách tiền tố vai trò nếu có: "R = 3 cm", "d = 6 cm", "AB = 5 cm", "a = 4 cm"
  let role: 'side' | 'radius' | 'diameter' = 'side';
  let namedSegment: [string, string] | undefined;
  const prefixMatch = /^\s*([A-Za-zđĐ][A-Za-z']?)\s*=\s*(.+)$/u.exec(text);
  let rhs = text;
  if (prefixMatch) {
    const lhs = prefixMatch[1].trim();
    rhs = prefixMatch[2].trim();
    if (/^[Rr]$/.test(lhs)) role = 'radius';
    else if (/^[Dd]$/.test(lhs)) role = 'diameter';
    else if (/^[A-Z]'?[A-Z]'?$/.test(lhs)) {
      const segPts = lhs.match(/[A-Z]'?/g);
      if (segPts && segPts.length === 2) namedSegment = [segPts[0], segPts[1]];
    }
  } else if (/b[aá]n\s*k[ií]nh/iu.test(text)) {
    role = 'radius';
    rhs = text.replace(/.*b[aá]n\s*k[ií]nh\s*(?:b[aằ]ng|=)?\s*/iu, '').trim();
  } else if (/[đd][uư][oờ]ng\s*k[ií]nh/iu.test(text)) {
    role = 'diameter';
    rhs = text.replace(/.*[đd][uư][oờ]ng\s*k[ií]nh\s*(?:b[aằ]ng|=)?\s*/iu, '').trim();
  }

  // Bắt mẫu "<số (có thể dính lỗi OCR chữ giống số)> <đơn vị 7 hệ mét>"
  // Chú ý đặt dam|hm|km trước m để không khớp nhầm chữ m cuối
  const m = /^([0-9OoIl|SZ]+(?:[.,][0-9OoIl|SZ]+)?)\s*(mm|cm|dm|dam|hm|km|m)(?![A-Za-z])$/i.exec(rhs.trim());
  if (m) {
    // Sửa ký tự OCR hay nhầm ở phần số (chỉ khi đã chắc chắn đi kèm đơn vị đo hợp lệ)
    const rawNumToken = m[1]
      .replace(/[Oo]/g, '0')
      .replace(/[Il|]/g, '1')
      .replace(/Z/g, '2')
      .replace(/S/g, '5')
      .replace(',', '.');

    const value = Number(rawNumToken);
    if (!Number.isFinite(value) || value <= 0 || value > 1e7) return null;

    const unit = m[2].toLowerCase() as MetricUnit;
    const valueCm = convertLengthToCm(value, unit);
    if (!Number.isFinite(valueCm) || valueCm <= 0) return null;

    return {
      value,
      unit,
      valueCm,
      displayUnit: unitDisplayFor(unit),
      role,
      ...(namedSegment ? {namedSegment} : {}),
      rawText: raw.trim(),
    };
  }

  // Cho phép số dương trần không kèm đơn vị (vd thầy cô viết "3", "4", "5", "2,5" ngay dưới cạnh hình)
  if (opts?.allowUnitless) {
    const bare = /^(\d+(?:[.,]\d+)?)$/.exec(rhs.trim());
    if (bare) {
      const value = Number(bare[1].replace(',', '.'));
      if (Number.isFinite(value) && value > 0 && value <= 1e6) {
        return {
          value,
          unit: 'cm',
          valueCm: value,
          displayUnit: '',
          role,
          ...(namedSegment ? {namedSegment} : {}),
          rawText: raw.trim(),
        };
      }
    }
  }

  return null;
}

// ------------------------------------------------------------------ 2. Tách khung hình phác & cụm nhãn chữ cạnh các cạnh

/** Trích các đỉnh đa giác theo tọa độ bảng gốc (y hướng xuống) từ các nét khung. */
function extractPolygonBoardVertices(frame: Stroke[]): Point[] | null {
  const built = buildGraph(frame, 3);
  if (!built) return null;
  const {graph: g, D} = built;
  if (g.verts.length < 3 || g.verts.length > 8 || g.edges.length !== g.verts.length) return null;
  const deg = new Array<number>(g.verts.length).fill(0);
  for (const [a, b] of g.edges) {
    deg[a]++;
    deg[b]++;
  }
  if (!deg.every((d) => d === 2)) return null;

  const cx0 = g.verts.reduce((s, p) => s + p.x, 0) / g.verts.length;
  const cy0 = g.verts.reduce((s, p) => s + p.y, 0) / g.verts.length;
  // Sắp xếp theo ngược chiều kim đồng hồ trong hệ toán (y hướng lên), khớp đúng thứ tự của detectPlaneShapeFromStrokes
  const ordered: SketchPt[] = [...g.verts].sort(
    (a, b) => Math.atan2(-(a.y - cy0), a.x - cx0) - Math.atan2(-(b.y - cy0), b.x - cx0)
  );
  dropFlatCorners(ordered, 155);
  if (ordered.length < 3 || ordered.length > 4) return null;

  // Kiểm tra diện tích không suy biến
  const area = Math.abs(polySignedAreaBoard(ordered));
  if (area < 0.06 * D * D) return null;
  return ordered.map((p) => ({x: p.x, y: p.y}));
}

/** Tìm cạnh đáy (nằm ngang nhất ở nửa dưới hình) để giữ hướng hình quen thuộc với học sinh. */
function pickBaseEdgeIndex(verts: Point[]): number {
  const n = verts.length;
  let bestIdx = 0;
  let bestScore = -Infinity;
  for (let i = 0; i < n; i++) {
    const a = verts[i];
    const b = verts[(i + 1) % n];
    const dx = Math.abs(b.x - a.x);
    const dy = Math.abs(b.y - a.y);
    const len = Math.hypot(dx, dy) || 1;
    const horiz = dx / len; // 1 = nằm ngang hoàn hảo
    const midY = (a.y + b.y) * 0.5; // y lớn hơn = nằm thấp hơn trên bảng
    const score = horiz * 220 + midY * 0.45 + len * 0.05;
    if (score > bestScore) {
      bestScore = score;
      bestIdx = i;
    }
  }
  return bestIdx;
}

/** Phân loại chi tiết dáng hình phác (giữ thông tin hình thang vuông/cân, tam giác vuông/cân/đều...). */
function classifySketchFamily(verts: Point[], rawKind: PlaneShapeKind): SketchShapeFamily {
  const n = verts.length;
  if (n === 3) {
    if (rawKind === 'triangle_equilateral') return 'triangle_equilateral';
    if (rawKind === 'triangle_right') return 'triangle_right';
    if (rawKind === 'triangle_isosceles') return 'triangle_isosceles';
    return 'triangle';
  }
  if (rawKind === 'square') return 'square';
  if (rawKind === 'rectangle') return 'rectangle';
  if (rawKind === 'rhombus') return 'rhombus';
  if (rawKind === 'parallelogram') return 'parallelogram';
  if (rawKind === 'trapezoid') {
    // Kiểm tra hình thang vuông (có ≥ 2 góc kề ~90°) hoặc hình thang cân (2 cạnh bên gần bằng nhau)
    const angles: number[] = [];
    const sides: number[] = [];
    for (let i = 0; i < 4; i++) {
      const prv = verts[(i + 3) % 4];
      const cur = verts[i];
      const nxt = verts[(i + 1) % 4];
      sides.push(dist(cur, nxt));
      const v1 = {x: prv.x - cur.x, y: prv.y - cur.y};
      const v2 = {x: nxt.x - cur.x, y: nxt.y - cur.y};
      const c = (v1.x * v2.x + v1.y * v2.y) / ((Math.hypot(v1.x, v1.y) * Math.hypot(v2.x, v2.y)) || 1);
      angles.push((Math.acos(Math.max(-1, Math.min(1, c))) * 180) / Math.PI);
    }
    const rightCount = angles.filter((a) => Math.abs(a - 90) <= 13).length;
    if (rightCount >= 2) return 'trapezoid_right';
    // Tìm cặp cạnh song song, kiểm tra 2 cạnh bên có bằng nhau không
    const par = (i: number, j: number) => {
      const a = verts[i];
      const b = verts[(i + 1) % 4];
      const c = verts[j];
      const d = verts[(j + 1) % 4];
      const ux = b.x - a.x;
      const uy = b.y - a.y;
      const vx = d.x - c.x;
      const vy = d.y - c.y;
      return Math.abs(ux * vy - uy * vx) / ((Math.hypot(ux, uy) * Math.hypot(vx, vy)) || 1) < 0.17;
    };
    const legA = par(0, 2) ? sides[1] : sides[0];
    const legB = par(0, 2) ? sides[3] : sides[2];
    if (Math.abs(legA - legB) / Math.max(legA, legB, 1) <= 0.14) return 'trapezoid_isosceles';
    return 'trapezoid';
  }
  return 'quadrilateral';
}

/**
 * Gom các nét chữ viết tay nằm xung quanh khung hình thành từng cụm nhãn độ dài (mỗi cụm = 1 nhãn như "5 cm", "20 mm").
 * Không gộp 2 nét nếu đoạn nối tâm của chúng cắt ngang qua một cạnh của đa giác.
 */
function clusterAnnotationStrokes(
  annotations: Stroke[],
  vertsBoard: Point[],
  circle: {cx: number; cy: number; r: number} | undefined,
  diag: number
): LabelCluster[] {
  if (annotations.length === 0) return [];
  const items = annotations.map((s) => {
    const b = bboxOfPoints(s.points);
    const w = Math.max(1, b.x1 - b.x0);
    const h = Math.max(1, b.y1 - b.y0);
    return {
      stroke: s,
      b,
      w,
      h,
      cx: (b.x0 + b.x1) * 0.5,
      cy: (b.y0 + b.y1) * 0.5,
    };
  });

  const crossesFrameEdge = (p: Point, q: Point): boolean => {
    if (vertsBoard.length >= 3) {
      for (let i = 0; i < vertsBoard.length; i++) {
        if (segmentsCross(p, q, vertsBoard[i], vertsBoard[(i + 1) % vertsBoard.length])) return true;
      }
    }
    return false;
  };

  const parent = items.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  const union = (i: number, j: number) => {
    const ri = find(i);
    const rj = find(j);
    if (ri !== rj) parent[ri] = rj;
  };

  for (let i = 0; i < items.length; i++) {
    for (let j = i + 1; j < items.length; j++) {
      const a = items[i];
      const b = items[j];
      const maxH = Math.max(a.h, b.h, 14);
      // Khoảng cách ngang giữa 2 hộp bao
      const gapX = Math.max(0, Math.max(a.b.x0 - b.b.x1, b.b.x0 - a.b.x1));
      const gapY = Math.max(0, Math.max(a.b.y0 - b.b.y1, b.b.y0 - a.b.y1));
      const yOverlap = Math.min(a.b.y1, b.b.y1) - Math.max(a.b.y0, b.b.y0);
      const sameLine = yOverlap >= -Math.min(12, maxH * 0.45) && Math.abs(a.cy - b.cy) <= Math.max(24, maxH * 1.1);
      const nearX = gapX <= Math.max(34, Math.min(64, maxH * 1.85));
      const stackedPart = gapX <= 14 && gapY <= Math.max(18, maxH * 0.95);
      if ((sameLine && nearX) || stackedPart) {
        if (!crossesFrameEdge({x: a.cx, y: a.cy}, {x: b.cx, y: b.cy})) {
          union(i, j);
        }
      }
    }
  }

  const groups = new Map<number, typeof items>();
  items.forEach((it, i) => {
    const r = find(i);
    const arr = groups.get(r) ?? [];
    arr.push(it);
    groups.set(r, arr);
  });

  const maxAttachDist = Math.max(95, 0.48 * diag);
  const clusters: LabelCluster[] = [];
  let cid = 0;

  for (const grp of groups.values()) {
    const strokes = grp.map((g) => g.stroke);
    const bbox = bboxOfStrokesLocal(strokes);
    const center = {x: (bbox.x0 + bbox.x1) * 0.5, y: (bbox.y0 + bbox.y1) * 0.5};

    if (circle) {
      const dc = Math.abs(Math.hypot(center.x - circle.cx, center.y - circle.cy) - circle.r);
      const toCenter = Math.hypot(center.x - circle.cx, center.y - circle.cy);
      const bestD = Math.min(dc, toCenter);
      if (bestD <= maxAttachDist) {
        clusters.push({
          id: `lbl-${cid++}`,
          strokes,
          bbox,
          center,
          edgeIndex: 0,
          distToEdge: bestD,
        });
      }
      continue;
    }

    // Tìm cạnh gần nhất trên đa giác (ưu tiên cụm có hình chiếu nằm gần đoạn cạnh và phía ngoài cạnh)
    const n = vertsBoard.length;
    const polyCenter = {
      x: vertsBoard.reduce((s, p) => s + p.x, 0) / n,
      y: vertsBoard.reduce((s, p) => s + p.y, 0) / n,
    };
    let bestEdge = -1;
    let bestScore = Infinity;
    let bestDist = Infinity;
    let bestT = 0.5;
    let bestMidDist = Infinity;

    for (let ei = 0; ei < n; ei++) {
      const A = vertsBoard[ei];
      const B = vertsBoard[(ei + 1) % n];
      const seg = distToSegment(center, A, B);
      const mid = {x: (A.x + B.x) * 0.5, y: (A.y + B.y) * 0.5};
      const outDx = mid.x - polyCenter.x;
      const outDy = mid.y - polyCenter.y;
      const outLen = Math.hypot(outDx, outDy) || 1;
      const dotOut = ((center.x - mid.x) * outDx + (center.y - mid.y) * outDy) / outLen;
      // Thưởng nhẹ cho nhãn nằm phía ngoài cạnh (thầy cô hay ghi dưới cạnh đáy hoặc ngoài cạnh bên)
      const outsideBonus = dotOut >= -10 ? 0 : 18;
      // Phạt nếu hình chiếu lệch ra quá xa đầu mút đoạn
      const projPenalty = seg.t < -0.25 || seg.t > 1.25 ? 35 : 0;
      const score = seg.d + outsideBonus + projPenalty;
      if (score < bestScore) {
        bestScore = score;
        bestEdge = ei;
        bestDist = seg.d;
        bestT = seg.t;
        bestMidDist = dist(center, mid);
      }
    }

    if (bestEdge >= 0 && bestDist <= maxAttachDist) {
      let minVertDist = Infinity;
      let nearestVertexIndex = 0;
      for (let vi = 0; vi < vertsBoard.length; vi++) {
        const dv = dist(center, vertsBoard[vi]);
        if (dv < minVertDist) {
          minVertDist = dv;
          nearestVertexIndex = vi;
        }
      }
      const isVertexLabel =
        bestT < 0.14 ||
        bestT > 0.86 ||
        (minVertDist < bestMidDist * 0.88 && minVertDist < diag * 0.34);
      clusters.push({
        id: `lbl-${cid++}`,
        strokes,
        bbox,
        center,
        edgeIndex: bestEdge,
        distToEdge: bestDist,
        role: isVertexLabel ? 'vertex' : 'edge',
        nearestVertexIndex,
      });
    }
  }

  return clusters;
}

/**
 * Phân tích cụm nét vẽ tay xem có chứa **Khung hình học + Nhãn chữ viết sát cạnh** hay không.
 * Trả `null` nếu không phải hình phác có ghi nhãn bên cạnh (vd công thức, chữ viết thuần, hoặc hình trơn không có nhãn).
 */
export function analyzeSketchWithDimensions(ink: Stroke[]): AnalyzedSketchFrame | null {
  if (ink.length < 2 || looksLikeHandwriting(ink)) return null;
  const shapeInk = frameStrokes(ink, 0.28);
  if (shapeInk.length === 0 || shapeInk.length === ink.length) return null; // không có nét nhãn phụ nào

  const frameIds = new Set(shapeInk.map((s) => s.id));
  const annotations = ink.filter((s) => !frameIds.has(s.id));
  if (annotations.length === 0) return null;

  // 1) Thử Đường tròn trước
  const circ = detectCircleSketch(shapeInk);
  if (circ && circ.r >= 38) {
    // Tách nét đường tròn (và bán kính/đường kính thẳng chạm tâm) khỏi nét chữ bên trong/dưới đường tròn
    const circleIdSet = new Set(circ.circle.map((i) => shapeInk[i]?.id).filter(Boolean));
    const finalFrame: Stroke[] = [];
    const extraAnn: Stroke[] = [...annotations];
    for (const s of shapeInk) {
      if (circleIdSet.has(s.id)) {
        finalFrame.push(s);
        continue;
      }
      // Nét thẳng nối tâm/viền → bán kính/đường kính thuộc khung
      const pts = s.points;
      const chord = pts.length >= 2 ? dist(pts[0], pts[pts.length - 1]) : 0;
      let pl = 0;
      for (let k = 1; k < pts.length; k++) pl += dist(pts[k - 1], pts[k]);
      const isRadialLine = chord >= circ.r * 0.45 && pl <= chord * 1.18;
      if (isRadialLine) finalFrame.push(s);
      else extraAnn.push(s);
    }
    const bbox = {x0: circ.cx - circ.r, y0: circ.cy - circ.r, x1: circ.cx + circ.r, y1: circ.cy + circ.r};
    const diag = 2 * circ.r;
    const clusters = clusterAnnotationStrokes(extraAnn, [], {cx: circ.cx, cy: circ.cy, r: circ.r}, diag);
    if (clusters.length === 0) return null;
    return {
      family: 'circle',
      vertsBoard: [],
      circle: {cx: circ.cx, cy: circ.cy, r: circ.r},
      center: {x: circ.cx, y: circ.cy},
      bbox,
      diag,
      frameStrokes: finalFrame,
      labelClusters: clusters,
      baseEdgeIndex: 0,
    };
  }

  // 2) Thử Đa giác phẳng (tam giác, tứ giác)
  if (shapeInk.length >= 1 && shapeInk.length <= 8) {
    const plane = detectPlaneShapeFromStrokes(shapeInk);
    if (!plane || plane.confidence < 0.75) return null;
    const vertsBoard = extractPolygonBoardVertices(shapeInk);
    if (!vertsBoard || (vertsBoard.length !== 3 && vertsBoard.length !== 4)) return null;

    const bbox = bboxOfPoints(vertsBoard);
    const diag = Math.hypot(bbox.x1 - bbox.x0, bbox.y1 - bbox.y0);
    if (diag < 60) return null;

    const clusters = clusterAnnotationStrokes(annotations, vertsBoard, undefined, diag);
    if (clusters.length === 0) return null;

    const center = {
      x: vertsBoard.reduce((s, p) => s + p.x, 0) / vertsBoard.length,
      y: vertsBoard.reduce((s, p) => s + p.y, 0) / vertsBoard.length,
    };

    return {
      family: classifySketchFamily(vertsBoard, plane.kind),
      rawPlaneKind: plane.kind,
      vertsBoard,
      center,
      bbox,
      diag,
      frameStrokes: shapeInk,
      labelClusters: clusters,
      baseEdgeIndex: pickBaseEdgeIndex(vertsBoard),
    };
  }

  return null;
}

// ------------------------------------------------------------------ 3. Bộ giải tọa độ ĐÚNG TỈ LỆ THẬT (Metric Geometry Solver)

function angleAtVertexDeg(verts: Point[], i: number): number {
  const n = verts.length;
  const prv = verts[(i - 1 + n) % n];
  const cur = verts[i];
  const nxt = verts[(i + 1) % n];
  const u = {x: prv.x - cur.x, y: prv.y - cur.y};
  const v = {x: nxt.x - cur.x, y: nxt.y - cur.y};
  const c = (u.x * v.x + u.y * v.y) / ((Math.hypot(u.x, u.y) * Math.hypot(v.x, v.y)) || 1);
  return (Math.acos(Math.max(-1, Math.min(1, c))) * 180) / Math.PI;
}

function computeView2D(coordsMathCm: [number, number][], targetPx = 260): {k: number; bx: number; by: number} {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const [x, y] of coordsMathCm) {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  const spanX = Math.max(maxX - minX, 1e-6);
  const spanY = Math.max(maxY - minY, 1e-6);
  const maxSpan = Math.max(spanX, spanY);
  const k = targetPx / maxSpan;
  return {k, bx: minX, by: -maxY};
}

function buildPolygonScene(
  coordsMathCm: [number, number][],
  title: string,
  measures: {kind: 'dist'; pts: string[]; unit: MetricUnit | ''; valueCm: number}[],
  showLabels = false,
  targetPx = 260
): GeoScene {
  const names = 'ABCDEFGH'.slice(0, coordsMathCm.length).split('');
  const pts: Record<string, V3> = {};
  const ptPart: Record<string, number> = {};
  coordsMathCm.forEach(([x, y], i) => {
    pts[names[i]] = [Number(x.toFixed(6)), Number(y.toFixed(6)), 0];
    ptPart[names[i]] = 0;
  });
  const edges: [string, string][] = names.map((nm, i) => [nm, names[(i + 1) % names.length]]);
  return {
    dim: 2,
    rigid: true,
    title,
    pts,
    order: [...names],
    edges,
    aux: [],
    faces: [],
    marks: [],
    polys: [{names: [...names], part: 0}],
    parts: [{label: 'Hình', text: title}],
    ptPart,
    merged: {},
    mergedPart: {},
    view: computeView2D(coordsMathCm, targetPx),
    notes: [],
    ignored: [],
    circles: [],
    sections: [],
    defs: {},
    measures,
    ...(showLabels ? {} : {hiddenLabels: [...names]}),
  };
}

function buildCircleScene(
  radiusCm: number,
  displayUnit: MetricUnit | '',
  role: 'radius' | 'diameter',
  showLabels = false,
  targetPx = 210
): GeoScene {
  const r = Number(radiusCm.toFixed(6));
  const pts: Record<string, V3> =
    role === 'diameter'
      ? {O: [0, 0, 0], A: [-r, 0, 0], B: [r, 0, 0]}
      : {O: [0, 0, 0], A: [r, 0, 0]};
  const order = role === 'diameter' ? ['O', 'A', 'B'] : ['O', 'A'];
  const ptPart: Record<string, number> = Object.fromEntries(order.map((n) => [n, 0]));
  const aux: [string, string, number][] = role === 'diameter' ? [['A', 'B', 0]] : [['O', 'A', 0]];
  const circle: GeoCircle = {
    center: [0, 0, 0],
    normal: [0, 0, 1],
    r,
    part: 0,
    label: 'Đường tròn',
    of: {f: 'cr', n: ['O']},
  };
  const shownValCm = role === 'diameter' ? 2 * r : r;
  return {
    dim: 2,
    rigid: true,
    title: 'Đường tròn',
    pts,
    order,
    edges: [],
    aux,
    faces: [],
    marks: ['O'],
    polys: [],
    circles: [circle],
    sections: [],
    defs: {},
    parts: [{label: 'Hình', text: 'Đường tròn'}],
    ptPart,
    merged: {},
    mergedPart: {},
    view: computeView2D([[-r, -r], [r, r]], targetPx),
    notes: [],
    ignored: [],
    measures: [
      {
        kind: 'dist',
        pts: role === 'diameter' ? ['A', 'B'] : ['O', 'A'],
        unit: displayUnit,
        valueCm: shownValCm,
      },
    ],
    ...(showLabels ? {} : {hiddenLabels: [...order]}),
  };
}

/** Tính `origin` sao cho tâm của `layoutGeo(scene)` trùng khớp với `targetCenter` và nằm gọn trong bảng `1200 × 675`. */
function centerOriginOnBoard(scene: GeoScene, targetCenter: Point): Point {
  const probe = layoutGeo(scene, scene.parts.length - 1, {x: 0, y: 0});
  const cx = probe.ax + probe.w * 0.5;
  const cy = probe.ay + probe.h * 0.5;
  let ox = targetCenter.x - cx;
  let oy = targetCenter.y - cy;

  const placed = layoutGeo(scene, scene.parts.length - 1, {x: ox, y: oy});
  const padX = 56;
  const padY = 92; // Tránh thanh công cụ "1 / 1" và thanh tiêu đề hình đè ở mép trên bảng
  if (placed.ax < padX) ox += padX - placed.ax;
  if (placed.ax + placed.w > 1200 - padX) ox -= placed.ax + placed.w - (1200 - padX);
  if (placed.ay < padY) oy += padY - placed.ay;
  if (placed.ay + placed.h > 675 - 56) oy -= placed.ay + placed.h - (675 - 56);
  return {x: Math.round(ox), y: Math.round(oy)};
}

/**
 * Giải tọa độ ĐÚNG TỈ LỆ THẬT cho hình phác tượng trưng có gắn số đo cạnh.
 *
 * - Mọi đỉnh được tính chính xác theo đơn vị `cm` và lưu vào `GeoScene.pts`.
 * - Khi vẽ ra pixel (`renderScene` / `layoutGeo`), toàn bộ tỉ số độ dài cạnh pixel
 *   `distPx(edge_i) / distPx(edge_j)` luôn khớp tuyệt đối `valueCm_i / valueCm_j` (sai số `< 1e-6`).
 */
export function solveScaledSketchGeometry(
  analyzed: AnalyzedSketchFrame,
  edgeSpecs: EdgeLengthSpec[],
  opts: {showLabels?: boolean; vertexLabels?: Record<number, string>} = {}
): MetricSolveResult {
  const showLabels = !!opts.showLabels;
  if (edgeSpecs.length === 0) return {ok: false, error: 'INVALID_LENGTH'};

  // Khử trùng cạnh (nếu cùng 1 cạnh có 2 spec → lấy spec sau cùng để hỗ trợ ghi đè nối tiếp)
  const specByEdge = new Map<number, ParsedSketchLength>();
  for (const sp of edgeSpecs) {
    if (!Number.isFinite(sp.parsed.valueCm) || sp.parsed.valueCm <= 0) {
      return {ok: false, error: 'INVALID_LENGTH'};
    }
    specByEdge.set(sp.edgeIndex, sp.parsed);
  }

  // ---- 1. Đường tròn ----
  if (analyzed.family === 'circle') {
    const first = specByEdge.values().next().value as ParsedSketchLength | undefined;
    if (!first) return {ok: false, error: 'INVALID_LENGTH'};
    const radiusCm = first.role === 'diameter' ? first.valueCm * 0.5 : first.valueCm;
    const scene = buildCircleScene(radiusCm, first.displayUnit, first.role === 'diameter' ? 'diameter' : 'radius', showLabels);
    const origin = centerOriginOnBoard(scene, analyzed.center);
    return {
      ok: true,
      scene,
      origin,
      appliedMeasures: [{edgeIndex: 0, parsed: first}],
    };
  }

  const verts = analyzed.vertsBoard;
  const n = verts.length;

  // ---- 2. Tam giác (V = 3) ----
  if (n === 3) {
    // Xoay chỉ số đỉnh sao cho cạnh 0 là cạnh đáy (`baseEdgeIndex`), giữ đúng chiều phác gốc!
    const bIdx = analyzed.baseEdgeIndex % 3;
    const rotVerts = [verts[bIdx], verts[(bIdx + 1) % 3], verts[(bIdx + 2) % 3]];
    // Map lại độ dài cạnh theo chỉ số đã xoay:
    // edge 0 = P0-P1 (đáy), edge 1 = P1-P2, edge 2 = P2-P0
    const lenSpec: (ParsedSketchLength | undefined)[] = [
      specByEdge.get(bIdx),
      specByEdge.get((bIdx + 1) % 3),
      specByEdge.get((bIdx + 2) % 3),
    ];

    // Chiều của cạnh đáy trên bảng: nếu P0 nằm bên phải P1 thì đảo để P0 bên trái → P1 bên phải (chuẩn SGK),
    // đồng thời đổi chỗ edge 1 và edge 2 cho khớp đúng cạnh trái/phải!
    let origIdx: [number, number, number] = [bIdx, (bIdx + 1) % 3, (bIdx + 2) % 3];
    let P0 = rotVerts[0];
    let P1 = rotVerts[1];
    const P2 = rotVerts[2];
    let eBase = lenSpec[0];
    let eRight = lenSpec[1]; // nối P1-P2
    let eLeft = lenSpec[2]; // nối P2-P0
    if (P0.x > P1.x) {
      [P0, P1] = [P1, P0];
      [eRight, eLeft] = [eLeft, eRight];
      origIdx = [origIdx[1], origIdx[0], origIdx[2]];
    }

    // Xác định hướng đỉnh P2 so với cạnh đáy P0→P1 trong hệ tọa độ toán (y hướng lên):
    // Trên bảng y hướng xuống, nên nếu P2 nằm PHÍA TRÊN đường P0-P1 thì (P2.y < midY) → yMath > 0!
    const baseDx = P1.x - P0.x;
    const baseDy = -(P1.y - P0.y); // đổi sang hệ y hướng lên
    const p2Dx = P2.x - P0.x;
    const p2Dy = -(P2.y - P0.y);
    const crossOrig = baseDx * p2Dy - baseDy * p2Dx;
    const ySign = crossOrig >= 0 ? 1 : -1;

    // Đo độ dài & góc phác (tượng trưng) của hình gốc để giữ dáng tự nhiên khi chỉ biết 1 hoặc 2 cạnh
    const sBase = Math.max(1, dist(P0, P1));
    const sRight = Math.max(1, dist(P1, P2));
    const sLeft = Math.max(1, dist(P2, P0));
    const angAt0Deg = angleAtVertexDeg([P0, P1, P2], 0);
    const angAt1Deg = angleAtVertexDeg([P0, P1, P2], 1);
    const angAt2Deg = angleAtVertexDeg([P0, P1, P2], 2);

    const a0 = eBase?.valueCm; // P0-P1
    const a1 = eRight?.valueCm; // P1-P2
    const a2 = eLeft?.valueCm; // P2-P0

    let c0: [number, number] = [0, 0];
    let c1: [number, number] = [1, 0];
    let c2: [number, number] = [0.5, 0.866];
    let title = 'Tam giác';

    const knownCount = [a0, a1, a2].filter((v) => v !== undefined).length;

    if (knownCount === 3) {
      const L0 = a0!;
      const L1 = a1!;
      const L2 = a2!;
      // Kiểm tra bất đẳng thức tam giác chặt
      if (L0 + L1 <= L2 * (1 + 1e-6) || L0 + L2 <= L1 * (1 + 1e-6) || L1 + L2 <= L0 * (1 + 1e-6)) {
        return {ok: false, error: 'VIOLATES_TRIANGLE_INEQUALITY'};
      }
      // Định lý Cosin đặt P0 = (0,0), P1 = (L0, 0)
      const x2 = (L0 * L0 + L2 * L2 - L1 * L1) / (2 * L0);
      const y2Sq = Math.max(0, L2 * L2 - x2 * x2);
      const y2 = ySign * Math.sqrt(y2Sq);
      c0 = [0, 0];
      c1 = [L0, 0];
      c2 = [x2, y2];

      // Phân loại tiêu đề từ số đo thật
      const sorted = [L0, L1, L2].sort((u, v) => u - v);
      if (Math.abs(sorted[0] - sorted[2]) / sorted[2] < 1e-3) title = 'Tam giác đều';
      else if (Math.abs(sorted[0] * sorted[0] + sorted[1] * sorted[1] - sorted[2] * sorted[2]) / (sorted[2] * sorted[2]) < 1e-3)
        title = 'Tam giác vuông';
      else if (Math.abs(sorted[0] - sorted[1]) / sorted[2] < 1e-3 || Math.abs(sorted[1] - sorted[2]) / sorted[2] < 1e-3)
        title = 'Tam giác cân';
    } else if (knownCount === 2) {
      // Hai cạnh biết độ dài gặp nhau tại 1 đỉnh chung: giữ góc xen giữa đẹp/vuông theo hình phác
      const clampDeg = (d: number) => (Math.abs(d - 90) <= 12 ? 90 : Math.max(32, Math.min(132, d)));

      if (a0 !== undefined && a2 !== undefined) {
        // Biết đáy P0-P1 (a0) và cạnh trái P0-P2 (a2), góc tại P0
        const deg = analyzed.family === 'triangle_right' && Math.abs(angAt0Deg - 90) <= 16 ? 90 : clampDeg(angAt0Deg);
        const rad = (deg * Math.PI) / 180;
        c0 = [0, 0];
        c1 = [a0, 0];
        c2 = [a2 * Math.cos(rad), ySign * a2 * Math.sin(rad)];
        if (deg === 90) title = 'Tam giác vuông';
      } else if (a0 !== undefined && a1 !== undefined) {
        // Biết đáy P0-P1 (a0) và cạnh phải P1-P2 (a1), góc tại P1
        const deg = analyzed.family === 'triangle_right' && Math.abs(angAt1Deg - 90) <= 16 ? 90 : clampDeg(angAt1Deg);
        const rad = (deg * Math.PI) / 180;
        c0 = [0, 0];
        c1 = [a0, 0];
        c2 = [a0 - a1 * Math.cos(rad), ySign * a1 * Math.sin(rad)];
        if (deg === 90) title = 'Tam giác vuông';
      } else {
        // Biết cạnh trái P0-P2 (a2) và cạnh phải P1-P2 (a1), góc tại đỉnh P2
        const deg = analyzed.family === 'triangle_right' && Math.abs(angAt2Deg - 90) <= 16 ? 90 : clampDeg(angAt2Deg);
        const rad = (deg * Math.PI) / 180;
        const L0 = Math.sqrt(a1! * a1! + a2! * a2! - 2 * a1! * a2! * Math.cos(rad));
        const x2 = (L0 * L0 + a2! * a2! - a1! * a1!) / (2 * L0);
        const y2 = ySign * Math.sqrt(Math.max(0, a2! * a2! - x2 * x2));
        c0 = [0, 0];
        c1 = [L0, 0];
        c2 = [x2, y2];
        if (deg === 90) title = 'Tam giác vuông';
      }
    } else {
      // Biết 1 cạnh: scale toàn bộ hình phác đã nắn đẹp theo đúng cạnh đó
      const knownEdge = a0 !== undefined ? 0 : a1 !== undefined ? 1 : 2;
      const targetLen = (knownEdge === 0 ? a0 : knownEdge === 1 ? a1 : a2)!;
      if (analyzed.family === 'triangle_equilateral') {
        c0 = [0, 0];
        c1 = [targetLen, 0];
        c2 = [targetLen * 0.5, ySign * targetLen * Math.sqrt(3) * 0.5];
        title = 'Tam giác đều';
      } else {
        const refPx = knownEdge === 0 ? sBase : knownEdge === 1 ? sRight : sLeft;
        const k = targetLen / refPx;
        const L0 = sBase * k;
        const L1 = sRight * k;
        const L2 = sLeft * k;
        // Nắn góc vuông nếu phác vuông
        if (analyzed.family === 'triangle_right' && Math.abs(angAt0Deg - 90) <= 12) {
          c0 = [0, 0];
          c1 = [L0, 0];
          c2 = [0, ySign * L2];
          title = 'Tam giác vuông';
        } else if (analyzed.family === 'triangle_right' && Math.abs(angAt1Deg - 90) <= 12) {
          c0 = [0, 0];
          c1 = [L0, 0];
          c2 = [L0, ySign * L1];
          title = 'Tam giác vuông';
        } else {
          const x2 = (L0 * L0 + L2 * L2 - L1 * L1) / (2 * L0);
          const y2 = ySign * Math.sqrt(Math.max(1e-6, L2 * L2 - x2 * x2));
          c0 = [0, 0];
          c1 = [L0, 0];
          c2 = [x2, y2];
        }
      }
    }

    const measures: {kind: 'dist'; pts: string[]; unit: MetricUnit | ''; valueCm: number}[] = [];
    if (eBase) measures.push({kind: 'dist', pts: ['A', 'B'], unit: eBase.displayUnit, valueCm: eBase.valueCm});
    if (eRight) measures.push({kind: 'dist', pts: ['B', 'C'], unit: eRight.displayUnit, valueCm: eRight.valueCm});
    if (eLeft) measures.push({kind: 'dist', pts: ['C', 'A'], unit: eLeft.displayUnit, valueCm: eLeft.valueCm});

    const rawScene = buildPolygonScene([c0, c1, c2], title, measures, showLabels);
    const scene = applyTeacherVertexLabels(rawScene, origIdx, opts.vertexLabels);
    const origin = centerOriginOnBoard(scene, analyzed.center);
    return {
      ok: true,
      scene,
      origin,
      appliedMeasures: [...specByEdge.entries()].map(([edgeIndex, parsed]) => ({edgeIndex, parsed})),
    };
  }

  // ---- 3. Tứ giác (V = 4): Hình chữ nhật, Hình vuông, Hình bình hành, Hình thoi, Hình thang ----
  if (n === 4) {
    // Chuẩn hóa thứ tự 4 đỉnh theo chiều ngược kim đồng hồ (hệ toán y hướng lên):
    // edge 0 = đáy dưới (A-B, trái -> phải), edge 1 = cạnh phải (B-C), edge 2 = cạnh trên (C-D), edge 3 = cạnh trái (D-A)
    const bIdx = analyzed.baseEdgeIndex % 4;
    let ring = [verts[bIdx], verts[(bIdx + 1) % 4], verts[(bIdx + 2) % 4], verts[(bIdx + 3) % 4]];
    let specs: (ParsedSketchLength | undefined)[] = [
      specByEdge.get(bIdx),
      specByEdge.get((bIdx + 1) % 4),
      specByEdge.get((bIdx + 2) % 4),
      specByEdge.get((bIdx + 3) % 4),
    ];

    let origIdx4: [number, number, number, number] = [bIdx, (bIdx + 1) % 4, (bIdx + 2) % 4, (bIdx + 3) % 4];
    // Nếu cạnh đáy đi từ phải sang trái → đảo ngược chiều vòng để A ở dưới-trái, B ở dưới-phải, C trên-phải, D trên-trái
    if (ring[0].x > ring[1].x) {
      ring = [ring[1], ring[0], ring[3], ring[2]];
      specs = [specs[0], specs[3], specs[2], specs[1]];
      origIdx4 = [origIdx4[1], origIdx4[0], origIdx4[3], origIdx4[2]];
    }

    const sBot = specs[0];
    const sRight = specs[1];
    const sTop = specs[2];
    const sLeft = specs[3];

    const pxBot = Math.max(1, dist(ring[0], ring[1]));
    const pxRight = Math.max(1, dist(ring[1], ring[2]));
    const pxTop = Math.max(1, dist(ring[2], ring[3]));
    const pxLeft = Math.max(1, dist(ring[3], ring[0]));
    const pxH = (pxLeft + pxRight) * 0.5;
    const pxW = (pxBot + pxTop) * 0.5;

    // Xác định họ tứ giác thực tế dựa trên CẢ hình phác LẪN số đo ghi thật!
    let family = analyzed.family;
    const oppBotTopDiff =
      sBot && sTop ? Math.abs(sBot.valueCm - sTop.valueCm) / Math.max(sBot.valueCm, sTop.valueCm) : 0;
    if (oppBotTopDiff > 0.05 && (family === 'rectangle' || family === 'square' || family === 'parallelogram' || family === 'rhombus' || family === 'quadrilateral')) {
      // Hai đáy đối diện ghi độ dài khác nhau rõ rệt → nâng cấp thành hình thang!
      family = family === 'rectangle' || family === 'square' ? 'trapezoid_right' : 'trapezoid';
    }

    // 3A) Hình vuông / Hình chữ nhật (hoặc tứ giác gần vuông)
    if (family === 'square' || family === 'rectangle' || (family === 'quadrilateral' && Math.abs(angleAtVertexDeg(ring, 0) - 90) <= 18)) {
      const horizSpec = sBot ?? sTop;
      const vertSpec = sRight ?? sLeft;

      let wCm: number;
      let hCm: number;
      if (horizSpec && vertSpec) {
        wCm = horizSpec.valueCm;
        hCm = vertSpec.valueCm;
      } else if (horizSpec) {
        wCm = horizSpec.valueCm;
        hCm = family === 'square' ? wCm : wCm * Math.max(0.32, Math.min(2.6, pxH / pxW));
      } else if (vertSpec) {
        hCm = vertSpec.valueCm;
        wCm = family === 'square' ? hCm : hCm * Math.max(0.38, Math.min(3.0, pxW / pxH));
      } else {
        return {ok: false, error: 'INVALID_LENGTH'};
      }

      const isSquare = Math.abs(wCm - hCm) / Math.max(wCm, hCm) < 1e-4;
      const coords: [number, number][] = [
        [0, 0],
        [wCm, 0],
        [wCm, hCm],
        [0, hCm],
      ];
      const measures: {kind: 'dist'; pts: string[]; unit: MetricUnit | ''; valueCm: number}[] = [];
      if (sBot) measures.push({kind: 'dist', pts: ['A', 'B'], unit: sBot.displayUnit, valueCm: sBot.valueCm});
      if (sRight) measures.push({kind: 'dist', pts: ['B', 'C'], unit: sRight.displayUnit, valueCm: sRight.valueCm});
      if (sTop) measures.push({kind: 'dist', pts: ['C', 'D'], unit: sTop.displayUnit, valueCm: sTop.valueCm});
      if (sLeft) measures.push({kind: 'dist', pts: ['D', 'A'], unit: sLeft.displayUnit, valueCm: sLeft.valueCm});

      const scene = applyTeacherVertexLabels(
        buildPolygonScene(coords, isSquare ? 'Hình vuông' : 'Hình chữ nhật', measures, showLabels),
        origIdx4,
        opts.vertexLabels
      );
      return {
        ok: true,
        scene,
        origin: centerOriginOnBoard(scene, analyzed.center),
        appliedMeasures: [...specByEdge.entries()].map(([edgeIndex, parsed]) => ({edgeIndex, parsed})),
      };
    }

    // 3B) Hình bình hành / Hình thoi
    if (family === 'parallelogram' || family === 'rhombus') {
      const horizSpec = sBot ?? sTop;
      const sideSpec = sLeft ?? sRight;
      let aCm: number;
      let bCm: number;
      if (horizSpec && sideSpec) {
        aCm = horizSpec.valueCm;
        bCm = sideSpec.valueCm;
      } else if (horizSpec) {
        aCm = horizSpec.valueCm;
        bCm = family === 'rhombus' ? aCm : aCm * Math.max(0.4, Math.min(2.2, pxH / pxW));
      } else if (sideSpec) {
        bCm = sideSpec.valueCm;
        aCm = family === 'rhombus' ? bCm : bCm * Math.max(0.45, Math.min(2.5, pxW / pxH));
      } else {
        return {ok: false, error: 'INVALID_LENGTH'};
      }

      const rawDeg = angleAtVertexDeg(ring, 0);
      const deg = Math.max(42, Math.min(78, rawDeg > 90 ? 180 - rawDeg : rawDeg || 64));
      const rad = (deg * Math.PI) / 180;
      const tiltSign = ring[3].x >= ring[0].x ? 1 : -1;
      const dx = tiltSign * bCm * Math.cos(rad);
      const dy = bCm * Math.sin(rad);
      const isRhombus = Math.abs(aCm - bCm) / Math.max(aCm, bCm) < 1e-4;

      const coords: [number, number][] = [
        [0, 0],
        [aCm, 0],
        [aCm + dx, dy],
        [dx, dy],
      ];
      const measures: {kind: 'dist'; pts: string[]; unit: MetricUnit | ''; valueCm: number}[] = [];
      if (sBot) measures.push({kind: 'dist', pts: ['A', 'B'], unit: sBot.displayUnit, valueCm: sBot.valueCm});
      if (sRight) measures.push({kind: 'dist', pts: ['B', 'C'], unit: sRight.displayUnit, valueCm: sRight.valueCm});
      if (sTop) measures.push({kind: 'dist', pts: ['C', 'D'], unit: sTop.displayUnit, valueCm: sTop.valueCm});
      if (sLeft) measures.push({kind: 'dist', pts: ['D', 'A'], unit: sLeft.displayUnit, valueCm: sLeft.valueCm});

      const scene = applyTeacherVertexLabels(
        buildPolygonScene(coords, isRhombus ? 'Hình thoi' : 'Hình bình hành', measures, showLabels),
        origIdx4,
        opts.vertexLabels
      );
      return {
        ok: true,
        scene,
        origin: centerOriginOnBoard(scene, analyzed.center),
        appliedMeasures: [...specByEdge.entries()].map(([edgeIndex, parsed]) => ({edgeIndex, parsed})),
      };
    }

    // 3C) Hình thang (thường, vuông, cân)
    if (family === 'trapezoid' || family === 'trapezoid_right' || family === 'trapezoid_isosceles') {
      const ratioTopToBot = Math.max(0.25, Math.min(2.4, pxTop / pxBot));
      const bBot = sBot ? sBot.valueCm : sTop ? sTop.valueCm / ratioTopToBot : Math.max(sLeft?.valueCm ?? 0, sRight?.valueCm ?? 0) * 1.6;
      const bTop = sTop ? sTop.valueCm : bBot * ratioTopToBot;
      const diff = Math.abs(bBot - bTop);

      let dxLeft: number;
      let hCm: number;
      let title = 'Hình thang';

      if (sLeft && sRight && diff > 1e-6) {
        // Biết đủ 2 đáy + 2 cạnh bên → giải tam giác phụ có 3 cạnh (diff, sLeft, sRight) bằng định lý Cosin
        const L = sLeft.valueCm;
        const R = sRight.valueCm;
        if (diff + L <= R * (1 + 1e-6) || diff + R <= L * (1 + 1e-6) || L + R <= diff * (1 + 1e-6)) {
          return {ok: false, error: 'INVALID_TRAPEZOID_SIDES'};
        }
        const xProj = (diff * diff + L * L - R * R) / (2 * diff);
        hCm = Math.sqrt(Math.max(0, L * L - xProj * xProj));
        dxLeft = bBot >= bTop ? xProj : -xProj;
        if (Math.abs(L - R) / Math.max(L, R) < 1e-3) title = 'Hình thang cân';
      } else if (family === 'trapezoid_right') {
        title = 'Hình thang vuông';
        // Kiểm tra bên trái hay bên phải vuông
        const leftIsRightAng = Math.abs(angleAtVertexDeg(ring, 0) - 90) <= Math.abs(angleAtVertexDeg(ring, 1) - 90);
        if (leftIsRightAng) {
          dxLeft = 0;
          if (sLeft) {
            hCm = sLeft.valueCm;
          } else if (sRight) {
            if (sRight.valueCm <= diff * (1 + 1e-6)) return {ok: false, error: 'INVALID_TRAPEZOID_SIDES'};
            hCm = Math.sqrt(sRight.valueCm * sRight.valueCm - diff * diff);
          } else {
            hCm = Math.max(bBot, bTop) * Math.max(0.35, Math.min(1.4, pxH / Math.max(pxBot, pxTop)));
          }
        } else {
          dxLeft = bBot - bTop;
          if (sRight) {
            hCm = sRight.valueCm;
          } else if (sLeft) {
            if (sLeft.valueCm <= diff * (1 + 1e-6)) return {ok: false, error: 'INVALID_TRAPEZOID_SIDES'};
            hCm = Math.sqrt(sLeft.valueCm * sLeft.valueCm - diff * diff);
          } else {
            hCm = Math.max(bBot, bTop) * Math.max(0.35, Math.min(1.4, pxH / Math.max(pxBot, pxTop)));
          }
        }
      } else {
        // Hình thang cân hoặc thường
        const isIso = family === 'trapezoid_isosceles' || (!!sLeft && !!sRight && Math.abs(sLeft.valueCm - sRight.valueCm) < 1e-4);
        dxLeft = isIso ? (bBot - bTop) * 0.5 : (bBot - bTop) * 0.35;
        if (sLeft) {
          if (sLeft.valueCm <= Math.abs(dxLeft) * (1 + 1e-6)) return {ok: false, error: 'INVALID_TRAPEZOID_SIDES'};
          hCm = Math.sqrt(sLeft.valueCm * sLeft.valueCm - dxLeft * dxLeft);
        } else if (sRight) {
          const dxRight = bBot - bTop - dxLeft;
          if (sRight.valueCm <= Math.abs(dxRight) * (1 + 1e-6)) return {ok: false, error: 'INVALID_TRAPEZOID_SIDES'};
          hCm = Math.sqrt(sRight.valueCm * sRight.valueCm - dxRight * dxRight);
        } else {
          hCm = Math.max(bBot, bTop) * Math.max(0.35, Math.min(1.4, pxH / Math.max(pxBot, pxTop)));
        }
        if (isIso) title = 'Hình thang cân';
      }

      const coords: [number, number][] = [
        [0, 0],
        [bBot, 0],
        [dxLeft + bTop, hCm],
        [dxLeft, hCm],
      ];
      const measures: {kind: 'dist'; pts: string[]; unit: MetricUnit | ''; valueCm: number}[] = [];
      if (sBot) measures.push({kind: 'dist', pts: ['A', 'B'], unit: sBot.displayUnit, valueCm: sBot.valueCm});
      if (sRight) measures.push({kind: 'dist', pts: ['B', 'C'], unit: sRight.displayUnit, valueCm: sRight.valueCm});
      if (sTop) measures.push({kind: 'dist', pts: ['C', 'D'], unit: sTop.displayUnit, valueCm: sTop.valueCm});
      if (sLeft) measures.push({kind: 'dist', pts: ['D', 'A'], unit: sLeft.displayUnit, valueCm: sLeft.valueCm});

      const scene = applyTeacherVertexLabels(
        buildPolygonScene(coords, title, measures, showLabels),
        origIdx4,
        opts.vertexLabels
      );
      return {
        ok: true,
        scene,
        origin: centerOriginOnBoard(scene, analyzed.center),
        appliedMeasures: [...specByEdge.entries()].map(([edgeIndex, parsed]) => ({edgeIndex, parsed})),
      };
    }

    // 3D) Tứ giác tổng quát: giữ góc tại A và B gần hình phác, đặt đúng độ dài các cạnh đã ghi
    const firstSpec = sBot ?? sRight ?? sTop ?? sLeft;
    if (!firstSpec) return {ok: false, error: 'INVALID_LENGTH'};
    const baseScale = sBot ? sBot.valueCm / pxBot : sTop ? sTop.valueCm / pxTop : sRight ? sRight.valueCm / pxRight : sLeft!.valueCm / pxLeft;
    const L0 = sBot ? sBot.valueCm : pxBot * baseScale;
    const L1 = sRight ? sRight.valueCm : pxRight * baseScale;
    const L3 = sLeft ? sLeft.valueCm : pxLeft * baseScale;
    const angA = (Math.max(40, Math.min(135, angleAtVertexDeg(ring, 0))) * Math.PI) / 180;
    const angB = (Math.max(40, Math.min(135, angleAtVertexDeg(ring, 1))) * Math.PI) / 180;
    const coords: [number, number][] = [
      [0, 0],
      [L0, 0],
      [L0 - L1 * Math.cos(angB), L1 * Math.sin(angB)],
      [L3 * Math.cos(angA), L3 * Math.sin(angA)],
    ];
    const measures: {kind: 'dist'; pts: string[]; unit: MetricUnit | ''; valueCm: number}[] = [];
    if (sBot) measures.push({kind: 'dist', pts: ['A', 'B'], unit: sBot.displayUnit, valueCm: sBot.valueCm});
    if (sRight) measures.push({kind: 'dist', pts: ['B', 'C'], unit: sRight.displayUnit, valueCm: sRight.valueCm});
    if (sTop) measures.push({kind: 'dist', pts: ['C', 'D'], unit: sTop.displayUnit, valueCm: sTop.valueCm});
    if (sLeft) measures.push({kind: 'dist', pts: ['D', 'A'], unit: sLeft.displayUnit, valueCm: sLeft.valueCm});
    const scene = applyTeacherVertexLabels(
      buildPolygonScene(coords, 'Tứ giác', measures, showLabels),
      origIdx4,
      opts.vertexLabels
    );
    return {
      ok: true,
      scene,
      origin: centerOriginOnBoard(scene, analyzed.center),
      appliedMeasures: [...specByEdge.entries()].map(([edgeIndex, parsed]) => ({edgeIndex, parsed})),
    };
  }

  return {ok: false, error: 'UNSUPPORTED_SHAPE'};
}

// ------------------------------------------------------------------ 4. Cập nhật nối tiếp khi viết thêm / sửa độ dài cạnh cạnh hình đã dựng

function familyFromExistingScene(sc: GeoScene): SketchShapeFamily | null {
  if ((sc.circles?.length ?? 0) >= 1 && sc.edges.length === 0) return 'circle';
  const poly = sc.polys?.[0]?.names ?? sc.order;
  const t = sc.title.toLowerCase();
  if (poly.length === 3) {
    if (t.includes('đều')) return 'triangle_equilateral';
    if (t.includes('vuông')) return 'triangle_right';
    if (t.includes('cân')) return 'triangle_isosceles';
    return 'triangle';
  }
  if (poly.length === 4) {
    if (t.includes('vuông') && !t.includes('thang')) return 'square';
    if (t.includes('chữ nhật')) return 'rectangle';
    if (t.includes('thoi')) return 'rhombus';
    if (t.includes('bình hành')) return 'parallelogram';
    if (t.includes('thang vuông')) return 'trapezoid_right';
    if (t.includes('thang cân')) return 'trapezoid_isosceles';
    if (t.includes('thang')) return 'trapezoid';
    return 'quadrilateral';
  }
  return null;
}

/**
 * Khi giáo viên viết thêm một độ dài (vd `"2 cm"`, `"2 mm"`, `"400 m"`) ngay cạnh một hình `GeoScene` đã dựng
 * trên bảng thông minh: tự tìm cạnh gần nhất, gộp với các độ dài hiện có (hoặc ghi đè nếu trùng cạnh),
 * và giải lại hình ĐÚNG TỈ LỆ THẬT mà giữ nguyên vị trí tâm hình trên bảng.
 */
export function applySketchLengthUpdateToScene(
  scene: GeoScene,
  upTo: number,
  origin: Point,
  labelCenterBoard: Point,
  rawText: string
): MetricSolveResult | null {
  if (scene.dim !== 2) return null;
  const parsed = parseSketchLengthText(rawText, {allowUnitless: true});
  if (!parsed) return null;

  const family = familyFromExistingScene(scene);
  if (!family) return null;

  const lay = layoutGeo(scene, upTo, origin);
  const figCenter = {x: lay.ax + lay.w * 0.5, y: lay.ay + lay.h * 0.5};
  const figDiag = Math.hypot(lay.w, lay.h);
  const maxReach = Math.max(105, 0.5 * figDiag);

  // Kiểm tra khoảng cách tới khung hình
  if (dist(labelCenterBoard, figCenter) > figDiag * 0.95 + 110) return null;

  const hadVisibleLabels = !(scene.hiddenLabels && scene.hiddenLabels.length >= scene.order.length);

  if (family === 'circle') {
    const analyzed: AnalyzedSketchFrame = {
      family: 'circle',
      vertsBoard: [],
      circle: {cx: figCenter.x, cy: figCenter.y, r: Math.min(lay.w, lay.h) * 0.4},
      center: figCenter,
      bbox: {x0: lay.ax, y0: lay.ay, x1: lay.ax + lay.w, y1: lay.ay + lay.h},
      diag: figDiag,
      frameStrokes: [],
      labelClusters: [],
      baseEdgeIndex: 0,
    };
    return solveScaledSketchGeometry(analyzed, [{edgeIndex: 0, parsed}], {showLabels: hadVisibleLabels});
  }

  const names = scene.polys?.[0]?.names ?? scene.order;
  if (names.length !== 3 && names.length !== 4) return null;

  const vertsBoard: Point[] = [];
  for (const nm of names) {
    const idx = lay.sketch.names?.indexOf(nm) ?? -1;
    if (idx < 0 || !lay.sketch.verts[idx]) return null;
    vertsBoard.push({
      x: lay.ax + lay.sketch.verts[idx].x,
      y: lay.ay + lay.sketch.verts[idx].y,
    });
  }

  // Tìm cạnh gần tâm nhãn mới nhất
  let bestEdge = -1;
  let bestDist = Infinity;
  for (let i = 0; i < vertsBoard.length; i++) {
    const seg = distToSegment(labelCenterBoard, vertsBoard[i], vertsBoard[(i + 1) % vertsBoard.length]);
    if (seg.d < bestDist) {
      bestDist = seg.d;
      bestEdge = i;
    }
  }
  if (bestEdge < 0 || bestDist > maxReach) return null;

  // Thu thập lại toàn bộ các độ dài cạnh đã ghim trước đó trên `scene`
  const merged = new Map<number, ParsedSketchLength>();
  for (const m of scene.measures ?? []) {
    if (m.kind !== 'dist' || m.pts.length !== 2) continue;
    const i0 = names.indexOf(m.pts[0]);
    const i1 = names.indexOf(m.pts[1]);
    if (i0 < 0 || i1 < 0) continue;
    // Tìm chỉ số cạnh tương ứng với cặp đỉnh (i0, i1)
    let ei = -1;
    for (let k = 0; k < names.length; k++) {
      const nxt = (k + 1) % names.length;
      if ((k === i0 && nxt === i1) || (k === i1 && nxt === i0)) {
        ei = k;
        break;
      }
    }
    if (ei < 0) continue;
    const p0 = scene.pts[m.pts[0]];
    const p1 = scene.pts[m.pts[1]];
    const valCm = m.valueCm ?? (p0 && p1 ? Math.hypot(p0[0] - p1[0], p0[1] - p1[1], p0[2] - p1[2]) : 0);
    if (valCm <= 0) continue;
    const u = (m.unit && ['mm', 'cm', 'dm', 'm', 'dam', 'hm', 'km'].includes(m.unit) ? m.unit : 'cm') as MetricUnit;
    merged.set(ei, {
      value: valCm,
      unit: u,
      valueCm: valCm,
      displayUnit: unitDisplayFor(u),
      role: 'side',
      rawText: `${valCm} ${u}`,
    });
  }

  // Ghi mới hoặc ghi đè cạnh vừa viết
  merged.set(bestEdge, parsed);

  const analyzed: AnalyzedSketchFrame = {
    family,
    vertsBoard,
    center: figCenter,
    bbox: {x0: lay.ax, y0: lay.ay, x1: lay.ax + lay.w, y1: lay.ay + lay.h},
    diag: figDiag,
    frameStrokes: [],
    labelClusters: [],
    baseEdgeIndex: 0, // giữ đúng thứ tự A-B là đáy như hình đã dựng
  };

  return solveScaledSketchGeometry(
    analyzed,
    [...merged.entries()].map(([edgeIndex, p]) => ({edgeIndex, parsed: p})),
    {showLabels: hadVisibleLabels}
  );
}

/** Gom các nét chữ rời (không có khung hình đi kèm) thành từng cụm nhãn độ dài riêng biệt theo hàng & khoảng cách chữ. */
export function groupLooseLabelStrokes(strokes: Stroke[]): {strokes: Stroke[]; center: Point; bbox: {x0: number; y0: number; x1: number; y1: number}}[] {
  if (strokes.length === 0) return [];
  const items = strokes.map((s) => {
    const b = bboxOfPoints(s.points);
    return {
      s,
      b,
      h: Math.max(1, b.y1 - b.y0),
      cx: (b.x0 + b.x1) * 0.5,
      cy: (b.y0 + b.y1) * 0.5,
    };
  });
  const parent = items.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  const union = (i: number, j: number) => {
    const ri = find(i);
    const rj = find(j);
    if (ri !== rj) parent[ri] = rj;
  };
  for (let i = 0; i < items.length; i++) {
    for (let j = i + 1; j < items.length; j++) {
      const a = items[i];
      const b = items[j];
      const maxH = Math.max(a.h, b.h, 14);
      const gapX = Math.max(0, Math.max(a.b.x0 - b.b.x1, b.b.x0 - a.b.x1));
      const gapY = Math.max(0, Math.max(a.b.y0 - b.b.y1, b.b.y0 - a.b.y1));
      const yOverlap = Math.min(a.b.y1, b.b.y1) - Math.max(a.b.y0, b.b.y0);
      const sameLine = yOverlap >= -Math.min(12, maxH * 0.45) && Math.abs(a.cy - b.cy) <= Math.max(24, maxH * 1.1);
      const nearX = gapX <= Math.max(34, Math.min(64, maxH * 1.85));
      const stackedPart = gapX <= 14 && gapY <= Math.max(18, maxH * 0.95);
      if ((sameLine && nearX) || stackedPart) union(i, j);
    }
  }
  const groups = new Map<number, Stroke[]>();
  items.forEach((it, i) => {
    const r = find(i);
    const arr = groups.get(r) ?? [];
    arr.push(it.s);
    groups.set(r, arr);
  });
  return [...groups.values()].map((gs) => {
    const bbox = bboxOfStrokesLocal(gs);
    return {
      strokes: gs,
      bbox,
      center: {x: (bbox.x0 + bbox.x1) * 0.5, y: (bbox.y0 + bbox.y1) * 0.5},
    };
  });
}

/**
 * Gom 1 cụm nét vẽ tay tự do trên bảng gồm (khung hình lớn gần nhất + các nhãn chữ viết sát dưới/bên cạnh các cạnh)
 * để tránh nuốt nhầm nét ở xa trên bảng khi tự động nhận diện sau `stroke_end`.
 */
export function collectSketchWithNearbyLabels(ink: Stroke[]): Stroke[] {
  if (ink.length < 2) return [];
  const boxes = ink.map((s) => {
    const b = bboxOfPoints(s.points);
    const span = Math.max(b.x1 - b.x0, b.y1 - b.y0);
    return {s, b, span};
  });
  // Tìm nét khung lớn nhất trong cụm gần nét cuối cùng nhất
  const last = boxes[boxes.length - 1];
  const anchorCandidates = boxes.filter((it) => it.span >= 65);
  if (anchorCandidates.length === 0) return [];

  // Chọn nét khung lớn gần nét vừa vẽ nhất (nét vừa vẽ thường là chữ độ dài dưới cạnh của chính hình đó)
  let seed = anchorCandidates[anchorCandidates.length - 1];
  let bestD = Infinity;
  const lastCx = (last.b.x0 + last.b.x1) * 0.5;
  const lastCy = (last.b.y0 + last.b.y1) * 0.5;
  for (const cand of anchorCandidates) {
    const dx = Math.max(0, Math.max(cand.b.x0 - lastCx, lastCx - cand.b.x1));
    const dy = Math.max(0, Math.max(cand.b.y0 - lastCy, lastCy - cand.b.y1));
    const d = Math.hypot(dx, dy);
    if (d <= bestD + 1) {
      bestD = d;
      seed = cand;
    }
  }
  if (bestD > 190) return [];

  // Gom toàn bộ các nét lớn nối với seed (khung hình nhiều nét)
  const frameSet = new Set<Stroke>([seed.s]);
  for (let grew = true; grew; ) {
    grew = false;
    for (const cand of boxes) {
      if (frameSet.has(cand.s) || cand.span < 42) continue;
      const nearFrame = [...frameSet].some((fs) => {
        const fb = bboxOfPoints(fs.points);
        const pad = 28;
        return cand.b.x0 <= fb.x1 + pad && cand.b.x1 >= fb.x0 - pad && cand.b.y0 <= fb.y1 + pad && cand.b.y1 >= fb.y0 - pad;
      });
      if (nearFrame) {
        frameSet.add(cand.s);
        grew = true;
      }
    }
  }

  const fBox = bboxOfStrokesLocal([...frameSet]);
  const fDiag = Math.hypot(fBox.x1 - fBox.x0, fBox.y1 - fBox.y0);
  const labelPad = Math.max(95, Math.min(170, 0.42 * fDiag));
  const out = new Set<Stroke>(frameSet);
  for (const cand of boxes) {
    if (out.has(cand.s)) continue;
    // Chỉ gom các nét chữ nhỏ nằm trong vành đai xung quanh khung hình
    if (
      cand.span < Math.max(95, 0.48 * fDiag) &&
      cand.b.x0 <= fBox.x1 + labelPad &&
      cand.b.x1 >= fBox.x0 - labelPad &&
      cand.b.y0 <= fBox.y1 + labelPad &&
      cand.b.y1 >= fBox.y0 - labelPad
    ) {
      out.add(cand.s);
    }
  }
  return ink.filter((s) => out.has(s));
}

/**
 * Pipeline đầy đủ (async): tách khung + cụm nhãn → chạy OCR (cục bộ trước, fallback AI nếu cung cấp)
 * → giải tọa độ ĐÚNG TỈ LỆ THẬT → trả về `GeoScene`, `origin`, và tập `replaceIds` cần thay trên Bảng thông minh.
 */
export async function resolveScaledSketchFromInk(
  ink: Stroke[],
  ocrCluster: (strokes: Stroke[]) => Promise<string | null> | string | null,
  opts: {
    showLabels?: boolean;
    ocrVertexCluster?: (strokes: Stroke[]) => Promise<string | null> | string | null;
  } = {}
): Promise<(MetricSolveResult & {replaceIds: Set<string>; analyzed: AnalyzedSketchFrame}) | null> {
  const analyzed = analyzeSketchWithDimensions(ink);
  if (!analyzed) return null;

  const specs: EdgeLengthSpec[] = [];
  const usedIds = new Set<string>(analyzed.frameStrokes.map((s) => s.id));
  const vertexLabels: Record<number, string> = {};

  for (const cluster of analyzed.labelClusters) {
    if (cluster.role === 'vertex') {
      // Nhãn nằm sát góc đỉnh (A, B, C, D...): đọc tên đỉnh để GIỮ ĐÚNG chữ cái giáo viên viết tại đỉnh mới!
      if (opts.ocrVertexCluster && cluster.nearestVertexIndex !== undefined) {
        const rawV = await opts.ocrVertexCluster(cluster.strokes);
        const letter = rawV ? parseVertexLabelText(rawV) : null;
        if (letter) {
          vertexLabels[cluster.nearestVertexIndex] = letter;
          for (const s of cluster.strokes) usedIds.add(s.id);
        }
      }
      continue;
    }
    const raw = await ocrCluster(cluster.strokes);
    if (!raw) continue;
    const parsed = parseSketchLengthText(raw, {allowUnitless: true});
    if (!parsed) continue;
    specs.push({edgeIndex: cluster.edgeIndex, parsed});
    for (const s of cluster.strokes) usedIds.add(s.id);
  }

  if (specs.length === 0) return null;

  const solved = solveScaledSketchGeometry(analyzed, specs, {
    showLabels: opts.showLabels,
    vertexLabels: Object.keys(vertexLabels).length > 0 ? vertexLabels : undefined,
  });
  return {
    ...solved,
    replaceIds: usedIds,
    analyzed,
  };
}

// ------------------------------------------------------------------ 5. Phân tích 1-Call từ Gemini Vision JSON

export interface VisionGeometryConstruction {
  kind: 'altitude' | 'median' | 'segment';
  from: number;
  to_from: number;
  to_to: number;
  label: string;
  /** Tên điểm xuất phát nếu là đường phụ cấp 2 (vd "H" khi kẻ HE ⊥ AC sau khi đã dựng AH ⊥ BC) */
  from_label?: string;
}

export interface VisionGeometrySketchAnalysis {
  is_geometry: boolean;
  shape?: SketchShapeFamily;
  vertices?: {label: string; x: number; y: number}[];
  edges?: {from: number; to: number; length: number | null; unit: string}[];
  constructions?: VisionGeometryConstruction[];
  circle?: {center_label: string; radius: number | null; diameter: number | null; unit: string} | null;
}

/** Đổi tên điểm vừa dựng (vd chân đường cao / trung điểm) sang đúng tên giáo viên viết (H, M...) hoặc ẩn nếu không có nhãn. */
function renameOrHideAuxPoint(sc: GeoScene, fromName: string, targetLabel: string): GeoScene {
  const clean = parseVertexLabelText(targetLabel);
  if (!clean) {
    return {
      ...sc,
      hiddenLabels: [...(sc.hiddenLabels ?? []), fromName],
    };
  }
  if (clean === fromName) return sc;
  if (sc.pts[clean]) return sc;
  const r = (x: string) => (x === fromName ? clean : x);
  const pts: Record<string, V3> = {...sc.pts, [clean]: sc.pts[fromName]};
  delete pts[fromName];
  const ptPart: Record<string, number> = {...sc.ptPart, [clean]: sc.ptPart[fromName] ?? 0};
  delete ptPart[fromName];
  const defs = {...(sc.defs ?? {})};
  if (defs[fromName]) {
    defs[clean] = defs[fromName];
    delete defs[fromName];
  }
  return {
    ...sc,
    pts,
    ptPart,
    defs,
    order: sc.order.map(r),
    marks: sc.marks.map(r),
    aux: sc.aux.map(([a, b, p]) => [r(a), r(b), p] as [string, string, number]),
    ...(sc.hiddenLabels ? {hiddenLabels: sc.hiddenLabels.map(r)} : {}),
  };
}

/** Áp các đường phụ (đường cao, trung tuyến, đường chéo) từ JSON 1-call Vision lên cảnh `GeoScene` đã giải tỉ lệ. */
function applyVisionConstructions(
  res: MetricSolveResult,
  rawVerts: {label: string; x: number; y: number}[],
  constructions: VisionGeometryConstruction[] | undefined,
  center: Point
): MetricSolveResult {
  if (!res.ok || !res.scene || !constructions || constructions.length === 0) return res;
  let sc = res.scene;
  // Tìm tên điểm thật trong scene theo nhãn của đỉnh gốc (hoặc theo vị trí thứ tự nếu không có nhãn)
  const nameOfRawIdx = (rawIdx: number): string | null => {
    const lbl = parseVertexLabelText(rawVerts[rawIdx]?.label || '');
    if (lbl && sc.pts[lbl]) return lbl;
    return sc.order[rawIdx] ?? null;
  };
  let changed = false;
  for (const con of constructions) {
    // Hỗ trợ đường phụ cấp 2: ưu tiên `from_label` nếu trùng với điểm đã dựng ở bước trước (vd "H" trong HE ⊥ AC)
    const fromLabelClean = con.from_label ? parseVertexLabelText(con.from_label) : null;
    const fromN = (fromLabelClean && sc.pts[fromLabelClean] ? fromLabelClean : null) ?? nameOfRawIdx(con.from);
    const aN = nameOfRawIdx(con.to_from);
    const bN = nameOfRawIdx(con.to_to);
    if (!fromN || !aN) continue;
    if (con.kind === 'altitude' && bN && aN !== bN && fromN !== aN && fromN !== bN) {
      const f = addFoot(sc, fromN, aN, bN, 0);
      sc = renameOrHideAuxPoint(f.scene, f.name, con.label);
      changed = true;
    } else if (con.kind === 'median' && bN && aN !== bN && fromN !== aN && fromN !== bN) {
      const m = addPointOnSegment(sc, aN, bN, 0.5, 0, undefined, true);
      const withSeg = addSegment(m.scene, fromN, m.name, 0);
      sc = renameOrHideAuxPoint(withSeg, m.name, con.label);
      changed = true;
    } else if (con.kind === 'segment' && fromN !== aN) {
      sc = addSegment(sc, fromN, aN, 0);
      changed = true;
    }
  }
  if (!changed) return res;
  return {
    ...res,
    scene: sc,
    origin: centerOriginOnBoard(sc, center),
  };
}

/**
 * Chuyển kết quả JSON 1-call từ `/api/v1/canvas/analyze-geometry-sketch` thẳng sang
 * `GeoScene` sắc nét, ĐÚNG TỈ LỆ THẬT, giữ đúng tên đỉnh giáo viên tự viết (`A, B, C...`)
 * và KHÔNG phụ thuộc vào việc tách cụm nét tay dễ lỗi khi chữ chạm vào cạnh hình.
 */
export function solveScaledFromVisionAnalysis(
  analysis: VisionGeometrySketchAnalysis,
  inkBbox: {x0: number; y0: number; x1: number; y1: number}
): MetricSolveResult | null {
  if (!analysis || analysis.is_geometry === false || !analysis.shape) return null;

  const w = Math.max(80, inkBbox.x1 - inkBbox.x0);
  const h = Math.max(80, inkBbox.y1 - inkBbox.y0);
  const center: Point = {x: (inkBbox.x0 + inkBbox.x1) * 0.5, y: (inkBbox.y0 + inkBbox.y1) * 0.5};
  const diag = Math.hypot(w, h);

  // ---- Đường tròn ----
  if (analysis.shape === 'circle') {
    const c = analysis.circle;
    const rawUnit = (c?.unit || '').toLowerCase();
    const isValidUnit = ['mm', 'cm', 'dm', 'm', 'dam', 'hm', 'km'].includes(rawUnit);
    const hasDia = typeof c?.diameter === 'number' && c.diameter > 0;
    const hasRad = typeof c?.radius === 'number' && c.radius > 0;
    const rawVal = hasDia ? c!.diameter! : hasRad ? c!.radius! : 3;
    const unit: MetricUnit = isValidUnit ? (rawUnit as MetricUnit) : 'cm';
    const displayUnit: MetricUnit | '' = isValidUnit ? unitDisplayFor(unit) : '';
    const valueCm = isValidUnit ? convertLengthToCm(rawVal, unit) : rawVal;
    const role: 'radius' | 'diameter' = hasDia ? 'diameter' : 'radius';

    const analyzed: AnalyzedSketchFrame = {
      family: 'circle',
      vertsBoard: [],
      circle: {cx: center.x, cy: center.y, r: Math.min(w, h) * 0.42},
      center,
      bbox: inkBbox,
      diag,
      frameStrokes: [],
      labelClusters: [],
      baseEdgeIndex: 0,
    };
    const res = solveScaledSketchGeometry(
      analyzed,
      [
        {
          edgeIndex: 0,
          parsed: {
            value: rawVal,
            unit,
            valueCm,
            displayUnit: hasDia || hasRad ? displayUnit : '',
            role,
            rawText: hasDia || hasRad ? `${rawVal} ${rawUnit}`.trim() : '',
          },
        },
      ],
      {showLabels: false}
    );
    if (res.ok && res.scene) {
      if (!hasDia && !hasRad) {
        res.scene.measures = [];
      }
      if (c?.center_label && parseVertexLabelText(c.center_label)) {
        const lbl = parseVertexLabelText(c.center_label)!;
        res.scene = applyTeacherVertexLabels(res.scene, [0, 1, 2], {0: lbl});
      }
    }
    return res;
  }

  // ---- Đa giác (tam giác / tứ giác) ----
  const rawVerts = analysis.vertices ?? [];
  if (rawVerts.length !== 3 && rawVerts.length !== 4) return null;

  const vertsBoard: Point[] = rawVerts.map((v) => ({
    x: inkBbox.x0 + v.x * w,
    y: inkBbox.y0 + v.y * h,
  }));

  // Sắp xếp đỉnh theo đúng chu trình ngược chiều kim đồng hồ trong hệ toán (y hướng lên),
  // đồng thời giữ nguyên nhãn chữ cái và chỉ số gốc của từng đỉnh!
  const cx0 = vertsBoard.reduce((s, p) => s + p.x, 0) / vertsBoard.length;
  const cy0 = vertsBoard.reduce((s, p) => s + p.y, 0) / vertsBoard.length;
  const indexed = vertsBoard.map((pt, origI) => ({
    pt,
    origI,
    label: parseVertexLabelText(rawVerts[origI].label || '') ?? '',
    ang: Math.atan2(-(pt.y - cy0), pt.x - cx0),
  }));
  indexed.sort((a, b) => a.ang - b.ang);

  const orderedVerts = indexed.map((it) => it.pt);
  const oldToNew = new Map<number, number>();
  const vertexLabels: Record<number, string> = {};
  indexed.forEach((it, newI) => {
    oldToNew.set(it.origI, newI);
    if (it.label) vertexLabels[newI] = it.label;
  });

  // Ánh xạ edge lengths từ chỉ số Vision sang chỉ số cạnh [0..n-1] của vòng `orderedVerts`
  const n = orderedVerts.length;
  const specs: EdgeLengthSpec[] = [];
  for (const e of analysis.edges ?? []) {
    if (typeof e.length !== 'number' || !Number.isFinite(e.length) || e.length <= 0) continue;
    const u = oldToNew.get(e.from);
    const v = oldToNew.get(e.to);
    if (u === undefined || v === undefined || u === v) continue;
    let edgeIdx = -1;
    for (let k = 0; k < n; k++) {
      const nxt = (k + 1) % n;
      if ((k === u && nxt === v) || (k === v && nxt === u)) {
        edgeIdx = k;
        break;
      }
    }
    if (edgeIdx < 0) continue;
    const rawUnit = (e.unit || '').toLowerCase();
    const isValidUnit = ['mm', 'cm', 'dm', 'm', 'dam', 'hm', 'km'].includes(rawUnit);
    const unit: MetricUnit = isValidUnit ? (rawUnit as MetricUnit) : 'cm';
    const displayUnit: MetricUnit | '' = isValidUnit ? unitDisplayFor(unit) : '';
    const valueCm = isValidUnit ? convertLengthToCm(e.length, unit) : e.length;
    specs.push({
      edgeIndex: edgeIdx,
      parsed: {
        value: e.length,
        unit,
        valueCm,
        displayUnit,
        role: 'side',
        rawText: `${e.length}${rawUnit ? ` ${rawUnit}` : ''}`,
      },
    });
  }

  const analyzed: AnalyzedSketchFrame = {
    family: analysis.shape,
    vertsBoard: orderedVerts,
    center,
    bbox: inkBbox,
    diag,
    frameStrokes: [],
    labelClusters: [],
    baseEdgeIndex: pickBaseEdgeIndex(orderedVerts),
  };

  // Nếu giáo viên có vẽ hình + nhãn A/B/C nhưng chưa ghi số đo cạnh nào: vẫn dựng hình sắc nét đúng dáng + tên đỉnh
  if (specs.length === 0) {
    const baseLen = dist(orderedVerts[analyzed.baseEdgeIndex], orderedVerts[(analyzed.baseEdgeIndex + 1) % n]);
    const res = solveScaledSketchGeometry(
      analyzed,
      [
        {
          edgeIndex: analyzed.baseEdgeIndex,
          parsed: {
            value: Math.max(1, baseLen / 40),
            unit: 'cm',
            valueCm: Math.max(1, baseLen / 40),
            displayUnit: '',
            role: 'side',
            rawText: '',
          },
        },
      ],
      {
        showLabels: false,
        vertexLabels: Object.keys(vertexLabels).length > 0 ? vertexLabels : undefined,
      }
    );
    if (res.ok && res.scene) res.scene.measures = [];
    return applyVisionConstructions(res, rawVerts, analysis.constructions, center);
  }

  const solved = solveScaledSketchGeometry(analyzed, specs, {
    showLabels: false,
    vertexLabels: Object.keys(vertexLabels).length > 0 ? vertexLabels : undefined,
  });
  return applyVisionConstructions(solved, rawVerts, analysis.constructions, center);
}
