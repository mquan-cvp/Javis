"""
Module M5 - Part 2: 3-Tier STEM Model Matching & Registry (PROMPT 06)
- Curated 20+ STEM Model Registry (5 Math, 5 Physics, 5 Chemistry, 5 Biology + extended)
  mapped directly to real interactive template IDs inside Javis Teacher Board.
- Tier 1: Symbolic AST / SymPy structural equivalence matching (e.g. F=ma <=> a=F/m <=> m=F/a)
  + Automatic parameter extraction (e.g., y = 2x^2 - 3x + 1 -> {a: 2, b: -3, c: 1}).
- Tier 2: Semantic concept & keyword overlap matching (including Javis's 225-item preset_catalog.json).
- Tier 3: Subject constraint guard (prevents cross-subject false matches).
- Strict abstention: returns NO_MODEL_FOUND when below threshold (never forces a random model).
"""
from __future__ import annotations

import json
import os
import re
import time
from typing import Any, Dict, List, Optional, Tuple

from .m4_classify import fold_vi
from .schemas import (
    ContentClassificationResult,
    MatchedModel,
    ModelMatchingResult,
    SubjectName,
    SuitabilityResult,
)

try:
    import sympy as sp
    from sympy.parsing.sympy_parser import (
        convert_xor,
        implicit_multiplication_application,
        parse_expr,
        standard_transformations,
    )
    _TRANSFORMS = standard_transformations + (implicit_multiplication_application, convert_xor)
    SYMPY_OK = True
except Exception:
    SYMPY_OK = False


