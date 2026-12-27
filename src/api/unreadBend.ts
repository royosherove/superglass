import { BENDS_CLEARED_AT_MOST } from '../model/validate'
import type { ParsedDocument } from '../model/validate'
import { isRecord, showId } from './fields'
import type { OpResult } from './ops'

/**
 * A bend that only the file of a drawing says: its reading left the bend out, so the drawing holds none and
 * `updateConnector` with `bow: null` on that connector changes nothing. A door asks here what such a batch
 * answers: the file is cleared only where the bends that the batch takes off are all that the reading did not
 * read as written and the reading counts nothing that a write would not lay as the file says it
 * (`ParsedDocument.notLaidAsSaid`), so that writing the drawing as it was read takes nothing else out of the file.
 */

/** What the reading of a file as it lies handed about what it did not read as written. */
export type FileAsRead = Pick<ParsedDocument, 'repairs' | 'bendsLeftOut' | 'notLaidAsSaid'>

/** What a batch that changed nothing answers about such bends: whether the file is cleared of them, and the results with the sentence. */
export interface UnreadBendAnswer {
  cleared: boolean
  results: OpResult[]
}

/** The bend that the file said on a connector is cleared from the file. */
export const bendClearedSaid = (connector: string): string =>
  `The bend that the file said on the connector ${showId(connector)} and the app did not read is cleared from the file; Undo does not bring it back.`

/** What a dry run says in the place of `bendClearedSaid`: nothing was written, so the bend would be cleared. */
export const bendWouldClearSaid = (connector: string): string =>
  `The bend that the file says on the connector ${showId(connector)} and the app did not read would be cleared from the file; Undo would not bring it back.`

/** The bend that the file says on a connector stays there, and why in a few words. */
export const bendStaysSaid = (connector: string, why: string): string =>
  `The file still says a bend on the connector ${showId(connector)} that the app did not read. It was not cleared and the file was not written: ${why}.`

const several = (count: number): string => count.toLocaleString('en-US')

/** Why the file is not cleared, in a few words: counts alone, never a word of the file. Nothing where it is. */
function whyItStays(read: FileAsRead, named: number): string | undefined {
  const leftOut = read.bendsLeftOut?.length ?? 0
  if (leftOut > BENDS_CLEARED_AT_MOST) return `the file says more than ${BENDS_CLEARED_AT_MOST} such bends, and one batch clears ${BENDS_CLEARED_AT_MOST} at the most`
  const others = read.repairs - leftOut + (read.notLaidAsSaid ?? 0)
  if (others > 0) return `${others === 1 ? '1 other thing in the file was' : `${several(others)} other things in the file were`} not read as written`
  const unnamed = leftOut - named
  if (unnamed > 0) return `${unnamed === 1 ? '1 more such bend is' : `${several(unnamed)} more such bends are`} in the file and this batch does not name ${unnamed === 1 ? 'it' : 'them'} with null`
  return undefined
}

/** Whether an operation as it was sent takes the bend off a connector of the main diagram: its own keys alone are read. */
function takesBendOff(op: unknown): boolean {
  if (!isRecord(op) || !Object.hasOwn(op, 'op') || op.op !== 'updateConnector') return false
  if (!Object.hasOwn(op, 'bow') || op.bow !== null) return false
  return !Object.hasOwn(op, 'diagram') || op.diagram === 'root'
}

const withSaid = (result: OpResult, sentence: string): OpResult => ({ ...result, say: result.say ? `${result.say} ${sentence}` : sentence })

/**
 * What a batch that was carried out and changed nothing answers about the bends that the reading of the file
 * left out: nothing where no operation takes such a bend off (the door answers as it does without this); else
 * whether the file is cleared, with the results that say so: each cleared connector at the first operation that
 * names it, or that one stays at the first such operation. A dry run writes nothing, and is told what would be.
 */
export function unreadBendAnswer(ops: readonly unknown[], results: readonly OpResult[], read: FileAsRead, how: { dryRun?: boolean } = {}): UnreadBendAnswer | undefined {
  const bendsLeftOut = read.bendsLeftOut ?? []
  // Where the count of repairs or of results is not what a reading and a batch carried out give, nothing is sure.
  if (bendsLeftOut.length === 0 || read.repairs < bendsLeftOut.length || results.length !== ops.length) return undefined
  const leftOut = new Set(bendsLeftOut)
  const firstNamed = new Map<string, number>()
  for (let place = 0; place < ops.length; place++) {
    if (!takesBendOff(ops[place])) continue
    const { op, id } = results[place]
    if (op === 'updateConnector' && id !== undefined && leftOut.has(id) && !firstNamed.has(id)) firstNamed.set(id, place)
  }
  if (firstNamed.size === 0) return undefined
  const why = whyItStays(read, firstNamed.size)
  const clearedSaid = how.dryRun ? bendWouldClearSaid : bendClearedSaid
  const said = new Map<number, string>()
  for (const [connector, place] of firstNamed) {
    said.set(place, why === undefined ? clearedSaid(connector) : bendStaysSaid(connector, why))
    if (why !== undefined) break
  }
  return { cleared: why === undefined, results: results.map((result, place) => (said.has(place) ? withSaid(result, said.get(place) as string) : result)) }
}
