import 'dotenv/config';
import express from 'express';
import crypto from 'crypto';
import path from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const IS_DEV = process.env.NODE_ENV === 'development';
const distPath = path.join(__dirname, 'dist');

// Respect Cloud Run / reverse-proxy headers for accurate client IP rate limiting
app.set('trust proxy', 1);
app.disable('x-powered-by');

// Parse JSON (saving rawBody for Paystack HMAC-SHA512 webhook verification) and text/plain (sendBeacon)
app.use(
  express.json({
    limit: '64kb',
    verify: (req, _res, buf) => {
      req.rawBody = buf;
    },
  })
);
app.use(express.text({ type: 'text/plain', limit: '16kb' }));

// Baseline security headers (preserve iframe embedding compatibility)
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

// Server-side Supabase & Payment Gateway configuration
const SUPABASE_URL = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').replace(/\/+$/, '');
const SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || '';
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
const PROXY_CONFIGURED = Boolean(
  SUPABASE_URL &&
    SUPABASE_ANON_KEY &&
    !SUPABASE_URL.includes('placeholder-url') &&
    /^https?:\/\//i.test(SUPABASE_URL)
);

const PAYSTACK_SECRET_KEY = process.env.PAYSTACK_SECRET_KEY || '';
const MPESA_CONSUMER_KEY = process.env.MPESA_CONSUMER_KEY || '';
const MPESA_CONSUMER_SECRET = process.env.MPESA_CONSUMER_SECRET || '';
const MPESA_SHORTCODE = process.env.MPESA_SHORTCODE || '';
const MPESA_PASSKEY = process.env.MPESA_PASSKEY || '';
const MPESA_CALLBACK_URL = process.env.MPESA_CALLBACK_URL || '';
const MPESA_ENV = (process.env.MPESA_ENV || 'sandbox').toLowerCase();
const MPESA_BASE_URL =
  MPESA_ENV === 'production' ? 'https://api.safaricom.co.ke' : 'https://sandbox.safaricom.co.ke';

const RESEND_API_KEY = process.env.RESEND_API_KEY || '';
const RESEND_FROM_EMAIL = process.env.RESEND_FROM_EMAIL || 'Certified Adventures <tickets@certifiedadventures.co.ke>';

// Process-scoped ephemeral fallback ONLY when no env signing secret is configured
const EPHEMERAL_SIGNING_SECRET = crypto.randomBytes(32).toString('hex');
const TICKET_SIGNING_SECRET = process.env.TICKET_SIGNING_SECRET || EPHEMERAL_SIGNING_SECRET;

function isPaystackConfigured() {
  return Boolean(PAYSTACK_SECRET_KEY && PAYSTACK_SECRET_KEY.length > 10);
}

function isMpesaConfigured() {
  return Boolean(MPESA_CONSUMER_KEY && MPESA_CONSUMER_SECRET && MPESA_SHORTCODE && MPESA_PASSKEY);
}

// Single-flight in-memory micro-cache to shield Supabase Free tier from traffic spikes
const responseCache = new Map();
const inFlightRequests = new Map();
const MAX_CACHE_ENTRIES = 100;

function getCached(key) {
  const entry = responseCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    responseCache.delete(key);
    return null;
  }
  return entry.data;
}

function setCached(key, data, ttlMs) {
  if (responseCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = responseCache.keys().next().value;
    if (oldestKey) responseCache.delete(oldestKey);
  }
  responseCache.set(key, { data, expiresAt: Date.now() + ttlMs });
}

async function fetchWithSingleFlight(cacheKey, ttlMs, fetcher) {
  const hit = getCached(cacheKey);
  if (hit !== null) return { data: hit, cacheHit: true };

  const pending = inFlightRequests.get(cacheKey);
  if (pending) {
    const data = await pending;
    return { data, cacheHit: true };
  }

  const promise = (async () => {
    const data = await fetcher();
    setCached(cacheKey, data, ttlMs);
    return data;
  })();

  inFlightRequests.set(cacheKey, promise);
  try {
    const data = await promise;
    return { data, cacheHit: false };
  } finally {
    inFlightRequests.delete(cacheKey);
  }
}

async function supabaseRestGet(relativePath) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/${relativePath}`, {
      method: 'GET',
      headers: {
        apikey: SUPABASE_ANON_KEY,
        Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
        Accept: 'application/json',
      },
      signal: controller.signal,
    });
    if (!res.ok) {
      const errBody = await res.text().catch(() => '');
      const err = new Error(`Supabase REST error (${res.status}): ${errBody.slice(0, 200)}`);
      err.status = res.status;
      throw err;
    }
    return await res.json();
  } finally {
    clearTimeout(timeout);
  }
}

function extractRpcErrorMessage(parsed, fnName, status) {
  const candidates = [parsed?.message, parsed?.error, parsed?.details, parsed?.hint];
  for (const candidate of candidates) {
    if (typeof candidate === 'string' && candidate.trim()) return candidate.trim();
    if (candidate && typeof candidate === 'object' && typeof candidate.message === 'string' && candidate.message.trim()) {
      return candidate.message.trim();
    }
  }
  return `RPC ${fnName} failed (${status})`;
}

async function validateCallerBearerToken(rawAuthHeader) {
  if (typeof rawAuthHeader !== 'string' || !rawAuthHeader.startsWith('Bearer ') || rawAuthHeader.length >= 4096) {
    return { supplied: false, valid: true, authHeader: null, user: null };
  }
  const token = rawAuthHeader.slice(7).trim();
  if (!token || token === SUPABASE_ANON_KEY) {
    return { supplied: false, valid: true, authHeader: null, user: null };
  }
  if (!PROXY_CONFIGURED) {
    return { supplied: true, valid: true, authHeader: rawAuthHeader, user: null };
  }
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
      method: 'GET',
      headers: {
        apikey: SUPABASE_ANON_KEY,
        Authorization: `Bearer ${token}`,
        Accept: 'application/json',
      },
      signal: controller.signal,
    });
    if (!res.ok) {
      return { supplied: true, valid: false, authHeader: null, user: null };
    }
    const user = await res.json().catch(() => null);
    if (!user?.id) {
      return { supplied: true, valid: false, authHeader: null, user: null };
    }
    return { supplied: true, valid: true, authHeader: `Bearer ${token}`, user };
  } catch {
    return { supplied: true, valid: true, authHeader: rawAuthHeader, user: null };
  } finally {
    clearTimeout(timeout);
  }
}

async function supabaseRpc(fnName, args = {}, authHeader = null, useServiceRole = false) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10000);
  const apiKey = useServiceRole && SUPABASE_SERVICE_ROLE_KEY ? SUPABASE_SERVICE_ROLE_KEY : SUPABASE_ANON_KEY;
  const bearer =
    useServiceRole && SUPABASE_SERVICE_ROLE_KEY
      ? `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`
      : typeof authHeader === 'string' && authHeader.startsWith('Bearer ') && authHeader.length < 4096
      ? authHeader
      : `Bearer ${SUPABASE_ANON_KEY}`;

  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fnName}`, {
      method: 'POST',
      headers: {
        apikey: apiKey,
        Authorization: bearer,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(args),
      signal: controller.signal,
    });
    const text = await res.text();
    let parsed = null;
    try {
      parsed = text ? JSON.parse(text) : null;
    } catch {
      parsed = { raw: text };
    }
    if (!res.ok) {
      const err = new Error(extractRpcErrorMessage(parsed, fnName, res.status));
      err.status = res.status;
      err.code = parsed?.code;
      err.details = parsed;
      throw err;
    }
    return parsed;
  } finally {
    clearTimeout(timeout);
  }
}

// Sliding-window rate limiter (IP + session token)
const ipRateWindows = new Map();
const tokenRateWindows = new Map();

