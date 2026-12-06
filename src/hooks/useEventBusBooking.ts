import { useState, useEffect, useCallback, useRef } from 'react';
import { supabase } from '../lib/supabase';
import { getVerifiedAuthHeader } from '../lib/bookingUser';
import { getOrCreateBusHoldToken, md5Hex } from '../lib/holdToken';
import { MAX_SEATS_PER_PERSON, type BusLayoutConfig, type SeatVisualState } from '../lib/busLayout';

export interface AssignedEventBus {
  event_bus_id: string;
  bus_id: string;
  display_name: string;
  bus_name: string;
  bus_type: string;
  registration_plate?: string | null;
  total_seats: number;
  amenities?: string[];
  departure_point?: string | null;
  departure_time?: string | null;
  ticket_price: number;
  category_prices?: Record<string, number>;
  hold_minutes: number;
  layout_config: BusLayoutConfig;
}

export interface LiveSeatStatusEntry {
  event_bus_id: string;
  seat_number: string;
  state: SeatVisualState;
  seat_category: string;
  expires_at?: string | null;
  is_mine?: boolean;
}

export interface EventContextData {
  event: {
    id: string;
    title: string;
    slug?: string;
    description?: string;
    event_date: string;
    location?: string;
    image_url?: string;
    status?: string;
    total_capacity?: number | null;
    ticket_price?: number;
    hold_duration_minutes?: number;
    currency?: string;
  };
  buses: AssignedEventBus[];
  seatStates: Record<string, Record<string, LiveSeatStatusEntry>>;
  paymentProviders: {
    paystack: boolean;
    mpesa: boolean;
    instant_checkout: boolean;
  };
  serverTimeOffsetMs: number;
}

export interface IssuedTicket {
  id: string;
  ticket_code: string;
  qr_payload: string;
  seat_number: string;
  seat_category: string;
  unit_price: number;
  passenger_name: string;
  passenger_email: string;
  status: string;
  hmac?: string;
}

export interface ConfirmedBookingPayload {
  booking_id: string;
  booking_reference: string;
  payment_reference: string;
  total_amount: number;
  currency: string;
  event: { id: string; title: string; event_date: string; location?: string };
  bus: { id: string; display_name: string; bus_type: string; departure_point?: string };
  tickets: IssuedTicket[];
}

export function toErrorMessage(err: unknown, fallback = 'Something went wrong. Please try again.'): string {
  if (!err) return fallback;
  if (typeof err === 'string') {
    const trimmed = err.trim();
    return trimmed || fallback;
  }
  if (err instanceof Error) {
    return err.message?.trim() || fallback;
  }
  if (typeof err === 'object') {
    const obj = err as Record<string, unknown>;
    for (const key of ['error', 'message', 'error_description', 'details', 'hint']) {
      const val = obj[key];
      if (typeof val === 'string' && val.trim()) {
        return val.trim();
      }
      if (val && typeof val === 'object') {
        const nested = toErrorMessage(val, '');
        if (nested) return nested;
      }
    }
  }
  return fallback;
}

async function detectApiServer(): Promise<boolean> {
  try {
    const res = await fetch('/api/health', { headers: { Accept: 'application/json' } });
    if (!res.ok) return false;
    const ct = res.headers.get('content-type') || '';
    if (!ct.includes('application/json')) return false;
    const json = await res.json();
    return Boolean(json?.ok && json?.eventBookingApi && json?.proxyConfigured);
  } catch {
    return false;
  }
}

async function getBearerHeaders(): Promise<Record<string, string>> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
  };
  const authHeader = await getVerifiedAuthHeader();
  if (authHeader.Authorization) {
    headers.Authorization = authHeader.Authorization;
  }
  return headers;
}

