import { Capacitor } from '@capacitor/core'
import {
  biliJson,
  biliSearchJson,
  getWbiQuery
} from '@/utils/bilibili/api'

const BILIBILI_REFERER = 'https://www.bilibili.com/'
export const BILIBILI_MEDIA_HEADERS = {
  Referer: BILIBILI_REFERER,
  Origin: 'https://www.bilibili.com',
  Accept: '*/*',
  'User-Agent': 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 Chrome/120.0.0.0 Mobile Safari/537.36'
}

function toHttpsUrl(url) {
  const raw = String(url || '').trim()
  if (raw.startsWith('//')) return `https:${raw}`
  if (raw.startsWith('http://')) return `https://${raw.slice(7)}`
  return raw
}

async function prepareBilibiliMediaUrl(url) {
  const normalizedUrl = toHttpsUrl(url)
  if (!normalizedUrl) return ''
  if (!Capacitor.isNativePlatform()) {
    return `/bilibili-media?url=${encodeURIComponent(normalizedUrl)}`
  }
  return normalizedUrl
}

// 开发代理 /bilibili-media 需能识别的 B 站媒体域名（与 vite.config.js 白名单保持一致）。
const BILIBILI_MEDIA_HOST_PATTERNS = [
  /(^|\.)bilivideo\.com$/i,
  /(^|\.)bilivideo\.cn$/i,
  /(^|\.)mountaintoys\.cn$/i
]

function isBilibiliMediaHost(hostname) {
  return BILIBILI_MEDIA_HOST_PATTERNS.some((pattern) => pattern.test(String(hostname || '')))
}

/**
 * 在多个候选播放地址里挑一条：
 * 1) 优先 https
 * 2) 优先 bilivideo.com（相对更稳的官方备份 CDN）
 * 3) 其次其它可识别的 B 站媒体域
 * 4) 其余原样保留（原生端可播任意域名）
 */
export function pickBilibiliMediaUrl(candidates = []) {
  const urls = Array.isArray(candidates) ? candidates : [candidates]
  const normalized = []
  const seen = new Set()
  for (const candidate of urls) {
    const url = toHttpsUrl(candidate)
    if (!url || seen.has(url)) continue
    seen.add(url)
    let host = ''
    try {
      host = new URL(url).hostname
    } catch {
      continue
    }
    normalized.push({ url, host })
  }
  if (!normalized.length) return ''

  const score = ({ url, host }) => {
    let value = url.startsWith('https://') ? 2 : 1
    if (/(^|\.)bilivideo\.com$/i.test(host)) value += 4
    else if (isBilibiliMediaHost(host)) value += 2
    return value
  }
  return normalized.sort((left, right) => score(right) - score(left))[0].url
}

function parseDuration(raw) {
  const match = String(raw || '').match(/^(\d+):([0-5]?\d)(?::([0-5]?\d))?$/)
  if (!match) return Number(raw) > 0 ? Number(raw) * 1000 : 0
  return ((Number(match[3] || 0) * 60 + Number(match[1])) * 60 + Number(match[2])) * 1000
}

function mapVideoToTrack(video = {}) {
  const bvid = String(video?.bvid || '').trim()
  return {
    id: `bili_${bvid || Date.now()}`,
    title: String(video?.title || '').replace(/<[^>]+>/g, '').trim(),
    artist: String(video?.author || video?.owner?.name || '').trim(),
    album: 'Bilibili',
    coverUrl: toHttpsUrl(video?.pic),
    durationMs: parseDuration(video?.duration),
    source: 'bilibili',
    bilibiliVideoId: bvid,
    neteaseSongId: '',
    qqSongId: ''
  }
}

