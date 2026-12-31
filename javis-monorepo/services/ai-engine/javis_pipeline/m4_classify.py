"""
Module M4: AI Content Classification (PROMPT 04)
Classifies extracted ROI content into 10 strict categories:
  1. MATH_FORMULA         2. PHYSICS_FORMULA     3. CHEMISTRY_FORMULA
  4. GEOMETRY             5. GRAPH               6. DIAGRAM
  7. BIOLOGY_ILLUSTRATION 8. TECHNOLOGY_CONTENT  9. PLAIN_TEXT
 10. UNKNOWN
Includes explicit cross-subject symbol disambiguation (e.g., P=U*I vs P(x) vs P+O2).
"""
from __future__ import annotations

import re
import time
import unicodedata
from typing import List, Optional, Tuple

from .schemas import ContentCategory, ContentClassificationResult, ROIExtractionResult, SubjectName


def fold_vi(text: str) -> str:
    if not text:
        return ""
    s = unicodedata.normalize("NFKD", text)
    s = "".join(c for c in s if unicodedata.category(c) != "Mn")
    return s.replace("đ", "d").replace("Đ", "d").lower().strip()


def _count_kw(folded: str, keywords: set[str]) -> int:
    return sum(1 for k in keywords if re.search(rf"(?<![a-z0-9]){re.escape(k)}(?![a-z0-9])", folded))


_CHEM_FORMULA_RE = re.compile(
    r"\b(?:H2O|CO2|O2|H2|N2|Cl2|NaCl|HCl|H2SO4|HNO3|NaOH|CaCO3|Ca\(OH\)2|Fe2O3|CuSO4|AgNO3|CH4|C2H5OH|C6H12O6|NH3|P2O5|SO2|NO2|MgO|Al2O3|Fe|Cu|Zn|Mg|Na)\b"
)
_CHEM_REACTION_RE = re.compile(r"(->|→|⇌|<=>|\+.*\b(?:O2|H2O|HCl|H2SO4|NaOH|CuSO4)\b)")
_CHEM_KEYWORDS = {
    "phan ung", "oxi hoa", "khu", "can bang", "axit", "acid", "bazo", "base", "muoi", "ph",
    "chuan do", "dien phan", "nguyen tu", "electron", "obitan", "lien ket", "este", "ancol",
    "alcohol", "hidrocacbon", "alkane", "alkene", "glucose", "polymer", "nong do", "toc do phan ung",
    "le chatelier", "pin dien", "faraday", "enthalpy", "mol", "halogen", "kim loai",
}

_PHYS_FORMULA_PATTERNS = [
    re.compile(r"\b[fF]\s*=\s*m\s*[*·.]?\s*a\b"),
    re.compile(r"\ba\s*=\s*[fF]\s*/\s*m\b"),
    re.compile(r"\b[uU]\s*=\s*[iI]\s*[*·.]?\s*[rR]\b"),
    re.compile(r"\b[iI]\s*=\s*[uU]\s*/\s*[rR]\b"),
    re.compile(r"\b[pP]\s*=\s*[uU]\s*[*·.]?\s*[iI]\b"),
    re.compile(r"\b[pP]\s*=\s*[iI]\^?2\s*[*·.]?\s*[rR]\b"),
    re.compile(r"\b[eE]\s*=\s*m\s*[*·.]?\s*c\^?2\b"),
    re.compile(r"\b[fF]\s*=\s*-?\s*k\s*[*·.]?\s*(?:delta\s*)?[lx]\b", re.I),
    re.compile(r"\b[tT]\s*=\s*2\s*(?:pi|\\pi)\s*(?:sqrt|\\sqrt)\s*\(?\s*[lm]\s*/\s*[gk]\s*\)?", re.I),
    re.compile(r"\bv\s*=\s*(?:v0|v_0)\s*\+\s*[ag]\s*[*·.]?\s*t\b", re.I),
    re.compile(r"\b(?:s|h|d)\s*=\s*(?:0\.5|1/2)\s*[*·.]?\s*[ag]\s*[*·.]?\s*t\^?2\b", re.I),
    re.compile(r"\b(?:s|d)\s*=\s*v\s*[*·.]?\s*t\b", re.I),
    re.compile(r"\b[qQ]\s*=\s*m\s*[*·.]?\s*c\s*[*·.]?\s*(?:delta|d)?\s*t\b", re.I),
    re.compile(r"\b1\s*/\s*f\s*=\s*1\s*/\s*d", re.I),
    re.compile(r"\b(?:lambda|\\lambda)\s*=\s*v\s*/\s*f\b", re.I),
    re.compile(r"\b[pP]\s*[*·.]?\s*[vV]\s*=\s*n\s*[*·.]?\s*[rR]\s*[*·.]?\s*[tT]\b"),
]
_PHYS_KEYWORDS = {
    "newton", "dinh luat", "luc", "gia toc", "van toc", "nem xien", "nem ngang", "roi tu do",
    "con lac", "lo xo", "hooke", "dao dong", "song", "song co", "song am", "be song",
    "giao thoa", "young", "nhieu xa", "thau kinh", "quang hinh", "quang dien", "khuc xa", "phan xa",
    "dien tro", "ohm", "mach dien", "dong dien", "dien truong", "rlc", "tu dien", "fresnel",
    "cam ung", "tu truong", "don bay", "momen", "va cham", "dong luong", "phong xa", "hat nhan",
    "nhiet dung", "khi li tuong", "ap suat", "cong suat", "mat phang nghieng", "ma sat",
    "co nang", "dong nang", "the nang", "quy dao", "tam xa", "chuyen dong tron",
}

