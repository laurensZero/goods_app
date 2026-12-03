import { describe, expect, it, vi, beforeEach } from 'vitest'

vi.mock('@/utils/bilibili/api', () => ({
  biliJson: vi.fn(),
  biliSearchJson: vi.fn(),
  biliLegacySearchJson: vi.fn(),
  getWbiQuery: vi.fn()
}))

import { biliJson, biliLegacySearchJson, biliSearchJson, getWbiQuery } from '@/utils/bilibili/api'
import {
  fetchBilibiliUploader,
  normalizeBilibiliUploader,
  normalizeBilibiliUploaderIds,
  normalizeBilibiliUploaderList,
  parseBilibiliUid,
  searchBilibiliUploaders
} from '@/utils/bilibili/users'

beforeEach(() => {
  vi.clearAllMocks()
})

describe('parseBilibiliUid', () => {
  it('accepts numeric UIDs and space links', () => {
    expect(parseBilibiliUid('123456')).toBe('123456')
    expect(parseBilibiliUid(' https://space.bilibili.com/946974?spm_id_from=333 ')).toBe('946974')
    expect(parseBilibiliUid('space.bilibili.com/2')).toBe('2')
  })

  it('rejects unrelated input', () => {
    expect(parseBilibiliUid('影视飓风')).toBe('')
    expect(parseBilibiliUid('https://www.bilibili.com/video/BV1xx411c7mD')).toBe('')
    expect(parseBilibiliUid('')).toBe('')
  })
})

describe('normalizeBilibiliUploader', () => {
  it('normalizes card and search shapes', () => {
    expect(normalizeBilibiliUploader({
      mid: 946974,
      name: '影视飓风',
      face: 'http://i2.hdslb.com/bfs/face/a.jpg',
      sign: '无限进步',
      fans: 19227638,
      official_verify: { desc: 'Bilibili 官方认证' }
    })).toEqual({
      mid: '946974',
      name: '影视飓风',
      avatar: 'https://i2.hdslb.com/bfs/face/a.jpg',
      sign: '无限进步',
      fans: 19227638,
      official: 'Bilibili 官方认证'
    })
  })

  it('strips search highlight tags and protocol-relative avatar URLs', () => {
    expect(normalizeBilibiliUploader({
      mid: '2',
      uname: '<em class="keyword">碧</em>诗',
      upic: '//i0.hdslb.com/bfs/face/b.jpg',
      usign: 'A &amp; B',
      fans: '123'
    })).toMatchObject({
      mid: '2',
      name: '碧诗',
      avatar: 'https://i0.hdslb.com/bfs/face/b.jpg',
      sign: 'A & B',
      fans: 123
    })
  })

  it('drops invalid rows, keeps UID-only rows, and dedupes by mid', () => {
    expect(normalizeBilibiliUploaderList([
      { mid: '1', name: 'A' },
      { mid: '1', name: 'A2' },
      { mid: '', name: 'B' },
      { mid: '2', name: '' },
      { mid: '3', name: 'C' }
    ])).toEqual([
      { mid: '1', name: 'A', avatar: '', sign: '', fans: 0, official: '' },
      { mid: '2' },
      { mid: '3', name: 'C', avatar: '', sign: '', fans: 0, official: '' }
    ])
  })

  it('can still reduce uploaders to UID-only rows', () => {
    expect(normalizeBilibiliUploaderIds([
      { mid: 1, name: 'A', fans: 99 },
      { mid: '1', name: 'A2' },
      { uid: 2, avatar: 'https://example.com/a.jpg' },
      '3',
      { mid: 'bad', name: 'Invalid' }
    ])).toEqual([{ mid: '1' }, { mid: '2' }, { mid: '3' }])
  })
})

describe('fetchBilibiliUploader', () => {
  it('loads a card by UID', async () => {
    biliJson.mockResolvedValueOnce({
      card: { mid: '2', name: '碧诗', face: 'https://i0.hdslb.com/a.jpg', fans: 1 }
    })

    await expect(fetchBilibiliUploader('space.bilibili.com/2')).resolves.toMatchObject({
      mid: '2',
      name: '碧诗'
    })
    expect(biliJson).toHaveBeenCalledWith('/x/web-interface/card', { mid: '2' })
  })

  it('rejects invalid UIDs before calling the API', async () => {
    await expect(fetchBilibiliUploader('not-a-uid')).rejects.toThrow('invalid-uid')
    expect(biliJson).not.toHaveBeenCalled()
  })

  it('throws not-found when the card is empty', async () => {
    biliJson.mockResolvedValueOnce({ card: null })
    await expect(fetchBilibiliUploader('999')).rejects.toThrow('not-found')
  })

  it('maps the API -404 message to not-found', async () => {
    biliJson.mockRejectedValueOnce(new Error('啥都木有'))
    await expect(fetchBilibiliUploader('999999999999')).rejects.toThrow('not-found')
  })
})

describe('searchBilibiliUploaders', () => {
  it('signs the user search with dm fingerprint params and maps results', async () => {
    getWbiQuery.mockResolvedValueOnce('signed=1')
    biliSearchJson.mockResolvedValueOnce({
      code: 0,
      data: {
        result: [
          { mid: 946974, uname: '<em>影视</em>飓风', upic: '//i0.hdslb.com/a.jpg', fans: 100 },
          { mid: 946974, uname: '重复项' }
        ]
      }
    })

    const result = await searchBilibiliUploaders('影视飓风', 5)
    expect(result).toHaveLength(1)
    expect(result[0]).toMatchObject({ mid: '946974', name: '影视飓风' })

    const params = getWbiQuery.mock.calls[0][0]
    expect(params).toMatchObject({
      search_type: 'bili_user',
      keyword: '影视飓风',
      page: 1,
      page_size: 5,
      web_location: '1430654'
    })
    expect(params.dm_img_str).toBeTruthy()
    expect(params.dm_img_inter).toContain('"ds"')
    expect(biliSearchJson).toHaveBeenCalledWith('signed=1')
  })

  it('returns an empty list for blank keywords', async () => {
    await expect(searchBilibiliUploaders('   ')).resolves.toEqual([])
    expect(getWbiQuery).not.toHaveBeenCalled()
  })

  it('retries and falls back to the legacy endpoint when WBI only returns v_voucher', async () => {
    vi.useFakeTimers()
    getWbiQuery.mockResolvedValue('signed=1')
    biliSearchJson.mockResolvedValue({
      code: 0,
      data: { v_voucher: 'voucher' }
    })
    biliLegacySearchJson.mockResolvedValueOnce({
      code: 0,
      data: {
        numResults: 1,
        result: [{ mid: 2, uname: '碧诗', upic: '//i0.hdslb.com/b.jpg' }]
      }
    })

    const promise = searchBilibiliUploaders('碧诗', 5)
    await vi.advanceTimersByTimeAsync(8000)

    await expect(promise).resolves.toEqual([
      expect.objectContaining({ mid: '2', name: '碧诗', avatar: 'https://i0.hdslb.com/b.jpg' })
    ])
    expect(biliSearchJson).toHaveBeenCalledTimes(3)
    expect(biliLegacySearchJson).toHaveBeenCalledTimes(1)
    vi.useRealTimers()
  })
})
