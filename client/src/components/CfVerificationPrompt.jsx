import React from 'react';
import { ShieldAlert, ExternalLink, ArrowRight, CheckCircle2 } from 'lucide-react';

export default function CfVerificationPrompt({ onGoToSettings, title, message, lang = 'ar' }) {
  const isAr = lang === 'ar';

  return (
    <div className="bg-gradient-to-br from-amber-500/10 via-slate-900/80 to-slate-950 border-2 border-amber-500/40 rounded-3xl p-8 max-w-xl mx-auto shadow-[0_0_35px_rgba(245,158,11,0.2)] text-center space-y-5 animate-fadeIn">
      <div className="w-16 h-16 rounded-2xl bg-amber-500/20 border-2 border-amber-500/60 flex items-center justify-center mx-auto text-amber-400 shadow-[0_0_20px_rgba(245,158,11,0.3)]">
        <ShieldAlert className="w-8 h-8" />
      </div>

      <div className="space-y-2">
        <h3 className="text-xl font-black text-white">
          {title || (isAr ? 'مطلوب توثيق حساب Codeforces أولاً' : 'Codeforces Verification Required')}
        </h3>
        <p className="text-sm text-slate-300 leading-relaxed">
          {message || (isAr 
            ? 'لخوض هذا النوع من المبارزات، يجب أن يكون لديك حساب Codeforces مربوط وموثق بنجاح على منصة عديلة، لتتمكن المنصة من مراقبة حلولك وتقييمها لحظياً.'
            : 'To participate in duels, you must link and verify your Codeforces account on 3adela so we can track and verify your live submissions.')}
        </p>
      </div>

      <div className="p-4 rounded-2xl bg-slate-800/60 border border-slate-700/60 text-xs text-slate-400 text-start space-y-1.5" dir={isAr ? 'rtl' : 'ltr'}>
        <div className="flex items-center gap-2 font-semibold text-slate-300">
          <CheckCircle2 className="w-4 h-4 text-emerald-400" />
          <span>{isAr ? 'لماذا يشترط التوثيق؟' : 'Why is verification required?'}</span>
        </div>
        <p>• {isAr ? 'التحقق التلقائي واللحظي من صحة إرسالاتك للمسائل (Accepted / WA).' : 'Automatic live verification of your CF submissions.'}</p>
        <p>• {isAr ? 'احتساب نقاط الريت وتصنيف الـ Elo بدقة وعادلة.' : 'Accurate and fair rating calculation.'}</p>
        <p>• {isAr ? 'ضمان التنافس العادل ومنع الحسابات الوهمية.' : 'Ensures fair play and prevents fake accounts.'}</p>
      </div>

      <button
        onClick={onGoToSettings}
        className="w-full py-3.5 px-6 rounded-xl bg-gradient-to-r from-amber-500 to-orange-600 hover:from-amber-400 hover:to-orange-500 text-white font-black text-sm flex items-center justify-center gap-2 shadow-[0_0_25px_rgba(245,158,11,0.4)] transition-all hover:scale-[1.02] active:scale-95"
      >
        <span>{isAr ? 'الانتقال لصفحة توثيق الحساب' : 'Go to Account Verification'}</span>
        {isAr ? <ArrowRight className="w-4 h-4 rotate-180" /> : <ArrowRight className="w-4 h-4" />}
      </button>
    </div>
  );
}

