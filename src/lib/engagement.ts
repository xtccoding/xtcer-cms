/**
 * 互动分析与私密纯文本双向沟通核心层（D1 免费额度友好 + 零 XSS 设计）：
 *  1. 点击热点采集（click_targets 元素级排行 + click_grid 24×40 坐标热力图），按天聚合 upsert。
 *  2. 私密反馈与双向工单（feedback + feedback_messages）：
 *     - 绝不提供公开匿名留言墙 / 富文本面板，杜绝存储型 XSS 风险。
 *     - 匿名用户凭 50-bit 随机查询码（XT-XXXXX-XXXXX）查看仅属自己的私密对话；
 *       已登录用户自动绑定账号，在 /account 中直接查看与回复。
 */
import type { Env } from '../types'
import { getD1 } from './db'
import { memoize } from './cache'
import { shiftDay, siteDay } from './http'

export const GRID_COLS = 24
export const GRID_ROWS = 40

export const ALLOWED_CLICK_KINDS = new Set(['deal', 'feed', 'post', 'nav', 'action', 'link', 'other'])

export const FEEDBACK_CATEGORIES = [
  { key: 'broken_deal', label: '失效福利' },
  { key: 'bug', label: '站点 Bug' },
  { key: 'suggestion', label: '功能建议' },
  { key: 'request', label: '求资源' },
  { key: 'contact', label: '私信交流' },
  { key: 'general', label: '其他反馈' },
] as const

export type FeedbackCategoryKey = (typeof FEEDBACK_CATEGORIES)[number]['key']
export type FeedbackStatus = 'open' | 'replied' | 'closed'

