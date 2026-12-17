"""
Generates ai/notebooks/train_codet_m4.ipynb with full EDA, cleaning,
anti-overfitting / leak-free splits, feature engineering (TF-IDF + Stylometric),
fast high-accuracy model comparison (LogisticRegression, SGD-LogLoss, LightGBM, XGBoost),
evaluation (including Codeforces & C++/Python breakdown), and pipeline export.
"""
from pathlib import Path
import nbformat as nbf

AI_DIR = Path(__file__).resolve().parent.parent
NB_PATH = AI_DIR / "notebooks" / "train_codet_m4.ipynb"
NB_PATH.parent.mkdir(parents=True, exist_ok=True)

nb = nbf.v4.new_notebook()
nb.metadata["kernelspec"] = {
    "display_name": "Python 3",
    "language": "python",
    "name": "python3",
}
nb.metadata["language_info"] = {"name": "python", "version": "3.12"}

cells = []


def md(text: str):
    cells.append(nbf.v4.new_markdown_cell(text.strip()))


def code(text: str):
    cells.append(nbf.v4.new_code_cell(text.strip()))


md(r"""
# 3adela AI Fair-Play — Human vs. AI Code Detector (`CoDET-M4`)

This notebook implements the complete local Machine Learning pipeline for **3adela Platform**:
1. **Load full `DaniilOr/CoDET-M4` dataset** (~500,552 rows across Python, Java, and C++ including Codeforces, LeetCode, and GitHub).
2. **EDA & Cleaning:** Inspect class balance, language/source distributions, remove nulls, very short snippets, and cross-split duplicates.
3. **Leak-Free & Anti-Overfitting Setup:**
   - Use the official `train` / `val` / `test` splits from CoDET-M4 and strictly remove any duplicate code in `val`/`test` that appears in `train`.
   - Fit `TfidfVectorizer`, `SelectKBest`, and `StandardScaler` on **Train only**.
   - Use **Early Stopping** on `val` and L1/L2 **Regularization** for LightGBM & XGBoost.
   - Monitor **Train vs. Val vs. Test** metrics to verify zero overfitting.
4. **Feature Engineering:**
   - Full high-dimensional **Code-Aware TF-IDF (50,000 n-grams)** + **23 Stylometric Features** for Linear models (`LogisticRegression`, `SGDClassifier`).
   - **Top 1,500 Chi-Squared TF-IDF features** + **23 Stylometric Features** for Tree models (`LightGBM`, `XGBoost`) so tree training on 400k+ rows is fast and regularized.
5. **Domain Evaluation:** Dedicated breakdown for **Codeforces (`cf`)**, **C++**, **Python**, and **Java**.
6. **Export:** Save the winning end-to-end pipeline (`ai/models/fairplay_pipeline.joblib`) and metrics (`ai/models/metrics.json`).
""")

code(r"""
import gc
import json
import sys
import time
import warnings
from pathlib import Path

import joblib
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
import seaborn as sns
from scipy.sparse import hstack
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.feature_selection import SelectKBest, chi2
from sklearn.linear_model import LogisticRegression, SGDClassifier
from sklearn.metrics import (
    accuracy_score,
    classification_report,
    confusion_matrix,
    f1_score,
    precision_score,
    recall_score,
    roc_auc_score,
    roc_curve,
)
from sklearn.pipeline import FeatureUnion, Pipeline
from sklearn.preprocessing import StandardScaler
import lightgbm as lgb
import xgboost as xgb

warnings.filterwarnings("ignore")
sns.set_theme(style="darkgrid")

# Resolve paths cleanly whether run from ai/notebooks or project root
AI_DIR = Path.cwd().resolve()
if AI_DIR.name == "notebooks":
    AI_DIR = AI_DIR.parent
elif (AI_DIR / "ai").exists():
    AI_DIR = AI_DIR / "ai"

sys.path.insert(0, str(AI_DIR))
from fairplay_features import CodeStylometricExtractor, FEATURE_NAMES

RAW_DATA_PATH = AI_DIR / "data" / "raw" / "codet_m4.parquet"
PROCESSED_DIR = AI_DIR / "data" / "processed"
MODELS_DIR = AI_DIR / "models"
PROCESSED_DIR.mkdir(parents=True, exist_ok=True)
MODELS_DIR.mkdir(parents=True, exist_ok=True)

print(f"AI_DIR        : {AI_DIR}")
print(f"RAW_DATA_PATH : {RAW_DATA_PATH} (exists={RAW_DATA_PATH.exists()})")
""")

