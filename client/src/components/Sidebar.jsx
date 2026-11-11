import React from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { 
  LayoutDashboard, 
  Swords, 
  Users,
  Trophy, 
  Settings,
  Sparkles,
  ShieldCheck,
  ShieldAlert,
  Flame,
  User
} from 'lucide-react';
import { useThemeLang } from '../context/ThemeLangContext';
import CopyButton from './CopyButton';

export default function Sidebar({ activeTab, setActiveTab, user }) {
  const isCfVerified = user?.cf_verified && user?.cf_handle;
  const location = useLocation();
  const navigate = useNavigate();
  const { t, isAr } = useThemeLang();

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
  };

  return (
    <aside className={`w-64 bg-[#0a0e1a]/80 backdrop-blur-2xl border-white/10 flex flex-col justify-between p-4 hidden md:flex shrink-0 h-screen sticky top-0 shadow-2xl z-40 ${isAr ? 'border-l' : 'border-r'}`} dir={isAr ? 'rtl' : 'ltr'}>
      <div>
        {/* Brand Logo Header */}
        <div 
          onClick={() => { setActiveTab('dashboard'); navigate('/home'); }}
          className="flex items-center gap-3 px-2 py-3 mb-6 border-b border-white/10 cursor-pointer group"
        >
          <div className="w-10 h-10 rounded-lg bg-slate-900 border border-cyan-500/40 shadow-[0_0_15px_rgba(6,182,212,0.25)] group-hover:scale-105 transition-transform">
            <div className="w-full h-full rounded-lg flex items-center justify-center font-black italic text-lg text-transparent bg-clip-text bg-gradient-to-r from-cyan-400 via-sky-300 to-blue-500">
              3
            </div>
          </div>
          <div>
            <div className="font-gaming font-black text-xl tracking-wider text-transparent bg-clip-text bg-gradient-to-r from-cyan-400 via-sky-300 to-blue-500">
              3adela
            </div>
            <div className="text-[10px] font-bold text-slate-400 tracking-wider">
              {isAr ? 'منصة التنافس البرمجي' : 'Competitive CP Arena'}
            </div>
          </div>
        </div>

        {/* Navigation Links */}
        <nav className="space-y-2 text-sm font-semibold">
          {menuItems.map((item) => {
            const Icon = item.icon;
            const isActive =
              activeTab === item.id ||
              (item.id === 'dashboard' && location.pathname === '/home');
            return (
              <button
                key={item.id}
                onClick={() => handleNavClick(item)}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl transition-all cursor-pointer ${
                  isActive
                    ? 'bg-gradient-to-l from-cyan-500/25 via-cyan-500/15 to-cyan-500/5 text-cyan-200 border border-cyan-400/50 shadow-[0_0_20px_rgba(34,211,238,0.2)]'
                    : 'text-slate-400 border border-transparent hover:text-slate-200 hover:bg-slate-900/60'
                }`}
              >
                <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-cyan-400' : 'text-slate-400'}`} />
                <span className="text-xs truncate">{item.label}</span>
                
                {item.badge && (
                  <span className={`mr-auto px-1.5 py-0.5 rounded text-[10px] font-mono font-bold border shrink-0 ${
                    item.id === 'ranked'
                      ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                      : 'bg-red-500/20 text-red-300 border-red-500/30'
                  }`}>
                    {item.badge}
                  </span>
                )}

                {item.verifiedBadge !== undefined && (
                  <span className="mr-auto shrink-0">
                    {item.verifiedBadge ? (
                      <ShieldCheck className="w-4 h-4 text-emerald-400" title={isAr ? 'موثق' : 'Verified'} />
                    ) : (
                      <ShieldAlert className="w-4 h-4 text-amber-400" title={isAr ? 'غير موثق' : 'Unverified'} />
                    )}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      {/* User Status Bar in Sidebar Bottom */}
      <div 
        onClick={() => { setActiveTab('profile'); navigate('/app/profile'); }}
        className="bg-[#0a0e1a]/80 backdrop-blur-md p-3.5 rounded-2xl border border-white/10 hover:border-cyan-500/40 transition-all cursor-pointer"
        title={t('nav_profile')}
      >
        <div className="flex items-center gap-3 mb-2">
          <div className="relative">
            <div className="w-9 h-9 rounded-full border-2 border-cyan-400 p-0.5 flex items-center justify-center font-bold text-xs bg-slate-800 text-cyan-400 font-mono overflow-hidden">
              {user?.avatar_url ? (
                <img src={user.avatar_url} alt="Avatar" className="w-full h-full object-cover rounded-full" />
              ) : user?.username ? (
                user.username.substring(0, 2).toUpperCase()
              ) : (
                'G'
              )}
            </div>
            {isCfVerified && (
              <span className="absolute -bottom-1 -right-1 w-3.5 h-3.5 rounded-full bg-emerald-500 border border-[#080b12]" title={isAr ? 'حساب موثق' : 'Verified'}></span>
            )}
          </div>
          <div className="truncate flex-1 min-w-0">
            <div className="text-xs font-bold text-white truncate">
              {user?.display_name || user?.username || t('guest')}
            </div>
            <div className="text-[10px] text-slate-400 font-mono flex items-center gap-1 truncate">
              <span>CF: {user?.cf_handle || (isAr ? 'غير مربوط' : 'Not linked')}</span>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between text-[10px] text-slate-400 pt-1.5 border-t border-white/10">
          <span>{t('elo_rating')}:</span>
          <span className="text-cyan-400 font-mono font-bold">{user?.duel_rating || 1200}</span>
        </div>
        {(user?.ranked_points !== undefined && user?.ranked_points > 0) && (
          <div className="flex items-center justify-between text-[10px] text-slate-400 pt-1 mt-0.5">
            <span className="flex items-center gap-1"><Flame className="w-3 h-3 text-amber-400" />{t('ranked_pts')}:</span>
            <span className="text-amber-400 font-mono font-bold">{user.ranked_points}</span>
          </div>
        )}
      </div>
    </aside>
  );
}
