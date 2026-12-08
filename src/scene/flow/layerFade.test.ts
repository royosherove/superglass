import { beforeEach, describe, expect, it } from 'vitest'
import { createLayer } from '../../model/defaults'
import type { ArchDocument } from '../../model/types'
import { docOf } from '../../sim/testkit'
import { useUI } from '../../store/uiStore'
import { fadeDistances, GHOST_OPACITY, layerPresence, presenceOpacity, resetDive, stepDive } from '../layerDive'
import { counterFade, createConnectorFade, GHOST_SCALE, GHOST_STRENGTH, OUT_OF_FOCUS_STRENGTH, packetFade, revealedAmount } from './flowFade'
import type { ConnectorFade, FlowFade } from './flowFade'
import {
  connectorFlowFade,
  createConnectorFades,
  createLayerWatch,
  layerFlowFade,
  layerPacketFade,
  unseenDwelling,
  watchLayers,
} from './layerFade'

const FULL = { strength: 1, scale: 1 }
const GONE = { strength: 0, scale: 0 }
const GHOST = { strength: GHOST_STRENGTH, scale: GHOST_SCALE }

function packetOn(outOfFocus: boolean, presence: number, opacity: number): FlowFade {
  const out = { strength: -1, scale: -1 }
  packetFade(outOfFocus, presence, opacity, out)
  return out
}

/** The opacity `scene/layerDive.ts` gives content at a presence, for a layer that is fully revealed. */
function diveOpacity(presence: number): number {
  return GHOST_OPACITY + (1 - GHOST_OPACITY) * presence
}

function counterOn(layerId: string): FlowFade {
  const out = { strength: -1, scale: -1 }
  layerFlowFade(layerId, out)
  return out
}

function packetOnLayer(layerId: string): FlowFade {
  const out = { strength: -1, scale: -1 }
  layerPacketFade(layerId, out)
  return out
}

function ofConnector(doc: ArchDocument, edgeId: string): ConnectorFade {
  const out = createConnectorFade()
  connectorFlowFade(doc, edgeId, out)
  return out
}

/** Two layers 240 apart: `lower` (the ground) with a → b, `upper` with c → d, and a connector from b up to c. */
function twoLayers(): ArchDocument {
  const doc = docOf(
    [
      { id: 'a', x: 0 },
      { id: 'b', x: 240 },
      { id: 'c', x: 0, layerId: 'upper' },
      { id: 'd', x: 240, layerId: 'upper' },
    ],
    [
      { id: 'ab', source: 'a', target: 'b' },
      { id: 'bc', source: 'b', target: 'c' },
      { id: 'cd', source: 'c', target: 'd' },
    ],
  )
  doc.layers[0].id = 'lower'
  doc.groundLayerId = 'lower'
  doc.nodes.a.layerId = 'lower'
  doc.nodes.b.layerId = 'lower'
  doc.layers.push(createLayer('Upper', 1, 'upper'))
  return doc
}

/** Puts a camera that looks straight down at `height` above the upper layer and lets the dive settle. */
function diveTo(doc: ArchDocument, height: number): void {
  stepDive(doc, { y: 240 + height, forwardY: -1 }, true, 100)
}

/**
 * The height above the upper layer at which it is part-way through its fade: 0 = just a ghost, 1 = still solid.
 * (Where a layer fades depends on how large its sheet looks, so the heights come from the dive's own figures.)
 */
function fadeHeight(doc: ArchDocument, fraction: number): number {
  const band = fadeDistances(doc).get('upper')!
  return band.end + (band.start - band.end) * fraction
}

beforeEach(() => {
  resetDive()
  useUI.setState({ focusLayerIds: [], ghostLayerIds: [] })
})

