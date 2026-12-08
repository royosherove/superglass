import { toast } from '../../commands/context'
import { factoryGraph, stageScope } from '../../factory'
import { runKind } from '../../factory/build'
import type { RunKind } from '../../factory/build'
import type { ID } from '../../model/types'
import { useUI } from '../../store/uiStore'
import { shapesMarked } from '../../workMark/words'

/** What the selected shapes are in a run, for the row and the commands of a mark: which of them work can leave, and what is said of the others. */

/**
 * What a shape of the open diagram is in a run, as "In a run" of its properties tells it (the Build view's
 * `runKind`, which its panel reads): 'none' also for a shape the factory does not know.
 */
export function kindInRun(id: ID): RunKind {
  const graph = factoryGraph()
  const scope = stageScope()
  const station = graph.stations.get(scope === '' ? id : `${scope}/${id}`)
  return station === undefined ? 'none' : runKind(station, graph)
}

/**
 * Says what one choice of the row did with several shapes in hand: how many it marked, and how many of the
 * selected shapes it left as they are because nothing leaves them in a run (those that take no part in one,
 * and budgets), so that none is left out unsaid. Silent with one shape in hand: the row shows what was set.
 */
export function sayMarked(marked: readonly ID[]): void {
  const selected = useUI.getState().selection.nodeIds
  if (selected.length < 2) return
  const others = selected.filter((id) => !marked.includes(id)).map(kindInRun)
  const budgets = others.filter((kind) => kind === 'budget').length
  toast(shapesMarked(marked.length, others.length - budgets, budgets), 'success')
}
