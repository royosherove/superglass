import type PptxGenJS from 'pptxgenjs'
import type { Color, DashStyle } from '../../model/types'
import { MONO_DECK_FACE } from '../monoWords'
import { lineStretches } from './labelStretches'
import { flatten, rotatePoint } from './path'
import type { PathCommand } from './path'
import type { FlatLabel, FlatShape } from './types'
import { xmlSafe } from './xml'

/**
 * What every part of a diagram slide needs: the mapping from diagram units to the slide, frames for turned
 * shapes, and text in the form pptxgenjs wants it.
 */

export const POINTS_PER_INCH = 72

export type Slide = PptxGenJS.Slide
export type ShapeName = PptxGenJS.SHAPE_NAME
export type LineProps = PptxGenJS.ShapeLineProps
export type TextOptions = PptxGenJS.TextPropsOptions

/** Freeform geometry: supported by pptxgenjs (`points`), missing from its list of shape names. */
export const FREEFORM = 'custGeom' as ShapeName

/** PowerPoint's own dashes for a line that says a dash: a connector's, and the frame of a zone. It draws no pattern but its own. */
export const DASH_TYPE: Record<DashStyle, NonNullable<LineProps['dashType']>> = { solid: 'solid', dashed: 'dash', dotted: 'sysDot' }

export interface Mapping {
  /** Inches per diagram unit. */
  scale: number
  x: (u: number) => number
  y: (u: number) => number
  fontFace: string
  /**
   * The smallest a shape's name is set on this slide, in points (see `nameGrowth`). Absent or 0 on a slide
   * that cannot be read anyway, where every name keeps the size the slide's scale gives it.
   */
  minNamePoints?: number
}

export const hex = (color: Color): string => color.replace('#', '').toUpperCase()
export const percent = (fraction: number): number => Math.round(Math.max(0, Math.min(1, fraction)) * 100)
export const round = (inches: number): number => Number(inches.toFixed(4))

export function singleLine(text: string): string {
  return xmlSafe(text).replace(/\s+/g, ' ').trim()
}

/**
 * Adds text (alone or inside a shape). The text goes in as a run with options of its own: handed a bare
 * string, pptxgenjs treats the shape's options as the run's too and escapes the object's name twice.
 */
export function addText(slide: Slide, text: string, options: TextOptions): void {
  slide.addText([{ text: xmlSafe(text) }], options)
}

/** A jump to another slide of the same deck, with the text PowerPoint shows when the pointer rests on it. */
export type SlideLink = PptxGenJS.HyperlinkProps

export function slideLink(slideNumber: number, tooltip: string): SlideLink {
  return { slide: slideNumber, tooltip: singleLine(tooltip) }
}

/** Adds a shape without text. With a link, clicking it in a slide show jumps to the link's slide. */
export function addLinkedShape(slide: Slide, name: ShapeName, options: PptxGenJS.ShapeProps, link: SlideLink | null): void {
  slide.addShape(name, link ? { ...options, hyperlink: link } : options)
}

/**
 * Adds text (alone or inside a shape) and, with a link, makes the whole object the link.
 *
 * Two habits of pptxgenjs decide how:
 * - It copies every enumerable option of an object onto its text runs, and a run with a link is drawn
 *   underlined in the theme's link colour, whatever the fill behind it. So the link is kept out of that copy;
 *   the object itself still gets it (PowerPoint's "action on click"), and the text stays as it was.
 * - It registers a link's target on the slide only for objects added without text, and notes the relationship
 *   on the link object itself. So the same `link` object must also go to an `addLinkedShape` on the same
 *   slide: the mark of a diagram inside, the arrow of a "Back" link.
 */
export function addLinkedText(slide: Slide, text: string, options: TextOptions, link: SlideLink | null): void {
  linkObject(options, link)
  addText(slide, text, options)
}

/** Lays a link on an object and keeps it off the text runs of the object (see `addLinkedText`). */
function linkObject(options: TextOptions, link: SlideLink | null): void {
  if (link) Object.defineProperty(options, 'hyperlink', { value: link, enumerable: false, writable: true, configurable: true })
}

/**
 * The runs of a label that the stage draws in more than one ink, for `text`, its words as the object is handed
 * them: a run for each stretch of a line in its colour, and each line a paragraph. PowerPoint wraps a long line
 * of a shape itself, and every piece that it makes of the line stays in the run of its stretch, so it keeps its
 * colour. Null for a label that is drawn in one ink.
 *
 * Every run that is handed over holds a letter, but for a line with nothing to write, which is one run without
 * text as in a label without inks: pptxgenjs writes the properties of the paragraph before each run that it is
 * handed and nothing for a run without text, and a paragraph says its properties once before its first run.
 */
function inkRuns(label: FlatLabel, text: string): PptxGenJS.TextProps[] | null {
  if (!label.inks) return null
  const lines = text.split('\n')
  const inked = lineStretches(label, lines)
  if (!inked) return null
  return lines.flatMap((line, at) => {
    const written = (inked[at] ?? []).map(({ text, colour }) => ({ text: xmlSafe(text), colour })).filter(({ text }) => text !== '')
    const runs = written.length > 0 ? written : [{ text: xmlSafe(line), colour: label.color }]
    const ends = at < lines.length - 1 ? runs.length - 1 : -1
    return runs.map(({ text, colour }, index) => ({ text, options: { color: hex(colour), ...(index === ends ? { breakLine: true } : {}) } }))
  })
}

