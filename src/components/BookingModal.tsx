import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import {
  X,
  CheckCircle2,
  Calendar,
  Bus,
  Clock,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CreditCard,
  Smartphone,
  ShieldCheck,
  MapPin,
  UserPlus,
  LogIn,
  Eye,
  EyeOff,
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import confetti from 'canvas-confetti';
import { supabase } from '../lib/supabase';
import {
  resolveVerifiedBookingUser,
  getVerifiedAuthHeader,
  ensureProfileForAuthenticatedUser,
} from '../lib/bookingUser';
import { useEvents } from '../hooks/useSupabaseData';
import { useAuth } from '../contexts/AuthContext';
import {
  useEventBusBooking,
  toErrorMessage,
  type ConfirmedBookingPayload,
  type LiveSeatStatusEntry,
} from '../hooks/useEventBusBooking';
import { BusSeatMap } from './BusSeatMap';
import { EventTicketPass } from './EventTicketPass';
import { CaptchaField, isCaptchaConfigured } from './CaptchaField';
import {
  BUS_LAYOUT_PRESETS,
  MAX_SEATS_PER_PERSON,
  generateBusGrid,
  type GeneratedSeatCell,
  type SeatVisualState,
} from '../lib/busLayout';

interface BookingModalProps {
  isOpen: boolean;
  onClose: () => void;
  destination?: string;
  packageTitle?: string;
  eventId?: string;
}

type BookingFlowStep = 'seats' | 'auth' | 'details' | 'checkout' | 'confirmed';
type PaymentProviderChoice = 'mpesa' | 'paystack' | 'instant_checkout';

const COACH_PRESET_KEY = '2+1_vip' as const;

function formatCountdown(secondsLeft: number): string {
  if (!Number.isFinite(secondsLeft)) return '00:00';
  const s = Math.max(0, Math.floor(secondsLeft));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

export const BookingModal: React.FC<BookingModalProps> = ({
  isOpen,
  onClose,
  destination = 'Maasai Mara',
  packageTitle = 'Custom Luxury Trip',
  eventId,
}) => {
  const { user, profile } = useAuth();
  const { data: events, isLoading: isLoadingEvents } = useEvents();

  const upcomingEvents = useMemo(
    () =>
      (events || []).filter((evt: any) => {
        const t = evt.event_date ? new Date(evt.event_date).getTime() : NaN;
        return Number.isNaN(t) || t > Date.now();
      }),
    [events]
  );

  const matchedEvent = useMemo(() => {
    if (eventId) {
      return (events || []).find((evt: any) => evt.id === eventId) || null;
    }
    return (events || []).find((evt: any) => evt.title && evt.title === packageTitle) || null;
  }, [events, eventId, packageTitle]);

  const isEventBusFlow = Boolean(eventId || matchedEvent);
  const effectiveEventId = matchedEvent?.id || eventId || null;

  const isMatchedEventSoldOut = Boolean(
    matchedEvent &&
      ((matchedEvent.event_date && new Date(matchedEvent.event_date).getTime() <= Date.now()) ||
        matchedEvent.status?.toLowerCase() === 'sold out' ||
        matchedEvent.total_capacity === 0)
  );

  const activeEvent = upcomingEvents.length > 0 ? upcomingEvents[0] : null;

  // Bus Seat Reservation Hook (enabled for Live Events with assigned buses)
  const {
    holdToken,
    context: busContext,
    loading: loadingBusContext,
    error: busContextError,
    realtimeLive,
    refreshContext,
    holdSeats,
    releaseSeats,
    releaseViaBeacon,
  } = useEventBusBooking(effectiveEventId, Boolean(isOpen && isEventBusFlow && !isMatchedEventSoldOut));

  const [selectedEventBusId, setSelectedEventBusId] = useState<string>('');
  const [flowStep, setFlowStep] = useState<BookingFlowStep>('seats');
  const [seatActionLoading, setSeatActionLoading] = useState(false);
  const [seatNotice, setSeatNotice] = useState<{
    type: 'error' | 'info';
    message: string;
    onRetry?: () => void;
  } | null>(null);
  const [confirmedBooking, setConfirmedBooking] = useState<ConfirmedBookingPayload | null>(null);
  const [paymentProvider, setPaymentProvider] = useState<PaymentProviderChoice>('instant_checkout');
  const [paymentProcessing, setPaymentProcessing] = useState(false);
  const [countdownSeconds, setCountdownSeconds] = useState<number>(0);
  const eventSeatLockRef = useRef(false);
  const localSeatLockRef = useRef(false);

  // Live Trip / Unconfigured Event 32-Seater Coach Seat State
  const [localSelectedSeats, setLocalSelectedSeats] = useState<string[]>([]);
  const [tripSeatStates, setTripSeatStates] = useState<Record<string, LiveSeatStatusEntry>>({});
  const [tripSeatLoading, setTripSeatLoading] = useState(false);
  const [tripSeatActionLoading, setTripSeatActionLoading] = useState(false);
  const [tripHoldExpiresAt, setTripHoldExpiresAt] = useState<string | null>(null);
  const [tripCountdownSeconds, setTripCountdownSeconds] = useState<number>(0);

  // Customer Contact & Booking State
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [travelDate, setTravelDate] = useState(() => {
    return activeEvent?.event_date?.split('T')[0] || new Date().toISOString().split('T')[0];
  });
  const [notes, setNotes] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [needsEmailVerificationNotice, setNeedsEmailVerificationNotice] = useState(false);

  // Inline Account Creation / Sign In State (for users without an active account)
  const [authMode, setAuthMode] = useState<'register' | 'login'>('register');
  const [authFirstName, setAuthFirstName] = useState('');
  const [authLastName, setAuthLastName] = useState('');
  const [authEmail, setAuthEmail] = useState('');
  const [authPhone, setAuthPhone] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authConfirmPassword, setAuthConfirmPassword] = useState('');
  const [showAuthPassword, setShowAuthPassword] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);
  const [captchaResetSignal, setCaptchaResetSignal] = useState(0);

  // Lock background page scroll while overlay is open
  useEffect(() => {
    if (!isOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [isOpen]);

  const coachLayoutConfig = useMemo(() => BUS_LAYOUT_PRESETS[COACH_PRESET_KEY].config, []);

  const fallbackBasePrice = useMemo(() => {
    const rawPrice =
      matchedEvent?.ticket_price ?? matchedEvent?.price ?? activeEvent?.ticket_price ?? activeEvent?.price;
    if (typeof rawPrice === 'number' && Number.isFinite(rawPrice)) return rawPrice;
    if (typeof rawPrice === 'string') {
      const parsed = Number(rawPrice.replace(/[^0-9.]/g, ''));
      if (Number.isFinite(parsed) && parsed > 0) return parsed;
    }
    return 0;
  }, [matchedEvent?.ticket_price, matchedEvent?.price, activeEvent?.ticket_price, activeEvent?.price]);

  const coachBusGrid = useMemo(
    () => generateBusGrid(coachLayoutConfig, fallbackBasePrice),
    [coachLayoutConfig, fallbackBasePrice]
  );

  const tripScopeKey = useMemo(() => {
    if (effectiveEventId) return `event:${effectiveEventId}`;
    const slug =
      String(packageTitle || activeEvent?.title || 'certified-experience')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 80) || 'certified-experience';
    return `trip:${slug}:${travelDate || 'any'}`;
  }, [effectiveEventId, packageTitle, activeEvent?.title, travelDate]);

  const applyTripSeatList = useCallback((rows: unknown, coachId: string) => {
    if (!Array.isArray(rows)) return;
    const nextMap: Record<string, LiveSeatStatusEntry> = {};
    const mineSeats: string[] = [];
    let minExpiryMs = Infinity;
    let minExpiryIso: string | null = null;

    for (const row of rows) {
      if (!row || typeof row !== 'object' || !row.seat_number) continue;
      const seatKey = String(row.seat_number).toUpperCase();
      const isMine = row.state === 'SELECTED' || (row.state === 'HELD' && Boolean(row.is_mine));
      const expiresAt = typeof row.expires_at === 'string' ? row.expires_at : null;
      nextMap[seatKey] = {
        event_bus_id: coachId,
        seat_number: seatKey,
        state: isMine ? 'SELECTED' : ((typeof row.state === 'string' ? row.state : 'AVAILABLE') as SeatVisualState),
        seat_category: 'standard',
        expires_at: expiresAt,
        is_mine: isMine,
      };
      if (isMine) {
        mineSeats.push(seatKey);
        if (expiresAt) {
          const ms = new Date(expiresAt).getTime();
          if (Number.isFinite(ms) && ms < minExpiryMs) {
            minExpiryMs = ms;
            minExpiryIso = expiresAt;
          }
        }
      }
    }

    setTripSeatStates(nextMap);
    setLocalSelectedSeats(mineSeats.sort());
    setTripHoldExpiresAt(minExpiryIso);
  }, []);

  const applyOptimisticTripSeats = useCallback(
    (heldSeats: string[], expiresAt: string | null) => {
      const heldSet = new Set(heldSeats.map((s) => String(s).toUpperCase()));
      setTripSeatStates((prev) => {
        const next: Record<string, LiveSeatStatusEntry> = {};
        for (const [seatKey, entry] of Object.entries(prev || {})) {
          if (!entry || typeof entry !== 'object' || !('state' in entry)) continue;
          const typedEntry = entry as LiveSeatStatusEntry;
          const isMineEntry =
            typedEntry.state === 'SELECTED' || (typedEntry.state === 'HELD' && Boolean(typedEntry.is_mine));
          if (isMineEntry && !heldSet.has(seatKey)) continue;
          next[seatKey] = typedEntry;
        }
        for (const seatKey of heldSet) {
          next[seatKey] = {
            event_bus_id: COACH_PRESET_KEY,
            seat_number: seatKey,
            state: 'SELECTED',
            seat_category: 'standard',
            expires_at: expiresAt,
            is_mine: true,
          };
        }
        return next;
      });
      const sorted = Array.from(heldSet).sort();
      setLocalSelectedSeats(sorted);
      setTripHoldExpiresAt(sorted.length > 0 ? expiresAt : null);
    },
    []
  );

  const fetchTripSeats = useCallback(
    async (silent = true) => {
      if (!isOpen || isMatchedEventSoldOut || submitted) return;
      if (!silent) setTripSeatLoading(true);
      try {
        const res = await fetch(
          `/api/trip-booking/seats?scopeKey=${encodeURIComponent(tripScopeKey)}&coachPreset=${encodeURIComponent(
            COACH_PRESET_KEY
          )}&holdToken=${encodeURIComponent(holdToken)}`,
          { headers: { Accept: 'application/json' }, cache: 'no-store' }
        );
        const ct = res.headers.get('content-type') || '';
        const json = ct.includes('application/json') ? await res.json().catch(() => null) : null;
        if (res.ok && json?.ok && Array.isArray(json.seat_states)) {
          applyTripSeatList(json.seat_states, COACH_PRESET_KEY);
          return;
        }
        if (res.status === 404 || res.status === 503 || !ct.includes('application/json')) {
          const { data: rpcData } = await supabase.rpc('get_trip_booking_seats', {
            p_scope_key: tripScopeKey,
            p_coach_preset: COACH_PRESET_KEY,
            p_hold_token: holdToken,
          });
          if (rpcData?.ok && Array.isArray(rpcData.seat_states)) {
            applyTripSeatList(rpcData.seat_states, COACH_PRESET_KEY);
          }
        }
      } catch (err) {
        if (!silent) {
          console.error('[BookingModal] fetchTripSeats failed:', err);
        }
      } finally {
        if (!silent) setTripSeatLoading(false);
      }
    },
    [isOpen, isMatchedEventSoldOut, submitted, tripScopeKey, holdToken, applyTripSeatList]
  );

  const releaseTripSeats = useCallback(
    async (seats?: string[]) => {
      if (!tripScopeKey || !holdToken) return;
      try {
        const res = await fetch('/api/trip-booking/seats/release', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({
            scopeKey: tripScopeKey,
            coachPreset: COACH_PRESET_KEY,
            holdToken,
            seatNumbers: seats || null,
          }),
        });
        if (res.status === 404 || res.status === 503 || !(res.headers.get('content-type') || '').includes('application/json')) {
          await supabase.rpc('release_trip_seats', {
            p_scope_key: tripScopeKey,
            p_coach_preset: COACH_PRESET_KEY,
            p_hold_token: holdToken,
            p_seat_numbers: seats || null,
          });
        }
      } catch (err) {
        console.error('[BookingModal] releaseTripSeats error:', err);
      }
    },
    [tripScopeKey, holdToken]
  );

  const handleToggleLocalSeat = async (cell: GeneratedSeatCell, currentState: SeatVisualState) => {
    if (!cell.seatNumber || cell.isDisabled || tripSeatActionLoading || localSeatLockRef.current) return;
    if (currentState !== 'AVAILABLE' && currentState !== 'SELECTED') return;

    const seatKey = cell.seatNumber.toUpperCase();
    const existing = tripSeatStates[seatKey];
    if (
      existing &&
      (existing.state === 'BOOKED' ||
        existing.state === 'UNAVAILABLE' ||
        (existing.state === 'HELD' && !existing.is_mine))
    ) {
      setSeatNotice({
        type: 'error',
        message: `Seat ${seatKey} is already booked or held by another traveler.`,
      });
      void fetchTripSeats(true);
      return;
    }

    if (currentState === 'AVAILABLE' && localSelectedSeats.length >= MAX_SEATS_PER_PERSON) {
      setSeatNotice({
        type: 'info',
        message: `Maximum ${MAX_SEATS_PER_PERSON} seats can be selected per person. Tap one of your selected seats to change it.`,
      });
      return;
    }

    const nextSeats =
      currentState === 'SELECTED'
        ? localSelectedSeats.filter((s) => s !== seatKey)
        : [...localSelectedSeats, seatKey].sort();

    localSeatLockRef.current = true;
    setTripSeatActionLoading(true);
    setSeatNotice(null);
    try {
      const authHeader = await getVerifiedAuthHeader();

      const res = await fetch('/api/trip-booking/seats/hold', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json', ...authHeader },
        body: JSON.stringify({
          scopeKey: tripScopeKey,
          coachPreset: COACH_PRESET_KEY,
          seatNumbers: nextSeats,
          holdToken,
          replace: true,
        }),
      });
      const ct = res.headers.get('content-type') || '';
      let resultStatusOk = res.ok;
      let json = ct.includes('application/json') ? await res.json().catch(() => null) : null;

      if (res.status === 404 || res.status === 503 || !ct.includes('application/json')) {
        const { data: rpcData, error: rpcErr } = await supabase.rpc('hold_trip_seats', {
          p_scope_key: tripScopeKey,
          p_coach_preset: COACH_PRESET_KEY,
          p_seat_numbers: nextSeats,
          p_hold_token: holdToken,
          p_replace: true,
        });
        if (rpcErr) {
          console.error('[BookingModal] hold_trip_seats RPC error:', rpcErr);
          json = { ok: false, error: toErrorMessage(rpcErr, 'Could not lock seat right now. Please try again.') };
          resultStatusOk = false;
        } else {
          json = rpcData;
          resultStatusOk = Boolean(rpcData?.ok);
        }
      }

      if (resultStatusOk && json?.ok) {
        if (Array.isArray(json.seat_states)) {
          applyTripSeatList(json.seat_states, COACH_PRESET_KEY);
        } else {
          const heldList = Array.isArray(json.held_seats) ? json.held_seats : nextSeats;
          const expiresAt = typeof json.expires_at === 'string' ? json.expires_at : null;
          applyOptimisticTripSeats(heldList, expiresAt);
          void fetchTripSeats(true);
        }
        return;
      }

      if (Array.isArray(json?.seat_states)) {
        applyTripSeatList(json.seat_states, COACH_PRESET_KEY);
      } else if (json?.conflict) {
        void fetchTripSeats(true);
      }

      console.error('[BookingModal] hold trip seat rejected:', { seatKey, status: res.status, json });
      setSeatNotice({
        type: 'error',
        message: toErrorMessage(
          json,
          res.status >= 500
            ? 'Temporary server issue while updating your seat. Your selection is preserved — please retry.'
            : `Seat ${seatKey} is already booked or held by another traveler.`
        ),
        onRetry:
          !json?.conflict && res.status !== 409
            ? () => {
                void handleToggleLocalSeat(cell, currentState);
              }
            : undefined,
      });
    } catch (err) {
      console.error('[BookingModal] handleToggleLocalSeat network/runtime error:', err);
      setSeatNotice({
        type: 'error',
        message: toErrorMessage(
          err,
          'Temporary connection issue while locking your seat. Your current selection is preserved.'
        ),
        onRetry: () => {
          void handleToggleLocalSeat(cell, currentState);
        },
      });
    } finally {
      localSeatLockRef.current = false;
      setTripSeatActionLoading(false);
    }
  };

  const handleClearTripSeats = async () => {
    if (tripSeatActionLoading || localSelectedSeats.length === 0) return;
    setTripSeatActionLoading(true);
    setSeatNotice(null);
    await releaseTripSeats(localSelectedSeats);
    setLocalSelectedSeats([]);
    setTripHoldExpiresAt(null);
    await fetchTripSeats(true);
    setTripSeatActionLoading(false);
  };

  // Auto-populate customer profile details when signed in
  useEffect(() => {
    if (!isOpen) return;
    if (profile || user) {
      const derivedName =
        profile?.full_name ||
        `${profile?.first_name || ''} ${profile?.last_name || ''}`.trim() ||
        user?.user_metadata?.full_name ||
        '';
      if (derivedName && !fullName) setFullName(derivedName);
      if (user?.email && !email) setEmail(user.email);
      const derivedPhone = profile?.phone || user?.user_metadata?.phone || '';
      if (derivedPhone && !phone) setPhone(derivedPhone);
    }
  }, [isOpen, profile, user]);

  // Reset modal flow cleanly on open
  useEffect(() => {
    if (isOpen) {
      if (activeEvent?.event_date) {
        setTravelDate(activeEvent.event_date.split('T')[0]);
      } else {
        setTravelDate(new Date().toISOString().split('T')[0]);
      }
      setSubmitted(false);
      setErrorMsg('');
      setAuthError(null);
      setSeatNotice(null);
      setFlowStep('seats');
      setAuthMode('register');
      setConfirmedBooking(null);
      setLocalSelectedSeats([]);
      setTripHoldExpiresAt(null);
      setTripSeatStates({});
      setNeedsEmailVerificationNotice(false);
      setAuthPassword('');
      setAuthConfirmPassword('');
    }
  }, [isOpen, effectiveEventId]);

  // Default to first available bus when event buses load
  useEffect(() => {
    if (!busContext?.buses?.length) {
      setSelectedEventBusId('');
      return;
    }
    setSelectedEventBusId((prev) => {
      if (prev && busContext.buses.some((b) => b.event_bus_id === prev)) return prev;
      return busContext.buses[0].event_bus_id;
    });
  }, [busContext?.buses]);

  // Pick optimal default payment provider based on server config
  useEffect(() => {
    if (!busContext?.paymentProviders) return;
    if (busContext.paymentProviders.mpesa) {
      setPaymentProvider('mpesa');
    } else if (busContext.paymentProviders.paystack) {
      setPaymentProvider('paystack');
    } else {
      setPaymentProvider('instant_checkout');
    }
  }, [busContext?.paymentProviders]);

  const activeBus = useMemo(
    () => busContext?.buses?.find((b) => b.event_bus_id === selectedEventBusId) || busContext?.buses?.[0] || null,
    [busContext?.buses, selectedEventBusId]
  );

  const activeBusSeatStates = useMemo<Record<string, LiveSeatStatusEntry>>(
    () => (activeBus ? busContext?.seatStates?.[activeBus.event_bus_id] || {} : {}),
    [busContext?.seatStates, activeBus]
  );

  const activeBusGrid = useMemo(() => {
    if (!activeBus) return null;
    return generateBusGrid(activeBus.layout_config, activeBus.ticket_price, activeBus.category_prices);
  }, [activeBus]);

  const mySelectedSeats = useMemo(() => {
    const seats: string[] = [];
    const safeStates = activeBusSeatStates && typeof activeBusSeatStates === 'object' ? activeBusSeatStates : {};
    for (const [seatNum, info] of Object.entries(safeStates) as Array<[string, LiveSeatStatusEntry]>) {
      if (info && typeof info === 'object' && (info.state === 'SELECTED' || (info.state === 'HELD' && info.is_mine))) {
        seats.push(seatNum);
      }
    }
    return seats.sort();
  }, [activeBusSeatStates]);

  const earliestHoldExpiryIso = useMemo(() => {
    let minIso: string | null = null;
    let minMs = Infinity;
    for (const s of mySelectedSeats) {
      const exp = activeBusSeatStates[s]?.expires_at;
      if (!exp) continue;
      const t = new Date(exp).getTime();
      if (Number.isFinite(t) && t < minMs) {
        minMs = t;
        minIso = exp;
      }
    }
    return minIso;
  }, [mySelectedSeats, activeBusSeatStates]);

  const hasAssignedBuses = Boolean(isEventBusFlow && busContext?.buses && busContext.buses.length > 0);

  // Live 1-second countdown synced with server clock for Case 1
  const prevCountdownRef = useRef<number>(0);
  useEffect(() => {
    if (!earliestHoldExpiryIso || !busContext) {
      setCountdownSeconds(0);
      prevCountdownRef.current = 0;
      return;
    }

    const targetMs = new Date(earliestHoldExpiryIso).getTime();
    if (!Number.isFinite(targetMs)) {
      setCountdownSeconds(0);
      prevCountdownRef.current = 0;
      return;
    }

    const updateTick = () => {
      const offset = Number.isFinite(busContext.serverTimeOffsetMs) ? busContext.serverTimeOffsetMs : 0;
      const serverNow = Date.now() + offset;
      const diffSec = Math.max(0, Math.floor((targetMs - serverNow) / 1000));
      setCountdownSeconds(diffSec);
      if (prevCountdownRef.current > 0 && diffSec === 0 && flowStep !== 'confirmed') {
        setSeatNotice({
          type: 'error',
          message: 'Your temporary seat hold expired. Please re-select available seats.',
        });
        setFlowStep('seats');
        void refreshContext();
      }
      prevCountdownRef.current = diffSec;
    };

    updateTick();
    const timer = window.setInterval(updateTick, 1000);
    return () => window.clearInterval(timer);
  }, [earliestHoldExpiryIso, busContext, flowStep, refreshContext]);

  // Abandonment protection for Case 1
  useEffect(() => {
    if (!isOpen || !hasAssignedBuses || flowStep === 'confirmed' || !activeBus || mySelectedSeats.length === 0) {
      return;
    }
    const handleUnload = () => {
      releaseViaBeacon(activeBus.event_bus_id);
    };
    window.addEventListener('pagehide', handleUnload);
    window.addEventListener('beforeunload', handleUnload);
    return () => {
      window.removeEventListener('pagehide', handleUnload);
      window.removeEventListener('beforeunload', handleUnload);
    };
  }, [isOpen, hasAssignedBuses, flowStep, activeBus, mySelectedSeats.length, releaseViaBeacon]);

  const selectedSeatDetails = useMemo(() => {
    if (!activeBusGrid) return [];
    return mySelectedSeats.map((seatNum) => {
      const cell = activeBusGrid.seatMapByNumber[seatNum];
      return {
        seatNumber: seatNum,
        categoryLabel: cell?.categoryLabel || 'Standard',
        unitPrice: cell?.unitPrice ?? Number(activeBus?.ticket_price || 0),
      };
    });
  }, [activeBusGrid, mySelectedSeats, activeBus?.ticket_price]);

  const totalAmount = useMemo(
    () => selectedSeatDetails.reduce((acc, item) => acc + Number(item.unitPrice || 0), 0),
    [selectedSeatDetails]
  );

  const currency = busContext?.event?.currency || 'KES';

  const handleCloseWithCleanup = useCallback(async () => {
    if (hasAssignedBuses && flowStep !== 'confirmed' && activeBus && mySelectedSeats.length > 0) {
      await releaseSeats(activeBus.event_bus_id, mySelectedSeats);
    } else if (!submitted && localSelectedSeats.length > 0) {
      await releaseTripSeats(localSelectedSeats);
    }
    onClose();
  }, [
    hasAssignedBuses,
    flowStep,
    activeBus,
    mySelectedSeats,
    releaseSeats,
    submitted,
    localSelectedSeats,
    releaseTripSeats,
    onClose,
  ]);

  // Escape key closes cleanly
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        void handleCloseWithCleanup();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, handleCloseWithCleanup]);

  const handleToggleSeat = async (cell: GeneratedSeatCell, currentState: SeatVisualState) => {
    if (!activeBus || !cell.seatNumber || cell.isDisabled || seatActionLoading || eventSeatLockRef.current) return;
    if (currentState !== 'AVAILABLE' && currentState !== 'SELECTED') return;

    const seatNum = cell.seatNumber.toUpperCase();
    if (currentState === 'AVAILABLE' && mySelectedSeats.length >= MAX_SEATS_PER_PERSON) {
      setSeatNotice({
        type: 'info',
        message: `Maximum ${MAX_SEATS_PER_PERSON} seats can be selected per person. Tap one of your selected seats to change it.`,
      });
      return;
    }

    eventSeatLockRef.current = true;
    setSeatActionLoading(true);
    setSeatNotice(null);
    const nextSeats =
      currentState === 'SELECTED'
        ? mySelectedSeats.filter((s) => s !== seatNum)
        : [...mySelectedSeats, seatNum];

    try {
      const res = await holdSeats(activeBus.event_bus_id, nextSeats, true);
      if (!res?.ok) {
        const isTransient = Boolean((res as any)?.transient);
        console.error('[BookingModal] handleToggleSeat failed:', { seatNum, res });
        setSeatNotice({
          type: 'error',
          message: toErrorMessage(res, 'This seat is no longer available. Map updated.'),
          onRetry: isTransient
            ? () => {
                void handleToggleSeat(cell, currentState);
              }
            : undefined,
        });
      }
    } catch (err: any) {
      console.error('[BookingModal] handleToggleSeat exception:', err);
      setSeatNotice({
        type: 'error',
        message: toErrorMessage(err, 'Unable to lock this seat right now. Your selection is preserved — please try again.'),
        onRetry: () => {
          void handleToggleSeat(cell, currentState);
        },
      });
    } finally {
      eventSeatLockRef.current = false;
      setSeatActionLoading(false);
    }
  };

  const handleClearSelection = async () => {
    if (!activeBus || mySelectedSeats.length === 0) return;
    setSeatActionLoading(true);
    setSeatNotice(null);
    try {
      await releaseSeats(activeBus.event_bus_id, mySelectedSeats);
    } finally {
      setSeatActionLoading(false);
    }
  };

  const handleSwitchBus = async (newBusId: string) => {
    if (newBusId === selectedEventBusId) return;
    if (activeBus && mySelectedSeats.length > 0) {
      await releaseSeats(activeBus.event_bus_id, mySelectedSeats);
    }
    setSeatNotice(null);
    setSelectedEventBusId(newBusId);
  };

  const handleEventCheckoutSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeBus || !effectiveEventId || mySelectedSeats.length === 0) return;

    setPaymentProcessing(true);
    setSeatNotice(null);
    const idempotencyKey = `ca_${holdToken}_${activeBus.event_bus_id}_${mySelectedSeats.join('-')}`;

    try {
      const authResolution = await resolveVerifiedBookingUser({
        expectedUserId: user?.id || null,
        profileHints: {
          fullName: fullName.trim(),
          email: email.trim(),
          phone: phone.trim(),
        },
      });

      if (authResolution.isStaleSession || (user?.id && authResolution.status !== 'authenticated')) {
        setAuthError('Your previous session expired. Please sign in or create an account to complete your booking.');
        setFlowStep('auth');
        return;
      }

      const authHeader = authResolution.accessToken
        ? { Authorization: `Bearer ${authResolution.accessToken}` }
        : {};

      const initRes = await fetch('/api/event-booking/checkout/init', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          ...authHeader,
        },
        body: JSON.stringify({
          eventId: effectiveEventId,
          eventBusId: activeBus.event_bus_id,
          seatNumbers: mySelectedSeats,
          holdToken,
          provider: paymentProvider,
          idempotencyKey,
          customer: {
            full_name: fullName.trim(),
            email: email.trim(),
            phone: phone.trim(),
            notes: notes.trim(),
          },
        }),
      });
      const initJson = await initRes.json().catch(() => null);
      if (initRes.status === 401 || initJson?.auth_expired) {
        await supabase.auth.signOut({ scope: 'local' }).catch(() => {});
        setAuthError(
          toErrorMessage(initJson, 'Your previous session expired. Please sign in again to complete your booking.')
        );
        setFlowStep('auth');
        return;
      }
      if (!initRes.ok || !initJson?.ok) {
        console.error('[BookingModal] Checkout init failed:', { status: initRes.status, initJson });
        setSeatNotice({
          type: 'error',
          message: toErrorMessage(initJson, 'Could not initiate checkout. Please check your selected seats.'),
        });
        await refreshContext();
        return;
      }

      if (initJson.mode === 'paystack_live' && initJson.authorization_url) {
        window.location.assign(initJson.authorization_url);
        return;
      }

      const verifyRes = await fetch('/api/event-booking/payment/verify', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          ...authHeader,
        },
        body: JSON.stringify({
          paymentReference: initJson.payment_reference,
          idempotencyKey,
          provider: paymentProvider,
          checkoutSignature: initJson.checkout_signature,
          expectedAmountHint: initJson.expected_amount,
        }),
      });
      const verifyJson = await verifyRes.json().catch(() => null);
      if (!verifyRes.ok || !verifyJson?.ok) {
        console.error('[BookingModal] Payment verify failed:', { status: verifyRes.status, verifyJson });
        setSeatNotice({
          type: 'error',
          message: toErrorMessage(verifyJson, 'Payment could not be completed. Released seat holds safely.'),
        });
        setFlowStep('seats');
        await refreshContext();
        return;
      }

      setConfirmedBooking(verifyJson as ConfirmedBookingPayload);
      setFlowStep('confirmed');
      await refreshContext();
      try {
        confetti({ particleCount: 90, spread: 70, origin: { y: 0.5 } });
      } catch {
        // ignore
      }
    } catch (err: any) {
      console.error('[BookingModal] Checkout network/runtime error:', err);
      setSeatNotice({
        type: 'error',
        message: toErrorMessage(err, 'Network error while processing booking. Please try again.'),
      });
    } finally {
      setPaymentProcessing(false);
    }
  };

  // Atomic Case 2 booking helper (shared by direct click, details submit, and inline account creation)
  const executeTripBooking = async (overrideCustomer?: {
    allowGuest?: boolean;
    name: string;
    email: string;
    phone: string;
  }) => {
    if (localSelectedSeats.length === 0) {
      setSeatNotice({
        type: 'error',
        message: 'Please select at least one available seat on the coach first.',
      });
      setFlowStep('seats');
      return false;
    }

    const effectiveName = (overrideCustomer?.name ?? fullName).trim();
    const effectiveEmail = (overrideCustomer?.email ?? email).trim();
    const effectivePhone = (overrideCustomer?.phone ?? phone).trim();

    setIsSubmitting(true);
    setErrorMsg('');
    setSeatNotice(null);

    let rollbackToken: string | null = null;
    let usedDirectRpcConfirm = false;
    try {
      // Validate live authenticated user via supabase.auth.getUser() and ensure matching profiles row exists
      const authResolution = await resolveVerifiedBookingUser({
        expectedUserId: overrideCustomer?.allowGuest ? null : user?.id || null,
        profileHints: {
          fullName: effectiveName,
          email: effectiveEmail,
          phone: effectivePhone,
        },
      });

      if (!overrideCustomer?.allowGuest) {
        if (authResolution.isStaleSession || authResolution.status === 'profile_missing') {
          setAuthError(
            authResolution.isStaleSession
              ? 'Your previous session expired. Please sign in or create an account to complete your booking.'
              : 'We could not verify your customer profile yet. Please sign in again to complete your booking.'
          );
          setFlowStep('auth');
          return false;
        }
        if (authResolution.status !== 'authenticated' || !authResolution.userId) {
          setAuthError('Please sign in or create an account to complete your booking.');
          setFlowStep('auth');
          return false;
        }
      }

      const effectiveUserId = authResolution.status === 'authenticated' ? authResolution.userId : null;
      const authHeader = authResolution.accessToken
        ? { Authorization: `Bearer ${authResolution.accessToken}` }
        : {};

      const confirmRes = await fetch('/api/trip-booking/seats/confirm', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json', ...authHeader },
        body: JSON.stringify({
          scopeKey: tripScopeKey,
          coachPreset: COACH_PRESET_KEY,
          seatNumbers: localSelectedSeats,
          holdToken,
          customer: {
            full_name: effectiveName,
            email: effectiveEmail,
            phone: effectivePhone,
          },
        }),
      });
      const ct = confirmRes.headers.get('content-type') || '';
      let confirmOk = confirmRes.ok;
      let confirmJson = ct.includes('application/json') ? await confirmRes.json().catch(() => null) : null;

      if (confirmRes.status === 401 || confirmJson?.auth_expired) {
        await supabase.auth.signOut({ scope: 'local' }).catch(() => {});
        setAuthError(
          toErrorMessage(confirmJson, 'Your previous session expired. Please sign in again to complete your booking.')
        );
        setFlowStep('auth');
        return false;
      }

      if (confirmRes.status === 404 || confirmRes.status === 503 || !ct.includes('application/json')) {
        usedDirectRpcConfirm = true;
        const { data: rpcData, error: rpcErr } = await supabase.rpc('confirm_trip_seats', {
          p_scope_key: tripScopeKey,
          p_coach_preset: COACH_PRESET_KEY,
          p_seat_numbers: localSelectedSeats,
          p_hold_token: holdToken,
        });
        if (rpcErr) {
          confirmJson = { ok: false, error: toErrorMessage(rpcErr, 'Could not confirm selected seats.') };
          confirmOk = false;
        } else {
          confirmJson = rpcData;
          confirmOk = Boolean(rpcData?.ok);
        }
      }

      if (!confirmOk || !confirmJson?.ok) {
        if (Array.isArray(confirmJson?.seat_states)) {
          applyTripSeatList(confirmJson.seat_states, COACH_PRESET_KEY);
        } else {
          await fetchTripSeats(true);
        }
        setFlowStep('seats');
        setSeatNotice({
          type: 'error',
          message: toErrorMessage(
            confirmJson,
            'One or more selected seats were just booked by another user. Please choose available seats.'
          ),
        });
        return false;
      }
      rollbackToken = confirmJson?.rollback_token || null;

      const names = effectiveName.split(/\s+/);
      const firstName = names[0] || 'Traveler';
      const lastName = names.length > 1 ? names.slice(1).join(' ') : 'Guest';
      const seatMeta = ` | Coach: ${BUS_LAYOUT_PRESETS[COACH_PRESET_KEY].label} | Selected Seats: ${localSelectedSeats.join(', ')}`;

      const baseBookingPayload = {
        user_id: effectiveUserId,
        first_name: firstName,
        last_name: lastName,
        email: effectiveEmail,
        phone: effectivePhone,
        date: travelDate,
        guests: localSelectedSeats.length,
        notes: `Package: ${packageTitle} | Destination: ${destination}${seatMeta}${notes ? `\n${notes}` : ''}`,
        event_id: matchedEvent?.id || null,
      };

      let { error } = await supabase.from('bookings').insert({
        ...baseBookingPayload,
        seat_numbers: localSelectedSeats,
        ticket_count: localSelectedSeats.length,
        hold_token: holdToken,
        payment_status: 'pending',
      });

      if (error && (error.code === 'PGRST204' || error.message?.includes('column'))) {
        const retryRes = await supabase.from('bookings').insert(baseBookingPayload);
        error = retryRes.error;
      }

      if (error) {
        if (rollbackToken && !usedDirectRpcConfirm) {
          await fetch('/api/trip-booking/seats/rollback', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              scopeKey: tripScopeKey,
              coachPreset: COACH_PRESET_KEY,
              seatNumbers: localSelectedSeats,
              holdToken,
              rollbackToken,
            }),
          }).catch(() => {});
        } else if (usedDirectRpcConfirm) {
          try {
            await supabase.rpc('rollback_trip_seats', {
              p_scope_key: tripScopeKey,
              p_coach_preset: COACH_PRESET_KEY,
              p_seat_numbers: localSelectedSeats,
              p_hold_token: holdToken,
            });
          } catch {
            // ignore rollback network failure
          }
        }
        throw error;
      }

      setFullName(effectiveName);
      setEmail(effectiveEmail);
      setPhone(effectivePhone);
      await fetchTripSeats(true);
      setSubmitted(true);
      setFlowStep('confirmed');
      try {
        confetti({
          particleCount: 80,
          spread: 60,
          origin: { y: 0.5 },
        });
      } catch {
        // ignore
      }
      return true;
    } catch (error: any) {
      console.error('Error submitting booking:', error);
      const errorMessage = toErrorMessage(error, 'Unexpected booking error');
      setErrorMsg(`Booking failed: ${errorMessage}. Please check your details and try again.`);
      return false;
    } finally {
      setIsSubmitting(false);
    }
  };

  // Primary "Book" button click on Seat Map step
  const handlePressBookSeats = async () => {
    const activeSeats = hasAssignedBuses ? mySelectedSeats : localSelectedSeats;
    if (activeSeats.length === 0) {
      setSeatNotice({
        type: 'error',
        message: 'Select at least one seat on the coach before booking.',
      });
      return;
    }
    if (activeSeats.length > MAX_SEATS_PER_PERSON) {
      setSeatNotice({
        type: 'error',
        message: `Maximum ${MAX_SEATS_PER_PERSON} seats can be selected per person.`,
      });
      return;
    }
    setSeatNotice(null);
    setErrorMsg('');
    setAuthError(null);

    // Validate live auth session against supabase.auth.getUser() before proceeding
    const authResolution = await resolveVerifiedBookingUser({
      expectedUserId: user?.id || null,
      profileHints: { fullName, email, phone },
    });

    if (authResolution.status !== 'authenticated' || !authResolution.userId) {
      if (authResolution.isStaleSession) {
        setAuthError('Your previous session expired. Please sign in or create an account to complete your booking.');
      }
      setFlowStep('auth');
      return;
    }

    // Signed-in user: Case 1 proceeds to payment checkout; Case 2 books immediately if profile contact info is complete
    if (hasAssignedBuses) {
      setFlowStep('checkout');
      return;
    }

    if (fullName.trim().length >= 2 && email.trim().includes('@') && phone.trim().length >= 6) {
      await executeTripBooking();
    } else {
      setFlowStep('details');
    }
  };

  // Inline Create Account or Sign In submission (then immediately books / proceeds to payment)
  const handleInlineAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);

    if (authMode === 'register') {
      const cleanFirst = authFirstName.trim();
      const cleanLast = authLastName.trim();
      const cleanEmail = authEmail.trim().toLowerCase();
      const cleanPhone = authPhone.trim();

      if (!cleanFirst) {
        setAuthError('Please enter your first name.');
        return;
      }
      if (!cleanEmail || !cleanEmail.includes('@')) {
        setAuthError('Please enter a valid email address.');
        return;
      }
      if (cleanPhone.length < 6) {
        setAuthError('Please enter a valid phone / WhatsApp number.');
        return;
      }
      if (authPassword.length < 6) {
        setAuthError('Password must be at least 6 characters.');
        return;
      }
      if (authPassword !== authConfirmPassword) {
        setAuthError('Passwords do not match.');
        return;
      }
      if (isCaptchaConfigured && !captchaToken) {
        setAuthError('Please complete the security verification first.');
        return;
      }

      setAuthLoading(true);
      try {
        const combinedName = `${cleanFirst} ${cleanLast}`.trim();
        const { data, error: signUpError } = await supabase.auth.signUp({
          email: cleanEmail,
          password: authPassword,
          options: {
            ...(captchaToken ? { captchaToken } : {}),
            data: {
              full_name: combinedName,
              first_name: cleanFirst,
              last_name: cleanLast,
              phone: cleanPhone,
            },
          },
        });

        if (signUpError) {
          setAuthError(signUpError.message || 'Could not create account. Please try again.');
          if (isCaptchaConfigured) setCaptchaResetSignal((p) => p + 1);
          return;
        }

        const hasActiveSession = Boolean(data.session && data.user);
        if (hasActiveSession && data.user) {
          await ensureProfileForAuthenticatedUser(data.user, {
            firstName: cleanFirst,
            lastName: cleanLast,
            fullName: combinedName,
            email: cleanEmail,
            phone: cleanPhone,
          });
        } else {
          // Email verification pending -> caller is anon until confirmed; proceed as valid guest booking (user_id: null)
          setNeedsEmailVerificationNotice(true);
        }

        setFullName(combinedName);
        setEmail(cleanEmail);
        setPhone(cleanPhone);

        if (hasAssignedBuses) {
          setFlowStep('checkout');
        } else {
          await executeTripBooking({
            allowGuest: !hasActiveSession,
            name: combinedName,
            email: cleanEmail,
            phone: cleanPhone,
          });
        }
      } catch (err: any) {
        setAuthError(err?.message || 'Failed to create account. Please try again.');
      } finally {
        setAuthLoading(false);
      }
    } else {
      const cleanEmail = authEmail.trim().toLowerCase();
      if (!cleanEmail || !authPassword) {
        setAuthError('Please enter your email and password.');
        return;
      }
      setAuthLoading(true);
      try {
        const { data, error: signInError } = await supabase.auth.signInWithPassword({
          email: cleanEmail,
          password: authPassword,
        });
        if (signInError) {
          setAuthError(signInError.message || 'Invalid email or password.');
          return;
        }

        const signedUser = data.user;
        let fetchedProfile: any = null;
        if (signedUser?.id) {
          await ensureProfileForAuthenticatedUser(signedUser, {
            email: signedUser.email || cleanEmail,
          });
          const { data: prof } = await supabase
            .from('profiles')
            .select('*')
            .eq('id', signedUser.id)
            .maybeSingle();
          fetchedProfile = prof;
        }

        const resolvedName =
          fetchedProfile?.full_name ||
          `${fetchedProfile?.first_name || ''} ${fetchedProfile?.last_name || ''}`.trim() ||
          signedUser?.user_metadata?.full_name ||
          `${signedUser?.user_metadata?.first_name || ''} ${signedUser?.user_metadata?.last_name || ''}`.trim() ||
          cleanEmail.split('@')[0];
        const resolvedEmail = signedUser?.email || cleanEmail;
        const resolvedPhone = fetchedProfile?.phone || signedUser?.user_metadata?.phone || '';

        setFullName(resolvedName);
        setEmail(resolvedEmail);
        setPhone(resolvedPhone);

        if (hasAssignedBuses) {
          setFlowStep('checkout');
        } else if (resolvedPhone.trim().length >= 6) {
          await executeTripBooking({
            name: resolvedName,
            email: resolvedEmail,
            phone: resolvedPhone,
          });
        } else {
          setFlowStep('details');
        }
      } catch (err: any) {
        setAuthError(err?.message || 'Could not sign in. Please try again.');
      } finally {
        setAuthLoading(false);
      }
    }
  };

  const handleDetailsSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await executeTripBooking();
  };

  const usingFallbackSeatFlow = Boolean(!hasAssignedBuses && !isMatchedEventSoldOut && !submitted);

  // Live Realtime + 3s poll + window focus sync for Case 2 32-seater coach locking
  useEffect(() => {
    if (!isOpen || !usingFallbackSeatFlow) return;
    void fetchTripSeats(false);

    const poll = window.setInterval(() => {
      void fetchTripSeats(true);
    }, 3000);

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        void fetchTripSeats(true);
      }
    };
    window.addEventListener('focus', handleVisibilityOrFocus);
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);

    const channel = supabase
      .channel(`trip-coach-live-${tripScopeKey}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'trip_seat_status_public',
          filter: `scope_key=eq.${tripScopeKey}`,
        },
        () => {
          void fetchTripSeats(true);
        }
      )
      .subscribe();

    return () => {
      window.clearInterval(poll);
      window.removeEventListener('focus', handleVisibilityOrFocus);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
      void supabase.removeChannel(channel);
    };
  }, [isOpen, usingFallbackSeatFlow, tripScopeKey, fetchTripSeats]);

  const prevTripCountdownRef = useRef<number>(0);
  useEffect(() => {
    if (!tripHoldExpiresAt || submitted) {
      setTripCountdownSeconds(0);
      prevTripCountdownRef.current = 0;
      return;
    }
    const targetMs = new Date(tripHoldExpiresAt).getTime();
    if (!Number.isFinite(targetMs)) {
      setTripCountdownSeconds(0);
      prevTripCountdownRef.current = 0;
      return;
    }
    const tick = () => {
      const sec = Math.max(0, Math.floor((targetMs - Date.now()) / 1000));
      setTripCountdownSeconds(sec);
      if (prevTripCountdownRef.current > 0 && sec === 0 && !submitted) {
        setSeatNotice({
          type: 'error',
          message: 'Your temporary seat hold expired. Please re-select available seats.',
        });
        setFlowStep('seats');
        void fetchTripSeats(true);
      }
      prevTripCountdownRef.current = sec;
    };
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [tripHoldExpiresAt, submitted, fetchTripSeats]);

  useEffect(() => {
    if (!isOpen || hasAssignedBuses || submitted || localSelectedSeats.length === 0) return;
    const handleUnload = () => {
      try {
        navigator.sendBeacon?.(
          '/api/trip-booking/seats/release',
          JSON.stringify({
            scopeKey: tripScopeKey,
            coachPreset: COACH_PRESET_KEY,
            holdToken,
          })
        );
      } catch {
        // ignore
      }
    };
    window.addEventListener('pagehide', handleUnload);
    window.addEventListener('beforeunload', handleUnload);
    return () => {
      window.removeEventListener('pagehide', handleUnload);
      window.removeEventListener('beforeunload', handleUnload);
    };
  }, [isOpen, hasAssignedBuses, submitted, localSelectedSeats.length, tripScopeKey, holdToken]);

  const displayTitle = hasAssignedBuses
    ? busContext?.event?.title || matchedEvent?.title || packageTitle
    : packageTitle || activeEvent?.title || 'Certified Experience';

  const displayDestination = hasAssignedBuses
    ? busContext?.event?.location || destination
    : destination || 'Kenya';

  const displayDate = useMemo(() => {
    if (hasAssignedBuses && busContext?.event?.event_date) {
      const parsedEventDate = new Date(busContext.event.event_date);
      if (!Number.isNaN(parsedEventDate.getTime())) {
        return parsedEventDate.toLocaleDateString('en-US', {
          month: 'short',
          day: 'numeric',
          year: 'numeric',
        });
      }
    }
    if (travelDate) {
      const parsed = new Date(`${travelDate}T00:00:00`);
      if (!Number.isNaN(parsed.getTime())) {
        return parsed.toLocaleDateString('en-US', {
          month: 'short',
          day: 'numeric',
          year: 'numeric',
        });
      }
    }
    return travelDate || '';
  }, [hasAssignedBuses, busContext?.event?.event_date, travelDate]);

  const fallbackFareEstimate = useMemo(
    () =>
      localSelectedSeats.reduce(
        (sum, seatNum) => sum + (coachBusGrid.seatMapByNumber[seatNum]?.unitPrice ?? fallbackBasePrice),
        0
      ),
    [localSelectedSeats, coachBusGrid, fallbackBasePrice]
  );

  const activeSelectedSeats = hasAssignedBuses ? mySelectedSeats : localSelectedSeats;
  const activeHoldSeconds = hasAssignedBuses ? countdownSeconds : tripCountdownSeconds;

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          role="dialog"
          aria-modal="true"
          aria-labelledby="booking-modal-title"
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
            {/* Confirmed States */}
            {hasAssignedBuses && flowStep === 'confirmed' && confirmedBooking ? (
              <div className="w-full max-w-2xl mx-auto min-w-0 space-y-6">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#FF6A00]">
                      Live Bus Seat Reservation · Confirmed
                    </div>
                    <h3
                      id="booking-modal-title"
                      className="font-['Poppins'] font-black text-slate-950 dark:text-white mt-1 leading-tight break-words"
                      style={{ fontSize: 'clamp(1.35rem, 3.4vw, 2rem)', textWrap: 'balance' }}
                    >
                      {displayTitle}
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmedBooking(null);
                      onClose();
                    }}
                    aria-label="Close modal"
                    className="shrink-0 min-w-[44px] min-h-[44px] w-11 h-11 rounded-full bg-black/[0.06] dark:bg-white/[0.08] text-slate-800 dark:text-white hover:bg-black hover:text-white dark:hover:bg-white dark:hover:text-black flex items-center justify-center transition-colors cursor-pointer"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                <EventTicketPass
                  confirmation={confirmedBooking}
                  onClose={() => {
                    setConfirmedBooking(null);
                    onClose();
                  }}
                />
              </div>
            ) : submitted ? (
              <div className="w-full max-w-xl mx-auto my-auto text-center py-10 space-y-5 min-w-0">
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={onClose}
                    aria-label="Close modal"
                    className="min-w-[44px] min-h-[44px] w-11 h-11 rounded-full bg-black/[0.06] dark:bg-white/[0.08] text-slate-800 dark:text-white hover:bg-black hover:text-white dark:hover:bg-white dark:hover:text-black flex items-center justify-center transition-colors cursor-pointer"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
                <CheckCircle2 className="w-16 h-16 text-[#FF6A00] mx-auto" />
                <h3
                  id="booking-modal-title"
                  className="font-['Poppins'] font-black text-2xl sm:text-3xl text-slate-950 dark:text-white"
                >
                  Booking Confirmed!
                </h3>
                {localSelectedSeats.length > 0 && (
                  <p className="text-sm font-bold text-[#FF6A00] font-mono tabular-nums">
                    Seats Booked: {localSelectedSeats.join(', ')}
                  </p>
                )}
                <p className="text-base text-slate-600 dark:text-white/80 leading-relaxed">
                  Thank you {fullName}! Your seat(s) for {displayTitle} are confirmed. Our team will reach out on{' '}
                  {phone}.
                </p>
                {needsEmailVerificationNotice && (
                  <p className="text-xs text-emerald-600 dark:text-emerald-400 font-semibold">
                    Your account was created — please check your email inbox to confirm your account.
                  </p>
                )}
                <button
                  type="button"
                  onClick={onClose}
                  className="min-h-[48px] px-8 py-3 rounded-xl bg-[#FF6A00] hover:bg-[#ff7e24] text-[#08121B] text-xs font-black uppercase tracking-wider cursor-pointer transition-colors"
                >
                  Done
                </button>
              </div>
            ) : (
              <>
                {/* =================================================================
                    1. EVENT NAME AND DESTINATION  &  2. CLOSE BUTTON
                   ================================================================= */}
                <header className="flex items-start justify-between gap-3 sm:gap-6 mb-5 sm:mb-7 min-w-0">
                  <div className="min-w-0 flex-1">
                    <div className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#FF6A00] flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span>
                        {hasAssignedBuses ? 'Live Bus Seat Reservation' : 'Select Your Coach Seat'}
                      </span>
                      {hasAssignedBuses && (
                        <>
                          <span aria-hidden="true" className="opacity-45">
                            ·
                          </span>
                          <span className={realtimeLive ? 'text-emerald-600 dark:text-emerald-400' : 'opacity-75'}>
                            {realtimeLive ? 'Live Sync Active' : 'Synced'}
                          </span>
                        </>
                      )}
                      {!hasAssignedBuses && tripSeatLoading && (
                        <>
                          <span aria-hidden="true" className="opacity-45">
                            ·
                          </span>
                          <span>Syncing live seats</span>
                        </>
                      )}
                    </div>

                    <h3
                      id="booking-modal-title"
                      className="font-['Poppins'] font-black leading-[1.14] tracking-tight text-slate-950 dark:text-white mt-1.5 break-words"
                      style={{ fontSize: 'clamp(1.3rem, 3.4vw, 2rem)', textWrap: 'balance' }}
                    >
                      {displayTitle}
                    </h3>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs sm:text-sm text-slate-600 dark:text-[#F4E8D2]/75 mt-2">
                      <span className="inline-flex items-center gap-1.5 min-w-0">
                        <MapPin className="w-3.5 h-3.5 text-[#FF6A00] shrink-0" />
                        <span className="truncate">{displayDestination}</span>
                      </span>
                      {displayDate && (
                        <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                          <Calendar className="w-3.5 h-3.5 text-[#FF6A00] shrink-0" />
                          <span>{displayDate}</span>
                        </span>
                      )}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => void handleCloseWithCleanup()}
                    aria-label="Close modal"
                    className="shrink-0 min-w-[44px] min-h-[44px] w-11 h-11 rounded-full bg-black/[0.06] dark:bg-white/[0.08] text-slate-800 dark:text-white hover:bg-black hover:text-white dark:hover:bg-white dark:hover:text-black flex items-center justify-center transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-[#FF6A00]"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </header>

                {/* Loading / Sold Out / Empty States */}
                {isMatchedEventSoldOut ? (
                  <div className="py-12 text-center max-w-md mx-auto space-y-3">
                    <Calendar className="w-12 h-12 text-red-500 mx-auto opacity-80" />
                    <p className="font-bold uppercase tracking-wider text-red-600 dark:text-red-400 text-sm">
                      Sold Out
                    </p>
                    <p className="text-sm text-slate-600 dark:text-white/75 leading-relaxed">
                      This event has already ended and bookings are closed.
                    </p>
                  </div>
                ) : isEventBusFlow && loadingBusContext && !busContext ? (
                  <div className="py-20 flex flex-col items-center justify-center gap-3 text-center">
                    <div className="w-10 h-10 border-4 border-[#FF6A00] border-t-transparent rounded-full animate-spin" />
                    <p className="text-sm font-medium text-slate-600 dark:text-[#F4E8D2]/75">
                      Loading live bus seating &amp; seat availability...
                    </p>
                  </div>
                ) : !isEventBusFlow && !activeEvent && !packageTitle && !isLoadingEvents ? (
                  <div className="py-12 text-center max-w-md mx-auto space-y-3">
                    <Calendar className="w-12 h-12 text-slate-500 dark:text-white/60 mx-auto" />
                    <p className="font-semibold text-base text-slate-900 dark:text-white">No Active Events</p>
                    <p className="text-sm text-slate-600 dark:text-white/75">
                      There are currently no active events available for booking.
                    </p>
                  </div>
                ) : flowStep === 'auth' ? (
                  /* =================================================================
                     INLINE ACCOUNT CREATION / SIGN IN TO COMPLETE SEAT BOOKING
                     ================================================================= */
                  <div className="w-full max-w-xl mx-auto space-y-5 min-w-0">
                    {activeSelectedSeats.length > 0 && activeHoldSeconds > 0 && (
                      <div className="py-2.5 px-3.5 rounded-xl bg-[#FF6A00]/12 flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div className="flex items-center gap-2 text-slate-900 dark:text-[#F4E8D2] font-semibold">
                          <Clock className="w-4 h-4 text-[#FF6A00] shrink-0" />
                          <span>
                            Holding seat(s):{' '}
                            <strong className="text-[#FF6A00] font-mono tabular-nums">
                              {activeSelectedSeats.join(', ')}
                            </strong>
                          </span>
                        </div>
                        <span className="font-mono font-black text-xs tabular-nums px-2.5 py-1 rounded-lg bg-[#FF6A00] text-[#08121B]">
                          {formatCountdown(activeHoldSeconds)}
                        </span>
                      </div>
                    )}

                    <div className="space-y-1">
                      <h4 className="font-['Poppins'] font-black text-lg sm:text-xl text-slate-950 dark:text-white">
                        {authMode === 'register'
                          ? 'Create an account to complete your booking'
                          : 'Sign in to complete your booking'}
                      </h4>
                      <p className="text-xs sm:text-sm text-slate-600 dark:text-white/70">
                        Your selected seat(s) stay reserved while you{' '}
                        {authMode === 'register' ? 'create your Certified Adventures account.' : 'sign in.'}
                      </p>
                    </div>

                    <div
                      role="tablist"
                      aria-label="Account option"
                      className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-black/[0.05] dark:bg-white/[0.06]"
                    >
                      <button
                        type="button"
                        role="tab"
                        aria-selected={authMode === 'register'}
                        onClick={() => {
                          setAuthMode('register');
                          setAuthError(null);
                        }}
                        className={`min-h-[44px] px-3 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer flex items-center justify-center gap-1.5 ${
                          authMode === 'register'
                            ? 'bg-[#FF6A00] text-[#08121B]'
                            : 'text-slate-700 dark:text-white/80'
                        }`}
                      >
                        <UserPlus className="w-3.5 h-3.5 shrink-0" />
                        <span>Create Account</span>
                      </button>
                      <button
                        type="button"
                        role="tab"
                        aria-selected={authMode === 'login'}
                        onClick={() => {
                          setAuthMode('login');
                          setAuthError(null);
                        }}
                        className={`min-h-[44px] px-3 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer flex items-center justify-center gap-1.5 ${
                          authMode === 'login'
                            ? 'bg-[#FF6A00] text-[#08121B]'
                            : 'text-slate-700 dark:text-white/80'
                        }`}
                      >
                        <LogIn className="w-3.5 h-3.5 shrink-0" />
                        <span>Sign In</span>
                      </button>
                    </div>

                    {(authError || errorMsg) && (
                      <div className="py-3 px-4 rounded-xl bg-red-500/12 text-red-700 dark:text-red-200 text-xs flex items-start gap-2.5">
                        <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                        <span>{authError || errorMsg}</span>
                      </div>
                    )}

                    <form onSubmit={handleInlineAuthSubmit} className="space-y-4">
                      {authMode === 'register' ? (
                        <>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                            <div className="space-y-1.5">
                              <label className="text-xs font-bold text-slate-900 dark:text-white block">
                                First Name
                              </label>
                              <input
                                type="text"
                                required
                                value={authFirstName}
                                onChange={(e) => setAuthFirstName(e.target.value)}
                                placeholder="Mwangi"
                                className="glass-input w-full min-h-[48px] px-4 py-3 rounded-xl text-base text-slate-950 dark:text-white"
                              />
                            </div>
                            <div className="space-y-1.5">
                              <label className="text-xs font-bold text-slate-900 dark:text-white block">
                                Last Name
                              </label>
                              <input
                                type="text"
                                value={authLastName}
                                onChange={(e) => setAuthLastName(e.target.value)}
                                placeholder="Wachira"
                                className="glass-input w-full min-h-[48px] px-4 py-3 rounded-xl text-base text-slate-950 dark:text-white"
                              />
                            </div>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                            <div className="space-y-1.5">
                              <label className="text-xs font-bold text-slate-900 dark:text-white block">
                                Email Address
                              </label>
                              <input
                                type="email"
                                required
                                value={authEmail}
                                onChange={(e) => setAuthEmail(e.target.value)}
                                placeholder="mwangi@example.com"
                                className="glass-input w-full min-h-[48px] px-4 py-3 rounded-xl text-base text-slate-950 dark:text-white"
                              />
                            </div>
                            <div className="space-y-1.5">
                              <label className="text-xs font-bold text-slate-900 dark:text-white block">
                                Phone / WhatsApp
                              </label>
                              <input
                                type="tel"
                                required
                                value={authPhone}
                                onChange={(e) => setAuthPhone(e.target.value)}
                                placeholder="+254 712 345 678"
                                className="glass-input w-full min-h-[48px] px-4 py-3 rounded-xl text-base text-slate-950 dark:text-white"
                              />
                            </div>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                            <div className="space-y-1.5">
                              <label className="text-xs font-bold text-slate-900 dark:text-white block">
                                Password
                              </label>
                              <div className="relative">
                                <input
                                  type={showAuthPassword ? 'text' : 'password'}
                                  required
                                  minLength={6}
                                  value={authPassword}
                                  onChange={(e) => setAuthPassword(e.target.value)}
                                  placeholder="Min. 6 characters"
                                  className="glass-input w-full min-h-[48px] pl-4 pr-11 py-3 rounded-xl text-base text-slate-950 dark:text-white"
                                />
                                <button
                                  type="button"
                                  onClick={() => setShowAuthPassword((v) => !v)}
                                  aria-label={showAuthPassword ? 'Hide password' : 'Show password'}
                                  className="absolute right-2 top-1/2 -translate-y-1/2 p-2 text-slate-500 dark:text-white/60 cursor-pointer"
                                >
                                  {showAuthPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                                </button>
                              </div>
                            </div>
                            <div className="space-y-1.5">
                              <label className="text-xs font-bold text-slate-900 dark:text-white block">
                                Confirm Password
                              </label>
                              <input
                                type={showAuthPassword ? 'text' : 'password'}
                                required
                                minLength={6}
                                value={authConfirmPassword}
                                onChange={(e) => setAuthConfirmPassword(e.target.value)}
                                placeholder="Repeat password"
                                className="glass-input w-full min-h-[48px] px-4 py-3 rounded-xl text-base text-slate-950 dark:text-white"
                              />
                            </div>
                          </div>

                          {isCaptchaConfigured && (
                            <CaptchaField
                              onTokenChange={setCaptchaToken}
                              resetSignal={captchaResetSignal}
                            />
                          )}
                        </>
                      ) : (
                        <div className="space-y-4">
                          <div className="space-y-1.5">
                            <label className="text-xs font-bold text-slate-900 dark:text-white block">
                              Email Address
                            </label>
                            <input
                              type="email"
                              required
                              value={authEmail}
                              onChange={(e) => setAuthEmail(e.target.value)}
                              placeholder="mwangi@example.com"
                              className="glass-input w-full min-h-[48px] px-4 py-3 rounded-xl text-base text-slate-950 dark:text-white"
                            />
                          </div>
                          <div className="space-y-1.5">
                            <label className="text-xs font-bold text-slate-900 dark:text-white block">
                              Password
                            </label>
                            <div className="relative">
                              <input
                                type={showAuthPassword ? 'text' : 'password'}
                                required
                                value={authPassword}
                                onChange={(e) => setAuthPassword(e.target.value)}
                                placeholder="Your password"
                                className="glass-input w-full min-h-[48px] pl-4 pr-11 py-3 rounded-xl text-base text-slate-950 dark:text-white"
                              />
                              <button
                                type="button"
                                onClick={() => setShowAuthPassword((v) => !v)}
                                aria-label={showAuthPassword ? 'Hide password' : 'Show password'}
                                className="absolute right-2 top-1/2 -translate-y-1/2 p-2 text-slate-500 dark:text-white/60 cursor-pointer"
                              >
                                {showAuthPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                              </button>
                            </div>
                          </div>
                        </div>
                      )}

                      <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-between gap-3 pt-2">
                        <button
                          type="button"
                          disabled={authLoading || isSubmitting}
                          onClick={() => setFlowStep('seats')}
                          className="min-h-[44px] px-4 py-2.5 rounded-xl bg-black/[0.05] dark:bg-white/[0.06] text-xs font-bold text-slate-800 dark:text-white hover:bg-black/10 dark:hover:bg-white/10 flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <ArrowLeft className="w-3.5 h-3.5" />
                          <span>Back to Seats</span>
                        </button>

                        <button
                          type="submit"
                          disabled={authLoading || isSubmitting}
                          className="min-h-[48px] px-6 py-3.5 rounded-xl bg-[#FF6A00] hover:bg-[#ff7e24] text-[#08121B] font-black text-xs uppercase tracking-wider shadow-lg shadow-[#FF6A00]/25 disabled:opacity-50 flex items-center justify-center gap-2 cursor-pointer"
                        >
                          {authMode === 'register' ? (
                            <UserPlus className="w-4 h-4 shrink-0" />
                          ) : (
                            <LogIn className="w-4 h-4 shrink-0" />
                          )}
                          <span>
                            {authLoading || isSubmitting
                              ? authMode === 'register'
                                ? 'Creating Account & Booking...'
                                : 'Signing In & Booking...'
                              : hasAssignedBuses
                              ? authMode === 'register'
                                ? 'Create Account & Continue'
                                : 'Sign In & Continue'
                              : authMode === 'register'
                              ? `Create Account & Book (${activeSelectedSeats.length})`
                              : `Sign In & Book (${activeSelectedSeats.length})`}
                          </span>
                        </button>
                      </div>
                    </form>
                  </div>
                ) : hasAssignedBuses && flowStep === 'checkout' && activeBus ? (
                  /* =================================================================
                     EVENT CHECKOUT & PAYMENT STEP (Case 1)
                     ================================================================= */
                  <form onSubmit={handleEventCheckoutSubmit} className="w-full max-w-2xl mx-auto space-y-6 min-w-0">
                    {(seatNotice || busContextError) && (
                      <div
                        className={`py-3 px-4 rounded-xl text-xs flex items-start gap-2.5 ${
                          seatNotice?.type === 'info'
                            ? 'bg-sky-500/12 text-sky-700 dark:text-sky-200'
                            : 'bg-red-500/12 text-red-700 dark:text-red-200'
                        }`}
                      >
                        <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                        <span className="flex-1">
                          {toErrorMessage(seatNotice?.message || busContextError, 'Unable to update your booking.')}
                        </span>
                      </div>
                    )}

                    {mySelectedSeats.length > 0 && countdownSeconds > 0 && (
                      <div className="py-2.5 px-4 rounded-xl bg-[#FF6A00]/12 flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div className="flex items-center gap-2 font-semibold text-slate-900 dark:text-[#F4E8D2]">
                          <Clock className="w-4 h-4 text-[#FF6A00] shrink-0" />
                          <span>
                            Holding <strong className="text-[#FF6A00]">{mySelectedSeats.length}</strong> seat(s):{' '}
                            <span className="font-mono font-bold tabular-nums">{mySelectedSeats.join(', ')}</span>
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="text-[11px] uppercase tracking-wider text-slate-500 dark:text-white/60 font-bold">
                            Expires in
                          </span>
                          <span
                            className={`font-mono font-black text-sm tabular-nums px-2.5 py-0.5 rounded-lg ${
                              countdownSeconds <= 90 ? 'bg-red-500 text-white' : 'bg-[#FF6A00] text-[#08121B]'
                            }`}
                          >
                            {formatCountdown(countdownSeconds)}
                          </span>
                        </div>
                      </div>
                    )}

                    <div className="py-3 space-y-2.5 text-sm">
                      <div className="flex flex-wrap items-center justify-between gap-2 font-bold text-slate-950 dark:text-white">
                        <span>{activeBus.display_name}</span>
                        <span className="text-[#FF6A00] tabular-nums">
                          {selectedSeatDetails.length} {selectedSeatDetails.length === 1 ? 'Ticket' : 'Tickets'}
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-600 dark:text-white/75">
                        {selectedSeatDetails.map((s) => (
                          <span key={s.seatNumber} className="font-semibold tabular-nums">
                            Seat {s.seatNumber} ({s.categoryLabel}) · {currency} {s.unitPrice.toLocaleString()}
                          </span>
                        ))}
                      </div>
                      <div className="pt-1 flex items-center justify-between text-base font-black text-slate-950 dark:text-white tabular-nums">
                        <span>Server-Verified Total</span>
                        <span className="text-[#FF6A00]">
                          {currency} {totalAmount.toLocaleString()}
                        </span>
                      </div>
                    </div>

                    <div className="space-y-4">
                      <div>
                        <label className="text-xs font-bold text-slate-900 dark:text-white block mb-1.5">
                          Lead Passenger Full Name
                        </label>
                        <input
                          type="text"
                          required
                          value={fullName}
                          onChange={(e) => setFullName(e.target.value)}
                          placeholder="e.g. Mwangi Wachira"
                          className="glass-input w-full min-h-[48px] px-4 py-3 rounded-xl text-base text-slate-900 dark:text-white"
                        />
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                          <label className="text-xs font-bold text-slate-900 dark:text-white block mb-1.5">
                            Email Address (for QR Tickets)
                          </label>
                          <input
                            type="email"
                            required
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            placeholder="mwangi@example.com"
                            className="glass-input w-full min-h-[48px] px-4 py-3 rounded-xl text-base text-slate-900 dark:text-white"
                          />
                        </div>
                        <div>
                          <label className="text-xs font-bold text-slate-900 dark:text-white block mb-1.5">
                            Phone / M-Pesa Number
                          </label>
                          <input
                            type="tel"
                            required
                            value={phone}
                            onChange={(e) => setPhone(e.target.value)}
                            placeholder="+254 712 345 678"
                            className="glass-input w-full min-h-[48px] px-4 py-3 rounded-xl text-base text-slate-900 dark:text-white"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="text-xs font-bold text-slate-900 dark:text-white block mb-2">
                          Payment Method
                        </label>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                          <button
                            type="button"
                            onClick={() => setPaymentProvider('mpesa')}
                            className={`min-h-[52px] px-3.5 py-2.5 rounded-xl text-left flex items-center gap-2.5 transition-colors cursor-pointer ${
                              paymentProvider === 'mpesa'
                                ? 'bg-[#FF6A00]/20 text-slate-950 dark:text-white border border-[#FF6A00]'
                                : 'bg-black/[0.04] dark:bg-white/[0.05] text-slate-700 dark:text-white/75 border border-transparent'
                            }`}
                          >
                            <Smartphone className="w-4 h-4 text-emerald-500 shrink-0" />
                            <div className="min-w-0">
                              <div className="text-xs font-bold">M-Pesa</div>
                              <div className="text-[11px] opacity-70 truncate">
                                {busContext?.paymentProviders?.mpesa ? 'STK Push' : 'Instant Verify'}
                              </div>
                            </div>
                          </button>

                          <button
                            type="button"
                            onClick={() => setPaymentProvider('paystack')}
                            className={`min-h-[52px] px-3.5 py-2.5 rounded-xl text-left flex items-center gap-2.5 transition-colors cursor-pointer ${
                              paymentProvider === 'paystack'
                                ? 'bg-[#FF6A00]/20 text-slate-950 dark:text-white border border-[#FF6A00]'
                                : 'bg-black/[0.04] dark:bg-white/[0.05] text-slate-700 dark:text-white/75 border border-transparent'
                            }`}
                          >
                            <CreditCard className="w-4 h-4 text-sky-500 shrink-0" />
                            <div className="min-w-0">
                              <div className="text-xs font-bold">Card / Paystack</div>
                              <div className="text-[11px] opacity-70 truncate">
                                {busContext?.paymentProviders?.paystack ? 'Live Checkout' : 'Instant Verify'}
                              </div>
                            </div>
                          </button>

                          <button
                            type="button"
                            onClick={() => setPaymentProvider('instant_checkout')}
                            className={`min-h-[52px] px-3.5 py-2.5 rounded-xl text-left flex items-center gap-2.5 transition-colors cursor-pointer ${
                              paymentProvider === 'instant_checkout'
                                ? 'bg-[#FF6A00]/20 text-slate-950 dark:text-white border border-[#FF6A00]'
                                : 'bg-black/[0.04] dark:bg-white/[0.05] text-slate-700 dark:text-white/75 border border-transparent'
                            }`}
                          >
                            <ShieldCheck className="w-4 h-4 text-[#FF6A00] shrink-0" />
                            <div className="min-w-0">
                              <div className="text-xs font-bold">Express Confirm</div>
                              <div className="text-[11px] opacity-70 truncate">Server Verified</div>
                            </div>
                          </button>
                        </div>
                      </div>

                      <div>
                        <label className="text-xs font-bold text-slate-900 dark:text-white block mb-1.5">
                          Pickup / Special Request (Optional)
                        </label>
                        <input
                          type="text"
                          value={notes}
                          onChange={(e) => setNotes(e.target.value)}
                          placeholder="Boarding point preference or notes..."
                          className="glass-input w-full min-h-[48px] px-4 py-3 rounded-xl text-base text-slate-900 dark:text-white"
                        />
                      </div>
                    </div>

                    <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-between gap-3 pt-2">
                      <div className="flex items-center gap-2.5">
                        <button
                          type="button"
                          disabled={paymentProcessing}
                          onClick={() => setFlowStep('seats')}
                          className="min-h-[44px] px-4 py-2.5 rounded-xl bg-black/[0.05] dark:bg-white/[0.06] text-xs font-bold text-slate-800 dark:text-white hover:bg-black/10 dark:hover:bg-white/10 flex items-center gap-1.5 cursor-pointer"
                        >
                          <ArrowLeft className="w-3.5 h-3.5" />
                          <span>Edit Seats</span>
                        </button>
                        <button
                          type="button"
                          disabled={paymentProcessing}
                          onClick={() => void handleCloseWithCleanup()}
                          className="min-h-[44px] px-4 py-2.5 rounded-xl bg-red-500/10 text-xs font-bold text-red-600 dark:text-red-400 hover:bg-red-500/20 cursor-pointer"
                        >
                          Cancel Hold
                        </button>
                      </div>

                      <button
                        type="submit"
                        disabled={paymentProcessing || mySelectedSeats.length === 0}
                        className="min-h-[48px] px-6 py-3.5 rounded-xl bg-[#FF6A00] hover:bg-[#ff7e24] text-[#08121B] font-black text-xs uppercase tracking-wider shadow-lg shadow-[#FF6A00]/25 disabled:opacity-50 flex items-center justify-center gap-2 cursor-pointer"
                      >
                        <ShieldCheck className="w-4 h-4 shrink-0" />
                        <span>
                          {paymentProcessing
                            ? 'Verifying & Issuing Tickets...'
                            : `Pay ${currency} ${totalAmount.toLocaleString()} & Confirm`}
                        </span>
                      </button>
                    </div>
                  </form>
                ) : flowStep === 'details' ? (
                  /* =================================================================
                     CONTACT COMPLETION FORM (Signed-in user missing phone/name)
                     ================================================================= */
                  <form onSubmit={handleDetailsSubmit} className="w-full max-w-2xl mx-auto space-y-4 min-w-0">
                    {errorMsg && (
                      <div className="py-3 px-4 rounded-xl bg-red-500/12 text-red-700 dark:text-red-200 text-xs flex items-start gap-2.5">
                        <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                        <span>{errorMsg}</span>
                      </div>
                    )}

                    <div className="rounded-xl bg-black/[0.04] dark:bg-white/[0.05] p-3.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="min-w-0">
                        <div className="font-bold text-slate-900 dark:text-white">
                          {BUS_LAYOUT_PRESETS[COACH_PRESET_KEY].label}
                        </div>
                        <div className="text-slate-600 dark:text-white/75 mt-0.5">
                          Selected Seats:{' '}
                          <strong className="text-[#FF6A00] font-mono tabular-nums">
                            {localSelectedSeats.join(', ')}
                          </strong>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setFlowStep('seats')}
                        className="min-h-[40px] px-3.5 py-2 rounded-xl bg-black/[0.06] dark:bg-white/[0.08] font-bold text-slate-800 dark:text-white hover:bg-black/10 dark:hover:bg-white/15 flex items-center gap-1.5 cursor-pointer"
                      >
                        <ArrowLeft className="w-3.5 h-3.5" />
                        <span>Change Seats</span>
                      </button>
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-xs font-bold text-slate-900 dark:text-white block">Full Name</label>
                      <input
                        type="text"
                        required
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="e.g. Mwangi Wachira"
                        className="glass-input w-full min-h-[48px] px-4 py-3 rounded-xl text-base text-slate-950 dark:text-white"
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="space-y-1.5">
                        <label className="text-xs font-bold text-slate-900 dark:text-white block">Email Address</label>
                        <input
                          type="email"
                          required
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          placeholder="mwangi@example.com"
                          className="glass-input w-full min-h-[48px] px-4 py-3 rounded-xl text-base text-slate-950 dark:text-white"
                        />
                      </div>

                      <div className="space-y-1.5">
                        <label className="text-xs font-bold text-slate-900 dark:text-white block">
                          Phone / WhatsApp
                        </label>
                        <input
                          type="tel"
                          required
                          minLength={6}
                          value={phone}
                          onChange={(e) => setPhone(e.target.value)}
                          placeholder="+254 711 000 000"
                          className="glass-input w-full min-h-[48px] px-4 py-3 rounded-xl text-base text-slate-950 dark:text-white"
                        />
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={isSubmitting || localSelectedSeats.length === 0}
                      className="w-full min-h-[48px] py-3.5 px-6 rounded-xl font-['Poppins'] text-xs font-black uppercase tracking-wider bg-[#FF6A00] hover:bg-[#ff7e24] text-[#08121B] shadow-lg shadow-[#FF6A00]/25 transition-colors flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      <span>{isSubmitting ? 'Booking Seat(s)...' : `Book ${localSelectedSeats.length} Seat(s)`}</span>
                    </button>
                  </form>
                ) : (
                  /* =================================================================
                     UNIFIED CARDLESS 32-SEAT SELECTION VIEW
                     ================================================================= */
                  <div className="grid grid-cols-1 lg:grid-cols-12 lg:grid-rows-[auto_1fr] gap-y-7 lg:gap-x-10 lg:gap-y-6 items-start min-w-0">
                    {/* Column 1 Top on Desktop / First on Mobile: Coach Configuration & Alerts */}
                    <div className="lg:col-span-5 lg:col-start-1 lg:row-start-1 space-y-4 min-w-0">
                      {/* Error / Conflict Notification */}
                      {(errorMsg || seatNotice || busContextError) && (
                        <div
                          className={`py-3 px-4 rounded-xl text-xs flex items-start justify-between gap-2.5 ${
                            seatNotice?.type === 'info'
                              ? 'bg-sky-500/12 text-sky-700 dark:text-sky-200'
                              : 'bg-red-500/12 text-red-700 dark:text-red-200'
                          }`}
                        >
                          <div className="flex items-start gap-2.5 min-w-0">
                            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                            <span className="break-words">
                              {toErrorMessage(
                                errorMsg || seatNotice?.message || busContextError,
                                'Unable to update your seat selection right now. Please try again.'
                              )}
                            </span>
                          </div>
                          {(seatNotice?.onRetry || busContextError) && (
                            <button
                              type="button"
                              onClick={() => {
                                if (seatNotice?.onRetry) {
                                  seatNotice.onRetry();
                                } else {
                                  void refreshContext();
                                }
                              }}
                              className="shrink-0 px-2.5 py-1 rounded-lg bg-red-600/20 hover:bg-red-600/30 font-bold text-[11px] uppercase tracking-wider cursor-pointer transition-colors"
                            >
                              Retry
                            </button>
                          )}
                        </div>
                      )}

                      {/* Active Hold Countdown */}
                      {activeSelectedSeats.length > 0 && activeHoldSeconds > 0 && (
                        <div className="py-2.5 px-3.5 rounded-xl bg-[#FF6A00]/12 flex flex-wrap items-center justify-between gap-2 text-xs">
                          <div className="flex items-center gap-2 text-slate-900 dark:text-[#F4E8D2] font-semibold min-w-0">
                            <Clock className="w-4 h-4 text-[#FF6A00] shrink-0" />
                            <span className="truncate">
                              Holding{' '}
                              <strong className="text-[#FF6A00] tabular-nums">{activeSelectedSeats.length}</strong>{' '}
                              seat(s):{' '}
                              <span className="font-mono font-bold tabular-nums">
                                {activeSelectedSeats.join(', ')}
                              </span>
                            </span>
                          </div>
                          <span
                            className={`font-mono font-black text-xs tabular-nums px-2.5 py-1 rounded-lg ${
                              activeHoldSeconds <= 90 ? 'bg-red-500 text-white' : 'bg-[#FF6A00] text-[#08121B]'
                            }`}
                          >
                            {formatCountdown(activeHoldSeconds)}
                          </span>
                        </div>
                      )}

                      {/* Coach Configuration Selector (32-Seater 2+1 Coach or Assigned Event Buses) */}
                      {hasAssignedBuses && activeBus ? (
                        <div className="space-y-2.5">
                          <div className="text-[11px] font-bold uppercase tracking-[0.14em] text-slate-500 dark:text-white/55">
                            Coach &amp; Bus Selection ({busContext?.buses.length})
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-2">
                            {busContext?.buses.map((bus) => {
                              const busGrid = generateBusGrid(
                                bus.layout_config,
                                bus.ticket_price,
                                bus.category_prices
                              );
                              const rawBusStates = busContext.seatStates?.[bus.event_bus_id];
                              const busStates: Record<string, LiveSeatStatusEntry> =
                                rawBusStates && typeof rawBusStates === 'object' ? rawBusStates : {};
                              const unavailableCount = Object.values(busStates).filter(
                                (s) => s && (s.state === 'BOOKED' || s.state === 'UNAVAILABLE' || s.state === 'HELD')
                              ).length;
                              const freeCount = Math.max(0, busGrid.bookableSeatCount - unavailableCount);
                              const isCurrent = bus.event_bus_id === activeBus.event_bus_id;

                              return (
                                <button
                                  key={bus.event_bus_id}
                                  type="button"
                                  onClick={() => void handleSwitchBus(bus.event_bus_id)}
                                  className={`min-h-[48px] text-left px-3.5 py-3 rounded-xl transition-colors cursor-pointer ${
                                    isCurrent
                                      ? 'bg-[#FF6A00]/20 text-slate-950 dark:text-white border border-[#FF6A00]/75'
                                      : 'bg-black/[0.04] dark:bg-white/[0.05] hover:bg-black/[0.07] dark:hover:bg-white/[0.08] text-slate-800 dark:text-white/85 border border-transparent'
                                  }`}
                                >
                                  <div className="flex items-start justify-between gap-2">
                                    <div className="min-w-0">
                                      <div className="font-bold text-sm truncate">{bus.display_name}</div>
                                      <div className="text-[11px] text-slate-500 dark:text-white/60 mt-0.5 truncate">
                                        {bus.bus_type}
                                        {bus.departure_point ? ` · ${bus.departure_point}` : ''}
                                      </div>
                                    </div>
                                    <span className="text-xs font-black text-[#FF6A00] shrink-0 tabular-nums">
                                      {currency} {Number(bus.ticket_price || 0).toLocaleString()}
                                    </span>
                                  </div>
                                  <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px]">
                                    <span className="font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums">
                                      {freeCount} / {busGrid.bookableSeatCount} seats left
                                    </span>
                                  </div>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      ) : (
                        <div className="space-y-2">
                          <div className="text-[11px] font-bold uppercase tracking-[0.14em] text-slate-500 dark:text-white/55">
                            Coach Configuration ({coachBusGrid.bookableSeatCount} Seats)
                          </div>
                          <div className="px-3.5 py-2.5 rounded-xl bg-[#FF6A00]/16 border border-[#FF6A00]/70 text-xs font-bold text-slate-950 dark:text-white flex items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-2">
                              <Bus className="w-4 h-4 text-[#FF6A00] shrink-0" />
                              <span>32-Seater VIP Coach (2+1)</span>
                            </span>
                            <span className="w-2 h-2 rounded-full bg-[#FF6A00] shrink-0" />
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Column 2 on Desktop / Second on Mobile: Legend -> Zoom -> Category Selector -> Seat Map */}
                    <div className="lg:col-span-7 lg:col-start-6 lg:row-start-1 lg:row-span-2 min-w-0">
                      {hasAssignedBuses && activeBus ? (
                        <BusSeatMap
                          layoutConfig={activeBus.layout_config}
                          basePrice={activeBus.ticket_price}
                          categoryPrices={activeBus.category_prices}
                          currency={currency}
                          seatStates={activeBusSeatStates}
                          selectedSeats={mySelectedSeats}
                          onToggleSeat={handleToggleSeat}
                          disabled={seatActionLoading}
                          maxSelectableSeats={MAX_SEATS_PER_PERSON}
                        />
                      ) : (
                        <BusSeatMap
                          layoutConfig={coachLayoutConfig}
                          basePrice={fallbackBasePrice}
                          currency="KES"
                          seatStates={tripSeatStates}
                          selectedSeats={localSelectedSeats}
                          onToggleSeat={handleToggleLocalSeat}
                          disabled={tripSeatActionLoading}
                          maxSelectableSeats={MAX_SEATS_PER_PERSON}
                        />
                      )}
                    </div>

                    {/* Column 1 Bottom on Desktop: Summary & Book CTA */}
                    <div className="hidden lg:block lg:col-span-5 lg:col-start-1 lg:row-start-2 min-w-0">
                      <div className="rounded-2xl bg-[#08121B]/[0.04] dark:bg-white/[0.05] border border-[#08121B]/10 dark:border-[#F4E8D2]/10 p-4 flex flex-col gap-3">
                        <div className="space-y-1">
                          <div className="text-xs text-slate-600 dark:text-[#F4E8D2]/75">
                            {activeSelectedSeats.length > 0 ? (
                              <>
                                Selected Seat(s):{' '}
                                <strong className="text-[#FF6A00] font-mono tabular-nums">
                                  {activeSelectedSeats.join(', ')}
                                </strong>{' '}
                                ({activeSelectedSeats.length} / {MAX_SEATS_PER_PERSON} max)
                              </>
                            ) : (
                              `Tap up to ${MAX_SEATS_PER_PERSON} preferred seats on the coach diagram to book.`
                            )}
                          </div>
                          {((hasAssignedBuses && mySelectedSeats.length > 0) ||
                            (!hasAssignedBuses && fallbackBasePrice > 0 && localSelectedSeats.length > 0)) && (
                            <div className="text-base sm:text-lg font-black text-slate-950 dark:text-white tabular-nums">
                              Total:{' '}
                              <span className="text-[#FF6A00]">
                                {hasAssignedBuses ? currency : 'KES'}{' '}
                                {(hasAssignedBuses ? totalAmount : fallbackFareEstimate).toLocaleString()}
                              </span>
                            </div>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-2.5">
                          {activeSelectedSeats.length > 0 && (
                            <button
                              type="button"
                              disabled={seatActionLoading || tripSeatActionLoading || isSubmitting}
                              onClick={() =>
                                hasAssignedBuses ? void handleClearSelection() : void handleClearTripSeats()
                              }
                              className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[#08121B]/[0.06] dark:bg-white/[0.08] text-xs font-bold text-slate-800 dark:text-white hover:bg-[#08121B]/10 dark:hover:bg-white/15 transition-colors cursor-pointer"
                            >
                              Clear
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={
                              activeSelectedSeats.length === 0 ||
                              seatActionLoading ||
                              tripSeatActionLoading ||
                              isSubmitting
                            }
                            onClick={() => void handlePressBookSeats()}
                            className="flex-1 min-h-[48px] px-5 py-3 rounded-xl bg-gradient-to-r from-[#E67A3A] to-[#FF6A00] hover:from-[#FF6A00] hover:to-[#ff8524] text-white font-black text-xs uppercase tracking-wider shadow-lg shadow-[#FF6A00]/25 disabled:opacity-45 disabled:cursor-not-allowed flex items-center justify-center gap-2 cursor-pointer transition-all"
                          >
                            <span>
                              {isSubmitting
                                ? 'Booking Seat(s)...'
                                : activeSelectedSeats.length > 0
                                ? `Book ${activeSelectedSeats.length} Seat${
                                    activeSelectedSeats.length > 1 ? 's' : ''
                                  }`
                                : 'Book Seat(s)'}
                            </span>
                            <ArrowRight className="w-4 h-4 shrink-0" />
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* Mobile Sticky Bottom Action Bar (Thumb-reachable on Phones) */}
                    <div
                      className="lg:hidden sticky bottom-0 z-20 -mx-[clamp(14px,3.5vw,40px)] px-[clamp(14px,3.5vw,40px)] py-3 mt-1 bg-[#F7F6F3]/95 dark:bg-[#070B10]/95 backdrop-blur-md border-t border-[#08121B]/12 dark:border-[#F4E8D2]/12"
                      style={{ paddingBottom: 'max(12px, env(safe-area-inset-bottom))' }}
                    >
                      <div className="flex items-center justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          {activeSelectedSeats.length > 0 ? (
                            <>
                              <div className="text-[11px] font-bold text-slate-600 dark:text-[#F4E8D2]/75 truncate">
                                Seats ({activeSelectedSeats.length}/{MAX_SEATS_PER_PERSON} max):{' '}
                                <span className="font-mono text-[#FF6A00] tabular-nums">
                                  {activeSelectedSeats.join(', ')}
                                </span>
                              </div>
                              {((hasAssignedBuses && mySelectedSeats.length > 0) ||
                                (!hasAssignedBuses && fallbackBasePrice > 0)) && (
                                <div className="text-sm font-black text-slate-950 dark:text-white tabular-nums">
                                  {hasAssignedBuses ? currency : 'KES'}{' '}
                                  {(hasAssignedBuses ? totalAmount : fallbackFareEstimate).toLocaleString()}
                                </div>
                              )}
                            </>
                          ) : (
                            <div className="text-xs font-medium text-slate-600 dark:text-[#F4E8D2]/70">
                              Tap up to {MAX_SEATS_PER_PERSON} seats to select
                            </div>
                          )}
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          {activeSelectedSeats.length > 0 && (
                            <button
                              type="button"
                              disabled={seatActionLoading || tripSeatActionLoading || isSubmitting}
                              onClick={() =>
                                hasAssignedBuses ? void handleClearSelection() : void handleClearTripSeats()
                              }
                              className="min-h-[44px] px-3 py-2 rounded-xl bg-[#08121B]/[0.07] dark:bg-white/[0.08] text-xs font-bold text-slate-800 dark:text-white cursor-pointer"
                            >
                              Clear
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={
                              activeSelectedSeats.length === 0 ||
                              seatActionLoading ||
                              tripSeatActionLoading ||
                              isSubmitting
                            }
                            onClick={() => void handlePressBookSeats()}
                            className="min-h-[44px] px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#E67A3A] to-[#FF6A00] hover:from-[#FF6A00] hover:to-[#ff8524] text-white font-black text-xs uppercase tracking-wider shadow-lg shadow-[#FF6A00]/25 disabled:opacity-45 disabled:cursor-not-allowed flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
                          >
                            <span>
                              {isSubmitting
                                ? 'Booking...'
                                : activeSelectedSeats.length > 0
                                ? `Book (${activeSelectedSeats.length})`
                                : 'Book Seat'}
                            </span>
                            <ArrowRight className="w-3.5 h-3.5 shrink-0" />
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
