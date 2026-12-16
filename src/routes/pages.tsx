/**
 * 全部公开页面路由 + /sitemap.xml + /rss.xml + /theme.css。
 * - 并发 Promise.all 查询，最小化 TTFB
 * - 全链路 safeQuery 降级保护（D1 限流时不白屏）
 * - 零 Astro 运行时，直接输出语义化 HTML5
 */
import { Hono } from 'hono'
import { marked } from 'marked'
import type { AppConfig } from '../types'
import { cookieJar } from '../lib/auth'
import { getAccountOverview, resolveCurrentUser } from '../lib/accounts'
import { listUserFeedbackTickets } from '../lib/engagement'
import { safeQuery } from '../lib/cache'
import {
  FEED_TYPES,
  SITE_URL,
  TOPICS,
  TOPIC_LIST,
  stripMarkdown,
  tagSlug,
} from '../lib/content'
import { catLabel } from '../lib/deal-categories'
import { FREEBIE_META, resolveFreebie, type FreebieKind } from '../lib/freebie'
import { resolveSalt } from '../lib/interactions'
import { monthlyCny } from '../lib/price.mjs'
import { getRelatedPosts } from '../lib/related-posts'
import {
  getFileBySlug,
  getOtherPosts,
  getPost,
  getSetting,
  getSiteCounts,
  getTagStats,
  listComments,
  listDeals,
  listFeedsByTag,
  listFeedsByTypes,
  listFeedsPage,
  listLikeCounts,
  listLinks,
  listPostsByAnyTag,
  listPostsByTag,
  listPostsPageLite,
  listRecentFeeds,
  listRecentPosts,
  listSitemapPosts,
  listTagVocabulary,
  type CommentRow,
} from '../lib/store'
import { THEME_DEFAULTS, normalizeTheme, themeCss } from '../lib/theme'
import {
  DIFFICULTY_META,
  DIFFICULTY_RANK,
  paymentRank,
  resolveCuration,
  type Difficulty,
} from '../data/deal-curation'
import { FESTIVALS, dealMatchesFestival, isFestivalActive } from '../data/festivals'

import { HomePage } from '../ui/pages/home'
import { DealsPage } from '../ui/pages/deals'
import { FeedsPage } from '../ui/pages/feeds'
import { PostDetailPage, PostsArchivePage } from '../ui/pages/posts'
import { AuthorPage, TagDetailPage, TagsIndexPage, TopicPage } from '../ui/pages/taxonomy'
import { AccountPage, AuthPage } from '../ui/pages/account'
import { AboutPage, ContactPage, PrivacyPage, ShareFilePage, TosPage } from '../ui/pages/static'

const pages = new Hono<AppConfig>()

const AUTHORS: Record<string, {
  slug: string
  name: string
  title: string
  bio: string
  avatar: string
  expertise: string[]
  social: { github?: string; twitter?: string }
}> = {
  xtcer: {
    slug: 'xtcer',
    name: 'XTcer',
    title: '技术编辑 · 独立开发者',
    bio: '长期关注 AI 工程、网络安全、云原生与高性价比边缘架构，致力于将前沿技术动态沉淀为简洁高信噪比的知识与资源。',
    avatar: 'XT',
    expertise: ['人工智能', '网络安全', '云计算', '开源开发', '边缘架构'],
    social: { github: 'https://github.com/xtccoding', twitter: 'https://twitter.com/xt_cer' },
  },
}

