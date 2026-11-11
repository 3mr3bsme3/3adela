import React, { useState, useEffect } from 'react';
import { User, ShieldCheck, ShieldAlert, Award, Star, Flame, Trophy, Globe, Edit3, Save, Check, RefreshCw, Sparkles, Mail, Tag, Calendar, AlertCircle } from 'lucide-react';
import api from '../services/api';
import CopyButton from '../components/CopyButton';
import { useThemeLang } from '../context/ThemeLangContext';

export default function ProfilePage({ user, onUserUpdated, onGoToSettings }) {
  const { lang, isAr } = useThemeLang();

  const [formData, setFormData] = useState({
    displayName: user?.display_name || '',
    bio: user?.bio || '',
    country: user?.country || '',
    avatarUrl: user?.avatar_url || ''
  });

  const [saving, setSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [errorMessage, setErrorMessage] = useState(null);

  useEffect(() => {
    if (user) {
      setFormData({
        displayName: user.display_name || '',
        bio: user.bio || '',
        country: user.country || '',
        avatarUrl: user.avatar_url || ''
      });
    }
  }, [user]);

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData(prev => ({ ...prev, [name]: value }));
    setSaveSuccess(false);
    setErrorMessage(null);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    setErrorMessage(null);
    setSaveSuccess(false);

    try {
      const res = await api.put('/users/profile', {
        display_name: formData.displayName,
        bio: formData.bio,
        country: formData.country,
        avatar_url: formData.avatarUrl
      });

      if (res.data?.user) {
        onUserUpdated?.(res.data.user);
        setSaveSuccess(true);
        setTimeout(() => setSaveSuccess(false), 3500);
      }
    } catch (err) {
      setErrorMessage(err.response?.data?.message || (isAr ? 'فشل حفظ التعديلات.' : 'Failed to save profile.'));
    } finally {
      setSaving(false);
    }
  };

  const defaultAvatars = [
    'https://api.dicebear.com/7.x/bottts/svg?seed=Shadow',
    'https://api.dicebear.com/7.x/bottts/svg?seed=CyberNinja',
    'https://api.dicebear.com/7.x/bottts/svg?seed=Grandmaster',
    'https://api.dicebear.com/7.x/bottts/svg?seed=BitHero',
    'https://api.dicebear.com/7.x/bottts/svg?seed=AlgoGod'
  ];

  return (
    <div className="max-w-4xl mx-auto space-y-6 pb-12" dir={isAr ? 'rtl' : 'ltr'}>
      {/* Top Banner Card */}
      <div className="bg-slate-900/80 border border-slate-800 rounded-3xl p-6 shadow-2xl relative overflow-hidden">
        <div className="absolute top-0 right-0 w-96 h-96 bg-cyan-500/10 rounded-full blur-3xl pointer-events-none" />
        <div className="flex flex-col sm:flex-row items-center sm:items-start gap-6 relative z-10">
          
          {/* Avatar Display */}
          <div className="relative group">
            <div className="w-24 h-24 rounded-2xl bg-gradient-to-tr from-cyan-500/30 to-blue-600/30 border-2 border-cyan-400 p-1 flex items-center justify-center overflow-hidden shadow-[0_0_25px_rgba(6,182,212,0.3)]">
              {formData.avatarUrl ? (
                <img src={formData.avatarUrl} alt="Avatar" className="w-full h-full object-cover rounded-xl" />
              ) : (
                <span className="font-gaming font-black text-3xl text-cyan-300">
                  {(user?.display_name || user?.username || 'U')[0].toUpperCase()}
                </span>
              )}
            </div>
            {user?.cf_verified && (
              <span className="absolute -bottom-1 -right-1 w-6 h-6 rounded-full bg-emerald-500 border-2 border-[#080b12] flex items-center justify-center text-white" title={isAr ? 'حساب موثق' : 'Verified'}>
                <Check className="w-3.5 h-3.5 stroke-[3]" />
              </span>
            )}
          </div>

          {/* Profile Header Info */}
          <div className="flex-1 text-center sm:text-start space-y-2 min-w-0">
            <div className="flex flex-wrap items-center justify-center sm:justify-start gap-3">
              <h1 className="text-2xl font-black text-white truncate">
                {user?.display_name || user?.username || (isAr ? 'لاعب عديلة' : '3adela Player')}
              </h1>
              <span className="px-2.5 py-0.5 rounded-full text-xs font-mono font-bold bg-cyan-500/20 text-cyan-300 border border-cyan-500/40">
                @{user?.username}
              </span>
              {user?.cf_verified ? (
                <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 flex items-center gap-1">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>{isAr ? 'موثق Codeforces' : 'CF Verified'}</span>
                </span>
              ) : (
                <button
                  type="button"
                  onClick={onGoToSettings}
                  className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-amber-500/20 text-amber-300 border border-amber-500/40 hover:bg-amber-500/30 flex items-center gap-1 transition-all"
                >
                  <ShieldAlert className="w-3.5 h-3.5" />
                  <span>{isAr ? 'توثيق الحساب الآن' : 'Verify Account'}</span>
                </button>
              )}
            </div>

            <p className="text-sm text-slate-300 max-w-xl">
              {formData.bio || (isAr ? 'لا توجد نبذة تعريفية مضافة بعد. اضف نبذتك التعريفية في الأسفل!' : 'No bio added yet. Tell the arena about yourself below!')}
            </p>

            <div className="flex flex-wrap items-center justify-center sm:justify-start gap-4 text-xs text-slate-400 font-mono pt-1">
              {user?.cf_handle && (
                <span className="flex items-center gap-1">
                  <span className="text-slate-500">CF:</span>
                  <strong className="text-cyan-400">{user.cf_handle}</strong>
                  <CopyButton text={user.cf_handle} iconOnly className="p-1" />
                </span>
              )}
              {formData.country && (
                <span className="flex items-center gap-1">
                  <Globe className="w-3.5 h-3.5 text-slate-400" />
                  <span>{formData.country}</span>
                </span>
              )}
              {user?.created_at && (
                <span className="flex items-center gap-1">
                  <Calendar className="w-3.5 h-3.5 text-slate-400" />
                  <span>{isAr ? 'عضو منذ' : 'Joined'} {new Date(user.created_at).toLocaleDateString()}</span>
                </span>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Stats Overview */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <div className="bg-slate-900/60 border border-slate-800 rounded-2xl p-4 text-center space-y-1">
          <div className="flex items-center justify-center gap-1 text-xs text-slate-400">
            <Trophy className="w-4 h-4 text-cyan-400" />
            <span>{isAr ? 'تصنيف Elo' : 'Elo Rating'}</span>
          </div>
          <div className="text-2xl font-black text-cyan-400 font-mono">{user?.duel_rating || 1200}</div>
          <div className="text-[10px] text-slate-500">{isAr ? 'أعلى تصنيف:' : 'Peak:'} {user?.peak_duel_rating || 1200}</div>
        </div>

        <div className="bg-slate-900/60 border border-slate-800 rounded-2xl p-4 text-center space-y-1">
          <div className="flex items-center justify-center gap-1 text-xs text-slate-400">
            <Flame className="w-4 h-4 text-amber-400" />
            <span>{isAr ? 'نقاط الرانكد' : 'Ranked Pts'}</span>
          </div>
          <div className="text-2xl font-black text-amber-400 font-mono">{user?.ranked_points || 0}</div>
          <div className="text-[10px] text-slate-500">{user?.ranked_wins || 0}W / {user?.ranked_losses || 0}L</div>
        </div>

        <div className="bg-slate-900/60 border border-slate-800 rounded-2xl p-4 text-center space-y-1">
          <div className="flex items-center justify-center gap-1 text-xs text-slate-400">
            <Star className="w-4 h-4 text-emerald-400" />
            <span>{isAr ? 'نقاط الخبرة XP' : 'XP Points'}</span>
          </div>
          <div className="text-2xl font-black text-emerald-400 font-mono">{user?.xp || 0}</div>
          <div className="text-[10px] text-slate-500">{isAr ? 'المستوى' : 'Level'} {user?.level || 1}</div>
        </div>

        <div className="bg-slate-900/60 border border-slate-800 rounded-2xl p-4 text-center space-y-1">
          <div className="flex items-center justify-center gap-1 text-xs text-slate-400">
            <Award className="w-4 h-4 text-pink-400" />
            <span>{isAr ? 'ريت كودفورسيز' : 'CF Rating'}</span>
          </div>
          <div className="text-2xl font-black text-pink-400 font-mono">{user?.cf_rating || '—'}</div>
          <div className="text-[10px] text-slate-500">{user?.cf_rank_title || 'Unrated'}</div>
        </div>
      </div>

      {/* Editable Form */}
      <form onSubmit={handleSave} className="bg-slate-900/80 border border-slate-800 rounded-3xl p-6 sm:p-8 shadow-xl space-y-6">
        <div className="flex items-center justify-between border-b border-slate-800 pb-4">
          <div className="flex items-center gap-2">
            <Edit3 className="w-5 h-5 text-cyan-400" />
            <h2 className="text-lg font-black text-white">
              {isAr ? 'تعديل بيانات الملف الشخصي' : 'Edit Profile Information'}
            </h2>
          </div>
          <span className="text-xs text-slate-400">
            {isAr ? 'يمكنك تحديث بياناتك الظاهرة للآخرين في أي وقت' : 'Update your public details anytime'}
          </span>
        </div>

        {errorMessage && (
          <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/40 text-rose-400 text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMessage}</span>
          </div>
        )}

        {saveSuccess && (
          <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/40 text-emerald-400 text-xs flex items-center gap-2 animate-fadeIn">
            <Check className="w-4 h-4 shrink-0" />
            <span>{isAr ? 'تم حفظ بيانات الملف الشخصي بنجاح!' : 'Profile saved successfully!'}</span>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
          {/* Display Name */}
          <div className="space-y-2">
            <label className="text-xs font-bold text-slate-300 block">
              {isAr ? 'الاسم المعروض (Display Name)' : 'Display Name'}
            </label>
            <input
              type="text"
              name="displayName"
              value={formData.displayName}
              onChange={handleChange}
              placeholder={isAr ? 'اكتب اسمك أو لقبك هنا' : 'Your in-game name'}
              maxLength={50}
              className="w-full px-4 py-3 rounded-xl bg-slate-800/80 border border-slate-700 focus:border-cyan-500 text-white text-sm outline-none transition-all"
            />
          </div>

          {/* Country */}
          <div className="space-y-2">
            <label className="text-xs font-bold text-slate-300 block">
              {isAr ? 'الدولة / المدينة (Country)' : 'Country / Location'}
            </label>
            <input
              type="text"
              name="country"
              value={formData.country}
              onChange={handleChange}
              placeholder={isAr ? 'مثال: مصر، السعودية، فلسطين' : 'e.g. Egypt, Saudi Arabia'}
              maxLength={50}
              className="w-full px-4 py-3 rounded-xl bg-slate-800/80 border border-slate-700 focus:border-cyan-500 text-white text-sm outline-none transition-all"
            />
          </div>

          {/* Bio */}
          <div className="sm:col-span-2 space-y-2">
            <label className="text-xs font-bold text-slate-300 block">
              {isAr ? 'النبذة التعريفية (Bio)' : 'Bio / About You'}
            </label>
            <textarea
              name="bio"
              value={formData.bio}
              onChange={handleChange}
              rows={3}
              placeholder={isAr ? 'نبذة عن مهاراتك البرمجية، الألغوريثمز المفضلة لديك، أو أهدافك في الكومبيتتف بروجرامنج...' : 'Write something about your CP journey, favorite topics, etc.'}
              maxLength={300}
              className="w-full px-4 py-3 rounded-xl bg-slate-800/80 border border-slate-700 focus:border-cyan-500 text-white text-sm outline-none transition-all resize-none"
            />
            <div className="text-[10px] text-slate-500 text-end">
              {formData.bio.length}/300
            </div>
          </div>

          {/* Avatar URL & Pre-made */}
          <div className="sm:col-span-2 space-y-3">
            <label className="text-xs font-bold text-slate-300 block">
              {isAr ? 'رابط الصورة الشخصية (Avatar Image URL)' : 'Avatar Image URL'}
            </label>
            <input
              type="url"
              name="avatarUrl"
              value={formData.avatarUrl}
              onChange={handleChange}
              placeholder="https://example.com/my-avatar.png"
              className="w-full px-4 py-3 rounded-xl bg-slate-800/80 border border-slate-700 focus:border-cyan-500 text-white text-sm outline-none transition-all font-mono"
            />

            <div className="space-y-1.5 pt-1">
              <span className="text-[11px] text-slate-400">
                {isAr ? 'أو اختر أحد الأفاتارات الجاهزة:' : 'Or pick one of these avatars:'}
              </span>
              <div className="flex items-center gap-3 overflow-x-auto pb-1">
                {defaultAvatars.map((avUrl, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => setFormData(prev => ({ ...prev, avatarUrl: avUrl }))}
                    className={`w-12 h-12 rounded-xl p-1 border-2 transition-all flex-shrink-0 ${
                      formData.avatarUrl === avUrl
                        ? 'border-cyan-400 bg-cyan-500/20 shadow-[0_0_15px_rgba(6,182,212,0.4)]'
                        : 'border-slate-700 hover:border-slate-500 bg-slate-800'
                    }`}
                  >
                    <img src={avUrl} alt="Avatar option" className="w-full h-full object-cover rounded-lg" />
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-800">
          <button
            type="submit"
            disabled={saving}
            className="flex items-center gap-2 px-8 py-3 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-white font-black text-sm shadow-[0_0_20px_rgba(6,182,212,0.4)] transition-all disabled:opacity-50"
          >
            {saving ? (
              <>
                <RefreshCw className="w-4 h-4 animate-spin" />
                <span>{isAr ? 'جارٍ الحفظ...' : 'Saving...'}</span>
              </>
            ) : (
              <>
                <Save className="w-4 h-4" />
                <span>{isAr ? 'حفظ التغييرات' : 'Save Changes'}</span>
              </>
            )}
          </button>
        </div>
      </form>
    </div>
  );
}

