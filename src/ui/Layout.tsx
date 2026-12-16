/**
 * 全站基础文档壳 + 统一导航栏 + 统一页脚 + ⌘K 命令面板。
 * 零 Astro 依赖，纯类型安全 Hono JSX。
 */
import type { FC, PropsWithChildren } from 'hono/jsx'
import { raw } from 'hono/html'
import { assetVersion } from '../types'
import { SITE_NAME, SITE_TAGLINE, SITE_URL, TOPIC_LIST } from '../lib/content'
import { getLatestThemeCss } from '../lib/theme'
import { BrandLogo } from './Brand'

export type NavKey = 'home' | 'deals' | 'feeds' | 'posts' | 'tags' | 'topics' | 'account' | 'none'

export interface DocumentProps {
  title: string
  description?: string
  canonicalPath?: string
  ogImage?: string
  schema?: Record<string, any> | Record<string, any>[]
  noIndex?: boolean
  script?: 'app' | 'admin' | 'none'
}

const THEME_INIT_SCRIPT = `(function(){try{var d=document.documentElement;d.classList.add('xt-preload');var s=localStorage.getItem('theme');var t=s||(window.matchMedia('(prefers-color-scheme: light)').matches?'light':'dark');if(t==='light')d.classList.add('light');requestAnimationFrame(function(){requestAnimationFrame(function(){d.classList.remove('xt-preload')})});}catch(e){}})();`

const CRITICAL_ANTIFLASH_CSS = `html{background:#09090b;color:#f4f4f6;color-scheme:dark}html.light{background:#fafafa;color:#09090b;color-scheme:light}html.xt-preload *,html.xt-preload *::before,html.xt-preload *::after{transition:none!important;animation:none!important}`

export const Document: FC<PropsWithChildren<DocumentProps>> = ({
  title,
  description: rawDesc = 'XTcer - 技术探索者。聚焦前沿 AI 情报、安全漏洞预警、开发者免费云服务资源与深度技术文章。',
  canonicalPath = '/',
  ogImage,
  schema,
  noIndex = false,
  script = 'app',
  children,
}) => {
  const ver = assetVersion()
  const desc = rawDesc.length > 155 ? `${rawDesc.slice(0, 152)}…` : rawDesc
  const canonical = new URL(canonicalPath, SITE_URL).href
  const ogImg = ogImage || new URL('/og-image.svg', SITE_URL).href
  const schemas = schema ? (Array.isArray(schema) ? schema : [schema]) : []
  const inlineTheme = getLatestThemeCss()

  return (
    <>
      {raw('<!DOCTYPE html>')}
      <html lang="zh-CN">
        <head>
          <meta charset="UTF-8" />
          <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=5.0, viewport-fit=cover" />
          <link rel="icon" type="image/svg+xml" href="/favicon.svg" />
          <link rel="icon" type="image/x-icon" href="/favicon.ico" sizes="48x48" />
          <link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png" />
          <title>{title}</title>
          <meta name="description" content={desc} />
          <link rel="canonical" href={canonical} />
          <link rel="alternate" type="application/rss+xml" title="XTcer RSS" href="/rss.xml" />
          <meta name="robots" content={noIndex ? 'noindex, nofollow' : 'index, follow'} />
          <meta name="author" content={SITE_NAME} />
          <meta name="theme-color" content="#09090b" media="(prefers-color-scheme: dark)" />
          <meta name="theme-color" content="#fafafa" media="(prefers-color-scheme: light)" />

          <meta property="og:type" content="website" />
          <meta property="og:site_name" content={SITE_NAME} />
          <meta property="og:title" content={title} />
          <meta property="og:description" content={desc} />
          <meta property="og:url" content={canonical} />
          <meta property="og:image" content={ogImg} />
          <meta property="og:locale" content="zh_CN" />

          <meta name="twitter:card" content="summary_large_image" />
          <meta name="twitter:site" content="@xt_cer" />
          <meta name="twitter:title" content={title} />
          <meta name="twitter:description" content={desc} />
          <meta name="twitter:image" content={ogImg} />

          {schemas.map((s) => (
            <script type="application/ld+json">{raw(JSON.stringify(s).replace(/</g, '\\u003c'))}</script>
          ))}

          <script>{raw(THEME_INIT_SCRIPT)}</script>
          <style>{raw(CRITICAL_ANTIFLASH_CSS)}</style>
          <link rel="stylesheet" href={`/assets/app.css?v=${ver}`} />
          <style id="xt-theme">{raw(inlineTheme)}</style>
        </head>
        <body>
          <div id="toast-container" aria-live="polite" />
          {children}
          {script === 'app' && <script type="module" src={`/assets/app.js?v=${ver}`} />}
          {script === 'admin' && <script type="module" src={`/assets/admin.js?v=${ver}`} />}
        </body>
      </html>
    </>
  )
}

