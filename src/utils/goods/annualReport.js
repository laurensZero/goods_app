// @ts-check
/**
 * 年度总结（年度吃谷报告）数据层。
 *
 * 纯函数、不做 i18n / UI：给定商品、充值记录、活动列表与目标年份，汇总出一份年度报告数据。
 * 口径与统计页保持一致：
 * - 花费：复用 getItemSpendEntries（逐份口径，排除心愿单与已出/已赠出/丢失的份，运费按各自月份归入）
 * - 件数：按实际入手日期落在目标年份内的有效份计数
 * - 出谷：复用 buildSaleLedger 的 soldRows，按成交日期（at）归入年份
 * - 充值：按 chargedAt 归入年份；活动：dates 落在目标年份内即计入
 */

import {
  getExcludedUnitIndexSet,
  getEffectiveUnitAcquiredAtList,
  getItemSpendEntries,
  buildHeatmapData
} from './statistics'
import { buildSaleLedger } from './saleStats'
import { computeEventRatingSummary } from '@/utils/events/rating'

function safeDate(value) {
  if (!value) return null
  const d = new Date(String(value).trim())
  return Number.isNaN(d.getTime()) ? null : d
}

function toNumber(value) {
  if (value == null || value === '') return 0
  const n = Number(value)
  return Number.isFinite(n) ? n : 0
}

function roundMoney(value) {
  const n = Number(value)
  if (!Number.isFinite(n)) return 0
  return Math.round(n * 100) / 100
}

function roundCount(value) {
  const n = Number(value)
  if (!Number.isFinite(n)) return 0
  return Math.round(n * 100) / 100
}

/** 从形如 YYYY-MM-DD 的日期字符串里取年份；无法识别返回 null */
function extractYear(value) {
  const match = String(value || '').trim().match(/^(\d{4})/)
  return match ? Number(match[1]) : null
}

/**
 * 某件商品在目标年份内「有效入手」的份列表。
 * - 与 getItemSpendEntries 共用 getExcludedUnitIndexSet / getEffectiveUnitAcquiredAtList，
 *   因此已出/已赠出/丢失的份不会计入件数
 * - 逐份日期缺省回退商品级 acquiredAt
 * @param {object} item
 * @param {number} year
 * @returns {{ index: number|null, date: Date }[]}
 */
function getItemUnitsInYear(item, year) {
  if (!item || item.isWishlist) return []
  const qty = Math.max(1, Number(item.quantityNumber || item.quantity) || 1)
  const excluded = getExcludedUnitIndexSet(item)
  const unitDates = getEffectiveUnitAcquiredAtList(item)
  const units = []

  if (unitDates.length > 0) {
    const unitCount = Math.max(qty, unitDates.length)
    for (let i = 0; i < unitCount; i++) {
      if (excluded && excluded.has(i)) continue
      const date = safeDate(unitDates[i] || item.acquiredAt)
      if (date && date.getFullYear() === year) units.push({ index: i, date })
    }
    return units
  }

  if (excluded && excluded.size >= qty) return []
  const date = safeDate(item.acquiredAt)
  if (!date || date.getFullYear() !== year) return []
  const included = excluded ? Math.max(0, qty - excluded.size) : qty
  for (let i = 0; i < included; i++) units.push({ index: i, date })
  return units
}

/** 单份对应的角色：优先逐份角色，回退商品级角色列表 */
function charactersForUnit(item, unitIndex) {
  if (unitIndex != null) {
    const unitChars = Array.isArray(item.unitCharacterList) ? item.unitCharacterList : []
    const own = String(unitChars[unitIndex] || '').trim()
    if (own) return [own]
  }
  const chars = Array.isArray(item.characters) ? item.characters : []
  return chars.map((c) => String(c || '').trim()).filter(Boolean)
}

/** 取商品主图，兼容图片数组与旧的单图字段。 */
function getGoodsImageUrl(item) {
  const images = Array.isArray(item?.images) ? item.images : []
  const primary = images.find((entry) => entry && typeof entry === 'object' && entry.isPrimary) || images[0]
  const image = typeof primary === 'string'
    ? primary
    : (primary?.uri || primary?.url || primary?.image || '')
  return String(image || item?.coverImage || item?.image || '').trim()
}

/**
 * 记录一个 IP / 角色对应的商品图片，同一商品只展示一次。
 * @param {Map<string, Map<string, { id: string, name: string, image: string, quantity: number }>>} map
 * @param {string} name
 * @param {object} item
 * @param {number} quantity
 * @param {string} image
 */
