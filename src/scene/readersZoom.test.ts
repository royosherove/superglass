import { Vector3 } from 'three'
import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { createDocument, createLayer, createNode } from '../model/defaults'
import { layerElevation } from '../model/layers'
import type { ArchDocument } from '../model/types'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { isLayerGhosted, isLayerUnrevealed, layerPresence, presenceOpacity, resetDive, setLayersAside, stepDive, zoomEffects } from './layerDive'
import { aReaderLooks } from './readersStage'
import { driveDive, forgetDive, isDiving } from './stage/rig/dive'
import type { RigCamera } from './stage/rig/RigCamera'

// The stage of a reader: the word is said once for the whole file, as the embedded viewer says it before it draws.

const OPTICS = { tanHalfFov: Math.tan((35 * Math.PI) / 360), aspect: 1.5 }
const BOTH = { dive: true, reveal: true }
/** A step this long is the whole way to what a frame asks for. */
const WHOLE = 1000

/** Three storeys (cellar, shop, loft), 300 apart, with a row of shapes about 1000 wide on each. */
function house(): ArchDocument {
  const doc = createDocument()
  doc.settings.layerSpacing = 300
  doc.layers[0].id = 'cellar'
  doc.groundLayerId = 'cellar'
  doc.layers.push(createLayer('Shop', 1, 'shop'), createLayer('Loft', 2, 'loft'))
  for (const layer of ['cellar', 'shop', 'loft']) {
    for (const x of [-500, 0, 500]) {
      const shape = createNode({ id: `${layer}_${x}`, layerId: layer, x, z: 0 })
      doc.nodes[shape.id] = shape
    }
  }
  return doc
}

/** Cameras that look straight down, from far above the loft to just above the cellar, each nearer than the last. */
const dive = (doc: ArchDocument) => [4000, 1200, 400, 120, -100, -250, -400, -580].map((over) => ({ y: layerElevation(doc, 'loft') + over, forwardY: -1, ...OPTICS }))

/** What the stage draws of each layer: how much is there, the share of its opacity, whether it is a ghost or waits. */
const drawn = (doc: ArchDocument) => doc.layers.map((layer) => [layer.id, layerPresence(layer.id), presenceOpacity(layer.id), isLayerGhosted(layer.id), isLayerUnrevealed(layer.id)])
const WHOLLY_THERE = [
  ['cellar', 1, 1, false, false],
  ['shop', 1, 1, false, false],
  ['loft', 1, 1, false, false],
]

/** The camera of a rig that looks straight down from a height, as far as the frame of the dive reads it. */
const rigCamera = (y: number): RigCamera =>
  ({ active: { position: new Vector3(0, y, 0), fov: 35, aspect: 1.5 }, forward: (into: Vector3) => into.set(0, -1, 0), invalidate: () => {} }) as unknown as RigCamera

beforeAll(aReaderLooks)

beforeEach(() => {
  setLayersAside({ layers: [] }, [])
  resetDive()
})

describe('on the stage of a reader, zooming takes no layer away', () => {
  it('neither effect runs, whatever is switched on', () => {
    expect([zoomEffects(BOTH), zoomEffects({ dive: true, reveal: false }), zoomEffects({ dive: false, reveal: true })]).toEqual(Array(3).fill({ dive: false, reveal: false }))
  })

  it('every layer is wholly there at each step of a zoom down through the stack and back out, with both effects switched on', () => {
    const doc = house()
    const steps = dive(doc)
    const seen = [
      ...steps.map((camera) => (stepDive(doc, camera, BOTH, WHOLE, { zoom: 'in', clean: camera === steps[0] }), drawn(doc))),
      ...steps.toReversed().map((camera) => (stepDive(doc, camera, BOTH, WHOLE, { zoom: 'out' }), drawn(doc))),
    ]
    expect(seen).toEqual(Array(steps.length * 2).fill(WHOLLY_THERE))
  })

  it('the same where the fade follows a camera that is put somewhere, with no zoom of a person', () => {
    const doc = house()
    expect(dive(doc).map((camera) => (stepDive(doc, camera, BOTH, WHOLE), drawn(doc)))).toEqual(Array(8).fill(WHOLLY_THERE))
  })

  it('a layer that the reader set aside is still taken off the stage, and comes back when it is set aside no more', () => {
    const doc = house()
    const [deep] = dive(doc).slice(-1)
    setLayersAside(doc, ['loft'], 0)
    stepDive(doc, deep, BOTH, WHOLE, { zoom: 'in' }, 10_000)
    expect(drawn(doc)).toEqual([...WHOLLY_THERE.slice(0, 2), ['loft', 0, 0, true, true]])
    setLayersAside(doc, [], 10_000)
    stepDive(doc, deep, BOTH, WHOLE, { zoom: 'in' }, 20_000)
    expect(drawn(doc)).toEqual(WHOLLY_THERE)
  })

  it('the frame of the rig hands on neither: nothing fades, no layer is told a ghost, and the zoom aims as with both switched off', () => {
    const doc = house()
    useDoc.setState({ doc })
    useUI.setState({ dive: true, reveal: true })
    forgetDive()
    const seen = dive(doc).map((camera) => {
      driveDive(rigCamera(camera.y), { dive: true, reveal: true, zoom: 'in', travelling: false }, 1 / 60)
      driveDive(rigCamera(camera.y), { dive: true, reveal: true, zoom: null, travelling: false }, WHOLE)
      return [drawn(doc), useUI.getState().ghostLayerIds, isDiving()]
    })
    expect(seen).toEqual(Array(8).fill([WHOLLY_THERE, [], false]))
  })
})
