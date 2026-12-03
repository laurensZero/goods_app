// @ts-check
/**
 * utils/migrations.js
 * 数据库迁移定义
 *
 * 迁移格式：{ version, description, up(db) }
 *   - version: 单调递增的版本号
 *   - description: 人类可读描述，用于调试
 *   - up: 幂等的迁移函数，接收 DatabaseAdapter
 *
 * 当前仅有 v1 作为遗留修补器（确保 goods.updatedAt 存在）。
 * 未来的 schema 变更（索引、列重命名、数据转换）追加到此数组。
 */

/**
 * @typedef {import('./db').DatabaseAdapter} DatabaseAdapter
 */

/** @type {{ version: number, description: string, up: (db: DatabaseAdapter) => Promise<void> }[]} */
export const MIGRATIONS = [
  {
    version: 1,
    description: 'Consolidated schema: ensure all columns exist',
    up: async (db) => {
      const cols = await db.getTableColumns('goods')
      if (!cols.has('updatedAt')) {
        await db.run("ALTER TABLE goods ADD COLUMN updatedAt INTEGER DEFAULT 0")
      }
    }
  },
  {
    version: 2,
    description: 'Persist per-unit collect statuses',
    up: async (db) => {
      const cols = await db.getTableColumns('goods')
      if (!cols.has('unitCollectStatusList')) {
        await db.run("ALTER TABLE goods ADD COLUMN unitCollectStatusList TEXT DEFAULT '[]'")
      }
    }
  },
  {
    version: 3,
    description: 'Persist event expense items',
    up: async (db) => {
      const cols = await db.getTableColumns('events')
      if (!cols.has('otherExpenses')) {
        await db.run("ALTER TABLE events ADD COLUMN otherExpenses TEXT DEFAULT '[]'")
      }
    }
  },
  {
    version: 4,
    description: 'Create goods_groups and goods_group_items tables',
    up: async (db) => {
      await db.execute(`
        CREATE TABLE IF NOT EXISTS goods_groups (
          id           TEXT PRIMARY KEY NOT NULL,
          name         TEXT NOT NULL DEFAULT '',
          type         TEXT NOT NULL DEFAULT 'collection',
          summaryMode  TEXT DEFAULT 'auto',
          totalAmount  REAL DEFAULT 0,
          coverMode    TEXT DEFAULT 'auto',
          coverItemId  TEXT DEFAULT '',
          displayMode  TEXT DEFAULT 'list',
          note         TEXT DEFAULT '',
          createdAt    INTEGER DEFAULT 0,
          updatedAt    INTEGER DEFAULT 0
        );
        CREATE TABLE IF NOT EXISTS goods_group_items (
          id        TEXT PRIMARY KEY NOT NULL,
          groupId   TEXT NOT NULL,
          goodsId   TEXT NOT NULL,
          sortOrder INTEGER DEFAULT 0,
          createdAt INTEGER DEFAULT 0,
          updatedAt INTEGER DEFAULT 0
        );
      `)
    }
  },
  {
    version: 5,
    description: 'Persist sale reminder fields',
    up: async (db) => {
      const cols = await db.getTableColumns('goods')
      if (!cols.has('saleAt')) {
        await db.run("ALTER TABLE goods ADD COLUMN saleAt TEXT DEFAULT ''")
      }
      if (!cols.has('saleReminderEnabled')) {
        await db.run('ALTER TABLE goods ADD COLUMN saleReminderEnabled INTEGER DEFAULT 0')
      }
      if (!cols.has('saleReminderOffsets')) {
        await db.run("ALTER TABLE goods ADD COLUMN saleReminderOffsets TEXT DEFAULT '[]'")
      }
    }
  },
  {
    version: 6,
    description: 'Persist status timeline history',
    up: async (db) => {
      const cols = await db.getTableColumns('goods')
      if (!cols.has('statusTimeline')) {
        await db.run("ALTER TABLE goods ADD COLUMN statusTimeline TEXT DEFAULT '[]'")
      }
      // 为已有的谷子初始化时间线数据，用 acquiredAt 作为日期。
      // 状态限购入语义——「已出/在售」等原样写入会造出「卖出日期=购入日期」的假卖出记录;
      // 日期必须是 YYYY-MM-DD,否则被 normalizeStatusTimeline 静默丢弃,表现为时间线时有时无
      const ACQUISITION_STATUSES = new Set(['已拥有', '待发货', '待补款', '待补邮'])
      const now = new Date()
      // 本地时区当天(toISOString 是 UTC,东八区凌晨会差一天)
      const localToday = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
      const rows = await db.query("SELECT id, collectStatus, acquiredAt FROM goods WHERE statusTimeline = '[]' OR statusTimeline IS NULL")
      // 收集后一次 executeSet:避免逐行 run 各自隐式事务(native 端含 fsync)拖慢冷启动
      const updates = []
      for (const row of rows) {
        if (!row.collectStatus) continue
        const rawStatus = String(row.collectStatus).trim()
        const status = ACQUISITION_STATUSES.has(rawStatus) ? rawStatus : '已拥有'
        const rawDate = String(row.acquiredAt || '').trim()
        const date = /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : localToday
        const timeline = JSON.stringify([{ status, at: date }])
        updates.push({ statement: 'UPDATE goods SET statusTimeline = ? WHERE id = ?', values: [timeline, row.id] })
      }
      if (updates.length) await db.executeSet(updates)
    }
  },
  {
    version: 7,
    description: 'Repair v6 timeline artifacts',
    up: async (db) => {
      // 旧版 v6 迁移(已在存量设备执行,无法重跑)的两类产物:
      // ① collectStatus 为「已出/在售」等时被写入 `已出@购入日期` 单条时间线——
      //    出谷账本会把它当成交日期,表现为「卖出日期=购入日期」
      // ② acquiredAt 非 YYYY-MM-DD 时写入非法日期条目,加载时被静默丢弃,时间线时有时无
      // 修复特征锁定 v6 产物:单条、无 unitIndex、无卖出字段(price/platform/fee)
      const EXIT_STATUSES = new Set(['已出', '在售', '想出', '已赠出', '丢失'])
      const DATE_RE = /^\d{4}-\d{2}-\d{2}$/
      const now = new Date()
      const localToday = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
      const rows = await db.query("SELECT id, acquiredAt, statusTimeline FROM goods WHERE statusTimeline IS NOT NULL AND statusTimeline != '[]'")
      const updates = []
      for (const row of rows) {
        let timeline
        try {
          timeline = JSON.parse(row.statusTimeline)
        } catch {
          continue
        }
        if (!Array.isArray(timeline) || timeline.length !== 1) continue
        const entry = timeline[0]
        if (!entry || typeof entry !== 'object') continue
        if (entry.price || entry.platform || entry.fee || entry.unitIndex != null) continue
        const acquiredAt = String(row.acquiredAt || '').trim()
        const status = String(entry.status || '').trim()
        const at = String(entry.at || '').trim()
        const isFakeSale = EXIT_STATUSES.has(status) && (!acquiredAt || at === acquiredAt)
        const isInvalidDate = !DATE_RE.test(at)
        if (!isFakeSale && !isInvalidDate) continue
        const fixed = {
          status: isFakeSale ? '已拥有' : status,
          at: DATE_RE.test(at) ? at : (DATE_RE.test(acquiredAt) ? acquiredAt : localToday)
        }
        if (entry.note) fixed.note = entry.note
        updates.push({ statement: 'UPDATE goods SET statusTimeline = ? WHERE id = ?', values: [JSON.stringify([fixed]), row.id] })
      }
      if (updates.length) await db.executeSet(updates)
    }
  },
  {
    version: 8,
    description: 'Add sale info columns (sellPrice/sellPlatform/sellFee/sellDate/unitSaleInfoList)',
    up: async (db) => {
      // 出谷信息独立列:含义由 collectStatus/unitCollectStatusList 决定(在售=挂牌,已出=成交)
      const cols = await db.getTableColumns('goods')
      const additions = [
        ['sellPrice', "TEXT DEFAULT ''"],
        ['sellPlatform', "TEXT DEFAULT ''"],
        ['sellFee', "TEXT DEFAULT ''"],
        ['sellDate', "TEXT DEFAULT ''"],
        ['unitSaleInfoList', "TEXT DEFAULT '[]'"]
      ]
      for (const [name, type] of additions) {
        if (!cols.has(name)) {
          await db.run(`ALTER TABLE goods ADD COLUMN ${name} ${type}`)
        }
      }
    }
  },
  {
    version: 9,
    description: 'Add trashed column for local soft-delete (tombstone parity with Supabase)',
    up: async (db) => {
      // 本地软删除:与远端 trashed 墓碑对齐。存量行该列取 NULL，读取时按 0（未删除）处理
      const cols = await db.getTableColumns('goods')
      if (!cols.has('trashed')) {
        await db.run('ALTER TABLE goods ADD COLUMN trashed INTEGER DEFAULT 0')
      }
    }
  },
  {
    version: 10,
    description: 'Drop legacy goods.image column (images array is the source of truth)',
    up: async (db) => {
      // 遗留单图列已全部迁入 images 数组(空值/被 images 覆盖)，DROP COLUMN 前确认存在
      const cols = await db.getTableColumns('goods')
      if (cols.has('image')) {
        await db.run('ALTER TABLE goods DROP COLUMN image')
      }
    }
  },
  {
    version: 11,
    description: 'Add events.city column for address-geocoded city search',
    up: async (db) => {
      const cols = await db.getTableColumns('events')
      if (!cols.has('city')) {
        await db.run("ALTER TABLE events ADD COLUMN city TEXT DEFAULT ''")
      }
    }
  },
  {
    version: 12,
    description: 'Add events.latitude/longitude columns for activity map markers',
    up: async (db) => {
      const cols = await db.getTableColumns('events')
      if (!cols.has('latitude')) {
        await db.run("ALTER TABLE events ADD COLUMN latitude TEXT DEFAULT ''")
      }
      if (!cols.has('longitude')) {
        await db.run("ALTER TABLE events ADD COLUMN longitude TEXT DEFAULT ''")
      }
    }
  },
  {
    version: 13,
    description: 'Add events.dayTicketList column for per-day ticket prices/types',
    up: async (db) => {
      const cols = await db.getTableColumns('events')
      if (!cols.has('dayTicketList')) {
        await db.run("ALTER TABLE events ADD COLUMN dayTicketList TEXT DEFAULT '[]'")
      }
    }
  },
  {
    version: 14,
    description: 'Add goods.deletedAt column (trash bucket lives in goods table)',
    up: async (db) => {
      // 回收站同表软删除：deletedAt 记录删除时刻（ISO 字符串，回收站按它排序）。
      // 存量 trashed=1 行该列为空串，展示层回退为条目 updatedAt
      const cols = await db.getTableColumns('goods')
      if (!cols.has('deletedAt')) {
        await db.run("ALTER TABLE goods ADD COLUMN deletedAt TEXT DEFAULT ''")
      }
    }
  },
  {
    version: 15,
    description: 'Add goods.shippingEvents column (multi-restock shipping fees with dates)',
    up: async (db) => {
      // 多笔运费事件：[{ date: 'YYYY-MM-DD', fee: '4' }]。
      // 跨月补货时每笔运费记到各自日期所在月；shippingFee 仍保留为合计。
      // 旧版本地若已建 shippingDate 列可忽略（本列独立）。
      const cols = await db.getTableColumns('goods')
      if (!cols.has('shippingEvents')) {
        await db.run("ALTER TABLE goods ADD COLUMN shippingEvents TEXT DEFAULT '[]'")
      }
    }
  },
  {
    version: 16,
    description: 'Create batch_drafts table for local batch queue drafts',
    up: async (db) => {
      await db.execute(`
        CREATE TABLE IF NOT EXISTS batch_drafts (
          slot       TEXT PRIMARY KEY NOT NULL,
          batchId    TEXT NOT NULL DEFAULT '',
          isWishlist INTEGER DEFAULT 0,
          items      TEXT NOT NULL DEFAULT '[]',
          defaults   TEXT NOT NULL DEFAULT '{}',
          updatedAt  INTEGER DEFAULT 0
        );
      `)
    }
  },
  {
    version: 17,
    description: 'Add batch_drafts.deleted soft-delete tombstone for sync',
    up: async (db) => {
      // 清除草稿后需要墓碑同步到其它设备；硬删会在增量 pull 下「复活」对端草稿
      const cols = await db.getTableColumns('batch_drafts')
      if (!cols.has('deleted')) {
        await db.run('ALTER TABLE batch_drafts ADD COLUMN deleted INTEGER DEFAULT 0')
      }
    }
  },
  {
    version: 18,
    description: 'Legacy goods.sortOrder column (pre-manualOrders)',
    up: async (db) => {
      const cols = await db.getTableColumns('goods')
      if (!cols.has('sortOrder')) {
        await db.run('ALTER TABLE goods ADD COLUMN sortOrder INTEGER DEFAULT 0')
      }
    }
  },
  {
    version: 19,
    description: 'Add goods.manualOrders JSON for all list manual sort modes',
    up: async (db) => {
      const cols = await db.getTableColumns('goods')
      if (!cols.has('manualOrders')) {
        await db.run("ALTER TABLE goods ADD COLUMN manualOrders TEXT DEFAULT '{}'")
      }
      // 旧内测包可能只有 sortOrder / customSortOrder：尽量回填到 manualOrders.custom。
      // 回填同时清零遗留排序列，让本迁移成为真正的一次性：否则「迁移版本意外回落触发重跑」
      // 会把用户主动清空过的自定义排序（manualOrders='{}'）从残留 sortOrder 复活
      if (cols.has('customSortOrder') || cols.has('sortOrder')) {
        await db.run(`
          UPDATE goods
          SET manualOrders = json_object(
            'custom',
            CASE
              WHEN customSortOrder IS NOT NULL AND customSortOrder > 0 THEN customSortOrder
              WHEN sortOrder IS NOT NULL AND sortOrder > 0 THEN sortOrder
              ELSE 0
            END
          )
          WHERE manualOrders IS NULL OR manualOrders = '' OR manualOrders = '{}'
        `).catch(async () => {
          // json_object 不可用时忽略回填，业务会重新播种
        })
        // 清零尽力而为：老库可能没有其中某一列
        if (cols.has('customSortOrder')) {
          await db.run('UPDATE goods SET customSortOrder = 0 WHERE customSortOrder IS NOT NULL AND customSortOrder > 0').catch(() => {})
        }
        if (cols.has('sortOrder')) {
          await db.run('UPDATE goods SET sortOrder = 0 WHERE sortOrder IS NOT NULL AND sortOrder > 0').catch(() => {})
        }
      }
    }
  },
  {
    version: 20,
    description: 'Add events.selectedDates column for non-contiguous event days',
    up: async (db) => {
      // 空数组 = startDate~endDate 连续区间；非空 = 仅这些天（可不连续）
      const cols = await db.getTableColumns('events')
      if (!cols.has('selectedDates')) {
        await db.run("ALTER TABLE events ADD COLUMN selectedDates TEXT DEFAULT '[]'")
      }
    }
  },
  {
    version: 21,
    description: 'Add goods.size column (single-line size text)',
    up: async (db) => {
      const cols = await db.getTableColumns('goods')
      if (!cols.has('size')) {
        await db.run("ALTER TABLE goods ADD COLUMN size TEXT DEFAULT ''")
      }
    }
  },
  {
    version: 22,
    description: 'Add events.dates JSON column and backfill from startDate/endDate/selectedDates',
    up: async (db) => {
      const cols = await db.getTableColumns('events')
      if (!cols.has('dates')) {
        await db.run("ALTER TABLE events ADD COLUMN dates TEXT DEFAULT '[]'")
      }
      // 全新库的 CREATE TABLE 已是 dates 新结构，可能没有 startDate/endDate。
      // 回填只在旧列存在时进行，且 SELECT 列名按实际 schema 拼，避免 “no such column”。
      const hasStart = cols.has('startDate')
      const hasEnd = cols.has('endDate')
      const hasSelected = cols.has('selectedDates')
      if (!hasStart && !hasEnd && !hasSelected) return

      const selectCols = ['id', 'dates']
      if (hasStart) selectCols.push('startDate')
      if (hasEnd) selectCols.push('endDate')
      if (hasSelected) selectCols.push('selectedDates')
      const rows = await db.query(`SELECT ${selectCols.join(', ')} FROM events`)
      for (const r of rows) {
        let dates = []
        try {
          const cur = typeof r.dates === 'string' ? JSON.parse(r.dates || '[]') : (r.dates || [])
          if (Array.isArray(cur) && cur.length > 0) continue
        } catch { /* fall through to legacy */ }
        try {
          const selected = hasSelected
            ? (typeof r.selectedDates === 'string' ? JSON.parse(r.selectedDates || '[]') : (r.selectedDates || []))
            : []
          if (Array.isArray(selected) && selected.length > 0) {
            dates = selected.filter(Boolean).map(String).sort()
          } else if (hasStart && r.startDate) {
            const start = String(r.startDate).trim()
            const endRaw = hasEnd ? (r.endDate || r.startDate) : r.startDate
            const end = String(endRaw).trim()
            if (/^\d{4}-\d{2}-\d{2}$/.test(start)) {
              const startMs = new Date(`${start}T00:00:00`).getTime()
              const endMs = /^\d{4}-\d{2}-\d{2}$/.test(end) ? new Date(`${end}T00:00:00`).getTime() : startMs
              const count = Math.min(31, Math.max(1, Math.round((endMs - startMs) / 86400000) + 1))
              dates = Array.from({ length: count }, (_, i) => {
                const d = new Date(startMs + i * 86400000)
                return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
              })
            }
          }
        } catch { dates = [] }
        await db.run('UPDATE events SET dates = ? WHERE id = ?', [JSON.stringify(dates), r.id])
      }
    }
  },
  {
    version: 23,
    description: 'Create image_edits table (local frame re-edit recipes)',
    up: async (db) => {
      // 外框「二次编辑」的本地表：配方副本 + 去框底图的本机位置（纯本地，不进同步）。
      // 为什么不把底图路径挂在 goods.images[i] 上：同步是双向的，拉取 LWW 会整行覆盖 images，
      // 本地专用字段会被静默抹掉。见 docs/frame-reedit-plan.md。
      await db.execute(`
        CREATE TABLE IF NOT EXISTS image_edits (
          imageId     TEXT PRIMARY KEY NOT NULL,
          goodsId     TEXT NOT NULL DEFAULT '',
          recipe      TEXT NOT NULL DEFAULT '{}',
          sourceUri   TEXT DEFAULT '',
          sourcePath  TEXT DEFAULT '',
          updatedAt   INTEGER DEFAULT 0
        );
      `)
    }
  },
  {
    version: 24,
    description: 'Add image_edits.sourceCloudFileName (stale local backing detection)',
    up: async (db) => {
      // 本机底图对应的云端文件名。与 images[i].editSourceCloudFileName 不一致时说明
      // 别的设备已经把底图换过了，本机这份是旧的，二次编辑要以云端为准
      const cols = await db.getTableColumns('image_edits')
      if (!cols.has('sourceCloudFileName')) {
        await db.run("ALTER TABLE image_edits ADD COLUMN sourceCloudFileName TEXT DEFAULT ''")
      }
    }
  },
  {
    version: 25,
    description: 'Add goods.customFields JSON (user-defined field values)',
    up: async (db) => {
      // 自定义字段值：{ <defId>: string }，defId 对应 sync_preset_rows.custom_field.payload 的 id。
      // 键序/清洗统一由 utils/goods/customFields.js 的 normalizeCustomFields 负责。
      const cols = await db.getTableColumns('goods')
      if (!cols.has('customFields')) {
        await db.run("ALTER TABLE goods ADD COLUMN customFields TEXT DEFAULT '{}'")
      }
    }
  },
  {
    version: 26,
    description: 'Add goods.starred (starred flag for quick filtering)',
    up: async (db) => {
      // 星标：一键筛选/批量加星用的行级布尔标记，随同步走（云端 starred 列）。
      // 单行文本/JSON 无关，纯 0/1；老库缺列由 _ensureTableColumns 也兜底补齐
      const cols = await db.getTableColumns('goods')
      if (!cols.has('starred')) {
        await db.run('ALTER TABLE goods ADD COLUMN starred INTEGER DEFAULT 0')
      }
    }
  },
  {
    version: 27,
    description: 'Add events.bilibiliUploaders JSON (Bilibili uploaders met at the event)',
    up: async (db) => {
      // 活动中见到的 B 站 UP 主 UID 列表；资料字段由详情页本机缓存维护。
      // UID 随 events 行同步到云端 bilibili_uploaders 列；老库缺列由 _ensureTableColumns 兜底。
      const cols = await db.getTableColumns('events')
      if (!cols.has('bilibiliUploaders')) {
        await db.run("ALTER TABLE events ADD COLUMN bilibiliUploaders TEXT DEFAULT '[]'")
      }
    }
  },
  {
    version: 28,
    description: 'Add events.rating JSON (event self-rating scores and notes)',
    up: async (db) => {
      // 活动自评：{ scores: { <dim>: 0-10 }, na: string[], note, highlights, pitfalls, revisit, ratedAt }。
      // 综合分由 utils/events/rating.js 实时计算，不入库；老库缺列由 _ensureTableColumns 兜底。
      const cols = await db.getTableColumns('events')
      if (!cols.has('rating')) {
        await db.run("ALTER TABLE events ADD COLUMN rating TEXT DEFAULT '{}'")
      }
    }
  },
]
