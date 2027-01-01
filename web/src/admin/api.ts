import { supabase } from '../lib/supabase';

export class AdminApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'AdminApiError';
    this.status = status;
  }
}

async function post<T>(url: string, action: string, payload: Record<string, unknown>): Promise<T> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;

  let response: Response;
  try {
    response = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify({ action, ...payload }),
    });
  } catch {
    throw new AdminApiError('Could not reach the server. Check your connection and try again.', 0);
  }

  let body: Record<string, unknown> = {};
  try {
    body = (await response.json()) as Record<string, unknown>;
  } catch {
    body = {};
  }
  if (!response.ok) {
    throw new AdminApiError(typeof body.error === 'string' ? body.error : 'The request failed.', response.status);
  }
  return body as T;
}

export function adminApi<T = Record<string, any>>(action: string, payload: Record<string, unknown> = {}): Promise<T> {
  return post<T>('/api/admin', action, payload);
}

/** Review queue and AI provider actions still live on the verification endpoint. */
export function verificationApi<T = Record<string, any>>(
  action: string,
  payload: Record<string, unknown> = {},
): Promise<T> {
  return post<T>('/api/verification', action, payload);
}

/* Admin session probe for the public header ---------------------------------- */

let cached: { userId: string | null; isAdmin: boolean } | null = null;

/** True when the signed-in account is in ADMIN_EMAILS. Cached per account until auth changes. */
export async function isSignedInAdmin(): Promise<boolean> {
  let userId: string | null = null;
  try {
    const { data } = await supabase.auth.getSession();
    userId = data.session?.user.id ?? null;
  } catch {
    return false;
  }
  if (cached && cached.userId === userId) return cached.isAdmin;
  if (!userId) {
    cached = { userId: null, isAdmin: false };
    return false;
  }
  try {
    await adminApi('session');
    cached = { userId, isAdmin: true };
    return true;
  } catch {
    cached = { userId, isAdmin: false };
    return false;
  }
}

export function forgetAdminProbe(): void {
  cached = null;
}
