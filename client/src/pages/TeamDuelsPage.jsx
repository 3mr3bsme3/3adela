import React, { useState, useEffect, useRef } from 'react';
import FairPlayPanel from '../components/FairPlayPanel';
import {
  Users,
  Shield,
  Swords,
  Clock,
  Sparkles,
  Copy,
  Check,
  PlusCircle,
  LogIn,
  Sliders,
  CheckCircle2,
  XCircle,
  Timer,
  LogOut,
  Flame,
  Trophy,
  ExternalLink,
  Send,
  MessageSquare,
  Crown,
  ChevronRight,
  ArrowRightLeft,
  UserCheck,
  Edit2,
  Pencil,
  X,
  Eye,
  RefreshCw
} from 'lucide-react';
import api from '../services/api';
import socket from '../services/socket';
import DuelMediaRoom from '../components/DuelMediaRoom';
import CfVerificationPrompt from '../components/CfVerificationPrompt';
import CopyButton from '../components/CopyButton';

const TEAM_CONFIGS = [
  { name: 'فريق ألفا (Alpha)', color: 'cyan', border: 'border-cyan-400/40', bg: 'bg-cyan-500/10', text: 'text-cyan-300', badge: 'bg-cyan-500/20 text-cyan-200' },
  { name: 'فريق بيتا (Beta)', color: 'pink', border: 'border-pink-500/40', bg: 'bg-pink-500/10', text: 'text-pink-300', badge: 'bg-pink-500/20 text-pink-200' },
  { name: 'فريق جاما (Gamma)', color: 'emerald', border: 'border-emerald-400/40', bg: 'bg-emerald-500/10', text: 'text-emerald-300', badge: 'bg-emerald-500/20 text-emerald-200' },
  { name: 'فريق دلتا (Delta)', color: 'amber', border: 'border-amber-400/40', bg: 'bg-amber-500/10', text: 'text-amber-300', badge: 'bg-amber-500/20 text-amber-200' }
];

