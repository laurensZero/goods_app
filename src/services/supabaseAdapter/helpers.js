// src/services/supabaseAdapter/helpers.js
// Shared constants and utility functions for Supabase adapter

import { camelToSnake, toSnakeCase } from '@/utils/sync/columnMapping'
import { asyncBuildComparableRecordMap, getItemTimestamp, resolveGoodsTrashMaps } from '@/utils/sync/shared'
import { withRetry } from '@/services/sync/syncRetry'
import i18n from '@/locales'
import { normalizeBilibiliUploaderIds } from '@/utils/bilibili/users'
import { normalizeEventRating } from '@/utils/events/rating'

// ── Column definitions ──

// 各表同步字段的唯一登记处：业务字段数组（camelCase）。两个白名单都从它派生：
//   COLS        = 业务字段 + ['syncedBy', 'userId']          —— push 白名单（pickCols 过滤）
//   SELECT_COLS = 业务字段 snake_case 投影 + 各表服务器生成列 —— pull 显式 select
// 派生从源头消除「白名单加了、SELECT 串忘了」的双表漂移。
// 新增同步字段的完整配套（store 清洗 / 云端迁移 / SYNC_SCHEMA_VERSION / 本地 SQLite）各表流程相同：
// 云端迁移 SQL 与 supabase-setup.sql 同步加列（存量库没有该列时 SELECT_COLS 显式 select
// 会报错、该表域同步整体失败，必须先迁移再发版）、本地 SQLite 建表/INSERT/读取/migrations、
// bump src/constants/syncConstants.js 的 SYNC_SCHEMA_VERSION——syncColumnConsistency 测试兜底防漏。

// goods：业务字段。trashed 不在 push 白名单（由 toGoodsRows 的 isTrash 桶路由参数决定），
// 但 pull 侧要读回分桶，归入 SELECT 的服务器生成列。
// goods：业务字段。手动序统一放在 manualOrders JSON：
// { custom, createdAt, acquiredAt, name, price } —— custom=自定义完整序，其余=各模式同键次级序
// 自定义字段值统一放在 customFields JSON：{ <defId>: string }（键 = sync_preset_rows.custom_field 的 id）
export const GOODS_BUSINESS_KEYS = ['id', 'name', 'category', 'ip', 'goodsId', 'isWishlist', 'characters', 'tags', 'storageLocation', 'variant', 'size', 'price', 'actualPrice', 'acquiredAt', 'saleAt', 'saleReminderEnabled', 'saleReminderOffsets', 'unitAcquiredAtList', 'unitActualPriceList', 'unitCharacterList', 'unitCollectStatusList', 'images', 'tracks', 'note', 'quantity', 'points', 'currency', 'actualPriceCurrency', 'collectStatus', 'shippingFee', 'shippingEvents', 'sellPrice', 'sellPlatform', 'sellFee', 'sellDate', 'unitSaleInfoList', 'statusTimeline', 'manualOrders', 'customFields', 'starred']
export const GOODS_COLS = [...GOODS_BUSINESS_KEYS, 'syncedBy', 'userId']
export const GOODS_JSON_OBJECT_KEYS = ['manualOrders', 'customFields']
export const GOODS_SELECT_COLS = [...GOODS_BUSINESS_KEYS.map(camelToSnake), 'trashed', 'updated_at', 'user_id'].join(', ')

// recharge：deleted 同 trashed——push 侧由 toRechargeRow 显式写入，pull 侧需要读回
export const RECHARGE_BUSINESS_KEYS = ['id', 'game', 'itemName', 'amount', 'chargedAt', 'note', 'image']
export const RECHARGE_COLS = [...RECHARGE_BUSINESS_KEYS, 'syncedBy', 'userId']
export const RECHARGE_SELECT_COLS = [...RECHARGE_BUSINESS_KEYS.map(camelToSnake), 'deleted', 'updated_at', 'user_id'].join(', ')

