"""Reproducible synthetic financial dataset generator for Kanakku training & evaluation."""

from __future__ import annotations

import json
import os
import random
from datetime import datetime, timedelta, timezone
from pathlib import Path

CATEGORY_CATALOG = {
    "Food": [
        ("Fresh Basket Market", "Weekly groceries and produce", (320, 2400)),
        ("Udupi Sagar Kitchen", "Lunch and filter coffee", (140, 680)),
        ("Blue Tokai Roasters", "Coffee beans and breakfast", (260, 950)),
        ("Daily Harvest Mart", "Organic pantry essentials", (450, 2900)),
        ("Spice Route Bistro", "Dinner with family", (850, 3200)),
    ],
    "Shopping": [
        ("Urban Loom Apparel", "Workwear and seasonal clothing", (1200, 5800)),
        ("Croma Digital Store", "Accessories and cables", (799, 4900)),
        ("Decathlon Sports", "Running shoes and gear", (1499, 6400)),
        ("Bookworm Corner", "Reference books and stationery", (420, 1950)),
    ],
    "Travel": [
        ("Metro Rail Transit", "Monthly transit pass top-up", (300, 1500)),
        ("IndiGo Airlines", "Domestic flight booking", (3800, 11800)),
        ("Shell Mobility Fuel", "Fuel refill", (1100, 3600)),
        ("City Cab Services", "Airport transfer ride", (420, 1450)),
    ],
    "Healthcare": [
        ("Apollo Pharmacy", "Prescription medicines", (280, 2100)),
        ("Aster Diagnostics", "Annual preventive health checkup", (1500, 4800)),
        ("ClearView Optical", "Prescription lens replacement", (1800, 5200)),
    ],
    "Education": [
        ("Coursera Learning", "Professional certification course", (2400, 4900)),
        ("Technical Press", "Engineering handbook", (650, 2200)),
        ("Quant Academy", "Financial modeling workshop", (1900, 5500)),
    ],
    "Utilities": [
        ("BESCOM Power Grid", "Monthly electricity bill", (950, 3400)),
        ("FiberNet Broadband", "High-speed internet plan", (999, 1799)),
        ("Municipal Water Board", "Water utility settlement", (320, 880)),
        ("Airtel Postpaid", "Mobile telecommunications bill", (599, 1199)),
    ],
    "Entertainment": [
        ("PVR Cinemas", "Weekend movie tickets", (480, 1400)),
        ("StreamVault Media", "Monthly streaming subscription", (299, 799)),
        ("Symphony Hall", "Concert evening pass", (1200, 3600)),
    ],
    "Housing": [
        ("Prestige Residency", "Monthly apartment rent", (18000, 28000)),
        ("HomeCare Maintenance", "Monthly society maintenance", (2400, 4200)),
        ("UrbanClap Repairs", "Plumbing and electrical upkeep", (650, 2400)),
    ],
    "Others": [
        ("National Postal Service", "Courier and document dispatch", (150, 750)),
        ("GreenEarth Foundation", "Charitable contribution", (500, 2500)),
        ("Civic Service Desk", "Document renewal fee", (300, 1200)),
    ],
}

INCOME_CATALOG = [
    ("Salary", "Northstar Systems Pvt Ltd", "Monthly payroll credit", (68000, 88000)),
    ("Investment", "Nifty Index Dividend", "Quarterly dividend payout", (2400, 6800)),
    ("Investment", "Treasury Yield Credit", "Fixed-income interest credit", (1500, 4200)),
]

ANOMALY_SCENARIOS = [
    {
        "category": "Shopping",
        "merchant": "Luxury Watch Emporium",
        "description": "Unusual high-value overseas timepiece purchase",
        "amount": 64500.0,
        "hour": 2,
        "label": 1,
        "reason": "Amount significantly above historical Shopping baseline",
    },
    {
        "category": "Travel",
        "merchant": "Global Air Charter",
        "description": "Late-night international charter booking",
        "amount": 52400.0,
        "hour": 3,
        "label": 1,
        "reason": "Unusual late-night high-value travel charge",
    },
    {
        "category": "Shopping",
        "merchant": "Croma Digital Store",
        "description": "Duplicate electronics checkout charge",
        "amount": 18900.0,
        "hour": 14,
        "label": 1,
        "duplicate": True,
        "reason": "Near-duplicate transaction amount and merchant within short window",
    },
    {
        "category": "Entertainment",
        "merchant": "Vegas Digital Credits",
        "description": "Rapid sequential high-frequency gaming wallet top-up",
        "amount": 14500.0,
        "hour": 1,
        "label": 1,
        "burst": True,
        "reason": "Abnormal transaction frequency burst and off-hour activity",
    },
]


