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
        body: JSON.stringify({
          message,
          contact: contactEl?.value.trim() || undefined,
          category: 'broken_deal',
          path: location.pathname,
        }),
      })
      const data = await readJsonRes(res)
      if (!res.ok) throw new Error(data?.error || '提交失败')
      msgEl.value = ''
      if (contactEl) contactEl.value = ''
      if (data?.ticketCode) {
        saveRecentTicket(String(data.ticketCode), message)
        if (fbStatus) fbStatus.textContent = `感谢反馈！私密查询码：${data.ticketCode}（可点右下角「反馈 → 查回复」查看站长回复）`
      } else if (fbStatus) {
        fbStatus.textContent = '感谢反馈，已收到！'
      }
      showToast('反馈已提交', 'ok')
    } catch (err: any) {
      if (fbStatus) fbStatus.textContent = err?.message || '提交失败，请稍后重试'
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

// ---------------------------------------------------------------- Click Hotspot Collector (Batched, Privacy-Friendly)

function initClickHotspots() {
  const GRID_COLS = 24
  const GRID_ROWS = 40
  const targetBuf = new Map<string, { key: string; kind: string; label: string; href: string | null; count: number }>()
  const gridBuf = new Map<string, { gx: number; gy: number; count: number }>()
  let bufferedClicks = 0
  let flushTimer = 0

  const normalizePath = (p: string): string => {
    let s = (p || '/').split('?')[0].split('#')[0]
    if (!s.startsWith('/')) s = `/${s}`
    if (s.length > 1 && s.endsWith('/')) s = s.slice(0, -1)
    if (/^\/posts\/[0-9a-fA-F-]{36}$/.test(s)) return '/posts/[id]'
    if (s.startsWith('/tags/') && s.length > 6) return '/tags/[tag]'
    if (s.startsWith('/s/') && s.length > 3) return '/s/[slug]'
    if (s.startsWith('/authors/') && s.length > 9) return '/authors/[name]'
    return s.slice(0, 120) || '/'
  }

  const flush = () => {
    if (flushTimer) {
      clearTimeout(flushTimer)
      flushTimer = 0
    }
    if (targetBuf.size === 0 && gridBuf.size === 0) return
    const payload = JSON.stringify({
      path: normalizePath(location.pathname),
      targets: Array.from(targetBuf.values()).slice(0, 30),
      grid: Array.from(gridBuf.values()).slice(0, 40),
    })
    targetBuf.clear()
    gridBuf.clear()
    bufferedClicks = 0

    try {
      if (navigator.sendBeacon) {
        const ok = navigator.sendBeacon('/api/telemetry/clicks', new Blob([payload], { type: 'application/json' }))
        if (ok) return
      }
    } catch {
      // fall through
    }
    fetch('/api/telemetry/clicks', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: payload,
      keepalive: true,
    }).catch(() => {})
  }

  const resolveTarget = (raw: HTMLElement): { key: string; kind: string; label: string; href: string | null } | null => {
    const el = raw.closest<HTMLElement>('[data-track], a[href], button, [role="button"], summary')
    if (!el) return null
    if (el.closest('#fb-modal') || el.closest('#cmd-modal')) return null

    const explicitKey = el.dataset.track?.trim()
    const explicitKind = el.dataset.trackKind?.trim()
    const explicitLabel = el.dataset.trackLabel?.trim()
    const anchor = el.tagName === 'A' ? (el as HTMLAnchorElement) : el.closest<HTMLAnchorElement>('a[href]')
    const rawHref = anchor?.getAttribute('href') || ''
    const safeHref =
      rawHref && ((rawHref.startsWith('/') && !rawHref.startsWith('//')) || /^https?:\/\//i.test(rawHref))
        ? rawHref.slice(0, 200)
        : null

    const cleanLabel = (explicitLabel || (el.getAttribute('aria-label') || el.textContent || '').replace(/\s+/g, ' ').trim()).slice(0, 72)

    if (explicitKey) {
      return { key: explicitKey.slice(0, 120), kind: explicitKind || 'other', label: cleanLabel, href: safeHref }
    }

    if (el.dataset.favId) return { key: `fav:${el.dataset.favId}`, kind: 'action', label: `收藏 ${el.dataset.favId.slice(0, 8)}`, href: null }
    if (el.dataset.claimId) return { key: `claim:${el.dataset.claimId}`, kind: 'action', label: `标记已领 ${el.dataset.claimId.slice(0, 8)}`, href: null }
    if (el.dataset.copyPromo) return { key: `promo:${el.dataset.copyPromo}`, kind: 'action', label: `复制优惠码 ${el.dataset.copyPromo}`, href: null }
    if (el.hasAttribute('data-open-search')) return { key: 'cta:search', kind: 'action', label: '全局搜索 ⌘K', href: null }
    if (el.hasAttribute('data-toggle-theme')) return { key: 'cta:theme', kind: 'action', label: '切换明暗主题', href: null }
    if (el.id === 'egg-btn' || el.id === 'account-checkin-btn') return { key: 'cta:checkin', kind: 'action', label: '每日开蛋签到', href: null }

    if (safeHref) {
      let kind = 'link'
      if (el.closest('header, nav')) kind = 'nav'
      else if (safeHref.startsWith('/posts/')) kind = 'post'
      else if (safeHref.startsWith('/deals')) kind = 'deal'
      else if (safeHref.startsWith('/feeds')) kind = 'feed'
      const key = `${kind}:${safeHref.slice(0, 108)}`
      return { key, kind, label: cleanLabel || safeHref, href: safeHref }
    }

    if (el.id) {
      return { key: `btn:#${el.id}`.slice(0, 120), kind: 'action', label: cleanLabel || `#${el.id}`, href: null }
    }
    if (cleanLabel) {
      return { key: `btn:${cleanLabel.slice(0, 80)}`, kind: 'action', label: cleanLabel, href: null }
    }
    return null
  }

  document.addEventListener(
    'click',
    (e) => {
      if (e.button !== 0 || !e.isTrusted) return
      const target = e.target as HTMLElement | null
      if (!target) return
      if (target.closest('#fb-modal') || target.closest('#cmd-modal')) return

      // 2D normalized coordinate grid (viewport X, full document Y)
      const vw = Math.max(window.innerWidth || 1, 1)
      const dh = Math.max(document.documentElement.scrollHeight, window.innerHeight || 1, 1)
      const xPct = Math.min(0.9999, Math.max(0, e.clientX / vw))
      const yPct = Math.min(0.9999, Math.max(0, (e.clientY + window.scrollY) / dh))
      const gx = Math.floor(xPct * GRID_COLS)
      const gy = Math.floor(yPct * GRID_ROWS)
      const gk = `${gx}:${gy}`
      const prevG = gridBuf.get(gk)
      if (prevG) prevG.count++
      else gridBuf.set(gk, { gx, gy, count: 1 })

      // Semantic target
      const info = resolveTarget(target)
      if (info) {
        const prevT = targetBuf.get(info.key)
        if (prevT) prevT.count++
        else targetBuf.set(info.key, { ...info, count: 1 })
      }

      bufferedClicks++
      if (bufferedClicks >= 12) {
        flush()
      } else if (!flushTimer) {
        flushTimer = window.setTimeout(flush, 10_000)
      }
    },
    { capture: true, passive: true },
  )

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flush()
  })
  window.addEventListener('pagehide', flush)
}

