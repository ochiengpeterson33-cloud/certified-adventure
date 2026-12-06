-- ============================================================================
-- CERTIFIED ADVENTURES — LIVE EVENT BUS SEAT RESERVATION & TICKETING MIGRATION
-- Non-destructive & idempotent: preserves all existing events, bookings,
-- packages, road trips, and merch records while adding concurrency-safe bus
-- seating, temporary holds, idempotent payments, QR tickets, and audit logs.
-- ============================================================================

-- 1. Safely extend existing enums & tables
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_type WHERE typname = 'booking_status') THEN
    ALTER TYPE public.booking_status ADD VALUE IF NOT EXISTS 'confirmed';
  END IF;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

ALTER TABLE public.events
  ADD COLUMN IF NOT EXISTS status TEXT DEFAULT 'Upcoming',
  ADD COLUMN IF NOT EXISTS total_capacity INTEGER,
  ADD COLUMN IF NOT EXISTS ticket_price NUMERIC DEFAULT 0,
  ADD COLUMN IF NOT EXISTS hold_duration_minutes INTEGER DEFAULT 10,
  ADD COLUMN IF NOT EXISTS currency TEXT DEFAULT 'KES';

ALTER TABLE public.bookings
  ADD COLUMN IF NOT EXISTS booking_reference TEXT,
  ADD COLUMN IF NOT EXISTS event_bus_id UUID,
  ADD COLUMN IF NOT EXISTS bus_id UUID,
  ADD COLUMN IF NOT EXISTS seat_numbers TEXT[],
  ADD COLUMN IF NOT EXISTS ticket_count INTEGER DEFAULT 1,
  ADD COLUMN IF NOT EXISTS hold_token TEXT,
  ADD COLUMN IF NOT EXISTS payment_status TEXT DEFAULT 'pending',
  ADD COLUMN IF NOT EXISTS payment_reference TEXT,
  ADD COLUMN IF NOT EXISTS payment_provider TEXT,
  ADD COLUMN IF NOT EXISTS currency TEXT DEFAULT 'KES',
  ADD COLUMN IF NOT EXISTS qr_summary_code TEXT,
  ADD COLUMN IF NOT EXISTS paid_at TIMESTAMPTZ;

CREATE UNIQUE INDEX IF NOT EXISTS bookings_booking_reference_uniq
  ON public.bookings (booking_reference)
  WHERE booking_reference IS NOT NULL;

