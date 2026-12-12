import { markImageDecoded, peekCachedImage, preloadImages, refreshCachedImage, setImagePreloadPaused } from '@/utils/image/cache'

const FORWARD_DURATION_MS = 390
const BACK_DURATION_MS = 350
const BACK_SCROLL_LOCK_MS = 200
const BACK_HERO_PENDING_TTL_MS = 5000
const FORWARD_HERO_PENDING_TTL_MS = 3000
const HERO_FORWARD_EASING_NEAR = 'cubic-bezier(0.2, 0.85, 0.25, 1)'
const HERO_FORWARD_EASING_FAR = 'cubic-bezier(0.15, 0.9, 0.2, 1)'
const HERO_BACK_EASING_NEAR = 'cubic-bezier(0.25, 0.85, 0.3, 1)'
const HERO_BACK_EASING_FAR = 'cubic-bezier(0.2, 0.9, 0.25, 1)'
// 交叉淡出窗口：返回方向飞行最后 N ms 内先恢复真实卡片、覆盖层同步淡出，
// 避免"缩放位图覆盖层 → 1:1 真实光栅"的同帧硬切。滚动锁释放与预加载恢复
// 也沿用该窗口，把重绘/解码竞争挪出落地帧。
const HERO_BACK_REVEAL_FADE_MS = 80
// 起飞前最多等覆盖层位图解码这么久；超时则放弃 hero 走普通转场，避免空壳飞行。
const HERO_MEDIA_READY_TIMEOUT_MS = 280
const HERO_FORWARD_OVERLAY_Z_INDEX = 48
const HERO_BACK_OVERLAY_Z_INDEX = 58

let pendingForwardHero = null
let pendingBackHero = null
let pendingForwardEventHero = null
let pendingBackEventHero = null
let heroAnimationLockCount = 0
let heroLifecycleCleanupBound = false

// Hero animation mode setting.
// 'transform' — force compositor-only (best perf, may distort on aspect change)
// 'layout'    — force layout animation (legacy, safe but slow on tablets)
// 'auto'      — decide per-animation based on aspect ratio delta (default)
const HERO_ANIM_MODE_KEY = 'goods_hero_anim_mode'

export function getHeroAnimMode() {
  try {
    const val = localStorage.getItem(HERO_ANIM_MODE_KEY)
    if (val === 'transform' || val === 'layout' || val === 'auto') return val
  } catch {}
  return 'auto'
}

export function setHeroAnimMode(mode) {
  try {
    if (mode === 'transform' || mode === 'layout' || mode === 'auto') {
      localStorage.setItem(HERO_ANIM_MODE_KEY, mode)
    }
  } catch {}
}
let heroRuntimeGeneration = 0

const activeHeroNodes = new Set()
const activeHeroAnimations = new Set()
const hiddenElementsMap = new Map()
let activeHiddenHeroElement = null

function hideElement(el) {
  if (!el || hiddenElementsMap.has(el)) return

  // Hero 退场只应隐藏当前这一个目标元素。
  // 如果上一次的隐藏状态还没被清理，先恢复它，避免把其它可见卡片一起卷进回收流程。
  if (activeHiddenHeroElement && activeHiddenHeroElement !== el) {
    restoreElement(activeHiddenHeroElement)
  }

  hiddenElementsMap.set(el, {
    visibility: el.style.visibility ?? '',
    opacity: el.style.opacity ?? ''
  })
  activeHiddenHeroElement = el
  el.setAttribute('data-hero-hidden', '')
  // visibility: hidden keeps the element's layout space while making it
  // invisible — the hero overlay covers the same space so there is no
  // visual gap. opacity: 0 was tried and caused border/background flash
  // on Android because it creates a stacking context.
  el.style.visibility = 'hidden'
}

function restoreElement(el) {
  if (!el) return
  const prev = hiddenElementsMap.get(el)
  if (!prev) return
  el.style.visibility = prev.visibility
  el.style.opacity = prev.opacity
  el.removeAttribute('data-hero-hidden')
  hiddenElementsMap.delete(el)
  if (activeHiddenHeroElement === el) {
    activeHiddenHeroElement = null
  }
}

function restoreActiveHiddenElement() {
  if (!activeHiddenHeroElement) return
  const el = activeHiddenHeroElement
  activeHiddenHeroElement = null
  restoreElement(el)
}

function resetHeroRuntimeState() {
  pendingForwardHero = null
  pendingBackHero = null
  pendingForwardEventHero = null
  pendingBackEventHero = null
  heroAnimationLockCount = 0
  setImagePreloadPaused(false)
}

function bindHeroLifecycleCleanup() {
  if (heroLifecycleCleanupBound) return
  if (typeof document === 'undefined' || typeof window === 'undefined') return

  const handleVisibilityChange = () => {
    if (document.visibilityState !== 'visible') {
      cleanupAllHeroes()
    }
  }

  const handlePageHide = () => {
    cleanupAllHeroes()
  }

  document.addEventListener('visibilitychange', handleVisibilityChange, { passive: true })
  window.addEventListener('pagehide', handlePageHide, { passive: true })
  heroLifecycleCleanupBound = true
}

export function cleanupAllHeroes() {
  heroRuntimeGeneration += 1

  restoreActiveHiddenElement()

  const animations = Array.from(activeHeroAnimations)
  activeHeroAnimations.clear()

  animations.forEach(anim => {
    try {
      anim.cancel()
    } catch (e) {}
  })

  activeHeroNodes.forEach(node => {
    try {
      if (node.parentNode) {
        node.remove()
      }
    } catch (e) {}
  })
  activeHeroNodes.clear()
  resetHeroRuntimeState()
}


bindHeroLifecycleCleanup()
export function getHeroBackDurationMs() {
  return BACK_DURATION_MS
}

export function isGoodsHeroAnimating() {
  return heroAnimationLockCount > 0
}

function isPendingBackHeroValid(pendingHero, currentPath = '') {
  if (!pendingHero) return false
  const ageMs = Date.now() - Number(pendingHero.preparedAt || 0)
  if (!Number.isFinite(ageMs) || ageMs > BACK_HERO_PENDING_TTL_MS) {
    return false
  }
  const normalizedCurrentPath = String(currentPath || '').split('?')[0]
  const normalizedTargetPath = String(pendingHero.targetPath || '').split('?')[0]
  if (normalizedTargetPath && !normalizedCurrentPath.startsWith(normalizedTargetPath)) {
    return false
  }
  return true
}

export function hasPendingGoodsHeroBack(currentPath = '') {
  return isPendingBackHeroValid(pendingBackHero, currentPath)
}

export function getPendingBackHeroGoodsId() {
  return pendingBackHero?.goodsId || ''
}

export function hasPendingEventHeroBack(currentPath = '') {
  return isPendingBackHeroValid(pendingBackEventHero, currentPath)
}

