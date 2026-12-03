import { fetchBilibiliUploader, normalizeBilibiliUploader } from './users'

export const BILIBILI_UPLOADER_PROFILE_CACHE_KEY = 'goods_bilibili_uploader_profiles_v1'
export const BILIBILI_UPLOADER_PROFILE_REFRESH_MS = 24 * 60 * 60 * 1000
// 只有昵称没有头像的旧缓存也要尽快补全，但失败后 10 分钟内不重复打接口。
export const BILIBILI_UPLOADER_INCOMPLETE_RETRY_MS = 10 * 60 * 1000

const pendingRefreshes = new Map()

function getStorage() {
  try {
    return typeof globalThis?.localStorage?.getItem === 'function' ? globalThis.localStorage : null
  } catch {
    return null
  }
}

function readProfiles() {
  const storage = getStorage()
  if (!storage) return {}
  try {
    const parsed = JSON.parse(storage.getItem(BILIBILI_UPLOADER_PROFILE_CACHE_KEY) || '{}')
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {}
  } catch {
    return {}
  }
}

function writeProfiles(profiles) {
  const storage = getStorage()
  if (!storage) return
  try {
    storage.setItem(BILIBILI_UPLOADER_PROFILE_CACHE_KEY, JSON.stringify(profiles))
  } catch {
    // 本机缓存写入失败不应影响活动详情展示。
  }
}

function normalizeMid(value) {
  const mid = String(value || '').trim()
  return /^\d{1,20}$/.test(mid) ? mid : ''
}

function normalizeCachedProfile(raw) {
  const profile = normalizeBilibiliUploader(raw)
  if (!profile) return null
  return {
    ...profile,
    fetchedAt: Number(raw?.fetchedAt) || 0,
    lastAttemptAt: Number(raw?.lastAttemptAt) || Number(raw?.fetchedAt) || 0
  }
}

function saveCachedProfile(profile, { fetchedAt = 0, lastAttemptAt = 0 } = {}) {
  const normalized = normalizeBilibiliUploader(profile)
  if (!normalized) return null
  const profiles = readProfiles()
  const previous = normalizeCachedProfile(profiles[normalized.mid])
  profiles[normalized.mid] = {
    ...normalized,
    fetchedAt: Number(fetchedAt) || previous?.fetchedAt || 0,
    lastAttemptAt: Number(lastAttemptAt) || previous?.lastAttemptAt || 0
  }
  writeProfiles(profiles)
  return profiles[normalized.mid]
}

export function getCachedBilibiliUploaderProfile(mid) {
  const normalizedMid = normalizeMid(mid)
  if (!normalizedMid) return null
  return normalizeCachedProfile(readProfiles()[normalizedMid])
}

/** 将本机缓存资料合并到活动里的 UID 记录；不会改写活动数据。 */
export function mergeBilibiliUploaderProfile(base, cached = null) {
  const mid = normalizeMid(base?.mid || base?.uid || cached?.mid)
  if (!mid) return null
  const profile = cached || getCachedBilibiliUploaderProfile(mid)
  return {
    mid,
    name: String(profile?.name || base?.name || '').trim(),
    avatar: String(profile?.avatar || base?.avatar || '').trim(),
    sign: String(profile?.sign || base?.sign || '').trim(),
    fans: Math.max(0, Math.floor(Number(profile?.fans ?? base?.fans) || 0)),
    official: String(profile?.official || base?.official || '').trim()
  }
}

/** 搜索/绑定成功后把资料放入本机缓存，编辑页可以直接复用。 */
export function cacheBilibiliUploaderProfile(profile, fetchedAt = Date.now()) {
  const timestamp = Number(fetchedAt) || Date.now()
  return saveCachedProfile(profile, { fetchedAt: timestamp, lastAttemptAt: timestamp })
}

/**
 * 详情页刷新单个资料：同一 UID 每 24 小时最多发起一次请求。
 * 请求失败时保留上次缓存，并且仍记录本次尝试时间，避免反复打开详情页打接口。
 */
export async function refreshBilibiliUploaderProfile(base, now = Date.now()) {
  const mid = normalizeMid(base?.mid || base?.uid)
  if (!mid) return null

  const cached = getCachedBilibiliUploaderProfile(mid)
  const fallback = mergeBilibiliUploaderProfile({ ...base, mid }, cached)
  const lastAttemptAt = Number(cached?.lastAttemptAt || cached?.fetchedAt || 0)
  const age = Number(now) - lastAttemptAt
  if (lastAttemptAt > 0) {
    const profileComplete = Boolean(cached?.name && cached?.avatar)
    const retryWindow = profileComplete
      ? BILIBILI_UPLOADER_PROFILE_REFRESH_MS
      : BILIBILI_UPLOADER_INCOMPLETE_RETRY_MS
    if (age < retryWindow) return fallback
  }

  if (pendingRefreshes.has(mid)) return pendingRefreshes.get(mid)

  const request = (async () => {
    try {
      const fresh = await fetchBilibiliUploader(mid)
      const saved = saveCachedProfile(fresh, { fetchedAt: Number(now) || Date.now(), lastAttemptAt: Number(now) || Date.now() })
      return mergeBilibiliUploaderProfile({ ...base, mid }, saved || fresh)
    } catch {
      if (cached) {
        saveCachedProfile(cached, { fetchedAt: cached.fetchedAt, lastAttemptAt: Number(now) || Date.now() })
      }
      return fallback
    } finally {
      pendingRefreshes.delete(mid)
    }
  })()

  pendingRefreshes.set(mid, request)
  return request
}

export async function refreshBilibiliUploaderProfiles(list, now = Date.now()) {
  const items = Array.isArray(list) ? list : []
  return Promise.all(items.map((item) => refreshBilibiliUploaderProfile(item, now)))
}
