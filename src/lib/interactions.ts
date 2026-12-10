/**
 * 互动功能（点赞 / 评论 / 反馈）共用的纯函数校验与 IP 哈希工具。
 */
import type { Env } from '../types'

const CONTROL_CHARS = /[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g
const UUID_RE = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/
const SLUG_RE = /^[A-Za-z0-9_-]+$/

export const TARGET_MAX_LEN = 64
export const MESSAGE_MIN_LEN = 1
export const MESSAGE_MAX_LEN = 500
export const CONTACT_MAX_LEN = 128
export const PATH_MAX_LEN = 256

export const JSON_HEADERS: Record<string, string> = {
  'Content-Type': 'application/json; charset=utf-8',
}

export function getClientIp(request: Request): string {
  const cf = request.headers.get('cf-connecting-ip')
  if (cf && cf.trim()) return cf.trim()
  const xff = request.headers.get('x-forwarded-for')
  if (xff) {
    const first = xff.split(',')[0]?.trim()
    if (first) return first
  }
  return 'unknown'
}

export async function hashIp(ip: string, salt: string): Promise<string> {
  const data = new TextEncoder().encode(`${salt}:${ip}`)
  const digest = await crypto.subtle.digest('SHA-256', data)
  const bytes = new Uint8Array(digest)
  let hex = ''
  for (const b of bytes) hex += b.toString(16).padStart(2, '0')
  return hex
}

/** fail closed：未配置 LIKE_SALT 返回 null。 */
export function resolveSalt(env?: Env): string | null {
  const salt = env?.LIKE_SALT
  if (typeof salt !== 'string' || salt.trim().length === 0) return null
  return salt
}

export function validateTarget(input: unknown): string | null {
  if (typeof input !== 'string') return null
  const target = input.trim()
  if (target.length === 0 || target.length > TARGET_MAX_LEN) return null
  if (!UUID_RE.test(target) && !SLUG_RE.test(target)) return null
  return target
}

export function isValidUuid(input: unknown): input is string {
  return typeof input === 'string' && UUID_RE.test(input)
}

export function validateMessage(input: unknown): string | null {
  if (typeof input !== 'string') return null
  const cleaned = input.replace(CONTROL_CHARS, '').trim()
  if (cleaned.length < MESSAGE_MIN_LEN || cleaned.length > MESSAGE_MAX_LEN) return null
  return cleaned
}

export function sanitizeOptionalText(input: unknown, maxLen: number): string | null {
  if (typeof input !== 'string') return null
  const cleaned = input.replace(CONTROL_CHARS, '').trim()
  if (cleaned.length === 0) return null
  return cleaned.slice(0, maxLen)
}
