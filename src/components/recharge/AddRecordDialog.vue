<template>
  <AppSheet
    :model-value="show"
    size="wide"
    @update:model-value="close"
  >
    <p class="dialog-label">{{ isEditMode ? t('recharge.dialog.editLabel') : t('recharge.dialog.addLabel') }}</p>
    <h3 class="dialog-title">{{ isEditMode ? t('recharge.dialog.editTitle') : t('recharge.dialog.addTitle') }}</h3>

    <div class="dialog-fields">
      <template v-if="mode === 'preset'">
        <div v-if="catalogLoading" class="preset-state" role="status" aria-live="polite">
          <span class="preset-state__spinner" aria-hidden="true" />
          <p class="preset-state__text">{{ t('recharge.dialog.catalogLoading') }}</p>
        </div>

        <div v-else-if="presetGameCards.length === 0" class="preset-state">
          <p class="preset-state__text">
            {{ catalogError ? t('recharge.dialog.catalogError') : t('recharge.dialog.catalogEmpty') }}
          </p>
          <button v-if="catalogError" type="button" class="preset-state__retry" @click="retryCatalog">
            {{ t('recharge.dialog.catalogRetry') }}
          </button>
        </div>

        <template v-else>
          <div class="preset-section">
            <div class="preset-section__head">
              <div class="preset-section__title">
                <label class="field-label">{{ t('recharge.dialog.dataSource') }}</label>
                <button
                  type="button"
                  class="preset-refresh"
                  :disabled="catalogRefreshing"
                  :aria-label="t('recharge.dialog.catalogRefresh')"
                  :title="t('recharge.dialog.catalogRefresh')"
                  @click="manualRefreshCatalog"
                >
                  <svg
                    :class="['preset-refresh__icon', { 'preset-refresh__icon--spin': catalogRefreshing }]"
                    width="15"
                    height="15"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="2"
                    stroke-linecap="round"
                    stroke-linejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M21 12a9 9 0 1 1-2.64-6.36" />
                    <path d="M21 3v6h-6" />
                  </svg>
                </button>
              </div>
              <p class="field-tip">{{ t('recharge.dialog.dataSourceTip') }}</p>
            </div>

            <div class="preset-source-rail" role="radiogroup" :aria-label="t('recharge.dialog.dataSource')">
              <button
                v-for="entry in presetGameCards"
                :key="entry.key"
                type="button"
                role="radio"
                :aria-checked="form.presetGameKey === entry.key"
                :aria-label="`${entry.displayName} · ${t('recharge.dialog.tiers', { count: entry.optionCount })}`"
                :class="['preset-source', { 'preset-source--active': form.presetGameKey === entry.key }]"
                @click="form.presetGameKey = entry.key"
              >
                <span class="preset-source__name">{{ entry.displayName }}</span>
                <span v-if="entry.showRegion" class="preset-source__region">{{ entry.region }}</span>
                <span class="preset-source__count" aria-hidden="true">{{ entry.optionCount }}</span>
              </button>
            </div>
          </div>

          <div class="preset-section">
            <div class="preset-section__head">
              <label class="field-label">{{ t('recharge.dialog.dataTier') }}</label>
              <p class="field-tip">{{ selectedPresetGame ? t('recharge.dialog.tierTip') : t('recharge.dialog.selectGameFirst') }}</p>
            </div>

            <div v-if="presetOptionCards.length > 0" class="preset-grid preset-grid--option">
              <button
                v-for="option in presetOptionCards"
                :key="option.value"
                type="button"
                :class="['preset-card', 'preset-card--option', { 'preset-card--active': form.presetOptionKey === option.value }]"
                @click="form.presetOptionKey = option.value"
              >
                <div class="preset-card__media preset-card__media--option">
                  <LazyCachedImage
                    v-if="option.image"
                    :src="option.image"
                    :alt="option.name"
                    class="preset-card__image"
                    loading="lazy"
                  />
                  <div v-else class="preset-card__fallback">{{ option.name.slice(0, 1) || '?' }}</div>
                </div>
                <div class="preset-card__body">
                  <p class="preset-card__title">{{ option.name }}</p>
                  <p class="preset-card__meta">¥{{ option.amountText }}</p>
                </div>
              </button>
            </div>

            <div v-else class="preset-empty">{{ t('recharge.dialog.tierPlaceholder') }}</div>
          </div>
        </template>
      </template>

      <template v-if="mode !== 'preset'">
        <label class="field-label">{{ t('recharge.dialog.game') }}</label>
        <AppSelect v-model="form.game" :options="gameSelectOptions" :placeholder="t('recharge.dialog.gamePlaceholder')" />
        <input
          v-if="isCustomGame"
          v-model.trim="customGameName"
          class="field-input game-custom-input"
          type="text"
          :placeholder="t('recharge.dialog.customGamePlaceholder')"
        />

        <label class="field-label">{{ t('recharge.dialog.itemName') }}</label>
        <input v-model.trim="form.itemName" class="field-input" type="text" :placeholder="t('recharge.dialog.itemNamePlaceholder')" />

        <label class="field-label">{{ t('recharge.dialog.amount') }}</label>
        <input v-model="form.amount" class="field-input" type="number" min="0" step="1" :placeholder="t('recharge.dialog.amountPlaceholder')" />
      </template>

      <label class="field-label">{{ t('recharge.dialog.date') }}</label>
      <button type="button" class="date-field" @click="openDatePicker">
        <span :class="{ 'date-field__value--placeholder': !form.chargedAt }">
          {{ form.chargedAt || t('recharge.dialog.datePlaceholder') }}
        </span>
        <svg class="date-field__icon" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <rect x="3" y="5" width="18" height="16" rx="3" />
          <path d="M8 3V7" />
          <path d="M16 3V7" />
          <path d="M3 10H21" />
        </svg>
      </button>

      <label class="field-label">{{ t('recharge.dialog.note') }}</label>
      <textarea v-model.trim="form.note" class="field-textarea" rows="3" :placeholder="t('recharge.dialog.notePlaceholder')" />

      <label class="field-label">{{ t('recharge.dialog.imageUrl') }}</label>
      <div class="image-input-row">
        <input
          :value="imageInputValue"
          class="field-input image-url-input"
          type="text"
          inputmode="url"
          :placeholder="imageInputPlaceholder"
          @input="onImageUrlInput"
        />
        <button
          type="button"
          class="image-pick-btn"
          :aria-label="t('recharge.dialog.chooseImage')"
          @click="pickLocalImage"
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
            <circle cx="8.5" cy="8.5" r="1.5" />
            <polyline points="21 15 16 10 5 21" />
          </svg>
        </button>
      </div>
      <div v-if="form.image && isLocalImage(form.image)" class="image-preview-row">
        <LazyCachedImage :src="form.image" class="image-preview-thumb" :alt="t('recharge.dialog.imagePreview')" />
        <button type="button" class="image-remove-btn" :aria-label="t('common.remove')" @click="form.image = ''">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <line x1="18" y1="6" x2="6" y2="18" />
            <line x1="6" y1="6" x2="18" y2="18" />
          </svg>
        </button>
      </div>
    </div>

    <p v-if="errorText" class="error-text">{{ errorText }}</p>

    <div class="dialog-actions">
      <button type="button" class="btn btn--ghost" @click="close">{{ t('common.cancel') }}</button>
      <button type="button" class="btn btn--primary" @click="submit">{{ isEditMode ? t('recharge.dialog.saveEdit') : t('recharge.dialog.saveNew') }}</button>
    </div>
  </AppSheet>

  <AppDatePicker
    v-model:show="showDatePicker"
    v-model="datePickerValue"
    :z-index="2000"
    :is-tablet="isTabletViewport"
    :title="t('recharge.dialog.date')"
    :min-date="minDate"
    :max-date="maxDate"
    @confirm="onDateConfirm"
  />

  <AppToast :message="toastMsg" />
