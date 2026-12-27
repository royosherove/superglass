import { describe, expect, it, vi } from 'vitest'
import { createDocument, createLayer, createNode } from '../../../model/defaults'
import { layerElevation } from '../../../model/layers'
import type { ArchDocument } from '../../../model/types'
import { layerSheet } from './sheetBox'
import { ACTIVE, floorTone, INACTIVE, sheetColors, solidFill, solidity } from './palette'
import { floorAlong, floorsNow, hasFloor, hiddenByFloor, HIDES_FROM, hidingSheets, keepsOut, SHEET_DROP, shownThrough } from './solid'
import type { SheetStage } from './solid'
import { mix } from '../../../model/colors'

/** Since they were last set to nought: how often the heights of the layers were asked, and how often one layer was looked up in the list of layers. */
const asked = vi.hoisted(() => ({ heights: 0, lookups: 0 }))

vi.mock('../../../model/layerRoom', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../../model/layerRoom')>()
  const layerHeights: typeof real.layerHeights = (stack, spread) => {
    asked.heights++
    return real.layerHeights(stack, spread)
  }
  return { ...real, layerHeights }
})

vi.mock('../../../model/layers', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../../model/layers')>()
  const layerById: typeof real.layerById = (doc, id) => {
    asked.lookups++
    return real.layerById(doc, id)
  }
  return { ...real, layerById }
})

const DARK = '#0b1220'
const LIGHT = '#f3f5f9'
const TEAL = '#2fc5a0'

/** Stack bottom → top: base, mid, top, 200 apart, a shape on each. */
function sample(solid: Partial<Record<'base' | 'mid' | 'top', number>> = {}): ArchDocument {
  const doc = createDocument('Test')
  doc.layers = [createLayer('Base', 0, 'base'), createLayer('Mid', 1, 'mid'), createLayer('Top', 2, 'top')]
  doc.groundLayerId = 'base'
  doc.settings.layerSpacing = 200
  for (const layer of doc.layers) {
    const value = solid[layer.id as 'base' | 'mid' | 'top']
    if (value !== undefined) layer.solid = value
    const node = createNode({ id: `on_${layer.id}`, layerId: layer.id })
    doc.nodes[node.id] = node
  }
  return doc
}

/** The 3D view with every layer fully there. */
const STAGE: SheetStage = { flat: 0, presence: () => 1, cutAway: () => false }

