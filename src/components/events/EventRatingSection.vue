<!--
  活动详情页的「我的评分」：摘要卡 + 评分 / 感受编辑面板。
  - 0-10 整数；演唱会会额外显示「座位视野」「选曲」两个维度
  - 综合分不落库，由 utils/events/rating.js 实时计算
  - 面板开关由宿主 view 控制，返回键也由 view 统一处理
-->
<template>
  <section class="rating-section">
    <div class="section-head">
      <p class="section-label">{{ t('events.rating.eyebrow') }}</p>
      <h2 class="section-title">{{ t('events.rating.title') }}</h2>
    </div>

    <article
      class="rating-card"
      :class="{ 'rating-card--empty': !summary.hasAny }"
    >
      <template v-if="summary.hasAny">
        <div class="rating-hero">
          <div class="rating-hero__score">
            <strong>{{ summary.complete ? formatComposite(summary.composite) : summary.scored }}</strong>
            <span>{{ summary.complete ? '/ 10' : `/ ${summary.total}` }}</span>
          </div>

          <div class="rating-hero__copy">
            <strong v-if="summary.complete">{{ t('events.rating.composite') }}</strong>
            <strong v-else>{{ progressText }}</strong>
            <span v-if="summary.complete">
              {{ progressText }}<template v-if="summary.naCount"> · {{ naText }}</template>
            </span>
            <span v-else>
              {{ summary.remaining > 0 ? remainingText : t('events.rating.naAll') }}<template v-if="summary.naCount"> · {{ naText }}</template>
            </span>
          </div>

          <button class="rating-hero__edit" type="button" @click="openSheet">
            {{ t('events.rating.edit') }}
          </button>
        </div>

        <div class="rating-grid">
          <div
            v-for="dimension in dimensions"
            :key="dimension.key"
            class="rating-cell"
            :class="{
              'rating-cell--na': isNaKey(dimension.key),
              'rating-cell--unrated': !isScoredKey(dimension.key) && !isNaKey(dimension.key)
            }"
          >
            <span class="rating-cell__label">
              {{ dimensionLabel(dimension.key) }}
              <small class="rating-cell__weight">{{ weightLabel(dimension.key) }}</small>
            </span>
            <strong v-if="isScoredKey(dimension.key)" class="rating-cell__value">{{ scoreOfKey(dimension.key) }}</strong>
            <span v-else class="rating-cell__muted">
              {{ isNaKey(dimension.key) ? t('events.rating.na') : t('events.rating.unrated') }}
            </span>
          </div>
        </div>

        <div v-if="summary.rating.highlights.length || summary.rating.pitfalls.length" class="rating-tags">
          <span
            v-for="tag in summary.rating.highlights"
            :key="`good-${tag}`"
            class="rating-tag rating-tag--good"
          >{{ t('events.rating.highlights') }} · {{ tag }}</span>
          <span
            v-for="tag in summary.rating.pitfalls"
            :key="`bad-${tag}`"
            class="rating-tag rating-tag--bad"
          >{{ t('events.rating.pitfalls') }} · {{ tag }}</span>
        </div>

        <p v-if="revisitLabel" class="rating-revisit">
          {{ t('events.rating.revisit') }} · <strong>{{ revisitLabel }}</strong>
        </p>
      </template>

      <template v-else>
        <div class="rating-empty">
          <span class="rating-empty__mark" aria-hidden="true">☆</span>
          <span class="rating-empty__copy">
            <strong>{{ t('events.rating.empty') }}</strong>
            <span>{{ t('events.rating.emptyDesc', { count: dimensions.length }) }}</span>
          </span>
          <button class="rating-empty__action" type="button" @click="openSheet">
            {{ t('events.rating.start') }}
          </button>
        </div>
      </template>
    </article>
  </section>

  <AppSheet
    :model-value="sheetOpen"
    sheet-class="event-rating-sheet"
    @update:model-value="(value) => { if (!value) closeSheet() }"
    @closed="resetDraft"
  >
    <div class="rating-sheet-head">
      <div>
        <p class="sheet-title">{{ t('events.rating.sheetTitle') }}</p>
        <p class="rating-sheet-desc">{{ t('events.rating.sheetDesc') }}</p>
      </div>
      <button class="rating-sheet-close" type="button" :aria-label="t('events.rating.cancel')" @click="closeSheet">×</button>
    </div>

    <div class="rating-sheet-progress">
      <strong>{{ draftProgressText }}</strong>
      <span v-if="draftSummary.naCount">· {{ draftNaText }}</span>
      <span v-else-if="draftSummary.remaining > 0">· {{ draftRemainingText }}</span>
    </div>

    <section v-for="group in groups" :key="group.key" class="rating-group">
      <p class="rating-group__title">{{ t(`events.rating.group.${group.key}`) }}</p>

      <div
        v-for="dimension in group.dimensions"
        :key="dimension.key"
        class="rating-row"
        :class="{ 'rating-row--na': isDraftNa(dimension.key) }"
      >
        <div class="rating-row__head">
          <span class="rating-row__label">
            {{ dimensionLabel(dimension.key) }}
            <small class="rating-row__weight">{{ weightLabel(dimension.key) }}</small>
          </span>
          <span class="rating-row__value">
            {{ draftValueText(dimension.key) }}
          </span>
          <button
            class="rating-na-btn"
            :class="{ 'rating-na-btn--on': isDraftNa(dimension.key) }"
            type="button"
            :aria-pressed="isDraftNa(dimension.key) ? 'true' : 'false'"
            @click="toggleNa(dimension.key)"
          >
            {{ isDraftNa(dimension.key) ? t('events.rating.unmarkNa') : t('events.rating.na') }}
          </button>
        </div>

        <div class="rating-meter" :class="{ 'rating-meter--disabled': isDraftNa(dimension.key) }">
          <button
            v-for="step in scoreSteps"
            :key="step"
            class="rating-meter__segment"
            :class="{
              'rating-meter__segment--filled': isDraftScored(dimension.key) && step <= draftScore(dimension.key),
              'rating-meter__segment--active': isDraftScored(dimension.key) && step === draftScore(dimension.key)
            }"
            type="button"
            :disabled="isDraftNa(dimension.key)"
            :aria-label="t('events.rating.scoreAria', { dimension: dimensionLabel(dimension.key), score: step })"
            :aria-pressed="isDraftScored(dimension.key) && step === draftScore(dimension.key) ? 'true' : 'false'"
            @click="setScore(dimension.key, step)"
          />
        </div>
      </div>
    </section>

    <section class="rating-group rating-feelings">
      <p class="rating-group__title">{{ t('events.rating.feelings') }}</p>

      <div class="rating-field">
        <span class="rating-field__label">{{ t('events.rating.highlights') }}</span>
        <TagInput v-model="draft.highlights" :placeholder="t('events.rating.highlightsPlaceholder')" />
      </div>

      <div class="rating-field">
        <span class="rating-field__label">{{ t('events.rating.pitfalls') }}</span>
        <TagInput v-model="draft.pitfalls" :placeholder="t('events.rating.pitfallsPlaceholder')" />
      </div>

      <div class="rating-field">
        <span class="rating-field__label">{{ t('events.rating.revisit') }}</span>
        <div class="rating-revisit-options">
          <button
            v-for="option in revisitOptions"
            :key="option.value"
            class="rating-revisit-option"
            :class="{ 'rating-revisit-option--active': draft.revisit === option.value }"
            type="button"
            :aria-pressed="draft.revisit === option.value ? 'true' : 'false'"
            @click="toggleRevisit(option.value)"
          >
            {{ option.label }}
          </button>
        </div>
      </div>
    </section>

    <p class="rating-sheet-hint">{{ t('events.rating.sheetHint') }}</p>
  </AppSheet>
