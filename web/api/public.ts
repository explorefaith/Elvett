import type { IncomingMessage, ServerResponse } from 'node:http';
import { createAdminClient } from '../server/config.js';
import { ApiError, fail } from '../server/errors.js';
import { authenticateSupabaseUser, consumeRateLimit, hashIp, normalizeEmail, validEmail } from '../server/otp.js';

type NodeRequest = IncomingMessage & { body?: unknown };
type Body = Record<string, unknown>;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const REPORT_REASONS = ['malware', 'broken', 'inappropriate', 'policy', 'other'] as const;
const FEEDBACK_CATEGORIES = ['bug', 'idea', 'question', 'other'] as const;

function readRawBody(req: NodeRequest): Promise<string> {
  return new Promise((resolve, reject) => {
    if (req.body !== undefined) {
      if (typeof req.body === 'string') {
        resolve(req.body);
        return;
      }
      try {
        resolve(JSON.stringify(req.body));
      } catch {
        reject(new Error('Invalid body'));
      }
      return;
    }
    const chunks: Buffer[] = [];
    let size = 0;
    req.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > 64 * 1024) {
        req.destroy();
        reject(new Error('Request body too large.'));
        return;
      }
      chunks.push(Buffer.from(chunk));
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function sendJson(res: ServerResponse, status: number, body: Record<string, unknown>): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.end(JSON.stringify(body));
}

function clientIp(req: IncomingMessage): string {
  const forwarded = req.headers['x-forwarded-for'];
  const first = Array.isArray(forwarded) ? forwarded[0] : forwarded;
  return (first ?? req.headers['x-real-ip'] ?? '').toString().split(',')[0].trim() || 'unknown';
}

function text(value: unknown, max: number): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

function oneOf<T extends string>(value: unknown, allowed: readonly T[], label: string): T {
  const pick = text(value, 40).toLowerCase();
  if (!(allowed as readonly string[]).includes(pick)) fail(`${label} must be one of: ${allowed.join(', ')}.`);
  return pick as T;
}

/** Returns the signed-in user when a bearer token is sent; anonymous visitors have none. */
async function optionalUser(req: NodeRequest): Promise<{ id: string; email: string | null } | null> {
  const authorization = req.headers.authorization;
  if (!authorization) return null;
  const user = await authenticateSupabaseUser(authorization);
  return { id: user.id, email: user.email ? user.email.toLowerCase() : null };
}

async function reportApp(req: NodeRequest, body: Body, ipHash: string): Promise<Record<string, unknown>> {
  const admin = createAdminClient();
  await consumeRateLimit(admin, `public:report:ip:${ipHash}`, 10, 3600);

  const applicationId = text(body.applicationId, 40);
  if (!UUID_RE.test(applicationId)) fail('Choose the app you want to report.');
  const reason = oneOf(body.reason, REPORT_REASONS, 'reason');
  const details = text(body.details, 2000);
  const user = await optionalUser(req);

  const { data: app, error: appError } = await admin
    .from('applications')
    .select('id')
    .eq('id', applicationId)
    .maybeSingle();
  if (appError) throw new ApiError(500, `Could not check that listing. ${appError.message}`);
  if (!app) fail('That listing was not found. It may have been removed.', 404);

  if (user) {
    const { data: existing } = await admin
      .from('app_reports')
      .select('id')
      .eq('reporter_user_id', user.id)
      .eq('application_id', applicationId)
      .maybeSingle();
    if (existing) fail('You have already reported this app. The team is looking into it.', 409);
    await consumeRateLimit(admin, `public:report:user:${user.id}`, 5, 3600);
  }

  const { error } = await admin.from('app_reports').insert({
    application_id: applicationId,
    reporter_user_id: user?.id ?? null,
    reporter_email: user?.email ?? null,
    reason,
    details: details || null,
  });
  if (error) {
    if (error.code === '23505') fail('You have already reported this app. The team is looking into it.', 409);
    throw new ApiError(500, `Could not save the report. ${error.message}`);
  }
  return { ok: true, message: 'Thanks. The moderation team will take a look.' };
}

async function sendFeedback(req: NodeRequest, body: Body, ipHash: string): Promise<Record<string, unknown>> {
  const admin = createAdminClient();
  await consumeRateLimit(admin, `public:feedback:ip:${ipHash}`, 6, 3600);

  const category = oneOf(body.category, FEEDBACK_CATEGORIES, 'category');
  const message = text(body.body, 4000);
  if (message.length < 3) fail('Tell us a little more — at least a few words.');
  const page = text(body.page, 200) || null;
  const user = await optionalUser(req);
  let email: string | null = user?.email ?? null;
  if (!email) {
    const provided = normalizeEmail(body.email);
    if (provided && !validEmail(provided)) fail('Enter a valid email address, or leave it blank.');
    email = provided || null;
  }
  if (email) await consumeRateLimit(admin, `public:feedback:email:${hashIp(email)}`, 3, 600);

  const { error } = await admin.from('feedback').insert({
    user_id: user?.id ?? null,
    email,
    category,
    body: message,
    page,
  });
  if (error) throw new ApiError(500, `Could not save your message. ${error.message}`);
  return { ok: true, message: 'Thanks for telling us. We read every message.' };
}

async function handleRequest(req: NodeRequest, rawBody: string): Promise<Record<string, unknown>> {
  let body: Body = {};
  try {
    body = rawBody ? (JSON.parse(rawBody) as Body) : {};
  } catch {
    fail('Send a valid JSON request.', 400);
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) fail('Send a valid JSON request.', 400);
  const action = text(body.action, 60);
  const ipHash = hashIp(clientIp(req));
  if (action === 'report-app') return reportApp(req, body, ipHash);
  if (action === 'feedback') return sendFeedback(req, body, ipHash);
  fail('Unknown public action.', 404);
}

export default async function handler(req: NodeRequest, res: ServerResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    sendJson(res, 405, { error: 'Use POST for this request.' });
    return;
  }
  let rawBody = '';
  try {
    rawBody = await readRawBody(req);
  } catch {
    sendJson(res, 400, { error: 'Send a valid JSON request.' });
    return;
  }
  try {
    sendJson(res, 200, await handleRequest(req, rawBody));
  } catch (error) {
    if (error instanceof ApiError) {
      sendJson(res, error.status, { error: error.message, errors: error.errors ?? [error.message] });
      return;
    }
    console.error('Public API error:', error instanceof Error ? error.message : error);
    sendJson(res, 500, { error: 'That did not go through. Try again in a moment.' });
  }
}

export const config = { maxDuration: 20 };
