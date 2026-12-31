<template>
  <article
    ref="cardRootRef"
    class="goods-card"
    :class="[
      `goods-card--${density || 'comfortable'}`,
      { 'goods-card--transitioning': transitioning },
      { 'goods-card--selected': selected },
      { 'goods-card--pending': isPending },
      { 'goods-card--starred': item.starred },
      { 'goods-card--exited': isExited },
      { 'goods-card--motion': Boolean(motionStyle) },
      { 'goods-card--reorder-dragging': isReorderDragging }
    ]"
    :style="cardStyle"
    role="button"
    :tabindex="tabindex"
    :aria-label="item.name || ''"
    :aria-pressed="selectionMode ? selected : undefined"
    @keydown.enter.prevent="onCardKeydown"
    @keydown.space.prevent="onCardKeydown"
    @touchstart="onTouchStart"
    @touchmove="onTouchMove"
    @touchend="onTouchEnd"
    @touchcancel="onTouchCancel"
    @mousedown="onMouseDown"
    @mousemove="onMouseMove"
    @mouseup="onMouseUp"
    @mouseleave="onMouseLeave"
    @contextmenu.prevent
    @dragstart.prevent
  >
    <Transition name="sel-overlay">
      <div v-if="selectionMode" class="selection-overlay">
        <div :class="['check-icon', { 'check-icon--checked': selected }]">
          <svg v-if="selected" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <polyline points="20 6 9 17 4 12" />
          </svg>
        </div>
      </div>
    </Transition>

    <div class="cover-wrap">
      <div
        ref="coverEl"
        :class="['card-cover', { 'card-cover--with-image': item.coverImage }]"
        :data-goods-hero-id="String(item.id || '')"
        :data-cover-tone="coverToneAttr"
      >
        <LazyCachedImage
          v-if="item.coverImage"
          :src="item.coverImage"
          :alt="item.name"
          :lazy="true"
          resume-decode-validation
          :root-margin="imageRootMargin"
          fetchpriority="low"
          class="cover-img"
        />
        <span v-if="!item.coverImage" class="cover-initial">{{ coverInitial }}</span>
      </div>
      <button
        v-if="showReorderHandle"
        class="reorder-handle"
        type="button"
        :aria-label="t('home.reorder.handle')"
        draggable="false"
        @click.stop.prevent
      >
        <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M8 7h8M8 12h8M8 17h8" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
        </svg>
      </button>
      <!-- 封面角标（心愿 / 待发货 / 星标）共用 cover-badge 这一套规格，只换配色 -->
      <div
        v-if="item.isWishlist"
        :class="['cover-badge', 'wishlist-badge', { 'cover-badge--compact': density === 'compact' }]"
      >
        {{ t('goods.card.wishlist') }}
      </div>
      <div
        v-if="!item.isWishlist && isPending"
        :class="['cover-badge', 'pending-badge', { 'cover-badge--compact': density === 'compact' }]"
      >
        {{ pendingBadgeText }}
      </div>
      <!-- 排序把手也占右上角，多选排序时先让位 -->
      <div
        v-if="item.starred && !showReorderHandle"
        :class="['cover-badge', 'star-badge', { 'cover-badge--compact': density === 'compact' }]"
        :aria-label="t('search.starred')"
      >
        <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="M12 2.8l2.7 5.47 6.04.88-4.37 4.26 1.03 6.02L12 16.61l-5.4 2.82 1.03-6.02L3.26 9.15l6.04-.88L12 2.8z" />
        </svg>
      </div>
      <div v-if="qtyBadgeText" class="qty-badge">{{ qtyBadgeText }}</div>
    </div>

    <div class="card-body">
      <h3 class="card-name">{{ item.name }}</h3>

      <div
        ref="tagsScrollerRef"
        class="card-tags"
        tabindex="-1"
        :class="{ 'card-tags--hidden': !showTags, 'card-tags--dragging': tagsDragging }"
        @click.stop
        @mousedown.stop="onTagsMouseDown"
        @touchstart.stop
        @touchmove.stop
        @touchend.stop
      >
        <span class="card-chip" :class="{ 'card-chip--hidden': !showCategory }">{{ item.category }}</span>
        <span class="card-chip ip-chip" :class="{ 'card-chip--hidden': !showIp }">{{ item.ip }}</span>
        <span
          v-for="character in allCharacters"
          :key="character"
          class="card-chip char-chip"
          :class="{ 'card-chip--hidden': !showCharacters }"
        >
          {{ character }}
        </span>
        <span
          v-for="tag in allCustomTags"
          :key="tag"
          class="card-chip tag-chip"
          :class="{ 'card-chip--hidden': !showCustomTags }"
        >
          #{{ tag }}
        </span>
      </div>

      <div class="card-bottom-row">
        <span class="card-price">
          {{ priceText }}
          <span v-if="priceCNYHint" class="card-price-cny">{{ priceCNYHint }}</span>
          <span v-if="showPoints" class="card-price-points">+{{ item.points }}{{ t('goods.card.points') }}</span>
        </span>
        <span class="card-days" :class="{ 'card-days--hidden': !showHoldingDays }">{{ statusDaysText }}</span>
      </div>
    </div>
  </article>
