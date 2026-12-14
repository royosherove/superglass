import { closest, show } from '../api/fields'
import { flowNameTooLong, LONGEST_FLOW_NAME, named } from '../api/view'
import type { Color } from '../model/types'
import { THE_LOOPS } from './flowLines'
import type { FlowLine } from './flowLines'

/**
 * The sources of the data flow that names stand for, found in one place for whoever shows some of them alone
 * without a press on the list of colours: an action of an agent and a script of the page. Pure: it is handed
 * the lines of the list (./flowLines.ts) and reads no store.
 */

/** The colours to show alone, in the order they were named; or the sentence that says why none is. */
export type SourcesNamed = { colours: Color[] } | { refused: string }

/** A name on one line, as a sentence says it. */
const oneLine = (name: string): string => name.replace(/\s+/g, ' ').trim()

/** A name as it is compared: whatever the case and the spacing. */
const loose = (name: string): string => oneLine(name).toLowerCase()

/** The lines a name stands for: those of the shape with that id, else those with that name as written, else whatever the case and the spacing. */
function linesNamed(lines: readonly FlowLine[], name: string): FlowLine[] {
  const ofShape = lines.filter((line) => line.shapeId === name)
  if (ofShape.length > 0) return ofShape
  const exact = lines.filter((line) => line.name === name)
  if (exact.length > 0) return exact
  // The name is made ready to compare one time, not once a line.
  const wanted = loose(name)
  return wanted === '' ? [] : lines.filter((line) => loose(line.name) === wanted)
}

/** "a, b and c". */
const listed = (items: readonly string[]): string => (items.length > 1 ? `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}` : items.join(''))

/** Why a name that several lines of different colours have shows none of them. */
function ambiguous(name: string, found: readonly FlowLine[]): string {
  const ids = found.flatMap((line) => (line.shapeId === undefined ? [] : [line.shapeId]))
  const theLoops = found.some((line) => line.color === THE_LOOPS)
  const outside = found.length - ids.length - (theLoops ? 1 : 0)
  const which = [...ids, ...(outside === 0 ? [] : [outside === 1 ? 'one that comes in from outside' : `${outside} that come in from outside`]), ...(theLoops ? ['the loops'] : [])]
  return `${show(name)} is the name of ${found.length} legend rows of different colours: ${listed(which)}.${ids.length > 0 ? ' Use the id of the shape.' : ''}`
}

/** Why a name that matches no row of the legend shows nothing: the name, the rows that there are (the first dozen) and the nearest of them. */
function noLine(name: string, lines: readonly FlowLine[]): string {
  const said = `The data flow legend has no row named ${show(name)}`
  const names = lines.map((line) => oneLine(line.name)).filter((one) => one !== '')
  const there = lines.flatMap((line) => (oneLine(line.name) !== '' ? [show(oneLine(line.name))] : line.shapeId === undefined ? [] : [line.shapeId]))
  if (there.length === 0) return `${said}: it has no rows now.`
  // A part of a name is far from the whole in edits: the names that hold what was written come first, then what is close.
  const wanted = loose(name)
  const holding = wanted === '' ? [] : names.filter((one) => one.toLowerCase().includes(wanted))
  const close = closest(oneLine(name), [...names, ...lines.flatMap((line) => (line.shapeId === undefined ? [] : [line.shapeId]))])
  const near = [...new Set([...holding, ...close])].slice(0, 3)
  return `${said}. Rows: ${named(there)}.${near.length > 0 ? ` Did you mean ${near.map((one) => show(one)).join(' or ')}?` : ''}`
}

/**
 * The colours of the lines that these names stand for. A line is named by the id of its shape or by the name
 * written on it; lines of one colour are one choice. One name that is no line, or that lines of different
 * colours share, refuses the whole list, and so does a name that is longer than a name may be
 * (`LONGEST_FLOW_NAME`), which is not looked for. No name: no colour, which shows every colour.
 */
export function sourcesNamed(lines: readonly FlowLine[], names: readonly string[]): SourcesNamed {
  const colours: Color[] = []
  for (const name of names) {
    if (name.length > LONGEST_FLOW_NAME) return { refused: flowNameTooLong(show(name), name.length) }
    const meant = linesNamed(lines, name)
    const found = [...new Set(meant.map((line) => line.color))]
    if (found.length === 0) return { refused: noLine(name, lines) }
    if (found.length > 1) return { refused: ambiguous(name, meant) }
    if (!colours.includes(found[0])) colours.push(found[0])
  }
  return { colours }
}