</template>

<script setup>
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import AppSelect from '@/components/common/AppSelect.vue'

const { t } = useI18n()
import AppSheet from '@/components/common/AppSheet.vue'
import AppDatePicker from '@/components/common/AppDatePicker.vue'
import AppToast from '@/components/common/AppToast.vue'
import LazyCachedImage from '@/components/image/LazyCachedImage.vue'
import { useTabletViewport } from '@/composables/viewport/useTabletViewport'
import { useToast } from '@/composables/useToast'
import { useRechargeCatalogStore } from '@/stores/rechargeCatalog'
import { formatDate } from '@/utils/format'
import { pickLinkedLocalImage, isLocalImageUri } from '@/utils/image/localImage'
import { validatePrice } from '@/utils/validate'
import { useDialogBackButton } from '@/composables/useDialogBackButton'

const GAME_LABEL_MAP = {
  hk4e_cn: '原神',
  hkrpg_cn: '崩坏：星穹铁道',
  bh3_cn: '崩坏3',
  nap_cn: '绝区零',
  abc_cn: '崩坏：因缘精灵',
  hyg_cn: '星布谷地'
}

const props = defineProps({
  show: {
    type: Boolean,
    default: false
  },
  record: {
    type: Object,
    default: null
  },
  gameOptions: {
    type: Array,
    default: () => []
  },
  mode: {
    type: String,
    default: 'manual'
  }
})