md("## 1. Load Full Dataset & Exploratory Data Analysis (EDA)")

code(r"""
cols = ["code", "language", "source", "split", "target"]
df = pd.read_parquet(RAW_DATA_PATH, columns=cols)
print(f"Loaded shape: {df.shape}")
df.head(3)
""")

code(r"""
print("=== Missing Values ===")
print(df.isna().sum())

print("\n=== Target Distribution ===")
print(df["target"].value_counts(dropna=False))

print("\n=== Language Distribution ===")
print(df["language"].value_counts(dropna=False))

print("\n=== Source Distribution ===")
print(df["source"].value_counts(dropna=False))

print("\n=== Official Split x Target ===")
print(pd.crosstab(df["split"], df["target"]))
""")

code(r"""
fig, axes = plt.subplots(1, 3, figsize=(16, 4))

df["target"].value_counts().plot(kind="bar", ax=axes[0], color=["#8B5CF6", "#06B6D4"])
axes[0].set_title("Class Balance (AI vs Human)")
axes[0].tick_params(axis="x", rotation=0)

pd.crosstab(df["language"], df["target"]).plot(kind="bar", ax=axes[1], color=["#8B5CF6", "#06B6D4"])
axes[1].set_title("Language x Target")
axes[1].tick_params(axis="x", rotation=0)

pd.crosstab(df["source"], df["target"]).plot(kind="bar", ax=axes[2], color=["#8B5CF6", "#06B6D4"])
axes[2].set_title("Source (cf/gh/lc) x Target")
axes[2].tick_params(axis="x", rotation=0)

plt.tight_layout()
plt.savefig(MODELS_DIR / "eda_distributions.png", dpi=120)
plt.show()
""")

md("## 2. Data Cleaning, Deduplication & Leak-Free Split")

code(r"""
initial_rows = len(df)

# 1. Drop nulls and normalize target
df = df.dropna(subset=["code", "target", "split"]).copy()
df["code"] = df["code"].astype(str)
df["label"] = (df["target"].str.lower() == "ai").astype(np.int8)

# 2. Remove very short/non-informative snippets (< 20 chars)
code_lens = df["code"].str.strip().str.len()
df = df[code_lens >= 20].copy()
after_len_rows = len(df)

# 3. Remove exact duplicates (prioritize train -> val -> test to prevent any cross-split leakage)
split_order = {"train": 0, "val": 1, "test": 2}
df["_split_rank"] = df["split"].map(split_order).fillna(3)
df = df.sort_values("_split_rank").drop_duplicates(subset=["code"], keep="first").drop(columns=["_split_rank"])
after_dedup_rows = len(df)

train_df = df[df["split"] == "train"].reset_index(drop=True)
val_df = df[df["split"] == "val"].reset_index(drop=True)
test_df = df[df["split"] == "test"].reset_index(drop=True)

# Verify ZERO cross-split code overlap
train_hashes = set(pd.util.hash_pandas_object(train_df["code"], index=False))
val_overlap = int(pd.util.hash_pandas_object(val_df["code"], index=False).isin(train_hashes).sum())
test_overlap = int(pd.util.hash_pandas_object(test_df["code"], index=False).isin(train_hashes).sum())

print(f"Initial rows         : {initial_rows:,}")
print(f"After len >= 20      : {after_len_rows:,}")
print(f"After deduplication  : {after_dedup_rows:,} (removed {after_len_rows - after_dedup_rows:,} duplicates)")
print(f"Train rows           : {len(train_df):,} (AI rate: {train_df['label'].mean():.4f})")
print(f"Val rows             : {len(val_df):,} (AI rate: {val_df['label'].mean():.4f})")
print(f"Test rows            : {len(test_df):,} (AI rate: {test_df['label'].mean():.4f})")
print(f"Train-Val overlap    : {val_overlap}")
print(f"Train-Test overlap   : {test_overlap}")

del df, train_hashes
gc.collect()
""")