</template>

<script setup>
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import LazyCachedImage from '@/components/image/LazyCachedImage.vue'
import { vibrate, HAPTIC_MEDIUM } from '@/utils/platform/haptics'
import { useExchangeRateStore } from '@/stores/exchangeRate'
import { CURRENCY_MAP } from '@/constants/currencies'
import {
  hasCollectStatusMatch,
  resolvePrimaryCollectStatus,
  areAllCopiesExited,
  EXITED_COLLECT_STATUSES,
  formatCollectStatusSummary,
  formatPendingStatusSummary,
  getStatusShortLabel,
  resolveQtyBadgeText
} from '@/utils/goods/status'
import { getCoverTone } from '@/utils/goods/coverTone'

const { t } = useI18n()

const props = defineProps({
  item: { type: Object, required: true },
  density: { type: String, default: '' },
  transitioning: { type: Boolean, default: false },
  selected: { type: Boolean, default: false },
  selectionMode: { type: Boolean, default: false },
  motionStyle: { type: Object, default: null },
  windowWidth: { type: Number, default: 0 },
  reorderEnabled: { type: Boolean, default: false },
  isReorderDragging: { type: Boolean, default: false },
  reorderStyle: { type: Object, default: null },
  // 网格漫游焦点：仅当前活动卡片留在 Tab 顺序中，其余由方向键进入
  tabindex: { type: [Number, String], default: 0 },
  // 当前生效的收藏状态筛选；角标份数跟随筛选显示命中份数
  statusFilter: { type: Array, default: null }
})

// Module-level low-perf detection (shared across all card instances)
const _isLowPerf = (typeof navigator !== 'undefined') && (
  /Android/i.test(navigator.userAgent || '') ||
  (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 4) ||
  (navigator.deviceMemory && navigator.deviceMemory <= 4)
)

const emit = defineEmits(['long-press', 'toggle-select', 'open-detail'])
const tagsScrollerRef = ref(null)
const coverEl = ref(null)
const cardRootRef = ref(null)

const cardStyle = computed(() => props.motionStyle || undefined)

const longPressTimer = ref(null)
const longPressTriggered = ref(false)
const touchStartX = ref(0)
const touchStartY = ref(0)
const gestureMoved = ref(false)
const tagsDragging = ref(false)
const TOUCH_TAP_THRESHOLD = 12
const MOUSE_TAP_THRESHOLD = 6
let tagsDragStartX = 0
let tagsDragStartScrollLeft = 0

function startLongPress(x, y) {
  touchStartX.value = x
  touchStartY.value = y
  longPressTriggered.value = false
  gestureMoved.value = false
  longPressTimer.value = setTimeout(() => {
    longPressTriggered.value = true
    vibrate(HAPTIC_MEDIUM)
    emit('long-press')
  }, 500)
}

function cancelLongPress() {
  if (longPressTimer.value) {
    clearTimeout(longPressTimer.value)
    longPressTimer.value = null
  }
}

function handleTap() {
  if (props.selectionMode) {
    emit('toggle-select')
  } else {
    emit('open-detail', {
      id: props.item.id,
      sourceEl: coverEl.value
    })
  }
}

function onCardKeydown(event) {
  if (event.repeat) return
  if (event.target !== event.currentTarget) return
  handleTap()
}

function onTouchStart(event) {
  const touch = event.touches[0]
  startLongPress(touch.clientX, touch.clientY)
}

