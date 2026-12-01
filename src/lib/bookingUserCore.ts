import type { SupabaseClient, User } from '@supabase/supabase-js';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isValidUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID_REGEX.test(value.trim());
}

export interface ProfileHints {
  fullName?: string;
  firstName?: string;
  lastName?: string;
  email?: string;
  phone?: string;
}

export interface VerifiedBookingUserResult {
  status: 'authenticated' | 'guest' | 'stale' | 'profile_missing';
  userId: string | null;
  accessToken: string | null;
  isStaleSession: boolean;
  user: User | null;
  error?: string;
}

function isMissingColumnError(err: any): boolean {
  const code = String(err?.code || '');
  const msg = String(err?.message || '').toLowerCase();
  return (
    code === 'PGRST204' ||
    code === '42703' ||
    msg.includes('column') ||
    msg.includes('schema cache')
  );
}

function isDeletedAuthUserError(err: any): boolean {
  const code = String(err?.code || '');
  const msg = String(err?.message || '').toLowerCase();
  return code === '23503' || msg.includes('profiles_id_fkey') || msg.includes('foreign key');
}

function splitNameParts(fullName?: string | null): { first: string; last: string } {
  const clean = String(fullName || '').trim();
  if (!clean) return { first: '', last: '' };
  const parts = clean.split(/\s+/);
  return {
    first: parts[0] || '',
    last: parts.slice(1).join(' '),
  };
}

export async function ensureProfileForAuthenticatedUserWithClient(
  client: SupabaseClient,
  authUser: User,
  hints?: ProfileHints
): Promise<{ ok: boolean; profileId: string | null; deletedAuthUser?: boolean; error?: string }> {
  if (!isValidUuid(authUser?.id)) {
    return { ok: false, profileId: null, error: 'Invalid authenticated user identifier.' };
  }

  try {
    const { data: existing, error: selectErr } = await client
      .from('profiles')
      .select('id')
      .eq('id', authUser.id)
      .maybeSingle();

    if (!selectErr && existing?.id === authUser.id) {
      return { ok: true, profileId: existing.id };
    }

    const meta = (authUser.user_metadata || {}) as Record<string, any>;
    const rawFullName = String(
      hints?.fullName || meta.full_name || meta.name || ''
    ).trim();
    const nameParts = splitNameParts(rawFullName);
    const firstName = String(
      hints?.firstName || meta.first_name || meta.given_name || nameParts.first || ''
    ).trim();
    const lastName = String(
      hints?.lastName || meta.last_name || meta.family_name || nameParts.last || ''
    ).trim();
    const phone = String(hints?.phone || meta.phone || '').trim();
    const email = String(hints?.email || authUser.email || '').trim().toLowerCase();
    const avatarUrl = meta.avatar_url || meta.picture || null;

    const payloads: Array<Record<string, any>> = [
      {
        id: authUser.id,
        first_name: firstName,
        last_name: lastName,
        ...(rawFullName ? { full_name: rawFullName } : {}),
        ...(email ? { email } : {}),
        ...(phone ? { phone } : {}),
        ...(avatarUrl ? { avatar_url: avatarUrl } : {}),
        role: 'Viewer',
      },
      {
        id: authUser.id,
        first_name: firstName,
        last_name: lastName,
        ...(avatarUrl ? { avatar_url: avatarUrl } : {}),
        role: 'Viewer',
      },
      {
        id: authUser.id,
        role: 'Viewer',
      },
    ];

    let lastError: any = null;
    for (const payload of payloads) {
      const { error: upsertErr } = await client
        .from('profiles')
        .upsert(payload, { onConflict: 'id', ignoreDuplicates: true });

      if (!upsertErr || upsertErr.code === '23505') {
        lastError = null;
        break;
      }

      lastError = upsertErr;
      if (isDeletedAuthUserError(upsertErr)) {
        return {
          ok: false,
          profileId: null,
          deletedAuthUser: true,
          error: 'Authenticated user record no longer exists.',
        };
      }
      if (!isMissingColumnError(upsertErr)) {
        break;
      }
    }

    const { data: verified } = await client
      .from('profiles')
      .select('id')
      .eq('id', authUser.id)
      .maybeSingle();

    if (verified?.id === authUser.id) {
      return { ok: true, profileId: verified.id };
    }

    try {
      const { data: rpcData } = await client.rpc('ensure_booking_profile', {
        p_first_name: firstName || null,
        p_last_name: lastName || null,
        p_phone: phone || null,
      });
      if (rpcData?.ok && isValidUuid(rpcData?.profile_id)) {
        return { ok: true, profileId: rpcData.profile_id };
      }
    } catch {
      // Optional RPC not deployed yet
    }

    const { data: rechecked } = await client
      .from('profiles')
      .select('id')
      .eq('id', authUser.id)
      .maybeSingle();

    if (rechecked?.id === authUser.id) {
      return { ok: true, profileId: rechecked.id };
    }

    return {
      ok: false,
      profileId: null,
      error: lastError?.message || 'Unable to verify customer profile for booking.',
    };
  } catch (err: any) {
    return {
      ok: false,
      profileId: null,
      error: err?.message || 'Unexpected error verifying customer profile.',
    };
  }
}