# ---------------------------------------------------------------------------
# 20 Core MVP STEM Models (5 per subject) mapped to REAL Javis Teacher Board IDs
# ---------------------------------------------------------------------------
STEM_MODEL_REGISTRY: List[Dict[str, Any]] = [
    # --- MATH (5) ---
    {
        "model_id": "math_graph_func",
        "title": "Đồ thị hàm số & Khảo sát trực quan",
        "subject": "MATH",
        "render_type": "JAVIS_GRAPH",
        "template_id": "MATH_GRAPH",
        "concepts": ["do thi", "ham so", "parabol", "bac hai", "bac ba", "y =", "f(x)", "cuc tri", "giao diem"],
        "symbolic_family": "FUNCTION_GRAPH",
        "interactive_params": ["a", "b", "c"],
    },
    {
        "model_id": "math_unit_circle",
        "title": "Đường tròn lượng giác (sin, cos, tan)",
        "subject": "MATH",
        "render_type": "JAVIS_PRESET",
        "template_id": "MATH_UNIT_CIRCLE",
        "concepts": ["luong giac", "duong tron luong giac", "sin", "cos", "tan", "radian", "goc luong giac"],
        "symbolic_family": "TRIG_CIRCLE",
        "interactive_params": ["angle"],
    },
    {
        "model_id": "math_derivative",
        "title": "Đạo hàm: từ cát tuyến đến tiếp tuyến",
        "subject": "MATH",
        "render_type": "JAVIS_PRESET",
        "template_id": "MATH_DERIVATIVE_LAB",
        "concepts": ["dao ham", "tiep tuyen", "cat tuyen", "f'(x)", "dy/dx", "he so goc"],
        "symbolic_family": "DERIVATIVE",
        "interactive_params": ["x0", "h"],
    },
    {
        "model_id": "math_integral",
        "title": "Tích phân & Diện tích hình phẳng (Riemann)",
        "subject": "MATH",
        "render_type": "JAVIS_PRESET",
        "template_id": "MATH_INTEGRAL_AREA",
        "concepts": ["tich phan", "nguyen ham", "dien tich", "riemann", "\\int", "dx"],
        "symbolic_family": "INTEGRAL",
        "interactive_params": ["a", "b", "n"],
    },
    {
        "model_id": "math_geo_solid",
        "title": "Hình học không gian & Vectơ Oxyz 3D",
        "subject": "MATH",
        "render_type": "JAVIS_PRESET",
        "template_id": "MATH_VECTOR_3D",
        "concepts": ["vecto", "vector", "oxyz", "hinh chop", "lang tru", "hinh cau", "lap phuong", "khong gian", "tich co huong"],
        "symbolic_family": "GEOMETRY_3D",
        "interactive_params": [],
    },
    # --- PHYSICS (5) ---
    {
        "model_id": "phys_newton2",
        "title": "Định luật II Newton (F = m·a)",
        "subject": "PHYSICS",
        "render_type": "JAVIS_PRESET",
        "template_id": "PHYS_LAB_NEWTON2",
        "concepts": ["newton", "dinh luat 2", "dinh luat ii", "luc", "gia toc", "khoi luong", "f = ma", "a = f/m"],
        "symbolic_equations": ["F - m*a"],
        "interactive_params": ["F", "m", "a"],
    },
    {
        "model_id": "phys_hooke_spring",
        "title": "Định luật Hooke & Con lắc lò xo (F = k·Δl)",
        "subject": "PHYSICS",
        "render_type": "JAVIS_PRESET",
        "template_id": "PHYS_LAB_HOOKE",
        "concepts": ["hooke", "lo xo", "con lac lo xo", "do cung", "bien dang", "luc dan hoi", "dao dong dieu hoa"],
        "symbolic_equations": ["F - k*x", "F + k*x", "F - k*l"],
        "interactive_params": ["k", "m", "A"],
    },
    {
        "model_id": "phys_ohm_power",
        "title": "Định luật Ohm & Công suất điện (U = I·R, P = U·I)",
        "subject": "PHYSICS",
        "render_type": "JAVIS_PRESET",
        "template_id": "PHYS_LAB_EMF_INTERNAL_R",
        "concepts": ["ohm", "dien tro", "cuong do dong dien", "hieu dien the", "cong suat dien", "mach dien", "p = u*i", "u = i*r"],
        "symbolic_equations": ["U - I*R", "P - U*I", "P - I**2*R"],
        "interactive_params": ["U", "I", "R"],
    },
    {
        "model_id": "phys_free_fall_kinematics",
        "title": "Rơi tự do & Chuyển động biến đổi đều (h = ½gt²)",
        "subject": "PHYSICS",
        "render_type": "JAVIS_PRESET",
        "template_id": "PHYS_LAB_FREE_FALL_G",
        "concepts": ["roi tu do", "gia toc trong truong", "chuyen dong thang", "van toc", "quang duong"],
        "symbolic_equations": ["h - g*t**2/2", "s - a*t**2/2", "s - v*t", "d - v*t", "v - v0 - g*t", "v - v0 - a*t"],
        "interactive_params": ["g", "h", "v0"],
    },
    {
        "model_id": "phys_young_interference",
        "title": "Giao thoa sóng & Ánh sáng khe Young",
        "subject": "PHYSICS",
        "render_type": "JAVIS_PRESET",
        "template_id": "PHYS_YOUNG_INTERFERENCE",
        "concepts": ["giao thoa", "khe young", "buoc song", "van sang", "song co", "tan so", "lambda"],
        "symbolic_equations": ["v - lam*f", "i - lam*D/a"],
        "interactive_params": ["lambda", "a", "D"],
    },
    # --- CHEMISTRY (5) ---
    {
        "model_id": "chem_bonding_molecule",
        "title": "Cấu tạo phân tử & Liên kết hóa học (H₂O, CO₂, CH₄...)",
        "subject": "CHEMISTRY",
        "render_type": "JAVIS_PRESET",
        "template_id": "CHEM_BONDING",
        "concepts": ["h2o", "co2", "ch4", "nh3", "nacl", "lien ket", "cong hoa tri", "lien ket ion", "vsepr", "phan tu"],
        "chem_formulas": ["H2O", "CO2", "CH4", "NH3", "NaCl", "HCl", "O2", "N2", "Cl2"],
        "interactive_params": [],
    },
    {
        "model_id": "chem_atom_structure",
        "title": "Cấu tạo nguyên tử & Cấu hình Electron (Aufbau/Bohr)",
        "subject": "CHEMISTRY",
        "render_type": "JAVIS_PRESET",
        "template_id": "CHEM_ATOM_STRUCTURE",
        "concepts": ["nguyen tu", "electron", "cau hinh electron", "obitan", "bohr", "aufbau", "hat nhan", "lop vo"],
        "interactive_params": ["Z"],
    },
    {
        "model_id": "chem_redox",
        "title": "Phản ứng Oxi hóa – Khử & Cân bằng phương trình",
        "subject": "CHEMISTRY",
        "render_type": "JAVIS_PRESET",
        "template_id": "CHEM_REDOX",
        "concepts": ["oxi hoa", "khu", "so oxi hoa", "chuyen electron", "can bang phuong trinh", "fe +", "cu +", "zn +", "al +"],
        "chem_reaction": True,
        "interactive_params": [],
    },
    {
        "model_id": "chem_equilibrium",
        "title": "Cân bằng hóa học & Nguyên lí Le Chatelier",
        "subject": "CHEMISTRY",
        "render_type": "JAVIS_PRESET",
        "template_id": "CHEM_EQUILIBRIUM_GENERAL",
        "concepts": ["can bang hoa hoc", "le chatelier", "hang so can bang", "kc", "kp", "thuan nghich", "nh3", "so2"],
        "interactive_params": ["T", "P"],
    },
    {
        "model_id": "chem_acid_base",
        "title": "pH của Acid, Base & Phản ứng trung hòa",
        "subject": "CHEMISTRY",
        "render_type": "JAVIS_PRESET",
        "template_id": "CHEM_ACID_BASE",
        "concepts": ["ph", "axit", "acid", "bazo", "base", "trung hoa", "chuan do", "hcl", "naoh", "h2so4", "dung dich dem"],
        "chem_formulas": ["HCl", "NaOH", "H2SO4", "HNO3"],
        "interactive_params": ["pH", "C"],
    },
    # --- BIOLOGY (5) ---
    {
        "model_id": "bio_mitosis",
        "title": "Quá trình Nguyên phân & Chu kì tế bào",
        "subject": "BIOLOGY",
        "render_type": "JAVIS_PRESET",
        "template_id": "BIO_MITOSIS",
        "concepts": ["nguyen phan", "mitosis", "chu ki te bao", "te bao", "nhiem sac the", "ki dau", "ki giua", "ki sau", "ki cuoi"],
        "interactive_params": [],
    },
    {
        "model_id": "bio_dna_fork",
        "title": "Cấu trúc & Nhân đôi DNA (Chạc chữ Y, Okazaki)",
        "subject": "BIOLOGY",
        "render_type": "JAVIS_PRESET",
        "template_id": "BIO_DNA_FORK",
        "concepts": ["dna", "adn", "nhan doi", "tai ban", "okazaki", "mach khuon", "gen", "gene", "nucleotide", "bo sung"],
        "interactive_params": [],
    },
    {
        "model_id": "bio_heart_circulation",
        "title": "Cấu tạo tim & Vòng tuần hoàn máu ở người",
        "subject": "BIOLOGY",
        "render_type": "JAVIS_PRESET",
        "template_id": "BIO_HEART_CIRCULATION",
        "concepts": ["tim", "tuan hoan", "vong tuan hoan", "tam nhi", "tam that", "dong mach", "tinh mach", "huyet ap"],
        "interactive_params": [],
    },
    {
        "model_id": "bio_enzyme_activity",
        "title": "Hoạt tính Enzyme theo nhiệt độ & pH",
        "subject": "BIOLOGY",
        "render_type": "JAVIS_PRESET",
        "template_id": "BIO_ENZYME_ACTIVITY",
        "concepts": ["enzyme", "hoat tinh enzyme", "co chat", "trung tam hoat dong", "bien tinh", "nhiet do toi uu"],
        "interactive_params": ["temp", "pH"],
    },
    {
        "model_id": "bio_action_potential",
        "title": "Điện thế hoạt động của Neuron & Dẫn truyền xung",
        "subject": "BIOLOGY",
        "render_type": "JAVIS_PRESET",
        "template_id": "BIO_ACTION_POTENTIAL",
        "concepts": ["neuron", "dien the hoat dong", "synapse", "than kinh", "khu cuc", "tai phan cuc", "xung than kinh"],
        "interactive_params": [],
    },
]

