import React, { useState, useEffect, useRef } from 'react';
import FairPlayPanel from '../components/FairPlayPanel';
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
  Activity,
  Sliders,
  Tag,
  Hash,
  UserCheck,
  Eye
} from 'lucide-react';
import api from '../services/api';
import socket from '../services/socket';
import DuelMediaRoom from '../components/DuelMediaRoom';
import CfVerificationPrompt from '../components/CfVerificationPrompt';
import CopyButton from '../components/CopyButton';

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
  const [isEditingSettings, setIsEditingSettings] = useState(false);
  const [savingSettings, setSavingSettings] = useState(false);

  // Match Configuration state: Default to 1 problem and 15 mins (Speed Race)
  const [lobbyTab, setLobbyTab] = useState('create'); // 'create' | 'join'

  const ratingPresets = [
    { label: 'Beginner (800–1200)', min: 800, max: 1200 },
    { label: 'Easy (1200–1600)', min: 1200, max: 1600 },
    { label: 'Medium (1600–2000)', min: 1600, max: 2000 },
    { label: 'Hard (2000–2400)', min: 2000, max: 2400 },
    { label: 'Expert (2400–3500)', min: 2400, max: 3500 },
  ];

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

  // AI Fair-Play Verification Alert (triggered when CF Accepted submission needs verification)
  const [fairPlayAlert, setFairPlayAlert] = useState(null);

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

  // 1. Sync & Restore Active Duel from backend on mount (or check ?spectate=)
  useEffect(() => {
    const searchParams = new URLSearchParams(window.location.search);
    const spectateCode = searchParams.get('spectate');
    if (spectateCode) {
      api.get(`/duels/${spectateCode}`).then(res => {
        if (res.data) {
          setActiveDuel({ ...res.data, isSpectatorMode: true });
        }
      }).catch(() => {});
      return;
    }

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
          }).catch(() => { });

          // Fetch persistent chat messages from DB
          api.get(`/duels/${match.id}/chat`).then(chatRes => {
            if (Array.isArray(chatRes.data)) {
              setMessages(chatRes.data);
            }
          }).catch(() => { });

        } else {
          // If local active duel is finished or not in progress, clear it
          if (activeDuel && activeDuel.result !== 'in_progress') {
            setActiveDuel(null);
            localStorage.removeItem('3adela_active_duel');
          }
        }
      })
      .catch(() => { });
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
      setFairPlayAlert(null);
      setMatchOutcome(outcome);
      setActiveDuel(prev => ({ ...prev, result: outcome.isP1Winner ? 'win_p1' : 'win_p2', winner_id: outcome.winnerId }));
    };

    // New Chat Message via Socket
    const onNewChatMessage = (msg) => {
      setMessages(prev => [...prev, msg]);
    };

    // Player Left Room Event
    const onPlayerLeft = ({ userId: leftUserId, username: leftUsername }) => {
      if (leftUserId !== user?.id) {
        setMessages(prev => [
          ...prev,
          { sender: 'System', text: `⚠️ غادر ${leftUsername || 'المنافس'} الغرفة.`, time: 'الآن' }
        ]);

        // Sync fresh match state from DB
        api.get(`/duels/${activeDuel.id}`).then(res => {
          if (res.data) {
            setActiveDuel(res.data);
            setP1Ready(Boolean(res.data.p1_ready));
            setP2Ready(Boolean(res.data.p2_ready));
          }
        }).catch(() => {});
      }
    };

    // Player Disconnected Event
    const onPlayerDisconnected = ({ userId: dcUserId, username: dcUsername }) => {
      if (dcUserId !== user?.id) {
        setMessages(prev => [
          ...prev,
          { sender: 'System', text: `⚠️ فقد ${dcUsername || 'المنافس'} الاتصال بالإنترنت مؤقتاً...`, time: 'الآن' }
        ]);
      }
    };

    // Room Cancelled Event
    const onRoomCancelled = ({ message: cancelMsg }) => {
      localStorage.removeItem('3adela_active_duel');
      setActiveDuel(null);
      setP1Ready(false);
      setP2Ready(false);
      setMatchStarted(false);
      setCountdownSeconds(null);
      setErrorMsg(cancelMsg || 'تم إغلاق الغرفة من قِبل المنشئ.');
    };

    socket.on('match_state_updated', onMatchStateUpdated);
    socket.on('ready_status_changed', onReadyStatusChanged);
    socket.on('duel_countdown_tick', onCountdownTick);
    socket.on('duel_countdown_cancelled', onCountdownCancelled);
    socket.on('duel_started', onDuelStarted);
    socket.on('duel_submission_event', onSubmissionEvent);
    const onFairPlayRequired = (payload) => {
      setFairPlayAlert(payload);
    };

    socket.on('duel_concluded', onDuelConcluded);
    socket.on('fairplay_verification_required', onFairPlayRequired);
    socket.on('new_chat_message', onNewChatMessage);
    socket.on('player_left', onPlayerLeft);
    socket.on('player_disconnected', onPlayerDisconnected);
    socket.on('room_cancelled', onRoomCancelled);

    return () => {
      socket.off('match_state_updated', onMatchStateUpdated);
      socket.off('ready_status_changed', onReadyStatusChanged);
      socket.off('duel_countdown_tick', onCountdownTick);
      socket.off('duel_countdown_cancelled', onCountdownCancelled);
      socket.off('duel_started', onDuelStarted);
      socket.off('duel_submission_event', onSubmissionEvent);
      socket.off('duel_concluded', onDuelConcluded);
      socket.off('fairplay_verification_required', onFairPlayRequired);
      socket.off('new_chat_message', onNewChatMessage);
      socket.off('player_left', onPlayerLeft);
      socket.off('player_disconnected', onPlayerDisconnected);
      socket.off('room_cancelled', onRoomCancelled);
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

  // 6b. Update Duel Room Settings while in Waiting Room
  const handleOpenEditSettings = () => {
    if (!activeDuel || matchStarted) return;
    setProblemCount(activeDuel.problems?.length || 1);
    setSelectedDuration(Math.round((activeDuel.duration_seconds || 900) / 60));
    setIsEditingSettings((prev) => !prev);
  };

  const handleSaveRoomSettings = async () => {
    if (!activeDuel || matchStarted) return;
    setSavingSettings(true);
    setErrorMsg(null);
    try {
      const res = await api.put(`/duels/${activeDuel.id}/settings`, {
        problemCount: parseInt(problemCount, 10),
        minRating: parseInt(minRating, 10),
        maxRating: parseInt(maxRating, 10),
        tags: selectedTags,
        durationMinutes: parseInt(selectedDuration, 10)
      });

      if (res.data?.match) {
        const updated = res.data.match;
        setActiveDuel(updated);
        localStorage.setItem('3adela_active_duel', JSON.stringify(updated));
        setP1Ready(false);
        setP2Ready(false);
        setCountdownSeconds(null);
        setTimeLeft(updated.duration_seconds || (selectedDuration * 60));
        setIsEditingSettings(false);

        // Broadcast updated state to room via socket
        socket.emit('join_duel_room', { roomId: updated.id, user });
        socket.emit('duel_chat_message', {
          roomId: updated.id,
          userId: null,
          sender: 'System',
          text: `⚙️ تم تحديث إعدادات الغرفة: ${updated.problems?.length || problemCount} مسألة • ${selectedDuration} دقيقة (ريتنج ${minRating}–${maxRating}).`
        });
      }
    } catch (err) {
      setErrorMsg(err.response?.data?.message || 'فشل تحديث إعدادات الغرفة.');
    } finally {
      setSavingSettings(false);
    }
  };

  // 7. Explicit Leave / Cancel Room
  const handleLeaveRoom = async (cancel = false) => {
    if (!activeDuel || !user) return;
    const isP1 = user.id === activeDuel.player1_id;
    const isAlone = isP1 && !activeDuel.player2_id && !matchStarted;

    const confirmText = cancel
      ? 'هل أنت متأكد من إلغاء الغرفة نهائياً وحذفها؟'
      : (isAlone
          ? 'هل أنت متأكد من مغادرة شاشة الغرفة؟ (ستبقى الغرفة مفتوحة ويمكنك أو لمنافسك الانضمام إليها بالكود).'
          : 'هل أنت متأكد من مغادرة هذه الغرفة؟');

    if (!window.confirm(confirmText)) return;

    try {
      await api.post(`/duels/${activeDuel.id}/leave${cancel ? '?cancel=true' : ''}`);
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

  const isValidAvatar = (url) =>
    Boolean(url && typeof url === 'string' && !url.includes('default_warrior.png'));

  const p1Avatar = activeDuel
    ? (user?.id === activeDuel.player1_id ? user?.avatar_url : null) || activeDuel.p1_avatar || null
    : null;
  const p2Avatar = activeDuel
    ? (user?.id === activeDuel.player2_id ? user?.avatar_url : null) || activeDuel.p2_avatar || null
    : null;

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

      {/* MANDATORY FAIR-PLAY VERIFICATION GATE MODAL (Shown ONLY to the solver who got Accepted) */}
      {fairPlayAlert && !matchOutcome && user && Number(fairPlayAlert.userId) === Number(user.id) && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-md p-4 animate-fadeIn">
          <div className="w-full max-w-2xl">
            <FairPlayPanel
              mode="duel"
              matchId={activeDuel?.id}
              suspectUserId={user.id}
              verificationAlert={fairPlayAlert}
              title="🛡️ وصلت لـ Accepted! خطوة أخيرة: تأكيد النزاهة عبر AWS SageMaker"
              subtitle="الصق الكود الذي سلمته على Codeforces لتأكيد أنه بشري وإعلان فوزك رسمياً — لو طلع الكود AI يتم احتساب الفوز لمنافسك فوراً."
              onDisqualified={(outcome) => {
                setFairPlayAlert(null);
                setMatchOutcome(outcome);
              }}
            />
          </div>
        </div>
      )}

      {/* NON-BLOCKING BANNER FOR OPPONENT (Continues solving normally while solver verifies!) */}
      {fairPlayAlert && !matchOutcome && user && Number(fairPlayAlert.userId) !== Number(user.id) && (
        <div dir="rtl" className="mb-4 p-3.5 rounded-2xl bg-amber-500/15 border border-amber-400/50 text-amber-200 text-xs sm:text-sm font-semibold flex items-center justify-between gap-3 animate-pulse">
          <span>
            ⏳ منافسك (<strong>{fairPlayAlert.userName}</strong>) وصل لـ Accepted — جاري التحقق من نزاهة كوده عبر <strong>AWS SageMaker</strong>... استمر في الحل عادي!
          </span>
        </div>
      )}

      {/* WINNER / LOSER CELEBRATION MODAL */}
      {matchOutcome && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-md p-4 animate-fadeIn">
          <div className={`w-full max-w-lg rounded-3xl p-8 border-2 shadow-2xl text-center space-y-6 relative overflow-hidden ${matchOutcome.isDraw
              ? 'bg-gradient-to-b from-[#111827] to-[#06080d] border-sky-500 shadow-sky-500/30'
              : isUserWinner
                ? 'bg-gradient-to-b from-[#0b1220] via-[#0b1220] to-[#06080d] border-amber-400 shadow-amber-500/30'
                : 'bg-gradient-to-b from-[#140c14] via-[#0d0b14] to-[#06080d] border-red-500/60 shadow-red-500/20'
            }`}>
            <div className="flex justify-center">
              {matchOutcome.isDraw ? (
                <div className="w-20 h-20 rounded-full bg-sky-500/20 border-2 border-sky-400 flex items-center justify-center text-4xl shadow-xl shadow-sky-500/40">
                  🤝
                </div>
              ) : isUserWinner ? (
                <div className="w-20 h-20 rounded-full bg-amber-400/20 border-2 border-amber-400 flex items-center justify-center text-4xl shadow-xl shadow-amber-400/40 animate-bounce">
                  🏆
                </div>
              ) : (
                <div className="w-20 h-20 rounded-full bg-red-500/20 border-2 border-red-500 flex items-center justify-center text-4xl shadow-xl shadow-red-500/30">
                  💔
                </div>
              )}
            </div>

            <div className="space-y-2">
              <h2 className="text-3xl font-black font-gaming tracking-wide">
                {matchOutcome.isDraw ? (
                  <span className="text-sky-300">انتهت المبارزة بالتعادل!</span>
                ) : isUserWinner ? (
                  <span className="text-transparent bg-clip-text bg-gradient-to-r from-amber-300 via-yellow-200 to-amber-500">
                    {matchOutcome.isAiCheat
                      ? '🛡️ فزت بسبب غش منافسك بالـ AI! 🏆'
                      : matchOutcome.isForfeit
                        ? 'فوز بالانسحاب! مبروك 🎉'
                        : 'مبروك! لقد فزت في المبارزة! 🎉'}
                  </span>
                ) : (
                  <span className="text-transparent bg-clip-text bg-gradient-to-r from-red-400 via-red-300 to-slate-200">
                    {matchOutcome.isAiCheat
                      ? '🤖 خسرت بسبب استخدام AI! 🚫'
                      : matchOutcome.isForfeit
                        ? 'انسحاب وخسارة الجولة 💔'
                        : 'عديلة ي فنان سقط 💔'}
                  </span>
                )}
              </h2>
              <p className="text-xs text-slate-300 max-w-md mx-auto leading-relaxed">
                {matchOutcome.isDraw
                  ? 'انتهى الوقت المحدد للمبارزة وتساوت نتائج المتنافسين.'
                  : matchOutcome.isAiCheat
                    ? (isUserWinner
                        ? `كشف نظام عديلة AI Fair-Play (SageMaker) أن منافسك (${matchOutcome.loserName || 'الخصم'}) استخدم كوداً مولّداً بالذكاء الاصطناعي (بنسبة ${matchOutcome.aiProbabilityPct || 90}%) وتم إغلاق المبارزة واحتساب الفوز لك رسمياً!`
                        : `كشف نظام عديلة AI Fair-Play (SageMaker) أن الحل المقدم مولّد بالذكاء الاصطناعي (بنسبة ${matchOutcome.aiProbabilityPct || 90}%). تم إقصاؤك وإغلاق المبارزة واحتساب الفوز لمنافسك!`)
                    : matchOutcome.isForfeit
                      ? (isUserWinner
                          ? `انسحب منافسك (${matchOutcome.loserName || 'الخصم'}) من الغرفة وتعتبر أنت الفائز في هذه المبارزة رسمياً!`
                          : 'لقد قمت بمغادرة الغرفة والانسحاب من المباراة واعتبرت خاسراً.')
                      : (isUserWinner
                          ? 'أداء أسطوري! قمت بحل المسألة والوصول إلى Accepted على Codeforces بنجاح قبل المنافس.'
                          : `قام ${matchOutcome.winnerName || 'المنافس'} بحل المسألة أولاً ونيل الـ Accepted. حظاً أوفر في المرة القادمة!`)}
              </p>
            </div>

            {/* Elo & XP Delta Box */}
            {!matchOutcome.isDraw && (
              <div className="grid grid-cols-2 gap-4 bg-[#0a0e17] p-4 rounded-2xl border border-white/10">
                <div>
                  <div className="text-[11px] text-slate-400 mb-0.5">الفائز (Winner)</div>
                  <div className="font-bold text-xs text-emerald-400">{matchOutcome.winnerName}</div>
                  <div dir="ltr" className="text-sm font-mono font-black text-amber-400 mt-1">
                    +{matchOutcome.winnerRatingDelta || 32} Elo • <span className="text-cyan-300">+10 XP</span>
                  </div>
                </div>
                <div className="border-r border-white/10 pr-4">
                  <div className="text-[11px] text-slate-400 mb-0.5">الوصيف (Runner-up)</div>
                  <div className="font-bold text-xs text-slate-300">{matchOutcome.loserName}</div>
                  <div dir="ltr" className="text-sm font-mono font-black text-red-400 mt-1">
                    {matchOutcome.loserRatingDelta || -32} Elo • <span className="text-red-300">-10 XP</span>
                  </div>
                </div>
              </div>
            )}

            <div className="flex items-center justify-center gap-3 pt-2">
              <button
                onClick={handleLeaveRoom}
                className="glow-btn"
              >
                بدء مبارزة جديدة الآن
              </button>
              <button
                onClick={() => setMatchOutcome(null)}
                className="ghost-btn"
              >
                مراجعة شاشة المبارزة
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Header (shown when a room is active) */}
      {activeDuel && (
        <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4 border-b border-white/10 pb-5">
          <div>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-cyan-500/10 border border-cyan-400/30 text-cyan-400 text-xs font-mono uppercase tracking-widest mb-2.5">
              <span className="w-2 h-2 rounded-full bg-cyan-400 animate-pulse"></span>
              <span>Live Auto-Judging (1.5s) • 1v1 Battleground</span>
            </div>
            <h1 className="text-3xl md:text-4xl font-extrabold tracking-tight text-white leading-tight">
              ساحة المبارزات المباشرة <span className="text-transparent bg-clip-text bg-gradient-to-r from-cyan-400 via-sky-300 to-blue-500">Arena</span>
            </h1>
            <p className="text-sm text-slate-400 mt-1.5 leading-relaxed max-w-xl">
              فحص لحظي مباشر لكافة حلول Codeforces • تايمر متزامن وشات دائم للغرفة وتحديث فوري لريتنج الـ Elo.
            </p>
          </div>
        </div>
      )}

      {errorMsg && (
        <div className="p-3 bg-red-500/10 border border-red-500/40 rounded-xl text-xs text-red-300 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* ================= LOBBY: 12-COL DASHBOARD GRID ================= */}
      {!activeDuel ? (
        !isCfVerified ? (
          <div className="py-8">
            <CfVerificationPrompt
              onGoToSettings={onRequireVerification}
              title="توثيق حساب Codeforces مطلوب لخوض مبارزات 1v1"
              message="لإنشاء غرفة مبارزة فردية 1v1 أو الانضمام لمنافسة لاعب آخر، يجب توثيق حساب Codeforces الخاص بك أولاً ليتمكن النظام من مراقبة وحساب حلولكما لحظياً."
            />
          </div>
        ) : (
        <div className="grid grid-cols-1 min-[900px]:grid-cols-12 gap-4 items-stretch">
          {/* Right (~2/3): HERO CARD (spans 3 rows in Custom Room mode to match Handle + Duration + Problems Count) */}
          <div className={`dash-card dash-card--hero min-[900px]:col-span-8 ${lobbyTab === 'create' ? 'min-[900px]:row-span-3' : 'min-[900px]:row-span-2'} flex flex-col justify-between overflow-hidden`}>
            <div className="card-glow-line"></div>
            <div>
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-cyan-500/10 border border-cyan-400/30 text-cyan-400 text-xs font-mono uppercase tracking-widest mb-3">
                <span className="w-2 h-2 rounded-full bg-cyan-400 animate-pulse"></span>
                <span>Live Auto-Judging (1.5s) • 1v1 Battleground</span>
              </div>
              <h1 className="text-3xl md:text-4xl font-extrabold tracking-tight text-white leading-tight">
                ساحة المبارزات المباشرة <span className="text-transparent bg-clip-text bg-gradient-to-r from-cyan-400 via-sky-300 to-blue-500">Arena</span>
              </h1>
              <p className="text-sm text-slate-400 mt-2 leading-relaxed max-w-2xl">
                فحص لحظي مباشر لكافة حلول Codeforces • تايمر متزامن وشات دائم للغرفة وتحديث فوري لريتنج الـ Elo.
              </p>
            </div>

            {/* Tabs (Custom Room / Join Room) */}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between p-1.5 rounded-2xl bg-[#06080d]/70 border border-white/10 gap-2 mt-5">
              <button
                type="button"
                onClick={() => setLobbyTab('create')}
                className={`switcher-pill flex-1 ${lobbyTab === 'create' ? 'active' : ''}`}
              >
                <Swords className="w-4 h-4" />
                <span>إنشاء غرفة مخصصة (Custom Room)</span>
              </button>

              <button
                type="button"
                onClick={() => setLobbyTab('join')}
                className={`switcher-pill flex-1 ${lobbyTab === 'join' ? 'active' : ''}`}
              >
                <LogIn className="w-4 h-4" />
                <span>انضمام بكود (Join Room)</span>
              </button>
            </div>
          </div>

          {/* Row 1 Left (~1/3): CODEFORCES HANDLE CARD */}
          <div className="dash-card min-[900px]:col-span-4 flex flex-col justify-center">
            <div className="flex items-center justify-between mb-2.5">
              <div className="dash-card-title !mb-0">
                <UserCheck className="w-3.5 h-3.5 text-cyan-400" />
                <span dir="ltr">CODEFORCES HANDLE *</span>
              </div>
              {isCfVerified ? (
                <span className="text-[11px] font-mono text-emerald-400 flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>موثق (<span dir="ltr" className="inline-block">{user.cf_handle}</span>)</span>
                </span>
              ) : (
                <button
                  type="button"
                  onClick={onRequireVerification}
                  className="text-[11px] font-mono text-amber-400 hover:underline flex items-center gap-1"
                >
                  <AlertCircle className="w-3.5 h-3.5" />
                  <span>غير موثق • اربطه الآن ↗</span>
                </button>
              )}
            </div>
            <div className="w-full bg-[#06080d]/80 border border-white/10 rounded-xl px-4 py-2.5 text-xs font-mono text-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-7 h-7 rounded-full bg-slate-800 border border-cyan-400/50 flex items-center justify-center text-[10px] font-bold text-cyan-300 relative overflow-hidden shrink-0">
                  {isValidAvatar(user?.avatar_url) && (
                    <img
                      src={user.avatar_url}
                      alt={user?.display_name || user?.username || 'User'}
                      className="w-full h-full rounded-full object-cover absolute inset-0 z-10"
                      onError={(e) => { e.currentTarget.style.display = 'none'; }}
                    />
                  )}
                  <span>{(user?.display_name || user?.username || 'U').slice(0, 2).toUpperCase()}</span>
                </div>
                <span dir="ltr" className="inline-block text-left">{user?.cf_handle || '3_m_R'}</span>
              </div>
              <span dir="ltr" className="text-slate-400 text-[10px]">Duel Elo: {user?.duel_rating || 1200}</span>
            </div>
          </div>

          {lobbyTab === 'create' ? (
            <>
              {/* Row 2 Left (~1/3): MATCH DURATION CARD */}
              <div className="dash-card min-[900px]:col-span-4 flex flex-col justify-center">
                <div className="dash-card-title">
                  <Clock className="w-3.5 h-3.5 text-cyan-400" />
                  <span>MATCH DURATION</span>
                </div>
                <div className="grid grid-cols-5 gap-1.5">
                  {[
                    { label: '15 د', val: 15 },
                    { label: '30 د', val: 30 },
                    { label: '45 د', val: 45 },
                    { label: 'ساعة', val: 60 },
                    { label: 'ساعتان', val: 120 }
                  ].map((dur) => (
                    <button
                      key={dur.val}
                      type="button"
                      onClick={() => setSelectedDuration(dur.val)}
                      className={`chip !px-2 text-center justify-center ${selectedDuration === dur.val ? 'active' : ''}`}
                    >
                      {dur.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Row 3 Left (~1/3, stacked under Duration): PROBLEMS COUNT CARD */}
              <div className="dash-card min-[900px]:col-span-4 flex flex-col justify-center">
                <div className="dash-card-title">
                  <Sparkles className="w-3.5 h-3.5 text-cyan-400" />
                  <span>PROBLEMS COUNT</span>
                </div>
                <div className="grid grid-cols-4 gap-2">
                  {[1, 2, 3, 5].map((count) => (
                    <button
                      key={count}
                      type="button"
                      onClick={() => setProblemCount(count)}
                      className={`chip !px-2 text-center justify-center ${problemCount === count ? 'active' : ''}`}
                    >
                      {count} {count === 1 ? 'مسألة' : 'مسائل'}
                    </button>
                  ))}
                </div>
              </div>

              {/* Row 4: RATING RANGE CARD */}
              <div className="dash-card min-[900px]:col-span-12 flex flex-col justify-center">
                <div className="dash-card-title">
                  <Sliders className="w-3.5 h-3.5 text-cyan-400" />
                  <span>RATING RANGE</span>
                </div>

                <div className="space-y-3">
                  {/* 5 Difficulty Preset Chips in Equal-Width Grid (5 cols on desktop, 3+2 on narrow widths) */}
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
                    {ratingPresets.map((preset) => {
                      const isActive = Number(minRating) === preset.min && Number(maxRating) === preset.max;
                      return (
                        <button
                          key={preset.label}
                          type="button"
                          onClick={() => {
                            setMinRating(preset.min);
                            setMaxRating(preset.max);
                          }}
                          className={`chip w-full text-center justify-center ${isActive ? 'active' : ''}`}
                        >
                          {preset.label}
                        </button>
                      );
                    })}
                  </div>

                  {/* Min / Max Inputs Side by Side */}
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <div className="text-[10px] font-mono uppercase text-slate-400 mb-1">MIN</div>
                      <input
                        type="number"
                        step="100"
                        min="800"
                        max="3000"
                        value={minRating}
                        onChange={(e) => setMinRating(e.target.value)}
                        className="w-full bg-[#06080d]/80 border border-white/10 rounded-xl px-4 py-2 text-xs text-white font-mono focus:outline-none focus:border-cyan-400 transition-colors"
                      />
                    </div>
                    <div>
                      <div className="text-[10px] font-mono uppercase text-slate-400 mb-1">MAX</div>
                      <input
                        type="number"
                        step="100"
                        min="800"
                        max="3500"
                        value={maxRating}
                        onChange={(e) => setMaxRating(e.target.value)}
                        className="w-full bg-[#06080d]/80 border border-white/10 rounded-xl px-4 py-2 text-xs text-white font-mono focus:outline-none focus:border-cyan-400 transition-colors"
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Row 5 (Full width): TOPICS (OPTIONAL) CARD */}
              <div className="dash-card min-[900px]:col-span-12 flex flex-col justify-center">
                <div className="dash-card-title">
                  <Tag className="w-3.5 h-3.5 text-cyan-400" />
                  <span>TOPICS (OPTIONAL)</span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {availableTags.map((tag) => {
                    const isSelected = selectedTags.includes(tag);
                    return (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => toggleTag(tag)}
                        className={`chip ${isSelected ? 'active' : ''}`}
                      >
                        {tag}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Row 6: CENTERED MAIN ACTION BUTTON (max-w 560px, mt-2, pb-6, soft cyan glow) */}
              <div className="min-[900px]:col-span-12 flex justify-center mt-2 pb-6">
                <button
                  onClick={handleCreateRoom}
                  disabled={creating || !isCfVerified}
                  className="glow-btn w-full max-w-[560px] justify-center py-3.5 text-sm h-12 shadow-[0_0_32px_rgba(34,211,238,0.28)]"
                >
                  <Swords className="w-4 h-4" />
                  <span>{creating ? 'جاري تجهيز الغرفة وسحب المسائل...' : 'إنشاء الغرفة وتوليد الكود (Create Room)'}</span>
                </button>
              </div>
            </>
          ) : (
            /* JOIN TAB IN THE SAME DASHBOARD GRID */
            <form onSubmit={handleJoinRoom} className="contents">
              {/* Row 2 Left (~1/3): Socket Sync Info Card */}
              <div className="dash-card min-[900px]:col-span-4 flex items-center gap-3 text-xs text-slate-400 text-right leading-relaxed">
                <span className="text-xl shrink-0">🔒</span>
                <span>
                  <strong>تزامن لحظي بالسوكيت:</strong> بمجرد ضغط الطرفين على Ready، سيبدأ عد تنازلي 5 ثوانٍ ثم تنطلق المبارزة والتايمر معاً.
                </span>
              </div>

              {/* Row 3 (Full width): ROOM CODE CARD */}
              <div className="dash-card min-[900px]:col-span-12 space-y-4">
                <div className="dash-card-title">
                  <Hash className="w-3.5 h-3.5 text-cyan-400" />
                  <span>ROOM CODE</span>
                </div>
                <p className="text-xs text-slate-400 leading-relaxed">
                  إذا شارك معك منافسك كود الغرفة، ألصق الكود هنا للانضمام إلى صالة الانتظار وبدء التنافس المباشر.
                </p>
                <input
                  type="text"
                  placeholder="E . G .   C F - A 9 X 2 1 B"
                  value={roomCodeInput}
                  onChange={(e) => setRoomCodeInput(e.target.value)}
                  className="w-full bg-[#06080d]/80 border border-white/10 rounded-2xl py-4 px-6 text-center font-mono text-xl tracking-[0.2em] text-cyan-300 uppercase placeholder:text-slate-600 focus:outline-none focus:border-cyan-400 transition-all shadow-inner"
                />
              </div>

              {/* Row 4 (Full width): JOIN ACTION BUTTON */}
              <div className="min-[900px]:col-span-12">
                <button
                  type="submit"
                  disabled={!isCfVerified || !roomCodeInput.trim()}
                  className="glow-btn w-full justify-center py-3.5 text-sm h-12"
                >
                  <LogIn className="w-4 h-4" />
                  <span>دخول الغرفة (Join Room)</span>
                </button>
              </div>
            </form>
          )}
        </div>
        )
      ) : (
        /* ================= ACTIVE ROOM & LOBBY VIEW ================= */
        <div className="room-stage-grid room-stage-fade">

          {/* Top Main Column (~2/3 on desktop): Toolbar + Countdown + Stage Card + Ready Button */}
          <div className="room-stage-top-main">

            {/* Top Toolbar: Room Settings Chips & Leave Room */}
            <div className="room-stage-card room-stage-toolbar">
              <div className="flex flex-wrap items-center gap-2">
                <span className="room-stage-setting-chip font-mono">
                  <Sparkles className="w-3.5 h-3.5 text-cyan-400" />
                  <span>{activeDuel.problems?.length || 1} مسألة</span>
                </span>
                <span className="room-stage-setting-chip font-mono">
                  <Clock className="w-3.5 h-3.5 text-cyan-400" />
                  <span>{Math.round((activeDuel.duration_seconds || 900) / 60)} دقيقة</span>
                </span>
                <span className="text-[11px] text-slate-500 font-mono hidden sm:inline">
                  ({activeDuel.problems?.length || 1} مسألة • {Math.round((activeDuel.duration_seconds || 900) / 60)} دقيقة)
                </span>
              </div>

              <div className="flex items-center gap-2">
                {/* Edit Settings Button (only before match starts) */}
                {!matchStarted && (
                  <button
                    type="button"
                    onClick={handleOpenEditSettings}
                    className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition-all flex items-center gap-1.5 border ${
                      isEditingSettings
                        ? 'bg-cyan-500/20 text-cyan-200 border-cyan-400/50'
                        : 'bg-cyan-500/10 text-cyan-300 border-cyan-400/30 hover:bg-cyan-500/20'
                    }`}
                  >
                    <Sliders className="w-3.5 h-3.5" />
                    <span>{isEditingSettings ? 'إغلاق التعديل' : 'تعديل الإعدادات'}</span>
                  </button>
                )}

                {/* Cancel Room (Permanently delete only if alone and unstarted) */}
                {user?.id === activeDuel.player1_id && !activeDuel.player2_id && !matchStarted && (
                  <button
                    type="button"
                    onClick={() => handleLeaveRoom(true)}
                    className="px-3 py-2 rounded-xl bg-slate-800 text-slate-400 hover:text-red-400 border border-white/10 hover:border-red-500/30 text-xs font-semibold transition-all flex items-center gap-1.5"
                    title="إلغاء وحذف الغرفة نهائياً"
                  >
                    <XCircle className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">إلغاء الغرفة</span>
                  </button>
                )}

                {/* Leave Room (exit view, keeping room active) */}
                <button
                  type="button"
                  onClick={() => handleLeaveRoom(false)}
                  className="px-3.5 py-2 rounded-xl bg-red-500/10 text-red-300 border border-red-500/30 hover:bg-red-500/20 text-xs font-semibold transition-all flex items-center gap-1.5"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>مغادرة الغرفة</span>
                </button>
              </div>
            </div>

            {/* Collapsible Edit Room Settings Panel (before match starts) */}
            {!matchStarted && isEditingSettings && (
              <div className="room-stage-card border-cyan-400/35 space-y-4">
                <div className="flex items-center justify-between border-b border-white/10 pb-2.5">
                  <div className="flex items-center gap-2 text-xs font-bold text-cyan-300">
                    <Sliders className="w-4 h-4" />
                    <span>تعديل إعدادات الغرفة والمسائل</span>
                  </div>
                  <span className="text-[10px] text-slate-400 font-mono">
                    سيتم إعادة تعيين الاستعداد (Ready) عند الحفظ
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {/* Match Duration */}
                  <div>
                    <div className="text-[10px] font-mono uppercase text-slate-400 mb-1.5">MATCH DURATION</div>
                    <div className="grid grid-cols-5 gap-1.5">
                      {[
                        { label: '15 د', val: 15 },
                        { label: '30 د', val: 30 },
                        { label: '45 د', val: 45 },
                        { label: 'ساعة', val: 60 },
                        { label: 'ساعتان', val: 120 }
                      ].map((dur) => (
                        <button
                          key={dur.val}
                          type="button"
                          onClick={() => setSelectedDuration(dur.val)}
                          className={`chip !px-2 text-center justify-center ${selectedDuration === dur.val ? 'active' : ''}`}
                        >
                          {dur.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Problems Count */}
                  <div>
                    <div className="text-[10px] font-mono uppercase text-slate-400 mb-1.5">PROBLEMS COUNT</div>
                    <div className="grid grid-cols-4 gap-1.5">
                      {[1, 2, 3, 5].map((count) => (
                        <button
                          key={count}
                          type="button"
                          onClick={() => setProblemCount(count)}
                          className={`chip !px-2 text-center justify-center ${problemCount === count ? 'active' : ''}`}
                        >
                          {count} {count === 1 ? 'مسألة' : 'مسائل'}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Rating Range */}
                <div className="space-y-2.5">
                  <div className="text-[10px] font-mono uppercase text-slate-400">RATING RANGE</div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-1.5">
                    {ratingPresets.map((preset) => {
                      const isActive = Number(minRating) === preset.min && Number(maxRating) === preset.max;
                      return (
                        <button
                          key={preset.label}
                          type="button"
                          onClick={() => {
                            setMinRating(preset.min);
                            setMaxRating(preset.max);
                          }}
                          className={`chip w-full text-center justify-center !text-[11px] !px-2 ${isActive ? 'active' : ''}`}
                        >
                          {preset.label}
                        </button>
                      );
                    })}
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <div className="text-[10px] font-mono uppercase text-slate-400 mb-1">MIN</div>
                      <input
                        type="number"
                        step="100"
                        min="800"
                        max="3000"
                        value={minRating}
                        onChange={(e) => setMinRating(e.target.value)}
                        className="w-full bg-[#06080d]/80 border border-white/10 rounded-xl px-3 py-2 text-xs text-white font-mono focus:outline-none focus:border-cyan-400"
                      />
                    </div>
                    <div>
                      <div className="text-[10px] font-mono uppercase text-slate-400 mb-1">MAX</div>
                      <input
                        type="number"
                        step="100"
                        min="800"
                        max="3500"
                        value={maxRating}
                        onChange={(e) => setMaxRating(e.target.value)}
                        className="w-full bg-[#06080d]/80 border border-white/10 rounded-xl px-3 py-2 text-xs text-white font-mono focus:outline-none focus:border-cyan-400"
                      />
                    </div>
                  </div>
                </div>

                {/* Topics */}
                <div>
                  <div className="text-[10px] font-mono uppercase text-slate-400 mb-1.5">TOPICS (OPTIONAL)</div>
                  <div className="flex flex-wrap gap-1.5">
                    {availableTags.map((tag) => {
                      const isSelected = selectedTags.includes(tag);
                      return (
                        <button
                          key={tag}
                          type="button"
                          onClick={() => toggleTag(tag)}
                          className={`chip !py-1.5 !px-3 !text-[11px] ${isSelected ? 'active' : ''}`}
                        >
                          {tag}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2 pt-2 border-t border-white/10">
                  <button
                    type="button"
                    onClick={() => setIsEditingSettings(false)}
                    className="ghost-btn !h-9 !px-4 !text-xs"
                  >
                    إلغاء
                  </button>
                  <button
                    type="button"
                    disabled={savingSettings}
                    onClick={handleSaveRoomSettings}
                    className="glow-btn glow-btn--sm"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>{savingSettings ? 'جاري التحديث...' : 'حفظ التعديلات وتحديث المسائل'}</span>
                  </button>
                </div>
              </div>
            )}

            {/* 5-Second Countdown Alert Banner */}
            {countdownSeconds !== null && (
              <div className="room-stage-card border-cyan-400/40 text-center flex flex-col items-center gap-3">
                <div className="flex items-center justify-center gap-2 text-cyan-300 font-semibold text-sm">
                  <Flame className="w-5 h-5 text-amber-400" />
                  <span>كلا اللاعبين مستعدان! تبدأ المبارزة خلال:</span>
                </div>

                <div className="duel-loader" aria-label="loading">
                  <div className="circle"></div>
                  <div className="circle"></div>
                  <div className="circle"></div>
                  <div className="shadow"></div>
                  <div className="shadow"></div>
                  <div className="shadow"></div>
                </div>

                <div className="font-mono font-black text-5xl text-transparent bg-clip-text bg-gradient-to-r from-cyan-400 via-sky-300 to-blue-400 tracking-widest">
                  {countdownSeconds}
                </div>
                <div className="text-[11px] text-slate-400">
                  تجهّز! سيتم الكشف عن المسائل فور انتهاء العد التنازلي.
                </div>
              </div>
            )}

            {/* Main Stage Card: P1 vs P2 + Center Room Code */}
            <div className="room-stage-card">
              <div className="room-stage-arena">

                {/* Player 1 Panel (Cyan) */}
                <div className="room-stage-panel room-stage-panel--p1">
                  <div className="room-stage-avatar room-stage-avatar--p1 overflow-hidden">
                    {isValidAvatar(p1Avatar) && (
                      <img
                        src={p1Avatar}
                        alt={activeDuel.p1_display || activeDuel.player1_name || 'P1'}
                        className="w-full h-full rounded-full object-cover absolute inset-0 z-10"
                        onError={(e) => { e.currentTarget.style.display = 'none'; }}
                      />
                    )}
                    <span>P1</span>
                  </div>
                  <div className="font-bold text-base text-white tracking-tight">
                    {activeDuel.p1_display || activeDuel.player1_name}
                  </div>
                  <div dir="ltr" className="text-xs text-cyan-400 font-mono">
                    CF: {activeDuel.p1_cf || 'Unverified'}
                  </div>

                  <div className={`room-stage-pill ${p1Ready ? 'room-stage-pill--ready' : 'room-stage-pill--not-ready'
                    }`}>
                    {p1Ready ? 'جاهز (Ready)' : 'في الانتظار (Not Ready)'}
                  </div>
                </div>

                {/* Center Column: Timer Above VS + Glowing VS Emblem + Vertical Energy Line + Room Code */}
                <div className="room-stage-center">
                  {/* Timer Above VS Icon */}
                  <div className="room-stage-timer">
                    <Timer
                      className={`w-4 h-4 text-cyan-400 shrink-0 ${matchStarted ? 'animate-spin' : ''}`}
                      style={matchStarted ? { animationDuration: '8s' } : undefined}
                    />
                    <div className="text-center">
                      <div className="text-[10px] text-slate-400 font-bold uppercase tracking-wider">
                        الوقت المتبقي المتزامن
                      </div>
                      <div className="font-gaming font-black text-2xl text-transparent bg-clip-text bg-gradient-to-r from-cyan-400 to-blue-500 tracking-wider leading-tight">
                        {formatTime(matchStarted ? timeLeft : (activeDuel.duration_seconds || 900))}
                      </div>
                    </div>
                  </div>

                  <div className="room-stage-vs-wrap">
                    <div className="room-stage-vs-line" aria-hidden="true" />
                    <div className="room-stage-vs-emblem">
                      VS
                    </div>
                  </div>

                  {/* Room Code Centered Under VS */}
                  <div className="room-stage-code-box space-y-2">
                    <div>
                      <span className="text-[11px] text-slate-400 font-mono">كود الغرفة:</span>
                      <div className="room-stage-code-row">
                        <span className="room-stage-code-value">
                          {activeDuel.room_code}
                        </span>
                        <CopyButton text={activeDuel.room_code} label="نسخ كود الغرفة" />
                      </div>
                    </div>

                    {/* Spectator Link */}
                    <div className="flex items-center justify-center gap-1.5 pt-1 text-[11px] text-slate-400">
                      <Eye className="w-3.5 h-3.5 text-cyan-400" />
                      <span>رابط المشاهدة:</span>
                      <CopyButton 
                        text={`${window.location.origin}/app/duels?spectate=${activeDuel.room_code}`} 
                        label="نسخ رابط المشاهدة" 
                      />
                    </div>
                  </div>
                </div>

                {/* Player 2 Panel (Red) */}
                <div className="room-stage-panel room-stage-panel--p2">
                  <div className={`room-stage-avatar overflow-hidden ${activeDuel.player2_id ? 'room-stage-avatar--p2' : 'room-stage-avatar--waiting'
                    }`}>
                    {activeDuel.player2_id && isValidAvatar(p2Avatar) && (
                      <img
                        src={p2Avatar}
                        alt={activeDuel.p2_display || activeDuel.player2_name || 'P2'}
                        className="w-full h-full rounded-full object-cover absolute inset-0 z-10"
                        onError={(e) => { e.currentTarget.style.display = 'none'; }}
                      />
                    )}
                    <span>P2</span>
                  </div>
                  <div className="font-bold text-base text-white tracking-tight">
                    {activeDuel.player2_id ? (activeDuel.p2_display || activeDuel.player2_name) : 'في انتظار دخول الخصم...'}
                  </div>
                  <div dir="ltr" className="text-xs text-red-400 font-mono">
                    {activeDuel.p2_cf ? `CF: ${activeDuel.p2_cf}` : 'أرسل كود الغرفة لخصمك'}
                  </div>

                  {activeDuel.player2_id ? (
                    <div className={`room-stage-pill ${p2Ready ? 'room-stage-pill--ready' : 'room-stage-pill--not-ready'
                      }`}>
                      {p2Ready ? 'جاهز (Ready)' : 'في الانتظار (Not Ready)'}
                    </div>
                  ) : (
                    <div className="room-stage-pill room-stage-pill--not-ready italic">
                      بانتظار الانضمام بالكود
                    </div>
                  )}
                </div>

              </div>
            </div>

            {/* TOP HERO PROBLEM DISPLAY: Instantly visible when match starts */}
            {matchStarted && (
              <div className="room-stage-card border-cyan-400/40 bg-gradient-to-r from-cyan-950/30 via-slate-900/80 to-blue-950/30 shadow-[0_0_25px_rgba(6,182,212,0.15)] space-y-3">
                <div className="flex items-center justify-between border-b border-white/10 pb-2.5">
                  <div className="flex items-center gap-2">
                    <Swords className="w-5 h-5 text-cyan-400 animate-pulse" />
                    <span className="font-extrabold text-sm sm:text-base text-white">
                      مسائل المبارزة الحالية ({activeDuel.problems?.length || 1} مسألة مفتوحة للحل الآن!)
                    </span>
                  </div>
                  <button
                    onClick={handleCheckSubmissions}
                    className="glow-btn glow-btn--sm"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>فحص فوري للحلول</span>
                  </button>
                </div>

                <div className={`grid gap-3 ${activeDuel.problems?.length > 1 ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1'}`}>
                  {activeDuel.problems?.map((p, idx) => {
                    const isSolvedByP1 = solvedProblemIds.p1.includes(p.name);
                    const isSolvedByP2 = solvedProblemIds.p2.includes(p.name);
                    return (
                      <div
                        key={idx}
                        className={`p-4 rounded-2xl border transition-all flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 ${
                          isSolvedByP1 || isSolvedByP2 ? 'border-emerald-500/50 bg-emerald-950/20' : 'bg-[#060a14] border-cyan-400/30 hover:border-cyan-400'
                        }`}
                      >
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="px-2.5 py-1 rounded-lg bg-cyan-500/15 text-cyan-300 font-mono font-black text-xs border border-cyan-400/30">
                              {p.contestId}{p.index}
                            </span>
                            <span className="font-extrabold text-sm text-white">{p.name}</span>
                            <span className="px-2 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30 font-mono text-xs font-bold">
                              Rating: {p.rating || 1200}
                            </span>
                            {isSolvedByP1 && (
                              <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-cyan-500/20 text-cyan-300 border border-cyan-400/30">
                                حلها P1 ✅
                              </span>
                            )}
                            {isSolvedByP2 && (
                              <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-red-500/20 text-red-300 border border-red-400/30">
                                حلها P2 ✅
                              </span>
                            )}
                          </div>
                          <div className="flex flex-wrap gap-1.5 mt-2">
                            {p.tags?.map((t, tidx) => (
                              <span key={tidx} className="text-[11px] text-slate-400 font-mono bg-white/5 px-2 py-0.5 rounded">
                                #{t}
                              </span>
                            ))}
                          </div>
                        </div>

                        <a
                          href={p.url}
                          target="_blank"
                          rel="noreferrer"
                          className="w-full sm:w-auto px-5 py-3 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-white font-extrabold text-xs flex items-center justify-center gap-2 shrink-0 transition-all shadow-[0_0_20px_rgba(6,182,212,0.35)]"
                        >
                          <span>حل المسألة على Codeforces</span>
                          <ExternalLink className="w-4 h-4" />
                        </a>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Standalone Ready Button Card */}
            {!matchStarted && (
              <div className="room-stage-card room-stage-ready-wrap">
                <button
                  onClick={handleToggleReady}
                  disabled={!activeDuel.player2_id}
                  className={`room-stage-ready-btn ${(user?.id === activeDuel.player1_id ? p1Ready : p2Ready)
                      ? 'room-stage-ready-btn--active'
                      : ''
                    }`}
                >
                  {(user?.id === activeDuel.player1_id ? p1Ready : p2Ready)
                    ? 'أنت جاهز الآن (اضغط للإلغاء)'
                    : 'اضغط هنا للتأكيد: أنا جاهز (Ready)'}
                </button>
                <p className="text-[11px] text-slate-400 text-center mt-1">
                  {activeDuel.player2_id
                    ? 'يبدأ عد تنازلي 5 ثوانٍ فور ضغط الطرفين على Ready ثم تنطلق المبارزة بالسوكيت.'
                    : 'أرسل كود الغرفة لمنافسك أولاً؛ لا يمكن تفعيل Ready بمفردك.'}
                </p>
              </div>
            )}

            {/* Live Audio / Video / ScreenShare Stream (LiveKit Cloud) */}
            <div className="mt-3">
              <DuelMediaRoom
                matchId={activeDuel.id}
                user={user}
                opponent={
                  user?.id === activeDuel.player1_id
                    ? (activeDuel.player2_id ? { id: activeDuel.player2_id, username: activeDuel.player2_name, display_name: activeDuel.p2_display, avatar_url: p2Avatar } : null)
                    : { id: activeDuel.player1_id, username: activeDuel.player1_name, display_name: activeDuel.p1_display, avatar_url: p1Avatar }
                }
                matchStarted={matchStarted}
              />
            </div>

          </div>

          {/* Bottom Main Area: Selected Problems Card & Live Submissions Feed */}
          <div className="room-stage-bottom-main">

            {/* Problem List (Compact Strip while waiting, Clean Grid/List when running) */}
            <div className="room-stage-card space-y-4">
              <div className="flex items-center justify-between border-b border-white/10 pb-3">
                <h3 className="font-bold text-sm text-white flex items-center gap-2">
                  <span>مسائل المبارزة المحددة</span>
                  <span className="text-xs text-cyan-400 font-mono">
                    ({activeDuel.problems?.length || 1} مسألة • {Math.round((activeDuel.duration_seconds || 900) / 60)} دقيقة)
                  </span>
                </h3>

                {matchStarted && (
                  <button
                    onClick={handleCheckSubmissions}
                    className="glow-btn glow-btn--sm"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>فحص فوري للحلول</span>
                  </button>
                )}
              </div>

              {!matchStarted ? (
                <div className="room-stage-problems-locked">
                  <div className="room-stage-lock-icon" aria-hidden="true">🔒</div>
                  <div className="space-y-1 text-right">
                    <div className="font-semibold text-xs text-slate-200">
                      المسائل مخفية لضمان النزاهة
                    </div>
                    <div className="text-[11px] text-slate-400">
                      ستظهر الروابط فور انتهاء العد التنازلي الـ 5 ثوانٍ وبدء المبارزة عند الطرفين في نفس اللحظة.
                    </div>
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {activeDuel.problems?.map((p, idx) => {
                    const isSolvedByP1 = solvedProblemIds.p1.includes(p.name);
                    const isSolvedByP2 = solvedProblemIds.p2.includes(p.name);

                    return (
                      <div
                        key={idx}
                        className={`bg-[#0a0e17]/90 p-4 rounded-2xl border transition-all flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 ${isSolvedByP1 || isSolvedByP2 ? 'border-emerald-500/50 bg-emerald-950/15' : 'border-white/10 hover:border-cyan-400/30'
                          }`}
                      >
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="px-2 py-0.5 rounded bg-slate-800/60 text-sky-300 font-mono font-bold text-[10px]">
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
                              <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-red-500/20 text-red-300 border border-red-400/30">
                                حلها P2 ✅
                              </span>
                            )}
                          </div>
                          <div className="flex flex-wrap gap-1.5 mt-1.5">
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
                          className="px-3.5 py-2 rounded-xl bg-cyan-500/15 text-cyan-300 border border-cyan-400/30 hover:bg-cyan-500/25 text-xs font-bold flex items-center gap-1.5 shrink-0 transition-all shadow-md shadow-cyan-500/10"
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
              <div className="room-stage-card space-y-3">
                <div className="flex items-center justify-between border-b border-white/10 pb-2">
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
                        className="bg-[#0a0e17] px-3.5 py-2.5 rounded-xl border border-white/10 flex items-center justify-between text-xs transition-all hover:border-sky-600/50"
                      >
                        <div className="flex items-center gap-2.5">
                          <span className={`font-bold text-[11px] ${sub.isP1 ? 'text-cyan-400' : 'text-red-400'}`}>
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
                            <span className="px-2.5 py-1 rounded-lg text-[10px] font-bold bg-sky-500/20 text-sky-300 border border-sky-500/40">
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

          {/* Side Column (~1/3 on desktop): Live Duel Chat matching exact height of Toolbar + Stage + Ready */}
          <div className="room-stage-card room-stage-chat">
            <div className="flex items-center justify-between border-b border-white/10 pb-3 mb-3">
              <span className="text-xs font-bold text-white flex items-center gap-2">
                <Terminal className="w-4 h-4 text-cyan-400" />
                <span>شات المبارزة المباشر</span>
              </span>
              <span className="text-[10px] text-emerald-400 font-mono flex items-center gap-1">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"></span>
                Persistent Live
              </span>
            </div>

            <div className="room-stage-chat-body">
              <div className="room-stage-chat-scroll space-y-2.5">
                {messages.length === 0 ? (
                  <div className="text-center py-8 text-xs text-slate-500 italic">
                    لا توجد رسائل بعد. تحدث مع منافسك في الغرفة!
                  </div>
                ) : (
                  messages.map((m, idx) => {
                    const isSystem = m.sender === 'System' || m.sender === 'CF Judge';
                    if (isSystem) {
                      return (
                        <div key={idx} className="text-xs room-stage-msg--system">
                          <div className="flex justify-between items-center text-[10px] mb-1">
                            <span className={`font-bold flex items-center gap-1.5 ${m.sender === 'System' ? 'text-amber-400' : 'text-emerald-400'
                              }`}>
                              <Sparkles className="w-3 h-3 shrink-0" />
                              <span>{m.sender}</span>
                            </span>
                            <span className="text-slate-500 font-mono">{m.time}</span>
                          </div>
                          <div className="text-slate-200 leading-relaxed">{m.text}</div>
                        </div>
                      );
                    }

                    const isRightSide =
                      (user?.id && (m.userId === user.id || m.user_id === user.id)) ||
                      (m.sender && (m.sender === user?.display_name || m.sender === user?.username)) ||
                      (!user?.id && m.sender === (activeDuel.p1_display || activeDuel.player1_name));

                    return (
                      <div
                        key={idx}
                        className={`room-stage-msg-row ${isRightSide ? 'room-stage-msg-row--right' : 'room-stage-msg-row--left'
                          }`}
                      >
                        <div className={`text-xs ${isRightSide ? 'room-stage-msg--right' : 'room-stage-msg--left'}`}>
                          <div className="flex justify-between items-center gap-3 text-[10px] mb-1">
                            <span className={`font-bold ${isRightSide ? 'text-cyan-400' : 'text-red-400'}`}>
                              {m.sender}
                            </span>
                            <span className="text-slate-500 font-mono">{m.time}</span>
                          </div>
                          <div className="text-slate-100 leading-relaxed break-words">{m.text}</div>
                        </div>
                      </div>
                    );
                  })
                )}
                <div ref={chatBottomRef} />
              </div>
            </div>

            <form onSubmit={handleSendMessage} className="flex items-center gap-2 pt-3 mt-3 border-t border-white/10">
              <input
                type="text"
                value={inputMsg}
                onChange={(e) => setInputMsg(e.target.value)}
                placeholder="اكتب رسالة للخصم (محفوظة)..."
                className="room-stage-chat-input"
              />
              <button
                type="submit"
                className="w-10 h-10 rounded-xl bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/40 text-cyan-300 flex items-center justify-center transition-all shrink-0"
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
