import { onBeforeUnmount, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { dispatchAndroidBackButton } from '@/utils/platform/androidBackButton'
import { runWithRouteTransition } from '@/utils/routeTransition'
import { hasOverlays } from '@/composables/useDialogBackButton'
import { APP_TAB_SHORTCUT_EVENT, isEditableTarget } from '@/utils/keyboard/keyboardSupport'

const ROOT_ROUTE_NAMES = new Set([
  'home',
  'recharge',
  'wishlist',
  'character-leaderboard',
  'events',
  'manage'
])

const COLLECTION_TAB_STORAGE_KEY = 'goods_collection_tab_v1'

function isVisibleElement(el) {
  if (!el || el.isConnected === false) return false
  if (el.disabled || el.getAttribute?.('aria-disabled') === 'true') return false
  const style = window.getComputedStyle(el)
  if (style.display === 'none' || style.visibility === 'hidden' || style.pointerEvents === 'none') return false
  const rect = el.getBoundingClientRect?.()
  return !rect || (rect.width > 0 && rect.height > 0)
}

function findVisibleSearchInput() {
  const inputs = document.querySelectorAll('[data-keyboard-search-input], input[type="search"], input.search-input')
  for (const input of inputs) {
    if (isVisibleElement(input)) return input
  }
  return null
}

function focusSearchFromShortcut() {
  const input = findVisibleSearchInput()
  if (input) {
    input.focus()
    input.select?.()
    return true
  }

  const triggers = Array.from(document.querySelectorAll('[data-keyboard-search]'))
  const trigger = triggers.find((el) => isVisibleElement(el))
  if (!trigger) return false

  trigger.click()
  // 搜索输入框可能是点击后经 Vue 状态更新才挂载，等下一帧再聚焦
  if (typeof requestAnimationFrame === 'function') {
    requestAnimationFrame(() => {
      const nextInput = findVisibleSearchInput()
      if (!nextInput) return
      nextInput.focus()
      nextInput.select?.()
    })
  }
  return true
}

function resolvePrimaryTabPath(index) {
  if (index === 0) {
    const stored = localStorage.getItem(COLLECTION_TAB_STORAGE_KEY)
    if (stored === 'wishlist') return '/wishlist'
    if (stored === 'stats') return '/leaderboard/characters'
    return '/home'
  }
  return ['', '/events', '/recharge', '/manage'][index] || ''
}

function navigateToPrimaryTab(index, router) {
  const path = resolvePrimaryTabPath(index)
  if (!path) return
  if (router.currentRoute?.value?.path === path) return
  runWithRouteTransition(() => router.push(path), { direction: 'forward' })
}

export function navigateBack(router) {
  const currentRoute = router.currentRoute?.value
  if (ROOT_ROUTE_NAMES.has(String(currentRoute?.name || ''))) return false

  const historyState = router.options?.history?.state
  if (historyState?.back != null) {
    runWithRouteTransition(() => router.back(), { direction: 'back' })
  } else {
    runWithRouteTransition(() => router.replace('/home'), { direction: 'back' })
  }
  return true
}

/**
 * 全局键盘操作：
 * - Esc：优先关闭最上层弹层/退出选择模式；否则在非主标签页返回上一页；输入框内则失焦
 * - Alt + 1~9：切换底部主标签（实际标签数以内生效）
 * - /：聚焦当前页搜索（没有输入框时触发带 data-keyboard-search 的搜索入口）
 */
export function useKeyboardShortcuts(options = {}) {
  const router = options.router || useRouter()

  function handleKeydown(event) {
    if (event.defaultPrevented) return
    if (event.isComposing || event.keyCode === 229) return

    const key = event.key

    if (key === 'Escape') {
      if (dispatchAndroidBackButton({ source: 'keyboard' })) {
        event.preventDefault()
        return
      }
      if (isEditableTarget(event.target)) {
        if (typeof event.target?.blur === 'function') event.target.blur()
        return
      }
      if (navigateBack(router)) event.preventDefault()
      return
    }

    if (hasOverlays()) return

    if (event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey) {
      const match = /^Digit([1-9])$/.exec(event.code || '') || /^([1-9])$/.exec(key || '')
      if (match) {
        const index = Number(match[1]) - 1
        event.preventDefault()
        const notPrevented = window.dispatchEvent(new CustomEvent(APP_TAB_SHORTCUT_EVENT, {
          cancelable: true,
          detail: { index }
        }))
        if (notPrevented) navigateToPrimaryTab(index, router)
        return
      }
    }

    if (isEditableTarget(event.target)) return

    if (key === '/' && !event.ctrlKey && !event.metaKey && !event.altKey) {
      if (focusSearchFromShortcut()) event.preventDefault()
    }
  }

  onMounted(() => {
    // capture 阶段监听，弹层内部/焦点元素先拿到也能响应全局快捷键
    window.addEventListener('keydown', handleKeydown, true)
  })

  onBeforeUnmount(() => {
    window.removeEventListener('keydown', handleKeydown, true)
  })
}