function checkSlidingLimit(store, key, maxRequests, windowMs) {
  const now = Date.now();
  const entry = store.get(key);
  if (!entry || now >= entry.resetAt) {
    store.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (entry.count >= maxRequests) {
    return false;
  }
  entry.count += 1;
  return true;
}

setInterval(() => {
  const now = Date.now();
  for (const [k, v] of ipRateWindows.entries()) {
    if (now >= v.resetAt) ipRateWindows.delete(k);
  }
  for (const [k, v] of tokenRateWindows.entries()) {
    if (now >= v.resetAt) tokenRateWindows.delete(k);
  }
}, 60_000).unref();

// Sign and verify checkout tokens & QR payloads
function signSandboxCheckoutToken(reference, expectedAmount, currency) {
  return crypto
    .createHmac('sha256', TICKET_SIGNING_SECRET)
    .update(`${reference}:${expectedAmount}:${currency}`)
    .digest('hex');
}

function signTicketCode(ticketCode, bookingId, seatNumber) {
  return crypto
    .createHmac('sha256', TICKET_SIGNING_SECRET)
    .update(`${ticketCode}:${bookingId}:${seatNumber}`)
    .digest('hex')
    .slice(0, 24);
}

function parseBodySafely(body) {
  if (typeof body === 'string') {
    try {
      return JSON.parse(body);
    } catch {
      return {};
    }
  }
  return body && typeof body === 'object' ? body : {};
}

function normalizeKenyaPhone(rawPhone) {
  const digits = String(rawPhone || '').replace(/\D/g, '');
  if (digits.startsWith('254') && digits.length === 12) return digits;
  if (digits.startsWith('0') && digits.length === 10) return `254${digits.slice(1)}`;
  if ((digits.startsWith('7') || digits.startsWith('1')) && digits.length === 9) return `254${digits}`;
  return digits;
}

async function sendBookingConfirmationEmail(confirmationResult) {
  const recipient = confirmationResult?.customer_email;
  if (!recipient || !confirmationResult?.tickets?.length) return { sent: false, reason: 'missing_recipient' };

  const ticketRowsHtml = confirmationResult.tickets
    .map(
      (t) => `
        <tr>
          <td style="padding:10px;border-bottom:1px solid #e5e7eb;font-weight:700;">Seat ${t.seat_number}</td>
          <td style="padding:10px;border-bottom:1px solid #e5e7eb;text-transform:uppercase;">${t.seat_category}</td>
          <td style="padding:10px;border-bottom:1px solid #e5e7eb;font-family:monospace;">${t.ticket_code}</td>
          <td style="padding:10px;border-bottom:1px solid #e5e7eb;">${confirmationResult.currency || 'KES'} ${Number(t.unit_price || 0).toLocaleString()}</td>
        </tr>
      `
    )
    .join('');

  if (RESEND_API_KEY) {
    try {
      const emailRes = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${RESEND_API_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: RESEND_FROM_EMAIL,
          to: [recipient],
          subject: `Certified Adventures Ticket Confirmation — ${confirmationResult.booking_reference}`,
          html: `
            <div style="font-family:Inter,Arial,sans-serif;max-width:600px;margin:0 auto;background:#08121B;color:#F4E8D2;padding:28px;border-radius:16px;">
              <h1 style="margin:0 0 8px;color:#FF6A00;font-size:22px;">Your Bus Seats Are Confirmed</h1>
              <p style="margin:0 0 20px;color:#cbd5e1;">Booking Reference: <strong>${confirmationResult.booking_reference}</strong></p>
              <div style="background:#0f1e2c;padding:16px;border-radius:12px;margin-bottom:20px;">
                <p style="margin:4px 0;"><strong>Event:</strong> ${confirmationResult.event?.title || 'Live Event'}</p>
                <p style="margin:4px 0;"><strong>Location:</strong> ${confirmationResult.event?.location || 'Kenya'}</p>
                <p style="margin:4px 0;"><strong>Bus:</strong> ${confirmationResult.bus?.display_name || 'Assigned Coach'}</p>
                <p style="margin:4px 0;"><strong>Total Paid:</strong> ${confirmationResult.currency || 'KES'} ${Number(confirmationResult.total_amount || 0).toLocaleString()}</p>
              </div>
              <table style="width:100%;border-collapse:collapse;background:#ffffff;color:#0f172a;border-radius:10px;overflow:hidden;">
                <thead>
                  <tr style="background:#f1f5f9;text-align:left;font-size:12px;text-transform:uppercase;">
                    <th style="padding:10px;">Seat</th>
                    <th style="padding:10px;">Class</th>
                    <th style="padding:10px;">Ticket Code</th>
                    <th style="padding:10px;">Fare</th>
                  </tr>
                </thead>
                <tbody>${ticketRowsHtml}</tbody>
              </table>
              <p style="margin-top:20px;font-size:12px;color:#94a3b8;">Present your ticket QR code(s) at boarding.</p>
            </div>
          `,
        }),
      });
      const emailJson = await emailRes.json().catch(() => ({}));
      if (PROXY_CONFIGURED && SUPABASE_SERVICE_ROLE_KEY) {
        await fetch(`${SUPABASE_URL}/rest/v1/booking_notifications`, {
          method: 'POST',
          headers: {
            apikey: SUPABASE_SERVICE_ROLE_KEY,
            Authorization: `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            booking_id: confirmationResult.booking_id,
            recipient_email: recipient,
            channel: 'email',
            status: emailRes.ok ? 'sent' : 'failed',
            provider_message_id: emailJson?.id || null,
            payload: { booking_reference: confirmationResult.booking_reference },
          }),
        }).catch(() => {});
      }
      return { sent: emailRes.ok, messageId: emailJson?.id };
    } catch (err) {
      return { sent: false, reason: err?.message || 'email_send_failed' };
    }
  }

  return { sent: false, reason: 'email_provider_not_configured' };
}

// Health check
app.get('/api/health', (_req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.json({
    ok: true,
    proxyConfigured: PROXY_CONFIGURED,
    eventBookingApi: true,
    paymentGateways: {
      paystack: isPaystackConfigured(),
      mpesa: isMpesaConfigured(),
    },
  });
});

// Strict allowlist of cacheable read-only public CMS resources
const CMS_RESOURCE_QUERIES = {
  hero_slides: 'hero_slides?select=*&order=display_order.asc',
  packages: 'packages?select=*&order=created_at.desc',
  road_trips: 'road_trips?select=*&order=start_date.asc',
  destinations: 'destinations?select=*&order=name.asc',
  gallery: 'gallery?select=*&order=created_at.desc',
  testimonials: 'testimonials?select=*&order=created_at.desc',
  faqs: 'faqs?select=*&order=display_order.asc',
  website_settings: 'website_settings?select=*&limit=1',
  events: 'events?select=*&is_active=eq.true&order=event_date.asc',
  merch: 'merch?select=*&order=display_order.asc',
  'homepage-hero-videos': 'categories?select=description&slug=eq.homepage-hero-videos&limit=1',
  'homepage-why-choose-us': 'categories?select=description&slug=eq.homepage-why-choose-us&limit=1',
  'homepage-experiences': 'categories?select=description&slug=eq.homepage-experiences&limit=1',
  'homepage-polls-theme': 'categories?select=description&slug=eq.homepage-polls-theme&limit=1',
  'homepage-events-theme': 'categories?select=description&slug=eq.homepage-events-theme&limit=1',
  'homepage-about-theme': 'categories?select=description&slug=eq.homepage-about-theme&limit=1',
  'homepage-gallery-theme': 'categories?select=description&slug=eq.homepage-gallery-theme&limit=1',
  'homepage-merch-theme': 'categories?select=description&slug=eq.homepage-merch-theme&limit=1',
  'homepage-visibility': 'categories?select=description&slug=eq.homepage-visibility&limit=1',
  'auth-page-background': 'categories?select=description&slug=eq.auth-page-background&limit=1',
  'website-social-links': 'categories?select=description&slug=eq.website-social-links&limit=1',
  'navigation-menu-theme': 'categories?select=description&slug=eq.navigation-menu-theme&limit=1',
};

// ============================================================================
// LIVE EVENT BUS SEAT BOOKING & PAYMENT API ENDPOINTS
// ============================================================================

app.get('/api/event-booking/context', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (!PROXY_CONFIGURED) {
    return res.status(503).json({ ok: false, error: 'Supabase connection is not configured.' });
  }
  const eventId = typeof req.query?.eventId === 'string' ? req.query.eventId.trim() : '';
  const holdToken = typeof req.query?.holdToken === 'string' ? req.query.holdToken.trim() : null;
  if (!eventId) {
    return res.status(400).json({ ok: false, error: 'Missing eventId parameter.' });
  }

  try {
    const data = await supabaseRpc(
      'get_event_booking_context',
      { p_event_id: eventId, p_hold_token: holdToken },
      req.headers.authorization || null
    );
    return res.json({
      ...data,
      payment_providers: {
        paystack: isPaystackConfigured(),
        mpesa: isMpesaConfigured(),
        instant_checkout: true,
      },
    });
  } catch (err) {
    return res.status(err.status || 502).json({
      ok: false,
      code: err.code,
      error: err.message || 'Failed to load event bus seat layout.',
    });
  }
});

app.post('/api/event-booking/seats/hold', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (!PROXY_CONFIGURED) {
    return res.status(503).json({ ok: false, error: 'Supabase connection is not configured.' });
  }

  const body = parseBodySafely(req.body);
  const eventId = typeof body.eventId === 'string' ? body.eventId.trim() : '';
  const eventBusId = typeof body.eventBusId === 'string' ? body.eventBusId.trim() : '';
  const holdToken = typeof body.holdToken === 'string' ? body.holdToken.trim() : '';
  const seatNumbers = Array.isArray(body.seatNumbers)
    ? [...new Set(body.seatNumbers.map((s) => String(s || '').trim().toUpperCase()).filter(Boolean))].sort()
    : [];
  const replace = Boolean(body.replace);

  if (!eventId || !eventBusId || holdToken.length < 8) {
    return res.status(400).json({ ok: false, error: 'Invalid seat hold request parameters.' });
  }
  if (seatNumbers.length > 2) {
    return res.status(400).json({ ok: false, error: 'Maximum 2 seats can be selected per person.' });
  }

  const clientIp = req.ip || 'unknown';
  if (!checkSlidingLimit(tokenRateWindows, `seat:${holdToken}`, 45, 30_000)) {
    return res.status(429).json({ ok: false, error: 'Too many rapid seat changes. Please wait a few seconds.' });
  }
  if (!checkSlidingLimit(ipRateWindows, `seat:${clientIp}`, 120, 60_000)) {
    return res.status(429).json({ ok: false, error: 'High seat booking traffic from your network. Please pause briefly.' });
  }

  try {
    const result = await supabaseRpc(
      'hold_event_seats',
      {
        p_event_id: eventId,
        p_event_bus_id: eventBusId,
        p_seat_numbers: seatNumbers,
        p_hold_token: holdToken,
        p_replace: replace,
      },
      req.headers.authorization || null
    );
    return res.status(result?.ok ? 200 : result?.conflict ? 409 : 400).json(result);
  } catch (err) {
    return res.status(err.status || 502).json({
      ok: false,
      error: err.message || 'Unable to hold seats at this moment.',
    });
  }
});

app.post('/api/event-booking/seats/release', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (!PROXY_CONFIGURED) {
    return res.status(503).json({ ok: false, error: 'Supabase connection is not configured.' });
  }

  const body = parseBodySafely(req.body);
  const eventBusId = typeof body.eventBusId === 'string' ? body.eventBusId.trim() : '';
  const holdToken = typeof body.holdToken === 'string' ? body.holdToken.trim() : '';
  const seatNumbers = Array.isArray(body.seatNumbers) ? body.seatNumbers.map((s) => String(s)) : null;

  if (!eventBusId || holdToken.length < 8) {
    return res.status(400).json({ ok: false, error: 'Invalid release request.' });
  }

  try {
    const result = await supabaseRpc(
      'release_event_seats',
      {
        p_event_bus_id: eventBusId,
        p_hold_token: holdToken,
        p_seat_numbers: seatNumbers,
      },
      req.headers.authorization || null
    );
    return res.json(result);
  } catch (err) {
    return res.status(err.status || 502).json({ ok: false, error: err.message || 'Failed to release seats.' });
  }
});

app.post('/api/event-booking/checkout/init', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (!PROXY_CONFIGURED) {
    return res.status(503).json({ ok: false, error: 'Supabase connection is not configured.' });
  }

  const body = parseBodySafely(req.body);
  const eventId = typeof body.eventId === 'string' ? body.eventId.trim() : '';
  const eventBusId = typeof body.eventBusId === 'string' ? body.eventBusId.trim() : '';
  const holdToken = typeof body.holdToken === 'string' ? body.holdToken.trim() : '';
  const seatNumbers = Array.isArray(body.seatNumbers)
    ? [...new Set(body.seatNumbers.map((s) => String(s || '').trim().toUpperCase()).filter(Boolean))].sort()
    : [];
  const customer = body.customer && typeof body.customer === 'object' ? body.customer : {};
  const provider = ['paystack', 'mpesa', 'instant_checkout'].includes(body.provider)
    ? body.provider
    : 'instant_checkout';
  const idempotencyKey =
    typeof body.idempotencyKey === 'string' && body.idempotencyKey.trim().length >= 8
      ? body.idempotencyKey.trim()
      : `idem_${crypto.randomUUID()}`;
  const paymentReference = `CA-PAY-${crypto.randomBytes(5).toString('hex').toUpperCase()}`;

  if (!eventId || !eventBusId || holdToken.length < 8 || seatNumbers.length === 0) {
    return res.status(400).json({ ok: false, error: 'Missing required booking checkout fields.' });
  }
  if (seatNumbers.length > 2) {
    return res.status(400).json({ ok: false, error: 'Maximum 2 seats can be booked per person.' });
  }

  try {
    const callerAuth = await validateCallerBearerToken(req.headers.authorization || null);
    if (callerAuth.supplied && !callerAuth.valid) {
      return res.status(401).json({
        ok: false,
        auth_expired: true,
        error: 'Your previous session expired. Please sign in again to complete your booking.',
      });
    }

    const prepared = await supabaseRpc(
      'prepare_event_booking_checkout',
      {
        p_event_id: eventId,
        p_event_bus_id: eventBusId,
        p_seat_numbers: seatNumbers,
        p_hold_token: holdToken,
        p_customer: {
          full_name: String(customer.full_name || '').trim(),
          email: String(customer.email || '').trim(),
          phone: String(customer.phone || '').trim(),
          notes: String(customer.notes || '').trim(),
        },
        p_provider: provider,
        p_payment_reference: paymentReference,
        p_idempotency_key: idempotencyKey,
      },
      callerAuth.authHeader
    );

    if (!prepared?.ok) {
      return res.status(prepared?.expired ? 409 : 400).json(prepared);
    }

    const expectedAmount = Number(prepared.expected_amount || 0);
    const currency = prepared.currency || 'KES';
    const ref = prepared.payment_reference;

    // Live Paystack initialization if key is configured
    if (provider === 'paystack' && isPaystackConfigured()) {
      const origin = `${req.protocol}://${req.get('host')}`;
      const psRes = await fetch('https://api.paystack.co/transaction/initialize', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${PAYSTACK_SECRET_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          email: String(customer.email || '').trim(),
          amount: Math.round(expectedAmount * 100),
          currency,
          reference: ref,
          callback_url: `${origin}/events?payment_ref=${encodeURIComponent(ref)}`,
          metadata: {
            booking_id: prepared.booking_id,
            booking_reference: prepared.booking_reference,
            event_id: eventId,
            event_bus_id: eventBusId,
            seat_numbers: seatNumbers,
          },
        }),
      });
      const psJson = await psRes.json().catch(() => ({}));
      if (!psRes.ok || !psJson?.status) {
        await supabaseRpc('fail_event_booking_payment', {
          p_payment_reference: ref,
          p_reason: psJson?.message || 'Paystack initialization failed',
          p_gateway_payload: psJson || {},
        }).catch(() => {});
        return res.status(502).json({
          ok: false,
          error: psJson?.message || 'Unable to initialize Paystack checkout.',
        });
      }
      return res.json({
        ...prepared,
        mode: 'paystack_live',
        authorization_url: psJson.data?.authorization_url,
        access_code: psJson.data?.access_code,
      });
    }

    // Live Safaricom Daraja M-Pesa STK Push if keys are configured
    if (provider === 'mpesa' && isMpesaConfigured()) {
      const auth = Buffer.from(`${MPESA_CONSUMER_KEY}:${MPESA_CONSUMER_SECRET}`).toString('base64');
      const tokenRes = await fetch(`${MPESA_BASE_URL}/oauth/v1/generate?grant_type=client_credentials`, {
        headers: { Authorization: `Basic ${auth}` },
      });
      const tokenJson = await tokenRes.json().catch(() => ({}));
      const accessToken = tokenJson?.access_token;
      if (!accessToken) {
        return res.status(502).json({ ok: false, error: 'Failed to authenticate M-Pesa Daraja API.' });
      }
      const timestamp = new Date()
        .toISOString()
        .replace(/[^0-9]/g, '')
        .slice(0, 14);
      const password = Buffer.from(`${MPESA_SHORTCODE}${MPESA_PASSKEY}${timestamp}`).toString('base64');
      const phone254 = normalizeKenyaPhone(customer.phone);
      const origin = `${req.protocol}://${req.get('host')}`;
      const stkRes = await fetch(`${MPESA_BASE_URL}/mpesa/stkpush/v1/processrequest`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          BusinessShortCode: MPESA_SHORTCODE,
          Password: password,
          Timestamp: timestamp,
          TransactionType: 'CustomerPayBillOnline',
          Amount: Math.max(1, Math.ceil(expectedAmount)),
          PartyA: phone254,
          PartyB: MPESA_SHORTCODE,
          PhoneNumber: phone254,
          CallBackURL: MPESA_CALLBACK_URL || `${origin}/api/event-booking/payment/webhook/mpesa`,
          AccountReference: prepared.booking_reference,
          TransactionDesc: `Tickets ${seatNumbers.join(',')}`.slice(0, 20),
        }),
      });
      const stkJson = await stkRes.json().catch(() => ({}));
      if (!stkRes.ok || stkJson?.ResponseCode !== '0') {
        return res.status(502).json({
          ok: false,
          error: stkJson?.errorMessage || stkJson?.ResponseDescription || 'Failed to send M-Pesa STK push.',
        });
      }
      return res.json({
        ...prepared,
        mode: 'mpesa_stk_live',
        checkout_request_id: stkJson.CheckoutRequestID,
        merchant_request_id: stkJson.MerchantRequestID,
        customer_message: stkJson.CustomerMessage,
      });
    }

    // Server-signed checkout session token for preview/instant verification (amount stays server-authoritative)
    const serverCheckoutSignature = signSandboxCheckoutToken(ref, expectedAmount, currency);
    return res.json({
      ...prepared,
      mode: 'server_verified_checkout',
      checkout_signature: serverCheckoutSignature,
    });
  } catch (err) {
    return res.status(err.status || 502).json({
      ok: false,
      error: err.message || 'Failed to initialize checkout.',
    });
  }
});

