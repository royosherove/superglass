import { inkFor, INK_DARK, mix, parseHex } from '../../model/colors'
import { TONE_COLORS } from '../../model/factory'
import type { Tone } from '../../model/factory'
import type { Color } from '../../model/types'
import type { FactoryLens } from '../../store/uiStore'
import { beginPaint, plateFont } from './plate'
import type { Plate } from './plate'

/**
 * What is painted at a shape (docs/design/ai-factory-spec.md, 6.3 and 6.4): the line of its numbers, the
 * badge of a lens, and the mark at its corner. Everything is measured in pixels of the stage: a plate painted
 * here is shown at one size on screen whatever the zoom. Each painter sizes its plate to what it paints and
 * does nothing when the plate already shows exactly that.
 */

/* ------------------------------------------------------------- the line, the badge */

/** A stretch of a badge's bar: how much of the whole bar it takes, its colour, and whether it is hatched. */
export interface BarPart {
  share: number
  /** Null: the colour of the badge's words. */
  color: Color | null
  hatched: boolean
}

export interface BadgeSpec {
  /** The lens in use: it decides what stands before the words, and whether this is the line of numbers. */
  overlay: FactoryLens
  text: string
  tone: Tone
  /** How far a ring or a bar is filled, 0 to 1; null for none. */
  fill: number | null
  /** The bar in parts (where the time went, how visits ended); null: one stretch, as far as `fill`. */
  parts: readonly BarPart[] | null
  /** The diagram's background. */
  background: Color
  /**
   * The line of numbers only (`Badge.set`): a number it prints is the person's own, so its words are in the
   * diagram's ink; otherwise every number is the usual for what the shape is, and they are muted.
   */
  set?: boolean
  /** Canvas pixels for one pixel of the stage. */
  resolution: number
}

/** A badge in pixels of the stage: 18 tall, a little taller with a bar under its words. */
export const BADGE_HEIGHT = 18
export const BADGE_HEIGHT_WITH_BAR = 23
/** The words of a line and of a badge: 11 px on screen at every zoom (6.4). */
export const BADGE_FONT = 11
const BADGE_PAD = 7
const BADGE_MARK = 11
const BADGE_MARK_GAP = 4
/** The line of numbers has less beside its words than a chip: it is words on a wash, not a button. */
const LINE_PAD = 5
/**
 * The empty rim of its plate round the words of a line of numbers, on every side: `LINE_PAD` beside them, and
 * over and under words of 11 px set in the middle of 18 px no less than this. Two lines may meet by it.
 */
export const LINE_RIM = 3
/** How far the wash reaches round the words of a line of numbers, in pixels of the stage: never past the rim. */
export const LINE_WASH = 3
/** How far muted words go from the diagram's ink towards its background: quiet, and still readable. */
export const USUAL_GREY = 0.38

/**
 * True for the two lenses whose badge is the line of a shape's numbers (Nothing, where Build shows the quiet
 * ones, and Numbers): words, not a chip.
 */
export function isNumbersLine(lens: FactoryLens): boolean {
  return lens === 'none' || lens === 'setup'
}

function hasBar(spec: BadgeSpec): boolean {
  if (spec.overlay === 'load' || isNumbersLine(spec.overlay)) return false
  return spec.parts !== null || spec.fill !== null
}

/** What stands before the words of a lens's badge: a ring for the load, a stack for the line of waiting work. */
function signOf(spec: BadgeSpec): 'ring' | 'stack' | null {
  if (spec.overlay === 'load') return spec.fill !== null ? 'ring' : null
  if (spec.overlay === 'waiting') return 'stack'
  return null
}

function hatch(context: CanvasRenderingContext2D, x: number, y: number, width: number, height: number, color: string): void {
  context.save()
  context.beginPath()
  context.rect(x, y, width, height)
  context.clip()
  context.globalAlpha = 0.38
  context.fillStyle = color
  context.fillRect(x, y, width, height)
  context.globalAlpha = 1
  context.strokeStyle = color
  context.lineWidth = 1.1
  for (let at = x - height; at < x + width + height; at += 2.6) {
    context.beginPath()
    context.moveTo(at, y + height)
    context.lineTo(at + height, y)
    context.stroke()
  }
  context.restore()
}

/**
 * The words, centred on the ink of the glyphs themselves: "middle" would sit digits visibly low. `wash`: their
 * outline is drawn as well, as wide as the context's line says, so that they come out that much fatter.
 */
