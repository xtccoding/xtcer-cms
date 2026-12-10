/**
 * XTcer 前台超轻量渐进增强脚本（零框架运行时，全站共享）。
 * 安全原则：所有动态文本只使用 textContent / createElement，严禁拼接不可信 HTML。
 */

type ToastType = 'ok' | 'err' | 'info'

const readJsonRes = (res: Response): Promise<any> => res.json().catch(() => ({}))

function showToast(message: string, type: ToastType = 'ok', duration = 2800) {
  const container = document.getElementById('toast-container')
  if (!container) return
  const el = document.createElement('div')
  el.className = `xt-toast ${type}`
  const dot = document.createElement('span')
  dot.textContent = type === 'ok' ? '✓' : type === 'err' ? '✕' : 'ℹ'
  dot.style.fontWeight = '700'
  dot.style.color = type === 'ok' ? 'var(--green-text)' : type === 'err' ? 'var(--red-text)' : 'var(--primary)'
  const text = document.createElement('span')
  text.textContent = message
  el.appendChild(dot)
  el.appendChild(text)
  container.appendChild(el)
  requestAnimationFrame(() => el.classList.add('show'))
  setTimeout(() => {
    el.classList.remove('show')
    setTimeout(() => el.remove(), 260)
  }, duration)
}

async function copyText(str: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(str)
    return true
  } catch {
    try {
      const ta = document.createElement('textarea')
      ta.value = str
      ta.style.position = 'fixed'
      ta.style.opacity = '0'
      document.body.appendChild(ta)
      ta.select()
      document.execCommand('copy')
      ta.remove()
      return true
    } catch {
      return false
    }
  }
}

// ---------------------------------------------------------------- Theme & Mobile Nav

document.addEventListener('click', (e) => {
  const target = e.target as HTMLElement | null
  if (!target) return

  if (target.closest('[data-toggle-theme]')) {
    const isLight = document.documentElement.classList.toggle('light')
    try {
      localStorage.setItem('theme', isLight ? 'light' : 'dark')
    } catch {
      // ignore
    }
    return
  }

  const mobileBtn = target.closest('#mobile-nav-btn') as HTMLButtonElement | null
  if (mobileBtn) {
    const drawer = document.getElementById('mobile-nav-drawer')
    if (drawer) {
      const open = drawer.classList.toggle('open')
      mobileBtn.setAttribute('aria-expanded', String(open))
    }
    return
  }

  // 优惠码复制
  const promo = target.closest<HTMLElement>('[data-copy-promo]')
  if (promo) {
    const code = promo.dataset.copyPromo || ''
    copyText(code).then((ok) => {
      const lbl = promo.querySelector('.promo-copy-label')
      if (lbl) {
        lbl.textContent = ok ? '已复制 ✓' : '复制失败'
        setTimeout(() => {
          lbl.textContent = '点击复制'
        }, 1600)
      }
      if (ok) showToast(`已复制优惠码 ${code}`, 'ok')
    })
    return
  }
})

// ---------------------------------------------------------------- Command Palette (⌘K)

const QUICK_LINKS = [
  { label: '免费福利目录', desc: '0 元云服务器、免费 AI Token 与限时试用', url: '/deals', badge: '福利' },
  { label: '前沿情报流', desc: '安全漏洞、AI 模型与 GitHub 开源实时动态', url: '/feeds', badge: '情报' },
  { label: '深度技术文章', desc: '原创架构实践与专题解析归档', url: '/posts', badge: '文章' },
  { label: '全部标签索引', desc: '按关键词快速检索聚合内容', url: '/tags', badge: '标签' },
  { label: 'AI 模型专题', desc: 'ChatGPT / Claude / Gemini / DeepSeek 动态', url: '/topics/ai', badge: '专题' },
  { label: '漏洞预警中心', desc: '高危 CVE 与安全攻防情报', url: '/topics/security', badge: '专题' },
  { label: '每日开蛋签到', desc: '积分、连签日历、徽章商店与收藏', url: '/account', badge: '账号' },
]

