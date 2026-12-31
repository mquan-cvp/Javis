/**
 * Nắn hình học vẽ tay thành nét sắc nét, chuẩn thước & compa NGAY TẠI CHỖ
 * mà KHÔNG tự bịa tên điểm (A, B, O...) hay vòng tròn điều khiển.
 * Mọi chữ/ký hiệu giáo viên tự viết (như chữ O, R, 90°...) được giữ nguyên đúng chỗ.
 */
import type {Stroke, Point} from './lassoGeometry';
import {
  circleStrokePoints,
  detectCircleSketch,
  detectPlaneShapeFromStrokes,
  detectRoundSketch,
  ellipseStrokePoints,
  frameStrokes,
} from './sketchSolid';

const dist = (a: Point, b: Point) => Math.hypot(b.x - a.x, b.y - a.y);

function pathLen(pts: Point[]): number {
  let l = 0;
  for (let i = 1; i < pts.length; i++) l += dist(pts[i - 1], pts[i]);
  return l;
}

function perpDist(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const d = Math.hypot(dx, dy);
  if (d < 1e-6) return dist(p, a);
  return Math.abs(dx * (a.y - p.y) - (a.x - p.x) * dy) / d;
}

function rdp(pts: Point[], eps: number): Point[] {
  if (pts.length <= 2) return pts.slice();
  let maxD = -1;
  let idx = 0;
  for (let i = 1; i < pts.length - 1; i++) {
    const d = perpDist(pts[i], pts[0], pts[pts.length - 1]);
    if (d > maxD) {
      maxD = d;
      idx = i;
    }
  }
  if (maxD > eps) {
    return rdp(pts.slice(0, idx + 1), eps).slice(0, -1).concat(rdp(pts.slice(idx), eps));
  }
  return [pts[0], pts[pts.length - 1]];
}

/** Kiểm tra một nét có phải đoạn thẳng (hoặc gấp khúc 2-3 đoạn thẳng như chữ L của 2 bán kính / ký hiệu góc vuông) không */
function extractCleanPolyline(pts: Point[]): Point[] | null {
  if (pts.length < 2) return null;
  const pl = pathLen(pts);
  if (pl < 18) return null;

  // 1) Đoạn thẳng đơn
  const chord = dist(pts[0], pts[pts.length - 1]);
  if (chord >= 18 && chord / pl >= 0.88) {
    return [pts[0], pts[pts.length - 1]];
  }

  // 2) Đường gấp khúc sạch gồm 2 hoặc 3 đoạn thẳng (vd: 2 bán kính vẽ liền 1 nét chữ L, hoặc góc vuông)
  const simp = rdp(pts, Math.max(8, pl * 0.045));
  if (simp.length >= 2 && simp.length <= 4) {
    let segSum = 0;
    let minSeg = Infinity;
    for (let i = 1; i < simp.length; i++) {
      const sl = dist(simp[i - 1], simp[i]);
      segSum += sl;
      if (sl < minSeg) minSeg = sl;
    }
    // Chống nhận nhầm chữ O/0 nhỏ hoặc vòng cong khép kín
    const closedSmall = dist(pts[0], pts[pts.length - 1]) < pl * 0.28;
    if (!closedSmall && minSeg >= 14 && segSum / pl >= 0.86) {
      return simp;
    }
  }
  return null;
}

function snapPointToCircle(pt: Point, cx: number, cy: number, r: number): {pt: Point; onCenter: boolean; onRim: boolean} {
  const d = Math.hypot(pt.x - cx, pt.y - cy);
  if (d <= r * 0.30) {
    return {pt: {x: cx, y: cy}, onCenter: true, onRim: false};
  }
  if (Math.abs(d - r) <= r * 0.28 && d > 1e-3) {
    const ang = Math.atan2(pt.y - cy, pt.x - cx);
    // Bắt dính góc ngang/dọc (±9°) cho đẹp chuẩn sách giáo khoa
    const deg = (ang * 180) / Math.PI;
    const cardinals = [-180, -90, 0, 90, 180];
    let snappedAng = ang;
    for (const c of cardinals) {
      if (Math.abs(deg - c) <= 9) {
        snappedAng = (c * Math.PI) / 180;
        break;
      }
    }
    return {
      pt: {x: cx + Math.cos(snappedAng) * r, y: cy + Math.sin(snappedAng) * r},
      onCenter: false,
      onRim: true,
    };
  }
  return {pt: {...pt}, onCenter: false, onRim: false};
}

function snapAxisPair(a: Point, b: Point): [Point, Point] {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy);
  if (len < 12) return [a, b];
  const deg = Math.abs((Math.atan2(dy, dx) * 180) / Math.PI);
  if (deg <= 7 || Math.abs(deg - 180) <= 7) {
    const my = (a.y + b.y) / 2;
    return [{x: a.x, y: my}, {x: b.x, y: my}];
  }
  if (Math.abs(deg - 90) <= 7) {
    const mx = (a.x + b.x) / 2;
    return [{x: mx, y: a.y}, {x: mx, y: b.y}];
  }
  return [a, b];
}

export interface BeautifyGeometryResult {
  /** Danh sách ID các nét gốc cần thay thế */
  replaceIds: Set<string>;
  /** Các nét vector sắc nét thay thế (không thêm chữ/nhãn điểm tự bịa) */
  strokes: Stroke[];
  /** Nhãn ngắn gọn để thông báo (vd "Đường tròn", "Tam giác") */
  label: string;
}

