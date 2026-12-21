// @ts-check
/**
 * 年度报告云端配置（sync_manifest.annual_report_config）解析与默认值。
 *
 * 云端结构：{ enabled: boolean, years?: number[] }
 * - 未配置 / 非法值：默认关闭年度报告（必须显式读到 enabled: true 才显示）
 * - enabled: true 且 years 为空或缺失：只开放当年
 * - enabled: true 且 years 有值：只开放配置的年份（倒序）
 */

const MIN_YEAR = 2000
const MAX_YEAR = 2100

/**
 * 归一化云端原始配置。
 * @param {unknown} raw
 * @returns {{ enabled: boolean, years: number[] | null }}
 */
export function normalizeAnnualReportConfig(raw) {
  if (!raw || typeof raw !== 'object') {
    return { enabled: false, years: null }
  }
  const source = /** @type {{ enabled?: unknown, years?: unknown }} */ (raw)
  const years = []
  if (Array.isArray(source.years)) {
    for (const value of source.years) {
      const year = Number(value)
      if (Number.isInteger(year) && year >= MIN_YEAR && year <= MAX_YEAR && !years.includes(year)) {
        years.push(year)
      }
    }
  }
  years.sort((a, b) => b - a)
  return {
    enabled: source.enabled === true,
    years: years.length > 0 ? years : null
  }
}

/**
 * 年度报告是否启用（默认关闭，只有云端显式 enabled: true 才启用）。
 * @param {unknown} raw
 * @returns {boolean}
 */
export function isAnnualReportEnabled(raw) {
  return normalizeAnnualReportConfig(raw).enabled
}

/**
 * 当前允许查看/选择的年份列表（倒序）。
 * 未配置年份时只返回当年；是否显示入口由 isAnnualReportEnabled 决定。
 * @param {unknown} raw
 * @param {Date} [now]
 * @returns {number[]}
 */
export function getAnnualReportAllowedYears(raw, now = new Date()) {
  const config = normalizeAnnualReportConfig(raw)
  if (config.years && config.years.length > 0) return config.years
  return [now.getFullYear()]
}
