/**
 * D1 + Drizzle 客户端（显式传 env，零全局可变状态）。
 */
import { drizzle, type DrizzleD1Database } from 'drizzle-orm/d1'
import * as schema from './schema'
import type { Env } from '../types'

export type Db = DrizzleD1Database<typeof schema>

const dbCache = new WeakMap<object, Db>()

export function getDb(env?: Env): Db {
  const d1 = env?.DB
  if (!d1) {
    throw new Error('D1 绑定 DB 未配置：请检查 wrangler.toml 的 [[d1_databases]] 与 Pages 绑定')
  }
  const hit = dbCache.get(d1)
  if (hit) return hit
  const db = drizzle(d1, { schema })
  dbCache.set(d1, db)
  return db
}

export function getD1(env?: Env): D1Database {
  const d1 = env?.DB
  if (!d1) {
    throw new Error('D1 绑定 DB 未配置')
  }
  return d1
}

export function nowIso(): string {
  return new Date().toISOString()
}

export function parseJson<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback
  try {
    const v = JSON.parse(raw)
    return (v ?? fallback) as T
  } catch {
    return fallback
  }
}

export function jsonText(value: unknown): string {
  return JSON.stringify(value ?? null)
}
