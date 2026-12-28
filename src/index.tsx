/**
 * XTcer v2 — 唯一边缘入口（Cloudflare Pages Advanced Mode `_worker.js`）。
 *
 * 极简、透明、Agent 友好的单入口架构：
 *  1. 全站安全头 + `.pages.dev` 域名防收录（X-Robots-Tag: noindex）
 *  2. 自定义隐藏后台路径（ADMIN_PATH）：开启时直接访问 /admin 返回 404
 *  3. 真 Stale-While-Revalidate + Stale-If-Error 边缘缓存（caches.default）
 *  4. 清晰挂载：/api/*、/admin/*、公开 SSR 页面与 XML/CSS 端点
 */
import { Hono } from 'hono'
import type { AppConfig } from './types'
import { getWaitUntil } from './types'
import { ADMIN_COOKIE, resolveAdminPath, verifyAdminSession } from './lib/auth'
import { getCookie } from 'hono/cookie'
import { edgePolicyFor, needsCanonicalQueryRedirect, normalizeCacheUrl, withEdgeCache } from './lib/cache'
import { getSetting } from './lib/store'
import { warmThemeCss } from './lib/theme'
import contentApi from './routes/api/content'
import communityApi from './routes/api/community'
import accountApi from './routes/api/account'
import mediaApi from './routes/api/media'
import systemApi from './routes/api/system'
import engagementApi from './routes/api/engagement'
import adminRoutes from './routes/admin'
import pageRoutes from './routes/pages'
import { SiteShell } from './ui/Layout'

const app = new Hono<AppConfig>()
const internalRevalidate = new WeakSet<Request>()

function safeExecCtx(c: { executionCtx: any }) {
  try {
    return c.executionCtx
  } catch {
    return undefined
  }
}

// 1. 全站安全头、HMAC 后台会话预校验 & 防 pages.dev 重复收录
app.use('*', async (c, next) => {
  const url = new URL(c.req.url)
  // 最先拦截非法/垃圾查询参数组合并 301 归一（缓存 1 小时，零 D1 SQL、零鉴权开销）
  if (
    c.req.method === 'GET' &&
    (url.pathname === '/posts' || url.pathname === '/feeds' || url.pathname === '/deals') &&
    needsCanonicalQueryRedirect(url)
  ) {
    const canonical = new URL(normalizeCacheUrl(url))
    return new Response(null, {
      status: 301,
      headers: { Location: canonical.pathname + canonical.search, 'Cache-Control': 'public, max-age=3600' },
    })
  }
  // 前置爬虫拦截（零 D1、可缓存 1h）：已知高耗 AI 爬虫 ShapBot，以及公开页面上的完全空 UA 脚本
  if (c.req.method === 'GET') {
    const rawUa = c.req.header('User-Agent') || ''
    if (/shapbot/i.test(rawUa) || (!url.pathname.startsWith('/api/') && rawUa.trim() === '')) {
      return new Response('Forbidden', {
        status: 403,
        headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'public, max-age=3600' },
      })
    }
  }
  const adminBase = resolveAdminPath(c.env)
  c.set('adminBase', adminBase)

  const adminToken = getCookie(c, ADMIN_COOKIE) || ''
  c.set('adminVerified', adminToken ? await verifyAdminSession(adminToken, c.env) : false)

  // 隐藏后台路径拦截：配了自定义 ADMIN_PATH 时，直接访问 /admin 一律 404
  if (adminBase !== '/admin' && (url.pathname === '/admin' || url.pathname.startsWith('/admin/'))) {
    return c.text('Not Found', 404)
  }

  // 页面渲染前预热内联主题 CSS（L1 内存命中 0ms，彻底免除 /theme.css 二次请求闪烁）
  if (c.req.method === 'GET' && !url.pathname.startsWith('/api/') && !url.pathname.endsWith('.xml')) {
    await warmThemeCss(() => getSetting('theme', c.env))
  }

  // 自定义后台路径直接分发给 adminRoutes（无递归、无伪造风险）
  if (adminBase !== '/admin' && (url.pathname === adminBase || url.pathname.startsWith(`${adminBase}/`))) {
    const subPath = url.pathname.slice(adminBase.length) || '/'
    const subUrl = new URL(subPath + url.search, url.origin)
    const subReq = new Request(subUrl.toString(), c.req.raw)
    const res = await adminRoutes.fetch(subReq, c.env, safeExecCtx(c))
    const headers = new Headers(res.headers)
    headers.set('Cache-Control', 'no-store')
    headers.set('X-Content-Type-Options', 'nosniff')
    headers.set('X-Frame-Options', 'DENY')
    headers.set('X-Robots-Tag', 'noindex, nofollow')
    headers.set('Referrer-Policy', 'no-referrer')
    return new Response(res.body, { status: res.status, statusText: res.statusText, headers })
  }

  await next()

  c.res.headers.set('X-Content-Type-Options', 'nosniff')
  c.res.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin')
  c.res.headers.set('X-Frame-Options', 'SAMEORIGIN')
  c.res.headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()')
  c.res.headers.set('Content-Security-Policy', "base-uri 'self'; object-src 'none'; form-action 'self'; frame-ancestors 'self'")
  if (url.hostname.endsWith('.pages.dev')) {
    c.res.headers.set('X-Robots-Tag', 'noindex, nofollow')
  }
})

