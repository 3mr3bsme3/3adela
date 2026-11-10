import React, { useState, useEffect, useRef } from 'react';
import { 
  Swords, 
  Send, 
  ExternalLink, 
  Clock, 
  Terminal, 
  Sparkles,
  PlusCircle,
  LogIn,
  CheckCircle2,
  XCircle,
  RefreshCw,
  AlertCircle,
  Copy, 
  Check, 
  Timer,
  LogOut,
  Flame,
  Trophy,
  Frown,
  Activity
} from 'lucide-react';
import api from '../services/api';
import socket from '../services/socket';

export default function DuelsPage({ user, onRequireLogin, onRequireVerification }) {
  // Restore active duel from localStorage if exists
  const [activeDuel, setActiveDuel] = useState(() => {
    try {
      const saved = localStorage.getItem('3adela_active_duel');
      return saved ? JSON.parse(saved) : null;
    } catch (e) {
      return null;
    }
  });

  const [roomCodeInput, setRoomCodeInput] = useState('');
  const [creating, setCreating] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);

  // Match Configuration state: Default to 1 problem and 15 mins (Speed Race)
  const [problemCount, setProblemCount] = useState(1);
  const [selectedDuration, setSelectedDuration] = useState(15);
  const [minRating, setMinRating] = useState(1000);
  const [maxRating, setMaxRating] = useState(1400);
  const [selectedTags, setSelectedTags] = useState(['greedy', 'math']);

  // Match Ready, Countdown & Live State
  const [p1Ready, setP1Ready] = useState(false);
  const [p2Ready, setP2Ready] = useState(false);
  const [countdownSeconds, setCountdownSeconds] = useState(null);
  const [matchStarted, setMatchStarted] = useState(false);
  const [timeLeft, setTimeLeft] = useState(900);

  // Live Submissions & Match Outcome
  const [submissionsLog, setSubmissionsLog] = useState([]);
  const [matchOutcome, setMatchOutcome] = useState(null);
  const [solvedProblemIds, setSolvedProblemIds] = useState({ p1: [], p2: [] });

  const [messages, setMessages] = useState([]);
  const [inputMsg, setInputMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState(null);
  const [submissionBanner, setSubmissionBanner] = useState(null);

  const chatBottomRef = useRef(null);

  const availableTags = ['dp', 'greedy', 'math', 'graphs', 'data structures', 'binary search', 'trees', 'strings', 'number theory', 'sortings', 'brute force'];

  // Check if current user is Codeforces verified
  const isCfVerified = user?.cf_verified && user?.cf_handle;

  // Toggle Tag
  const toggleTag = (tag) => {
    if (selectedTags.includes(tag)) {
      setSelectedTags(selectedTags.filter(t => t !== tag));
    } else {
      setSelectedTags([...selectedTags, tag]);
    }
  };

  // 1. Sync & Restore Active Duel from backend on mount
  useEffect(() => {
    if (!user) return;

    api.get('/duels/active')
      .then(res => {
        if (res.data?.activeDuel) {
          const match = res.data.activeDuel;
          setActiveDuel(match);
          localStorage.setItem('3adela_active_duel', JSON.stringify(match));
          setP1Ready(Boolean(match.p1_ready));
          setP2Ready(Boolean(match.p2_ready));

          // If match already concluded in DB
          if (match.result === 'win_p1' || match.result === 'win_p2') {
            const isP1 = match.result === 'win_p1';
            setMatchOutcome({
              winnerId: match.winner_id,
              winnerName: isP1 ? (match.p1_display || match.player1_name) : (match.p2_display || match.player2_name),
              loserId: isP1 ? match.player2_id : match.player1_id,
              loserName: isP1 ? (match.p2_display || match.player2_name) : (match.p1_display || match.player1_name),
              isP1Winner: isP1,
              winnerRatingDelta: isP1 ? match.player1_rating_delta : match.player2_rating_delta,
              loserRatingDelta: isP1 ? match.player2_rating_delta : match.player1_rating_delta
            });
          }

          if (match.start_time) {
            setMatchStarted(true);
            const startMs = new Date(match.start_time).getTime();
            const elapsed = Math.floor((Date.now() - startMs) / 1000);
            const remaining = Math.max(0, (match.duration_seconds || 900) - elapsed);
            setTimeLeft(remaining);
          }

          // Fetch persistent submissions log from DB
          api.get(`/duels/${match.id}/submissions`).then(subRes => {
            if (Array.isArray(subRes.data)) {
              setSubmissionsLog(subRes.data.map(s => ({
                id: s.id,
                submissionId: s.cf_submission_id,
                userId: s.user_id,
                userName: s.display_name || s.username,
                isP1: s.user_id === match.player1_id,
                problemName: s.problem_name,
                verdict: s.verdict,
                passedTestCount: s.passed_test_count,
                time: new Date(s.submitted_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
              })));

              const p1Solved = subRes.data.filter(s => s.user_id === match.player1_id && s.verdict === 'OK').map(s => s.problem_name);
              const p2Solved = subRes.data.filter(s => s.user_id === match.player2_id && s.verdict === 'OK').map(s => s.problem_name);
              setSolvedProblemIds({ p1: [...new Set(p1Solved)], p2: [...new Set(p2Solved)] });
            }
          }).catch(() => {});

          // Fetch persistent chat messages from DB
          api.get(`/duels/${match.id}/chat`).then(chatRes => {
            if (Array.isArray(chatRes.data)) {
              setMessages(chatRes.data);
            }
          }).catch(() => {});

        } else {
          // If local active duel is finished or not in progress, clear it
          if (activeDuel && activeDuel.result !== 'in_progress') {
            setActiveDuel(null);
            localStorage.removeItem('3adela_active_duel');
          }
        }
      })
      .catch(() => {});
  }, [user]);

  // Keep localStorage in sync with activeDuel
  useEffect(() => {
    if (activeDuel) {
      localStorage.setItem('3adela_active_duel', JSON.stringify(activeDuel));
    } else {
      localStorage.removeItem('3adela_active_duel');
    }
  }, [activeDuel]);

  // 2. Real-time Socket.io lifecycle for the active room
  useEffect(() => {
    if (!activeDuel?.id) return;

    // Join room via socket
    socket.emit('join_duel_room', { roomId: activeDuel.id, user });

    // Sync match state (e.g. when Player 2 enters)
    const onMatchStateUpdated = (updatedMatch) => {
      setActiveDuel(prev => ({ ...prev, ...updatedMatch }));
      setP1Ready(Boolean(updatedMatch.p1_ready));
      setP2Ready(Boolean(updatedMatch.p2_ready));
      if (updatedMatch.start_time) {
        setMatchStarted(true);
      }
    };

    // Ready status changed by either player
    const onReadyStatusChanged = ({ p1Ready: r1, p2Ready: r2 }) => {
      setP1Ready(Boolean(r1));
      setP2Ready(Boolean(r2));
    };

    // 5-Second Countdown Tick
    const onCountdownTick = ({ secondsLeft }) => {
      setCountdownSeconds(secondsLeft);
    };

    // Countdown cancelled
    const onCountdownCancelled = ({ message }) => {
      setCountdownSeconds(null);
      if (message) {
        setMessages(prev => [...prev, { sender: 'System', text: message, time: 'الآن' }]);
      }
    };

    // Duel Officially Started
    const onDuelStarted = ({ startTime, match }) => {
      setCountdownSeconds(null);
      setMatchStarted(true);
      if (match) {
        setActiveDuel(match);
        setTimeLeft(match.duration_seconds || 900);
      }
      setMessages(prev => [
        ...prev,
        { sender: 'System', text: 'انطلق التايمر وبدأت المبارزة الآن! المسائل متاحة بالأسفل.', time: 'الآن' }
      ]);
    };

    // Live Submission Event received from Codeforces background watcher
    const onSubmissionEvent = (data) => {
      // Update or prepend to submissions log
      setSubmissionsLog(prev => {
        const existingIdx = prev.findIndex(s => String(s.submissionId) === String(data.submissionId));
        if (existingIdx !== -1) {
          const updated = [...prev];
          updated[existingIdx] = { ...updated[existingIdx], ...data };
          return updated;
        }
        return [data, ...prev];
      });

      // Pop-up banner notification
      let verdictArabic = 'حل جديد';
      let bannerColor = 'bg-blue-500/20 border-blue-400 text-blue-300';
      if (data.verdict === 'OK') {
        verdictArabic = `✅ ${data.userName} جاب Accepted في مسألة ${data.problemName}!`;
        bannerColor = 'bg-emerald-500/20 border-emerald-400 text-emerald-300';

        // Update solved problems
        setSolvedProblemIds(prev => ({
          ...prev,
          [data.isP1 ? 'p1' : 'p2']: [...new Set([...prev[data.isP1 ? 'p1' : 'p2'], data.problemName])]
        }));
      } else if (data.verdict === 'WRONG_ANSWER') {
        verdictArabic = `❌ ${data.userName} حصل على Wrong Answer في مسألة ${data.problemName} (اختبار ${data.passedTestCount + 1})`;
        bannerColor = 'bg-red-500/20 border-red-400 text-red-300';
      } else if (data.verdict === 'TIME_LIMIT_EXCEEDED') {
        verdictArabic = `⏱️ ${data.userName} حصل على Time Limit Exceeded في مسألة ${data.problemName}`;
        bannerColor = 'bg-amber-500/20 border-amber-400 text-amber-300';
      } else if (data.verdict === 'COMPILATION_ERROR') {
        verdictArabic = `⚠️ ${data.userName} حصل على Compilation Error في مسألة ${data.problemName}`;
        bannerColor = 'bg-orange-500/20 border-orange-400 text-orange-300';
      } else if (data.verdict === 'TESTING') {
        verdictArabic = `🔄 ${data.userName} يتم فحص حله (Testing) في مسألة ${data.problemName}...`;
        bannerColor = 'bg-cyan-500/20 border-cyan-400 text-cyan-300';
      } else {
        verdictArabic = `📝 ${data.userName} قدم حلاً على ${data.problemName}: ${data.verdict}`;
      }

      setSubmissionBanner({ text: verdictArabic, color: bannerColor });
      setTimeout(() => setSubmissionBanner(null), 5000);

      // Add to chat as system notice
      setMessages(prev => [
        ...prev,
        { sender: 'CF Judge', text: verdictArabic, time: data.time || 'الآن' }
      ]);
    };

    // Duel Concluded with Winner and Loser
    const onDuelConcluded = (outcome) => {
      setMatchOutcome(outcome);
      setActiveDuel(prev => ({ ...prev, result: outcome.isP1Winner ? 'win_p1' : 'win_p2', winner_id: outcome.winnerId }));
    };

    // New Chat Message via Socket
    const onNewChatMessage = (msg) => {
      setMessages(prev => [...prev, msg]);
    };

    socket.on('match_state_updated', onMatchStateUpdated);
    socket.on('ready_status_changed', onReadyStatusChanged);
    socket.on('duel_countdown_tick', onCountdownTick);
    socket.on('duel_countdown_cancelled', onCountdownCancelled);
    socket.on('duel_started', onDuelStarted);
    socket.on('duel_submission_event', onSubmissionEvent);
    socket.on('duel_concluded', onDuelConcluded);
    socket.on('new_chat_message', onNewChatMessage);

    return () => {
      socket.off('match_state_updated', onMatchStateUpdated);
      socket.off('ready_status_changed', onReadyStatusChanged);
      socket.off('duel_countdown_tick', onCountdownTick);
      socket.off('duel_countdown_cancelled', onCountdownCancelled);
      socket.off('duel_started', onDuelStarted);
      socket.off('duel_submission_event', onSubmissionEvent);
      socket.off('duel_concluded', onDuelConcluded);
      socket.off('new_chat_message', onNewChatMessage);
    };
  }, [activeDuel?.id, user]);

  // Scroll chat to bottom on new messages
  useEffect(() => {
    chatBottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  // Precise synchronized wall-clock countdown based on start_time
  useEffect(() => {
    if (!matchStarted || !activeDuel?.start_time || activeDuel.result !== 'in_progress') return;

    const updateClock = () => {
      const startMs = new Date(activeDuel.start_time).getTime();
      const elapsed = Math.floor((Date.now() - startMs) / 1000);
      const totalSec = activeDuel.duration_seconds || 900;
      const rem = Math.max(0, totalSec - elapsed);
      setTimeLeft(rem);
    };

    updateClock();
    const timer = setInterval(updateClock, 1000);
    return () => clearInterval(timer);
  }, [matchStarted, activeDuel?.start_time, activeDuel?.duration_seconds, activeDuel?.result]);

  // 3. Create a duel room
  const handleCreateRoom = async () => {
    if (!user) {
      onRequireLogin();
      return;
    }
    if (!isCfVerified) {
      onRequireVerification();
      return;
    }

    setCreating(true);
    setErrorMsg(null);
    try {
      const res = await api.post('/duels/create', {
        problemCount: parseInt(problemCount, 10),
        minRating: parseInt(minRating, 10),
        maxRating: parseInt(maxRating, 10),
        tags: selectedTags,
        durationMinutes: parseInt(selectedDuration, 10),
        isRanked: true
      });

      const matchRes = await api.get(`/duels/${res.data.matchId}`);
      setActiveDuel(matchRes.data);
      localStorage.setItem('3adela_active_duel', JSON.stringify(matchRes.data));
      setP1Ready(false);
      setP2Ready(false);
      setMatchStarted(false);
      setMatchOutcome(null);
      setSubmissionsLog([]);
      setMessages([]);
      setTimeLeft(matchRes.data.duration_seconds || (selectedDuration * 60));
      setMessages([
        { sender: 'System', text: `تم إنشاء الغرفة بنجاح بكود [ ${res.data.roomCode} ]. انسخ الكود وأرسله لمنافسك!`, time: 'الآن' }
      ]);
    } catch (err) {
      setErrorMsg(err.response?.data?.message || 'فشل إنشاء الغرفة.');
    } finally {
      setCreating(false);
    }
  };

  // 4. Join a duel room by code
  const handleJoinRoom = async (e) => {
    e.preventDefault();
    if (!user) {
      onRequireLogin();
      return;
    }
    if (!isCfVerified) {
      onRequireVerification();
      return;
    }
    if (!roomCodeInput.trim()) return;

    setErrorMsg(null);
    try {
      const res = await api.post('/duels/join', { roomCode: roomCodeInput.trim().toUpperCase() });
      const matchRes = await api.get(`/duels/${res.data.matchId}`);
      setActiveDuel(matchRes.data);
      localStorage.setItem('3adela_active_duel', JSON.stringify(matchRes.data));
      setP1Ready(Boolean(matchRes.data.p1_ready));
      setP2Ready(Boolean(matchRes.data.p2_ready));
      setMatchStarted(Boolean(matchRes.data.start_time));
      setMatchOutcome(null);
      setSubmissionsLog([]);
      setTimeLeft(matchRes.data.duration_seconds || 900);
      setMessages([
        { sender: 'System', text: 'تم الانضمام للغرفة بنجاح! اضغط Ready لبدء العد التنازلي.', time: 'الآن' }
      ]);
    } catch (err) {
      setErrorMsg(err.response?.data?.message || 'الغرفة غير موجودة أو مكتملة.');
    }
  };

  // 5. Copy Room Code (not URL)
  const handleCopyRoomCode = () => {
    if (!activeDuel?.room_code) return;
    navigator.clipboard.writeText(activeDuel.room_code);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 2000);
  };

  // 6. Toggle Ready state via Socket.io
  const handleToggleReady = () => {
    if (!activeDuel || !user) return;
    const isP1 = user.id === activeDuel.player1_id;
    const currentReady = isP1 ? p1Ready : p2Ready;
    const nextReady = !currentReady;

    socket.emit('toggle_ready', {
      roomId: activeDuel.id,
      userId: user.id,
      isReady: nextReady
    });
  };

  // 7. Explicit Leave / Cancel Room
  const handleLeaveRoom = async () => {
    if (!activeDuel || !user) return;
    if (!window.confirm('هل أنت متأكد من مغادرة هذه الغرفة؟')) return;

    try {
      await api.post(`/duels/${activeDuel.id}/leave`);
      socket.emit('leave_duel_room', {
        roomId: activeDuel.id,
        userId: user.id,
        username: user.display_name || user.username
      });
    } catch (e) {
      // Ignore
    } finally {
      localStorage.removeItem('3adela_active_duel');
      setActiveDuel(null);
      setP1Ready(false);
      setP2Ready(false);
      setMatchStarted(false);
      setCountdownSeconds(null);
      setMatchOutcome(null);
      setSubmissionsLog([]);
      setMessages([]);
    }
  };

  // 8. Manual Force-Check Submissions on Codeforces
  const handleCheckSubmissions = async () => {
    if (!activeDuel) return;
    try {
      const res = await api.post(`/duels/${activeDuel.id}/poll`);
      if (res.data.status === 'win_p1' || res.data.status === 'win_p2') {
        const refreshed = await api.get(`/duels/${activeDuel.id}`);
        setActiveDuel(refreshed.data);
      }
    } catch (err) {
      // Ignore
    }
  };

  // 9. Send Chat Message via Socket.io (persisted in DB)
  const handleSendMessage = (e) => {
    e.preventDefault();
    if (!inputMsg.trim() || !activeDuel) return;

    socket.emit('duel_chat_message', {
      roomId: activeDuel.id,
      userId: user?.id,
      sender: user?.display_name || user?.username || 'مبارز',
      text: inputMsg.trim()
    });

    setInputMsg('');
  };

  const formatTime = (secs) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  const isUserWinner = matchOutcome && user && matchOutcome.winnerId === user.id;
  const isUserLoser = matchOutcome && user && matchOutcome.loserId === user.id;

  return (
    <div className="space-y-6">
      
      {/* Top Banner / Verification Warning */}
      {!isCfVerified && (
        <div className="cyber-card rounded-2xl p-4 border-amber-500/40 bg-amber-950/20 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2.5 text-amber-300">
            <AlertCircle className="w-5 h-5 shrink-0" />
            <span>تنبيه هام: يجب أولاً ربط وتوثيق حسابك على Codeforces قبل إنشاء أو خوض أي دويل.</span>
          </div>
          <button
            onClick={onRequireVerification}
            className="px-4 py-2 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 font-bold border border-amber-500/40 transition-all shrink-0"
          >
            توثيق حسابي الآن ↗
          </button>
        </div>
      )}

      {/* Floating Live Submission Alert Banner */}
      {submissionBanner && (
        <div className={`p-4 rounded-xl border text-xs font-bold shadow-2xl flex items-center gap-2.5 transition-all animate-bounce ${submissionBanner.color}`}>
          <Activity className="w-4 h-4 shrink-0" />
          <span>{submissionBanner.text}</span>
        </div>
      )}

      {/* WINNER / LOSER CELEBRATION MODAL */}
      {matchOutcome && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-md p-4 animate-fadeIn">
          <div className={`w-full max-w-lg rounded-3xl p-8 border-2 shadow-2xl text-center space-y-6 relative overflow-hidden ${
            matchOutcome.isDraw
              ? 'bg-gradient-to-b from-[#19192E] to-[#0A0917] border-purple-500 shadow-purple-500/30'
              : isUserWinner 
                ? 'bg-gradient-to-b from-[#140D2E] via-[#0B1527] to-[#0A0917] border-amber-400 shadow-amber-500/30' 
                : 'bg-gradient-to-b from-[#1B0F1B] via-[#120B1A] to-[#0A0917] border-pink-500/60 shadow-pink-500/20'
          }`}>
            <div className="flex justify-center">
              {matchOutcome.isDraw ? (
                <div className="w-20 h-20 rounded-full bg-purple-500/20 border-2 border-purple-400 flex items-center justify-center text-4xl shadow-xl shadow-purple-500/40">
                  🤝
                </div>
              ) : isUserWinner ? (
                <div className="w-20 h-20 rounded-full bg-amber-400/20 border-2 border-amber-400 flex items-center justify-center text-4xl shadow-xl shadow-amber-400/40 animate-bounce">
                  🏆
                </div>
              ) : (
                <div className="w-20 h-20 rounded-full bg-pink-500/20 border-2 border-pink-500 flex items-center justify-center text-4xl shadow-xl shadow-pink-500/30">
                  💔
                </div>
              )}
            </div>

            <div className="space-y-2">
              <h2 className="text-3xl font-black font-gaming tracking-wide">
                {matchOutcome.isDraw ? (
                  <span className="text-purple-300">انتهت المبارزة بالتعادل!</span>
                ) : isUserWinner ? (
                  <span className="text-transparent bg-clip-text bg-gradient-to-r from-amber-300 via-yellow-200 to-amber-500">
                    مبروك! لقد فزت في المبارزة! 🎉
                  </span>
                ) : (
                  <span className="text-transparent bg-clip-text bg-gradient-to-r from-pink-400 via-red-300 to-slate-200">
                    للأسف! لقد خسرت هذه المبارزة 💔
                  </span>
                )}
              </h2>
              <p className="text-xs text-slate-300 max-w-md mx-auto leading-relaxed">
                {matchOutcome.isDraw
                  ? 'انتهى الوقت المحدد للمبارزة وتساوت نتائج المتنافسين.'
                  : isUserWinner
                    ? `أداء أسطوري! قمت بحل المسألة والوصول إلى Accepted على Codeforces بنجاح قبل المنافس.`
                    : `قام ${matchOutcome.winnerName || 'المنافس'} بحل المسألة أولاً ونيل الـ Accepted. حظاً أوفر في المرة القادمة!`}
              </p>
            </div>

            {/* Elo Rating Delta Box */}
            {!matchOutcome.isDraw && (
              <div className="grid grid-cols-2 gap-4 bg-[#100E26] p-4 rounded-2xl border border-purple-900/40">
                <div>
                  <div className="text-[11px] text-slate-400 mb-0.5">الفائز (Winner)</div>
                  <div className="font-bold text-xs text-emerald-400">{matchOutcome.winnerName}</div>
                  <div className="text-sm font-mono font-black text-amber-400 mt-1">
                    +{matchOutcome.winnerRatingDelta || 32} Elo
                  </div>
                </div>
                <div className="border-r border-purple-900/40 pr-4">
                  <div className="text-[11px] text-slate-400 mb-0.5">الوصيف (Runner-up)</div>
                  <div className="font-bold text-xs text-slate-300">{matchOutcome.loserName}</div>
                  <div className="text-sm font-mono font-black text-red-400 mt-1">
                    {matchOutcome.loserRatingDelta || -32} Elo
                  </div>
                </div>
              </div>
            )}

            <div className="flex items-center justify-center gap-3 pt-2">
              <button
                onClick={handleLeaveRoom}
                className="px-6 py-3 rounded-xl bg-gradient-to-r from-cyan-400 via-purple-600 to-pink-500 text-white font-bold text-xs tracking-wider shadow-lg shadow-purple-500/25 hover:opacity-95 transition-all"
              >
                بدء مبارزة جديدة الآن
              </button>
              <button
                onClick={() => setMatchOutcome(null)}
                className="px-4 py-3 rounded-xl bg-[#1D1B36] border border-purple-800/60 text-slate-300 font-semibold text-xs hover:border-cyan-400 transition-all"
              >
                مراجعة شاشة المبارزة
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Header */}
      <div className="flex flex-col md:flex-row items-center justify-between gap-4 border-b border-purple-900/40 pb-4">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-xl md:text-2xl font-bold font-gaming text-white">
              ساحة المبارزات المباشرة (Clashforces Arena)
            </h2>
            <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-cyan-500/10 text-cyan-300 border border-cyan-500/30">
              Live Auto-Judging (1.5s)
            </span>
          </div>
          <p className="text-xs text-slate-400 mt-0.5">
            فحص لحظي مباشر لكافة حلول Codeforces • تايمر متزامن وشات دائم للغرفة.
          </p>
        </div>

        {activeDuel && matchStarted && (
          <div className="flex items-center gap-3 bg-[#121124] px-5 py-2.5 rounded-2xl border border-purple-800/40 shadow-lg">
            <Timer className="w-5 h-5 text-cyan-400 animate-spin" style={{ animationDuration: '8s' }} />
            <div>
              <div className="text-[10px] text-slate-400 font-bold uppercase tracking-wider">الوقت المتبقي المتزامن</div>
              <div className="font-gaming font-black text-2xl text-transparent bg-clip-text bg-gradient-to-r from-cyan-400 to-pink-400 tracking-wider">
                {formatTime(timeLeft)}
              </div>
            </div>
          </div>
        )}
      </div>

      {errorMsg && (
        <div className="p-3 bg-red-500/10 border border-red-500/40 rounded-xl text-xs text-red-300 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* ================= LOBBY: CREATE / JOIN ================= */}
      {!activeDuel ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          
          {/* Create Match (7 Cols) */}
          <div className="lg:col-span-7 cyber-card rounded-2xl p-6 space-y-5">
            <div className="flex items-center justify-between border-b border-purple-900/30 pb-3">
              <div className="flex items-center gap-2 font-bold text-sm text-white">
                <PlusCircle className="w-5 h-5 text-cyan-400" />
                <span>إنشاء غرفة مبارزة مخصصة</span>
              </div>
              <span className="text-xs text-purple-400 font-mono">1v1 Real-time</span>
            </div>

            {/* Problem Count */}
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5">عدد المسائل</label>
              <div className="grid grid-cols-4 gap-2">
                {[1, 2, 3, 5].map((count) => (
                  <button
                    key={count}
                    type="button"
                    onClick={() => setProblemCount(count)}
                    className={`py-2 rounded-xl text-xs font-bold transition-all border ${
                      problemCount === count
                        ? 'bg-purple-600 border-purple-500 text-white shadow-md'
                        : 'bg-[#100E26] border-purple-900/50 text-slate-400 hover:text-white'
                    }`}
                  >
                    {count} {count === 1 ? 'مسألة (Speed Race)' : 'مسائل'}
                  </button>
                ))}
              </div>
            </div>

            {/* Duration Selector */}
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                مدة المبارزة المطلوبة (Match Duration)
              </label>
              <div className="grid grid-cols-5 gap-2">
                {[
                  { label: '15 دقيقة', val: 15 },
                  { label: '30 دقيقة', val: 30 },
                  { label: '45 دقيقة', val: 45 },
                  { label: 'ساعة', val: 60 },
                  { label: 'ساعتان', val: 120 }
                ].map((dur) => (
                  <button
                    key={dur.val}
                    type="button"
                    onClick={() => setSelectedDuration(dur.val)}
                    className={`py-2 rounded-xl text-xs font-bold transition-all border ${
                      selectedDuration === dur.val
                        ? 'bg-cyan-500 border-cyan-400 text-slate-900 shadow-md shadow-cyan-500/25'
                        : 'bg-[#100E26] border-purple-900/50 text-slate-400 hover:text-white'
                    }`}
                  >
                    {dur.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Rating Range Slider / Inputs */}
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">أدنى ريتنج (Min Rating)</label>
                <input
                  type="number"
                  step="100"
                  min="800"
                  max="3000"
                  value={minRating}
                  onChange={(e) => setMinRating(e.target.value)}
                  className="w-full bg-[#100E26] border border-purple-900/50 rounded-xl px-3.5 py-2 text-xs text-white font-mono focus:outline-none focus:border-cyan-400"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">أقصى ريتنج (Max Rating)</label>
                <input
                  type="number"
                  step="100"
                  min="800"
                  max="3500"
                  value={maxRating}
                  onChange={(e) => setMaxRating(e.target.value)}
                  className="w-full bg-[#100E26] border border-purple-900/50 rounded-xl px-3.5 py-2 text-xs text-white font-mono focus:outline-none focus:border-cyan-400"
                />
              </div>
            </div>

            {/* Topics / Tags Selection */}
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                اختيار التوبيكس المسموحة (Topics &amp; Tags)
              </label>
              <div className="flex flex-wrap gap-1.5 max-h-36 overflow-y-auto p-1">
                {availableTags.map((tag) => {
                  const isSelected = selectedTags.includes(tag);
                  return (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => toggleTag(tag)}
                      className={`px-3 py-1 rounded-lg text-[11px] font-mono transition-all border ${
                        isSelected
                          ? 'bg-cyan-500/20 border-cyan-400 text-cyan-300'
                          : 'bg-[#100E26] border-purple-900/40 text-slate-400 hover:border-purple-600'
                      }`}
                    >
                      {tag}
                    </button>
                  );
                })}
              </div>
            </div>

            <button
              onClick={handleCreateRoom}
              disabled={creating || !isCfVerified}
              className="w-full py-3 rounded-xl bg-gradient-to-r from-cyan-400 via-purple-600 to-pink-500 text-white font-bold text-xs tracking-wider shadow-lg shadow-purple-500/25 hover:opacity-95 transition-all flex items-center justify-center gap-2 disabled:opacity-40"
            >
              <Swords className="w-4 h-4" />
              <span>{creating ? 'جاري تجهيز الغرفة وسحب المسائل...' : 'إنشاء الغرفة وتوليد الكود'}</span>
            </button>
          </div>

          {/* Join Match by Code (5 Cols) */}
          <div className="lg:col-span-5 cyber-card rounded-2xl p-6 flex flex-col justify-between">
            <div className="space-y-4">
              <div className="flex items-center gap-2 font-bold text-sm text-white border-b border-purple-900/30 pb-3">
                <LogIn className="w-5 h-5 text-pink-400" />
                <span>الانضمام بكود الغرفة</span>
              </div>
              <p className="text-xs text-slate-400 leading-relaxed">
                إذا شارك معك منافسك كود الغرفة، ألصق الكود هنا للانضمام إلى صالة الانتظار وبدء التنافس المباشر.
              </p>

              <form onSubmit={handleJoinRoom} className="space-y-3 pt-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">كود الغرفة (Room Code)</label>
                  <input
                    type="text"
                    placeholder="مثال: CF-A9X21B"
                    value={roomCodeInput}
                    onChange={(e) => setRoomCodeInput(e.target.value)}
                    className="w-full bg-[#100E26] border border-purple-900/50 rounded-xl px-4 py-2.5 text-xs text-white font-mono uppercase focus:outline-none focus:border-cyan-400"
                  />
                </div>

                <button
                  type="submit"
                  disabled={!isCfVerified}
                  className="w-full py-2.5 rounded-xl bg-[#16142E] border border-purple-600/50 hover:border-cyan-400 text-cyan-300 font-bold text-xs transition-all disabled:opacity-40"
                >
                  دخول الغرفة
                </button>
              </form>
            </div>

            <div className="bg-[#100E26] p-3 rounded-xl border border-purple-900/40 text-[11px] text-slate-400 mt-4">
              🔒 <strong>تزامن لحظي بالسوكيت:</strong> بمجرد ضغط الطرفين على Ready، سيبدأ عد تنازلي 5 ثوانٍ ثم تنطلق المبارزة والتايمر معاً، مع فحص مستمر للحلول.
            </div>
          </div>

        </div>
      ) : (
        /* ================= ACTIVE ROOM & LOBBY VIEW ================= */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          
          {/* Left 8 Cols: Match Status, Players, Ready buttons, Problems, Live Submissions Feed */}
          <div className="lg:col-span-8 space-y-5">
            
            {/* Top Room Bar with Copy Room Code & Leave Room */}
            <div className="cyber-card rounded-2xl p-4 flex flex-col sm:flex-row items-center justify-between gap-3 border-purple-800/40">
              <div className="flex items-center gap-2 font-mono text-xs">
                <span className="text-slate-400">كود الغرفة:</span>
                <span className="text-cyan-400 font-bold text-sm bg-[#100E26] px-3 py-1 rounded-lg border border-purple-900/50 tracking-wider">
                  {activeDuel.room_code}
                </span>
                <span className="text-[10px] text-slate-500 mr-2">
                  ({activeDuel.problems?.length || 1} مسألة • {Math.round((activeDuel.duration_seconds || 900) / 60)} دقيقة)
                </span>
              </div>

              <div className="flex items-center gap-2">
                {/* Copy ONLY Room Code */}
                <button
                  onClick={handleCopyRoomCode}
                  className="px-3.5 py-1.5 rounded-xl bg-purple-600/20 text-purple-300 border border-purple-500/30 hover:bg-purple-600/30 text-xs font-bold transition-all flex items-center gap-1.5"
                >
                  {copiedCode ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedCode ? 'تم نسخ الكود!' : 'نسخ كود الغرفة'}</span>
                </button>

                {/* Leave / Cancel Room */}
                <button
                  onClick={handleLeaveRoom}
                  className="px-3.5 py-1.5 rounded-xl bg-red-500/10 text-red-300 border border-red-500/30 hover:bg-red-500/20 text-xs font-semibold transition-all flex items-center gap-1"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>مغادرة الغرفة</span>
                </button>
              </div>
            </div>

            {/* 5-Second Countdown Alert Banner */}
            {countdownSeconds !== null && (
              <div className="cyber-card rounded-2xl p-5 border-cyan-400 bg-gradient-to-r from-purple-900/60 to-cyan-950/60 shadow-xl shadow-cyan-500/20 text-center animate-pulse">
                <div className="flex items-center justify-center gap-2 text-cyan-300 font-bold text-sm mb-1">
                  <Flame className="w-5 h-5 text-amber-400 animate-bounce" />
                  <span>كلا اللاعبين مستعدان! تبدأ المبارزة خلال:</span>
                </div>
                <div className="font-gaming font-black text-5xl text-transparent bg-clip-text bg-gradient-to-r from-cyan-300 via-pink-400 to-amber-300 tracking-widest my-2">
                  {countdownSeconds}
                </div>
                <div className="text-[11px] text-slate-300">
                  تجهّز! سيتم الكشف عن المسائل فور انتهاء العد التنازلي.
                </div>
              </div>
            )}

            {/* Players Waiting & Ready Box */}
            <div className="cyber-card rounded-2xl p-6 border-purple-800/40">
              <div className="grid grid-cols-1 md:grid-cols-11 items-center gap-4 text-center">
                
                {/* Player 1 */}
                <div className="md:col-span-5 flex flex-col items-center space-y-2">
                  <div className="w-14 h-14 rounded-full border-2 border-cyan-400 p-0.5 flex items-center justify-center text-sm font-bold bg-slate-800 text-cyan-300 shadow-md shadow-cyan-500/20">
                    P1
                  </div>
                  <div className="font-bold text-xs text-white">{activeDuel.p1_display || activeDuel.player1_name}</div>
                  <div className="text-[10px] text-cyan-400 font-mono">CF: {activeDuel.p1_cf || 'Unverified'}</div>
                  
                  <div className={`px-3 py-1 rounded-full text-[11px] font-bold border transition-all ${
                    p1Ready
                      ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40 shadow-sm shadow-emerald-500/30'
                      : 'bg-slate-800 text-slate-400 border-slate-700'
                  }`}>
                    {p1Ready ? 'جاهز (Ready)' : 'في الانتظار (Not Ready)'}
                  </div>
                </div>

                {/* VS */}
                <div className="md:col-span-1 flex flex-col items-center">
                  <div className="w-8 h-8 rounded-full bg-purple-900/40 border border-purple-500 flex items-center justify-center font-gaming font-black text-pink-400 text-[10px]">
                    VS
                  </div>
                </div>

                {/* Player 2 */}
                <div className="md:col-span-5 flex flex-col items-center space-y-2">
                  <div className="w-14 h-14 rounded-full border-2 border-pink-500 p-0.5 flex items-center justify-center text-sm font-bold bg-slate-800 text-pink-300 shadow-md shadow-pink-500/20">
                    P2
                  </div>
                  <div className="font-bold text-xs text-white">
                    {activeDuel.player2_id ? (activeDuel.p2_display || activeDuel.player2_name) : 'في انتظار دخول الخصم...'}
                  </div>
                  <div className="text-[10px] text-pink-400 font-mono">
                    {activeDuel.p2_cf ? `CF: ${activeDuel.p2_cf}` : 'أرسل كود الغرفة لخصمك'}
                  </div>

                  {activeDuel.player2_id ? (
                    <div className={`px-3 py-1 rounded-full text-[11px] font-bold border transition-all ${
                      p2Ready
                        ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40 shadow-sm shadow-emerald-500/30'
                        : 'bg-slate-800 text-slate-400 border-slate-700'
                    }`}>
                      {p2Ready ? 'جاهز (Ready)' : 'في الانتظار (Not Ready)'}
                    </div>
                  ) : (
                    <div className="text-[10px] text-slate-500 italic">بانتظار الانضمام بالكود</div>
                  )}
                </div>

              </div>

              {/* Ready Action Button */}
              {!matchStarted && (
                <div className="mt-6 pt-4 border-t border-purple-900/30 flex flex-col items-center gap-2">
                  <button
                    onClick={handleToggleReady}
                    disabled={!activeDuel.player2_id}
                    className={`px-8 py-3 rounded-xl font-bold text-xs tracking-wider transition-all shadow-lg disabled:opacity-40 disabled:cursor-not-allowed ${
                      (user?.id === activeDuel.player1_id ? p1Ready : p2Ready)
                        ? 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-emerald-600/30'
                        : 'bg-gradient-to-r from-cyan-400 via-purple-600 to-pink-500 text-white shadow-purple-500/30 hover:opacity-95'
                    }`}
                  >
                    {(user?.id === activeDuel.player1_id ? p1Ready : p2Ready)
                      ? 'أنت جاهز الآن (اضغط للإلغاء)'
                      : 'اضغط هنا للتأكيد: أنا جاهز (Ready)'}
                  </button>
                  <p className="text-[11px] text-slate-400 text-center">
                    {activeDuel.player2_id
                      ? 'يبدأ عد تنازلي 5 ثوانٍ فور ضغط الطرفين على Ready ثم تنطلق المبارزة بالسوكيت.'
                      : 'أرسل كود الغرفة لمنافسك أولاً؛ لا يمكن تفعيل Ready بمفردك.'}
                  </p>
                </div>
              )}
            </div>

            {/* Problem List (Revealed or Masked until both are ready) */}
            <div className="cyber-card rounded-2xl p-6 space-y-4">
              <div className="flex items-center justify-between border-b border-purple-900/30 pb-3">
                <h3 className="font-bold text-sm text-white flex items-center gap-2">
                  <span>مسائل المبارزة المحددة</span>
                  <span className="text-xs text-cyan-400 font-mono">
                    ({activeDuel.problems?.length || 1} مسألة • {Math.round((activeDuel.duration_seconds || 900) / 60)} دقيقة)
                  </span>
                </h3>

                {matchStarted && (
                  <button
                    onClick={handleCheckSubmissions}
                    className="px-3.5 py-1.5 rounded-xl bg-purple-600 hover:bg-purple-700 text-white font-bold text-xs flex items-center gap-1.5 transition-all"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>فحص فوري للحلول</span>
                  </button>
                )}
              </div>

              {!matchStarted ? (
                <div className="text-center py-8 text-xs text-slate-400 space-y-2">
                  <div className="text-3xl">🔒</div>
                  <div className="font-semibold text-slate-300">
                    المسائل مخفية لضمان النزاهة
                  </div>
                  <div className="text-[11px] text-slate-500">
                    ستظهر الروابط فور انتهاء العد التنازلي الـ 5 ثوانٍ وبدء المبارزة عند الطرفين في نفس اللحظة.
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  {activeDuel.problems?.map((p, idx) => {
                    const isSolvedByP1 = solvedProblemIds.p1.includes(p.name);
                    const isSolvedByP2 = solvedProblemIds.p2.includes(p.name);

                    return (
                      <div
                        key={idx}
                        className={`bg-[#100E26] p-4 rounded-xl border transition-all flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 ${
                          isSolvedByP1 || isSolvedByP2 ? 'border-emerald-500/50 bg-emerald-950/10' : 'border-purple-900/40'
                        }`}
                      >
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="px-2 py-0.5 rounded bg-purple-900/40 text-purple-300 font-mono font-bold text-[10px]">
                              {p.contestId}{p.index}
                            </span>
                            <span className="font-bold text-xs text-white">{p.name}</span>
                            <span className="px-2 py-0.5 rounded bg-amber-500/10 text-amber-300 border border-amber-500/30 font-mono text-[10px]">
                              Rating: {p.rating || 1200}
                            </span>

                            {isSolvedByP1 && (
                              <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-cyan-500/20 text-cyan-300 border border-cyan-400/30">
                                حلها P1 ✅
                              </span>
                            )}
                            {isSolvedByP2 && (
                              <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-pink-500/20 text-pink-300 border border-pink-400/30">
                                حلها P2 ✅
                              </span>
                            )}
                          </div>
                          <div className="flex flex-wrap gap-1 mt-1.5">
                            {p.tags?.map((t, tidx) => (
                              <span key={tidx} className="text-[10px] text-slate-500 font-mono">
                                #{t}
                              </span>
                            ))}
                          </div>
                        </div>

                        <a
                          href={p.url}
                          target="_blank"
                          rel="noreferrer"
                          className="px-3.5 py-1.5 rounded-lg bg-cyan-500/20 text-cyan-300 border border-cyan-400/30 hover:bg-cyan-500/30 text-xs font-bold flex items-center gap-1 shrink-0 transition-all shadow-md shadow-cyan-500/10"
                        >
                          <span>حل على Codeforces</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Live Submissions Activity Feed */}
            {matchStarted && (
              <div className="cyber-card rounded-2xl p-6 space-y-3">
                <div className="flex items-center justify-between border-b border-purple-900/30 pb-2">
                  <div className="flex items-center gap-2 text-xs font-bold text-white">
                    <Activity className="w-4 h-4 text-cyan-400" />
                    <span>سجل الحلول اللحظي (Live Submissions Feed)</span>
                  </div>
                  <span className="text-[10px] text-emerald-400 font-mono flex items-center gap-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"></span>
                    Auto-Polling (1.5s)
                  </span>
                </div>

                {submissionsLog.length === 0 ? (
                  <div className="text-center py-4 text-xs text-slate-500 italic">
                    في انتظار أول تسليم حل على Codeforces... سيظهر هنا فوراً وبشكل لحظي.
                  </div>
                ) : (
                  <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                    {submissionsLog.map((sub, i) => (
                      <div
                        key={i}
                        className="bg-[#100E26] px-3.5 py-2.5 rounded-xl border border-purple-900/30 flex items-center justify-between text-xs transition-all hover:border-purple-600/50"
                      >
                        <div className="flex items-center gap-2.5">
                          <span className={`font-bold text-[11px] ${sub.isP1 ? 'text-cyan-400' : 'text-pink-400'}`}>
                            {sub.userName}
                          </span>
                          <span className="text-slate-300 text-[11px] font-mono">{sub.problemName}</span>
                        </div>

                        <div className="flex items-center gap-2">
                          {sub.verdict === 'OK' ? (
                            <span className="px-2.5 py-1 rounded-lg text-[10px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 flex items-center gap-1 shadow-sm shadow-emerald-500/20">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Accepted
                            </span>
                          ) : sub.verdict === 'WRONG_ANSWER' ? (
                            <span className="px-2.5 py-1 rounded-lg text-[10px] font-bold bg-red-500/20 text-red-300 border border-red-500/40 flex items-center gap-1 shadow-sm shadow-red-500/20">
                              <XCircle className="w-3.5 h-3.5" />
                              Wrong Answer {sub.passedTestCount ? `(Test ${sub.passedTestCount + 1})` : ''}
                            </span>
                          ) : sub.verdict === 'TIME_LIMIT_EXCEEDED' ? (
                            <span className="px-2.5 py-1 rounded-lg text-[10px] font-bold bg-amber-500/20 text-amber-300 border border-amber-500/40 flex items-center gap-1">
                              <Clock className="w-3.5 h-3.5" />
                              Time Limit Exceeded
                            </span>
                          ) : sub.verdict === 'COMPILATION_ERROR' ? (
                            <span className="px-2.5 py-1 rounded-lg text-[10px] font-bold bg-orange-500/20 text-orange-300 border border-orange-500/40 flex items-center gap-1">
                              <AlertCircle className="w-3.5 h-3.5" />
                              Compilation Error
                            </span>
                          ) : sub.verdict === 'TESTING' ? (
                            <span className="px-2.5 py-1 rounded-lg text-[10px] font-bold bg-cyan-500/20 text-cyan-300 border border-cyan-500/40 flex items-center gap-1 animate-pulse">
                              <RefreshCw className="w-3 h-3 animate-spin" />
                              Testing...
                            </span>
                          ) : (
                            <span className="px-2.5 py-1 rounded-lg text-[10px] font-bold bg-purple-500/20 text-purple-300 border border-purple-500/40">
                              {sub.verdict}
                            </span>
                          )}
                          <span className="text-[10px] text-slate-500 font-mono">{sub.time}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

          </div>

          {/* Right 4 Cols: Live Duel Chat via Socket.io (Persisted in DB) */}
          <div className="lg:col-span-4 cyber-card rounded-2xl p-4 flex flex-col justify-between h-[540px]">
            <div>
              <div className="flex items-center justify-between border-b border-purple-900/30 pb-2 mb-3">
                <span className="text-xs font-bold text-white flex items-center gap-2">
                  <Terminal className="w-4 h-4 text-cyan-400" />
                  <span>شات المبارزة المباشر</span>
                </span>
                <span className="text-[10px] text-emerald-400 font-mono flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"></span>
                  Persistent Live
                </span>
              </div>

              <div className="space-y-2.5 overflow-y-auto max-h-[400px] pr-1">
                {messages.length === 0 ? (
                  <div className="text-center py-8 text-xs text-slate-500 italic">
                    لا توجد رسائل بعد. تحدث مع منافسك في الغرفة!
                  </div>
                ) : (
                  messages.map((m, idx) => (
                    <div key={idx} className="bg-[#100E26] p-2.5 rounded-xl border border-purple-900/30 text-xs">
                      <div className="flex justify-between items-center text-[10px] mb-1">
                        <span className={`font-bold ${
                          m.sender === 'System' ? 'text-amber-400' : m.sender === 'CF Judge' ? 'text-emerald-400' : 'text-cyan-400'
                        }`}>
                          {m.sender}
                        </span>
                        <span className="text-slate-500">{m.time}</span>
                      </div>
                      <div className="text-slate-300 leading-normal">{m.text}</div>
                    </div>
                  ))
                )}
                <div ref={chatBottomRef} />
              </div>
            </div>

            <form onSubmit={handleSendMessage} className="flex items-center gap-2 pt-3 border-t border-purple-900/30">
              <input
                type="text"
                value={inputMsg}
                onChange={(e) => setInputMsg(e.target.value)}
                placeholder="اكتب رسالة للخصم (محفوظة)..."
                className="flex-1 bg-[#100E26] border border-purple-900/50 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-cyan-400"
              />
              <button
                type="submit"
                className="w-9 h-9 rounded-xl bg-purple-600 hover:bg-purple-700 text-white flex items-center justify-center transition-all"
              >
                <Send className="w-4 h-4" />
              </button>
            </form>
          </div>

        </div>
      )}

    </div>
  );
}
