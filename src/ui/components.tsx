/**
 * 全站复用 UI 组件库（PostCard / FeedCard / FeedWireRow / DealCard / DealsTable / Pagination / FestivalBanner / FeedbackBox / AuthPanel）。
 * 所有组件纯服务端 Hono JSX，零客户端框架运行时，明暗双主题高对比度。
 */
import type { FC } from 'hono/jsx'
import {
  DIFFICULTY_META,
  PAYMENT_META,
  TLD_TAG_META,
  isCnFriendly,
  type DealCuration,
} from '../data/deal-curation'
import { activeFestival, daysUntil, upcomingFestival } from '../data/festivals'
import { FREEBIE_META, type FreebieInfo } from '../lib/freebie'
import {
  estimateReadMinutes,
  feedTypeLabel,
  feedTypeTone,
  formatDate,
  makeExcerpt,
  tagSlug,
} from '../lib/content'

// ---------------------------------------------------------------- PostCard

export interface PostCardItem {
  id: string
  title: string
  summary?: string | null
  content?: string | null
  content_length?: number
  created_at: string
  views?: number
  tags?: string[]
}

export const PostCard: FC<{ post: PostCardItem; featured?: boolean }> = ({ post, featured = false }) => {
  const excerpt = makeExcerpt(post.summary, post.content, featured ? 190 : 112)
  const mins = estimateReadMinutes(post.content_length ?? post.content)
  const tags = (post.tags || []).slice(0, featured ? 4 : 3)

  return (
    <a
      href={`/posts/${post.id}`}
      data-track={`post:${post.id}`}
      data-track-kind="post"
      data-track-label={post.title.slice(0, 80)}
      class={`xt-card xt-card-lift flex flex-col justify-between p-5 group${featured ? ' md:col-span-2 bg-[var(--surface)]' : ''}`}
    >
      <div>
        <div class="flex items-center justify-between gap-2 mb-2.5">
          <div class="flex flex-wrap gap-1.5">
            {featured && <span class="tone-pill tone-blue">最新精选</span>}
            {tags.map((t) => (
              <span class="tone-pill tone-muted">#{t}</span>
            ))}
          </div>
          <time class="text-xs text-[var(--text-muted)] font-mono-xt shrink-0" datetime={post.created_at}>
            {formatDate(post.created_at, 'medium')}
          </time>
        </div>

        <h3
          class={`font-display font-bold tracking-tight text-[var(--text)] group-hover:text-[var(--primary)] transition-colors leading-snug mb-2 line-clamp-2 ${featured ? 'text-xl md:text-2xl' : 'text-base'}`}
        >
          {post.title}
        </h3>

        {excerpt && (
          <p class={`text-sm text-[var(--text-secondary)] leading-relaxed ${featured ? 'line-clamp-3' : 'line-clamp-2'}`}>
            {excerpt}
          </p>
        )}
      </div>

      <div class="mt-4 pt-3 border-t border-[var(--border)] flex items-center justify-between text-xs text-[var(--text-muted)] font-mono-xt">
        <div class="flex items-center gap-2.5">
          <span>{mins} min read</span>
          {(post.views ?? 0) > 0 && <span>· {post.views} 次浏览</span>}
        </div>
        <span class="text-[var(--primary)] opacity-80 group-hover:translate-x-0.5 transition-transform">阅读 →</span>
      </div>
    </a>
  )
}

// ---------------------------------------------------------------- FeedCard & FeedWireRow

export interface FeedCardItem {
  id: string
  feed_type: string
  title: string
  url?: string | null
  source?: string | null
  summary?: string | null
  tags?: string[] | null
  priority?: string | null
  metadata?: Record<string, any> | null
  published_at?: string | null
  created_at: string
}