describe('packetFade', () => {
  it('draws a packet in full on a solid layer in focus', () => {
    expect(packetOn(false, 1, 1)).toEqual(FULL)
  })

  it('does not draw a packet on a layer that is out of focus', () => {
    expect(packetOn(true, 1, 1)).toEqual(GONE)
    expect(packetOn(true, 0, GHOST_OPACITY)).toEqual(GONE)
  })

  it('draws a packet on a ghosted layer as a ghost: smaller and see-through, never nothing', () => {
    const ghost = packetOn(false, 0, diveOpacity(0))
    expect(ghost.strength).toBeCloseTo(GHOST_STRENGTH)
    expect(ghost.scale).toBeCloseTo(GHOST_SCALE)
    // Plainly there: a few pixels at the 10% of the layer's shapes could not be found.
    expect(GHOST_STRENGTH).toBeGreaterThan(0.25)
    expect(GHOST_SCALE).toBeGreaterThan(0.6)
  })

  it('fades evenly between solid and ghost, without a jump or a cut-off', () => {
    let last = packetOn(false, 1, 1)
    for (let presence = 0.99; presence >= 0; presence -= 0.01) {
      const now = packetOn(false, presence, diveOpacity(presence))
      expect(now.strength).toBeGreaterThanOrEqual(GHOST_STRENGTH - 1e-9)
      expect(last.strength - now.strength).toBeGreaterThanOrEqual(0)
      expect(last.strength - now.strength).toBeLessThan(0.01)
      expect(last.scale - now.scale).toBeGreaterThanOrEqual(0)
      expect(last.scale - now.scale).toBeLessThan(0.01)
      last = now
    }
  })

  it('does not draw a packet on a layer that is not revealed, and brings it in as the layer appears', () => {
    expect(packetOn(false, 0, 0)).toEqual(GONE)
    // Half revealed and otherwise solid: presence 0.5, opacity 0.5.
    expect(revealedAmount(0.5, 0.5)).toBeCloseTo(0.5)
    expect(packetOn(false, 0.5, 0.5).strength).toBeCloseTo(0.5)
    expect(packetOn(false, 0.5, 0.5).scale).toBeCloseTo(1)
    // A ghost that is also only half revealed.
    expect(revealedAmount(0, 0.5 * GHOST_OPACITY)).toBeCloseTo(0.5)
    expect(packetOn(false, 0, 0.5 * GHOST_OPACITY).strength).toBeCloseTo(0.5 * GHOST_STRENGTH)
  })
})

describe('counterFade', () => {
  it('follows the layer: faint out of focus, fading with it, gone when it is not revealed', () => {
    const out = { strength: -1, scale: -1 }
    counterFade(false, 1, out)
    expect(out).toEqual(FULL)
    counterFade(true, 1, out)
    expect(out).toEqual({ strength: OUT_OF_FOCUS_STRENGTH, scale: 1 })
    counterFade(false, 0.4, out)
    expect(out).toEqual({ strength: 0.4, scale: 1 })
    counterFade(false, 0, out)
    expect(out.strength).toBe(0)
  })
})