function xmlEscape(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

// ---------------------------------------------------------------- / (首页)

pages.get('/', async (c) => {
  const env = c.env
  const [postsRes, countsRes, linksRes, feedsRes, dealsRes, bannerRes, tagsRes] = await Promise.all([
    safeQuery(() => listRecentPosts(6, env), [], 'home:posts'),
    safeQuery(() => getSiteCounts(env), { posts: 0, feeds: 0, deals: 0, links: 0, feedTypes: {}, updatedAt: '' }, 'home:counts'),
    safeQuery(() => listLinks(env), [], 'home:links'),
    safeQuery(() => listRecentFeeds(16, env), [], 'home:feeds'),
    safeQuery(() => listDeals({ includeExpired: false }, env), [], 'home:deals'),
    safeQuery(() => getSetting<any>('banner', env), null, 'home:banner'),
    safeQuery(() => getTagStats(env), { tags: [], totalItems: 0, updatedAt: '' }, 'home:tags'),
  ])

  const degraded = postsRes.degraded || countsRes.degraded || feedsRes.degraded || dealsRes.degraded
  if (degraded) c.header('X-XTcer-Degraded', '1')
  const KIND_RANK: Record<string, number> = { full: 0, quota: 1, trial: 2 }

  const freebieDeals = (dealsRes.data || [])
    .map((d: any) => {
      const curation = resolveCuration(d.provider, d.product)
      return { ...d, curation, freebie: resolveFreebie(d, curation) }
    })
    .filter((d: any) => d.freebie.isFree && !d.curation.reference)
    .sort(
      (a: any, b: any) =>
        (KIND_RANK[a.freebie.kind] ?? 3) - (KIND_RANK[b.freebie.kind] ?? 3) ||
        a.provider.localeCompare(b.provider, 'zh-Hans-CN'),
    )

  const byKind = (k: string) => freebieDeals.filter((d: any) => d.freebie.kind === k)
  const fullList = byKind('full')
  const quotaList = byKind('quota')
  const trialList = byKind('trial')

  // 挑选最具代表性的「今日头牌免费福利」（优先有编者推荐、非纯静态镜像、配置信息丰富的云/AI 资源）
  const spotlightScore = (d: any) => {
    let score = d.freebie.kind === 'full' ? 30 : d.freebie.kind === 'quota' ? 20 : 10
    if (d.curation?.highlight) score += 25
    if (d.curation?.badges?.length) score += 10
    if (d.freebie?.noCard) score += 12
    if (d.category === 'ai' || d.category === 'cloud' || d.category === 'vps' || d.category === 'serverless') score += 15
    if (d.config && String(d.config).length > 18) score += 8
    if (d.notes && String(d.notes).length > 18) score += 6
    if (d.curation?.caveats?.length) score -= 4
    return score
  }
  const rankedSpotlights = [...freebieDeals].sort(
    (a, b) => spotlightScore(b) - spotlightScore(a) || a.provider.localeCompare(b.provider, 'zh-Hans-CN'),
  )
  const spotlightDeal = rankedSpotlights[0] || null
  const spotlightQuick = rankedSpotlights.slice(1, 3)

  // 首页精选 12 个免费福利：按 完全免费 / 免费额度 / 限时试用 均衡抽样，避免首位与头牌重复
  const balanced: any[] = []
  const seenIds = new Set<string>(spotlightDeal ? [spotlightDeal.id] : [])
  const pushUnique = (list: any[], cap: number) => {
    let added = 0
    for (const item of list) {
      if (added >= cap) break
      if (seenIds.has(item.id)) continue
      seenIds.add(item.id)
      balanced.push(item)
      added++
    }
  }
  pushUnique(fullList, 5)
  pushUnique(quotaList, 4)
  pushUnique(trialList, 3)
  if (balanced.length < 12) pushUnique(freebieDeals, 12 - balanced.length)

  return c.html(
    <HomePage
      posts={postsRes.data}
      postCount={countsRes.data.posts || postsRes.data.length}
      feedCount={countsRes.data.feeds || feedsRes.data.length}
      recentFeeds={feedsRes.data}
      todayFreebies={balanced}
      spotlightDeal={spotlightDeal}
      spotlightQuick={spotlightQuick}
      freebieTotal={freebieDeals.length}
      fullFreeCount={fullList.length}
      quotaFreeCount={quotaList.length}
      trialFreeCount={trialList.length}
      topTags={tagsRes.data.tags.slice(0, 18)}
      totalTagCount={tagsRes.data.tags.length}
      links={linksRes.data}
      banner={bannerRes.data}
      degraded={degraded}
    />,
  )
})

// ---------------------------------------------------------------- /deals

pages.get('/deals', async (c) => {
  const PAGE_SIZE = 24
  const SORT_HINTS: Record<string, string> = {
    difficulty: '完全免费 → 免费额度 → 试用，同档内越好领越靠前',
    price: '按月付人民币折算从低到高排序，按量/模糊价排在末尾',
    payment: '完全免费 → 微信 → 支付宝 → 银联 → 信用卡 → PayPal',
    provider: '按云厂商分组，便于同厂横向比价',
  }
  const VIEWS = ['card', 'table'] as const
  const SORTS = ['difficulty', 'price', 'payment', 'provider'] as const
  const FREE_TABS = ['all', 'full', 'quota', 'trial', 'paid'] as const

  const pick = (v: string | undefined, allowed: readonly string[], fb: string) =>
    v && allowed.includes(v) ? v : fb

  const view = pick(c.req.query('view'), VIEWS, 'card')
  const sort = pick(c.req.query('sort'), SORTS, 'difficulty')
  const freeTab = pick(c.req.query('f'), FREE_TABS, 'all')
  const catRaw = (c.req.query('cat') || '').trim()
  const pageParam = parseInt(c.req.query('page') || '1', 10)
  const requestedPage = Number.isFinite(pageParam) && pageParam > 0 ? pageParam : 1

  const [dealsRes, likesRes] = await Promise.all([
    safeQuery(() => listDeals({ includeExpired: false }, c.env), [], 'deals:list'),
    safeQuery(() => listLikeCounts(c.env), {} as Record<string, number>, 'deals:likes'),
  ])

  const deals = dealsRes.data.map((d) => {
    const curation = resolveCuration(d.provider, d.product)
    return { ...d, curation, freebie: resolveFreebie(d, curation) }
  })

  const referenceDeals = deals.filter((d) => d.curation.reference)
  const mainDeals = deals.filter((d) => !d.curation.reference)
  const freeDeals = mainDeals.filter((d) => d.freebie.isFree)
  const paidDeals = mainDeals.filter((d) => !d.freebie.isFree)
  const freeKind = (k: FreebieKind) => freeDeals.filter((d) => d.freebie.kind === k)

  const freeTabs = [
    { key: 'all', label: '全部免费', count: freeDeals.length },
    { key: 'full', label: FREEBIE_META.full.label, count: freeKind('full').length },
    { key: 'quota', label: FREEBIE_META.quota.label, count: freeKind('quota').length },
    { key: 'trial', label: FREEBIE_META.trial.label, count: freeKind('trial').length },
    { key: 'paid', label: '付费优惠', count: paidDeals.length },
  ] as const

  const isReferenceTab = catRaw === 'reference'
  const festMatch = catRaw.match(/^festival-(.+)$/)
  const festivalMeta = festMatch ? FESTIVALS.find((f) => f.id === festMatch[1]) || null : null
  const isFestivalTab = !!festivalMeta && isFestivalActive(festivalMeta)

  const festivalCounts: Record<string, number> = {}
  for (const f of FESTIVALS) {
    festivalCounts[f.id] = mainDeals.filter((d) => dealMatchesFestival(d, f)).length
  }

  const baseList = isReferenceTab
    ? referenceDeals
    : isFestivalTab
      ? mainDeals.filter((d) => dealMatchesFestival(d, festivalMeta!))
      : freeTab === 'paid'
        ? paidDeals
        : freeTab === 'all'
          ? freeDeals
          : freeKind(freeTab as FreebieKind)

  const allCategories = [...new Set(baseList.map((d) => d.category))]
  const catOrder = ['compute', 'nat', 'container', 'shared', 'hosting', 'tunnel', 'cdn', 'storage', 'database', 'domain', 'ai', 'ai_tool', 'api', 'other']
  const categories = [...catOrder.filter((x) => allCategories.includes(x)), ...allCategories.filter((x) => !catOrder.includes(x))]
  const cat = isReferenceTab || isFestivalTab || allCategories.includes(catRaw) ? catRaw : ''

  const filtered = cat && !isReferenceTab && !isFestivalTab ? baseList.filter((d) => d.category === cat) : baseList
  const priceKey = (d: (typeof deals)[number]) => monthlyCny(d.price) ?? Number.MAX_SAFE_INTEGER
  const payKey = (d: (typeof deals)[number]) => paymentRank(d.curation.payments, d.curation.freeNoCard)
  const FREE_RANK: Record<FreebieKind, number> = { full: 0, quota: 1, trial: 2 }
  const freeRank = (d: (typeof deals)[number]) => (d.freebie.kind ? FREE_RANK[d.freebie.kind] : 3)

  const sorted = [...filtered].sort((a, b) => {
    if (sort === 'price') return priceKey(a) - priceKey(b)
    if (sort === 'payment') return payKey(a) - payKey(b) || priceKey(a) - priceKey(b)
    if (sort === 'provider') return a.provider.localeCompare(b.provider, 'zh-Hans-CN') || priceKey(a) - priceKey(b)
    return (
      freeRank(a) - freeRank(b) ||
      DIFFICULTY_RANK[a.curation.difficulty] - DIFFICULTY_RANK[b.curation.difficulty] ||
      payKey(a) - payKey(b) ||
      priceKey(a) - priceKey(b)
    )
  })

  const total = sorted.length
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE))
  const page = Math.min(requestedPage, totalPages)
  const pageItems = sorted.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)

  const makeUrl = (o: { view?: string; sort?: string; f?: string; cat?: string; page?: number } = {}) => {
    const v = o.view ?? view
    const s = o.sort ?? sort
    const ft = o.f ?? freeTab
    const ct = o.cat ?? cat
    const p = o.page ?? page
    const qs = new URLSearchParams()
    if (v !== 'card') qs.set('view', v)
    if (s !== 'difficulty') qs.set('sort', s)
    if (ft !== 'all' && ct !== 'reference') qs.set('f', ft)
    if (ct) qs.set('cat', ct)
    if (p > 1) qs.set('page', String(p))
    const str = qs.toString()
    return str ? `/deals?${str}` : '/deals'
  }

  const groupedSections =
    sort === 'difficulty' && !isReferenceTab && !isFestivalTab
      ? (freeTab === 'paid'
          ? (['easy', 'medium', 'hard'] as Difficulty[]).map((key) => ({
              key,
              meta: DIFFICULTY_META[key],
              items: pageItems.filter((d) => d.curation.difficulty === key),
            }))
          : (['full', 'quota', 'trial'] as FreebieKind[]).map((key) => ({
              key,
              meta: FREEBIE_META[key],
              items: pageItems.filter((d) => d.freebie.kind === key),
            }))
        ).filter((s) => s.items.length > 0)
      : null

  const saltReady = resolveSalt(c.env) !== null
  const likesEnabled = !likesRes.degraded && saltReady

  const schema = {
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    name: '免费福利 · 云服务免费额度 - XTcer',
    url: `${SITE_URL}/deals`,
    numberOfItems: total,
  }

  if (dealsRes.degraded) c.header('X-XTcer-Degraded', '1')
  return c.html(
    <DealsPage
      view={view}
      sort={sort}
      sortHint={SORT_HINTS[sort] || ''}
      freeTab={freeTab}
      cat={cat}
      isReferenceTab={isReferenceTab}
      isFestivalTab={isFestivalTab}
      festivalMeta={festivalMeta}
      festivalCounts={festivalCounts}
      freeTabs={freeTabs}
      categories={categories}
      groupedSections={groupedSections}
      pageItems={pageItems}
      page={page}
      totalPages={totalPages}
      total={total}
      pageSize={PAGE_SIZE}
      likeCounts={likesRes.data}
      likesEnabled={likesEnabled}
      saltReady={saltReady}
      schema={schema}
      makeUrl={makeUrl}
      degraded={dealsRes.degraded}
    />,
  )
})

