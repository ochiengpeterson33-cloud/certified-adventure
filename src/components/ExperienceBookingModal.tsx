import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  X,
  CheckCircle2,
  Calendar,
  MapPin,
  Users,
  Minus,
  Plus,
  Bus,
  Map,
  Heart,
  Compass,
  Car,
  AlertTriangle,
  ArrowRight,
  Clock,
  Check,
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import confetti from 'canvas-confetti';
import { supabase } from '../lib/supabase';
import { resolveVerifiedBookingUser } from '../lib/bookingUser';
import { useAuth } from '../contexts/AuthContext';
import { useHomepageExperiences } from '../hooks/useSupabaseData';
import {
  findExperienceCatalogEntry,
  type ExperienceCatalogId,
} from '../data/experiencesCatalog';

export interface ExperienceBookingRequest {
  id?: string;
  title?: string;
  location?: string;
  imageUrl?: string;
  videoUrl?: string;
}

interface ExperienceBookingModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialExperience?: ExperienceBookingRequest | null;
}

const EXPERIENCE_ICON_MAP: Record<
  ExperienceCatalogId,
  React.ComponentType<{ className?: string }>
> = {
  nganya: Bus,
  roadtrips: Map,
  weddings: Heart,
  safari: Compass,
  coaster: Users,
  private: Car,
};

function toReadableError(err: unknown, fallback: string): string {
  if (!err) return fallback;
  if (typeof err === 'string') return err;
  if (typeof err === 'object' && 'message' in err && typeof (err as any).message === 'string') {
    return (err as any).message || fallback;
  }
  return fallback;
}

function getTodayIso(): string {
  return new Date().toISOString().split('T')[0];
}

