import { Capacitor, CapacitorHttp } from '@capacitor/core'
import { fetchWithPlatformBridge } from '@/utils/platform/http'
import { md5 } from '@/utils/md5'

const BILIBILI_API_BASE = 'https://api.bilibili.com'
const BILIBILI_PROXY_PREFIX = '/bilibili-api'
const BILIBILI_REFERER = 'https://www.bilibili.com/'
const BILIBILI_USER_AGENT =
  'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 Chrome/120.0.0.0 Mobile Safari/537.36'

const MIXIN_KEY_ENC_TAB = [
  46, 47, 18, 2, 53, 8, 23, 32, 15, 50, 10, 31, 58, 3, 45, 35, 27, 43,
  5, 49, 33, 9, 42, 19, 29, 28, 14, 39, 12, 38, 41, 13, 37, 48, 7,
  16, 24, 55, 40, 61, 26, 17, 0, 1, 60, 51, 30, 4, 22, 25, 54, 21,
  56, 59, 6, 63, 57, 62, 11, 36, 20, 34, 44, 52
]

let wbiKeyCache = null

// 未登录请求也需要一个浏览器会话标识，否则数据中心 IP 很容易被 B 站 412。
const SESSION_BUVID3 = `${Math.random().toString(16).slice(2, 18).padEnd(16, '0')}infoc`

export function buildBilibiliHeaders(extra = {}) {
  return {
    Referer: BILIBILI_REFERER,
    Origin: 'https://www.bilibili.com',
    'User-Agent': BILIBILI_USER_AGENT,
    Cookie: `buvid3=${SESSION_BUVID3}; b_nut=${Math.floor(Date.now() / 1000)}`,
    ...extra
  }
}

export function isTransientNetworkError(error) {
  const msg = String(error?.message || '').toLowerCase()
  return (
    error?.name === 'TypeError' ||
    msg.includes('unable to resolve host') ||
    msg.includes('no address associated with hostname') ||
    msg.includes('failed to fetch') ||
    msg.includes('timeout') ||
    msg.includes('econnrefused') ||
    msg.includes('econnreset') ||
    msg.includes('network')
  )
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

export async function biliJson(path, params = {}, options = {}) {
  const query = new URLSearchParams(Object.entries(params).map(([key, value]) => [key, String(value)]))
  const requestUrl = `${BILIBILI_API_BASE}${path}?${query.toString()}`
  let payload
  let status = 200

  const maxRetries = 2
  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    try {
      if (Capacitor.isNativePlatform()) {
        const response = await CapacitorHttp.get({
          url: requestUrl,
          headers: buildBilibiliHeaders()
        })
        payload = typeof response.data === 'string' ? JSON.parse(response.data) : response.data
        status = Number(response.status || 0)
      } else {
        const response = await fetchWithPlatformBridge(`${BILIBILI_PROXY_PREFIX}${path}?${query.toString()}`, {
          headers: { Referer: BILIBILI_REFERER }
        })
        const text = await response.text()
        const trimmed = text.trim()
        if (!trimmed || trimmed.startsWith('<')) {
          throw new Error('Bilibili 接口被风控拦截，请稍后重试')
        }
        payload = JSON.parse(trimmed)
        status = response.status
      }
      break
    } catch (error) {
      if (!isTransientNetworkError(error) || attempt >= maxRetries) throw error
      const jitter = Math.random() * 200 + 300
      const delay = jitter * Math.pow(2, attempt)
      console.warn(`[bilibili] API 请求失败，第 ${attempt + 1} 次重试，等待 ${Math.round(delay)}ms:`, error.message)
      await sleep(delay)
    }
  }

  if (status < 200 || status >= 300 || (!options.allowApiError && payload?.code !== 0)) {
    throw new Error(payload?.message || `Bilibili 请求失败（${status}）`)
  }
  return payload.data
}

async function biliRawJson(pathWithQuery) {
  const requestUrl = `${BILIBILI_API_BASE}${pathWithQuery}`
  if (Capacitor.isNativePlatform()) {
    const response = await CapacitorHttp.get({
      url: requestUrl,
      headers: buildBilibiliHeaders()
    })
    return typeof response.data === 'string' ? JSON.parse(response.data) : response.data
  }
  const response = await fetchWithPlatformBridge(`${BILIBILI_PROXY_PREFIX}${pathWithQuery}`, {
    headers: { Referer: BILIBILI_REFERER }
  })
  const text = await response.text()
  const trimmed = text.trim()
  if (!trimmed || trimmed.startsWith('<')) {
    throw new Error('Bilibili 接口被风控拦截，请稍后重试')
  }
  return JSON.parse(trimmed)
}

export async function biliSearchJson(query) {
  return biliRawJson(`/x/web-interface/wbi/search/type?${query}`)
}

/** 旧版搜索接口：WBI 搜索被风控（只返回 v_voucher）时作为兜底。 */
export async function biliLegacySearchJson(query) {
  return biliRawJson(`/x/web-interface/search/type?${query}`)
}

export async function getWbiQuery(params) {
  if (!wbiKeyCache || Date.now() - wbiKeyCache.time > 6 * 60 * 60 * 1000) {
    // 未登录时 nav 可能返回 code=-101（账号未登录），但 data.wbi_img 仍可用于搜索签名。
    const nav = await biliJson('/x/web-interface/nav', {}, { allowApiError: true })
    const imgUrl = String(nav?.wbi_img?.img_url || '')
    const subUrl = String(nav?.wbi_img?.sub_url || '')
    const imgKey = imgUrl.slice(imgUrl.lastIndexOf('/') + 1).split('.')[0]
    const subKey = subUrl.slice(subUrl.lastIndexOf('/') + 1).split('.')[0]
    if (!imgKey || !subKey) throw new Error('无法获取 Bilibili 搜索签名密钥')
    wbiKeyCache = {
      key: MIXIN_KEY_ENC_TAB.map((index) => `${imgKey}${subKey}`[index]).join('').slice(0, 32),
      time: Date.now()
    }
  }
  const signed = { ...params, wts: Math.floor(Date.now() / 1000) }
  const query = Object.keys(signed)
    .sort()
    .map((key) => `${encodeURIComponent(key)}=${encodeURIComponent(String(signed[key]).replace(/[!'()*]/g, ''))}`)
    .join('&')
  return `${query}&w_rid=${md5(query + wbiKeyCache.key)}`
}

export { md5 }
