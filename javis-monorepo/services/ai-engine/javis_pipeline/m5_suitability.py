"""
Module M5 - Part 1: Visualization Suitability Assessment (PROMPT 05)
Strictly separated from Content Classification (M4) and Decision Intent (M6).
Answers ONE pedagogical question: "Is this STEM content WORTH visualizing interactively?"
Returns 1 of 4 calibrated labels:
  - SUITABLE
  - BORDERLINE
  - NOT_SUITABLE
  - UNCERTAIN
Hard-rejects classroom admin headers ("Bài tập về nhà"), trivial arithmetic ("2 + 3 = 5"),
and trivial 1-variable linear steps ("2x + 4 = 0"), while preserving high-value short STEM
expressions ("H2O", "F = ma", "y = x^2").
"""
from __future__ import annotations

import math
import re
import time
from typing import List

from .m4_classify import fold_vi
from .schemas import ContentClassificationResult, SuitabilityLabel, SuitabilityResult

# Classroom administrative / non-visual text patterns
_ADMIN_PATTERNS = [
    re.compile(r"\b(?:bai tap|btvn|ve nha|tiet \d+|chuong \d+|muc \d+|vi du \d*|kiem tra|de thi|cau \d+|ngay \d+|thang \d+|ghi nho|chu y|luu y|dap so|ket luan|tra loi|ho ten|lop \d+)\b"),
]

# Pure numeric arithmetic without variables/functions: e.g., "2 + 3 = 5", "12 * 4 = 48", "10 / 2"
_PURE_ARITH_RE = re.compile(r"^[\s0-9.,+\-*/×÷=()^]+$")

# Trivial linear equation step in 1 variable without y/f(x): e.g., "2x + 4 = 0", "x - 5 = 3", "3x = 9"
_TRIVIAL_LINEAR_RE = re.compile(r"^\s*[+-]?\s*\d*\.?\d*\s*x\s*(?:[+-]\s*\d+\.?\d*\s*)?=\s*[+-]?\s*\d+\.?\d*\s*$", re.I)

# Short high-value STEM tokens that MUST NOT be filtered out for being short
_SHORT_HIGH_VALUE_RE = re.compile(
    r"\b(?:H2O|CO2|CH4|NH3|NaCl|H2SO4|CaCO3|Fe2O3|O2|Cl2|F\s*=\s*m\s*a|U\s*=\s*I\s*R|P\s*=\s*U\s*I|E\s*=\s*m\s*c\^?2|pV\s*=\s*nRT)\b",
    re.I,
)


def _temperature_sigmoid(logit: float, temperature: float = 1.15) -> float:
    """Calibrated probability mapping (Temperature Scaling placeholder ready for pilot tuning)."""
    z = max(-10.0, min(10.0, logit / max(temperature, 0.1)))
    return 1.0 / (1.0 + math.exp(-z))


