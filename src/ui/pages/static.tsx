/**
 * 静态说明页 (/about, /contact, /privacy, /tos) 与 R2 文件分享页 (/s/:slug)。
 * 文案已全面对齐真实架构（Hono Edge + Cloudflare Pages + D1 + R2 + 零第三方广告/追踪）。
 */
import type { FC } from 'hono/jsx'
import { Document, SiteShell } from '../Layout'
import type { FileRow } from '../../lib/schema'
import { SITE_URL } from '../../lib/content'

export const AboutPage: FC = () => {
  const schema = {
    '@context': 'https://schema.org',
    '@type': 'AboutPage',
    name: '关于 XTcer - 技术探索者',
    url: `${SITE_URL}/about`,
  }

  return (
    <SiteShell
      active="none"
      title="关于 XTcer - 技术探索者"
      description="XTcer 专注前沿技术洞察：AI 情报、安全漏洞预警、云服务免费资源与原创技术深度文章。"
      canonicalPath="/about"
      schema={schema}
    >
      <div class="container-xt py-10 pb-16 max-w-4xl space-y-8">
        <header class="pb-7 border-b border-[var(--border)]">
          <span class="tone-pill tone-blue mb-3">ABOUT XTCER</span>
          <h1 class="font-display text-3xl sm:text-4xl font-bold tracking-tight mb-3">
            XTcer = eXploring Tech + er（技术探索者）
          </h1>
          <p class="text-base text-[var(--text-secondary)] leading-relaxed">
            站在技术前沿，持续追踪 AI 模型、安全漏洞、开源生态与云服务免费资源，为你剔除噪音、沉淀真正有价值的工程信息。
          </p>
        </header>

        <section class="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div class="xt-card p-5">
            <h2 class="font-display text-base font-bold mb-1.5">AI 前沿情报</h2>
            <p class="text-sm text-[var(--text-secondary)]">持续追踪模型发布、开源框架、工程基准与可落地 AI 工作流。</p>
          </div>
          <div class="xt-card p-5">
            <h2 class="font-display text-base font-bold mb-1.5">安全漏洞预警</h2>
            <p class="text-sm text-[var(--text-secondary)]">第一时间汇总高危 CVE、利用链解析与基础设施防护建议。</p>
          </div>
          <div class="xt-card p-5">
            <h2 class="font-display text-base font-bold mb-1.5">开发者免费资源</h2>
            <p class="text-sm text-[var(--text-secondary)]">按「完全免费 → 免费额度 → 限时试用」整理云厂商与 AI Token 福利。</p>
          </div>
          <div class="xt-card p-5">
            <h2 class="font-display text-base font-bold mb-1.5">原创技术深度</h2>
            <p class="text-sm text-[var(--text-secondary)]">聚焦边缘计算、架构演进、实战排障与高性价比工程方案。</p>
          </div>
        </section>

        <section class="xt-card p-6">
          <h2 class="font-display text-lg font-bold mb-3">新一代极简边缘架构（v2）</h2>
          <p class="text-sm text-[var(--text-secondary)] mb-4 leading-relaxed">
            XTcer 全面采用零第三方请求设计：无外部字体 CDN、无商业广告、无第三方评论或追踪脚本。
          </p>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
            <div class="p-3.5 rounded-[var(--radius-sm)] bg-[var(--bg-subtle)] border border-[var(--border)]">
              <div class="font-semibold text-[var(--primary)]">Hono Edge SSR</div>
              <div class="text-xs text-[var(--text-secondary)] mt-1">原生运行于 Cloudflare Pages Worker，体积 &lt; 250KB，毫秒级冷启动</div>
            </div>
            <div class="p-3.5 rounded-[var(--radius-sm)] bg-[var(--bg-subtle)] border border-[var(--border)]">
              <div class="font-semibold text-[var(--primary)]">Cloudflare D1 + 索引与快照</div>
              <div class="text-xs text-[var(--text-secondary)] mt-1">SQLite 边缘库 + 标签关联索引 + 单行物化快照 + 真 SWR 边缘缓存</div>
            </div>
            <div class="p-3.5 rounded-[var(--radius-sm)] bg-[var(--bg-subtle)] border border-[var(--border)]">
              <div class="font-semibold text-[var(--primary)]">Cloudflare R2 + aws4fetch</div>
              <div class="text-xs text-[var(--text-secondary)] mt-1">哈希去重图床 + 500MB 分片文件分享，轻量签名零重型 SDK</div>
            </div>
            <div class="p-3.5 rounded-[var(--radius-sm)] bg-[var(--bg-subtle)] border border-[var(--border)]">
              <div class="font-semibold text-[var(--primary)]">自托管字体与内联图标</div>
              <div class="text-xs text-[var(--text-secondary)] mt-1">Inter / Space Grotesk 拉丁子集随站分发，CJK 走系统字体零等待</div>
            </div>
          </div>
        </section>

        <section class="xt-card p-6 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 class="font-display text-lg font-bold">想交流或投递优质线索？</h2>
            <p class="text-sm text-[var(--text-secondary)] mt-1">欢迎随时通过邮件或社交媒体与我们联系。</p>
          </div>
          <div class="flex gap-2">
            <a href="/contact" class="xt-btn xt-btn-primary">联系我们</a>
            <a href="/authors/xtcer" class="xt-btn">作者主页</a>
          </div>
        </section>
      </div>
    </SiteShell>
  )
}

