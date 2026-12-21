<template>
  <div v-if="canShowReport" class="page annual-page" :class="[`annual-page--tone-${activeTone}`, { 'annual-page--empty': !report.hasData }]">
    <div class="annual-backdrop" aria-hidden="true">
      <span class="annual-backdrop__blob annual-backdrop__blob--a" />
      <span class="annual-backdrop__blob annual-backdrop__blob--b" />
    </div>

    <header class="annual-topbar">
      <button class="annual-icon-btn" type="button" :aria-label="t('common.aria.back')" @click="goBack">
        <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M15 18L9 12L15 6" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
      </button>
      <button class="annual-year-pill" type="button" :disabled="availableYears.length <= 1" @click="openYearSheet">
        <span>{{ activeYear }}</span>
        <svg v-if="availableYears.length > 1" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M6 9l6 6 6-6" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
      </button>
      <button
        class="annual-icon-btn"
        type="button"
        :aria-label="t('annual.poster.previewTitle')"
        :disabled="!report.hasData"
        @click="openPoster"
      >
        <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <rect x="4" y="4" width="16" height="16" rx="4" stroke="currentColor" stroke-width="1.8" />
          <circle cx="9" cy="10" r="1.6" fill="currentColor" />
          <path d="M5.5 17.5l4.2-4.4 3.1 3 2.2-2.1 3.5 3.5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
      </button>
    </header>

    <div v-if="report.hasData" class="annual-progress">
      <button
        v-for="(slide, index) in slides"
        :key="slide.key"
        type="button"
        tabindex="-1"
        :class="['annual-progress__seg', { 'is-active': index === slideIndex, 'is-done': index < slideIndex }]"
        @click="slideIndex = index"
      />
    </div>

    <!-- 空状态 -->
    <main v-if="!report.hasData" class="annual-empty">
      <div class="annual-empty__orb" aria-hidden="true">✦</div>
      <p class="annual-empty__year">{{ activeYear }}</p>
      <h1 class="annual-empty__title">{{ t('annual.emptyTitle') }}</h1>
      <p class="annual-empty__desc">{{ t('annual.emptyDesc') }}</p>
      <button class="annual-btn annual-btn--ghost" type="button" @click="goBack">{{ t('annual.finaleClose') }}</button>
    </main>

    <!-- 故事流 -->
    <main
      v-else
      class="annual-stage"
      @touchstart.passive="onTouchStart"
      @touchend="onTouchEnd"
      @wheel.passive="onWheel"
    >
      <div class="annual-track" :style="{ transform: `translate3d(-${slideIndex * 100}%, 0, 0)` }">
        <section
          v-for="(slide, index) in slides"
          :key="slide.key"
          class="annual-slide"
          :aria-hidden="index !== slideIndex"
        >
          <div v-if="index === slideIndex" :class="['annual-slide__inner', `annual-slide__inner--${slide.key}`]">
            <!-- 封面 -->
            <template v-if="slide.key === 'cover'">
              <p class="annual-kicker annual-anim" style="--i: 0">{{ t('annual.coverKicker') }}</p>
              <div class="annual-cover__year annual-anim" style="--i: 1">{{ activeYear }}</div>
              <h1 class="annual-cover__title annual-anim" style="--i: 2">{{ t('annual.coverTitle') }}</h1>
              <p class="annual-cover__subtitle annual-anim" style="--i: 3">{{ t('annual.coverSubtitle') }}</p>
              <div class="annual-cover__stats annual-anim" style="--i: 4">
                <span>{{ t('annual.unitItems', { count: report.overview.quantity }) }}</span>
                <span class="annual-dot" />
                <span>¥{{ formatMoney(report.overview.totalSpent) }}</span>
              </div>
              <p class="annual-cover__hint annual-anim" style="--i: 5">{{ t('annual.coverHint') }}</p>
            </template>

            <!-- 年度花费 -->
            <template v-else-if="slide.key === 'spend'">
              <p class="annual-kicker annual-anim" style="--i: 0">{{ t('annual.spendKicker') }}</p>
              <h2 class="annual-title annual-anim" style="--i: 1">{{ t('annual.spendTitle') }}</h2>
              <div class="annual-hero-number annual-anim" style="--i: 2">
                <span class="annual-currency">¥</span>{{ formatMoney(report.overview.totalSpent) }}
              </div>
              <div class="annual-stat-grid annual-anim" style="--i: 3">
                <div class="annual-stat-card">
                  <span class="annual-stat-card__label">{{ t('annual.spendItems') }}</span>
                  <strong>{{ t('annual.unitItems', { count: report.overview.quantity }) }}</strong>
                </div>
                <div class="annual-stat-card">
                  <span class="annual-stat-card__label">{{ t('annual.spendEntries') }}</span>
                  <strong>{{ t('annual.unitEntries', { count: report.overview.itemCount }) }}</strong>
                </div>
                <div class="annual-stat-card">
                  <span class="annual-stat-card__label">{{ t('annual.spendMonthlyAvg') }}</span>
                  <strong>¥{{ formatMoney(report.overview.monthlyAverage) }}</strong>
                </div>
                <div class="annual-stat-card">
                  <span class="annual-stat-card__label">{{ t('annual.spendActiveDays') }}</span>
                  <strong>{{ t('annual.unitDays', { count: report.overview.activeDays }) }}</strong>
                </div>
              </div>
            </template>

            <!-- 月度花费 -->
            <template v-else-if="slide.key === 'monthly'">
              <p class="annual-kicker annual-anim" style="--i: 0">{{ t('annual.monthlyKicker') }}</p>
              <h2 class="annual-title annual-anim" style="--i: 1">{{ t('annual.monthlyTitle') }}</h2>
              <div class="annual-monthly__peak annual-anim" style="--i: 2">
                <span class="annual-monthly__month">{{ t('annual.monthlyPeak', { month: report.overview.peakMonth.month }) }}</span>
                <span class="annual-monthly__amount">{{ t('annual.monthlyPeakAmount', { amount: formatMoney(report.overview.peakMonth.amount) }) }}</span>
              </div>
              <div class="annual-bars annual-anim" style="--i: 3">
                <div
                  v-for="bucket in report.monthlySpending"
                  :key="bucket.month"
                  :class="['annual-bars__col', { 'is-peak': bucket.month === report.overview.peakMonth.month }]"
                >
                  <span class="annual-bars__value" v-if="bucket.month === report.overview.peakMonth.month">¥{{ formatMoney(bucket.amount) }}</span>
                  <span class="annual-bars__bar" :style="{ height: barHeight(bucket.amount) }" />
                  <span class="annual-bars__label">{{ bucket.month }}</span>
                </div>
              </div>
            </template>

            <!-- 本命 IP -->
            <template v-else-if="slide.key === 'ip'">
              <p class="annual-kicker annual-anim" style="--i: 0">{{ t('annual.topIpKicker') }}</p>
              <h2 class="annual-title annual-anim" style="--i: 1">{{ t('annual.topIpTitle') }}</h2>
              <div class="annual-favorite annual-anim" style="--i: 2">
                <span class="annual-favorite__crown">#1</span>
                <strong class="annual-favorite__name">{{ report.topIps[0].name }}</strong>
                <span class="annual-favorite__meta">{{ t('annual.unitItems', { count: report.topIps[0].quantity }) }} · ¥{{ formatMoney(report.topIps[0].spend) }}</span>
                <div v-if="favoriteIpGoods.length > 0" class="annual-favorite__goods">
                  <div class="annual-favorite__goods-head">
                    <span class="annual-favorite__goods-label">{{ t('annual.relatedGoods') }}</span>
                    <button class="annual-refresh-btn" type="button" @click="refreshGoods" :aria-label="t('annual.refreshGoods')">
                      ↻ {{ t('annual.refresh') }}
                    </button>
                  </div>
                  <div class="annual-favorite__goods-grid">
                    <div v-for="goods in favoriteIpGoods" :key="`ip-${goods.id}`" class="annual-favorite__goods-cover" :title="goods.name">
                      <LazyCachedImage
                        :src="goods.image"
                        :alt="goods.name || report.topIps[0].name"
                        class="annual-favorite__goods-img"
                        :thumb-max-size="180"
                      />
                    </div>
                  </div>
                </div>
              </div>
              <ol v-if="report.topIps.length > 1" class="annual-rank-list annual-anim" style="--i: 3">
                <li v-for="(entry, index) in report.topIps.slice(1)" :key="entry.name" class="annual-rank-list__item">
                  <span class="annual-rank-list__index">#{{ index + 2 }}</span>
                  <span class="annual-rank-list__name">{{ entry.name }}</span>
                  <span class="annual-rank-list__value">{{ t('annual.unitItems', { count: entry.quantity }) }}</span>
                </li>
              </ol>
            </template>

            <!-- 本命角色 -->
            <template v-else-if="slide.key === 'character'">
              <p class="annual-kicker annual-anim" style="--i: 0">{{ t('annual.topCharacterKicker') }}</p>
              <h2 class="annual-title annual-anim" style="--i: 1">{{ t('annual.topCharacterTitle') }}</h2>
              <div class="annual-favorite annual-anim" style="--i: 2">
                <span class="annual-favorite__crown">#1</span>
                <strong class="annual-favorite__name">{{ report.topCharacters[0].name }}</strong>
                <span class="annual-favorite__meta">{{ t('annual.unitItems', { count: report.topCharacters[0].quantity }) }}</span>
                <div v-if="favoriteCharacterGoods.length > 0" class="annual-favorite__goods">
                  <div class="annual-favorite__goods-head">
                    <span class="annual-favorite__goods-label">{{ t('annual.relatedGoods') }}</span>
                    <button class="annual-refresh-btn" type="button" @click="refreshGoods" :aria-label="t('annual.refreshGoods')">
                      ↻ {{ t('annual.refresh') }}
                    </button>
                  </div>
                  <div class="annual-favorite__goods-grid">
                    <div v-for="goods in favoriteCharacterGoods" :key="`character-${goods.id}`" class="annual-favorite__goods-cover" :title="goods.name">
                      <LazyCachedImage
                        :src="goods.image"
                        :alt="goods.name || report.topCharacters[0].name"
                        class="annual-favorite__goods-img"
                        :thumb-max-size="180"
                      />
                    </div>
                  </div>
                </div>
              </div>
              <ol v-if="report.topCharacters.length > 1" class="annual-rank-list annual-anim" style="--i: 3">
                <li v-for="(entry, index) in report.topCharacters.slice(1)" :key="entry.name" class="annual-rank-list__item">
                  <span class="annual-rank-list__index">#{{ index + 2 }}</span>
                  <span class="annual-rank-list__name">{{ entry.name }}</span>
                  <span class="annual-rank-list__value">{{ t('annual.unitItems', { count: entry.quantity }) }}</span>
                </li>
              </ol>
            </template>

            <!-- 最贵的一件 -->
            <template v-else-if="slide.key === 'expensive'">
              <p class="annual-kicker annual-anim" style="--i: 0">{{ t('annual.mostExpensiveKicker') }}</p>
              <h2 class="annual-title annual-anim" style="--i: 1">{{ t('annual.mostExpensiveTitle') }}</h2>
              <div class="annual-expensive annual-anim" style="--i: 2">
                <div class="annual-expensive__cover">
                  <LazyCachedImage
                    v-if="expensiveCover"
                    :src="expensiveCover"
                    :alt="report.mostExpensive.item.name"
                    class="annual-expensive__img"
                  />
                  <span v-else class="annual-expensive__initial">{{ initialOf(report.mostExpensive.item.name) }}</span>
                </div>
                <p class="annual-expensive__name">{{ report.mostExpensive.item.name }}</p>
                <p class="annual-expensive__meta">
                  {{ [report.mostExpensive.item.ip, report.mostExpensive.item.category].filter(Boolean).join(' · ') }}
                </p>
                <strong class="annual-expensive__amount">¥{{ formatMoney(report.mostExpensive.amount) }}</strong>
              </div>
            </template>

            <!-- 吃谷日历 -->
            <template v-else-if="slide.key === 'calendar'">
              <p class="annual-kicker annual-anim" style="--i: 0">{{ t('annual.calendarKicker') }}</p>
              <h2 class="annual-title annual-anim" style="--i: 1">{{ t('annual.calendarTitle', { days: report.calendar.activeDays }) }}</h2>
              <div class="annual-months annual-anim" style="--i: 2">
                <div
                  v-for="(count, index) in report.calendar.monthlyQuantity"
                  :key="index"
                  :class="['annual-months__cell', monthIntensityClass(count)]"
                >
                  <span class="annual-months__label">{{ t('annual.monthShort', { month: index + 1 }) }}</span>
                  <strong class="annual-months__count">{{ count }}</strong>
                </div>
              </div>
              <div v-if="report.calendar.busiestDay" class="annual-busiest annual-anim" style="--i: 3">
                <span class="annual-busiest__label">{{ t('annual.calendarBusiest') }}</span>
                <strong class="annual-busiest__value">
                  {{ t('annual.calendarBusiestValue', { date: report.calendar.busiestDay.date, count: report.calendar.busiestDay.count }) }}
                </strong>
              </div>
            </template>

            <!-- 出谷战绩 -->
            <template v-else-if="slide.key === 'resale'">
              <p class="annual-kicker annual-anim" style="--i: 0">{{ t('annual.resaleKicker') }}</p>
              <h2 class="annual-title annual-anim" style="--i: 1">{{ t('annual.resaleTitle') }}</h2>
              <div class="annual-hero-number annual-anim" style="--i: 2">
                <span class="annual-currency">¥</span>{{ formatMoney(report.resale.recoveredTotal) }}
              </div>
              <p class="annual-hero-caption annual-anim" style="--i: 3">{{ t('annual.resaleRecovered') }}</p>
              <div class="annual-stat-grid annual-stat-grid--two annual-anim" style="--i: 4">
                <div class="annual-stat-card">
                  <span class="annual-stat-card__label">{{ t('annual.resaleProfit') }}</span>
                  <strong :class="profitClass(report.resale.profitTotal)">{{ formatSigned(report.resale.profitTotal) }}</strong>
                </div>
                <div class="annual-stat-card">
                  <span class="annual-stat-card__label">{{ t('annual.resaleSold') }}</span>
                  <strong>{{ t('annual.unitItems', { count: report.resale.soldCount }) }}</strong>
                </div>
              </div>
            </template>

            <!-- 活动与充值 -->
            <template v-else-if="slide.key === 'extra'">
              <p class="annual-kicker annual-anim" style="--i: 0">{{ t('annual.extraKicker') }}</p>
              <h2 class="annual-title annual-anim" style="--i: 1">{{ t('annual.extraTitle') }}</h2>
              <div v-if="eventCovers.length > 0" class="annual-event-toolbar annual-anim" style="--i: 2">
                <span>{{ t('annual.extraEvents') }}</span>
                <button class="annual-refresh-btn" type="button" @click="refreshEvents" :aria-label="t('annual.refreshEvents')">
                  ↻ {{ t('annual.refresh') }}
                </button>
              </div>
              <div
                v-if="eventCovers.length > 0"
                class="annual-event-gallery annual-anim"
                style="--i: 3"
              >
                <figure
                  v-for="(cover, index) in eventCovers"
                  :key="`${cover.id || cover.name || 'event'}-${index}`"
                  class="annual-event-cover"
                  :title="cover.name"
                >
                  <LazyCachedImage
                    :src="cover.cover"
                    :alt="cover.name || t('annual.extraEvents')"
                    class="annual-event-cover__img"
                    :thumb-max-size="220"
                  />
                  <figcaption v-if="cover.rating != null" class="annual-event-cover__rating">
                    ★ {{ cover.rating.toFixed(1) }}
                  </figcaption>
                </figure>
              </div>
              <div v-if="extraEventCount > 0" class="annual-extra-card annual-anim" style="--i: 3">
                <span class="annual-extra-card__label">{{ t('annual.extraEvents') }}</span>
                <strong class="annual-extra-card__value">{{ t('annual.unitEvents', { count: extraEventCount }) }}</strong>
                <p v-if="eventNames.length > 0" class="annual-extra-card__meta">{{ eventNames.join(' · ') }}</p>
              </div>
              <div v-if="extraRechargeCount > 0" class="annual-extra-card annual-anim" style="--i: 4">
                <span class="annual-extra-card__label">{{ t('annual.extraRecharge') }}</span>
                <strong class="annual-extra-card__value">¥{{ formatMoney(report.recharge.totalAmount) }}</strong>
                <p v-if="report.recharge.topGame" class="annual-extra-card__meta">
                  {{ t('annual.extraRechargeTop', { name: report.recharge.topGame.name }) }}
                </p>
              </div>
            </template>

            <!-- 尾声 -->
            <template v-else-if="slide.key === 'finale'">
              <p class="annual-kicker annual-anim" style="--i: 0">{{ t('annual.finaleKicker') }}</p>
              <h2 class="annual-title annual-anim" style="--i: 1">{{ t('annual.finaleTitle') }}</h2>
              <div class="annual-persona annual-anim" style="--i: 2">
                <strong class="annual-persona__title">{{ t(`annual.persona.${report.persona}.title`) }}</strong>
                <p class="annual-persona__desc">{{ t(`annual.persona.${report.persona}.desc`) }}</p>
              </div>
              <div class="annual-finale-actions annual-anim" style="--i: 3">
                <button class="annual-btn annual-btn--primary" type="button" @click="openPoster">
                  {{ t('annual.finalePoster') }}
                </button>
                <button class="annual-btn annual-btn--ghost" type="button" @click="restart">
                  {{ t('annual.finaleRedo') }}
                </button>
              </div>
            </template>
          </div>
        </section>
      </div>
    </main>

    <footer v-if="report.hasData" class="annual-footer">
      <button
        class="annual-nav-btn"
        type="button"
        :aria-label="t('annual.prevSlide')"
        :disabled="slideIndex === 0"
        @click="goPrev"
      >
        <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M15 18L9 12L15 6" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
      </button>
      <span class="annual-footer__counter">{{ slideIndex + 1 }} / {{ slides.length }}</span>
      <button
        class="annual-nav-btn"
        type="button"
        :aria-label="t('annual.nextSlide')"
        :disabled="slideIndex >= slides.length - 1"
        @click="goNext"
      >
        <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M9 6l6 6-6 6" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
      </button>
    </footer>

    <!-- 年份选择 -->
    <AppSheet
      :model-value="showYearSheet"
      sheet-class="annual-sheet"
      @update:model-value="(value) => { if (!value) showYearSheet = false }"
    >
      <p class="annual-sheet__title">{{ t('annual.yearSelectTitle') }}</p>
      <div class="annual-sheet__years">
        <button
          v-for="option in availableYears"
          :key="option"
          type="button"
          :class="['annual-year-option', { 'is-active': option === activeYear }]"
          @click="selectYear(option)"
        >
          {{ t('annual.yearOption', { year: option }) }}
        </button>
      </div>
      <button class="annual-sheet__cancel" type="button" @click="showYearSheet = false">{{ t('annual.finaleClose') }}</button>
    </AppSheet>

    <!-- 海报预览 -->
    <AppSheet
      :model-value="showPosterSheet"
      sheet-class="annual-poster-sheet"
      @update:model-value="(value) => { if (!value) showPosterSheet = false }"
      @closed="onPosterSheetClosed"
    >
      <div class="annual-poster">
        <p class="annual-poster__title">{{ t('annual.poster.previewTitle') }}</p>
        <div class="annual-poster__variants" role="group" :aria-label="t('annual.poster.variantLabel')">
          <button
            type="button"
            :class="['annual-variant-btn', { 'is-active': posterVariant === 'light' }]"
            @click="setPosterVariant('light')"
          >
            {{ t('annual.poster.variantLight') }}
          </button>
          <button
            type="button"
            :class="['annual-variant-btn', { 'is-active': posterVariant === 'dark' }]"
            @click="setPosterVariant('dark')"
          >
            {{ t('annual.poster.variantDark') }}
          </button>
        </div>
        <div class="annual-poster__frame">
          <img
            v-if="posterDataUrl"
            :src="posterDataUrl"
            :alt="t('annual.poster.previewTitle')"
            class="annual-poster__img"
            :class="{ 'is-generating': posterGenerating }"
          />
          <div v-else class="annual-poster__placeholder">
            <span v-if="posterGenerating">{{ t('annual.poster.generating') }}</span>
            <span v-else>{{ posterError || t('annual.poster.failed') }}</span>
          </div>
        </div>
        <div class="annual-poster__actions">
          <button class="annual-btn annual-btn--primary" type="button" :disabled="posterGenerating || !posterDataUrl" @click="savePosterImage">
            {{ posterSaved ? t('annual.poster.saved') : t('annual.poster.save') }}
          </button>
          <button class="annual-btn annual-btn--ghost" type="button" :disabled="posterGenerating || !posterDataUrl" @click="sharePosterImage">
            {{ posterShared ? t('annual.poster.shared') : t('annual.poster.share') }}
          </button>
        </div>
      </div>
    </AppSheet>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { Capacitor } from '@capacitor/core'
