/**
 * 核心内容 API：Posts / Deals / Feeds / Links / Search。
 * 保持与历史客户端（Hermes、xtcer-collect、管理脚本）100% 协议兼容，
 * 同时在所有写入路径自动清理受影响的边缘缓存。
 */
import { Hono } from 'hono'
import type { AppConfig } from '../../types'
import { getWaitUntil } from '../../types'
import { isAdmin, isAdminOrFeed } from '../../lib/auth'
import { CORE_EDGE_PATHS, purgeEdgePaths } from '../../lib/cache'
import {
  countPosts,
  createDeal,
  createFeed,
  createLink,
  createPost,
  deleteDeal,
  deleteFeed,
  deleteLink,
  deletePost,
  deletePosts,
  existingPostIds,
  findFeedByUrlHash,
  getPost,
  getPostLite,
  getPostTagsMap,
  incrementPostViews,
  listAllDeals,
  listDeals,
  listFeedsByPriority,
  listLinks,
  listPostsPage,
  listRecentFeedsOfType,
  searchDeals,
  searchFeeds,
  searchPosts,
  updateDeal,
  updateFeed,
  updateLink,
  updatePost,
  upsertDeal,
  upsertFeed,
} from '../../lib/store'
import { json } from '../../lib/http'

const api = new Hono<AppConfig>()

function normalizeUrl(url: string): string {
  return url.replace(/\/$/, '').replace(/#\w+$/, '').replace(/\?.*$/, '').toLowerCase()
}

function urlHash(url: string): string {
  let hash = 0
  const normalized = normalizeUrl(url)
  for (let i = 0; i < normalized.length; i++) {
    hash = ((hash << 5) - hash) + normalized.charCodeAt(i)
    hash |= 0
  }
  return Math.abs(hash).toString(36)
}

function extractKey(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9\u4e00-\u9fff\s]/g, '').split(/\s+/).filter((w) => w.length > 2).sort().join(' ')
}

function similarity(a: string, b: string): number {
  const setA = new Set(extractKey(a).split(' '))
  const setB = new Set(extractKey(b).split(' '))
  const intersection = [...setA].filter((x) => setB.has(x))
  return intersection.length / Math.max(setA.size, setB.size, 1)
}

// ---------------------------------------------------------------- Posts

api.get('/posts', async (c) => {
  if (!isAdmin(c)) return json({ error: 'Unauthorized' }, 401)
  const page = Math.max(1, parseInt(c.req.query('page') || '1', 10) || 1)
  const limit = Math.min(100, Math.max(1, parseInt(c.req.query('limit') || '20', 10) || 20))
  const q = (c.req.query('q') || '').trim()
  const offset = (page - 1) * limit
  try {
    if (q.length >= 1) {
      const { rows } = await searchPosts(q, limit, offset, false, c.env)
      return json({ data: rows, total: rows.length, page, totalPages: 1 })
    }
    const [total, data] = await Promise.all([countPosts(c.env), listPostsPage(limit, offset, c.env)])
    return json({ data, total, page, totalPages: Math.max(1, Math.ceil(total / limit)) })
  } catch (e: any) {
    return json({ error: e?.message || '数据库错误' }, 500)
  }
})

api.post('/posts', async (c) => {
  if (!isAdmin(c)) return json({ error: 'Unauthorized' }, 401)
  const body = await c.req.json().catch(() => ({}))
  if (!body.title) return json({ error: 'Title is required' }, 400)
  try {
    const data = await createPost(
      {
        title: String(body.title).trim(),
        content: body.content || '',
        summary: body.summary || '',
        tags: Array.isArray(body.tags) ? body.tags : [],
        author: body.author || undefined,
      },
      c.env,
    )
    const origin = new URL(c.req.url).origin
    purgeEdgePaths(['/', '/posts', '/tags', '/sitemap.xml', '/rss.xml'], origin, getWaitUntil(c))
    return json(data)
  } catch (e: any) {
    return json({ error: e?.message || '数据库错误' }, 500)
  }
})

api.post('/posts/views', async (c) => {
  const body = await c.req.json().catch(() => ({}))
  if (!body.id) return json({ error: 'id required' }, 400)
  try {
    const views = await incrementPostViews(String(body.id), c.env)
    if (views === null) return json({ error: 'not found' }, 404)
    return json({ views })
  } catch (e: any) {
    return json({ error: e?.message || '数据库错误' }, 500)
  }
})

