/**
 * 轻量 R2 / S3 客户端（基于 aws4fetch，12 KB，彻底取代 1 MB+ 的 @aws-sdk/client-s3）。
 * 统一服务于图床上传、文件直传、大文件分片上传（Multipart）与对象删除。
 */
import { AwsClient } from 'aws4fetch'
import type { Env } from '../types'

export interface R2Client {
  publicUrl: string
  put(key: string, body: ArrayBuffer | Uint8Array, opts: {
    contentType: string
    cacheControl?: string
    contentDisposition?: string
  }): Promise<string>
  del(key: string): Promise<void>
  initMultipart(key: string, opts: {
    contentType: string
    filename: string
  }): Promise<string>
  uploadPart(key: string, uploadId: string, part: number, body: Uint8Array): Promise<string>
  completeMultipart(key: string, uploadId: string, parts: Array<{ PartNumber: number; ETag: string }>): Promise<void>
  abortMultipart(key: string, uploadId: string): Promise<void>
}

function objectUrl(endpoint: string, key: string, query = ''): string {
  const path = key.split('/').map(encodeURIComponent).join('/')
  return `${endpoint}/${path}${query}`
}

function xmlTag(xml: string, tag: string): string | null {
  const m = xml.match(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`))
  return m ? m[1].trim() : null
}

/** RFC 5987 文件名编码，避免中文直接写入 Header 触发 ByteString 错误。 */
export function contentDisposition(filename: string): string {
  const ascii = filename.replace(/[^\x20-\x7e]/g, '_').replace(/["\\\r\n]/g, '_')
  const encoded = encodeURIComponent(filename)
  return `inline; filename="${ascii}"; filename*=UTF-8''${encoded}`
}

export function createR2(env?: Env): R2Client | null {
  const accountId = env?.R2_ACCOUNT_ID
  const accessKeyId = env?.R2_ACCESS_KEY_ID
  const secretAccessKey = env?.R2_SECRET_ACCESS_KEY
  if (!accountId || !accessKeyId || !secretAccessKey) return null

  const bucket = env?.R2_BUCKET_NAME || 'xtcer-assets'
  const publicUrl = (env?.R2_PUBLIC_URL || 'https://oss.xtcer.cn').replace(/\/$/, '')
  const endpoint = `https://${accountId}.r2.cloudflarestorage.com/${bucket}`
  const client = new AwsClient({ accessKeyId, secretAccessKey, service: 's3', region: 'auto' })

  return {
    publicUrl,
    async put(key, body, opts) {
      const headers: Record<string, string> = {
        'Content-Type': opts.contentType || 'application/octet-stream',
        'Cache-Control': opts.cacheControl || 'public, max-age=31536000',
      }
      if (opts.contentDisposition) headers['Content-Disposition'] = opts.contentDisposition
      const payload = body instanceof Uint8Array ? new Uint8Array(body) : new Uint8Array(body)
      const res = await client.fetch(objectUrl(endpoint, key), {
        method: 'PUT',
        headers,
        body: payload,
      })
      if (!res.ok) {
        const text = await res.text().catch(() => '')
        throw new Error(`R2 PUT failed (${res.status}): ${text.slice(0, 160)}`)
      }
      return `${publicUrl}/${key}`
    },

    async del(key) {
      const res = await client.fetch(objectUrl(endpoint, key), { method: 'DELETE' })
      if (!res.ok && res.status !== 404) {
        throw new Error(`R2 DELETE failed (${res.status})`)
      }
    },

    async initMultipart(key, opts) {
      const res = await client.fetch(objectUrl(endpoint, key, '?uploads'), {
        method: 'POST',
        headers: {
          'Content-Type': opts.contentType || 'application/octet-stream',
          'Cache-Control': 'public, max-age=31536000',
          'Content-Disposition': contentDisposition(opts.filename),
        },
      })
      const xml = await res.text()
      if (!res.ok) throw new Error(`Init failed (${res.status}): ${xml.slice(0, 180)}`)
      const uploadId = xmlTag(xml, 'UploadId')
      if (!uploadId) throw new Error(`No UploadId in response: ${xml.slice(0, 180)}`)
      return uploadId
    },

    async uploadPart(key, uploadId, part, body) {
      const res = await client.fetch(
        objectUrl(endpoint, key, `?partNumber=${part}&uploadId=${encodeURIComponent(uploadId)}`),
        {
          method: 'PUT',
          headers: { 'Content-Type': 'application/octet-stream' },
          body: new Uint8Array(body),
        },
      )
      if (!res.ok) {
        const text = await res.text().catch(() => '')
        throw new Error(`Part ${part} failed (${res.status}): ${text.slice(0, 180)}`)
      }
      return res.headers.get('ETag') || ''
    },

    async completeMultipart(key, uploadId, parts) {
      const partsXml = [...parts]
        .sort((a, b) => a.PartNumber - b.PartNumber)
        .map((p) => `<Part><PartNumber>${p.PartNumber}</PartNumber><ETag>${p.ETag}</ETag></Part>`)
        .join('')
      const res = await client.fetch(
        objectUrl(endpoint, key, `?uploadId=${encodeURIComponent(uploadId)}`),
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/xml' },
          body: `<CompleteMultipartUpload>${partsXml}</CompleteMultipartUpload>`,
        },
      )
      if (!res.ok) {
        const xml = await res.text().catch(() => '')
        throw new Error(`Complete failed (${res.status}): ${xml.slice(0, 180)}`)
      }
    },

    async abortMultipart(key, uploadId) {
      const res = await client.fetch(
        objectUrl(endpoint, key, `?uploadId=${encodeURIComponent(uploadId)}`),
        { method: 'DELETE' },
      )
      if (!res.ok && res.status !== 404) {
        throw new Error(`Abort failed (${res.status})`)
      }
    },
  }
}
