import React, { useState } from 'react';
import { ShieldCheck, ShieldAlert, Cpu, Loader2, CheckCircle2, AlertTriangle } from 'lucide-react';
import api from '../services/api';

/**
 * Reusable Full-Width AI Fair-Play Verification Panel (AWS API Gateway + WAF -> Lambda -> SageMaker).
 * Used across 1v1 Duels, Ranked Duels, Team Duels, and Tournaments.
 */
export default function FairPlayPanel({
  mode = 'duel', // 'duel' | 'ranked' | 'team' | 'tournament'
  matchId = null,
  suspectUserId = null,
  problemIndex = null,
  onDisqualified = null,
  onVerified = null,
  verificationAlert = null,
  title = 'فحص النزاهة بالذكاء الاصطناعي (AI Fair-Play • AWS SageMaker)',
  subtitle = 'الصق كود الحل للتحقق الفوري عبر موديل LightGBM على AWS SageMaker — كشف كود AI يُقصي الغاش ويحتسب الفوز للمنافس فوراً.'
}) {
  const [code, setCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);

  const handleAnalyze = async () => {
    if (code.trim().length < 10) return;
    setLoading(true);
    setError(null);
    setResult(null);

    try {
      let res;
      if (mode === 'duel' && matchId) {
        res = await api.post(`/duels/${matchId}/fairplay-check`, {
          code,
          suspectUserId
        });
      } else if (mode === 'ranked' && matchId) {
        res = await api.post(`/ranked/duel/${matchId}/fairplay-check`, {
          code
        });
      } else if (mode === 'team' && matchId) {
        res = await api.post(`/team-duels/${matchId}/fairplay-check`, {
          code,
          problemIndex
        });
      } else {
        res = await api.post('/duels/fairplay/analyze', { code });
      }
      const analysis = res.data?.analysis || null;
      setResult(analysis);
      if (res.data?.outcome && typeof onDisqualified === 'function') {
        onDisqualified(res.data.outcome);
      } else if (analysis?.verdict === 'HUMAN_WRITTEN' && typeof onVerified === 'function') {
        onVerified(analysis);
      }
    } catch (err) {
      setError(err.response?.data?.message || 'تعذر الاتصال بخدمة AI Fair-Play على AWS SageMaker.');
    } finally {
      setLoading(false);
    }
  };

  const isAi = result?.verdict === 'AI_GENERATED';
  const aiPct = result ? Math.round((result.ai_probability || 0) * 100) : 0;
  const humanPct = result ? Math.round((result.human_probability || 0) * 100) : 0;

  return (
    <div
      dir="rtl"
      className="col-span-full w-full rounded-2xl border border-purple-500/35 bg-gradient-to-br from-[#121124]/95 via-[#0d111d]/95 to-[#090c14]/95 p-5 shadow-xl shadow-purple-950/20 space-y-4"
    >
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/10 pb-3">
        <div className="flex items-start gap-3">
          <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border ${isAi ? 'bg-red-500/15 border-red-500/40 text-red-400' : 'bg-purple-500/15 border-purple-400/40 text-purple-300'}`}>
            {isAi ? <ShieldAlert className="w-5 h-5" /> : <ShieldCheck className="w-5 h-5" />}
          </div>
          <div>
            <h3 className="text-sm sm:text-base font-extrabold text-white leading-snug">{title}</h3>
            <p className="text-xs text-slate-400 mt-0.5 leading-relaxed">{subtitle}</p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {result ? (
            <span
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold border ${
                isAi
                  ? 'bg-red-500/20 text-red-300 border-red-500/50'
                  : 'bg-emerald-500/20 text-emerald-300 border-emerald-500/50'
              }`}
            >
              {isAi ? `🤖 كود AI (${aiPct}%)` : `🧑‍💻 كود بشري سليم (${humanPct}%)`}
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-mono bg-cyan-500/10 text-cyan-300 border border-cyan-500/30">
              <Cpu className="w-3.5 h-3.5" />
              AWS SageMaker Ready
            </span>
          )}
        </div>
      </div>

      {/* Live Verification Alert (triggered when CF Accepted submission is detected) */}
      {verificationAlert && (
        <div className="flex items-center gap-2.5 p-3 rounded-xl bg-amber-500/15 border border-amber-400/40 text-amber-200 text-xs">
          <AlertTriangle className="w-4 h-4 shrink-0 text-amber-400" />
          <span>
            تم رصد حل Accepted لـ <strong>{verificationAlert.userName}</strong> على Codeforces — الصق كود الحل هنا لتأكيد النزاهة عبر AWS SageMaker (وفي حالة كشف AI يتم إلغاء الفوز فوراً لصالح المنافس).
          </span>
        </div>
      )}

      {/* Code Editor Textarea */}
      <textarea
        dir="ltr"
        value={code}
        onChange={(e) => setCode(e.target.value)}
        rows={6}
        placeholder="// الصق هنا كود الحل (C++ / Python / Java) لفحصه عبر AWS API Gateway (WAF) → Lambda → SageMaker..."
        className="w-full min-h-[140px] rounded-xl bg-[#060810] border border-white/10 p-3.5 text-xs sm:text-sm font-mono text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-purple-500 focus:ring-2 focus:ring-purple-500/20 resize-y"
      />

      {/* Result Bars */}
      {result && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-[#080b14] p-3.5 rounded-xl border border-white/10">
          <div>
            <div className="flex justify-between text-xs mb-1">
              <span className="text-red-300 font-semibold">🤖 احتمالية الذكاء الاصطناعي (AI)</span>
              <span className="font-mono font-bold text-red-300">{aiPct}%</span>
            </div>
            <div className="h-2 rounded-full bg-slate-800 overflow-hidden">
              <div className="h-full bg-gradient-to-r from-pink-500 to-red-500 transition-all duration-300" style={{ width: `${aiPct}%` }} />
            </div>
          </div>
          <div>
            <div className="flex justify-between text-xs mb-1">
              <span className="text-emerald-300 font-semibold">🧑‍💻 نسبة النزاهة (Human Trust)</span>
              <span className="font-mono font-bold text-emerald-300">{humanPct}%</span>
            </div>
            <div className="h-2 rounded-full bg-slate-800 overflow-hidden">
              <div className="h-full bg-gradient-to-r from-cyan-400 to-emerald-400 transition-all duration-300" style={{ width: `${humanPct}%` }} />
            </div>
          </div>
          {!isAi && (
            <div className="sm:col-span-2 flex items-center gap-2 text-xs text-emerald-300 pt-1">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>تم التحقق بنجاح — الحل سليم وبشري (Fair-Play Trust Score: {result.fairplay_trust_score}/100).</span>
            </div>
          )}
        </div>
      )}

      {error && (
        <div className="p-2.5 rounded-xl bg-red-500/15 border border-red-500/40 text-xs text-red-300">
          {error}
        </div>
      )}

      {/* Footer Action Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
        <button
          type="button"
          disabled={loading || code.trim().length < 10}
          onClick={handleAnalyze}
          className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 disabled:opacity-50 text-white text-xs sm:text-sm font-bold shadow-lg shadow-purple-600/25 transition-all cursor-pointer"
        >
          {loading ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>جاري الفحص عبر AWS SageMaker...</span>
            </>
          ) : (
            <>
              <ShieldCheck className="w-4 h-4" />
              <span>فحص النزاهة الآن (AI Fair-Play Check)</span>
            </>
          )}
        </button>

        <span dir="ltr" className="text-[11px] text-slate-500 font-mono">
          ECS → API Gateway (WAF) → Lambda → SageMaker
        </span>
      </div>
    </div>
  );
}