_BIO_KEYWORDS = {
    "te bao", "nguyen phan", "giam phan", "mitosis", "meiosis", "adn", "dna", "arn", "rna",
    "nhan doi", "phien ma", "dich ma", "gene", "gen", "nhiem sac the", "dot bien",
    "quang hop", "ho hap", "enzyme", "tim", "tuan hoan", "nephron", "than kinh", "neuron",
    "synapse", "dien the hoat dong", "khi khong", "tham thau", "virus", "mien dich",
    "vaccine", "mendel", "quan the", "he sinh thai", "auxin", "tieu hoa", "ho hap",
    "he xuong", "nao", "mat", "tai",
}

_TECH_KEYWORDS = {
    "mach logic", "cong and", "cong or", "arduino", "vi dieu khien", "cam bien",
    "dong co", "truyen dong", "banh rang", "mang may tinh", "thuat toan", "so do khoi",
    "ban ve ky thuat", "hinh chieu", "may bien ap", "dien 3 pha",
}

_GEO_KEYWORDS = {
    "tam giac", "hinh tron", "duong tron", "hinh vuong", "hinh chu nhat", "tu giac",
    "hinh chop", "lang tru", "hinh cau", "hinh tru", "hinh non", "hinh hop", "lap phuong",
    "trung tuyen", "duong cao", "phan giac", "noi tiep", "ngoai tiep", "tiep tuyen",
    "oxyz", "elip", "hypebol", "parabol", "conic", "vecto", "vector",
}

_GRAPH_RE = re.compile(
    r"(?:^|\b)(?:y|f\s*\(\s*x\s*\)|g\s*\(\s*x\s*\))\s*=\s*.+?(?:x|sin|cos|tan|log|ln|exp|\^)",
    re.I,
)
_MATH_FUNC_RE = re.compile(
    r"(?:\\int|\\sum|\\lim|\\sqrt|\\frac|\b(?:sin|cos|tan|cot|log|ln|lim|det|dx)\b|[xyz]\^2|[xyz]\^3|\bP\s*\(\s*[xA]\s*\))",
    re.I,
)
_MATH_KEYWORDS = {
    "do thi", "ham so", "dao ham", "tich phan", "nguyen ham", "gioi han", "cap so",
    "luong giac", "duong tron luong giac", "phuong trinh", "bat phuong trinh", "xac suat",
    "thong ke", "to hop", "chinh hop", "hoan vi", "ma tran", "logarit", "tam thuc",
}


