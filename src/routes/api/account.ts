/**
 * 用户账号与激励体系 API：Auth (login/register/logout) + User (summary/checkin/favorite/claim/redeem)。
 */
import { Hono } from 'hono'
import type { AppConfig } from '../../types'
import { cookieJar, hashPassword, validatePassword, validateUsername, verifyPassword } from '../../lib/auth'
import {
  clearUserCookie,
  createUser,
  getAccountOverview,
  getUserByUsername,
  grantAutoBadges,
  markClaim,
  performCheckin,
  redeemBadge,
  resolveCurrentUser,
  rotateSession,
  setFavorite,
  toPublicUser,
} from '../../lib/accounts'
import { badgeInfo } from '../../data/gamification'
import { listUserFeedbackTickets } from '../../lib/engagement'
import { validateTarget } from '../../lib/interactions'
import { allowRequest, cJson, json, readJson, rejectCrossOrigin } from '../../lib/http'

const api = new Hono<AppConfig>()

const DUMMY_HASH = `pbkdf2-sha256$100000$${'0'.repeat(64)}`
const DUMMY_SALT = '0'.repeat(32)

api.post('/auth/login', async (c) => {
  const url = new URL(c.req.url)
  const cross = rejectCrossOrigin(c.req.raw, url)
  if (cross) return cross

  if (!(await allowRequest(c.env, c.req.raw, 'login', 10, 600))) {
    return json({ error: '尝试次数过多，请 10 分钟后再试' }, 429)
  }
  const parsed = await readJson(c.req.raw)
  if (!parsed.ok) return parsed.response

  const username = typeof parsed.data?.username === 'string' ? parsed.data.username.trim() : ''
  const password = typeof parsed.data?.password === 'string' ? parsed.data.password : ''
  if (!username || !password || username.length > 40 || password.length > 200) {
    return json({ error: '用户名或密码错误' }, 401)
  }

  try {
    const user = await getUserByUsername(username, c.env)
    const ok = user
      ? await verifyPassword(password, user.password_hash, user.password_salt)
      : await verifyPassword(password, DUMMY_HASH, DUMMY_SALT).then(() => false)

    if (!user || !ok) return json({ error: '用户名或密码错误' }, 401)
    await rotateSession(cookieJar(c), user.id, c.env)
    return cJson(c, { ok: true, user: toPublicUser(user) })
  } catch (e: any) {
    console.error('[api/auth/login]', e?.message || e)
    return json({ error: '登录失败，请稍后再试' }, 500)
  }
})

api.post('/auth/register', async (c) => {
  const url = new URL(c.req.url)
  const cross = rejectCrossOrigin(c.req.raw, url)
  if (cross) return cross

  if (!(await allowRequest(c.env, c.req.raw, 'register', 5, 3600))) {
    return json({ error: '注册太频繁，请稍后再试' }, 429)
  }
  const parsed = await readJson(c.req.raw)
  if (!parsed.ok) return parsed.response

  const username = validateUsername(parsed.data?.username)
  if (!username) return json({ error: '用户名需 2–20 位，仅限中英文、数字、下划线' }, 400)
  const passwordError = validatePassword(parsed.data?.password)
  if (passwordError) return json({ error: passwordError }, 400)

  const password = String(parsed.data.password)
  if (password.toLowerCase() === username.toLowerCase()) {
    return json({ error: '密码不能和用户名相同' }, 400)
  }

  try {
    const { hash, salt } = await hashPassword(password)
    const created = await createUser({ username, passwordHash: hash, passwordSalt: salt }, c.env)
    if (!created) return json({ error: '该用户名已被占用，换一个试试' }, 409)
    await rotateSession(cookieJar(c), created.id, c.env)
    return cJson(c, { ok: true, user: created })
  } catch (e: any) {
    console.error('[api/auth/register]', e?.message || e)
    return json({ error: '注册失败，请稍后再试' }, 500)
  }
})

api.post('/auth/logout', async (c) => {
  const cross = rejectCrossOrigin(c.req.raw, new URL(c.req.url))
  if (cross) return cross
  try {
    await clearUserCookie(cookieJar(c), c.env)
  } catch {
    // ignore
  }
  return cJson(c, { ok: true })
})

api.get('/user/summary', async (c) => {
  const user = await resolveCurrentUser(cookieJar(c), c.env)
  if (!user) return json({ error: 'unauthorized' }, 401)
  try {
    return json(await getAccountOverview(user, c.env))
  } catch (e: any) {
    return json({ error: e?.message || 'db error' }, 500)
  }
})