-- 2. Fleet Bus Definitions (Public displays seat layout; zero supplier secrets)
CREATE TABLE IF NOT EXISTS public.buses (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  name TEXT NOT NULL,
  registration_plate TEXT,
  bus_type TEXT NOT NULL DEFAULT 'Executive Coach',
  total_seats INTEGER NOT NULL DEFAULT 44 CHECK (total_seats BETWEEN 1 AND 120),
  layout_config JSONB NOT NULL DEFAULT '{}'::jsonb,
  amenities TEXT[] DEFAULT ARRAY[]::TEXT[],
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.buses ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public read active buses" ON public.buses;
CREATE POLICY "Public read active buses"
  ON public.buses FOR SELECT TO public
  USING (is_active = true);

DROP POLICY IF EXISTS "Admin read all buses" ON public.buses;
CREATE POLICY "Admin read all buses"
  ON public.buses FOR SELECT TO authenticated
  USING (public.has_role(ARRAY['Super Admin', 'Admin', 'Bookings Manager', 'Customer Support']::public.user_role[]));

DROP POLICY IF EXISTS "Admin manage buses" ON public.buses;
CREATE POLICY "Admin manage buses"
  ON public.buses FOR ALL TO authenticated
  USING (public.has_role(ARRAY['Super Admin', 'Admin', 'Bookings Manager']::public.user_role[]))
  WITH CHECK (public.has_role(ARRAY['Super Admin', 'Admin', 'Bookings Manager']::public.user_role[]));

-- 3. Strictly Confidential Bus Supplier Records (ADMIN-ONLY RLS — NEVER PUBLIC)
CREATE TABLE IF NOT EXISTS public.bus_supplier_records (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  bus_id UUID NOT NULL REFERENCES public.buses(id) ON DELETE CASCADE,
  event_id UUID REFERENCES public.events(id) ON DELETE SET NULL,
  supplier_name TEXT NOT NULL,
  supplier_contact TEXT,
  supplier_phone TEXT,
  driver_name TEXT,
  driver_phone TEXT,
  hire_cost NUMERIC CHECK (hire_cost IS NULL OR hire_cost >= 0),
  payment_terms TEXT,
  internal_notes TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.bus_supplier_records ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admin only supplier records" ON public.bus_supplier_records;
CREATE POLICY "Admin only supplier records"
  ON public.bus_supplier_records FOR ALL TO authenticated
  USING (public.has_role(ARRAY['Super Admin', 'Admin', 'Bookings Manager']::public.user_role[]))
  WITH CHECK (public.has_role(ARRAY['Super Admin', 'Admin', 'Bookings Manager']::public.user_role[]));

-- 4. Event <-> Bus Assignment Table
CREATE TABLE IF NOT EXISTS public.event_buses (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  event_id UUID NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  bus_id UUID NOT NULL REFERENCES public.buses(id) ON DELETE RESTRICT,
  display_name TEXT NOT NULL,
  departure_point TEXT,
  departure_time TIMESTAMPTZ,
  ticket_price NUMERIC NOT NULL DEFAULT 0 CHECK (ticket_price >= 0),
  category_prices JSONB NOT NULL DEFAULT '{}'::jsonb,
  hold_minutes INTEGER NOT NULL DEFAULT 10 CHECK (hold_minutes BETWEEN 1 AND 60),
  layout_override JSONB,
  is_active BOOLEAN NOT NULL DEFAULT true,
  display_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE (event_id, bus_id)
);

CREATE INDEX IF NOT EXISTS idx_event_buses_event_active
  ON public.event_buses (event_id, is_active, display_order);

ALTER TABLE public.event_buses ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public read active event buses" ON public.event_buses;
CREATE POLICY "Public read active event buses"
  ON public.event_buses FOR SELECT TO public
  USING (is_active = true);

DROP POLICY IF EXISTS "Admin manage event buses" ON public.event_buses;
CREATE POLICY "Admin manage event buses"
  ON public.event_buses FOR ALL TO authenticated
  USING (public.has_role(ARRAY['Super Admin', 'Admin', 'Bookings Manager', 'Customer Support']::public.user_role[]))
  WITH CHECK (public.has_role(ARRAY['Super Admin', 'Admin', 'Bookings Manager']::public.user_role[]));

-- Add FK on bookings.event_bus_id if not already present
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'bookings_event_bus_id_fkey'
  ) THEN
    ALTER TABLE public.bookings
      ADD CONSTRAINT bookings_event_bus_id_fkey
      FOREIGN KEY (event_bus_id) REFERENCES public.event_buses(id) ON DELETE SET NULL;
  END IF;
END $$;

-- 5. Authoritative Seat Reservations (Holds, Confirmed Bookings, Admin Blocks)
CREATE TABLE IF NOT EXISTS public.event_seat_reservations (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  event_id UUID NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  event_bus_id UUID NOT NULL REFERENCES public.event_buses(id) ON DELETE CASCADE,
  bus_id UUID NOT NULL REFERENCES public.buses(id) ON DELETE RESTRICT,
  seat_number TEXT NOT NULL,
  seat_category TEXT NOT NULL DEFAULT 'standard',
  state TEXT NOT NULL CHECK (state IN ('HELD', 'BOOKED', 'UNAVAILABLE')),
  hold_token TEXT,
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  booking_id UUID REFERENCES public.bookings(id) ON DELETE SET NULL,
  unit_price NUMERIC NOT NULL DEFAULT 0 CHECK (unit_price >= 0),
  passenger_name TEXT,
  passenger_email TEXT,
  passenger_phone TEXT,
  expires_at TIMESTAMPTZ,
  admin_note TEXT,
  updated_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- CRITICAL CONCURRENCY GUARD: Only ONE active reservation (HELD, BOOKED, UNAVAILABLE)
-- can exist per (event_bus_id, seat_number) at any point in time.
CREATE UNIQUE INDEX IF NOT EXISTS uniq_active_event_bus_seat
  ON public.event_seat_reservations (event_bus_id, seat_number)
  WHERE state IN ('HELD', 'BOOKED', 'UNAVAILABLE');

CREATE INDEX IF NOT EXISTS idx_seat_res_hold_expiry
  ON public.event_seat_reservations (event_bus_id, state, expires_at);

CREATE INDEX IF NOT EXISTS idx_seat_res_booking
  ON public.event_seat_reservations (booking_id)
  WHERE booking_id IS NOT NULL;

ALTER TABLE public.event_seat_reservations ENABLE ROW LEVEL SECURITY;

-- Raw table contains passenger PII; restrict direct SELECT to Admins or the owning user
DROP POLICY IF EXISTS "Users read own seat reservations" ON public.event_seat_reservations;
CREATE POLICY "Users read own seat reservations"
  ON public.event_seat_reservations FOR SELECT TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Admin manage seat reservations" ON public.event_seat_reservations;
CREATE POLICY "Admin manage seat reservations"
  ON public.event_seat_reservations FOR ALL TO authenticated
  USING (public.has_role(ARRAY['Super Admin', 'Admin', 'Bookings Manager', 'Customer Support']::public.user_role[]))
  WITH CHECK (public.has_role(ARRAY['Super Admin', 'Admin', 'Bookings Manager']::public.user_role[]));

-- 6. Zero-PII Realtime Seat Status Mirror (Safe for Public Subscriptions)
CREATE TABLE IF NOT EXISTS public.event_seat_status_public (
  event_bus_id UUID NOT NULL REFERENCES public.event_buses(id) ON DELETE CASCADE,
  seat_number TEXT NOT NULL,
  event_id UUID NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  state TEXT NOT NULL CHECK (state IN ('HELD', 'BOOKED', 'UNAVAILABLE')),
  seat_category TEXT NOT NULL DEFAULT 'standard',
  hold_token_hash TEXT,
  expires_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  PRIMARY KEY (event_bus_id, seat_number)
);

CREATE INDEX IF NOT EXISTS idx_seat_status_pub_event
  ON public.event_seat_status_public (event_id, event_bus_id);

ALTER TABLE public.event_seat_status_public ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public read sanitized seat status" ON public.event_seat_status_public;
CREATE POLICY "Public read sanitized seat status"
  ON public.event_seat_status_public FOR SELECT TO public
  USING (true);

CREATE OR REPLACE FUNCTION public.sync_event_seat_status_public()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF (TG_OP = 'DELETE') THEN
    DELETE FROM public.event_seat_status_public
    WHERE event_bus_id = OLD.event_bus_id AND seat_number = OLD.seat_number;
    RETURN OLD;
  END IF;

  IF (NEW.state IN ('HELD', 'BOOKED', 'UNAVAILABLE')) THEN
    INSERT INTO public.event_seat_status_public (
      event_bus_id, seat_number, event_id, state, seat_category, hold_token_hash, expires_at, updated_at
    )
    VALUES (
      NEW.event_bus_id,
      NEW.seat_number,
      NEW.event_id,
      NEW.state,
      NEW.seat_category,
      CASE WHEN NEW.state = 'HELD' AND NEW.hold_token IS NOT NULL THEN md5(NEW.hold_token) ELSE NULL END,
      NEW.expires_at,
      NOW()
    )
    ON CONFLICT (event_bus_id, seat_number)
    DO UPDATE SET
      state = EXCLUDED.state,
      seat_category = EXCLUDED.seat_category,
      hold_token_hash = EXCLUDED.hold_token_hash,
      expires_at = EXCLUDED.expires_at,
      updated_at = NOW();
  ELSE
    DELETE FROM public.event_seat_status_public
    WHERE event_bus_id = NEW.event_bus_id AND seat_number = NEW.seat_number;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_event_seat_status_public ON public.event_seat_reservations;
CREATE TRIGGER trg_sync_event_seat_status_public
  AFTER INSERT OR UPDATE OR DELETE ON public.event_seat_reservations
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_event_seat_status_public();

-- 7. Payment Transactions (Idempotent Server-Verified Gateway Tracking)
CREATE TABLE IF NOT EXISTS public.payment_transactions (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  booking_id UUID NOT NULL REFERENCES public.bookings(id) ON DELETE CASCADE,
  event_id UUID REFERENCES public.events(id) ON DELETE SET NULL,
  event_bus_id UUID REFERENCES public.event_buses(id) ON DELETE SET NULL,
  provider TEXT NOT NULL,
  reference TEXT NOT NULL UNIQUE,
  idempotency_key TEXT NOT NULL UNIQUE,
  expected_amount NUMERIC NOT NULL CHECK (expected_amount >= 0),
  paid_amount NUMERIC,
  currency TEXT NOT NULL DEFAULT 'KES',
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid', 'failed', 'expired')),
  gateway_payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  verified_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.payment_transactions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users read own payment transactions" ON public.payment_transactions;
CREATE POLICY "Users read own payment transactions"
  ON public.payment_transactions FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.bookings b
      WHERE b.id = booking_id AND b.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "Admin read payment transactions" ON public.payment_transactions;
CREATE POLICY "Admin read payment transactions"
  ON public.payment_transactions FOR SELECT TO authenticated
  USING (public.has_role(ARRAY['Super Admin', 'Admin', 'Bookings Manager']::public.user_role[]));

-- 8. Individual QR-Coded Event Tickets
CREATE TABLE IF NOT EXISTS public.event_tickets (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  booking_id UUID NOT NULL REFERENCES public.bookings(id) ON DELETE CASCADE,
  reservation_id UUID REFERENCES public.event_seat_reservations(id) ON DELETE SET NULL,
  event_id UUID NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  event_bus_id UUID NOT NULL REFERENCES public.event_buses(id) ON DELETE CASCADE,
  bus_id UUID NOT NULL REFERENCES public.buses(id) ON DELETE RESTRICT,
  seat_number TEXT NOT NULL,
  seat_category TEXT NOT NULL DEFAULT 'standard',
  ticket_code TEXT NOT NULL UNIQUE,
  qr_payload TEXT NOT NULL,
  passenger_name TEXT NOT NULL,
  passenger_email TEXT NOT NULL,
  passenger_phone TEXT,
  unit_price NUMERIC NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'valid' CHECK (status IN ('valid', 'checked_in', 'cancelled')),
  checked_in_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS uniq_valid_ticket_per_seat
  ON public.event_tickets (event_bus_id, seat_number)
  WHERE status IN ('valid', 'checked_in');

ALTER TABLE public.event_tickets ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users read own event tickets" ON public.event_tickets;
CREATE POLICY "Users read own event tickets"
  ON public.event_tickets FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.bookings b
      WHERE b.id = booking_id AND b.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "Admin manage event tickets" ON public.event_tickets;
CREATE POLICY "Admin manage event tickets"
  ON public.event_tickets FOR ALL TO authenticated
  USING (public.has_role(ARRAY['Super Admin', 'Admin', 'Bookings Manager', 'Customer Support']::public.user_role[]))
  WITH CHECK (public.has_role(ARRAY['Super Admin', 'Admin', 'Bookings Manager']::public.user_role[]));

-- 9. Immutable Seat Audit Logs & Confirmation Notification Log
CREATE TABLE IF NOT EXISTS public.seat_audit_logs (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  event_id UUID REFERENCES public.events(id) ON DELETE SET NULL,
  event_bus_id UUID REFERENCES public.event_buses(id) ON DELETE SET NULL,
  seat_number TEXT NOT NULL,
  action TEXT NOT NULL,
  previous_state TEXT,
  new_state TEXT,
  actor_user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  actor_role TEXT,
  reason TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_seat_audit_event_bus
  ON public.seat_audit_logs (event_bus_id, created_at DESC);

ALTER TABLE public.seat_audit_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admin read seat audit logs" ON public.seat_audit_logs;
CREATE POLICY "Admin read seat audit logs"
  ON public.seat_audit_logs FOR SELECT TO authenticated
  USING (public.has_role(ARRAY['Super Admin', 'Admin', 'Bookings Manager']::public.user_role[]));

CREATE TABLE IF NOT EXISTS public.booking_notifications (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  booking_id UUID REFERENCES public.bookings(id) ON DELETE CASCADE,
  recipient_email TEXT NOT NULL,
  channel TEXT NOT NULL DEFAULT 'email',
  status TEXT NOT NULL DEFAULT 'queued',
  provider_message_id TEXT,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.booking_notifications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admin read booking notifications" ON public.booking_notifications;
CREATE POLICY "Admin read booking notifications"
  ON public.booking_notifications FOR SELECT TO authenticated
  USING (public.has_role(ARRAY['Super Admin', 'Admin', 'Bookings Manager']::public.user_role[]));

-- Triggers for updated_at
DROP TRIGGER IF EXISTS set_timestamp_buses ON public.buses;
CREATE TRIGGER set_timestamp_buses BEFORE UPDATE ON public.buses FOR EACH ROW EXECUTE PROCEDURE public.trigger_set_timestamp();

DROP TRIGGER IF EXISTS set_timestamp_bus_supplier_records ON public.bus_supplier_records;
CREATE TRIGGER set_timestamp_bus_supplier_records BEFORE UPDATE ON public.bus_supplier_records FOR EACH ROW EXECUTE PROCEDURE public.trigger_set_timestamp();

DROP TRIGGER IF EXISTS set_timestamp_event_buses ON public.event_buses;
CREATE TRIGGER set_timestamp_event_buses BEFORE UPDATE ON public.event_buses FOR EACH ROW EXECUTE PROCEDURE public.trigger_set_timestamp();

DROP TRIGGER IF EXISTS set_timestamp_event_seat_reservations ON public.event_seat_reservations;
CREATE TRIGGER set_timestamp_event_seat_reservations BEFORE UPDATE ON public.event_seat_reservations FOR EACH ROW EXECUTE PROCEDURE public.trigger_set_timestamp();

DROP TRIGGER IF EXISTS set_timestamp_payment_transactions ON public.payment_transactions;
CREATE TRIGGER set_timestamp_payment_transactions BEFORE UPDATE ON public.payment_transactions FOR EACH ROW EXECUTE PROCEDURE public.trigger_set_timestamp();

-- ============================================================================
-- HELPER FUNCTION: Clean Expired Holds Atomically & Log Expiration
-- ============================================================================
CREATE OR REPLACE FUNCTION public.purge_expired_seat_holds(p_event_bus_id UUID DEFAULT NULL)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_deleted INTEGER := 0;
BEGIN
  WITH expired AS (
    DELETE FROM public.event_seat_reservations
    WHERE state = 'HELD'
      AND expires_at IS NOT NULL
      AND expires_at <= NOW()
      AND (p_event_bus_id IS NULL OR event_bus_id = p_event_bus_id)
    RETURNING event_id, event_bus_id, seat_number, hold_token, expires_at
  ),
  logged AS (
    INSERT INTO public.seat_audit_logs (
      event_id, event_bus_id, seat_number, action, previous_state, new_state, actor_role, reason, metadata
    )
    SELECT
      event_id,
      event_bus_id,
      seat_number,
      'expire',
      'HELD',
      'AVAILABLE',
      'system',
      'Temporary seat reservation expired',
      jsonb_build_object('expired_at', expires_at)
    FROM expired
  )
  SELECT COUNT(*) INTO v_deleted FROM expired;

  RETURN COALESCE(v_deleted, 0);
END;
$$;

-- ============================================================================
-- HELPER FUNCTION: Compute Authoritative Seat Unit Price From Layout & Overrides
-- ============================================================================
CREATE OR REPLACE FUNCTION public.resolve_seat_price_and_category(
  p_layout JSONB,
  p_base_price NUMERIC,
  p_category_prices JSONB,
  p_seat_number TEXT
)
RETURNS TABLE(seat_category TEXT, unit_price NUMERIC, is_disabled BOOLEAN)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_cat TEXT;
  v_cat_price NUMERIC;
  v_layout_cat JSONB;
  v_disabled BOOLEAN := false;
BEGIN
  v_disabled := EXISTS (
    SELECT 1
    FROM jsonb_array_elements_text(COALESCE(p_layout->'disabledSeats', '[]'::jsonb)) AS ds(val)
    WHERE upper(trim(val)) = upper(trim(p_seat_number))
  );

  v_cat := COALESCE(
    NULLIF(trim(p_layout->'seatCategories'->>p_seat_number), ''),
    NULLIF(trim(p_layout->'seatCategories'->>upper(p_seat_number)), ''),
    'standard'
  );

  -- Priority 1: Event bus category_prices override
  IF p_category_prices IS NOT NULL AND (p_category_prices ? v_cat) THEN
    BEGIN
      v_cat_price := (p_category_prices->>v_cat)::numeric;
    EXCEPTION WHEN OTHERS THEN
      v_cat_price := NULL;
    END;
  END IF;

  -- Priority 2: Layout category priceOverride / priceDelta
  IF v_cat_price IS NULL AND p_layout ? 'categories' AND (p_layout->'categories' ? v_cat) THEN
    v_layout_cat := p_layout->'categories'->v_cat;
    IF v_layout_cat ? 'priceOverride' AND NULLIF(v_layout_cat->>'priceOverride', '') IS NOT NULL THEN
      BEGIN
        v_cat_price := (v_layout_cat->>'priceOverride')::numeric;
      EXCEPTION WHEN OTHERS THEN
        v_cat_price := NULL;
      END;
    ELSIF v_layout_cat ? 'priceDelta' AND NULLIF(v_layout_cat->>'priceDelta', '') IS NOT NULL THEN
      BEGIN
        v_cat_price := GREATEST(0, COALESCE(p_base_price, 0) + (v_layout_cat->>'priceDelta')::numeric);
      EXCEPTION WHEN OTHERS THEN
        v_cat_price := NULL;
      END;
    END IF;
  END IF;

  IF v_cat_price IS NULL THEN
    v_cat_price := GREATEST(0, COALESCE(p_base_price, 0));
  END IF;

  seat_category := v_cat;
  unit_price := GREATEST(0, v_cat_price);
  is_disabled := v_disabled;
  RETURN NEXT;
END;
$$;

-- ============================================================================
-- RPC 1: Get Event Booking Context (Event Info + Assigned Buses + Seat Statuses)
-- Strictly excludes confidential bus_supplier_records!
-- ============================================================================
CREATE OR REPLACE FUNCTION public.get_event_booking_context(
  p_event_id UUID,
  p_hold_token TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_event JSONB;
  v_buses JSONB;
  v_seats JSONB;
  v_token_hash TEXT := CASE WHEN p_hold_token IS NOT NULL AND char_length(trim(p_hold_token)) >= 8 THEN md5(trim(p_hold_token)) ELSE NULL END;
BEGIN
  -- Clean expired holds across this event's buses
  PERFORM public.purge_expired_seat_holds(eb.id)
  FROM public.event_buses eb
  WHERE eb.event_id = p_event_id;

  SELECT jsonb_build_object(
    'id', e.id,
    'title', e.title,
    'slug', e.slug,
    'description', e.description,
    'event_date', e.event_date,
    'location', e.location,
    'image_url', e.image_url,
    'status', COALESCE(e.status, 'Upcoming'),
    'total_capacity', e.total_capacity,
    'ticket_price', COALESCE(e.ticket_price, 0),
    'hold_duration_minutes', COALESCE(e.hold_duration_minutes, 10),
    'currency', COALESCE(e.currency, 'KES'),
    'is_active', e.is_active
  ) INTO v_event
  FROM public.events e
  WHERE e.id = p_event_id;

  IF v_event IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Event not found.');
  END IF;

  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'event_bus_id', eb.id,
      'bus_id', b.id,
      'display_name', eb.display_name,
      'bus_name', b.name,
      'bus_type', b.bus_type,
      'registration_plate', b.registration_plate,
      'total_seats', b.total_seats,
      'amenities', COALESCE(b.amenities, ARRAY[]::TEXT[]),
      'departure_point', eb.departure_point,
      'departure_time', eb.departure_time,
      'ticket_price', COALESCE(eb.ticket_price, 0),
      'category_prices', COALESCE(eb.category_prices, '{}'::jsonb),
      'hold_minutes', COALESCE(eb.hold_minutes, 10),
      'layout_config', COALESCE(eb.layout_override, b.layout_config)
    )
    ORDER BY eb.display_order ASC, eb.created_at ASC
  ), '[]'::jsonb) INTO v_buses
  FROM public.event_buses eb
  JOIN public.buses b ON b.id = eb.bus_id
  WHERE eb.event_id = p_event_id
    AND eb.is_active = true
    AND b.is_active = true;

  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'event_bus_id', sp.event_bus_id,
      'seat_number', sp.seat_number,
      'state', CASE
        WHEN sp.state = 'HELD' AND v_token_hash IS NOT NULL AND sp.hold_token_hash = v_token_hash THEN 'SELECTED'
        ELSE sp.state
      END,
      'seat_category', sp.seat_category,
      'expires_at', sp.expires_at,
      'is_mine', (sp.state = 'HELD' AND v_token_hash IS NOT NULL AND sp.hold_token_hash = v_token_hash)
    )
  ), '[]'::jsonb) INTO v_seats
  FROM public.event_seat_status_public sp
  WHERE sp.event_id = p_event_id
    AND (sp.state <> 'HELD' OR sp.expires_at IS NULL OR sp.expires_at > NOW());

  RETURN jsonb_build_object(
    'ok', true,
    'event', v_event,
    'buses', v_buses,
    'seat_states', v_seats,
    'server_time', NOW()
  );
END;
$$;

-- ============================================================================
-- RPC 2: Atomic Concurrency-Safe Seat Hold (Single or Multiple Seats)
-- Uses deterministic sorted advisory locks + partial unique index + TTL purge
-- ============================================================================
CREATE OR REPLACE FUNCTION public.hold_event_seats(
  p_event_id UUID,
  p_event_bus_id UUID,
  p_seat_numbers TEXT[],
  p_hold_token TEXT,
  p_replace BOOLEAN DEFAULT false
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_token TEXT := trim(COALESCE(p_hold_token, ''));
  v_user_id UUID := auth.uid();
  v_event_bus RECORD;
  v_layout JSONB;
  v_seats TEXT[];
  v_seat TEXT;
  v_existing RECORD;
  v_conflicts TEXT[] := ARRAY[]::TEXT[];
  v_disabled_conflicts TEXT[] := ARRAY[]::TEXT[];
  v_expires_at TIMESTAMPTZ;
  v_resolved RECORD;
  v_total_amount NUMERIC := 0;
  v_held_details JSONB := '[]'::jsonb;
BEGIN
  IF char_length(v_token) < 8 OR char_length(v_token) > 128 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Invalid reservation session token.');
  END IF;

  SELECT ARRAY(
    SELECT DISTINCT upper(trim(s))
    FROM unnest(COALESCE(p_seat_numbers, ARRAY[]::TEXT[])) AS s
    WHERE char_length(trim(COALESCE(s, ''))) > 0
    ORDER BY 1
  ) INTO v_seats;

  IF array_length(v_seats, 1) IS NULL OR array_length(v_seats, 1) = 0 THEN
    IF p_replace THEN
      DELETE FROM public.event_seat_reservations
      WHERE event_bus_id = p_event_bus_id
        AND state = 'HELD'
        AND hold_token = v_token;
      RETURN jsonb_build_object(
        'ok', true,
        'held_seats', '[]'::jsonb,
        'total_amount', 0,
        'expires_at', NULL
      );
    END IF;
    RETURN jsonb_build_object('ok', false, 'error', 'Select at least one seat to hold.');
  END IF;

  IF array_length(v_seats, 1) > 2 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Maximum 2 seats can be selected per person.');
  END IF;

  IF NOT p_replace THEN
    IF (
      SELECT COUNT(*) FROM (
        SELECT seat_number FROM public.event_seat_reservations
        WHERE event_bus_id = p_event_bus_id
          AND state = 'HELD'
          AND hold_token = v_token
          AND (expires_at IS NULL OR expires_at > NOW())
        UNION
        SELECT unnest(v_seats)
      ) AS combined_seats
    ) > 2 THEN
      RETURN jsonb_build_object('ok', false, 'error', 'Maximum 2 seats can be selected per person.');
    END IF;
  END IF;

  SELECT
    eb.id AS event_bus_id,
    eb.event_id,
    eb.bus_id,
    eb.ticket_price,
    eb.category_prices,
    eb.hold_minutes,
    eb.is_active AS eb_active,
    COALESCE(eb.layout_override, b.layout_config) AS layout_config,
    e.event_date,
    e.is_active AS evt_active,
    e.status AS evt_status,
    COALESCE(e.currency, 'KES') AS currency
  INTO v_event_bus
  FROM public.event_buses eb
  JOIN public.buses b ON b.id = eb.bus_id
  JOIN public.events e ON e.id = eb.event_id
  WHERE eb.id = p_event_bus_id
    AND eb.event_id = p_event_id;

  IF v_event_bus IS NULL OR NOT v_event_bus.eb_active OR NOT v_event_bus.evt_active THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Selected bus is not available for booking.');
  END IF;

  IF lower(COALESCE(v_event_bus.evt_status, '')) = 'sold out'
     OR (v_event_bus.event_date IS NOT NULL AND v_event_bus.event_date <= NOW()) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'This event is closed or sold out.');
  END IF;

  v_layout := COALESCE(v_event_bus.layout_config, '{}'::jsonb);

  -- Acquire deterministic advisory locks in sorted seat order to prevent deadlocks
  FOREACH v_seat IN ARRAY v_seats LOOP
    PERFORM pg_advisory_xact_lock(hashtext(p_event_bus_id::text || ':' || v_seat));
  END LOOP;

  -- Clean expired holds BEFORE evaluating conflicts
  PERFORM public.purge_expired_seat_holds(p_event_bus_id);

  -- Release caller's deselected seats if replacing selection
  IF p_replace THEN
    WITH released AS (
      DELETE FROM public.event_seat_reservations
      WHERE event_bus_id = p_event_bus_id
        AND state = 'HELD'
        AND hold_token = v_token
        AND NOT (seat_number = ANY(v_seats))
      RETURNING event_id, event_bus_id, seat_number
    )
    INSERT INTO public.seat_audit_logs (
      event_id, event_bus_id, seat_number, action, previous_state, new_state, actor_user_id, actor_role, reason
    )
    SELECT event_id, event_bus_id, seat_number, 'release', 'HELD', 'AVAILABLE', v_user_id, 'customer', 'Customer deselected seat'
    FROM released;
  END IF;

  -- Check every requested seat for availability & disabled status
  FOREACH v_seat IN ARRAY v_seats LOOP
    SELECT * INTO v_resolved
    FROM public.resolve_seat_price_and_category(v_layout, v_event_bus.ticket_price, v_event_bus.category_prices, v_seat);

    IF v_resolved.is_disabled THEN
      v_disabled_conflicts := array_append(v_disabled_conflicts, v_seat);
    ELSE
      SELECT id, state, hold_token, expires_at INTO v_existing
      FROM public.event_seat_reservations
      WHERE event_bus_id = p_event_bus_id
        AND seat_number = v_seat
        AND state IN ('HELD', 'BOOKED', 'UNAVAILABLE')
      FOR UPDATE;

      IF v_existing IS NOT NULL THEN
        IF v_existing.state IN ('BOOKED', 'UNAVAILABLE') THEN
          v_conflicts := array_append(v_conflicts, v_seat);
        ELSIF v_existing.state = 'HELD' AND v_existing.hold_token IS DISTINCT FROM v_token THEN
          v_conflicts := array_append(v_conflicts, v_seat);
        END IF;
      END IF;
    END IF;
  END LOOP;

  IF array_length(v_disabled_conflicts, 1) > 0 THEN
    RETURN jsonb_build_object(
      'ok', false,
      'conflict', true,
      'conflicted_seats', to_jsonb(v_disabled_conflicts),
      'error', format('Seat(s) %s are disabled on this bus layout.', array_to_string(v_disabled_conflicts, ', '))
    );
  END IF;

  IF array_length(v_conflicts, 1) > 0 THEN
    RETURN jsonb_build_object(
      'ok', false,
      'conflict', true,
      'conflicted_seats', to_jsonb(v_conflicts),
      'error', format('Seat(s) %s are already held or booked by another traveler.', array_to_string(v_conflicts, ', '))
    );
  END IF;

  v_expires_at := NOW() + make_interval(mins => GREATEST(1, COALESCE(v_event_bus.hold_minutes, 10)));

  -- Atomically insert or extend holds for caller
  FOREACH v_seat IN ARRAY v_seats LOOP
    SELECT * INTO v_resolved
    FROM public.resolve_seat_price_and_category(v_layout, v_event_bus.ticket_price, v_event_bus.category_prices, v_seat);

    SELECT id, state, hold_token INTO v_existing
    FROM public.event_seat_reservations
    WHERE event_bus_id = p_event_bus_id
      AND seat_number = v_seat
      AND state IN ('HELD', 'BOOKED', 'UNAVAILABLE')
    FOR UPDATE;

    IF v_existing IS NOT NULL AND v_existing.state = 'HELD' AND v_existing.hold_token = v_token THEN
      UPDATE public.event_seat_reservations
      SET expires_at = v_expires_at,
          user_id = COALESCE(v_user_id, user_id),
          seat_category = v_resolved.seat_category,
          unit_price = v_resolved.unit_price,
          updated_at = NOW()
      WHERE id = v_existing.id;
    ELSE
      INSERT INTO public.event_seat_reservations (
        event_id, event_bus_id, bus_id, seat_number, seat_category, state,
        hold_token, user_id, unit_price, expires_at
      )
      VALUES (
        p_event_id, p_event_bus_id, v_event_bus.bus_id, v_seat, v_resolved.seat_category, 'HELD',
        v_token, v_user_id, v_resolved.unit_price, v_expires_at
      );

      INSERT INTO public.seat_audit_logs (
        event_id, event_bus_id, seat_number, action, previous_state, new_state, actor_user_id, actor_role, reason, metadata
      )
      VALUES (
        p_event_id, p_event_bus_id, v_seat, 'hold', 'AVAILABLE', 'HELD', v_user_id, 'customer',
        'Temporary seat hold created', jsonb_build_object('expires_at', v_expires_at)
      );
    END IF;

    v_total_amount := v_total_amount + COALESCE(v_resolved.unit_price, 0);
    v_held_details := v_held_details || jsonb_build_object(
      'seat_number', v_seat,
      'seat_category', v_resolved.seat_category,
      'unit_price', v_resolved.unit_price
    );
  END LOOP;

  RETURN jsonb_build_object(
    'ok', true,
    'held_seats', to_jsonb(v_seats),
    'seats_detail', v_held_details,
    'total_amount', v_total_amount,
    'currency', v_event_bus.currency,
    'hold_minutes', COALESCE(v_event_bus.hold_minutes, 10),
    'expires_at', v_expires_at,
    'server_time', NOW()
  );
EXCEPTION
  WHEN unique_violation THEN
    RETURN jsonb_build_object(
      'ok', false,
      'conflict', true,
      'error', 'One or more selected seats were just reserved by another traveler. Please pick another seat.'
    );
END;
$$;

-- ============================================================================
-- RPC 3: Release Temporary Holds Owned by Caller
-- ============================================================================
CREATE OR REPLACE FUNCTION public.release_event_seats(
  p_event_bus_id UUID,
  p_hold_token TEXT,
  p_seat_numbers TEXT[] DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_token TEXT := trim(COALESCE(p_hold_token, ''));
  v_released INTEGER := 0;
BEGIN
  IF char_length(v_token) < 8 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Invalid hold token.');
  END IF;

  WITH deleted_holds AS (
    DELETE FROM public.event_seat_reservations
    WHERE event_bus_id = p_event_bus_id
      AND state = 'HELD'
      AND hold_token = v_token
      AND (
        p_seat_numbers IS NULL
        OR seat_number = ANY(
          ARRAY(SELECT upper(trim(x)) FROM unnest(p_seat_numbers) AS x)
        )
      )
    RETURNING event_id, event_bus_id, seat_number
  ),
  logged AS (
    INSERT INTO public.seat_audit_logs (
      event_id, event_bus_id, seat_number, action, previous_state, new_state, actor_user_id, actor_role, reason
    )
    SELECT event_id, event_bus_id, seat_number, 'release', 'HELD', 'AVAILABLE', auth.uid(), 'customer', 'Released by customer/session'
    FROM deleted_holds
  )
  SELECT COUNT(*) INTO v_released FROM deleted_holds;

  RETURN jsonb_build_object('ok', true, 'released_count', COALESCE(v_released, 0));
END;
$$;

-- ============================================================================
-- RPC 4: Prepare Pending Event Booking + Payment Transaction (Server-Calculated Total)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.prepare_event_booking_checkout(
  p_event_id UUID,
  p_event_bus_id UUID,
  p_seat_numbers TEXT[],
  p_hold_token TEXT,
  p_customer JSONB,
  p_provider TEXT,
  p_payment_reference TEXT,
  p_idempotency_key TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_token TEXT := trim(COALESCE(p_hold_token, ''));
  v_user_id UUID := auth.uid();
  v_seats TEXT[];
  v_seat TEXT;
  v_existing_tx RECORD;
  v_existing_booking RECORD;
  v_hold_row RECORD;
  v_missing TEXT[] := ARRAY[]::TEXT[];
  v_total_amount NUMERIC := 0;
  v_min_expires TIMESTAMPTZ;
  v_event_bus RECORD;
  v_booking_id UUID;
  v_booking_ref TEXT;
  v_full_name TEXT := trim(COALESCE(p_customer->>'full_name', ''));
  v_first_name TEXT;
  v_last_name TEXT;
  v_email TEXT := trim(COALESCE(p_customer->>'email', ''));
  v_phone TEXT := trim(COALESCE(p_customer->>'phone', ''));
  v_notes TEXT := COALESCE(p_customer->>'notes', '');
BEGIN
  IF char_length(v_token) < 8 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Invalid reservation token.');
  END IF;

  IF char_length(v_full_name) < 2 OR char_length(v_email) < 4 OR char_length(v_phone) < 6 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Valid customer full name, email, and phone are required.');
  END IF;

  -- Check idempotency key first
  SELECT * INTO v_existing_tx
  FROM public.payment_transactions
  WHERE idempotency_key = p_idempotency_key
  LIMIT 1;

  IF v_existing_tx IS NOT NULL THEN
    SELECT * INTO v_existing_booking FROM public.bookings WHERE id = v_existing_tx.booking_id;
    RETURN jsonb_build_object(
      'ok', true,
      'idempotent', true,
      'booking_id', v_existing_tx.booking_id,
      'booking_reference', v_existing_booking.booking_reference,
      'payment_reference', v_existing_tx.reference,
      'expected_amount', v_existing_tx.expected_amount,
      'currency', v_existing_tx.currency,
      'status', v_existing_tx.status
    );
  END IF;

  SELECT ARRAY(
    SELECT DISTINCT upper(trim(s))
    FROM unnest(COALESCE(p_seat_numbers, ARRAY[]::TEXT[])) AS s
    WHERE char_length(trim(COALESCE(s, ''))) > 0
    ORDER BY 1
  ) INTO v_seats;

  IF array_length(v_seats, 1) IS NULL OR array_length(v_seats, 1) = 0 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'No seats selected for checkout.');
  END IF;

  IF array_length(v_seats, 1) > 2 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Maximum 2 seats can be booked per person.');
  END IF;

  SELECT
    eb.id, eb.bus_id, eb.display_name, e.title AS event_title, e.event_date, e.location,
    COALESCE(e.currency, 'KES') AS currency
  INTO v_event_bus
  FROM public.event_buses eb
  JOIN public.events e ON e.id = eb.event_id
  WHERE eb.id = p_event_bus_id AND eb.event_id = p_event_id;

  IF v_event_bus IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Selected event bus not found.');
  END IF;

  -- Lock held seats in deterministic order and clean expired holds first
  FOREACH v_seat IN ARRAY v_seats LOOP
    PERFORM pg_advisory_xact_lock(hashtext(p_event_bus_id::text || ':' || v_seat));
  END LOOP;

  PERFORM public.purge_expired_seat_holds(p_event_bus_id);

  FOREACH v_seat IN ARRAY v_seats LOOP
    SELECT * INTO v_hold_row
    FROM public.event_seat_reservations
    WHERE event_bus_id = p_event_bus_id
      AND seat_number = v_seat
      AND state = 'HELD'
      AND hold_token = v_token
      AND expires_at > NOW()
    FOR UPDATE;

    IF v_hold_row IS NULL THEN
      v_missing := array_append(v_missing, v_seat);
    ELSE
      v_total_amount := v_total_amount + COALESCE(v_hold_row.unit_price, 0);
      IF v_min_expires IS NULL OR v_hold_row.expires_at < v_min_expires THEN
        v_min_expires := v_hold_row.expires_at;
      END IF;
    END IF;
  END LOOP;

  IF array_length(v_missing, 1) > 0 THEN
    RETURN jsonb_build_object(
      'ok', false,
      'expired', true,
      'missing_seats', to_jsonb(v_missing),
      'error', format('Your hold for seat(s) %s expired or is no longer active. Please re-select seats.', array_to_string(v_missing, ', '))
    );
  END IF;

  v_first_name := split_part(v_full_name, ' ', 1);
  v_last_name := NULLIF(trim(substring(v_full_name FROM length(v_first_name) + 1)), '');
  v_booking_ref := 'CA-' || upper(substring(replace(gen_random_uuid()::text, '-', ''), 1, 8));

  -- Guarantee bookings.user_id satisfies bookings_user_id_fkey (profiles(id)) without violating FK
  IF v_user_id IS NOT NULL THEN
    IF EXISTS (SELECT 1 FROM auth.users WHERE id = v_user_id) THEN
      INSERT INTO public.profiles (id, first_name, last_name, role)
      VALUES (v_user_id, v_first_name, COALESCE(v_last_name, ''), 'Viewer')
      ON CONFLICT (id) DO NOTHING;
    ELSE
      v_user_id := NULL;
    END IF;
  END IF;

  INSERT INTO public.bookings (
    user_id,
    event_id,
    event_bus_id,
    bus_id,
    first_name,
    last_name,
    email,
    phone,
    date,
    guests,
    ticket_count,
    seat_numbers,
    total_amount,
    status,
    payment_status,
    payment_reference,
    payment_provider,
    hold_token,
    booking_reference,
    currency,
    notes
  )
  VALUES (
    v_user_id,
    p_event_id,
    p_event_bus_id,
    v_event_bus.bus_id,
    v_first_name,
    COALESCE(v_last_name, '-'),
    v_email,
    v_phone,
    COALESCE((v_event_bus.event_date)::date, CURRENT_DATE),
    array_length(v_seats, 1),
    array_length(v_seats, 1),
    v_seats,
    v_total_amount,
    'pending',
    'pending',
    p_payment_reference,
    p_provider,
    v_token,
    v_booking_ref,
    v_event_bus.currency,
    trim(concat(
      'Event: ', v_event_bus.event_title,
      ' | Bus: ', v_event_bus.display_name,
      ' | Seats: ', array_to_string(v_seats, ', '),
      CASE WHEN char_length(trim(v_notes)) > 0 THEN E'\n' || v_notes ELSE '' END
    ))
  )
  RETURNING id INTO v_booking_id;

  -- Link booking_id and customer snapshot onto held seat rows
  UPDATE public.event_seat_reservations
  SET booking_id = v_booking_id,
      passenger_name = v_full_name,
      passenger_email = v_email,
      passenger_phone = v_phone,
      updated_at = NOW()
  WHERE event_bus_id = p_event_bus_id
    AND hold_token = v_token
    AND state = 'HELD'
    AND seat_number = ANY(v_seats);

  INSERT INTO public.payment_transactions (
    booking_id, event_id, event_bus_id, provider, reference, idempotency_key,
    expected_amount, currency, status
  )
  VALUES (
    v_booking_id, p_event_id, p_event_bus_id, p_provider, p_payment_reference, p_idempotency_key,
    v_total_amount, v_event_bus.currency, 'pending'
  );

  RETURN jsonb_build_object(
    'ok', true,
    'booking_id', v_booking_id,
    'booking_reference', v_booking_ref,
    'payment_reference', p_payment_reference,
    'expected_amount', v_total_amount,
    'currency', v_event_bus.currency,
    'expires_at', v_min_expires,
    'seat_numbers', to_jsonb(v_seats)
  );
END;
$$;

-- ============================================================================
-- RPC 5: Idempotent Payment Verification & Atomic Ticket Finalization
-- Never double-books, rejects stale/hijacked holds, generates unique QR tickets
-- ============================================================================
CREATE OR REPLACE FUNCTION public.confirm_event_booking_payment(
  p_payment_reference TEXT,
  p_idempotency_key TEXT,
  p_paid_amount NUMERIC,
  p_provider TEXT,
  p_gateway_payload JSONB DEFAULT '{}'::jsonb,
  p_allow_grace BOOLEAN DEFAULT false
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_tx RECORD;
  v_booking RECORD;
  v_event RECORD;
  v_event_bus RECORD;
  v_bus RECORD;
  v_seat TEXT;
  v_res RECORD;
  v_ticket_code TEXT;
  v_qr_payload TEXT;
  v_tickets JSONB := '[]'::jsonb;
  v_conflicts TEXT[] := ARRAY[]::TEXT[];
  v_resolved RECORD;
  v_layout JSONB;
  v_res_id UUID;
BEGIN
  SELECT * INTO v_tx
  FROM public.payment_transactions
  WHERE reference = p_payment_reference
  FOR UPDATE;

  IF v_tx IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Payment transaction not found.');
  END IF;

  SELECT * INTO v_booking FROM public.bookings WHERE id = v_tx.booking_id FOR UPDATE;
  SELECT * INTO v_event FROM public.events WHERE id = v_booking.event_id;
  SELECT * INTO v_event_bus FROM public.event_buses WHERE id = v_booking.event_bus_id;
  SELECT * INTO v_bus FROM public.buses WHERE id = v_booking.bus_id;

  -- IDEMPOTENCY: Already processed webhook / duplicate verify click
  IF v_tx.status = 'paid' THEN
    SELECT COALESCE(jsonb_agg(
      jsonb_build_object(
        'id', t.id,
        'ticket_code', t.ticket_code,
        'qr_payload', t.qr_payload,
        'seat_number', t.seat_number,
        'seat_category', t.seat_category,
        'unit_price', t.unit_price,
        'passenger_name', t.passenger_name,
        'passenger_email', t.passenger_email,
        'status', t.status
      ) ORDER BY t.seat_number
    ), '[]'::jsonb) INTO v_tickets
    FROM public.event_tickets t
    WHERE t.booking_id = v_booking.id;

    RETURN jsonb_build_object(
      'ok', true,
      'idempotent', true,
      'booking_id', v_booking.id,
      'booking_reference', v_booking.booking_reference,
      'payment_reference', v_tx.reference,
      'total_amount', v_booking.total_amount,
      'currency', v_booking.currency,
      'event', jsonb_build_object('id', v_event.id, 'title', v_event.title, 'event_date', v_event.event_date, 'location', v_event.location),
      'bus', jsonb_build_object('id', v_bus.id, 'display_name', v_event_bus.display_name, 'bus_type', v_bus.bus_type, 'departure_point', v_event_bus.departure_point),
      'tickets', v_tickets
    );
  END IF;

  -- Server-side amount verification
  IF COALESCE(p_paid_amount, 0) < COALESCE(v_tx.expected_amount, 0) THEN
    UPDATE public.payment_transactions
    SET status = 'failed',
        paid_amount = p_paid_amount,
        gateway_payload = COALESCE(p_gateway_payload, '{}'::jsonb),
        updated_at = NOW()
    WHERE id = v_tx.id;

    RETURN jsonb_build_object(
      'ok', false,
      'amount_mismatch', true,
      'error', format('Verified payment amount (%s) is less than required (%s).', p_paid_amount, v_tx.expected_amount)
    );
  END IF;

  -- Lock all seats in sorted order
  FOR v_seat IN SELECT unnest(v_booking.seat_numbers) ORDER BY 1 LOOP
    PERFORM pg_advisory_xact_lock(hashtext(v_booking.event_bus_id::text || ':' || v_seat));
  END LOOP;

  -- Clean expired holds owned by others before validating
  PERFORM public.purge_expired_seat_holds(v_booking.event_bus_id);

  v_layout := COALESCE(v_event_bus.layout_override, v_bus.layout_config, '{}'::jsonb);

  -- Validate every seat can be atomically claimed by this booking
  FOR v_seat IN SELECT unnest(v_booking.seat_numbers) ORDER BY 1 LOOP
    SELECT * INTO v_res
    FROM public.event_seat_reservations
    WHERE event_bus_id = v_booking.event_bus_id
      AND seat_number = v_seat
      AND state IN ('HELD', 'BOOKED', 'UNAVAILABLE')
    FOR UPDATE;

    IF v_res IS NULL THEN
      -- Hold expired before confirmation
      IF NOT p_allow_grace THEN
        v_conflicts := array_append(v_conflicts, v_seat);
      END IF;
    ELSIF v_res.state IN ('BOOKED', 'UNAVAILABLE') THEN
      v_conflicts := array_append(v_conflicts, v_seat);
    ELSIF v_res.state = 'HELD' AND v_res.hold_token IS DISTINCT FROM v_booking.hold_token THEN
      v_conflicts := array_append(v_conflicts, v_seat);
    ELSIF v_res.state = 'HELD' AND v_res.expires_at <= NOW() AND NOT p_allow_grace THEN
      v_conflicts := array_append(v_conflicts, v_seat);
    END IF;
  END LOOP;

  IF array_length(v_conflicts, 1) > 0 THEN
    UPDATE public.payment_transactions
    SET status = 'expired',
        paid_amount = p_paid_amount,
        gateway_payload = jsonb_build_object(
          'error', 'seat_hold_expired_or_reclaimed',
          'conflicts', to_jsonb(v_conflicts),
          'raw', COALESCE(p_gateway_payload, '{}'::jsonb)
        ),
        updated_at = NOW()
    WHERE id = v_tx.id;

    UPDATE public.bookings
    SET payment_status = 'expired', status = 'cancelled', updated_at = NOW()
    WHERE id = v_booking.id;

    RETURN jsonb_build_object(
      'ok', false,
      'conflict', true,
      'conflicted_seats', to_jsonb(v_conflicts),
      'error', format('Hold expired or seat(s) %s were claimed before confirmation.', array_to_string(v_conflicts, ', '))
    );
  END IF;

  -- Promote every seat to BOOKED & mint unique QR ticket
  FOR v_seat IN SELECT unnest(v_booking.seat_numbers) ORDER BY 1 LOOP
    SELECT * INTO v_resolved
    FROM public.resolve_seat_price_and_category(v_layout, v_event_bus.ticket_price, v_event_bus.category_prices, v_seat);

    SELECT * INTO v_res
    FROM public.event_seat_reservations
    WHERE event_bus_id = v_booking.event_bus_id
      AND seat_number = v_seat
      AND state = 'HELD'
    FOR UPDATE;

    IF v_res IS NOT NULL THEN
      UPDATE public.event_seat_reservations
      SET state = 'BOOKED',
          booking_id = v_booking.id,
          expires_at = NULL,
          hold_token = NULL,
          passenger_name = trim(v_booking.first_name || ' ' || NULLIF(v_booking.last_name, '-')),
          passenger_email = v_booking.email,
          passenger_phone = v_booking.phone,
          updated_at = NOW()
      WHERE id = v_res.id
      RETURNING id INTO v_res_id;
    ELSE
      -- Grace path where delayed webhook confirmed while seat was still open
      INSERT INTO public.event_seat_reservations (
        event_id, event_bus_id, bus_id, seat_number, seat_category, state,
        user_id, booking_id, unit_price, passenger_name, passenger_email, passenger_phone
      )
      VALUES (
        v_booking.event_id, v_booking.event_bus_id, v_booking.bus_id, v_seat,
        v_resolved.seat_category, 'BOOKED', v_booking.user_id, v_booking.id,
        v_resolved.unit_price,
        trim(v_booking.first_name || ' ' || NULLIF(v_booking.last_name, '-')),
        v_booking.email, v_booking.phone
      )
      RETURNING id INTO v_res_id;
    END IF;

    v_ticket_code := 'CA-TKT-' || upper(substring(replace(gen_random_uuid()::text, '-', ''), 1, 8));
    v_qr_payload := jsonb_build_object(
      'v', 1,
      'ticket_code', v_ticket_code,
      'booking_ref', v_booking.booking_reference,
      'event_id', v_booking.event_id,
      'event_bus_id', v_booking.event_bus_id,
      'seat', v_seat,
      'sig', md5(v_ticket_code || ':' || v_booking.id::text || ':' || v_seat)
    )::text;

    INSERT INTO public.event_tickets (
      booking_id, reservation_id, event_id, event_bus_id, bus_id,
      seat_number, seat_category, ticket_code, qr_payload,
      passenger_name, passenger_email, passenger_phone, unit_price, status
    )
    VALUES (
      v_booking.id, v_res_id, v_booking.event_id, v_booking.event_bus_id, v_booking.bus_id,
      v_seat, v_resolved.seat_category, v_ticket_code, v_qr_payload,
      trim(v_booking.first_name || ' ' || NULLIF(v_booking.last_name, '-')),
      v_booking.email, v_booking.phone, v_resolved.unit_price, 'valid'
    );

    INSERT INTO public.seat_audit_logs (
      event_id, event_bus_id, seat_number, action, previous_state, new_state,
      actor_user_id, actor_role, reason, metadata
    )
    VALUES (
      v_booking.event_id, v_booking.event_bus_id, v_seat, 'book', 'HELD', 'BOOKED',
      v_booking.user_id, 'customer', 'Payment verified & seat confirmed',
      jsonb_build_object('booking_id', v_booking.id, 'ticket_code', v_ticket_code, 'provider', p_provider)
    );
  END LOOP;

  UPDATE public.payment_transactions
  SET status = 'paid',
      paid_amount = p_paid_amount,
      provider = COALESCE(p_provider, provider),
      gateway_payload = COALESCE(p_gateway_payload, '{}'::jsonb),
      verified_at = NOW(),
      updated_at = NOW()
  WHERE id = v_tx.id;

  UPDATE public.bookings
  SET status = 'paid',
      payment_status = 'paid',
      payment_provider = COALESCE(p_provider, payment_provider),
      paid_at = NOW(),
      updated_at = NOW()
  WHERE id = v_booking.id;

  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'id', t.id,
      'ticket_code', t.ticket_code,
      'qr_payload', t.qr_payload,
      'seat_number', t.seat_number,
      'seat_category', t.seat_category,
      'unit_price', t.unit_price,
      'passenger_name', t.passenger_name,
      'passenger_email', t.passenger_email,
      'status', t.status
    ) ORDER BY t.seat_number
  ), '[]'::jsonb) INTO v_tickets
  FROM public.event_tickets t
  WHERE t.booking_id = v_booking.id;

  RETURN jsonb_build_object(
    'ok', true,
    'idempotent', false,
    'booking_id', v_booking.id,
    'booking_reference', v_booking.booking_reference,
    'payment_reference', v_tx.reference,
    'total_amount', v_booking.total_amount,
    'currency', v_booking.currency,
    'customer_email', v_booking.email,
    'customer_name', trim(v_booking.first_name || ' ' || NULLIF(v_booking.last_name, '-')),
    'event', jsonb_build_object('id', v_event.id, 'title', v_event.title, 'event_date', v_event.event_date, 'location', v_event.location),
    'bus', jsonb_build_object('id', v_bus.id, 'display_name', v_event_bus.display_name, 'bus_type', v_bus.bus_type, 'departure_point', v_event_bus.departure_point),
    'tickets', v_tickets
  );