function isScrollable(el) {
  if (!el || typeof window === 'undefined') return false
  const style = window.getComputedStyle(el)
  const overflowY = style.overflowY || ''
  const canScroll = /(auto|scroll|overlay)/i.test(overflowY)
  return canScroll && el.scrollHeight > el.clientHeight
}

function collectScrollContainers(startEl) {
  const containers = []
  let current = startEl?.parentElement || null

  while (current && current !== document.body) {
    if (isScrollable(current)) {
      containers.push(current)
    }
    current = current.parentElement
  }

  if (document.body && isScrollable(document.body)) {
    containers.push(document.body)
  }
  const scrollingEl = document.scrollingElement
  if (scrollingEl && isScrollable(scrollingEl) && !containers.includes(scrollingEl)) {
    containers.push(scrollingEl)
  }

  return containers
}

function lockBackScroll(targetEl, duration = BACK_SCROLL_LOCK_MS) {
  if (typeof document === 'undefined' || typeof window === 'undefined') {
    return () => {}
  }

  const containers = collectScrollContainers(targetEl)
  const restores = []
  const cleanups = []

  const lockContainer = (el) => {
    const prev = {
      overflow: el.style.overflow,
      overscrollBehavior: el.style.overscrollBehavior,
      scrollBehavior: el.style.scrollBehavior
    }

    el.style.overflow = 'hidden'
    el.style.overscrollBehavior = 'none'
    el.style.scrollBehavior = 'auto'

    restores.push(() => {
      el.style.overflow = prev.overflow
      el.style.overscrollBehavior = prev.overscrollBehavior
      el.style.scrollBehavior = prev.scrollBehavior
    })
  }

  containers.forEach(lockContainer)

  const preventDefault = (event) => {
    event.preventDefault()
  }

  window.addEventListener('wheel', preventDefault, { passive: false, capture: true })
  window.addEventListener('touchmove', preventDefault, { passive: false, capture: true })
  cleanups.push(() => {
    window.removeEventListener('wheel', preventDefault, { capture: true })
    window.removeEventListener('touchmove', preventDefault, { capture: true })
  })

  let released = false
  const timer = window.setTimeout(() => {
    release()
  }, Math.max(0, duration))

  const release = () => {
    if (released) return
    released = true
    window.clearTimeout(timer)
    cleanups.forEach((fn) => fn())
    restores.forEach((fn) => fn())
  }

  return release
}

// 只有当 <img> 真的把位图加载完成时才把它当作 hero 图源。半加载或已被
// revoke 的 `blob:` src 会让覆盖层里的 <img> 加载失败，hero 就飞成一块空色块。
function isImageElementLoaded(img) {
  if (!img) return false
  return img.complete && Number(img.naturalWidth) > 0 && Number(img.naturalHeight) > 0
}

function readOriginalImageSource(el) {
  if (!el) return ''
  const lazyRoot = el.querySelector?.('.lazy-image-root') || el.closest?.('.lazy-image-root')
  if (lazyRoot) {
    const originalSrc = lazyRoot.dataset?.originalSrc || lazyRoot.getAttribute('data-original-src') || ''
    if (originalSrc) return originalSrc
  }
  let img = null
  if (String(el.tagName || '').toUpperCase() === 'IMG') {
    img = el
  } else {
    img = el.querySelector('img')
  }
  if (!img) return ''
  const src = img.getAttribute('src') || ''
  if (src && !src.startsWith('blob:') && !src.startsWith('data:')) return src
  return ''
}

const FALLBACK_TYPE_SELECTOR = '.cover-fallback, .cover-card__fallback, .event-card__placeholder, .linked-goods-card__placeholder, .cover-initial'

function resolveFallbackLetterEl(el) {
  if (!el) return null
  const fallback = el.matches?.(FALLBACK_TYPE_SELECTOR) ? el : el.querySelector(FALLBACK_TYPE_SELECTOR)
  if (!fallback) return null
  return fallback.matches?.('.cover-initial') ? fallback : (fallback.querySelector?.('.cover-initial') || fallback)
}

// 无图占位字母必须按源/目标的真实字号飞行。写死 28px 再跟盒子一起 scale
// 会既对不齐卡片(44px)也对不齐详情(92px)，过程中看起来就是忽大忽小。
function readFallbackTypography(el) {
  const letterEl = resolveFallbackLetterEl(el)
  let style = null
  try {
    style = letterEl ? window.getComputedStyle(letterEl) : null
  } catch (e) {}
  const fontSize = Number.parseFloat(style?.fontSize)
  return {
    text: String(letterEl?.textContent || '').trim().slice(0, 1),
    fontSize: Number.isFinite(fontSize) && fontSize > 0 ? fontSize : 28,
    letterSpacing: style?.letterSpacing || '-0.05em',
    fontWeight: style?.fontWeight || '700',
    fontFamily: style?.fontFamily || '',
    color: style?.color || 'rgba(255,255,255,0.92)'
  }
}

// Resolve the hero image source.
// - imageSrc: the bitmap the source element is actually displaying right now.
//   A `blob:` src can be revoked (memory TTL eviction / resume refresh) while
//   the <img> still shows its already-decoded pixels — such a src must NOT be
//   reused for the overlay (it re-fetches and fails), and falling back to the
//   remote original URL is worse: for large, slow event covers the overlay
//   <img> cannot finish downloading within the animation, so the hero flies
//   as an empty block. An empty imageSrc makes the play step skip the hero.
// - hasCoverImage: whether the source is an image-backed card at all. Truly
//   coverless cards keep the designed placeholder flight (background + initial).
function resolveHeroImageSrc(sourceEl) {
  if (!sourceEl) return { imageSrc: '', imageOriginalSrc: '', hasCoverImage: false }
  const isSelfImg = String(sourceEl.tagName || '').toUpperCase() === 'IMG'
  const img = isSelfImg ? sourceEl : sourceEl.querySelector('img')
  const lazyRoot = sourceEl.querySelector?.('.lazy-image-root') || sourceEl.closest?.('.lazy-image-root') || null
  const hasCoverImage = !!(img || lazyRoot)
  const imageOriginalSrc = readOriginalImageSource(sourceEl)
  if (isImageElementLoaded(img)) {
    const liveSrc = img.currentSrc || img.src || ''
    if (liveSrc) {
      return { imageSrc: liveSrc, imageOriginalSrc, hasCoverImage }
    }
  }
  // 图片 URI 刚被同步改写（本地图→云图）时卡片正在换图，<img> 可能还没挂上。
  // 改写方（aliasCachedImage）会把旧位图过户到新 URL 名下，这里窥视内存层直接
  // 拿来当 hero 位图，否则保存/同步后的第一次 hero 会因拍不到位图退化为普通转场。
  // 只接受真正的位图 src：内存层在拉取失败时会存「URL→URL 自身」，那种 src 交给
  // 覆盖层只会飞一块空色块，维持原有的放弃 hero 降级。
  const peeked = peekCachedImage(imageOriginalSrc)
  if (peeked && (peeked.startsWith('blob:') || peeked.startsWith('data:'))) {
    return { imageSrc: peeked, imageOriginalSrc, hasCoverImage }
  }
  return { imageSrc: '', imageOriginalSrc, hasCoverImage }
}

