import type { SupabaseClient, User } from '@supabase/supabase-js';
import { supabase } from './supabase';
import {
  isValidUuid,
  ensureProfileForAuthenticatedUserWithClient,
  resolveVerifiedBookingUserWithClient,
  getVerifiedAuthHeaderWithClient,
  type ProfileHints,
  type VerifiedBookingUserResult,
} from './bookingUserCore';

export {
  isValidUuid,
  type ProfileHints,
  type VerifiedBookingUserResult,
};

export async function ensureProfileForAuthenticatedUser(
  authUser: User,
  hints?: ProfileHints,
  client: SupabaseClient = supabase
) {
  return ensureProfileForAuthenticatedUserWithClient(client, authUser, hints);
}

export async function resolveVerifiedBookingUser(options?: {
  expectedUserId?: string | null;
  profileHints?: ProfileHints;
  client?: SupabaseClient;
}): Promise<VerifiedBookingUserResult> {
  return resolveVerifiedBookingUserWithClient(options?.client ?? supabase, options);
}

export async function getVerifiedAuthHeader(
  client: SupabaseClient = supabase
): Promise<Record<string, string>> {
  return getVerifiedAuthHeaderWithClient(client);
}