describe('the wash of a sheet, from glass to a floor', () => {
  it('is to the number the sheet of today while the layer has no number, or 0', () => {
    for (const background of [DARK, LIGHT]) {
      for (const active of [false, true]) {
        for (const dimmed of [false, true]) {
          const before = sheetColors(background, TEAL, active, dimmed)
          expect(sheetColors(background, TEAL, active, dimmed, 0)).toEqual(before)
          expect(before.fill).toBe(TEAL)
          const theme = background === DARK ? 'dark' : 'light'
          expect(before.fillOpacity).toBe((active ? ACTIVE.fill[theme] : INACTIVE.fill[theme]) * (dimmed ? 0.5 : 1))
          expect(before.cover).toBe(0)
        }
      }
    }
  })

  it('is a floor at 1: the tone the glass has over the bare ground, at full strength', () => {
    for (const background of [DARK, LIGHT]) {
      const theme = background === DARK ? 'dark' : 'light'
      const floor = sheetColors(background, TEAL, false, false, 1)
      expect(floor.fillOpacity).toBe(1)
      expect(floor.cover).toBe(1)
      // Exactly what a see-through sheet paints where nothing lies under it.
      expect(floor.fill).toBe(mix(TEAL, background, 1 - INACTIVE.fill[theme]))
      expect(floorTone(background, TEAL, false)).toBe(floor.fill)
      // The active layer's floor is the stronger tone, as its wash is the stronger one.
      const active = sheetColors(background, TEAL, true, false, 1)
      expect(active.fill).toBe(mix(TEAL, background, 1 - ACTIVE.fill[theme]))
      expect(active.fill).not.toBe(floor.fill)
      expect(active.borderWidth).toBe(ACTIVE.borderWidth)
      expect(active.glow).not.toBeNull()
    }
  })

  it('lets what lies under it show by (1 - solid) of what the glass lets through, in even steps', () => {
    const wash = INACTIVE.fill.dark
    const through = [0, 0.25, 0.5, 0.75, 1].map((s) => 1 - solidFill(DARK, TEAL, wash, s).fillOpacity)
    const glass = 1 - wash
    through.forEach((share, i) => expect(share).toBeCloseTo(glass * (1 - i / 4), 10))
    // Five different pictures: each step hides the same amount more.
    for (let i = 1; i < through.length; i++) expect(through[i - 1] - through[i]).toBeCloseTo(glass / 4, 10)
  })

  it('keeps everything else of a sheet as it is: border, line of light, tab, shadows', () => {
    for (const active of [false, true]) {
      const glass = sheetColors(DARK, TEAL, active, false)
      const floor = sheetColors(DARK, TEAL, active, false, 1)
      expect({ ...floor, fill: glass.fill, fillOpacity: glass.fillOpacity, cover: 0 }).toEqual(glass)
    }
  })

  it('reads a number as the sheet does', () => {
    expect(solidity(undefined)).toBe(0)
    expect(solidity(-3)).toBe(0)
    expect(solidity(Number.NaN)).toBe(0)
    expect(solidity(0.3)).toBe(0.3)
    expect(solidity(2)).toBe(1)
  })

  it('reads it in hundredths, as the pane says it: what is called solid is a floor, and nothing else is', () => {
    // Numbers only a file or an agent can write (the sliders step by 5%).
    expect(solidity(0.333)).toBe(0.33)
    expect(solidity(0.004)).toBe(0)
    expect(solidity(0.005)).toBe(0.01)
    expect(solidity(0.9949)).toBe(0.99)
    for (const solid of [0.995, 0.996, 0.999, 0.9995, 1]) {
      expect(solidity(solid), String(solid)).toBe(1)
      // Drawn as a floor (its cover whole, no grain), and a floor for whoever asks what is hidden.
      expect(sheetColors(DARK, TEAL, false, false, solid)).toEqual(sheetColors(DARK, TEAL, false, false, 1))
      expect(hasFloor(sample({ mid: solid })), String(solid)).toBe(true)
      expect(hidingSheets(sample({ mid: solid }), STAGE), String(solid)).toEqual(['mid'])
    }
    for (const solid of [0.9949, 0.99, 0.5, 0.004]) {
      expect(hasFloor(sample({ mid: solid })), String(solid)).toBe(false)
      expect(sheetColors(DARK, TEAL, false, false, solid).cover, String(solid)).toBeLessThan(HIDES_FROM)
    }
  })
})

describe('a narrow floor over a wide layer', () => {
  /** The base holds two shapes far apart; the floor "mid" one shape at their middle: its sheet is the narrow one. */
  function narrowFloor(): ArchDocument {
    const doc = sample({ mid: 1 })
    doc.nodes.on_base.position = { x: -1500, z: 0 }
    const far = createNode({ id: 'far', layerId: 'base', x: 1500, z: 0 })
    doc.nodes[far.id] = far
    return doc
  }
  const eyeOver = (x: number) => ({ x, y: 5000, z: 0 })
  const onBase = (doc: ArchDocument, x: number) => ({ x, y: layerElevation(doc, 'base') + 10, z: 0 })

  it('hides a point under its own sheet, and the ray to it meets the floor', () => {
    const doc = narrowFloor()
    expect(layerSheet(doc, 'mid').maxX).toBeLessThan(1000)
    expect(floorAlong(doc, { origin: eyeOver(0), direction: { x: 0, y: -1, z: 0 } }, STAGE)).toBeCloseTo(5000 - layerElevation(doc, 'mid') + SHEET_DROP, 6)
    expect(shownThrough(doc, eyeOver(0), onBase(doc, 0), STAGE)).toBe(0)
    expect(hiddenByFloor(doc, eyeOver(0), onBase(doc, 0), STAGE)).toBe(true)
  })

  it('hides nothing beside its sheet: a point of the wide layer under it stands free, and the ray to it meets no floor', () => {
    const doc = narrowFloor()
    expect(layerSheet(doc, 'base').maxX).toBeGreaterThan(1400)
    expect(floorAlong(doc, { origin: eyeOver(1400), direction: { x: 0, y: -1, z: 0 } }, STAGE)).toBeNull()
    expect(shownThrough(doc, eyeOver(1400), onBase(doc, 1400), STAGE)).toBe(1)
    expect(hiddenByFloor(doc, eyeOver(1400), onBase(doc, 1400), STAGE)).toBe(false)
  })
})

