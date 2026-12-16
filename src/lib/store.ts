/**
 * 统一 D1 数据访问层（唯一允许写 SQL / Drizzle 的地方）。
 *
 * 架构要点：
 * 1. 所有方法显式接收 `env?: Env`，零全局可变状态。
 * 2. 标签查询优先走 `feed_tags` / `post_tags` 关联索引表，未回填时自动回退 LIKE。
 * 3. 全站标签统计 & 频道计数采用 `site_settings` 单行物化快照（读 1 行替代扫 3000+ 行），
 *    叠加 Isolate L1 Singleflight 缓存，彻底杜绝 D1 免费额度（500 万行/天）被打穿。
 * 4. 列表/Sitemap 查询只取必要列（用 substr/length 避免跨网传输数 MB 正文）。
 * 5. 搜索采用 `limit + 1` 判定翻页，砍掉冗余的全表 `COUNT(*)`。
 */
import { and, asc, desc, eq, getTableColumns, gte, inArray, like, ne, or, sql } from 'drizzle-orm'
import type { Env } from '../types'
import { getD1, getDb, jsonText, nowIso, parseJson } from './db'
import { invalidateMemory, memoize } from './cache'
import { normalizeTagKey } from './content'
import * as s from './schema'

const db = (env?: Env) => getDb(env)

const SNAP_TAGS_KEY = '_snap:tags'
const SNAP_COUNTS_KEY = '_snap:counts'
const SNAP_TTL_MS = 30 * 60_000 // 物化快照 D1 内 30 分钟有效

export interface TagStat {
  tag: string
  count: number
}

export interface SiteCountsSnapshot {
  posts: number
  feeds: number
  deals: number
  links: number
  feedTypes: Record<string, number>
  updatedAt: string
}

export interface TagStatsSnapshot {
  tags: TagStat[]
  totalItems: number
  updatedAt: string
}

// ---------------------------------------------------------------- 标签索引探测与同步

export async function tagIndexReady(env?: Env): Promise<boolean> {
  return memoize('sys:tagIdxReady', 60_000, async () => {
    try {
      const rows = await db(env).select({ one: sql<number>`1` }).from(s.feedTags).limit(1)
      return rows.length > 0
    } catch {
      return false
    }
  })
}

async function syncTags(
  kind: 'feed' | 'post',
  id: string | null | undefined,
  tags: string[] | null | undefined,
  env?: Env,
) {
  if (!id) return
  try {
    if (!(await tagIndexReady(env))) return
    const keys = [...new Set((tags || []).map(normalizeTagKey).filter(Boolean))]
    if (kind === 'feed') {
      await db(env).delete(s.feedTags).where(eq(s.feedTags.feed_id, id))
      if (keys.length) {
        await db(env).insert(s.feedTags).values(keys.map((k) => ({ feed_id: id, tag_key: k })))
      }
    } else {
      await db(env).delete(s.postTagsIndex).where(eq(s.postTagsIndex.post_id, id))
      if (keys.length) {
        await db(env).insert(s.postTagsIndex).values(keys.map((k) => ({ post_id: id, tag_key: k })))
      }
    }
  } catch (e: any) {
    console.error('[tag-index sync]', e?.message || e)
  }
}

async function dropTags(kind: 'feed' | 'post', ids: string[], env?: Env) {
  if (!ids.length) return
  try {
    if (!(await tagIndexReady(env))) return
    if (kind === 'feed') {
      await db(env).delete(s.feedTags).where(inArray(s.feedTags.feed_id, ids))
    } else {
      await db(env).delete(s.postTagsIndex).where(inArray(s.postTagsIndex.post_id, ids))
    }
  } catch (e: any) {
    console.error('[tag-index drop]', e?.message || e)
  }
}

// ---------------------------------------------------------------- 物化快照（单行读替代全表扫）

async function readSnapshot<T extends { updatedAt?: string }>(key: string, env?: Env): Promise<T | null> {
  try {
    const row = await db(env)
      .select({ value: s.siteSettings.value })
      .from(s.siteSettings)
      .where(eq(s.siteSettings.key, key))
      .get()
    if (!row) return null
    const parsed = parseJson<T | null>(row.value, null)
    if (!parsed?.updatedAt) return null
    const age = Date.now() - Date.parse(parsed.updatedAt)
    if (Number.isFinite(age) && age < SNAP_TTL_MS) return parsed
    return null
  } catch {
    return null
  }
}

async function writeSnapshot(key: string, data: unknown, env?: Env): Promise<void> {
  try {
    const now = nowIso()
    await db(env)
      .insert(s.siteSettings)
      .values({ key, value: jsonText(data), created_at: now, updated_at: now })
      .onConflictDoUpdate({
        target: s.siteSettings.key,
        set: { value: jsonText(data), updated_at: now },
      })
  } catch (e: any) {
    console.error(`[snapshot write:${key}]`, e?.message || e)
  }
}

export async function computeTagStats(env?: Env): Promise<TagStatsSnapshot> {
  const counts = new Map<string, number>()

  if (await tagIndexReady(env)) {
    const [feedAgg, postAgg] = await Promise.all([
      db(env)
        .select({ tag: s.feedTags.tag_key, n: sql<number>`count(*)` })
        .from(s.feedTags)
        .groupBy(s.feedTags.tag_key),
      db(env)
        .select({ tag: s.postTagsIndex.tag_key, n: sql<number>`count(*)` })
        .from(s.postTagsIndex)
        .groupBy(s.postTagsIndex.tag_key),
    ])
    for (const r of feedAgg) counts.set(r.tag, (counts.get(r.tag) || 0) + Number(r.n))
    for (const r of postAgg) counts.set(r.tag, (counts.get(r.tag) || 0) + Number(r.n))
  } else {
    const [feedRows, postRows] = await Promise.all([
      db(env).select({ tags: s.feeds.tags }).from(s.feeds),
      db(env).select({ tags: s.posts.tags }).from(s.posts),
    ])
    for (const r of postRows) {
      for (const t of parseJson<string[]>(r.tags, [])) {
        const k = normalizeTagKey(t)
        if (k) counts.set(k, (counts.get(k) || 0) + 1)
      }
    }
    for (const r of feedRows) {
      for (const t of parseJson<string[]>(r.tags, [])) {
        const k = normalizeTagKey(t)
        if (k) counts.set(k, (counts.get(k) || 0) + 1)
      }
    }
  }

  const tags: TagStat[] = [...counts.entries()]
    .map(([tag, count]) => ({ tag, count }))
    .sort((a, b) => b.count - a.count)
  const totalItems = tags.reduce((sum, item) => sum + item.count, 0)
  const snap: TagStatsSnapshot = { tags, totalItems, updatedAt: nowIso() }
  await writeSnapshot(SNAP_TAGS_KEY, snap, env)
  return snap
}

