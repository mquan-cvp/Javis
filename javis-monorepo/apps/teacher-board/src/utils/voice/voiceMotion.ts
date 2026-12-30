/**
 * Bộ hiểu lệnh điều khiển TƯƠNG ĐỐI / ĐỊNH TÍNH bằng giọng nói tiếng Việt (không cần đọc số cụ thể).
 *
 * Ví dụ:
 *  - "cuộn sắt tiến gần hơn đến với cuộn dây" / "đưa lõi sắt vào gần hơn" → trượt mượt `x` về tâm ống dây `0`
 *  - "đẩy lõi sắt vào trong cuộn dây" / "đưa lõi sắt vào giữa" → trượt mượt `x` tới `0`
 *  - "kéo lõi sắt ra xa" / "rút lõi sắt ra ngoài" → trượt mượt `x` ra khỏi ống dây
 *  - "đảo chiều dòng điện" / "tắt dòng điện" / "tăng dòng điện lên" / "tăng số vòng dây"
 *  - Tổng quát cho mọi mô hình có thanh trượt: "tăng độ sâu lên", "giảm khối lượng riêng vật", "đặt lại tham số"...
 */
import {PRESETS} from '../presets';
import {controlsOf, labelWords, type Control} from './speechGeneric';
import {fold, parseNumberAt, tokenize} from './viNumber';
import type {RelativeOp, VoiceMotionCommand} from './voiceParamBus';

export interface RelativeVoiceResult {
  templateId: string;
  command: VoiceMotionCommand;
  summary: string;
}

const QUESTION_RE =
  /\?|bao nhieu|tai sao|vi sao|la gi|nhu the nao|giai thich|chung minh|\btim\s/;
