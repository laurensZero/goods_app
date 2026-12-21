// @ts-check
/**
 * 年度总结分享海报（Canvas 2D）。
 * 输入为 buildAnnualReport 的报告数据 + 已翻译好的 labels + variant（light / dark），输出 PNG dataURL。
 * 两套配色都走克制的纸品 / 收藏卡质感：浅色为暖纸底 + 印章红，深色为墨黑底 + 哑光黄铜，
 * 不使用霓虹紫/蓝渐变。纯绘制、不依赖 DOM 节点；logo 加载失败时自动跳过。
 */

const POSTER_WIDTH = 1080
const POSTER_HEIGHT = 1720

const FONT_STACK = '"PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans SC", "Helvetica Neue", Arial, sans-serif'

const PALETTES = {
  light: {
    bgStops: ['#f8f4ec', '#f1eae0', '#ebe2d5'],
    glowA: 'rgba(198, 160, 112, 0.22)',
    glowB: 'rgba(168, 69, 42, 0.07)',
    text: '#231e18',
    text2: 'rgba(35, 30, 24, 0.64)',
    text3: 'rgba(35, 30, 24, 0.42)',
    card: 'rgba(255, 255, 255, 0.68)',
    cardStrong: 'rgba(255, 255, 255, 0.86)',
    cardStroke: 'rgba(60, 45, 30, 0.10)',
    accent: '#a8452a',
    accentSoft: 'rgba(168, 69, 42, 0.82)',
    accentTint: 'rgba(168, 69, 42, 0.07)',
    accentTintStroke: 'rgba(168, 69, 42, 0.24)',
    gain: '#2f6f52',
    loss: '#a8452a',
    logoPlate: 'rgba(255, 255, 255, 0.72)',
    logoStroke: 'rgba(60, 45, 30, 0.12)',
    footer: 'rgba(35, 30, 24, 0.38)'
  },
  dark: {
    bgStops: ['#14161a', '#191c21', '#1d2025'],
    glowA: 'rgba(206, 170, 110, 0.09)',
    glowB: 'rgba(130, 150, 155, 0.05)',
    text: '#ece7dc',
    text2: 'rgba(236, 231, 220, 0.62)',
    text3: 'rgba(236, 231, 220, 0.40)',
    card: 'rgba(255, 255, 255, 0.045)',
    cardStrong: 'rgba(255, 255, 255, 0.07)',
    cardStroke: 'rgba(255, 255, 255, 0.09)',
    accent: '#c9a35c',
    accentSoft: 'rgba(201, 163, 92, 0.84)',
    accentTint: 'rgba(201, 163, 92, 0.06)',
    accentTintStroke: 'rgba(201, 163, 92, 0.24)',
    gain: '#8fb99a',
    loss: '#cf8a84',
    logoPlate: 'rgba(255, 255, 255, 0.06)',
    logoStroke: 'rgba(255, 255, 255, 0.12)',
    footer: 'rgba(236, 231, 220, 0.34)'
  }
}

function roundRect(ctx, x, y, width, height, radius) {
  const r = Math.min(radius, width / 2, height / 2)
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + width, y, x + width, y + height, r)
  ctx.arcTo(x + width, y + height, x, y + height, r)
  ctx.arcTo(x, y + height, x, y, r)
  ctx.arcTo(x, y, x + width, y, r)
  ctx.closePath()
}

function drawCard(ctx, x, y, width, height, radius, fillStyle, strokeStyle = '') {
  ctx.save()
  roundRect(ctx, x, y, width, height, radius)
  ctx.fillStyle = fillStyle
  ctx.fill()
  if (strokeStyle) {
    ctx.strokeStyle = strokeStyle
    ctx.lineWidth = 2
    ctx.stroke()
  }
  ctx.restore()
}

function drawText(ctx, text, x, y, options = {}) {
  const {
    font = `500 32px ${FONT_STACK}`,
    color = '#ffffff',
    align = 'left',
    baseline = 'alphabetic'
  } = options
  ctx.save()
  ctx.font = font
  ctx.fillStyle = color
  ctx.textAlign = align
  ctx.textBaseline = baseline
  ctx.fillText(String(text ?? ''), x, y)
  ctx.restore()
}

