import { inkFor, INK_DARK, isDark, mix, parseHex } from '../../model/colors'
import { TONE_COLORS } from '../../model/factory'
import type { Color } from '../../model/types'
import { RING_DEEPEN } from '../nodes/constants'
import { hardenWash } from './badgePaint'
import { strokeGlyph } from './itemMeshes'
import { beginPaint, plateFont } from './plate'
import type { Plate } from './plate'
import { KEEPS_GLYPH, LOCK_PIXELS, RIM_AT, RIM_PAPER, SIGN_PAPER } from './waitRules'
import type { SignFace } from './waitRules'

/**
 * What is painted for a sign of what work waits for (docs/design/ai-factory-toc.md, T2.2): its disc, the
 * text beside it and the ring that leaves the one that beats. Everything is measured in pixels of the stage:
 * a plate painted here is one size on screen whatever the zoom, as the mark at a shape's corner is. Each
 * painter sizes its plate to what it paints and does nothing when the plate already shows exactly that.
 *
 * The signs are form and motion, never colour alone: they are in the diagram's ink on its paper. One tone is
 * kept for one thing, a wait that never ends in this run.
 */

const TAU = Math.PI * 2

/** The colours of a sign on a diagram: its ink and the paper it is cut out of. */
export interface SignColors {
  ink: Color
  paper: Color
}

/** A tone's colour as it reads on this diagram: deepened towards ink on a light one, as a ring's and a tag's are. */
function toneOn(tone: 'warn' | 'bad', background: Color): Color {
  return isDark(background) ? TONE_COLORS[tone] : mix(TONE_COLORS[tone], INK_DARK, RING_DEEPEN)
}

/** The colours a sign is painted in: the diagram's ink, or the tone of a wait that never ends. */
export function signColors(background: Color, never: boolean): SignColors {
  return { ink: never ? toneOn('bad', background) : inkFor(background), paper: background }
}

/** Strokes a glyph of the 24-unit grid, `size` pixels across, its middle on (cx, cy). */
function glyph(context: CanvasRenderingContext2D, id: string, cx: number, cy: number, size: number, color: Color, weight: number): void {
  const scale = size / 24
  context.save()
  context.translate(cx - size / 2, cy - size / 2)
  context.scale(scale, scale)
  context.strokeStyle = color
  context.lineWidth = weight
  context.lineCap = 'round'
  context.lineJoin = 'round'
  strokeGlyph(context, id)
  context.restore()
}

/**
 * Draws a sign with its middle on (cx, cy), in the units the context is set to: a disc of `face.pixels` on a
 * rim of paper, so that it stands off whatever it lies on.
 *
 * - Holds work up: filled with ink, the glyph of its cause knocked out of it; the one that sets the pace has a
 *   second rim round it.
 * - Waits, in line: hatched, no glyph. Waits, held: a dotted rim with the reason's glyph (Observe's two codes).
 *   A small lock on its rim when the work keeps its place meanwhile.
 *
 * The legend draws its samples with this, so that they are the signs the stage draws.
 */
export function drawSign(context: CanvasRenderingContext2D, cx: number, cy: number, face: SignFace, colors: SignColors): void {
  const { ink, paper } = colors
  const across = face.pixels
  const radius = across / 2
  context.save()
  if (face.disc === 'filled') {
    context.fillStyle = paper
    context.beginPath()
    context.arc(cx, cy, radius + (face.rim ? RIM_PAPER : SIGN_PAPER), 0, TAU)
    context.fill()
    if (face.rim) {
      context.strokeStyle = ink
      context.lineWidth = 1.5
      context.beginPath()
      context.arc(cx, cy, radius + RIM_AT, 0, TAU)
      context.stroke()
    }
    context.fillStyle = ink
    context.beginPath()
    context.arc(cx, cy, radius, 0, TAU)
    context.fill()
    if (face.glyph) glyph(context, face.glyph, cx, cy, across * 0.66, paper, 2.6)
  } else {
    context.fillStyle = paper
    context.beginPath()
    context.arc(cx, cy, radius + SIGN_PAPER, 0, TAU)
    context.fill()
    if (face.disc === 'hatched') {
      context.save()
      context.beginPath()
      context.arc(cx, cy, radius, 0, TAU)
      context.clip()
      context.strokeStyle = ink
      context.lineWidth = 1.3
      for (let at = -across; at <= across; at += 4) {
        context.beginPath()
        context.moveTo(cx + at - radius, cy + radius)
        context.lineTo(cx + at + radius, cy - radius)
        context.stroke()
      }
      context.restore()
      context.strokeStyle = ink
      context.lineWidth = 1.5
      context.beginPath()
      context.arc(cx, cy, radius - 0.75, 0, TAU)
      context.stroke()
    } else {
      context.strokeStyle = ink
      context.lineWidth = 1.7
      context.lineCap = 'round'
      context.setLineDash([0.1, 3.05])
      context.beginPath()
      context.arc(cx, cy, radius - 0.85, 0, TAU)
      context.stroke()
      context.setLineDash([])
      if (face.glyph) glyph(context, face.glyph, cx, cy, across * 0.62, ink, 2.5)
    }
    if (face.lock) {
      // On the rim, toward the south-east: the work keeps its place meanwhile.
      const x = cx + radius * 0.95
      const y = cy + radius * 0.8
      context.fillStyle = paper
      context.beginPath()
      context.arc(x, y, LOCK_PIXELS / 2, 0, TAU)
      context.fill()
      glyph(context, KEEPS_GLYPH, x, y, LOCK_PIXELS * 0.75, ink, 3)
    }
  }
  context.restore()
}

/** How far a sign's plate reaches past its disc on every side: room for the paper, the second rim and the lock. */
export const SIGN_MARGIN = 8

