import { resolveEdgeFactory } from '../../../model/factory'
import type { ArchDocument, EdgeItem, ID } from '../../../model/types'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import { shapeName } from '../../wrap/words'

/*
 * What the tests of a connector's card share: a drawing on the stage in one of the two interfaces, and a
 * connector of it found by the names of the two shapes it joins.
 */

/** Puts `doc` on the stage, in AI factory unless `basic`. */
export function onStage(doc: ArchDocument, basic = false): void {
  useDoc.setState({ doc })
  useUI.setState({ appMode: basic ? 'basic' : 'factory', factoryView: 'build', presenting: false })
}

/** The connector of the drawing on the stage that leaves the shape called `from` and arrives at the one called `to`. */
export function between(from: string, to: string): EdgeItem {
  const { doc } = useDoc.getState()
  const edge = Object.values(doc.edges).find((one) => shapeName(doc.nodes[one.source.nodeId]) === from && shapeName(doc.nodes[one.target.nodeId]) === to)
  if (!edge) throw new Error(`no connector from ${from} to ${to}`)
  return edge
}

/** The first connector of the drawing on the stage that is a relation in a run. */
export function aRelation(): EdgeItem {
  const { doc } = useDoc.getState()
  return Object.values(doc.edges).find((one) => resolveEdgeFactory(doc, one).role === 'link')!
}

/** Takes the shape `id` out of the drawing on the stage: its connectors stay, with one end at nothing. */
export function takeOut(id: ID): void {
  useDoc.setState(({ doc }) => ({ doc: { ...doc, nodes: Object.fromEntries(Object.entries(doc.nodes).filter(([key]) => key !== id)) } }))
}