export const FeedWireRow: FC<{ feed: FeedCardItem }> = ({ feed }) => {
  const isCrit = feed.priority === 'critical'
  const tone = feedTypeTone(feed.feed_type)
  const ts = feed.published_at || feed.created_at

  return (
    <a
      href={feed.url || '/feeds'}
      target={feed.url ? '_blank' : undefined}
      rel={feed.url ? 'noopener noreferrer' : undefined}
      data-feed-type={feed.feed_type}
      data-track={`feed:${feed.id}`}
      data-track-kind="feed"
      data-track-label={feed.title.slice(0, 80)}
      class="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-3 px-4 py-3 hover:bg-[var(--surface-hover)] transition-colors border-b border-[var(--border)] last:border-b-0 group"
    >
      <div class="flex items-center gap-2 shrink-0">
        <span
          class={`w-2 h-2 rounded-full shrink-0 ${isCrit ? 'bg-[var(--red)] pulse-dot' : 'bg-[var(--green)]'}`}
          title={isCrit ? '高优先级告警' : '常规动态'}
        />
        <span class={`tone-pill tone-${tone}`}>{feedTypeLabel(feed.feed_type)}</span>
      </div>

      <div class="min-w-0 flex-1">
        <div class="text-sm font-medium text-[var(--text)] group-hover:text-[var(--primary)] transition-colors truncate">
          {feed.title}
        </div>
        {feed.summary && (
          <div class="text-xs text-[var(--text-muted)] truncate mt-0.5">{feed.summary}</div>
        )}
      </div>

      <div class="flex items-center gap-2.5 shrink-0 text-xs text-[var(--text-muted)] font-mono-xt">
        {feed.source && <span class="hidden md:inline max-w-[120px] truncate">{feed.source}</span>}
        <time datetime={ts}>{formatDate(ts, 'short')}</time>
      </div>
    </a>
  )
}

export const FeedCard: FC<{ feed: FeedCardItem }> = ({ feed }) => {
  const isCrit = feed.priority === 'critical'
  const tone = feedTypeTone(feed.feed_type)
  const tags = (feed.tags || []).slice(0, 5)
  const metaEntries = feed.metadata ? Object.entries(feed.metadata).slice(0, 3) : []
  const ts = feed.published_at || feed.created_at

  return (
    <article class={`xt-card xt-card-lift p-4 flex flex-col gap-2.5${isCrit ? ' border-l-2 border-l-[var(--red)]' : ''}`}>
      <div class="flex items-center justify-between gap-2">
        <div class="flex items-center gap-2">
          <span class={`tone-pill tone-${tone}`}>{feedTypeLabel(feed.feed_type)}</span>
          {isCrit && <span class="tone-pill tone-red">高危 / 关键</span>}
        </div>
        <time class="text-xs text-[var(--text-muted)] font-mono-xt" datetime={ts}>
          {formatDate(ts, 'short')}
        </time>
      </div>

      <h3 class="text-[0.94rem] font-semibold leading-snug text-[var(--text)]">
        {feed.url ? (
          <a
            href={feed.url}
            target="_blank"
            rel="noopener noreferrer"
            data-track={`feed:${feed.id}`}
            data-track-kind="feed"
            data-track-label={feed.title.slice(0, 80)}
            class="hover:text-[var(--primary)] transition-colors"
          >
            {feed.title}
          </a>
        ) : (
          feed.title
        )}
      </h3>

      {feed.summary && <p class="text-xs text-[var(--text-secondary)] leading-relaxed line-clamp-3">{feed.summary}</p>}

      {tags.length > 0 && (
        <div class="flex flex-wrap gap-1">
          {tags.map((t) => (
            <a href={`/tags/${tagSlug(t)}`} class="tone-pill tone-muted hover:border-[var(--primary)] hover:text-[var(--primary)]" rel="tag">
              #{t}
            </a>
          ))}
        </div>
      )}

      {metaEntries.length > 0 && (
        <div class="flex flex-wrap gap-1.5">
          {metaEntries.map(([k, v]) => (
            <span class="text-[11px] font-mono-xt px-1.5 py-0.5 rounded bg-[var(--bg-subtle)] border border-[var(--border)] text-[var(--text-muted)]">
              {k}: {String(v)}
            </span>
          ))}
        </div>
      )}

      <div class="mt-auto pt-2.5 border-t border-[var(--border)] flex items-center justify-between text-xs text-[var(--text-muted)]">
        <span class="truncate">{feed.source || 'XTcer Radar'}</span>
        {feed.url && (
          <a
            href={feed.url}
            target="_blank"
            rel="noopener noreferrer"
            data-track={`feed:${feed.id}`}
            data-track-kind="feed"
            data-track-label={feed.title.slice(0, 80)}
            class="text-[var(--primary)] hover:underline shrink-0"
          >
            原文 ↗
          </a>
        )}
      </div>
    </article>
  )
}