function onTouchMove(event) {
  const touch = event.touches[0]
  const dx = Math.abs(touch.clientX - touchStartX.value)
  const dy = Math.abs(touch.clientY - touchStartY.value)
  if (dx > TOUCH_TAP_THRESHOLD || dy > TOUCH_TAP_THRESHOLD) {
    gestureMoved.value = true
    cancelLongPress()
  }
}

function onTouchEnd(event) {
  cancelLongPress()
  // 滚动进行中 touchend 的 cancelable=false，preventDefault 会触发 Chrome Intervention
  if (event.cancelable) event.preventDefault()
  if (longPressTriggered.value || gestureMoved.value) return
  handleTap()
}

function onTouchCancel() {
  gestureMoved.value = true
  cancelLongPress()
}

function onMouseDown(event) {
  if (event.button !== 0) return
  startLongPress(event.clientX, event.clientY)
}

function onMouseMove(event) {
  if (!longPressTimer.value) return
  const dx = Math.abs(event.clientX - touchStartX.value)
  const dy = Math.abs(event.clientY - touchStartY.value)
  if (dx > MOUSE_TAP_THRESHOLD || dy > MOUSE_TAP_THRESHOLD) {
    gestureMoved.value = true
    cancelLongPress()
  }
}

function onMouseUp(event) {
  if (event.button !== 0) return
  cancelLongPress()
  if (!longPressTriggered.value && !gestureMoved.value) handleTap()
}

function onMouseLeave() {
  if (!longPressTimer.value && !longPressTriggered.value) return
  gestureMoved.value = true
  cancelLongPress()
}

function onTagsMouseDown(event) {
  if (event.button !== 0) return
  const scroller = tagsScrollerRef.value
  if (!scroller) return

  tagsDragging.value = true
  tagsDragStartX = event.clientX
  tagsDragStartScrollLeft = scroller.scrollLeft
  cancelLongPress()
  gestureMoved.value = true

  window.addEventListener('mousemove', onTagsMouseMove)
  window.addEventListener('mouseup', onTagsMouseUp)
}

function onTagsMouseMove(event) {
  const scroller = tagsScrollerRef.value
  if (!tagsDragging.value || !scroller) return

  const deltaX = event.clientX - tagsDragStartX
  scroller.scrollLeft = tagsDragStartScrollLeft - deltaX
}

function onTagsMouseUp() {
  tagsDragging.value = false
  window.removeEventListener('mousemove', onTagsMouseMove)
  window.removeEventListener('mouseup', onTagsMouseUp)
}

const coverTone = computed(() => getCoverTone(props.item.category))

const coverToneAttr = computed(() => (props.item.coverImage ? null : coverTone.value))

const coverInitial = computed(() => (props.item.name ?? '?').trim().charAt(0).toUpperCase() || '?')

// 优先使用 store 预计算的字段，避免虚拟窗口切换时每张卡重新计算
const unitHoldingDaysList = computed(() => props.item._unitHoldingDaysList ?? [])
const hasUnitHoldingDays = computed(() => props.item._hasUnitHoldingDays ?? false)
const holdingDays = computed(() => props.item._holdingDays ?? null)
const pendingDays = computed(() => props.item._pendingDays ?? null)

const pendingBadgeText = computed(() => formatPendingStatusSummary(props.item))
const showReorderHandle = computed(() => props.selectionMode && props.reorderEnabled)
const isPending = computed(() => props.item._isPending ?? (!props.item.isWishlist && hasCollectStatusMatch(props.item, ['待发货', '待补款', '待补邮'])))
const isExited = computed(() => props.item._isExited ?? areAllCopiesExited(props.item))

// 份数角标：无状态筛选时显示总份数；命中状态筛选时显示命中份数，只有 1 份命中不显示
const qtyBadgeText = computed(() => resolveQtyBadgeText(props.item, props.statusFilter))

