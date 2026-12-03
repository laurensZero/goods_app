// @ts-check
/**
 * 活动自评：维度定义、归一化与综合分计算。
 *
 * 数据只存原始输入（每项 0-10 的整数、哪些项不适用、感受记录），
 * 综合分永远由本文件实时计算，不落库——以后调权重或改维度不会污染历史数据。
 *
 * 三态约定：
 * - scores[key] 有 0-10 整数 → 已评
 * - na 数组包含 key           → 不适用（不计入均分，也不算缺项）
 * - 两者都没有                → 未评
 */

export const EVENT_RATING_SCORE_MIN = 0
export const EVENT_RATING_SCORE_MAX = 10

/** 维度分组只影响展示顺序，不改变等权计算。 */
export const EVENT_RATING_GROUPS = [
  { key: 'content', dimensionKeys: ['lineup', 'merch', 'perk', 'staging'] },
  { key: 'experience', dimensionKeys: ['atmosphere', 'queue', 'ticketing'] },
  { key: 'value', dimensionKeys: ['value'] }
]

export const EVENT_RATING_DIMENSIONS = EVENT_RATING_GROUPS.flatMap((group) =>
  group.dimensionKeys.map((key) => ({ key, group: group.key }))
)

export const EVENT_RATING_DIMENSION_KEYS = EVENT_RATING_DIMENSIONS.map((item) => item.key)

const EVENT_RATING_CONCERT_DIMENSION_KEYS_BY_GROUP = {
  content: ['setlist'],
  experience: ['seatView']
}

export const EVENT_RATING_CONCERT_DIMENSION_KEYS = Object.values(
  EVENT_RATING_CONCERT_DIMENSION_KEYS_BY_GROUP
).flat()

const EVENT_RATING_ALL_DIMENSION_KEYS = [
  ...EVENT_RATING_DIMENSION_KEYS,
  ...EVENT_RATING_CONCERT_DIMENSION_KEYS
]

/**
 * 内置活动类型的固定权重。未列出的自定义类型使用 other 配置。
 * 权重只影响综合分，不影响“是否完成评分”的判断。
 */
export const EVENT_RATING_WEIGHT_PROFILES = Object.freeze({
  exhibition: Object.freeze({
    lineup: 1.1,
    merch: 1.2,
    perk: 1,
    staging: 1.3,
    atmosphere: 1.1,
    queue: 1.1,
    ticketing: 1,
    value: 1.2
  }),
  concert: Object.freeze({
    lineup: 1.3,
    merch: 0.8,
    perk: 0.8,
    staging: 1,
    atmosphere: 1.2,
    queue: 0.8,
    ticketing: 0.8,
    value: 1,
    setlist: 1.3,
    seatView: 1
  }),
  other: Object.freeze({
    lineup: 1,
    merch: 1,
    perk: 1,
    staging: 1,
    atmosphere: 1,
    queue: 1,
    ticketing: 1,
    value: 1
  })
})

export function isConcertEventType(eventType) {
  return String(eventType || '').trim() === 'concert'
}

export function getEventRatingProfileKey(eventType) {
  const value = String(eventType || '').trim()
  return value === 'exhibition' || value === 'concert' ? value : 'other'
}

export function getEventRatingWeights(eventType) {
  const profile = EVENT_RATING_WEIGHT_PROFILES[getEventRatingProfileKey(eventType)]
  return Object.fromEntries(
    getEventRatingDimensions(eventType).map((dimension) => [
      dimension.key,
      profile[dimension.key] ?? 1
    ])
  )
}

export function getEventRatingWeight(eventType, dimensionKey) {
  return getEventRatingWeights(eventType)[dimensionKey] ?? 1
}

export function getEventRatingGroups(eventType) {
  const concert = isConcertEventType(eventType)
  return EVENT_RATING_GROUPS.map((group) => ({
    key: group.key,
    dimensionKeys: [
      ...group.dimensionKeys,
      ...(concert ? (EVENT_RATING_CONCERT_DIMENSION_KEYS_BY_GROUP[group.key] || []) : [])
    ]
  }))
}

export function getEventRatingDimensions(eventType) {
  return getEventRatingGroups(eventType).flatMap((group) =>
    group.dimensionKeys.map((key) => ({ key, group: group.key }))
  )
}

const DIMENSION_KEY_SET = new Set(EVENT_RATING_ALL_DIMENSION_KEYS)
const REVISIT_VALUES = new Set(['yes', 'maybe', 'no'])
const MAX_TAGS = 20
const MAX_TAG_LENGTH = 24