function readBoxShadow(el) {
  if (!el || typeof window === 'undefined') return ''
  try {
    const style = window.getComputedStyle(el)
    return style.boxShadow || ''
  } catch (e) {
    return ''
  }
}

function readRadius(el) {
  if (!el || typeof window === 'undefined') return 0
  const style = window.getComputedStyle(el)
  const value = Number.parseFloat(style.borderRadius)
  return Number.isFinite(value) ? value : 0
}

// 已售出/已丢失( exited ) 卡片的置灰是通过 `.goods-card--exited { opacity }`
// 实现的，值来自祖先 article(>0 且 <1)。回退 hero 时读取这个基准灰度，
// 供覆盖层降落末段逐渐变灰使用。
function readExitedBaseOpacity(targetEl) {
  if (!targetEl) return 1
  const article = typeof targetEl.closest === 'function'
    ? targetEl.closest('.goods-card--exited')
    : null
  if (!article) return 1
  const value = parseFloat(getComputedStyle(article).opacity)
  return Number.isFinite(value) && value > 0 && value < 1 ? value : 1
}

function readRect(el) {
  if (!el) return null
  const rect = el.getBoundingClientRect()
  if (!Number.isFinite(rect.width) || !Number.isFinite(rect.height)) return null
  if (rect.width <= 0 || rect.height <= 0) return null
  return {
    left: rect.left,
    top: rect.top,
    width: rect.width,
    height: rect.height
  }
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value))
}

function resolveHeroMotionFactors(snapshot, targetRect) {
  if (!snapshot || !targetRect || typeof window === 'undefined') {
    return { travel: 0, size: 0 }
  }

  const fromCenterX = Number(snapshot.left || 0) + Number(snapshot.width || 0) / 2
  const fromCenterY = Number(snapshot.top || 0) + Number(snapshot.height || 0) / 2
  const toCenterX = Number(targetRect.left || 0) + Number(targetRect.width || 0) / 2
  const toCenterY = Number(targetRect.top || 0) + Number(targetRect.height || 0) / 2
  const distance = Math.hypot(toCenterX - fromCenterX, toCenterY - fromCenterY)
  const viewportDiagonal = Math.hypot(window.innerWidth || 1, window.innerHeight || 1) || 1
  const travel = clamp(distance / viewportDiagonal, 0, 1)

  const fromArea = Math.max(1, Number(snapshot.width || 0) * Number(snapshot.height || 0))
  const toArea = Math.max(1, Number(targetRect.width || 0) * Number(targetRect.height || 0))
  const areaRatio = Math.max(fromArea, toArea) / Math.min(fromArea, toArea)
  const size = clamp(Math.log2(areaRatio) / 3, 0, 1)

  return { travel, size }
}

function resolveHeroDuration(baseDuration) {
  const normalizedBase = Number.isFinite(baseDuration) ? baseDuration : FORWARD_DURATION_MS
  return clamp(Math.round(normalizedBase), BACK_DURATION_MS, FORWARD_DURATION_MS)
}

function resolveHeroEasing(direction, snapshot, targetRect) {
  const normalizedDirection = direction === 'back' ? 'back' : 'forward'
  const { travel, size } = resolveHeroMotionFactors(snapshot, targetRect)
  const intensity = travel * 0.7 + size * 0.3

  if (normalizedDirection === 'back') {
    return intensity > 0.42 ? HERO_BACK_EASING_FAR : HERO_BACK_EASING_NEAR
  }

  return intensity > 0.42 ? HERO_FORWARD_EASING_FAR : HERO_FORWARD_EASING_NEAR
}

// 覆盖层用的 <img>。prepare 阶段就会创建同一个元素（见 prepareHeroMedia），
// 让它在路由跳转/详情页挂载的这段时间里先把位图下载+解码好；play 时直接复用，
// 避免目标位置已经画出来了、hero 还要空等解码才开始飞。
function createHeroImage(snapshot) {
  const img = document.createElement('img')
  img.src = snapshot.imageSrc
  img.alt = ''
  img.decoding = 'async'
  img.style.width = '100%'
  img.style.height = '100%'
  img.style.objectFit = 'cover'
  img.style.display = 'block'
  img.style.backfaceVisibility = 'hidden'
  img.style.transform = 'translateZ(0)'
  img.style.transformOrigin = 'center center'
  img.dataset.heroMedia = 'image'

  // 不要默认隐藏：动画开始前 animateHero 会等这个 <img> 解码完成，
  // 正常路径下第一帧就有像素。隐藏只用于位图确实加载失败、等待 error
  // 处理器换新 object URL 的窗口。
  const hideImage = () => {
    img.style.opacity = '0'
    img.style.visibility = 'hidden'
  }
  const showImage = () => {
    img.style.opacity = ''
    img.style.visibility = ''
    markImageDecoded(img.currentSrc || img.src || snapshot.imageSrc)
  }

  img.addEventListener('load', showImage)

  img.addEventListener('error', () => {
    hideImage()
    // The overlay src is genuinely dead — typically a revoked `blob:` URL
    // that the source card still displays because its own <img> finished
    // loading before the revocation. Rehydrate a fresh object URL from the
    // original cover URL and swap it in so the bitmap appears mid-flight
    // instead of the block flying empty for the whole animation.
    const originalSrc = snapshot.imageOriginalSrc
    if (!originalSrc || img.dataset.heroRecovered) return
    img.dataset.heroRecovered = 'true'
    const peeked = peekCachedImage(originalSrc)
    const nextSrcPromise = peeked && peeked !== snapshot.imageSrc
      ? Promise.resolve(peeked)
      : refreshCachedImage(originalSrc)
    nextSrcPromise.then((freshSrc) => {
      if (!freshSrc || freshSrc === snapshot.imageSrc) return
      snapshot.imageSrc = freshSrc
      img.src = freshSrc
    }).catch(() => {})
  })

  return img
}

// prepare 阶段提前开始加载/解码覆盖层位图；元素挂在快照上，play 时复用。
function prepareHeroMedia(snapshot) {
  if (!snapshot?.imageSrc || typeof document === 'undefined') return
  try {
    const img = createHeroImage(snapshot)
    snapshot.heroImageEl = img
    if (typeof img.decode === 'function') {
      // 失败交给 error 处理器/播放阶段兜底，这里只负责预热。
      img.decode().catch(() => {})
    }
  } catch (e) {}
}

