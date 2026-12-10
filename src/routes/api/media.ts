/**
 * R2 媒体与文件分享 API：Gallery / Upload / Files / Multipart / Verify / Download。
 * 全部走轻量 aws4fetch（src/lib/r2.ts），零 @aws-sdk/client-s3 依赖。
 */
import { Hono } from 'hono'
import type { AppConfig } from '../../types'
import { isAdmin, isUploadKey } from '../../lib/auth'
import { contentDisposition, createR2 } from '../../lib/r2'
import {
  createAsset,
  createFile,
  deleteAsset,
  deleteAssetByKey,
  deleteFile,
  fileSlugExists,
  findAssetsByHash,
  getFileById,
  getFileBySlug,
  incrementFileDownloads,
  listFilesPage,
  queryAssets,
  updateAsset,
  updateAssetThumbnail,
  updateFile,
} from '../../lib/store'
import { json } from '../../lib/http'

const api = new Hono<AppConfig>()

const CHUNK_SIZE = 8 * 1024 * 1024
const MAX_MULTIPART_SIZE = 500 * 1024 * 1024
const KEY_RE = /^files\/[a-z0-9]{8,40}\.[a-z0-9]{1,12}$/i

function randomSlug(len = 8): string {
  const chars = 'abcdefghijkmnpqrstuvwxyz23456789'
  let s = ''
  for (let i = 0; i < len; i++) s += chars[Math.floor(Math.random() * chars.length)]
  return s
}

async function sha256Buffer(buffer: ArrayBuffer): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', buffer)
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, '0')).join('')
}

// ---------------------------------------------------------------- Image Upload & Gallery

api.post('/upload', async (c) => {
  if (!isAdmin(c)) return json({ error: 'Unauthorized' }, 401)
  const r2 = createR2(c.env)
  if (!r2) return json({ error: 'R2 not configured' }, 500)

  try {
    const formData = await c.req.formData()
    const file = formData.get('file') as File | null
    if (!file) return json({ error: 'No file provided' }, 400)

    const allowed = ['image/jpeg', 'image/png', 'image/gif', 'image/webp', 'image/svg+xml']
    if (!allowed.includes(file.type)) {
      return json({ error: 'Invalid file type. Allowed: JPG, PNG, GIF, WebP, SVG' }, 400)
    }
    if (file.size > 10 * 1024 * 1024) return json({ error: 'File too large. Max 10MB' }, 400)

    const buf = await file.arrayBuffer()
    const hash = await sha256Buffer(buf)
    const hashShort = hash.slice(0, 12)
    const ext = file.name.split('.').pop()?.toLowerCase() || 'jpg'
    const key = `uploads/${hashShort}.${ext}`
    const thumbFile = formData.get('thumbnail') as File | null

    const existing = await findAssetsByHash(hash, c.env)
    const hit = existing[0]
    if (hit) {
      let thumbUrl = hit.thumbnail_url
      if (!thumbUrl && thumbFile && thumbFile.size > 0) {
        thumbUrl = await r2.put(`thumbs/${hashShort}.webp`, await thumbFile.arrayBuffer(), {
          contentType: 'image/webp',
        })
        await updateAssetThumbnail(hash, thumbUrl, c.env)
      }
      return json({ url: hit.url, key: hit.key, thumbnail_url: thumbUrl, size: file.size, hash, deduplicated: true })
    }

    const url = await r2.put(key, buf, { contentType: file.type })
    let thumbnailUrl: string | null = null
    if (thumbFile && thumbFile.size > 0) {
      thumbnailUrl = await r2.put(`thumbs/${hashShort}.webp`, await thumbFile.arrayBuffer(), {
        contentType: 'image/webp',
      })
    }

    await createAsset(
      {
        key,
        url,
        thumbnail_url: thumbnailUrl,
        filename: `${hashShort}.${ext}`,
        content_type: file.type,
        size: file.size,
        content_hash: hash,
      },
      c.env,
    )
    return json({ url, key, thumbnail_url: thumbnailUrl, size: file.size, hash, deduplicated: false })
  } catch (e: any) {
    return json({ error: e?.message || 'Upload failed' }, 500)
  }
})

