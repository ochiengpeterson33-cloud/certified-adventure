export interface BookingSeatLike {
  id?: string;
  event_id?: string | null;
  event_bus_id?: string | null;
  bus_id?: string | null;
  seat_numbers?: string[] | null;
  hold_token?: string | null;
  date?: string | null;
  status?: string | null;
  payment_status?: string | null;
  payment_reference?: string | null;
  booking_reference?: string | null;
  notes?: string | null;
}

export type BookingPaymentState = 'paid' | 'failed' | 'expired' | 'cancelled' | 'unconfirmed';

export function extractBookingSeatNumbers(booking: Pick<BookingSeatLike, 'seat_numbers' | 'notes'>): string[] {
  const seen = new Set<string>();
  const addSeat = (raw: string) => {
    const clean = raw.trim().toUpperCase();
    if (clean && /^[A-Z0-9-]{1,8}$/.test(clean) && !seen.has(clean)) {
      seen.add(clean);
    }
  };

  if (Array.isArray(booking.seat_numbers)) {
    for (const s of booking.seat_numbers) {
      if (typeof s === 'string' || typeof s === 'number') {
        addSeat(String(s));
      }
    }
  }

  if (typeof booking.notes === 'string' && booking.notes.trim()) {
    const matches = booking.notes.matchAll(/(?:Selected Seats|Seats)\s*:\s*([^\n|]+)/gi);
    for (const match of matches) {
      const listRaw = match[1] || '';
      for (const part of listRaw.split(/[\s,]+/)) {
        addSeat(part);
      }
    }
  }

  return Array.from(seen);
}

export function extractBookingPackageTitle(notes?: string | null): string | null {
  if (!notes || typeof notes !== 'string') return null;
  const match = notes.match(/(?:Package|Event)\s*:\s*([^\n|]+)/i);
  const title = match?.[1]?.trim();
  return title || null;
}

export function slugifyTripScopeTitle(title: string): string {
  return (
    String(title || '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 80) || 'certified-experience'
  );
}

export function deriveTripScopeKeysForBooking(
  booking: Pick<BookingSeatLike, 'event_id' | 'date' | 'notes'>
): string[] {
  const scopes = new Set<string>();

  if (typeof booking.notes === 'string') {
    const explicit = booking.notes.match(/Scope\s*:\s*([^\n|\]]+)/i)?.[1]?.trim();
    if (explicit) scopes.add(explicit);
  }

  if (booking.event_id) {
    scopes.add(`event:${booking.event_id}`);
  }

  const pkgTitle = extractBookingPackageTitle(booking.notes);
  if (pkgTitle) {
    const slug = slugifyTripScopeTitle(pkgTitle);
    const datePart = booking.date ? String(booking.date).split('T')[0] : 'any';
    scopes.add(`trip:${slug}:${datePart}`);
    if (datePart !== 'any') {
      scopes.add(`trip:${slug}:any`);
    }
  }

  return Array.from(scopes);
}

export function getBookingPaymentState(
  booking: Pick<BookingSeatLike, 'status' | 'payment_status'>
): BookingPaymentState {
  const pay = String(booking.payment_status || '').toLowerCase().trim();
  const status = String(booking.status || '').toLowerCase().trim();

  if (pay === 'paid' || status === 'paid') return 'paid';
  if (pay === 'failed') return 'failed';
  if (pay === 'expired') return 'expired';
  if (pay === 'cancelled' || status === 'cancelled' || status === 'rejected') return 'cancelled';
  return 'unconfirmed';
}

export function isBookingPaymentConfirmed(
  booking: Pick<BookingSeatLike, 'status' | 'payment_status'>
): boolean {
  return getBookingPaymentState(booking) === 'paid';
}

export function removeSeatsFromBookingNotes(notes: string | null | undefined, seatsToRemove: string[]): string {
  if (!notes) return '';
  const removeSet = new Set(seatsToRemove.map((s) => s.trim().toUpperCase()));
  if (removeSet.size === 0) return notes;

  return notes.replace(/(Selected Seats|Seats)\s*:\s*([^\n|]+)/gi, (_full, label: string, listRaw: string) => {
    const kept = listRaw
      .split(',')
      .map((s) => s.trim().toUpperCase())
      .filter((s) => s && !removeSet.has(s));
    return kept.length > 0 ? `${label}: ${kept.join(', ')}` : `${label}: Released`;
  });
}