const CATEGORY_SET = new Set<string>(FEEDBACK_CATEGORIES.map((c) => c.key))
const CONTROL_CHARS = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f]/g
const UUID_SEG_RE = /^\/posts\/[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/
const TICKET_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'
const TICKET_CODE_RE = /^XT-[2-9A-HJ-NP-Z]{5}-[2-9A-HJ-NP-Z]{5}$/

function nowIso(): string {
  return new Date().toISOString()
}

export function cleanPlainText(input: unknown, maxLen: number): string {
  if (typeof input !== 'string') return ''
  return input.replace(CONTROL_CHARS, '').replace(/\r\n/g, '\n').trim().slice(0, maxLen)
}

export function normalizeCategory(input: unknown): FeedbackCategoryKey {
  const s = typeof input === 'string' ? input.trim().toLowerCase() : ''
  return (CATEGORY_SET.has(s) ? s : 'general') as FeedbackCategoryKey
}

export function categoryLabel(key: string | null | undefined): string {
  const found = FEEDBACK_CATEGORIES.find((c) => c.key === key)
  return found ? found.label : '其他反馈'
}

export function generateTicketCode(): string {
  const bytes = new Uint8Array(10)
  crypto.getRandomValues(bytes)
  let raw = ''
  for (let i = 0; i < 10; i++) {
    raw += TICKET_ALPHABET[bytes[i] & 31]
  }
  return `XT-${raw.slice(0, 5)}-${raw.slice(5, 10)}`
}

export function normalizeTicketCode(input: unknown): string | null {
  if (typeof input !== 'string') return null
  const upper = input.trim().toUpperCase()
  return TICKET_CODE_RE.test(upper) ? upper : null
}

/** 归一化页面路径，避免单篇文章 UUID / 动态标签将 2D 热力图打碎成孤立单点。 */
export function normalizeTrackPath(input: unknown): string {
  if (typeof input !== 'string') return '/'
  let p = input.replace(CONTROL_CHARS, '').trim().split('?')[0].split('#')[0]
  if (!p.startsWith('/')) p = `/${p}`
  if (p.length > 1 && p.endsWith('/')) p = p.slice(0, -1)
  if (UUID_SEG_RE.test(p)) return '/posts/[id]'
  if (p.startsWith('/tags/') && p.length > 6) return '/tags/[tag]'
  if (p.startsWith('/s/') && p.length > 3) return '/s/[slug]'
  if (p.startsWith('/authors/') && p.length > 9) return '/authors/[name]'
  return p.slice(0, 120) || '/'
}

/** 仅放行安全的站内相对路径或 http(s) 链接，绝不存 javascript:/data: 协议。 */
export function sanitizeSafeHref(input: unknown): string | null {
  if (typeof input !== 'string') return null
  const s = input.replace(CONTROL_CHARS, '').trim()
  if (!s) return null
  if (s.startsWith('/') && !s.startsWith('//')) return s.slice(0, 200)
  if (/^https?:\/\//i.test(s)) return s.slice(0, 200)
  return null
}

/**
 * 幂等确保 D1 中存在点击热点表、私密消息表以及 feedback 扩展列。
 * 通过 L1 memoize 缓存 30 分钟，常规请求 0 额外开销。
 */
export async function ensureEngagementSchema(env?: Env): Promise<void> {
  if (!env?.DB) return
  await memoize('sys:engagementSchema', 30 * 60_000, async () => {
    const d1 = getD1(env)
    await d1.batch([
      d1.prepare(`CREATE TABLE IF NOT EXISTS click_targets (
        day TEXT NOT NULL,
        path TEXT NOT NULL,
        target_key TEXT NOT NULL,
        target_kind TEXT NOT NULL DEFAULT 'link',
        label TEXT NOT NULL DEFAULT '',
        href TEXT,
        clicks INTEGER NOT NULL DEFAULT 0,
        updated_at TEXT NOT NULL,
        PRIMARY KEY (day, path, target_key)
      )`),
      d1.prepare('CREATE INDEX IF NOT EXISTS idx_click_targets_path_day ON click_targets(path, day)'),
      d1.prepare('CREATE INDEX IF NOT EXISTS idx_click_targets_day ON click_targets(day)'),
      d1.prepare(`CREATE TABLE IF NOT EXISTS click_grid (
        day TEXT NOT NULL,
        path TEXT NOT NULL,
        gx INTEGER NOT NULL,
        gy INTEGER NOT NULL,
        clicks INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY (day, path, gx, gy)
      )`),
      d1.prepare('CREATE INDEX IF NOT EXISTS idx_click_grid_path_day ON click_grid(path, day)'),
      d1.prepare('CREATE INDEX IF NOT EXISTS idx_click_grid_day ON click_grid(day)'),
      d1.prepare(`CREATE TABLE IF NOT EXISTS feedback_messages (
        id TEXT PRIMARY KEY,
        feedback_id TEXT NOT NULL,
        sender TEXT NOT NULL,
        body TEXT NOT NULL,
        created_at TEXT NOT NULL
      )`),
      d1.prepare('CREATE INDEX IF NOT EXISTS idx_fb_msg_feedback ON feedback_messages(feedback_id, created_at)'),
    ])

    // 兼容存量 feedback 表：仅补齐缺失列
    const info = await d1.prepare('PRAGMA table_info(feedback)').all<{ name: string }>()
    const cols = new Set((info.results || []).map((r) => r.name))
    const alters: D1PreparedStatement[] = []
    if (!cols.has('category')) alters.push(d1.prepare("ALTER TABLE feedback ADD COLUMN category TEXT NOT NULL DEFAULT 'general'"))
    if (!cols.has('ticket_code')) alters.push(d1.prepare('ALTER TABLE feedback ADD COLUMN ticket_code TEXT'))
    if (!cols.has('user_id')) alters.push(d1.prepare('ALTER TABLE feedback ADD COLUMN user_id TEXT'))
    if (!cols.has('status')) alters.push(d1.prepare("ALTER TABLE feedback ADD COLUMN status TEXT NOT NULL DEFAULT 'open'"))
    if (!cols.has('updated_at')) alters.push(d1.prepare('ALTER TABLE feedback ADD COLUMN updated_at TEXT'))
    for (const stmt of alters) {
      await stmt.run().catch(() => null)
    }
    await d1.prepare('CREATE UNIQUE INDEX IF NOT EXISTS idx_feedback_ticket_code ON feedback(ticket_code)').run().catch(() => null)
    await d1.prepare('CREATE INDEX IF NOT EXISTS idx_feedback_user_id ON feedback(user_id)').run().catch(() => null)
    return true
  })
}

// ============================================================================
// 1. Click Hotspots Collection & Analytics
// ============================================================================

export interface ClickTargetInput {
  key: string
  kind: string
  label: string
  href: string | null
  count: number
}

export interface ClickGridInput {
  gx: number
  gy: number
  count: number
}

export async function recordClickBatch(
  input: { path: string; targets: ClickTargetInput[]; grid: ClickGridInput[] },
  env?: Env,
): Promise<{ targetsWritten: number; gridWritten: number }> {
  await ensureEngagementSchema(env)
  const d1 = getD1(env)
  const day = siteDay()
  const now = nowIso()
  const stmts: D1PreparedStatement[] = []

  for (const t of input.targets) {
    stmts.push(
      d1
        .prepare(
          `INSERT INTO click_targets (day, path, target_key, target_kind, label, href, clicks, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(day, path, target_key) DO UPDATE SET
             clicks = click_targets.clicks + excluded.clicks,
             target_kind = CASE WHEN excluded.target_kind <> 'other' THEN excluded.target_kind ELSE click_targets.target_kind END,
             label = CASE WHEN excluded.label <> '' THEN excluded.label ELSE click_targets.label END,
             href = COALESCE(excluded.href, click_targets.href),
             updated_at = excluded.updated_at`,
        )
        .bind(day, input.path, t.key, t.kind, t.label, t.href, t.count, now),
    )
  }

  for (const g of input.grid) {
    stmts.push(
      d1
        .prepare(
          `INSERT INTO click_grid (day, path, gx, gy, clicks)
           VALUES (?, ?, ?, ?, ?)
           ON CONFLICT(day, path, gx, gy) DO UPDATE SET
             clicks = click_grid.clicks + excluded.clicks`,
        )
        .bind(day, input.path, g.gx, g.gy, g.count),
    )
  }

  if (stmts.length > 0) {
    await d1.batch(stmts)
  }

  return { targetsWritten: input.targets.length, gridWritten: input.grid.length }
}

export async function queryClickHotspots(
  opts: { days?: number; path?: string },
  env?: Env,
) {
  await ensureEngagementSchema(env)
  const d1 = getD1(env)
  const days = Math.min(90, Math.max(1, Number(opts.days) || 7))
  const today = siteDay()
  const sinceDay = shiftDay(today, -(days - 1))
  const filterPath = opts.path && opts.path.trim() ? normalizeTrackPath(opts.path) : ''

  const [pathsRes, dailyRes, targetsRes, kindsRes] = await Promise.all([
    d1
      .prepare(
        `SELECT path, SUM(clicks) AS clicks
         FROM click_grid
         WHERE day >= ?
         GROUP BY path
         ORDER BY clicks DESC
         LIMIT 40`,
      )
      .bind(sinceDay)
      .all<{ path: string; clicks: number }>(),
    filterPath
      ? d1
          .prepare(
            `SELECT day, SUM(clicks) AS clicks
             FROM click_grid
             WHERE day >= ? AND path = ?
             GROUP BY day
             ORDER BY day ASC`,
          )
          .bind(sinceDay, filterPath)
          .all<{ day: string; clicks: number }>()
      : d1
          .prepare(
            `SELECT day, SUM(clicks) AS clicks
             FROM click_grid
             WHERE day >= ?
             GROUP BY day
             ORDER BY day ASC`,
          )
          .bind(sinceDay)
          .all<{ day: string; clicks: number }>(),
    filterPath
      ? d1
          .prepare(
            `SELECT path, target_key, target_kind, MAX(label) AS label, MAX(href) AS href, SUM(clicks) AS clicks
             FROM click_targets
             WHERE day >= ? AND path = ?
             GROUP BY path, target_key, target_kind
             ORDER BY clicks DESC
             LIMIT 60`,
          )
          .bind(sinceDay, filterPath)
          .all<{ path: string; target_key: string; target_kind: string; label: string; href: string | null; clicks: number }>()
      : d1
          .prepare(
            `SELECT path, target_key, target_kind, MAX(label) AS label, MAX(href) AS href, SUM(clicks) AS clicks
             FROM click_targets
             WHERE day >= ?
             GROUP BY path, target_key, target_kind
             ORDER BY clicks DESC
             LIMIT 60`,
          )
          .bind(sinceDay)
          .all<{ path: string; target_key: string; target_kind: string; label: string; href: string | null; clicks: number }>(),
    filterPath
      ? d1
          .prepare(
            `SELECT target_kind AS kind, SUM(clicks) AS clicks
             FROM click_targets
             WHERE day >= ? AND path = ?
             GROUP BY target_kind
             ORDER BY clicks DESC`,
          )
          .bind(sinceDay, filterPath)
          .all<{ kind: string; clicks: number }>()
      : d1
          .prepare(
            `SELECT target_kind AS kind, SUM(clicks) AS clicks
             FROM click_targets
             WHERE day >= ?
             GROUP BY target_kind
             ORDER BY clicks DESC`,
          )
          .bind(sinceDay)
          .all<{ kind: string; clicks: number }>(),
  ])

  const paths = (pathsRes.results || []).map((r) => ({ path: r.path, clicks: Number(r.clicks || 0) }))
  const gridPath = filterPath || paths[0]?.path || '/'

  const gridRes = await d1
    .prepare(
      `SELECT gx, gy, SUM(clicks) AS clicks
       FROM click_grid
       WHERE day >= ? AND path = ?
       GROUP BY gx, gy`,
    )
    .bind(sinceDay, gridPath)
    .all<{ gx: number; gy: number; clicks: number }>()

  const cells = (gridRes.results || []).map((c) => ({
    gx: Number(c.gx),
    gy: Number(c.gy),
    clicks: Number(c.clicks || 0),
  }))
  const maxCellClicks = cells.reduce((m, c) => (c.clicks > m ? c.clicks : m), 0)

  // Fill daily timeline smoothly across range (capped to last 30 points for compact display)
  const dailyMap = new Map<string, number>()
  for (const r of dailyRes.results || []) dailyMap.set(r.day, Number(r.clicks || 0))
  const span = Math.min(days, 30)
  const daily: Array<{ day: string; clicks: number }> = []
  for (let i = span - 1; i >= 0; i--) {
    const d = shiftDay(today, -i)
    daily.push({ day: d, clicks: dailyMap.get(d) || 0 })
  }

  const totalClicks = filterPath
    ? (paths.find((p) => p.path === filterPath)?.clicks ?? daily.reduce((s, r) => s + r.clicks, 0))
    : paths.reduce((s, p) => s + p.clicks, 0)

  const topTargets = (targetsRes.results || []).map((r) => ({
    path: r.path,
    target_key: r.target_key,
    target_kind: r.target_kind,
    label: r.label,
    href: r.href,
    clicks: Number(r.clicks || 0),
  }))

  const kindBreakdown = (kindsRes.results || []).map((r) => ({
    kind: r.kind,
    clicks: Number(r.clicks || 0),
  }))

  return {
    summary: {
      days,
      sinceDay,
      today,
      selectedPath: filterPath,
      totalClicks,
      activePaths: paths.length,
      trackedTargets: topTargets.length,
      maxCellClicks,
    },
    daily,
    paths,
    topTargets,
    kindBreakdown,
    grid: {
      path: gridPath,
      cols: GRID_COLS,
      rows: GRID_ROWS,
      maxClicks: maxCellClicks,
      cells,
    },
  }
}

export async function pruneClickHotspots(daysToKeep: number | 'all', env?: Env) {
  await ensureEngagementSchema(env)
  const d1 = getD1(env)
  if (daysToKeep === 'all') {
    const [t, g] = await d1.batch([
      d1.prepare('DELETE FROM click_targets'),
      d1.prepare('DELETE FROM click_grid'),
    ])
    return {
      targetsRemoved: Number(t?.meta?.changes ?? 0),
      gridRemoved: Number(g?.meta?.changes ?? 0),
    }
  }
  const cutoff = shiftDay(siteDay(), -Math.max(1, daysToKeep))
  const [t, g] = await d1.batch([
    d1.prepare('DELETE FROM click_targets WHERE day < ?').bind(cutoff),
    d1.prepare('DELETE FROM click_grid WHERE day < ?').bind(cutoff),
  ])
  return {
    targetsRemoved: Number(t?.meta?.changes ?? 0),
    gridRemoved: Number(g?.meta?.changes ?? 0),
  }
}

// ============================================================================
// 2. Private Plain-Text Feedback & Two-Way Ticket Threads (Zero-XSS)
// ============================================================================

export interface TicketMessage {
  id: string
  sender: 'user' | 'admin'
  body: string
  created_at: string
}

export interface PrivateTicket {
  id: string
  ticket_code: string | null
  category: string
  path: string | null
  message: string
  status: FeedbackStatus
  handled: boolean
  created_at: string
  updated_at: string
  messages: TicketMessage[]
}

export interface AdminFeedbackThread extends PrivateTicket {
  contact: string | null
  user_id: string | null
  username: string | null
}

function resolveStatus(row: { status?: string | null; handled?: number | null }): FeedbackStatus {
  if (row.status === 'closed') return 'closed'
  if (row.status === 'replied') return 'replied'
  if (row.status === 'open') return 'open'
  return Number(row.handled || 0) ? 'replied' : 'open'
}

export async function createFeedbackTicket(
  input: {
    message: string
    contact?: string | null
    category?: string | null
    path?: string | null
    ip_hash?: string | null
    user_id?: string | null
  },
  env?: Env,
): Promise<{ id: string; ticket_code: string; category: FeedbackCategoryKey; created_at: string }> {
  await ensureEngagementSchema(env)
  const d1 = getD1(env)
  const id = crypto.randomUUID()
  const ticketCode = generateTicketCode()
  const category = normalizeCategory(input.category)
  const now = nowIso()

  await d1
    .prepare(
      `INSERT INTO feedback (id, message, contact, ip_hash, path, category, ticket_code, user_id, status, handled, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'open', 0, ?, ?)`,
    )
    .bind(
      id,
      input.message,
      input.contact ?? null,
      input.ip_hash ?? null,
      input.path ?? null,
      category,
      ticketCode,
      input.user_id ?? null,
      now,
      now,
    )
    .run()

  return { id, ticket_code: ticketCode, category, created_at: now }
}

async function fetchMessagesForIds(ids: string[], env?: Env): Promise<Map<string, TicketMessage[]>> {
  const map = new Map<string, TicketMessage[]>()
  if (ids.length === 0) return map
  const d1 = getD1(env)
  // Chunk in groups of 80 to stay well within SQLite variable limits
  for (let i = 0; i < ids.length; i += 80) {
    const chunk = ids.slice(i, i + 80)
    const placeholders = chunk.map(() => '?').join(',')
    const res = await d1
      .prepare(
        `SELECT id, feedback_id, sender, body, created_at
         FROM feedback_messages
         WHERE feedback_id IN (${placeholders})
         ORDER BY created_at ASC`,
      )
      .bind(...chunk)
      .all<{ id: string; feedback_id: string; sender: string; body: string; created_at: string }>()
    for (const m of res.results || []) {
      const list = map.get(m.feedback_id) || []
      list.push({
        id: m.id,
        sender: m.sender === 'admin' ? 'admin' : 'user',
        body: m.body,
        created_at: m.created_at,
      })
      map.set(m.feedback_id, list)
    }
  }
  return map
}

export async function getFeedbackTicketByCode(code: string, env?: Env): Promise<PrivateTicket | null> {
  await ensureEngagementSchema(env)
  const d1 = getD1(env)
  const row = await d1
    .prepare(
      `SELECT id, ticket_code, category, path, message, status, handled, created_at, updated_at
       FROM feedback
       WHERE ticket_code = ?
       LIMIT 1`,
    )
    .bind(code)
    .first<any>()
  if (!row) return null
  const msgs = await fetchMessagesForIds([row.id], env)
  return {
    id: row.id,
    ticket_code: row.ticket_code || null,
    category: row.category || 'general',
    path: row.path || null,
    message: row.message,
    status: resolveStatus(row),
    handled: Boolean(row.handled),
    created_at: row.created_at,
    updated_at: row.updated_at || row.created_at,
    messages: msgs.get(row.id) || [],
  }
}

export async function getFeedbackTicketForUser(ticketId: string, userId: string, env?: Env): Promise<PrivateTicket | null> {
  await ensureEngagementSchema(env)
  const d1 = getD1(env)
  const row = await d1
    .prepare(
      `SELECT id, ticket_code, category, path, message, status, handled, created_at, updated_at
       FROM feedback
       WHERE id = ? AND user_id = ?
       LIMIT 1`,
    )
    .bind(ticketId, userId)
    .first<any>()
  if (!row) return null
  const msgs = await fetchMessagesForIds([row.id], env)
  return {
    id: row.id,
    ticket_code: row.ticket_code || null,
    category: row.category || 'general',
    path: row.path || null,
    message: row.message,
    status: resolveStatus(row),
    handled: Boolean(row.handled),
    created_at: row.created_at,
    updated_at: row.updated_at || row.created_at,
    messages: msgs.get(row.id) || [],
  }
}

export async function listUserFeedbackTickets(userId: string, env?: Env): Promise<PrivateTicket[]> {
  await ensureEngagementSchema(env)
  const d1 = getD1(env)
  const res = await d1
    .prepare(
      `SELECT id, ticket_code, category, path, message, status, handled, created_at, updated_at
       FROM feedback
       WHERE user_id = ?
       ORDER BY COALESCE(updated_at, created_at) DESC
       LIMIT 30`,
    )
    .bind(userId)
    .all<any>()
  const rows = res.results || []
  const msgs = await fetchMessagesForIds(rows.map((r) => r.id), env)
  return rows.map((row) => ({
    id: row.id,
    ticket_code: row.ticket_code || null,
    category: row.category || 'general',
    path: row.path || null,
    message: row.message,
    status: resolveStatus(row),
    handled: Boolean(row.handled),
    created_at: row.created_at,
    updated_at: row.updated_at || row.created_at,
    messages: msgs.get(row.id) || [],
  }))
}

export async function listAdminFeedbackThreads(env?: Env): Promise<AdminFeedbackThread[]> {
  await ensureEngagementSchema(env)
  const d1 = getD1(env)
  const res = await d1
    .prepare(
      `SELECT f.id, f.ticket_code, f.category, f.path, f.message, f.contact, f.user_id,
              f.status, f.handled, f.created_at, f.updated_at, u.username
       FROM feedback f
       LEFT JOIN users u ON u.id = f.user_id
       ORDER BY COALESCE(f.updated_at, f.created_at) DESC
       LIMIT 200`,
    )
    .all<any>()
  const rows = res.results || []
  const msgs = await fetchMessagesForIds(rows.map((r) => r.id), env)
  return rows.map((row) => ({
    id: row.id,
    ticket_code: row.ticket_code || null,
    category: row.category || 'general',
    path: row.path || null,
    message: row.message,
    contact: row.contact || null,
    user_id: row.user_id || null,
    username: row.username || null,
    status: resolveStatus(row),
    handled: Boolean(row.handled),
    created_at: row.created_at,
    updated_at: row.updated_at || row.created_at,
    messages: msgs.get(row.id) || [],
  }))
}

export async function addFeedbackReply(
  input: { feedbackId: string; sender: 'user' | 'admin'; body: string },
  env?: Env,
): Promise<TicketMessage> {
  await ensureEngagementSchema(env)
  const d1 = getD1(env)
  const id = crypto.randomUUID()
  const now = nowIso()
  const nextStatus: FeedbackStatus = input.sender === 'admin' ? 'replied' : 'open'
  const nextHandled = input.sender === 'admin' ? 1 : 0

  await d1.batch([
    d1
      .prepare('INSERT INTO feedback_messages (id, feedback_id, sender, body, created_at) VALUES (?, ?, ?, ?, ?)')
      .bind(id, input.feedbackId, input.sender, input.body, now),
    d1
      .prepare('UPDATE feedback SET status = ?, handled = ?, updated_at = ? WHERE id = ?')
      .bind(nextStatus, nextHandled, now, input.feedbackId),
  ])

  return { id, sender: input.sender, body: input.body, created_at: now }
}

export async function setFeedbackTicketStatus(id: string, status: FeedbackStatus, env?: Env): Promise<void> {
  await ensureEngagementSchema(env)
  const d1 = getD1(env)
  const handled = status === 'open' ? 0 : 1
  await d1
    .prepare('UPDATE feedback SET status = ?, handled = ?, updated_at = ? WHERE id = ?')
    .bind(status, handled, nowIso(), id)
    .run()
}

export async function deleteFeedbackThread(id: string, env?: Env): Promise<void> {
  await ensureEngagementSchema(env)
  const d1 = getD1(env)
  await d1.batch([
    d1.prepare('DELETE FROM feedback_messages WHERE feedback_id = ?').bind(id),
    d1.prepare('DELETE FROM feedback WHERE id = ?').bind(id),
  ])
}
