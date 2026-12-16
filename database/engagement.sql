-- ============================================================
-- XTcer v2 互动升级：点击热点统计 + 私密纯文本双向反馈工单
--
-- 幂等建表脚本（可重复执行）。
-- 既有库对 feedback 表新增列（category / ticket_code / user_id / status / updated_at）
-- 由服务端 ensureEngagementSchema() 按 PRAGMA table_info 自动补齐，避免重复 ADD COLUMN 报错。
-- ============================================================

-- 1. 元素/目标级点击热点（按天 × 页面 × 目标聚合，保护 D1 免费额度）
CREATE TABLE IF NOT EXISTS click_targets (
  day TEXT NOT NULL,
  path TEXT NOT NULL,
  target_key TEXT NOT NULL,
  target_kind TEXT NOT NULL DEFAULT 'link',
  label TEXT NOT NULL DEFAULT '',
  href TEXT,
  clicks INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (day, path, target_key)
);
CREATE INDEX IF NOT EXISTS idx_click_targets_path_day ON click_targets(path, day);
CREATE INDEX IF NOT EXISTS idx_click_targets_day ON click_targets(day);

-- 2. 页面 2D 坐标热力网格（24 x 40 归一化网格，按天 × 页面聚合）
CREATE TABLE IF NOT EXISTS click_grid (
  day TEXT NOT NULL,
  path TEXT NOT NULL,
  gx INTEGER NOT NULL,
  gy INTEGER NOT NULL,
  clicks INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, path, gx, gy)
);
CREATE INDEX IF NOT EXISTS idx_click_grid_path_day ON click_grid(path, day);
CREATE INDEX IF NOT EXISTS idx_click_grid_day ON click_grid(day);

-- 3. 私密反馈双向纯文本对话消息（无公开面板、零 HTML/Markdown 渲染，彻底杜绝 XSS）
CREATE TABLE IF NOT EXISTS feedback_messages (
  id TEXT PRIMARY KEY,
  feedback_id TEXT NOT NULL,
  sender TEXT NOT NULL,
  body TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_fb_msg_feedback ON feedback_messages(feedback_id, created_at);