const statusDaysText = computed(() => {
  if (props.item.isWishlist) return ''

  // Multi-copy per-unit holding days
  if (hasUnitHoldingDays.value) {
    const list = unitHoldingDaysList.value
    const daysList = list.map((e) => e.days)
    const minDays = Math.min(...daysList)
    const maxDays = Math.max(...daysList)
    const daysUnit = t('common.daysUnit')
    const daysStr = minDays === maxDays ? `${minDays} ${daysUnit}` : `${minDays}~${maxDays} ${daysUnit}`

    // 含在途件(待发货/待补款/待补邮)时按状态显示「待发 x 天」
    if (list.some((e) => e.pending)) {
      const statusSet = new Set(list.map((e) => e.status))
      if (statusSet.size === 1) return `${getStatusShortLabel(list[0].status)} ${daysStr}`
      return `${formatCollectStatusSummary(props.item, { compact: true })} · ${daysStr}`
    }

    // 已出/已赠出/丢失的件不再持有，不并入「持有」区间（避免「持有 0~273 天」里的 0 来自已出件）
    const heldList = list.filter((e) => !EXITED_COLLECT_STATUSES.has(e.status))
    if (heldList.length > 0) {
      const heldDays = heldList.map((e) => e.days)
      const heldMin = Math.min(...heldDays)
      const heldMax = Math.max(...heldDays)
      const heldStr = heldMin === heldMax ? `${heldMin} ${daysUnit}` : `${heldMin}~${heldMax} ${daysUnit}`
      return `${t('goods.card.holding')} ${heldStr}`
    }

    // 全部件都已出/已赠出/丢失：改用状态摘要替代「持有」，保留持有过的天数
    const allExitedStatusSet = new Set(list.map((e) => e.status))
    if (allExitedStatusSet.size === 1) return `${getStatusShortLabel(list[0].status)} ${daysStr}`
    return `${formatCollectStatusSummary(props.item, { compact: true })} · ${daysStr}`
  }

  const days = holdingDays.value
  if (days !== null) {
    // 已出/已赠出/丢失：不再持有，改用状态标签 + 持有过的天数
    if (isExited.value) {
      const primary = props.item._primaryStatus ?? resolvePrimaryCollectStatus(props.item)
      return `${getStatusShortLabel(primary)} ${days} ${t('common.daysUnit')}`
    }
    return `${t('goods.card.holding')} ${days} ${t('common.daysUnit')}`
  }

  // 在途未入手：不算持有，但显示进入在途状态至今的天数
  const pending = pendingDays.value
  if (pending !== null) {
    const primary = props.item._primaryStatus ?? resolvePrimaryCollectStatus(props.item)
    return `${getStatusShortLabel(primary)} ${pending} ${t('common.daysUnit')}`
  }

  return ''
})

const showCategory = computed(() => props.density !== 'compact' && !!props.item.category)
const showIp = computed(() => props.density !== 'compact' && !!props.item.ip)
const allCharacters = computed(() => props.item.characters || [])
const allCustomTags = computed(() => props.item.tags || [])
// 舒适模式始终显示；标准模式在平板上也显示角色
const showCharacters = computed(() => {
  if (!allCharacters.value.length) return false
  if (props.density === 'comfortable') return true
  if (props.density === 'standard' && isTablet.value) return true
  return false
})
const showCustomTags = computed(() => props.density === 'comfortable' && allCustomTags.value.length > 0)
const showTags = computed(() => showCategory.value || showIp.value || showCharacters.value || showCustomTags.value)
// 使用父组件传入的 windowWidth prop，避免每个卡片独立维护 resize 监听器
const isTablet = computed(() => props.windowWidth >= 900)
// 自适应 root-margin：低性能设备用更小的预加载距离，减少滚动时唤醒图片数量
const imageRootMargin = computed(() => _isLowPerf ? '120px 0px' : (isTablet.value ? '360px 0px' : '240px 0px'))
const showHoldingDays = computed(() => !props.item.isWishlist && props.density !== 'compact' && (holdingDays.value !== null || pendingDays.value !== null || hasUnitHoldingDays.value))
const showPoints = computed(() => !props.item.isWishlist && props.item.points && (props.density === 'comfortable' || isTablet.value))
const unitActualPriceText = computed(() => {
  const quantity = Math.max(1, Number(props.item.quantity) || 1)
  if (quantity < 2 || props.item.isWishlist) return ''

  const sym = CURRENCY_MAP[props.item.actualPriceCurrency]?.symbol || '¥'
  const list = Array.isArray(props.item.unitActualPriceList) ? props.item.unitActualPriceList : []
  const normalized = list
    .map((value) => {
      const numeric = Number.parseFloat(String(value || '').trim())
      if (!Number.isFinite(numeric) || numeric < 0) return ''
      return `${sym}${Math.round(numeric * 100) / 100}`
    })
    .filter(Boolean)

  if (normalized.length < 2) return ''
  return normalized.join(' / ')
})