// ---------------------------------------------------------------- /feeds

pages.get('/feeds', async (c) => {
  const PAGE_SIZE = 24
  const validTypes = new Set(FEED_TYPES.map((t) => t.key))
  const rawType = c.req.query('type') || ''
  const activeType = validTypes.has(rawType) ? rawType : ''
  const pageParam = parseInt(c.req.query('page') || '1', 10)
  const requestedPage = Number.isFinite(pageParam) && pageParam > 0 ? pageParam : 1

  const countsRes = await safeQuery(
    () => getSiteCounts(c.env),
    { posts: 0, feeds: 0, deals: 0, links: 0, feedTypes: {} as Record<string, number>, updatedAt: '' },
    'feeds:counts',
  )
  const total = activeType ? (countsRes.data.feedTypes[activeType] ?? 0) : countsRes.data.feeds
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE))
  const page = Math.min(requestedPage, totalPages)
  const feedsRes = await safeQuery(
    () => listFeedsPage({ limit: PAGE_SIZE, offset: (page - 1) * PAGE_SIZE, type: activeType || null }, c.env),
    [],
    'feeds:page',
  )

  const degraded = countsRes.degraded || feedsRes.degraded
  if (degraded) c.header('X-XTcer-Degraded', '1')
  return c.html(
    <FeedsPage
      feeds={feedsRes.data}
      activeType={activeType}
      feedTypeCounts={countsRes.data.feedTypes}
      totalAll={countsRes.data.feeds}
      total={total}
      page={page}
      totalPages={totalPages}
      pageSize={PAGE_SIZE}
      degraded={degraded}
    />,
  )
})

