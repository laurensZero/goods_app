-- supabase-setup.sql
-- 在 Supabase Dashboard → SQL Editor 中执行此脚本
-- 多用户版本：按 user_id 隔离数据，RPC 函数仅允许已登录用户调用

-- ============================================================
-- 1. 数据表
-- ============================================================

-- goods 表（包含 trash，通过 trashed 列区分）
CREATE TABLE IF NOT EXISTS goods (
  id TEXT PRIMARY KEY,
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT DEFAULT '',
  category TEXT DEFAULT '',
  ip TEXT DEFAULT '',
  goods_id TEXT DEFAULT '',
  is_wishlist INTEGER DEFAULT 0,
  trashed INTEGER DEFAULT 0,
  characters JSONB DEFAULT '[]',
  tags JSONB DEFAULT '[]',
  storage_location TEXT DEFAULT '',
  variant TEXT DEFAULT '',
  size TEXT DEFAULT '',
  price TEXT DEFAULT '',
  actual_price TEXT DEFAULT '',
  acquired_at TEXT DEFAULT '',
  sale_at TEXT DEFAULT '',
  sale_reminder_enabled INTEGER DEFAULT 0,
  sale_reminder_offsets JSONB DEFAULT '[]',
  unit_acquired_at_list JSONB DEFAULT '[]',
  unit_actual_price_list JSONB DEFAULT '[]',
  unit_character_list JSONB DEFAULT '[]',
  unit_collect_status_list JSONB DEFAULT '[]',
  images JSONB DEFAULT '[]',
  tracks JSONB DEFAULT '[]',
  note TEXT DEFAULT '',
  quantity INTEGER DEFAULT 1,
  points INTEGER,
  currency TEXT DEFAULT 'CNY',
  actual_price_currency TEXT DEFAULT 'CNY',
  collect_status TEXT DEFAULT '已拥有',
  shipping_fee TEXT DEFAULT '',
  shipping_events JSONB DEFAULT '[]',
  status_timeline JSONB DEFAULT '[]',
  sell_price TEXT DEFAULT '',
  sell_platform TEXT DEFAULT '',
  sell_fee TEXT DEFAULT '',
  sell_date TEXT DEFAULT '',
  unit_sale_info_list JSONB DEFAULT '[]',
  manual_orders JSONB DEFAULT '{}',
  custom_fields JSONB DEFAULT '{}',
  starred INTEGER DEFAULT 0,
  synced_by TEXT DEFAULT NULL,
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- events 表
CREATE TABLE IF NOT EXISTS events (
  id TEXT PRIMARY KEY,
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT DEFAULT '',
  type TEXT DEFAULT '',
  dates JSONB DEFAULT '[]',
  location TEXT DEFAULT '',
  city TEXT DEFAULT '',
  latitude TEXT DEFAULT '',
  longitude TEXT DEFAULT '',
  description TEXT DEFAULT '',
  cover_image TEXT DEFAULT '',
  cover_image_data JSONB DEFAULT '{}',
  photos JSONB DEFAULT '[]',
  ticket_price TEXT DEFAULT '',
  ticket_type TEXT DEFAULT '',
  seat_info TEXT DEFAULT '',
  day_ticket_list JSONB DEFAULT '[]',
  day_locations JSONB DEFAULT '[]',
  other_expenses JSONB DEFAULT '[]',
  tracks JSONB DEFAULT '[]',
  linked_goods_ids JSONB DEFAULT '[]',
  tags JSONB DEFAULT '[]',
  bilibili_uploaders JSONB DEFAULT '[]',
  rating JSONB DEFAULT '{}',
  deleted INTEGER DEFAULT 0,
  synced_by TEXT DEFAULT NULL,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- recharge_records 表
CREATE TABLE IF NOT EXISTS recharge_records (
  id TEXT PRIMARY KEY,
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  game TEXT DEFAULT '',
  item_name TEXT DEFAULT '',
  amount REAL DEFAULT 0,
  charged_at TEXT DEFAULT '',
  note TEXT DEFAULT '',
  image TEXT DEFAULT '',
  deleted INTEGER DEFAULT 0,
  synced_by TEXT DEFAULT NULL,
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- sync_manifest 表（存储同步元数据；每个用户一行，user_id 唯一。
-- 历史版本以 id='default' 为主键导致全体用户共享一行互相覆盖，
-- 存量库由下方「存量列补充」节的迁移块删除 id 列转换）
CREATE TABLE IF NOT EXISTS sync_manifest (
  user_id UUID UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  device_id TEXT DEFAULT '',
  synced_at TIMESTAMPTZ DEFAULT now(),
  collection_count INTEGER DEFAULT 0,
  wishlist_count INTEGER DEFAULT 0,
  image_count INTEGER DEFAULT 0,
  goods_count INTEGER DEFAULT 0,
  trash_count INTEGER DEFAULT 0,
  recharge_count INTEGER DEFAULT 0,
  event_count INTEGER DEFAULT 0,
  recharge_updated_at TIMESTAMPTZ,
  event_updated_at TIMESTAMPTZ,
  image_bucket TEXT DEFAULT 'goods-images',
  budget_monthly REAL DEFAULT 0,
  budget_yearly REAL DEFAULT 0,
  annual_report_config JSONB DEFAULT NULL
);

-- sync_presets 表（存储分类、IP、角色、存储位置；每个用户一行，user_id 唯一）
-- 行级预设 / 收藏馆背景同步表；旧 sync_presets 保留作为过渡兼容源。
CREATE TABLE IF NOT EXISTS sync_preset_rows (
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  domain TEXT NOT NULL CHECK (domain IN ('category', 'ip', 'character', 'character_binding', 'storage_location', 'event_type', 'custom_field')),
  id TEXT NOT NULL,
  payload JSONB NOT NULL DEFAULT '{}',
  sort_order INTEGER NOT NULL DEFAULT 0,
  deleted INTEGER NOT NULL DEFAULT 0 CHECK (deleted IN (0, 1)),
  synced_by TEXT NOT NULL DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, domain, id)
);

CREATE TABLE IF NOT EXISTS collection_profiles (
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'ip' CHECK (kind IN ('ip', 'character')),
  items JSONB NOT NULL DEFAULT '[]',
  rotation JSONB NOT NULL DEFAULT '{}',
  theme JSONB NOT NULL DEFAULT '{}',
  deleted INTEGER NOT NULL DEFAULT 0 CHECK (deleted IN (0, 1)),
  synced_by TEXT NOT NULL DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, id)
);

-- goods_groups 表（谷子组）
CREATE TABLE IF NOT EXISTS goods_groups (
  id           TEXT PRIMARY KEY NOT NULL,
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  name         TEXT NOT NULL DEFAULT '',
  type         TEXT NOT NULL DEFAULT 'collection',
  summary_mode TEXT DEFAULT 'auto',
  total_amount REAL DEFAULT 0,
  currency     TEXT DEFAULT 'CNY',
  cover_mode   TEXT DEFAULT 'auto',
  cover_item_id TEXT DEFAULT '',
  display_mode TEXT DEFAULT 'list',
  note         TEXT DEFAULT '',
  deleted      INTEGER DEFAULT 0,
  synced_by    TEXT DEFAULT '',
  updated_at   TIMESTAMPTZ DEFAULT now(),
  created_at   TIMESTAMPTZ DEFAULT now()
);

-- goods_group_items 表（谷子组成员关系）
CREATE TABLE IF NOT EXISTS goods_group_items (
  id         TEXT PRIMARY KEY NOT NULL,
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  group_id   TEXT NOT NULL REFERENCES goods_groups(id) ON DELETE CASCADE,
  goods_id   TEXT NOT NULL,
  sort_order INTEGER DEFAULT 0,
  deleted    INTEGER DEFAULT 0,
  synced_by  TEXT DEFAULT '',
  updated_at TIMESTAMPTZ DEFAULT now(),
  created_at TIMESTAMPTZ DEFAULT now()
);

-- batch_drafts 表（批量添加草稿，collection / wishlist 两槽）
CREATE TABLE IF NOT EXISTS batch_drafts (
  id          TEXT PRIMARY KEY NOT NULL,
  user_id     UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  slot        TEXT NOT NULL,
  batch_id    TEXT DEFAULT '',
  is_wishlist INTEGER DEFAULT 0,
  items       JSONB DEFAULT '[]'::jsonb,
  defaults    JSONB DEFAULT '{}'::jsonb,
  deleted     INTEGER DEFAULT 0,
  synced_by   TEXT DEFAULT '',
  updated_at  TIMESTAMPTZ DEFAULT now(),
  created_at  TIMESTAMPTZ DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_batch_drafts_user_slot ON batch_drafts(user_id, slot);

-- announcements 表（应用内公告，替代 Gist/GitHub Pages）
CREATE TABLE IF NOT EXISTS announcements (
  id            TEXT PRIMARY KEY,
  enabled       BOOLEAN NOT NULL DEFAULT true,
  priority      INTEGER NOT NULL DEFAULT 0,
  title         TEXT NOT NULL DEFAULT '',
  message       TEXT NOT NULL DEFAULT '',
  cta           JSONB NOT NULL DEFAULT '{}',
  show_rule     JSONB NOT NULL DEFAULT '{}',
  target_users  UUID[] DEFAULT '{}',
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 米游社 / HoYoLAB 头像挂件清单（公开只读，图片走米哈游 CDN 热链）
-- 新增挂件只需往表里插行，App 不用发版；种子见 supabase/mhy_decor_pendants_seed.sql
CREATE TABLE IF NOT EXISTS mhy_decor_pendants (
  id          TEXT PRIMARY KEY,
  source      TEXT NOT NULL DEFAULT 'miyoushe',
  game        TEXT NOT NULL DEFAULT '',
  name        TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  url         TEXT NOT NULL,
  animated    BOOLEAN NOT NULL DEFAULT false,
  sort        INTEGER NOT NULL DEFAULT 0,
  enabled     BOOLEAN NOT NULL DEFAULT true,
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_mhy_decor_pendants_group
  ON mhy_decor_pendants (source, game, sort);

-- ============================================================
-- 2. 存量列补充（向前兼容）
-- ============================================================
ALTER TABLE goods ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE;
ALTER TABLE goods ADD COLUMN IF NOT EXISTS synced_by TEXT DEFAULT NULL;
ALTER TABLE goods ADD COLUMN IF NOT EXISTS sale_at TEXT DEFAULT '';
ALTER TABLE goods ADD COLUMN IF NOT EXISTS sale_reminder_enabled INTEGER DEFAULT 0;
ALTER TABLE goods ADD COLUMN IF NOT EXISTS sale_reminder_offsets JSONB DEFAULT '[]';
ALTER TABLE goods ADD COLUMN IF NOT EXISTS unit_collect_status_list JSONB DEFAULT '[]';
ALTER TABLE goods ADD COLUMN IF NOT EXISTS status_timeline JSONB DEFAULT '[]';
ALTER TABLE goods ADD COLUMN IF NOT EXISTS sell_price TEXT DEFAULT '';
ALTER TABLE goods ADD COLUMN IF NOT EXISTS sell_platform TEXT DEFAULT '';
ALTER TABLE goods ADD COLUMN IF NOT EXISTS sell_fee TEXT DEFAULT '';
ALTER TABLE goods ADD COLUMN IF NOT EXISTS sell_date TEXT DEFAULT '';
ALTER TABLE goods ADD COLUMN IF NOT EXISTS unit_sale_info_list JSONB DEFAULT '[]';
ALTER TABLE goods ADD COLUMN IF NOT EXISTS manual_orders JSONB DEFAULT '{}';
ALTER TABLE goods ADD COLUMN IF NOT EXISTS custom_fields JSONB DEFAULT '{}';
ALTER TABLE goods ADD COLUMN IF NOT EXISTS starred INTEGER DEFAULT 0;
ALTER TABLE goods ADD COLUMN IF NOT EXISTS size TEXT DEFAULT '';
-- 遗留单图列已全部迁入 images 数组，云端一并删除（新库建表已不含该列，IF EXISTS 幂等）
ALTER TABLE goods DROP COLUMN IF EXISTS image;

ALTER TABLE events ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE;
ALTER TABLE events ADD COLUMN IF NOT EXISTS synced_by TEXT DEFAULT NULL;
ALTER TABLE events ADD COLUMN IF NOT EXISTS other_expenses JSONB DEFAULT '[]';
ALTER TABLE events ADD COLUMN IF NOT EXISTS latitude TEXT DEFAULT '';
ALTER TABLE events ADD COLUMN IF NOT EXISTS longitude TEXT DEFAULT '';
ALTER TABLE events ADD COLUMN IF NOT EXISTS day_ticket_list JSONB DEFAULT '[]';
ALTER TABLE events ADD COLUMN IF NOT EXISTS day_locations JSONB DEFAULT '[]';
ALTER TABLE events ADD COLUMN IF NOT EXISTS dates JSONB DEFAULT '[]';
ALTER TABLE events ADD COLUMN IF NOT EXISTS city TEXT DEFAULT '';
ALTER TABLE events ADD COLUMN IF NOT EXISTS bilibili_uploaders JSONB DEFAULT '[]';
ALTER TABLE events ADD COLUMN IF NOT EXISTS rating JSONB DEFAULT '{}';

ALTER TABLE recharge_records ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE;
ALTER TABLE recharge_records ADD COLUMN IF NOT EXISTS synced_by TEXT DEFAULT NULL;

ALTER TABLE sync_manifest ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE sync_presets ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE;
-- event_types / custom_field_defs：都是随 presets 同步的 JSONB 数组列。
-- 缺列时客户端 sync_push 的 presets 分支不会 SET 该列（旧客户端 payload 不含该键），
-- 因此补列不需要重发数据。
ALTER TABLE sync_presets ADD COLUMN IF NOT EXISTS event_types JSONB DEFAULT '[]';
ALTER TABLE sync_presets ADD COLUMN IF NOT EXISTS custom_field_defs JSONB DEFAULT '[]';
-- 收藏馆背景集（IP / 角色）随 presets 整块同步；图片本体在 profile-backgrounds 桶
ALTER TABLE sync_presets ADD COLUMN IF NOT EXISTS collection_profiles JSONB DEFAULT '{}';
-- 预设块的服务器时间时钟：sync_push 每次写 presets 都会刷新它（客户端据此识别过期响应）
ALTER TABLE sync_presets ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT now();

ALTER TABLE goods_groups ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE;
ALTER TABLE goods_groups ADD COLUMN IF NOT EXISTS synced_by TEXT DEFAULT NULL;
ALTER TABLE goods_groups ADD COLUMN IF NOT EXISTS currency TEXT DEFAULT 'CNY';

ALTER TABLE goods_group_items ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE;
ALTER TABLE goods_group_items ADD COLUMN IF NOT EXISTS synced_by TEXT DEFAULT NULL;

-- ── 迁移：sync_manifest / sync_presets 改为每用户一行 ──
-- 历史 schema 以 id='default' 为主键，全体用户共享一行互相覆盖（水位线、预算、预设跨用户污染）。
-- 直接删除 id 列（连带自动删除旧主键约束），改为 user_id 唯一；
-- 既有 'default' 行归最后写入者所有，其他用户下次推送时自建己行
DELETE FROM sync_manifest WHERE user_id IS NULL;
ALTER TABLE sync_manifest DROP COLUMN IF EXISTS id;
CREATE UNIQUE INDEX IF NOT EXISTS sync_manifest_user_id_key ON sync_manifest(user_id);

DELETE FROM sync_presets WHERE user_id IS NULL;
ALTER TABLE sync_presets DROP COLUMN IF EXISTS id;
CREATE UNIQUE INDEX IF NOT EXISTS sync_presets_user_id_key ON sync_presets(user_id);

-- ============================================================
-- 3. Realtime（幂等：表已在 publication 中时跳过，保证整个脚本可重复执行）
-- ============================================================
DO $realtime$
DECLARE
  t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['goods', 'events', 'recharge_records', 'goods_groups', 'goods_group_items', 'batch_drafts', 'sync_presets'] LOOP
    BEGIN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE %I', t);
    EXCEPTION WHEN duplicate_object THEN
      NULL;
    END;
  END LOOP;
END $realtime$;

-- ============================================================
-- 4. 索引
-- ============================================================
CREATE INDEX IF NOT EXISTS idx_goods_updated_at ON goods(updated_at);
CREATE INDEX IF NOT EXISTS idx_goods_user_id ON goods(user_id);
CREATE INDEX IF NOT EXISTS idx_events_updated_at ON events(updated_at);
CREATE INDEX IF NOT EXISTS idx_events_user_id ON events(user_id);
CREATE INDEX IF NOT EXISTS idx_recharge_updated_at ON recharge_records(updated_at);
CREATE INDEX IF NOT EXISTS idx_recharge_user_id ON recharge_records(user_id);
CREATE INDEX IF NOT EXISTS idx_goods_groups_updated_at ON goods_groups(updated_at);
CREATE INDEX IF NOT EXISTS idx_goods_groups_user_id ON goods_groups(user_id);
CREATE INDEX IF NOT EXISTS idx_goods_group_items_group_id ON goods_group_items(group_id);
CREATE INDEX IF NOT EXISTS idx_goods_group_items_goods_id ON goods_group_items(goods_id);
CREATE INDEX IF NOT EXISTS idx_goods_group_items_user_id ON goods_group_items(user_id);
CREATE INDEX IF NOT EXISTS idx_goods_group_items_updated_at ON goods_group_items(updated_at);
CREATE INDEX IF NOT EXISTS idx_batch_drafts_updated_at ON batch_drafts(updated_at);
CREATE INDEX IF NOT EXISTS idx_batch_drafts_user_id ON batch_drafts(user_id);

-- ============================================================
-- 5. updated_at 触发器
-- ============================================================
CREATE OR REPLACE FUNCTION set_goods_updated_at() RETURNS TRIGGER AS $fn1$
BEGIN
  IF current_setting('app.is_sync_push', true) = 'true' THEN RETURN NEW; END IF;
  IF TG_OP = 'INSERT' THEN NEW.updated_at = now(); RETURN NEW; END IF;
  IF NEW.name IS DISTINCT FROM OLD.name
    OR NEW.category IS DISTINCT FROM OLD.category
    OR NEW.ip IS DISTINCT FROM OLD.ip
    OR NEW.goods_id IS DISTINCT FROM OLD.goods_id
    OR NEW.is_wishlist IS DISTINCT FROM OLD.is_wishlist
    OR NEW.trashed IS DISTINCT FROM OLD.trashed
    OR NEW.characters IS DISTINCT FROM OLD.characters
    OR NEW.tags IS DISTINCT FROM OLD.tags
    OR NEW.storage_location IS DISTINCT FROM OLD.storage_location
    OR NEW.variant IS DISTINCT FROM OLD.variant
    OR NEW.size IS DISTINCT FROM OLD.size
    OR NEW.price IS DISTINCT FROM OLD.price
    OR NEW.actual_price IS DISTINCT FROM OLD.actual_price
    OR NEW.acquired_at IS DISTINCT FROM OLD.acquired_at
    OR NEW.sale_at IS DISTINCT FROM OLD.sale_at
    OR NEW.sale_reminder_enabled IS DISTINCT FROM OLD.sale_reminder_enabled
    OR NEW.sale_reminder_offsets IS DISTINCT FROM OLD.sale_reminder_offsets
    OR NEW.unit_acquired_at_list IS DISTINCT FROM OLD.unit_acquired_at_list
    OR NEW.unit_actual_price_list IS DISTINCT FROM OLD.unit_actual_price_list
    OR NEW.unit_character_list IS DISTINCT FROM OLD.unit_character_list
    OR NEW.unit_collect_status_list IS DISTINCT FROM OLD.unit_collect_status_list
    OR NEW.images IS DISTINCT FROM OLD.images
    OR NEW.tracks IS DISTINCT FROM OLD.tracks
    OR NEW.note IS DISTINCT FROM OLD.note
    OR NEW.quantity IS DISTINCT FROM OLD.quantity
    OR NEW.points IS DISTINCT FROM OLD.points
    OR NEW.currency IS DISTINCT FROM OLD.currency
    OR NEW.actual_price_currency IS DISTINCT FROM OLD.actual_price_currency
    OR NEW.collect_status IS DISTINCT FROM OLD.collect_status
    OR NEW.shipping_fee IS DISTINCT FROM OLD.shipping_fee
    OR NEW.shipping_events IS DISTINCT FROM OLD.shipping_events
    OR NEW.status_timeline IS DISTINCT FROM OLD.status_timeline
    OR NEW.sell_price IS DISTINCT FROM OLD.sell_price
    OR NEW.sell_platform IS DISTINCT FROM OLD.sell_platform
    OR NEW.sell_fee IS DISTINCT FROM OLD.sell_fee
    OR NEW.sell_date IS DISTINCT FROM OLD.sell_date
    OR NEW.unit_sale_info_list IS DISTINCT FROM OLD.unit_sale_info_list
    OR NEW.manual_orders IS DISTINCT FROM OLD.manual_orders
    OR NEW.custom_fields IS DISTINCT FROM OLD.custom_fields
    OR NEW.starred IS DISTINCT FROM OLD.starred
  THEN NEW.updated_at = now();
  ELSE NEW.updated_at = OLD.updated_at;
  END IF;
  RETURN NEW;
END;
$fn1$ LANGUAGE plpgsql SET search_path = public;

CREATE OR REPLACE FUNCTION set_events_updated_at() RETURNS TRIGGER AS $fn2$
BEGIN
  IF current_setting('app.is_sync_push', true) = 'true' THEN RETURN NEW; END IF;
  IF TG_OP = 'INSERT' THEN NEW.updated_at = now(); RETURN NEW; END IF;
  IF NEW.deleted IS DISTINCT FROM OLD.deleted
    OR NEW.name IS DISTINCT FROM OLD.name
    OR NEW.type IS DISTINCT FROM OLD.type
    OR NEW.dates IS DISTINCT FROM OLD.dates
    OR NEW.location IS DISTINCT FROM OLD.location
    OR NEW.city IS DISTINCT FROM OLD.city
    OR NEW.latitude IS DISTINCT FROM OLD.latitude
    OR NEW.longitude IS DISTINCT FROM OLD.longitude
    OR NEW.description IS DISTINCT FROM OLD.description
    OR NEW.cover_image IS DISTINCT FROM OLD.cover_image
    OR NEW.cover_image_data IS DISTINCT FROM OLD.cover_image_data
    OR NEW.photos IS DISTINCT FROM OLD.photos
    OR NEW.ticket_price IS DISTINCT FROM OLD.ticket_price
    OR NEW.ticket_type IS DISTINCT FROM OLD.ticket_type
    OR NEW.seat_info IS DISTINCT FROM OLD.seat_info
    OR NEW.day_ticket_list IS DISTINCT FROM OLD.day_ticket_list
    OR NEW.other_expenses IS DISTINCT FROM OLD.other_expenses
    OR NEW.tracks IS DISTINCT FROM OLD.tracks
    OR NEW.linked_goods_ids IS DISTINCT FROM OLD.linked_goods_ids
    OR NEW.tags IS DISTINCT FROM OLD.tags
    OR NEW.bilibili_uploaders IS DISTINCT FROM OLD.bilibili_uploaders
    OR NEW.rating IS DISTINCT FROM OLD.rating
  THEN NEW.updated_at = now();
  ELSE NEW.updated_at = OLD.updated_at;
  END IF;
  RETURN NEW;
END;
$fn2$ LANGUAGE plpgsql SET search_path = public;

CREATE OR REPLACE FUNCTION set_recharge_updated_at() RETURNS TRIGGER AS $fn3$
BEGIN
  IF current_setting('app.is_sync_push', true) = 'true' THEN RETURN NEW; END IF;
  IF TG_OP = 'INSERT' THEN NEW.updated_at = now(); RETURN NEW; END IF;
  IF NEW.game IS DISTINCT FROM OLD.game
    OR NEW.item_name IS DISTINCT FROM OLD.item_name
    OR NEW.amount IS DISTINCT FROM OLD.amount
    OR NEW.charged_at IS DISTINCT FROM OLD.charged_at
    OR NEW.note IS DISTINCT FROM OLD.note
    OR NEW.image IS DISTINCT FROM OLD.image
    OR NEW.deleted IS DISTINCT FROM OLD.deleted
  THEN NEW.updated_at = now();
  ELSE NEW.updated_at = OLD.updated_at;
  END IF;
  RETURN NEW;
END;
$fn3$ LANGUAGE plpgsql SET search_path = public;

CREATE OR REPLACE FUNCTION set_groups_updated_at() RETURNS TRIGGER AS $fn4$
BEGIN
  IF current_setting('app.is_sync_push', true) = 'true' THEN RETURN NEW; END IF;
  IF TG_OP = 'INSERT' THEN NEW.updated_at = now(); RETURN NEW; END IF;
  IF NEW.deleted IS DISTINCT FROM OLD.deleted
    OR NEW.name IS DISTINCT FROM OLD.name
    OR NEW.type IS DISTINCT FROM OLD.type
    OR NEW.summary_mode IS DISTINCT FROM OLD.summary_mode
    OR NEW.total_amount IS DISTINCT FROM OLD.total_amount
    OR NEW.currency IS DISTINCT FROM OLD.currency
    OR NEW.cover_mode IS DISTINCT FROM OLD.cover_mode
    OR NEW.cover_item_id IS DISTINCT FROM OLD.cover_item_id
    OR NEW.display_mode IS DISTINCT FROM OLD.display_mode
    OR NEW.note IS DISTINCT FROM OLD.note
  THEN NEW.updated_at = now();
  ELSE NEW.updated_at = OLD.updated_at;
  END IF;
  RETURN NEW;
END;
$fn4$ LANGUAGE plpgsql SET search_path = public;

CREATE OR REPLACE FUNCTION set_group_items_updated_at() RETURNS TRIGGER AS $fn5$
BEGIN
  IF current_setting('app.is_sync_push', true) = 'true' THEN RETURN NEW; END IF;
  IF TG_OP = 'INSERT' THEN NEW.updated_at = now(); RETURN NEW; END IF;
  IF NEW.deleted IS DISTINCT FROM OLD.deleted
    OR NEW.group_id IS DISTINCT FROM OLD.group_id
    OR NEW.goods_id IS DISTINCT FROM OLD.goods_id
    OR NEW.sort_order IS DISTINCT FROM OLD.sort_order
  THEN NEW.updated_at = now();
  ELSE NEW.updated_at = OLD.updated_at;
  END IF;
  RETURN NEW;
END;
$fn5$ LANGUAGE plpgsql SET search_path = public;

DROP TRIGGER IF EXISTS goods_updated_at ON goods;
CREATE TRIGGER goods_updated_at BEFORE INSERT OR UPDATE ON goods FOR EACH ROW EXECUTE FUNCTION set_goods_updated_at();

DROP TRIGGER IF EXISTS events_updated_at ON events;
CREATE TRIGGER events_updated_at BEFORE INSERT OR UPDATE ON events FOR EACH ROW EXECUTE FUNCTION set_events_updated_at();

DROP TRIGGER IF EXISTS recharge_records_updated_at ON recharge_records;
CREATE TRIGGER recharge_records_updated_at BEFORE INSERT OR UPDATE ON recharge_records FOR EACH ROW EXECUTE FUNCTION set_recharge_updated_at();

DROP TRIGGER IF EXISTS goods_groups_updated_at ON goods_groups;
CREATE TRIGGER goods_groups_updated_at BEFORE INSERT OR UPDATE ON goods_groups FOR EACH ROW EXECUTE FUNCTION set_groups_updated_at();

DROP TRIGGER IF EXISTS goods_group_items_updated_at ON goods_group_items;
CREATE TRIGGER goods_group_items_updated_at BEFORE INSERT OR UPDATE ON goods_group_items FOR EACH ROW EXECUTE FUNCTION set_group_items_updated_at();

CREATE OR REPLACE FUNCTION set_batch_drafts_updated_at() RETURNS TRIGGER AS $fn_bd$
BEGIN
  IF current_setting('app.is_sync_push', true) = 'true' THEN RETURN NEW; END IF;
  IF TG_OP = 'INSERT' THEN NEW.updated_at = now(); RETURN NEW; END IF;
  IF NEW.slot IS DISTINCT FROM OLD.slot
    OR NEW.batch_id IS DISTINCT FROM OLD.batch_id
    OR NEW.is_wishlist IS DISTINCT FROM OLD.is_wishlist
    OR NEW.items IS DISTINCT FROM OLD.items
    OR NEW.defaults IS DISTINCT FROM OLD.defaults
    OR NEW.deleted IS DISTINCT FROM OLD.deleted
  THEN NEW.updated_at = now();
  ELSE NEW.updated_at = OLD.updated_at;
  END IF;
  RETURN NEW;
END;
$fn_bd$ LANGUAGE plpgsql SET search_path = public;

DROP TRIGGER IF EXISTS batch_drafts_updated_at ON batch_drafts;
CREATE TRIGGER batch_drafts_updated_at BEFORE INSERT OR UPDATE ON batch_drafts FOR EACH ROW EXECUTE FUNCTION set_batch_drafts_updated_at();

-- sync_manifest.synced_at 强制服务器时间：客户端水位线取自它（sync_push 返回值 /
-- sync_pull 的 manifest），全链路统一到服务器时间域，消除设备时钟偏移
CREATE OR REPLACE FUNCTION set_manifest_synced_at() RETURNS TRIGGER AS $fn6$
BEGIN
  NEW.synced_at = now();
  RETURN NEW;
END;
$fn6$ LANGUAGE plpgsql SET search_path = public;

DROP TRIGGER IF EXISTS sync_manifest_synced_at ON sync_manifest;
CREATE TRIGGER sync_manifest_synced_at BEFORE INSERT OR UPDATE ON sync_manifest FOR EACH ROW EXECUTE FUNCTION set_manifest_synced_at();

-- ============================================================
-- 6. RLS & 权限 —— 仅允许已登录用户访问自己的数据
-- ============================================================

-- 启用 RLS
ALTER TABLE goods ENABLE ROW LEVEL SECURITY;
ALTER TABLE events ENABLE ROW LEVEL SECURITY;
ALTER TABLE recharge_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE sync_manifest ENABLE ROW LEVEL SECURITY;
ALTER TABLE sync_presets ENABLE ROW LEVEL SECURITY;
ALTER TABLE goods_groups ENABLE ROW LEVEL SECURITY;
ALTER TABLE goods_group_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE batch_drafts ENABLE ROW LEVEL SECURITY;
ALTER TABLE announcements ENABLE ROW LEVEL SECURITY;
ALTER TABLE mhy_decor_pendants ENABLE ROW LEVEL SECURITY;

-- 删除旧的宽松 policy（如果存在）
DROP POLICY IF EXISTS "auth_only_select" ON goods;
DROP POLICY IF EXISTS "auth_only_insert" ON goods;
DROP POLICY IF EXISTS "auth_only_update" ON goods;
DROP POLICY IF EXISTS "auth_only_delete" ON goods;
DROP POLICY IF EXISTS "auth_only_select" ON events;
DROP POLICY IF EXISTS "auth_only_insert" ON events;
DROP POLICY IF EXISTS "auth_only_update" ON events;
DROP POLICY IF EXISTS "auth_only_delete" ON events;
DROP POLICY IF EXISTS "auth_only_select" ON recharge_records;
DROP POLICY IF EXISTS "auth_only_insert" ON recharge_records;
DROP POLICY IF EXISTS "auth_only_update" ON recharge_records;
DROP POLICY IF EXISTS "auth_only_delete" ON recharge_records;
DROP POLICY IF EXISTS "auth_only_select" ON sync_manifest;
DROP POLICY IF EXISTS "auth_only_insert" ON sync_manifest;
DROP POLICY IF EXISTS "auth_only_update" ON sync_manifest;
DROP POLICY IF EXISTS "auth_only_delete" ON sync_manifest;
DROP POLICY IF EXISTS "auth_only_select" ON sync_presets;
DROP POLICY IF EXISTS "auth_only_insert" ON sync_presets;
DROP POLICY IF EXISTS "auth_only_update" ON sync_presets;
DROP POLICY IF EXISTS "auth_only_delete" ON sync_presets;
DROP POLICY IF EXISTS "auth_only_select" ON goods_groups;
DROP POLICY IF EXISTS "auth_only_insert" ON goods_groups;
DROP POLICY IF EXISTS "auth_only_update" ON goods_groups;
DROP POLICY IF EXISTS "auth_only_delete" ON goods_groups;
DROP POLICY IF EXISTS "auth_only_select" ON goods_group_items;
DROP POLICY IF EXISTS "auth_only_insert" ON goods_group_items;
DROP POLICY IF EXISTS "auth_only_update" ON goods_group_items;
DROP POLICY IF EXISTS "auth_only_delete" ON goods_group_items;

-- 先删除同名 policy，保证整个脚本可重复执行（CREATE POLICY 无 IF NOT EXISTS）
DO $drop_user_policies$
DECLARE
  t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['goods', 'events', 'recharge_records', 'sync_manifest', 'sync_presets', 'goods_groups', 'goods_group_items', 'batch_drafts'] LOOP
    EXECUTE format('DROP POLICY IF EXISTS "user_select_own" ON %I', t);
    EXECUTE format('DROP POLICY IF EXISTS "user_insert_own" ON %I', t);
    EXECUTE format('DROP POLICY IF EXISTS "user_update_own" ON %I', t);
    EXECUTE format('DROP POLICY IF EXISTS "user_delete_own" ON %I', t);
  END LOOP;
END $drop_user_policies$;

-- 为每张表创建按 user_id 过滤的 RLS policy
CREATE POLICY "user_select_own" ON goods FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "user_insert_own" ON goods FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "user_update_own" ON goods FOR UPDATE USING (auth.uid() = user_id);
CREATE POLICY "user_delete_own" ON goods FOR DELETE USING (auth.uid() = user_id);

CREATE POLICY "user_select_own" ON events FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "user_insert_own" ON events FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "user_update_own" ON events FOR UPDATE USING (auth.uid() = user_id);
CREATE POLICY "user_delete_own" ON events FOR DELETE USING (auth.uid() = user_id);

CREATE POLICY "user_select_own" ON recharge_records FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "user_insert_own" ON recharge_records FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "user_update_own" ON recharge_records FOR UPDATE USING (auth.uid() = user_id);
CREATE POLICY "user_delete_own" ON recharge_records FOR DELETE USING (auth.uid() = user_id);

CREATE POLICY "user_select_own" ON sync_manifest FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "user_insert_own" ON sync_manifest FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "user_update_own" ON sync_manifest FOR UPDATE USING (auth.uid() = user_id);
CREATE POLICY "user_delete_own" ON sync_manifest FOR DELETE USING (auth.uid() = user_id);

CREATE POLICY "user_select_own" ON sync_presets FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "user_insert_own" ON sync_presets FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "user_update_own" ON sync_presets FOR UPDATE USING (auth.uid() = user_id);
CREATE POLICY "user_delete_own" ON sync_presets FOR DELETE USING (auth.uid() = user_id);

CREATE POLICY "user_select_own" ON goods_groups FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "user_insert_own" ON goods_groups FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "user_update_own" ON goods_groups FOR UPDATE USING (auth.uid() = user_id);
CREATE POLICY "user_delete_own" ON goods_groups FOR DELETE USING (auth.uid() = user_id);

CREATE POLICY "user_select_own" ON goods_group_items FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "user_insert_own" ON goods_group_items FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "user_update_own" ON goods_group_items FOR UPDATE USING (auth.uid() = user_id);
CREATE POLICY "user_delete_own" ON goods_group_items FOR DELETE USING (auth.uid() = user_id);

CREATE POLICY "user_select_own" ON batch_drafts FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "user_insert_own" ON batch_drafts FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "user_update_own" ON batch_drafts FOR UPDATE USING (auth.uid() = user_id);
CREATE POLICY "user_delete_own" ON batch_drafts FOR DELETE USING (auth.uid() = user_id);

-- announcements: 公开读取（target_users 为空 = 所有人可见，有值 = 仅指定用户），service_role 写入
CREATE POLICY "announcements_select" ON announcements FOR SELECT
  USING (
    enabled = true
    AND (
      cardinality(target_users) = 0
      OR auth.uid() = ANY(target_users)
    )
  );
CREATE POLICY "announcements_service_all" ON announcements FOR ALL
  USING (auth.role() = 'service_role')
  WITH CHECK (auth.role() = 'service_role');

-- 头像挂件清单：公开只读，service_role 写入
CREATE POLICY "mhy_decor_pendants_select" ON mhy_decor_pendants FOR SELECT
  USING (enabled = true);
CREATE POLICY "mhy_decor_pendants_service_all" ON mhy_decor_pendants FOR ALL
  USING (auth.role() = 'service_role')
  WITH CHECK (auth.role() = 'service_role');

-- ============================================================
-- FEEDBACK / SURVEY 表（历史上由 Dashboard 手建、长期缺失于本基线，
-- 2026-07 按线上实际结构补入：feedbacks.id 为 BIGINT IDENTITY——策略与
-- RPC 中对 id 一律 ::text 比较即为此因。线上已存在的表会被 IF NOT EXISTS
-- 跳过；枚举类型名若与线上手建的不同也无碍（表已存在则不使用新类型）。
-- ============================================================
DO $$ BEGIN
  CREATE TYPE feedback_type AS ENUM ('bug', 'feature', 'other');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE feedback_status AS ENUM ('pending', 'reviewing', 'resolved', 'closed');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS feedbacks (
  id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  user_id UUID,
  device_id TEXT,
  type feedback_type NOT NULL DEFAULT 'other',
  status feedback_status NOT NULL DEFAULT 'pending',
  title TEXT NOT NULL,
  content TEXT DEFAULT '',
  contact TEXT DEFAULT '',
  attachments JSONB DEFAULT '[]'::jsonb,
  followups JSONB DEFAULT '[]'::jsonb,
  admin_reply TEXT,
  admin_reply_at TIMESTAMPTZ,
  app_version TEXT DEFAULT '',
  bundle_version TEXT DEFAULT '',
  platform TEXT DEFAULT '',
  user_agent TEXT DEFAULT '',
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_feedbacks_user_id ON feedbacks(user_id);
CREATE INDEX IF NOT EXISTS idx_feedbacks_device_id ON feedbacks(device_id);
CREATE INDEX IF NOT EXISTS idx_feedbacks_created_at ON feedbacks(created_at DESC);

-- updated_at 触发器（线上已有同名函数，OR REPLACE 为等价覆盖）
CREATE OR REPLACE FUNCTION update_feedback_timestamp() RETURNS TRIGGER AS $fn$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$fn$ LANGUAGE plpgsql SET search_path = public;

DROP TRIGGER IF EXISTS trg_feedbacks_updated_at ON feedbacks;
CREATE TRIGGER trg_feedbacks_updated_at
  BEFORE UPDATE ON feedbacks
  FOR EACH ROW EXECUTE FUNCTION update_feedback_timestamp();

CREATE TABLE IF NOT EXISTS surveys (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL DEFAULT '',
  description TEXT DEFAULT '',
  questions JSONB DEFAULT '[]'::jsonb,
  show_rule JSONB,
  enabled BOOLEAN DEFAULT false,
  target_users UUID[] DEFAULT '{}',
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- 回复行由客户端生成 id（crypto.randomUUID）并显式携带全部字段
CREATE TABLE IF NOT EXISTS survey_responses (
  id TEXT PRIMARY KEY,
  survey_id TEXT NOT NULL REFERENCES surveys(id) ON DELETE CASCADE,
  device_id TEXT,
  answers JSONB DEFAULT '[]'::jsonb,
  submitted_at TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_survey_responses_survey_device
  ON survey_responses(survey_id, device_id);

-- ============================================================
-- RLS: surveys — 用户可读取启用的问卷（支持定向用户），service_role 全权管理
-- ============================================================
ALTER TABLE surveys ADD COLUMN IF NOT EXISTS target_users UUID[] DEFAULT '{}';
ALTER TABLE surveys ENABLE ROW LEVEL SECURITY;
CREATE POLICY "surveys_select_enabled" ON surveys FOR SELECT
  USING (
    enabled = true
    AND (
      cardinality(target_users) = 0
      OR auth.uid() = ANY(target_users)
    )
  );
CREATE POLICY "surveys_service_all" ON surveys FOR ALL
  USING (auth.role() = 'service_role')
  WITH CHECK (auth.role() = 'service_role');

-- 收敛历史上在 Dashboard 手工创建的 Admin 宽策略（USING true → 匿名可 CRUD），
-- service_role 全权管理已由 surveys_service_all 覆盖
DROP POLICY IF EXISTS "Admin delete surveys" ON surveys;
DROP POLICY IF EXISTS "Admin insert surveys" ON surveys;
DROP POLICY IF EXISTS "Admin update surveys" ON surveys;

-- ============================================================
-- RLS: survey_responses — 用户只能提交，service_role 可读取全部
-- ============================================================
ALTER TABLE survey_responses ENABLE ROW LEVEL SECURITY;
CREATE POLICY "surveys_responses_insert_anon" ON survey_responses FOR INSERT
  WITH CHECK (true);
CREATE POLICY "surveys_responses_select_service" ON survey_responses FOR SELECT
  USING (auth.role() = 'service_role');

-- RPC: has_completed_survey — 跨设备完成检测（responses 的 SELECT 仅 service_role，
-- 客户端经此只拿到"是否已答"布尔值，不暴露答案内容）
CREATE OR REPLACE FUNCTION has_completed_survey(p_survey_id TEXT, p_respondent TEXT)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM survey_responses
    WHERE survey_id::text = p_survey_id AND device_id::text = p_respondent
  );
$$;

REVOKE ALL ON FUNCTION has_completed_survey(TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION has_completed_survey(TEXT, TEXT) TO anon, authenticated;

-- ============================================================
-- RLS: feedbacks — 用户只能提交和读取自己的，service_role 全权管理
-- ============================================================
ALTER TABLE feedbacks ENABLE ROW LEVEL SECURITY;
CREATE POLICY "feedbacks_insert_anon" ON feedbacks FOR INSERT
  WITH CHECK (true);
CREATE POLICY "feedbacks_select_own" ON feedbacks FOR SELECT
  USING (
    auth.role() = 'service_role'
    OR user_id = auth.uid()
    OR device_id = current_setting('request.headers', true)::jsonb->>'x-device-id'
  );
CREATE POLICY "feedbacks_update_service" ON feedbacks FOR UPDATE
  USING (auth.role() = 'service_role')
  WITH CHECK (auth.role() = 'service_role');
CREATE POLICY "feedbacks_service_all" ON feedbacks FOR ALL
  USING (auth.role() = 'service_role')
  WITH CHECK (auth.role() = 'service_role');

-- 表级权限：撤回 anon，仅给 authenticated
REVOKE ALL ON public.goods FROM anon;
REVOKE ALL ON public.events FROM anon;
REVOKE ALL ON public.recharge_records FROM anon;
REVOKE ALL ON public.sync_manifest FROM anon;
REVOKE ALL ON public.sync_presets FROM anon;
REVOKE ALL ON public.goods_groups FROM anon;
REVOKE ALL ON public.goods_group_items FROM anon;
REVOKE ALL ON public.batch_drafts FROM anon;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.goods TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.events TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.recharge_records TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.sync_manifest TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.sync_presets TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.goods_groups TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.goods_group_items TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.batch_drafts TO authenticated;

-- surveys: 用户可读取启用的，anon 可提交回复
GRANT SELECT ON public.surveys TO anon;
GRANT SELECT ON public.surveys TO authenticated;
GRANT SELECT, INSERT ON public.survey_responses TO anon;
GRANT SELECT, INSERT ON public.survey_responses TO authenticated;
-- feedbacks: 用户可提交，anon 可提交；SELECT 由 RLS feedbacks_select_own 限定
-- 为本人（登录 user_id 匹配，或未登录时 x-device-id 头匹配 device_id）
GRANT SELECT, INSERT ON public.feedbacks TO anon;
GRANT SELECT, INSERT ON public.feedbacks TO authenticated;

-- ============================================================
-- 7. Storage 配置
-- ============================================================

-- 删除旧的 anon 全部放行 policy
DROP POLICY IF EXISTS "Allow anon access to goods-images" ON storage.objects;
DROP POLICY IF EXISTS "Allow anon access to event-photos" ON storage.objects;

-- Storage bucket
INSERT INTO storage.buckets (id, name, public)
VALUES ('goods-images', 'goods-images', true)
ON CONFLICT (id) DO NOTHING;

INSERT INTO storage.buckets (id, name, public)
VALUES ('event-photos', 'event-photos', true)
ON CONFLICT (id) DO NOTHING;

INSERT INTO storage.buckets (id, name, public)
VALUES ('avatars', 'avatars', true)
ON CONFLICT (id) DO NOTHING;

-- 收藏馆背景图独立桶（手机 / 平板两档变体）
INSERT INTO storage.buckets (id, name, public)
VALUES ('profile-backgrounds', 'profile-backgrounds', true)
ON CONFLICT (id) DO NOTHING;

-- Storage RLS：写操作按 "<userId>/" 一级目录隔离——新文件一律上传到自己的目录，
-- 任意登录用户不得写/覆盖/删他人目录的文件（文件名确定性可推，整桶开放写等于可互相覆盖）。
-- 读按归属收敛：SELECT 仅限「自己目录」+「根级归属自己的旧文件」
-- （owner_id 匹配或 NULL 的历史平铺文件，供同步回捞/孤儿回收列举），
-- 不再允许匿名/登录用户枚举整桶他人文件。桶本身 public，行内 URL 仍可直接读取。
-- DELETE 对根目录旧文件保留同样的 owner 兜底（owner_id 匹配或 NULL 的历史文件可被
-- 孤儿回收清理，客户端回收前还有文件名归属校验）。历史部署重跑本脚本即完成策略迁移。
DROP POLICY IF EXISTS "auth_full_goods_images" ON storage.objects;
DROP POLICY IF EXISTS "auth_full_event_photos" ON storage.objects;
DROP POLICY IF EXISTS "auth_select_goods_images" ON storage.objects;
DROP POLICY IF EXISTS "auth_insert_goods_images" ON storage.objects;
DROP POLICY IF EXISTS "auth_update_goods_images" ON storage.objects;
DROP POLICY IF EXISTS "auth_delete_goods_images" ON storage.objects;
DROP POLICY IF EXISTS "auth_select_event_photos" ON storage.objects;
DROP POLICY IF EXISTS "auth_insert_event_photos" ON storage.objects;
DROP POLICY IF EXISTS "auth_update_event_photos" ON storage.objects;
DROP POLICY IF EXISTS "auth_delete_event_photos" ON storage.objects;

CREATE POLICY "auth_select_goods_images" ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'goods-images'
    AND (
      (storage.foldername(name))[1] = auth.uid()::text
      OR (position('/' in name) = 0 AND (owner_id = auth.uid()::text OR owner_id IS NULL))
    )
  );

CREATE POLICY "auth_insert_goods_images" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'goods-images' AND (storage.foldername(name))[1] = auth.uid()::text);

CREATE POLICY "auth_update_goods_images" ON storage.objects
  FOR UPDATE TO authenticated
  USING (bucket_id = 'goods-images' AND (storage.foldername(name))[1] = auth.uid()::text)
  WITH CHECK (bucket_id = 'goods-images' AND (storage.foldername(name))[1] = auth.uid()::text);

CREATE POLICY "auth_delete_goods_images" ON storage.objects
  FOR DELETE TO authenticated
  USING (bucket_id = 'goods-images' AND (
    (storage.foldername(name))[1] = auth.uid()::text
    OR (position('/' in name) = 0 AND (owner_id = auth.uid()::text OR owner_id IS NULL))
  ));

CREATE POLICY "auth_select_event_photos" ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'event-photos'
    AND (
      (storage.foldername(name))[1] = auth.uid()::text
      OR (position('/' in name) = 0 AND (owner_id = auth.uid()::text OR owner_id IS NULL))
    )
  );

CREATE POLICY "auth_insert_event_photos" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'event-photos' AND (storage.foldername(name))[1] = auth.uid()::text);

CREATE POLICY "auth_update_event_photos" ON storage.objects
  FOR UPDATE TO authenticated
  USING (bucket_id = 'event-photos' AND (storage.foldername(name))[1] = auth.uid()::text)
  WITH CHECK (bucket_id = 'event-photos' AND (storage.foldername(name))[1] = auth.uid()::text);

CREATE POLICY "auth_delete_event_photos" ON storage.objects
  FOR DELETE TO authenticated
  USING (bucket_id = 'event-photos' AND (
    (storage.foldername(name))[1] = auth.uid()::text
    OR (position('/' in name) = 0 AND (owner_id = auth.uid()::text OR owner_id IS NULL))
  ));

-- profile-backgrounds：收藏馆背景图（与上面两个桶同一套归属策略）
DROP POLICY IF EXISTS "auth_select_profile_backgrounds" ON storage.objects;
DROP POLICY IF EXISTS "auth_insert_profile_backgrounds" ON storage.objects;
DROP POLICY IF EXISTS "auth_update_profile_backgrounds" ON storage.objects;
DROP POLICY IF EXISTS "auth_delete_profile_backgrounds" ON storage.objects;

CREATE POLICY "auth_select_profile_backgrounds" ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'profile-backgrounds'
    AND (
      (storage.foldername(name))[1] = auth.uid()::text
      OR (position('/' in name) = 0 AND (owner_id = auth.uid()::text OR owner_id IS NULL))
    )
  );

CREATE POLICY "auth_insert_profile_backgrounds" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'profile-backgrounds' AND (storage.foldername(name))[1] = auth.uid()::text);

CREATE POLICY "auth_update_profile_backgrounds" ON storage.objects
  FOR UPDATE TO authenticated
  USING (bucket_id = 'profile-backgrounds' AND (storage.foldername(name))[1] = auth.uid()::text)
  WITH CHECK (bucket_id = 'profile-backgrounds' AND (storage.foldername(name))[1] = auth.uid()::text);

CREATE POLICY "auth_delete_profile_backgrounds" ON storage.objects
  FOR DELETE TO authenticated
  USING (bucket_id = 'profile-backgrounds' AND (
    (storage.foldername(name))[1] = auth.uid()::text
    OR (position('/' in name) = 0 AND (owner_id = auth.uid()::text OR owner_id IS NULL))
  ));

-- Avatars: 桶 public（行内 URL 直接读取，无需 storage.objects SELECT 列举），
-- 已登录用户仅可管理自己的文件（owner 匹配或 <uid>_ 文件名前缀，
-- 客户端头像路径为 `<uid>_<timestamp>.<ext>`）
DROP POLICY IF EXISTS "avatars_public_read" ON storage.objects;
DROP POLICY IF EXISTS "avatars_auth_all" ON storage.objects;

CREATE POLICY "avatars_auth_all" ON storage.objects
  FOR ALL TO authenticated
  USING (
    bucket_id = 'avatars'
    AND (
      owner_id = auth.uid()::text
      OR name LIKE auth.uid()::text || '_%'
      OR owner_id IS NULL
    )
  )
  WITH CHECK (
    bucket_id = 'avatars'
    AND (owner_id = auth.uid()::text OR name LIKE auth.uid()::text || '_%')
  );

-- Feedback attachments: 桶与 INSERT policy 历史上在 Dashboard 手工维护（见
-- feedbackAttachmentService 上传失败时的提示），此处只管理补偿清理所需的策略。
-- 提交失败/中途失败时客户端调用 storage remove() 删除已上传附件，而 remove()
-- 需要 SELECT + DELETE 两个 policy——缺 DELETE 时被拒对象会被静默跳过（返回 200
-- 不报错），清理沦为 no-op、孤儿文件无人发现。
--
-- 策略必须按归属收敛而非放开整个 fb-% 前缀：storage 的 list()/remove() 受这两个
-- policy 管控，放开 fb-% 等于允许任何 anon key 持有者列举并批量删除全部用户附件
-- （含设备日志），"文件名含随机段不可猜"的防线会被 list() 直接绕过。
-- 客户端实际使用三种上传前缀：
--   fb-<uid前8位>/           登录用户提交前的临时前缀
--   fb-anon-<设备id前8位>/   匿名用户提交前的临时前缀（凭 x-device-id 头归属）
--   fb-<feedbackId>/         正式前缀（按 feedbacks 表归属校验）
CREATE OR REPLACE FUNCTION is_own_feedback_attachment(p_name TEXT)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    (auth.uid() IS NOT NULL
      AND p_name LIKE 'fb-' || substring(auth.uid()::text, 1, 8) || '/%')
    OR (
      COALESCE(current_setting('request.headers', true)::jsonb->>'x-device-id', '') <> ''
      AND p_name LIKE 'fb-anon-'
        || substring(current_setting('request.headers', true)::jsonb->>'x-device-id', 1, 8) || '/%'
    )
    OR EXISTS (
      SELECT 1 FROM feedbacks f
      WHERE f.id::text = substring(split_part(p_name, '/', 1) FROM 4)
        AND (
          (auth.uid() IS NOT NULL AND f.user_id = auth.uid())
          OR (
            COALESCE(current_setting('request.headers', true)::jsonb->>'x-device-id', '') <> ''
            AND f.device_id = current_setting('request.headers', true)::jsonb->>'x-device-id'
          )
        )
    );
$$;

REVOKE ALL ON FUNCTION is_own_feedback_attachment(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION is_own_feedback_attachment(TEXT) TO anon, authenticated;

DROP POLICY IF EXISTS "feedback_attachments_select" ON storage.objects;
DROP POLICY IF EXISTS "feedback_attachments_delete" ON storage.objects;

CREATE POLICY "feedback_attachments_select" ON storage.objects
  FOR SELECT TO anon, authenticated
  USING (bucket_id = 'feedback-attachments' AND is_own_feedback_attachment(name));

CREATE POLICY "feedback_attachments_delete" ON storage.objects
  FOR DELETE TO anon, authenticated
  USING (bucket_id = 'feedback-attachments' AND is_own_feedback_attachment(name));

-- ============================================================
-- 8. RPC 函数（SECURITY DEFINER + 入口 auth.uid() 检查）
-- ============================================================

-- 撤回所有旧授权（函数不存在或签名不匹配时跳过，保证全新实例也能执行）
DO $revoke_old$
BEGIN
  BEGIN
    REVOKE ALL ON FUNCTION upsert_manifest(TEXT, TIMESTAMPTZ, TEXT, TIMESTAMPTZ, TIMESTAMPTZ, REAL, REAL) FROM anon, authenticated;
  EXCEPTION WHEN undefined_function THEN NULL;
  END;
  BEGIN
    REVOKE ALL ON FUNCTION sync_pull(TIMESTAMPTZ) FROM anon, authenticated;
  EXCEPTION WHEN undefined_function THEN NULL;
  END;
  BEGIN
    REVOKE ALL ON FUNCTION sync_push(jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, text[], text[], text[], text[], text[], text, timestamptz, text, real, real, timestamptz, timestamptz) FROM anon, authenticated;
  EXCEPTION WHEN undefined_function THEN NULL;
  END;
END $revoke_old$;

-- upsert_manifest（user-scoped 计数）
CREATE OR REPLACE FUNCTION upsert_manifest(
  p_device_id TEXT,
  p_synced_at TIMESTAMPTZ,
  p_image_bucket TEXT,
  p_recharge_updated_at TIMESTAMPTZ,
  p_event_updated_at TIMESTAMPTZ,
  p_budget_monthly REAL,
  p_budget_yearly REAL
)
RETURNS void AS $fn$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  INSERT INTO sync_manifest (
    user_id, device_id, synced_at, image_bucket,
    recharge_updated_at, event_updated_at, budget_monthly, budget_yearly,
    collection_count, wishlist_count, goods_count, trash_count,
    recharge_count, event_count, image_count
  ) VALUES (
    auth.uid(), p_device_id, p_synced_at, p_image_bucket,
    p_recharge_updated_at, p_event_updated_at, p_budget_monthly, p_budget_yearly,
    (SELECT COUNT(*) FROM goods WHERE (trashed IS NULL OR trashed = 0) AND (is_wishlist IS NULL OR is_wishlist = 0) AND user_id = auth.uid()),
    (SELECT COUNT(*) FROM goods WHERE (trashed IS NULL OR trashed = 0) AND is_wishlist = 1 AND user_id = auth.uid()),
    (SELECT COUNT(*) FROM goods WHERE (trashed IS NULL OR trashed = 0) AND user_id = auth.uid()),
    (SELECT COUNT(*) FROM goods WHERE trashed = 1 AND user_id = auth.uid()),
    (SELECT COUNT(*) FROM recharge_records WHERE (deleted IS NULL OR deleted != 1) AND user_id = auth.uid()),
    (SELECT COUNT(*) FROM events WHERE (deleted IS NULL OR deleted != 1) AND user_id = auth.uid()),
    (SELECT COUNT(*) FROM storage.objects WHERE bucket_id IN ('goods-images', 'event-photos', 'profile-backgrounds')
      AND name NOT LIKE '%.emptyFolderPlaceholder'
      AND (
            (storage.foldername(name))[1] = auth.uid()::text
            OR (position('/' in name) = 0 AND owner_id = auth.uid()::text)
          ))
  )
  ON CONFLICT (user_id) DO UPDATE SET
    device_id = EXCLUDED.device_id,
    synced_at = EXCLUDED.synced_at,
    image_bucket = EXCLUDED.image_bucket,
    recharge_updated_at = EXCLUDED.recharge_updated_at,
    event_updated_at = EXCLUDED.event_updated_at,
    budget_monthly = EXCLUDED.budget_monthly,
    budget_yearly = EXCLUDED.budget_yearly,
    collection_count = EXCLUDED.collection_count,
    wishlist_count = EXCLUDED.wishlist_count,
    goods_count = EXCLUDED.goods_count,
    trash_count = EXCLUDED.trash_count,
    recharge_count = EXCLUDED.recharge_count,
    event_count = EXCLUDED.event_count,
    image_count = EXCLUDED.image_count;
END;
$fn$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- 函数重建后 ACL 重置，先撤回默认的 PUBLIC EXECUTE（含 anon）再单独授权
REVOKE ALL ON FUNCTION upsert_manifest(TEXT, TIMESTAMPTZ, TEXT, TIMESTAMPTZ, TIMESTAMPTZ, REAL, REAL) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION upsert_manifest(TEXT, TIMESTAMPTZ, TEXT, TIMESTAMPTZ, TIMESTAMPTZ, REAL, REAL) TO authenticated;

-- sync_pull（按 user_id 过滤，拒绝未登录）
CREATE OR REPLACE FUNCTION sync_pull(p_since TIMESTAMPTZ DEFAULT NULL)
RETURNS jsonb AS $fn$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  RETURN (
    SELECT jsonb_build_object(
      'manifest',     (SELECT to_jsonb(m) FROM sync_manifest m WHERE m.user_id = auth.uid()),
      'goods',        (SELECT COALESCE(jsonb_agg(to_jsonb(g)), '[]'::jsonb) FROM goods g WHERE (p_since IS NULL OR g.updated_at > p_since) AND (g.trashed IS NULL OR g.trashed = 0) AND g.user_id = auth.uid()),
      'goods_trash',  (SELECT COALESCE(jsonb_agg(to_jsonb(g)), '[]'::jsonb) FROM goods g WHERE (p_since IS NULL OR g.updated_at > p_since) AND g.trashed = 1 AND g.user_id = auth.uid()),
      'groups',       (SELECT COALESCE(jsonb_agg(to_jsonb(gg)), '[]'::jsonb) FROM goods_groups gg WHERE (p_since IS NULL OR gg.updated_at > p_since) AND (gg.deleted IS NULL OR gg.deleted != 1) AND gg.user_id = auth.uid()),
      'groups_trash', (SELECT COALESCE(jsonb_agg(to_jsonb(gg)), '[]'::jsonb) FROM goods_groups gg WHERE (p_since IS NULL OR gg.updated_at > p_since) AND gg.deleted = 1 AND gg.user_id = auth.uid()),
      'group_items',  (SELECT COALESCE(jsonb_agg(to_jsonb(ggi)), '[]'::jsonb) FROM goods_group_items ggi WHERE (p_since IS NULL OR ggi.updated_at > p_since) AND (ggi.deleted IS NULL OR ggi.deleted != 1) AND ggi.user_id = auth.uid()),
      'group_items_trash',(SELECT COALESCE(jsonb_agg(to_jsonb(ggi)), '[]'::jsonb) FROM goods_group_items ggi WHERE (p_since IS NULL OR ggi.updated_at > p_since) AND ggi.deleted = 1 AND ggi.user_id = auth.uid()),
      'recharge',     (SELECT COALESCE(jsonb_agg(to_jsonb(r)), '[]'::jsonb) FROM recharge_records r WHERE (p_since IS NULL OR r.updated_at > p_since) AND (r.deleted IS NULL OR r.deleted != 1) AND r.user_id = auth.uid()),
      'recharge_trash',(SELECT COALESCE(jsonb_agg(to_jsonb(r)), '[]'::jsonb) FROM recharge_records r WHERE (p_since IS NULL OR r.updated_at > p_since) AND r.deleted = 1 AND r.user_id = auth.uid()),
      'events',       (SELECT COALESCE(jsonb_agg(to_jsonb(e)), '[]'::jsonb) FROM events e WHERE (p_since IS NULL OR e.updated_at > p_since) AND (e.deleted IS NULL OR e.deleted != 1) AND e.user_id = auth.uid()),
      'events_trash', (SELECT COALESCE(jsonb_agg(to_jsonb(e)), '[]'::jsonb) FROM events e WHERE (p_since IS NULL OR e.updated_at > p_since) AND e.deleted = 1 AND e.user_id = auth.uid()),
      'batch_drafts', (SELECT COALESCE(jsonb_agg(to_jsonb(bd)), '[]'::jsonb) FROM batch_drafts bd WHERE (p_since IS NULL OR bd.updated_at > p_since) AND (bd.deleted IS NULL OR bd.deleted != 1) AND bd.user_id = auth.uid()),
      'batch_drafts_trash', (SELECT COALESCE(jsonb_agg(to_jsonb(bd)), '[]'::jsonb) FROM batch_drafts bd WHERE (p_since IS NULL OR bd.updated_at > p_since) AND bd.deleted = 1 AND bd.user_id = auth.uid())
    )
  );
END;
$fn$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- 函数重建后 ACL 重置，先撤回默认的 PUBLIC EXECUTE（含 anon）再单独授权
REVOKE ALL ON FUNCTION sync_pull(TIMESTAMPTZ) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION sync_pull(TIMESTAMPTZ) TO authenticated;

-- sync_push（入口 auth 检查，写入数据含 user_id）
-- 返回 { synced_at: <服务器时间> } 供客户端作为本地水位线（消除设备时钟偏移）。
-- 返回类型从 void 改为 jsonb，必须先 DROP 再 CREATE
DROP FUNCTION IF EXISTS sync_push(jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, text[], text[], text[], text[], text[], text, timestamptz, text, real, real, timestamptz, timestamptz);
DROP FUNCTION IF EXISTS sync_push(jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, text[], text[], text[], text[], text[], text[], text, timestamptz, text, real, real, timestamptz, timestamptz);
CREATE OR REPLACE FUNCTION sync_push(payload jsonb DEFAULT '{}'::jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_synced_at timestamptz := coalesce((payload->>'synced_at')::timestamptz, now());
  v_uid uuid := auth.uid();
  v_manifest_synced_at timestamptz;
  v_set text;
  v_arr jsonb;
  v_table text;
  v_collection_count bigint;
  v_wishlist_count bigint;
  v_goods_count bigint;
  v_trash_count bigint;
  v_recharge_count bigint;
  v_event_count bigint;
  v_image_count bigint;
  v_keys text[] := ARRAY['goods','goods_trash','goods_groups','goods_groups_trash',
                         'goods_group_items','goods_group_items_trash',
                         'recharge_records','recharge_records_trash',
                         'events','events_trash','batch_drafts','batch_drafts_trash'];
  -- 客户端合法写 NULL 的列：显式 NULL = 用户「清除」语义，不参与键缺失保护
  -- （目前只有 goods.points；以后新增有 NULL 语义的列必须在此登记）
  v_explicit_null_cols text[] := ARRAY['points'];
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;
  PERFORM set_config('app.is_sync_push', 'true', true);

  -- deletes
  IF coalesce(jsonb_array_length(payload->'delete_goods'), 0) > 0 THEN
    DELETE FROM goods WHERE id IN (SELECT jsonb_array_elements_text(payload->'delete_goods'));
  END IF;
  IF coalesce(jsonb_array_length(payload->'delete_groups'), 0) > 0 THEN
    DELETE FROM goods_groups WHERE id IN (SELECT jsonb_array_elements_text(payload->'delete_groups'));
  END IF;
  IF coalesce(jsonb_array_length(payload->'delete_group_items'), 0) > 0 THEN
    DELETE FROM goods_group_items WHERE id IN (SELECT jsonb_array_elements_text(payload->'delete_group_items'));
  END IF;
  IF coalesce(jsonb_array_length(payload->'delete_recharge'), 0) > 0 THEN
    DELETE FROM recharge_records WHERE id IN (SELECT jsonb_array_elements_text(payload->'delete_recharge'));
  END IF;
  IF coalesce(jsonb_array_length(payload->'delete_events'), 0) > 0 THEN
    DELETE FROM events WHERE id IN (SELECT jsonb_array_elements_text(payload->'delete_events'));
  END IF;
  IF coalesce(jsonb_array_length(payload->'delete_batch_drafts'), 0) > 0 THEN
    DELETE FROM batch_drafts WHERE id IN (SELECT jsonb_array_elements_text(payload->'delete_batch_drafts'));
  END IF;

  -- 业务行 upsert：payload 键 → 物理表；SET 列运行时生成，加列不用改这里
  -- 客户端 payload 键名（与 to*Rows 域一致）：
  --   goods / goods_trash / groups / groups_trash / group_items / group_items_trash
  --   recharge / recharge_trash / events / events_trash / batch_drafts / batch_drafts_trash
  FOR v_table, v_arr IN
    SELECT * FROM (VALUES
      ('goods',              payload->'goods'),
      ('goods',              payload->'goods_trash'),
      ('goods_groups',       payload->'groups'),
      ('goods_groups',       payload->'groups_trash'),
      ('goods_group_items',  payload->'group_items'),
      ('goods_group_items',  payload->'group_items_trash'),
      ('recharge_records',   payload->'recharge'),
      ('recharge_records',   payload->'recharge_trash'),
      ('events',             payload->'events'),
      ('events',             payload->'events_trash'),
      ('batch_drafts',       payload->'batch_drafts'),
      ('batch_drafts',       payload->'batch_drafts_trash')
    ) AS t(tab, arr)
  LOOP
    CONTINUE WHEN v_arr IS NULL OR jsonb_typeof(v_arr) IS DISTINCT FROM 'array' OR jsonb_array_length(v_arr) = 0;

    -- 键缺失保护：jsonb_populate_recordset 对行里缺失的键填 NULL。旧版本客户端的
    -- normalize* 白名单不认识新加的列（如 events.day_locations），拉取→剥字段→
    -- 内容指纹变化→diff 推送会把缺键的行盖回来，动态生成的 SET 若直接
    -- `col = EXCLUDED.col` 就会用 NULL 清掉云端新字段。改为 coalesce：缺键（NULL）
    -- 保留云端现值，客户端显式传的值照常覆盖（新客户端所有列都带键）。
    -- 例外的显式 NULL 语义列见 v_explicit_null_cols。
    SELECT string_agg(
             CASE
               WHEN c.column_name = ANY (v_explicit_null_cols)
                 THEN format('%I = EXCLUDED.%I', c.column_name, c.column_name)
               ELSE format('%I = coalesce(EXCLUDED.%I, %I.%I)', c.column_name, c.column_name, v_table, c.column_name)
             END,
             ', ')
      INTO v_set
      FROM information_schema.columns c
     WHERE c.table_schema = 'public' AND c.table_name = v_table AND c.column_name <> 'id';

    EXECUTE format(
      'INSERT INTO %I SELECT * FROM jsonb_populate_recordset(null::%I, $1)
       ON CONFLICT (id) DO UPDATE SET %s
       WHERE %I.updated_at <= EXCLUDED.updated_at',
      v_table, v_table, v_set, v_table
    ) USING v_arr;
  END LOOP;

  -- manifest 计数：goods 四个计数用一次扫描（FILTER 聚合），recharge/events 各取一次；
  -- storage.objects 的 image_count 拆成「uid 目录前缀」+「根目录 owner_id」两段可走
  -- 索引的计数再相加（与原 OR 条件语义等价，但避免对全桶做函数扫描）。
  SELECT count(*) FILTER (WHERE (trashed IS NULL OR trashed = 0) AND (is_wishlist IS NULL OR is_wishlist = 0)),
         count(*) FILTER (WHERE (trashed IS NULL OR trashed = 0) AND is_wishlist = 1),
         count(*) FILTER (WHERE (trashed IS NULL OR trashed = 0)),
         count(*) FILTER (WHERE trashed = 1)
    INTO v_collection_count, v_wishlist_count, v_goods_count, v_trash_count
    FROM goods
   WHERE user_id = v_uid;

  SELECT count(*) INTO v_recharge_count
    FROM recharge_records
   WHERE (deleted IS NULL OR deleted != 1) AND user_id = v_uid;

  SELECT count(*) INTO v_event_count
    FROM events
   WHERE (deleted IS NULL OR deleted != 1) AND user_id = v_uid;

  -- 第一段：uid 目录前缀；第二段：根目录文件按 owner_id 归属
  SELECT count(*) INTO v_image_count
    FROM storage.objects
   WHERE bucket_id IN ('goods-images', 'event-photos', 'profile-backgrounds')
     AND name LIKE v_uid::text || '/%'
     AND name NOT LIKE '%.emptyFolderPlaceholder';

  v_image_count := v_image_count + (
    SELECT count(*)
      FROM storage.objects
     WHERE bucket_id IN ('goods-images', 'event-photos', 'profile-backgrounds')
       AND position('/' IN name) = 0
       AND owner_id = v_uid::text
       AND name NOT LIKE '%.emptyFolderPlaceholder'
  );

  INSERT INTO sync_manifest (
    user_id, device_id, synced_at, image_bucket,
    recharge_updated_at, event_updated_at, budget_monthly, budget_yearly,
    collection_count, wishlist_count, goods_count, trash_count,
    recharge_count, event_count, image_count
  ) VALUES (
    v_uid,
    coalesce(payload->>'device_id', ''),
    v_synced_at,
    coalesce(payload->>'image_bucket', 'goods-images'),
    (payload->>'recharge_updated_at')::timestamptz,
    (payload->>'event_updated_at')::timestamptz,
    coalesce((payload->>'budget_monthly')::real,
             (SELECT budget_monthly FROM sync_manifest WHERE user_id = v_uid), 0),
    coalesce((payload->>'budget_yearly')::real,
             (SELECT budget_yearly FROM sync_manifest WHERE user_id = v_uid), 0),
    v_collection_count,
    v_wishlist_count,
    v_goods_count,
    v_trash_count,
    v_recharge_count,
    v_event_count,
    v_image_count
  ) ON CONFLICT (user_id) DO UPDATE SET
    device_id = EXCLUDED.device_id,
    synced_at = EXCLUDED.synced_at,
    image_bucket = EXCLUDED.image_bucket,
    recharge_updated_at = EXCLUDED.recharge_updated_at,
    event_updated_at = EXCLUDED.event_updated_at,
    budget_monthly = EXCLUDED.budget_monthly,
    budget_yearly = EXCLUDED.budget_yearly,
    collection_count = EXCLUDED.collection_count,
    wishlist_count = EXCLUDED.wishlist_count,
    goods_count = EXCLUDED.goods_count,
    trash_count = EXCLUDED.trash_count,
    recharge_count = EXCLUDED.recharge_count,
    event_count = EXCLUDED.event_count,
    image_count = EXCLUDED.image_count
  RETURNING synced_at INTO v_manifest_synced_at;

  -- 返回触发器实际写入的服务器时间：sync_manifest.synced_at 被 BEFORE 触发器
  -- set_manifest_synced_at() 强制为 now()，不能返回客户端 payload 里的 v_synced_at，
  -- 否则客户端水位线会落后于服务器，下次同步误判「远端领先」造成假冲突。
  RETURN jsonb_build_object('synced_at', v_manifest_synced_at);
END;
$fn$;


-- 函数重建后 ACL 重置，先撤回默认的 PUBLIC EXECUTE 再单独授权
REVOKE ALL ON FUNCTION sync_push(jsonb) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION sync_push(jsonb) TO authenticated;


-- ============================================================
-- SHARES TABLE (Supabase-based sharing, replaces Gist sharing)
-- ============================================================

CREATE TABLE IF NOT EXISTS shares (
  share_id TEXT PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  payload JSONB NOT NULL,
  disabled BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_shares_user_id ON shares(user_id);
CREATE INDEX IF NOT EXISTS idx_shares_created_at ON shares(created_at DESC);

-- Updated_at trigger
CREATE OR REPLACE FUNCTION set_shares_updated_at() RETURNS TRIGGER AS $fn$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$fn$ LANGUAGE plpgsql SET search_path = public;

DROP TRIGGER IF EXISTS trg_shares_updated_at ON shares;
CREATE TRIGGER trg_shares_updated_at
  BEFORE INSERT OR UPDATE ON shares
  FOR EACH ROW EXECUTE FUNCTION set_shares_updated_at();

-- RLS: 仅创建者可直查（历史 share_public_select USING(true) 允许 anon 整表导出，已收敛）；
-- 他人凭分享码取数走 get_share RPC（内部过滤 disabled）
ALTER TABLE shares ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "share_public_select" ON shares;
DROP POLICY IF EXISTS "share_select_own" ON shares;
DROP POLICY IF EXISTS "share_insert_own" ON shares;
DROP POLICY IF EXISTS "share_update_own" ON shares;
DROP POLICY IF EXISTS "share_delete_own" ON shares;

CREATE POLICY "share_select_own" ON shares
  FOR SELECT USING (auth.uid() = user_id);

CREATE POLICY "share_insert_own" ON shares
  FOR INSERT WITH CHECK (auth.uid() = user_id);

CREATE POLICY "share_update_own" ON shares
  FOR UPDATE USING (auth.uid() = user_id);

CREATE POLICY "share_delete_own" ON shares
  FOR DELETE USING (auth.uid() = user_id);

-- RPC: get_share — 他人凭分享码读取单条分享 payload 的唯一通道
-- disabled 的分享对非创建者返回 NULL（创建者本人仍可读，供分享管理页复用）
-- 返回信封 { payload, disabled }；码不存在时返回 SQL NULL，便于区分“停用”与“不存在”
CREATE OR REPLACE FUNCTION get_share(p_share_id TEXT)
RETURNS JSONB
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    CASE
      WHEN NOT EXISTS (SELECT 1 FROM shares WHERE share_id = p_share_id) THEN NULL
      ELSE jsonb_build_object(
        'disabled', COALESCE((SELECT disabled FROM shares WHERE share_id = p_share_id), false),
        'payload', (SELECT payload FROM shares s
                    WHERE s.share_id = p_share_id
                      AND (NOT COALESCE(s.disabled, false) OR s.user_id = auth.uid()))
      )
    END;
$$;

REVOKE ALL ON FUNCTION get_share(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION get_share(TEXT) TO anon, authenticated;


-- ============================================================
-- RPC: append_feedback_followup — 原子追加反馈回复
-- 归属校验：anon/authenticated 只能给自己的反馈追加（身份取自 auth.uid()，
-- 匿名提交场景用 x-device-id 头匹配 device_id），p_user_id/p_role 传参一律忽略、
-- role 强制为 user；admin 回复走 service_role 调用，信任传参
-- ============================================================
-- 历史版本的同名函数签名可能与本定义不同：CREATE OR REPLACE 只替换同签名函数，
-- 签名不同会作为重载并存（旧的无校验版本仍可被调用），先清除全部同名重载再重建
DO $do$
DECLARE
  r RECORD;
BEGIN
  FOR r IN
    SELECT p.oid::regprocedure AS sig
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname = 'append_feedback_followup'
  LOOP
    EXECUTE format('DROP FUNCTION %s', r.sig);
  END LOOP;
END $do$;

CREATE OR REPLACE FUNCTION append_feedback_followup(
  p_feedback_id TEXT,
  p_user_id UUID,
  p_content TEXT,
  p_role TEXT DEFAULT 'user',
  p_attachments JSONB DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_is_service BOOLEAN := (auth.role() = 'service_role');
  v_user_id UUID;
  v_role TEXT;
  v_device_id TEXT;
  v_is_owner BOOLEAN;
  new_followup JSONB;
BEGIN
  IF v_is_service THEN
    -- 管理端：信任传入的身份与角色
    v_user_id := p_user_id;
    v_role := COALESCE(NULLIF(p_role, ''), 'admin');
  ELSE
    -- 普通调用：身份取自令牌 / 设备头，角色强制为 user
    v_user_id := auth.uid();
    v_role := 'user';
    v_device_id := current_setting('request.headers', true)::jsonb->>'x-device-id';

    SELECT EXISTS (
      SELECT 1 FROM feedbacks
      WHERE id::text = p_feedback_id
        AND (
          (v_user_id IS NOT NULL AND user_id = v_user_id)
          OR (v_device_id IS NOT NULL AND v_device_id != '' AND device_id = v_device_id)
        )
    ) INTO v_is_owner;

    IF NOT v_is_owner THEN
      RAISE EXCEPTION 'Not allowed to reply to this feedback';
    END IF;
  END IF;

  new_followup := jsonb_build_object(
    'id', gen_random_uuid()::text,
    'user_id', v_user_id,
    'content', p_content,
    'role', v_role,
    'attachments', COALESCE(p_attachments, '[]'::jsonb),
    'created_at', now()::text
  );

  -- admin 回复：首条写入主回复位 admin_reply（不重复进 followups），后续回复只进
  -- followups；user 回复只进 followups。单条 UPDATE 借行锁保证并发下首条回复不
  -- 丢失也不重复（同一语句内各 SET 表达式基于同一次行快照求值）
  IF v_role = 'admin' THEN
    UPDATE feedbacks
    SET admin_reply    = COALESCE(NULLIF(admin_reply, ''), p_content),
        admin_reply_at = COALESCE(admin_reply_at, now()),
        followups      = CASE
                           WHEN admin_reply IS NOT NULL AND admin_reply <> '' THEN
                             COALESCE(followups, '[]'::jsonb) || new_followup
                           ELSE followups
                         END,
        updated_at     = now()
    WHERE id::text = p_feedback_id;
  ELSE
    -- 单语句原子追加，避免并发追加时读改写竞态丢失回复
    UPDATE feedbacks
    SET followups = COALESCE(followups, '[]'::jsonb) || new_followup,
        updated_at = now()
    WHERE id::text = p_feedback_id;
  END IF;

  RETURN new_followup;
END;
$$;

REVOKE ALL ON FUNCTION append_feedback_followup(TEXT, UUID, TEXT, TEXT, JSONB) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION append_feedback_followup(TEXT, UUID, TEXT, TEXT, JSONB) TO anon;
GRANT EXECUTE ON FUNCTION append_feedback_followup(TEXT, UUID, TEXT, TEXT, JSONB) TO authenticated;
-- 管理端 admin 回复经 service_role 调用，显式授权、不依赖默认权限配置
GRANT EXECUTE ON FUNCTION append_feedback_followup(TEXT, UUID, TEXT, TEXT, JSONB) TO service_role;


-- ============================================================
-- REALTIME: Enable REPLICA IDENTITY for targeted Realtime
-- ============================================================
-- Required for Supabase Realtime to filter by RLS (only send
-- changes to users who own the row). Without this, all
-- subscribers receive all changes regardless of user_id.

ALTER TABLE goods REPLICA IDENTITY FULL;
ALTER TABLE events REPLICA IDENTITY FULL;
ALTER TABLE recharge_records REPLICA IDENTITY FULL;
ALTER TABLE goods_groups REPLICA IDENTITY FULL;
ALTER TABLE goods_group_items REPLICA IDENTITY FULL;
ALTER TABLE batch_drafts REPLICA IDENTITY FULL;
-- 收藏馆背景 / 预设：单行整块 LWW，其它设备要能实时收到通知后增量 pull
ALTER TABLE sync_presets REPLICA IDENTITY FULL;


-- ============================================================
-- 9. OTA Bundles — Web Bundle OTA 更新分发（替代 GitHub Pages）
-- ============================================================

CREATE TABLE IF NOT EXISTS ota_releases (
  id            BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  channel       TEXT NOT NULL DEFAULT 'stable'
                CHECK (channel IN ('stable', 'beta')),
  type          TEXT NOT NULL DEFAULT 'web_bundle'
                CHECK (type IN ('web_bundle', 'apk')),
  version       TEXT NOT NULL,
  storage_path  TEXT NOT NULL,
  file_size     BIGINT NOT NULL DEFAULT 0,
  sha256        TEXT NOT NULL,
  auth_sig      TEXT,
  min_native_version TEXT,
  update_level  TEXT NOT NULL DEFAULT 'prompt'
                CHECK (update_level IN ('force', 'prompt', 'silent')),
  notes         TEXT,
  published_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_ota_releases_channel_published
  ON ota_releases(channel, published_at DESC);

-- 同频道同类型版本号唯一：发布 upsert 用 on_conflict=channel,type,version
CREATE UNIQUE INDEX IF NOT EXISTS idx_ota_releases_channel_type_version
  ON ota_releases(channel, type, version);

-- 允许 type='apk'（ALTER 兼容已存在的表）
ALTER TABLE ota_releases DROP CONSTRAINT IF EXISTS ota_releases_type_check;
ALTER TABLE ota_releases ADD CONSTRAINT ota_releases_type_check
  CHECK (type IN ('web_bundle', 'apk'));

-- RLS: anon/public 可读（客户端查询最新版本），service_role 全权（CI 写入）
ALTER TABLE ota_releases ENABLE ROW LEVEL SECURITY;

CREATE POLICY "ota_releases_public_select" ON ota_releases FOR SELECT USING (true);

CREATE POLICY "ota_releases_service_all" ON ota_releases FOR ALL
  USING (auth.role() = 'service_role')
  WITH CHECK (auth.role() = 'service_role');

GRANT SELECT ON ota_releases TO anon, authenticated;

-- Storage bucket: ota-releases（公开读取，service_role 写入）
INSERT INTO storage.buckets (id, name, public)
VALUES ('ota-releases', 'ota-releases', true)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "ota_releases_public_read" ON storage.objects;
DROP POLICY IF EXISTS "ota_releases_service_all" ON storage.objects;

-- 不建公开 SELECT 列举策略：桶 public，客户端/网页走公共 URL 下载无需
-- storage.objects 的 SELECT；上传/管理由 service_role 执行（绕过 RLS 或下策）

CREATE POLICY "ota_releases_service_all" ON storage.objects
  FOR ALL USING (bucket_id = 'ota-releases' AND auth.role() = 'service_role')
  WITH CHECK (bucket_id = 'ota-releases' AND auth.role() = 'service_role');

-- ── 存量库增量迁移（新装库可跳过；已部署实例请单独执行）────────────────
-- ota_releases.auth_sig：资源包发布认证签名（见 supabase-migration-ota-auth-sig.sql）
ALTER TABLE ota_releases ADD COLUMN IF NOT EXISTS auth_sig TEXT;

-- ota_releases 去重 + 唯一索引（见 supabase-migration-ota-release-unique.sql）
DELETE FROM ota_releases a
USING ota_releases b
WHERE a.channel = b.channel
  AND a.type = b.type
  AND a.version = b.version
  AND a.id < b.id;
CREATE UNIQUE INDEX IF NOT EXISTS idx_ota_releases_channel_type_version
  ON ota_releases(channel, type, version);

-- goods.shipping_events：多笔运费事件 [{date, fee}]
ALTER TABLE goods ADD COLUMN IF NOT EXISTS shipping_events JSONB DEFAULT '[]'::jsonb;

-- PostgREST schema cache（改函数后必刷）
NOTIFY pgrst, 'reload schema';

-- ============================================================
-- 16. 行级预设 / 收藏馆背景同步（新增安装必跑；存量库用
--     supabase/supabase-migration-sync-row-tables.sql + sync-pull-row-domains）
-- ============================================================

ALTER TABLE sync_preset_rows ENABLE ROW LEVEL SECURITY;
ALTER TABLE collection_profiles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS sync_preset_rows_select_own ON sync_preset_rows;
DROP POLICY IF EXISTS sync_preset_rows_insert_own ON sync_preset_rows;
DROP POLICY IF EXISTS sync_preset_rows_update_own ON sync_preset_rows;
DROP POLICY IF EXISTS sync_preset_rows_delete_own ON sync_preset_rows;
CREATE POLICY sync_preset_rows_select_own ON sync_preset_rows
  FOR SELECT TO authenticated USING ((select auth.uid()) = user_id);
CREATE POLICY sync_preset_rows_insert_own ON sync_preset_rows
  FOR INSERT TO authenticated WITH CHECK ((select auth.uid()) = user_id);
CREATE POLICY sync_preset_rows_update_own ON sync_preset_rows
  FOR UPDATE TO authenticated USING ((select auth.uid()) = user_id)
  WITH CHECK ((select auth.uid()) = user_id);
CREATE POLICY sync_preset_rows_delete_own ON sync_preset_rows
  FOR DELETE TO authenticated USING ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS collection_profiles_select_own ON collection_profiles;
DROP POLICY IF EXISTS collection_profiles_insert_own ON collection_profiles;
DROP POLICY IF EXISTS collection_profiles_update_own ON collection_profiles;
DROP POLICY IF EXISTS collection_profiles_delete_own ON collection_profiles;
CREATE POLICY collection_profiles_select_own ON collection_profiles
  FOR SELECT TO authenticated USING ((select auth.uid()) = user_id);
CREATE POLICY collection_profiles_insert_own ON collection_profiles
  FOR INSERT TO authenticated WITH CHECK ((select auth.uid()) = user_id);
CREATE POLICY collection_profiles_update_own ON collection_profiles
  FOR UPDATE TO authenticated USING ((select auth.uid()) = user_id)
  WITH CHECK ((select auth.uid()) = user_id);
CREATE POLICY collection_profiles_delete_own ON collection_profiles
  FOR DELETE TO authenticated USING ((select auth.uid()) = user_id);

REVOKE ALL ON public.sync_preset_rows FROM anon;
REVOKE ALL ON public.collection_profiles FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.sync_preset_rows TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.collection_profiles TO authenticated;

ALTER TABLE sync_preset_rows REPLICA IDENTITY FULL;
ALTER TABLE collection_profiles REPLICA IDENTITY FULL;
DO $realtime_rows$
BEGIN
  BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE sync_preset_rows;
  EXCEPTION WHEN duplicate_object THEN NULL; WHEN undefined_object THEN NULL; END;
  BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE collection_profiles;
  EXCEPTION WHEN duplicate_object THEN NULL; WHEN undefined_object THEN NULL; END;
END
$realtime_rows$;

CREATE OR REPLACE FUNCTION public.sync_push_rows(
  p_preset_rows        JSONB DEFAULT '[]'::jsonb,
  p_collection_profiles JSONB DEFAULT '[]'::jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $fn_rows$
DECLARE
  v_now TIMESTAMPTZ := now();
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  INSERT INTO public.sync_preset_rows (
    user_id, domain, id, payload, sort_order, deleted, synced_by, updated_at
  )
  SELECT auth.uid(), r.domain, r.id, COALESCE(r.payload, '{}'::jsonb),
         COALESCE(r.sort_order, 0), COALESCE(r.deleted, 0),
         COALESCE(r.synced_by, ''), COALESCE(r.updated_at, v_now)
  FROM jsonb_to_recordset(COALESCE(p_preset_rows, '[]'::jsonb)) AS r(
    domain TEXT, id TEXT, payload JSONB, sort_order INTEGER,
    deleted INTEGER, synced_by TEXT, updated_at TIMESTAMPTZ
  )
  WHERE r.domain IN ('category', 'ip', 'character', 'character_binding', 'storage_location', 'event_type', 'custom_field')
    AND NULLIF(r.id, '') IS NOT NULL
  ON CONFLICT (user_id, domain, id) DO UPDATE SET
    payload = EXCLUDED.payload,
    sort_order = EXCLUDED.sort_order,
    deleted = EXCLUDED.deleted,
    synced_by = EXCLUDED.synced_by,
    updated_at = EXCLUDED.updated_at
  WHERE sync_preset_rows.updated_at <= EXCLUDED.updated_at;

  INSERT INTO public.collection_profiles (
    user_id, id, kind, items, rotation, theme, deleted, synced_by, updated_at
  )
  SELECT auth.uid(), r.id, COALESCE(r.kind, 'ip'), COALESCE(r.items, '[]'::jsonb),
         COALESCE(r.rotation, '{}'::jsonb), COALESCE(r.theme, '{}'::jsonb),
         COALESCE(r.deleted, 0), COALESCE(r.synced_by, ''), COALESCE(r.updated_at, v_now)
  FROM jsonb_to_recordset(COALESCE(p_collection_profiles, '[]'::jsonb)) AS r(
    id TEXT, kind TEXT, items JSONB, rotation JSONB, theme JSONB,
    deleted INTEGER, synced_by TEXT, updated_at TIMESTAMPTZ
  )
  WHERE NULLIF(r.id, '') IS NOT NULL AND r.kind IN ('ip', 'character')
  ON CONFLICT (user_id, id) DO UPDATE SET
    kind = EXCLUDED.kind,
    items = EXCLUDED.items,
    rotation = EXCLUDED.rotation,
    theme = EXCLUDED.theme,
    deleted = EXCLUDED.deleted,
    synced_by = EXCLUDED.synced_by,
    updated_at = EXCLUDED.updated_at
  WHERE collection_profiles.updated_at <= EXCLUDED.updated_at;

  RETURN jsonb_build_object('synced_at', v_now);
END;
$fn_rows$;

REVOKE ALL ON FUNCTION public.sync_push_rows(JSONB, JSONB) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.sync_push_rows(JSONB, JSONB) TO authenticated;

-- 5 参数 sync_pull：行级预设/背景使用独立 since 水位，不再被全局 manifest 挡住
DROP FUNCTION IF EXISTS public.sync_pull(timestamptz, text, text);
DROP FUNCTION IF EXISTS public.sync_pull(timestamptz);
DROP FUNCTION IF EXISTS public.sync_pull(timestamptz, text, text, timestamptz, timestamptz);

CREATE OR REPLACE FUNCTION public.sync_pull(
  p_since         timestamptz DEFAULT NULL,
  p_device_id     text        DEFAULT '',
  p_source        text        DEFAULT '',
  p_preset_since  timestamptz DEFAULT NULL,
  p_profile_since timestamptz DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn_pull_rows$
DECLARE
  v_result jsonb;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  v_result := (
    SELECT jsonb_build_object(
      'manifest', (SELECT to_jsonb(m) FROM sync_manifest m WHERE m.user_id = auth.uid()),
      'goods', (SELECT coalesce(jsonb_agg(to_jsonb(g)), '[]'::jsonb) FROM goods g WHERE (p_since IS NULL OR g.updated_at > p_since) AND (g.trashed IS NULL OR g.trashed = 0) AND g.user_id = auth.uid()),
      'goods_trash', (SELECT coalesce(jsonb_agg(to_jsonb(g)), '[]'::jsonb) FROM goods g WHERE (p_since IS NULL OR g.updated_at > p_since) AND g.trashed = 1 AND g.user_id = auth.uid()),
      'groups', (SELECT coalesce(jsonb_agg(to_jsonb(gg)), '[]'::jsonb) FROM goods_groups gg WHERE (p_since IS NULL OR gg.updated_at > p_since) AND (gg.deleted IS NULL OR gg.deleted != 1) AND gg.user_id = auth.uid()),
      'groups_trash', (SELECT coalesce(jsonb_agg(to_jsonb(gg)), '[]'::jsonb) FROM goods_groups gg WHERE (p_since IS NULL OR gg.updated_at > p_since) AND gg.deleted = 1 AND gg.user_id = auth.uid()),
      'group_items', (SELECT coalesce(jsonb_agg(to_jsonb(ggi)), '[]'::jsonb) FROM goods_group_items ggi WHERE (p_since IS NULL OR ggi.updated_at > p_since) AND (ggi.deleted IS NULL OR ggi.deleted != 1) AND ggi.user_id = auth.uid()),
      'group_items_trash',(SELECT coalesce(jsonb_agg(to_jsonb(ggi)), '[]'::jsonb) FROM goods_group_items ggi WHERE (p_since IS NULL OR ggi.updated_at > p_since) AND ggi.deleted = 1 AND ggi.user_id = auth.uid()),
      'recharge', (SELECT coalesce(jsonb_agg(to_jsonb(r)), '[]'::jsonb) FROM recharge_records r WHERE (p_since IS NULL OR r.updated_at > p_since) AND (r.deleted IS NULL OR r.deleted != 1) AND r.user_id = auth.uid()),
      'recharge_trash',(SELECT coalesce(jsonb_agg(to_jsonb(r)), '[]'::jsonb) FROM recharge_records r WHERE (p_since IS NULL OR r.updated_at > p_since) AND r.deleted = 1 AND r.user_id = auth.uid()),
      'events', (SELECT coalesce(jsonb_agg(to_jsonb(e)), '[]'::jsonb) FROM events e WHERE (p_since IS NULL OR e.updated_at > p_since) AND (e.deleted IS NULL OR e.deleted != 1) AND e.user_id = auth.uid()),
      'events_trash', (SELECT coalesce(jsonb_agg(to_jsonb(e)), '[]'::jsonb) FROM events e WHERE (p_since IS NULL OR e.updated_at > p_since) AND e.deleted = 1 AND e.user_id = auth.uid()),
      'batch_drafts', (SELECT coalesce(jsonb_agg(to_jsonb(bd)), '[]'::jsonb) FROM batch_drafts bd WHERE (p_since IS NULL OR bd.updated_at > p_since) AND (bd.deleted IS NULL OR bd.deleted != 1) AND bd.user_id = auth.uid()),
      'batch_drafts_trash', (SELECT coalesce(jsonb_agg(to_jsonb(bd)), '[]'::jsonb) FROM batch_drafts bd WHERE (p_since IS NULL OR bd.updated_at > p_since) AND bd.deleted = 1 AND bd.user_id = auth.uid()),
      'preset_rows', (SELECT coalesce(jsonb_agg(to_jsonb(pr) ORDER BY pr.updated_at, pr.domain, pr.id), '[]'::jsonb) FROM sync_preset_rows pr WHERE (p_preset_since IS NULL OR pr.updated_at > p_preset_since) AND pr.deleted IS DISTINCT FROM 1 AND pr.user_id = auth.uid()),
      'preset_rows_trash', (SELECT coalesce(jsonb_agg(to_jsonb(pr) ORDER BY pr.updated_at, pr.domain, pr.id), '[]'::jsonb) FROM sync_preset_rows pr WHERE (p_preset_since IS NULL OR pr.updated_at > p_preset_since) AND pr.deleted = 1 AND pr.user_id = auth.uid()),
      'collection_profiles', (SELECT coalesce(jsonb_agg(to_jsonb(cp) ORDER BY cp.updated_at, cp.id), '[]'::jsonb) FROM collection_profiles cp WHERE (p_profile_since IS NULL OR cp.updated_at > p_profile_since) AND cp.deleted IS DISTINCT FROM 1 AND cp.user_id = auth.uid()),
      'collection_profiles_trash', (SELECT coalesce(jsonb_agg(to_jsonb(cp) ORDER BY cp.updated_at, cp.id), '[]'::jsonb) FROM collection_profiles cp WHERE (p_profile_since IS NULL OR cp.updated_at > p_profile_since) AND cp.deleted = 1 AND cp.user_id = auth.uid())
    )
  );
  RETURN v_result;
END;
$fn_pull_rows$;

REVOKE ALL ON FUNCTION public.sync_pull(timestamptz, text, text, timestamptz, timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.sync_pull(timestamptz, text, text, timestamptz, timestamptz) TO authenticated;

NOTIFY pgrst, 'reload schema';
