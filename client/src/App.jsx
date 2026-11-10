import React, { useState, useEffect } from 'react';
import Sidebar from './components/Sidebar';
import Header from './components/Header';
import AuthModal from './components/AuthModal';
import Dashboard from './pages/Dashboard';
import TournamentsPage from './pages/TournamentsPage';
import DuelsPage from './pages/DuelsPage';
import SettingsPage from './pages/SettingsPage';
import api from './services/api';

export default function App() {
  const [activeTab, setActiveTab] = useState('duels'); // Default to Clashforces Duels
  const [user, setUser] = useState(null);
  const [isAuthOpen, setIsAuthOpen] = useState(false);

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
    const onAuthLogout = () => setUser(null);
    window.addEventListener('auth:logout', onAuthLogout);
    return () => window.removeEventListener('auth:logout', onAuthLogout);
  }, []);

  const handleLogout = () => {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    setUser(null);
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
    <div className="flex min-h-screen bg-[#080811] text-slate-100 font-sans">
      {/* Auth Modal */}
      <AuthModal
        isOpen={isAuthOpen}
        onClose={() => setIsAuthOpen(false)}
        onAuthSuccess={handleAuthSuccess}
      />

      {/* Clean Cyber Sidebar */}
      <Sidebar activeTab={activeTab} setActiveTab={setActiveTab} user={user} />

      {/* Main Screen Content */}
      <main className="flex-1 overflow-y-auto p-4 md:p-6 lg:p-8">
        
        {/* Top Header */}
        <div className="flex items-center justify-between gap-4 mb-6">
          <Header
            user={user}
            onQuickDuel={() => setActiveTab('duels')}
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
                className="px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-bold shadow-lg shadow-purple-600/30 transition-all"
              >
                تسجيل الدخول / حساب جديد
              </button>
            )}
          </div>
        </div>

        {/* Tab 1: Duels (Clashforces Flow) */}
        {activeTab === 'duels' && (
          <DuelsPage
            user={user}
            onRequireLogin={() => setIsAuthOpen(true)}
            onRequireVerification={() => setActiveTab('settings')}
          />
        )}

        {/* Tab 2: Dashboard */}
        {activeTab === 'dashboard' && (
          <Dashboard
            user={user}
            onStartDuel={() => setActiveTab('duels')}
            onViewTournament={() => setActiveTab('tournaments')}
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
      </main>
    </div>
  );
}
