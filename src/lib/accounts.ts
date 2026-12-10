/**
 * 用户体系 D1 数据访问层（显式传 env，严格类型，参数化防 SQL 注入）。
 */
import type { CookieJar, Env } from '../types'
import {
  BADGES,
  CLAIM_POINTS,
  checkinPoints,
  BADGE_MAP,
  isBadgeId,
  type BadgeDef,
} from '../data/gamification'
import { USER_COOKIE, randomHex, sha256Hex, SESSION_MAX_AGE } from './auth'
import { getD1, nowIso } from './db'
import { previousDay, siteDay } from './http'

export interface PublicUser {
  id: string
  username: string
  points: number
  streak: number
  last_checkin: string | null
  created_at: string
}

interface UserRow extends PublicUser {
  password_hash: string
  password_salt: string
}

export function toPublicUser(row: UserRow | any): PublicUser {
  return {
    id: String(row.id),
    username: String(row.username),
    points: Number(row.points ?? 0),
    streak: Number(row.streak ?? 0),
    last_checkin: row.last_checkin ?? null,
    created_at: String(row.created_at),
  }
}

export async function getUserByUsername(username: string, env?: Env): Promise<UserRow | null> {
  const row = await getD1(env)
    .prepare('SELECT * FROM users WHERE username_lower = ?')
    .bind(username.trim().toLowerCase())
    .first<UserRow>()
  return row ?? null
}

export async function getUserById(id: string, env?: Env): Promise<PublicUser | null> {
  const row = await getD1(env).prepare('SELECT * FROM users WHERE id = ?').bind(id).first()
  return row ? toPublicUser(row) : null
}

export async function createUser(
  input: { username: string; passwordHash: string; passwordSalt: string },
  env?: Env,
): Promise<PublicUser | null> {
  const id = crypto.randomUUID()
  const createdAt = nowIso()
  try {
    await getD1(env)
      .prepare(
        `INSERT INTO users (id, username, username_lower, password_hash, password_salt, points, streak, last_checkin, created_at)
         VALUES (?, ?, ?, ?, ?, 0, 0, NULL, ?)`,
      )
      .bind(
        id,
        input.username,
        input.username.toLowerCase(),
        input.passwordHash,
        input.passwordSalt,
        createdAt,
      )
      .run()
  } catch (err: any) {
    if (/UNIQUE|constraint/i.test(String(err?.message || ''))) return null
    throw err
  }
  return { id, username: input.username, points: 0, streak: 0, last_checkin: null, created_at: createdAt }
}

export async function createSession(userId: string, env?: Env): Promise<string> {
  const token = randomHex(32)
  const tokenHash = await sha256Hex(token)
  const createdAt = nowIso()
  const expiresAt = new Date(Date.now() + SESSION_MAX_AGE * 1000).toISOString()
  await getD1(env)
    .prepare('INSERT INTO user_sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)')
    .bind(tokenHash, userId, createdAt, expiresAt)
    .run()
  return token
}

export async function deleteSession(token: string, env?: Env): Promise<void> {
  if (!token) return
  const tokenHash = await sha256Hex(token)
  await getD1(env).prepare('DELETE FROM user_sessions WHERE token_hash = ?').bind(tokenHash).run()
}

export async function getSessionUser(token: string, env?: Env): Promise<PublicUser | null> {
  if (!token || token.length > 128) return null
  const tokenHash = await sha256Hex(token)
  const row = await getD1(env)
    .prepare(
      `SELECT u.* FROM user_sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ? AND s.expires_at > ?`,
    )
    .bind(tokenHash, nowIso())
    .first()
  return row ? toPublicUser(row) : null
}

export async function resolveCurrentUser(cookies: CookieJar, env?: Env): Promise<PublicUser | null> {
  const token = cookies.get(USER_COOKIE)
  if (!token) return null
  try {
    return await getSessionUser(token, env)
  } catch {
    return null
  }
}

export async function rotateSession(cookies: CookieJar, userId: string, env?: Env): Promise<void> {
  const existing = cookies.get(USER_COOKIE)
  if (existing) {
    try {
      await deleteSession(existing, env)
    } catch {
      // ignore
    }
  }
  const token = await createSession(userId, env)
  cookies.set(USER_COOKIE, token, SESSION_MAX_AGE)
}

