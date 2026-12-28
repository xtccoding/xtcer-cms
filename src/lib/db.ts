/**
 * D1 + Drizzle 客户端（显式传 env，零全局可变状态）。
 */
import { drizzle, type DrizzleD1Database } from 'drizzle-orm/d1'
import * as schema from './schema'
import type { Env } from '../types'

export type Db = DrizzleD1Database<typeof schema>

const dbCache = new WeakMap<object, Db>()

// D1 熔断器（isolate 内存级）：
// 遇到 D1 免费额度超限(7500)或单查询超时，熔断 60s，期间所有查询毫秒级快速失败，
// 防止首页并发查询被 D1 惩罚性排队拖住 20~30 秒；D1 恢复后 60s 内自动半开探测并自愈。
let d1CircuitOpenUntil = 0
const D1_CIRCUIT_MS = 60_000
const D1_QUERY_TIMEOUT_MS = 8_000

export function isD1QuotaError(err: unknown): boolean {
  const msg = String((err as any)?.message || err || '')
  return /7500|free tier|row read limit|daily row read/i.test(msg)
}

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`D1 query timeout after ${ms}ms`)), ms)
    p.then(
      (v) => { clearTimeout(timer); resolve(v) },
      (e) => { clearTimeout(timer); reject(e) },
    )
  })
}

function wrapD1(raw: D1Database): D1Database {
  if ((raw as any).__d1CircuitWrapped) return raw
  const wrapStmt = (stmt: any): any =>
    new Proxy(stmt, {
      get(target, prop, receiver) {
        if (prop === 'bind') {
          return (...args: any[]) => wrapStmt(target.bind(...args))
        }
        if (prop === 'first' || prop === 'all' || prop === 'raw' || prop === 'run') {
          return (...args: any[]) => {
            if (Date.now() < d1CircuitOpenUntil) {
              return Promise.reject(new Error('D1 quota circuit breaker open (fast fallback)'))
            }
            const p = withTimeout(Promise.resolve(target[prop](...args)), D1_QUERY_TIMEOUT_MS)
            return p.catch((err) => {
              if (isD1QuotaError(err) || /timeout after/i.test(String(err?.message || ''))) {
                d1CircuitOpenUntil = Date.now() + D1_CIRCUIT_MS
              }
              throw err
            })
          }
        }
        const v = Reflect.get(target, prop, target)
        return typeof v === 'function' ? v.bind(target) : v
      },
    })

  const proxy = new Proxy(raw, {
    get(target, prop) {
      if (prop === '__d1CircuitWrapped') return true
      if (prop === 'prepare') {
        return (sql: string) => {
          if (Date.now() < d1CircuitOpenUntil) throw new Error('D1 quota circuit breaker open (fast fallback)')
          return wrapStmt(target.prepare(sql))
        }
      }
      if (prop === 'batch') {
        return async (stmts: any[]) => {
          if (Date.now() < d1CircuitOpenUntil) throw new Error('D1 quota circuit breaker open')
          try {
            return await withTimeout(Promise.resolve(target.batch(stmts)), D1_QUERY_TIMEOUT_MS)
          } catch (err) {
            if (isD1QuotaError(err)) d1CircuitOpenUntil = Date.now() + D1_CIRCUIT_MS
            throw err
          }
        }
      }
      const v = Reflect.get(target, prop, target)
      return typeof v === 'function' ? v.bind(target) : v
    },
  })
  return proxy as unknown as D1Database
}

export function getDb(env?: Env): Db {
  const d1 = env?.DB
  if (!d1) {
    throw new Error('D1 绑定 DB 未配置：请检查 wrangler.toml 的 [[d1_databases]] 与 Pages 绑定')
  }
  const hit = dbCache.get(d1)
  if (hit) return hit
  const db = drizzle(wrapD1(d1), { schema })
  dbCache.set(d1, db)
  return db
}

export function getD1(env?: Env): D1Database {
  const d1 = env?.DB
  if (!d1) {
    throw new Error('D1 绑定 DB 未配置')
  }
  return wrapD1(d1)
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
