export const APP_TAB_SHORTCUT_EVENT = 'goods-app:tab-shortcut'

const NON_TEXT_INPUT_TYPES = new Set([
  'button',
  'checkbox',
  'color',
  'file',
  'hidden',
  'image',
  'radio',
  'range',
  'reset',
  'submit'
])

const GRID_NAV_KEYS = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'])

/**
 * 判断事件目标是否正在接收文本输入（输入框/文本域/下拉框/contenteditable）。
 * 快捷键处理遇到这类目标时必须放行，避免抢走用户的字符输入。
 */
export function isEditableTarget(target) {
  if (!target || typeof target !== 'object') return false
  if (target.isContentEditable) return true
  if (typeof target.closest === 'function') {
    const editable = target.closest('[contenteditable=""], [contenteditable="true"], [contenteditable="plaintext-only"]')
    if (editable) return true
  }

  const tagName = String(target.tagName || '').toUpperCase()
  if (tagName === 'TEXTAREA' || tagName === 'SELECT') return true
  if (tagName === 'INPUT') {
    const type = String(target.getAttribute?.('type') || target.type || 'text').toLowerCase()
    return !NON_TEXT_INPUT_TYPES.has(type)
  }
  return false
}

export function isGridNavigationKey(key) {
  return GRID_NAV_KEYS.has(key)
}

function getCenter(rect) {
  return {
    x: rect.left + rect.width / 2,
    y: rect.top + rect.height / 2
  }
}

/**
 * 根据当前卡片与方向键，计算网格中下一张应获得焦点的卡片。
 * - 左右键按 DOM 顺序移动（与网格阅读顺序一致，支持跨行）
 * - 上下键按几何位置找相邻行里水平距离最近的卡片
 * - Home/End 跳到首尾
 */
export function resolveGridNavigationTarget(cards, currentEl, key) {
  if (!Array.isArray(cards) || cards.length === 0 || !currentEl) return null
  const currentIndex = cards.indexOf(currentEl)
  if (currentIndex === -1) return null

  if (key === 'Home') return cards[0] === currentEl ? null : cards[0]
  if (key === 'End') return cards[cards.length - 1] === currentEl ? null : cards[cards.length - 1]

  if (key === 'ArrowLeft') {
    return currentIndex > 0 ? cards[currentIndex - 1] : null
  }
  if (key === 'ArrowRight') {
    return currentIndex < cards.length - 1 ? cards[currentIndex + 1] : null
  }

  if (key !== 'ArrowUp' && key !== 'ArrowDown') return null
  if (typeof currentEl.getBoundingClientRect !== 'function') return null

  const currentRect = currentEl.getBoundingClientRect()
  if (!currentRect.width || !currentRect.height) return null
  const currentCenter = getCenter(currentRect)
  const isUp = key === 'ArrowUp'

  let best = null
  let bestScore = Infinity
  for (const candidate of cards) {
    if (!candidate || candidate === currentEl || typeof candidate.getBoundingClientRect !== 'function') continue
    const rect = candidate.getBoundingClientRect()
    if (!rect.width || !rect.height) continue
    const center = getCenter(rect)
    const dy = center.y - currentCenter.y
    if (isUp ? dy >= -1 : dy <= 1) continue
    const dx = Math.abs(center.x - currentCenter.x)
    // 先取最近的一行，再取该行里水平距离最近的卡片
    const score = Math.round(Math.abs(dy)) * 1000 + dx
    if (score < bestScore) {
      bestScore = score
      best = candidate
    }
  }
  return best
}

export function focusGridTarget(el) {
  if (!el) return
  if (typeof el.focus === 'function') {
    el.focus({ preventScroll: true })
  }
  if (typeof el.scrollIntoView === 'function') {
    el.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }
}
