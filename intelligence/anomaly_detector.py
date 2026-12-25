"""Explainable suspicious financial activity detection without absolute fraud claims."""

from __future__ import annotations

import json
import statistics
from datetime import datetime
from pathlib import Path
from typing import Any

ARTIFACT_PATH = Path(__file__).resolve().parent / "artifacts" / "model_artifacts.json"


def _parse_ts(value: str) -> datetime:
    cleaned = (value or "").strip()
    if cleaned.endswith("Z"):
        cleaned = cleaned[:-1] + "+00:00"
    try:
        return datetime.fromisoformat(cleaned)
    except Exception:
        return datetime.now()


def _load_category_baselines() -> dict[str, dict[str, float]]:
    if ARTIFACT_PATH.exists():
        try:
            data = json.loads(ARTIFACT_PATH.read_text(encoding="utf-8"))
            return data.get("category_stats", {})
        except Exception:
            return {}
    return {}


def score_transaction_risk(
    candidate: dict[str, Any],
    history: list[dict[str, Any]],
    alert_threshold: float = 55.0,
    high_threshold: float = 78.0,
) -> dict[str, Any]:
    tx_type = str(candidate.get("tx_type", "EXPENSE")).upper()
    if tx_type == "INCOME":
        return {
            "risk_score": 0.0,
            "severity": "LOW",
            "flagged": False,
            "signals": [],
            "reason": "Income credit verified within normal intake profile.",
        }

    amount = float(candidate.get("amount", 0.0))
    category = str(candidate.get("category", "Others"))
    merchant = str(candidate.get("merchant", "")).strip().lower()
    cand_ts = _parse_ts(str(candidate.get("occurred_at", "")))
    cand_id = str(candidate.get("id", ""))

    signals: list[str] = []
    score = 0.0

    # 1. Category baseline & historical amount deviation
    cat_amounts = [
        float(tx.get("amount", 0.0))
        for tx in history
        if str(tx.get("tx_type", "EXPENSE")).upper() == "EXPENSE"
        and str(tx.get("category", "")) == category
        and str(tx.get("id", "")) != cand_id
    ]
    all_expenses = [
        float(tx.get("amount", 0.0))
        for tx in history
        if str(tx.get("tx_type", "EXPENSE")).upper() == "EXPENSE"
        and str(tx.get("id", "")) != cand_id
    ]

    baselines = _load_category_baselines()
    baseline = baselines.get(category)

    if len(cat_amounts) >= 3:
        median_val = statistics.median(cat_amounts)
        mad = statistics.median([abs(x - median_val) for x in cat_amounts]) or max(median_val * 0.25, 100.0)
        robust_z = (amount - median_val) / (1.4826 * mad)
        if robust_z >= 4.0 and amount > median_val * 2.5:
            score += min(48.0, 26.0 + robust_z * 3.0)
            signals.append(
                f"Amount ({amount:,.2f}) is {amount / max(median_val, 1.0):.1f}x higher than typical {category} median ({median_val:,.2f})"
            )
    elif len(all_expenses) >= 4:
        median_all = statistics.median(all_expenses)
        if amount > median_all * 4.5 and amount > 10000:
            score += 36.0
            signals.append(
                f"Amount ({amount:,.2f}) exceeds 4.5x typical account transaction size ({median_all:,.2f})"
            )
    elif baseline:
        base_mean = float(baseline.get("mean", 2500.0))
        base_std = max(float(baseline.get("std", 1500.0)), 500.0)
        z = (amount - base_mean) / base_std
        if z >= 3.0 and amount > 15000:
            score += min(42.0, 22.0 + z * 3.2)
            signals.append(f"Unusually high {category} outlay relative to category benchmark")

    # 2. Duplicate / near-duplicate transaction check within 24 hours
    for tx in history:
        if str(tx.get("id", "")) == cand_id:
            continue
        tx_merch = str(tx.get("merchant", "")).strip().lower()
        tx_amt = float(tx.get("amount", 0.0))
        tx_ts = _parse_ts(str(tx.get("occurred_at", "")))
        delta_hours = abs((cand_ts - tx_ts).total_seconds()) / 3600.0
        if delta_hours <= 24.0 and tx_merch == merchant and abs(tx_amt - amount) <= max(1.0, amount * 0.01):
            score += 44.0
            signals.append(
                f"Potential duplicate charge at '{candidate.get('merchant', '')}' within {max(1, int(delta_hours * 60))} minutes"
            )
            break

    # 3. Abnormal transaction frequency burst within 30 minutes
    burst_count = 0
    for tx in history:
        if str(tx.get("id", "")) == cand_id:
            continue
        tx_ts = _parse_ts(str(tx.get("occurred_at", "")))
        if abs((cand_ts - tx_ts).total_seconds()) <= 1800.0:
            burst_count += 1
    if burst_count >= 2:
        score += min(34.0, 18.0 + burst_count * 7.0)
        signals.append(f"High transaction velocity ({burst_count + 1} entries within 30 minutes)")

    # 4. Off-hours high-value transaction pattern (00:00 - 04:59)
    if 0 <= cand_ts.hour < 5 and amount >= 10000:
        score += 24.0
        signals.append(f"Late-night high-value activity ({cand_ts.strftime('%H:%M')} UTC)")

    bounded_score = round(min(98.0, max(0.0, score)), 1)
    if bounded_score >= high_threshold:
        severity = "HIGH"
    elif bounded_score >= alert_threshold:
        severity = "MEDIUM"
    else:
        severity = "LOW"

    flagged = bounded_score >= alert_threshold
    reason = (
        "; ".join(signals) + ". Flagged for review — automated indicators require human verification."
        if signals
        else "Activity aligns with historical spending cadence."
    )

    return {
        "risk_score": bounded_score,
        "severity": severity,
        "flagged": flagged,
        "signals": signals,
        "reason": reason,
    }
