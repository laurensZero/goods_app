// @ts-check
import { defineStore } from 'pinia'
import { computed, triggerRef } from 'vue'
import { addEvent, deleteEvents, getEvents, saveEvents } from '@/utils/db/index'
import { normalizeTracks } from '@/utils/music/tracks'
import { buildCloudImageUri, normalizeEventCoverFields, normalizeEventPhotoList, parseCloudImageUri } from '@/utils/goods/images'
import { collectManagedLocalImagePathsFromEvent, deleteManagedLocalImages, extractManagedLocalImagePath } from '@/utils/image/localImage'
import { aliasCachedImage, revalidateAliasedCloudImage } from '@/utils/image/cache'
import { parseNumericPrice } from '@/stores/goods/goodsHelpers'
import { createStoreCore, createAutoPush } from '@/stores/storeCore'
import { replaceEventBase64WithPublicUrls } from '@/stores/goods/goodsMigrations'
import {
  normalizeDayTicketList,
  resolveCompleteDayTicketTotal
} from '@/utils/events/dayTickets'
import { normalizeDayLocationList } from '@/utils/events/dayLocations'
import { resolveEventDates, normalizeEventDates, getFirstEventDate } from '@/utils/events/eventDates'
import { normalizeBilibiliUploaderIds } from '@/utils/bilibili/users'
import { normalizeEventRating } from '@/utils/events/rating'

function normalizeOtherExpenses(expenses) {
  if (!Array.isArray(expenses)) return []

  return expenses
    .map((item, index) => ({
      id: String(item?.id || `expense_${Date.now()}_${index}`),
      name: String(item?.name || '').trim(),
      amount: String(item?.amount || '').trim()
    }))
    .filter((item) => item.name || item.amount)
}

