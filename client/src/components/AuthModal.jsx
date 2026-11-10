import React, { useState } from 'react';
import { Lock, Mail, User, Globe, ArrowRight, Sparkles, AlertCircle } from 'lucide-react';
import api from '../services/api';

export default function AuthModal({ isOpen, onClose, onAuthSuccess }) {
  const [isLogin, setIsLogin] = useState(true);
  const [formData, setFormData] = useState({
    username: '',
    email: '',
    password: '',
    display_name: '',
    country: 'EG'
  });
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);

  if (!isOpen) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      if (isLogin) {
        // Real Login Call to MySQL backend
        const res = await api.post('/auth/login', {
          identifier: formData.username || formData.email,
          password: formData.password
        });
        localStorage.setItem('token', res.data.token);
        localStorage.setItem('user', JSON.stringify(res.data.user));
        onAuthSuccess(res.data.user);
        onClose();
      } else {
        // Real Register Call to MySQL backend
        const res = await api.post('/auth/register', formData);
        localStorage.setItem('token', res.data.token);
        localStorage.setItem('user', JSON.stringify(res.data.user));
        onAuthSuccess(res.data.user);
        onClose();
      }
    } catch (err) {
      setError(err.response?.data?.message || 'حدث خطأ في الاتصال بالسيرفر');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
      <div className="w-full max-w-md bg-[#0F0E1F] border border-purple-800/60 rounded-2xl p-6 sm:p-8 shadow-2xl relative space-y-6">
        
        {/* Close Button */}
        <button
          onClick={onClose}
          className="absolute top-4 left-4 text-slate-400 hover:text-white text-lg font-bold"
        >
          ✕
        </button>

        {/* Modal Header */}
        <div className="text-center space-y-1">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-cyan-500/10 border border-cyan-400/30 text-cyan-400 text-xs font-semibold">
            <Sparkles className="w-3.5 h-3.5" />
            <span>3adela Platform</span>
          </div>
          <h2 className="text-2xl font-bold font-gaming text-white">
            {isLogin ? 'تسجيل الدخول' : 'إنشاء حساب مبارز جديد'}
          </h2>
          <p className="text-xs text-slate-400">
            {isLogin
              ? 'أدخل بيانات حسابك للمشاركة في الدويلات الحية واحتساب الريتنج'
              : 'انضم لمجتمع 3adela وابدأ مسيرتك التنافسية'}
          </p>
        </div>

        {error && (
          <div className="p-3 bg-red-500/10 border border-red-500/40 rounded-xl text-xs text-red-300 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {!isLogin && (
            <div>
              <label className="block text-xs text-slate-300 mb-1">الاسم المستعار (Display Name)</label>
              <div className="relative">
                <input
                  type="text"
                  required
                  value={formData.display_name}
                  onChange={(e) => setFormData({ ...formData, display_name: e.target.value })}
                  placeholder="مثال: Ahmed CP"
                  className="w-full bg-[#16142E] border border-purple-900/50 rounded-xl px-4 py-2.5 pr-10 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-cyan-400"
                />
                <User className="w-4 h-4 text-slate-400 absolute right-3 top-3" />
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs text-slate-300 mb-1">
              {isLogin ? 'اسم المستخدم أو البريد' : 'اسم المستخدم (Username)'}
            </label>
            <div className="relative">
              <input
                type="text"
                required
                value={formData.username}
                onChange={(e) => setFormData({ ...formData, username: e.target.value })}
                placeholder={isLogin ? 'alex_hunter أو إيميلك' : 'اختر username فريد'}
                className="w-full bg-[#16142E] border border-purple-900/50 rounded-xl px-4 py-2.5 pr-10 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-cyan-400"
              />
              <User className="w-4 h-4 text-slate-400 absolute right-3 top-3" />
            </div>
          </div>

          {!isLogin && (
            <div>
              <label className="block text-xs text-slate-300 mb-1">البريد الإلكتروني</label>
              <div className="relative">
                <input
                  type="email"
                  required
                  value={formData.email}
                  onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                  placeholder="name@example.com"
                  className="w-full bg-[#16142E] border border-purple-900/50 rounded-xl px-4 py-2.5 pr-10 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-cyan-400"
                />
                <Mail className="w-4 h-4 text-slate-400 absolute right-3 top-3" />
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs text-slate-300 mb-1">كلمة المرور</label>
            <div className="relative">
              <input
                type="password"
                required
                value={formData.password}
                onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                placeholder="••••••••"
                className="w-full bg-[#16142E] border border-purple-900/50 rounded-xl px-4 py-2.5 pr-10 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-cyan-400"
              />
              <Lock className="w-4 h-4 text-slate-400 absolute right-3 top-3" />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-3 rounded-xl bg-gradient-to-r from-cyan-400 via-purple-600 to-pink-500 text-white font-bold text-xs tracking-wider shadow-lg shadow-purple-500/25 hover:opacity-95 transition-all flex items-center justify-center gap-2 disabled:opacity-50"
          >
            <span>{loading ? 'جاري التحميل...' : isLogin ? 'دخول' : 'تسجيل الحساب'}</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </form>

        {/* Switch Between Login & Register */}
        <div className="text-center pt-2 border-t border-purple-900/30 text-xs text-slate-400">
          {isLogin ? 'ليس لديك حساب؟ ' : 'لديك حساب بالفعل؟ '}
          <button
            onClick={() => {
              setIsLogin(!isLogin);
              setError(null);
            }}
            className="text-cyan-400 font-bold hover:underline"
          >
            {isLogin ? 'سجل حساب جديد الآن' : 'تسجيل الدخول'}
          </button>
        </div>

      </div>
    </div>
  );
}

