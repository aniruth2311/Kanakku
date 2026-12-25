"""Financial trend prediction with confidence assessment and insufficient-data handling."""

from __future__ import annotations

import statistics
from collections import defaultdict
from datetime import datetime
from typing import Any


def _month_key(occurred_at: str) -> str:
    try:
        cleaned = occurred_at.strip()
        if cleaned.endswith("Z"):
            cleaned = cleaned[:-1] + "+00:00"
        dt = datetime.fromisoformat(cleaned)
        return dt.strftime("%Y-%m")
    except Exception:
        return occurred_at[:7] if len(occurred_at) >= 7 else "2026-01"


def _add_months(ym: str, offset: int) -> str:
    y, m = map(int, ym.split("-"))
    total = (y * 12 + (m - 1)) + offset
    ny = total // 12
    nm = (total % 12) + 1
    return f"{ny:04d}-{nm:02d}"


def _linear_slope(values: list[float]) -> float:
    n = len(values)
    if n < 2:
        return 0.0
    x_mean = (n - 1) / 2.0
    y_mean = sum(values) / n
    num = sum((i - x_mean) * (v - y_mean) for i, v in enumerate(values))
    den = sum((i - x_mean) ** 2 for i in range(n))
    return num / den if den > 0 else 0.0


def generate_financial_forecast(transactions: list[dict[str, Any]], horizon_months: int = 4) -> dict[str, Any]:
    horizon_months = max(1, min(12, int(horizon_months)))
    monthly: dict[str, dict[str, float]] = defaultdict(lambda: {"income": 0.0, "expense": 0.0})

    for tx in transactions:
        mk = _month_key(str(tx.get("occurred_at", "")))
        amt = float(tx.get("amount", 0.0))
        if str(tx.get("tx_type", "EXPENSE")).upper() == "INCOME":
            monthly[mk]["income"] += amt
        else:
            monthly[mk]["expense"] += amt

    sorted_months = sorted(monthly.keys())
    if len(sorted_months) < 2 or len(transactions) < 4:
        return {
            "sufficient_data": False,
            "confidence_level": "INSUFFICIENT_DATA",
            "months_analyzed": len(sorted_months),
            "historical": [
                {
                    "month": m,
                    "income": round(monthly[m]["income"], 2),
                    "expense": round(monthly[m]["expense"], 2),
                    "net": round(monthly[m]["income"] - monthly[m]["expense"], 2),
                }
                for m in sorted_months
            ],
            "projections": [],
            "trend_summary": "Insufficient historical records for reliable multi-month trend forecasting.",
            "limitations": [
                "At least 2 distinct months and 4 recorded transactions are required before projecting future cash flow.",
                "Projections are statistical estimates and do not guarantee future income or spending outcomes.",
            ],
        }

    incomes = [monthly[m]["income"] for m in sorted_months]
    expenses = [monthly[m]["expense"] for m in sorted_months]

    avg_income = statistics.mean(incomes)
    avg_expense = statistics.mean(expenses)
    exp_slope = _linear_slope(expenses)
    inc_slope = _linear_slope(incomes) * 0.5  # Dampened income trend

    exp_stdev = statistics.pstdev(expenses) if len(expenses) > 1 else avg_expense * 0.12
    cov = (exp_stdev / avg_expense) if avg_expense > 0 else 0.5

    if len(sorted_months) >= 5 and cov < 0.25:
        confidence = "HIGH"
    elif len(sorted_months) >= 3 and cov < 0.45:
        confidence = "MODERATE"
    else:
        confidence = "LOW"

    last_month = sorted_months[-1]
    projections = []
    for step in range(1, horizon_months + 1):
        damping = 0.82 ** step
        proj_income = max(0.0, avg_income + inc_slope * step * damping)
        proj_expense = max(0.0, avg_expense + exp_slope * step * damping)
        margin = max(proj_expense * 0.08, exp_stdev * 0.85)
        projections.append({
            "month": _add_months(last_month, step),
            "projected_income": round(proj_income, 2),
            "projected_expense": round(proj_expense, 2),
            "projected_net": round(proj_income - proj_expense, 2),
            "expense_lower_bound": round(max(0.0, proj_expense - margin), 2),
            "expense_upper_bound": round(proj_expense + margin, 2),
        })

    if exp_slope > avg_expense * 0.04:
        trend_direction = "upward"
        trend_summary = "Monthly expenses show an upward trajectory; review discretionary categories to preserve savings velocity."
    elif exp_slope < -avg_expense * 0.04:
        trend_direction = "downward"
        trend_summary = "Monthly expenses are trending downward, strengthening projected net monthly surplus."
    else:
        trend_direction = "stable"
        trend_summary = "Spending cadence remains relatively steady relative to historical monthly averages."

    return {
        "sufficient_data": True,
        "confidence_level": confidence,
        "trend_direction": trend_direction,
        "months_analyzed": len(sorted_months),
        "historical": [
            {
                "month": m,
                "income": round(monthly[m]["income"], 2),
                "expense": round(monthly[m]["expense"], 2),
                "net": round(monthly[m]["income"] - monthly[m]["expense"], 2),
            }
            for m in sorted_months
        ],
        "projections": projections,
        "trend_summary": trend_summary,
        "limitations": [
            "Forecasts assume recurring bills and recent spending behavior remain consistent.",
            "One-off seasonal expenses, unexpected income shifts, or market changes are not guaranteed.",
        ],
    }