def assess_visualization_suitability(cls: ContentClassificationResult) -> SuitabilityResult:
    """
    Evaluates pedagogical & visual suitability of classified ROI content.
    """
    t0 = time.perf_counter()
    raw = (cls.extracted_latex or cls.extracted_text or "").strip()
    folded = fold_vi(f"{cls.extracted_text} {cls.extracted_latex}")
    reasons: List[str] = []

    # Rule 0: Unknown / very low classification confidence -> UNCERTAIN
    if cls.content_category == "UNKNOWN" or cls.classification_confidence < 0.40:
        return SuitabilityResult(
            trace_id=cls.trace_id,
            suitability_label="UNCERTAIN",
            visualization_suitability_score=0.25,
            pedagogical_reasons=["Nội dung chưa đủ rõ để đánh giá mức độ phù hợp trực quan."],
            rejected_rule="LOW_CONFIDENCE_OR_UNKNOWN",
            latency_ms=round((time.perf_counter() - t0) * 1000, 3),
        )

    # Rule 1: Administrative / Classroom headers -> NOT_SUITABLE
    if any(p.search(folded) for p in _ADMIN_PATTERNS) and cls.content_category in ("PLAIN_TEXT", "MATH_FORMULA"):
        return SuitabilityResult(
            trace_id=cls.trace_id,
            suitability_label="NOT_SUITABLE",
            visualization_suitability_score=0.05,
            pedagogical_reasons=["Văn bản hành chính / tiêu đề bài giảng không cần mô hình trực quan."],
            rejected_rule="ADMIN_OR_HEADER_TEXT",
            latency_ms=round((time.perf_counter() - t0) * 1000, 3),
        )

    # Rule 2: Plain text without STEM visual entities -> NOT_SUITABLE
    if cls.content_category == "PLAIN_TEXT":
        return SuitabilityResult(
            trace_id=cls.trace_id,
            suitability_label="NOT_SUITABLE",
            visualization_suitability_score=0.10,
            pedagogical_reasons=["Văn bản thuần túy không chứa khái niệm STEM trực quan."],
            rejected_rule="PLAIN_TEXT_NO_VISUAL_VALUE",
            latency_ms=round((time.perf_counter() - t0) * 1000, 3),
        )

    # Rule 3: Pure arithmetic calculation ("2 + 3 = 5", "15 * 4 = 60") -> NOT_SUITABLE
    if cls.content_category == "MATH_FORMULA" and raw and _PURE_ARITH_RE.match(raw):
        return SuitabilityResult(
            trace_id=cls.trace_id,
            suitability_label="NOT_SUITABLE",
            visualization_suitability_score=0.08,
            pedagogical_reasons=["Phép tính số học đơn giản không có biến thiên không gian hay động lực học."],
            rejected_rule="PURE_ARITHMETIC",
            latency_ms=round((time.perf_counter() - t0) * 1000, 3),
        )

    # Rule 4: Trivial 1-variable algebraic transformation ("2x + 4 = 0") -> NOT_SUITABLE
    if cls.content_category == "MATH_FORMULA" and raw and _TRIVIAL_LINEAR_RE.match(raw):
        return SuitabilityResult(
            trace_id=cls.trace_id,
            suitability_label="NOT_SUITABLE",
            visualization_suitability_score=0.18,
            pedagogical_reasons=["Bước biến đổi đại số bậc nhất trung gian, ít giá trị trực quan mô phỏng."],
            rejected_rule="TRIVIAL_ALGEBRA_STEP",
            latency_ms=round((time.perf_counter() - t0) * 1000, 3),
        )

    # Pedagogical Rubric Scoring (logit space)
    logit = 0.0

    # Category prior (Spatial / Dynamic / Functional / Structural value)
    if cls.content_category in ("GRAPH", "GEOMETRY", "BIOLOGY_ILLUSTRATION", "DIAGRAM"):
        logit += 1.65
        reasons.append("Nội dung mang bản chất không gian 2D/3D hoặc biến thiên trực quan cao.")
    elif cls.content_category in ("PHYSICS_FORMULA", "CHEMISTRY_FORMULA"):
        logit += 1.45
        reasons.append("Quy luật Vật lý/Hóa học có thể mô phỏng tương tác tham số theo thời gian thực.")
    elif cls.content_category == "TECHNOLOGY_CONTENT":
        logit += 1.05
        reasons.append("Mô hình kỹ thuật/mạch có tính cấu trúc trực quan.")
    elif cls.content_category == "MATH_FORMULA":
        # Check for dynamic/functional/calculus richness
        if re.search(r"(?:y\s*=|f\s*\(|sin|cos|tan|log|ln|\^2|\^3|\\int|\\frac|sqrt|parabol|dao ham|tich phan|vecto)", folded, re.I):
            logit += 1.50
            reasons.append("Biểu thức chứa hàm số, bậc cao, giải tích hoặc lượng giác có giá trị trực quan.")
        else:
            logit += 0.25
            reasons.append("Biểu thức toán học mức trung gian (cần kiểm tra thêm mô hình khớp).")

    # High-value short STEM boost (e.g. H2O, F = ma)
    if _SHORT_HIGH_VALUE_RE.search(raw):
        logit += 0.85
        reasons.append("Ký hiệu/định luật STEM cốt lõi giàu giá trị trực quan dù rất ngắn.")

    # Classification confidence adjustment
    logit += (cls.classification_confidence - 0.65) * 1.4

    score = round(_temperature_sigmoid(logit), 3)

    if score >= 0.70:
        label: SuitabilityLabel = "SUITABLE"
    elif score >= 0.48:
        label = "BORDERLINE"
    elif cls.classification_confidence < 0.55:
        label = "UNCERTAIN"
    else:
        label = "NOT_SUITABLE"

    return SuitabilityResult(
        trace_id=cls.trace_id,
        suitability_label=label,
        visualization_suitability_score=score,
        pedagogical_reasons=reasons,
        latency_ms=round((time.perf_counter() - t0) * 1000, 3),
    )
