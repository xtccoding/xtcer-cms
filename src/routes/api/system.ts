/**
 * 系统运维、状态诊断、设置与 AI 写作 API：
 *   - GET  /api/health         公开轻量健康探测（供 Uptime Kuma / Agent 探活）
 *   - GET/POST /api/settings   站点外观与配置
 *   - POST /api/ai             AI 写作助手（Cerebras 多模型容错）
 *   - POST /api/ai/tag         AI 批量打标
 *   - POST /api/admin/login    后台密码登录（签发 HttpOnly Cookie）
 *   - POST /api/admin/logout   后台退出
 *   - GET  /api/admin/status   超级运维总览（D1 延迟/全表计数/标签索引/快照/缓存命中率/绑定检查）
 *   - POST /api/admin/ops      一键运维（rebuild_tags / refresh_snapshots / purge_cache / cleanup_stale / export_backup）
 */
import { Hono } from 'hono'
import type { AppConfig, Env } from '../../types'
import { assetVersion, getWaitUntil } from '../../types'
import {
  ADMIN_COOKIE,
  ADMIN_SESSION_TTL,
  cookieJar,
  isAdmin,
  resolveAdminPassword,
  sha256Hex,
  signAdminSession,
  timingSafeEqual,
} from '../../lib/auth'
import { CORE_EDGE_PATHS, getCacheTelemetry, invalidateMemory, purgeEdgePaths } from '../../lib/cache'
import {
  cleanupStaleData,
  computeSiteCounts,
  computeTagStats,
  exportSiteBackup,
  getPost,
  getSetting,
  getSiteDiagnostics,
  listSettings,
  listUntaggedPosts,
  rebuildTagIndex,
  updatePost,
  upsertSetting,
} from '../../lib/store'
import { cJson, json } from '../../lib/http'
import { normalizeTheme, setLatestThemeCss, themeCss } from '../../lib/theme'

const api = new Hono<AppConfig>()

const AI_MODELS = ['gpt-oss-120b', 'zai-glm-4.7', 'qwen-3-235b-a22b-instruct-2507', 'llama3.1-8b']

async function callCerebras(env: Env | undefined, model: string, prompt: string, content: string, maxTokens = 4000, temperature = 0.7) {
  const key = env?.CEREBRAS_API_KEY
  if (!key) throw new Error('CEREBRAS_API_KEY not configured')
  const res = await fetch('https://api.cerebras.ai/v1/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
    body: JSON.stringify({
      model,
      messages: [
        { role: 'system', content: prompt },
        { role: 'user', content },
      ],
      temperature,
      max_tokens: maxTokens,
    }),
  })
  if (!res.ok) throw new Error(`Model ${model} failed: ${res.status}`)
  const data = (await res.json()) as any
  return data.choices?.[0]?.message?.content || ''
}

// ---------------------------------------------------------------- Public Health Check

// 模块级 15s 短缓存：防止内网监控/HomeDash 每 20s 探测放大成高频 D1 请求
let healthProbeCache: { at: number; ok: boolean; err?: string; latencyMs: number } | null = null

api.get('/health', async (c) => {
  if (healthProbeCache && Date.now() - healthProbeCache.at < 15_000) {
    const p = healthProbeCache
    return json(
      {
        status: p.ok ? 'ok' : 'degraded',
        arch: 'hono-edge-v2',
        build: assetVersion(),
        d1: { ok: p.ok, latencyMs: p.latencyMs, cached: true, ...(p.err ? { error: p.err } : {}) },
        timestamp: new Date().toISOString(),
      },
      p.ok ? 200 : 503,
    )
  }
  const t0 = Date.now()
  let d1Ok = false
  let d1Error: string | undefined
  if (c.env?.DB) {
    try {
      // 真实读取 1 行：避免 SELECT 1（rows_read=0）在 D1 免费额度超限(7500)时仍返回 ok 的假健康
      await c.env.DB.prepare('SELECT id FROM posts LIMIT 1').first()
      d1Ok = true
    } catch (e: any) {
      d1Error = String(e?.message || 'D1 error').slice(0, 140)
    }
  } else {
    d1Error = 'DB binding missing'
  }
  const latencyMs = Date.now() - t0
  healthProbeCache = { at: Date.now(), ok: d1Ok, err: d1Error, latencyMs }
  return json(
    {
      status: d1Ok ? 'ok' : 'degraded',
      arch: 'hono-edge-v2',
      build: assetVersion(),
      d1: { ok: d1Ok, latencyMs, ...(d1Error ? { error: d1Error } : {}) },
      timestamp: new Date().toISOString(),
    },
    d1Ok ? 200 : 503,
  )
})

