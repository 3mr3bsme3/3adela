"""
Local Web UI to interactively test the trained 3adela AI Fair-Play model
before deploying to AWS SageMaker.

Run:
    ai\.venv\Scripts\python.exe ai\test_web.py
Then open:
    http://127.0.0.1:8501
"""
import json
import sys
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import joblib

AI_DIR = Path(__file__).resolve().parent
sys.path.insert(0, str(AI_DIR))

import fairplay_features  # noqa: E402
from fairplay_features import FEATURE_NAMES, extract_single_code_features  # noqa: E402

MODEL_PATH = AI_DIR / "models" / "fairplay_pipeline.joblib"
METRICS_PATH = AI_DIR / "models" / "metrics.json"
HOST = "127.0.0.1"
PORT = 8501

print(f"[INFO] Loading trained model from {MODEL_PATH} ...")
t0 = time.time()
PIPELINE = joblib.load(MODEL_PATH)
print(f"[INFO] Model loaded in {time.time() - t0:.2f}s")

METRICS = {}
if METRICS_PATH.exists():
    METRICS = json.loads(METRICS_PATH.read_text(encoding="utf-8"))

HTML_PAGE = r"""<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>3adela AI Fair-Play — Local Model Tester</title>
  <style>
    :root {
      --bg: #0b0b14;
      --card: #121124;
      --card-2: #1a1932;
      --border: rgba(255, 255, 255, 0.1);
      --purple: #8b5cf6;
      --cyan: #00f5ff;
      --pink: #ec4899;
      --green: #10b981;
      --red: #ef4444;
      --amber: #f59e0b;
      --text: #f1f5f9;
      --muted: #94a3b8;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: "Segoe UI", Tahoma, sans-serif;
      background: radial-gradient(circle at top right, #1e153d 0%, var(--bg) 55%);
      color: var(--text);
      min-height: 100vh;
      padding: 24px;
    }
    .container { max-width: 1120px; margin: 0 auto; }
    .header {
      display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center;
      gap: 12px; margin-bottom: 20px; padding-bottom: 16px; border-bottom: 1px solid var(--border);
    }
    .brand h1 { margin: 0; font-size: 1.6rem; letter-spacing: 0.3px; }
    .brand h1 span { color: var(--cyan); }
    .brand p { margin: 4px 0 0; color: var(--muted); font-size: 0.9rem; }
    .pill {
      background: rgba(139, 92, 246, 0.18); border: 1px solid rgba(139, 92, 246, 0.45);
      color: #ddd6fe; padding: 6px 12px; border-radius: 999px; font-size: 0.82rem; font-weight: 600;
    }
    .grid { display: grid; grid-template-columns: 1.4fr 1fr; gap: 20px; }
    @media (max-width: 900px) { .grid { grid-template-columns: 1fr; } }
    .card {
      background: var(--card); border: 1px solid var(--border);
      border-radius: 16px; padding: 18px; box-shadow: 0 12px 35px rgba(0,0,0,0.35);
    }
    .card-title {
      display: flex; justify-content: space-between; align-items: center;
      margin-bottom: 12px; font-weight: 700; font-size: 1rem;
    }
    .samples { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 12px; }
    .sample-btn {
      background: var(--card-2); color: var(--text); border: 1px solid var(--border);
      border-radius: 8px; padding: 6px 10px; font-size: 0.8rem; cursor: pointer; transition: 0.15s;
    }
    .sample-btn:hover { border-color: var(--cyan); color: var(--cyan); }
    textarea {
      width: 100%; height: 390px; background: #07070e; color: #e2e8f0;
      border: 1px solid var(--border); border-radius: 12px; padding: 14px;
      font-family: "Cascadia Code", "Fira Code", Consolas, monospace;
      font-size: 13.5px; line-height: 1.5; resize: vertical; outline: none;
      direction: ltr; text-align: left; tab-size: 4;
    }
    textarea:focus { border-color: var(--purple); box-shadow: 0 0 0 3px rgba(139, 92, 246, 0.2); }
    .actions { display: flex; justify-content: space-between; align-items: center; margin-top: 12px; gap: 10px; }
    .btn-primary {
      background: linear-gradient(135deg, var(--purple), #6d28d9);
      color: #fff; border: none; border-radius: 10px; padding: 11px 22px;
      font-size: 0.95rem; font-weight: 700; cursor: pointer; transition: 0.15s;
    }
    .btn-primary:hover { transform: translateY(-1px); box-shadow: 0 6px 20px rgba(139, 92, 246, 0.45); }
    .btn-primary:disabled { opacity: 0.6; cursor: wait; }
    .hint { color: var(--muted); font-size: 0.8rem; }
    .verdict-box {
      border-radius: 14px; padding: 18px; text-align: center; margin-bottom: 16px;
      background: var(--card-2); border: 1px solid var(--border);
    }
    .verdict-box.human { border-color: rgba(16, 185, 129, 0.6); background: rgba(16, 185, 129, 0.1); }
    .verdict-box.ai { border-color: rgba(239, 68, 68, 0.6); background: rgba(239, 68, 68, 0.1); }
    .verdict-label { font-size: 1.35rem; font-weight: 800; margin-bottom: 6px; }
    .verdict-box.human .verdict-label { color: var(--green); }
    .verdict-box.ai .verdict-label { color: var(--red); }
    .score-sub { color: var(--muted); font-size: 0.88rem; }
    .bar-group { margin-bottom: 14px; }
    .bar-head { display: flex; justify-content: space-between; font-size: 0.86rem; margin-bottom: 5px; }
    .bar-track { height: 10px; background: #07070e; border-radius: 999px; overflow: hidden; }
    .bar-fill { height: 100%; border-radius: 999px; transition: width 0.35s ease; }
    .bar-ai { background: linear-gradient(90deg, var(--pink), var(--red)); }
    .bar-human { background: linear-gradient(90deg, var(--cyan), var(--green)); }
    .stats-grid {
      display: grid; grid-template-columns: repeat(2, 1fr); gap: 8px; margin-top: 14px;
    }
    .stat-item {
      background: var(--card-2); border: 1px solid var(--border);
      border-radius: 10px; padding: 9px 11px;
    }
    .stat-k { font-size: 0.74rem; color: var(--muted); }
    .stat-v { font-size: 0.95rem; font-weight: 700; margin-top: 2px; color: var(--text); }
    .error-msg { color: var(--red); font-size: 0.85rem; margin-top: 8px; display: none; }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <div class="brand">
        <h1>⚔️ 3adela <span>AI Fair-Play</span> Inspector</h1>
        <p>تجربة الموديل المتدرب محلياً (LightGBM • CoDET-M4 • C++ / Python / Java) قبل الرفع على AWS SageMaker</p>
      </div>
      <div class="pill" id="model-badge">Loading model info...</div>
    </div>

    <div class="grid">
      <div class="card">
        <div class="card-title">
          <span>📝 الكود المراد فحصه</span>
          <span class="hint" id="char-count">0 chars</span>
        </div>
        <div class="samples">
          <button class="sample-btn" onclick="loadSample('human_py')">عينة Human (Python)</button>
          <button class="sample-btn" onclick="loadSample('ai_py')">عينة AI (Python)</button>
          <button class="sample-btn" onclick="loadSample('ai_cpp')">عينة AI (C++)</button>
          <button class="sample-btn" onclick="clearCode()">مسح</button>
        </div>
        <textarea id="code-input" placeholder="الصق هنا أي كود C++ أو Python أو Java (مثلاً من Codeforces أو ChatGPT)..."></textarea>
        <div class="actions">
          <button class="btn-primary" id="analyze-btn" onclick="analyzeCode()">🔍 فحص الكود الآن</button>
          <span class="hint">اختصار سريع: Ctrl + Enter</span>
        </div>
        <div class="error-msg" id="error-msg"></div>
      </div>

      <div class="card">
        <div class="card-title">
          <span>📊 نتيجة التحليل</span>
          <span class="hint" id="latency-lbl">—</span>
        </div>

        <div class="verdict-box" id="verdict-box">
          <div class="verdict-label" id="verdict-label">في انتظار الكود...</div>
          <div class="score-sub" id="trust-sub">الصق أي كود واضغط "فحص الكود الآن"</div>
        </div>

        <div class="bar-group">
          <div class="bar-head">
            <span>🤖 احتمالية كود AI</span>
            <strong id="ai-pct">0%</strong>
          </div>
          <div class="bar-track"><div class="bar-fill bar-ai" id="ai-bar" style="width:0%"></div></div>
        </div>

        <div class="bar-group">
          <div class="bar-head">
            <span>🧑‍💻 احتمالية كود بشري (Human)</span>
            <strong id="human-pct">0%</strong>
          </div>
          <div class="bar-track"><div class="bar-fill bar-human" id="human-bar" style="width:0%"></div></div>
        </div>

        <div class="stats-grid" id="stats-grid">
          <div class="stat-item"><div class="stat-k">Fair-Play Trust Score</div><div class="stat-v" id="st-trust">—</div></div>
          <div class="stat-item"><div class="stat-k">عدد الأسطر</div><div class="stat-v" id="st-lines">—</div></div>
          <div class="stat-item"><div class="stat-k">متوسط طول السطر</div><div class="stat-v" id="st-avglen">—</div></div>
          <div class="stat-item"><div class="stat-k">متوسط طول أسماء المتغيرات</div><div class="stat-v" id="st-ident">—</div></div>
          <div class="stat-item"><div class="stat-k">نسبة المتغيرات بحرف واحد</div><div class="stat-v" id="st-single">—</div></div>
          <div class="stat-item"><div class="stat-k">نسبة التعليقات</div><div class="stat-v" id="st-comments">—</div></div>
        </div>
      </div>
    </div>
  </div>

  <script>
    const SAMPLES = {
      human_py: `import sys
input = sys.stdin.readline
t = int(input())
for _ in range(t):
    n, k = map(int, input().split())
    a = list(map(int, input().split()))
    a.sort()
    print(a[-1] - a[0] if k > 1 else sum(a))`,
      ai_py: `from typing import List

def calculate_minimum_operations(numbers: List[int]) -> int:
    sorted_numbers = sorted(numbers)
    median_value = sorted_numbers[len(sorted_numbers) // 2]
    total_operations = sum(abs(number - median_value) for number in sorted_numbers)
    return total_operations

def main() -> None:
    count = int(input().strip())
    elements = list(map(int, input().strip().split()))
    result = calculate_minimum_operations(elements[:count])
    print(result)

if __name__ == "__main__":
    main()`,
      ai_cpp: `#include <iostream>
#include <vector>
#include <algorithm>

int binarySearchTarget(const std::vector<int>& sortedArray, int targetValue) {
    int leftIndex = 0;
    int rightIndex = static_cast<int>(sortedArray.size()) - 1;
    while (leftIndex <= rightIndex) {
        int middleIndex = leftIndex + (rightIndex - leftIndex) / 2;
        if (sortedArray[middleIndex] == targetValue) return middleIndex;
        else if (sortedArray[middleIndex] < targetValue) leftIndex = middleIndex + 1;
        else rightIndex = middleIndex - 1;
    }
    return -1;
}

int main() {
    int n, target;
    std::cin >> n >> target;
    std::vector<int> arr(n);
    for (int i = 0; i < n; ++i) std::cin >> arr[i];
    std::sort(arr.begin(), arr.end());
    std::cout << binarySearchTarget(arr, target) << std::endl;
    return 0;
}`
    };

    const codeInput = document.getElementById("code-input");
    const charCount = document.getElementById("char-count");

    codeInput.addEventListener("input", () => {
      charCount.textContent = `${codeInput.value.length} chars`;
    });

    codeInput.addEventListener("keydown", (e) => {
      if (e.ctrlKey && e.key === "Enter") {
        e.preventDefault();
        analyzeCode();
      } else if (e.key === "Tab") {
        e.preventDefault();
        const start = codeInput.selectionStart;
        const end = codeInput.selectionEnd;
        codeInput.value = codeInput.value.substring(0, start) + "    " + codeInput.value.substring(end);
        codeInput.selectionStart = codeInput.selectionEnd = start + 4;
      }
    });

    function loadSample(key) {
      codeInput.value = SAMPLES[key];
      charCount.textContent = `${codeInput.value.length} chars`;
    }

    function clearCode() {
      codeInput.value = "";
      charCount.textContent = "0 chars";
    }

    fetch("/api/info")
      .then(r => r.json())
      .then(info => {
        const acc = info.test_accuracy ? `${(info.test_accuracy * 100).toFixed(2)}% Test Acc` : "";
        document.getElementById("model-badge").textContent = `${info.best_model || "LightGBM"} • ${acc} • ${info.model_size_mb || "?"} MB`;
      })
      .catch(() => {});

    async function analyzeCode() {
      const code = codeInput.value;
      const errBox = document.getElementById("error-msg");
      errBox.style.display = "none";

      if (!code.trim() || code.trim().length < 10) {
        errBox.textContent = "اكتب أو الصق كود لا يقل عن 10 أحرف للفحص.";
        errBox.style.display = "block";
        return;
      }

      const btn = document.getElementById("analyze-btn");
      btn.disabled = true;
      btn.textContent = "⏳ جاري الفحص...";

      try {
        const res = await fetch("/api/predict", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ code })
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Prediction failed");

        const aiPct = (data.ai_probability * 100).toFixed(1);
        const huPct = (data.human_probability * 100).toFixed(1);

        const box = document.getElementById("verdict-box");
        box.className = "verdict-box " + (data.verdict === "AI_GENERATED" ? "ai" : "human");
        document.getElementById("verdict-label").textContent =
          data.verdict === "AI_GENERATED" ? "🤖 يُرجّح أنه مولّد بالـ AI" : "🧑‍💻 كود بشري (Human Written)";
        document.getElementById("trust-sub").textContent =
          `Fair-Play Trust Score: ${data.fairplay_trust_score} / 100`;

        document.getElementById("ai-pct").textContent = `${aiPct}%`;
        document.getElementById("human-pct").textContent = `${huPct}%`;
        document.getElementById("ai-bar").style.width = `${aiPct}%`;
        document.getElementById("human-bar").style.width = `${huPct}%`;
        document.getElementById("latency-lbl").textContent = `⚡ ${data.latency_ms} ms`;

        const f = data.features || {};
        document.getElementById("st-trust").textContent = `${data.fairplay_trust_score} / 100`;
        document.getElementById("st-lines").textContent = Math.round(f.line_count || 0);
        document.getElementById("st-avglen").textContent = (f.avg_line_len || 0).toFixed(1);
        document.getElementById("st-ident").textContent = (f.avg_ident_len || 0).toFixed(1);
        document.getElementById("st-single").textContent = `${((f.single_char_ident_ratio || 0) * 100).toFixed(1)}%`;
        document.getElementById("st-comments").textContent = `${((f.comment_line_ratio || 0) * 100).toFixed(1)}%`;
      } catch (err) {
        errBox.textContent = err.message;
        errBox.style.display = "block";
      } finally {
        btn.disabled = false;
        btn.textContent = "🔍 فحص الكود الآن";
      }
    }
  </script>
</body>
</html>
"""


