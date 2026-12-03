// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import { createI18n } from 'vue-i18n'
import zhEvents from '@/locales/zh-CN/events.json'
import zhCommon from '@/locales/zh-CN/common.json'
import EventRatingSection from '../EventRatingSection.vue'

const i18n = createI18n({
  legacy: false,
  locale: 'zh-CN',
  messages: { 'zh-CN': { ...zhEvents, ...zhCommon } },
  missingWarn: false,
  fallbackWarn: false
})

function mountSection(props = {}) {
  return mount(EventRatingSection, {
    props: { rating: null, ...props },
    global: { plugins: [i18n] }
  })
}

const COMPLETE_RATING = {
  scores: {
    lineup: 8,
    merch: 7,
    perk: 6,
    staging: 9,
    atmosphere: 8,
    queue: 5,
    ticketing: 4,
    value: 7
  },
  na: []
}

const COMPLETE_CONCERT_RATING = {
  scores: {
    ...COMPLETE_RATING.scores,
    setlist: 9,
    seatView: 6
  },
  na: []
}

describe('EventRatingSection', () => {
  it('没有评分时展示空状态和开始入口', () => {
    const wrapper = mountSection()
    expect(wrapper.text()).toContain('还没有评分')
    expect(wrapper.text()).toContain('开始评分')
  })

  it('完成评分时展示综合分与进度', () => {
    const wrapper = mountSection({ rating: COMPLETE_RATING })
    expect(wrapper.text()).toContain('综合评分')
    expect(wrapper.text()).toContain('6.8')
    expect(wrapper.text()).toContain('已评 8/8 项')
  })

  it('演唱会显示选曲和座位视野两个专属维度', () => {
    const wrapper = mountSection({
      eventType: 'concert',
      rating: COMPLETE_CONCERT_RATING
    })

    expect(wrapper.text()).toContain('选曲')
    expect(wrapper.text()).toContain('座位视野')
    expect(wrapper.text()).toContain('已评 10/10 项')
  })

  it('未评完时只展示进度，不展示综合分标题', () => {
    const wrapper = mountSection({
      rating: { scores: { lineup: 8, merch: 6, staging: 10 }, na: ['ticketing'] }
    })
    expect(wrapper.text()).toContain('已评 3/8 项')
    expect(wrapper.text()).toContain('还差 4 项')
    expect(wrapper.text()).toContain('1 项不适用')
    expect(wrapper.text()).not.toContain('综合评分')
  })

  it('不适用项不挡住完成状态', () => {
    const wrapper = mountSection({
      rating: {
        scores: { lineup: 8, merch: 7, perk: 6, staging: 9, atmosphere: 8, queue: 5 },
        na: ['ticketing', 'value']
      }
    })
    expect(wrapper.text()).toContain('综合评分')
    expect(wrapper.text()).toContain('已评 6/8 项')
    expect(wrapper.text()).toContain('2 项不适用')
  })

  it('点击编辑按钮请求打开评分面板', async () => {
    const wrapper = mountSection({ rating: COMPLETE_RATING })
    await wrapper.find('.rating-hero__edit').trigger('click')
    expect(wrapper.emitted('update:sheetOpen')).toEqual([[true]])
  })

  it('点击卡片空白区域不会进入编辑', async () => {
    const wrapper = mountSection({ rating: COMPLETE_RATING })
    await wrapper.find('.rating-card').trigger('click')
    expect(wrapper.emitted('update:sheetOpen')).toBeUndefined()
  })

  it('空状态点击开始评分请求打开面板', async () => {
    const wrapper = mountSection()
    await wrapper.find('.rating-empty__action').trigger('click')
    expect(wrapper.emitted('update:sheetOpen')).toEqual([[true]])
  })

  it('关闭面板时自动保存改动', async () => {
    const wrapper = mountSection({ rating: null })
    await wrapper.setProps({ sheetOpen: true })
    await flushPromises()

    const sheet = document.querySelector('.event-rating-sheet')
    expect(sheet).toBeTruthy()
    const firstRow = sheet.querySelector('.rating-row')
    const segments = firstRow.querySelectorAll('.rating-meter__segment')
    // 第一行是「嘉宾阵容」，点第 8 格 = 8 分
    segments[8].click()
    await nextTick()

    await wrapper.setProps({ sheetOpen: false })
    await nextTick()

    const saved = wrapper.emitted('save')?.[0]?.[0]
    expect(saved?.scores?.lineup).toBe(8)
    expect(saved?.ratedAt).toBeGreaterThan(0)
    wrapper.unmount()
  })

  it('没有改动时关闭面板不触发保存', async () => {
    const wrapper = mountSection({ rating: COMPLETE_RATING })
    await wrapper.setProps({ sheetOpen: true })
    await flushPromises()
    await wrapper.setProps({ sheetOpen: false })
    await nextTick()
    expect(wrapper.emitted('save')).toBeUndefined()
    wrapper.unmount()
  })
})
