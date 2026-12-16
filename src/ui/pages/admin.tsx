/**
 * XTcer Admin Command Center（远超常规博客后台的站点运维与内容中枢）。
 *
 * 能力矩阵：
 *  1. 站点态势 & 运维总览（D1 延迟、全表计数、标签索引状态、物化快照年龄、环境绑定检查、一键 Smoke Test、一键重建索引/清缓存/清理过期数据/JSON 全量备份）
 *  2. 文章工作室（搜索、批量删除、AI 批量打标、分屏实时 Markdown 编辑器 + AI 润色/扩写/摘要/标题/翻译 + R2 粘贴传图）
 *  3. 免费福利 & 优惠管理（筛选、上下架切换、编辑/新增、批量 JSON 导入）
 *  4. 情报流管理（频道/优先级筛选、快捷新增/编辑、批量 JSON 推送）
 *  5. 评论审核 & 用户反馈中心（评论显隐/删除、反馈已处理标记/删除）
 *  6. 开发者导航管理（分类、排序、增删改）
 *  7. R2 图床管理（拖拽传图 + 哈希去重 + 标签 + 复制 Markdown）
 *  8. R2 文件分享中心（直传 + 500MB 分片上传 + 密码/过期时间/短链）
 *  9. 安全与 IP 黑名单
 * 10. 外观与主题令牌工作室（实时变量预览 + Banner 文案配置）
 */
import type { FC } from 'hono/jsx'
import { Document } from '../Layout'
import { BrandLogo } from '../Brand'

export const AdminLoginPage: FC<{ adminBase: string }> = ({ adminBase }) => (
  <Document title="管理登录 - XTcer Command Center" noIndex={true} script="admin">
    <div class="min-h-screen flex items-center justify-center p-4" data-admin-page="login" data-admin-base={adminBase}>
      <div class="xt-card w-full max-w-md p-7">
        <div class="flex items-center justify-between mb-6">
          <div class="xt-brand">
            <BrandLogo size={30} uid="adm-login" suffix="OPS" />
          </div>
          <button type="button" class="xt-icon-btn" data-toggle-theme title="切换主题">
            <svg class="icon-sun" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <circle cx="12" cy="12" r="4" /><path d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32l1.41 1.41M2 12h2m16 0h2M4.93 19.07l1.41-1.41m11.32-11.32l1.41-1.41" />
            </svg>
            <svg class="icon-moon" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M21 12.79A9 9 0 1111.21 3 7 7 0 0021 12.79z" />
            </svg>
          </button>
        </div>

        <h1 class="font-display text-2xl font-bold mb-1">站点控制台</h1>
        <p class="text-xs text-[var(--text-muted)] mb-6">输入 ADMIN_PASSWORD 进入站点状态监控与全栈管理后台</p>

        <form id="admin-login-form" class="space-y-4">
          <div>
            <label for="admin-pw" class="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">管理密码</label>
            <input type="password" id="admin-pw" class="xt-input" placeholder="输入管理口令…" required autofocus />
          </div>
          <p id="admin-login-err" class="text-xs text-[var(--red-text)] min-h-[1rem]" />
          <button type="submit" id="admin-login-btn" class="xt-btn xt-btn-primary w-full">进入控制台</button>
        </form>

        <div class="mt-6 pt-4 border-t border-[var(--border)] flex justify-between text-xs text-[var(--text-muted)]">
          <a href="/" class="hover:text-[var(--text)]">← 返回主站</a>
          <a href="/api/health" target="_blank" class="font-mono-xt hover:text-[var(--primary)]">/api/health</a>
        </div>
      </div>
    </div>
  </Document>
)

const ADMIN_TABS = [
  { id: 'overview', label: '态势与运维', group: 'OPS' },
  { id: 'hotspots', label: '点击热力', group: 'OPS' },
  { id: 'posts', label: '文章工作室', group: 'CONTENT' },
  { id: 'deals', label: '免费福利与优惠', group: 'CONTENT' },
  { id: 'feeds', label: '前沿情报流', group: 'CONTENT' },
  { id: 'links', label: '开发者导航', group: 'CONTENT' },
  { id: 'moderation', label: '评论与反馈', group: 'COMMUNITY' },
  { id: 'gallery', label: 'R2 图床', group: 'STORAGE' },
  { id: 'files', label: 'R2 文件分享', group: 'STORAGE' },
  { id: 'security', label: '安全与黑名单', group: 'SYSTEM' },
  { id: 'appearance', label: '外观与主题', group: 'SYSTEM' },
] as const