describe('the flow on the layers as they are', () => {
  it('is drawn in full when nothing is in focus and nothing has faded', () => {
    const doc = twoLayers()
    expect(counterOn('lower')).toEqual(FULL)
    expect(packetOnLayer('upper')).toEqual(FULL)
    for (const id of ['ab', 'bc', 'cd']) expect(ofConnector(doc, id)).toEqual({ from: FULL, to: FULL })
  })

  it('draws no packets on a layer that is out of focus, and each end of a connector as its own layer says', () => {
    const doc = twoLayers()
    useUI.getState().setFocusLayers(['lower'])
    expect(counterOn('lower')).toEqual(FULL)
    expect(counterOn('upper')).toEqual({ strength: 0.22, scale: 1 })
    expect(ofConnector(doc, 'ab')).toEqual({ from: FULL, to: FULL })
    // From b on the layer in focus up to c on the one that is not: full where it starts, nothing where it ends.
    expect(ofConnector(doc, 'bc')).toEqual({ from: FULL, to: GONE })
    expect(ofConnector(doc, 'cd')).toEqual({ from: GONE, to: GONE })
    useUI.getState().setFocusLayers(['upper'])
    expect(ofConnector(doc, 'ab')).toEqual({ from: GONE, to: GONE })
    expect(ofConnector(doc, 'bc')).toEqual({ from: GONE, to: FULL })
    expect(ofConnector(doc, 'cd')).toEqual({ from: FULL, to: FULL })
    // Both layers in focus: nothing is out of it.
    useUI.getState().toggleFocusLayer('lower')
    for (const id of ['ab', 'bc', 'cd']) expect(ofConnector(doc, id)).toEqual({ from: FULL, to: FULL })
  })

  it('turns the packets of a layer the camera dives through into ghosts, and keeps them', () => {
    const doc = twoLayers()
    diveTo(doc, fadeHeight(doc, 0.7))
    const presence = layerPresence('upper')
    expect(presence).toBeGreaterThan(0.6)
    expect(presence).toBeLessThan(1)
    expect(layerPresence('lower')).toBe(1)
    const fading = packetOnLayer('upper')
    expect(fading.strength).toBeGreaterThan(GHOST_STRENGTH)
    expect(fading.strength).toBeLessThan(1)
    expect(counterOn('upper').strength).toBeCloseTo(presenceOpacity('upper'))
    expect(ofConnector(doc, 'cd')).toEqual({ from: fading, to: fading })
    // Between the two layers: solid on the layer underneath, fading where it reaches the one above.
    expect(ofConnector(doc, 'bc')).toEqual({ from: FULL, to: fading })
    expect(ofConnector(doc, 'ab')).toEqual({ from: FULL, to: FULL })

    // All the way through: the upper layer is a ghost, and so are its packets. They are not gone.
    diveTo(doc, 0)
    expect(layerPresence('upper')).toBe(0)
    expect(ofConnector(doc, 'cd').from.strength).toBeCloseTo(GHOST.strength)
    expect(ofConnector(doc, 'cd').to.scale).toBeCloseTo(GHOST.scale)
    expect(ofConnector(doc, 'bc').from).toEqual(FULL)
    expect(ofConnector(doc, 'bc').to.strength).toBeCloseTo(GHOST.strength)
    // Back out again and the flow is back in full.
    diveTo(doc, fadeHeight(doc, 1) * 3)
    expect(ofConnector(doc, 'cd')).toEqual({ from: FULL, to: FULL })
  })

  it('does not draw packets on a layer that has not been revealed', () => {
    const doc = twoLayers()
    // Reveal on, seen from far above: only the top layer is there.
    stepDive(doc, { y: 240 + fadeHeight(doc, 1) * 3, forwardY: -1 }, { dive: false, reveal: true }, 100)
    expect(presenceOpacity('lower')).toBe(0)
    expect(packetOnLayer('lower')).toEqual(GONE)
    expect(packetOnLayer('upper')).toEqual(FULL)
    expect(ofConnector(doc, 'ab')).toEqual({ from: GONE, to: GONE })
    expect(ofConnector(doc, 'bc')).toEqual({ from: GONE, to: FULL })
    expect(ofConnector(doc, 'cd')).toEqual({ from: FULL, to: FULL })
  })

  it('has nothing to draw for a connector the document does not have', () => {
    const doc = twoLayers()
    expect(ofConnector(doc, 'nope')).toEqual({ from: GONE, to: GONE })
    delete doc.nodes.c
    expect(ofConnector(doc, 'bc')).toEqual({ from: GONE, to: GONE })
  })
})