function initCommandPalette() {
  const modal = document.getElementById('cmd-modal')
  const input = document.getElementById('cmd-input') as HTMLInputElement | null
  const list = document.getElementById('cmd-results')
  const filters = document.getElementById('cmd-filters')
  if (!modal || !input || !list) return

  let activeType = ''
  let selectedIdx = 0
  let debounceTimer = 0
  let currentItems: Array<{ url: string; external?: boolean }> = []

  const setSelected = (idx: number) => {
    const nodes = list.querySelectorAll<HTMLElement>('.cmd-item')
    if (!nodes.length) return
    selectedIdx = (idx + nodes.length) % nodes.length
    nodes.forEach((n, i) => n.classList.toggle('selected', i === selectedIdx))
    nodes[selectedIdx]?.scrollIntoView({ block: 'nearest' })
  }

  const renderRows = (
    rows: Array<{ title: string; desc?: string; url: string; badge: string; tone?: string; external?: boolean }>,
  ) => {
    list.textContent = ''
    currentItems = []
    selectedIdx = 0
    if (!rows.length) {
      const empty = document.createElement('div')
      empty.className = 'py-8 text-center text-xs text-[var(--text-muted)]'
      empty.textContent = '没有找到匹配的结果，试试换个关键词'
      list.appendChild(empty)
      return
    }
    rows.forEach((r, idx) => {
      const a = document.createElement('a')
      a.className = `cmd-item${idx === 0 ? ' selected' : ''}`
      a.href = r.url
      if (r.external) {
        a.target = '_blank'
        a.rel = 'noopener noreferrer'
      }

      const badge = document.createElement('span')
      badge.className = `tone-pill ${r.tone || 'tone-muted'} mt-0.5 shrink-0`
      badge.textContent = r.badge

      const body = document.createElement('div')
      body.className = 'min-w-0 flex-1'

      const title = document.createElement('div')
      title.className = 'text-sm font-medium text-[var(--text)] truncate'
      title.textContent = r.title

      body.appendChild(title)
      if (r.desc) {
        const desc = document.createElement('div')
        desc.className = 'text-xs text-[var(--text-muted)] truncate mt-0.5'
        desc.textContent = r.desc
        body.appendChild(desc)
      }

      a.appendChild(badge)
      a.appendChild(body)
      list.appendChild(a)
      currentItems.push({ url: r.url, external: r.external })
    })
  }

  const renderQuick = () => {
    renderRows(QUICK_LINKS.map((q) => ({ ...q, title: q.label, tone: 'tone-blue' })))
  }

  const runSearch = async () => {
    const q = input.value.trim()
    if (q.length < 2) {
      renderQuick()
      return
    }
    const params = new URLSearchParams({ q, limit: '16' })
    if (activeType) params.set('type', activeType)
    try {
      const res = await fetch(`/api/search?${params.toString()}`)
      const data = await readJsonRes(res)
      const typeLabel: Record<string, string> = { post: '文章', feed: '情报', deal: '福利' }
      const typeTone: Record<string, string> = { post: 'tone-violet', feed: 'tone-blue', deal: 'tone-green' }
      renderRows(
        (data.results || []).map((r: any) => ({
          title: String(r.title || ''),
          desc: r.desc ? String(r.desc) : '',
          url: String(r.url || '/'),
          badge: typeLabel[r.type] || '内容',
          tone: typeTone[r.type] || 'tone-muted',
          external: r.type === 'feed' && typeof r.url === 'string' && r.url.startsWith('http'),
        })),
      )
    } catch {
      renderRows([])
    }
  }

  const openModal = (initialQuery = '') => {
    modal.classList.add('open')
    input.value = initialQuery
    if (initialQuery) runSearch()
    else renderQuick()
    setTimeout(() => {
      input.focus()
      if (initialQuery) input.select()
    }, 30)
  }

  const closeModal = () => {
    modal.classList.remove('open')
  }

  document.querySelectorAll<HTMLElement>('[data-open-search]').forEach((btn) =>
    btn.addEventListener('click', () => openModal(btn.dataset.searchQuery || '')),
  )
  document.querySelectorAll('[data-close-search]').forEach((el) => el.addEventListener('click', closeModal))

  filters?.addEventListener('click', (e) => {
    const btn = (e.target as HTMLElement)?.closest<HTMLButtonElement>('[data-cmd-type]')
    if (!btn) return
    activeType = btn.dataset.cmdType || ''
    filters.querySelectorAll('.cmd-filter').forEach((f) => f.classList.toggle('active', f === btn))
    runSearch()
  })

  input.addEventListener('input', () => {
    clearTimeout(debounceTimer)
    debounceTimer = window.setTimeout(runSearch, 240)
  })

  document.addEventListener('keydown', (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault()
      if (modal.classList.contains('open')) closeModal()
      else openModal()
      return
    }
    if (!modal.classList.contains('open')) return
    if (e.key === 'Escape') {
      closeModal()
    } else if (e.key === 'ArrowDown') {
      e.preventDefault()
      setSelected(selectedIdx + 1)
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setSelected(selectedIdx - 1)
    } else if (e.key === 'Enter') {
      const picked = currentItems[selectedIdx]
      if (picked) {
        e.preventDefault()
        if (picked.external) window.open(picked.url, '_blank', 'noopener')
        else location.href = picked.url
        closeModal()
      }
    }
  })
}

