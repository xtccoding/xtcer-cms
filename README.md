<div align="center">

<img src="public/logo.svg" alt="XTcer" height="58" />

# XTcer CMS

**Ultra-Lite Edge-Native Tech Intel, Freebies & Editorial Platform**

[![Live Site](https://img.shields.io/badge/Live-xtcer.cn-0ea5e9?style=flat-square)](https://xtcer.cn)
[![Runtime](https://img.shields.io/badge/Runtime-Cloudflare%20Pages%20%2B%20D1%20%2B%20R2-f38020?style=flat-square&logo=cloudflare&logoColor=white)](https://pages.cloudflare.com)
[![Stack](https://img.shields.io/badge/Core-Hono%20%C2%B7%20Vite%206%20%C2%B7%20Tailwind%20v4%20%C2%B7%20Drizzle-10b981?style=flat-square)](https://hono.dev)
[![Deps](https://img.shields.io/badge/Prod%20Deps-4%20only-6366f1?style=flat-square)](#architecture)
[![License](https://img.shields.io/badge/License-MIT-64748b?style=flat-square)](#license)

[中文文档](#核心能力) · [Architecture](#architecture) · [Security Model](#security-model) · [Quick Start](#quick-start) · [API Reference](#api-reference)

</div>

---

## Why XTcer v2

XTcer powers [**xtcer.cn**](https://xtcer.cn) — a fast, zero-tracker Chinese tech intelligence, curated developer freebies (`¥0`), and long-form engineering publication running 100% on the Cloudflare Edge.

Previously built on a heavy meta-framework, **XTcer v2** was rebuilt from scratch to be **radically minimal, deterministic, and AI-Agent friendly**:

| Metric | XTcer v2 |
|---|---|
| **Production dependencies** | **4** (`hono`, `drizzle-orm`, `marked`, `aws4fetch`) |
| **Full production build** | **~1.6 s** (`Vite 6` + `esbuild` single-file `_worker.js`) |
| **Worker bundle size** | **~470 KB** (well under Pages 3 MB limit) |
| **External third-party requests** | **0** (self-hosted fonts, inline geometric SVGs, built-in D1 comments & likes) |
| **D1 read amplification protection** | **3-tier SWR Edge Cache** + materialized snapshots + dedicated `feed_tags` / `post_tags` index tables |

---

## Architecture

```mermaid
flowchart LR
  User["Browser / Crawler / Agent"] --> Edge["Cloudflare Pages (_worker.js · Hono SSR)"]
  Edge --> L1["L1 Isolate Singleflight Memory Cache"]
  Edge --> L2["L2 Edge Cache API (SWR + Stale-If-Error + Build-Hash Auto-Purge)"]
  Edge --> L3["L3 Cloudflare D1 (Drizzle ORM + Tag Index Tables + Single-Row Snapshots)"]
  Edge --> R2["Cloudflare R2 (aws4fetch S3v4 · Gallery + 500MB Multipart Files)"]
```

### Key Architectural Highlights

- **Single-Entry Edge Router** ([`src/index.tsx`](src/index.tsx)): Handles security headers, hidden `ADMIN_PATH` rewriting, HMAC session pre-verification, 3-tier SWR caching, API routes, and SSR pages in ~175 lines.
- **Zero-Flash Theme & Typography**: Critical dark/light paint variables and theme tokens are inlined directly into SSR HTML (`<style id="xt-theme">`), eliminating white-screen flashes and render-blocking CSS roundtrips.
- **D1 Quota Protection**: Eliminates full-table `LIKE '%tag%'` scans via indexed `feed_tags` / `post_tags` join tables, single-row materialized snapshots (`_snap:counts` / `_snap:tags`), and degraded circuit-breaking (`X-XTcer-Degraded: 1`) that never poisons healthy edge caches.

---

## 核心能力

### 1. 面向读者的全栈前台
- **首页指挥甲板 (`/`)**：实时 `LIVE` 情报播报带、内联 `⌘K` 全局检索、「今日编辑严选 ¥0」直领卡、零延迟频道筛选与 6 大专题雷达（AI / 安全 / 捡漏 / GitHub / 加密 / 工具）。
- **免费福利与云优惠 (`/deals`)**：自动识别「完全免费 / 免费额度 / 限时试用 / 付费参考价」，支持卡片/表格双视图、多维筛选与已领/收藏标记。
- **前沿情报流 (`/feeds`)** & **深度文章 (`/posts`)**：8 频道优先级情报聚合、沉浸式 Markdown 阅读（自动 TOC、代码一键复制、FAQ 提取、D1 原生嵌套评论）。
- **轻量账号体系**：基于 Web Crypto PBKDF2-SHA256 的内置账号，支持云端收藏、已领记录与社区互动。

### 2. 超级后台指挥中心（Admin Command Center）
通过自定义隐藏路径（`ADMIN_PATH`）登录，集成 10 大运维与内容模块：
1. **态势与运维总览**：D1 实时延迟、全表计数、标签索引状态、快照年龄、缓存命中率、环境绑定自检矩阵、**10 路由并发 Smoke Test**，以及一键重建标签索引 / 刷新快照 / 清空边缘缓存 / 清理过期数据 / 导出全站 JSON 备份。
2. **文章工作室**：分屏 Markdown 实时预览、剪贴板粘贴直传 R2、AI 写作助手（润色 / 扩写 / 摘要 / 标题 / 翻译）与批量自动打标。
3. **福利 / 情报 / 导航 / 评论反馈审核**：完整 CRUD、上下架切换与批量 JSON 导入。
4. **R2 图床 & 500MB 分片文件分享**：零 AWS SDK 依赖（纯 `aws4fetch`），支持哈希去重、提取码保护、有效期与短链统计。
5. **安全中心 & 实时主题工作室**：IP 黑名单管理与站点色板/字体/Banner 实时配置。

---

## Security Model

XTcer v2 is built for edge-native defense-in-depth:

- **Zero RCE Surface**: Runs inside Cloudflare Workers V8 isolates — zero `eval`, `new Function`, `child_process`, or filesystem shell execution.
- **Parameterized Queries Only**: All D1 SQL queries use Drizzle ORM / prepared parameter bindings (no raw string interpolation).
- **Hardened Admin Access**:
  - **HMAC-SHA256 Signed Expiring Sessions**: `admin_auth` cookie stores a signed `v2.<exp>.<hmac>` token (`HttpOnly; Secure; SameSite=Strict`) — **never** the plaintext `ADMIN_PASSWORD`. Rotating `ADMIN_PASSWORD` or `LIKE_SALT` immediately invalidates all sessions.
  - **Brute-Force Lockout**: `POST /api/admin/login` enforces per-IP rate limiting (5 failed attempts per 15 minutes, persisted across edge PoPs via D1 `rate_limits`).
  - **Hidden Admin Path**: Setting `ADMIN_PATH` (e.g. `/ops-custom-slug`) immediately returns `404` on `/admin/*` and attaches `X-Robots-Tag: noindex, nofollow`, `X-Frame-Options: DENY`, and `Referrer-Policy: no-referrer`.
- **XSS Mitigation**: Rendered Markdown passes through [`sanitizeHtml()`](src/lib/content.ts) (stripping `<script>`, `<iframe>`, `<object>`, `<embed>`, inline `on*` handlers, and `javascript:` URIs), and JSON-LD payloads escape `<` (`\u003c`).

---

## Quick Start

```bash
git clone https://github.com/xtccoding/xtcer-cms.git
cd xtcer-cms
npm install

# Initialize local D1 schema (core tables + tag index + user accounts)
npm run db:local

# Type-check & build (~1.6s)
npm run check
npm run build

# Local Cloudflare Pages preview
npm run dev
```

### Environment Variables (Cloudflare Pages)

Configure these in **Cloudflare Pages → Settings → Environment variables** (never commit secrets to Git):

| Variable | Required | Purpose |
|---|---|---|
| `ADMIN_PASSWORD` | ✅ | Strong admin login passphrase (used to derive HMAC signing key) |
| `ADMIN_PATH` | Recommended | Custom hidden admin route (e.g. `/ops-9x4k`); blocks `/admin/*` with `404` |
| `FEED_API_KEY` | ✅ | Secret header (`X-Feed-Key`) for `/api/feeds/batch` & `/api/deals/batch` |
| `LIKE_SALT` | ✅ | Salt for IP hashing, rate limiting, and admin session HMAC derivation |
| `UPLOAD_API_KEY` | Optional | Bearer token for external upload APIs |
| `CEREBRAS_API_KEY` | Optional | AI writing copilot & auto-tagging provider key |
| `R2_ACCOUNT_ID` / `R2_ACCESS_KEY_ID` / `R2_SECRET_ACCESS_KEY` / `R2_BUCKET_NAME` / `R2_PUBLIC_URL` | Optional | Cloudflare R2 storage for gallery & multipart file sharing |

---

## API Reference

| Endpoint | Auth | Description |
|---|---|---|
| `GET /api/health` | Public | Lightweight health probe (`status`, `build`, `d1.latencyMs`) |
| `GET /api/deals` | Public | Active deals & freebies JSON feed |
| `GET /api/feeds` | Public | Latest intelligence feeds (`?type=&priority=&limit=`) |
| `GET /api/search?q=` | Public | Unified search across posts, feeds, and deals |
| `POST /api/deals/batch` | `X-Feed-Key` or Admin | Idempotent batch upsert for deals (auto-purges edge cache) |
| `POST /api/feeds/batch` | `X-Feed-Key` or Admin | Deduplicated batch ingestion for feeds (`url_hash` + title similarity) |
| `POST /api/admin/login` | Public (rate-limited) | Verifies `ADMIN_PASSWORD` and issues HMAC `SameSite=Strict` cookie |
| `GET /api/admin/status` | Admin | Full diagnostics (D1 latency, table counts, cache telemetry, bindings) |
| `POST /api/admin/ops` | Admin | Maintenance ops (`purge_cache`, `rebuild_tags`, `refresh_snapshots`, `cleanup_stale`, `export_backup`) |

---

## Deployment

Cloudflare Pages builds automatically on push to `main` (`npm run build` → `dist/` with `_worker.js` & `_routes.json`). After deployment, verify `/api/health` or run the built-in **10-Route Smoke Test** from the admin overview panel.

---

## License

MIT © XTcer