import { Directory, Filesystem } from '@capacitor/filesystem'
import { Share } from '@capacitor/share'
import { useGoodsStore } from '@/stores/goods'
import { useRechargeStore } from '@/stores/recharge'
import { useEventsStore } from '@/stores/events'
import { useSyncStore } from '@/stores/sync'
import { buildAnnualReport } from '@/utils/goods/annualReport'
import { isAnnualReportEnabled, getAnnualReportAllowedYears } from '@/services/annualReportConfigService'
import { showGlobalToast } from '@/utils/globalToast'
import { getPrimaryGoodsImageUrl } from '@/utils/goods/images'
import { buildAnnualPosterDataUrl } from '@/utils/share/annualPoster'
import { useDialogBackButton } from '@/composables/useDialogBackButton'
import { runManageBackNavigation } from '@/utils/routeTransition'
import AppSheet from '@/components/common/AppSheet.vue'
import LazyCachedImage from '@/components/image/LazyCachedImage.vue'

const { t } = useI18n()
const router = useRouter()
const goodsStore = useGoodsStore()
const rechargeStore = useRechargeStore()
const eventsStore = useEventsStore()
const syncStore = useSyncStore()

const goodsList = computed(() => goodsStore.collectionViewList || [])
const rechargeRecords = computed(() => rechargeStore.activeRecords || [])
const eventsList = computed(() => eventsStore.activeList || [])

