/**
 * 分类聚合页：/tags、/tags/:tag、/topics/:topic、/authors/:name。
 */
import type { FC } from 'hono/jsx'
import { SiteShell } from '../Layout'
import { FeedCard, FeedWireRow, PostCard, type FeedCardItem, type PostCardItem } from '../components'
import type { TagStat } from '../../lib/store'
import { SITE_URL, TOPIC_LIST, tagSlug, type TopicConfig } from '../../lib/content'

// ---------------------------------------------------------------- /tags

export const TagsIndexPage: FC<{
  tags: TagStat[]
  totalItems: number
  degraded?: boolean
}> = ({ tags, totalItems, degraded = false }) => {
  const maxCount = tags[0]?.count || 1
  const schema = {
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    name: '全部标签 - XTcer',
    url: `${SITE_URL}/tags`,
    numberOfItems: tags.length,
  }

  return (
    <SiteShell
      active="tags"
      title="全部标签索引 - XTcer"
      description={`XTcer 技术标签索引，共 ${tags.length} 个标签、${totalItems} 篇相关内容，覆盖 AI、安全漏洞、云服务与开源工具。`}
      canonicalPath="/tags"
      schema={schema}
      degraded={degraded}
    >
      <div class="container-xt py-8 pb-14">
        <header class="mb-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <div class="text-xs font-mono-xt uppercase tracking-wider text-[var(--primary)] mb-1">TAXONOMY INDEX</div>
            <h1 class="font-display text-3xl sm:text-4xl font-bold tracking-tight mb-2">标签索引</h1>
            <p class="text-sm text-[var(--text-secondary)]">共 {tags.length} 个标签 · {totalItems} 条关联内容 · 索引点查秒级聚合</p>
          </div>
          <div class="w-full sm:w-64">
            <input type="search" id="tag-filter-input" class="xt-input" placeholder="实时筛选标签…" autocomplete="off" />
          </div>
        </header>

        {/* Tag Cloud */}
        <div class="xt-card p-5 mb-8 flex flex-wrap gap-2" id="tags-cloud">
          {tags.slice(0, 140).map((item) => {
            const tone = item.count >= 25 ? 'tone-blue' : item.count >= 10 ? 'tone-violet' : item.count >= 4 ? 'tone-cyan' : 'tone-muted'
            return (
              <a
                href={`/tags/${tagSlug(item.tag)}`}
                class={`tag-filter-item tone-pill ${tone} py-1 px-3 text-xs hover:scale-[1.03] transition-transform`}
                data-tag-name={item.tag.toLowerCase()}
              >
                <span>#{item.tag}</span>
                <span class="font-mono-xt opacity-70">{item.count}</span>
              </a>
            )
          })}
          {tags.length === 0 && <span class="text-sm text-[var(--text-muted)]">暂无标签数据。</span>}
        </div>

        {/* Popularity Ranking Table */}
        {tags.length > 0 && (
          <section>
            <h2 class="font-display text-lg font-bold mb-3">热门标签排行</h2>
            <div class="xt-card divide-y divide-[var(--border)] overflow-hidden" id="tags-ranking">
              {tags.slice(0, 80).map((item, i) => (
                <a
                  href={`/tags/${tagSlug(item.tag)}`}
                  class="tag-filter-item flex items-center gap-4 px-4 py-2.5 hover:bg-[var(--surface-hover)] transition-colors"
                  data-tag-name={item.tag.toLowerCase()}
                >
                  <span class="w-7 text-right text-xs font-mono-xt text-[var(--text-muted)]">#{i + 1}</span>
                  <span class="min-w-[120px] text-sm font-medium text-[var(--text)]">{item.tag}</span>
                  <div class="flex-1 h-1.5 rounded-full bg-[var(--bg-subtle)] overflow-hidden">
                    <div
                      class="h-full rounded-full"
                      style={`width:${Math.max(4, Math.round((item.count / maxCount) * 100))}%;background:linear-gradient(90deg,var(--primary),var(--accent))`}
                    />
                  </div>
                  <span class="w-16 text-right text-xs font-mono-xt text-[var(--text-muted)]">{item.count} 条</span>
                </a>
              ))}
            </div>
          </section>
        )}
      </div>
    </SiteShell>
  )
}

// ---------------------------------------------------------------- /tags/:tag

