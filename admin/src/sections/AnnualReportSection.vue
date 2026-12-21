<script setup>
import { computed, onMounted, reactive, ref } from 'vue'
import { loadAnnualReportConfig, saveAnnualReportConfig, clearAnnualReportConfig } from '../services/annualReport'
import { useConfirm } from '../composables/useConfirm'
import Skeleton from '../components/ui/Skeleton.vue'

const { confirm } = useConfirm()

const CURRENT_YEAR = new Date().getFullYear()
const MIN_YEAR = 2000
const MAX_YEAR = 2100

const form = reactive({
  enabled: false,
  years: [CURRENT_YEAR],
  customYear: ''
})

const status = ref({ text: '等待操作', type: 'default' })
const busy = ref('')
const loaded = ref(false)

function normalizeYears(list) {
  const years = []
  if (Array.isArray(list)) {
    for (const value of list) {
      const year = Number(value)
      if (Number.isInteger(year) && year >= MIN_YEAR && year <= MAX_YEAR && !years.includes(year)) {
        years.push(year)
      }
    }
  }
  return years.sort((a, b) => b - a)
}

const candidateYears = computed(() => {
  const years = new Set()
  for (let year = CURRENT_YEAR + 1; year >= CURRENT_YEAR - 5; year -= 1) years.add(year)
  for (const year of form.years) years.add(year)
  return [...years].sort((a, b) => b - a)
})

function setFormData(data) {
  const d = data && typeof data === 'object' ? data : null
  if (!d) {
    form.enabled = false
    form.years = [CURRENT_YEAR]
    form.customYear = ''
    return
  }
  const years = normalizeYears(d.years)
  form.enabled = d.enabled !== false
  form.years = years.length > 0 ? years : [CURRENT_YEAR]
  form.customYear = ''
}

function setStatus(text, type = 'default') {
  status.value = { text, type }
}

function addCustomYear() {
  const raw = String(form.customYear ?? '').trim()
  if (!raw) return
  const year = Number(raw)
  if (!Number.isInteger(year) || year < MIN_YEAR || year > MAX_YEAR) {
    setStatus(`请输入 ${MIN_YEAR}–${MAX_YEAR} 之间的年份。`, 'error')
    return
  }
  if (!form.years.includes(year)) {
    form.years = normalizeYears([...form.years, year])
  }
  form.customYear = ''
}

async function load() {
  busy.value = 'load'
  setStatus('正在加载年度报告配置…')
  try {
    const data = await loadAnnualReportConfig()
    setFormData(data)
    loaded.value = true
    setStatus(data ? '已加载年度报告配置。' : '年度报告未配置：默认关闭，客户端不显示入口。', 'ok')
  } catch (e) {
    setStatus(e?.message || '加载失败。', 'error')
  } finally {
    busy.value = ''
  }
}

async function save() {
  const years = normalizeYears(form.years)
  if (form.enabled && years.length === 0) {
    setStatus('开启年度报告时请至少选择一个开放年份。', 'error')
    return
  }
  const payload = {
    enabled: !!form.enabled,
    years
  }
  busy.value = 'save'
  setStatus('正在保存年度报告配置…')
  try {
    await saveAnnualReportConfig(payload)
    form.years = years
    setStatus(`年度报告配置已保存！（${payload.enabled ? '已启用' : '已关闭'}，可选年份：${years.join('、')}）`, 'ok')
  } catch (e) {
    setStatus(e?.message || '保存失败。', 'error')
  } finally {
    busy.value = ''
  }
}

async function clear() {
  const ok = await confirm({
    title: '清除年度报告配置',
    message: '确认清除年度报告配置？清除后将恢复默认：关闭年度报告，客户端不显示入口。',
    confirmText: '确认清除',
    danger: true
  })
  if (!ok) return
  busy.value = 'clear'
  setStatus('正在清除年度报告配置…')
  try {
    await clearAnnualReportConfig()
    setFormData(null)
    setStatus('年度报告配置已清除（恢复默认：关闭年度报告）。', 'ok')
  } catch (e) {
    setStatus(e?.message || '清除失败。', 'error')
  } finally {
    busy.value = ''
  }
}

onMounted(load)
</script>

<template>
  <p class="status-text">
    控制客户端「年度吃谷报告」是否显示以及可选择的年份。配置写入云端 sync_manifest.annual_report_config，对所有已同步的客户端生效；<strong>未配置时默认关闭</strong>，只有保存后读到 enabled: true 才显示。开启且未配置年份时默认只开放当年。
  </p>

  <Skeleton v-if="busy === 'load' && !loaded" variant="form" count="3" />
  <template v-else>
    <label class="checkbox-row">
      <input v-model="form.enabled" type="checkbox">
      <strong>启用年度报告</strong>
    </label>

    <div class="field">
      <span class="field-label">开放年份（可多选，未配置时默认仅当年）</span>
      <div class="year-grid">
        <label v-for="year in candidateYears" :key="year" class="checkbox-row year-checkbox">
          <input v-model="form.years" type="checkbox" :value="year">
          {{ year }} 年
          <span v-if="year === CURRENT_YEAR" class="year-current">当年</span>
        </label>
      </div>
    </div>

    <div class="field">
      <label class="field-label" for="annual-custom-year">添加其他年份</label>
      <div class="custom-year-row">
        <input
          id="annual-custom-year"
          v-model="form.customYear"
          class="input"
          type="number"
          :min="MIN_YEAR"
          :max="MAX_YEAR"
          placeholder="例如 2024"
          @keyup.enter="addCustomYear"
        >
        <button class="btn" type="button" @click="addCustomYear">添加年份</button>
      </div>
    </div>

    <p class="tip">
      未开启或未配置时客户端隐藏年度报告入口并拦截直接访问；开启后，不在开放年份中的年份不会出现在客户端的年份选择器里。
    </p>
  </template>

  <div class="actions">
    <button class="btn btn--primary" type="button" :disabled="busy === 'save'" @click="save">
      {{ busy === 'save' ? '保存中…' : '保存年度报告配置' }}
    </button>
    <button class="btn" type="button" :disabled="busy === 'load'" @click="load">
      {{ busy === 'load' ? '加载中…' : '重新加载' }}
    </button>
    <button class="btn btn--danger" type="button" :disabled="busy === 'clear'" @click="clear">
      {{ busy === 'clear' ? '清除中…' : '清除配置（恢复默认）' }}
    </button>
  </div>

  <p class="status-text" :class="status.type === 'ok' ? 'status-text--ok' : status.type === 'error' ? 'status-text--error' : ''">
    {{ status.text }}
  </p>
</template>

<style scoped>
.year-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(112px, 1fr));
  gap: 4px 10px;
  padding: 10px 12px;
  border-radius: var(--radius-xs);
  background: var(--app-surface-soft);
  border: 1px solid var(--app-border);
}

.year-checkbox {
  min-height: 28px;
}

.year-current {
  font-size: 11px;
  color: var(--app-text-tertiary);
}

.custom-year-row {
  display: flex;
  gap: 8px;
  align-items: center;
}

.custom-year-row .input {
  max-width: 180px;
}
</style>
