<template>
  <div
    v-if="event"
    class="page event-detail-page"
    :class="{
      'event-detail-page--entry-lock': detailEntryScrollLockActive
    }"
  >
    <NavBar :title="event.name || t('events.detail.eventDetail')" show-back @back="handleBackNavigation">
      <template #right>
        <button class="nav-icon-btn" type="button" :aria-label="t('events.detail.editEvent')" @click="handleEditEvent">
          <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path d="M12 20h9" />
            <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5Z" />
          </svg>
        </button>
        <button class="nav-icon-btn danger" type="button" :aria-label="t('events.detail.deleteEvent')" @click="showDeleteDialog = true">
          <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path d="M3 6H21" />
            <path d="M8 6V4H16V6" />
            <path d="M19 6L18 20H6L5 6" />
          </svg>
        </button>
      </template>
    </NavBar>

    <main ref="pageBodyRef" class="page-body">
      <section class="detail-shell">
        <aside class="media-column">
          <section class="cover-stage">
            <div
              ref="coverCardRef"
              class="cover-card"
              :class="{ 'cover-card--empty': !event.coverImage }"
              :data-event-hero-id="String(eventId || '')"
              :style="coverCardStyle"
            >
              <LazyCachedImage
                v-if="event.coverImage"
                :src="event.coverImage"
                :alt="event.name"
                :lazy="false"
                loading="eager"
                fetchpriority="high"
                resume-decode-validation
                :skeleton-enabled="false"
                :class="['event-cover-media', { 'event-cover-media--hero-hidden': !coverMediaVisible } ]"
                :image-attrs="{ class: 'cover-card__img' }"
              />
              <div v-else class="cover-card__fallback">{{ coverFallback }}</div>
            </div>

            <div v-if="event.photos?.length" class="gallery-card">
              <EventPhotoGrid :photos="event.photos" :suspend="!galleryReady" @preview="openPhotoPreview" />
            </div>
          </section>
        </aside>

        <section class="content-column">
          <section class="hero-card">
            <div class="hero-card__meta">
              <span class="hero-chip" :class="typeChipClass">{{ typeLabel }}</span>
              <span v-if="event.tags?.length" class="hero-chip hero-chip--tag">{{ event.tags[0] }}</span>
              <span v-if="event.location" class="hero-date">{{ event.location }}</span>
              <span v-if="dateDisplay" class="hero-date">{{ dateDisplay }}</span>
            </div>

            <h1 class="hero-title">{{ event.name }}</h1>

            <div v-if="hasTicketPrice" class="hero-price">
              <span class="hero-price__label">{{ t('events.detail.ticketing') }}</span>
              <p class="hero-price__value">
                <span class="hero-price__currency">¥</span>
                <span class="hero-price__amount">{{ ticketPriceAmount }}</span>
              </p>
            </div>
          </section>

          <section v-if="infoItems.length > 0" class="info-section">
            <div class="section-head">
              <p class="section-label">{{ t('events.detail.infoCards') }}</p>
              <h2 class="section-title">{{ t('events.detail.eventInfo') }}</h2>
            </div>

            <div class="info-card">
              <article v-for="item in infoItems" :key="item.label" class="info-tile">
                <span class="info-label">{{ item.label }}</span>
                <strong class="info-value">{{ item.value }}</strong>
              </article>
            </div>
          </section>

          <EventRatingSection
            v-model:sheet-open="showRatingSheet"
            :rating="event.rating"
            :event-type="event.type"
            @save="handleSaveRating"
          />

          <section v-if="event.description" class="note-section">
            <div class="section-head">
              <p class="section-label">{{ t('events.detail.additionalInfo') }}</p>
              <h2 class="section-title">{{ t('events.detail.notes') }}</h2>
            </div>

            <article class="note-card">
              <div ref="descriptionBodyRef" class="note-body note-body--markdown" v-html="eventDescriptionHtml" />
            </article>
          </section>

          <section v-if="uploaderList.length > 0" class="uploader-section">
            <div class="section-head">
              <p class="section-label">Bilibili</p>
              <h2 class="section-title">{{ t('events.detail.uploaders') }}</h2>
            </div>

            <div class="uploader-grid">
              <a
                v-for="uploader in uploaderList"
                :key="uploader.mid"
                href="#"
                class="uploader-card"
                role="link"
                :aria-label="t('events.detail.openUploaderSpace', { name: uploaderDisplayName(uploader) })"
                @click.prevent="openUploaderSpace(uploader)"
              >
                <BilibiliUploaderAvatar
                  class="uploader-card__avatar"
                  :src="uploader.avatar"
                  :name="uploaderDisplayName(uploader)"
                />

                <span class="uploader-card__body">
                  <strong class="uploader-card__name">{{ uploaderDisplayName(uploader) }}</strong>
                  <span class="uploader-card__meta">
                    UID {{ uploader.mid }}
                    <template v-if="uploader.fans > 0">
                      · {{ t('events.detail.uploaderFans', { count: formatUploaderFans(uploader.fans) }) }}
                    </template>
                  </span>
                  <span v-if="uploader.official" class="uploader-card__official">{{ uploader.official }}</span>
                  <span v-if="uploader.sign" class="uploader-card__sign">{{ uploader.sign }}</span>
                </span>

                <svg class="uploader-card__arrow" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <path d="M9 6l6 6-6 6" />
                </svg>
              </a>
            </div>
          </section>

          <section v-if="showExpenseSection" class="expense-section">
            <div class="section-head">
              <p class="section-label">{{ t('events.detail.expenses') }}</p>
              <h2 class="section-title">{{ t('events.detail.otherExpenses') }}</h2>
            </div>

            <article class="expense-card">
              <div class="expense-card__summary">
                <span>{{ t('events.detail.total') }}</span>
                <strong>¥{{ Math.round(expenseSectionTotalAmount * 100) / 100 }}</strong>
              </div>

              <div class="expense-list">
                <div v-if="linkedGoodsTotalPrice > 0" class="expense-row">
                  <div class="expense-row__copy">
                    <strong>{{ t('events.detail.goodsCost') }}</strong>
                  </div>
                  <span class="expense-row__amount">¥{{ Math.round(linkedGoodsTotalPrice * 100) / 100 }}</span>
                </div>
                <div v-for="expense in otherExpenseItems" :key="expense.id" class="expense-row">
                  <div class="expense-row__copy">
                    <strong>{{ expense.name }}</strong>
                  </div>
                  <span class="expense-row__amount">¥{{ Math.round((Number.parseFloat(expense.amount) || 0) * 100) / 100 }}</span>
                </div>
              </div>
            </article>
          </section>

          <section v-if="trackList.length > 0" class="track-section">
            <div class="section-head section-head--toggle">
              <div>
                <p class="section-label">Setlist</p>
                <h2 class="section-title">{{ t('events.detail.concertSetlist') }}</h2>
              </div>
              <button
                type="button"
                class="section-toggle-btn"
                :aria-expanded="trackSectionExpanded ? 'true' : 'false'"
                @click="trackSectionExpanded = !trackSectionExpanded"
              >
                <span>{{ trackSectionExpanded ? t('events.detail.collapse') : t('events.detail.expand') }}</span>
                <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" :class="{ 'section-toggle-btn__icon--expanded': trackSectionExpanded }">
                  <path d="M6 9L12 15L18 9" />
                </svg>
              </button>
            </div>

            <article v-show="trackSectionExpanded" class="note-card">
              <EventTrackList :tracks="trackList" />
            </article>
          </section>

          <section v-if="linkedGoodsList.length > 0" class="linked-section">
            <div class="section-head">
              <p class="section-label">Linked Goods</p>
              <h2 class="section-title">{{ t('events.detail.linkedGoods') }}</h2>
            </div>

            <div class="linked-goods-grid">
              <a
                v-for="goods in linkedGoodsList"
                :key="goods.id"
                href="#"
                class="linked-goods-card"
                role="link"
                :data-linked-goods-id="String(goods.id || '')"
                @click.prevent="openLinkedGoodsDetail(goods, $event)"
              >
                <div class="linked-goods-card__media" :data-goods-hero-id="String(goods.id || '')">
                  <LazyCachedImage
                    v-if="goods.coverImage"
                    :src="goods.coverImage"
                    :alt="goods.name"
                    :lazy="true"
                    resume-decode-validation
                    root-margin="220px 0px"
                    :skeleton-delay-ms="120"
                    class="linked-goods-card__img"
                  />
                  <div v-else class="linked-goods-card__placeholder" :data-cover-tone="getCoverTone(goods.category)">{{ goods.name?.trim()?.charAt(0) || t('goods.heroFallbackGoods') }}</div>
                </div>
                <span class="linked-goods-card__name">{{ goods.name }}</span>
              </a>
            </div>
          </section>
        </section>
      </section>
    </main>

    <!-- 危险确认：placement="center"；z-index 高于播放器浮窗（2200） -->
    <DangerConfirmDialog
      v-model:show="showDeleteDialog"
      :z-index="2400"
      :title="t('events.detail.deleteDialog.title')"
      :description="t('events.detail.deleteDialog.message', { name: event.name })"
      :confirm-text="t('events.detail.deleteDialog.confirm')"
      :cancel-text="t('events.detail.deleteDialog.cancel')"
      @confirm="handleDelete"
    />

    <PhotoPreviewViewer
      v-model:index="previewPhotoIndex"
      :photos="event?.photos || []"
    />
  </div>

  <div v-else class="page event-detail-page">
    <NavBar :title="t('events.detail.eventDetail')" show-back />
    <main class="page-body">
      <section class="empty-wrap">
        <EmptyState
          icon="✨"
          :title="t('events.detail.notFound')"
          :description="t('events.detail.notFoundDesc')"
          :action-text="t('events.detail.backToList')"
          @action="router.push('/events')"
        />
      </section>
    </main>
  </div>
