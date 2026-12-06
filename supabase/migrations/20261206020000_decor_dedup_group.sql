-- 手工「绑定同图」：管理台把两条视觉相同、但文件名 hash / 感知哈希都对不上的条目
-- 绑成一组（例如 HoYoLAB 与米游社各发一次、dhash 差 1 位的新挂件）。
--
-- 客户端读取后按 dedup_group 去重（保留优先级：动图 > 米游社 > 先出现的），
-- 空串 = 未绑定，行为与之前完全一致。
--
-- 管理台「同图组」仍以 content_key / pixel_hash 自动标注；dedup_group 是人工兜底，
-- 三者任一命中即视为同一组（见 admin/src/sections/DecorSection.vue）。
ALTER TABLE mhy_decor_pendants
  ADD COLUMN IF NOT EXISTS dedup_group TEXT NOT NULL DEFAULT '';

ALTER TABLE mhy_reply_bubbles
  ADD COLUMN IF NOT EXISTS dedup_group TEXT NOT NULL DEFAULT '';

CREATE INDEX IF NOT EXISTS idx_mhy_decor_pendants_dedup
  ON mhy_decor_pendants (dedup_group) WHERE dedup_group <> '';
CREATE INDEX IF NOT EXISTS idx_mhy_reply_bubbles_dedup
  ON mhy_reply_bubbles (dedup_group) WHERE dedup_group <> '';