md(r"""
## 3. Feature Engineering (Fit on Train ONLY — Zero Data Leakage)

- **Full Feature Matrix (for Linear Models):** 50,000 code-aware TF-IDF features + 23 scaled Stylometric features.
- **Compact Feature Matrix (for LightGBM & XGBoost):** Top 1,500 Chi-Squared TF-IDF features (selected on Train only) + 23 scaled Stylometric features — prevents tree overfitting on rare tokens and keeps training fast.
""")

code(r"""
t0 = time.time()

tfidf = TfidfVectorizer(
    token_pattern=r"[A-Za-z_][A-Za-z0-9_]*|[0-9]+|[^\s\w]",
    ngram_range=(1, 2),
    max_features=50000,
    min_df=5,
    sublinear_tf=True,
    lowercase=False,
    dtype=np.float32,
)

stylo_pipe = Pipeline([
    ("extract", CodeStylometricExtractor()),
    ("scale", StandardScaler()),
])

print("1) Fitting TF-IDF on Train set only...")
X_tr_tfidf = tfidf.fit_transform(train_df["code"])
X_va_tfidf = tfidf.transform(val_df["code"])
X_te_tfidf = tfidf.transform(test_df["code"])

print("2) Extracting & scaling 23 stylometric features (fit on Train only)...")
X_tr_stylo = stylo_pipe.fit_transform(train_df["code"])
X_va_stylo = stylo_pipe.transform(val_df["code"])
X_te_stylo = stylo_pipe.transform(test_df["code"])

y_train = train_df["label"].values
y_val = val_df["label"].values
y_test = test_df["label"].values

# Full matrix for Linear models
X_train_full = hstack([X_tr_tfidf, X_tr_stylo], format="csr", dtype=np.float32)
X_val_full = hstack([X_va_tfidf, X_va_stylo], format="csr", dtype=np.float32)
X_test_full = hstack([X_te_tfidf, X_te_stylo], format="csr", dtype=np.float32)

# Compact top-1500 Chi2 TF-IDF + Stylometric matrix for Tree models (GBDT)
print("3) Selecting top 1,500 Chi2 TF-IDF features on Train only for GBDT...")
selector = SelectKBest(chi2, k=1500)
X_tr_tfidf_k = selector.fit_transform(X_tr_tfidf, y_train)
X_va_tfidf_k = selector.transform(X_va_tfidf)
X_te_tfidf_k = selector.transform(X_te_tfidf)

X_train_gbdt = hstack([X_tr_tfidf_k, X_tr_stylo], format="csr", dtype=np.float32)
X_val_gbdt = hstack([X_va_tfidf_k, X_va_stylo], format="csr", dtype=np.float32)
X_test_gbdt = hstack([X_te_tfidf_k, X_te_stylo], format="csr", dtype=np.float32)

# Free intermediate matrices
del X_tr_tfidf, X_va_tfidf, X_te_tfidf, X_tr_tfidf_k, X_va_tfidf_k, X_te_tfidf_k, X_tr_stylo, X_va_stylo, X_te_stylo
gc.collect()

print(f"Feature engineering completed in {time.time() - t0:.1f}s")
print(f"Full matrix (Linear) : {X_train_full.shape}")
print(f"Compact matrix (GBDT): {X_train_gbdt.shape}")
""")

