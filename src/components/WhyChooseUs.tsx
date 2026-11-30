import React from 'react';
import {
  Award,
  BadgeCheck,
  HeartHandshake,
  Clock,
  Compass,
  Shield,
  ArrowRight,
} from 'lucide-react';
import { motion } from 'motion/react';
import {
  useWhyChooseUs,
  useAboutTheme,
  parseExperiencesGlassConfig,
  computeExperiencesGlassStyles,
} from '../hooks/useSupabaseData';
import { useTheme } from '../contexts/ThemeContext';

const IconMap = [Award, BadgeCheck, HeartHandshake, Clock, Compass, Shield];

const DEFAULT_REASONS = [
  {
    title: 'Proven Travel Experience',
    desc: 'Curated Kenya safaris, road trips, and getaways led by seasoned explorers.',
  },
  {
    title: 'Affordable Solutions',
    desc: 'Transparent, value-packed group and private packages with no hidden fees.',
  },
  {
    title: 'Strong Support',
    desc: 'Dedicated trip coordinators supporting you from booking to return.',
  },
  {
    title: 'On-Time Delivery',
    desc: 'Punctual departures in clean, comfortable, adventure-ready vehicles.',
  },
];

function getOrbitalOffsetClass(idx: number, total: number): string {
  if (total === 3) {
    const offsets3 = ['md:ml-2 lg:ml-6', 'md:ml-14 lg:ml-24', 'md:ml-4 lg:ml-8'];
    return offsets3[idx] ?? 'md:ml-4';
  }
  if (total === 4) {
    const offsets4 = [
      'md:ml-0 lg:ml-2',
      'md:ml-12 lg:ml-20',
      'md:ml-16 lg:ml-28',
      'md:ml-6 lg:ml-12',
    ];
    return offsets4[idx] ?? 'md:ml-4';
  }
  const wave = ['md:ml-0 lg:ml-2', 'md:ml-10 lg:ml-16', 'md:ml-16 lg:ml-24', 'md:ml-10 lg:ml-16', 'md:ml-2 lg:ml-4'];
  return wave[idx % wave.length];
}

interface WhyChooseUsProps {
  sectionData?: Record<string, any>;
  editor?: {
    activePart?: string | null;
    onSelectPart?: (part: string) => void;
    onUpdateData?: (updates: Record<string, any>) => void;
    onOpenPhotoPicker?: (slot: 1 | 2 | 3) => void;
  };
}

