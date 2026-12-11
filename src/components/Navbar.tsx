import React, { useState, useEffect, useRef } from 'react';
import { Logo } from './Logo';
import { 
  MapPin, Phone, Mail, 
  Instagram, MessageCircle, Youtube,
  Search, User, Heart, ShoppingCart, 
  Menu, X, ArrowRight, ChevronDown, LogOut, Shield, UserPlus,
  Compass, Home, Map, Image as ImageIcon, Calendar, ShoppingBag, Info, Ticket
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { useAuth } from '../contexts/AuthContext';
import { useCart } from '../contexts/CartContext';
import { useTheme } from '../contexts/ThemeContext';
import { useNavigate, useLocation } from 'react-router-dom';
import {
  usePackages,
  useHomepageVisibility,
  useWebsiteSocialLinks,
  useMenuTheme,
  DEFAULT_HOMEPAGE_VISIBILITY,
  DEFAULT_MENU_THEME,
  computeMenuGlassStyles,
} from '../hooks/useSupabaseData';
import {
  buildWhatsAppHref,
  DEFAULT_SOCIAL_VISIBILITY,
  sanitizeSocialUrl,
} from '../lib/socialLinks';

interface NavbarProps {
  onOpenBookingModal: (destination?: string) => void;
  onNavigateSection: (sectionId: string) => void;
}

export const Navbar: React.FC<NavbarProps> = ({ onOpenBookingModal, onNavigateSection }) => {
  const [isScrolled, setIsScrolled] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [activeSection, setActiveSection] = useState('home');
  const [megaMenuOpen, setMegaMenuOpen] = useState(false);
  const { user, profile, isAdmin, signOut } = useAuth();
  const { openCart, totalCount } = useCart();
  const { isDark } = useTheme();
  const navigate = useNavigate();
  const location = useLocation();

  const { data: packages } = usePackages();
  const { data: visibilityData } = useHomepageVisibility();
  const { data: socialLinks } = useWebsiteSocialLinks();
  const { data: menuThemeData } = useMenuTheme();
  const menuGlass = computeMenuGlassStyles(menuThemeData ?? DEFAULT_MENU_THEME);
  const visSections = (visibilityData || DEFAULT_HOMEPAGE_VISIBILITY).sections;
  const featuredPackages = packages?.filter(p => p.active !== false).slice(0, 4) || [];

  const visSocials = socialLinks?.visible_socials ?? DEFAULT_SOCIAL_VISIBILITY;
  const tiktokHref = sanitizeSocialUrl(socialLinks?.tiktok_url);
  const instagramHref = sanitizeSocialUrl(socialLinks?.instagram_url);
  const twitterHref = sanitizeSocialUrl(socialLinks?.twitter_url);
  const youtubeHref = sanitizeSocialUrl(socialLinks?.youtube_url);
  const messagesHref = buildWhatsAppHref(socialLinks?.whatsapp_url || socialLinks?.contact_phone);
  const hasVisibleHeaderSocial =
    visSocials.tiktok ||
    visSocials.instagram ||
    visSocials.whatsapp ||
    visSocials.twitter ||
    visSocials.youtube;
  const topBarAddress = socialLinks?.address || 'Nairobi, Kenya';
  const topBarPhone = socialLinks?.contact_phone || '+254 707630535';
  const topBarEmail = socialLinks?.contact_email || 'hello@certified.com';
  const hamburgerButtonRef = useRef<HTMLButtonElement>(null);
  const drawerCloseButtonRef = useRef<HTMLButtonElement>(null);
  const wasOpenRef = useRef(false);

  useEffect(() => {
    const handleScroll = () => {
      setIsScrolled(window.scrollY > 40);
      
      const sections = ['home', 'experiences', 'packages', 'gallery', 'events', 'merch', 'about', 'contact'];
      for (const section of sections) {
        const el = document.getElementById(section);
        if (el) {
          const rect = el.getBoundingClientRect();
          if (rect.top <= 200 && rect.bottom >= 200) {
            setActiveSection(section);
            break;
          }
        }
      }
    };
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  // Lock background scrolling, handle Escape key, and manage focus for the drawer
  useEffect(() => {
    if (mobileMenuOpen) {
      wasOpenRef.current = true;
      const previousOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';

      const focusTimer = window.setTimeout(() => {
        drawerCloseButtonRef.current?.focus();
      }, 60);

      const handleKeyDown = (e: KeyboardEvent) => {
        if (e.key === 'Escape') {
          setMobileMenuOpen(false);
        }
      };
      window.addEventListener('keydown', handleKeyDown);

      return () => {
        window.clearTimeout(focusTimer);
        window.removeEventListener('keydown', handleKeyDown);
        document.body.style.overflow = previousOverflow;
      };
    } else if (wasOpenRef.current) {
      wasOpenRef.current = false;
      hamburgerButtonRef.current?.focus();
    }
  }, [mobileMenuOpen]);

  // Close drawer automatically on route changes
  useEffect(() => {
    setMobileMenuOpen(false);
  }, [location.pathname]);

  const navLinks = [
    { name: 'HOME', id: 'home', visible: true },
    { name: 'EXPERIENCES', id: 'experiences', visible: visSections.experiences },
    { name: 'ADVENTURES', id: 'packages', hasMegaMenu: true, visible: visSections.packages },
    { name: 'DESTINATIONS', id: 'destinations', visible: visSections.destinations },
    { name: 'GALLERY', id: 'gallery', visible: visSections.gallery },
    { name: 'EVENTS', id: 'events', visible: visSections.events },
    { name: 'MERCH', id: 'merch', visible: visSections.merch },
    { name: 'ABOUT', id: 'about', visible: visSections.why_choose_us },
    { name: 'CONTACT', id: 'contact', visible: visSections.contact },
  ].filter((link) => link.visible);

  const handleLinkClick = (id: string) => {
    const isPublicSection = location.pathname === '/' || ['home', 'experiences', 'packages', 'adventures', 'destinations', 'gallery', 'events', 'merch', 'about', 'contact'].includes(location.pathname.replace(/^\//, ''));
    if (!isPublicSection) {
      navigate(`/${id}`);
    } else {
      onNavigateSection(id);
    }
    setMobileMenuOpen(false);
    setMegaMenuOpen(false);
  };

  const handleUserClick = () => {
    setMobileMenuOpen(false);
    setMegaMenuOpen(false);
    if (user) {
      if (isAdmin) {
        navigate('/admin');
      } else {
        navigate('/profile');
      }
    } else {
      navigate('/login');
    }
  };

  return (
    <>
    <header
      className={`fixed inset-x-0 top-0 z-50 transition-all duration-500 font-['Poppins'] ${
        isScrolled
          ? 'bg-white/95 dark:bg-[#08121B]/90 backdrop-blur-2xl border-b border-slate-200/80 dark:border-white/10 shadow-md dark:shadow-[0_10px_30px_rgba(0,0,0,0.35)]'
          : 'bg-white/85 dark:bg-[#08121B]/75 backdrop-blur-md'
      }`}
    >
      {/* Top Bar */}
      <div
        className={`w-full bg-[#08121B] text-[#F4E8D2]/90 text-[10px] sm:text-[11px] px-4 sm:px-6 xl:px-8 transition-all duration-500 overflow-hidden ${
          isScrolled ? 'h-0 opacity-0' : 'h-[34px] flex items-center'
        }`}
      >
        <div className="w-full max-w-[1440px] mx-auto flex items-center justify-between h-full">
          <div className="flex items-center gap-3 sm:gap-6 min-w-0">
            <div className="flex items-center gap-2 hover:text-[#FF7A00] transition-colors cursor-pointer shrink-0">
              <MapPin className="w-3.5 h-3.5 text-[#FF7A00] shrink-0" />
              <span className="whitespace-nowrap">{topBarAddress}</span>
            </div>
            <div className="hidden md:flex items-center gap-2 hover:text-[#FF7A00] transition-colors cursor-pointer shrink-0">
              <Phone className="w-3.5 h-3.5 text-[#FF7A00] shrink-0" />
              <span className="whitespace-nowrap">{topBarPhone}</span>
            </div>
            <div className="hidden sm:flex items-center gap-2 hover:text-[#FF7A00] transition-colors cursor-pointer shrink-0">
              <Mail className="w-3.5 h-3.5 text-[#FF7A00] shrink-0" />
              <span className="whitespace-nowrap">{topBarEmail}</span>
            </div>
          </div>
          {hasVisibleHeaderSocial && (
            <div className="flex items-center gap-3 sm:gap-4 shrink-0">
              {visSocials.tiktok && (
                <a
                  href={tiktokHref || '#contact'}
                  target={tiktokHref ? '_blank' : undefined}
                  rel={tiktokHref ? 'noopener noreferrer' : undefined}
                  onClick={tiktokHref ? undefined : (e) => { e.preventDefault(); onNavigateSection('contact'); }}
                  aria-label="TikTok"
                  className="hover:text-[#FF7A00] transition-colors"
                >
                  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className="w-4 h-4">
                    <path d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-2.88 2.5 2.89 2.89 0 0 1-2.89-2.89 2.89 2.89 0 0 1 2.89-2.89c.28 0 .54.04.79.1V9.01a6.33 6.33 0 0 0-.79-.05 6.34 6.34 0 0 0-6.34 6.34 6.34 6.34 0 0 0 6.34 6.34 6.34 6.34 0 0 0 6.33-6.34V8.69a8.18 8.18 0 0 0 4.78 1.52V6.76a4.85 4.85 0 0 1-1.01-.07Z" />
                  </svg>
                </a>
              )}
              {visSocials.instagram && (
                <a
                  href={instagramHref || '#contact'}
                  target={instagramHref ? '_blank' : undefined}
                  rel={instagramHref ? 'noopener noreferrer' : undefined}
                  onClick={instagramHref ? undefined : (e) => { e.preventDefault(); onNavigateSection('contact'); }}
                  aria-label="Instagram"
                  className="hover:text-[#FF7A00] transition-colors"
                >
                  <Instagram className="w-4 h-4" />
                </a>
              )}
              {visSocials.whatsapp && (
                <a
                  href={messagesHref || '#contact'}
                  target={messagesHref ? '_blank' : undefined}
                  rel={messagesHref ? 'noopener noreferrer' : undefined}
                  onClick={messagesHref ? undefined : (e) => { e.preventDefault(); onNavigateSection('contact'); }}
                  aria-label="Messages"
                  className="hover:text-[#FF7A00] transition-colors"
                >
                  <MessageCircle className="w-4 h-4" />
                </a>
              )}
              {visSocials.twitter && (
                <a
                  href={twitterHref || '#contact'}
                  target={twitterHref ? '_blank' : undefined}
                  rel={twitterHref ? 'noopener noreferrer' : undefined}
                  onClick={twitterHref ? undefined : (e) => { e.preventDefault(); onNavigateSection('contact'); }}
                  aria-label="X (formerly Twitter)"
                  className="group w-4 h-4 inline-flex items-center justify-center overflow-hidden hover:opacity-80 transition-opacity"
                >
                  <img
                    src="/assets/aistudio/image_d8f15e7f.png"
                    alt=""
                    aria-hidden="true"
                    className="w-full h-full object-contain scale-[1.55] invert mix-blend-screen pointer-events-none select-none"
                  />
                </a>
              )}
              {visSocials.youtube && (
                <a
                  href={youtubeHref || '#contact'}
                  target={youtubeHref ? '_blank' : undefined}
                  rel={youtubeHref ? 'noopener noreferrer' : undefined}
                  onClick={youtubeHref ? undefined : (e) => { e.preventDefault(); onNavigateSection('contact'); }}
                  aria-label="YouTube"
                  className="hover:text-[#FF7A00] transition-colors"
                >
                  <Youtube className="w-4 h-4" />
                </a>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Main Nav */}
      <div className={`w-full max-w-[1440px] mx-auto px-3.5 sm:px-6 2xl:px-8 transition-all duration-500 ${isScrolled ? 'h-[72px] sm:h-[78px]' : 'h-[66px] sm:h-[74px]'}`}>
        <div className="flex items-center justify-between gap-3 sm:gap-4 xl:gap-3 min-[1400px]:gap-5 2xl:gap-8 h-full w-full">
          {/* 1. Dedicated Logo Flex Container */}
          <div
            onClick={() => handleLinkClick('home')}
            className="flex items-center min-w-0 flex-1 sm:flex-initial sm:shrink-0 cursor-pointer"
          >
            <Logo variant="full" darkText={!isDark} showTagline={true} compactHeader={true} />
          </div>

          {/* 2. Dedicated Center Navigation Links Container */}
          <nav
            aria-label="Main Navigation"
            className="hidden xl:flex items-center justify-center flex-1 min-w-0 h-full"
          >
            <div className="flex items-center justify-center gap-2.5 min-[1400px]:gap-4 2xl:gap-5 h-full">
              {navLinks.map((link) => (
                <div
                  key={link.id}
                  className="h-full flex items-center relative shrink-0"
                  onMouseEnter={() => link.hasMegaMenu && setMegaMenuOpen(true)}
                  onMouseLeave={() => link.hasMegaMenu && setMegaMenuOpen(false)}
                >
                  <button
                    onClick={() => link.hasMegaMenu ? setMegaMenuOpen(!megaMenuOpen) : handleLinkClick(link.id)}
                    className={`relative font-medium text-[11.5px] min-[1400px]:text-[13px] 2xl:text-[13.5px] min-[1400px]:tracking-wide whitespace-nowrap transition-all duration-300 flex items-center gap-1 py-1.5 group cursor-pointer ${
                      activeSection === link.id ? 'text-[#E67A3A] dark:text-[#FF9E64]' : 'text-gray-800 dark:text-[#F4E8D2]/90 hover:text-[#E67A3A] dark:hover:text-[#FF9E64]'
                    }`}
                  >
                    <span>{link.name}</span>
                    {link.hasMegaMenu && <ChevronDown className={`w-3.5 h-3.5 shrink-0 transition-transform duration-300 ${megaMenuOpen ? 'rotate-180' : ''}`} />}

                    {/* Underline animation */}
                    <span
                      className={`absolute bottom-0 left-0 h-[3px] rounded-full bg-[#FF7A00] transition-all duration-300 ${
                        activeSection === link.id ? 'w-full' : 'w-0 group-hover:w-full'
                      }`}
                    />
                  </button>

                  {/* Mega Menu Dropdown */}
                  {link.hasMegaMenu && (
                    <AnimatePresence>
                      {megaMenuOpen && (
                        <motion.div
                          initial={{ opacity: 0, y: 15 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: 15 }}
                          transition={{ duration: 0.3 }}
                          className="absolute top-full left-1/2 -translate-x-1/2 w-[90vw] max-w-[880px] bg-white dark:bg-[#0C1A26]/95 dark:backdrop-blur-2xl rounded-3xl shadow-xl dark:shadow-[0_24px_60px_rgba(0,0,0,0.55)] border border-slate-200 dark:border-white/15 p-6 overflow-hidden z-50 cursor-default"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="flex justify-between items-center mb-6">
                            <h3 className="text-xl font-bold text-gray-900 dark:text-white">Featured Adventures</h3>
                            <button onClick={() => { handleLinkClick('packages'); setMegaMenuOpen(false); }} className="text-[#FF7A00] font-semibold text-sm hover:underline flex items-center gap-1">
                              View All <ArrowRight className="w-4 h-4" />
                            </button>
                          </div>
                          {featuredPackages.length > 0 ? (
                            <div className="grid grid-cols-4 gap-4">
                              {featuredPackages.map((pkg: any, idx: number) => (
                                <div key={idx} onClick={() => { onOpenBookingModal(pkg.title); setMegaMenuOpen(false); }} className="group cursor-pointer rounded-xl overflow-hidden bg-gray-50 hover:bg-white dark:bg-white/[0.04] dark:hover:bg-white/[0.08] border border-transparent hover:border-gray-100 dark:border-white/10 dark:hover:border-[#E67A3A]/45 hover:shadow-xl transition-all duration-300">
                                  <div className="aspect-[4/3] overflow-hidden relative bg-[#08121B]">
                                    {(pkg.featured_image || pkg.image_url || pkg.image) ? (
                                      <img loading="lazy" src={pkg.featured_image || pkg.image_url || pkg.image} alt={pkg.title} className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-700" />
                                    ) : (
                                      <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-[#08121B] to-[#13293d] text-[#FF7A00]/45">
                                        <Compass className="w-8 h-8" />
                                      </div>
                                    )}
                                    <div className="absolute inset-0 bg-gradient-to-t from-black/60 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300"></div>
                                  </div>
                                  <div className="p-4">
                                    <h4 className="font-bold text-gray-900 dark:text-white text-sm mb-1 line-clamp-1 group-hover:text-[#FF7A00] transition-colors">{pkg.title}</h4>
                                    {pkg.description && (
                                      <p className="text-xs text-gray-500 dark:text-[#F4E8D2]/65 line-clamp-2 mb-3">{pkg.description}</p>
                                    )}
                                    <div className="flex items-center justify-between">
                                      <span className="font-bold text-[#FF7A00] text-sm">{pkg.price ? `$${pkg.price}` : 'Custom Quote'}</span>
                                      <button className="text-xs font-bold text-gray-900 dark:text-[#F4E8D2] bg-gray-200 dark:bg-white/10 px-3 py-1.5 rounded-lg group-hover:bg-[#FF7A00] group-hover:text-white transition-colors">
                                        View
                                      </button>
                                    </div>
                                  </div>
                                </div>
                              ))}
                            </div>
                          ) : (
                            <div className="py-8 text-center text-sm text-gray-500 dark:text-[#F4E8D2]/60">
                              No featured packages published yet. Add packages from the admin panel.
                            </div>
                          )}
                        </motion.div>
                      )}
                    </AnimatePresence>
                  )}
                </div>
              ))}
            </div>
          </nav>

          {/* 3. Dedicated Right Action Icons & CTA Container (Desktop xl+) */}
          <div className="hidden xl:flex items-center gap-2 min-[1400px]:gap-3 2xl:gap-4 shrink-0">
            <div className="flex items-center gap-0.5 min-[1400px]:gap-1 2xl:gap-1.5 shrink-0">
              {[
                { icon: Search, label: 'Search', onClick: () => {} },
                { icon: User, label: 'User Profile', onClick: handleUserClick },
                { icon: Heart, label: 'Wishlist', onClick: () => {} },
                { icon: ShoppingCart, label: 'Shopping Cart', onClick: openCart, badge: totalCount }
              ].map((Action, i) => (
                <button
                  key={i}
                  onClick={Action.onClick}
                  aria-label={Action.label}
                  className="w-8 h-8 min-[1400px]:w-9 min-[1400px]:h-9 2xl:w-10 2xl:h-10 rounded-full bg-transparent flex items-center justify-center text-slate-600 dark:text-[#F4E8D2]/80 hover:bg-orange-50 dark:hover:bg-white/[0.08] hover:text-[#F97316] dark:hover:text-[#FF9E64] transition-all duration-200 group relative shrink-0 cursor-pointer"
                >
                  <Action.icon className="w-[17px] h-[17px] min-[1400px]:w-[18px] min-[1400px]:h-[18px] 2xl:w-5 2xl:h-5 transition-transform group-active:scale-95" />
                  {i === 3 && totalCount > 0 && (
                    <span className="absolute top-0 right-0 bg-[#FF7A00] text-white text-[10px] font-bold min-w-4 h-4 px-1 rounded-full flex items-center justify-center border border-white dark:border-[#08121B] shadow-sm shadow-[#FF7A00]/50 animate-pulse">
                      {totalCount}
                    </span>
                  )}
                </button>
              ))}
            </div>

            <button
              onClick={() => onOpenBookingModal()}
              className="h-[38px] min-[1400px]:h-[42px] 2xl:h-[46px] px-3.5 min-[1400px]:px-4 2xl:px-5 rounded-2xl font-['Poppins'] text-[11px] min-[1400px]:text-[12px] 2xl:text-[13px] font-bold uppercase tracking-wider text-white bg-gradient-to-r from-[#F97316] to-[#FF9800] hover:from-[#ff8c20] hover:to-[#ffaa33] transition-all duration-300 shadow-lg shadow-[#FF7A00]/30 hover:shadow-[#FF7A00]/50 hover:-translate-y-0.5 active:translate-y-0 flex items-center justify-center gap-1.5 2xl:gap-2 relative overflow-hidden group whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span className="relative z-10">book your seat</span>
              <ArrowRight className="w-3.5 h-3.5 min-[1400px]:w-4 min-[1400px]:h-4 2xl:w-5 2xl:h-5 relative z-10 shrink-0 group-hover:translate-x-1 transition-transform" />
              <div className="absolute inset-0 bg-white/20 blur-md opacity-0 group-hover:opacity-100 transition-opacity" />
            </button>
          </div>

          {/* Mobile & Tablet Actions (< xl):
              - Phones (< md): Only Hamburger by default; Cart appears when items are added
              - Tablets & Narrow Laptops (md to < xl): Action Icons + Book Your Seat + Hamburger */}
          <div className="flex xl:hidden items-center gap-2 sm:gap-3 relative z-50 shrink-0">
            {/* Tablet Action Icons (md to < xl) */}
            <div className="hidden md:flex items-center gap-1 shrink-0">
              {[
                { icon: Search, label: 'Search', onClick: () => {} },
                { icon: User, label: 'User Profile', onClick: handleUserClick },
                { icon: Heart, label: 'Wishlist', onClick: () => {} },
                { icon: ShoppingCart, label: 'Shopping Cart', onClick: openCart, badge: totalCount }
              ].map((Action, i) => (
                <button
                  key={i}
                  onClick={Action.onClick}
                  aria-label={Action.label}
                  className="w-9 h-9 rounded-full bg-transparent flex items-center justify-center text-slate-600 dark:text-[#F4E8D2]/80 hover:bg-orange-50 dark:hover:bg-white/[0.08] hover:text-[#F97316] dark:hover:text-[#FF9E64] transition-all duration-200 group relative shrink-0 cursor-pointer"
                >
                  <Action.icon className="w-[18px] h-[18px] transition-transform group-active:scale-95" />
                  {i === 3 && totalCount > 0 && (
                    <span className="absolute top-0 right-0 bg-[#FF7A00] text-white text-[10px] font-bold min-w-4 h-4 px-1 rounded-full flex items-center justify-center border border-white dark:border-[#08121B] shadow-sm shadow-[#FF7A00]/50 animate-pulse">
                      {totalCount}
                    </span>
                  )}
                </button>
              ))}
            </div>

            {/* Tablet Book Your Seat Button (md to < xl) */}
            <button
              onClick={() => onOpenBookingModal()}
              className="hidden md:flex h-[40px] px-4 rounded-2xl font-['Poppins'] text-xs font-bold uppercase tracking-wider text-white bg-gradient-to-r from-[#F97316] to-[#FF9800] hover:from-[#ff8c20] hover:to-[#ffaa33] transition-all duration-300 shadow-md shadow-[#FF7A00]/30 items-center justify-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>book your seat</span>
              <ArrowRight className="w-4 h-4 shrink-0" />
            </button>

            {/* Mobile-only Cart Button (< md): appears only when user has added items to cart */}
            {totalCount > 0 && (
              <motion.button
                initial={{ opacity: 0, scale: 0.8 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.8 }}
                onClick={openCart}
                aria-label="Shopping Cart"
                className="md:hidden w-10 h-10 sm:w-11 sm:h-11 rounded-xl bg-gray-100 dark:bg-white/[0.06] active:bg-orange-50 dark:active:bg-[#E67A3A]/20 active:scale-95 flex items-center justify-center text-gray-800 dark:text-[#F4E8D2] hover:text-[#FF7A00] border border-gray-200 dark:border-white/15 shadow-sm transition-all relative shrink-0 cursor-pointer"
              >
                <ShoppingCart className="w-5 h-5" />
                <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[#FF7A00] text-white text-[10px] font-bold flex items-center justify-center ring-2 ring-white dark:ring-[#08121B] shadow-sm">
                  {totalCount}
                </span>
              </motion.button>
            )}

            {/* Mobile & Tablet Hamburger Toggle */}
            <button
              ref={hamburgerButtonRef}
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              aria-expanded={mobileMenuOpen}
              aria-controls="mobile-navigation-drawer"
              aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl bg-gray-100 hover:bg-orange-50 dark:bg-white/[0.06] dark:hover:bg-[#E67A3A]/15 active:scale-95 flex items-center justify-center text-gray-900 dark:text-[#F4E8D2] hover:text-[#FF7A00] border border-gray-200 dark:border-white/15 shadow-sm transition-colors duration-200 shrink-0 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FF7A00]"
            >
              {mobileMenuOpen ? <X className="w-5 h-5 sm:w-6 sm:h-6" /> : <Menu className="w-5 h-5 sm:w-6 sm:h-6" />}
            </button>
          </div>
        </div>
      </div>
    </header>

      {/* Slide-In Right Navigation Drawer (Mobile & Tablet < xl) */}
      <AnimatePresence>
        {mobileMenuOpen && (
          <div className="xl:hidden fixed inset-0 z-[70] font-['Poppins']" role="presentation">
            {/* Dark Semi-Transparent Overlay */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
              onClick={() => setMobileMenuOpen(false)}
              aria-hidden="true"
              style={menuGlass.backdropStyle}
              className="fixed inset-0"
            />

            {/* Right Slide-In Drawer Panel */}
            <motion.aside
              id="mobile-navigation-drawer"
              role="dialog"
              aria-modal="true"
              aria-label="Site navigation"
              initial={{ x: '100%' }}
              animate={{ x: 0 }}
              exit={{ x: '100%' }}
              transition={{ duration: 0.32, ease: [0.16, 1, 0.3, 1] }}
              style={menuGlass.panelStyle}
              className="fixed top-0 right-0 bottom-0 w-[82vw] max-w-[330px] flex flex-col text-[#F4E8D2] overflow-hidden"
            >
              {/* Subtle Curved Decorative Rings in Top-Left Corner */}
              <div
                aria-hidden="true"
                className="pointer-events-none select-none absolute -top-16 -left-12 w-44 h-44 rounded-full border-[12px] border-[#FF7A00]/[0.05]"
              />
              <div
                aria-hidden="true"
                className="pointer-events-none select-none absolute -top-8 -left-6 w-28 h-28 rounded-full border border-[#FF7A00]/12"
              />

              {/* Top User / Brand Identity Header */}
              <div className="relative z-10 px-6 pt-8 pb-5 shrink-0">
                <button
                  type="button"
                  onClick={handleUserClick}
                  className="flex items-center gap-3.5 text-left w-full group cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FF7A00] rounded-2xl"
                >
                  {user ? (
                    <div className="w-14 h-14 rounded-full bg-gradient-to-tr from-[#E67A3A] via-[#FF6A00] to-[#FF9800] p-[2px] shadow-lg shadow-[#FF6A00]/25 shrink-0">
                      <div className="w-full h-full rounded-full bg-[#0C1A26] flex items-center justify-center font-bold text-lg text-white">
                        {((profile?.first_name ? profile.first_name[0] : '') +
                          (profile?.last_name ? profile.last_name[0] : '')) ||
                          user.email?.[0]?.toUpperCase() ||
                          'U'}
                      </div>
                    </div>
                  ) : (
                    <div className="w-14 h-14 rounded-full bg-[#0C1A26] border-2 border-[#FF7A00]/45 flex items-center justify-center shadow-lg shadow-[#FF6A00]/15 shrink-0 overflow-hidden p-1.5">
                      <Logo variant="compact" darkText={false} />
                    </div>
                  )}

                  <div className="min-w-0 flex-1">
                    <p className="text-[15px] font-bold text-white truncate group-hover:text-[#FF9E64] transition-colors">
                      {user
                        ? profile?.first_name
                          ? `${profile.first_name} ${profile.last_name || ''}`.trim()
                          : user.email?.split('@')[0]
                        : 'Certified Adventures'}
                    </p>
                    <p className="text-xs text-[#F4E8D2]/55 truncate mt-0.5">
                      {user ? user.email : 'Sign in · Member access'}
                    </p>
                  </div>
                </button>
              </div>

              {/* Scrollable Clean Divided Menu List */}
              <div className="relative z-10 flex-1 overflow-y-auto overscroll-contain px-6 pb-4">
                <nav aria-label="Mobile Navigation">
                  <ul
                    style={{ '--menu-divider': menuGlass.dividerColor } as React.CSSProperties}
                    className="divide-y [&>*]:border-[color:var(--menu-divider)]"
                  >
                    {navLinks.map((link, idx) => {
                      const isActive = activeSection === link.id;
                      const label =
                        link.name.charAt(0).toUpperCase() + link.name.slice(1).toLowerCase();
                      const iconMap: Record<string, React.ComponentType<{ className?: string }>> = {
                        home: Home,
                        experiences: Compass,
                        packages: Map,
                        destinations: MapPin,
                        gallery: ImageIcon,
                        events: Calendar,
                        merch: ShoppingBag,
                        about: Info,
                        contact: Mail,
                      };
                      const IconComponent = iconMap[link.id] || Compass;

                      return (
                        <motion.li
                          key={link.id}
                          initial={{ opacity: 0, x: 8 }}
                          animate={{ opacity: 1, x: 0 }}
                          transition={{
                            duration: 0.24,
                            delay: 0.03 + idx * 0.02,
                            ease: [0.16, 1, 0.3, 1],
                          }}
                        >
                          <button
                            type="button"
                            onClick={() => handleLinkClick(link.id)}
                            aria-current={isActive ? 'page' : undefined}
                            className={`w-full min-h-[46px] py-3 flex items-center gap-3.5 text-left transition-colors duration-200 group cursor-pointer focus:outline-none focus-visible:text-[#FF9E64] ${
                              isActive
                                ? 'text-[#FF9E64]'
                                : 'text-[#F4E8D2]/90 hover:text-[#FF9E64]'
                            }`}
                          >
                            <span
                              className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 transition-colors ${
                                isActive
                                  ? 'bg-[#FF6A00]/20 text-[#FF7A00]'
                                  : 'bg-[#FF7A00]/10 text-[#FF9E64]/85 group-hover:bg-[#FF6A00]/20 group-hover:text-[#FF7A00]'
                              }`}
                            >
                              <IconComponent className="w-[16px] h-[16px]" aria-hidden="true" />
                            </span>
                            <span className="text-[14px] font-medium tracking-normal truncate">
                              {label}
                            </span>
                          </button>
                        </motion.li>
                      );
                    })}

                    {/* Book Your Seat */}
                    <li>
                      <button
                        type="button"
                        onClick={() => {
                          setMobileMenuOpen(false);
                          onOpenBookingModal();
                        }}
                        className="w-full min-h-[46px] py-3 flex items-center gap-3.5 text-left text-[#F4E8D2]/90 hover:text-[#FF9E64] transition-colors duration-200 group cursor-pointer focus:outline-none"
                      >
                        <span className="w-7 h-7 rounded-lg bg-[#FF7A00]/10 text-[#FF9E64]/85 group-hover:bg-[#FF6A00]/20 group-hover:text-[#FF7A00] flex items-center justify-center shrink-0 transition-colors">
                          <Ticket className="w-[16px] h-[16px]" aria-hidden="true" />
                        </span>
                        <span className="text-[14px] font-medium truncate">Book Your Seat</span>
                      </button>
                    </li>

                    {/* View Cart */}
                    <li>
                      <button
                        type="button"
                        onClick={() => {
                          setMobileMenuOpen(false);
                          openCart();
                        }}
                        className="w-full min-h-[46px] py-3 flex items-center gap-3.5 text-left text-[#F4E8D2]/90 hover:text-[#FF9E64] transition-colors duration-200 group cursor-pointer focus:outline-none"
                      >
                        <span className="w-7 h-7 rounded-lg bg-[#FF7A00]/10 text-[#FF9E64]/85 group-hover:bg-[#FF6A00]/20 group-hover:text-[#FF7A00] flex items-center justify-center shrink-0 transition-colors">
                          <ShoppingCart className="w-[16px] h-[16px]" aria-hidden="true" />
                        </span>
                        <span className="text-[14px] font-medium truncate">
                          View Cart{totalCount > 0 ? ` (${totalCount})` : ''}
                        </span>
                      </button>
                    </li>

                    {/* Account Rows */}
                    {user ? (
                      <>
                        <li>
                          <button
                            type="button"
                            onClick={() => {
                              setMobileMenuOpen(false);
                              navigate('/profile');
                            }}
                            className="w-full min-h-[46px] py-3 flex items-center gap-3.5 text-left text-[#F4E8D2]/90 hover:text-[#FF9E64] transition-colors duration-200 group cursor-pointer focus:outline-none"
                          >
                            <span className="w-7 h-7 rounded-lg bg-[#FF7A00]/10 text-[#FF9E64]/85 group-hover:bg-[#FF6A00]/20 group-hover:text-[#FF7A00] flex items-center justify-center shrink-0 transition-colors">
                              <User className="w-[16px] h-[16px]" aria-hidden="true" />
                            </span>
                            <span className="text-[14px] font-medium truncate">My Profile</span>
                          </button>
                        </li>

                        {isAdmin && (
                          <li>
                            <button
                              type="button"
                              onClick={() => {
                                setMobileMenuOpen(false);
                                navigate('/admin');
                              }}
                              className="w-full min-h-[46px] py-3 flex items-center gap-3.5 text-left text-[#F4E8D2]/90 hover:text-[#FF9E64] transition-colors duration-200 group cursor-pointer focus:outline-none"
                            >
                              <span className="w-7 h-7 rounded-lg bg-[#FF7A00]/10 text-[#FF9E64]/85 group-hover:bg-[#FF6A00]/20 group-hover:text-[#FF7A00] flex items-center justify-center shrink-0 transition-colors">
                                <Shield className="w-[16px] h-[16px]" aria-hidden="true" />
                              </span>
                              <span className="text-[14px] font-medium truncate">Admin Portal</span>
                            </button>
                          </li>
                        )}

                        <li>
                          <button
                            type="button"
                            onClick={() => {
                              signOut();
                              setMobileMenuOpen(false);
                            }}
                            className="w-full min-h-[46px] py-3 flex items-center gap-3.5 text-left text-[#F4E8D2]/90 hover:text-red-300 transition-colors duration-200 group cursor-pointer focus:outline-none"
                          >
                            <span className="w-7 h-7 rounded-lg bg-[#FF7A00]/10 text-[#FF9E64]/85 group-hover:bg-red-500/15 group-hover:text-red-300 flex items-center justify-center shrink-0 transition-colors">
                              <LogOut className="w-[16px] h-[16px]" aria-hidden="true" />
                            </span>
                            <span className="text-[14px] font-medium truncate">Logout</span>
                          </button>
                        </li>
                      </>
                    ) : (
                      <>
                        <li>
                          <button
                            type="button"
                            onClick={() => {
                              setMobileMenuOpen(false);
                              navigate('/login');
                            }}
                            className="w-full min-h-[46px] py-3 flex items-center gap-3.5 text-left text-[#F4E8D2]/90 hover:text-[#FF9E64] transition-colors duration-200 group cursor-pointer focus:outline-none"
                          >
                            <span className="w-7 h-7 rounded-lg bg-[#FF7A00]/10 text-[#FF9E64]/85 group-hover:bg-[#FF6A00]/20 group-hover:text-[#FF7A00] flex items-center justify-center shrink-0 transition-colors">
                              <User className="w-[16px] h-[16px]" aria-hidden="true" />
                            </span>
                            <span className="text-[14px] font-medium truncate">Sign In</span>
                          </button>
                        </li>

                        <li>
                          <button
                            type="button"
                            onClick={() => {
                              setMobileMenuOpen(false);
                              navigate('/register');
                            }}
                            className="w-full min-h-[46px] py-3 flex items-center gap-3.5 text-left text-[#F4E8D2]/90 hover:text-[#FF9E64] transition-colors duration-200 group cursor-pointer focus:outline-none"
                          >
                            <span className="w-7 h-7 rounded-lg bg-[#FF7A00]/10 text-[#FF9E64]/85 group-hover:bg-[#FF6A00]/20 group-hover:text-[#FF7A00] flex items-center justify-center shrink-0 transition-colors">
                              <UserPlus className="w-[16px] h-[16px]" aria-hidden="true" />
                            </span>
                            <span className="text-[14px] font-medium truncate">Register</span>
                          </button>
                        </li>
                      </>
                    )}
                  </ul>
                </nav>
              </div>

              {/* Drawer Footer Pill Close CTA */}
              <div
                style={{ borderColor: menuGlass.dividerColor }}
                className="relative z-10 px-6 pb-6 pt-3 shrink-0 bg-transparent border-t"
              >
                <button
                  ref={drawerCloseButtonRef}
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  aria-label="Close navigation menu"
                  className="w-full min-h-[46px] rounded-full font-['Poppins'] text-sm font-semibold tracking-wide text-white bg-gradient-to-r from-[#E67A3A] to-[#FF6A00] hover:from-[#FF6A00] hover:to-[#ff8524] flex items-center justify-center shadow-lg shadow-[#FF6A00]/25 transition-all active:scale-[0.985] cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
                >
                  Close
                </button>
              </div>
            </motion.aside>
          </div>
        )}
      </AnimatePresence>
    </>
  );
};