function createHeroNode(snapshot, zIndex = HERO_FORWARD_OVERLAY_Z_INDEX, shadowValue = 'none') {
  const node = document.createElement('div')
  node.setAttribute('aria-hidden', 'true')
  node.style.position = 'fixed'
  node.style.left = '0'
  node.style.top = '0'
  node.style.width = `${snapshot.width}px`
  node.style.height = `${snapshot.height}px`
  node.style.overflow = 'visible'
  node.style.pointerEvents = 'none'
  node.style.zIndex = String(zIndex)
  node.style.willChange = 'transform, opacity'
  node.style.transformOrigin = 'top left'
  node.style.backfaceVisibility = 'hidden'
  node.style.background = 'transparent'

  const shadow = document.createElement('div')
  shadow.dataset.heroShadow = 'true'
  shadow.style.position = 'absolute'
  shadow.style.inset = '0'
  shadow.style.borderRadius = `${snapshot.radius || 0}px`
  shadow.style.boxShadow = shadowValue
  shadow.style.pointerEvents = 'none'
  shadow.style.backfaceVisibility = 'hidden'
  node.appendChild(shadow)

  const clip = document.createElement('div')
  clip.dataset.heroClip = 'true'
  clip.style.position = 'relative'
  clip.style.zIndex = '1'
  clip.style.width = '100%'
  clip.style.height = '100%'
  clip.style.overflow = 'hidden'
  clip.style.backfaceVisibility = 'hidden'
  clip.style.borderRadius = 'inherit'
  // Always paint the clip with the source element's own background. Mid-flight
  // there is nothing behind the overlay except the destination page, so a
  // transparent clip shows through as a random white block whenever the
  // overlay <img> is still loading or failed to load. With the source surface
  // color the block looks like the card it departed from until the bitmap
  // pops in. When the image does paint, it simply covers this background.
  clip.style.background = snapshot.background || 'var(--app-surface, #fff)'
  node.appendChild(clip)

  if (snapshot.imageSrc) {
    const img = snapshot.heroImageEl || createHeroImage(snapshot)
    snapshot.heroImageEl = img
    clip.appendChild(img)
  } else {
    const text = document.createElement('span')
    text.textContent = snapshot.fallbackText || '?'
    text.dataset.heroFallbackText = 'true'
    text.style.display = 'grid'
    text.style.placeItems = 'center'
    text.style.width = '100%'
    text.style.height = '100%'
    text.style.lineHeight = '1'
    text.style.fontSize = `${snapshot.fallbackFontSize || 28}px`
    text.style.fontWeight = snapshot.fallbackFontWeight || '700'
    text.style.letterSpacing = snapshot.fallbackLetterSpacing || '-0.05em'
    text.style.color = snapshot.fallbackColor || 'rgba(255,255,255,0.92)'
    if (snapshot.fallbackFontFamily) {
      text.style.fontFamily = snapshot.fallbackFontFamily
    }
    clip.appendChild(text)
  }

  return node
}

function shouldPreferTransformOnlyHero(direction, aspectDelta) {
  if (aspectDelta <= 0.15) return true
  return direction === 'back'
}

function resolveTransformOnlyTarget(snapshot, targetRect) {
  const scaleX = snapshot.width > 0 ? targetRect.width / snapshot.width : 1
  const scaleY = snapshot.height > 0 ? targetRect.height / snapshot.height : 1
  const normalizedScaleX = Number.isFinite(scaleX) ? scaleX : 1
  const normalizedScaleY = Number.isFinite(scaleY) ? scaleY : 1

  return {
    scaleX: normalizedScaleX,
    scaleY: normalizedScaleY,
    translateX: targetRect.left,
    translateY: targetRect.top
  }
}

function resolveCompensatedRadius(radius, scaleX = 1, scaleY = 1) {
  const normalizedRadius = Math.max(0, Number(radius) || 0)
  const normalizedScaleX = Math.max(Math.abs(Number(scaleX) || 1), 0.0001)
  const normalizedScaleY = Math.max(Math.abs(Number(scaleY) || 1), 0.0001)
  const horizontalRadius = normalizedRadius / normalizedScaleX
  const verticalRadius = normalizedRadius / normalizedScaleY
  return `${horizontalRadius}px / ${verticalRadius}px`
}

// 覆盖层位图是否已解码到可直接出帧。必须直接盯覆盖层自己的 <img>：另建一个
// Image 探针即使解码成功，也不保证覆盖层元素在开动画那一帧就有像素，首播时
// 就表现为「空壳先飞、图片后面追」。
// 这里用 img.decode() 而不是 load：load 只代表字节到齐，大图首播仍可能晚几帧
// 才解码完。decode() 在加载失败时 reject——覆盖层的 error 处理器会换一个新的
// object URL，所以失败后继续重试，直到成功或超出预算。
function waitForHeroMediaReady(img, timeoutMs) {
  if (!img) return Promise.resolve(true)
  const budget = Math.max(50, Number(timeoutMs) || 0)
  if (typeof img.decode !== 'function') {
    if (isImageElementLoaded(img)) return Promise.resolve(true)
    return new Promise((resolve) => {
      let settled = false
      const done = (ok) => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        resolve(ok)
      }
      const timer = setTimeout(() => done(false), budget)
      img.addEventListener('load', () => done(true), { once: true })
      img.addEventListener('error', () => done(false), { once: true })
    })
  }

  return new Promise((resolve) => {
    let settled = false
    const finish = (ok) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      resolve(ok)
    }
    const retry = () => {
      if (settled) return
      setTimeout(() => {
        if (!settled) attempt()
      }, 16)
    }
    const attempt = () => {
      if (settled) return
      let decodePromise
      try {
        decodePromise = img.decode()
      } catch (e) {
        retry()
        return
      }
      decodePromise.then(() => finish(true)).catch(retry)
    }
    const timer = setTimeout(() => finish(false), budget)
    attempt()
  })
}

