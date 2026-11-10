import React, { useState } from 'react';
import { 
  ShieldCheck, 
  AlertCircle, 
  Copy, 
  Check, 
  ExternalLink, 
  RefreshCw,
  Code2,
  CheckCircle2
} from 'lucide-react';
import api from '../services/api';

export default function SettingsPage({ user, onUserUpdated }) {
  const [handle, setHandle] = useState(user?.cf_handle || '');
  const [challenge, setChallenge] = useState(null);
  const [copied, setCopied] = useState(false);
  const [statusMsg, setStatusMsg] = useState(null);
  const [loading, setLoading] = useState(false);

  const isVerified = user?.cf_verified && user?.cf_handle;

  // Guard: not logged in
  if (!user) {
    return (
      <div className="max-w-3xl mx-auto flex flex-col items-center justify-center py-20 text-center space-y-4">
        <div className="w-16 h-16 rounded-2xl bg-purple-900/30 border border-purple-700/40 flex items-center justify-center">
          <ShieldCheck className="w-8 h-8 text-purple-400" />
        </div>
        <div className="text-white font-bold text-lg">تسجيل الدخول مطلوب</div>
        <p className="text-xs text-slate-400 max-w-sm">
          يجب تسجيل الدخول أولاً لربط حساب Codeforces وتوثيقه.
        </p>
      </div>
    );
  }

  const handleRequestVerification = async (e) => {
    e.preventDefault();
    if (!handle.trim()) return;
    setLoading(true);
    setStatusMsg(null);

    try {
      const res = await api.post('/auth/cf/request-verification', { cf_handle: handle.trim() });
      setChallenge(res.data.instructions);
    } catch (err) {
      setStatusMsg({ type: 'error', text: err.response?.data?.message || 'فشل إرسال طلب التوثيق.' });
    } finally {
      setLoading(false);
    }
  };

  const handleConfirmVerification = async () => {
    setLoading(true);
    setStatusMsg(null);

    try {
      const res = await api.post('/auth/cf/confirm-verification');
      setStatusMsg({ type: 'success', text: res.data.message });
      setChallenge(null);
      if (onUserUpdated) onUserUpdated();
    } catch (err) {
      setStatusMsg({
        type: 'error',
        text: err.response?.data?.message || 'لم يتم العثور على حل Compilation Error على المسألة 4A بعد. تأكد من إرسال الحل على Codeforces ثم اضغط فحص ثانية.'
      });
    } finally {
      setLoading(false);
    }
  };

  const copyCode = (text) => {
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      
      {/* Header */}
      <div className="border-b border-purple-900/40 pb-4">
        <div className="flex items-center gap-2">
          <Code2 className="w-6 h-6 text-cyan-400" />
          <h2 className="text-2xl font-bold font-gaming text-white">ربط وتوثيق حساب Codeforces</h2>
        </div>
        <p className="text-xs text-slate-400 mt-1">
          بناءً على معايير المنصة، لا يمكن دخول أي دويل أو مسابقة بدون توثيق هاندل كودفورس الرسمي لحماية الريتنج من التلاعب.
        </p>
      </div>

      {/* Verified Status Banner */}
      {isVerified ? (
        <div className="cyber-card rounded-2xl p-6 border-emerald-500/40 bg-emerald-950/10 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-emerald-500/20 text-emerald-400 flex items-center justify-center">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <div>
                <div className="text-xs text-slate-400">حساب Codeforces موثق ونشط</div>
                <div className="text-lg font-bold font-mono text-emerald-300">
                  {user.cf_handle}
                </div>
              </div>
            </div>
            <div className="text-right">
              <div className="text-xs text-slate-400">الريتنج الرسمي</div>
              <div className="text-sm font-bold font-mono text-cyan-400">{user.cf_rating || 0} ({user.cf_rank_title || 'Specialist'})</div>
            </div>
          </div>
          <div className="text-xs text-slate-300 pt-2 border-t border-emerald-900/30">
            حسابك جاهز تماماً للدخول في ساحة المبارزات 1v1 والبطولات! يمكنك الآن إنشاء غرف جديدة.
          </div>
        </div>
      ) : (
        <div className="cyber-card rounded-2xl p-4 border-amber-500/30 bg-amber-950/10 flex items-center gap-3 text-xs text-amber-300">
          <AlertCircle className="w-5 h-5 shrink-0" />
          <span>تنبيه: حسابك لم يقم بربط Codeforces بعد. اتبع الخطوات أدناه للتوثيق في دقيقتين.</span>
        </div>
      )}

      {statusMsg && (
        <div
          className={`p-4 rounded-xl text-xs flex items-center gap-2 border ${
            statusMsg.type === 'success'
              ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/40'
              : 'bg-red-500/10 text-red-300 border-red-500/40'
          }`}
        >
          {statusMsg.type === 'success' ? <ShieldCheck className="w-4 h-4 shrink-0" /> : <AlertCircle className="w-4 h-4 shrink-0" />}
          <span>{statusMsg.text}</span>
        </div>
      )}

      {/* Step 1: Input Handle */}
      <div className="cyber-card rounded-2xl p-6 space-y-4">
        <h3 className="text-sm font-bold text-white flex items-center gap-2">
          <span className="w-6 h-6 rounded-full bg-purple-600 text-white flex items-center justify-center text-xs">1</span>
          <span>أدخل الهاندل الخاص بك على Codeforces</span>
        </h3>

        <form onSubmit={handleRequestVerification} className="flex gap-3">
          <input
            type="text"
            required
            value={handle}
            onChange={(e) => setHandle(e.target.value)}
            placeholder="مثال: tourist أو Errichto أو الهاندل بتاعك..."
            className="flex-1 bg-[#100E26] border border-purple-900/50 rounded-xl px-4 py-2.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-cyan-400 font-mono"
          />
          <button
            type="submit"
            disabled={loading}
            className="px-5 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-700 text-white font-bold text-xs shadow-md transition-all disabled:opacity-50"
          >
            {loading ? 'جاري الفحص...' : 'طلب كود التوثيق'}
          </button>
        </form>
      </div>

      {/* Step 2: Challenge Instructions */}
      {challenge && (
        <div className="cyber-card rounded-2xl p-6 space-y-4 border-cyan-400/40 shadow-xl shadow-cyan-500/10">
          <h3 className="text-sm font-bold text-cyan-400 flex items-center gap-2">
            <span className="w-6 h-6 rounded-full bg-cyan-500 text-slate-900 font-black flex items-center justify-center text-xs">2</span>
            <span>خطوات التوثيق المطلوبة الآن</span>
          </h3>

          <div className="space-y-3 text-xs text-slate-300 leading-relaxed bg-[#100E26] p-4 rounded-xl border border-purple-900/40">
            <p>1. افتح مسألة كودفورس <strong>4A (Watermelon)</strong>:</p>
            <a
              href="https://codeforces.com/problemset/problem/4/A"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-purple-900/40 text-cyan-300 border border-purple-700/50 hover:bg-purple-900/60 transition-all font-mono"
            >
              <span>https://codeforces.com/problemset/problem/4/A</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>

            <p className="pt-2">2. قدم كوداً يحتوي على النص التالي لإنتاج <strong>Compilation Error</strong>:</p>
            <div className="flex items-center justify-between bg-[#080811] p-2.5 rounded-lg border border-purple-900/60 font-mono text-cyan-400">
              <span>{`3adela verify: ${challenge.verificationCode}`}</span>
              <button
                type="button"
                onClick={() => copyCode(`3adela verify: ${challenge.verificationCode}`)}
                className="px-2 py-1 rounded bg-purple-600/30 text-slate-300 hover:text-white text-[11px] flex items-center gap-1"
              >
                {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                <span>{copied ? 'تم النسخ' : 'نسخ'}</span>
              </button>
            </div>

            <p className="pt-2">3. بعد أن تظهر النتيجة <strong>Compilation error</strong> على كودفورس، اضغط الزر أدناه:</p>
          </div>

          <button
            type="button"
            onClick={handleConfirmVerification}
            disabled={loading}
            className="w-full py-3 rounded-xl bg-gradient-to-r from-cyan-400 via-purple-600 to-pink-500 text-white font-bold text-xs tracking-wider shadow-lg shadow-purple-500/25 hover:opacity-95 transition-all flex items-center justify-center gap-2"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            <span>{loading ? 'جاري التحقق عبر Codeforces API...' : 'تحقق الآن واكتمال الربط'}</span>
          </button>
        </div>
      )}

    </div>
  );
}