const emit = defineEmits(['update:show', 'save'])
const minDate = new Date(2000, 0, 1)
const maxDate = new Date(2100, 11, 31)

const form = reactive({
  presetGameKey: '',
  presetOptionKey: '',
  game: '',
  itemName: '',
  amount: '',
  chargedAt: '',
  note: '',
  image: ''
})

const errorText = ref('')
const showDatePicker = ref(false)
// 自定义游戏：下拉选中哨兵项后展示输入框，提交时用 customGameName
const CUSTOM_GAME_VALUE = '__custom__'
const isCustomGame = ref(false)
const customGameName = ref('')
const datePickerValue = ref(toDatePickerValue(formatDate(new Date(), 'YYYY-MM-DD')))
const isEditMode = computed(() => Boolean(props.record?.id))
const { isTabletViewport, updateViewport } = useTabletViewport()
const rechargeCatalogStore = useRechargeCatalogStore()
const { toastMsg, showToast } = useToast()
const catalogLoading = computed(() => rechargeCatalogStore.loading)
const catalogError = computed(() => rechargeCatalogStore.loadError)
const catalogRefreshing = computed(() => rechargeCatalogStore.refreshing)
const presetGameEntries = computed(() => {
  const source = rechargeCatalogStore.distribution || {}
  return Object.entries(source)
    .map(([key, value]) => {
      const gameBiz = String(value?.gameBiz || '').trim()
      const region = String(value?.region || '').trim()
      // 云端 label 优先：新增游戏无需发版；老数据/未填 label 时退回内置映射
      const displayName = String(value?.label || '').trim() || GAME_LABEL_MAP[gameBiz] || gameBiz || key
      const options = Array.isArray(value?.options) ? value.options : []
      return {
        key,
        gameBiz,
        region,
        displayName,
        options
      }
    })
    .filter((entry) => entry.options.length > 0)
})

const selectedPresetGame = computed(() => (
  presetGameEntries.value.find((entry) => entry.key === form.presetGameKey) || null
))

const presetGameCards = computed(() => {
  const nameCounts = new Map()
  for (const entry of presetGameEntries.value) {
    nameCounts.set(entry.displayName, (nameCounts.get(entry.displayName) || 0) + 1)
  }

  return presetGameEntries.value.map((entry) => ({
    ...entry,
    // 同一款游戏存在多个区服时才补区服，避免数据源一多整排都堆着 cn_gf01 之类的代号
    showRegion: (nameCounts.get(entry.displayName) || 0) > 1,
    optionCount: entry.options.length
  }))
})

const presetOptionCards = computed(() => {
  const target = selectedPresetGame.value
  if (!target) return []

  return target.options
    .map((option, index) => {
      const name = String(option?.name || '').trim()
      const amount = Number(option?.amount || 0)
      return {
        value: getPresetOptionValue(option, index),
        name,
        amount,
        amountText: amount.toFixed(2),
        image: String(option?.image || '').trim(),
        sourceIndex: index
      }
    })
    .sort((a, b) => {
      const nameCompare = a.name.localeCompare(b.name, 'zh-Hans-CN', { sensitivity: 'base', numeric: true })
      if (nameCompare !== 0) return nameCompare

      const amountCompare = a.amount - b.amount
      if (amountCompare !== 0) return amountCompare

      return a.sourceIndex - b.sourceIndex
    })
    .map(({ sourceIndex, amount, ...rest }) => rest)
})