const NAV_ITEMS: Array<{ key: NavKey; href: string; label: string; badge?: string }> = [
  { key: 'home', href: '/', label: '首页' },
  { key: 'deals', href: '/deals', label: '免费福利', badge: '¥0' },
  { key: 'feeds', href: '/feeds', label: '情报流' },
  { key: 'posts', href: '/posts', label: '深度文章' },
  { key: 'tags', href: '/tags', label: '标签' },
  { key: 'topics', href: '/topics/ai', label: '专题' },
]

const NavIcon: FC<{ name: NavKey }> = ({ name }) => {
  switch (name) {
    case 'home':
      return (
        <svg class="xt-nav-ico" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M3 10.5L12 3l9 7.5" />
          <path d="M5 9.5V20a1 1 0 001 1h12a1 1 0 001-1V9.5" />
        </svg>
      )
    case 'deals':
      return (
        <svg class="xt-nav-ico" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M12 2l2.4 6.6L21 11l-6.6 2.4L12 20l-2.4-6.6L3 11l6.6-2.4L12 2z" />
        </svg>
      )
    case 'feeds':
      return (
        <svg class="xt-nav-ico" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <polyline points="22 12 18 12 15 21 9 3 6 12 2 12" />
        </svg>
      )
    case 'posts':
      return (
        <svg class="xt-nav-ico" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M4 19.5A2.5 2.5 0 016.5 17H20" />
          <path d="M6.5 2H20v20H6.5A2.5 2.5 0 014 19.5v-15A2.5 2.5 0 016.5 2z" />
        </svg>
      )
    case 'tags':
      return (
        <svg class="xt-nav-ico" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <line x1="4" y1="9" x2="20" y2="9" />
          <line x1="4" y1="15" x2="20" y2="15" />
          <line x1="10" y1="3" x2="8" y2="21" />
          <line x1="16" y1="3" x2="14" y2="21" />
        </svg>
      )
    default:
      return (
        <svg class="xt-nav-ico" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <polygon points="12 2 2 7 12 12 22 7 12 2" />
          <polyline points="2 17 12 22 22 17" />
          <polyline points="2 12 12 17 22 12" />
        </svg>
      )
  }
}

export const SiteHeader: FC<{ active?: NavKey }> = ({ active = 'none' }) => (
  <header class="xt-header">
    <div class="container-xt xt-header-inner">
      <a href="/" class="xt-brand" aria-label="XTcer 首页">
        <BrandLogo size={30} uid="hdr" />
      </a>

      <nav class="xt-nav" aria-label="主导航">
        {NAV_ITEMS.map((item) => (
          <a
            href={item.href}
            data-track={`nav:${item.href}`}
            data-track-kind="nav"
            data-track-label={item.label}
            class={`xt-nav-link${active === item.key ? ' active' : ''}`}
            aria-current={active === item.key ? 'page' : undefined}
          >
            <NavIcon name={item.key} />
            <span>{item.label}</span>
            {item.badge && <span class="xt-nav-badge">{item.badge}</span>}
          </a>
        ))}
      </nav>

      <div class="xt-header-actions">
        <button type="button" class="xt-search-trigger" data-open-search aria-label="全局搜索">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
            <circle cx="11" cy="11" r="8" />
            <line x1="21" y1="21" x2="16.65" y2="16.65" />
          </svg>
          <span class="xt-search-text">搜索…</span>
          <kbd class="xt-kbd xt-search-kbd">⌘K</kbd>
        </button>

        <button type="button" class="xt-icon-btn" data-toggle-theme title="切换明暗主题" aria-label="切换明暗主题">
          <svg class="icon-sun" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <circle cx="12" cy="12" r="4" />
            <path d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32l1.41 1.41M2 12h2m16 0h2M4.93 19.07l1.41-1.41m11.32-11.32l1.41-1.41" />
          </svg>
          <svg class="icon-moon" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M21 12.79A9 9 0 1111.21 3 7 7 0 0021 12.79z" />
          </svg>
        </button>

        <a
          href="/account"
          id="nav-account-pill"
          class={`xt-account-pill${active === 'account' ? ' active' : ''}`}
          title="每日签到与个人中心"
        >
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M12 2l2 6 6 2-6 2-2 6-2-6-6-2 6-2 2-6z" />
          </svg>
          <span id="nav-account-label">签到</span>
        </a>

        <button
          type="button"
          class="xt-icon-btn xt-mobile-toggle"
          id="mobile-nav-btn"
          aria-expanded="false"
          aria-label="打开菜单"
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M4 7h16M4 12h16M4 17h16" />
          </svg>
        </button>
      </div>
    </div>

    <div class="xt-mobile-drawer" id="mobile-nav-drawer">
      <div class="grid grid-cols-2 sm:grid-cols-3 gap-2 mb-3">
        {NAV_ITEMS.map((item) => (
          <a
            href={item.href}
            class={`xt-nav-link justify-center${active === item.key ? ' active' : ''}`}
          >
            <NavIcon name={item.key} />
            <span>{item.label}</span>
          </a>
        ))}
      </div>
      <div class="flex flex-wrap gap-1.5 pt-2.5 border-t border-[var(--border)]">
        {TOPIC_LIST.map((t) => (
          <a href={`/topics/${t.slug}`} class="tone-pill tone-muted">{t.shortLabel}</a>
        ))}
      </div>
    </div>
  </header>
)