// ---------------------------------------------------------------- Unified User Summary Hydration

type UserState = {
  loaded: boolean
  authed: boolean
  checkedInToday: boolean
  username: string
  points: number
  streak: number
  favorited: Set<string>
  claimed: Set<string>
}

const userState: UserState = {
  loaded: false,
  authed: false,
  checkedInToday: false,
  username: '',
  points: 0,
  streak: 0,
  favorited: new Set(),
  claimed: new Set(),
}

let summaryPromise: Promise<void> | null = null

function paintAccountUI() {
  // Header pill
  const navLbl = document.getElementById('nav-account-label')
  if (navLbl && userState.authed) {
    navLbl.textContent = `${userState.username} · ${userState.points}分`
  }

  // Homepage Egg widget
  const eggTitle = document.getElementById('egg-title')
  const eggSub = document.getElementById('egg-sub')
  const eggEmoji = document.getElementById('egg-emoji')
  const eggPoints = document.getElementById('egg-points')
  const eggStreak = document.getElementById('egg-streak')
  if (eggPoints && userState.authed) eggPoints.textContent = String(userState.points)
  if (eggStreak && userState.authed) eggStreak.textContent = String(userState.streak)
  if (eggTitle && userState.authed) {
    if (userState.checkedInToday) {
      if (eggEmoji) eggEmoji.textContent = '🐣'
      eggTitle.textContent = '今天已开蛋'
      if (eggSub) eggSub.textContent = `已连签 ${userState.streak} 天，明天记得继续保持！`
    } else {
      if (eggEmoji) eggEmoji.textContent = '🥚'
      eggTitle.textContent = `${userState.username}，敲一颗今日蛋？`
      if (eggSub) eggSub.textContent = '点击右侧蛋壳立即签到领取今日积分。'
    }
  }

  // DealCard favorite & claim buttons
  document.querySelectorAll<HTMLButtonElement>('[data-fav-id]').forEach((btn) => {
    const on = userState.favorited.has(btn.dataset.favId || '')
    btn.dataset.fav = String(on)
    btn.setAttribute('aria-pressed', String(on))
    btn.classList.toggle('xt-btn-primary', on)
    btn.textContent = on ? '★ 已收藏' : '☆ 收藏'
  })
  document.querySelectorAll<HTMLButtonElement>('[data-claim-id]').forEach((btn) => {
    const on = userState.claimed.has(btn.dataset.claimId || '')
    btn.dataset.claimed = String(on)
    btn.classList.toggle('xt-btn-green', on)
    btn.textContent = on ? '已领 ✓' : '标记已领'
    btn.disabled = on
  })
}

