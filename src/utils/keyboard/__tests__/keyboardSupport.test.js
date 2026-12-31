// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import {
  isEditableTarget,
  resolveGridNavigationTarget
} from '@/utils/keyboard/keyboardSupport'

function makeCard(left, top, width = 100, height = 100) {
  return {
    getBoundingClientRect: () => ({
      left,
      top,
      width,
      height,
      right: left + width,
      bottom: top + height
    })
  }
}

describe('keyboardSupport', () => {
  it('识别文本输入目标，放行非文本控件', () => {
    const textInput = document.createElement('input')
    const checkbox = document.createElement('input')
    checkbox.type = 'checkbox'
    const textarea = document.createElement('textarea')
    const select = document.createElement('select')
    const button = document.createElement('button')
    const editable = document.createElement('div')
    editable.setAttribute('contenteditable', 'true')
    const child = document.createElement('span')
    editable.appendChild(child)

    expect(isEditableTarget(textInput)).toBe(true)
    expect(isEditableTarget(textarea)).toBe(true)
    expect(isEditableTarget(select)).toBe(true)
    expect(isEditableTarget(editable)).toBe(true)
    expect(isEditableTarget(child)).toBe(true)
    expect(isEditableTarget(checkbox)).toBe(false)
    expect(isEditableTarget(button)).toBe(false)
    expect(isEditableTarget(null)).toBe(false)
  })

  it('左右键按顺序移动，Home/End 跳首尾', () => {
    const cards = [makeCard(0, 0), makeCard(110, 0), makeCard(0, 120), makeCard(110, 120)]
    expect(resolveGridNavigationTarget(cards, cards[0], 'ArrowRight')).toBe(cards[1])
    expect(resolveGridNavigationTarget(cards, cards[1], 'ArrowLeft')).toBe(cards[0])
    expect(resolveGridNavigationTarget(cards, cards[0], 'ArrowLeft')).toBeNull()
    expect(resolveGridNavigationTarget(cards, cards[3], 'ArrowRight')).toBeNull()
    expect(resolveGridNavigationTarget(cards, cards[2], 'Home')).toBe(cards[0])
    expect(resolveGridNavigationTarget(cards, cards[0], 'End')).toBe(cards[3])
    expect(resolveGridNavigationTarget(cards, cards[0], 'Home')).toBeNull()
  })

  it('上下键按几何位置选择相邻行最近的卡片', () => {
    const cards = [makeCard(0, 0), makeCard(110, 0), makeCard(0, 120), makeCard(110, 120)]
    expect(resolveGridNavigationTarget(cards, cards[0], 'ArrowDown')).toBe(cards[2])
    expect(resolveGridNavigationTarget(cards, cards[1], 'ArrowDown')).toBe(cards[3])
    expect(resolveGridNavigationTarget(cards, cards[2], 'ArrowUp')).toBe(cards[0])
    expect(resolveGridNavigationTarget(cards, cards[3], 'ArrowUp')).toBe(cards[1])
    expect(resolveGridNavigationTarget(cards, cards[0], 'ArrowUp')).toBeNull()
    expect(resolveGridNavigationTarget(cards, cards[2], 'ArrowDown')).toBeNull()
  })
})