/** 全站标签聚合：L1(5m) -> D1 单行快照(30m) -> 索引聚合回源。 */
export async function getTagStats(env?: Env): Promise<TagStatsSnapshot> {
  return memoize('snap:tags', 300_000, async () => {
    const snap = await readSnapshot<TagStatsSnapshot>(SNAP_TAGS_KEY, env)
    if (snap) return snap
    try {
      return await computeTagStats(env)
    } catch (e: any) {
      console.error('[getTagStats]', e?.message || e)
      return { tags: [], totalItems: 0, updatedAt: '' }
    }
  })
}

/** 正文自动内链词表（复用同一份缓存，0 额外 D1 读）。 */
export async function listTagVocabulary(env?: Env, limit = 250): Promise<string[]> {
  const { tags } = await getTagStats(env)
  return tags.slice(0, limit).map((t) => t.tag)
}

export async function computeSiteCounts(env?: Env): Promise<SiteCountsSnapshot> {
  const [postRow, dealRow, linkRow, feedAgg] = await Promise.all([
    db(env).select({ n: sql<number>`count(*)` }).from(s.posts),
    db(env).select({ n: sql<number>`count(*)` }).from(s.deals).where(eq(s.deals.is_active, 1)),
    db(env).select({ n: sql<number>`count(*)` }).from(s.links),
    db(env)
      .select({ type: s.feeds.feed_type, n: sql<number>`count(*)` })
      .from(s.feeds)
      .groupBy(s.feeds.feed_type),
  ])

  const feedTypes: Record<string, number> = {}
  let feedsTotal = 0
  for (const r of feedAgg) {
    const n = Number(r.n || 0)
    feedTypes[r.type] = n
    feedsTotal += n
  }

  const snap: SiteCountsSnapshot = {
    posts: Number(postRow[0]?.n ?? 0),
    feeds: feedsTotal,
    deals: Number(dealRow[0]?.n ?? 0),
    links: Number(linkRow[0]?.n ?? 0),
    feedTypes,
    updatedAt: nowIso(),
  }
  await writeSnapshot(SNAP_COUNTS_KEY, snap, env)
  return snap
}

/** 全站各频道计数：L1(2m) -> D1 单行快照(30m) -> 一次聚合。 */
export async function getSiteCounts(env?: Env): Promise<SiteCountsSnapshot> {
  return memoize('snap:counts', 120_000, async () => {
    const snap = await readSnapshot<SiteCountsSnapshot>(SNAP_COUNTS_KEY, env)
    if (snap) return snap
    return computeSiteCounts(env)
  })
}

function isoOrNull(v: unknown): string | null {
  if (v === null || v === undefined || v === '') return null
  if (typeof v === 'string') return v
  const d = new Date(v as any)
  return Number.isNaN(d.getTime()) ? null : d.toISOString()
}

// ---------------------------------------------------------------- posts

const postTags = (row: any) => ({ ...row, tags: parseJson<string[]>(row.tags, []) })

export interface PostLite {
  id: string
  title: string
  summary: string | null
  content: string
  content_length: number
  created_at: string
  updated_at?: string
  views: number
  author?: string | null
  tags: string[]
}

/** 轻量文章列表（只取前 480 字 + 正文长度，避免跨网搬运数 MB Markdown）。 */
export async function listRecentPosts(limit = 12, env?: Env): Promise<PostLite[]> {
  return memoize(`posts:recent:${limit}`, 60_000, async () => {
    const rows = await db(env)
      .select({
        id: s.posts.id,
        title: s.posts.title,
        summary: s.posts.summary,
        content: sql<string>`substr(coalesce(${s.posts.content}, ''), 1, 480)`,
        content_length: sql<number>`length(coalesce(${s.posts.content}, ''))`,
        created_at: s.posts.created_at,
        updated_at: s.posts.updated_at,
        views: s.posts.views,
        author: s.posts.author,
        tags: s.posts.tags,
      })
      .from(s.posts)
      .orderBy(desc(s.posts.created_at))
      .limit(limit)
    return rows.map((r) => ({ ...postTags(r), content_length: Number(r.content_length || 0) }))
  })
}

export async function listPostsPageLite(limit: number, offset: number, env?: Env): Promise<PostLite[]> {
  const rows = await db(env)
    .select({
      id: s.posts.id,
      title: s.posts.title,
      summary: s.posts.summary,
      content: sql<string>`substr(coalesce(${s.posts.content}, ''), 1, 480)`,
      content_length: sql<number>`length(coalesce(${s.posts.content}, ''))`,
      created_at: s.posts.created_at,
      updated_at: s.posts.updated_at,
      views: s.posts.views,
      author: s.posts.author,
      tags: s.posts.tags,
    })
    .from(s.posts)
    .orderBy(desc(s.posts.created_at))
    .limit(limit)
    .offset(offset)
  return rows.map((r) => ({ ...postTags(r), content_length: Number(r.content_length || 0) }))
}

export async function listPostsPage(limit: number, offset: number, env?: Env) {
  const rows = await db(env)
    .select({
      id: s.posts.id,
      title: s.posts.title,
      summary: s.posts.summary,
      content: s.posts.content,
      created_at: s.posts.created_at,
      updated_at: s.posts.updated_at,
      views: s.posts.views,
      author: s.posts.author,
      tags: s.posts.tags,
    })
    .from(s.posts)
    .orderBy(desc(s.posts.created_at))
    .limit(limit)
    .offset(offset)
  return rows.map(postTags)
}

export async function listSitemapPosts(env?: Env) {
  return memoize('posts:sitemap', 300_000, async () => {
    return db(env)
      .select({ id: s.posts.id, created_at: s.posts.created_at, updated_at: s.posts.updated_at })
      .from(s.posts)
      .orderBy(desc(s.posts.created_at))
  })
}

export async function countPosts(env?: Env): Promise<number> {
  const counts = await getSiteCounts(env)
  return counts.posts
}

export async function getPost(id: string, env?: Env) {
  const row = await db(env).select().from(s.posts).where(eq(s.posts.id, id)).get()
  return row ? postTags(row) : null
}