async function animateHero(snapshot, targetRect, targetRadius, options = {}) {
  if (typeof document === 'undefined' || typeof window === 'undefined') return Promise.resolve()
  if (!snapshot || !targetRect) return Promise.resolve()

  const baseDuration = Number(options.duration) || FORWARD_DURATION_MS
  const direction = options.direction === 'back' ? 'back' : 'forward'
  const targetEl = options.targetEl || null
  let overlayZIndex = direction === 'back'
    ? HERO_BACK_OVERLAY_Z_INDEX
    : HERO_FORWARD_OVERLAY_Z_INDEX
  // Boost z-index when target is inside a popup/overlay.
  // Vant puts z-index on the dialog node itself; AppSheet puts it on the
  // outer `.app-sheet-overlay` shell while `.app-sheet[role=dialog]` stays
  // `auto`. Only reading the dialog node left the hero under the sheet
  // (image hidden + overlay below = cover appears to vanish on return).
  if (targetEl && typeof targetEl.closest === 'function') {
    const dialog = targetEl.closest('.van-popup, .van-overlay, [role="dialog"], .app-sheet')
    const overlayShell = targetEl.closest('.app-sheet-overlay, .van-overlay')
      || dialog?.closest?.('.app-sheet-overlay')
      || null
    const zCandidates = [dialog, overlayShell].filter(Boolean)
    for (const node of zCandidates) {
      const nodeZ = Number.parseInt(window.getComputedStyle(node).zIndex, 10)
      if (Number.isFinite(nodeZ) && nodeZ >= overlayZIndex) {
        overlayZIndex = nodeZ + 10
      }
    }
  }
  const sourceShadow = snapshot.boxShadow && snapshot.boxShadow !== 'none'
    ? snapshot.boxShadow
    : 'none'
  const targetShadowRaw = targetEl ? readBoxShadow(targetEl) : ''
  const targetShadow = targetShadowRaw && targetShadowRaw !== 'none'
    ? targetShadowRaw
    : 'none'
  const unifiedShadow = targetShadow !== 'none' ? targetShadow : sourceShadow
  const node = createHeroNode(snapshot, overlayZIndex, unifiedShadow)
  const animationGeneration = heroRuntimeGeneration
  const duration = resolveHeroDuration(baseDuration)
  let finalized = false
  let animation = null
  let timeoutId = null
  let revealTimerId = null
  let sourceImageReady = true
  const extraAnimations = []

  // Take the animation lock before any await — scroll handlers and image
  // preload must stay quiet while the hero is imminent, otherwise the
  // target rect captured by the caller can go stale during the decode wait.
  heroAnimationLockCount += 1
  setImagePreloadPaused(true)

  if (snapshot.imageSrc) {
    const heroImgEl = node.querySelector('[data-hero-media="image"]')
    sourceImageReady = await waitForHeroMediaReady(heroImgEl, HERO_MEDIA_READY_TIMEOUT_MS)
    if (sourceImageReady) {
      markImageDecoded(heroImgEl?.currentSrc || heroImgEl?.src || snapshot.imageSrc)
    }
  }

  // cleanupAllHeroes() may have run while awaiting image decode (user tapped
  // another card, page hidden). It already reset the lock and preload state,
  // so bail out without touching the DOM or the counters.
  if (animationGeneration !== heroRuntimeGeneration) {
    return Promise.resolve()
  }

  const finalize = () => {
    if (finalized) return
    finalized = true

    if (timeoutId != null) {
      clearTimeout(timeoutId)
      timeoutId = null
    }
    if (revealTimerId != null) {
      clearTimeout(revealTimerId)
      revealTimerId = null
    }

    if (animation && activeHeroAnimations.has(animation)) {
      activeHeroAnimations.delete(animation)
    }
    extraAnimations.forEach((anim) => {
      activeHeroAnimations.delete(anim)
    })
    extraAnimations.length = 0

    if (activeHeroNodes.has(node)) {
      activeHeroNodes.delete(node)
    }

    // 返回方向的真实目标已在飞行末段（duration - FADE）的预揭示里恢复，覆盖层
    // 以 opacity 溶解收尾，这里只剩删除节点这一件事。restoreElement 幂等，保留
    // 作为提前取消（cleanupAllHeroes / 动画被打断）时的兜底。
    try {
      restoreElement(targetEl)
    } catch (e) {}
    try {
      if (node.parentNode) node.remove()
    } catch (e) {}

    if (animationGeneration === heroRuntimeGeneration) {
      heroAnimationLockCount = Math.max(0, heroAnimationLockCount - 1)
      if (heroAnimationLockCount === 0) {
        // 延一个 settle 窗口再唤醒预加载管线：落地帧卡片自身需要光栅化，
        // 此刻唤醒其它图的下载/解码会抢 CPU 和解码缓存。
        setTimeout(() => {
          // settle 窗口内可能又起了新的 hero（它已重新暂停预加载），不要越权恢复
          if (animationGeneration === heroRuntimeGeneration && heroAnimationLockCount === 0) {
            setImagePreloadPaused(false)
          }
        }, HERO_BACK_REVEAL_FADE_MS)
      }
    }
  }

  // 位图在预算内没能解码时放弃这次 hero：空壳先飞、图片后追比直接走普通
  // 页面转场更伤观感。此时覆盖层还没挂到 DOM，目标元素也未隐藏，finalize
  // 只做锁与预加载状态的收尾。仍要触发 onReady，让调用方按「已开始」收尾
  // （恢复遮罩/滚动位置），否则它们会一直等一个不会到来的动画。
  if (!sourceImageReady) {
    try {
      options.onReady?.()
    } catch (e) {}
    finalize()
    return Promise.resolve()
  }

  // Append overlay at the snapshot position and start animation immediately.
  // The source image was just visible on screen so in the common case the
  // media wait above resolves within a frame or two.
  node.style.left = `${snapshot.left}px`
  node.style.top = `${snapshot.top}px`
  node.style.width = `${snapshot.width}px`
  node.style.height = `${snapshot.height}px`
  document.body.appendChild(node)
  activeHeroNodes.add(node)

  // Update clip background to match target element to avoid a flash. Only
  // do this for the fallback-text case — when an image is present the clip
  // stays transparent so the source shows through if the image is still
  // decoding or fails to load (see createHeroNode).
  const clipEl = node.querySelector('[data-hero-clip]')
  if (clipEl && targetEl && !snapshot.imageSrc) {
    const targetBg = window.getComputedStyle(targetEl).background
    if (targetBg && targetBg !== 'none' && targetBg !== 'rgba(0, 0, 0, 0)') {
      clipEl.style.background = targetBg
    }
  }

  // Try to ensure the overlay image is decoded before hiding the target
  // element. Use a short timeout to avoid blocking the UI — if decode
  // finishes quickly we hide the target and start animation in the same
  // frame; otherwise we start animation without hiding to avoid a
  // one-frame blank gap on Android WebView.
  const easing = resolveHeroEasing(direction, snapshot, targetRect)
  const radiusFrom = Number.isFinite(snapshot.radius) ? snapshot.radius : 0
  const radiusTo = Number.isFinite(targetRadius) ? targetRadius : 0

  // Decide whether to animate via transform-only (compositor) or fallback to
  // layout-affecting properties. Transform-only avoids per-frame layout
  // recalculation — critical for smooth animation on tablets with large
  // hero elements. Layout fallback exists for edge cases where transform
  // scaling causes visual distortion (large aspect ratio changes).
  //
  // Fallback-letter heroes always use layout mode: the glyph must keep its
  // own font-size curve (card 44px ↔ detail 92px). Scaling the whole node
  // stretches the letter non-uniformly and makes it balloon/shrink mid-flight.
  const isFallbackHero = !snapshot.imageSrc
  const heroAnimMode = getHeroAnimMode()
  const aspectDelta = Math.abs((snapshot.width / (snapshot.height || 1)) - (targetRect.width / (targetRect.height || 1)))
  const transformOnly = isFallbackHero
    ? false
    : heroAnimMode === 'transform'
      ? true
      : heroAnimMode === 'layout'
        ? false
        : shouldPreferTransformOnlyHero(direction, aspectDelta)

  try {
    // Hide target and start animation in the same sync block when the
    // overlay image is ready. If not ready, skip hiding to avoid a
    // visible blank; this may leave the target briefly visible under
    // the overlay but prevents a gray block on Android.
    if (sourceImageReady) {
      hideElement(targetEl)
    }
    options.onReady?.()

    if (transformOnly) {
      const { scaleX, scaleY } = resolveTransformOnlyTarget(snapshot, targetRect)
      const deltaX = Number(targetRect.left || 0) - Number(snapshot.left || 0)
      const deltaY = Number(targetRect.top || 0) - Number(snapshot.top || 0)
      const fromTransform = `translate3d(0px, 0px, 0) scale(1,1)`
      const toTransform = `translate3d(${deltaX}px, ${deltaY}px, 0) scale(${scaleX}, ${scaleY})`

      // node is already positioned at snapshot.left/top; use delta transforms.
      // Set transform synchronously so the first paint shows the correct
      // start state. No getBoundingClientRect() flush needed — the
      // Web Animations API reads computed styles atomically when starting.
      node.style.transform = fromTransform

      animation = node.animate(
        [
          { transform: fromTransform },
          { transform: toTransform }
        ],
        { duration, easing, fill: 'both' }
      )

      // Animate clip + shadow corner shapes to compensate scaling. The shadow
      // layer scales with the node too, so it needs the same compensation to
      // keep its corners aligned with the clipped content.
      //
      // 圆角裁剪用 border-radius(+overflow hidden) 而不是 clip-path：部分 Android
      // WebView 上合成器化的 clip-path 动画蒙版不跟随图层 transform 缩放，图片四周
      // 露出未裁剪的底/边缘、圆角与内容错位（PC Chromium 正常）。border-radius 的
      // 圆角在合成器里属于图层 quad 本身、几何上始终一致；主线程逐帧重光栅的代价
      // 由返回末段交叉淡出和两端统一半径兜住。
      const compensatedTo = resolveCompensatedRadius(radiusTo, scaleX, scaleY)
      const compensatedFrom = `${radiusFrom}px`
      const radiusLayers = [
        node.querySelector('[data-hero-clip]'),
        node.querySelector('[data-hero-shadow]')
      ].filter(Boolean)
      radiusLayers.forEach((layer) => {
        try {
          layer.style.borderRadius = compensatedFrom
          layer.style.clipPath = ''
          const radiusAnim = layer.animate(
            [ { borderRadius: compensatedFrom }, { borderRadius: compensatedTo } ],
            { duration, easing, fill: 'both' }
          )
          activeHeroAnimations.add(radiusAnim)
          extraAnimations.push(radiusAnim)
        } catch (e) {}
      })
    } else {
      const keyframes = [
        {
          left: `${snapshot.left}px`,
          top: `${snapshot.top}px`,
          width: `${snapshot.width}px`,
          height: `${snapshot.height}px`,
          borderRadius: `${radiusFrom}px`
        },
        {
          left: `${targetRect.left}px`,
          top: `${targetRect.top}px`,
          width: `${targetRect.width}px`,
          height: `${targetRect.height}px`,
          borderRadius: `${radiusTo}px`
        }
      ]

      animation = node.animate(keyframes, { duration, easing, fill: 'both' })

      // The clip inherits the node's animated radius, but the shadow layer
      // has its own fixed radius — animate it alongside.
      const shadowLayer = node.querySelector('[data-hero-shadow]')
      if (shadowLayer) {
        try {
          const shadowAnim = shadowLayer.animate(
            [ { borderRadius: `${radiusFrom}px` }, { borderRadius: `${radiusTo}px` } ],
            { duration, easing, fill: 'both' }
          )
          activeHeroAnimations.add(shadowAnim)
          extraAnimations.push(shadowAnim)
        } catch (e) {}
      }
    }
  } catch (e) {
    finalize()
    return Promise.resolve()
  }

  // 无图占位字母：字号/字距从源端补间到目标端（卡片 44px ↔ 详情 92px），
  // 两端落地后与真实元素一致，过程中也不会被盒子缩放拽变形。
  if (isFallbackHero) {
    const textEl = node.querySelector('[data-hero-fallback-text]')
    if (textEl && targetEl) {
      const fromFs = Number.isFinite(snapshot.fallbackFontSize) ? snapshot.fallbackFontSize : 28
      const targetLetterEl = resolveFallbackLetterEl(targetEl)
      const targetType = readFallbackTypography(targetEl)
      // 目标端没有字母节点时按盒子宽度比估算，避免错误补间到默认 28px。
      const toFs = targetLetterEl
        ? targetType.fontSize
        : (snapshot.width > 0 ? fromFs * (targetRect.width / snapshot.width) : fromFs)
      const fromLs = snapshot.fallbackLetterSpacing || '-0.05em'
      const toLs = targetLetterEl ? (targetType.letterSpacing || fromLs) : fromLs
      if (Math.abs(fromFs - toFs) > 0.5 || fromLs !== toLs) {
        try {
          const textAnim = textEl.animate(
            [
              { fontSize: `${fromFs}px`, letterSpacing: fromLs },
              { fontSize: `${toFs}px`, letterSpacing: toLs }
            ],
            { duration, easing, fill: 'both' }
          )
          activeHeroAnimations.add(textAnim)
          extraAnimations.push(textAnim)
        } catch (e) {}
      }
    }
  }

  // 回退(关闭)动画时，已售出/已丢失卡片的覆盖层镜像在降落末段逐渐变灰到卡片的
  // 基准灰度(opacity)。去除覆盖层时卡片本身已处于灰色状态——避免灰色“瞬间闪现”，
  // 呈现“慢慢恢复到灰色”的过渡。仅在回退方向生效，打开方向保持原有行为。
  if (direction === 'back' && targetEl) {
    const baseOpacity = readExitedBaseOpacity(targetEl)
    if (baseOpacity < 1) {
      const clipEl = node.querySelector('[data-hero-clip]')
      if (clipEl) {
        const scrimDuration = Math.max(120, Math.round(duration * 0.5))
        const scrimDelay = Math.max(0, duration - scrimDuration)
        try {
          const scrimAnim = clipEl.animate(
            [
              { opacity: 1 },
              { opacity: String(baseOpacity) }
            ],
            { duration: scrimDuration, delay: scrimDelay, fill: 'both', easing: resolveHeroEasing('back', snapshot, targetRect) }
          )
          activeHeroAnimations.add(scrimAnim)
          extraAnimations.push(scrimAnim)
        } catch (e) {}
      }
    }
  }

  activeHeroAnimations.add(animation)

  // 返回方向不做末帧硬切换：落地前最后一个窗口里先恢复真实卡片（此时覆盖层
  // 仍几乎不透明地盖在目标矩形上，真实内容可以安静地重光栅化），覆盖层在同样
  // 长的窗口内做合成器友好的 opacity 溶解。合成器(transform)模式下覆盖层末帧
  // 是"整体缩放后的位图"，与真实卡片 1:1 光栅同帧硬切会产生可感知的重采样
  // 突变——溶解把突变变成一次渐变。
  if (direction === 'back') {
    const fadeDelay = Math.max(0, duration - HERO_BACK_REVEAL_FADE_MS)
    try {
      const fadeAnim = node.animate(
        [ { opacity: '1' }, { opacity: '0' } ],
        { duration: HERO_BACK_REVEAL_FADE_MS, delay: fadeDelay, fill: 'both', easing: 'linear' }
      )
      activeHeroAnimations.add(fadeAnim)
      extraAnimations.push(fadeAnim)
    } catch (e) {}
    revealTimerId = setTimeout(() => {
      revealTimerId = null
      try {
        restoreElement(targetEl)
      } catch (e) {}
    }, fadeDelay)
  }

  if (typeof animation.addEventListener === 'function') {
    animation.addEventListener('finish', finalize, { once: true })
    animation.addEventListener('cancel', finalize, { once: true })
  }

  timeoutId = setTimeout(() => {
    finalize()
  }, duration + 600)

  return Promise.allSettled([
    animation.finished,
  ]).catch(() => {
    // ignore interruption
  }).finally(() => {
    finalize()
  })
}

