/**
 * 全站内容域共享常量与纯函数（单一真源）。
 *
 * 之前 `tagSlug`、`typeLabels`、`stripMarkdown`、`topicConfig` 散落在 8+ 个页面中
 * 各自拷贝，既容易出现 URL 不一致（如大小写/标点差异），也让 UI 配色不统一。
 * 全部收拢到此处，前台页面、卡片组件、sitemap 与 API 共享同一套语义定义。
 */

export const SITE_URL = 'https://xtcer.cn'
export const SITE_NAME = 'XTcer'
export const SITE_TAGLINE = '探索前沿，洞见未来'

export interface FeedTypeMeta {
  key: string
  label: string
  tone: 'red' | 'blue' | 'violet' | 'amber' | 'green' | 'cyan'
}

export const FEED_TYPES: readonly FeedTypeMeta[] = [
  { key: 'security', label: '安全', tone: 'red' },
  { key: 'ai_monetization', label: 'AI', tone: 'violet' },
  { key: 'github_trending', label: 'GitHub', tone: 'blue' },
  { key: 'devtool_launch', label: '工具', tone: 'cyan' },
  { key: 'deal_hunt', label: '捡漏', tone: 'green' },
  { key: 'crypto_alpha', label: '加密', tone: 'amber' },
  { key: 'industry_move', label: '行业', tone: 'blue' },
  { key: 'learn_alpha', label: '学习', tone: 'cyan' },
] as const

export const FEED_TYPE_LABELS: Record<string, string> = Object.fromEntries(
  FEED_TYPES.map((t) => [t.key, t.label]),
)

export const FEED_TYPE_MAP: Record<string, FeedTypeMeta> = Object.fromEntries(
  FEED_TYPES.map((t) => [t.key, t]),
)

export function feedTypeLabel(type: string | null | undefined): string {
  if (!type) return '情报'
  return FEED_TYPE_LABELS[type] || type
}

export function feedTypeTone(type: string | null | undefined): FeedTypeMeta['tone'] {
  if (!type) return 'blue'
  return FEED_TYPE_MAP[type]?.tone || 'blue'
}

export interface TopicConfig {
  slug: string
  title: string
  description: string
  h1: string
  shortLabel: string
  tone: 'violet' | 'red' | 'green' | 'blue' | 'amber' | 'cyan'
  feedTypes: string[]
  tags: string[]
  schemaDesc: string
}

export const TOPICS: Record<string, TopicConfig> = {
  ai: {
    slug: 'ai',
    title: 'AI 模型专区 - 最新 AI 情报与技术文章 | XTcer',
    description: '追踪 ChatGPT、Claude、Gemini、DeepSeek 与开源大模型的前沿动态、评测与工程实践。',
    h1: 'AI 模型专区',
    shortLabel: 'AI 模型',
    tone: 'violet',
    feedTypes: ['ai_monetization'],
    tags: ['ai', 'llm', 'chatgpt', 'claude', 'openai', 'huggingface', 'transformer', 'gpt', 'gemini', 'deepseek'],
    schemaDesc: 'XTcer AI 模型专区，汇集最新 AI 情报、模型发布、AI 工具与技术文章。',
  },
  security: {
    slug: 'security',
    title: '漏洞预警中心 - 安全漏洞情报实时推送 | XTcer',
    description: '实时追踪 CVE、0day、高危漏洞利用、安全工具与攻防实战分析。',
    h1: '漏洞预警中心',
    shortLabel: '漏洞预警',
    tone: 'red',
    feedTypes: ['security'],
    tags: ['cve', 'vulnerability', 'exploit', 'security', 'rce', 'xss', 'sql-injection', 'zero-day', '漏洞', '安全'],
    schemaDesc: 'XTcer 漏洞预警中心，实时追踪 CVE、0day、安全漏洞情报。',
  },
  deals: {
    slug: 'deals',
    title: '白嫖捡漏专区 - 云服务优惠与免费资源 | XTcer',
    description: '精选 0 元云服务器、免费 AI Token 额度、VPS 促销与开发者羊毛攻略。',
    h1: '白嫖捡漏专区',
    shortLabel: '白嫖捡漏',
    tone: 'green',
    feedTypes: ['deal_hunt'],
    tags: ['deal', 'vps', 'cloud', 'free', '优惠', '白嫖', '薅羊毛', 'aws', 'azure', 'gcp'],
    schemaDesc: 'XTcer 白嫖捡漏专区，精选云服务器优惠、免费资源与薅羊毛攻略。',
  },
  github: {
    slug: 'github',
    title: 'GitHub 热门项目 - 开源趋势追踪 | XTcer',
    description: '每日精选 GitHub Trending、高星开源基础设施、Rust / Go / TypeScript / Python 优质项目。',
    h1: 'GitHub 热门项目',
    shortLabel: 'GitHub 热门',
    tone: 'blue',
    feedTypes: ['github_trending'],
    tags: ['github', 'opensource', 'open-source', 'rust', 'python', 'typescript', 'go'],
    schemaDesc: 'XTcer GitHub 热门项目追踪，每日 Trending 与优质开源项目推荐。',
  },
  crypto: {
    slug: 'crypto',
    title: '加密货币情报 - Alpha 与链上动态 | XTcer',
    description: '追踪链上异动、协议安全事件、DeFi 与 Web3 基础设施研报。',
    h1: '加密情报',
    shortLabel: '加密情报',
    tone: 'amber',
    feedTypes: ['crypto_alpha'],
    tags: ['crypto', 'bitcoin', 'ethereum', 'defi', 'airdrop', 'web3', 'nft', '区块链'],
    schemaDesc: 'XTcer 加密情报专区，追踪空投、DeFi、链上分析等加密 Alpha 信息。',
  },
  tools: {
    slug: 'tools',
    title: '开发者工具 - 提效神器推荐 | XTcer',
    description: '精选 IDE、CLI、API、开发框架与自动化效率工具。',
    h1: '开发者工具',
    shortLabel: '开发工具',
    tone: 'cyan',
    feedTypes: ['devtool_launch'],
    tags: ['tool', 'devtool', 'productivity', 'cli', 'api', 'framework', '工具', '效率'],
    schemaDesc: 'XTcer 开发者工具专区，精选 IDE、CLI、API、开发框架与效率工具。',
  },
}