export async function getPostLite(id: string, env?: Env) {
  const row = await db(env)
    .select({ id: s.posts.id, title: s.posts.title, tags: s.posts.tags })
    .from(s.posts)
    .where(eq(s.posts.id, id))
    .get()
  return row ? postTags(row) : null
}

export async function getOtherPosts(id: string, limit = 8, env?: Env) {
  return db(env)
    .select({
      id: s.posts.id,
      title: s.posts.title,
      views: s.posts.views,
      created_at: s.posts.created_at,
    })
    .from(s.posts)
    .where(ne(s.posts.id, id))
    .orderBy(desc(s.posts.created_at))
    .limit(limit)
}

export async function listPostCandidates(excludeId: string, limit = 30, env?: Env) {
  const rows = await db(env)
    .select({
      id: s.posts.id,
      title: s.posts.title,
      summary: s.posts.summary,
      created_at: s.posts.created_at,
      views: s.posts.views,
      tags: s.posts.tags,
    })
    .from(s.posts)
    .where(ne(s.posts.id, excludeId))
    .orderBy(desc(s.posts.created_at))
    .limit(limit)
  return rows.map(postTags)
}

export async function listPostsByTag(tag: string, limit: number, offset = 0, env?: Env): Promise<PostLite[]> {
  const key = normalizeTagKey(tag)
  const cols = {
    id: s.posts.id,
    title: s.posts.title,
    summary: s.posts.summary,
    content: sql<string>`substr(coalesce(${s.posts.content}, ''), 1, 360)`,
    content_length: sql<number>`length(coalesce(${s.posts.content}, ''))`,
    created_at: s.posts.created_at,
    views: s.posts.views,
    author: s.posts.author,
    tags: s.posts.tags,
  }
  if (await tagIndexReady(env)) {
    if (!key) return []
    const rows = await db(env)
      .select(cols)
      .from(s.posts)
      .innerJoin(s.postTagsIndex, eq(s.postTagsIndex.post_id, s.posts.id))
      .where(eq(s.postTagsIndex.tag_key, key))
      .orderBy(desc(s.posts.created_at))
      .limit(limit)
      .offset(offset)
    return rows.map((r) => ({ ...postTags(r), content_length: Number(r.content_length || 0) }))
  }
  const rows = await db(env)
    .select(cols)
    .from(s.posts)
    .where(like(s.posts.tags, `%${JSON.stringify(tag).slice(1, -1)}%`))
    .orderBy(desc(s.posts.created_at))
    .limit(limit)
    .offset(offset)
  return rows.map((r) => ({ ...postTags(r), content_length: Number(r.content_length || 0) }))
}

export async function listPostsByAnyTag(tags: string[], limit: number, env?: Env): Promise<PostLite[]> {
  if (tags.length === 0) return []
  const keys = [...new Set(tags.map(normalizeTagKey).filter(Boolean))]
  const cols = {
    id: s.posts.id,
    title: s.posts.title,
    summary: s.posts.summary,
    content: sql<string>`substr(coalesce(${s.posts.content}, ''), 1, 360)`,
    content_length: sql<number>`length(coalesce(${s.posts.content}, ''))`,
    created_at: s.posts.created_at,
    views: s.posts.views,
    author: s.posts.author,
    tags: s.posts.tags,
  }
  if (keys.length && (await tagIndexReady(env))) {
    const rows = await db(env)
      .select(cols)
      .from(s.posts)
      .innerJoin(s.postTagsIndex, eq(s.postTagsIndex.post_id, s.posts.id))
      .where(inArray(s.postTagsIndex.tag_key, keys))
      .groupBy(s.posts.id)
      .orderBy(desc(s.posts.created_at))
      .limit(limit)
    return rows.map((r) => ({ ...postTags(r), content_length: Number(r.content_length || 0) }))
  }
  const where = or(...tags.map((t) => like(s.posts.tags, `%${JSON.stringify(t).slice(1, -1)}%`)))
  const rows = await db(env)
    .select(cols)
    .from(s.posts)
    .where(where)
    .orderBy(desc(s.posts.created_at))
    .limit(limit)
  return rows.map((r) => ({ ...postTags(r), content_length: Number(r.content_length || 0) }))
}

export async function createPost(input: any, env?: Env) {
  const now = nowIso()
  const row = await db(env)
    .insert(s.posts)
    .values({
      title: input.title,
      summary: input.summary ?? null,
      content: input.content ?? '',
      tags: jsonText(input.tags ?? []),
      author: input.author ?? 'XTcer',
      created_at: now,
      updated_at: now,
    })
    .returning()
    .get()
  await syncTags('post', row?.id, parseJson<string[]>(row?.tags, []), env)
  invalidateMemory('posts:', 'snap:')
  return postTags(row)
}

export async function updatePost(id: string, patch: Record<string, any>, env?: Env) {
  const values: any = { ...patch, updated_at: patch.updated_at || nowIso() }
  if (values.tags !== undefined) values.tags = jsonText(values.tags)
  const row = await db(env)
    .update(s.posts)
    .set(values)
    .where(eq(s.posts.id, id))
    .returning()
    .get()
  if (row && values.tags !== undefined) {
    await syncTags('post', id, parseJson<string[]>(row.tags, []), env)
  }
  invalidateMemory('posts:', 'snap:')
  return row ? postTags(row) : null
}

export async function deletePost(id: string, env?: Env) {
  await db(env).delete(s.posts).where(eq(s.posts.id, id))
  await dropTags('post', [id], env)
  invalidateMemory('posts:', 'snap:')
}

export async function existingPostIds(ids: string[], env?: Env) {
  if (ids.length === 0) return []
  const rows = await db(env).select({ id: s.posts.id }).from(s.posts).where(inArray(s.posts.id, ids))
  return rows.map((r) => r.id)
}

export async function deletePosts(ids: string[], env?: Env) {
  if (ids.length === 0) return
  await db(env).delete(s.posts).where(inArray(s.posts.id, ids))
  await dropTags('post', ids, env)
  invalidateMemory('posts:', 'snap:')
}

export async function getPostTagsMap(ids: string[], env?: Env) {
  const map = new Map<string, string[]>()
  if (ids.length === 0) return map
  const rows = await db(env)
    .select({ id: s.posts.id, tags: s.posts.tags })
    .from(s.posts)
    .where(inArray(s.posts.id, ids))
  for (const r of rows) map.set(r.id, parseJson<string[]>(r.tags, []))
  return map
}