const gameSelectOptions = computed(() => {
  const fromRecords = props.gameOptions.map((item) => ({ label: item, value: item }))
  const fromPresets = presetGameEntries.value.map((entry) => ({ label: entry.displayName, value: entry.displayName }))
  const map = new Map()

  for (const option of [...fromRecords, ...fromPresets]) {
    if (!option.value) continue
    if (!map.has(option.value)) {
      map.set(option.value, option)
    }
  }

  // 手动添加支持自定义游戏：保存后随记录进入 gameOptions，下次直接可选
  return [...Array.from(map.values()), { label: t('recharge.dialog.customGame'), value: CUSTOM_GAME_VALUE }]
})

function resetForm() {
  const target = props.record || {}
  const defaultPresetGameKey = props.mode === 'preset'
    ? String(presetGameEntries.value[0]?.key || '').trim()
    : ''
  const defaultPresetGame = presetGameEntries.value.find((entry) => entry.key === defaultPresetGameKey)

  form.presetGameKey = defaultPresetGameKey
  form.presetOptionKey = ''
  isCustomGame.value = false
  customGameName.value = ''
  form.game = String(target.game || defaultPresetGame?.displayName || props.gameOptions[0] || '').trim()
  form.itemName = String(target.itemName || '').trim()
  form.amount = target.amount == null ? '' : String(target.amount)
  form.chargedAt = String(target.chargedAt || formatDate(new Date(), 'YYYY-MM-DD')).trim()
  form.note = String(target.note || '').trim()
  form.image = String(target.image || '').trim()
  datePickerValue.value = toDatePickerValue(form.chargedAt)
  showDatePicker.value = false
  errorText.value = ''
}

function retryCatalog() {
  rechargeCatalogStore.retry()
}

async function manualRefreshCatalog() {
  if (catalogRefreshing.value) return
  const ok = await rechargeCatalogStore.refresh({ force: true })
  showToast(ok ? t('recharge.dialog.catalogRefreshed') : t('recharge.dialog.catalogRefreshFailed'))
}

function getPresetOptionValue(option, index) {
  const id = String(option?.id || '').trim()
  const name = String(option?.name || '').trim()
  const amount = Number(option?.amount || 0)
  return id || `${name}::${amount.toFixed(2)}::${index}`
}

function isLocalImage(uri) {
  return isLocalImageUri(uri)
}

const imageInputValue = computed(() => {
  // Hide raw local URIs from the text input — the preview thumbnail already shows the image.
  // Only display remote URLs in the input field.
  const raw = String(form.image || '').trim()
  if (!raw || isLocalImageUri(raw)) return ''
  return raw
})

const imageInputPlaceholder = computed(() => {
  if (form.image && isLocalImageUri(form.image)) {
    return t('recharge.dialog.localImageSelected')
  }
  return t('recharge.dialog.imagePlaceholder')
})

function onImageUrlInput(event) {
  form.image = String(event?.target?.value || '').trim()
}

async function pickLocalImage() {
  try {
    const result = await pickLinkedLocalImage()
    if (!result?.uri) return
    form.image = result.uri
  } catch (err) {
    console.error('[recharge] local image pick failed:', err)
  }
}

function applyPresetOption() {
  const targetGame = selectedPresetGame.value
  if (!targetGame || !form.presetOptionKey) return

  const found = targetGame.options.find((option, index) => {
    return getPresetOptionValue(option, index) === form.presetOptionKey
  })

  if (!found) return

  form.game = targetGame.displayName
  form.itemName = String(found.name || '').trim()
  form.amount = String(Number(found.amount || 0))
  form.image = String(found.image || '').trim()
}

function close() {
  showDatePicker.value = false
  emit('update:show', false)
}

useDialogBackButton(close, () => props.show)

function openDatePicker() {
  datePickerValue.value = toDatePickerValue(form.chargedAt)
  showDatePicker.value = true
}

function onDateConfirm({ selectedValues }) {
  const [year, month, day] = normalizeDateParts(selectedValues.join('-'))
  form.chargedAt = `${year}-${month}-${day}`
  datePickerValue.value = [year, month, day]
  showDatePicker.value = false
}

