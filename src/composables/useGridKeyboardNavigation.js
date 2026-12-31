import {
  focusGridTarget,
  isEditableTarget,
  isGridNavigationKey,
  resolveGridNavigationTarget
} from '@/utils/keyboard/keyboardSupport'

/**
 * 网格卡片方向键导航（左右/上下/Home/End）。
 * 容器内每张卡片需带相同选择器标记（默认 [data-goods-id]）且自身可聚焦。
 *
 * @param {import('vue').Ref<HTMLElement|null>} containerRef
 * @param {Object} [options]
 * @param {string} [options.selector]
 */
export function useGridKeyboardNavigation(containerRef, options = {}) {
  const selector = options.selector || '[data-goods-id]'

  function handleKeydown(event) {
    if (event.defaultPrevented) return
    if (event.altKey || event.ctrlKey || event.metaKey) return
    if (!isGridNavigationKey(event.key)) return
    if (isEditableTarget(event.target)) return

    const container = containerRef.value
    if (!container) return
    const target = event.target
    const currentCard = target?.closest?.(selector)
    if (!currentCard || currentCard !== target || !container.contains(currentCard)) return

    const cards = Array.from(container.querySelectorAll(selector))
      .filter((el) => {
        if (el.getAttribute('aria-hidden') === 'true') return false
        const rect = el.getBoundingClientRect?.()
        return !rect || (rect.width > 0 && rect.height > 0)
      })
    if (cards.length <= 1) return

    const nextCard = resolveGridNavigationTarget(cards, currentCard, event.key)
    if (!nextCard) return
    event.preventDefault()
    event.stopPropagation()
    focusGridTarget(nextCard)
  }

  return { handleKeydown }
}
