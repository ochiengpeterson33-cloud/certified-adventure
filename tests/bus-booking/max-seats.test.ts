import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { MAX_SEATS_PER_PERSON } from '../../src/lib/busLayout.ts';

describe('Maximum 2 seats per person enforcement', () => {
  it('defines MAX_SEATS_PER_PERSON = 2 in shared busLayout constants', () => {
    assert.equal(MAX_SEATS_PER_PERSON, 2);
  });

  it('enforces the 2-seat limit in BookingModal and useEventBusBooking', () => {
    const modalSrc = fs.readFileSync(path.join(process.cwd(), 'src/components/BookingModal.tsx'), 'utf8');
    const hookSrc = fs.readFileSync(path.join(process.cwd(), 'src/hooks/useEventBusBooking.ts'), 'utf8');

    assert.match(modalSrc, /localSelectedSeats\.length >= MAX_SEATS_PER_PERSON/);
    assert.match(modalSrc, /mySelectedSeats\.length >= MAX_SEATS_PER_PERSON/);
    assert.match(modalSrc, /activeSeats\.length > MAX_SEATS_PER_PERSON/);
    assert.match(modalSrc, /maxSelectableSeats=\{MAX_SEATS_PER_PERSON\}/);

    assert.match(hookSrc, /uniqueSeats\.length > MAX_SEATS_PER_PERSON/);
  });

  it('enforces max 2 seats across all Express booking API endpoints', () => {
    const serverSrc = fs.readFileSync(path.join(process.cwd(), 'server.js'), 'utf8');

    assert.match(serverSrc, /app\.post\('\/api\/event-booking\/seats\/hold'[\s\S]*?if \(seatNumbers\.length > 2\)/);
    assert.match(serverSrc, /app\.post\('\/api\/event-booking\/checkout\/init'[\s\S]*?if \(seatNumbers\.length > 2\)/);
    assert.match(serverSrc, /const MAX_SEATS_PER_PERSON = 2;/);
    assert.match(serverSrc, /app\.post\('\/api\/trip-booking\/seats\/hold'[\s\S]*?seatNumbers\.length > MAX_SEATS_PER_PERSON/);
    assert.match(serverSrc, /app\.post\('\/api\/trip-booking\/seats\/confirm'[\s\S]*?seatNumbers\.length > MAX_SEATS_PER_PERSON/);
  });

  it('enforces max 2 seats inside PostgreSQL hold, checkout, and confirm RPCs', () => {
    const sql = fs.readFileSync(path.join(process.cwd(), 'supabase/live_event_bus_booking.sql'), 'utf8');

    assert.match(sql, /CREATE OR REPLACE FUNCTION public\.hold_event_seats[\s\S]*?array_length\(v_seats, 1\) > 2/);
    assert.match(sql, /CREATE OR REPLACE FUNCTION public\.prepare_event_booking_checkout[\s\S]*?array_length\(v_seats, 1\) > 2/);
    assert.match(sql, /CREATE OR REPLACE FUNCTION public\.hold_trip_seats[\s\S]*?array_length\(v_seats, 1\) > 2/);
    assert.match(sql, /CREATE OR REPLACE FUNCTION public\.confirm_trip_seats[\s\S]*?array_length\(v_seats, 1\) > 2/);
    assert.doesNotMatch(sql, /Maximum 20 seats/);
  });
});