EXCEPTION
  WHEN unique_violation THEN
    RETURN jsonb_build_object(
      'ok', false,
      'conflict', true,
      'error', 'Concurrent seat claim detected. Seat could not be double-booked.'
    );
END;
$$;

-- ============================================================================
-- RPC 6: Handle Failed / Abandoned Payment & Immediately Release Held Seats
-- ============================================================================
CREATE OR REPLACE FUNCTION public.fail_event_booking_payment(
  p_payment_reference TEXT,
  p_reason TEXT DEFAULT 'Payment failed or cancelled',
  p_gateway_payload JSONB DEFAULT '{}'::jsonb
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_tx RECORD;
  v_booking RECORD;
  v_released INTEGER := 0;
BEGIN
  SELECT * INTO v_tx FROM public.payment_transactions WHERE reference = p_payment_reference FOR UPDATE;
  IF v_tx IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Transaction not found.');
  END IF;

  IF v_tx.status = 'paid' THEN
    RETURN jsonb_build_object('ok', false, 'already_paid', true, 'error', 'Payment already succeeded and cannot be failed.');
  END IF;

  SELECT * INTO v_booking FROM public.bookings WHERE id = v_tx.booking_id FOR UPDATE;

  UPDATE public.payment_transactions
  SET status = 'failed',
      gateway_payload = COALESCE(p_gateway_payload, '{}'::jsonb),
      updated_at = NOW()
  WHERE id = v_tx.id;

  UPDATE public.bookings
  SET payment_status = 'failed',
      status = 'cancelled',
      updated_at = NOW()
  WHERE id = v_booking.id;

  WITH deleted_holds AS (
    DELETE FROM public.event_seat_reservations
    WHERE event_bus_id = v_booking.event_bus_id
      AND state = 'HELD'
      AND (booking_id = v_booking.id OR hold_token = v_booking.hold_token)
    RETURNING event_id, event_bus_id, seat_number
  ),
  logged AS (
    INSERT INTO public.seat_audit_logs (
      event_id, event_bus_id, seat_number, action, previous_state, new_state, actor_role, reason, metadata
    )
    SELECT event_id, event_bus_id, seat_number, 'payment_failed', 'HELD', 'AVAILABLE', 'system',
           COALESCE(p_reason, 'Payment failed'), jsonb_build_object('payment_reference', p_payment_reference)
    FROM deleted_holds
  )
  SELECT COUNT(*) INTO v_released FROM deleted_holds;

  RETURN jsonb_build_object('ok', true, 'released_count', COALESCE(v_released, 0));
END;
$$;

-- ============================================================================
-- RPC 7: Admin Seat Action (Manual Reserve / Block / Release + Audit Trail)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.admin_manage_event_seat(
  p_event_id UUID,
  p_event_bus_id UUID,
  p_seat_number TEXT,
  p_action TEXT,
  p_reason TEXT DEFAULT NULL,
  p_passenger JSONB DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_seat TEXT := upper(trim(COALESCE(p_seat_number, '')));
  v_action TEXT := lower(trim(COALESCE(p_action, '')));
  v_is_admin BOOLEAN;
  v_existing RECORD;
  v_prev_state TEXT := 'AVAILABLE';
  v_new_state TEXT := 'AVAILABLE';
  v_event_bus RECORD;
  v_resolved RECORD;
BEGIN
  v_is_admin := public.has_role(ARRAY['Super Admin', 'Admin', 'Bookings Manager']::public.user_role[]);
  IF NOT v_is_admin THEN
    RAISE EXCEPTION 'Only administrators may manually modify bus seats.' USING ERRCODE = '42501';
  END IF;

  IF char_length(v_seat) = 0 OR v_action NOT IN ('block', 'reserve', 'release') THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Invalid seat number or admin action.');
  END IF;

  SELECT eb.*, COALESCE(eb.layout_override, b.layout_config) AS effective_layout
  INTO v_event_bus
  FROM public.event_buses eb
  JOIN public.buses b ON b.id = eb.bus_id
  WHERE eb.id = p_event_bus_id AND eb.event_id = p_event_id;

  IF v_event_bus IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Event bus assignment not found.');
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext(p_event_bus_id::text || ':' || v_seat));

  SELECT * INTO v_existing
  FROM public.event_seat_reservations
  WHERE event_bus_id = p_event_bus_id AND seat_number = v_seat
  FOR UPDATE;

  IF v_existing IS NOT NULL THEN
    v_prev_state := v_existing.state;
  END IF;

  SELECT * INTO v_resolved
  FROM public.resolve_seat_price_and_category(v_event_bus.effective_layout, v_event_bus.ticket_price, v_event_bus.category_prices, v_seat);

  IF v_action = 'release' THEN
    DELETE FROM public.event_seat_reservations
    WHERE event_bus_id = p_event_bus_id AND seat_number = v_seat;

    UPDATE public.event_tickets
    SET status = 'cancelled'
    WHERE event_bus_id = p_event_bus_id AND seat_number = v_seat AND status = 'valid';

    IF v_existing IS NOT NULL AND v_existing.booking_id IS NOT NULL THEN
      UPDATE public.bookings
      SET seat_numbers = COALESCE(
            ARRAY(SELECT x FROM unnest(COALESCE(seat_numbers, ARRAY[]::TEXT[])) AS x WHERE upper(x) <> v_seat),
            ARRAY[]::TEXT[]
          ),
          ticket_count = GREATEST(0, COALESCE(array_length(
            ARRAY(SELECT x FROM unnest(COALESCE(seat_numbers, ARRAY[]::TEXT[])) AS x WHERE upper(x) <> v_seat),
            1
          ), 0)),
          guests = GREATEST(1, COALESCE(array_length(
            ARRAY(SELECT x FROM unnest(COALESCE(seat_numbers, ARRAY[]::TEXT[])) AS x WHERE upper(x) <> v_seat),
            1
          ), 1)),
          status = CASE
            WHEN COALESCE(array_length(
              ARRAY(SELECT x FROM unnest(COALESCE(seat_numbers, ARRAY[]::TEXT[])) AS x WHERE upper(x) <> v_seat),
              1
            ), 0) = 0 AND COALESCE(payment_status, 'pending') <> 'paid' THEN 'cancelled'::public.booking_status
            ELSE status
          END,
          payment_status = CASE
            WHEN COALESCE(array_length(
              ARRAY(SELECT x FROM unnest(COALESCE(seat_numbers, ARRAY[]::TEXT[])) AS x WHERE upper(x) <> v_seat),
              1
            ), 0) = 0 AND COALESCE(payment_status, 'pending') = 'pending' THEN 'cancelled'
            ELSE payment_status
          END,
          updated_at = NOW()
      WHERE id = v_existing.booking_id;
    END IF;

    v_new_state := 'AVAILABLE';
  ELSIF v_action = 'block' THEN
    v_new_state := 'UNAVAILABLE';
    IF v_existing IS NOT NULL THEN
      UPDATE public.event_seat_reservations
      SET state = 'UNAVAILABLE', hold_token = NULL, expires_at = NULL,
          admin_note = COALESCE(p_reason, 'Blocked by admin'), updated_by = auth.uid(), updated_at = NOW()
      WHERE id = v_existing.id;
    ELSE
      INSERT INTO public.event_seat_reservations (
        event_id, event_bus_id, bus_id, seat_number, seat_category, state, unit_price, admin_note, updated_by
      ) VALUES (
        p_event_id, p_event_bus_id, v_event_bus.bus_id, v_seat, v_resolved.seat_category, 'UNAVAILABLE',
        v_resolved.unit_price, COALESCE(p_reason, 'Blocked by admin'), auth.uid()
      );
    END IF;
  ELSIF v_action = 'reserve' THEN
    v_new_state := 'BOOKED';
    IF v_existing IS NOT NULL THEN
      UPDATE public.event_seat_reservations
      SET state = 'BOOKED', hold_token = NULL, expires_at = NULL,
          passenger_name = COALESCE(NULLIF(trim(p_passenger->>'full_name'), ''), passenger_name, 'Admin Reserved'),
          passenger_email = COALESCE(NULLIF(trim(p_passenger->>'email'), ''), passenger_email),
          passenger_phone = COALESCE(NULLIF(trim(p_passenger->>'phone'), ''), passenger_phone),
          admin_note = COALESCE(p_reason, 'Manual admin reservation'), updated_by = auth.uid(), updated_at = NOW()
      WHERE id = v_existing.id;
    ELSE
      INSERT INTO public.event_seat_reservations (
        event_id, event_bus_id, bus_id, seat_number, seat_category, state, unit_price,
        passenger_name, passenger_email, passenger_phone, admin_note, updated_by
      ) VALUES (
        p_event_id, p_event_bus_id, v_event_bus.bus_id, v_seat, v_resolved.seat_category, 'BOOKED',
        v_resolved.unit_price,
        COALESCE(NULLIF(trim(p_passenger->>'full_name'), ''), 'Admin Reserved'),
        NULLIF(trim(p_passenger->>'email'), ''),
        NULLIF(trim(p_passenger->>'phone'), ''),
        COALESCE(p_reason, 'Manual admin reservation'), auth.uid()
      );
    END IF;
  END IF;

  INSERT INTO public.seat_audit_logs (
    event_id, event_bus_id, seat_number, action, previous_state, new_state,
    actor_user_id, actor_role, reason
  ) VALUES (
    p_event_id, p_event_bus_id, v_seat, 'admin_' || v_action, v_prev_state, v_new_state,
    auth.uid(), 'admin', COALESCE(NULLIF(trim(p_reason), ''), 'Manual admin seat update')
  );

  RETURN jsonb_build_object('ok', true, 'seat_number', v_seat, 'new_state', v_new_state);
END;
$$;

-- Grants for public & authenticated RPC execution
GRANT EXECUTE ON FUNCTION public.purge_expired_seat_holds(UUID) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_event_booking_context(UUID, TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.hold_event_seats(UUID, UUID, TEXT[], TEXT, BOOLEAN) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.release_event_seats(UUID, TEXT, TEXT[]) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.prepare_event_booking_checkout(UUID, UUID, TEXT[], TEXT, JSONB, TEXT, TEXT, TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.confirm_event_booking_payment(TEXT, TEXT, NUMERIC, TEXT, JSONB, BOOLEAN) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fail_event_booking_payment(TEXT, TEXT, JSONB) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_manage_event_seat(UUID, UUID, TEXT, TEXT, TEXT, JSONB) TO authenticated;

-- Enable Supabase Realtime ONLY on sanitized seat mirror & event_buses (zero PII broadcast)
ALTER TABLE public.event_seat_status_public REPLICA IDENTITY FULL;
ALTER TABLE public.event_buses REPLICA IDENTITY FULL;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.event_seat_status_public;
EXCEPTION
  WHEN duplicate_object THEN NULL;
  WHEN undefined_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.event_buses;
EXCEPTION
  WHEN duplicate_object THEN NULL;
  WHEN undefined_object THEN NULL;
END $$;

-- ============================================================================
-- 10. GENERAL TRIP / PRE-ASSIGNED EVENT COACH SEAT LOCKING
-- Prevents double-booking across Live Events without fleet rows AND all road trips/packages
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.trip_seat_reservations (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  scope_key TEXT NOT NULL,
  coach_preset TEXT NOT NULL,
  seat_number TEXT NOT NULL,
  state TEXT NOT NULL CHECK (state IN ('HELD', 'BOOKED', 'UNAVAILABLE')),
  hold_token TEXT,
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  booking_id UUID REFERENCES public.bookings(id) ON DELETE SET NULL,
  expires_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS uniq_active_trip_coach_seat
  ON public.trip_seat_reservations (scope_key, coach_preset, seat_number)
  WHERE state IN ('HELD', 'BOOKED', 'UNAVAILABLE');

ALTER TABLE public.trip_seat_reservations ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admin manage trip seat reservations" ON public.trip_seat_reservations;
CREATE POLICY "Admin manage trip seat reservations"
  ON public.trip_seat_reservations FOR ALL TO authenticated
  USING (public.has_role(ARRAY['Super Admin', 'Admin', 'Bookings Manager', 'Customer Support']::public.user_role[]))
  WITH CHECK (public.has_role(ARRAY['Super Admin', 'Admin', 'Bookings Manager']::public.user_role[]));

CREATE TABLE IF NOT EXISTS public.trip_seat_status_public (
  scope_key TEXT NOT NULL,
  coach_preset TEXT NOT NULL,
  seat_number TEXT NOT NULL,
  state TEXT NOT NULL CHECK (state IN ('HELD', 'BOOKED', 'UNAVAILABLE')),
  hold_token_hash TEXT,
  expires_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  PRIMARY KEY (scope_key, coach_preset, seat_number)
);

ALTER TABLE public.trip_seat_status_public ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public read trip seat status" ON public.trip_seat_status_public;
CREATE POLICY "Public read trip seat status"
  ON public.trip_seat_status_public FOR SELECT TO public
  USING (true);

CREATE OR REPLACE FUNCTION public.sync_trip_seat_status_public()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF (TG_OP = 'DELETE') THEN
    DELETE FROM public.trip_seat_status_public
    WHERE scope_key = OLD.scope_key
      AND coach_preset = OLD.coach_preset
      AND seat_number = OLD.seat_number;
    RETURN OLD;
  END IF;

  IF (NEW.state IN ('HELD', 'BOOKED', 'UNAVAILABLE')) THEN
    INSERT INTO public.trip_seat_status_public (
      scope_key, coach_preset, seat_number, state, hold_token_hash, expires_at, updated_at
    )
    VALUES (
      NEW.scope_key,
      NEW.coach_preset,
      NEW.seat_number,
      NEW.state,
      CASE WHEN NEW.state = 'HELD' AND NEW.hold_token IS NOT NULL THEN md5(NEW.hold_token) ELSE NULL END,
      NEW.expires_at,
      NOW()
    )
    ON CONFLICT (scope_key, coach_preset, seat_number)
    DO UPDATE SET
      state = EXCLUDED.state,
      hold_token_hash = EXCLUDED.hold_token_hash,
      expires_at = EXCLUDED.expires_at,
      updated_at = NOW();
  ELSE
    DELETE FROM public.trip_seat_status_public
    WHERE scope_key = NEW.scope_key
      AND coach_preset = NEW.coach_preset
      AND seat_number = NEW.seat_number;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_trip_seat_status_public ON public.trip_seat_reservations;
CREATE TRIGGER trg_sync_trip_seat_status_public
  AFTER INSERT OR UPDATE OR DELETE ON public.trip_seat_reservations
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_trip_seat_status_public();

CREATE OR REPLACE FUNCTION public.get_trip_booking_seats(
  p_scope_key TEXT,
  p_coach_preset TEXT,
  p_hold_token TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_scope TEXT := trim(COALESCE(p_scope_key, ''));
  v_preset TEXT := trim(COALESCE(p_coach_preset, '2+2_diagram_38'));
  v_token_hash TEXT := CASE WHEN p_hold_token IS NOT NULL AND char_length(trim(p_hold_token)) >= 8 THEN md5(trim(p_hold_token)) ELSE NULL END;
  v_seats JSONB;
BEGIN
  DELETE FROM public.trip_seat_reservations
  WHERE scope_key = v_scope
    AND coach_preset = v_preset
    AND state = 'HELD'
    AND expires_at IS NOT NULL
    AND expires_at <= NOW();

  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'seat_number', sp.seat_number,
      'state', CASE
        WHEN sp.state = 'HELD' AND v_token_hash IS NOT NULL AND sp.hold_token_hash = v_token_hash THEN 'SELECTED'
        ELSE sp.state
      END,
      'expires_at', sp.expires_at,
      'is_mine', (sp.state = 'HELD' AND v_token_hash IS NOT NULL AND sp.hold_token_hash = v_token_hash)
    )
  ), '[]'::jsonb) INTO v_seats
  FROM public.trip_seat_status_public sp
  WHERE sp.scope_key = v_scope
    AND sp.coach_preset = v_preset
    AND (sp.state <> 'HELD' OR sp.expires_at IS NULL OR sp.expires_at > NOW());

  RETURN jsonb_build_object(
    'ok', true,
    'seat_states', v_seats,
    'server_time', NOW()
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.hold_trip_seats(
  p_scope_key TEXT,
  p_coach_preset TEXT,
  p_seat_numbers TEXT[],
  p_hold_token TEXT,
  p_replace BOOLEAN DEFAULT true
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_scope TEXT := trim(COALESCE(p_scope_key, ''));
  v_preset TEXT := trim(COALESCE(p_coach_preset, '2+2_diagram_38'));
  v_token TEXT := trim(COALESCE(p_hold_token, ''));
  v_seats TEXT[];
  v_seat TEXT;
  v_existing RECORD;
  v_conflicts TEXT[] := ARRAY[]::TEXT[];
  v_expires_at TIMESTAMPTZ := NOW() + INTERVAL '10 minutes';
BEGIN
  IF char_length(v_scope) < 3 OR char_length(v_token) < 8 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Invalid trip or reservation token.');
  END IF;

  SELECT ARRAY(
    SELECT DISTINCT upper(trim(s))
    FROM unnest(COALESCE(p_seat_numbers, ARRAY[]::TEXT[])) AS s
    WHERE char_length(trim(COALESCE(s, ''))) > 0
    ORDER BY 1
  ) INTO v_seats;

  IF array_length(v_seats, 1) IS NULL OR array_length(v_seats, 1) = 0 THEN
    IF p_replace THEN
      DELETE FROM public.trip_seat_reservations
      WHERE scope_key = v_scope AND coach_preset = v_preset AND state = 'HELD' AND hold_token = v_token;
      RETURN jsonb_build_object('ok', true, 'held_seats', '[]'::jsonb, 'expires_at', NULL);
    END IF;
    RETURN jsonb_build_object('ok', false, 'error', 'Select at least one seat.');
  END IF;

  IF array_length(v_seats, 1) > 2 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Maximum 2 seats can be selected per person.');
  END IF;

  IF NOT p_replace THEN
    IF (
      SELECT COUNT(*) FROM (
        SELECT seat_number FROM public.trip_seat_reservations
        WHERE scope_key = v_scope
          AND coach_preset = v_preset
          AND state = 'HELD'
          AND hold_token = v_token
          AND (expires_at IS NULL OR expires_at > NOW())
        UNION
        SELECT unnest(v_seats)
      ) AS combined_seats
    ) > 2 THEN
      RETURN jsonb_build_object('ok', false, 'error', 'Maximum 2 seats can be selected per person.');
    END IF;
  END IF;

  FOREACH v_seat IN ARRAY v_seats LOOP
    PERFORM pg_advisory_xact_lock(hashtext(v_scope || ':' || v_preset || ':' || v_seat));
  END LOOP;

  DELETE FROM public.trip_seat_reservations
  WHERE scope_key = v_scope AND coach_preset = v_preset AND state = 'HELD' AND expires_at <= NOW();

  IF p_replace THEN
    DELETE FROM public.trip_seat_reservations
    WHERE scope_key = v_scope AND coach_preset = v_preset AND state = 'HELD' AND hold_token = v_token
      AND NOT (seat_number = ANY(v_seats));
  END IF;

  FOREACH v_seat IN ARRAY v_seats LOOP
    SELECT id, state, hold_token INTO v_existing
    FROM public.trip_seat_reservations
    WHERE scope_key = v_scope AND coach_preset = v_preset AND seat_number = v_seat
      AND state IN ('HELD', 'BOOKED', 'UNAVAILABLE')
    FOR UPDATE;

    IF v_existing IS NOT NULL THEN
      IF v_existing.state IN ('BOOKED', 'UNAVAILABLE') OR (v_existing.state = 'HELD' AND v_existing.hold_token IS DISTINCT FROM v_token) THEN
        v_conflicts := array_append(v_conflicts, v_seat);
      END IF;
    END IF;
  END LOOP;

  IF array_length(v_conflicts, 1) > 0 THEN
    RETURN jsonb_build_object(
      'ok', false,
      'conflict', true,
      'conflicted_seats', to_jsonb(v_conflicts),
      'error', 'Seat(s) ' || array_to_string(v_conflicts, ', ') || ' are already booked or held by another traveler.'
    );
  END IF;

  FOREACH v_seat IN ARRAY v_seats LOOP
    INSERT INTO public.trip_seat_reservations (scope_key, coach_preset, seat_number, state, hold_token, user_id, expires_at)
    VALUES (v_scope, v_preset, v_seat, 'HELD', v_token, auth.uid(), v_expires_at)
    ON CONFLICT (scope_key, coach_preset, seat_number) WHERE state IN ('HELD', 'BOOKED', 'UNAVAILABLE')
    DO UPDATE SET expires_at = v_expires_at, updated_at = NOW()
    WHERE public.trip_seat_reservations.state = 'HELD'
      AND public.trip_seat_reservations.hold_token = v_token;
  END LOOP;

  RETURN jsonb_build_object('ok', true, 'held_seats', to_jsonb(v_seats), 'expires_at', v_expires_at);
EXCEPTION
  WHEN unique_violation THEN
    RETURN jsonb_build_object(
      'ok', false,
      'conflict', true,
      'error', 'One or more selected seats were just reserved by another traveler. Please pick another seat.'
    );
END;
$$;

CREATE OR REPLACE FUNCTION public.release_trip_seats(
  p_scope_key TEXT,
  p_coach_preset TEXT,
  p_hold_token TEXT,
  p_seat_numbers TEXT[] DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_deleted INTEGER := 0;
BEGIN
  WITH del AS (
    DELETE FROM public.trip_seat_reservations
    WHERE scope_key = trim(COALESCE(p_scope_key, ''))
      AND coach_preset = trim(COALESCE(p_coach_preset, '2+2_diagram_38'))
      AND state = 'HELD'
      AND hold_token = trim(COALESCE(p_hold_token, ''))
      AND (p_seat_numbers IS NULL OR seat_number = ANY(p_seat_numbers))
    RETURNING 1
  )
  SELECT COUNT(*) INTO v_deleted FROM del;
  RETURN jsonb_build_object('ok', true, 'released_count', COALESCE(v_deleted, 0));
END;
$$;

CREATE OR REPLACE FUNCTION public.confirm_trip_seats(
  p_scope_key TEXT,
  p_coach_preset TEXT,
  p_seat_numbers TEXT[],
  p_hold_token TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_scope TEXT := trim(COALESCE(p_scope_key, ''));
  v_preset TEXT := trim(COALESCE(p_coach_preset, '2+2_diagram_38'));
  v_token TEXT := trim(COALESCE(p_hold_token, ''));
  v_seats TEXT[];
  v_seat TEXT;
  v_existing RECORD;
  v_conflicts TEXT[] := ARRAY[]::TEXT[];
BEGIN
  SELECT ARRAY(
    SELECT DISTINCT upper(trim(s))
    FROM unnest(COALESCE(p_seat_numbers, ARRAY[]::TEXT[])) AS s
    WHERE char_length(trim(COALESCE(s, ''))) > 0
    ORDER BY 1
  ) INTO v_seats;

  IF array_length(v_seats, 1) IS NULL OR array_length(v_seats, 1) = 0 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'No seats provided.');
  END IF;

  IF array_length(v_seats, 1) > 2 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Maximum 2 seats can be booked per person.');
  END IF;

  FOREACH v_seat IN ARRAY v_seats LOOP
    PERFORM pg_advisory_xact_lock(hashtext(v_scope || ':' || v_preset || ':' || v_seat));
  END LOOP;

  DELETE FROM public.trip_seat_reservations
  WHERE scope_key = v_scope AND coach_preset = v_preset AND state = 'HELD' AND expires_at <= NOW();

  FOREACH v_seat IN ARRAY v_seats LOOP
    SELECT id, state, hold_token INTO v_existing
    FROM public.trip_seat_reservations
    WHERE scope_key = v_scope AND coach_preset = v_preset AND seat_number = v_seat
      AND state IN ('HELD', 'BOOKED', 'UNAVAILABLE')
    FOR UPDATE;

    IF v_existing IS NOT NULL THEN
      IF v_existing.state IN ('BOOKED', 'UNAVAILABLE') OR (v_existing.state = 'HELD' AND v_existing.hold_token IS DISTINCT FROM v_token) THEN
        v_conflicts := array_append(v_conflicts, v_seat);
      END IF;
    END IF;
  END LOOP;

  IF array_length(v_conflicts, 1) > 0 THEN
    RETURN jsonb_build_object(
      'ok', false,
      'conflict', true,
      'conflicted_seats', to_jsonb(v_conflicts),
      'error', 'Seat(s) ' || array_to_string(v_conflicts, ', ') || ' were already booked by another traveler.'
    );
  END IF;

  FOREACH v_seat IN ARRAY v_seats LOOP
    INSERT INTO public.trip_seat_reservations (scope_key, coach_preset, seat_number, state, hold_token, user_id, expires_at)
    VALUES (v_scope, v_preset, v_seat, 'BOOKED', v_token, auth.uid(), NULL)
    ON CONFLICT (scope_key, coach_preset, seat_number) WHERE state IN ('HELD', 'BOOKED', 'UNAVAILABLE')
    DO UPDATE SET state = 'BOOKED', hold_token = v_token, expires_at = NULL, updated_at = NOW()
    WHERE public.trip_seat_reservations.state = 'HELD'
      AND public.trip_seat_reservations.hold_token = v_token;
  END LOOP;

  RETURN jsonb_build_object('ok', true, 'booked_seats', to_jsonb(v_seats));
EXCEPTION
  WHEN unique_violation THEN
    RETURN jsonb_build_object(
      'ok', false,
      'conflict', true,
      'error', 'One or more selected seats were just booked by another traveler. Please choose available seats.'
    );
END;
$$;

CREATE OR REPLACE FUNCTION public.rollback_trip_seats(
  p_scope_key TEXT,
  p_coach_preset TEXT,
  p_seat_numbers TEXT[],
  p_hold_token TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_scope TEXT := trim(COALESCE(p_scope_key, ''));
  v_preset TEXT := trim(COALESCE(p_coach_preset, '2+2_diagram_38'));
  v_token TEXT := trim(COALESCE(p_hold_token, ''));
  v_seats TEXT[];
  v_deleted INTEGER := 0;
BEGIN
  IF char_length(v_scope) < 3 OR char_length(v_token) < 8 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Invalid rollback parameters.');
  END IF;

  SELECT ARRAY(
    SELECT DISTINCT upper(trim(s))
    FROM unnest(COALESCE(p_seat_numbers, ARRAY[]::TEXT[])) AS s
    WHERE char_length(trim(COALESCE(s, ''))) > 0
  ) INTO v_seats;

  WITH del AS (
    DELETE FROM public.trip_seat_reservations
    WHERE scope_key = v_scope
      AND coach_preset = v_preset
      AND state = 'BOOKED'
      AND hold_token = v_token
      AND seat_number = ANY(COALESCE(v_seats, ARRAY[]::TEXT[]))
    RETURNING 1
  )
  SELECT COUNT(*) INTO v_deleted FROM del;

  RETURN jsonb_build_object('ok', true, 'rolled_back', COALESCE(v_deleted, 0));
END;
$$;

-- Admin: inspect active trip/default-coach seat reservations (including booking/payment linkage)
CREATE OR REPLACE FUNCTION public.admin_get_trip_seat_reservations(
  p_scope_key TEXT,
  p_coach_preset TEXT DEFAULT '2+1_vip'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_scope TEXT := trim(COALESCE(p_scope_key, ''));
  v_preset TEXT := trim(COALESCE(p_coach_preset, '2+1_vip'));
  v_seats JSONB;
BEGIN
  IF NOT public.has_role(ARRAY['Super Admin', 'Admin', 'Bookings Manager', 'Customer Support']::public.user_role[]) THEN
    RAISE EXCEPTION 'Only administrators may inspect seat reservations.' USING ERRCODE = '42501';
  END IF;

  DELETE FROM public.trip_seat_reservations
  WHERE scope_key = v_scope
    AND coach_preset = v_preset
    AND state = 'HELD'
    AND expires_at IS NOT NULL
    AND expires_at <= NOW();

  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'id', r.id,
      'scope_key', r.scope_key,
      'coach_preset', r.coach_preset,
      'seat_number', r.seat_number,
      'state', r.state,
      'booking_id', r.booking_id,
      'user_id', r.user_id,
      'expires_at', r.expires_at,
      'created_at', r.created_at
    ) ORDER BY r.seat_number ASC
  ), '[]'::jsonb) INTO v_seats
  FROM public.trip_seat_reservations r
  WHERE r.scope_key = v_scope
    AND r.coach_preset = v_preset;

  RETURN jsonb_build_object('ok', true, 'seats', v_seats);
END;
$$;

-- Admin: manually release, block, or reserve a seat on a default/trip coach
CREATE OR REPLACE FUNCTION public.admin_manage_trip_seat(
  p_scope_key TEXT,
  p_coach_preset TEXT,
  p_seat_number TEXT,
  p_action TEXT,
  p_reason TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_scope TEXT := trim(COALESCE(p_scope_key, ''));
  v_preset TEXT := trim(COALESCE(p_coach_preset, '2+1_vip'));
  v_seat TEXT := upper(trim(COALESCE(p_seat_number, '')));
  v_action TEXT := lower(trim(COALESCE(p_action, '')));
  v_new_state TEXT := 'AVAILABLE';
BEGIN
  IF NOT public.has_role(ARRAY['Super Admin', 'Admin', 'Bookings Manager']::public.user_role[]) THEN
    RAISE EXCEPTION 'Only administrators may manage coach seats.' USING ERRCODE = '42501';
  END IF;

  IF char_length(v_scope) < 3 OR char_length(v_seat) = 0 OR v_action NOT IN ('release', 'block', 'reserve') THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Invalid scope, seat number, or action.');
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext(v_scope || ':' || v_preset || ':' || v_seat));

  IF v_action = 'release' THEN
    DELETE FROM public.trip_seat_reservations
    WHERE scope_key = v_scope
      AND coach_preset = v_preset
      AND seat_number = v_seat;
    v_new_state := 'AVAILABLE';
  ELSIF v_action = 'block' THEN
    INSERT INTO public.trip_seat_reservations (scope_key, coach_preset, seat_number, state, hold_token, expires_at)
    VALUES (v_scope, v_preset, v_seat, 'UNAVAILABLE', NULL, NULL)
    ON CONFLICT (scope_key, coach_preset, seat_number) WHERE state IN ('HELD', 'BOOKED', 'UNAVAILABLE')
    DO UPDATE SET state = 'UNAVAILABLE', hold_token = NULL, expires_at = NULL, updated_at = NOW();
    v_new_state := 'UNAVAILABLE';
  ELSIF v_action = 'reserve' THEN
    INSERT INTO public.trip_seat_reservations (scope_key, coach_preset, seat_number, state, hold_token, expires_at)
    VALUES (v_scope, v_preset, v_seat, 'BOOKED', NULL, NULL)
    ON CONFLICT (scope_key, coach_preset, seat_number) WHERE state IN ('HELD', 'BOOKED', 'UNAVAILABLE')
    DO UPDATE SET state = 'BOOKED', hold_token = NULL, expires_at = NULL, updated_at = NOW();
    v_new_state := 'BOOKED';
  END IF;

  RETURN jsonb_build_object('ok', true, 'seat_number', v_seat, 'new_state', v_new_state);
END;
$$;

-- Admin: release all or selected seats tied to a booking (both event_buses and default trip coaches)
CREATE OR REPLACE FUNCTION public.admin_release_booking_seats(
  p_booking_id UUID,
  p_seat_numbers TEXT[] DEFAULT NULL,
  p_cancel_booking BOOLEAN DEFAULT true,
  p_reason TEXT DEFAULT 'Admin released seats for unconfirmed payment'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_booking RECORD;
  v_target_seats TEXT[];
  v_remaining_seats TEXT[];
  v_released_event INTEGER := 0;
  v_released_trip INTEGER := 0;
  v_scope TEXT;
BEGIN
  IF NOT public.has_role(ARRAY['Super Admin', 'Admin', 'Bookings Manager', 'Customer Support']::public.user_role[]) THEN
    RAISE EXCEPTION 'Only administrators may release booking seats.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_booking FROM public.bookings WHERE id = p_booking_id FOR UPDATE;
  IF v_booking IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Booking not found.');
  END IF;

  IF p_seat_numbers IS NOT NULL AND array_length(p_seat_numbers, 1) > 0 THEN
    SELECT ARRAY(
      SELECT DISTINCT upper(trim(x))
      FROM unnest(p_seat_numbers) AS x
      WHERE char_length(trim(COALESCE(x, ''))) > 0
    ) INTO v_target_seats;
  ELSE
    v_target_seats := COALESCE(v_booking.seat_numbers, ARRAY[]::TEXT[]);
  END IF;

  -- Release event_seat_reservations linked by booking_id, hold_token, or (event_bus_id + seat_numbers)
  WITH del_event AS (
    DELETE FROM public.event_seat_reservations
    WHERE (
      booking_id = p_booking_id
      OR (v_booking.hold_token IS NOT NULL AND hold_token = v_booking.hold_token)
      OR (v_booking.event_bus_id IS NOT NULL AND event_bus_id = v_booking.event_bus_id AND array_length(v_target_seats, 1) > 0 AND upper(seat_number) = ANY(v_target_seats))
    )
    AND (array_length(v_target_seats, 1) IS NULL OR upper(seat_number) = ANY(v_target_seats))
    RETURNING event_id, event_bus_id, seat_number, state
  ),
  logged AS (
    INSERT INTO public.seat_audit_logs (
      event_id, event_bus_id, seat_number, action, previous_state, new_state, actor_user_id, actor_role, reason, metadata
    )
    SELECT event_id, event_bus_id, seat_number, 'admin_release', state, 'AVAILABLE', auth.uid(), 'admin',
           COALESCE(NULLIF(trim(p_reason), ''), 'Admin released unpaid booking seat'),
           jsonb_build_object('booking_id', p_booking_id)
    FROM del_event
  )
  SELECT COUNT(*) INTO v_released_event FROM del_event;

  -- Cancel matching tickets if any
  UPDATE public.event_tickets
  SET status = 'cancelled'
  WHERE booking_id = p_booking_id
    AND status = 'valid'
    AND (array_length(v_target_seats, 1) IS NULL OR upper(seat_number) = ANY(v_target_seats));

  -- Release trip_seat_reservations linked by booking_id, hold_token, or event:<event_id> scope
  v_scope := CASE WHEN v_booking.event_id IS NOT NULL THEN 'event:' || v_booking.event_id::text ELSE NULL END;
  WITH del_trip AS (
    DELETE FROM public.trip_seat_reservations
    WHERE (
      booking_id = p_booking_id
      OR (v_booking.hold_token IS NOT NULL AND hold_token = v_booking.hold_token)
      OR (v_scope IS NOT NULL AND scope_key = v_scope AND array_length(v_target_seats, 1) > 0 AND upper(seat_number) = ANY(v_target_seats))
    )
    AND (array_length(v_target_seats, 1) IS NULL OR upper(seat_number) = ANY(v_target_seats))
    RETURNING 1
  )
  SELECT COUNT(*) INTO v_released_trip FROM del_trip;

  IF array_length(v_target_seats, 1) > 0 AND v_booking.seat_numbers IS NOT NULL THEN
    SELECT ARRAY(
      SELECT x FROM unnest(v_booking.seat_numbers) AS x
      WHERE NOT (upper(x) = ANY(v_target_seats))
    ) INTO v_remaining_seats;
  ELSE
    v_remaining_seats := ARRAY[]::TEXT[];
  END IF;

  UPDATE public.bookings
  SET seat_numbers = v_remaining_seats,
      ticket_count = GREATEST(0, COALESCE(array_length(v_remaining_seats, 1), 0)),
      guests = CASE
        WHEN COALESCE(array_length(v_remaining_seats, 1), 0) > 0 THEN array_length(v_remaining_seats, 1)
        ELSE guests
      END,
      status = CASE
        WHEN p_cancel_booking AND COALESCE(array_length(v_remaining_seats, 1), 0) = 0 THEN 'cancelled'::public.booking_status
        ELSE status
      END,
      payment_status = CASE
        WHEN p_cancel_booking AND COALESCE(array_length(v_remaining_seats, 1), 0) = 0 AND COALESCE(payment_status, 'pending') = 'pending' THEN 'cancelled'
        ELSE payment_status
      END,
      updated_at = NOW()
  WHERE id = p_booking_id;

  RETURN jsonb_build_object(
    'ok', true,
    'released_event_seats', COALESCE(v_released_event, 0),
    'released_trip_seats', COALESCE(v_released_trip, 0),
    'remaining_seats', to_jsonb(COALESCE(v_remaining_seats, ARRAY[]::TEXT[]))
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_trip_booking_seats(TEXT, TEXT, TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.hold_trip_seats(TEXT, TEXT, TEXT[], TEXT, BOOLEAN) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.release_trip_seats(TEXT, TEXT, TEXT, TEXT[]) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.confirm_trip_seats(TEXT, TEXT, TEXT[], TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rollback_trip_seats(TEXT, TEXT, TEXT[], TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_get_trip_seat_reservations(TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_manage_trip_seat(TEXT, TEXT, TEXT, TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_release_booking_seats(UUID, TEXT[], BOOLEAN, TEXT) TO authenticated;

ALTER TABLE public.trip_seat_status_public REPLICA IDENTITY FULL;
DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.trip_seat_status_public;
EXCEPTION
  WHEN duplicate_object THEN NULL;
  WHEN undefined_object THEN NULL;
END $$;

-- ============================================================================
-- PROFILES & BOOKINGS FK CONSISTENCY SAFEGUARD (bookings_user_id_fkey)
-- Ensures profiles schema matches client sync fields, backfills missing
-- profile rows for existing auth.users, and enforces safe FK integrity.
-- ============================================================================
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS full_name TEXT,
  ADD COLUMN IF NOT EXISTS email TEXT,
  ADD COLUMN IF NOT EXISTS phone TEXT;

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (
    id,
    first_name,
    last_name,
    full_name,
    email,
    phone,
    role
  )
  VALUES (
    new.id,
    NULLIF(trim(COALESCE(new.raw_user_meta_data->>'first_name', '')), ''),
    NULLIF(trim(COALESCE(new.raw_user_meta_data->>'last_name', '')), ''),
    NULLIF(trim(COALESCE(new.raw_user_meta_data->>'full_name', '')), ''),
    NULLIF(trim(COALESCE(new.email, '')), ''),
    NULLIF(trim(COALESCE(new.raw_user_meta_data->>'phone', '')), ''),
    'Viewer'
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN new;
END;
$$;

-- Non-destructively backfill any existing authenticated users who lack a public.profiles row
INSERT INTO public.profiles (id, first_name, last_name, full_name, email, phone, role)
SELECT
  u.id,
  NULLIF(trim(COALESCE(u.raw_user_meta_data->>'first_name', '')), ''),
  NULLIF(trim(COALESCE(u.raw_user_meta_data->>'last_name', '')), ''),
  NULLIF(trim(COALESCE(u.raw_user_meta_data->>'full_name', '')), ''),
  NULLIF(trim(COALESCE(u.email, '')), ''),
  NULLIF(trim(COALESCE(u.raw_user_meta_data->>'phone', '')), ''),
  'Viewer'
FROM auth.users u
LEFT JOIN public.profiles p ON p.id = u.id
WHERE p.id IS NULL
ON CONFLICT (id) DO NOTHING;

-- Authenticated helper RPC to guarantee caller has a public.profiles row before booking
CREATE OR REPLACE FUNCTION public.ensure_booking_profile(
  p_first_name TEXT DEFAULT NULL,
  p_last_name TEXT DEFAULT NULL,
  p_phone TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_auth_email TEXT;
  v_meta JSONB;
  v_first TEXT;
  v_last TEXT;
  v_full TEXT;
  v_phone TEXT;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Not authenticated.');
  END IF;

  SELECT u.email, COALESCE(u.raw_user_meta_data, '{}'::jsonb)
  INTO v_auth_email, v_meta
  FROM auth.users u
  WHERE u.id = v_uid;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Auth user not found.');
  END IF;

  v_first := NULLIF(trim(COALESCE(p_first_name, v_meta->>'first_name', '')), '');
  v_last := NULLIF(trim(COALESCE(p_last_name, v_meta->>'last_name', '')), '');
  v_full := NULLIF(trim(COALESCE(v_meta->>'full_name', concat_ws(' ', v_first, v_last))), '');
  v_phone := NULLIF(trim(COALESCE(p_phone, v_meta->>'phone', '')), '');

  INSERT INTO public.profiles (id, first_name, last_name, full_name, email, phone, role)
  VALUES (v_uid, v_first, v_last, v_full, v_auth_email, v_phone, 'Viewer')
  ON CONFLICT (id) DO NOTHING;

  RETURN jsonb_build_object('ok', true, 'profile_id', v_uid);
END;
$$;

GRANT EXECUTE ON FUNCTION public.ensure_booking_profile(TEXT, TEXT, TEXT) TO authenticated;


