# AGENTS.md — XTcer v2 Agent Handbook

> **Stack**: Hono Edge SSR + Vite 6 + Tailwind CSS v4 + Drizzle ORM + Cloudflare Pages (`dist/_worker.js`) + D1 + R2.
> **Zero Astro, zero React/Vue runtime, 4 production deps (`hono`, `drizzle-orm`, `marked`, `aws4fetch`), ~1.6s build, ~460 KB Worker.**

Live URL: `https://xtcer.cn`

---

## 1. Quick Commands

```bash
npm install
npm run check      # TypeScript strict check (tsc --noEmit)
npm run build      # Client bundle (app.css/app.js/admin.js) + Worker (dist/_worker.js + dist/_routes.json)
npm run db:local   # Apply database/d1-schema.sql + tag-index.sql + user-accounts.sql to local D1
npm run dev        # Build + Wrangler local Pages preview (http://localhost:8788)
```

---

## 2. CRITICAL Git Push Rule (Read Before Pushing!)

This repo has **two remotes**:
- `local` = `git@192.168.31.203:xen/xtcer-cms.git` (Homelab Gitea — **pushes mirror → GitHub every 20 min**)
- `origin` = `git@github.com:xtccoding/xtcer-cms.git` (GitHub — triggers Cloudflare Pages build)

**ALWAYS push `local` FIRST, then `origin`:**
```bash
git push local main && git push origin main
```
If you push only to `origin`, Gitea's push mirror will force-overwrite GitHub `main` within 20 minutes!

---

## 3. Architecture Map (Flat & Agent-Friendly)

```text
src/
├── index.tsx                 # Single edge entry: security headers, hidden ADMIN_PATH, Edge SWR cache, route mounts
├── types.ts                  # Cloudflare Env bindings, AppConfig, assetVersion() build hash
├── lib/
│   ├── db.ts                 # D1 + Drizzle helper
│   ├── schema.ts             # All D1 tables incl. feed_tags / post_tags indexes
│   ├── store.ts              # Single SQL data-access layer + materialized snapshots + admin ops
│   ├── cache.ts              # 3-tier cache: L1 singleflight memoize + L2 Edge SWR/Stale-If-Error + build auto-bust
│   ├── auth.ts               # Admin cookie, X-Feed-Key, Bearer upload key, PBKDF2 user auth
│   ├── accounts.ts           # User sessions, daily checkin, points, badges, favorites, claims
│   ├── http.ts               # json(), cJson() (preserves Set-Cookie), readJson(), CSRF, D1 rate-limit
│   ├── r2.ts                 # Lightweight aws4fetch S3/R2 client (presign, put, delete, 500MB multipart)
│   ├── content.ts            # Markdown renderer (marked + TOC + safe links), topics, authors, feed types
│   ├── interactions.ts       # IP hashing, validators
│   ├── deal-categories.ts    # Deal category taxonomy
│   ├── freebie.ts            # ¥0 freebie classifier
│   ├── related-posts.ts      # Related article scoring
│   └── theme.ts              # Live CSS token serializer (/theme.css)
├── routes/
│   ├── pages.tsx             # All public SSR HTML pages + /sitemap.xml + /rss.xml + /theme.css
│   ├── admin.tsx             # Unified Admin Command Center shell (supports custom ADMIN_PATH)
│   └── api/
│       ├── content.ts        # /api/posts, /api/deals, /api/feeds, /api/links, /api/search
│       ├── community.ts      # /api/comments, /api/likes, /api/feedback, /api/admin/feedback, /api/blacklist
│       ├── account.ts        # /api/auth/*, /api/user/*
│       ├── media.ts          # /api/gallery, /api/upload, /api/files/*
│       └── system.ts         # /api/health, /api/settings, /api/ai*, /api/admin/login|logout|status|ops
├── ui/
│   ├── Brand.tsx             # Unified geometric XT SVG BrandMark & BrandLogo
│   ├── Layout.tsx            # Document shell, SiteHeader, SiteFooter, CommandPalette (⌘K)
│   ├── components.tsx        # PostCard, FeedCard, FeedWireRow, DealCard, DealsTable, Pagination, AuthPanel
│   └── pages/                # home, deals, feeds, posts, taxonomy, account, static, admin
└── client/
    ├── app.css               # Tailwind v4 + Obsidian Dark / Porcelain Light tokens + self-hosted fonts
    ├── app.ts                # Public progressive enhancement (~6.8 kB gz)
    └── admin.ts              # 10-module Admin Command Center SPA (~27 kB gz)
```

---

## 4. Key Engineering Invariants

1. **Cookie-setting API routes MUST return `cJson(c, ...)`** (from `src/lib/http.ts`), NOT raw `json(...)` (`new Response`), so Hono emits `Set-Cookie` headers set by `cookieJar(c)`.
2. **D1 Free-Tier Quota Protection (5M row reads/day)**:
   - NEVER use `LIKE '%"tag"%'` against JSON `tags` columns; use indexed `feed_tags` / `post_tags` tables (`tagIndexReady()` falls back automatically before migration).
   - Counts and tag clouds read single-row materialized snapshots (`_snap:counts`, `_snap:tags` in `site_settings`) memoized in L1.
   - Public GET routes pass through `withEdgeCache()` (build-versioned auto-invalidation + true SWR + Stale-If-Error + 15s degraded circuit breaker).
   - When `safeQuery` catches a D1 error, set `c.header('X-XTcer-Degraded', '1')` so degraded pages never overwrite healthy Edge Cache copies.
3. **Zero External Requests**: Self-hosted `@fontsource` WOFF2 fonts, inline SVGs, built-in D1 comments, no external CDNs or tracking scripts.
4. **Secrets Hygiene**: Never hardcode passwords or tokens in repo files. Production secrets live in Cloudflare Pages env vars (`ADMIN_PASSWORD`, `ADMIN_PATH`, `FEED_API_KEY`, `LIKE_SALT`, `UPLOAD_API_KEY`, `CEREBRAS_API_KEY`, `R2_*`).

---

## 5. Agent Operational Endpoints

| Endpoint | Auth | Purpose |
|---|---|---|
| `GET /api/health` | Public | Lightweight D1 latency & build health probe |
| `GET /api/admin/status` | `admin_auth` Cookie | Full telemetry: D1 latency, 14 table counts, tag index status, snapshot ages, cache hit rate, env binding checklist |
| `POST /api/admin/ops` | `admin_auth` Cookie | One-click ops: `{ "action": "rebuild_tags" \| "refresh_snapshots" \| "purge_cache" \| "cleanup_stale" \| "export_backup" }` |
| `POST /api/posts` | Cookie or `X-Feed-Key` | Publish Chinese-first article `{ title, content, summary, tags[] }` |
| `POST /api/feeds/batch` | Cookie or `X-Feed-Key` | Batch ingest intel items (3-layer dedupe + auto tag-index sync) |
| `POST /api/deals/batch` | Cookie or `X-Feed-Key` | Batch upsert cloud/AI deals |