function words(context: CanvasRenderingContext2D, text: string, x: number, row: number, wash = false): void {
  context.textAlign = 'left'
  context.textBaseline = 'alphabetic'
  const metrics = context.measureText(text)
  const y = (row + metrics.actualBoundingBoxAscent - metrics.actualBoundingBoxDescent) / 2
  if (wash) context.strokeText(text, x, y)
  context.fillText(text, x, y)
}

/**
 * Makes every pixel of a painting (red, green, blue, alpha, one after the other) either solid in `color` or
 * nothing: what was at least half there stays, the rest goes. A canvas is handed to the graphics card with its
 * colours multiplied by their alpha as written and is read back in linear light, so anything painted
 * see-through comes out darker than it was written: the smoothed edge of a wash would show as a grey rim on a
 * pale diagram. With no pixel in between there is nothing to darken.
 */
export function hardenWash(pixels: Uint8ClampedArray, color: { r: number; g: number; b: number }): void {
  for (let i = 0; i + 3 < pixels.length; i += 4) {
    const stays = pixels[i + 3] >= 128
    pixels[i] = stays ? color.r : 0
    pixels[i + 1] = stays ? color.g : 0
    pixels[i + 2] = stays ? color.b : 0
    pixels[i + 3] = stays ? 255 : 0
  }
}

/**
 * The line of a shape's numbers: its words in the diagram's ink when a number is the person's own, muted when
 * all are the usual ones, on a thin wash of the background so that no connector strikes them through. It says
 * numbers and nothing else: what is wrong at a shape is said by the mark at its corner.
 *
 * The wash is the background's own colour round the words themselves, `LINE_WASH` pixels on every side: it
 * covers what runs behind the words (a connector, the grid) and is no box. A rectangle of the background is
 * seen as a dark chip on a sheet or a zone of another tint, and two that meet as one stepped box.
 */
function paintLine(plate: Plate, spec: BadgeSpec, key: string, textWidth: number): void {
  const width = Math.ceil(LINE_PAD * 2 + textWidth)
  const context = beginPaint(plate, width, BADGE_HEIGHT, spec.resolution)
  if (!context) return
  plate.painted = key
  context.font = plateFont(600, BADGE_FONT)
  context.lineJoin = 'round'
  context.lineWidth = LINE_WASH * 2
  context.strokeStyle = spec.background
  context.fillStyle = spec.background
  words(context, spec.text, LINE_PAD, BADGE_HEIGHT, true)
  // Solid or nothing (`hardenWash`): the words painted on it next are exact to their edges too.
  const { canvas } = plate
  const wash = context.getImageData(0, 0, canvas.width, canvas.height)
  hardenWash(wash.data, parseHex(spec.background))
  context.putImageData(wash, 0, 0)
  const ink = inkFor(spec.background)
  context.fillStyle = spec.set ? ink : mix(ink, spec.background, USUAL_GREY)
  words(context, spec.text, LINE_PAD, BADGE_HEIGHT)
}