describe('packets dwelling in shapes', () => {
  // Two packets in a (lower layer), three in c and one in d (upper layer).
  const held = new Map([
    ['a', 2],
    ['c', 3],
    ['d', 1],
  ])

  it('are all in view while every layer is', () => {
    expect(unseenDwelling(twoLayers(), held)).toBe(0)
  })

  it('are out of view in a shape on a layer that is out of focus, like the packets on its connectors', () => {
    const doc = twoLayers()
    useUI.getState().setFocusLayers(['lower'])
    expect(unseenDwelling(doc, held)).toBe(4)
    useUI.getState().setFocusLayers(['upper'])
    expect(unseenDwelling(doc, held)).toBe(2)
    useUI.getState().toggleFocusLayer('lower')
    expect(unseenDwelling(doc, held)).toBe(0)
  })

  it('are out of view in a shape on a layer that has not been revealed', () => {
    const doc = twoLayers()
    stepDive(doc, { y: 240 + fadeHeight(doc, 1) * 3, forwardY: -1 }, { dive: false, reveal: true }, 100)
    expect(unseenDwelling(doc, held)).toBe(2)
  })

  it('stay in view on a layer that is a ghost: a ghost is drawn, and so is its flow', () => {
    const doc = twoLayers()
    diveTo(doc, 0)
    expect(layerPresence('upper')).toBe(0)
    expect(unseenDwelling(doc, held)).toBe(0)
  })

  it('count nothing for a shape the document does not have, or when no shape holds any', () => {
    const doc = twoLayers()
    useUI.getState().setFocusLayers(['lower'])
    expect(unseenDwelling(doc, new Map([['nope', 5]]))).toBe(0)
    expect(unseenDwelling(doc, new Map())).toBe(0)
  })
})

describe('createConnectorFades', () => {
  it('works a connector out once per frame and afresh in the next', () => {
    const doc = twoLayers()
    const fades = createConnectorFades()
    const read = (edgeId: string): ConnectorFade => {
      const out = createConnectorFade()
      fades.read(edgeId, out)
      return out
    }
    fades.begin(doc)
    expect(read('cd')).toEqual({ from: FULL, to: FULL })
    useUI.getState().setFocusLayers(['lower'])
    // Still the answer of this frame…
    expect(read('cd')).toEqual({ from: FULL, to: FULL })
    expect(read('bc')).toEqual({ from: FULL, to: GONE })
    expect(read('ab')).toEqual({ from: FULL, to: FULL })
    // …until the next one begins.
    fades.begin(doc)
    expect(read('cd')).toEqual({ from: GONE, to: GONE })
    expect(read('cd')).toEqual({ from: GONE, to: GONE })
    expect(read('bc')).toEqual({ from: FULL, to: GONE })
  })
})

describe('watchLayers', () => {
  it('reports a change of focus or of presence once, and whether the whole flow is drawn in full', () => {
    const doc = twoLayers()
    const watch = createLayerWatch()
    expect(watchLayers(doc, watch)).toBe(true)
    expect(watch.plain).toBe(true)
    expect(watchLayers(doc, watch)).toBe(false)

    useUI.getState().setFocusLayers(['upper'])
    expect(watchLayers(doc, watch)).toBe(true)
    expect(watch.plain).toBe(false)
    expect(watchLayers(doc, watch)).toBe(false)
    useUI.getState().setFocusLayers([])
    expect(watchLayers(doc, watch)).toBe(true)
    expect(watch.plain).toBe(true)

    // A dive eases over several frames: every one of them is a change, until it has settled.
    const camera = { y: 240 + fadeHeight(doc, 0.2), forwardY: -1 }
    let frames = 0
    while (stepDive(doc, camera, true, 1 / 60)) {
      expect(watchLayers(doc, watch)).toBe(true)
      expect(watch.plain).toBe(false)
      frames++
    }
    expect(frames).toBeGreaterThan(10)
    expect(watchLayers(doc, watch)).toBe(true)
    expect(watchLayers(doc, watch)).toBe(false)
    expect(watch.plain).toBe(false)
  })

  it('notices layers coming and going', () => {
    const doc = twoLayers()
    const watch = createLayerWatch()
    watchLayers(doc, watch)
    const fewer = { ...doc, layers: doc.layers.slice(0, 1) }
    expect(watchLayers(fewer, watch)).toBe(true)
    expect(watch.states).toHaveLength(1)
    expect(watchLayers(fewer, watch)).toBe(false)
  })
})
