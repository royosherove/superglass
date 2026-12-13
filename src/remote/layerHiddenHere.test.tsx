// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createDocument, createEdge, createLayer, createNode } from '../model/defaults'
import { halfShownEdges } from '../model/halfShown'
import { homeLoopsOf } from '../model/homeLoop'
import type { HomeLoop } from '../model/types'
import { loadSample, SAMPLES } from '../samples'
import { fadeNow } from '../scene/edges/fade'
import { useLayersAway } from '../scene/edges/layersAway'
import { connectorFlowFade, layerFlowFade } from '../scene/flow/layerFade'
import { CUT_MS, resetDive, setLayersAside as tellStage, stepDive } from '../scene/layerDive'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { setLayersAside } from './viewReach'

/**
 * A layer hidden on this screen is a look: what a loop and the marks of a run do while one is hidden, by the
 * fade that the stage gives their layers, and that every example is drawn as it was while none is.
 */

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean | undefined
}

const startUi = useUI.getState()
const startDoc = useDoc.getState()

afterEach(() => {
  useUI.setState(startUi, true)
  useDoc.setState(startDoc, true)
})

describe('while a layer is hidden here', () => {
  /** Two layers. A loop goes from `a` below to `b` on the upper layer and another from `a` to `c` beside it; `ab` is a connector. */
  function twoLayers(): void {
    const doc = createDocument('two layers')
    const low = doc.layers[0].id
    doc.layers.push(createLayer('Upper', 1, 'upper'))
    doc.nodes.a = createNode({ id: 'a', x: 0, z: 0, layerId: low })
    doc.nodes.c = createNode({ id: 'c', x: 600, z: 0, layerId: low })
    doc.nodes.b = createNode({ id: 'b', x: 300, z: 300, layerId: 'upper' })
    doc.edges.ab = createEdge({ id: 'ab', source: 'a', target: 'b' })
    useDoc.getState().setDocument(doc)
    useDoc.getState().addHomeLoop({ home: 'a', end: 'b' })
    useDoc.getState().addHomeLoop({ home: 'a', end: 'c' })
  }

  /** How strongly the stage draws a loop right now, all of it: its arch, its line on the floor, its arrowheads and what travels on it. */
  const drawnAt = (loop: HomeLoop): number => {
    const { nodes } = useDoc.getState().doc
    return fadeNow({ layers: { source: nodes[loop.home].layerId, target: nodes[loop.end].layerId }, opacity: 1 })
  }

  beforeEach(() => {
    twoLayers()
    const { doc } = useDoc.getState()
    tellStage(doc, ['upper'], 0)
    stepDive(doc, { y: 1000, forwardY: -1 }, false, 0, undefined, CUT_MS)
  })

  afterEach(() => {
    tellStage(useDoc.getState().doc, [], 0)
    resetDive()
  })

  it('a loop between a layer that stays and the hidden one is not drawn at all, as with a closed eye; a loop of the layer that stays is as it was', () => {
    const [between, beside] = homeLoopsOf(useDoc.getState().doc)
    expect(drawnAt(between)).toBe(0)
    expect(drawnAt(beside)).toBe(1)
  })

  it('a dot on a connector to the hidden layer goes out on its way there, and nothing is counted at a shape of that layer', () => {
    const { doc } = useDoc.getState()
    const dot = { from: { strength: -1, scale: -1 }, to: { strength: -1, scale: -1 } }
    connectorFlowFade(doc, 'ab', dot)
    expect(dot).toEqual({ from: { strength: 1, scale: 1 }, to: { strength: 0, scale: 0 } })
    const counter = { strength: -1, scale: -1 }
    layerFlowFade('upper', counter)
    expect(counter.strength).toBe(0)
    layerFlowFade(doc.layers[0].id, counter)
    expect(counter.strength).toBe(1)
  })
})

describe('with no layer hidden here', () => {
  let root: Root

  beforeEach(() => {
    globalThis.IS_REACT_ACT_ENVIRONMENT = true
    root = createRoot(document.createElement('div'))
  })

  afterEach(() => {
    act(() => root.unmount())
    globalThis.IS_REACT_ACT_ENVIRONMENT = undefined
  })

  it.each(SAMPLES.map((sample) => sample.id))('the example %s is drawn as it was: no layer is away and only a closed eye makes a connector fade', (id) => {
    const doc = loadSample(id)!
    let away: ReadonlySet<string> = new Set(['not asked'])
    function Probe() {
      away = useLayersAway(doc)
      return null
    }
    act(() => root.render(<Probe />))
    expect([...away]).toEqual([])
    expect(halfShownEdges(doc, (layer) => layer.visible && !away.has(layer.id))).toEqual(halfShownEdges(doc))
  })

  it.each(SAMPLES.map((sample) => sample.id))('in the example %s a hide of no layer changes neither the selection nor the layer in hand', (id) => {
    const doc = loadSample(id)!
    useDoc.getState().setDocument(doc)
    useUI.getState().select({ nodeIds: Object.keys(doc.nodes).slice(0, 2), edgeIds: Object.keys(doc.edges).slice(0, 1) })
    const { selection, activeLayerId } = useUI.getState()
    setLayersAside([])
    expect(useUI.getState().selection).toBe(selection)
    expect(useUI.getState().activeLayerId).toBe(activeLayerId)
  })
})
