<!--
  活动「见到的 UP 主」绑定面板。
  支持两种入口：B 站 UID / 空间链接直接绑定，或按昵称搜索后选择。
-->
<template>
  <AppSheet
    :model-value="modelValue"
    sheet-class="event-uploader-sheet"
    @update:model-value="(v) => { if (!v) close() }"
    @closed="resetState"
  >
    <p class="sheet-title">{{ t('events.uploaderSheet.title') }}</p>
    <p class="uploader-desc">{{ t('events.uploaderSheet.desc') }}</p>

    <p v-if="selected.length > 0" class="uploader-selected">
      {{ t('events.uploaderSheet.selected', { count: selected.length }) }}
    </p>

    <section class="uploader-block">
      <span class="uploader-label">{{ t('events.uploaderSheet.uidLabel') }}</span>
      <div class="uploader-input-row">
        <input
          v-model="uidInput"
          class="uploader-input"
          type="text"
          inputmode="numeric"
          autocomplete="off"
          autocapitalize="off"
          spellcheck="false"
          :placeholder="t('events.uploaderSheet.uidPlaceholder')"
          @keydown.enter.prevent="bindByUid"
        />
        <button
          class="uploader-action"
          type="button"
          :disabled="binding || !uidInput.trim()"
          @click="bindByUid"
        >
          <span v-if="binding" class="uploader-spinner" aria-hidden="true" />
          {{ binding ? t('events.uploaderSheet.binding') : t('events.uploaderSheet.uidAction') }}
        </button>
      </div>
    </section>

    <div class="uploader-divider"><span>{{ t('events.uploaderSheet.or') }}</span></div>

    <section class="uploader-block">
      <span class="uploader-label">{{ t('events.uploaderSheet.searchLabel') }}</span>
      <div class="uploader-input-row">
        <input
          v-model="searchKeyword"
          class="uploader-input"
          type="search"
          autocomplete="off"
          autocapitalize="off"
          spellcheck="false"
          :placeholder="t('events.uploaderSheet.searchPlaceholder')"
          @keydown.enter.prevent="runSearch"
        />
        <button
          class="uploader-action"
          type="button"
          :disabled="searching || !searchKeyword.trim()"
          @click="runSearch"
        >
          <span v-if="searching" class="uploader-spinner" aria-hidden="true" />
          {{ searching ? t('events.uploaderSheet.searching') : t('common.search') }}
        </button>
      </div>
      <p class="uploader-hint">{{ t('events.uploaderSheet.searchHint') }}</p>

      <div v-if="results.length > 0" class="uploader-results">
        <button
          v-for="uploader in results"
          :key="uploader.mid"
          type="button"
          class="uploader-result"
          :class="{ 'uploader-result--added': isSelected(uploader.mid) }"
          :disabled="isSelected(uploader.mid)"
          @click="choose(uploader)"
        >
          <img
            v-if="uploader.avatar"
            class="uploader-avatar"
            :src="uploader.avatar"
            :alt="uploader.name"
            referrerpolicy="no-referrer"
            loading="lazy"
            decoding="async"
          />
          <span v-else class="uploader-avatar uploader-avatar--fallback">{{ uploader.name.charAt(0) }}</span>

          <span class="uploader-result__body">
            <strong class="uploader-result__name">{{ uploader.name }}</strong>
            <span class="uploader-result__meta">
              UID {{ uploader.mid }} · {{ t('events.uploaderSheet.fans', { count: formatFans(uploader.fans) }) }}
            </span>
            <span v-if="uploader.official" class="uploader-result__official">{{ uploader.official }}</span>
          </span>

          <span class="uploader-result__action">
            {{ isSelected(uploader.mid) ? t('events.uploaderSheet.added') : t('events.uploaderSheet.add') }}
          </span>
        </button>
      </div>

      <p v-else-if="searched && !searching" class="uploader-empty">{{ t('events.uploaderSheet.noResult') }}</p>
    </section>

    <p v-if="errorText" class="uploader-error">{{ errorText }}</p>

    <button class="sheet-cancel" type="button" @click="close">{{ t('common.done') }}</button>
  </AppSheet>
</template>

<script setup>
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import AppSheet from '@/components/common/AppSheet.vue'
import { useDialogBackButton } from '@/composables/useDialogBackButton'
import { fetchBilibiliUploader, parseBilibiliUid, searchBilibiliUploaders } from '@/utils/bilibili/users'

const { t, locale } = useI18n()

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  selected: { type: Array, default: () => [] }
})

const emit = defineEmits(['update:modelValue', 'select'])

