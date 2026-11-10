import React from 'react';
import { Swords, Bookmark, Zap, Shield, Gem, Crown, Skull, Sparkles, ExternalLink } from 'lucide-react';

export default function Dashboard({ user, onStartDuel, onViewTournament }) {
  const quests = [
    { id: 1, title: 'HEADSHOT CHAMPION', desc: 'حقق 50 فوز دويل مباشر', progress: '42 / 50', pct: 84, color: 'cyan', icon: '🎯', time: 'منذ ساعتين' },
    { id: 2, title: 'LOOT HUNTER', desc: 'حل 20 مسألة كودفورس', progress: '13 / 20', pct: 65, color: 'amber', icon: '📦', time: 'منذ 5 ساعات' },
    { id: 3, title: 'TEAM PLAYER', desc: 'العب 5 كونتستات مع تيمك', progress: '3 / 5', pct: 60, color: 'emerald', icon: '🤝', time: 'أمس' },
    { id: 4, title: 'DAILY WARRIOR', desc: 'أنهِ 3 مهام يومية متتالية', progress: '2 / 3', pct: 66, color: 'purple', icon: '⭐', time: 'أمس' },
  ];

  const badges = [
    { title: 'RAPID STRIKE', xp: '+25 XP', icon: Zap, color: 'text-cyan-400 bg-cyan-500/10 border-cyan-400/30' },
    { title: 'SURVIVOR', xp: '+50 XP', icon: Shield, color: 'text-amber-400 bg-amber-500/10 border-amber-400/30' },
    { title: 'TREASURE SEEKER', xp: '+30 XP', icon: Gem, color: 'text-emerald-400 bg-emerald-500/10 border-emerald-400/30' },
    { title: 'MASTER TACTICIAN', xp: '+40 XP', icon: Crown, color: 'text-purple-400 bg-purple-500/10 border-purple-400/30' },
    { title: 'UNSTOPPABLE', xp: '+60 XP', icon: Skull, color: 'text-pink-400 bg-pink-500/10 border-pink-400/30' },
    { title: 'DP WIZARD', xp: '+100 XP', icon: Sparkles, color: 'text-indigo-400 bg-indigo-500/10 border-indigo-400/30' },
  ];

  return (
    <div className="space-y-6">
      {/* ================= HERO ARENA BANNER (NOW PLAYING) ================= */}
      <div className="relative rounded-2xl overflow-hidden border border-purple-800/40 p-6 md:p-8 bg-gradient-to-r from-[#171233] via-[#100D24] to-[#0A0917] shadow-xl">
        <div className="absolute -top-24 -left-24 w-72 h-72 bg-purple-600/20 rounded-full blur-3xl pointer-events-none"></div>
        <div className="absolute -bottom-24 -right-24 w-80 h-80 bg-cyan-500/15 rounded-full blur-3xl pointer-events-none"></div>

        <div className="relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
          {/* Info */}
          <div className="lg:col-span-8 space-y-4">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-cyan-500/10 border border-cyan-400/30 text-cyan-400 text-xs font-semibold">
              <span className="w-2 h-2 rounded-full bg-cyan-400 animate-pulse"></span>
              <span>NOW BATTLING • 1v1 LIVE ARENA</span>
            </div>

            <div>
              <h1 className="text-3xl md:text-5xl font-black font-gaming text-transparent bg-clip-text bg-gradient-to-r from-white via-slate-100 to-purple-300 tracking-wide">
                NEXUS FRONTIER: 3ADELA
              </h1>
              <p className="text-slate-400 text-xs md:text-sm mt-1 max-w-xl">
                مبارزات برمجية مباشرة على مسائل Codeforces الرسمية • حل أسرع، اكسب الريتنج، واصعد في ليدربورد المنصة.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-2">
              <button
                onClick={onStartDuel}
                className="px-6 py-3 rounded-xl bg-gradient-to-r from-cyan-400 via-purple-600 to-pink-500 text-white font-bold text-xs tracking-wider flex items-center gap-2 hover:opacity-95 shadow-lg shadow-purple-500/25 transition-all"
              >
                <Swords className="w-4 h-4" />
                <span>انضم للمبارزة (LAUNCH DUEL)</span>
              </button>
              <button className="px-4 py-3 rounded-xl bg-[#1D1B36] border border-purple-800/60 text-slate-300 font-semibold text-xs hover:border-cyan-400 transition-all flex items-center gap-1.5">
                <Bookmark className="w-3.5 h-3.5" />
                <span>حفظ في القائمة</span>
              </button>
            </div>
          </div>

          {/* Radial Progress Gauge */}
          <div className="lg:col-span-4 bg-[#121124]/90 border border-purple-800/40 rounded-xl p-4 flex flex-col items-center justify-center text-center">
            <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-2">
              Mission Progress • Chapter 3
            </div>

            <div className="relative w-28 h-28 flex items-center justify-center my-1">
              <svg className="w-full h-full -rotate-90" viewBox="0 0 36 36">
                <path
                  className="text-slate-800"
                  strokeWidth="3.5"
                  stroke="currentColor"
                  fill="none"
                  d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                />
                <path
                  className="text-purple-500"
                  strokeWidth="3.5"
                  strokeDasharray="72, 100"
                  strokeLinecap="round"
                  stroke="currentColor"
                  fill="none"
                  d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                />
              </svg>
              <span className="absolute font-gaming font-bold text-xl text-white">72%</span>
            </div>

            <div className="grid grid-cols-2 gap-3 w-full mt-3 text-xs border-t border-purple-900/30 pt-3">
              <div>
                <div className="text-slate-400 text-[10px]">وقت اللعب</div>
                <div className="font-bold text-cyan-400">36h 15m</div>
              </div>
              <div>
                <div className="text-slate-400 text-[10px]">آخر مواجهة</div>
                <div className="font-bold text-pink-400">اليوم</div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* ================= MID SECTION: ACTIVITIES & PLAYER PROFILE ================= */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Column: Recent Activities / Quests (8 Cols) */}
        <div className="lg:col-span-8 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-200 uppercase tracking-wider flex items-center gap-2">
              <span>🎯</span> الأنشطة والمهام اليومية (Daily Quests)
            </h2>
            <span className="text-xs text-purple-400 hover:text-cyan-400 cursor-pointer">عرض الكل</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
            {quests.map((q) => (
              <div key={q.id} className="cyber-card rounded-xl p-3.5 space-y-2">
                <div className="w-8 h-8 rounded-lg bg-cyan-500/10 border border-cyan-400/30 flex items-center justify-center text-cyan-400">
                  {q.icon}
                </div>
                <div className="font-bold text-xs text-white truncate">{q.title}</div>
                <div className="text-[10px] text-slate-400 line-clamp-1">{q.desc}</div>
                <div className="text-xs font-mono font-bold text-cyan-400">{q.progress}</div>
                <div className="w-full bg-slate-800 rounded-full h-1">
                  <div className="bg-cyan-400 h-1 rounded-full" style={{ width: `${q.pct}%` }}></div>
                </div>
                <div className="text-[9px] text-slate-500">{q.time}</div>
              </div>
            ))}
          </div>

          {/* Active Tournament Bar */}
          <div className="cyber-card rounded-xl p-4 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-lg bg-purple-900/40 border border-purple-600/40 flex items-center justify-center text-2xl">
                🏆
              </div>
              <div>
                <div className="text-xs font-bold text-white">3ADELA CAIRO CLASH 2026 (ROUND OF 8)</div>
                <div className="text-[10px] text-slate-400">بطولة خروج المغلوب بنظام Challonge • جارية الآن</div>
                <div className="text-[10px] text-cyan-400 font-mono mt-0.5">Alex The Legend vs Amr Admin</div>
              </div>
            </div>
            <button
              onClick={onViewTournament}
              className="px-3 py-1.5 rounded-lg bg-pink-500/20 text-pink-300 border border-pink-500/40 text-xs font-bold hover:bg-pink-500/30 transition-all flex items-center gap-1"
            >
              <span>شاهد الشجرة</span>
              <ExternalLink className="w-3 h-3" />
            </button>
          </div>
        </div>

        {/* Right Column: Player Profile Card (4 Cols) */}
        <div className="lg:col-span-4 cyber-card rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-purple-900/30 pb-3">
            <span className="text-xs font-bold text-slate-300 uppercase tracking-wider">Player Profile</span>
            <span className="text-[10px] text-purple-400">This Week ▾</span>
          </div>

          <div className="flex items-center gap-4">
            <div className="relative w-16 h-16 rounded-full border-2 border-purple-500 p-0.5 shadow-lg shadow-purple-500/30 flex items-center justify-center">
              <div className="w-full h-full rounded-full bg-gradient-to-br from-indigo-900 via-purple-800 to-black flex items-center justify-center text-2xl">
                🥷
              </div>
              <span className="absolute bottom-0 right-0 w-4 h-4 rounded-full bg-emerald-500 border-2 border-[#0B0A17]"></span>
            </div>
            <div>
              <div className="flex items-center gap-1.5">
                <span className="font-bold text-sm text-white font-gaming">{user?.display_name || 'Alex'}</span>
                <span className="text-cyan-400 text-xs">✔</span>
              </div>
              <div className="text-xs font-semibold text-pink-400">{user?.cf_rank_title || 'Guest'}</div>
              <div className="text-[10px] text-slate-400 font-mono">CF: {user?.cf_handle || '—'} • {user?.country || 'EG'}</div>
            </div>
          </div>

          {/* Quick Stats Grid */}
          <div className="grid grid-cols-4 gap-2 text-center bg-[#131128] p-3 rounded-xl border border-purple-900/40">
            <div>
              <div className="text-[9px] text-slate-400">وقت اللعب</div>
              <div className="font-bold text-xs text-white">128h</div>
            </div>
            <div>
              <div className="text-[9px] text-slate-400">دويلز</div>
              <div className="font-bold text-xs text-cyan-400">47</div>
            </div>
            <div>
              <div className="text-[9px] text-slate-400">أوسمة</div>
              <div className="font-bold text-xs text-pink-400">320</div>
            </div>
            <div>
              <div className="text-[9px] text-slate-400">الريتنج</div>
              <div className="font-bold text-xs text-amber-400">{user?.duel_rating || '-'}</div>
            </div>
          </div>

          {/* Dynamic Wave Chart Graphic */}
          <div className="space-y-1">
            <div className="flex justify-between text-[10px] text-slate-400">
              <span>أداء آخر 7 أيام</span>
              <span className="text-emerald-400">+120 Elo</span>
            </div>
            <div className="h-10 w-full bg-[#131128] rounded-lg p-1 flex items-end gap-1">
              <div className="flex-1 bg-purple-600/40 rounded-t h-[40%]"></div>
              <div className="flex-1 bg-purple-600/60 rounded-t h-[60%]"></div>
              <div className="flex-1 bg-purple-500 rounded-t h-[50%]"></div>
              <div className="flex-1 bg-cyan-400 rounded-t h-[80%]"></div>
              <div className="flex-1 bg-purple-500 rounded-t h-[70%]"></div>
              <div className="flex-1 bg-pink-500 rounded-t h-[95%]"></div>
              <div className="flex-1 bg-cyan-400 rounded-t h-[100%]"></div>
            </div>
          </div>
        </div>
      </div>

      {/* ================= BOTTOM SECTION: RECENT ACHIEVEMENTS BADGES ================= */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-bold text-slate-300 uppercase tracking-wider flex items-center gap-2">
            <span>🎖️</span> أوسمة وإنجازات 3adela المفتوحة (Recent Achievements)
          </h3>
          <span className="text-xs text-purple-400">{badges.length} أوسمة نشطة</span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-3">
          {badges.map((b, i) => {
            const Icon = b.icon;
            return (
              <div
                key={i}
                className="cyber-card rounded-xl p-3 flex flex-col items-center text-center space-y-1 hover:border-cyan-400 transition-all cursor-pointer"
              >
                <div className={`w-10 h-10 rounded-lg flex items-center justify-center text-xl border ${b.color}`}>
                  <Icon className="w-5 h-5" />
                </div>
                <div className="font-bold text-[11px] text-white">{b.title}</div>
                <div className="text-[9px] text-cyan-400 font-bold">{b.xp}</div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
