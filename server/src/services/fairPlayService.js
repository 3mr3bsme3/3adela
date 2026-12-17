const axios = require('axios');

function decodeHtmlEntities(str) {
  return str
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/g, "'")
    .replace(/&#x2F;/g, '/');
}

class FairPlayService {
  getEndpointUrl() {
    return (
      process.env.FAIRPLAY_API_URL ||
      process.env.FAIRPLAY_LOCAL_URL ||
      'http://127.0.0.1:8501/api/predict'
    );
  }

  /**
   * Attempt a standard HTTP fetch of a public Codeforces submission source page.
   * Respects remote HTTP status (does not attempt anti-bot/Cloudflare bypass).
   */
  async fetchCodeforcesSubmissionCode(contestId, submissionId) {
    if (!contestId || !submissionId) {
      return { fetched: false, reason: 'missing_ids' };
    }
    const basePath = Number(contestId) >= 100000 ? 'gym' : 'contest';
    const url = `https://codeforces.com/${basePath}/${contestId}/submission/${submissionId}`;

    try {
      const res = await axios.get(url, {
        timeout: 6000,
        headers: {
          'User-Agent': '3adela-FairPlay-Bot/1.0',
          Accept: 'text/html'
        },
        validateStatus: () => true
      });

      if (res.status !== 200 || typeof res.data !== 'string') {
        return { fetched: false, reason: `http_${res.status}`, url };
      }

      const match = res.data.match(/<pre[^>]*id=["']program-source-text["'][^>]*>([\s\S]*?)<\/pre>/i);
      if (!match || !match[1]) {
        return { fetched: false, reason: 'source_not_public', url };
      }

      const code = decodeHtmlEntities(match[1]).trim();
      if (code.length < 10) {
        return { fetched: false, reason: 'code_too_short', url };
      }

      return { fetched: true, code, url };
    } catch (err) {
      return { fetched: false, reason: err.message, url };
    }
  }

  /**
   * Send source code to AWS API Gateway -> Lambda -> SageMaker Endpoint
   * (or local Fair-Play tester fallback during local development).
   */
  async analyzeCode(code) {
    if (!code || typeof code !== 'string' || code.trim().length < 10) {
      throw new Error('Code must be at least 10 characters long.');
    }

    const endpoint = this.getEndpointUrl();
    const res = await axios.post(
      endpoint,
      { code },
      {
        timeout: 15000,
        headers: { 'Content-Type': 'application/json' }
      }
    );

    const data = res.data || {};
    const aiProb = Number(data.ai_probability ?? 0);
    const humanProb = Number(data.human_probability ?? (1 - aiProb));
    const verdict = data.verdict || (aiProb >= 0.5 ? 'AI_GENERATED' : 'HUMAN_WRITTEN');

    return {
      verdict,
      ai_probability: Number(aiProb.toFixed(4)),
      human_probability: Number(humanProb.toFixed(4)),
      fairplay_trust_score: Number((data.fairplay_trust_score ?? humanProb * 100).toFixed(1)),
      latency_ms: data.latency_ms ?? null,
      endpoint_source: process.env.FAIRPLAY_API_URL ? 'aws_sagemaker' : 'local_model'
    };
  }
}

module.exports = new FairPlayService();