async function hydrateUser(): Promise<void> {
  if (userState.loaded) return
  if (summaryPromise) return summaryPromise

  summaryPromise = (async () => {
    try {
      const res = await fetch('/api/user/summary')
      if (!res.ok) {
        userState.authed = false
      } else {
        const data = await readJsonRes(res)
        userState.authed = true
        userState.checkedInToday = !!data?.checkedInToday
        userState.username = String(data?.user?.username || '')
        userState.points = Number(data?.user?.points ?? 0)
        userState.streak = Number(data?.user?.streak ?? 0)
        for (const id of data?.favoriteIds || []) userState.favorited.add(String(id))
        for (const id of data?.claimIds || []) userState.claimed.add(String(id))
      }
    } catch {
      userState.authed = false
    } finally {
      userState.loaded = true
      paintAccountUI()
    }
  })()

  return summaryPromise
}

function initInteractions() {
  const gotoLogin = () => {
    location.href = `/login?next=${encodeURIComponent(location.pathname + location.search)}`
  }

  // Homepage Egg Button
  const eggBtn = document.getElementById('egg-btn') as HTMLButtonElement | null
  let eggBusy = false
  eggBtn?.addEventListener('click', async () => {
    if (eggBusy) return
    await hydrateUser()
    if (!userState.authed) return gotoLogin()
    if (userState.checkedInToday) return showToast('今天已经开过蛋啦，明天再来', 'info')

    eggBusy = true
    const emoji = document.getElementById('egg-emoji')
    emoji?.classList.add('crack-pop')
    try {
      const res = await fetch('/api/user/checkin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
      })
      if (res.status === 401) return gotoLogin()
      const data = await readJsonRes(res)
      if (!res.ok) throw new Error(data?.error || '签到失败')
      userState.checkedInToday = true
      if (!data.already) {
        userState.points = Number(data.points ?? userState.points)
        userState.streak = Number(data.streak ?? userState.streak)
        const badgeMsg = Array.isArray(data.newBadges) && data.newBadges.length
          ? ` · 解锁 ${data.newBadges[0].icon}${data.newBadges[0].name}`
          : ''
        showToast(`+${data.awarded} 积分${badgeMsg}`, 'ok')
      } else {
        showToast('今天已经签过啦', 'info')
      }
      paintAccountUI()
    } catch (e: any) {
      showToast(e?.message || '签到失败', 'err')
    } finally {
      eggBusy = false
      setTimeout(() => emoji?.classList.remove('crack-pop'), 600)
    }
  })

  // DealCard delegated actions: Like / Favorite / Mark Claimed
  document.addEventListener('click', async (e) => {
    const el = e.target as HTMLElement | null
    if (!el) return

    const likeBtn = el.closest<HTMLButtonElement>('.like-btn')
    if (likeBtn && likeBtn.dataset.liked !== 'true' && likeBtn.dataset.busy !== 'true') {
      const target = likeBtn.dataset.target
      if (!target) return
      likeBtn.dataset.busy = 'true'
      likeBtn.disabled = true
      try {
        const res = await fetch('/api/likes', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ target }),
        })
        const data = await readJsonRes(res)
        if (data?.disabled) {
          likeBtn.style.display = 'none'
          return
        }
        const cnt = likeBtn.querySelector('.like-count')
        if (cnt) cnt.textContent = String(typeof data.count === 'number' ? data.count : 0)
        likeBtn.dataset.liked = 'true'
        likeBtn.classList.add('xt-btn-primary')
      } catch {
        likeBtn.disabled = false
      } finally {
        likeBtn.dataset.busy = 'false'
      }
      return
    }

    const favBtn = el.closest<HTMLButtonElement>('.fav-btn')
    if (favBtn && favBtn.dataset.busy !== 'true') {
      await hydrateUser()
      if (!userState.authed) return gotoLogin()
      const dealId = favBtn.dataset.favId
      if (!dealId) return
      favBtn.dataset.busy = 'true'
      const next = !userState.favorited.has(dealId)
      try {
        const res = await fetch('/api/user/favorite', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ dealId, favorited: next }),
        })
        const data = await readJsonRes(res)
        if (!res.ok) throw new Error(data?.error || '操作失败')
        if (next) userState.favorited.add(dealId)
        else userState.favorited.delete(dealId)
        paintAccountUI()
        showToast(next ? '已收藏，可在个人中心查看' : '已取消收藏', 'info')
      } catch (err: any) {
        showToast(err?.message || '操作失败', 'err')
      } finally {
        favBtn.dataset.busy = 'false'
      }
      return
    }

    const claimBtn = el.closest<HTMLButtonElement>('.claim-mark-btn')
    if (claimBtn && claimBtn.dataset.claimed !== 'true' && claimBtn.dataset.busy !== 'true') {
      await hydrateUser()
      if (!userState.authed) return gotoLogin()
      const dealId = claimBtn.dataset.claimId
      if (!dealId) return
      claimBtn.dataset.busy = 'true'
      try {
        const res = await fetch('/api/user/claim', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ dealId }),
        })
        const data = await readJsonRes(res)
        if (!res.ok) throw new Error(data?.error || '操作失败')
        userState.claimed.add(dealId)
        if (typeof data.points === 'number') userState.points = data.points
        paintAccountUI()
        showToast(data.awarded ? `已标记 · +${data.awarded} 积分` : '已标记为领取过', 'ok')
      } catch (err: any) {
        showToast(err?.message || '操作失败', 'err')
      } finally {
        claimBtn.dataset.busy = 'false'
      }
    }
  })

  // Feedback box
  const fbToggle = document.getElementById('feedback-toggle') as HTMLButtonElement | null
  const fbForm = document.getElementById('feedback-form') as HTMLFormElement | null
  const fbStatus = document.getElementById('feedback-status')
  fbToggle?.addEventListener('click', () => {
    if (!fbForm) return
    fbForm.hidden = !fbForm.hidden
    fbToggle.setAttribute('aria-expanded', String(!fbForm.hidden))
    if (!fbForm.hidden) (document.getElementById('feedback-message') as HTMLTextAreaElement)?.focus()
  })
  fbForm?.addEventListener('submit', async (e) => {
    e.preventDefault()
    const msgEl = document.getElementById('feedback-message') as HTMLTextAreaElement
    const contactEl = document.getElementById('feedback-contact') as HTMLInputElement
    const submitBtn = document.getElementById('feedback-submit') as HTMLButtonElement
    const message = msgEl.value.trim()
    if (!message) {
      if (fbStatus) fbStatus.textContent = '请先输入反馈内容'
      return
    }
    submitBtn.disabled = true
    try {
      const res = await fetch('/api/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message, contact: contactEl?.value.trim() || undefined, path: location.pathname }),
      })
      if (!res.ok) throw new Error()
      msgEl.value = ''
      if (contactEl) contactEl.value = ''
      if (fbStatus) fbStatus.textContent = '感谢反馈，已收到！'
      showToast('反馈已提交', 'ok')
    } catch {
      if (fbStatus) fbStatus.textContent = '提交失败，请稍后重试'
    } finally {
      submitBtn.disabled = false
    }
  })
}

