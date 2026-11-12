import React, { useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { useGSAP } from '@gsap/react';
import {
  Swords, ChevronRight, LogIn, UserPlus, ChevronsDown,
  Users, Flame, Trophy, Cpu, BarChart3, Crown
} from 'lucide-react';
import initHeroEffects from '../landing/useHeroEffects';
import '../landing/landing.css';

gsap.registerPlugin(ScrollTrigger, useGSAP);

/*
  Landing page — markup & classes are taken literally from isnpiration/v3.html.
  The only functional additions: Log in / Sign up navigate to /login and /signup,
  and subtle GSAP reveal animations.
*/
export default function Landing() {
  const root = useRef(null);

  useEffect(() => {
    document.documentElement.classList.add('landing-active');
    return () => document.documentElement.classList.remove('landing-active');
  }, []);

  useGSAP(() => {
    const cleanupFx = initHeroEffects();
    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const observers = [];
    const fallbackTimers = [];

    const revealSectionOnce = (triggerSelector, itemSelector, vars) => {
      const container = root.current?.querySelector(triggerSelector);
      const items = gsap.utils.toArray(itemSelector, root.current);
      if (!items.length) return;

      if (prefersReducedMotion || typeof IntersectionObserver === 'undefined' || !container) {
        gsap.set(items, { opacity: 1, y: 0, clearProps: 'opacity,visibility,transform' });
        return;
      }

      let hasRevealed = false;
      const runReveal = () => {
        if (hasRevealed) return;
        hasRevealed = true;
        gsap.fromTo(
          items,
          { opacity: 0, y: vars.y ?? 20 },
          {
            opacity: 1,
            y: 0,
            duration: vars.duration ?? 0.8,
            stagger: vars.stagger ?? 0.1,
            ease: 'power2.out',
            overwrite: 'auto',
            onComplete: () => gsap.set(items, { clearProps: 'opacity,visibility,transform' }),
          }
        );
      };

      const rect = container.getBoundingClientRect();
      if (rect.top < window.innerHeight * 0.95) {
        runReveal();
        return;
      }

      gsap.set(items, { opacity: 0, y: vars.y ?? 20 });

      const observer = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            if (entry.isIntersecting) {
              runReveal();
              observer.disconnect();
            }
          });
        },
        { threshold: 0.08, rootMargin: '0px 0px -40px 0px' }
      );

      observer.observe(container);
      observers.push(observer);

      // Safe fallback so content is never stuck at opacity 0 if observer fails
      const timer = window.setTimeout(() => {
        if (!hasRevealed) {
          runReveal();
          observer.disconnect();
        }
      }, 2500);
      fallbackTimers.push(timer);
    };

    // Gentle entrance animations
    if (!prefersReducedMotion) {
      gsap.fromTo(
        '#heroContent > *',
        { opacity: 0, y: 18 },
        {
          opacity: 1,
          y: 0,
          duration: 0.9,
          stagger: 0.12,
          delay: 0.2,
          ease: 'power2.out',
          clearProps: 'opacity,visibility,transform',
        }
      );
    }

    revealSectionOnce('#stats', '.stat-item', { y: 20, duration: 0.8, stagger: 0.1 });
    revealSectionOnce('#features', '.feature-card', { y: 24, duration: 0.8, stagger: 0.12 });

    // Subtle hover micro-interactions
    const hoverEls = gsap.utils.toArray('.hero-cta, .feature-card');
    const cleanups = hoverEls.map((el) => {
      const over = () => {
        if (!prefersReducedMotion) gsap.to(el, { y: -3, duration: 0.3, ease: 'power2.out' });
      };
      const out = () => {
        if (!prefersReducedMotion) gsap.to(el, { y: 0, duration: 0.3, ease: 'power2.out' });
      };
      el.addEventListener('mouseenter', over);
      el.addEventListener('mouseleave', out);
      return () => { el.removeEventListener('mouseenter', over); el.removeEventListener('mouseleave', out); };
    });

    return () => {
      observers.forEach((obs) => obs.disconnect());
      fallbackTimers.forEach((t) => window.clearTimeout(t));
      cleanups.forEach((c) => c());
      cleanupFx();
    };
  }, { scope: root });

  return (
    <div ref={root} dir="ltr" className="landing-root selection:bg-cyan-500 selection:text-white antialiased min-h-screen flex flex-col font-sans">

      {/* HERO SECTION */}
      <main className="flex-grow">
        <section id="hero" className="relative w-full min-h-[100svh] md:min-h-[920px] lg:min-h-screen flex items-center justify-center pt-24 pb-12 md:pb-16 overflow-hidden">
          <div
            id="heroBgImage"
            className="absolute inset-0 w-full h-full bg-no-repeat bg-cover bg-top md:bg-center bg-[url('/BG_mobile.png')] md:bg-[url('/BG.png')] will-change-transform"
          ></div>

          <div className="absolute inset-0 pointer-events-none bg-gradient-to-t from-[#06080d] via-transparent to-black/40"></div>
          <div className="absolute inset-0 pointer-events-none scanlines opacity-20"></div>

          <div id="blueAuraGlow" className="aura-rim-blue absolute bottom-[6%] left-[-2%] w-[34vw] h-[72%] pointer-events-none z-10"></div>
          <div id="redAuraGlow" className="aura-rim-red absolute bottom-[6%] right-[-2%] w-[34vw] h-[72%] pointer-events-none z-10"></div>

          <canvas id="fx-canvas"></canvas>

          <div id="heroContent" className="relative z-20 w-full max-w-lg mx-auto px-4 text-center flex flex-col items-center justify-center mt-[44vh] sm:mt-[46vh] md:mt-[44vh] lg:mt-[42vh] mb-16 md:mb-24">
            <p className="text-xs sm:text-sm md:text-base font-medium text-slate-200 tracking-wide max-w-sm sm:max-w-md mb-6 drop-shadow-[0_2px_8px_rgba(0,0,0,0.85)] [text-wrap:balance] text-balance">
              1v1 coding duels. Solve faster, win , climb to Legendary.
            </p>

            <div className="flex flex-col sm:flex-row items-center justify-center gap-3 sm:gap-4 w-full">
              <Link
                to="/signup"
                className="hero-cta group inline-flex items-center justify-center gap-2 w-full sm:w-auto px-6 py-3.5 rounded-xl font-black text-xs sm:text-sm tracking-wider uppercase text-slate-950 bg-gradient-to-r from-cyan-400 via-sky-300 to-blue-400 hover:from-cyan-300 shadow-[0_0_28px_rgba(0,229,255,0.35)] transition-all"
              >
                <span>Join the arena</span>
                <ChevronRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5" />
              </Link>

              <Link
                to="/login"
                className="hero-cta inline-flex items-center justify-center gap-2 w-full sm:w-auto px-6 py-3.5 rounded-xl font-bold text-xs sm:text-sm tracking-wider uppercase text-slate-200 border border-white/20 bg-slate-950/60 backdrop-blur-md hover:border-cyan-400/80 hover:text-cyan-300 hover:shadow-[0_0_22px_rgba(6,182,212,0.35)] transition-all"
              >
                <LogIn className="w-4 h-4 text-cyan-400" />
                <span>Log in</span>
              </Link>
            </div>

            <div id="liveBadge" className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-slate-950/85 border border-slate-800 shadow-[0_0_25px_rgba(0,229,255,0.2)] mt-6 backdrop-blur-md">
              <span className="flex h-2 w-2 relative">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
              </span>
              <span className="text-xs font-mono tracking-wider text-slate-300">
                <span className="text-cyan-400 font-semibold">1,428</span> Coders Competing Live in Arenas
              </span>
            </div>

            <a href="#stats" className="mt-6 text-slate-400 hover:text-cyan-400 flex flex-col items-center gap-1 transition-colors opacity-70 hover:opacity-100">
              <span className="text-[10px] uppercase font-mono tracking-widest text-slate-400">Scroll to Explore</span>
              <ChevronsDown className="w-4 h-4 animate-bounce" />
            </a>
          </div>
        </section>

        {/* STATS */}
        <section id="stats" className="relative z-30 -mt-6 max-w-6xl mx-auto px-4">
          <div className="glass-panel rounded-2xl p-6 lg:p-8 border border-slate-800/90 shadow-[0_12px_40px_rgba(0,0,0,0.8)] backdrop-blur-2xl">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 lg:gap-8 divide-y md:divide-y-0 md:divide-x divide-slate-800/80">
              <div className="stat-item flex flex-col items-center text-center px-4 pt-3 md:pt-0">
                <div className="w-12 h-12 rounded-xl bg-cyan-500/10 border border-cyan-500/30 flex items-center justify-center mb-3">
                  <Users className="w-6 h-6 text-cyan-400" />
                </div>
                <div className="text-3xl lg:text-4xl font-black text-white font-mono">100+</div>
                <div className="text-xs font-semibold uppercase tracking-wider text-slate-400 mt-1">Students</div>
              </div>
              <div className="stat-item flex flex-col items-center text-center px-4 pt-3 md:pt-0">
                <div className="w-12 h-12 rounded-xl bg-red-500/10 border border-red-500/30 flex items-center justify-center mb-3">
                  <Flame className="w-6 h-6 text-red-400" />
                </div>
                <div className="text-3xl lg:text-4xl font-black text-white font-mono">1v1</div>
                <div className="text-xs font-semibold uppercase tracking-wider text-slate-400 mt-1">Duels</div>
              </div>
              <div className="stat-item flex flex-col items-center text-center px-4 pt-3 md:pt-0">
                <div className="w-12 h-12 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center mb-3">
                  <Trophy className="w-6 h-6 text-amber-400" />
                </div>
                <div className="text-3xl lg:text-4xl font-black text-white font-mono">Weekly</div>
                <div className="text-xs font-semibold uppercase tracking-wider text-slate-400 mt-1">Tournaments</div>
              </div>
            </div>
          </div>
        </section>

        {/* FEATURES */}
        <section id="features" className="relative z-30 max-w-7xl mx-auto px-4 py-20 lg:py-24">
          <div className="text-center max-w-2xl mx-auto mb-14">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-cyan-500/10 border border-cyan-500/30 text-cyan-400 text-xs font-mono uppercase tracking-widest mb-3">
              <Cpu className="w-3.5 h-3.5" />
              <span>Battleground Mechanics</span>
            </div>
            <h2 className="text-3xl lg:text-4xl font-extrabold text-white tracking-tight">
              Engineered for <span className="text-transparent bg-clip-text bg-gradient-to-r from-cyan-400 to-blue-500">Elite Competitors</span>
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
            <div className="feature-card group rounded-2xl glass-panel p-6 border border-slate-800/80 hover:border-cyan-500/65 transition-all duration-300 flex flex-col justify-between">
              <div>
                <div className="w-14 h-14 rounded-xl bg-slate-900 border border-slate-800 flex items-center justify-center text-cyan-400 mb-5">
                  <Swords className="w-7 h-7" />
                </div>
                <h3 className="text-xl font-bold text-white">1v1 Duels</h3>
                <p className="text-sm text-slate-400 mt-2.5">Challenge friends with real Codeforces problems in lightning-paced algorithmic showdowns.</p>
              </div>
            </div>
            <div className="feature-card group rounded-2xl glass-panel p-6 border border-slate-800/80 hover:border-amber-500/65 transition-all duration-300 flex flex-col justify-between">
              <div>
                <div className="w-14 h-14 rounded-xl bg-slate-900 border border-slate-800 flex items-center justify-center text-amber-400 mb-5">
                  <Trophy className="w-7 h-7" />
                </div>
                <h3 className="text-xl font-bold text-white">Tournaments</h3>
                <p className="text-sm text-slate-400 mt-2.5">Compete in high-stakes community events, knock-out brackets, and win big prizes.</p>
              </div>
            </div>
            <div className="feature-card group rounded-2xl glass-panel p-6 border border-slate-800/80 hover:border-emerald-500/65 transition-all duration-300 flex flex-col justify-between">
              <div>
                <div className="w-14 h-14 rounded-xl bg-slate-900 border border-slate-800 flex items-center justify-center text-emerald-400 mb-5">
                  <BarChart3 className="w-7 h-7" />
                </div>
                <h3 className="text-xl font-bold text-white">Practice Mode</h3>
                <p className="text-sm text-slate-400 mt-2.5">Solve curated problems across DP, graphs, math, and track your progress with AI.</p>
              </div>
            </div>
            <div className="feature-card group rounded-2xl glass-panel p-6 border border-slate-800/80 hover:border-purple-500/65 transition-all duration-300 flex flex-col justify-between">
              <div>
                <div className="w-14 h-14 rounded-xl bg-slate-900 border border-slate-800 flex items-center justify-center text-purple-400 mb-5">
                  <Crown className="w-7 h-7" />
                </div>
                <h3 className="text-xl font-bold text-white">Leaderboards</h3>
                <p className="text-sm text-slate-400 mt-2.5">Climb the seasonal ladders, earn arena tier titles, and become legendary.</p>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* FOOTER */}
      <footer id="about" className="relative z-30 border-t border-slate-800/80 bg-slate-950/90 py-10 px-4">
        <div className="max-w-7xl mx-auto flex flex-col md:flex-row items-center justify-between gap-6 text-center md:text-left">
          <div className="flex items-center gap-2">
            <span className="text-lg font-black tracking-wider text-cyan-400">3adela</span>
            <span className="text-slate-600">|</span>
            <span className="text-xs text-slate-400 font-mono">CODE • COMPETE • GROW</span>
          </div>
          <div className="text-xs font-mono text-slate-400">
            © 2026 3adela Arena. All rights reserved.
          </div>
        </div>
      </footer>
    </div>
  );
}