export function prepareGoodsHeroForward({ goodsId, sourceEl }) {
  cleanupAllHeroes()
  if (!sourceEl || !goodsId) return
  const rect = readRect(sourceEl)
  if (!rect) return

  const { imageSrc, imageOriginalSrc, hasCoverImage } = resolveHeroImageSrc(sourceEl)
  const fallbackType = readFallbackTypography(sourceEl)

  pendingForwardHero = {
    goodsId: String(goodsId),
    preparedAt: Date.now(),
    left: rect.left,
    top: rect.top,
    width: rect.width,
    height: rect.height,
    radius: readRadius(sourceEl),
    imageSrc,
    imageOriginalSrc,
    hasCoverImage,
    fallbackText: fallbackType.text,
    fallbackFontSize: fallbackType.fontSize,
    fallbackLetterSpacing: fallbackType.letterSpacing,
    fallbackFontWeight: fallbackType.fontWeight,
    fallbackFontFamily: fallbackType.fontFamily,
    fallbackColor: fallbackType.color,
    background: window.getComputedStyle(sourceEl).background,
    boxShadow: readBoxShadow(sourceEl)
  }

  if (pendingForwardHero.imageSrc) {
    preloadImages([pendingForwardHero.imageSrc])
    prepareHeroMedia(pendingForwardHero)
  }
}