// ---------------------------------------------------------------- Settings

api.get('/settings', async (c) => {
  const key = c.req.query('key')
  try {
    if (key) {
      if (key.startsWith('_snap:')) return json({ error: 'Forbidden' }, 403)
      const val = await getSetting(key, c.env)
      if (val === null) return json({ error: 'Setting not found' }, 404)
      return json(val)
    }
    const rows = await listSettings(c.env)
    const out: Record<string, any> = {}
    for (const r of rows) out[r.key] = r.value
    return json(out)
  } catch (e: any) {
    return json({ error: e?.message || '数据库错误' }, 500)
  }
})

api.post('/settings', async (c) => {
  if (!isAdmin(c)) return json({ error: 'Unauthorized' }, 401)
  const body = await c.req.json().catch(() => null)
  if (!body?.key || body.value === undefined) return json({ error: 'key and value are required' }, 400)
  try {
    await upsertSetting(String(body.key), body.value, c.env)
    if (body.key === 'theme') {
      setLatestThemeCss(themeCss(normalizeTheme(body.value)))
    }
    const origin = new URL(c.req.url).origin
    purgeEdgePaths(body.key === 'theme' ? CORE_EDGE_PATHS : ['/', '/theme.css'], origin, getWaitUntil(c))
    return json({ key: body.key, value: body.value })
  } catch (e: any) {
    return json({ error: e?.message || '保存失败' }, 500)
  }
})

// ---------------------------------------------------------------- AI Copilot

const AI_PROMPTS: Record<string, string> = {
  polish: '你是专业的中文技术编辑。请润色以下文章，保留原意和 Markdown 结构，让表达更精准流畅。只输出正文。',
  expand: '你是专业技术作者。请扩展以下内容，补充工程细节、实践案例与关键原理，保留 Markdown 格式。只输出正文。',
  summarize: '请为以下技术文章生成一段 90 字以内的中文摘要，用于卡片预览与 SEO。只输出摘要。',
  title: '请根据文章内容给出 5 个专业、有吸引力的中文技术标题，每行一个，不带序号与解释。',
  'translate-en': 'Translate the following technical Chinese Markdown into crisp, idiomatic English. Output Markdown only.',
  'translate-zh': '将以下英文技术 Markdown 翻译成专业流畅的中文，保留代码块与专业术语。只输出正文。',
  tag: '根据标题和内容生成 3-6 个最相关的小写英文技术标签，用逗号分隔，例如：ai,llm,cloudflare,security。只输出标签。',
}

api.post('/ai', async (c) => {
  if (!isAdmin(c)) return json({ error: 'Unauthorized' }, 401)
  const body = await c.req.json().catch(() => ({}))
  const prompt = AI_PROMPTS[String(body.action || '')]
  if (!prompt) return json({ error: '未知操作' }, 400)
  const input = String(body.content || body.title || '').trim()
  if (!input) return json({ error: '内容不能为空' }, 400)

  for (const model of AI_MODELS) {
    try {
      const result = await callCerebras(c.env, model, prompt, input)
      if (result) return json({ result, model })
    } catch {
      continue
    }
  }
  return json({ error: 'AI 服务暂不可用（请检查 CEREBRAS_API_KEY）' }, 503)
})