# Extended iconic Javis interactive simulations (mapped to LEGACY_BLUEPRINTS in Teacher Board)
EXTENDED_LEGACY_REGISTRY: List[Dict[str, Any]] = [
    {
        "model_id": "phys_projectile",
        "title": "Chuyển động ném xiên (v₀, α, g)",
        "subject": "PHYSICS",
        "render_type": "JAVIS_PRESET",
        "template_id": "PHYS_PROJECTILE",
        "concepts": ["nem xien", "chuyen dong nem xien", "nem ngang", "chuyen dong nem ngang", "tam xa", "quy dao parabol", "projectile"],
        "interactive_params": ["v0", "alpha", "g"],
    },
    {
        "model_id": "phys_pendulum",
        "title": "Con lắc đơn & Dao động tuần hoàn (T = 2π√(l/g))",
        "subject": "PHYSICS",
        "render_type": "JAVIS_PRESET",
        "template_id": "PHYS_PENDULUM",
        "concepts": ["con lac don", "con lac", "chu ky con lac", "pendulum"],
        "symbolic_equations": ["T - 2*pi*sqrt(l/g)"],
        "interactive_params": ["L", "theta0", "g"],
    },
    {
        "model_id": "phys_inclined",
        "title": "Mặt phẳng nghiêng & Lực ma sát",
        "subject": "PHYSICS",
        "render_type": "JAVIS_PRESET",
        "template_id": "PHYS_INCLINED",
        "concepts": ["mat phang nghieng", "ma sat", "luc ma sat", "vat truot"],
        "interactive_params": ["alpha", "mu", "m"],
    },
    {
        "model_id": "phys_rlc_phasor",
        "title": "Mạch điện xoay chiều RLC & Giản đồ Fresnel",
        "subject": "PHYSICS",
        "render_type": "JAVIS_PRESET",
        "template_id": "PHYS_RLC_PHASOR",
        "concepts": ["mach rlc", "rlc", "fresnel", "dien xoay chieu", "cong huong dien", "tong tro"],
        "interactive_params": ["R", "L", "C", "omega"],
    },
    {
        "model_id": "phys_ripple_tank",
        "title": "Bể sóng & Giao thoa sóng nước 2 nguồn",
        "subject": "PHYSICS",
        "render_type": "JAVIS_PRESET",
        "template_id": "PHYS_RIPPLE_TANK",
        "concepts": ["be song", "song nuoc", "giao thoa song nuoc", "hai nguon song"],
        "interactive_params": ["lambda", "f", "d"],
    },
    {
        "model_id": "bio_photosynthesis",
        "title": "Quang hợp ở thực vật (Nhiệt độ & Ánh sáng)",
        "subject": "BIOLOGY",
        "render_type": "JAVIS_PRESET",
        "template_id": "BIO_PHOTOSYNTHESIS",
        "concepts": ["quang hop", "luc lap", "khi khong", "cuong do quang hop"],
        "interactive_params": ["temperature", "light"],
    },
    {
        "model_id": "chem_balance_scale",
        "title": "Cân bằng phương trình hóa học",
        "subject": "CHEMISTRY",
        "render_type": "JAVIS_PRESET",
        "template_id": "CHEM_BALANCE_SCALE",
        "concepts": ["can bang phuong trinh", "can bang hoa hoc"],
        "interactive_params": ["c1", "c2", "c3"],
    },
    {
        "model_id": "chem_titration",
        "title": "Chuẩn độ Acid – Base & Đường cong pH",
        "subject": "CHEMISTRY",
        "render_type": "JAVIS_PRESET",
        "template_id": "CHEM_EQUILIBRIUM_TITRATION",
        "concepts": ["chuan do", "diem tuong duong", "duong cong ph"],
        "interactive_params": ["Vb"],
    },
]

