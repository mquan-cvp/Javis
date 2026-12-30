import {describe, expect, it} from 'vitest';
import {normalizeProblem, parseGeometryProblem} from '../../utils/geometryProblem';
import {applyVoiceGeometryStep, parseMultiGeometry} from '../../utils/geoMulti';
import {detectPreset, normalizeVoicePhonetics} from '../../utils/voice/speechGeneric';
import {interpretSpeech} from '../../utils/voice/speechModels';
import {parseRelativeVoiceMotion} from '../../utils/voice/voiceMotion';
import {fold} from '../../utils/voice/viNumber';
import {assertFiniteScene, distPx, dotPx, findMeasure} from './_helpers';

describe('S61 — Lỗi phát âm vùng miền (l/n, s/x, ch/tr, r/d/gi, hỏi/ngã) trong câu lệnh hình học (20 cases)', () => {
  const cases: [string, string, string[]][] = [
    ['S61-01', 'Cho tam giác ABC zông tại A', ['A', 'B', 'C']],
    ['S61-02', 'Cho tam giác ABC dông tại A', ['A', 'B', 'C']],
    ['S61-03', 'Cho tam giác ABC vông tại A', ['A', 'B', 'C']],
    ['S61-04', 'Cho tam giác ABC, M là chung điểm BC', ['A', 'B', 'C', 'M']],
    ['S61-05', 'Cho tam giác ABC, M là trun điểm BC', ['A', 'B', 'C', 'M']],
    ['S61-06', 'Cho tam giác ABC, kẻ đường kao AH', ['A', 'B', 'C', 'H']],
    ['S61-07', 'Cho tam giác ABC, kẻ đường cau AH', ['A', 'B', 'C', 'H']],
    ['S61-08', 'Cho tam giác ABC, kẻ đường chung tuyến AM', ['A', 'B', 'C', 'M']],
    ['S61-09', 'Cho tam giác ABC, kẻ đường chung trực của AB cắt AC tại D', ['A', 'B', 'C', 'D']],
    ['S61-10', 'Cho tam giác ABC, kẻ phân dác AD', ['A', 'B', 'C', 'D']],
    ['S61-11', 'Cho tam giác ABC, kẻ phân rác AD', ['A', 'B', 'C', 'D']],
    ['S61-12', 'Cho tam giác ABC, kẻ phân xác AD', ['A', 'B', 'C', 'D']],
    ['S61-13', 'Cho đường tròn tâm O bánh kính 3 cm', ['O']],
    ['S61-14', 'Cho đường tròn tâm O, từ M ngoài đường tròn kẻ tiếp tiến MA, MB tới đường tròn', ['O', 'M', 'A', 'B']],
    ['S61-15', 'Cho tam giác ABC, M là trung điểm AB, đường thẳng qua M song xong BC cắt AC tại N', ['A', 'B', 'C', 'M', 'N']],
    ['S61-16', 'Cho tam giác ABC, M là trung điểm AB, đường thẳng qua M xong xong BC cắt AC tại N', ['A', 'B', 'C', 'M', 'N']],
    ['S61-17', "Cho hình lăng chu đứng ABC.A'B'C'", ['A', 'B', 'C', "A'", "B'", "C'"]],
    ['S61-18', 'Cho hình bình hanh ABCD', ['A', 'B', 'C', 'D']],
    ['S61-19', 'Cho đường tròn tâm O bán kinh 4 cm', ['O']],
    ['S61-20', 'Cho tam giác ABC guông tại A, kẻ đường kao AH, M là chung điểm BC', ['A', 'B', 'C', 'H', 'M']],
  ];

  for (const [id, text, mustPts] of cases) {
    it(`${id}: "${text}"`, () => {
      const r = parseGeometryProblem(text);
      expect(r.scene).not.toBeNull();
      assertFiniteScene(r.scene!);
      for (const p of mustPts) expect(r.scene!.pts[p]).toBeDefined();
    });
  }
});