export async function clearUserCookie(cookies: CookieJar, env?: Env): Promise<void> {
  const token = cookies.get(USER_COOKIE)
  if (token) {
    try {
      await deleteSession(token, env)
    } catch {
      // ignore
    }
  }
  cookies.delete(USER_COOKIE)
}

export async function listCheckinDays(userId: string, limit = 30, env?: Env): Promise<string[]> {
  const res = await getD1(env)
    .prepare('SELECT day FROM user_checkins WHERE user_id = ? ORDER BY day DESC LIMIT ?')
    .bind(userId, limit)
    .all<{ day: string }>()
  return (res.results || []).map((r) => String(r.day))
}

export async function countCheckins(userId: string, env?: Env): Promise<number> {
  const row = await getD1(env)
    .prepare('SELECT COUNT(*) AS n FROM user_checkins WHERE user_id = ?')
    .bind(userId)
    .first<{ n: number }>()
  return Number(row?.n ?? 0)
}

export async function performCheckin(
  userId: string,
  env?: Env,
): Promise<
  | { already: true }
  | { already: false; awarded: number; streak: number; points: number; newBadges: string[] }
> {
  const day = siteDay()
  const user = await getUserById(userId, env)
  if (!user) throw new Error('user not found')

  const streak = user.last_checkin === previousDay(day) ? Number(user.streak) + 1 : 1
  const awarded = checkinPoints(streak)

  const res = await getD1(env)
    .prepare('INSERT OR IGNORE INTO user_checkins (user_id, day, points, streak, created_at) VALUES (?, ?, ?, ?, ?)')
    .bind(userId, day, awarded, streak, nowIso())
    .run()

  if (Number(res.meta?.changes ?? 0) === 0) return { already: true }

  await getD1(env)
    .prepare('UPDATE users SET points = points + ?, streak = ?, last_checkin = ? WHERE id = ?')
    .bind(awarded, streak, day, userId)
    .run()

  const newBadges = await grantAutoBadges(userId, env)
  const fresh = await getUserById(userId, env)
  return { already: false, awarded, streak, points: Number(fresh?.points ?? 0), newBadges }
}

export async function listFavoriteIds(userId: string, env?: Env): Promise<string[]> {
  const res = await getD1(env)
    .prepare('SELECT deal_id FROM user_favorites WHERE user_id = ? ORDER BY created_at DESC LIMIT 200')
    .bind(userId)
    .all<{ deal_id: string }>()
  return (res.results || []).map((r) => String(r.deal_id))
}

export async function countFavorites(userId: string, env?: Env): Promise<number> {
  const row = await getD1(env)
    .prepare('SELECT COUNT(*) AS n FROM user_favorites WHERE user_id = ?')
    .bind(userId)
    .first<{ n: number }>()
  return Number(row?.n ?? 0)
}

export async function setFavorite(
  userId: string,
  dealId: string,
  favorited: boolean,
  env?: Env,
): Promise<void> {
  if (favorited) {
    await getD1(env)
      .prepare('INSERT OR IGNORE INTO user_favorites (user_id, deal_id, created_at) VALUES (?, ?, ?)')
      .bind(userId, dealId, nowIso())
      .run()
  } else {
    await getD1(env)
      .prepare('DELETE FROM user_favorites WHERE user_id = ? AND deal_id = ?')
      .bind(userId, dealId)
      .run()
  }
}

export async function listClaimIds(userId: string, env?: Env): Promise<string[]> {
  const res = await getD1(env)
    .prepare('SELECT deal_id FROM user_claims WHERE user_id = ? ORDER BY created_at DESC LIMIT 200')
    .bind(userId)
    .all<{ deal_id: string }>()
  return (res.results || []).map((r) => String(r.deal_id))
}

export async function countClaims(userId: string, env?: Env): Promise<number> {
  const row = await getD1(env)
    .prepare('SELECT COUNT(*) AS n FROM user_claims WHERE user_id = ?')
    .bind(userId)
    .first<{ n: number }>()
  return Number(row?.n ?? 0)
}

