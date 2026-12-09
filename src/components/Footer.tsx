import React from 'react';
import { Instagram, MessageCircle, Youtube } from 'lucide-react';
import { Logo } from './Logo';
import { useTheme } from '../contexts/ThemeContext';
import {
  useHomepageVisibility,
  useWebsiteSocialLinks,
  DEFAULT_HOMEPAGE_VISIBILITY,
} from '../hooks/useSupabaseData';
import {
  buildWhatsAppHref,
  DEFAULT_SOCIAL_VISIBILITY,
  sanitizeSocialUrl,
} from '../lib/socialLinks';

interface FooterProps {
  onNavigateSection: (sectionId: string) => void;
  onOpenBookingModal: () => void;
}

export const Footer: React.FC<FooterProps> = ({ onNavigateSection }) => {
  const { isLight } = useTheme();
  const { data: visibilityData } = useHomepageVisibility();
  const { data: socialLinks } = useWebsiteSocialLinks();
  const visSections = (visibilityData || DEFAULT_HOMEPAGE_VISIBILITY).sections;
  const visSocials = socialLinks?.visible_socials ?? DEFAULT_SOCIAL_VISIBILITY;

  const instagramHref = sanitizeSocialUrl(socialLinks?.instagram_url);
  const twitterHref = sanitizeSocialUrl(socialLinks?.twitter_url);
  const tiktokHref = sanitizeSocialUrl(socialLinks?.tiktok_url);
  const youtubeHref = sanitizeSocialUrl(socialLinks?.youtube_url);
  const messagesHref = buildWhatsAppHref(socialLinks?.whatsapp_url || socialLinks?.contact_phone);
  const hasVisibleFooterSocial =
    visSocials.instagram ||
    visSocials.twitter ||
    visSocials.tiktok ||
    visSocials.youtube ||
    visSocials.whatsapp;

  return (
    <footer className="bg-gradient-to-b from-transparent via-[#F5F2EC]/30 to-[#F5F2EC]/55 dark:from-transparent dark:via-[#08121B]/35 dark:to-[#08121B]/65 pt-12 sm:pt-16 pb-10 sm:pb-12 relative overflow-hidden transition-colors duration-300">
      <div className="absolute top-0 left-1/3 -translate-x-1/2 w-full sm:w-[700px] h-[300px] sm:h-[380px] bg-[#E67A3A]/10 dark:bg-[#E67A3A]/8 blur-[120px] rounded-full pointer-events-none" />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 relative z-10">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-10 sm:gap-12 mb-12 sm:mb-14">
          <div className="col-span-1 md:col-span-2">
            <div className="mb-6"><Logo variant="full" darkText={isLight} /></div>
            <p className="text-slate-600 dark:text-[#F4E8D2]/70 text-sm max-w-sm leading-relaxed mb-8">
              Certified Adventures provides world-class, premium adventure experiences. We turn ordinary trips into extraordinary lifestyle memories.
            </p>
            {hasVisibleFooterSocial && (
              <div className="flex flex-wrap items-center gap-3 sm:gap-4">
                {visSocials.instagram && (
                  <a
                    href={instagramHref || '#contact'}
                    target={instagramHref ? '_blank' : undefined}
                    rel={instagramHref ? 'noopener noreferrer' : undefined}
                    onClick={instagramHref ? undefined : (e) => { e.preventDefault(); onNavigateSection('contact'); }}
                    aria-label="Instagram"
                    className="w-11 h-11 rounded-full bg-white dark:bg-white/[0.06] border border-slate-200 dark:border-white/15 flex items-center justify-center text-slate-700 dark:text-[#F4E8D2] hover:bg-[#E67A3A] hover:text-white hover:border-[#E67A3A] shadow-sm dark:shadow-none transition-colors"
                  >
                    <Instagram className="w-4 h-4" />
                  </a>
                )}
                {visSocials.twitter && (
                  <a
                    href={twitterHref || '#contact'}
                    target={twitterHref ? '_blank' : undefined}
                    rel={twitterHref ? 'noopener noreferrer' : undefined}
                    onClick={twitterHref ? undefined : (e) => { e.preventDefault(); onNavigateSection('contact'); }}
                    aria-label="X (formerly Twitter)"
                    className="group w-11 h-11 rounded-full bg-white dark:bg-white/[0.06] border border-slate-200 dark:border-white/15 flex items-center justify-center text-slate-700 dark:text-[#F4E8D2] hover:bg-[#E67A3A] hover:text-white hover:border-[#E67A3A] shadow-sm dark:shadow-none transition-colors"
                  >
                    <span className="w-4 h-4 inline-flex items-center justify-center overflow-hidden">
                      <img
                        src="/assets/aistudio/image_d8f15e7f.png"
                        alt=""
                        aria-hidden="true"
                        className="w-full h-full object-contain scale-[1.55] mix-blend-multiply opacity-85 dark:invert dark:mix-blend-screen dark:opacity-95 group-hover:invert group-hover:mix-blend-screen group-hover:opacity-100 pointer-events-none select-none transition-opacity"
                      />
                    </span>
                  </a>
                )}
                {visSocials.tiktok && (
                  <a
                    href={tiktokHref || '#contact'}
                    target={tiktokHref ? '_blank' : undefined}
                    rel={tiktokHref ? 'noopener noreferrer' : undefined}
                    onClick={tiktokHref ? undefined : (e) => { e.preventDefault(); onNavigateSection('contact'); }}
                    aria-label="TikTok"
                    className="w-11 h-11 rounded-full bg-white dark:bg-white/[0.06] border border-slate-200 dark:border-white/15 flex items-center justify-center text-slate-700 dark:text-[#F4E8D2] hover:bg-[#E67A3A] hover:text-white hover:border-[#E67A3A] shadow-sm dark:shadow-none transition-colors"
                  >
                    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className="w-4 h-4">
                      <path d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-2.88 2.5 2.89 2.89 0 0 1-2.89-2.89 2.89 2.89 0 0 1 2.89-2.89c.28 0 .54.04.79.1V9.01a6.33 6.33 0 0 0-.79-.05 6.34 6.34 0 0 0-6.34 6.34 6.34 6.34 0 0 0 6.34 6.34 6.34 6.34 0 0 0 6.33-6.34V8.69a8.18 8.18 0 0 0 4.78 1.52V6.76a4.85 4.85 0 0 1-1.01-.07Z" />
                    </svg>
                  </a>
                )}
                {visSocials.youtube && (
                  <a
                    href={youtubeHref || '#contact'}
                    target={youtubeHref ? '_blank' : undefined}
                    rel={youtubeHref ? 'noopener noreferrer' : undefined}
                    onClick={youtubeHref ? undefined : (e) => { e.preventDefault(); onNavigateSection('contact'); }}
                    aria-label="YouTube"
                    className="w-11 h-11 rounded-full bg-white dark:bg-white/[0.06] border border-slate-200 dark:border-white/15 flex items-center justify-center text-slate-700 dark:text-[#F4E8D2] hover:bg-[#E67A3A] hover:text-white hover:border-[#E67A3A] shadow-sm dark:shadow-none transition-colors"
                  >
                    <Youtube className="w-4 h-4" />
                  </a>
                )}
                {visSocials.whatsapp && (
                  <a
                    href={messagesHref || '#contact'}
                    target={messagesHref ? '_blank' : undefined}
                    rel={messagesHref ? 'noopener noreferrer' : undefined}
                    onClick={messagesHref ? undefined : (e) => { e.preventDefault(); onNavigateSection('contact'); }}
                    aria-label="Messages"
                    className="w-11 h-11 rounded-full bg-white dark:bg-white/[0.06] border border-slate-200 dark:border-white/15 flex items-center justify-center text-slate-700 dark:text-[#F4E8D2] hover:bg-[#E67A3A] hover:text-white hover:border-[#E67A3A] shadow-sm dark:shadow-none transition-colors"
                  >
                    <MessageCircle className="w-4 h-4" />
                  </a>
                )}
              </div>
            )}
          </div>

          <div>
            <h4 className="font-['Poppins'] font-bold text-slate-900 dark:text-white uppercase tracking-wider mb-6">Quick Links</h4>
            <ul className="space-y-4">
              {visSections.packages && (
                <li><button onClick={() => onNavigateSection('packages')} className="text-slate-600 dark:text-[#F4E8D2]/70 hover:text-[#E67A3A] dark:hover:text-[#FF9E64] text-sm transition-colors cursor-pointer">Adventures</button></li>
              )}
              {visSections.experiences && (
                <li><button onClick={() => onNavigateSection('experiences')} className="text-slate-600 dark:text-[#F4E8D2]/70 hover:text-[#E67A3A] dark:hover:text-[#FF9E64] text-sm transition-colors cursor-pointer">Experiences</button></li>
              )}
              {visSections.why_choose_us && (
                <li><button onClick={() => onNavigateSection('about')} className="text-slate-600 dark:text-[#F4E8D2]/70 hover:text-[#E67A3A] dark:hover:text-[#FF9E64] text-sm transition-colors cursor-pointer">About Us</button></li>
              )}
              {visSections.contact && (
                <>
                  <li><button onClick={() => onNavigateSection('contact')} className="text-slate-600 dark:text-[#F4E8D2]/70 hover:text-[#E67A3A] dark:hover:text-[#FF9E64] text-sm transition-colors cursor-pointer">Contact</button></li>
                  <li><button onClick={() => onNavigateSection('contact')} className="text-slate-600 dark:text-[#F4E8D2]/70 hover:text-[#E67A3A] dark:hover:text-[#FF9E64] text-sm transition-colors cursor-pointer">Support</button></li>
                </>
              )}
            </ul>
          </div>

          <div>
            <h4 className="font-['Poppins'] font-bold text-slate-900 dark:text-white uppercase tracking-wider mb-6">Legal</h4>
            <ul className="space-y-4">
              <li><a href="#" className="text-slate-600 dark:text-[#F4E8D2]/70 hover:text-[#E67A3A] dark:hover:text-[#FF9E64] text-sm transition-colors">Privacy Policy</a></li>
              <li><a href="#" className="text-slate-600 dark:text-[#F4E8D2]/70 hover:text-[#E67A3A] dark:hover:text-[#FF9E64] text-sm transition-colors">Terms of Service</a></li>
            </ul>
          </div>
        </div>

        <div className="py-8 sm:py-12 text-center mb-8 sm:mb-10">
          <h2 className="font-['Poppins'] font-black text-3xl sm:text-5xl md:text-6xl lg:text-8xl text-slate-900 dark:text-white uppercase tracking-tighter opacity-90 dark:opacity-85">
            WHEREVER YOU ROAM,<br/>
            <span className="text-[#E67A3A] dark:text-[#FF6A00]">I AM CERTIFIED.</span>
          </h2>
        </div>

        <div className="flex flex-col md:flex-row items-center justify-between gap-4 text-center md:text-left">
          <p className="text-slate-500 dark:text-[#F4E8D2]/50 text-xs">
            © {new Date().getFullYear()} Certified Adventures. All rights reserved.
          </p>
          <p className="text-slate-500 dark:text-[#F4E8D2]/50 text-xs flex items-center gap-1">
            Made for Adventurers
          </p>
        </div>
      </div>
    </footer>
  );
};
