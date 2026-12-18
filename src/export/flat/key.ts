import { statesShown } from '../../cornerMark/key'
import type { StatesKey } from '../../cornerMark/key'
import { marksOf } from '../../cornerMark/worn'
import type { Color } from '../../model/types'
import { blockWidth, LINE_HEIGHT, wrapText } from '../text'
import { markParts } from './symbols'
import type { FlatDiagram, FlatKey, FlatLabel } from './types'
import { xmlSafe } from './xml'

/**
 * The key of the states under a drawing: what the marks at the corners of the shapes of one page mean, and how
 * many shapes have each state. A page that shows no state has no key. The rows are those of src/cornerMark/key.ts
 * and the form of a row is asked of src/cornerMark/worn.ts: nothing here compares a word.
 */

/** The title of the key. */
export const KEY_TITLE = 'States'

/** The size of the words of the key, the width of the mark of a row and the height of a row, in diagram units. */
const TEXT_SIZE = 13
const MARK_SIZE = 16
const ROW_HEIGHT = 22
/** The room between the mark of a row and its words, and between the drawing and the key. */
const BESIDE_MARK = 8
const UNDER_DRAWING = 24

/** One line of the key, from its left edge, its middle at y. It is never broken: a state is one line. */
function lineOf(text: string, x: number, y: number, bold: boolean, color: Color): FlatLabel {
  const lines = wrapText(xmlSafe(text), 0, TEXT_SIZE, bold)
  const lineHeight = TEXT_SIZE * LINE_HEIGHT
  return {
    text: lines.join(' '),
    lines,
    x,
    y,
    align: 'start',
    valign: 'middle',
    maxWidth: 0,
    fontSize: TEXT_SIZE,
    lineHeight,
    bold,
    italic: false,
    color,
    width: blockWidth(lines, TEXT_SIZE, bold, false),
    height: lines.length * lineHeight,
  }
}

/** Every text of a key, from its title down. */
export function keyLabels(key: FlatKey): FlatLabel[] {
  return [key.title, ...key.rows.map((row) => row.label), ...(key.more ? [key.more] : [])]
}

/** The key with each of its texts as `turned` gives it back. */
export function withKeyLabels(key: FlatKey, turned: (label: FlatLabel) => FlatLabel): FlatKey {
  return { ...key, title: turned(key.title), rows: key.rows.map((row) => ({ ...row, label: turned(row.label) })), ...(key.more && { more: turned(key.more) }) }
}

/** How many lines a key has under its title: a row for each state it shows, and the line that says how many more there are. */
export function keyLines(key: { rows: readonly unknown[]; more?: number | FlatLabel }): number {
  return key.rows.length + (key.more ? 1 : 0)
}

/** The key of the states that these marks say. */
export function keyOfMarks(marks: Iterable<{ word: string }>): StatesKey {
  return statesShown(Array.from(marks, ({ word }) => ({ state: word })))
}

/** The marks that the shapes of a page wear. */
function* marksOn(page: FlatDiagram) {
  for (const layer of page.layers) for (const shape of layer.shapes) yield* shape.marks ?? []
}

/** The key of the states that the page shows, its upper left corner at x, y. Null where the page shows none. */
function keyAt(page: FlatDiagram, x: number, y: number, margin: number): FlatKey | null {
  const shown = keyOfMarks(marksOn(page))
  if (shown.rows.length === 0) return null
  const middle = (line: number) => y + ROW_HEIGHT * (line + 0.5)
  const words = x + MARK_SIZE + BESIDE_MARK
  const title = lineOf(KEY_TITLE, x, middle(0), true, page.ink)
  const rows = shown.rows.map(({ word, count }, at) => ({
    word,
    count,
    parts: marksOf({ state: word }).flatMap((mark) => markParts(mark.form, x + MARK_SIZE / 2, middle(at + 1), MARK_SIZE / 2)),
    label: lineOf(`${word} (${count})`, words, middle(at + 1), false, page.ink),
  }))
  const more = shown.more > 0 ? lineOf(`and ${shown.more} more`, words, middle(rows.length + 1), false, page.ink) : undefined
  const width = Math.max(title.width, ...[...rows.map((row) => row.label), ...(more ? [more] : [])].map((label) => words - x + label.width))
  return { x, y, width, height: ROW_HEIGHT * (1 + keyLines({ rows, more })), margin, title, rows, ...(more && { more }) }
}

/** The page with the key of its own states at x, y and no other, its bounds grown to the right and downward where the key needs the room. */
function keyedAt(page: FlatDiagram, x: number, y: number, margin: number): FlatDiagram {
  const { states: _before, ...bare } = page
  const key = keyAt(bare, x, y, margin)
  if (!key) return bare
  const { bounds } = bare
  const width = Math.max(bounds.width, key.x + key.width + margin - bounds.x)
  const height = Math.max(bounds.height, key.y + key.height + margin - bounds.y)
  return { ...bare, bounds: { ...bounds, width, height }, states: key }
}

/**
 * The page with the key of the states that it shows under its drawing at the left, and its bounds grown so
 * that the key lies inside them. `margin` is the room that the page keeps free round what it draws. A page
 * that shows no state is given back as it is.
 */
export function withStatesKey(page: FlatDiagram, margin: number): FlatDiagram {
  const { x, y, height } = page.bounds
  return keyedAt(page, x + margin, y + height - margin + UNDER_DRAWING, margin)
}

/**
 * A page that shows a part of what a page with a key shows, in the frame of that page: the key of ITS states,
 * where the key of the whole lies. A page that carries no key is given back as it is.
 */
export function ownKeyInPlace(page: FlatDiagram): FlatDiagram {
  return page.states ? keyedAt(page, page.states.x, page.states.y, page.states.margin) : page
}

/**
 * A page that shows a part of what a page with a key shows, in a frame of its own: the key of ITS states under
 * that frame. A page that carries no key is given back as it is.
 */
export function ownKeyUnder(page: FlatDiagram): FlatDiagram {
  return page.states ? withStatesKey(page, page.states.margin) : page
}