api.post('/ai/tag', async (c) => {
  if (!isAdmin(c)) return json({ error: 'Unauthorized' }, 401)
  const body = await c.req.json().catch(() => ({}))
  const posts = body.id
    ? [await getPost(String(body.id), c.env)].filter(Boolean)
    : await listUntaggedPosts(30, c.env)
  if (!posts.length) return json({ message: '没有需要打标的文章', tagged: 0, total: 0, results: [] })

  let tagged = 0
  const results = []
  for (const post of posts) {
    const input = `标题：${post.title}\n\n内容：${String(post.content || '').slice(0, 2000)}`
    let tags: string[] = []
    for (const model of AI_MODELS) {
      try {
        const res = await callCerebras(c.env, model, AI_PROMPTS.tag, input, 160, 0.3)
        if (res) {
          tags = res
            .split(/[,，\n]/)
            .map((t: string) => t.trim().toLowerCase().replace(/[^a-z0-9-]/g, ''))
            .filter((t: string) => t.length > 0 && t.length < 30)
            .slice(0, 6)
          if (tags.length) break
        }
      } catch {
        continue
      }
    }
    if (!tags.length) {
      results.push({ id: post.id, title: post.title, status: 'failed' })
      continue
    }
    await updatePost(post.id, { tags }, c.env)
    tagged++
    results.push({ id: post.id, title: post.title, status: 'ok', tags })
  }
  purgeEdgePaths(['/tags', '/posts'], new URL(c.req.url).origin, getWaitUntil(c))
  return json({ tagged, total: posts.length, results })
})

// ---------------------------------------------------------------- Admin Auth & Ops Cockpit

const ADMIN_LOGIN_WINDOW_MS = 15 * 60 * 1000 // 15 分钟
const ADMIN_LOGIN_MAX_FAILS = 5
const adminFailMap = new Map<string, { count: number; resetAt: number }>()

async function checkAdminLoginRate(ip: string, env?: Env): Promise<{ blocked: boolean; retryAfterSec: number }> {
  const nowMs = Date.now()
  const nowSec = Math.floor(nowMs / 1000)
  const ipHash = (await sha256Hex(`admin-login:${ip}:${env?.LIKE_SALT || ''}`)).slice(0, 24)

  // L1: isolate 内存快速拦截
  const mem = adminFailMap.get(ipHash)
  if (mem && mem.resetAt > nowMs && mem.count >= ADMIN_LOGIN_MAX_FAILS) {
    return { blocked: true, retryAfterSec: Math.max(1, Math.ceil((mem.resetAt - nowMs) / 1000)) }
  }

  // L2: D1 rate_limits 跨边缘节点持久化拦截
  if (env?.DB) {
    try {
      const windowCutoff = nowSec - Math.floor(ADMIN_LOGIN_WINDOW_MS / 1000)
      const row = await env.DB.prepare(
        'SELECT count, window_start FROM rate_limits WHERE key = ? AND window_start >= ?',
      )
        .bind(`admin_fail:${ipHash}`, windowCutoff)
        .first<{ count: number; window_start: number }>()
      if (row && Number(row.count) >= ADMIN_LOGIN_MAX_FAILS) {
        const retry = Math.max(1, Number(row.window_start) + Math.floor(ADMIN_LOGIN_WINDOW_MS / 1000) - nowSec)
        return { blocked: true, retryAfterSec: retry }
      }
    } catch {
      // D1 异常时退回 L1 内存限流，不阻断正常登录
    }
  }
  return { blocked: false, retryAfterSec: 0 }
}

async function recordAdminLoginFailure(ip: string, env?: Env): Promise<void> {
  const nowMs = Date.now()
  const nowSec = Math.floor(nowMs / 1000)
  const ipHash = (await sha256Hex(`admin-login:${ip}:${env?.LIKE_SALT || ''}`)).slice(0, 24)
  const prev = adminFailMap.get(ipHash)
  if (!prev || prev.resetAt <= nowMs) {
    adminFailMap.set(ipHash, { count: 1, resetAt: nowMs + ADMIN_LOGIN_WINDOW_MS })
  } else {
    prev.count += 1
  }
  if (env?.DB) {
    try {
      const windowCutoff = nowSec - Math.floor(ADMIN_LOGIN_WINDOW_MS / 1000)
      const key = `admin_fail:${ipHash}`
      const existing = await env.DB.prepare('SELECT count, window_start FROM rate_limits WHERE key = ?')
        .bind(key)
        .first<{ count: number; window_start: number }>()
      if (!existing || Number(existing.window_start) < windowCutoff) {
        await env.DB.prepare(
          'INSERT INTO rate_limits (key, count, window_start) VALUES (?, 1, ?) ON CONFLICT(key) DO UPDATE SET count = 1, window_start = excluded.window_start',
        )
          .bind(key, nowSec)
          .run()
      } else {
        await env.DB.prepare('UPDATE rate_limits SET count = count + 1 WHERE key = ?').bind(key).run()
      }
    } catch {
      // ignore
    }
  }
}