api.post('/posts/batch-delete', async (c) => {
  if (!isAdmin(c)) return json({ error: 'Unauthorized' }, 401)
  const body = await c.req.json().catch(() => ({}))
  const ids = body?.ids
  if (!Array.isArray(ids) || ids.length === 0) {
    return json({ error: 'ids 必须是非空数组' }, 400)
  }
  if (ids.length > 200) return json({ error: '单次最多 200 条' }, 400)
  const cleanIds = [...new Set(ids.map((s: unknown) => String(s).trim()).filter(Boolean))]
  try {
    const existingIds = await existingPostIds(cleanIds, c.env)
    const missing = cleanIds.filter((id) => !existingIds.includes(id))
    if (existingIds.length > 0) {
      await deletePosts(existingIds, c.env)
      const origin = new URL(c.req.url).origin
      purgeEdgePaths(
        ['/', '/posts', '/tags', '/sitemap.xml', '/rss.xml', ...existingIds.map((id) => `/posts/${id}`)],
        origin,
        getWaitUntil(c),
      )
    }
    return json({ success: true, deleted: existingIds.length, requested: cleanIds.length, missing })
  } catch (e: any) {
    return json({ error: e?.message || '数据库错误' }, 500)
  }
})

api.patch('/posts/tags', async (c) => {
  if (!isAdmin(c)) return json({ error: 'Unauthorized' }, 401)
  const body = await c.req.json().catch(() => ({}))
  const { items, mode } = body as { items?: Array<{ id: string; tags: string[] }>; mode?: string }
  if (!Array.isArray(items) || items.length === 0) return json({ error: 'items 必须是非空数组' }, 400)
  if (items.length > 100) return json({ error: '单次最多 100 条' }, 400)

  const currentMap = await getPostTagsMap(items.map((i) => i.id).filter(Boolean), c.env)
  const results = []
  for (const item of items) {
    const cleanTags = (item.tags || []).map((t) => String(t).trim().toLowerCase()).filter(Boolean)
    if (!item.id || cleanTags.length === 0) {
      results.push({ id: item.id, status: 'skipped' })
      continue
    }
    const existing = currentMap.get(item.id) || []
    const finalTags =
      mode === 'add'
        ? [...new Set([...existing, ...cleanTags])]
        : mode === 'remove'
          ? existing.filter((t) => !cleanTags.includes(t))
          : [...new Set(cleanTags)]
    try {
      await updatePost(item.id, { tags: finalTags }, c.env)
      results.push({ id: item.id, status: 'ok', tags: finalTags })
    } catch (e: any) {
      results.push({ id: item.id, status: 'error', tags: finalTags, error: e?.message })
    }
  }
  const origin = new URL(c.req.url).origin
  purgeEdgePaths(['/tags', '/posts', '/sitemap.xml'], origin, getWaitUntil(c))
  return json({ updated: results.filter((r) => r.status === 'ok').length, total: items.length, results })
})

api.get('/posts/:id', async (c) => {
  try {
    const data = await getPost(c.req.param('id'), c.env)
    if (!data) return json({ error: 'Not found' }, 404)
    return json(data)
  } catch (e: any) {
    return json({ error: e?.message || '数据库错误' }, 500)
  }
})

api.put('/posts/:id', async (c) => {
  if (!isAdmin(c)) return json({ error: 'Unauthorized' }, 401)
  const id = c.req.param('id')
  const body = await c.req.json().catch(() => ({}))
  const patch: Record<string, any> = { updated_at: new Date().toISOString() }
  if (body.title !== undefined) patch.title = body.title
  if (body.content !== undefined) patch.content = body.content
  if (body.summary !== undefined) patch.summary = body.summary
  if (Array.isArray(body.tags)) patch.tags = body.tags
  if (body.author !== undefined) patch.author = body.author
  try {
    const data = await updatePost(id, patch, c.env)
    if (!data) return json({ error: 'Not found' }, 404)
    const origin = new URL(c.req.url).origin
    purgeEdgePaths(['/', '/posts', `/posts/${id}`, '/tags', '/sitemap.xml', '/rss.xml'], origin, getWaitUntil(c))
    return json(data)
  } catch (e: any) {
    return json({ error: e?.message || '数据库错误' }, 500)
  }
})