// ---------------------------------------------------------------- /posts & /posts/:id

pages.get('/posts', async (c) => {
  const PAGE_SIZE = 24
  const pageParam = parseInt(c.req.query('page') || '1', 10)
  const requestedPage = Number.isFinite(pageParam) && pageParam > 0 ? pageParam : 1

  const countsRes = await safeQuery(
    () => getSiteCounts(c.env),
    { posts: 0, feeds: 0, deals: 0, links: 0, feedTypes: {}, updatedAt: '' },
    'posts:count',
  )
  const total = countsRes.data.posts
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE))
  const page = Math.min(requestedPage, totalPages)

  const postsRes = await safeQuery(
    () => listPostsPageLite(PAGE_SIZE, (page - 1) * PAGE_SIZE, c.env),
    [],
    'posts:page',
  )

  const degraded = countsRes.degraded || postsRes.degraded
  if (degraded) c.header('X-XTcer-Degraded', '1')
  return c.html(
    <PostsArchivePage
      posts={postsRes.data}
      total={total}
      page={page}
      totalPages={totalPages}
      pageSize={PAGE_SIZE}
      degraded={degraded}
    />,
  )
})

pages.get('/posts/:id', async (c) => {
  const id = c.req.param('id')
  const post = await getPost(id, c.env)
  if (!post) return c.redirect('/posts', 302)

  const postTags: string[] = post.tags || []

  // 全部并发拉取，彻底消除旧版串行等待
  const [commentsRes, otherRes, relatedRes, vocabRes] = await Promise.all([
    safeQuery<CommentRow[]>(() => listComments(post.id, c.env), [], 'post:comments'),
    safeQuery(() => getOtherPosts(post.id, 6, c.env), [], 'post:other'),
    safeQuery(() => getRelatedPosts(post.id, postTags, 4, c.env), [], 'post:related'),
    safeQuery(() => listTagVocabulary(c.env, 180), [], 'post:vocab'),
  ])

  const tocItems: Array<{ level: number; text: string; slug: string }> = []
  const renderer = new marked.Renderer()
  renderer.heading = function ({ text, depth }: { text: string; depth: number }) {
    const clean = text.replace(/<[^>]*>/g, '')
    const slug = clean.replace(/[^\w\u4e00-\u9fff]+/g, '-').replace(/^-|-$/g, '').toLowerCase() || `h-${tocItems.length + 1}`
    if (depth === 2 || depth === 3) tocItems.push({ level: depth, text: clean, slug })
    return `<h${depth} id="${slug}">${text}</h${depth}>`
  }

  let htmlContent = marked.parse(post.content || '', { renderer, async: false }) as string

  // 自动关键词内链（使用缓存词表，0 额外 DB 扫描）
  const allTags = new Set<string>([...postTags, ...vocabRes.data])
  const sortedWords = [...allTags].filter((w) => w.length >= 2).sort((a, b) => b.length - a.length)
  const replaced = new Set<string>()
  for (const word of sortedWords) {
    const key = word.toLowerCase()
    if (replaced.has(key)) continue
    const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    const re = new RegExp(`(?<![<\\/\\w])\\b(${escaped})\\b(?![^<]*>|[^<]*<\\/a>)`, 'i')
    if (re.test(htmlContent)) {
      htmlContent = htmlContent.replace(re, `<a href="/tags/${tagSlug(word)}" rel="tag">$1</a>`)
      replaced.add(key)
    }
    if (replaced.size >= 18) break
  }

  const plainText = stripMarkdown(post.content || '')
  const wordCount = plainText.length
  const readTime = Math.max(1, Math.ceil(wordCount / 400))
  const description = (post.summary || plainText).slice(0, 155)

  // 自动提取问答 FAQ
  const faqItems: Array<{ question: string; answer: string }> = []
  const qRe = /[？?]|^(什么是|如何|怎么|为什么|怎样|是什么|哪些|是否|能否)/
  for (const item of tocItems) {
    if (!qRe.test(item.text)) continue
    const after = htmlContent.split(`id="${item.slug}"`)[1] || ''
    const bodyStart = after.indexOf('>')
    if (bodyStart < 0) continue
    const rest = after.slice(bodyStart + 1)
    const nextIdx = rest.search(/<h[23][\s>]/i)
    const chunk = nextIdx > 0 ? rest.slice(0, nextIdx) : rest.slice(0, 480)
    const answer = chunk.replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim().slice(0, 260)
    if (answer.length > 20) faqItems.push({ question: item.text, answer })
  }

  const isSecurity = postTags.some((t) => /cve|vulnerability|exploit|security|漏洞|安全/i.test(t))
  const schemas: Record<string, any>[] = [
    {
      '@context': 'https://schema.org',
      '@type': isSecurity ? 'TechArticle' : 'Article',
      headline: post.title,
      description,
      datePublished: new Date(post.created_at).toISOString(),
      dateModified: new Date(post.updated_at || post.created_at).toISOString(),
      author: { '@type': 'Person', name: post.author || 'XTcer', url: `${SITE_URL}/authors/xtcer` },
      publisher: { '@type': 'Organization', name: 'XTcer', url: SITE_URL },
      mainEntityOfPage: { '@type': 'WebPage', '@id': `${SITE_URL}/posts/${post.id}` },
      wordCount,
      keywords: postTags.join(', '),
      inLanguage: 'zh-CN',
    },
  ]

  if (faqItems.length > 0) {
    schemas.push({
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: faqItems.map((f) => ({
        '@type': 'Question',
        name: f.question,
        acceptedAnswer: { '@type': 'Answer', text: f.answer },
      })),
    })
  }

  return c.html(
    <PostDetailPage
      post={post}
      htmlContent={htmlContent}
      tocItems={tocItems}
      faqItems={faqItems}
      comments={commentsRes.data}
      relatedPosts={relatedRes.data}
      otherPosts={otherRes.data}
      wordCount={wordCount}
      readTime={readTime}
      description={description}
      schemas={schemas}
    />,
  )
})