export const TOPIC_LIST: TopicConfig[] = Object.values(TOPICS)

/** 标签索引键（必须与 database/tag-index.sql 中的 `lower(trim(...))` 严格一致）。 */
export function normalizeTagKey(tag: unknown): string {
  return String(tag ?? '').trim().toLowerCase()
}

/** 标签 URL slug（保持与历史链接兼容）。 */
export function tagSlug(tag: string): string {
  const normalized = tag
    .toLowerCase()
    .replace(/[^a-z0-9\u4e00-\u9fff]+/g, '-')
    .replace(/^-|-$/g, '')
  return encodeURIComponent(normalized || tag.toLowerCase())
}

/** 剥离 Markdown 标记生成纯文本。 */
export function stripMarkdown(text: string | null | undefined): string {
  if (!text) return ''
  return text
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/#{1,6}\s*/g, '')
    .replace(/[*_~`>|]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

/** 生成卡片摘要。 */
export function makeExcerpt(
  summary: string | null | undefined,
  content: string | null | undefined,
  maxLen = 128,
): string {
  const raw = (summary && summary.trim()) || stripMarkdown(content)
  if (!raw) return ''
  return raw.length > maxLen ? `${raw.slice(0, maxLen).trimEnd()}…` : raw
}

/** 根据正文字符数估算阅读分钟数（中文约 400 字/分钟）。 */
export function estimateReadMinutes(charCountOrContent: number | string | null | undefined): number {
  const len =
    typeof charCountOrContent === 'number'
      ? charCountOrContent
      : stripMarkdown(charCountOrContent).length
  return Math.max(1, Math.ceil(len / 400))
}

/** 统一日期格式化。 */
export function formatDate(
  iso: string | null | undefined,
  style: 'short' | 'medium' | 'long' | 'datetime' | 'relative' = 'medium',
): string {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''

  if (style === 'relative') {
    const diffMs = Date.now() - d.getTime()
    const mins = Math.floor(diffMs / 60_000)
    if (mins < 1) return '刚刚'
    if (mins < 60) return `${mins} 分钟前`
    const hours = Math.floor(mins / 60)
    if (hours < 24) return `${hours} 小时前`
    const days = Math.floor(hours / 24)
    if (days < 7) return `${days} 天前`
    return d.toLocaleDateString('zh-CN', { month: 'short', day: 'numeric' })
  }
  if (style === 'short') {
    return d.toLocaleDateString('zh-CN', { month: 'short', day: 'numeric' })
  }
  if (style === 'long') {
    return d.toLocaleDateString('zh-CN', { year: 'numeric', month: 'long', day: 'numeric' })
  }
  if (style === 'datetime') {
    return d.toLocaleString('zh-CN', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    })
  }
  return d.toLocaleDateString('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit' })
}

/** 净化 Markdown 渲染后的 HTML，防御存储型 XSS（移除脚本/嵌入标签、内联事件与危险协议）。 */
export function sanitizeHtml(html: string): string {
  if (!html) return ''
  return html
    .replace(/<(script|iframe|object|embed|form|base|meta)\b[^>]*>[\s\S]*?<\/\1>/gi, '')
    .replace(/<(script|iframe|object|embed|form|base|meta)\b[^>]*\/?>/gi, '')
    .replace(/\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/\b(href|src|action)\s*=\s*(['"])\s*(?:javascript|vbscript|data:text\/html):[^'"]*\2/gi, '$1=$2#$2')
}