export async function listUntaggedPosts(limit: number, env?: Env) {
  const rows = await db(env)
    .select({ id: s.posts.id, title: s.posts.title, content: s.posts.content, tags: s.posts.tags })
    .from(s.posts)
    .where(or(eq(s.posts.tags, '[]'), eq(s.posts.tags, ''), sql`${s.posts.tags} IS NULL`))
    .orderBy(desc(s.posts.created_at))
    .limit(limit)
  return rows.map(postTags)
}

export async function incrementPostViews(id: string, env?: Env) {
  const row = await db(env)
    .update(s.posts)
    .set({ views: sql`${s.posts.views} + 1` })
    .where(eq(s.posts.id, id))
    .returning({ views: s.posts.views })
    .get()
  return row?.views ?? null
}

// ---------------------------------------------------------------- links

export async function listLinks(env?: Env) {
  return memoize('links:all', 120_000, async () => {
    return db(env).select().from(s.links).orderBy(asc(s.links.sort_order))
  })
}

export async function createLink(input: any, env?: Env) {
  const row = await db(env)
    .insert(s.links)
    .values({
      title: input.title,
      url: input.url,
      description: input.description ?? null,
      icon: input.icon ?? null,
      category: input.category ?? '默认',
      sort_order: Number(input.sort_order ?? 0),
    })
    .returning()
    .get()
  invalidateMemory('links:', 'snap:counts')
  return row
}

export async function updateLink(id: string, patch: Record<string, any>, env?: Env) {
  const row = await db(env).update(s.links).set(patch).where(eq(s.links.id, id)).returning().get()
  invalidateMemory('links:')
  return row
}

export async function deleteLink(id: string, env?: Env) {
  await db(env).delete(s.links).where(eq(s.links.id, id))
  invalidateMemory('links:', 'snap:counts')
}

// ---------------------------------------------------------------- deals

export async function listDeals(
  opts: { includeExpired?: boolean; category?: string | null; region?: string | null } = {},
  env?: Env,
) {
  const isDefaultPublic = !opts.includeExpired && !opts.category && !opts.region
  const loader = async () => {
    const today = new Date().toISOString().slice(0, 10)
    const where: any[] = [eq(s.deals.is_active, 1)]
    if (!opts.includeExpired) {
      where.push(or(sql`${s.deals.expiry} IS NULL`, gte(s.deals.expiry, today)))
    }
    if (opts.category) where.push(eq(s.deals.category, opts.category))
    if (opts.region) where.push(eq(s.deals.region, opts.region))
    return db(env)
      .select()
      .from(s.deals)
      .where(and(...where))
      .orderBy(sql`${s.deals.price_cny} IS NULL`, asc(s.deals.price_cny))
      .limit(2000)
  }
  return isDefaultPublic ? memoize('deals:active', 90_000, loader) : loader()
}

export async function listAllDeals(env?: Env) {
  return db(env).select().from(s.deals).orderBy(desc(s.deals.created_at)).limit(2000)
}

const dealBool = (v: any) => (typeof v === 'boolean' ? (v ? 1 : 0) : v)

export async function createDeal(input: any, env?: Env) {
  const now = nowIso()
  const row = await db(env)
    .insert(s.deals)
    .values({ ...input, is_active: dealBool(input.is_active ?? 1), created_at: now, updated_at: now })
    .returning()
    .get()
  invalidateMemory('deals:', 'snap:counts')
  return row
}

export async function upsertDeal(input: any, env?: Env) {
  const now = nowIso()
  const values = { ...input, is_active: dealBool(input.is_active ?? 1), updated_at: now }
  const row = await db(env)
    .insert(s.deals)
    .values({ ...values, created_at: now })
    .onConflictDoUpdate({ target: [s.deals.provider, s.deals.product], set: values })
    .returning()
    .get()
  invalidateMemory('deals:', 'snap:counts')
  return row
}

export async function updateDeal(id: string, patch: Record<string, any>, env?: Env) {
  const values: any = { ...patch, updated_at: patch.updated_at || nowIso() }
  if (values.is_active !== undefined) values.is_active = dealBool(values.is_active)
  const row = await db(env).update(s.deals).set(values).where(eq(s.deals.id, id)).returning().get()
  invalidateMemory('deals:', 'snap:counts')
  return row
}

export async function deleteDeal(id: string, env?: Env) {
  await db(env).delete(s.deals).where(eq(s.deals.id, id))
  invalidateMemory('deals:', 'snap:counts')
}

// ---------------------------------------------------------------- feeds

const feedRow = (row: any) => ({
  ...row,
  tags: parseJson<string[]>(row.tags, []),
  metadata: parseJson<Record<string, any> | null>(row.metadata, null),
})

export async function countFeeds(env?: Env): Promise<number> {
  return (await getSiteCounts(env)).feeds
}

export async function countFeedsByType(type: string, env?: Env): Promise<number> {
  const counts = await getSiteCounts(env)
  return counts.feedTypes[type] ?? 0
}

export async function listFeedsPage(
  opts: { limit: number; offset: number; type?: string | null },
  env?: Env,
) {
  const where = opts.type ? eq(s.feeds.feed_type, opts.type) : undefined
  const rows = await db(env)
    .select()
    .from(s.feeds)
    .where(where)
    .orderBy(desc(s.feeds.created_at))
    .limit(opts.limit)
    .offset(opts.offset)
  return rows.map(feedRow)
}

export async function listRecentFeeds(limit = 10, env?: Env) {
  return memoize(`feeds:recent:${limit}`, 60_000, async () => {
    const rows = await db(env).select().from(s.feeds).orderBy(desc(s.feeds.created_at)).limit(limit)
    return rows.map(feedRow)
  })
}

export async function listFeedsByPriority(
  opts: { limit: number; type?: string | null; priority?: string | null },
  env?: Env,
) {
  const where: any[] = []
  if (opts.type) where.push(eq(s.feeds.feed_type, opts.type))
  if (opts.priority) where.push(eq(s.feeds.priority, opts.priority))
  const rows = await db(env)
    .select()
    .from(s.feeds)
    .where(where.length ? and(...where) : undefined)
    .orderBy(sql`${s.feeds.published_at} IS NULL`, desc(s.feeds.published_at))
    .limit(opts.limit)
  return rows.map(feedRow)
}

export async function listFeedsByTypes(types: string[], limit: number, env?: Env) {
  if (types.length === 0) return []
  const rows = await db(env)
    .select()
    .from(s.feeds)
    .where(inArray(s.feeds.feed_type, types))
    .orderBy(desc(s.feeds.created_at))
    .limit(limit)
  return rows.map(feedRow)
}