export const GOODS_GROUP_BUSINESS_KEYS = ['id', 'name', 'type', 'summaryMode', 'totalAmount', 'currency', 'coverMode', 'coverItemId', 'displayMode', 'note', 'deleted']
export const GOODS_GROUP_COLS = [...GOODS_GROUP_BUSINESS_KEYS, 'syncedBy', 'userId']
export const GOODS_GROUP_SELECT_COLS = [...GOODS_GROUP_BUSINESS_KEYS.map(camelToSnake), 'updated_at', 'created_at', 'user_id'].join(', ')

export const GOODS_GROUP_ITEM_BUSINESS_KEYS = ['id', 'groupId', 'goodsId', 'sortOrder', 'deleted']
export const GOODS_GROUP_ITEM_COLS = [...GOODS_GROUP_ITEM_BUSINESS_KEYS, 'syncedBy', 'userId']
export const GOODS_GROUP_ITEM_SELECT_COLS = [...GOODS_GROUP_ITEM_BUSINESS_KEYS.map(camelToSnake), 'updated_at', 'created_at', 'user_id'].join(', ')

// events：业务字段。JSONB 数组字段额外登记在 EVENT_JSON_KEYS（reader 拉回后自动
// safeParseJsonArray）；coverImageData 是对象，由 reader 单独处理，不在此列
export const EVENT_BUSINESS_KEYS = ['id', 'name', 'type', 'dates', 'location', 'city', 'latitude', 'longitude', 'description', 'coverImage', 'coverImageData', 'photos', 'ticketPrice', 'ticketType', 'seatInfo', 'dayTicketList', 'dayLocations', 'otherExpenses', 'tracks', 'linkedGoodsIds', 'tags', 'bilibiliUploaders', 'rating', 'deleted']
export const EVENT_COLS = [...EVENT_BUSINESS_KEYS, 'syncedBy', 'userId']
// rating 是 JSON 对象，reader 单独解析（同 coverImageData），不放进数组键清单
export const EVENT_JSON_KEYS = ['photos', 'dates', 'dayTicketList', 'dayLocations', 'otherExpenses', 'tracks', 'linkedGoodsIds', 'tags', 'bilibiliUploaders']
export const EVENT_SELECT_COLS = [...EVENT_BUSINESS_KEYS.map(camelToSnake), 'updated_at', 'created_at', 'user_id'].join(', ')

// batch_drafts：批量添加草稿（collection / wishlist 两槽）。
// deleted 不在 push 白名单——由 toBatchDraftRow 按桶显式写入；pull 侧 SELECT 读回分桶。
// items 为 JSON 数组（队列项），reader 走 BATCH_DRAFT_JSON_KEYS；defaults 是对象，reader 单独解析。
export const BATCH_DRAFT_BUSINESS_KEYS = ['id', 'slot', 'batchId', 'isWishlist', 'items', 'defaults']
export const BATCH_DRAFT_COLS = [...BATCH_DRAFT_BUSINESS_KEYS, 'syncedBy', 'userId']
export const BATCH_DRAFT_JSON_KEYS = ['items']
export const BATCH_DRAFT_SELECT_COLS = [...BATCH_DRAFT_BUSINESS_KEYS.map(camelToSnake), 'deleted', 'updated_at', 'user_id'].join(', ')

// ── Primitive helpers ──

export function pickCols(item, allowed) {
  const result = {}
  for (const key of allowed) {
    if (item[key] !== undefined) result[key] = item[key]
  }
  return result
}

// Convert millisecond timestamp or ISO string to ISO string for TIMESTAMPTZ columns
export function toTimestamp(val) {
  if (typeof val === 'string' && val.includes('T')) return val
  const ms = typeof val === 'number' ? val : Number(val) || Date.now()
  return new Date(ms).toISOString()
}

// Normalize Supabase TIMESTAMPTZ string to ms timestamp (matches local data format)
export function normalizeTimestamp(val) {
  if (val == null || val === '') return Date.now()
  if (typeof val === 'number') return val
  const ms = new Date(val).getTime()
  return Number.isFinite(ms) ? ms : Date.now()
}