function submit() {
  const amountText = String(form.amount ?? '').trim()

  if (!amountText) {
    errorText.value = t('recharge.dialog.errorAmount')
    return
  }

  const amountValidation = validatePrice(amountText)

  if (!amountValidation.valid) {
    errorText.value = amountValidation.message
    return
  }

  const amountNumber = Number(amountText)

  if (amountNumber < 0) {
    errorText.value = t('recharge.dialog.errorNegative')
    return
  }

  const gameName = isCustomGame.value
    ? customGameName.value.trim()
    : String(form.game || '').trim()

  if (!gameName) {
    errorText.value = t(isCustomGame.value ? 'recharge.dialog.errorGameCustom' : 'recharge.dialog.errorGame')
    return
  }

  if (!form.itemName) {
    errorText.value = t('recharge.dialog.errorItem')
    return
  }

  if (!form.chargedAt || Number.isNaN(new Date(form.chargedAt).getTime())) {
    errorText.value = t('recharge.dialog.errorDate')
    return
  }

  emit('save', {
    game: gameName,
    itemName: form.itemName,
    amount: amountNumber,
    chargedAt: form.chargedAt,
    note: form.note,
    image: form.image
  })
}

watch(() => props.show, (value) => {
  if (value) resetForm()
}, { immediate: true })

watch(() => props.record, () => {
  if (props.show) resetForm()
})

// 自定义游戏哨兵：选中后置空下拉、展开输入框；改选真实选项时收起
watch(() => form.game, (val) => {
  if (val === CUSTOM_GAME_VALUE) {
    isCustomGame.value = true
    customGameName.value = ''
    form.game = ''
  } else if (val && isCustomGame.value) {
    isCustomGame.value = false
  }
})

watch(() => form.presetGameKey, (next) => {
  if (props.mode !== 'preset') return
  form.presetOptionKey = ''
  const target = presetGameEntries.value.find((entry) => entry.key === next)
  if (!target) return
  form.game = target.displayName
  form.itemName = ''
  form.amount = ''
  form.image = ''
})

watch(() => form.presetOptionKey, () => {
  if (props.mode !== 'preset') return
  applyPresetOption()
})

// 首次加载完成时目录可能比 resetForm 晚到：自动补选第一个数据源
watch(() => presetGameEntries.value.length, (length) => {
  if (props.mode !== 'preset' || !props.show || length === 0) return
  if (presetGameEntries.value.some((entry) => entry.key === form.presetGameKey)) return
  form.presetGameKey = presetGameEntries.value[0].key
})

function toDatePickerValue(dateString) {
  const [year, month, day] = normalizeDateParts(dateString)
  return [year, month, day]
}

function normalizeDateParts(dateString) {
  const fallback = new Date()
  const fallbackYear = `${fallback.getFullYear()}`
  const fallbackMonth = `${fallback.getMonth() + 1}`.padStart(2, '0')
  const fallbackDay = `${fallback.getDate()}`.padStart(2, '0')

  if (!dateString) {
    return [fallbackYear, fallbackMonth, fallbackDay]
  }

  const [year = fallbackYear, month = fallbackMonth, day = fallbackDay] = `${dateString}`.split('-')
  return [
    String(year || fallbackYear).padStart(4, '0'),
    String(month || fallbackMonth).padStart(2, '0'),
    String(day || fallbackDay).padStart(2, '0')
  ]
}

onMounted(() => {
  updateViewport()
})
</script>

<style scoped>
.dialog-label {
  color: var(--app-text-tertiary);
  font-size: var(--font-small);
  letter-spacing: 0.08em;
  text-transform: uppercase;
}

.dialog-title {
  margin-top: 4px;
  color: var(--app-text);
  font-size: var(--font-display);
  font-weight: 700;
  letter-spacing: -0.03em;
}

.dialog-fields {
  display: grid;
  gap: 8px;
  margin-top: 14px;
}

.preset-section {
  display: grid;
  gap: 10px;
  margin-bottom: 8px;
}

.preset-section__head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
}

.preset-section__title {
  display: flex;
  align-items: center;
  gap: 6px;
}

.preset-refresh {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  padding: 0;
  border: none;
  border-radius: 50%;
  background: var(--app-surface-soft);
  color: var(--app-text-tertiary);
  transition: transform var(--motion-fast) var(--motion-emphasis), color var(--motion-fast) var(--motion-emphasis);
}

.preset-refresh:active {
  transform: scale(var(--press-scale-button));
}

.preset-refresh:disabled {
  opacity: 0.55;
}

