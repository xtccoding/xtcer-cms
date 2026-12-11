/**
 * 统一鉴权与密码工具（后台管理 + 外部推送 + 用户 PBKDF2 会话）。
 * 纯 Web Crypto + Hono Cookie，零第三方依赖。
 */
import { getCookie, setCookie, deleteCookie } from 'hono/cookie'
import type { AppContext, CookieJar, Env } from '../types'

export const ADMIN_COOKIE = 'admin_auth'
export const USER_COOKIE = 'xt_session'
export const SESSION_MAX_AGE = 60 * 60 * 24 * 30 // 30 天

const PBKDF2_ITERATIONS = 100_000
const USERNAME_RE = /^[a-zA-Z0-9_\u4e00-\u9fa5]{2,20}$/

export const ADMIN_SESSION_TTL = 60 * 60 * 24 * 7 // 7 天

export function cookieJar(c: AppContext): CookieJar {
  const isHttps = c.req.url.startsWith('https://')
  return {
    get: (name) => getCookie(c, name),
    set: (name, value, maxAgeSec = SESSION_MAX_AGE, sameSite: 'Lax' | 'Strict' = 'Lax') => {
      setCookie(c, name, value, {
        path: '/',
        httpOnly: true,
        secure: isHttps,
        sameSite,
        maxAge: maxAgeSec,
      })
    },
    delete: (name) => {
      deleteCookie(c, name, {
        path: '/',
        httpOnly: true,
        secure: isHttps,
        sameSite: 'Strict',
      })
    },
  }
}

export function resolveAdminPassword(env?: Env): string | null {
  const p = env?.ADMIN_PASSWORD
  return typeof p === 'string' && p.length > 0 ? p : null
}

export function resolveAdminPath(env?: Env): string {
  const raw = typeof env?.ADMIN_PATH === 'string' ? env.ADMIN_PATH.trim() : ''
  if (!raw || raw === '/admin') return '/admin'
  return raw.startsWith('/') ? raw.replace(/\/+$/, '') : `/${raw.replace(/\/+$/, '')}`
}

async function hmacSha256Hex(secret: string, message: string): Promise<string> {
  const enc = new TextEncoder()
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  )
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(message))
  return toHex(new Uint8Array(sig))
}

/** 签发带过期时间的 HMAC-SHA256 管理员会话令牌（Cookie 中绝不保存明文密码）。 */
export async function signAdminSession(
  env?: Env,
  ttlSec = ADMIN_SESSION_TTL,
): Promise<string | null> {
  const password = resolveAdminPassword(env)
  if (!password) return null
  const exp = Math.floor(Date.now() / 1000) + ttlSec
  const signingKey = `xtcer-admin-v2:${password}:${env?.LIKE_SALT || ''}`
  const sig = await hmacSha256Hex(signingKey, `v2.${exp}`)
  return `v2.${exp}.${sig}`
}

/** 校验管理员 HMAC 会话令牌与服务端过期时间。 */
export async function verifyAdminSession(token: string, env?: Env): Promise<boolean> {
  const password = resolveAdminPassword(env)
  if (!password || !token) return false
  const parts = token.split('.')
  if (parts.length !== 3 || parts[0] !== 'v2') return false
  const exp = Number.parseInt(parts[1], 10)
  if (!Number.isFinite(exp) || exp <= Math.floor(Date.now() / 1000)) return false
  const signingKey = `xtcer-admin-v2:${password}:${env?.LIKE_SALT || ''}`
  const expected = await hmacSha256Hex(signingKey, `v2.${exp}`)
  return timingSafeEqual(parts[2], expected)
}

export function isAdmin(c: AppContext): boolean {
  return c.get('adminVerified') === true
}

export function isFeedKey(c: AppContext): boolean {
  const configured = c.env?.FEED_API_KEY
  if (typeof configured !== 'string' || configured.length === 0) return false
  const header = c.req.header('X-Feed-Key') || ''
  return header.length > 0 && timingSafeEqual(header, configured)
}

export function isAdminOrFeed(c: AppContext): boolean {
  return isAdmin(c) || isFeedKey(c)
}

export function isUploadKey(c: AppContext): boolean {
  const configured = c.env?.UPLOAD_API_KEY
  if (typeof configured !== 'string' || configured.length === 0) return false
  const auth = c.req.header('Authorization') || ''
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : auth
  return token.length > 0 && timingSafeEqual(token, configured)
}

// ---------------------------------------------------------------- Crypto helpers

function toHex(bytes: Uint8Array): string {
  let out = ''
  for (let i = 0; i < bytes.length; i++) out += bytes[i].toString(16).padStart(2, '0')
  return out
}

function fromHex(hex: string): Uint8Array<ArrayBuffer> | null {
  if (hex.length % 2 !== 0 || !/^[0-9a-fA-F]+$/.test(hex)) return null
  const buf = new ArrayBuffer(hex.length / 2)
  const out = new Uint8Array(buf)
  for (let i = 0; i < out.length; i++) {
    out[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16)
  }
  return out
}

export function randomHex(byteLength = 32): string {
  const bytes = new Uint8Array(byteLength)
  crypto.getRandomValues(bytes)
  return toHex(bytes)
}

export async function sha256Hex(input: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input))
  return toHex(new Uint8Array(digest))
}

export function timingSafeEqual(a: string, b: string): boolean {
  const max = Math.max(a.length, b.length)
  let diff = a.length ^ b.length
  for (let i = 0; i < max; i++) {
    diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0)
  }
  return diff === 0
}

async function derive(
  password: string,
  salt: Uint8Array<ArrayBuffer>,
  iterations: number,
): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveBits'],
  )
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations },
    key,
    256,
  )
  return toHex(new Uint8Array(bits))
}

export async function hashPassword(password: string): Promise<{ hash: string; salt: string }> {
  const buf = new ArrayBuffer(16)
  const saltBytes = new Uint8Array(buf)
  crypto.getRandomValues(saltBytes)
  const salt = toHex(saltBytes)
  const hash = await derive(password, saltBytes, PBKDF2_ITERATIONS)
  return { hash: `pbkdf2-sha256$${PBKDF2_ITERATIONS}$${hash}`, salt }
}

export async function verifyPassword(
  password: string,
  storedHash: string,
  saltHex: string,
): Promise<boolean> {
  const parts = storedHash.split('$')
  if (parts.length !== 3 || parts[0] !== 'pbkdf2-sha256') return false
  const iterations = Number.parseInt(parts[1], 10)
  if (!Number.isFinite(iterations) || iterations < 10_000 || iterations > 1_000_000) return false
  const saltBytes = fromHex(saltHex)
  if (!saltBytes || saltBytes.length < 8) return false
  const candidate = await derive(password, saltBytes, iterations)
  return timingSafeEqual(candidate, parts[2])
}

export function validateUsername(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  const name = raw.trim()
  return USERNAME_RE.test(name) ? name : null
}

export function validatePassword(raw: unknown): string | null {
  if (typeof raw !== 'string') return '请输入密码'
  if (raw.length < 8) return '密码至少 8 位'
  if (raw.length > 72) return '密码不能超过 72 位'
  return null
}
