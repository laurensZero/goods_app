<template>
  <article
    class="event-card"
    :class="{ 'event-card--selected': selected }"
    :data-event-id="String(event.id || '')"
    role="button"
    tabindex="0"
    :aria-label="event.name || t('events.card.unnamed')"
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

    <div
      ref="coverMediaRef"
      class="event-card__media"
      :class="{ 'event-card__media--empty': !event.coverImage, 'event-card__media--hero-hidden': heroHidden }"
      :data-event-hero-id="String(event.id || '')"
      :style="coverMediaStyle"
    >
      <LazyCachedImage
        v-if="event.coverImage"
        :src="event.coverImage"
        :alt="event.name || t('events.card.cover')"
        resume-decode-validation
        :image-attrs="{ class: 'event-card__image' }"
      />
      <div v-else class="event-card__placeholder">
        <span>{{ event.name?.trim()?.charAt(0) || t('goods.heroFallbackEvent') }}</span>
      </div>

      <span
        v-if="ratingScore"
        class="event-card__rating-badge"
        role="img"
        :aria-label="t('events.rating.cardScoreAria', { score: ratingScore })"
      >
        <span aria-hidden="true">★</span>
        {{ ratingScore }}
      </span>

    </div>

    <div class="event-card__content">
      <h3 class="event-card__title">{{ event.name || t('events.card.unnamed') }}</h3>

      <div
        ref="tagsScrollerRef"
        class="event-card__tags-scroll"
        :class="{ 'event-card__tags-scroll--dragging': tagsDragging }"
        @click.stop
        @mousedown.stop="onTagsMouseDown"
        @touchstart.stop
        @touchmove.stop
        @touchend.stop
      >
        <span class="event-card__tag-pill" :class="typeChipClass">{{ typeLabel }}</span>
        <span class="event-card__tag-pill">{{ dateDisplay || t('events.card.pendingTime') }}</span>
        <span v-if="event.location" class="event-card__tag-pill">{{ event.location }}</span>
        <span v-if="event.linkedGoodsIds?.length" class="event-card__tag-pill">{{ event.linkedGoodsIds.length }}{{ t('common.itemsLinkedUnit') }}</span>
        <span v-if="event.bilibiliUploaders?.length" class="event-card__tag-pill">{{ t('events.card.uploaders', { count: event.bilibiliUploaders.length }) }}</span>
        <span v-if="showsTracks && event.tracks?.length" class="event-card__tag-pill">{{ event.tracks.length }}{{ t('common.tracksUnit') }}</span>
        <span v-for="tag in event.tags" :key="tag" class="event-card__tag-pill">{{ tag }}</span>
        <span v-if="event.photos?.length" class="event-card__tag-pill">{{ event.photos.length }}{{ t('common.photosUnit') }}</span>
      </div>
      
      <div class="event-card__bottom">
        <span v-if="event.ticketPrice" class="event-card__price">¥{{ event.ticketPrice }}</span>
      </div>
    </div>
  </article>
</template>

