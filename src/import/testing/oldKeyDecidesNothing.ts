import { applyOps } from '../../api/ops'
import { adviseFactory } from '../../factory/advice'
import { readFactory } from '../../factory/engine/graph'
import { playable } from '../../factory/playable'
import { scenariosOf } from '../../model/factory'
import { notMeantToRun } from '../../model/notMeantToRun'
import type { ArchDocument } from '../../model/types'

/** What a person meets of a drawing that turns on whether it says how work runs. */
export interface Met {
  /** Nothing says how work runs: no chip of what waits, no usual numbers under a shape, no load worked out unasked. */
  quiet: boolean
  /** The codes of the findings that Build lists unasked, in the order of the alphabet. */
  listed: string[]
  /** A piece of work would take a step under the first scenario: with `quiet`, what Play asks before it moves a run or the flows alone. */
  workSteps: boolean
}

export function metOf(doc: ArchDocument): Met {
  const graph = readFactory(doc)
  return {
    quiet: notMeantToRun(doc),
    listed: adviseFactory(doc, graph).map((finding) => finding.code).sort(),
    workSteps: playable(graph, scenariosOf(doc)[0]).can,
  }
}

/** Whether the document carries the key that a reader of a file used to set. */
export const carriesOldKey = (doc: ArchDocument): boolean => doc.factory !== undefined && 'picture' in doc.factory

/** The drawing as an older script would leave it: with the key, set through the operation that still takes it. */
export function withOldKey(doc: ArchDocument): ArchDocument {
  const marked = applyOps(doc, [{ op: 'setFactory', picture: true }]).doc
  if (!carriesOldKey(marked)) throw new Error('the operation no longer writes the key: this helper holds nothing')
  return marked
}
