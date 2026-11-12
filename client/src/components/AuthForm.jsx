import React, { useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import gsap from 'gsap';
import { useGSAP } from '@gsap/react';
import { ArrowLeft, AlertCircle, Swords, Trophy, BarChart3, Crown } from 'lucide-react';
import api from '../services/api';
import './auth.css';

gsap.registerPlugin(useGSAP);

function UserBox({ label, ...inputProps }) {
  return (
    <div className="user-box auth-field">
      <input {...inputProps} placeholder=" " />
      <label>{label}</label>
    </div>
  );
}

function Loader() {
  return (
    <div className="ld-wrap" aria-label="Loading">
      <div className="ld-circle"></div>
      <div className="ld-circle"></div>
      <div className="ld-circle"></div>
      <div className="ld-shadow"></div>
      <div className="ld-shadow"></div>
      <div className="ld-shadow"></div>
    </div>
  );
}

const FEATURES = [
  { icon: Swords, title: '1v1 Duels', text: 'Race friends on real Codeforces problems.' },
  { icon: Trophy, title: 'Tournaments', text: 'Knock-out brackets and weekly events.' },
  { icon: BarChart3, title: 'Practice Mode', text: 'Curated problems and progress tracking.' },
  { icon: Crown, title: 'Leaderboards', text: 'Climb the seasonal ladders.' }
];

/**
 * Shared page for Login and Signup.
 * mode: 'login' | 'signup'
 */
export default function AuthForm({ mode }) {
  const isLogin = mode === 'login';
  const root = useRef(null);
  const navigate = useNavigate();
  const [form, setForm] = useState({ display_name: '', username: '', email: '', password: '', identifier: '' });
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);

  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  useGSAP(() => {
    const tl = gsap.timeline({ defaults: { ease: 'power2.out' } });
    tl.from('.login-box', { opacity: 0, y: 24, duration: 0.8 })
      .from('.auth-stagger', { opacity: 0, y: 12, duration: 0.5, stagger: 0.07 }, '-=0.45')
      .from('.auth-field', { opacity: 0, y: 14, duration: 0.5, stagger: 0.08, clearProps: 'opacity,y,transform' }, '-=0.4')
      .from('.auth-side-item', { opacity: 0, y: 16, duration: 0.6, stagger: 0.08 }, 0.15);
  }, { scope: root, dependencies: [mode] });

  const { contextSafe } = useGSAP({ scope: root });
  const shake = contextSafe(() => {
    gsap.fromTo('.login-box', { x: -6 }, { x: 0, duration: 0.4, ease: 'power2.out', clearProps: 'x' });
  });

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = isLogin
        ? await api.post('/auth/login', { identifier: form.identifier, password: form.password })
        : await api.post('/auth/register', {
            username: form.username,
            email: form.email,
            password: form.password,
            display_name: form.display_name,
            country: 'EG'
          });
      localStorage.setItem('token', res.data.token);
      localStorage.setItem('user', JSON.stringify(res.data.user));
      navigate('/home');
    } catch (err) {
      setError(err.response?.data?.message || 'Unable to reach the server. Please try again.');
      shake();
      setLoading(false);
    }
  };

  return (
    <div ref={root} dir="ltr" className="auth-page auth-page--img min-h-screen font-sans">
      <div className="auth-aura-blue"></div>
      <div className="auth-aura-red"></div>
      <div className="relative z-10 min-h-screen max-w-6xl mx-auto px-5 py-10 grid lg:grid-cols-2 gap-10 lg:gap-16 items-center">

        {/* Brand panel */}
        <aside className="hidden lg:block">
          <div className="auth-side-item flex items-center gap-3.5 mb-8">
            <div className="w-12 h-12 rounded-xl bg-slate-900/90 border border-cyan-500/40 shadow-[0_0_15px_rgba(6,182,212,0.35)] flex items-center justify-center p-1.5">
              <img src="/3 logo.png" alt="3adela Icon" className="w-full h-full object-contain" />
            </div>
            <img src="/3adela logo.png" alt="3adela" className="h-7 w-auto object-contain" />
          </div>

          <h2 className="auth-side-item text-4xl xl:text-5xl font-extrabold tracking-tight text-white leading-tight">
            Code. Compete.<br />
            <span className="text-transparent bg-clip-text bg-gradient-to-r from-cyan-400 to-blue-500">Grow.</span>
          </h2>
          <p className="auth-side-item text-slate-400 mt-4 max-w-md">
            The competitive programming arena where every solved problem moves you up the ladder.
          </p>

          <div className="grid grid-cols-2 gap-3 mt-10 max-w-md">
            {FEATURES.map(({ icon: Icon, title, text }) => (
              <div key={title} className="auth-side-item auth-feature rounded-2xl p-4">
                <Icon className="w-5 h-5 text-cyan-400 mb-2.5" />
                <div className="text-sm font-semibold text-white">{title}</div>
                <div className="text-xs text-slate-400 mt-1">{text}</div>
              </div>
            ))}
          </div>
        </aside>

        {/* Login / Signup Box */}
        <div className="flex justify-center lg:justify-end">
          <div className="login-box">
            <div className="flex items-center justify-between mb-5">
              <Link to="/" className="auth-stagger inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-cyan-300 transition-colors">
                <ArrowLeft className="w-3.5 h-3.5" /> Back to home
              </Link>
              <div className="auth-stagger flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-slate-900/90 border border-cyan-500/40 shadow-[0_0_12px_rgba(6,182,212,0.3)] flex items-center justify-center p-1">
                  <img src="/3 logo.png" alt="3adela Icon" className="w-full h-full object-contain" />
                </div>
                <img src="/3adela logo.png" alt="3adela" className="h-4 w-auto object-contain" />
              </div>
            </div>

            <p className="login-box__title auth-stagger">
              {isLogin ? 'Login' : 'Sign Up'}
            </p>
            <p className="login-box__subtitle auth-stagger">
              {isLogin ? 'Log in to continue competing.' : 'Join the arena and start climbing the ranks.'}
            </p>

            {error && (
              <div className="mb-6 p-3 rounded-xl bg-red-500/10 border border-red-400/25 text-xs text-red-300 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <form onSubmit={handleSubmit}>
              {isLogin ? (
                <>
                  <UserBox
                    label="Username or Email"
                    type="text"
                    required
                    value={form.identifier}
                    onChange={set('identifier')}
                    autoComplete="username"
                  />
                  <UserBox
                    label="Password"
                    type="password"
                    required
                    value={form.password}
                    onChange={set('password')}
                    autoComplete="current-password"
                  />
                </>
              ) : (
                <>
                  <UserBox
                    label="Display Name"
                    type="text"
                    required
                    value={form.display_name}
                    onChange={set('display_name')}
                  />
                  <UserBox
                    label="Username"
                    type="text"
                    required
                    value={form.username}
                    onChange={set('username')}
                    autoComplete="username"
                  />
                  <UserBox
                    label="Email"
                    type="email"
                    required
                    value={form.email}
                    onChange={set('email')}
                    autoComplete="email"
                  />
                  <UserBox
                    label="Password"
                    type="password"
                    required
                    value={form.password}
                    onChange={set('password')}
                    autoComplete="new-password"
                  />
                </>
              )}

              <button type="submit" disabled={loading} className="login-box__submit auth-field">
                <span></span>
                <span></span>
                <span></span>
                <span></span>
                {loading ? <Loader /> : (isLogin ? 'Submit' : 'Create Account')}
              </button>
            </form>

            <p className="login-box__footer auth-stagger">
              {isLogin ? "Don't have an account? " : 'Already have an account? '}
              <Link to={isLogin ? '/signup' : '/login'} className="a2">
                {isLogin ? 'Sign up!' : 'Log in!'}
              </Link>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