export function safeParseJsonArray(value) {
  if (Array.isArray(value)) return value
  if (typeof value !== 'string' || !value.trim()) return []
  try {
    const parsed = JSON.parse(value)
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

/** JSON 对象字段（如 goods.manualOrders） */
export function safeParseJsonObject(value) {
  if (value && typeof value === 'object' && !Array.isArray(value)) return value
  if (typeof value !== 'string' || !value.trim()) return {}
  try {
    const parsed = JSON.parse(value)
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {}
  } catch {
    return {}
  }
}

/**
 * 解析预设字段（categories / ips / characters / storageLocations）
 * 兼容旧格式 string[]、新格式 {n: [...], f: [...]}，以及 JSON 字符串
 */
export function parsePresetsField(value) {
  if (Array.isArray(value)) return value
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    // 新格式 {n: [...], f: [...]} — 保留完整结构
    return value
  }
  if (typeof value === 'string' && value.trim()) {
    try {
      const parsed = JSON.parse(value)
      return parsed
    } catch { /* fall through */ }
  }
  return []
}

export function normalizeId(value) {
  return String(value ?? '')
}

// ── Pagination / batch helpers ──

const PAGE_SIZE = 1000

/**
 * Paginate through all matching rows for a Supabase query.
 * Supabase defaults to returning at most 1000 rows per request;
 * this helper fetches all pages by re-invoking the builder factory.
 */
export async function fetchAllRows(queryFactory) {
  const allRows = []
  let from = 0
  while (true) {
    const to = from + PAGE_SIZE - 1
    const { data, error } = await withRetry(() => queryFactory().range(from, to))
    if (error) throw error
    if (!data || data.length === 0) break
    allRows.push(...data)
    if (data.length < PAGE_SIZE) break
    from += PAGE_SIZE
  }
  return allRows
}

const UPSERT_CHUNK_SIZE = 200

export async function batchUpsert(db, tableName, rows, options = {}) {
  for (let i = 0; i < rows.length; i += UPSERT_CHUNK_SIZE) {
    const chunk = rows.slice(i, i + UPSERT_CHUNK_SIZE)
    const { error } = await withRetry(() =>
      db.from(tableName).upsert(chunk, options)
    )
    if (error) {
      console.error(`[supabase] upsert ${tableName} 失败 (chunk ${i}-${i + chunk.length}):`, error)
      throw new Error(i18n.global.t('sync.error.supabaseWriteFailed', { table: tableName, error: `${error.message} (code: ${error.code || '?'})` }))
    }
  }
}

export async function deleteRowsByIds(db, tableName, ids) {
  if (!ids || ids.length === 0) return
  const chunkSize = 500
  for (let i = 0; i < ids.length; i += chunkSize) {
    const chunk = ids.slice(i, i + chunkSize)
    const { error } = await withRetry(() =>
      db.from(tableName).delete().in('id', chunk)
    )
    if (error) throw new Error(i18n.global.t('sync.error.supabaseDeleteFailed', { table: tableName, error: error.message }))
  }
}

export function buildIncomingIdSet(rows) {
  return new Set(
    rows
      .map((row) => row.id)
      .filter((id) => id !== undefined && id !== null && id !== '')
      .map(normalizeId)
  )
}

export async function syncTableRows(db, tableName, rows, { label = tableName, incremental = false, deleteIds = [], lastSyncedAt = null } = {}) {
  if (rows.length > 0) {
    let rowsToUpsert = rows
    if (incremental && rows[0]?.updated_at != null) {
      const ids = rows.map(r => r.id).filter(Boolean)
      if (ids.length > 0) {
        try {
          const existing = await fetchAllRows(() =>
            db.from(tableName).select('id, updated_at').in('id', ids)
          )
          const existingMap = new Map((existing || []).map(r => [r.id, r.updated_at]))
          rowsToUpsert = rows.filter(r => !existingMap.has(r.id) || existingMap.get(r.id) !== r.updated_at)
        } catch {
          rowsToUpsert = rows
        }
      }
    }
    if (rowsToUpsert.length > 0) {
      await batchUpsert(db, tableName, rowsToUpsert, { onConflict: 'id' })
    }
  }

  if (incremental) {
    const normalizedDeleteIds = [...new Set((deleteIds || []).map(normalizeId).filter(Boolean))]
    if (normalizedDeleteIds.length > 0) {
      await deleteRowsByIds(db, tableName, normalizedDeleteIds)
    }
    return
  }

  // Non-incremental full sync: only delete rows that were known at last sync time.
  // Rows updated after lastSyncedAt may belong to other devices and must be preserved.
  const incomingIdSet = buildIncomingIdSet(rows)
  if (incomingIdSet.size === 0) {
    if (lastSyncedAt) {
      const { error } = await withRetry(() =>
        db.from(tableName).delete().lte('updated_at', lastSyncedAt)
      )
      if (error) throw new Error(i18n.global.t('sync.error.supabaseClearFailed', { label, error: error.message }))
    }
    // Without lastSyncedAt we cannot safely determine which rows to delete — skip
    return
  }

  let existingRows = await fetchAllRows(() => db.from(tableName).select('id, updated_at'))

  if (lastSyncedAt) {
    // Only delete rows that were known at last sync (updated before or at last sync time).
    // 按毫秒比较：Postgres 回传 '+00:00' 形式与客户端 'Z' 形式字符串比较会失配
    const cutoffMs = new Date(lastSyncedAt).getTime()
    existingRows = (existingRows || []).filter(row => {
      if (!row.updated_at) return true
      const rowMs = new Date(row.updated_at).getTime()
      if (!Number.isFinite(rowMs) || !Number.isFinite(cutoffMs)) return true
      return rowMs <= cutoffMs
    })
  }

  const staleIds = (existingRows || [])
    .map((row) => row.id)
    .filter((id) => !incomingIdSet.has(normalizeId(id)))
  await deleteRowsByIds(db, tableName, staleIds)
}

// ── Row converters (camelCase → snake_case) ──

export function toRechargeRow(item, currentDeviceId, deleted, userId) {
  const id = String(item?.id || '').trim()
  if (!id) return null
  return toSnakeCase({
    ...pickCols(item, RECHARGE_COLS),
    id,
    game: String(item?.game || '').trim(),
    itemName: String(item?.itemName || '').trim(),
    note: String(item?.note || '').trim(),
    image: String(item?.image || '').trim(),
    amount: Number(item?.amount) || 0,
    chargedAt: String(item?.chargedAt || '').trim(),
    deleted: deleted ? 1 : 0,
    updatedAt: toTimestamp(item?.updatedAt),
    syncedBy: currentDeviceId,
    userId: userId || null
  })
}

export function toGoodsRows(items, deviceIdRef, isTrash = false, userId) {
  const currentDeviceId = typeof deviceIdRef === 'function' ? deviceIdRef() : (deviceIdRef?.value || '')
  return items.map(item => toSnakeCase({
    ...pickCols(item, GOODS_COLS),
    manualOrders: (item.manualOrders && typeof item.manualOrders === 'object' && !Array.isArray(item.manualOrders))
      ? item.manualOrders
      : {},
    customFields: (item.customFields && typeof item.customFields === 'object' && !Array.isArray(item.customFields))
      ? item.customFields
      : {},
    isWishlist: item.isWishlist ? 1 : 0,
    saleReminderEnabled: item.saleReminderEnabled ? 1 : 0,
    starred: item.starred ? 1 : 0,
    saleReminderOffsets: Array.isArray(item.saleReminderOffsets) ? item.saleReminderOffsets : [],
    trashed: isTrash ? 1 : 0,
    quantity: Number(item.quantity) || 1,
    points: item.points != null ? Number(item.points) : null,
    updatedAt: toTimestamp(item.updatedAt),
    syncedBy: currentDeviceId,
    userId: userId || null
  }))
}

export function toEventRows(items, deviceIdRef, userId, isTrash = false) {
  const currentDeviceId = typeof deviceIdRef === 'function' ? deviceIdRef() : (deviceIdRef?.value || '')
  return items.map(item => toSnakeCase({
    ...pickCols(item, EVENT_COLS),
    dates: Array.isArray(item?.dates) ? item.dates : [],
    // 云端只同步 UID；昵称、头像、签名、认证和粉丝数都来自本机缓存。
    bilibiliUploaders: normalizeBilibiliUploaderIds(item?.bilibiliUploaders),
    rating: normalizeEventRating(item?.rating),
    deleted: isTrash ? 1 : (Number(item?.deleted) || 0),
    updatedAt: toTimestamp(item.updatedAt),
    createdAt: toTimestamp(item.createdAt),
    syncedBy: currentDeviceId,
    userId: userId || null
  }))
}

export function toGroupRows(items, deviceIdRef, userId, isTrash = false) {
  const currentDeviceId = typeof deviceIdRef === 'function' ? deviceIdRef() : (deviceIdRef?.value || '')
  return items.map(item => toSnakeCase({
    ...pickCols(item, GOODS_GROUP_COLS),
    totalAmount: Number(item.totalAmount) || 0,
    deleted: isTrash ? 1 : (Number(item?.deleted) || 0),
    updatedAt: toTimestamp(item.updatedAt),
    createdAt: toTimestamp(item.createdAt),
    syncedBy: currentDeviceId,
    userId: userId || null
  }))
}

export function toGroupItemRows(items, deviceIdRef, userId, isTrash = false) {
  const currentDeviceId = typeof deviceIdRef === 'function' ? deviceIdRef() : (deviceIdRef?.value || '')
  return items.map(item => toSnakeCase({
    ...pickCols(item, GOODS_GROUP_ITEM_COLS),
    sortOrder: Number(item.sortOrder) || 0,
    deleted: isTrash ? 1 : (Number(item?.deleted) || 0),
    updatedAt: toTimestamp(item.updatedAt),
    createdAt: toTimestamp(item.createdAt),
    syncedBy: currentDeviceId,
    userId: userId || null
  }))
}

export function toBatchDraftRows(items, deviceIdRef, userId, isTrash = false) {
  const currentDeviceId = typeof deviceIdRef === 'function' ? deviceIdRef() : (deviceIdRef?.value || '')
  return (items || []).map(item => {
    const slot = String(item?.slot || item?.id || '').trim()
    if (!slot) return null
    return toSnakeCase({
      ...pickCols(item, BATCH_DRAFT_COLS),
      // 槽位即主键：id 与 slot 同值，保证两设备同一草稿 LWW 合并
      id: slot,
      slot,
      batchId: String(item?.batchId || '').trim(),
      isWishlist: item?.isWishlist ? 1 : 0,
      items: Array.isArray(item?.items) ? item.items : [],
      defaults: item?.defaults && typeof item.defaults === 'object' && !Array.isArray(item.defaults) ? item.defaults : {},
      deleted: isTrash ? 1 : (Number(item?.deleted) || 0),
      updatedAt: toTimestamp(item.updatedAt),
      syncedBy: currentDeviceId,
      userId: userId || null
    })
  }).filter(Boolean)
}

// ── Diff helpers ──

export async function computeDiffRows(localRows = [], remoteRows = []) {
  const stripMeta = (r) => {
    if (!r || typeof r !== 'object') return r
    const copy = { ...r }
    delete copy.syncedBy
    delete copy.synced_by
    return copy
  }
  function normalizeForDiff(item) {
    if (!item || typeof item !== 'object') return item
    const out = { ...item }
    if (Array.isArray(out.images)) {
      out.images = out.images.map((img) => {
        if (!img || typeof img !== 'object') return { id: img?.id || '', cloudFileName: '' }
        const cloudFileName = String(img.cloudFileName || '').trim() || (typeof img.uri === 'string' && img.uri.startsWith('cloud-image://') ? img.uri.slice('cloud-image://'.length) : '')
        return { id: String(img.id || '').trim(), cloudFileName }
      })
      out.images.sort((a, b) => String(a.id || '').localeCompare(String(b.id || '')))
    }
    if (out.image !== undefined) delete out.image
    if (out.coverImageData && typeof out.coverImageData === 'object') {
      out.coverImageData = { cloudFileName: String(out.coverImageData.cloudFileName || '').trim() }
    }
    if (out.coverImage !== undefined) delete out.coverImage
    if (out.isWishlist === undefined || out.isWishlist === null) out.isWishlist = 0
    else if (typeof out.isWishlist === 'string') out.isWishlist = (out.isWishlist === '1' || out.isWishlist.toLowerCase() === 'true') ? 1 : 0
    else out.isWishlist = out.isWishlist ? 1 : 0
    if (out.starred === undefined || out.starred === null) out.starred = 0
    else if (typeof out.starred === 'string') out.starred = (out.starred === '1' || out.starred.toLowerCase() === 'true') ? 1 : 0
    else out.starred = out.starred ? 1 : 0
    if (out.points === undefined) out.points = null
    if (out.updatedAt !== undefined && out.updatedAt !== null) out.updatedAt = Number(out.updatedAt) || 0
    if (Array.isArray(out.photos)) {
      out.photos = out.photos.map((p) => {
        if (!p || typeof p !== 'object') return { id: p?.id || '', cloudFileName: '' }
        const cloudFileName = String(p.cloudFileName || '').trim() || (typeof p.uri === 'string' && p.uri.startsWith('cloud-image://') ? p.uri.slice('cloud-image://'.length) : '')
        return { id: String(p.id || '').trim(), cloudFileName }
      })
      out.photos.sort((a, b) => String(a.id || '').localeCompare(String(b.id || '')))
    }
    return out
  }

  const normalizedLocal = localRows.map(stripMeta).map(normalizeForDiff)
  const normalizedRemote = remoteRows.map(stripMeta).map(normalizeForDiff)
  const [localMap, remoteMap] = await Promise.all([
    asyncBuildComparableRecordMap(normalizedLocal),
    asyncBuildComparableRecordMap(normalizedRemote)
  ])
  return localRows.filter((item) => {
    const id = String(item?.id || '').trim()
    if (!id) return false
    return localMap.get(id) !== remoteMap.get(id)
  })
}

/**
 * Compute which local rows to push when active/trash split buckets of the same
 * table (goods.trashed / *.deleted) can each hold the same entity.
 *
 * Why not a plain per-bucket computeDiffRows: once an item is trashed on the
 * cloud it only appears in the remote TRASH bucket, while a stale local copy may
 * still sit in the local ACTIVE bucket (e.g. the tombstone fell outside the
 * incremental pull window). A per-bucket diff sees that stale active copy as
 * "local-only" and re-pushes it; the pure upsert RPC then writes trashed=0,
 * silently destroying the newer cloud tombstone. The pull side avoids this via
 * resolveGoodsTrashMaps; the push side must do the same.
 *
 * Resolution: merge local active+trash and remote active+trash into effective
 * views keyed by id (LWW by updatedAt). A local row is pushed only when it is
 * strictly newer than the remote effective version (or absent remotely), and is
 * routed to the bucket matching the local effective state.
 *
 * @returns {Promise<{ active: object[], trash: object[] }>} rows to push per bucket
 */
export async function computeBucketDiff(localActive = [], localTrash = [], remoteActive = [], remoteTrash = []) {
  const localResolved = resolveGoodsTrashMaps(localActive, localTrash)
  const remoteResolved = resolveGoodsTrashMaps(remoteActive, remoteTrash)

  const remoteMap = new Map()
  for (const item of [...remoteResolved.goodsMap.values(), ...remoteResolved.trashMap.values()]) {
    remoteMap.set(String(item?.id || '').trim(), item)
  }

  const activeOut = []
  const trashOut = []
  for (const item of [...localResolved.goodsMap.values(), ...localResolved.trashMap.values()]) {
    const id = String(item?.id || '').trim()
    if (!id) continue
    const remoteItem = remoteMap.get(id)
    // 本地不新于远端（含跨 bucket 的墓碑）→ 不推，避免旧活跃副本覆盖更新的云端墓碑
    if (remoteItem && getItemTimestamp(item) <= getItemTimestamp(remoteItem)) continue
    if (localResolved.trashMap.has(id)) trashOut.push(item)
    else activeOut.push(item)
  }
  return { active: activeOut, trash: trashOut }
}

export function computeDeleteIds(localRows = [], remoteRows = []) {
  const localIdSet = new Set(localRows.map(item => String(item?.id || '').trim()).filter(Boolean))
  const remoteIdSet = new Set(remoteRows.map(item => String(item?.id || '').trim()).filter(Boolean))
  return [...remoteIdSet].filter(id => !localIdSet.has(id))
}