// ---------------------------------------------------------------- Auth & Account Pages

function initAccountPages() {
  const authForm = document.getElementById('auth-form') as HTMLFormElement | null
  if (authForm) {
    const errEl = document.getElementById('auth-error')
    const btn = document.getElementById('auth-submit') as HTMLButtonElement | null
    authForm.addEventListener('submit', async (e) => {
      e.preventDefault()
      if (errEl) errEl.textContent = ''
      const fd = new FormData(authForm)
      const username = String(fd.get('username') || '').trim()
      const password = String(fd.get('password') || '')
      if (username.length < 2) {
        if (errEl) errEl.textContent = '用户名至少 2 位'
        return
      }
      if (password.length < 8) {
        if (errEl) errEl.textContent = '密码至少 8 位'
        return
      }
      if (btn) btn.disabled = true
      try {
        const mode = authForm.dataset.mode === 'register' ? 'register' : 'login'
        const res = await fetch(`/api/auth/${mode}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ username, password }),
        })
        const data = await readJsonRes(res)
        if (!res.ok) {
          if (errEl) errEl.textContent = data?.error || '操作失败'
          if (btn) btn.disabled = false
          return
        }
        const next = authForm.dataset.next || '/account'
        location.href = next.startsWith('/') && !next.startsWith('//') ? next : '/account'
      } catch {
        if (errEl) errEl.textContent = '网络异常，请稍后再试'
        if (btn) btn.disabled = false
      }
    })
  }

  document.getElementById('logout-btn')?.addEventListener('click', async () => {
    await fetch('/api/auth/logout', { method: 'POST' })
    location.href = '/'
  })

  const acctCheckin = document.getElementById('account-checkin-btn') as HTMLButtonElement | null
  acctCheckin?.addEventListener('click', async () => {
    acctCheckin.disabled = true
    try {
      const res = await fetch('/api/user/checkin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
      })
      const data = await readJsonRes(res)
      if (!res.ok) throw new Error(data?.error || '签到失败')
      showToast(data.already ? '今日已签到' : `签到成功 +${data.awarded} 积分！`, 'ok')
      setTimeout(() => location.reload(), 650)
    } catch (e: any) {
      showToast(e?.message || '签到失败', 'err')
      acctCheckin.disabled = false
    }
  })

  document.querySelectorAll<HTMLButtonElement>('.redeem-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const badgeId = btn.dataset.redeem
      if (!badgeId) return
      btn.disabled = true
      try {
        const res = await fetch('/api/user/redeem', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ badgeId }),
        })
        const data = await readJsonRes(res)
        if (!res.ok) throw new Error(data?.error || '兑换失败')
        showToast('兑换成功！', 'ok')
        setTimeout(() => location.reload(), 600)
      } catch (e: any) {
        showToast(e?.message || '兑换失败', 'err')
        btn.disabled = false
      }
    })
  })
}

// ---------------------------------------------------------------- Article Detail Enhancements

function initArticlePage() {
  const root = document.querySelector<HTMLElement>('[data-post-id]')
  if (!root) return
  const postId = root.dataset.postId
  if (!postId) return

  // Increment view count
  fetch('/api/posts/views', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ id: postId }),
  })
    .then((r) => readJsonRes(r))
    .then((d: any) => {
      const el = document.getElementById('view-count')
      if (el && typeof d?.views === 'number') el.textContent = `${d.views} 次浏览`
    })
    .catch(() => {})

  // Reading progress bar
  const bar = document.getElementById('read-progress')
  if (bar) {
    const updateBar = () => {
      const h = document.documentElement.scrollHeight - window.innerHeight
      const pct = h > 0 ? Math.min(100, Math.max(0, (window.scrollY / h) * 100)) : 0
      bar.style.width = `${pct}%`
    }
    window.addEventListener('scroll', updateBar, { passive: true })
    updateBar()
  }

  // Code block Copy buttons
  document.querySelectorAll('#article-prose pre').forEach((pre) => {
    const btn = document.createElement('button')
    btn.type = 'button'
    btn.className = 'code-copy-btn'
    btn.textContent = '复制'
    btn.addEventListener('click', async () => {
      const code = pre.querySelector('code')?.textContent || pre.textContent || ''
      const ok = await copyText(code)
      btn.textContent = ok ? '已复制' : '失败'
      setTimeout(() => {
        btn.textContent = '复制'
      }, 1500)
    })
    pre.appendChild(btn)
  })

  // Active TOC highlight
  const tocLinks = Array.from(document.querySelectorAll<HTMLAnchorElement>('.toc-link'))
  if (tocLinks.length > 0) {
    const headings = tocLinks
      .map((a) => document.getElementById((a.getAttribute('href') || '').slice(1)))
      .filter((h): h is HTMLElement => !!h)
    const obs = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            tocLinks.forEach((l) => {
              const active = l.getAttribute('href') === `#${entry.target.id}`
              l.style.borderLeftColor = active ? 'var(--primary)' : 'transparent'
              l.style.color = active ? 'var(--primary)' : ''
              l.style.fontWeight = active ? '600' : ''
            })
          }
        }
      },
      { rootMargin: '-80px 0px -70% 0px' },
    )
    headings.forEach((h) => obs.observe(h))
  }

  // Comments + 1-level Reply
  const form = document.getElementById('comment-form') as HTMLFormElement | null
  const list = document.getElementById('comment-list')
  const hint = document.getElementById('comment-hint')
  const authorInput = document.getElementById('comment-author') as HTMLInputElement | null
  const contentInput = document.getElementById('comment-content') as HTMLTextAreaElement | null
  const parentInput = document.getElementById('comment-parent') as HTMLInputElement | null
  const replyBanner = document.getElementById('reply-banner')
  const replyTargetLabel = document.getElementById('reply-target-label')
  const submitBtn = document.getElementById('comment-submit') as HTMLButtonElement | null

  if (authorInput) {
    try {
      const saved = localStorage.getItem('xtcer.comment.author')
      if (saved) authorInput.value = saved
    } catch {
      // ignore
    }
  }

  const clearReply = () => {
    if (parentInput) parentInput.value = ''
    replyBanner?.classList.add('hidden')
    replyBanner?.classList.remove('flex')
  }

  document.getElementById('cancel-reply')?.addEventListener('click', clearReply)
  document.addEventListener('click', (e) => {
    const btn = (e.target as HTMLElement)?.closest<HTMLButtonElement>('.reply-btn')
    if (!btn) return
    if (parentInput) parentInput.value = btn.dataset.replyId || ''
    if (replyTargetLabel) replyTargetLabel.textContent = `正在回复 @${btn.dataset.replyAuthor || ''}`
    replyBanner?.classList.remove('hidden')
    replyBanner?.classList.add('flex')
    contentInput?.focus()
  })

  form?.addEventListener('submit', async (e) => {
    e.preventDefault()
    if (!authorInput || !contentInput || !submitBtn || !list) return
    const author = authorInput.value.trim()
    const content = contentInput.value.trim()
    const parent = parentInput?.value.trim() || undefined
    if (!author || content.length < 2) {
      if (hint) hint.textContent = '昵称必填，评论至少 2 个字'
      return
    }
    submitBtn.disabled = true
    submitBtn.textContent = '提交中…'
    try {
      const res = await fetch('/api/comments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ post: postId, author, content, parent }),
      })
      const data = await readJsonRes(res)
      if (!res.ok) {
        if (hint) {
          hint.textContent =
            res.status === 429 ? '发表太频繁，请稍后再试'
            : res.status === 403 ? '该 IP 已被限制'
            : data?.error || '提交失败'
        }
        return
      }
      try {
        localStorage.setItem('xtcer.comment.author', author)
      } catch {
        // ignore
      }
      showToast('评论已发布', 'ok')
      clearReply()
      contentInput.value = ''
      setTimeout(() => location.reload(), 450)
    } catch {
      if (hint) hint.textContent = '网络异常，请稍后再试'
    } finally {
      submitBtn.disabled = false
      submitBtn.textContent = '发表评论'
    }
  })
}

