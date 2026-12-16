/**
 * D1（SQLite）数据库结构定义 —— Drizzle ORM（唯一 Schema 真源）。
 * 与 database/d1-schema.sql、database/accounts.sql、database/tag-index.sql 一一对应。
 */
import { sqliteTable, text, integer, real, index, uniqueIndex, primaryKey } from 'drizzle-orm/sqlite-core'

export const posts = sqliteTable(
  'posts',
  {
    id: text('id').primaryKey().$defaultFn(() => crypto.randomUUID()),
    title: text('title').notNull(),
    summary: text('summary'),
    content: text('content'),
    tags: text('tags').notNull().default('[]'),
    views: integer('views').notNull().default(0),
    author: text('author').default('XTcer'),
    created_at: text('created_at').notNull().$defaultFn(() => new Date().toISOString()),
    updated_at: text('updated_at').notNull().$defaultFn(() => new Date().toISOString()),
  },
  (t) => [
    index('idx_posts_created').on(t.created_at),
    index('idx_posts_author').on(t.author),
  ],
)

export const links = sqliteTable(
  'links',
  {
    id: text('id').primaryKey().$defaultFn(() => crypto.randomUUID()),
    title: text('title').notNull(),
    url: text('url').notNull(),
    description: text('description'),
    icon: text('icon'),
    category: text('category').default('默认'),
    sort_order: integer('sort_order').notNull().default(0),
    created_at: text('created_at').notNull().$defaultFn(() => new Date().toISOString()),
  },
  (t) => [index('idx_links_sort').on(t.sort_order)],
)

export const blacklist = sqliteTable('blacklist', {
  id: text('id').primaryKey().$defaultFn(() => crypto.randomUUID()),
  ip: text('ip').notNull().unique(),
  reason: text('reason'),
  created_at: text('created_at').notNull().$defaultFn(() => new Date().toISOString()),
})

export const deals = sqliteTable(
  'deals',
  {
    id: text('id').primaryKey().$defaultFn(() => crypto.randomUUID()),
    provider: text('provider').notNull(),
    product: text('product').notNull(),
    price: text('price').notNull(),
    price_usd: real('price_usd'),
    price_cny: real('price_cny'),
    config: text('config'),
    bandwidth: text('bandwidth'),
    type: text('type').default('promotion'),
    target: text('target').default('all_user'),
    renewal_price: text('renewal_price'),
    url: text('url'),
    notes: text('notes'),
    category: text('category').notNull(),
    region: text('region').default('global'),
    expiry: text('expiry'),
    is_active: integer('is_active').notNull().default(1),
    created_at: text('created_at').notNull().$defaultFn(() => new Date().toISOString()),
    updated_at: text('updated_at').notNull().$defaultFn(() => new Date().toISOString()),
  },
  (t) => [
    uniqueIndex('deals_provider_product_unique').on(t.provider, t.product),
    index('idx_deals_category').on(t.category),
    index('idx_deals_is_active').on(t.is_active),
    index('idx_deals_price_cny').on(t.price_cny),
  ],
)

export const feeds = sqliteTable(
  'feeds',
  {
    id: text('id').primaryKey().$defaultFn(() => crypto.randomUUID()),
    feed_type: text('feed_type').notNull(),
    title: text('title').notNull(),
    url: text('url'),
    normalized_url: text('normalized_url'),
    source: text('source'),
    summary: text('summary'),
    tags: text('tags'),
    priority: text('priority').default('normal'),
    metadata: text('metadata'),
    url_hash: text('url_hash'),
    published_at: text('published_at'),
    created_at: text('created_at').notNull().$defaultFn(() => new Date().toISOString()),
    updated_at: text('updated_at').notNull().$defaultFn(() => new Date().toISOString()),
  },
  (t) => [
    uniqueIndex('feeds_type_title_unique').on(t.feed_type, t.title),
    index('idx_feeds_type').on(t.feed_type),
    index('idx_feeds_published').on(t.published_at),
    index('idx_feeds_priority').on(t.priority),
    index('idx_feeds_url_hash').on(t.url_hash),
    index('idx_feeds_created').on(t.created_at),
  ],
)

export const feedTags = sqliteTable(
  'feed_tags',
  {
    feed_id: text('feed_id').notNull(),
    tag_key: text('tag_key').notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.feed_id, t.tag_key] }),
    index('idx_feed_tags_tag').on(t.tag_key),
  ],
)

