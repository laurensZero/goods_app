// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import i18n from '@/locales'
import GoodsCard from '../GoodsCard.vue'

function baseItem(overrides = {}) {
  return {
    id: 'keyboard-card',
    name: '键盘测试商品',
    isWishlist: false,
    quantity: 1,
    category: '',
    ip: '',
    characters: [],
    tags: [],
    price: '10',
    actualPrice: '',
    currency: 'CNY',
    actualPriceCurrency: 'CNY',
    shippingFee: '',
    unitActualPriceList: [],
    points: null,
    _unitHoldingDaysList: [],
    _hasUnitHoldingDays: false,
    _holdingDays: null,
    _pendingDays: null,
    _primaryStatus: '已拥有',
    _isExited: false,
    _isPending: false,
    ...overrides
  }
}

function mountCard(props = {}) {
  return mount(GoodsCard, {
    props: { item: baseItem(), density: 'standard', windowWidth: 400, ...props },
    global: { plugins: [i18n], stubs: { LazyCachedImage: true } }
  })
}

describe('GoodsCard 键盘操作', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  it('卡片可聚焦并带按钮语义', () => {
    const wrapper = mountCard()
    const card = wrapper.find('.goods-card')
    expect(card.attributes('tabindex')).toBe('0')
    expect(card.attributes('role')).toBe('button')
    expect(card.attributes('aria-label')).toBe('键盘测试商品')
  })

  it('Enter / Space 打开详情', async () => {
    const wrapper = mountCard()
    const card = wrapper.find('.goods-card')
    await card.trigger('keydown', { key: 'Enter' })
    await card.trigger('keydown', { key: ' ' })
    const events = wrapper.emitted('open-detail')
    expect(events).toHaveLength(2)
    expect(events[0][0].id).toBe('keyboard-card')
  })

  it('选择模式下 Enter 勾选卡片而不是打开详情', async () => {
    const wrapper = mountCard({ selectionMode: true, selected: false })
    const card = wrapper.find('.goods-card')
    expect(card.attributes('aria-pressed')).toBe('false')
    await card.trigger('keydown', { key: 'Enter' })
    expect(wrapper.emitted('toggle-select')).toHaveLength(1)
    expect(wrapper.emitted('open-detail')).toBeUndefined()
  })
})
