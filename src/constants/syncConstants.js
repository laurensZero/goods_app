// 集中管理同步相关常量（协议版本）

// Sync payload / manifest protocol versions
export const SYNC_PAYLOAD_VERSION = 7
export const RECHARGE_PAYLOAD_VERSION = 1
export const EVENT_PAYLOAD_VERSION = 3
export const EVENT_DATA_VERSION = 2
export const MANIFEST_VERSION = 1

// 同步数据格式版本：当 goods/events/recharge/groups/batch_drafts 行内字段增删（即 normalize*
// 白名单变化）使旧版本拉取时会丢弃新字段时，必须 bump 此版本。App 升级（APK 与 capgo OTA
// 都会更新 JS bundle，此常量随之变化）后，若持久化版本低于当前版本，首次同步/拉取会强制全量
// 重拉并按 >= 重放相等时间戳的远端行，回填旧版本提前吸收（字段被丢弃、水位线已越过）的字段。
// v4: statusTimeline.unitIndexes；v5: events.tracks.note
// v6: 收藏待补邮/待补款复用 saleAt/saleReminder*
// v7: batch_drafts 同步域
// v8: （内测中间态，未上架）曾短暂规划 goods.sortOrder / customSortOrder 多列
// v9: goods.manualOrders JSON —— 主列表手动序唯一字段
//     { custom, createdAt, acquiredAt, name, price }
//     发布前：supabase/supabase-migration-goods-manual-orders.sql
//     + setup.sql 中含 manual_orders 的 sync_push。
//     正式用户无中间列；守卫测试要求 BUSINESS_KEYS 变更时数值必须大于上次 bump。
// v10: events.selectedDates JSON —— 活动日期可选不连续的单独几天；
//      空数组表示 startDate~endDate 连续区间。发布前执行
//      supabase/supabase-migration-event-selected-dates.sql。
// v11: goods.size TEXT —— 尺寸单行文本（如「58mm」「约15×20cm」）。发布前执行
//      supabase/supabase-migration-goods-size.sql。
// v12: events.dates JSON array replaces startDate/endDate/selectedDates. Run
//      supabase/supabase-migration-event-dates.sql before release.
// v13: goods.images[i].edit / editSourceUri / editSourceCloudFileName —— 图片外框「二次编辑」
//      的配方与去框底图引用（images 是已同步的 JSON 列，无需云端迁移）。
//      旧版本归一化会剥掉这三个字段并把行写回云端，故必须强制一次全量重拉。
//      见 docs/frame-reedit-plan.md 阶段二。
// v14: goods.customFields JSON —— 用户自定义字段的值 { <defId>: string }，
//      定义列表随 sync_preset_rows.custom_field 同步。发布前执行
//      supabase/supabase-migration-goods-custom-fields.sql；presets 推送链路
//      见 docs/goods-custom-fields-plan.md（前置验证）。
// v15: goods.starred BOOLEAN —— 星标谷子（0/1），支持一键筛选与批量加星。
//      旧版本归一化会丢弃该字段并越过水位线，升级后需全量回填。
//      发布前执行 supabase/supabase-migration-goods-starred.sql（先迁库再发版）。
// v16: events.tracks[].bilibiliPage / bilibiliPageList —— B 站分P页码与合并连播列表
//      （tracks 是 JSONB 列，无需云端迁移）。
//      旧版本 normalizeTracks 会剥掉该子字段并整行写回云端，必须强制一次全量重拉。
// v17: presets / collection profiles migrated to row-level tables with tombstones.
// v18: row-level cutover bootstrap — existing devices must replay the full
// preset/profile tables once because their old global watermark may already
// be newer than rows written during the migration.
// v19: sync_preset_rows 的 character 行 id 由「纯名字」改为 (ip,name) 复合键
//      `ip::name`（无 IP 为 `::名字`），这样不同 IP 下的同名角色能各自成行、
//      不再互相覆盖。升级后首次同步会全量重拉预设行。
//      旧行由服务端一次性批量重建（客户端只读、不做重建）：
//      上线前先执行 supabase/supabase-migration-character-ip-identity.sql，把云端残留的
//      「纯名字」行改成 `ip::名字`（该名字已有新行则删旧行，旧墓碑行直接删）。
//      有本地预设备份时，用 supabase/data-fix-character-rows-*.sql 按备份重建更准确。
// v20: 新增预设行 domain character_binding（角色名绑定组，payload {id, names}）。
//      绑定行推送晚于其它设备的预设水位时，增量拉取永远够不到这些行，
//      必须 bump 触发全量重拉预设行。配套云端迁移：
//      supabase/supabase-migration-character-binding-domain.sql（CHECK 约束放开，未执行则推送被拒）。
// v21: 同步字段变更（细节见 commit message）
// v22: 新增 events.bilibiliUploaders JSON 字段。
// v23: events.bilibiliUploaders 只同步 B 站 UID；昵称、头像、签名、认证和粉丝数
//      改为详情页按 UID 拉取并保存在本机缓存，不再进入云端活动数据。
// v24: 恢复同步完整快照（mid/name/avatar/sign/fans/official）。v23 在换设备或
//      B 站接口被风控时头像/昵称会缺失，且本机活动行也被裁剪成只剩 UID。
// v25: 新增 events.rating JSON —— 活动自评（各维度原始分、不适用项、感受记录）。
//      发布前执行 supabase/supabase-migration-event-rating.sql；综合分不入库。
// v26: 活动中的 B 站创作者重新改为只同步 UID；资料移到本机缓存，详情页最多每日刷新一次。
export const SYNC_SCHEMA_VERSION = 26

// 其它可共享的同步相关常量
export const IMAGE_FILE_PREFIX = 'goods-image__'
export const EVENT_COVER_PREFIX = 'event-cover__'
export const EVENT_PHOTO_PREFIX = 'event-photo__'
export const RECHARGE_IMAGE_PREFIX = 'recharge-image__'
export const BATCH_DRAFT_IMAGE_PREFIX = 'batch-draft-image__'
// 收藏馆背景图：单独一个 storage bucket（profile-backgrounds），每条背景有 phone/tablet
// 两个尺寸变体，文件名里带条目 id 供孤儿回收做归属校验
export const PROFILE_BACKGROUND_PREFIX = 'profile-bg__'
// 所有同步域单图上限：超过才在推送前压缩。4MB 保留更多画质（背景图/谷子大图更清晰），
// 代价是上传流量与 Web 端 data URL 体积更大。
export const IMAGE_FILE_SIZE_LIMIT = 4 * 1024 * 1024

// 增量拉取重叠窗口：since 水位回退该时长再查询，吸收设备间时钟偏移
// （行内 updated_at 是客户端时间戳）；合并为幂等 LWW，多拉无害
export const PULL_CLOCK_OVERLAP_MS = 10 * 60 * 1000