function fitText(ctx, text, maxWidth, font) {
  const content = String(text ?? '')
  ctx.save()
  ctx.font = font
  if (ctx.measureText(content).width <= maxWidth) {
    ctx.restore()
    return content
  }
  const chars = [...content]
  let result = ''
  for (const ch of chars) {
    if (ctx.measureText(`${result}${ch}…`).width > maxWidth) break
    result += ch
  }
  ctx.restore()
  return result ? `${result}…` : '…'
}

function wrapText(ctx, text, maxWidth, font, maxLines = 2) {
  const content = String(text ?? '').trim()
  if (!content) return []
  ctx.save()
  ctx.font = font
  const chars = [...content]
  const lines = []
  let current = ''
  for (const ch of chars) {
    const next = current + ch
    if (ctx.measureText(next).width > maxWidth && current) {
      lines.push(current)
      current = ch
      if (lines.length >= maxLines) break
    } else {
      current = next
    }
  }
  if (lines.length < maxLines && current) lines.push(current)
  ctx.restore()
  if (lines.length === maxLines && chars.join('').length > lines.join('').length) {
    const last = lines[maxLines - 1]
    lines[maxLines - 1] = fitText(ctx, `${last}…`, maxWidth, font)
  }
  return lines
}

function formatAmount(value) {
  const n = Number(value)
  if (!Number.isFinite(n)) return '0'
  const rounded = Math.round(n * 100) / 100
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(2).replace(/0$/, '')
}

function formatSignedAmount(value) {
  const n = Number(value) || 0
  const sign = n > 0 ? '+' : n < 0 ? '-' : ''
  return `${sign}¥${formatAmount(Math.abs(n))}`
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('image load failed'))
    img.src = src
  })
}

/**
 * @param {object} options
 * @param {object} options.report buildAnnualReport 的返回值
 * @param {object} options.labels 已翻译文案
 * @param {'light'|'dark'} [options.variant]
 * @param {string} [options.logoSrc]
 * @returns {Promise<string>} PNG dataURL
 */
