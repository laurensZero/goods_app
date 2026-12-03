/**
 * 核心数据模型类型定义
 *
 * 这些类型是商品、活动等数据结构的权威来源。
 * 在 JSDoc 中通过 @type {import('@/types/models').GoodsItem} 引用。
 */

/** 商品图片条目 */
export interface GoodsImage {
  id: string
  uri: string
  kind: 'primary' | 'custom' | string
  label: string
  storageMode: 'remote' | 'local' | 'cloud-local' | 'inline-local' | string
  localPath: string
  cloudFileName: string
  mimeType: string
  fileSize: number
  isPrimary: boolean
}

/** 音乐轨道条目 */
export interface TrackItem {
  id: string
  title: string
  artist: string
  album: string
  coverUrl: string
  durationMs: number
  source: 'netease' | 'qq' | 'bilibili' | 'manual' | string
  neteaseSongId: string
  qqSongId: string
  bilibiliVideoId: string
  note?: string
}

/** 活动封面图片数据 */
export interface EventCoverImageData {
  uri?: string
  storageMode?: string
  cloudFileName?: string
  [key: string]: any
}

/** 活动费用明细 */
export interface EventExpenseItem {
  id: string
  name: string
  amount: string
}

/** 活动逐天票务条目（天数由 startDate~endDate 区间得出，按下标对应第 N 天） */
export interface DayTicketEntry {
  price: string
  ticketType: string
}

/** 状态时间线条目(纯状态历史;卖出金额数据存 GoodsItem 的 sell* 字段) */
export interface StatusTimelineEntry {
  status: string
  at: string
  note?: string
  unitIndex?: number
}

/** 逐件出谷信息(含义由 unitCollectStatusList 对应件的状态决定:在售=挂牌,已出=成交) */
export interface UnitSaleInfo {
  price?: string
  platform?: string
  fee?: string
  date?: string
}

/** 商品完整对象（业务层 shape，对应 normalizeGoodsInput 返回值） */
export interface GoodsItem {
  id: string
  name: string
  category: string
  ip: string
  goodsId: string
  isWishlist: boolean
  characters: string[]
  tags: string[]
  storageLocation: string
  variant: string
  size: string
  price: string
  actualPrice: string
  points: number | undefined
  acquiredAt: string
  saleAt: string
  saleReminderEnabled: boolean
  saleReminderOffsets: number[]
  unitAcquiredAtList: string[]
  unitActualPriceList: string[]
  unitCharacterList: string[]
  unitCollectStatusList: string[]
  coverImage: string
  images: GoodsImage[]
  tracks: TrackItem[]
  note: string
  quantity: number
  updatedAt: number
  currency: string
  actualPriceCurrency: string
  collectStatus: string
  shippingFee: string
  /** 出谷信息:含义由 collectStatus 决定(在售=挂牌价/平台,已出=成交价/平台/手续费) */
  sellPrice: string
  sellPlatform: string
  sellFee: string
  sellDate: string
  unitSaleInfoList: (UnitSaleInfo | null)[]
  statusTimeline: StatusTimelineEntry[]
  /** 主列表手动序 JSON：custom=自定义完整序；createdAt/acquiredAt/name/price=各模式同键次级序 */
  manualOrders: {
    custom?: number
    createdAt?: number
    acquiredAt?: number
    name?: number
    price?: number
  }
  /**
   * 自定义字段值：键 = presets.customFieldDefs 的 id，值统一存字符串。
   * 键存在 = 这件谷子「添加了」该字段（空串 = 已添加未填）；定义见 utils/goods/customFields.js
   */
  customFields: Record<string, string>
  /** 星标标记：一键筛选/批量加星用，随同步走 */
  starred: boolean
  /** 本地软删除标记：trashed=1 的行 getItems 不返回，回收站通过 Preferences 单独管理 */
  trashed: boolean
}

/** 商品表单状态（GoodsItem 去掉 id/updatedAt/coverImage） */
export type GoodsFormState = Omit<GoodsItem, 'id' | 'updatedAt' | 'coverImage'>

/** 商品 trash 条目 */
export type TrashGoodsItem = GoodsItem & { deletedAt: string }

/** 活动对象 */
export interface BilibiliUploader {
  mid: string
  name?: string
  avatar?: string
  sign?: string
  fans?: number
  official?: string
}

export interface EventRating {
  /** 维度 key → 0-10 整数；缺失表示未评 */
  scores: Record<string, number>
  /** 标记为不适用的维度 key，不计入均分 */
  na: string[]
  highlights: string[]
  pitfalls: string[]
  revisit: 'yes' | 'maybe' | 'no' | ''
  ratedAt: number
}

export interface EventItem {
  id: string
  name: string
  type: string
  startDate: string
  endDate: string
  location: string
  city: string
  latitude: string
  longitude: string
  description: string
  coverImage: string
  coverImageData: EventCoverImageData | null
  photos: string[]
  ticketPrice: string
  ticketType: string
  seatInfo: string
  dayTicketList: DayTicketEntry[]
  otherExpenses: EventExpenseItem[]
  tracks: TrackItem[]
  linkedGoodsIds: string[]
  tags: string[]
  bilibiliUploaders: BilibiliUploader[]
  rating: EventRating
  createdAt: number
  updatedAt: number
}

/** 谷子组 */
export interface GoodsGroup {
  id: string
  name: string
  type: 'collection' | 'wishlist'
  summaryMode: 'auto' | 'manual'
  totalAmount: number
  currency: string
  coverMode: 'auto' | 'manual'
  coverItemId: string
  displayMode: 'stack' | 'list'
  note: string
  createdAt: number
  updatedAt: number
}

/** 谷子组成员关系 */
export interface GoodsGroupItem {
  id: string
  groupId: string
  goodsId: string
  sortOrder: number
  createdAt: number
  updatedAt: number
}