// ---------------------------------------------------------------- Tags Filter & File Share

function initMiscPages() {
  const tagFilter = document.getElementById('tag-filter-input') as HTMLInputElement | null
  if (tagFilter) {
    const items = Array.from(document.querySelectorAll<HTMLElement>('.tag-filter-item'))
    tagFilter.addEventListener('input', () => {
      const q = tagFilter.value.trim().toLowerCase()
      items.forEach((el) => {
        const name = el.dataset.tagName || ''
        el.style.display = !q || name.includes(q) ? '' : 'none'
      })
    })
  }

  const shareCard = document.getElementById('share-card') as HTMLElement | null
  if (shareCard) {
    const slug = shareCard.dataset.shareSlug || ''
    const filename = shareCard.dataset.shareName || 'download'
    document.getElementById('share-download-btn')?.addEventListener('click', () => {
      fetch('/api/files/download', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ slug }),
      }).catch(() => {})
    })
    document.getElementById('share-verify-btn')?.addEventListener('click', async () => {
      const pw = (document.getElementById('share-pw') as HTMLInputElement)?.value || ''
      const err = document.getElementById('share-err')
      const res = await fetch('/api/files/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ slug, password: pw }),
      })
      if (!res.ok) {
        err?.classList.remove('hidden')
        return
      }
      const data = await readJsonRes(res)
      const gate = document.getElementById('share-gate')
      if (gate && data.url) {
        gate.textContent = ''
        const a = document.createElement('a')
        a.href = data.url
        a.download = filename
        a.className = 'xt-btn xt-btn-primary w-full'
        a.textContent = `密码验证通过 · 点击下载 ${filename}`
        a.addEventListener('click', () => {
          fetch('/api/files/download', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ slug }),
          }).catch(() => {})
        })
        gate.appendChild(a)
      }
    })
  }
}