const now = new Date()
const currentYear = now.getFullYear()

const annualReportEnabled = computed(() => isAnnualReportEnabled(syncStore.annualReportConfig))
const annualReportConfigLoaded = computed(() => syncStore.annualReportConfigLoaded)
// 默认不显示：必须已读到云端配置且 enabled === true
const canShowReport = computed(() => annualReportConfigLoaded.value && annualReportEnabled.value)

// 可选年份完全由云端配置决定；启用但未配置年份时默认只开放当年
const availableYears = computed(() => {
  const years = getAnnualReportAllowedYears(syncStore.annualReportConfig, now)
  return [...years].sort((a, b) => b - a)
})

function pickInitialYear() {
  const years = availableYears.value
  if (years.includes(currentYear)) return currentYear
  return years[0] || currentYear
}

const activeYear = ref(pickInitialYear())
const goodsRefreshKey = ref(0)
const eventRefreshKey = ref(0)

// 云端配置变化：年份收窄时回落到允许的年份
watch(availableYears, (years) => {
  if (!years.includes(activeYear.value)) {
    activeYear.value = years[0] || currentYear
    slideIndex.value = 0
    posterVariantTouched.value = false
    resetPoster()
  }
})

// 数据首次加载完成后：若当前年份无数据而其他允许年份有，自动切到有数据的年份（只做一次）
const dataReady = computed(() => Boolean(goodsStore.isReady && rechargeStore.isReady && eventsStore.isReady))
let initialYearAutoPicked = false
watch(dataReady, (ready) => {
  if (!ready || initialYearAutoPicked) return
  initialYearAutoPicked = true
  if (report.value.hasData) return
  const candidate = availableYears.value.find((y) => y !== activeYear.value && reportHasDataForYear(y))
  if (candidate) {
    activeYear.value = candidate
    slideIndex.value = 0
    posterVariantTouched.value = false
    resetPoster()
  }
})

function reportHasDataForYear(year) {
  return buildAnnualReport({
    goodsList: goodsList.value,
    rechargeRecords: rechargeRecords.value,
    events: eventsList.value,
    year,
    now
  }).hasData
}

const report = computed(() => buildAnnualReport({
  goodsList: goodsList.value,
  rechargeRecords: rechargeRecords.value,
  events: eventsList.value,
  year: activeYear.value,
  now,
  // 保留更多活动候选，活动页刷新时可以换一批；进入页面时仍按评分优先展示。
  eventCoverLimit: 10,
  eventRefreshKey: eventRefreshKey.value
}))

const SLIDE_TONES = {
  cover: 'sunset',
  spend: 'amber',
  monthly: 'ocean',
  ip: 'violet',
  character: 'rose',
  expensive: 'gold',
  calendar: 'teal',
  resale: 'green',
  extra: 'blue',
  finale: 'sunset'
}