// ---------------------------------------------------------------- /tags & /tags/:tag

pages.get('/tags', async (c) => {
  const res = await safeQuery(() => getTagStats(c.env), { tags: [], totalItems: 0, updatedAt: '' }, 'tags:index')
  if (res.degraded) c.header('X-XTcer-Degraded', '1')
  return c.html(<TagsIndexPage tags={res.data.tags} totalItems={res.data.totalItems} degraded={res.degraded} />)
})

pages.get('/tags/:tag', async (c) => {
  const rawTag = c.req.param('tag')
  if (!rawTag) return c.redirect('/tags', 302)
  const decodedTag = decodeURIComponent(rawTag)

  const [feedsRes, postsRes] = await Promise.all([
    safeQuery(() => listFeedsByTag(decodedTag, 150, 0, c.env), [], 'tag:feeds'),
    safeQuery(() => listPostsByTag(decodedTag, 150, 0, c.env), [], 'tag:posts'),
  ])

  if (feedsRes.degraded || postsRes.degraded) c.header('X-XTcer-Degraded', '1')
  const feeds = feedsRes.data
  const posts = postsRes.data
  if (feeds.length === 0 && posts.length === 0) {
    return c.redirect('/feeds', 302)
  }

  const totalCount = feeds.length + posts.length
  const countLabel = feeds.length >= 150 || posts.length >= 150 ? `${totalCount}+` : String(totalCount)

  const relatedMap = new Map<string, number>()
  const lower = decodedTag.toLowerCase()
  for (const p of posts) {
    for (const t of p.tags || []) {
      if (t.toLowerCase() !== lower) relatedMap.set(t, (relatedMap.get(t) || 0) + 1)
    }
  }
  for (const f of feeds) {
    for (const t of f.tags || []) {
      if (t.toLowerCase() !== lower) relatedMap.set(t, (relatedMap.get(t) || 0) + 1)
    }
  }
  const relatedTags = [...relatedMap.entries()].sort((a, b) => b[1] - a[1]).slice(0, 14)

  return c.html(
    <TagDetailPage
      tag={decodedTag}
      posts={posts}
      feeds={feeds}
      relatedTags={relatedTags}
      countLabel={countLabel}
    />,
  )
})

