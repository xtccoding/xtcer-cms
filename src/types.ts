import type { Context } from 'hono'

declare global {
  const __ASSET_VERSION__: string | undefined
}

export interface Env {
  DB?: D1Database
  ADMIN_PASSWORD?: string
  ADMIN_PATH?: string
  FEED_API_KEY?: string
  LIKE_SALT?: string
  UPLOAD_API_KEY?: string
  CEREBRAS_API_KEY?: string
  R2_ACCOUNT_ID?: string
  R2_ACCESS_KEY_ID?: string
  R2_SECRET_ACCESS_KEY?: string
  R2_BUCKET_NAME?: string
  R2_PUBLIC_URL?: string
  [key: string]: unknown
}

export interface AppVariables {
  adminBase: string
  adminVerified?: boolean
}

export type AppConfig = {
  Bindings: Env
  Variables: AppVariables
}

export type AppContext = Context<AppConfig>

export interface CookieJar {
  get(name: string): string | undefined
  set(name: string, value: string, maxAgeSec?: number, sameSite?: 'Lax' | 'Strict'): void
  delete(name: string): void
}

export function assetVersion(): string {
  try {
    return typeof __ASSET_VERSION__ === 'string' && __ASSET_VERSION__ ? __ASSET_VERSION__ : 'v2'
  } catch {
    return 'v2'
  }
}

export function getWaitUntil(c: AppContext): ((p: Promise<unknown>) => void) | undefined {
  try {
    const ctx = c.executionCtx
    if (ctx && typeof ctx.waitUntil === 'function') {
      return (p) => ctx.waitUntil(p)
    }
  } catch {
    // 非 Workers 运行时（测试环境）无 executionCtx
  }
  return undefined
}
