import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import type { SupabaseClient, User } from '@supabase/supabase-js';
import { env, optionalEnv, supabaseCredentials } from './config.js';
import { ApiError, fail } from './errors.js';
import { buildOtpEmail, sendNotification, type EmailTemplate, type OtpPurpose } from './email.js';

export type { OtpPurpose };

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const OTP_TTL_MINUTES = 10;

export function normalizeEmail(value: unknown): string {
  return typeof value === 'string' ? value.trim().toLowerCase() : '';
}

export function validEmail(value: string): boolean {
  return value.length >= 3 && value.length <= 320 && EMAIL_RE.test(value);
}

function otpSecret(): string {
  return (
    optionalEnv('OTP_HASH_SECRET') ||
    optionalEnv('VERIFICATION_INTERNAL_SECRET') ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    'meowpack-otp-fallback'
  );
}

export function hashCode(email: string, purpose: OtpPurpose, code: string): string {
  return createHmac('sha256', otpSecret())
    .update(`${email.toLowerCase()}:${purpose}:${code}`)
    .digest('hex');
}

export function generateNumericCode(digits = 6): string {
  const max = 10 ** digits;
  return String(randomInt(0, max)).padStart(digits, '0');
}

export function hashIp(ip: string): string {
  const salt = optionalEnv('REPORT_RATE_LIMIT_SALT') || optionalEnv('VERIFICATION_INTERNAL_SECRET') || 'meowpack-ip';
  return createHash('sha256').update(`${salt}|${ip}`).digest('hex');
}

export async function consumeRateLimit(
  admin: SupabaseClient,
  key: string,
  limit: number,
  windowSeconds: number,
  message = 'Too many attempts. Wait a few minutes and try again.',
): Promise<void> {
  const { data, error } = await admin.rpc('consume_rate_limit', {
    p_key: key,
    p_limit: limit,
    p_window_seconds: windowSeconds,
  });
  if (error) {
    console.warn('OTP rate limit check failed:', error.message);
    return;
  }
  if (data === false) fail(message, 429);
}

/* Supabase Auth admin / anon helpers ---------------------------------------- */

export class SupabaseAuthError extends Error {
  status: number;
  code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function authRequest(
  method: string,
  path: string,
  body: Record<string, unknown> | undefined,
  options: { admin: boolean; bearer?: string },
): Promise<Record<string, unknown>> {
  const { url, anonKey, serviceKey } = supabaseCredentials();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    apikey: options.admin ? serviceKey : anonKey,
    Authorization: `Bearer ${options.admin ? serviceKey : (options.bearer ?? anonKey)}`,
  };
  let response: Response;
  try {
    response = await fetch(`${url}${path}`, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(15000),
    });
  } catch {
    throw new SupabaseAuthError(502, 'network_error', 'The account service could not be reached. Try again in a moment.');
  }
  const payload = (await response.json().catch(() => ({}))) as Record<string, unknown>;
  if (!response.ok) {
    const code = typeof payload.error_code === 'string'
      ? payload.error_code
      : typeof payload.code === 'string'
        ? payload.code
        : `http_${response.status}`;
    const message =
      typeof payload.msg === 'string'
        ? payload.msg
        : typeof payload.message === 'string'
          ? payload.message
          : typeof payload.error_description === 'string'
            ? payload.error_description
            : `Account service returned ${response.status}.`;
    throw new SupabaseAuthError(response.status, code, message);
  }
  return payload;
}

export async function findAuthUserByEmail(email: string): Promise<Record<string, unknown> | null> {
  const target = email.toLowerCase();
  const perPage = 1000;
  for (let page = 1; page <= 20; page += 1) {
    const payload = await authRequest('GET', `/auth/v1/admin/users?page=${page}&per_page=${perPage}`, undefined, { admin: true });
    const users = Array.isArray(payload.users) ? (payload.users as Record<string, unknown>[]) : [];
    const found = users.find((user) => String(user.email ?? '').toLowerCase() === target);
    if (found) return found;
    if (users.length < perPage) return null;
  }
  return null;
}