function hasPriceValue(value) {
  return value !== '' && value != null
}

const round2 = (n) => Math.round(n * 100) / 100
const exchangeRate = useExchangeRateStore()
const itemCurrencySymbol = computed(() => CURRENCY_MAP[props.item.currency]?.symbol || '¥')
const actualPriceCurrencySymbol = computed(() => CURRENCY_MAP[props.item.actualPriceCurrency]?.symbol || '¥')

const priceText = computed(() => {
  const sym = itemCurrencySymbol.value
  const apSym = actualPriceCurrencySymbol.value
  const showAtHandPrefix = props.density !== 'standard' && (
    unitActualPriceText.value ||
    (props.item.actualPrice !== '' && props.item.actualPrice != null) ||
    (Number(props.item.shippingFee) || 0) > 0
  )

  if (props.item.isWishlist) {
    return hasPriceValue(props.item.price) ? `目标 ${sym}${props.item.price}` : t('common.wishlist')
  }

  const quantity = Math.max(1, Number(props.item.quantity) || 1)
  const shipping = Number(props.item.shippingFee) || 0
  const toPrefix = showAtHandPrefix ? t('goods.card.toPrefix') : ''

  if (unitActualPriceText.value) {
    const list = Array.isArray(props.item.unitActualPriceList) ? props.item.unitActualPriceList : []
    const total = round2(list.reduce((sum, value) => sum + (Number.parseFloat(String(value || '').trim()) || 0), 0) + shipping)
    return `${toPrefix}${apSym}${total}`
  }

  if (props.item.actualPrice !== '' && props.item.actualPrice != null) {
    const base = Number(props.item.actualPrice) || 0
    const total = round2(base + shipping)
    return `${toPrefix}${apSym}${total}`
  }

  if (hasPriceValue(props.item.price)) {
    const base = Number(props.item.price) || 0
    const total = round2((base * quantity) + shipping)
    return `${toPrefix}${sym}${total}`
  }

  return `${sym}—`
})

const priceCNYHint = computed(() => {
  const useActual = props.item.actualPrice !== '' && props.item.actualPrice != null
  const quantity = Math.max(1, Number(props.item.quantity) || 1)
  const shipping = Number(props.item.shippingFee) || 0
  const base = useActual
    ? (Number(props.item.actualPrice) || 0)
    : (hasPriceValue(props.item.price) ? Number(props.item.price) || 0 : 0)
  const rawPrice = unitActualPriceText.value
    ? round2((Array.isArray(props.item.unitActualPriceList) ? props.item.unitActualPriceList.reduce((sum, value) => sum + (Number.parseFloat(String(value || '').trim()) || 0), 0) : 0) + shipping)
    : round2(useActual ? base + shipping : (base * quantity) + shipping)
  const currency = useActual ? (props.item.actualPriceCurrency || 'CNY') : (props.item.currency || 'CNY')
  if (currency === 'CNY') return ''
  if (!Number.isFinite(rawPrice) || rawPrice <= 0) return ''
  const cny = exchangeRate.convertToCNY(rawPrice, currency)
  if (!cny || cny <= 0) return ''
  return `≈ ¥${cny.toFixed(2)}`
})


</script>

<style scoped>
.goods-card {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 12px;
  height: 100%;
  padding: 10px;
  border-radius: var(--radius-card);
  background: var(--app-surface);
  box-shadow: var(--app-shadow, 0 8px 24px rgba(0, 0, 0, 0.06));
  cursor: pointer;
  user-select: none;
  -webkit-touch-callout: none;
  contain: paint;
  isolation: isolate;
}

.goods-card:focus-visible {
  outline: 2px solid var(--app-focus-ring);
  outline-offset: -2px;
}

.goods-card--motion {
  will-change: transform, opacity;
}

.goods-card--transitioning {
  transition: none;
}

.goods-card--transitioning .card-tags,
.goods-card--transitioning .card-chip,
.goods-card--transitioning .card-days,
.goods-card--transitioning .check-icon,
.goods-card--transitioning .selection-overlay {
  transition: none !important;
  animation: none !important;
}

