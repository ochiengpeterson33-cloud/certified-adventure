import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  isValidUuid,
  ensureProfileForAuthenticatedUserWithClient,
  resolveVerifiedBookingUserWithClient,
  getVerifiedAuthHeaderWithClient,
} from '../../src/lib/bookingUserCore.ts';

function createMockSupabase(options: {
  getUserResult: { data: { user: any }; error: any };
  getSessionResult?: { data: { session: any } };
  initialProfiles?: Map<string, Record<string, any>>;
  authUsers?: Set<string>;
  allowedProfileColumns?: Set<string>;
}) {
  const profiles = options.initialProfiles ?? new Map<string, Record<string, any>>();
  const authUsers = options.authUsers ?? new Set<string>();
  const allowedCols =
    options.allowedProfileColumns ??
    new Set(['id', 'first_name', 'last_name', 'role', 'avatar_url']);
  let signedOutCalls = 0;

  const client: any = {
    auth: {
      async getUser() {
        return options.getUserResult;
      },
      async getSession() {
        return options.getSessionResult ?? { data: { session: null } };
      },
      async signOut() {
        signedOutCalls += 1;
        return { error: null };
      },
    },
    from(table: string) {
      assert.equal(table, 'profiles');
      return {
        select() {
          return {
            eq(col: string, val: string) {
              assert.equal(col, 'id');
              return {
                async maybeSingle() {
                  const row = profiles.get(val) ?? null;
                  return { data: row, error: null };
                },
              };
            },
          };
        },
        async upsert(payload: Record<string, any>) {
          for (const key of Object.keys(payload)) {
            if (!allowedCols.has(key)) {
              return {
                error: {
                  code: 'PGRST204',
                  message: `Could not find the '${key}' column of 'profiles' in the schema cache`,
                },
              };
            }
          }
          if (!authUsers.has(payload.id)) {
            return {
              error: {
                code: '23503',
                message: 'insert or update on table "profiles" violates foreign key constraint "profiles_id_fkey"',
              },
            };
          }
          if (!profiles.has(payload.id)) {
            profiles.set(payload.id, { ...payload });
          }
          return { error: null };
        },
      };
    },
    async rpc() {
      return { data: null, error: { code: 'PGRST202' } };
    },
  };

  return { client, profiles, getSignedOutCalls: () => signedOutCalls };
}

describe('Booking user UUID verification & bookings_user_id_fkey prevention', () => {
  const validUuid = '11111111-2222-4333-8444-555555555555';

  it('rejects emails, phones, and arbitrary IDs as UUIDs', () => {
    assert.equal(isValidUuid(validUuid), true);
    assert.equal(isValidUuid('user@example.com'), false);
    assert.equal(isValidUuid('+254712345678'), false);
    assert.equal(isValidUuid('user-123'), false);
    assert.equal(isValidUuid(null), false);
  });

  it('auto-creates missing profiles row using base columns when full_name/email/phone columns are absent (PGRST204)', async () => {
    const { client, profiles } = createMockSupabase({
      getUserResult: {
        data: {
          user: {
            id: validUuid,
            email: 'amina@example.com',
            user_metadata: { full_name: 'Amina Wanjiku', phone: '+254711000111' },
          },
        },
        error: null,
      },
      getSessionResult: {
        data: { session: { access_token: 'valid-jwt', user: { id: validUuid } } },
      },
      authUsers: new Set([validUuid]),
      // Simulate base schema.sql without optional full_name/email/phone columns
      allowedProfileColumns: new Set(['id', 'first_name', 'last_name', 'role', 'avatar_url']),
    });

    const result = await resolveVerifiedBookingUserWithClient(client, {
      profileHints: {
        fullName: 'Amina Wanjiku',
        email: 'amina@example.com',
        phone: '+254711000111',
      },
    });

    assert.equal(result.status, 'authenticated');
    assert.equal(result.userId, validUuid);
    assert.equal(result.accessToken, 'valid-jwt');
    assert.equal(profiles.has(validUuid), true);
    assert.deepEqual(profiles.get(validUuid), {
      id: validUuid,
      first_name: 'Amina',
      last_name: 'Wanjiku',
      role: 'Viewer',
    });
  });

  it('detects stale cached sessions when auth.getUser() fails and signs out cleanly', async () => {
    const { client, getSignedOutCalls } = createMockSupabase({
      getUserResult: {
        data: { user: null },
        error: { message: 'JWT expired' },
      },
      getSessionResult: {
        data: { session: { access_token: 'stale-jwt', user: { id: validUuid } } },
      },
    });

    const result = await resolveVerifiedBookingUserWithClient(client, {
      expectedUserId: validUuid,
    });

    assert.equal(result.status, 'stale');
    assert.equal(result.isStaleSession, true);
    assert.equal(result.userId, null);
    assert.equal(result.accessToken, null);
    assert.equal(getSignedOutCalls(), 1);

    const header = await getVerifiedAuthHeaderWithClient(client);
    assert.deepEqual(header, {});
  });

  it('treats deleted auth.users records (profiles_id_fkey 23503) as stale sessions instead of crashing bookings', async () => {
    const { client, getSignedOutCalls } = createMockSupabase({
      getUserResult: {
        data: { user: { id: validUuid, email: 'deleted@example.com' } },
        error: null,
      },
      authUsers: new Set(), // User removed from auth.users
    });

    const result = await resolveVerifiedBookingUserWithClient(client, {
      expectedUserId: validUuid,
    });

    assert.equal(result.status, 'stale');
    assert.equal(result.isStaleSession, true);
    assert.equal(result.userId, null);
    assert.equal(getSignedOutCalls(), 1);
  });

  it('returns clean guest state (userId: null) when unauthenticated', async () => {
    const { client, getSignedOutCalls } = createMockSupabase({
      getUserResult: { data: { user: null }, error: null },
    });

    const result = await resolveVerifiedBookingUserWithClient(client);
    assert.equal(result.status, 'guest');
    assert.equal(result.userId, null);
    assert.equal(result.isStaleSession, false);
    assert.equal(getSignedOutCalls(), 0);
  });

  it('SQL migration guarantees profiles row before booking insert without disabling bookings_user_id_fkey', () => {
    const migrationSql = fs.readFileSync(
      path.join(process.cwd(), 'supabase/live_event_bus_booking.sql'),
      'utf8'
    );
    const schemaSql = fs.readFileSync(
      path.join(process.cwd(), 'supabase/schema.sql'),
      'utf8'
    );

    assert.match(schemaSql, /user_id UUID REFERENCES profiles\(id\) ON DELETE SET NULL/);
    assert.match(schemaSql, /ON CONFLICT \(id\) DO NOTHING/);
    assert.match(migrationSql, /IF v_user_id IS NOT NULL THEN/);
    assert.match(migrationSql, /EXISTS \(SELECT 1 FROM auth\.users WHERE id = v_user_id\)/);
    assert.match(migrationSql, /INSERT INTO public\.profiles .*ON CONFLICT \(id\) DO NOTHING/s);
    assert.match(migrationSql, /CREATE OR REPLACE FUNCTION public\.ensure_booking_profile/);
    assert.doesNotMatch(migrationSql, /DROP CONSTRAINT.*bookings_user_id_fkey/i);
  });
});
