import type { IncomingMessage, ServerResponse } from 'node:http';
import { createAdminClient } from '../server/config.js';
import { ApiError, fail } from '../server/errors.js';
import { emailProviderKind } from '../server/email.js';
import {
  SupabaseAuthError,
  adminUpdateAuthUser,
  authenticateSupabaseUser,
  consumeRateLimit,
  deliverOtpEmail,
  findAuthUserByEmail,
  generateNumericCode,
  generateSupabaseOtp,
  hashIp,
  markLatestSupabaseOtpConsumed,
  normalizeEmail,
  recordOtp,
  sendSupabaseNativeMail,
  updateSupabaseUserPassword,
  validEmail,
  verifyStoredOtp,
  verifySupabaseOtp,
  issueActionToken,
} from '../server/otp.js';

type NodeRequest = IncomingMessage & { body?: unknown };

/**
 * Without SMTP/Resend credentials our templated OTP mail cannot leave the
 * building, so those flows fall back to Supabase Auth's own built-in emails
 * instead of failing. Once the app-password mailer is configured the branded
 * templates take over automatically.
 */
function ownMailerConfigured(): boolean {
  return emailProviderKind() !== 'none';
}

function sendJson(res: ServerResponse, status: number, body: Record<string, unknown>): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.end(JSON.stringify(body));
}

async function readJsonBody(req: NodeRequest): Promise<Record<string, unknown>> {
  if (req.body !== undefined) {
    if (typeof req.body === 'string') {
      return req.body.trim() ? (JSON.parse(req.body) as Record<string, unknown>) : {};
    }
    if (req.body && typeof req.body === 'object') return req.body as Record<string, unknown>;
    return {};
  }
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > 128 * 1024) {
        req.destroy();
        reject(new Error('Request body too large.'));
        return;
      }
      chunks.push(Buffer.from(chunk));
    });
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8').trim();
      try {
        resolve(raw ? (JSON.parse(raw) as Record<string, unknown>) : {});
      } catch {
        reject(new Error('Invalid JSON body.'));
      }
    });
    req.on('error', reject);
  });
}

function clientIp(req: IncomingMessage): string {
  const forwarded = req.headers['x-forwarded-for'];
  const first = Array.isArray(forwarded) ? forwarded[0] : forwarded;
  return (first ?? req.headers['x-real-ip'] ?? '').toString().split(',')[0].trim() || 'unknown';
}

function passwordValue(value: unknown): string {
  if (typeof value !== 'string' || value.length < 8 || value.length > 200) {
    fail('Use a password with at least 8 characters.', 400);
  }
  return value;
}

function displayNameValue(value: unknown): string {
  const name = typeof value === 'string' ? value.trim() : '';
  if (name.length < 2 || name.length > 60) fail('Enter a name between 2 and 60 characters.', 400);
  return name;
}

function codeValue(value: unknown): string {
  const code = typeof value === 'string' || typeof value === 'number' ? String(value).replace(/\D/g, '') : '';
  if (code.length < 4 || code.length > 12) fail('Enter the full code from your email.', 400);
  return code;
}

function mapAuthError(error: unknown): never {
  if (error instanceof ApiError) throw error;
  if (error instanceof SupabaseAuthError) {
    if (error.code === 'email_exists' || /already.*registered|already exists/i.test(error.message)) {
      fail('An account already uses this email. Sign in instead.', 409);
    }
    if (error.code === 'over_email_send_rate_limit' || /rate limit/i.test(error.message)) {
      fail('Too many emails sent. Wait a few minutes and try again.', 429);
    }
    if (error.code === 'email_address_invalid' || error.code === 'validation_failed') {
      fail('That email address is not accepted. Use a different one.', 400);
    }
    if (error.code === 'user_not_found') {
      fail('That account could not be found.', 404);
    }
    if (error.code === 'weak_password' || /password/i.test(error.message)) {
      fail('Use a password with at least 8 characters.', 400);
    }
    console.warn('Auth provider error:', error.status, error.code);
    fail('The account service could not complete that request. Try again in a moment.', 502);
  }
  const message = error instanceof Error ? error.message : 'Unexpected authentication error.';
  console.error('Auth API error:', message);
  fail('The account service hit an unexpected error. Try again in a moment.', 500);
}

async function ensureOtpDelivered(result: { status: string; id: string | null }, context: string): Promise<void> {
  if (result.status === 'sent') return;
  // In local/test environments without mail credentials the OTP is still recorded;
  // surface a clear configuration error to the caller instead of silently hanging.
  console.warn(`OTP email was not delivered (${context}): ${result.status}`);
  fail(
    result.status === 'skipped'
      ? 'Email delivery is not configured yet. Add the SMTP app-password settings and try again.'
      : 'Could not send the verification email right now. Try again in a moment.',
    503,
  );
}