export async function listFeedsByTag(tag: string, limit: number, offset = 0, env?: Env) {
  const key = normalizeTagKey(tag)
  const order = sql`${s.feeds.published_at} IS NULL`
  if (await tagIndexReady(env)) {
    if (!key) return []
    const rows = await db(env)
      .select({ ...getTableColumns(s.feeds) })
      .from(s.feeds)
      .innerJoin(s.feedTags, eq(s.feedTags.feed_id, s.feeds.id))
      .where(eq(s.feedTags.tag_key, key))
      .orderBy(order, desc(s.feeds.published_at))
      .limit(limit)
      .offset(offset)
    return rows.map(feedRow)
  }
  const rows = await db(env)
    .select()
    .from(s.feeds)
    .where(like(s.feeds.tags, `%${JSON.stringify(tag).slice(1, -1)}%`))
    .orderBy(order, desc(s.feeds.published_at))
    .limit(limit)
    .offset(offset)
  return rows.map(feedRow)
}

function feedValues(input: any, now: string) {
  return {
    feed_type: input.feed_type,
    title: input.title,
    url: input.url ?? null,
    normalized_url: input.normalized_url ?? null,
    source: input.source ?? null,
    summary: input.summary ?? null,
    tags: input.tags === undefined || input.tags === null ? null : jsonText(input.tags),
    priority: input.priority ?? 'normal',
    metadata: input.metadata === undefined || input.metadata === null ? null : jsonText(input.metadata),
    url_hash: input.url_hash ?? null,
    published_at: input.published_at ?? now,
    created_at: now,
    updated_at: now,
  }
}

export async function createFeed(input: any, env?: Env) {
  const now = nowIso()
  const row = await db(env).insert(s.feeds).values(feedValues(input, now)).returning().get()
  await syncTags('feed', row?.id, parseJson<string[]>(row?.tags, []), env)
  invalidateMemory('feeds:', 'snap:')
  return feedRow(row)
}

export async function upsertFeed(input: any, env?: Env) {
  const now = nowIso()
  const values = feedValues(input, now)
  const row = await db(env)
    .insert(s.feeds)
    .values(values)
    .onConflictDoUpdate({ target: [s.feeds.feed_type, s.feeds.title], set: values })
    .returning()
    .get()
  await syncTags('feed', row?.id, parseJson<string[]>(row?.tags, []), env)
  invalidateMemory('feeds:', 'snap:')
  return feedRow(row)
}

export async function updateFeed(id: string, patch: Record<string, any>, env?: Env) {
  const values: any = { ...patch, updated_at: patch.updated_at || nowIso() }
  if (values.tags !== undefined) values.tags = values.tags === null ? null : jsonText(values.tags)
  if (values.metadata !== undefined) values.metadata = values.metadata === null ? null : jsonText(values.metadata)
  const row = await db(env).update(s.feeds).set(values).where(eq(s.feeds.id, id)).returning().get()
  if (row && values.tags !== undefined) {
    await syncTags('feed', id, parseJson<string[]>(row.tags, []), env)
  }
  invalidateMemory('feeds:', 'snap:')
  return row ? feedRow(row) : null
}

export async function deleteFeed(id: string, env?: Env) {
  await db(env).delete(s.feeds).where(eq(s.feeds.id, id))
  await dropTags('feed', [id], env)
  invalidateMemory('feeds:', 'snap:')
}

export async function findFeedByUrlHash(type: string, urlHash: string, env?: Env) {
  return db(env)
    .select({ id: s.feeds.id })
    .from(s.feeds)
    .where(and(eq(s.feeds.feed_type, type), eq(s.feeds.url_hash, urlHash)))
    .limit(1)
    .get()
}

export async function listRecentFeedsOfType(type: string, sinceIso: string, limit = 100, env?: Env) {
  return db(env)
    .select({ id: s.feeds.id, title: s.feeds.title, summary: s.feeds.summary, tags: s.feeds.tags })
    .from(s.feeds)
    .where(and(eq(s.feeds.feed_type, type), gte(s.feeds.created_at, sinceIso)))
    .orderBy(desc(s.feeds.created_at))
    .limit(limit)
}

// ---------------------------------------------------------------- assets & files

export async function findAssetsByHash(hash: string, env?: Env) {
  return db(env).select().from(s.assets).where(eq(s.assets.content_hash, hash))
}

export async function createAsset(input: any, env?: Env) {
  return db(env)
    .insert(s.assets)
    .values({
      key: input.key,
      url: input.url,
      thumbnail_url: input.thumbnail_url ?? null,
      filename: input.filename ?? null,
      content_type: input.content_type ?? null,
      size: input.size ?? null,
      content_hash: input.content_hash ?? null,
      tags: jsonText(input.tags ?? []),
    })
    .returning()
    .get()
}

export async function updateAssetThumbnail(hash: string, thumbnailUrl: string, env?: Env) {
  await db(env).update(s.assets).set({ thumbnail_url: thumbnailUrl }).where(eq(s.assets.content_hash, hash))
}

export async function queryAssets(
  opts: {
    page: number
    limit: number
    search?: string | null
    tag?: string | null
    dateFrom?: string | null
    dateTo?: string | null
  },
  env?: Env,
) {
  const where: any[] = []
  if (opts.search) {
    const pattern = `%${opts.search}%`
    where.push(or(like(s.assets.filename, pattern), like(s.assets.content_hash, pattern)))
  }
  if (opts.tag) where.push(like(s.assets.tags, `%${JSON.stringify(opts.tag).slice(1, -1)}%`))
  if (opts.dateFrom) where.push(gte(s.assets.created_at, opts.dateFrom))
  if (opts.dateTo) where.push(sql`${s.assets.created_at} <= ${opts.dateTo + 'T23:59:59'}`)
  const filter = where.length ? and(...where) : undefined

  const offset = (opts.page - 1) * opts.limit
  const [rows, counted, all] = await Promise.all([
    db(env).select().from(s.assets).where(filter).orderBy(desc(s.assets.created_at)).limit(opts.limit).offset(offset),
    db(env).select({ n: sql<number>`count(*)` }).from(s.assets).where(filter),
    db(env).select({ tags: s.assets.tags }).from(s.assets),
  ])

  const allTags = [...new Set(all.flatMap((a) => parseJson<string[]>(a.tags, [])))].sort()
  return {
    files: rows.map((r) => ({ ...r, tags: parseJson<string[]>(r.tags, []) })),
    total: Number(counted[0]?.n ?? 0),
    allTags,
    totalSize: rows.reduce((sum, f) => sum + (f.size || 0), 0),
  }
}

