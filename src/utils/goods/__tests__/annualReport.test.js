import { describe, it, expect } from 'vitest'
import { buildAnnualReport, getAnnualReportYears } from '../annualReport'

function makeItem(overrides = {}) {
  return {
    id: 'g1',
    name: '吧唧',
    isWishlist: false,
    quantity: 1,
    price: '',
    actualPrice: '100',
    acquiredAt: '2026-03-10',
    shippingFee: '',
    shippingEvents: [],
    collectStatus: '已拥有',
    unitAcquiredAtList: [],
    unitActualPriceList: [],
    unitCollectStatusList: [],
    ip: '',
    category: '',
    characters: [],
    ...overrides
  }
}

function buildFixture() {
  const goodsList = [
    // 原神 / 吧唧：2026-03 入手 2 件，共 200
    makeItem({
      id: 'a',
      name: '芙宁娜吧唧',
      ip: '原神',
      category: '吧唧',
      characters: ['芙宁娜'],
      quantity: 2,
      actualPrice: '200',
      acquiredAt: '2026-03-10'
    }),
    // 崩铁 / 色纸：2025-12 入手，带 10 元运费归到 2025-12
    makeItem({
      id: 'b',
      name: '流萤色纸',
      ip: '崩铁',
      category: '色纸',
      characters: ['流萤'],
      actualPrice: '50',
      acquiredAt: '2025-12-20',
      shippingFee: '10'
    }),
    // 心愿单：不计入
    makeItem({
      id: 'c',
      name: '心愿单',
      isWishlist: true,
      actualPrice: '999',
      acquiredAt: '2026-01-01'
    }),
    // 整件已出：不计入花费与件数
    makeItem({
      id: 'd',
      name: '已出的旧谷',
      ip: '原神',
      category: '吧唧',
      collectStatus: '已出',
      actualPrice: '80',
      acquiredAt: '2026-03-01'
    }),
    // 逐份：第 2 份 2026-08 入手且已出（不计花费/件数），第 1 份 2026-05 保留
    makeItem({
      id: 'e',
      name: '逐份色纸',
      ip: '崩铁',
      category: '色纸',
      quantity: 2,
      actualPrice: '120',
      acquiredAt: '2026-05-01',
      unitAcquiredAtList: ['2026-05-01', '2026-08-02'],
      unitActualPriceList: ['60', '60'],
      unitCharacterList: ['流萤', '流萤'],
      unitCollectStatusList: ['已拥有', '已出'],
      unitSaleInfoList: [
        { price: '', fee: '', date: '', platform: '' },
        { price: '90', fee: '5', date: '2026-09-12', platform: '闲鱼' }
      ]
    }),
    // 原神 / 立牌：2026-08 入手，双角色均分
    makeItem({
      id: 'f',
      name: '双人立牌',
      ip: '原神',
      category: '立牌',
      characters: ['芙宁娜', '那维莱特'],
      actualPrice: '300',
      acquiredAt: '2026-08-15'
    })
  ]

  const rechargeRecords = [
    { id: 'r1', game: '原神', amount: 30, chargedAt: '2026-02-01' },
    { id: 'r2', game: '原神', amount: 68, chargedAt: '2026-02-14' },
    { id: 'r3', game: '崩铁', amount: 100, chargedAt: '2025-05-01' },
    { id: 'r4', game: '原神', amount: 128, chargedAt: '2026-03-01', deleted: true }
  ]

  const events = [
    { id: 'e1', name: 'CP32', dates: ['2026-05-01', '2026-05-02'], ticketPrice: '80' },
    { id: 'e2', name: 'BW', dates: ['2025-07-01'], ticketPrice: '100' },
    { id: 'e3', name: '已删除活动', dates: ['2026-06-01'], ticketPrice: '50', deleted: true }
  ]

  return { goodsList, rechargeRecords, events }
}

