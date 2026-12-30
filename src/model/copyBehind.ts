import { CopyPrinter, levelsOfCopy, opensIn, OUTERMOST } from './copyNote'
import { NAME_ENTRY, readPrint } from './copyPrint'
import type { Prints } from './copyPrint'
import { createNode } from './defaults'
import { flattenToRoot, subDiagramsOf } from './diagrams'
import { layInsideCopy } from './insideCopy'
import type { InsideRefused } from './insideCopy'
import type { ArchDocument, ID, SubDiagram } from './types'

/**
 * Whether a copy inside a shape is behind its original: whether `followOriginal` (./followCopy.ts) would find
 * anything in the original that the print of the copy does not say. Pure, and nothing is changed: the original is
 * laid beside the drawing, as the update lays it, and its prints are held against those that the copy keeps.
 */

/** The shape that the original is laid into beside the drawing. No id of a file reads so. */
const BESIDE = '\u0000beside'

/** The prints of an original as a copy of it in one drawing would keep them, by the id of each diagram in the original. */
export type OriginalPrints = ReadonlyMap<string, Prints>

/** The prints of `original` as it is now, for copies in `doc` that show it as of `phase`. */
export function printsOfOriginal(doc: ArchDocument, original: ArchDocument, phase?: string): OriginalPrints | InsideRefused {
  const { nodes: _nodes, edges: _edges, diagrams: _diagrams, ...rest } = flattenToRoot(doc)
  const beside: ArchDocument = {
    ...rest,
    nodes: { [BESIDE]: { ...createNode({ kind: 'box', layerId: rest.groundLayerId }), id: BESIDE } },
    edges: {},
    ...(rest.explanations && { explanations: { ...rest.explanations } }),
  }
  let made = 0
  const laid = layInsideCopy(beside, { diagram: null, shape: BESIDE }, original, { phase, id: () => `${BESIDE}${(made += 1)}` })
  if (!laid.ok) return laid
  const all = subDiagramsOf(beside)
  const levels = new Map([[OUTERMOST, all[laid.id]], ...laid.inside.map(({ from, id }): [string, SubDiagram] => [from, all[id]])])
  const printer = new CopyPrinter(beside, opensIn(levels))
  return new Map([...levels].map(([word, level]) => [word, printer.diagram(level)]))
}

/** Whether the original has changed since this copy was made or last brought up to date. */
export function isBehind(doc: ArchDocument, outermost: SubDiagram, now: OriginalPrints): boolean {
  const levels = levelsOfCopy(doc, outermost)
  const printer = new CopyPrinter(doc, opensIn(levels))
  for (const [word, level] of levels) {
    const there = now.get(word)
    // The original has this diagram no more: the shape that opened it says so.
    if (!there) continue
    const was = readPrint(level.copyPrint)
    const differs = [...new Set([...(was?.keys() ?? []), ...there.keys()])].filter((key) => was?.get(key) !== there.get(key))
    // A name that was given to the copy is no word of the original, and what was added here under the same id stays.
    const here = differs.some((key) => was?.get(key) === undefined) ? printer.diagram(level) : undefined
    if (was ? differs.some((key) => was.has(key) || (key !== NAME_ENTRY && !here?.has(key))) : differs.some((key) => here?.get(key) !== there.get(key))) return true
  }
  return false
}

/** Whether something was added in the copy and in the original under one id: neither side is behind, and the copy has not what came there. */
export function addedUnderOneId(doc: ArchDocument, outermost: SubDiagram, now: OriginalPrints): boolean {
  const levels = levelsOfCopy(doc, outermost)
  const printer = new CopyPrinter(doc, opensIn(levels))
  return [...levels].some(([word, level]) => {
    const was = readPrint(level.copyPrint)
    const there = now.get(word)
    if (!was || !there) return false
    const fresh = [...there].filter(([key]) => key !== NAME_ENTRY && !was.has(key))
    const here = fresh.length === 0 ? undefined : printer.diagram(level)
    return fresh.some(([key, print]) => here?.has(key) && here.get(key) !== print)
  })
}

/** Whether a copy of the one drawing would keep the prints that a copy of the other does: a change of places and looks alone leaves them. */
export function samePrints(a: ArchDocument, b: ArchDocument): boolean {
  const [one, other] = [a, b].map(printsAsItStands)
  return one.size === other.size && [...one].every(([key, print]) => other.get(key) === print)
}

function printsAsItStands(doc: ArchDocument): Map<string, string> {
  const flat = flattenToRoot(doc)
  const levels = new Map<ID, SubDiagram>([[OUTERMOST, { ...flat, id: BESIDE }], ...Object.entries(subDiagramsOf(flat))])
  const printer = new CopyPrinter(flat, opensIn(levels))
  return new Map([...levels].flatMap(([word, level]) => [...printer.diagram(level)].map(([key, print]): [string, string] => [`${word} ${key}`, print])))
}