</template>

<script setup>
import { computed, nextTick, onActivated, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { onBeforeRouteLeave, useRoute, useRouter } from 'vue-router'
import { useEventsStore } from '@/stores/events'
import { useGoodsStore } from '@/stores/goods'
import EmptyState from '@/components/common/EmptyState.vue'
import DangerConfirmDialog from '@/components/common/DangerConfirmDialog.vue'
import NavBar from '@/components/common/NavBar.vue'
import LazyCachedImage from '@/components/image/LazyCachedImage.vue'
import BilibiliUploaderAvatar from '@/components/events/BilibiliUploaderAvatar.vue'
import EventRatingSection from '@/components/events/EventRatingSection.vue'
import PhotoPreviewViewer from '@/components/image/PhotoPreviewViewer.vue'
import { clearRouteTransitionFallback, getPendingDetailReturnPath, runWithRouteTransition, setPendingDetailReturnPath } from '@/utils/routeTransition'
import { hasPendingEventHeroForward, hasPendingGoodsHeroBack, playEventHeroForward, playGoodsHeroBack, prepareEventHeroBack, prepareGoodsHeroForward, getHeroBackDurationMs } from '@/utils/platform/nativeGoodsHeroTransition'
import { addAndroidBackButtonListener } from '@/utils/platform/androidBackButton'
import { getCachedImage, preloadImages } from '@/utils/image/cache'
import { isLocalImageUri } from '@/utils/image/localImage'
import { getCachedImageThumb, peekImageThumb } from '@/utils/image/thumb'
import { PHOTO_THUMB_MAX_SIZE } from '@/components/events/EventPhotoGrid.vue'
import { renderMarkdown, mountBiliEmbedEnhancers } from '@/utils/markdown'
import { getEventTypeChipClass, resolveEventTypeLabel, typeShowsTracks } from '@/constants/eventTypes'
import { formatEventDateDisplay, resolveEventDates } from '@/utils/events/eventDates'
import { getDayLocationList, hasDayLocationOverride } from '@/utils/events/dayLocations'
import { getCoverTone } from '@/utils/goods/coverTone'
import { usePresetsStore } from '@/stores/presets'
import { mergeBilibiliUploaderProfile, refreshBilibiliUploaderProfiles as refreshCachedBilibiliUploaderProfiles } from '@/utils/bilibili/profileCache'

defineOptions({ name: 'EventDetailView' })

const EVENT_DETAIL_STATE_PREFIX = 'event-detail-state-v1'
const EVENT_DETAIL_PENDING_PREFIX = 'event-detail-pending-v1'
const EVENT_DETAIL_TRACK_KEY_PREFIX = 'event-detail-track-expanded-v1'
const EVENT_DETAIL_ENTRY_SCROLL_LOCK_MS = 380

const props = defineProps({
  id: { type: String, default: '' }
})

const router = useRouter()
const route = useRoute()
const eventsStore = useEventsStore()
const goodsStore = useGoodsStore()
const presets = usePresetsStore()
const { t, locale } = useI18n()
const pageBodyRef = ref(null)
const coverCardRef = ref(null)
const eventDisplayReady = ref(true)
const coverMediaVisible = ref(false)
const galleryReady = ref(false)
const detailEntryScrollLockActive = ref(false)
let detailEntryScrollLockTimer = 0
let galleryReadyTimer = 0

const showDeleteDialog = ref(false)
/** 活动评分面板开关；返回键由本 view 统一拦截 */
const showRatingSheet = ref(false)
/** 打开共享照片查看器的索引（-1 关闭）；Android 返回键据此拦截 */
const previewPhotoIndex = ref(-1)
const trackSectionExpanded = ref(true)
let removeAndroidBackListener = null

// 画廊揭示最多等照片缓存这么久，超时兜底放行（避免个别图片失败导致画廊永远不出现）
const GALLERY_READY_MAX_WAIT_MS = 1500
let eventPhotosPreloadPromise = Promise.resolve()

function waitForNextFrame() {
  return new Promise((resolve) => {
    window.requestAnimationFrame(() => resolve())
  })
}

function isEventHeroTargetReady(el) {
  if (!el) return false
  const imageRoot = el.querySelector?.('[data-lazy-image-ready]') || null
  if (!imageRoot) return true
  return imageRoot.getAttribute('data-lazy-image-ready') === 'true'
}

async function playEventHeroForwardWhenReady() {
  // 没有待播放的 hero 时直接跳过，避免空等 12 帧导致封面图迟迟不显示。
  if (!hasPendingEventHeroForward(eventId.value)) return false
  await nextTick()
  const targetEl = coverCardRef.value
  if (!targetEl) return false

  const targetReadyNeeded = !!event.value?.coverImage
  for (let frame = 0; frame < 12; frame += 1) {
    if (!targetReadyNeeded || isEventHeroTargetReady(targetEl)) {
      const heroPromise = await playEventHeroForward(eventId.value, targetEl)
      if (heroPromise) {
        await heroPromise
        tryPlayLinkedGoodsBackHero()
        return true
      }
      // 播放调用已消费 pending 快照，继续空转只会推迟封面显示
      return false
    }
    await waitForNextFrame()
  }

  return false
}

const eventId = computed(() => props.id || route.params.id)
// 待播放的进入 hero 在 setup 阶段就把目标封面整块藏起来（visibility:hidden 保留
// 占位空间）。否则详情页首帧会先画出 .cover-card 的深色渐变底，大屏上就是目标
// 位置闪一下黑色占位，随后 hero 才起飞。等 hero 结束/放弃后再由下面的流程放开。
const heroCoverHidden = ref(hasPendingEventHeroForward(eventId.value))
const event = computed(() => eventsStore.getById(eventId.value))
const eventDescriptionHtml = ref('')
const descriptionBodyRef = ref(null)
watch(() => event.value?.description || '', async (description) => {
  eventDescriptionHtml.value = description ? await renderMarkdown(description) : ''
  await nextTick()
  mountBiliEmbedEnhancers(descriptionBodyRef.value)
}, { immediate: true })
const eventStateKey = computed(() => `${EVENT_DETAIL_STATE_PREFIX}:${String(eventId.value || '')}`)
const eventPendingKey = computed(() => `${EVENT_DETAIL_PENDING_PREFIX}:${String(eventId.value || '')}`)
const eventTrackKey = computed(() => `${EVENT_DETAIL_TRACK_KEY_PREFIX}:${String(eventId.value || '')}`)

const typeLabel = computed(() => resolveEventTypeLabel(event.value?.type, t))
const typeChipClass = computed(() => getEventTypeChipClass(event.value?.type))
const coverFallback = computed(() => event.value?.name?.trim()?.charAt(0) || t('goods.heroFallbackEvent'))
const coverCardStyle = computed(() => (heroCoverHidden.value ? { visibility: 'hidden' } : {}))
const dateDisplay = computed(() => {
  const formatted = formatEventDateDisplay(event.value, { daysUnit: t('events.dateSheet.daysUnit') })
  return formatted || t('common.unfilled')
})
const linkedGoodsList = computed(() =>
  (event.value?.linkedGoodsIds || []).map((id) => goodsStore.getById(id)).filter(Boolean)
)
const uploaderList = ref([])
let uploaderRefreshRequestId = 0

function uploaderDisplayName(uploader) {
  const name = String(uploader?.name || '').trim()
  return name || (uploader?.mid ? `UID ${uploader.mid}` : 'Bilibili')
}

async function refreshUploaderProfiles() {
  const requestId = ++uploaderRefreshRequestId
  const identities = Array.isArray(event.value?.bilibiliUploaders) ? event.value.bilibiliUploaders : []
  uploaderList.value = identities.map((item) => mergeBilibiliUploaderProfile(item)).filter(Boolean)
  if (identities.length === 0) return

  const refreshed = await refreshCachedBilibiliUploaderProfiles(identities)
  if (requestId !== uploaderRefreshRequestId) return
  uploaderList.value = refreshed.filter(Boolean)
}

watch(
  () => event.value?.bilibiliUploaders,
  () => { void refreshUploaderProfiles() },
  { immediate: true }
)

const uploaderNumberFormatter = computed(() => {
  try {
    return new Intl.NumberFormat(locale.value || undefined)
  } catch {
    return new Intl.NumberFormat()
  }
})

function formatUploaderFans(count) {
  return uploaderNumberFormatter.value.format(Math.max(0, Number(count) || 0))
}

function openUploaderSpace(uploader) {
  const mid = String(uploader?.mid || '').trim()
  if (!/^\d{1,20}$/.test(mid)) return
  window.open(`https://space.bilibili.com/${mid}`, '_blank', 'noopener,noreferrer')
}
const linkedGoodsImageUrls = computed(() => (
  linkedGoodsList.value.map((goods) => String(goods?.coverImage || '').trim()).filter(Boolean)
))
const eventPhotoUris = computed(() => (
  (Array.isArray(event.value?.photos) ? event.value.photos : [])
    .map((photo) => String(photo?.uri || '').trim())
    .filter(Boolean)
))
const showsTracks = computed(() => typeShowsTracks(event.value?.type, presets.eventTypes))
const trackList = computed(() => {
  if (!showsTracks.value) return []
  return (Array.isArray(event.value?.tracks) ? event.value.tracks : []).filter((item) => item?.title || item?.artist || item?.neteaseSongId || item?.qqSongId)
})
const tagsDisplay = computed(() => (
  event.value?.tags?.length ? event.value.tags.join('、') : t('common.unfilled')
))
const hasTicketPrice = computed(() => String(event.value?.ticketPrice || '').trim() !== '')
const ticketPriceAmount = computed(() => {
  const value = Number.parseFloat(String(event.value?.ticketPrice || '').trim())
  return Number.isFinite(value) ? String(Math.round(value * 100) / 100) : '0'
})
// 逐天票价：有逐天数据时票价行显示逐天拼接（参考谷子逐份入手价），否则显示总价
const dayTicketPriceText = computed(() => {
  const list = Array.isArray(event.value?.dayTicketList) ? event.value.dayTicketList : []
  const normalized = list
    .map((item) => {
      const numeric = Number.parseFloat(String(item?.price || '').trim())
      if (!Number.isFinite(numeric) || numeric < 0) return ''
      return `¥${Math.round(numeric * 100) / 100}`
    })
    .filter(Boolean)
  if (normalized.length < 2) return ''
  return normalized.join(' / ')
})
const otherExpenseItems = computed(() => (
  Array.isArray(event.value?.otherExpenses)
    ? event.value.otherExpenses
      .map((item, index) => ({
        id: String(item?.id || `expense_${index}`),
        name: String(item?.name || '').trim(),
        amount: String(item?.amount || '').trim()
      }))
      .filter((item) => item.name || item.amount)
    : []
))
const otherExpenseTotalAmount = computed(() => (
  otherExpenseItems.value.reduce((sum, item) => sum + (Number.parseFloat(item.amount) || 0), 0)
))
const linkedGoodsTotalPrice = computed(() =>
  linkedGoodsList.value.reduce((sum, item) => {
    const unitActualSum = (Array.isArray(item?.unitActualPriceList) ? item.unitActualPriceList : [])
      .reduce((acc, value) => acc + (Number.parseFloat(String(value || '').trim()) || 0), 0)
    if (unitActualSum > 0) return sum + unitActualSum
    if (item?.actualPrice !== '' && item?.actualPrice != null) {
      return sum + (Number.parseFloat(String(item.actualPrice).trim()) || 0)
    }
    const quantity = Math.max(1, Number(item?.quantity) || 1)
    return sum + ((Number.parseFloat(String(item?.price || '').trim()) || 0) * quantity)
  }, 0)
)
const showExpenseSection = computed(() => otherExpenseItems.value.length > 0 || linkedGoodsTotalPrice.value > 0)
const expenseSectionTotalAmount = computed(() => otherExpenseTotalAmount.value + linkedGoodsTotalPrice.value)

function clearDetailEntryScrollLockTimer() {
  if (!detailEntryScrollLockTimer) return
  window.clearTimeout(detailEntryScrollLockTimer)
  detailEntryScrollLockTimer = 0
}

function clearGalleryReadyTimer() {
  if (!galleryReadyTimer) return
  window.clearTimeout(galleryReadyTimer)
  galleryReadyTimer = 0
}

// 等照片缩略图就绪后再揭示画廊（上限 GALLERY_READY_MAX_WAIT_MS），
// 避免网格挂载时缓存未就绪出现整片灰色骨架
async function revealGalleryWhenPhotosReady(delayMs = 140) {
  clearGalleryReadyTimer()
  galleryReady.value = false
  // 缩略图内存层没有 TTL：从谷子详情返回这类重挂载场景里全部命中时立即揭示，
  // 不再等 hero 动画 + 预载竞速——那是给首次加载未命中用的；否则明明有缓存，
  // 照片区也会重播一遍 ✦ 占位 + 骨架，看起来像"重新加载"。
  if (eventPhotoUris.value.every((uri) => peekImageThumb(uri, PHOTO_THUMB_MAX_SIZE))) {
    galleryReady.value = true
    return
  }
  const startedAt = Date.now()
  try {
    await Promise.race([
      eventPhotosPreloadPromise,
      new Promise((resolve) => window.setTimeout(resolve, GALLERY_READY_MAX_WAIT_MS))
    ])
  } catch {
    // 预加载失败也照常揭示，网格内 LazyCachedImage 自行兜底
  }
  const remaining = Math.max(0, Number(delayMs) || 0) - (Date.now() - startedAt)
  if (remaining > 0) {
    galleryReadyTimer = window.setTimeout(() => {
      galleryReadyTimer = 0
      galleryReady.value = true
    }, remaining)
    return
  }
  galleryReadyTimer = 0
  galleryReady.value = true
}

function releaseDetailEntryScrollLock() {
  clearDetailEntryScrollLockTimer()
  detailEntryScrollLockActive.value = false
}

function lockDetailEntryScrollLock(duration = EVENT_DETAIL_ENTRY_SCROLL_LOCK_MS) {
  clearDetailEntryScrollLockTimer()
  detailEntryScrollLockActive.value = true
  detailEntryScrollLockTimer = window.setTimeout(() => {
    detailEntryScrollLockTimer = 0
    detailEntryScrollLockActive.value = false
  }, Math.max(0, duration))
}

function getStoredViewState() {
  const raw = sessionStorage.getItem(eventStateKey.value)
  if (!raw) return null

  try {
    const parsed = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object') return null
    return {
      top: Number(parsed.top) || 0
    }
  } catch {
    return null
  }
}

function getStoredTrackState() {
  const raw = localStorage.getItem(eventTrackKey.value)
  if (raw == null) return true
  return raw !== '0'
}

function saveViewState() {
  sessionStorage.setItem(
    eventStateKey.value,
    JSON.stringify({
      top: Number(pageBodyRef.value?.scrollTop || 0)
    })
  )
}

function clearViewState() {
  sessionStorage.removeItem(eventStateKey.value)
  sessionStorage.removeItem(eventPendingKey.value)
}

async function restoreViewState() {
  await nextTick()
  const storedState = getStoredViewState()
  const shouldRestore = sessionStorage.getItem(eventPendingKey.value) === '1'
  trackSectionExpanded.value = getStoredTrackState()

  if (!storedState || !shouldRestore) {
    if (pageBodyRef.value) {
      pageBodyRef.value.scrollTop = 0
    }
    clearViewState()
    return
  }

  await nextTick()
  await new Promise((resolve) => window.requestAnimationFrame(resolve))
  if (pageBodyRef.value) {
    pageBodyRef.value.scrollTop = storedState.top
  }
  sessionStorage.removeItem(eventPendingKey.value)
}

const infoItems = computed(() => {
  if (!event.value) return []

  const items = []
  if (event.value.type) {
    items.push({ label: t('events.detail.eventType'), value: typeLabel.value })
  }
  const eventDates = resolveEventDates(event.value)
  if (eventDates.length > 0) {
    items.push({
      label: t('events.detail.selectedDates'),
      value: eventDates.join('、')
    })
  }
  if (event.value.location || dayLocationText.value) {
    items.push({ label: t('events.detail.eventLocation'), value: dayLocationText.value || event.value.location })
  }
  if (hasTicketPrice.value) {
    items.push({ label: t('events.detail.ticketPrice'), value: dayTicketPriceText.value || `¥${ticketPriceAmount.value}` })
  }
  if (showExpenseSection.value) {
    items.push({ label: t('events.detail.otherExpensesLabel'), value: `¥${Math.round(expenseSectionTotalAmount.value * 100) / 100}` })
  }
  if (event.value.type === 'exhibition' && String(event.value.ticketType || '').trim()) {
    items.push({ label: t('events.detail.ticketType'), value: String(event.value.ticketType || '').trim() })
  }
  if (event.value.type === 'concert' && String(event.value.seatInfo || '').trim()) {
    items.push({ label: t('events.detail.seat'), value: String(event.value.seatInfo || '').trim() })
  }
  if (Array.isArray(event.value.photos) && event.value.photos.length > 0) {
    items.push({ label: t('events.detail.eventPhotos'), value: `${event.value.photos.length} ${t('common.images_count')}` })
  }
  if (trackList.value.length > 0) {
    items.push({ label: t('events.detail.tracks'), value: `${trackList.value.length} ${t('common.tracksUnit')}` })
  }
  if (linkedGoodsList.value.length > 0) {
    items.push({ label: t('events.detail.linkedGoodsCount'), value: `${linkedGoodsList.value.length} ${t('common.items')}` })
  }
  if (uploaderList.value.length > 0) {
    items.push({ label: t('events.detail.uploaders'), value: `${uploaderList.value.length} ${t('events.detail.uploadersUnit')}` })
  }
  if (event.value.tags?.length) {
    items.push({ label: t('events.detail.tags'), value: tagsDisplay.value })
  }
  return items
})

// 逐天地点并入「活动地点」展示：有逐天覆盖时按天取有效地点（未覆盖的天回落活动级
// 地点），用「 / 」分隔；无覆盖保持原活动地点文案不变
const dayLocationText = computed(() => {
  const current = event.value
  if (!current) return ''
  const dates = resolveEventDates(current)
  if (dates.length < 2) return ''
  const dayList = getDayLocationList(current)
  if (!dayList.some(hasDayLocationOverride)) return ''
  const parts = dates
    .map((_, index) => {
      const day = dayList[index]
      if (hasDayLocationOverride(day)) {
        return String(day.location || '').trim() || String(day.city || '').trim()
      }
      return String(current.location || '').trim()
    })
    .filter(Boolean)
  return [...new Set(parts)].join(' / ')
})

async function refresh() {
  if (!goodsStore.isReady) {
    await goodsStore.init()
  }
}

function preloadLinkedGoodsImages() {
  if (linkedGoodsImageUrls.value.length > 0) {
    preloadImages(linkedGoodsImageUrls.value)
  }
}

// 预热照片缩略图并记录 Promise，供 revealGalleryWhenPhotosReady 等待。
// 网格显示的是本地缩略图（PHOTO_THUMB_MAX_SIZE），所以门禁与预热都以缩略图为准：
// - 本地图（capacitor 文件协议 / data URL）绝不能走 getCachedImage——那会把整张
//   原图 fetch 成 blob 再 base64 复制进 img-cache，进页瞬间制造数 MB 级内存/桥接
//   抖动还重复占存储；缩略图生成管线会直接用原 URI 解码本地文件。
// - 远端图照旧预热原图（大图预览与 hero 复用同一次下载），缩略图管线内部复用它。
function preloadEventPhotos() {
  const uris = eventPhotoUris.value
  if (!uris.length) {
    eventPhotosPreloadPromise = Promise.resolve()
    return
  }
  eventPhotosPreloadPromise = Promise.all(
    uris.map((uri) => {
      if (!isLocalImageUri(uri)) {
        void getCachedImage(uri, { priority: 'preload' }).catch(() => null)
      }
      return getCachedImageThumb(uri, { maxSize: PHOTO_THUMB_MAX_SIZE }).catch(() => null)
    })
  ).then(() => {})
}

onMounted(async () => {
  removeAndroidBackListener = addAndroidBackButtonListener(handleAndroidBackButton)
  lockDetailEntryScrollLock()
  galleryReady.value = false
  if (!eventsStore.isReady) {
    await eventsStore.init()
  }
  await refresh()
  await refreshUploaderProfiles()
  await restoreViewState()
  preloadLinkedGoodsImages()
  preloadEventPhotos()
  
  // Check if there's a pending linked goods hero back animation
  const hasPendingBackAnimation = hasPendingGoodsHeroBack(route.fullPath)
  
  if (hasPendingBackAnimation) {
    heroCoverHidden.value = false
    coverMediaVisible.value = true
    await nextTick()
    tryPlayLinkedGoodsBackHero()
    revealGalleryWhenPhotosReady(getHeroBackDurationMs() + 120)
    // Don't show media until the back animation completes
    // The animation will handle visibility
  } else {
    coverMediaVisible.value = false
    await playEventHeroForwardWhenReady()
    coverMediaVisible.value = true
    heroCoverHidden.value = false
    revealGalleryWhenPhotosReady(140)
  }
})

onBeforeUnmount(() => {
  releaseDetailEntryScrollLock()
  clearGalleryReadyTimer()
  cancelLinkedGoodsBackHeroRetry()
  closePhotoPreview()
  if (typeof removeAndroidBackListener === 'function') {
    removeAndroidBackListener()
  }
  removeAndroidBackListener = null
})

onActivated(async () => {
  lockDetailEntryScrollLock()
  galleryReady.value = false
  heroCoverHidden.value = hasPendingEventHeroForward(eventId.value)
  await restoreViewState()
  await refreshUploaderProfiles()
  preloadLinkedGoodsImages()
  preloadEventPhotos()
  
  // Check if there's a pending linked goods hero back animation
  const hasPendingBackAnimation = hasPendingGoodsHeroBack(route.fullPath)
  
  if (hasPendingBackAnimation) {
    await nextTick()
    tryPlayLinkedGoodsBackHero()
    revealGalleryWhenPhotosReady(getHeroBackDurationMs() + 120)
  } else {
    await playEventHeroForwardWhenReady()
    revealGalleryWhenPhotosReady(140)
  }

  coverMediaVisible.value = true
  heroCoverHidden.value = false
})

onBeforeRouteLeave((to) => {
  if (to.name === 'detail') {
    saveViewState()
    sessionStorage.setItem(eventPendingKey.value, '1')
    return
  }

  clearViewState()
})

watch(eventId, async () => {
  lockDetailEntryScrollLock()
  closePhotoPreview()
  heroCoverHidden.value = hasPendingEventHeroForward(eventId.value)
  coverMediaVisible.value = false
  galleryReady.value = false
  await restoreViewState()
  preloadLinkedGoodsImages()
  preloadEventPhotos()
  await playEventHeroForwardWhenReady()
  coverMediaVisible.value = true
  heroCoverHidden.value = false
  revealGalleryWhenPhotosReady(140)
})

watch(linkedGoodsImageUrls, () => {
  preloadLinkedGoodsImages()
})

watch(eventPhotoUris, () => {
  preloadEventPhotos()
})

watch(trackSectionExpanded, (value) => {
  if (!eventId.value) return
  localStorage.setItem(eventTrackKey.value, value ? '1' : '0')
})

function openPhotoPreview(index) {
  const photos = event.value?.photos || []
  const photo = photos[index]
  const uri = typeof photo === 'string' ? photo : photo?.uri
  if (!uri) return
  previewPhotoIndex.value = index
}

function closePhotoPreview() {
  previewPhotoIndex.value = -1
}

async function handleDelete() {
  if (!event.value) return
  await eventsStore.removeEventRecord(event.value.id)
  showDeleteDialog.value = false
  router.replace('/events')
}

async function handleSaveRating(rating) {
  if (!event.value?.id) return
  // 面板关闭时自动提交，这里只落库，不再控制关闭
  await eventsStore.updateEventRecord(event.value.id, { rating })
}

function handleEditEvent() {
  if (!event.value?.id) return
  runWithRouteTransition(
    () => router.push({
      path: `/events/edit/${event.value.id}`,
      query: { returnTo: route.fullPath }
    }),
    { direction: 'forward' }
  )
}

function handleBackNavigation() {
  const returnPath = getPendingDetailReturnPath()
  const currentPath = router.currentRoute.value?.fullPath || ''
  const historyBackPath = window.history?.state?.back || ''
  const filteredHistoryBackPath = historyBackPath.startsWith('/detail/') ? '' : historyBackPath
  const fallbackPath = '/events'
  const targetPath = (() => {
    if (returnPath && returnPath !== currentPath) return returnPath
    if (filteredHistoryBackPath && filteredHistoryBackPath !== currentPath) return filteredHistoryBackPath
    return fallbackPath
  })()
  const shouldUseHistoryBack = filteredHistoryBackPath === targetPath

  prepareEventHeroBack({
    eventId: eventId.value,
    sourceEl: coverCardRef.value,
    targetPath
  })

  setPendingDetailReturnPath('')

  if (shouldUseHistoryBack) {
    router.back()
    return
  }

  router.replace(targetPath)
}

function handleAndroidBackButton(event) {
  event.preventDefault()
  if (showRatingSheet.value) {
    showRatingSheet.value = false
    return
  }
  if (previewPhotoIndex.value >= 0) {
    closePhotoPreview()
    return
  }
  handleBackNavigation()
}

function openLinkedGoodsDetail(goods, domEvent) {
  const cardRoot = domEvent?.currentTarget || null
  const normalizedGoodsId = String(goods?.id || '')
  const escapedGoodsId = typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
    ? CSS.escape(normalizedGoodsId)
    : normalizedGoodsId.replace(/"/g, '\\"')
  const heroSourceEl = cardRoot?.querySelector?.(`[data-goods-hero-id="${escapedGoodsId}"]`) || cardRoot

  clearRouteTransitionFallback()
  prepareGoodsHeroForward({
    goodsId: goods.id,
    sourceEl: heroSourceEl || null
  })
  setPendingDetailReturnPath(route.fullPath)
  router.push(`/detail/${goods.id}`).catch(() => {
    eventDisplayReady.value = true
  })
}

function resolveLinkedGoodsCover(goodsId) {
  const normalized = String(goodsId || '')
  if (!normalized) return null
  const escaped = typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
    ? CSS.escape(normalized)
    : normalized.replace(/"/g, '\\"')
  const rootEl = pageBodyRef.value || document
  const cardRoot = rootEl?.querySelector?.(`[data-linked-goods-id="${escaped}"]`) || null
  if (cardRoot) {
    const coverInsideCard = cardRoot.querySelector?.(`[data-goods-hero-id="${escaped}"]`) || null
    if (coverInsideCard) return coverInsideCard
  }
  const directCover = rootEl?.querySelector?.(`[data-goods-hero-id="${escaped}"]`) || null
  if (directCover) return directCover
  return cardRoot
}

let linkedGoodsBackHeroRetryRaf = 0

function cancelLinkedGoodsBackHeroRetry() {
  if (linkedGoodsBackHeroRetryRaf) {
    window.cancelAnimationFrame(linkedGoodsBackHeroRetryRaf)
    linkedGoodsBackHeroRetryRaf = 0
  }
}

function scheduleLinkedGoodsBackHeroRetry(attempt = 0, onSuccess) {
  cancelLinkedGoodsBackHeroRetry()
  linkedGoodsBackHeroRetryRaf = window.requestAnimationFrame(() => {
    linkedGoodsBackHeroRetryRaf = 0
    const played = playGoodsHeroBack({
      currentPath: route.fullPath,
      resolveTargetEl: resolveLinkedGoodsCover
    })
    if (played) {
      // Animation started, show media after it completes
      const backDuration = getHeroBackDurationMs()
      window.setTimeout(() => {
        coverMediaVisible.value = true
        revealGalleryWhenPhotosReady(90)
      }, Math.max(0, backDuration + 40))
      if (typeof onSuccess === 'function') onSuccess()
      return
    }
    if (!hasPendingGoodsHeroBack(route.fullPath)) {
      return
    }
    if (attempt + 1 >= 20) {
      coverMediaVisible.value = true
      revealGalleryWhenPhotosReady(80)
      return
    }
    scheduleLinkedGoodsBackHeroRetry(attempt + 1, onSuccess)
  })
}

function tryPlayLinkedGoodsBackHero() {
  const played = playGoodsHeroBack({
    currentPath: route.fullPath,
    resolveTargetEl: resolveLinkedGoodsCover
  })
  if (played) {
    // Animation started, show media after it completes
    const backDuration = getHeroBackDurationMs()
    window.setTimeout(() => {
      coverMediaVisible.value = true
      revealGalleryWhenPhotosReady(90)
    }, Math.max(0, backDuration + 40))
  } else if (hasPendingGoodsHeroBack(route.fullPath)) {
    scheduleLinkedGoodsBackHeroRetry(0)
  } else {
    // No animation, show media immediately
    coverMediaVisible.value = true
    revealGalleryWhenPhotosReady(80)
  }
}
</script>

<style scoped>
.event-detail-page {
  height: 100dvh;
  overflow: hidden;
  background: var(--app-bg-gradient);
}

.event-detail-page--entry-lock .page-body {
  overflow: hidden;
  overscroll-behavior: none;
  touch-action: none;
}

.event-detail-page .page-body {
  width: min(100%, 2048px);
  margin: 0 auto;
  padding: min(env(safe-area-inset-top), 4px) var(--page-padding) 120px;
  overscroll-behavior-y: contain;
  -ms-overflow-style: none;
  scrollbar-width: none;
  overflow-x: hidden;
}

.event-detail-page .page-body::-webkit-scrollbar {
  width: 0;
  height: 0;
  display: none;
}

.detail-shell {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 24px;
}

.hero-card,
.info-card,
.note-card,
.expense-card,
.gallery-card,
.linked-goods-card {
  background: var(--app-surface);
  box-shadow: var(--app-shadow);
}

.cover-stage {
  display: flex;
  flex-direction: column;
  gap: 16px;
  min-width: 0;
}

.cover-card {
  width: 100%;
  aspect-ratio: 4 / 4.6;
  border-radius: var(--radius-card);
  overflow: hidden;
  background: linear-gradient(180deg, #2a2d35, #1d2028);
  box-shadow: var(--app-shadow);
}

.event-cover-media--hero-hidden {
  opacity: 0;
}

.cover-card--empty {
  display: flex;
  align-items: center;
  justify-content: center;
  background: linear-gradient(180deg, #2c2f38, #242731);
}

:deep(.cover-card__img) {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}

.cover-card__fallback {
  color: rgba(255, 255, 255, 0.88);
  font-size: 84px;
  font-weight: 700;
  letter-spacing: -0.06em;
}

.gallery-card {
  padding: 12px;
  border-radius: 30px;
  min-width: 0;
  overflow: hidden;
}

.hero-card {
  padding: 28px;
  border-radius: 32px;
}

.hero-card__meta {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
}

.hero-chip {
  display: inline-flex;
  align-items: center;
  min-height: 34px;
  padding: 0 14px;
  border-radius: var(--radius-pill);
  font-size: var(--font-body);
  font-weight: 700;
}

.type-exhibition { background: rgba(90, 120, 250, 0.12); color: #355be0; }
.type-concert { background: rgba(250, 149, 90, 0.14); color: #d26f20; }
.type-market { background: rgba(250, 149, 90, 0.14); color: #d26f20; }
.type-exchange { background: rgba(50, 200, 140, 0.14); color: #188f63; }
.type-other { background: rgba(142, 142, 147, 0.14); color: #6a6e77; }
.type-custom { background: rgba(150, 100, 250, 0.14); color: #7c4dcc; }

.hero-chip--tag {
  background: rgba(120, 100, 255, 0.1);
  color: #7864ff;
}

.hero-chip,
.hero-date,
.hero-title,
.hero-price__label,
.hero-price__currency,
.hero-price__amount,
.section-label,
.section-title,
.info-label,
.info-value,
.note-body,
.linked-goods-card__name,
.cover-card__fallback,
.dialog-title,
.dialog-message {
  -webkit-user-select: text;
  -moz-user-select: text;
  -ms-user-select: text;
  user-select: text;
}

.hero-date {
  color: var(--app-text-tertiary);
  font-size: var(--font-body);
}

.hero-title {
  margin-top: 16px;
  color: var(--app-text);
  font-size: var(--font-display);
  font-weight: 700;
  line-height: 1.35;
  letter-spacing: -0.04em;
}

.hero-price {
  margin-top: 18px;
}

.hero-price__label,
.section-label,
.info-label {
  color: var(--app-text-tertiary);
}

.hero-price__label {
  font-size: var(--font-body);
}

.hero-price__value {
  display: flex;
  align-items: baseline;
  gap: 4px;
  margin-top: 8px;
}

.hero-price__currency {
  color: var(--app-text);
  font-size: var(--font-title-lg);
  font-weight: 600;
}

.hero-price__amount {
  color: var(--app-text);
  font-size: 30px;
  font-weight: 700;
  letter-spacing: -0.05em;
}

.info-section,
.note-section,
.track-section,
.linked-section,
.uploader-section {
  margin-top: 18px;
}

.uploader-grid {
  display: grid;
  gap: 10px;
  grid-template-columns: repeat(2, minmax(0, 1fr));
}

.uploader-card {
  display: flex;
  align-items: center;
  gap: 12px;
  min-width: 0;
  padding: 12px;
  border-radius: var(--radius-large);
  background: var(--app-surface);
  box-shadow: var(--app-shadow);
  color: var(--app-text);
  text-decoration: none;
  transition: transform 160ms ease;
}

.uploader-card:active {
  transform: scale(0.98);
}

.uploader-card__avatar {
  flex-shrink: 0;
  width: 48px;
  height: 48px;
  border-radius: 50%;
  background: var(--app-surface-soft);
  color: var(--app-text-secondary);
  font-size: var(--font-title);
  font-weight: 700;
}

.uploader-card__body {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.uploader-card__name {
  font-size: var(--font-body-lg);
  font-weight: 700;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.uploader-card__meta,
.uploader-card__official,
.uploader-card__sign {
  color: var(--app-text-tertiary);
  font-size: var(--font-small);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.uploader-card__official {
  color: #f08a24;
}

.uploader-card__sign {
  color: var(--app-text-secondary);
}

.uploader-card__arrow {
  flex-shrink: 0;
  width: 16px;
  height: 16px;
  stroke: var(--app-text-tertiary);
  stroke-width: 2;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.section-head {
  margin-bottom: 14px;
}

.section-head--toggle {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.section-label {
  font-size: var(--font-small);
  letter-spacing: 0.08em;
  text-transform: uppercase;
}

.section-title {
  margin-top: 4px;
  color: var(--app-text);
  font-size: var(--font-title-xl);
  font-weight: 700;
  letter-spacing: -0.03em;
}

.section-toggle-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 38px;
  padding: 0 14px;
  border: none;
  border-radius: var(--radius-pill);
  background: var(--app-surface-soft);
  color: var(--app-text);
  font-size: var(--font-body);
  font-weight: 700;
  flex-shrink: 0;
}

.section-toggle-btn__icon--expanded {
  transform: rotate(180deg);
}

.section-toggle-btn svg {
  width: 16px;
  height: 16px;
  stroke: currentColor;
  stroke-width: 2.5;
  stroke-linecap: round;
  stroke-linejoin: round;
  transition: transform 160ms ease;
}

.info-card {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
  padding: 12px;
  border-radius: var(--radius-large);
}

.info-tile {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 18px;
  border-radius: var(--radius-large);
  background: var(--app-surface-soft);
}

.info-label {
  font-size: var(--font-body);
}

.info-value {
  color: var(--app-text);
  font-size: var(--font-title);
  font-weight: 700;
  line-height: 1.5;
  word-break: break-word;
}

.note-card {
  padding: 24px;
  border-radius: var(--radius-large);
}

.note-body {
  color: var(--app-text-secondary);
  font-size: var(--font-subtitle);
  line-height: 1.85;
  white-space: pre-wrap;
}

.note-body--markdown {
  white-space: normal;
  word-break: break-word;
  user-select: text;
  -webkit-user-select: text;
}

.note-body--markdown :deep(> :first-child) {
  margin-top: 0;
}

.note-body--markdown :deep(> :last-child) {
  margin-bottom: 0;
}

.note-body--markdown :deep(p),
.note-body--markdown :deep(ul),
.note-body--markdown :deep(ol),
.note-body--markdown :deep(blockquote),
.note-body--markdown :deep(pre),
.note-body--markdown :deep(h1),
.note-body--markdown :deep(h2),
.note-body--markdown :deep(h3),
.note-body--markdown :deep(h4),
.note-body--markdown :deep(h5),
.note-body--markdown :deep(h6),
.note-body--markdown :deep(hr) {
  margin: 0 0 12px;
}

.note-body--markdown :deep(h1),
.note-body--markdown :deep(h2),
.note-body--markdown :deep(h3),
.note-body--markdown :deep(h4),
.note-body--markdown :deep(h5),
.note-body--markdown :deep(h6) {
  color: var(--app-text);
  line-height: 1.35;
  font-weight: 700;
}

.note-body--markdown :deep(h1) { font-size: var(--font-display); }
.note-body--markdown :deep(h2) { font-size: var(--font-title-xl); }
.note-body--markdown :deep(h3) { font-size: var(--font-title-lg); }
.note-body--markdown :deep(h4) { font-size: var(--font-title); }
.note-body--markdown :deep(h5),
.note-body--markdown :deep(h6) { font-size: var(--font-title); }

.note-body--markdown :deep(p) {
  white-space: pre-wrap;
}

.note-body--markdown :deep(ul),
.note-body--markdown :deep(ol) {
  padding-left: 22px;
}

.note-body--markdown :deep(ul) {
  list-style: disc;
  list-style-position: outside;
}

.note-body--markdown :deep(ol) {
  list-style: decimal;
  list-style-position: outside;
}

.note-body--markdown :deep(li) {
  display: list-item;
}

.note-body--markdown :deep(li.task-list-item) {
  list-style: none;
}

.note-body--markdown :deep(li + li) {
  margin-top: 6px;
}

.note-body--markdown :deep(blockquote) {
  padding: 10px 14px;
  border-left: 3px solid rgba(20, 20, 22, 0.14);
  border-radius: 0 var(--radius-xs) var(--radius-xs) 0;
  background: rgba(20, 20, 22, 0.04);
  color: var(--app-text-secondary);
}

.note-body--markdown :deep(pre) {
  padding: 12px 14px;
  border-radius: var(--radius-small);
  background: rgba(20, 20, 22, 0.06);
  overflow-x: auto;
}

.note-body--markdown :deep(code) {
  padding: 0.15em 0.35em;
  border-radius: var(--radius-xxs);
  background: rgba(20, 20, 22, 0.08);
  font-size: 0.95em;
}

.note-body--markdown :deep(pre code) {
  padding: 0;
  background: transparent;
}

.note-body--markdown :deep(hr) {
  border: none;
  border-top: 1px solid rgba(20, 20, 22, 0.12);
}

.note-body--markdown :deep(a) {
  color: #2563eb;
  text-decoration: underline;
  text-underline-offset: 2px;
}



.expense-section {
  margin-top: 18px;
}

.expense-card {
  padding: 20px 22px;
  border-radius: var(--radius-large);
  display: grid;
  gap: 14px;
}

.expense-card__summary {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
}

.expense-card__summary span {
  color: var(--app-text-tertiary);
  font-size: var(--font-body);
}

.expense-card__summary strong {
  color: var(--app-text);
  font-size: var(--font-display);
  font-weight: 700;
  letter-spacing: -0.04em;
}

.expense-list {
  display: grid;
  gap: 10px;
}

.expense-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 12px 14px;
  border-radius: var(--radius-card);
  background: color-mix(in srgb, var(--app-surface-soft) 92%, var(--app-surface));
}

.expense-row__copy {
  min-width: 0;
}

.expense-row__copy strong {
  color: var(--app-text);
  font-size: var(--font-body-lg);
  font-weight: 600;
  word-break: break-word;
}

.expense-row__amount {
  color: var(--app-text);
  font-size: var(--font-body-lg);
  font-weight: 700;
  flex-shrink: 0;
}

.linked-goods-grid {
  display: grid;
  gap: 14px;
  grid-template-columns: repeat(5, minmax(0, 1fr));
}

.linked-goods-card {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 10px;
  border-radius: var(--radius-large);
  text-decoration: none;
  color: var(--app-text);
}

.linked-goods-card:active {
  transform: scale(0.96);
}

.linked-goods-card__media {
  width: 100%;
  aspect-ratio: 1 / 1;
  border-radius: var(--radius-small);
  overflow: hidden;
}

.linked-goods-card__img,
.linked-goods-card__placeholder {
  width: 100%;
  height: 100%;
  border-radius: var(--radius-small);
}

.linked-goods-card__img {
  display: block;
  background: var(--app-surface-soft);
  object-fit: cover;
}

.linked-goods-card__placeholder {
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--cover-tone);
  color: var(--cover-tone-text);
  font-size: var(--font-display);
  font-weight: 700;
}

.linked-goods-card__name {
  font-size: var(--font-body);
  font-weight: 600;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.nav-icon-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: var(--icon-button-size);
  height: var(--icon-button-size);
  border: none;
  border-radius: 50%;
  background: var(--app-glass);
  border: 1px solid var(--app-glass-border);
  box-shadow: var(--app-shadow);
  color: var(--app-text);
}

.nav-icon-btn.danger {
  color: #d15353;
}

.nav-icon-btn svg {
  width: 18px;
  height: 18px;
  stroke: currentColor;
  stroke-width: 2;
  stroke-linecap: round;
  stroke-linejoin: round;
}

/* 外壳由 AppSheet 提供；此处只保留内容样式 */
.dialog-title {
  margin: 0 0 8px;
  color: var(--app-text);
  font-size: var(--font-title-lg);
  font-weight: 700;
}

.dialog-message {
  margin: 0 0 20px;
  color: var(--app-text-secondary);
  font-size: var(--font-body-lg);
  line-height: 1.6;
}

.dialog-actions {
  display: flex;
  gap: 10px;
}

.dialog-btn {
  flex: 1;
  height: 46px;
  border: none;
  border-radius: var(--radius-medium);
  background: var(--app-surface-soft);
  color: var(--app-text);
  font-size: var(--font-subtitle);
  font-weight: 600;
}

.dialog-btn.danger {
  background: #16171b;
  color: #ffffff;
}

.empty-wrap {
  padding-top: 40px;
}

@media (min-width: 900px) {
  .detail-shell {
    grid-template-columns: clamp(280px, 42%, 480px) 1fr;
    align-items: start;
    column-gap: 28px;
  }

  .media-column {
    position: sticky;
    top: 0;
    min-width: 0;
  }

  .info-card {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }

  .linked-goods-grid {
    grid-template-columns: repeat(5, minmax(0, 1fr));
  }
}

@media (min-width: 1280px) {
  .linked-goods-grid {
    grid-template-columns: repeat(6, minmax(0, 1fr));
  }
}

@media (max-width: 899px) {
}

@media (max-width: 720px) {
  .info-card {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .linked-goods-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .uploader-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}

</style>