export const postTagsIndex = sqliteTable(
  'post_tags',
  {
    post_id: text('post_id').notNull(),
    tag_key: text('tag_key').notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.post_id, t.tag_key] }),
    index('idx_post_tags_tag').on(t.tag_key),
  ],
)

export const assets = sqliteTable(
  'assets',
  {
    id: text('id').primaryKey().$defaultFn(() => crypto.randomUUID()),
    key: text('key').notNull().unique(),
    url: text('url').notNull(),
    thumbnail_url: text('thumbnail_url'),
    filename: text('filename'),
    content_type: text('content_type'),
    size: integer('size'),
    content_hash: text('content_hash'),
    tags: text('tags').notNull().default('[]'),
    created_at: text('created_at').notNull().$defaultFn(() => new Date().toISOString()),
  },
  (t) => [
    index('idx_assets_hash').on(t.content_hash),
    index('idx_assets_created').on(t.created_at),
  ],
)

export const files = sqliteTable(
  'files',
  {
    id: text('id').primaryKey().$defaultFn(() => crypto.randomUUID()),
    key: text('key').notNull(),
    url: text('url').notNull(),
    filename: text('filename').notNull(),
    content_type: text('content_type'),
    size: integer('size'),
    share_slug: text('share_slug').notNull().unique(),
    password: text('password'),
    downloads: integer('downloads').notNull().default(0),
    expires_at: text('expires_at'),
    created_at: text('created_at').notNull().$defaultFn(() => new Date().toISOString()),
  },
  (t) => [index('idx_files_share_slug').on(t.share_slug)],
)

export const dealLikes = sqliteTable(
  'deal_likes',
  {
    id: text('id').primaryKey().$defaultFn(() => crypto.randomUUID()),
    target: text('target').notNull(),
    ip_hash: text('ip_hash').notNull(),
    created_at: text('created_at').notNull().$defaultFn(() => new Date().toISOString()),
  },
  (t) => [
    uniqueIndex('deal_likes_target_ip_unique').on(t.target, t.ip_hash),
    index('idx_deal_likes_target').on(t.target),
  ],
)

export const feedback = sqliteTable(
  'feedback',
  {
    id: text('id').primaryKey().$defaultFn(() => crypto.randomUUID()),
    message: text('message').notNull(),
    contact: text('contact'),
    ip_hash: text('ip_hash'),
    path: text('path'),
    category: text('category').notNull().default('general'),
    ticket_code: text('ticket_code'),
    user_id: text('user_id'),
    status: text('status').notNull().default('open'),
    handled: integer('handled').notNull().default(0),
    created_at: text('created_at').notNull().$defaultFn(() => new Date().toISOString()),
    updated_at: text('updated_at'),
  },
  (t) => [
    index('idx_feedback_created_at').on(t.created_at),
    uniqueIndex('idx_feedback_ticket_code').on(t.ticket_code),
    index('idx_feedback_user_id').on(t.user_id),
  ],
)

export const feedbackMessages = sqliteTable(
  'feedback_messages',
  {
    id: text('id').primaryKey().$defaultFn(() => crypto.randomUUID()),
    feedback_id: text('feedback_id').notNull(),
    sender: text('sender').notNull(),
    body: text('body').notNull(),
    created_at: text('created_at').notNull().$defaultFn(() => new Date().toISOString()),
  },
  (t) => [index('idx_fb_msg_feedback').on(t.feedback_id, t.created_at)],
)

export const clickTargets = sqliteTable(
  'click_targets',
  {
    day: text('day').notNull(),
    path: text('path').notNull(),
    target_key: text('target_key').notNull(),
    target_kind: text('target_kind').notNull().default('link'),
    label: text('label').notNull().default(''),
    href: text('href'),
    clicks: integer('clicks').notNull().default(0),
    updated_at: text('updated_at').notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.day, t.path, t.target_key] }),
    index('idx_click_targets_path_day').on(t.path, t.day),
    index('idx_click_targets_day').on(t.day),
  ],
)

export const clickGrid = sqliteTable(
  'click_grid',
  {
    day: text('day').notNull(),
    path: text('path').notNull(),
    gx: integer('gx').notNull(),
    gy: integer('gy').notNull(),
    clicks: integer('clicks').notNull().default(0),
  },
  (t) => [
    primaryKey({ columns: [t.day, t.path, t.gx, t.gy] }),
    index('idx_click_grid_path_day').on(t.path, t.day),
    index('idx_click_grid_day').on(t.day),
  ],
)