export const ContactPage: FC = () => (
  <SiteShell active="none" title="联系我们 - XTcer" description="与 XTcer 团队取得联系：邮箱、GitHub 与 X / Twitter。" canonicalPath="/contact">
    <div class="container-xt py-10 pb-16 max-w-3xl space-y-8">
      <header>
        <span class="tone-pill tone-blue mb-3">CONTACT</span>
        <h1 class="font-display text-3xl font-bold tracking-tight mb-2">联系我们</h1>
        <p class="text-sm text-[var(--text-secondary)]">如有勘误、资源投稿、合作或技术交流，欢迎通过以下渠道联系。</p>
      </header>

      <div class="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <a href="mailto:xtccer@gmail.com" class="xt-card xt-card-lift p-5">
          <div class="text-xs font-mono-xt text-[var(--primary)] mb-2">EMAIL</div>
          <div class="font-semibold text-sm mb-1">电子邮件</div>
          <div class="text-xs text-[var(--text-secondary)]">xtccer@gmail.com</div>
        </a>
        <a href="https://twitter.com/xt_cer" target="_blank" rel="noopener" class="xt-card xt-card-lift p-5">
          <div class="text-xs font-mono-xt text-[var(--primary)] mb-2">X / TWITTER</div>
          <div class="font-semibold text-sm mb-1">社交媒体</div>
          <div class="text-xs text-[var(--text-secondary)]">@xt_cer</div>
        </a>
        <a href="https://github.com/xtccoding" target="_blank" rel="noopener" class="xt-card xt-card-lift p-5">
          <div class="text-xs font-mono-xt text-[var(--primary)] mb-2">GITHUB</div>
          <div class="font-semibold text-sm mb-1">开源项目</div>
          <div class="text-xs text-[var(--text-secondary)]">github.com/xtccoding</div>
        </a>
      </div>

      {/* Private Zero-XSS Feedback & Two-Way Ticket Box */}
      <section class="xt-card p-6 space-y-4">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 class="font-display text-lg font-bold">私密反馈与站长直通车</h2>
            <p class="text-xs text-[var(--text-secondary)] mt-0.5">
              纯文本双向工单：不设公开聊天/留言面板，无 HTML 富文本解析，从根源避免 XSS 风险。
            </p>
          </div>
          <span class="tone-pill tone-green">纯文本私密通道</span>
        </div>

        <form id="contact-fb-form" class="space-y-3">
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label for="contact-fb-cat" class="block text-xs font-medium text-[var(--text-secondary)] mb-1">主题分类</label>
              <select id="contact-fb-cat" class="xt-select">
                <option value="contact">私信交流 / 合作</option>
                <option value="broken_deal">失效福利报告</option>
                <option value="bug">站点 Bug 反馈</option>
                <option value="suggestion">功能建议</option>
                <option value="request">求免费资源 / 投稿</option>
                <option value="general">其他</option>
              </select>
            </div>
            <div>
              <label for="contact-fb-contact" class="block text-xs font-medium text-[var(--text-secondary)] mb-1">联系方式（选填）</label>
              <input id="contact-fb-contact" class="xt-input" maxlength={128} placeholder="邮箱 / Telegram / GitHub（可留空，凭查询码收回复）" autocomplete="off" />
            </div>
          </div>

          <div>
            <label for="contact-fb-msg" class="block text-xs font-medium text-[var(--text-secondary)] mb-1">消息正文（纯文本，最多 500 字）</label>
            <textarea id="contact-fb-msg" class="xt-textarea" rows={4} maxlength={500} placeholder="写下你想反馈或沟通的内容…" required />
          </div>

          <div class="flex flex-wrap items-center gap-3">
            <button type="submit" id="contact-fb-submit" class="xt-btn xt-btn-primary">发送私密消息</button>
            <button type="button" class="xt-btn" data-open-fb-lookup>已有查询码？查看站长回复 →</button>
            <span id="contact-fb-status" class="text-xs text-[var(--text-muted)]" role="status" aria-live="polite" />
          </div>
        </form>

        <div id="contact-fb-receipt" class="hidden p-3.5 rounded-[var(--radius-sm)] border border-[var(--green-border)] bg-[var(--green-soft)] flex flex-wrap items-center gap-2 text-xs">
          <span class="font-semibold text-[var(--green-text)]">已发送！私密查询码：</span>
          <code id="contact-receipt-code" class="font-mono-xt font-bold px-2 py-0.5 rounded bg-[var(--surface)] border border-[var(--border)] select-all" />
          <button type="button" id="contact-open-thread" class="xt-btn xt-btn-xs xt-btn-primary ml-auto">查看对话</button>
        </div>
      </section>

      <section class="xt-card p-6 space-y-4">
        <h2 class="font-display text-lg font-bold">常见问题</h2>
        <div>
          <h3 class="text-sm font-semibold mb-1">本站收费或投放广告吗？</h3>
          <p class="text-sm text-[var(--text-secondary)]">完全免费阅读，且坚持零第三方商业广告与零跨站追踪脚本。</p>
        </div>
        <div>
          <h3 class="text-sm font-semibold mb-1">发现免费福利失效或想私信交流怎么办？</h3>
          <p class="text-sm text-[var(--text-secondary)]">在全站任意页面右下角点击「反馈」，或使用上方私密通道提交。系统会生成专属查询码用于查看站长回复（登录后也会自动同步到 <a href="/account" class="text-[var(--primary)] hover:underline">个人中心</a>）。</p>
        </div>
      </section>
    </div>
  </SiteShell>
)

