import React, { useState, useEffect, useMemo } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ArrowLeft, Compass, Calendar, ShieldCheck, Sun, Moon } from 'lucide-react';
import {
  DEFAULT_AUTH_PAGE_THEME,
  useAuthPageBackground,
  useHeroSlides,
  useHeroVideos,
} from '../hooks/useSupabaseData';
import { useTheme } from '../contexts/ThemeContext';
import { Logo } from './Logo';
import fallbackHomepageBg from '../assets/images/about_bg_kenya_1795793071014.jpg';

interface AuthSpotlightShellProps {
  leftTitle: string;
  leftDescription: string;
  formTitle: string;
  children: React.ReactNode;
}

export const AuthSpotlightShell: React.FC<AuthSpotlightShellProps> = ({
  leftTitle,
  leftDescription,
  formTitle,
  children,
}) => {
  const { data: authTheme } = useAuthPageBackground();
  const { data: dbSlides } = useHeroSlides();
  const { data: dbVideos } = useHeroVideos();
  const { isDark, toggleTheme } = useTheme();
  const location = useLocation();

  const theme = authTheme ?? DEFAULT_AUTH_PAGE_THEME;
  const [authImgFailed, setAuthImgFailed] = useState(false);

  useEffect(() => {
    setAuthImgFailed(false);
  }, [theme.image_url]);

  const activeHeroVideo = useMemo(() => {
    const active = (dbVideos || [])
      .filter((v: any) => v.is_active)
      .sort((a: any, b: any) => a.display_order - b.display_order);
    return active.length > 0 ? active[0] : null;
  }, [dbVideos]);

  const activeHeroSlide = useMemo(() => {
    const slides = (dbSlides || []).filter((s: any) => s.is_active !== false);
    return slides.length > 0 ? slides[0] : null;
  }, [dbSlides]);

  const hasCustomImage = Boolean(theme.image_url && !authImgFailed);
  const heroFallbackUrl = activeHeroSlide?.image_url || fallbackHomepageBg;
  const dimAlpha = Math.max(0.25, Math.min(0.8, theme.backdrop_dim / 100));
  const glassOpacityPct = Math.max(18, Math.min(92, theme.glass_opacity));
  const blurPx = Math.max(8, Math.min(36, theme.glass_blur));

  const isLoginRoute = location.pathname === '/login';
  const isRegisterRoute = location.pathname === '/register';

  const cardSurfaceStyle: React.CSSProperties = isDark
    ? {
        backgroundColor: `rgba(8, 18, 27, ${Math.max(0.62, glassOpacityPct / 100).toFixed(2)})`,
        backdropFilter: `blur(${blurPx}px)`,
        WebkitBackdropFilter: `blur(${blurPx}px)`,
      }
    : {
        backgroundColor: `rgba(255, 255, 255, ${Math.max(0.82, glassOpacityPct / 100).toFixed(2)})`,
        backdropFilter: `blur(${blurPx}px)`,
        WebkitBackdropFilter: `blur(${blurPx}px)`,
      };

  return (
    <div className="min-h-[100dvh] relative overflow-x-hidden flex flex-col font-['Inter',sans-serif] bg-[#F5F2EC] dark:bg-[#08121B] text-slate-900 dark:text-[#F4E8D2] selection:bg-[#E67A3A] selection:text-white transition-colors duration-300">
      {/* Shared Certified Adventures Continuous Backdrop */}
      <div
        aria-hidden="true"
        className="fixed -top-8 -bottom-24 inset-x-0 z-0 pointer-events-none select-none overflow-hidden bg-[#08121B]"
      >
        {hasCustomImage ? (
          <img
            src={theme.image_url}
            alt=""
            onError={() => setAuthImgFailed(true)}
            style={{
              filter: `contrast(${theme.image_contrast}%) brightness(${theme.image_brightness}%)`,
            }}
            className="w-full h-full object-cover object-center scale-[1.03] transform-gpu will-change-transform"
            referrerPolicy="no-referrer"
          />
        ) : activeHeroVideo?.video_url ? (
          <video
            src={activeHeroVideo.video_url}
            poster={activeHeroVideo.poster_url || heroFallbackUrl}
            autoPlay
            muted
            loop
            playsInline
            className="w-full h-full object-cover object-center scale-[1.03] transform-gpu will-change-transform"
          />
        ) : (
          <img
            src={heroFallbackUrl}
            alt=""
            className="w-full h-full object-cover object-center scale-[1.03] transform-gpu will-change-transform"
            referrerPolicy="no-referrer"
          />
        )}

        {/* Website Atmosphere & Contrast Overlay */}
        <div
          style={{
            backgroundColor: isDark
              ? `rgba(8, 18, 27, ${Math.max(0.56, dimAlpha).toFixed(2)})`
              : `rgba(245, 242, 236, 0.72)`,
          }}
          className="absolute inset-0 transition-colors duration-300"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-[#08121B]/25 via-transparent to-[#08121B]/55 dark:from-[#08121B]/45 dark:via-[#08121B]/25 dark:to-[#08121B]/75" />
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_85%_55%_at_25%_25%,rgba(230,122,58,0.16)_0%,transparent_72%)]" />
      </div>

      {/* Cohesive Brand Header Matching Website Navbar */}
      <header className="relative z-20 w-full bg-white/85 dark:bg-[#08121B]/75 backdrop-blur-md transition-colors duration-300 font-['Poppins']">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-[68px] sm:h-[76px] flex items-center justify-between gap-4">
          <Link to="/" aria-label="Certified Adventures Home" className="min-w-0 shrink">
            <Logo variant="full" darkText={!isDark} showTagline={true} compactHeader={true} />
          </Link>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
              title={isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
              className="w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-slate-100 hover:bg-orange-50 dark:bg-white/[0.06] dark:hover:bg-[#E67A3A]/15 text-slate-700 dark:text-[#F4E8D2] hover:text-[#F97316] dark:hover:text-[#FF9E64] flex items-center justify-center transition-all duration-200 border border-slate-200/80 dark:border-white/15 cursor-pointer"
            >
              {isDark ? (
                <Sun className="w-[17px] h-[17px] text-[#FF7A00]" />
              ) : (
                <Moon className="w-[17px] h-[17px] text-slate-700" />
              )}
            </button>

            <Link
              to="/"
              className="min-h-[40px] sm:min-h-[42px] px-3.5 sm:px-4 rounded-xl bg-slate-900/[0.05] hover:bg-orange-50 dark:bg-white/[0.06] dark:hover:bg-[#E67A3A]/15 border border-slate-200/80 dark:border-white/15 text-xs sm:text-sm font-semibold text-slate-800 dark:text-[#F4E8D2] hover:text-[#E67A3A] dark:hover:text-[#FF9E64] inline-flex items-center gap-2 transition-colors whitespace-nowrap"
            >
              <ArrowLeft className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span className="hidden xs:inline sm:inline">Back to Website</span>
              <span className="xs:hidden sm:hidden">Home</span>
            </Link>
          </div>
        </div>
      </header>

      {/* Main Content Container */}
      <main className="relative z-10 flex-1 flex items-center py-8 sm:py-12 lg:py-14 px-4 sm:px-6 lg:px-8">
        <div className="max-w-6xl mx-auto w-full grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
          {/* Left Brand Story & Member Benefits */}
          <div className="lg:col-span-6 text-left">
            <p className="text-xs sm:text-sm font-['Poppins'] font-bold uppercase tracking-[0.16em] text-[#D85A17] dark:text-[#FF9E64] mb-2.5">
              Certified Adventures &middot; Member Portal
            </p>
            <h1
              style={{ textWrap: 'balance' }}
              className="font-['Poppins'] font-black text-[clamp(2rem,4vw+0.5rem,3.5rem)] uppercase tracking-tight leading-[1.06] text-slate-900 dark:text-white mb-4"
            >
              {leftTitle}
            </h1>
            <p className="text-sm sm:text-base lg:text-lg text-slate-700 dark:text-[#F4E8D2]/85 leading-relaxed max-w-xl font-medium mb-7">
              {leftDescription}
            </p>

            {/* Unboxed Member Highlights matching Live Events styling */}
            <div className="hidden sm:grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-1 gap-4 max-w-lg">
              {[
                {
                  icon: Compass,
                  title: 'Curated Safaris & Trips',
                  detail: 'Manage your upcoming expeditions and custom routes.',
                },
                {
                  icon: Calendar,
                  title: 'Live Events Access',
                  detail: 'Book crossover trips, concerts, and community meetups.',
                },
                {
                  icon: ShieldCheck,
                  title: 'Verified Member Profile',
                  detail: 'Keep reservations, gear orders, and receipts in one place.',
                },
              ].map((item) => (
                <div key={item.title} className="flex items-center gap-3.5">
                  <div className="w-10 h-10 rounded-full bg-slate-900/[0.06] dark:bg-white/[0.08] border border-slate-900/10 dark:border-white/15 flex items-center justify-center shrink-0">
                    <item.icon className="w-[17px] h-[17px] text-[#FF6A00]" aria-hidden="true" />
                  </div>
                  <div className="min-w-0">
                    <div className="font-['Poppins'] font-bold text-sm text-slate-900 dark:text-white leading-tight">
                      {item.title}
                    </div>
                    <div className="text-xs text-slate-600 dark:text-[#F4E8D2]/70 mt-0.5">
                      {item.detail}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Right Frosted Glass Auth Card */}
          <div className="lg:col-span-6 w-full max-w-[480px] mx-auto lg:ml-auto lg:mr-0">
            <div
              style={cardSurfaceStyle}
              className="rounded-2xl sm:rounded-3xl border border-slate-900/12 dark:border-white/18 shadow-2xl dark:shadow-[0_24px_64px_rgba(0,0,0,0.55)] p-5 sm:p-8"
            >
              {/* Segmented Auth Mode Switcher */}
              {(isLoginRoute || isRegisterRoute) && (
                <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-slate-900/[0.06] dark:bg-white/[0.06] border border-slate-900/10 dark:border-white/10 mb-6 font-['Poppins']">
                  <Link
                    to="/login"
                    className={`min-h-[40px] rounded-lg text-xs sm:text-sm font-bold uppercase tracking-wider flex items-center justify-center transition-all whitespace-nowrap ${
                      isLoginRoute
                        ? 'bg-gradient-to-r from-[#E67A3A] to-[#FF6A00] text-white shadow-sm shadow-[#E67A3A]/30'
                        : 'text-slate-700 dark:text-[#F4E8D2]/75 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    Sign In
                  </Link>
                  <Link
                    to="/register"
                    className={`min-h-[40px] rounded-lg text-xs sm:text-sm font-bold uppercase tracking-wider flex items-center justify-center transition-all whitespace-nowrap ${
                      isRegisterRoute
                        ? 'bg-gradient-to-r from-[#E67A3A] to-[#FF6A00] text-white shadow-sm shadow-[#E67A3A]/30'
                        : 'text-slate-700 dark:text-[#F4E8D2]/75 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    Create Account
                  </Link>
                </div>
              )}

              <h2 className="font-['Poppins'] text-2xl sm:text-[26px] font-black uppercase tracking-tight text-slate-900 dark:text-white mb-5">
                {formTitle}
              </h2>

              {children}
            </div>
          </div>
        </div>
      </main>
    </div>
  );
};