async function handleSignup(admin: ReturnType<typeof createAdminClient>, body: Record<string, unknown>, ipHash: string): Promise<Record<string, unknown>> {
  const email = normalizeEmail(body.email);
  if (!validEmail(email)) fail('Enter a valid email address.', 400);
  const password = passwordValue(body.password);
  const displayName = displayNameValue(body.display_name);
  await consumeRateLimit(admin, `auth:signup:ip:${ipHash}`, 20, 3600);
  await consumeRateLimit(admin, `auth:signup:email:${email}`, 5, 900);

  const existing = await findAuthUserByEmail(email);
  const confirmed = Boolean(existing && (existing.email_confirmed_at || existing.confirmed_at));
  if (existing && confirmed) fail('An account already uses this email. Sign in instead.', 409);

  if (!ownMailerConfigured()) {
    // Supabase's built-in confirmation email carries the code the portal verifies.
    await sendSupabaseNativeMail(existing ? 'resend' : 'signup', { email, password, data: { display_name: displayName } });
    return { ok: true, sent: true };
  }

  if (existing) {
    const generated = await generateSupabaseOtp('signup', { email });
    await recordOtp(admin, { email, purpose: 'signup', code: generated.otp, ipHash, providerReference: 'supabase' });
    const delivery = await deliverOtpEmail(admin, { email, purpose: 'signup', code: generated.otp });
    await ensureOtpDelivered(delivery, 'signup-resend-existing');
    return { ok: true, sent: true };
  }

  const generated = await generateSupabaseOtp('signup', { email, password, data: { display_name: displayName } });
  await recordOtp(admin, { email, purpose: 'signup', code: generated.otp, ipHash, providerReference: 'supabase' });
  const delivery = await deliverOtpEmail(admin, { email, purpose: 'signup', code: generated.otp });
  await ensureOtpDelivered(delivery, 'signup');
  return { ok: true, sent: true };
}

async function handleSignupResend(admin: ReturnType<typeof createAdminClient>, body: Record<string, unknown>, ipHash: string): Promise<Record<string, unknown>> {
  const email = normalizeEmail(body.email);
  if (!validEmail(email)) fail('Enter a valid email address.', 400);
  await consumeRateLimit(admin, `auth:resend:ip:${ipHash}`, 20, 3600);
  await consumeRateLimit(admin, `auth:resend:email:${email}`, 5, 900);
  const existing = await findAuthUserByEmail(email);
  if (!existing) fail('No pending signup was found for this email. Create an account first.', 404);
  if (existing.email_confirmed_at || existing.confirmed_at) {
    fail('This email is already verified. Sign in instead.', 409);
  }
  if (!ownMailerConfigured()) {
    await sendSupabaseNativeMail('resend', { email });
    return { ok: true, sent: true };
  }
  const generated = await generateSupabaseOtp('signup', { email });
  await recordOtp(admin, { email, purpose: 'signup', code: generated.otp, ipHash, providerReference: 'supabase' });
  const delivery = await deliverOtpEmail(admin, { email, purpose: 'signup', code: generated.otp });
  await ensureOtpDelivered(delivery, 'signup-resend');
  return { ok: true, sent: true };
}

async function handlePasswordResetSend(admin: ReturnType<typeof createAdminClient>, body: Record<string, unknown>, ipHash: string): Promise<Record<string, unknown>> {
  const email = normalizeEmail(body.email);
  if (!validEmail(email)) fail('Enter a valid email address.', 400);
  await consumeRateLimit(admin, `auth:reset:ip:${ipHash}`, 20, 3600);
  await consumeRateLimit(admin, `auth:reset:email:${email}`, 5, 900);
  const existing = await findAuthUserByEmail(email);
  // Never reveal whether an account exists for password reset requests.
  if (!existing) return { ok: true, sent: true };
  try {
    if (!ownMailerConfigured()) {
      await sendSupabaseNativeMail('recover', { email });
      return { ok: true, sent: true };
    }
    const generated = await generateSupabaseOtp('recovery', { email });
    await recordOtp(admin, { email, purpose: 'password_reset', code: generated.otp, ipHash, providerReference: 'supabase' });
    const delivery = await deliverOtpEmail(admin, { email, purpose: 'password_reset', code: generated.otp });
    if (delivery.status !== 'sent') {
      console.warn(`Password reset OTP email not delivered: ${delivery.status}`);
    }
  } catch (error) {
    if (error instanceof SupabaseAuthError && error.code === 'user_not_found') {
      return { ok: true, sent: true };
    }
    console.warn('Password reset OTP generation failed:', error instanceof Error ? error.message : String(error));
  }
  return { ok: true, sent: true };
}