# Lazy-load full 225-model Javis preset_catalog.json for Tier 2 extended lookup
_CATALOG_CACHE: Optional[List[Dict[str, Any]]] = None


def _load_preset_catalog() -> List[Dict[str, Any]]:
    global _CATALOG_CACHE
    if _CATALOG_CACHE is not None:
        return _CATALOG_CACHE
    try:
        cat_path = os.path.join(os.path.dirname(os.path.dirname(__file__)), "data", "preset_catalog.json")
        with open(cat_path, "r", encoding="utf-8") as f:
            raw = json.load(f)
        _CATALOG_CACHE = raw if isinstance(raw, list) else []
    except Exception:
        _CATALOG_CACHE = []
    return _CATALOG_CACHE


def _normalize_equation_for_sympy(expr_str: str) -> Optional[str]:
    if not expr_str or "=" not in expr_str:
        return None
    s = expr_str.strip()
    s = s.replace("\\cdot", "*").replace("·", "*").replace("×", "*").replace("−", "-")
    s = s.replace("\\lambda", "lam").replace("λ", "lam").replace("\\Delta", "").replace("Δ", "")
    s = re.sub(r"\\frac\{([^}]+)\}\{([^}]+)\}", r"((\1)/(\2))", s)
    s = re.sub(r"\\(?:text|mathrm)\{([^}]+)\}", r"\1", s)
    parts = s.split("=")
    if len(parts) != 2:
        return None
    lhs, rhs = parts[0].strip(), parts[1].strip()
    if not lhs or not rhs:
        return None
    return f"({lhs}) - ({rhs})"


