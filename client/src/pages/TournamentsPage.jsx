import React, { useState, useEffect } from 'react';
import {
  Trophy,
  Swords,
  Users,
  Eye,
  PlusCircle,
  Copy,
  Check,
  ExternalLink,
  Shield,
  Sparkles,
  Flame,
  Clock,
  CheckCircle2,
  AlertCircle,
  Share2,
  Crown,
  ChevronLeft,
  ChevronRight,
  Tv,
  Shuffle
} from 'lucide-react';
import api from '../services/api';
import socket from '../services/socket';

export default function TournamentsPage({ user, onRequireLogin, onRequireVerification }) {
  const [tournamentsList, setTournamentsList] = useState([]);
  const [activeTournamentId, setActiveTournamentId] = useState(null);
  const [bracketData, setBracketData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [bracketLoading, setBracketLoading] = useState(false);
  const [tab, setTab] = useState('list'); // 'list' | 'create' | 'join'
  const [isSpectatorMode, setIsSpectatorMode] = useState(true);
  const [copiedCode, setCopiedCode] = useState(null);
  const [errorMsg, setErrorMsg] = useState(null);
  const [successMsg, setSuccessMsg] = useState(null);
  const [startingTournament, setStartingTournament] = useState(false);
  const [advancingMatchId, setAdvancingMatchId] = useState(null);

  // Form State: Create Tournament
  const [createForm, setCreateForm] = useState({
    name: 'بطولة 3adela الرمضانية للتنافس البرمجي',
    description: 'بطولة رسمية للتنافس البرمجي على منصة عديلة، بنظام كودفورس الرسمي وتوزيع عشوائي للمنافسين ومسائل متكافئة.',
    format: 'single_elimination', // 'single_elimination' | 'round_robin'
    field_size: 16, // 8, 16, 32, 64
    problem_count: 3,
    match_duration_minutes: 45,
    problem_tags: ['greedy', 'math', 'dp']
  });
  const [creating, setCreating] = useState(false);

  // Join by code input
  const [codeInput, setCodeInput] = useState('');
  const [joiningCode, setJoiningCode] = useState(false);

  const availableTags = [
    'dp', 'greedy', 'math', 'graphs', 'data structures', 'binary search',
    'strings', 'trees', 'number theory', 'two pointers', 'brute force', 'geometry'
  ];

  // 1. Fetch Tournaments List on mount
  const fetchTournaments = async () => {
    try {
      setLoading(true);
      const res = await api.get('/tournaments');
      setTournamentsList(res.data || []);
    } catch (err) {
      console.warn('[Tournaments] Failed to fetch tournaments:', err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchTournaments();
  }, []);

  // 2. Fetch specific tournament details & bracket tree
  const fetchTournamentBracket = async (id, asSpectator = false) => {
    if (!id) return;
    try {
      setBracketLoading(true);
      if (asSpectator && user) {
        await api.post(`/tournaments/${id}/spectate`).catch(() => {});
      }
      const res = await api.get(`/tournaments/${id}/bracket`);
      setBracketData(res.data);
      setActiveTournamentId(id);
      if (asSpectator && user) {
        socket.emit('join_tournament_spectator', { tournamentId: id, user });
      }
    } catch (err) {
      setErrorMsg(err.response?.data?.message || 'تعذر تحميل بيانات البطولة.');
    } finally {
      setBracketLoading(false);
    }
  };

  // 3. Socket event listeners for live updates
  useEffect(() => {
    const onLiveBracketChanged = ({ tournamentId }) => {
      if (activeTournamentId && Number(activeTournamentId) === Number(tournamentId)) {
        fetchTournamentBracket(tournamentId, isSpectatorMode);
      }
      fetchTournaments();
    };

    const onSpectatorChanged = ({ tournamentId }) => {
      if (activeTournamentId && Number(activeTournamentId) === Number(tournamentId)) {
        api.get(`/tournaments/${tournamentId}/bracket`)
          .then(res => setBracketData(res.data))
          .catch(() => {});
      }
    };

    socket.on('live_bracket_changed', onLiveBracketChanged);
    socket.on('tournament_updated', onLiveBracketChanged);
    socket.on('spectator_joined', onSpectatorChanged);
    socket.on('spectator_left', onSpectatorChanged);

    return () => {
      socket.off('live_bracket_changed', onLiveBracketChanged);
      socket.off('tournament_updated', onLiveBracketChanged);
      socket.off('spectator_joined', onSpectatorChanged);
      socket.off('spectator_left', onSpectatorChanged);
      if (activeTournamentId && user) {
        socket.emit('leave_tournament_spectator', { tournamentId: activeTournamentId, user });
      }
    };
  }, [activeTournamentId, isSpectatorMode, user]);

  // 4. Handle Create Tournament
  const handleCreateTournament = async (e) => {
    e.preventDefault();
    if (!user) {
      onRequireLogin?.();
      return;
    }
    setErrorMsg(null);
    setSuccessMsg(null);
    setCreating(true);

    try {
      const res = await api.post('/tournaments/create', createForm);
      setSuccessMsg('تم إنشاء البطولة بنجاح!');
      setIsSpectatorMode(false);
      await fetchTournaments();
      await fetchTournamentBracket(res.data.tournamentId);
    } catch (err) {
      setErrorMsg(err.response?.data?.message || 'فشل إنشاء البطولة.');
    } finally {
      setCreating(false);
    }
  };

  // 5. Handle Join / Spectate by Code
  const handleEnterByCode = async (e) => {
    e.preventDefault();
    if (!codeInput.trim()) return;
    setErrorMsg(null);
    setJoiningCode(true);

    try {
      const clean = codeInput.trim().toUpperCase();
      const res = await api.get(`/tournaments/code/${clean}`);
      const { tournamentId, isSpectator } = res.data;

      if (isSpectator) {
        setIsSpectatorMode(true);
        await fetchTournamentBracket(tournamentId, true);
      } else {
        setIsSpectatorMode(false);
        if (user) {
          // Attempt to register if entering via participant invite code
          await api.post('/tournaments/join', { tournamentId, inviteCode: clean }).catch(() => {});
        }
        await fetchTournamentBracket(tournamentId, false);
      }
      setCodeInput('');
    } catch (err) {
      setErrorMsg(err.response?.data?.message || 'كود البطولة غير صالح أو انتهت البطولة.');
    } finally {
      setJoiningCode(false);
    }
  };

  // 6. Handle Direct Join as Participant
  const handleJoinTournament = async (tournamentId) => {
    if (!user) {
      onRequireLogin?.();
      return;
    }
    try {
      await api.post('/tournaments/join', { tournamentId });
      await fetchTournamentBracket(tournamentId);
      await fetchTournaments();
      setSuccessMsg('تم الانضمام للبطولة بنجاح!');
    } catch (err) {
      alert(err.response?.data?.message || 'تعذر الانضمام للبطولة.');
    }
  };

  // 7. Handle Start Tournament (Random Seeding + Avg Rating Problems)
  const handleStartTournament = async (tournamentId) => {
    if (!window.confirm('هل تريد بدء البطولة وإجراء القرعة العشوائية وتوليد المسائل المناسبة لمستوى المشاركين الآن؟')) {
      return;
    }
    setStartingTournament(true);
    setErrorMsg(null);
    try {
      const res = await api.post(`/tournaments/${tournamentId}/start`);
      socket.emit('bracket_updated', { tournamentId });
      await fetchTournamentBracket(tournamentId);
      await fetchTournaments();
      setSuccessMsg(res.data.message || 'انطلقت البطولة بنجاح!');
    } catch (err) {
      setErrorMsg(err.response?.data?.message || 'فشل بدء البطولة.');
    } finally {
      setStartingTournament(false);
    }
  };

  // 8. Handle Advance Match Winner (for manual or referee advance)
  const handleAdvanceWinner = async (matchId, winnerId) => {
    setAdvancingMatchId(matchId);
    try {
      await api.post(`/tournaments/match/${matchId}/advance`, { winnerId, score1: 1, score2: 0 });
      socket.emit('bracket_updated', { tournamentId: activeTournamentId });
      await fetchTournamentBracket(activeTournamentId);
    } catch (err) {
      alert(err.response?.data?.message || 'فشل تسجيل نتيجة المباراة.');
    } finally {
      setAdvancingMatchId(null);
    }
  };

  const copyToClipboard = (text, type) => {
    navigator.clipboard.writeText(text);
    setCopiedCode(type);
    setTimeout(() => setCopiedCode(null), 2000);
  };

  const isOrganizer = bracketData?.tournament?.organizer_id === user?.id;
  const isParticipant = bracketData?.participants?.some(p => p.user_id === user?.id);

  // Compute average participant rating
  const avgRating = bracketData?.participants?.length
    ? Math.round(
        bracketData.participants.reduce((acc, p) => acc + (p.duel_rating || 1200), 0) /
          bracketData.participants.length
      )
    : 1200;

  // Format Helper
  const getFormatLabel = (fmt, size) => {
    if (fmt === 'round_robin' || fmt === 'league') {
      return `دوري الكل ضد الكل (${size} متسابق)`;
    }
    if (size === 64) return 'خروج المغلوب • دور الـ 64 (64 متسابق)';
    if (size === 32) return 'خروج المغلوب • دور الـ 32 (32 متسابق)';
    if (size === 16) return 'خروج المغلوب • دور الـ 16 (16 متسابق)';
    if (size === 8) return 'خروج المغلوب • دور الـ 8 (8 متسابقين)';
    if (size === 4) return 'خروج المغلوب • نصف النهائي (4 متسابقين)';
    return `خروج المغلوب (${size} متسابقين)`;
  };

  return (
    <div className="space-y-6">
      {/* Messages */}
      {errorMsg && (
        <div className="dash-card flex items-center justify-between p-3.5 bg-red-500/15 border-red-500/30 text-red-200 text-xs animate-fadeIn">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
            <span>{errorMsg}</span>
          </div>
          <button onClick={() => setErrorMsg(null)} className="text-red-400 hover:text-white text-xs">✕</button>
        </div>
      )}

      {successMsg && (
        <div className="dash-card flex items-center justify-between p-3.5 bg-emerald-500/15 border-emerald-500/30 text-emerald-200 text-xs animate-fadeIn">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>{successMsg}</span>
          </div>
          <button onClick={() => setSuccessMsg(null)} className="text-emerald-400 hover:text-white text-xs">✕</button>
        </div>
      )}

      {/* =====================================================================
          VIEW 1: ACTIVE TOURNAMENT DETAILS & BRACKET TREE
         ===================================================================== */}
      {activeTournamentId && bracketData ? (
        <div className="space-y-6 animate-fadeIn">
          {/* Back Navigation Bar */}
          <div className="flex items-center justify-between border-b border-white/10 pb-3">
            <button
              onClick={() => {
                setActiveTournamentId(null);
                setBracketData(null);
                fetchTournaments();
              }}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900 border border-white/10 text-slate-300 hover:text-white hover:border-cyan-400/50 text-xs font-bold transition-all"
            >
              <ChevronRight className="w-4 h-4" />
              <span>العودة لجميع البطولات</span>
            </button>

            <div className="flex items-center gap-2 text-xs font-mono">
              {isSpectatorMode ? (
                <span className="px-3 py-1 rounded-xl bg-purple-500/20 text-purple-300 border border-purple-400/40 font-bold text-xs flex items-center gap-1.5 shadow-sm">
                  <Eye className="w-3.5 h-3.5 text-purple-400" />
                  <span>وضع المشاهدة فقط (Spectator Mode)</span>
                </span>
              ) : isOrganizer ? (
                <span className="px-3 py-1 rounded-xl bg-amber-500/20 text-amber-300 border border-amber-400/40 font-bold text-xs flex items-center gap-1.5">
                  <Crown className="w-3.5 h-3.5 text-amber-400" />
                  <span>منظم البطولة (Organizer)</span>
                </span>
              ) : (
                <span className="px-3 py-1 rounded-xl bg-cyan-500/20 text-cyan-300 border border-cyan-400/40 font-bold text-xs flex items-center gap-1.5">
                  <Swords className="w-3.5 h-3.5 text-cyan-400" />
                  <span>متسابق في البطولة (Participant)</span>
                </span>
              )}

              <span className="text-slate-400 mr-2">حالة البطولة:</span>
              <span className={`px-2.5 py-0.5 rounded-full font-bold ${
                bracketData.tournament.status === 'in_progress'
                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/30 animate-pulse'
                  : bracketData.tournament.status === 'completed'
                  ? 'bg-purple-500/20 text-purple-300 border border-purple-400/30'
                  : 'bg-amber-500/20 text-amber-300 border border-amber-400/30'
              }`}>
                {bracketData.tournament.status === 'in_progress' ? 'جارية الآن' :
                 bracketData.tournament.status === 'completed' ? 'انتهت وتوج البطل' : 'باب التسجيل مفتوح'}
              </span>
            </div>
          </div>

          {/* Hero Banner with Title & Codes */}
          <div className="dash-card border-cyan-500/30 bg-gradient-to-r from-cyan-950/40 via-slate-900/80 to-purple-950/40 p-5 space-y-4 shadow-[0_0_30px_rgba(6,182,212,0.15)]">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-white/10 pb-4">
              <div className="space-y-1.5">
                <div className="inline-flex items-center gap-2 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-cyan-500/10 text-cyan-300 border border-cyan-400/25">
                  <Trophy className="w-3.5 h-3.5" />
                  <span>{getFormatLabel(bracketData.tournament.format, bracketData.tournament.field_size)}</span>
                </div>
                <h1 className="text-2xl sm:text-3xl font-black text-white tracking-tight">
                  {bracketData.tournament.name}
                </h1>
                <p className="text-xs text-slate-400 max-w-2xl">
                  {bracketData.tournament.description || 'بطولة رسمية للتنافس البرمجي على منصة عديلة، بنظام كودفورس وتوزيع عشوائي للمنافسين.'}
                </p>
              </div>

              {/* Status / Metric Pills */}
              <div className="flex flex-wrap items-center gap-2 sm:gap-3">
                <div className="px-3.5 py-2 rounded-xl bg-slate-900/90 border border-white/10 text-center">
                  <div className="text-[10px] text-slate-400 font-bold">المتنافسون</div>
                  <div className="font-mono font-black text-white text-sm">
                    {bracketData.participants?.length || 0} / {bracketData.tournament.field_size}
                  </div>
                </div>

                <div className="px-3.5 py-2 rounded-xl bg-slate-900/90 border border-purple-500/40 text-center">
                  <div className="text-[10px] text-purple-300 font-bold flex items-center justify-center gap-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-purple-400 animate-ping" />
                    <span>المشاهدون لايف</span>
                  </div>
                  <div className="font-mono font-black text-purple-300 text-sm">
                    {bracketData.spectators?.length || 0}
                  </div>
                </div>

                <div className="px-3.5 py-2 rounded-xl bg-slate-900/90 border border-cyan-400/30 text-center">
                  <div className="text-[10px] text-cyan-300 font-bold">متوسط ريت اللاعبين</div>
                  <div className="font-mono font-black text-cyan-400 text-sm">
                    {avgRating} Elo
                  </div>
                </div>

                <div className="px-3.5 py-2 rounded-xl bg-slate-900/90 border border-amber-400/30 text-center">
                  <div className="text-[10px] text-amber-300 font-bold">ريت المسائل</div>
                  <div className="font-mono font-black text-amber-400 text-sm">
                    {bracketData.tournament.problem_min_rating || Math.max(800, avgRating - 150)} - {bracketData.tournament.problem_max_rating || (avgRating + 250)}
                  </div>
                </div>
              </div>
            </div>

            {/* TWO UNIQUE ACCESS CODES (Invite Code & Spectator Code) */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
              {/* 1. Player Invite Code */}
              <div className="p-3.5 rounded-2xl bg-gradient-to-r from-cyan-950/50 to-blue-950/40 border border-cyan-400/40 flex items-center justify-between gap-3 shadow-md">
                <div className="space-y-0.5">
                  <div className="flex items-center gap-1.5 text-xs font-black text-cyan-300">
                    <Swords className="w-3.5 h-3.5" />
                    <span>كود دعوة المتسابقين (للمشاركة في القرعة)</span>
                  </div>
                  <div className="font-mono font-black text-lg text-white tracking-widest">
                    {bracketData.tournament.invite_code || 'TRN-PENDING'}
                  </div>
                  <p className="text-[10px] text-slate-400">
                    أرسل هذا الكود لأي لاعب يريد الاشتراك كمتسابق في البطولة.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => copyToClipboard(bracketData.tournament.invite_code, 'invite')}
                  className="px-3 py-2 rounded-xl bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/40 text-cyan-200 text-xs font-bold flex items-center gap-1.5 transition-all shrink-0"
                >
                  {copiedCode === 'invite' ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
                  <span>{copiedCode === 'invite' ? 'تم النسخ!' : 'نسخ الكود'}</span>
                </button>
              </div>

              {/* 2. Spectator Code */}
              <div className="p-3.5 rounded-2xl bg-gradient-to-r from-purple-950/50 to-pink-950/40 border border-purple-400/40 flex items-center justify-between gap-3 shadow-md">
                <div className="space-y-0.5">
                  <div className="flex items-center gap-1.5 text-xs font-black text-purple-300">
                    <Eye className="w-3.5 h-3.5" />
                    <span>كود المشاهدة (للبث المباشر ومتابعة الشجرة)</span>
                  </div>
                  <div className="font-mono font-black text-lg text-white tracking-widest">
                    {bracketData.tournament.spectator_code || 'SPEC-PENDING'}
                  </div>
                  <p className="text-[10px] text-slate-400">
                    أرسل هذا الكود للجمهور والمشاهدين لمتابعة المباريات والنتائج لايف.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => copyToClipboard(bracketData.tournament.spectator_code, 'spectator')}
                  className="px-3 py-2 rounded-xl bg-purple-500/20 hover:bg-purple-500/30 border border-purple-400/40 text-purple-200 text-xs font-bold flex items-center gap-1.5 transition-all shrink-0"
                >
                  {copiedCode === 'spectator' ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
                  <span>{copiedCode === 'spectator' ? 'تم النسخ!' : 'نسخ الكود'}</span>
                </button>
              </div>
            </div>

            {/* Organizer Controls: Start Tournament Button */}
            {isOrganizer && !isSpectatorMode && bracketData.tournament.status === 'registration_open' && (
              <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-400/30 flex flex-col sm:flex-row items-center justify-between gap-3">
                <div className="space-y-0.5 text-center sm:text-right">
                  <div className="font-bold text-sm text-amber-200 flex items-center gap-2 justify-center sm:justify-start">
                    <Shuffle className="w-4 h-4 text-amber-400" />
                    <span>أنت منظم هذه البطولة</span>
                  </div>
                  <p className="text-xs text-slate-400">
                    عند اكتمال التسجيل، اضغط الزر بالأسفل لإجراء القرعة العشوائية واختيار مسائل ملائمة لمتوسط ريت المشاركين!
                  </p>
                </div>

                <button
                  onClick={() => handleStartTournament(bracketData.tournament.id)}
                  disabled={startingTournament || (bracketData.participants?.length || 0) < 2}
                  className="px-6 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-slate-950 font-black text-xs sm:text-sm flex items-center gap-2 shadow-[0_0_20px_rgba(245,158,11,0.35)] transition-all shrink-0 disabled:opacity-50"
                >
                  <Shuffle className="w-4 h-4" />
                  <span>{startingTournament ? 'جارٍ إجراء القرعة...' : 'إجراء القرعة العشوائية وانطلاق البطولة'}</span>
                </button>
              </div>
            )}

            {/* Join Button for non-registered player: ONLY IF NOT IN SPECTATOR MODE */}
            {!isSpectatorMode && !isParticipant && bracketData.tournament.status === 'registration_open' && (
              <div className="p-3 rounded-2xl bg-cyan-500/10 border border-cyan-400/30 flex items-center justify-between gap-3">
                <span className="text-xs text-cyan-200">
                  دخلت عبر كود دعوة المتسابقين: اضغط للانضمام كمتسابق في القرعة!
                </span>
                <button
                  onClick={() => handleJoinTournament(bracketData.tournament.id)}
                  className="px-5 py-2 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-white font-extrabold text-xs transition-all shadow-md"
                >
                  الانضمام للبطولة الآن
                </button>
              </div>
            )}
          </div>

          {/* DYNAMIC PROBLEMS SECTION (Generated by Average Rating) */}
          {bracketData.tournament.problems && bracketData.tournament.problems.length > 0 && (
            <div className="dash-card border-cyan-400/40 bg-[#060a14] p-4 space-y-3 shadow-md">
              <div className="flex items-center justify-between border-b border-white/10 pb-2.5">
                <div className="flex items-center gap-2">
                  <Swords className="w-4 h-4 text-cyan-400 animate-pulse" />
                  <h3 className="font-extrabold text-sm text-white">
                    مسائل البطولة المعتمدة (مختارة عشوائياً بناءً على متوسط ريت المشاركين: {avgRating} Elo)
                  </h3>
                </div>
                <span className="text-[11px] font-mono font-bold text-emerald-400 bg-emerald-500/10 border border-emerald-400/30 px-2.5 py-0.5 rounded-lg">
                  {bracketData.tournament.problems.length} مسائل رسمية
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {bracketData.tournament.problems.map((p, idx) => (
                  <div
                    key={p.id || idx}
                    className="p-3.5 rounded-xl bg-slate-900/90 border border-white/10 hover:border-cyan-400/50 transition-all space-y-2 group"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-1.5 truncate">
                        <span className="px-2 py-0.5 rounded bg-cyan-500/20 text-cyan-300 font-mono font-black text-xs border border-cyan-400/30">
                          {p.contestId}{p.index}
                        </span>
                        <span className="font-extrabold text-xs text-white group-hover:text-cyan-300 transition-colors truncate">
                          {p.name}
                        </span>
                      </div>
                      <span className="px-2 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30 font-mono text-[10px] font-bold shrink-0">
                        Rating: {p.rating || 1200}
                      </span>
                    </div>

                    <div className="flex flex-wrap gap-1">
                      {p.tags?.map((t, tidx) => (
                        <span key={tidx} className="text-[9px] text-slate-400 font-mono bg-white/5 px-1.5 py-0.5 rounded">
                          #{t}
                        </span>
                      ))}
                    </div>

                    <a
                      href={p.url}
                      target="_blank"
                      rel="noreferrer"
                      className="w-full py-1.5 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/30 text-cyan-300 font-bold text-[11px] flex items-center justify-center gap-1.5 transition-all"
                    >
                      <span>عرض المسألة على Codeforces</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* =================================================================
              DISPLAY MODE A: SINGLE ELIMINATION BRACKET TREE (Challonge)
             ================================================================= */}
          {bracketData.tournament.format !== 'round_robin' && bracketData.tournament.format !== 'league' ? (
            <div className="dash-card border-white/10 bg-[#06080e]/95 p-4 sm:p-6 space-y-4 shadow-xl overflow-hidden">
              <div className="flex items-center justify-between border-b border-white/10 pb-3">
                <div className="flex items-center gap-2">
                  <Trophy className="w-5 h-5 text-amber-400" />
                  <h2 className="font-extrabold text-base text-white">
                    شجرة خروج المغلوب التفاعلية (Single Elimination Tournament Tree)
                  </h2>
                </div>
                <div className="text-xs text-slate-400 font-mono hidden sm:inline">
                  اسحب يميناً ويساراً للتنقل بين الأدوار
                </div>
              </div>

              {bracketData.bracketTree && bracketData.bracketTree.length > 0 ? (
                <div className="overflow-x-auto py-4 px-1 scrollbar-thin">
                  <div
                    className="grid gap-6 items-center min-w-[900px]"
                    style={{ gridTemplateColumns: `repeat(${bracketData.bracketTree.length}, minmax(240px, 1fr))` }}
                    dir="ltr"
                  >
                    {bracketData.bracketTree.map((round, rIdx) => (
                      <div key={round.round_id || rIdx} className="space-y-4">
                        {/* Round Header */}
                        <div className="text-center font-mono text-xs font-black text-cyan-400 uppercase tracking-widest border-b border-cyan-400/20 pb-2">
                          {round.round_name}
                        </div>

                        {/* Matches in this Round */}
                        <div className="space-y-4">
                          {round.matches?.map((match) => {
                            const isLive = match.status === 'live';
                            const isCompleted = match.status === 'completed';
                            const p1Won = isCompleted && match.winner_id && match.winner_id === match.player1_id;
                            const p2Won = isCompleted && match.winner_id && match.winner_id === match.player2_id;

                            return (
                              <div
                                key={match.id}
                                className={`rounded-xl p-3 border transition-all relative ${
                                  isLive
                                    ? 'bg-red-950/20 border-red-500 shadow-[0_0_15px_rgba(239,68,68,0.25)]'
                                    : isCompleted
                                    ? 'bg-slate-900/90 border-emerald-500/40'
                                    : 'bg-slate-900/60 border-white/10 hover:border-white/20'
                                }`}
                              >
                                {/* Match Top Bar */}
                                <div className="flex justify-between items-center text-[10px] text-slate-400 mb-2 border-b border-white/5 pb-1">
                                  <span className="font-mono font-bold">Match #{match.slot_number}</span>
                                  {isCompleted && (
                                    <span className="text-emerald-400 font-bold flex items-center gap-1">
                                      <CheckCircle2 className="w-3 h-3" /> تم الحسم
                                    </span>
                                  )}
                                  {isLive && (
                                    <span className="text-red-400 font-bold animate-pulse flex items-center gap-1">
                                      <Swords className="w-3 h-3" /> جارية الآن
                                    </span>
                                  )}
                                  {match.status === 'ready' && (
                                    <span className="text-cyan-400 font-bold flex items-center gap-1">
                                      <Clock className="w-3 h-3" /> بانتظار الانطلاق
                                    </span>
                                  )}
                                  {match.status === 'pending' && <span className="text-slate-500">بانتظار الفائزين</span>}
                                </div>

                                {/* Player 1 Row */}
                                <div className={`flex items-center justify-between py-1.5 px-2 rounded-lg text-xs font-bold transition-all ${
                                  p1Won ? 'bg-emerald-500/20 text-emerald-300 font-black border border-emerald-400/30' : 'text-white'
                                }`}>
                                  <div className="flex items-center gap-2 truncate">
                                    <div className="w-5 h-5 rounded-full bg-slate-800 border border-white/15 flex items-center justify-center font-mono text-[9px] text-cyan-300 shrink-0 relative overflow-hidden">
                                      {match.p1_avatar && !String(match.p1_avatar).includes('default_warrior.png') && (
                                        <img
                                          src={match.p1_avatar}
                                          alt={match.p1_display || match.player1_name || 'P1'}
                                          className="w-full h-full rounded-full object-cover absolute inset-0 z-10"
                                          onError={(e) => { e.currentTarget.style.display = 'none'; }}
                                        />
                                      )}
                                      <span>{match.player1_name ? match.player1_name.slice(0, 2).toUpperCase() : '?'}</span>
                                    </div>
                                    <span className="truncate">{match.p1_display || match.player1_name || 'بانتظار الفائز'}</span>
                                  </div>
                                  <span className="font-mono text-cyan-400 ml-2">
                                    {isCompleted ? match.score1 : '-'}
                                  </span>
                                </div>

                                {/* Player 2 Row */}
                                <div className={`flex items-center justify-between py-1.5 px-2 rounded-lg text-xs font-bold transition-all mt-1 ${
                                  p2Won ? 'bg-emerald-500/20 text-emerald-300 font-black border border-emerald-400/30' : 'text-slate-300'
                                }`}>
                                  <div className="flex items-center gap-2 truncate">
                                    <div className="w-5 h-5 rounded-full bg-slate-800 border border-white/15 flex items-center justify-center font-mono text-[9px] text-amber-300 shrink-0 relative overflow-hidden">
                                      {match.p2_avatar && !String(match.p2_avatar).includes('default_warrior.png') && (
                                        <img
                                          src={match.p2_avatar}
                                          alt={match.p2_display || match.player2_name || 'P2'}
                                          className="w-full h-full rounded-full object-cover absolute inset-0 z-10"
                                          onError={(e) => { e.currentTarget.style.display = 'none'; }}
                                        />
                                      )}
                                      <span>{match.player2_name ? match.player2_name.slice(0, 2).toUpperCase() : '?'}</span>
                                    </div>
                                    <span className="truncate">{match.p2_display || match.player2_name || 'بانتظار الفائز'}</span>
                                  </div>
                                  <span className="font-mono text-slate-400 ml-2">
                                    {isCompleted ? match.score2 : '-'}
                                  </span>
                                </div>

                                {/* Organizer Advance Action Button (Only if organizer & not in spectator mode) */}
                                {!isSpectatorMode && isOrganizer && match.status !== 'completed' && match.player1_id && match.player2_id && (
                                  <div className="mt-2 pt-2 border-t border-white/10 flex items-center justify-between gap-1 text-[10px]">
                                    <span className="text-slate-400">تأهيل الفائز:</span>
                                    <div className="flex items-center gap-1">
                                      <button
                                        type="button"
                                        onClick={() => handleAdvanceWinner(match.id, match.player1_id)}
                                        disabled={advancingMatchId === match.id}
                                        className="px-2 py-0.5 rounded bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-300 border border-cyan-400/30 font-bold"
                                      >
                                        P1
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => handleAdvanceWinner(match.id, match.player2_id)}
                                        disabled={advancingMatchId === match.id}
                                        className="px-2 py-0.5 rounded bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-400/30 font-bold"
                                      >
                                        P2
                                      </button>
                                    </div>
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="p-8 text-center text-slate-400 text-xs">
                  لم يتم إجراء القرعة بعد. عند انطلاق البطولة سيتم رسم الشجرة ومواجهاتها تلقائياً.
                </div>
              )}
            </div>
          ) : (
            /* =================================================================
                DISPLAY MODE B: ROUND-ROBIN LEAGUE STANDINGS & FIXTURES
               ================================================================= */
            <div className="space-y-6">
              {/* Standings Table */}
              <div className="dash-card border-white/10 bg-[#06080e]/95 p-4 sm:p-6 space-y-4 shadow-xl">
                <div className="flex items-center justify-between border-b border-white/10 pb-3">
                  <div className="flex items-center gap-2">
                    <Trophy className="w-5 h-5 text-amber-400" />
                    <h2 className="font-extrabold text-base text-white">
                      جدول ترتيب الدوري (League Standings Table)
                    </h2>
                  </div>
                  <span className="text-xs text-cyan-400 font-mono">
                    3 نقاط للفوز • 1 للتعادل • 0 للخسارة
                  </span>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-right text-xs">
                    <thead>
                      <tr className="border-b border-white/10 text-slate-400 text-[11px] font-mono">
                        <th className="py-2.5 px-3">الترتيب</th>
                        <th className="py-2.5 px-3">المتسابق</th>
                        <th className="py-2.5 px-2 text-center">لعب</th>
                        <th className="py-2.5 px-2 text-center text-emerald-400">فوز</th>
                        <th className="py-2.5 px-2 text-center text-amber-400">تعادل</th>
                        <th className="py-2.5 px-2 text-center text-red-400">خسارة</th>
                        <th className="py-2.5 px-2 text-center text-cyan-300">مسائل</th>
                        <th className="py-2.5 px-3 text-center font-bold text-white">النقاط</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/5">
                      {bracketData.standings && bracketData.standings.length > 0 ? (
                        bracketData.standings.map((row, idx) => (
                          <tr
                            key={row.userId}
                            className={`hover:bg-white/5 transition-colors ${
                              idx === 0 ? 'bg-amber-500/10 font-bold' : ''
                            }`}
                          >
                            <td className="py-3 px-3 font-mono font-black">
                              {idx === 0 ? '🥇 1' : idx === 1 ? '🥈 2' : idx === 2 ? '🥉 3' : idx + 1}
                            </td>
                            <td className="py-3 px-3">
                              <div className="flex items-center gap-2">
                                <div className="w-6 h-6 rounded-full bg-slate-800 border border-cyan-400/40 flex items-center justify-center font-mono font-bold text-[9px] text-cyan-300 relative overflow-hidden shrink-0">
                                  {row.avatarUrl && !String(row.avatarUrl).includes('default_warrior.png') && (
                                    <img
                                      src={row.avatarUrl}
                                      alt={row.displayName || 'Player'}
                                      className="w-full h-full rounded-full object-cover absolute inset-0 z-10"
                                      onError={(e) => { e.currentTarget.style.display = 'none'; }}
                                    />
                                  )}
                                  <span>{(row.displayName || 'U').slice(0, 2).toUpperCase()}</span>
                                </div>
                                <span className="font-bold text-white">{row.displayName}</span>
                                <span className="text-[10px] text-slate-400 font-mono">({row.cfHandle || 'CF'})</span>
                              </div>
                            </td>
                            <td className="py-3 px-2 text-center font-mono">{row.played}</td>
                            <td className="py-3 px-2 text-center font-mono text-emerald-400 font-bold">{row.won}</td>
                            <td className="py-3 px-2 text-center font-mono text-amber-400">{row.drawn}</td>
                            <td className="py-3 px-2 text-center font-mono text-red-400">{row.lost}</td>
                            <td className="py-3 px-2 text-center font-mono text-cyan-300">{row.problemsSolved}</td>
                            <td className="py-3 px-3 text-center font-mono font-black text-sm text-cyan-400">
                              {row.points}
                            </td>
                          </tr>
                        ))
                      ) : (
                        <tr>
                          <td colSpan="8" className="py-6 text-center text-slate-500">
                            لا توجد مباريات مكتملة بعد في الدوري.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* League Fixtures Grid by Round */}
              <div className="dash-card border-white/10 bg-[#06080e]/95 p-4 sm:p-6 space-y-4">
                <h3 className="font-extrabold text-sm text-white border-b border-white/10 pb-2">
                  جدول جولات الدوري ومواجهات الفرق (League Fixtures)
                </h3>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {bracketData.bracketTree?.map((round, rIdx) => (
                    <div key={rIdx} className="p-3.5 rounded-xl bg-slate-900/80 border border-white/10 space-y-2.5">
                      <div className="font-mono text-xs font-black text-cyan-400 border-b border-white/10 pb-1.5 flex justify-between items-center">
                        <span>{round.round_name}</span>
                        <span className="text-[10px] text-slate-400">{round.matches?.length} مباريات</span>
                      </div>

                      <div className="space-y-2">
                        {round.matches?.map((m) => (
                          <div
                            key={m.id}
                            className="p-2 rounded-lg bg-black/40 border border-white/5 text-xs flex items-center justify-between"
                          >
                            <span className="truncate font-bold text-white max-w-[90px]">{m.p1_display || m.player1_name || 'P1'}</span>
                            <span className="px-2 py-0.5 rounded bg-slate-800 font-mono font-bold text-cyan-400 text-[11px]">
                              {m.status === 'completed' ? `${m.score1} - ${m.score2}` : 'VS'}
                            </span>
                            <span className="truncate font-bold text-white max-w-[90px]">{m.p2_display || m.player2_name || 'P2'}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* TWO SEPARATE SECTIONS: COMPETITORS VS SPECTATORS */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* 1. COMPETITORS SECTION (المتنافسون في القرعة) */}
            <div className="dash-card border-cyan-500/25 bg-[#06080e]/95 p-4 space-y-3 shadow-lg">
              <div className="flex items-center justify-between border-b border-white/10 pb-2.5">
                <div className="flex items-center gap-2">
                  <Swords className="w-4 h-4 text-cyan-400" />
                  <h3 className="font-extrabold text-sm text-white">
                    المتنافسون في البطولة والقرعة ({bracketData.participants?.length || 0} / {bracketData.tournament.field_size})
                  </h3>
                </div>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-cyan-500/10 text-cyan-300 border border-cyan-400/25">
                  اللاعبون المعتمدون
                </span>
              </div>

              <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                {bracketData.participants && bracketData.participants.length > 0 ? (
                  bracketData.participants.map((p, idx) => {
                    const pAvatar = (p.user_id === user?.id ? user?.avatar_url : null) || p.avatar_url || null;
                    return (
                      <div
                        key={p.id}
                        className="p-2.5 rounded-xl bg-slate-900/90 border border-white/10 flex items-center justify-between text-xs hover:border-cyan-400/40 transition-all"
                      >
                        <div className="flex items-center gap-2.5 truncate">
                          <div className="w-7 h-7 rounded-full bg-slate-800 border border-cyan-400/40 flex items-center justify-center font-mono font-bold text-[10px] text-cyan-300 shrink-0 relative overflow-hidden">
                            {pAvatar && !String(pAvatar).includes('default_warrior.png') && (
                              <img
                                src={pAvatar}
                                alt={p.display_name || p.username || 'Player'}
                                className="w-full h-full rounded-full object-cover absolute inset-0 z-10"
                                onError={(e) => { e.currentTarget.style.display = 'none'; }}
                              />
                            )}
                            <span>{p.seed ? `#${p.seed}` : idx + 1}</span>
                          </div>
                          <div className="truncate">
                            <div className="font-bold text-white flex items-center gap-1.5 truncate">
                              <span>{p.display_name || p.username}</span>
                              {p.user_id === user?.id && (
                                <span className="text-[9px] font-bold px-1.5 py-0.2 rounded bg-cyan-500/20 text-cyan-300 border border-cyan-400/30">
                                  أنت (متنافس)
                                </span>
                              )}
                              {p.user_id === bracketData.tournament.organizer_id && (
                                <Crown className="w-3 h-3 text-amber-400 shrink-0" title="منظم البطولة" />
                              )}
                            </div>
                            <div className="text-[10px] font-mono text-slate-400">
                              CF: {p.cf_handle || 'غير موثق'} • {p.duel_rating || 1200} Elo
                            </div>
                          </div>
                        </div>

                        <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-cyan-500/15 text-cyan-300 border border-cyan-400/25 shrink-0">
                          {p.status === 'champion' ? '🏆 بطل' : 'متنافس'}
                        </span>
                      </div>
                    );
                  })
                ) : (
                  <div className="p-4 text-center text-xs text-slate-500">
                    لا يوجد متنافسون مسجلون بعد.
                  </div>
                )}
              </div>
            </div>

            {/* 2. SPECTATORS SECTION (المشاهدون والجمهور لايف) */}
            <div className="dash-card border-purple-500/25 bg-[#06080e]/95 p-4 space-y-3 shadow-lg">
              <div className="flex items-center justify-between border-b border-white/10 pb-2.5">
                <div className="flex items-center gap-2">
                  <Eye className="w-4 h-4 text-purple-400 animate-pulse" />
                  <h3 className="font-extrabold text-sm text-white">
                    المشاهدون والجمهور لايف ({bracketData.spectators?.length || 0} مشاهد)
                  </h3>
                </div>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-purple-500/10 text-purple-300 border border-purple-400/25 flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-purple-400 animate-ping" />
                  <span>متابعة حية</span>
                </span>
              </div>

              <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                {bracketData.spectators && bracketData.spectators.length > 0 ? (
                  bracketData.spectators.map((s) => {
                    const sAvatar = (s.user_id === user?.id ? user?.avatar_url : null) || s.avatar_url || null;
                    return (
                      <div
                        key={s.id}
                        className="p-2.5 rounded-xl bg-slate-900/90 border border-purple-500/20 flex items-center justify-between text-xs hover:border-purple-400/40 transition-all"
                      >
                        <div className="flex items-center gap-2.5 truncate">
                          <div className="w-7 h-7 rounded-full bg-slate-800 border border-purple-400/40 flex items-center justify-center font-mono font-bold text-[10px] text-purple-300 shrink-0 relative overflow-hidden">
                            {sAvatar && !String(sAvatar).includes('default_warrior.png') && (
                              <img
                                src={sAvatar}
                                alt={s.display_name || s.username || 'Spectator'}
                                className="w-full h-full rounded-full object-cover absolute inset-0 z-10"
                                onError={(e) => { e.currentTarget.style.display = 'none'; }}
                              />
                            )}
                            <span>{s.username ? s.username.slice(0, 2).toUpperCase() : 'SP'}</span>
                          </div>
                          <div className="truncate">
                            <div className="font-bold text-white flex items-center gap-1.5 truncate">
                              <span>{s.display_name || s.username}</span>
                              {s.user_id === user?.id && (
                                <span className="text-[9px] font-bold px-1.5 py-0.2 rounded bg-purple-500/20 text-purple-300 border border-purple-400/30">
                                  أنت (تشاهد الآن)
                                </span>
                              )}
                            </div>
                            <div className="text-[10px] font-mono text-slate-400">
                              {s.cf_handle ? `CF: ${s.cf_handle}` : 'مشاهد للمباريات'}
                            </div>
                          </div>
                        </div>

                        <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-purple-500/15 text-purple-300 border border-purple-400/25 shrink-0 flex items-center gap-1">
                          <Eye className="w-3 h-3 text-purple-400" />
                          <span>مشاهد لايف</span>
                        </span>
                      </div>
                    );
                  })
                ) : (
                  <div className="p-6 text-center text-xs text-slate-400 space-y-1">
                    <Eye className="w-6 h-6 text-slate-600 mx-auto mb-1" />
                    <div className="font-bold text-slate-300">لا يوجد مشاهدون آخرون حالياً</div>
                    <p className="text-[11px] text-slate-500">
                      شارك كود المشاهدة بالأعلى لدعوة الجمهور لمتابعة البطولة لايف!
                    </p>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      ) : (
        /* =====================================================================
            VIEW 2: LOBBY (List / Create / Join by Code)
           ===================================================================== */
        <div className="space-y-6 max-w-5xl mx-auto">
          {/* Header Title */}
          <div className="text-center space-y-2 py-4">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-500/10 border border-amber-400/30 text-amber-300 text-xs font-mono font-bold">
              <Trophy className="w-3.5 h-3.5" />
              <span>OFFICIAL TOURNAMENTS ARENA • بطولات عديلة الكبرى</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-black text-white tracking-tight">
              البطولات التنافسية (Tournaments & Leagues)
            </h1>
            <p className="text-xs sm:text-sm text-slate-400 max-w-2xl mx-auto">
              أنشئ بطولتك البرمجية بنظام خروج المغلوب (دور 16، 32، 64) أو بنظام دوري الكل ضد الكل، مع قرعة عشوائية كاملة واختيار تلقائي للمسائل حسب مستوى المشاركين وكودين منفصلين للمشاركة والمشاهدة!
            </p>
          </div>

          {/* Lobby Nav Tabs */}
          <div className="flex justify-center">
            <div className="inline-flex p-1 rounded-2xl bg-[#06080d]/90 border border-white/10 shadow-lg">
              <button
                onClick={() => setTab('list')}
                className={`px-5 py-2.5 rounded-xl text-xs font-extrabold transition-all flex items-center gap-2 ${
                  tab === 'list'
                    ? 'bg-gradient-to-r from-cyan-500 to-blue-600 text-white shadow-[0_0_15px_rgba(6,182,212,0.35)]'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <Trophy className="w-4 h-4" />
                <span>البطولات المتاحة</span>
              </button>
              <button
                onClick={() => setTab('create')}
                className={`px-5 py-2.5 rounded-xl text-xs font-extrabold transition-all flex items-center gap-2 ${
                  tab === 'create'
                    ? 'bg-gradient-to-r from-amber-500 to-orange-500 text-slate-950 shadow-[0_0_15px_rgba(245,158,11,0.35)] font-black'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <PlusCircle className="w-4 h-4" />
                <span>إنشاء بطولة جديدة</span>
              </button>
              <button
                onClick={() => setTab('join')}
                className={`px-5 py-2.5 rounded-xl text-xs font-extrabold transition-all flex items-center gap-2 ${
                  tab === 'join'
                    ? 'bg-gradient-to-r from-purple-500 to-pink-500 text-white shadow-[0_0_15px_rgba(168,85,247,0.35)]'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <Eye className="w-4 h-4" />
                <span>الدخول بكود دعوة أو مشاهدة</span>
              </button>
            </div>
          </div>

          {/* TAB 1: LIST OF TOURNAMENTS */}
          {tab === 'list' && (
            <div className="space-y-4">
              {loading ? (
                <div className="p-12 text-center text-slate-400 text-xs">
                  جارٍ تحميل البطولات...
                </div>
              ) : tournamentsList.length > 0 ? (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {tournamentsList.map((t) => (
                    <div
                      key={t.id}
                      className="dash-card border-white/10 hover:border-cyan-400/50 bg-[#070b14]/90 p-5 space-y-3 transition-all group flex flex-col justify-between shadow-lg"
                    >
                      <div className="space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <span className="px-2 py-0.5 rounded text-[10px] font-bold font-mono bg-cyan-500/15 text-cyan-300 border border-cyan-400/30">
                            {t.format === 'round_robin' || t.format === 'league' ? 'دوري الكل ضد الكل' : `خروج المغلوب (${t.field_size})`}
                          </span>
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            t.status === 'in_progress' ? 'bg-emerald-500/20 text-emerald-300' :
                            t.status === 'completed' ? 'bg-purple-500/20 text-purple-300' : 'bg-amber-500/20 text-amber-300'
                          }`}>
                            {t.status === 'in_progress' ? 'جارية الآن' : t.status === 'completed' ? 'منتهية' : 'مفتوحة للتسجيل'}
                          </span>
                        </div>

                        <h3 className="font-black text-lg text-white group-hover:text-cyan-300 transition-colors">
                          {t.name}
                        </h3>
                        <p className="text-xs text-slate-400 line-clamp-2">
                          {t.description || 'بطولة برمجية رسمية على منصة عديلة.'}
                        </p>
                      </div>

                      <div className="pt-3 border-t border-white/10 space-y-3">
                        <div className="flex items-center justify-between text-xs text-slate-400">
                          <span>المشاركون: <strong className="text-white font-mono">{t.participants_count || 1} / {t.field_size}</strong></span>
                          <span>المنظم: <strong className="text-white">{t.organizer_display || t.organizer_name}</strong></span>
                        </div>

                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setIsSpectatorMode(true);
                              fetchTournamentBracket(t.id);
                            }}
                            className="flex-1 py-2.5 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-purple-500/40 hover:border-purple-400 text-purple-200 hover:text-white font-extrabold text-xs flex items-center justify-center gap-2 transition-all shadow-md"
                          >
                            <Eye className="w-4 h-4 text-purple-400" />
                            <span>مشاهدة البطولة والنتائج (Spectate)</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="dash-card p-12 text-center space-y-3 border-dashed border-white/20">
                  <Trophy className="w-12 h-12 text-slate-600 mx-auto" />
                  <div className="font-bold text-white text-base">لا توجد بطولات نشطة حالياً</div>
                  <p className="text-xs text-slate-400">
                    كن أول من ينشئ بطولة تنافسية وشارك كود الدعوة مع أصدقائك!
                  </p>
                  <button
                    onClick={() => setTab('create')}
                    className="px-6 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-black text-xs transition-all shadow-lg"
                  >
                    إنشاء بطولة جديدة
                  </button>
                </div>
              )}
            </div>
          )}

          {/* TAB 2: CREATE TOURNAMENT FORM */}
          {tab === 'create' && (
            <form onSubmit={handleCreateTournament} className="dash-card border-amber-500/30 bg-[#070b14]/95 p-6 space-y-5 shadow-2xl">
              <div className="flex items-center gap-2 pb-3 border-b border-white/10">
                <PlusCircle className="w-5 h-5 text-amber-400" />
                <h2 className="font-extrabold text-lg text-white">
                  إعداد وإنشاء بطولة جديدة (Create Tournament)
                </h2>
              </div>

              {/* Tournament Name */}
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-300">اسم البطولة *</label>
                <input
                  type="text"
                  required
                  value={createForm.name}
                  onChange={(e) => setCreateForm({ ...createForm, name: e.target.value })}
                  placeholder="مثال: بطولة عديلة الرمضانية للتنافس البرمجي"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-900 border border-white/10 text-white text-xs font-bold focus:border-cyan-400 focus:outline-none"
                />
              </div>

              {/* Tournament Description */}
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-300">وصف البطولة وقواعدها</label>
                <textarea
                  rows="2"
                  value={createForm.description}
                  onChange={(e) => setCreateForm({ ...createForm, description: e.target.value })}
                  placeholder="وصف مختصر للبطولة ونظام التحكيم..."
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-900 border border-white/10 text-white text-xs focus:border-cyan-400 focus:outline-none resize-none"
                />
              </div>

              {/* Format & Size Selection */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {/* Format: Single Elimination vs Round Robin */}
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-300">نظام البطولة (Tournament Format)</label>
                  <select
                    value={createForm.format}
                    onChange={(e) => {
                      const nextFmt = e.target.value;
                      setCreateForm({
                        ...createForm,
                        format: nextFmt,
                        field_size: nextFmt === 'round_robin' ? 6 : 16
                      });
                    }}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-900 border border-white/10 text-white text-xs font-bold focus:border-cyan-400 focus:outline-none"
                  >
                    <option value="single_elimination">خروج المغلوب المباشر (Knockout Bracket Tree)</option>
                    <option value="round_robin">دوري الكل ضد الكل (Round-Robin League Table)</option>
                  </select>
                </div>

                {/* Field Size: 16, 32, 64 or League sizes */}
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-300">
                    {createForm.format === 'round_robin' ? 'عدد المشاركين في الدوري' : 'عدد الأدوار الإقصائية (Field Size)'}
                  </label>
                  <select
                    value={createForm.field_size}
                    onChange={(e) => setCreateForm({ ...createForm, field_size: Number(e.target.value) })}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-900 border border-white/10 text-white text-xs font-bold focus:border-cyan-400 focus:outline-none"
                  >
                    {createForm.format === 'round_robin' ? (
                      <>
                        <option value={4}>دوري 4 مشاركين (3 جولات)</option>
                        <option value={6}>دوري 6 مشاركين (5 جولات)</option>
                        <option value={8}>دوري 8 مشاركين (7 جولات)</option>
                        <option value={10}>دوري 10 مشاركين (9 جولات)</option>
                        <option value={12}>دوري 12 مشاركاً (11 جولة)</option>
                        <option value={16}>دوري 16 مشاركاً (15 جولة)</option>
                      </>
                    ) : (
                      <>
                        <option value={4}>نصف النهائي (Semi-Finals) • 4 متسابقين</option>
                        <option value={8}>دور الـ 8 (Quarter-Finals) • 8 متسابقين</option>
                        <option value={16}>دور الـ 16 (Round of 16) • 16 متسابق</option>
                        <option value={32}>دور الـ 32 (Round of 32) • 32 متسابق</option>
                        <option value={64}>دور الـ 64 (Round of 64) • 64 متسابق كبار</option>
                      </>
                    )}
                  </select>
                </div>
              </div>

              {/* Problems & Duration */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-300">عدد المسائل لكل مواجهة</label>
                  <select
                    value={createForm.problem_count}
                    onChange={(e) => setCreateForm({ ...createForm, problem_count: Number(e.target.value) })}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-900 border border-white/10 text-white text-xs font-bold focus:border-cyan-400 focus:outline-none"
                  >
                    <option value={1}>مسألة واحدة (مواجهة سريعة)</option>
                    <option value={2}>مسألتان</option>
                    <option value={3}>3 مسائل (موصى بها)</option>
                    <option value={4}>4 مسائل</option>
                    <option value={5}>5 مسائل كاملة</option>
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-300">مدة المواجهة (دقيقة)</label>
                  <select
                    value={createForm.match_duration_minutes}
                    onChange={(e) => setCreateForm({ ...createForm, match_duration_minutes: Number(e.target.value) })}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-900 border border-white/10 text-white text-xs font-bold focus:border-cyan-400 focus:outline-none"
                  >
                    <option value={30}>30 دقيقة</option>
                    <option value={45}>45 دقيقة (قياسي)</option>
                    <option value={60}>60 دقيقة (ساعة كاملة)</option>
                    <option value={90}>90 دقيقة</option>
                    <option value={120}>120 دقيقة (ساعتان)</option>
                  </select>
                </div>
              </div>

              {/* Topics / Tags */}
              <div className="space-y-2">
                <label className="text-xs font-bold text-slate-300">
                  توبيكات ومواضيع المسائل (سيتم تحديد ريت المسائل بناءً على متوسط ريت المشتركين):
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {availableTags.map((t) => {
                    const isSelected = createForm.problem_tags.includes(t);
                    return (
                      <button
                        key={t}
                        type="button"
                        onClick={() => {
                          const nextTags = isSelected
                            ? createForm.problem_tags.filter(item => item !== t)
                            : [...createForm.problem_tags, t];
                          setCreateForm({ ...createForm, problem_tags: nextTags });
                        }}
                        className={`px-2.5 py-1 rounded-lg text-xs font-mono font-bold transition-all border ${
                          isSelected
                            ? 'bg-amber-500/20 border-amber-400 text-amber-300'
                            : 'bg-slate-900 border-white/10 text-slate-400 hover:text-white'
                        }`}
                      >
                        #{t}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Notice */}
              <div className="p-3.5 rounded-xl bg-cyan-500/10 border border-cyan-400/25 text-xs text-cyan-200 flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-cyan-400 shrink-0" />
                <span>
                  بمجرد إنشاء البطولة، سيتم توليد <strong>كود للمتسابقين</strong> و <strong>كود للمشاهدين</strong>. وعند اكتمال التسجيل، ستقوم المنصة بإجراء القرعة وتوزيع المنافسين عشوائياً واختيار مسائل مناسبة تماماً لمتوسط ريت المشاركين!
                </span>
              </div>

              <button
                type="submit"
                disabled={creating}
                className="w-full py-3 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-slate-950 font-black text-sm flex items-center justify-center gap-2 shadow-[0_0_25px_rgba(245,158,11,0.4)] transition-all disabled:opacity-50"
              >
                <PlusCircle className="w-5 h-5" />
                <span>{creating ? 'جارٍ إنشاء البطولة...' : 'تأكيد وإنشاء البطولة وتوليد الأكواد'}</span>
              </button>
            </form>
          )}

          {/* TAB 3: JOIN BY CODE (Player or Spectator) */}
          {tab === 'join' && (
            <div className="dash-card border-purple-500/30 bg-[#070b14]/95 p-6 max-w-xl mx-auto space-y-5 shadow-2xl">
              <div className="flex items-center gap-2 pb-3 border-b border-white/10">
                <Eye className="w-5 h-5 text-purple-400" />
                <h2 className="font-extrabold text-lg text-white">
                  الدخول بكود دعوة أو كود مشاهدة (Join or Spectate)
                </h2>
              </div>

              <p className="text-xs text-slate-400">
                أدخل الكود الذي استلمته من منظم البطولة. إذا كان كود مشاركة ستدخل كمتسابق، وإذا كان كود مشاهدة ستدخل مباشرة لمتابعة الشجرة والمباريات لايف!
              </p>

              <form onSubmit={handleEnterByCode} className="space-y-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-300">أدخل كود البطولة (مثال: TRN-XXXX أو SPEC-XXXX)</label>
                  <input
                    type="text"
                    required
                    value={codeInput}
                    onChange={(e) => setCodeInput(e.target.value.toUpperCase())}
                    placeholder="TRN-XXXXXX أو SPEC-XXXXXX"
                    className="w-full px-4 py-3 rounded-xl bg-slate-900 border border-purple-500/40 text-white font-mono font-black text-center text-lg tracking-widest focus:border-purple-400 focus:outline-none"
                  />
                </div>

                <button
                  type="submit"
                  disabled={joiningCode || !codeInput.trim()}
                  className="w-full py-3 rounded-xl bg-gradient-to-r from-purple-500 to-pink-600 hover:from-purple-400 hover:to-pink-500 text-white font-black text-sm flex items-center justify-center gap-2 shadow-[0_0_20px_rgba(168,85,247,0.4)] transition-all disabled:opacity-50"
                >
                  <Eye className="w-4 h-4" />
                  <span>{joiningCode ? 'جارٍ التحقق من الكود...' : 'دخول البطولة'}</span>
                </button>
              </form>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
