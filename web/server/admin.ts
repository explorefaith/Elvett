import { createClient, type SupabaseClient, type User } from '@supabase/supabase-js';
import { supabaseCredentials } from './config.js';
import { ApiError, fail } from './errors.js';

export type AdminIdentity = { email: string; userId: string };

/** Lower-cased emails in the ADMIN_EMAILS allow-list. The only admin gate in the app. */
export function adminAllowlist(): string[] {
  return (process.env.ADMIN_EMAILS || '')
    .split(',')
    .map((entry) => entry.trim().toLowerCase())
    .filter(Boolean);
}

/**
 * Verifies the Supabase access token and checks the account against
 * ADMIN_EMAILS. Used by /api/admin and /api/verification.
 */
export async function authenticateAdmin(authorization: string | undefined): Promise<AdminIdentity> {
  if (!authorization?.startsWith('Bearer ')) fail('Sign in as an administrator.', 401);
  const token = authorization.slice(7).trim();
  if (!token) fail('Sign in as an administrator.', 401);
  const allowlist = adminAllowlist();
  if (!allowlist.length) fail('Administrator access is not configured (ADMIN_EMAILS is empty).', 403);
  const { url, anonKey } = supabaseCredentials();
  const authClient = createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const { data, error } = await authClient.auth.getUser(token);
  if (error || !data.user?.email) fail('Your administrator session is invalid or expired.', 401);
  const email = data.user.email.toLowerCase();
  if (!allowlist.includes(email)) fail('This account is not an administrator.', 403);
  return { email, userId: data.user.id };
}

/** Records a mutating administrator action. Never blocks the action itself. */
export async function audit(
  admin: SupabaseClient,
  actor: Pick<AdminIdentity, 'email'>,
  action: string,
  targetType: string,
  targetId: string,
  note?: string | null,
): Promise<void> {
  const { error } = await admin.from('admin_audit_log').insert({
    actor_email: actor.email,
    action,
    target_type: targetType,
    target_id: targetId,
    note: note ? note.slice(0, 2000) : null,
  });
  if (error) console.warn('Admin audit insert failed:', error.message);
}

/** Every auth account, read through the GoTrue admin API (1000 per page). */
export async function listAuthUsers(admin: SupabaseClient): Promise<User[]> {
  const users: User[] = [];
  for (let page = 1; page <= 50; page += 1) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw new ApiError(502, `Could not load accounts. ${error.message}`);
    users.push(...data.users);
    if (data.users.length < 1000 || page >= (data.lastPage ?? page)) break;
  }
  return users;
}