.goods-card:active {
  transform: scale(var(--press-scale-card));
}

@media (hover: hover) {
  .goods-card:hover {
    transform: none;
    box-shadow: var(--app-shadow);
  }
}

.cover-wrap {
  position: relative;
  width: 100%;
}

.reorder-handle {
  position: absolute;
  top: 6px;
  right: 6px;
  z-index: 4;
  width: 28px;
  height: 28px;
  border: none;
  border-radius: var(--radius-tiny);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: rgba(20, 20, 22, 0.72);
  color: #fff;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.22);
  cursor: grab;
  touch-action: none;
  user-select: none;
  -webkit-user-select: none;
}

.reorder-handle svg {
  width: 16px;
  height: 16px;
  pointer-events: none;
}

.goods-card--compact .reorder-handle {
  top: 4px;
  right: 4px;
  width: 24px;
  height: 24px;
  border-radius: var(--radius-tiny);
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.2);
}

.goods-card--compact .reorder-handle svg {
  width: 14px;
  height: 14px;
}

.reorder-handle svg {
  width: 18px;
  height: 18px;
  pointer-events: none;
}

.reorder-handle:active {
  cursor: grabbing;
  background: rgba(20, 20, 22, 0.88);
}

.goods-card--reorder-dragging {
  z-index: 40 !important;
  transition: none !important;
  box-shadow: var(--app-shadow, 0 12px 28px rgba(0, 0, 0, 0.2));
  cursor: grabbing;
}

/* 拖拽中压住 :active 的 scale，避免和跟手 transform 打架 */
.goods-card--reorder-dragging:active {
  transform: none;
}

.goods-card[style*="translate"] {
  will-change: transform;
}

/* 封面角标基础规格：心愿 / 待发货 / 星标共用，定位与尺寸只在这里改 */
.cover-badge {
  position: absolute;
  top: 7px;
  z-index: 2;
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 4px 8px;
  border-radius: var(--radius-pill);
  color: #fff;
  font-size: var(--font-caption);
  font-weight: 700;
  line-height: 1.3;
  letter-spacing: 0.02em;
  white-space: nowrap;
  box-shadow: 0 6px 14px rgba(0, 0, 0, 0.16);
  pointer-events: none;
}

.cover-badge--compact {
  top: -6px;
  padding: 2px 7px;
  font-size: var(--font-micro);
  line-height: 1.2;
  box-shadow: 0 4px 10px rgba(0, 0, 0, 0.12);
}

.wishlist-badge {
  left: 7px;
  background: rgba(211, 61, 87, 0.92);
  box-shadow: 0 6px 14px rgba(211, 61, 87, 0.2);
}

.wishlist-badge.cover-badge--compact {
  left: -6px;
  background: rgba(211, 61, 87, 0.86);
  box-shadow: 0 4px 10px rgba(211, 61, 87, 0.16);
}

.pending-badge {
  left: 7px;
  background: var(--app-pending-bg);
  box-shadow: 0 6px 14px var(--app-pending-shadow);
}

.pending-badge.cover-badge--compact {
  left: -6px;
}

/* 星标角标：与心愿 / 待发货同高度的金底圆，只放一颗星；落在右上角。
   金色写死而不走 --app-* 变量，避免被主题的变量表重定义成主题色 */
.star-badge {
  right: 7px;
  justify-content: center;
  width: 22px;
  padding: 0;
  background: rgba(200, 130, 15, 0.94);
  box-shadow: 0 6px 14px rgba(200, 130, 15, 0.22);
}

.star-badge.cover-badge--compact {
  right: -6px;
  width: 16px;
  padding: 0;
}

.star-badge svg {
  width: 12px;
  height: 12px;
  flex-shrink: 0;
}

.star-badge.cover-badge--compact svg {
  width: 10px;
  height: 10px;
}

html.theme-dark .star-badge {
  background: rgba(232, 160, 40, 0.9);
  box-shadow: 0 6px 14px rgba(232, 160, 40, 0.26);
}

.qty-badge {
  position: absolute;
  bottom: 7px;
  right: 7px;
  background: rgba(20, 20, 22, 0.7);
  color: #fff;
  font-size: var(--font-caption);
  font-weight: 600;
  border-radius: var(--radius-tiny);
  padding: 2px 6px;
  line-height: 1.4;
  pointer-events: none;
  z-index: 2;
  letter-spacing: 0.02em;
}