describe('S62 — Phiên âm tên nhà khoa học & định luật STEM (20 cases)', () => {
  const cases: [string, string, string][] = [
    ['S62-01', 'mở lực đẩy ascimet', 'PHYS_FLUID_PRESSURE'],
    ['S62-02', 'lực đẩy acsinmet', 'PHYS_FLUID_PRESSURE'],
    ['S62-03', 'lực đẩy ác-si-mét', 'PHYS_FLUID_PRESSURE'],
    ['S62-04', 'ac xi met', 'PHYS_FLUID_PRESSURE'],
    ['S62-05', 'mở định luật ôm', 'PHYS_DC_CIRCUIT'],
    ['S62-06', 'định luật ôm cho toàn mạch', 'PHYS_DC_CIRCUIT'],
    ['S62-07', 'mở định luật niutơn', 'PHYS_NEWTON_LAWS'],
    ['S62-08', 'định luật hai niu tơn', 'PHYS_NEWTON_LAWS'],
    ['S62-09', 'mở định luật húc lò xo', 'PHYS_SPRING_HOOKE'],
    ['S62-10', 'lò xo định luật huk', 'PHYS_SPRING_HOOKE'],
    ['S62-11', 'mở cảm ứng điện từ fa ra đây', 'PHYS_EM_INDUCTION'],
    ['S62-12', 'định luật pharaday cảm ứng điện từ', 'PHYS_EM_INDUCTION'],
    ['S62-13', 'mở định luật cu lông', 'PHYS_ELECTRIC_FIELD'],
    ['S62-14', 'tương tác tĩnh điện culong', 'PHYS_ELECTRIC_FIELD'],
    ['S62-15', 'mở lực lo ren xơ', 'PHYS_MAGNETIC_FIELD'],
    ['S62-16', 'lực loren trong từ trường', 'PHYS_MAGNETIC_FIELD'],
    ['S62-17', 'mở quy luật di truyền men đen', 'BIO_MENDEL_EXTENDED'],
    ['S62-18', 'lai một cặp tính trạng menden', 'BIO_MENDEL_EXTENDED'],
    ['S62-19', 'mở đòn bẩy quy tắc mô men lực', 'PHYS_MOMENT_LEVER'],
    ['S62-20', 'mở giao thoa ánh sáng khe y âng', 'PHYS_YOUNG_INTERFERENCE'],
  ];

  for (const [id, text, expectedPreset] of cases) {
    it(`${id}: "${text}" -> ${expectedPreset}`, () => {
      const pid = detectPreset(text);
      expect(pid).toBe(expectedPreset);
    });
  }
});

describe('S63 — Đọc rời tên đỉnh & phiên âm chữ cái tiếng Việt (20 cases)', () => {
  const cases: [string, string, string[]][] = [
    ['S63-01', 'Cho tam giác a b c', ['A', 'B', 'C']],
    ['S63-02', 'Cho tam giác d e f', ['D', 'E', 'F']],
    ['S63-03', 'Cho tam giác h g k', ['H', 'G', 'K']],
    ['S63-04', 'Cho tam giác m n p', ['M', 'N', 'P']],
    ['S63-05', 'Cho tam giác ABC, kẻ đường cao A H cắt B C tại hát', ['A', 'B', 'C', 'H']],
    ['S63-06', 'Cho tam giác ABC, gọi mờ là trung điểm B C', ['A', 'B', 'C', 'M']],
    ['S63-07', 'Cho tam giác ABC, gọi nờ là trung điểm A C', ['A', 'B', 'C', 'N']],
    ['S63-08', 'Cho hình vuông a b c d', ['A', 'B', 'C', 'D']],
    ['S63-09', 'Cho hình chữ nhật m n p q', ['M', 'N', 'P', 'Q']],
    ['S63-10', 'Cho đường tròn tâm ô bán kính 3 cm', ['O']],
    ['S63-11', 'Cho tam giác ABC, O là tâm ngoại tiếp, ô phẩy là tâm nội tiếp tam giác ABC', ['O', "O'"]],
    ['S63-12', 'Cho hình chóp s a b c d có đáy là hình vuông', ['S', 'A', 'B', 'C', 'D']],
    ['S63-13', 'Cho tứ diện s a b c', ['S', 'A', 'B', 'C']],
    ['S63-14', 'Cho hình lăng trụ đứng A B C chấm A phẩy B phẩy C phẩy', ['A', 'B', 'C', "A'", "B'", "C'"]],
    ['S63-15', 'Cho tam giác ABC, gọi đê là trung điểm A B', ['A', 'B', 'C', 'D']],
    ['S63-16', 'Cho tam giác ABC, nối mờ và nờ với M là trung điểm AB, N là trung điểm AC', ['A', 'B', 'C', 'M', 'N']],
    ['S63-17', 'Cho hình chóp s a b c có đáy tam giác đều', ['S', 'A', 'B', 'C']],
    ['S63-18', 'Cho tam giác hát gờ ca', ['H', 'G', 'K']],
    ['S63-19', 'Cho hình vuông mờ nờ pê quy', ['M', 'N', 'P', 'Q']],
    ['S63-20', 'Cho tam giác ABC vuông tại a có a b bằng 3 cm, a c bằng 4 cm', ['A', 'B', 'C']],
  ];

  for (const [id, text, mustPts] of cases) {
    it(`${id}: "${text}"`, () => {
      const r = parseGeometryProblem(text);
      expect(r.scene).not.toBeNull();
      assertFiniteScene(r.scene!);
      for (const p of mustPts) expect(r.scene!.pts[p]).toBeDefined();
    });
  }
});