export const SiteFooter: FC = () => (
  <footer class="mt-auto border-t border-[var(--border)] bg-[var(--bg-subtle)]">
    <div class="container-xt py-10">
      <div class="grid grid-cols-1 md:grid-cols-12 gap-8 pb-8 border-b border-[var(--border)]">
        <div class="md:col-span-5">
          <a href="/" class="xt-brand mb-3">
            <BrandLogo size={28} uid="ftr" />
          </a>
          <p class="text-sm text-[var(--text-secondary)] max-w-sm leading-relaxed mb-4">
            {SITE_TAGLINE}。持续追踪 AI、安全漏洞、开发者免费云服务资源与深度工程实践。零外部追踪脚本，全栈边缘加速。
          </p>
          <div class="flex items-center gap-2">
            <a href="/rss.xml" class="xt-btn xt-btn-xs" target="_blank" rel="noopener">RSS</a>
            <a href="https://github.com/xtccoding" class="xt-btn xt-btn-xs" target="_blank" rel="noopener">GitHub</a>
            <a href="https://twitter.com/xt_cer" class="xt-btn xt-btn-xs" target="_blank" rel="noopener">X / Twitter</a>
          </div>
        </div>

        <div class="md:col-span-2">
          <div class="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-3">核心频道</div>
          <ul class="space-y-2 text-sm text-[var(--text-secondary)]">
            <li><a href="/deals" class="hover:text-[var(--text)]">免费福利</a></li>
            <li><a href="/feeds" class="hover:text-[var(--text)]">实时情报流</a></li>
            <li><a href="/posts" class="hover:text-[var(--text)]">深度文章</a></li>
            <li><a href="/tags" class="hover:text-[var(--text)]">标签索引</a></li>
            <li><a href="/account" class="hover:text-[var(--text)]">每日签到</a></li>
          </ul>
        </div>

        <div class="md:col-span-3">
          <div class="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-3">技术专题</div>
          <ul class="grid grid-cols-2 gap-2 text-sm text-[var(--text-secondary)]">
            {TOPIC_LIST.map((t) => (
              <li><a href={`/topics/${t.slug}`} class="hover:text-[var(--text)]">{t.shortLabel}</a></li>
            ))}
          </ul>
        </div>

        <div class="md:col-span-2">
          <div class="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-3">关于站点</div>
          <ul class="space-y-2 text-sm text-[var(--text-secondary)]">
            <li><a href="/about" class="hover:text-[var(--text)]">关于 XTcer</a></li>
            <li><a href="/authors/xtcer" class="hover:text-[var(--text)]">作者主页</a></li>
            <li><a href="/contact" class="hover:text-[var(--text)]">联系我们</a></li>
            <li><a href="/privacy" class="hover:text-[var(--text)]">隐私政策</a></li>
            <li><a href="/tos" class="hover:text-[var(--text)]">服务条款</a></li>
          </ul>
        </div>
      </div>

      <div class="pt-6 flex flex-wrap items-center justify-between gap-3 text-xs text-[var(--text-muted)]">
        <span>© {new Date().getFullYear()} XTcer · eXploring Tech</span>
        <span class="font-mono-xt">Edge SSR · Cloudflare D1 &amp; R2 · Zero Third-Party Requests</span>
      </div>
    </div>
  </footer>
)