export function hasPendingGoodsHeroForward(goodsId) {
  if (!pendingForwardHero) return false
  if (String(goodsId) !== pendingForwardHero.goodsId) return false
  const ageMs = Date.now() - Number(pendingForwardHero.preparedAt || 0)
  return Number.isFinite(ageMs) && ageMs <= FORWARD_HERO_PENDING_TTL_MS
}

export function playGoodsHeroForward(goodsId, targetEl) {
  if (!pendingForwardHero) return
  if (String(goodsId) !== pendingForwardHero.goodsId) return

  // TTL check for forward pending hero
  const ageMs = Date.now() - Number(pendingForwardHero.preparedAt || 0)
  if (ageMs > FORWARD_HERO_PENDING_TTL_MS) {
    cleanupAllHeroes()
    pendingForwardHero = null
    return
  }

  // 源卡片带图但位图还没真正显示出来（大图加载慢）：没有可飞的位图，
  // 飞占位块只会是一块空色块，清掉快照直接走普通转场。
  if (pendingForwardHero.hasCoverImage && !pendingForwardHero.imageSrc) {
    pendingForwardHero = null
    return
  }

  const targetRect = readRect(targetEl)
  if (!targetRect) {
    cleanupAllHeroes()
    pendingForwardHero = null
    return
  }

  const heroPromise = animateHero(
    pendingForwardHero,
    targetRect,
    readRadius(targetEl),
    {
      duration: FORWARD_DURATION_MS,
      direction: 'forward',
      targetEl
    }
  )

  pendingForwardHero = null
  return heroPromise
}

export function prepareGoodsHeroBack({ goodsId, sourceEl, targetPath = '' }) {
  cleanupAllHeroes()
  if (!sourceEl || !goodsId) return
  const rect = readRect(sourceEl)
  if (!rect) return

  const { imageSrc, imageOriginalSrc, hasCoverImage } = resolveHeroImageSrc(sourceEl)
  const fallbackType = readFallbackTypography(sourceEl)

  pendingBackHero = {
    goodsId: String(goodsId),
    preparedAt: Date.now(),
    targetPath: String(targetPath || ''),
    left: rect.left,
    top: rect.top,
    width: rect.width,
    height: rect.height,
    radius: readRadius(sourceEl),
    imageSrc,
    imageOriginalSrc,
    hasCoverImage,
    fallbackText: fallbackType.text,
    fallbackFontSize: fallbackType.fontSize,
    fallbackLetterSpacing: fallbackType.letterSpacing,
    fallbackFontWeight: fallbackType.fontWeight,
    fallbackFontFamily: fallbackType.fontFamily,
    fallbackColor: fallbackType.color,
    background: window.getComputedStyle(sourceEl).background,
    boxShadow: readBoxShadow(sourceEl)
  }

  if (pendingBackHero.imageSrc) {
    preloadImages([pendingBackHero.imageSrc])
    prepareHeroMedia(pendingBackHero)
  }
}

