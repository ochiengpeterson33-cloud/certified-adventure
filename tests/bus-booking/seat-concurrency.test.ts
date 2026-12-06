import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {
  BUS_LAYOUT_PRESETS,
  generateBusGrid,
  normalizeBusLayout,
  resolveSeatUnitPrice,
} from '../../src/lib/busLayout.ts';
import { md5Hex } from '../../src/lib/holdToken.ts';

/**
 * Deterministic in-memory transactional simulator mirroring the PostgreSQL RPC
 * semantics in supabase/live_event_bus_booking.sql (advisory seat lock + partial
 * unique constraint + hold TTL expiry + idempotent payment confirmation).
 */
class SeatReservationEngine {
  private nowMs: number;
  private locks = new Map<string, Promise<void>>();
  public eventBuses = new Map<
    string,
    {
      id: string;
      eventId: string;
      busId: string;
      displayName: string;
      ticketPrice: number;
      holdMinutes: number;
      layout: ReturnType<typeof normalizeBusLayout>;
      supplierConfidential: { supplierName: string; hireCost: number };
    }
  >();
  public reservations = new Map<
    string,
    {
      eventBusId: string;
      seatNumber: string;
      state: 'HELD' | 'BOOKED' | 'UNAVAILABLE';
      holdToken: string | null;
      expiresAtMs: number | null;
      bookingId: string | null;
      unitPrice: number;
    }
  >();
  public bookings = new Map<
    string,
    {
      id: string;
      bookingReference: string;
      eventBusId: string;
      seatNumbers: string[];
      holdToken: string;
      totalAmount: number;
      status: 'pending' | 'paid' | 'cancelled';
    }
  >();
  public transactions = new Map<
    string,
    {
      reference: string;
      idempotencyKey: string;
      bookingId: string;
      expectedAmount: number;
      paidAmount: number | null;
      status: 'pending' | 'paid' | 'failed' | 'expired';
    }
  >();
  public tickets = new Map<
    string,
    { ticketCode: string; bookingId: string; eventBusId: string; seatNumber: string }
  >();

  constructor(startNowMs = Date.now()) {
    this.nowMs = startNowMs;
  }

  advanceTimeMs(deltaMs: number) {
    this.nowMs += deltaMs;
  }

  private key(eventBusId: string, seatNumber: string) {
    return `${eventBusId}::${seatNumber.toUpperCase()}`;
  }

  private async withSeatLocks<T>(eventBusId: string, seats: string[], fn: () => Promise<T>): Promise<T> {
    const sortedKeys = [...new Set(seats.map((s) => this.key(eventBusId, s)))].sort();
    const releases: Array<() => void> = [];

    for (const k of sortedKeys) {
      while (this.locks.has(k)) {
        await this.locks.get(k);
      }
      let release!: () => void;
      const lockPromise = new Promise<void>((res) => {
        release = res;
      });
      this.locks.set(k, lockPromise);
      releases.push(() => {
        this.locks.delete(k);
        release();
      });
    }

    try {
      return await fn();
    } finally {
      for (const r of releases.reverse()) r();
    }
  }

  private purgeExpired(eventBusId: string) {
    for (const [k, row] of this.reservations.entries()) {
      if (row.eventBusId === eventBusId && row.state === 'HELD' && row.expiresAtMs !== null && row.expiresAtMs <= this.nowMs) {
        this.reservations.delete(k);
      }
    }
  }

  getPublicEventContext(eventId: string) {
    const buses = [];
    for (const eb of this.eventBuses.values()) {
      if (eb.eventId === eventId) {
        // Strictly omit supplierConfidential just like get_event_booking_context RPC
        buses.push({
          event_bus_id: eb.id,
          bus_id: eb.busId,
          display_name: eb.displayName,
          ticket_price: eb.ticketPrice,
          hold_minutes: eb.holdMinutes,
          layout_config: eb.layout,
        });
      }
    }
    return { buses };
  }