api.patch('/posts/:id', async (c) => {
  if (!isAdmin(c)) return json({ error: 'Unauthorized' }, 401)
  const id = c.req.param('id')
  const body = await c.req.json().catch(() => ({}))
  const { tags, mode } = body
  if (!Array.isArray(tags)) return json({ error: 'tags 必须是数组' }, 400)
  const cleanTags = tags.map((t: unknown) => String(t).trim().toLowerCase()).filter(Boolean)
  if (!cleanTags.length) return json({ error: 'tags 不能为空' }, 400)
  try {
    const current = await getPostLite(id, c.env)
    if (!current) return json({ error: 'Not found' }, 404)
    const existing = current.tags || []
    const finalTags =
      mode === 'add'
        ? [...new Set([...existing, ...cleanTags])]
        : mode === 'remove'
          ? existing.filter((t: string) => !cleanTags.includes(t))
          : [...new Set(cleanTags)]
    const data = await updatePost(id, { tags: finalTags }, c.env)
    const origin = new URL(c.req.url).origin
    purgeEdgePaths([`/posts/${id}`, '/tags'], origin, getWaitUntil(c))
    return json({ id, title: data?.title, tags: finalTags })
  } catch (e: any) {
    return json({ error: e?.message || '数据库错误' }, 500)
  }
})

api.delete('/posts/:id', async (c) => {
  if (!isAdmin(c)) return json({ error: 'Unauthorized' }, 401)
  const id = c.req.param('id')
  try {
    await deletePost(id, c.env)
    const origin = new URL(c.req.url).origin
    purgeEdgePaths(['/', '/posts', `/posts/${id}`, '/tags', '/sitemap.xml', '/rss.xml'], origin, getWaitUntil(c))
    return json({ success: true })
  } catch (e: any) {
    return json({ error: e?.message || '数据库错误' }, 500)
  }
})

// ---------------------------------------------------------------- Deals

api.get('/deals', async (c) => {
  try {
    const includeAll = c.req.query('all') === '1' && isAdmin(c)
    if (includeAll) return json(await listAllDeals(c.env))
    // include_expired 仅限管理员使用，防止匿名请求绕过公开缓存拉全量失效优惠
    const includeExpired = c.req.query('include_expired') === '1' && isAdmin(c)
    const cleanParam = (v: string | undefined) => {
      const s = (v || '').trim()
      return /^[a-zA-Z0-9_-]{1,32}$/.test(s) ? s : null
    }
    const data = await listDeals(
      {
        includeExpired,
        category: cleanParam(c.req.query('category')),
        region: cleanParam(c.req.query('region')),
      },
      c.env,
    )
    return json(data)
  } catch (e: any) {
    return json({ error: e?.message || '数据库错误' }, 500)
  }
})

api.post('/deals', async (c) => {
  if (!isAdmin(c)) return json({ error: 'Unauthorized' }, 401)
  const body = await c.req.json().catch(() => ({}))
  const { provider, product, price, price_usd, price_cny, config, bandwidth, type, target, renewal_price, url, notes, category, region, expiry, is_active } = body
  if (!provider || !product || !price || !category) {
    return json({ error: 'Missing required fields: provider, product, price, category' }, 400)
  }
  try {
    const data = await createDeal(
      { provider, product, price, price_usd, price_cny, config, bandwidth, type, target, renewal_price, url, notes, category, region, expiry, is_active },
      c.env,
    )
    purgeEdgePaths(['/', '/deals'], new URL(c.req.url).origin, getWaitUntil(c))
    return json(data)
  } catch (e: any) {
    return json({ error: e?.message || '数据库错误' }, 500)
  }
})

api.put('/deals', async (c) => {
  if (!isAdmin(c)) return json({ error: 'Unauthorized' }, 401)
  const body = await c.req.json().catch(() => ({}))
  const { id, ...updates } = body
  if (!id) return json({ error: 'Missing id' }, 400)
  try {
    const data = await updateDeal(id, updates, c.env)
    purgeEdgePaths(['/', '/deals'], new URL(c.req.url).origin, getWaitUntil(c))
    return json(data)
  } catch (e: any) {
    return json({ error: e?.message || '数据库错误' }, 500)
  }
})

api.delete('/deals', async (c) => {
  if (!isAdmin(c)) return json({ error: 'Unauthorized' }, 401)
  let id = c.req.query('id')
  if (!id) {
    const body = await c.req.json().catch(() => ({}))
    id = body?.id
  }
  if (!id) return json({ error: 'Missing id' }, 400)
  try {
    await deleteDeal(id, c.env)
    purgeEdgePaths(['/', '/deals'], new URL(c.req.url).origin, getWaitUntil(c))
    return json({ success: true })
  } catch (e: any) {
    return json({ error: e?.message || '数据库错误' }, 500)
  }
})