export function playGoodsHeroBack({ currentPath = '', resolveTargetEl, onReady }) {
  if (!pendingBackHero) return false
  if (!isPendingBackHeroValid(pendingBackHero, currentPath)) {
    cleanupAllHeroes()
    return false
  }
  // 详情封面带图但位图还没真正显示出来（用户在大图加载完成前就返回）：
  // 没有可飞的位图，清掉快照直接走普通转场。
  if (pendingBackHero.hasCoverImage && !pendingBackHero.imageSrc) {
    pendingBackHero = null
    return false
  }
  if (typeof resolveTargetEl !== 'function') {
    cleanupAllHeroes()
    return false
  }

  const targetEl = resolveTargetEl(pendingBackHero.goodsId)
  const targetRect = readRect(targetEl)
  if (!targetRect) {
    // Target card not rendered yet (virtual list, KeepAlive activation).
    // Keep the pending snapshot so callers can retry next frame — the TTL
    // check above bounds how long it can linger.
    return false
  }

  const releaseScrollLock = lockBackScroll(
    targetEl,
    Math.max(BACK_SCROLL_LOCK_MS, BACK_DURATION_MS + HERO_BACK_REVEAL_FADE_MS + 40)
  )

  void animateHero(
    pendingBackHero,
    targetRect,
    readRadius(targetEl),
    {
      duration: BACK_DURATION_MS,
      direction: 'back',
      targetEl,
      onReady
    }
  ).finally(() => {
    // 滚动锁延一个 settle 窗口再释放：overflow 恢复会让整个滚动容器重算样式/
    // 重绘，不要叠在落地帧上。提前取消场景由锁自身的兜底 timer 收尾。
    setTimeout(releaseScrollLock, HERO_BACK_REVEAL_FADE_MS)
  })

  pendingBackHero = null
  return true
}

export function prepareEventHeroForward({ eventId, sourceEl }) {
  cleanupAllHeroes()
  if (!sourceEl || !eventId) return
  const rect = readRect(sourceEl)
  if (!rect) return

  const { imageSrc, imageOriginalSrc, hasCoverImage } = resolveHeroImageSrc(sourceEl)
  const fallbackType = readFallbackTypography(sourceEl)

  pendingForwardEventHero = {
    eventId: String(eventId),
    preparedAt: Date.now(),
    left: rect.left,
    top: rect.top,
    width: rect.width,
    height: rect.height,
    radius: readRadius(sourceEl),
    imageSrc,
    imageOriginalSrc,
    hasCoverImage,
    fallbackText: fallbackType.text,
    fallbackFontSize: fallbackType.fontSize,
    fallbackLetterSpacing: fallbackType.letterSpacing,
    fallbackFontWeight: fallbackType.fontWeight,
    fallbackFontFamily: fallbackType.fontFamily,
    fallbackColor: fallbackType.color,
    background: window.getComputedStyle(sourceEl).background,
    boxShadow: readBoxShadow(sourceEl)
  }

  if (pendingForwardEventHero.imageSrc) {
    preloadImages([pendingForwardEventHero.imageSrc])
    prepareHeroMedia(pendingForwardEventHero)
  }
}

export function hasPendingEventHeroForward(eventId) {
  if (!pendingForwardEventHero) return false
  if (String(eventId) !== pendingForwardEventHero.eventId) return false
  const ageMs = Date.now() - Number(pendingForwardEventHero.preparedAt || 0)
  return Number.isFinite(ageMs) && ageMs <= FORWARD_HERO_PENDING_TTL_MS
}

export function playEventHeroForward(eventId, targetEl) {
  if (!pendingForwardEventHero) return
  if (String(eventId) !== pendingForwardEventHero.eventId) return

  const ageMs = Date.now() - Number(pendingForwardEventHero.preparedAt || 0)
  if (ageMs > FORWARD_HERO_PENDING_TTL_MS) {
    cleanupAllHeroes()
    pendingForwardEventHero = null
    return
  }

  // 源卡片带图但位图还没真正显示出来（活动封面大、加载慢）：没有可飞的
  // 位图，飞占位块只会是一块空色块，清掉快照直接走普通转场。
  if (pendingForwardEventHero.hasCoverImage && !pendingForwardEventHero.imageSrc) {
    pendingForwardEventHero = null
    return
  }

  const targetRect = readRect(targetEl)
  if (!targetRect) {
    cleanupAllHeroes()
    pendingForwardEventHero = null
    return
  }

  const heroPromise = animateHero(
    pendingForwardEventHero,
    targetRect,
    readRadius(targetEl),
    {
      duration: FORWARD_DURATION_MS,
      direction: 'forward',
      targetEl
    }
  )

  pendingForwardEventHero = null
  return heroPromise
}

export function prepareEventHeroBack({ eventId, sourceEl, targetPath = '' }) {
  cleanupAllHeroes()
  if (!sourceEl || !eventId) return
  const rect = readRect(sourceEl)
  if (!rect) return

  const { imageSrc, imageOriginalSrc, hasCoverImage } = resolveHeroImageSrc(sourceEl)
  const fallbackType = readFallbackTypography(sourceEl)

  pendingBackEventHero = {
    eventId: String(eventId),
    preparedAt: Date.now(),
    targetPath: String(targetPath || ''),
    left: rect.left,
    top: rect.top,
    width: rect.width,
    height: rect.height,
    radius: readRadius(sourceEl),
    imageSrc,
    imageOriginalSrc,
    hasCoverImage,
    fallbackText: fallbackType.text,
    fallbackFontSize: fallbackType.fontSize,
    fallbackLetterSpacing: fallbackType.letterSpacing,
    fallbackFontWeight: fallbackType.fontWeight,
    fallbackFontFamily: fallbackType.fontFamily,
    fallbackColor: fallbackType.color,
    background: window.getComputedStyle(sourceEl).background,
    boxShadow: readBoxShadow(sourceEl)
  }

  if (pendingBackEventHero.imageSrc) {
    preloadImages([pendingBackEventHero.imageSrc])
    prepareHeroMedia(pendingBackEventHero)
  }
}

export function playEventHeroBack({ currentPath = '', resolveTargetEl, onReady }) {
  if (!pendingBackEventHero) return false
  if (!isPendingBackHeroValid(pendingBackEventHero, currentPath)) {
    cleanupAllHeroes()
    return false
  }
  // 详情封面带图但位图还没真正显示出来（用户在大图加载完成前就返回）：
  // 没有可飞的位图，清掉快照直接走普通转场。
  if (pendingBackEventHero.hasCoverImage && !pendingBackEventHero.imageSrc) {
    pendingBackEventHero = null
    return false
  }
  if (typeof resolveTargetEl !== 'function') {
    cleanupAllHeroes()
    return false
  }

  const targetEl = resolveTargetEl(pendingBackEventHero.eventId)
  const targetRect = readRect(targetEl)
  if (!targetRect) {
    // Target card not rendered yet — keep the pending snapshot so callers
    // can retry next frame; the TTL check above bounds how long it lingers.
    return false
  }

  const releaseScrollLock = lockBackScroll(
    targetEl,
    Math.max(BACK_SCROLL_LOCK_MS, BACK_DURATION_MS + HERO_BACK_REVEAL_FADE_MS + 40)
  )

  void animateHero(
    pendingBackEventHero,
    targetRect,
    readRadius(targetEl),
    {
      duration: BACK_DURATION_MS,
      direction: 'back',
      targetEl,
      onReady
    }
  ).finally(() => {
    // 与 playGoodsHeroBack 相同：overflow 恢复挪出落地帧
    setTimeout(releaseScrollLock, HERO_BACK_REVEAL_FADE_MS)
  })

  pendingBackEventHero = null
  return true
}