/**
 * Adds the words of a label as `addLinkedText` adds a text: `text` is `label.text` where PowerPoint wraps the
 * words, and the lines of the label where it does not. A label that the stage draws in more than one ink is
 * written in those inks (`inkRuns`).
 */
export function addLabelText(slide: Slide, label: FlatLabel, text: string, options: TextOptions, link: SlideLink | null): void {
  const runs = inkRuns(label, text)
  if (!runs) return addLinkedText(slide, text, options, link)
  linkObject(options, link)
  slide.addText(runs, options)
}

/** How thick a line of this many diagram units is on a slide, in points: never so thin that it is not drawn. */
export function linePoints(units: number, m: Mapping): number {
  return Math.max(0.25, Number((units * m.scale * POINTS_PER_INCH).toFixed(2)))
}

export function fontPoints(units: number, m: Mapping): number {
  return Math.max(1, Number((units * m.scale * POINTS_PER_INCH).toFixed(1)))
}

/** pptxgenjs takes text insets in points, in the order left, right, bottom, top. */
export function insets(left: number, top: number, right: number, bottom: number, m: Mapping): [number, number, number, number] {
  const pt = (u: number) => Number((u * m.scale * POINTS_PER_INCH).toFixed(2))
  return [pt(left), pt(right), pt(bottom), pt(top)]
}

export function textStyle(label: FlatLabel, m: Mapping): TextOptions {
  // The title of a zone at a share of its strength: its words are that see-through, in every ink that they wear.
  const transparency = percent(1 - (label.strength ?? 1))
  return {
    fontFace: label.font === 'mono' ? MONO_DECK_FACE : m.fontFace,
    fontSize: fontPoints(label.fontSize, m),
    bold: label.bold,
    italic: label.italic,
    color: hex(label.color),
    align: label.align === 'start' ? 'left' : 'center',
    valign: label.valign === 'top' ? 'top' : 'middle',
    fit: 'none',
    ...(transparency ? { transparency } : {}),
  }
}

/**
 * A text box whose lines are fixed is this much wider than its widest line: the spare takes up the difference
 * between the label font, in which the lines were measured, and the font of the deck.
 */
export const FIXED_LINES_SPARE = 1.12

/** A name grows in place by this much at the most: more than that, and it no longer goes where it was measured to go. */
const MAX_NAME_GROWTH = 1.5

/**
 * How much larger a shape's name is set than the slide's scale makes it. A slide is laid out so that the
 * diagram's usual names can be read; a name the document sets a little smaller than those (the caption of a
 * person next to the names of boxes) would come out just under the slide's smallest size, so it grows to that
 * size where it is, like a connector's label. Not a name that was shrunk to stay on its shape, which would
 * leave the shape again, and not one that is set much smaller than the rest, which is small on the stage too.
 */
export function nameGrowth(label: FlatLabel, m: Mapping): number {
  const least = m.minNamePoints ?? 0
  const natural = label.fontSize * m.scale * POINTS_PER_INCH
  return !label.shrunk && natural > 0 && natural < least && natural * MAX_NAME_GROWTH >= least ? least / natural : 1
}

/** The text style of a shape's name: `textStyle` at the size the name has on this slide (see `nameGrowth`). */
export function nameStyle(label: FlatLabel, m: Mapping): TextOptions {
  return { ...textStyle(label, m), fontSize: fontPoints(label.fontSize * nameGrowth(label, m), m) }
}

export interface Frame {
  x: number
  y: number
  w: number
  h: number
  /** Degrees clockwise, 0..360. */
  rotate: number
}

/** What a frame is counted from: the middle of a shape and its turn. */
export type Seat = Pick<FlatShape, 'cx' | 'cy' | 'rotation'>

/** The seat of what lies on the page and on no shape: its boxes are in the coordinates of the page, and nothing turns it. */
export const ON_THE_PAGE: Seat = { cx: 0, cy: 0, rotation: 0 }

/**
 * The slide frame of a box given in a shape's local coordinates. PowerPoint turns an object about the centre
 * of its own frame, so a part that is off the shape's centre has to be moved to where the shape's rotation
 * takes it, and then given the same rotation.
 */
export function frameOf(shape: Seat, local: { minX: number; minY: number; maxX: number; maxY: number }, m: Mapping, extraRotation = 0): Frame {
  const width = local.maxX - local.minX
  const height = local.maxY - local.minY
  const centre = rotatePoint({ x: (local.minX + local.maxX) / 2, y: (local.minY + local.maxY) / 2 }, shape.rotation)
  const rotate = (((shape.rotation + extraRotation) % 360) + 360) % 360
  return {
    x: round(m.x(shape.cx + centre.x - width / 2)),
    y: round(m.y(shape.cy + centre.y - height / 2)),
    w: round(width * m.scale),
    h: round(height * m.scale),
    rotate: Number(rotate.toFixed(2)),
  }
}

export function footprint(shape: FlatShape) {
  return { minX: -shape.width / 2, minY: -shape.height / 2, maxX: shape.width / 2, maxY: shape.height / 2 }
}

export function tightBox(path: readonly PathCommand[]) {
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const run of flatten(path, 12)) {
    for (const p of run) {
      minX = Math.min(minX, p.x)
      minY = Math.min(minY, p.y)
      maxX = Math.max(maxX, p.x)
      maxY = Math.max(maxY, p.y)
    }
  }
  return { minX, minY, maxX, maxY }
}