md("## 4. Model Training & Comparison (With Regularization & Early Stopping)")

code(r"""
def evaluate_model(name, model, X_tr, y_tr, X_v, y_v, X_te, y_te):
    results = {}
    for split_name, X_s, y_s in [("train", X_tr, y_tr), ("val", X_v, y_v), ("test", X_te, y_te)]:
        proba = model.predict_proba(X_s)[:, 1]
        pred = (proba >= 0.5).astype(int)
        results[split_name] = {
            "accuracy": round(float(accuracy_score(y_s, pred)), 4),
            "precision": round(float(precision_score(y_s, pred)), 4),
            "recall": round(float(recall_score(y_s, pred)), 4),
            "f1": round(float(f1_score(y_s, pred)), 4),
            "roc_auc": round(float(roc_auc_score(y_s, proba)), 4),
        }
    gap = round(results["train"]["f1"] - results["val"]["f1"], 4)
    results["overfit_gap_f1"] = gap
    print(f"\n=== {name} ===")
    for s in ["train", "val", "test"]:
        r = results[s]
        print(f"  {s.upper():5s} -> Acc: {r['accuracy']:.4f} | F1: {r['f1']:.4f} | AUC: {r['roc_auc']:.4f} | P: {r['precision']:.4f} | R: {r['recall']:.4f}")
    print(f"  Overfit Gap (Train F1 - Val F1): {gap:+.4f}")
    return results

all_results = {}
trained_models = {}
model_feature_type = {}
""")

code(r"""
# Model 1: Logistic Regression (L2-regularized on Full 50k TF-IDF + Stylometric)
t0 = time.time()
lr_model = LogisticRegression(
    C=1.5,
    max_iter=400,
    solver="lbfgs",
    random_state=42,
)
lr_model.fit(X_train_full, y_train)
print(f"LogisticRegression trained in {time.time() - t0:.1f}s")

all_results["LogisticRegression"] = evaluate_model(
    "LogisticRegression", lr_model, X_train_full, y_train, X_val_full, y_val, X_test_full, y_test
)
trained_models["LogisticRegression"] = lr_model
model_feature_type["LogisticRegression"] = "full"
""")

code(r"""
# Model 2: SGDClassifier (Log-Loss with L2 Regularization on Full 50k TF-IDF + Stylometric)
t0 = time.time()
sgd_model = SGDClassifier(
    loss="log_loss",
    penalty="l2",
    alpha=1e-5,
    max_iter=100,
    early_stopping=True,
    validation_fraction=0.1,
    n_iter_no_change=5,
    random_state=42,
    n_jobs=-1,
)
sgd_model.fit(X_train_full, y_train)
print(f"SGDClassifier trained in {time.time() - t0:.1f}s")

all_results["SGD_LogLoss"] = evaluate_model(
    "SGD_LogLoss", sgd_model, X_train_full, y_train, X_val_full, y_val, X_test_full, y_test
)
trained_models["SGD_LogLoss"] = sgd_model
model_feature_type["SGD_LogLoss"] = "full"
""")

code(r"""
# Model 3: LightGBM (on Compact Top-1500 TF-IDF + Stylometric, Regularized + Early Stopping)
t0 = time.time()
lgb_model = lgb.LGBMClassifier(
    n_estimators=700,
    learning_rate=0.07,
    num_leaves=63,
    max_depth=10,
    min_child_samples=50,
    subsample=0.8,
    subsample_freq=1,
    colsample_bytree=0.7,
    reg_alpha=1.0,
    reg_lambda=2.0,
    random_state=42,
    n_jobs=-1,
    verbose=-1,
)
lgb_model.fit(
    X_train_gbdt,
    y_train,
    eval_set=[(X_val_gbdt, y_val)],
    eval_metric="binary_logloss",
    callbacks=[lgb.early_stopping(stopping_rounds=40, verbose=False)],
)
print(f"LightGBM trained in {time.time() - t0:.1f}s (best_iteration={lgb_model.best_iteration_})")

all_results["LightGBM"] = evaluate_model(
    "LightGBM", lgb_model, X_train_gbdt, y_train, X_val_gbdt, y_val, X_test_gbdt, y_test
)
trained_models["LightGBM"] = lgb_model
model_feature_type["LightGBM"] = "gbdt"
""")