api.get('/gallery', async (c) => {
  if (!isAdmin(c)) return json({ error: 'Unauthorized' }, 401)
  try {
    const page = Math.max(1, parseInt(c.req.query('page') || '1', 10) || 1)
    const limit = Math.min(parseInt(c.req.query('limit') || '50', 10) || 50, 200)
    const { files, total, allTags, totalSize } = await queryAssets(
      {
        page,
        limit,
        search: c.req.query('q')?.trim() || null,
        tag: c.req.query('tag')?.trim() || null,
        dateFrom: c.req.query('from') || null,
        dateTo: c.req.query('to') || null,
      },
      c.env,
    )
    return json({ files, total, page, limit, totalPages: Math.ceil(total / limit), totalSize, allTags })
  } catch (e: any) {
    return json({ error: e?.message || 'Gallery query failed' }, 500)
  }
})

api.put('/gallery', async (c) => {
  if (!isAdmin(c)) return json({ error: 'Unauthorized' }, 401)
  try {
    const body = await c.req.json()
    if (!body.id) return json({ error: 'Missing id' }, 400)
    const updates: any = {}
    if (body.tags !== undefined) updates.tags = body.tags
    if (body.filename !== undefined) updates.filename = body.filename
    return json(await updateAsset(body.id, updates, c.env))
  } catch (e: any) {
    return json({ error: e?.message || 'Update failed' }, 500)
  }
})

api.delete('/gallery', async (c) => {
  if (!isAdmin(c)) return json({ error: 'Unauthorized' }, 401)
  const body = await c.req.json().catch(() => ({}))
  const { key, id } = body
  if (!key && !id) return json({ error: 'Missing key or id' }, 400)
  try {
    const r2 = createR2(c.env)
    if (r2 && key) await r2.del(key)
    if (id) await deleteAsset(id, c.env)
    else if (key) await deleteAssetByKey(key, c.env)
    return json({ success: true })
  } catch (e: any) {
    return json({ error: e?.message || 'Delete failed' }, 500)
  }
})

// ---------------------------------------------------------------- Files & Share Links

api.get('/files', async (c) => {
  if (!isAdmin(c)) return json({ error: 'Unauthorized' }, 401)
  try {
    const page = Math.max(1, parseInt(c.req.query('page') || '1', 10) || 1)
    const limit = Math.min(parseInt(c.req.query('limit') || '50', 10) || 50, 200)
    const { rows: files, total } = await listFilesPage(
      { limit, offset: (page - 1) * limit, q: (c.req.query('q') || '').trim() || null },
      c.env,
    )
    return json({ files, total, page, limit, totalPages: Math.ceil(total / limit) })
  } catch (e: any) {
    return json({ error: e?.message || 'Query failed' }, 500)
  }
})

api.post('/files', async (c) => {
  if (!isAdmin(c)) return json({ error: 'Unauthorized' }, 401)
  const r2 = createR2(c.env)
  if (!r2) return json({ error: 'R2 not configured' }, 500)
  try {
    const formData = await c.req.formData()
    const file = formData.get('file') as File | null
    if (!file) return json({ error: 'No file' }, 400)
    if (file.size > 100 * 1024 * 1024) return json({ error: 'Max 100MB' }, 400)

    const slug = String(formData.get('slug') || '').trim() || randomSlug()
    if (await fileSlugExists(slug, undefined, c.env)) return json({ error: 'Slug already exists' }, 409)

    const password = String(formData.get('password') || '').trim() || null
    const expiresIn = parseInt(String(formData.get('expires') || '0'), 10) || 0
    const buf = await file.arrayBuffer()
    const hash = (await sha256Buffer(buf)).slice(0, 12)
    const ext = file.name.split('.').pop() || 'bin'
    const key = `files/${hash}.${ext}`

    const url = await r2.put(key, buf, {
      contentType: file.type || 'application/octet-stream',
      contentDisposition: contentDisposition(file.name),
    })

    const expiresAt = expiresIn > 0 ? new Date(Date.now() + expiresIn * 3_600_000).toISOString() : null
    const inserted = await createFile(
      {
        key, url, filename: file.name, content_type: file.type || 'application/octet-stream',
        size: file.size, share_slug: slug, password, expires_at: expiresAt,
      },
      c.env,
    )
    return json(inserted)
  } catch (e: any) {
    return json({ error: e?.message || 'Upload failed' }, 500)
  }
})