async function handlePasswordResetComplete(admin: ReturnType<typeof createAdminClient>, body: Record<string, unknown>, ipHash: string): Promise<Record<string, unknown>> {
  const email = normalizeEmail(body.email);
  if (!validEmail(email)) fail('Enter a valid email address.', 400);
  const code = codeValue(body.code);
  const password = passwordValue(body.password);
  await consumeRateLimit(admin, `auth:reset-complete:ip:${ipHash}`, 20, 900);
  let session: Record<string, unknown>;
  try {
    session = await verifySupabaseOtp('recovery', email, code);
  } catch (error) {
    if (error instanceof SupabaseAuthError) {
      fail('That code is wrong or has expired. Send a new code and try again.', 400);
    }
    throw error;
  }
  const accessToken = typeof session.access_token === 'string' ? session.access_token : '';
  if (!accessToken) fail('That code is wrong or has expired. Send a new code and try again.', 400);
  try {
    await updateSupabaseUserPassword(accessToken, password);
  } catch (error) {
    if (error instanceof SupabaseAuthError) fail('Could not update the password. Try again.', 400);
    throw error;
  }
  await markLatestSupabaseOtpConsumed(admin, email, 'password_reset');
  return { ok: true, reset: true };
}

async function handleLoginSend(admin: ReturnType<typeof createAdminClient>, body: Record<string, unknown>, ipHash: string): Promise<Record<string, unknown>> {
  const email = normalizeEmail(body.email);
  if (!validEmail(email)) fail('Enter a valid email address.', 400);
  await consumeRateLimit(admin, `auth:login:ip:${ipHash}`, 20, 3600);
  await consumeRateLimit(admin, `auth:login:email:${email}`, 5, 900);
  const existing = await findAuthUserByEmail(email);
  if (!existing) return { ok: true, sent: true };
  if (!ownMailerConfigured()) {
    await sendSupabaseNativeMail('magiclink', { email });
    return { ok: true, sent: true };
  }
  const generated = await generateSupabaseOtp('magiclink', { email });
  await recordOtp(admin, { email, purpose: 'login', code: generated.otp, ipHash, providerReference: 'supabase' });
  const delivery = await deliverOtpEmail(admin, { email, purpose: 'login', code: generated.otp });
  if (delivery.status !== 'sent') console.warn(`Login OTP email not delivered: ${delivery.status}`);
  return { ok: true, sent: true };
}

async function handleLoginVerify(admin: ReturnType<typeof createAdminClient>, body: Record<string, unknown>, ipHash: string): Promise<Record<string, unknown>> {
  const email = normalizeEmail(body.email);
  if (!validEmail(email)) fail('Enter a valid email address.', 400);
  const code = codeValue(body.code);
  await consumeRateLimit(admin, `auth:login-verify:ip:${ipHash}`, 20, 900);
  let session: Record<string, unknown>;
  try {
    session = await verifySupabaseOtp('magiclink', email, code);
  } catch (error) {
    if (error instanceof SupabaseAuthError) fail('That code is wrong or has expired. Send a new code and try again.', 400);
    throw error;
  }
  await markLatestSupabaseOtpConsumed(admin, email, 'login');
  return {
    ok: true,
    session: {
      access_token: session.access_token,
      refresh_token: session.refresh_token,
      expires_in: session.expires_in,
      expires_at: session.expires_at,
      token_type: session.token_type,
      user: session.user,
    },
  };
}

async function handleSensitiveActionSend(admin: ReturnType<typeof createAdminClient>, authorization: string | undefined, ipHash: string): Promise<Record<string, unknown>> {
  const user = await authenticateSupabaseUser(authorization);
  const email = normalizeEmail(user.email);
  if (!validEmail(email)) fail('Your account has no email address.', 400);
  await consumeRateLimit(admin, `auth:sensitive:user:${user.id}`, 10, 600);
  const code = generateNumericCode(6);
  await recordOtp(admin, { email, purpose: 'sensitive_action', code, ipHash, providerReference: 'local' });
  const delivery = await deliverOtpEmail(admin, { email, purpose: 'sensitive_action', code });
  await ensureOtpDelivered(delivery, 'sensitive-action');
  return { ok: true, sent: true };
}