describe('S64 — Câu chứa từ đệm, ngập ngừng, tự sửa trong cùng 1 câu (20 cases)', () => {
  const cases: [string, string, string, string, number][] = [
    ['S64-01', 'Cho tam giác ABC có AB = 5 cm, AC = 2 cm', 'à ừm đổi AC thành 2 mm nhé', 'A', 0.2],
    ['S64-02', 'Cho tam giác ABC có AB = 5 cm, AC = 2 cm', 'ừm thầy sửa lại AC còn 15 mm nha', 'A', 1.5],
    ['S64-03', 'Cho tam giác ABC có AB = 5 cm, AC = 2 cm', 'à thôi chỉnh AC thành 30 mm đi', 'A', 3],
    ['S64-04', 'Cho tam giác ABC có AB = 5 cm, AC = 2 cm', 'ờ cho AC 4 mm thôi nhé', 'A', 0.4],
    ['S64-05', 'Cho tam giác ABC có AB = 5 cm, AC = 2 cm', 'à ừm AC bằng 25 mm nhé các em', 'A', 2.5],
    ['S64-06', 'Cho tam giác ABC có AB = 5 cm, AC = 2 cm', 'thầy đổi cạnh AC sang 35 mm nhé', 'A', 3.5],
    ['S64-07', 'Cho tam giác ABC có AB = 5 cm, AC = 2 cm', 'sửa lại đoạn AC thành 10 mm nha', 'A', 1],
    ['S64-08', 'Cho tam giác ABC có AB = 5 cm, AC = 2 cm', 'à đặt lại AC bằng 0,4 dm nhé', 'A', 4],
    ['S64-09', 'Cho tam giác ABC có AB = 5 cm, AC = 2 cm', 'ừm sửa AC còn 5 mm thôi', 'A', 0.5],
    ['S64-10', 'Cho tam giác ABC có AB = 5 cm, AC = 2 cm', 'à thầy chỉnh lại AC về 18 mm đi', 'A', 1.8],
  ];

  for (const [id, init, follow, p1, expCm] of cases) {
    it(`${id}: "${follow}" -> AC = ${expCm} cm`, () => {
      const s1 = applyVoiceGeometryStep([], init);
      const s2 = applyVoiceGeometryStep(s1.figures, follow);
      expect(s2.handled).toBe(true);
      const m = findMeasure(s2.figures[0].scene, p1, 'C');
      expect(m?.valueCm).toBeCloseTo(expCm, 2);
    });
  }

  const fillerCreates: [string, string, string[]][] = [
    ['S64-11', 'À ừm thầy vẽ tam giác ABC nhé', ['A', 'B', 'C']],
    ['S64-12', 'Nào các em xem nhé, cho tam giác ABC vuông tại A', ['A', 'B', 'C']],
    ['S64-13', 'Ừm vẽ cho thầy đường tròn tâm O bán kính 3 cm nhé', ['O']],
    ['S64-14', 'Ờ cho hình vuông ABCD cạnh 4 cm đi', ['A', 'B', 'C', 'D']],
    ['S64-15', 'À thầy vẽ thêm đường cao AH nhé', ['A', 'B', 'C', 'H']],
    ['S64-16', 'Ừm gọi M là trung điểm BC nhé các em', ['A', 'B', 'C', 'M']],
    ['S64-17', 'Nào bây giờ nối C và D nha', ['A', 'B', 'C', 'D']],
    ['S64-18', 'À vẽ cho thầy hình chữ nhật MNPQ nha', ['M', 'N', 'P', 'Q']],
    ['S64-19', 'Ừm cho hình chóp S.ABCD đáy hình vuông nhé', ['S', 'A', 'B', 'C', 'D']],
    ['S64-20', 'À ừm vẽ tam giác ABC và tam giác HGK đi', ['A', 'B', 'C', 'H', 'G', 'K']],
  ];

  for (const [id, text, pts] of fillerCreates) {
    it(`${id}: từ đệm trong "${text}"`, () => {
      const init = ['S64-15', 'S64-16'].includes(id)
        ? applyVoiceGeometryStep([], 'Cho tam giác ABC').figures
        : id === 'S64-17'
          ? applyVoiceGeometryStep([], 'Cho tam giác ABC, D là trung điểm AB').figures
          : [];
      const s = applyVoiceGeometryStep(init, text);
      expect(s.handled).toBe(true);
      const allPts = new Set(s.figures.flatMap((f) => Object.keys(f.scene.pts)));
      for (const p of pts) expect(allPts.has(p)).toBe(true);
    });
  }
});

