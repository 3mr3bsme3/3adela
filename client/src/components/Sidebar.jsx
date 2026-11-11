import React from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { 
  LayoutDashboard, 
  Swords, 
  Trophy, 
  Settings,
  Sparkles,
  ShieldCheck,
  ShieldAlert
} from 'lucide-react';

export default function Sidebar({ activeTab, setActiveTab, user }) {
  const isCfVerified = user?.cf_verified && user?.cf_handle;
  const location = useLocation();
  const navigate = useNavigate();

  const menuItems = [
    { id: 'dashboard', path: '/home', label: 'الرئيسية والإحصائيات', icon: LayoutDashboard },
    { id: 'duels', path: '/app/duels', label: 'ساحة المبارزات (1v1 Duels)', icon: Swords, badge: 'Live' },
    { id: 'settings', path: '/app/settings', label: 'توثيق Codeforces', icon: Settings, verifiedBadge: isCfVerified },
    { id: 'tournaments', path: '/app/tournaments', label: 'البطولات (Challonge)', icon: Trophy },
  ];

  const handleNavClick = (item) => {
    setActiveTab(item.id);
    navigate(item.path);
  };

  return (
    <aside className="w-64 bg-[#0a0e1a]/80 backdrop-blur-2xl border-l border-white/10 flex flex-col justify-between p-4 hidden md:flex shrink-0 h-screen sticky top-0 shadow-2xl z-40">
      <div>
        {/* Brand Logo Header */}
        <div className="flex items-center gap-3 px-2 py-3 mb-6 border-b border-white/10">
          <div className="w-10 h-10 rounded-lg bg-slate-900 border border-cyan-500/40 shadow-[0_0_15px_rgba(6,182,212,0.25)]">
            <div className="w-full h-full rounded-lg flex items-center justify-center font-black italic text-lg text-transparent bg-clip-text bg-gradient-to-r from-cyan-400 via-sky-300 to-blue-500">
              3
            </div>
          </div>
          <div>
            <div className="font-gaming font-black text-xl tracking-wider text-transparent bg-clip-text bg-gradient-to-r from-cyan-400 via-sky-300 to-blue-500">
              3adela
            </div>
            <div className="text-[10px] font-bold text-slate-400 tracking-wider">
              منصة التنافس البرمجي
            </div>
          </div>
        </div>

        {/* Navigation Links */}
        <nav className="space-y-2.5 text-sm font-semibold">
          {menuItems.map((item) => {
            const Icon = item.icon;
            const isActive =
              activeTab === item.id ||
              (item.id === 'dashboard' && location.pathname === '/home');
            return (
              <button
                key={item.id}
                onClick={() => handleNavClick(item)}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl transition-all ${
                  isActive
                    ? 'bg-gradient-to-l from-cyan-500/25 via-cyan-500/15 to-cyan-500/5 text-cyan-200 border border-cyan-400/50 shadow-[0_0_20px_rgba(34,211,238,0.2)]'
                    : 'text-slate-400 border border-transparent hover:text-slate-200 hover:bg-slate-900/60'
                }`}
              >
                <Icon className={`w-4 h-4 ${isActive ? 'text-cyan-400' : 'text-slate-400'}`} />
                <span className="text-xs">{item.label}</span>
                
                {item.badge && (
                  <span className="mr-auto px-1.5 py-0.5 rounded text-[10px] bg-red-500/20 text-red-300 font-mono font-bold border border-red-500/30">
                    {item.badge}
                  </span>
                )}

                {item.verifiedBadge !== undefined && (
                  <span className="mr-auto">
                    {item.verifiedBadge ? (
                      <ShieldCheck className="w-4 h-4 text-emerald-400" title="موثق" />
                    ) : (
                      <ShieldAlert className="w-4 h-4 text-amber-400" title="غير موثق" />
                    )}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      {/* User Status Bar in Sidebar Bottom */}
      <div className="bg-[#0a0e1a]/80 backdrop-blur-md p-3.5 rounded-2xl border border-white/10">
        <div className="flex items-center gap-3 mb-2">
          <div className="relative">
            <div className="w-9 h-9 rounded-full border-2 border-cyan-400 p-0.5 flex items-center justify-center font-bold text-xs bg-slate-800 text-cyan-400 font-mono">
              {user?.username ? user.username.substring(0, 2).toUpperCase() : 'G'}
            </div>
            {isCfVerified && (
              <span className="absolute -bottom-1 -right-1 w-3.5 h-3.5 rounded-full bg-emerald-500 border border-[#080b12]" title="حساب موثق"></span>
            )}
          </div>
          <div className="truncate">
            <div className="text-xs font-bold text-white truncate">
              {user?.display_name || user?.username || 'ضيف'}
            </div>
            <div className="text-[10px] text-slate-400 font-mono flex items-center gap-1">
              <span dir="ltr">CF: {user?.cf_handle || 'غير مربوط'}</span>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between text-[10px] text-slate-400 pt-1.5 border-t border-white/10">
          <span>Elo Rating:</span>
          <span className="text-cyan-400 font-mono font-bold">{user?.duel_rating || 1200}</span>
        </div>
      </div>
    </aside>
  );
}