function addRelatedGoods(map, name, item, quantity, image) {
  if (!name || !image) return
  const bucket = map.get(name) || new Map()
  const id = String(item?.id || item?.goodsId || item?.name || image).trim()
  const current = bucket.get(id) || {
    id,
    name: String(item?.name || '').trim(),
    image,
    quantity: 0
  }
  current.quantity += Number(quantity) || 0
  if (!current.image) current.image = image
  bucket.set(id, current)
  map.set(name, bucket)
}

function getRelatedGoods(map, name, limit = 5) {
  return [...(map.get(name)?.values() || [])]
    .sort((a, b) => (b.quantity - a.quantity) || a.name.localeCompare(b.name))
    .slice(0, limit)
    .map((entry) => ({
      id: entry.id,
      name: entry.name,
      image: entry.image,
      quantity: roundCount(entry.quantity)
    }))
}

function bumpMap(map, name, patch) {
  const entry = map.get(name) || { name, quantity: 0, spend: 0 }
  if (patch.quantity) entry.quantity += patch.quantity
  if (patch.spend) entry.spend += patch.spend
  map.set(name, entry)
  return entry
}

function sortRankEntries(map, limit = 3) {
  return [...map.values()]
    .filter((entry) => entry.quantity > 0 || entry.spend > 0)
    .sort((a, b) => (b.quantity - a.quantity) || (b.spend - a.spend) || a.name.localeCompare(b.name))
    .slice(0, limit)
    .map((entry) => ({
      name: entry.name,
      quantity: roundCount(entry.quantity),
      spend: roundMoney(entry.spend)
    }))
}

/**
 * 从有封面的活动中随机精选若干张，用户评分越高权重越大（未评分权重很低，仅作兜底）。
 * @param {Array<{ id?: string, name?: string, cover: string, rating: number | null }>} candidates
 * @param {number} [limit]
 * @param {() => number} [random]
 */
function pickEventCovers(candidates, limit = 5, random = Math.random) {
  if (!Array.isArray(candidates) || candidates.length === 0) return []
  const rng = typeof random === 'function' ? random : Math.random
  const pool = candidates
    .map((item) => ({
      ...item,
      weight: item.rating == null ? 0.2 : Math.pow(Math.max(0, item.rating) + 1, 2)
    }))
    .sort((a, b) => {
      const ra = a.rating == null ? -1 : a.rating
      const rb = b.rating == null ? -1 : b.rating
      return rb - ra
    })
  const count = Math.min(limit, pool.length)
  const picked = []
  while (picked.length < count) {
    const totalWeight = pool.reduce((sum, item) => sum + item.weight, 0)
    let target = rng() * totalWeight
    let index = pool.length - 1
    for (let i = 0; i < pool.length; i += 1) {
      target -= pool[i].weight
      if (target < 0) {
        index = i
        break
      }
    }
    const chosen = pool.splice(index, 1)[0]
    picked.push({
      id: chosen.id,
      name: chosen.name,
      cover: chosen.cover,
      rating: chosen.rating
    })
  }
  // 展示顺序随机打散
  for (let i = picked.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1))
    const temp = picked[i]
    picked[i] = picked[j]
    picked[j] = temp
  }
  return picked
}

function resolvePersona({ totalSpent, quantity, itemCount, activeDays, topIps, mostExpensive, resale }) {
  if (resale.recoveredTotal > 0 && resale.soldCount >= 2 && totalSpent > 0 && resale.recoveredTotal >= totalSpent * 0.3) {
    return 'reseller'
  }
  if (totalSpent >= 200 && itemCount >= 3 && mostExpensive && mostExpensive.amount >= totalSpent * 0.5) {
    return 'bigSpender'
  }
  if (quantity >= 5 && topIps.length > 0 && topIps[0].quantity >= quantity * 0.6) {
    return 'loyal'
  }
  if (activeDays >= 100) return 'daily'
  if (quantity >= 50) return 'hoarder'
  return 'happy'
}

/**
 * 年度报告主函数。
 * @param {object} [options]
 * @param {object[]} [options.goodsList] 视图层列表（含 CNY 折算字段）
 * @param {object[]} [options.rechargeRecords]
 * @param {object[]} [options.events]
 * @param {number} [options.year]
 * @param {Date} [options.now]
 * @param {number} [options.eventCoverLimit]
 */
