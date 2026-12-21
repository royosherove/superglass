import { beforeEach, describe, expect, it } from 'vitest'
import { layerElevation } from '../model/layers'
import { asDrawn } from '../model/stageGaps'
import { stackOf } from '../model/testing/storeyStack'
import type { ArchDocument, ID } from '../model/types'
import type { DiveCamera } from './layerDive'
import { DIVE, fadeDistances, protectedLayers, resetDive, revealZoomTargets, setDiveFollowsCamera, setLayerCut, stepDive, unrevealedLayerIds, zoomTargets } from './layerDive'
import { stackSheet } from './stage/sheets/sheetBox'

const OPTICS = { tanHalfFov: Math.tan((35 * Math.PI) / 360), aspect: 1.5 }

/** A drawing of layers 240 apart with a box on each, so that its sheet has a size. A name with "+" stands beside the layer before it. */
const farm = (...written: string[]) =>
  stackOf(
    written,
    written.map((word) => [word.replace(/\+$/, ''), 40] as const),
  )

/** A camera that looks straight down from `distance` above a layer. */
const over = (doc: ArchDocument, layerId: ID, distance: number): DiveCamera => ({ y: layerElevation(doc, layerId) + distance, forwardY: -1, ...OPTICS })

beforeEach(() => {
  setLayerCut({ layers: [] }, null)
  resetDive()
  setDiveFollowsCamera(false)
})

describe('the fade of layers that share a storey', () => {
  it('gives the layers of a storey one pair of distances, which no layer of another storey has', () => {
    const bands = fadeDistances(farm('cellar', 'yard', 'barn+', 'shed+', 'loft', 'attic'), OPTICS)
    expect([...bands.keys()]).toEqual(['attic', 'loft', 'shed', 'barn', 'yard'])
    expect(bands.get('barn')).toEqual(bands.get('yard'))
    expect(bands.get('shed')).toEqual(bands.get('yard'))
    expect(bands.get('loft')).not.toEqual(bands.get('yard'))
    // The rank counts the storeys from the top: the third storey down needs the zoom of a third layer down.
    expect(bands.get('loft')!.start).toBeCloseTo(bands.get('attic')!.start / DIVE.rankGain, 6)
    expect(bands.get('yard')!.start).toBeCloseTo(bands.get('attic')!.start / DIVE.rankGain ** 2, 6)
  })

  it('never fades a layer of the lowest storey on the stage, with the first layer of that storey hidden too', () => {
    const doc = farm('yard', 'barn+', 'loft')
    expect([...fadeDistances(doc, OPTICS).keys()]).toEqual(['loft'])
    doc.layers[0].visible = false
    expect([...fadeDistances(doc, OPTICS).keys()]).toEqual(['loft'])
    expect(zoomTargets(doc, over(doc, 'barn', 1)).get('barn')).toBe(1)
    const under = farm('cellar', 'yard', 'barn+', 'loft')
    under.layers[0].visible = false
    expect([...fadeDistances(under, OPTICS).keys()]).toEqual(['loft'])
  })

  it('fades the layers of a storey together as the camera goes down through it', () => {
    const doc = farm('cellar', 'yard', 'barn+', 'loft')
    const band = fadeDistances(doc, OPTICS).get('yard')!
    const solid = zoomTargets(doc, over(doc, 'yard', (band.start + band.end) / 2))
    expect(solid.get('yard')).toBeGreaterThan(0)
    expect(solid.get('yard')).toBeLessThan(1)
    expect(solid.get('barn')).toBe(solid.get('yard'))
    expect(solid.get('cellar')).toBe(1)
  })
})

describe('the reveal of layers that share a storey', () => {
  it('hands over from the storey above to every layer of the storey beneath at once', () => {
    const doc = farm('cellar', 'yard', 'barn+', 'loft')
    const band = fadeDistances(doc, OPTICS).get('loft')!
    const shown = revealZoomTargets(doc, over(doc, 'loft', (band.start + band.end) / 2))
    expect(shown.get('loft')).toBe(1)
    expect(shown.get('yard')).toBeGreaterThan(0)
    expect(shown.get('yard')).toBeLessThan(1)
    expect(shown.get('barn')).toBe(shown.get('yard'))
    expect(shown.get('cellar')).toBe(0)
  })

  it('never keeps a layer of the top storey on the stage out of sight', () => {
    const doc = farm('cellar', 'loft', 'east+')
    const far = over(doc, 'loft', 60000)
    expect([...revealZoomTargets(doc, far)]).toEqual([['cellar', 0], ['loft', 1], ['east', 1]])
    stepDive(doc, far, { dive: true, reveal: true }, 10, { clean: true })
    expect(unrevealedLayerIds()).toEqual(['cellar'])
    doc.layers[2].visible = false
    expect(revealZoomTargets(doc, far).get('loft')).toBe(1)
  })
})

describe('a zoom that is aimed at a layer that shares its storey', () => {
  it('keeps every layer of that storey and of the storeys beneath', () => {
    const doc = farm('cellar', 'yard', 'barn+', 'shed+', 'loft')
    for (const aimed of ['yard', 'barn', 'shed']) expect([...protectedLayers(doc, [aimed])]).toEqual(['cellar', 'yard', 'barn', 'shed'])
    expect([...protectedLayers(doc, ['cellar'])]).toEqual(['cellar'])
    expect(protectedLayers(doc, ['cellar', 'loft']).size).toBe(5)
    expect(protectedLayers(doc, []).size).toBe(0)
    expect(protectedLayers(doc, ['gone']).size).toBe(0)
  })
})