export const CommandPalette: FC = () => (
  <div id="cmd-modal" class="cmd-modal" role="dialog" aria-modal="true" aria-label="全局命令与搜索面板">
    <div class="cmd-backdrop" data-close-search />
    <div class="cmd-panel">
      <div class="cmd-input-row">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="color:var(--text-muted);flex-shrink:0">
          <circle cx="11" cy="11" r="8" />
          <line x1="21" y1="21" x2="16.65" y2="16.65" />
        </svg>
        <input
          type="text"
          id="cmd-input"
          placeholder="搜索文章、安全情报、免费云服务福利…"
          autocomplete="off"
          spellcheck={false}
        />
        <kbd class="xt-kbd">ESC</kbd>
      </div>

      <div class="cmd-filters" id="cmd-filters">
        <button type="button" class="cmd-filter active" data-cmd-type="">全部</button>
        <button type="button" class="cmd-filter" data-cmd-type="deal">福利</button>
        <button type="button" class="cmd-filter" data-cmd-type="feed">情报</button>
        <button type="button" class="cmd-filter" data-cmd-type="post">文章</button>
      </div>

      <div id="cmd-results" class="cmd-list" />

      <div class="cmd-foot">
        <span>↑↓ 选择 · Enter 打开</span>
        <span>⌘K / Ctrl+K</span>
      </div>
    </div>
  </div>
)

export const FeedbackDrawer: FC = () => (
  <>
    <button
      type="button"
      id="fb-fab"
      class="fb-fab"
      data-track="cta:feedback-fab"
      data-track-kind="action"
      data-track-label="悬浮反馈按钮"
      aria-label="意见反馈与私信站长"
      title="意见反馈 / 私密查回复"
    >
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
      </svg>
      <span>反馈</span>
    </button>

    <div id="fb-modal" class="cmd-modal" role="dialog" aria-modal="true" aria-label="私密反馈与站长回复通道">
      <div class="cmd-backdrop" data-close-fb />
      <div class="cmd-panel fb-panel">
        <div class="flex items-center justify-between px-4 py-3 border-b border-[var(--border)]">
          <div class="flex items-center gap-2">
            <span class="font-display font-bold text-sm">反馈与私密沟通</span>
            <span class="tone-pill tone-green">纯文本 · 零公开面板</span>
          </div>
          <button type="button" class="xt-btn xt-btn-xs" data-close-fb aria-label="关闭反馈面板">关闭 ESC</button>
        </div>

        <div class="flex items-center gap-1.5 px-4 py-2 border-b border-[var(--border)] bg-[var(--bg-subtle)]">
          <button type="button" class="cmd-filter active" data-fb-tab="submit">提交反馈</button>
          <button type="button" class="cmd-filter" data-fb-tab="lookup">查回复 / 追问</button>
          <span id="fb-path-badge" class="ml-auto text-[11px] font-mono-xt text-[var(--text-muted)] truncate max-w-[180px]" />
        </div>

        {/* Tab 1: Submit Feedback */}
        <div id="fb-pane-submit" class="p-4 space-y-3 overflow-y-auto">
          <form id="fb-global-form" class="space-y-3">
            <div>
              <div class="text-xs font-medium text-[var(--text-secondary)] mb-1.5">反馈类型</div>
              <div class="flex flex-wrap gap-1.5" id="fb-cat-group">
                <button type="button" class="fb-cat-pill active" data-fb-cat="broken_deal">失效福利</button>
                <button type="button" class="fb-cat-pill" data-fb-cat="bug">站点 Bug</button>
                <button type="button" class="fb-cat-pill" data-fb-cat="suggestion">功能建议</button>
                <button type="button" class="fb-cat-pill" data-fb-cat="request">求资源</button>
                <button type="button" class="fb-cat-pill" data-fb-cat="contact">私信交流</button>
                <button type="button" class="fb-cat-pill" data-fb-cat="general">其他</button>
              </div>
              <input type="hidden" id="fb-global-cat" value="broken_deal" />
            </div>

            <div>
              <div class="flex items-center justify-between text-xs mb-1">
                <label for="fb-global-msg" class="font-medium text-[var(--text-secondary)]">内容（纯文本，最多 500 字）</label>
                <span id="fb-char-count" class="font-mono-xt text-[11px] text-[var(--text-muted)]">0 / 500</span>
              </div>
              <textarea
                id="fb-global-msg"
                class="xt-textarea"
                rows={4}
                maxlength={500}
                placeholder="请描述失效链接、问题细节、建议或想交流的内容…"
                required
              />
            </div>

            <div class="flex flex-wrap gap-2">
              <input
                type="text"
                id="fb-global-contact"
                class="xt-input flex-1 min-w-[180px]"
                maxlength={128}
                placeholder="联系方式（选填：邮箱 / Telegram / GitHub）"
                autocomplete="off"
              />
              <button type="submit" id="fb-global-submit" class="xt-btn xt-btn-primary">提交反馈</button>
            </div>

            <p class="text-[11px] text-[var(--text-muted)] leading-relaxed">
              仅纯文本存储，绝不在公开页面渲染（杜绝 XSS）。提交后将生成专属查询码用于私密查看站长回复；登录账号提交则自动同步到个人中心。
            </p>
            <p id="fb-global-status" class="text-xs text-[var(--text-muted)] min-h-[1rem]" role="status" aria-live="polite" />
          </form>

          <div id="fb-ticket-receipt" class="hidden p-3.5 rounded-[var(--radius-sm)] border border-[var(--green-border)] bg-[var(--green-soft)] space-y-2">
            <div class="text-xs font-semibold text-[var(--green-text)]">已收到！请保存您的私密查询码：</div>
            <div class="flex items-center gap-2">
              <code id="fb-receipt-code" class="font-mono-xt text-sm font-bold px-2.5 py-1 rounded bg-[var(--surface)] border border-[var(--border)] select-all" />
              <button type="button" id="fb-copy-code" class="xt-btn xt-btn-xs">复制查询码</button>
              <button type="button" id="fb-open-receipt" class="xt-btn xt-btn-xs xt-btn-primary ml-auto">查看对话 →</button>
            </div>
          </div>
        </div>

        {/* Tab 2: Lookup Private Ticket & Follow-up */}
        <div id="fb-pane-lookup" class="p-4 space-y-3 overflow-y-auto hidden">
          <form id="fb-lookup-form" class="flex gap-2">
            <input
              type="text"
              id="fb-lookup-code"
              class="xt-input flex-1 font-mono-xt uppercase"
              placeholder="输入查询码，如 XT-9K4M2-7P3Q8"
              maxlength={20}
              autocomplete="off"
            />
            <button type="submit" id="fb-lookup-btn" class="xt-btn xt-btn-primary shrink-0">查询</button>
          </form>

          <div id="fb-recent-codes" class="flex flex-wrap gap-1.5" />
          <p id="fb-lookup-status" class="text-xs text-[var(--text-muted)] min-h-[1rem]" role="status" aria-live="polite" />
          <div id="fb-thread-box" class="space-y-3 hidden" />
        </div>
      </div>
    </div>
  </>
)

