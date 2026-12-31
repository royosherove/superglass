import { nameInMarksWhole } from '../../api/labelSaid'
import { noWayIn, waysOutOf } from '../../model/block'
import type { Block, InsertAt } from '../../model/block'
import { resolveEdgeFactory } from '../../model/factory'
import type { ArchDocument, ID, Selection } from '../../model/types'
import { nameOf } from '../../model/unwrap'
import { isRefused } from '../../patterns/answers'
import { blockDocument } from '../../patterns/block'
import { OFFERED_PARTS } from '../../patterns/registry'

/**
 * What the dialog "Insert a block…" offers and where a block would land: the app's parts as blocks, the search
 * over them, and the place the selection asks for. No part is written here: `blockDocument` (src/patterns) makes
 * each, and hands its ways.
 */

/** A block as the list shows it. */
export interface OfferedBlock {
  id: string
  /** One sentence. */
  about: string
  /** What a person would type to find it. */
  words: readonly string[]
  block: Block
}

/**
 * The parts that the dialog offers, each as a block at its usual answers, in the catalogue's order.
 *
 * @param stories false in Basic, which tells no story: the blocks come without their steps
 */
export function offeredBlocks(theme: string | undefined, stories: boolean): OfferedBlock[] {
  return OFFERED_PARTS.flatMap((part) => {
    const made = blockDocument(part.id, undefined, theme)
    if (isRefused(made)) return []
    const doc = { ...made.doc }
    if (!stories) delete doc.factory
    return [{ id: part.id, about: part.about, words: part.words, block: { name: part.name, doc, ways: made.ways } }]
  })
}

/**
 * How well a block answers what was typed: 0 where that is its name or one of its words to the letter, 1 where
 * every typed word is in its name, 2 in its words, 3 in its sentence; null where a typed word is in none of them.
 */
function rank(one: OfferedBlock, typed: string): number | null {
  const name = one.block.name.toLowerCase()
  const words = one.words.map((word) => word.toLowerCase())
  if (name === typed || words.includes(typed)) return 0
  const terms = typed.split(/\s+/)
  const within = (text: string): boolean => terms.every((term) => text.includes(term))
  if (within(name)) return 1
  if (within(words.join(' '))) return 2
  return within(`${name} ${words.join(' ')} ${one.about.toLowerCase()}`) ? 3 : null
}

/** The blocks that answer what was typed, the nearest first; of two as near, in the catalogue's order. All of them for nothing typed. */
export function found(blocks: readonly OfferedBlock[], typed: string): OfferedBlock[] {
  const asked = typed.trim().toLowerCase()
  if (asked === '') return [...blocks]
  return blocks
    .flatMap((one) => {
      const at = rank(one, asked)
      return at === null ? [] : [{ one, at }]
    })
    .sort((a, b) => a.at - b.at)
    .map(({ one }) => one)
}

/** What is said when the selection is no place for a block. */
export const NO_PLACE = 'Select one shape or one connector, or nothing, to insert a block.'

/** Where the selection asks for a block: after its one shape, on its one connector, in free room for none; else the sentence that says what to select. */
export function placeAsked(doc: ArchDocument, selection: Selection): InsertAt | string {
  const shapes = selection.nodeIds.filter((id) => !!doc.nodes[id])
  const lines = selection.edgeIds.filter((id) => !!doc.edges[id])
  if (shapes.length === 0 && lines.length === 0) return {}
  if (shapes.length === 1 && lines.length === 0) return { after: shapes[0] }
  if (shapes.length === 0 && lines.length === 1) return { on: lines[0] }
  return NO_PLACE
}

/** One choice of the row "Where": a way out of the shape that the block goes on, or a second way out. */
export interface WayOffered {
  value: string
  label: string
  at: InsertAt
}

/** The value of the last choice of "Where". */
const SECOND_WAY = 'branch'

/**
 * The row "Where" for a shape that several hand-offs leave: each by the next shape's name and the outcome it
 * waits for, in the order drawn, and last "As a second way out". Empty for a shape that one or none leaves:
 * there is nothing to choose.
 */
export function waysOffered(doc: ArchDocument, shape: ID): WayOffered[] {
  const outs = waysOutOf(doc, shape)
  if (outs.length < 2) return []
  const each = outs.map((edge) => {
    const next = doc.nodes[edge.target.nodeId]
    const on = resolveEdgeFactory(doc, edge).on
    return { value: edge.id, label: `Before ${next ? nameOf(next) : 'the next shape'}${on ? `, on ${nameInMarksWhole(on)}` : ''}`, at: { on: edge.id } }
  })
  return [...each, { value: SECOND_WAY, label: 'As a second way out', at: { after: shape, branch: true } }]
}

/** Why a block's row is greyed where the block would be wired, or null: one that only starts work has no way in. */
export function greyedWhy(one: OfferedBlock, at: InsertAt): string | null {
  const wired = at.on !== undefined || at.after !== undefined
  return wired && one.block.ways.in === undefined ? noWayIn(one.block.name) : null
}