export async function updateAsset(id: string, patch: Record<string, any>, env?: Env) {
  const values: any = { ...patch }
  if (values.tags !== undefined) values.tags = jsonText(values.tags)
  return db(env).update(s.assets).set(values).where(eq(s.assets.id, id)).returning().get()
}

export async function deleteAsset(id: string, env?: Env) {
  await db(env).delete(s.assets).where(eq(s.assets.id, id))
}

export async function deleteAssetByKey(key: string, env?: Env) {
  await db(env).delete(s.assets).where(eq(s.assets.key, key))
}

export async function getFileBySlug(slug: string, env?: Env) {
  return db(env).select().from(s.files).where(eq(s.files.share_slug, slug)).get()
}

export async function getFileById(id: string, env?: Env) {
  return db(env).select().from(s.files).where(eq(s.files.id, id)).get()
}

export async function fileSlugExists(slug: string, excludeId?: string, env?: Env) {
  const where = excludeId
    ? and(eq(s.files.share_slug, slug), ne(s.files.id, excludeId))
    : eq(s.files.share_slug, slug)
  const row = await db(env).select({ id: s.files.id }).from(s.files).where(where).limit(1).get()
  return !!row
}

export async function listFilesPage(opts: { limit: number; offset: number; q?: string | null }, env?: Env) {
  const where = opts.q ? like(s.files.filename, `%${opts.q}%`) : undefined
  const [rows, counted] = await Promise.all([
    db(env).select().from(s.files).where(where).orderBy(desc(s.files.created_at)).limit(opts.limit).offset(opts.offset),
    db(env).select({ n: sql<number>`count(*)` }).from(s.files).where(where),
  ])
  return { rows, total: Number(counted[0]?.n ?? 0) }
}

export async function createFile(input: any, env?: Env) {
  return db(env)
    .insert(s.files)
    .values({
      key: input.key,
      url: input.url,
      filename: input.filename,
      content_type: input.content_type ?? null,
      size: input.size ?? null,
      share_slug: input.share_slug,
      password: input.password ?? null,
      downloads: input.downloads ?? 0,
      expires_at: isoOrNull(input.expires_at),
    })
    .returning()
    .get()
}

export async function updateFile(id: string, patch: Record<string, any>, env?: Env) {
  const values: any = { ...patch }
  if (values.expires_at !== undefined) values.expires_at = isoOrNull(values.expires_at)
  return db(env).update(s.files).set(values).where(eq(s.files.id, id)).returning().get()
}

export async function deleteFile(id: string, env?: Env) {
  await db(env).delete(s.files).where(eq(s.files.id, id))
}

export async function incrementFileDownloads(slug: string, env?: Env) {
  await db(env)
    .update(s.files)
    .set({ downloads: sql`${s.files.downloads} + 1` })
    .where(eq(s.files.share_slug, slug))
}

// ---------------------------------------------------------------- deal_likes

export async function listLikeCounts(env?: Env): Promise<Record<string, number>> {
  return memoize('likes:all', 60_000, async () => {
    const rows = await db(env)
      .select({ target: s.dealLikes.target, n: sql<number>`count(*)` })
      .from(s.dealLikes)
      .groupBy(s.dealLikes.target)
    const map: Record<string, number> = {}
    for (const r of rows) {
      if (typeof r.target === 'string') map[r.target] = Number(r.n)
    }
    return map
  })
}

export async function addLike(target: string, ipHash: string, env?: Env) {
  await db(env)
    .insert(s.dealLikes)
    .values({ target, ip_hash: ipHash, created_at: nowIso() })
    .onConflictDoNothing()
  invalidateMemory('likes:')
}

export async function countLikes(target: string, env?: Env) {
  const [row] = await db(env)
    .select({ n: sql<number>`count(*)` })
    .from(s.dealLikes)
    .where(eq(s.dealLikes.target, target))
  return Number(row?.n ?? 0)
}

// ---------------------------------------------------------------- feedback & comments

export async function createFeedback(
  input: { message: string; contact?: string | null; ip_hash?: string | null; path?: string | null },
  env?: Env,
) {
  return db(env)
    .insert(s.feedback)
    .values({
      message: input.message,
      contact: input.contact ?? null,
      ip_hash: input.ip_hash ?? null,
      path: input.path ?? null,
      handled: 0,
      created_at: nowIso(),
    })
    .returning()
    .get()
}

export async function listFeedback(env?: Env) {
  return db(env).select().from(s.feedback).orderBy(desc(s.feedback.created_at)).limit(300)
}

export async function setFeedbackHandled(id: string, handled: boolean, env?: Env) {
  return db(env)
    .update(s.feedback)
    .set({ handled: handled ? 1 : 0 })
    .where(eq(s.feedback.id, id))
    .returning()
    .get()
}

export async function deleteFeedback(id: string, env?: Env) {
  await db(env).delete(s.feedback).where(eq(s.feedback.id, id))
}

export interface CommentRow {
  id: string
  post_id: string
  parent_id: string | null
  author: string
  content: string
  created_at: string
}

export async function listComments(postId: string, env?: Env): Promise<CommentRow[]> {
  return db(env)
    .select({
      id: s.comments.id,
      post_id: s.comments.post_id,
      parent_id: s.comments.parent_id,
      author: s.comments.author,
      content: s.comments.content,
      created_at: s.comments.created_at,
    })
    .from(s.comments)
    .where(and(eq(s.comments.post_id, postId), eq(s.comments.status, 'visible')))
    .orderBy(asc(s.comments.created_at))
    .limit(500)
}

export async function createComment(
  input: { post_id: string; parent_id?: string | null; author: string; content: string; ip_hash: string },
  env?: Env,
) {
  return db(env)
    .insert(s.comments)
    .values({
      post_id: input.post_id,
      parent_id: input.parent_id ?? null,
      author: input.author,
      content: input.content,
      ip_hash: input.ip_hash,
      status: 'visible',
      created_at: nowIso(),
    })
    .returning()
    .get()
}

export async function listAllComments(env?: Env) {
  return db(env).select().from(s.comments).orderBy(desc(s.comments.created_at)).limit(300)
}