describe('S65 — Câu mất dấu toàn bộ hoặc một phần (20 cases)', () => {
  const cases: [string, string, number, string[]][] = [
    ['S65-01', 'cho tam giac abc', 1, ['A', 'B', 'C']],
    ['S65-02', 'cho tam giac abc va tam giac hgk', 2, ['A', 'B', 'C', 'H', 'G', 'K']],
    ['S65-03', 'cho tam giac abc vuong tai a', 1, ['A', 'B', 'C']],
    ['S65-04', 'cho tam giac abc can tai a', 1, ['A', 'B', 'C']],
    ['S65-05', 'cho tam giac deu abc', 1, ['A', 'B', 'C']],
    ['S65-06', 've hinh vuong abcd canh 4 cm', 1, ['A', 'B', 'C', 'D']],
    ['S65-07', 've hinh chu nhat abcd co ab = 6 cm, bc = 3 cm', 1, ['A', 'B', 'C', 'D']],
    ['S65-08', 'cho hinh binh hanh abcd', 1, ['A', 'B', 'C', 'D']],
    ['S65-09', 'cho hinh thoi abcd canh 5 cm', 1, ['A', 'B', 'C', 'D']],
    ['S65-10', 'cho hinh thang vuong abcd vuong tai a va d', 1, ['A', 'B', 'C', 'D']],
    ['S65-11', 'cho duong tron tam o ban kinh 3 cm', 1, ['O']],
    ['S65-12', 'cho tam giac abc co ab bang 50 mm, ac bang 3 cm', 1, ['A', 'B', 'C']],
    ['S65-13', 'cho tam giac abc, ke duong cao ah', 1, ['A', 'B', 'C', 'H']],
    ['S65-14', 'cho tam giac abc, m la trung diem bc', 1, ['A', 'B', 'C', 'M']],
    ['S65-15', 'cho tam giac abc, ke phan giac ad', 1, ['A', 'B', 'C', 'D']],
    ['S65-16', 'cho hinh chop s.abcd day hinh vuong', 1, ['S', 'A', 'B', 'C', 'D']],
    ['S65-17', 'cho tu dien s.abc', 1, ['S', 'A', 'B', 'C']],
    ['S65-18', "cho hinh lap phuong abcd.a'b'c'd'", 1, ['A', 'B', 'C', 'D', "A'", "B'", "C'", "D'"]],
    ['S65-19', 'cho tam giac abc va duong tron tam o ban kinh 3 cm', 2, ['A', 'B', 'C', 'O']],
    ['S65-20', 'cho tam giac abc co ab = 5 cm, ac = 2 mm', 1, ['A', 'B', 'C']],
  ];

  for (const [id, text, expCount, mustPts] of cases) {
    it(`${id}: câu không dấu "${text}"`, () => {
      const res = parseMultiGeometry(text);
      expect(res.figures).toHaveLength(expCount);
      const allPts = new Set(res.figures.flatMap((f) => Object.keys(f.scene.pts)));
      for (const p of mustPts) expect(allPts.has(p)).toBe(true);
    });
  }
});

