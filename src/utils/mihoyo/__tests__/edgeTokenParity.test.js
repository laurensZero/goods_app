import { describe, it, expect } from 'vitest'

// 同一个「stoken 换票」配方在两端各有一份实现：
//   - App / 网页端：src/utils/mihoyo/stokenRefresh.js
//   - Edge Function：supabase/functions/_shared/mihoyo-token.js
// 2026-11-20 米游社改版时只更新了 App 端，服务端还在用旧的 passport GET，
// 结果每日同步一直 -464。这里锁住两端的请求体与签名一致，防止再次分叉。
import {
  buildExchangeRequestBody as buildAppBody,
  makeMihoyoDsProd as makeAppDs,
  DS_SALT_PROD as APP_SALT_PROD,
} from '@/utils/mihoyo/stokenRefresh'
import {
  buildExchangeRequestBody as buildEdgeBody,
  makeDsProd as makeEdgeDs,
  DS_SALT_PROD as EDGE_SALT_PROD,
} from '../../../../supabase/functions/_shared/mihoyo-token.js'

const FIXED = { t: '1796522898', r: '123456' }

describe('stoken exchange 两端配方一致性', () => {
  it('SALT_PROD 常量一致', () => {
    expect(EDGE_SALT_PROD).toBe(APP_SALT_PROD)
  })

  it('换票请求体逐字节一致（字段顺序参与 Gson 哈希序）', () => {
    const args = { stoken: 'v2_abcDEF123+/=', mid: 'mid123', dstTokenType: 4 }
    expect(buildEdgeBody(args)).toBe(buildAppBody(args))
  })

  it('DS 签名一致，且随 body / 时间 / 随机数变化', () => {
    const body = buildEdgeBody({ stoken: 'v2_abc', mid: 'm1', dstTokenType: 2 })
    expect(makeEdgeDs(body, FIXED)).toBe(makeAppDs(body, FIXED))
    expect(makeEdgeDs(body, FIXED)).not.toBe(makeEdgeDs(`${body} `, FIXED))
    expect(makeEdgeDs(body, FIXED)).not.toBe(makeEdgeDs(body, { ...FIXED, t: '1796522899' }))
  })
})