export async function setCommentStatus(id: string, status: 'visible' | 'hidden', env?: Env) {
  return db(env).update(s.comments).set({ status }).where(eq(s.comments.id, id)).returning().get()
}

export async function deleteComment(id: string, env?: Env) {
  await db(env).delete(s.comments).where(eq(s.comments.id, id))
}

// ---------------------------------------------------------------- blacklist & settings

export async function listBlacklist(env?: Env) {
  return db(env).select().from(s.blacklist).orderBy(desc(s.blacklist.created_at)).limit(500)
}

export async function isBlacklisted(ip: string, env?: Env) {
  const row = await db(env).select({ id: s.blacklist.id }).from(s.blacklist).where(eq(s.blacklist.ip, ip)).limit(1).get()
  return !!row
}

export async function addBlacklist(ip: string, reason?: string | null, env?: Env) {
  return db(env)
    .insert(s.blacklist)
    .values({ ip, reason: reason ?? null, created_at: nowIso() })
    .onConflictDoUpdate({ target: s.blacklist.ip, set: { reason: reason ?? null } })
    .returning()
    .get()
}

export async function deleteBlacklist(id: string, env?: Env) {
  await db(env).delete(s.blacklist).where(eq(s.blacklist.id, id))
}

export async function getSetting<T = any>(key: string, env?: Env): Promise<T | null> {
  return memoize(`setting:${key}`, 60_000, async () => {
    const row = await db(env)
      .select({ value: s.siteSettings.value })
      .from(s.siteSettings)
      .where(eq(s.siteSettings.key, key))
      .get()
    if (!row) return null
    return parseJson<T>(row.value, null as any)
  })
}

export async function listSettings(env?: Env) {
  const rows = await db(env).select().from(s.siteSettings)
  return rows
    .filter((r) => !r.key.startsWith('_snap:'))
    .map((r) => ({ ...r, value: parseJson<any>(r.value, null) }))
}

export async function upsertSetting(key: string, value: unknown, env?: Env) {
  const now = nowIso()
  const row = await db(env)
    .insert(s.siteSettings)
    .values({ key, value: jsonText(value), created_at: now, updated_at: now })
    .onConflictDoUpdate({ target: s.siteSettings.key, set: { value: jsonText(value), updated_at: now } })
    .returning()
    .get()
  invalidateMemory(`setting:${key}`)
  return row
}

// ---------------------------------------------------------------- 搜索（limit+1 砍掉冗余 COUNT(*)）

export async function searchPosts(q: string, limit: number, offset: number, asc_ = false, env?: Env) {
  const pattern = `%${q}%`
  const where = or(like(s.posts.title, pattern), like(s.posts.summary, pattern), like(s.posts.tags, pattern), like(s.posts.content, pattern))
  const rows = await db(env)
    .select({
      id: s.posts.id,
      title: s.posts.title,
      summary: s.posts.summary,
      content: sql<string>`substr(coalesce(${s.posts.content}, ''), 1, 300)`,
      created_at: s.posts.created_at,
      views: s.posts.views,
      tags: s.posts.tags,
    })
    .from(s.posts)
    .where(where)
    .orderBy(asc_ ? asc(s.posts.created_at) : desc(s.posts.created_at))
    .limit(limit + 1)
    .offset(offset)
  const hasMore = rows.length > limit
  const sliced = rows.slice(0, limit).map(postTags)
  return { rows: sliced, hasMore }
}

export async function searchFeeds(q: string, limit: number, offset: number, asc_ = false, env?: Env) {
  const pattern = `%${q}%`
  const where = or(like(s.feeds.title, pattern), like(s.feeds.summary, pattern), like(s.feeds.tags, pattern))
  const rows = await db(env)
    .select()
    .from(s.feeds)
    .where(where)
    .orderBy(sql`${s.feeds.published_at} IS NULL`, asc_ ? asc(s.feeds.published_at) : desc(s.feeds.published_at))
    .limit(limit + 1)
    .offset(offset)
  const hasMore = rows.length > limit
  return { rows: rows.slice(0, limit).map(feedRow), hasMore }
}

export async function searchDeals(q: string, limit: number, offset: number, asc_ = false, env?: Env) {
  const pattern = `%${q}%`
  const where = and(
    eq(s.deals.is_active, 1),
    or(
      like(s.deals.provider, pattern),
      like(s.deals.product, pattern),
      like(s.deals.config, pattern),
      like(s.deals.notes, pattern),
    ),
  )
  const rows = await db(env)
    .select()
    .from(s.deals)
    .where(where)
    .orderBy(sql`${s.deals.price_cny} IS NULL`, asc_ ? asc(s.deals.price_cny) : desc(s.deals.price_cny))
    .limit(limit + 1)
    .offset(offset)
  const hasMore = rows.length > limit
  return { rows: rows.slice(0, limit), hasMore }
}

// ---------------------------------------------------------------- Admin 运维与状态诊断

async function safeTableCount(d1: D1Database, table: string): Promise<number | null> {
  try {
    const row = await d1.prepare(`SELECT COUNT(*) AS n FROM ${table}`).first<{ n: number }>()
    return Number(row?.n ?? 0)
  } catch {
    return null
  }
}

