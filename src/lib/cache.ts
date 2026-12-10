/**
 * 三层边缘缓存架构：
 *   L1: Isolate 内存 Singleflight 缓存（合并并发回源，防击穿）
 *   L2: Cloudflare Edge Cache API（真 Stale-While-Revalidate + Stale-If-Error，
 *       D1 限流或抖动时仍可继续返回旧副本，彻底避免 500 白屏）
 *   L3: D1 `site_settings` 单行物化快照（读 1 行替代扫 3,000+ 行）
 */

import { assetVersion } from '../types'

interface CacheEntry<T> {
  value: T
  expiresAt: number
}

const memStore = new Map<string, CacheEntry<unknown>>()
const inFlight = new Map<string, Promise<unknown>>()
const MAX_MEM_ENTRIES = 512

const stats = {
  memHits: 0,
  memMisses: 0,
  edgeHits: 0,
  edgeStaleHits: 0,
  edgeMisses: 0,
  startedAt: new Date().toISOString(),
}

export function getCacheTelemetry() {
  return {
    ...stats,
    memEntries: memStore.size,
    inFlight: inFlight.size,
  }
}

function pruneMemStore() {
  if (memStore.size <= MAX_MEM_ENTRIES) return
  const now = Date.now()
  for (const [k, v] of memStore) {
    if (v.expiresAt <= now) memStore.delete(k)
  }
  while (memStore.size > MAX_MEM_ENTRIES) {
    const oldest = memStore.keys().next().value
    if (oldest === undefined) break
    memStore.delete(oldest)
  }
}

export async function memoize<T>(
  key: string,
  ttlMs: number,
  loader: () => Promise<T>,
): Promise<T> {
  const now = Date.now()
  const hit = memStore.get(key)
  if (hit && hit.expiresAt > now) {
    stats.memHits++
    return hit.value as T
  }

  const pending = inFlight.get(key)
  if (pending) return pending as Promise<T>

  stats.memMisses++
  const promise = loader()
    .then((value) => {
      memStore.set(key, { value, expiresAt: Date.now() + ttlMs })
      pruneMemStore()
      return value
    })
    .finally(() => {
      inFlight.delete(key)
    })

  inFlight.set(key, promise)
  return promise
}

export function invalidateMemory(...prefixes: string[]): number {
  if (prefixes.length === 0) {
    const count = memStore.size
    memStore.clear()
    return count
  }
  let removed = 0
  for (const key of memStore.keys()) {
    if (prefixes.some((p) => key === p || key.startsWith(p))) {
      memStore.delete(key)
      removed++
    }
  }
  return removed
}

const ALLOWED_QUERY_PARAMS: Array<{ match: (path: string) => boolean; params: readonly string[] }> = [
  { match: (p) => p === '/posts', params: ['page'] },
  { match: (p) => p === '/feeds', params: ['type', 'page'] },
  { match: (p) => p === '/deals', params: ['view', 'sort', 'f', 'cat', 'page'] },
  { match: (p) => p === '/api/search', params: ['q', 'type', 'page', 'limit', 'sort', 'order', 'format'] },
]

export function normalizeCacheUrl(rawUrl: URL): string {
  const path = rawUrl.pathname
  const clean = new URL(rawUrl.origin + path)
  const rule = ALLOWED_QUERY_PARAMS.find((r) => r.match(path))
  if (rule && rawUrl.search) {
    const entries: Array<[string, string]> = []
    for (const key of rule.params) {
      const val = rawUrl.searchParams.get(key)
      if (val !== null && val !== '') entries.push([key, val.trim()])
    }
    entries.sort((a, b) => a[0].localeCompare(b[0]))
    for (const [k, v] of entries) clean.searchParams.set(k, v)
  }
  return clean.toString()
}

export interface EdgePolicy {
  /** 浏览器/CDN 新鲜期（秒） */
  freshSec: number
  /** 边缘副本最大保留期（含 SWR 宽限，秒） */
  staleSec: number
  /** 是否缓存 3xx 跳转（防枚举不存在标签打爆 D1） */
  cacheRedirects?: boolean
}

export function edgePolicyFor(path: string): EdgePolicy | null {
  if (
    path === '/login' ||
    path === '/register' ||
    path === '/account' ||
    path === '/admin' ||
    path.startsWith('/admin/') ||
    (path.startsWith('/api/') && path !== '/api/search')
  ) {
    return null
  }
  if (path === '/sitemap.xml') return { freshSec: 21600, staleSec: 86400 }
  if (path === '/rss.xml') return { freshSec: 3600, staleSec: 86400 }
  if (path === '/theme.css') return { freshSec: 120, staleSec: 3600 }
  if (path === '/api/search') return { freshSec: 300, staleSec: 3600 }
  if (path.startsWith('/tags')) return { freshSec: 3600, staleSec: 86400, cacheRedirects: true }
  if (/^\/posts\/[^/]+$/.test(path)) return { freshSec: 3600, staleSec: 86400 }
  if (path.startsWith('/s/')) return { freshSec: 600, staleSec: 86400 }
  if (path === '/about' || path === '/contact' || path === '/privacy' || path === '/tos') {
    return { freshSec: 3600, staleSec: 86400 }
  }
  return { freshSec: 300, staleSec: 43200 }
}

