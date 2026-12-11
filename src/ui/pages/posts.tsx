/**
 * 文章归档页 (/posts) + 沉浸式文章详情页 (/posts/:id)。
 * 特性：顶部阅读进度条、Sticky 高亮 TOC、侧栏最新文章、一键复制代码块、自动 FAQ、单层嵌套评论回复、相关推荐。
 */
import type { FC } from 'hono/jsx'
import { raw } from 'hono/html'
import { SiteShell } from '../Layout'
import { Pagination, PostCard, type PostCardItem } from '../components'
import type { CommentRow } from '../../lib/store'
import { formatDate, sanitizeHtml, SITE_URL, tagSlug } from '../../lib/content'

export const PostsArchivePage: FC<{
  posts: PostCardItem[]
  total: number
  page: number
  totalPages: number
  pageSize: number
  degraded?: boolean
}> = ({ posts, total, page, totalPages, pageSize, degraded = false }) => {
  const schema = {
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    name: '深度文章 - XTcer',
    url: `${SITE_URL}/posts`,
    numberOfItems: total,
  }

  return (
    <SiteShell
      active="posts"
      title={page > 1 ? `深度文章 第 ${page} 页 - XTcer` : '深度文章归档 - XTcer'}
      description={`XTcer 原创深度技术文章归档，共 ${total} 篇，涵盖 AI 工程、安全研究、云原生与效率架构。`}
      canonicalPath={page > 1 ? `/posts?page=${page}` : '/posts'}
      schema={schema}
      degraded={degraded}
    >
      <div class="container-xt py-8 pb-14">
        <header class="mb-7 flex flex-wrap items-end justify-between gap-4">
          <div>
            <div class="text-xs font-mono-xt uppercase tracking-wider text-[var(--violet-text)] mb-1">EDITORIAL ARCHIVE</div>
            <h1 class="font-display text-3xl sm:text-4xl font-bold tracking-tight mb-2">深度技术文章</h1>
            <p class="text-sm text-[var(--text-secondary)]">共 {total} 篇原创与深度解析 · 第 {page} / {totalPages} 页</p>
          </div>
          <a href="/rss.xml" target="_blank" class="xt-btn xt-btn-sm">RSS 订阅</a>
        </header>

        {posts.length > 0 ? (
          <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {posts.map((post, idx) => (
              <PostCard post={post} featured={page === 1 && idx === 0} />
            ))}
          </div>
        ) : (
          <div class="xt-card p-12 text-center text-sm text-[var(--text-muted)]">还没有发布文章。</div>
        )}

        <Pagination
          page={page}
          totalPages={totalPages}
          total={total}
          pageSize={pageSize}
          hrefFor={(n) => (n === 1 ? '/posts' : `/posts?page=${n}`)}
        />
      </div>
    </SiteShell>
  )
}

export interface PostDetailProps {
  post: {
    id: string
    title: string
    summary?: string | null
    author?: string | null
    views: number
    tags: string[]
    created_at: string
    updated_at?: string | null
  }
  htmlContent: string
  tocItems: Array<{ level: number; text: string; slug: string }>
  faqItems: Array<{ question: string; answer: string }>
  comments: CommentRow[]
  relatedPosts: PostCardItem[]
  otherPosts: Array<{ id: string; title: string; views: number; created_at: string }>
  wordCount: number
  readTime: number
  description: string
  schemas: Record<string, any>[]
}