<script setup>
import { computed, onBeforeUnmount, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import LazyCachedImage from '@/components/image/LazyCachedImage.vue'
import { vibrate, HAPTIC_MEDIUM } from '@/utils/platform/haptics'
import { getEventTypeChipClass, resolveEventTypeLabel, typeShowsTracks } from '@/constants/eventTypes'
import { formatEventDateDisplay } from '@/utils/events/eventDates'
import { computeEventRatingSummary } from '@/utils/events/rating'
import { usePresetsStore } from '@/stores/presets'

const { t } = useI18n()
const presets = usePresetsStore()

const props = defineProps({
  event: { type: Object, required: true },
  selected: { type: Boolean, default: false },
  selectionMode: { type: Boolean, default: false },
  heroHidden: { type: Boolean, default: false },
  showRatingBadge: { type: Boolean, default: false }
})

const emit = defineEmits(['long-press', 'toggle-select', 'open-detail'])

const tagsScrollerRef = ref(null)
const coverMediaRef = ref(null)
const longPressTimer = ref(null)
const longPressTriggered = ref(false)
const startX = ref(0)
const startY = ref(0)
const gestureMoved = ref(false)
const tagsDragging = ref(false)
const TOUCH_TAP_THRESHOLD = 12
const MOUSE_TAP_THRESHOLD = 6
let tagsDragStartX = 0
let tagsDragStartScrollLeft = 0

const coverMediaStyle = computed(() => ({}))

const typeLabel = computed(() => resolveEventTypeLabel(props.event.type, t))
const typeChipClass = computed(() => getEventTypeChipClass(props.event.type))
const showsTracks = computed(() => typeShowsTracks(props.event.type, presets.eventTypes))
const ratingScore = computed(() => {
  if (!props.showRatingBadge) return ''
  const summary = computeEventRatingSummary(props.event.rating, props.event.type)
  return summary.complete && summary.composite != null ? summary.composite.toFixed(1) : ''
})
const dateDisplay = computed(() => formatEventDateDisplay(props.event, {
  daysUnit: t('events.dateSheet.daysUnit')
}))

function startLongPress(x, y) {
  startX.value = x
  startY.value = y
  longPressTriggered.value = false
  gestureMoved.value = false
  longPressTimer.value = window.setTimeout(() => {
    longPressTriggered.value = true
    vibrate(HAPTIC_MEDIUM)
    emit('long-press', props.event.id)
  }, 500)
}

function cancelLongPress() {
  if (!longPressTimer.value) return
  window.clearTimeout(longPressTimer.value)
  longPressTimer.value = null
}

function handleTap() {
  if (props.selectionMode) {
    emit('toggle-select', props.event.id)
    return
  }
  emit('open-detail', {
    id: props.event.id,
    sourceEl: coverMediaRef.value
  })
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
  const dx = Math.abs(touch.clientX - startX.value)
  const dy = Math.abs(touch.clientY - startY.value)
  if (dx > TOUCH_TAP_THRESHOLD || dy > TOUCH_TAP_THRESHOLD) {
    gestureMoved.value = true
    cancelLongPress()
  }
}

function onTouchEnd(event) {
  cancelLongPress()
  event.preventDefault()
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
  const dx = Math.abs(event.clientX - startX.value)
  const dy = Math.abs(event.clientY - startY.value)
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

onBeforeUnmount(() => {
  window.removeEventListener('mousemove', onTagsMouseMove)
  window.removeEventListener('mouseup', onTagsMouseUp)
})
</script>

<style scoped>
.event-card {
  position: relative;
  display: flex;
  flex-direction: column;
  min-width: 0;
  border-radius: var(--radius-large);
  background: var(--app-surface);
  color: var(--app-text);
  text-decoration: none;
  box-shadow: var(--app-shadow);
  overflow: hidden;
  transition: transform 0.16s ease, box-shadow 0.16s ease;
  cursor: pointer;
  user-select: none;
}

.event-card:focus-visible {
  outline: 2px solid var(--app-focus-ring);
  outline-offset: -2px;
}

.event-card:active {
  transform: scale(var(--press-scale-card));
}

.event-card--selected {
  box-shadow:
    0 0 0 2px color-mix(in srgb, var(--app-chip-accent-text) 72%, white),
    var(--app-shadow);
}

.selection-overlay {
  position: absolute;
  inset: 0;
  z-index: 3;
  pointer-events: none;
}

.check-icon {
  position: absolute;
  top: 12px;
  left: 12px;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.82);
  border: 1px solid rgba(255, 255, 255, 0.9);
  box-shadow: 0 4px 10px rgba(20, 20, 22, 0.12);
}

.check-icon--checked {
  background: #141416;
  border-color: #141416;
  color: #fff;
}

.check-icon svg {
  width: 14px;
  height: 14px;
  stroke: currentColor;
  stroke-width: 2.4;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.sel-overlay-enter-active,
.sel-overlay-leave-active {
  transition: opacity 0.18s ease;
}

.sel-overlay-enter-from,
.sel-overlay-leave-to {
  opacity: 0;
}

.event-card__media {
  position: relative;
  aspect-ratio: 4 / 4.6;
  background: linear-gradient(180deg, #2a2d35, #1d2028);
  overflow: hidden;
  border-radius: var(--radius-card);
  transform: translateZ(0);
  backface-visibility: hidden;
}

.event-card__media--empty {
  background: linear-gradient(180deg, #2c2f38, #242731);
}

.event-card__media--hero-hidden {
  opacity: 0;
}

.event-card__rating-badge {
  position: absolute;
  top: 10px;
  right: 10px;
  z-index: 2;
  display: inline-flex;
  align-items: center;
  gap: 3px;
  min-height: 26px;
  padding: 4px 8px;
  border: 1px solid rgba(255, 255, 255, 0.22);
  border-radius: var(--radius-pill);
  background: rgba(20, 20, 22, 0.76);
  box-shadow: 0 5px 14px rgba(20, 20, 22, 0.2);
  color: #fff;
  font-size: var(--font-caption);
  font-weight: 700;
  line-height: 1;
  white-space: nowrap;
  backdrop-filter: blur(10px);
  -webkit-backdrop-filter: blur(10px);
}

:deep(.event-card__image) {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
  border-radius: inherit;
}

.event-card__placeholder {
  width: 100%;
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  color: rgba(255, 255, 255, 0.84);
  font-size: 42px;
  font-weight: 700;
}

.type-exhibition {
  background: rgba(90, 120, 250, 0.16);
  color: #2d56d5;
}

.type-other {
  background: rgba(142, 142, 147, 0.16);
  color: #666a74;
}

.event-card__content {
  position: relative;
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 10px;
  padding: 16px 16px 18px;
  min-height: 0;
}

.event-card__title {
  margin: 0;
  display: -webkit-box;
  overflow: hidden;
  color: var(--app-text);
  font-size: var(--font-title);
  font-weight: 700;
  line-height: 1.45;
  letter-spacing: -0.03em;
  line-clamp: 2;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
}

.event-card__tags-scroll {
  display: flex;
  gap: 8px;
  overflow-x: auto;
  overflow-y: hidden;
  scrollbar-width: none;
  -ms-overflow-style: none;
  padding-bottom: 4px;
  -webkit-overflow-scrolling: touch;
  touch-action: auto;
  cursor: grab;
  min-height: 28px;
  align-items: center;
  margin-top: auto;
}

.event-card__tags-scroll::-webkit-scrollbar {
  display: none;
}

.event-card__tags-scroll--dragging {
  cursor: grabbing;
}

.event-card__tag-pill {
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  padding: 6px 10px;
  border-radius: var(--radius-pill);
  background: color-mix(in srgb, var(--app-surface-soft) 88%, transparent);
  color: var(--app-text-secondary);
  font-size: var(--font-caption);
  font-weight: 600;
  white-space: nowrap;
}

.event-card__tag-pill.type-exhibition {
  background: rgba(90, 120, 250, 0.12);
  color: #355be0;
}

.event-card__tag-pill.type-concert {
  background: rgba(250, 149, 90, 0.14);
  color: #d26f20;
}

.event-card__tag-pill.type-other {
  background: rgba(142, 142, 147, 0.16);
  color: #666a74;
}

.event-card__tag-pill.type-custom {
  background: rgba(150, 100, 250, 0.14);
  color: #7c4dcc;
}

.event-card__bottom {
  min-height: 18px;
}

.event-card__price {
  color: var(--app-text-tertiary, #8e8e93);
  font-size: var(--font-body-lg);
  font-weight: 500;
  letter-spacing: 0;
  line-height: 1.2;
}

html.theme-dark .check-icon--checked {
  background: #f5f5f7;
  border-color: #f5f5f7;
}

html.theme-dark .check-icon--checked svg {
  stroke: #141416;
}

html.theme-dark .event-card__tag-pill.type-exhibition {
  background: rgba(90, 120, 250, 0.22);
  color: #9db4ff;
}

html.theme-dark .event-card__tag-pill.type-concert {
  background: rgba(250, 149, 90, 0.2);
  color: #f2a869;
}

html.theme-dark .event-card__tag-pill.type-other {
  background: rgba(142, 142, 147, 0.22);
  color: #a7acb8;
}

html.theme-dark .event-card__tag-pill.type-custom {
  background: rgba(150, 100, 250, 0.2);
  color: #c4a1ff;
}
</style>
