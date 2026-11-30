import { useState, useEffect, useCallback, useRef } from 'react';
import { supabase } from '../lib/supabase';
import { getOrCreateBusHoldToken, md5Hex } from '../lib/holdToken';
import type { BusLayoutConfig, SeatVisualState } from '../lib/busLayout';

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

async function detectApiServer(): Promise<boolean> {
  try {
    const res = await fetch('/api/health', { headers: { Accept: 'application/json' } });
    if (!res.ok) return false;
    const ct = res.headers.get('content-type') || '';
    if (!ct.includes('application/json')) return false;
    const json = await res.json();
    return Boolean(json?.ok && json?.eventBookingApi);
  } catch {
    return false;
  }
}

async function getBearerHeaders(): Promise<Record<string, string>> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
  };
  try {
    const { data } = await supabase.auth.getSession();
    const token = data?.session?.access_token;
    if (token) headers.Authorization = `Bearer ${token}`;
  } catch {
    // ignore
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

  const normalizeSeatStates = useCallback((rows: any[]): Record<string, Record<string, LiveSeatStatusEntry>> => {
    const map: Record<string, Record<string, LiveSeatStatusEntry>> = {};
    const now = Date.now();
    for (const r of rows || []) {
      if (!r?.event_bus_id || !r?.seat_number) continue;
      if (r.state === 'HELD' && r.expires_at) {
        const expMs = new Date(r.expires_at).getTime();
        if (Number.isFinite(expMs) && expMs <= now) continue;
      }
      if (!map[r.event_bus_id]) map[r.event_bus_id] = {};
      const seatKey = String(r.seat_number).toUpperCase();
      map[r.event_bus_id][seatKey] = {
        event_bus_id: r.event_bus_id,
        seat_number: seatKey,
        state: r.state as SeatVisualState,
        seat_category: r.seat_category || 'standard',
        expires_at: r.expires_at || null,
        is_mine: Boolean(r.is_mine || r.state === 'SELECTED'),
      };
    }
    return map;
  }, []);

  const fetchContext = useCallback(async () => {
    if (!eventId || !enabled) return;
    setLoading(true);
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
          if (json?.code === 'PGRST202' || json?.code === '42P01' || String(json?.error || '').includes('get_event_booking_context')) {
            setMigrationMissing(true);
            setLoading(false);
            return;
          }
          throw new Error(json?.error || 'Failed to load bus seat map');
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
        throw new Error(data?.error || 'Unable to load event bus details');
      }

      setMigrationMissing(false);
      const serverMs = data.server_time ? new Date(data.server_time).getTime() : Date.now();
      setContext({
        event: data.event,
        buses: Array.isArray(data.buses) ? data.buses : [],
        seatStates: normalizeSeatStates(data.seat_states || []),
        paymentProviders: data.payment_providers || { paystack: false, mpesa: false, instant_checkout: true },
        serverTimeOffsetMs: Number.isFinite(serverMs) ? serverMs - Date.now() : 0,
      });
    } catch (err: any) {
      setError(err?.message || 'Failed to fetch event buses.');
    } finally {
      setLoading(false);
    }
  }, [eventId, enabled, holdToken, normalizeSeatStates]);

  useEffect(() => {
    void fetchContext();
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
            const nextMap = { ...prev.seatStates };

            if (eventType === 'DELETE' && oldRow?.event_bus_id && oldRow?.seat_number) {
              const busMap = { ...(nextMap[oldRow.event_bus_id] || {}) };
              delete busMap[String(oldRow.seat_number).toUpperCase()];
              nextMap[oldRow.event_bus_id] = busMap;
            } else if ((eventType === 'INSERT' || eventType === 'UPDATE') && nextRow?.event_bus_id && nextRow?.seat_number) {
              const busId = nextRow.event_bus_id;
              const seatKey = String(nextRow.seat_number).toUpperCase();
              const isMine =
                nextRow.state === 'HELD' &&
                Boolean(nextRow.hold_token_hash) &&
                nextRow.hold_token_hash === holdTokenHash.current;

              const busMap = { ...(nextMap[busId] || {}) };
              busMap[seatKey] = {
                event_bus_id: busId,
                seat_number: seatKey,
                state: isMine ? 'SELECTED' : (nextRow.state as SeatVisualState),
                seat_category: nextRow.seat_category || 'standard',
                expires_at: nextRow.expires_at || null,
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

    return () => {
      setRealtimeLive(false);
      void supabase.removeChannel(channel);
    };
  }, [eventId, enabled, migrationMissing, fetchContext]);

  // Periodically prune visually expired holds in local state
  useEffect(() => {
    if (!enabled || !eventId) return;
    const timer = window.setInterval(() => {
      setContext((prev) => {
        if (!prev) return prev;
        const now = Date.now() + prev.serverTimeOffsetMs;
        let changed = false;
        const nextMap: Record<string, Record<string, LiveSeatStatusEntry>> = {};
        for (const [busId, seats] of Object.entries(prev.seatStates)) {
          const filtered: Record<string, LiveSeatStatusEntry> = {};
          for (const [seatNum, info] of Object.entries(seats)) {
            if ((info.state === 'HELD' || info.state === 'SELECTED') && info.expires_at) {
              if (new Date(info.expires_at).getTime() <= now) {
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

  const holdSeats = useCallback(
    async (eventBusId: string, seatNumbers: string[], replace = true) => {
      if (!eventId) return { ok: false, error: 'Missing event.' };
      const apiAvailable = await detectApiServer();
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
        const result = await res.json().catch(() => null);
        await fetchContext();
        return result || { ok: false, error: 'Unable to hold seats right now. Please try again.' };
      }

      const { data, error: rpcErr } = await supabase.rpc('hold_event_seats', {
        p_event_id: eventId,
        p_event_bus_id: eventBusId,
        p_seat_numbers: seatNumbers,
        p_hold_token: holdToken,
        p_replace: replace,
      });
      await fetchContext();
      if (rpcErr) return { ok: false, error: rpcErr.message };
      return data;
    },
    [eventId, holdToken, fetchContext]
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
      } catch {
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