CURRENCY_PROFILES = [
    ("INR", 1.0),
    ("INR", 1.0),
    ("INR", 1.0),
    ("USD", 0.012),
    ("EUR", 0.011),
    ("GBP", 0.0095),
    ("SGD", 0.016),
]


def _scale_amount(inr_amount: float, factor: float) -> float:
    return round(max(1.0, inr_amount * factor), 2)


def generate_synthetic_dataset(seed: int = 42, months: int = 8) -> list[dict]:
    rng = random.Random(seed)
    base_end = datetime(2026, 12, 20, 12, 0, 0, tzinfo=timezone.utc)
    records: list[dict] = []
    idx = 1

    for m in range(months, 0, -1):
        month_start = base_end - timedelta(days=30 * m)

        # Monthly salary + occasional investment income
        salary_cat, salary_merch, salary_desc, salary_range = INCOME_CATALOG[0]
        records.append({
            "id": f"syn_{idx:04d}",
            "tx_type": "INCOME",
            "amount": round(rng.uniform(*salary_range), 2),
            "currency": "INR",
            "category": salary_cat,
            "merchant": salary_merch,
            "description": salary_desc,
            "occurred_at": (month_start + timedelta(days=1, hours=9)).isoformat(),
            "is_anomalous": 0,
        })
        idx += 1

        if m % 2 == 0:
            inv_cat, inv_merch, inv_desc, inv_range = INCOME_CATALOG[1]
            records.append({
                "id": f"syn_{idx:04d}",
                "tx_type": "INCOME",
                "amount": round(rng.uniform(*inv_range), 2),
                "currency": "INR",
                "category": inv_cat,
                "merchant": inv_merch,
                "description": inv_desc,
                "occurred_at": (month_start + timedelta(days=14, hours=11)).isoformat(),
                "is_anomalous": 0,
            })
            idx += 1

        # Fixed housing & utilities each month
        for merch, desc, amt_range in CATEGORY_CATALOG["Housing"][:2]:
            records.append({
                "id": f"syn_{idx:04d}",
                "tx_type": "EXPENSE",
                "amount": round(rng.uniform(*amt_range), 2),
                "currency": "INR",
                "category": "Housing",
                "merchant": merch,
                "description": desc,
                "occurred_at": (month_start + timedelta(days=3, hours=10)).isoformat(),
                "is_anomalous": 0,
            })
            idx += 1

        for merch, desc, amt_range in CATEGORY_CATALOG["Utilities"][:3]:
            records.append({
                "id": f"syn_{idx:04d}",
                "tx_type": "EXPENSE",
                "amount": round(rng.uniform(*amt_range), 2),
                "currency": "INR",
                "category": "Utilities",
                "merchant": merch,
                "description": desc,
                "occurred_at": (month_start + timedelta(days=rng.randint(5, 18), hours=rng.randint(9, 19))).isoformat(),
                "is_anomalous": 0,
            })
            idx += 1

        # Variable normal spending across Food, Shopping, Travel, Healthcare, Education, Entertainment, Others
        variable_cats = ["Food", "Food", "Food", "Food", "Food", "Shopping", "Shopping", "Travel", "Travel", "Healthcare", "Education", "Entertainment", "Others"]
        for _ in range(21):
            cat = rng.choice(variable_cats)
            merch, desc, amt_range = rng.choice(CATEGORY_CATALOG[cat])
            day_offset = rng.randint(1, 28)
            hour = rng.randint(8, 21)
            currency, factor = rng.choice(CURRENCY_PROFILES)
            records.append({
                "id": f"syn_{idx:04d}",
                "tx_type": "EXPENSE",
                "amount": _scale_amount(rng.uniform(*amt_range), factor),
                "currency": currency,
                "category": cat,
                "merchant": merch,
                "description": desc,
                "occurred_at": (month_start + timedelta(days=day_offset, hours=hour, minutes=rng.randint(0, 59))).isoformat(),
                "is_anomalous": 0,
            })
            idx += 1

    # Inject labeled suspicious test cases in the recent 45 days
    for offset_idx, scenario in enumerate(ANOMALY_SCENARIOS):
        ts = base_end - timedelta(days=12 - offset_idx * 2)
        ts = ts.replace(hour=scenario["hour"], minute=15)
        if scenario.get("duplicate"):
            # Original + duplicate within 20 minutes
            records.append({
                "id": f"syn_{idx:04d}",
                "tx_type": "EXPENSE",
                "amount": scenario["amount"],
                "currency": "INR",
                "category": scenario["category"],
                "merchant": scenario["merchant"],
                "description": scenario["description"],
                "occurred_at": ts.isoformat(),
                "is_anomalous": 0,
            })
            idx += 1
            records.append({
                "id": f"syn_{idx:04d}",
                "tx_type": "EXPENSE",
                "amount": scenario["amount"],
                "currency": "INR",
                "category": scenario["category"],
                "merchant": scenario["merchant"],
                "description": scenario["description"] + " (repeat)",
                "occurred_at": (ts + timedelta(minutes=12)).isoformat(),
                "is_anomalous": 1,
            })
            idx += 1
        elif scenario.get("burst"):
            for b in range(4):
                records.append({
                    "id": f"syn_{idx:04d}",
                    "tx_type": "EXPENSE",
                    "amount": scenario["amount"] + b * 200,
                    "currency": "INR",
                    "category": scenario["category"],
                    "merchant": scenario["merchant"],
                    "description": scenario["description"],
                    "occurred_at": (ts + timedelta(minutes=b * 3)).isoformat(),
                    "is_anomalous": 1 if b >= 2 else 0,
                })
                idx += 1
        else:
            records.append({
                "id": f"syn_{idx:04d}",
                "tx_type": "EXPENSE",
                "amount": scenario["amount"],
                "currency": "INR",
                "category": scenario["category"],
                "merchant": scenario["merchant"],
                "description": scenario["description"],
                "occurred_at": ts.isoformat(),
                "is_anomalous": 1,
            })
            idx += 1

    records.sort(key=lambda r: r["occurred_at"])
    return records