const edgeRevalidating = new Set<string>()

function getEdgeCache(): Cache | null {
  try {
    return ((globalThis as any).caches?.default as Cache) || null
  } catch {
    return null
  }
}

/**
 * 真 SWR + Stale-If-Error 边缘缓存包装：
 * - 命中新鲜副本：直接返回（X-XTcer-Cache: HIT）
 * - 命中陈旧副本：立即返回旧内容（X-XTcer-Cache: STALE），后台 waitUntil 静默刷新；
 *   若刷新遇 D1 报错（5xx）则不覆盖旧副本，站点保持零中断！
 * - 未命中：正常渲染并写入缓存（200 写长 TTL，5xx 写 15s 熔断，标签 3xx 写 10m）
 */
export async function withEdgeCache(
  url: URL,
  policy: EdgePolicy,
  render: () => Promise<Response>,
  waitUntil?: (p: Promise<unknown>) => void,
  revalidate?: () => Promise<Response>,
): Promise<Response> {
  const edgeCache = getEdgeCache()
  if (!edgeCache) {
    const res = await render()
    const headers = new Headers(res.headers)
    headers.set('X-XTcer-Cache', 'BYPASS')
    if (res.status === 200 && headers.get('X-XTcer-Degraded') !== '1' && !headers.has('Cache-Control')) {
      headers.set('Cache-Control', `public, s-maxage=${policy.freshSec}, stale-while-revalidate=${policy.staleSec}`)
    }
    return new Response(res.body, { status: res.status, statusText: res.statusText, headers })
  }

  const buildId = assetVersion()
  const normalizedUrl = normalizeCacheUrl(url)
  const cacheKey = new Request(normalizedUrl, { method: 'GET' })

  const storeInEdge = async (res: Response, ttlSec: number, freshUntilMs: number) => {
    const buf = await res.arrayBuffer()
    const headers = new Headers(res.headers)
    headers.set('X-XTcer-Fresh-Until', String(freshUntilMs))
    headers.set('X-XTcer-Build', buildId)
    headers.set('Cache-Control', `public, max-age=${ttlSec}`)
    const cachedRes = new Response(buf, { status: res.status, statusText: res.statusText, headers })
    await edgeCache.put(cacheKey, cachedRes).catch((e) => console.error('[edge put]', e))
    return buf
  }

  let staleBuildFallback: Response | null = null
  try {
    const hit = await edgeCache.match(cacheKey)
    if (hit) {
      const hitBuild = hit.headers.get('X-XTcer-Build')
      const sameBuild = hitBuild === buildId
      if (!hitBuild) {
        // 清理旧架构（如 Astro）遗留缓存，其引用的哈希 CSS 已不存在，绝不可作为降级回退
        if (waitUntil) waitUntil(edgeCache.delete(cacheKey).catch(() => {}))
      } else if (!sameBuild) {
        // v2 新部署上线：不返回旧版 UI，但保留旧 v2 副本（复用稳定的 /assets/app.css）做 D1 故障兜底
        staleBuildFallback = hit
      } else {
        const freshUntil = Number(hit.headers.get('X-XTcer-Fresh-Until') || '0')
        const isFresh = freshUntil === 0 || Date.now() < freshUntil
        const headers = new Headers(hit.headers)
        headers.delete('X-XTcer-Fresh-Until')
        headers.set('Cache-Control', `public, s-maxage=${policy.freshSec}, stale-while-revalidate=${policy.staleSec}`)

        if (isFresh) {
          stats.edgeHits++
          headers.set('X-XTcer-Cache', 'HIT')
          return new Response(hit.body, { status: hit.status, statusText: hit.statusText, headers })
        }

        // 陈旧命中：立刻返回旧副本 + 后台单飞刷新（Stale-While-Revalidate，隔离上下文、降级不覆盖）
        stats.edgeStaleHits++
        headers.set('X-XTcer-Cache', 'STALE')
        const bgLoader = revalidate || render
        if (waitUntil && !edgeRevalidating.has(normalizedUrl)) {
          edgeRevalidating.add(normalizedUrl)
          waitUntil(
            bgLoader()
              .then(async (freshRes) => {
                if (freshRes.status === 200 && freshRes.headers.get('X-XTcer-Degraded') !== '1') {
                  await storeInEdge(freshRes, policy.staleSec, Date.now() + policy.freshSec * 1000)
                }
              })
              .catch((e) => console.error('[edge swr]', e))
              .finally(() => edgeRevalidating.delete(normalizedUrl)),
          )
        }
        return new Response(hit.body, { status: hit.status, statusText: hit.statusText, headers })
      }
    }
  } catch (e) {
    console.error('[edge match]', e)
  }

  stats.edgeMisses++
  const res = await render()
  const headers = new Headers(res.headers)
  const isDegraded = headers.get('X-XTcer-Degraded') === '1'

  if ((isDegraded || res.status >= 500) && staleBuildFallback && staleBuildFallback.status === 200) {
    const fbHeaders = new Headers(staleBuildFallback.headers)
    fbHeaders.delete('X-XTcer-Fresh-Until')
    fbHeaders.set('X-XTcer-Cache', 'STALE-FALLBACK')
    fbHeaders.set('Cache-Control', 'no-store')
    return new Response(staleBuildFallback.body, {
      status: staleBuildFallback.status,
      statusText: staleBuildFallback.statusText,
      headers: fbHeaders,
    })
  }

  headers.set('X-XTcer-Cache', isDegraded ? 'DEGRADED' : 'MISS')

  if (isDegraded) {
    const buf = await res.arrayBuffer()
    if (waitUntil) {
      const putHeaders = new Headers(headers)
      putHeaders.set('X-XTcer-Build', buildId)
      putHeaders.set('Cache-Control', 'public, max-age=15')
      waitUntil(
        edgeCache
          .put(cacheKey, new Response(buf, { status: res.status, statusText: res.statusText, headers: putHeaders }))
          .catch((e) => console.error('[edge put degraded]', e)),
      )
    }
    headers.set('Cache-Control', 'no-store')
    return new Response(buf, { status: res.status, statusText: res.statusText, headers })
  }

  if (res.status === 200) {
    headers.set('Cache-Control', `public, s-maxage=${policy.freshSec}, stale-while-revalidate=${policy.staleSec}`)
    const buf = await res.arrayBuffer()
    if (waitUntil) {
      const putHeaders = new Headers(headers)
      putHeaders.set('X-XTcer-Fresh-Until', String(Date.now() + policy.freshSec * 1000))
      putHeaders.set('X-XTcer-Build', buildId)
      putHeaders.set('Cache-Control', `public, max-age=${policy.staleSec}`)
      waitUntil(
        edgeCache
          .put(cacheKey, new Response(buf, { status: 200, headers: putHeaders }))
          .catch((e) => console.error('[edge put 200]', e)),
      )
    }
    return new Response(buf, { status: 200, headers })
  }

  if (res.status >= 500 && waitUntil) {
    const buf = await res.arrayBuffer()
    const putHeaders = new Headers(headers)
    putHeaders.set('Cache-Control', 'public, max-age=15')
    waitUntil(
      edgeCache
        .put(cacheKey, new Response(buf, { status: res.status, headers: putHeaders }))
        .catch((e) => console.error('[edge put 5xx]', e)),
    )
    headers.set('Cache-Control', 'no-store')
    return new Response(buf, { status: res.status, statusText: res.statusText, headers })
  }

  if (policy.cacheRedirects && res.status >= 300 && res.status < 400 && waitUntil) {
    const putHeaders = new Headers(headers)
    putHeaders.set('Cache-Control', 'public, max-age=600')
    waitUntil(
      edgeCache
        .put(cacheKey, new Response(null, { status: res.status, statusText: res.statusText, headers: putHeaders }))
        .catch((e) => console.error('[edge put 3xx]', e)),
    )
  }

  return new Response(res.body, { status: res.status, statusText: res.statusText, headers })
}

