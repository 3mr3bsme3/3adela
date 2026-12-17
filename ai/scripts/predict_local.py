"""
Local inference & sanity-check script for the trained 3adela AI Fair-Play model.
Usage:
    python ai/scripts/predict_local.py
    python ai/scripts/predict_local.py --file path/to/solution.cpp
"""
import argparse
import sys
from pathlib import Path
import joblib

AI_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(AI_DIR))

import fairplay_features  # noqa: F401, E402 (needed for joblib unpickling)

MODEL_PATH = AI_DIR / "models" / "fairplay_pipeline.joblib"

SAMPLE_TESTS = [
    (
        "Human-style C++ (Competitive Programming)",
        """#include <bits/stdc++.h>
using namespace std;
int main(){
    ios::sync_with_stdio(0); cin.tie(0);
    int n; cin >> n;
    vector<long long> a(n);
    for(int i=0;i<n;i++) cin >> a[i];
    sort(a.begin(), a.end());
    long long ans = 0;
    for(int i=0;i<n;i++) ans += abs(a[i] - a[n/2]);
    cout << ans << "\\n";
    return 0;
}""",
    ),
    (
        "AI-style Python (Clean, Verbose, Structured)",
        """from typing import List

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
    main()""",
    ),
    (
        "Human-style Python (Short CP style)",
        """import sys
input = sys.stdin.readline
t = int(input())
for _ in range(t):
    n, k = map(int, input().split())
    a = list(map(int, input().split()))
    a.sort()
    print(a[-1] - a[0] if k > 1 else sum(a))""",
    ),
    (
        "AI-style C++ (Structured helper functions)",
        """#include <iostream>
#include <vector>
#include <algorithm>

int binarySearchTarget(const std::vector<int>& sortedArray, int targetValue) {
    int leftIndex = 0;
    int rightIndex = static_cast<int>(sortedArray.size()) - 1;
    while (leftIndex <= rightIndex) {
        int middleIndex = leftIndex + (rightIndex - leftIndex) / 2;
        if (sortedArray[middleIndex] == targetValue) {
            return middleIndex;
        } else if (sortedArray[middleIndex] < targetValue) {
            leftIndex = middleIndex + 1;
        } else {
            rightIndex = middleIndex - 1;
        }
    }
    return -1;
}

int main() {
    int arraySize, targetValue;
    std::cin >> arraySize >> targetValue;
    std::vector<int> inputArray(arraySize);
    for (int index = 0; index < arraySize; ++index) {
        std::cin >> inputArray[index];
    }
    std::sort(inputArray.begin(), inputArray.end());
    std::cout << binarySearchTarget(inputArray, targetValue) << std::endl;
    return 0;
}""",
    ),
]


def predict_code(pipeline, code: str) -> dict:
    proba = pipeline.predict_proba([code])[0]
    human_prob = float(proba[0])
    ai_prob = float(proba[1])
    verdict = "AI_GENERATED" if ai_prob >= 0.5 else "HUMAN_WRITTEN"
    trust_score = round(human_prob * 100, 1)
    return {
        "verdict": verdict,
        "ai_probability": round(ai_prob, 4),
        "human_probability": round(human_prob, 4),
        "fairplay_trust_score": trust_score,
    }


def main():
    parser = argparse.ArgumentParser(description="Test 3adela AI Fair-Play Model locally")
    parser.add_argument("--file", type=str, default=None, help="Path to a source code file to inspect")
    args = parser.parse_args()

    if not MODEL_PATH.exists():
        print(f"[ERROR] Trained model not found at {MODEL_PATH}. Run the training notebook first.")
        sys.exit(1)

    pipeline = joblib.load(MODEL_PATH)

    if args.file:
        code_text = Path(args.file).read_text(encoding="utf-8", errors="ignore")
        result = predict_code(pipeline, code_text)
        print(f"File: {args.file}")
        print(result)
        return

    print("=== Running Local Sanity Checks on Sample Code ===\n")
    for title, snippet in SAMPLE_TESTS:
        res = predict_code(pipeline, snippet)
        print(f"[{title}]")
        print(
            f"  Verdict: {res['verdict']} | AI Prob: {res['ai_probability']*100:.1f}% "
            f"| Human Prob: {res['human_probability']*100:.1f}% "
            f"| Fair-Play Trust Score: {res['fairplay_trust_score']}/100\n"
        )


if __name__ == "__main__":
    main()
