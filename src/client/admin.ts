/**
 * XTcer Command Center — 全栈运维与内容管理控制台客户端（零重型前端框架，极速响应）。
 * 覆盖 10 大模块：态势运维总览、文章工作室(分屏Markdown+AI)、福利管理、情报管理、
 * 导航管理、评论与反馈审核、R2图床、R2分片文件分享、安全黑名单、外观主题工作室。
 */
import { marked } from 'marked'

const esc = (s: unknown) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')

function toast(msg: string, type: 'ok' | 'err' | 'info' = 'ok') {
  const c = document.getElementById('toast-container')
  if (!c) return
  const el = document.createElement('div')
  el.className = `xt-toast ${type}`
  el.textContent = msg
  c.appendChild(el)
  requestAnimationFrame(() => el.classList.add('show'))
  setTimeout(() => {
    el.classList.remove('show')
    setTimeout(() => el.remove(), 250)
  }, 3000)
}

async function apiJson<T = any>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init)
  const data = (await res.json().catch(() => ({}))) as any
  if (!res.ok) throw new Error(data?.error || `HTTP ${res.status}`)
  return data as T
}

function fmtSize(bytes: number | null | undefined): string {
  const b = Number(bytes || 0)
  if (b < 1024) return `${b} B`
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`
  return `${(b / 1024 / 1024).toFixed(2)} MB`
}

function fmtTime(iso: string | null | undefined): string {
  if (!iso) return '—'
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? String(iso) : d.toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
}

// Theme toggle everywhere in admin
document.addEventListener('click', (e) => {
  if ((e.target as HTMLElement)?.closest('[data-toggle-theme]')) {
    const isLight = document.documentElement.classList.toggle('light')
    try { localStorage.setItem('theme', isLight ? 'light' : 'dark') } catch {}
  }
})

// ---------------------------------------------------------------- Admin Login Page

const loginRoot = document.querySelector<HTMLElement>('[data-admin-page="login"]')
if (loginRoot) {
  const adminBase = loginRoot.dataset.adminBase || '/admin'
  const form = document.getElementById('admin-login-form') as HTMLFormElement | null
  const errEl = document.getElementById('admin-login-err')
  const btn = document.getElementById('admin-login-btn') as HTMLButtonElement | null

  form?.addEventListener('submit', async (e) => {
    e.preventDefault()
    if (errEl) errEl.textContent = ''
    const password = (document.getElementById('admin-pw') as HTMLInputElement).value
    if (btn) btn.disabled = true
    try {
      await apiJson('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
      })
      location.href = adminBase
    } catch (err: any) {
      if (errEl) errEl.textContent = err?.message || '登录失败'
      if (btn) btn.disabled = false
    }
  })
}

// ---------------------------------------------------------------- Admin Command Center

const consoleRoot = document.getElementById('admin-app')
if (consoleRoot) {
  const adminBase = consoleRoot.dataset.adminBase || '/admin'
  let activeTab = consoleRoot.dataset.initialTab || 'overview'
  const stage = document.getElementById('admin-stage')!
  const titleEl = document.getElementById('admin-view-title')!
  const healthPill = document.getElementById('admin-health-pill')!
  const modal = document.getElementById('admin-modal')!
  const modalTitle = document.getElementById('admin-modal-title')!
  const modalBody = document.getElementById('admin-modal-body')!

  const TAB_TITLES: Record<string, string> = {
    overview: '态势与运维总览',
    hotspots: '全站点击热点与 2D 坐标热力图',
    posts: '文章工作室',
    deals: '免费福利与优惠管理',
    feeds: '前沿情报流管理',
    links: '开发者导航管理',
    moderation: '评论与用户反馈中心',
    gallery: 'R2 图床管理',
    files: 'R2 文件分享中心',
    security: '安全与 IP 黑名单',
    appearance: '外观与主题令牌工作室',
  }

  function openModal(title: string, html: string) {
    modalTitle.textContent = title
    modalBody.innerHTML = html
    modal.classList.add('open')
  }

  function closeModal() {
    modal.classList.remove('open')
    modalBody.innerHTML = ''
  }

  document.querySelectorAll('[data-close-admin-modal]').forEach((el) => el.addEventListener('click', closeModal))
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && modal.classList.contains('open')) closeModal()
  })

  document.getElementById('admin-logout-btn')?.addEventListener('click', async () => {
    await fetch('/api/admin/logout', { method: 'POST' })
    location.href = `${adminBase}/login`
  })

  document.getElementById('admin-refresh-btn')?.addEventListener('click', () => loadTab(activeTab))

  document.getElementById('admin-quick-purge')?.addEventListener('click', async () => {
    try {
      const r = await apiJson('/api/admin/ops', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'purge_cache' }),
      })
      toast(`已清理内存 ${r.memCleared} 项 + 边缘 ${r.edgePathsPurged} 条路径`, 'ok')
    } catch (e: any) {
      toast(e.message, 'err')
    }
  })

  document.getElementById('admin-new-post-quick')?.addEventListener('click', () => openPostEditor(null))

  document.querySelectorAll<HTMLButtonElement>('[data-admin-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const tab = btn.dataset.adminTab || 'overview'
      loadTab(tab)
    })
  })

  async function refreshHealthPill() {
    try {
      const s = await apiJson('/api/admin/status')
      healthPill.className = `tone-pill font-mono-xt ${s.d1?.ok ? 'tone-green' : 'tone-red'}`
      healthPill.textContent = s.d1?.ok ? `D1 OK · ${s.d1.latencyMs}ms` : `D1 ERR`
      return s
    } catch {
      healthPill.className = 'tone-pill tone-red font-mono-xt'
      healthPill.textContent = 'API 不可达'
      return null
    }
  }

  async function loadTab(tab: string) {
    activeTab = tab
    titleEl.textContent = TAB_TITLES[tab] || tab
    document.querySelectorAll<HTMLButtonElement>('[data-admin-tab]').forEach((b) => {
      b.classList.toggle('active', b.dataset.adminTab === tab)
    })
    const urlPath = tab === 'overview' ? adminBase : `${adminBase}/${tab}`
    history.replaceState(null, '', urlPath)
    stage.innerHTML = '<div class="xt-card p-8 text-center text-sm text-[var(--text-muted)]">加载中…</div>'

    try {
      if (tab === 'overview') await renderOverview()
      else if (tab === 'hotspots') await renderHotspots()
      else if (tab === 'posts') await renderPosts()
      else if (tab === 'deals') await renderDeals()
      else if (tab === 'feeds') await renderFeeds()
      else if (tab === 'links') await renderLinks()
      else if (tab === 'moderation') await renderModeration()
      else if (tab === 'gallery') await renderGallery()
      else if (tab === 'files') await renderFiles()
      else if (tab === 'security') await renderSecurity()
      else if (tab === 'appearance') await renderAppearance()
    } catch (e: any) {
      stage.innerHTML = `<div class="xt-card p-6 text-sm text-[var(--red-text)]">加载失败：${esc(e?.message || e)}</div>`
    }
  }

  // =========================================================================
  // 1. OVERVIEW & LIVE OPS COCKPIT
  // =========================================================================
  async function renderOverview() {
    const s = await apiJson('/api/admin/status')
    healthPill.className = `tone-pill font-mono-xt ${s.d1?.ok ? 'tone-green' : 'tone-red'}`
    healthPill.textContent = s.d1?.ok ? `D1 OK · ${s.d1.latencyMs}ms` : 'D1 DEGRADED'

    const t = s.d1.tables || {}
    const c = s.cache || {}
    const totalEdge = (c.edgeHits || 0) + (c.edgeStaleHits || 0) + (c.edgeMisses || 0)
    const hitRate = totalEdge > 0 ? Math.round((((c.edgeHits || 0) + (c.edgeStaleHits || 0)) / totalEdge) * 100) : 0

    const bindings = Object.entries(s.bindings || {}) as Array<[string, boolean]>

    stage.innerHTML = `
      <!-- Top Telemetry Grid -->
      <div class="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-6 gap-3">
        <div class="xt-card p-4">
          <div class="text-xs text-[var(--text-muted)]">D1 连通与延迟</div>
          <div class="font-display text-2xl font-bold mt-1 ${s.d1.ok ? 'text-[var(--green-text)]' : 'text-[var(--red-text)]'}">${s.d1.ok ? `${s.d1.latencyMs}ms` : '异常'}</div>
          <div class="text-[11px] font-mono-xt text-[var(--text-muted)] mt-1">${s.d1.tagIndexReady ? '标签索引就绪 ✓' : '待回填标签索引'}</div>
        </div>
        <div class="xt-card p-4">
          <div class="text-xs text-[var(--text-muted)]">文章总数</div>
          <div class="font-display text-2xl font-bold mt-1 tabular-nums">${t.posts ?? '—'}</div>
          <div class="text-[11px] text-[var(--text-muted)] mt-1">未打标：${s.d1.untaggedPosts ?? 0}</div>
        </div>
        <div class="xt-card p-4">
          <div class="text-xs text-[var(--text-muted)]">福利 / 优惠</div>
          <div class="font-display text-2xl font-bold mt-1 tabular-nums text-[var(--green-text)]">${s.d1.activeDeals ?? 0}</div>
          <div class="text-[11px] text-[var(--text-muted)] mt-1">总库：${t.deals ?? '—'}</div>
        </div>
        <div class="xt-card p-4">
          <div class="text-xs text-[var(--text-muted)]">情报流条目</div>
          <div class="font-display text-2xl font-bold mt-1 tabular-nums text-[var(--primary)]">${t.feeds ?? '—'}</div>
          <div class="text-[11px] text-[var(--text-muted)] mt-1">索引行：${t.feed_tags ?? 0}</div>
        </div>
        <div class="xt-card p-4">
          <div class="text-xs text-[var(--text-muted)]">用户 / 评论</div>
          <div class="font-display text-2xl font-bold mt-1 tabular-nums">${t.users ?? 0} / ${t.comments ?? 0}</div>
          <div class="text-[11px] text-[var(--orange-text)] mt-1">待处理反馈：${s.d1.pendingFeedback ?? 0}</div>
        </div>
        <div class="xt-card p-4">
          <div class="text-xs text-[var(--text-muted)]">R2 图床 / 文件</div>
          <div class="font-display text-2xl font-bold mt-1 tabular-nums">${t.assets ?? 0} / ${t.files ?? 0}</div>
          <div class="text-[11px] font-mono-xt text-[var(--text-muted)] mt-1">黑名单：${t.blacklist ?? 0}</div>
        </div>
      </div>

      <!-- One-Click Ops Control Panel -->
      <section class="xt-card p-5">
        <div class="flex flex-wrap items-center justify-between gap-2 mb-4">
          <div>
            <h2 class="font-display text-base font-bold">一键运维操作台</h2>
            <p class="text-xs text-[var(--text-muted)]">直接管理 D1 标签索引、单行物化快照、边缘缓存与全站数据备份</p>
          </div>
          <span class="tone-pill tone-blue font-mono-xt">Build ${esc(s.build)}</span>
        </div>
        <div class="flex flex-wrap gap-2">
          <button class="xt-btn xt-btn-sm xt-btn-primary" data-ops="rebuild_tags">重建/回填标签索引 (feed_tags + post_tags)</button>
          <button class="xt-btn xt-btn-sm" data-ops="refresh_snapshots">刷新物化快照 (_snap:tags / counts)</button>
          <button class="xt-btn xt-btn-sm" data-ops="purge_cache">清空内存 + 边缘缓存</button>
          <button class="xt-btn xt-btn-sm" data-ops="cleanup_stale">清理过期会话与旧限流桶</button>
          <button class="xt-btn xt-btn-sm" id="ops-export-backup">导出全站 JSON 备份</button>
        </div>
        <pre id="ops-output" class="hidden mt-3 p-3 rounded bg-[var(--bg-subtle)] border border-[var(--border)] text-xs font-mono-xt overflow-x-auto text-[var(--text-secondary)]"></pre>
      </section>

      <!-- Diagnostics Row: Cache Telemetry + Env Checklist + Full Table Matrix -->
      <div class="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <section class="lg:col-span-5 xt-card p-5 space-y-3">
          <h2 class="font-display text-base font-bold">三层缓存与快照状态</h2>
          <div class="grid grid-cols-2 gap-2.5 text-xs">
            <div class="p-3 rounded bg-[var(--bg-subtle)] border border-[var(--border)]">
              <div class="text-[var(--text-muted)]">L1 内存命中 / 未中</div>
              <div class="font-mono-xt text-base font-bold mt-0.5">${c.memHits ?? 0} / ${c.memMisses ?? 0}</div>
              <div class="text-[11px] text-[var(--text-muted)]">活跃键：${c.memEntries ?? 0}</div>
            </div>
            <div class="p-3 rounded bg-[var(--bg-subtle)] border border-[var(--border)]">
              <div class="text-[var(--text-muted)]">L2 边缘命中率</div>
              <div class="font-mono-xt text-base font-bold mt-0.5 text-[var(--green-text)]">${hitRate}%</div>
              <div class="text-[11px] text-[var(--text-muted)]">HIT ${c.edgeHits ?? 0} · STALE ${c.edgeStaleHits ?? 0} · MISS ${c.edgeMisses ?? 0}</div>
            </div>
            <div class="p-3 rounded bg-[var(--bg-subtle)] border border-[var(--border)]">
              <div class="text-[var(--text-muted)]">标签快照年龄</div>
              <div class="font-mono-xt text-sm font-semibold mt-0.5">${s.d1.snapshots?.tagsAgeSec != null ? `${s.d1.snapshots.tagsAgeSec}s` : '未生成'}</div>
            </div>
            <div class="p-3 rounded bg-[var(--bg-subtle)] border border-[var(--border)]">
              <div class="text-[var(--text-muted)]">计数快照年龄</div>
              <div class="font-mono-xt text-sm font-semibold mt-0.5">${s.d1.snapshots?.countsAgeSec != null ? `${s.d1.snapshots.countsAgeSec}s` : '未生成'}</div>
            </div>
          </div>
          <div class="pt-2 border-t border-[var(--border)]">
            <div class="text-xs font-semibold text-[var(--text-muted)] mb-2">环境绑定检查（只显布尔态，不泄漏密钥）</div>
            <div class="flex flex-wrap gap-1.5">
              ${bindings.map(([k, ok]) => `<span class="tone-pill font-mono-xt ${ok ? 'tone-green' : 'tone-amber'}">${esc(k)}: ${ok ? 'OK' : '未配'}</span>`).join('')}
            </div>
          </div>
        </section>

        <!-- Live Smoke Tester -->
        <section class="lg:col-span-7 xt-card p-5">
          <div class="flex items-center justify-between gap-2 mb-3">
            <div>
              <h2 class="font-display text-base font-bold">全站路由实时巡检（Live Smoke Test）</h2>
              <p class="text-xs text-[var(--text-muted)]">并行检测核心公开页与 XML 端点的状态码、边缘缓存命中与真实耗时</p>
            </div>
            <button type="button" id="run-smoke-btn" class="xt-btn xt-btn-sm xt-btn-primary">运行巡检</button>
          </div>
          <div id="smoke-results" class="divide-y divide-[var(--border)] text-xs font-mono-xt">
            <div class="py-6 text-center text-[var(--text-muted)]">点击右上角「运行巡检」立即测试全站核心路由</div>
          </div>
        </section>
      </div>
    `

    stage.querySelectorAll<HTMLButtonElement>('[data-ops]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const action = btn.dataset.ops!
        btn.disabled = true
        const out = document.getElementById('ops-output')!
        try {
          const res = await apiJson('/api/admin/ops', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action }),
          })
          out.textContent = JSON.stringify(res, null, 2)
          out.classList.remove('hidden')
          toast(`执行成功：${action}`, 'ok')
          refreshHealthPill()
        } catch (e: any) {
          toast(e.message, 'err')
        } finally {
          btn.disabled = false
        }
      })
    })

    document.getElementById('ops-export-backup')?.addEventListener('click', async () => {
      try {
        const res = await fetch('/api/admin/ops', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'export_backup' }),
        })
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        const blob = await res.blob()
        const a = document.createElement('a')
        a.href = URL.createObjectURL(blob)
        a.download = `xtcer-backup-${new Date().toISOString().slice(0, 10)}.json`
        a.click()
        URL.revokeObjectURL(a.href)
        toast('全站备份已开始下载', 'ok')
      } catch (e: any) {
        toast(e.message, 'err')
      }
    })

    document.getElementById('run-smoke-btn')?.addEventListener('click', async () => {
      const box = document.getElementById('smoke-results')!
      const paths = ['/', '/deals', '/feeds', '/posts', '/tags', '/topics/ai', '/sitemap.xml', '/rss.xml', '/theme.css', '/api/health']
      box.innerHTML = '<div class="py-4 text-center text-[var(--text-muted)]">并发探测 10 条核心路由中…</div>'
      const rows = await Promise.all(
        paths.map(async (p) => {
          const t0 = performance.now()
          try {
            const r = await fetch(p, { cache: 'no-store' })
            const ms = Math.round(performance.now() - t0)
            return { path: p, status: r.status, cache: r.headers.get('X-XTcer-Cache') || '—', ms }
          } catch {
            return { path: p, status: 0, cache: 'ERR', ms: Math.round(performance.now() - t0) }
          }
        }),
      )
      box.innerHTML = rows
        .map(
          (r) => `
          <div class="py-2 flex items-center justify-between gap-2">
            <a href="${esc(r.path)}" target="_blank" class="text-[var(--text)] hover:text-[var(--primary)]">${esc(r.path)}</a>
            <div class="flex items-center gap-2">
              <span class="tone-pill ${r.cache === 'HIT' || r.cache === 'STALE' ? 'tone-green' : 'tone-muted'}">${esc(r.cache)}</span>
              <span class="tone-pill ${r.status >= 200 && r.status < 400 ? 'tone-green' : 'tone-red'}">${r.status || 'NET_ERR'}</span>
              <span class="w-14 text-right text-[var(--text-muted)]">${r.ms}ms</span>
            </div>
          </div>`,
        )
        .join('')
    })
  }

  // =========================================================================
  // 2. POSTS STUDIO (CRUD + Bulk Delete + AI Auto-Tag + Split Markdown Editor)
  // =========================================================================
  let postsPage = 1
  let postsQuery = ''

  async function renderPosts() {
    const qs = new URLSearchParams({ page: String(postsPage), limit: '25' })
    if (postsQuery) qs.set('q', postsQuery)
    const res = await apiJson(`/api/posts?${qs.toString()}`)
    const rows = res.data || []

    stage.innerHTML = `
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div class="flex items-center gap-2 flex-1 min-w-[240px] max-w-md">
          <input type="search" id="posts-search-input" class="xt-input" placeholder="搜索文章标题/摘要…" value="${esc(postsQuery)}" />
          <button class="xt-btn xt-btn-sm" id="posts-search-btn">搜索</button>
        </div>
        <div class="flex items-center gap-2 flex-wrap">
          <button class="xt-btn xt-btn-sm" id="posts-ai-tag-btn">AI 批量补标签</button>
          <button class="xt-btn xt-btn-sm xt-btn-danger hidden" id="posts-bulk-del-btn">删除选中</button>
          <button class="xt-btn xt-btn-sm xt-btn-primary" id="posts-new-btn">+ 新建文章</button>
        </div>
      </div>

      <div class="xt-card overflow-x-auto">
        <table class="w-full text-sm border-collapse">
          <thead>
            <tr class="border-b border-[var(--border)] bg-[var(--bg-subtle)] text-xs text-[var(--text-muted)]">
              <th class="px-3 py-2.5 w-8"><input type="checkbox" id="posts-select-all" /></th>
              <th class="text-left px-3 py-2.5">标题</th>
              <th class="text-left px-3 py-2.5">标签</th>
              <th class="text-right px-3 py-2.5">浏览</th>
              <th class="text-left px-3 py-2.5">发布时间</th>
              <th class="text-right px-3 py-2.5">操作</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-[var(--border)]">
            ${rows
              .map(
                (p: any) => `
              <tr class="hover:bg-[var(--surface-hover)]">
                <td class="px-3 py-2.5"><input type="checkbox" class="post-check" value="${esc(p.id)}" /></td>
                <td class="px-3 py-2.5 max-w-md">
                  <a href="/posts/${esc(p.id)}" target="_blank" class="font-medium hover:text-[var(--primary)] line-clamp-1">${esc(p.title)}</a>
                </td>
                <td class="px-3 py-2.5">
                  <div class="flex flex-wrap gap-1">${(p.tags || []).slice(0, 4).map((t: string) => `<span class="tone-pill tone-muted">#${esc(t)}</span>`).join('')}</div>
                </td>
                <td class="px-3 py-2.5 text-right font-mono-xt text-xs text-[var(--text-muted)]">${p.views || 0}</td>
                <td class="px-3 py-2.5 font-mono-xt text-xs text-[var(--text-muted)] whitespace-nowrap">${fmtTime(p.created_at)}</td>
                <td class="px-3 py-2.5 text-right whitespace-nowrap">
                  <button class="xt-btn xt-btn-xs" data-edit-post="${esc(p.id)}">编辑</button>
                  <button class="xt-btn xt-btn-xs xt-btn-danger" data-del-post="${esc(p.id)}">删除</button>
                </td>
              </tr>`,
              )
              .join('') || '<tr><td colspan="6" class="p-8 text-center text-[var(--text-muted)]">暂无文章</td></tr>'}
          </tbody>
        </table>
      </div>

      <div class="flex items-center justify-between text-xs text-[var(--text-muted)]">
        <span class="font-mono-xt">共 ${res.total ?? rows.length} 篇 · 第 ${res.page}/${res.totalPages} 页</span>
        <div class="flex gap-1.5">
          <button class="xt-btn xt-btn-xs" id="posts-prev" ${postsPage <= 1 ? 'disabled' : ''}>上一页</button>
          <button class="xt-btn xt-btn-xs" id="posts-next" ${postsPage >= (res.totalPages || 1) ? 'disabled' : ''}>下一页</button>
        </div>
      </div>
    `

    const syncBulk = () => {
      const ids = Array.from(stage.querySelectorAll<HTMLInputElement>('.post-check:checked')).map((i) => i.value)
      const btn = document.getElementById('posts-bulk-del-btn')!
      btn.classList.toggle('hidden', ids.length === 0)
      btn.textContent = `删除选中 (${ids.length})`
    }

    document.getElementById('posts-select-all')?.addEventListener('change', (e) => {
      const checked = (e.target as HTMLInputElement).checked
      stage.querySelectorAll<HTMLInputElement>('.post-check').forEach((c) => (c.checked = checked))
      syncBulk()
    })
    stage.querySelectorAll('.post-check').forEach((c) => c.addEventListener('change', syncBulk))

    document.getElementById('posts-search-btn')?.addEventListener('click', () => {
      postsQuery = (document.getElementById('posts-search-input') as HTMLInputElement).value.trim()
      postsPage = 1
      renderPosts()
    })
    document.getElementById('posts-search-input')?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        postsQuery = (e.target as HTMLInputElement).value.trim()
        postsPage = 1
        renderPosts()
      }
    })
    document.getElementById('posts-prev')?.addEventListener('click', () => { postsPage--; renderPosts() })
    document.getElementById('posts-next')?.addEventListener('click', () => { postsPage++; renderPosts() })
    document.getElementById('posts-new-btn')?.addEventListener('click', () => openPostEditor(null))

    document.getElementById('posts-ai-tag-btn')?.addEventListener('click', async (e) => {
      const b = e.currentTarget as HTMLButtonElement
      b.disabled = true
      b.textContent = 'AI 打标中…'
      try {
        const r = await apiJson('/api/ai/tag', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })
        toast(`已完成 ${r.tagged}/${r.total} 篇文章自动打标`, 'ok')
        renderPosts()
      } catch (err: any) {
        toast(err.message, 'err')
      } finally {
        b.disabled = false
        b.textContent = 'AI 批量补标签'
      }
    })

    document.getElementById('posts-bulk-del-btn')?.addEventListener('click', async () => {
      const ids = Array.from(stage.querySelectorAll<HTMLInputElement>('.post-check:checked')).map((i) => i.value)
      if (!ids.length || !confirm(`确认永久删除选中的 ${ids.length} 篇文章？`)) return
      try {
        await apiJson('/api/posts/batch-delete', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ids }),
        })
        toast(`已删除 ${ids.length} 篇文章`, 'ok')
        renderPosts()
      } catch (e: any) {
        toast(e.message, 'err')
      }
    })

    stage.querySelectorAll<HTMLButtonElement>('[data-edit-post]').forEach((b) => {
      b.addEventListener('click', async () => {
        try {
          const post = await apiJson(`/api/posts/${b.dataset.editPost}`)
          openPostEditor(post)
        } catch (e: any) {
          toast(e.message, 'err')
        }
      })
    })

    stage.querySelectorAll<HTMLButtonElement>('[data-del-post]').forEach((b) => {
      b.addEventListener('click', async () => {
        if (!confirm('确认删除这篇文章？')) return
        try {
          await apiJson(`/api/posts/${b.dataset.delPost}`, { method: 'DELETE' })
          toast('文章已删除', 'ok')
          renderPosts()
        } catch (e: any) {
          toast(e.message, 'err')
        }
      })
    })
  }

  function openPostEditor(post: any | null) {
    openModal(
      post ? '编辑文章' : '新建深度文章',
      `
      <form id="post-editor-form" class="space-y-3">
        <input id="pe-title" class="xt-input font-semibold" placeholder="文章标题 *" value="${esc(post?.title || '')}" required />
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <input id="pe-tags" class="xt-input" placeholder="标签（英文逗号分隔，如 ai,cloudflare,security）" value="${esc((post?.tags || []).join(', '))}" />
          <input id="pe-author" class="xt-input" placeholder="作者（默认 XTcer）" value="${esc(post?.author || 'XTcer')}" />
        </div>
        <input id="pe-summary" class="xt-input" placeholder="文章摘要（选填，不填自动提取）" value="${esc(post?.summary || '')}" />

        <div class="flex flex-wrap items-center gap-1.5 pt-1">
          <span class="text-xs text-[var(--text-muted)]">AI 写作助手：</span>
          ${[
            ['polish', '润色'], ['expand', '扩写'], ['summarize', '生成摘要'],
            ['tag', '生成标签'], ['title', '标题建议'], ['translate-en', '译英文'],
          ].map(([act, lbl]) => `<button type="button" class="xt-btn xt-btn-xs" data-ai-act="${act}">${lbl}</button>`).join('')}
          <label class="xt-btn xt-btn-xs ml-auto cursor-pointer">
            上传插图(R2)
            <input type="file" id="pe-img-upload" accept="image/*" class="hidden" />
          </label>
        </div>

        <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
          <textarea id="pe-content" class="xt-textarea font-mono-xt text-xs" rows="16" placeholder="Markdown 正文…">${esc(post?.content || '')}</textarea>
          <div id="pe-preview" class="xt-prose p-3.5 rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--bg-subtle)] overflow-y-auto max-h-[380px] text-sm"></div>
        </div>

        <div class="flex items-center justify-end gap-2 pt-2 border-t border-[var(--border)]">
          <button type="button" class="xt-btn xt-btn-sm" data-close-admin-modal>取消</button>
          <button type="submit" id="pe-save-btn" class="xt-btn xt-btn-sm xt-btn-primary">${post ? '保存修改' : '立即发布'}</button>
        </div>
      </form>
      `,
    )

    const contentEl = document.getElementById('pe-content') as HTMLTextAreaElement
    const previewEl = document.getElementById('pe-preview')!
    const syncPreview = () => {
      previewEl.innerHTML = marked.parse(contentEl.value || '*实时 Markdown 预览区*', { async: false }) as string
    }
    contentEl.addEventListener('input', syncPreview)
    syncPreview()

    modalBody.querySelectorAll('[data-close-admin-modal]').forEach((el) => el.addEventListener('click', closeModal))

    document.getElementById('pe-img-upload')?.addEventListener('change', async (e) => {
      const file = (e.target as HTMLInputElement).files?.[0]
      if (!file) return
      const fd = new FormData()
      fd.append('file', file)
      try {
        const res = await apiJson('/api/upload', { method: 'POST', body: fd })
        contentEl.value += `\n![${file.name}](${res.url})\n`
        syncPreview()
        toast('图片已上传 R2 并插入正文', 'ok')
      } catch (err: any) {
        toast(err.message, 'err')
      }
    })

    modalBody.querySelectorAll<HTMLButtonElement>('[data-ai-act]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const action = btn.dataset.aiAct!
        const title = (document.getElementById('pe-title') as HTMLInputElement).value
        btn.disabled = true
        try {
          const r = await apiJson('/api/ai', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action, title, content: contentEl.value || title }),
          })
          if (action === 'summarize') {
            ;(document.getElementById('pe-summary') as HTMLInputElement).value = r.result.trim()
          } else if (action === 'tag') {
            ;(document.getElementById('pe-tags') as HTMLInputElement).value = r.result.trim()
          } else if (action === 'title') {
            toast(`标题建议已复制到剪贴板`, 'info')
            navigator.clipboard?.writeText(r.result).catch(() => {})
            alert(`AI 标题建议：\n\n${r.result}`)
          } else {
            contentEl.value = r.result
            syncPreview()
          }
          toast(`AI (${r.model}) 完成`, 'ok')
        } catch (err: any) {
          toast(err.message, 'err')
        } finally {
          btn.disabled = false
        }
      })
    })

    document.getElementById('post-editor-form')?.addEventListener('submit', async (e) => {
      e.preventDefault()
      const payload = {
        title: (document.getElementById('pe-title') as HTMLInputElement).value.trim(),
        summary: (document.getElementById('pe-summary') as HTMLInputElement).value.trim(),
        author: (document.getElementById('pe-author') as HTMLInputElement).value.trim() || 'XTcer',
        tags: (document.getElementById('pe-tags') as HTMLInputElement).value.split(/[,，]/).map((s) => s.trim().toLowerCase()).filter(Boolean),
        content: contentEl.value,
      }
      try {
        if (post?.id) {
          await apiJson(`/api/posts/${post.id}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          })
          toast('文章已更新并清理边缘缓存', 'ok')
        } else {
          await apiJson('/api/posts', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          })
          toast('新文章已发布', 'ok')
        }
        closeModal()
        if (activeTab === 'posts') renderPosts()
      } catch (err: any) {
        toast(err.message, 'err')
      }
    })
  }

  // =========================================================================
  // 3. DEALS MANAGER
  // =========================================================================
  async function renderDeals() {
    const deals: any[] = await apiJson('/api/deals?all=1')
    stage.innerHTML = `
      <div class="flex flex-wrap items-center justify-between gap-2">
        <input id="deal-q" class="xt-input max-w-xs" placeholder="过滤厂商 / 产品 / 分类…" />
        <div class="flex gap-2">
          <button class="xt-btn xt-btn-sm" id="deal-batch-btn">批量 JSON 导入</button>
          <button class="xt-btn xt-btn-sm xt-btn-primary" id="deal-add-btn">+ 新增福利/优惠</button>
        </div>
      </div>
      <div class="xt-card overflow-x-auto">
        <table class="w-full text-sm border-collapse">
          <thead>
            <tr class="border-b border-[var(--border)] bg-[var(--bg-subtle)] text-xs text-[var(--text-muted)]">
              <th class="text-left px-3 py-2.5">厂商</th>
              <th class="text-left px-3 py-2.5">产品</th>
              <th class="text-left px-3 py-2.5">价格</th>
              <th class="text-left px-3 py-2.5">分类</th>
              <th class="text-left px-3 py-2.5">状态</th>
              <th class="text-right px-3 py-2.5">操作</th>
            </tr>
          </thead>
          <tbody id="deals-tbody" class="divide-y divide-[var(--border)]"></tbody>
        </table>
      </div>
    `

    const renderRows = (q = '') => {
      const ql = q.toLowerCase()
      const filtered = ql
        ? deals.filter((d) => `${d.provider} ${d.product} ${d.category} ${d.price}`.toLowerCase().includes(ql))
        : deals
      const tbody = document.getElementById('deals-tbody')!
      tbody.innerHTML =
        filtered
          .slice(0, 200)
          .map(
            (d) => `
          <tr class="hover:bg-[var(--surface-hover)]">
            <td class="px-3 py-2 font-semibold whitespace-nowrap">${esc(d.provider)}</td>
            <td class="px-3 py-2 max-w-sm truncate">${esc(d.product)}</td>
            <td class="px-3 py-2 font-mono-xt text-xs text-[var(--green-text)] whitespace-nowrap">${esc(d.price)}</td>
            <td class="px-3 py-2"><span class="tone-pill tone-muted">${esc(d.category)}</span></td>
            <td class="px-3 py-2">
              <button class="tone-pill cursor-pointer ${d.is_active ? 'tone-green' : 'tone-muted'}" data-toggle-deal="${esc(d.id)}" data-active="${d.is_active ? '1' : '0'}">${d.is_active ? '上架中' : '已下架'}</button>
            </td>
            <td class="px-3 py-2 text-right whitespace-nowrap">
              <button class="xt-btn xt-btn-xs" data-edit-deal="${esc(d.id)}">编辑</button>
              <button class="xt-btn xt-btn-xs xt-btn-danger" data-del-deal="${esc(d.id)}">删除</button>
            </td>
          </tr>`,
          )
          .join('') || '<tr><td colspan="6" class="p-8 text-center text-[var(--text-muted)]">无匹配数据</td></tr>'
    }
    renderRows()

    document.getElementById('deal-q')?.addEventListener('input', (e) => renderRows((e.target as HTMLInputElement).value.trim()))
    document.getElementById('deal-add-btn')?.addEventListener('click', () => openDealModal(null))
    document.getElementById('deal-batch-btn')?.addEventListener('click', () => {
      openModal(
        '批量导入优惠 JSON (/api/deals/batch)',
        `
        <form id="deal-batch-form" class="space-y-3">
          <textarea id="deal-batch-json" class="xt-textarea font-mono-xt text-xs" rows="12" placeholder='{"deals":[{"provider":"Cloudflare","product":"Workers Free","price":"免费","price_cny":0,"category":"hosting","url":"https://workers.cloudflare.com"}]}'></textarea>
          <button type="submit" class="xt-btn xt-btn-primary">开始导入</button>
        </form>`,
      )
      document.getElementById('deal-batch-form')?.addEventListener('submit', async (e) => {
        e.preventDefault()
        try {
          const payload = JSON.parse((document.getElementById('deal-batch-json') as HTMLTextAreaElement).value)
          const r = await apiJson('/api/deals/batch', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) })
          toast(`已导入 ${r.inserted} 条`, 'ok')
          closeModal()
          renderDeals()
        } catch (err: any) {
          toast(err.message, 'err')
        }
      })
    })

    stage.addEventListener('click', async (e) => {
      const el = e.target as HTMLElement
      const toggle = el.closest<HTMLButtonElement>('[data-toggle-deal]')
      if (toggle) {
        const next = toggle.dataset.active !== '1'
        await apiJson('/api/deals', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: toggle.dataset.toggleDeal, is_active: next }) })
        toast(next ? '已上架' : '已下架', 'ok')
        return renderDeals()
      }
      const edit = el.closest<HTMLButtonElement>('[data-edit-deal]')
      if (edit) {
        const d = deals.find((x) => x.id === edit.dataset.editDeal)
        if (d) openDealModal(d)
        return
      }
      const del = el.closest<HTMLButtonElement>('[data-del-deal]')
      if (del && confirm('确认删除该条福利？')) {
        await apiJson(`/api/deals?id=${encodeURIComponent(del.dataset.delDeal!)}`, { method: 'DELETE' })
        toast('已删除', 'ok')
        return renderDeals()
      }
    })
  }

  function openDealModal(d: any | null) {
    openModal(
      d ? '编辑福利 / 优惠' : '新增福利 / 优惠',
      `
      <form id="deal-form" class="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <input id="df-provider" class="xt-input" placeholder="厂商 *" value="${esc(d?.provider || '')}" required />
        <input id="df-product" class="xt-input" placeholder="产品名称 *" value="${esc(d?.product || '')}" required />
        <input id="df-price" class="xt-input" placeholder="展示价格 *（如 免费 / ¥29/年）" value="${esc(d?.price || '')}" required />
        <input id="df-price-cny" type="number" step="0.01" class="xt-input" placeholder="折算人民币数字（免费填 0）" value="${esc(d?.price_cny ?? '')}" />
        <input id="df-category" class="xt-input" placeholder="分类 *（compute/ai/hosting/database/domain 等）" value="${esc(d?.category || 'compute')}" required />
        <input id="df-region" class="xt-input" placeholder="地区（global / cn）" value="${esc(d?.region || 'global')}" />
        <input id="df-config" class="xt-input" placeholder="规格配置（如 2核2G / 40G）" value="${esc(d?.config || '')}" />
        <input id="df-expiry" class="xt-input" placeholder="截止日期 YYYY-MM-DD（留空常驻）" value="${esc(d?.expiry || '')}" />
        <input id="df-url" class="xt-input sm:col-span-2" placeholder="领取链接 URL" value="${esc(d?.url || '')}" />
        <textarea id="df-notes" class="xt-textarea sm:col-span-2" rows="3" placeholder="备注说明">${esc(d?.notes || '')}</textarea>
        <div class="sm:col-span-2 flex justify-end gap-2">
          <button type="submit" class="xt-btn xt-btn-primary">${d ? '保存修改' : '创建'}</button>
        </div>
      </form>`,
    )
    document.getElementById('deal-form')?.addEventListener('submit', async (e) => {
      e.preventDefault()
      const cnyVal = (document.getElementById('df-price-cny') as HTMLInputElement).value
      const payload: any = {
        provider: (document.getElementById('df-provider') as HTMLInputElement).value.trim(),
        product: (document.getElementById('df-product') as HTMLInputElement).value.trim(),
        price: (document.getElementById('df-price') as HTMLInputElement).value.trim(),
        price_cny: cnyVal !== '' ? Number(cnyVal) : null,
        category: (document.getElementById('df-category') as HTMLInputElement).value.trim(),
        region: (document.getElementById('df-region') as HTMLInputElement).value.trim() || 'global',
        config: (document.getElementById('df-config') as HTMLInputElement).value.trim() || null,
        expiry: (document.getElementById('df-expiry') as HTMLInputElement).value.trim() || null,
        url: (document.getElementById('df-url') as HTMLInputElement).value.trim() || null,
        notes: (document.getElementById('df-notes') as HTMLTextAreaElement).value.trim() || null,
      }
      try {
        if (d?.id) {
          await apiJson('/api/deals', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: d.id, ...payload }) })
        } else {
          await apiJson('/api/deals', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) })
        }
        toast('保存成功', 'ok')
        closeModal()
        renderDeals()
      } catch (err: any) {
        toast(err.message, 'err')
      }
    })
  }

  // =========================================================================
  // 4. FEEDS MANAGER
  // =========================================================================
  async function renderFeeds() {
    const feeds: any[] = await apiJson('/api/feeds?limit=120')
    stage.innerHTML = `
      <div class="flex flex-wrap items-center justify-between gap-2">
        <span class="text-xs text-[var(--text-muted)]">最近 120 条情报（支持一键新增或删除）</span>
        <button class="xt-btn xt-btn-sm xt-btn-primary" id="feed-add-btn">+ 发布情报</button>
      </div>
      <div class="xt-card overflow-x-auto">
        <table class="w-full text-sm border-collapse">
          <thead>
            <tr class="border-b border-[var(--border)] bg-[var(--bg-subtle)] text-xs text-[var(--text-muted)]">
              <th class="text-left px-3 py-2.5">频道</th>
              <th class="text-left px-3 py-2.5">标题</th>
              <th class="text-left px-3 py-2.5">优先级</th>
              <th class="text-left px-3 py-2.5">时间</th>
              <th class="text-right px-3 py-2.5">操作</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-[var(--border)]">
            ${feeds
              .map(
                (f) => `
              <tr class="hover:bg-[var(--surface-hover)]">
                <td class="px-3 py-2"><span class="tone-pill tone-blue">${esc(f.feed_type)}</span></td>
                <td class="px-3 py-2 max-w-md truncate">${f.url ? `<a href="${esc(f.url)}" target="_blank" class="hover:text-[var(--primary)]">${esc(f.title)}</a>` : esc(f.title)}</td>
                <td class="px-3 py-2"><span class="tone-pill ${f.priority === 'critical' ? 'tone-red' : 'tone-muted'}">${esc(f.priority || 'normal')}</span></td>
                <td class="px-3 py-2 font-mono-xt text-xs text-[var(--text-muted)] whitespace-nowrap">${fmtTime(f.published_at || f.created_at)}</td>
                <td class="px-3 py-2 text-right"><button class="xt-btn xt-btn-xs xt-btn-danger" data-del-feed="${esc(f.id)}">删除</button></td>
              </tr>`,
              )
              .join('') || '<tr><td colspan="5" class="p-8 text-center text-[var(--text-muted)]">暂无情报</td></tr>'}
          </tbody>
        </table>
      </div>
    `
    document.getElementById('feed-add-btn')?.addEventListener('click', () => {
      openModal(
        '发布新情报',
        `
        <form id="feed-form" class="space-y-3">
          <div class="grid grid-cols-2 gap-2.5">
            <select id="ff-type" class="xt-select">
              <option value="ai_monetization">AI (ai_monetization)</option>
              <option value="security">安全 (security)</option>
              <option value="github_trending">GitHub (github_trending)</option>
              <option value="devtool_launch">工具 (devtool_launch)</option>
              <option value="deal_hunt">捡漏 (deal_hunt)</option>
              <option value="crypto_alpha">加密 (crypto_alpha)</option>
              <option value="industry_move">行业 (industry_move)</option>
              <option value="learn_alpha">学习 (learn_alpha)</option>
            </select>
            <select id="ff-priority" class="xt-select">
              <option value="normal">常规 (normal)</option>
              <option value="critical">高危/关键 (critical)</option>
            </select>
          </div>
          <input id="ff-title" class="xt-input" placeholder="情报标题 *" required />
          <input id="ff-url" class="xt-input" placeholder="原文链接 URL" />
          <div class="grid grid-cols-2 gap-2.5">
            <input id="ff-source" class="xt-input" placeholder="来源名称" />
            <input id="ff-tags" class="xt-input" placeholder="标签（逗号分隔）" />
          </div>
          <textarea id="ff-summary" class="xt-textarea" rows="3" placeholder="一句话摘要"></textarea>
          <button type="submit" class="xt-btn xt-btn-primary">发布情报</button>
        </form>`,
      )
      document.getElementById('feed-form')?.addEventListener('submit', async (e) => {
        e.preventDefault()
        try {
          await apiJson('/api/feeds', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              feed_type: (document.getElementById('ff-type') as HTMLInputElement).value,
              priority: (document.getElementById('ff-priority') as HTMLInputElement).value,
              title: (document.getElementById('ff-title') as HTMLInputElement).value.trim(),
              url: (document.getElementById('ff-url') as HTMLInputElement).value.trim() || null,
              source: (document.getElementById('ff-source') as HTMLInputElement).value.trim() || null,
              tags: (document.getElementById('ff-tags') as HTMLInputElement).value.split(/[,，]/).map((s) => s.trim().toLowerCase()).filter(Boolean),
              summary: (document.getElementById('ff-summary') as HTMLTextAreaElement).value.trim() || null,
            }),
          })
          toast('情报已发布', 'ok')
          closeModal()
          renderFeeds()
        } catch (err: any) {
          toast(err.message, 'err')
        }
      })
    })
    stage.querySelectorAll<HTMLButtonElement>('[data-del-feed]').forEach((b) => {
      b.addEventListener('click', async () => {
        if (!confirm('删除此条情报？')) return
        await apiJson(`/api/feeds?id=${encodeURIComponent(b.dataset.delFeed!)}`, { method: 'DELETE' })
        toast('已删除', 'ok')
        renderFeeds()
      })
    })
  }

  // =========================================================================
  // 5. LINKS MANAGER
  // =========================================================================
  async function renderLinks() {
    const links: any[] = await apiJson('/api/links')
    stage.innerHTML = `
      <div class="flex justify-end"><button class="xt-btn xt-btn-sm xt-btn-primary" id="link-add-btn">+ 新增导航</button></div>
      <div class="xt-card overflow-x-auto">
        <table class="w-full text-sm border-collapse">
          <thead>
            <tr class="border-b border-[var(--border)] bg-[var(--bg-subtle)] text-xs text-[var(--text-muted)]">
              <th class="text-left px-3 py-2.5">名称</th>
              <th class="text-left px-3 py-2.5">分类</th>
              <th class="text-left px-3 py-2.5">URL</th>
              <th class="text-right px-3 py-2.5">操作</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-[var(--border)]">
            ${links
              .map(
                (l) => `
              <tr class="hover:bg-[var(--surface-hover)]">
                <td class="px-3 py-2 font-medium">${esc(l.icon || '🔗')} ${esc(l.title)}</td>
                <td class="px-3 py-2"><span class="tone-pill tone-muted">${esc(l.category)}</span></td>
                <td class="px-3 py-2 font-mono-xt text-xs text-[var(--text-muted)] max-w-xs truncate">${esc(l.url)}</td>
                <td class="px-3 py-2 text-right">
                  <button class="xt-btn xt-btn-xs xt-btn-danger" data-del-link="${esc(l.id)}">删除</button>
                </td>
              </tr>`,
              )
              .join('') || '<tr><td colspan="4" class="p-8 text-center text-[var(--text-muted)]">暂无导航链接</td></tr>'}
          </tbody>
        </table>
      </div>
    `
    document.getElementById('link-add-btn')?.addEventListener('click', () => {
      openModal(
        '新增导航链接',
        `
        <form id="link-form" class="space-y-3">
          <div class="grid grid-cols-2 gap-2.5">
            <input id="lf-title" class="xt-input" placeholder="名称 *" required />
            <input id="lf-cat" class="xt-input" placeholder="分类（如 开发工具）" value="开发工具" />
          </div>
          <input id="lf-url" class="xt-input" placeholder="https://... *" required />
          <div class="grid grid-cols-3 gap-2.5">
            <input id="lf-icon" class="xt-input" placeholder="图标/Emoji" />
            <input id="lf-desc" class="xt-input col-span-2" placeholder="简短描述" />
          </div>
          <button type="submit" class="xt-btn xt-btn-primary">保存</button>
        </form>`,
      )
      document.getElementById('link-form')?.addEventListener('submit', async (e) => {
        e.preventDefault()
        await apiJson('/api/links', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            title: (document.getElementById('lf-title') as HTMLInputElement).value.trim(),
            category: (document.getElementById('lf-cat') as HTMLInputElement).value.trim() || '默认',
            url: (document.getElementById('lf-url') as HTMLInputElement).value.trim(),
            icon: (document.getElementById('lf-icon') as HTMLInputElement).value.trim(),
            description: (document.getElementById('lf-desc') as HTMLInputElement).value.trim(),
          }),
        })
        toast('导航已添加', 'ok')
        closeModal()
        renderLinks()
      })
    })
    stage.querySelectorAll<HTMLButtonElement>('[data-del-link]').forEach((b) => {
      b.addEventListener('click', async () => {
        if (!confirm('删除此导航？')) return
        await apiJson(`/api/links/${b.dataset.delLink}`, { method: 'DELETE' })
        toast('已删除', 'ok')
        renderLinks()
      })
    })
  }

  // =========================================================================
  // 6. COMMENTS & PRIVATE FEEDBACK TICKET INBOX (ZERO-XSS PLAIN TEXT)
  // =========================================================================
  const FB_CAT_MAP: Record<string, string> = {
    broken_deal: '失效福利',
    bug: '站点 Bug',
    suggestion: '功能建议',
    request: '求资源',
    contact: '私信交流',
    general: '其他反馈',
  }

  async function renderModeration() {
    const [cmRes, fbRes] = await Promise.all([apiJson('/api/comments?all=1'), apiJson('/api/admin/feedback')])
    const comments: any[] = cmRes.comments || []
    const feedbacks: any[] = fbRes.items || []
    const openCount = feedbacks.filter((f) => f.status === 'open').length

    stage.innerHTML = `
      <div class="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <section class="xl:col-span-5 xt-card p-5 space-y-3">
          <div class="flex items-center justify-between">
            <h2 class="font-display text-base font-bold">文章评论审核</h2>
            <span class="tone-pill tone-muted font-mono-xt">${comments.length}</span>
          </div>
          <div class="divide-y divide-[var(--border)] max-h-[70vh] overflow-y-auto">
            ${comments
              .map(
                (c) => `
              <div class="py-3 space-y-1.5">
                <div class="flex items-center justify-between gap-2 text-xs">
                  <div>
                    <strong class="text-[var(--text)]">${esc(c.author)}</strong>
                    <span class="text-[var(--text-muted)] font-mono-xt ml-2">${fmtTime(c.created_at)}</span>
                    <a href="/posts/${esc(c.post_id)}#comments" target="_blank" class="text-[var(--primary)] ml-2 hover:underline">查看文章 ↗</a>
                  </div>
                  <span class="tone-pill ${c.status === 'visible' ? 'tone-green' : 'tone-amber'}">${esc(c.status)}</span>
                </div>
                <p class="text-xs text-[var(--text-secondary)] whitespace-pre-wrap">${esc(c.content)}</p>
                <div class="flex gap-1.5">
                  <button class="xt-btn xt-btn-xs" data-cm-toggle="${esc(c.id)}" data-cm-next="${c.status === 'visible' ? 'hidden' : 'visible'}">${c.status === 'visible' ? '隐藏' : '恢复显示'}</button>
                  <button class="xt-btn xt-btn-xs xt-btn-danger" data-cm-del="${esc(c.id)}">删除</button>
                </div>
              </div>`,
              )
              .join('') || '<div class="py-8 text-center text-xs text-[var(--text-muted)]">暂无评论</div>'}
          </div>
        </section>

        <section class="xl:col-span-7 xt-card p-5 space-y-3">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 class="font-display text-base font-bold">私密反馈与双向工单收件箱</h2>
              <p class="text-[11px] text-[var(--text-muted)]">纯文本回复，仅原提交者凭查询码或登录账号可见（绝不公开渲染）</p>
            </div>
            <div class="flex items-center gap-1.5">
              ${openCount > 0 ? `<span class="tone-pill tone-amber font-mono-xt">待回复 ${openCount}</span>` : ''}
              <span class="tone-pill tone-muted font-mono-xt">共 ${feedbacks.length}</span>
            </div>
          </div>
          <div class="divide-y divide-[var(--border)] max-h-[70vh] overflow-y-auto">
            ${feedbacks
              .map((f) => {
                const status = f.status || (f.handled ? 'replied' : 'open')
                const stPill =
                  status === 'closed'
                    ? '<span class="tone-pill tone-muted">已关闭</span>'
                    : status === 'replied'
                      ? '<span class="tone-pill tone-green">已回复</span>'
                      : '<span class="tone-pill tone-amber">待回复</span>'
                const catName = FB_CAT_MAP[f.category || 'general'] || '其他反馈'
                const msgs: any[] = Array.isArray(f.messages) ? f.messages : []
                return `
              <div class="py-4 space-y-2.5">
                <div class="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div class="flex flex-wrap items-center gap-1.5">
                    <span class="tone-pill tone-blue">${esc(catName)}</span>
                    ${f.ticket_code ? `<code class="font-mono-xt text-[11px] px-1.5 py-0.5 rounded bg-[var(--bg-subtle)] border border-[var(--border)]">${esc(f.ticket_code)}</code>` : ''}
                    ${f.username ? `<span class="tone-pill tone-violet">@${esc(f.username)}</span>` : ''}
                    <span class="font-mono-xt text-[var(--text-muted)]">${fmtTime(f.created_at)} · ${esc(f.path || '/')}</span>
                  </div>
                  ${stPill}
                </div>

                <div class="fb-msg fb-msg-user">
                  <div class="text-[11px] text-[var(--text-muted)] mb-1">用户首条留言</div>
                  <div>${esc(f.message)}</div>
                </div>

                ${f.contact ? `<div class="text-[11px] text-[var(--text-muted)]">预留联系：${esc(f.contact)}</div>` : ''}

                ${msgs
                  .map(
                    (m) => `
                  <div class="fb-msg ${m.sender === 'admin' ? 'fb-msg-admin' : 'fb-msg-user'}">
                    <div class="flex items-center justify-between text-[11px] mb-1">
                      <strong class="${m.sender === 'admin' ? 'text-[var(--primary)]' : 'text-[var(--text-secondary)]'}">${m.sender === 'admin' ? '站长回复' : '用户追问'}</strong>
                      <span class="font-mono-xt text-[var(--text-muted)]">${fmtTime(m.created_at)}</span>
                    </div>
                    <div>${esc(m.body)}</div>
                  </div>`,
                  )
                  .join('')}

                <form class="flex flex-wrap gap-2 pt-1" data-fb-reply-form="${esc(f.id)}">
                  <input
                    type="text"
                    name="reply"
                    class="xt-input flex-1 min-w-[200px]"
                    maxlength="800"
                    placeholder="输入纯文本回复给用户…"
                  />
                  <button type="submit" class="xt-btn xt-btn-xs xt-btn-primary">发送回复</button>
                  <button type="button" class="xt-btn xt-btn-xs" data-fb-status="${esc(f.id)}" data-fb-next="${status === 'closed' ? 'open' : 'closed'}">${status === 'closed' ? '重新打开' : '关闭对话'}</button>
                  <button type="button" class="xt-btn xt-btn-xs xt-btn-danger" data-fb-del="${esc(f.id)}">删除</button>
                </form>
              </div>`
              })
              .join('') || '<div class="py-8 text-center text-xs text-[var(--text-muted)]">暂无用户反馈</div>'}
          </div>
        </section>
      </div>
    `

    stage.querySelectorAll<HTMLButtonElement>('[data-cm-toggle]').forEach((b) => {
      b.addEventListener('click', async () => {
        await apiJson('/api/comments', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: b.dataset.cmToggle, status: b.dataset.cmNext }) })
        toast('评论状态已更新', 'ok')
        renderModeration()
      })
    })
    stage.querySelectorAll<HTMLButtonElement>('[data-cm-del]').forEach((b) => {
      b.addEventListener('click', async () => {
        if (!confirm('永久删除该评论？')) return
        await apiJson(`/api/comments?id=${encodeURIComponent(b.dataset.cmDel!)}`, { method: 'DELETE' })
        toast('已删除评论', 'ok')
        renderModeration()
      })
    })
    stage.querySelectorAll<HTMLFormElement>('[data-fb-reply-form]').forEach((form) => {
      form.addEventListener('submit', async (e) => {
        e.preventDefault()
        const id = form.dataset.fbReplyForm || ''
        const input = form.querySelector<HTMLInputElement>('input[name="reply"]')
        const message = input?.value.trim() || ''
        if (!id || !message) return
        try {
          await apiJson('/api/admin/feedback/reply', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id, message }),
          })
          toast('已回复用户', 'ok')
          renderModeration()
        } catch (err: any) {
          toast(err?.message || '回复失败', 'err')
        }
      })
    })
    stage.querySelectorAll<HTMLButtonElement>('[data-fb-status]').forEach((b) => {
      b.addEventListener('click', async () => {
        await apiJson('/api/admin/feedback', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: b.dataset.fbStatus, status: b.dataset.fbNext }),
        })
        toast('工单状态已更新', 'ok')
        renderModeration()
      })
    })
    stage.querySelectorAll<HTMLButtonElement>('[data-fb-del]').forEach((b) => {
      b.addEventListener('click', async () => {
        if (!confirm('删除该反馈及全部对话记录？')) return
        await apiJson(`/api/admin/feedback?id=${encodeURIComponent(b.dataset.fbDel!)}`, { method: 'DELETE' })
        toast('已删除反馈', 'ok')
        renderModeration()
      })
    })
  }

  // =========================================================================
  // 7. R2 GALLERY
  // =========================================================================
  async function renderGallery() {
    const res = await apiJson('/api/gallery?limit=60')
    const files: any[] = res.files || []
    stage.innerHTML = `
      <div class="flex flex-wrap items-center justify-between gap-2">
        <span class="text-xs text-[var(--text-muted)]">共 ${res.total || 0} 张图片（SHA-256 哈希自动去重）</span>
        <label class="xt-btn xt-btn-sm xt-btn-primary cursor-pointer">
          + 上传图片到 R2
          <input type="file" id="gal-upload" accept="image/*" multiple class="hidden" />
        </label>
      </div>
      <div class="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-3">
        ${files
          .map(
            (img) => `
          <div class="xt-card overflow-hidden flex flex-col">
            <a href="${esc(img.url)}" target="_blank" class="aspect-video bg-[var(--bg-subtle)] block overflow-hidden">
              <img src="${esc(img.thumbnail_url || img.url)}" alt="${esc(img.filename || '')}" class="w-full h-full object-cover" loading="lazy" />
            </a>
            <div class="p-2.5 space-y-1.5 text-xs">
              <div class="truncate font-mono-xt text-[11px]">${esc(img.filename || img.key)}</div>
              <div class="text-[10px] text-[var(--text-muted)]">${fmtSize(img.size)}</div>
              <div class="flex gap-1">
                <button class="xt-btn xt-btn-xs flex-1" data-copy-md="![](${esc(img.url)})">复制MD</button>
                <button class="xt-btn xt-btn-xs xt-btn-danger" data-del-img="${esc(img.id)}" data-img-key="${esc(img.key)}">删</button>
              </div>
            </div>
          </div>`,
          )
          .join('') || '<div class="col-span-full xt-card p-10 text-center text-sm text-[var(--text-muted)]">暂无图片</div>'}
      </div>
    `
    document.getElementById('gal-upload')?.addEventListener('change', async (e) => {
      const list = Array.from((e.target as HTMLInputElement).files || [])
      for (const f of list) {
        const fd = new FormData()
        fd.append('file', f)
        try {
          await apiJson('/api/upload', { method: 'POST', body: fd })
          toast(`已上传 ${f.name}`, 'ok')
        } catch (err: any) {
          toast(`${f.name}: ${err.message}`, 'err')
        }
      }
      renderGallery()
    })
    stage.querySelectorAll<HTMLButtonElement>('[data-copy-md]').forEach((b) => {
      b.addEventListener('click', () => {
        navigator.clipboard?.writeText(b.dataset.copyMd || '')
        toast('已复制 Markdown 图片链接', 'ok')
      })
    })
    stage.querySelectorAll<HTMLButtonElement>('[data-del-img]').forEach((b) => {
      b.addEventListener('click', async () => {
        if (!confirm('从 R2 与数据库中删除此图片？')) return
        await apiJson('/api/gallery', { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: b.dataset.delImg, key: b.dataset.imgKey }) })
        toast('已删除', 'ok')
        renderGallery()
      })
    })
  }

  // =========================================================================
  // 8. R2 FILE SHARING (Direct + 500MB Multipart Chunked Upload)
  // =========================================================================
  async function renderFiles() {
    const res = await apiJson('/api/files?limit=60')
    const files: any[] = res.files || []
    stage.innerHTML = `
      <form id="file-upload-form" class="xt-card p-4 grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
        <div class="sm:col-span-4">
          <label class="block text-xs text-[var(--text-muted)] mb-1">选择文件（>8MB 自动走 500MB 分片上传）</label>
          <input type="file" id="fu-file" class="xt-input text-xs" required />
        </div>
        <div class="sm:col-span-2">
          <label class="block text-xs text-[var(--text-muted)] mb-1">自定义短链</label>
          <input id="fu-slug" class="xt-input" placeholder="留空随机" />
        </div>
        <div class="sm:col-span-2">
          <label class="block text-xs text-[var(--text-muted)] mb-1">访问密码</label>
          <input id="fu-pw" class="xt-input" placeholder="选填" />
        </div>
        <div class="sm:col-span-2">
          <label class="block text-xs text-[var(--text-muted)] mb-1">过期小时</label>
          <input id="fu-exp" type="number" class="xt-input" placeholder="0=永久" value="0" />
        </div>
        <div class="sm:col-span-2">
          <button type="submit" id="fu-btn" class="xt-btn xt-btn-primary w-full">上传分享</button>
        </div>
        <div id="fu-progress" class="sm:col-span-12 text-xs font-mono-xt text-[var(--primary)] hidden"></div>
      </form>

      <div class="xt-card overflow-x-auto">
        <table class="w-full text-sm border-collapse">
          <thead>
            <tr class="border-b border-[var(--border)] bg-[var(--bg-subtle)] text-xs text-[var(--text-muted)]">
              <th class="text-left px-3 py-2.5">文件名</th>
              <th class="text-left px-3 py-2.5">短链</th>
              <th class="text-left px-3 py-2.5">大小 / 下载</th>
              <th class="text-right px-3 py-2.5">操作</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-[var(--border)]">
            ${files
              .map(
                (f) => `
              <tr class="hover:bg-[var(--surface-hover)]">
                <td class="px-3 py-2 font-medium max-w-xs truncate">${esc(f.filename)} ${f.password ? '<span class="tone-pill tone-amber ml-1">密</span>' : ''}</td>
                <td class="px-3 py-2 font-mono-xt text-xs"><a href="/s/${esc(f.share_slug)}" target="_blank" class="text-[var(--primary)] hover:underline">/s/${esc(f.share_slug)}</a></td>
                <td class="px-3 py-2 font-mono-xt text-xs text-[var(--text-muted)]">${fmtSize(f.size)} · ${f.downloads || 0} 次</td>
                <td class="px-3 py-2 text-right whitespace-nowrap">
                  <button class="xt-btn xt-btn-xs" data-copy-share="${esc(location.origin + '/s/' + f.share_slug)}">复制链接</button>
                  <button class="xt-btn xt-btn-xs xt-btn-danger" data-del-file="${esc(f.id)}">删除</button>
                </td>
              </tr>`,
              )
              .join('') || '<tr><td colspan="4" class="p-8 text-center text-[var(--text-muted)]">暂无分享文件</td></tr>'}
          </tbody>
        </table>
      </div>
    `

    document.getElementById('file-upload-form')?.addEventListener('submit', async (e) => {
      e.preventDefault()
      const file = (document.getElementById('fu-file') as HTMLInputElement).files?.[0]
      if (!file) return
      const slug = (document.getElementById('fu-slug') as HTMLInputElement).value.trim()
      const password = (document.getElementById('fu-pw') as HTMLInputElement).value.trim()
      const expires = (document.getElementById('fu-exp') as HTMLInputElement).value || '0'
      const btn = document.getElementById('fu-btn') as HTMLButtonElement
      const prog = document.getElementById('fu-progress')!
      btn.disabled = true
      prog.classList.remove('hidden')

      try {
        if (file.size <= 8 * 1024 * 1024) {
          prog.textContent = '直传 R2 中…'
          const fd = new FormData()
          fd.append('file', file)
          if (slug) fd.append('slug', slug)
          if (password) fd.append('password', password)
          fd.append('expires', expires)
          await apiJson('/api/files', { method: 'POST', body: fd })
        } else {
          // 8MB 分片上传（支持最高 500MB）
          prog.textContent = '初始化分片上传…'
          const init = await apiJson('/api/files/multipart', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'init', filename: file.name, size: file.size, contentType: file.type || 'application/octet-stream', slug }),
          })
          const chunkSize = init.chunkSize || 8 * 1024 * 1024
          const totalParts = Math.ceil(file.size / chunkSize)
          const parts: Array<{ PartNumber: number; ETag: string }> = []
          try {
            for (let i = 0; i < totalParts; i++) {
              prog.textContent = `上传分片 ${i + 1} / ${totalParts} (${Math.round(((i + 1) / totalParts) * 100)}%)…`
              const slice = file.slice(i * chunkSize, (i + 1) * chunkSize)
              const r = await apiJson(`/api/files/multipart?key=${encodeURIComponent(init.key)}&uploadId=${encodeURIComponent(init.uploadId)}&part=${i + 1}`, {
                method: 'PUT',
                body: slice,
              })
              parts.push({ PartNumber: i + 1, ETag: r.etag })
            }
            prog.textContent = '合并分片并落库…'
            await apiJson('/api/files/multipart', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                action: 'complete',
                key: init.key,
                uploadId: init.uploadId,
                parts,
                filename: file.name,
                size: file.size,
                contentType: file.type || 'application/octet-stream',
                slug: init.slug,
                password,
                expires,
              }),
            })
          } catch (err) {
            await fetch('/api/files/multipart', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ action: 'abort', key: init.key, uploadId: init.uploadId }),
            }).catch(() => {})
            throw err
          }
        }
        toast('文件分享创建成功', 'ok')
        renderFiles()
      } catch (err: any) {
        toast(err.message, 'err')
        btn.disabled = false
      }
    })

    stage.querySelectorAll<HTMLButtonElement>('[data-copy-share]').forEach((b) => {
      b.addEventListener('click', () => {
        navigator.clipboard?.writeText(b.dataset.copyShare || '')
        toast('已复制分享链接', 'ok')
      })
    })
    stage.querySelectorAll<HTMLButtonElement>('[data-del-file]').forEach((b) => {
      b.addEventListener('click', async () => {
        if (!confirm('删除此分享文件？')) return
        await apiJson('/api/files', { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: b.dataset.delFile }) })
        toast('已删除', 'ok')
        renderFiles()
      })
    })
  }

  // =========================================================================
  // 9. SECURITY & IP BLACKLIST
  // =========================================================================
  async function renderSecurity() {
    const list: any[] = await apiJson('/api/blacklist')
    stage.innerHTML = `
      <form id="bl-form" class="xt-card p-4 flex flex-wrap gap-2">
        <input id="bl-ip" class="xt-input flex-1 min-w-[180px]" placeholder="拉黑 IP 地址 *" required />
        <input id="bl-reason" class="xt-input flex-1 min-w-[180px]" placeholder="封禁原因（选填）" />
        <button type="submit" class="xt-btn xt-btn-danger">加入黑名单</button>
      </form>
      <div class="xt-card divide-y divide-[var(--border)]">
        ${list
          .map(
            (b) => `
          <div class="px-4 py-3 flex items-center justify-between gap-2 text-sm">
            <div>
              <span class="font-mono-xt font-semibold">${esc(b.ip)}</span>
              <span class="text-xs text-[var(--text-muted)] ml-2">${esc(b.reason || '无备注')} · ${fmtTime(b.created_at)}</span>
            </div>
            <button class="xt-btn xt-btn-xs" data-del-bl="${esc(b.id)}">解封</button>
          </div>`,
          )
          .join('') || '<div class="p-8 text-center text-sm text-[var(--text-muted)]">当前黑名单为空</div>'}
      </div>
    `
    document.getElementById('bl-form')?.addEventListener('submit', async (e) => {
      e.preventDefault()
      await apiJson('/api/blacklist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ip: (document.getElementById('bl-ip') as HTMLInputElement).value.trim(),
          reason: (document.getElementById('bl-reason') as HTMLInputElement).value.trim(),
        }),
      })
      toast('已加入黑名单', 'ok')
      renderSecurity()
    })
    stage.querySelectorAll<HTMLButtonElement>('[data-del-bl]').forEach((b) => {
      b.addEventListener('click', async () => {
        await apiJson(`/api/blacklist?id=${encodeURIComponent(b.dataset.delBl!)}`, { method: 'DELETE' })
        toast('已移除黑名单', 'ok')
        renderSecurity()
      })
    })
  }

  // =========================================================================
  // 10. APPEARANCE & THEME TOKEN STUDIO
  // =========================================================================
  async function renderAppearance() {
    const settings = await apiJson('/api/settings').catch(() => ({}))
    const theme = settings.theme || { primary: '#2f8cff', accent: '#8b5cf6', radius: 12, fontScale: 1 }
    const banner = settings.banner || {
      title_line1: '探索前沿情报',
      title_line2: '免费资源能领先领',
      tagline_en: 'eXploring Tech',
      tagline_cn: '技术探索者',
    }

    stage.innerHTML = `
      <div class="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <form id="theme-form" class="xt-card p-5 space-y-4">
          <h2 class="font-display text-base font-bold">主题令牌（实时预览，全站 /theme.css 生效）</h2>
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="block text-xs text-[var(--text-muted)] mb-1">主色 (Primary)</label>
              <input type="color" id="th-primary" class="xt-input h-10 p-1" value="${esc(theme.primary)}" />
            </div>
            <div>
              <label class="block text-xs text-[var(--text-muted)] mb-1">强调色 (Accent)</label>
              <input type="color" id="th-accent" class="xt-input h-10 p-1" value="${esc(theme.accent)}" />
            </div>
          </div>
          <div>
            <label class="block text-xs text-[var(--text-muted)] mb-1">全局圆角：<span id="th-rad-val" class="font-mono-xt">${theme.radius}px</span></label>
            <input type="range" id="th-radius" min="0" max="24" step="1" value="${theme.radius}" class="w-full" />
          </div>
          <div>
            <label class="block text-xs text-[var(--text-muted)] mb-1">全局字号缩放：<span id="th-fs-val" class="font-mono-xt">${theme.fontScale}x</span></label>
            <input type="range" id="th-fs" min="0.85" max="1.2" step="0.05" value="${theme.fontScale}" class="w-full" />
          </div>
          <div class="flex gap-2">
            <button type="submit" class="xt-btn xt-btn-primary">保存主题并清缓存</button>
            <button type="button" id="th-reset" class="xt-btn">恢复默认</button>
          </div>
        </form>

        <form id="banner-form" class="xt-card p-5 space-y-3">
          <h2 class="font-display text-base font-bold">首页 Hero 文案</h2>
          <div>
            <label class="block text-xs text-[var(--text-muted)] mb-1">主标题前半段</label>
            <input id="bn-l1" class="xt-input" value="${esc(banner.title_line1)}" />
          </div>
          <div>
            <label class="block text-xs text-[var(--text-muted)] mb-1">主标题渐变高亮段</label>
            <input id="bn-l2" class="xt-input" value="${esc(banner.title_line2)}" />
          </div>
          <div class="grid grid-cols-2 gap-2.5">
            <div>
              <label class="block text-xs text-[var(--text-muted)] mb-1">英文标语</label>
              <input id="bn-en" class="xt-input" value="${esc(banner.tagline_en)}" />
            </div>
            <div>
              <label class="block text-xs text-[var(--text-muted)] mb-1">中文标语</label>
              <input id="bn-cn" class="xt-input" value="${esc(banner.tagline_cn)}" />
            </div>
          </div>
          <button type="submit" class="xt-btn xt-btn-primary">保存首页文案</button>
        </form>
      </div>
    `

    const applyPreview = () => {
      const p = (document.getElementById('th-primary') as HTMLInputElement).value
      const a = (document.getElementById('th-accent') as HTMLInputElement).value
      const r = (document.getElementById('th-radius') as HTMLInputElement).value
      const fs = (document.getElementById('th-fs') as HTMLInputElement).value
      document.getElementById('th-rad-val')!.textContent = `${r}px`
      document.getElementById('th-fs-val')!.textContent = `${fs}x`
      document.documentElement.style.setProperty('--primary', p)
      document.documentElement.style.setProperty('--accent', a)
      document.documentElement.style.setProperty('--radius', `${r}px`)
      document.documentElement.style.setProperty('--font-scale', fs)
    }

    ;['th-primary', 'th-accent', 'th-radius', 'th-fs'].forEach((id) =>
      document.getElementById(id)?.addEventListener('input', applyPreview),
    )

    document.getElementById('th-reset')?.addEventListener('click', () => {
      ;(document.getElementById('th-primary') as HTMLInputElement).value = '#2f8cff'
      ;(document.getElementById('th-accent') as HTMLInputElement).value = '#8b5cf6'
      ;(document.getElementById('th-radius') as HTMLInputElement).value = '12'
      ;(document.getElementById('th-fs') as HTMLInputElement).value = '1'
      applyPreview()
    })

    document.getElementById('theme-form')?.addEventListener('submit', async (e) => {
      e.preventDefault()
      await apiJson('/api/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          key: 'theme',
          value: {
            primary: (document.getElementById('th-primary') as HTMLInputElement).value,
            accent: (document.getElementById('th-accent') as HTMLInputElement).value,
            radius: Number((document.getElementById('th-radius') as HTMLInputElement).value),
            fontScale: Number((document.getElementById('th-fs') as HTMLInputElement).value),
          },
        }),
      })
      toast('主题已保存，全站生效！', 'ok')
    })

    document.getElementById('banner-form')?.addEventListener('submit', async (e) => {
      e.preventDefault()
      await apiJson('/api/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          key: 'banner',
          value: {
            title_line1: (document.getElementById('bn-l1') as HTMLInputElement).value.trim(),
            title_line2: (document.getElementById('bn-l2') as HTMLInputElement).value.trim(),
            tagline_en: (document.getElementById('bn-en') as HTMLInputElement).value.trim(),
            tagline_cn: (document.getElementById('bn-cn') as HTMLInputElement).value.trim(),
          },
        }),
      })
      toast('首页文案已更新', 'ok')
    })
  }

  // =========================================================================
  // 1B. CLICK HOTSPOTS & 2D COORDINATE HEATMAP
  // =========================================================================
  let hotspotDays = 7
  let hotspotPath = ''

  const KIND_LABELS: Record<string, { label: string; tone: string }> = {
    deal: { label: '福利', tone: 'tone-green' },
    feed: { label: '情报', tone: 'tone-blue' },
    post: { label: '文章', tone: 'tone-violet' },
    nav: { label: '导航', tone: 'tone-amber' },
    action: { label: '交互', tone: 'tone-blue' },
    link: { label: '链接', tone: 'tone-muted' },
    other: { label: '其他', tone: 'tone-muted' },
  }

  function heatColor(ratio: number): string {
    if (ratio <= 0) return 'transparent'
    if (ratio < 0.25) return `rgba(59, 130, 246, ${(0.22 + ratio * 1.4).toFixed(2)})`
    if (ratio < 0.55) return `rgba(6, 182, 212, ${(0.45 + (ratio - 0.25) * 1.1).toFixed(2)})`
    if (ratio < 0.8) return `rgba(245, 158, 11, ${(0.65 + (ratio - 0.55) * 0.9).toFixed(2)})`
    return `rgba(239, 68, 68, ${(0.82 + (ratio - 0.8) * 0.9).toFixed(2)})`
  }

  async function renderHotspots() {
    const params = new URLSearchParams({ days: String(hotspotDays) })
    if (hotspotPath) params.set('path', hotspotPath)
    const data = await apiJson(`/api/admin/hotspots?${params.toString()}`)
    const sum = data.summary || {}
    const daily: Array<{ day: string; clicks: number }> = data.daily || []
    const paths: Array<{ path: string; clicks: number }> = data.paths || []
    const topTargets: Array<any> = data.topTargets || []
    const kindBreakdown: Array<{ kind: string; clicks: number }> = data.kindBreakdown || []
    const grid = data.grid || { path: '/', cols: 24, rows: 40, maxClicks: 0, cells: [] }

    const maxDaily = daily.reduce((m, d) => (d.clicks > m ? d.clicks : m), 1)
    const maxTarget = topTargets.reduce((m, t) => (t.clicks > m ? t.clicks : m), 1)
    const maxPath = paths.reduce((m, p) => (p.clicks > m ? p.clicks : m), 1)
    const totalKind = kindBreakdown.reduce((s, k) => s + k.clicks, 0) || 1

    const cellMap = new Map<string, number>()
    for (const c of grid.cells || []) cellMap.set(`${c.gx}:${c.gy}`, Number(c.clicks || 0))

    let gridCellsHtml = ''
    for (let gy = 0; gy < grid.rows; gy++) {
      for (let gx = 0; gx < grid.cols; gx++) {
        const cnt = cellMap.get(`${gx}:${gy}`) || 0
        const ratio = grid.maxClicks > 0 ? cnt / grid.maxClicks : 0
        const bg = heatColor(ratio)
        gridCellsHtml += `<div class="hs-cell" data-gx="${gx}" data-gy="${gy}" data-cnt="${cnt}" style="background:${bg}" title="X:${Math.round((gx / grid.cols) * 100)}% Y:${Math.round((gy / grid.rows) * 100)}% · ${cnt} 次"></div>`
      }
    }

    stage.innerHTML = `
      <div class="xt-card p-4 flex flex-wrap items-center justify-between gap-3">
        <div class="flex flex-wrap items-center gap-1.5">
          ${[1, 7, 30, 90]
            .map(
              (d) =>
                `<button type="button" class="xt-btn xt-btn-xs ${hotspotDays === d ? 'xt-btn-primary' : ''}" data-hs-days="${d}">${d === 1 ? '今天' : `近 ${d} 天`}</button>`,
            )
            .join('')}
          <select id="hs-path-select" class="xt-select ml-1" style="width:auto;min-width:170px">
            <option value="">全部页面（汇总）</option>
            ${paths
              .map(
                (p) =>
                  `<option value="${esc(p.path)}" ${hotspotPath === p.path ? 'selected' : ''}>${esc(p.path)} (${p.clicks})</option>`,
              )
              .join('')}
          </select>
        </div>
        <div class="flex items-center gap-2">
          <span class="text-[11px] font-mono-xt text-[var(--text-muted)]">${esc(sum.sinceDay || '')} ~ ${esc(sum.today || '')}</span>
          <button type="button" id="hs-clear-btn" class="xt-btn xt-btn-xs xt-btn-danger">清空热力数据</button>
        </div>
      </div>

      <div class="grid grid-cols-2 md:grid-cols-4 gap-3">
        <div class="xt-card p-4">
          <div class="text-xs text-[var(--text-muted)]">统计周期总点击</div>
          <div class="font-display text-2xl font-bold mt-1 tabular-nums text-[var(--primary)]">${sum.totalClicks ?? 0}</div>
          <div class="text-[11px] text-[var(--text-muted)] mt-1">${hotspotPath ? esc(hotspotPath) : '全站汇总'}</div>
        </div>
        <div class="xt-card p-4">
          <div class="text-xs text-[var(--text-muted)]">活跃页面数</div>
          <div class="font-display text-2xl font-bold mt-1 tabular-nums">${sum.activePaths ?? 0}</div>
          <div class="text-[11px] text-[var(--text-muted)] mt-1">按规范路由聚合</div>
        </div>
        <div class="xt-card p-4">
          <div class="text-xs text-[var(--text-muted)]">热点元素数</div>
          <div class="font-display text-2xl font-bold mt-1 tabular-nums text-[var(--green-text)]">${sum.trackedTargets ?? 0}</div>
          <div class="text-[11px] text-[var(--text-muted)] mt-1">Top 60 交互目标</div>
        </div>
        <div class="xt-card p-4">
          <div class="text-xs text-[var(--text-muted)]">2D 峰值格密度</div>
          <div class="font-display text-2xl font-bold mt-1 tabular-nums text-[var(--orange-text)]">${sum.maxCellClicks ?? 0}</div>
          <div class="text-[11px] font-mono-xt text-[var(--text-muted)] mt-1">${esc(grid.path)} (${grid.cols}×${grid.rows})</div>
        </div>
      </div>

      <div class="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <!-- Left: Daily Trend + 2D Heatmap Grid -->
        <div class="xl:col-span-7 space-y-5">
          <section class="xt-card p-5">
            <div class="flex items-center justify-between mb-3">
              <h2 class="font-display text-base font-bold">每日点击趋势</h2>
              <span class="text-xs font-mono-xt text-[var(--text-muted)]">按东八区日期聚合</span>
            </div>
            <div class="flex items-end gap-1.5 h-28 pt-2">
              ${daily
                .map((d) => {
                  const pct = d.clicks > 0 ? Math.max(6, Math.round((d.clicks / maxDaily) * 100)) : 2
                  return `<div class="flex-1 flex flex-col items-center justify-end h-full group" title="${esc(d.day)}：${d.clicks} 次点击">
                    <div class="w-full rounded-t transition-opacity ${d.clicks > 0 ? 'bg-[var(--primary)] opacity-85 group-hover:opacity-100' : 'bg-[var(--border)] opacity-50'}" style="height:${pct}%"></div>
                    <span class="text-[9px] font-mono-xt text-[var(--text-muted)] mt-1 truncate max-w-full">${esc(d.day.slice(5))}</span>
                  </div>`
                })
                .join('')}
            </div>
          </section>

          <section class="xt-card p-5">
            <div class="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div>
                <h2 class="font-display text-base font-bold">2D 页面坐标热力图 · <span class="font-mono-xt text-[var(--primary)]">${esc(grid.path)}</span></h2>
                <p class="text-xs text-[var(--text-muted)]">归一化 24×40 页面坐标网格（悬停格子查看精确位置与点击量）</p>
              </div>
              <span id="hs-grid-readout" class="tone-pill tone-muted font-mono-xt">悬停查看坐标</span>
            </div>
            <div class="relative rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--bg-subtle)] overflow-hidden">
              <div class="hs-zone-line" style="top:10%"><span>导航 10%</span></div>
              <div class="hs-zone-line" style="top:30%"><span>首屏 30%</span></div>
              <div class="hs-zone-line" style="top:80%"><span>页脚 80%</span></div>
              <div id="hs-grid-board" class="grid" style="grid-template-columns:repeat(${grid.cols},minmax(0,1fr));aspect-ratio:24/32;">
                ${gridCellsHtml}
              </div>
            </div>
            <div class="flex items-center justify-between mt-2.5 text-[11px] text-[var(--text-muted)]">
              <span>低热 → 高热</span>
              <div class="flex items-center gap-1.5">
                <span class="w-3 h-3 rounded-sm inline-block" style="background:rgba(59,130,246,0.45)"></span>
                <span class="w-3 h-3 rounded-sm inline-block" style="background:rgba(6,182,212,0.68)"></span>
                <span class="w-3 h-3 rounded-sm inline-block" style="background:rgba(245,158,11,0.8)"></span>
                <span class="w-3 h-3 rounded-sm inline-block" style="background:rgba(239,68,68,0.92)"></span>
              </div>
            </div>
          </section>
        </div>

        <!-- Right: Page Breakdown & Target Kind Distribution -->
        <div class="xl:col-span-5 space-y-5">
          <section class="xt-card p-5 space-y-3">
            <div class="flex items-center justify-between">
              <h2 class="font-display text-base font-bold">页面点击排行</h2>
              <span class="tone-pill tone-muted font-mono-xt">${paths.length}</span>
            </div>
            <div class="space-y-2 max-h-72 overflow-y-auto">
              ${paths
                .map((p) => {
                  const pct = Math.max(4, Math.round((p.clicks / maxPath) * 100))
                  const active = hotspotPath === p.path
                  return `<button type="button" class="w-full text-left p-2 rounded-[var(--radius-sm)] border ${active ? 'border-[var(--primary)] bg-[var(--surface-hover)]' : 'border-[var(--border)] bg-[var(--bg-subtle)] hover:bg-[var(--surface-hover)]'} transition-colors" data-hs-pick-path="${esc(p.path)}">
                    <div class="flex items-center justify-between text-xs mb-1">
                      <span class="font-mono-xt font-semibold truncate">${esc(p.path)}</span>
                      <span class="font-mono-xt text-[var(--primary)] shrink-0 ml-2">${p.clicks}</span>
                    </div>
                    <div class="h-1.5 rounded-full bg-[var(--border)] overflow-hidden">
                      <div class="h-full bg-[var(--primary)] rounded-full" style="width:${pct}%"></div>
                    </div>
                  </button>`
                })
                .join('') || '<div class="py-8 text-center text-xs text-[var(--text-muted)]">暂无页面点击数据，前台点击交互后自动汇聚</div>'}
            </div>
          </section>

          <section class="xt-card p-5 space-y-3">
            <h2 class="font-display text-base font-bold">交互类型占比</h2>
            <div class="space-y-2.5">
              ${kindBreakdown
                .map((k) => {
                  const meta = KIND_LABELS[k.kind] || { label: k.kind, tone: 'tone-muted' }
                  const pct = Math.round((k.clicks / totalKind) * 100)
                  return `<div class="space-y-1">
                    <div class="flex items-center justify-between text-xs">
                      <span class="tone-pill ${meta.tone}">${esc(meta.label)}</span>
                      <span class="font-mono-xt text-[var(--text-secondary)]">${k.clicks} (${pct}%)</span>
                    </div>
                    <div class="h-1.5 rounded-full bg-[var(--border)] overflow-hidden">
                      <div class="h-full bg-[var(--primary)] rounded-full" style="width:${Math.max(3, pct)}%"></div>
                    </div>
                  </div>`
                })
                .join('') || '<div class="py-6 text-center text-xs text-[var(--text-muted)]">暂无类型数据</div>'}
            </div>
          </section>
        </div>
      </div>

      <!-- Top Clicked Elements Table -->
      <section class="xt-card overflow-x-auto">
        <div class="p-4 border-b border-[var(--border)] flex items-center justify-between">
          <div>
            <h2 class="font-display text-base font-bold">热门点击元素 TOP 60</h2>
            <p class="text-xs text-[var(--text-muted)]">精确追踪最受关注的免费福利、情报条目、文章卡片与导航按钮</p>
          </div>
          <span class="tone-pill tone-muted font-mono-xt">${topTargets.length} 项</span>
        </div>
        <table class="w-full text-xs border-collapse">
          <thead>
            <tr class="border-b border-[var(--border)] bg-[var(--bg-subtle)] text-[var(--text-muted)]">
              <th class="p-3 text-left w-10">#</th>
              <th class="p-3 text-left w-20">类型</th>
              <th class="p-3 text-left">元素标签 / Key</th>
              <th class="p-3 text-left w-36">所在页面</th>
              <th class="p-3 text-right w-40">点击次数</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-[var(--border)]">
            ${topTargets
              .map((t, i) => {
                const meta = KIND_LABELS[t.target_kind] || { label: t.target_kind, tone: 'tone-muted' }
                const pct = Math.max(4, Math.round((t.clicks / maxTarget) * 100))
                const safeHref = t.href && (/^https?:\/\//i.test(t.href) || (t.href.startsWith('/') && !t.href.startsWith('//'))) ? t.href : ''
                return `<tr class="hover:bg-[var(--surface-hover)]">
                  <td class="p-3 font-mono-xt text-[var(--text-muted)]">${i + 1}</td>
                  <td class="p-3"><span class="tone-pill ${meta.tone}">${esc(meta.label)}</span></td>
                  <td class="p-3">
                    <div class="font-medium text-[var(--text)]">${esc(t.label || t.target_key)}</div>
                    <div class="text-[11px] font-mono-xt text-[var(--text-muted)] truncate max-w-md">
                      ${esc(t.target_key)}${safeHref ? ` · <a href="${esc(safeHref)}" target="_blank" rel="noopener noreferrer" class="text-[var(--primary)] hover:underline">${esc(safeHref)}</a>` : ''}
                    </div>
                  </td>
                  <td class="p-3 font-mono-xt text-[var(--text-secondary)]">${esc(t.path)}</td>
                  <td class="p-3 text-right">
                    <div class="font-mono-xt font-bold text-[var(--text)]">${t.clicks}</div>
                    <div class="h-1.5 mt-1 rounded-full bg-[var(--border)] overflow-hidden">
                      <div class="h-full bg-[var(--green)] rounded-full" style="width:${pct}%"></div>
                    </div>
                  </td>
                </tr>`
              })
              .join('') || '<tr><td colspan="5" class="p-8 text-center text-[var(--text-muted)]">暂无热点元素记录</td></tr>'}
          </tbody>
        </table>
      </section>
    `

    stage.querySelectorAll<HTMLButtonElement>('[data-hs-days]').forEach((b) => {
      b.addEventListener('click', () => {
        hotspotDays = Number(b.dataset.hsDays || '7')
        renderHotspots()
      })
    })
    document.getElementById('hs-path-select')?.addEventListener('change', (e) => {
      hotspotPath = (e.target as HTMLSelectElement).value
      renderHotspots()
    })
    stage.querySelectorAll<HTMLButtonElement>('[data-hs-pick-path]').forEach((b) => {
      b.addEventListener('click', () => {
        const picked = b.dataset.hsPickPath || ''
        hotspotPath = hotspotPath === picked ? '' : picked
        renderHotspots()
      })
    })
    const readout = document.getElementById('hs-grid-readout')
    document.getElementById('hs-grid-board')?.addEventListener('mouseover', (e) => {
      const cell = (e.target as HTMLElement)?.closest<HTMLElement>('.hs-cell')
      if (!cell || !readout) return
      const gx = Number(cell.dataset.gx || '0')
      const gy = Number(cell.dataset.gy || '0')
      const cnt = Number(cell.dataset.cnt || '0')
      readout.textContent = `X ${Math.round(((gx + 0.5) / grid.cols) * 100)}% · Y ${Math.round(((gy + 0.5) / grid.rows) * 100)}% · ${cnt} 次`
    })
    document.getElementById('hs-clear-btn')?.addEventListener('click', async () => {
      if (!confirm('确认清空全部点击热力统计数据？此操作不可撤销。')) return
      const r = await apiJson('/api/admin/hotspots?all=1', { method: 'DELETE' })
      toast(`已清空 ${r.targetsRemoved || 0} 条热点 + ${r.gridRemoved || 0} 个热力格`, 'ok')
      renderHotspots()
    })
  }

  // Boot active tab
  loadTab(activeTab)
}
