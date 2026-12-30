import type { Color } from '../../model/types'
import type { PathCommand } from './path'
import { freeformPoints } from './pptxShapes'
import { addText, FIXED_LINES_SPARE, FREEFORM, hex, percent, round, singleLine, textStyle, tightBox } from './pptxSlide'
import type { Mapping, Slide } from './pptxSlide'
import type { FlatBand, FlatBarWords, FlatLabel } from './types'

/** The bands of a Sankey and the words beside its bars on a diagram slide. */

/** Closed outlines as one free-form shape with no line, filled in one colour as strongly as `opacity` says. */
function addOutline(slide: Slide, path: readonly PathCommand[], color: Color, opacity: number, name: string, m: Mapping): void {
  const box = tightBox(path)
  slide.addShape(FREEFORM, {
    x: round(m.x(box.minX)),
    y: round(m.y(box.minY)),
    w: round((box.maxX - box.minX) * m.scale),
    h: round((box.maxY - box.minY) * m.scale),
    objectName: name,
    fill: { color: hex(color), ...(opacity < 1 ? { transparency: percent(1 - opacity) } : {}) },
    points: freeformPoints(path, { x: box.minX, y: box.minY }, m),
  })
}

/**
 * A band as a free-form shape of its outline, named after its two bars: it can be selected and recoloured. A
 * slide blends no two colours along a shape, so a band comes here in one colour (`bandsInOneColour`,
 * ./sankey.ts). The fine line inside each long side is a shape of its own.
 */
export function addBand(slide: Slide, band: FlatBand, m: Mapping): void {
  const name = singleLine(band.name)
  addOutline(slide, band.path, band.colour.from, band.opacity, name, m)
  if (band.edge) for (const side of band.edge.paths) addOutline(slide, side, band.edge.color, band.opacity, `${name} (edge)`, m)
}

/**
 * The words beside a bar: the piece of the page under them where bands run there, then each line as a text box
 * of its own that begins where the line begins, at the size of the drawing.
 */
export function addBarWords(slide: Slide, words: FlatBarWords, m: Mapping): void {
  const name = `Words: ${singleLine(words.lines[0]?.text ?? '')}`
  if (words.plate) {
    const { x, y, width, height, color } = words.plate
    slide.addShape('rect', { x: round(m.x(x)), y: round(m.y(y)), w: round(width * m.scale), h: round(height * m.scale), objectName: `${name} (plate)`, fill: { color: hex(color) } })
  }
  for (const line of words.lines) addLine(slide, line, name, m)
}

/** One line of words that begins where the drawing begins it, as a text box of its own at the size of the drawing. */
export function addLine(slide: Slide, line: FlatLabel, name: string, m: Mapping): void {
  addText(slide, line.text, {
    x: round(m.x(line.x)),
    y: round(m.y(line.y - line.height / 2)),
    w: round(line.width * FIXED_LINES_SPARE * m.scale),
    h: round(line.height * m.scale),
    ...textStyle(line, m),
    wrap: false,
    margin: 0,
    isTextBox: true,
    objectName: name,
  })
}