export const comments = sqliteTable(
  'comments',
  {
    id: text('id').primaryKey().$defaultFn(() => crypto.randomUUID()),
    post_id: text('post_id').notNull(),
    parent_id: text('parent_id'),
    author: text('author').notNull(),
    content: text('content').notNull(),
    ip_hash: text('ip_hash').notNull(),
    status: text('status').notNull().default('visible'),
    created_at: text('created_at').notNull().$defaultFn(() => new Date().toISOString()),
  },
  (t) => [
    index('idx_comments_post').on(t.post_id, t.created_at),
    index('idx_comments_status').on(t.status),
    index('idx_comments_parent').on(t.parent_id),
  ],
)

export const siteSettings = sqliteTable(
  'site_settings',
  {
    id: text('id').primaryKey().$defaultFn(() => crypto.randomUUID()),
    key: text('key').notNull().unique(),
    value: text('value').notNull(),
    created_at: text('created_at').notNull().$defaultFn(() => new Date().toISOString()),
    updated_at: text('updated_at').notNull().$defaultFn(() => new Date().toISOString()),
  },
  (t) => [index('idx_site_settings_key').on(t.key)],
)

export const users = sqliteTable('users', {
  id: text('id').primaryKey(),
  username: text('username').notNull(),
  username_lower: text('username_lower').notNull().unique(),
  password_hash: text('password_hash').notNull(),
  password_salt: text('password_salt').notNull(),
  points: integer('points').notNull().default(0),
  streak: integer('streak').notNull().default(0),
  last_checkin: text('last_checkin'),
  created_at: text('created_at').notNull(),
})

export const userSessions = sqliteTable(
  'user_sessions',
  {
    token_hash: text('token_hash').primaryKey(),
    user_id: text('user_id').notNull(),
    created_at: text('created_at').notNull(),
    expires_at: text('expires_at').notNull(),
  },
  (t) => [index('idx_user_sessions_user').on(t.user_id)],
)

export const userCheckins = sqliteTable(
  'user_checkins',
  {
    user_id: text('user_id').notNull(),
    day: text('day').notNull(),
    points: integer('points').notNull(),
    streak: integer('streak').notNull(),
    created_at: text('created_at').notNull(),
  },
  (t) => [uniqueIndex('user_checkins_user_day_unique').on(t.user_id, t.day)],
)

export const userFavorites = sqliteTable(
  'user_favorites',
  {
    user_id: text('user_id').notNull(),
    deal_id: text('deal_id').notNull(),
    created_at: text('created_at').notNull(),
  },
  (t) => [
    uniqueIndex('user_favorites_user_deal_unique').on(t.user_id, t.deal_id),
    index('idx_user_favorites_user').on(t.user_id),
  ],
)

export const userClaims = sqliteTable(
  'user_claims',
  {
    user_id: text('user_id').notNull(),
    deal_id: text('deal_id').notNull(),
    created_at: text('created_at').notNull(),
  },
  (t) => [
    uniqueIndex('user_claims_user_deal_unique').on(t.user_id, t.deal_id),
    index('idx_user_claims_user').on(t.user_id),
  ],
)

export const userBadges = sqliteTable(
  'user_badges',
  {
    user_id: text('user_id').notNull(),
    badge_id: text('badge_id').notNull(),
    source: text('source').notNull().default('auto'),
    created_at: text('created_at').notNull(),
  },
  (t) => [uniqueIndex('user_badges_user_badge_unique').on(t.user_id, t.badge_id)],
)

export const rateLimits = sqliteTable('rate_limits', {
  key: text('key').primaryKey(),
  window_start: integer('window_start').notNull(),
  count: integer('count').notNull(),
})

export type PostRow = typeof posts.$inferSelect
export type DealRow = typeof deals.$inferSelect
export type FeedRow = typeof feeds.$inferSelect
export type AssetRow = typeof assets.$inferSelect
export type FileRow = typeof files.$inferSelect
export type LinkRow = typeof links.$inferSelect
export type FeedbackRow = typeof feedback.$inferSelect
export type FeedbackMessageRow = typeof feedbackMessages.$inferSelect
export type ClickTargetRow = typeof clickTargets.$inferSelect
export type ClickGridRow = typeof clickGrid.$inferSelect
export type SettingRow = typeof siteSettings.$inferSelect