describe('what a floor hides', () => {
  it('is a floor only when solid all the way, shown, drawn and fully there', () => {
    expect(hidingSheets(sample(), STAGE)).toEqual([])
    expect(hidingSheets(sample({ mid: 0.9 }), STAGE)).toEqual([])
    expect(hidingSheets(sample({ mid: 1, top: 1 }), STAGE)).toEqual(['mid', 'top'])
    const hidden = sample({ mid: 1 })
    hidden.layers[1].visible = false
    expect(hidingSheets(hidden, STAGE)).toEqual([])
    const noSheets = sample({ mid: 1 })
    noSheets.settings.showLayerPlanes = false
    expect(hidingSheets(noSheets, STAGE)).toEqual([])
    // The flat view draws no sheet; a sheet the dive has faded, or the cut has taken away, lets the eye through.
    expect(hidingSheets(sample({ mid: 1 }), { ...STAGE, flat: 1 })).toEqual([])
    expect(hidingSheets(sample({ mid: 1 }), { ...STAGE, presence: () => 0.4 })).toEqual([])
    expect(hidingSheets(sample({ mid: 1 }), { ...STAGE, cutAway: (id) => id === 'mid' })).toEqual([])
    expect(HIDES_FROM).toBeLessThan(1)
    // The quick answer: is there a sheet that could be a floor at all.
    expect(hasFloor(sample())).toBe(false)
    expect(hasFloor(sample({ mid: 0.9 }))).toBe(false)
    expect(hasFloor(sample({ mid: 1 }))).toBe(true)
    expect(hasFloor(hidden)).toBe(false)
    expect(hasFloor(noSheets)).toBe(false)
  })

  it('keeps things out of sight only while it is a floor that is fully there: solid all the way and not faded', () => {
    expect(keepsOut(1, 1)).toBe(true)
    expect(keepsOut(HIDES_FROM, HIDES_FROM)).toBe(true)
    for (const solid of [0, 0.05, 0.5, 0.95, 0.998]) expect(keepsOut(solid, 1), `solid ${solid}`).toBe(false)
    for (const showing of [0, 0.5, 0.998]) expect(keepsOut(1, showing), `showing ${showing}`).toBe(false)
  })

  it('hides from above what lies under it, and nothing on it or over it', () => {
    const doc = sample({ mid: 1 })
    const rect = layerSheet(doc, 'mid')
    const centre = { x: (rect.minX + rect.maxX) / 2, z: (rect.minZ + rect.maxZ) / 2 }
    const eye = { x: centre.x, y: 5000, z: centre.z }
    const at = (layer: string, lift = 0) => ({ x: centre.x, y: layerElevation(doc, layer) + lift, z: centre.z })
    expect(hiddenByFloor(doc, eye, at('base', 10), STAGE)).toBe(true)
    expect(hiddenByFloor(doc, eye, at('mid'), STAGE)).toBe(false)
    expect(hiddenByFloor(doc, eye, at('mid', 10), STAGE)).toBe(false)
    expect(hiddenByFloor(doc, eye, at('top', 10), STAGE)).toBe(false)
    // With no floor nothing is hidden.
    expect(hiddenByFloor(sample({ mid: 0.9 }), eye, at('base', 10), STAGE)).toBe(false)
  })

  it('says how much the sheets in between let through: all with none, nothing behind a floor, a product in between', () => {
    const centreOf = (doc: ArchDocument) => {
      const rect = layerSheet(doc, 'mid')
      return { x: (rect.minX + rect.maxX) / 2, z: (rect.minZ + rect.maxZ) / 2 }
    }
    const through = (doc: ArchDocument, layer: string, stage = STAGE) => {
      const centre = centreOf(doc)
      return shownThrough(doc, { x: centre.x, y: 5000, z: centre.z }, { x: centre.x, y: layerElevation(doc, layer) + 10, z: centre.z }, stage)
    }
    // No number anywhere: everything shows, as it always did.
    expect(through(sample(), 'base')).toBe(1)
    // One sheet at 75% over it: a quarter. Two sheets: one after the other.
    expect(through(sample({ mid: 0.75 }), 'base')).toBeCloseTo(0.25, 9)
    expect(through(sample({ mid: 0.75, top: 0.5 }), 'base')).toBeCloseTo(0.125, 9)
    // What stands on a sheet, or over it, is not under it.
    expect(through(sample({ mid: 0.75 }), 'mid')).toBe(1)
    expect(through(sample({ mid: 0.75 }), 'top')).toBe(1)
    // Behind a floor nothing, where hiddenByFloor says hidden.
    expect(through(sample({ mid: 1 }), 'base')).toBe(0)
    expect(through(sample({ mid: 0.996 }), 'base')).toBe(0)
    // A sheet that is not drawn covers nothing: hidden, sheets off, the flat view, cut away; one the dive has half faded, half.
    const hidden = sample({ mid: 1 })
    hidden.layers[1].visible = false
    expect(through(hidden, 'base')).toBe(1)
    const noSheets = sample({ mid: 1 })
    noSheets.settings.showLayerPlanes = false
    expect(through(noSheets, 'base')).toBe(1)
    expect(through(sample({ mid: 1 }), 'base', { ...STAGE, flat: 1 })).toBe(1)
    expect(through(sample({ mid: 1 }), 'base', { ...STAGE, cutAway: (id) => id === 'mid' })).toBe(1)
    expect(through(sample({ mid: 1 }), 'base', { ...STAGE, presence: () => 0.5 })).toBeCloseTo(0.5, 9)
    // Only where the sheet lies between the two: an eye far out to the side sees in under its edge.
    const doc = sample({ mid: 0.75 })
    const rect = layerSheet(doc, 'mid')
    const base = layerElevation(doc, 'base')
    const side = { x: rect.maxX + (rect.maxX - rect.minX) * 4, y: base + 220, z: (rect.minZ + rect.maxZ) / 2 }
    expect(shownThrough(doc, side, { x: rect.maxX - 1, y: base + 5, z: side.z }, STAGE)).toBe(1)
  })

  it('hides only where the sheet lies between the eye and the thing', () => {
    const doc = sample({ mid: 1 })
    const rect = layerSheet(doc, 'mid')
    const width = rect.maxX - rect.minX
    const centreZ = (rect.minZ + rect.maxZ) / 2
    const base = layerElevation(doc, 'base')
    // An eye far out to the side, looking in under the sheet: the line to the point passes outside its edge.
    const eye = { x: rect.maxX + width * 4, y: base + 220, z: centreZ }
    const nearEdge = { x: rect.maxX - 1, y: base + 5, z: centreZ }
    expect(hiddenByFloor(doc, eye, nearEdge, STAGE)).toBe(false)
    // The same eye, a point deep under the sheet: the line crosses it.
    const eyeAbove = { x: rect.maxX + 50, y: base + 2000, z: centreZ }
    const deep = { x: rect.minX + 10, y: base + 5, z: centreZ }
    expect(hiddenByFloor(doc, eyeAbove, deep, STAGE)).toBe(true)
  })

  it('says how far along a ray the first floor is', () => {
    const doc = sample({ mid: 1, top: 1 })
    const rect = layerSheet(doc, 'mid')
    const origin = { x: (rect.minX + rect.maxX) / 2, y: layerElevation(doc, 'top') + 1000, z: (rect.minZ + rect.maxZ) / 2 }
    const down = { x: 0, y: -1, z: 0 }
    expect(floorAlong(doc, { origin, direction: down }, STAGE)).toBeCloseTo(1000 + SHEET_DROP, 6)
    // From under the stack looking up, the first floor met is the lower one.
    const under = { ...origin, y: layerElevation(doc, 'base') - 100 }
    expect(floorAlong(doc, { origin: under, direction: { x: 0, y: 1, z: 0 } }, STAGE)).toBeCloseTo(100 + 200 - SHEET_DROP, 6)
    // A ray that runs along the sheets, or away from them, meets none.
    expect(floorAlong(doc, { origin, direction: { x: 1, y: 0, z: 0 } }, STAGE)).toBeNull()
    expect(floorAlong(doc, { origin, direction: { x: 0, y: 1, z: 0 } }, STAGE)).toBeNull()
    expect(floorAlong(sample(), { origin, direction: down }, STAGE)).toBeNull()
  })

  it('asks the heights of the layers once for all the sheets of a stack, and looks no layer up in the list', () => {
    const doc = createDocument('Test')
    doc.layers = Array.from({ length: 200 }, (_, at) => ({ ...createLayer(`Layer ${at}`, at, `l${at}`), solid: 1 }))
    doc.groundLayerId = 'l0'
    const eye = { x: 0, y: layerElevation(doc, 'l199') + 1000, z: 0 }
    const foot = { x: 0, y: layerElevation(doc, 'l0') + 1, z: 0 }
    const askedBy = (work: () => unknown) => {
      asked.heights = asked.lookups = 0
      work()
      return { ...asked }
    }
    expect(floorsNow(doc, STAGE)).toHaveLength(200)
    expect(askedBy(() => shownThrough(doc, eye, foot, STAGE))).toEqual({ heights: 1, lookups: 0 })
    expect(askedBy(() => floorsNow(doc, STAGE))).toEqual({ heights: 1, lookups: 0 })
  })
})
