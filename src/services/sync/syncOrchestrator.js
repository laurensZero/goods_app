// src/services/syncOrchestrator.js
// Stateless sync orchestrator — coordinates pull/push via pipeline functions.
// The store only manages state/persistence and delegates to this.

import { collectReferencedImageState, countWishlistSplit, getItemTimestamp, normalizeBudgetValue, readBudgetSettings, toTimestampMs } from '@/utils/sync/shared'
import { compareStateSync } from '@/utils/sync/stateCompare'
import { wrapSyncError, PHASE_READ_MANIFEST, PHASE_READ_REMOTE, PHASE_PULL, PHASE_PUSH, PHASE_WRITE_DATA } from './syncError'
import { readRemoteData, diffLocalRemote, hydrateRemoteImages, mergeToLocal } from './syncPullPipeline'
import { buildPayloadAndUploadImages, buildManifest, writeRemoteData, updateLocalRefs } from './syncPushPipeline'
import { flushDbWrites, saveItems, saveEvents, saveGroups, saveGroupItems, saveRechargeRecords, getAllBatchDrafts } from '@/utils/db'
import { PULL_CLOCK_OVERLAP_MS } from '@/constants/syncConstants'

// 增量拉取的 since 回退一个重叠窗口，吸收设备间时钟偏移（行内 updated_at 为客户端时间）；
// 保持 > 0 以免退化判定被翻转，合并是幂等 LWW，多拉无害
function sinceWithOverlap(sinceMs) {
  return sinceMs > 0 ? Math.max(1, sinceMs - PULL_CLOCK_OVERLAP_MS) : 0
}

// 预算是否仍有本地未推送改动：优先看同步入口的快照，同时读实时脏标记。
// 拉取在途期间用户新改的预算不在快照里，但合并时刻必须保护它（见 mergeToLocal budgetDirty）。
function hasDirtyBudget(ctx, dirtyDomains) {
  if (dirtyDomains && dirtyDomains.has('budget')) return true
  return typeof ctx?.isDomainDirty === 'function' && ctx.isDomainDirty('budget')
}
import { createLogger } from '@/utils/logger'
import i18n from '@/locales'

const log = createLogger('sync:orchestrator')

// manifest 时间领先本地服务器水位线的容差（服务器/客户端时钟差 + 请求延迟量级）。
// 旧版 sync_push 把「客户端 payload 时间」当作 RPC 返回值，客户端却把它存成 lastServerSyncedAt，
// 而 manifest.synced_at 被触发器强制为服务器 now()，于是本机推送成功后 manifest 恒领先
// 本地水位线几百毫秒~几秒。旧版本留下的这种滞后水位线（如重装后 device_id 变化，无法用
// 「最后写入者是本机」自愈）只差这个量级，应直接对齐而不是弹冲突；真正的多设备冲突
// 时间差通常远大于该值。
const MANIFEST_AHEAD_TOLERANCE_MS = 5_000

// ── crash-safe push：pending-push 标记 ──
// 写远端前持久化标记（ctx 内存 + 存储），推送完整落盘（本地水位线已保存）后清除

async function setPendingPush(ctx, marker) {
  ctx.pendingPush = marker
  if (ctx.savePendingPush) await ctx.savePendingPush(marker)
}

async function dropPendingPush(ctx) {
  ctx.pendingPush = null
  if (ctx.clearPendingPush) await ctx.clearPendingPush()
}

// ── 服务器域水位线（最后已见 manifest synced_at）──
// 行域 lastSyncedAt（拉到行的最大 updated_at，推送方客户端时间域）只作增量拉取的 since；
// 与 manifest.synced_at（服务器时间域）比较大小必须用本水位线：跨域混比在时钟偏移下
// 会把「增量拉取已合并对方推送」的正常状态误判为 remote-ahead / 冲突

function getServerSyncTimeMs(ctx) {
  const ms = toTimestampMs(ctx.lastServerSyncedAt)
  if (ms > 0) return ms
  // 老版本升级：新键尚不存在时回退行域水位线，等价于拆分前行为
  return ctx.lastSyncedAt ? new Date(ctx.lastSyncedAt).getTime() : 0
}

async function saveServerWatermark(ctx, timestamp) {
  if (!timestamp || !ctx.saveLastServerSyncedAt) return
  await ctx.saveLastServerSyncedAt(timestamp)
  ctx.lastServerSyncedAt = timestamp
}

function hasPresetRowDelta(remoteData) {
  return [
    remoteData?.presetRows,
    remoteData?.presetRowsTrash,
    remoteData?.collectionProfileRows,
    remoteData?.collectionProfileRowsTrash
  ].some((rows) => Array.isArray(rows) && rows.length > 0)
}

// 远端清单最后写入者是否就是本机：manifest 时间领先本地服务器水位线时，
// 只有确认是「其他设备」才值得走冲突/拉取；本机自己上一次推送的清单不是他人更新。
function isOwnManifestDevice(remoteManifest, ctx) {
  const remoteDevice = String(remoteManifest?.deviceId || '')
  const localDevice = String(ctx?.deviceId || '')
  return remoteDevice !== '' && localDevice !== '' && remoteDevice === localDevice
}

// 中断推送恢复：上次推送若已写入远端但进程在本地水位线保存前被杀，
// 远端清单的最后写入者仍是本设备且时间戳不早于标记时间，说明推送实际已成功，
// 快进本地水位线以复现完整推送的落盘结果，避免下次同步把自己的推送误报为冲突。
// 任何情况下都清除标记：未命中时行为退化为现状（零回归风险）。
export async function reconcilePendingPush(ctx, remoteManifest) {
  const marker = ctx.pendingPush
  if (!marker || !marker.ts) return false

  let recovered = false
  // 用 toTimestampMs 比较：Postgres 回传的 ISO 串是 '+00:00' 形式，字符串比较会失配
  const markerMs = toTimestampMs(marker.ts)
  const remoteMs = toTimestampMs(remoteManifest?.lastSyncAt)
  const remoteDevice = String(remoteManifest?.deviceId || '')
  const sameDevice = remoteDevice !== '' && remoteDevice === String(marker.deviceId || '')
  const localMs = ctx.lastSyncedAt ? new Date(ctx.lastSyncedAt).getTime() : 0
  // 不与 marker 时间比较大小：远端 synced_at 已改为服务器时间，本设备时钟偏快时
  // remote < marker 属正常。标记存在 + 最后写入者是本设备 + 远端晚于本地水位线，即可判定推送已生效
  if (sameDevice && remoteMs > 0 && markerMs > 0 && remoteMs > localMs) {
    await ctx.saveLastSyncedAt(remoteManifest.lastSyncAt)
    if (marker.eventTs) await ctx.saveEventLastSyncedAt(marker.eventTs)
    // 同步修改 ctx，让同一次运行内后续的 localSyncTime 计算立即看到新水位线
    ctx.lastSyncedAt = remoteManifest.lastSyncAt
    await saveServerWatermark(ctx, remoteManifest.lastSyncAt)
    log.warn('recovered interrupted push, fast-forwarded watermark to', remoteManifest.lastSyncAt)
    recovered = true
  }
  await dropPendingPush(ctx)
  return recovered
}