const slides = computed(() => {
  const r = report.value
  const list = [{ key: 'cover', tone: SLIDE_TONES.cover }]
  if (r.overview.totalSpent > 0 || r.overview.quantity > 0) list.push({ key: 'spend', tone: SLIDE_TONES.spend })
  if (r.overview.peakMonth) list.push({ key: 'monthly', tone: SLIDE_TONES.monthly })
  if (Array.isArray(r.topIps) && r.topIps.length > 0) list.push({ key: 'ip', tone: SLIDE_TONES.ip })
  if (Array.isArray(r.topCharacters) && r.topCharacters.length > 0) list.push({ key: 'character', tone: SLIDE_TONES.character })
  if (r.mostExpensive) list.push({ key: 'expensive', tone: SLIDE_TONES.expensive })
  if (r.calendar.activeDays > 0) list.push({ key: 'calendar', tone: SLIDE_TONES.calendar })
  if (r.resale.hasAny) list.push({ key: 'resale', tone: SLIDE_TONES.resale })
  if (Number(r.recharge?.count) > 0 || Number(r.events?.count) > 0) list.push({ key: 'extra', tone: SLIDE_TONES.extra })
  list.push({ key: 'finale', tone: SLIDE_TONES.finale })
  return list
})

const slideIndex = ref(0)
const activeTone = computed(() => slides.value[slideIndex.value]?.tone || 'sunset')

watch(slides, (list) => {
  if (slideIndex.value >= list.length) slideIndex.value = Math.max(0, list.length - 1)
})

function goNext() {
  if (slideIndex.value < slides.value.length - 1) slideIndex.value += 1
}

function goPrev() {
  if (slideIndex.value > 0) slideIndex.value -= 1
}

function restart() {
  slideIndex.value = 0
}

// --- 手势 / 滚轮 / 键盘 ---
let touchStartX = 0
let touchStartY = 0
let touchTracking = false
let lastWheelAt = 0

function onTouchStart(event) {
  const touch = event.touches?.[0]
  if (!touch) return
  touchStartX = touch.clientX
  touchStartY = touch.clientY
  touchTracking = true
}

function onTouchEnd(event) {
  if (!touchTracking) return
  touchTracking = false
  const touch = event.changedTouches?.[0]
  if (!touch) return
  const dx = touch.clientX - touchStartX
  const dy = touch.clientY - touchStartY
  if (Math.abs(dx) < 40 || Math.abs(dx) < Math.abs(dy)) return
  if (dx < 0) goNext()
  else goPrev()
}

function onWheel(event) {
  if (showYearSheet.value || showPosterSheet.value) return
  const stamp = Date.now()
  if (stamp - lastWheelAt < 500) return
  if (Math.abs(event.deltaY) < 24 || Math.abs(event.deltaY) < Math.abs(event.deltaX)) return
  lastWheelAt = stamp
  if (event.deltaY > 0) goNext()
  else goPrev()
}

function onKeydown(event) {
  if (showYearSheet.value || showPosterSheet.value) return
  if (event.key === 'ArrowRight') goNext()
  else if (event.key === 'ArrowLeft') goPrev()
}

// --- 年份选择 ---
const showYearSheet = ref(false)
const showPosterSheet = ref(false)

let exitDisabledHandled = false
function exitDisabledReport() {
  if (exitDisabledHandled) return
  exitDisabledHandled = true
  showYearSheet.value = false
  showPosterSheet.value = false
  showGlobalToast(t('annual.disabledToast'))
  router.replace('/leaderboard/characters')
}

// 默认不显示：读到配置且明确关闭时退出页面
watch([annualReportConfigLoaded, annualReportEnabled], ([loaded, enabled]) => {
  if (loaded && !enabled) exitDisabledReport()
}, { immediate: true })

// 尚未读到配置时（例如直接深链进入）：等同步初始化完成后主动读一次 manifest
let configRefreshAttempted = false
watch(() => syncStore.isInitialized, async (initialized) => {
  if (!initialized || annualReportConfigLoaded.value || configRefreshAttempted) return
  configRefreshAttempted = true
  const result = await syncStore.refreshMaintenanceMode()
  if (!syncStore.annualReportConfigLoaded && !result?.ok) exitDisabledReport()
}, { immediate: true })

function openYearSheet() {
  showYearSheet.value = true
}

function selectYear(year) {
  if (year !== activeYear.value) {
    activeYear.value = year
    slideIndex.value = 0
    posterVariantTouched.value = false
    resetPoster()
  }
  showYearSheet.value = false
}

// --- 工具函数 ---
function formatMoney(value) {
  const n = Math.abs(Number(value) || 0)
  const rounded = Math.round(n * 100) / 100
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(2)
}

function formatSigned(value) {
  const n = Number(value) || 0
  const sign = n > 0 ? '+' : n < 0 ? '-' : ''
  return `${sign}¥${formatMoney(n)}`
}

function profitClass(value) {
  if (value > 0) return 'is-gain'
  if (value < 0) return 'is-loss'
  return ''
}

function initialOf(name) {
  return String(name || '?').trim().charAt(0).toUpperCase() || '?'
}

function barHeight(amount) {
  const max = Math.max(...report.value.monthlySpending.map((item) => item.amount), 0)
  if (max <= 0 || amount <= 0) return '4px'
  const ratio = Math.min(1, Math.max(0.08, amount / max))
  return `${Math.round(ratio * 156)}px`
}

function monthIntensityClass(count) {
  const max = Math.max(...report.value.calendar.monthlyQuantity, 1)
  const ratio = count / max
  if (count <= 0) return 'is-empty'
  if (ratio >= 0.75) return 'is-strong'
  if (ratio >= 0.4) return 'is-medium'
  return 'is-soft'
}

const expensiveCover = computed(() => {
  const item = report.value.mostExpensive?.item
  if (!item) return ''
  return getPrimaryGoodsImageUrl(item.images, item.coverImage || item.image || '')
})

const RELATED_GOODS_LIMIT = 5

function takeRefreshBatch(items, refreshKey, limit = RELATED_GOODS_LIMIT) {
  const source = Array.isArray(items) ? items : []
  if (source.length <= limit) return [...source]
  const offset = (Math.max(0, Number(refreshKey) || 0) * limit) % source.length
  return Array.from({ length: limit }, (_, index) => source[(offset + index) % source.length])
}

function eventRatingValue(entry) {
  const rating = Number(entry?.rating)
  return Number.isFinite(rating) ? rating : -1
}

const favoriteIpGoods = computed(() => takeRefreshBatch(
  report.value.topIpGoods?.[0]?.images,
  goodsRefreshKey.value
).sort((a, b) => (Number(b.quantity) || 0) - (Number(a.quantity) || 0)))
const favoriteCharacterGoods = computed(() => takeRefreshBatch(
  report.value.topCharacterGoods?.[0]?.images,
  goodsRefreshKey.value
).sort((a, b) => (Number(b.quantity) || 0) - (Number(a.quantity) || 0)))
const eventCovers = computed(() => {
  const source = Array.isArray(report.value.events?.covers)
    ? [...report.value.events.covers].sort((a, b) => eventRatingValue(b) - eventRatingValue(a))
    : []
  return takeRefreshBatch(source, eventRefreshKey.value)
    .sort((a, b) => eventRatingValue(b) - eventRatingValue(a))
})
const eventNames = computed(() => Array.isArray(report.value.events?.names) ? report.value.events.names : [])
const extraEventCount = computed(() => Number(report.value.events?.count) || 0)
const extraRechargeCount = computed(() => Number(report.value.recharge?.count) || 0)

function refreshGoods() {
  goodsRefreshKey.value += 1
}

function refreshEvents() {
  eventRefreshKey.value += 1
}

// --- 海报 ---
const posterDataUrl = ref('')
const posterGenerating = ref(false)
const posterError = ref('')
const posterSaved = ref(false)
const posterShared = ref(false)
const posterVariant = ref('light')
const posterVariantTouched = ref(false)
let posterRequestId = 0

function detectPageTheme() {
  return typeof document !== 'undefined' && document.documentElement.classList.contains('theme-dark') ? 'dark' : 'light'
}

function resetPoster() {
  posterRequestId += 1
  posterDataUrl.value = ''
  posterError.value = ''
  posterSaved.value = false
  posterShared.value = false
  posterGenerating.value = false
}

function setPosterVariant(variant) {
  if (variant !== 'light' && variant !== 'dark') return
  posterVariantTouched.value = true
  if (posterVariant.value === variant) return
  posterVariant.value = variant
  posterSaved.value = false
  posterShared.value = false
  // 切换配色时保留旧海报直到新海报生成完成，避免弹层高度/内容闪动
  if (showPosterSheet.value) void ensurePoster({ force: true })
}

function onPosterSheetClosed() {
  posterSaved.value = false
  posterShared.value = false
}

