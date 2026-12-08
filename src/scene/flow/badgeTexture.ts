import { CanvasTexture, SRGBColorSpace } from 'three'
import type { Color } from '../../model/types'
import { LABEL_FONT_FAMILY } from '../fonts'
import { BADGE_FONT, BADGE_HEIGHT, badgeWidth } from './counterBadge'

/**
 * A counter badge as a small picture: the pill and its number drawn on a 2D canvas, used as a texture.
 *
 * Drawn this way rather than with the scene's text renderer because that one typesets in the background and
 * shows the result a few frames later. A counter changes several times a second, and an export captures frame
 * after frame without waiting: every frame has to show the right number, which a canvas does at once.
 */

/** Canvas pixels per world unit: sharp up to about four times the size a badge is normally seen at. */
const RESOLUTION = 4
/** Room for the widest text a count can produce (five characters), so the canvas never has to change size. */
const CANVAS_WIDTH = badgeWidth('00000') * RESOLUTION
const CANVAS_HEIGHT = BADGE_HEIGHT * RESOLUTION
const FONT = `700 ${BADGE_FONT * RESOLUTION}px ${LABEL_FONT_FAMILY}`

export function createBadgeTexture(): CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = CANVAS_WIDTH
  canvas.height = CANVAS_HEIGHT
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  // Premultiplied, so the smoothed rim of the pill does not pick up a dark fringe when it is drawn small.
  texture.premultiplyAlpha = true
  return texture
}

/**
 * Draws the pill and its text, and frames the texture on the part of the canvas the pill occupies
 * (the mesh is exactly as wide as the pill).
 */
export function paintBadge(texture: CanvasTexture, text: string, chip: Color, ink: Color): void {
  const canvas = texture.image as HTMLCanvasElement
  const context = canvas.getContext('2d')
  if (!context) return
  const width = Math.min(CANVAS_WIDTH, badgeWidth(text) * RESOLUTION)
  const left = (CANVAS_WIDTH - width) / 2

  context.clearRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT)
  context.fillStyle = chip
  context.beginPath()
  context.roundRect(left, 0, width, CANVAS_HEIGHT, CANVAS_HEIGHT / 2)
  context.fill()

  context.font = FONT
  context.fillStyle = ink
  context.textAlign = 'center'
  context.textBaseline = 'alphabetic'
  // Centre on the ink of the glyphs themselves: "middle" would sit digits visibly low.
  const metrics = context.measureText(text)
  const baseline = (CANVAS_HEIGHT + metrics.actualBoundingBoxAscent - metrics.actualBoundingBoxDescent) / 2
  context.fillText(text, CANVAS_WIDTH / 2, baseline)

  texture.repeat.set(width / CANVAS_WIDTH, 1)
  texture.offset.set(left / CANVAS_WIDTH, 0)
  texture.needsUpdate = true
}

let fontLoaded = false

/** True once the badge font is known to be available to the canvas. */
export function badgeFontReady(): boolean {
  return fontLoaded
}

/**
 * Makes sure the label font is loaded: a canvas draws with a fallback font, without complaint, when the font
 * it was asked for has not been used on the page yet. Resolves either way; badges are repainted afterwards.
 */
export function loadBadgeFont(): Promise<void> {
  if (fontLoaded) return Promise.resolve()
  const done = () => {
    fontLoaded = true
  }
  return document.fonts.load(FONT, '0123456789.kM').then(done, done)
}
