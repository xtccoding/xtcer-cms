/**
 * XTcer v2 首页：Precision Editorial + Live Signal Command Deck。
 *
 * 设计亮点：
 *  1. Live Signal Ticker：顶栏下方极细实时播报带，第一时间透出最新高优情报
 *  2. Asymmetric Command Hero：左侧标题 + 内联快速检索条 + 热搜直达 + 4 格实时指标；
 *     右侧「今日头牌免费福利」直领卡 + 紧凑「每日开蛋签到」互动条（首屏即见真实干货）
 *  3. 零延迟内联筛选：首页免费福利支持「全部 / 完全免费 / 免费额度 / 限时试用」瞬时切换；
 *     实时情报流支持按频道（全部 / AI / 安全 / GitHub / 优惠 / 工具）瞬时过滤，零额外 D1 读取
 *  4. 8+4 杂志分栏：左侧情报信号流 + 右侧热门标签云（来自单行物化快照）+ 6 大垂直专题雷达
 *  5. 非对称深度文章区 + 精选开发者导航 + 底部订阅与快捷操作条
 */
import type { FC } from 'hono/jsx'
import { SiteShell } from '../Layout'
import { DealCard, FeedWireRow, PostCard, type FeedCardItem, type PostCardItem } from '../components'
import { catLabel } from '../../lib/deal-categories'
import { FEED_TYPES, SITE_URL, TOPIC_LIST, feedTypeLabel, feedTypeTone, formatDate, tagSlug } from '../../lib/content'
import type { LinkRow } from '../../lib/schema'

export interface HomePageProps {
  posts: PostCardItem[]
  postCount: number
  feedCount: number
  recentFeeds: FeedCardItem[]
  todayFreebies: any[]
  spotlightDeal?: any | null
  spotlightQuick?: any[]
  freebieTotal: number
  fullFreeCount: number
  quotaFreeCount: number
  trialFreeCount: number
  topTags?: Array<{ tag: string; count: number }>
  totalTagCount?: number
  links: LinkRow[]
  banner?: {
    title_line1?: string
    title_line2?: string
    tagline_en?: string
    tagline_cn?: string
  } | null
  degraded?: boolean
}

const HOT_QUERIES = ['免费 VPS', 'AI 额度', 'Cloudflare', 'CVE', 'GitHub']

const TOPIC_ACCENT: Record<string, string> = {
  ai: 'var(--accent)',
  security: 'var(--red)',
  deals: 'var(--green)',
  github: 'var(--primary)',
  crypto: 'var(--orange)',
  tools: 'var(--cyan)',
}

