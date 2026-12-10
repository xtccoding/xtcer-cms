/**
 * API 端点通用工具：JSON 响应、安全限长读体、CSRF 同源校验、D1 固定窗口限流、东八区日期。
 */
import type { ContentfulStatusCode } from 'hono/utils/http-status'
import type { AppContext, Env } from '../types'
import { getClientIp } from './interactions'
import { sha256Hex } from './auth'

export const JSON_HEADERS: Record<string, string> = {
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
}

export function json(body: unknown, status = 200, extraHeaders?: Record<string, string>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: extraHeaders ? { ...JSON_HEADERS, ...extraHeaders } : JSON_HEADERS,
  })
}

/**
 * 通过 Hono Context 返回 JSON（保留 setCookie / deleteCookie / c.header 设置的响应头）。
 */
export function cJson(
  c: AppContext,
  body: unknown,
  status: ContentfulStatusCode = 200,
  extraHeaders?: Record<string, string>,
): Response {
  const headers = extraHeaders ? { ...JSON_HEADERS, ...extraHeaders } : JSON_HEADERS
  for (const [k, v] of Object.entries(headers)) {
    if (k.toLowerCase() !== 'content-type') c.header(k, v)
  }
  return c.json(body, status)
}

const BODY_MAX_BYTES = 8 * 1024

export type JsonRead = { ok: true; data: any } | { ok: false; response: Response }

export async function readJson(request: Request, maxBytes = BODY_MAX_BYTES): Promise<JsonRead> {
  const contentType = request.headers.get('content-type') || ''
  if (!contentType.toLowerCase().includes('application/json')) {
    return { ok: false, response: json({ error: 'unsupported content type' }, 415) }
  }
  const declared = Number.parseInt(request.headers.get('content-length') || '0', 10)
  if (Number.isFinite(declared) && declared > maxBytes) {
    return { ok: false, response: json({ error: 'payload too large' }, 413) }
  }
  let text: string
  try {
    text = await request.text()
  } catch {
    return { ok: false, response: json({ error: 'invalid body' }, 400) }
  }
  if (text.length > maxBytes) {
    return { ok: false, response: json({ error: 'payload too large' }, 413) }
  }
  try {
    return { ok: true, data: JSON.parse(text || '{}') }
  } catch {
    return { ok: false, response: json({ error: 'invalid json' }, 400) }
  }
}

export function isSameOrigin(request: Request, url: URL): boolean {
  const origin = request.headers.get('origin')
  if (origin) {
    try {
      return new URL(origin).host === url.host
    } catch {
      return false
    }
  }
  const site = request.headers.get('sec-fetch-site')
  if (site && site !== 'same-origin' && site !== 'same-site' && site !== 'none') {
    return false
  }
  return true
}

export function rejectCrossOrigin(request: Request, url: URL): Response | null {
  if (isSameOrigin(request, url)) return null
  return json({ error: 'cross-origin request rejected' }, 403)
}

export async function allowRequest(
  env: Env | undefined,
  request: Request,
  action: string,
  limit: number,
  windowSec: number,
): Promise<boolean> {
  const d1 = env?.DB
  if (!d1) return true

  const key = await sha256Hex(`${action}:${getClientIp(request)}`)
  const now = Math.floor(Date.now() / 1000)
  const windowStart = now - (now % windowSec)

  try {
    await d1
      .prepare(
        `INSERT INTO rate_limits (key, window_start, count) VALUES (?, ?, 1)
         ON CONFLICT(key) DO UPDATE SET
           count = CASE WHEN window_start = ? THEN count + 1 ELSE 1 END,
           window_start = ?`,
      )
      .bind(key, windowStart, windowStart, windowStart)
      .run()
    const row = await d1
      .prepare('SELECT count FROM rate_limits WHERE key = ?')
      .bind(key)
      .first<{ count: number }>()
    return Number(row?.count ?? 0) <= limit
  } catch {
    return true // fail open
  }
}

/** 东八区（Asia/Shanghai）日期字符串 YYYY-MM-DD。 */
export function siteDay(date: Date = new Date()): string {
  const bj = new Date(date.getTime() + 8 * 60 * 60 * 1000)
  return bj.toISOString().slice(0, 10)
}

export function shiftDay(day: string, deltaDays: number): string {
  const t = Date.parse(`${day}T00:00:00Z`)
  return new Date(t + deltaDays * 86_400_000).toISOString().slice(0, 10)
}

export function previousDay(day: string): string {
  return shiftDay(day, -1)
}