/** Paints what a shape shows; the plate's size is then the badge's, in pixels of the stage. */
export function paintBadge(plate: Plate, spec: BadgeSpec): void {
  const line = isNumbersLine(spec.overlay)
  const key = `badge|${spec.overlay}|${spec.text}|${line ? '' : spec.tone}|${spec.fill === null ? '' : Math.round(spec.fill * 50)}|${spec.background}|${
    spec.parts ? spec.parts.map((part) => `${Math.round(part.share * 100)}${part.color ?? ''}${part.hatched ? 'h' : ''}`).join(',') : ''
  }|${line && spec.set ? 'set' : ''}|${spec.resolution}`
  if (plate.painted === key) return
  // Measured on the plate's own canvas, at the size it is painted.
  const measure = plate.canvas.getContext('2d')
  if (!measure) return
  measure.setTransform(1, 0, 0, 1, 0, 0)
  measure.font = plateFont(line ? 600 : 700, BADGE_FONT)
  const textWidth = measure.measureText(spec.text).width
  if (line) {
    paintLine(plate, spec, key, textWidth)
    return
  }
  const sign = signOf(spec)
  const bar = hasBar(spec)
  const height = bar ? BADGE_HEIGHT_WITH_BAR : BADGE_HEIGHT
  const width = Math.ceil(BADGE_PAD * 2 + (sign ? BADGE_MARK + BADGE_MARK_GAP : 0) + textWidth)
  const context = beginPaint(plate, width, height, spec.resolution)
  if (!context) return
  plate.painted = key

  // A plain badge is a chip in the diagram's ink with words in its background; a tone is a chip in its colour.
  // How visits ended is told by the colours of the bar's stretches, so that chip stays plain.
  const toned = spec.tone !== 'plain' && spec.overlay !== 'outcomes'
  const chip = toned ? TONE_COLORS[spec.tone] : inkFor(spec.background)
  const ink = toned ? INK_DARK : spec.background
  context.fillStyle = chip
  context.beginPath()
  context.roundRect(0, 0, width, height, Math.min(9, height / 2))
  context.fill()

  const row = bar ? 15.5 : height
  let x = BADGE_PAD
  if (sign === 'ring') {
    const radius = BADGE_MARK / 2 - 1.2
    const cx = x + BADGE_MARK / 2
    const cy = row / 2
    context.lineWidth = 2.4
    context.strokeStyle = ink
    context.globalAlpha = 0.28
    context.beginPath()
    context.arc(cx, cy, radius, 0, Math.PI * 2)
    context.stroke()
    context.globalAlpha = 1
    const filled = Math.max(0, Math.min(1, spec.fill ?? 0))
    if (filled > 0) {
      context.lineCap = 'round'
      context.beginPath()
      context.arc(cx, cy, radius, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * filled)
      context.stroke()
    }
  } else if (sign === 'stack') {
    // Three tiles, one behind the other: a line of waiting work.
    context.fillStyle = ink
    for (let i = 0; i < 3; i++) {
      context.globalAlpha = 0.4 + i * 0.3
      context.beginPath()
      context.roundRect(x + i * 2.4, row / 2 - 3.2 - (2 - i) * 1.3 + 1.3, 6.2, 6.2, 1.6)
      context.fill()
    }
    context.globalAlpha = 1
  }
  if (sign) x += BADGE_MARK + BADGE_MARK_GAP

  context.font = plateFont(700, BADGE_FONT)
  context.fillStyle = ink
  words(context, spec.text, x, row)

  if (bar) {
    const left = BADGE_PAD
    const top = height - 7
    const long = width - BADGE_PAD * 2
    const thick = 3.6
    context.save()
    context.beginPath()
    context.roundRect(left, top, long, thick, thick / 2)
    context.clip()
    context.globalAlpha = 0.24
    context.fillStyle = ink
    context.fillRect(left, top, long, thick)
    context.globalAlpha = 1
    const parts: readonly BarPart[] = spec.parts ?? [{ share: Math.max(0, Math.min(1, spec.fill ?? 0)), color: ink, hatched: false }]
    let at = left
    for (const part of parts) {
      const wide = Math.max(0, Math.min(1, part.share)) * long
      if (wide <= 0) continue
      if (part.hatched) hatch(context, at, top, wide, thick, part.color ?? ink)
      else {
        context.fillStyle = part.color ?? ink
        context.fillRect(at, top, wide, thick)
      }
      at += wide
    }
    context.restore()
  }
}

/* ----------------------------------------------------------------------- the mark */

export interface MarkSpec {
  /** 'bad': something here will not run. 'warn': something here is worth fixing. */
  tone: 'bad' | 'warn'
  /** The diagram's background: the hairline round the triangle. */
  background: Color
  /** Canvas pixels for one pixel of the stage. */
  resolution: number
}

/** The mark at a shape's corner: a triangle this many pixels of the stage across (6.3). */
export const MARK_SIZE = 12
/** The hairline of the background round it, so that it reads on the shape, on a connector and on the sheet alike. */
const MARK_EDGE = 1

/**
 * Paints the mark of a shape with something wrong at it: a filled triangle in its tone's colour, a hairline of
 * the diagram's background round it. The plate is the triangle and its hairline, nothing more.
 */
export function paintMark(plate: Plate, spec: MarkSpec): void {
  const key = `mark|${spec.tone}|${spec.background}|${spec.resolution}`
  if (plate.painted === key) return
  const side = MARK_SIZE + MARK_EDGE * 2
  const context = beginPaint(plate, side, side, spec.resolution)
  if (!context) return
  plate.painted = key
  // As wide as it is said to be and nearly as tall, standing on its base in the middle of the plate.
  const tall = MARK_SIZE - 1
  const top = (side - tall) / 2
  context.beginPath()
  context.moveTo(side / 2, top)
  context.lineTo(side - MARK_EDGE, top + tall)
  context.lineTo(MARK_EDGE, top + tall)
  context.closePath()
  context.lineJoin = 'round'
  // Half of this stroke is outside the triangle: that half is the hairline, the fill covers the other.
  context.lineWidth = MARK_EDGE * 2
  context.strokeStyle = spec.background
  context.stroke()
  context.fillStyle = TONE_COLORS[spec.tone]
  context.fill()
}
