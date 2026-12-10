/**
 * 统一品牌标识组件（XT 几何菱镜标 + 排版字标）。
 * 使用唯一 id 前缀避免同页多实例（Header + Footer）SVG 渐变 ID 冲突。
 */
import type { FC } from 'hono/jsx'

export const BrandMark: FC<{ size?: number; uid?: string }> = ({ size = 28, uid = 'hdr' }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 64 64"
    fill="none"
    aria-hidden="true"
    class="xt-brand-svg shrink-0"
  >
    <defs>
      <linearGradient id={`xt-bg-${uid}`} x1="6" y1="4" x2="58" y2="60" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stop-color="#131b2e" />
        <stop offset="52%" stop-color="#090d18" />
        <stop offset="100%" stop-color="#05070e" />
      </linearGradient>
      <radialGradient
        id={`xt-ga-${uid}`}
        cx="0"
        cy="0"
        r="1"
        gradientUnits="userSpaceOnUse"
        gradientTransform="translate(50 12) rotate(135) scale(34)"
      >
        <stop offset="0%" stop-color="#22d3ee" stop-opacity="0.34" />
        <stop offset="55%" stop-color="#3b82f6" stop-opacity="0.1" />
        <stop offset="100%" stop-color="#3b82f6" stop-opacity="0" />
      </radialGradient>
      <linearGradient id={`xt-rim-${uid}`} x1="4" y1="4" x2="60" y2="60" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stop-color="#ffffff" stop-opacity="0.26" />
        <stop offset="45%" stop-color="#38bdf8" stop-opacity="0.38" />
        <stop offset="100%" stop-color="#818cf8" stop-opacity="0.16" />
      </linearGradient>
      <linearGradient id={`xt-cy-${uid}`} x1="12" y1="47" x2="36" y2="17" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stop-color="#2563eb" />
        <stop offset="55%" stop-color="#38bdf8" />
        <stop offset="100%" stop-color="#22d3ee" />
      </linearGradient>
      <linearGradient id={`xt-bar-${uid}`} x1="34" y1="20" x2="53" y2="20" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stop-color="#22d3ee" />
        <stop offset="55%" stop-color="#3b82f6" />
        <stop offset="100%" stop-color="#818cf8" />
      </linearGradient>
      <linearGradient id={`xt-wh-${uid}`} x1="24" y1="17" x2="24" y2="47" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stop-color="#ffffff" />
        <stop offset="100%" stop-color="#dbeafe" />
      </linearGradient>
      <clipPath id={`xt-cp-${uid}`}>
        <rect x="2" y="2" width="60" height="60" rx="15" />
      </clipPath>
    </defs>

    <g clip-path={`url(#xt-cp-${uid})`}>
      <rect x="2" y="2" width="60" height="60" rx="15" fill={`url(#xt-bg-${uid})`} />
      <rect x="2" y="2" width="60" height="60" rx="15" fill={`url(#xt-ga-${uid})`} />
    </g>
    <rect x="2.75" y="2.75" width="58.5" height="58.5" rx="14.25" stroke={`url(#xt-rim-${uid})`} stroke-width="1.5" />
    <polygon points="11.5,47 19,47 34.5,17 27,17" fill={`url(#xt-cy-${uid})`} />
    <polygon points="19.5,27.5 23.5,27.5 28.5,36.5 24.5,36.5" fill="#060913" fill-opacity="0.38" />
    <polygon points="11.5,17 19,17 34.5,47 27,47" fill={`url(#xt-wh-${uid})`} />
    <path
      d="M40.5 23.5H47.5V45.8C47.5 46.46 46.96 47 46.3 47H41.7C41.04 47 40.5 46.46 40.5 45.8V23.5Z"
      fill={`url(#xt-wh-${uid})`}
    />
    <path
      d="M37.6 17H51.3C51.96 17 52.5 17.54 52.5 18.2V22.3C52.5 22.96 51.96 23.5 51.3 23.5H34.25L37.6 17Z"
      fill={`url(#xt-bar-${uid})`}
    />
  </svg>
)

export const BrandLogo: FC<{ size?: number; uid?: string; suffix?: string }> = ({
  size = 28,
  uid = 'hdr',
  suffix,
}) => (
  <span class="inline-flex items-center gap-2.5">
    <BrandMark size={size} uid={uid} />
    <span class="inline-flex items-baseline gap-1.5">
      <span class="font-display font-bold tracking-[-0.035em] leading-none">
        XT<span style="font-weight:400;color:var(--text-secondary)">cer</span>
      </span>
      {suffix && (
        <span class="text-[11px] font-mono-xt font-semibold uppercase tracking-[0.12em] px-1.5 py-0.5 rounded bg-[var(--primary-soft)] text-[var(--primary)]">
          {suffix}
        </span>
      )}
    </span>
  </span>
)