async function handleSensitiveActionVerify(admin: ReturnType<typeof createAdminClient>, authorization: string | undefined, body: Record<string, unknown>): Promise<Record<string, unknown>> {
  const user = await authenticateSupabaseUser(authorization);
  const email = normalizeEmail(user.email);
  if (!validEmail(email)) fail('Your account has no email address.', 400);
  const code = codeValue(body.code);
  await verifyStoredOtp(admin, { email, purpose: 'sensitive_action', code });
  return { ok: true, verificationToken: issueActionToken({ email, purpose: 'sensitive_action', ttlSeconds: 600 }) };
}

async function handleEmailChangeSend(admin: ReturnType<typeof createAdminClient>, authorization: string | undefined, body: Record<string, unknown>, ipHash: string): Promise<Record<string, unknown>> {
  const user = await authenticateSupabaseUser(authorization);
  const newEmail = normalizeEmail(body.new_email);
  if (!validEmail(newEmail)) fail('Enter a valid new email address.', 400);
  if (normalizeEmail(user.email) === newEmail) fail('That is already your email address.', 400);
  await consumeRateLimit(admin, `auth:email-change:user:${user.id}`, 5, 600);
  await consumeRateLimit(admin, `auth:email-change:ip:${ipHash}`, 20, 3600);
  const existing = await findAuthUserByEmail(newEmail);
  if (existing) fail('An account already uses this email. Choose another.', 409);
  const code = generateNumericCode(6);
  await recordOtp(admin, { email: newEmail, purpose: 'email_change', code, ipHash, providerReference: 'local' });
  const delivery = await deliverOtpEmail(admin, { email: newEmail, purpose: 'email_change', code });
  await ensureOtpDelivered(delivery, 'email-change');
  return { ok: true, sent: true };
}

async function handleEmailChangeVerify(admin: ReturnType<typeof createAdminClient>, authorization: string | undefined, body: Record<string, unknown>): Promise<Record<string, unknown>> {
  const user = await authenticateSupabaseUser(authorization);
  const newEmail = normalizeEmail(body.new_email);
  if (!validEmail(newEmail)) fail('Enter a valid new email address.', 400);
  const code = codeValue(body.code);
  await verifyStoredOtp(admin, { email: newEmail, purpose: 'email_change', code });
  try {
    await adminUpdateAuthUser(user.id, { email: newEmail, email_confirm: true });
  } catch (error) {
    if (error instanceof SupabaseAuthError) fail('Could not update your email address. Try again.', 400);
    throw error;
  }
  return { ok: true, email: newEmail };
}

async function handleRequest(req: NodeRequest, body: Record<string, unknown>): Promise<Record<string, unknown>> {
  const action = typeof body.action === 'string' ? body.action.trim() : '';
  const admin = createAdminClient();
  const ipHash = hashIp(clientIp(req));
  const authorization = req.headers.authorization;

  switch (action) {
    case 'signup':
      return handleSignup(admin, body, ipHash);
    case 'signup-resend':
      return handleSignupResend(admin, body, ipHash);
    case 'password-reset-send':
      return handlePasswordResetSend(admin, body, ipHash);
    case 'password-reset-complete':
      return handlePasswordResetComplete(admin, body, ipHash);
    case 'login-send':
      return handleLoginSend(admin, body, ipHash);
    case 'login-verify':
      return handleLoginVerify(admin, body, ipHash);
    case 'sensitive-action-send':
      return handleSensitiveActionSend(admin, authorization, ipHash);
    case 'sensitive-action-verify':
      return handleSensitiveActionVerify(admin, authorization, body);
    case 'email-change-send':
      return handleEmailChangeSend(admin, authorization, body, ipHash);
    case 'email-change-verify':
      return handleEmailChangeVerify(admin, authorization, body);
    default:
      fail('Unknown account action.', 404);
  }
}

export default async function handler(req: NodeRequest, res: ServerResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    sendJson(res, 405, { error: 'Use POST for account requests.' });
    return;
  }
  let body: Record<string, unknown>;
  try {
    body = await readJsonBody(req);
  } catch {
    sendJson(res, 400, { error: 'Send a valid JSON request body.' });
    return;
  }
  try {
    const result = await handleRequest(req, body);
    sendJson(res, 200, result);
  } catch (error) {
    if (error instanceof ApiError) {
      sendJson(res, error.status, { error: error.message, errors: error.errors ?? [error.message] });
      return;
    }
    try {
      mapAuthError(error);
    } catch (mapped) {
      if (mapped instanceof ApiError) {
        sendJson(res, mapped.status, { error: mapped.message, errors: mapped.errors ?? [mapped.message] });
        return;
      }
      sendJson(res, 500, { error: 'The account service hit an unexpected error. Try again in a moment.' });
    }
  }
}

export const config = { maxDuration: 30 };
