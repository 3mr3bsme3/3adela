import React, { useState, useEffect } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import Sidebar from './components/Sidebar';
import Header from './components/Header';
import AuthModal from './components/AuthModal';
import HomeStatsPage from './pages/HomeStatsPage';
import TournamentsPage from './pages/TournamentsPage';
import DuelsPage from './pages/DuelsPage';
import SettingsPage from './pages/SettingsPage';
import api from './services/api';

function resolveTabFromPath(pathname) {
  if (pathname.startsWith('/home') || pathname === '/app/home') return 'dashboard';
  if (pathname.includes('/tournaments')) return 'tournaments';
  if (pathname.includes('/settings')) return 'settings';
  if (pathname.includes('/duels')) return 'duels';
  return 'dashboard';
}

export default function App() {
  const location = useLocation();
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState(() => resolveTabFromPath(location.pathname));
  const [user, setUser] = useState(null);
  const [isAuthOpen, setIsAuthOpen] = useState(false);

  // Sync activeTab whenever URL pathname changes
  useEffect(() => {
    setActiveTab(resolveTabFromPath(location.pathname));
  }, [location.pathname]);

  const switchTab = (tabId) => {
    setActiveTab(tabId);
    if (tabId === 'dashboard') navigate('/home');
    else if (tabId === 'duels') navigate('/app/duels');
    else if (tabId === 'tournaments') navigate('/app/tournaments');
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
        isOpen={isAuthOpen}
        onClose={() => setIsAuthOpen(false)}
        onAuthSuccess={handleAuthSuccess}
      />

      {/* Clean Cyber Sidebar */}
      <Sidebar activeTab={activeTab} setActiveTab={setActiveTab} user={user} />

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0 h-screen overflow-hidden">
        
        {/* Top Header Pinned to Top */}
        <header className="w-full shrink-0 border-b border-white/10 bg-[#080b12]/90 backdrop-blur-xl px-4 md:px-8 py-3.5 flex flex-col sm:flex-row items-center justify-between gap-4 z-30">
          <Header
            user={user}
            onQuickDuel={() => switchTab('duels')}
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

        {/* Tab 2: Home & Stats (/home) */}
        {activeTab === 'dashboard' && (
          <HomeStatsPage
            onGoToDuels={() => switchTab('duels')}
            onGoToTournaments={() => switchTab('tournaments')}
          />
        )}

        {/* Tab 3: Tournaments (Challonge Brackets) */}
        {activeTab === 'tournaments' && <TournamentsPage />}

        {/* Tab 4: Codeforces Handle Verification */}
        {activeTab === 'settings' && (
          <SettingsPage
            user={user}
            onUserUpdated={refreshUserData}
          />
        )}
          </div>
        </main>
      </div>
    </div>
  );
}