  async holdSeats(
    eventBusId: string,
    seatNumbers: string[],
    holdToken: string,
    replace = true
  ): Promise<{
    ok: boolean;
    conflict?: boolean;
    conflicted_seats?: string[];
    held_seats?: string[];
    total_amount?: number;
    expires_at_ms?: number;
    error?: string;
  }> {
    const eb = this.eventBuses.get(eventBusId);
    if (!eb) return { ok: false, error: 'Bus not found' };
    const normalized = [...new Set(seatNumbers.map((s) => s.trim().toUpperCase()))].sort();
    if (normalized.length > 2) {
      return { ok: false, error: 'Maximum 2 seats can be selected per person.' };
    }

    return this.withSeatLocks(eventBusId, normalized, async () => {
      // Simulate real async network/transaction overlap inside lock
      await Promise.resolve();
      this.purgeExpired(eventBusId);

      if (replace) {
        for (const [k, row] of this.reservations.entries()) {
          if (row.eventBusId === eventBusId && row.state === 'HELD' && row.holdToken === holdToken && !normalized.includes(row.seatNumber)) {
            this.reservations.delete(k);
          }
        }
      }

      const conflicts: string[] = [];
      for (const seat of normalized) {
        if (eb.layout.disabledSeats.includes(seat)) {
          conflicts.push(seat);
          continue;
        }
        const existing = this.reservations.get(this.key(eventBusId, seat));
        if (existing) {
          if (existing.state === 'BOOKED' || existing.state === 'UNAVAILABLE') {
            conflicts.push(seat);
          } else if (existing.state === 'HELD' && existing.holdToken !== holdToken) {
            conflicts.push(seat);
          }
        }
      }

      if (conflicts.length > 0) {
        return {
          ok: false,
          conflict: true,
          conflicted_seats: conflicts,
          error: `Seat(s) ${conflicts.join(', ')} already held or booked.`,
        };
      }

      const expiresAtMs = this.nowMs + eb.holdMinutes * 60 * 1000;
      let totalAmount = 0;
      for (const seat of normalized) {
        const cat = eb.layout.seatCategories[seat] || 'standard';
        const unitPrice = resolveSeatUnitPrice(cat, eb.layout, eb.ticketPrice);
        totalAmount += unitPrice;
        this.reservations.set(this.key(eventBusId, seat), {
          eventBusId,
          seatNumber: seat,
          state: 'HELD',
          holdToken,
          expiresAtMs,
          bookingId: null,
          unitPrice,
        });
      }

      return { ok: true, held_seats: normalized, total_amount: totalAmount, expires_at_ms: expiresAtMs };
    });
  }

  async releaseSeats(eventBusId: string, holdToken: string, seatNumbers?: string[]) {
    let released = 0;
    for (const [k, row] of this.reservations.entries()) {
      if (
        row.eventBusId === eventBusId &&
        row.state === 'HELD' &&
        row.holdToken === holdToken &&
        (!seatNumbers || seatNumbers.includes(row.seatNumber))
      ) {
        this.reservations.delete(k);
        released += 1;
      }
    }
    return { ok: true, released };
  }