export async function getSiteDiagnostics(env?: Env) {
  const t0 = Date.now()
  let d1Ok = false
  let d1Error: string | null = null
  let latencyMs = 0

  const tables: Record<string, number | null> = {
    posts: null,
    feeds: null,
    deals: null,
    links: null,
    comments: null,
    feedback: null,
    feedback_messages: null,
    click_targets: null,
    click_grid: null,
    users: null,
    assets: null,
    files: null,
    blacklist: null,
    feed_tags: null,
    post_tags: null,
    deal_likes: null,
    rate_limits: null,
  }

  let pendingFeedback = 0
  let activeDeals = 0
  let untaggedPosts = 0
  let tagSnapAgeSec: number | null = null
  let countSnapAgeSec: number | null = null

  if (env?.DB) {
    try {
      await env.DB.prepare('SELECT 1').first()
      latencyMs = Date.now() - t0
      d1Ok = true

      const names = Object.keys(tables)
      const results = await Promise.all(names.map((name) => safeTableCount(env.DB!, name)))
      names.forEach((name, idx) => {
        tables[name] = results[idx]
      })

      const [fbRow, adRow, utRow, snapRows] = await Promise.all([
        env.DB.prepare('SELECT COUNT(*) AS n FROM feedback WHERE handled = 0').first<{ n: number }>().catch(() => null),
        env.DB.prepare('SELECT COUNT(*) AS n FROM deals WHERE is_active = 1').first<{ n: number }>().catch(() => null),
        env.DB.prepare("SELECT COUNT(*) AS n FROM posts WHERE tags = '[]' OR tags = '' OR tags IS NULL").first<{ n: number }>().catch(() => null),
        env.DB.prepare("SELECT key, updated_at FROM site_settings WHERE key IN ('_snap:tags', '_snap:counts')").all<{ key: string; updated_at: string }>().catch(() => ({ results: [] })),
      ])
      pendingFeedback = Number(fbRow?.n ?? 0)
      activeDeals = Number(adRow?.n ?? 0)
      untaggedPosts = Number(utRow?.n ?? 0)

      for (const r of snapRows.results || []) {
        const age = Math.max(0, Math.round((Date.now() - Date.parse(r.updated_at)) / 1000))
        if (r.key === SNAP_TAGS_KEY) tagSnapAgeSec = age
        if (r.key === SNAP_COUNTS_KEY) countSnapAgeSec = age
      }
    } catch (e: any) {
      latencyMs = Date.now() - t0
      d1Error = e?.message || String(e)
    }
  } else {
    d1Error = 'DB binding missing'
  }

  return {
    d1: {
      ok: d1Ok,
      latencyMs,
      error: d1Error,
      tables,
      pendingFeedback,
      activeDeals,
      untaggedPosts,
      tagIndexReady: (tables.feed_tags ?? 0) > 0 || (tables.post_tags ?? 0) > 0,
      snapshots: {
        tagsAgeSec: tagSnapAgeSec,
        countsAgeSec: countSnapAgeSec,
      },
    },
    bindings: {
      DB: Boolean(env?.DB),
      ADMIN_PASSWORD: Boolean(env?.ADMIN_PASSWORD),
      ADMIN_PATH: Boolean(env?.ADMIN_PATH && env.ADMIN_PATH !== '/admin'),
      FEED_API_KEY: Boolean(env?.FEED_API_KEY),
      LIKE_SALT: Boolean(env?.LIKE_SALT),
      UPLOAD_API_KEY: Boolean(env?.UPLOAD_API_KEY),
      CEREBRAS_API_KEY: Boolean(env?.CEREBRAS_API_KEY),
      R2: Boolean(env?.R2_ACCOUNT_ID && env?.R2_ACCESS_KEY_ID && env?.R2_SECRET_ACCESS_KEY),
    },
  }
}

/** 一键建表 + 回填标签索引 + 刷新物化快照（可在后台运维台直接触发）。 */
export async function rebuildTagIndex(env?: Env) {
  const d1 = getD1(env)
  await d1.prepare('CREATE TABLE IF NOT EXISTS feed_tags (feed_id TEXT NOT NULL, tag_key TEXT NOT NULL, PRIMARY KEY (feed_id, tag_key))').run()
  await d1.prepare('CREATE INDEX IF NOT EXISTS idx_feed_tags_tag ON feed_tags(tag_key)').run()
  await d1.prepare('CREATE TABLE IF NOT EXISTS post_tags (post_id TEXT NOT NULL, tag_key TEXT NOT NULL, PRIMARY KEY (post_id, tag_key))').run()
  await d1.prepare('CREATE INDEX IF NOT EXISTS idx_post_tags_tag ON post_tags(tag_key)').run()

  await d1.prepare(`
    INSERT OR IGNORE INTO feed_tags (feed_id, tag_key)
    SELECT f.id, lower(trim(j.value))
    FROM feeds f, json_each(f.tags) j
    WHERE f.tags IS NOT NULL AND json_valid(f.tags) AND j.value IS NOT NULL AND trim(j.value) <> ''
  `).run()

  await d1.prepare(`
    INSERT OR IGNORE INTO post_tags (post_id, tag_key)
    SELECT p.id, lower(trim(j.value))
    FROM posts p, json_each(p.tags) j
    WHERE p.tags IS NOT NULL AND json_valid(p.tags) AND j.value IS NOT NULL AND trim(j.value) <> ''
  `).run()

  invalidateMemory('sys:tagIdxReady', 'snap:')
  const [ft, pt, snap] = await Promise.all([
    safeTableCount(d1, 'feed_tags'),
    safeTableCount(d1, 'post_tags'),
    computeTagStats(env),
  ])
  return { feedTags: ft ?? 0, postTags: pt ?? 0, distinctTags: snap.tags.length }
}

/** 清理过期会话、旧限流桶与 90 天前点击热力数据。 */
export async function cleanupStaleData(env?: Env) {
  const d1 = getD1(env)
  const now = nowIso()
  const cutoffSec = Math.floor(Date.now() / 1000) - 86_400
  const cutoffDay = new Date(Date.now() - 90 * 86_400_000 + 8 * 3600_000).toISOString().slice(0, 10)
  const [sessions, limits, ct, cg] = await Promise.all([
    d1.prepare('DELETE FROM user_sessions WHERE expires_at < ?').bind(now).run().catch(() => null),
    d1.prepare('DELETE FROM rate_limits WHERE window_start < ?').bind(cutoffSec).run().catch(() => null),
    d1.prepare('DELETE FROM click_targets WHERE day < ?').bind(cutoffDay).run().catch(() => null),
    d1.prepare('DELETE FROM click_grid WHERE day < ?').bind(cutoffDay).run().catch(() => null),
  ])
  return {
    sessionsRemoved: Number(sessions?.meta?.changes ?? 0),
    rateLimitsRemoved: Number(limits?.meta?.changes ?? 0),
    hotspotTargetsRemoved: Number(ct?.meta?.changes ?? 0),
    hotspotGridRemoved: Number(cg?.meta?.changes ?? 0),
  }
}

/** 后台一键导出 JSON 备份。 */
export async function exportSiteBackup(env?: Env) {
  const [postsRows, dealsRows, linksRows, settingsRows] = await Promise.all([
    db(env).select().from(s.posts).orderBy(desc(s.posts.created_at)).limit(2000),
    db(env).select().from(s.deals).orderBy(desc(s.deals.created_at)).limit(2000),
    db(env).select().from(s.links).orderBy(asc(s.links.sort_order)),
    listSettings(env),
  ])
  return {
    exportedAt: nowIso(),
    version: '2.0',
    counts: { posts: postsRows.length, deals: dealsRows.length, links: linksRows.length },
    posts: postsRows.map(postTags),
    deals: dealsRows,
    links: linksRows,
    settings: settingsRows,
  }
}