export async function generateSupabaseOtp(
  type: 'signup' | 'recovery' | 'magiclink' | 'invite',
  input: { email: string; password?: string; data?: Record<string, unknown> },
): Promise<{ otp: string; user: Record<string, unknown> | null }> {
  const body: Record<string, unknown> = { type, email: input.email };
  if (input.password) body.password = input.password;
  if (input.data) body.data = input.data;
  const payload = await authRequest('POST', '/auth/v1/admin/generate_link', body, { admin: true });
  const otp = typeof payload.email_otp === 'string' ? payload.email_otp : '';
  if (!otp) {
    const properties = (payload.properties ?? {}) as Record<string, unknown>;
    if (typeof properties.email_otp === 'string') {
      return { otp: properties.email_otp, user: (payload.user as Record<string, unknown> | null) ?? null };
    }
    throw new SupabaseAuthError(502, 'missing_otp', 'The account service did not return a verification code.');
  }
  const user = (payload.user as Record<string, unknown> | null) ?? payload;
  return { otp, user };
}

export async function verifySupabaseOtp(
  type: 'recovery' | 'magiclink' | 'signup' | 'email',
  email: string,
  token: string,
): Promise<Record<string, unknown>> {
  return authRequest('POST', '/auth/v1/verify', { type, email, token }, { admin: false });
}

/**
 * Let Supabase Auth send its own built-in email. Used only when no SMTP/Resend
 * provider is configured, so sign-up, password reset and sign-in keep working
 * (with Supabase's default templates) until the app-password mailer is set up.
 */
export async function sendSupabaseNativeMail(
  kind: 'signup' | 'resend' | 'recover' | 'magiclink',
  input: { email: string; password?: string; data?: Record<string, unknown> },
): Promise<void> {
  const body: Record<string, unknown> = { email: input.email };
  if (input.password) body.password = input.password;
  if (input.data) body.data = input.data;
  await authRequest('POST', `/auth/v1/${kind}`, body, { admin: false });
}

export async function updateSupabaseUserPassword(accessToken: string, password: string): Promise<void> {
  await authRequest('PUT', '/auth/v1/user', { password }, { admin: false, bearer: accessToken });
}

export async function adminUpdateAuthUser(userId: string, updates: Record<string, unknown>): Promise<Record<string, unknown>> {
  return authRequest('PUT', `/auth/v1/admin/users/${encodeURIComponent(userId)}`, updates, { admin: true });
}

