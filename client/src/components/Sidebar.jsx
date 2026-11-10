import React from 'react';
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

  const menuItems = [
    { id: 'duels', label: 'ساحة المبارزات (1v1 Duels)', icon: Swords, badge: 'Live' },
    { id: 'settings', label: 'توثيق Codeforces', icon: Settings, verifiedBadge: isCfVerified },
    { id: 'tournaments', label: 'البطولات (Challonge)', icon: Trophy },
    { id: 'dashboard', label: 'الرئيسية والإحصائيات', icon: LayoutDashboard },
  ];

  return (
    <aside className="w-64 bg-[#0B0A17] border-l border-purple-900/30 flex flex-col justify-between p-4 hidden md:flex shrink-0">
      <div>
        {/* Brand Logo Header */}
        <div className="flex items-center gap-3 px-2 py-3 mb-6 border-b border-purple-900/30">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-cyan-400 via-purple-600 to-pink-500 p-0.5 shadow-lg shadow-purple-500/20">
            <div className="w-full h-full bg-[#0E0C22] rounded-[10px] flex items-center justify-center font-gaming font-black text-cyan-400 text-lg">
              3
            </div>
          </div>
          <div>
            <div className="font-gaming font-black text-xl tracking-wider text-transparent bg-clip-text bg-gradient-to-r from-cyan-400 via-purple-300 to-pink-400">
              3adela
            </div>
            <div className="text-[10px] font-bold text-slate-400 tracking-wider">
              منصة التنافس البرمجي
            </div>
          </div>
        </div>

        {/* Navigation Links */}
        <nav className="space-y-1.5 text-sm font-semibold">
          {menuItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setActiveTab(item.id)}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl transition-all ${
                  isActive
                    ? 'bg-gradient-to-r from-purple-600/30 to-purple-800/10 text-cyan-300 border-r-4 border-cyan-400 shadow-sm'
                    : 'text-slate-400 hover:text-slate-200 hover:bg-purple-950/20'
                }`}
              >
                <Icon className={`w-4 h-4 ${isActive ? 'text-cyan-400' : 'text-slate-400'}`} />
                <span className="text-xs">{item.label}</span>
                
                {item.badge && (
                  <span className="mr-auto px-1.5 py-0.5 rounded text-[10px] bg-pink-500/20 text-pink-300 font-mono font-bold border border-pink-500/30">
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
      <div className="bg-[#121124] p-3 rounded-xl border border-purple-800/40">
        <div className="flex items-center gap-3 mb-2">
          <div className="relative">
            <div className="w-9 h-9 rounded-full border-2 border-cyan-400 p-0.5 flex items-center justify-center font-bold text-xs bg-slate-800 text-cyan-400 font-mono">
              {user?.username ? user.username.substring(0, 2).toUpperCase() : 'G'}
            </div>
            {isCfVerified && (
              <span className="absolute -bottom-1 -right-1 w-3.5 h-3.5 rounded-full bg-emerald-500 border border-[#0B0A17]" title="حساب موثق"></span>
            )}
          </div>
          <div className="truncate">
            <div className="text-xs font-bold text-white truncate">
              {user?.display_name || user?.username || 'ضيف'}
            </div>
            <div className="text-[10px] text-slate-400 font-mono flex items-center gap-1">
              <span>CF: {user?.cf_handle || 'غير مربوط'}</span>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between text-[10px] text-slate-400 pt-1.5 border-t border-purple-900/30">
          <span>Elo Rating:</span>
          <span className="text-cyan-400 font-mono font-bold">{user?.duel_rating || 1200}</span>
        </div>
      </div>
    </aside>
  );
}