const FUNC_EXPR_RE = /\by\s*(?:=|bang\b)|\bf\s*\(\s*x|x\s*(?:²|\^|binh\b|mu\b)|\d\s*x\b/;

/** Có nhắc rõ mục tiêu tuyệt đối dạng "lên 5 mét", "thành 800", "bằng 10" → nhường cho `interpretSpeech` xử lý số tuyệt đối */
const ABSOLUTE_TARGET_RE = /\b(?:len|xuong|thanh|bang|dat|toi|den|la|o)\s+(?:am\s+)?\d/;

/** Nhận diện cụm từ nói về lõi sắt / nam châm điện (kể cả nói lệch "cuộn sắt", "thanh sắt", "cục sắt") */
const IRON_CORE_RE =
  /\b(?:loi sat|cuon sat|thanh sat|cuc sat|loi thep|thanh thep|nam cham dien|ong day|cuon day)\b/;

/** Trích khoảng cách tương đối tùy chọn (vd: "tiến gần thêm 4 cm" hoặc "gần hơn 3 phân") */
function extractRelativeAmount(folded: string): number | undefined {
  const m = /\b(?:them|bot|di|hon|khoang)?\s*(\d+(?:[.,]\d+)?)\s*(?:cm|xen\s*ti\s*met|xang\s*ti\s*met|phan|m|met|a|ampe|vong)?\b/.exec(
    folded,
  );
  if (!m) return undefined;
  const val = Number(m[1].replace(',', '.'));
  if (!Number.isFinite(val) || val <= 0) return undefined;
  return val;
}

function gripKeyOf(id: string): string | undefined {
  const d = PRESETS[id]?.data as {grip?: {key?: string}} | undefined;
  return d?.grip?.key;
}

function findMatchingControl(folded: string, ctls: Control[], openId: string): Control | undefined {
  const toks = tokenize(folded);
  let best: Control | undefined;
  let bestScore = 0;

  for (const c of ctls) {
    const lw = labelWords(c);
    let score = lw.words.filter((w) => toks.includes(w)).length * 2;
    if (lw.keyTok.length >= 2 && toks.includes(lw.keyTok)) score += 3;
    const joined = toks.join(' ');
    if (lw.seq.length >= 2 && joined.includes(lw.seq.join(' '))) score += 5;

    // Biệt danh vật lí đời thường giúp nhận đúng thanh trượt dù nói tắt
    const lbl = fold(c.label);
    if (/vi tri|loi sat|lech tam/.test(lbl) && /loi sat|cuon sat|thanh sat|vi tri/.test(folded)) score += 6;
    if (/dong dien/.test(lbl) && /dong dien|cuong do|ampe/.test(folded)) score += 6;
    if (/so vong/.test(lbl) && /so vong|vong day/.test(folded)) score += 6;
    if (/do sau/.test(lbl) && /do sau|sau hon|sau them|sau nhat|nong hon|nhung sau|chim|nhan chim|kich day|mat thoang|xuong sau/.test(folded)) score += 10;
    if (/khoi luong rieng.*vat/.test(lbl) && /vat|nang hon|nhe hon/.test(folded) && !/do sau|sau hon|sau them|sau nhat|xuong sau|chim|kich day|mat thoang/.test(folded)) score += 5;
    if (/khoi luong rieng.*chat long/.test(lbl) && /chat long|nuoc|dau/.test(folded)) score += 5;

    if (score > bestScore) {
      bestScore = score;
      best = c;
    }
  }

  if (best) return best;

  // Nếu không gọi tên đại lượng cụ thể mà chỉ nói "tiến gần hơn", "tăng lên", "kéo ra xa"... → ưu tiên thanh trượt `grip` của mô hình
  const gk = gripKeyOf(openId);
  if (gk) {
    const gCtl = ctls.find((c) => c.key === gk);
    if (gCtl) return gCtl;
  }
  return ctls[0];
}

function parseElectromagnetMotion(folded: string): RelativeVoiceResult | null {
  const tid = 'PHYS_ELECTROMAGNET';

  // 1) Đặt lại toàn bộ tham số
  if (/\b(?:dat lai|ve mac dinh|nhu ban dau|ve vi tri cu|reset)\b/.test(folded)) {
    return {
      templateId: tid,
      command: {targets: {x: 'reset', I: 'reset', N: 'reset'}, durationMs: 1100},
      summary: 'Đang đưa nam châm điện về trạng thái ban đầu…',
    };
  }

  // 2) Điều khiển dòng điện I
  if (/\b(?:doi chieu|dao chieu|nguoc chieu)\b/.test(folded)) {
    return {
      templateId: tid,
      command: {targets: {I: 'flip'}, durationMs: 900},
      summary: 'Đang đảo chiều dòng điện trong ống dây…',
    };
  }
  if (/\b(?:tat|ngat)\s+dong dien\b/.test(folded)) {
    return {
      templateId: tid,
      command: {params: {I: 0}, durationMs: 850},
      summary: 'Đang ngắt dòng điện (I → 0 A)…',
    };
  }
  if (/\bdong dien\b/.test(folded)) {
    if (/\b(?:tang|manh hon|lon hon|cao hon|nhieu hon|bat)\b/.test(folded)) {
      const amt = /\bthem\b/.test(folded) ? extractRelativeAmount(folded) : undefined;
      return {
        templateId: tid,
        command: {targets: {I: 'increase'}, ...(amt ? {amounts: {I: amt}} : {}), durationMs: 900},
        summary: 'Đang tăng cường độ dòng điện…',
      };
    }
    if (/\b(?:giam|yeu hon|nho hon|thap hon|it hon|bot)\b/.test(folded)) {
      const amt = /\bbot|di\b/.test(folded) ? extractRelativeAmount(folded) : undefined;
      return {
        templateId: tid,
        command: {targets: {I: 'decrease'}, ...(amt ? {amounts: {I: amt}} : {}), durationMs: 900},
        summary: 'Đang giảm cường độ dòng điện…',
      };
    }
  }

  // 3) Điều khiển số vòng dây N
  if (/\b(?:so vong|vong day)\b/.test(folded)) {
    if (/\b(?:tang|nhieu hon|them|lon hon)\b/.test(folded)) {
      return {
        templateId: tid,
        command: {targets: {N: 'increase'}, durationMs: 900},
        summary: 'Đang tăng số vòng dây N…',
      };
    }
    if (/\b(?:giam|it hon|bot|nho hon)\b/.test(folded)) {
      return {
        templateId: tid,
        command: {targets: {N: 'decrease'}, durationMs: 900},
        summary: 'Đang giảm số vòng dây N…',
      };
    }
  }

  // 4) Điều khiển vị trí lõi sắt x (trượt mượt như có người kéo)
  // 4.0a) Đẩy vô đẩy ra / đưa vào rút ra / di chuyển qua lại liên tục
  if (
    /\b(?:day\s*(?:(?:cuc|loi|thanh|cuon)\s+(?:sat|thep)\s+)?(?:vo|vao)\s*(?:roi\s*)?(?:day|keo|rut|dua)\s*ra|(?:day|keo|rut|dua)\s*(?:(?:cuc|loi|thanh|cuon)\s+(?:sat|thep)\s+)?ra\s*(?:roi\s*)?(?:day|dua|keo)\s*(?:vo|vao)|dua\s*(?:(?:cuc|loi|thanh|cuon)\s+(?:sat|thep)\s+)?(?:vo|vao)\s*(?:dua|rut|keo)\s*ra|ra\s*(?:vo|vao)\s*lien tuc|(?:vo|vao)\s*ra\s*lien tuc|qua\s*lai|tien\s*lui|day\s*qua\s*day\s*lai|keo\s*ra\s*keo\s*(?:vo|vao))\b/.test(
      folded,
    )
  ) {
    return {
      templateId: tid,
      command: {targets: {x: 'oscillate'}, durationMs: 7600},
      summary: 'Đang đẩy lõi sắt vào ra liên tục qua ống dây…',
    };
  }
  // 4.0b) Dừng chuyển động lõi sắt
  if (/\b(?:dung lai|ngung lai|ngung day|dung day|thoi day|dung chuyen dong)\b/.test(folded)) {
    return {
      templateId: tid,
      command: {targets: {x: 'stop'}, durationMs: 0},
      summary: 'Đã dừng chuyển động lõi sắt.',
    };
  }

  // 4a) Đưa vào chính giữa / vào hết trong cuộn dây
  if (
    /\b(?:vao giua|vo giua|chinh giua|vao tam|vo tam|vao han|vo han|vao het|vo het|day het|dua het|nam giua|chui het|sau ben trong|o giua)\b/.test(folded) ||
    (/(?:dua|day|cho|keo|di chuyen).*(?:vao trong|vo trong|vao ong day|vo ong day|vao cuon day|vo cuon day)/.test(folded) &&
      !/\b(?:gan hon|mot chut|them|nhich)\b/.test(folded))
  ) {
    return {
      templateId: tid,
      command: {targets: {x: 'center'}, durationMs: 1300},
      summary: 'Đang đẩy lõi sắt vào giữa cuộn dây…',
    };
  }

  // 4b) Tiến gần hơn đến cuộn dây (vd: "cuộn sắt tiến gần hơn đến với cuộn dây", "cục sắt đẩy vô", "đẩy cục sắt vô")
  if (
    /\b(?:tien gan|lai gan|gan hon|gan lai|sat hon|sat lai|tien vao|tien vo|di vao|di vo|nhich vao|nhich vo|dich gan|xich gan|xich lai|di chuyen gan|chay gan|chay lai gan|day vao|day vo|dua vao|dua vo|keo vo)\b/.test(
      folded,
    ) ||
    /\b(?:day|dua|keo|tien|nhich)\s+(?:cuc|loi|thanh|cuon)\s+(?:sat|thep)\s+(?:vo|vao)\b/.test(folded) ||
    (/\bgan\b/.test(folded) && /\b(?:cuon day|ong day|nam cham)\b/.test(folded))
  ) {
    const amt = extractRelativeAmount(folded);
    return {
      templateId: tid,
      command: {
        targets: {x: 'closer'},
        ...(amt ? {amounts: {x: amt}} : {}),
        durationMs: 1100,
      },
      summary: 'Đang đưa lõi sắt tiến gần cuộn dây…',
    };
  }

  // 4c) Kéo ra xa / lùi ra xa / rút ra ngoài
  if (
    /\b(?:ra xa|xa hon|keo ra|rut ra|lui ra|lui xa|lui lai|keo lui|day ra|tach ra|di ra|ra ngoai|roi xa|thao loi|lay loi ra)\b/.test(folded) ||
    /\b(?:day|dua|keo|rut|lui)\s+(?:cuc|loi|thanh|cuon)\s+(?:sat|thep)\s+ra\b/.test(folded)
  ) {
    if (/\b(?:het|han|hoan toan|ra ngoai han)\b/.test(folded)) {
      return {
        templateId: tid,
        command: {targets: {x: 'reset'}, durationMs: 1250},
        summary: 'Đang rút hẳn lõi sắt ra khỏi ống dây…',
      };
    }
    const amt = extractRelativeAmount(folded);
    return {
      templateId: tid,
      command: {
        targets: {x: 'farther'},
        ...(amt ? {amounts: {x: amt}} : {}),
        durationMs: 1100,
      },
      summary: 'Đang kéo lõi sắt ra xa cuộn dây…',
    };
  }

  // 4d) Dịch sang trái / sang phải
  if (/\b(?:sang phai|qua phai|ve ben phai|ve phia phai)\b/.test(folded)) {
    const amt = extractRelativeAmount(folded) ?? 6;
    return {
      templateId: tid,
      command: {deltas: {x: amt}, durationMs: 1000},
      summary: 'Đang trượt lõi sắt sang phải…',
    };
  }
  if (/\b(?:sang trai|qua trai|ve ben trai|ve phia trai)\b/.test(folded)) {
    const amt = extractRelativeAmount(folded) ?? 6;
    return {
      templateId: tid,
      command: {deltas: {x: -amt}, durationMs: 1000},
      summary: 'Đang trượt lõi sắt sang trái…',
    };
  }

  return null;
}

/**
 * Phân tích câu nói điều khiển tương đối / chuyển động mượt cho mô hình đang mở (hoặc Nam châm điện khi nhắc rõ lõi/cuộn sắt).
 */
export function parseRelativeVoiceMotion(
  transcript: string,
  openTemplateId?: string,
): RelativeVoiceResult | null {
  const folded = fold(transcript).trim();
  if (!folded || QUESTION_RE.test(folded) || FUNC_EXPR_RE.test(folded.replace(/²/g, '^'))) {
    return null;
  }

  // Câu có số đích tuyệt đối rõ ràng (vd "tăng độ sâu lên 5 mét", "khối lượng riêng vật 800") → để interpretSpeech xử lý
  if (ABSOLUTE_TARGET_RE.test(folded) && !/\b(?:them|bot|hon|nua)\b/.test(folded)) {
    return null;
  }

  // Nhánh chuyên biệt cho Nam châm điện (lõi sắt / "cuộn sắt" + cuộn dây / ống dây)
  if (openTemplateId === 'PHYS_ELECTROMAGNET' || IRON_CORE_RE.test(folded)) {
    const em = parseElectromagnetMotion(folded);
    if (em) return em;
  }

  // Nhánh tổng quát cho bất kỳ mô hình nào đang mở có thanh trượt
  if (!openTemplateId) return null;
  const ctls = controlsOf(openTemplateId);
  if (!ctls.length) return null;

  // Nếu có số xuất hiện mà không đi kèm từ tương đối ("thêm", "bớt", "hơn", "nữa") thì nhường cho interpretSpeech.
  // Bỏ qua các từ tiếng Việt sau khi bỏ dấu trùng với chữ số: "độ sâu" (sau ≠ 6), "một chút/ít/tí/nửa" (mot ≠ số đo).
  const toks = tokenize(folded);
  let hasNumber = false;
  for (let i = 0; i < toks.length; i++) {
    const tok = toks[i];
    const prev = toks[i - 1];
    const next = toks[i + 1];
    if (tok === 'sau' && (prev === 'do' || prev === 'chim' || prev === 'xuong' || next === 'hon' || next === 'len' || next === 'xuong' || next === 'nhat' || next === 'kich' || next === 'them')) continue;
    if (tok === 'mot' && (next === 'chut' || next === 'it' || next === 'ti' || next === 'nua')) continue;
    if (tok === 'tu' && next === 'dau') continue;
    if (parseNumberAt(toks, i)) {
      hasNumber = true;
      break;
    }
  }
  if (hasNumber && !/\b(?:them|bot|hon|nua)\b/.test(folded)) {
    return null;
  }

  if (/\b(?:dat lai tham so|dat lai|ve mac dinh|nhu ban dau|reset|thiet lap lai|tu dau)\b/.test(folded)) {
    const targets: Record<string, RelativeOp> = {};
    for (const c of ctls) targets[c.key] = 'reset';
    return {
      templateId: openTemplateId,
      command: {targets, durationMs: 1000},
      summary: 'Đang đặt lại các tham số về mặc định…',
    };
  }

  let op: RelativeOp | null = null;
  if (/\b(?:toi da|het co|lon nhat|cao nhat|sau nhat|cuc dai|kich day|het muc|max)\b/.test(folded)) op = 'max';
  else if (/\b(?:toi thieu|nho nhat|thap nhat|cuc tieu|sat mat thoang|mat thoang|min)\b/.test(folded)) op = 'min';
  else if (/\b(?:vao giua|o giua|chinh giua|trung tam|ve giua)\b/.test(folded)) op = 'center';
  else if (/\b(?:dao chieu|doi chieu|nguoc chieu)\b/.test(folded)) op = 'flip';
  else if (/\b(?:tien gan|lai gan|gan hon|sat hon|day vao|dua vao)\b/.test(folded)) op = 'closer';
  else if (/\b(?:ra xa|xa hon|keo ra|rut ra|lui ra)\b/.test(folded)) op = 'farther';
  else if (/\b(?:tang|lon hon|cao hon|sau hon|sau them|xuong sau|chim sau|nhan chim|manh hon|nhanh hon|nang hon|nhieu hon|nhich len|day len)\b/.test(folded))
    op = 'increase';
  else if (/\b(?:giam|nho hon|thap hon|nong hon|yeu hon|cham hon|nhe hon|it hon|ha xuong|keo xuong|dua len|noi len|bot)\b/.test(folded))
    op = 'decrease';

  if (!op) return null;

  const targetCtl = findMatchingControl(folded, ctls, openTemplateId);
  if (!targetCtl) return null;

  const amt = hasNumber ? extractRelativeAmount(folded) : undefined;
  const label = targetCtl.label.replace(/\([^)]*\)/g, '').trim();
  const actionLabel: Record<RelativeOp, string> = {
    closer: 'Đang đưa gần hơn',
    farther: 'Đang kéo ra xa hơn',
    center: 'Đang đưa về vị trí trung tâm',
    oscillate: 'Đang di chuyển vào ra liên tục',
    stop: 'Đã dừng',
    increase: 'Đang tăng',
    decrease: 'Đang giảm',
    max: 'Đang tăng tối đa',
    min: 'Đang giảm tối thiểu',
    flip: 'Đang đảo chiều',
    reset: 'Đang đặt lại',
  };

  return {
    templateId: openTemplateId,
    command: {
      targets: {[targetCtl.key]: op},
      ...(amt ? {amounts: {[targetCtl.key]: amt}} : {}),
      durationMs: 1050,
    },
    summary: `${actionLabel[op]}: ${label}…`,
  };
}