export async function searchBilibiliVideos(keyword, limit = 20, page = 1) {
  const trimmed = String(keyword || '').trim()
  if (!trimmed) return []
  const query = await getWbiQuery({ search_type: 'video', keyword: trimmed, page, page_size: limit })
  const payload = await biliSearchJson(query)
  if (payload?.code !== 0) throw new Error(payload?.message || 'Bilibili 搜索失败')
  return (Array.isArray(payload?.data?.result) ? payload.data.result : []).map(mapVideoToTrack).filter((item) => item.bilibiliVideoId && item.title)
}

/**
 * 按 BV 号批量取封面（view 接口的 pic）。
 * 补救历史写入时丢了 coverUrl 的 B 站曲目（B 站没有像网易/QQ 那样的 songId 封面接口）。
 * @param {string[]} bvids
 * @returns {Promise<Record<string, string>>} bvid → coverUrl
 */
export async function fetchBilibiliCoverMap(bvids) {
  const ids = Array.from(new Set((Array.isArray(bvids) ? bvids : []).map((id) => String(id || '').trim()).filter(Boolean))).slice(0, 12)
  if (!ids.length) return {}
  const entries = await Promise.all(
    ids.map(async (bvid) => {
      try {
        const detail = await biliJson('/x/web-interface/view', { bvid })
        const cover = toHttpsUrl(detail?.pic)
        return cover ? [bvid, cover] : null
      } catch {
        return null
      }
    })
  )
  return Object.fromEntries(entries.filter(Boolean))
}

/**
 * 按 bvid 拉取视频元数据（UP 主/标题/封面等），附带分P明细 pages。
 * AI 试听链接文案可能只有歌名，播放器缺歌手时用它补全。
 * @param {string} bvid
 * @param {number} [page] 指定分P时按该分P的时长返回 durationMs
 * @returns {Promise<{ title: string, artist: string, coverUrl: string, durationMs: number, pages: Array<{ page: number, part: string, durationMs: number }> } | null>}
 */
export async function fetchBilibiliVideoMeta(bvid, page = 0) {
  const normalizedBvid = String(bvid || '').trim()
  if (!normalizedBvid) return null
  const detail = await biliJson('/x/web-interface/view', { bvid: normalizedBvid })
  if (!detail) return null
  const pages = (Array.isArray(detail?.pages) ? detail.pages : [])
    .map((item) => ({
      page: Math.max(0, Math.floor(Number(item?.page) || 0)),
      part: String(item?.part || '').trim(),
      durationMs: Number(item?.duration) > 0 ? Number(item.duration) * 1000 : 0
    }))
    .filter((item) => item.page > 0)
  const requestedPage = Math.max(0, Math.floor(Number(page) || 0))
  const pageMeta = requestedPage > 1 ? pages.find((item) => item.page === requestedPage) : null
  const topDurationMs = Number(detail?.duration) > 0 ? Number(detail.duration) * 1000 : 0
  return {
    title: String(detail?.title || '').replace(/<[^>]+>/g, '').trim(),
    artist: String(detail?.owner?.name || detail?.author || '').trim(),
    coverUrl: toHttpsUrl(detail?.pic),
    durationMs: pageMeta?.durationMs || topDurationMs,
    pages
  }
}

