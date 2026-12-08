import { ui } from '../../commands/defs/testkit'
import { splitDefs } from '../../commands/meta'
import { registerCommands } from '../../commands/registry'
import { readFactory } from '../../factory/engine/graph'
import { trailOf } from '../../model/diagrams'
import type { ArchDocument } from '../../model/types'
import { openDiagramOf } from '../../scene/diagramTransition'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { visitedCommands } from '../visited/commands'
import { press } from '../visited/go'
import { atRest, freshPage } from '../visited/testkit'
import { registerInsideGraph } from './graphDoor'

/**
 * For the tests of the way out of a diagram inside a shape. The drawing is the visited places' own
 * (`drawingWithADiagramInside`): Client (a), Route (b) and Store (c) in a row, a to b and b to c; Client and
 * Store both open "Inside Client", which holds Guardrail (x) and Evaluator (y), x to y. Through Store the way
 * IN is `bc` ("from Route"); through Client the way OUT is `ab` ("to Route"). Route is the shape outside of both.
 */

export const IN = { edgeId: 'bc', end: 'target' } as const
export const OUT = { edgeId: 'ab', end: 'source' } as const

export const doc = (): ArchDocument => useDoc.getState().doc
export const selected = (): string[] => [...ui().selection.nodeIds, ...ui().selection.edgeIds]
/** The shapes gone through to the open diagram. */
export const way = (): string[] => trailOf(doc()).map((frame) => frame.viaNodeId)

/** The app as it opens on that drawing in AI factory, the runtime's graph in hand and "Go back" among the commands. */
export function insidePage(): void {
  freshPage()
  useUI.setState({ appMode: 'factory', presenting: false, exporting: false, toasts: [] })
  registerCommands(splitDefs(visitedCommands()))
  registerInsideGraph(() => readFactory(doc()))
}

/** A person goes into the diagram inside a shape; what the stage selected on the way is put down. */
export async function goIn(through: string): Promise<void> {
  await openDiagramOf(through, { create: false })
  await atRest()
  useUI.getState().clearSelection()
}

/** One press of "Go back", and the stage at rest after it. */
export async function goBack(): Promise<void> {
  press('back')
  await atRest()
}