function normalizeTagList(value) {
  if (!Array.isArray(value)) return []
  const result = []
  for (const item of value) {
    const tag = String(item ?? '').trim().slice(0, MAX_TAG_LENGTH)
    if (!tag || result.includes(tag)) continue
    result.push(tag)
    if (result.length >= MAX_TAGS) break
  }
  return result
}

/**
 * 把任意来源（本地库 / 云端 / 备份 / 旧数据）的评分归一化成稳定结构。
 * @param {unknown} value
 */
export function normalizeEventRating(value) {
  const source = value && typeof value === 'object' && !Array.isArray(value) ? value : {}
  const rawScores = source.scores && typeof source.scores === 'object' && !Array.isArray(source.scores)
    ? source.scores
    : {}

  /** @type {Record<string, number>} */
  const scores = {}
  for (const key of EVENT_RATING_ALL_DIMENSION_KEYS) {
    if (!Object.prototype.hasOwnProperty.call(rawScores, key)) continue
    const rawScore = rawScores[key]
    // null / undefined / 空串 / 布尔值不能当成 0 分
    if (rawScore === null || rawScore === undefined || typeof rawScore === 'boolean') continue
    if (typeof rawScore === 'string' && !rawScore.trim()) continue
    const score = Number(rawScore)
    if (!Number.isInteger(score)) continue
    if (score < EVENT_RATING_SCORE_MIN || score > EVENT_RATING_SCORE_MAX) continue
    scores[key] = score
  }

  const naSet = new Set()
  for (const item of Array.isArray(source.na) ? source.na : []) {
    const key = String(item ?? '').trim()
    if (!DIMENSION_KEY_SET.has(key) || Object.prototype.hasOwnProperty.call(scores, key)) continue
    naSet.add(key)
  }

  return {
    scores,
    // 按维度固定顺序输出，保证同内容序列化结果稳定
    na: EVENT_RATING_ALL_DIMENSION_KEYS.filter((key) => naSet.has(key)),
    highlights: normalizeTagList(source.highlights),
    pitfalls: normalizeTagList(source.pitfalls),
    revisit: REVISIT_VALUES.has(source.revisit) ? source.revisit : '',
    ratedAt: Number(source.ratedAt) || 0
  }
}

/** 是否有任何值得保存的内容。 */
export function hasEventRatingContent(value) {
  const rating = normalizeEventRating(value)
  return (
    Object.keys(rating.scores).length > 0 ||
    rating.na.length > 0 ||
    rating.highlights.length > 0 ||
    rating.pitfalls.length > 0 ||
    !!rating.revisit
  )
}

/**
 * 展示与排序用的汇总。
 * - complete：所有“适用”维度都已评分，且至少有一个适用维度
 * - composite：已评且适用维度的加权均分（保留一位小数）
 * - remaining：还差几项（不把不适用算进去）
 * @param {unknown} value
 */
export function computeEventRatingSummary(value, eventType) {
  const rating = normalizeEventRating(value)
  const dimensionKeys = getEventRatingDimensions(eventType).map((item) => item.key)
  const weights = getEventRatingWeights(eventType)
  const naSet = new Set(rating.na)

  let scoreSum = 0
  let weightSum = 0
  let scored = 0
  for (const key of dimensionKeys) {
    if (naSet.has(key)) continue
    const score = rating.scores[key]
    if (typeof score !== 'number') continue
    const weight = weights[key] ?? 1
    scoreSum += score * weight
    weightSum += weight
    scored += 1
  }

  const total = dimensionKeys.length
  const activeNaKeys = dimensionKeys.filter((key) => naSet.has(key))
  const activeScoreKeys = dimensionKeys.filter((key) => typeof rating.scores[key] === 'number')
  const naCount = activeNaKeys.length
  const applicable = total - naCount
  const remaining = Math.max(0, applicable - scored)
  const complete = applicable > 0 && scored === applicable
  const hasAny = (
    activeScoreKeys.length > 0 ||
    activeNaKeys.length > 0 ||
    rating.highlights.length > 0 ||
    rating.pitfalls.length > 0 ||
    !!rating.revisit
  )

  return {
    rating,
    total,
    scored,
    naCount,
    applicable,
    remaining,
    complete,
    composite: weightSum > 0 ? Math.round((scoreSum / weightSum) * 10) / 10 : null,
    hasAny
  }
}
