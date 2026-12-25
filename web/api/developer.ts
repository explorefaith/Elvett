import type { IncomingMessage, ServerResponse } from 'node:http';
import { handleDeveloperRequest } from '../server/developer';

type NodeRequest = IncomingMessage & { body?: unknown };

export const config = { maxDuration: 60 };

async function readBody(req: NodeRequest): Promise<unknown> {
  if (req.body !== undefined) {
    if (typeof req.body === 'string') return JSON.parse(req.body || '{}');
    return req.body;
  }
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += buffer.length;
    if (size > 1024 * 1024) throw new Error('Request body too large.');
    chunks.push(buffer);
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  return raw ? JSON.parse(raw) : {};
}

function send(res: ServerResponse, status: number, body: Record<string, unknown>) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.end(JSON.stringify(body));
}

export default async function handler(req: NodeRequest, res: ServerResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    send(res, 405, { error: 'Use POST for developer studio requests.' });
    return;
  }

  let body: unknown;
  try {
    body = await readBody(req);
  } catch {
    send(res, 400, { error: 'Send a valid JSON request.' });
    return;
  }

  const result = await handleDeveloperRequest({
    authorization: req.headers.authorization,
    body,
  });
  send(res, result.status, result.body);
}