api.put('/files', async (c) => {
  if (!isAdmin(c)) return json({ error: 'Unauthorized' }, 401)
  try {
    const body = await c.req.json()
    if (!body.id) return json({ error: 'Missing id' }, 400)
    const updates: any = {}
    if (body.share_slug !== undefined) {
      if (await fileSlugExists(body.share_slug, body.id, c.env)) return json({ error: 'Slug already exists' }, 409)
      updates.share_slug = body.share_slug
    }
    if (body.password !== undefined) updates.password = body.password || null
    if (body.expires_at !== undefined) updates.expires_at = body.expires_at || null
    return json(await updateFile(body.id, updates, c.env))
  } catch (e: any) {
    return json({ error: e?.message || 'Update failed' }, 500)
  }
})

api.delete('/files', async (c) => {
  if (!isAdmin(c)) return json({ error: 'Unauthorized' }, 401)
  try {
    const { id } = await c.req.json()
    if (!id) return json({ error: 'Missing id' }, 400)
    const file = await getFileById(id, c.env)
    const r2 = createR2(c.env)
    if (file?.key && r2) await r2.del(file.key)
    await deleteFile(id, c.env)
    return json({ success: true })
  } catch (e: any) {
    return json({ error: e?.message || 'Delete failed' }, 500)
  }
})

// External Bearer UPLOAD_API_KEY endpoint
api.post('/files/upload', async (c) => {
  if (!c.env?.UPLOAD_API_KEY) return json({ error: 'UPLOAD_API_KEY not configured' }, 500)
  if (!isUploadKey(c)) return json({ error: 'Unauthorized' }, 401)
  const r2 = createR2(c.env)
  if (!r2) return json({ error: 'R2 not configured' }, 500)

  try {
    const formData = await c.req.formData()
    const file = formData.get('file') as File | null
    if (!file) return json({ error: 'No file' }, 400)
    if (file.size > 100 * 1024 * 1024) return json({ error: 'Max 100MB' }, 400)

    const slug = String(formData.get('slug') || '').trim() || randomSlug()
    if (await fileSlugExists(slug, undefined, c.env)) return json({ error: 'Slug already exists' }, 409)
    const password = String(formData.get('password') || '').trim() || null
    const expiresIn = parseInt(String(formData.get('expires') || '0'), 10) || 0

    const buf = await file.arrayBuffer()
    const hash = (await sha256Buffer(buf)).slice(0, 12)
    const ext = file.name.split('.').pop() || 'bin'
    const key = `files/${hash}.${ext}`
    const url = await r2.put(key, buf, {
      contentType: file.type || 'application/octet-stream',
      contentDisposition: contentDisposition(file.name),
    })

    const inserted = await createFile(
      {
        key, url, filename: file.name, content_type: file.type || 'application/octet-stream',
        size: file.size, share_slug: slug, password,
        expires_at: expiresIn > 0 ? new Date(Date.now() + expiresIn * 3_600_000).toISOString() : null,
      },
      c.env,
    )
    return json({ ...inserted, share_url: `${new URL(c.req.url).origin}/s/${slug}` })
  } catch (e: any) {
    return json({ error: e?.message || 'Upload failed' }, 500)
  }
})

api.delete('/files/upload', async (c) => {
  if (!c.env?.UPLOAD_API_KEY) return json({ error: 'UPLOAD_API_KEY not configured' }, 500)
  if (!isUploadKey(c)) return json({ error: 'Unauthorized' }, 401)
  try {
    const { id, slug } = await c.req.json()
    if (!id && !slug) return json({ error: 'Provide id or slug' }, 400)
    const file = id ? await getFileById(id, c.env) : await getFileBySlug(slug, c.env)
    if (!file) return json({ error: 'File not found' }, 404)
    const r2 = createR2(c.env)
    if (file.key && r2) await r2.del(file.key)
    await deleteFile(file.id, c.env)
    return json({ success: true })
  } catch (e: any) {
    return json({ error: e?.message || 'Delete failed' }, 500)
  }
})