export async function authenticateSupabaseUser(authorization: string | undefined): Promise<User> {
  if (!authorization?.startsWith('Bearer ')) fail('Sign in to continue.', 401);
  const token = authorization.slice(7).trim();
  if (!token) fail('Sign in to continue.', 401);
  const { url, anonKey } = supabaseCredentials();
  const response = await fetch(`${url}/auth/v1/user`, {
    headers: { apikey: anonKey, Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(10000),
  }).catch(() => null);
  if (!response?.ok) fail('Your session has ended. Sign in again.', 401);
  const user = (await response.json().catch(() => null)) as User | null;
  if (!user?.id) fail('Your session has ended. Sign in again.', 401);
  return user;
}

/* Stored OTP records -------------------------------------------------------- */

export async function recordOtp(
  admin: SupabaseClient,
  input: { email: string; purpose: OtpPurpose; code: string; ipHash?: string | null; providerReference?: string | null },
): Promise<string | null> {
  const expiresAt = new Date(Date.now() + OTP_TTL_MINUTES * 60 * 1000).toISOString();
  const { data, error } = await admin
    .from('email_otps')
    .insert({
      email: input.email.toLowerCase(),
      purpose: input.purpose,
      code_hash: hashCode(input.email.toLowerCase(), input.purpose, input.code),
      provider_reference: input.providerReference ?? null,
      expires_at: expiresAt,
      attempts: 0,
      max_attempts: 5,
      ip_hash: input.ipHash ?? null,
    })
    .select('id')
    .single();
  if (error) {
    console.warn('OTP record insert failed:', error.message);
    return null;
  }
  return data?.id ? String(data.id) : null;
}

export async function verifyStoredOtp(
  admin: SupabaseClient,
  input: { email: string; purpose: OtpPurpose; code: string },
): Promise<Record<string, unknown>> {
  const email = input.email.toLowerCase();
  const code = String(input.code ?? '').replace(/\D/g, '');
  if (code.length < 4 || code.length > 12) fail('Enter the full code from your email.');
  const { data: record, error } = await admin
    .from('email_otps')
    .select('*')
    .eq('email', email)
    .eq('purpose', input.purpose)
    .is('consumed_at', null)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw new ApiError(500, `Could not verify the code right now. ${error.message}`);
  if (!record) fail('That code is wrong or has expired. Send a new code and try again.', 400);
  const row = record as Record<string, unknown>;
  if (new Date(String(row.expires_at)).getTime() <= Date.now()) {
    fail('That code has expired. Send a new code and try again.', 400);
  }
  const attempts = Number(row.attempts ?? 0);
  const maxAttempts = Number(row.max_attempts ?? 5);
  if (attempts >= maxAttempts) {
    fail('Too many incorrect attempts. Send a new code and try again.', 400);
  }
  const expected = String(row.code_hash ?? '');
  const actual = hashCode(email, input.purpose, code);
  const match = expected.length === actual.length && timingSafeEqual(Buffer.from(expected), Buffer.from(actual));
  if (!match) {
    await admin.from('email_otps').update({ attempts: attempts + 1 }).eq('id', row.id);
    fail('That code is wrong or has expired. Send a new code and try again.', 400);
  }
  await admin.from('email_otps').update({ consumed_at: new Date().toISOString() }).eq('id', row.id);
  return row;
}

export async function markLatestSupabaseOtpConsumed(
  admin: SupabaseClient,
  email: string,
  purpose: OtpPurpose,
): Promise<void> {
  try {
    const { data } = await admin
      .from('email_otps')
      .select('id')
      .eq('email', email.toLowerCase())
      .eq('purpose', purpose)
      .is('consumed_at', null)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (data?.id) {
      await admin.from('email_otps').update({ consumed_at: new Date().toISOString() }).eq('id', data.id);
    }
  } catch {
    // Best effort audit update.
  }
}

export async function deliverOtpEmail(
  admin: SupabaseClient,
  input: { email: string; purpose: OtpPurpose; code: string; appName?: string },
): Promise<{ status: string; id: string | null }> {
  const email = buildOtpEmail({
    purpose: input.purpose,
    code: input.code,
    expiresMinutes: OTP_TTL_MINUTES,
    appName: input.appName,
  });
  const template = `otp_${input.purpose}` as EmailTemplate;
  return sendNotification(admin, {
    recipient: input.email,
    template,
    idempotencyKey: `otp:${input.purpose}:${input.email.toLowerCase()}:${randomBytes(8).toString('hex')}`,
    subject: email.subject,
    html: email.html,
    text: email.text,
    metadata: { purpose: input.purpose, expires_minutes: OTP_TTL_MINUTES },
  });
}

export function issueActionToken(input: { email: string; purpose: OtpPurpose; ttlSeconds?: number }): string {
  const payload = {
    email: input.email.toLowerCase(),
    purpose: input.purpose,
    exp: Math.floor(Date.now() / 1000) + (input.ttlSeconds ?? 600),
    nonce: randomBytes(8).toString('hex'),
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const signature = createHmac('sha256', otpSecret()).update(encoded).digest('base64url');
  return `${encoded}.${signature}`;
}

export function verifyActionToken(token: string): { email: string; purpose: OtpPurpose; exp: number } | null {
  const parts = String(token ?? '').split('.');
  if (parts.length !== 2) return null;
  const [encoded, signature] = parts;
  const expected = createHmac('sha256', otpSecret()).update(encoded).digest('base64url');
  if (expected.length !== signature.length || !timingSafeEqual(Buffer.from(expected), Buffer.from(signature))) return null;
  try {
    const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as Record<string, unknown>;
    if (typeof payload.email !== 'string' || typeof payload.purpose !== 'string' || typeof payload.exp !== 'number') return null;
    if (payload.exp < Math.floor(Date.now() / 1000)) return null;
    return { email: payload.email, purpose: payload.purpose as OtpPurpose, exp: payload.exp };
  } catch {
    return null;
  }
}

export function otpEnvSecretPresent(): boolean {
  return Boolean(optionalEnv('OTP_HASH_SECRET') || optionalEnv('VERIFICATION_INTERNAL_SECRET') || env('SUPABASE_SERVICE_ROLE_KEY'));
}