code(r"""
# Model 4: XGBoost (hist method on Compact Top-1500 TF-IDF + Stylometric, Regularized + Early Stopping)
t0 = time.time()
xgb_model = xgb.XGBClassifier(
    n_estimators=700,
    learning_rate=0.07,
    max_depth=8,
    min_child_weight=10,
    subsample=0.8,
    colsample_bytree=0.7,
    reg_alpha=1.0,
    reg_lambda=2.0,
    tree_method="hist",
    eval_metric="logloss",
    early_stopping_rounds=40,
    random_state=42,
    n_jobs=-1,
)
xgb_model.fit(
    X_train_gbdt,
    y_train,
    eval_set=[(X_val_gbdt, y_val)],
    verbose=False,
)
print(f"XGBoost trained in {time.time() - t0:.1f}s (best_iteration={xgb_model.best_iteration})")

all_results["XGBoost"] = evaluate_model(
    "XGBoost", xgb_model, X_train_gbdt, y_train, X_val_gbdt, y_val, X_test_gbdt, y_test
)
trained_models["XGBoost"] = xgb_model
model_feature_type["XGBoost"] = "gbdt"
""")

md("## 5. Select Best Model & Deep Evaluation (Confusion Matrix, ROC, Codeforces & Languages)")

code(r"""
best_name = max(all_results.keys(), key=lambda m: (all_results[m]["val"]["roc_auc"], all_results[m]["val"]["f1"]))
best_model = trained_models[best_name]
best_feat_type = model_feature_type[best_name]
print(f">>> Best Model Selected: {best_name} (features={best_feat_type})")
print(json.dumps(all_results[best_name], indent=2))

X_test_best = X_test_full if best_feat_type == "full" else X_test_gbdt
y_test_proba = best_model.predict_proba(X_test_best)[:, 1]
y_test_pred = (y_test_proba >= 0.5).astype(int)

print("\n=== Classification Report (Test Set) ===")
print(classification_report(y_test, y_test_pred, target_names=["Human", "AI"]))
""")

code(r"""
fig, axes = plt.subplots(1, 2, figsize=(13, 5))

cm = confusion_matrix(y_test, y_test_pred)
sns.heatmap(cm, annot=True, fmt=",d", cmap="Purples", xticklabels=["Human", "AI"], yticklabels=["Human", "AI"], ax=axes[0])
axes[0].set_title(f"{best_name} — Confusion Matrix (Test)")
axes[0].set_xlabel("Predicted")
axes[0].set_ylabel("Actual")

for name, mdl in trained_models.items():
    X_t = X_test_full if model_feature_type[name] == "full" else X_test_gbdt
    p = mdl.predict_proba(X_t)[:, 1]
    fpr, tpr, _ = roc_curve(y_test, p)
    auc_val = roc_auc_score(y_test, p)
    axes[1].plot(fpr, tpr, label=f"{name} (AUC={auc_val:.4f})")

axes[1].plot([0, 1], [0, 1], "k--", alpha=0.5)
axes[1].set_title("ROC Curves Comparison (Test Set)")
axes[1].set_xlabel("False Positive Rate")
axes[1].set_ylabel("True Positive Rate")
axes[1].legend()

plt.tight_layout()
plt.savefig(MODELS_DIR / "evaluation_plots.png", dpi=120)
plt.show()
""")

