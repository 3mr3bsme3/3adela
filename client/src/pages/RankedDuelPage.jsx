import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Flame, Shield, Trophy, Clock, Zap, Star, Users, ChevronRight, X, Check, Loader2, Award, TrendingUp, AlertCircle, ExternalLink, Flag, RefreshCw, Eye } from 'lucide-react';
import api from '../services/api';
import socket from '../services/socket';
import CfVerificationPrompt from '../components/CfVerificationPrompt';
import CopyButton from '../components/CopyButton';
import FairPlayPanel from '../components/FairPlayPanel';

// ---- Medal Component ----
function MedalBadge({ rank }) {
  if (rank === 1) return (
    <span className="inline-flex items-center justify-center w-8 h-8 rounded-full bg-amber-500/20 border border-amber-500/50 text-amber-400 font-black text-sm shadow-[0_0_10px_rgba(245,158,11,0.4)]">
      1
    </span>
  );
  if (rank === 2) return (
    <span className="inline-flex items-center justify-center w-8 h-8 rounded-full bg-slate-400/20 border border-slate-400/50 text-slate-300 font-black text-sm shadow-[0_0_6px_rgba(148,163,184,0.3)]">
      2
    </span>
  );
  if (rank === 3) return (
    <span className="inline-flex items-center justify-center w-8 h-8 rounded-full bg-orange-700/20 border border-orange-600/50 text-orange-400 font-black text-sm">
      3
    </span>
  );
  return <span className="inline-flex items-center justify-center w-8 h-8 text-slate-500 font-mono text-sm">{rank}</span>;
}

// ---- Rank Badge by points ----
function RankTier({ points }) {
  if (points >= 2000) return <span className="px-2 py-0.5 rounded text-xs font-bold bg-amber-500/20 text-amber-400 border border-amber-500/40">مرتبة ماسية</span>;
  if (points >= 1200) return <span className="px-2 py-0.5 rounded text-xs font-bold bg-violet-500/20 text-violet-400 border border-violet-500/40">مرتبة ذهبية</span>;
  if (points >= 600)  return <span className="px-2 py-0.5 rounded text-xs font-bold bg-sky-500/20 text-sky-400 border border-sky-500/40">مرتبة فضية</span>;
  if (points >= 200)  return <span className="px-2 py-0.5 rounded text-xs font-bold bg-emerald-500/20 text-emerald-400 border border-emerald-500/40">مرتبة برونزية</span>;
  if (points > 0)     return <span className="px-2 py-0.5 rounded text-xs font-bold bg-slate-600/40 text-slate-300 border border-slate-500/40">مبتدئ</span>;
  return <span className="px-2 py-0.5 rounded text-xs font-bold bg-slate-700/40 text-slate-500 border border-slate-600/40">غير مصنف</span>;
}

