/**
 * 社区互动与审核 API：Comments / Likes / Feedback / Blacklist。
 */
import { Hono } from 'hono'
import type { AppConfig } from '../../types'
import { getWaitUntil } from '../../types'
import { isAdmin } from '../../lib/auth'
import { purgeEdgePaths } from '../../lib/cache'
import {
  addBlacklist,
  addLike,
  countLikes,
  createComment,
  createFeedback,
  deleteBlacklist,
  deleteComment,
  deleteFeedback,
  getPost,
  isBlacklisted,
  listAllComments,
  listBlacklist,
  listComments,
  listFeedback,
  listLikeCounts,
  setCommentStatus,
  setFeedbackHandled,
  type CommentRow,
} from '../../lib/store'
import {
  CONTACT_MAX_LEN,
  PATH_MAX_LEN,
  getClientIp,
  hashIp,
  isValidUuid,
  resolveSalt,
  sanitizeOptionalText,
  validateMessage,
  validateTarget,
} from '../../lib/interactions'
import { allowRequest, json, readJson, rejectCrossOrigin } from '../../lib/http'

const api = new Hono<AppConfig>()

function cleanText(input: unknown, min: number, max: number): string | null {
  if (typeof input !== 'string') return null
  const s = input
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f]/g, '')
    .replace(/\r\n/g, '\n')
    .trim()
  if (s.length < min || s.length > max) return null
  return s
}

// ---------------------------------------------------------------- Comments

api.get('/comments', async (c) => {
  // 管理员传 ?all=1 返回全站评论（含隐藏态）供后台审核
  if (c.req.query('all') === '1' && isAdmin(c)) {
    try {
      return json({ comments: await listAllComments(c.env) })
    } catch (e: any) {
      return json({ error: e?.message || 'db error' }, 500)
    }
  }
  const postId = c.req.query('post') || ''
  if (!isValidUuid(postId)) return json({ comments: [] })
  try {
    return json({ comments: await listComments(postId, c.env) })
  } catch {
    return json({ comments: [] })
  }
})

api.post('/comments', async (c) => {
  const url = new URL(c.req.url)
  const cross = rejectCrossOrigin(c.req.raw, url)
  if (cross) return cross

  const parsed = await readJson(c.req.raw)
  if (!parsed.ok) return parsed.response
  const body = parsed.data

  const postId = typeof body?.post === 'string' ? body.post : ''
  if (!isValidUuid(postId)) return json({ error: 'invalid post' }, 400)
  const author = cleanText(body?.author, 1, 24)
  if (!author) return json({ error: 'invalid author' }, 400)
  const content = cleanText(body?.content, 2, 1000)
  if (!content) return json({ error: 'invalid content' }, 400)

  let parentId: string | null = null
  if (typeof body?.parent === 'string' && isValidUuid(body.parent)) {
    parentId = body.parent
  }

  const salt = resolveSalt(c.env)
  if (!salt) return json({ error: 'unavailable' }, 503)

  const ip = getClientIp(c.req.raw)
  const ipHash = await hashIp(ip, salt)

  if (!(await allowRequest(c.env, c.req.raw, 'comment', 5, 600))) {
    return json({ error: 'too many comments, slow down' }, 429)
  }

  try {
    if (await isBlacklisted(ip, c.env)) return json({ error: 'forbidden' }, 403)
    const post = await getPost(postId, c.env)
    if (!post) return json({ error: 'post not found' }, 404)

    if (parentId) {
      const siblings = await listComments(postId, c.env)
      if (!siblings.some((item: CommentRow) => item.id === parentId)) parentId = null
    }

    const row = await createComment(
      { post_id: post.id, parent_id: parentId, author, content, ip_hash: ipHash },
      c.env,
    )
    purgeEdgePaths([`/posts/${post.id}`], url.origin, getWaitUntil(c))
    return json({
      ok: true,
      comment: {
        id: row?.id,
        post_id: post.id,
        parent_id: parentId,
        author,
        content,
        created_at: row?.created_at,
      },
    })
  } catch (e: any) {
    return json({ error: e?.message || 'db error' }, 500)
  }
})

api.patch('/comments', async (c) => {
  if (!isAdmin(c)) return json({ error: 'Unauthorized' }, 401)
  const body = await c.req.json().catch(() => ({}))
  if (!isValidUuid(body?.id)) return json({ error: 'invalid id' }, 400)
  if (body?.status !== 'visible' && body?.status !== 'hidden') {
    return json({ error: 'invalid status' }, 400)
  }
  try {
    const row = await setCommentStatus(body.id, body.status, c.env)
    if (row?.post_id) purgeEdgePaths([`/posts/${row.post_id}`], new URL(c.req.url).origin, getWaitUntil(c))
    return json({ ok: true, comment: row })
  } catch (e: any) {
    return json({ error: e?.message || 'db error' }, 500)
  }
})

