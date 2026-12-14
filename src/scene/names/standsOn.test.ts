import { describe, expect, it } from 'vitest'
import { mix } from '../../model/colors'
import { createDocument, createNode } from '../../model/defaults'
import type { ArchDocument, NodeItem } from '../../model/types'
import { floorTone } from '../stage/sheets/palette'
import type { SheetsUI } from '../stage/sheets/surface'
import { readAgainst } from './nameRules'
import { floorOver, standsOn, titleAgainst } from './standsOn'

/*
 * What the title of a zone is read against, by figures. Outside its zone: the ground of the drawing, in every
 * view. At its places in the zone: the floor of its zone over the ground, over the sheet of its layer in the 3D
 * view and over the floor of every zone round it.
 */

const GROUND = '#0f2440'
const TINT = '#5b8cff'
const GREY = '#8a94a6'
const TEAL = '#2fc5a0'

/** A zone in a zone in a zone with a box in it, a zone beside them, and a zone on the layer above. */
function drawing(): ArchDocument {
  const doc = createDocument('t')
  doc.settings.background = GROUND
  doc.settings.showLayerPlanes = true
  const layerId = doc.layers[0].id
  doc.layers[0].color = TINT
  doc.layers.push({ ...doc.layers[0], id: 'upper', name: 'Upper', color: TEAL })
  const zone = (id: string, width: number, fill: string, opacity: number, more: Partial<NodeItem> = {}): NodeItem => {
    const node = createNode({ id, layerId, kind: 'zone', x: 0, z: 0, size: { width, depth: width / 2 } })
    return { ...node, ...more, style: { ...node.style, fill, opacity } }
  }
  for (const node of [
    zone('outer', 900, GREY, 0.16),
    zone('middle', 600, TEAL, 0.3),
    zone('inner', 300, GREY, 0.16),
    zone('alone', 300, GREY, 0.16, { position: { x: 2000, z: 0 } }),
    zone('above', 300, GREY, 0.16, { layerId: 'upper' }),
    createNode({ id: 'box', layerId, kind: 'box', x: 10, z: 10 }),
  ]) {
    doc.nodes[node.id] = node
  }
  return doc
}

const doc = drawing()
const hand = doc.layers[0].id
const flat: SheetsUI = { viewMode: '2d', activeLayerId: hand, focusLayerIds: [], exporting: false, presenting: false, showUI: true }
const spatial: SheetsUI = { ...flat, viewMode: '3d' }
/** The 3D view of a drawing with its lower layer in hand. */
const in3d = (of: ArchDocument): SheetsUI => ({ ...spatial, activeLayerId: of.layers[0].id })
/** The same drawing with something of it turned. */
const turned = (turn: (doc: ArchDocument) => void): ArchDocument => {
  const other = drawing()
  turn(other)
  return other
}