export async function fetchBilibiliPlayableUrl(bvid, page = 0) {
  const normalizedBvid = String(bvid || '').trim()
  if (!normalizedBvid) throw new Error('缺少 Bilibili 视频 BV 号')
  const detail = await biliJson('/x/web-interface/view', { bvid: normalizedBvid })
  // 多P视频第1P用顶层 cid；page>1 用 pages 里的对应 cid，越界/缺失回落顶层
  const pages = Array.isArray(detail?.pages) ? detail.pages : []
  const requestedPage = Math.max(0, Math.floor(Number(page) || 0))
  const pageEntry = requestedPage > 1 ? pages.find((item) => Number(item?.page) === requestedPage) : null
  const cid = pageEntry?.cid ?? detail?.cid
  if (!Capacitor.isNativePlatform()) {
    const webPlayData = await biliJson('/x/player/playurl', {
      bvid: normalizedBvid,
      cid,
      qn: 0,
      fnver: 0,
      fnval: 0,
      fourk: 1
    })
    // backup_url 是数组；primary 缺失时不能直接 String(backup_url)
    const durlItem = webPlayData?.durl?.[0] || {}
    const legacyCandidates = [
      durlItem.url,
      ...(Array.isArray(durlItem.backup_url) ? durlItem.backup_url : [])
    ]
    const legacyUrl = pickBilibiliMediaUrl(legacyCandidates)
    if (legacyUrl) return { url: await prepareBilibiliMediaUrl(legacyUrl), code: 0 }
  }
  const playData = await biliJson('/x/player/playurl', {
    bvid: normalizedBvid,
    cid,
    qn: 0,
    fnver: 0,
    fnval: 16,
    fourk: 1
  })
  const dashData = playData?.dash
  const audioStreams = Array.isArray(dashData?.audio) ? dashData.audio : []
  if (!audioStreams.length) throw new Error('该 Bilibili 视频没有可用音频流')
  const bestAudio = selectBilibiliAudioStream(audioStreams)
  const baseUrl = bestAudio?.baseUrl || bestAudio?.base_url
  const backupUrls = (Array.isArray(bestAudio?.backupUrl) ? bestAudio.backupUrl
    : Array.isArray(bestAudio?.backup_url) ? bestAudio.backup_url
      : [])
    .map((candidate) => toHttpsUrl(candidate))
    .filter(Boolean)
  // mcdn/bilivideo.cn 与 mountaintoys 有时可用但不稳；优先 bilivideo.com 备份
  const candidates = [baseUrl, ...backupUrls].map((candidate) => toHttpsUrl(candidate)).filter(Boolean)
  const url = pickBilibiliMediaUrl(candidates)
  if (!url) throw new Error('Bilibili 音频流地址为空')
  return {
    url: await prepareBilibiliMediaUrl(url),
    fallbackUrls: candidates.filter((candidate) => candidate !== url),
    code: 0
  }
}

export function selectBilibiliAudioStream(audioStreams = []) {
  const streams = Array.isArray(audioStreams) ? audioStreams.filter(Boolean) : []
  const browserFriendly = streams.filter((stream) => {
    const descriptor = `${stream?.mimeType || stream?.mime_type || ''} ${stream?.codecs || ''}`.toLowerCase()
    return !/(flac|opus|webm|dolby)/i.test(descriptor)
  })
  // 30250/30251/30280 等高规格流可能需要登录或额外权限；
  // 30232、30216 是普通账号更稳定可用的 AAC 流。
  const guestFriendly = browserFriendly.filter((stream) => [30232, 30216].includes(Number(stream?.id)))
  return [...(guestFriendly.length ? guestFriendly : browserFriendly.length ? browserFriendly : streams)]
    .sort((left, right) => Number(right?.bandwidth || 0) - Number(left?.bandwidth || 0))[0] || null
}

export function buildBilibiliWebUrl(bvid, page = 0) {
  const normalizedBvid = String(bvid || '').trim()
  if (!normalizedBvid) return ''
  const pageNumber = Math.max(0, Math.floor(Number(page) || 0))
  return pageNumber > 1
    ? `https://www.bilibili.com/video/${normalizedBvid}?p=${pageNumber}`
    : `https://www.bilibili.com/video/${normalizedBvid}`
}

export function parseBilibiliVideoId(input) {
  const raw = String(input || '').trim()
  // BV 号固定为 BV + 10 位字符。旧的 BV[a-zA-Z0-9]+ 会把 "BVx" 这样的输入也当成视频号，
  // 让「粘贴 BV/链接添加」在输入笔误时去请求接口报错，而不是回落成普通搜索。
  const match = raw.match(/BV[0-9A-Za-z]{10}/i)
  return match ? match[0] : ''
}

export { isTransientNetworkError, md5 } from '@/utils/bilibili/api'