class Handler(BaseHTTPRequestHandler):
    def log_message(self, format, *args):
        print(f"[WebTester] {self.address_string()} - {format % args}")

    def _send_json(self, status: int, payload: dict):
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path in ("/", "/index.html"):
            body = HTML_PAGE.encode("utf-8")
            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
        elif self.path == "/api/info":
            best = METRICS.get("best_model", "LightGBM")
            test_acc = METRICS.get("models_comparison", {}).get(best, {}).get("test", {}).get("accuracy")
            self._send_json(200, {
                "best_model": best,
                "test_accuracy": test_acc,
                "model_size_mb": METRICS.get("model_size_mb"),
                "dataset": METRICS.get("dataset", "DaniilOr/CoDET-M4"),
            })
        else:
            self._send_json(404, {"error": "Not found"})

    def do_POST(self):
        if self.path != "/api/predict":
            self._send_json(404, {"error": "Not found"})
            return

        try:
            length = int(self.headers.get("Content-Length", 0))
            raw = self.rfile.read(length).decode("utf-8")
            body = json.loads(raw) if raw else {}
            code = body.get("code", "")
            if not isinstance(code, str) or len(code.strip()) < 10:
                self._send_json(400, {"error": "Code must be at least 10 characters long."})
                return

            t_start = time.perf_counter()
            proba = PIPELINE.predict_proba([code])[0]
            latency_ms = round((time.perf_counter() - t_start) * 1000, 1)

            human_prob = float(proba[0])
            ai_prob = float(proba[1])
            verdict = "AI_GENERATED" if ai_prob >= 0.5 else "HUMAN_WRITTEN"

            raw_feats = extract_single_code_features(code)
            feat_map = {name: round(float(val), 4) for name, val in zip(FEATURE_NAMES, raw_feats)}

            self._send_json(200, {
                "verdict": verdict,
                "ai_probability": round(ai_prob, 4),
                "human_probability": round(human_prob, 4),
                "fairplay_trust_score": round(human_prob * 100, 1),
                "latency_ms": latency_ms,
                "features": feat_map,
            })
        except Exception as e:
            self._send_json(500, {"error": str(e)})


def main():
    server = ThreadingHTTPServer((HOST, PORT), Handler)
    print(f"[READY] 3adela AI Fair-Play Web Tester running at http://{HOST}:{PORT}")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\n[INFO] Shutting down server.")
        server.server_close()


if __name__ == "__main__":
    main()