def classify_roi_content(roi: ROIExtractionResult) -> ContentClassificationResult:
    """
    Classifies ROI into 1 of 10 strict categories with cross-subject disambiguation.
    """
    t0 = time.perf_counter()
    raw_text = (roi.extracted_text or "").strip()
    raw_latex = (roi.extracted_latex or "").strip()
    combined = f"{raw_text} {raw_latex}".strip()
    folded = fold_vi(combined)

    if roi.is_empty_region and not combined and not roi.detected_shape:
        return ContentClassificationResult(
            trace_id=roi.trace_id,
            content_category="UNKNOWN",
            subject_candidates=["GENERAL"],
            classification_confidence=0.0,
            disambiguation_note="Vùng khoanh trống.",
            latency_ms=round((time.perf_counter() - t0) * 1000, 3),
        )

    # 1. Explicit geometry / 3D solid shape detected directly from strokes
    if roi.detected_shape:
        shape_low = roi.detected_shape.lower()
        cat: ContentCategory = "GEOMETRY"
        subs: List[SubjectName] = ["MATH"]
        if "diagram" in shape_low or "circuit" in shape_low:
            cat = "DIAGRAM"
            subs = ["PHYSICS", "TECHNOLOGY"]
        elif "graph" in shape_low or "axes" in shape_low:
            cat = "GRAPH"
        return ContentClassificationResult(
            trace_id=roi.trace_id,
            content_category=cat,
            subject_candidates=subs,
            extracted_latex=raw_latex,
            extracted_text=raw_text,
            detected_shape=roi.detected_shape,
            classification_confidence=max(0.86, roi.local_confidence or 0.86),
            disambiguation_note=f"Nhận diện hình học trực tiếp từ nét ({roi.detected_shape}).",
            latency_ms=round((time.perf_counter() - t0) * 1000, 3),
        )

    if not combined:
        return ContentClassificationResult(
            trace_id=roi.trace_id,
            content_category="UNKNOWN",
            subject_candidates=["GENERAL"],
            classification_confidence=0.25,
            disambiguation_note="Có nét vẽ nhưng chưa trích xuất được ký tự/hình rõ ràng.",
            latency_ms=round((time.perf_counter() - t0) * 1000, 3),
        )

    # 2. Cross-subject disambiguation for 'P' and formulas
    # Example: P = U.I -> Physics; P(x) -> Math; P + O2 -> Chemistry
    disamb_note = ""
    if re.search(r"\bP\s*=\s*U\s*[*·.]?\s*I\b", combined, re.I) or re.search(r"\bP\s*=\s*I\^?2\s*[*·.]?\s*R\b", combined, re.I):
        return ContentClassificationResult(
            trace_id=roi.trace_id,
            content_category="PHYSICS_FORMULA",
            subject_candidates=["PHYSICS"],
            extracted_latex=raw_latex or raw_text,
            extracted_text=raw_text or raw_latex,
            classification_confidence=0.95,
            disambiguation_note="Phân biệt ký hiệu P: P = U·I là công suất điện (Vật lý), không phải đa thức P(x) hay Photpho.",
            latency_ms=round((time.perf_counter() - t0) * 1000, 3),
        )
    if re.search(r"\bP\s*\(\s*[xA]\s*\)", combined):
        disamb_note = "Phân biệt ký hiệu P: P(x)/P(A) thuộc Toán học (đa thức/xác suất)."

    # 3. Chemistry formulas & reactions
    has_chem_formula = bool(_CHEM_FORMULA_RE.search(combined))
    has_chem_rxn = bool(_CHEM_REACTION_RE.search(combined))
    chem_kw_hits = _count_kw(folded, _CHEM_KEYWORDS)
    if has_chem_rxn or (has_chem_formula and not _GRAPH_RE.search(combined)) or chem_kw_hits >= 1:
        conf = 0.94 if (has_chem_rxn or has_chem_formula) else min(0.90, 0.72 + 0.08 * chem_kw_hits)
        return ContentClassificationResult(
            trace_id=roi.trace_id,
            content_category="CHEMISTRY_FORMULA",
            subject_candidates=["CHEMISTRY"],
            extracted_latex=raw_latex or raw_text,
            extracted_text=raw_text or raw_latex,
            classification_confidence=round(conf, 3),
            disambiguation_note=disamb_note or "Khớp công thức/phản ứng hoặc khái niệm Hóa học.",
            latency_ms=round((time.perf_counter() - t0) * 1000, 3),
        )

    # 4. Physics formulas & concepts
    phys_formula_hit = any(p.search(combined) for p in _PHYS_FORMULA_PATTERNS)
    phys_kw_hits = _count_kw(folded, _PHYS_KEYWORDS)
    if phys_formula_hit or phys_kw_hits >= 1:
        conf = 0.93 if phys_formula_hit else min(0.90, 0.74 + 0.08 * phys_kw_hits)
        return ContentClassificationResult(
            trace_id=roi.trace_id,
            content_category="PHYSICS_FORMULA",
            subject_candidates=["PHYSICS"],
            extracted_latex=raw_latex or raw_text,
            extracted_text=raw_text or raw_latex,
            classification_confidence=round(conf, 3),
            disambiguation_note="Khớp định luật/công thức hoặc hiện tượng Vật lý.",
            latency_ms=round((time.perf_counter() - t0) * 1000, 3),
        )

    # 5. Geometry text problems (kiểm trước Sinh học để "tam giác ... vuông tại A" không bị khớp nhầm từ "tai" = cái tai!)
    geo_kw_hits = _count_kw(folded, _GEO_KEYWORDS)
    if geo_kw_hits >= 1:
        return ContentClassificationResult(
            trace_id=roi.trace_id,
            content_category="GEOMETRY",
            subject_candidates=["MATH"],
            extracted_latex=raw_latex,
            extracted_text=raw_text or raw_latex,
            classification_confidence=round(min(0.91, 0.76 + 0.07 * geo_kw_hits), 3),
            disambiguation_note="Khớp đối tượng Hình học 2D/3D.",
            latency_ms=round((time.perf_counter() - t0) * 1000, 3),
        )

    # 6. Biology illustrations / concepts
    bio_kw_hits = _count_kw(folded, _BIO_KEYWORDS)
    if bio_kw_hits >= 1:
        return ContentClassificationResult(
            trace_id=roi.trace_id,
            content_category="BIOLOGY_ILLUSTRATION",
            subject_candidates=["BIOLOGY"],
            extracted_latex=raw_latex,
            extracted_text=raw_text or raw_latex,
            classification_confidence=round(min(0.92, 0.76 + 0.07 * bio_kw_hits), 3),
            disambiguation_note="Khớp cấu trúc hoặc quá trình Sinh học.",
            latency_ms=round((time.perf_counter() - t0) * 1000, 3),
        )

    # 6. Technology / Engineering
    tech_kw_hits = _count_kw(folded, _TECH_KEYWORDS)
    if tech_kw_hits >= 1:
        return ContentClassificationResult(
            trace_id=roi.trace_id,
            content_category="TECHNOLOGY_CONTENT",
            subject_candidates=["TECHNOLOGY", "PHYSICS"],
            extracted_latex=raw_latex,
            extracted_text=raw_text or raw_latex,
            classification_confidence=round(min(0.88, 0.74 + 0.07 * tech_kw_hits), 3),
            disambiguation_note="Khớp nội dung Công nghệ / Kỹ thuật.",
            latency_ms=round((time.perf_counter() - t0) * 1000, 3),
        )

    # 7. Graphs (explicit functions y = ... / f(x) = ... or "đồ thị")
    if _GRAPH_RE.search(combined) or "do thi" in folded or "parabol" in folded:
        return ContentClassificationResult(
            trace_id=roi.trace_id,
            content_category="GRAPH",
            subject_candidates=["MATH"],
            extracted_latex=raw_latex or raw_text,
            extracted_text=raw_text or raw_latex,
            classification_confidence=0.93,
            disambiguation_note="Biểu thức hàm số / yêu cầu khảo sát đồ thị.",
            latency_ms=round((time.perf_counter() - t0) * 1000, 3),
        )

    # 8. General Math formulas (including simple arithmetic so M5-Part1 can judge suitability!)
    math_kw_hits = _count_kw(folded, _MATH_KEYWORDS)
    has_math_ops = bool(re.search(r"[=+\-*/^√∫∑<>≤≥]", combined))
    if _MATH_FUNC_RE.search(combined) or math_kw_hits >= 1 or (has_math_ops and re.search(r"\d", combined)):
        conf = 0.88 if (_MATH_FUNC_RE.search(combined) or math_kw_hits >= 1) else 0.78
        return ContentClassificationResult(
            trace_id=roi.trace_id,
            content_category="MATH_FORMULA",
            subject_candidates=["MATH"],
            extracted_latex=raw_latex or raw_text,
            extracted_text=raw_text or raw_latex,
            classification_confidence=conf,
            disambiguation_note=disamb_note or "Biểu thức hoặc khái niệm Toán học.",
            latency_ms=round((time.perf_counter() - t0) * 1000, 3),
        )

    # 10. Plain text vs Unknown
    alpha_count = sum(1 for ch in folded if ch.isalpha())
    if alpha_count >= 3:
        return ContentClassificationResult(
            trace_id=roi.trace_id,
            content_category="PLAIN_TEXT",
            subject_candidates=["GENERAL"],
            extracted_latex=raw_latex,
            extracted_text=raw_text or raw_latex,
            classification_confidence=0.80,
            disambiguation_note="Văn bản thông thường, không có cấu trúc STEM đặc thù.",
            latency_ms=round((time.perf_counter() - t0) * 1000, 3),
        )

    return ContentClassificationResult(
        trace_id=roi.trace_id,
        content_category="UNKNOWN",
        subject_candidates=["GENERAL"],
        extracted_latex=raw_latex,
        extracted_text=raw_text or raw_latex,
        classification_confidence=0.30,
        disambiguation_note="Chuỗi quá ngắn hoặc mơ hồ, không đủ thông tin phân loại.",
        latency_ms=round((time.perf_counter() - t0) * 1000, 3),
    )