api.post('/user/checkin', async (c) => {
  const cross = rejectCrossOrigin(c.req.raw, new URL(c.req.url))
  if (cross) return cross
  if (!(await allowRequest(c.env, c.req.raw, 'checkin', 20, 60))) return json({ error: '操作太频繁' }, 429)

  const user = await resolveCurrentUser(cookieJar(c), c.env)
  if (!user) return json({ error: 'unauthorized' }, 401)
  try {
    const result = await performCheckin(user.id, c.env)
    if (result.already) return json({ ok: true, already: true, streak: user.streak, points: user.points })
    return json({
      ok: true,
      already: false,
      awarded: result.awarded,
      streak: result.streak,
      points: result.points,
      newBadges: badgeInfo(result.newBadges),
    })
  } catch (e: any) {
    return json({ error: e?.message || '签到失败' }, 500)
  }
})

api.post('/user/favorite', async (c) => {
  const cross = rejectCrossOrigin(c.req.raw, new URL(c.req.url))
  if (cross) return cross
  if (!(await allowRequest(c.env, c.req.raw, 'favorite', 60, 60))) return json({ error: '操作太频繁' }, 429)

  const user = await resolveCurrentUser(cookieJar(c), c.env)
  if (!user) return json({ error: 'unauthorized' }, 401)

  const parsed = await readJson(c.req.raw)
  if (!parsed.ok) return parsed.response
  const dealId = validateTarget(parsed.data?.dealId)
  if (!dealId) return json({ error: 'invalid dealId' }, 400)
  if (typeof parsed.data?.favorited !== 'boolean') return json({ error: 'invalid favorited' }, 400)

  try {
    await setFavorite(user.id, dealId, parsed.data.favorited, c.env)
    const newBadges = parsed.data.favorited ? await grantAutoBadges(user.id, c.env) : []
    return json({ ok: true, favorited: parsed.data.favorited, newBadges: badgeInfo(newBadges) })
  } catch {
    return json({ error: '收藏失败' }, 500)
  }
})

api.post('/user/claim', async (c) => {
  const cross = rejectCrossOrigin(c.req.raw, new URL(c.req.url))
  if (cross) return cross
  if (!(await allowRequest(c.env, c.req.raw, 'claim', 60, 60))) return json({ error: '操作太频繁' }, 429)

  const user = await resolveCurrentUser(cookieJar(c), c.env)
  if (!user) return json({ error: 'unauthorized' }, 401)

  const parsed = await readJson(c.req.raw)
  if (!parsed.ok) return parsed.response
  const dealId = validateTarget(parsed.data?.dealId)
  if (!dealId) return json({ error: 'invalid dealId' }, 400)

  try {
    const result = await markClaim(user.id, dealId, c.env)
    return json({ ok: true, ...result, newBadges: badgeInfo(result.newBadges) })
  } catch {
    return json({ error: '操作失败' }, 500)
  }
})

api.post('/user/redeem', async (c) => {
  const cross = rejectCrossOrigin(c.req.raw, new URL(c.req.url))
  if (cross) return cross
  if (!(await allowRequest(c.env, c.req.raw, 'redeem', 30, 60))) return json({ error: '操作太频繁' }, 429)

  const user = await resolveCurrentUser(cookieJar(c), c.env)
  if (!user) return json({ error: 'unauthorized' }, 401)

  const parsed = await readJson(c.req.raw)
  if (!parsed.ok) return parsed.response

  try {
    const result = await redeemBadge(user.id, parsed.data?.badgeId, c.env)
    if (!result.ok) {
      const msg =
        result.reason === 'owned'
          ? '你已经有这枚徽章了'
          : result.reason === 'insufficient'
            ? '积分不够，再签几天吧'
            : '无效的徽章'
      return json({ error: msg }, result.reason === 'invalid' ? 400 : 409)
    }
    return json({ ok: true, points: result.points, badge: result.badge })
  } catch {
    return json({ error: '兑换失败' }, 500)
  }
})

api.get('/user/tickets', async (c) => {
  const user = await resolveCurrentUser(cookieJar(c), c.env)
  if (!user) return json({ error: 'unauthorized' }, 401)
  try {
    return json({ ok: true, items: await listUserFeedbackTickets(user.id, c.env) })
  } catch (e: any) {
    return json({ error: e?.message || 'db error' }, 500)
  }
})

export default api