// Multipart upload (up to 500MB, constant 8MB Worker RAM)
api.post('/files/multipart', async (c) => {
  if (!isAdmin(c)) return json({ error: 'Unauthorized' }, 401)
  const r2 = createR2(c.env)
  if (!r2) return json({ error: 'R2 not configured' }, 500)
  const body = await c.req.json().catch(() => null)
  if (!body) return json({ error: 'Invalid JSON body' }, 400)

  try {
    if (body.action === 'init') {
      const filename = String(body.filename || '').trim()
      const size = Number(body.size || 0)
      const contentType = String(body.contentType || 'application/octet-stream')
      if (!filename) return json({ error: 'Missing filename' }, 400)
      if (!Number.isFinite(size) || size <= 0 || size > MAX_MULTIPART_SIZE) return json({ error: 'Invalid size' }, 400)

      const slug = String(body.slug || '').trim() || randomSlug()
      if (await fileSlugExists(slug, undefined, c.env)) return json({ error: 'Slug already exists' }, 409)

      const ext = (filename.split('.').pop() || 'bin').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 12) || 'bin'
      const key = `files/${Date.now().toString(36)}${randomSlug(8)}.${ext}`
      const uploadId = await r2.initMultipart(key, { contentType, filename })
      return json({ key, uploadId, slug, chunkSize: CHUNK_SIZE })
    }

    if (body.action === 'complete') {
      const key = String(body.key || '')
      const uploadId = String(body.uploadId || '')
      const parts = Array.isArray(body.parts) ? body.parts : []
      if (!KEY_RE.test(key) || !uploadId || !parts.length) return json({ error: 'Invalid params' }, 400)
      await r2.completeMultipart(
        key,
        uploadId,
        parts.map((p: any) => ({ PartNumber: Number(p.PartNumber), ETag: String(p.ETag || '') })),
      )
      const expiresIn = parseInt(String(body.expires ?? '0'), 10) || 0
      const inserted = await createFile(
        {
          key,
          url: `${r2.publicUrl}/${key}`,
          filename: String(body.filename || '').trim() || key.split('/').pop(),
          content_type: String(body.contentType || 'application/octet-stream'),
          size: Number(body.size || 0),
          share_slug: String(body.slug || '').trim() || randomSlug(),
          password: String(body.password || '').trim() || null,
          expires_at: expiresIn > 0 ? new Date(Date.now() + expiresIn * 3_600_000).toISOString() : null,
        },
        c.env,
      )
      return json(inserted)
    }

    if (body.action === 'abort') {
      const key = String(body.key || '')
      const uploadId = String(body.uploadId || '')
      if (!KEY_RE.test(key) || !uploadId) return json({ error: 'Invalid params' }, 400)
      await r2.abortMultipart(key, uploadId)
      return json({ success: true })
    }

    return json({ error: 'Unknown action' }, 400)
  } catch (e: any) {
    return json({ error: e?.message || 'Multipart failed' }, 500)
  }
})

api.put('/files/multipart', async (c) => {
  if (!isAdmin(c)) return json({ error: 'Unauthorized' }, 401)
  const r2 = createR2(c.env)
  if (!r2) return json({ error: 'R2 not configured' }, 500)
  const key = c.req.query('key') || ''
  const uploadId = c.req.query('uploadId') || ''
  const part = parseInt(c.req.query('part') || '0', 10)
  if (!KEY_RE.test(key) || !uploadId || part < 1 || part > 10000) return json({ error: 'Invalid params' }, 400)

  try {
    const buf = new Uint8Array(await c.req.arrayBuffer())
    if (buf.byteLength === 0) return json({ error: 'Empty part' }, 400)
    const etag = await r2.uploadPart(key, uploadId, part, buf)
    return json({ etag, part })
  } catch (e: any) {
    return json({ error: e?.message || 'Part upload failed' }, 500)
  }
})

api.post('/files/verify', async (c) => {
  try {
    const { slug, password } = await c.req.json()
    if (!slug || !password) return json({ error: 'Missing params' }, 400)
    const file = await getFileBySlug(slug, c.env)
    if (!file) return json({ error: 'Not found' }, 404)
    if (file.expires_at && new Date(file.expires_at) < new Date()) return json({ error: 'Expired' }, 410)
    if (file.password !== password) return json({ error: 'Wrong password' }, 403)
    return json({ url: file.url })
  } catch (e: any) {
    return json({ error: e?.message || 'Verify failed' }, 500)
  }
})

api.post('/files/download', async (c) => {
  try {
    const { slug } = await c.req.json()
    if (!slug) return json({ error: 'Missing slug' }, 400)
    await incrementFileDownloads(slug, c.env)
  } catch {
    // non-fatal
  }
  return json({ success: true })
})

export default api