export async function markClaim(
  userId: string,
  dealId: string,
  env?: Env,
): Promise<{ claimed: boolean; awarded: number; points: number; newBadges: string[] }> {
  const res = await getD1(env)
    .prepare('INSERT OR IGNORE INTO user_claims (user_id, deal_id, created_at) VALUES (?, ?, ?)')
    .bind(userId, dealId, nowIso())
    .run()

  if (Number(res.meta?.changes ?? 0) === 0) {
    const user = await getUserById(userId, env)
    return { claimed: false, awarded: 0, points: Number(user?.points ?? 0), newBadges: [] }
  }

  await getD1(env)
    .prepare('UPDATE users SET points = points + ? WHERE id = ?')
    .bind(CLAIM_POINTS, userId)
    .run()
  const newBadges = await grantAutoBadges(userId, env)
  const user = await getUserById(userId, env)
  return { claimed: true, awarded: CLAIM_POINTS, points: Number(user?.points ?? 0), newBadges }
}

export async function listBadgeIds(userId: string, env?: Env): Promise<string[]> {
  const res = await getD1(env)
    .prepare('SELECT badge_id FROM user_badges WHERE user_id = ? ORDER BY created_at ASC')
    .bind(userId)
    .all<{ badge_id: string }>()
  return (res.results || [])
    .map((r) => String(r.badge_id))
    .filter((id: string) => !!BADGE_MAP[id])
}

async function addBadge(userId: string, badgeId: string, source: 'auto' | 'shop', env?: Env): Promise<boolean> {
  const res = await getD1(env)
    .prepare('INSERT OR IGNORE INTO user_badges (user_id, badge_id, source, created_at) VALUES (?, ?, ?, ?)')
    .bind(userId, badgeId, source, nowIso())
    .run()
  return Number(res.meta?.changes ?? 0) > 0
}

export async function grantAutoBadges(userId: string, env?: Env): Promise<string[]> {
  const user = await getUserById(userId, env)
  if (!user) return []

  const [checkinCount, favoriteCount, claimCount, owned] = await Promise.all([
    countCheckins(userId, env),
    countFavorites(userId, env),
    countClaims(userId, env),
    listBadgeIds(userId, env),
  ])
  const ownedSet = new Set(owned)

  const earned: string[] = []
  for (const badge of BADGES) {
    if (badge.kind !== 'auto' || !badge.rule || ownedSet.has(badge.id)) continue
    const hit =
      (badge.rule === 'first_checkin' && checkinCount >= 1) ||
      (badge.rule === 'streak_3' && Number(user.streak) >= 3) ||
      (badge.rule === 'streak_7' && Number(user.streak) >= 7) ||
      (badge.rule === 'favorites_5' && favoriteCount >= 5) ||
      (badge.rule === 'claims_3' && claimCount >= 3) ||
      (badge.rule === 'points_100' && Number(user.points) >= 100)
    if (hit && (await addBadge(userId, badge.id, 'auto', env))) earned.push(badge.id)
  }
  return earned
}

export async function redeemBadge(
  userId: string,
  badgeId: string,
  env?: Env,
): Promise<
  | { ok: true; points: number; badge: BadgeDef }
  | { ok: false; reason: 'invalid' | 'owned' | 'insufficient' }
> {
  if (!isBadgeId(badgeId)) return { ok: false, reason: 'invalid' }
  const badge = BADGE_MAP[badgeId]
  if (badge.kind !== 'shop' || !badge.cost) return { ok: false, reason: 'invalid' }

  const owned = await listBadgeIds(userId, env)
  if (owned.includes(badgeId)) return { ok: false, reason: 'owned' }

  const res = await getD1(env)
    .prepare('UPDATE users SET points = points - ? WHERE id = ? AND points >= ?')
    .bind(badge.cost, userId, badge.cost)
    .run()
  if (Number(res.meta?.changes ?? 0) === 0) return { ok: false, reason: 'insufficient' }

  await addBadge(userId, badgeId, 'shop', env)
  const user = await getUserById(userId, env)
  return { ok: true, points: Number(user?.points ?? 0), badge }
}

export interface AccountOverview {
  user: PublicUser
  checkedInToday: boolean
  checkinDays: string[]
  favoriteIds: string[]
  claimIds: string[]
  badgeIds: string[]
}

export async function getAccountOverview(user: PublicUser, env?: Env): Promise<AccountOverview> {
  const [checkinDays, favoriteIds, claimIds, badgeIds] = await Promise.all([
    listCheckinDays(user.id, 60, env),
    listFavoriteIds(user.id, env),
    listClaimIds(user.id, env),
    listBadgeIds(user.id, env),
  ])
  const today = siteDay()
  return {
    user,
    checkedInToday: checkinDays.includes(today),
    checkinDays,
    favoriteIds,
    claimIds,
    badgeIds,
  }
}