function buildPosterLabels() {
  const r = report.value
  return {
    title: t('annual.poster.title', { year: activeYear.value }),
    subtitle: t('annual.poster.subtitle'),
    spentLabel: t('annual.poster.spent'),
    quantityLabel: t('annual.poster.quantity'),
    activeDaysLabel: t('annual.poster.activeDays'),
    topIpLabel: t('annual.poster.topIp'),
    topCharacterLabel: t('annual.poster.topCharacter'),
    mostExpensiveLabel: t('annual.poster.mostExpensive'),
    resaleLabel: t('annual.poster.resale'),
    recoveredLabel: t('annual.poster.recovered'),
    profitLabel: t('annual.poster.profit'),
    extraLabel: t('annual.poster.extra'),
    eventsLabel: t('annual.poster.events'),
    rechargeLabel: t('annual.poster.recharge'),
    personaLabel: t('annual.poster.personaLabel'),
    personaTitle: t(`annual.persona.${r.persona}.title`),
    personaDesc: t(`annual.persona.${r.persona}.desc`),
    footer: t('annual.poster.footer'),
    none: t('annual.poster.none'),
    unitItems: t('annual.poster.unitItems'),
    unitDays: t('annual.poster.unitDays'),
    unitEvents: t('annual.poster.unitEvents')
  }
}

async function ensurePoster({ force = false } = {}) {
  if (!force && posterDataUrl.value) return posterDataUrl.value
  const requestId = ++posterRequestId
  posterGenerating.value = true
  posterError.value = ''
  try {
    const next = await buildAnnualPosterDataUrl({
      report: report.value,
      labels: buildPosterLabels(),
      variant: posterVariant.value
    })
    if (requestId !== posterRequestId) return ''
    // 切换配色时先让新图完成解码再替换，避免旧图到新图之间出现空白闪动
    if (typeof Image !== 'undefined' && typeof next === 'string' && next) {
      try {
        const preload = new Image()
        preload.src = next
        if (typeof preload.decode === 'function') await preload.decode()
      } catch { /* decode 失败时仍允许直接展示 */ }
    }
    if (requestId === posterRequestId) posterDataUrl.value = next
    return next
  } catch (error) {
    if (requestId === posterRequestId) posterError.value = error?.message || t('annual.poster.failed')
    return ''
  } finally {
    if (requestId === posterRequestId) posterGenerating.value = false
  }
}

function openPoster() {
  if (!report.value.hasData) return
  if (!posterVariantTouched.value) {
    const next = detectPageTheme()
    if (next !== posterVariant.value) {
      posterVariant.value = next
      resetPoster()
    }
  }
  showPosterSheet.value = true
  void ensurePoster()
}

function buildPosterFilename() {
  return `goods_annual_${activeYear.value}_${Date.now()}.png`
}

function dataUrlToBase64(dataUrl) {
  const value = String(dataUrl || '')
  const marker = value.indexOf(',')
  return marker >= 0 ? value.slice(marker + 1) : ''
}

async function downloadPoster(dataUrl) {
  if (!dataUrl) return
  const anchor = document.createElement('a')
  anchor.href = dataUrl
  anchor.download = buildPosterFilename()
  document.body.appendChild(anchor)
  anchor.click()
  document.body.removeChild(anchor)
}

async function savePosterImage() {
  const dataUrl = await ensurePoster()
  if (!dataUrl) return
  try {
    if (Capacitor.isNativePlatform()) {
      const base64 = dataUrlToBase64(dataUrl)
      const filename = buildPosterFilename()
      const folder = 'Pictures/GoodsApp'
      try {
        await Filesystem.writeFile({
          path: `${folder}/${filename}`,
          data: base64,
          directory: Directory.ExternalStorage,
          recursive: true
        })
      } catch {
        await Filesystem.writeFile({
          path: `GoodsApp/${filename}`,
          data: base64,
          directory: Directory.Documents,
          recursive: true
        })
      }
    } else {
      await downloadPoster(dataUrl)
    }
  } catch {
    if (!Capacitor.isNativePlatform()) await downloadPoster(dataUrl)
  }
  posterSaved.value = true
  window.setTimeout(() => { posterSaved.value = false }, 2000)
}

async function sharePosterImage() {
  const dataUrl = await ensurePoster()
  if (!dataUrl) return
  try {
    if (Capacitor.isNativePlatform()) {
      const filename = buildPosterFilename()
      const written = await Filesystem.writeFile({
        path: `GoodsApp/${filename}`,
        data: dataUrlToBase64(dataUrl),
        directory: Directory.Cache,
        recursive: true
      })
      await Share.share({
        title: t('annual.poster.previewTitle'),
        url: written.uri
      })
    } else if (navigator.share && navigator.canShare) {
      const blob = await (await fetch(dataUrl)).blob()
      const file = new File([blob], buildPosterFilename(), { type: 'image/png' })
      if (navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: t('annual.poster.previewTitle') })
      } else {
        await downloadPoster(dataUrl)
      }
    } else {
      await downloadPoster(dataUrl)
    }
    posterShared.value = true
    window.setTimeout(() => { posterShared.value = false }, 2000)
  } catch {
    // 用户取消系统分享时静默
  }
}

function goBack() {
  if (window.history.length > 1) runManageBackNavigation(() => router.back())
  else router.replace('/leaderboard/characters')
}

useDialogBackButton(() => { showYearSheet.value = false }, () => showYearSheet.value)
useDialogBackButton(() => { showPosterSheet.value = false }, () => showPosterSheet.value)

onMounted(() => {
  window.addEventListener('keydown', onKeydown)
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeydown)
})
</script>

