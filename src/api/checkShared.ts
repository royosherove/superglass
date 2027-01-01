import { footprintBounds } from '../model/geometry'
import type { Rect2 } from '../model/geometry'
import { lettersOf } from '../model/letters'
import { cutTo } from '../model/line'
import type { DiagramContent, EdgeItem, ID, NodeItem } from '../model/types'
import type { CheckNote, Finding } from './check'
import { show } from './fields'
import { roomsOf } from './pictureNames'
import { SHAPES_IN_TURN, SHAPES_OR_LAYER } from './smallNames'

/** What the findings of a check (./check.ts) and its notes on reading (./readingNotes.ts) both ask: the body of a shape, and how a sentence names things. */

/** Who reads the words of a check alone: whoever typed the command, which prints the whole answer where it is asked with an option, or an agent that called the tool, which answers in words. The JSON answer keeps the words of the check as they are. */
export type CheckReader = 'command' | 'tool'

/** Behind the first of several connectors: where the others are. */
export const EVERY_ID = ' ("connectors" has every id)'

/** What stands for an operation that is too long for its sentence. */
export const IN_ITS_CURES = 'the operation is in its "cures".'

/** What points at the JSON answer, and what each reader of the words alone is told in its place: what that reader can do. */
const SAID_TO: Record<CheckReader, ReadonlyArray<readonly [inJson: string, said: string]>> = {
  command: [
    [EVERY_ID, ' (--json has every id)'],
    [`(${SHAPES_OR_LAYER})`, '(--shapes ... or --layer ...)'],
    [`(${SHAPES_IN_TURN})`, '(--shapes ..., some at a time)'],
    [IN_ITS_CURES, 'the operation is in its "cures", with --json.'],
  ],
  tool: [
    [EVERY_ID, ''],
    [IN_ITS_CURES, 'in updateConnector send "label": "" and add the words to its "explanation".'],
  ],
}

/** The words of a check, whole or in part, for whoever reads them alone. The text of a drawing stands in them with its marks written out, so none of it is taken for these. */
export const saidTo = (reader: CheckReader, said: string): string => SAID_TO[reader].reduce((all, [inJson, words]) => all.replaceAll(inJson, words), said)

/** Shapes closer than this are not "overlapping": touching outlines are fine. */
export const SLACK = 2

/** Connectors that have nothing to do with each other must share at least this much of a line to be reported. */
export const SHARED_MIN = 24

/**
 * The part of the picture a shape takes up: its footprint, and for a shape whose name is written underneath it
 * (artwork, a person) that name too, as wide and as high as its lines are drawn. A connector through the name
 * makes it unreadable.
 */
export function bodyOf(node: NodeItem): Rect2 {
  const shape = footprintBounds(node)
  const [, name] = roomsOf(node)
  if (!name) return shape
  return { minX: Math.min(shape.minX, name.minX), maxX: Math.max(shape.maxX, name.maxX), minZ: Math.min(shape.minZ, name.minZ), maxZ: Math.max(shape.maxZ, name.maxZ) }
}

export function shrink(r: Rect2, by: number): Rect2 {
  return { minX: r.minX + by, maxX: r.maxX - by, minZ: r.minZ + by, maxZ: r.maxZ - by }
}

/** Whether an outline lies across an edge of a zone's frame: partly in the zone and partly out of it. */
export function straddles(outline: Rect2, frame: Rect2): boolean {
  const own = shrink(outline, SLACK)
  if (own.minX >= frame.maxX || own.maxX <= frame.minX || own.minZ >= frame.maxZ || own.maxZ <= frame.minZ) return false
  return own.minX < frame.minX || own.maxX > frame.maxX || own.minZ < frame.minZ || own.maxZ > frame.maxZ
}

/** So much of a label stands in a sentence, in characters. */
const LABEL_SAID = 40

/** A label as a sentence of the check has it, of a shape and of a connector: on one line, and of a longer one its first whole letters. Empty for none. */
function labelSaid(label: string): string {
  const line = label.replace(/\s+/g, ' ').trim()
  if (line.length <= LABEL_SAID) return line && show(line)
  let kept = ''
  for (const letter of lettersOf(line)) {
    if (kept.length + letter.length > LABEL_SAID) break
    kept += letter
  }
  // One letter may be longer than all that is said, as one with a hundred accents.
  return show(`${kept || cutTo(line, LABEL_SAID)}…`)
}

export function name(node: NodeItem): string {
  const label = labelSaid(node.label)
  return label ? `${label} (${node.id})` : node.id
}

export function nameConnector(content: DiagramContent, edge: EdgeItem): string {
  const from = content.nodes[edge.source.nodeId]
  const to = content.nodes[edge.target.nodeId]
  const label = labelSaid(edge.label)
  return `${edge.id}${label ? ` ${label}` : ''} (${from ? name(from) : edge.source.nodeId} to ${to ? name(to) : edge.target.nodeId})`
}

/** A finding with the diagram it is in, where that is not the main one. */
export const inDiagram = <Found extends Finding | CheckNote>(finding: Found, diagram: ID | undefined): Found => (diagram === undefined ? finding : { ...finding, diagram })

/** How many a sentence on several of one kind names, where it says no other number. */
const FIRST_NAMED = 3
export const firstOf = (all: readonly string[], most = FIRST_NAMED): string => `${all.slice(0, most).join(', ')}${all.length > most ? ` and ${all.length - most} more` : ''}`