def _symbolic_equations_equivalent(user_eq: str, target_diff_str: str) -> bool:
    """
    Tier 1 SymPy structural equivalence check:
    F = m*a, a = F/m, m = F/a all simplify to the same zero-set (F - m*a = 0).
    """
    if not SYMPY_OK:
        return False
    user_diff_str = _normalize_equation_for_sympy(user_eq)
    if not user_diff_str:
        return False
    try:
        u_expr = parse_expr(user_diff_str, transformations=_TRANSFORMS)
        t_expr = parse_expr(target_diff_str, transformations=_TRANSFORMS)
        if not u_expr.free_symbols or not t_expr.free_symbols:
            return False
        # Must use same variable names (case-sensitive or lowered match)
        u_names = {str(s).lower() for s in u_expr.free_symbols}
        t_names = {str(s).lower() for s in t_expr.free_symbols}
        if u_names != t_names:
            return False
        # Re-parse with lowercase symbols so F=ma and f=ma both match
        u_low = parse_expr(user_diff_str.lower(), transformations=_TRANSFORMS)
        t_low = parse_expr(target_diff_str.lower(), transformations=_TRANSFORMS)
        # Clear denominators and check if u_low / t_low is a nonzero monomial/rational factor
        u_num = sp.together(u_low).as_numer_denom()[0]
        t_num = sp.together(t_low).as_numer_denom()[0]
        if sp.simplify(u_num - t_num) == 0 or sp.simplify(u_num + t_num) == 0:
            return True
        ratio = sp.simplify(u_num / t_num)
        if ratio.is_Number and ratio != 0:
            return True
        # e.g., a - F/m = (a*m - F)/m -> u_num = a*m - F = -(F - m*a)
        rem = sp.rem(sp.expand(u_num), sp.expand(t_num))
        return sp.simplify(rem) == 0
    except Exception:
        return False


def extract_function_params(raw_expr: str) -> Dict[str, Any]:
    """
    Extracts interactive parameters from mathematical functions.
    Example: 'y = 2x^2 - 3x + 1' -> {'a': 2.0, 'b': -3.0, 'c': 1.0, 'degree': 2, 'expression': 'y = 2x^2 - 3x + 1'}
    """
    params: Dict[str, Any] = {}
    if not raw_expr:
        return params
    m = re.search(r"(?:y|f\s*\(\s*x\s*\)|g\s*\(\s*x\s*\))\s*=\s*(.+)$", raw_expr.strip(), re.I)
    if not m:
        return params
    rhs = m.group(1).strip()
    params["expression"] = raw_expr.strip()
    if not SYMPY_OK:
        return params
    try:
        x = sp.Symbol("x")
        cleaned = rhs.replace("−", "-").replace("·", "*").replace("×", "*")
        expr = parse_expr(cleaned, local_dict={"x": x}, transformations=_TRANSFORMS)
        poly = sp.Poly(expr, x)
        deg = poly.degree()
        coeffs = [float(c) for c in poly.all_coeffs()]
        params["degree"] = deg
        if deg == 2 and len(coeffs) == 3:
            params["a"], params["b"], params["c"] = coeffs[0], coeffs[1], coeffs[2]
        elif deg == 1 and len(coeffs) == 2:
            params["a"], params["b"] = coeffs[0], coeffs[1]
        elif deg == 3 and len(coeffs) == 4:
            params["a"], params["b"], params["c"], params["d"] = coeffs[0], coeffs[1], coeffs[2], coeffs[3]
    except Exception:
        pass
    return params


def _subject_allowed(model_subject: str, cls: ContentClassificationResult) -> bool:
    """Tier 3: Strict subject constraint guard to avoid cross-subject false matches."""
    if not cls.subject_candidates or "GENERAL" in cls.subject_candidates:
        return True
    return model_subject in cls.subject_candidates