export function buildAnnualReport({
  goodsList = [],
  rechargeRecords = [],
  events = [],
  year,
  now = new Date(),
  random = Math.random,
  eventCoverLimit = 5
} = {}) {
  const targetYear = Number(year) || now.getFullYear()
  const list = Array.isArray(goodsList) ? goodsList : []

  const monthlySpending = Array.from({ length: 12 }, (_, index) => ({ month: index + 1, amount: 0 }))
  const ipMap = new Map()
  const categoryMap = new Map()
  const characterMap = new Map()
  const ipGoodsMap = new Map()
  const characterGoodsMap = new Map()
  let totalSpent = 0
  let quantity = 0
  let itemCount = 0
  let mostExpensive = null

  for (const item of list) {
    if (!item || item.isWishlist) continue

    let itemSpentInYear = 0
    for (const { date, price } of getItemSpendEntries(item)) {
      if (!date || date.getFullYear() !== targetYear) continue
      const amount = toNumber(price)
      if (amount <= 0) continue
      monthlySpending[date.getMonth()].amount += amount
      itemSpentInYear += amount
    }
    totalSpent += itemSpentInYear

    const units = getItemUnitsInYear(item, targetYear)
    if (units.length === 0) continue
    itemCount += 1
    quantity += units.length

    const ip = String(item.ip || '').trim()
    if (ip) bumpMap(ipMap, ip, { quantity: units.length, spend: itemSpentInYear })

    const goodsImage = getGoodsImageUrl(item)
    if (ip) addRelatedGoods(ipGoodsMap, ip, item, units.length, goodsImage)

    const category = String(item.category || '').trim()
    if (category) bumpMap(categoryMap, category, { quantity: units.length, spend: itemSpentInYear })

    for (const unit of units) {
      const chars = charactersForUnit(item, unit.index)
      if (chars.length === 0) continue
      const share = 1 / chars.length
      for (const name of chars) {
        bumpMap(characterMap, name, { quantity: share })
        addRelatedGoods(characterGoodsMap, name, item, share, goodsImage)
      }
    }

    if (itemSpentInYear > 0 && (!mostExpensive || itemSpentInYear > mostExpensive.amount)) {
      mostExpensive = { item, amount: roundMoney(itemSpentInYear) }
    }
  }

  for (const bucket of monthlySpending) {
    bucket.amount = roundMoney(bucket.amount)
  }

  let peakMonth = null
  for (const bucket of monthlySpending) {
    if (bucket.amount > 0 && (!peakMonth || bucket.amount > peakMonth.amount)) {
      peakMonth = { month: bucket.month, amount: bucket.amount }
    }
  }

  // 吃谷日历：复用热力图口径（逐份、排除已出份），再按年份过滤
  const yearHeatmap = buildHeatmapData(list)
    .filter(([date]) => String(date).startsWith(`${targetYear}-`))
  const monthlyActiveDays = Array.from({ length: 12 }, () => 0)
  const monthlyQuantity = Array.from({ length: 12 }, () => 0)
  let busiestDay = null
  for (const [date, count] of yearHeatmap) {
    const monthIndex = Number(String(date).slice(5, 7)) - 1
    if (monthIndex >= 0 && monthIndex < 12) {
      monthlyActiveDays[monthIndex] += 1
      monthlyQuantity[monthIndex] += Number(count) || 0
    }
    if (!busiestDay || count > busiestDay.count || (count === busiestDay.count && date < busiestDay.date)) {
      busiestDay = { date, count: Number(count) || 0 }
    }
  }

  // 出谷：按成交日期归入年份
  const { soldRows } = buildSaleLedger(list)
  let soldCount = 0
  let recoveredTotal = 0
  let profitTotal = 0
  for (const row of soldRows) {
    if (extractYear(row.at) !== targetYear) continue
    soldCount += Number(row.count) || 0
    if (row.hasPrice) {
      recoveredTotal += toNumber(row.price) - toNumber(row.fee)
      profitTotal += toNumber(row.profit)
    }
  }

  // 充值
  let rechargeTotal = 0
  let rechargeCount = 0
  const rechargeGameMap = new Map()
  for (const record of Array.isArray(rechargeRecords) ? rechargeRecords : []) {
    if (!record || record.deleted) continue
    if (extractYear(record.chargedAt) !== targetYear) continue
    const amount = toNumber(record.amount)
    rechargeTotal += amount
    rechargeCount += 1
    const game = String(record.game || '').trim()
    if (game) {
      const prev = rechargeGameMap.get(game) || { name: game, amount: 0 }
      prev.amount += amount
      rechargeGameMap.set(game, prev)
    }
  }
  let topGame = null
  for (const entry of rechargeGameMap.values()) {
    if (!topGame || entry.amount > topGame.amount) topGame = { name: entry.name, amount: roundMoney(entry.amount) }
  }

  // 活动
  const eventNames = []
  const eventCoverCandidates = []
  let eventCount = 0
  let eventTicketTotal = 0
  for (const event of Array.isArray(events) ? events : []) {
    if (!event || event.deleted) continue
    const dates = Array.isArray(event.dates) ? event.dates : []
    const hit = dates.some((date) => extractYear(date) === targetYear)
      || extractYear(event.startDate) === targetYear
      || extractYear(event.date) === targetYear
    if (!hit) continue
    eventCount += 1
    eventTicketTotal += toNumber(event.ticketPrice)
    const name = String(event.name || '').trim()
    if (name) eventNames.push(name)
    const cover = String(event.coverImage || '').trim()
    if (cover) {
      const summary = computeEventRatingSummary(event.rating, event.type)
      eventCoverCandidates.push({
        id: event.id != null ? String(event.id) : '',
        name,
        cover,
        rating: typeof summary.composite === 'number' ? summary.composite : null
      })
    }
  }
  const normalizedEventCoverLimit = Math.min(20, Math.max(5, Number(eventCoverLimit) || 5))
  const eventCovers = pickEventCovers(eventCoverCandidates, normalizedEventCoverLimit, random)

  const topIps = sortRankEntries(ipMap)
  const topCharacters = sortRankEntries(characterMap)
  const topCategories = sortRankEntries(categoryMap)
  const topIpGoods = topIps.map((entry) => ({
    name: entry.name,
    images: getRelatedGoods(ipGoodsMap, entry.name, 20)
  }))
  const topCharacterGoods = topCharacters.map((entry) => ({
    name: entry.name,
    images: getRelatedGoods(characterGoodsMap, entry.name, 20)
  }))

  const currentYear = now.getFullYear()
  const elapsedMonths = targetYear < currentYear ? 12 : (targetYear === currentYear ? now.getMonth() + 1 : 12)
  const resale = {
    soldCount,
    recoveredTotal: roundMoney(recoveredTotal),
    profitTotal: roundMoney(profitTotal),
    hasAny: soldCount > 0
  }
  const activeDays = yearHeatmap.length

  const persona = resolvePersona({
    totalSpent,
    quantity,
    itemCount,
    activeDays,
    topIps,
    mostExpensive,
    resale
  })

  return {
    year: targetYear,
    hasData: totalSpent > 0 || quantity > 0 || soldCount > 0 || rechargeCount > 0 || eventCount > 0,
    overview: {
      totalSpent: roundMoney(totalSpent),
      quantity,
      itemCount,
      activeDays,
      monthlyAverage: roundMoney(totalSpent / Math.max(1, elapsedMonths)),
      elapsedMonths,
      peakMonth
    },
    monthlySpending,
    topIps,
    topCharacters,
    topIpGoods,
    topCharacterGoods,
    topCategories,
    mostExpensive,
    calendar: {
      activeDays,
      busiestDay,
      monthlyActiveDays,
      monthlyQuantity
    },
    resale,
    recharge: {
      count: rechargeCount,
      totalAmount: roundMoney(rechargeTotal),
      topGame
    },
    events: {
      count: eventCount,
      ticketTotal: roundMoney(eventTicketTotal),
      names: eventNames.slice(0, 3),
      covers: eventCovers
    },
    persona
  }
}