export const TagDetailPage: FC<{
  tag: string
  posts: PostCardItem[]
  feeds: FeedCardItem[]
  relatedTags: Array<[string, number]>
  countLabel: string
}> = ({ tag, posts, feeds, relatedTags, countLabel }) => {
  const schema = {
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    name: `${tag} 相关内容 - XTcer`,
    url: `${SITE_URL}/tags/${tagSlug(tag)}`,
    numberOfItems: posts.length + feeds.length,
  }

  return (
    <SiteShell
      active="tags"
      title={`#${tag} 相关文章与情报 - XTcer`}
      description={`查看 XTcer 关于「${tag}」的技术文章与前沿情报，共 ${countLabel} 条内容。`}
      canonicalPath={`/tags/${tagSlug(tag)}`}
      schema={schema}
    >
      <div class="container-xt py-8 pb-14">
        <nav class="flex items-center gap-2 text-xs text-[var(--text-muted)] mb-5">
          <a href="/" class="hover:text-[var(--text)]">首页</a>
          <span>/</span>
          <a href="/tags" class="hover:text-[var(--text)]">标签</a>
          <span>/</span>
          <span class="text-[var(--text)] font-medium">#{tag}</span>
        </nav>

        <header class="mb-8">
          <h1 class="font-display text-3xl sm:text-4xl font-bold tracking-tight mb-2">#{tag}</h1>
          <p class="text-sm text-[var(--text-secondary)]">共 {countLabel} 篇相关内容（{posts.length} 篇文章 · {feeds.length} 条情报）</p>

          {relatedTags.length > 0 && (
            <div class="flex flex-wrap items-center gap-1.5 mt-4">
              <span class="text-xs text-[var(--text-muted)] mr-1">相关标签</span>
              {relatedTags.map(([t, c]) => (
                <a href={`/tags/${tagSlug(t)}`} class="tone-pill tone-muted hover:text-[var(--primary)] hover:border-[var(--primary)]">
                  #{t} <span class="font-mono-xt opacity-65">{c}</span>
                </a>
              ))}
            </div>
          )}
        </header>

        {posts.length > 0 && (
          <section class="mb-10">
            <h2 class="font-display text-xl font-bold mb-4 flex items-center gap-2">
              深度文章 <span class="tone-pill tone-muted font-mono-xt">{posts.length}</span>
            </h2>
            <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {posts.map((p) => (
                <PostCard post={p} />
              ))}
            </div>
          </section>
        )}

        {feeds.length > 0 && (
          <section>
            <h2 class="font-display text-xl font-bold mb-4 flex items-center gap-2">
              前沿情报 <span class="tone-pill tone-muted font-mono-xt">{feeds.length}</span>
            </h2>
            <div class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
              {feeds.map((f) => (
                <FeedCard feed={f} />
              ))}
            </div>
          </section>
        )}
      </div>
    </SiteShell>
  )
}

// ---------------------------------------------------------------- /topics/:topic

export const TopicPage: FC<{
  topic: TopicConfig
  posts: PostCardItem[]
  feeds: FeedCardItem[]
  degraded?: boolean
}> = ({ topic, posts, feeds, degraded = false }) => {
  const schema = {
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    name: topic.h1,
    description: topic.schemaDesc,
    url: `${SITE_URL}/topics/${topic.slug}`,
    numberOfItems: posts.length + feeds.length,
  }

  return (
    <SiteShell
      active="topics"
      title={topic.title}
      description={topic.description}
      canonicalPath={`/topics/${topic.slug}`}
      schema={schema}
      degraded={degraded}
    >
      <div class="container-xt py-8 pb-14">
        <header class="mb-7">
          <div class="flex items-center gap-2 mb-2">
            <span class={`tone-pill tone-${topic.tone}`}>TOPIC CHANNEL</span>
            <span class="text-xs font-mono-xt text-[var(--text-muted)]">{posts.length + feeds.length} 条内容</span>
          </div>
          <h1 class="font-display text-3xl sm:text-4xl font-bold tracking-tight mb-2">{topic.h1}</h1>
          <p class="text-sm text-[var(--text-secondary)] max-w-2xl mb-5">{topic.description}</p>

          {/* Topic Switcher */}
          <div class="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1 mb-4">
            {TOPIC_LIST.map((t) => (
              <a
                href={`/topics/${t.slug}`}
                class={`xt-btn xt-btn-sm rounded-full ${t.slug === topic.slug ? 'xt-btn-primary' : ''}`}
              >
                {t.shortLabel}
              </a>
            ))}
          </div>

          <div class="flex flex-wrap gap-1.5">
            {topic.tags.map((t) => (
              <a href={`/tags/${tagSlug(t)}`} class="tone-pill tone-muted hover:text-[var(--primary)] hover:border-[var(--primary)]">
                #{t}
              </a>
            ))}
          </div>
        </header>

        {posts.length > 0 && (
          <section class="mb-10">
            <h2 class="font-display text-xl font-bold mb-4 flex items-center gap-2">
              深度文章 <span class="tone-pill tone-muted font-mono-xt">{posts.length}</span>
            </h2>
            <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {posts.map((p) => (
                <PostCard post={p} />
              ))}
            </div>
          </section>
        )}

        {feeds.length > 0 && (
          <section>
            <h2 class="font-display text-xl font-bold mb-4 flex items-center gap-2">
              实时情报 <span class="tone-pill tone-muted font-mono-xt">{feeds.length}</span>
            </h2>
            <div class="xt-card overflow-hidden">
              {feeds.map((f) => (
                <FeedWireRow feed={f} />
              ))}
            </div>
          </section>
        )}

        {posts.length === 0 && feeds.length === 0 && (
          <div class="xt-card p-12 text-center text-sm text-[var(--text-muted)]">该专题暂无内容，敬请期待。</div>
        )}
      </div>
    </SiteShell>
  )
}