api.post('/deals/batch', async (c) => {
  if (!isAdminOrFeed(c)) return json({ error: 'Unauthorized' }, 401)
  const body = await c.req.json().catch(() => ({}))
  const items = body?.deals
  if (!Array.isArray(items) || items.length === 0) return json({ error: 'deals array required' }, 400)
  const results = []
  for (const deal of items) {
    const { provider, product, price, price_usd, price_cny, config, bandwidth, type, target, renewal_price, url, notes, category, region, expiry } = deal
    if (!provider || !product || !price || !category) continue
    try {
      const data = await upsertDeal(
        { provider, product, price, price_usd, price_cny, config, bandwidth, type, target, renewal_price, url, notes, category, region, expiry },
        c.env,
      )
      if (data) results.push(data)
    } catch {
      // skip single failure
    }
  }
  purgeEdgePaths(['/', '/deals'], new URL(c.req.url).origin, getWaitUntil(c))
  return json({ inserted: results.length, deals: results })
})

// ---------------------------------------------------------------- Feeds

api.get('/feeds', async (c) => {
  const rawType = (c.req.query('type') || '').trim()
  const rawPriority = (c.req.query('priority') || '').trim()
  const type = /^[a-zA-Z0-9_-]{1,32}$/.test(rawType) ? rawType : null
  const priority = /^[a-zA-Z0-9_-]{1,32}$/.test(rawPriority) ? rawPriority : null
  // 防 limit=-1（SQLite 中 LIMIT -1 代表不限制行数返回整表）与超大 limit
  const limit = Math.max(1, Math.min(parseInt(c.req.query('limit') || '100', 10) || 100, 120))
  try {
    return json(await listFeedsByPriority({ limit, type, priority }, c.env))
  } catch (e: any) {
    return json({ error: e?.message || '数据库错误' }, 500)
  }
})

api.post('/feeds', async (c) => {
  if (!isAdmin(c)) return json({ error: 'Unauthorized' }, 401)
  const body = await c.req.json().catch(() => ({}))
  const { feed_type, title, url: feedUrl, source, summary, tags, priority, metadata, published_at } = body
  if (!feed_type || !title) return json({ error: 'feed_type and title required' }, 400)
  const insertData: any = {
    feed_type, title, source, summary, tags,
    priority: priority || 'normal',
    metadata: metadata || {},
    published_at: published_at || new Date().toISOString(),
  }
  if (feedUrl) {
    insertData.url = feedUrl
    insertData.normalized_url = normalizeUrl(feedUrl)
    insertData.url_hash = urlHash(feedUrl)
  }
  try {
    const data = await upsertFeed(insertData, c.env)
    purgeEdgePaths(['/', '/feeds', '/tags'], new URL(c.req.url).origin, getWaitUntil(c))
    return json(data)
  } catch (e: any) {
    return json({ error: e?.message || '数据库错误' }, 500)
  }
})

api.put('/feeds', async (c) => {
  if (!isAdmin(c)) return json({ error: 'Unauthorized' }, 401)
  const body = await c.req.json().catch(() => ({}))
  const { id, ...updates } = body
  if (!id) return json({ error: 'Missing id' }, 400)
  if (updates.url) {
    updates.normalized_url = normalizeUrl(updates.url)
    updates.url_hash = urlHash(updates.url)
  }
  try {
    const data = await updateFeed(id, updates, c.env)
    purgeEdgePaths(['/', '/feeds', '/tags'], new URL(c.req.url).origin, getWaitUntil(c))
    return json(data)
  } catch (e: any) {
    return json({ error: e?.message || '数据库错误' }, 500)
  }
})

api.delete('/feeds', async (c) => {
  if (!isAdmin(c)) return json({ error: 'Unauthorized' }, 401)
  let id = c.req.query('id')
  if (!id) {
    const body = await c.req.json().catch(() => ({}))
    id = body?.id
  }
  if (!id) return json({ error: 'Missing id' }, 400)
  try {
    await deleteFeed(id, c.env)
    purgeEdgePaths(['/', '/feeds', '/tags'], new URL(c.req.url).origin, getWaitUntil(c))
    return json({ success: true })
  } catch (e: any) {
    return json({ error: e?.message || '数据库错误' }, 500)
  }
})