export async function buildAnnualPosterDataUrl({ report, labels = {}, variant = 'light', logoSrc = '/favicon.svg' }) {
  if (!report) throw new Error('missing annual report')
  if (typeof document === 'undefined') throw new Error('canvas is not available')

  const palette = PALETTES[variant] || PALETTES.light
  const canvas = document.createElement('canvas')
  canvas.width = POSTER_WIDTH
  canvas.height = POSTER_HEIGHT
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('canvas is not available')

  const W = POSTER_WIDTH
  const H = POSTER_HEIGHT

  // 背景：柔和纸面 / 墨面渐变，只有很轻的环境光，不铺霓虹光晕
  const bg = ctx.createLinearGradient(0, 0, W * 0.6, H)
  bg.addColorStop(0, palette.bgStops[0])
  bg.addColorStop(0.55, palette.bgStops[1])
  bg.addColorStop(1, palette.bgStops[2])
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, W, H)

  const glowA = ctx.createRadialGradient(860, 140, 20, 860, 140, 560)
  glowA.addColorStop(0, palette.glowA)
  glowA.addColorStop(1, 'rgba(0, 0, 0, 0)')
  ctx.fillStyle = glowA
  ctx.fillRect(0, 0, W, H)

  const glowB = ctx.createRadialGradient(140, 1500, 40, 140, 1500, 620)
  glowB.addColorStop(0, palette.glowB)
  glowB.addColorStop(1, 'rgba(0, 0, 0, 0)')
  ctx.fillStyle = glowB
  ctx.fillRect(0, 0, W, H)

  const overview = report.overview || {}
  const calendar = report.calendar || {}
  const resale = report.resale || {}
  const recharge = report.recharge || {}
  const events = report.events || {}
  const noneText = labels.none || '—'

  // 顶部 logo
  try {
    const logo = await loadImage(logoSrc)
    const logoSize = 56
    drawCard(ctx, 64, 62, logoSize + 20, logoSize + 20, 22, palette.logoPlate, palette.logoStroke)
    ctx.save()
    roundRect(ctx, 76, 74, logoSize, logoSize, 14)
    ctx.clip()
    ctx.drawImage(logo, 76, 74, logoSize, logoSize)
    ctx.restore()
  } catch {
    // logo 不可用时跳过
  }

  // 顶部一笔强调色短横线 + 标题
  drawCard(ctx, 64, 172, 52, 6, 3, palette.accent)
  drawText(ctx, labels.title || '', 64, 236, {
    font: `700 52px ${FONT_STACK}`,
    color: palette.text
  })
  drawText(ctx, labels.subtitle || '', 64, 282, {
    font: `500 26px ${FONT_STACK}`,
    color: palette.text2
  })

  // 年度花费主卡
  drawCard(ctx, 56, 322, W - 112, 320, 44, palette.cardStrong, palette.cardStroke)
  drawText(ctx, labels.spentLabel || '', 100, 392, {
    font: `500 28px ${FONT_STACK}`,
    color: palette.text2
  })
  drawText(ctx, `¥${formatAmount(overview.totalSpent)}`, 100, 512, {
    font: `700 112px ${FONT_STACK}`,
    color: palette.text
  })
  const chips = [
    `${labels.quantityLabel || ''} ${overview.quantity || 0}${labels.unitItems || ''}`,
    `${labels.activeDaysLabel || ''} ${calendar.activeDays || 0}${labels.unitDays || ''}`
  ].filter((chip) => chip.trim())
  drawText(ctx, chips.join('   ·   '), 100, 594, {
    font: `500 28px ${FONT_STACK}`,
    color: palette.text2
  })

  // 本命 IP / 本命角色 双卡
  const halfW = (W - 112 - 24) / 2
  const drawRankCard = (x, label, entry) => {
    drawCard(ctx, x, 670, halfW, 240, 36, palette.card, palette.cardStroke)
    drawText(ctx, label, x + 36, 734, {
      font: `500 26px ${FONT_STACK}`,
      color: palette.text2
    })
    const lines = wrapText(ctx, entry?.name || noneText, halfW - 72, `700 44px ${FONT_STACK}`, 2)
    lines.forEach((line, index) => {
      drawText(ctx, line, x + 36, 810 + index * 52, {
        font: `700 44px ${FONT_STACK}`,
        color: palette.text
      })
    })
    if (entry) {
      drawText(ctx, `${entry.quantity}${labels.unitItems || ''}`, x + halfW - 36, 874, {
        font: `500 28px ${FONT_STACK}`,
        color: palette.text3,
        align: 'right'
      })
    }
  }
  drawRankCard(56, labels.topIpLabel || '', report.topIps?.[0] || null)
  drawRankCard(56 + halfW + 24, labels.topCharacterLabel || '', report.topCharacters?.[0] || null)

  // 最贵的一件
  drawCard(ctx, 56, 936, W - 112, 170, 36, palette.card, palette.cardStroke)
  const expensive = report.mostExpensive
  drawText(ctx, labels.mostExpensiveLabel || '', 100, 994, {
    font: `500 26px ${FONT_STACK}`,
    color: palette.text2
  })
  drawText(ctx, fitText(ctx, expensive?.item?.name || noneText, 560, `700 40px ${FONT_STACK}`), 100, 1056, {
    font: `700 40px ${FONT_STACK}`,
    color: palette.text
  })
  if (expensive) {
    drawText(ctx, `¥${formatAmount(expensive.amount)}`, W - 100, 1056, {
      font: `700 44px ${FONT_STACK}`,
      color: palette.accent,
      align: 'right'
    })
  }

  // 出谷 / 额外 区块（有数据才显示）
  const showResale = Boolean(resale.hasAny)
  const showExtra = Boolean((recharge.count || 0) > 0 || (events.count || 0) > 0)
  if (showResale || showExtra) {
    const y = 1132
    const h = 190
    if (showResale && showExtra) {
      drawCard(ctx, 56, y, halfW, h, 36, palette.card, palette.cardStroke)
      drawCard(ctx, 56 + halfW + 24, y, halfW, h, 36, palette.card, palette.cardStroke)
      drawText(ctx, labels.resaleLabel || '', 92, y + 54, { font: `500 26px ${FONT_STACK}`, color: palette.text2 })
      drawText(ctx, `${labels.recoveredLabel || ''} ¥${formatAmount(resale.recoveredTotal)}`, 92, y + 114, { font: `700 36px ${FONT_STACK}`, color: palette.text })
      drawText(ctx, `${labels.profitLabel || ''} ${formatSignedAmount(resale.profitTotal)}`, 92, y + 160, { font: `500 28px ${FONT_STACK}`, color: resale.profitTotal < 0 ? palette.loss : palette.gain })

      const rightX = 56 + halfW + 60
      drawText(ctx, labels.extraLabel || '', rightX, y + 54, { font: `500 26px ${FONT_STACK}`, color: palette.text2 })
      const extraLines = []
      if (events.count > 0) extraLines.push(`${labels.eventsLabel || ''} ${events.count}${labels.unitEvents || ''}`)
      if (recharge.count > 0) extraLines.push(`${labels.rechargeLabel || ''} ¥${formatAmount(recharge.totalAmount)}`)
      extraLines.slice(0, 2).forEach((line, index) => {
        drawText(ctx, fitText(ctx, line, halfW - 72, `700 34px ${FONT_STACK}`), rightX, y + 114 + index * 50, {
          font: `700 34px ${FONT_STACK}`,
          color: palette.text
        })
      })
    } else {
      drawCard(ctx, 56, y, W - 112, h, 36, palette.card, palette.cardStroke)
      if (showResale) {
        drawText(ctx, labels.resaleLabel || '', 100, y + 54, { font: `500 26px ${FONT_STACK}`, color: palette.text2 })
        drawText(ctx, `${labels.recoveredLabel || ''} ¥${formatAmount(resale.recoveredTotal)}   ·   ${labels.profitLabel || ''} ${formatSignedAmount(resale.profitTotal)}`, 100, y + 122, { font: `700 38px ${FONT_STACK}`, color: palette.text })
      } else {
        drawText(ctx, labels.extraLabel || '', 100, y + 54, { font: `500 26px ${FONT_STACK}`, color: palette.text2 })
        const parts = []
        if (events.count > 0) parts.push(`${labels.eventsLabel || ''} ${events.count}${labels.unitEvents || ''}`)
        if (recharge.count > 0) parts.push(`${labels.rechargeLabel || ''} ¥${formatAmount(recharge.totalAmount)}`)
        drawText(ctx, fitText(ctx, parts.join('   ·   '), W - 200, `700 38px ${FONT_STACK}`), 100, y + 122, {
          font: `700 38px ${FONT_STACK}`,
          color: palette.text
        })
      }
    }
  }

  // 年度称号
  const finaleTop = (showResale || showExtra) ? 1350 : 1132
  const finaleHeight = 1580 - finaleTop
  drawCard(ctx, 56, finaleTop, W - 112, finaleHeight, 40, palette.accentTint, palette.accentTintStroke)
  drawText(ctx, labels.personaLabel || '', 100, finaleTop + 56, {
    font: `500 26px ${FONT_STACK}`,
    color: palette.accentSoft
  })
  drawText(ctx, fitText(ctx, labels.personaTitle || '', W - 200, `700 56px ${FONT_STACK}`), 100, finaleTop + 130, {
    font: `700 56px ${FONT_STACK}`,
    color: palette.text
  })
  drawText(ctx, fitText(ctx, labels.personaDesc || '', W - 200, `500 28px ${FONT_STACK}`), 100, finaleTop + 188, {
    font: `500 28px ${FONT_STACK}`,
    color: palette.text2
  })

  // 页脚
  drawText(ctx, labels.footer || '', W / 2, 1656, {
    font: `500 24px ${FONT_STACK}`,
    color: palette.footer,
    align: 'center'
  })

  return canvas.toDataURL('image/png')
}