const uidInput = ref('')
const searchKeyword = ref('')
const binding = ref(false)
const searching = ref(false)
const searched = ref(false)
const results = ref([])
const errorText = ref('')
let searchTimer = 0
let searchRequestId = 0

const selectedMids = computed(() => new Set(
  (Array.isArray(props.selected) ? props.selected : []).map((item) => String(item?.mid || ''))
))

const numberFormatter = computed(() => {
  try {
    return new Intl.NumberFormat(locale.value || undefined)
  } catch {
    return new Intl.NumberFormat()
  }
})

function formatFans(count) {
  return numberFormatter.value.format(Math.max(0, Number(count) || 0))
}

function isSelected(mid) {
  return selectedMids.value.has(String(mid || ''))
}

function close() {
  emit('update:modelValue', false)
}

useDialogBackButton(() => close(), () => props.modelValue)

function resetState() {
  uidInput.value = ''
  searchKeyword.value = ''
  binding.value = false
  searching.value = false
  searched.value = false
  results.value = []
  errorText.value = ''
  searchRequestId += 1
  clearSearchTimer()
}

function clearSearchTimer() {
  if (!searchTimer) return
  window.clearTimeout(searchTimer)
  searchTimer = 0
}

function resolveError(error, fallbackKey) {
  const code = String(error?.message || '')
  if (code === 'invalid-uid') return t('events.uploaderSheet.invalidUid')
  if (code === 'not-found') return t('events.uploaderSheet.notFound')
  return t(fallbackKey)
}

function choose(uploader) {
  if (!uploader?.mid || isSelected(uploader.mid)) return
  errorText.value = ''
  emit('select', uploader)
}

async function bindByUid() {
  if (binding.value) return
  const mid = parseBilibiliUid(uidInput.value)
  if (!mid) {
    errorText.value = t('events.uploaderSheet.invalidUid')
    return
  }
  if (isSelected(mid)) {
    errorText.value = t('events.uploaderSheet.alreadyBound')
    return
  }

  binding.value = true
  errorText.value = ''
  try {
    const uploader = await fetchBilibiliUploader(mid)
    // 等待期间用户关掉面板：不要继续往活动里塞人
    if (!props.modelValue) return
    if (isSelected(uploader.mid)) {
      errorText.value = t('events.uploaderSheet.alreadyBound')
      return
    }
    emit('select', uploader)
    uidInput.value = ''
  } catch (error) {
    if (props.modelValue) {
      errorText.value = resolveError(error, 'events.uploaderSheet.networkError')
    }
  } finally {
    binding.value = false
  }
}

async function runSearch() {
  const keyword = String(searchKeyword.value || '').trim()
  if (!keyword) return
  clearSearchTimer()

  const requestId = ++searchRequestId
  searching.value = true
  errorText.value = ''
  try {
    const uploaders = await searchBilibiliUploaders(keyword, 12)
    if (requestId !== searchRequestId) return
    results.value = uploaders
    searched.value = true
  } catch (error) {
    if (requestId !== searchRequestId) return
    results.value = []
    searched.value = true
    errorText.value = resolveError(error, 'events.uploaderSheet.searchError')
  } finally {
    if (requestId === searchRequestId) searching.value = false
  }
}

// 输入停顿后自动搜一次；手动搜索/回车仍可立即触发
watch(searchKeyword, (value) => {
  clearSearchTimer()
  errorText.value = ''
  // 新输入立即作废旧请求，避免慢响应把旧关键词的结果覆盖回来
  searchRequestId += 1
  const keyword = String(value || '').trim()
  if (!keyword) {
    results.value = []
    searched.value = false
    return
  }
  searchTimer = window.setTimeout(() => {
    searchTimer = 0
    void runSearch()
  }, 520)
})

onBeforeUnmount(() => {
  clearSearchTimer()
  searchRequestId += 1
})
</script>

<style scoped>
:global(.app-sheet-overlay--center .event-uploader-sheet.app-sheet--center) {
  width: min(520px, calc(100vw - 48px)) !important;
}

.sheet-title {
  margin: 0 0 6px;
  font-size: var(--font-title);
  font-weight: 700;
  color: var(--app-text);
  text-align: center;
}

.uploader-desc {
  margin: 0 0 16px;
  color: var(--app-text-tertiary);
  font-size: var(--font-small);
  line-height: 1.6;
  text-align: center;
}

.uploader-selected {
  margin: 0 0 12px;
  padding: 9px 12px;
  border-radius: var(--radius-small);
  background: color-mix(in srgb, var(--app-primary) 8%, transparent);
  color: var(--app-text-secondary);
  font-size: var(--font-small);
  font-weight: 600;
  text-align: center;
}

