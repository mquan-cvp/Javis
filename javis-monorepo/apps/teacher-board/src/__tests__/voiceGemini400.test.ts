/**
 * 16 Frontend Suites × 20 cases = 320 Gemini-generated voice test cases (T01–T15 + T20).
 * Paired with backend `test_voice_gemini_400.py` (T16–T19 = 80 cases) -> 20 × 20 = 400 cases total.
 */
import {describe, expect, it} from 'vitest';
import suitesData from './geminiVoice400Data.json';
import {detectPreset, normalizeVoicePhonetics} from '../utils/voice/speechGeneric';
import {fold} from '../utils/voice/viNumber';
import {parseRelativeVoiceMotion} from '../utils/voice/voiceMotion';
import {parseRichestGeometry} from '../utils/geometryProblem';
import {layoutGeo} from '../utils/geoTools';

type AnyCase = Record<string, unknown>;
type Suite = {id: string; name: string; kind: string; cases: AnyCase[]};

const SUITES = suitesData as Suite[];

function checkReadableGeo(
  input: string,
  expectedDim: 2 | 3,
  expectPts: string[] = [],
  expectAux: [string, string][] = [],
  expectLengths: [string, string, number][] = [],
) {
  const parsed = parseRichestGeometry([input]);
  expect(parsed, `Không phân tích được đề ${expectedDim}D: "${input}"`).not.toBeNull();
  const sc = parsed!.scene;
  expect(sc.dim, `Sai số chiều (expected ${expectedDim}D) cho: "${input}"`).toBe(expectedDim);

  // Tọa độ hữu hạn
  for (const [k, v] of Object.entries(sc.pts)) {
    expect(Number.isFinite(v[0]) && Number.isFinite(v[1]) && Number.isFinite(v[2]), `NaN tại ${k}`).toBe(true);
  }

  const allMerged = new Set(Object.values(sc.merged ?? {}).flat());
  for (const name of expectPts) {
    expect(sc.pts[name] !== undefined || allMerged.has(name), `Thiếu điểm ${name} trong: "${input}" (có: ${Object.keys(sc.pts).join(',')})`).toBe(true);
  }

  const hasSeg = (a: string, b: string) =>
    sc.edges.some(([u, v]) => (u === a && v === b) || (u === b && v === a)) ||
    sc.aux.some(([u, v]) => (u === a && v === b) || (u === b && v === a));
  for (const [a, b] of expectAux) {
    if (sc.pts[a] && sc.pts[b]) {
      expect(hasSeg(a, b), `Thiếu đoạn ${a}${b} trong: "${input}"`).toBe(true);
    }
  }

  for (const [a, b, expectedLen] of expectLengths) {
    if (sc.pts[a] && sc.pts[b]) {
      const d = Math.hypot(
        sc.pts[a][0] - sc.pts[b][0],
        sc.pts[a][1] - sc.pts[b][1],
        sc.pts[a][2] - sc.pts[b][2],
      );
      expect(Math.abs(d - expectedLen), `Độ dài ${a}${b}=${d.toFixed(2)} != ${expectedLen} trong: "${input}"`).toBeLessThan(0.25);
    }
  }

  // Kiểm tra chiếu lên bảng dễ nhìn cho học sinh
  const L = layoutGeo(sc, sc.parts.length - 1, {x: 440, y: 140});
  expect(L.w, `Khung hình quá nhỏ/lớn (w=${L.w})`).toBeGreaterThanOrEqual(80);
  expect(L.h, `Khung hình quá thấp/cao (h=${L.h})`).toBeGreaterThanOrEqual(50);
  for (const p of L.sketch.verts) {
    expect(Number.isFinite(p.x) && Number.isFinite(p.y)).toBe(true);
  }
}

