# XTcer v2

<p align="center">
  <img src="public/logo.svg" alt="XTcer Logo" height="56" />
</p>

> **技术探索者 · eXploring Tech** — 探索前沿，洞见未来。

极简、极致轻量、Agent 友好的全栈边缘内容与情报平台：**Hono Edge SSR + Vite 6 + Tailwind CSS v4 + Drizzle ORM + Cloudflare Pages / D1 / R2**。零外部请求，三层边缘缓存，内置全栈运维指挥中心。

```text
Live     https://xtcer.cn
Stack    Hono · Vite 6 · Tailwind v4 · Drizzle ORM · Cloudflare D1 & R2 · Pages Advanced Mode
Runtime  仅 4 个生产依赖（hono / drizzle-orm / marked / aws4fetch）
Build    全量构建 ~1.6s · Worker 体积 ~460 KB（远低于 Pages 3 MB 上限）
```

---

## 核心特性

### 1. 极致轻量 & Agent 友好架构
- **告别重型元框架**：移除 Astro 及 380+ 传递依赖，单入口 [src/index.tsx](src/index.tsx) 统一承载安全头、隐藏后台路径、三层边缘缓存与全站路由。
- **三层防打爆缓存**：
  - **L1**：Isolate 内存 Singleflight 缓存（合并并发回源）
  - **L2**：Cloudflare Edge `caches.default`（真 **Stale-While-Revalidate** + **Stale-If-Error** + 新部署 `X-XTcer-Build` 自动无感失效 + 降级 15s 熔断不覆盖健康副本）
  - **L3**：D1 单行物化快照（`_snap:counts` / `_snap:tags`）+ `feed_tags` / `post_tags` 独立标签索引表，彻底消灭全表 `LIKE` 扫描。
- **零外部请求**：`@fontsource` 自托管字体、内联几何 SVG 图标与品牌标、D1 自建评论与点赞，零广告与第三方追踪脚本。

### 2. 全新视觉系统 & 首页指挥甲板
- **全新几何菱镜品牌标**：同步交付 `favicon.svg`、`favicon.ico`、`apple-touch-icon.png`、`logo.svg`、`og-image.svg` 与可复用 `<BrandLogo />`。
- **Precision Editorial UI**：深邃黑曜石暗色 + 瓷白亮色双主题、实时 `LIVE` 情报播报带、首屏内联 `⌘K` 全局检索与热搜直达、「今日编辑严选 ¥0」直领卡 + 同场热门直达、零延迟客户端内联筛选标签、热门标签云与 6 大垂直专题雷达。

### 3. 超级后台指挥中心（Admin Command Center）
登录 `/admin`（或隐藏 `ADMIN_PATH`）即可一站式掌控站点全生命周期：
1. **态势与运维总览**：D1 实时延迟、14 张核心表实时行数、标签索引就绪度、物化快照年龄、边缘/内存缓存命中率、环境绑定自检矩阵、**一键全站路由 Smoke Test**，以及一键运维（重建/回填标签索引、刷新物化快照、清空边缘缓存、清理过期会话与限流记录、导出全站 JSON 备份）。
2. **文章工作室**：分屏实时 Markdown 编辑器、R2 剪贴板粘贴传图、AI 写作助手（润色/扩写/摘要/标题/中英互译）与 AI 批量自动打标。
3. **免费福利与优惠管理**：筛选、上下架切换、编辑新增、批量 JSON 导入。
4. **前沿情报流管理**：8 频道/优先级管理、快捷发布与批量推送。
5. **评论审核与用户反馈中心**：评论显隐/删除、用户反馈已处理标记与清理。
6. **开发者导航管理**：分组排序增删改。
7. **R2 图床 & 500MB 分片文件分享中心**：基于轻量 `aws4fetch` S3 签名，支持哈希去重、密码保护、过期时间与短链统计。
8. **安全与 IP 黑名单** + **外观与实时主题令牌工作室**（即时预览主色/强调色/字体缩放/首页 Banner）。

---

## 快速开始

```bash
git clone https://github.com/xtccoding/xtcer-cms.git
cd xtcer-cms
npm install

# 初始化本地 D1（主表 + 标签索引 + 用户体系）
npm run db:local

# 类型检查 & 构建（~1.6s）
npm run check
npm run build

# 启动本地 Cloudflare Pages 边缘预览
npm run dev
```

---

## 环境变量（Cloudflare Pages）

| 变量 | 必填 | 用途 |
|---|---|---|
| `ADMIN_PASSWORD` | ✅ | 后台管理登录口令 |
| `ADMIN_PATH` | ❌ | 自定义隐藏后台路径（如 `/ops-x9k2`），配置后 `/admin` 直接返回 404 |
| `FEED_API_KEY` | ✅ | 外部采集/推送鉴权头（`X-Feed-Key`） |
| `LIKE_SALT` | ✅ | 点赞/评论/反馈 IP 哈希盐 |
| `UPLOAD_API_KEY` | ❌ | 外部文件上传 Bearer Token |
| `CEREBRAS_API_KEY` | ❌ | 后台 AI 写作与自动打标模型密钥 |
| `R2_ACCOUNT_ID` / `R2_ACCESS_KEY_ID` / `R2_SECRET_ACCESS_KEY` / `R2_BUCKET_NAME` / `R2_PUBLIC_URL` | ❌ | Cloudflare R2 图床与大文件分享存储 |

---

## 部署

推送到主分支后 Cloudflare Pages 自动执行 `npm run build` 并发布 `dist/`（含 `dist/_worker.js` 与自动生成的 `dist/_routes.json`）：

```bash
git push local main && git push origin main
```

部署完成后可访问 `/api/health` 快速探活，或在后台 **态势与运维** 面板一键运行全站 Smoke Test。

---

## License

MIT