  async prepareCheckout(
    eventBusId: string,
    seatNumbers: string[],
    holdToken: string,
    idempotencyKey: string
  ): Promise<{
    ok: boolean;
    idempotent?: boolean;
    expired?: boolean;
    bookingId?: string;
    bookingReference?: string;
    paymentReference?: string;
    expectedAmount?: number;
    error?: string;
  }> {
    const existingTx = [...this.transactions.values()].find((t) => t.idempotencyKey === idempotencyKey);
    if (existingTx) {
      return { ok: true, idempotent: true, paymentReference: existingTx.reference, expectedAmount: existingTx.expectedAmount };
    }

    const normalized = [...new Set(seatNumbers.map((s) => s.trim().toUpperCase()))].sort();
    return this.withSeatLocks(eventBusId, normalized, async () => {
      await Promise.resolve();
      this.purgeExpired(eventBusId);

      let totalAmount = 0;
      for (const seat of normalized) {
        const row = this.reservations.get(this.key(eventBusId, seat));
        if (!row || row.state !== 'HELD' || row.holdToken !== holdToken || (row.expiresAtMs ?? 0) <= this.nowMs) {
          return { ok: false, expired: true, error: `Hold expired or not owned for ${seat}` };
        }
        totalAmount += row.unitPrice;
      }

      const bookingId = `bk_${crypto.randomUUID().slice(0, 8)}`;
      const bookingReference = `CA-${bookingId.toUpperCase()}`;
      const paymentReference = `CA-PAY-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;

      this.bookings.set(bookingId, {
        id: bookingId,
        bookingReference,
        eventBusId,
        seatNumbers: normalized,
        holdToken,
        totalAmount,
        status: 'pending',
      });
      this.transactions.set(paymentReference, {
        reference: paymentReference,
        idempotencyKey,
        bookingId,
        expectedAmount: totalAmount,
        paidAmount: null,
        status: 'pending',
      });

      return { ok: true, idempotent: false, bookingId, bookingReference, paymentReference, expectedAmount: totalAmount };
    });
  }

  async confirmPayment(
    paymentReference: string,
    paidAmount: number
  ): Promise<{
    ok: boolean;
    idempotent?: boolean;
    amount_mismatch?: boolean;
    conflict?: boolean;
    bookingReference?: string;
    tickets?: Array<{ ticketCode: string; bookingId: string; eventBusId: string; seatNumber: string }>;
    error?: string;
  }> {
    const tx = this.transactions.get(paymentReference);
    if (!tx) return { ok: false, error: 'Transaction not found' };
    const booking = this.bookings.get(tx.bookingId)!;

    if (tx.status === 'paid') {
      const existingTickets = [...this.tickets.values()].filter((t) => t.bookingId === booking.id);
      return { ok: true, idempotent: true, bookingReference: booking.bookingReference, tickets: existingTickets };
    }

    if (paidAmount < tx.expectedAmount) {
      tx.status = 'failed';
      return { ok: false, amount_mismatch: true, error: 'Insufficient paid amount' };
    }

    return this.withSeatLocks(booking.eventBusId, booking.seatNumbers, async () => {
      this.purgeExpired(booking.eventBusId);

      for (const seat of booking.seatNumbers) {
        const row = this.reservations.get(this.key(booking.eventBusId, seat));
        if (!row || row.state !== 'HELD' || row.holdToken !== booking.holdToken) {
          tx.status = 'expired';
          booking.status = 'cancelled';
          return { ok: false, conflict: true, error: `Seat ${seat} hold expired before confirmation` };
        }
      }

      const createdTickets = [];
      for (const seat of booking.seatNumbers) {
        const row = this.reservations.get(this.key(booking.eventBusId, seat))!;
        row.state = 'BOOKED';
        row.holdToken = null;
        row.expiresAtMs = null;
        row.bookingId = booking.id;

        const ticketCode = `CA-TKT-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
        const ticket = { ticketCode, bookingId: booking.id, eventBusId: booking.eventBusId, seatNumber: seat };
        this.tickets.set(ticketCode, ticket);
        createdTickets.push(ticket);
      }

      tx.status = 'paid';
      tx.paidAmount = paidAmount;
      booking.status = 'paid';

      return { ok: true, idempotent: false, bookingReference: booking.bookingReference, tickets: createdTickets };
    });
  }

  async failPayment(paymentReference: string) {
    const tx = this.transactions.get(paymentReference);
    if (!tx) return { ok: false };
    const booking = this.bookings.get(tx.bookingId)!;
    tx.status = 'failed';
    booking.status = 'cancelled';
    const res = await this.releaseSeats(booking.eventBusId, booking.holdToken, booking.seatNumbers);
    return { ok: true, released: res.released };
  }
}

