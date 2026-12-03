import { biliJson, biliLegacySearchJson, biliSearchJson, getWbiQuery } from './api'

// B 站搜索接口 2023 年后要求携带 dm_* 指纹参数；缺省时虽返回 code=0，
// 但 data 里只有 v_voucher、没有 result（表现为「搜不到任何人」）。
const DM_IMG_PARAMS = {
  dm_img_list: '[]',
  dm_img_str: 'V2ViR0wgMS4wIChPcGVuR0wgRVMgMi4wIENocm9taXVtKQ',
  dm_cover_img_str: 'QU5HTEUgKEludGVsLCBJbnRlbChSKSBVSEQgR3JhcGhpY3MgNjMwICgweDAwMDAzRTlCKSBEaXJlY3QzRDExIHZzXzVfMCBwc181XzAsIEQzRDExKUdvb2dsZSBJbmMuIChJbnRlbC',
  dm_img_inter: JSON.stringify({ ds: [], wh: [0, 0, 0], of: [0, 0, 0] })
}

// 连续输入时 B 站会在几百毫秒内把后续搜索降级成 v_voucher。搜索请求
// 至少间隔 1.2s；命中的重试等待依次递增，旧版接口作为最后兜底。
const SEARCH_MIN_INTERVAL_MS = 1200
const SEARCH_RETRY_DELAYS_MS = [700, 1600]
// 风控 / 请求过快：可以稍后重试或走旧接口，不需要直接报错。
const SEARCH_RETRYABLE_CODES = new Set([-412, -352, -509, -500, -799])

let nextSearchSlotAt = 0

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function reserveSearchSlot() {
  const now = Date.now()
  const wait = Math.max(0, nextSearchSlotAt - now)
  nextSearchSlotAt = Math.max(now, nextSearchSlotAt) + SEARCH_MIN_INTERVAL_MS
  if (wait > 0) await sleep(wait)
}

const HTML_TAG_RE = /<[^>]*>/g
const HTML_ENTITY_MAP = {
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#39;': "'",
  '&nbsp;': ' '
}

