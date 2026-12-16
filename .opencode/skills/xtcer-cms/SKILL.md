---
name: xtcer-cms
description: Develop, operate, and auto-deploy xtcer-cms (https://xtcer.cn) — Hono Edge SSR + Vite 6 + Tailwind v4 + Drizzle ORM on Cloudflare Pages, D1, and R2. Covers the dual-remote auto-deploy flow (local Gitea + origin GitHub -> CF Pages), loading Cloudflare credentials safely via Desktop/hm cfvault (key=xtcer), D1 quota protection, click hotspots, private zero-XSS feedback tickets, and content/admin APIs. Load whenever developing, deploying, migrating, or operating xtcer-cms or xtcer.cn.
---

# XTcer CMS (`xtcer.cn`) — Engineering, Ops & Auto-Deploy Skill

> **Fast-Learn Full Guide on LAN KB**: `curl --noproxy "*" -s "http://kb.xen/api/doc?path=runbooks/xtcer-cms-agent-guide.md"` (or `X:\kb\runbooks\xtcer-cms-agent-guide.md`)
> **Repo**: `C:\Users\ctooc\Desktop\_projects\workspace\_infra\xtcer\xtcer-cms`
> **Security Rule**: Never hardcode or echo plaintext passwords/tokens. Load Cloudflare keys from `cfvault` (`key="xtcer"`), and site runtime secrets from Cloudflare Pages env vars / `~/Desktop/hm/ASSETS.md`.

---

## 1. Architecture Snapshot (v2)

- **Runtime**: Cloudflare Pages Advanced Mode (`dist/_worker.js`, ~500 KB), **auto-deployed** from GitHub `main` (Pages project: `xtcer`).
- **Stack**: Hono Edge SSR + Vite 6 + Tailwind CSS v4 + Drizzle ORM; **4 prod deps only** (`hono`, `drizzle-orm`, `marked`, `aws4fetch`), zero Astro/React/external CDNs.
- **Storage**:
  - **D1**: `xtcer-content` (`7396e16f-a21a-491d-9852-af670b75698a`)
  - **R2**: `xtcer-assets`, `xtcer-media` (signed with `aws4fetch`)
- **Key Modules**:
  - `src/index.tsx` — single edge entry, security/CSP headers, hidden `ADMIN_PATH`, L1/L2 SWR edge cache
  - `src/lib/schema.ts` + `src/lib/store.ts` — Drizzle schema, content CRUD, `feed_tags`/`post_tags`, snapshots, diagnostics
  - `src/lib/engagement.ts` + `src/routes/api/engagement.ts` — click hotspots (`click_targets` + `click_grid` 24×40) & private plain-text two-way feedback tickets (`feedback` + `feedback_messages`)
  - `src/routes/api/{content,community,account,media,system,engagement}.ts` — full REST API
  - `src/client/{app.ts,admin.ts,app.css}` — progressive enhancement + 11-module Admin Command Center

---

## 2. Auto-Deploy Workflow (MANDATORY Dual-Remote Order)

This project runs in **Auto-Deploy Mode**: pushing to GitHub `origin/main` triggers Cloudflare Pages (`xtcer`) automatically.
However, Homelab Gitea (`local` = `git@192.168.31.203:xen/xtcer-cms.git`) mirrors to GitHub every 20 minutes and **will overwrite `origin/main` if you skip `local`**.

```powershell
Set-Location C:\Users\ctooc\Desktop\_projects\workspace\_infra\xtcer\xtcer-cms

# 1. Verify TypeScript & production bundle (~1.7s)
npm run check
npm run build

# 2. Optional: apply/test local D1 migrations
npm run db:local

# 3. Commit & ALWAYS push local FIRST, then origin (triggers CF Pages auto-deploy)
git add -A
git commit -m "<type>(<scope>): <summary>"
git push local main && git push origin main

# 4. Verify live health after Pages build (~30-60s)
curl.exe -s https://xtcer.cn/api/health
```

---

## 3. Loading Cloudflare Credentials via `Desktop/hm` (`cfvault`)

Account key in `cfvault` is **`xtcer`** (`full-power`: DNS + Workers + Pages + KV + D1 + R2).

- **If `cfvault` MCP is available**: call `cfvault.token(key="xtcer")` or `cfvault.r2(key="xtcer")`.
- **In Windows PowerShell (in-memory only, never print token)**:
  ```powershell
  $v = Get-Content "$HOME\Desktop\hm\tools\tokenvault\vault.json" -Raw | ConvertFrom-Json
  $acc = $v.accounts | Where-Object { $_.key -eq 'xtcer' } | Select-Object -First 1
  $env:CLOUDFLARE_API_TOKEN  = $acc.api_token
  $env:CLOUDFLARE_ACCOUNT_ID = $acc.account_id
  ```
- **From another machine (no local `hm`)**: query mesh HTTP `http://10.144.144.20:8899/token?key=xtcer` (fallback `10.144.144.2:8899`); see `https://arch.xen/docs/cfvault.md`.

### Common Remote CF Ops (after loading env vars)
```powershell
# Inspect latest auto-deploy status on Cloudflare Pages
npx wrangler pages deployment list --project-name=xtcer

# Run idempotent D1 schema / engagement migration remotely
npx wrangler d1 execute xtcer-content --remote --file=database/engagement.sql

# Inspect remote D1 tables
npx wrangler d1 execute xtcer-content --remote --command="SELECT name FROM sqlite_master WHERE type='table' ORDER BY name;"
```

---

## 4. Non-Negotiable Engineering Invariants

1. **D1 Free-Tier Quota Protection (5M reads/day · 100k writes/day)**:
   - Never run `LIKE '%"tag"%'` on JSON tag columns; use `feed_tags` / `post_tags`.
   - Use materialized snapshots (`_snap:counts`, `_snap:tags`) and L1 `memoize()`.
   - Batch client click telemetry (`sendBeacon`) into daily aggregated `click_targets` / `click_grid` upserts.
   - On D1 error in `safeQuery`, set `X-XTcer-Degraded: 1` so degraded HTML never overwrites Edge Cache.
2. **Idempotent SQLite/D1 Migrations**:
   - SQLite has no `ALTER TABLE ... ADD COLUMN IF NOT EXISTS`. Keep `.sql` files safe to re-run against pre-existing tables; add new columns on legacy tables via `PRAGMA table_info(...)` inside `ensureEngagementSchema()` (L1-memoized).
3. **Cookie-Setting Routes**:
   - Always return `cJson(c, ...)` (not raw `json(...)`) whenever `cookieJar(c)` sets/deletes cookies.
4. **Zero-XSS Interactive Surfaces**:
   - Feedback & two-way communication use **private plain-text tickets** (`XT-XXXXX-XXXXX` code or logged-in `/account`), never an open public HTML/chat panel.
   - Public client UI must construct DOM via `document.createElement` + `textContent` (zero `innerHTML`); Admin escapes all interpolated strings with `esc()`.
5. **Cloudflare WAF on Online Writes**:
   - Bare Python/curl default `User-Agent` gets `403` on POST to `https://xtcer.cn/api/*`; always pass a browser `User-Agent` header for remote API writes.

---

## 5. Key API Endpoints

| Endpoint | Auth | Purpose |
|---|---|---|
| `GET /api/health` | Public | Health, build hash, D1 latency |
| `POST /api/telemetry/clicks` | Same-origin + rate limit | Batched click hotspot & 24×40 grid ingestion |
| `GET / DELETE /api/admin/hotspots` | Admin HMAC Cookie | Query (`?days=7&path=`) or clear click hotspots |
| `POST /api/feedback` | Same-origin + rate limit | Submit plain-text feedback → returns private `ticketCode` |
| `GET /api/feedback/ticket?code=` | Rate limit | Fetch single private thread by `XT-XXXXX-XXXXX` |
| `POST /api/feedback/ticket/reply` | Same-origin + rate limit | User plain-text follow-up (by code or account owner) |
| `POST /api/admin/feedback/reply` | Admin HMAC Cookie | Admin plain-text reply to private ticket |
| `GET /api/user/tickets` | User Cookie | Logged-in user's own feedback threads |
| `GET /api/admin/status` | Admin HMAC Cookie | D1 latency, all table counts, snapshots, cache telemetry, bindings |
| `POST /api/admin/ops` | Admin HMAC Cookie | `rebuild_tags`, `refresh_snapshots`, `purge_cache`, `cleanup_stale`, `export_backup` |
| `POST /api/posts`, `/api/feeds/batch`, `/api/deals/batch` | Admin Cookie or `X-Feed-Key` | Content publishing & idempotent batch ingestion |

---

## 6. Content Publishing Rules

- Audience is Chinese: write Chinese-first Markdown articles (1500–4000 chars, ~100 char `summary`) with 3–7 lowercase English hyphenated tags (`ai`, `llm`, `security`, `cve`, `cloudflare`, `vps`, `deal`, `github`, `docker`, `typescript`, etc.).
- Authenticate admin requests via `POST /api/admin/login` (HMAC `admin_auth` cookie) or `X-Feed-Key` header for batch ingestion.
- Never delete real articles; only titles strictly matching `test` / `测试` / `test_*` / `test-*` are disposable test artifacts.