describe('S66 — Đồng âm gây bẫy số ("độ sâu" ≠ 6, "sau đó" ≠ 6, "một chút" ≠ 1) (20 cases)', () => {
  const motionSafe: [string, string, string, string][] = [
    ['S66-01', 'tăng độ sâu lên một chút', 'PHYS_FLUID_PRESSURE', 'h'],
    ['S66-02', 'tăng độ sâu thêm một tí', 'PHYS_FLUID_PRESSURE', 'h'],
    ['S66-03', 'giảm độ sâu đi một ít', 'PHYS_FLUID_PRESSURE', 'h'],
    ['S66-04', 'nhấn chìm sâu hơn một chút', 'PHYS_FLUID_PRESSURE', 'h'],
    ['S66-05', 'cho vật xuống sâu nhất', 'PHYS_FLUID_PRESSURE', 'h'],
    ['S66-06', 'tăng độ sâu kịch đáy', 'PHYS_FLUID_PRESSURE', 'h'],
    ['S66-07', 'đẩy cục sắt tiến gần hơn một chút', 'PHYS_ELECTROMAGNET', 'x'],
    ['S66-08', 'kéo lõi sắt ra xa hơn một tí', 'PHYS_ELECTROMAGNET', 'x'],
    ['S66-09', 'đưa lõi sắt lại gần một ít', 'PHYS_ELECTROMAGNET', 'x'],
    ['S66-10', 'nhích lõi sắt vào một chút', 'PHYS_ELECTROMAGNET', 'x'],
  ];

  for (const [id, text, tid, expectedKey] of motionSafe) {
    it(`${id}: "${text}" không dính bẫy số 6/1`, () => {
      const res = parseRelativeVoiceMotion(text, tid);
      expect(res).not.toBeNull();
      expect(res!.command.targets?.[expectedKey]).toBeDefined();
      expect(res!.command.amounts?.[expectedKey]).toBeUndefined();
    });
  }

  const speechNoFakeSix: [string, string][] = [
    ['S66-11', 'tăng độ sâu lên một chút'],
    ['S66-12', 'độ sâu hơn nữa'],
    ['S66-13', 'chìm sâu thêm'],
    ['S66-14', 'xuống sâu hơn'],
    ['S66-15', 'mở lực đẩy ác-si-mét, sau đó tăng độ sâu'],
    ['S66-16', 'đặt lại từ đầu'],
    ['S66-17', 'Cho tam giác ABC có AB = 5 cm, sau đó kẻ đường cao AH'],
    ['S66-18', 'Cho tam giác ABC, sau đó gọi M là trung điểm BC'],
    ['S66-19', 'Cho tam giác ABC có AB = 5 cm, hai bên bằng nhau'],
    ['S66-20', 'Cho tam giác ABC vuông tại A, sau đó nối A với trung điểm M của BC'],
  ];

  for (const [id, text] of speechNoFakeSix) {
    it(`${id}: "${text}" không tạo tham số 6 giả`, () => {
      if (text.startsWith('Cho tam giác')) {
        const r = parseGeometryProblem(text);
        expect(r.scene).not.toBeNull();
        // Không sinh số đo 6 cm giả từ chữ "sau"
        expect((r.scene!.measures ?? []).some((m) => m.valueCm === 6)).toBe(false);
      } else {
        const res = interpretSpeech(text, 'PHYS_FLUID_PRESSURE');
        expect(res?.params.h).not.toBe(6);
      }
    });
  }
});