/**
 * 有哪些年份可以查看年度报告（有数据才返回），按年份倒序。
 * @param {object} [options]
 * @param {object[]} [options.goodsList]
 * @param {object[]} [options.rechargeRecords]
 * @param {object[]} [options.events]
 * @returns {number[]}
 */
export function getAnnualReportYears({ goodsList = [], rechargeRecords = [], events = [] } = {}) {
  const years = new Set()
  const list = Array.isArray(goodsList) ? goodsList : []

  for (const item of list) {
    if (!item || item.isWishlist) continue
    for (const { date } of getItemSpendEntries(item)) {
      if (date) years.add(date.getFullYear())
    }
    for (const unit of getItemUnitsByDate(item)) {
      const y = extractYear(unit)
      if (y) years.add(y)
    }
  }

  const { soldRows } = buildSaleLedger(list)
  for (const row of soldRows) {
    const y = extractYear(row.at)
    if (y) years.add(y)
  }

  for (const record of Array.isArray(rechargeRecords) ? rechargeRecords : []) {
    if (!record || record.deleted) continue
    const y = extractYear(record.chargedAt)
    if (y) years.add(y)
  }

  for (const event of Array.isArray(events) ? events : []) {
    if (!event || event.deleted) continue
    const dates = Array.isArray(event.dates) ? event.dates : []
    for (const date of dates) {
      const y = extractYear(date)
      if (y) years.add(y)
    }
    const startY = extractYear(event.startDate) || extractYear(event.date)
    if (startY) years.add(startY)
  }

  return [...years].sort((a, b) => b - a)
}

/** 商品的所有入手日期字符串（用于年份枚举，不关心是否已出） */
function getItemUnitsByDate(item) {
  const unitDates = getEffectiveUnitAcquiredAtList(item)
  if (unitDates.length > 0) return unitDates
  return item.acquiredAt ? [item.acquiredAt] : []
}
