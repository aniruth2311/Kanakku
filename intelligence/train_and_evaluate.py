"""Reproducible training and evaluation pipeline for Kanakku intelligence components."""

from __future__ import annotations

import json
import math
import statistics
from collections import Counter, defaultdict
from pathlib import Path

from anomaly_detector import score_transaction_risk
from categorizer import PRIOR_KEYWORDS, tokenize
from data_generator import generate_synthetic_dataset, save_outputs


def train_and_evaluate() -> dict:
    root = Path(__file__).resolve().parent
    artifacts_dir = root / "artifacts"
    artifacts_dir.mkdir(parents=True, exist_ok=True)

    dataset = generate_synthetic_dataset(seed=42, months=8)
    save_outputs(dataset)

    # Deterministic 80/20 stratified split (chronological holdout on normal + mixed anomalies)
    normal_records = [r for r in dataset if r["is_anomalous"] == 0]
    anomaly_records = [r for r in dataset if r["is_anomalous"] == 1]

    split_idx = int(len(normal_records) * 0.8)
    train_records = normal_records[:split_idx]
    val_records = normal_records[split_idx:] + anomaly_records

    # 1. Fit Multinomial Naive Bayes token log-probabilities on training set
    cat_counts: Counter[str] = Counter()
    token_counts: dict[str, Counter[str]] = defaultdict(Counter)
    vocab: set[str] = set()

    for rec in train_records:
        cat = rec["category"]
        cat_counts[cat] += 1
        for tok in tokenize(f"{rec['merchant']} {rec['description']}"):
            token_counts[cat][tok] += 1
            vocab.add(tok)

    for cat, kws in PRIOR_KEYWORDS.items():
        vocab.update(kws)

    total_train = max(1, len(train_records))
    vocab_size = max(1, len(vocab))

    category_priors: dict[str, float] = {}
    category_token_log_probs: dict[str, dict[str, float]] = {}

    for cat in PRIOR_KEYWORDS:
        category_priors[cat] = round(math.log((cat_counts[cat] + 1) / (total_train + len(PRIOR_KEYWORDS))), 4)
        total_tok = sum(token_counts[cat].values()) + vocab_size
        cat_probs: dict[str, float] = {}
        for tok in vocab:
            cnt = token_counts[cat][tok]
            if cnt > 0:
                cat_probs[tok] = round(math.log((cnt + 1.0) / total_tok) + 4.5, 4)
        category_token_log_probs[cat] = cat_probs

    # 2. Fit category amount baselines from training expenses
    cat_amounts: dict[str, list[float]] = defaultdict(list)
    for rec in train_records:
        if rec["tx_type"] == "EXPENSE":
            cat_amounts[rec["category"]].append(float(rec["amount"]))

    category_stats: dict[str, dict[str, float]] = {}
    for cat, vals in cat_amounts.items():
        category_stats[cat] = {
            "mean": round(statistics.mean(vals), 2),
            "median": round(statistics.median(vals), 2),
            "std": round(statistics.pstdev(vals) if len(vals) > 1 else vals[0] * 0.25, 2),
        }

    artifacts = {
        "version": 1,
        "train_count": len(train_records),
        "validation_count": len(val_records),
        "category_priors": category_priors,
        "category_token_log_probs": category_token_log_probs,
        "category_stats": category_stats,
    }
    (artifacts_dir / "model_artifacts.json").write_text(json.dumps(artifacts, indent=2), encoding="utf-8")

    # 3. Evaluate categorization accuracy on held-out validation records
    from categorizer import categorize_transaction

    cat_correct = 0
    for rec in val_records:
        pred = categorize_transaction(rec["merchant"], rec["description"], rec["tx_type"])
        if pred["category"] == rec["category"]:
            cat_correct += 1
    cat_accuracy = round(cat_correct / max(1, len(val_records)), 4)

    # 4. Evaluate suspicious activity detection on validation records
    tp = fp = tn = fn = 0
    for idx, rec in enumerate(val_records):
        history = train_records + val_records[:idx]
        res = score_transaction_risk(rec, history)
        pred_flag = 1 if res["flagged"] else 0
        actual = int(rec["is_anomalous"])
        if pred_flag == 1 and actual == 1:
            tp += 1
        elif pred_flag == 1 and actual == 0:
            fp += 1
        elif pred_flag == 0 and actual == 0:
            tn += 1
        else:
            fn += 1

    precision = round(tp / max(1, tp + fp), 4)
    recall = round(tp / max(1, tp + fn), 4)
    f1 = round((2 * precision * recall) / max(1e-9, precision + recall), 4) if (precision + recall) > 0 else 0.0

    metrics = {
        "dataset_total_records": len(dataset),
        "train_records": len(train_records),
        "validation_records": len(val_records),
        "categorization_accuracy": cat_accuracy,
        "anomaly_detection": {
            "true_positives": tp,
            "false_positives": fp,
            "true_negatives": tn,
            "false_negatives": fn,
            "precision": precision,
            "recall": recall,
            "f1_score": f1,
        },
    }
    (artifacts_dir / "evaluation_metrics.json").write_text(json.dumps(metrics, indent=2), encoding="utf-8")
    return metrics


if __name__ == "__main__":
    results = train_and_evaluate()
    print(json.dumps(results, indent=2))