describe('S67 — Phân biệt "chấm" / "phẩy" (số thập phân vs tên đỉnh A\', O\') (20 cases)', () => {
  const cases: [string, string, (norm: string) => void][] = [
    ['S67-01', 'Cho tam giác ABC, O phẩy là tâm đường tròn nội tiếp', (n) => expect(n).toContain("O'")],
    ['S67-02', 'Cho tam giác ABC, ô phẩy là tâm đường tròn nội tiếp', (n) => expect(n).toContain("O'")],
    ['S67-03', 'Cho hình lăng trụ đứng ABC chấm A phẩy B phẩy C phẩy', (n) => expect(n).toContain("A'B'C'")],
    ['S67-04', 'Cho tam giác ABC có AB = 5 cm, AC bằng hai phẩy năm cm', (n) => expect(n).toMatch(/2[.,]5\s*cm/)],
    ['S67-05', 'Cho tam giác ABC có AB = 5 cm, AC bằng không phẩy năm dm', (n) => expect(n).toMatch(/0[.,]5\s*dm/)],
    ['S67-06', 'Cho tam giác ABC có AB = 5 cm, AC bằng ba phẩy năm mm', (n) => expect(n).toMatch(/3[.,]5\s*mm/)],
    ['S67-07', 'Cho tam giác ABC có AB = 5 cm, AC bằng một chấm năm cm', (n) => expect(n).toMatch(/1[.,]5\s*cm/)],
    ['S67-08', 'Cho tam giác ABC có AB = 5 cm, AC bằng hai chấm năm dm', (n) => expect(n).toMatch(/2[.,]5\s*dm/)],
    ['S67-09', 'Cho hai đường tròn (O) và (O phẩy) cắt nhau tại A và B', (n) => expect(n).toContain("O'")],
    ['S67-10', 'Cho tam giác A phẩy B phẩy C phẩy', (n) => expect(n).toContain("A'B'C'")],
    ['S67-11', 'Cho tam giác ABC và tam giác A phẩy B phẩy C phẩy', (n) => expect(n).toContain("A'B'C'")],
    ['S67-12', 'Cho hình hộp chữ nhật ABCD chấm A phẩy B phẩy C phẩy D phẩy', (n) => expect(n).toContain("A'B'C'D'")],
    ['S67-13', 'Cho tam giác ABC có AB = 5 cm, AC bằng không phẩy hai cm', (n) => expect(n).toMatch(/0[.,]2\s*cm/)],
    ['S67-14', 'Cho tam giác ABC có AB = 5 cm, AC bằng không phẩy bốn dm', (n) => expect(n).toMatch(/0[.,]4\s*dm/)],
    ['S67-15', 'Cho đường tròn tâm O phẩy bán kính hai phẩy năm cm', (n) => {
      expect(n).toContain("O'");
      expect(n).toMatch(/2[.,]5\s*cm/);
    }],
    ['S67-16', 'Cho tam giác ABC có AB bằng bốn phẩy năm cm, AC bằng ba phẩy năm cm', (n) => {
      expect(n).toMatch(/4[.,]5\s*cm/);
      expect(n).toMatch(/3[.,]5\s*cm/);
    }],
    ['S67-17', 'Cho tam giác ABC, I phẩy là trung điểm AB', (n) => expect(n).toContain("I'")],
    ['S67-18', 'Cho tam giác ABC, M phẩy đối xứng với M qua A', (n) => expect(n).toContain("M'")],
    ['S67-19', 'Cho hình lập phương ABCD chấm A phẩy B phẩy C phẩy D phẩy cạnh ba phẩy năm cm', (n) => {
      expect(n).toContain("A'B'C'D'");
      expect(n).toMatch(/3[.,]5\s*cm/);
    }],
    ['S67-20', 'Cho tam giác ABC có AB bằng một phẩy hai dm, AC bằng sáu cm', (n) => expect(n).toMatch(/1[.,]2\s*dm/)],
  ];

  for (const [id, text, check] of cases) {
    it(`${id}: "${text}"`, () => {
      const norm = normalizeProblem(text);
      check(norm);
    });
  }
});