export const WhyChooseUs: React.FC<WhyChooseUsProps> = ({ sectionData }) => {
  const { data: whyData } = useWhyChooseUs();
  const { data: aboutTheme } = useAboutTheme();
  const { isDark } = useTheme();

  const glassConfig = parseExperiencesGlassConfig(aboutTheme);
  const glassStyles = computeExperiencesGlassStyles(glassConfig, isDark);

  const rawTitle = (sectionData?.title || whyData?.title || '').trim();
  const isStandardWhyTitle =
    !rawTitle || /^why\s+choose\s+us\??$/i.test(rawTitle);

  const subtitle =
    (sectionData?.subtitle || whyData?.subtitle || '').trim() ||
    'Travel in comfort and style with thoughtfully planned road trips, luxury transfers, and signature group adventures.';

  const reasons: Array<{ title: string; desc?: string }> =
    Array.isArray(whyData?.list) && whyData.list.length > 0
      ? whyData.list
      : DEFAULT_REASONS;

  const handleExploreClick = () => {
    const target =
      document.getElementById('packages') ||
      document.getElementById('experiences') ||
      document.getElementById('contact');
    if (target) {
      target.scrollIntoView({ behavior: 'smooth' });
    }
  };

  return (
    <section
      id="about"
      className="py-12 sm:py-16 lg:py-20 bg-transparent relative overflow-hidden transition-colors duration-300 font-['Poppins']"
    >
      {/* Subtle atmospheric accent glow */}
      <div className="absolute inset-0 pointer-events-none z-0 overflow-hidden">
        <div className="absolute -top-24 right-0 w-96 h-96 rounded-full bg-[#E67A3A]/10 dark:bg-[#E67A3A]/8 blur-[130px]" />
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 relative z-10">
        {/* Main Concentric Orbital Frosted Glass Showcase Card */}
        <div
          style={glassStyles.cardStyle}
          className="relative rounded-[2rem] sm:rounded-[2.75rem] overflow-hidden border transition-all duration-300"
        >
          {/* Desktop & Tablet Concentric Arc Geometry (Left-Anchored Hub + Orbital Rings) */}
          <div
            aria-hidden="true"
            className="hidden md:block pointer-events-none absolute inset-0 overflow-hidden"
          >
            {/* Outer Thin Orbit Wire */}
            <div className="absolute top-1/2 -left-[195px] lg:-left-[165px] -translate-y-1/2 w-[590px] h-[590px] lg:w-[700px] lg:h-[700px] rounded-full border-[2px] border-slate-900/15 dark:border-white/20" />

            {/* Middle Accent Crescent Band */}
            <div className="absolute top-1/2 -left-[220px] lg:-left-[190px] -translate-y-1/2 w-[540px] h-[540px] lg:w-[645px] lg:h-[645px] rounded-full bg-gradient-to-br from-[#E67A3A]/35 via-slate-900/80 to-[#08121B]/90 dark:from-[#E67A3A]/30 dark:via-white/10 dark:to-black/75 backdrop-blur-sm border border-white/25 shadow-[0_0_60px_rgba(230,122,58,0.18)]" />

            {/* Inner Frosted Left Hub */}
            <div
              style={{
                backdropFilter: glassStyles.cardStyle.backdropFilter,
                WebkitBackdropFilter: glassStyles.cardStyle.WebkitBackdropFilter,
              }}
              className="absolute top-1/2 -left-[235px] lg:-left-[205px] -translate-y-1/2 w-[455px] h-[455px] lg:w-[545px] lg:h-[545px] rounded-full bg-white/88 dark:bg-[#08121B]/86 border border-slate-900/12 dark:border-white/20 shadow-[16px_0_48px_rgba(0,0,0,0.14)] dark:shadow-[18px_0_52px_rgba(0,0,0,0.55)]"
            />
          </div>

          {/* Responsive Content Grid */}
          <div className="relative z-10 flex flex-col md:flex-row items-stretch md:items-center md:min-h-[540px] lg:min-h-[600px]">
            {/* Left Hub Content: Headline, Description & CTA */}
            <motion.div
              initial={{ opacity: 0, x: -20 }}
              whileInView={{ opacity: 1, x: 0 }}
              viewport={{ once: true }}
              transition={{ duration: 0.65 }}
              className="w-full md:w-[39%] lg:w-[38%] px-6 pt-8 pb-8 sm:px-10 md:py-12 md:pl-8 lg:pl-12 md:pr-6 flex flex-col items-center md:items-start text-center md:text-left shrink-0 bg-white/65 dark:bg-[#08121B]/65 backdrop-blur-md md:backdrop-blur-none md:bg-transparent dark:md:bg-transparent rounded-b-[2rem] md:rounded-none shadow-[0_12px_28px_rgba(0,0,0,0.06)] md:shadow-none"
            >
              {isStandardWhyTitle ? (
                <h2 className="font-['Poppins'] text-slate-900 dark:text-[#F4E8D2] tracking-tight leading-[1.06] mb-3.5 sm:mb-4">
                  <span className="block font-normal text-3xl sm:text-4xl lg:text-[3rem]">
                    Why
                  </span>
                  <span className="block font-medium text-3xl sm:text-4xl lg:text-[3rem]">
                    Choose
                  </span>
                  <span className="block font-extrabold text-3xl sm:text-4xl lg:text-[3.15rem] text-gradient-orange">
                    Us?
                  </span>
                </h2>
              ) : (
                <h2 className="font-['Poppins'] font-extrabold text-3xl sm:text-4xl lg:text-[2.85rem] text-slate-900 dark:text-[#F4E8D2] tracking-tight leading-[1.1] mb-3.5 sm:mb-4 max-w-[270px]">
                  {rawTitle}
                </h2>
              )}

              <p
                style={{ color: glassStyles.descriptionColor }}
                className="text-xs sm:text-sm lg:text-[15px] leading-relaxed max-w-[280px] md:max-w-[240px] lg:max-w-[275px] mb-5 sm:mb-7 font-medium"
              >
                {subtitle}
              </p>

              <button
                type="button"
                onClick={handleExploreClick}
                className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2.5 sm:px-6 sm:py-3 rounded-xl bg-gradient-to-r from-[#E67A3A] to-[#FF6A00] hover:from-[#FF6A00] hover:to-[#ff8524] border border-white/25 text-white font-['Poppins'] font-bold text-xs sm:text-[13px] uppercase tracking-wider shadow-lg shadow-[#E67A3A]/25 hover:-translate-y-0.5 transition-all duration-300 cursor-pointer"
              >
                <span>Travel With Us</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </motion.div>

            {/* Right Orbital Curve: Radiating Medallion + Frosted Glass Pill Reasons */}
            <div className="flex-1 px-4 pt-8 pb-8 sm:px-8 md:py-10 md:pl-4 md:pr-8 lg:pr-12 flex flex-col justify-center gap-3.5 sm:gap-4 md:gap-5 lg:gap-6">
              {reasons.map((reason, idx) => {
                const Icon = IconMap[idx % IconMap.length];
                const offsetCls = getOrbitalOffsetClass(idx, reasons.length);
                return (
                  <motion.div
                    key={idx}
                    initial={{ opacity: 0, x: 24 }}
                    whileInView={{ opacity: 1, x: 0 }}
                    viewport={{ once: true }}
                    transition={{ duration: 0.5, delay: idx * 0.08 }}
                    className={`group flex items-center w-full max-w-[440px] mx-auto md:mx-0 ${offsetCls}`}
                  >
                    {/* Circular Brand Medallion */}
                    <div className="relative z-10 w-13 h-13 sm:w-14 sm:h-14 lg:w-16 lg:h-16 rounded-full bg-gradient-to-br from-[#E67A3A] to-[#FF6A00] border-[3px] border-white dark:border-[#08121B] shadow-[0_8px_22px_rgba(230,122,58,0.32)] flex items-center justify-center shrink-0 group-hover:scale-105 transition-all duration-300">
                      <Icon className="w-5 h-5 sm:w-6 sm:h-6 lg:w-7 lg:h-7 text-white transition-transform duration-300" />
                    </div>

                    {/* Attached Dynamic Frosted Glass Reason Card */}
                    <div
                      style={glassStyles.cardStyle}
                      className="-ml-5 sm:-ml-6 pl-8 sm:pl-9 pr-5 sm:pr-7 py-3 sm:py-3.5 rounded-r-full rounded-l-2xl border flex-1 min-w-0 group-hover:translate-x-1 transition-all duration-300"
                    >
                      <h4 className="font-['Poppins'] font-bold text-slate-900 dark:text-white text-[13.5px] sm:text-[15px] lg:text-base leading-tight">
                        {reason.title}
                      </h4>
                      {reason.desc && (
                        <p
                          style={{ color: glassStyles.descriptionColor }}
                          className="text-[11.5px] sm:text-xs leading-snug mt-0.5 line-clamp-2 font-medium"
                        >
                          {reason.desc}
                        </p>
                      )}
                    </div>
                  </motion.div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
