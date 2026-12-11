/**
 * 站点主题令牌（可在后台「外观」实时调整，写入 site_settings.key = 'theme'）。
 */
export interface SiteTheme {
  primary: string
  accent: string
  radius: number
  fontScale: number
}

export const THEME_DEFAULTS: SiteTheme = {
  primary: '#2f8cff',
  accent: '#8b5cf6',
  radius: 12,
  fontScale: 1,
}

const HEX = /^#[0-9a-fA-F]{6}$/
const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n))

export function normalizeTheme(raw: unknown): SiteTheme {
  const t = (raw && typeof raw === 'object' ? raw : {}) as Partial<SiteTheme>
  return {
    primary: typeof t.primary === 'string' && HEX.test(t.primary) ? t.primary.toLowerCase() : THEME_DEFAULTS.primary,
    accent: typeof t.accent === 'string' && HEX.test(t.accent) ? t.accent.toLowerCase() : THEME_DEFAULTS.accent,
    radius: Number.isFinite(Number(t.radius)) ? clamp(Number(t.radius), 0, 28) : THEME_DEFAULTS.radius,
    fontScale: Number.isFinite(Number(t.fontScale)) ? clamp(Number(t.fontScale), 0.85, 1.25) : THEME_DEFAULTS.fontScale,
  }
}

function shade(hex: string, percent: number): string {
  const n = parseInt(hex.slice(1), 16)
  const f = 1 - percent / 100
  const c = (v: number) => Math.max(0, Math.min(255, Math.round(v * f)))
  const r = c((n >> 16) & 255)
  const g = c((n >> 8) & 255)
  const b = c(n & 255)
  return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, '0')}`
}

export function themeCss(theme: SiteTheme): string {
  const r = theme.radius
  const vars = [
    `--primary:${theme.primary}`,
    `--primary-hover:${shade(theme.primary, 14)}`,
    `--accent:${theme.accent}`,
    `--radius:${r}px`,
    `--radius-sm:${Math.max(4, r - 4)}px`,
    `--radius-lg:${r + 6}px`,
    `--font-scale:${theme.fontScale}`,
  ].join(';')
  return `html:root,html:root.light{${vars}}`
}

let cachedThemeCss = themeCss(THEME_DEFAULTS)
let cachedThemeExpiresAt = 0

export function getLatestThemeCss(): string {
  return cachedThemeCss
}

export function setLatestThemeCss(css: string, ttlMs = 120_000): void {
  cachedThemeCss = css
  cachedThemeExpiresAt = Date.now() + ttlMs
}

export async function warmThemeCss(loadRaw: () => Promise<unknown>): Promise<string> {
  if (Date.now() < cachedThemeExpiresAt) return cachedThemeCss
  try {
    const raw = await loadRaw()
    setLatestThemeCss(themeCss(normalizeTheme(raw)))
  } catch {
    // 保持当前可用主题，避免 D1 抖动时闪烁或阻塞首屏
    cachedThemeExpiresAt = Date.now() + 30_000
  }
  return cachedThemeCss
}