</template>

<script setup>
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import AppSheet from '@/components/common/AppSheet.vue'
import TagInput from '@/components/common/TagInput.vue'
import {
  EVENT_RATING_SCORE_MAX,
  computeEventRatingSummary,
  getEventRatingDimensions,
  getEventRatingGroups,
  getEventRatingWeight,
  hasEventRatingContent,
  normalizeEventRating
} from '@/utils/events/rating'

const { t } = useI18n()

const props = defineProps({
  rating: { type: Object, default: null },
  sheetOpen: { type: Boolean, default: false },
  eventType: { type: String, default: '' }
})

const emit = defineEmits(['save', 'update:sheetOpen'])

const dimensions = computed(() => getEventRatingDimensions(props.eventType))
const groups = computed(() => getEventRatingGroups(props.eventType).map((group) => ({
  key: group.key,
  dimensions: group.dimensionKeys.map((key) => dimensions.value.find((item) => item.key === key))
})))
const scoreSteps = Array.from(
  { length: EVENT_RATING_SCORE_MAX + 1 },
  (_, index) => index
)

const summary = computed(() => computeEventRatingSummary(props.rating, props.eventType))

const draft = ref(normalizeEventRating(null))
const draftSummary = computed(() => computeEventRatingSummary(draft.value, props.eventType))

