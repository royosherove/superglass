import { canBeMarked, factsNow, intendedFact, intendedForAll, intendedMarkOf, nodeOf, refOf } from '../factory/advice'
import type { Finding } from '../factory/advice'
import type { FactoryGraph } from '../factory/engine'
import { quietMeans, quietWithShapes } from '../factory/whileQuiet'
import { markedByOperationSaid, NOTHING_LISTED } from '../factory/words/allIntended'
import type { StayToFix } from '../factory/words/allIntended'
import type { ArchDocument, ID } from '../model/types'
import { FACTORY_LIMITS } from '../model/validate'
import { factoryProblems } from './factoryText'
import { MOST_IDS_SHOWN, showBare } from './fields'

/**
 * The operation "markIntended": every finding under To fix that can be left as it is gets its mark, in the main
 * diagram and in every diagram inside a shape. A thin door on the one function that works the marks out
 * (`intendedForAll`, which the press of Build calls too) and on the list that an agent reads (`factoryProblems`):
 * which finding can be marked, at which shapes and with how much room is theirs to say.
 *
 * WHAT IT ANSWERS HOLDS NO TEXT OF A STRANGER: counts, the ids of shapes, and the code of a finding as a message
 * shows a text. Never the name of a shape, never the sentence of a finding.
 */

/** What the operation is handed by the file that carries operations out: this file imports nothing of it. */
export interface MarkIntendedDoor {
  /**
   * The working copy of the document as the model may read it in the middle of a batch: its lists are copies
   * and its shapes are the working copy's own, so a mark laid on a shape here is laid on the working copy.
   */
  doc: ArchDocument
  /** What the engine reads of that copy: the one reading of the factory that the operation asks for. */
  graph: FactoryGraph
}

/** A finding that stays listed under To fix: its code, and its place as the data of the factory names it. */
export interface FindingLeft {
  code: string
  at: Finding['at']
}

export interface MarkedIntended {
  /** The shapes that took a mark, in the order the marks were laid. */
  ids: ID[]
  marked: number
  /** The first few of the findings that stay. */
  left: FindingLeft[]
  say: string
}

/** Why nothing is listed in a drawing in which nothing says how work runs: what is said of such a drawing, up to its first comma. */
const quietNotListed = (doc: ArchDocument): string => quietMeans(doc).slice(0, quietMeans(doc).indexOf(','))

/** True where a shape that a finding is at holds as many facts as a file keeps and its mark is not among them: the mark has no room there. */
function noRoomAt(doc: ArchDocument, finding: Finding): boolean {
  const key = intendedFact(finding.code)
  return finding.all.some((ref) => {
    const node = 'node' in ref ? nodeOf(doc, ref) : undefined
    if (!node) return false
    const facts = factsNow(node)
    return !Object.hasOwn(facts, key) && Object.keys(facts).length >= FACTORY_LIMITS.facts
  })
}

/** True where every shape of a finding bears its mark now: the mark laid for another finding of the same code on the same shapes says it too. */
function bearsMark(doc: ArchDocument, finding: Finding, graph: FactoryGraph): boolean {
  const mark = intendedMarkOf(finding, graph)
  if (mark === null) return false
  return mark.shapes.every((shape) => {
    const node = nodeOf(doc, refOf(shape))
    return node !== undefined && factsNow(node)[mark.key] === 'yes'
  })
}

/** Why a finding stays, read after the marks are laid: they count for the room of a shape. */
function sortOf(doc: ArchDocument, finding: Finding): keyof StayToFix {
  if ('scenario' in finding.at) return 'scenario'
  if (finding.level === 'error') return 'wontRun'
  return noRoomAt(doc, finding) ? 'full' : 'other'
}

export function markEveryIntended({ doc, graph }: MarkIntendedDoor): MarkedIntended {
  // What stands under To fix, as an agent reads it: never an idea.
  const toFix = factoryProblems(doc, graph).filter((finding) => finding.level !== 'hint')
  const { writes, marked, left } = intendedForAll(doc, graph, toFix)
  for (const { at, facts } of writes) {
    const node = nodeOf(doc, at)
    if (node) node.factory = { ...node.factory, facts: { ...facts } }
  }
  const notMarked = new Set(left)
  const unmarked = toFix.filter((finding) => notMarked.has(finding.id))
  const staying = unmarked.filter((finding) => !(canBeMarked(finding) && bearsMark(doc, finding, graph)))
  const stay: StayToFix = { wontRun: 0, scenario: 0, full: 0, other: 0 }
  for (const finding of staying) stay[sortOf(doc, finding)] += 1
  const all = marked + unmarked.length - staying.length
  return {
    ids: writes.map((write) => write.at.node),
    marked: all,
    left: staying.slice(0, MOST_IDS_SHOWN).map((finding) => ({ code: showBare(finding.code), at: finding.at })),
    say: markedByOperationSaid(all, writes.length, stay, FACTORY_LIMITS.facts, quietWithShapes(doc) ? quietNotListed(doc) : NOTHING_LISTED),
  }
}