.uploader-block {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-bottom: 14px;
}

.uploader-label {
  color: var(--app-text-secondary);
  font-size: var(--font-body);
  font-weight: 600;
}

.uploader-input-row {
  display: flex;
  align-items: stretch;
  gap: 8px;
}

.uploader-input {
  flex: 1;
  min-width: 0;
  height: 46px;
  padding: 0 13px;
  border: 1px solid color-mix(in srgb, var(--app-border) 88%, transparent);
  border-radius: var(--radius-small);
  background: var(--app-surface);
  color: var(--app-text);
  font-size: var(--font-body-lg);
  outline: none;
  transition: border-color 0.16s ease, box-shadow 0.16s ease;
}

.uploader-input:focus {
  border-color: color-mix(in srgb, var(--app-text) 20%, transparent);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--app-text) 7%, transparent);
}

.uploader-input::-webkit-search-cancel-button {
  display: none;
}

.uploader-action {
  flex-shrink: 0;
  min-width: 86px;
  height: 46px;
  padding: 0 14px;
  border: none;
  border-radius: var(--radius-small);
  background: var(--app-primary);
  color: var(--app-surface);
  font-size: var(--font-body);
  font-weight: 600;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
}

.uploader-action:disabled {
  opacity: 0.45;
}

.uploader-spinner {
  width: 13px;
  height: 13px;
  border: 2px solid color-mix(in srgb, var(--app-surface) 45%, transparent);
  border-top-color: var(--app-surface);
  border-radius: 50%;
  animation: uploader-spin 0.8s linear infinite;
}

@keyframes uploader-spin {
  to { transform: rotate(360deg); }
}

.uploader-hint {
  margin: 0;
  color: var(--app-text-tertiary);
  font-size: var(--font-small);
  line-height: 1.5;
}

.uploader-divider {
  display: flex;
  align-items: center;
  gap: 10px;
  margin: 4px 0 14px;
  color: var(--app-text-tertiary);
  font-size: var(--font-small);
}

.uploader-divider::before,
.uploader-divider::after {
  content: '';
  flex: 1;
  height: 1px;
  background: color-mix(in srgb, var(--app-border) 70%, transparent);
}

.uploader-results {
  display: flex;
  flex-direction: column;
  gap: 6px;
  max-height: 320px;
  overflow-y: auto;
  overscroll-behavior: contain;
  scrollbar-width: thin;
  scrollbar-color: color-mix(in srgb, var(--app-text) 18%, transparent) transparent;
}

.uploader-result {
  display: flex;
  align-items: center;
  gap: 11px;
  width: 100%;
  padding: 9px 10px;
  border: 1px solid color-mix(in srgb, var(--app-border) 62%, transparent);
  border-radius: var(--radius-small);
  background: var(--app-surface);
  text-align: left;
  transition: background 0.14s ease, border-color 0.14s ease;
}

.uploader-result:active {
  background: var(--app-surface-soft);
}

.uploader-result--added {
  opacity: 0.6;
}

.uploader-avatar {
  flex-shrink: 0;
  width: 44px;
  height: 44px;
  border-radius: 50%;
  object-fit: cover;
  background: var(--app-surface-soft);
}

.uploader-avatar--fallback {
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--app-text-secondary);
  font-size: var(--font-title);
  font-weight: 700;
}

.uploader-result__body {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.uploader-result__name {
  color: var(--app-text);
  font-size: var(--font-body-lg);
  font-weight: 600;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.uploader-result__meta {
  color: var(--app-text-tertiary);
  font-size: var(--font-small);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.uploader-result__official {
  color: #f08a24;
  font-size: var(--font-small);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.uploader-result__action {
  flex-shrink: 0;
  padding: 4px 10px;
  border-radius: var(--radius-pill);
  background: var(--app-surface-soft);
  color: var(--app-text-secondary);
  font-size: var(--font-small);
  font-weight: 600;
}

.uploader-empty {
  margin: 4px 0 0;
  padding: 16px 0;
  color: var(--app-text-tertiary);
  font-size: var(--font-body);
  text-align: center;
}

.uploader-error {
  margin: 0 0 12px;
  color: #e5484d;
  font-size: var(--font-small);
  line-height: 1.5;
  text-align: center;
}

.sheet-cancel {
  width: 100%;
  height: 52px;
  border: 1px solid color-mix(in srgb, var(--app-border) 72%, transparent);
  border-radius: var(--radius-card);
  background: color-mix(in srgb, var(--app-glass) 78%, var(--app-surface));
  color: var(--app-text);
  font-size: var(--font-title);
  font-weight: 600;
}
</style>