const progressText = computed(() => t('events.rating.progress', {
  scored: summary.value.scored,
  total: summary.value.total
}))
const naText = computed(() => t('events.rating.naSuffix', { count: summary.value.naCount }))
const remainingText = computed(() => t('events.rating.remaining', { count: summary.value.remaining }))

const draftProgressText = computed(() => t('events.rating.progress', {
  scored: draftSummary.value.scored,
  total: draftSummary.value.total
}))
const draftNaText = computed(() => t('events.rating.naSuffix', { count: draftSummary.value.naCount }))
const draftRemainingText = computed(() => t('events.rating.remaining', { count: draftSummary.value.remaining }))

const revisitOptions = computed(() => [
  { value: 'yes', label: t('events.rating.revisitYes') },
  { value: 'maybe', label: t('events.rating.revisitMaybe') },
  { value: 'no', label: t('events.rating.revisitNo') }
])

const revisitLabel = computed(() => {
  const value = summary.value.rating.revisit
  if (value === 'yes') return t('events.rating.revisitYes')
  if (value === 'maybe') return t('events.rating.revisitMaybe')
  if (value === 'no') return t('events.rating.revisitNo')
  return ''
})

let sheetWasOpen = false

watch(
  () => props.sheetOpen,
  (open) => {
    if (open) {
      sheetWasOpen = true
      draft.value = normalizeEventRating(props.rating)
      return
    }
    if (!sheetWasOpen) return
    sheetWasOpen = false
    // 面板没有保存/取消按钮：关闭（点空白、右上角 ×、Android 返回键）时自动落库
    commitDraft()
  }
)

function ratingSignature(value) {
  const rating = normalizeEventRating(value)
  return JSON.stringify({
    scores: rating.scores,
    na: rating.na,
    highlights: rating.highlights,
    pitfalls: rating.pitfalls,
    revisit: rating.revisit
  })
}

function commitDraft() {
  const next = normalizeEventRating(draft.value)
  if (ratingSignature(next) === ratingSignature(props.rating)) return
  emit('save', normalizeEventRating({
    ...next,
    ratedAt: hasEventRatingContent(next) ? Date.now() : 0
  }))
}

function formatComposite(value) {
  return typeof value === 'number' ? value.toFixed(1) : '—'
}

function dimensionLabel(key) {
  return t(`events.rating.dimension.${key}`)
}

function weightLabel(key) {
  return t('events.rating.weight', {
    weight: getEventRatingWeight(props.eventType, key).toFixed(1)
  })
}

function isNaKey(key) {
  return summary.value.rating.na.includes(key)
}

function isScoredKey(key) {
  return typeof summary.value.rating.scores[key] === 'number'
}

function scoreOfKey(key) {
  return summary.value.rating.scores[key]
}

function isDraftNa(key) {
  return draft.value.na.includes(key)
}

function isDraftScored(key) {
  return typeof draft.value.scores[key] === 'number'
}

function draftScore(key) {
  return draft.value.scores[key]
}

function draftValueText(key) {
  if (isDraftNa(key)) return t('events.rating.na')
  if (isDraftScored(key)) return String(draft.value.scores[key])
  return t('events.rating.unrated')
}

function setScore(key, score) {
  const scores = { ...draft.value.scores }
  if (scores[key] === score) {
    delete scores[key]
  } else {
    scores[key] = score
    draft.value.na = draft.value.na.filter((item) => item !== key)
  }
  draft.value.scores = scores
}

function toggleNa(key) {
  if (draft.value.na.includes(key)) {
    draft.value.na = draft.value.na.filter((item) => item !== key)
    return
  }

  draft.value.na = [...draft.value.na, key]
  const scores = { ...draft.value.scores }
  delete scores[key]
  draft.value.scores = scores
}

function toggleRevisit(value) {
  draft.value.revisit = draft.value.revisit === value ? '' : value
}

function openSheet() {
  emit('update:sheetOpen', true)
}

function closeSheet() {
  emit('update:sheetOpen', false)
}

function resetDraft() {
  draft.value = normalizeEventRating(null)
}
</script>