app.post('/api/event-booking/payment/verify', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (!PROXY_CONFIGURED) {
    return res.status(503).json({ ok: false, error: 'Supabase connection is not configured.' });
  }

  const body = parseBodySafely(req.body);
  const paymentReference = typeof body.paymentReference === 'string' ? body.paymentReference.trim() : '';
  const idempotencyKey =
    typeof body.idempotencyKey === 'string' && body.idempotencyKey.trim().length >= 8
      ? body.idempotencyKey.trim()
      : paymentReference;
  const provider = typeof body.provider === 'string' ? body.provider.trim() : 'instant_checkout';
  const checkoutSignature = typeof body.checkoutSignature === 'string' ? body.checkoutSignature.trim() : '';
  const simulateFailure = Boolean(body.simulateFailure);
  const allowGrace = Boolean(body.allowGrace);

  if (!paymentReference) {
    return res.status(400).json({ ok: false, error: 'Missing paymentReference.' });
  }

  try {
    if (simulateFailure) {
      const failRes = await supabaseRpc('fail_event_booking_payment', {
        p_payment_reference: paymentReference,
        p_reason: 'Customer cancelled or payment declined',
        p_gateway_payload: { simulated_failure: true },
      });
      return res.status(402).json({
        ok: false,
        payment_failed: true,
        released_count: failRes?.released_count ?? 0,
        error: 'Payment was declined or cancelled. Held seats have been released.',
      });
    }

    let verifiedPaidAmount = null;
    let gatewayPayload = {};

    if (provider === 'paystack' && isPaystackConfigured()) {
      const verifyRes = await fetch(
        `https://api.paystack.co/transaction/verify/${encodeURIComponent(paymentReference)}`,
        {
          headers: { Authorization: `Bearer ${PAYSTACK_SECRET_KEY}` },
        }
      );
      const verifyJson = await verifyRes.json().catch(() => ({}));
      const txData = verifyJson?.data;
      if (!verifyRes.ok || !verifyJson?.status || txData?.status !== 'success') {
        await supabaseRpc('fail_event_booking_payment', {
          p_payment_reference: paymentReference,
          p_reason: txData?.gateway_response || 'Paystack verification failed',
          p_gateway_payload: verifyJson || {},
        }).catch(() => {});
        return res.status(402).json({
          ok: false,
          payment_failed: true,
          error: txData?.gateway_response || 'Payment could not be verified with Paystack.',
        });
      }
      verifiedPaidAmount = Number(txData.amount || 0) / 100;
      gatewayPayload = txData;
    } else {
      // Server-signed sandbox checkout verification: look up authoritative expected_amount from DB / signature
      const expectedRows = SUPABASE_SERVICE_ROLE_KEY
        ? await fetch(
            `${SUPABASE_URL}/rest/v1/payment_transactions?select=expected_amount,currency,status&reference=eq.${encodeURIComponent(
              paymentReference
            )}&limit=1`,
            {
              headers: {
                apikey: SUPABASE_SERVICE_ROLE_KEY,
                Authorization: `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`,
                Accept: 'application/json',
              },
            }
          ).then((r) => (r.ok ? r.json() : []))
        : [];

      const expectedAmount =
        expectedRows?.[0]?.expected_amount !== undefined
          ? Number(expectedRows[0].expected_amount)
          : Number(body.expectedAmountHint || 0);
      const currency = expectedRows?.[0]?.currency || 'KES';
      const validSig =
        checkoutSignature &&
        checkoutSignature === signSandboxCheckoutToken(paymentReference, expectedAmount, currency);

      if (!validSig) {
        return res.status(403).json({
          ok: false,
          error: 'Invalid or missing server payment verification signature.',
        });
      }

      verifiedPaidAmount = expectedAmount;
      gatewayPayload = { mode: 'server_verified_checkout', verified_at: new Date().toISOString() };
    }

    const confirmRes = await supabaseRpc(
      'confirm_event_booking_payment',
      {
        p_payment_reference: paymentReference,
        p_idempotency_key: idempotencyKey,
        p_paid_amount: verifiedPaidAmount,
        p_provider: provider,
        p_gateway_payload: gatewayPayload,
        p_allow_grace: allowGrace,
      },
      req.headers.authorization || null
    );

    if (!confirmRes?.ok) {
      return res.status(confirmRes?.conflict ? 409 : 400).json(confirmRes);
    }

    // Add HMAC ticket signature & send email confirmation on first confirmation
    const enrichedTickets = Array.isArray(confirmRes.tickets)
      ? confirmRes.tickets.map((t) => ({
          ...t,
          hmac: signTicketCode(t.ticket_code, confirmRes.booking_id, t.seat_number),
        }))
      : [];

    if (!confirmRes.idempotent) {
      void sendBookingConfirmationEmail(confirmRes);
    }

    return res.json({
      ...confirmRes,
      tickets: enrichedTickets,
    });
  } catch (err) {
    return res.status(err.status || 502).json({
      ok: false,
      error: err.message || 'Payment verification failed.',
    });
  }
});