/**
 * Nhận diện & nắn sắc nét hình học phẳng (Đường tròn + bán kính/dây cung, Elip, Tam giác, Tứ giác...)
 * mà KHÔNG tự thêm tên điểm A, B, O hay vòng tròn điều khiển.
 */
export function beautifyGeometryStrokes(ink: Stroke[]): BeautifyGeometryResult | null {
  if (!ink.length) return null;
  const shapeInk = frameStrokes(ink);
  const baseStroke = ink[0];
  const color = baseStroke.color || '#111827';
  const width = Math.max(2.6, Math.min(4, baseStroke.width || 3));
  const uid = () => `geo-clean-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

  // 1) Đường tròn (kèm bán kính / đường kính / dây cung / góc ở tâm)
  const circ = detectCircleSketch(shapeInk);
  if (circ && circ.r >= 45) {
    const {cx, cy, r, circle: circleIdxs} = circ;
    const circleStrokeIds = new Set<string>(
      circleIdxs.map((idx) => shapeInk[idx]?.id).filter((id): id is string => Boolean(id))
    );
    const replaceIds = new Set<string>(circleStrokeIds);
    const out: Stroke[] = [
      {
        id: uid(),
        points: circleStrokePoints(cx, cy, r),
        color,
        width,
      },
    ];

    let hasCenterVertex = false;
    // Nắn các đoạn thẳng / nét chữ L (2 bán kính) bên trong hình; giữ nguyên hoàn toàn chữ viết tay (như chữ O, R...)
    for (const st of ink) {
      if (circleStrokeIds.has(st.id)) continue;
      const poly = extractCleanPolyline(st.points);
      if (!poly) continue; // Chữ viết tay của giáo viên → không đụng tới!

      const snapped = poly.map((p) => snapPointToCircle(p, cx, cy, r));
      if (snapped.some((s) => s.onCenter)) hasCenterVertex = true;
      const pts = snapped.map((s) => s.pt);

      // Nếu là đoạn đơn không bám tâm/viền, cân ngang/dọc nhẹ cho sắc nét
      if (pts.length === 2 && !snapped[0].onCenter && !snapped[1].onCenter && !snapped[0].onRim && !snapped[1].onRim) {
        const [a, b] = snapAxisPair(pts[0], pts[1]);
        pts[0] = a;
        pts[1] = b;
      }

      replaceIds.add(st.id);
      out.push({
        id: uid(),
        points: pts,
        color: st.color || color,
        width,
      });
    }

    // Chấm tâm nhỏ gọn nếu có bán kính đi vào tâm (KHÔNG ghi chữ O/A/B tự bịa)
    if (hasCenterVertex) {
      out.push({
        id: uid(),
        points: circleStrokePoints(cx, cy, 3.2),
        color,
        width: width + 1,
      });
    }

    return {replaceIds, strokes: out, label: 'Đường tròn sắc nét'};
  }

  // 2) Elip
  const rd = detectRoundSketch(shapeInk);
  if (rd?.kind === 'ellipse') {
    const replaceIds = new Set(shapeInk.map((s) => s.id));
    return {
      replaceIds,
      strokes: [
        {
          id: uid(),
          points: ellipseStrokePoints(rd.cx, rd.cy, rd.r, rd.h, rd.ang ?? 0),
          color,
          width,
        },
      ],
      label: 'Elip sắc nét',
    };
  }

  // 3) Đa giác phẳng (tam giác, hình vuông, hình chữ nhật, hình bình hành, hình thang...)
  if (shapeInk.length >= 1 && shapeInk.length <= 8) {
    const pl = detectPlaneShapeFromStrokes(shapeInk);
    if (pl && pl.confidence >= 0.78 && pl.vertices2D.length >= 3) {
      // QUAN TRỌNG: pl.vertices2D nằm trong hệ chuẩn hóa [-2.5..2.5, -1.8..1.8] (y hướng lên).
      // Phải map ngược về đúng tọa độ pixel bảng (x, y) của nét gốc để hình không bị co về (0, 0)!
      let sx0 = Infinity, sx1 = -Infinity, sy0 = Infinity, sy1 = -Infinity;
      for (const st of shapeInk) {
        for (const p of st.points) {
          if (p.x < sx0) sx0 = p.x;
          if (p.x > sx1) sx1 = p.x;
          if (p.y < sy0) sy0 = p.y;
          if (p.y > sy1) sy1 = p.y;
        }
      }
      const cx = (sx0 + sx1) * 0.5;
      const cy = (sy0 + sy1) * 0.5;
      const diag = Math.hypot(sx1 - sx0, sy1 - sy0);
      const scaleInv = Math.max(diag, 1) / 3.8;
      const replaceIds = new Set(shapeInk.map((s) => s.id));
      const verts: Point[] = pl.vertices2D.map(([x, y]) => ({
        x: cx + x * scaleInv,
        y: cy - y * scaleInv,
      }));
      verts.push({...verts[0]}); // khép kín đa giác sắc nét
      return {
        replaceIds,
        strokes: [
          {
            id: uid(),
            points: verts,
            color,
            width,
          },
        ],
        label: pl.title || 'Hình phẳng sắc nét',
      };
    }
  }

  return null;
}