export function useEventBusBooking(eventId: string | null, enabled: boolean) {
  const [holdToken] = useState<string>(() => getOrCreateBusHoldToken());
  const holdTokenHash = useRef<string>(md5Hex(holdToken));
  const [context, setContext] = useState<EventContextData | null>(null);
  const [loading, setLoading] = useState(false);
  const [migrationMissing, setMigrationMissing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [realtimeLive, setRealtimeLive] = useState(false);

  const normalizeSeatStates = useCallback((rows: unknown): Record<string, Record<string, LiveSeatStatusEntry>> => {
    const map: Record<string, Record<string, LiveSeatStatusEntry>> = {};
    if (!Array.isArray(rows)) return map;
    const now = Date.now();
    for (const r of rows) {
      if (!r || typeof r !== 'object') continue;
      const busId = typeof r.event_bus_id === 'string' ? r.event_bus_id : String(r.event_bus_id || '');
      const seatRaw =
        typeof r.seat_number === 'string' || typeof r.seat_number === 'number' ? String(r.seat_number) : '';
      if (!busId || !seatRaw) continue;
      if (r.state === 'HELD' && r.expires_at) {
        const expMs = new Date(r.expires_at).getTime();
        if (Number.isFinite(expMs) && expMs <= now) continue;
      }
      if (!map[busId]) map[busId] = {};
      const seatKey = seatRaw.toUpperCase();
      map[busId][seatKey] = {
        event_bus_id: busId,
        seat_number: seatKey,
        state: (typeof r.state === 'string' ? r.state : 'AVAILABLE') as SeatVisualState,
        seat_category:
          typeof r.seat_category === 'string' && r.seat_category.trim() ? r.seat_category.trim() : 'standard',
        expires_at: typeof r.expires_at === 'string' ? r.expires_at : null,
        is_mine: Boolean(r.is_mine || r.state === 'SELECTED'),
      };
    }
    return map;
  }, []);

  const fetchContext = useCallback(async (silent = false) => {
    if (!eventId || !enabled) return;
    if (!silent) setLoading(true);
    setError(null);
    try {
      let data: any = null;
      const apiAvailable = await detectApiServer();
      if (apiAvailable) {
        const headers = await getBearerHeaders();
        const res = await fetch(
          `/api/event-booking/context?eventId=${encodeURIComponent(eventId)}&holdToken=${encodeURIComponent(holdToken)}`,
          { headers, cache: 'no-store' }
        );
        const json = await res.json().catch(() => null);
        if (!res.ok) {
          const code = json?.code;
          const errStr = toErrorMessage(json, 'Failed to load bus seat map');
          if (code === 'PGRST202' || code === '42P01' || errStr.includes('get_event_booking_context')) {
            setMigrationMissing(true);
            setLoading(false);
            return;
          }
          throw new Error(errStr);
        }
        data = json;
      } else {
        const { data: rpcData, error: rpcErr } = await supabase.rpc('get_event_booking_context', {
          p_event_id: eventId,
          p_hold_token: holdToken,
        });
        if (rpcErr) {
          if (rpcErr.code === 'PGRST202' || rpcErr.code === '42P01') {
            setMigrationMissing(true);
            setLoading(false);
            return;
          }
          throw rpcErr;
        }
        data = rpcData;
      }

      if (!data?.ok) {
        throw new Error(toErrorMessage(data, 'Unable to load event bus details'));
      }

      setMigrationMissing(false);
      const serverMs = data.server_time ? new Date(data.server_time).getTime() : Date.now();
      setContext({
        event: data.event,
        buses: Array.isArray(data.buses) ? data.buses : [],
        seatStates: normalizeSeatStates(data.seat_states),
        paymentProviders:
          data.payment_providers && typeof data.payment_providers === 'object'
            ? data.payment_providers
            : { paystack: false, mpesa: false, instant_checkout: true },
        serverTimeOffsetMs: Number.isFinite(serverMs) ? serverMs - Date.now() : 0,
      });
    } catch (err: any) {
      console.error('[useEventBusBooking] fetchContext failed:', err);
      setError(toErrorMessage(err, 'Failed to fetch event buses. Please retry.'));
    } finally {
      if (!silent) setLoading(false);
    }
  }, [eventId, enabled, holdToken, normalizeSeatStates]);

  useEffect(() => {
    void fetchContext(false);
  }, [fetchContext]);

  // Subscribe to Realtime seat status changes for immediate multi-user synchronization
  useEffect(() => {
    if (!eventId || !enabled || migrationMissing) return;

    const channel = supabase
      .channel(`event-bus-seats-${eventId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'event_seat_status_public',
          filter: `event_id=eq.${eventId}`,
        },
        (payload) => {
          const eventType = payload.eventType;
          const nextRow = payload.new as any;
          const oldRow = payload.old as any;

          setContext((prev) => {
            if (!prev) return prev;
            const prevSeatStates = prev.seatStates && typeof prev.seatStates === 'object' ? prev.seatStates : {};
            const nextMap: Record<string, Record<string, LiveSeatStatusEntry>> = { ...prevSeatStates };

            if (eventType === 'DELETE' && oldRow?.event_bus_id && oldRow?.seat_number) {
              const busId = String(oldRow.event_bus_id);
              const existingBus = nextMap[busId];
              const busMap = existingBus && typeof existingBus === 'object' ? { ...existingBus } : {};
              delete busMap[String(oldRow.seat_number).toUpperCase()];
              nextMap[busId] = busMap;
            } else if ((eventType === 'INSERT' || eventType === 'UPDATE') && nextRow?.event_bus_id && nextRow?.seat_number) {
              const busId = String(nextRow.event_bus_id);
              const seatKey = String(nextRow.seat_number).toUpperCase();
              const isMine =
                nextRow.state === 'HELD' &&
                Boolean(nextRow.hold_token_hash) &&
                nextRow.hold_token_hash === holdTokenHash.current;

              const existingBus = nextMap[busId];
              const busMap = existingBus && typeof existingBus === 'object' ? { ...existingBus } : {};
              busMap[seatKey] = {
                event_bus_id: busId,
                seat_number: seatKey,
                state: isMine ? 'SELECTED' : ((typeof nextRow.state === 'string' ? nextRow.state : 'AVAILABLE') as SeatVisualState),
                seat_category:
                  typeof nextRow.seat_category === 'string' && nextRow.seat_category.trim()
                    ? nextRow.seat_category.trim()
                    : 'standard',
                expires_at: typeof nextRow.expires_at === 'string' ? nextRow.expires_at : null,
                is_mine: isMine,
              };
              nextMap[busId] = busMap;
            }

            return { ...prev, seatStates: nextMap };
          });
        }
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'event_buses',
          filter: `event_id=eq.${eventId}`,
        },
        () => {
          void fetchContext();
        }
      )
      .subscribe((status) => {
        setRealtimeLive(status === 'SUBSCRIBED');
      });

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        void fetchContext(true);
      }
    };
    window.addEventListener('focus', handleVisibilityOrFocus);
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);

    const backgroundSync = window.setInterval(() => {
      void fetchContext(true);
    }, 8000);

    return () => {
      setRealtimeLive(false);
      window.removeEventListener('focus', handleVisibilityOrFocus);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
      window.clearInterval(backgroundSync);
      void supabase.removeChannel(channel);
    };
  }, [eventId, enabled, migrationMissing, fetchContext]);

  // Periodically prune visually expired holds in local state
  useEffect(() => {
    if (!enabled || !eventId) return;
    const timer = window.setInterval(() => {
      setContext((prev) => {
        if (!prev || !prev.seatStates || typeof prev.seatStates !== 'object') return prev;
        const offset = Number.isFinite(prev.serverTimeOffsetMs) ? prev.serverTimeOffsetMs : 0;
        const now = Date.now() + offset;
        let changed = false;
        const nextMap: Record<string, Record<string, LiveSeatStatusEntry>> = {};
        for (const [busId, seats] of Object.entries(prev.seatStates)) {
          if (!seats || typeof seats !== 'object') {
            changed = true;
            continue;
          }
          const filtered: Record<string, LiveSeatStatusEntry> = {};
          for (const [seatNum, info] of Object.entries(seats)) {
            if (!info || typeof info !== 'object') {
              changed = true;
              continue;
            }
            if ((info.state === 'HELD' || info.state === 'SELECTED') && info.expires_at) {
              const expMs = new Date(info.expires_at).getTime();
              if (Number.isFinite(expMs) && expMs <= now) {
                changed = true;
                continue;
              }
            }
            filtered[seatNum] = info;
          }
          nextMap[busId] = filtered;
        }
        return changed ? { ...prev, seatStates: nextMap } : prev;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [enabled, eventId]);

  const applyOptimisticHoldUpdate = useCallback(
    (eventBusId: string, heldSeats: string[], expiresAt: string | null, replace: boolean) => {
      const normalizedHeld = new Set(heldSeats.map((s) => String(s).toUpperCase()));
      setContext((prev) => {
        if (!prev) return prev;
        const prevBusMap =
          prev.seatStates && typeof prev.seatStates[eventBusId] === 'object' ? prev.seatStates[eventBusId] : {};
        const nextBusMap: Record<string, LiveSeatStatusEntry> = {};
        for (const [seatKey, entry] of Object.entries(prevBusMap)) {
          if (!entry || typeof entry !== 'object' || !('state' in entry)) continue;
          const typedEntry = entry as LiveSeatStatusEntry;
          const isMineEntry =
            typedEntry.state === 'SELECTED' || (typedEntry.state === 'HELD' && Boolean(typedEntry.is_mine));
          if (replace && isMineEntry && !normalizedHeld.has(seatKey)) {
            continue;
          }
          nextBusMap[seatKey] = typedEntry;
        }
        for (const seatKey of normalizedHeld) {
          const existing = nextBusMap[seatKey];
          nextBusMap[seatKey] = {
            event_bus_id: eventBusId,
            seat_number: seatKey,
            state: 'SELECTED',
            seat_category: existing?.seat_category || 'standard',
            expires_at: expiresAt,
            is_mine: true,
          };
        }
        return {
          ...prev,
          seatStates: {
            ...(prev.seatStates || {}),
            [eventBusId]: nextBusMap,
          },
        };
      });
    },
    []
  );

  const holdSeats = useCallback(
    async (eventBusId: string, seatNumbers: string[], replace = true) => {
      if (!eventId) return { ok: false, error: 'Missing event.' };
      const uniqueSeats = [
        ...new Set(seatNumbers.map((s) => String(s || '').trim().toUpperCase()).filter(Boolean)),
      ];
      if (uniqueSeats.length > MAX_SEATS_PER_PERSON) {
        return {
          ok: false,
          error: `You can select a maximum of ${MAX_SEATS_PER_PERSON} seats per person.`,
        };
      }
      try {
        const apiAvailable = await detectApiServer();
        let result: any = null;

        if (apiAvailable) {
          const headers = await getBearerHeaders();
          const res = await fetch('/api/event-booking/seats/hold', {
            method: 'POST',
            headers,
            body: JSON.stringify({
              eventId,
              eventBusId,
              seatNumbers,
              holdToken,
              replace,
            }),
          });
          result = await res.json().catch(() => null);
          if (!res.ok || !result?.ok) {
            const errMsg = toErrorMessage(result, 'Unable to lock this seat right now. Please try again.');
            console.error('[useEventBusBooking] holdSeats API error:', { status: res.status, result, seatNumbers });
            await fetchContext();
            return {
              ...(result && typeof result === 'object' ? result : {}),
              ok: false,
              error: errMsg,
            };
          }
        } else {
          const { data, error: rpcErr } = await supabase.rpc('hold_event_seats', {
            p_event_id: eventId,
            p_event_bus_id: eventBusId,
            p_seat_numbers: seatNumbers,
            p_hold_token: holdToken,
            p_replace: replace,
          });
          if (rpcErr) {
            const errMsg = toErrorMessage(rpcErr, 'Unable to lock this seat right now. Please try again.');
            console.error('[useEventBusBooking] holdSeats RPC error:', rpcErr);
            await fetchContext();
            return { ok: false, error: errMsg };
          }
          result = data;
          if (!result?.ok) {
            const errMsg = toErrorMessage(result, 'This seat is no longer available. Map updated.');
            console.error('[useEventBusBooking] holdSeats RPC rejected:', result);
            await fetchContext();
            return {
              ...(result && typeof result === 'object' ? result : {}),
              ok: false,
              error: errMsg,
            };
          }
        }

        const heldList = Array.isArray(result?.held_seats) ? result.held_seats : seatNumbers;
        const expiresAt = typeof result?.expires_at === 'string' ? result.expires_at : null;
        applyOptimisticHoldUpdate(eventBusId, heldList, expiresAt, replace);
        void fetchContext();
        return result;
      } catch (err: any) {
        console.error('[useEventBusBooking] holdSeats network/runtime error:', err);
        return {
          ok: false,
          transient: true,
          error: toErrorMessage(err, 'Temporary connection issue while locking your seat. Your selection is preserved — please retry.'),
        };
      }
    },
    [eventId, holdToken, fetchContext, applyOptimisticHoldUpdate]
  );

  const releaseSeats = useCallback(
    async (eventBusId: string, seatNumbers?: string[] | null) => {
      try {
        const apiAvailable = await detectApiServer();
        if (apiAvailable) {
          const headers = await getBearerHeaders();
          const res = await fetch('/api/event-booking/seats/release', {
            method: 'POST',
            headers,
            body: JSON.stringify({
              eventBusId,
              holdToken,
              seatNumbers: seatNumbers || null,
            }),
          });
          const json = await res.json().catch(() => null);
          await fetchContext();
          return json || { ok: false };
        }
        const { data } = await supabase.rpc('release_event_seats', {
          p_event_bus_id: eventBusId,
          p_hold_token: holdToken,
          p_seat_numbers: seatNumbers || null,
        });
        await fetchContext();
        return data;
      } catch (err) {
        console.error('[useEventBusBooking] releaseSeats error:', err);
        return { ok: false };
      }
    },
    [holdToken, fetchContext]
  );

  const releaseViaBeacon = useCallback(
    (eventBusId: string) => {
      if (typeof navigator === 'undefined' || !navigator.sendBeacon || !eventBusId) return;
      try {
        const payload = JSON.stringify({ eventBusId, holdToken });
        navigator.sendBeacon('/api/event-booking/seats/release', payload);
      } catch {
        // ignore
      }
    },
    [holdToken]
  );

  return {
    holdToken,
    context,
    loading,
    migrationMissing,
    error,
    realtimeLive,
    refreshContext: fetchContext,
    holdSeats,
    releaseSeats,
    releaseViaBeacon,
  };
}