function getSortDate(event) {
  const first = getFirstEventDate(event)
  if (first) return first
  if (!event || !event.createdAt) return '0000-00-00'
  const d = new Date(event.createdAt)
  if (Number.isNaN(d.getTime())) return '0000-00-00'
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function getYearMonth(dateStr) {
  if (!dateStr) return ''
  return String(dateStr).slice(0, 7)
}

function diffRemovedManagedImagePaths(previousEvent, nextEvent) {
  const previousPaths = collectManagedLocalImagePathsFromEvent(previousEvent)
  const nextPaths = collectManagedLocalImagePathsFromEvent(nextEvent)
  return [...previousPaths].filter((path) => !nextPaths.has(path))
}

// events 行字段白名单。⚠️ 增删此函数收/放的字段会影响同步：旧版本会丢弃新字段并越过水位线，
// 升级后不会重放。新增会同步的字段时必须 bump `src/constants/syncConstants.js` 的 SYNC_SCHEMA_VERSION，
// 并在 EVENT_BUSINESS_KEYS（supabaseAdapter/helpers.js）同步登记——syncColumnConsistency 测试兜底防漏。
// 导出仅供 syncColumnConsistency 测试做白名单一致性比对。
export function normalizeEvent(data) {
  const now = Date.now()
  const id = data.id || String(now)
  // 单一 dates JSON 数组；兼容旧 startDate/endDate/selectedDates 回填
  const dates = resolveEventDates(data)
  const dayTicketList = normalizeDayTicketList(data.dayTicketList, dates)
  // 逐天价格填满时以逐天总和为准（表单已同步，这里兜底备份导入等旁路写入）
  const dayTicketTotal = resolveCompleteDayTicketTotal(dayTicketList, dates)
  // 云端迁移后封面 / 照片只有 ref，在这里翻译回 uri + cloudFileName（显示与同步都继续用旧字段）
  const cover = normalizeEventCoverFields(data.coverImage, data.coverImageData)
  return {
    id,
    name: String(data.name || '').trim(),
    type: String(data.type || '').trim(),
    dates,
    location: String(data.location || '').trim(),
    city: String(data.city || '').trim(),
    latitude: String(data.latitude || '').trim(),
    longitude: String(data.longitude || '').trim(),
    description: String(data.description || '').trim(),
    coverImage: cover.coverImage,
    coverImageData: cover.coverImageData,
    photos: normalizeEventPhotoList(data.photos),
    ticketPrice: dayTicketTotal || String(data.ticketPrice || '').trim(),
    ticketType: String(data.ticketType || '').trim(),
    seatInfo: String(data.seatInfo || '').trim(),
    dayTicketList,
    // 逐天地点与 dates 下标对齐（dayTicketList 同约定）；单天回落主字段，不保留逐天数据
    dayLocations: normalizeDayLocationList(data.dayLocations, dates),
    otherExpenses: normalizeOtherExpenses(data.otherExpenses),
    tracks: normalizeTracks(data.tracks),
    linkedGoodsIds: Array.isArray(data.linkedGoodsIds) ? data.linkedGoodsIds : [],
    tags: Array.isArray(data.tags) ? data.tags : [],
    // 活动和本地事件库只保存 UID；资料由详情页读取/刷新本机缓存。
    bilibiliUploaders: normalizeBilibiliUploaderIds(data.bilibiliUploaders),
    // 自评只存原始分与感受，综合分由 utils/events/rating.js 实时计算
    rating: normalizeEventRating(data.rating),
    deleted: Boolean(data.deleted),
    createdAt: data.createdAt || now,
    updatedAt: data.updatedAt || now
  }
}

/**
 * 云端行（迁移后）里的封面 / 照片只有 ref：进本地库前统一翻译回 uri / cloudFileName。
 * 本地库与显示层始终是旧形态，只有同步边界认识 ref。
 * @param {any} event
 */
function normalizeIncomingEventImages(event) {
  if (!event || typeof event !== 'object') return event
  const cover = normalizeEventCoverFields(event.coverImage, event.coverImageData)
  return {
    ...event,
    coverImage: cover.coverImage,
    coverImageData: cover.coverImageData,
    photos: normalizeEventPhotoList(event.photos)
  }
}

export const useEventsStore = defineStore('events', () => {
  const core = createStoreCore({
    name: 'events',
    useShallowRef: true,
    dbGet: getEvents,
    dbSave: saveEvents,
    dbDelete: deleteEvents,
    normalizer: normalizeEvent,
    syncDomain: 'events',
    onAfterDelete: async (deletedItems) => {
      const paths = new Set()
      for (const item of deletedItems) {
        for (const path of collectManagedLocalImagePathsFromEvent(item)) {
          paths.add(path)
        }
      }
      if (paths.size > 0) await deleteManagedLocalImages(paths)
    }
  })

  const { list, isReady, getById, init: coreInit, refreshList } = core

  const triggerSync = createAutoPush('events')

  // ── Events-specific computed ──

  const activeList = computed(() => list.value.filter((item) => !item.deleted))

  const groupedByMonth = computed(() => {
    const sorted = [...activeList.value].sort((a, b) => {
      const dateCmp = getSortDate(b).localeCompare(getSortDate(a))
      if (dateCmp !== 0) return dateCmp
      // 同一天按创建时间，避免编辑保存后顺序漂移
      return (Number(a.createdAt) || 0) - (Number(b.createdAt) || 0)
    })
    const grouped = {}

    for (const event of sorted) {
      const yearMonth = getYearMonth(getFirstEventDate(event))
      const key = yearMonth && yearMonth.length >= 7 ? yearMonth : 'undated'
      if (!grouped[key]) grouped[key] = []
      grouped[key].push(event)
    }

    return Object.entries(grouped)
      .sort(([a], [b]) => {
        if (a === 'undated') return 1
        if (b === 'undated') return -1
        return b.localeCompare(a)
      })
      .map(([yearMonth, items]) => {
        const isUndated = yearMonth === 'undated'
        const [year, month] = isUndated ? ['', ''] : yearMonth.split('-')

        return {
          yearMonth,
          year: isUndated ? '' : year,
          month: isUndated ? '' : String(parseInt(month, 10)),
          isUndated,
          count: items.length,
          totalTicket: items.reduce((sum, item) => sum + parseNumericPrice(item.ticketPrice), 0),
          items
        }
      })
  })

  const sortedList = computed(() => {
    const result = []
    for (const group of groupedByMonth.value) {
      for (const item of group.items) {
        result.push(item)
      }
    }
    return result
  })

  const totalTicketAll = computed(() =>
    activeList.value.reduce((sum, item) => sum + parseNumericPrice(item.ticketPrice), 0)
  )

  // ── Init ──

  async function init() {
    if (isReady.value) return
    await coreInit()
    replaceEventBase64WithPublicUrls(list).catch(() => {})
  }

  // ── CRUD wrappers ──

  async function addEventRecord(data) {
    const record = normalizeEvent(data)
    const existingIndex = list.value.findIndex((item) => item.id === record.id)
    if (existingIndex !== -1) {
      list.value[existingIndex] = { ...list.value[existingIndex], ...record }
    } else {
      list.value.unshift(record)
    }
    triggerRef(list)
    try {
      await addEvent(record)
    } catch (e) {
      console.error('[events] addEventRecord DB write failed:', e)
      throw e
    }
    triggerSync()
    return record
  }

  async function updateEventRecord(id, data, preserveTimestamp = false) {
    const index = list.value.findIndex((item) => item.id === id)
    if (index === -1) return null

    const previous = list.value[index]
    const hasOwn = (/** @type {string} */ key) => Object.prototype.hasOwnProperty.call(data || {}, key)
    const normalizedData = {
      ...data
    }
    // 部分更新（如 attachment_apply 只传 photos）不得把未传的数组字段清空
    if (hasOwn('tracks')) normalizedData.tracks = normalizeTracks(data?.tracks)
    if (hasOwn('otherExpenses')) normalizedData.otherExpenses = normalizeOtherExpenses(data?.otherExpenses)
    if (hasOwn('rating')) normalizedData.rating = normalizeEventRating(data?.rating)
    const nextDates = hasOwn('dates') || hasOwn('startDate') || hasOwn('selectedDates')
      ? resolveEventDates({ ...previous, ...normalizedData })
      : resolveEventDates(previous)
    normalizedData.dates = normalizeEventDates(nextDates)
    if (hasOwn('dayTicketList') || hasOwn('dates') || hasOwn('startDate') || hasOwn('selectedDates')) {
      normalizedData.dayTicketList = normalizeDayTicketList(
        hasOwn('dayTicketList') ? data?.dayTicketList : previous.dayTicketList,
        normalizedData.dates
      )
      const dayTicketTotal = resolveCompleteDayTicketTotal(normalizedData.dayTicketList, normalizedData.dates)
      if (dayTicketTotal) normalizedData.ticketPrice = dayTicketTotal
    }
    if (hasOwn('dayLocations') || hasOwn('dates') || hasOwn('startDate') || hasOwn('selectedDates')) {
      normalizedData.dayLocations = normalizeDayLocationList(
        hasOwn('dayLocations') ? data?.dayLocations : previous.dayLocations,
        normalizedData.dates
      )
    }

    // The cloud filename belongs to the specific cover image.  The event
    // editor only submits coverImage, so retain the metadata for an
    // unchanged cover but discard it when the user picks a replacement.
    // Otherwise the next sync can treat the new local image as the old cloud
    // image and a later pull may restore the old cover.
    if (Object.prototype.hasOwnProperty.call(data || {}, 'coverImage')) {
      const previousCover = String(previous.coverImage || '').trim()
      const nextCover = String(data.coverImage || '').trim()
      if (previousCover !== nextCover) {
        normalizedData.coverImageData = null
      }
    }

    const next = {
      ...previous,
      ...normalizedData,
      id,
      updatedAt: preserveTimestamp ? (data.updatedAt || Date.now()) : Date.now()
    }
    const removedPaths = diffRemovedManagedImagePaths(previous, next)
    list.value[index] = next

    triggerRef(list)
    try {
      await addEvent(next)
      await deleteManagedLocalImages(removedPaths)
    } catch (e) {
      console.error('[events] updateEventRecord DB write failed:', e)
      throw e
    }
    triggerSync()
    return id
  }

  // 自定义活动类型改名/清除的级联：next 为空串时清空 type（展示层回落为「其他」）
  async function renameEventType(previous, next) {
    const prev = String(previous || '').trim()
    if (!prev) return false
    const nextName = String(next || '').trim()
    const now = Date.now()
    let changed = false
    const updatedItems = []

    list.value = list.value.map((item) => {
      if (item.type !== prev) return item
      changed = true
      const nextItem = { ...item, type: nextName, updatedAt: now }
      updatedItems.push(nextItem)
      return nextItem
    })

    if (!changed) return false
    triggerRef(list)
    try {
      await saveEvents(updatedItems)
    } catch (e) {
      console.error('[events] renameEventType DB write failed:', e)
      throw e
    }
    triggerSync()
    return true
  }

  // 把一次成功的歌词匹配结果（命中平台 + 歌曲 id）写回曲目，
  // 之后播放该曲目直接走对应平台的歌词接口，不再重新标题匹配。
  // 写入会随 events 自动同步到云端，等价于「云端多存一段 json」。
  async function applyTrackLyricMatch(trackId, patch = {}) {
    if (!trackId) return false
    const normalizedPatch = {}
    const source = String(patch?.lyricSource || '').trim()
    const songId = String(patch?.lyricSongId || '').trim()
    if ((source === 'qq' || source === 'netease') && songId) {
      normalizedPatch.lyricSource = source
      normalizedPatch.lyricSongId = songId
    }
    if (!Object.keys(normalizedPatch).length) return false

    for (const event of list.value) {
      const tracks = Array.isArray(event.tracks) ? event.tracks : []
      const target = tracks.find((t) => String(t?.id || '').trim() === trackId)
      if (!target) continue

      const updatedTracks = tracks.map((t) =>
        String(t?.id || '').trim() === trackId ? { ...t, ...normalizedPatch } : t
      )
      await updateEventRecord(event.id, { ...event, tracks: updatedTracks })
      return true
    }
    return false
  }

  async function removeEventRecord(id) {
    const index = list.value.findIndex((item) => item.id === id)
    if (index === -1) return
    const existing = list.value[index]
    if (existing.deleted) return

    const deleted = { ...existing, deleted: true, updatedAt: Date.now() }
    list.value = [...list.value.slice(0, index), deleted, ...list.value.slice(index + 1)]
    try {
      await addEvent(deleted)
    } catch (e) {
      console.error('[events] removeEventRecord DB write failed:', e)
      throw e
    }
    triggerSync()
  }

  async function removeMultipleEventRecords(ids) {
    const targetIds = [...new Set(Array.from(ids || []).filter(Boolean))]
    if (targetIds.length === 0) return

    const targetIdSet = new Set(targetIds)
    const now = Date.now()
    let changed = false
    list.value = list.value.map(item => {
      if (!targetIdSet.has(item.id) || item.deleted) return item
      changed = true
      return { ...item, deleted: true, updatedAt: now }
    })
    if (!changed) return

    try {
      await saveEvents(list.value.filter((item) => targetIdSet.has(item.id) && item.deleted))
    } catch (e) {
      console.error('[events] removeMultipleEventRecords DB write failed:', e)
      throw e
    }
    triggerSync()
  }

  async function purgeSyncedDeleted() {
    const ids = list.value.filter((item) => item.deleted).map((item) => item.id)
    if (ids.length === 0) return 0
    try {
      const removedPaths = new Set()
      for (const item of list.value) {
        if (!item.deleted) continue
        for (const path of collectManagedLocalImagePathsFromEvent(item)) {
          removedPaths.add(path)
        }
      }
      await Promise.all([deleteEvents(ids), deleteManagedLocalImages(removedPaths)])
      list.value = list.value.filter((item) => !item.deleted)
      return ids.length
    } catch (e) {
      console.error('[events] purgeSyncedDeleted failed:', e)
      throw e
    }
  }

  // ── Backup import (events-specific: coverImageData backfill, image cleanup) ──

  async function importEventsBackup(events, { reconcileMissing = false, preserveLocalNewerThan = 0, forceReapply = false, forceAlign = false } = {}) {
    const incoming = (Array.isArray(events) ? events : []).map(normalizeIncomingEventImages)
    const incomingIds = new Set()
    let added = 0
    let updated = 0
    let removed = 0

    const existingMap = new Map(list.value.map((item) => [item.id, item]))

    const recordsToSave = []
    const cleanupPaths = new Set()

    for (const event of incoming) {
      if (!event?.id) continue

      incomingIds.add(event.id)

      const existing = existingMap.get(event.id)
      if (!existing) {
        const now = Date.now()
        recordsToSave.push(normalizeEvent({ ...event, createdAt: event.createdAt || now, updatedAt: event.updatedAt || now }))
        added += 1
        continue
      }

      const incomingUpdatedAt = Number(event.updatedAt) || 0
      const existingUpdatedAt = Number(existing.updatedAt) || 0

      // Apply remote deletion if incoming timestamp is newer.
      // 时间戳相等且本地已是删除态时跳过——增量拉取的时钟重叠窗口会反复拉回本机
      // 刚推送的行，无变化也重写会导致每次拉取都全量刷新视图。
      if (event.deleted && incomingUpdatedAt >= existingUpdatedAt) {
        if (!existing.deleted || incomingUpdatedAt > existingUpdatedAt) {
          recordsToSave.push(normalizeEvent({ ...existing, deleted: true, updatedAt: incomingUpdatedAt }))
          updated += 1
        }
        continue
      }

      const incomingCoverFileName = String(event?.coverImageData?.cloudFileName || parseCloudImageUri(event?.coverImage) || '').trim()
      const existingCoverFileName = String(existing?.coverImageData?.cloudFileName || parseCloudImageUri(existing?.coverImage) || '').trim()
      const shouldBackfillCoverImageData = !!incomingCoverFileName && !existingCoverFileName

      if (forceAlign || incomingUpdatedAt > existingUpdatedAt || shouldBackfillCoverImageData || forceReapply) {
        const normalizedCoverImageData = event?.coverImageData && typeof event.coverImageData === 'object'
          ? {
              ...event.coverImageData,
              uri: event.coverImageData.uri || (incomingCoverFileName ? buildCloudImageUri(incomingCoverFileName) : '')
            }
          : (incomingCoverFileName
              ? {
                  uri: buildCloudImageUri(incomingCoverFileName),
                  storageMode: 'cloud-local',
                  cloudFileName: incomingCoverFileName
                }
              : null)

        const next = {
          ...existing,
          ...event,
          id: event.id,
          coverImageData: normalizedCoverImageData || existing.coverImageData || null,
          updatedAt: shouldBackfillCoverImageData ? existingUpdatedAt : event.updatedAt
        }
        next.dates = resolveEventDates(next)
        next.dayTicketList = normalizeDayTicketList(next.dayTicketList, next.dates)
        next.dayLocations = normalizeDayLocationList(next.dayLocations, next.dates)
        next.tracks = normalizeTracks(next.tracks)
        next.rating = normalizeEventRating(next.rating)
        recordsToSave.push(next)
        for (const path of diffRemovedManagedImagePaths(existing, next)) {
          cleanupPaths.add(path)
        }
        updated += 1
      }
    }

    if (recordsToSave.length > 0) {
      await saveEvents(recordsToSave)
    }
    if (cleanupPaths.size > 0) {
      await deleteManagedLocalImages(cleanupPaths)
    }

    if (reconcileMissing) {
      const preserveTs = Number(preserveLocalNewerThan || 0)
      const missingIds = list.value
        .filter((item) => {
          if (!item?.id || incomingIds.has(item.id)) return false
          const localUpdatedAt = Number(item.updatedAt || 0)
          if (preserveTs > 0 && localUpdatedAt > preserveTs) return false
          return true
        })
        .map((item) => item.id)

      if (missingIds.length > 0) {
        removed = missingIds.length
        const removedPaths = new Set()
        for (const item of list.value) {
          if (!missingIds.includes(item.id)) continue
          for (const path of collectManagedLocalImagePathsFromEvent(item)) {
            removedPaths.add(path)
          }
        }
        await Promise.all([deleteEvents(missingIds), deleteManagedLocalImages(removedPaths)])
      }
    }

    // 无变化不刷新：全量 refreshList 会整体替换 list 并触发所有依赖视图重渲染
    if (added > 0 || updated > 0 || removed > 0) {
      await refreshList()
    }
    return { added, updated, removed }
  }

  // ── Mark media as remote ──

  async function markMediaAsRemote(preparedMediaByEventId) {
    if (!(preparedMediaByEventId instanceof Map) || preparedMediaByEventId.size === 0) return

    const updatedRecords = []
    // path -> 已确认的云端 URL：删除本地副本前先把内存别名条目升级为真实云端缓存
    //（aliasCachedImage 对 file-backed 源的过户指向本地文件 URI，直接删文件会留死引用）
    const localPathsToDelete = new Map()

    const collectCoverLocalPath = (data) => {
      const path = extractManagedLocalImagePath(data?.localPath) || extractManagedLocalImagePath(data?.uri)
      return path || ''
    }

    for (let index = 0; index < list.value.length; index += 1) {
      const current = list.value[index]
      const payload = preparedMediaByEventId.get(current?.id)
      if (!payload) continue

      const nextCoverImage = payload.coverImage ?? current.coverImage
      // 封面/照片 URI 本地→云端改写：先把已加载的内存位图过户给新 URL，卡片
      // 重渲染时才不会出现无位图的换图窗口（hero 首飞会因此退化为普通转场）。
      if (nextCoverImage && nextCoverImage !== current.coverImage) {
        aliasCachedImage(current.coverImage, nextCoverImage)
      }
      let nextPhotos = Array.isArray(payload.photos) ? payload.photos : (Array.isArray(current.photos) ? current.photos : [])
      if (nextPhotos !== current.photos && Array.isArray(current.photos)) {
        const prevUriByFileName = new Map()
        for (const photo of current.photos) {
          const fileName = String(photo?.cloudFileName || '').trim()
          if (fileName && !prevUriByFileName.has(fileName)) {
            prevUriByFileName.set(fileName, {
              uri: String(photo?.uri || '').trim(),
              localPath: String(photo?.localPath || '').trim()
            })
          }
        }
        nextPhotos = nextPhotos.map((photo) => {
          const fileName = String(photo?.cloudFileName || '').trim()
          const nextUri = String(photo?.uri || '').trim()
          const prev = fileName ? prevUriByFileName.get(fileName) : null
          if (prev?.uri && nextUri && nextUri !== prev.uri) {
            aliasCachedImage(prev.uri, nextUri)
          }
          // 该照片已换成云端 URI → 旧本地副本可删
          if (prev && /^https?:\/\//.test(nextUri)) {
            const path = extractManagedLocalImagePath(prev.localPath) || extractManagedLocalImagePath(prev.uri)
            if (path) localPathsToDelete.set(path, nextUri)
          }
          return photo
        })
      }

      // 封面已换成云端 URI → 旧本地副本可删
      const nextCoverData = payload.coverImageData ?? current.coverImageData
      const nextCoverIsRemote = /^https?:\/\//.test(String(nextCoverImage || ''))
      if (nextCoverIsRemote) {
        const path = collectCoverLocalPath(current.coverImageData)
        if (path) localPathsToDelete.set(path, nextCoverImage)
      }

      const next = {
        ...current,
        coverImage: nextCoverImage,
        coverImageData: nextCoverData,
        photos: nextPhotos
      }

      list.value[index] = next
      updatedRecords.push(next)
    }

    // 删除本地副本前先升级内存别名条目（必须在 triggerRef 换图之前完成，换图瞬间
    // 才有真实缓存可同步命中）；升级失败的路径保留本地文件，下次同步重试
    if (localPathsToDelete.size > 0) {
      const results = await Promise.all(
        [...new Set(localPathsToDelete.values())].map(
          async (url) => [url, await revalidateAliasedCloudImage(url)]
        )
      )
      const failedUrls = new Set(results.filter(([, ok]) => !ok).map(([url]) => url))
      if (failedUrls.size > 0) {
        for (const [path, url] of localPathsToDelete) {
          if (failedUrls.has(url)) localPathsToDelete.delete(path)
        }
      }
    }

    if (updatedRecords.length > 0) {
      await saveEvents(updatedRecords)
      triggerRef(list)
    }
    if (localPathsToDelete.size > 0) {
      await deleteManagedLocalImages([...localPathsToDelete.keys()])
    }
  }

  return {
    list,
    activeList,
    sortedList,
    groupedByMonth,
    totalTicketAll,
    getById,
    isReady,
    init,
    addEventRecord,
    updateEventRecord,
    removeEventRecord,
    removeMultipleEventRecords,
    purgeSyncedDeleted,
    refreshList,
    importEventsBackup,
    markMediaAsRemote,
    applyTrackLyricMatch,
    renameEventType
  }
})
