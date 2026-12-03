// @vitest-environment happy-dom
import { describe, it, expect } from 'vitest'
import { camelToSnake } from '@/utils/sync/columnMapping'
import {
  EVENT_BUSINESS_KEYS, EVENT_COLS, EVENT_SELECT_COLS, EVENT_JSON_KEYS,
  toEventRows,
  GOODS_BUSINESS_KEYS, GOODS_COLS, GOODS_SELECT_COLS, GOODS_JSON_OBJECT_KEYS,
  RECHARGE_BUSINESS_KEYS, RECHARGE_COLS, RECHARGE_SELECT_COLS,
  GOODS_GROUP_BUSINESS_KEYS, GOODS_GROUP_COLS, GOODS_GROUP_SELECT_COLS,
  GOODS_GROUP_ITEM_BUSINESS_KEYS, GOODS_GROUP_ITEM_COLS, GOODS_GROUP_ITEM_SELECT_COLS,
  BATCH_DRAFT_BUSINESS_KEYS, BATCH_DRAFT_COLS, BATCH_DRAFT_SELECT_COLS, BATCH_DRAFT_JSON_KEYS
} from '@/services/supabaseAdapter/helpers'
import { normalizeEvent } from '@/stores/events'
import { normalizeGoodsInput } from '@/stores/goods/goodsHelpers'
import { normalizeBatchDraft } from '@/stores/batchDraftHelpers'

// 同步列三方一致性：各表唯一登记处（*BUSINESS_KEYS）
// ↔ push 白名单（*COLS / store 归一化函数）↔ pull 显式 select（*_SELECT_COLS）。
// COLS/SELECT_COLS 已改为派生，这里的 golden 字面量钉住现网值：登记数组本身
// 被误改（丢键/换序）时在这里显式失败，而不是等到线上同步丢数据。
// 新增字段流程见 helpers.js 顶部注释。

// 服务器生成列 / 桶路由列：不进 push 白名单，但 pull 要读回
const SERVER_COLS = {
  goods: ['trashed', 'updated_at', 'user_id'],
  recharge_records: ['deleted', 'updated_at', 'user_id'],
  goods_groups: ['updated_at', 'created_at', 'user_id'],
  goods_group_items: ['updated_at', 'created_at', 'user_id'],
  events: ['updated_at', 'created_at', 'user_id'],
  batch_drafts: ['deleted', 'updated_at', 'user_id']
}

const TABLES = [
  {
    name: 'goods',
    businessKeys: GOODS_BUSINESS_KEYS,
    cols: GOODS_COLS,
    selectCols: GOODS_SELECT_COLS,
    // 与改造前手写串逐字一致的现网值（golden）
    goldenSelect: 'id, name, category, ip, goods_id, is_wishlist, characters, tags, storage_location, variant, size, price, actual_price, acquired_at, sale_at, sale_reminder_enabled, sale_reminder_offsets, unit_acquired_at_list, unit_actual_price_list, unit_character_list, unit_collect_status_list, images, tracks, note, quantity, points, currency, actual_price_currency, collect_status, shipping_fee, shipping_events, sell_price, sell_platform, sell_fee, sell_date, unit_sale_info_list, status_timeline, manual_orders, custom_fields, starred, trashed, updated_at, user_id'
  },
  {
    name: 'recharge_records',
    businessKeys: RECHARGE_BUSINESS_KEYS,
    cols: RECHARGE_COLS,
    selectCols: RECHARGE_SELECT_COLS,
    goldenSelect: 'id, game, item_name, amount, charged_at, note, image, deleted, updated_at, user_id'
  },
  {
    name: 'goods_groups',
    businessKeys: GOODS_GROUP_BUSINESS_KEYS,
    cols: GOODS_GROUP_COLS,
    selectCols: GOODS_GROUP_SELECT_COLS,
    goldenSelect: 'id, name, type, summary_mode, total_amount, currency, cover_mode, cover_item_id, display_mode, note, deleted, updated_at, created_at, user_id'
  },
  {
    name: 'goods_group_items',
    businessKeys: GOODS_GROUP_ITEM_BUSINESS_KEYS,
    cols: GOODS_GROUP_ITEM_COLS,
    selectCols: GOODS_GROUP_ITEM_SELECT_COLS,
    goldenSelect: 'id, group_id, goods_id, sort_order, deleted, updated_at, created_at, user_id'
  },
  {
    name: 'events',
    businessKeys: EVENT_BUSINESS_KEYS,
    cols: EVENT_COLS,
    selectCols: EVENT_SELECT_COLS,
    goldenSelect: 'id, name, type, dates, location, city, latitude, longitude, description, cover_image, cover_image_data, photos, ticket_price, ticket_type, seat_info, day_ticket_list, day_locations, other_expenses, tracks, linked_goods_ids, tags, bilibili_uploaders, rating, deleted, updated_at, created_at, user_id'
  },
  {
    name: 'batch_drafts',
    businessKeys: BATCH_DRAFT_BUSINESS_KEYS,
    cols: BATCH_DRAFT_COLS,
    selectCols: BATCH_DRAFT_SELECT_COLS,
    goldenSelect: 'id, slot, batch_id, is_wishlist, items, defaults, deleted, updated_at, user_id'
  }
]

