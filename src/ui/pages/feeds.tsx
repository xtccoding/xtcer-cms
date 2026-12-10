/**
 * 实时情报流页（8 频道缓存计数 + 服务端分页）。
 */
import type { FC } from 'hono/jsx'
import { SiteShell } from '../Layout'
import { FeedCard, Pagination, type FeedCardItem } from '../components'
import { FEED_TYPES, SITE_URL } from '../../lib/content'

export interface FeedsPageProps {
  feeds: FeedCardItem[]
  activeType: string
  feedTypeCounts: Record<string, number>
  totalAll: number
  total: number
  page: number
  totalPages: number
  pageSize: number
  degraded?: boolean
}

export const FeedsPage: FC<FeedsPageProps> = ({
  feeds,
  activeType,
  feedTypeCounts,
  totalAll,
  total,
  page,
  totalPages,
  pageSize,
  degraded = false,
}) => {
  const hrefFor = (n: number) => {
    const sp = new URLSearchParams()
    if (activeType) sp.set('type', activeType)
    if (n > 1) sp.set('page', String(n))
    const qs = sp.toString()
    return qs ? `/feeds?${qs}` : '/feeds'
  }

  const schema = {
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    name: '前沿情报流 - XTcer',
    description: '实时安全漏洞、AI 模型动态、GitHub 开源趋势与开发者工具情报。',
    url: `${SITE_URL}/feeds`,
    numberOfItems: total,
  }

  return (
    <SiteShell
      active="feeds"
      title={page > 1 ? `情报流 第 ${page} 页 - XTcer` : '前沿情报流 - XTcer'}
      description="Alpha Feed - 安全漏洞、AI 动态、GitHub 开源趋势、加密与效率工具实时推送。"
      canonicalPath="/feeds"
      schema={schema}
      degraded={degraded}
    >
      <div class="container-xt py-8 pb-14">
        <header class="mb-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <div class="text-xs font-mono-xt uppercase tracking-wider text-[var(--primary)] mb-1">ALPHA RADAR · REALTIME</div>
            <h1 class="font-display text-3xl sm:text-4xl font-bold tracking-tight mb-2">前沿情报流</h1>
            <p class="text-sm text-[var(--text-secondary)]">三层去重聚合：安全漏洞 · AI 动态 · GitHub 热门 · 工具发布 · 行业风向</p>
          </div>
          <div class="text-xs font-mono-xt text-[var(--text-muted)]">
            当前频道 <strong class="text-[var(--text)]">{total}</strong> 条
          </div>
        </header>

        {/* Channel Filter Tabs */}
        <div class="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1 mb-6">
          <a
            href="/feeds"
            class={`xt-btn xt-btn-sm rounded-full ${activeType === '' ? 'xt-btn-primary' : ''}`}
          >
            全部 <span class="font-mono-xt opacity-75 text-[11px]">{totalAll}</span>
          </a>
          {FEED_TYPES.map((t) => (
            <a
              href={`/feeds?type=${t.key}`}
              class={`xt-btn xt-btn-sm rounded-full ${activeType === t.key ? 'xt-btn-primary' : ''}`}
            >
              {t.label}
              {(feedTypeCounts[t.key] ?? 0) > 0 && (
                <span class="font-mono-xt opacity-75 text-[11px]">{feedTypeCounts[t.key]}</span>
              )}
            </a>
          ))}
        </div>

        {feeds.length > 0 ? (
          <div class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
            {feeds.map((feed) => (
              <FeedCard feed={feed} />
            ))}
          </div>
        ) : (
          <div class="xt-card p-12 text-center text-sm text-[var(--text-muted)]">
            当前频道暂无情报，敬请期待。
          </div>
        )}

        <Pagination page={page} totalPages={totalPages} total={total} pageSize={pageSize} hrefFor={hrefFor} />
      </div>
    </SiteShell>
  )
}