<style scoped>
/* 主题变量：默认浅色，html.theme-dark 下切到深色 */
.annual-page {
  --annual-accent: #e8590c;
  --annual-accent-2: #7c3aed;
  --annual-text: #1b1526;
  --annual-text-2: rgba(27, 21, 38, 0.68);
  --annual-text-3: rgba(27, 21, 38, 0.46);
  --annual-on-accent: #ffffff;
  --annual-card-bg: rgba(255, 255, 255, 0.74);
  --annual-card-border: rgba(27, 21, 38, 0.08);
  --annual-card-soft-bg: rgba(255, 255, 255, 0.56);
  --annual-icon-bg: rgba(27, 21, 38, 0.06);
  --annual-icon-border: rgba(27, 21, 38, 0.1);
  --annual-progress-track: rgba(27, 21, 38, 0.14);
  --annual-progress-active: rgba(27, 21, 38, 0.82);
  --annual-bar-bg: rgba(27, 21, 38, 0.16);
  --annual-page-bg: #f7f4f0;
  --annual-page-glow: radial-gradient(120% 80% at 50% 0%, #f0e8ff 0%, #f7f4f0 62%);
  --annual-blob-opacity: 0.26;
  --annual-card-shadow: 0 18px 50px rgba(70, 45, 120, 0.14);
  --annual-cell-empty-bg: rgba(27, 21, 38, 0.04);
  position: relative;
  height: 100dvh;
  min-height: 100dvh;
  overflow: hidden;
  display: flex;
  flex-direction: column;
  color: var(--annual-text);
  background: var(--annual-page-bg);
  isolation: isolate;
}

:global(html.theme-dark .annual-page) {
  --annual-accent: #d98a63;
  --annual-accent-2: #8a8fa8;
  --annual-text: #ece7dc;
  --annual-text-2: rgba(236, 231, 220, 0.62);
  --annual-text-3: rgba(236, 231, 220, 0.4);
  --annual-on-accent: #171614;
  --annual-card-bg: rgba(255, 255, 255, 0.045);
  --annual-card-border: rgba(255, 255, 255, 0.09);
  --annual-card-soft-bg: rgba(255, 255, 255, 0.035);
  --annual-icon-bg: rgba(255, 255, 255, 0.06);
  --annual-icon-border: rgba(255, 255, 255, 0.1);
  --annual-progress-track: rgba(255, 255, 255, 0.14);
  --annual-progress-active: rgba(236, 231, 220, 0.9);
  --annual-bar-bg: rgba(236, 231, 220, 0.2);
  --annual-page-bg: #14161a;
  --annual-page-glow: radial-gradient(120% 80% at 50% 0%, #1c1e23 0%, #14161a 62%);
  --annual-blob-opacity: 0.2;
  --annual-card-shadow: 0 18px 50px rgba(0, 0, 0, 0.3);
  --annual-cell-empty-bg: rgba(255, 255, 255, 0.04);
}

/* 浅色配色（默认） */
.annual-page--tone-sunset { --annual-accent: #e8590c; --annual-accent-2: #7c3aed; }
.annual-page--tone-amber { --annual-accent: #d97706; --annual-accent-2: #e8590c; }
.annual-page--tone-ocean { --annual-accent: #2563eb; --annual-accent-2: #7c3aed; }
.annual-page--tone-violet { --annual-accent: #7c3aed; --annual-accent-2: #db2777; }
.annual-page--tone-rose { --annual-accent: #e11d48; --annual-accent-2: #d97706; }
.annual-page--tone-gold { --annual-accent: #b45309; --annual-accent-2: #ea580c; }
.annual-page--tone-teal { --annual-accent: #0d9488; --annual-accent-2: #2563eb; }
.annual-page--tone-green { --annual-accent: #059669; --annual-accent-2: #0891b2; }
.annual-page--tone-blue { --annual-accent: #2563eb; --annual-accent-2: #9333ea; }

/* 深色配色覆盖：低饱和的墨色 + 哑光暖色，避免霓虹渐变感 */
:global(html.theme-dark .annual-page--tone-sunset) { --annual-accent: #d98a63; --annual-accent-2: #8a8fa8; }
:global(html.theme-dark .annual-page--tone-amber) { --annual-accent: #d9a45c; --annual-accent-2: #c97f5a; }
:global(html.theme-dark .annual-page--tone-ocean) { --annual-accent: #7d9fbf; --annual-accent-2: #8b8fae; }
:global(html.theme-dark .annual-page--tone-violet) { --annual-accent: #9b8fb8; --annual-accent-2: #b58a9c; }
:global(html.theme-dark .annual-page--tone-rose) { --annual-accent: #c9838f; --annual-accent-2: #c59a6b; }
:global(html.theme-dark .annual-page--tone-gold) { --annual-accent: #cfa45c; --annual-accent-2: #c58a5a; }
:global(html.theme-dark .annual-page--tone-teal) { --annual-accent: #6fa8a1; --annual-accent-2: #7d9fbf; }
:global(html.theme-dark .annual-page--tone-green) { --annual-accent: #7fae8f; --annual-accent-2: #6fa8a1; }
:global(html.theme-dark .annual-page--tone-blue) { --annual-accent: #7d9bc4; --annual-accent-2: #9b8fb8; }

.annual-backdrop {
  position: absolute;
  inset: 0;
  z-index: -1;
  overflow: hidden;
  background: var(--annual-page-glow);
  transition: background 400ms ease;
}
.annual-backdrop__blob {
  position: absolute;
  width: 62vmax;
  height: 62vmax;
  border-radius: 50%;
  filter: blur(70px);
  opacity: var(--annual-blob-opacity);
  transition: background 500ms ease, transform 500ms var(--motion-ease-emphasis);
}
.annual-backdrop__blob--a {
  top: -26vmax;
  right: -22vmax;
  background: radial-gradient(circle, var(--annual-accent) 0%, transparent 68%);
}
.annual-backdrop__blob--b {
  bottom: -30vmax;
  left: -24vmax;
  background: radial-gradient(circle, var(--annual-accent-2) 0%, transparent 68%);
}

.annual-topbar {
  position: relative;
  z-index: 3;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: calc(env(safe-area-inset-top) + 12px) 16px 8px;
}
.annual-icon-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 40px;
  height: 40px;
  padding: 0;
  border: 1px solid var(--annual-icon-border);
  border-radius: 50%;
  background: var(--annual-icon-bg);
  color: var(--annual-text);
  cursor: pointer;
  transition: transform 160ms ease, background 160ms ease;
}
.annual-icon-btn svg { width: 20px; height: 20px; }
.annual-icon-btn:active { transform: scale(0.94); }
.annual-icon-btn:disabled { opacity: 0.35; cursor: default; }

.annual-year-pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 40px;
  padding: 0 16px;
  border: 1px solid var(--annual-icon-border);
  border-radius: 999px;
  background: var(--annual-icon-bg);
  color: var(--annual-text);
  font-size: 15px;
  font-weight: 700;
  letter-spacing: 0.04em;
  cursor: pointer;
}
.annual-year-pill svg { width: 16px; height: 16px; opacity: 0.7; }
.annual-year-pill:disabled { cursor: default; opacity: 0.85; }

.annual-progress {
  position: relative;
  z-index: 3;
  display: flex;
  gap: 5px;
  padding: 6px 16px 0;
}
.annual-progress__seg {
  flex: 1;
  height: 3px;
  padding: 0;
  border: none;
  border-radius: 999px;
  background: var(--annual-progress-track);
  transition: background 280ms ease;
  cursor: pointer;
}
.annual-progress__seg.is-active,
.annual-progress__seg.is-done { background: var(--annual-progress-active); }

.annual-stage {
  position: relative;
  flex: 1;
  min-height: 0;
  overflow: hidden;
  touch-action: pan-x pan-y;
}
.annual-track {
  display: flex;
  height: 100%;
  transition: transform 460ms var(--motion-ease-emphasis);
  will-change: transform;
}
.annual-slide {
  flex: 0 0 100%;
  width: 100%;
  height: 100%;
  overflow-y: auto;
  scrollbar-width: none;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 18px 24px 12px;
}
.annual-slide::-webkit-scrollbar { display: none; }
.annual-slide__inner {
  width: 100%;
  max-width: 460px;
  margin: auto;
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  gap: 10px;
}

.annual-anim {
  animation: annualRise 520ms var(--motion-ease-emphasis) both;
  animation-delay: calc(var(--i, 0) * 55ms);
}
@keyframes annualRise {
  0% { opacity: 0; transform: translateY(18px) scale(0.98); }
  100% { opacity: 1; transform: translateY(0) scale(1); }
}

.annual-kicker {
  margin: 0;
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.22em;
  text-transform: uppercase;
  color: var(--annual-accent);
}
.annual-title {
  margin: 0;
  font-size: 22px;
  font-weight: 700;
  line-height: 1.35;
  color: var(--annual-text);
}

/* 封面 */
.annual-cover__year {
  font-size: clamp(76px, 25vw, 120px);
  font-weight: 800;
  line-height: 1;
  letter-spacing: -0.04em;
  background: linear-gradient(135deg, var(--annual-text) 0%, var(--annual-accent) 58%, var(--annual-accent-2) 100%);
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
  font-variant-numeric: tabular-nums;
}
.annual-cover__title {
  margin: 2px 0 0;
  font-size: 24px;
  font-weight: 700;
  letter-spacing: 0.06em;
  color: var(--annual-text);
}
.annual-cover__subtitle {
  margin: 0;
  font-size: 14px;
  color: var(--annual-text-2);
}
.annual-cover__stats {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  margin-top: 12px;
  padding: 8px 16px;
  border: 1px solid var(--annual-card-border);
  border-radius: 999px;
  background: var(--annual-card-bg);
  color: var(--annual-text);
  font-size: 13px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  box-shadow: 0 6px 20px rgba(70, 45, 120, 0.08);
}
.annual-dot {
  width: 4px;
  height: 4px;
  border-radius: 50%;
  background: var(--annual-text-3);
}
.annual-cover__hint {
  margin: 18px 0 0;
  font-size: 12px;
  color: var(--annual-text-3);
  animation: annualPulse 1.8s ease-in-out infinite;
}
@keyframes annualPulse {
  0%, 100% { opacity: 0.45; }
  50% { opacity: 0.9; }
}

/* 数字主视觉 */
.annual-hero-number {
  margin-top: 6px;
  font-size: clamp(46px, 14vw, 64px);
  font-weight: 800;
  letter-spacing: -0.03em;
  line-height: 1.05;
  font-variant-numeric: tabular-nums;
  color: var(--annual-text);
  text-shadow: 0 10px 40px color-mix(in srgb, var(--annual-accent) 26%, transparent);
}
.annual-currency {
  font-size: 0.5em;
  font-weight: 700;
  margin-right: 4px;
  vertical-align: 0.32em;
  opacity: 0.8;
}
.annual-hero-caption {
  margin: -4px 0 4px;
  font-size: 13px;
  color: var(--annual-text-2);
}

.annual-stat-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
  width: 100%;
  margin-top: 14px;
}
.annual-stat-grid--two { grid-template-columns: repeat(2, minmax(0, 1fr)); }
.annual-stat-card {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 6px;
  padding: 14px 16px;
  border: 1px solid var(--annual-card-border);
  border-radius: 18px;
  background: var(--annual-card-bg);
  box-shadow: 0 8px 24px rgba(70, 45, 120, 0.08);
  text-align: left;
}
.annual-stat-card__label {
  font-size: 12px;
  color: var(--annual-text-2);
}
.annual-stat-card strong {
  font-size: 20px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  color: var(--annual-text);
}
.annual-stat-card strong.is-gain { color: #059669; }
.annual-stat-card strong.is-loss { color: #e11d48; }
:global(html.theme-dark .annual-stat-card strong.is-gain) { color: #6ee7b7; }
:global(html.theme-dark .annual-stat-card strong.is-loss) { color: #fda4af; }

/* 月度柱图 */
.annual-monthly__peak {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin-top: 4px;
}
.annual-monthly__month {
  font-size: 40px;
  font-weight: 800;
  letter-spacing: -0.02em;
  color: var(--annual-accent);
}
.annual-monthly__amount {
  font-size: 14px;
  color: var(--annual-text-2);
  font-variant-numeric: tabular-nums;
}
.annual-bars {
  display: grid;
  grid-template-columns: repeat(12, minmax(0, 1fr));
  align-items: end;
  gap: 4px;
  width: 100%;
  margin-top: 20px;
  padding: 12px 10px 8px;
  border: 1px solid var(--annual-card-border);
  border-radius: 20px;
  background: var(--annual-card-soft-bg);
}
.annual-bars__col {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: flex-end;
  gap: 6px;
  height: 204px;
}
.annual-bars__bar {
  width: 100%;
  max-width: 16px;
  border-radius: 999px;
  background: var(--annual-bar-bg);
  transition: height 420ms var(--motion-ease-emphasis);
}
.annual-bars__col.is-peak .annual-bars__bar {
  background: linear-gradient(180deg, var(--annual-accent) 0%, var(--annual-accent-2) 100%);
  box-shadow: 0 0 18px color-mix(in srgb, var(--annual-accent) 45%, transparent);
}
.annual-bars__label {
  font-size: 10px;
  color: var(--annual-text-3);
  font-variant-numeric: tabular-nums;
}
.annual-bars__value {
  position: absolute;
  top: 0;
  left: 50%;
  transform: translateX(-50%);
  padding: 2px 6px;
  border-radius: 8px;
  background: var(--annual-card-bg);
  border: 1px solid var(--annual-card-border);
  backdrop-filter: blur(12px);
  font-size: 10px;
  font-weight: 700;
  color: var(--annual-accent);
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}

/* 本命展示 */
.annual-favorite {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  width: 100%;
  margin-top: 12px;
  padding: 26px 20px;
  border: 1px solid color-mix(in srgb, var(--annual-accent) 42%, transparent);
  border-radius: 26px;
  background:
    linear-gradient(160deg, color-mix(in srgb, var(--annual-accent) 18%, transparent) 0%, var(--annual-card-bg) 100%);
  box-shadow: var(--annual-card-shadow);
}
.annual-favorite__crown {
  font-size: 12px;
  font-weight: 800;
  letter-spacing: 0.08em;
  padding: 4px 10px;
  border-radius: 999px;
  background: var(--annual-accent);
  color: var(--annual-on-accent);
}
.annual-favorite__name {
  font-size: clamp(28px, 9vw, 38px);
  font-weight: 800;
  line-height: 1.2;
  word-break: break-word;
  color: var(--annual-text);
}
.annual-favorite__meta {
  font-size: 13px;
  color: var(--annual-text-2);
  font-variant-numeric: tabular-nums;
}
.annual-favorite__goods {
  display: flex;
  flex-direction: column;
  gap: 8px;
  width: 100%;
  margin-top: 6px;
  padding-top: 10px;
  border-top: 1px solid var(--annual-card-border);
}
.annual-favorite__goods-head,
.annual-event-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  width: 100%;
}
.annual-favorite__goods-label {
  font-size: 11px;
  color: var(--annual-text-2);
}
.annual-refresh-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 3px;
  min-height: 26px;
  padding: 3px 9px;
  border: 1px solid var(--annual-card-border);
  border-radius: 999px;
  background: var(--annual-card-soft-bg);
  color: var(--annual-text-2);
  font-size: 11px;
  cursor: pointer;
  transition: transform 160ms ease, background 160ms ease, color 160ms ease;
}
.annual-refresh-btn:active { transform: scale(0.95); }
.annual-refresh-btn:hover {
  background: color-mix(in srgb, var(--annual-accent) 12%, var(--annual-card-soft-bg));
  color: var(--annual-text);
}
.annual-favorite__goods-grid {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 7px;
  width: 100%;
}
.annual-favorite__goods-cover {
  aspect-ratio: 1;
  overflow: hidden;
  border: 1px solid var(--annual-card-border);
  border-radius: 11px;
  background: var(--annual-card-soft-bg);
  box-shadow: 0 5px 12px rgba(70, 45, 120, 0.1);
}
.annual-favorite__goods-img {
  width: 100%;
  height: 100%;
}
.annual-rank-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
  width: 100%;
  margin: 12px 0 0;
  padding: 0;
  list-style: none;
}
.annual-rank-list__item {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 14px;
  border: 1px solid var(--annual-card-border);
  border-radius: 14px;
  background: var(--annual-card-bg);
  text-align: left;
  font-size: 14px;
  color: var(--annual-text);
}
.annual-rank-list__index {
  font-size: 12px;
  font-weight: 700;
  color: var(--annual-accent);
}
.annual-rank-list__name {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-weight: 600;
}
.annual-rank-list__value {
  font-size: 12px;
  color: var(--annual-text-2);
  font-variant-numeric: tabular-nums;
}

/* 最贵的一件 */
.annual-expensive {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  width: 100%;
  margin-top: 12px;
}
.annual-expensive__cover {
  display: flex;
  align-items: center;
  justify-content: center;
  width: min(58vw, 220px);
  aspect-ratio: 1;
  overflow: hidden;
  border: 1px solid var(--annual-card-border);
  border-radius: 26px;
  background: var(--annual-card-bg);
  box-shadow: var(--annual-card-shadow);
}
.annual-expensive__img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}
.annual-expensive__initial {
  font-size: 64px;
  font-weight: 800;
  color: var(--annual-text-3);
}
.annual-expensive__name {
  margin: 10px 0 0;
  font-size: 18px;
  font-weight: 700;
  line-height: 1.35;
  word-break: break-word;
  color: var(--annual-text);
}
.annual-expensive__meta {
  margin: 0;
  font-size: 12px;
  color: var(--annual-text-2);
  min-height: 1em;
}
.annual-expensive__amount {
  font-size: 30px;
  font-weight: 800;
  color: var(--annual-accent);
  font-variant-numeric: tabular-nums;
}

/* 吃谷日历 */
.annual-months {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 8px;
  width: 100%;
  margin-top: 12px;
}
.annual-months__cell {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  padding: 12px 6px;
  border: 1px solid var(--annual-card-border);
  border-radius: 14px;
  background: var(--annual-cell-empty-bg);
  color: var(--annual-text);
}
.annual-months__cell.is-soft { background: color-mix(in srgb, var(--annual-accent) 14%, transparent); }
.annual-months__cell.is-medium { background: color-mix(in srgb, var(--annual-accent) 28%, transparent); }
.annual-months__cell.is-strong {
  background: linear-gradient(160deg, var(--annual-accent) 0%, var(--annual-accent-2) 100%);
  border-color: transparent;
}
.annual-months__cell.is-strong .annual-months__label,
.annual-months__cell.is-strong .annual-months__count { color: var(--annual-on-accent); }
.annual-months__label {
  font-size: 11px;
  color: var(--annual-text-2);
}
.annual-months__count {
  font-size: 17px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  color: var(--annual-text);
}
.annual-months__cell.is-empty .annual-months__count { color: var(--annual-text-3); }
.annual-busiest {
  display: flex;
  flex-direction: column;
  gap: 4px;
  width: 100%;
  margin-top: 14px;
  padding: 14px 16px;
  border: 1px solid var(--annual-card-border);
  border-radius: 18px;
  background: var(--annual-card-bg);
  color: var(--annual-text);
}
.annual-busiest__label {
  font-size: 12px;
  color: var(--annual-text-2);
}
.annual-busiest__value {
  font-size: 18px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

/* 活动与充值 */
.annual-event-gallery {
  display: flex;
  align-items: flex-end;
  justify-content: center;
  gap: 7px;
  width: 100%;
  margin-top: 4px;
  padding: 10px 2px 4px;
}
.annual-event-toolbar {
  margin-top: 4px;
  font-size: 11px;
  color: var(--annual-text-2);
}
.annual-event-cover {
  position: relative;
  flex: 1 1 0;
  min-width: 0;
  max-width: 86px;
  margin: 0;
  aspect-ratio: 4 / 4.6;
  overflow: hidden;
  border: 2px solid var(--annual-card-border);
  border-radius: 12px;
  background: var(--annual-card-bg);
  box-shadow: 0 8px 18px rgba(70, 45, 120, 0.14);
  transform: rotate(-2.5deg);
}
.annual-event-cover:nth-child(even) {
  transform: translateY(-4px) rotate(2deg);
}
.annual-event-cover:nth-child(3n) {
  transform: translateY(2px) rotate(-1deg);
}
.annual-event-cover__img {
  width: 100%;
  height: 100%;
}
.annual-event-cover__rating {
  position: absolute;
  right: 4px;
  bottom: 4px;
  padding: 1px 5px;
  border-radius: 999px;
  background: rgba(18, 16, 24, 0.72);
  color: #fff6e8;
  font-size: 10px;
  font-weight: 700;
  line-height: 1.5;
  font-variant-numeric: tabular-nums;
  backdrop-filter: blur(4px);
}
.annual-extra-card {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 4px;
  width: 100%;
  margin-top: 12px;
  padding: 18px 20px;
  border: 1px solid var(--annual-card-border);
  border-radius: 20px;
  background: var(--annual-card-bg);
  box-shadow: 0 8px 24px rgba(70, 45, 120, 0.08);
  text-align: left;
  color: var(--annual-text);
}
.annual-extra-card__label {
  font-size: 12px;
  color: var(--annual-text-2);
}
.annual-extra-card__value {
  font-size: 26px;
  font-weight: 800;
  font-variant-numeric: tabular-nums;
  color: var(--annual-text);
}
.annual-extra-card__meta {
  margin: 2px 0 0;
  font-size: 13px;
  color: var(--annual-text-2);
  word-break: break-word;
}

/* 尾声 */
.annual-persona {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  width: 100%;
  margin-top: 14px;
  padding: 28px 22px;
  border: 1px solid color-mix(in srgb, var(--annual-accent) 46%, transparent);
  border-radius: 28px;
  background:
    radial-gradient(120% 120% at 50% 0%, color-mix(in srgb, var(--annual-accent) 22%, transparent) 0%, var(--annual-card-bg) 72%);
  box-shadow: var(--annual-card-shadow);
}
.annual-persona__title {
  font-size: clamp(30px, 9vw, 40px);
  font-weight: 800;
  line-height: 1.2;
  background: linear-gradient(135deg, var(--annual-text) 0%, var(--annual-accent) 100%);
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
}
.annual-persona__desc {
  margin: 0;
  font-size: 14px;
  color: var(--annual-text-2);
}
.annual-finale-actions {
  display: flex;
  flex-direction: column;
  gap: 10px;
  width: 100%;
  margin-top: 20px;
}

.annual-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  height: 48px;
  padding: 0 22px;
  border-radius: 999px;
  font-size: 15px;
  font-weight: 700;
  cursor: pointer;
  transition: transform 160ms ease, opacity 160ms ease;
}
.annual-btn:active { transform: scale(0.97); }
.annual-btn:disabled { opacity: 0.45; cursor: default; }
.annual-btn--primary {
  border: none;
  background: linear-gradient(135deg, var(--annual-accent, #e8590c) 0%, var(--annual-accent-2, #7c3aed) 100%);
  color: var(--annual-on-accent, #ffffff);
  box-shadow: 0 10px 26px color-mix(in srgb, var(--annual-accent, #e8590c) 28%, transparent);
}
.annual-btn--ghost {
  border: 1px solid var(--annual-card-border);
  background: var(--annual-card-bg);
  color: var(--annual-text);
}
/* 弹层被 Teleport 到 body：不继承 .annual-page 上的变量，这里补回固定配色 */
.annual-poster .annual-btn--primary {
  background: linear-gradient(135deg, #e8590c 0%, #7c3aed 100%);
  color: #ffffff;
  box-shadow: none;
}
:global(html.theme-dark .annual-poster .annual-btn--primary) {
  background: linear-gradient(135deg, #ff8a5c 0%, #c084fc 100%);
  color: #17121f;
}

.annual-footer {
  position: relative;
  z-index: 3;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 16px;
  padding: 6px 16px calc(env(safe-area-inset-bottom) + 14px);
}
.annual-nav-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 42px;
  height: 42px;
  padding: 0;
  border: 1px solid var(--annual-icon-border);
  border-radius: 50%;
  background: var(--annual-icon-bg);
  color: var(--annual-text);
  cursor: pointer;
  transition: transform 160ms ease, opacity 160ms ease;
}
.annual-nav-btn svg { width: 20px; height: 20px; }
.annual-nav-btn:active { transform: scale(0.94); }
.annual-nav-btn:disabled { opacity: 0.25; cursor: default; }
.annual-footer__counter {
  min-width: 52px;
  text-align: center;
  font-size: 13px;
  font-variant-numeric: tabular-nums;
  color: var(--annual-text-2);
}

/* 空状态 */
.annual-empty {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 10px;
  padding: 24px;
  text-align: center;
  color: var(--annual-text);
}
.annual-empty__orb {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 72px;
  height: 72px;
  margin-bottom: 6px;
  border-radius: 50%;
  font-size: 28px;
  background: linear-gradient(135deg, color-mix(in srgb, var(--annual-accent) 26%, transparent), color-mix(in srgb, var(--annual-accent-2) 26%, transparent));
  border: 1px solid var(--annual-card-border);
}
.annual-empty__year {
  margin: 0;
  font-size: 13px;
  font-weight: 700;
  letter-spacing: 0.18em;
  color: var(--annual-text-3);
}
.annual-empty__title {
  margin: 0;
  font-size: 22px;
  font-weight: 700;
  color: var(--annual-text);
}
.annual-empty__desc {
  margin: 0 0 12px;
  font-size: 14px;
  color: var(--annual-text-2);
  max-width: 280px;
}

/* 弹层内容（AppSheet 内） */
:deep(.annual-sheet) {
  padding: 6px 18px calc(env(safe-area-inset-bottom) + 16px);
}
.annual-sheet__title {
  margin: 8px 0 14px;
  text-align: center;
  font-size: 16px;
  font-weight: 700;
  color: var(--app-text);
}
.annual-sheet__years {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.annual-year-option {
  height: 48px;
  border: 1px solid var(--app-border);
  border-radius: 14px;
  background: var(--app-surface-muted);
  color: var(--app-text);
  font-size: 15px;
  font-weight: 600;
  cursor: pointer;
}
.annual-year-option.is-active {
  border-color: transparent;
  background: var(--app-text);
  color: var(--app-bg);
}
.annual-sheet__cancel {
  width: 100%;
  height: 48px;
  margin-top: 12px;
  border: none;
  border-radius: 14px;
  background: transparent;
  color: var(--app-text-secondary);
  font-size: 14px;
  font-weight: 600;
  cursor: pointer;
}
:deep(.annual-poster-sheet) {
  padding: 6px 16px calc(env(safe-area-inset-bottom) + 16px);
}
.annual-poster {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.annual-poster__title {
  margin: 4px 0 0;
  text-align: center;
  font-size: 16px;
  font-weight: 700;
  color: var(--app-text);
}
.annual-poster__variants {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 4px;
  padding: 4px;
  border-radius: 999px;
  background: var(--app-surface-muted);
}
.annual-variant-btn {
  height: 34px;
  border: none;
  border-radius: 999px;
  background: transparent;
  color: var(--app-text-secondary);
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
  transition: background 180ms ease, color 180ms ease;
}
.annual-variant-btn.is-active {
  background: var(--app-surface);
  color: var(--app-text);
  box-shadow: var(--app-shadow-sm);
}
.annual-poster__frame {
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  border-radius: 18px;
  background: transparent;
  min-height: 220px;
  max-height: 54vh;
}
.annual-poster__img {
  display: block;
  width: auto;
  max-width: 100%;
  max-height: 54vh;
  object-fit: contain;
  border-radius: 14px;
  box-shadow: 0 14px 36px rgba(15, 17, 26, 0.28);
  transition: opacity 160ms ease;
}
.annual-poster__img.is-generating { opacity: 0.62; }
.annual-poster__placeholder {
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 48px 16px;
  font-size: 13px;
  color: rgba(255, 255, 255, 0.66);
  text-align: center;
}
.annual-poster__actions {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}
.annual-poster__actions .annual-btn--ghost {
  border-color: var(--app-border);
  background: var(--app-surface-muted);
  color: var(--app-text);
}

@media (prefers-reduced-motion: reduce) {
  .annual-anim,
  .annual-cover__hint {
    animation: none !important;
  }
  .annual-track { transition: none; }
}
</style>