export async function resolveVerifiedBookingUserWithClient(
  client: SupabaseClient,
  options?: {
    expectedUserId?: string | null;
    profileHints?: ProfileHints;
  }
): Promise<VerifiedBookingUserResult> {
  const expectedUserId = options?.expectedUserId || null;

  try {
    const {
      data: { user: verifiedUser },
      error: userError,
    } = await client.auth.getUser();

    if (userError || !verifiedUser) {
      let hadCachedSession = Boolean(expectedUserId);
      if (!hadCachedSession) {
        try {
          const { data: sessionData } = await client.auth.getSession();
          hadCachedSession = Boolean(sessionData?.session?.user);
        } catch {
          // ignore
        }
      }

      if (hadCachedSession) {
        await client.auth.signOut({ scope: 'local' }).catch(() => {});
        return {
          status: 'stale',
          userId: null,
          accessToken: null,
          isStaleSession: true,
          user: null,
          error: userError?.message || 'Session expired.',
        };
      }

      return {
        status: 'guest',
        userId: null,
        accessToken: null,
        isStaleSession: false,
        user: null,
      };
    }

    if (!isValidUuid(verifiedUser.id)) {
      await client.auth.signOut({ scope: 'local' }).catch(() => {});
      return {
        status: 'stale',
        userId: null,
        accessToken: null,
        isStaleSession: true,
        user: null,
        error: 'Invalid user UUID returned by auth service.',
      };
    }

    const profileStatus = await ensureProfileForAuthenticatedUserWithClient(
      client,
      verifiedUser,
      options?.profileHints
    );

    if (profileStatus.deletedAuthUser) {
      await client.auth.signOut({ scope: 'local' }).catch(() => {});
      return {
        status: 'stale',
        userId: null,
        accessToken: null,
        isStaleSession: true,
        user: null,
        error: profileStatus.error,
      };
    }

    let accessToken: string | null = null;
    try {
      const { data: sessionData } = await client.auth.getSession();
      const token = sessionData?.session?.access_token;
      const sessionUserId = sessionData?.session?.user?.id;
      if (token && (!sessionUserId || sessionUserId === verifiedUser.id)) {
        accessToken = token;
      }
    } catch {
      // ignore
    }

    if (!profileStatus.ok) {
      return {
        status: 'profile_missing',
        userId: null,
        accessToken,
        isStaleSession: false,
        user: verifiedUser,
        error: profileStatus.error,
      };
    }

    return {
      status: 'authenticated',
      userId: verifiedUser.id,
      accessToken,
      isStaleSession: false,
      user: verifiedUser,
    };
  } catch (err: any) {
    return {
      status: expectedUserId ? 'stale' : 'guest',
      userId: null,
      accessToken: null,
      isStaleSession: Boolean(expectedUserId),
      user: null,
      error: err?.message,
    };
  }
}

export async function getVerifiedAuthHeaderWithClient(
  client: SupabaseClient
): Promise<Record<string, string>> {
  try {
    const {
      data: { user },
      error,
    } = await client.auth.getUser();
    if (error || !user || !isValidUuid(user.id)) {
      const cached = await client.auth.getSession().catch(() => ({ data: { session: null } }));
      if (cached?.data?.session) {
        await client.auth.signOut({ scope: 'local' }).catch(() => {});
      }
      return {};
    }
    const { data: sessionData } = await client.auth.getSession();
    const token = sessionData?.session?.access_token;
    if (token && (!sessionData?.session?.user?.id || sessionData.session.user.id === user.id)) {
      return { Authorization: `Bearer ${token}` };
    }
    return {};
  } catch {
    return {};
  }
}