describe('sync column spec consistency', () => {
  for (const table of TABLES) {
    describe(table.name, () => {
      it('COLS is business keys plus sync meta columns only', () => {
        expect(table.cols).toEqual([...table.businessKeys, 'syncedBy', 'userId'])
      })

      it('SELECT_COLS matches the golden column list from the live schema', () => {
        expect(table.selectCols).toBe(table.goldenSelect)
      })

      it('SELECT_COLS is the snake projection of business keys plus server columns', () => {
        const expected = [...table.businessKeys.map(camelToSnake), ...SERVER_COLS[table.name]].join(', ')
        expect(table.selectCols).toBe(expected)
        // 列必须互不重复，否则 PostgREST 直接报 duplicate column
        const columns = table.selectCols.split(', ').map((c) => c.trim())
        expect(new Set(columns).size).toBe(columns.length)
      })
    })
  }

  it('EVENT_JSON_KEYS matches the golden list and is a subset of the business keys', () => {
    expect(EVENT_JSON_KEYS).toEqual(['photos', 'dates', 'dayTicketList', 'dayLocations', 'otherExpenses', 'tracks', 'linkedGoodsIds', 'tags', 'bilibiliUploaders'])
    for (const key of EVENT_JSON_KEYS) {
      expect(EVENT_BUSINESS_KEYS).toContain(key)
    }
    // coverImageData / rating 是对象，reader 单独解析
    expect(EVENT_JSON_KEYS).not.toContain('coverImageData')
    expect(EVENT_JSON_KEYS).not.toContain('rating')
  })

  it('BATCH_DRAFT_JSON_KEYS is a subset of the business keys', () => {
    expect(BATCH_DRAFT_JSON_KEYS).toEqual(['items'])
    for (const key of BATCH_DRAFT_JSON_KEYS) {
      expect(BATCH_DRAFT_BUSINESS_KEYS).toContain(key)
    }
  })

  it('normalizeEvent whitelist matches the events spec exactly (order included)', () => {
    // createdAt/updatedAt 为本地生成列，不参与同步 spec
    const normalizedKeys = Object.keys(normalizeEvent({})).filter((key) => !['createdAt', 'updatedAt'].includes(key))
    expect(normalizedKeys).toEqual(TABLES[4].businessKeys)
  })

  it('events push payload only sends Bilibili UIDs', () => {
    const [row] = toEventRows([{
      id: 'evt1',
      bilibiliUploaders: [{ mid: '1', name: '创作者', avatar: 'https://example.com/a.jpg', fans: 99 }]
    }], 'device-1', 'user-1')

    expect(row.bilibili_uploaders).toEqual([{ mid: '1' }])
  })

  it('normalizeGoodsInput whitelist matches the goods business keys', () => {
    // coverImage 由 images 派生（云端无此列）；trashed 由桶路由决定；updatedAt 服务器生成
    const localOnlyKeys = ['coverImage', 'updatedAt', 'trashed']
    const normalizedKeys = Object.keys(normalizeGoodsInput({})).filter((key) => !localOnlyKeys.includes(key))
    expect([...normalizedKeys].sort()).toEqual([...GOODS_BUSINESS_KEYS].sort())
  })

  it('GOODS_JSON_OBJECT_KEYS covers the goods JSON object columns', () => {
    expect(GOODS_JSON_OBJECT_KEYS).toEqual(['manualOrders', 'customFields'])
    for (const key of GOODS_JSON_OBJECT_KEYS) {
      expect(GOODS_BUSINESS_KEYS).toContain(key)
    }
  })

  it('normalizeBatchDraft whitelist matches the batch_drafts business keys', () => {
    const normalizedKeys = Object.keys(normalizeBatchDraft({})).filter((key) => !['deleted', 'updatedAt'].includes(key))
    expect(normalizedKeys).toEqual(BATCH_DRAFT_BUSINESS_KEYS)
  })
})
