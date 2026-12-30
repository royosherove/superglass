import { changedInCopy, levelsOfCopy, plain } from '../model/copyNote'
import { decisionsOf } from '../model/decisions'
import { subDiagramsOf } from '../model/diagrams'
import { factoryOf } from '../model/factory'
import type { ArchDocument, DiagramContent, ID } from '../model/types'
import { changedInWords } from './copySaid'
import { OpError } from './fields'
import { whyNoFollowing } from './followSaid'
import { count, inWords } from './insertDiagram'
import { applyOps } from './ops'
import type { Originals } from './originals'
import { updatedBy } from './updateFromOriginal'

/**
 * A copy that follows its original, on its way to the original as it is now. It is brought there by the operation
 * updateFromOriginal, and only where that takes nothing away that was made in this drawing: not where something in the
 * copy was changed here, and not where a story or a connector of the drawing says something of a shape that goes. Such a copy stays as it is, and `why` says what keeps it, for the check to tell.
 */

/** The drawing with the copy brought up to date, or why the copy is left alone. */
export type Followed = { doc: ArchDocument } | { why: string }

/** The operation that brings one copy up to date. */
export const updateOf = (diagram: ID): { op: 'updateFromOriginal'; diagram: ID } => ({ op: 'updateFromOriginal', diagram })

/** How many entries of `was` are no longer there, or say something else. */
const turned = (was: Readonly<Record<string, unknown>>, is: Readonly<Record<string, unknown>>): number =>
  Object.keys(was).filter((key) => was[key] !== is[key] && plain(was[key]) !== plain(is[key])).length

const byId = <T extends { id: ID }>(all: readonly T[]): Record<ID, T> => Object.fromEntries(all.map((one) => [one.id, one]))

/** Everything that a drawing says beside its shapes, connectors, stories and decisions, and beside what a copy may bring along. */
function besides(doc: ArchDocument): Record<string, unknown> {
  const { nodes: _nodes, edges: _edges, diagrams: _diagrams, files: _files, explanations: _explanations, decisions: _decisions, factory, ...rest } = doc
  const { kinds: _kinds, scenarios: _scenarios, ...told } = factory ?? {}
  return { ...rest, ...told }
}

/** What of a drawing outside the copy an update would change, in words; undefined where nothing. `copy`: the diagrams that the copy had. */
function takenAlong(before: ArchDocument, after: ArchDocument, copy: ReadonlySet<ID>): string | undefined {
  const outside = (doc: ArchDocument): Array<DiagramContent | undefined> => [doc, ...Object.keys(subDiagramsOf(before)).filter((id) => !copy.has(id)).map((id) => subDiagramsOf(doc)[id])]
  const now = outside(after)
  const sum = (of: 'nodes' | 'edges'): number => outside(before).reduce((into, content, at) => into + turned(content?.[of] ?? {}, now[at]?.[of] ?? {}), 0)
  const stories = turned(byId(factoryOf(before).scenarios), byId(factoryOf(after).scenarios))
  const parts = [
    [stories, stories === 1 ? '1 story' : `${stories} stories`],
    ...([[turned(byId(decisionsOf(before)), byId(decisionsOf(after))), 'decision'], [sum('edges'), 'connector'], [sum('nodes'), 'shape'], [turned(besides(before), besides(after)), 'other thing']] as const).map(([amount, one]) => [amount, count(amount, one)] as const),
  ].flatMap(([amount, words]) => (amount === 0 ? [] : [words as string]))
  return parts.length === 0 ? undefined : inWords(parts)
}

/** Brings one copy up to date on a drawing with its main diagram open, or says why it is left alone. The drawing that is handed over stays as it is. */
export function followedCopy(doc: ArchDocument, id: ID, originals: Originals): Followed {
  const copy = subDiagramsOf(doc)[id]
  const original = copy?.copyOf === undefined ? undefined : originals.read.get(copy.copyOf)
  if (copy?.copyOf === undefined || !original || 'unreadable' in original) return { why: 'its original cannot be read' }
  const ring = whyNoFollowing(copy.copyOf, original.doc, originals)
  if (ring !== undefined) return { why: ring.replace(/\.$/, '') }
  const changed = changedInCopy(doc, copy)
  if (changed === undefined) return { why: 'the file does not say what was copied, so nothing tells what was changed here' }
  const words = changedInWords(changed)
  if (words !== undefined) return { why: `something in it was changed here (${words})` }
  let answer
  try {
    answer = applyOps(doc, [updateOf(id)], { originals })
  } catch (error) {
    if (!(error instanceof OpError)) throw error
    return { why: `the update is refused: ${error.message.replace(/^ops\[0\] \(updateFromOriginal\): /, '').replace(/\.$/, '')}` }
  }
  const [result] = answer.results
  if (updatedBy([result]).length === 0) return { why: `nothing came: ${(result.say ?? '').replace(/\.$/, '')}` }
  const along = takenAlong(doc, answer.doc, new Set([...levelsOfCopy(doc, copy).values()].map((level) => level.id)))
  return along === undefined ? { doc: answer.doc } : { why: `the original has shapes no more that this drawing speaks of (${along})` }
}