describe('buildAnnualReport', () => {
  it('aggregates 2026 overview with consistent spend/quantity/calendar', () => {
    const fixture = buildFixture()
    const report = buildAnnualReport({
      ...fixture,
      year: 2026,
      now: new Date(2026, 6, 15)
    })

    expect(report.year).toBe(2026)
    expect(report.hasData).toBe(true)
    expect(report.overview.totalSpent).toBe(560)
    expect(report.overview.quantity).toBe(4)
    expect(report.overview.itemCount).toBe(3)
    expect(report.overview.activeDays).toBe(3)
    // 2026 年截至 7 月：560 / 7 = 80
    expect(report.overview.elapsedMonths).toBe(7)
    expect(report.overview.monthlyAverage).toBe(80)

    expect(report.monthlySpending).toHaveLength(12)
    expect(report.monthlySpending[2]).toEqual({ month: 3, amount: 200 })
    expect(report.monthlySpending[4]).toEqual({ month: 5, amount: 60 })
    expect(report.monthlySpending[7]).toEqual({ month: 8, amount: 300 })
    expect(report.overview.peakMonth).toEqual({ month: 8, amount: 300 })
  })

  it('ranks IPs, characters and categories for the year', () => {
    const fixture = buildFixture()
    const report = buildAnnualReport({ ...fixture, year: 2026, now: new Date(2026, 6, 15) })

    expect(report.topIps[0]).toEqual({ name: '原神', quantity: 3, spend: 500 })
    expect(report.topIps[1]).toEqual({ name: '崩铁', quantity: 1, spend: 60 })

    // 双角色立牌按 1/2 均分
    expect(report.topCharacters).toEqual([
      { name: '芙宁娜', quantity: 2.5, spend: 0 },
      { name: '流萤', quantity: 1, spend: 0 },
      { name: '那维莱特', quantity: 0.5, spend: 0 }
    ])

    expect(report.topCategories[0]).toEqual({ name: '吧唧', quantity: 2, spend: 200 })
    expect(report.topCategories[1].name).toBe('立牌')
    expect(report.topCategories[2].name).toBe('色纸')
  })

  it('keeps related goods images for the favorite IP and character', () => {
    const report = buildAnnualReport({
      goodsList: [makeItem({
        id: 'with-image',
        name: '芙宁娜吧唧',
        ip: '原神',
        characters: ['芙宁娜'],
        images: [{ id: 'cover', uri: 'https://example.com/furina.jpg', isPrimary: true }]
      })],
      year: 2026,
      now: new Date(2026, 11, 1)
    })

    expect(report.topIpGoods[0]).toEqual({
      name: '原神',
      images: [{
        id: 'with-image',
        name: '芙宁娜吧唧',
        image: 'https://example.com/furina.jpg',
        quantity: 1
      }]
    })
    expect(report.topCharacterGoods[0].images[0].image).toBe('https://example.com/furina.jpg')
  })

  it('tracks most expensive item, calendar and busiest day', () => {
    const fixture = buildFixture()
    const report = buildAnnualReport({ ...fixture, year: 2026, now: new Date(2026, 6, 15) })

    expect(report.mostExpensive.item.id).toBe('f')
    expect(report.mostExpensive.amount).toBe(300)

    expect(report.calendar.activeDays).toBe(3)
    // 三天各 1 件，取最早的一天
    expect(report.calendar.busiestDay).toEqual({ date: '2026-03-10', count: 1 })
    expect(report.calendar.monthlyActiveDays[2]).toBe(1)
    expect(report.calendar.monthlyActiveDays[4]).toBe(1)
    expect(report.calendar.monthlyActiveDays[7]).toBe(1)
    // 热力图按「逐项-日期」计数：一天内同一条目多份只记 1 次（与现有 buildHeatmapData 口径一致）
    expect(report.calendar.monthlyQuantity[2]).toBe(1)
    expect(report.calendar.monthlyQuantity[4]).toBe(1)
  })

  it('aggregates resale, recharge and events for the year only', () => {
    const fixture = buildFixture()
    const report = buildAnnualReport({ ...fixture, year: 2026, now: new Date(2026, 6, 15) })

    expect(report.resale).toEqual({
      soldCount: 1,
      recoveredTotal: 85,
      profitTotal: 25,
      hasAny: true
    })
    expect(report.recharge).toEqual({
      count: 2,
      totalAmount: 98,
      topGame: { name: '原神', amount: 98 }
    })
    expect(report.events).toEqual({
      count: 1,
      ticketTotal: 80,
      names: ['CP32'],
      covers: []
    })
    expect(report.persona).toBe('bigSpender')
  })

  it('picks up to five event covers from the target year, preferring higher user ratings', () => {
    const events = [
      { id: 'low', name: '低分', dates: ['2026-01-01'], coverImage: 'low.jpg', rating: { scores: { value: 2 } } },
      { id: 'none', name: '未评分', dates: ['2026-02-01'], coverImage: 'none.jpg' },
      { id: 's10', name: '10 分', dates: ['2026-03-01'], coverImage: '10.jpg', rating: { scores: { value: 10 } } },
      { id: 's9', name: '9 分', dates: ['2026-03-02'], coverImage: '9.jpg', rating: { scores: { value: 9 } } },
      { id: 's8', name: '8 分', dates: ['2026-03-03'], coverImage: '8.jpg', rating: { scores: { value: 8 } } },
      { id: 's7', name: '7 分', dates: ['2026-03-04'], coverImage: '7.jpg', rating: { scores: { value: 7 } } },
      { id: 's6', name: '6 分', dates: ['2026-03-05'], coverImage: '6.jpg', rating: { scores: { value: 6 } } },
      { id: 'noCover', name: '无封面', dates: ['2026-03-06'], rating: { scores: { value: 10 } } },
      { id: 'old', name: '去年', dates: ['2025-05-01'], coverImage: 'old.jpg', rating: { scores: { value: 10 } } }
    ]
    const report = buildAnnualReport({
      events,
      year: 2026,
      now: new Date(2026, 11, 1),
      random: () => 0
    })

    expect(report.events.covers).toHaveLength(5)
    const ids = report.events.covers.map((cover) => cover.id)
    expect(ids).not.toContain('old')
    expect(ids).not.toContain('none')
    expect(ids).not.toContain('low')
    for (const id of ['s10', 's9', 's8', 's7', 's6']) expect(ids).toContain(id)
    expect(report.events.covers.find((cover) => cover.id === 's10')).toEqual({
      id: 's10',
      name: '10 分',
      cover: '10.jpg',
      rating: 10
    })
  })

  it('isolates previous year data and annualizes monthly average over 12 months', () => {
    const fixture = buildFixture()
    const report = buildAnnualReport({ ...fixture, year: 2025, now: new Date(2026, 6, 15) })

    expect(report.overview.totalSpent).toBe(60)
    expect(report.overview.quantity).toBe(1)
    expect(report.overview.itemCount).toBe(1)
    expect(report.overview.elapsedMonths).toBe(12)
    expect(report.overview.monthlyAverage).toBe(5)
    expect(report.overview.peakMonth).toEqual({ month: 12, amount: 60 })
    expect(report.topIps).toEqual([{ name: '崩铁', quantity: 1, spend: 60 }])
    expect(report.resale.hasAny).toBe(false)
    expect(report.recharge.count).toBe(1)
    expect(report.recharge.totalAmount).toBe(100)
    expect(report.events.count).toBe(1)
    expect(report.events.names).toEqual(['BW'])
  })

  it('attributes multi-entry shipping events to their own months', () => {
    const goodsList = [
      makeItem({
        id: 'ship',
        actualPrice: '100',
        acquiredAt: '2026-03-10',
        shippingFee: '',
        shippingEvents: [
          { date: '2026-04-05', fee: '12' },
          { date: '2026-03-20', fee: '8' }
        ]
      })
    ]
    const report = buildAnnualReport({ goodsList, year: 2026, now: new Date(2026, 6, 15) })
    expect(report.overview.totalSpent).toBe(120)
    expect(report.monthlySpending[2].amount).toBe(108)
    expect(report.monthlySpending[3].amount).toBe(12)
  })

  it('returns an empty but well-formed report when there is no data', () => {
    const report = buildAnnualReport({ goodsList: [], year: 2026, now: new Date(2026, 6, 15) })
    expect(report.hasData).toBe(false)
    expect(report.overview.totalSpent).toBe(0)
    expect(report.overview.monthlyAverage).toBe(0)
    expect(report.overview.peakMonth).toBeNull()
    expect(report.topIps).toEqual([])
    expect(report.topCharacters).toEqual([])
    expect(report.mostExpensive).toBeNull()
    expect(report.calendar.busiestDay).toBeNull()
    expect(report.persona).toBe('happy')
  })

  it('resolves persona variants heuristically', () => {
    const base = { year: 2026, now: new Date(2026, 6, 15) }
    const resellerGoods = [
      makeItem({ id: 'keep', ip: '原神', actualPrice: '100', acquiredAt: '2026-03-01' }),
      makeItem({
        id: 's1', quantity: 2, actualPrice: '100', acquiredAt: '2026-03-01',
        unitCollectStatusList: ['已出', '已出'],
        unitSaleInfoList: [
          { price: '80', fee: '0', date: '2026-04-01', platform: '闲鱼' },
          { price: '80', fee: '0', date: '2026-04-02', platform: '闲鱼' }
        ]
      })
    ]
    expect(buildAnnualReport({ goodsList: resellerGoods, ...base }).persona).toBe('reseller')

    const loyalGoods = Array.from({ length: 5 }, (_, i) => makeItem({
      id: `l${i}`, ip: '唯一IP', characters: [], actualPrice: '10', acquiredAt: '2026-03-01'
    }))
    expect(buildAnnualReport({ goodsList: loyalGoods, ...base }).persona).toBe('loyal')

    const hoarderGoods = Array.from({ length: 50 }, (_, i) => makeItem({
      id: `h${i}`, ip: `ip-${i % 3}`, characters: [], actualPrice: '1', acquiredAt: '2026-03-01'
    }))
    expect(buildAnnualReport({ goodsList: hoarderGoods, ...base }).persona).toBe('hoarder')

    const dailyGoods = Array.from({ length: 100 }, (_, i) => {
      const day = String((i % 28) + 1).padStart(2, '0')
      const month = String(Math.floor(i / 28) + 1).padStart(2, '0')
      return makeItem({
        id: `d${i}`, ip: `ip-${i % 10}`, characters: [], actualPrice: '1', acquiredAt: `2026-${month}-${day}`
      })
    })
    expect(buildAnnualReport({ goodsList: dailyGoods, ...base }).persona).toBe('daily')
  })
})

describe('getAnnualReportYears', () => {
  it('collects years with data across goods, resale, recharge and events', () => {
    const fixture = buildFixture()
    expect(getAnnualReportYears(fixture)).toEqual([2026, 2025])
  })

  it('returns an empty list when nothing has a usable date', () => {
    expect(getAnnualReportYears({ goodsList: [], rechargeRecords: [], events: [] })).toEqual([])
  })
})