describe('S68 — Từ ghép bị tách/dính kiểu STT (20 cases)', () => {
  const cases: [string, string, string[]][] = [
    ['S68-01', 'Cho tamgiac ABC', ['A', 'B', 'C']],
    ['S68-02', 'Cho tamgiác ABC vuông tại A', ['A', 'B', 'C']],
    ['S68-03', 'Cho hình bình hanh ABCD', ['A', 'B', 'C', 'D']],
    ['S68-04', 'Cho tam giác ABC, M là chung điểm BC', ['A', 'B', 'C', 'M']],
    ['S68-05', 'Cho tam giác ABC, kẻ đường kao AH', ['A', 'B', 'C', 'H']],
    ['S68-06', 'Cho đường tròn tâm O bán kinh 3 cm', ['O']],
    ['S68-07', 'Cho đường tròn tâm O, từ M ngoài đường tròn kẻ tiếp tiến MA, MB tới đường tròn', ['O', 'M', 'A', 'B']],
    ['S68-08', 'Cho tam giác ABC có AB = 5 xăng ti met, AC = 20 mili met', ['A', 'B', 'C']],
    ['S68-09', 'Cho tam giác ABC có AB = 0,5 de xi met, AC = 30 milimet', ['A', 'B', 'C']],
    ['S68-10', 'Cho tam giác ABC có AB = 5 xangtimet, AC = 20 mi-li-met', ['A', 'B', 'C']],
    ['S68-11', 'Cho tam giác ABC có AB = 5 xentimet, AC = 3 centimet', ['A', 'B', 'C']],
    ['S68-12', 'Cho tam giác ABC có AB = 0,4 deximet, AC = 2 cm', ['A', 'B', 'C']],
    ['S68-13', 'Cho hinhvuong ABCD', ['A', 'B', 'C', 'D']],
    ['S68-14', 'Cho duongtron tâm O bán kính 3 cm', ['O']],
    ['S68-15', 'Cho tam giác ABC, D là trungdiem AB', ['A', 'B', 'C', 'D']],
    ['S68-16', 'Cho tam giác ABC, kẻ duongcao AH', ['A', 'B', 'C', 'H']],
    ['S68-17', 'Cho tam giác ABC, kẻ phangiac AD', ['A', 'B', 'C', 'D']],
    ['S68-18', 'Cho tam giác ABC, M là trung điểm AB, qua M songxong BC cắt AC tại N', ['A', 'B', 'C', 'M', 'N']],
    ['S68-19', 'Cho hình chữnhật ABCD có AB = 6 cm, BC = 30 mm', ['A', 'B', 'C', 'D']],
    ['S68-20', 'Cho tam giác ABC có AB = 5 xê mờ, AC = 20 mi li met', ['A', 'B', 'C']],
  ];

  for (const [id, text, mustPts] of cases) {
    it(`${id}: "${text}"`, () => {
      const r = parseGeometryProblem(text);
      expect(r.scene).not.toBeNull();
      for (const p of mustPts) expect(r.scene!.pts[p]).toBeDefined();
    });
  }
});