code(r"""
test_eval_df = test_df[["language", "source", "label"]].copy()
test_eval_df["pred"] = y_test_pred
test_eval_df["proba"] = y_test_proba

breakdown = {"by_language": {}, "by_source": {}}

print("=== Breakdown by Programming Language (Test Set) ===")
for lang, grp in test_eval_df.groupby("language"):
    acc = accuracy_score(grp["label"], grp["pred"])
    f1 = f1_score(grp["label"], grp["pred"])
    auc = roc_auc_score(grp["label"], grp["proba"])
    breakdown["by_language"][lang] = {"count": int(len(grp)), "accuracy": round(acc, 4), "f1": round(f1, 4), "roc_auc": round(auc, 4)}
    print(f"  {lang:8s} (n={len(grp):6,}) -> Acc: {acc:.4f} | F1: {f1:.4f} | AUC: {auc:.4f}")

print("\n=== Breakdown by Source (cf=Codeforces, lc=LeetCode, gh=GitHub) ===")
for src, grp in test_eval_df.groupby("source"):
    acc = accuracy_score(grp["label"], grp["pred"])
    f1 = f1_score(grp["label"], grp["pred"])
    auc = roc_auc_score(grp["label"], grp["proba"])
    breakdown["by_source"][src] = {"count": int(len(grp)), "accuracy": round(acc, 4), "f1": round(f1, 4), "roc_auc": round(auc, 4)}
    print(f"  {src:8s} (n={len(grp):6,}) -> Acc: {acc:.4f} | F1: {f1:.4f} | AUC: {auc:.4f}")
""")

md("## 6. Export End-to-End Trained Pipeline & Metrics")

code(r"""
# Build deployable FeatureUnion matching the winning model's exact fitted transformers
if best_feat_type == "full":
    deploy_features = FeatureUnion([
        ("tfidf", tfidf),
        ("stylo", stylo_pipe),
    ])
else:
    deploy_features = FeatureUnion([
        ("tfidf_kbest", Pipeline([("tfidf", tfidf), ("kbest", selector)])),
        ("stylo", stylo_pipe),
    ])

final_pipeline = Pipeline([
    ("features", deploy_features),
    ("clf", best_model),
])

MODEL_OUT = MODELS_DIR / "fairplay_pipeline.joblib"
METRICS_OUT = MODELS_DIR / "metrics.json"

joblib.dump(final_pipeline, MODEL_OUT, compress=3)
model_size_mb = MODEL_OUT.stat().st_size / (1024 * 1024)

metrics_payload = {
    "dataset": "DaniilOr/CoDET-M4",
    "best_model": best_name,
    "feature_set": best_feat_type,
    "train_rows": int(len(train_df)),
    "val_rows": int(len(val_df)),
    "test_rows": int(len(test_df)),
    "model_file": str(MODEL_OUT.name),
    "model_size_mb": round(model_size_mb, 2),
    "models_comparison": all_results,
    "test_breakdown": breakdown,
    "confusion_matrix_test": cm.tolist(),
}

METRICS_OUT.write_text(json.dumps(metrics_payload, indent=2), encoding="utf-8")

print(f"Saved pipeline to : {MODEL_OUT} ({model_size_mb:.2f} MB)")
print(f"Saved metrics to  : {METRICS_OUT}")

# Reload & verify exact match between direct prediction and serialized pipeline
reloaded = joblib.load(MODEL_OUT)
sample_probs = reloaded.predict_proba(test_df["code"].iloc[:5])[:, 1]
max_diff = float(np.max(np.abs(sample_probs - y_test_proba[:5])))
print(f"Reload verification max probability diff: {max_diff:.6f}")
for i in range(5):
    print(f"  Sample {i} | Actual={y_test[i]} | Pred AI Prob={sample_probs[i]:.4f}")
""")

nb.cells = cells
nbf.write(nb, NB_PATH)
print(f"Successfully generated notebook: {NB_PATH} ({len(cells)} cells)")