// ---------------------------------------------------------------- /topics/:topic & /authors/:name

pages.get('/topics/:topic', async (c) => {
  const slug = c.req.param('topic')
  const topic = TOPICS[slug]
  if (!topic) return c.redirect('/', 302)

  const [feedsRes, postsRes] = await Promise.all([
    safeQuery(() => listFeedsByTypes(topic.feedTypes, 80, c.env), [], `topic:${slug}:feeds`),
    safeQuery(() => listPostsByAnyTag(topic.tags, 40, c.env), [], `topic:${slug}:posts`),
  ])

  const degraded = feedsRes.degraded || postsRes.degraded
  if (degraded) c.header('X-XTcer-Degraded', '1')
  return c.html(
    <TopicPage
      topic={topic}
      posts={postsRes.data}
      feeds={feedsRes.data}
      degraded={degraded}
    />,
  )
})

pages.get('/authors/:name', async (c) => {
  const name = c.req.param('name').toLowerCase()
  const author = AUTHORS[name]
  if (!author) return c.redirect('/about', 302)
  const postsRes = await safeQuery(() => listPostsPageLite(48, 0, c.env), [], 'author:posts')
  return c.html(<AuthorPage author={author} posts={postsRes.data} />)
})

// ---------------------------------------------------------------- /account, /login, /register