export interface SiteShellProps extends DocumentProps {
  active?: NavKey
  degraded?: boolean
}

export const MobileTabBar: FC<{ active?: NavKey }> = ({ active = 'none' }) => (
  <nav class="xt-mobile-tabbar" aria-label="移动端底部导航">
    <a href="/" class={`xt-mtb${active === 'home' ? ' active' : ''}`} aria-current={active === 'home' ? 'page' : undefined}>
      <NavIcon name="home" />
      <span>首页</span>
    </a>
    <a href="/deals" class={`xt-mtb${active === 'deals' ? ' active' : ''}`} aria-current={active === 'deals' ? 'page' : undefined}>
      <NavIcon name="deals" />
      <span>福利</span>
    </a>
    <a href="/feeds" class={`xt-mtb${active === 'feeds' ? ' active' : ''}`} aria-current={active === 'feeds' ? 'page' : undefined}>
      <NavIcon name="feeds" />
      <span>情报</span>
    </a>
    <a href="/posts" class={`xt-mtb${active === 'posts' ? ' active' : ''}`} aria-current={active === 'posts' ? 'page' : undefined}>
      <NavIcon name="posts" />
      <span>文章</span>
    </a>
    <a href="/account" class={`xt-mtb${active === 'account' ? ' active' : ''}`} aria-current={active === 'account' ? 'page' : undefined}>
      <svg class="xt-nav-ico" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
        <circle cx="12" cy="7" r="4" />
      </svg>
      <span>我的</span>
    </a>
  </nav>
)

export const SiteShell: FC<PropsWithChildren<SiteShellProps>> = ({
  active = 'none',
  degraded = false,
  children,
  ...docProps
}) => (
  <Document {...docProps} script="app">
    <SiteHeader active={active} />
    {degraded && (
      <div class="border-b border-[var(--orange-border)] bg-[var(--orange-soft)] text-[var(--orange-text)] text-xs py-2">
        <div class="container-xt flex items-center justify-between gap-2">
          <span>当前数据节点处于降级保护模式，部分实时列表正在恢复中，已优先展示可用缓存。</span>
          <a href="/api/health" class="underline font-mono-xt">status</a>
        </div>
      </div>
    )}
    <main class="flex-1">{children}</main>
    <SiteFooter />
    <MobileTabBar active={active} />
    <CommandPalette />
    <FeedbackDrawer />
  </Document>
)
