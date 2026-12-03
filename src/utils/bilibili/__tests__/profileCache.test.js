// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/utils/bilibili/users', () => ({
  fetchBilibiliUploader: vi.fn(),
  normalizeBilibiliUploader(raw) {
    const mid = String(raw?.mid || raw?.uid || '').trim()
    if (!/^\d{1,20}$/.test(mid)) return null
    return {
      mid,
      name: String(raw?.name || '').trim(),
      avatar: String(raw?.avatar || raw?.face || '').trim(),
      sign: String(raw?.sign || '').trim(),
      fans: Number(raw?.fans) || 0,
      official: String(raw?.official || '').trim()
    }
  }
}))

import { fetchBilibiliUploader } from '@/utils/bilibili/users'
import {
  BILIBILI_UPLOADER_INCOMPLETE_RETRY_MS,
  BILIBILI_UPLOADER_PROFILE_REFRESH_MS,
  refreshBilibiliUploaderProfile
} from '@/utils/bilibili/profileCache'

beforeEach(() => {
  localStorage.clear()
  vi.clearAllMocks()
})

describe('Bilibili uploader profile cache', () => {
  it('refreshes once per UID per 24 hours and keeps the profile local', async () => {
    fetchBilibiliUploader.mockResolvedValue({
      mid: '946974',
      name: '影视飓风',
      avatar: 'https://i0.hdslb.com/a.jpg',
      sign: '无限进步',
      fans: 19227638,
      official: '官方认证'
    })

    const first = await refreshBilibiliUploaderProfile({ mid: '946974' }, 1000)
    const second = await refreshBilibiliUploaderProfile(
      { mid: '946974' },
      1000 + BILIBILI_UPLOADER_PROFILE_REFRESH_MS - 1
    )

    expect(first).toMatchObject({ mid: '946974', name: '影视飓风', fans: 19227638 })
    expect(second).toMatchObject({ name: '影视飓风', fans: 19227638 })
    expect(fetchBilibiliUploader).toHaveBeenCalledTimes(1)
    expect(localStorage.getItem('goods_bilibili_uploader_profiles_v1')).toContain('影视飓风')

    await refreshBilibiliUploaderProfile(
      { mid: '946974' },
      1000 + BILIBILI_UPLOADER_PROFILE_REFRESH_MS
    )
    expect(fetchBilibiliUploader).toHaveBeenCalledTimes(2)
  })

  it('retries incomplete cached profiles earlier than the 24h window', async () => {
    localStorage.setItem('goods_bilibili_uploader_profiles_v1', JSON.stringify({
      '946974': {
        mid: '946974',
        name: '影视飓风',
        avatar: '',
        sign: '',
        fans: 1,
        official: '',
        fetchedAt: 1000,
        lastAttemptAt: 1000
      }
    }))
    fetchBilibiliUploader.mockResolvedValue({
      mid: '946974',
      name: '影视飓风',
      avatar: 'https://i0.hdslb.com/a.jpg',
      sign: '无限进步',
      fans: 19227638,
      official: '官方认证'
    })

    const profile = await refreshBilibiliUploaderProfile(
      { mid: '946974' },
      1000 + BILIBILI_UPLOADER_INCOMPLETE_RETRY_MS
    )

    expect(profile).toMatchObject({
      mid: '946974',
      avatar: 'https://i0.hdslb.com/a.jpg'
    })
    expect(fetchBilibiliUploader).toHaveBeenCalledTimes(1)
  })
})