export const PrivacyPage: FC = () => (
  <SiteShell active="none" title="隐私政策 - XTcer" description="XTcer 隐私政策：极简最小化数据原则、零广告追踪。" canonicalPath="/privacy">
    <div class="container-xt py-10 pb-16 max-w-3xl">
      <header class="mb-8 pb-5 border-b border-[var(--border)]">
        <h1 class="font-display text-3xl font-bold mb-2">隐私政策</h1>
        <p class="text-xs font-mono-xt text-[var(--text-muted)]">最后更新：2026-12-11</p>
      </header>
      <div class="xt-prose">
        <h2>1. 最小化收集原则</h2>
        <p>XTcer 坚持隐私友好与零第三方追踪脚本原则。普通浏览不要求注册，不加载任何第三方广告或跨站追踪器。</p>
        <h2>2. 账号与安全</h2>
        <p>注册本站账号仅需自定义用户名与密码，不收集邮箱或手机号。密码使用 PBKDF2-SHA256 加盐不可逆摘要保存，会话令牌通过 HttpOnly Cookie 存储。</p>
        <h2>3. 互动与防滥用</h2>
        <p>点赞、评论与反馈功能为了限流和防刷，仅对来源 IP 计算加盐 SHA-256 单向哈希，数据库不保存明文访客 IP。</p>
        <h2>4. 站点统计</h2>
        <p>站点基础流量统计使用 Cloudflare 边缘侧无 Cookie 聚合统计，不追踪个人身份。</p>
        <h2>5. 联系方式</h2>
        <p>如对隐私政策有任何疑问，请发邮件至 <a href="mailto:xtccer@gmail.com">xtccer@gmail.com</a>。</p>
      </div>
    </div>
  </SiteShell>
)