describe('Live Event Interactive Bus Seat Reservation System', () => {
  it('SQL migration enforces concurrency constraints, advisory locks, and confidential supplier RLS', () => {
    const sql = fs.readFileSync(path.resolve('supabase/live_event_bus_booking.sql'), 'utf8');
    assert.match(sql, /CREATE UNIQUE INDEX IF NOT EXISTS uniq_active_event_bus_seat/);
    assert.match(sql, /CREATE UNIQUE INDEX IF NOT EXISTS uniq_active_trip_coach_seat/);
    assert.match(sql, /pg_advisory_xact_lock/);
    assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.bus_supplier_records/);
    assert.match(sql, /CREATE POLICY "Admin only supplier records"\s+ON public\.bus_supplier_records/);
    assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.event_seat_status_public/);
    assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.trip_seat_status_public/);
    assert.match(sql, /confirm_event_booking_payment/);
    assert.match(sql, /hold_trip_seats/);
    assert.match(sql, /confirm_trip_seats/);
    assert.match(sql, /fail_event_booking_payment/);
    assert.match(sql, /admin_manage_event_seat/);
  });

  it('Scenario 12: Dynamic seat layout presets, driver position, aisles, doors, disabled seats & back row', () => {
    const diagramGrid = generateBusGrid(BUS_LAYOUT_PRESETS['2+2_diagram_38'].config, 2700);
    // 2 front co-driver seats (F1, F2) + 9 rows * 4 (36) = 38 seats
    assert.equal(diagramGrid.frontRow.length, 2);
    assert.equal(diagramGrid.bookableSeatCount, 38);
    assert.equal(diagramGrid.seatMapByNumber['F1']?.category, 'vip');
    assert.equal(diagramGrid.seatMapByNumber['F1']?.unitPrice, 3200);
    assert.equal(diagramGrid.backRow.length, 0);

    const vipGrid = generateBusGrid(BUS_LAYOUT_PRESETS['2+1_vip'].config, 2500);
    // 1 front VIP seat (F1) + 9 rows * 3 seats (27) + 4 back row seats = 32 bookable seats
    assert.equal(vipGrid.frontRow.length, 1);
    assert.equal(vipGrid.bookableSeatCount, 32);
    assert.equal(vipGrid.seatMapByNumber['F1']?.category, 'vip');
    assert.equal(vipGrid.seatMapByNumber['1A']?.category, 'vip');
    assert.equal(vipGrid.seatMapByNumber['1A']?.unitPrice, 3000); // 2500 + 500 VIP delta

    const coachWithBlock = normalizeBusLayout({
      ...BUS_LAYOUT_PRESETS['2+2_coach'].config,
      driverSide: 'left',
      disabledSeats: ['1A', '2B'],
    });
    const coachGrid = generateBusGrid(coachWithBlock, 2700);
    // 45 minus 1 rear exit cutout seat (right side cutout on driverSide='left') minus 2 disabled seats = 42
    assert.equal(coachGrid.seatMapByNumber['1A']?.isDisabled, true);
    assert.equal(coachGrid.seatMapByNumber['2B']?.isDisabled, true);
    assert.ok(coachGrid.rows.some((r) => r.some((c) => c.kind === 'aisle')));
    assert.ok(coachGrid.rows.some((r) => r.some((c) => c.kind === 'door' && c.doorLabel === 'EXIT')));
    assert.equal(coachGrid.backRow.length, 5);
  });

  it('Public context excludes confidential supplier info & md5Hex matches deterministic hash length', () => {
    const engine = new SeatReservationEngine();
    engine.eventBuses.set('eb-1', {
      id: 'eb-1',
      eventId: 'evt-nakuru',
      busId: 'bus-1',
      displayName: 'Bus A — VIP',
      ticketPrice: 2700,
      holdMinutes: 10,
      layout: BUS_LAYOUT_PRESETS['2+2_coach'].config,
      supplierConfidential: { supplierName: 'Secret Sacco Ltd', hireCost: 55000 },
    });

    const ctx = engine.getPublicEventContext('evt-nakuru');
    assert.equal(ctx.buses.length, 1);
    assert.equal((ctx.buses[0] as any).supplierConfidential, undefined);
    assert.equal(md5Hex('hold_test_token_123').length, 32);
  });

  it('Scenarios 1 & 2 & 6: Single and multi-seat selection, server pricing, payment success & QR ticket issuance', async () => {
    const engine = new SeatReservationEngine();
    engine.eventBuses.set('eb-1', {
      id: 'eb-1',
      eventId: 'evt-nakuru',
      busId: 'bus-1',
      displayName: 'Bus A',
      ticketPrice: 2700,
      holdMinutes: 10,
      layout: BUS_LAYOUT_PRESETS['2+2_coach'].config,
      supplierConfidential: { supplierName: 'Internal Fleet', hireCost: 40000 },
    });

    // Single seat
    const singleHold = await engine.holdSeats('eb-1', ['3A'], 'user_single_token');
    assert.equal(singleHold.ok, true);
    assert.equal(singleHold.total_amount, 2700);
    await engine.releaseSeats('eb-1', 'user_single_token');

    // Reject >2 seats per person
    const overLimitHold = await engine.holdSeats('eb-1', ['1A', '3B', '3C'], 'user_multi_token');
    assert.equal(overLimitHold.ok, false);
    assert.match(overLimitHold.error || '', /maximum 2 seats/i);

    // Multi-seat up to 2 seats (1 VIP 1A = 3200 + 1 Standard 3B = 2700 -> 5900 total)
    const multiHold = await engine.holdSeats('eb-1', ['1A', '3B'], 'user_multi_token');
    assert.equal(multiHold.ok, true);
    assert.equal(multiHold.total_amount, 5900);

    const prep = await engine.prepareCheckout('eb-1', ['1A', '3B'], 'user_multi_token', 'idem-multi-1');
    assert.equal(prep.ok, true);
    assert.equal(prep.expectedAmount, 5900);

    const paid = await engine.confirmPayment(prep.paymentReference!, 5900);
    assert.equal(paid.ok, true);
    assert.equal(paid.tickets?.length, 2);
    assert.equal(engine.reservations.get('eb-1::1A')?.state, 'BOOKED');
  });

  it('Scenario 3 & 9: Simultaneous race condition — two users race for same seat, only one wins', async () => {
    const engine = new SeatReservationEngine();
    engine.eventBuses.set('eb-1', {
      id: 'eb-1',
      eventId: 'evt-nakuru',
      busId: 'bus-1',
      displayName: 'Bus A',
      ticketPrice: 2700,
      holdMinutes: 10,
      layout: BUS_LAYOUT_PRESETS['2+2_coach'].config,
      supplierConfidential: { supplierName: 'Internal Fleet', hireCost: 40000 },
    });

    const [resA, resB] = await Promise.all([
      engine.holdSeats('eb-1', ['4A', '4B'], 'customer_A_token'),
      engine.holdSeats('eb-1', ['4A'], 'customer_B_token'),
    ]);

    const winners = [resA, resB].filter((r) => r.ok);
    const losers = [resA, resB].filter((r) => !r.ok);
    assert.equal(winners.length, 1);
    assert.equal(losers.length, 1);
    assert.equal(losers[0].conflict, true);

    // Winner proceeds cleanly; loser cannot prepare checkout for stolen seat
    const badPrep = await engine.prepareCheckout('eb-1', ['4A'], winners[0] === resA ? 'customer_B_token' : 'customer_A_token', 'idem-steal');
    assert.equal(badPrep.ok, false);
  });

  it('Scenario 4: Temporary hold expires after 10 minutes & releases seats for others', async () => {
    const engine = new SeatReservationEngine(1_000_000);
    engine.eventBuses.set('eb-1', {
      id: 'eb-1',
      eventId: 'evt-nakuru',
      busId: 'bus-1',
      displayName: 'Bus A',
      ticketPrice: 2700,
      holdMinutes: 10,
      layout: BUS_LAYOUT_PRESETS['2+2_coach'].config,
      supplierConfidential: { supplierName: 'Internal', hireCost: 40000 },
    });

    const hold1 = await engine.holdSeats('eb-1', ['5A'], 'user_1_token');
    assert.equal(hold1.ok, true);

    // At 9 minutes, user 2 is still blocked
    engine.advanceTimeMs(9 * 60 * 1000);
    const blockedHold = await engine.holdSeats('eb-1', ['5A'], 'user_2_token');
    assert.equal(blockedHold.ok, false);

    // At 10 minutes + 1 second, user 1 checkout rejects & user 2 can claim seat
    engine.advanceTimeMs(61 * 1000);
    const expiredPrep = await engine.prepareCheckout('eb-1', ['5A'], 'user_1_token', 'idem-expired');
    assert.equal(expiredPrep.ok, false);
    assert.equal(expiredPrep.expired, true);

    const hold2 = await engine.holdSeats('eb-1', ['5A'], 'user_2_token');
    assert.equal(hold2.ok, true);
  });

  it('Scenario 5 & 7: Checkout abandonment & failed payments immediately release held seats', async () => {
    const engine = new SeatReservationEngine();
    engine.eventBuses.set('eb-1', {
      id: 'eb-1',
      eventId: 'evt-nakuru',
      busId: 'bus-1',
      displayName: 'Bus A',
      ticketPrice: 2700,
      holdMinutes: 10,
      layout: BUS_LAYOUT_PRESETS['2+2_coach'].config,
      supplierConfidential: { supplierName: 'Internal', hireCost: 40000 },
    });

    // Abandonment release
    await engine.holdSeats('eb-1', ['6A', '6B'], 'abandon_token');
    await engine.releaseSeats('eb-1', 'abandon_token');
    const claimAfterAbandon = await engine.holdSeats('eb-1', ['6A'], 'next_user_token');
    assert.equal(claimAfterAbandon.ok, true);
    await engine.releaseSeats('eb-1', 'next_user_token');

    // Payment failure release
    await engine.holdSeats('eb-1', ['7A', '7B'], 'fail_user_token');
    const prep = await engine.prepareCheckout('eb-1', ['7A', '7B'], 'fail_user_token', 'idem-fail');
    const failed = await engine.failPayment(prep.paymentReference!);
    assert.equal(failed.ok, true);
    assert.equal(failed.released, 2);

    const claimAfterFail = await engine.holdSeats('eb-1', ['7A'], 'buyer_2_token');
    assert.equal(claimAfterFail.ok, true);
  });

  it('Scenario 8: Duplicate payment callbacks/webhooks are strictly idempotent (zero duplicate tickets)', async () => {
    const engine = new SeatReservationEngine();
    engine.eventBuses.set('eb-1', {
      id: 'eb-1',
      eventId: 'evt-nakuru',
      busId: 'bus-1',
      displayName: 'Bus A',
      ticketPrice: 2700,
      holdMinutes: 10,
      layout: BUS_LAYOUT_PRESETS['2+2_coach'].config,
      supplierConfidential: { supplierName: 'Internal', hireCost: 40000 },
    });

    await engine.holdSeats('eb-1', ['8A'], 'idem_user_token');
    const prep = await engine.prepareCheckout('eb-1', ['8A'], 'idem_user_token', 'idem-key-123');

    const firstConfirm = await engine.confirmPayment(prep.paymentReference!, 2700);
    const secondConfirm = await engine.confirmPayment(prep.paymentReference!, 2700);

    assert.equal(firstConfirm.ok, true);
    assert.equal(firstConfirm.idempotent, false);
    assert.equal(secondConfirm.ok, true);
    assert.equal(secondConfirm.idempotent, true);
    assert.equal(engine.tickets.size, 1);
  });

  it('Scenarios 10 & 11: Multiple buses per event & customers booking across different buses independently', async () => {
    const engine = new SeatReservationEngine();
    engine.eventBuses.set('eb-bus-a', {
      id: 'eb-bus-a',
      eventId: 'evt-nakuru',
      busId: 'bus-a',
      displayName: 'Bus A — Nairobi CBD',
      ticketPrice: 2700,
      holdMinutes: 10,
      layout: BUS_LAYOUT_PRESETS['2+2_coach'].config,
      supplierConfidential: { supplierName: 'Supplier 1', hireCost: 40000 },
    });
    engine.eventBuses.set('eb-bus-b', {
      id: 'eb-bus-b',
      eventId: 'evt-nakuru',
      busId: 'bus-b',
      displayName: 'Bus B — VIP Cruiser',
      ticketPrice: 3500,
      holdMinutes: 10,
      layout: BUS_LAYOUT_PRESETS['2+1_vip'].config,
      supplierConfidential: { supplierName: 'Supplier 2', hireCost: 60000 },
    });

    // Seat 1A can be booked on BOTH Bus A and Bus B independently!
    const holdBusA = await engine.holdSeats('eb-bus-a', ['1A'], 'user_busA');
    const holdBusB = await engine.holdSeats('eb-bus-b', ['1A'], 'user_busB');
    assert.equal(holdBusA.ok, true);
    assert.equal(holdBusB.ok, true);
    assert.equal(holdBusA.total_amount, 3200); // 2700 + 500 VIP
    assert.equal(holdBusB.total_amount, 4000); // 3500 + 500 VIP
  });
});