// ---------------------------------------------------------------- Site-Wide Feedback & Private Plain-Text Threads (Zero-XSS)

type SavedTicket = { code: string; preview: string; createdAt: string }
const TICKETS_STORAGE_KEY = 'xtcer.tickets'

function loadRecentTickets(): SavedTicket[] {
  try {
    const raw = localStorage.getItem(TICKETS_STORAGE_KEY)
    const arr = raw ? JSON.parse(raw) : []
    return Array.isArray(arr) ? arr.filter((x) => x && typeof x.code === 'string').slice(0, 8) : []
  } catch {
    return []
  }
}

function saveRecentTicket(code: string, preview: string) {
  try {
    const prev = loadRecentTickets().filter((t) => t.code !== code)
    prev.unshift({ code, preview: preview.slice(0, 28), createdAt: new Date().toISOString() })
    localStorage.setItem(TICKETS_STORAGE_KEY, JSON.stringify(prev.slice(0, 8)))
  } catch {
    // ignore
  }
}

const FB_CAT_LABELS: Record<string, string> = {
  broken_deal: '失效福利',
  bug: '站点 Bug',
  suggestion: '功能建议',
  request: '求资源',
  contact: '私信交流',
  general: '其他反馈',
}

const FB_STATUS_LABELS: Record<string, { text: string; cls: string }> = {
  open: { text: '待站长回复', cls: 'tone-amber' },
  replied: { text: '站长已回复', cls: 'tone-green' },
  closed: { text: '已关闭', cls: 'tone-muted' },
}

