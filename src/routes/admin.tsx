/**
 * 统一后台路由（支持自定义隐藏路径 ADMIN_PATH，兼容历史所有 /admin/* 书签直达对应功能模块）。
 */
import { Hono } from 'hono'
import { getCookie } from 'hono/cookie'
import type { AppConfig } from '../types'
import { ADMIN_COOKIE, cookieJar, isAdmin, resolveAdminPassword, resolveAdminPath, verifyAdminSession } from '../lib/auth'
import { AdminConsolePage, AdminLoginPage } from '../ui/pages/admin'

const admin = new Hono<AppConfig>()

admin.use('*', async (c, next) => {
  if (c.get('adminVerified') === undefined) {
    const token = getCookie(c, ADMIN_COOKIE) || ''
    c.set('adminVerified', token ? await verifyAdminSession(token, c.env) : false)
  }
  await next()
})

const TAB_ROUTES: Record<string, string> = {
  '': 'overview',
  hotspots: 'hotspots',
  dashboard: 'posts',
  new: 'posts',
  posts: 'posts',
  deals: 'deals',
  feeds: 'feeds',
  links: 'links',
  feedback: 'moderation',
  comments: 'moderation',
  moderation: 'moderation',
  gallery: 'gallery',
  files: 'files',
  visitors: 'security',
  security: 'security',
  appearance: 'appearance',
}

admin.get('/login', (c) => {
  const base = resolveAdminPath(c.env)
  if (isAdmin(c)) return c.redirect(base, 302)
  return c.html(<AdminLoginPage adminBase={base} />)
})

admin.get('/logout', (c) => {
  cookieJar(c).delete(ADMIN_COOKIE)
  return c.redirect(`${resolveAdminPath(c.env)}/login`, 302)
})

admin.get('/*', (c) => {
  const base = resolveAdminPath(c.env)
  if (!resolveAdminPassword(c.env)) {
    return c.text('ADMIN_PASSWORD 未在 Cloudflare Pages 环境变量中配置', 500)
  }
  if (!isAdmin(c)) {
    return c.redirect(`${base}/login`, 302)
  }
  const sub = c.req.path.replace(/^\/admin\/?/, '').replace(/^\/+/, '').split('/')[0] || ''
  const initialTab = TAB_ROUTES[sub] || 'overview'
  return c.html(<AdminConsolePage adminBase={base} initialTab={initialTab} />)
})

export default admin