api.delete('/comments', async (c) => {
  if (!isAdmin(c)) return json({ error: 'Unauthorized' }, 401)
  const id = c.req.query('id') || (await c.req.json().catch(() => ({})))?.id
  if (!isValidUuid(id)) return json({ error: 'invalid id' }, 400)
  try {
    await deleteComment(id, c.env)
    return json({ ok: true })
  } catch (e: any) {
    return json({ error: e?.message || 'db error' }, 500)
  }
})

// ---------------------------------------------------------------- Likes

api.get('/likes', async (c) => {
  try {
    return json(await listLikeCounts(c.env))
  } catch {
    return json({})
  }
})

api.post('/likes', async (c) => {
  const body = await c.req.json().catch(() => null)
  if (!body) return json({ error: 'invalid json' }, 400)
  const target = validateTarget(body.target)
  if (!target) return json({ error: 'invalid target' }, 400)
  const salt = resolveSalt(c.env)
  if (!salt) return json({ count: 0, liked: false, disabled: true })

  const ipHash = await hashIp(getClientIp(c.req.raw), salt)
  try {
    await addLike(target, ipHash, c.env)
    const count = await countLikes(target, c.env)
    return json({ count, liked: true })
  } catch (e: any) {
    return json({ error: e?.message || 'db error' }, 500)
  }
})

// ---------------------------------------------------------------- Feedback

api.post('/feedback', async (c) => {
  const body = await c.req.json().catch(() => null)
  if (!body) return json({ error: 'invalid json' }, 400)
  const message = validateMessage(body.message)
  if (!message) return json({ error: 'invalid message' }, 400)
  const contact = sanitizeOptionalText(body.contact, CONTACT_MAX_LEN)
  const path = sanitizeOptionalText(body.path, PATH_MAX_LEN)
  const salt = resolveSalt(c.env)
  if (!salt) return json({ error: 'unavailable' }, 503)

  const ipHash = await hashIp(getClientIp(c.req.raw), salt)
  try {
    await createFeedback({ message, contact, ip_hash: ipHash, path }, c.env)
    return json({ ok: true })
  } catch (e: any) {
    return json({ error: e?.message || 'db error' }, 500)
  }
})

api.get('/admin/feedback', async (c) => {
  if (!isAdmin(c)) return json({ error: 'unauthorized' }, 401)
  try {
    return json({ items: await listFeedback(c.env) })
  } catch (e: any) {
    return json({ error: e?.message || 'db error' }, 500)
  }
})

api.patch('/admin/feedback', async (c) => {
  if (!isAdmin(c)) return json({ error: 'unauthorized' }, 401)
  const body = await c.req.json().catch(() => null)
  if (!isValidUuid(body?.id)) return json({ error: 'invalid id' }, 400)
  if (typeof body?.handled !== 'boolean') return json({ error: 'invalid handled' }, 400)
  try {
    await setFeedbackHandled(body.id, body.handled, c.env)
    return json({ ok: true, id: body.id, handled: body.handled })
  } catch (e: any) {
    return json({ error: e?.message || 'db error' }, 500)
  }
})

api.delete('/admin/feedback', async (c) => {
  if (!isAdmin(c)) return json({ error: 'unauthorized' }, 401)
  const id = c.req.query('id')
  if (!isValidUuid(id)) return json({ error: 'invalid id' }, 400)
  try {
    await deleteFeedback(id, c.env)
    return json({ ok: true })
  } catch (e: any) {
    return json({ error: e?.message || 'db error' }, 500)
  }
})

// ---------------------------------------------------------------- Blacklist

api.get('/blacklist', async (c) => {
  if (!isAdmin(c)) return json({ error: 'Unauthorized' }, 401)
  try {
    return json(await listBlacklist(c.env))
  } catch (e: any) {
    return json({ error: e?.message || '数据库错误' }, 500)
  }
})

api.post('/blacklist', async (c) => {
  if (!isAdmin(c)) return json({ error: 'Unauthorized' }, 401)
  const body = await c.req.json().catch(() => ({}))
  if (!body.ip) return json({ error: 'IP required' }, 400)
  try {
    return json(await addBlacklist(String(body.ip).trim(), body.reason || '', c.env))
  } catch (e: any) {
    return json({ error: e?.message || '数据库错误' }, 500)
  }
})

api.delete('/blacklist', async (c) => {
  if (!isAdmin(c)) return json({ error: 'Unauthorized' }, 401)
  const id = c.req.query('id')
  if (!id) return json({ error: 'ID required' }, 400)
  try {
    await deleteBlacklist(id, c.env)
    return json({ success: true })
  } catch (e: any) {
    return json({ error: e?.message || '数据库错误' }, 500)
  }
})

export default api