function fmtShortTime(iso: string | null | undefined): string {
  if (!iso) return ''
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
}

/** 100% 纯 textContent 渲染单条私密工单对话，绝不使用 innerHTML。 */
function renderPlainTicketThread(container: HTMLElement, ticket: any, onRefresh: () => void) {
  container.textContent = ''
  container.classList.remove('hidden')

  // Header strip
  const head = document.createElement('div')
  head.className = 'flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[var(--border)]'

  const left = document.createElement('div')
  left.className = 'flex items-center gap-1.5 flex-wrap'
  const codeEl = document.createElement('code')
  codeEl.className = 'font-mono-xt text-xs font-bold text-[var(--primary)]'
  codeEl.textContent = String(ticket.ticket_code || '')
  const catEl = document.createElement('span')
  catEl.className = 'tone-pill tone-blue'
  catEl.textContent = FB_CAT_LABELS[String(ticket.category || 'general')] || '反馈'
  left.appendChild(codeEl)
  left.appendChild(catEl)

  const stMeta = FB_STATUS_LABELS[String(ticket.status || 'open')] || FB_STATUS_LABELS.open
  const stEl = document.createElement('span')
  stEl.className = `tone-pill ${stMeta.cls}`
  stEl.textContent = stMeta.text

  head.appendChild(left)
  head.appendChild(stEl)
  container.appendChild(head)

  // Messages list (opening message + replies)
  const list = document.createElement('div')
  list.className = 'space-y-2 max-h-64 overflow-y-auto pr-1'

  const appendBubble = (sender: 'user' | 'admin', text: string, time: string) => {
    const wrap = document.createElement('div')
    wrap.className = `fb-msg ${sender === 'admin' ? 'fb-msg-admin' : 'fb-msg-user'}`

    const meta = document.createElement('div')
    meta.className = 'flex items-center justify-between gap-2 text-[11px] mb-1'
    const who = document.createElement('strong')
    who.className = sender === 'admin' ? 'text-[var(--primary)]' : 'text-[var(--text-secondary)]'
    who.textContent = sender === 'admin' ? 'XTcer 站长' : '你'
    const ts = document.createElement('span')
    ts.className = 'font-mono-xt text-[var(--text-muted)]'
    ts.textContent = fmtShortTime(time)
    meta.appendChild(who)
    meta.appendChild(ts)

    const body = document.createElement('div')
    body.textContent = text

    wrap.appendChild(meta)
    wrap.appendChild(body)
    list.appendChild(wrap)
  }

  appendBubble('user', String(ticket.message || ''), String(ticket.created_at || ''))
  for (const m of Array.isArray(ticket.messages) ? ticket.messages : []) {
    appendBubble(m.sender === 'admin' ? 'admin' : 'user', String(m.body || ''), String(m.created_at || ''))
  }
  container.appendChild(list)

  // Follow-up reply form (if not closed)
  if (ticket.status === 'closed') {
    const closedNote = document.createElement('p')
    closedNote.className = 'text-xs text-[var(--text-muted)]'
    closedNote.textContent = '该私密对话已关闭；如有新问题请提交新的反馈。'
    container.appendChild(closedNote)
    return
  }

  const replyForm = document.createElement('form')
  replyForm.className = 'space-y-2 pt-2 border-t border-[var(--border)]'

  const ta = document.createElement('textarea')
  ta.className = 'xt-textarea'
  ta.rows = 2
  ta.maxLength = 500
  ta.placeholder = '继续补充说明或回复站长（纯文本，最多 500 字）…'
  ta.required = true

  const row = document.createElement('div')
  row.className = 'flex items-center justify-between gap-2'
  const hint = document.createElement('span')
  hint.className = 'text-[11px] text-[var(--text-muted)]'
  hint.textContent = '纯文本发送，仅站长与你可见'
  const btn = document.createElement('button')
  btn.type = 'submit'
  btn.className = 'xt-btn xt-btn-sm xt-btn-primary'
  btn.textContent = '发送追问'

  row.appendChild(hint)
  row.appendChild(btn)
  replyForm.appendChild(ta)
  replyForm.appendChild(row)

  replyForm.addEventListener('submit', async (e) => {
    e.preventDefault()
    const text = ta.value.trim()
    if (!text) return
    btn.disabled = true
    btn.textContent = '发送中…'
    try {
      const payload = ticket.ticket_code ? { code: ticket.ticket_code, message: text } : { id: ticket.id, message: text }
      const res = await fetch('/api/feedback/ticket/reply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      const data = await readJsonRes(res)
      if (!res.ok) throw new Error(data?.error || '发送失败')
      showToast('已发送给站长', 'ok')
      onRefresh()
    } catch (err: any) {
      showToast(err?.message || '发送失败', 'err')
      btn.disabled = false
      btn.textContent = '发送追问'
    }
  })

  container.appendChild(replyForm)
}

function initFeedbackHub() {
  const fab = document.getElementById('fb-fab')
  const modal = document.getElementById('fb-modal')
  const paneSubmit = document.getElementById('fb-pane-submit')
  const paneLookup = document.getElementById('fb-pane-lookup')
  const tabBtns = document.querySelectorAll<HTMLButtonElement>('[data-fb-tab]')
  const pathBadge = document.getElementById('fb-path-badge')
  const catInput = document.getElementById('fb-global-cat') as HTMLInputElement | null
  const msgInput = document.getElementById('fb-global-msg') as HTMLTextAreaElement | null
  const charCount = document.getElementById('fb-char-count')
  const contactInput = document.getElementById('fb-global-contact') as HTMLInputElement | null
  const globalForm = document.getElementById('fb-global-form') as HTMLFormElement | null
  const globalSubmit = document.getElementById('fb-global-submit') as HTMLButtonElement | null
  const globalStatus = document.getElementById('fb-global-status')
  const receipt = document.getElementById('fb-ticket-receipt')
  const receiptCode = document.getElementById('fb-receipt-code')
  const lookupForm = document.getElementById('fb-lookup-form') as HTMLFormElement | null
  const lookupInput = document.getElementById('fb-lookup-code') as HTMLInputElement | null
  const lookupStatus = document.getElementById('fb-lookup-status')
  const recentWrap = document.getElementById('fb-recent-codes')
  const threadBox = document.getElementById('fb-thread-box')

  let lastReceiptCode = ''

  const renderRecentChips = () => {
    if (!recentWrap) return
    recentWrap.textContent = ''
    const items = loadRecentTickets()
    if (!items.length) return
    const lbl = document.createElement('span')
    lbl.className = 'text-[11px] text-[var(--text-muted)] self-center'
    lbl.textContent = '本机记录：'
    recentWrap.appendChild(lbl)
    for (const item of items) {
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.className = 'xt-btn xt-btn-xs font-mono-xt'
      btn.textContent = item.code
      btn.title = item.preview
      btn.addEventListener('click', () => {
        if (lookupInput) lookupInput.value = item.code
        void lookupTicket(item.code)
      })
      recentWrap.appendChild(btn)
    }
  }

  const switchTab = (tab: 'submit' | 'lookup') => {
    tabBtns.forEach((b) => b.classList.toggle('active', b.dataset.fbTab === tab))
    paneSubmit?.classList.toggle('hidden', tab !== 'submit')
    paneLookup?.classList.toggle('hidden', tab !== 'lookup')
    if (tab === 'lookup') renderRecentChips()
  }

  const openFeedback = (tab: 'submit' | 'lookup' = 'submit', code = '') => {
    if (!modal) return
    modal.classList.add('open')
    if (pathBadge) pathBadge.textContent = location.pathname
    switchTab(tab)
    if (tab === 'lookup' && code && lookupInput) {
      lookupInput.value = code
      void lookupTicket(code)
    } else if (tab === 'submit') {
      setTimeout(() => msgInput?.focus(), 30)
    }
  }

  const closeFeedback = () => modal?.classList.remove('open')

  const lookupTicket = async (rawCode: string) => {
    if (!threadBox || !lookupStatus) return
    const code = rawCode.trim().toUpperCase()
    if (!code) {
      lookupStatus.textContent = '请输入查询码'
      return
    }
    lookupStatus.textContent = '查询中…'
    threadBox.classList.add('hidden')
    try {
      const res = await fetch(`/api/feedback/ticket?code=${encodeURIComponent(code)}`)
      const data = await readJsonRes(res)
      if (!res.ok) throw new Error(data?.error || '查询失败')
      lookupStatus.textContent = ''
      saveRecentTicket(code, String(data.ticket?.message || ''))
      renderRecentChips()
      renderPlainTicketThread(threadBox, data.ticket, () => void lookupTicket(code))
    } catch (err: any) {
      lookupStatus.textContent = err?.message || '查询失败'
    }
  }

  fab?.addEventListener('click', () => openFeedback('submit'))
  document.querySelectorAll('[data-close-fb]').forEach((el) => el.addEventListener('click', closeFeedback))
  document.querySelectorAll('[data-open-fb-lookup]').forEach((el) =>
    el.addEventListener('click', () => openFeedback('lookup')),
  )
  tabBtns.forEach((b) =>
    b.addEventListener('click', () => switchTab(b.dataset.fbTab === 'lookup' ? 'lookup' : 'submit')),
  )

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && modal?.classList.contains('open')) closeFeedback()
  })

  // Category selector pills
  document.getElementById('fb-cat-group')?.addEventListener('click', (e) => {
    const btn = (e.target as HTMLElement)?.closest<HTMLButtonElement>('[data-fb-cat]')
    if (!btn || !catInput) return
    catInput.value = btn.dataset.fbCat || 'general'
    document.querySelectorAll('#fb-cat-group .fb-cat-pill').forEach((p) => p.classList.toggle('active', p === btn))
  })

  msgInput?.addEventListener('input', () => {
    if (charCount) charCount.textContent = `${msgInput.value.length} / 500`
  })

  globalForm?.addEventListener('submit', async (e) => {
    e.preventDefault()
    if (!msgInput || !globalSubmit) return
    const message = msgInput.value.trim()
    if (!message) {
      if (globalStatus) globalStatus.textContent = '请先输入反馈内容'
      return
    }
    globalSubmit.disabled = true
    if (globalStatus) globalStatus.textContent = '提交中…'
    try {
      const res = await fetch('/api/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message,
          category: catInput?.value || 'general',
          contact: contactInput?.value.trim() || undefined,
          path: location.pathname,
        }),
      })
      const data = await readJsonRes(res)
      if (!res.ok) throw new Error(data?.error || '提交失败')
      msgInput.value = ''
      if (charCount) charCount.textContent = '0 / 500'
      if (contactInput) contactInput.value = ''
      if (globalStatus) globalStatus.textContent = data.linkedAccount ? '已提交并自动同步到您的个人中心！' : ''
      if (data.ticketCode && receipt && receiptCode) {
        lastReceiptCode = String(data.ticketCode)
        receiptCode.textContent = lastReceiptCode
        receipt.classList.remove('hidden')
        saveRecentTicket(lastReceiptCode, message)
      }
      showToast('反馈已收到，查询码已生成', 'ok')
    } catch (err: any) {
      if (globalStatus) globalStatus.textContent = err?.message || '提交失败，请稍后重试'
    } finally {
      globalSubmit.disabled = false
    }
  })

  document.getElementById('fb-copy-code')?.addEventListener('click', async () => {
    if (!lastReceiptCode) return
    const ok = await copyText(lastReceiptCode)
    showToast(ok ? `已复制查询码 ${lastReceiptCode}` : '复制失败', ok ? 'ok' : 'err')
  })

  document.getElementById('fb-open-receipt')?.addEventListener('click', () => {
    if (lastReceiptCode) openFeedback('lookup', lastReceiptCode)
  })

  lookupForm?.addEventListener('submit', (e) => {
    e.preventDefault()
    if (lookupInput) void lookupTicket(lookupInput.value)
  })

  // /contact embedded private feedback form
  const contactForm = document.getElementById('contact-fb-form') as HTMLFormElement | null
  if (contactForm) {
    const cCat = document.getElementById('contact-fb-cat') as HTMLSelectElement | null
    const cContact = document.getElementById('contact-fb-contact') as HTMLInputElement | null
    const cMsg = document.getElementById('contact-fb-msg') as HTMLTextAreaElement | null
    const cSubmit = document.getElementById('contact-fb-submit') as HTMLButtonElement | null
    const cStatus = document.getElementById('contact-fb-status')
    const cReceipt = document.getElementById('contact-fb-receipt')
    const cReceiptCode = document.getElementById('contact-receipt-code')
    let contactCode = ''

    contactForm.addEventListener('submit', async (e) => {
      e.preventDefault()
      if (!cMsg || !cSubmit) return
      const message = cMsg.value.trim()
      if (!message) return
      cSubmit.disabled = true
      if (cStatus) cStatus.textContent = '发送中…'
      try {
        const res = await fetch('/api/feedback', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            message,
            category: cCat?.value || 'contact',
            contact: cContact?.value.trim() || undefined,
            path: '/contact',
          }),
        })
        const data = await readJsonRes(res)
        if (!res.ok) throw new Error(data?.error || '发送失败')
        cMsg.value = ''
        if (cContact) cContact.value = ''
        if (cStatus) cStatus.textContent = ''
        if (data.ticketCode && cReceipt && cReceiptCode) {
          contactCode = String(data.ticketCode)
          cReceiptCode.textContent = contactCode
          cReceipt.classList.remove('hidden')
          saveRecentTicket(contactCode, message)
        }
        showToast('私密消息已发送', 'ok')
      } catch (err: any) {
        if (cStatus) cStatus.textContent = err?.message || '发送失败，请稍后重试'
      } finally {
        cSubmit.disabled = false
      }
    })

    document.getElementById('contact-open-thread')?.addEventListener('click', () => {
      if (contactCode) openFeedback('lookup', contactCode)
    })
  }

  // /account private ticket quick reply forms
  document.querySelectorAll<HTMLFormElement>('.acct-ticket-reply-form').forEach((form) => {
    form.addEventListener('submit', async (e) => {
      e.preventDefault()
      const ticketId = form.dataset.ticketId || ''
      const input = form.querySelector<HTMLInputElement>('input[name="reply"]')
      const btn = form.querySelector<HTMLButtonElement>('button[type="submit"]')
      const text = input?.value.trim() || ''
      if (!ticketId || !text || !btn) return
      btn.disabled = true
      try {
        const res = await fetch('/api/feedback/ticket/reply', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: ticketId, message: text }),
        })
        const data = await readJsonRes(res)
        if (!res.ok) throw new Error(data?.error || '发送失败')
        showToast('已追问，等待站长回复', 'ok')
        setTimeout(() => location.reload(), 450)
      } catch (err: any) {
        showToast(err?.message || '发送失败', 'err')
        btn.disabled = false
      }
    })
  })
}

// Boot
initCommandPalette()
initHomeFilters()
initInteractions()
initAccountPages()
initArticlePage()
initMiscPages()
initClickHotspots()
initFeedbackHub()
hydrateUser()