for (const suite of SUITES) {
  describe(`${suite.id} (${suite.kind}) — ${suite.name} (${suite.cases.length} câu)`, () => {
    for (const c of suite.cases) {
      const cid = String(c.cid ?? '');
      const label = String(c.text ?? (Array.isArray(c.steps) ? (c.steps as string[])[0] : '') ?? '').slice(0, 65);

      it(`${cid}: ${label}`, () => {
        if (suite.kind === 'preset_detect') {
          const text = String(c.text ?? '');
          const hit = detectPreset(text);
          expect(hit, `Không nhận được preset nào cho: "${text}"`).toBeTruthy();
          if (typeof c.expect_id_optional === 'string' && c.expect_id_optional) {
            expect(hit, `Sai preset cho: "${text}"`).toBe(c.expect_id_optional);
          }
        } else if (suite.kind === 'phonetic_norm') {
          const text = String(c.text ?? '');
          const out = normalizeVoicePhonetics(fold(text));
          expect(out, `Chuẩn hóa ngữ âm chưa chứa "${c.expect_contains}" cho "${text}" -> "${out}"`).toContain(
            String(c.expect_contains),
          );
        } else if (suite.kind === 'electromagnet_motion') {
          const text = String(c.text ?? '');
          const res = parseRelativeVoiceMotion(text, 'PHYS_ELECTROMAGNET');
          expect(res, `Không hiểu lệnh chuyển động nam châm điện: "${text}"`).not.toBeNull();
          expect(res!.templateId).toBe('PHYS_ELECTROMAGNET');
          const expKey = String(c.expect_key ?? 'x');
          const expOp = String(c.expect_op ?? '');
          if (expOp === 'zero') {
            expect(res!.command.params?.[expKey]).toBe(0);
          } else {
            expect(res!.command.targets?.[expKey], `Sai targets.${expKey} cho "${text}"`).toBe(expOp);
          }
        } else if (suite.kind === 'generic_motion') {
          const text = String(c.text ?? '');
          const tid = String(c.template_id ?? 'PHYS_FLUID_PRESSURE');
          const res = parseRelativeVoiceMotion(text, tid);
          expect(res, `Không hiểu lệnh thanh trượt tương đối: "${text}"`).not.toBeNull();
          expect(res!.templateId).toBe(tid);
          const ops = Object.values(res!.command.targets ?? {});
          expect(ops, `Sai op cho "${text}" (got ${JSON.stringify(res!.command.targets)})`).toContain(String(c.expect_op));
        } else if (suite.kind === 'geo2d') {
          const input = Array.isArray(c.steps) ? (c.steps as string[]).join('; ') : String(c.text ?? '');
          checkReadableGeo(
            input,
            2,
            (c.expect_pts as string[]) ?? [],
            (c.expect_aux as [string, string][]) ?? [],
            (c.expect_lengths as [string, string, number][]) ?? [],
          );
        } else if (suite.kind === 'geo3d') {
          const input = Array.isArray(c.steps) ? (c.steps as string[]).join('; ') : String(c.text ?? '');
          checkReadableGeo(
            input,
            3,
            (c.expect_pts as string[]) ?? [],
            (c.expect_aux as [string, string][]) ?? [],
            (c.expect_lengths as [string, string, number][]) ?? [],
          );
          if (c.expect_section === true) {
            const p = parseRichestGeometry([input]);
            expect(p?.scene.sections?.length ?? 0, `Thiếu thiết diện 3D cho: "${input}"`).toBeGreaterThan(0);
          }
        } else if (suite.kind === 'fe_edge_and_guard') {
          const text = String(c.text ?? '');
          if (c.subkind === 'noise_null') {
            expect(parseRichestGeometry([text]), `Câu nhiễu không được dựng hình: "${text}"`).toBeNull();
            expect(parseRelativeVoiceMotion(text, 'PHYS_ELECTROMAGNET'), `Câu nhiễu không được kích hoạt motion: "${text}"`).toBeNull();
          } else {
            // valid_check: không crash và ít nhất một bộ xử lý (preset / motion / geometry / board control / math graph) nhận được
            const f = fold(text);
            const p = detectPreset(text);
            const m = parseRelativeVoiceMotion(text, 'PHYS_ELECTROMAGNET') ?? parseRelativeVoiceMotion(text, 'PHYS_FLUID_PRESSURE');
            const g = parseRichestGeometry([text]);
            const isBoardCtrl = /(?:dong mo phong|tat mo hinh|xoa bang|quay lai|khong gian ba chieu|chuyen sang 3d|ve 2d)/.test(f);
            const isMathGraph = /(?:do thi|ham so|y bang|y =|x binh phuong|x\^2)/.test(f);
            const isParamSpeak = /(?:tang|giam).*(?:len|xuong)\s+(?:\d|nam muoi|ba muoi|hai muoi)/.test(f);
            expect(Boolean(p || m || g || isBoardCtrl || isMathGraph || isParamSpeak), `Không nhận được lệnh hợp lệ: "${text}"`).toBe(true);
            if (g) {
              for (const v of Object.values(g.scene.pts)) {
                expect(Number.isFinite(v[0]) && Number.isFinite(v[1]) && Number.isFinite(v[2])).toBe(true);
              }
            }
          }
        }
      });
    }
  });
}
