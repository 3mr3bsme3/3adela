import React from 'react';
import { Gamepad2, Bell, Sun, Moon, Globe, User, PanelRightOpen, PanelRightClose } from 'lucide-react';
import { useThemeLang } from '../context/ThemeLangContext';

export default function Header({ user, onQuickDuel, onGoToProfile, isSidebarOpen, onToggleSidebar }) {
  const { theme, lang, toggleTheme, toggleLang, t, isAr, isLight } = useThemeLang();

  return (
    <div className="flex flex-col sm:flex-row items-center justify-between gap-3 sm:gap-4 flex-1 w-full" dir={isAr ? 'rtl' : 'ltr'}>
      <div className="flex items-center justify-between sm:justify-start gap-3 w-full sm:w-auto">
        {/* Mobile/Tablet Off-Canvas Drawer Trigger (< 1024px) */}
        <button
          type="button"
          onClick={onToggleSidebar}
          aria-expanded={Boolean(isSidebarOpen)}
          aria-label={isSidebarOpen ? (isAr ? 'إغلاق القائمة الجانبية' : 'Close sidebar') : (isAr ? 'فتح القائمة الجانبية' : 'Open sidebar')}
          title={isSidebarOpen ? (isAr ? 'إغلاق القائمة الجانبية' : 'Close sidebar') : (isAr ? 'فتح القائمة الجانبية' : 'Open sidebar')}
          className="lg:hidden min-h-[44px] min-w-[44px] px-3 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/50 text-cyan-300 flex items-center gap-2 text-xs font-bold shadow-[0_0_15px_rgba(6,182,212,0.2)] transition-all cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
        >
          {isSidebarOpen ? (
            <PanelRightClose className="w-4 h-4 text-cyan-300 ltr:-scale-x-100" />
          ) : (
            <PanelRightOpen className="w-4 h-4 text-cyan-300 ltr:-scale-x-100" />
          )}
          <span>{isAr ? 'القائمة' : 'Menu'}</span>
        </button>

        <div className="text-end sm:text-start">
          <div className="text-[11px] sm:text-xs text-slate-400">{t('welcome')}</div>
          <div className="flex items-center justify-end sm:justify-start gap-2">
            <button
              type="button"
              onClick={onGoToProfile}
              className="text-base sm:text-xl font-bold font-gaming text-white tracking-wide hover:text-cyan-400 transition-colors cursor-pointer"
              title={t('nav_profile')}
            >
              {user?.display_name || user?.username || t('guest')}
            </button>
            <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-sky-500/20 text-sky-300 border border-sky-500/40 font-mono">
              {user?.cf_rank_title || 'Unrated'} • Elo {user?.duel_rating || 1200}
            </span>
          </div>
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