api.post('/feeds/batch', async (c) => {
  if (!isAdminOrFeed(c)) return json({ error: 'Unauthorized' }, 401)
  const body = await c.req.json().catch(() => ({}))
  let feedType: string | null = null
  let items: any[] = []
  if (body.type && Array.isArray(body.items)) {
    feedType = body.type
    items = body.items
  } else if (Array.isArray(body.feeds)) {
    items = body.feeds
  } else {
    return json({ error: 'Expected { type, items } or { feeds }' }, 400)
  }

  const oneDayAgo = new Date(Date.now() - 86_400_000).toISOString()
  const results = { inserted: 0, updated: 0, skipped: 0, errors: [] as string[] }

  for (const item of items) {
    const feed_type = feedType || item.feed_type
    const { title, url: feedUrl, source, summary, tags, priority, metadata, published_at } = item
    if (!feed_type || !title) {
      results.skipped++
      continue
    }
    const now = new Date().toISOString()
    const insertData: any = {
      feed_type, title, source, summary, tags,
      priority: priority || 'normal',
      metadata: metadata || {},
      published_at: published_at || now,
    }
    if (feedUrl) {
      insertData.url = feedUrl
      insertData.normalized_url = normalizeUrl(feedUrl)
      insertData.url_hash = urlHash(feedUrl)
    }

    try {
      await upsertFeed(insertData, c.env)
      results.inserted++
      continue
    } catch {
      // fallback to layer 2/3 dedup
    }

    try {
      if (insertData.url_hash) {
        const existing = await findFeedByUrlHash(feed_type, insertData.url_hash, c.env)
        if (existing) {
          await updateFeed(existing.id, { ...insertData, updated_at: now }, c.env)
          results.updated++
          continue
        }
      }
      const recent = await listRecentFeedsOfType(feed_type, oneDayAgo, 100, c.env)
      let merged = false
      for (const r of recent) {
        if (similarity(r.title, title) > 0.6) {
          await updateFeed(r.id, { summary: summary || r.summary, tags: tags || r.tags, updated_at: now }, c.env)
          results.updated++
          merged = true
          break
        }
      }
      if (!merged) {
        await createFeed(insertData, c.env)
        results.inserted++
      }
    } catch (e: any) {
      results.skipped++
      results.errors.push(e?.message || 'unknown error')
    }
  }

  purgeEdgePaths(CORE_EDGE_PATHS, new URL(c.req.url).origin, getWaitUntil(c))
  return json(results)
})

// ---------------------------------------------------------------- Links

api.get('/links', async (c) => {
  if (!isAdmin(c)) return json({ error: 'Unauthorized' }, 401)
  try {
    return json(await listLinks(c.env))
  } catch (e: any) {
    return json({ error: e?.message || '数据库错误' }, 500)
  }
})

api.post('/links', async (c) => {
  if (!isAdmin(c)) return json({ error: 'Unauthorized' }, 401)
  const body = await c.req.json().catch(() => ({}))
  if (!body.title || !body.url) return json({ error: 'Missing fields' }, 400)
  try {
    const data = await createLink(
      {
        title: body.title,
        url: body.url,
        description: body.description || '',
        icon: body.icon || '',
        category: body.category || '默认',
        sort_order: body.sort_order ?? 0,
      },
      c.env,
    )
    purgeEdgePaths(['/'], new URL(c.req.url).origin, getWaitUntil(c))
    return json(data)
  } catch (e: any) {
    return json({ error: e?.message || '数据库错误' }, 500)
  }
})

api.put('/links/:id', async (c) => {
  if (!isAdmin(c)) return json({ error: 'Unauthorized' }, 401)
  const body = await c.req.json().catch(() => ({}))
  try {
    const data = await updateLink(c.req.param('id'), body, c.env)
    purgeEdgePaths(['/'], new URL(c.req.url).origin, getWaitUntil(c))
    return json(data)
  } catch (e: any) {
    return json({ error: e?.message || '数据库错误' }, 500)
  }
})

api.delete('/links/:id', async (c) => {
  if (!isAdmin(c)) return json({ error: 'Unauthorized' }, 401)
  try {
    await deleteLink(c.req.param('id'), c.env)
    purgeEdgePaths(['/'], new URL(c.req.url).origin, getWaitUntil(c))
    return json({ success: true })
  } catch (e: any) {
    return json({ error: e?.message || '数据库错误' }, 500)
  }
})

