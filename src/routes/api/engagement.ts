/**
 * 点击热点采集与后台热力分析 API：
 *   - POST   /api/telemetry/clicks   前台批量上报点击热点（目标排行 + 24×40 坐标热力）
 *   - GET    /api/admin/hotspots     后台查询指定天数与页面的热点排行与热力网格
 *   - DELETE /api/admin/hotspots     后台清理旧热力数据或全量重置
 */
import { Hono } from 'hono'
import type { AppConfig } from '../../types'
import { isAdmin } from '../../lib/auth'
import { allowRequest, json, rejectCrossOrigin } from '../../lib/http'
import {
  ALLOWED_CLICK_KINDS,
  GRID_COLS,
  GRID_ROWS,
  cleanPlainText,
  normalizeTrackPath,
  pruneClickHotspots,
  queryClickHotspots,
  recordClickBatch,
  sanitizeSafeHref,
  type ClickGridInput,
  type ClickTargetInput,
} from '../../lib/engagement'

const api = new Hono<AppConfig>()

const MAX_TELEMETRY_BYTES = 8 * 1024
const MAX_TARGETS_PER_BATCH = 30
const MAX_GRID_PER_BATCH = 40
const MAX_COUNT_PER_ITEM = 50

api.post('/telemetry/clicks', async (c) => {
  const url = new URL(c.req.url)
  const cross = rejectCrossOrigin(c.req.raw, url)
  if (cross) return cross

  if (!(await allowRequest(c.env, c.req.raw, 'clicks', 60, 60))) {
    return json({ ok: false, error: 'rate limited' }, 429)
  }

  const ct = (c.req.header('content-type') || '').toLowerCase()
  if (!ct.includes('application/json') && !ct.includes('text/plain')) {
    return json({ error: 'unsupported content type' }, 415)
  }

  const declared = Number.parseInt(c.req.header('content-length') || '0', 10)
  if (Number.isFinite(declared) && declared > MAX_TELEMETRY_BYTES) {
    return json({ error: 'payload too large' }, 413)
  }

  let rawText = ''
  try {
    rawText = await c.req.raw.text()
  } catch {
    return json({ error: 'invalid body' }, 400)
  }
  if (!rawText || rawText.length > MAX_TELEMETRY_BYTES) {
    return json({ error: 'payload too large' }, 413)
  }

  let body: any
  try {
    body = JSON.parse(rawText)
  } catch {
    return json({ error: 'invalid json' }, 400)
  }

  const path = normalizeTrackPath(body?.path)
  if (path === '/admin' || path.startsWith('/admin/')) {
    return json({ ok: true, skipped: true })
  }

  // Deduplicate & sanitize targets
  const targetMap = new Map<string, ClickTargetInput>()
  if (Array.isArray(body?.targets)) {
    for (const item of body.targets.slice(0, MAX_TARGETS_PER_BATCH)) {
      const key = cleanPlainText(item?.key, 120)
      if (!key) continue
      const rawKind = typeof item?.kind === 'string' ? item.kind.trim().toLowerCase() : 'other'
      const kind = ALLOWED_CLICK_KINDS.has(rawKind) ? rawKind : 'other'
      const label = cleanPlainText(item?.label, 80)
      const href = sanitizeSafeHref(item?.href)
      const count = Math.min(MAX_COUNT_PER_ITEM, Math.max(1, Math.floor(Number(item?.count) || 1)))
      const prev = targetMap.get(key)
      if (prev) {
        prev.count = Math.min(MAX_COUNT_PER_ITEM, prev.count + count)
        if (!prev.label && label) prev.label = label
        if (!prev.href && href) prev.href = href
      } else {
        targetMap.set(key, { key, kind, label, href, count })
      }
    }
  }

  // Deduplicate & sanitize 2D grid cells
  const gridMap = new Map<string, ClickGridInput>()
  if (Array.isArray(body?.grid)) {
    for (const cell of body.grid.slice(0, MAX_GRID_PER_BATCH)) {
      const gx = Math.floor(Number(cell?.gx))
      const gy = Math.floor(Number(cell?.gy))
      if (!Number.isFinite(gx) || !Number.isFinite(gy)) continue
      if (gx < 0 || gx >= GRID_COLS || gy < 0 || gy >= GRID_ROWS) continue
      const count = Math.min(MAX_COUNT_PER_ITEM, Math.max(1, Math.floor(Number(cell?.count) || 1)))
      const k = `${gx}:${gy}`
      const prev = gridMap.get(k)
      if (prev) prev.count = Math.min(MAX_COUNT_PER_ITEM, prev.count + count)
      else gridMap.set(k, { gx, gy, count })
    }
  }

  const targets = Array.from(targetMap.values())
  const grid = Array.from(gridMap.values())
  if (targets.length === 0 && grid.length === 0) {
    return json({ ok: true, targetsWritten: 0, gridWritten: 0 })
  }

  try {
    const res = await recordClickBatch({ path, targets, grid }, c.env)
    return json({ ok: true, ...res })
  } catch (e: any) {
    console.error('[telemetry/clicks]', e?.message || e)
    return json({ error: 'db error' }, 500)
  }
})

api.get('/admin/hotspots', async (c) => {
  if (!isAdmin(c)) return json({ error: 'Unauthorized' }, 401)
  const days = Number(c.req.query('days') || '7')
  const path = c.req.query('path') || ''
  try {
    return json(await queryClickHotspots({ days, path }, c.env))
  } catch (e: any) {
    return json({ error: e?.message || 'db error' }, 500)
  }
})

api.delete('/admin/hotspots', async (c) => {
  if (!isAdmin(c)) return json({ error: 'Unauthorized' }, 401)
  const all = c.req.query('all') === '1'
  const days = Number(c.req.query('days') || '90')
  try {
    const res = await pruneClickHotspots(all ? 'all' : days, c.env)
    return json({ ok: true, ...res })
  } catch (e: any) {
    return json({ error: e?.message || 'db error' }, 500)
  }
})

export default api