.preset-refresh__icon--spin {
  animation: preset-refresh-spin 0.9s linear infinite;
}

@keyframes preset-refresh-spin {
  to {
    transform: rotate(360deg);
  }
}

.field-label {
  margin-top: 2px;
  color: var(--app-text-secondary);
  font-size: var(--font-body);
  font-weight: 500;
}

.field-tip {
  color: var(--app-text-tertiary);
  font-size: var(--font-small);
  text-align: right;
}

.preset-grid {
  display: grid;
  gap: 10px;
}

.preset-source-rail {
  display: flex;
  gap: 8px;
  margin: 0 -2px;
  padding: 2px;
  overflow-x: auto;
  scrollbar-width: none;
  scroll-snap-type: x proximity;
  -webkit-overflow-scrolling: touch;
}

.preset-source-rail::-webkit-scrollbar {
  display: none;
}

.preset-source {
  flex: 0 0 auto;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 36px;
  padding: 0 12px;
  border: 1px solid var(--app-border);
  border-radius: var(--radius-pill);
  background: var(--app-surface);
  color: var(--app-text-secondary);
  font-size: var(--font-body);
  font-weight: 500;
  white-space: nowrap;
  scroll-snap-align: start;
  transition:
    transform var(--motion-fast) var(--motion-emphasis),
    border-color var(--motion-fast) var(--motion-emphasis),
    background var(--motion-fast) var(--motion-emphasis),
    color var(--motion-fast) var(--motion-emphasis);
}

.preset-source:active {
  transform: scale(var(--press-scale-button));
}

.preset-source--active {
  border-color: var(--app-text);
  background: var(--app-text);
  color: var(--app-surface);
  font-weight: 600;
}

.preset-source__region {
  font-size: var(--font-small);
  opacity: 0.72;
}

.preset-source__count {
  min-width: 18px;
  padding: 0 5px;
  border-radius: var(--radius-pill);
  background: var(--app-surface-soft);
  color: var(--app-text-tertiary);
  font-size: 11px;
  line-height: 18px;
  text-align: center;
}

.preset-source--active .preset-source__count {
  background: color-mix(in srgb, var(--app-surface) 18%, transparent);
  color: var(--app-surface);
}

.preset-grid--option {
  grid-template-columns: repeat(auto-fit, minmax(112px, 1fr));
}

.preset-card {
  display: grid;
  gap: 10px;
  min-width: 0;
  padding: 10px;
  border: 1px solid var(--app-border);
  border-radius: var(--radius-card);
  background: var(--app-surface);
  box-shadow: var(--app-shadow);
  text-align: left;
  transition:
    transform var(--motion-fast) var(--motion-emphasis),
    border-color var(--motion-fast) var(--motion-emphasis),
    background var(--motion-fast) var(--motion-emphasis),
    box-shadow var(--motion-fast) var(--motion-emphasis);
}

.preset-card:active {
  transform: scale(var(--press-scale-button));
}

.preset-card--active {
  border-color: color-mix(in srgb, var(--app-text) 24%, transparent);
  background: color-mix(in srgb, var(--app-surface) 90%, var(--app-text) 10%);
  box-shadow: 0 14px 28px rgba(20, 20, 22, 0.08);
}

.preset-card__media {
  display: flex;
  align-items: center;
  justify-content: center;
  aspect-ratio: 1 / 1;
  overflow: hidden;
  border-radius: var(--radius-small);
  background: #ffffff;
}

.preset-card__media--option {
  aspect-ratio: 1;
}

.preset-card__image {
  width: 100%;
  height: 100%;
  object-fit: contain;
  background: #ffffff;
}

.preset-card__fallback {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  height: 100%;
  color: var(--app-text);
  font-size: 28px;
  font-weight: 700;
}

.preset-card__body {
  min-width: 0;
}

.preset-card__title {
  color: var(--app-text);
  font-size: var(--font-body-lg);
  font-weight: 600;
  line-height: 1.35;
}

.preset-card__meta {
  margin-top: 4px;
  color: var(--app-text-tertiary);
  font-size: var(--font-small);
}

.preset-empty {
  padding: 14px 16px;
  border-radius: var(--radius-medium);
  background: var(--app-surface-soft);
  color: var(--app-text-tertiary);
  font-size: var(--font-body);
}