// ---------------------------------------------------------------- Homepage Instant Filters

function initHomeFilters() {
  const freeTabs = document.querySelectorAll<HTMLButtonElement>('[data-home-free-filter]')
  const freeGrid = document.getElementById('home-freebies-grid')
  if (freeTabs.length && freeGrid) {
    freeTabs.forEach((btn) => {
      btn.addEventListener('click', () => {
        const kind = btn.dataset.homeFreeFilter || 'all'
        freeTabs.forEach((t) => t.classList.toggle('active', t === btn))
        freeGrid.querySelectorAll<HTMLElement>('[data-free-kind]').forEach((card) => {
          card.style.display = kind === 'all' || card.dataset.freeKind === kind ? '' : 'none'
        })
      })
    })
  }

  const feedTabs = document.querySelectorAll<HTMLButtonElement>('[data-home-feed-filter]')
  const feedList = document.getElementById('home-feeds-list')
  if (feedTabs.length && feedList) {
    feedTabs.forEach((btn) => {
      btn.addEventListener('click', () => {
        const type = btn.dataset.homeFeedFilter || 'all'
        feedTabs.forEach((t) => t.classList.toggle('active', t === btn))
        let shown = 0
        feedList.querySelectorAll<HTMLElement>('[data-feed-type]').forEach((row) => {
          const parentExtra = row.parentElement?.hasAttribute('data-extra-feed') ? row.parentElement : null
          const match = type === 'all' ? shown < 12 : row.dataset.feedType === type
          if (match) shown++
          if (parentExtra) {
            parentExtra.classList.toggle('hidden', !match)
          } else {
            row.style.display = match ? '' : 'none'
          }
        })
      })
    })
  }
}

// Boot
initCommandPalette()
initHomeFilters()
initInteractions()
initAccountPages()
initArticlePage()
initMiscPages()
hydrateUser()
