import React from 'react';
import { Search, Gamepad2, Bell } from 'lucide-react';

export default function Header({ user, onQuickDuel }) {
  return (
    <div className="flex flex-col sm:flex-row items-center justify-between gap-4 w-full">
      <div>
        <div className="text-xs text-slate-400">مرحباً بك في المنصة،</div>
        <div className="flex items-center gap-2">
          <span className="text-xl font-bold font-gaming text-white tracking-wide">
            {user?.display_name || user?.username || 'ضيف المنصة'}
          </span>
          <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-purple-500/20 text-purple-300 border border-purple-500/40 font-mono">
            {user?.cf_rank_title || 'Unrated'} • Elo {user?.duel_rating || 1200}
          </span>
        </div>
      </div>

      {/* Search Bar & Quick Buttons */}
      <div className="flex items-center gap-3 w-full sm:w-auto">
        <div className="relative flex-1 sm:w-72">
          <input
            type="text"
            placeholder="ابحث عن دويل، بطولة، مسألة..."
            className="w-full bg-[#121124] border border-purple-900/50 rounded-xl px-4 py-2 pr-10 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-cyan-400"
          />
          <Search className="w-4 h-4 text-slate-400 absolute right-3 top-2.5" />
        </div>

        {/* Gamepad Quick Match */}
        <button
          onClick={onQuickDuel}
          title="مبارزة سريعة"
          className="w-9 h-9 rounded-xl bg-purple-900/30 border border-purple-700/40 flex items-center justify-center text-slate-300 hover:text-cyan-400 hover:border-cyan-400 transition-all"
        >
          <Gamepad2 className="w-4 h-4" />
        </button>

        {/* Notifications */}
        <div className="relative">
          <button className="w-9 h-9 rounded-xl bg-purple-900/30 border border-purple-700/40 flex items-center justify-center text-slate-300 hover:text-pink-400 hover:border-pink-400 transition-all">
            <Bell className="w-4 h-4" />
          </button>
          <span className="absolute -top-1 -right-1 w-2.5 h-2.5 bg-pink-500 rounded-full border-2 border-[#080811]"></span>
        </div>

        {/* User Avatar Initials */}
        <div className="w-9 h-9 rounded-xl border border-cyan-400/50 p-0.5 overflow-hidden flex items-center justify-center bg-slate-800 text-cyan-300 font-bold font-mono text-xs">
          {user?.username ? user.username.substring(0, 2).toUpperCase() : 'CF'}
        </div>
      </div>
    </div>
  );
}