/** The side of a sign's plate, in pixels of the stage: square, the disc in its middle. */
export function signPlateSide(face: Pick<SignFace, 'pixels'>): number {
  return face.pixels + SIGN_MARGIN * 2
}

export interface SignSpec {
  face: SignFace
  /** The diagram's background. */
  background: Color
  /** Canvas pixels for one pixel of the stage. */
  resolution: number
}

/** Paints a sign in the middle of its plate; the plate's size is then `signPlateSide`, in pixels of the stage. */
export function paintSign(plate: Plate, spec: SignSpec): void {
  const { face } = spec
  const key = `sign|${face.disc}|${face.pixels}|${face.glyph ?? ''}|${face.lock ? 'lock' : ''}|${face.rim ? 'rim' : ''}|${face.never ? 'never' : ''}|${spec.background}|${spec.resolution}`
  if (plate.painted === key) return
  const side = signPlateSide(face)
  const context = beginPaint(plate, side, side, spec.resolution)
  if (!context) return
  plate.painted = key
  drawSign(context, side / 2, side / 2, face, signColors(spec.background, face.never))
}

/** The text beside a sign: 12 px on screen at every zoom, as it was judged on the pictures. */
export const SIGN_FONT = 12
export const SIGN_TEXT_HEIGHT = 18
/** How far the wash of the paper reaches round its words, and the empty rim of its plate beside them. */
const TEXT_WASH = 2
const TEXT_PAD = 3

export interface SignTextSpec {
  text: string
  /** 'warn': the wait is at four fifths of the shape's patience. 'bad': it never ends in this run. */
  tone: 'plain' | 'warn' | 'bad'
  background: Color
  resolution: number
}

/**
 * Paints the text beside a sign: words in the diagram's ink on a wash of its paper round the words themselves,
 * as the line of a shape's numbers is, so that no connector strikes them through and no box stands on the
 * drawing. The plate's words begin `TEXT_PAD` pixels in from its sides.
 */
export function paintSignText(plate: Plate, spec: SignTextSpec): void {
  const key = `signText|${spec.text}|${spec.tone}|${spec.background}|${spec.resolution}`
  if (plate.painted === key) return
  const measure = plate.canvas.getContext('2d')
  if (!measure) return
  // A line break in the text is a second short line under the first, at the same size ("sets the pace" under
  // the text of the one sign that does). Each line takes `SIGN_TEXT_HEIGHT`.
  const lines = signTextLines(spec.text)
  measure.setTransform(1, 0, 0, 1, 0, 0)
  measure.font = plateFont(600, SIGN_FONT)
  const width = Math.ceil(Math.max(...lines.map((line) => measure.measureText(line).width)) + TEXT_PAD * 2)
  const context = beginPaint(plate, width, SIGN_TEXT_HEIGHT * lines.length, spec.resolution)
  if (!context) return
  plate.painted = key
  context.font = plateFont(600, SIGN_FONT)
  context.textAlign = 'left'
  context.textBaseline = 'alphabetic'
  // One baseline for every line, from the first: a line with no letter below it must not stand higher.
  const metrics = context.measureText(lines[0])
  const y = (SIGN_TEXT_HEIGHT + metrics.actualBoundingBoxAscent - metrics.actualBoundingBoxDescent) / 2
  context.lineJoin = 'round'
  context.lineWidth = TEXT_WASH * 2
  context.strokeStyle = spec.background
  context.fillStyle = spec.background
  lines.forEach((line, row) => {
    context.strokeText(line, TEXT_PAD, y + row * SIGN_TEXT_HEIGHT)
    context.fillText(line, TEXT_PAD, y + row * SIGN_TEXT_HEIGHT)
  })
  // Solid or nothing: a wash painted see-through comes out as a grey rim on a pale diagram (`hardenWash`).
  const { canvas } = plate
  const wash = context.getImageData(0, 0, canvas.width, canvas.height)
  hardenWash(wash.data, parseHex(spec.background))
  context.putImageData(wash, 0, 0)
  context.fillStyle = spec.tone === 'plain' ? inkFor(spec.background) : toneOn(spec.tone, spec.background)
  lines.forEach((line, row) => context.fillText(line, TEXT_PAD, y + row * SIGN_TEXT_HEIGHT))
}

/** The lines of a sign's text: one, or with a line break in it the first and what stands under it. Never none. */
export function signTextLines(text: string): string[] {
  const lines = text
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '')
  return lines.length > 0 ? lines : ['']
}

/** The plate of a ring is painted this many pixels across; the graphics card draws it larger and smaller. */
const RING_PAINTED = 64
/** Its line, in pixels of the stage when the ring is as wide as a "holds work up" disc and a third. */
const RING_LINE = 3.6

export interface RingSpec {
  /** The whole ring in the tone of a wait that never ends. */
  never: boolean
  background: Color
  resolution: number
}

/**
 * Paints the ring that leaves the sign that beats: one circle in the sign's ink, filling its plate. How wide it
 * is on screen and how strongly it is drawn are numbers the graphics card reads (the plate's size and its
 * opacity), so a beat paints nothing.
 */
export function paintRing(plate: Plate, spec: RingSpec): void {
  const key = `ring|${spec.never ? 'never' : ''}|${spec.background}|${spec.resolution}`
  if (plate.painted === key) return
  const context = beginPaint(plate, RING_PAINTED, RING_PAINTED, spec.resolution)
  if (!context) return
  plate.painted = key
  context.strokeStyle = signColors(spec.background, spec.never).ink
  context.lineWidth = RING_LINE
  context.beginPath()
  context.arc(RING_PAINTED / 2, RING_PAINTED / 2, RING_PAINTED / 2 - RING_LINE / 2 - 0.5, 0, TAU)
  context.stroke()
}
