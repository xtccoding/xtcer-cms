-- ============================================================
-- 标签索引表（tag index）—— 解决 D1 行读取打爆免费额度
-- ============================================================
--
-- 问题：标签页用 `WHERE tags LIKE '%"tag"%'` 查 JSON 文本列，
--       前导通配符导致 SQLite 全表扫描，每次访问读 6000+ 行。
--
-- 方案：把 tags 打平成 (id, tag_key) 关联表，tag_key 建索引，
--       查询走索引点查（命中十几行），读取量降两个数量级。
--
-- 执行顺序（务必按此顺序）：
--   1) 先跑本文件里的 DDL（CREATE TABLE / INDEX）—— 不读数据行，随时可跑
--   2) 部署带索引读取逻辑的代码（store.ts 会自动检测表是否已 backfill，
--      未 backfill 时回退到旧的 LIKE 查询，不会白页）
--   3) 再跑文件末尾的 backfill INSERT —— 会读一次全表（约 2300 + 840 行）
--
-- 用法：
--   npx wrangler d1 execute xtcer-content --remote --file database/tag-index.sql
-- ============================================================

CREATE TABLE IF NOT EXISTS feed_tags (
  feed_id TEXT NOT NULL,
  tag_key TEXT NOT NULL,
  PRIMARY KEY (feed_id, tag_key)
);

CREATE INDEX IF NOT EXISTS idx_feed_tags_tag ON feed_tags(tag_key);

CREATE TABLE IF NOT EXISTS post_tags (
  post_id TEXT NOT NULL,
  tag_key TEXT NOT NULL,
  PRIMARY KEY (post_id, tag_key)
);

CREATE INDEX IF NOT EXISTS idx_post_tags_tag ON post_tags(tag_key);

-- ------------------------------------------------------------
-- Backfill（一次性；重复执行安全，靠 INSERT OR IGNORE 去重）
-- json_each 把 JSON 数组拆成行，lower(trim()) 与代码侧 tagKey() 保持一致
-- ------------------------------------------------------------

INSERT OR IGNORE INTO feed_tags (feed_id, tag_key)
SELECT f.id, lower(trim(j.value))
FROM feeds f, json_each(f.tags) j
WHERE f.tags IS NOT NULL
  AND json_valid(f.tags)
  AND j.value IS NOT NULL
  AND trim(j.value) <> '';

INSERT OR IGNORE INTO post_tags (post_id, tag_key)
SELECT p.id, lower(trim(j.value))
FROM posts p, json_each(p.tags) j
WHERE p.tags IS NOT NULL
  AND json_valid(p.tags)
  AND j.value IS NOT NULL
  AND trim(j.value) <> '';
