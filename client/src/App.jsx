import React, { useState, useEffect } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { Swords, X } from 'lucide-react';
import Sidebar from './components/Sidebar';
import Header from './components/Header';
import AuthModal from './components/AuthModal';
import useSidebar from './hooks/useSidebar';
import HomeStatsPage from './pages/HomeStatsPage';
import TournamentsPage from './pages/TournamentsPage';
import DuelsPage from './pages/DuelsPage';
import TeamDuelsPage from './pages/TeamDuelsPage';
import SettingsPage from './pages/SettingsPage';
import RankedDuelPage from './pages/RankedDuelPage';
import ProfilePage from './pages/ProfilePage';
import api from './services/api';

function resolveTabFromPath(pathname) {
  if (pathname.startsWith('/home') || pathname === '/app/home') return 'dashboard';
  if (pathname.includes('/team-duels')) return 'team-duels';
  if (pathname.includes('/tournaments')) return 'tournaments';
  if (pathname.includes('/ranked')) return 'ranked';
  if (pathname.includes('/profile')) return 'profile';
  if (pathname.includes('/settings')) return 'settings';
  if (pathname.includes('/duels')) return 'duels';
  return 'dashboard';
}

export default function App() {
  const location = useLocation();
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState(() => resolveTabFromPath(location.pathname));
  const [user, setUser] = useState(() => {
    try {
      if (window.location.hash.startsWith('#auth_bridge=')) {
        const b64 = decodeURIComponent(window.location.hash.slice('#auth_bridge='.length));
        const decoded = JSON.parse(decodeURIComponent(escape(window.atob(b64))));
        if (decoded?.token && decoded?.user) {
          localStorage.setItem('token', decoded.token);
          localStorage.setItem('user', JSON.stringify(decoded.user));
          window.history.replaceState(null, '', window.location.pathname + window.location.search);
          return decoded.user;
        }
      }
      const savedUser = localStorage.getItem('user');
      const token = localStorage.getItem('token');
      if (savedUser && token) return JSON.parse(savedUser);
    } catch (e) {}
    return null;
  });
  const [isAuthOpen, setIsAuthOpen] = useState(false);
  const sidebarState = useSidebar();
  const [activeMatchBanner, setActiveMatchBanner] = useState(null);
  const [isBannerDismissed, setIsBannerDismissed] = useState(false);

  // Poll for active 1v1 duel or active team duel to offer "Back to Match"
  useEffect(() => {
    if (!user) {
      setActiveMatchBanner(null);
      return;
    }

    const checkActiveMatches = async () => {
      try {
        // 1. Check 1v1 active duel
        const duelRes = await api.get('/duels/active').catch(() => ({ data: {} }));
        if (duelRes.data?.activeDuel && duelRes.data.activeDuel.result === 'in_progress') {
          const d = duelRes.data.activeDuel;
          const oppName = user.id === d.player1_id ? (d.p2_display || d.player2_name) : (d.p1_display || d.player1_name);
          setActiveMatchBanner({
            type: '1v1',
            tab: 'duels',
            id: d.id,
            roomCode: d.room_code,
            title: `مبارزة فردية 1v1 ${oppName ? `• ضد ${oppName}` : ''}`,
            isStarted: Boolean(d.start_time)
          });
          return;
        }

        // 2. Check Team Duel active
        const teamRes = await api.get('/team-duels/active').catch(() => ({ data: {} }));
        if (teamRes.data?.activeTeamDuel) {
          const td = teamRes.data.activeTeamDuel;
          setActiveMatchBanner({
            type: 'team',
            tab: 'team-duels',
            id: td.id,
            roomCode: td.room_code,
            title: `مبارزة فرق • ${td.title || td.room_code}`,
            isStarted: Boolean(td.start_time)
          });
          return;
        }

        setActiveMatchBanner(null);
      } catch (e) {
        // Ignore
      }
    };

    checkActiveMatches();
    const interval = setInterval(checkActiveMatches, 8000);
    return () => clearInterval(interval);
  }, [user]);

  // Sync activeTab whenever URL pathname changes
  useEffect(() => {
    setActiveTab(resolveTabFromPath(location.pathname));
  }, [location.pathname]);

  const switchTab = (tabId) => {
    setActiveTab(tabId);
    if (tabId === 'dashboard') navigate('/home');
    else if (tabId === 'duels') navigate('/app/duels');
    else if (tabId === 'team-duels') navigate('/app/team-duels');
    else if (tabId === 'tournaments') navigate('/app/tournaments');
    else if (tabId === 'ranked') navigate('/app/ranked');
    else if (tabId === 'profile') navigate('/app/profile');
    else if (tabId === 'settings') navigate('/app/settings');
  };

  // Restore authenticated session from localStorage only — never fall back to DB user
  useEffect(() => {
    const savedUser = localStorage.getItem('user');
    const token = localStorage.getItem('token');
    if (savedUser && token) {
      try {
        const parsed = JSON.parse(savedUser);
        setUser(parsed);
        // Silently refresh user data from DB in background
        api.get(`/users/profile/${parsed.id}`)
          .then(res => {
            if (res.data?.user) {
              setUser(res.data.user);
              localStorage.setItem('user', JSON.stringify(res.data.user));
            }
          })
          .catch(() => {
            // Token may have expired — clear storage and show guest state
            localStorage.removeItem('token');
            localStorage.removeItem('user');
            setUser(null);
          });
      } catch (e) {
        localStorage.removeItem('token');
        localStorage.removeItem('user');
        setUser(null);
      }
    }
    // No token → user stays null (guest state, no DB fallback)

    // Listen for global 401 logout events fired by api.js interceptor
    const onAuthLogout = () => { setUser(null); navigate('/'); };
    window.addEventListener('auth:logout', onAuthLogout);
    return () => window.removeEventListener('auth:logout', onAuthLogout);
  }, []);

  const handleLogout = () => {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    setUser(null);
    navigate('/');
  };

  const refreshUserData = () => {
    const token = localStorage.getItem('token');
    if (user?.id && token) {
      api.get(`/users/profile/${user.id}`)
        .then(res => {
          if (res.data?.user) {
            setUser(res.data.user);
            localStorage.setItem('user', JSON.stringify(res.data.user));
          }
        })
        .catch(() => {});
    }
  };

  const handleAuthSuccess = (loggedUser) => {
    setUser(loggedUser);
    setIsAuthOpen(false);
  };

  return (
    <div className="app-shell flex h-screen overflow-hidden text-slate-100 font-sans">
      {/* Auth Modal */}
      <AuthModal
        isOpen={!user && isAuthOpen}
        onClose={() => setIsAuthOpen(false)}
        onAuthSuccess={handleAuthSuccess}
      />

      {/* Clean Cyber Sidebar */}
      <Sidebar
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        user={user}
        sidebarState={sidebarState}
      />

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0 h-screen overflow-hidden transition-all duration-300 ease-[cubic-bezier(0.4,0,0.2,1)] motion-reduce:transition-none">
        
        {/* Top Header Pinned to Top */}
        <header className="w-full shrink-0 border-b border-white/10 bg-[#080b12]/90 backdrop-blur-xl px-4 md:px-8 py-3.5 flex flex-col sm:flex-row items-center justify-between gap-4 z-30">
          <Header
            user={user}
            onQuickDuel={() => switchTab('duels')}
            onGoToProfile={() => switchTab('profile')}
            isSidebarOpen={sidebarState.isMobile ? sidebarState.isMobileOpen : !sidebarState.isCollapsed}
            onToggleSidebar={sidebarState.toggleSidebar}
          />
          <div className="flex items-center gap-2 shrink-0">
            {user ? (
              <button
                onClick={handleLogout}
                className="px-3.5 py-1.5 rounded-xl bg-red-500/10 text-red-300 border border-red-500/30 hover:bg-red-500/20 text-xs font-semibold transition-all"
              >
                تسجيل الخروج
              </button>
            ) : (
              <button
                onClick={() => setIsAuthOpen(true)}
                className="glow-btn glow-btn--sm"
              >
                تسجيل الدخول / حساب جديد
              </button>
            )}
          </div>
        </header>

        {/* BACK TO MATCH SUGGESTION BANNER */}
        {activeMatchBanner && activeTab !== activeMatchBanner.tab && !isBannerDismissed && (
          <div className="w-full bg-gradient-to-r from-cyan-950 via-slate-900 to-blue-950 border-b border-cyan-400/40 px-4 md:px-8 py-3 flex flex-wrap items-center justify-between gap-3 shadow-[0_4px_25px_rgba(6,182,212,0.2)] z-30 animate-fadeIn">
            <div className="flex items-center gap-3">
              <span className="relative flex h-3 w-3">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-cyan-400 opacity-75"></span>
                <span className="relative inline-flex rounded-full h-3 w-3 bg-cyan-500"></span>
              </span>
              <Swords className="w-5 h-5 text-cyan-400 shrink-0" />
              <div>
                <div className="font-extrabold text-xs sm:text-sm text-white flex flex-wrap items-center gap-2">
                  <span>لديك مباراة جارية الآن! ({activeMatchBanner.title})</span>
                  <span className="px-2 py-0.5 rounded-full bg-cyan-500/20 text-cyan-300 font-mono text-[10px]">
                    كود: {activeMatchBanner.roomCode}
                  </span>
                </div>
                <p className="text-[11px] text-slate-400">
                  {activeMatchBanner.isStarted
                    ? 'المبارزة بدأت والتايمر شغال! ادخل الساحة لحل المسائل فوراً.'
                    : 'الغرفة مفتوحة بانتظار بدء التحدي. يمكنك العودة إليها في أي وقت.'}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={() => switchTab(activeMatchBanner.tab)}
                className="px-4 py-2 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-white font-black text-xs flex items-center gap-2 shadow-[0_0_20px_rgba(6,182,212,0.4)] transition-all"
              >
                <Swords className="w-4 h-4" />
                <span>العودة إلى المباراة (Back to Match)</span>
              </button>
              <button
                onClick={() => setIsBannerDismissed(true)}
                className="p-1.5 rounded-xl hover:bg-white/10 text-slate-400 hover:text-white transition-all"
                title="إخفاء التنبيه مؤقتاً"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* Scrollable Main Screen Content */}
        <main className="flex-1 overflow-y-auto p-6">
          <div className="max-w-[1400px] mx-auto space-y-6">

        {/* Tab 1: Duels (Clashforces Flow) */}
        {activeTab === 'duels' && (
          <DuelsPage
            user={user}
            onRequireLogin={() => setIsAuthOpen(true)}
            onRequireVerification={() => switchTab('settings')}
          />
        )}

        {/* Tab 1b: Team Duels (Team vs Team CP Battles) */}
        {activeTab === 'team-duels' && (
          <TeamDuelsPage
            user={user}
            onRequireLogin={() => setIsAuthOpen(true)}
            onRequireVerification={() => switchTab('settings')}
          />
        )}

        {/* Tab 2: Home & Stats (/home) */}
        {activeTab === 'dashboard' && (
          <HomeStatsPage
            user={user}
            onOpenAuth={() => setIsAuthOpen(true)}
            onGoToDuels={() => switchTab('duels')}
            onGoToTournaments={() => switchTab('tournaments')}
            onGoToRanked={() => switchTab('ranked')}
          />
        )}

        {/* Tab 3: Tournaments (Challonge Brackets & Leagues) */}
        {activeTab === 'tournaments' && (
          <TournamentsPage
            user={user}
            onRequireLogin={() => setIsAuthOpen(true)}
            onRequireVerification={() => switchTab('settings')}
          />
        )}

        {/* Tab 4: Codeforces Handle Verification */}
        {activeTab === 'settings' && (
          <SettingsPage
            user={user}
            onUserUpdated={refreshUserData}
          />
        )}

        {/* Tab 5: Ranked Duel */}
        {activeTab === 'ranked' && (
          <RankedDuelPage
            user={user}
            onRequireLogin={() => setIsAuthOpen(true)}
            onRequireVerification={() => switchTab('settings')}
          />
        )}

        {/* Tab 6: User Profile */}
        {activeTab === 'profile' && (
          <ProfilePage
            user={user}
            onUserUpdated={(updated) => {
              setUser(updated);
              localStorage.setItem('user', JSON.stringify(updated));
            }}
            onGoToSettings={() => switchTab('settings')}
          />
        )}
          </div>
        </main>
      </div>
    </div>
  );
}
