"""
AWS SageMaker Inference Server for 3adela AI Fair-Play (LightGBM + CoDET-M4).
Implements SageMaker's required /ping (GET) and /invocations (POST) endpoints on port 8080.
Loads model artifacts mounted by SageMaker from S3 at /opt/ml/model/.
"""
import json
import os
import sys
import time
from pathlib import Path
from flask import Flask, jsonify, request
import joblib

MODEL_DIR = Path(os.environ.get("SM_MODEL_DIR", "/opt/ml/model"))
sys.path.insert(0, str(MODEL_DIR))
sys.path.insert(0, "/app")

import fairplay_features  # noqa: E402, F401

MODEL_FILE = MODEL_DIR / "fairplay_pipeline.joblib"
app = Flask(__name__)
PIPELINE = None


def get_pipeline():
    global PIPELINE
    if PIPELINE is None:
        PIPELINE = joblib.load(MODEL_FILE)
    return PIPELINE


@app.route("/ping", methods=["GET"])
def ping():
    try:
        ok = MODEL_FILE.exists() and get_pipeline() is not None
        return jsonify({"status": "ok" if ok else "missing_model"}), (200 if ok else 500)
    except Exception as exc:
        return jsonify({"status": "error", "detail": str(exc)}), 500


@app.route("/invocations", methods=["POST"])
def invocations():
    try:
        payload = request.get_json(force=True, silent=True) or {}
        code = payload.get("code", "")
        if not isinstance(code, str) or len(code.strip()) < 10:
            return jsonify({"error": "Code must be at least 10 characters long."}), 400

        t0 = time.perf_counter()
        pipe = get_pipeline()
        proba = pipe.predict_proba([code])[0]
        latency_ms = round((time.perf_counter() - t0) * 1000, 1)

        human_prob = float(proba[0])
        ai_prob = float(proba[1])
        verdict = "AI_GENERATED" if ai_prob >= 0.5 else "HUMAN_WRITTEN"

        return jsonify({
            "verdict": verdict,
            "ai_probability": round(ai_prob, 4),
            "human_probability": round(human_prob, 4),
            "fairplay_trust_score": round(human_prob * 100, 1),
            "latency_ms": latency_ms,
        }), 200
    except Exception as exc:
        return jsonify({"error": str(exc)}), 500


if __name__ == "__main__":
    app.run(host="0.0.0.0", port=8080)