// Paystack Webhook (HMAC-SHA512 Verified + Idempotent)
app.post('/api/event-booking/payment/webhook/paystack', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (!isPaystackConfigured()) {
    return res.status(400).json({ error: 'Paystack not configured' });
  }
  const signature = req.headers['x-paystack-signature'];
  const raw = req.rawBody ? req.rawBody.toString('utf8') : JSON.stringify(req.body || {});
  const hash = crypto.createHmac('sha512', PAYSTACK_SECRET_KEY).update(raw).digest('hex');

  if (!signature || hash !== signature) {
    return res.status(401).json({ error: 'Invalid Paystack webhook signature' });
  }

  const event = req.body || {};
  const data = event.data || {};
  const ref = data.reference;
  if (!ref) return res.status(200).json({ received: true });

  if (event.event === 'charge.success') {
    const confirmRes = await supabaseRpc(
      'confirm_event_booking_payment',
      {
        p_payment_reference: ref,
        p_idempotency_key: `webhook:paystack:${ref}`,
        p_paid_amount: Number(data.amount || 0) / 100,
        p_provider: 'paystack',
        p_gateway_payload: data,
        p_allow_grace: true,
      },
      null,
      true
    ).catch(() => null);

    if (confirmRes?.ok && !confirmRes.idempotent) {
      void sendBookingConfirmationEmail(confirmRes);
    }
  } else if (event.event === 'charge.failed') {
    await supabaseRpc(
      'fail_event_booking_payment',
      {
        p_payment_reference: ref,
        p_reason: data.gateway_response || 'Paystack charge failed',
        p_gateway_payload: data,
      },
      null,
      true
    ).catch(() => {});
  }

  return res.status(200).json({ received: true });
});

// Safaricom M-Pesa Daraja Callback Webhook (Idempotent)
app.post('/api/event-booking/payment/webhook/mpesa', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const callback = req.body?.Body?.stkCallback;
  if (!callback) {
    return res.status(400).json({ ResultCode: 1, ResultDesc: 'Invalid STK callback payload' });
  }

  const ref = typeof req.query?.ref === 'string' ? req.query.ref : callback.MerchantRequestID;
  if (!ref) {
    return res.json({ ResultCode: 0, ResultDesc: 'Accepted' });
  }

  if (Number(callback.ResultCode) === 0) {
    const items = Array.isArray(callback.CallbackMetadata?.Item) ? callback.CallbackMetadata.Item : [];
    const amountItem = items.find((i) => i.Name === 'Amount');
    const paidAmount = Number(amountItem?.Value || 0);

    const confirmRes = await supabaseRpc(
      'confirm_event_booking_payment',
      {
        p_payment_reference: ref,
        p_idempotency_key: `webhook:mpesa:${callback.CheckoutRequestID || ref}`,
        p_paid_amount: paidAmount,
        p_provider: 'mpesa',
        p_gateway_payload: callback,
        p_allow_grace: true,
      },
      null,
      true
    ).catch(() => null);

    if (confirmRes?.ok && !confirmRes.idempotent) {
      void sendBookingConfirmationEmail(confirmRes);
    }
  } else {
    await supabaseRpc(
      'fail_event_booking_payment',
      {
        p_payment_reference: ref,
        p_reason: callback.ResultDesc || 'M-Pesa payment cancelled or failed',
        p_gateway_payload: callback,
      },
      null,
      true
    ).catch(() => {});
  }

  return res.json({ ResultCode: 0, ResultDesc: 'Accepted' });
});

// ============================================================================
// GENERAL TRIP & PRE-ASSIGNED EVENT COACH SEAT LOCKING API
// Ensures zero duplicate bookings across ALL trips, packages, and unconfigured events
// ============================================================================
const TRIP_SEAT_HOLD_TTL_MS = 10 * 60 * 1000;
const TRIP_LOCK_DIR = path.join(__dirname, '.data');
const TRIP_LOCK_FILE = path.join(TRIP_LOCK_DIR, 'trip-seat-locks.json');
const tripLockQueue = new Map();
let tripSeatStore = loadTripSeatStore();

function loadTripSeatStore() {
  try {
    if (fs.existsSync(TRIP_LOCK_FILE)) {
      const raw = fs.readFileSync(TRIP_LOCK_FILE, 'utf8');
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') return parsed;
    }
  } catch {
    // ignore corrupted/missing cache file and start clean
  }
  return {};
}

function persistTripSeatStore() {
  try {
    fs.mkdirSync(TRIP_LOCK_DIR, { recursive: true });
    const tmpFile = `${TRIP_LOCK_FILE}.${process.pid}.tmp`;
    fs.writeFileSync(tmpFile, JSON.stringify(tripSeatStore), 'utf8');
    fs.renameSync(tmpFile, TRIP_LOCK_FILE);
  } catch {
    // non-fatal if filesystem is read-only
  }
}

function withTripSeatLock(bucketKey, fn) {
  const prev = tripLockQueue.get(bucketKey) || Promise.resolve();
  const next = prev.then(fn, fn);
  tripLockQueue.set(
    bucketKey,
    next.finally(() => {
      if (tripLockQueue.get(bucketKey) === next) {
        tripLockQueue.delete(bucketKey);
      }
    })
  );
  return next;
}

function purgeExpiredTripHolds(bucketKey) {
  const bucket = tripSeatStore[bucketKey];
  if (!bucket) return false;
  const now = Date.now();
  let changed = false;
  for (const [seatNum, entry] of Object.entries(bucket)) {
    if (entry?.state === 'HELD' && entry.expiresAtMs && entry.expiresAtMs <= now) {
      delete bucket[seatNum];
      changed = true;
    }
  }
  return changed;
}

function serializeTripBucket(bucketKey, holdToken) {
  const bucket = tripSeatStore[bucketKey] || {};
  const seats = [];
  for (const [seatNum, entry] of Object.entries(bucket)) {
    if (!entry?.state) continue;
    const isMine = entry.state === 'HELD' && Boolean(holdToken) && entry.holdToken === holdToken;
    seats.push({
      seat_number: seatNum,
      state: isMine ? 'SELECTED' : entry.state,
      expires_at: entry.expiresAtMs ? new Date(entry.expiresAtMs).toISOString() : null,
      is_mine: isMine,
    });
  }
  return seats;
}

function isMissingTripRpc(err) {
  const msg = String(err?.message || '');
  return (
    err?.status === 404 ||
    err?.code === 'PGRST202' ||
    err?.code === '42883' ||
    err?.code === '42P01' ||
    msg.includes('Could not find the function') ||
    msg.includes('does not exist')
  );
}

function signTripRollbackToken(scopeKey, coachPreset, seats) {
  return crypto
    .createHmac('sha256', TICKET_SIGNING_SECRET)
    .update(`rollback:${scopeKey}:${coachPreset}:${seats.join(',')}`)
    .digest('hex')
    .slice(0, 32);
}

