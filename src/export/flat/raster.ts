import { isBrandType } from '../../look/brandType'
import { brandFamily, weightIn } from '../brandInFiles'
import { monoFontCss } from '../monoWords'
import { writeStretches } from '../savedInks'
import { baselineOf, labelFontCss } from '../text'
import { FONT_CUTS } from './fonts'
import { lineStretches } from './labelStretches'
import { hasLayoutEngine } from './layoutless'
import type { FlatLabel, FlatRaster } from './types'

/** The longest side of a label picture, in pixels. */
const MAX_PIXELS = 4096

/**
 * Draws a label into a picture, letting the browser shape the text with whatever fonts it has.
 *
 * For output whose own font cannot draw the label: the PDF embeds the label font's Latin subset, which has no
 * Hebrew, CJK, arrows or emoji. Such a label goes into the PDF as a sharp picture rather than as missing
 * glyphs; every other label stays real text. Returns null where there is no canvas to draw on.
 */
export function rasteriseLabel(label: FlatLabel, pixelsPerUnit = 4): FlatRaster | null {
  if (!hasLayoutEngine()) return null
  const canvas = document.createElement('canvas')
  const context = canvas.getContext('2d')
  if (!context) return null

  const font = label.font === 'mono' ? monoFontCss(label.bold, label.fontSize) : isBrandType(label.font) ? `${weightIn(label.font, label.bold)} ${label.fontSize}px ${brandFamily(label.font)}` : labelFontCss(label.bold, label.italic, label.fontSize)
  context.font = font
  const blockWidth = Math.max(1, ...label.lines.map((line) => context.measureText(line).width))
  // Room for accents above the first line, descenders below the last, and italics leaning over the edge.
  const pad = label.fontSize * 0.4
  const width = blockWidth + 2 * pad
  const height = label.height + 2 * pad
  const ratio = Math.min(pixelsPerUnit, MAX_PIXELS / Math.max(width, height))
  canvas.width = Math.max(1, Math.ceil(width * ratio))
  canvas.height = Math.max(1, Math.ceil(height * ratio))

  // Resizing a canvas resets its context.
  context.scale(ratio, ratio)
  context.font = font
  context.fillStyle = label.color
  // The title of a zone at a share of its strength is painted that faint: the picture carries the share wherever it goes.
  context.globalAlpha = label.strength ?? 1
  context.textBaseline = 'alphabetic'
  context.textAlign = label.align === 'middle' ? 'center' : 'left'
  const x = label.align === 'middle' ? width / 2 : pad
  const inked = lineStretches(label, label.lines)
  label.lines.forEach((line, i) => {
    if (!line) return
    const baseline = pad + baselineOf(i, 0, label.fontSize, label.lineHeight)
    const stretches = inked?.[i]
    if (!stretches) {
      context.fillText(line, x, baseline)
      return
    }
    // A line that wears inks is painted a stretch at a time from where the whole line would begin.
    const left = label.align === 'middle' ? x - context.measureText(line).width / 2 : x
    writeStretches(context, stretches, left, baseline, (letters) => context.measureText(letters).width)
    context.fillStyle = label.color
    context.textAlign = label.align === 'middle' ? 'center' : 'left'
  })

  const left = label.align === 'middle' ? label.x - blockWidth / 2 : label.x
  const top = label.valign === 'middle' ? label.y - label.height / 2 : label.y
  return { href: canvas.toDataURL('image/png'), x: left - pad, y: top - pad, width, height }
}

/**
 * Asks the page to load every cut of the label font it declares, so that labels drawn on a canvas use it for
 * the characters it has (a canvas never waits for a font: it draws with whatever is loaded at that moment).
 * With `mono`, the two cuts of the monospace font as well: for a drawing that has words in it.
 */
export async function loadCanvasFonts(mono = false): Promise<void> {
  const cuts = FONT_CUTS.map((cut) => labelFontCss(cut === 'bold' || cut === 'boldItalic', cut === 'italic' || cut === 'boldItalic', 16))
  await askThePageFor(mono ? [...cuts, ...monoCuts()] : cuts)
}

/** The two cuts of the monospace font alone: for a painter that brings the usual font to its canvas itself. */
export async function loadMonoCanvasFonts(): Promise<void> {
  await askThePageFor(monoCuts())
}

const monoCuts = (): string[] => [monoFontCss(false, 16), monoFontCss(true, 16)]

async function askThePageFor(cuts: string[]): Promise<void> {
  if (!hasLayoutEngine() || !document.fonts || typeof document.fonts.load !== 'function') return
  await Promise.all(cuts.map((font) => document.fonts.load(font).catch(() => [])))
}