.card-cover {
  width: 100%;
  aspect-ratio: 1 / 1;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  padding: 10px;
  border-radius: var(--radius-card);
  border: 1px solid color-mix(in srgb, var(--app-glass-border, rgba(0,0,0,0.06)) 78%, rgba(0,0,0,0.04));
  background: color-mix(in srgb, var(--app-surface-soft, #eeeff2) 92%, var(--app-surface, #ffffff));
  background-size: cover;
  background-position: center;
}

.card-cover[data-cover-tone] {
  background: var(--cover-tone);
}

.card-cover--with-image {
  padding: 0;
}

.cover-img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: center;
  border-radius: inherit;
  backface-visibility: hidden;
  /* removed transform: translateZ(0) — compositor promotes automatically */
}

.cover-initial {
  color: var(--cover-tone-text);
  font-size: 44px;
  font-weight: 700;
  line-height: 1;
  letter-spacing: -0.05em;
  user-select: none;
}

.card-body {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}

.card-name {
  display: -webkit-box;
  overflow: hidden;
  color: var(--app-text);
  font-size: var(--font-title);
  font-weight: 600;
  line-height: 1.35;
  letter-spacing: -0.03em;
  line-clamp: 2;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
}

.card-tags {
  display: flex;
  gap: 6px;
  max-height: 28px;
  flex-wrap: nowrap;
  overflow-x: auto;
  overflow-y: hidden;
  opacity: 1;
  transform: translateY(0);
  scrollbar-width: none;
  -webkit-overflow-scrolling: touch;
  touch-action: auto;
  cursor: grab;
}

.card-tags--hidden {
  min-height: 0;
  max-height: 0;
  opacity: 0;
  transform: translateY(-4px);
}

.card-tags::-webkit-scrollbar {
  display: none;
}

.card-tags--dragging {
  cursor: grabbing;
}

.card-chip {
  display: inline-flex;
  align-items: center;
  flex: 0 0 auto;
  padding: 2px 8px;
  border-radius: var(--radius-pill);
  background: rgba(0, 0, 0, 0.06);
  color: #3a3a3c;
  font-size: var(--font-caption);
  font-weight: 500;
  white-space: nowrap;
  opacity: 1;
  transform: scale(1);
}

.card-chip--hidden {
  max-width: 0;
  padding: 0;
  opacity: 0;
  transform: scale(0.94);
}

.card-chip.ip-chip {
  background: rgba(28, 53, 88, 0.1);
  color: #1c3558;
}

.card-chip.char-chip {
  background: rgba(20, 20, 22, 0.08);
  color: #141416;
}

.card-chip.tag-chip {
  background: rgba(75, 49, 93, 0.12);
  color: #5b3578;
}

.card-bottom-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  min-height: 18px;
  margin-top: auto;
  overflow: hidden;
  flex-wrap: nowrap;
}

.card-price {
  flex-shrink: 0;
  color: #8e8e93;
  font-size: var(--font-body-lg);
  font-weight: 500;
  letter-spacing: 0;
  line-height: 1.2;
}

.card-price-cny {
  color: var(--app-text-tertiary);
  font-size: var(--font-caption);
  font-weight: 400;
}

.card-price-points {
  margin-left: 4px;
  font-size: var(--font-body-lg);
  font-weight: 500;
  color: #8e8e93;
}

.card-days {
  overflow: hidden;
  color: #b0b0bc;
  font-size: var(--font-caption);
  line-height: 1.2;
  text-overflow: ellipsis;
  white-space: nowrap;
  max-width: 84px;
  opacity: 1;
  transform: translateX(0);
  transition:
    max-width 0.24s cubic-bezier(0.22, 1, 0.36, 1),
    opacity 0.18s ease,
    transform 0.24s cubic-bezier(0.22, 1, 0.36, 1);
}

.card-days--hidden {
  max-width: 0;
  opacity: 0;
  transform: translateX(6px);
}

.goods-card--compact .card-body {
  gap: 4px;
}

.goods-card--standard {
  gap: 10px;
}

.goods-card--standard .card-cover {
  padding: 4px;
}

