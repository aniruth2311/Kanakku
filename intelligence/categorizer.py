"""Financial transaction categorizer using trained token likelihoods and deterministic domain priors."""

from __future__ import annotations

import json
import math
import re
from pathlib import Path
from typing import Any

ARTIFACT_PATH = Path(__file__).resolve().parent / "artifacts" / "model_artifacts.json"

PRIOR_KEYWORDS: dict[str, list[str]] = {
    "Food": [
        "grocery", "groceries", "market", "restaurant", "cafe", "coffee", "kitchen",
        "bistro", "bakery", "dining", "lunch", "dinner", "breakfast", "food", "swiggy",
        "zomato", "harvest", "organic", "produce", "roasters", "sagar",
    ],
    "Shopping": [
        "apparel", "clothing", "mall", "store", "amazon", "flipkart", "electronics",
        "digital", "croma", "decathlon", "shoes", "watch", "book", "books", "stationery",
        "accessories", "retail", "shopping", "loom",
    ],
    "Travel": [
        "flight", "airlines", "indigo", "uber", "ola", "cab", "taxi", "metro", "rail",
        "transit", "fuel", "petrol", "diesel", "shell", "airport", "hotel", "travel",
        "charter", "train", "bus",
    ],
    "Healthcare": [
        "pharmacy", "medical", "hospital", "clinic", "doctor", "health", "diagnostics",
        "apollo", "aster", "optical", "lens", "medicine", "medicines", "dental", "checkup",
    ],
    "Education": [
        "tuition", "course", "coursera", "udemy", "academy", "school", "college",
        "university", "workshop", "handbook", "certification", "learning", "education",
    ],
    "Utilities": [
        "electricity", "power", "water", "broadband", "internet", "fiber", "fibernet",
        "mobile", "postpaid", "airtel", "jio", "gas", "bill", "utility", "bescom",
    ],
    "Entertainment": [
        "cinema", "movie", "movies", "pvr", "netflix", "spotify", "streaming", "concert",
        "symphony", "gaming", "tickets", "entertainment", "music", "theater",
    ],
    "Housing": [
        "rent", "apartment", "residency", "mortgage", "maintenance", "society", "repairs",
        "plumbing", "electrical", "housing", "lease", "landlord",
    ],
    "Salary": [
        "salary", "payroll", "paycheck", "stipend", "bonus", "compensation", "wages",
    ],
    "Investment": [
        "dividend", "interest", "yield", "treasury", "mutual", "fund", "nifty", "stock",
        "equity", "investment", "deposit",
    ],
    "Others": [
        "courier", "postal", "charity", "donation", "fee", "renewal", "service", "misc",
        "wire", "transfer", "remittance", "offshore", "exchange", "settlement",
    ],
}


def tokenize(text: str) -> list[str]:
    return re.findall(r"[a-z0-9]+", (text or "").lower())


def load_artifacts() -> dict[str, Any]:
    if ARTIFACT_PATH.exists():
        try:
            return json.loads(ARTIFACT_PATH.read_text(encoding="utf-8"))
        except Exception:
            return {}
    return {}


def categorize_transaction(
    merchant: str,
    description: str,
    tx_type: str = "EXPENSE",
    existing_category: str | None = None,
    is_manual_category: bool = False,
) -> dict[str, Any]:
    if is_manual_category and existing_category:
        return {
            "category": existing_category,
            "confidence": 1.0,
            "preserved_manual": True,
        }

    tokens = tokenize(f"{merchant} {description}")
    artifacts = load_artifacts()
    trained_weights: dict[str, dict[str, float]] = artifacts.get("category_token_log_probs", {})
    category_priors: dict[str, float] = artifacts.get("category_priors", {})

    allowed_categories = (
        ["Salary", "Investment", "Others"]
        if tx_type == "INCOME"
        else ["Food", "Shopping", "Travel", "Healthcare", "Education", "Utilities", "Entertainment", "Housing", "Others"]
    )

    scores: dict[str, float] = {}
    for cat in allowed_categories:
        score = category_priors.get(cat, -2.5)
        cat_keywords = set(PRIOR_KEYWORDS.get(cat, []))
        cat_weights = trained_weights.get(cat, {})
        for tok in tokens:
            if tok in cat_weights:
                score += cat_weights[tok]
            elif tok in cat_keywords:
                score += 2.6
        # Direct rule boost for exact keyword hits
        keyword_hits = sum(1 for tok in tokens if tok in cat_keywords)
        score += keyword_hits * 1.8
        scores[cat] = score

    # Pick highest score; fall back to Others/Salary if no signal matched
    best_cat = max(scores, key=lambda c: scores[c])
    best_score = scores[best_cat]
    any_keyword = any(
        tok in PRIOR_KEYWORDS.get(cat, []) or tok in trained_weights.get(cat, {})
        for cat in allowed_categories
        for tok in tokens
    )
    if not any_keyword:
        best_cat = "Salary" if tx_type == "INCOME" else "Others"
        confidence = 0.45
    else:
        exp_scores = {c: math.exp(min(20.0, s - best_score)) for c, s in scores.items()}
        total = sum(exp_scores.values()) or 1.0
        confidence = round(min(0.99, max(0.51, exp_scores[best_cat] / total)), 2)

    return {
        "category": best_cat,
        "confidence": confidence,
        "preserved_manual": False,
    }