// ---- Countdown Timer ----
function CountdownTimer({ startTime, durationMinutes }) {
  const [timeLeft, setTimeLeft] = useState(null);

  useEffect(() => {
    if (!startTime) return;
    const endMs = new Date(startTime).getTime() + durationMinutes * 60 * 1000;

    const tick = () => {
      const remaining = Math.max(0, endMs - Date.now());
      setTimeLeft(remaining);
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [startTime, durationMinutes]);

  if (timeLeft === null) return null;
  const mins = Math.floor(timeLeft / 60000);
  const secs = Math.floor((timeLeft % 60000) / 1000);
  const pct = timeLeft / (durationMinutes * 60 * 1000) * 100;
  const isUrgent = timeLeft < 5 * 60 * 1000;

  return (
    <div className="flex flex-col items-center gap-1">
      <div className={`text-3xl font-mono font-black tabular-nums ${isUrgent ? 'text-rose-400 animate-pulse' : 'text-cyan-400'}`}>
        {String(mins).padStart(2, '0')}:{String(secs).padStart(2, '0')}
      </div>
      <div className="w-full h-1.5 rounded-full bg-slate-700 overflow-hidden">
        <div
          className={`h-full rounded-full transition-all duration-1000 ${isUrgent ? 'bg-rose-500' : 'bg-cyan-500'}`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

// ========== MAIN PAGE ==========
export default function RankedDuelPage({ user, onRequireLogin, onRequireVerification }) {
  const [tab, setTab] = useState('lobby'); // 'lobby' | 'match' | 'leaderboard'
  const [phase, setPhase] = useState('idle'); // 'idle' | 'searching' | 'found' | 'in_match' | 'result'

  const isCfVerified = Boolean(user?.cf_verified && user?.cf_handle);

  const [myStats, setMyStats] = useState(null);
  const [leaderboard, setLeaderboard] = useState([]);
  const [loadingLb, setLoadingLb] = useState(false);

  const [searchStatus, setSearchStatus] = useState('');
  const [activeDuel, setActiveDuel] = useState(null);
  const [matchResult, setMatchResult] = useState(null);
  const [rankedFpAlert, setRankedFpAlert] = useState(null);

  const socketRef = useRef(socket);
  const searchTimerRef = useRef(null);
  const [searchSeconds, setSearchSeconds] = useState(0);

  // ---- Auth guard ----
  useEffect(() => {
    if (!user && !localStorage.getItem('token')) onRequireLogin?.();
  }, [user]);

  // ---- Fetch my stats ----
  const fetchMyStats = useCallback(async () => {
    if (!user?.id) return;
    try {
      const res = await api.get('/ranked/me');
      if (res.data) setMyStats(res.data);
    } catch (e) {}
  }, [user?.id]);

  // ---- Fetch leaderboard ----
  const fetchLeaderboard = useCallback(async () => {
    setLoadingLb(true);
    try {
      const res = await api.get('/ranked/leaderboard');
      if (res.data) {
        setLeaderboard(res.data.leaderboard || []);
      }
    } catch (e) {}
    setLoadingLb(false);
  }, []);

  // ---- Check active duel on mount ----
  useEffect(() => {
    if (!user?.id) return;
    fetchMyStats();
    api.get('/ranked/active')
      .then(res => {
        if (res.data?.activeDuel) {
          setActiveDuel(res.data.activeDuel);
          setPhase('in_match');
          setTab('lobby');
        }
      })
      .catch(() => {});
  }, [user?.id, fetchMyStats]);

  useEffect(() => {
    if (tab === 'leaderboard') fetchLeaderboard();
  }, [tab, fetchLeaderboard]);

  // ---- Socket.io setup ----
  useEffect(() => {
    if (!user?.id) return;
    socketRef.current = socket;
    if (!socket.connected) socket.connect();

    const onSearching = ({ message }) => {
      setSearchStatus(message || 'جارٍ البحث...');
    };

    const onMatchFound = (data) => {
      clearInterval(searchTimerRef.current);
      setActiveDuel(data);
      setPhase('found');
      setTimeout(() => {
        setActiveDuel(data);
        setPhase('in_match');
        socket.emit('join_ranked_room', { duelId: data.duelId, user });
      }, 2000);
    };

    const onCancelled = () => {
      setPhase('idle');
      setSearchStatus('');
      setSearchSeconds(0);
      clearInterval(searchTimerRef.current);
    };

    const onError = ({ message }) => {
      setPhase('idle');
      setSearchStatus(message);
      clearInterval(searchTimerRef.current);
    };

    const onConcluded = (outcome) => {
      setRankedFpAlert(null);
      setMatchResult(outcome);
      setActiveDuel(null);
      setPhase('result');
      fetchMyStats();
    };

    const onRankedFpRequired = (payload) => {
      setRankedFpAlert(payload);
    };

    socket.on('ranked_searching', onSearching);
    socket.on('ranked_match_found', onMatchFound);
    socket.on('ranked_cancelled', onCancelled);
    socket.on('ranked_error', onError);
    socket.on('ranked_duel_concluded', onConcluded);
    socket.on('ranked_fairplay_verification_required', onRankedFpRequired);

    return () => {
      socket.off('ranked_searching', onSearching);
      socket.off('ranked_match_found', onMatchFound);
      socket.off('ranked_cancelled', onCancelled);
      socket.off('ranked_error', onError);
      socket.off('ranked_duel_concluded', onConcluded);
      socket.off('ranked_fairplay_verification_required', onRankedFpRequired);
      clearInterval(searchTimerRef.current);
    };
  }, [user?.id, fetchMyStats]);

  // ---- Handlers ----
  const handleReady = () => {
    if (!user) { onRequireLogin?.(); return; }
    if (!isCfVerified) { onRequireVerification?.(); return; }
    if (!socket.connected) socket.connect();
    setPhase('searching');
    setSearchSeconds(0);
    setSearchStatus('جارٍ البحث عن خصم مناسب...');
    socket.emit('ranked_ready', {
      user: {
        id: user.id,
        username: user.username,
        displayName: user.display_name || user.username,
        duelRating: user.duel_rating,
        avatarUrl: user.avatar_url || null
      }
    });

    // Search timer
    clearInterval(searchTimerRef.current);
    searchTimerRef.current = setInterval(() => {
      setSearchSeconds(s => {
        if (s > 20 && s % 15 === 0) setSearchStatus('لا يزال البحث جاريًا عن خصم بمستوى مقارب...');
        return s + 1;
      });
    }, 1000);
  };

  const handleCancel = () => {
    socket.emit('ranked_cancel', { userId: user?.id });
    setPhase('idle');
    setSearchStatus('');
    setSearchSeconds(0);
    clearInterval(searchTimerRef.current);
  };

  const [isCheckingSubmissions, setIsCheckingSubmissions] = useState(false);

  // Auto-join socket room if activeDuel exists
  useEffect(() => {
    if (activeDuel?.duelId && user?.id) {
      if (!socket.connected) socket.connect();
      socket.emit('join_ranked_room', { duelId: activeDuel.duelId, user });
    }
  }, [activeDuel?.duelId, user?.id]);

  const handleForfeit = () => {
    if (!activeDuel?.duelId || !user?.id) return;
    if (window.confirm('هل أنت متأكد من الانسحاب من هذه المبارزة؟ سيتم احتساب النتيجة كخسارة (-15 نقطة) للطرف المنسحب وفوز الخصم.')) {
      socket.emit('forfeit_ranked_duel', {
        duelId: activeDuel.duelId,
        userId: user.id
      });
    }
  };

  const handleTriggerCheck = () => {
    if (!activeDuel?.duelId) return;
    setIsCheckingSubmissions(true);
    socket.emit('trigger_ranked_check', { duelId: activeDuel.duelId });
    setTimeout(() => setIsCheckingSubmissions(false), 2500);
  };

  const handlePlayAgain = () => {
    setMatchResult(null);
    setPhase('idle');
  };

  if (!user) return (
    <div className="flex items-center justify-center h-full text-slate-400">
      يجب تسجيل الدخول للوصول إلى المبارزة المصنفة
    </div>
  );

  return (
    <div className="flex flex-col h-full bg-[#080811] text-white overflow-hidden" dir="rtl">
      {/* Header */}
      <div className="flex-shrink-0 px-6 pt-6 pb-4 border-b border-slate-800/60">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-amber-500 to-orange-600 flex items-center justify-center shadow-[0_0_20px_rgba(245,158,11,0.4)]">
              <Flame className="w-5 h-5 text-white" />
            </div>
            <div>
              <h1 className="text-xl font-black text-white tracking-tight">المبارزة المصنفة</h1>
              <p className="text-xs text-slate-500">Ranked Duel — نظام تصنيف منفصل</p>
            </div>
          </div>
          {/* Tab pills */}
          <div className="flex items-center gap-2 bg-slate-800/60 rounded-xl p-1 border border-slate-700/40">
            {[{ id: 'lobby', label: 'اللوبي', icon: Zap }, { id: 'leaderboard', label: 'لوحة الصدارة', icon: Trophy }].map(t => (
              <button
                key={t.id}
                onClick={() => setTab(t.id)}
                className={`flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-semibold transition-all ${
                  tab === t.id
                    ? 'bg-amber-500/20 text-amber-400 border border-amber-500/40'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <t.icon className="w-3.5 h-3.5" />
                {t.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto p-6">
        {tab === 'lobby' && (
          <LobbyTab
            user={user}
            isCfVerified={isCfVerified}
            onRequireVerification={onRequireVerification}
            myStats={myStats}
            phase={phase}
            searchStatus={searchStatus}
            searchSeconds={searchSeconds}
            activeDuel={activeDuel}
            matchResult={matchResult}
            onReady={handleReady}
            onCancel={handleCancel}
            onPlayAgain={handlePlayAgain}
            onForfeit={handleForfeit}
            onTriggerCheck={handleTriggerCheck}
            isCheckingSubmissions={isCheckingSubmissions}
          />
        )}
        {tab === 'leaderboard' && (
          <LeaderboardTab leaderboard={leaderboard} loading={loadingLb} currentUserId={user?.id} />
        )}

        {/* Mandatory Fair-Play Modal for Ranked Solver (Opponent keeps solving!) */}
        {rankedFpAlert && phase === 'in_match' && user && Number(rankedFpAlert.userId) === Number(user.id) && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-md p-4 animate-fadeIn">
            <div className="w-full max-w-2xl">
              <FairPlayPanel
                mode="ranked"
                matchId={activeDuel?.duelId || activeDuel?.id}
                suspectUserId={user.id}
                verificationAlert={rankedFpAlert}
                title="🛡️ وصلت لـ Accepted! تأكيد النزاهة المصنف بالذكاء الاصطناعي"
                subtitle="الصق الكود الذي سلمته على Codeforces لتأكيد أنه بشري وإعلان فوزك المصنف — لو طلع AI يفوز منافسك فوراً."
                onDisqualified={(outcome) => {
                  setRankedFpAlert(null);
                  setMatchResult(outcome);
                  setActiveDuel(null);
                  setPhase('result');
                }}
                onVerified={() => setRankedFpAlert(null)}
              />
            </div>
          </div>
        )}

        {rankedFpAlert && phase === 'in_match' && user && Number(rankedFpAlert.userId) !== Number(user.id) && (
          <div dir="rtl" className="fixed bottom-4 left-4 right-4 max-w-2xl mx-auto z-40 p-3.5 rounded-2xl bg-amber-950/90 border border-amber-400/50 text-amber-200 text-xs sm:text-sm font-semibold shadow-2xl animate-pulse">
            ⏳ منافسك (<strong>{rankedFpAlert.userName}</strong>) وصل لـ Accepted — جاري التحقق من نزاهة كوده بالذكاء الاصطناعي... استمر في الحل عادي!
          </div>
        )}
      </div>
    </div>
  );
}

// ========== LOBBY TAB ==========
function LobbyTab({
  user,
  isCfVerified,
  onRequireVerification,
  myStats,
  phase,
  searchStatus,
  searchSeconds,
  activeDuel,
  matchResult,
  onReady,
  onCancel,
  onPlayAgain,
  onForfeit,
  onTriggerCheck,
  isCheckingSubmissions
}) {
  if (phase === 'result' && matchResult) {
    return <ResultView matchResult={matchResult} userId={user?.id} onPlayAgain={onPlayAgain} />;
  }

  if (phase === 'in_match' && activeDuel) {
    return (
      <RankedArenaRoom
        duel={activeDuel}
        user={user}
        onForfeit={onForfeit}
        onTriggerCheck={onTriggerCheck}
        isChecking={isCheckingSubmissions}
      />
    );
  }

  if (!isCfVerified) {
    return (
      <div className="max-w-2xl mx-auto space-y-6">
        <CfVerificationPrompt
          onGoToSettings={onRequireVerification}
          title="توثيق حساب Codeforces مطلوب لخوض الرانكد"
          message="لكي تبدأ البحث عن منافسين وتخوض مبارزات مصنفة 1v1، يجب توثيق حساب Codeforces الخاص بك أولاً لتسجيل إرسالاتك ونقاطك."
        />
      </div>
    );
  }

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      {/* My Stats Card */}
      <div className="bg-slate-900/60 rounded-2xl border border-slate-800/60 p-5 shadow-xl">
        <div className="flex items-center justify-between mb-4">
          <span className="text-sm font-bold text-slate-400 uppercase tracking-widest">إحصائياتك المصنفة</span>
          <RankTier points={myStats?.rankedPoints || 0} />
        </div>
        <div className="grid grid-cols-3 gap-4">
          <StatBox label="النقاط" value={myStats?.rankedPoints ?? 0} accent="amber" icon={<Star className="w-4 h-4" />} />
          <StatBox label="الانتصارات" value={myStats?.wins ?? 0} accent="emerald" icon={<Check className="w-4 h-4" />} />
          <StatBox label="الخسائر" value={myStats?.losses ?? 0} accent="rose" icon={<X className="w-4 h-4" />} />
        </div>
        {myStats?.rankPosition && (
          <div className="mt-3 pt-3 border-t border-slate-800 flex items-center gap-2 text-sm text-slate-400">
            <TrendingUp className="w-4 h-4 text-amber-400" />
            <span>ترتيبك العالمي: <strong className="text-amber-400">#{myStats.rankPosition}</strong></span>
          </div>
        )}
      </div>

      {/* Ready / Searching area */}
      <div className="bg-slate-900/60 rounded-2xl border border-slate-800/60 p-8 flex flex-col items-center gap-6 shadow-xl">
        {phase === 'idle' && (
          <>
            <div className="text-center space-y-2">
              <h2 className="text-2xl font-black text-white">ابدأ البحث عن خصم</h2>
              <p className="text-slate-400 text-sm">سيتم مطابقتك مع أقرب لاعب من نفس مستواك (فرق الريت ≤ 300)</p>
              <p className="text-slate-500 text-xs">مدة المبارزة: <strong className="text-cyan-400">30 دقيقة</strong> · مسألة واحدة</p>
            </div>
            {searchStatus && (
              <div className="px-4 py-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-300 text-xs font-bold flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{searchStatus}</span>
              </div>
            )}
            <button
              onClick={onReady}
              className="relative group px-16 py-5 rounded-2xl bg-gradient-to-r from-amber-500 to-orange-600 text-white font-black text-xl shadow-[0_0_30px_rgba(245,158,11,0.5)] hover:shadow-[0_0_50px_rgba(245,158,11,0.7)] transition-all duration-300 hover:scale-105 active:scale-95"
            >
              <span className="relative z-10 flex items-center gap-3">
                <Flame className="w-6 h-6" />
                جاهز
              </span>
            </button>
            <InfoRow />
          </>
        )}

        {phase === 'searching' && (
          <SearchingView
            searchStatus={searchStatus}
            searchSeconds={searchSeconds}
            onCancel={onCancel}
            userRating={user?.duel_rating || 1200}
          />
        )}

        {phase === 'found' && (
          <MatchFoundFlash opponent={activeDuel?.opponent} />
        )}
      </div>

      {/* Recent matches */}
      {myStats?.recentMatches?.length > 0 && (
        <RecentMatches matches={myStats.recentMatches} />
      )}
    </div>
  );
}

function StatBox({ label, value, accent, icon }) {
  const colors = {
    amber: 'text-amber-400 bg-amber-500/10 border-amber-500/30',
    emerald: 'text-emerald-400 bg-emerald-500/10 border-emerald-500/30',
    rose: 'text-rose-400 bg-rose-500/10 border-rose-500/30'
  };
  return (
    <div className={`rounded-xl border p-3 text-center ${colors[accent]}`}>
      <div className="flex items-center justify-center gap-1 mb-1 opacity-70">{icon}<span className="text-xs">{label}</span></div>
      <div className="text-2xl font-black">{value}</div>
    </div>
  );
}

function InfoRow() {
  return (
    <div className="flex items-center gap-6 text-xs text-slate-500">
      <span className="flex items-center gap-1"><Check className="w-3 h-3 text-emerald-500" /> فوز: +25 نقطة</span>
      <span className="flex items-center gap-1"><X className="w-3 h-3 text-rose-500" /> خسارة: -15 نقطة</span>
      <span className="flex items-center gap-1"><AlertCircle className="w-3 h-3 text-amber-500" /> تعادل: بدون تغيير</span>
    </div>
  );
}

function SearchingView({ searchStatus, searchSeconds, onCancel, userRating }) {
  return (
    <div className="flex flex-col items-center gap-6 w-full">
      {/* Animated radar */}
      <div className="relative w-32 h-32">
        <div className="absolute inset-0 rounded-full border-2 border-amber-500/30 animate-ping" style={{ animationDuration: '1.5s' }} />
        <div className="absolute inset-4 rounded-full border-2 border-amber-500/40 animate-ping" style={{ animationDuration: '2s' }} />
        <div className="absolute inset-0 flex items-center justify-center">
          <div className="w-16 h-16 rounded-full bg-amber-500/20 border-2 border-amber-500/60 flex items-center justify-center shadow-[0_0_20px_rgba(245,158,11,0.4)]">
            <Loader2 className="w-7 h-7 text-amber-400 animate-spin" />
          </div>
        </div>
      </div>

      <div className="text-center space-y-1">
        <p className="text-white font-bold">{searchStatus}</p>
        <p className="text-slate-500 text-sm">
          {String(Math.floor(searchSeconds / 60)).padStart(2, '0')}:{String(searchSeconds % 60).padStart(2, '0')} ·
          نطاق البحث: {Math.max(100, 300 - Math.floor(searchSeconds / 10) * 0)} نقطة
        </p>
        <p className="text-slate-600 text-xs">تصنيفك: {userRating} · يبحث بفرق ≤ 300</p>
      </div>

      <button
        onClick={onCancel}
        className="flex items-center gap-2 px-6 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-sm font-semibold transition-all border border-slate-700"
      >
        <X className="w-4 h-4" />
        إلغاء البحث
      </button>
    </div>
  );
}

function MatchFoundFlash({ opponent }) {
  const oppAvatar = opponent?.avatarUrl || opponent?.avatar_url;
  const hasAvatar = Boolean(oppAvatar && !String(oppAvatar).includes('default_warrior.png'));
  return (
    <div className="flex flex-col items-center gap-4 animate-pulse">
      <div className="w-20 h-20 rounded-full bg-emerald-500/20 border-2 border-emerald-500 flex items-center justify-center shadow-[0_0_30px_rgba(16,185,129,0.5)] relative overflow-hidden">
        {hasAvatar && (
          <img
            src={oppAvatar}
            alt={opponent?.displayName || 'Opponent'}
            className="w-full h-full rounded-full object-cover absolute inset-0 z-10"
            onError={(e) => { e.currentTarget.style.display = 'none'; }}
          />
        )}
        <Check className="w-10 h-10 text-emerald-400" />
      </div>
      <div className="text-center">
        <h3 className="text-2xl font-black text-emerald-400">وُجِد الخصم!</h3>
        {opponent && <p className="text-slate-300 mt-1">سيلعب ضدك: <strong className="text-white">{opponent.displayName}</strong></p>}
        <p className="text-slate-500 text-sm mt-1">جارٍ تحضير المبارزة...</p>
      </div>
    </div>
  );
}

function RankedArenaRoom({ duel, user, onForfeit, onTriggerCheck, isChecking }) {
  const opponent = duel?.opponent;
  const problem = duel?.problem;
  const submitUrl = problem?.contestId && problem?.index
    ? `https://codeforces.com/problemset/submit?submittedProblemCode=${problem.contestId}${problem.index}`
    : problem?.url;

  return (
    <div className="max-w-4xl mx-auto space-y-6 animate-fadeIn">
      {/* Top Header Card */}
      <div className="bg-slate-900/80 border border-slate-800 rounded-3xl p-6 shadow-2xl flex flex-col md:flex-row items-center justify-between gap-6">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-2xl bg-amber-500/20 border border-amber-500/40 flex items-center justify-center text-amber-400 shadow-[0_0_20px_rgba(245,158,11,0.25)]">
            <Flame className="w-7 h-7" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-ping" />
              <h2 className="text-xl font-black text-white">مبارزة مصنفة مباشرة</h2>
              {duel.roomCode && (
                <div className="flex items-center gap-1.5">
                  <span className="px-2 py-0.5 rounded text-xs font-mono font-bold bg-slate-800 text-slate-300 border border-slate-700">
                    {duel.roomCode}
                  </span>
                  <CopyButton text={duel.roomCode} label="نسخ الكود" />
                </div>
              )}
            </div>
            <p className="text-xs text-slate-400 mt-0.5">حل المسألة أولاً على Codeforces للفوز بنقاط الرانكد (+25)</p>
          </div>
        </div>

        <div className="flex items-center gap-4 flex-wrap justify-end">
          {duel.roomCode && (
            <div className="flex items-center gap-1.5 p-1 px-2 rounded-xl bg-slate-800/80 border border-slate-700 text-xs text-slate-300">
              <Eye className="w-3.5 h-3.5 text-cyan-400" />
              <span>رابط المشاهدة:</span>
              <CopyButton 
                text={`${window.location.origin}/app/ranked?spectate=${duel.roomCode}`} 
                label="نسخ رابط المشاهدة" 
              />
            </div>
          )}
          <CountdownTimer startTime={duel.startTime} durationMinutes={duel.durationMinutes || 30} />
          <button
            onClick={onForfeit}
            className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/30 text-rose-400 text-xs font-bold transition-all cursor-pointer"
            title="الانسحاب من المبارزة"
          >
            <Flag className="w-4 h-4" />
            انسحاب
          </button>
        </div>
      </div>

      {/* Versus Banner */}
      <div className="grid grid-cols-1 md:grid-cols-5 gap-4 items-center">
        {/* You */}
        <div className="md:col-span-2 bg-gradient-to-l from-slate-900/90 to-slate-900/40 border border-cyan-500/30 rounded-2xl p-5 flex items-center gap-4 shadow-[0_0_20px_rgba(6,182,212,0.1)]">
          <div className="w-14 h-14 rounded-2xl bg-cyan-500/20 border-2 border-cyan-400 flex items-center justify-center text-cyan-300 font-black text-xl shadow-[0_0_15px_rgba(6,182,212,0.3)] relative overflow-hidden shrink-0">
            {user?.avatar_url && !String(user.avatar_url).includes('default_warrior.png') && (
              <img
                src={user.avatar_url}
                alt={user?.display_name || user?.username || 'You'}
                className="w-full h-full object-cover absolute inset-0 z-10"
                onError={(e) => { e.currentTarget.style.display = 'none'; }}
              />
            )}
            <span>{(user?.display_name || user?.username || 'U')[0].toUpperCase()}</span>
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2">
              <span className="text-white font-bold text-base truncate">{user?.display_name || user?.username}</span>
              <span className="text-[10px] px-1.5 py-0.5 rounded bg-cyan-500/20 text-cyan-300 font-bold">أنت</span>
            </div>
            <p className="text-xs text-slate-400 font-mono">CF: {user?.cf_handle || 'غير مربوط'}</p>
            <div className="flex items-center gap-2 mt-1">
              <span className="text-xs text-cyan-400 font-mono font-bold">Elo: {user?.duel_rating || 1200}</span>
              <span className="text-xs text-amber-400 font-mono font-bold">★ {user?.ranked_points || 0} pts</span>
            </div>
          </div>
        </div>

        {/* VS badge */}
        <div className="md:col-span-1 flex flex-col items-center justify-center">
          <div className="w-12 h-12 rounded-full bg-slate-800 border-2 border-amber-500/50 flex items-center justify-center text-amber-400 font-black text-sm shadow-[0_0_15px_rgba(245,158,11,0.3)]">
            VS
          </div>
          <span className="text-[10px] text-slate-500 font-bold mt-1">30 دقيقة</span>
        </div>

        {/* Opponent */}
        <div className="md:col-span-2 bg-gradient-to-r from-slate-900/90 to-slate-900/40 border border-rose-500/30 rounded-2xl p-5 flex items-center gap-4 shadow-[0_0_20px_rgba(244,63,94,0.1)]">
          <div className="flex-1 min-w-0 text-left" dir="ltr">
            <div className="flex items-center gap-2">
              <span className="text-white font-bold text-base truncate">{opponent?.displayName || opponent?.username || 'الخصم'}</span>
              <span className="text-[10px] px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-300 font-bold">الخصم</span>
            </div>
            <p className="text-xs text-slate-400 font-mono">CF: {opponent?.cfHandle || 'منافس'}</p>
            <div className="flex items-center gap-2 mt-1">
              <span className="text-xs text-rose-400 font-mono font-bold">Elo: {opponent?.rating || opponent?.ratingBefore || 1200}</span>
              <span className="text-xs text-amber-400 font-mono font-bold">★ {opponent?.rankedPoints || 0} pts</span>
            </div>
          </div>
          <div className="w-14 h-14 rounded-2xl bg-rose-500/20 border-2 border-rose-400 flex items-center justify-center text-rose-300 font-black text-xl shadow-[0_0_15px_rgba(244,63,94,0.3)] relative overflow-hidden shrink-0">
            {(opponent?.avatarUrl || opponent?.avatar_url) && !String(opponent.avatarUrl || opponent.avatar_url).includes('default_warrior.png') && (
              <img
                src={opponent.avatarUrl || opponent.avatar_url}
                alt={opponent?.displayName || opponent?.username || 'Opponent'}
                className="w-full h-full object-cover absolute inset-0 z-10"
                onError={(e) => { e.currentTarget.style.display = 'none'; }}
              />
            )}
            <span>{(opponent?.displayName || opponent?.username || 'X')[0].toUpperCase()}</span>
          </div>
        </div>
      </div>

      {/* Problem Card */}
      {problem && (
        <div className="bg-slate-900/80 border border-slate-800 rounded-3xl p-6 shadow-xl space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800/80 pb-4">
            <div>
              <div className="flex items-center gap-2 mb-1">
                <span className="px-2 py-0.5 rounded text-xs font-mono font-bold bg-cyan-500/20 text-cyan-300 border border-cyan-500/30">
                  {problem.contestId}{problem.index}
                </span>
                <span className="px-2 py-0.5 rounded text-xs font-mono font-bold bg-amber-500/20 text-amber-300 border border-amber-500/30">
                  Rating {problem.rating}
                </span>
                <span className="text-xs text-slate-500">مسألة مطابقة لمستوى اللاعبين</span>
              </div>
              <h3 className="text-2xl font-black text-white tracking-wide">{problem.name}</h3>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <a
                href={problem.url}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-white font-bold text-xs shadow-[0_0_15px_rgba(6,182,212,0.4)] transition-all"
              >
                <span>فتح المسألة على Codeforces</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>

              {submitUrl && (
                <a
                  href={submitUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 font-bold text-xs transition-all"
                >
                  <span>إرسال الحل (Submit)</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
            </div>
          </div>

          {/* Live Submissions Tracker Banner */}
          <div className="bg-slate-800/40 border border-slate-700/60 rounded-2xl p-4 flex flex-col sm:flex-row items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse" />
              <div className="text-xs text-slate-300">
                <span className="font-bold text-white">المراقبة اللحظية مفعلة:</span> يقوم النظام بفحص حلولكما على كودفورسز تلقائياً كل 4 ثوانٍ.
              </div>
            </div>

            <button
              onClick={onTriggerCheck}
              disabled={isChecking}
              className="flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-slate-700 hover:bg-slate-600 text-slate-200 text-xs font-semibold transition-all disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isChecking ? 'animate-spin text-amber-400' : ''}`} />
              <span>{isChecking ? 'جارٍ الفحص...' : 'فحص الحلول الآن'}</span>
            </button>
          </div>
        </div>
      )}

      {/* Rules Notice */}
      <div className="bg-slate-900/40 border border-slate-800/60 rounded-2xl p-4 text-xs text-slate-400 space-y-1.5">
        <div className="font-bold text-slate-300 mb-1 flex items-center gap-1.5">
          <Shield className="w-3.5 h-3.5 text-amber-400" />
          <span>شروط وقواعد المبارزة المصنفة:</span>
        </div>
        <p>• الفائز يحصل على <strong className="text-emerald-400">+25 نقطة</strong> مصنفة، والخاسر يُخصم منه <strong className="text-rose-400">15 نقطة</strong>.</p>
        <p>• أول لاعب يحصل حله على حكم <strong className="text-emerald-400 font-mono">OK (Accepted)</strong> على Codeforces يُعلن فائزاً فوراً.</p>
        <p>• في حال انتهاء الـ 30 دقيقة دون حل يُعتبر الماتش تعادلاً بدون تغيير في النقاط.</p>
      </div>
    </div>
  );
}

function ResultView({ matchResult, userId, onPlayAgain }) {
  const isWinner = matchResult?.winnerId === userId;
  const isDraw = matchResult?.isDraw;
  const myPointsChange = matchResult
    ? (matchResult.player1_id === userId ? matchResult.p1PointsChange : matchResult.p2PointsChange) ??
      (isWinner ? matchResult.winnerPointsChange : matchResult.loserPointsChange)
    : 0;

  return (
    <div className="max-w-md mx-auto text-center space-y-6">
      <div className={`rounded-3xl p-8 border ${
        isDraw ? 'bg-slate-800/60 border-slate-600' :
        isWinner ? 'bg-emerald-900/30 border-emerald-500/50 shadow-[0_0_40px_rgba(16,185,129,0.2)]' :
                   'bg-rose-900/30 border-rose-500/50 shadow-[0_0_40px_rgba(239,68,68,0.2)]'
      }`}>
        <div className={`text-4xl font-black mb-2 ${isDraw ? 'text-slate-300' : isWinner ? 'text-emerald-400' : 'text-rose-400'}`}>
          {isDraw
            ? 'تعادل'
            : matchResult?.isAiCheat
              ? (isWinner ? '🛡️ فزت بسبب غش منافسك بالـ AI!' : '🤖 خسرت بسبب استخدام AI!')
              : (isWinner ? 'فوز!' : 'خسارة')}
        </div>

        {matchResult.winnerName && !isDraw && (
          <p className="text-slate-300 text-sm mb-4">
            {matchResult?.isAiCheat
              ? (isWinner
                  ? `كشف نظام عديلة للنزاهة (AI Fair-Play) أن منافسك (${matchResult.loserName}) استخدم كوداً مولّداً بالذكاء الاصطناعي (بنسبة ${matchResult.aiProbabilityPct || 90}%) وتم احتساب الفوز لك!`
                  : `كشف نظام عديلة للنزاهة (AI Fair-Play) أن الحل المقدم مولّد بالذكاء الاصطناعي (بنسبة ${matchResult.aiProbabilityPct || 90}%). تم إقصاؤك واحتساب الفوز لمنافسك!`)
              : (isWinner ? `أحسنت! فزت على ${matchResult.loserName}` : `فاز عليك ${matchResult.winnerName}`)}
          </p>
        )}
        {isDraw && <p className="text-slate-400 text-sm mb-4">{matchResult.message}</p>}

        {!isDraw && (
          <div className={`inline-flex items-center gap-2 px-6 py-3 rounded-xl text-2xl font-black ${
            isWinner ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40' :
                       'bg-rose-500/20 text-rose-400 border border-rose-500/40'
          }`}>
            {isWinner ? '+' : ''}{myPointsChange ?? (isWinner ? 25 : -15)} نقطة مصنفة
          </div>
        )}
      </div>

      <button
        onClick={onPlayAgain}
        className="flex items-center gap-2 mx-auto px-8 py-3 rounded-xl bg-gradient-to-r from-amber-500 to-orange-600 text-white font-bold text-sm shadow-[0_0_20px_rgba(245,158,11,0.3)] hover:shadow-[0_0_30px_rgba(245,158,11,0.5)] transition-all"
      >
        <Flame className="w-4 h-4" />
        العب مجددًا
      </button>
    </div>
  );
}

function RecentMatches({ matches }) {
  return (
    <div className="bg-slate-900/60 rounded-2xl border border-slate-800/60 p-5">
      <h3 className="text-sm font-bold text-slate-400 uppercase tracking-widest mb-4 flex items-center gap-2">
        <Clock className="w-4 h-4" />
        آخر المبارزات المصنفة
      </h3>
      <div className="space-y-2">
        {matches.map((m, i) => (
          <div key={i} className="flex items-center gap-3 p-3 rounded-xl bg-slate-800/40 border border-slate-700/40">
            <div className={`w-2 h-2 rounded-full flex-shrink-0 ${m.won ? 'bg-emerald-400' : m.isDraw ? 'bg-slate-400' : 'bg-rose-400'}`} />
            <div className="w-7 h-7 rounded-full bg-slate-800 border border-slate-600 flex items-center justify-center text-[10px] font-bold text-slate-300 relative overflow-hidden flex-shrink-0">
              {m.opponentAvatar && !String(m.opponentAvatar).includes('default_warrior.png') && (
                <img
                  src={m.opponentAvatar}
                  alt={m.opponentName || 'Opponent'}
                  className="w-full h-full rounded-full object-cover absolute inset-0 z-10"
                  onError={(e) => { e.currentTarget.style.display = 'none'; }}
                />
              )}
              <span>{(m.opponentName || 'U')[0].toUpperCase()}</span>
            </div>
            <span className="text-sm text-white flex-1">{m.opponentName}</span>
            <span className={`text-sm font-bold font-mono ${
              m.isDraw ? 'text-slate-400' :
              m.pointsChange > 0 ? 'text-emerald-400' : 'text-rose-400'
            }`}>
              {m.isDraw ? '0' : m.pointsChange > 0 ? `+${m.pointsChange}` : m.pointsChange}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

// ========== LEADERBOARD TAB ==========
function LeaderboardTab({ leaderboard, loading, currentUserId }) {
  return (
    <div className="max-w-3xl mx-auto space-y-4">
      {/* Top 3 podium */}
      {leaderboard.length >= 3 && (
        <div className="grid grid-cols-3 gap-4 mb-6">
          {/* Silver (2nd) */}
          <PodiumCard player={leaderboard[1]} rank={2} />
          {/* Gold (1st) */}
          <PodiumCard player={leaderboard[0]} rank={1} highlight />
          {/* Bronze (3rd) */}
          <PodiumCard player={leaderboard[2]} rank={3} />
        </div>
      )}

      {/* Full table */}
      <div className="bg-slate-900/60 rounded-2xl border border-slate-800/60 overflow-hidden shadow-xl">
        <div className="grid grid-cols-[48px_1fr_120px_80px_80px_80px] text-xs font-bold text-slate-500 uppercase tracking-widest px-5 py-3 border-b border-slate-800/60 bg-slate-800/30">
          <span>#</span>
          <span>اللاعب</span>
          <span className="text-center">النقاط</span>
          <span className="text-center">فوز</span>
          <span className="text-center">خسارة</span>
          <span className="text-center">نسبة الفوز</span>
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-16 gap-3 text-slate-500">
            <Loader2 className="w-5 h-5 animate-spin" />
            <span>جارٍ التحميل...</span>
          </div>
        ) : leaderboard.length === 0 ? (
          <div className="text-center py-16 text-slate-500 text-sm">
            لا توجد بيانات بعد. كن أول المتنافسين!
          </div>
        ) : (
          <div className="divide-y divide-slate-800/40">
            {leaderboard.map((player) => {
              const isMe = player.userId === currentUserId;
              return (
                <div
                  key={player.userId}
                  className={`grid grid-cols-[48px_1fr_120px_80px_80px_80px] items-center px-5 py-3.5 transition-colors ${
                    isMe
                      ? 'bg-amber-500/10 border-r-2 border-amber-500'
                      : 'hover:bg-slate-800/30'
                  }`}
                >
                  <MedalBadge rank={player.rank} />
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-8 h-8 rounded-full bg-gradient-to-br from-slate-700 to-slate-800 border border-slate-600 flex items-center justify-center text-xs font-bold text-slate-300 flex-shrink-0 relative overflow-hidden">
                      {player.avatarUrl && !String(player.avatarUrl).includes('default_warrior.png') && (
                        <img
                          src={player.avatarUrl}
                          alt={player.displayName || player.username || 'Player'}
                          className="w-full h-full rounded-full object-cover absolute inset-0 z-10"
                          onError={(e) => { e.currentTarget.style.display = 'none'; }}
                        />
                      )}
                      <span>{(player.displayName || player.username || 'U')[0].toUpperCase()}</span>
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className={`text-sm font-semibold truncate ${isMe ? 'text-amber-400' : 'text-white'}`}>
                          {player.displayName || player.username}
                        </span>
                        {isMe && <span className="text-xs text-amber-500 font-bold">(أنت)</span>}
                      </div>
                      {player.cfHandle && (
                        <span className="text-xs text-slate-500 font-mono truncate">{player.cfHandle}</span>
                      )}
                    </div>
                  </div>
                  <div className="text-center">
                    <span className={`font-black font-mono ${
                      player.rank === 1 ? 'text-amber-400 text-base' :
                      player.rank === 2 ? 'text-slate-300' :
                      player.rank === 3 ? 'text-orange-400' : 'text-cyan-400'
                    }`}>
                      {player.rankedPoints}
                    </span>
                  </div>
                  <div className="text-center text-emerald-400 font-mono text-sm">{player.wins}</div>
                  <div className="text-center text-rose-400 font-mono text-sm">{player.losses}</div>
                  <div className="text-center text-slate-300 font-mono text-sm">{player.winRate}%</div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

function PodiumCard({ player, rank, highlight }) {
  if (!player) return <div />;
  const configs = {
    1: { border: 'border-amber-500/60', bg: 'bg-amber-500/10', text: 'text-amber-400', shadow: 'shadow-[0_0_20px_rgba(245,158,11,0.3)]', height: 'pt-2' },
    2: { border: 'border-slate-500/50', bg: 'bg-slate-800/60', text: 'text-slate-300', shadow: '', height: 'pt-6' },
    3: { border: 'border-orange-700/50', bg: 'bg-orange-900/20', text: 'text-orange-400', shadow: '', height: 'pt-8' }
  };
  const c = configs[rank];

  return (
    <div className={`${c.height} rounded-2xl border ${c.border} ${c.bg} ${c.shadow} p-4 flex flex-col items-center gap-2 text-center`}>
      <MedalBadge rank={rank} />
      <div className="w-12 h-12 rounded-full bg-slate-700 border-2 border-slate-600 flex items-center justify-center text-lg font-black text-white relative overflow-hidden">
        {player.avatarUrl && !String(player.avatarUrl).includes('default_warrior.png') && (
          <img
            src={player.avatarUrl}
            alt={player.displayName || player.username || 'Player'}
            className="w-full h-full rounded-full object-cover absolute inset-0 z-10"
            onError={(e) => { e.currentTarget.style.display = 'none'; }}
          />
        )}
        <span>{(player.displayName || player.username || 'U')[0].toUpperCase()}</span>
      </div>
      <div>
        <p className={`font-bold text-sm ${c.text}`}>{player.displayName || player.username}</p>
        {player.cfHandle && <p className="text-xs text-slate-500 font-mono">{player.cfHandle}</p>}
      </div>
      <div className={`font-black text-lg ${c.text}`}>{player.rankedPoints}</div>
      <div className="text-xs text-slate-500">{player.wins}W / {player.losses}L</div>
    </div>
  );
}

