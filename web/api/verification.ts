import type { IncomingMessage, ServerResponse } from 'node:http';
import { createClient } from '@supabase/supabase-js';
import { createAdminClient, optionalEnv, supabaseCredentials } from '../server/config.js';
import { ApiError, fail } from '../server/errors.js';
import { finalizeSubmission, revokeReportToken } from '../server/finalize.js';
import {
  assertResolvesToPublicHost,
  safeJsonPost,
  validatePublicHttpsUrl,
  verifyInternalSignature,
} from '../server/security.js';

type NodeRequest = IncomingMessage & { body?: unknown };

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
      if (size > 1024 * 1024) {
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

function defaultSecret(): string {
  const secret = optionalEnv('VERIFICATION_INTERNAL_SECRET');
  if (!secret || secret.length < 32) {
    fail('VERIFICATION_INTERNAL_SECRET must be set to a random value of at least 32 characters.', 500);
  }
  return secret;
}

async function authenticateAdmin(authorization: string | undefined): Promise<{ email: string; userId: string }> {
  if (!authorization?.startsWith('Bearer ')) fail('Sign in as an administrator.', 401);
  const token = authorization.slice(7).trim();
  if (!token) fail('Sign in as an administrator.', 401);
  const allowlist = (process.env.ADMIN_EMAILS || '')
    .split(',')
    .map((entry) => entry.trim().toLowerCase())
    .filter(Boolean);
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

function aiEncryptionSecret(): string {
  const secret = optionalEnv('AI_PROVIDER_ENCRYPTION_KEY') || optionalEnv('VERIFICATION_INTERNAL_SECRET');
  if (!secret || secret.length < 16) {
    fail('AI_PROVIDER_ENCRYPTION_KEY or VERIFICATION_INTERNAL_SECRET must be configured before saving AI providers.', 500);
  }
  return secret;
}

async function validateProviderBaseUrl(value: unknown): Promise<string> {
  const raw = typeof value === 'string' ? value.trim() : '';
  if (!raw || raw.length > 500) fail('Provider base URL is required.');
  const url = validatePublicHttpsUrl(raw, 'Provider base URL');
  // Reject hostnames that resolve into private/reserved space before saving,
  // so the stored URL can never turn the server-side provider test into an
  // internal request.
  await assertResolvesToPublicHost(url.hostname, 'Provider base URL');
  return raw.replace(/\/+$/, '');
}

function providerShape(row: Record<string, unknown>): Record<string, unknown> {
  return {
    id: row.id,
    name: row.name,
    base_url: row.base_url,
    model_id: row.model_id,
    api_key_hint: row.api_key_hint ?? null,
    priority: row.priority,
    enabled: row.enabled,
    extra_headers: row.extra_headers ?? {},
    timeout_seconds: row.timeout_seconds,
    last_tested_at: row.last_tested_at ?? null,
    last_test_status: row.last_test_status ?? null,
    last_test_error: row.last_test_error ?? null,
    created_at: row.created_at ?? null,
    updated_at: row.updated_at ?? null,
  };
}

async function handleAiAdminAction(action: string, adminUser: { email: string }, parsed: Record<string, unknown>): Promise<{ status: number; body: Record<string, unknown> }> {
  const admin = createAdminClient();
  const secret = aiEncryptionSecret();

  if (action === 'ai-providers-list') {
    const { data, error } = await admin.rpc('list_ai_providers', { p_secret: secret, p_include_key: false });
    if (error) throw new ApiError(500, `Could not load AI providers. ${error.message}`);
    const rows = Array.isArray(data) ? (data as Record<string, unknown>[]) : [];
    return {
      status: 200,
      body: {
        admin: adminUser.email,
        encryption_configured: true,
        providers: rows.map(providerShape),
      },
    };
  }

  if (action === 'ai-provider-save') {
    const idRaw = typeof parsed.id === 'string' ? parsed.id.trim() : '';
    if (idRaw && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(idRaw)) {
      fail('Provider id is not valid.');
    }
    const name = typeof parsed.name === 'string' ? parsed.name.trim() : '';
    if (name.length < 1 || name.length > 80) fail('Provider name must be between 1 and 80 characters.');
    const baseUrl = await validateProviderBaseUrl(parsed.base_url);
    const modelId = typeof parsed.model_id === 'string' ? parsed.model_id.trim() : '';
    if (modelId.length < 1 || modelId.length > 200) fail('Model id must be between 1 and 200 characters.');
    const apiKey = typeof parsed.api_key === 'string' ? parsed.api_key.trim() : '';
    if (!idRaw && apiKey.length < 8) fail('API key is required for a new provider.');
    if (apiKey.length > 500) fail('API key is too long.');
    const priorityRaw = Number(parsed.priority ?? 100);
    const priority = Number.isInteger(priorityRaw) && priorityRaw >= 0 && priorityRaw <= 9999 ? priorityRaw : 100;
    const enabled = parsed.enabled === undefined ? true : Boolean(parsed.enabled);
    const timeoutRaw = Number(parsed.timeout_seconds ?? 45);
    const timeoutSeconds = Number.isInteger(timeoutRaw) && timeoutRaw >= 5 && timeoutRaw <= 180 ? timeoutRaw : 45;
    const extraHeadersRaw = parsed.extra_headers && typeof parsed.extra_headers === 'object' && !Array.isArray(parsed.extra_headers)
      ? (parsed.extra_headers as Record<string, unknown>)
      : {};
    const extraHeaders: Record<string, string> = {};
    for (const [header, value] of Object.entries(extraHeadersRaw).slice(0, 20)) {
      if (!/^[A-Za-z0-9-]{1,64}$/.test(header) || typeof value !== 'string' || value.length > 500) {
        fail('extra_headers must map valid header names to short string values.');
      }
      if (header.toLowerCase() === 'authorization') fail('Do not put Authorization in extra_headers; use api_key.');
      extraHeaders[header] = value;
    }
    const { data, error } = await admin.rpc('save_ai_provider', {
      p_secret: secret,
      p_id: idRaw || null,
      p_name: name,
      p_base_url: baseUrl,
      p_model_id: modelId,
      p_api_key: apiKey || null,
      p_priority: priority,
      p_enabled: enabled,
      p_extra_headers: extraHeaders,
      p_timeout_seconds: timeoutSeconds,
    });
    if (error) {
      if (/already exists/i.test(error.message)) fail('An AI provider with that name already exists.', 409);
      fail(`Could not save the AI provider. ${error.message}`, 400);
    }
    const row = Array.isArray(data) ? (data[0] as Record<string, unknown> | undefined) : (data as Record<string, unknown> | null);
    if (!row) throw new ApiError(500, 'The AI provider was saved but could not be read back.');
    return { status: 200, body: { ok: true, provider: providerShape(row) } };
  }

  if (action === 'ai-provider-delete') {
    const id = typeof parsed.id === 'string' ? parsed.id.trim() : '';
    if (!id) fail('Provider id is required.');
    const { data, error } = await admin.rpc('delete_ai_provider', { p_id: id });
    if (error) throw new ApiError(500, `Could not delete the AI provider. ${error.message}`);
    if (data === false) fail('That AI provider was not found.', 404);
    return { status: 200, body: { ok: true, deleted: true } };
  }

  if (action === 'ai-provider-test') {
    const id = typeof parsed.id === 'string' ? parsed.id.trim() : '';
    if (!id) fail('Provider id is required.');
    const { data, error } = await admin.rpc('list_ai_providers', { p_secret: secret, p_include_key: true });
    if (error) throw new ApiError(500, `Could not load AI providers. ${error.message}`);
    const rows = Array.isArray(data) ? (data as Record<string, unknown>[]) : [];
    const provider = rows.find((row) => String(row.id) === id);
    if (!provider) fail('That AI provider was not found.', 404);
    const apiKey = typeof provider.api_key === 'string' ? provider.api_key : '';
    if (!apiKey) fail('The provider has no stored API key.');
    const baseUrl = String(provider.base_url ?? '').replace(/\/+$/, '');
    const endpoint = /\/chat\/completions$/i.test(baseUrl) ? baseUrl : `${baseUrl}/chat/completions`;
    const extraHeaders = (provider.extra_headers && typeof provider.extra_headers === 'object'
      ? provider.extra_headers
      : {}) as Record<string, string>;
    const timeout = Math.min(120, Math.max(5, Number(provider.timeout_seconds ?? 45)));
    const started = Date.now();
    let ok = false;
    let errorMessage = '';
    let replyPreview = '';
    let responseModel = String(provider.model_id ?? '');
    try {
      // DNS-pinned, redirect-free request: the stored API key is only ever sent
      // to a validated public address of the configured host.
      const response = await safeJsonPost(endpoint, {
        label: 'Provider base URL',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          ...extraHeaders,
        },
        body: {
          model: provider.model_id,
          messages: [
            { role: 'system', content: 'Reply with the single word OK.' },
            { role: 'user', content: 'Connection test.' },
          ],
          max_tokens: 8,
          temperature: 0,
        },
        timeoutMs: timeout * 1000,
      });
      let payload: Record<string, unknown> = {};
      try {
        payload = JSON.parse(response.body.toString('utf8') || '{}') as Record<string, unknown>;
      } catch {
        payload = {};
      }
      if (response.status < 200 || response.status >= 300) {
        const err = (payload.error as Record<string, unknown> | undefined)?.message ?? payload.message ?? `HTTP ${response.status}`;
        errorMessage = String(err).slice(0, 300);
      } else {
        ok = true;
        const choices = Array.isArray(payload.choices) ? payload.choices : [];
        const message = (choices[0] as Record<string, unknown> | undefined)?.message as Record<string, unknown> | undefined;
        replyPreview = typeof message?.content === 'string' ? message.content.trim().slice(0, 120) : '';
        if (typeof payload.model === 'string') responseModel = payload.model;
      }
    } catch (error) {
      errorMessage = (error instanceof Error ? error.message : 'Provider test failed.').slice(0, 300);
    }
    const latency = Date.now() - started;
    await admin
      .from('ai_provider_config')
      .update({
        last_tested_at: new Date().toISOString(),
        last_test_status: ok ? 'success' : 'failed',
        last_test_error: ok ? null : errorMessage,
      })
      .eq('id', id);
    return {
      status: 200,
      body: {
        ok,
        provider: providerShape(provider),
        latency_ms: latency,
        response_model: responseModel,
        reply_preview: replyPreview,
        error: ok ? null : errorMessage,
      },
    };
  }

  fail('Unknown verification action.', 404);
}

async function handleRequest(req: NodeRequest, rawBody: string): Promise<{ status: number; body: Record<string, unknown> }> {
  let parsed: Record<string, unknown>;
  try {
    parsed = rawBody.trim() ? (JSON.parse(rawBody) as Record<string, unknown>) : {};
  } catch {
    fail('Send a valid JSON request body.');
  }
  const action = typeof parsed.action === 'string' ? parsed.action.trim() : '';

  if (action === 'finalize') {
    const secret = defaultSecret();
    const signature = req.headers['x-meowpack-signature'];
    const timestamp = req.headers['x-meowpack-timestamp'];
    const sig = Array.isArray(signature) ? signature[0] : signature;
    const ts = Array.isArray(timestamp) ? timestamp[0] : timestamp;
    if (!verifyInternalSignature(secret, ts, sig, rawBody, 300)) {
      fail('Internal request signature is missing or invalid.', 401);
    }
    const submissionId = typeof parsed.submissionId === 'string' ? parsed.submissionId.trim() : '';
    if (!submissionId) fail('submissionId is required.');
    const admin = createAdminClient();
    const result = await finalizeSubmission({ admin, submissionId });
    return { status: 200, body: { ok: true, result } };
  }

  if (action === 'admin-list') {
    const adminUser = await authenticateAdmin(req.headers.authorization);
    const admin = createAdminClient();
    const statusFilter = typeof parsed.status === 'string' ? parsed.status.trim() : 'manual_review';
    let query = admin
      .from('verification_submissions')
      .select('id, submission_ref, application_id, developer_id, developer_email, kind, status, decision, decision_reason, risk_score, package_name, version_name, version_code, apk_sha256, created_at, updated_at, completed_at, published_at, github_release_url')
      .order('created_at', { ascending: false })
      .limit(100);
    if (statusFilter && statusFilter !== 'all') query = query.eq('status', statusFilter);
    const { data, error } = await query;
    if (error) throw new ApiError(500, `Could not list submissions. ${error.message}`);
    const rows = data ?? [];
    const ids = rows.map((row) => row.id);
    let counts: Record<string, Record<string, number>> = {};
    if (ids.length) {
      const { data: findings } = await admin
        .from('security_findings')
        .select('submission_id, severity')
        .in('submission_id', ids)
        .eq('resolved', false);
      counts = {};
      for (const finding of findings ?? []) {
        const key = String(finding.submission_id);
        counts[key] = counts[key] ?? {};
        counts[key][String(finding.severity)] = (counts[key][String(finding.severity)] ?? 0) + 1;
      }
    }
    return {
      status: 200,
      body: {
        admin: adminUser.email,
        submissions: rows.map((row) => ({ ...row, findings_by_severity: counts[String(row.id)] ?? {} })),
      },
    };
  }

  if (action === 'admin-decision') {
    const adminUser = await authenticateAdmin(req.headers.authorization);
    const submissionId = typeof parsed.submissionId === 'string' ? parsed.submissionId.trim() : '';
    const decision = typeof parsed.decision === 'string' ? parsed.decision.trim() : '';
    const reason = typeof parsed.reason === 'string' ? parsed.reason.trim().slice(0, 1000) : '';
    if (!submissionId) fail('submissionId is required.');
    if (decision !== 'approved' && decision !== 'rejected') fail('Admin decision must be approved or rejected.');
    if (!reason) fail('A written reason is required for an administrator decision.');
    const admin = createAdminClient();
    const result = await finalizeSubmission({
      admin,
      submissionId,
      overrideDecision: decision,
      overrideReason: reason,
      decidedBy: `admin:${adminUser.email}`,
    });
    return { status: 200, body: { ok: true, result } };
  }

  if (action === 'admin-revoke-report') {
    await authenticateAdmin(req.headers.authorization);
    const reportRef = typeof parsed.reportRef === 'string' ? parsed.reportRef.trim() : '';
    if (!reportRef) fail('reportRef is required.');
    const admin = createAdminClient();
    const revoked = await revokeReportToken(admin, reportRef);
    if (!revoked) fail('That report was not found.', 404);
    return { status: 200, body: { ok: true, revoked: true } };
  }

  if (action.startsWith('ai-provider')) {
    const adminUser = await authenticateAdmin(req.headers.authorization);
    return handleAiAdminAction(action, adminUser, parsed);
  }

  fail('Unknown verification action.', 404);
}

export default async function handler(req: NodeRequest, res: ServerResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    sendJson(res, 405, { error: 'Use POST for verification requests.' });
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
    const result = await handleRequest(req, rawBody);
    sendJson(res, result.status, result.body);
  } catch (error) {
    if (error instanceof ApiError) {
      sendJson(res, error.status, { error: error.message, errors: error.errors ?? [error.message] });
      return;
    }
    const message = error instanceof Error ? error.message : 'Unexpected verification error.';
    console.error('Verification API error:', message);
    sendJson(res, 500, { error: 'The verification service hit an unexpected error. Try again in a moment.' });
  }
}

export const config = { maxDuration: 60 };
