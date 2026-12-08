import { inkFor, mix } from '../../model/colors'
import type { Color } from '../../model/types'
import { beginPaint, plateFont } from '../factory/plate'
import type { Plate } from '../factory/plate'
import { guessWordsWidth, PLATE, PLATE_SQUARE, plateWidth } from './rimLayout'
import type { NameSpan } from './rimLayout'

/**
 * A rim arrow's plate, painted: a ring (the one handle of a rim arrow: hollow while nothing is said, filled
 * once a shape is) and the arrow's words ("from Source control") on a quiet ground with a rim in the
 * connector's tone. The name of the shape outside is underlined: a press on the words goes there. Fixed in
 * pixels of the stage, as the run's plates are.
 */

/** How strong the hairline under the name is while the pointer is elsewhere; it is full while the plate is hot. */
const LINK_REST = 0.6
/** How far under the middle of the words their underline lies, in pixels: under the letters' feet at the plate's size. */
const LINK_DROP = 6.5

export interface RimPlateSpec {
  words: string
  /** The name of the shape outside within the words: underlined, as a link. Null where that shape is gone. */
  link: string | null
  /** The connector's tone. */
  tone: Color
  /** The diagram's background, which the plate is read against. */
  background: Color
  /** The pointer is on it, or it is being dragged. */
  hot: boolean
  /** The end says a shape. */
  said: boolean
  /** Canvas pixels a pixel of the stage. */
  resolution: number
  /** The label font is loaded: until then the words are measured in a stand-in, and painted again after. */
  fonts: boolean
}

let measurer: CanvasRenderingContext2D | null | undefined

/** How wide the words of a plate are, as the browser sets them; a fair guess where there is no canvas to ask. */
export function measureWords(words: string): number {
  if (measurer === undefined) measurer = typeof document === 'undefined' ? null : document.createElement('canvas').getContext('2d')
  if (!measurer) return guessWordsWidth(words)
  measurer.font = plateFont(600, PLATE.font)
  return measurer.measureText(words).width
}

/** Where the name of the shape outside stands within a plate's words; null where the words name none. */
export function nameSpan(words: string, link: string | null): NameSpan | null {
  const at = link === null ? -1 : words.indexOf(link)
  if (at < 0 || link === null) return null
  const from = PLATE_SQUARE + measureWords(words.slice(0, at))
  return { from, to: from + measureWords(link) }
}

/** Paints a plate, unless the very same is on it. Answers its width on the stage, in pixels. */
export function paintRimPlate(plate: Plate, spec: RimPlateSpec): number {
  const width = plateWidth(measureWords(spec.words))
  const key = `rim|${spec.words}|${spec.link}|${spec.tone}|${spec.background}|${spec.hot}|${spec.said}|${spec.resolution}|${spec.fonts}|${width}`
  if (plate.painted === key) return width
  const context = beginPaint(plate, width, PLATE.height, spec.resolution)
  if (!context) return width
  plate.painted = key
  const ink = inkFor(spec.background)
  const half = PLATE.height / 2
  const rim = spec.hot ? 2 : 1.25
  // The ground: a pill a little off the background, so the words read on a sheet, a shape or a connector.
  context.beginPath()
  context.roundRect(rim / 2, rim / 2, width - rim, PLATE.height - rim, half - rim / 2)
  context.fillStyle = mix(spec.background, ink, spec.hot ? 0.2 : 0.1)
  context.fill()
  context.lineWidth = rim
  context.strokeStyle = spec.tone
  context.stroke()
  // The ring beside the words: what is taken hold of.
  const cx = PLATE.pad + PLATE.ring
  context.beginPath()
  context.arc(cx, half, PLATE.ring - 0.75, 0, Math.PI * 2)
  if (spec.said) {
    context.fillStyle = spec.tone
    context.fill()
  }
  context.lineWidth = 1.5
  context.strokeStyle = spec.tone
  context.stroke()
  context.font = plateFont(600, PLATE.font)
  context.textBaseline = 'middle'
  context.textAlign = 'left'
  context.fillStyle = ink
  context.fillText(spec.words, PLATE_SQUARE, half + 0.5)
  const name = nameSpan(spec.words, spec.link)
  if (name) {
    // One hairline in the words' ink under the name: this goes somewhere.
    context.globalAlpha = spec.hot ? 1 : LINK_REST
    context.fillRect(name.from, half + LINK_DROP, name.to - name.from, 1)
    context.globalAlpha = 1
  }
  return width
}
