import React, { useState, useEffect } from 'react';
import { Calendar, MapPin, Users, ArrowRight, Ban } from 'lucide-react';
import { motion } from 'motion/react';
import {
  useEvents,
  useEventsTheme,
  parseExperiencesGlassConfig,
  computeExperiencesGlassStyles,
} from '../hooks/useSupabaseData';
import { useTheme } from '../contexts/ThemeContext';

const EventCountdown: React.FC<{ targetDate: string; isSoldOut?: boolean }> = ({ targetDate, isSoldOut = false }) => {
  const [timeLeft, setTimeLeft] = useState({ days: 0, hours: 0, minutes: 0 });
  const [expired, setExpired] = useState(() => isSoldOut || +new Date(targetDate) <= +new Date());

  useEffect(() => {
    const calculateTimeLeft = () => {
      const difference = +new Date(targetDate) - +new Date();
      if (difference > 0 && !isSoldOut) {
        setExpired(false);
        setTimeLeft({
          days: Math.floor(difference / (1000 * 60 * 60 * 24)),
          hours: Math.floor((difference / (1000 * 60 * 60)) % 24),
          minutes: Math.floor((difference / 1000 / 60) % 60)
        });
      } else {
        setExpired(true);
        setTimeLeft({ days: 0, hours: 0, minutes: 0 });
      }
    };
    calculateTimeLeft();
    const timer = setInterval(calculateTimeLeft, 60000);
    return () => clearInterval(timer);
  }, [targetDate, isSoldOut]);

  if (expired) {
    return (
      <div className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-red-500/12 dark:bg-red-500/15 border border-red-400/35 dark:border-red-500/35 backdrop-blur-sm">
        <Ban className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0" />
        <span className="font-['Poppins'] font-black text-sm uppercase tracking-widest text-red-600 dark:text-red-400">
          Sold Out
        </span>
      </div>
    );
  }

  return (
    <div className="inline-flex items-start gap-3 sm:gap-4 tabular-nums">
      <div className="flex flex-col items-start min-w-[34px]">
        <span className="font-['Poppins'] font-black text-2xl sm:text-[1.65rem] text-slate-900 dark:text-white leading-none">
          {String(timeLeft.days).padStart(2, '0')}
        </span>
        <span className="text-[10px] text-slate-500 dark:text-white/45 uppercase tracking-[0.14em] mt-1.5 font-bold">
          Days
        </span>
      </div>
      <span className="text-slate-400 dark:text-white/30 font-semibold text-lg leading-none mt-0.5 select-none" aria-hidden="true">
        :
      </span>
      <div className="flex flex-col items-start min-w-[34px]">
        <span className="font-['Poppins'] font-black text-2xl sm:text-[1.65rem] text-slate-900 dark:text-white leading-none">
          {String(timeLeft.hours).padStart(2, '0')}
        </span>
        <span className="text-[10px] text-slate-500 dark:text-white/45 uppercase tracking-[0.14em] mt-1.5 font-bold">
          Hrs
        </span>
      </div>
      <span className="text-slate-400 dark:text-white/30 font-semibold text-lg leading-none mt-0.5 select-none" aria-hidden="true">
        :
      </span>
      <div className="flex flex-col items-start min-w-[34px]">
        <span className="font-['Poppins'] font-black text-2xl sm:text-[1.65rem] text-[#FF6A00] leading-none">
          {String(timeLeft.minutes).padStart(2, '0')}
        </span>
        <span className="text-[10px] text-[#FF6A00] uppercase tracking-[0.14em] mt-1.5 font-bold">
          Min
        </span>
      </div>
    </div>
  );
};

interface UpcomingEventsProps {
  onOpenBookingModal?: (destination: string, packageTitle: string, eventId?: string) => void;
}

