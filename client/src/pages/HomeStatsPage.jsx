import React, { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Swords,
  LogIn,
  Trophy,
  Flame,
  Coins,
  CheckCircle2,
  Sparkles,
  TrendingUp,
  Award,
  Crown,
  Target,
  BarChart3,
  Sliders,
  Clock,
  RefreshCw,
  AlertCircle,
  Zap,
  Shield,
  Gem,
  Skull,
  Activity
} from 'lucide-react';
import api from '../services/api';

/**
 * Count-up hook for stat numbers (respects prefers-reduced-motion)
 */
function useCountUp(targetValue, durationMs = 700) {
  const [displayValue, setDisplayValue] = useState(0);

  useEffect(() => {
    const target = Number(targetValue) || 0;
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (prefersReduced || target === 0) {
      setDisplayValue(target);
      return;
    }

    let rafId = null;
    const startTime = performance.now();

    const step = (now) => {
      const progress = Math.min(1, (now - startTime) / durationMs);
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplayValue(Math.round(target * eased));
      if (progress < 1) {
        rafId = requestAnimationFrame(step);
      }
    };

    rafId = requestAnimationFrame(step);
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [targetValue, durationMs]);

  return displayValue;
}

/**
 * Color helper for Codeforces rank titles
 */
function getCfRankColor(rankTitle = '') {
  const r = String(rankTitle).toLowerCase();
  if (r.includes('legendary') || r.includes('grandmaster')) return 'text-red-400';
  if (r.includes('master') && !r.includes('candidate')) return 'text-amber-400';
  if (r.includes('candidate')) return 'text-purple-400';
  if (r.includes('expert')) return 'text-blue-400';
  if (r.includes('specialist')) return 'text-cyan-400';
  if (r.includes('pupil')) return 'text-emerald-400';
  if (r.includes('newbie')) return 'text-slate-300';
  return 'text-slate-400';
}

/**
 * Badge icon mapper for earned badges
 */
function getBadgeIcon(code = '') {
  const c = String(code).toUpperCase();
  if (c.includes('RAPID') || c.includes('FIRST')) return Zap;
  if (c.includes('SURVIVOR')) return Shield;
  if (c.includes('TREASURE')) return Gem;
  if (c.includes('MASTER')) return Crown;
  if (c.includes('UNSTOPPABLE')) return Skull;
  return Award;
}

function formatSeconds(secs) {
  const total = Math.max(0, Math.floor(Number(secs) || 0));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export default function HomeStatsPage({ user, onOpenAuth, onGoToDuels, onGoToTournaments }) {
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [avatarError, setAvatarError] = useState(false);
  const [hoveredPoint, setHoveredPoint] = useState(null);
  const [duelRemainingSecs, setDuelRemainingSecs] = useState(null);

  const fetchDashboard = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.get('/dashboard');
      setData(res.data);
    } catch (err) {
      console.error('[Dashboard fetch error]', err);
      const errMsg =
        err.response?.data?.message ||
        (err.message === 'Network Error'
          ? 'تعذر الاتصال بالخادم. يرجى التأكد من تشغيل السيرفر والمحاولة مجدداً.'
          : 'تعذر تحميل بيانات لوحة الإحصائيات. تأكد من اتصالك بالخادم ثم أعد المحاولة.');
      setError(errMsg);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchDashboard();
  }, [user?.id]);

  // Live countdown timer when the user has an active duel
  useEffect(() => {
    const active = data?.activeDuel;
    if (!active) {
      setDuelRemainingSecs(null);
      return;
    }

    const duration = Number(active.duration_seconds) || 900;
    if (!active.start_time) {
      setDuelRemainingSecs(duration);
      return;
    }

    const updateRemaining = () => {
      const startMs = new Date(active.start_time).getTime();
      const elapsed = Math.floor((Date.now() - startMs) / 1000);
      setDuelRemainingSecs(Math.max(0, duration - elapsed));
    };

    updateRemaining();
    const timer = setInterval(updateRemaining, 1000);
    return () => clearInterval(timer);
  }, [data?.activeDuel]);

  const player = data?.player || {};
  const stats = data?.stats || {};
  const eloHistory = data?.eloHistory || [];
  const recentDuels = data?.recentDuels || [];
  const topicStats = data?.topicStats || [];
  const difficultyStats = data?.difficultyStats || [
    { bucket: '800-1200', played: 0, won: 0 },
    { bucket: '1200-1600', played: 0, won: 0 },
    { bucket: '1600-2000', played: 0, won: 0 },
    { bucket: '2000+', played: 0, won: 0 }
  ];
  const quests = data?.quests || [];
  const tournament = data?.tournament || null;
  const leaderboard = data?.leaderboard || { top5: [], myRankRow: null };
  const badges = data?.badges || { recent: [], earnedBadges: 0, totalBadges: 0 };

  // Count-up animated values for Row 3 stat cards
  const animDuelElo = useCountUp(player.duel_rating || 1200);
  const animWinRate = useCountUp(stats.winRate || 0);
  const animCfRating = useCountUp(player.cf_rating || 0);
  const animGlobalRank = useCountUp(stats.globalRank || 1);

  // Compute SVG coordinates for the Elo History chart
  const chartGeometry = useMemo(() => {
    if (!eloHistory || eloHistory.length === 0) return null;

    const width = 640;
    const height = 200;
    const padX = 28;
    const padY = 26;
    const usableW = width - padX * 2;
    const usableH = height - padY * 2;

    const values = eloHistory.map((d) => Number(d.new_rating) || 1200);
    const minVal = Math.min(...values);
    const maxVal = Math.max(...values);
    const span = Math.max(40, maxVal - minVal);
    const low = minVal - span * 0.15;
    const high = maxVal + span * 0.15;

    const points = eloHistory.map((d, i) => {
      const x =
        eloHistory.length === 1
          ? width / 2
          : padX + (i / (eloHistory.length - 1)) * usableW;
      const y =
        padY + usableH - ((Number(d.new_rating) - low) / (high - low)) * usableH;
      return {
        x,
        y,
        rating: Number(d.new_rating),
        delta: Number(d.change_delta) || 0,
        date: d.created_at
          ? new Date(d.created_at).toLocaleDateString('ar-EG', {
              month: 'short',
              day: 'numeric'
            })
          : `#${i + 1}`
      };
    });

    const linePath = points
      .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
      .join(' ');

    const first = points[0];
    const last = points[points.length - 1];
    const areaPath = `${linePath} L ${last.x.toFixed(1)} ${(height - padY).toFixed(
      1
    )} L ${first.x.toFixed(1)} ${(height - padY).toFixed(1)} Z`;

    return { width, height, padX, padY, points, linePath, areaPath, minVal, maxVal };
  }, [eloHistory]);

  // Skeleton loader state
  if (loading) {
    return (
      <div className="home-grid" aria-busy="true" aria-label="جاري تحميل البيانات">
        <div className="dash-card home-col-12 h-24 home-skeleton" />
        <div className="dash-card home-col-8 h-48 home-skeleton" />
        <div className="dash-card home-col-4 h-48 home-skeleton" />
        <div className="home-stats-row">
          <div className="dash-card h-28 home-skeleton" />
          <div className="dash-card h-28 home-skeleton" />
          <div className="dash-card h-28 home-skeleton" />
          <div className="dash-card h-28 home-skeleton" />
        </div>
        <div className="dash-card home-col-8 h-64 home-skeleton" />
        <div className="dash-card home-col-4 h-64 home-skeleton" />
        <div className="dash-card home-col-4 h-56 home-skeleton" />
        <div className="dash-card home-col-4 h-56 home-skeleton" />
        <div className="dash-card home-col-4 h-56 home-skeleton" />
      </div>
    );
  }

  // Error state with Retry button
  if (error) {
    return (
      <div className="dash-card text-center py-12 px-6 space-y-4 max-w-xl mx-auto mt-8">
        <div className="w-12 h-12 rounded-2xl bg-red-500/15 border border-red-500/30 text-red-400 flex items-center justify-center mx-auto">
          <AlertCircle className="w-6 h-6" />
        </div>
        <div className="space-y-1">
          <h2 className="text-base font-bold text-white">تعذر تحميل لوحة الإحصائيات</h2>
          <p className="text-xs text-slate-400 leading-relaxed">{error}</p>
        </div>
        <button onClick={fetchDashboard} className="glow-btn mx-auto">
          <RefreshCw className="w-4 h-4" />
          <span>إعادة المحاولة</span>
        </button>
      </div>
    );
  }

  const initials = (player.display_name || player.username || '3A')
    .trim()
    .slice(0, 2)
    .toUpperCase();

  const xpTarget = Math.max(1, Number(player.nextLevelXp) || 500);
  const xpCurrent = Number(player.xp) || 0;
  const xpPct = Math.min(100, Math.max(0, Math.round((xpCurrent / xpTarget) * 100)));

  return (
    <div className="home-grid home-fade">
      {/* =====================================================================
          ROW 1: PLAYER BAR (Full Width)
         ===================================================================== */}
      <div className="dash-card home-col-12 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4">
        {data?.isGuest || !player.username ? (
          <div className="flex flex-col md:flex-row items-center justify-between gap-4 w-full">
            <div className="flex items-center gap-4">
              <div className="relative w-14 h-14 rounded-full border-2 border-cyan-400/50 p-0.5 bg-slate-900 shadow-[0_0_20px_rgba(34,211,238,0.2)] flex items-center justify-center shrink-0">
                <Shield className="w-7 h-7 text-cyan-400" />
              </div>
              <div>
                <div className="flex items-center gap-2.5">
                  <h1 className="text-lg sm:text-xl font-extrabold text-white tracking-tight">
                    مرحباً بك في ساحة عديلة
                  </h1>
                  <span className="px-2.5 py-0.5 rounded-full text-[11px] font-mono font-bold bg-slate-800 text-cyan-300 border border-cyan-500/30">
                    وضع الزائر (GUEST)
                  </span>
                </div>
                <p className="text-xs text-slate-400 mt-1">
                  سجّل دخولك أو أنشئ حساباً لبدء مبارزات البرمجة التنافسية وتتبع نقاط الـ Elo وإنجازاتك.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-3 shrink-0">
              <button
                onClick={() => (onOpenAuth ? onOpenAuth() : navigate('/login'))}
                className="glow-btn glow-btn--sm"
              >
                <LogIn className="w-4 h-4" />
                <span>تسجيل الدخول</span>
              </button>
              <button
                onClick={() => navigate('/signup')}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold border border-white/10 transition-all shadow-sm"
              >
                إنشاء حساب جديد
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* Right: Avatar + Display Name + Level Badge */}
            <div className="flex items-center gap-4">
              <div className="relative w-14 h-14 rounded-full border-2 border-cyan-400 p-0.5 bg-slate-900 shadow-[0_0_20px_rgba(34,211,238,0.28)] flex items-center justify-center shrink-0 overflow-hidden">
                {player.avatar_url &&
                !avatarError &&
                !player.avatar_url.includes('default_warrior.png') ? (
                  <img
                    src={player.avatar_url}
                    alt={player.display_name}
                    onError={() => setAvatarError(true)}
                    className="w-full h-full rounded-full object-cover"
                  />
                ) : (
                  <span className="font-mono font-extrabold text-base text-cyan-300">
                    {initials}
                  </span>
                )}
              </div>

              <div>
                <div className="flex flex-wrap items-center gap-2.5">
                  <h1 className="text-lg sm:text-xl font-extrabold text-white tracking-tight">
                    {player.display_name}
                  </h1>
                  <span
                    dir="ltr"
                    className="px-2.5 py-0.5 rounded-full text-[11px] font-mono font-bold bg-cyan-500/15 text-cyan-300 border border-cyan-400/35 shadow-[0_0_12px_rgba(34,211,238,0.2)]"
                  >
                    LVL {player.level || 1}
                  </span>
                </div>
                <div className="text-xs text-slate-400 font-mono mt-0.5 flex items-center gap-2">
                  <span dir="ltr">@{player.username}</span>
                  {player.cf_handle && (
                    <>
                      <span>•</span>
                      <span dir="ltr" className="text-cyan-400">
                        CF: {player.cf_handle}
                      </span>
                    </>
                  )}
                </div>
              </div>
            </div>

            {/* Center: XP Progress Bar */}
            <div className="w-full lg:max-w-md space-y-1.5">
              <div className="flex items-center justify-between text-[11px] font-mono">
                <span className="text-slate-400 uppercase tracking-wider">XP PROGRESS</span>
                <span dir="ltr" className="text-cyan-300 font-bold">
                  {xpCurrent.toLocaleString()} / {xpTarget.toLocaleString()} XP
                </span>
              </div>
              <div className="w-full h-2.5 rounded-full bg-[#06080d]/90 border border-white/10 overflow-hidden p-0.5">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-cyan-400 via-sky-400 to-blue-500 transition-all duration-500"
                  style={{ width: `${xpPct}%` }}
                />
              </div>
            </div>

            {/* Left: Coins & Streak Pills */}
            <div className="flex items-center gap-3 self-end lg:self-center">
              <div className="px-3.5 py-2 rounded-xl bg-[#06080d]/80 border border-amber-400/25 flex items-center gap-2">
                <Coins className="w-4 h-4 text-amber-400 shrink-0" />
                <div className="text-right">
                  <div className="text-[9px] text-slate-400 font-mono uppercase">COINS</div>
                  <div dir="ltr" className="text-xs font-mono font-extrabold text-amber-300">
                    {(player.coins || 0).toLocaleString()}
                  </div>
                </div>
              </div>

              <div className="px-3.5 py-2 rounded-xl bg-[#06080d]/80 border border-orange-500/25 flex items-center gap-2">
                <Flame className="w-4 h-4 text-orange-400 shrink-0" />
                <div className="text-right">
                  <div className="text-[9px] text-slate-400 font-mono uppercase">STREAK</div>
                  <div className="text-xs font-mono font-extrabold text-orange-300">
                    {player.streak_days || 0} يوم
                  </div>
                </div>
              </div>
            </div>
          </>
        )}
      </div>

      {/* =====================================================================
          ROW 3: 4 EQUAL STAT CARDS + EXTRAS STRIP
         ===================================================================== */}
      <div className="home-stats-row">
        {/* Stat 1: Duel Elo */}
        <div className="dash-card flex flex-col justify-between">
          <div className="dash-card-title !mb-2">
            <Swords className="w-3.5 h-3.5 text-cyan-400" />
            <span>DUEL ELO</span>
          </div>
          <div dir="ltr" className="text-3xl font-mono font-extrabold text-cyan-300 tracking-tight text-right">
            {animDuelElo}
          </div>
          <div dir="ltr" className="text-[11px] font-mono text-slate-400 mt-1 text-right">
            Peak: <span className="text-slate-200 font-semibold">{player.peak_duel_rating || 1200}</span>
          </div>
        </div>

        {/* Stat 2: Win Rate */}
        <div className="dash-card flex flex-col justify-between">
          <div className="dash-card-title !mb-2">
            <TrendingUp className="w-3.5 h-3.5 text-emerald-400" />
            <span>WIN RATE</span>
          </div>
          <div dir="ltr" className="text-3xl font-mono font-extrabold text-emerald-300 tracking-tight text-right">
            {animWinRate}%
          </div>
          <div dir="ltr" className="text-[11px] font-mono text-slate-400 mt-1 text-right">
            <span className="text-emerald-400 font-bold">{stats.wins || 0}W</span> /{' '}
            <span className="text-red-400 font-bold">{stats.losses || 0}L</span>
            {stats.draws > 0 ? ` / ${stats.draws}D` : ''}
          </div>
        </div>

        {/* Stat 3: Codeforces Rating */}
        <div className="dash-card flex flex-col justify-between">
          <div className="dash-card-title !mb-2">
            <BarChart3 className="w-3.5 h-3.5 text-sky-400" />
            <span>CODEFORCES RATING</span>
          </div>
          <div dir="ltr" className="text-3xl font-mono font-extrabold text-white tracking-tight text-right">
            {player.cf_rating ? animCfRating : '—'}
          </div>
          <div
            dir="ltr"
            className={`text-[11px] font-mono font-bold mt-1 text-right ${getCfRankColor(
              player.cf_rank_title
            )}`}
          >
            {player.cf_rank_title || 'Unrated'}
          </div>
        </div>

        {/* Stat 4: Global Rank */}
        <div className="dash-card flex flex-col justify-between">
          <div className="dash-card-title !mb-2">
            <Crown className="w-3.5 h-3.5 text-amber-400" />
            <span>GLOBAL RANK</span>
          </div>
          <div dir="ltr" className="text-3xl font-mono font-extrabold text-amber-300 tracking-tight text-right">
            {stats.globalRank === '-' || data?.isGuest ? '-' : `#${animGlobalRank}`}
          </div>
          <div className="text-[11px] font-mono text-slate-400 mt-1">
            ترتيبك العام في المنصة
          </div>
        </div>
      </div>

      {/* Stat-related extras strip under Row 3 */}
      <div className="dash-card home-col-12 !py-3 flex flex-wrap items-center justify-around gap-4 text-xs">
        <div className="flex items-center gap-2">
          <span className="text-slate-400">إجمالي المبارزات المكتملة:</span>
          <span dir="ltr" className="font-mono font-bold text-white px-2.5 py-0.5 rounded-lg bg-[#06080d]/80 border border-white/10">
            {stats.totalDuels || 0}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-slate-400">السلسلة الحالية (Current Streak):</span>
          <span dir="ltr" className="font-mono font-bold text-cyan-300 px-2.5 py-0.5 rounded-lg bg-cyan-500/10 border border-cyan-400/25">
            {stats.currentWinStreak || 0}W
          </span>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-slate-400">أفضل سلسلة فوز (Best Streak):</span>
          <span dir="ltr" className="font-mono font-bold text-emerald-300 px-2.5 py-0.5 rounded-lg bg-emerald-500/10 border border-emerald-400/25">
            {stats.bestWinStreak || 0}W
          </span>
        </div>
        {stats.fastestSolveSeconds !== null && stats.fastestSolveSeconds !== undefined && (
          <div className="flex items-center gap-2">
            <span className="text-slate-400">أسرع حل (Fastest Solve):</span>
            <span dir="ltr" className="font-mono font-bold text-amber-300 px-2.5 py-0.5 rounded-lg bg-amber-500/10 border border-amber-400/25">
              {formatSeconds(stats.fastestSolveSeconds)}
            </span>
          </div>
        )}
      </div>

      {/* =====================================================================
          ROW 4: ELO CHART (~2/3) + TOURNAMENT CARD (~1/3)
         ===================================================================== */}
      <div className="dash-card home-col-8 flex flex-col justify-between">
        <div className="flex items-center justify-between mb-2">
          <div className="dash-card-title !mb-0">
            <Activity className="w-3.5 h-3.5 text-cyan-400" />
            <span>ELO RATING HISTORY (LAST 20)</span>
          </div>
          {eloHistory.length > 0 && (
            <span dir="ltr" className="text-xs font-mono font-bold text-cyan-300">
              Latest: {eloHistory[eloHistory.length - 1].new_rating} Elo
            </span>
          )}
        </div>

        {!chartGeometry ? (
          <div className="flex-1 min-h-[180px] rounded-2xl bg-[#06080d]/60 border border-white/5 flex flex-col items-center justify-center p-6 text-center space-y-2">
            <TrendingUp className="w-7 h-7 text-cyan-400/60" />
            <div className="text-xs font-bold text-slate-200">
              لا يوجد سجل تطور Elo حتى الآن
            </div>
            <p className="text-[11px] text-slate-400 max-w-sm">
              العب أول مبارزة مُصنّفة (Ranked Duel) لك ليظهر منحنى تطور نقاط الـ Elo الخاص بك هنا!
            </p>
          </div>
        ) : (
          <div className="relative w-full pt-2">
            {hoveredPoint && (
              <div
                dir="ltr"
                className="absolute top-0 left-4 z-10 px-3 py-1.5 rounded-xl bg-[#06080d]/95 border border-cyan-400/40 text-[11px] font-mono text-white shadow-lg flex items-center gap-2"
              >
                <span className="font-bold text-cyan-300">{hoveredPoint.rating} Elo</span>
                <span
                  className={
                    hoveredPoint.delta >= 0 ? 'text-emerald-400 font-bold' : 'text-red-400 font-bold'
                  }
                >
                  ({hoveredPoint.delta >= 0 ? `+${hoveredPoint.delta}` : hoveredPoint.delta})
                </span>
                <span className="text-slate-400">{hoveredPoint.date}</span>
              </div>
            )}

            <svg
              viewBox={`0 0 ${chartGeometry.width} ${chartGeometry.height}`}
              className="w-full h-48 overflow-visible"
            >
              <defs>
                <linearGradient id="eloAreaGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#22d3ee" stopOpacity="0.32" />
                  <stop offset="100%" stopColor="#22d3ee" stopOpacity="0.0" />
                </linearGradient>
              </defs>

              {/* Horizontal reference grid lines */}
              {[0.2, 0.5, 0.8].map((ratio, idx) => {
                const y = chartGeometry.padY + ratio * (chartGeometry.height - chartGeometry.padY * 2);
                return (
                  <line
                    key={idx}
                    x1={chartGeometry.padX}
                    y1={y}
                    x2={chartGeometry.width - chartGeometry.padX}
                    y2={y}
                    stroke="rgba(255,255,255,0.06)"
                    strokeDasharray="4 4"
                  />
                );
              })}

              {/* Area fill */}
              <path d={chartGeometry.areaPath} fill="url(#eloAreaGrad)" />

              {/* Line stroke */}
              <path
                d={chartGeometry.linePath}
                fill="none"
                stroke="#22d3ee"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />

              {/* Points */}
              {chartGeometry.points.map((pt, i) => {
                const isLast = i === chartGeometry.points.length - 1;
                return (
                  <g
                    key={i}
                    className="cursor-pointer"
                    onMouseEnter={() => setHoveredPoint(pt)}
                    onMouseLeave={() => setHoveredPoint(null)}
                  >
                    {isLast && (
                      <circle
                        cx={pt.x}
                        cy={pt.y}
                        r="9"
                        fill="rgba(34, 211, 238, 0.22)"
                      />
                    )}
                    <circle
                      cx={pt.x}
                      cy={pt.y}
                      r={isLast ? 5 : 3.5}
                      fill={isLast ? '#67e8f9' : '#0a0e1a'}
                      stroke="#22d3ee"
                      strokeWidth="2"
                    />
                  </g>
                );
              })}
            </svg>
          </div>
        )}
      </div>

      {/* TOURNAMENT CARD (~1/3) */}
      <div className="dash-card home-col-4 flex flex-col justify-between">
        <div>
          <div className="dash-card-title">
            <Trophy className="w-3.5 h-3.5 text-amber-400" />
            <span>TOURNAMENT SPOTLIGHT</span>
          </div>

          {!tournament ? (
            <div className="py-10 text-center text-xs text-slate-400 space-y-2">
              <div className="font-semibold text-slate-300">لا توجد بطولات مفتوحة حالياً</div>
              <div className="text-[11px] text-slate-500">
                ترقب البطولات الأسبوعية القادمة بنظام خروج المغلوب.
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="p-3.5 rounded-2xl bg-[#06080d]/75 border border-white/10 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[10px] font-mono font-bold border ${
                      tournament.status === 'in_progress'
                        ? 'bg-emerald-500/15 text-emerald-300 border-emerald-400/35'
                        : 'bg-cyan-500/15 text-cyan-300 border-cyan-400/35'
                    }`}
                  >
                    {tournament.status === 'in_progress' ? 'جارية الآن (LIVE)' : 'التسجيل مفتوح'}
                  </span>

                  <span dir="ltr" className="text-[11px] font-mono text-slate-400">
                    {tournament.participant_count} / {tournament.field_size} Players
                  </span>
                </div>

                <h3 className="text-sm font-extrabold text-white">{tournament.name}</h3>

                <div className="flex items-center justify-between text-[11px] pt-1 border-t border-white/5">
                  <span className="text-slate-400">حالتك في البطولة:</span>
                  <span
                    className={`font-mono font-bold ${
                      tournament.myStatus ? 'text-cyan-300' : 'text-slate-500'
                    }`}
                  >
                    {tournament.myStatus ? tournament.myStatus.toUpperCase() : 'غير مسجل'}
                  </span>
                </div>
              </div>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={() => onGoToTournaments && onGoToTournaments()}
          className="ghost-btn w-full mt-4"
        >
          <Trophy className="w-3.5 h-3.5" />
          <span>استعراض البطولات</span>
        </button>
      </div>

      {/* =====================================================================
          ROW 5: RECENT DUELS (1/3) + TOPICS (1/3) + DIFFICULTY (1/3)
         ===================================================================== */}
      {/* Recent Duels */}
      <div className="dash-card home-col-4 flex flex-col justify-between">
        <div>
          <div className="dash-card-title">
            <Swords className="w-3.5 h-3.5 text-cyan-400" />
            <span>RECENT DUELS</span>
          </div>

          {recentDuels.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-400">
              لم تخض أي مبارزات مكتملة بعد.
            </div>
          ) : (
            <div className="space-y-2">
              {recentDuels.map((d) => {
                const isWin = d.result === 'win';
                const isDraw = d.result === 'draw';
                const delta = Number(d.rating_delta) || 0;
                return (
                  <div
                    key={d.id}
                    className="p-2.5 rounded-xl bg-[#06080d]/75 border border-white/5 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0 flex items-center gap-2.5">
                      <div className="w-7 h-7 rounded-full bg-slate-800 border border-white/15 flex items-center justify-center font-mono font-bold text-[10px] text-cyan-300 relative overflow-hidden shrink-0">
                        {d.opponent_avatar_url && !String(d.opponent_avatar_url).includes('default_warrior.png') && (
                          <img
                            src={d.opponent_avatar_url}
                            alt={d.opponent_display_name || 'Opponent'}
                            className="w-full h-full rounded-full object-cover absolute inset-0 z-10"
                            onError={(e) => { e.currentTarget.style.display = 'none'; }}
                          />
                        )}
                        <span>{(d.opponent_display_name || 'O').slice(0, 2).toUpperCase()}</span>
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold border ${
                              isWin
                                ? 'bg-emerald-500/15 text-emerald-300 border-emerald-400/35'
                                : isDraw
                                ? 'bg-sky-500/15 text-sky-300 border-sky-400/35'
                                : 'bg-red-500/15 text-red-300 border-red-400/35'
                            }`}
                          >
                            {isWin ? 'WIN' : isDraw ? 'DRAW' : 'LOSS'}
                          </span>
                          <span className="font-bold text-white truncate">
                            ضد {d.opponent_display_name}
                          </span>
                        </div>
                        <div className="text-[10px] text-slate-400 font-mono truncate mt-1">
                          {d.problem_name} ({d.problem_rating})
                        </div>
                      </div>
                    </div>

                    <div
                      dir="ltr"
                      className={`font-mono font-extrabold text-xs shrink-0 ${
                        delta > 0
                          ? 'text-emerald-400'
                          : delta < 0
                          ? 'text-red-400'
                          : 'text-slate-400'
                      }`}
                    >
                      {delta > 0 ? `+${delta}` : delta}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Topic Stats */}
      <div className="dash-card home-col-4 flex flex-col justify-between">
        <div>
          <div className="dash-card-title">
            <BarChart3 className="w-3.5 h-3.5 text-cyan-400" />
            <span>TOPICS WIN RATE</span>
          </div>

          {topicStats.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-400">
              لا توجد إحصائيات مواضيع بعد.
            </div>
          ) : (
            <div className="space-y-3">
              {topicStats.map((t) => {
                const wr = t.played > 0 ? Math.round((t.won / t.played) * 100) : 0;
                return (
                  <div key={t.tag} className="space-y-1">
                    <div className="flex items-center justify-between text-xs font-mono">
                      <span dir="ltr" className="text-slate-200 font-semibold">
                        #{t.tag}
                      </span>
                      <span dir="ltr" className="text-[11px] text-cyan-300">
                        {wr}% ({t.won}/{t.played})
                      </span>
                    </div>
                    <div className="w-full h-2 rounded-full bg-[#06080d]/90 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-cyan-400 to-blue-500"
                        style={{ width: `${wr}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Difficulty Stats */}
      <div className="dash-card home-col-4 flex flex-col justify-between">
        <div>
          <div className="dash-card-title">
            <Sliders className="w-3.5 h-3.5 text-cyan-400" />
            <span>DIFFICULTY BUCKETS</span>
          </div>

          <div className="space-y-3.5">
            {difficultyStats.map((b) => {
              const wr = b.played > 0 ? Math.round((b.won / b.played) * 100) : 0;
              return (
                <div key={b.bucket} className="space-y-1">
                  <div className="flex items-center justify-between text-xs font-mono">
                    <span dir="ltr" className="text-slate-200 font-bold">
                      {b.bucket}
                    </span>
                    <span dir="ltr" className="text-[11px] text-slate-400">
                      <strong className="text-cyan-300">{wr}%</strong> ({b.won}/{b.played})
                    </span>
                  </div>
                  <div className="w-full h-2 rounded-full bg-[#06080d]/90 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-sky-400 to-cyan-300"
                      style={{ width: `${wr}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* =====================================================================
          ROW 6: TOP 5 LEADERBOARD (1/2) + BADGES (1/2)
         ===================================================================== */}
      {/* Top 5 Leaderboard */}
      <div className="dash-card home-col-6 flex flex-col justify-between">
        <div>
          <div className="dash-card-title">
            <Crown className="w-3.5 h-3.5 text-amber-400" />
            <span>TOP 5 DUEL LEADERBOARD</span>
          </div>

          <div className="space-y-2">
            {leaderboard.top5?.map((row) => (
              <div
                key={row.id}
                className={`px-3.5 py-2.5 rounded-xl border flex items-center justify-between text-xs transition-colors ${
                  row.isMe
                    ? 'bg-cyan-500/15 border-cyan-400/50 shadow-[0_0_16px_rgba(34,211,238,0.15)]'
                    : 'bg-[#06080d]/70 border-white/5'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    dir="ltr"
                    className={`w-6 h-6 rounded-lg font-mono font-extrabold text-[11px] flex items-center justify-center shrink-0 ${
                      row.rank === 1
                        ? 'bg-amber-400/20 text-amber-300 border border-amber-400/40'
                        : row.rank === 2
                        ? 'bg-slate-300/20 text-slate-200 border border-slate-300/40'
                        : row.rank === 3
                        ? 'bg-orange-400/20 text-orange-300 border border-orange-400/40'
                        : 'bg-slate-800 text-slate-400'
                    }`}
                  >
                    #{row.rank}
                  </span>
                  <div className="w-7 h-7 rounded-full bg-slate-800 border border-cyan-400/40 flex items-center justify-center font-mono font-bold text-[10px] text-cyan-300 relative overflow-hidden shrink-0">
                    {row.avatar_url && !String(row.avatar_url).includes('default_warrior.png') && (
                      <img
                        src={row.avatar_url}
                        alt={row.display_name || 'Player'}
                        className="w-full h-full rounded-full object-cover absolute inset-0 z-10"
                        onError={(e) => { e.currentTarget.style.display = 'none'; }}
                      />
                    )}
                    <span>{(row.display_name || 'U').slice(0, 2).toUpperCase()}</span>
                  </div>
                  <div className="truncate">
                    <span className="font-bold text-white">{row.display_name}</span>
                    {row.isMe && (
                      <span className="mr-2 px-1.5 py-0.5 rounded bg-cyan-400/20 text-cyan-300 text-[10px] font-mono">
                        أنت
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-3 shrink-0 font-mono">
                  <span dir="ltr" className="text-[10px] text-slate-400">
                    LVL {row.level}
                  </span>
                  <span dir="ltr" className="font-extrabold text-cyan-300">
                    {row.duel_rating} Elo
                  </span>
                </div>
              </div>
            ))}

            {leaderboard.myRankRow && (
              <div className="pt-2 mt-2 border-t border-dashed border-white/10">
                <div className="px-3.5 py-2.5 rounded-xl bg-cyan-500/15 border border-cyan-400/50 flex items-center justify-between text-xs">
                  <div className="flex items-center gap-3">
                    <span
                      dir="ltr"
                      className="px-2 py-0.5 rounded-lg bg-cyan-500/20 text-cyan-300 font-mono font-extrabold text-[11px]"
                    >
                      #{leaderboard.myRankRow.rank}
                    </span>
                    <div className="w-7 h-7 rounded-full bg-slate-800 border border-cyan-400/50 flex items-center justify-center font-mono font-bold text-[10px] text-cyan-300 relative overflow-hidden shrink-0">
                      {leaderboard.myRankRow.avatar_url && !String(leaderboard.myRankRow.avatar_url).includes('default_warrior.png') && (
                        <img
                          src={leaderboard.myRankRow.avatar_url}
                          alt={leaderboard.myRankRow.display_name || 'You'}
                          className="w-full h-full rounded-full object-cover absolute inset-0 z-10"
                          onError={(e) => { e.currentTarget.style.display = 'none'; }}
                        />
                      )}
                      <span>{(leaderboard.myRankRow.display_name || 'U').slice(0, 2).toUpperCase()}</span>
                    </div>
                    <span className="font-bold text-white">
                      {leaderboard.myRankRow.display_name} (أنت)
                    </span>
                  </div>
                  <div className="flex items-center gap-3 font-mono">
                    <span dir="ltr" className="text-[10px] text-slate-300">
                      LVL {leaderboard.myRankRow.level}
                    </span>
                    <span dir="ltr" className="font-extrabold text-cyan-300">
                      {leaderboard.myRankRow.duel_rating} Elo
                    </span>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Badges Card */}
      <div className="dash-card home-col-6 flex flex-col justify-between">
        <div>
          <div className="dash-card-title justify-between">
            <span className="flex items-center gap-2">
              <Award className="w-3.5 h-3.5 text-cyan-400" />
              <span>RECENT BADGES</span>
            </span>
            <span dir="ltr" className="text-[11px] font-mono text-cyan-300 font-bold">
              Earned {badges.earnedBadges || 0} / {badges.totalBadges || 0}
            </span>
          </div>

          {!badges.recent || badges.recent.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-400 space-y-1">
              <div className="font-semibold text-slate-300">لم تفتح أي أوسمة بعد</div>
              <div className="text-[11px] text-slate-500">
                فز بأول دويل أو أكمل المهام اليومية لفتح أوسمتك الأولى!
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {badges.recent.map((b) => {
                const Icon = getBadgeIcon(b.code);
                return (
                  <div
                    key={b.id}
                    className="p-3.5 rounded-2xl bg-[#06080d]/75 border border-white/10 hover:border-cyan-400/35 transition-colors flex flex-col items-center text-center gap-2"
                  >
                    <div className="w-11 h-11 rounded-xl bg-cyan-500/15 border border-cyan-400/30 text-cyan-300 flex items-center justify-center shadow-[0_0_16px_rgba(34,211,238,0.18)]">
                      <Icon className="w-5 h-5" />
                    </div>
                    <div className="font-bold text-xs text-white">{b.name}</div>
                    <div className="text-[10px] text-slate-400 line-clamp-2 leading-relaxed">
                      {b.description}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