// 2. 边缘缓存中间件（仅 GET + 公开可缓存路径，带真 SWR 与 Stale-If-Error）
app.use('*', async (c, next) => {
  if (c.req.method !== 'GET' || internalRevalidate.has(c.req.raw)) {
    await next()
    return
  }
  const url = new URL(c.req.url)
  const policy = edgePolicyFor(url.pathname)
  const bypassSharedCache =
    url.searchParams.get('all') === '1' ||
    url.searchParams.has('include_expired') ||
    Boolean(c.req.header('Cookie'))
  if (!policy || bypassSharedCache) {
    await next()
    if (!c.res.headers.has('Cache-Control')) {
      c.res.headers.set('Cache-Control', 'no-store')
    }
    return
  }

  const execCtx = safeExecCtx(c)
  const accept = c.req.header('Accept') || '*/*'
  const env = c.env

  const res = await withEdgeCache(
    url,
    policy,
    async () => {
      await next()
      return c.res
    },
    getWaitUntil(c),
    async () => {
      const bgReq = new Request(url.toString(), { method: 'GET', headers: { Accept: accept } })
      internalRevalidate.add(bgReq)
      return app.fetch(bgReq, env, execCtx)
    },
  )
  c.res = res
})

// 3. 挂载 API 路由
app.route('/api', contentApi)
app.route('/api', communityApi)
app.route('/api', accountApi)
app.route('/api', mediaApi)
app.route('/api', systemApi)
app.route('/api', engagementApi)

// 4. 挂载管理后台
app.route('/admin', adminRoutes)

// 5. 挂载公开 SSR 页面、sitemap、rss、theme.css
app.route('/', pageRoutes)

// 6. 友好 404 / 500 兜底
app.notFound((c) => {
  if (c.req.path.startsWith('/api/')) {
    return c.json({ error: 'Not Found' }, 404)
  }
  return c.html(
    <SiteShell title="页面未找到 - XTcer" noIndex={true}>
      <div class="container-xt py-20 text-center max-w-lg">
        <div class="font-display text-6xl font-bold text-[var(--primary)] mb-3">404</div>
        <h1 class="font-display text-2xl font-bold mb-2">页面不存在或已迁移</h1>
        <p class="text-sm text-[var(--text-secondary)] mb-6">可以试试按 ⌘K 全局搜索，或直接回到首页浏览最新情报与福利。</p>
        <div class="flex justify-center gap-2.5">
          <a href="/" class="xt-btn xt-btn-primary">返回首页</a>
          <a href="/deals" class="xt-btn">浏览免费福利</a>
        </div>
      </div>
    </SiteShell>,
    404,
  )
})

app.onError((err, c) => {
  console.error('[xtcer error]', err?.message || err)
  if (c.req.path.startsWith('/api/')) {
    return c.json({ error: err?.message || 'Internal Server Error' }, 500)
  }
  return c.html(
    <SiteShell title="服务临时繁忙 - XTcer" noIndex={true}>
      <div class="container-xt py-20 text-center max-w-lg">
        <div class="font-display text-5xl font-bold text-[var(--orange-text)] mb-3">503</div>
        <h1 class="font-display text-2xl font-bold mb-2">边缘节点临时繁忙</h1>
        <p class="text-sm text-[var(--text-secondary)] mb-6">请稍后刷新重试，或访问健康状态接口检查。</p>
        <div class="flex justify-center gap-2.5">
          <a href="/" class="xt-btn xt-btn-primary">重试首页</a>
          <a href="/api/health" class="xt-btn font-mono-xt">/api/health</a>
        </div>
      </div>
    </SiteShell>,
    503,
  )
})

export default app