<style scoped>
.rating-section {
  margin-top: 18px;
}

.section-head {
  margin-bottom: 14px;
}

.section-label {
  color: var(--app-text-tertiary);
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

.rating-card {
  display: block;
  padding: 20px;
  border-radius: var(--radius-large);
  background: var(--app-surface);
  box-shadow: var(--app-shadow);
  color: var(--app-text);
}

.rating-card--empty {
  padding: 18px;
}

.rating-hero {
  display: flex;
  align-items: flex-end;
  gap: 12px;
  min-width: 0;
}

.rating-hero__score {
  display: flex;
  align-items: baseline;
  gap: 4px;
  flex-shrink: 0;
}

.rating-hero__score strong {
  font-size: 40px;
  font-weight: 700;
  line-height: 0.95;
  letter-spacing: -0.06em;
}

.rating-hero__score span {
  color: var(--app-text-tertiary);
  font-size: var(--font-body);
  font-weight: 600;
}

.rating-hero__copy {
  display: flex;
  flex-direction: column;
  gap: 5px;
  min-width: 0;
  padding-bottom: 2px;
}

.rating-hero__copy strong {
  font-size: var(--font-body-lg);
  font-weight: 700;
}

.rating-hero__copy span {
  color: var(--app-text-tertiary);
  font-size: var(--font-small);
  line-height: 1.45;
}

.rating-hero__edit {
  flex-shrink: 0;
  margin-left: auto;
  align-self: center;
  padding: 7px 12px;
  border: none;
  border-radius: var(--radius-pill);
  background: var(--app-surface-soft);
  color: var(--app-text);
  font-family: inherit;
  font-size: var(--font-small);
  font-weight: 700;
  line-height: 1.2;
  cursor: pointer;
  transition: transform 140ms ease;
}

.rating-hero__edit:active {
  transform: scale(0.95);
}

.rating-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
  margin-top: 16px;
}

.rating-cell {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  min-height: 44px;
  padding: 8px 12px;
  border-radius: var(--radius-small);
  background: var(--app-surface-soft);
}

.rating-cell__label {
  min-width: 0;
  color: var(--app-text-secondary);
  font-size: var(--font-small);
  font-weight: 600;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.rating-cell__weight,
.rating-row__weight {
  margin-left: 5px;
  color: var(--app-text-tertiary);
  font-size: var(--font-caption);
  font-weight: 500;
  white-space: nowrap;
}

.rating-cell__value {
  flex-shrink: 0;
  font-size: var(--font-title);
  font-weight: 700;
}

.rating-cell__muted {
  flex-shrink: 0;
  color: var(--app-text-tertiary);
  font-size: var(--font-caption);
}

.rating-cell--unrated {
  opacity: 0.7;
}

.rating-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 12px;
}

.rating-tag {
  display: inline-flex;
  align-items: center;
  max-width: 100%;
  padding: 5px 9px;
  border-radius: var(--radius-pill);
  font-size: var(--font-caption);
  font-weight: 600;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.rating-tag--good {
  background: rgba(53, 199, 122, 0.14);
  color: #187a4b;
}

.rating-tag--bad {
  background: rgba(214, 69, 69, 0.12);
  color: #b23b3b;
}

.rating-revisit {
  margin-top: 12px;
  color: var(--app-text-tertiary);
  font-size: var(--font-small);
}

.rating-revisit strong {
  color: var(--app-text);
}

.rating-empty {
  display: flex;
  align-items: center;
  gap: 12px;
  min-width: 0;
}

.rating-empty__mark {
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 42px;
  height: 42px;
  border-radius: 50%;
  background: var(--app-surface-soft);
  color: var(--app-text-secondary);
  font-size: var(--font-title-xl);
}

.rating-empty__copy {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}

.rating-empty__copy strong {
  font-size: var(--font-body-lg);
  font-weight: 700;
}

.rating-empty__copy span {
  color: var(--app-text-tertiary);
  font-size: var(--font-small);
  line-height: 1.5;
}

.rating-empty__action {
  flex-shrink: 0;
  margin-left: auto;
  padding: 7px 12px;
  border: none;
  border-radius: var(--radius-pill);
  background: var(--app-surface-soft);
  color: var(--app-text);
  font-family: inherit;
  font-size: var(--font-small);
  font-weight: 700;
  line-height: 1.2;
  cursor: pointer;
  transition: transform 140ms ease;
}

.rating-empty__action:active {
  transform: scale(0.95);
}

/* ── 评分面板 ── */

.rating-sheet-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}