.preset-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
  padding: 26px 16px;
  border-radius: var(--radius-medium);
  background: var(--app-surface-soft);
  text-align: center;
}

.preset-state__spinner {
  width: 22px;
  height: 22px;
  border: 2px solid color-mix(in srgb, var(--app-text) 14%, transparent);
  border-top-color: var(--app-text-secondary);
  border-radius: 50%;
  animation: preset-spin 0.8s linear infinite;
}

.preset-state__text {
  color: var(--app-text-tertiary);
  font-size: var(--font-body);
}

.preset-state__retry {
  min-height: 34px;
  padding: 0 18px;
  border: 1px solid var(--app-border);
  border-radius: var(--radius-small);
  background: var(--app-surface);
  color: var(--app-text-secondary);
  font-size: var(--font-body);
  font-weight: 600;
  transition: transform var(--motion-fast) var(--motion-emphasis);
}

.preset-state__retry:active {
  transform: scale(var(--press-scale-button));
}

@keyframes preset-spin {
  to {
    transform: rotate(360deg);
  }
}

.field-input,
.date-field,
.field-textarea {
  width: 100%;
  border: 1px solid transparent;
  border-radius: var(--radius-small);
  background: var(--app-surface);
  color: var(--app-text);
  box-shadow: var(--app-shadow);
}

.field-input {
  height: var(--input-height);
  padding: 0 12px;
}

.game-custom-input {
  margin-top: 8px;
}

.image-input-row {
  display: flex;
  gap: 8px;
  align-items: center;
}

.image-url-input {
  flex: 1;
  min-width: 0;
}

.image-pick-btn {
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  width: var(--input-height);
  height: var(--input-height);
  border: 1px solid var(--app-border);
  border-radius: var(--radius-small);
  background: var(--app-surface);
  color: var(--app-text-secondary);
  cursor: pointer;
  transition: transform var(--motion-fast) var(--motion-emphasis), border-color var(--motion-fast) var(--motion-emphasis);
}

.image-pick-btn:active {
  transform: scale(var(--press-scale-button));
}

.image-preview-row {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 8px;
}

.image-preview-thumb {
  width: 72px;
  height: 72px;
  border-radius: var(--radius-xs);
  object-fit: cover;
  border: 1px solid var(--app-border);
  background: var(--app-surface-soft);
}

.image-remove-btn {
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  border: none;
  border-radius: 50%;
  background: var(--app-surface-soft);
  color: var(--app-text-tertiary);
  cursor: pointer;
  transition: transform var(--motion-fast) var(--motion-emphasis);
}

.image-remove-btn:active {
  transform: scale(var(--press-scale-button));
}

.date-field {
  display: flex;
  align-items: center;
  justify-content: space-between;
  min-height: var(--input-height);
  padding: 0 12px;
  box-shadow: var(--app-shadow);
  text-align: left;
  transition: border-color 0.16s ease, transform 0.16s ease, box-shadow 0.16s ease;
}

.field-textarea {
  min-height: 78px;
  padding: 10px 12px;
  resize: vertical;
}

.field-input:focus,
.date-field:focus-visible,
.field-textarea:focus {
  outline: none;
  border-color: color-mix(in srgb, var(--app-text) 18%, transparent);
}

.date-field:active {
  transform: scale(0.99);
}

.date-field__value--placeholder {
  color: var(--app-placeholder);
}

.date-field__icon {
  width: 18px;
  height: 18px;
  flex-shrink: 0;
  stroke: #8e8e93;
  stroke-width: 2;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.error-text {
  margin-top: 12px;
  color: #d34a4a;
  font-size: var(--font-body);
}

.dialog-actions {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
  margin-top: 14px;
}

.btn {
  height: var(--button-height);
  border: none;
  border-radius: var(--radius-small);
  font-size: var(--font-subtitle);
  font-weight: 600;
  transition: transform var(--motion-fast) var(--motion-emphasis), opacity var(--motion-fast) var(--motion-emphasis);
}

.btn:active {
  transform: scale(var(--press-scale-button));
}

.btn--ghost {
  background: var(--app-surface-soft);
  color: var(--app-text-secondary);
}

.btn--primary {
  background: var(--app-text);
  color: var(--app-surface);
}

@media (max-width: 520px) {
  .preset-grid--source {
    grid-template-columns: 1fr;
  }
}
</style>