describe('a cut at a layer that shares its storey, and the fade', () => {
  it('has that storey as the top storey on the stage, whichever of its layers the cut is at', () => {
    for (const at of ['yard', 'barn']) {
      const doc = farm('cellar', 'yard', 'barn+', 'loft')
      setLayerCut(doc, null)
      const top = fadeDistances(doc, OPTICS).get('loft')
      setLayerCut(doc, at)
      const bands = fadeDistances(doc, OPTICS)
      expect([...bands.keys()]).toEqual(['barn', 'yard'])
      expect(bands.get('yard')).toEqual(top)
      expect(bands.get('barn')).toEqual(top)
      expect([...revealZoomTargets(doc, over(doc, 'yard', 60000))]).toEqual([['cellar', 0], ['yard', 1], ['barn', 1], ['loft', 1]])
    }
  })
})

/** A sequence of numbers from 0 up to 1 that is the same in every run. */
function sequence(seed: number): () => number {
  let state = seed
  return () => {
    state = (state * 1103515245 + 12345) % 2147483648
    return state / 2147483648
  }
}

function smooth(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)))
  return t * t * (3 - 2 * t)
}

/** The rule of a list in which each layer is a storey of its own, written out: every answer goes by the place of a layer in the list. */
function byPlace(doc: ArchDocument, cutId: ID | null, camera: DiveCamera, aimed: readonly ID[]) {
  const cutAt = doc.layers.findIndex((layer) => layer.id === cutId)
  const stage = doc.layers.filter((layer, at) => layer.visible && (cutAt < 0 || at <= cutAt))
  const sheet = stackSheet(doc)
  const fill = Math.max((sheet.maxX - sheet.minX) / OPTICS.aspect, sheet.maxZ - sheet.minZ)
  const bands = new Map(
    stage
      .slice(1)
      .reverse()
      .map((layer, rank) => [
        layer.id,
        { start: fill / (2 * OPTICS.tanHalfFov * DIVE.start * DIVE.rankGain ** rank), end: fill / (2 * OPTICS.tanHalfFov * DIVE.end * DIVE.rankGain ** rank) },
      ]),
  )
  const distance = (id: ID) => {
    const height = camera.y - layerElevation(asDrawn(doc), id)
    return height <= 0 ? 0 : height / -camera.forwardY
  }
  const diving = camera.forwardY < 0 && doc.settings.layerSpacing > 0
  const fade = new Map(doc.layers.map((layer) => [layer.id, 1]))
  const shown = new Map(fade)
  if (diving) {
    for (const [id, band] of bands) fade.set(id, smooth(band.end, band.start, distance(id)))
    const down = [...stage].reverse()
    for (let at = 1; at < down.length; at++) {
      const band = bands.get(down[at - 1].id)
      if (band) shown.set(down[at].id, 1 - smooth(band.end, band.start, distance(down[at - 1].id)))
    }
  }
  const top = Math.max(-1, ...aimed.map((id) => doc.layers.findIndex((layer) => layer.id === id)))
  return JSON.stringify([[...bands], [...fade], [...shown], doc.layers.slice(0, top + 1).map((layer) => layer.id)])
}

describe('a stack in which no layer stands beside another', () => {
  it('fades and appears as before in 1,000 stacks and cameras, with layers hidden and a cut at random', () => {
    const next = sequence(8932)
    let differ = 0
    for (let round = 0; round < 1000; round++) {
      const count = 1 + Math.floor(next() * 8)
      const doc = farm(...Array.from({ length: count }, (_, at) => `l${at}`))
      doc.layers.forEach((layer) => (layer.visible = next() > 0.25))
      const cutId = next() > 0.5 ? doc.layers[Math.floor(next() * count)].id : null
      const aimed = doc.layers.filter(() => next() > 0.7).map((layer) => layer.id)
      const camera: DiveCamera = { y: next() * count * 240 + 10 ** (next() * 5), forwardY: [-1, -0.7, -0.3, 0.2][Math.floor(next() * 4)], ...OPTICS }
      setLayerCut(doc, cutId)
      const now = JSON.stringify([[...fadeDistances(doc, OPTICS)], [...zoomTargets(doc, camera)], [...revealZoomTargets(doc, camera)], [...protectedLayers(doc, aimed)]])
      if (now !== byPlace(doc, cutId, camera, aimed)) differ++
    }
    expect(differ).toBe(0)
  })
})

describe('what one frame of the fade reads of the marks', () => {
  it('walks a stack of 200 layers eight times at the most', () => {
    const doc = farm(...Array.from({ length: 200 }, (_, at) => (at % 3 === 1 ? `l${at}+` : `l${at}`)))
    let reads = 0
    doc.layers.forEach((layer) => {
      const beside = layer.beside
      Object.defineProperty(layer, 'beside', {
        get() {
          reads++
          return beside
        },
      })
    })
    const camera = over(doc, 'l199', 900)
    const on = { dive: true, reveal: true }
    stepDive(doc, camera, on, 1 / 60, { clean: true })
    reads = 0
    stepDive(doc, camera, on, 1 / 60, { zoom: 'in', pinned: new Set(['l40']), protect: new Set(['l7']) })
    // Eight walks of the list at the most, however many layers fade: the count does not grow with their square.
    expect(reads).toBeLessThanOrEqual(8 * 200)
  })
})
