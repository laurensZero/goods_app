// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { normalizeEvent } from '@/stores/events'

// 迁移后 events 行的 cover_image / photos[].ref 是新形态，本地一律翻译回 uri + cloudFileName
describe('normalizeEvent 的 ref 读取', () => {
  it('封面 ref → cloud-image:// + coverImageData.cloudFileName', () => {
    const event = normalizeEvent({
      id: 'evt1',
      name: '展会',
      coverImage: 'cloud:event-cover__evt1__1.jpg'
    })

    expect(event.coverImage).toBe('cloud-image://event-cover__evt1__1.jpg')
    expect(event.coverImageData?.cloudFileName).toBe('event-cover__evt1__1.jpg')
    expect(event.coverImageData?.uri).toBe('cloud-image://event-cover__evt1__1.jpg')
  })

  it('照片 ref → uri + cloudFileName', () => {
    const event = normalizeEvent({
      id: 'evt1',
      name: '展会',
      photos: [{ id: 'p1', ref: 'cloud:event-photo__evt1__p1__1.jpg', caption: '门口' }]
    })

    expect(event.photos).toEqual([
      {
        id: 'p1',
        caption: '门口',
        uri: 'cloud-image://event-photo__evt1__p1__1.jpg',
        cloudFileName: 'event-photo__evt1__p1__1.jpg'
      }
    ])
  })

  it('旧形态（uri + cloudFileName）不受影响', () => {
    const event = normalizeEvent({
      id: 'evt1',
      coverImage: 'cloud-image://event-cover__evt1__1.jpg',
      coverImageData: { cloudFileName: 'event-cover__evt1__1.jpg', storageMode: 'cloud-local' },
      photos: [{ id: 'p1', uri: 'cloud-image://event-photo__evt1__p1__1.jpg' }]
    })

    expect(event.coverImage).toBe('cloud-image://event-cover__evt1__1.jpg')
    expect(event.coverImageData.cloudFileName).toBe('event-cover__evt1__1.jpg')
    expect(event.photos[0].uri).toBe('cloud-image://event-photo__evt1__p1__1.jpg')
  })

  it('活动中的 B 站创作者保留完整资料快照', () => {
    const event = normalizeEvent({
      id: 'evt1',
      bilibiliUploaders: [{
        mid: '946974',
        name: '影视飓风',
        avatar: 'https://i0.hdslb.com/a.jpg',
        sign: '无限进步',
        fans: 19227638,
        official: '官方认证'
      }]
    })

    expect(event.bilibiliUploaders).toEqual([{
      mid: '946974',
      name: '影视飓风',
      avatar: 'https://i0.hdslb.com/a.jpg',
      sign: '无限进步',
      fans: 19227638,
      official: '官方认证'
    }])
  })
})