describe('S69 — Ký hiệu toán học viết tắt pha lời nói (20 cases)', () => {
  const cases: [string, string, (sc: any) => void][] = [
    ['S69-01', 'tg ABC có AB=5cm, AC=2mm', (sc) => expect(distPx(sc, 'A', 'C') / distPx(sc, 'A', 'B')).toBeCloseTo(0.04, 2)],
    ['S69-02', 'HV ABCD cạnh 4cm', (sc) => expect(distPx(sc, 'B', 'C') / distPx(sc, 'A', 'B')).toBeCloseTo(1, 2)],
    ['S69-03', 'HCN ABCD có AB=6cm, BC=30mm', (sc) => expect(distPx(sc, 'B', 'C') / distPx(sc, 'A', 'B')).toBeCloseTo(0.5, 2)],
    ['S69-04', 'HBH ABCD có AB=6cm, AD=3cm', (sc) => expect(distPx(sc, 'A', 'D') / distPx(sc, 'A', 'B')).toBeCloseTo(0.5, 2)],
    ['S69-05', 'ΔABC vuông tại A, AB=3cm, AC=4cm', (sc) => expect(Math.abs(dotPx(sc, 'A', 'B', 'A', 'C'))).toBeLessThan(1e-2)],
    ['S69-06', 'Cho hình chóp S.ABCD có SA ⊥ (ABCD), AB=4cm, SA=6cm', (sc) => expect(sc.pts['S']).toBeDefined()],
    ['S69-07', 'Cho đường tròn (O; 30mm)', (sc) => expect(sc.circles[0].r).toBeCloseTo(3, 2)],
    ['S69-08', 'Cho đường tròn (O; 0,5dm)', (sc) => expect(sc.circles[0].r).toBeCloseTo(5, 2)],
    ['S69-09', 'tg ABC, AH ⊥ BC', (sc) => expect(Math.abs(dotPx(sc, 'A', 'H', 'B', 'C'))).toBeLessThan(1e-2)],
    ['S69-10', 'tg ABC có AB=AC=5cm, BC=6cm', (sc) => expect(distPx(sc, 'A', 'B') / distPx(sc, 'A', 'C')).toBeCloseTo(1, 2)],
    ['S69-11', 'HCN MNPQ, AC không có nhưng MN=8cm, MQ=4cm', (sc) => expect(distPx(sc, 'M', 'Q') / distPx(sc, 'M', 'N')).toBeCloseTo(0.5, 2)],
    ['S69-12', 'tg DEF có DE=30mm, DF=40mm, EF=50mm', (sc) => expect(Math.abs(dotPx(sc, 'D', 'E', 'D', 'F'))).toBeLessThan(1e-2)],
    ['S69-13', 'Cho hình thang vuông ABCD (A=D=90°), AB=3cm, CD=6cm, AD=4cm', (sc) => expect(sc.pts['D']).toBeDefined()],
    ['S69-14', 'tg ABC, M thuộc AB, MN ∥ BC cắt AC tại N', (sc) => expect(sc.pts['N']).toBeDefined()],
    ['S69-15', 'HV ABCD, AC ∩ BD = O', (sc) => expect(sc.pts['O']).toBeDefined()],
    ['S69-16', 'HCN ABCD, AC ∩ BD = I', (sc) => expect(sc.pts['I']).toBeDefined()],
    ['S69-17', 'tg ABC có AB=5cm, AC=2cm, M là tđ BC', (sc) => expect(sc.pts['M']).toBeDefined()],
    ['S69-18', 'Cho (O; 4cm), dây AB=6cm', (sc) => expect(sc.circles[0].r).toBeCloseTo(4, 2)],
    ['S69-19', 'Cho hình chóp S.ABC có SA ⊥ (ABC), AB=3cm, AC=4cm, SA=5cm', (sc) => expect(sc.dim).toBe(3)],
    ['S69-20', 'tg ABC vuông cân tại A, AB=40mm', (sc) => expect(distPx(sc, 'A', 'B') / distPx(sc, 'A', 'C')).toBeCloseTo(1, 2)],
  ];

  for (const [id, text, check] of cases) {
    it(`${id}: "${text}"`, () => {
      const r = parseGeometryProblem(text);
      expect(r.scene).not.toBeNull();
      assertFiniteScene(r.scene!);
      check(r.scene!);
    });
  }
});

describe('S70 — Tiếng ồn lớp học & câu giao tiếp không phải lệnh (bắt buộc no-op) (20 cases)', () => {
  const noise: [string, string][] = [
    ['S70-01', ''],
    ['S70-02', '   '],
    ['S70-03', 'alo alo'],
    ['S70-04', 'ừm à ờ'],
    ['S70-05', 'các em trật tự nào'],
    ['S70-06', 'cả lớp mở sách trang 25'],
    ['S70-07', 'thầy điểm danh hôm nay'],
    ['S70-08', 'bạn Nam ngồi xuống đi'],
    ['S70-09', 'hết giờ rồi nghỉ giải lao'],
    ['S70-10', 'cảm ơn các em rất nhiều'],
    ['S70-11', 'bài tập về nhà làm hết nhé'],
    ['S70-12', 'ai xung phong lên bảng nào'],
    ['S70-13', 'chào buổi sáng cả lớp'],
    ['S70-14', 'mic có nghe rõ không các em'],
    ['S70-15', 'được rồi rất tốt'],
    ['S70-16', 'kiểm tra 15 phút tuần sau'],
    ['S70-17', 'ghi chép cẩn thận vào vở'],
    ['S70-18', 'trời hôm nay mát quá'],
    ['S70-19', 'chờ thầy một giây'],
    ['S70-20', 'đến giờ ra chơi rồi'],
  ];

  for (const [id, text] of noise) {
    it(`${id}: "${text}" là no-op an toàn`, () => {
      expect(parseGeometryProblem(text).scene).toBeNull();
      expect(detectPreset(text)).toBeNull();
      expect(parseRelativeVoiceMotion(text)).toBeNull();
      expect(normalizeVoicePhonetics(fold(text))).toBeDefined();
    });
  }
});