// ---------------------------------------------------------------- /authors/:name

export const AuthorPage: FC<{
  author: {
    slug: string
    name: string
    title: string
    bio: string
    avatar: string
    expertise: string[]
    social: { github?: string; twitter?: string }
  }
  posts: PostCardItem[]
}> = ({ author, posts }) => {
  const totalViews = posts.reduce((s, p) => s + (p.views || 0), 0)
  const schema = {
    '@context': 'https://schema.org',
    '@type': 'ProfilePage',
    name: `${author.name} - XTcer`,
    url: `${SITE_URL}/authors/${author.slug}`,
    mainEntity: {
      '@type': 'Person',
      name: author.name,
      jobTitle: author.title,
      description: author.bio,
      knowsAbout: author.expertise,
    },
  }

  return (
    <SiteShell
      active="none"
      title={`${author.name} - XTcer 作者`}
      description={author.bio}
      canonicalPath={`/authors/${author.slug}`}
      schema={schema}
    >
      <div class="container-xt py-8 pb-14 max-w-5xl">
        <header class="xt-card p-6 sm:p-8 mb-8">
          <div class="flex flex-col sm:flex-row sm:items-center gap-5 mb-5">
            <div class="w-16 h-16 rounded-2xl flex items-center justify-center font-display text-2xl font-bold text-white shrink-0" style="background:linear-gradient(135deg,var(--primary),var(--accent))">
              {author.avatar}
            </div>
            <div class="flex-1">
              <h1 class="font-display text-2xl sm:text-3xl font-bold">{author.name}</h1>
              <p class="text-sm text-[var(--text-muted)]">{author.title}</p>
            </div>
            <div class="flex gap-5 font-mono-xt">
              <div>
                <div class="font-display text-xl font-bold">{posts.length}</div>
                <div class="text-xs text-[var(--text-muted)]">文章</div>
              </div>
              <div>
                <div class="font-display text-xl font-bold">{totalViews.toLocaleString()}</div>
                <div class="text-xs text-[var(--text-muted)]">总浏览</div>
              </div>
            </div>
          </div>

          <p class="text-sm text-[var(--text-secondary)] leading-relaxed mb-4">{author.bio}</p>

          <div class="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-[var(--border)]">
            <div class="flex flex-wrap gap-1.5">
              {author.expertise.map((e) => (
                <span class="tone-pill tone-blue">#{e}</span>
              ))}
            </div>
            <div class="flex gap-2">
              {author.social.github && (
                <a href={author.social.github} target="_blank" rel="noopener" class="xt-btn xt-btn-xs">GitHub</a>
              )}
              {author.social.twitter && (
                <a href={author.social.twitter} target="_blank" rel="noopener" class="xt-btn xt-btn-xs">Twitter / X</a>
              )}
            </div>
          </div>
        </header>

        <section>
          <h2 class="font-display text-xl font-bold mb-4">发布的深度文章</h2>
          {posts.length > 0 ? (
            <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {posts.map((p) => (
                <PostCard post={p} />
              ))}
            </div>
          ) : (
            <div class="xt-card p-10 text-center text-sm text-[var(--text-muted)]">暂无文章。</div>
          )}
        </section>
      </div>
    </SiteShell>
  )
}