export const AdminConsolePage: FC<{ adminBase: string; initialTab?: string }> = ({
  adminBase,
  initialTab = 'overview',
}) => (
  <Document title="XTcer Command Center · 站点态势与全栈管理" noIndex={true} script="admin">
    <div
      class="admin-shell"
      id="admin-app"
      data-admin-page="console"
      data-admin-base={adminBase}
      data-initial-tab={initialTab}
    >
      {/* Left Navigation Rail */}
      <aside class="admin-sidebar">
        <div class="flex items-center justify-between px-2 pb-4 mb-2 border-b border-[var(--border)]">
          <a href="/" class="xt-brand text-sm" title="返回前台主站">
            <BrandLogo size={26} uid="adm-nav" suffix="OPS" />
          </a>
          <div class="flex items-center gap-1">
            <button type="button" class="xt-icon-btn" style="width:1.8rem;height:1.8rem" data-toggle-theme title="切换主题">
              <svg class="icon-sun" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <circle cx="12" cy="12" r="4" /><path d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32l1.41 1.41M2 12h2m16 0h2M4.93 19.07l1.41-1.41m11.32-11.32l1.41-1.41" />
              </svg>
              <svg class="icon-moon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M21 12.79A9 9 0 1111.21 3 7 7 0 0021 12.79z" />
              </svg>
            </button>
          </div>
        </div>

        <nav class="flex md:flex-col gap-1 flex-1">
          {ADMIN_TABS.map((t) => (
            <button
              type="button"
              class={`admin-nav-item${t.id === initialTab ? ' active' : ''}`}
              data-admin-tab={t.id}
            >
              <span class="flex-1">{t.label}</span>
              <span class="text-[10px] font-mono-xt opacity-50 hidden md:inline">{t.group}</span>
            </button>
          ))}
        </nav>

        <div class="hidden md:flex flex-col gap-1.5 pt-3 mt-3 border-t border-[var(--border)]">
          <a href="/" target="_blank" class="xt-btn xt-btn-sm w-full justify-start">查看主站 ↗</a>
          <button type="button" id="admin-logout-btn" class="xt-btn xt-btn-sm xt-btn-danger w-full justify-start">退出登录</button>
        </div>
      </aside>

      {/* Main Dynamic Workspace */}
      <main class="admin-main">
        <header class="flex flex-wrap items-center justify-between gap-3 pb-5 mb-6 border-b border-[var(--border)]">
          <div>
            <div class="text-[11px] font-mono-xt uppercase tracking-wider text-[var(--primary)]">XTCER EDGE OPS v2</div>
            <h1 id="admin-view-title" class="font-display text-2xl font-bold tracking-tight">态势与运维总览</h1>
          </div>
          <div class="flex items-center gap-2 flex-wrap">
            <span id="admin-health-pill" class="tone-pill tone-muted font-mono-xt">探测中…</span>
            <button type="button" id="admin-refresh-btn" class="xt-btn xt-btn-sm">刷新数据</button>
            <button type="button" id="admin-quick-purge" class="xt-btn xt-btn-sm">清边缘缓存</button>
            <button type="button" id="admin-new-post-quick" class="xt-btn xt-btn-sm xt-btn-primary">+ 写文章</button>
          </div>
        </header>

        {/* Active View Root (populated cleanly by modular src/client/admin.ts) */}
        <div id="admin-stage" class="space-y-6">
          <div class="xt-card p-8 text-center text-sm text-[var(--text-muted)]">正在载入站点态势数据…</div>
        </div>
      </main>
    </div>

    {/* Reusable Modal Shell for Editor / Quick Forms */}
    <div id="admin-modal" class="cmd-modal" role="dialog" aria-modal="true">
      <div class="cmd-backdrop" data-close-admin-modal />
      <div class="cmd-panel" style="max-width:960px;max-height:88vh">
        <div class="flex items-center justify-between px-5 py-3.5 border-b border-[var(--border)]">
          <h2 id="admin-modal-title" class="font-display text-base font-bold">编辑</h2>
          <button type="button" class="xt-btn xt-btn-xs" data-close-admin-modal>关闭 ESC</button>
        </div>
        <div id="admin-modal-body" class="p-5 overflow-y-auto flex-1" />
      </div>
    </div>
  </Document>
)