// ---------------------------------------------------------------- DealCard

export interface DealCardItem {
  id: string
  provider: string
  product: string
  price: string
  price_cny?: number | null
  config?: string | null
  bandwidth?: string | null
  region?: string | null
  url?: string | null
  notes?: string | null
  type?: string | null
  expiry?: string | null
  category: string
  curation: DealCuration
}

export const DealCard: FC<{
  deal: DealCardItem
  categoryLabel: string
  freebie?: FreebieInfo
  likeCount?: number
  likesEnabled?: boolean
  userActions?: boolean
}> = ({ deal, categoryLabel, freebie, likeCount = 0, likesEnabled = false, userActions = false }) => {
  const c = deal.curation
  const freeTone = freebie?.kind === 'full' ? 'green' : freebie?.kind === 'quota' ? 'blue' : 'amber'
  const regionLabel =
    deal.region === 'cn'
      ? '国内'
      : deal.region === 'global'
        ? '全球'
        : deal.region || ''

  // 合并单一干净的元信息徽标行（地区 / 带宽 / 绑卡 / 支付友好），避免多行标签墙互相挤压
  const payText = c.freeNoCard
    ? '无需绑卡'
    : c.payments && c.payments.length > 0
      ? c.payments.map((p) => PAYMENT_META[p].label).join(' / ')
      : ''

  return (
    <article
      class={`xt-card xt-card-lift deal-card p-5 flex flex-col gap-3.5${c.difficulty === 'hard' || c.supplement ? ' deal-card-warn' : ''}`}
      data-cat={deal.category}
      data-diff={c.difficulty}
    >
      {/* 1. Eyebrow: Provider · Category (left) + Single Primary Status Pill (right) */}
      <div class="flex items-center justify-between gap-3">
        <div class="flex items-center gap-1.5 min-w-0 text-[11px] font-mono-xt text-[var(--text-muted)]">
          <span class="font-semibold uppercase tracking-wider text-[var(--text-secondary)] truncate">
            {deal.provider}
          </span>
          <span class="opacity-40 shrink-0">·</span>
          <span class="shrink-0">{categoryLabel}</span>
        </div>

        <div class="flex items-center gap-1.5 shrink-0">
          {freebie?.isFree && freebie.kind && (
            <span class={`tone-pill tone-${freeTone}`}>{FREEBIE_META[freebie.kind].label}</span>
          )}
          {c.reference && <span class="tone-pill tone-muted">标准价</span>}
          {c.supplement && <span class="tone-pill tone-amber">买赠</span>}
          {c.difficulty !== 'easy' && !c.reference && (
            <span class={`tone-pill ${c.difficulty === 'hard' ? 'tone-red' : 'tone-amber'}`}>
              {DIFFICULTY_META[c.difficulty].label}
            </span>
          )}
        </div>
      </div>

      {/* 2. Title + Price Header */}
      <div class="flex items-baseline justify-between gap-3">
        <h3 class="text-[1.02rem] font-semibold leading-snug text-[var(--text)] min-w-0">
          {deal.url ? (
            <a
              href={deal.url}
              target="_blank"
              rel="noopener noreferrer"
              data-track={`deal:${deal.id}`}
              data-track-kind="deal"
              data-track-label={`${deal.provider} · ${deal.product}`.slice(0, 80)}
              class="hover:text-[var(--primary)] transition-colors"
            >
              {deal.product}
            </a>
          ) : (
            deal.product
          )}
        </h3>

        <div class="flex items-baseline gap-1.5 font-display tabular-nums shrink-0 text-right">
          {freebie?.kind === 'full' ? (
            <span class="text-2xl font-bold text-[var(--green-text)] leading-none">¥0</span>
          ) : (
            <span class={`text-base font-bold leading-none ${c.reference ? 'text-[var(--text-secondary)]' : 'text-[var(--green-text)]'}`}>
              {deal.price}
            </span>
          )}
        </div>
      </div>

      {/* 3. Spec Summary (clean readable line, never stuffed into a cramped badge) */}
      {(deal.config || (freebie?.kind === 'full' && deal.price !== '免费') || deal.price_cny) && (
        <p class="text-[0.82rem] leading-relaxed text-[var(--text-secondary)] m-0">
          {deal.config}
          {!deal.config && freebie?.kind === 'full' && deal.price !== '免费' ? deal.price : ''}
          {deal.price_cny && freebie?.kind !== 'full' ? (
            <span class="ml-1.5 font-mono-xt text-xs text-[var(--text-muted)]">(≈ ¥{deal.price_cny})</span>
          ) : null}
        </p>
      )}

      {/* 4. Single Unified Meta Strip (uniform pill height & airy spacing) */}
      {(regionLabel || deal.bandwidth || payText) && (
        <div class="flex flex-wrap items-center gap-2 text-[11px]">
          {regionLabel && (
            <span class="deal-meta-chip">
              <span class="deal-dot" style="background:var(--primary)" />
              {regionLabel}
            </span>
          )}
          {deal.bandwidth && (
            <span class="deal-meta-chip font-mono-xt">{deal.bandwidth}</span>
          )}
          {c.freeNoCard ? (
            <span class="deal-meta-chip deal-meta-good">
              <span class="deal-dot" style="background:var(--green)" />
              无需绑卡
            </span>
          ) : payText ? (
            <span class={`deal-meta-chip${c.payments && isCnFriendly(c.payments) ? ' deal-meta-good' : ''}`}>
              <span
                class="deal-dot"
                style={`background:${c.payments && isCnFriendly(c.payments) ? 'var(--green)' : 'var(--text-muted)'}`}
              />
              {c.payments && isCnFriendly(c.payments) ? `国内友好 · ${payText}` : payText}
            </span>
          ) : null}
        </div>
      )}

      {/* 5. Highlights (Perf + Pros as clean editorial lines, not noisy pill walls) */}
      {(c.perf || (c.pros && c.pros.length > 0)) && (
        <div class="space-y-1.5 text-xs leading-relaxed">
          {c.perf && (
            <div class="flex items-start gap-2 text-[var(--text-secondary)]">
              <span class="font-mono-xt text-[11px] font-semibold text-[var(--primary)] shrink-0 mt-0.5">⚡</span>
              <span>{c.perf}</span>
            </div>
          )}
          {c.pros &&
            c.pros.map((p) => (
              <div class="flex items-start gap-2 text-[var(--text-secondary)]">
                <span class="text-[var(--green-text)] font-bold shrink-0">✓</span>
                <span>{p}</span>
              </div>
            ))}
        </div>
      )}

      {/* 6. Vendor Compare (clean compact table) */}
      {c.compare && c.compare.length > 0 && (
        <div class="px-3 py-2.5 rounded-[var(--radius-sm)] bg-[var(--bg-subtle)] border border-[var(--border)] text-xs">
          <div class="font-semibold text-[var(--text-secondary)] mb-1.5 flex justify-between gap-2 text-[11px]">
            <span>同规格大厂价参考</span>
            {c.compareNote && <span class="font-normal text-[var(--text-muted)]">{c.compareNote}</span>}
          </div>
          <ul class="space-y-1">
            {c.compare.map((item) => (
              <li class="flex items-baseline gap-2 text-[var(--text-muted)]">
                <span class="font-medium text-[var(--text-secondary)] shrink-0">{item.vendor}</span>
                <span class="flex-1 truncate">{item.config}</span>
                <span class="font-mono-xt font-semibold text-[var(--text-secondary)] shrink-0">{item.price}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* 7. TLD Pricing Table */}
      {c.tlds && c.tlds.length > 0 && (
        <div class="space-y-2">
          <div class="flex flex-wrap gap-1.5">
            {c.tlds
              .filter((t) => t.tag === 'hot')
              .slice(0, 4)
              .map((t) => (
                <span class="deal-meta-chip font-mono-xt">
                  <strong class="text-[var(--text)]">{t.tld}</strong>
                  <span class="text-[var(--text-muted)]">{t.price}</span>
                </span>
              ))}
          </div>
          <details class="text-xs border-t border-dashed border-[var(--border)] pt-2">
            <summary class="cursor-pointer font-semibold text-[var(--primary)] select-none">
              展开全部 {c.tlds.length} 个后缀价格
            </summary>
            <table class="w-full mt-2 border-collapse text-xs">
              <tbody>
                {c.tlds.map((t) => (
                  <tr class="border-b border-[var(--border)] last:border-b-0">
                    <td class="py-1.5 font-mono-xt font-semibold text-[var(--text)]">{t.tld}</td>
                    <td class="py-1.5">
                      {t.tag && (
                        <span class={`tone-pill ${t.tag === 'hot' ? 'tone-red' : t.tag === 'cheap' ? 'tone-green' : 'tone-blue'}`}>
                          {TLD_TAG_META[t.tag].label}
                        </span>
                      )}
                    </td>
                    <td class="py-1.5 text-right text-[var(--text-secondary)]">
                      <div>{t.price}</div>
                      {t.note && <div class="text-[11px] text-[var(--text-muted)]">{t.note}</div>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {c.tldNote && <p class="mt-2 text-[11px] text-[var(--text-muted)]">{c.tldNote}</p>}
          </details>
        </div>
      )}

      {/* 8. Promo Code */}
      {c.promo && (
        <button
          type="button"
          class="promo-chip flex items-center gap-2 w-full px-3 py-2 rounded-[var(--radius-sm)] border border-dashed border-[color-mix(in_srgb,var(--primary)_45%,transparent)] bg-[color-mix(in_srgb,var(--primary)_7%,transparent)] text-xs text-left cursor-pointer hover:border-[var(--primary)] transition-colors"
          data-copy-promo={c.promo}
        >
          <span class="text-[var(--text-muted)]">优惠码</span>
          <code class="font-mono-xt font-bold text-[var(--primary)]">{c.promo}</code>
          <span class="promo-copy-label ml-auto text-[11px] text-[var(--text-muted)]">点击复制</span>
        </button>
      )}
      {c.promoNote && <p class="text-xs text-[var(--text-muted)] m-0">{c.promoNote}</p>}

      {/* 9. Warnings & Limits (soft unified callout, breathable padding) */}
      {(c.warning || (c.limits && c.limits.length > 0)) && (
        <div class={`deal-callout ${c.limits && c.limits.length > 0 ? 'deal-callout-red' : 'deal-callout-amber'}`}>
          {c.warning && <div class="font-medium leading-relaxed">{c.warning}</div>}
          {c.limits && c.limits.length > 0 && (
            <>
              <div class="text-[11px] font-semibold uppercase tracking-wide opacity-90 mb-1">限制 / 注意</div>
              <ul class="space-y-0.5 pl-4 list-disc text-[var(--text-secondary)] leading-relaxed">
                {c.limits.map((l) => (
                  <li>{l}</li>
                ))}
              </ul>
            </>
          )}
        </div>
      )}

      {/* 10. Editorial Footnote (plain subtle text, no extra bordered rectangle) */}
      {deal.notes && (
        <p class="text-xs text-[var(--text-muted)] leading-relaxed m-0">
          {deal.notes}
        </p>
      )}

      {c.tips && c.tips.length > 0 && (
        <ul class="list-disc pl-4 space-y-0.5 text-xs text-[var(--text-muted)] leading-relaxed m-0">
          {c.tips.map((tip) => (
            <li>{tip}</li>
          ))}
        </ul>
      )}

      {/* 11. Balanced Footer: Secondary Actions Left, Primary CTA Right */}
      <div class="mt-auto pt-3 border-t border-[var(--border)] flex items-center justify-between gap-2 flex-wrap">
        <div class="flex items-center gap-1.5 flex-wrap">
          {userActions && deal.id && (
            <>
              <button
                type="button"
                class="xt-btn xt-btn-xs fav-btn"
                data-fav-id={deal.id}
                data-fav="false"
                aria-pressed="false"
              >
                ☆ 收藏
              </button>
              <button
                type="button"
                class="xt-btn xt-btn-xs claim-mark-btn"
                data-claim-id={deal.id}
                data-claimed="false"
              >
                标记已领
              </button>
            </>
          )}
          {likesEnabled && deal.id && (
            <button type="button" class="xt-btn xt-btn-xs like-btn" data-target={deal.id} data-liked="false">
              <span>有用</span>
              <span class="like-count font-mono-xt font-bold">{likeCount}</span>
            </button>
          )}
          {deal.expiry && (
            <span class="text-[11px] font-mono-xt text-[var(--orange-text)]">截止 {deal.expiry}</span>
          )}
          {c.tutorialUrl && (
            <a href={c.tutorialUrl} class="text-xs text-[var(--primary)] font-medium hover:underline">
              教程 →
            </a>
          )}
        </div>

        {deal.url && (
          <a
            href={deal.url}
            target="_blank"
            rel="noopener noreferrer"
            data-track={`deal:${deal.id}`}
            data-track-kind="deal"
            data-track-label={`${deal.provider} · ${deal.product}`.slice(0, 80)}
            class={`xt-btn xt-btn-xs shrink-0 ${freebie?.isFree ? 'xt-btn-green' : 'xt-btn-primary'}`}
          >
            {freebie?.isFree ? '去领取 →' : '直达 ↗'}
          </a>
        )}
      </div>
    </article>
  )
}

// ---------------------------------------------------------------- DealsTable

export const DealsTable: FC<{
  items: DealCardItem[]
  catLabel: (c: string) => string
  sort: string
  hrefForSort: (s: string) => string
}> = ({ items, catLabel, sort, hrefForSort }) => {
  const payText = (c: DealCuration) => {
    if (c.freeNoCard) return '完全免费 · 免绑卡'
    if (!c.payments?.length) return '—'
    return c.payments.map((p) => PAYMENT_META[p].label).join(' · ')
  }

  const cols = [
    { key: 'provider', label: '厂商', sortable: true },
    { key: 'product', label: '产品 / 权益', sortable: false },
    { key: 'category', label: '分类', sortable: false },
    { key: 'difficulty', label: '难度', sortable: true },
    { key: 'payment', label: '支付方式', sortable: true },
    { key: 'price', label: '价格', sortable: true },
    { key: 'action', label: '', sortable: false },
  ]

  return (
    <div class="xt-card overflow-x-auto">
      <table class="w-full border-collapse text-sm">
        <thead>
          <tr class="border-b border-[var(--border)] bg-[var(--bg-subtle)] text-xs text-[var(--text-muted)]">
            {cols.map((col) => (
              <th class="text-left px-3.5 py-2.5 font-semibold whitespace-nowrap">
                {col.sortable ? (
                  <a
                    href={hrefForSort(col.key)}
                    class={`inline-flex items-center gap-1 hover:text-[var(--text)] ${sort === col.key ? 'text-[var(--primary)]' : ''}`}
                    rel="nofollow"
                  >
                    {col.label}
                    <span>{sort === col.key ? '▾' : '↕'}</span>
                  </a>
                ) : (
                  col.label
                )}
              </th>
            ))}
          </tr>
        </thead>
        <tbody class="divide-y divide-[var(--border)]">
          {items.map((deal) => (
            <tr class="hover:bg-[var(--surface-hover)] transition-colors">
              <td class="px-3.5 py-2.5 font-semibold text-[var(--text)] whitespace-nowrap">{deal.provider}</td>
              <td class="px-3.5 py-2.5">
                {deal.url ? (
                  <a href={deal.url} target="_blank" rel="noopener noreferrer" class="hover:text-[var(--primary)] font-medium">
                    {deal.product}
                  </a>
                ) : (
                  deal.product
                )}
                {deal.curation.supplement && <span class="tone-pill tone-amber ml-1.5">补充</span>}
                {deal.curation.reference && <span class="tone-pill tone-muted ml-1.5">标准价</span>}
              </td>
              <td class="px-3.5 py-2.5 whitespace-nowrap">
                <span class="tone-pill tone-muted">{catLabel(deal.category)}</span>
              </td>
              <td class="px-3.5 py-2.5 whitespace-nowrap">
                {deal.curation.reference ? (
                  <span class="text-[var(--text-muted)]">—</span>
                ) : (
                  <span class={`tone-pill ${deal.curation.difficulty === 'easy' ? 'tone-green' : deal.curation.difficulty === 'medium' ? 'tone-amber' : 'tone-red'}`}>
                    {DIFFICULTY_META[deal.curation.difficulty].label}
                  </span>
                )}
              </td>
              <td class={`px-3.5 py-2.5 whitespace-nowrap text-xs ${isCnFriendly(deal.curation.payments) || deal.curation.freeNoCard ? 'text-[var(--green-text)]' : 'text-[var(--text-muted)]'}`}>
                {payText(deal.curation)}
              </td>
              <td class="px-3.5 py-2.5 whitespace-nowrap font-mono-xt font-semibold text-[var(--text)]">{deal.price}</td>
              <td class="px-3.5 py-2.5 text-right whitespace-nowrap">
                {deal.url && (
                  <a href={deal.url} target="_blank" rel="noopener noreferrer" class="xt-btn xt-btn-xs">
                    直达 ↗
                  </a>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

// ---------------------------------------------------------------- Pagination

export const Pagination: FC<{
  page: number
  totalPages: number
  total: number
  pageSize: number
  hrefFor: (n: number) => string
}> = ({ page, totalPages, total, pageSize, hrefFor }) => {
  if (totalPages <= 1) return null
  const from = total === 0 ? 0 : (page - 1) * pageSize + 1
  const to = Math.min(page * pageSize, total)

  const keep: number[] = [1]
  for (let n = page - 1; n <= page + 1; n++) {
    if (n > 1 && n < totalPages) keep.push(n)
  }
  if (totalPages > 1) keep.push(totalPages)
  keep.sort((a, b) => a - b)

  const seq: Array<number | 'gap'> = []
  keep.forEach((n, i) => {
    if (i > 0 && n - keep[i - 1] > 1) seq.push('gap')
    seq.push(n)
  })

  return (
    <nav class="mt-8 pt-5 border-t border-[var(--border)] flex flex-wrap items-center justify-between gap-3" aria-label="分页导航">
      <span class="text-xs text-[var(--text-muted)] font-mono-xt">
        第 <strong class="text-[var(--text-secondary)]">{from}–{to}</strong> 条 / 共 {total} 条 · 第 {page}/{totalPages} 页
      </span>
      <div class="flex items-center gap-1.5 flex-wrap">
        <a
          href={page <= 1 ? undefined : hrefFor(page - 1)}
          aria-disabled={page <= 1 ? 'true' : undefined}
          class={`xt-btn xt-btn-sm${page <= 1 ? ' opacity-40 pointer-events-none' : ''}`}
          rel="prev"
        >
          ‹ 上一页
        </a>
        {seq.map((n) =>
          n === 'gap' ? (
            <span class="px-1.5 text-xs text-[var(--text-muted)]">…</span>
          ) : (
            <a
              href={hrefFor(n)}
              aria-current={n === page ? 'page' : undefined}
              class={`xt-btn xt-btn-sm font-mono-xt${n === page ? ' xt-btn-primary' : ''}`}
            >
              {n}
            </a>
          ),
        )}
        <a
          href={page >= totalPages ? undefined : hrefFor(page + 1)}
          aria-disabled={page >= totalPages ? 'true' : undefined}
          class={`xt-btn xt-btn-sm${page >= totalPages ? ' opacity-40 pointer-events-none' : ''}`}
          rel="next"
        >
          下一页 ›
        </a>
      </div>
    </nav>
  )
}

// ---------------------------------------------------------------- FestivalBanner

export const FestivalBanner: FC = () => {
  const active = activeFestival()
  const upcoming = upcomingFestival()
  const fest = active ?? upcoming
  if (!fest) return null
  const isLive = !!active && fest.id === active.id
  const days = !isLive ? daysUntil(fest) : 0

  return (
    <a
      href={`/deals?cat=festival-${fest.id}`}
      class="mb-5 flex items-center justify-between gap-3 px-4 py-3 rounded-[var(--radius)] text-white shadow-md hover:-translate-y-0.5 transition-transform"
      style={`background:linear-gradient(100deg, ${fest.accent}, color-mix(in srgb, ${fest.accent} 65%, #111827))`}
    >
      <div class="flex items-center gap-3 min-w-0">
        <span class="text-xl leading-none shrink-0">{fest.icon}</span>
        <div class="min-w-0">
          <div class="font-display font-bold text-sm sm:text-base">{fest.label}</div>
          <div class="text-xs opacity-85 truncate">{fest.slogan}</div>
        </div>
      </div>
      <span class="shrink-0 text-xs font-semibold px-3 py-1 rounded-full bg-white/15 backdrop-blur">
        {isLive ? '进行中 · 看专区 →' : `还有 ${days} 天`}
      </span>
    </a>
  )
}

// ---------------------------------------------------------------- FeedbackBox

export const FeedbackBox: FC<{ enabled?: boolean }> = ({ enabled = false }) => {
  if (!enabled) return null
  return (
    <div class="mt-6">
      <button type="button" class="xt-btn xt-btn-sm" id="feedback-toggle" aria-expanded="false">
        提建议 / 反馈失效福利
      </button>
      <form id="feedback-form" class="xt-card mt-3 p-4 max-w-xl space-y-3" hidden>
        <label for="feedback-message" class="block text-xs font-semibold text-[var(--text-secondary)]">
          发现失效链接或有建议？直接提交（纯文本，最多 500 字）
        </label>
        <textarea id="feedback-message" class="xt-textarea" rows={3} maxlength={500} placeholder="请描述问题或建议…" />
        <div class="flex flex-wrap gap-2">
          <input id="feedback-contact" class="xt-input flex-1 min-w-[180px]" maxlength={128} placeholder="联系方式（选填）" autocomplete="off" />
          <button type="submit" id="feedback-submit" class="xt-btn xt-btn-primary">提交反馈</button>
        </div>
        <p id="feedback-status" class="text-xs text-[var(--text-muted)]" role="status" aria-live="polite" />
      </form>
    </div>
  )
}

// ---------------------------------------------------------------- AuthPanel

export const AuthPanel: FC<{ mode: 'login' | 'register'; next: string }> = ({ mode, next }) => {
  const isLogin = mode === 'login'
  const altHref = `${isLogin ? '/register' : '/login'}?next=${encodeURIComponent(next)}`
  return (
    <div class="xt-card w-full max-w-md mx-auto p-7">
      <div class="mb-6">
        <span class="tone-pill tone-blue mb-3">XTcer Account</span>
        <h1 class="font-display text-2xl font-bold tracking-tight mb-1">
          {isLogin ? '欢迎回来' : '创建 XTcer 账号'}
        </h1>
        <p class="text-sm text-[var(--text-muted)]">
          {isLogin ? '登录后即可每日开蛋签到、收藏与追踪免费福利' : '仅需用户名与密码，不收集邮箱或手机号'}
        </p>
      </div>

      <form id="auth-form" data-mode={mode} data-next={next} class="space-y-4" novalidate>
        <div>
          <label class="block text-xs font-medium text-[var(--text-secondary)] mb-1.5" for="auth-username">用户名</label>
          <input
            id="auth-username"
            name="username"
            type="text"
            class="xt-input"
            autocomplete="username"
            maxlength={20}
            required
            placeholder={isLogin ? '你的用户名' : '2–20 位，中英文 / 数字 / 下划线'}
          />
        </div>
        <div>
          <label class="block text-xs font-medium text-[var(--text-secondary)] mb-1.5" for="auth-password">密码</label>
          <input
            id="auth-password"
            name="password"
            type="password"
            class="xt-input"
            autocomplete={isLogin ? 'current-password' : 'new-password'}
            maxlength={72}
            required
            placeholder={isLogin ? '输入密码' : '至少 8 位，最多 72 位'}
          />
        </div>
        <p id="auth-error" class="text-xs text-[var(--red-text)] min-h-[1rem]" role="alert" aria-live="polite" />
        <button type="submit" id="auth-submit" class="xt-btn xt-btn-primary w-full">
          {isLogin ? '登录' : '注册并登录'}
        </button>
      </form>

      <p class="mt-5 text-center text-xs text-[var(--text-muted)]">
        {isLogin ? '还没有账号？' : '已经有账号了？'}{' '}
        <a href={altHref} class="text-[var(--primary)] font-medium hover:underline">
          {isLogin ? '立即注册' : '去登录'}
        </a>
      </p>
      <p class="mt-3 text-center text-[11px] text-[var(--text-muted)] opacity-80">
        密码采用 PBKDF2-SHA256 不可逆摘要，会话使用 HttpOnly Cookie 保护。
      </p>
    </div>
  )
}