export function createSyncOrchestrator({
  backend,
  payload,
  image,
  conflict,
  useGoodsStore,
  useRechargeStore,
  useEventsStore,
  usePresetsStore,
  useCollectionProfileStore,
  useGoodsGroupStore,
  trackSyncStep,
  userIdRef
}) {
  // ── Helpers ──

  function getLocalStores() {
    return {
      goodsStore: useGoodsStore(),
      rechargeStore: useRechargeStore(),
      eventsStore: useEventsStore(),
      goodsGroupStore: useGoodsGroupStore(),
      presetsStore: usePresetsStore(),
      collectionProfileStore: typeof useCollectionProfileStore === 'function' ? useCollectionProfileStore() : null
    }
  }

  // ── 行级预设 / 背景：goods 同款增量水位 ──

  /**
   * 本地预设/背景有未推送改动时强制全量拉一次行表（用于推送 diff），否则用行水位增量。
   * full=true 表示本次是整库数据拉取（since=0，例如「拉取远端」/长按强制全量）：
   * 此时 merge 会按「远端全量」语义重建预设快照，行表也必须全量拉，否则只拿到增量行，
   * 未变更的分类/自定义字段/活动类型会被当成「远端已删」清空（数据丢失）。
   */
  function rowSinceFor(ctx, dirtyDomains, { full = false } = {}) {
    if (full) return { presetSince: 0, profileSince: 0 }
    const dirty = !!dirtyDomains && (dirtyDomains.has('presets') || dirtyDomains.has('profiles'))
    if (dirty) return { presetSince: 0, profileSince: 0 }
    return {
      presetSince: Number(ctx.presetRowSince) || 0,
      profileSince: Number(ctx.profileRowSince) || 0
    }
  }

  /**
   * 拉取成功后推进行水位：取本次可见行的最大 updated_at；全量行扫描（since=0）没拉到
   * 任何行时推进到 manifest 时间，表示「已完整核对过」。
   *
   * 行水位不能再用 manifest.synced_at 做上限：sync_push_rows（行级预设/背景）是独立 RPC，
   * 它的 now() 事务时间晚于同一轮推送里 sync_push 写下的 manifest.synced_at。若把水位钳在
   * manifest 时间，刚推上去的预设行 updated_at 永远大于水位 → 每次同步都被当成「远端新行」，
   * 叠加本地未推送改动就误报冲突；且 pull 时水位同样被钳住，冲突永远解不开（单设备死循环）。
   */
  async function advanceRowWatermarks(ctx, remoteData) {
    if (!ctx?.saveRowSyncedAt || !remoteData) return
    const cap = toTimestampMs(remoteData.manifest?.lastSyncAt) || (Date.now() + PULL_CLOCK_OVERLAP_MS)
    const maxTs = (rows) => (rows || []).reduce((max, row) => Math.max(max, toTimestampMs(row?.updatedAt)), 0)
    const presetRows = [...(remoteData.presetRows || []), ...(remoteData.presetRowsTrash || [])]
    const profileRows = [...(remoteData.collectionProfileRows || []), ...(remoteData.collectionProfileRowsTrash || [])]
    const complete = remoteData.rowDomainsComplete === true
    const presetMax = maxTs(presetRows)
    const profileMax = maxTs(profileRows)
    const presetTs = presetMax > 0 ? presetMax : (complete ? cap : 0)
    const profileTs = profileMax > 0 ? profileMax : (complete ? cap : 0)
    await ctx.saveRowSyncedAt({
      preset: presetTs > 0 ? new Date(presetTs).toISOString() : '',
      profile: profileTs > 0 ? new Date(profileTs).toISOString() : ''
    })
  }
  /**
   * 本地预设快照是否整体为空（六个域全空）。
   * 用于自愈：本地预设被清空（如历史版本「拉取远端」用增量行重建快照）后，
   * 普通增量 pull 也会强制全量拉一次行表，把云端仍在的分类/字段/活动类型补回来，
   * 不必依赖「强制全量拉取」（后者会用远端覆盖本地未推送的商品改动）。
   * 拿不到 store 字段时返回 false（测试/精简环境不改变原有行为）。
   */
  function isPresetsSnapshotEmpty(presetsStore) {
    if (!presetsStore) return false
    const read = (value) => value?.value ?? value
    const fields = ['categories', 'ips', 'characters', 'characterBindings', 'storageLocations', 'eventTypes', 'customFieldDefs']
    const present = fields.filter((field) => presetsStore[field] !== undefined)
    if (present.length === 0) return false
    return present.every((field) => {
      const value = read(presetsStore[field])
      return !Array.isArray(value) || value.length === 0
    })
  }

  // ── pull() — unified pull entry point ──

  async function pull(ctx, opts = {}) {
    const { tables, since = 0, silent = false, schemaResync = false, forceAlign = false } = opts
    const be = ctx.backend || backend
    const stores = getLocalStores()
    let localBatchDrafts = []
    try { localBatchDrafts = await getAllBatchDrafts() } catch { localBatchDrafts = [] }
    const storesWithDrafts = { ...stores, batchDrafts: localBatchDrafts }
    const isIncremental = since > 0 && !!be.pullAll
    const pullSource = opts.source || (schemaResync ? 'schemaResync' : 'pull')
    log.info('pull:start', { incremental: isIncremental, since, silent, tables: tables || 'all' })

    try {
      // 1. Read remote data
      // 拉取开始时刻：reader 对 NULL updated_at 的 Date.now() 回退值恒晚于它，
      // mergeToLocal 据此把这类回退值排除在水位线统计外
      const pullStartMs = Date.now()
      const remoteData = await readRemoteData(be, {
        since: sinceWithOverlap(since),
        // 有本地未推送改动时全量拉行表（用于推送 diff），否则用行级水位增量；
        // 整库数据拉取（!isIncremental）时行表也必须全量拉，否则 merge 重建快照会丢行；
        // 本地预设快照被清空时同样全量拉一次，自动把云端行补回（自愈）。
        ...rowSinceFor(ctx, opts.dirtyDomains, { full: !isIncremental || isPresetsSnapshotEmpty(stores.presetsStore) }),
        trackSyncStep,
        source: pullSource
      })

      if (remoteData.manifest?.imageCloudId) {
        await ctx.saveImageCloudId(remoteData.manifest.imageCloudId)
      }

      // 缓存维护模式状态（无条件写入：null = 管理员已解除，需清掉本地缓存）
      if (ctx.saveMaintenanceMode && remoteData.manifest) {
        await ctx.saveMaintenanceMode(remoteData.manifest.maintenanceMode || null)
      }
      if (ctx.saveAnnualReportConfig && remoteData.manifest) {
        await ctx.saveAnnualReportConfig(remoteData.manifest.annualReportConfig || null)
      }

      // 中断推送恢复：上次推送若已写入远端但本地水位线未保存，先快进水位线避免误报冲突
      if (!isIncremental && remoteData.manifest) await reconcilePendingPush(ctx, remoteData.manifest)

      // 2. Incremental mode: direct merge, skip diff/conflict
      if (isIncremental) {
        // 用合并返回的实际落库计数（而非拉取行数）驱动结果提示：
        // 重叠窗口重复拉到的已合并行是幂等空操作，不应计入
        let pullCounts = null
        let remoteWatermark = 0
        await trackSyncStep(
          i18n.global.t('sync.phase.pull'),
          async () => {
            const merged = await mergeToLocal(storesWithDrafts, remoteData, { reconcileMissing: false, pullStartMs, resolveRechargeImage: be?.getImagePublicUrl || null, resolveProfileImage: be?.getImagePublicUrl || null, presetsDirty: !!(opts.dirtyDomains && (opts.dirtyDomains.has('presets') || opts.dirtyDomains.has('profiles'))), budgetDirty: hasDirtyBudget(ctx, opts.dirtyDomains) })
            pullCounts = merged.counts
            remoteWatermark = merged.remoteWatermark
            await advanceRowWatermarks(ctx, remoteData)
          },
          {
            startDetail: i18n.global.t('sync.step.readData.startIncremental'),
            category: 'pull',
            successDetail: () => `✓ ${sumPullCounts(pullCounts)} items merged`
          }
        )
        // Web 端确保拉取合并结果落盘后再推进水位线
        await flushDbWrites().catch(() => {})
        // 水位线必须与 sync_pull 的比较列（行内 updated_at，推送方客户端时间域）同域：
        // 用拉到行的最大 updated_at 推进。清单 synced_at 是服务器时间域、new Date() 是
        // 本机时间域，跨域取值在时钟偏移下会令水位线超前而漏拉；无新行时不推进（只进不退）
        // 上限钳制：时钟偏快的设备会把行 updated_at 推到未来，未钳制会令本机水位线
        // 永久超前、跳过其他正常设备的行；钳到清单 synced_at（服务器域），
        // 拿不到清单时退用本机 now + 时钟容差
        const watermarkCapMs = toTimestampMs(remoteData.manifest?.lastSyncAt) || (Date.now() + PULL_CLOCK_OVERLAP_MS)
        if (remoteWatermark > watermarkCapMs) remoteWatermark = watermarkCapMs
        const prevWatermarkMs = ctx.lastSyncedAt ? new Date(ctx.lastSyncedAt).getTime() : 0
        if (remoteWatermark > prevWatermarkMs) {
          const ts = new Date(remoteWatermark).toISOString()
          await ctx.saveLastSyncedAt(ts)
          if (remoteData.events.length > 0) await ctx.saveEventLastSyncedAt(ts)
        }
        // 服务器域水位线推进到本次已见的 manifest synced_at，
        // 让后续 quickPush / fullSync 的 remote-ahead 判定不再误报
        await saveServerWatermark(ctx, remoteData.manifest?.lastSyncAt)
        if (sumPullCounts(pullCounts) === 0) {
          log.info('pull:done', { action: 'no_changes', incremental: true })
          return { action: 'no_changes' }
        }
        log.info('pull:done', { action: 'pulled', incremental: true, ...pullCounts })
        return { action: 'pulled', ...pullCounts }
      }

      // 3. Full mode: diff
      const diff = diffLocalRemote(stores, remoteData)
      // Schema resync（同步格式版本升级回填）：旧版本拉取时丢弃了新字段并把水位线推进到
      // 这些行之后，增量拉取不会重放它们。此处全量重拉，令所有行参与图片水合，
      // 并让 merge 按 >= 重放相等时间戳的远端行（mergeToLocal 的 forceReapply）。
      if (schemaResync || forceAlign) {
        diff.changedGoodsIds = new Set((remoteData.goods || []).map(g => g.id))
        diff.changedTrashIds = new Set((remoteData.trash || []).map(t => t.id))
        diff.hasChanges = true
      } else if (!diff.hasChanges) {
        // 数据行没变化也要看行级预设/背景：否则只改预设时会误报 no_changes。
        const presetsDirty = opts.dirtyDomains?.has('presets') || opts.dirtyDomains?.has('profiles')
        if (!hasPresetRowDelta(remoteData) && !presetsDirty) {
          await ctx.saveLastSyncedAt(remoteData.manifest?.lastSyncAt || new Date().toISOString())
          await saveServerWatermark(ctx, remoteData.manifest?.lastSyncAt)
          await advanceRowWatermarks(ctx, remoteData)
          return { action: 'no_changes', ...conflict.getLocalChangesSince(remoteData.manifest?.lastSyncAt ? new Date(remoteData.manifest.lastSyncAt).getTime() : 0) }
        }
      }

      // 4. Conflict detection (non-silent only; schema resync 直接回填，不弹冲突)
      const localSyncTime = ctx.lastSyncedAt ? new Date(ctx.lastSyncedAt).getTime() : 0
      const localChanges = conflict.getLocalChangesSince(localSyncTime)
      if (!silent && !schemaResync && localChanges.hasChanges) {
        log.warn('pull:conflict', { localSyncTime, remoteTime: remoteData.manifest?.lastSyncAt, remoteDevice: remoteData.manifest?.deviceId })
        return {
          action: 'conflict', statusMessage: 'sync.remoteDataDetected',
          conflictData: {
            remoteTime: remoteData.manifest?.lastSyncAt, remoteDevice: remoteData.manifest?.deviceId,
            localTime: ctx.lastSyncedAt, localModifiedTime: ctx.getLatestLocalModifiedAt(),
            ...buildConflictCounts(stores, remoteData, diff), isPullOnly: true
          }
        }
      }

      // 5. Hydrate images + merge
      let restoredCount = 0
      let pullCounts = null
      await trackSyncStep(
        i18n.global.t('sync.step.restoreCollectionImages'),
        async () => {
          // 预热云端文件列表缓存：getImagePublicUrl 依赖它区分
          // 用户目录新文件与根目录旧文件，冷缓存会生成指错位置的 URL
          if (be.getExistingImageCloud) await be.getExistingImageCloud().catch(() => {})
          const imgStats = await hydrateRemoteImages(image, be, remoteData, diff)
          restoredCount = imgStats?.restoredImages || 0
          const merged = await mergeToLocal(storesWithDrafts, remoteData, {
            reconcileMissing: !remoteData.isIncremental && !schemaResync && !forceAlign, diff,
            shouldApplyRemoteItem: ctx.shouldApplyRemoteItem,
            forceReapply: schemaResync,
            forceAlign,
            localSyncTime,
            presetsDirty: !!(opts.dirtyDomains && (opts.dirtyDomains.has('presets') || opts.dirtyDomains.has('profiles'))),
            budgetDirty: hasDirtyBudget(ctx, opts.dirtyDomains),
            dirtyGoodsIds: ctx.getDirtyGoodsIds,
            resolveRechargeImage: be?.getImagePublicUrl || null,
            resolveProfileImage: be?.getImagePublicUrl || null
          })
          pullCounts = merged.counts
          await advanceRowWatermarks(ctx, remoteData)
          if (be.getImagePublicUrl) {
            const { cleanupBase64Images } = await import('@/stores/goods/goodsSync')
            await cleanupBase64Images(stores.goodsStore.list, stores.goodsStore.trashList, be).catch(() => {})
          }
        },
        {
          startDetail: i18n.global.t('sync.step.restoreCollectionImages.start'),
          category: 'image',
          successDetail: () => i18n.global.t('sync.step.restoreCollectionImages.success', { count: restoredCount })
        }
      )
      await flushDbWrites().catch(() => {})
      if (remoteData.manifest?.lastSyncAt) await ctx.saveLastSyncedAt(remoteData.manifest.lastSyncAt)
      await saveServerWatermark(ctx, remoteData.manifest?.lastSyncAt)
      log.info('pull:done', { action: 'pulled', schemaResync, restoredImages: restoredCount, ...pullCounts })
      return { action: 'pulled', schemaResync, ...pullCounts }
    } catch (e) {
      log.error('pull:failed', e)
      wrapSyncError(e, PHASE_PULL)
    }
  }

  // ── sync() — unified sync entry point ──

  async function sync(ctx, opts = {}) {
    const { dirtyDomains, dirtyGoodsIds, source } = opts
    const be = ctx.backend || backend
    const stores = getLocalStores()
    await ctx.ensureEventsStoreReady()
    log.info('sync:start', {
      source: source || 'unknown',
      dirtyDomains: dirtyDomains ? [...dirtyDomains] : null,
      dirtyGoodsCount: dirtyGoodsIds ? dirtyGoodsIds.size : 0
    })

    // 维护模式检查：优先复用入口（doSync/pull）预读的 manifest，消掉同轮同步的重复请求。
    // 无条件写入（null = 管理员已解除，需清掉本地缓存，否则自动同步会静默停摆）；
    // 入口读失败时重读一次，仍拿不到（无 readManifest 能力）则保留原缓存不动
    if (ctx.saveMaintenanceMode) {
      try {
        const preManifest = ctx.preReadManifest ?? (be.readManifest ? await be.readManifest() : undefined)
        if (preManifest !== undefined) {
          await ctx.saveMaintenanceMode(preManifest?.maintenanceMode || null)
          if (ctx.saveAnnualReportConfig) await ctx.saveAnnualReportConfig(preManifest?.annualReportConfig || null)
        }
      } catch (_) {}
    }

    try {
      // Quick push path: single goods edit, no remote read needed
      if (canQuickPush(be, dirtyGoodsIds, dirtyDomains)) {
        try {
          const result = await quickPush(ctx, dirtyGoodsIds, source, dirtyDomains)
          log.info('sync:quick-push:done', { pushedItems: result.pushedItems, pushedTrash: result.pushedTrash })
          return result
        } catch (e) {
          log.warn('quickPush failed, falling back to full sync', e.message)
          // Fall through to full sync
        }
      }

      return await fullSync(ctx, stores, be, opts)
    } catch (e) {
      log.error('sync:failed', e)
      wrapSyncError(e, PHASE_PUSH)
    }
  }

  function canQuickPush(be, dirtyGoodsIds, dirtyDomains) {
    return be.pushAll
      && dirtyGoodsIds && dirtyGoodsIds.size > 0
      && dirtyDomains
      && dirtyDomains.has('goods')
      && [...dirtyDomains].every((domain) => domain === 'goods' || domain === 'budget')
  }

  // ── Quick push: direct upsert of specific dirty goods ──

  async function quickPush(ctx, dirtyIds, source = '', dirtyDomains = null) {
    const be = ctx.backend || backend
    const goodsStore = useGoodsStore()

    const itemsToPush = []
    const trashToPush = []
    for (const id of dirtyIds) {
      const item = goodsStore.list.find(g => g.id === id)
      if (item) { itemsToPush.push(item); continue }
      const trashItem = goodsStore.trashList.find(g => g.id === id)
      if (trashItem) trashToPush.push(trashItem)
    }

    if (itemsToPush.length === 0 && trashToPush.length === 0) {
      throw new Error('QUICK_PUSH_ITEMS_NOT_FOUND')
    }

    // Check for local-only images
    for (const item of [...itemsToPush, ...trashToPush]) {
      if (!Array.isArray(item.images)) continue
      for (const img of item.images) {
        const uri = String(img?.uri || '')
        const mode = String(img?.storageMode || '')
        if (mode === 'linked-local' || mode === 'inline-local' || mode === 'cloud-local' || mode === 'gist-local'
          || uri.startsWith('data:image/') || uri.startsWith('blob:') || uri.startsWith('file:')
          || uri.includes('localhost')) {
          throw new Error('QUICK_PUSH_HAS_LOCAL_IMAGES')
        }
      }
    }

    const db = be.getDb()
    const currentDeviceId = ctx.deviceId || ''

    // Read existing manifest for non-count fields (image_bucket, timestamps, budget)
    let existingManifest = null
    try {
      const uid = typeof userIdRef === 'function' ? userIdRef() : ''
      // 防止未登录用户查询导致 PostgreSQL "invalid input syntax for type uuid" 错误
      if (!uid || typeof uid !== 'string' || uid.trim() === '') {
        throw new Error('QUICK_PUSH_MISSING_USER_ID')
      }
      const { data, error } = await db.from('sync_manifest').select('*').eq('user_id', uid).limit(1)
      if (error) throw error
      if (data && data.length > 0) existingManifest = data[0]
    } catch {
      // 读不到清单就无法确认远端状态，降级走 fullSync（自带重试与冲突检测）
      throw new Error('QUICK_PUSH_MANIFEST_READ_FAILED')
    }

    // 远端清单时间领先「最后已见 manifest」水位线：其他设备已推送而本机尚未拉取，
    // 此时推送并快进水位线会越过对方的行、造成永久漏拉 —— 降级走 fullSync 先比对再推送。
    // 必须同为服务器时间域比较：行域水位线恒早于 manifest.synced_at，混比会常态化误降级
    const remoteSyncedMs = toTimestampMs(existingManifest?.synced_at)
    const localWatermarkMs = getServerSyncTimeMs(ctx)
    if (remoteSyncedMs > localWatermarkMs) {
      // 例外 1：远端清单的最后写入者就是本机（existingManifest 是 raw snake_case 行），
      // 领先只是服务器时间/网络延迟差，且可能是旧版本未保存服务器 synced_at 留下的滞后水位线。
      // 例外 2：领先量在时钟容差内（旧版水位线残差，重装后 device_id 变化也能自愈）。
      // 两者都对齐服务器水位线后继续快推，不必降级到 fullSync，更不能弹冲突。
      const remoteManifestDeviceId = String(existingManifest?.device_id || '')
      const sameDeviceManifest = remoteManifestDeviceId !== ''
        && currentDeviceId !== ''
        && remoteManifestDeviceId === String(currentDeviceId)
      const aheadMs = remoteSyncedMs - localWatermarkMs
      const timeSkewResidue = localWatermarkMs > 0 && aheadMs <= MANIFEST_AHEAD_TOLERANCE_MS
      if (sameDeviceManifest || timeSkewResidue) {
        log.info('sync:quick-push:self-manifest-ahead', {
          remoteSyncedAt: existingManifest.synced_at,
          localWatermarkMs,
          aheadMs,
          deviceId: currentDeviceId,
          sameDeviceManifest
        })
        await saveServerWatermark(ctx, existingManifest.synced_at)
      } else {
        throw new Error('QUICK_PUSH_REMOTE_AHEAD')
      }
    }

    // Single RPC: push items + manifest. Presets use sync_push_rows in fullSync.
    const syncTimestamp = new Date().toISOString()

    // crash-safe：先持久化 pending-push 标记再写远端
    await setPendingPush(ctx, { ts: syncTimestamp, deviceId: currentDeviceId })

    const budgetDirty = !!dirtyDomains?.has('budget')
    const localBudget = budgetDirty ? await readBudgetSettings() : null
    const pushResult = await be.pushAll({
      goods: itemsToPush,
      goodsTrash: trashToPush,
      deviceId: currentDeviceId,
      syncedAt: syncTimestamp,
      imageBucket: existingManifest?.image_bucket ?? 'goods-images',
      rechargeUpdatedAt: existingManifest?.recharge_updated_at ?? null,
      eventUpdatedAt: existingManifest?.event_updated_at ?? null,
      source: source || 'quickPush'
    })
    let budgetSyncedAt = null
    if (budgetDirty && typeof be.writeBudget === 'function') {
      const budgetResult = await be.writeBudget(localBudget || {})
      budgetSyncedAt = budgetResult?.syncedAt || null
    }

    // 水位线优先用服务器侧 synced_at（新版 RPC 返回），消除设备时钟偏移
    await ctx.saveLastSyncedAt(pushResult?.syncedAt || syncTimestamp)
    await saveServerWatermark(ctx, pushResult?.syncedAt || syncTimestamp)
    await dropPendingPush(ctx)

    return { action: 'pushed', pushedItems: itemsToPush.length, pushedTrash: trashToPush.length, serverSyncedAt: budgetSyncedAt || pushResult?.syncedAt || null }
  }

  // ── Full sync: read remote → compare → push or pull ──

  async function fullSync(ctx, stores, be, opts = {}) {
    const { dirtyDomains, dirtyGoodsIds } = opts
    const syncSource = opts.source || 'fullSync'
    const dirty = dirtyDomains
    const isRechargeDirty = !dirty || dirty.has('recharge')
    const isEventsDirty = !dirty || dirty.has('events')
    const isGoodsDirty = !dirty || dirty.has('goods') || dirty.has('presets') || dirty.has('profiles') || dirty.has('group')
    // 行级表只在真正有本地未推送改动时才算 dirty；不再用 !!dirty 兜底，否则每次同步都会进入同步流程
    const isPresetsDirty = !!dirty && (dirty.has('presets') || dirty.has('profiles'))
    // 预算同样只在显式标脏时才算「有本地改动」：无脏标记的普通同步/手动同步
    // 不能把本机可能滞后的预算当成新值推送（会覆盖其他设备刚设置的预算）
    const isBudgetDirty = !!dirty && dirty.has('budget')
    const isBatchDraftDirty = !dirty || dirty.has('batchDrafts')
    const hasDirtyGoodsIds = dirtyGoodsIds && dirtyGoodsIds.size > 0

    // 读取本地草稿快照：供 diff/计数/GC 使用（不经过 Pinia store）
    let localBatchDrafts = []
    try {
      localBatchDrafts = await getAllBatchDrafts()
    } catch (e) {
      log.warn('getAllBatchDrafts failed', e)
    }
    const storesWithDrafts = { ...stores, batchDrafts: localBatchDrafts }

    // 1. Read manifest — 直查 sync_manifest（manifest-only），
    // 避免 sync_pull 以 since=0 全量拉整库后只留清单丢弃数据行
    let remoteManifest
    try {
      remoteManifest = be.readManifest
        ? await be.readManifest()
        : (await readRemoteData(be, { trackSyncStep, source: syncSource })).manifest
    } catch (e) { wrapSyncError(e, PHASE_READ_MANIFEST) }
    if (remoteManifest?.imageCloudId) await ctx.saveImageCloudId(remoteManifest.imageCloudId)

    // 缓存维护模式状态（从 manifest 中提取，零额外请求）
    // 无条件写入：null = 管理员已解除，需清掉本地缓存
    if (ctx.saveMaintenanceMode && remoteManifest) {
      await ctx.saveMaintenanceMode(remoteManifest.maintenanceMode || null)
    }
    if (ctx.saveAnnualReportConfig && remoteManifest) {
      await ctx.saveAnnualReportConfig(remoteManifest.annualReportConfig || null)
    }

    // 中断推送恢复（crash-safe push）
    await reconcilePendingPush(ctx, remoteManifest)

    // 2. Read remote data (incremental — only changed since last sync)
    const localSyncTime = ctx.lastSyncedAt ? new Date(ctx.lastSyncedAt).getTime() : 0

    let remoteData
    try {
      remoteData = await readRemoteData(be, {
        since: sinceWithOverlap(localSyncTime),
        // 无行水位（首次同步/整库拉取）或本地预设快照被清空时，行级预设也必须全量拉，
        // 避免重建快照丢行 / 让云端仍在的预设行自动补回本地
        ...rowSinceFor(ctx, opts.dirtyDomains, {
          full: localSyncTime <= 0 || isPresetsSnapshotEmpty(stores.presetsStore)
        }),
        trackSyncStep,
        source: syncSource
      })
    } catch (e) { wrapSyncError(e, PHASE_READ_REMOTE) }
    remoteData.manifest = remoteManifest

    // 3. Compare
    const remoteTime = remoteManifest?.lastSyncAt ? new Date(remoteManifest.lastSyncAt).getTime() : 0
    // 分支判定用服务器域水位线：remoteTime 是 manifest.synced_at（服务器时间域），
    // 与行域 localSyncTime 混比会把增量拉取后的正常状态误判为远端领先
    const serverSyncTime = getServerSyncTimeMs(ctx)
    const localChanges = conflict.getLocalChangesSince(localSyncTime)
    // getLocalChangesSince 不扫 batch_drafts：仅草稿 dirty 时不要伪装成冲突，
    // 远端略领先会走「先 pull 再 push 草稿」路径（见下方 pull 分支）
    const draftsDomainDirty = !!(dirty && dirty.has('batchDrafts'))

    let hasDataDiff = hasDirtyGoodsIds
    let goodsDiff = null
    if (isGoodsDirty && !hasDirtyGoodsIds) {
      goodsDiff = diffLocalRemote(stores, remoteData, { incremental: remoteData.isIncremental })
      hasDataDiff = goodsDiff.hasChanges
    }
    // 兜底：脏标记缺失（历史误清）或增量 diff 漏检本地较新行时，用水位线增量识别待推送变更。
    // diffLocalRemote/compareStateSync 在 incremental 下跳过 localOnly：远端旧行（updated_at
    // 早于水位线）不在增量 remoteData 里时，本地较新行会在比对中隐形，导致手动上传误报 no_changes。
    if (!hasDataDiff
      && (localChanges.updatedGoods > 0 || localChanges.updatedTrash > 0
        || localChanges.updatedGroups > 0 || localChanges.updatedGroupItems > 0)) {
      hasDataDiff = true
    }
    let hasRechargeDataDiff = isRechargeDirty
      ? (() => {
          const allLocal = stores.rechargeStore.exportBackup({ includeDeleted: true, stripImage: false }) || []
          const localActive = allLocal.filter(r => !r.deleted)
          const localTrash = allLocal.filter(r => r.deleted)
          return compareStateSync(localActive, remoteData.recharge || [], { incremental: false }).hasChanges
            || compareStateSync(localTrash, remoteData.rechargeTrash || [], { incremental: false }).hasChanges
        })()
      : false
    if (!hasRechargeDataDiff && localChanges.updatedRecharge > 0) hasRechargeDataDiff = true
    let hasEventDataDiff = isEventsDirty
      ? (() => {
          const allEvents = stores.eventsStore.list || []
          const localActive = allEvents.filter(e => !e.deleted)
          const localTrash = allEvents.filter(e => e.deleted)
          return compareStateSync(localActive, remoteData.events || [], { incremental: false }).hasChanges
            || compareStateSync(localTrash, remoteData.eventsTrash || [], { incremental: false }).hasChanges
        })()
      : false
    if (!hasEventDataDiff && localChanges.updatedEvents > 0) hasEventDataDiff = true
    const hasBatchDraftDataDiff = isBatchDraftDirty
      ? (() => {
          const localActive = localBatchDrafts.filter(d => !d.deleted)
          const localTrash = localBatchDrafts.filter(d => d.deleted)
          return compareStateSync(localActive, remoteData.batchDrafts || [], { incremental: false }).hasChanges
            || compareStateSync(localTrash, remoteData.batchDraftsTrash || [], { incremental: false }).hasChanges
        })()
      : false
    const localBudgetSettings = isBudgetDirty ? await readBudgetSettings() : null
    const hasBudgetDiff = isBudgetDirty && localBudgetSettings && (
      normalizeBudgetValue(localBudgetSettings.monthly) !== normalizeBudgetValue(remoteManifest?.budgetMonthly)
      || normalizeBudgetValue(localBudgetSettings.yearly) !== normalizeBudgetValue(remoteManifest?.budgetYearly)
    )
    const remotePresetRowsChanged = hasPresetRowDelta(remoteData)
    // 预设/背景不再比较整块快照；本地脏域或行级增量即代表需要同步。
    const hasPresetsDiff = isPresetsDirty || remotePresetRowsChanged
    const hasEffectiveDiff = hasDataDiff || hasRechargeDataDiff || hasEventDataDiff || hasBatchDraftDataDiff || hasBudgetDiff || hasPresetsDiff
    log.info('sync:compare', {
      hasDataDiff, hasRechargeDataDiff, hasEventDataDiff, hasBatchDraftDataDiff, hasBudgetDiff, hasPresetsDiff,
      remoteTime, localSyncTime, serverSyncTime, localChanges: localChanges.hasChanges
    })

    if (!hasEffectiveDiff) {
      // 远端清单时间（服务器时间域）比本地时钟可靠；远端不更新时维持现有水位线不动
      const noChangeWatermark = remoteTime > serverSyncTime
        ? remoteManifest.lastSyncAt
        : (ctx.lastSyncedAt || new Date().toISOString())
      await ctx.saveLastSyncedAt(noChangeWatermark)
      if (remoteTime > serverSyncTime) await saveServerWatermark(ctx, remoteManifest.lastSyncAt)
      await advanceRowWatermarks(ctx, remoteData)
      return { action: 'no_changes', ...conflict.getLocalChangesSince(remoteTime || localSyncTime) }
    }

    // 4. Pull or push
    // 远端清单的最后写入者就是本机时，manifest 时间领先本地服务器水位线只是服务器时间/
    // 网络延迟差，不是「其他设备更新」：不弹冲突、不 pull，直接把服务器水位线对齐本机
    // 上一次推送的清单时间（老版本客户端留下滞后水位线的自愈路径），继续走 push。
    // 同理，领先量在 MANIFEST_AHEAD_TOLERANCE_MS 内也视为旧版水位线残差（重装后
    // device_id 变化时无法用 deviceId 判定），一次性对齐后继续 push，避免卡在冲突循环。
    const sameDeviceManifest = isOwnManifestDevice(remoteManifest, ctx)
    const manifestAheadMs = remoteTime - serverSyncTime
    const timeSkewResidue = manifestAheadMs > 0 && manifestAheadMs <= MANIFEST_AHEAD_TOLERANCE_MS
    if (manifestAheadMs > 0 && (sameDeviceManifest || timeSkewResidue)) {
      log.info('sync:self-manifest-ahead', {
        remoteTime: remoteManifest.lastSyncAt,
        serverSyncTime: ctx.lastServerSyncedAt,
        aheadMs: manifestAheadMs,
        deviceId: ctx.deviceId,
        sameDeviceManifest
      })
      await saveServerWatermark(ctx, remoteManifest.lastSyncAt)
    }
    // 行级预设/背景有远端新行时：本地无待推送改动才走 pull 合并；本地有改动时不要弹冲突
    // —— 行级预设行是独立 RPC 写入的（updated_at 晚于 manifest），仅由它触发的"远端领先"
    // 并不代表数据冲突。直接走 push 把本地改动推上去，预设行留给下一次同步（本地已无改动）
    // 走 pull 合并，避免单设备也被行级预设的增量反复卡死在冲突弹窗。
    const presetRowsAhead = remotePresetRowsChanged && !isPresetsDirty
    const remoteDataAhead = (remoteTime > serverSyncTime && !sameDeviceManifest && !timeSkewResidue)
      || (presetRowsAhead && !localChanges.hasChanges)
    if (remoteDataAhead) {
      if (!remoteManifest) {
        // First sync — push local data
        return doPush(ctx, stores, be, { hasDataDiff: true, hasRechargeDataDiff: true, hasEventDataDiff: true, hasBatchDraftDataDiff: true, hasPresetsDiff: true, source: syncSource })
      }
      // Batch drafts are a temporary local editing workspace. If this device
      // has a dirty draft, push it before pulling a newer remote manifest;
      // otherwise mergeBatchDraftsFromRemote would let remote LWW erase the
      // local edit/delete before the follow-up push gets a chance to run.
      if (draftsDomainDirty) {
        return doPush(ctx, stores, be, {
          hasDataDiff: false,
          hasRechargeDataDiff: false,
          hasEventDataDiff: false,
          hasBatchDraftDataDiff: true,
          // doSync 会在 pushed 后清空本轮全部脏域：预算同样有本地未推送改动时必须一起推，
          // 否则预算脏标记被清掉、改动永远上不了云
          hasBudgetDiff: Boolean(hasBudgetDiff),
          hasPresetsDiff: false,
          remoteData,
          localBatchDrafts
        })
      }
      if (localChanges.hasChanges) {
        log.warn('sync:conflict', { remoteTime: remoteManifest.lastSyncAt, remoteDevice: remoteManifest.deviceId, localTime: ctx.lastSyncedAt })
        return {
          action: 'conflict', statusMessage: 'sync.conflictDetected',
          conflictData: {
            remoteTime: remoteManifest.lastSyncAt, remoteDevice: remoteManifest.deviceId,
            localTime: ctx.lastSyncedAt, localModifiedTime: ctx.getLatestLocalModifiedAt(),
            ...buildConflictCounts(stores, remoteData)
          }
        }
      }
      // Pull — reuse diff from earlier if available, otherwise compute now
      const diff = goodsDiff || diffLocalRemote(stores, remoteData, { incremental: remoteData.isIncremental })
      let restoredCount = 0
      let pullCounts = null
      await trackSyncStep(
        i18n.global.t('sync.phase.pull'),
        async () => {
          // 预热云端文件列表缓存：getImagePublicUrl 依赖它区分
          // 用户目录新文件与根目录旧文件，冷缓存会生成指错位置的 URL
          if (be.getExistingImageCloud) await be.getExistingImageCloud().catch(() => {})
          const imgStats = await hydrateRemoteImages(image, be, remoteData, diff)
          restoredCount = imgStats?.restoredImages || 0
          const merged = await mergeToLocal(storesWithDrafts, remoteData, {
            reconcileMissing: !remoteData.isIncremental, diff,
            shouldApplyRemoteItem: ctx.shouldApplyRemoteItem,
            localSyncTime,
            presetsDirty: isPresetsDirty,
            budgetDirty: isBudgetDirty,
            dirtyGoodsIds: ctx.getDirtyGoodsIds,
            // 本地 presets 有未推送改动（刚新建/删除自定义字段、改分类…）时不被远端快照覆盖
            resolveRechargeImage: be?.getImagePublicUrl || null,
            resolveProfileImage: be?.getImagePublicUrl || null
          })
          pullCounts = merged.counts
          await advanceRowWatermarks(ctx, remoteData)
          if (be.getImagePublicUrl) {
            const { cleanupBase64Images } = await import('@/stores/goods/goodsSync')
            await cleanupBase64Images(stores.goodsStore.list, stores.goodsStore.trashList, be).catch(() => {})
          }
        },
        {
          startDetail: i18n.global.t('sync.step.restoreCollectionImages.start'),
          category: 'pull',
          successDetail: () => i18n.global.t('sync.step.restoreCollectionImages.success', { count: restoredCount })
        }
      )
      await flushDbWrites().catch(() => {})
      if (remoteManifest?.lastSyncAt) await ctx.saveLastSyncedAt(remoteManifest.lastSyncAt)
      await saveServerWatermark(ctx, remoteManifest?.lastSyncAt)
      // 拉取后本地仍有脏域：立刻再推一次，避免 doSync 的 clearDirtyDomains 吞掉这些改动。
      // 行级预设/背景在 pull 中先按行合并；本地脏域随后补推，避免脏标记被清掉。
      // 预算同理：拉取阶段已跳过本地脏预算的覆盖，这里必须把它补推上去。
      if (draftsDomainDirty || hasBatchDraftDataDiff || isPresetsDirty || hasBudgetDiff) {
        const pushAfterPull = await doPush(ctx, stores, be, {
          hasDataDiff: false,
          hasRechargeDataDiff: false,
          hasEventDataDiff: false,
          hasBatchDraftDataDiff: Boolean(draftsDomainDirty || hasBatchDraftDataDiff),
          hasBudgetDiff: Boolean(hasBudgetDiff),
          hasPresetsDiff: Boolean(isPresetsDirty),
          remoteData,
          localBatchDrafts,
          source: syncSource
        })
        return { ...pushAfterPull, pulledFirst: true, ...pullCounts }
      }
      return { action: 'pulled', ...pullCounts }
    }

    // Push (incremental — only send changed items)
    return doPush(ctx, stores, be, { hasDataDiff, hasRechargeDataDiff, hasEventDataDiff, hasBatchDraftDataDiff, hasBudgetDiff, hasPresetsDiff, hasDirtyGoodsIds, dirtyGoodsIds, remoteData, localBatchDrafts, source: syncSource })
  }

  // ── Push implementation ──

  /**
   * Count all unique cloud-referenced image files across all goods + events + drafts.
   */
  function countAllReferencedImageFiles(goodsStore, eventsStore, rechargeStore, batchDrafts = [], collectionProfileStore = null) {
    const { referencedFiles } = collectReferencedImageState({
      goods: goodsStore.list,
      trash: goodsStore.trashList,
      events: eventsStore.list || [],
      recharge: rechargeStore?.records || [],
      batchDrafts,
      collectionProfiles: collectionProfileStore?.getProfilesForSync?.() || null
    })
    return referencedFiles.size
  }

  async function doPush(ctx, stores, be, opts = {}) {
    const {
      hasDataDiff, hasRechargeDataDiff, hasEventDataDiff, hasBatchDraftDataDiff,
      hasBudgetDiff, hasPresetsDiff, hasDirtyGoodsIds, dirtyGoodsIds, remoteData,
      localBatchDrafts = null,
      source = ''
    } = opts

    let draftSnapshot = localBatchDrafts
    if (!draftSnapshot) {
      try { draftSnapshot = await getAllBatchDrafts() } catch { draftSnapshot = [] }
    }

    // Build payload (without uploading images yet)
    let existingImageCloud = await be.getExistingImageCloud()
    const { syncData, rechargeSyncData, eventSyncData, batchDraftSyncData, imageStats, imageUpdates } = await trackSyncStep(
      i18n.global.t('sync.step.buildGoodsPayload'),
      () => buildPayloadAndUploadImages(
        payload, image, be, {
          existingImageCloud,
          dirtyIds: hasDirtyGoodsIds ? dirtyGoodsIds : null,
          shouldWriteRecharge: hasRechargeDataDiff,
          shouldWriteEvent: hasEventDataDiff,
          shouldWriteBatchDrafts: hasBatchDraftDataDiff
        }
      ),
      {
        startDetail: i18n.global.t('sync.step.buildGoodsPayload.start'),
        category: 'local',
        successDetail: (result) => {
          const syncData = result.syncData
          return i18n.global.t('sync.step.buildGoodsPayload.success', {
            collection: (syncData.goods || []).length,
            trash: (syncData.trash || []).length,
            images: result.imageStats.imageFileCount
          })
        }
      }
    )

    // When only dirty items were processed, imageStats only counts their images.
    // The manifest needs the TOTAL image count across all items.
    if (hasDirtyGoodsIds) {
      imageStats.imageFileCount = countAllReferencedImageFiles(stores.goodsStore, stores.eventsStore, stores.rechargeStore, draftSnapshot, stores.collectionProfileStore)
    }

    // Build manifest
    const syncTimestamp = new Date().toISOString()
    const manifest = buildManifest(payload, imageStats, syncTimestamp, {
      syncData, rechargeSyncData, eventSyncData,
      goodsStore: stores.goodsStore, rechargeStore: stores.rechargeStore, eventsStore: stores.eventsStore,
      hasDirtyGoodsIds, shouldWriteRecharge: hasRechargeDataDiff, shouldWriteEvent: hasEventDataDiff,
      backend: be
    })

    // 预算域没有本地未推送改动时，清单必须沿用云端已有预算：
    // 否则「只改了一件藏品/活动」的推送也会把本机可能尚未拉到的旧预算（甚至 0）写回去，
    // 把其他设备刚设置的预算覆盖成旧值。
    if (manifest && !hasBudgetDiff && remoteData?.manifest) {
      manifest.budgetMonthly = normalizeBudgetValue(remoteData.manifest.budgetMonthly)
      manifest.budgetYearly = normalizeBudgetValue(remoteData.manifest.budgetYearly)
    }

    // crash-safe：先持久化 pending-push 标记（含本次推送时间戳），再写远端；
    // 若进程在远端写入成功后、本地水位线保存前被杀，下次同步由 reconcilePendingPush 快进水位线。
    // writeRemoteData 抛错时故意不清除标记：超时可能是"已生效但未确认"，正是标记要恢复的场景
    await setPendingPush(ctx, { ts: manifest.lastSyncAt, eventTs: eventSyncData.updatedAt || manifest.lastSyncAt, deviceId: ctx.deviceId || manifest.deviceId || '' })

    // Write data to remote FIRST — before uploading images.
    let serverSyncedAt = null
    try {
      const writeResult = await trackSyncStep(
        i18n.global.t('sync.step.pushData'),
        () => writeRemoteData(be, {
          syncData, rechargeSyncData, eventSyncData, batchDraftSyncData, manifest,
          existingCloud: existingImageCloud,
          remoteData,
          shouldWriteData: hasDataDiff,
          shouldWriteRecharge: hasRechargeDataDiff,
          shouldWriteEvent: hasEventDataDiff,
          shouldWriteBatchDrafts: hasBatchDraftDataDiff,
          shouldWritePresets: hasPresetsDiff,
          fullGoodsList: hasDirtyGoodsIds ? stores.goodsStore.list : null,
          fullTrashList: hasDirtyGoodsIds ? stores.goodsStore.trashList : null,
          source
        }),
        {
          startDetail: i18n.global.t('sync.step.pushData.start'),
          category: 'sync',
          successDetail: () => i18n.global.t('sync.step.pushData.success')
        }
      )
      serverSyncedAt = writeResult?.serverSyncedAt || null
    } catch (e) { wrapSyncError(e, PHASE_WRITE_DATA) }

    // 预算独立于商品清单写入，避免商品同步携带旧预算覆盖本地修改。
    if (hasBudgetDiff && typeof be.writeBudget === 'function') {
      try {
        const budget = await readBudgetSettings()
        const budgetResult = await trackSyncStep(
          i18n.global.t('sync.step.pushData'),
          () => be.writeBudget(budget),
          { category: 'sync' }
        )
        serverSyncedAt = budgetResult?.syncedAt || serverSyncedAt
      } catch (e) { wrapSyncError(e, PHASE_WRITE_DATA) }
    }

    // 行级预设墓碑已经随 sync_push_rows 落库成功：清掉本地墓碑，避免每次同步重复推送。
    // 写远端失败时保留（catch 不会走到这里），下次同步会重试。
    if (hasPresetsDiff && stores.presetsStore?.clearRowTombstones) {
      await stores.presetsStore.clearRowTombstones().catch((e) => log.warn('clear preset row tombstones failed:', e))
    }

    // Upload images AFTER data is safely written.
    // Track per-file success so local refs/base64 are only replaced for files that
    // actually reached the cloud — failed files keep their local copy and retry next sync.
    // 杀进程场景：本地草稿图片文件与 localImageUri 均不因上传中断而删除。
    const failedImageFiles = new Set()
    const pendingUploadFiles = Object.keys(imageUpdates).filter((name) => imageUpdates[name]?.content)
    if (Object.keys(imageUpdates).length > 0) {
      if (!existingImageCloud) existingImageCloud = await be.ensureImageCloud()
      try {
        const imgResult = await be.writeImages(existingImageCloud.id, imageUpdates)
        if (imgResult?.failed > 0) {
          log.warn(`image upload: ${imgResult.failed} failed, ${imgResult.uploaded} succeeded`)
        }
      }
      catch (e) { log.warn('image upload failed (data already saved):', e) }
      // Verify per-file success by re-listing cloud files (writeImages may partially fail)
      if (pendingUploadFiles.length > 0) {
        try {
          const freshCloud = await be.getExistingImageCloud()
          for (const name of pendingUploadFiles) {
            if (!freshCloud?.files?.[name]) failedImageFiles.add(name)
          }
        } catch (e) {
          // Listing failed — conservatively treat all pending uploads as failed
          for (const name of pendingUploadFiles) failedImageFiles.add(name)
          log.warn('image upload verification failed, keeping local image refs:', e)
        }
        if (failedImageFiles.size > 0) {
          log.warn(`${failedImageFiles.size} image(s) not confirmed in cloud, keeping local originals for retry`)
        }
      }
    } else {
      log.debug('no image updates to upload')
    }

    // Update local refs (skip images whose upload failed)
    await updateLocalRefs(stores.goodsStore, stores.eventsStore, stores.rechargeStore, syncData, eventSyncData, rechargeSyncData, be, failedImageFiles, batchDraftSyncData)
    // 收藏馆背景图上传成功后回填 cloudFileName / 公开 URL，让下次 presets 比较与云端逐字节一致
    if (stores.collectionProfileStore?.markProfileImagesAsRemote && syncData.presets?.collectionProfiles) {
      await stores.collectionProfileStore
        .markProfileImagesAsRemote(syncData.presets.collectionProfiles, be.getImagePublicUrl, failedImageFiles)
        .catch((e) => log.warn('mark profile background images as remote failed (non-fatal):', e))
    }

    // 孤儿图片回收（Supabase）：删除云端不再被引用、且归属当前用户的图片文件。
    // 必须放在 purgeSyncedDeleted 之前：已删除活动的墓碑引用此时仍在本地，其照片会被保留。
    // batchDrafts 必须计入本地 + 本次推送 payload：刚上传但本地尚未写 cloudFileName 的图不能被 GC。
    // 整体 try/catch，回收失败绝不影响同步结果。
    if (be.getImagePublicUrl && typeof be.removeImages === 'function') {
      try {
        const localDraftsForGc = draftSnapshot || []
        const pushedDrafts = [
          ...(batchDraftSyncData?.batchDrafts || []),
          ...(batchDraftSyncData?.batchDraftsTrash || [])
        ]
        const { referencedFiles, ownedEntityIds } = collectReferencedImageState({
          goods: stores.goodsStore.list,
          trash: stores.goodsStore.trashList,
          events: stores.eventsStore.list || [],
          recharge: stores.rechargeStore?.records || [],
          batchDrafts: [...localDraftsForGc, ...pushedDrafts],
          collectionProfiles: stores.collectionProfileStore?.getProfilesForSync?.() || null
        })
        const orphanFiles = image.collectSupabaseOrphanImageFiles(existingImageCloud, { referencedFiles, ownedEntityIds })
        if (orphanFiles.length > 0) {
          await trackSyncStep(i18n.global.t('sync.step.cleanOrphanImages'), async () => {
            const result = await be.removeImages(orphanFiles)
            return i18n.global.t('sync.step.cleanOrphanImages.result', { removed: result?.removed ?? 0, failed: result?.failed ?? 0 })
          }, { startDetail: i18n.global.t('sync.step.cleanOrphanImages.start', { count: orphanFiles.length }), category: 'image' })
        }
      } catch (e) {
        log.warn('orphan image GC failed (non-fatal):', e)
      }
    }

    // Purge locally-deleted records after successful push (sent to cloud as trash)
    if (stores.rechargeStore.purgeSyncedDeleted) {
      await stores.rechargeStore.purgeSyncedDeleted().catch(() => {})
    }
    if (stores.eventsStore.purgeSyncedDeleted) {
      await stores.eventsStore.purgeSyncedDeleted().catch(() => {})
    }
    if (stores.goodsGroupStore.purgeSyncedDeleted) {
      await stores.goodsGroupStore.purgeSyncedDeleted().catch(() => {})
    }

    // Clean up any remaining base64 images in SQLite (skip files whose upload failed)
    if (be.getImagePublicUrl) {
      const { cleanupBase64Images } = await import('@/stores/goods/goodsSync')
      await cleanupBase64Images(stores.goodsStore.list, stores.goodsStore.trashList, be, { skipFiles: failedImageFiles }).catch(() => {})
    }

    // Save timestamps —— Web 端先把 updateLocalRefs/cleanup 的本地写入落盘再推进水位线；
    // 水位线优先用服务器侧 synced_at（新版 RPC 返回），消除设备时钟偏移
    await flushDbWrites().catch(() => {})
    await ctx.saveLastSyncedAt(serverSyncedAt || manifest.lastSyncAt)
    await ctx.saveEventLastSyncedAt(eventSyncData.updatedAt || manifest.lastSyncAt)
    await saveServerWatermark(ctx, serverSyncedAt || manifest.lastSyncAt)
    await dropPendingPush(ctx)

    // Collect affected goods ids so the caller can re-mark them dirty for retry
    const failedImageItemIds = []
    if (failedImageFiles.size > 0) {
      for (const item of [...(syncData.goods || []), ...(syncData.trash || [])]) {
        if (!Array.isArray(item.images)) continue
        if (item.images.some(img => img?.cloudFileName && failedImageFiles.has(img.cloudFileName))) {
          failedImageItemIds.push(item.id)
        }
      }
    }

    // 收藏馆背景图上传失败：同样需要保持 profiles 脏标记，下次同步重试上传
    let failedProfileImages = 0
    if (failedImageFiles.size > 0 && syncData.presets?.collectionProfiles) {
      for (const map of [syncData.presets.collectionProfiles.ipProfiles, syncData.presets.collectionProfiles.characterProfiles]) {
        for (const set of Object.values(map || {})) {
          for (const item of set?.items || []) {
            if (item?.cloudFileName && failedImageFiles.has(item.cloudFileName)) failedProfileImages += 1
          }
        }
      }
    }

    log.info('push:done', {
      totalGoods: (syncData.goods || []).length,
      totalTrash: (syncData.trash || []).length,
      totalRecharge: (rechargeSyncData.recharge || []).length,
      totalEvents: (eventSyncData.events || []).length,
      totalDrafts: (batchDraftSyncData?.batchDrafts || []).length + (batchDraftSyncData?.batchDraftsTrash || []).length,
      failedImages: failedImageFiles.size
    })
    return {
      action: 'pushed',
      failedImages: failedImageFiles.size,
      failedImageItemIds,
      failedProfileImages,
      // 供 pulledFirst 分支判断「预算已随补推上传」，可以安全清掉 budget 脏标记
      pushedBudget: Boolean(hasBudgetDiff),
      ...imageStats,
      totalGoods: (syncData.goods || []).length,
      totalTrash: (syncData.trash || []).length,
      totalRecharge: (rechargeSyncData.recharge || []).length,
      totalEvents: (eventSyncData.events || []).length
    }
  }

  // ── Conflict resolution ──

  async function resolveConflict(ctx, useRemote) {
    log.info('conflict:resolve', { choice: useRemote ? 'use-remote' : 'keep-local' })
    if (useRemote) {
      return pull(ctx, { silent: true })
    }
    // Keep local: force push. Re-running sync() would re-detect the same conflict and loop.
    return forcePush(ctx)
  }

  // ── Force push: bypass conflict detection, local data wins ──

  // "保留本地"强推时，本地条目可能带着比远端更旧的 updatedAt 上传，
  // 其他设备按 LWW 会用远端（更新）副本反向覆盖，静默撤销用户的冲突决策。
  // 推送前把会被覆盖的条目 updatedAt 提升到远端之上，并写回本地保持两端一致。
  // 只 bump 远端严格更新的行（remoteTs > localTs）：相等时间戳无需 bump —— sync_push 的
  // upsert 条件本身就是 <=（相等也会覆盖写入），且 computeBucketDiff 对相等时间戳不推送；
  // 若相等也 bump，所有远端存在但内容未变的行都会被强制重推，大库会把整库塞进一次
  // sync_push，触发服务器 statement timeout。
  async function bumpTimestampsForForcePush(stores, remoteData, conflictRemoteMs) {
    const nowMs = Date.now()
    const buildRemoteTsMap = (...lists) => {
      if (!remoteData) return null
      const map = new Map()
      for (const arr of lists) {
        for (const row of (arr || [])) {
          const ts = getItemTimestamp(row)
          const prev = map.get(row.id)
          if (prev === undefined || ts > prev) map.set(row.id, ts)
        }
      }
      return map
    }
    // map 为 null（远端读取失败）时无从判断哪些条目会被覆盖，全部提升
    const bump = (items, map) => {
      const changed = []
      for (const item of (items || [])) {
        const localTs = getItemTimestamp(item)
        const remoteTs = map ? map.get(item.id) : undefined
        if (map && (remoteTs === undefined || remoteTs <= localTs)) continue
        item.updatedAt = Math.max(localTs, remoteTs || 0, conflictRemoteMs, nowMs) + 1
        changed.push(item)
      }
      return changed
    }

    const goodsTsMap = buildRemoteTsMap(remoteData?.goods, remoteData?.trash)
    const changedGoods = bump(stores.goodsStore.list, goodsTsMap)
    const changedTrash = bump(stores.goodsStore.trashList, goodsTsMap)
    const changedRecharge = bump(stores.rechargeStore.records, buildRemoteTsMap(remoteData?.recharge, remoteData?.rechargeTrash))
    const changedEvents = bump(stores.eventsStore.list, buildRemoteTsMap(remoteData?.events, remoteData?.eventsTrash))
    const changedGroups = bump(stores.goodsGroupStore.groupList, buildRemoteTsMap(remoteData?.groups, remoteData?.groupsTrash))
    const changedGroupItems = bump(stores.goodsGroupStore.groupItemList, buildRemoteTsMap(remoteData?.groupItems, remoteData?.groupItemsTrash))

    if (changedGoods.length > 0) await saveItems(changedGoods)
    if (changedTrash.length > 0) await saveItems(changedTrash)
    if (changedRecharge.length > 0) await saveRechargeRecords(changedRecharge)
    if (changedEvents.length > 0) await saveEvents(changedEvents)
    if (changedGroups.length > 0) await saveGroups(changedGroups)
    if (changedGroupItems.length > 0) await saveGroupItems(changedGroupItems)

    const total = changedGoods.length + changedTrash.length + changedRecharge.length
      + changedEvents.length + changedGroups.length + changedGroupItems.length
    if (total > 0) log.info('force-push: bumped updatedAt of', total, 'items above remote')
  }

  async function forcePush(ctx) {
    const be = ctx.backend || backend
    const stores = getLocalStores()
    await ctx.ensureEventsStoreReady()
    log.info('force-push:start')

    try {
      // 「保留本地」需要完整的远端视图才能正确决定哪些行要 bump、哪些行真的需要重推：
      // 用增量视图（since=lastSyncedAt）时，窗口外的远端旧行既不会参与 bump（其他设备会
      // 用远端副本反向覆盖用户的冲突决策），又会被 computeBucketDiff 当成 local-only
      // 全量重推（大库会把整库塞进一次 sync_push，弱网/8s statement timeout 下必挂）。
      // 因此这里改为全量读远端（sync_pull since=null，读请求比写请求便宜），
      // 让 doPush 只提交真正的差异行，冲突解决路径的载荷从「整库」降到「实际冲突行」。
      let remoteData = null
      try {
        remoteData = await readRemoteData(be, { since: 0, presetSince: 0, profileSince: 0, trackSyncStep, source: 'forcePush' })
      } catch (e) {
        log.warn('forcePush: read remote failed, pushing full data', e.message)
      }
      await bumpTimestampsForForcePush(stores, remoteData, toTimestampMs(ctx.conflictData?.remoteTime))
      return await doPush(ctx, stores, be, {
        hasDataDiff: true, hasRechargeDataDiff: true, hasEventDataDiff: true,
        hasBatchDraftDataDiff: true, hasPresetsDiff: true,
        remoteData,
        source: 'forcePush'
      })
    } catch (e) {
      wrapSyncError(e, PHASE_PUSH)
    }
  }

  async function resolvePullConflict(ctx, confirm) {
    if (!confirm) return { action: 'cancelled', statusMessage: 'sync.pullCancelled' }
    return pull(ctx, { silent: true })
  }

  // ── Count helpers ──

  // 汇总 mergeToLocal 返回的实际落库计数（详见 syncPullPipeline.countAppliedChanges）
  function sumPullCounts(counts) {
    if (!counts) return 0
    return (counts.importedGoods || 0) + (counts.updatedGoods || 0) + (counts.importedTrash || 0)
      + (counts.importedRecharge || 0) + (counts.updatedRecharge || 0)
      + (counts.importedEvents || 0) + (counts.updatedEvents || 0)
      + (counts.importedGroups || 0) + (counts.importedDrafts || 0)
      + (counts.importedProfiles || 0)
  }

  function buildConflictCounts(stores, remoteData, diff) {
    const remoteGoods = remoteData.goods || []
    const remoteTrash = remoteData.trash || []
    const remoteCounts = countWishlistSplit(remoteGoods)
    return {
      remoteGoodsCount: remoteGoods.length,
      remoteCollectionCount: remoteCounts.collection,
      remoteWishlistCount: remoteCounts.wishlist,
      remoteTrashCount: remoteTrash.length,
      remoteRechargeCount: (remoteData.recharge || []).length,
      remoteEventCount: (remoteData.events || []).length,
      remoteGroupCount: (remoteData.groups || []).length,
      remoteGroupItemCount: (remoteData.groupItems || []).length
    }
  }

  return { pull, sync, resolveConflict, resolvePullConflict }
}
