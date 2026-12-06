import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  extractBookingSeatNumbers,
  extractBookingPackageTitle,
  slugifyTripScopeTitle,
  deriveTripScopeKeysForBooking,
  getBookingPaymentState,
  isBookingPaymentConfirmed,
  removeSeatsFromBookingNotes,
} from '../../src/lib/adminSeatBookingUtils.ts';

describe('Admin Booked Seat Inspection & Unconfirmed Payment Release', () => {
  it('extracts deduplicated uppercase seat numbers from both seat_numbers and notes', () => {
    const seats = extractBookingSeatNumbers({
      seat_numbers: ['b2', 'B3'],
      notes: 'Package: Nganya Night Out | Coach: 2+1 VIP | Selected Seats: B3, C1, c2',
    });
    assert.deepEqual(seats, ['B2', 'B3', 'C1', 'C2']);
  });

  it('extracts seats cleanly when booking only stored them in notes', () => {
    const seats = extractBookingSeatNumbers({
      seat_numbers: null,
      notes: 'Event: Samburu Weekend | Selected Seats: A1, A2',
    });
    assert.deepEqual(seats, ['A1', 'A2']);
  });

  it('derives matching trip scope keys for event and package bookings', () => {
    const scopes = deriveTripScopeKeysForBooking({
      event_id: 'evt-123',
      date: '2026-08-14T10:00:00.000Z',
      notes: 'Package: Maasai Mara Luxury Escape | Destination: Narok | Selected Seats: B1',
    });
    assert.equal(slugifyTripScopeTitle('Maasai Mara Luxury Escape'), 'maasai-mara-luxury-escape');
    assert.equal(extractBookingPackageTitle('Package: Maasai Mara Luxury Escape | Destination: Narok'), 'Maasai Mara Luxury Escape');
    assert.ok(scopes.includes('event:evt-123'));
    assert.ok(scopes.includes('trip:maasai-mara-luxury-escape:2026-08-14'));
    assert.ok(scopes.includes('trip:maasai-mara-luxury-escape:any'));
  });

  it('distinguishes paid bookings from unconfirmed, failed, expired, and cancelled payments', () => {
    assert.equal(getBookingPaymentState({ payment_status: 'paid', status: 'confirmed' }), 'paid');
    assert.equal(isBookingPaymentConfirmed({ payment_status: 'paid', status: 'pending' }), true);

    assert.equal(getBookingPaymentState({ payment_status: 'pending', status: 'pending' }), 'unconfirmed');
    assert.equal(isBookingPaymentConfirmed({ payment_status: 'pending', status: 'pending' }), false);

    assert.equal(getBookingPaymentState({ payment_status: 'failed', status: 'pending' }), 'failed');
    assert.equal(isBookingPaymentConfirmed({ payment_status: 'failed', status: 'pending' }), false);

    assert.equal(getBookingPaymentState({ payment_status: 'expired', status: 'pending' }), 'expired');
    assert.equal(getBookingPaymentState({ payment_status: 'cancelled', status: 'cancelled' }), 'cancelled');
    assert.equal(isBookingPaymentConfirmed({ payment_status: null, status: 'confirmed' }), false);
  });

  it('updates booking notes on partial and full seat removal', () => {
    const original = 'Package: Coastal Express | Coach: 2+1 VIP | Selected Seats: A1, B1, C1';
    const partial = removeSeatsFromBookingNotes(original, ['B1']);
    assert.equal(partial, 'Package: Coastal Express | Coach: 2+1 VIP | Selected Seats: A1, C1');

    const full = removeSeatsFromBookingNotes(partial, ['A1', 'C1']);
    assert.equal(full, 'Package: Coastal Express | Coach: 2+1 VIP | Selected Seats: Released');
  });

  it('SQL migration includes admin trip seat inspection, seat management, and atomic booking seat release RPCs', () => {
    const sql = fs.readFileSync(path.join(process.cwd(), 'supabase/live_event_bus_booking.sql'), 'utf8');

    assert.match(sql, /CREATE OR REPLACE FUNCTION public\.admin_get_trip_seat_reservations\(/);
    assert.match(sql, /CREATE OR REPLACE FUNCTION public\.admin_manage_trip_seat\(/);
    assert.match(sql, /CREATE OR REPLACE FUNCTION public\.admin_release_booking_seats\(/);
    assert.match(sql, /GRANT EXECUTE ON FUNCTION public\.admin_release_booking_seats\(UUID, TEXT\[], BOOLEAN, TEXT\) TO authenticated/);
    assert.match(sql, /UPDATE public\.bookings[\s\S]*seat_numbers = v_remaining_seats[\s\S]*WHERE id = p_booking_id/);
    assert.match(sql, /UPDATE public\.bookings[\s\S]*WHERE id = v_existing\.booking_id/);
  });

  it('server admin seat endpoints require verified admin caller checks', () => {
    const serverSrc = fs.readFileSync(path.join(process.cwd(), 'server.js'), 'utf8');

    assert.match(serverSrc, /app\.get\('\/api\/admin\/trip-seats',[\s\S]*?requireAdminCaller\(req, res\)/);
    assert.match(serverSrc, /app\.post\('\/api\/admin\/trip-seats\/manage',[\s\S]*?requireAdminCaller\(req, res\)/);
    assert.match(serverSrc, /app\.post\('\/api\/admin\/bookings\/release-seats',[\s\S]*?requireAdminCaller\(req, res\)/);
  });
});
