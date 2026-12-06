import { supabase } from './supabase';
import { getVerifiedAuthHeader } from './bookingUser';
import {
  deriveTripScopeKeysForBooking,
  extractBookingSeatNumbers,
  removeSeatsFromBookingNotes,
  type BookingSeatLike,
} from './adminSeatBookingUtils';

export interface ReleaseBookingSeatsOptions {
  booking: BookingSeatLike & { id: string };
  seatNumbers?: string[];
  cancelBookingIfEmpty?: boolean;
  reason?: string;
}

export interface ReleaseBookingSeatsResult {
  ok: boolean;
  releasedSeats: string[];
  remainingSeats: string[];
  error?: string;
}

/**
 * Releases booked/held seats across BOTH fleet-assigned event buses (event_seat_reservations / event_tickets)
 * AND default 32-seater coaches (trip_seat_reservations + server .data/trip-seat-locks.json),
 * then updates the booking record so the seats are immediately live for new customer bookings.
 */
export async function releaseSeatsForAdminBooking({
  booking,
  seatNumbers,
  cancelBookingIfEmpty = true,
  reason = 'Admin released seats with unconfirmed payment',
}: ReleaseBookingSeatsOptions): Promise<ReleaseBookingSeatsResult> {
  const existingSeats = extractBookingSeatNumbers(booking);
  const targetSeats =
    seatNumbers && seatNumbers.length > 0
      ? [...new Set(seatNumbers.map((s) => s.trim().toUpperCase()).filter(Boolean))]
      : existingSeats;

  const remainingSeats = existingSeats.filter((s) => !targetSeats.includes(s));
  const scopeKeys = deriveTripScopeKeysForBooking(booking);

  try {
    const authHeader = await getVerifiedAuthHeader();

    // 1. Call server endpoint to clear local .data/trip-seat-locks.json AND execute Supabase RPC / REST release
    if (authHeader.Authorization) {
      const apiRes = await fetch('/api/admin/bookings/release-seats', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          ...authHeader,
        },
        body: JSON.stringify({
          bookingId: booking.id,
          eventId: booking.event_id || '',
          eventBusId: booking.event_bus_id || '',
          seatNumbers: targetSeats,
          scopeKeys,
          coachPresets: ['2+1_vip', '2+2_diagram_38'],
          cancelBooking: cancelBookingIfEmpty,
          reason,
        }),
      }).catch(() => null);

      if (apiRes && !apiRes.ok) {
        const errJson = await apiRes.json().catch(() => null);
        // Only abort if auth failed; otherwise also run direct Supabase RPC fallback
        if (apiRes.status === 401 || apiRes.status === 403) {
          return {
            ok: false,
            releasedSeats: [],
            remainingSeats: existingSeats,
            error: errJson?.error || 'Admin permission check failed.',
          };
        }
      }
    }

    // 2. Direct Supabase RPC & fallback sync (handles static deployments or unmigrated columns safely)
    const { data: rpcData, error: rpcErr } = await supabase.rpc('admin_release_booking_seats', {
      p_booking_id: booking.id,
      p_seat_numbers: targetSeats.length > 0 ? targetSeats : null,
      p_cancel_booking: cancelBookingIfEmpty,
      p_reason: reason,
    });

    if (rpcErr) {
      // Fallback: release event_seat_reservations if fleet bus booking
      if (booking.event_id && booking.event_bus_id && targetSeats.length > 0) {
        for (const seat of targetSeats) {
          await supabase.rpc('admin_manage_event_seat', {
            p_event_id: booking.event_id,
            p_event_bus_id: booking.event_bus_id,
            p_seat_number: seat,
            p_action: 'release',
            p_reason: reason,
          });
        }
      }

      // Fallback: delete matching trip_seat_reservations directly (admin RLS allows)
      if (scopeKeys.length > 0 && targetSeats.length > 0) {
        await supabase
          .from('trip_seat_reservations')
          .delete()
          .in('scope_key', scopeKeys)
          .in('seat_number', targetSeats);
      }
    } else if (rpcData && rpcData.ok === false) {
      return {
        ok: false,
        releasedSeats: [],
        remainingSeats: existingSeats,
        error: rpcData.error || 'Unable to release booking seats.',
      };
    }

    // 3. Keep booking notes & status synced cleanly even if extended columns aren't migrated
    const nextNotes = removeSeatsFromBookingNotes(booking.notes, targetSeats);
    const shouldCancel = cancelBookingIfEmpty && remainingSeats.length === 0;
    const extendedPayload: Record<string, unknown> = {
      notes: nextNotes || booking.notes || null,
      seat_numbers: remainingSeats,
      ticket_count: remainingSeats.length,
    };
    if (remainingSeats.length > 0) {
      extendedPayload.guests = remainingSeats.length;
    }
    if (shouldCancel) {
      extendedPayload.status = 'cancelled';
      if (!booking.payment_status || booking.payment_status === 'pending') {
        extendedPayload.payment_status = 'cancelled';
      }
    }

    const { error: updateErr } = await supabase.from('bookings').update(extendedPayload).eq('id', booking.id);
    if (updateErr && (updateErr.code === 'PGRST204' || updateErr.message?.includes('column'))) {
      const basePayload: Record<string, unknown> = {
        notes: nextNotes || booking.notes || null,
      };
      if (remainingSeats.length > 0) basePayload.guests = remainingSeats.length;
      if (shouldCancel) basePayload.status = 'cancelled';
      await supabase.from('bookings').update(basePayload).eq('id', booking.id);
    }

    return {
      ok: true,
      releasedSeats: targetSeats,
      remainingSeats,
    };
  } catch (err: any) {
    return {
      ok: false,
      releasedSeats: [],
      remainingSeats: existingSeats,
      error: err?.message || 'Failed to release booking seats.',
    };
  }
}

export async function adminManageTripCoachSeat(params: {
  scopeKey: string;
  coachPreset: string;
  seatNumber: string;
  action: 'release' | 'block' | 'reserve';
  reason?: string;
}): Promise<{ ok: boolean; error?: string; new_state?: string }> {
  const { scopeKey, coachPreset, seatNumber, action, reason } = params;
  const cleanSeat = seatNumber.trim().toUpperCase();

  try {
    const authHeader = await getVerifiedAuthHeader();
    if (authHeader.Authorization) {
      const res = await fetch('/api/admin/trip-seats/manage', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          ...authHeader,
        },
        body: JSON.stringify({
          scopeKey,
          coachPreset,
          seatNumber: cleanSeat,
          action,
          reason,
        }),
      }).catch(() => null);

      if (res) {
        const json = await res.json().catch(() => null);
        if (res.ok && json?.ok) {
          return json;
        }
        if (res.status === 401 || res.status === 403) {
          return { ok: false, error: json?.error || 'Admin privileges required.' };
        }
      }
    }

    const { data, error } = await supabase.rpc('admin_manage_trip_seat', {
      p_scope_key: scopeKey,
      p_coach_preset: coachPreset,
      p_seat_number: cleanSeat,
      p_action: action,
      p_reason: reason || null,
    });
    if (error) {
      if (action === 'release') {
        const { error: delErr } = await supabase
          .from('trip_seat_reservations')
          .delete()
          .eq('scope_key', scopeKey)
          .eq('coach_preset', coachPreset)
          .eq('seat_number', cleanSeat);
        if (delErr) return { ok: false, error: delErr.message };
        return { ok: true, new_state: 'AVAILABLE' };
      }
      return { ok: false, error: error.message };
    }
    return data || { ok: true };
  } catch (err: any) {
    return { ok: false, error: err?.message || 'Failed to update coach seat.' };
  }
}