def match_stem_models(
    cls: ContentClassificationResult,
    suitability: SuitabilityResult,
    local_template_id: Optional[str] = None,
    local_confidence: float = 0.0,
) -> ModelMatchingResult:
    """
    3-Tier STEM Model Matching:
      - Returns NO_MODEL_FOUND immediately if suitability is NOT_SUITABLE.
      - Tier 1: Symbolic AST / SymPy structural equivalence & function parameter extraction.
      - Tier 2: Semantic concept matching against 20-model registry + 225-preset Javis catalog.
      - Tier 3: Subject constraint validation + abstention threshold (< 0.58 -> NO_MODEL_FOUND).
    """
    t0 = time.perf_counter()

    if suitability.suitability_label == "NOT_SUITABLE":
        return ModelMatchingResult(
            trace_id=cls.trace_id,
            status="NO_MODEL_FOUND",
            matched_models=[],
            top_confidence=0.0,
            latency_ms=round((time.perf_counter() - t0) * 1000, 3),
        )

    raw = (cls.extracted_latex or cls.extracted_text or "").strip()
    folded = fold_vi(f"{cls.extracted_text} {cls.extracted_latex}")
    tokens = set(re.findall(r"[a-z0-9]+", folded))
    candidates: Dict[str, MatchedModel] = {}

    def register(m: MatchedModel) -> None:
        prev = candidates.get(m.template_id)
        if prev is None or m.match_confidence > prev.match_confidence:
            candidates[m.template_id] = m

    # --- TIER 1: Symbolic & Structural Matching ---
    # 1a. Explicit graph y = f(x)
    if cls.content_category == "GRAPH" or re.search(r"(?:^|\b)(?:y|f\s*\(\s*x\s*\))\s*=", raw, re.I):
        f_params = extract_function_params(raw)
        register(
            MatchedModel(
                model_id="math_graph_func",
                title=f"Đồ thị hàm số ({raw[:32]})" if raw else "Đồ thị hàm số 2D",
                subject="MATH",
                render_type="JAVIS_GRAPH",
                template_id="MATH_GRAPH",
                match_confidence=0.96,
                match_tier="TIER1_SYMBOLIC",
                extracted_params=f_params,
                expression=raw or None,
            )
        )
        if f_params.get("degree") == 2:
            register(
                MatchedModel(
                    model_id="math_quadratic",
                    title="Khảo sát Parabol & Dấu tam thức bậc hai",
                    subject="MATH",
                    render_type="JAVIS_PRESET",
                    template_id="MATH_QUADRATIC",
                    match_confidence=0.89,
                    match_tier="TIER1_SYMBOLIC",
                    extracted_params=f_params,
                    expression=raw,
                )
            )

    # 1b. SymPy symbolic equations in registry (e.g. F=ma <=> a=F/m, U=IR <=> I=U/R)
    all_curated = STEM_MODEL_REGISTRY + EXTENDED_LEGACY_REGISTRY
    for spec in all_curated:
        if not _subject_allowed(spec["subject"], cls):
            continue
        for eq_pat in spec.get("symbolic_equations", []):
            if _symbolic_equations_equivalent(raw, eq_pat):
                register(
                    MatchedModel(
                        model_id=spec["model_id"],
                        title=spec["title"],
                        subject=spec["subject"],
                        render_type=spec["render_type"],
                        template_id=spec["template_id"],
                        match_confidence=0.95,
                        match_tier="TIER1_SYMBOLIC",
                        extracted_params={"equation": raw},
                        expression=raw,
                    )
                )
        # 1c. Chemistry molecular formulas & reactions
        if spec.get("chem_formulas"):
            for formula in spec["chem_formulas"]:
                if re.search(rf"\b{re.escape(formula)}\b", raw):
                    register(
                        MatchedModel(
                            model_id=spec["model_id"],
                            title=f"{spec['title']} ({formula})",
                            subject="CHEMISTRY",
                            render_type=spec["render_type"],
                            template_id=spec["template_id"],
                            match_confidence=0.91,
                            match_tier="TIER1_SYMBOLIC",
                            extracted_params={"formula": formula},
                            expression=raw,
                        )
                    )
        if spec.get("chem_reaction") and re.search(r"(->|→|⇌)", raw):
            register(
                MatchedModel(
                    model_id=spec["model_id"],
                    title=spec["title"],
                    subject="CHEMISTRY",
                    render_type=spec["render_type"],
                    template_id=spec["template_id"],
                    match_confidence=0.93,
                    match_tier="TIER1_SYMBOLIC",
                    extracted_params={"equation": raw},
                    expression=raw,
                )
            )

    # --- TIER 2: Semantic Concept Matching (20-model registry + iconic legacy models + 225 Javis presets) ---
    for spec in all_curated:
        if not _subject_allowed(spec["subject"], cls):
            continue
        hits = 0
        phrase_hits = 0
        for concept in spec.get("concepts", []):
            if " " in concept:
                if concept in folded:
                    phrase_hits += 1
            else:
                if concept in tokens or (len(concept) >= 4 and concept in folded):
                    hits += 1
        if phrase_hits > 0 or hits >= 1:
            score = min(0.94, 0.64 + 0.20 * phrase_hits + 0.12 * hits)
            if score >= 0.58:
                register(
                    MatchedModel(
                        model_id=spec["model_id"],
                        title=spec["title"],
                        subject=spec["subject"],
                        render_type=spec["render_type"],
                        template_id=spec["template_id"],
                        match_confidence=round(score, 3),
                        match_tier="TIER2_SEMANTIC",
                        extracted_params={"query": raw} if raw else {},
                        expression=raw or None,
                    )
                )

    # Extended search over all 225 presets in preset_catalog.json if Tier 1/2 found < 2 strong models
    if len(candidates) < 2 and len(tokens) >= 2:
        for item in _load_preset_catalog():
            eng = str(item.get("engine", "GENERAL")).upper()
            if not _subject_allowed(eng, cls):
                continue
            title_fold = fold_vi(item.get("title", ""))
            title_toks = {t for t in re.findall(r"[a-z0-9]+", title_fold) if len(t) >= 3}
            if not title_toks:
                continue
            overlap = tokens & title_toks
            if len(overlap) >= 2:
                ratio = len(overlap) / max(1, min(len(tokens), len(title_toks)))
                score = round(min(0.86, 0.50 + 0.36 * ratio), 3)
                if score >= 0.62:
                    register(
                        MatchedModel(
                            model_id=item["id"].lower(),
                            title=item["title"],
                            subject=eng if eng in ("MATH", "PHYSICS", "CHEMISTRY", "BIOLOGY") else "GENERAL",
                            render_type="JAVIS_PRESET",
                            template_id=item["id"],
                            match_confidence=score,
                            match_tier="TIER2_SEMANTIC",
                            extracted_params={"query": raw},
                            expression=raw or None,
                        )
                    )

    # --- TIER 3: Optional Local Hint from Javis Teacher Board's routeLocally() ---
    if local_template_id and local_confidence >= 0.72 and local_template_id not in candidates:
        sub: SubjectName = (cls.subject_candidates[0] if cls.subject_candidates else "GENERAL")
        register(
            MatchedModel(
                model_id=local_template_id.lower(),
                title=f"Mô hình Javis ({local_template_id})",
                subject=sub,
                render_type="JAVIS_GRAPH" if local_template_id == "MATH_GRAPH" else "JAVIS_PRESET",
                template_id=local_template_id,
                match_confidence=round(min(0.88, local_confidence), 3),
                match_tier="TIER3_LOCAL_HINT",
                extracted_params=extract_function_params(raw) if local_template_id == "MATH_GRAPH" else {},
                expression=raw or None,
            )
        )

    # Rank Top-2 and enforce strict abstention threshold
    ranked = sorted(candidates.values(), key=lambda m: (-m.match_confidence, m.model_id))
    valid = [m for m in ranked if m.match_confidence >= 0.58][:2]

    if not valid:
        return ModelMatchingResult(
            trace_id=cls.trace_id,
            status="NO_MODEL_FOUND",
            matched_models=[],
            top_confidence=0.0,
            latency_ms=round((time.perf_counter() - t0) * 1000, 3),
        )

    return ModelMatchingResult(
        trace_id=cls.trace_id,
        status="MATCHED",
        matched_models=valid,
        top_confidence=valid[0].match_confidence,
        extracted_params=valid[0].extracted_params,
        latency_ms=round((time.perf_counter() - t0) * 1000, 3),
    )