export const TosPage: FC = () => (
  <SiteShell active="none" title="服务条款 - XTcer" description="XTcer 使用条款与免责声明。" canonicalPath="/tos">
    <div class="container-xt py-10 pb-16 max-w-3xl">
      <header class="mb-8 pb-5 border-b border-[var(--border)]">
        <h1 class="font-display text-3xl font-bold mb-2">服务条款</h1>
        <p class="text-xs font-mono-xt text-[var(--text-muted)]">最后更新：2026-12-11</p>
      </header>
      <div class="xt-prose">
        <h2>1. 服务内容</h2>
        <p>XTcer 提供技术资讯、云服务免费资源索引与原创技术文章。访问与使用本站即表示您同意本条款。</p>
        <h2>2. 合理使用</h2>
        <p>请勿发表违法、侵权或恶意骚扰内容，请勿使用高频自动化工具恶意刷取站点接口或破坏服务可用性。</p>
        <h2>3. 第三方资源与免责声明</h2>
        <p>本站整理的云服务免费额度、促销信息与外部情报均来源于公开渠道，政策与价格以各厂商官网最终说明为准；安全漏洞分析仅供防御与研究参考。</p>
        <h2>4. 联系我们</h2>
        <p>如有版权或内容处理需求，请通过 <a href="/contact">联系我们</a> 页面与我们取得联系。</p>
      </div>
    </div>
  </SiteShell>
)

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`
}

export const ShareFilePage: FC<{ file: FileRow }> = ({ file }) => {
  const needsPassword = !!file.password
  const isImage = file.content_type?.startsWith('image/')
  const isVideo = file.content_type?.startsWith('video/')
  const isAudio = file.content_type?.startsWith('audio/')
  const isPdf = file.content_type === 'application/pdf'

  return (
    <Document title={`${file.filename} - XTcer 文件分享`} noIndex={true} script="app">
      <div class="min-h-screen flex flex-col items-center justify-center p-4">
        <div
          class="xt-card w-full max-w-xl p-6 sm:p-8"
          id="share-card"
          data-share-slug={file.share_slug}
          data-share-name={file.filename}
        >
          <div class="flex items-center justify-between gap-2 mb-5">
            <a href="/" class="xt-brand text-sm">
              <span class="xt-brand-mark" aria-hidden="true">XT</span>
              <span>XTcer Share</span>
            </a>
            <span class="tone-pill tone-muted font-mono-xt">
              {formatBytes(file.size || 0)} · {file.downloads || 0} 次下载
            </span>
          </div>

          {needsPassword ? (
            <div id="share-gate" class="space-y-4">
              <div>
                <h1 class="font-display text-xl font-bold break-all">{file.filename}</h1>
                <p class="text-xs text-[var(--text-muted)] mt-1">此分享已启用访问密码保护</p>
              </div>
              <div class="flex gap-2">
                <input type="password" id="share-pw" class="xt-input flex-1" placeholder="输入访问密码" />
                <button type="button" id="share-verify-btn" class="xt-btn xt-btn-primary">解锁下载</button>
              </div>
              <p id="share-err" class="text-xs text-[var(--red-text)] hidden">密码错误</p>
            </div>
          ) : (
            <div class="space-y-5">
              <h1 class="font-display text-xl font-bold break-all">{file.filename}</h1>
              {isImage && (
                <div class="rounded-[var(--radius-sm)] overflow-hidden border border-[var(--border)] bg-[var(--bg-subtle)]">
                  <img src={file.url} alt={file.filename} class="max-h-[420px] mx-auto object-contain" />
                </div>
              )}
              {isVideo && <video src={file.url} controls preload="metadata" class="w-full rounded-[var(--radius-sm)] border border-[var(--border)]" />}
              {isAudio && <audio src={file.url} controls preload="metadata" class="w-full" />}
              {isPdf && <iframe src={file.url} title={file.filename} class="w-full h-[460px] rounded-[var(--radius-sm)] border border-[var(--border)]" />}
              <a
                href={file.url}
                download={file.filename}
                id="share-download-btn"
                class="xt-btn xt-btn-primary w-full"
              >
                下载文件 ({formatBytes(file.size || 0)})
              </a>
            </div>
          )}
        </div>
      </div>
    </Document>
  )
}
