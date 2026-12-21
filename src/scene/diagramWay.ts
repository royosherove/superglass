import { holdForWalk } from '../commands/registry'
import type { ID } from '../model/types'
import { useDoc } from '../store/docStore'
import { openWay } from '../visited/standing'
import { closeTo, openDiagramOf } from './diagramTransition'

/**
 * Puts the diagram at the end of a way of shapes on the stage: out of what is open as far as the two ways
 * differ, in one move, then in through each shape of the way that is left, the last of them in the view it was
 * last left in (`asLeft`: a place gone back to is found as it was left). No diagram is made for a shape that
 * has none. `mayMove` is asked before each move, out and in: at a no the stage stays where it has come to.
 * From before the first move until the last has ended, the rests between two moves too, the keys and the
 * clipboard are held as one move holds them (`holdForWalk`): nothing typed or pasted on the way lands on a
 * diagram that the stage only passes. False where a step could not be taken: `mayMove` said no, another hand's
 * travel has the stage, or a shape of the way no longer opens a diagram.
 */
export async function showWay(way: readonly ID[], mayMove: () => boolean = () => true): Promise<boolean> {
  const letGo = holdForWalk()
  try {
    const have = openWay(useDoc.getState().doc)
    let shared = 0
    while (shared < way.length && shared < have.length && way[shared] === have[shared]) shared++
    if (shared < have.length && !(mayMove() && (await closeTo(shared)))) return false
    const rest = way.slice(shared)
    for (const [at, nodeId] of rest.entries()) {
      if (!(mayMove() && (await openDiagramOf(nodeId, { create: false, asLeft: at === rest.length - 1 })))) return false
    }
    return true
  } finally {
    letGo()
  }
}
