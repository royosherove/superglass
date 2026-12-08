import { afterEach, beforeEach } from 'vitest'
import { readFactory } from '../../../factory/engine/graph'
import type { ID } from '../../../model/types'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import { registerInsideGraph } from '../../inside/graphDoor'
import { shapeName } from '../../wrap/words'

/*
 * What the tests of the map's folder share of the stage, each written once: a shape of the open diagram by its
 * name, and the runtime's graph, which the stage hands in while it is mounted and a test hands in itself.
 */

/** The id of the shape of the open diagram that is called `name`. */
export const idOf = (name: string): ID => Object.values(useDoc.getState().doc.nodes).find((node) => shapeName(node) === name)!.id

/** Hands in the runtime's graph of the drawing in the store, as the stage does: what the rim arrows say is read from it. */
export const handInTheGraph = (): void => registerInsideGraph(() => readFactory(useDoc.getState().doc))

/** For every test of the file that calls it: AI factory, with the runtime's graph handed in before the test and taken back after it. */
export function onTheStageOfAiFactory(): void {
  beforeEach(() => {
    useUI.setState({ appMode: 'factory' })
    handInTheGraph()
  })
  afterEach(() => registerInsideGraph(null))
}