export const PostDetailPage: FC<PostDetailProps> = ({
  post,
  htmlContent,
  tocItems,
  faqItems,
  comments,
  relatedPosts,
  otherPosts,
  wordCount,
  readTime,
  description,
  schemas,
}) => {
  const updatedAt = post.updated_at || post.created_at
  const author = post.author || 'XTcer'

  // 单层嵌套组织评论（parent_id 指向顶层评论）
  const topComments = comments.filter((c) => !c.parent_id)
  const repliesMap = new Map<string, CommentRow[]>()
  for (const c of comments) {
    if (c.parent_id) {
      const list = repliesMap.get(c.parent_id) || []
      list.push(c)
      repliesMap.set(c.parent_id, list)
    }
  }

  return (
    <SiteShell
      active="posts"
      title={`${post.title} - XTcer`}
      description={description}
      canonicalPath={`/posts/${post.id}`}
      schema={schemas}
    >
      <div class="read-progress" id="read-progress" aria-hidden="true" />

      <div class="container-xt py-7 pb-16" data-post-id={post.id}>
        {/* Breadcrumb */}
        <nav class="flex items-center gap-2 text-xs text-[var(--text-muted)] mb-6" aria-label="面包屑">
          <a href="/" class="hover:text-[var(--text)]">首页</a>
          <span>/</span>
          <a href="/posts" class="hover:text-[var(--text)]">深度文章</a>
          <span>/</span>
          <span class="text-[var(--text-secondary)] truncate">{post.title}</span>
        </nav>

        <div class="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Main Article Column */}
          <article class="lg:col-span-8 xl:col-span-9 min-w-0">
            <header class="pb-6 mb-7 border-b border-[var(--border)]">
              {post.tags.length > 0 && (
                <div class="flex flex-wrap gap-1.5 mb-3.5">
                  {post.tags.map((t) => (
                    <a href={`/tags/${tagSlug(t)}`} class="tone-pill tone-blue hover:brightness-110" rel="tag">
                      #{t}
                    </a>
                  ))}
                </div>
              )}

              <h1 class="font-display text-2xl sm:text-3xl md:text-[2.15rem] font-bold tracking-tight leading-tight text-[var(--text)] mb-4">
                {post.title}
              </h1>

              <div class="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-[var(--text-muted)] font-mono-xt">
                <a href="/authors/xtcer" class="font-sans font-medium text-[var(--text-secondary)] hover:text-[var(--primary)]">
                  {author}
                </a>
                <span>·</span>
                <time datetime={post.created_at}>{formatDate(post.created_at, 'long')}</time>
                {updatedAt !== post.created_at && (
                  <>
                    <span>·</span>
                    <span>更新于 {formatDate(updatedAt, 'short')}</span>
                  </>
                )}
                <span>·</span>
                <span>{readTime} 分钟阅读 ({wordCount} 字)</span>
                <span>·</span>
                <span id="view-count">{post.views || 0} 次浏览</span>
              </div>
            </header>

            {/* Rendered Markdown Body */}
            <div class="xt-prose" id="article-prose">
              {raw(sanitizeHtml(htmlContent))}
            </div>

            {/* Auto-extracted FAQ */}
            {faqItems.length > 0 && (
              <section class="mt-10 pt-8 border-t border-[var(--border)]">
                <h2 class="font-display text-lg font-bold mb-4">常见问题快览</h2>
                <div class="space-y-2.5">
                  {faqItems.map((faq) => (
                    <details class="xt-card px-4 py-3 group">
                      <summary class="cursor-pointer font-medium text-sm text-[var(--text)] select-none list-none flex items-center justify-between gap-3">
                        <span>{faq.question}</span>
                        <span class="text-[var(--text-muted)] text-xs">+</span>
                      </summary>
                      <p class="mt-2.5 text-sm text-[var(--text-secondary)] leading-relaxed">{faq.answer}</p>
                    </details>
                  ))}
                </div>
              </section>
            )}

            {/* Built-in Comments with 1-level Replies */}
            <section class="mt-12 pt-8 border-t border-[var(--border)]" id="comments">
              <div class="flex items-center justify-between mb-5">
                <h2 class="font-display text-xl font-bold flex items-center gap-2">
                  <span>讨论与评论</span>
                  <span class="tone-pill tone-muted font-mono-xt" id="comment-count">{comments.length}</span>
                </h2>
                <span class="text-xs text-[var(--text-muted)]">自建评论 · 零第三方脚本</span>
              </div>

              <form id="comment-form" class="xt-card p-4 sm:p-5 mb-6 space-y-3" autocomplete="off">
                <input type="hidden" id="comment-parent" name="parent" value="" />
                <div id="reply-banner" class="hidden items-center justify-between px-3 py-1.5 rounded bg-[var(--bg-subtle)] border border-[var(--border)] text-xs text-[var(--text-secondary)]">
                  <span id="reply-target-label">正在回复…</span>
                  <button type="button" id="cancel-reply" class="text-[var(--primary)] hover:underline cursor-pointer">取消回复</button>
                </div>
                <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <input
                    type="text"
                    id="comment-author"
                    name="author"
                    class="xt-input"
                    placeholder="你的昵称 *"
                    maxlength={24}
                    required
                  />
                </div>
                <textarea
                  id="comment-content"
                  name="content"
                  class="xt-textarea"
                  rows={4}
                  maxlength={1000}
                  placeholder="写下你的观点、勘误或补充…"
                  required
                />
                <div class="flex flex-wrap items-center justify-between gap-2">
                  <span id="comment-hint" class="text-xs text-[var(--text-muted)]">无需登录 · 同一 IP 每 10 分钟最多 5 条</span>
                  <button type="submit" id="comment-submit" class="xt-btn xt-btn-primary">发表评论</button>
                </div>
              </form>

              <ul id="comment-list" class="space-y-3">
                {topComments.length === 0 ? (
                  <li class="comment-empty xt-card p-6 text-center text-sm text-[var(--text-muted)]">
                    还没有评论，欢迎抢占沙发。
                  </li>
                ) : (
                  topComments.map((c) => {
                    const children = repliesMap.get(c.id) || []
                    return (
                      <li class="xt-card p-4" data-comment-id={c.id}>
                        <div class="flex items-center justify-between gap-2 mb-2">
                          <div class="flex items-center gap-2">
                            <span class="w-6 h-6 rounded-full bg-[var(--surface-2)] border border-[var(--border)] inline-flex items-center justify-center text-xs font-bold text-[var(--primary)]">
                              {c.author.slice(0, 1).toUpperCase()}
                            </span>
                            <span class="text-sm font-semibold text-[var(--text)]">{c.author}</span>
                            <time class="text-xs text-[var(--text-muted)] font-mono-xt" datetime={c.created_at}>
                              {formatDate(c.created_at, 'datetime')}
                            </time>
                          </div>
                          <button
                            type="button"
                            class="text-xs text-[var(--text-muted)] hover:text-[var(--primary)] cursor-pointer reply-btn"
                            data-reply-id={c.id}
                            data-reply-author={c.author}
                          >
                            回复
                          </button>
                        </div>
                        <p class="text-sm text-[var(--text-secondary)] leading-relaxed whitespace-pre-wrap">{c.content}</p>

                        {children.length > 0 && (
                          <ul class="mt-3 pt-3 pl-4 border-t border-[var(--border)] border-l-2 border-l-[var(--border-strong)] space-y-2.5">
                            {children.map((r) => (
                              <li data-comment-id={r.id}>
                                <div class="flex items-center gap-2 mb-1">
                                  <span class="text-xs font-semibold text-[var(--text)]">{r.author}</span>
                                  <time class="text-[11px] text-[var(--text-muted)] font-mono-xt" datetime={r.created_at}>
                                    {formatDate(r.created_at, 'datetime')}
                                  </time>
                                </div>
                                <p class="text-xs sm:text-sm text-[var(--text-secondary)] leading-relaxed whitespace-pre-wrap">
                                  {r.content}
                                </p>
                              </li>
                            ))}
                          </ul>
                        )}
                      </li>
                    )
                  })
                )}
              </ul>
            </section>

            {/* Related Posts */}
            {relatedPosts.length > 0 && (
              <section class="mt-12 pt-8 border-t border-[var(--border)]">
                <div class="flex items-center justify-between mb-4">
                  <h2 class="font-display text-xl font-bold">相关推荐</h2>
                  <a href="/posts" class="text-xs text-[var(--primary)] hover:underline">更多文章 →</a>
                </div>
                <div class="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                  {relatedPosts.slice(0, 4).map((rp) => (
                    <PostCard post={rp} />
                  ))}
                </div>
              </section>
            )}
          </article>

          {/* Right Sticky Sidebar: TOC + Latest Posts */}
          <aside class="lg:col-span-4 xl:col-span-3 space-y-5 lg:sticky lg:top-[calc(var(--nav-height)+1.25rem)]">
            {tocItems.length > 0 && (
              <div class="xt-card p-4">
                <div class="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-3">文章目录</div>
                <nav class="flex flex-col gap-1 max-h-[50vh] overflow-y-auto pr-1" id="toc-nav">
                  {tocItems.map((item) => (
                    <a
                      href={`#${item.slug}`}
                      class={`toc-link block py-1 px-2 rounded text-xs text-[var(--text-secondary)] hover:text-[var(--text)] hover:bg-[var(--surface-2)] transition-colors border-l-2 border-transparent ${item.level === 3 ? 'pl-5' : ''}`}
                    >
                      {item.text}
                    </a>
                  ))}
                </nav>
              </div>
            )}

            {otherPosts.length > 0 && (
              <div class="xt-card p-4">
                <div class="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-3">近期更新</div>
                <div class="space-y-2.5">
                  {otherPosts.slice(0, 6).map((p) => (
                    <a href={`/posts/${p.id}`} class="block group">
                      <div class="text-xs font-medium text-[var(--text-secondary)] group-hover:text-[var(--primary)] line-clamp-2 leading-snug">
                        {p.title}
                      </div>
                      <div class="text-[11px] text-[var(--text-muted)] font-mono-xt mt-0.5">
                        {formatDate(p.created_at, 'short')}{p.views > 0 ? ` · ${p.views} 浏览` : ''}
                      </div>
                    </a>
                  ))}
                </div>
              </div>
            )}
          </aside>
        </div>
      </div>
    </SiteShell>
  )
}
