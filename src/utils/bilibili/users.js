import { biliJson, biliSearchJson, getWbiQuery } from './api'

// B 站搜索接口 2023 年后要求携带 dm_* 指纹参数；缺省时虽返回 code=0，
// 但 data 里只有 v_voucher、没有 result（表现为「搜不到任何人」）。
const DM_IMG_PARAMS = {
  dm_img_list: '[]',
  dm_img_str: 'V2ViR0wgMS4wIChPcGVuR0wgRVMgMi4wIENocm9taXVtKQ',
  dm_cover_img_str: 'QU5HTEUgKEludGVsLCBJbnRlbChSKSBVSEQgR3JhcGhpY3MgNjMwICgweDAwMDAzRTlCKSBEaXJlY3QzRDExIHZzXzVfMCBwc181XzAsIEQzRDExKUdvb2dsZSBJbmMuIChJbnRlbC',
  dm_img_inter: JSON.stringify({ ds: [], wh: [0, 0, 0], of: [0, 0, 0] })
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

/**
 * 活动同步边界只保留 B 站 UID。
 * 资料字段（昵称、头像、签名、认证、粉丝数）由本机缓存/详情页刷新提供。
 */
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

/** 活动行内保存的 UP 主列表：去重、过滤非法项，保证同步字段形状稳定 */
export function normalizeBilibiliUploaderList(value) {
  if (!Array.isArray(value)) return []
  const seen = new Set()
  const result = []
  for (const item of value) {
    const normalized = normalizeBilibiliUploader(item)
    if (!normalized || seen.has(normalized.mid)) continue
    seen.add(normalized.mid)
    result.push(normalized)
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

/** 按昵称搜索 UP 主（wbi 签名与音乐搜索共用） */
export async function searchBilibiliUploaders(keyword, limit = 12) {
  const trimmed = String(keyword || '').trim()
  if (!trimmed) return []

  const pageSize = Math.min(20, Math.max(1, Math.floor(Number(limit) || 12)))
  const query = await getWbiQuery({
    search_type: 'bili_user',
    keyword: trimmed,
    page: 1,
    page_size: pageSize,
    ...DM_IMG_PARAMS
  })
  const payload = await biliSearchJson(query)
  if (payload?.code !== 0) {
    throw new Error(payload?.message || 'Bilibili 搜索失败')
  }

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