app.get('/api/trip-booking/seats', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const scopeKey = typeof req.query?.scopeKey === 'string' ? req.query.scopeKey.trim().slice(0, 180) : '';
  const coachPreset =
    typeof req.query?.coachPreset === 'string' && req.query.coachPreset.trim()
      ? req.query.coachPreset.trim().slice(0, 64)
      : '2+2_diagram_38';
  const holdToken = typeof req.query?.holdToken === 'string' ? req.query.holdToken.trim() : null;

  if (!scopeKey) {
    return res.status(400).json({ ok: false, error: 'Missing scopeKey parameter.' });
  }

  if (PROXY_CONFIGURED) {
    try {
      const rpcRes = await supabaseRpc(
        'get_trip_booking_seats',
        { p_scope_key: scopeKey, p_coach_preset: coachPreset, p_hold_token: holdToken },
        req.headers.authorization || null
      );
      return res.json(rpcRes);
    } catch (err) {
      if (!isMissingTripRpc(err)) {
        return res.status(err.status || 502).json({ ok: false, error: err.message || 'Failed to read seats.' });
      }
    }
  }

  const bucketKey = `${scopeKey}::${coachPreset}`;
  const seats = await withTripSeatLock(bucketKey, async () => {
    if (purgeExpiredTripHolds(bucketKey)) persistTripSeatStore();
    return serializeTripBucket(bucketKey, holdToken);
  });

  return res.json({
    ok: true,
    seat_states: seats,
    server_time: new Date().toISOString(),
  });
});

const MAX_SEATS_PER_PERSON = 2;

app.post('/api/trip-booking/seats/hold', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const body = parseBodySafely(req.body);
  const scopeKey = typeof body.scopeKey === 'string' ? body.scopeKey.trim().slice(0, 180) : '';
  const coachPreset =
    typeof body.coachPreset === 'string' && body.coachPreset.trim()
      ? body.coachPreset.trim().slice(0, 64)
      : '2+2_diagram_38';
  const holdToken = typeof body.holdToken === 'string' ? body.holdToken.trim() : '';
  const seatNumbers = Array.isArray(body.seatNumbers)
    ? [...new Set(body.seatNumbers.map((s) => String(s).trim().toUpperCase()).filter(Boolean))].sort()
    : [];
  const replace = body.replace !== false;

  if (!scopeKey || holdToken.length < 8) {
    return res.status(400).json({ ok: false, error: 'Invalid trip seat hold request.' });
  }
  if (seatNumbers.length > MAX_SEATS_PER_PERSON) {
    return res.status(400).json({
      ok: false,
      error: `Maximum ${MAX_SEATS_PER_PERSON} seats can be selected per person.`,
    });
  }

  const clientIp = req.ip || 'unknown';
  if (!checkSlidingLimit(ipRateWindows, `tripseat:${clientIp}`, 120, 60_000)) {
    return res.status(429).json({ ok: false, error: 'Too many rapid seat changes. Please wait a moment.' });
  }

  if (PROXY_CONFIGURED) {
    try {
      const rpcRes = await supabaseRpc(
        'hold_trip_seats',
        {
          p_scope_key: scopeKey,
          p_coach_preset: coachPreset,
          p_seat_numbers: seatNumbers,
          p_hold_token: holdToken,
          p_replace: replace,
        },
        req.headers.authorization || null
      );
      return res.status(rpcRes?.ok ? 200 : rpcRes?.conflict ? 409 : 400).json(rpcRes);
    } catch (err) {
      if (!isMissingTripRpc(err)) {
        return res.status(err.status || 502).json({ ok: false, error: err.message || 'Unable to hold seats.' });
      }
    }
  }

  const bucketKey = `${scopeKey}::${coachPreset}`;
  const result = await withTripSeatLock(bucketKey, async () => {
    purgeExpiredTripHolds(bucketKey);
    if (!tripSeatStore[bucketKey]) tripSeatStore[bucketKey] = {};
    const bucket = tripSeatStore[bucketKey];

    if (replace) {
      for (const [seatNum, entry] of Object.entries(bucket)) {
        if (entry?.state === 'HELD' && entry.holdToken === holdToken && !seatNumbers.includes(seatNum)) {
          delete bucket[seatNum];
        }
      }
    } else {
      const existingHeld = Object.entries(bucket)
        .filter(([, entry]) => entry?.state === 'HELD' && entry.holdToken === holdToken)
        .map(([seatNum]) => seatNum);
      const combinedCount = new Set([...existingHeld, ...seatNumbers]).size;
      if (combinedCount > MAX_SEATS_PER_PERSON) {
        return {
          ok: false,
          seat_states: serializeTripBucket(bucketKey, holdToken),
          error: `Maximum ${MAX_SEATS_PER_PERSON} seats can be selected per person.`,
        };
      }
    }

    if (seatNumbers.length === 0) {
      persistTripSeatStore();
      return { ok: true, held_seats: [], expires_at: null, seat_states: serializeTripBucket(bucketKey, holdToken) };
    }

    const conflicts = [];
    for (const seat of seatNumbers) {
      const existing = bucket[seat];
      if (!existing) continue;
      if (existing.state === 'BOOKED' || existing.state === 'UNAVAILABLE') {
        conflicts.push(seat);
      } else if (existing.state === 'HELD' && existing.holdToken !== holdToken) {
        conflicts.push(seat);
      }
    }

    if (conflicts.length > 0) {
      persistTripSeatStore();
      return {
        ok: false,
        conflict: true,
        conflicted_seats: conflicts,
        seat_states: serializeTripBucket(bucketKey, holdToken),
        error: `Seat(s) ${conflicts.join(', ')} are already booked or held by another traveler.`,
      };
    }

    const expiresAtMs = Date.now() + TRIP_SEAT_HOLD_TTL_MS;
    for (const seat of seatNumbers) {
      bucket[seat] = { state: 'HELD', holdToken, expiresAtMs };
    }
    persistTripSeatStore();
    return {
      ok: true,
      held_seats: seatNumbers,
      expires_at: new Date(expiresAtMs).toISOString(),
      seat_states: serializeTripBucket(bucketKey, holdToken),
    };
  });

  return res.status(result.ok ? 200 : result.conflict ? 409 : 400).json(result);
});

app.post('/api/trip-booking/seats/release', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const body = parseBodySafely(req.body);
  const scopeKey = typeof body.scopeKey === 'string' ? body.scopeKey.trim().slice(0, 180) : '';
  const coachPreset =
    typeof body.coachPreset === 'string' && body.coachPreset.trim()
      ? body.coachPreset.trim().slice(0, 64)
      : '2+2_diagram_38';
  const holdToken = typeof body.holdToken === 'string' ? body.holdToken.trim() : '';
  const seatNumbers = Array.isArray(body.seatNumbers)
    ? body.seatNumbers.map((s) => String(s).trim().toUpperCase()).filter(Boolean)
    : null;

  if (!scopeKey || holdToken.length < 8) {
    return res.status(400).json({ ok: false, error: 'Invalid release request.' });
  }

  if (PROXY_CONFIGURED) {
    try {
      const rpcRes = await supabaseRpc(
        'release_trip_seats',
        {
          p_scope_key: scopeKey,
          p_coach_preset: coachPreset,
          p_hold_token: holdToken,
          p_seat_numbers: seatNumbers,
        },
        req.headers.authorization || null
      );
      return res.json(rpcRes);
    } catch (err) {
      if (!isMissingTripRpc(err)) {
        return res.status(err.status || 502).json({ ok: false, error: err.message || 'Release failed.' });
      }
    }
  }

  const bucketKey = `${scopeKey}::${coachPreset}`;
  const released = await withTripSeatLock(bucketKey, async () => {
    const bucket = tripSeatStore[bucketKey];
    if (!bucket) return 0;
    let count = 0;
    for (const [seatNum, entry] of Object.entries(bucket)) {
      if (
        entry?.state === 'HELD' &&
        entry.holdToken === holdToken &&
        (!seatNumbers || seatNumbers.includes(seatNum))
      ) {
        delete bucket[seatNum];
        count += 1;
      }
    }
    if (count > 0) persistTripSeatStore();
    return count;
  });

  return res.json({ ok: true, released_count: released });
});

