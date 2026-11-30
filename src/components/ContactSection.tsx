import React from 'react';
import { Mail, ArrowRight } from 'lucide-react';
import { ContactSectionData } from '../types/cmsBuilder';

interface ContactSectionProps {
  sectionData?: ContactSectionData;
}

export const ContactSection: React.FC<ContactSectionProps> = ({ sectionData }) => {
  const prefix = sectionData?.headingPrefix || 'Stay In The';
  const highlight = sectionData?.headingHighlight || 'Loop';
  const subtitle =
    sectionData?.subtitle ||
    'Subscribe to our newsletter for exclusive drops, early bird tickets, and secret adventure routes.';
  const buttonLabel = sectionData?.buttonLabel || 'Subscribe';

  return (
    <section
      id="contact"
      className="py-12 sm:py-16 lg:py-20 bg-transparent relative overflow-hidden transition-colors duration-300"
    >
      {/* Subtle warm radial aura leading into footer */}
      <div
        aria-hidden="true"
        className="absolute inset-0 pointer-events-none opacity-75 dark:opacity-100 bg-[radial-gradient(ellipse_90%_80%_at_25%_35%,rgba(230,122,58,0.10)_0%,transparent_75%)] dark:bg-[radial-gradient(ellipse_90%_80%_at_25%_35%,rgba(230,122,58,0.12)_0%,rgba(41,73,47,0.10)_45%,transparent_85%)]"
      />

      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 relative z-10">
        <div className="glass-panel rounded-2xl sm:rounded-3xl px-5 py-9 sm:px-12 sm:py-14 text-center">
          <h2 className="font-['Poppins'] font-black text-[clamp(1.75rem,4vw+0.75rem,4rem)] text-slate-900 dark:text-[#F4E8D2] uppercase tracking-tighter leading-none mb-3.5 sm:mb-5">
            {prefix} <span className="text-[#E67A3A] dark:text-[#FF9E64]">{highlight}</span>
          </h2>
          <p className="text-slate-600 dark:text-[#F4E8D2]/75 text-sm sm:text-base md:text-lg font-medium mb-7 sm:mb-10 max-w-2xl mx-auto">
            {subtitle}
          </p>

          <form className="flex flex-col sm:flex-row gap-3 sm:gap-4 max-w-2xl mx-auto" onSubmit={(e) => e.preventDefault()}>
            <div className="relative flex-1">
              <Mail className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-400 dark:text-[#F4E8D2]/50 pointer-events-none z-10" />
              <input
                type="email"
                placeholder="Enter your email"
                className="glass-input w-full text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-white/45 rounded-xl py-3.5 sm:py-4 pl-12 pr-4 font-['Poppins'] font-semibold text-sm sm:text-base"
              />
            </div>
            <button
              type="submit"
              className="px-6 py-3.5 sm:px-8 sm:py-4 rounded-xl font-bold text-xs sm:text-sm uppercase tracking-wider bg-gradient-to-r from-[#E67A3A] to-[#FF6A00] hover:from-[#FF6A00] hover:to-[#ff8524] text-white border border-white/20 transition-all duration-300 shadow-lg shadow-[#E67A3A]/25 flex items-center justify-center gap-2 shrink-0 cursor-pointer"
            >
              <span>{buttonLabel}</span>
              <ArrowRight className="w-4 h-4 sm:w-5 sm:h-5" />
            </button>
          </form>
        </div>
      </div>
    </section>
  );
};
