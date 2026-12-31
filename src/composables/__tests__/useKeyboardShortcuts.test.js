// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, ref } from 'vue'
import { mount } from '@vue/test-utils'
import { useKeyboardShortcuts } from '@/composables/useKeyboardShortcuts'
import { useDialogBackButton } from '@/composables/useDialogBackButton'
import { APP_TAB_SHORTCUT_EVENT } from '@/utils/keyboard/keyboardSupport'

vi.mock('@/utils/routeTransition', () => ({
  runWithRouteTransition: vi.fn((navigate) => navigate())
}))

function createRouter(route = { name: 'detail', path: '/detail' }, state = { back: '/home' }) {
  return {
    currentRoute: ref(route),
    options: { history: { state } },
    push: vi.fn(),
    back: vi.fn(),
    replace: vi.fn()
  }
}

const mounted = []

function mountShortcuts(router, options = {}) {
  const closeOverlay = vi.fn(() => {
    options.showOverlay.value = false
  })
  const Wrapper = defineComponent({
    setup() {
      if (options.showOverlay) {
        useDialogBackButton(closeOverlay, options.showOverlay)
      }
      useKeyboardShortcuts({ router })
      return () => h('div')
    }
  })
  const wrapper = mount(Wrapper)
  mounted.push(wrapper)
  return { wrapper, closeOverlay }
}

function pressKey(key, init = {}, target = window) {
  const event = new KeyboardEvent('keydown', {
    key,
    bubbles: true,
    cancelable: true,
    ...init
  })
  target.dispatchEvent(event)
  return event
}

afterEach(() => {
  while (mounted.length) mounted.pop().unmount()
  document.body.innerHTML = ''
})

describe('useKeyboardShortcuts', () => {
  it('无弹层时 Esc 在详情页返回上一页', () => {
    const router = createRouter()
    mountShortcuts(router)
    const event = pressKey('Escape')
    expect(router.back).toHaveBeenCalledTimes(1)
    expect(event.defaultPrevented).toBe(true)
  })

  it('主标签页 Esc 不触发返回', () => {
    const router = createRouter({ name: 'home', path: '/home' })
    mountShortcuts(router)
    const event = pressKey('Escape')
    expect(router.back).not.toHaveBeenCalled()
    expect(event.defaultPrevented).toBe(false)
  })

  it('有弹层时 Esc 优先关闭最上层弹层', () => {
    const router = createRouter()
    const showOverlay = ref(true)
    const { closeOverlay } = mountShortcuts(router, { showOverlay })
    const event = pressKey('Escape')
    expect(closeOverlay).toHaveBeenCalledTimes(1)
    expect(router.back).not.toHaveBeenCalled()
    expect(event.defaultPrevented).toBe(true)
  })

  it('输入框内 Esc 只失焦，不返回上一页', () => {
    const router = createRouter()
    mountShortcuts(router)
    const input = document.createElement('input')
    document.body.appendChild(input)
    const blurSpy = vi.spyOn(input, 'blur')
    pressKey('Escape', {}, input)
    expect(blurSpy).toHaveBeenCalledTimes(1)
    expect(router.back).not.toHaveBeenCalled()
  })

  it('Alt+数字触发标签切换事件；无 TabBar 监听时回退路由跳转', () => {
    const router = createRouter({ name: 'home', path: '/home' })
    mountShortcuts(router)
    pressKey('2', { altKey: true, code: 'Digit2' })
    expect(router.push).toHaveBeenCalledWith('/events')

    const tabListener = vi.fn((event) => event.preventDefault())
    window.addEventListener(APP_TAB_SHORTCUT_EVENT, tabListener)
    pressKey('3', { altKey: true, code: 'Digit3' })
    expect(tabListener).toHaveBeenCalledTimes(1)
    expect(tabListener.mock.calls[0][0].detail).toEqual({ index: 2 })
    expect(router.push).toHaveBeenCalledTimes(1)
    window.removeEventListener(APP_TAB_SHORTCUT_EVENT, tabListener)
  })

  it('/ 聚焦可见搜索框，输入框内输入时不抢字符', () => {
    const router = createRouter({ name: 'home', path: '/home' })
    mountShortcuts(router)
    const input = document.createElement('input')
    input.setAttribute('data-keyboard-search-input', '')
    input.getBoundingClientRect = () => ({ left: 0, top: 0, width: 200, height: 32, right: 200, bottom: 32 })
    document.body.appendChild(input)
    const focusSpy = vi.spyOn(input, 'focus')
    const selectSpy = vi.spyOn(input, 'select')

    const event = pressKey('/')
    expect(focusSpy).toHaveBeenCalledTimes(1)
    expect(selectSpy).toHaveBeenCalledTimes(1)
    expect(event.defaultPrevented).toBe(true)

    focusSpy.mockClear()
    const typingEvent = pressKey('/', {}, input)
    expect(focusSpy).not.toHaveBeenCalled()
    expect(typingEvent.defaultPrevented).toBe(false)
  })

  it('/ 没有搜索框时点击带 data-keyboard-search 的入口', () => {
    const router = createRouter({ name: 'home', path: '/home' })
    mountShortcuts(router)
    const trigger = document.createElement('button')
    trigger.setAttribute('data-keyboard-search', '')
    trigger.getBoundingClientRect = () => ({ left: 0, top: 0, width: 32, height: 32, right: 32, bottom: 32 })
    const clickSpy = vi.fn()
    trigger.addEventListener('click', clickSpy)
    document.body.appendChild(trigger)

    const event = pressKey('/')
    expect(clickSpy).toHaveBeenCalledTimes(1)
    expect(event.defaultPrevented).toBe(true)
  })
})
