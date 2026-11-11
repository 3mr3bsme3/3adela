import React, { createContext, useContext, useState, useEffect } from 'react';

const ThemeLangContext = createContext();

const translations = {
  ar: {
    // Navigation
    nav_dashboard: 'الرئيسية والإحصائيات',
    nav_duels: 'ساحة المبارزات (1v1 Duels)',
    nav_team_duels: 'مبارزات الفرق (Team Duels)',
    nav_ranked: 'المبارزة المصنفة (Ranked)',
    nav_tournaments: 'البطولات (Tournaments)',
    nav_profile: 'الملف الشخصي (Profile)',
    nav_settings: 'توثيق Codeforces',
    
    // Header
    welcome: 'مرحباً بك في المنصة،',
    guest: 'ضيف المنصة',
    quick_duel: 'مبارزة سريعة',
    login_register: 'تسجيل الدخول / حساب جديد',
    logout: 'تسجيل الخروج',
    light_mode: 'الوضع النهاري',
    dark_mode: 'الوضع الليلي',
    lang_name: 'English',
    
    // Status
    verified: 'موثق',
    unverified: 'غير موثق',
    elo_rating: 'تصنيف Elo',
    ranked_pts: 'نقاط الرانكد',
    
    // Common
    copy: 'نسخ',
    copied: 'تم النسخ!',
    spectate: 'مشاهدة',
    spectator_link: 'رابط المشاهدة',
    save_changes: 'حفظ التعديلات',
    saving: 'جارٍ الحفظ...',
    cancel: 'إلغاء',
    ready: 'جاهز',
    searching: 'جارٍ البحث...',
    view: 'عرض',
    back: 'رجوع'
  },
  en: {
    // Navigation
    nav_dashboard: 'Dashboard & Stats',
    nav_duels: '1v1 Arena Duels',
    nav_team_duels: 'Team Duels',
    nav_ranked: 'Ranked Duels',
    nav_tournaments: 'Tournaments',
    nav_profile: 'My Profile',
    nav_settings: 'Codeforces Verify',
    
    // Header
    welcome: 'Welcome to the Arena,',
    guest: 'Guest Player',
    quick_duel: 'Quick Duel',
    login_register: 'Sign In / Register',
    logout: 'Sign Out',
    light_mode: 'Light Mode',
    dark_mode: 'Dark Mode',
    lang_name: 'عربي',
    
    // Status
    verified: 'Verified',
    unverified: 'Unverified',
    elo_rating: 'Elo Rating',
    ranked_pts: 'Ranked Pts',
    
    // Common
    copy: 'Copy',
    copied: 'Copied!',
    spectate: 'Spectate',
    spectator_link: 'Spectate Link',
    save_changes: 'Save Changes',
    saving: 'Saving...',
    cancel: 'Cancel',
    ready: 'Ready',
    searching: 'Searching...',
    view: 'View',
    back: 'Back'
  }
};

export function ThemeLangProvider({ children }) {
  const [theme, setTheme] = useState(() => {
    return localStorage.getItem('3adela_theme') || 'dark';
  });

  const [lang, setLang] = useState(() => {
    return localStorage.getItem('3adela_lang') || 'ar';
  });

  useEffect(() => {
    localStorage.setItem('3adela_theme', theme);
    const root = document.documentElement;
    if (theme === 'light') {
      root.classList.add('light');
      root.classList.remove('dark');
    } else {
      root.classList.add('dark');
      root.classList.remove('light');
    }
  }, [theme]);

  useEffect(() => {
    localStorage.setItem('3adela_lang', lang);
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
    document.documentElement.lang = lang;
  }, [lang]);

  const toggleTheme = () => {
    setTheme(prev => (prev === 'dark' ? 'light' : 'dark'));
  };

  const toggleLang = () => {
    setLang(prev => (prev === 'ar' ? 'en' : 'ar'));
  };

  const t = (key) => {
    return translations[lang]?.[key] || translations['ar']?.[key] || key;
  };

  return (
    <ThemeLangContext.Provider value={{ theme, lang, toggleTheme, toggleLang, t, isAr: lang === 'ar', isLight: theme === 'light' }}>
      {children}
    </ThemeLangContext.Provider>
  );
}

export function useThemeLang() {
  const ctx = useContext(ThemeLangContext);
  if (!ctx) {
    // Fallback if rendered outside provider
    return {
      theme: 'dark',
      lang: 'ar',
      toggleTheme: () => {},
      toggleLang: () => {},
      t: (k) => k,
      isAr: true,
      isLight: false
    };
  }
  return ctx;
}

