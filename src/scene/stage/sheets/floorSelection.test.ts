import { PerspectiveCamera } from 'three'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { reachableEdges, reachableNodes } from '../../../commands/context'
import { createDocument, createEdge, createLayer, createNode } from '../../../model/defaults'
import { layerElevation } from '../../../model/layers'
import type { ArchDocument } from '../../../model/types'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import { bridge } from '../../bridge'
import { resetDive } from '../../layerDive'
import { stackSheet } from './sheetBox'
import { stageView } from '../viewState'
import { floorsKey, followFloors, hiddenAmong } from './floorSelection'
import type { FloorEyes } from './floorSelection'
import { edgeUnderFloor } from './floorView'

/**
 * What a floor hides is not reached and not kept: a shape selected before a sheet over it became a floor is let
 * go, and the keyboard's reach (Tab, the arrow keys, "Select all") leaves out what a floor hides. Found in a
 * review: 15,968 px of a hidden shape's outline, handles and bar on the Agents floor, and Mod+A taking
 * 10 shapes nobody could see. Since then the keyboard's reach has its two conditions.
 */

/**
 * Stack bottom → top: base, mid, top, 200 apart. Two shapes on the base with a connector between them, two on
 * the middle layer with a connector between them, one on top.
 */
function sample(): ArchDocument {
  const doc = createDocument('Test')
  doc.layers = [createLayer('Base', 0, 'base'), createLayer('Mid', 1, 'mid'), createLayer('Top', 2, 'top')]
  doc.groundLayerId = 'base'
  doc.settings.layerSpacing = 200
  const put = (id: string, layerId: string, x: number) => {
    const node = createNode({ id, layerId })
    node.position = { ...node.position, x }
    doc.nodes[id] = node
  }
  put('low_a', 'base', 0)
  put('low_b', 'base', 300)
  put('mid_a', 'mid', 0)
  put('mid_b', 'mid', 300)
  put('on_top', 'top', 0)
  for (const edge of [createEdge({ id: 'e_low', source: 'low_a', target: 'low_b' }), createEdge({ id: 'e_mid', source: 'mid_a', target: 'mid_b' })]) {
    doc.edges[edge.id] = edge
  }
  return doc
}

/** Eyes that see nothing of the base layer (the camera looks from above, over a floor). */
const EYES: FloorEyes = {
  node: (_doc, node) => node.layerId === 'base',
  edge: (_doc, edge) => edge.id === 'e_low',
}

let stop: () => void = () => {}

beforeEach(() => {
  resetDive()
  stageView.flat = 0
  useDoc.getState().setDocument(sample())
  useUI.getState().clearSelection()
  useUI.setState({ focusLayerIds: [], ghostLayerIds: [], shownNodeIds: null })
  stop = followFloors(EYES)
})
afterEach(() => {
  stop()
  bridge.store = null
  stageView.flat = 1
})

const selection = () => useUI.getState().selection
const makeSolid = (id: string, solid: number | undefined) =>
  useDoc.getState().apply((d) => {
    const layer = d.layers.find((l) => l.id === id)
    if (!layer) return
    if (solid === undefined) delete layer.solid
    else layer.solid = solid
  })

describe('with no solid layer nothing is let go', () => {
  it('asks nothing of the eyes and answers nothing hidden', () => {
    const never: FloorEyes = {
      node: () => {
        throw new Error('asked')
      },
      edge: () => {
        throw new Error('asked')
      },
    }
    const doc = sample()
    expect(hiddenAmong(doc, { nodeIds: ['low_a', 'mid_a'], edgeIds: ['e_low'] }, never)).toEqual({ nodeIds: [], edgeIds: [] })
    doc.layers[1].solid = 0.9
    expect(hiddenAmong(doc, { nodeIds: ['low_a'], edgeIds: ['e_low'] }, never)).toEqual({ nodeIds: [], edgeIds: [] })
    expect(floorsKey(doc)).toBe('')
  })

  it('a selection stays whatever the document does, and so it does under a sheet that is only part of the way solid', () => {
    useUI.getState().select({ nodeIds: ['low_a', 'low_b', 'mid_a', 'on_top'], edgeIds: ['e_low'] })
    makeSolid('mid', 0.75)
    useDoc.getState().apply((d) => void (d.layers[2].name = 'Renamed'))
    expect(selection().nodeIds).toEqual(['low_a', 'low_b', 'mid_a', 'on_top'])
    expect(selection().edgeIds).toEqual(['e_low'])
  })
})

