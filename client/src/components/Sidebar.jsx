import React from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  Swords,
  Users,
  Trophy,
  Settings,
  ShieldCheck,
  ShieldAlert,
  Flame,
  User,
  PanelRightClose,
  PanelRightOpen,
} from 'lucide-react';
import { useThemeLang } from '../context/ThemeLangContext';
import { useSidebar } from '../hooks/useSidebar';

export { useSidebar };

const BADGE_STYLES = {
  Live: {
    pill: 'bg-red-500/20 text-red-300 border-red-500/30',
    dot: 'bg-red-500 shadow-[0_0_8px_rgba(239,68,68,0.85)]',
  },
  New: {
    pill: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30',
    dot: 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.85)]',
  },
  Ranked: {
    pill: 'bg-amber-500/20 text-amber-300 border-amber-500/40',
    dot: 'bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.85)]',
  },
  Cup: {
    pill: 'bg-yellow-500/20 text-yellow-300 border-yellow-500/40',
    dot: 'bg-yellow-400 shadow-[0_0_8px_rgba(250,204,21,0.85)]',
  },
};

export default function Sidebar({
  activeTab,
  setActiveTab,
  user,
  sidebarState,
}) {
  const internalSidebar = useSidebar();
  const {
    isCollapsed,
    isMobile,
    isMobileOpen,
    toggleSidebar,
    closeMobile,
  } = sidebarState || internalSidebar;

  const isCfVerified = Boolean(user?.cf_verified && user?.cf_handle);
  const location = useLocation();
  const navigate = useNavigate();
  const { t, isAr } = useThemeLang();

  // On mobile (< 1024px), the drawer always displays expanded content when open
  const collapsed = !isMobile && isCollapsed;
  const isExpanded = isMobile ? isMobileOpen : !isCollapsed;

  const menuItems = [
    { id: 'dashboard', path: '/home', label: t('nav_dashboard'), icon: LayoutDashboard },
    { id: 'duels', path: '/app/duels', label: t('nav_duels'), icon: Swords, badge: 'Live' },
    { id: 'team-duels', path: '/app/team-duels', label: t('nav_team_duels'), icon: Users, badge: 'New' },
    { id: 'ranked', path: '/app/ranked', label: t('nav_ranked'), icon: Flame, badge: 'Ranked' },
    { id: 'tournaments', path: '/app/tournaments', label: t('nav_tournaments'), icon: Trophy, badge: 'Cup' },
    { id: 'profile', path: '/app/profile', label: t('nav_profile'), icon: User },
    { id: 'settings', path: '/app/settings', label: t('nav_settings'), icon: Settings, verifiedBadge: isCfVerified },
  ];

  const handleNavClick = (item) => {
    setActiveTab(item.id);
    navigate(item.path);
    if (isMobile) {
      closeMobile();
    }
  };

  const handleProfileClick = () => {
    setActiveTab('profile');
    navigate('/app/profile');
    if (isMobile) {
      closeMobile();
    }
  };

  // Label animation classes:
  // Fade out + translate ~8px BEFORE width shrinks; fade in AFTER width expands
  const labelTransitionClass = collapsed
    ? 'max-w-0 opacity-0 rtl:translate-x-2 ltr:-translate-x-2 pointer-events-none duration-150 delay-0'
    : 'max-w-[180px] opacity-100 translate-x-0 duration-200 delay-150';

  return (
    <>
      {/* Off-canvas Backdrop (< 1024px) */}
      <div
        onClick={closeMobile}
        aria-hidden="true"
        className={`fixed inset-0 z-40 bg-black/70 backdrop-blur-sm lg:hidden transition-opacity duration-300 motion-reduce:transition-none ${
          isMobileOpen ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
        }`}
      />

      <aside
        dir={isAr ? 'rtl' : 'ltr'}
        aria-label={isAr ? 'القائمة الجانبية' : 'Sidebar Navigation'}
        style={{
          transition:
            'width 300ms cubic-bezier(0.4, 0, 0.2, 1), transform 300ms cubic-bezier(0.4, 0, 0.2, 1)',
        }}
        className={`fixed lg:sticky top-0 bottom-0 start-0 h-screen shrink-0 bg-[#0a0e1a]/95 lg:bg-[#0a0e1a]/80 backdrop-blur-2xl border-e border-white/10 flex flex-col justify-between py-4 px-3 shadow-2xl z-50 select-none motion-reduce:!transition-none ${
          collapsed ? 'w-[72px]' : 'w-[272px]'
        } ${
          isMobile
            ? isMobileOpen
              ? 'translate-x-0'
              : 'rtl:translate-x-full ltr:-translate-x-full pointer-events-none'
            : 'translate-x-0'
        }`}
      >
        {/* Top Section: Brand Header + Navigation */}
        <div className="flex flex-col">
          {/* Brand Logo Header + Collapse Toggle */}
          <div
            className={`flex items-center border-b border-white/10 pb-3 mb-4 ${
              collapsed ? 'flex-col gap-2 justify-center' : 'justify-between ps-1 pe-0.5'
            }`}
          >
            <button
              type="button"
              onClick={() => {
                setActiveTab('dashboard');
                navigate('/home');
                if (isMobile) closeMobile();
              }}
              aria-label="3adela Home"
              className={`flex items-center cursor-pointer group rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
                collapsed ? 'justify-center min-w-[44px] min-h-[44px]' : 'gap-3 min-w-0 flex-1 text-start'
              }`}
            >
              <div className="w-10 h-10 rounded-lg bg-slate-900 border border-cyan-500/40 shadow-[0_0_15px_rgba(6,182,212,0.25)] group-hover:scale-105 transition-transform motion-reduce:transition-none shrink-0 flex items-center justify-center p-1">
                <img
                  src="/3 logo.png"
                  alt="3adela Icon"
                  className="w-full h-full object-contain"
                />
              </div>

              <div
                className={`overflow-hidden whitespace-nowrap transition-all ease-[cubic-bezier(0.4,0,0.2,1)] motion-reduce:transition-none ${labelTransitionClass}`}
              >
                <img
                  src="/3adela logo.png"
                  alt="3adela"
                  className="h-5 w-auto object-contain mb-0.5"
                />
                <div className="text-[10px] font-bold text-slate-400 tracking-wider truncate">
                  {isAr ? 'منصة التنافس البرمجي' : 'Competitive CP Arena'}
                </div>
              </div>
            </button>

            {/* Collapse / Expand Toggle Button */}
            <button
              type="button"
              onClick={toggleSidebar}
              aria-expanded={isExpanded}
              aria-label={
                isExpanded
                  ? isAr
                    ? 'طي القائمة الجانبية (Ctrl+B)'
                    : 'Collapse sidebar (Ctrl+B)'
                  : isAr
                  ? 'توسيع القائمة الجانبية (Ctrl+B)'
                  : 'Expand sidebar (Ctrl+B)'
              }
              title={
                isExpanded
                  ? isAr
                    ? 'طي القائمة (Ctrl+B)'
                    : 'Collapse sidebar (Ctrl+B)'
                  : isAr
                  ? 'توسيع القائمة (Ctrl+B)'
                  : 'Expand sidebar (Ctrl+B)'
              }
              className="min-w-[44px] min-h-[44px] w-11 h-11 rounded-xl bg-slate-900/70 hover:bg-slate-800/90 border border-white/10 hover:border-cyan-400/50 flex items-center justify-center text-slate-400 hover:text-cyan-300 transition-all motion-reduce:transition-none cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
            >
              {isExpanded ? (
                <PanelRightClose className="w-4 h-4 ltr:-scale-x-100 transition-transform motion-reduce:transition-none" />
              ) : (
                <PanelRightOpen className="w-4 h-4 ltr:-scale-x-100 transition-transform motion-reduce:transition-none" />
              )}
            </button>
          </div>

          {/* Navigation Links */}
          <nav className="space-y-1.5 text-sm font-semibold" role="navigation">
            {menuItems.map((item) => {
              const Icon = item.icon;
              const isActive =
                activeTab === item.id ||
                (item.id === 'dashboard' && location.pathname === '/home');
              const badgeStyle = item.badge ? BADGE_STYLES[item.badge] : null;

              return (
                <div key={item.id} className="relative group">
                  <button
                    type="button"
                    onClick={() => handleNavClick(item)}
                    aria-label={collapsed ? item.label : undefined}
                    aria-current={isActive ? 'page' : undefined}
                    className={`w-full min-h-[44px] flex items-center rounded-xl transition-all motion-reduce:transition-none cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
                      collapsed ? 'justify-center px-0' : 'gap-3 px-3.5 py-2.5'
                    } ${
                      isActive
                        ? 'bg-gradient-to-l from-cyan-500/25 via-cyan-500/15 to-cyan-500/5 text-cyan-200 border border-cyan-400/50 shadow-[0_0_20px_rgba(34,211,238,0.2)]'
                        : 'text-slate-400 border border-transparent hover:text-slate-200 hover:bg-slate-900/60'
                    }`}
                  >
                    {/* Icon Wrapper (centers icon & hosts corner badge dot in collapsed mode) */}
                    <span className="relative flex items-center justify-center w-6 h-6 shrink-0">
                      <Icon
                        className={`w-5 h-5 shrink-0 transition-colors ${
                          isActive ? 'text-cyan-400' : 'text-slate-400 group-hover:text-slate-200'
                        }`}
                      />

                      {/* Collapsed Mode: Small colored dot on icon's corner */}
                      {collapsed && badgeStyle && (
                        <span
                          className={`absolute -top-0.5 -end-0.5 w-2 h-2 rounded-full ring-2 ring-[#0a0e1a] ${badgeStyle.dot}`}
                        />
                      )}
                      {collapsed && item.verifiedBadge !== undefined && (
                        <span
                          className={`absolute -top-0.5 -end-0.5 w-2 h-2 rounded-full ring-2 ring-[#0a0e1a] ${
                            item.verifiedBadge ? 'bg-emerald-400' : 'bg-amber-400'
                          }`}
                        />
                      )}
                    </span>

                    {/* Label + Expanded Badge Container */}
                    <div
                      className={`flex items-center justify-between flex-1 min-w-0 overflow-hidden whitespace-nowrap transition-all ease-[cubic-bezier(0.4,0,0.2,1)] motion-reduce:transition-none ${labelTransitionClass}`}
                    >
                      <span className="text-xs truncate">{item.label}</span>

                      {item.badge && badgeStyle && (
                        <span
                          className={`ms-2 px-1.5 py-0.5 rounded text-[10px] font-mono font-bold border shrink-0 ${badgeStyle.pill}`}
                        >
                          {item.badge}
                        </span>
                      )}

                      {item.verifiedBadge !== undefined && (
                        <span className="ms-2 shrink-0">
                          {item.verifiedBadge ? (
                            <ShieldCheck
                              className="w-4 h-4 text-emerald-400"
                              title={isAr ? 'موثق' : 'Verified'}
                            />
                          ) : (
                            <ShieldAlert
                              className="w-4 h-4 text-amber-400"
                              title={isAr ? 'غير موثق' : 'Unverified'}
                            />
                          )}
                        </span>
                      )}
                    </div>
                  </button>

                  {/* Tooltip in Collapsed Mode (Inner side of sidebar: left in RTL, right in LTR) */}
                  {collapsed && (
                    <div
                      role="tooltip"
                      className="pointer-events-none absolute top-1/2 -translate-y-1/2 start-full ms-3 z-50 px-3 py-1.5 rounded-lg bg-[#0d1324] border border-cyan-400/40 text-slate-100 text-xs font-bold whitespace-nowrap shadow-[0_0_20px_rgba(6,182,212,0.25)] opacity-0 scale-95 group-hover:opacity-100 group-hover:scale-100 group-focus-within:opacity-100 group-focus-within:scale-100 transition-all duration-150 delay-150 motion-reduce:transition-none flex items-center gap-2"
                    >
                      <span>{item.label}</span>
                      {item.badge && badgeStyle && (
                        <span
                          className={`px-1.5 py-0.2 rounded text-[9px] font-mono font-bold border ${badgeStyle.pill}`}
                        >
                          {item.badge}
                        </span>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </nav>
        </div>

        {/* Bottom User Card */}
        <div className="relative group">
          <button
            type="button"
            onClick={handleProfileClick}
            aria-label={`${t('nav_profile')}: ${user?.display_name || user?.username || t('guest')}`}
            className={`w-full min-h-[44px] bg-[#0a0e1a]/80 backdrop-blur-md rounded-2xl border border-white/10 hover:border-cyan-500/40 transition-all motion-reduce:transition-none cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 flex items-center ${
              collapsed ? 'justify-center p-1.5' : 'flex-col items-stretch p-3.5'
            }`}
          >
            <div className={`flex items-center ${collapsed ? 'justify-center' : 'gap-3 w-full'}`}>
              {/* Avatar with green online/status dot */}
              <div className="relative shrink-0">
                <div className="w-9 h-9 rounded-full border-2 border-cyan-400 p-0.5 flex items-center justify-center font-bold text-xs bg-slate-800 text-cyan-400 font-mono overflow-hidden">
                  {user?.avatar_url ? (
                    <img
                      src={user.avatar_url}
                      alt={user?.display_name || user?.username || 'Avatar'}
                      className="w-full h-full object-cover rounded-full"
                    />
                  ) : user?.username ? (
                    user.username.substring(0, 2).toUpperCase()
                  ) : (
                    'G'
                  )}
                </div>
                <span
                  className="absolute -bottom-0.5 -end-0.5 w-3 h-3 rounded-full bg-emerald-500 border-2 border-[#080b12] shadow-[0_0_6px_rgba(16,185,129,0.8)]"
                  title={isCfVerified ? (isAr ? 'حساب موثق ومتصل' : 'Verified & Online') : (isAr ? 'متصل' : 'Online')}
                />
              </div>

              {/* Expanded User Info */}
              <div
                className={`flex-1 min-w-0 text-start overflow-hidden whitespace-nowrap transition-all ease-[cubic-bezier(0.4,0,0.2,1)] motion-reduce:transition-none ${labelTransitionClass}`}
              >
                <div className="text-xs font-bold text-white truncate">
                  {user?.display_name || user?.username || t('guest')}
                </div>
                <div className="text-[10px] text-slate-400 font-mono flex items-center gap-1 truncate">
                  <span>CF: {user?.cf_handle || (isAr ? 'غير مربوط' : 'Not linked')}</span>
                </div>
              </div>
            </div>

            {/* Expanded Elo & Ranked Points Footer */}
            {!collapsed && (
              <div
                className={`w-full overflow-hidden whitespace-nowrap transition-all ease-[cubic-bezier(0.4,0,0.2,1)] motion-reduce:transition-none ${labelTransitionClass}`}
              >
                <div className="flex items-center justify-between text-[10px] text-slate-400 pt-2 mt-2 border-t border-white/10">
                  <span>{t('elo_rating')}:</span>
                  <span className="text-cyan-400 font-mono font-bold">{user?.duel_rating || 1200}</span>
                </div>
                {user?.ranked_points !== undefined && user?.ranked_points > 0 && (
                  <div className="flex items-center justify-between text-[10px] text-slate-400 pt-1 mt-0.5">
                    <span className="flex items-center gap-1">
                      <Flame className="w-3 h-3 text-amber-400" />
                      {t('ranked_pts')}:
                    </span>
                    <span className="text-amber-400 font-mono font-bold">{user.ranked_points}</span>
                  </div>
                )}
              </div>
            )}
          </button>

          {/* User Card Tooltip in Collapsed Mode */}
          {collapsed && (
            <div
              role="tooltip"
              className="pointer-events-none absolute bottom-1/2 translate-y-1/2 start-full ms-3 z-50 px-3 py-2 rounded-xl bg-[#0d1324] border border-cyan-400/40 text-slate-100 text-xs whitespace-nowrap shadow-[0_0_20px_rgba(6,182,212,0.25)] opacity-0 scale-95 group-hover:opacity-100 group-hover:scale-100 group-focus-within:opacity-100 group-focus-within:scale-100 transition-all duration-150 delay-150 motion-reduce:transition-none"
            >
              <div className="font-bold text-white">
                {user?.display_name || user?.username || t('guest')}
              </div>
              <div className="text-[10px] text-cyan-400 font-mono">
                CF: {user?.cf_handle || (isAr ? 'غير مربوط' : 'Not linked')} • Elo {user?.duel_rating || 1200}
              </div>
            </div>
          )}
        </div>
      </aside>
    </>
  );
}
