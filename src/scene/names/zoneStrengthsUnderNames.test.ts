import { describe, expect, it } from 'vitest'
import { zoneWallStrength } from '../../geometry/zoneWall'
import { mix } from '../../model/colors'
import { createDocument, createNode } from '../../model/defaults'
import type { ArchDocument, NodeStyle } from '../../model/types'
import type { SheetsUI } from '../stage/sheets/surface'
import { floorOver, standsOn, tabOver, titleAgainst } from './standsOn'

/*
 * What a name in a zone is read against where the style of the zone says a strength: the floor as it is drawn,
 * and for a title on a tab the plate as it is drawn over that floor.
 */

const GROUND = '#10263d'
const CLAY = '#b5651d'
const WASH = 0.22

/** A zone with a box in it; the zone says `words` beside its colour, its wash and a title on a tab. */
function yard(words: Partial<NodeStyle> = {}): ArchDocument {
  const doc = createDocument('Yard')
  doc.settings.background = GROUND
  const layerId = doc.layers[0].id
  doc.nodes.pen = createNode({ id: 'pen', layerId, kind: 'zone', x: 0, z: 0, size: { width: 600, depth: 400 }, style: { fill: CLAY, opacity: WASH, titleAs: 'tab', ...words } })
  doc.nodes.trough = createNode({ id: 'trough', layerId, kind: 'box', x: 20, z: 20 })
  return doc
}

const ui = (doc: ArchDocument): SheetsUI => ({ viewMode: '2d', activeLayerId: doc.layers[0].id, focusLayerIds: [], exporting: false, presenting: false, showUI: true })

/** The colours that the names of a yard are read against: under the box in the zone, and under the title of the zone on its floor and on its tab. */
function against(words: Partial<NodeStyle> = {}) {
  const doc = yard(words)
  const title = titleAgainst(doc, doc.nodes.pen, ui(doc))
  return { box: standsOn(doc, doc.nodes.trough, ui(doc)), floor: title.floor, tab: title.tab }
}

const floorAt = (strength: number) => mix(GROUND, CLAY, strength)
const tabAt = (floor: string, share: number) => mix(floor, CLAY, zoneWallStrength(WASH) * share)

describe('what a name in a zone is read against, where the zone says a strength', () => {
  it('no word: the floor at the opacity of the zone and the tab at the strength of its wall', () => {
    expect(against()).toEqual({ box: floorAt(WASH), floor: floorAt(WASH), tab: tabAt(floorAt(WASH), 1) })
  })

  it('a strength for the floor: every name in the zone is read against the floor as it is drawn, and the tab keeps its strength over it', () => {
    expect(against({ fillOpacity: 0.6 })).toEqual({ box: floorAt(0.6), floor: floorAt(0.6), tab: tabAt(floorAt(0.6), 1) })
    expect(against({ fillOpacity: 0 })).toEqual({ box: GROUND, floor: GROUND, tab: tabAt(GROUND, 1) })
  })

  it('a share for the frame: the floor does not move, and the tab is read at its share; with none the title on the tab is read against the floor', () => {
    expect(against({ strokeOpacity: 0.3 })).toEqual({ box: floorAt(WASH), floor: floorAt(WASH), tab: tabAt(floorAt(WASH), 0.3) })
    expect(against({ strokeOpacity: 0 }).tab).toBe(floorAt(WASH))
  })

  it('a share for the title moves no colour', () => {
    expect(against({ labelOpacity: 0.4 })).toEqual(against())
  })

  it('the two doors answer as the title does', () => {
    const doc = yard({ fillOpacity: 0.6, strokeOpacity: 0.3 })
    const floor = floorOver(GROUND, doc.nodes.pen, ui(doc))
    expect([floor, tabOver(floor, doc.nodes.pen, ui(doc))]).toEqual([floorAt(0.6), tabAt(floorAt(0.6), 0.3)])
  })
})
