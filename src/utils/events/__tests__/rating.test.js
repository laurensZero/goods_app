import { describe, expect, it } from 'vitest'
import {
  EVENT_RATING_DIMENSION_KEYS,
  computeEventRatingSummary,
  getEventRatingDimensions,
  hasEventRatingContent,
  normalizeEventRating
} from '../rating'

describe('normalizeEventRating', () => {
  it('只保留维度表内的 0-10 整数分', () => {
    const rating = normalizeEventRating({
      scores: {
        lineup: 8,
        merch: '7',
        perk: 10.5,
        staging: -1,
        atmosphere: 11,
        queue: 'abc',
        unknown: 9
      }
    })

    expect(rating.scores).toEqual({ lineup: 8, merch: 7 })
  })

  it('null / 空串 / 布尔值不会变成 0 分', () => {
    const rating = normalizeEventRating({
      scores: { lineup: null, merch: '', perk: false, staging: 0 }
    })

    expect(rating.scores).toEqual({ staging: 0 })
  })

  it('同一维度既有分又标不适用时，以分为准', () => {
    const rating = normalizeEventRating({
      scores: { lineup: 6 },
      na: ['lineup', 'merch', 'merch', 'unknown']
    })

    expect(rating.scores).toEqual({ lineup: 6 })
    expect(rating.na).toEqual(['merch'])
  })

  it('保留演唱会专属维度，便于活动类型切换后恢复评分', () => {
    const rating = normalizeEventRating({
      scores: { setlist: 9, seatView: 8 }
    })

    expect(rating.scores).toEqual({ setlist: 9, seatView: 8 })
  })

  it('不适用项按固定维度顺序输出，便于稳定序列化', () => {
    const rating = normalizeEventRating({ na: ['value', 'lineup'] })
    expect(rating.na).toEqual(['lineup', 'value'])
  })

  it('清洗标签与二刷意愿', () => {
    const rating = normalizeEventRating({
      highlights: [' 签售 ', '签售', '', '限定特典'],
      pitfalls: ['排队两小时'],
      revisit: 'yes'
    })

    expect(rating.highlights).toEqual(['签售', '限定特典'])
    expect(rating.pitfalls).toEqual(['排队两小时'])
    expect(rating.revisit).toBe('yes')
  })

  it('无效输入回落到空结构', () => {
    for (const value of [null, undefined, '', [], 'oops']) {
      const rating = normalizeEventRating(value)
      expect(rating).toEqual({
        scores: {},
        na: [],
        highlights: [],
        pitfalls: [],
        revisit: '',
        ratedAt: 0
      })
    }
  })
})

describe('computeEventRatingSummary', () => {
  it('综合分只算已评且适用的维度', () => {
    const summary = computeEventRatingSummary({
      scores: {
        lineup: 8,
        merch: 6,
        perk: 4,
        staging: 9,
        atmosphere: 7,
        queue: 5
      },
      na: ['ticketing', 'value']
    })

    expect(EVENT_RATING_DIMENSION_KEYS).toHaveLength(8)
    expect(summary.total).toBe(8)
    expect(summary.scored).toBe(6)
    expect(summary.naCount).toBe(2)
    expect(summary.applicable).toBe(6)
    expect(summary.remaining).toBe(0)
    expect(summary.complete).toBe(true)
    expect(summary.composite).toBe(6.5)
  })

  it('有未评项时不算完成，但仍给出当前均分', () => {
    const summary = computeEventRatingSummary({
      scores: { lineup: 8, merch: 6, staging: 10 },
      na: ['ticketing']
    })

    expect(summary.applicable).toBe(7)
    expect(summary.scored).toBe(3)
    expect(summary.remaining).toBe(4)
    expect(summary.complete).toBe(false)
    expect(summary.composite).toBe(8)
  })

  it('演唱会综合分包含选曲和座位视野', () => {
    const summary = computeEventRatingSummary({
      scores: {
        lineup: 8,
        merch: 8,
        perk: 8,
        staging: 8,
        atmosphere: 8,
        queue: 8,
        ticketing: 8,
        value: 8,
        setlist: 10,
        seatView: 6
      }
    }, 'concert')

    expect(getEventRatingDimensions('concert')).toHaveLength(10)
    expect(summary.total).toBe(10)
    expect(summary.scored).toBe(10)
    expect(summary.complete).toBe(true)
    expect(summary.composite).toBe(8.1)
  })

  it('非演唱会不计入演唱会专属维度', () => {
    const summary = computeEventRatingSummary({
      scores: { setlist: 10, seatView: 10 }
    }, 'exhibition')

    expect(summary.total).toBe(8)
    expect(summary.scored).toBe(0)
    expect(summary.hasAny).toBe(false)
  })

  it('全部标为不适用时不算完成，也没有综合分', () => {
    const summary = computeEventRatingSummary({
      na: [...EVENT_RATING_DIMENSION_KEYS]
    })

    expect(summary.applicable).toBe(0)
    expect(summary.scored).toBe(0)
    expect(summary.remaining).toBe(0)
    expect(summary.complete).toBe(false)
    expect(summary.composite).toBeNull()
    expect(summary.hasAny).toBe(true)
  })

  it('只有标签也算已填写', () => {
    const summary = computeEventRatingSummary({ highlights: ['很值得'] })
    expect(summary.hasAny).toBe(true)
    expect(summary.scored).toBe(0)
    expect(summary.complete).toBe(false)
  })
})

describe('hasEventRatingContent', () => {
  it('任何一项有内容就为 true', () => {
    expect(hasEventRatingContent({})).toBe(false)
    expect(hasEventRatingContent({ scores: { lineup: 0 } })).toBe(true)
    expect(hasEventRatingContent({ na: ['merch'] })).toBe(true)
    expect(hasEventRatingContent({ highlights: ['x'] })).toBe(true)
    expect(hasEventRatingContent({ pitfalls: ['x'] })).toBe(true)
    expect(hasEventRatingContent({ revisit: 'maybe' })).toBe(true)
  })
})