pages.get('/login', async (c) => {
  const current = await resolveCurrentUser(cookieJar(c), c.env)
  if (current) return c.redirect('/account', 302)
  const rawNext = c.req.query('next') || '/account'
  const next = rawNext.startsWith('/') && !rawNext.startsWith('//') ? rawNext : '/account'
  return c.html(<AuthPage mode="login" next={next} />)
})

pages.get('/register', async (c) => {
  const current = await resolveCurrentUser(cookieJar(c), c.env)
  if (current) return c.redirect('/account', 302)
  const rawNext = c.req.query('next') || '/account'
  const next = rawNext.startsWith('/') && !rawNext.startsWith('//') ? rawNext : '/account'
  return c.html(<AuthPage mode="register" next={next} />)
})

pages.get('/account', async (c) => {
  const user = await resolveCurrentUser(cookieJar(c), c.env)
  if (!user) return c.redirect('/login?next=/account', 302)

  const [overview, dealsRes, ticketsRes] = await Promise.all([
    getAccountOverview(user, c.env),
    safeQuery(() => listDeals({ includeExpired: true }, c.env), [], 'account:deals'),
    safeQuery(() => listUserFeedbackTickets(user.id, c.env), [], 'account:tickets'),
  ])
  const dealMap = new Map(dealsRes.data.map((d) => [d.id, d]))
  const favoriteDeals = overview.favoriteIds.map((id) => dealMap.get(id)).filter(Boolean).slice(0, 30)
  const claimedDeals = overview.claimIds.map((id) => dealMap.get(id)).filter(Boolean).slice(0, 30)

  return c.html(
    <AccountPage
      overview={overview}
      favoriteDeals={favoriteDeals}
      claimedDeals={claimedDeals}
      tickets={ticketsRes.data}
    />,
  )
})

// ---------------------------------------------------------------- Static & Share

pages.get('/about', (c) => c.html(<AboutPage />))
pages.get('/contact', (c) => c.html(<ContactPage />))
pages.get('/privacy', (c) => c.html(<PrivacyPage />))
pages.get('/tos', (c) => c.html(<TosPage />))