// ---------------------------------------------------------------- Search (边缘缓存 + 无冗余 COUNT)

function calcRelevance(query: string, title = '', content = ''): number {
  const q = query.toLowerCase()
  const t = title.toLowerCase()
  const c = content.toLowerCase()
  let score = 0
  if (t === q) score += 100
  else if (t.startsWith(q)) score += 80
  else if (t.includes(q)) score += 60
  if (c.includes(q)) score += 20
  for (const w of q.split(/\s+/)) {
    if (w && t.includes(w)) score += 10
    if (w && c.includes(w)) score += 2
  }
  return score
}

api.get('/search', async (c) => {
  const q = (c.req.query('q') || '').trim()
  const typeParam = (c.req.query('type') || '').trim()
  // 限制最大翻页深度（page<=20），防止爬虫用超大 OFFSET 触发 SQLite 逐行跳读扫描放大
  const page = Math.min(20, Math.max(1, parseInt(c.req.query('page') || '1', 10) || 1))
  const limit = Math.min(Math.max(1, parseInt(c.req.query('limit') || '18', 10) || 18), 50)
  const sort = c.req.query('sort') || 'relevance'
  const order = c.req.query('order') || 'desc'

  if (!q || q.length < 2 || q === '*') {
    return json({ results: [], total: 0, page: 1, limit, query: q })
  }

  const offset = (page - 1) * limit
  const types = typeParam ? typeParam.split(',').filter(Boolean) : ['post', 'feed', 'deal']
  const ascOrder = order === 'asc'
  const perTypeLimit = Math.min(limit, types.length > 1 ? 8 : limit)

  try {
    const tasks: Promise<any[]>[] = []
    if (types.includes('post')) {
      tasks.push(
        searchPosts(q, perTypeLimit, offset, ascOrder, c.env).then(({ rows }) =>
          rows.map((p) => ({
            type: 'post',
            id: p.id,
            title: p.title,
            desc: p.summary || (p.content || '').replace(/[#*_`~\[\]>|]/g, '').slice(0, 140),
            url: `/posts/${p.id}`,
            time: p.created_at,
            views: p.views || 0,
            tags: p.tags || [],
            relevance: calcRelevance(q, p.title, p.summary || p.content || ''),
          })),
        ),
      )
    }
    if (types.includes('feed')) {
      tasks.push(
        searchFeeds(q, perTypeLimit, offset, ascOrder, c.env).then(({ rows }) =>
          rows.map((f) => ({
            type: 'feed',
            id: f.id,
            title: f.title,
            desc: f.summary || f.feed_type,
            url: f.url || '/feeds',
            time: f.published_at || f.created_at,
            feed_type: f.feed_type,
            priority: f.priority ?? undefined,
            tags: f.tags || [],
            relevance: calcRelevance(q, f.title, f.summary || ''),
          })),
        ),
      )
    }
    if (types.includes('deal')) {
      tasks.push(
        searchDeals(q, perTypeLimit, offset, ascOrder, c.env).then(({ rows }) =>
          rows.map((d) => ({
            type: 'deal',
            id: d.id,
            title: `${d.provider} · ${d.product}`,
            desc: `${d.price}${d.config ? ` · ${d.config}` : ''}`,
            url: d.url || '/deals',
            time: null,
            price: d.price,
            price_cny: d.price_cny,
            category: d.category,
            relevance: calcRelevance(q, `${d.provider} ${d.product}`, d.notes || ''),
          })),
        ),
      )
    }

    const parts = await Promise.all(tasks)
    const results = parts.flat()
    if (sort === 'time') {
      results.sort((a, b) => {
        const ta = a.time ? Date.parse(a.time) : 0
        const tb = b.time ? Date.parse(b.time) : 0
        return ascOrder ? ta - tb : tb - ta
      })
    } else {
      results.sort((a, b) => (ascOrder ? a.relevance - b.relevance : b.relevance - a.relevance))
    }

    const sliced = results.slice(0, limit)
    return new Response(
      JSON.stringify({ results: sliced, total: sliced.length, page, limit, query: q, type: types }),
      {
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=1800',
        },
      },
    )
  } catch (e: any) {
    return json({ error: e?.message || 'Search failed', results: [], total: 0 }, 500)
  }
})

export default api