export const CORE_EDGE_PATHS = [
  '/',
  '/deals',
  '/feeds',
  '/posts',
  '/tags',
  '/sitemap.xml',
  '/rss.xml',
  '/theme.css',
  '/topics/ai',
  '/topics/security',
  '/topics/deals',
  '/topics/github',
  '/topics/crypto',
  '/topics/tools',
]

export function purgeEdgePaths(
  paths: string[],
  origin = 'https://xtcer.cn',
  waitUntil?: (p: Promise<unknown>) => void,
): void {
  const edgeCache = getEdgeCache()
  if (!edgeCache || paths.length === 0) return

  const task = Promise.allSettled(
    paths.map((p) => {
      const full = p.startsWith('http') ? p : `${origin}${p.startsWith('/') ? p : `/${p}`}`
      return edgeCache.delete(new Request(full, { method: 'GET' }))
    }),
  )

  if (waitUntil) waitUntil(task)
  else void task
}

export async function safeQuery<T>(
  loader: () => Promise<T>,
  fallback: T,
  label = 'query',
): Promise<{ data: T; degraded: boolean }> {
  try {
    return { data: await loader(), degraded: false }
  } catch (e: any) {
    console.error(`[safeQuery:${label}]`, e?.message || e)
    return { data: fallback, degraded: true }
  }
}