describe('a sheet becomes a floor', () => {
  it('lets go of what it hides and keeps what stands on it and over it', () => {
    useUI.getState().select({ nodeIds: ['low_a', 'mid_a', 'on_top'], edgeIds: ['e_low', 'e_mid'] })
    makeSolid('mid', 1)
    expect(selection().nodeIds).toEqual(['mid_a', 'on_top'])
    expect(selection().edgeIds).toEqual(['e_mid'])
  })

  it('lets go of one shape selected by itself too', () => {
    useUI.getState().select({ nodeIds: ['low_a'] })
    makeSolid('mid', 1)
    expect(selection().nodeIds).toEqual([])
  })

  it('does so again when a floor is shown again or the sheets are switched on, not when a layer is renamed', () => {
    makeSolid('mid', 1)
    // What is selected under a floor on purpose stays (a selection is never invisible)…
    useUI.getState().select({ nodeIds: ['low_a', 'low_b'] })
    useDoc.getState().apply((d) => void (d.layers[2].name = 'Renamed'))
    expect(selection().nodeIds).toEqual(['low_a', 'low_b'])
    // …until the floors change: hidden and shown again, the floor has come anew.
    useDoc.getState().apply((d) => void (d.layers[1].visible = false))
    expect(selection().nodeIds).toEqual(['low_a', 'low_b'])
    useDoc.getState().apply((d) => void (d.layers[1].visible = true))
    expect(selection().nodeIds).toEqual([])
    useDoc.getState().updateSettings({ showLayerPlanes: false })
    useUI.getState().select({ nodeIds: ['low_a', 'low_b'] })
    useDoc.getState().updateSettings({ showLayerPlanes: true })
    expect(selection().nodeIds).toEqual([])
  })

  it('names the floors by their place in the stack, so a reorder counts and a rename does not', () => {
    const doc = sample()
    doc.layers[1].solid = 1
    expect(floorsKey(doc)).toBe('1:mid')
    doc.layers[1].name = 'Other'
    expect(floorsKey(doc)).toBe('1:mid')
    doc.layers[2].solid = 1
    expect(floorsKey(doc)).toBe('1:mid 2:top')
    doc.layers[2].visible = false
    expect(floorsKey(doc)).toBe('1:mid')
    doc.settings.showLayerPlanes = false
    expect(floorsKey(doc)).toBe('')
  })

  it('stops when the stage goes', () => {
    stop()
    useUI.getState().select({ nodeIds: ['low_a', 'low_b'] })
    makeSolid('mid', 1)
    expect(selection().nodeIds).toEqual(['low_a', 'low_b'])
  })
})

describe('the keyboard’s reach (Tab, the arrow keys, "Select all") with the stage’s own camera', () => {
  /** A camera straight above the middle of the stack, looking down, as the stage's. */
  beforeEach(() => {
    const doc = useDoc.getState().doc
    const rect = stackSheet(doc)
    const x = (rect.minX + rect.maxX) / 2
    const z = (rect.minZ + rect.maxZ) / 2
    const camera = new PerspectiveCamera(40, 16 / 9, 1, 100000)
    camera.position.set(x, layerElevation(doc, 'top') + 3000, z)
    camera.up.set(0, 0, -1)
    camera.lookAt(x, 0, z)
    camera.updateMatrixWorld(true)
    bridge.store = { getState: () => ({ camera }) } as unknown as typeof bridge.store
  })

  const nodes = () =>
    reachableNodes()
      .map((node) => node.id)
      .sort()
  const edges = () =>
    reachableEdges()
      .map((edge) => edge.id)
      .sort()

  it('with no solid layer every shape and connector is reached, as always', () => {
    expect(nodes()).toEqual(['low_a', 'low_b', 'mid_a', 'mid_b', 'on_top'])
    expect(edges()).toEqual(['e_low', 'e_mid'])
    makeSolid('mid', 0.9)
    expect(nodes()).toEqual(['low_a', 'low_b', 'mid_a', 'mid_b', 'on_top'])
    expect(edges()).toEqual(['e_low', 'e_mid'])
  })

  it('reachableNodes leaves out the shapes a floor hides, and keeps what stands on the floor and over it', () => {
    makeSolid('mid', 1)
    expect(nodes()).toEqual(['mid_a', 'mid_b', 'on_top'])
  })

  it('reachableEdges leaves out a connector a floor hides, and keeps the one on the floor', () => {
    makeSolid('mid', 1)
    expect(edges()).toEqual(['e_mid'])
    const doc = useDoc.getState().doc
    expect(edgeUnderFloor(doc, doc.edges.e_low)).toBe(true)
    expect(edgeUnderFloor(doc, doc.edges.e_mid)).toBe(false)
  })

  it('asks the heights of the layers for the whole walk, and not once a shape, on a drawing of 20,000 shapes', () => {
    // A list of shapes that can be written in place: there every asking of the heights reads each shape's layer again.
    const doc = sample()
    doc.layers[1].solid = 1
    let reads = 0
    for (let at = 0; at < 20_000; at++) {
      const id = `more_${at}`
      doc.nodes[id] = createNode({ id, layerId: at % 2 === 0 ? 'base' : 'top' })
    }
    const { layerId } = doc.nodes.low_a
    Object.defineProperty(doc.nodes.low_a, 'layerId', { get: () => (reads++, layerId), enumerable: true })
    useDoc.setState({ doc })
    reads = 0
    expect(nodes()).toHaveLength(2 + 1 + 10_000)
    // Once a shape would be over 20,000 readings of this one shape's layer.
    expect(reads).toBeLessThan(10)
  })

  it('with the sheets switched off, in the flat view, and with the floor hidden, everything is reached again', () => {
    makeSolid('mid', 1)
    useDoc.getState().updateSettings({ showLayerPlanes: false })
    expect(nodes()).toEqual(['low_a', 'low_b', 'mid_a', 'mid_b', 'on_top'])
    expect(edges()).toEqual(['e_low', 'e_mid'])
    useDoc.getState().updateSettings({ showLayerPlanes: true })
    expect(nodes()).toEqual(['mid_a', 'mid_b', 'on_top'])
    stageView.flat = 1
    expect(nodes()).toEqual(['low_a', 'low_b', 'mid_a', 'mid_b', 'on_top'])
    expect(edges()).toEqual(['e_low', 'e_mid'])
    stageView.flat = 0
    useDoc.getState().apply((d) => void (d.layers[1].visible = false))
    expect(nodes()).toEqual(['low_a', 'low_b', 'on_top'])
    expect(edges()).toEqual(['e_low'])
  })
})