export default function TeamDuelsPage({ user, onRequireLogin, onRequireVerification }) {
  const [activeDuel, setActiveDuel] = useState(() => {
    try {
      const saved = localStorage.getItem('3adela_active_team_duel');
      return saved ? JSON.parse(saved) : null;
    } catch (e) {
      return null;
    }
  });

  const [lobbyTab, setLobbyTab] = useState('create'); // 'create' | 'join' | 'spectate'
  const [creating, setCreating] = useState(false);
  const [joining, setJoining] = useState(false);
  const [roomCodeInput, setRoomCodeInput] = useState('');
  const [spectateCodeInput, setSpectateCodeInput] = useState('');
  const [isSpectatorMode, setIsSpectatorMode] = useState(false);
  const [copiedCode, setCopiedCode] = useState(null);
  const [errorMsg, setErrorMsg] = useState(null);

  // Form State: Create Team Duel
  const [title, setTitle] = useState('مبارزة الفرق التنافسية');
  const [teamCount, setTeamCount] = useState(2); // 2, 3, 4
  const [membersPerTeam, setMembersPerTeam] = useState(2); // 1 to 5
  const [problemCount, setProblemCount] = useState(5); // 1 to 14
  const [durationMinutes, setDurationMinutes] = useState(60); // 15 to 300 (up to 5 hours)
  const [minRating, setMinRating] = useState(1000);
  const [maxRating, setMaxRating] = useState(1600);
  const [selectedTags, setSelectedTags] = useState(['greedy', 'math', 'dp']);

  // Match Live & Ready State
  const [countdownSeconds, setCountdownSeconds] = useState(null);
  const [matchStarted, setMatchStarted] = useState(false);
  const [timeLeft, setTimeLeft] = useState(3600);
  const [messages, setMessages] = useState([]);
  const [chatScope, setChatScope] = useState('all'); // 'all' | 'team'
  const [inputMsg, setInputMsg] = useState('');
  const chatBottomRef = useRef(null);

  // Solves & Results State
  const [showResultModal, setShowResultModal] = useState(true);
  const [teamFpAlert, setTeamFpAlert] = useState(null);
  const [lastSolveAlert, setLastSolveAlert] = useState(null);
  const [checkingSubmissions, setCheckingSubmissions] = useState(false);

  const isCfVerified = user?.cf_verified && user?.cf_handle;

  const availableTags = [
    'dp', 'greedy', 'math', 'graphs', 'data structures', 'binary search',
    'trees', 'strings', 'number theory', 'sortings', 'brute force', 'two pointers'
  ];

  const ratingPresets = [
    { label: 'Beginner (800–1200)', min: 800, max: 1200 },
    { label: 'Easy (1200–1600)', min: 1200, max: 1600 },
    { label: 'Medium (1600–2000)', min: 1600, max: 2000 },
    { label: 'Hard (2000–2400)', min: 2000, max: 2400 },
    { label: 'Expert (2400–3500)', min: 2400, max: 3500 }
  ];

  const toggleTag = (tag) => {
    if (selectedTags.includes(tag)) {
      setSelectedTags(selectedTags.filter(t => t !== tag));
    } else {
      setSelectedTags([...selectedTags, tag]);
    }
  };

  // Spectate a team duel without being a playing member
  const handleSpectateRoom = async (rawCode) => {
    if (!rawCode) return;
    let clean = String(rawCode).trim();
    if (clean.includes('spectate=')) clean = clean.split('spectate=')[1];
    if (clean.includes('join=')) clean = clean.split('join=')[1];
    if (clean.includes('?')) clean = clean.split('?')[0];
    if (clean.includes('/')) clean = clean.split('/').pop();
    clean = clean.replace(/^SPEC-/i, '').trim().toUpperCase();

    if (!clean) return;

    setJoining(true);
    setErrorMsg(null);
    try {
      const res = await api.get(`/team-duels/${clean}`);
      if (res.data) {
        setActiveDuel(res.data);
        setIsSpectatorMode(true);
        setMatchStarted(Boolean(res.data.start_time));
        if (res.data.start_time) {
          const startMs = new Date(res.data.start_time).getTime();
          const elapsed = Math.floor((Date.now() - startMs) / 1000);
          setTimeLeft(Math.max(0, (res.data.duration_seconds || 3600) - elapsed));
        }
      }
    } catch (err) {
      setErrorMsg(err.response?.data?.message || 'لم يتم العثور على الغرفة المطلوبة للمشاهدة أو قد تكون انتهت.');
    } finally {
      setJoining(false);
    }
  };

  // 1. Fetch Active Team Duel on Mount (and check ?spectate= or ?join= in URL)
  useEffect(() => {
    const searchParams = new URLSearchParams(window.location.search);
    const spectateParam = searchParams.get('spectate');
    const joinCode = searchParams.get('join');

    if (spectateParam) {
      handleSpectateRoom(spectateParam);
      return;
    }

    if (joinCode) {
      if (joinCode.toUpperCase().startsWith('SPEC-')) {
        handleSpectateRoom(joinCode);
        return;
      } else {
        setRoomCodeInput(joinCode.toUpperCase());
        setLobbyTab('join');
      }
    }

    if (!user) return;
    api.get('/team-duels/active')
      .then(res => {
        if (res.data?.activeTeamDuel) {
          fetchDuelDetails(res.data.activeTeamDuel.id);
        } else if (activeDuel && activeDuel.result !== 'in_progress') {
          setActiveDuel(null);
          localStorage.removeItem('3adela_active_team_duel');
        }
      })
      .catch(() => {});
  }, [user]);

  const fetchDuelDetails = async (id) => {
    try {
      const res = await api.get(`/team-duels/${id}`);
      setActiveDuel(res.data);
      localStorage.setItem('3adela_active_team_duel', JSON.stringify(res.data));
      setMatchStarted(Boolean(res.data.start_time));
      if (res.data.start_time) {
        const startMs = new Date(res.data.start_time).getTime();
        const elapsed = Math.floor((Date.now() - startMs) / 1000);
        setTimeLeft(Math.max(0, (res.data.duration_seconds || 3600) - elapsed));
      }
    } catch (e) {
      console.warn('[Fetch Team Duel Error]', e);
    }
  };

  // 2. Real-time Socket.io Room Lifecycle
  useEffect(() => {
    if (!activeDuel?.id) return;

    socket.emit('join_team_duel_room', { roomId: activeDuel.id, user });

    const onStateUpdated = (updatedDuel) => {
      setActiveDuel(updatedDuel);
      localStorage.setItem('3adela_active_team_duel', JSON.stringify(updatedDuel));
      if (updatedDuel.start_time) {
        setMatchStarted(true);
      }
    };

    const onCountdownTick = ({ secondsLeft }) => {
      setCountdownSeconds(secondsLeft);
    };

    const onCountdownCancelled = ({ message }) => {
      setCountdownSeconds(null);
      if (message) {
        setMessages(prev => [...prev, { sender: 'System', text: message, time: 'الآن', teamIdx: -1 }]);
      }
    };

    const onDuelStarted = () => {
      setCountdownSeconds(null);
      setMatchStarted(true);
      setMessages(prev => [
        ...prev,
        { sender: 'System', text: 'انطلقت مبارزة الفرق رسمياً! المسائل متاحة بالأسفل.', time: 'الآن', teamIdx: -1 }
      ]);
    };

    const onNewChat = (msg) => {
      setMessages(prev => [...prev, msg]);
    };

    const onPlayerLeft = ({ username }) => {
      setMessages(prev => [
        ...prev,
        { sender: 'System', text: `⚠️ غادر ${username || 'عضو'} الغرفة.`, time: 'الآن', teamIdx: -1 }
      ]);
      fetchDuelDetails(activeDuel.id);
    };

    const onProblemSolved = (event) => {
      setLastSolveAlert(event);
      setTimeout(() => setLastSolveAlert(null), 7000);
      fetchDuelDetails(activeDuel.id);
    };

    const onDuelConcluded = (concludedInfo) => {
      setShowResultModal(true);
      fetchDuelDetails(activeDuel.id);
    };

    socket.on('team_duel_state_updated', onStateUpdated);
    socket.on('team_duel_countdown_tick', onCountdownTick);
    socket.on('team_duel_countdown_cancelled', onCountdownCancelled);
    socket.on('team_duel_started', onDuelStarted);
    socket.on('team_duel_new_chat', onNewChat);
    socket.on('team_player_left', onPlayerLeft);
    const onTeamFpRequired = (payload) => {
      setTeamFpAlert(payload);
    };

    socket.on('team_duel_problem_solved', onProblemSolved);
    socket.on('team_duel_concluded', onDuelConcluded);
    socket.on('team_fairplay_verification_required', onTeamFpRequired);

    // Fetch initial chat
    api.get(`/team-duels/${activeDuel.id}/chat`).then(res => {
      if (Array.isArray(res.data)) setMessages(res.data);
    }).catch(() => {});

    return () => {
      socket.off('team_duel_state_updated', onStateUpdated);
      socket.off('team_duel_countdown_tick', onCountdownTick);
      socket.off('team_duel_countdown_cancelled', onCountdownCancelled);
      socket.off('team_duel_started', onDuelStarted);
      socket.off('team_duel_new_chat', onNewChat);
      socket.off('team_player_left', onPlayerLeft);
      socket.off('team_duel_problem_solved', onProblemSolved);
      socket.off('team_duel_concluded', onDuelConcluded);
      socket.off('team_fairplay_verification_required', onTeamFpRequired);
    };
  }, [activeDuel?.id, user?.id]);

  // Synchronized background submission poller when match is running
  useEffect(() => {
    if (!matchStarted || !activeDuel?.id || activeDuel.result !== 'in_progress') return;

    const pollSubmissions = () => {
      api.post(`/team-duels/${activeDuel.id}/check`)
        .then(res => {
          if (res.data) {
            setActiveDuel(res.data);
            if (res.data.result === 'completed') {
              setShowResultModal(true);
            }
          }
        })
        .catch(() => {});
    };

    const timer = setTimeout(pollSubmissions, 2000);
    const interval = setInterval(pollSubmissions, 3500);

    return () => {
      clearTimeout(timer);
      clearInterval(interval);
    };
  }, [matchStarted, activeDuel?.id, activeDuel?.result]);

  const handleManualCheck = async () => {
    if (!activeDuel?.id || checkingSubmissions) return;
    setCheckingSubmissions(true);
    try {
      const res = await api.post(`/team-duels/${activeDuel.id}/check`);
      if (res.data) {
        setActiveDuel(res.data);
        if (res.data.result === 'completed') {
          setShowResultModal(true);
        }
      }
    } catch (e) {
      console.warn('[Manual Check Error]', e);
    } finally {
      setCheckingSubmissions(false);
    }
  };

  // Synchronized countdown timer
  useEffect(() => {
    if (!matchStarted || !activeDuel?.start_time) return;
    const updateClock = () => {
      const startMs = new Date(activeDuel.start_time).getTime();
      const elapsed = Math.floor((Date.now() - startMs) / 1000);
      const totalSec = activeDuel.duration_seconds || 3600;
      setTimeLeft(Math.max(0, totalSec - elapsed));
    };
    updateClock();
    const interval = setInterval(updateClock, 1000);
    return () => clearInterval(interval);
  }, [matchStarted, activeDuel?.start_time, activeDuel?.duration_seconds]);

  // Scroll chat
  useEffect(() => {
    chatBottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  // 3. Create Team Duel
  const handleCreate = async () => {
    if (!user) { onRequireLogin(); return; }
    if (!isCfVerified) { onRequireVerification(); return; }

    setCreating(true);
    setErrorMsg(null);
    try {
      const res = await api.post('/team-duels/create', {
        title,
        teamCount: parseInt(teamCount, 10),
        membersPerTeam: parseInt(membersPerTeam, 10),
        problemCount: parseInt(problemCount, 10),
        durationMinutes: parseInt(durationMinutes, 10),
        minRating: parseInt(minRating, 10),
        maxRating: parseInt(maxRating, 10),
        tags: selectedTags
      });

      await fetchDuelDetails(res.data.teamDuelId);
    } catch (err) {
      setErrorMsg(err.response?.data?.message || 'فشل إنشاء مبارزة الفرق.');
    } finally {
      setCreating(false);
    }
  };

  // 4. Join Team Duel
  // Supports both plain room code "TM-XXXXXX" and team-specific invite "TM-XXXXXX?team=N"
  const handleJoin = async (e) => {
    e?.preventDefault();
    if (!roomCodeInput.trim()) return;

    let raw = roomCodeInput.trim();
    // Handle spectator code or link pasted in join box (Spectators can view without login or CF verification)
    if (
      raw.toUpperCase().startsWith('SPEC-') ||
      raw.includes('spectate=') ||
      raw.includes('SPEC-')
    ) {
      await handleSpectateRoom(raw);
      return;
    }

    if (!user) { onRequireLogin(); return; }
    if (!isCfVerified) { onRequireVerification(); return; }

    setJoining(true);
    setErrorMsg(null);
    try {
      // Handle full URL pasted
      if (raw.includes('join=')) raw = raw.split('join=')[1];
      raw = raw.toUpperCase();

      // Parse team-specific invite code: "TM-XXXXXX?TEAM=2" or "TM-XXXXXX?team=2"
      let cleanCode = raw;
      let targetTeamIdx = undefined;

      const teamParamMatch = raw.match(/^([A-Z0-9-]+)\?TEAM=(\d+)$/i);
      if (teamParamMatch) {
        cleanCode = teamParamMatch[1];
        targetTeamIdx = parseInt(teamParamMatch[2], 10);
      }

      const res = await api.post('/team-duels/join', {
        roomCode: cleanCode,
        ...(targetTeamIdx !== undefined && { targetTeamIdx })
      });
      await fetchDuelDetails(res.data.teamDuelId);
    } catch (err) {
      setErrorMsg(err.response?.data?.message || 'الغرفة غير موجودة أو ممتلئة.');
    } finally {
      setJoining(false);
    }
  };

  // 5. Switch Team / Join Team from waiting lobby
  const [editingTeamIdx, setEditingTeamIdx] = useState(null);
  const [newTeamName, setNewTeamName] = useState('');
  const [renamingLoading, setRenamingLoading] = useState(false);

  const handleStartRename = (teamIdx, currentName) => {
    setEditingTeamIdx(teamIdx);
    setNewTeamName(currentName);
  };

  const handleSaveRename = async (teamIdx) => {
    if (!newTeamName.trim() || !activeDuel) return;
    setRenamingLoading(true);
    try {
      await api.put(`/team-duels/${activeDuel.id}/rename-team`, {
        teamIdx,
        newName: newTeamName.trim()
      });
      setEditingTeamIdx(null);
      await fetchDuelDetails(activeDuel.id);
      socket.emit('join_team_duel_room', { roomId: activeDuel.id, user });
    } catch (err) {
      alert(err.response?.data?.message || 'فشل تعديل اسم الفريق');
    } finally {
      setRenamingLoading(false);
    }
  };

  const [switchingTeam, setSwitchingTeam] = useState(false);

  const handleSwitchTeam = async (targetTeamIdx) => {
    if (!activeDuel || matchStarted || switchingTeam) return;
    setSwitchingTeam(true);
    try {
      const res = await api.post(`/team-duels/${activeDuel.id}/switch-team`, { newTeamIdx: targetTeamIdx });
      await fetchDuelDetails(activeDuel.id);
      socket.emit('join_team_duel_room', { roomId: activeDuel.id, user });
    } catch (err) {
      alert(err.response?.data?.message || 'تعذر الانتقال إلى هذا الفريق.');
    } finally {
      setSwitchingTeam(false);
    }
  };

  // 6. Toggle Ready
  const handleToggleReady = async () => {
    if (!activeDuel || !user) return;
    const myMember = activeDuel.teams?.flatMap(t => t.members).find(m => m.id === user.id);
    const nextReady = !myMember?.isReady;
    socket.emit('team_duel_toggle_ready', {
      roomId: activeDuel.id,
      userId: user.id,
      isReady: nextReady
    });
  };

  // 7. Leave / Cancel Team Duel
  const handleLeave = async (cancel = false) => {
    if (!activeDuel || !user) return;
    const isCreator = user.id === activeDuel.creator_id;
    const confirmMsg = cancel
      ? 'هل أنت متأكد من إلغاء الغرفة نهائياً؟'
      : 'هل أنت متأكد من مغادرة هذه المبارزة؟';
    if (!window.confirm(confirmMsg)) return;

    try {
      await api.post(`/team-duels/${activeDuel.id}/leave${cancel ? '?cancel=true' : ''}`);
      socket.emit('leave_team_duel_room', {
        roomId: activeDuel.id,
        userId: user.id,
        username: user.display_name || user.username
      });
    } catch (e) {
    } finally {
      localStorage.removeItem('3adela_active_team_duel');
      setActiveDuel(null);
      setMatchStarted(false);
      setCountdownSeconds(null);
      setMessages([]);
    }
  };

  // 8. Send Chat Message
  const handleSendMessage = (e) => {
    e.preventDefault();
    if (!inputMsg.trim() || !activeDuel) return;
    const myTeam = activeDuel.teams?.findIndex(t => t.members.some(m => m.id === user?.id));
    const targetIdx = chatScope === 'team' ? myTeam : -1;

    socket.emit('team_duel_chat_message', {
      roomId: activeDuel.id,
      teamIdx: targetIdx,
      sender: user?.display_name || user?.username || 'مبارز',
      text: inputMsg.trim()
    });
    setInputMsg('');
  };

  const copyToClipboard = (text, type) => {
    navigator.clipboard.writeText(text);
    setCopiedCode(type);
    setTimeout(() => setCopiedCode(null), 2000);
  };

  const formatTime = (secs) => {
    const h = Math.floor(secs / 3600);
    const m = Math.floor((secs % 3600) / 60);
    const s = secs % 60;
    if (h > 0) {
      return `${h}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
    }
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  const myTeamIdx = activeDuel?.teams?.findIndex(t => t.members.some(m => m.id === user?.id));
  const myMember = activeDuel?.teams?.flatMap(t => t.members).find(m => m.id === user?.id);
  const totalMembers = activeDuel?.teams?.reduce((acc, t) => acc + t.members.length, 0) || 0;
  const readyMembers = activeDuel?.teams?.reduce((acc, t) => acc + t.members.filter(m => m.isReady).length, 0) || 0;

  return (
    <div className="space-y-6">
      {/* Top Banner / Verification Warning */}
      {!isCfVerified && (
        <div className="dash-card flex items-center justify-between p-4 border border-amber-500/30 bg-amber-500/10 text-amber-200">
          <div className="flex items-center gap-3">
            <Shield className="w-5 h-5 text-amber-400 shrink-0" />
            <div className="text-sm">
              <span className="font-bold">مطلوب توثيق حساب Codeforces:</span> يجب ربط وتوثيق هاندل كودفورس للدخول أو إنشاء مبارزة فرق.
            </div>
          </div>
          <button
            onClick={onRequireVerification}
            className="px-3.5 py-1.5 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/40 text-amber-100 font-bold text-xs transition-all"
          >
            توثيق الآن
          </button>
        </div>
      )}

      {/* =====================================================================
          VIEW 1: LOBBY (Create / Join Team Duel)
         ===================================================================== */}
      {!activeDuel ? (
        <div className="space-y-6 max-w-5xl mx-auto">
          {/* Header Title */}
          <div className="text-center space-y-2 py-4">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-cyan-500/10 border border-cyan-400/30 text-cyan-300 text-xs font-mono font-bold">
              <Users className="w-3.5 h-3.5" />
              <span>TEAM DUELS ARENA • نظام الفرق التنافسي</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-black text-white tracking-tight">
              مبارزات الفرق التنافسية (Team Duels)
            </h1>
            <p className="text-xs sm:text-sm text-slate-400 max-w-2xl mx-auto">
              أنشئ غرفة فرق، وحدد عدد الفرق (حتى 4 فرق) وأعضاء كل فريق والمسائل (حتى 14 مسألة)، وتنافسوا معاً بالصوت والفيديو وشير الشاشة!
            </p>
          </div>

          {/* Lobby Tabs */}
          <div className="flex justify-center">
            <div className="inline-flex p-1 rounded-2xl bg-[#06080d]/90 border border-white/10 shadow-lg">
              <button
                onClick={() => setLobbyTab('create')}
                className={`px-6 py-2.5 rounded-xl text-xs font-extrabold transition-all flex items-center gap-2 ${
                  lobbyTab === 'create'
                    ? 'bg-gradient-to-r from-cyan-500 to-blue-600 text-white shadow-[0_0_15px_rgba(6,182,212,0.35)]'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <PlusCircle className="w-4 h-4" />
                <span>إنشاء غرفة فرق جديدة</span>
              </button>
              <button
                onClick={() => setLobbyTab('join')}
                className={`px-6 py-2.5 rounded-xl text-xs font-extrabold transition-all flex items-center gap-2 ${
                  lobbyTab === 'join'
                    ? 'bg-gradient-to-r from-cyan-500 to-blue-600 text-white shadow-[0_0_15px_rgba(6,182,212,0.35)]'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <LogIn className="w-4 h-4" />
                <span>الانضمام بكود الغرفة</span>
              </button>
              <button
                onClick={() => setLobbyTab('spectate')}
                className={`px-6 py-2.5 rounded-xl text-xs font-extrabold transition-all flex items-center gap-2 ${
                  lobbyTab === 'spectate'
                    ? 'bg-gradient-to-r from-purple-500 to-indigo-600 text-white shadow-[0_0_15px_rgba(168,85,247,0.35)]'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <Eye className="w-4 h-4" />
                <span>مشاهدة مباراة بكود</span>
              </button>
            </div>
          </div>

          {errorMsg && (
            <div className="p-3.5 rounded-xl bg-red-500/10 border border-red-500/30 text-red-300 text-xs text-center">
              ⚠️ {errorMsg}
            </div>
          )}

          {/* TAB 1: CREATE TEAM DUEL */}
          {lobbyTab === 'create' && (
            !isCfVerified ? (
              <div className="py-6">
                <CfVerificationPrompt
                  onGoToSettings={onRequireVerification}
                  title="توثيق حساب Codeforces مطلوب لإنشاء مبارزة فرق"
                  message="لإنشاء غرفة فرق وتحديد المسائل ومنافسة الفرق، يجب توثيق حساب Codeforces الخاص بك أولاً ليتمكن النظام من جلب تصنيفك وحساب حلولك."
                />
              </div>
            ) : (
            <div className="dash-card space-y-6 p-6 sm:p-8">
              {/* Room Title */}
              <div>
                <label className="block text-xs font-mono uppercase text-slate-400 mb-1.5 font-bold">
                  اسم المبارزة (ROOM TITLE)
                </label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="مثال: تحدي جامعات مصر للفرق البرمجية"
                  className="w-full px-4 py-2.5 rounded-xl bg-[#06080d]/90 border border-white/10 text-white text-sm focus:border-cyan-400 focus:outline-none transition-all"
                />
              </div>

              {/* Grid: Team Count & Members Per Team */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {/* Team Count */}
                <div>
                  <div className="text-xs font-mono uppercase text-slate-400 mb-2 font-bold flex items-center justify-between">
                    <span>عدد الفرق (TEAMS COUNT)</span>
                    <span className="text-cyan-300">{teamCount} فرق متنافسة</span>
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    {[
                      { val: 2, label: 'فريقين (2 Teams)' },
                      { val: 3, label: '3 فرق (3 Teams)' },
                      { val: 4, label: '4 فرق (4 Teams)' }
                    ].map(t => (
                      <button
                        key={t.val}
                        type="button"
                        onClick={() => setTeamCount(t.val)}
                        className={`p-3 rounded-xl border text-center text-xs font-bold transition-all ${
                          teamCount === t.val
                            ? 'bg-cyan-500/20 border-cyan-400 text-cyan-200 shadow-[0_0_15px_rgba(6,182,212,0.25)]'
                            : 'bg-slate-900/60 border-white/10 text-slate-400 hover:text-white hover:bg-slate-800'
                        }`}
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Members Per Team */}
                <div>
                  <div className="text-xs font-mono uppercase text-slate-400 mb-2 font-bold flex items-center justify-between">
                    <span>أعضاء كل فريق (MEMBERS PER TEAM)</span>
                    <span className="text-cyan-300">{membersPerTeam} لاعبين لكل فريق</span>
                  </div>
                  <div className="grid grid-cols-5 gap-1.5">
                    {[
                      { val: 1, label: '1 فرد' },
                      { val: 2, label: '2 لاعب' },
                      { val: 3, label: '3 (ICPC)' },
                      { val: 4, label: '4 لاعب' },
                      { val: 5, label: '5 لاعب' }
                    ].map(m => (
                      <button
                        key={m.val}
                        type="button"
                        onClick={() => setMembersPerTeam(m.val)}
                        className={`p-2.5 rounded-xl border text-center text-xs font-bold transition-all ${
                          membersPerTeam === m.val
                            ? 'bg-cyan-500/20 border-cyan-400 text-cyan-200 shadow-[0_0_15px_rgba(6,182,212,0.25)]'
                            : 'bg-slate-900/60 border-white/10 text-slate-400 hover:text-white hover:bg-slate-800'
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Grid: Problem Count (up to 14) & Duration (up to 5 hours) */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-2 border-t border-white/10">
                {/* Problem Count */}
                <div>
                  <div className="text-xs font-mono uppercase text-slate-400 mb-2 font-bold flex items-center justify-between">
                    <span>عدد المسائل (1 إلى 14 مسألة)</span>
                    <span className="text-cyan-300 font-extrabold">{problemCount} مسألة</span>
                  </div>
                  <div className="flex items-center gap-3">
                    <input
                      type="range"
                      min="1"
                      max="14"
                      value={problemCount}
                      onChange={(e) => setProblemCount(Number(e.target.value))}
                      className="w-full accent-cyan-400"
                    />
                    <span className="w-10 h-10 rounded-xl bg-cyan-500/10 border border-cyan-400/30 flex items-center justify-center font-mono font-black text-cyan-300 shrink-0">
                      {problemCount}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1.5 mt-2">
                    {[1, 3, 5, 7, 10, 14].map(num => (
                      <button
                        key={num}
                        type="button"
                        onClick={() => setProblemCount(num)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-mono border ${
                          problemCount === num ? 'bg-cyan-500/20 border-cyan-400 text-cyan-200' : 'bg-slate-800 text-slate-400 border-white/10'
                        }`}
                      >
                        {num} مسألة
                      </button>
                    ))}
                  </div>
                </div>

                {/* Duration (up to 5 hours) */}
                <div>
                  <div className="text-xs font-mono uppercase text-slate-400 mb-2 font-bold flex items-center justify-between">
                    <span>مدة المبارزة (حتى 5 ساعات)</span>
                    <span className="text-cyan-300 font-extrabold">{formatTime(durationMinutes * 60)}</span>
                  </div>
                  <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
                    {[
                      { val: 30, label: '30 د' },
                      { val: 60, label: '1 ساعة' },
                      { val: 120, label: '2 ساعة' },
                      { val: 180, label: '3 ساعات' },
                      { val: 240, label: '4 ساعات' },
                      { val: 300, label: '5 ساعات' }
                    ].map(d => (
                      <button
                        key={d.val}
                        type="button"
                        onClick={() => setDurationMinutes(d.val)}
                        className={`p-2 rounded-xl border text-center text-xs font-bold transition-all ${
                          durationMinutes === d.val
                            ? 'bg-cyan-500/20 border-cyan-400 text-cyan-200 shadow-[0_0_15px_rgba(6,182,212,0.25)]'
                            : 'bg-slate-900/60 border-white/10 text-slate-400 hover:text-white'
                        }`}
                      >
                        {d.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Rating Range */}
              <div className="space-y-2.5 pt-2 border-t border-white/10">
                <div className="text-xs font-mono uppercase text-slate-400 font-bold">
                  نطاق تقييم المسائل على كودفورس (RATING RANGE)
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                  {ratingPresets.map(preset => {
                    const isActive = minRating === preset.min && maxRating === preset.max;
                    return (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() => { setMinRating(preset.min); setMaxRating(preset.max); }}
                        className={`p-2.5 rounded-xl border text-center text-xs font-bold transition-all ${
                          isActive
                            ? 'bg-cyan-500/20 border-cyan-400 text-cyan-200 shadow-[0_0_15px_rgba(6,182,212,0.25)]'
                            : 'bg-slate-900/60 border-white/10 text-slate-400 hover:text-white'
                        }`}
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Tags / Topics */}
              <div className="space-y-2.5 pt-2 border-t border-white/10">
                <div className="text-xs font-mono uppercase text-slate-400 font-bold">
                  مواضيع وتصنيفات المسائل (TOPICS)
                </div>
                <div className="flex flex-wrap gap-2">
                  {availableTags.map(tag => {
                    const active = selectedTags.includes(tag);
                    return (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => toggleTag(tag)}
                        className={`px-3 py-1.5 rounded-xl text-xs font-mono font-bold transition-all border ${
                          active
                            ? 'bg-cyan-500/20 text-cyan-200 border-cyan-400/50 shadow-sm'
                            : 'bg-slate-900/80 text-slate-400 border-white/10 hover:text-white'
                        }`}
                      >
                        #{tag}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Submit Button */}
              <button
                type="button"
                disabled={creating}
                onClick={handleCreate}
                className="w-full py-4 rounded-xl glow-btn text-base font-extrabold flex items-center justify-center gap-2 mt-4"
              >
                <Swords className="w-5 h-5" />
                <span>{creating ? 'جاري سحب المسائل وتجهيز الغرفة...' : 'إنشاء غرفة مبارزة الفرق الآن'}</span>
              </button>
            </div>
            )
          )}

          {/* TAB 2: JOIN TEAM DUEL */}
          {lobbyTab === 'join' && (
            <div className="dash-card max-w-xl mx-auto p-8 space-y-6 text-center">
              <div className="w-16 h-16 rounded-2xl bg-cyan-500/15 border border-cyan-400/30 text-cyan-400 flex items-center justify-center mx-auto shadow-[0_0_20px_rgba(6,182,212,0.25)]">
                <LogIn className="w-8 h-8" />
              </div>
              <div>
                <h2 className="text-lg font-bold text-white">الانضمام لمبارزة فرق قائمة</h2>
                <p className="text-xs text-slate-400 mt-1">
                  أدخل كود الغرفة المكوّن من 6 أحرف للانضمام مباشرة، ومن الداخل يمكنك اختيار فريقك بحرية!
                </p>
              </div>

              <form onSubmit={handleJoin} className="space-y-4">
                {errorMsg && (
                  <div className="p-3.5 rounded-xl bg-red-500/15 border border-red-500/40 text-red-300 text-xs text-center font-bold flex items-center justify-center gap-2 animate-fadeIn">
                    <XCircle className="w-4 h-4 shrink-0 text-red-400" />
                    <span>{errorMsg}</span>
                  </div>
                )}
                <div className="relative">
                  <input
                    type="text"
                    maxLength={22}
                    value={roomCodeInput}
                    onChange={(e) => setRoomCodeInput(e.target.value.toUpperCase())}
                    placeholder="TM-XXXXXX  أو  TM-XXXXXX?TEAM=0"
                    className="w-full text-center font-mono font-black text-xl tracking-widest px-4 py-3.5 rounded-xl bg-[#06080d]/90 border border-cyan-400/40 text-cyan-300 focus:outline-none focus:border-cyan-400 shadow-inner"
                  />
                  {roomCodeInput.includes('?TEAM=') && (
                    <div className="absolute -bottom-5 left-0 right-0 text-center text-[10px] text-emerald-400 font-mono">
                      كود دعوة فريق محدد — سيتم إضافتك مباشرة للفريق المحدد
                    </div>
                  )}
                </div>
                <button
                  type="submit"
                  disabled={joining || !roomCodeInput.trim()}
                  className="w-full py-3.5 rounded-xl glow-btn font-bold text-sm flex items-center justify-center gap-2"
                >
                  <Users className="w-4 h-4" />
                  <span>{joining ? 'جاري التحقق والانضمام...' : 'الانضمام إلى الغرفة'}</span>
                </button>
              </form>
            </div>
          )}

          {/* TAB 3: SPECTATE TEAM DUEL */}
          {lobbyTab === 'spectate' && (
            <div className="dash-card max-w-xl mx-auto p-8 space-y-6 text-center animate-fadeIn">
              <div className="w-16 h-16 rounded-2xl bg-purple-500/15 border border-purple-400/30 text-purple-400 flex items-center justify-center mx-auto shadow-[0_0_20px_rgba(168,85,247,0.25)]">
                <Eye className="w-8 h-8" />
              </div>
              <div>
                <h2 className="text-lg font-bold text-white">مشاهدة مبارزة فرق لايف (Spectator)</h2>
                <p className="text-xs text-slate-400 mt-1">
                  أدخل كود المشاهدة (مثل SPEC-TM-XXXXXX أو كود الغرفة) لمتابعة التحدي ومسائل الفرق لايف بدون مشاركة!
                </p>
              </div>

              <form onSubmit={(e) => { e.preventDefault(); handleSpectateRoom(spectateCodeInput); }} className="space-y-4">
                {errorMsg && (
                  <div className="p-3.5 rounded-xl bg-red-500/15 border border-red-500/40 text-red-300 text-xs text-center font-bold flex items-center justify-center gap-2 animate-fadeIn">
                    <XCircle className="w-4 h-4 shrink-0 text-red-400" />
                    <span>{errorMsg}</span>
                  </div>
                )}
                <div>
                  <input
                    type="text"
                    value={spectateCodeInput}
                    onChange={(e) => setSpectateCodeInput(e.target.value.toUpperCase())}
                    placeholder="SPEC-TM-XXXXXX  أو  TM-XXXXXX"
                    className="w-full text-center font-mono font-black text-xl tracking-widest px-4 py-3.5 rounded-xl bg-[#06080d]/90 border border-purple-400/40 text-purple-300 focus:outline-none focus:border-purple-400 shadow-inner"
                  />
                </div>
                <button
                  type="submit"
                  disabled={joining || !spectateCodeInput.trim()}
                  className="w-full py-3.5 rounded-xl bg-gradient-to-r from-purple-500 to-indigo-600 hover:from-purple-400 hover:to-indigo-500 text-white font-bold text-sm flex items-center justify-center gap-2 shadow-[0_0_20px_rgba(168,85,247,0.35)] transition-all cursor-pointer"
                >
                  <Eye className="w-4 h-4" />
                  <span>{joining ? 'جاري فتح المشاهدة...' : 'دخول لمشاهدة المباراة لايف'}</span>
                </button>
              </form>
            </div>
          )}
        </div>
      ) : (

        /* =====================================================================
            VIEW 2: ACTIVE TEAM DUEL ROOM (Arena & Team Boards)
           ===================================================================== */
        <div className="space-y-6">
          {/* Top Toolbar */}
          <div className="dash-card flex flex-wrap items-center justify-between gap-4 p-4">
            <div className="flex flex-wrap items-center gap-3">
              <span className="font-extrabold text-base text-white">{activeDuel.title}</span>
              <span className="px-2.5 py-1 rounded-lg bg-cyan-500/10 border border-cyan-400/30 text-cyan-300 text-xs font-mono font-bold flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5" />
                <span>{activeDuel.team_count} فرق • {activeDuel.members_per_team} لاعبين/فريق</span>
              </span>
              <span className="px-2.5 py-1 rounded-lg bg-purple-500/10 border border-purple-400/30 text-purple-300 text-xs font-mono font-bold flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5" />
                <span>{Math.round((activeDuel.duration_seconds || 3600) / 60)} دقيقة</span>
              </span>
              <span className="px-2.5 py-1 rounded-lg bg-emerald-500/10 border border-emerald-400/30 text-emerald-300 text-xs font-mono font-bold">
                {activeDuel.problems?.length || activeDuel.problem_count} مسألة
              </span>
            </div>

            {/* Room Code & Spectate & Leave Buttons */}
            <div className="flex items-center gap-2.5 flex-wrap">
              {/* Copy General Room Code (Only before match starts and NOT in spectator mode) */}
              {!matchStarted && !isSpectatorMode && (
                <div className="flex items-center gap-1.5 p-1 rounded-xl bg-slate-900 border border-cyan-400/40 text-cyan-300 text-xs font-mono font-bold">
                  <span className="px-1.5">{activeDuel.room_code}</span>
                  <CopyButton text={activeDuel.room_code} label="نسخ كود اللاعبين" />
                </div>
              )}

              {/* Spectator Code (Code only: SPEC-TM-XXXXXX) */}
              <div className="flex items-center gap-1.5 p-1 px-2.5 rounded-xl bg-slate-900 border border-purple-500/40 text-purple-300 text-xs font-mono font-bold">
                <Eye className="w-3.5 h-3.5 text-purple-400" />
                <span className="hidden sm:inline">كود المشاهدة:</span>
                <span className="text-white font-mono">SPEC-{activeDuel.room_code}</span>
                <CopyButton 
                  text={`SPEC-${activeDuel.room_code}`} 
                  label="نسخ كود المشاهدة" 
                  copiedLabel="تم نسخ الكود!" 
                />
              </div>

              {matchStarted && (
                <span className="px-2.5 py-1 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-300 text-xs font-bold flex items-center gap-1">
                  <Flame className="w-3.5 h-3.5 text-amber-400 animate-pulse" />
                  <span>المبارزة جارية • مسموح فقط بكود المشاهدة</span>
                </span>
              )}

              {/* Cancel Room (Creator only, if unstarted and not in spectator mode) */}
              {user?.id === activeDuel.creator_id && !matchStarted && !isSpectatorMode && (
                <button
                  type="button"
                  onClick={() => handleLeave(true)}
                  className="px-3 py-2 rounded-xl bg-slate-800 text-slate-400 hover:text-red-400 border border-white/10 hover:border-red-500/30 text-xs font-semibold transition-all flex items-center gap-1.5"
                >
                  <XCircle className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">إلغاء الغرفة</span>
                </button>
              )}

              {/* Leave Room / Leave Spectate Button */}
              {isSpectatorMode ? (
                <button
                  type="button"
                  onClick={() => { setActiveDuel(null); setIsSpectatorMode(false); }}
                  className="px-3.5 py-2 rounded-xl bg-slate-800 text-slate-300 border border-slate-700 hover:bg-slate-700 text-xs font-semibold transition-all flex items-center gap-1.5 cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>مغادرة المشاهدة</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => handleLeave(false)}
                  className="px-3.5 py-2 rounded-xl bg-red-500/10 text-red-300 border border-red-500/30 hover:bg-red-500/20 text-xs font-semibold transition-all flex items-center gap-1.5 cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>مغادرة</span>
                </button>
              )}
            </div>
          </div>

          {/* Spectator Mode Banner */}
          {isSpectatorMode && (
            <div className="dash-card flex items-center justify-between p-3.5 border border-purple-500/40 bg-purple-500/10 text-purple-200 text-xs animate-fadeIn">
              <div className="flex items-center gap-2">
                <Eye className="w-4 h-4 text-purple-400 animate-pulse" />
                <span className="font-bold">أنت تتابع هذه المبارزة في وضع المشاهدة (Spectator Mode).</span>
              </div>
              <button
                type="button"
                onClick={() => { setActiveDuel(null); setIsSpectatorMode(false); }}
                className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 text-xs font-semibold cursor-pointer transition-all"
              >
                مغادرة المشاهدة
              </button>
            </div>
          )}

          {/* 5-Second Countdown Alert */}
          {countdownSeconds !== null && (
            <div className="dash-card border-cyan-400/50 p-6 text-center space-y-2 shadow-[0_0_30px_rgba(6,182,212,0.25)] animate-pulse">
              <div className="text-amber-400 text-sm font-bold flex items-center justify-center gap-2">
                <Flame className="w-5 h-5" />
                <span>جميع الفرق جاهزة! تنطلق المبارزة خلال:</span>
              </div>
              <div className="font-gaming font-black text-6xl text-transparent bg-clip-text bg-gradient-to-r from-cyan-400 via-sky-300 to-blue-500">
                {countdownSeconds}
              </div>
            </div>
          )}

          {/* LIVE TIMER & ARENA STATUS (When started) */}
          {matchStarted && (
            <div className="dash-card flex items-center justify-between p-4 bg-gradient-to-r from-cyan-950/40 via-slate-900/60 to-purple-950/40 border border-cyan-500/30">
              <div className="flex items-center gap-3">
                <Timer className="w-6 h-6 text-cyan-400 animate-spin" style={{ animationDuration: '10s' }} />
                <div>
                  <div className="text-[10px] text-slate-400 font-bold uppercase tracking-wider font-mono">
                    الوقت المتبقي في مبارزة الفرق
                  </div>
                  <div className="font-gaming font-black text-3xl text-transparent bg-clip-text bg-gradient-to-r from-cyan-300 via-sky-300 to-blue-400">
                    {formatTime(timeLeft)}
                  </div>
                </div>
              </div>

              <div className="text-xs font-bold text-slate-300">
                <span className="text-emerald-400">المبارزة جارية الآن!</span> أي حل صحيح من أي عضو يحسب لصالح فريقه.
              </div>
            </div>
          )}

          {/* MATCH RESULT BANNER (When duel is completed) */}
          {activeDuel.result === 'completed' && (
            <div className={`dash-card p-5 border-2 ${
              myTeamIdx === activeDuel.winner_team_idx
                ? 'border-emerald-400 bg-gradient-to-r from-emerald-950/40 via-slate-900 to-teal-950/40 text-emerald-200 shadow-[0_0_30px_rgba(16,185,129,0.3)]'
                : myTeamIdx !== -1 && activeDuel.winner_team_idx !== null
                ? 'border-rose-500/50 bg-gradient-to-r from-rose-950/30 via-slate-900 to-slate-900 text-rose-200'
                : 'border-cyan-400/50 bg-gradient-to-r from-cyan-950/30 via-slate-900 to-purple-950/30 text-cyan-200'
            } space-y-3 animate-fadeIn`}>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className={`w-12 h-12 rounded-2xl flex items-center justify-center font-bold text-xl ${
                    myTeamIdx === activeDuel.winner_team_idx ? 'bg-amber-400 text-slate-950 shadow-[0_0_20px_rgba(251,191,36,0.5)]' : 'bg-slate-800 text-white'
                  }`}>
                    {myTeamIdx === activeDuel.winner_team_idx ? '🏆' : activeDuel.winner_team_idx === null ? '🤝' : '⚔️'}
                  </div>
                  <div>
                    <div className="text-xs uppercase font-mono tracking-wider font-bold">
                      {myTeamIdx === activeDuel.winner_team_idx
                        ? '🏆 انتصار مستحق • أنت الفائز (VICTORY)'
                        : myTeamIdx !== -1 && activeDuel.winner_team_idx !== null
                        ? '❌ هزيمة • أنت خاسر في هذا التحدي (DEFEAT)'
                        : 'انتهت المبارزة الرسمية للفرق'}
                    </div>
                    <h2 className="text-xl sm:text-2xl font-black text-white">
                      {activeDuel.winner_team_idx !== null
                        ? `الفريق الفائز: ${activeDuel.teams?.[activeDuel.winner_team_idx]?.name || `فريق ${activeDuel.winner_team_idx + 1}`}!`
                        : 'انتهت المبارزة بالتعادل بين الفرق!'}
                    </h2>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setShowResultModal(true)}
                  className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-bold text-xs border border-white/10 transition-all flex items-center gap-2 cursor-pointer shadow-md"
                >
                  <Trophy className="w-4 h-4 text-amber-400" />
                  <span>عرض بطاقة النتيجة</span>
                </button>
              </div>
            </div>
          )}

          {/* REAL-TIME SOLVE ALERT BANNER */}
          {lastSolveAlert && (
            <div className="p-3.5 rounded-xl bg-emerald-500/20 border-2 border-emerald-400/60 text-emerald-200 text-xs font-bold flex items-center gap-2.5 animate-bounce shadow-[0_0_25px_rgba(16,185,129,0.3)]">
              <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
              <span>
                🎉 أحرز <strong>{lastSolveAlert.userName}</strong> من <strong>{lastSolveAlert.teamName}</strong> حلاً صحيحاً لمسألة <strong>{lastSolveAlert.problemName}</strong> لصالح فريقه!
              </span>
            </div>
          )}

          {/* TOP HERO PROBLEMS SECTION: Immediately visible at top when match starts */}
          {matchStarted && (
            <div className="dash-card border-cyan-400/40 bg-gradient-to-r from-cyan-950/40 via-slate-900/80 to-purple-950/40 p-5 space-y-4 shadow-[0_0_25px_rgba(6,182,212,0.15)]">
              <div className="flex flex-wrap items-center justify-between border-b border-white/10 pb-3 gap-2">
                <div className="flex items-center gap-2">
                  <Swords className="w-5 h-5 text-cyan-400 animate-pulse" />
                  <h3 className="font-extrabold text-base text-white">
                    مسائل التحدي المفتوحة للحل الآن ({activeDuel.problems?.length || activeDuel.problem_count} مسألة)
                  </h3>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleManualCheck}
                    disabled={checkingSubmissions}
                    className="px-3 py-1.5 rounded-xl bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/40 text-cyan-300 font-bold text-xs flex items-center gap-1.5 transition-all cursor-pointer shadow-sm"
                    title="التحقق فوراً من حلول الفرق على Codeforces"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${checkingSubmissions ? 'animate-spin text-cyan-400' : ''}`} />
                    <span>{checkingSubmissions ? 'جاري الفحص...' : 'فحص الحلول الآن'}</span>
                  </button>
                  <span className="text-xs text-emerald-400 font-bold bg-emerald-500/10 border border-emerald-400/30 px-3 py-1.5 rounded-xl hidden sm:inline">
                    حل أي عضو بالمسألة يُحسب فوراً لفريقه
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {activeDuel.problems?.map((p, idx) => {
                  const isSolvedByMyTeam = myTeamIdx !== -1 && p.solvedByTeams?.some(s => s.teamIdx === myTeamIdx);
                  return (
                    <div
                      key={p.id || idx}
                      className={`p-4 rounded-2xl bg-[#060a14] border transition-all space-y-3 group shadow-md ${
                        isSolvedByMyTeam
                          ? 'border-emerald-400/70 shadow-[0_0_20px_rgba(16,185,129,0.2)] bg-gradient-to-b from-[#06140e] to-[#060a14]'
                          : 'border-cyan-400/30 hover:border-cyan-400'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="px-2 py-0.5 rounded bg-cyan-500/20 text-cyan-300 font-mono font-black text-xs border border-cyan-400/40">
                            {p.contestId}{p.index}
                          </span>
                          <span className="font-extrabold text-sm text-white group-hover:text-cyan-300 transition-colors">
                            {p.name}
                          </span>
                        </div>
                        <span className="px-2 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30 font-mono text-xs font-bold shrink-0">
                          Rating: {p.rating || 1200}
                        </span>
                      </div>

                      {/* Solved Status Badges by Teams */}
                      {p.solvedByTeams && p.solvedByTeams.length > 0 ? (
                        <div className="p-2.5 rounded-xl bg-emerald-950/40 border border-emerald-500/40 space-y-1.5 text-xs">
                          {isSolvedByMyTeam ? (
                            <div className="flex items-center gap-1.5 text-emerald-300 font-black text-xs">
                              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                              <span>فريقك قام بحل المسألة بنجاح! ✓</span>
                            </div>
                          ) : (
                            <div className="text-slate-400 text-[10px] font-bold">
                              الفرق التي حلت المسألة:
                            </div>
                          )}
                          <div className="flex flex-wrap gap-1.5">
                            {p.solvedByTeams.map((s, sidx) => (
                              <span
                                key={sidx}
                                className={`px-2 py-0.5 rounded text-[10px] font-bold flex items-center gap-1 border ${
                                  s.teamIdx === myTeamIdx
                                    ? 'bg-emerald-500/30 border-emerald-400 text-emerald-200'
                                    : 'bg-purple-500/20 border-purple-400/30 text-purple-200'
                                }`}
                              >
                                <span>{s.teamName}</span>
                                <span className="opacity-75 font-normal">({s.userName})</span>
                              </span>
                            ))}
                          </div>
                        </div>
                      ) : (
                        <div className="text-[11px] text-slate-500 flex items-center gap-1 font-mono">
                          <Clock className="w-3 h-3 text-slate-600" />
                          <span>لم يحلها أي فريق بعد</span>
                        </div>
                      )}

                      <div className="flex flex-wrap gap-1">
                        {p.tags?.map((t, tidx) => (
                          <span key={tidx} className="text-[10px] text-slate-400 font-mono bg-white/5 px-2 py-0.5 rounded">
                            #{t}
                          </span>
                        ))}
                      </div>

                      <a
                        href={p.url}
                        target="_blank"
                        rel="noreferrer"
                        className={`w-full py-2.5 rounded-xl text-white font-extrabold text-xs flex items-center justify-center gap-2 transition-all shadow-md ${
                          isSolvedByMyTeam
                            ? 'bg-emerald-600 hover:bg-emerald-500'
                            : 'bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 shadow-[0_0_15px_rgba(6,182,212,0.3)]'
                        }`}
                      >
                        <span>{isSolvedByMyTeam ? 'تم حلها ✓ • فتح المسألة' : 'حل المسألة على Codeforces'}</span>
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* WAITING LOBBY / UNASSIGNED PLAYERS */}
          {((activeDuel.waitingPlayers && activeDuel.waitingPlayers.length > 0) || (!isSpectatorMode && myTeamIdx === -1)) && (
            <div className="dash-card border-amber-500/40 bg-gradient-to-r from-amber-950/20 via-slate-900/70 to-slate-900/90 p-4 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-2">
                <div className="flex items-center gap-2">
                  <Users className="w-4 h-4 text-amber-400 animate-pulse" />
                  <span className="font-extrabold text-sm text-white">
                    صالة الانتظار (Waiting Lobby) • بانتظار اختيار الفرق
                  </span>
                </div>
                {!isSpectatorMode && myTeamIdx === -1 ? (
                  <span className="px-3 py-1 rounded-xl bg-amber-500/20 text-amber-300 border border-amber-500/40 font-bold text-xs animate-bounce">
                    👉 أنت حالياً في صالة الانتظار: اضغط [انضمام لهذا الفريق] على الفريق الذي تريده!
                  </span>
                ) : (
                  <span className="text-xs text-slate-400">
                    يمكن للأعضاء بالأسفل اختيار الفريق والانضمام لمقعد شاغر
                  </span>
                )}
              </div>
              <div className="flex flex-wrap gap-2 pt-1">
                {activeDuel.waitingPlayers && activeDuel.waitingPlayers.length > 0 ? (
                  activeDuel.waitingPlayers.map(p => {
                    const wAvatar = (p.id === user?.id ? user?.avatar_url : null) || p.avatarUrl || null;
                    return (
                      <div key={p.id} className="px-3 py-1.5 rounded-xl bg-slate-900/90 border border-amber-400/30 text-xs flex items-center gap-2">
                        <span className="w-2 h-2 rounded-full bg-amber-400 animate-ping"></span>
                        <div className="w-6 h-6 rounded-full bg-slate-800 border border-amber-400/40 flex items-center justify-center font-mono font-bold text-[10px] text-amber-300 relative overflow-hidden shrink-0">
                          {wAvatar && !String(wAvatar).includes('default_warrior.png') && (
                            <img
                              src={wAvatar}
                              alt={p.displayName || 'Player'}
                              className="w-full h-full rounded-full object-cover absolute inset-0 z-10"
                              onError={(e) => { e.currentTarget.style.display = 'none'; }}
                            />
                          )}
                          <span>{(p.displayName || 'U').slice(0, 2).toUpperCase()}</span>
                        </div>
                        <span className="font-bold text-white">{p.displayName}</span>
                        <span className="text-[10px] text-slate-400 font-mono">CF: {p.cfHandle || 'Unverified'}</span>
                        {!isSpectatorMode && p.id === user?.id && (
                          <span className="text-[10px] text-amber-300 font-bold bg-amber-500/20 px-1.5 py-0.5 rounded">أنت</span>
                        )}
                      </div>
                    );
                  })
                ) : (
                  !isSpectatorMode && myTeamIdx === -1 && (
                    <div className="px-3 py-1.5 rounded-xl bg-slate-900/90 border border-amber-400/30 text-xs flex items-center gap-2">
                      <span className="w-2 h-2 rounded-full bg-amber-400 animate-ping"></span>
                      <div className="w-6 h-6 rounded-full bg-slate-800 border border-amber-400/40 flex items-center justify-center font-mono font-bold text-[10px] text-amber-300 relative overflow-hidden shrink-0">
                        {user?.avatar_url && !String(user.avatar_url).includes('default_warrior.png') && (
                          <img
                            src={user.avatar_url}
                            alt={user?.display_name || user?.username || 'You'}
                            className="w-full h-full rounded-full object-cover absolute inset-0 z-10"
                            onError={(e) => { e.currentTarget.style.display = 'none'; }}
                          />
                        )}
                        <span>{(user?.display_name || user?.username || 'U').slice(0, 2).toUpperCase()}</span>
                      </div>
                      <span className="font-bold text-white">{user?.display_name || user?.username} (أنت)</span>
                    </div>
                  )
                )}
              </div>
            </div>
          )}

          {/* =================================================================
              TEAMS DISPLAY BOARDS (Side-by-Side Grid)
             ================================================================= */}
          <div className={`grid gap-4 ${
            activeDuel.team_count === 2 ? 'grid-cols-1 md:grid-cols-2' :
            activeDuel.team_count === 3 ? 'grid-cols-1 md:grid-cols-3' : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4'
          }`}>
            {activeDuel.teams?.map((team, idx) => {
              const cfg = TEAM_CONFIGS[idx] || TEAM_CONFIGS[0];
              const isMyTeam = idx === myTeamIdx;
              const isWinnerTeam = activeDuel.result === 'completed' && team.teamIdx === activeDuel.winner_team_idx;
              const isDefeatedTeam = activeDuel.result === 'completed' && activeDuel.winner_team_idx !== null && team.teamIdx !== activeDuel.winner_team_idx;
              const slotsCount = activeDuel.members_per_team || 2;
              const filledSlots = team.members || [];
              const emptySlots = Math.max(0, slotsCount - filledSlots.length);

              return (
                <div
                  key={team.teamIdx}
                  className={`dash-card border-2 ${
                    isWinnerTeam
                      ? 'border-amber-400 bg-amber-950/20 shadow-[0_0_35px_rgba(251,191,36,0.35)]'
                      : isDefeatedTeam
                      ? 'border-slate-800 bg-slate-950/50 opacity-80'
                      : `${cfg.border} ${cfg.bg}`
                  } flex flex-col justify-between p-4 space-y-4 transition-all relative overflow-hidden`}
                >
                  {isWinnerTeam && (
                    <div className="absolute top-2 left-2 px-2.5 py-0.5 rounded text-[10px] font-mono font-black bg-gradient-to-r from-amber-400 to-yellow-300 text-slate-950 shadow-md flex items-center gap-1 animate-pulse">
                      <Trophy className="w-3 h-3" />
                      <span>الفريق الفائز (Winner)</span>
                    </div>
                  )}

                  {!isWinnerTeam && isMyTeam && (
                    <div className="absolute top-2 left-2 px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-cyan-400 text-slate-950 shadow">
                      فريقك الحالي
                    </div>
                  )}

                  {/* Team Header */}
                  <div>
                    <div className="flex items-center justify-between pb-2 border-b border-white/10">
                      <div className="flex items-center gap-2">
                        <Shield className={`w-5 h-5 ${isWinnerTeam ? 'text-amber-400' : cfg.text}`} />
                        {editingTeamIdx === team.teamIdx ? (
                          <div className="flex items-center gap-1.5">
                            <input
                              type="text"
                              value={newTeamName}
                              onChange={(e) => setNewTeamName(e.target.value)}
                              maxLength={30}
                              className="px-2 py-0.5 rounded bg-slate-900 border border-cyan-400 text-white font-bold text-xs focus:outline-none"
                              autoFocus
                            />
                            <button
                              type="button"
                              onClick={() => handleSaveRename(team.teamIdx)}
                              disabled={renamingLoading}
                              className="p-1 rounded bg-emerald-500/20 text-emerald-300 hover:bg-emerald-500/30"
                              title="حفظ الاسم الجديد"
                            >
                              <Check className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingTeamIdx(null)}
                              className="p-1 rounded bg-red-500/20 text-red-300 hover:bg-red-500/30"
                              title="إلغاء"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : (
                          <div className="flex items-center gap-1.5">
                            <h3 className={`font-black text-base ${isWinnerTeam ? 'text-amber-300' : cfg.text}`}>
                              {team.name}
                            </h3>
                            {isMyTeam && !matchStarted && (
                              <button
                                type="button"
                                onClick={() => handleStartRename(team.teamIdx, team.name)}
                                className="p-1 rounded hover:bg-white/10 text-slate-400 hover:text-cyan-300 transition-all"
                                title="تعديل اسم الفريق (متاح لأعضاء الفريق)"
                              >
                                <Edit2 className="w-3 h-3" />
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5">
                        {isDefeatedTeam && (
                          <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-rose-500/10 text-rose-300 border border-rose-500/20">
                            خاسر
                          </span>
                        )}
                        <span className={`px-2 py-0.5 rounded-full text-[11px] font-mono font-bold ${cfg.badge}`}>
                          {filledSlots.length} / {slotsCount}
                        </span>
                      </div>
                    </div>

                    {/* Team Solves Live Score & Solved Problems */}
                    {matchStarted && (
                      <div className="mt-3 p-2.5 rounded-xl bg-slate-900/80 border border-white/10 space-y-1.5 text-xs">
                        <div className="flex items-center justify-between text-[11px] font-bold">
                          <span className="text-slate-400 flex items-center gap-1">
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                            <span>المسائل المحلولة:</span>
                          </span>
                          <span className="font-mono font-black text-cyan-300">
                            {team.solvesCount || 0} / {activeDuel.problems?.length || activeDuel.problem_count}
                          </span>
                        </div>
                        <div className="w-full bg-slate-800 rounded-full h-1.5 overflow-hidden">
                          <div
                            className={`h-full transition-all duration-500 ${
                              isWinnerTeam ? 'bg-amber-400' : 'bg-gradient-to-r from-cyan-400 to-blue-500'
                            }`}
                            style={{
                              width: `${Math.min(100, (((team.solvesCount || 0) / (activeDuel.problems?.length || activeDuel.problem_count || 1)) * 100))}%`
                            }}
                          />
                        </div>
                        {team.solves && team.solves.length > 0 && (
                          <div className="flex flex-wrap gap-1 pt-1">
                            {team.solves.map((s, sidx) => (
                              <span
                                key={sidx}
                                className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-400/40"
                                title={`حلت بواسطة ${s.userName} في ${new Date(s.solvedAt).toLocaleTimeString()}`}
                              >
                                ✓ {s.problemIndex} ({s.userName})
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    )}

                    {/* Members List */}
                    <div className="space-y-2.5 mt-3">
                      {filledSlots.map((m) => {
                        const memberAvatar = (m.id === user?.id ? user?.avatar_url : null) || m.avatarUrl || null;
                        return (
                          <div
                            key={m.id}
                            className="flex items-center justify-between p-2.5 rounded-xl bg-slate-900/80 border border-white/10 text-xs"
                          >
                            <div className="flex items-center gap-2.5 truncate">
                              <div className="w-7 h-7 rounded-full bg-slate-800 border border-cyan-400/40 flex items-center justify-center font-mono font-bold text-[10px] text-cyan-300 shrink-0 relative overflow-hidden">
                                {memberAvatar && !String(memberAvatar).includes('default_warrior.png') && (
                                  <img
                                    src={memberAvatar}
                                    alt={m.displayName || 'Member'}
                                    className="w-full h-full rounded-full object-cover absolute inset-0 z-10"
                                    onError={(e) => { e.currentTarget.style.display = 'none'; }}
                                  />
                                )}
                                <span>{m.displayName.slice(0, 2).toUpperCase()}</span>
                              </div>
                              <div className="truncate">
                                <div className="font-bold text-white truncate flex items-center gap-1.5">
                                  <span>{m.displayName}</span>
                                  {m.id === activeDuel.creator_id && (
                                    <Crown className="w-3 h-3 text-amber-400 shrink-0" title="منشئ الغرفة" />
                                  )}
                                </div>
                                <div className="text-[10px] font-mono text-slate-400">
                                  CF: {m.cfHandle || 'Unverified'} • {m.duelRating || 1200} Elo
                                </div>
                              </div>
                            </div>

                            {/* Member Ready Pill */}
                            <div className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold shrink-0 ${
                              m.isReady ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/40' : 'bg-slate-800 text-slate-400 border border-white/10'
                            }`}>
                              {m.isReady ? 'READY' : 'WAITING'}
                            </div>
                          </div>
                        );
                      })}

                      {/* Empty Slots */}
                      {Array.from({ length: emptySlots }).map((_, slotI) => (
                        <div
                          key={`empty_${slotI}`}
                          className="p-3 rounded-xl border border-dashed border-white/15 bg-slate-900/30 flex items-center justify-between text-xs"
                        >
                          <span className="text-slate-500 italic text-[11px]">مقعد متاح في الفريق</span>
                          {!isMyTeam && !matchStarted && !isSpectatorMode && (
                            <button
                              type="button"
                              onClick={() => handleSwitchTeam(team.teamIdx)}
                              className="px-2.5 py-1 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-300 text-[11px] font-bold border border-cyan-400/30 transition-all flex items-center gap-1 shadow-sm"
                            >
                              <ArrowRightLeft className="w-3 h-3" />
                              <span>{myTeamIdx === -1 ? 'انضمام لهذا الفريق' : 'انتقال لهنا'}</span>
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Team Card Bottom / Copy Direct Team Invite (Only before match starts and NOT in spectator mode) */}
                  {!matchStarted && !isSpectatorMode && (
                    <div className="pt-2 border-t border-white/10 flex items-center justify-between text-[11px]">
                      <span className="text-slate-500">دعوة مباشرة لهذا الفريق</span>
                      <button
                        type="button"
                        onClick={() => copyToClipboard(`${activeDuel.room_code}?TEAM=${team.teamIdx}`, `team_${team.teamIdx}`)}
                        className="text-cyan-400 hover:text-cyan-300 font-mono font-bold flex items-center gap-1"
                        title={`كود الدعوة: ${activeDuel.room_code}?TEAM=${team.teamIdx}`}
                      >
                        {copiedCode === `team_${team.teamIdx}` ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                        <span>{copiedCode === `team_${team.teamIdx}` ? 'تم النسخ!' : 'نسخ كود الفريق'}</span>
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* READY BUTTON FOR USER (Before Match Start, only for active players) */}
          {!matchStarted && !isSpectatorMode && (
            <div className="dash-card p-4 text-center space-y-2">
              <button
                type="button"
                onClick={handleToggleReady}
                className={`w-full max-w-md py-3.5 rounded-xl font-extrabold text-sm transition-all shadow-lg mx-auto flex items-center justify-center gap-2 border ${
                  myMember?.isReady
                    ? 'bg-emerald-500/20 border-emerald-400 text-emerald-300 hover:bg-emerald-500/30'
                    : 'glow-btn'
                }`}
              >
                <UserCheck className="w-4 h-4" />
                <span>{myMember?.isReady ? 'أنت مستعد الآن (اضغط للإلغاء)' : 'اضغط للتأكيد: أنا مستعد (Ready)'}</span>
              </button>
              <p className="text-[11px] text-slate-400">
                الحالة: <span className="text-cyan-300 font-bold">{readyMembers} من {totalMembers} لاعبين جاهزون</span>. يبدأ العد التنازلي فور جهوزية الجميع في فريقين على الأقل.
              </p>
            </div>
          )}

          {/* =================================================================
              MEDIA BAR: AUDIO, VIDEO & SCREEN SHARE (LiveKit Cloud)
             ================================================================= */}
          <DuelMediaRoom
            matchId={activeDuel.id}
            user={user}
            opponent={{ display_name: 'أعضاء الفرق الأخرى', username: 'TeamOpponents' }}
            matchStarted={matchStarted}
          />

          {/* =================================================================
              MATCH ARENA: PROBLEMS LIST (1 to 14) & TEAM CHAT
             ================================================================= */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Left 2 Cols: Problems List */}
            <div className="lg:col-span-2 dash-card p-5 space-y-4">
              <div className="flex items-center justify-between border-b border-white/10 pb-3">
                <div className="flex items-center gap-2">
                  <Swords className="w-4 h-4 text-cyan-400" />
                  <h3 className="font-extrabold text-base text-white">
                    مسائل التحدي ({activeDuel.problems?.length || activeDuel.problem_count} مسألة)
                  </h3>
                </div>
                <span className="text-xs text-slate-400 font-mono">
                  {matchStarted ? 'مفتوحة للحل على كودفورس' : 'تفتح فور بدء المبارزة'}
                </span>
              </div>

              {!matchStarted ? (
                <div className="py-12 text-center space-y-3">
                  <div className="w-12 h-12 rounded-2xl bg-cyan-500/10 border border-cyan-400/30 text-cyan-400 flex items-center justify-center mx-auto">
                    <Clock className="w-6 h-6" />
                  </div>
                  <div className="text-sm font-bold text-white">المسائل محجوبة حالياً</div>
                  <p className="text-xs text-slate-400 max-w-md mx-auto">
                    سيتم الكشف عن جميع المسائل ({activeDuel.problem_count} مسألة) بروابطها المباشرة فور اكتمال استعداد الفرق وبدء التايمر!
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {activeDuel.problems?.map((p, idx) => (
                    <div
                      key={p.id || idx}
                      className="p-3.5 rounded-xl bg-slate-900/90 border border-white/10 hover:border-cyan-400/40 transition-all space-y-2 group"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2 truncate">
                          <span className="w-6 h-6 rounded-lg bg-cyan-500/20 text-cyan-300 font-mono font-bold text-xs flex items-center justify-center shrink-0">
                            #{idx + 1}
                          </span>
                          <span className="font-bold text-sm text-white group-hover:text-cyan-300 transition-colors truncate">
                            {p.name}
                          </span>
                        </div>
                        <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-slate-800 text-amber-300 border border-amber-400/25 shrink-0">
                          {p.rating || 1200}
                        </span>
                      </div>

                      <div className="flex items-center justify-between pt-1">
                        <span className="text-[11px] font-mono text-slate-400">
                          CF {p.contestId}{p.index}
                        </span>
                        <a
                          href={p.url || `https://codeforces.com/problemset/problem/${p.contestId}/${p.index}`}
                          target="_blank"
                          rel="noreferrer"
                          className="px-2.5 py-1 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-300 text-xs font-bold border border-cyan-400/30 transition-all flex items-center gap-1"
                        >
                          <span>حل المسألة</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Right Col: Team Duel Chat (All vs Team) */}
            <div className="dash-card p-4 flex flex-col justify-between space-y-3 h-[460px]">
              <div>
                {/* Chat Scope Tabs */}
                <div className="flex items-center justify-between pb-2.5 border-b border-white/10">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-white">
                    <MessageSquare className="w-4 h-4 text-cyan-400" />
                    <span>شات المبارزة</span>
                  </div>
                  <div className="flex rounded-lg bg-slate-900 border border-white/10 p-0.5 text-[10px] font-bold">
                    <button
                      type="button"
                      onClick={() => setChatScope('all')}
                      className={`px-2 py-1 rounded-md transition-all ${chatScope === 'all' ? 'bg-cyan-500 text-slate-950' : 'text-slate-400'}`}
                    >
                      عام (الكل)
                    </button>
                    <button
                      type="button"
                      onClick={() => setChatScope('team')}
                      className={`px-2 py-1 rounded-md transition-all ${chatScope === 'team' ? 'bg-cyan-500 text-slate-950' : 'text-slate-400'}`}
                    >
                      فريقي فقط
                    </button>
                  </div>
                </div>

                {/* Messages Box */}
                <div className="overflow-y-auto max-h-[330px] space-y-2 pr-1 mt-2 text-xs">
                  {messages
                    .filter(m => chatScope === 'all' ? true : (m.teamIdx === myTeamIdx || m.teamIdx === -1))
                    .map((msg, i) => (
                      <div
                        key={i}
                        className={`p-2 rounded-xl border ${
                          msg.sender === 'System'
                            ? 'bg-slate-900/60 border-white/10 text-slate-400 text-[11px]'
                            : msg.sender === (user?.display_name || user?.username)
                            ? 'bg-cyan-500/15 border-cyan-400/30 text-white mr-auto'
                            : 'bg-slate-800/80 border-white/10 text-white ml-auto'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 text-[10px] text-slate-400 mb-0.5">
                          <span className="font-bold text-cyan-300">{msg.sender}</span>
                          <span className="font-mono">{msg.time}</span>
                        </div>
                        <p className="leading-relaxed">{msg.text}</p>
                      </div>
                    ))}
                  <div ref={chatBottomRef} />
                </div>
              </div>

              {/* Chat Input */}
              <form onSubmit={handleSendMessage} className="flex gap-2 pt-2 border-t border-white/10">
                <input
                  type="text"
                  value={inputMsg}
                  onChange={(e) => setInputMsg(e.target.value)}
                  placeholder={chatScope === 'team' ? 'اكتب رسالة لفريقك فقط...' : 'اكتب رسالة للجميع...'}
                  className="flex-1 px-3 py-2 rounded-xl bg-slate-900 border border-white/10 text-white text-xs focus:outline-none focus:border-cyan-400"
                />
                <button
                  type="submit"
                  disabled={!inputMsg.trim()}
                  className="p-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold transition-all disabled:opacity-50"
                >
                  <Send className="w-4 h-4" />
                </button>
              </form>
            </div>
          </div>

          {/* =================================================================
              VICTORY / DEFEAT CELEBRATION MODAL (WINNER vs LOSER)
             ================================================================= */}
          {showResultModal && activeDuel.result === 'completed' && (
            <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md animate-fadeIn">
              <div className={`dash-card max-w-lg w-full p-6 sm:p-8 text-center space-y-6 border-2 relative overflow-hidden shadow-2xl ${
                myTeamIdx === activeDuel.winner_team_idx
                  ? 'border-emerald-400 shadow-[0_0_60px_rgba(16,185,129,0.35)]'
                  : myTeamIdx !== -1 && activeDuel.winner_team_idx !== null
                  ? 'border-rose-500/60 shadow-[0_0_50px_rgba(244,63,94,0.25)]'
                  : 'border-cyan-400/60 shadow-[0_0_50px_rgba(6,182,212,0.25)]'
              }`}>
                {/* Close Button */}
                <button
                  type="button"
                  onClick={() => setShowResultModal(false)}
                  className="absolute top-4 right-4 p-2 rounded-xl bg-white/5 hover:bg-white/10 text-slate-400 hover:text-white transition-all cursor-pointer"
                  title="إغلاق"
                >
                  <X className="w-4 h-4" />
                </button>

                {/* Big Icon */}
                <div className={`w-24 h-24 rounded-full flex items-center justify-center mx-auto shadow-2xl ${
                  myTeamIdx === activeDuel.winner_team_idx
                    ? 'bg-gradient-to-tr from-amber-500 via-yellow-400 to-amber-300 text-slate-950 animate-bounce shadow-[0_0_40px_rgba(251,191,36,0.6)]'
                    : myTeamIdx !== -1 && activeDuel.winner_team_idx !== null
                    ? 'bg-gradient-to-tr from-rose-600 to-pink-500 text-white shadow-[0_0_30px_rgba(244,63,94,0.4)]'
                    : 'bg-gradient-to-tr from-cyan-500 to-blue-600 text-white'
                }`}>
                  {myTeamIdx === activeDuel.winner_team_idx ? (
                    <Trophy className="w-12 h-12 text-slate-950" />
                  ) : myTeamIdx !== -1 && activeDuel.winner_team_idx !== null ? (
                    <XCircle className="w-12 h-12 text-white" />
                  ) : (
                    <Swords className="w-12 h-12 text-white" />
                  )}
                </div>

                {/* Titles */}
                <div className="space-y-2">
                  <div className={`inline-block px-4 py-1 rounded-full text-xs font-black tracking-wider uppercase border ${
                    myTeamIdx === activeDuel.winner_team_idx
                      ? 'bg-emerald-500/20 text-emerald-300 border-emerald-400/50'
                      : myTeamIdx !== -1 && activeDuel.winner_team_idx !== null
                      ? 'bg-rose-500/20 text-rose-300 border-rose-400/50'
                      : 'bg-cyan-500/20 text-cyan-300 border-cyan-400/50'
                  }`}>
                    {myTeamIdx === activeDuel.winner_team_idx
                      ? '🏆 VICTORY • أنت الفائز!'
                      : myTeamIdx !== -1 && activeDuel.winner_team_idx !== null
                      ? '❌ DEFEAT • أنت خاسر في هذا التحدي'
                      : 'MATCH COMPLETED • انتهت المبارزة'}
                  </div>

                  <h2 className="text-2xl sm:text-3xl font-black text-white">
                    {myTeamIdx === activeDuel.winner_team_idx
                      ? 'ألف مبروك! فريقك حقق الفوز في المبارزة! 🎉'
                      : myTeamIdx !== -1 && activeDuel.winner_team_idx !== null
                      ? `هاردلك! فاز فريق "${activeDuel.teams?.[activeDuel.winner_team_idx]?.name || `فريق ${activeDuel.winner_team_idx + 1}`}"`
                      : activeDuel.winner_team_idx !== null
                      ? `فاز فريق "${activeDuel.teams?.[activeDuel.winner_team_idx]?.name || `فريق ${activeDuel.winner_team_idx + 1}`}"!`
                      : 'انتهت المبارزة بالتعادل بين الفرق!'}
                  </h2>

                  <p className="text-xs sm:text-sm text-slate-300 max-w-sm mx-auto">
                    {myTeamIdx === activeDuel.winner_team_idx
                      ? 'أداء رائع وتنسيق متميز بين أعضاء الفريق أثمر عن حل المسائل والفوز بالصدارة!'
                      : myTeamIdx !== -1 && activeDuel.winner_team_idx !== null
                      ? 'حظاً أوفر في التحديات القادمة! يمكنك مراجعة مسائل التحدي والاستعداد للمبارزة القادمة.'
                      : 'شكراً لجميع المشاركين على التنافس والروح الرياضية العالية.'}
                  </p>
                </div>

                {/* Team Standings Summary in Modal */}
                <div className="space-y-2 text-xs text-right">
                  <div className="text-[11px] font-bold text-slate-400 border-b border-white/10 pb-1 font-mono">
                    الترتيب النهائي لفرق التحدي:
                  </div>
                  {activeDuel.teams?.map((t, tidx) => {
                    const isWinnerTeam = tidx === activeDuel.winner_team_idx;
                    return (
                      <div
                        key={t.teamIdx}
                        className={`flex items-center justify-between p-2.5 rounded-xl border ${
                          isWinnerTeam
                            ? 'bg-amber-500/15 border-amber-400/50 text-amber-200 font-bold'
                            : 'bg-slate-900/80 border-white/10 text-slate-300'
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-bold text-xs">{isWinnerTeam ? '🥇' : `${tidx + 1}.`}</span>
                          <span className="font-extrabold text-sm">{t.name}</span>
                          {tidx === myTeamIdx && (
                            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-cyan-400 text-slate-950">فريقك</span>
                          )}
                        </div>
                        <div className="font-mono font-black text-sm">
                          {t.solvesCount || 0} / {activeDuel.problems?.length || activeDuel.problem_count} مسائل
                        </div>
                      </div>
                    );
                  })}
                </div>

                <button
                  type="button"
                  onClick={() => setShowResultModal(false)}
                  className="w-full py-3.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-bold text-sm border border-slate-600 transition-all cursor-pointer shadow-lg"
                >
                  عرض تفاصيل التحدي ولوحة الغرفة
                </button>
              </div>
            </div>
          )}
          {/* Mandatory Fair-Play Modal for Team Member who got Accepted (Others keep solving!) */}
          {teamFpAlert && activeDuel?.result === 'in_progress' && user && Number(teamFpAlert.userId) === Number(user.id) && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-md p-4 animate-fadeIn">
              <div className="w-full max-w-2xl">
                <FairPlayPanel
                  mode="team"
                  matchId={activeDuel?.id}
                  suspectUserId={user.id}
                  problemIndex={teamFpAlert.problemIndex}
                  verificationAlert={teamFpAlert}
                  title={`🛡️ وصلت لـ Accepted في (${teamFpAlert.problemName})! تأكيد النزاهة عبر AWS SageMaker`}
                  subtitle="الصق الكود الذي سلمته على Codeforces لتأكيد أنه بشري واحتساب النقطة لفريقك — لو طلع AI يتم إقصاء الفريق فوراً."
                  onDisqualified={() => setTeamFpAlert(null)}
                  onVerified={() => setTeamFpAlert(null)}
                />
              </div>
            </div>
          )}

          {teamFpAlert && activeDuel?.result === 'in_progress' && user && Number(teamFpAlert.userId) !== Number(user.id) && (
            <div dir="rtl" className="fixed bottom-4 left-4 right-4 max-w-2xl mx-auto z-40 p-3.5 rounded-2xl bg-amber-950/90 border border-amber-400/50 text-amber-200 text-xs sm:text-sm font-semibold shadow-2xl animate-pulse">
              ⏳ اللاعب <strong>{teamFpAlert.userName}</strong> ({teamFpAlert.teamName}) وصل لـ Accepted في <strong>{teamFpAlert.problemName}</strong> — جاري فحص النزاهة عبر AWS SageMaker... استمروا في الحل!
            </div>
          )}
        </div>
      )}
    </div>
  );
}

