"""JSON stdin/stdout CLI entry point for Kanakku financial intelligence processing."""

from __future__ import annotations

import json
import sys
from collections import defaultdict
from typing import Any

from anomaly_detector import score_transaction_risk
from categorizer import categorize_transaction
from forecaster import generate_financial_forecast


def build_deterministic_insights(
    transactions: list[dict[str, Any]],
    budgets: list[dict[str, Any]],
    alerts: list[dict[str, Any]],
    forecast: dict[str, Any],
    currency: str = "INR",
) -> list[dict[str, str]]:
    insights: list[dict[str, str]] = []
    expenses = [tx for tx in transactions if str(tx.get("tx_type", "EXPENSE")).upper() == "EXPENSE"]
    incomes = [tx for tx in transactions if str(tx.get("tx_type", "INCOME")).upper() == "INCOME"]

    total_expense = sum(float(tx.get("amount", 0.0)) for tx in expenses)
    total_income = sum(float(tx.get("amount", 0.0)) for tx in incomes)

    if not transactions:
        return [
            {
                "title": "Ready for Your First Financial Entries",
                "summary": "Add manual income or expense records, or import a CSV statement to unlock category breakdowns, anomaly checks, and cash-flow projections.",
                "category": "Onboarding",
            }
        ]

    cat_totals: dict[str, float] = defaultdict(float)
    for tx in expenses:
        cat_totals[str(tx.get("category", "Others"))] += float(tx.get("amount", 0.0))

    if cat_totals:
        top_cat = max(cat_totals, key=lambda c: cat_totals[c])
        share = (cat_totals[top_cat] / total_expense * 100.0) if total_expense > 0 else 0.0
        insights.append({
            "title": f"Primary Expense Concentration: {top_cat}",
            "summary": f"{top_cat} represents {share:.1f}% of recorded spending ({currency} {cat_totals[top_cat]:,.2f}). Setting a monthly budget cap on this category helps keep discretionary outflow predictable.",
            "category": "Spending Pattern",
        })

    if total_income > 0:
        savings_rate = ((total_income - total_expense) / total_income) * 100.0
        if savings_rate >= 20:
            insights.append({
                "title": "Healthy Net Savings Buffer",
                "summary": f"Your recorded net retention is {savings_rate:.1f}% of income. Directing a fixed monthly transfer toward your active savings goals can reinforce long-term reserves.",
                "category": "Savings",
            })
        elif savings_rate >= 0:
            insights.append({
                "title": "Tight Monthly Margin Detected",
                "summary": f"Expenses currently absorb {100.0 - savings_rate:.1f}% of recorded income. Reviewing recurring subscriptions and discretionary purchases could expand your monthly surplus.",
                "category": "Budgeting",
            })
        else:
            insights.append({
                "title": "Outflows Exceed Recorded Income",
                "summary": f"Total recorded expenses exceed income by {currency} {abs(total_income - total_expense):,.2f}. Verify whether recent income entries are missing or trim non-essential spending.",
                "category": "Cash Flow",
            })

    # Budget utilization check
    for b in budgets:
        limit_val = float(b.get("monthly_limit", 0.0))
        cat = str(b.get("category", ""))
        spent = cat_totals.get(cat, 0.0)
        if limit_val > 0 and spent >= limit_val * 0.85:
            pct = (spent / limit_val) * 100.0
            insights.append({
                "title": f"{cat} Budget Threshold Reached",
                "summary": f"{cat} spending is at {pct:.0f}% of your {currency} {limit_val:,.2f} limit. Consider pausing non-urgent outlays in this category until next cycle.",
                "category": "Budgeting",
            })
            break

    open_alerts = [a for a in alerts if str(a.get("status", "OPEN")) in ("OPEN", "REVIEWING", "ESCALATED")]
    if open_alerts:
        insights.append({
            "title": f"{len(open_alerts)} Transaction Alert(s) Pending Verification",
            "summary": "Unusual amount, velocity, or duplicate patterns were flagged for review. Automated signals highlight deviations for confirmation and do not confirm fraud on their own.",
            "category": "Risk Review",
        })

    if forecast.get("sufficient_data") and forecast.get("trend_summary"):
        insights.append({
            "title": "Cash-Flow Projection Outlook",
            "summary": f"{forecast['trend_summary']} Forecast confidence is {forecast.get('confidence_level', 'MODERATE').lower()}, subject to recurring income and spending stability.",
            "category": "Forecast",
        })

    return insights[:5]


def main() -> None:
    raw = sys.stdin.read()
    if not raw.strip():
        print(json.dumps({"error": "Empty payload"}))
        sys.exit(1)

    payload = json.loads(raw)
    action = payload.get("action")

    if action == "analyze_transaction":
        tx = payload.get("transaction", {})
        history = payload.get("history", [])
        threshold = float(payload.get("alert_threshold", 55.0))
        high_threshold = float(payload.get("high_threshold", 78.0))
        cat_res = categorize_transaction(
            merchant=str(tx.get("merchant", "")),
            description=str(tx.get("description", "")),
            tx_type=str(tx.get("tx_type", "EXPENSE")),
            existing_category=tx.get("category"),
            is_manual_category=bool(tx.get("is_manual_category", False)),
        )
        tx_with_cat = {**tx, "category": cat_res["category"]}
        risk_res = score_transaction_risk(tx_with_cat, history, threshold, high_threshold)
        print(json.dumps({"categorization": cat_res, "risk": risk_res}))
        return

    if action == "analyze_batch":
        items = payload.get("transactions", [])
        history = list(payload.get("history", []))
        threshold = float(payload.get("alert_threshold", 55.0))
        high_threshold = float(payload.get("high_threshold", 78.0))
        results = []
        for item in items:
            cat_res = categorize_transaction(
                merchant=str(item.get("merchant", "")),
                description=str(item.get("description", "")),
                tx_type=str(item.get("tx_type", "EXPENSE")),
                existing_category=item.get("category"),
                is_manual_category=bool(item.get("is_manual_category", False)),
            )
            tx_with_cat = {**item, "category": cat_res["category"]}
            risk_res = score_transaction_risk(tx_with_cat, history, threshold, high_threshold)
            history.append(tx_with_cat)
            results.append({"id": item.get("id"), "categorization": cat_res, "risk": risk_res})
        print(json.dumps({"results": results}))
        return

    if action == "forecast":
        txs = payload.get("transactions", [])
        horizon = int(payload.get("horizon_months", 4))
        print(json.dumps(generate_financial_forecast(txs, horizon)))
        return

    if action == "insights_summary":
        txs = payload.get("transactions", [])
        budgets = payload.get("budgets", [])
        alerts = payload.get("alerts", [])
        horizon = int(payload.get("horizon_months", 4))
        currency = str(payload.get("currency", "INR"))
        forecast = generate_financial_forecast(txs, horizon)
        insights = build_deterministic_insights(txs, budgets, alerts, forecast, currency)
        print(json.dumps({"forecast": forecast, "insights": insights}))
        return

    print(json.dumps({"error": f"Unknown action: {action}"}))
    sys.exit(1)


if __name__ == "__main__":
    main()
