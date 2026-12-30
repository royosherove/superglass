import { resetApp, sampleDocument } from '../../commands/defs/testkit'
import type { FakeCamera } from '../../commands/defs/testkit'
import { newSubDiagram } from '../../model/diagrams'
import { createEdge, createNode } from '../../model/defaults'
import type { ArchDocument } from '../../model/types'
import { bridge } from '../../scene/bridge'
import { whenDiagramSteady } from '../../scene/diagramTransition'
import { useUI } from '../../store/uiStore'
import { NO_TUTORIAL, useTutorial } from '../../tutorials/store'
import { NOWHERE } from '../../visited/history'
import { freshTabs, useDocTabs } from '../docTabs/store'
import { useVisited } from './store'

/**
 * For the tests of the places visited: the commands' small document (a, b and c in a row on the base layer,
 * joined a to b and b to c; m on the layer above) with ONE diagram inside, "Inside Client", which `a` and `c`
 * both open: it holds `x` (Guardrail) and `y` (Evaluator), joined x to y.
 */
export function drawingWithADiagramInside(): ArchDocument {
  const doc = sampleDocument()
  const inside = newSubDiagram('Inside Client', 'g')
  for (const node of [createNode({ id: 'x', layerId: inside.groundLayerId, x: 0, z: 0, label: 'Guardrail' }), createNode({ id: 'y', layerId: inside.groundLayerId, x: 240, z: 0, label: 'Evaluator' })]) {
    inside.nodes[node.id] = node
  }
  inside.edges.xy = createEdge({ id: 'xy', source: 'x', target: 'y' })
  doc.diagrams = { g: inside }
  doc.nodes.a.explodesTo = 'g'
  doc.nodes.c.explodesTo = 'g'
  return doc
}

/** The app as it opens on that drawing, with no place visited, no tutorial and no motion (a travel needs no clock). */
export function freshPage(): FakeCamera {
  window.matchMedia = ((query: string) => ({ matches: true, media: query })) as unknown as typeof window.matchMedia
  useTutorial.setState({ ...NO_TUTORIAL })
  const camera = resetApp(drawingWithADiagramInside())
  // One tab again: a drawing that an earlier test changed keeps its tab, and would come back from there.
  useDocTabs.setState(freshTabs())
  // A stage for the camera's rule to stand on: it asks for nothing but a frame.
  bridge.store = { getState: () => ({ invalidate: () => {} }) } as unknown as typeof bridge.store
  useVisited.setState({ visited: NOWHERE, going: false, recent: new Set() })
  return camera
}

/** One task later: when the keeper takes a visit. */
export const aTaskLater = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0))

/** The stage at rest after a travel, and the keeper's reading of it. */
export async function atRest(): Promise<void> {
  await aTaskLater()
  await whenDiagramSteady()
  await aTaskLater()
  await aTaskLater()
}

/** A person highlights shapes (and connectors) with the stage at rest, and the keeper takes the visit. */
export async function visitByHand(nodeIds: string[], edgeIds: string[] = []): Promise<void> {
  useUI.getState().select({ nodeIds, edgeIds })
  await aTaskLater()
}

/** The visited places as the tests read them: each by its items, and where the present one stands. */
export function places(): { list: string[]; at: number } {
  const { visited } = useVisited.getState()
  return { list: visited.places.map((place) => [...place.way, ...place.nodeIds, ...place.edgeIds].join('/')), at: visited.at }
}