export const ExperienceBookingModal: React.FC<ExperienceBookingModalProps> = ({
  isOpen,
  onClose,
  initialExperience,
}) => {
  const { user, profile } = useAuth();
  const { data: dynamicImages } = useHomepageExperiences();

  const activeEntry = useMemo(
    () =>
      findExperienceCatalogEntry(
        initialExperience?.id || initialExperience?.title
      ),
    [initialExperience?.id, initialExperience?.title]
  );

  const activeImageUrl =
    initialExperience?.imageUrl || dynamicImages?.[activeEntry.id] || '';
  const activeVideoUrl =
    initialExperience?.videoUrl || dynamicImages?.[`${activeEntry.id}_video`] || '';

  const [selectedOptionId, setSelectedOptionId] = useState<string>(
    activeEntry.packageOptions[0].id
  );
  const [selectedDuration, setSelectedDuration] = useState<string>(
    activeEntry.durationChoices[0]
  );
  const [routeLocation, setRouteLocation] = useState<string>(
    initialExperience?.location || activeEntry.defaultLocation
  );
  const [travelDate, setTravelDate] = useState<string>(() => getTodayIso());
  const [guests, setGuests] = useState<number>(activeEntry.defaultGuests);
  const [notes, setNotes] = useState<string>('');
  const [imageFailed, setImageFailed] = useState<boolean>(false);

  const [fullName, setFullName] = useState<string>('');
  const [email, setEmail] = useState<string>('');
  const [phone, setPhone] = useState<string>('');

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [confirmedSummary, setConfirmedSummary] = useState<{
    experienceTitle: string;
    optionLabel: string;
    duration: string;
    location: string;
    date: string;
    guests: number;
    customerName: string;
    customerEmail: string;
    customerPhone: string;
    bookingMode: 'account' | 'guest';
  } | null>(null);

  // Sync modal state whenever opened or clicked experience changes
  useEffect(() => {
    if (!isOpen) return;
    setSelectedOptionId(activeEntry.packageOptions[0].id);
    setSelectedDuration(activeEntry.durationChoices[0]);
    setRouteLocation(initialExperience?.location || activeEntry.defaultLocation);
    setTravelDate(getTodayIso());
    setGuests(activeEntry.defaultGuests);
    setNotes('');
    setErrorMsg('');
    setImageFailed(false);
    setConfirmedSummary(null);
  }, [isOpen, activeEntry, initialExperience?.location]);

  // Autofill contact fields from authenticated user/profile
  useEffect(() => {
    if (!isOpen) return;
    const meta = (user?.user_metadata || {}) as Record<string, any>;
    const derivedName =
      profile?.full_name ||
      `${profile?.first_name || ''} ${profile?.last_name || ''}`.trim() ||
      meta.full_name ||
      `${meta.first_name || ''} ${meta.last_name || ''}`.trim() ||
      '';
    const derivedEmail = user?.email || profile?.email || '';
    const derivedPhone = profile?.phone || meta.phone || '';

    if (derivedName) setFullName((prev) => prev || derivedName);
    if (derivedEmail) setEmail((prev) => prev || derivedEmail);
    if (derivedPhone) setPhone((prev) => prev || derivedPhone);
  }, [isOpen, user, profile]);

  // Body scroll lock & Escape key handler
  useEffect(() => {
    if (!isOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onClose]);

  const selectedOption = useMemo(
    () =>
      activeEntry.packageOptions.find((o) => o.id === selectedOptionId) ||
      activeEntry.packageOptions[0],
    [activeEntry, selectedOptionId]
  );

  const ActiveIcon = EXPERIENCE_ICON_MAP[activeEntry.id] || Compass;

  const handleGuestsChange = (nextVal: number) => {
    const clamped = Math.max(1, Math.min(200, Math.floor(nextVal || 1)));
    setGuests(clamped);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    const cleanName = fullName.trim();
    const cleanEmail = email.trim().toLowerCase();
    const cleanPhone = phone.trim();
    const cleanLocation = routeLocation.trim() || activeEntry.defaultLocation;
    const cleanNotes = notes.trim();
    const cleanDate = travelDate || getTodayIso();

    if (cleanName.length < 2) {
      setErrorMsg('Please enter your full name so our team can address your reservation.');
      return;
    }
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setErrorMsg('Please enter a valid email address for your itinerary & confirmation.');
      return;
    }
    if (cleanPhone.replace(/\D/g, '').length < 6) {
      setErrorMsg('Please enter a valid phone or WhatsApp number (at least 6 digits).');
      return;
    }

    setIsSubmitting(true);
    try {
      const authResolution = await resolveVerifiedBookingUser({
        expectedUserId: user?.id || null,
        profileHints: {
          fullName: cleanName,
          email: cleanEmail,
          phone: cleanPhone,
        },
      });

      if (authResolution.status === 'profile_missing') {
        setErrorMsg(
          'We could not verify your customer profile yet. Please sign out and sign in again, or try submitting once more.'
        );
        return;
      }

      const effectiveUserId =
        authResolution.status === 'authenticated' ? authResolution.userId : null;

      const nameParts = cleanName.split(/\s+/);
      const firstName = nameParts[0] || 'Traveler';
      const lastName =
        nameParts.length > 1 ? nameParts.slice(1).join(' ') : 'Guest';

      const structuredNotes = [
        `Booking Type: Experience Reservation`,
        `Experience: ${activeEntry.title}`,
        `Option: ${selectedOption.label}`,
        `Duration: ${selectedDuration}`,
        `Pickup / Route: ${cleanLocation}`,
        cleanNotes ? `Notes: ${cleanNotes}` : null,
      ]
        .filter(Boolean)
        .join(' | ');

      const { error } = await supabase.from('bookings').insert({
        user_id: effectiveUserId,
        first_name: firstName,
        last_name: lastName,
        email: cleanEmail,
        phone: cleanPhone,
        date: cleanDate,
        guests,
        notes: structuredNotes,
        event_id: null,
      });

      if (error) {
        throw error;
      }

      setConfirmedSummary({
        experienceTitle: activeEntry.title,
        optionLabel: selectedOption.label,
        duration: selectedDuration,
        location: cleanLocation,
        date: cleanDate,
        guests,
        customerName: cleanName,
        customerEmail: cleanEmail,
        customerPhone: cleanPhone,
        bookingMode: effectiveUserId ? 'account' : 'guest',
      });

      try {
        confetti({
          particleCount: 70,
          spread: 60,
          origin: { y: 0.55 },
        });
      } catch {
        // ignore non-critical confetti failures
      }
    } catch (err) {
      console.error('[ExperienceBookingModal] Reservation failed:', err);
      setErrorMsg(
        `Reservation could not be completed: ${toReadableError(
          err,
          'Temporary connection issue. Your details are preserved — please try again.'
        )}`
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  if (typeof document === 'undefined') return null;

  return createPortal(
    <AnimatePresence>
      {isOpen && (
        <motion.div
          role="dialog"
          aria-modal="true"
          aria-labelledby="experience-booking-title"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          className="fixed inset-0 z-[100] h-[100dvh] w-full overflow-y-auto overflow-x-hidden overscroll-contain bg-[#F7F6F3] dark:bg-[#070B10] text-slate-900 dark:text-[#F4E8D2]"
        >
          <div
            className="relative w-full max-w-6xl mx-auto min-h-[100dvh] flex flex-col px-[clamp(14px,3.5vw,40px)]"
            style={{
              paddingTop: 'calc(env(safe-area-inset-top) + 18px)',
              paddingBottom: 'calc(env(safe-area-inset-bottom) + 32px)',
            }}
          >
            {/* Header */}
            <header className="flex items-start justify-between gap-4 pb-5 mb-6 border-b border-black/10 dark:border-white/10">
              <div className="min-w-0">
                <div className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#D85A17] dark:text-[#FF9E64] flex flex-wrap items-center gap-x-2 gap-y-0.5">
                  <span>Custom Experience Reservation</span>
                  <span aria-hidden="true">·</span>
                  <span>{activeEntry.tag}</span>
                </div>
                <h2
                  id="experience-booking-title"
                  style={{
                    fontSize: 'clamp(1.4rem, 3.2vw, 2.25rem)',
                    textWrap: 'balance',
                  }}
                  className="font-['Poppins'] font-black text-slate-950 dark:text-white tracking-tight mt-1 leading-tight"
                >
                  {confirmedSummary ? 'Experience Request Confirmed' : activeEntry.title}
                </h2>
              </div>

              <button
                type="button"
                onClick={onClose}
                aria-label="Close experience reservation"
                className="shrink-0 min-w-[44px] min-h-[44px] w-11 h-11 rounded-full bg-black/[0.06] dark:bg-white/[0.08] text-slate-800 dark:text-white hover:bg-black hover:text-white dark:hover:bg-white dark:hover:text-black flex items-center justify-center transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </header>

            {confirmedSummary ? (
              /* Confirmation State */
              <div className="w-full max-w-2xl mx-auto my-auto py-4 sm:py-8 space-y-6">
                <div className="flex items-center gap-4">
                  <div className="w-14 h-14 rounded-2xl bg-[#FF6A00]/15 text-[#FF6A00] flex items-center justify-center shrink-0">
                    <CheckCircle2 className="w-8 h-8" />
                  </div>
                  <div>
                    <h3 className="font-['Poppins'] font-black text-xl sm:text-2xl text-slate-950 dark:text-white">
                      We have received your experience booking
                    </h3>
                    <p className="text-sm text-slate-600 dark:text-white/75 mt-1">
                      Thank you, {confirmedSummary.customerName}. Our operations concierge will confirm dispatch details on{' '}
                      <span className="font-semibold text-slate-900 dark:text-white">
                        {confirmedSummary.customerPhone}
                      </span>
                      .
                    </p>
                  </div>
                </div>

                <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 py-5 border-y border-black/10 dark:border-white/10 text-sm">
                  <div>
                    <dt className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-white/55">
                      Experience
                    </dt>
                    <dd className="font-bold text-slate-950 dark:text-white mt-0.5">
                      {confirmedSummary.experienceTitle}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-white/55">
                      Package Format
                    </dt>
                    <dd className="font-bold text-slate-950 dark:text-white mt-0.5">
                      {confirmedSummary.optionLabel} · {confirmedSummary.duration}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-white/55">
                      Preferred Date &amp; Group Size
                    </dt>
                    <dd className="font-bold text-slate-950 dark:text-white mt-0.5 tabular-nums">
                      {confirmedSummary.date} · {confirmedSummary.guests}{' '}
                      {confirmedSummary.guests === 1 ? 'Traveler' : 'Travelers'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-white/55">
                      Pickup / Route
                    </dt>
                    <dd className="font-bold text-slate-950 dark:text-white mt-0.5">
                      {confirmedSummary.location}
                    </dd>
                  </div>
                </dl>

                <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-3">
                  <button
                    type="button"
                    onClick={() => setConfirmedSummary(null)}
                    className="min-h-[48px] px-6 py-3 rounded-xl border border-black/15 dark:border-white/20 text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-white hover:bg-black/[0.05] dark:hover:bg-white/[0.08] transition-colors cursor-pointer"
                  >
                    Book Another Experience
                  </button>
                  <button
                    type="button"
                    onClick={onClose}
                    className="min-h-[48px] px-8 py-3 rounded-xl bg-[#FF6A00] hover:bg-[#ff7e24] text-[#08121B] text-xs font-black uppercase tracking-wider transition-colors cursor-pointer"
                  >
                    Done
                  </button>
                </div>
              </div>
            ) : (
              /* Main Two-Column Experience Reservation Layout */
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-start">
                {/* Left Column: Selected Experience Media & Inclusions */}
                <aside className="lg:col-span-5 space-y-5">
                  <div className="aspect-[16/10] w-full rounded-2xl overflow-hidden bg-[#08121B] border border-black/10 dark:border-white/10">
                    {activeVideoUrl ? (
                      <video
                        src={activeVideoUrl}
                        poster={activeImageUrl || undefined}
                        className="w-full h-full object-cover"
                        autoPlay
                        muted
                        loop
                        playsInline
                      />
                    ) : activeImageUrl && !imageFailed ? (
                      <img
                        src={activeImageUrl}
                        alt={activeEntry.title}
                        referrerPolicy="no-referrer"
                        onError={() => setImageFailed(true)}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full bg-gradient-to-br from-[#08121B] via-[#102436] to-[#1a110a] flex items-center justify-center">
                        <ActiveIcon className="w-14 h-14 text-[#FF6A00]/45" />
                      </div>
                    )}
                  </div>

                  <div className="space-y-3">
                    <h3 className="font-['Poppins'] font-bold text-lg text-slate-950 dark:text-white">
                      Included with {activeEntry.title}
                    </h3>
                    <p className="text-sm text-slate-600 dark:text-white/75 leading-relaxed">
                      {activeEntry.description}
                    </p>
                    <ul className="space-y-2.5 pt-2">
                      {activeEntry.highlights.map((highlight) => (
                        <li
                          key={highlight}
                          className="flex items-start gap-2.5 text-xs sm:text-sm text-slate-700 dark:text-white/85"
                        >
                          <Check className="w-4 h-4 text-[#FF6A00] shrink-0 mt-0.5" />
                          <span>{highlight}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </aside>

                {/* Right Column: Tailored Reservation Form */}
                <form
                  onSubmit={handleSubmit}
                  className="lg:col-span-7 space-y-6 bg-white/80 dark:bg-white/[0.03] border border-black/10 dark:border-white/10 rounded-2xl sm:rounded-3xl p-5 sm:p-7"
                >
                  {errorMsg && (
                    <div
                      role="alert"
                      className="p-3.5 rounded-xl bg-red-500/12 border border-red-500/30 text-red-700 dark:text-red-200 text-xs flex items-start gap-2.5"
                    >
                      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>{errorMsg}</span>
                    </div>
                  )}

                  {/* Step 1: Package Format */}
                  <div className="space-y-2.5">
                    <label className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-white/80 block">
                      1. Select Package Style
                    </label>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      {activeEntry.packageOptions.map((option) => {
                        const isSelected = option.id === selectedOption.id;
                        return (
                          <button
                            key={option.id}
                            type="button"
                            onClick={() => setSelectedOptionId(option.id)}
                            className={`min-h-[48px] text-left p-3 rounded-xl border transition-colors cursor-pointer flex flex-col justify-between ${
                              isSelected
                                ? 'bg-[#FF6A00]/14 border-[#FF6A00] text-slate-950 dark:text-white'
                                : 'bg-black/[0.02] dark:bg-white/[0.03] border-black/10 dark:border-white/12 text-slate-700 dark:text-white/80 hover:border-[#E67A3A]/55'
                            }`}
                          >
                            <div className="font-bold text-xs sm:text-sm leading-snug">
                              {option.label}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-white/60 mt-1 leading-snug">
                              {option.summary}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Step 2: Duration / Schedule */}
                  <div className="space-y-2.5">
                    <label className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-white/80 flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5 text-[#FF6A00]" />
                      <span>2. Duration / Charter Format</span>
                    </label>
                    <div className="flex flex-wrap gap-2">
                      {activeEntry.durationChoices.map((dur) => {
                        const isSelected = dur === selectedDuration;
                        return (
                          <button
                            key={dur}
                            type="button"
                            onClick={() => setSelectedDuration(dur)}
                            className={`min-h-[40px] px-3.5 py-2 rounded-xl border text-xs font-bold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                              isSelected
                                ? 'bg-[#FF6A00] border-[#FF6A00] text-[#08121B]'
                                : 'bg-black/[0.03] dark:bg-white/[0.04] border-black/10 dark:border-white/12 text-slate-700 dark:text-white/80 hover:border-[#E67A3A]/60'
                            }`}
                          >
                            {dur}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Step 3: Date, Group Size & Route */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <label
                        htmlFor="exp-travel-date"
                        className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5"
                      >
                        <Calendar className="w-3.5 h-3.5 text-[#FF6A00]" />
                        <span>Preferred Date</span>
                      </label>
                      <input
                        id="exp-travel-date"
                        type="date"
                        required
                        min={getTodayIso()}
                        value={travelDate}
                        onChange={(e) => setTravelDate(e.target.value)}
                        className="glass-input w-full min-h-[48px] px-4 py-2.5 rounded-xl text-sm text-slate-950 dark:text-white tabular-nums"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label
                        htmlFor="exp-guests"
                        className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5"
                      >
                        <Users className="w-3.5 h-3.5 text-[#FF6A00]" />
                        <span>Group Size (Travelers)</span>
                      </label>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleGuestsChange(guests - 1)}
                          aria-label="Decrease group size"
                          className="min-w-[44px] min-h-[48px] rounded-xl border border-black/15 dark:border-white/15 bg-black/[0.03] dark:bg-white/[0.05] flex items-center justify-center hover:border-[#FF6A00] cursor-pointer transition-colors"
                        >
                          <Minus className="w-4 h-4" />
                        </button>
                        <input
                          id="exp-guests"
                          type="number"
                          min={1}
                          max={200}
                          required
                          value={guests}
                          onChange={(e) => handleGuestsChange(Number(e.target.value))}
                          className="glass-input w-full min-h-[48px] px-3 py-2.5 rounded-xl text-center text-sm font-bold text-slate-950 dark:text-white tabular-nums"
                        />
                        <button
                          type="button"
                          onClick={() => handleGuestsChange(guests + 1)}
                          aria-label="Increase group size"
                          className="min-w-[44px] min-h-[48px] rounded-xl border border-black/15 dark:border-white/15 bg-black/[0.03] dark:bg-white/[0.05] flex items-center justify-center hover:border-[#FF6A00] cursor-pointer transition-colors"
                        >
                          <Plus className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="exp-route-location"
                      className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5"
                    >
                      <MapPin className="w-3.5 h-3.5 text-[#FF6A00]" />
                      <span>{activeEntry.locationLabel}</span>
                    </label>
                    <input
                      id="exp-route-location"
                      type="text"
                      required
                      value={routeLocation}
                      onChange={(e) => setRouteLocation(e.target.value)}
                      placeholder={activeEntry.locationPlaceholder}
                      className="glass-input w-full min-h-[48px] px-4 py-3 rounded-xl text-sm text-slate-950 dark:text-white"
                    />
                  </div>

                  {/* Step 4: Contact Details */}
                  <div className="pt-2 border-t border-black/10 dark:border-white/10 space-y-4">
                    <div className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-white/80">
                      3. Your Contact Details
                    </div>

                    <div className="space-y-1.5">
                      <label
                        htmlFor="exp-full-name"
                        className="text-xs font-bold text-slate-900 dark:text-white block"
                      >
                        Full Name
                      </label>
                      <input
                        id="exp-full-name"
                        type="text"
                        required
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="e.g. Amina Wanjiku"
                        className="glass-input w-full min-h-[48px] px-4 py-3 rounded-xl text-sm text-slate-950 dark:text-white"
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="space-y-1.5">
                        <label
                          htmlFor="exp-email"
                          className="text-xs font-bold text-slate-900 dark:text-white block"
                        >
                          Email Address
                        </label>
                        <input
                          id="exp-email"
                          type="email"
                          required
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          placeholder="amina@example.com"
                          className="glass-input w-full min-h-[48px] px-4 py-3 rounded-xl text-sm text-slate-950 dark:text-white"
                        />
                      </div>

                      <div className="space-y-1.5">
                        <label
                          htmlFor="exp-phone"
                          className="text-xs font-bold text-slate-900 dark:text-white block"
                        >
                          Phone / WhatsApp
                        </label>
                        <input
                          id="exp-phone"
                          type="tel"
                          required
                          minLength={6}
                          value={phone}
                          onChange={(e) => setPhone(e.target.value)}
                          placeholder="+254 711 000 000"
                          className="glass-input w-full min-h-[48px] px-4 py-3 rounded-xl text-sm text-slate-950 dark:text-white"
                        />
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <label
                        htmlFor="exp-notes"
                        className="text-xs font-bold text-slate-900 dark:text-white block"
                      >
                        Special Requests &amp; Itinerary Notes (Optional)
                      </label>
                      <textarea
                        id="exp-notes"
                        rows={2}
                        value={notes}
                        onChange={(e) => setNotes(e.target.value)}
                        placeholder={activeEntry.notesPlaceholder}
                        className="glass-input w-full px-4 py-3 rounded-xl text-sm text-slate-950 dark:text-white resize-none"
                      />
                    </div>
                  </div>

                  {/* Submit Action */}
                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="w-full min-h-[50px] py-3.5 px-6 rounded-xl font-['Poppins'] text-xs font-black uppercase tracking-wider bg-gradient-to-r from-[#E67A3A] to-[#FF6A00] hover:from-[#FF6A00] hover:to-[#ff8524] text-white shadow-lg shadow-[#FF6A00]/25 transition-all flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                  >
                    <span>
                      {isSubmitting
                        ? 'Submitting Experience Request...'
                        : `Reserve ${activeEntry.title}`}
                    </span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </form>
              </div>
            )}
          </div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
};
