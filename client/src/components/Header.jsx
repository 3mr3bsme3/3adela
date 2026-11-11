import React from 'react';
import { Gamepad2, Bell, Sun, Moon, Globe, User } from 'lucide-react';
import { useThemeLang } from '../context/ThemeLangContext';

export default function Header({ user, onQuickDuel, onGoToProfile }) {
  const { theme, lang, toggleTheme, toggleLang, t, isAr, isLight } = useThemeLang();

  return (
    <div className="flex flex-col sm:flex-row items-center justify-between gap-4 flex-1 w-full" dir={isAr ? 'rtl' : 'ltr'}>
      <div className="text-center sm:text-start">
        <div className="text-xs text-slate-400">{t('welcome')}</div>
        <div className="flex items-center justify-center sm:justify-start gap-2">
          <button
            type="button"
            onClick={onGoToProfile}
            className="text-lg sm:text-xl font-bold font-gaming text-white tracking-wide hover:text-cyan-400 transition-colors cursor-pointer"
            title={t('nav_profile')}
          >
            {user?.display_name || user?.username || t('guest')}
          </button>
          <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-sky-500/20 text-sky-300 border border-sky-500/40 font-mono">
            {user?.cf_rank_title || 'Unrated'} • Elo {user?.duel_rating || 1200}
          </span>
        </div>
      </div>

      {/* Controls & Quick Actions */}
      <div className="flex items-center gap-2.5 w-full sm:w-auto justify-center sm:justify-end">
        {/* Language Switcher Button */}
        <button
          type="button"
          onClick={toggleLang}
          title={isAr ? 'Switch to English' : 'التحويل للغة العربية'}
          className="h-9 px-3 rounded-xl bg-slate-900/80 border border-white/10 hover:border-cyan-400/50 flex items-center gap-1.5 text-xs font-bold text-slate-300 hover:text-cyan-400 transition-all cursor-pointer"
        >
          <Globe className="w-3.5 h-3.5 text-cyan-400" />
          <span>{lang === 'ar' ? 'English' : 'عربي'}</span>
        </button>

        {/* Theme Switcher Button (Dark / Light) */}
        <button
          type="button"
          onClick={toggleTheme}
          title={isLight ? t('dark_mode') : t('light_mode')}
          className="w-9 h-9 rounded-xl bg-slate-900/80 border border-white/10 hover:border-amber-400/50 flex items-center justify-center text-slate-300 hover:text-amber-400 transition-all cursor-pointer"
        >
          {isLight ? (
            <Moon className="w-4 h-4 text-cyan-400" />
          ) : (
            <Sun className="w-4 h-4 text-amber-400" />
          )}
        </button>

        {/* Gamepad Quick Match */}
        <button
          type="button"
          onClick={onQuickDuel}
          title={t('quick_duel')}
          className="w-9 h-9 rounded-xl bg-slate-900/80 border border-white/10 flex items-center justify-center text-slate-300 hover:text-cyan-400 hover:border-cyan-400 transition-all cursor-pointer"
        >
          <Gamepad2 className="w-4 h-4" />
        </button>

        {/* Notifications */}
        <div className="relative">
          <button 
            type="button"
            className="w-9 h-9 rounded-xl bg-slate-900/80 border border-white/10 flex items-center justify-center text-slate-300 hover:text-red-400 hover:border-red-400 transition-all cursor-pointer"
          >
            <Bell className="w-4 h-4" />
          </button>
          <span className="absolute -top-1 -right-1 w-2.5 h-2.5 bg-red-500 rounded-full border-2 border-[#06080d]"></span>
        </div>

        {/* User Avatar Button (Opens Profile) */}
        <button
          type="button"
          onClick={onGoToProfile}
          title={t('nav_profile')}
          className="w-9 h-9 rounded-xl border border-cyan-400/50 p-0.5 overflow-hidden flex items-center justify-center bg-slate-800 text-cyan-300 font-bold font-mono text-xs hover:border-cyan-300 transition-all cursor-pointer"
        >
          {user?.avatar_url ? (
            <img src={user.avatar_url} alt="Avatar" className="w-full h-full object-cover rounded-lg" />
          ) : user?.username ? (
            user.username.substring(0, 2).toUpperCase()
          ) : (
            <User className="w-4 h-4 text-slate-400" />
          )}
        </button>
      </div>
    </div>
  );
}