export const HomePage: FC<HomePageProps> = ({
  posts,
  postCount,
  feedCount,
  recentFeeds,
  todayFreebies,
  spotlightDeal,
  spotlightQuick = [],
  freebieTotal,
  fullFreeCount,
  quotaFreeCount,
  trialFreeCount,
  topTags = [],
  totalTagCount = 0,
  links,
  banner,
  degraded = false,
}) => {
  const linkCategories = [...new Set((links || []).map((l) => l.category || '默认'))]
  const [featuredPost, ...otherPosts] = posts

  // 顶栏实时播报：优先挑高危/关键情报，否则取最新一条
  const tickerFeed = recentFeeds.find((f) => f.priority === 'critical') || recentFeeds[0] || null

  // 统计当前首页 16 条最新情报中实际出现的频道，只展示有内容的快速筛选 Tab
  const presentFeedTypes = FEED_TYPES.filter((t) => recentFeeds.some((f) => f.feed_type === t.key))

  const schema = {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name: 'XTcer',
    alternateName: '技术探索者',
    url: SITE_URL,
    description: '前沿 AI 情报、安全漏洞预警、开发者免费云服务资源与深度技术文章。',
    potentialAction: {
      '@type': 'SearchAction',
      target: `${SITE_URL}/api/search?q={search_term_string}`,
      'query-input': 'required name=search_term_string',
    },
  }

  return (
    <SiteShell
      active="home"
      title="XTcer · 技术探索者 — 前沿情报 · 免费云资源 · 深度文章"
      description="XTcer 专注前沿技术洞察：0 元云服务器与免费 AI 额度、实时安全漏洞与 AI 情报流、原创深度技术文章。全栈 Cloudflare Edge 驱动。"
      canonicalPath="/"
      schema={schema}
      degraded={degraded}
    >
      {/* Live Signal Ticker Ribbon */}
      {tickerFeed && (
        <div class="xt-ticker">
          <div class="container-xt flex items-center justify-between gap-3 h-9 text-xs">
            <a
              href={tickerFeed.url || '/feeds'}
              target={tickerFeed.url ? '_blank' : undefined}
              rel={tickerFeed.url ? 'noopener noreferrer' : undefined}
              class="flex items-center gap-2 min-w-0 flex-1 group"
            >
              <span class="inline-flex items-center gap-1.5 font-mono-xt font-semibold uppercase tracking-wider shrink-0 text-[11px] text-[var(--green-text)]">
                <span class={`w-1.5 h-1.5 rounded-full pulse-dot ${tickerFeed.priority === 'critical' ? 'bg-[var(--red)]' : 'bg-[var(--green)]'}`} />
                LIVE
              </span>
              <span class={`tone-pill tone-${feedTypeTone(tickerFeed.feed_type)} hidden sm:inline-flex shrink-0`}>
                {feedTypeLabel(tickerFeed.feed_type)}
              </span>
              <span class="truncate text-[var(--text-secondary)] group-hover:text-[var(--text)] transition-colors">
                {tickerFeed.title}
              </span>
              <time class="hidden md:inline font-mono-xt text-[var(--text-muted)] shrink-0">
                {formatDate(tickerFeed.published_at || tickerFeed.created_at, 'short')}
              </time>
            </a>
            <div class="hidden lg:flex items-center gap-3 shrink-0 font-mono-xt text-[11px] text-[var(--text-muted)]">
              {totalTagCount > 0 && <span>{totalTagCount} 标签</span>}
              <span>·</span>
              <a href="/feeds" class="text-[var(--primary)] hover:underline">
                全部情报 →
              </a>
            </div>
          </div>
        </div>
      )}

      {/* Above-the-Fold Asymmetric Command Hero */}
      <section class="pt-7 pb-10 md:pt-10 md:pb-12 border-b border-[var(--border)]">
        <div class="container-xt">
          <div class="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
            {/* Left 7 Cols: Editorial Core + Instant Search Bar + KPI Strip */}
            <div class="lg:col-span-7 xt-card xt-hero-card p-6 md:p-8 flex flex-col justify-between relative overflow-hidden">
              <div class="relative z-10">
                <div class="flex flex-wrap items-center gap-2 mb-5">
                  <span class="inline-flex items-center gap-2 px-3 py-1 rounded-full border border-[var(--border)] bg-[var(--bg-subtle)] text-xs text-[var(--text-secondary)]">
                    <span class="w-2 h-2 rounded-full bg-[var(--cyan)] pulse-dot" />
                    <span class="font-mono-xt">{banner?.tagline_en || 'eXploring Tech'}</span>
                    <span class="opacity-40">·</span>
                    <span>{banner?.tagline_cn || '技术探索者'}</span>
                  </span>
                  <span class="hidden sm:inline-flex items-center px-2.5 py-1 rounded-full border border-[var(--border)] text-[11px] font-mono-xt text-[var(--text-muted)]">
                    零追踪 · Edge SSR
                  </span>
                </div>

                <h1 class="font-display text-3xl sm:text-4xl md:text-[2.65rem] font-bold tracking-tight leading-[1.12] text-[var(--text)] mb-3.5">
                  {banner?.title_line1 || '探索前沿情报'}
                  <span class="text-[var(--primary)]"> · </span>
                  <span style="background:linear-gradient(110deg,var(--primary) 0%,var(--accent) 100%);-webkit-background-clip:text;-webkit-text-fill-color:transparent">
                    {banner?.title_line2 || '免费资源领先领'}
                  </span>
                </h1>

                <p class="text-sm sm:text-[0.95rem] text-[var(--text-secondary)] leading-relaxed max-w-2xl mb-5">
                  精选 0 元云服务器、免费 AI Token 与开发者试用额度，实时聚合安全漏洞、GitHub 开源热榜与深度工程实践。
                </p>

                {/* Inline Command Search Launcher */}
                <button type="button" class="xt-hero-search mb-3" data-open-search>
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="text-[var(--primary)] shrink-0">
                    <circle cx="11" cy="11" r="8" />
                    <line x1="21" y1="21" x2="16.65" y2="16.65" />
                  </svg>
                  <span class="flex-1 text-left truncate text-[var(--text-muted)]">
                    搜索 {freebieTotal} 个免费福利、{feedCount} 条实时情报、{postCount} 篇深度文章…
                  </span>
                  <kbd class="xt-kbd">⌘K</kbd>
                </button>

                {/* Quick Hot-Search Pills */}
                <div class="flex flex-wrap items-center gap-1.5 mb-6">
                  <span class="text-[11px] text-[var(--text-muted)] mr-1">热搜:</span>
                  {HOT_QUERIES.map((q) => (
                    <button
                      type="button"
                      class="px-2.5 py-0.5 rounded-full text-[11px] bg-[var(--bg-subtle)] border border-[var(--border)] text-[var(--text-secondary)] hover:border-[var(--primary)] hover:text-[var(--primary)] transition-colors cursor-pointer"
                      data-open-search
                      data-search-query={q}
                    >
                      {q}
                    </button>
                  ))}
                </div>

                <div class="flex flex-wrap items-center gap-2.5 mb-6">
                  <a href="/deals" class="xt-btn xt-btn-primary">
                    浏览全部 {freebieTotal} 个免费福利 →
                  </a>
                  <a href="/feeds" class="xt-btn">
                    进入情报雷达
                  </a>
                  <a href="/posts" class="xt-btn xt-btn-ghost">
                    深度文章 ({postCount})
                  </a>
                </div>
              </div>

              {/* 4-Tile Live KPI Strip */}
              <div class="relative z-10 grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-5 border-t border-[var(--border)]">
                <a href="/deals?f=full" class="xt-kpi-tile hover:border-[var(--green-border)]">
                  <div class="font-display text-xl font-bold text-[var(--green-text)] tabular-nums">{fullFreeCount}</div>
                  <div class="text-xs text-[var(--text-muted)] mt-0.5">完全免费</div>
                </a>
                <a href="/deals?f=quota" class="xt-kpi-tile hover:border-[var(--primary)]">
                  <div class="font-display text-xl font-bold text-[var(--primary)] tabular-nums">{quotaFreeCount}</div>
                  <div class="text-xs text-[var(--text-muted)] mt-0.5">免费额度</div>
                </a>
                <a href="/deals?f=trial" class="xt-kpi-tile hover:border-[var(--orange-border)]">
                  <div class="font-display text-xl font-bold text-[var(--orange-text)] tabular-nums">{trialFreeCount}</div>
                  <div class="text-xs text-[var(--text-muted)] mt-0.5">限时试用</div>
                </a>
                <a href="/feeds" class="xt-kpi-tile hover:border-[var(--border-strong)]">
                  <div class="font-display text-xl font-bold text-[var(--text)] tabular-nums">{feedCount}</div>
                  <div class="text-xs text-[var(--text-muted)] mt-0.5">实时情报</div>
                </a>
              </div>
            </div>

            {/* Right 5 Cols: Instant Value Spotlight + Quick Picks + Compact Daily Egg Check-in */}
            <div class="lg:col-span-5 flex flex-col gap-4">
              {/* Top Card: Today's #1 Spotlight Freebie + 2 Quick Picks */}
              {spotlightDeal ? (
                <div class="xt-card xt-spotlight-card p-5 flex-1 flex flex-col justify-between gap-4">
                  <div>
                    <div class="flex items-center justify-between gap-2 mb-3">
                      <span class="tone-pill tone-green">今日编辑严选 · ¥0</span>
                      <span class="text-[11px] font-mono-xt text-[var(--text-muted)]">
                        {catLabel(spotlightDeal.category)}
                      </span>
                    </div>
                    <div class="flex items-start justify-between gap-3 mb-2">
                      <div class="min-w-0">
                        <div class="text-xs font-mono-xt text-[var(--primary)] mb-0.5">{spotlightDeal.provider}</div>
                        <h2 class="font-display text-xl font-bold text-[var(--text)] leading-snug">
                          {spotlightDeal.product}
                        </h2>
                      </div>
                      <span class="font-display text-2xl font-bold text-[var(--green-text)] shrink-0">¥0</span>
                    </div>
                    {(spotlightDeal.config || spotlightDeal.notes) && (
                      <p class="text-xs text-[var(--text-secondary)] leading-relaxed line-clamp-2 mb-3">
                        {spotlightDeal.config || spotlightDeal.notes}
                      </p>
                    )}
                    <div class="flex flex-wrap items-center gap-1.5 mb-3">
                      {spotlightDeal.freebie?.label && (
                        <span class="tone-pill tone-green">{spotlightDeal.freebie.label}</span>
                      )}
                      {spotlightDeal.freebie?.noCard && (
                        <span class="tone-pill tone-blue">无需绑卡</span>
                      )}
                      {spotlightDeal.region && (
                        <span class="tone-pill tone-muted">{spotlightDeal.region}</span>
                      )}
                    </div>
                    {spotlightDeal.url && (
                      <a
                        href={spotlightDeal.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        class="xt-btn xt-btn-primary xt-btn-sm w-full"
                      >
                        立即免费领取 ↗
                      </a>
                    )}
                  </div>

                  {/* Quick-Pick Runners-Up (eliminates dead space & adds instant value) */}
                  {spotlightQuick.length > 0 && (
                    <div class="pt-3 border-t border-[var(--border)] space-y-1.5">
                      <div class="text-[10px] font-mono-xt uppercase tracking-wider text-[var(--text-muted)] mb-1">
                        同场热门 ¥0 直达
                      </div>
                      {spotlightQuick.map((item) => (
                        <a
                          href={item.url || '/deals'}
                          target={item.url ? '_blank' : undefined}
                          rel={item.url ? 'noopener noreferrer' : undefined}
                          class="flex items-center justify-between gap-2 px-2.5 py-2 rounded-[var(--radius-sm)] bg-[var(--bg-subtle)] border border-[var(--border)] hover:border-[var(--primary)] transition-colors group"
                        >
                          <div class="min-w-0">
                            <div class="text-xs font-semibold text-[var(--text)] group-hover:text-[var(--primary)] truncate">
                              {item.provider} · {item.product}
                            </div>
                            {item.config && (
                              <div class="text-[11px] text-[var(--text-muted)] truncate">{item.config}</div>
                            )}
                          </div>
                          <span class="tone-pill tone-green shrink-0">¥0 ↗</span>
                        </a>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                <div class="xt-card p-5 flex-1 flex flex-col justify-between gap-4">
                  <div>
                    <div class="flex items-center justify-between gap-2 mb-3">
                      <span class="tone-pill tone-blue">垂直专题雷达</span>
                      <span class="text-[11px] font-mono-xt text-[var(--text-muted)]">6 个核心频道</span>
                    </div>
                    <h2 class="font-display text-lg font-bold mb-1">全天候追踪前沿技术信号</h2>
                    <p class="text-xs text-[var(--text-secondary)] mb-4">覆盖 AI 模型发布、安全 CVE 预警、开源趋势与开发者云端免费额度。</p>
                    <div class="grid grid-cols-2 gap-2">
                      {TOPIC_LIST.map((t) => (
                        <a
                          href={`/topics/${t.slug}`}
                          class="p-2.5 rounded-[var(--radius-sm)] bg-[var(--bg-subtle)] border border-[var(--border)] hover:border-[var(--primary)] transition-colors flex items-center gap-2 text-xs font-medium"
                        >
                          <span class="w-2 h-2 rounded-full shrink-0" style={`background:${TOPIC_ACCENT[t.slug] || 'var(--primary)'}`} />
                          <span class="truncate">{t.shortLabel}</span>
                        </a>
                      ))}
                    </div>
                  </div>
                  <div class="pt-3 border-t border-[var(--border)] flex items-center justify-between gap-2">
                    <a href="/deals" class="xt-btn xt-btn-sm">免费福利</a>
                    <a href="/feeds" class="xt-btn xt-btn-primary xt-btn-sm">进入情报流 →</a>
                  </div>
                </div>
              )}

              {/* Bottom Card: Sleek Compact Daily Egg Check-in */}
              <div class="xt-card p-4.5 flex flex-col justify-between gap-3" id="egg-widget">
                <div class="flex items-center gap-3.5">
                  <button
                    type="button"
                    id="egg-btn"
                    class="w-13 h-13 rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-subtle)] hover:border-[var(--primary)] hover:scale-105 transition-all flex items-center justify-center text-2xl cursor-pointer shrink-0"
                    aria-label="敲开今日蛋"
                    title="点击签到开蛋"
                  >
                    <span id="egg-emoji">🥚</span>
                  </button>
                  <div class="min-w-0 flex-1">
                    <div class="flex items-center gap-2 mb-0.5">
                      <h2 class="font-display text-[0.98rem] font-bold text-[var(--text)] truncate" id="egg-title">
                        每日开蛋签到
                      </h2>
                      <span class="tone-pill tone-amber shrink-0">+5~12 分</span>
                    </div>
                    <p class="text-xs text-[var(--text-secondary)] line-clamp-2 leading-relaxed" id="egg-sub">
                      登录敲蛋攒积分，连签叠加奖励并解锁收藏清单与站内徽章。
                    </p>
                  </div>
                </div>

                <div class="pt-3 border-t border-[var(--border)] flex items-center justify-between gap-2 text-xs">
                  <div class="flex items-center gap-3.5 font-mono-xt text-[var(--text-muted)]">
                    <span>积分 <strong id="egg-points" class="text-[var(--text)]">—</strong></span>
                    <span>连签 <strong id="egg-streak" class="text-[var(--green-text)]">—</strong> 天</span>
                  </div>
                  <a href="/account" class="text-[var(--primary)] font-medium hover:underline">个人中心 &amp; 徽章 →</a>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Section 1: Today's Freebies with Instant Client-Side Filter Tabs */}
      {todayFreebies.length > 0 && (
        <section class="py-10 border-b border-[var(--border)]">
          <div class="container-xt">
            <div class="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-5">
              <div>
                <div class="text-xs font-mono-xt uppercase tracking-wider text-[var(--green-text)] mb-1">
                  FREEBIES · ¥0 FIRST
                </div>
                <h2 class="font-display text-2xl font-bold tracking-tight">今天能领的免费福利</h2>
              </div>

              <div class="flex flex-wrap items-center gap-2">
                <div class="inline-flex items-center gap-1 p-1 rounded-[var(--radius-sm)] bg-[var(--bg-subtle)] border border-[var(--border)]" role="tablist" aria-label="福利类型筛选">
                  <button type="button" class="home-filter-tab active" data-home-free-filter="all">
                    精选 ({todayFreebies.length})
                  </button>
                  <button type="button" class="home-filter-tab" data-home-free-filter="full">
                    完全免费
                  </button>
                  <button type="button" class="home-filter-tab" data-home-free-filter="quota">
                    免费额度
                  </button>
                  <button type="button" class="home-filter-tab" data-home-free-filter="trial">
                    限时试用
                  </button>
                </div>
                <a href="/deals" class="xt-btn xt-btn-sm">
                  全部 {freebieTotal} 个 →
                </a>
              </div>
            </div>

            <div class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4" id="home-freebies-grid">
              {todayFreebies.map((deal) => (
                <div data-free-kind={deal.freebie.kind} class="h-full">
                  <DealCard
                    deal={deal}
                    freebie={deal.freebie}
                    categoryLabel={catLabel(deal.category)}
                    likeCount={0}
                    likesEnabled={false}
                    userActions={true}
                  />
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* Section 2: Magazine 8+4 Split — Live Alpha Signal Wire + Trending Tags & Vertical Radars */}
      {(recentFeeds.length > 0 || topTags.length > 0) && (
        <section class="py-10 border-b border-[var(--border)]">
          <div class="container-xt">
            <div class="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              {/* Left 8 Cols: Live Alpha Wire with Instant Channel Filter */}
              <div class="lg:col-span-8">
                <div class="flex flex-col sm:flex-row sm:items-end justify-between gap-3 mb-4">
                  <div>
                    <div class="text-xs font-mono-xt uppercase tracking-wider text-[var(--primary)] mb-1">
                      ALPHA WIRE · LIVE RADAR
                    </div>
                    <h2 class="font-display text-2xl font-bold tracking-tight">前沿情报流</h2>
                  </div>
                  <a href="/feeds" class="xt-btn xt-btn-sm">查看全部 {feedCount} 条 →</a>
                </div>

                {presentFeedTypes.length > 1 && (
                  <div class="flex flex-wrap items-center gap-1.5 mb-3.5" role="tablist" aria-label="情报频道筛选">
                    <button type="button" class="home-filter-tab active" data-home-feed-filter="all">
                      全部最新
                    </button>
                    {presentFeedTypes.map((t) => (
                      <button type="button" class="home-filter-tab" data-home-feed-filter={t.key}>
                        {t.label}
                      </button>
                    ))}
                  </div>
                )}

                <div class="xt-card overflow-hidden" id="home-feeds-list">
                  {recentFeeds.slice(0, 12).map((feed) => (
                    <FeedWireRow feed={feed} />
                  ))}
                  {recentFeeds.slice(12).map((feed) => (
                    <div class="hidden" data-extra-feed>
                      <FeedWireRow feed={feed} />
                    </div>
                  ))}
                </div>
              </div>

              {/* Right 4 Cols: Trending Tags Cloud + 6 Vertical Topic Radars */}
              <aside class="lg:col-span-4 space-y-5 lg:sticky lg:top-20">
                {/* Vertical Topic Radar */}
                <div class="xt-card p-5">
                  <div class="flex items-center justify-between mb-3.5">
                    <span class="text-xs font-mono-xt font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                      VERTICAL RADARS
                    </span>
                    <span class="text-[11px] text-[var(--text-muted)]">6 个垂直专题</span>
                  </div>
                  <div class="grid grid-cols-2 gap-2">
                    {TOPIC_LIST.map((t) => (
                      <a
                        href={`/topics/${t.slug}`}
                        class="p-2.5 rounded-[var(--radius-sm)] bg-[var(--bg-subtle)] border border-[var(--border)] hover:border-[var(--border-strong)] hover:bg-[var(--surface-hover)] transition-colors group"
                      >
                        <div class="flex items-center gap-2 mb-0.5">
                          <span
                            class="w-2 h-2 rounded-full shrink-0"
                            style={`background:${TOPIC_ACCENT[t.slug] || 'var(--primary)'}`}
                          />
                          <span class="text-xs font-semibold text-[var(--text)] group-hover:text-[var(--primary)] truncate">
                            {t.shortLabel}
                          </span>
                        </div>
                        <div class="text-[11px] text-[var(--text-muted)] truncate pl-4">
                          {t.tags.slice(0, 2).join(' · ')}
                        </div>
                      </a>
                    ))}
                  </div>
                </div>

                {/* Trending Tags from Single-Row Materialized Snapshot */}
                {topTags.length > 0 && (
                  <div class="xt-card p-5">
                    <div class="flex items-center justify-between mb-3.5">
                      <span class="text-xs font-mono-xt font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                        TRENDING TAGS
                      </span>
                      <a href="/tags" class="text-xs text-[var(--primary)] hover:underline">
                        全部 {totalTagCount || topTags.length} →
                      </a>
                    </div>
                    <div class="flex flex-wrap gap-1.5">
                      {topTags.map((item) => (
                        <a
                          href={`/tags/${tagSlug(item.tag)}`}
                          rel="tag"
                          class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs bg-[var(--bg-subtle)] border border-[var(--border)] text-[var(--text-secondary)] hover:border-[var(--primary)] hover:text-[var(--primary)] transition-colors"
                        >
                          <span>#{item.tag}</span>
                          <span class="font-mono-xt text-[10px] opacity-60">{item.count}</span>
                        </a>
                      ))}
                    </div>
                  </div>
                )}
              </aside>
            </div>
          </div>
        </section>
      )}

      {/* Section 3: Editorial Deep Tech Articles */}
      {posts.length > 0 && (
        <section class="py-10 border-b border-[var(--border)]">
          <div class="container-xt">
            <div class="flex flex-wrap items-end justify-between gap-3 mb-5">
              <div>
                <div class="text-xs font-mono-xt uppercase tracking-wider text-[var(--violet-text)] mb-1">
                  EDITORIAL · DEEP DIVES
                </div>
                <h2 class="font-display text-2xl font-bold tracking-tight">最新深度文章</h2>
              </div>
              <a href="/posts" class="xt-btn xt-btn-sm">全部 {postCount} 篇 →</a>
            </div>

            <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {featuredPost && <PostCard post={featuredPost} featured={true} />}
              {otherPosts.map((post) => (
                <PostCard post={post} />
              ))}
            </div>
          </div>
        </section>
      )}

      {/* Section 4: Developer Directory Links */}
      {links.length > 0 && (
        <section class="py-10 border-b border-[var(--border)]">
          <div class="container-xt">
            <div class="flex flex-wrap items-end justify-between gap-3 mb-5">
              <div>
                <div class="text-xs font-mono-xt uppercase tracking-wider text-[var(--cyan-text)] mb-1">
                  DIRECTORY · CURATED
                </div>
                <h2 class="font-display text-2xl font-bold tracking-tight">精选开发者导航</h2>
              </div>
              <span class="text-xs font-mono-xt text-[var(--text-muted)]">{links.length} 个入口</span>
            </div>

            <div class="space-y-6">
              {linkCategories.map((cat) => (
                <div>
                  <h3 class="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-2.5">{cat}</h3>
                  <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    {links
                      .filter((l) => (l.category || '默认') === cat)
                      .map((link) => (
                        <a
                          href={link.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          class="xt-card xt-card-lift p-3.5 flex items-start gap-3 group"
                        >
                          <span class="w-8 h-8 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border)] flex items-center justify-center text-base shrink-0">
                            {link.icon || '↗'}
                          </span>
                          <div class="min-w-0 flex-1">
                            <div class="text-sm font-semibold text-[var(--text)] group-hover:text-[var(--primary)] truncate">
                              {link.title}
                            </div>
                            {link.description && (
                              <p class="text-xs text-[var(--text-muted)] line-clamp-2 mt-0.5">{link.description}</p>
                            )}
                          </div>
                        </a>
                      ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* Section 5: Compact Engagement & RSS Command Strip */}
      <section class="py-9">
        <div class="container-xt">
          <div class="xt-card p-6 md:p-7 flex flex-col md:flex-row md:items-center justify-between gap-5 relative overflow-hidden">
            <div>
              <div class="text-xs font-mono-xt uppercase tracking-wider text-[var(--primary)] mb-1">
                STAY AHEAD · ZERO NOISE
              </div>
              <h2 class="font-display text-xl font-bold text-[var(--text)]">
                不错过下一波 0 元云资源与高危漏洞预警
              </h2>
              <p class="text-xs sm:text-sm text-[var(--text-secondary)] mt-1">
                支持 RSS 订阅、全站 ⌘K 毫秒检索，以及账号收藏已领福利清单。
              </p>
            </div>
            <div class="flex flex-wrap items-center gap-2.5 shrink-0">
              <a href="/rss.xml" target="_blank" rel="noopener" class="xt-btn">
                订阅 RSS ↗
              </a>
              <button type="button" class="xt-btn" data-open-search>
                全局搜索 <kbd class="xt-kbd">⌘K</kbd>
              </button>
              <a href="/account" class="xt-btn xt-btn-primary">
                签到与收藏 →
              </a>
            </div>
          </div>
        </div>
      </section>
    </SiteShell>
  )
}