export const UpcomingEvents: React.FC<UpcomingEventsProps> = ({ onOpenBookingModal }) => {
  const { data: dbEvents, isLoading } = useEvents();
  const { data: eventsTheme } = useEventsTheme();
  const { isDark } = useTheme();
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const interval = setInterval(() => setNow(Date.now()), 60000);
    return () => clearInterval(interval);
  }, []);

  const glassConfig = parseExperiencesGlassConfig(eventsTheme);
  const glassStyles = computeExperiencesGlassStyles(glassConfig, isDark);

  if (isLoading) {
    return (
      <section id="events" className="py-12 sm:py-16 lg:py-20 bg-transparent relative flex justify-center transition-colors duration-300">
        <div className="w-12 h-12 border-4 border-[#E67A3A] border-t-transparent rounded-full animate-spin"></div>
      </section>
    );
  }

  const events = dbEvents || [];

  if (events.length === 0) return null;

  const firstUpcomingEvent = events.find((e: any) => {
    const t = e.event_date ? new Date(e.event_date).getTime() : NaN;
    const isOutdated = !Number.isNaN(t) && t <= now;
    return !isOutdated && e.status?.toLowerCase() !== 'sold out' && e.total_capacity !== 0;
  }) || events[0];

  return (
    <section
      id="events"
      className="py-12 sm:py-16 lg:py-20 bg-transparent relative transition-colors duration-300 overflow-hidden font-['Poppins']"
    >
      {/* Subtle atmospheric accent glow */}
      <div className="absolute inset-0 pointer-events-none z-0 overflow-hidden">
        <div className="absolute -top-24 left-1/2 -translate-x-1/2 w-full sm:w-[860px] h-[340px] sm:h-[440px] bg-[#E67A3A]/10 dark:bg-[#E67A3A]/8 blur-[120px] rounded-full" />
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 relative z-10">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between mb-8 sm:mb-12 gap-4 sm:gap-6">
          <div className="max-w-2xl min-w-0">
            <h2
              style={{ textWrap: 'balance' }}
              className="font-['Poppins'] font-black text-[clamp(1.75rem,4vw+0.75rem,3.75rem)] text-slate-900 dark:text-[#F4E8D2] uppercase tracking-tight leading-none mb-2.5 sm:mb-3"
            >
              Live <span className="text-gradient-orange">Events</span>
            </h2>
            <p className="text-slate-700 dark:text-[#F4E8D2]/85 text-sm sm:text-base lg:text-lg font-medium">
              Join our exclusive upcoming adventures. Secure your spot before they sell out.
            </p>
          </div>
          <button
            type="button"
            onClick={() =>
              onOpenBookingModal?.(
                firstUpcomingEvent?.location || 'Upcoming Events',
                firstUpcomingEvent?.title || 'Live Event',
                firstUpcomingEvent?.id
              )
            }
            style={glassStyles.cardStyle}
            className="self-start sm:self-auto min-h-[44px] px-5 py-2.5 rounded-xl border inline-flex items-center gap-2 text-xs sm:text-sm text-slate-900 dark:text-white hover:border-[#E67A3A]/60 font-bold uppercase tracking-wider transition-all whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span>View All Events</span>
            <ArrowRight className="w-4 h-4 text-[#E67A3A]" />
          </button>
        </div>

        <div className="flex flex-col gap-5 sm:gap-6 lg:gap-7">
          {events.map((evt: any, idx: number) => {
            const eventTime = evt.event_date ? new Date(evt.event_date).getTime() : NaN;
            const isOutdated = !Number.isNaN(eventTime) && eventTime <= now;
            const isSoldOut = isOutdated || evt.status?.toLowerCase() === 'sold out' || evt.total_capacity === 0;

            return (
              <motion.div
                key={evt.id}
                initial={{ opacity: 0, y: 24 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ duration: 0.5, delay: idx * 0.08 }}
                style={glassStyles.cardStyle}
                className={`flex flex-col lg:flex-row lg:items-stretch gap-5 lg:gap-7 border p-4 sm:p-5 lg:p-6 rounded-2xl sm:rounded-3xl transition-all duration-300 group ${
                  isSoldOut
                    ? 'opacity-90'
                    : 'hover:-translate-y-0.5 hover:border-[#E67A3A]/60'
                }`}
              >
                <div className="w-full lg:w-[360px] xl:w-[410px] aspect-[16/10] lg:aspect-auto lg:min-h-[260px] rounded-xl sm:rounded-2xl overflow-hidden relative shrink-0 bg-[#08121B] ring-1 ring-black/15 dark:ring-white/15">
                  {evt.image_url ? (
                    <img
                      loading="lazy"
                      src={evt.image_url}
                      alt={evt.title}
                      referrerPolicy="no-referrer"
                      className={`w-full h-full object-cover transition-transform duration-700 ${
                        isSoldOut
                          ? 'grayscale-[55%] brightness-75'
                          : 'group-hover:scale-105 filter brightness-95 dark:brightness-90'
                      }`}
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-[#08121B] via-[#102436] to-[#1a110a] text-[#FF9E64]/60">
                      <Calendar className="w-14 h-14" />
                    </div>
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-black/45 via-transparent to-black/15 pointer-events-none" />
                  <div
                    className={`absolute top-3 left-3 sm:top-3.5 sm:left-3.5 px-3 py-1 text-[11px] font-black uppercase tracking-widest rounded-xl shadow-md border border-white/25 backdrop-blur-md ${
                      isSoldOut
                        ? 'bg-red-600/90 text-white'
                        : 'bg-black/55 text-white'
                    }`}
                  >
                    {isSoldOut ? 'Sold Out' : (evt.status || 'Upcoming')}
                  </div>
                </div>

                <div className="flex-1 min-w-0 flex flex-col justify-center lg:px-3 py-1">
                  <div className="min-w-0 mb-5 sm:mb-6">
                    <h3
                      style={{ textWrap: 'balance' }}
                      className={`font-['Poppins'] font-black text-2xl sm:text-[1.85rem] uppercase tracking-tight leading-tight transition-colors ${
                        isSoldOut
                          ? 'text-slate-500 dark:text-[#F4E8D2]/60'
                          : 'text-slate-900 dark:text-white group-hover:text-[#FF6A00]'
                      }`}
                    >
                      {evt.title}
                    </h3>
                    {evt.description && (
                      <p
                        style={{ color: glassStyles.descriptionColor }}
                        className="mt-2 text-xs sm:text-sm leading-relaxed line-clamp-2 font-['Inter',sans-serif]"
                      >
                        {evt.description}
                      </p>
                    )}
                  </div>

                  <div
                    style={{ borderColor: glassStyles.dividerColor }}
                    className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-4 sm:gap-y-5 pb-6 sm:pb-7 border-b"
                  >
                    <div className="flex items-center gap-3.5 min-w-0 text-slate-800 dark:text-[#F4E8D2]">
                      <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-slate-900/[0.06] dark:bg-white/[0.07] border border-slate-900/10 dark:border-white/10 flex items-center justify-center shrink-0">
                        <Calendar className="w-[17px] h-[17px] text-[#FF6A00]" aria-hidden="true" />
                      </div>
                      <div className="min-w-0">
                        <div
                          style={{ color: glassStyles.descriptionColor }}
                          className="text-[10px] sm:text-[11px] uppercase tracking-[0.12em] font-bold leading-tight"
                        >
                          Date
                        </div>
                        <div className="font-bold text-sm sm:text-[15px] text-slate-900 dark:text-white truncate mt-0.5 tabular-nums">
                          {new Date(evt.event_date).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-3.5 min-w-0 text-slate-800 dark:text-[#F4E8D2]">
                      <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-slate-900/[0.06] dark:bg-white/[0.07] border border-slate-900/10 dark:border-white/10 flex items-center justify-center shrink-0">
                        <MapPin className="w-[17px] h-[17px] text-[#FF6A00]" aria-hidden="true" />
                      </div>
                      <div className="min-w-0">
                        <div
                          style={{ color: glassStyles.descriptionColor }}
                          className="text-[10px] sm:text-[11px] uppercase tracking-[0.12em] font-bold leading-tight"
                        >
                          Location
                        </div>
                        <div className="font-bold text-sm sm:text-[15px] text-slate-900 dark:text-white truncate mt-0.5">
                          {evt.location}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-3.5 min-w-0 text-slate-800 dark:text-[#F4E8D2]">
                      <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-slate-900/[0.06] dark:bg-white/[0.07] border border-slate-900/10 dark:border-white/10 flex items-center justify-center shrink-0">
                        <Users className="w-[17px] h-[17px] text-[#FF6A00]" aria-hidden="true" />
                      </div>
                      <div className="min-w-0">
                        <div
                          style={{ color: glassStyles.descriptionColor }}
                          className="text-[10px] sm:text-[11px] uppercase tracking-[0.12em] font-bold leading-tight"
                        >
                          Availability
                        </div>
                        <div className={`font-bold text-sm sm:text-[15px] truncate mt-0.5 ${isSoldOut ? 'text-red-600 dark:text-red-400 uppercase tracking-wider' : 'text-slate-900 dark:text-white'}`}>
                          {isSoldOut ? 'Sold Out' : `${evt.total_capacity ?? 'Open'} ${evt.total_capacity ? 'Seats' : ''}`.trim()}
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="pt-6 flex flex-col sm:flex-row sm:items-center justify-between gap-5">
                    <EventCountdown targetDate={evt.event_date} isSoldOut={isSoldOut} />

                    {isSoldOut ? (
                      <button
                        type="button"
                        disabled
                        aria-disabled="true"
                        className="w-full sm:w-auto min-h-[48px] px-7 py-3 rounded-xl font-bold text-xs sm:text-sm uppercase tracking-wider text-slate-500 dark:text-white/40 bg-slate-200/75 dark:bg-white/[0.06] border border-slate-300/70 dark:border-white/10 flex items-center justify-center gap-2 cursor-not-allowed select-none shrink-0"
                      >
                        <Ban className="w-4 h-4" />
                        <span>Sold Out</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          if (onOpenBookingModal) {
                            onOpenBookingModal(evt.location || 'Event Venue', evt.title, evt.id);
                          }
                        }}
                        className="group/btn relative overflow-hidden w-full sm:w-auto min-h-[48px] px-7 py-3 rounded-xl font-bold text-xs sm:text-sm uppercase tracking-[0.06em] bg-[#FF6A00] hover:bg-[#ff7e24] text-[#08121B] shadow-[0_8px_26px_rgba(255,106,0,0.35)] hover:shadow-[0_10px_32px_rgba(255,106,0,0.5)] transition-all duration-300 flex items-center justify-center gap-2.5 hover:-translate-y-0.5 active:translate-y-0 cursor-pointer shrink-0 whitespace-nowrap"
                      >
                        <span className="pointer-events-none absolute inset-0 -translate-x-full group-hover/btn:translate-x-full transition-transform duration-700 bg-gradient-to-r from-transparent via-white/25 to-transparent" />
                        <span className="relative z-10">Book Ticket</span>
                        <ArrowRight className="relative z-10 w-4 h-4 sm:w-[18px] sm:h-[18px] transition-transform duration-300 group-hover/btn:translate-x-1" />
                      </button>
                    )}
                  </div>
                </div>
              </motion.div>
            );
          })}
        </div>
      </div>
    </section>
  );
};