pages.get('/s/:slug', async (c) => {
  const slug = c.req.param('slug')
  const file = await getFileBySlug(slug, c.env)
  if (!file) return c.text('File not found', 404)
  if (file.expires_at && new Date(file.expires_at) < new Date()) return c.text('File expired', 410)
  return c.html(<ShareFilePage file={file} />)
})

// ---------------------------------------------------------------- Dynamic Assets: /theme.css, /sitemap.xml, /rss.xml

pages.get('/theme.css', async (c) => {
  let theme = THEME_DEFAULTS
  try {
    theme = normalizeTheme(await getSetting('theme', c.env))
  } catch {
    // fallback default
  }
  return new Response(themeCss(theme), {
    headers: {
      'Content-Type': 'text/css; charset=utf-8',
      'Cache-Control': 'public, max-age=120, s-maxage=120, stale-while-revalidate=3600',
    },
  })
})

pages.get('/sitemap.xml', async (c) => {
  const [postsRes, tagsRes] = await Promise.all([
    safeQuery(() => listSitemapPosts(c.env), [], 'sitemap:posts'),
    safeQuery(() => getTagStats(c.env), { tags: [], totalItems: 0, updatedAt: '' }, 'sitemap:tags'),
  ])

  const staticPaths = [
    { path: '', freq: 'daily', prio: '1.0' },
    { path: 'deals', freq: 'daily', prio: '0.9' },
    { path: 'feeds', freq: 'daily', prio: '0.9' },
    { path: 'posts', freq: 'daily', prio: '0.9' },
    { path: 'tags', freq: 'weekly', prio: '0.8' },
    { path: 'about', freq: 'monthly', prio: '0.5' },
    { path: 'contact', freq: 'monthly', prio: '0.5' },
    { path: 'privacy', freq: 'yearly', prio: '0.3' },
    { path: 'tos', freq: 'yearly', prio: '0.3' },
  ]

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${staticPaths.map((p) => `  <url><loc>${SITE_URL}/${p.path}</loc><changefreq>${p.freq}</changefreq><priority>${p.prio}</priority></url>`).join('\n')}
${TOPIC_LIST.map((t) => `  <url><loc>${SITE_URL}/topics/${t.slug}</loc><changefreq>daily</changefreq><priority>0.8</priority></url>`).join('\n')}
${tagsRes.data.tags.slice(0, 300).map((t) => `  <url><loc>${SITE_URL}/tags/${tagSlug(t.tag)}</loc><changefreq>weekly</changefreq><priority>0.6</priority></url>`).join('\n')}
${postsRes.data.map((p) => `  <url><loc>${SITE_URL}/posts/${xmlEscape(p.id)}</loc><lastmod>${new Date(p.updated_at || p.created_at).toISOString()}</lastmod><changefreq>monthly</changefreq><priority>0.7</priority></url>`).join('\n')}
</urlset>`

  return new Response(xml, {
    headers: { 'Content-Type': 'application/xml; charset=utf-8' },
  })
})

pages.get('/rss.xml', async (c) => {
  const postsRes = await safeQuery(() => listRecentPosts(50, c.env), [], 'rss:posts')
  const items = postsRes.data
    .map((p) => {
      const desc = xmlEscape((p.summary || stripMarkdown(p.content || '')).slice(0, 220))
      const pubDate = new Date(p.created_at).toUTCString()
      return `    <item>
      <title>${xmlEscape(p.title)}</title>
      <link>${SITE_URL}/posts/${xmlEscape(p.id)}</link>
      <guid isPermaLink="true">${SITE_URL}/posts/${xmlEscape(p.id)}</guid>
      <pubDate>${pubDate}</pubDate>
      <description>${desc}</description>
    </item>`
    })
    .join('\n')

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>XTcer · 技术探索者</title>
    <link>${SITE_URL}</link>
    <description>前沿 AI 情报、安全漏洞预警、云服务免费资源与深度技术文章</description>
    <language>zh-cn</language>
    <atom:link href="${SITE_URL}/rss.xml" rel="self" type="application/rss+xml" />
${items}
  </channel>
</rss>`

  return new Response(xml, {
    headers: { 'Content-Type': 'application/rss+xml; charset=utf-8' },
  })
})

export default pages