function stripHtml(value) {
  return String(value || '')
    .replace(HTML_TAG_RE, '')
    .replace(/&(amp|lt|gt|quot|#39|nbsp);/g, (entity) => HTML_ENTITY_MAP[entity] || entity)
    .trim()
}

function toHttpsUrl(url) {
  const raw = String(url || '').trim()
  if (raw.startsWith('//')) return `https:${raw}`
  if (raw.startsWith('http://')) return `https://${raw.slice(7)}`
  return raw
}

/** 接受纯数字 UID 或 B 站空间链接，返回 mid 字符串 */
export function parseBilibiliUid(input) {
  const raw = String(input || '').trim()
  if (/^\d{1,20}$/.test(raw)) return raw
  const match = raw.match(/space\.bilibili\.com\/(\d{1,20})/i)
  return match ? match[1] : ''
}

/**
 * 统一 card / search 两种返回结构。
 * 只保留展示所需的资料字段，不把整段上游 JSON 写进活动。
 */
export function normalizeBilibiliUploader(raw) {
  const mid = String(raw?.mid ?? raw?.uid ?? '').trim()
  if (!/^\d{1,20}$/.test(mid)) return null

  const name = stripHtml(raw?.name || raw?.uname || '')
  if (!name) return null

  return {
    mid,
    name,
    avatar: toHttpsUrl(raw?.face || raw?.upic || raw?.avatar || ''),
    sign: stripHtml(raw?.sign || raw?.usign || ''),
    fans: Math.max(0, Math.floor(Number(raw?.fans) || 0)),
    official: stripHtml(raw?.official_verify?.desc || raw?.verify_info || raw?.official || '')
  }
}

/** 兼容旧调用：把创作者列表裁剪成只含 UID 的行。 */
export function normalizeBilibiliUploaderIds(value) {
  if (!Array.isArray(value)) return []
  const seen = new Set()
  const result = []
  for (const item of value) {
    const mid = String(
      typeof item === 'string' || typeof item === 'number'
        ? item
        : item?.mid ?? item?.uid ?? ''
    ).trim()
    if (!/^\d{1,20}$/.test(mid) || seen.has(mid)) continue
    seen.add(mid)
    result.push({ mid })
  }
  return result
}

/**
 * 活动行内保存的 UP 主列表：去重、过滤非法项，保证同步字段形状稳定。
 * 只有 UID 的旧数据/云端行也要保留，等详情页刷新资料后再补全头像昵称。
 */
export function normalizeBilibiliUploaderList(value) {
  if (!Array.isArray(value)) return []
  const seen = new Set()
  const result = []
  for (const item of value) {
    const mid = String(
      typeof item === 'string' || typeof item === 'number'
        ? item
        : item?.mid ?? item?.uid ?? ''
    ).trim()
    if (!/^\d{1,20}$/.test(mid) || seen.has(mid)) continue
    seen.add(mid)
    result.push(normalizeBilibiliUploader({ ...(item || {}), mid }) || { mid })
  }
  return result
}

export function buildBilibiliSpaceUrl(mid) {
  const normalizedMid = String(mid || '').trim()
  return /^\d{1,20}$/.test(normalizedMid) ? `https://space.bilibili.com/${normalizedMid}` : ''
}

/** 按 UID 拉取 UP 主资料（card 接口无需登录） */
export async function fetchBilibiliUploader(input) {
  const mid = parseBilibiliUid(input)
  if (!mid) throw new Error('invalid-uid')

  let data
  try {
    data = await biliJson('/x/web-interface/card', { mid })
  } catch (error) {
    // card 接口对不存在的 UID 返回 code=-404 / 「啥都木有」
    if (/啥都木有|not\s*found|404/i.test(String(error?.message || ''))) {
      throw new Error('not-found')
    }
    throw error
  }
  const uploader = normalizeBilibiliUploader(data?.card)
  if (!uploader) throw new Error('not-found')
  return uploader
}

function hasUploaderResults(payload) {
  return Array.isArray(payload?.data?.result)
}

/**
 * 风控返回：code=0，但 data 只有 v_voucher、没有 numResults/result。
 * numResults 为 0 是正常空结果，不能当成风控。
 */
function isRateLimitedPayload(payload) {
  if (!payload || payload.code !== 0) return false
  const data = payload.data || {}
  return Boolean(data.v_voucher) || data.numResults == null
}

async function requestUploaderSearch(keyword, pageSize) {
  const params = {
    search_type: 'bili_user',
    keyword,
    page: 1,
    page_size: pageSize,
    web_location: '1430654',
    ...DM_IMG_PARAMS
  }

  let wbiError = null
  try {
    for (let attempt = 0; attempt <= SEARCH_RETRY_DELAYS_MS.length; attempt += 1) {
      await reserveSearchSlot()
      const query = await getWbiQuery(params)
      const payload = await biliSearchJson(query)
      if (payload?.code !== 0) {
        if (!SEARCH_RETRYABLE_CODES.has(Number(payload?.code))) {
          throw new Error(payload?.message || 'Bilibili 搜索失败')
        }
      } else if (hasUploaderResults(payload) || !isRateLimitedPayload(payload)) {
        return payload
      }
      if (attempt < SEARCH_RETRY_DELAYS_MS.length) {
        await sleep(SEARCH_RETRY_DELAYS_MS[attempt])
      }
    }
  } catch (error) {
    wbiError = error
  }

  // WBI 签名/接口连续被风控时，旧版接口往往还能返回结果。
  try {
    await reserveSearchSlot()
    const legacyQuery = new URLSearchParams({
      search_type: 'bili_user',
      keyword,
      page: '1'
    }).toString()
    const legacyPayload = await biliLegacySearchJson(legacyQuery)
    if (legacyPayload?.code === 0 && (hasUploaderResults(legacyPayload) || !isRateLimitedPayload(legacyPayload))) {
      return legacyPayload
    }
  } catch {
    // 旧接口也失败时，优先抛 WBI 的真实错误（网络/风控），否则统一报限流。
  }

  if (wbiError) throw wbiError
  throw new Error('rate-limited')
}

/** 按昵称搜索 UP 主（wbi 签名与音乐搜索共用） */
export async function searchBilibiliUploaders(keyword, limit = 12) {
  const trimmed = String(keyword || '').trim()
  if (!trimmed) return []

  const pageSize = Math.min(20, Math.max(1, Math.floor(Number(limit) || 12)))
  const payload = await requestUploaderSearch(trimmed, pageSize)
  const result = Array.isArray(payload?.data?.result) ? payload.data.result : []
  const seen = new Set()
  const uploaders = []
  for (const item of result) {
    const uploader = normalizeBilibiliUploader(item)
    if (!uploader || seen.has(uploader.mid)) continue
    seen.add(uploader.mid)
    uploaders.push(uploader)
    if (uploaders.length >= pageSize) break
  }
  return uploaders
}