def save_outputs(records: list[dict]) -> None:
    root = Path(__file__).resolve().parent.parent
    data_dir = root / "intelligence" / "data"
    data_dir.mkdir(parents=True, exist_ok=True)
    json_path = data_dir / "synthetic_transactions.json"
    json_path.write_text(json.dumps(records, indent=2), encoding="utf-8")

    seed_dir = root / "database" / "seed"
    seed_dir.mkdir(parents=True, exist_ok=True)
    sql_path = seed_dir / "seed_synthetic.sql"
    lines = [
        "-- Synthetic development & evaluation records ONLY. Never used as live customer records.",
        "CREATE TABLE IF NOT EXISTS synthetic_training_records (",
        "  id TEXT PRIMARY KEY,",
        "  tx_type VARCHAR(16) NOT NULL,",
        "  amount NUMERIC(14, 2) NOT NULL,",
        "  currency VARCHAR(12) NOT NULL,",
        "  category VARCHAR(64) NOT NULL,",
        "  merchant VARCHAR(140) NOT NULL,",
        "  description VARCHAR(300) NOT NULL,",
        "  occurred_at TIMESTAMPTZ NOT NULL,",
        "  is_anomalous INTEGER NOT NULL DEFAULT 0",
        ");",
        "TRUNCATE TABLE synthetic_training_records;",
    ]
    for r in records:
        merch = r["merchant"].replace("'", "''")
        desc = r["description"].replace("'", "''")
        lines.append(
            f"INSERT INTO synthetic_training_records (id, tx_type, amount, currency, category, merchant, description, occurred_at, is_anomalous) "
            f"VALUES ('{r['id']}', '{r['tx_type']}', {r['amount']}, '{r['currency']}', '{r['category']}', '{merch}', '{desc}', '{r['occurred_at']}', {r['is_anomalous']});"
        )
    sql_path.write_text("\n".join(lines) + "\n", encoding="utf-8")


if __name__ == "__main__":
    dataset = generate_synthetic_dataset()
    save_outputs(dataset)
    print(f"Generated {len(dataset)} synthetic records.")
