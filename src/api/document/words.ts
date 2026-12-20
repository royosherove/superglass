import type { DiagramContent, EdgeItem, ID } from '../../model/types'
import { apart, shapeApart } from './namesApart'
import type { DocBlock } from './types'

/** The small words the document's sections share. Pure. */

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

/** The day of a moment as a document says it, "27 November 2026", read from the moment as it is written (no clock, no time zone). */
export function dayWords(made: string): string {
  const day = /^(\d{4})-(\d{2})-(\d{2})/.exec(made)
  if (!day) return made
  const month = MONTHS[Number(day[2]) - 1]
  return month === undefined ? made : `${Number(day[3])} ${month} ${day[1]}`
}

/** A person's words on one line. */
export const oneLine = (words: string): string => words.replace(/\s+/g, ' ').trim()

/** A person's words on one line, held apart as a name of the drawing; `none`, the document's own word, where they say nothing. */
export function namedOr(words: string, none: string): string {
  const said = oneLine(words)
  return said === '' ? none : apart(said)
}

/** The shapes with nothing to say, as the one line they share: "Also on this layer: Slack, Teams, Email." */
export const othersLine = ({ lead, names }: Extract<DocBlock, { block: 'others' }>): string => `${lead}: ${names.join(', ')}.`

/** The shape at an end of a connector by its name, or "a shape" where it is not there. */
function endName(content: Pick<DiagramContent, 'nodes'>, id: ID): string {
  return Object.hasOwn(content.nodes, id) ? shapeApart(content.nodes[id]) : 'a shape'
}

/** A connector as a sentence begins with it: "From Coding agent to Review agent", and its own words where it has some. */
export function connectorSays(content: Pick<DiagramContent, 'nodes'>, edge: EdgeItem): string {
  const ends = `From ${endName(content, edge.source.nodeId)} to ${endName(content, edge.target.nodeId)}`
  const label = oneLine(edge.label)
  return label === '' ? ends : `${ends} (${apart(label)})`
}