.goods-card--standard .card-cover--with-image {
  padding: 0;
}

.goods-card--standard .card-body {
  gap: 4px;
}

.goods-card--standard .card-tags {
  margin-top: auto;
  min-height: 28px;
  align-items: center;
}

.goods-card--standard .card-name {
  font-size: var(--font-subtitle);
  line-height: 1.3;
  min-height: 2.6em;
}

.goods-card--comfortable {
  gap: 10px;
}

.goods-card--comfortable .card-cover {
  padding: 4px;
}

.goods-card--comfortable .card-cover--with-image {
  padding: 0;
}

.goods-card--comfortable .card-body {
  gap: 4px;
}

.goods-card--comfortable .card-tags {
  margin-top: auto;
  min-height: 28px;
  align-items: center;
}

.goods-card--comfortable .card-name {
  font-size: var(--font-subtitle);
  line-height: 1.3;
  min-height: 2.6em;
}

.goods-card--compact .card-bottom-row {
  margin-top: auto;
}

.goods-card--compact .card-cover {
  padding: 0;
}

.goods-card--compact .card-name {
  min-height: 2.7em; /* 保证一行时高度也占两行，严格对齐价格栏 */
}

.selection-overlay {
  position: absolute;
  top: 8px;
  left: 8px;
  z-index: 3;
  pointer-events: none;
}

.check-icon {
  width: 20px;
  height: 20px;
  border-radius: 50%;
  border: 1.5px solid rgba(255, 255, 255, 0.82);
  background: rgba(255, 255, 255, 0.12);
  display: flex;
  align-items: center;
  justify-content: center;
  transition: background 0.18s ease, border-color 0.18s ease;
  flex-shrink: 0;
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.12);
}

.check-icon--checked {
  background: #141416;
  border-color: #141416;
}

.check-icon svg {
  width: 11px;
  height: 11px;
  stroke: #fff;
  stroke-width: 2.5;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.goods-card--selected {
  /* Replaced filter: brightness(0.88) with overlay for GPU perf */
}

.goods-card--selected::after {
  content: '';
  position: absolute;
  inset: 0;
  border-radius: inherit;
  background: rgba(0, 0, 0, 0.12);
  pointer-events: none;
  z-index: 1;
}

.goods-card--exited {
  opacity: 0.5;
}

/* Removed .goods-card--exited .card-cover { filter: grayscale(0.6); }
   Opacity on the card already conveys exited state */

.goods-card--pending {
  border-left: 3px solid var(--app-pending-border);
}

/* 星标金边：与待发货的左侧蓝条对称，落在右侧；同样写死，不跟主题色 */
.goods-card--starred {
  border-right: 3px solid rgba(200, 130, 15, 0.7);
}

html.theme-dark .goods-card--starred {
  border-right-color: rgba(232, 160, 40, 0.6);
}

.sel-overlay-enter-active,
.sel-overlay-leave-active {
  transition: opacity 0.18s ease;
}

.sel-overlay-enter-from,
.sel-overlay-leave-to {
  opacity: 0;
}

@media (min-width: 900px) {
  .goods-card {
    box-shadow: 0 4px 12px rgba(0, 0, 0, 0.04);
  }
}

:global(html.theme-dark .goods-card .card-chip) {
    border: none !important;
    background: rgba(255, 255, 255, 0.08) !important;
    color: #ffffff !important;
    font-weight: 600 !important;
    box-shadow: none !important;
  }

:global(html.theme-dark .goods-card .card-chip.char-chip) {
    background: rgba(93, 226, 160, 0.08) !important;
    color: #5de2a0 !important;
  }

:global(html.theme-dark .goods-card .card-chip.ip-chip) {
    background: rgba(74, 122, 236, 0.12) !important;
    color: #8ab4f8 !important;
  }

:global(html.theme-dark .goods-card .card-chip.tag-chip) {
    background: rgba(201, 148, 255, 0.14) !important;
    color: #f1dcff !important;
  }

html.theme-dark .card-cover {
    border-color: color-mix(in srgb, var(--app-glass-border) 88%, transparent);
  }

html.theme-dark .check-icon--checked {
    background: #f5f5f7;
    border-color: #f5f5f7;
  }

html.theme-dark .check-icon--checked svg {
    stroke: #141416;
  }
</style>
