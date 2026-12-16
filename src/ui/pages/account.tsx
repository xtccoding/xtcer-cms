/**
 * 账号中心 (/account) + 登录 (/login) + 注册 (/register)。
 */
import type { FC } from 'hono/jsx'
import { SiteShell } from '../Layout'
import { AuthPanel } from '../components'
import type { AccountOverview } from '../../lib/accounts'
import { categoryLabel, type PrivateTicket } from '../../lib/engagement'
import { BADGES, PLAY_MODULES, checkinPoints } from '../../data/gamification'
import { shiftDay, siteDay } from '../../lib/http'

export const AuthPage: FC<{ mode: 'login' | 'register'; next: string }> = ({ mode, next }) => (
  <SiteShell
    active="account"
    title={mode === 'login' ? '登录 - XTcer' : '注册 - XTcer'}
    description="登录或注册 XTcer，参与每日开蛋签到、积分兑换与免费福利收藏。"
    canonicalPath={mode === 'login' ? '/login' : '/register'}
    noIndex={true}
  >
    <div class="container-xt py-12 sm:py-16">
      <AuthPanel mode={mode} next={next} />
    </div>
  </SiteShell>
)

export const AccountPage: FC<{
  overview: AccountOverview
  favoriteDeals: any[]
  claimedDeals: any[]
  tickets?: PrivateTicket[]
}> = ({ overview, favoriteDeals, claimedDeals, tickets = [] }) => {
  const { user } = overview
  const today = siteDay()
  const calendar = Array.from({ length: 14 }, (_, i) => {
    const day = shiftDay(today, i - 13)
    return { day, checked: overview.checkinDays.includes(day) }
  })

  const owned = new Set(overview.badgeIds)
  const autoBadges = BADGES.filter((b) => b.kind === 'auto')
  const shopBadges = BADGES.filter((b) => b.kind === 'shop')
  const nextStreak = overview.checkedInToday
    ? user.streak
    : user.last_checkin === shiftDay(today, -1)
      ? Number(user.streak) + 1
      : 1
  const nextAward = checkinPoints(nextStreak)

  return (
    <SiteShell
      active="account"
      title="个人中心 - XTcer"
      description="签到、积分、徽章墙、收藏与已领福利记录。"
      canonicalPath="/account"
      noIndex={true}
    >
      <div class="container-xt py-8 pb-16 max-w-4xl space-y-5">
        {/* Profile Header */}
        <header class="xt-card p-6 flex flex-wrap items-center gap-4">
          <div class="w-14 h-14 rounded-2xl flex items-center justify-center font-display text-2xl font-bold text-white shrink-0" style="background:linear-gradient(135deg,var(--primary),var(--accent))">
            {user.username.slice(0, 1).toUpperCase()}
          </div>
          <div class="flex-1 min-w-[180px]">
            <h1 class="font-display text-2xl font-bold">{user.username}</h1>
            <p class="text-xs text-[var(--text-muted)] mt-0.5">
              加入于 {siteDay(new Date(user.created_at))} · 零隐私收集（无邮箱/手机号）
            </p>
          </div>
          <button type="button" id="logout-btn" class="xt-btn xt-btn-sm xt-btn-danger">退出登录</button>
        </header>

        {/* Stats Row */}
        <div class="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div class="xt-card p-4">
            <div id="stat-points" class="font-display text-2xl font-bold text-[var(--primary)] tabular-nums">{user.points}</div>
            <div class="text-xs text-[var(--text-muted)] mt-0.5">当前积分</div>
          </div>
          <div class="xt-card p-4">
            <div id="stat-streak" class="font-display text-2xl font-bold text-[var(--green-text)] tabular-nums">{user.streak}</div>
            <div class="text-xs text-[var(--text-muted)] mt-0.5">连续签到（天）</div>
          </div>
          <div class="xt-card p-4">
            <div class="font-display text-2xl font-bold tabular-nums">{overview.checkinDays.length}</div>
            <div class="text-xs text-[var(--text-muted)] mt-0.5">近 60 天签到</div>
          </div>
          <div class="xt-card p-4">
            <div class="font-display text-2xl font-bold tabular-nums">{overview.badgeIds.length} / {BADGES.length}</div>
            <div class="text-xs text-[var(--text-muted)] mt-0.5">解锁徽章</div>
          </div>
        </div>

        {/* Daily Checkin & 14-day Calendar */}
        <div class="grid grid-cols-1 md:grid-cols-12 gap-4">
          <section class="md:col-span-5 xt-card p-5 flex flex-col justify-between" id="checkin">
            <div>
              <div class="flex items-center justify-between mb-2">
                <h2 class="font-display text-lg font-bold">🥚 每日开蛋</h2>
                <span class="tone-pill tone-amber">{overview.checkedInToday ? '今日已完成' : `连签第 ${nextStreak} 天`}</span>
              </div>
              <p class="text-xs text-[var(--text-secondary)] leading-relaxed mb-4">
                每天敲一颗蛋基础 5 分，连签每多 1 天额外 +1 分（上限 12 分）。断签不清零历史积分。
              </p>
            </div>
            <button
              type="button"
              id="account-checkin-btn"
              class={`xt-btn w-full ${overview.checkedInToday ? '' : 'xt-btn-primary'}`}
              disabled={overview.checkedInToday}
            >
              {overview.checkedInToday ? '今天已开蛋 ✓' : `敲开今日蛋 · +${nextAward} 积分`}
            </button>
          </section>

          <section class="md:col-span-7 xt-card p-5" id="calendar">
            <div class="flex items-center justify-between mb-3">
              <h2 class="font-display text-base font-bold">最近 14 天签到日历</h2>
              <span class="text-xs font-mono-xt text-[var(--text-muted)]">{today}</span>
            </div>
            <div class="grid grid-cols-7 gap-2">
              {calendar.map((d) => (
                <div
                  title={d.day}
                  class={`p-2 rounded-[var(--radius-sm)] border text-center ${
                    d.checked
                      ? 'bg-[var(--green-soft)] border-[var(--green-border)] text-[var(--green-text)]'
                      : 'bg-[var(--bg-subtle)] border-[var(--border)] text-[var(--text-muted)]'
                  }`}
                >
                  <div class="text-[11px] font-mono-xt">{d.day.slice(8)}</div>
                  <div class="text-sm leading-tight mt-0.5">{d.checked ? '🥚' : '·'}</div>
                </div>
              ))}
            </div>
          </section>
        </div>

        {/* Badge Wall & Points Shop */}
        <section class="xt-card p-5 space-y-5" id="badges">
          <div class="flex items-center justify-between">
            <h2 class="font-display text-lg font-bold">徽章墙与积分商店</h2>
            <span class="tone-pill tone-muted font-mono-xt">{overview.badgeIds.length} / {BADGES.length}</span>
          </div>

          <div>
            <h3 class="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-2.5">自动成就徽章</h3>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {autoBadges.map((b) => (
                <div class={`p-3 rounded-[var(--radius-sm)] border flex items-center gap-3 ${owned.has(b.id) ? 'bg-[var(--bg-subtle)] border-[var(--green-border)]' : 'bg-[var(--bg-subtle)] border-[var(--border)] opacity-65'}`}>
                  <span class="text-xl">{b.icon}</span>
                  <div class="flex-1 min-w-0">
                    <div class="text-sm font-semibold">{b.name}</div>
                    <div class="text-xs text-[var(--text-muted)]">{b.desc}</div>
                  </div>
                  <span class={`tone-pill ${owned.has(b.id) ? 'tone-green' : 'tone-muted'}`}>
                    {owned.has(b.id) ? '已解锁' : '未达成'}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div>
            <h3 class="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-2.5">积分商店</h3>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {shopBadges.map((b) => (
                <div class={`p-3 rounded-[var(--radius-sm)] border flex items-center gap-3 ${owned.has(b.id) ? 'bg-[var(--bg-subtle)] border-[var(--green-border)]' : 'bg-[var(--bg-subtle)] border-[var(--border)]'}`}>
                  <span class="text-xl">{b.icon}</span>
                  <div class="flex-1 min-w-0">
                    <div class="text-sm font-semibold">{b.name}</div>
                    <div class="text-xs text-[var(--text-muted)]">{b.desc}</div>
                  </div>
                  {owned.has(b.id) ? (
                    <span class="tone-pill tone-green">已拥有</span>
                  ) : (
                    <button
                      type="button"
                      class="xt-btn xt-btn-xs xt-btn-primary redeem-btn"
                      data-redeem={b.id}
                      disabled={user.points < (b.cost || 0)}
                    >
                      {b.cost} 分兑换
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Favorites & Claims */}
        <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
          <section class="xt-card p-5">
            <div class="flex items-center justify-between mb-3">
              <h2 class="font-display text-base font-bold">我的收藏</h2>
              <span class="tone-pill tone-muted font-mono-xt">{favoriteDeals.length}</span>
            </div>
            {favoriteDeals.length === 0 ? (
              <p class="text-xs text-[var(--text-muted)]">在 <a href="/deals" class="text-[var(--primary)] hover:underline">免费福利页</a> 点击收藏即可追踪。</p>
            ) : (
              <ul class="divide-y divide-[var(--border)] text-sm">
                {favoriteDeals.map((d) => (
                  <li class="py-2 flex items-center justify-between gap-2">
                    <div class="min-w-0">
                      <span class="text-xs font-semibold text-[var(--text-muted)] mr-1.5">{d.provider}</span>
                      {d.url ? <a href={d.url} target="_blank" rel="noopener" class="hover:text-[var(--primary)]">{d.product}</a> : <span>{d.product}</span>}
                    </div>
                    <span class="font-mono-xt text-xs text-[var(--green-text)] shrink-0">{d.price}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section class="xt-card p-5">
            <div class="flex items-center justify-between mb-3">
              <h2 class="font-display text-base font-bold">已领取记录</h2>
              <span class="tone-pill tone-muted font-mono-xt">{claimedDeals.length}</span>
            </div>
            {claimedDeals.length === 0 ? (
              <p class="text-xs text-[var(--text-muted)]">领过福利后点一下「标记已领」，方便日后续期核对并拿积分。</p>
            ) : (
              <ul class="divide-y divide-[var(--border)] text-sm">
                {claimedDeals.map((d) => (
                  <li class="py-2 flex items-center justify-between gap-2">
                    <div class="min-w-0">
                      <span class="text-xs font-semibold text-[var(--text-muted)] mr-1.5">{d.provider}</span>
                      {d.url ? <a href={d.url} target="_blank" rel="noopener" class="hover:text-[var(--primary)]">{d.product}</a> : <span>{d.product}</span>}
                    </div>
                    <span class="font-mono-xt text-xs text-[var(--text-muted)] shrink-0">{d.price}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        {/* Private Feedback & Admin Replies (Zero-XSS Plain Text) */}
        <section class="xt-card p-5 space-y-3" id="tickets">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 class="font-display text-base font-bold">我的反馈与站长回复</h2>
              <p class="text-xs text-[var(--text-muted)]">仅你本人与站长可见的私密纯文本工单记录</p>
            </div>
            <span class="tone-pill tone-muted font-mono-xt">{tickets.length}</span>
          </div>
          {tickets.length === 0 ? (
            <p class="text-xs text-[var(--text-muted)]">
              暂无反馈记录。点击页面右下角「反馈」按钮或前往 <a href="/contact" class="text-[var(--primary)] hover:underline">联系我们</a> 提交后会自动关联到此处。
            </p>
          ) : (
            <div class="divide-y divide-[var(--border)]">
              {tickets.map((t) => (
                <div class="py-3.5 space-y-2">
                  <div class="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div class="flex flex-wrap items-center gap-1.5">
                      <span class="tone-pill tone-blue">{categoryLabel(t.category)}</span>
                      {t.ticket_code && (
                        <code class="font-mono-xt text-[11px] px-1.5 py-0.5 rounded bg-[var(--bg-subtle)] border border-[var(--border)]">
                          {t.ticket_code}
                        </code>
                      )}
                      {t.path && <span class="font-mono-xt text-[var(--text-muted)]">{t.path}</span>}
                    </div>
                    <span class={`tone-pill ${t.status === 'replied' ? 'tone-green' : t.status === 'closed' ? 'tone-muted' : 'tone-amber'}`}>
                      {t.status === 'replied' ? '站长已回复' : t.status === 'closed' ? '已关闭' : '待回复'}
                    </span>
                  </div>

                  <div class="fb-msg fb-msg-user">{t.message}</div>

                  {t.messages.map((m) => (
                    <div class={`fb-msg ${m.sender === 'admin' ? 'fb-msg-admin' : 'fb-msg-user'}`}>
                      <div class="text-[11px] font-semibold mb-0.5 text-[var(--primary)]">
                        {m.sender === 'admin' ? 'XTcer 站长' : '你的追问'}
                      </div>
                      <div>{m.body}</div>
                    </div>
                  ))}

                  {t.status !== 'closed' && (
                    <form class="acct-ticket-reply-form flex gap-2 pt-1" data-ticket-id={t.id}>
                      <input
                        type="text"
                        name="reply"
                        class="xt-input flex-1"
                        maxlength={500}
                        placeholder="继续纯文本追问或回复站长…"
                        required
                      />
                      <button type="submit" class="xt-btn xt-btn-xs xt-btn-primary shrink-0">发送</button>
                    </form>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Play modules */}
        <section class="xt-card p-5">
          <h2 class="font-display text-base font-bold mb-3">更多玩法</h2>
          <div class="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            {PLAY_MODULES.map((m) => (
              <div class={`p-3 rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--bg-subtle)] flex items-center justify-between gap-2 ${m.status === 'planned' ? 'opacity-65' : ''}`}>
                <div class="min-w-0">
                  <div class="text-sm font-semibold">{m.icon} {m.name}</div>
                  <div class="text-xs text-[var(--text-muted)]">{m.desc}</div>
                </div>
                {m.status === 'live' && m.href ? (
                  <a href={m.href} class="text-xs text-[var(--primary)] font-medium shrink-0">进入 →</a>
                ) : (
                  <span class="tone-pill tone-muted shrink-0">筹备中</span>
                )}
              </div>
            ))}
          </div>
        </section>
      </div>
    </SiteShell>
  )
}