app.post('/api/trip-booking/seats/confirm', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const body = parseBodySafely(req.body);
  const scopeKey = typeof body.scopeKey === 'string' ? body.scopeKey.trim().slice(0, 180) : '';
  const coachPreset =
    typeof body.coachPreset === 'string' && body.coachPreset.trim()
      ? body.coachPreset.trim().slice(0, 64)
      : '2+2_diagram_38';
  const holdToken = typeof body.holdToken === 'string' ? body.holdToken.trim() : '';
  const seatNumbers = Array.isArray(body.seatNumbers)
    ? [...new Set(body.seatNumbers.map((s) => String(s).trim().toUpperCase()).filter(Boolean))].sort()
    : [];
  const customer = body.customer && typeof body.customer === 'object' ? body.customer : {};

  if (!scopeKey || holdToken.length < 8 || seatNumbers.length === 0) {
    return res.status(400).json({ ok: false, error: 'Missing required seat confirmation fields.' });
  }
  if (seatNumbers.length > MAX_SEATS_PER_PERSON) {
    return res.status(400).json({
      ok: false,
      error: `Maximum ${MAX_SEATS_PER_PERSON} seats can be booked per person.`,
    });
  }

  let confirmedUserId = null;
  if (PROXY_CONFIGURED) {
    try {
      const callerAuth = await validateCallerBearerToken(req.headers.authorization || null);
      if (callerAuth.supplied && !callerAuth.valid) {
        return res.status(401).json({
          ok: false,
          auth_expired: true,
          error: 'Your previous session expired. Please sign in again to complete your booking.',
        });
      }
      confirmedUserId = callerAuth.user?.id || null;

      const rpcRes = await supabaseRpc(
        'confirm_trip_seats',
        {
          p_scope_key: scopeKey,
          p_coach_preset: coachPreset,
          p_seat_numbers: seatNumbers,
          p_hold_token: holdToken,
        },
        callerAuth.authHeader
      );
      if (!rpcRes?.ok) {
        return res.status(rpcRes?.conflict ? 409 : 400).json(rpcRes);
      }
      return res.json({
        ...rpcRes,
        rollback_token: signTripRollbackToken(scopeKey, coachPreset, seatNumbers),
      });
    } catch (err) {
      if (!isMissingTripRpc(err)) {
        return res.status(err.status || 502).json({ ok: false, error: err.message || 'Seat confirmation failed.' });
      }
    }
  }

  const bucketKey = `${scopeKey}::${coachPreset}`;
  const result = await withTripSeatLock(bucketKey, async () => {
    purgeExpiredTripHolds(bucketKey);
    if (!tripSeatStore[bucketKey]) tripSeatStore[bucketKey] = {};
    const bucket = tripSeatStore[bucketKey];

    const conflicts = [];
    for (const seat of seatNumbers) {
      const existing = bucket[seat];
      if (!existing) continue;
      if (existing.state === 'BOOKED' || existing.state === 'UNAVAILABLE') {
        conflicts.push(seat);
      } else if (existing.state === 'HELD' && existing.holdToken !== holdToken) {
        conflicts.push(seat);
      }
    }

    if (conflicts.length > 0) {
      persistTripSeatStore();
      return {
        ok: false,
        conflict: true,
        conflicted_seats: conflicts,
        seat_states: serializeTripBucket(bucketKey, holdToken),
        error: `Seat(s) ${conflicts.join(', ')} were already booked by another user. Please choose different seats.`,
      };
    }

    const bookedAt = new Date().toISOString();
    const passengerName = typeof customer.full_name === 'string' ? customer.full_name.trim().slice(0, 120) : null;
    const passengerEmail = typeof customer.email === 'string' ? customer.email.trim().slice(0, 160) : null;
    const passengerPhone = typeof customer.phone === 'string' ? customer.phone.trim().slice(0, 40) : null;
    for (const seat of seatNumbers) {
      bucket[seat] = {
        state: 'BOOKED',
        holdToken: null,
        expiresAtMs: null,
        bookedAt,
        userId: confirmedUserId,
        passengerName: passengerName || null,
        passengerEmail: passengerEmail || null,
        passengerPhone: passengerPhone || null,
      };
    }
    persistTripSeatStore();

    return {
      ok: true,
      booked_seats: seatNumbers,
      rollback_token: signTripRollbackToken(scopeKey, coachPreset, seatNumbers),
      seat_states: serializeTripBucket(bucketKey, holdToken),
    };
  });

  return res.status(result.ok ? 200 : result.conflict ? 409 : 400).json(result);
});

app.post('/api/trip-booking/seats/rollback', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const body = parseBodySafely(req.body);
  const scopeKey = typeof body.scopeKey === 'string' ? body.scopeKey.trim().slice(0, 180) : '';
  const coachPreset =
    typeof body.coachPreset === 'string' && body.coachPreset.trim()
      ? body.coachPreset.trim().slice(0, 64)
      : '2+2_diagram_38';
  const seatNumbers = Array.isArray(body.seatNumbers)
    ? [...new Set(body.seatNumbers.map((s) => String(s).trim().toUpperCase()).filter(Boolean))].sort()
    : [];
  const holdToken = typeof body.holdToken === 'string' ? body.holdToken.trim() : '';
  const rollbackToken = typeof body.rollbackToken === 'string' ? body.rollbackToken.trim() : '';

  const expectedToken = signTripRollbackToken(scopeKey, coachPreset, seatNumbers);
  if (!scopeKey || seatNumbers.length === 0 || rollbackToken !== expectedToken) {
    return res.status(403).json({ ok: false, error: 'Invalid rollback token.' });
  }

  if (PROXY_CONFIGURED && holdToken.length >= 8) {
    try {
      const rpcRes = await supabaseRpc(
        'rollback_trip_seats',
        {
          p_scope_key: scopeKey,
          p_coach_preset: coachPreset,
          p_seat_numbers: seatNumbers,
          p_hold_token: holdToken,
        },
        req.headers.authorization || null
      );
      if (rpcRes?.ok) {
        return res.json(rpcRes);
      }
    } catch (err) {
      if (!isMissingTripRpc(err)) {
        return res.status(err.status || 502).json({ ok: false, error: err.message || 'Seat rollback failed.' });
      }
    }
  }

  const bucketKey = `${scopeKey}::${coachPreset}`;
  await withTripSeatLock(bucketKey, async () => {
    const bucket = tripSeatStore[bucketKey];
    if (!bucket) return;
    for (const seat of seatNumbers) {
      if (bucket[seat]?.state === 'BOOKED') {
        delete bucket[seat];
      }
    }
    if (Object.keys(bucket).length === 0) {
      delete tripSeatStore[bucketKey];
    }
    persistTripSeatStore();
  });

  return res.json({ ok: true });
});

// ============================================================================
// ADMIN SEAT INSPECTION & UNCONFIRMED PAYMENT SEAT RELEASE ENDPOINTS
// Strictly verified against Supabase Auth + profiles.role
// ============================================================================
const ADMIN_BOOKING_ROLES = new Set(['Super Admin', 'Admin', 'Bookings Manager', 'Customer Support']);

async function requireAdminCaller(req, res) {
  const authHeader = req.headers.authorization;
  if (typeof authHeader !== 'string' || !authHeader.startsWith('Bearer ') || authHeader.length >= 4096) {
    res.status(401).json({ ok: false, error: 'Authentication required.' });
    return null;
  }
  const token = authHeader.slice(7).trim();
  if (!token || token === SUPABASE_ANON_KEY) {
    res.status(401).json({ ok: false, error: 'Valid user session required.' });
    return null;
  }
  if (!PROXY_CONFIGURED) {
    res.status(503).json({ ok: false, error: 'Supabase connection is not configured.' });
    return null;
  }

  try {
    const userRes = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
      headers: {
        apikey: SUPABASE_ANON_KEY,
        Authorization: `Bearer ${token}`,
        Accept: 'application/json',
      },
    });
    if (!userRes.ok) {
      res.status(401).json({ ok: false, error: 'Session expired or invalid. Please sign in again.' });
      return null;
    }
    const user = await userRes.json().catch(() => null);
    if (!user?.id) {
      res.status(401).json({ ok: false, error: 'Invalid user session.' });
      return null;
    }

    const profileRes = await fetch(
      `${SUPABASE_URL}/rest/v1/profiles?select=role&id=eq.${encodeURIComponent(user.id)}&limit=1`,
      {
        headers: {
          apikey: SUPABASE_ANON_KEY,
          Authorization: `Bearer ${token}`,
          Accept: 'application/json',
        },
      }
    );
    const profiles = profileRes.ok ? await profileRes.json().catch(() => []) : [];
    const role = profiles?.[0]?.role;
    if (!ADMIN_BOOKING_ROLES.has(role)) {
      res.status(403).json({ ok: false, error: 'Administrator privileges required.' });
      return null;
    }

    return { user, role, authHeader: `Bearer ${token}` };
  } catch {
    res.status(502).json({ ok: false, error: 'Failed to verify administrator permissions.' });
    return null;
  }
}

