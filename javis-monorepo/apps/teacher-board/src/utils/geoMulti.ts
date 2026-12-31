/**
 * Bộ phân tích đa hình học (multi-figure), bố cục không chồng lấn trong khung chiếu chuẩn
 * (110–980 × 100–760 px) và cập nhật nối tiếp đúng mục tiêu từng hình theo lời nói.
 */
import {
  normalizeProblem,
  parseGeometryProblem,
  type GeoScene,
} from './geometryProblem';
import {layoutGeo, type GeoLayout} from './geoTools';

export interface GeoBox {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export interface BoardGeoFigure {
  id: string;
  scene: GeoScene;
  src: string;
  origin: {x: number; y: number};
  layout: GeoLayout;
  box: GeoBox;
}

export interface MultiGeometryResult {
  figures: BoardGeoFigure[];
  errors: string[];
}

export interface VoiceGeometryStepResult {
  handled: boolean;
  figures: BoardGeoFigure[];
  /** Các ID hình cần thay thế/xóa trên canvas */
  replaceIds: string[];
  /** Các hình mới/đã cập nhật cần vẽ lại lên canvas */
  upsert: BoardGeoFigure[];
  /** Lý do từ chối khi vi phạm bất đẳng thức hình học (giữ nguyên hình hợp lệ cũ) */
  error?: string;
}

export const DEFAULT_BOARD_BOUNDS: GeoBox = {x0: 110, y0: 100, x1: 980, y1: 760};

const FIGURE_STARTER_BODY =
  '(?:(?:cho|vẽ|ve|dựng|dung|vẽ\\s+thêm|ve\\s+them|thêm|them)\\s+)?(?:(?:một|mot)\\s+)?(?:tam gi[aá]c|t[uứ] gi[aá]c|ng[uũ] gi[aá]c|l[uụ]c gi[aá]c|h[iì]nh\\s+(?:vu[oô]ng|ch[uữ] nh[aậ]t|b[iì]nh h[aà]nh|thoi|thang|ch[oó]p|h[oộ]p|l[aậ]p ph[uư][oơ]ng|l[aă]ng tr[uụ]|n[oó]n|tr[uụ]|c[aầ]u)|t[uứ] di[eệ]n|l[aă]ng tr[uụ]|[đd][uư][oờ]ng tr[oò]n)(?![\\p{L}])';

const HAS_BASE_FIGURE_RE = new RegExp(
  '(?:tam gi[aá]c|t[uứ] gi[aá]c|ng[uũ] gi[aá]c|l[uụ]c gi[aá]c|h[iì]nh\\s+(?:vu[oô]ng|ch[uữ] nh[aậ]t|b[iì]nh h[aà]nh|thoi|thang|ch[oó]p|h[oộ]p|l[aậ]p ph[uư][oơ]ng|l[aă]ng tr[uụ]|n[oó]n|tr[uụ]|c[aầ]u)|t[uứ] di[eệ]n|l[aă]ng tr[uụ]|[đd][uư][oờ]ng tr[oò]n)(?![\\p{L}])',
  'iu',
);

const STARTS_BASE_FIGURE_RE = new RegExp(`^\\s*${FIGURE_STARTER_BODY}`, 'iu');

/** Các cụm quan hệ ngay trước "và"/"với" hoặc trước tên hình khiến hình phía sau PHỤ THUỘC vào hình trước (KHÔNG tách) */
const RELATIONAL_TAIL_RE =
  /(?:nội tiếp|ngoại tiếp|cắt|tiếp xúc(?:\s+với)?|tâm|của|tới|đến|thuộc|nằm\s*(?:ngoài|trong|trên)|có\s+đáy(?:\s+là)?|đáy\s+là|là)\s*$/iu;

const RELATIONAL_RIGHT_RE =
  /^\s*(?:(?:cho|vẽ|dựng)\s+)?(?:đường tròn\s+(?:ngoại tiếp|nội tiếp|đường kính\s+[A-Z]'?[A-Z]'?)|tam giác\s+[A-Z]{3}\s+nội tiếp)/iu;

const SPLIT_CANDIDATE_RE = new RegExp(
  `(?:,\\s*(?:và|va)\\s+|,\\s*|\\s+)(?:cùng\\s+với|cung\\s+voi|và|va|với|voi)\\s+(?=${FIGURE_STARTER_BODY})|,\\s+(?=${FIGURE_STARTER_BODY})`,
  'giu',
);

/** Trích các tên đỉnh chữ hoa xuất hiện trong một đoạn văn bản đã chuẩn hóa */
export function extractPointNames(text: string): Set<string> {
  const norm = normalizeProblem(text);
  const pts = new Set<string>();
  // Loại bỏ đơn vị / ký hiệu độ dài chuẩn trước khi lấy tên điểm
  const cleaned = norm.replace(/\b(?:cm|dm|mm|dam|hm|km|sin|cos|tan)\b/gi, ' ').replace(/(?<![A-Za-z])R\s*=/g, ' ');
  for (const m of cleaned.matchAll(/[A-Z]'?/g)) {
    pts.add(m[0]);
  }
  return pts;
}

/**
 * Tách một câu nói chứa nhiều hình độc lập ("Cho tam giác ABC và tam giác HGK",
 * "Vẽ tam giác ABC và đường tròn tâm O bán kính 3 cm", "Cho hình vuông ABCD và hình chữ nhật MNPQ")
 * thành từng câu độc lập mà KHÔNG phá vỡ các cụm nội bộ của 1 hình ("giao của BD và AC", "nối C và D", "AB = 5 cm và AC = 2 cm").
 */
export function splitIndependentFigures(raw: string): string[] {
  const text = (raw || '').trim();
  if (!text) return [];

  const splitPoints: {start: number; end: number}[] = [];
  for (const m of text.matchAll(SPLIT_CANDIDATE_RE)) {
    if (m.index === undefined) continue;
    splitPoints.push({start: m.index, end: m.index + m[0].length});
  }
  if (!splitPoints.length) return [text];

  const chunks: string[] = [];
  let cursor = 0;

  for (const sp of splitPoints) {
    const leftRaw = text.slice(cursor, sp.start).trim();
    const rightRaw = text.slice(sp.end).trim();
    if (!leftRaw || !rightRaw) continue;
    if (!HAS_BASE_FIGURE_RE.test(leftRaw)) continue;
    if (RELATIONAL_TAIL_RE.test(leftRaw)) continue;
    if (RELATIONAL_RIGHT_RE.test(rightRaw)) continue;

    // Kiểm tra tên đỉnh của hình mới phía sau không trùng với hình phía trước (tránh tách "tam giác ABC và đường tròn đường kính AB")
    const leftPts = extractPointNames(leftRaw);
    const rightHead = rightRaw.split(/[,;.]/)[0] ?? rightRaw;
    const rightPts = extractPointNames(rightHead);
    let overlap = false;
    for (const p of rightPts) {
      if (leftPts.has(p)) {
        overlap = true;
        break;
      }
    }
    if (overlap && rightPts.size > 0) continue;

    chunks.push(leftRaw);
    cursor = sp.end;
  }

  const tail = text.slice(cursor).trim();
  if (tail) chunks.push(tail);
  return chunks.length ? chunks : [text];
}

function makeLayoutFigure(
  id: string,
  scene: GeoScene,
  src: string,
  origin: {x: number; y: number},
): BoardGeoFigure {
  const layout = layoutGeo(scene, scene.parts.length - 1, origin);
  return {
    id,
    scene,
    src,
    origin,
    layout,
    box: {x0: layout.ax, y0: layout.ay, x1: layout.ax + layout.w, y1: layout.ay + layout.h},
  };
}

/** Phóng/thu đều `scene.view.k` (giữ nguyên 100% tỉ lệ đẳng hướng X/Y) */
function cloneWithScale(scene: GeoScene, factor: number): GeoScene {
  if (Math.abs(factor - 1) < 1e-4) return scene;
  return {
    ...scene,
    view: {
      ...scene.view,
      k: scene.view.k * factor,
    },
  };
}

/**
 * Bố cục 1 hoặc nhiều hình cạnh nhau gọn gàng trong khung chiếu chuẩn (`110–980 × 100–760 px`),
 * đảm bảo không chồng lấn bounding box và giữ nguyên hệ số tỉ lệ đẳng hướng của từng hình.
 */
export function layoutFiguresSideBySide(
  items: {id: string; scene: GeoScene; src: string}[],
  bounds: GeoBox = DEFAULT_BOARD_BOUNDS,
): BoardGeoFigure[] {
  if (!items.length) return [];
  const gap = 44;
  const maxW = bounds.x1 - bounds.x0;
  const maxH = bounds.y1 - bounds.y0;

  // Nếu nhiều hình cùng có số đo thực tế (cm / bán kính > 1), dùng chung một hệ số tỉ lệ `view.k` (px/cm)
  // để độ dài pixel giữa các hình phản ánh đúng tỉ số độ dài thật (vd: AB = 5 cm và HG = 10 cm ⇒ HG_px / AB_px = 2.0)
  const metricFlags = items.map(
    (it) =>
      (it.scene.measures?.length ?? 0) > 0 ||
      Boolean(it.scene.rigid) ||
      (it.scene.circles?.length ?? 0) > 0,
  );
  const metricIndices = metricFlags.map((ok, i) => (ok ? i : -1)).filter((i) => i >= 0);
  let normalizedItems = items;
  if (metricIndices.length >= 2) {
    const sharedK = Math.min(...metricIndices.map((i) => items[i].scene.view.k));
    normalizedItems = items.map((it, i) =>
      metricFlags[i]
        ? {
            ...it,
            scene: {
              ...it.scene,
              view: {...it.scene.view, k: sharedK},
            },
          }
        : it,
    );
  }

  // Đo kích thước tự nhiên của từng hình ở góc (0, 0)
  let scaled = normalizedItems.map((it) => {
    const L0 = layoutGeo(it.scene, it.scene.parts.length - 1, {x: 0, y: 0});
    return {...it, scene: it.scene, nat: L0};
  });

  // Nếu có hình vượt chiều cao khung → thu ĐỀU tất cả hình theo cùng 1 hệ số để bảo toàn tỉ lệ chung `px/cm`
  const maxNatH = Math.max(...scaled.map((it) => it.nat.h));
  if (maxNatH > maxH) {
    const hFactor = Math.max(0.15, (maxH - 24 - 64) / Math.max(1, maxNatH - 64));
    scaled = scaled.map((it) => {
      const sc = cloneWithScale(it.scene, hFactor);
      return {...it, scene: sc, nat: layoutGeo(sc, sc.parts.length - 1, {x: 0, y: 0})};
    });
  }

  // Nếu tổng chiều rộng ngang vượt khung → thu đều `view.k` (tính trừ phần lề PAD cố định của layoutGeo) để đặt ngang vừa khít khung
  for (let pass = 0; pass < 3; pass++) {
    const totalW = scaled.reduce((s, it) => s + it.nat.w, 0) + gap * Math.max(0, scaled.length - 1);
    if (totalW <= maxW) break;
    const padPerFig = 64; // 2 * PAD cố định trong layoutGeo không co theo view.k
    const availGeomW = Math.max(80, maxW - gap * Math.max(0, scaled.length - 1) - padPerFig * scaled.length);
    const sumGeomW = Math.max(1, scaled.reduce((s, it) => s + Math.max(10, it.nat.w - padPerFig), 0));
    const f = Math.min(0.98, availGeomW / sumGeomW);
    scaled = scaled.map((it) => {
      const sc = cloneWithScale(it.scene, f);
      return {...it, scene: sc, nat: layoutGeo(sc, sc.parts.length - 1, {x: 0, y: 0})};
    });
  }

  const finalTotalW = scaled.reduce((s, it) => s + it.nat.w, 0) + gap * Math.max(0, scaled.length - 1);
  let curX = bounds.x0 + Math.max(0, (maxW - finalTotalW) / 2);

  return scaled.map((it) => {
    const topY = bounds.y0 + Math.max(0, Math.min(maxH - it.nat.h, (maxH - it.nat.h) / 2));
    // Vì layoutGeo dịch ax = origin.x + nat.ax, đặt origin sao cho ax === curX và ay === topY
    const origin = {
      x: Math.round(curX - it.nat.ax),
      y: Math.round(topY - it.nat.ay),
    };
    const placed = makeLayoutFigure(it.id, it.scene, it.src, origin);
    curX = placed.box.x1 + gap;
    return placed;
  });
}

export function boxesOverlap(a: GeoBox, b: GeoBox, pad = 0): boolean {
  return !(a.x1 + pad <= b.x0 || b.x1 + pad <= a.x0 || a.y1 + pad <= b.y0 || b.y1 + pad <= a.y0);
}

/** Phân tích câu nói có 1 hoặc nhiều hình độc lập và bố cục không chồng chéo */
export function parseMultiGeometry(
  raw: string,
  bounds: GeoBox = DEFAULT_BOARD_BOUNDS,
): MultiGeometryResult {
  const chunks = splitIndependentFigures(raw);
  const parsedItems: {id: string; scene: GeoScene; src: string}[] = [];
  const errors: string[] = [];

  chunks.forEach((chunk, idx) => {
    const res = parseGeometryProblem(chunk);
    if (res.scene) {
      parsedItems.push({id: `geo-multi-${idx + 1}`, scene: res.scene, src: chunk});
    } else if (res.ignored.length > 0) {
      errors.push(...res.ignored);
    }
  });

  return {
    figures: layoutFiguresSideBySide(parsedItems, bounds),
    errors,
  };
}

function hasSceneChanged(prev: GeoScene, next: GeoScene): boolean {
  if (
    Object.keys(next.pts).length !== Object.keys(prev.pts).length ||
    next.edges.length !== prev.edges.length ||
    next.aux.length !== prev.aux.length ||
    next.parts.length !== prev.parts.length ||
    (next.circles?.length ?? 0) !== (prev.circles?.length ?? 0) ||
    (next.sections?.length ?? 0) !== (prev.sections?.length ?? 0)
  ) {
    return true;
  }
  for (const k of Object.keys(next.pts)) {
    const a = prev.pts[k];
    const b = next.pts[k];
    if (!a || !b || Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) > 1e-3) return true;
  }
  for (let i = 0; i < (next.circles?.length ?? 0); i++) {
    const ca = prev.circles?.[i];
    const cb = next.circles?.[i];
    if (!ca || !cb || Math.abs(ca.r - cb.r) > 1e-3) return true;
  }
  if (JSON.stringify(prev.measures ?? []) !== JSON.stringify(next.measures ?? [])) return true;
  return false;
}

const isMetricRejection = (ignored: string[]) =>
  ignored.some((s) => /Vi phạm bất đẳng thức|phải lớn hơn|vượt quá đường kính/i.test(s));

/**
 * Xử lý 1 lượt nói nối tiếp trên trạng thái bảng hiện tại (hỗ trợ cả 1 hình lẫn nhiều hình độc lập):
 * - Câu có nhiều hình độc lập → tách và bố cục cạnh nhau không chồng chéo.
 * - Câu cập nhật số đo / dựng thêm yếu tố ("AB bằng 5 cm", "HG bằng 4 cm", "AC bằng 2 mm") →
 *   tự định vị ĐÚNG hình chứa các đỉnh tương ứng để cập nhật và giữ nguyên các hình còn lại.
 * - Nếu số đo mới vi phạm bất đẳng thức tam giác → từ chối cập nhật, giữ nguyên hình hợp lệ cũ và trả lỗi.
 */
export function applyVoiceGeometryStep(
  existing: BoardGeoFigure[],
  utterance: string,
  bounds: GeoBox = DEFAULT_BOARD_BOUNDS,
): VoiceGeometryStepResult {
  const text = (utterance || '').trim();
  if (!text) return {handled: false, figures: existing, replaceIds: [], upsert: []};

  // 0) Xóa sạch cả bảng hoặc xóa cục bộ 1 hình cụ thể ("xóa tam giác HGK", "xóa đường tròn O")
  if (existing.length > 0 && /^\s*(?:xóa|bỏ|ẩn)\s+(?:hết|toàn bộ|tất cả|cả bảng|bảng)\s*$/iu.test(text)) {
    return {
      handled: true,
      figures: [],
      replaceIds: existing.map((f) => f.id),
      upsert: [],
    };
  }
  if (existing.length > 0 && /^\s*(?:xóa|bỏ|ẩn)\s+(?:tam giác|tứ giác|hình|đường tròn)(?![\p{L}])/iu.test(text)) {
    const delPts = extractPointNames(text);
    if (delPts.size > 0) {
      const target = existing.find((f) => {
        const fp = Object.keys(f.scene.pts).filter((n) => !n.startsWith('#'));
        return fp.some((p) => delPts.has(p));
      });
      if (target) {
        const rest = existing.filter((f) => f.id !== target.id);
        return {
          handled: true,
          figures: rest,
          replaceIds: [target.id],
          upsert: [],
        };
      }
    }
    // Lệnh xóa gọi tên hình không tồn tại trên bảng → bỏ qua an toàn, TUYỆT ĐỐI không dựng hình mới từ câu "xóa ..."
    return {handled: true, figures: existing, replaceIds: [], upsert: []};
  }

  const chunks = splitIndependentFigures(text);

  // 1) Câu chứa nhiều hình độc lập trong cùng 1 câu nói ("Cho tam giác ABC và tam giác HGK")
  if (chunks.length >= 2) {
    const multi = parseMultiGeometry(text, bounds);
    if (multi.figures.length > 0) {
      return {
        handled: true,
        figures: multi.figures,
        replaceIds: existing.map((f) => f.id),
        upsert: multi.figures,
        ...(multi.errors.length ? {error: multi.errors[0]} : {}),
      };
    }
    if (multi.errors.length > 0) {
      return {handled: true, figures: existing, replaceIds: [], upsert: [], error: multi.errors[0]};
    }
  }

  // 2) Định vị hình mục tiêu trong danh sách hình đang có nếu câu nói tham chiếu đỉnh của một hình cụ thể
  const refPts = extractPointNames(text);
  const startsNew = STARTS_BASE_FIGURE_RE.test(text);
  const explicitAdd = /^\s*(?:vẽ\s+thêm|thêm|kèm(?:\s+theo)?)(?![\p{L}])/iu.test(text);

  const findBestTarget = (): BoardGeoFigure | null => {
    if (!existing.length) return null;
    if (refPts.size > 0) {
      let best: BoardGeoFigure | null = null;
      let bestScore = 0;
      for (const fig of existing) {
        const figPts = Object.keys(fig.scene.pts).filter((n) => !n.startsWith('#'));
        let score = 0;
        for (const p of figPts) if (refPts.has(p)) score++;
        if (score > 0 && score >= bestScore) {
          bestScore = score;
          best = fig;
        }
      }
      if (best) return best;
    }
    return null;
  };

  const tryUpdateTarget = (target: BoardGeoFigure): VoiceGeometryStepResult | null => {
    const combined = `${target.src}; ${text}`;
    const res = parseGeometryProblem(combined);
    if (!res.scene) {
      if (isMetricRejection(res.ignored)) {
        return {
          handled: true,
          figures: existing,
          replaceIds: [],
          upsert: [],
          error: res.ignored[0],
        };
      }
      return null;
    }
    if (!hasSceneChanged(target.scene, res.scene)) {
      // Nếu câu nói chỉ gán lại cùng một giá trị số đo tương đương (vd "AC = 2 cm" -> "AC = 20 mm")
      // hoặc nối 2 điểm đã có đoạn nối trên hình (vd "nối A và H" sau khi H là chân đường cao từ A) → vẫn coi là đã xử lý hợp lệ
      const normUtter = normalizeProblem(text);
      const isIdempotentCmd =
        /(?<![A-Za-z'])[A-Z]'?[A-Z]'?\s*=\s*\d+(?:[.,]\d+)?\s*(?:mm|cm|dm|dam|hm|km|m)?(?![\p{L}A-Za-z'°])/u.test(normUtter) ||
        /(?:bán kính|đường kính|cạnh)\s*(?:=|bằng|dài)?\s*\d+(?:[.,]\d+)?\s*(?:mm|cm|dm|dam|hm|km|m)?/iu.test(normUtter) ||
        /(?:nối|kẻ|vẽ)\s+(?:đoạn\s+|đường\s+)?(?:(?:điểm\s+)?[A-Z]'?\s*(?:và|với|,)\s*(?:điểm\s+)?[A-Z]'?|[A-Z]'?[A-Z]'?)/iu.test(normUtter);
      if (isIdempotentCmd) {
        return {handled: true, figures: existing, replaceIds: [], upsert: []};
      }
      return null;
    }

    const updatedRaw = makeLayoutFigure(target.id, res.scene, combined, target.origin);
    const others = existing.filter((f) => f.id !== target.id);
    // Nếu hình vừa cập nhật vẫn nằm gọn và không đè hình khác → giữ nguyên chỗ cũ; ngược lại bố cục lại gọn gàng
    const collides = others.some((o) => boxesOverlap(updatedRaw.box, o.box, 12));
    const outOfBounds =
      updatedRaw.box.x0 < bounds.x0 - 20 ||
      updatedRaw.box.x1 > bounds.x1 + 20 ||
      updatedRaw.box.y0 < bounds.y0 - 20 ||
      updatedRaw.box.y1 > bounds.y1 + 20;

    if (!collides && !outOfBounds) {
      const nextList = existing.map((f) => (f.id === target.id ? updatedRaw : f));
      return {
        handled: true,
        figures: nextList,
        replaceIds: [target.id],
        upsert: [updatedRaw],
      };
    }

    const relaid = layoutFiguresSideBySide(
      existing.map((f) => (f.id === target.id ? {id: f.id, scene: res.scene!, src: combined} : {id: f.id, scene: f.scene, src: f.src})),
      bounds,
    );
    return {
      handled: true,
      figures: relaid,
      replaceIds: existing.map((f) => f.id),
      upsert: relaid,
    };
  };

  if (existing.length > 0 && !explicitAdd) {
    const target = findBestTarget();
    // Nếu câu nói tham chiếu đỉnh của hình đã có và KHÔNG mở đầu bằng tên đa giác/khối độc lập mới
    // (hoặc là đường tròn gắn vào đỉnh đã có như "Vẽ đường tròn đường kính AH") → ưu tiên ghép vào đúng hình đó
    const startsNewPolygon = /^\s*(?:cho\s+|vẽ\s+)?(?:tam giác|tứ giác|hình\s+(?:vuông|chữ nhật|bình hành|thoi|thang|chóp|hộp|lập phương|lăng trụ|nón|trụ|cầu)|tứ diện|lăng trụ)(?![\p{L}])/iu.test(text);
    if (target && !startsNewPolygon) {
      const upd = tryUpdateTarget(target);
      if (upd) return upd;
    }
  }

  // 3) Thử dựng như 1 hình độc lập mới
  const direct = parseGeometryProblem(text);
  if (direct.scene) {
    const newId = `geo-${existing.length + 1}`;
    if (explicitAdd && existing.length > 0) {
      const all = layoutFiguresSideBySide(
        [...existing.map((f) => ({id: f.id, scene: f.scene, src: f.src})), {id: newId, scene: direct.scene, src: text}],
        bounds,
      );
      return {
        handled: true,
        figures: all,
        replaceIds: existing.map((f) => f.id),
        upsert: all,
      };
    }
    const placed = layoutFiguresSideBySide([{id: newId, scene: direct.scene, src: text}], bounds);
    return {
      handled: true,
      figures: placed,
      replaceIds: existing.map((f) => f.id),
      upsert: placed,
    };
  }
  if (isMetricRejection(direct.ignored)) {
    return {
      handled: true,
      figures: existing,
      replaceIds: [],
      upsert: [],
      error: direct.ignored[0],
    };
  }

  // 4) Câu nối tiếp không nhắc rõ tên đỉnh (vd: "bán kính 50 mm", "gọi M là trung điểm ...") → thử ghép vào hình gần nhất
  if (existing.length > 0 && !startsNew) {
    const latest = existing[existing.length - 1];
    const upd = tryUpdateTarget(latest);
    if (upd) return upd;
  }

  return {handled: false, figures: existing, replaceIds: [], upsert: []};
}