describe('what the title of a zone is read against', () => {
  it('on the bare ground in the flat view: the ground outside the zone, and in it the ground washed with the fill of the zone at its opacity', () => {
    expect(titleAgainst(doc, doc.nodes.alone, flat)).toEqual({ rim: GROUND, floor: mix(GROUND, GREY, 0.16) })
    expect(titleAgainst(doc, doc.nodes.alone, flat).floor).toBe('#233650')
  })

  it('in the 3D view on the sheet in hand: the ground outside the zone, and in it the floor of the zone over the wash of that sheet', () => {
    expect(titleAgainst(doc, doc.nodes.alone, spatial)).toEqual({ rim: GROUND, floor: '#324b77' })
    expect(mix(mix(GROUND, TINT, 0.24), GREY, 0.16)).toBe('#324b77')
  })

  it('on a see-through sheet that is not in hand: the ground outside the zone, and in it the floor over its fainter wash', () => {
    const sheet = mix(GROUND, TINT, 0.07)
    expect(titleAgainst(doc, doc.nodes.alone, { ...spatial, activeLayerId: 'upper' })).toEqual({ rim: GROUND, floor: mix(sheet, GREY, 0.16) })
  })

  it('in a picture, a clip and on a presented stage no sheet is the one in hand: the floor lies over the fainter wash', () => {
    const floor = mix(mix(GROUND, TINT, 0.07), GREY, 0.16)
    expect(titleAgainst(doc, doc.nodes.alone, { ...spatial, exporting: true })).toEqual({ rim: GROUND, floor })
    expect(titleAgainst(doc, doc.nodes.alone, { ...spatial, presenting: true })).toEqual({ rim: GROUND, floor })
  })

  it('on a solid sheet: the ground outside the zone, and in it the floor over the tone of that sheet, with nothing of the ground under it', () => {
    const solid = turned((d) => void (d.layers[0].solid = 1))
    const sheet = floorTone(GROUND, TINT, true)
    expect(titleAgainst(solid, solid.nodes.alone, in3d(solid))).toEqual({ rim: GROUND, floor: mix(sheet, GREY, 0.16) })
  })

  it('on a sheet that is outline only, with the sheets hidden and on a hidden layer: as on the bare ground', () => {
    const bare = titleAgainst(doc, doc.nodes.alone, flat)
    const outline = turned((d) => void (d.layers[0].outlineOnly = true))
    const hidden = turned((d) => void (d.settings.showLayerPlanes = false))
    const off = turned((d) => void (d.layers[0].visible = false))
    expect(titleAgainst(outline, outline.nodes.alone, in3d(outline))).toEqual(bare)
    expect(titleAgainst(hidden, hidden.nodes.alone, in3d(hidden))).toEqual(bare)
    expect(titleAgainst(off, off.nodes.alone, in3d(off))).toEqual(bare)
  })

  it('on a layer out of focus: the ground outside the zone, and in it the floor as faint as the body of the zone is drawn, over half the wash of its sheet', () => {
    const away: SheetsUI = { ...spatial, focusLayerIds: ['upper'] }
    const sheet = mix(GROUND, TINT, 0.12)
    expect(titleAgainst(doc, doc.nodes.alone, away)).toEqual({ rim: GROUND, floor: mix(sheet, GREY, 0.16 * 0.22) })
    // The layer in focus keeps its strength.
    expect(titleAgainst(doc, doc.nodes.above, away)).toEqual({ rim: GROUND, floor: mix(mix(GROUND, TEAL, 0.07), GREY, 0.16) })
  })

  it('in another zone: the ground outside its zone, and in it its floor over the floor of the zone around it, in the flat view and on a sheet', () => {
    const outer = mix(GROUND, GREY, 0.16)
    expect(titleAgainst(doc, doc.nodes.middle, flat)).toEqual({ rim: GROUND, floor: mix(outer, TEAL, 0.3) })
    const onSheet = mix('#213d6e', GREY, 0.16)
    expect(titleAgainst(doc, doc.nodes.middle, spatial)).toEqual({ rim: GROUND, floor: mix(onSheet, TEAL, 0.3) })
  })

  it('in a zone in a zone: the ground outside its zone, and in it its floor over the floors of both, the outermost laid first', () => {
    const laid = mix(mix(GROUND, GREY, 0.16), TEAL, 0.3)
    expect(titleAgainst(doc, doc.nodes.inner, flat)).toEqual({ rim: GROUND, floor: mix(laid, GREY, 0.16) })
    // The other order gives another colour: the order is the stage's.
    expect(laid).not.toBe(mix(mix(GROUND, TEAL, 0.3), GREY, 0.16))
    const onSheet = mix(mix('#213d6e', GREY, 0.16), TEAL, 0.3)
    expect(titleAgainst(doc, doc.nodes.inner, spatial)).toEqual({ rim: GROUND, floor: mix(onSheet, GREY, 0.16) })
  })

  it('a title that stands outside its zone is read against the ground, also in the 3D view with a sheet shown and inside another zone', () => {
    const solid = turned((d) => void (d.layers[0].solid = 1))
    for (const place of ['above', 'south-west'] as const) {
      expect(readAgainst(titleAgainst(doc, doc.nodes.alone, flat), place)).toBe(GROUND)
      expect(readAgainst(titleAgainst(doc, doc.nodes.alone, spatial), place)).toBe(GROUND)
      expect(readAgainst(titleAgainst(doc, doc.nodes.middle, flat), place)).toBe(GROUND)
      expect(readAgainst(titleAgainst(doc, doc.nodes.middle, spatial), place)).toBe(GROUND)
      expect(readAgainst(titleAgainst(doc, doc.nodes.inner, spatial), place)).toBe(GROUND)
      expect(readAgainst(titleAgainst(solid, solid.nodes.inner, in3d(solid)), place)).toBe(GROUND)
    }
    // The same titles at their places in the zone: the floor, which is another colour there.
    for (const place of ['corner', 'north-east'] as const) {
      expect(readAgainst(titleAgainst(doc, doc.nodes.alone, spatial), place)).toBe('#324b77')
      expect(readAgainst(titleAgainst(doc, doc.nodes.middle, spatial), place)).toBe(mix(mix('#213d6e', GREY, 0.16), TEAL, 0.3))
      expect(readAgainst(titleAgainst(doc, doc.nodes.middle, spatial), place)).not.toBe(GROUND)
    }
  })

  it('a zone that is an outline alone adds nothing: to the floor of its own title, and to the floor of a title in it', () => {
    const outlines = turned((d) => {
      d.nodes.alone = { ...d.nodes.alone, style: { ...d.nodes.alone.style, opacity: 0 } }
      d.nodes.outer = { ...d.nodes.outer, style: { ...d.nodes.outer.style, opacity: 0 } }
    })
    expect(titleAgainst(outlines, outlines.nodes.alone, in3d(outlines))).toEqual({ rim: GROUND, floor: '#213d6e' })
    expect(titleAgainst(outlines, outlines.nodes.middle, flat)).toEqual({ rim: GROUND, floor: mix(GROUND, TEAL, 0.3) })
  })

  it('is the same colour over drawings in which nothing turned and another in the drawing of a turn: a title is painted once for it', () => {
    let painted = 0
    let rim = ''
    /** One drawing, as the names walk it: a name is painted anew where the colour of its rim is another. */
    const draw = (ui: SheetsUI): void => {
      const next = readAgainst(titleAgainst(doc, doc.nodes.alone, ui), 'corner')
      if (next !== rim) painted++
      rim = next
    }
    for (const ui of [spatial, spatial, { ...spatial }, { ...spatial, activeLayerId: 'upper' }, { ...spatial, activeLayerId: 'upper' }, flat, flat]) draw(ui)
    expect(painted).toBe(3)
  })
})

describe('what a shape of any kind stands on', () => {
  it('is the ground, the sheet of its layer in 3D and the floor of every zone it stands in', () => {
    const floors = (under: string): string => mix(mix(mix(under, GREY, 0.16), TEAL, 0.3), GREY, 0.16)
    expect(standsOn(doc, doc.nodes.box, flat)).toBe(floors(GROUND))
    expect(standsOn(doc, doc.nodes.box, spatial)).toBe(floors('#213d6e'))
    expect(standsOn(doc, doc.nodes.outer, flat)).toBe(GROUND)
  })

  it('the floor of a zone is its fill over what lies under it, at the opacity of the zone', () => {
    expect(floorOver(GROUND, doc.nodes.alone, flat)).toBe('#233650')
    expect(floorOver('#213d6e', doc.nodes.alone, flat)).toBe('#324b77')
  })
})