async function clearAdminLoginFailures(ip: string, env?: Env): Promise<void> {
  const ipHash = (await sha256Hex(`admin-login:${ip}:${env?.LIKE_SALT || ''}`)).slice(0, 24)
  adminFailMap.delete(ipHash)
  if (env?.DB) {
    await env.DB.prepare('DELETE FROM rate_limits WHERE key = ?').bind(`admin_fail:${ipHash}`).run().catch(() => null)
  }
}

api.post('/admin/login', async (c) => {
  const configured = resolveAdminPassword(c.env)
  if (!configured) return json({ error: 'ADMIN_PASSWORD 未配置' }, 500)

  const ip = c.req.header('CF-Connecting-IP') || c.req.header('X-Forwarded-For')?.split(',')[0]?.trim() || 'unknown'
  const rate = await checkAdminLoginRate(ip, c.env)
  if (rate.blocked) {
    c.header('Retry-After', String(rate.retryAfterSec))
    return cJson(c, { error: `尝试次数过多，请 ${Math.ceil(rate.retryAfterSec / 60)} 分钟后再试` }, 429)
  }

  const body = await c.req.json().catch(() => ({}))
  const password = String(body?.password || '')
  if (!password || !timingSafeEqual(password, configured)) {
    await recordAdminLoginFailure(ip, c.env)
    return json({ error: '管理密码错误' }, 401)
  }

  await clearAdminLoginFailures(ip, c.env)
  const sessionToken = await signAdminSession(c.env, ADMIN_SESSION_TTL)
  if (!sessionToken) return json({ error: '会话签发失败' }, 500)
  cookieJar(c).set(ADMIN_COOKIE, sessionToken, ADMIN_SESSION_TTL, 'Strict')
  return cJson(c, { ok: true })
})

api.post('/admin/logout', async (c) => {
  cookieJar(c).delete(ADMIN_COOKIE)
  return cJson(c, { ok: true })
})

api.get('/admin/status', async (c) => {
  if (!isAdmin(c)) return json({ error: 'Unauthorized' }, 401)
  const diag = await getSiteDiagnostics(c.env)
  return json({
    arch: 'Hono Edge v2 · Cloudflare Pages + D1 + R2',
    build: assetVersion(),
    timestamp: new Date().toISOString(),
    cache: getCacheTelemetry(),
    ...diag,
  })
})

api.post('/admin/ops', async (c) => {
  if (!isAdmin(c)) return json({ error: 'Unauthorized' }, 401)
  const body = await c.req.json().catch(() => ({}))
  const action = String(body?.action || '')
  const origin = new URL(c.req.url).origin
  const waitUntil = getWaitUntil(c)

  try {
    if (action === 'purge_cache') {
      const memCleared = invalidateMemory()
      purgeEdgePaths(CORE_EDGE_PATHS, origin, waitUntil)
      return json({ ok: true, action, memCleared, edgePathsPurged: CORE_EDGE_PATHS.length })
    }
    if (action === 'rebuild_tags') {
      const result = await rebuildTagIndex(c.env)
      purgeEdgePaths(['/tags', '/sitemap.xml'], origin, waitUntil)
      return json({ ok: true, action, ...result })
    }
    if (action === 'refresh_snapshots') {
      invalidateMemory('snap:')
      const [tags, counts] = await Promise.all([computeTagStats(c.env), computeSiteCounts(c.env)])
      purgeEdgePaths(CORE_EDGE_PATHS, origin, waitUntil)
      return json({
        ok: true,
        action,
        distinctTags: tags.tags.length,
        counts: { posts: counts.posts, feeds: counts.feeds, deals: counts.deals, links: counts.links },
      })
    }
    if (action === 'cleanup_stale') {
      const result = await cleanupStaleData(c.env)
      return json({ ok: true, action, ...result })
    }
    if (action === 'export_backup') {
      const backup = await exportSiteBackup(c.env)
      return new Response(JSON.stringify(backup, null, 2), {
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Content-Disposition': `attachment; filename="xtcer-backup-${new Date().toISOString().slice(0, 10)}.json"`,
          'Cache-Control': 'no-store',
        },
      })
    }
    return json({ error: `Unknown ops action: ${action}` }, 400)
  } catch (e: any) {
    return json({ error: e?.message || '操作失败' }, 500)
  }
})

export default api