.rating-sheet-head .sheet-title {
  margin: 0;
}

.rating-sheet-desc {
  margin-top: 6px;
  color: var(--app-text-tertiary);
  font-size: var(--font-body);
  line-height: 1.6;
}

.rating-sheet-close {
  flex-shrink: 0;
  width: 28px;
  height: 28px;
  border: none;
  border-radius: 50%;
  background: var(--app-surface-soft);
  color: var(--app-text-tertiary);
  font-size: var(--font-title-lg);
  line-height: 1;
}

.rating-sheet-progress {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 14px;
  padding: 10px 12px;
  border-radius: var(--radius-small);
  background: var(--app-surface-soft);
  color: var(--app-text-tertiary);
  font-size: var(--font-small);
}

.rating-sheet-progress strong {
  color: var(--app-text);
  font-size: var(--font-body);
}

.rating-group {
  margin-top: 20px;
}

.rating-group__title {
  margin-bottom: 10px;
  color: var(--app-text-tertiary);
  font-size: var(--font-small);
  font-weight: 700;
  letter-spacing: 0.04em;
}

.rating-row {
  padding: 10px 12px;
  border-radius: var(--radius-small);
  background: var(--app-surface-soft);
}

.rating-row + .rating-row {
  margin-top: 8px;
}

.rating-row--na {
  opacity: 0.72;
}

.rating-row__head {
  display: flex;
  align-items: center;
  gap: 8px;
}

.rating-row__label {
  flex: 1;
  min-width: 0;
  color: var(--app-text);
  font-size: var(--font-body);
  font-weight: 600;
}

.rating-row__value {
  flex-shrink: 0;
  min-width: 38px;
  color: var(--app-text);
  font-size: var(--font-body-lg);
  font-weight: 700;
  text-align: right;
}

.rating-row--na .rating-row__value {
  color: var(--app-text-tertiary);
  font-size: var(--font-caption);
}

.rating-na-btn {
  flex-shrink: 0;
  padding: 4px 8px;
  border: none;
  border-radius: var(--radius-pill);
  background: transparent;
  color: var(--app-text-tertiary);
  font-size: var(--font-caption);
  font-weight: 600;
}

.rating-na-btn--on {
  background: var(--app-text);
  color: var(--app-surface);
}

.rating-meter {
  display: flex;
  gap: 3px;
  margin-top: 9px;
}

.rating-meter--disabled {
  opacity: 0.35;
}

.rating-meter__segment {
  flex: 1;
  min-width: 0;
  height: 22px;
  padding: 0;
  border: none;
  border-radius: 4px;
  background: color-mix(in srgb, var(--app-text) 8%, transparent);
  transition: background 120ms ease, transform 120ms ease;
}

.rating-meter__segment--filled {
  background: var(--app-text);
}

.rating-meter__segment--active {
  background: var(--app-text);
  box-shadow: 0 0 0 2px var(--app-surface-soft), 0 0 0 3px var(--app-text);
}

.rating-meter__segment:active {
  transform: scale(0.96);
}

.rating-feelings {
  padding-top: 18px;
  border-top: 1px solid var(--app-border);
}

.rating-field {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.rating-field + .rating-field {
  margin-top: 16px;
}

.rating-field__label {
  color: var(--app-text-secondary);
  font-size: var(--font-small);
  font-weight: 700;
}

.rating-revisit-options {
  display: flex;
  gap: 8px;
}

.rating-revisit-option {
  flex: 1;
  min-width: 0;
  height: 38px;
  padding: 0 8px;
  border: none;
  border-radius: var(--radius-small);
  background: var(--app-surface-soft);
  color: var(--app-text-secondary);
  font-size: var(--font-small);
  font-weight: 600;
}

.rating-revisit-option--active {
  background: var(--app-text);
  color: var(--app-surface);
}

.rating-sheet-hint {
  margin: 18px 0 6px;
  color: var(--app-text-tertiary);
  font-size: var(--font-caption);
  line-height: 1.5;
  text-align: center;
}

html.theme-dark .rating-tag--good {
  background: rgba(53, 199, 122, 0.18);
  color: #7ee2ae;
}

html.theme-dark .rating-tag--bad {
  background: rgba(214, 69, 69, 0.18);
  color: #ff9a9a;
}

@media (max-width: 360px) {
  .rating-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