async function supabaseAdminRest(relativePath, method, authHeader, bodyPayload = undefined) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/${relativePath}`, {
      method,
      headers: {
        apikey: SUPABASE_ANON_KEY,
        Authorization: authHeader,
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Prefer: 'return=representation',
      },
      body: bodyPayload !== undefined ? JSON.stringify(bodyPayload) : undefined,
      signal: controller.signal,
    });
    const text = await res.text();
    let parsed = null;
    try {
      parsed = text ? JSON.parse(text) : null;
    } catch {
      parsed = null;
    }
    if (!res.ok) {
      const err = new Error(parsed?.message || `Supabase REST ${method} failed (${res.status})`);
      err.status = res.status;
      err.code = parsed?.code;
      throw err;
    }
    return parsed;
  } finally {
    clearTimeout(timeout);
  }
}

function readTripStoreSeats(scopeKey, coachPreset) {
  const bucketKey = `${scopeKey}::${coachPreset}`;
  purgeExpiredTripHolds(bucketKey);
  const bucket = tripSeatStore[bucketKey] || {};
  const seats = [];
  for (const [seatNum, entry] of Object.entries(bucket)) {
    if (!entry?.state) continue;
    seats.push({
      scope_key: scopeKey,
      coach_preset: coachPreset,
      seat_number: seatNum,
      state: entry.state,
      expires_at: entry.expiresAtMs ? new Date(entry.expiresAtMs).toISOString() : null,
      created_at: entry.bookedAt || null,
      user_id: entry.userId || null,
      passenger_name: entry.passengerName || null,
      passenger_email: entry.passengerEmail || null,
      passenger_phone: entry.passengerPhone || null,
    });
  }
  return seats;
}

app.get('/api/admin/trip-seats', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const admin = await requireAdminCaller(req, res);
  if (!admin) return;

  const scopeKey = typeof req.query?.scopeKey === 'string' ? req.query.scopeKey.trim().slice(0, 180) : '';
  const coachPreset =
    typeof req.query?.coachPreset === 'string' && req.query.coachPreset.trim()
      ? req.query.coachPreset.trim().slice(0, 64)
      : '2+1_vip';

  if (!scopeKey) {
    return res.status(400).json({ ok: false, error: 'Missing scopeKey parameter.' });
  }

  let dbSeats = null;
  try {
    const rpcRes = await supabaseRpc(
      'admin_get_trip_seat_reservations',
      { p_scope_key: scopeKey, p_coach_preset: coachPreset },
      admin.authHeader
    );
    if (rpcRes?.ok && Array.isArray(rpcRes.seats)) {
      dbSeats = rpcRes.seats;
    }
  } catch (err) {
    if (isMissingTripRpc(err)) {
      try {
        const restRows = await supabaseAdminRest(
          `trip_seat_reservations?select=id,scope_key,coach_preset,seat_number,state,booking_id,user_id,expires_at,created_at&scope_key=eq.${encodeURIComponent(
            scopeKey
          )}&coach_preset=eq.${encodeURIComponent(coachPreset)}&order=seat_number.asc`,
          'GET',
          admin.authHeader
        );
        if (Array.isArray(restRows)) {
          const now = Date.now();
          dbSeats = restRows.filter(
            (r) => !(r.state === 'HELD' && r.expires_at && new Date(r.expires_at).getTime() <= now)
          );
        }
      } catch (restErr) {
        if (!isMissingTripRpc(restErr)) {
          return res.status(restErr.status || 502).json({ ok: false, error: restErr.message });
        }
      }
    } else {
      return res.status(err.status || 502).json({ ok: false, error: err.message || 'Failed to load seats.' });
    }
  }

  const localSeats = await withTripSeatLock(`${scopeKey}::${coachPreset}`, async () => {
    const seats = readTripStoreSeats(scopeKey, coachPreset);
    persistTripSeatStore();
    return seats;
  });

  // Merge DB seats (authoritative when present) with local fallback store entries
  const mergedMap = new Map();
  for (const s of localSeats) {
    mergedMap.set(String(s.seat_number).toUpperCase(), s);
  }
  if (Array.isArray(dbSeats)) {
    for (const s of dbSeats) {
      const k = String(s.seat_number).toUpperCase();
      const prev = mergedMap.get(k) || {};
      mergedMap.set(k, { ...prev, ...s, seat_number: k });
    }
  }

  return res.json({
    ok: true,
    seats: Array.from(mergedMap.values()).sort((a, b) => a.seat_number.localeCompare(b.seat_number)),
  });
});

app.post('/api/admin/trip-seats/manage', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const admin = await requireAdminCaller(req, res);
  if (!admin) return;

  const body = parseBodySafely(req.body);
  const scopeKey = typeof body.scopeKey === 'string' ? body.scopeKey.trim().slice(0, 180) : '';
  const coachPreset =
    typeof body.coachPreset === 'string' && body.coachPreset.trim()
      ? body.coachPreset.trim().slice(0, 64)
      : '2+1_vip';
  const action = typeof body.action === 'string' ? body.action.trim().toLowerCase() : '';
  const reason = typeof body.reason === 'string' ? body.reason.trim().slice(0, 240) : '';
  const seatNumbers = Array.isArray(body.seatNumbers)
    ? [...new Set(body.seatNumbers.map((s) => String(s).trim().toUpperCase()).filter(Boolean))]
    : typeof body.seatNumber === 'string' && body.seatNumber.trim()
    ? [body.seatNumber.trim().toUpperCase()]
    : [];

  if (!scopeKey || seatNumbers.length === 0 || !['release', 'block', 'reserve'].includes(action)) {
    return res.status(400).json({ ok: false, error: 'Invalid scopeKey, seatNumbers, or action.' });
  }

  if (action !== 'release' && !['Super Admin', 'Admin', 'Bookings Manager'].includes(admin.role)) {
    return res.status(403).json({ ok: false, error: 'Insufficient privileges to block or reserve seats.' });
  }

  // Always update local fallback store immediately so local cache cannot block released seats
  const bucketKey = `${scopeKey}::${coachPreset}`;
  await withTripSeatLock(bucketKey, async () => {
    if (!tripSeatStore[bucketKey]) tripSeatStore[bucketKey] = {};
    const bucket = tripSeatStore[bucketKey];
    for (const seat of seatNumbers) {
      if (action === 'release') {
        delete bucket[seat];
      } else if (action === 'block') {
        bucket[seat] = { state: 'UNAVAILABLE', holdToken: null, expiresAtMs: null, adminNote: reason || 'Blocked by admin' };
      } else if (action === 'reserve') {
        bucket[seat] = {
          state: 'BOOKED',
          holdToken: null,
          expiresAtMs: null,
          bookedAt: new Date().toISOString(),
          adminNote: reason || 'Manual admin reservation',
        };
      }
    }
    if (Object.keys(bucket).length === 0) {
      delete tripSeatStore[bucketKey];
    }
    persistTripSeatStore();
  });

  // Propagate to Supabase if configured
  for (const seat of seatNumbers) {
    try {
      await supabaseRpc(
        'admin_manage_trip_seat',
        {
          p_scope_key: scopeKey,
          p_coach_preset: coachPreset,
          p_seat_number: seat,
          p_action: action,
          p_reason: reason || null,
        },
        admin.authHeader
      );
    } catch (err) {
      if (isMissingTripRpc(err)) {
        try {
          if (action === 'release') {
            await supabaseAdminRest(
              `trip_seat_reservations?scope_key=eq.${encodeURIComponent(scopeKey)}&coach_preset=eq.${encodeURIComponent(
                coachPreset
              )}&seat_number=eq.${encodeURIComponent(seat)}`,
              'DELETE',
              admin.authHeader
            );
          } else {
            const targetState = action === 'block' ? 'UNAVAILABLE' : 'BOOKED';
            await supabaseAdminRest(
              `trip_seat_reservations?scope_key=eq.${encodeURIComponent(scopeKey)}&coach_preset=eq.${encodeURIComponent(
                coachPreset
              )}&seat_number=eq.${encodeURIComponent(seat)}`,
              'DELETE',
              admin.authHeader
            ).catch(() => {});
            await supabaseAdminRest('trip_seat_reservations', 'POST', admin.authHeader, {
              scope_key: scopeKey,
              coach_preset: coachPreset,
              seat_number: seat,
              state: targetState,
              user_id: admin.user.id,
              hold_token: null,
              expires_at: null,
            });
          }
        } catch (restErr) {
          if (!isMissingTripRpc(restErr)) {
            return res.status(restErr.status || 502).json({ ok: false, error: restErr.message });
          }
        }
      } else {
        return res.status(err.status || 502).json({ ok: false, error: err.message || 'Failed to update seat.' });
      }
    }
  }

  return res.json({
    ok: true,
    action,
    seat_numbers: seatNumbers,
    new_state: action === 'release' ? 'AVAILABLE' : action === 'block' ? 'UNAVAILABLE' : 'BOOKED',
  });
});

app.post('/api/admin/bookings/release-seats', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const admin = await requireAdminCaller(req, res);
  if (!admin) return;

  const body = parseBodySafely(req.body);
  const bookingId = typeof body.bookingId === 'string' ? body.bookingId.trim() : '';
  const eventBusId = typeof body.eventBusId === 'string' ? body.eventBusId.trim() : '';
  const eventId = typeof body.eventId === 'string' ? body.eventId.trim() : '';
  const cancelBooking = body.cancelBooking !== false;
  const reason = typeof body.reason === 'string' ? body.reason.trim().slice(0, 240) : 'Admin released unconfirmed seats';
  const seatNumbers = Array.isArray(body.seatNumbers)
    ? [...new Set(body.seatNumbers.map((s) => String(s).trim().toUpperCase()).filter(Boolean))]
    : [];
  const scopeKeys = Array.isArray(body.scopeKeys)
    ? [...new Set(body.scopeKeys.map((s) => String(s).trim()).filter(Boolean))]
    : [];
  const coachPresets = Array.isArray(body.coachPresets) && body.coachPresets.length > 0
    ? [...new Set(body.coachPresets.map((s) => String(s).trim()).filter(Boolean))]
    : ['2+1_vip', '2+2_diagram_38'];

  let releasedLocal = 0;

  // 1. Always release matching seats in local fallback tripSeatStore
  for (const scopeKey of scopeKeys) {
    for (const preset of coachPresets) {
      const bucketKey = `${scopeKey}::${preset}`;
      releasedLocal += await withTripSeatLock(bucketKey, async () => {
        const bucket = tripSeatStore[bucketKey];
        if (!bucket) return 0;
        let count = 0;
        const targets = seatNumbers.length > 0 ? seatNumbers : Object.keys(bucket);
        for (const seat of targets) {
          if (bucket[seat]) {
            delete bucket[seat];
            count += 1;
          }
        }
        if (Object.keys(bucket).length === 0) {
          delete tripSeatStore[bucketKey];
        }
        if (count > 0) persistTripSeatStore();
        return count;
      });
    }
  }

  // 2. Execute atomic Supabase RPC if available, else direct admin REST fallbacks
  let dbResult = null;
  if (bookingId) {
    try {
      dbResult = await supabaseRpc(
        'admin_release_booking_seats',
        {
          p_booking_id: bookingId,
          p_seat_numbers: seatNumbers.length > 0 ? seatNumbers : null,
          p_cancel_booking: cancelBooking,
          p_reason: reason,
        },
        admin.authHeader
      );
    } catch (err) {
      if (!isMissingTripRpc(err)) {
        return res.status(err.status || 502).json({ ok: false, error: err.message || 'Failed to release seats.' });
      }
      // Fallback: release event_seat_reservations / trip_seat_reservations / event_tickets directly via admin REST
      if (eventBusId && eventId && seatNumbers.length > 0) {
        for (const seat of seatNumbers) {
          await supabaseRpc(
            'admin_manage_event_seat',
            {
              p_event_id: eventId,
              p_event_bus_id: eventBusId,
              p_seat_number: seat,
              p_action: 'release',
              p_reason: reason,
            },
            admin.authHeader
          ).catch(() => {});
        }
      }
      if (seatNumbers.length > 0) {
        const seatFilter = seatNumbers.map((s) => encodeURIComponent(s)).join(',');
        await supabaseAdminRest(
          `event_seat_reservations?booking_id=eq.${encodeURIComponent(bookingId)}&seat_number=in.(${seatFilter})`,
          'DELETE',
          admin.authHeader
        ).catch(() => {});
        await supabaseAdminRest(
          `trip_seat_reservations?booking_id=eq.${encodeURIComponent(bookingId)}&seat_number=in.(${seatFilter})`,
          'DELETE',
          admin.authHeader
        ).catch(() => {});
        await supabaseAdminRest(
          `event_tickets?booking_id=eq.${encodeURIComponent(bookingId)}&seat_number=in.(${seatFilter})`,
          'PATCH',
          admin.authHeader,
          { status: 'cancelled' }
        ).catch(() => {});
      } else {
        await supabaseAdminRest(
          `event_seat_reservations?booking_id=eq.${encodeURIComponent(bookingId)}`,
          'DELETE',
          admin.authHeader
        ).catch(() => {});
        await supabaseAdminRest(
          `trip_seat_reservations?booking_id=eq.${encodeURIComponent(bookingId)}`,
          'DELETE',
          admin.authHeader
        ).catch(() => {});
        await supabaseAdminRest(
          `event_tickets?booking_id=eq.${encodeURIComponent(bookingId)}`,
          'PATCH',
          admin.authHeader,
          { status: 'cancelled' }
        ).catch(() => {});
      }
      for (const scopeKey of scopeKeys) {
        for (const seat of seatNumbers) {
          await supabaseAdminRest(
            `trip_seat_reservations?scope_key=eq.${encodeURIComponent(scopeKey)}&seat_number=eq.${encodeURIComponent(seat)}`,
            'DELETE',
            admin.authHeader
          ).catch(() => {});
        }
      }
    }
  } else {
    for (const scopeKey of scopeKeys) {
      for (const preset of coachPresets) {
        for (const seat of seatNumbers) {
          await supabaseRpc(
            'admin_manage_trip_seat',
            {
              p_scope_key: scopeKey,
              p_coach_preset: preset,
              p_seat_number: seat,
              p_action: 'release',
              p_reason: reason,
            },
            admin.authHeader
          ).catch(() => {});
        }
      }
    }
  }

  return res.json({
    ok: true,
    released_local: releasedLocal,
    db: dbResult,
  });
});

// ============================================================================
// EXISTING PUBLIC CMS & VOTING API ENDPOINTS
// ============================================================================

// Cached public poll definitions (30s micro-cache)
app.get('/api/public/polls', async (_req, res) => {
  if (!PROXY_CONFIGURED) {
    return res.status(503).json({ error: 'Proxy not configured' });
  }
  try {
    const { data, cacheHit } = await fetchWithSingleFlight('polls', 30_000, async () => {
      const rows = await supabaseRestGet('categories?select=description&slug=eq.homepage-culture-polls&limit=1');
      const desc = rows?.[0]?.description;
      if (!desc) return [];
      try {
        const parsed = JSON.parse(desc);
        return Array.isArray(parsed) ? parsed : [];
      } catch {
        return [];
      }
    });
    res.setHeader('Cache-Control', 'public, max-age=15, s-maxage=30, stale-while-revalidate=30');
    res.setHeader('X-Cache', cacheHit ? 'HIT' : 'MISS');
    return res.json({ polls: data });
  } catch (err) {
    return res.status(err.status || 502).json({ error: 'Failed to load polls' });
  }
});

// Cached lightweight aggregated tallies (2s server micro-cache; zero raw voter data)
app.get('/api/public/tallies', async (_req, res) => {
  if (!PROXY_CONFIGURED) {
    return res.status(503).json({ error: 'Proxy not configured' });
  }
  try {
    const { data, cacheHit } = await fetchWithSingleFlight('tallies', 2_000, async () => {
      return await supabaseRestGet('culture_poll_tallies?select=poll_id,option_id,vote_count');
    });
    res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=2, must-revalidate');
    res.setHeader('X-Cache', cacheHit ? 'HIT' : 'MISS');
    return res.json({ tallies: Array.isArray(data) ? data : [] });
  } catch (err) {
    return res.status(err.status || 502).json({ error: 'Failed to load tallies' });
  }
});

// Cached read-only public CMS endpoints (60s micro-cache)
app.get('/api/public/cms/:resource', async (req, res) => {
  if (!PROXY_CONFIGURED) {
    return res.status(503).json({ error: 'Proxy not configured' });
  }
  const resource = req.params.resource;
  const queryPath = CMS_RESOURCE_QUERIES[resource];
  if (!queryPath) {
    return res.status(404).json({ error: 'Unknown resource' });
  }
  try {
    const { data, cacheHit } = await fetchWithSingleFlight(`cms:${resource}`, 60_000, async () => {
      return await supabaseRestGet(queryPath);
    });
    res.setHeader('Cache-Control', 'public, max-age=30, s-maxage=60, stale-while-revalidate=120');
    res.setHeader('X-Cache', cacheHit ? 'HIT' : 'MISS');
    return res.json({ data });
  } catch (err) {
    return res.status(err.status || 502).json({ error: 'Failed to load resource' });
  }
});

// NEVER cached vote submission endpoint with rate limiting + atomic Postgres RPC forwarding
app.post('/api/public/vote', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (!PROXY_CONFIGURED) {
    return res.status(503).json({ error: 'Proxy not configured' });
  }

  const pollId = typeof req.body?.pollId === 'string' ? req.body.pollId.trim() : '';
  const optionId = typeof req.body?.optionId === 'string' ? req.body.optionId.trim() : '';
  const voterToken = typeof req.body?.voterToken === 'string' ? req.body.voterToken.trim() : '';

  if (!pollId || !optionId || voterToken.length < 8 || voterToken.length > 128) {
    return res.status(400).json({ ok: false, error: 'Invalid vote request parameters.' });
  }

  const clientIp = req.ip || 'unknown';
  if (!checkSlidingLimit(tokenRateWindows, voterToken, 8, 30_000)) {
    return res.status(429).json({
      ok: false,
      rateLimited: true,
      error: 'Too many voting attempts from your session. Please wait a few seconds and try again.',
    });
  }
  if (!checkSlidingLimit(ipRateWindows, clientIp, 30, 60_000)) {
    return res.status(429).json({
      ok: false,
      rateLimited: true,
      error: 'High voting traffic from your network right now. Please wait a moment and retry.',
    });
  }

  const authHeader = req.headers.authorization;
  const bearerHeader =
    typeof authHeader === 'string' && authHeader.startsWith('Bearer ') && authHeader.length < 4096
      ? authHeader
      : `Bearer ${SUPABASE_ANON_KEY}`;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  try {
    const rpcRes = await fetch(`${SUPABASE_URL}/rest/v1/rpc/cast_culture_vote`, {
      method: 'POST',
      headers: {
        apikey: SUPABASE_ANON_KEY,
        Authorization: bearerHeader,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        p_poll_id: pollId,
        p_option_id: optionId,
        p_voter_token: voterToken,
      }),
      signal: controller.signal,
    });

    if (!rpcRes.ok) {
      return res.status(rpcRes.status >= 500 ? 502 : rpcRes.status).json({
        ok: false,
        error: 'Unable to record vote right now. Please retry.',
      });
    }

    const result = await rpcRes.json();

    if (result?.ok) {
      responseCache.delete('tallies');
    }

    return res.json(result);
  } catch {
    return res.status(504).json({
      ok: false,
      error: 'Vote request timed out under load. Please tap again to retry.',
    });
  } finally {
    clearTimeout(timeout);
  }
});

// Admin-authenticated cache invalidation when polls or CMS records are updated
app.post('/api/public/cache/invalidate', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (!PROXY_CONFIGURED) {
    return res.status(200).json({ ok: true, skipped: true });
  }

  const authHeader = req.headers.authorization;
  if (typeof authHeader !== 'string' || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Authentication required' });
  }

  try {
    const userRes = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
      headers: {
        apikey: SUPABASE_ANON_KEY,
        Authorization: authHeader,
      },
    });
    if (!userRes.ok) {
      return res.status(401).json({ error: 'Invalid session' });
    }
    const user = await userRes.json();
    if (!user?.id) {
      return res.status(401).json({ error: 'Invalid session' });
    }

    const profileRes = await fetch(
      `${SUPABASE_URL}/rest/v1/profiles?select=role&id=eq.${encodeURIComponent(user.id)}&limit=1`,
      {
        headers: {
          apikey: SUPABASE_ANON_KEY,
          Authorization: authHeader,
          Accept: 'application/json',
        },
      }
    );
    const profiles = profileRes.ok ? await profileRes.json() : [];
    const role = profiles?.[0]?.role;
    const allowedRoles = new Set(['Super Admin', 'Admin', 'Editor', 'Content Manager', 'Marketing Manager']);
    if (!allowedRoles.has(role)) {
      return res.status(403).json({ error: 'Admin privileges required' });
    }

    const targets = Array.isArray(req.body?.targets) ? req.body.targets : ['polls', 'tallies'];
    for (const target of targets) {
      if (target === 'polls') responseCache.delete('polls');
      else if (target === 'tallies') responseCache.delete('tallies');
      else if (target === 'cms') {
        for (const key of responseCache.keys()) {
          if (key.startsWith('cms:')) responseCache.delete(key);
        }
      }
    }

    return res.json({ ok: true });
  } catch {
    return res.status(500).json({ error: 'Cache invalidation failed' });
  }
});

// Mount Vite middleware in development OR static dist build in production
async function startServer() {
  if (IS_DEV) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(
      '/assets',
      express.static(path.join(distPath, 'assets'), {
        maxAge: '365d',
        immutable: true,
        index: false,
      })
    );

    app.use(
      express.static(distPath, {
        maxAge: '1d',
        index: false,
      })
    );

    app.get('*', (req, res) => {
      const indexPath = path.join(distPath, 'index.html');
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      if (fs.existsSync(indexPath)) {
        res.sendFile(indexPath);
      } else {
        res.status(200).send(`
          <!DOCTYPE html>
          <html>
            <head><meta http-equiv="refresh" content="2"><title>Loading...</title></head>
            <body style="font-family:sans-serif;background:#08121B;color:#fff;display:flex;align-items:center;justify-content:center;height:100vh;margin:0;">
              <p>Starting up Certified Adventures...</p>
            </body>
          </html>
        `);
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Certified Adventures server running on http://0.0.0.0:${PORT} (${IS_DEV ? 'dev+vite' : 'production'})`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
