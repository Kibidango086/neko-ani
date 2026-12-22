import type { IncomingMessage, ServerResponse } from 'node:http';
import { AppError } from '../../src/shared/errors.js';

export interface ApiRequest extends IncomingMessage {
  body?: unknown;
  query?: Record<string, string | string[]>;
}

export type ApiResponse = ServerResponse;

const DEFAULT_JSON_LIMIT = 64 * 1024;

export function sendJson(res: ApiResponse, status: number, payload: unknown): void {
  if (res.writableEnded) return;
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(payload));
}

export function sendEmpty(res: ApiResponse, status = 204): void {
  if (res.writableEnded) return;
  res.statusCode = status;
  res.end();
}

function getAllowedOrigins(): string[] {
  const raw = process.env.ALLOWED_ORIGINS?.trim();
  if (!raw) return [];
  return raw
    .split(',')
    .map((s) => s.trim().replace(/\/$/, ''))
    .filter(Boolean);
}

function requestHost(req: ApiRequest): string | null {
  const forwarded = req.headers['x-forwarded-host'];
  const host = (Array.isArray(forwarded) ? forwarded[0] : forwarded) || req.headers.host;
  return host || null;
}

/**
 * 同源优先的 CORS 策略：
 * - 未配置 ALLOWED_ORIGINS 时只允许同源请求（避免默认 Key 被其它网站滥用）
 * - 配置后允许列表中的 Origin（支持 "*"）
 */
export function applyCors(req: ApiRequest, res: ApiResponse): boolean {
  const origin = req.headers.origin;
  const configured = getAllowedOrigins();

  if (!origin) {
    res.setHeader('Access-Control-Allow-Origin', '*');
    return true;
  }

  let allowed = configured.includes('*') || configured.includes(origin.replace(/\/$/, ''));
  if (!allowed && configured.length === 0) {
    try {
      allowed = new URL(origin).host === requestHost(req);
    } catch {
      allowed = false;
    }
  }

  if (allowed) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'POST, GET, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    res.setHeader('Access-Control-Max-Age', '86400');
  }
  return allowed;
}

export function handlePreflight(req: ApiRequest, res: ApiResponse, corsAllowed: boolean): boolean {
  if (req.method !== 'OPTIONS') return false;
  if (!corsAllowed) {
    sendJson(res, 403, { error: 'Origin not allowed' });
    return true;
  }
  sendEmpty(res, 204);
  return true;
}

export async function readJsonBody(req: ApiRequest, maxBytes = DEFAULT_JSON_LIMIT): Promise<unknown> {
  if (req.body !== undefined) {
    if (typeof req.body === 'string') {
      if (Buffer.byteLength(req.body) > maxBytes) {
        throw new AppError('validation', '请求体过大');
      }
      try {
        return JSON.parse(req.body);
      } catch {
        throw new AppError('validation', '请求体不是合法 JSON');
      }
    }
    const size = Buffer.byteLength(JSON.stringify(req.body ?? null));
    if (size > maxBytes) throw new AppError('validation', '请求体过大');
    return req.body;
  }

  const contentLength = Number(req.headers['content-length'] ?? 0);
  if (contentLength > maxBytes) throw new AppError('validation', '请求体过大');

  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    let settled = false;

    const fail = (error: Error) => {
      if (settled) return;
      settled = true;
      reject(error);
    };

    req.on('data', (chunk: Buffer | string) => {
      if (settled) return;
      const buf = typeof chunk === 'string' ? Buffer.from(chunk) : chunk;
      total += buf.length;
      if (total > maxBytes) {
        fail(new AppError('validation', '请求体过大'));
        req.destroy();
        return;
      }
      chunks.push(buf);
    });
    req.on('end', () => {
      if (settled) return;
      settled = true;
      const raw = Buffer.concat(chunks).toString('utf-8').trim();
      if (!raw) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new AppError('validation', '请求体不是合法 JSON'));
      }
    });
    req.on('error', (error) => fail(error));
  });
}

interface RateEntry {
  count: number;
  resetAt: number;
}

const rateStore = new Map<string, RateEntry>();

export function getClientIp(req: ApiRequest): string {
  const forwarded = req.headers['x-forwarded-for'];
  const first = Array.isArray(forwarded) ? forwarded[0] : forwarded?.split(',')[0];
  return (first || req.socket?.remoteAddress || 'unknown').trim();
}

export function rateLimit(
  req: ApiRequest,
  options: { bucket: string; limit: number; windowMs: number },
): { allowed: boolean; retryAfterSec: number } {
  const key = `${options.bucket}:${getClientIp(req)}`;
  const now = Date.now();
  const entry = rateStore.get(key);

  if (!entry || entry.resetAt <= now) {
    rateStore.set(key, { count: 1, resetAt: now + options.windowMs });
    if (rateStore.size > 5000) pruneRateStore(now);
    return { allowed: true, retryAfterSec: 0 };
  }

  entry.count++;
  if (entry.count > options.limit) {
    return { allowed: false, retryAfterSec: Math.max(1, Math.ceil((entry.resetAt - now) / 1000)) };
  }
  return { allowed: true, retryAfterSec: 0 };
}

function pruneRateStore(now: number): void {
  for (const [key, entry] of rateStore) {
    if (entry.resetAt <= now) rateStore.delete(key);
  }
}
