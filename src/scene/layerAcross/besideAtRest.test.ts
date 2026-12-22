import { afterEach, describe, expect, it, vi } from 'vitest'
import { pressPhase } from '../../commands/phaseShownTestkit'
import { seeded } from '../../geometry/testing/sankeysByHand'
import { createDocument, createLayer, createNode } from '../../model/defaults'
import { layerTaking } from '../../model/layerAcross'
import { keepSheetBox, sheetBoxKept, sheetShapeOf } from '../../model/layerSheet'
import { FIXTURE_PHASES, phasesFixture } from '../../model/phasesFixture'
import { onSheet, sheetOutline, sheetPlaces } from '../../model/sheetPlace'
import type { SheetReach } from '../../model/sheetPlace'
import { keepBeside } from '../../model/storey'
import type { ArchDocument, ID, Layer, Vec2 } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { isNodeShown } from '../../store/selectors'
import { useUI } from '../../store/uiStore'
import { movesFromPhaseOn } from '../handles/laterShape'
import { createMoveGesture } from '../interaction/gestures/move'
import { HELD_DRAWINGS, openHeld } from '../interaction/heldBackTestkit'
import type { Mods, PointerSample } from '../interaction/pointer'
import { moveSet } from '../interaction/zones'
import { fitSheetsToOwnShapes, sheetsFitOwnShapes } from '../stage/sheets/sheetFit'
import { acrossFrom } from './across'
import { besideTakes } from './besideAtRest'

/**
 * What the bar is told of a selection at rest, held against drawings made as a person makes them and against the
 * drag itself. The stage is a stand-in camera that looks straight down with one pixel per unit: a pointer at
 * client (x, y) is over the place (x, z = y).
 */
vi.mock('../bridge', () => ({
  bridge: { camera: null, root: null, store: null, pointer: { clientX: 0, clientY: 0, overStage: false } },
  pointerRay: (x: number, y: number) => ({ origin: { x, y: 5000, z: y }, direction: { x: 0, y: -1, z: 0 } }),
  screenToPlane: (x: number, y: number, planeY: number) => ({ x, y: planeY, z: y }),
  worldToScreen: (p: { x: number; z: number }) => ({ x: p.x, y: p.z, behind: false }),
  invalidate: () => {},
}))
vi.mock('../interaction/stage', () => ({ stageOrigin: () => ({ left: 0, top: 0 }), isOverStage: () => true }))

const doc = () => useDoc.getState().doc
const layerOf = (id: ID): ID => doc().nodes[id].layerId
const change = (recipe: (draft: ArchDocument) => void): void => useDoc.getState().apply(recipe)
const layerIn = (draft: ArchDocument, id: ID): Layer => draft.layers.find((layer) => layer.id === id)!

/** Puts a drawing on the stage in the 3D view with nothing selected, no phase in hand and every layer in focus. */
function open(made: ArchDocument): void {
  useDoc.getState().setDocument(made)
  useUI.setState({ viewMode: '3d', tool: 'select', selection: { nodeIds: [], edgeIds: [] }, activeLayerId: made.groundLayerId, focusLayerIds: [], ghostLayerIds: [], gesture: null, toasts: [] })
  useUI.getState().showOnly(null)
  pressPhase(null)
}

afterEach(() => {
  fitSheetsToOwnShapes(true)
  useUI.getState().showOnly(null)
  pressPhase(null)
})

/**
 * "Dock" with "Loft" over it. On "Dock": a bay (a zone) with a crate and a pallet in it, a scale, two hooks that
 * are one group, and a hoist and a winch to the right of them all.
 */
function yard(): ArchDocument {
  const made = createDocument('test')
  made.id = 'yard'
  made.settings.snapToGrid = false
  const [dock] = made.layers
  dock.id = made.groundLayerId = 'dock'
  dock.name = 'Dock'
  made.layers.push(createLayer('Loft', 1, 'loft'))
  made.nodes.bay = createNode({ id: 'bay', kind: 'zone', layerId: 'dock', x: -300, z: 0, size: { width: 400, depth: 300 } })
  for (const [id, layerId, x, z] of [
    ['crate', 'dock', -400, 0],
    ['pallet', 'dock', -200, 0],
    ['scale', 'dock', -300, -230],
    ['hook1', 'dock', -450, 230],
    ['hook2', 'dock', -150, 230],
    ['hoist', 'dock', 500, 0],
    ['winch', 'dock', 650, 120],
    ['lamp', 'loft', 0, 0],
  ] as const) {
    made.nodes[id] = createNode({ id, layerId, x, z })
  }
  made.nodes.hook1.groupId = made.nodes.hook2.groupId = 'hooks'
  return made
}

/** The yard on the stage after Split layer has taken the hoist and the winch to a layer of their own beside "Dock": the id of that layer. */
function splitYard(): ID {
  open(yard())
  return useDoc.getState().splitLayer('dock', ['hoist', 'winch'])!
}

const PLAIN: Mods = { shift: false, alt: false, mod: false }

/** A hold of a shape by its middle, carried until its middle is over `place`; called off afterwards, so that the drawing is as before. */
function heldOver<T>(id: ID, place: Vec2, read: () => T): T {
  const at = doc().nodes[id].position
  const pointer = (to: Vec2): PointerSample => ({ clientX: to.x, clientY: to.z, mods: PLAIN })
  const gesture = createMoveGesture({ ...pointer(at), pointerId: 1, pointerType: 'mouse' }, id, null)
  gesture.move(pointer(place))
  const seen = read()
  gesture.cancel()
  return seen
}

describe('a selection at rest whose drag could take it to the layer beside', () => {
  it.each([
    ['one plain shape', ['scale']],
    ['a zone, with what stands in it', ['bay']],
    ['three shapes of one layer', ['crate', 'pallet', 'scale']],
    ['a whole group', ['hook1', 'hook2']],
  ])('%s after Split layer', (_what, picked) => {
    splitYard()
    expect(besideTakes(doc(), picked)).toBe(true)
  })

  it('a shape of the layer that Split layer made, towards the layer it came from', () => {
    splitYard()
    expect(besideTakes(doc(), ['hoist'])).toBe(true)
  })

  it('not before the layer is split: its floor has one layer', () => {
    open(yard())
    expect(besideTakes(doc(), ['scale'])).toBe(false)
  })
})

describe('a selection at rest that is never told of the layer beside', () => {
  const NEVER: Array<[string, readonly ID[], (mate: ID) => void]> = [
    ['in the flat view', ['scale'], () => useUI.setState({ viewMode: '2d' })],
    ['with the sheets switched off', ['scale'], () => change((draft) => void (draft.settings.showLayerPlanes = false))],
    ['on a floor of one layer', ['lamp'], () => {}],
    ['where the only layer beside is locked', ['scale'], (mate) => change((draft) => void (layerIn(draft, mate).locked = true))],
    ['where the only layer beside is hidden', ['scale'], (mate) => change((draft) => void (layerIn(draft, mate).visible = false))],
    ['where the layer beside is a ghost of the dive', ['scale'], (mate) => useUI.setState({ ghostLayerIds: [mate] })],
    ['one shape of a group without the rest of it', ['hook1'], () => {}],
    ['a zone with one shape of a group in it', ['bay'], () => change((draft) => void (draft.nodes.crate.groupId = draft.nodes.scale.groupId = 'pair'))],
    ['shapes that stand on more than one layer, the first on a floor of two', ['scale', 'lamp'], () => {}],
    ['shapes that stand on more than one layer, the first on a floor of one', ['lamp', 'scale'], () => {}],
    ['shapes of both layers of the floor', ['scale', 'hoist'], () => {}],
    ['a shape that is locked', ['scale'], () => change((draft) => void (draft.nodes.scale.locked = true))],
    ['a shape on a layer that is locked', ['scale'], () => change((draft) => void (layerIn(draft, 'dock').locked = true))],
    ['a shape on a layer that is hidden', ['scale'], () => change((draft) => void (layerIn(draft, 'dock').visible = false))],
    ['a shape that show only took off the stage', ['scale'], () => useUI.getState().showOnly(['crate'])],
    [
      'where a sheet fits the whole drawing and the layer keeps no box of its own',
      ['scale'],
      () => {
        change((draft) => keepSheetBox(layerIn(draft, 'dock'), null))
        fitSheetsToOwnShapes(false)
      },
    ],
  ]

  it.each(NEVER)('%s', (_where, picked, arrange) => {
    const mate = splitYard()
    arrange(mate)
    expect(besideTakes(doc(), picked)).toBe(false)
  })

  it('the layer that keeps no box is told where each sheet fits its own shapes, and one that keeps a box where a sheet fits the whole drawing', () => {
    splitYard()
    change((draft) => keepSheetBox(layerIn(draft, 'dock'), null))
    expect(besideTakes(doc(), ['scale'])).toBe(true)
    change((draft) => keepSheetBox(layerIn(draft, 'dock'), { x: -300, z: 0, width: 600, depth: 700 }))
    fitSheetsToOwnShapes(false)
    expect(besideTakes(doc(), ['scale'])).toBe(true)
  })

  it('a locked shape among the selected does not speak for the rest: those that may move are asked', () => {
    splitYard()
    change((draft) => void (draft.nodes.crate.locked = true))
    expect(besideTakes(doc(), ['crate', 'scale'])).toBe(true)
  })

  it('a move that would count from a later phase in hand on, where the same move of every phase is told', () => {
    const review = 'n_review'
    const made = phasesFixture()
    const side = createLayer('Annex', 1, 'annex')
    keepBeside(side, true)
    keepSheetBox(side, { x: 9000, z: 9000, width: 600, depth: 600 })
    made.layers.splice(1, 0, side)
    open(made)
    expect(besideTakes(doc(), [review])).toBe(true)
    pressPhase(FIXTURE_PHASES.pilot)
    expect(besideTakes(doc(), [review])).toBe(false)
  })

  it('one bar of a Sankey, which keeps to the room of its Sankey, where a plain shape of its layer is told', () => {
    const [, , , byHand] = HELD_DRAWINGS
    openHeld(byHand, { grid: false, near: false })
    useUI.setState({ viewMode: '3d', focusLayerIds: [], ghostLayerIds: [] })
    const on = layerOf(byHand.pressed)
    change((draft) => {
      const side = createLayer('Annex', 1, 'annex')
      keepBeside(side, true)
      keepSheetBox(side, { x: 9000, z: 9000, width: 600, depth: 600 })
      draft.layers.splice(draft.layers.findIndex((layer) => layer.id === on) + 1, 0, side)
      draft.nodes.ledger = createNode({ id: 'ledger', layerId: on, x: -9000, z: -9000 })
    })
    expect(besideTakes(doc(), ['ledger'])).toBe(true)
    expect(besideTakes(doc(), [byHand.pressed])).toBe(false)
  })

  it('says nothing: a selection that it refuses raises no message', () => {
    const [, , , byHand] = HELD_DRAWINGS
    openHeld(byHand, { grid: false, near: false })
    useUI.setState({ viewMode: '3d' })
    besideTakes(doc(), [byHand.pressed])
    expect(useUI.getState().toasts).toEqual([])
  })
})

describe('what the door of the drag reads beside the drawing', () => {
  it('the layer beside goes out of focus: the answer turns and the drawing is the one it was', () => {
    splitYard()
    const before = doc()
    expect(besideTakes(doc(), ['scale'])).toBe(true)
    useUI.setState({ focusLayerIds: ['dock'] })
    expect(besideTakes(doc(), ['scale'])).toBe(false)
    expect(doc()).toBe(before)
  })
})

/* ------------------------------------------------------------ against the drag, on made drawings */

const FLOOR = ['east', 'mid', 'west'] as const

interface Made {
  doc: ArchDocument
  picked: ID[]
  flat: boolean
  own: boolean
  focus: ID[]
}

/**
 * A drawing that follows from its seed: one to three layers side by side on the ground floor, each with a box of
 * its own or none, a layer above, up to nine shapes with a zone and a group among them, and what a person may
 * have set: a layer locked or hidden or alone in focus, a shape locked, the flat view, the sheets off, a sheet
 * that fits the whole drawing.
 */
function made(seed: number): Made {
  const next = seeded(seed)
  const whole = (least: number, most: number): number => least + Math.floor(next() * (most - least + 1))
  const chance = (of: number): boolean => next() < of
  const drawn = createDocument('test')
  drawn.settings.snapToGrid = false
  drawn.settings.showLayerPlanes = !chance(0.08)
  const floor = FLOOR.slice(0, chance(0.12) ? 1 : whole(2, 3))
  drawn.layers = floor.map((id, nth) => {
    const layer = createLayer(id, nth, id)
    keepBeside(layer, nth > 0)
    if (chance(0.6)) keepSheetBox(layer, { x: nth * 700 + whole(-150, 150), z: whole(-100, 100), width: whole(300, 900), depth: whole(300, 700) })
    if (chance(0.08)) layer.locked = true
    if (chance(0.06)) layer.visible = false
    return layer
  })
  drawn.groundLayerId = floor[0]
  drawn.layers.push(createLayer('attic', floor.length, 'attic'))
  // A shape stands on a layer of the ground floor twice as often as on the one above.
  const on = [...floor, ...floor, 'attic']
  const ids: ID[] = []
  for (let nth = whole(2, 9); nth > 0; nth--) {
    const layerId = on[whole(0, on.length - 1)]
    const id = `s${nth}`
    const zone = chance(0.2)
    drawn.nodes[id] = createNode({ id, layerId, x: on.indexOf(layerId) * 700 + whole(-300, 300), z: whole(-300, 300), ...(zone && { kind: 'zone', size: { width: whole(200, 500), depth: whole(200, 400) } }) })
    if (chance(0.04)) drawn.nodes[id].locked = true
    ids.push(id)
  }
  const mates = ids.filter((id) => drawn.nodes[id].layerId === drawn.nodes[ids[0]].layerId && (id === ids[0] || drawn.nodes[id].kind !== 'zone'))
  if (mates.length > 2 && chance(0.3)) drawn.nodes[mates[1]].groupId = drawn.nodes[mates[2]].groupId = 'kin'
  // Mostly shapes of one layer, as a person picks them; now and then one of another layer with them.
  const picked = [ids[0], ...mates.slice(1).filter(() => chance(0.4)), ...ids.filter((id) => !mates.includes(id) && chance(0.06))]
  return { doc: drawn, picked, flat: chance(0.06), own: !chance(0.2), focus: chance(0.08) ? [drawn.nodes[ids[0]].layerId] : [] }
}

/** Places of a sheet that stand well inside it: a grid of them, each with the places a little to each side of it on the sheet too. */
function placesOn(sheet: SheetReach): Vec2[] {
  const { minX, maxX, minZ, maxZ } = sheet.rect
  const parts = [0.15, 0.32, 0.5, 0.68, 0.85]
  const near = [-10, 0, 10]
  return parts
    .flatMap((across) => parts.map((along) => ({ x: minX + across * (maxX - minX), z: minZ + along * (maxZ - minZ) })))
    .filter((place) => near.every((dx) => near.every((dz) => onSheet(sheet, place.x + dx, place.z + dz))))
}

describe('the answer at rest and the drag, on a hundred made drawings', () => {
  it('never disagree: told, a drag onto the sheet beside joins that layer with all that moves; not told, no drag over any sheet moves a shape to another layer', () => {
    const count = { told: 0, joined: 0, noPlace: 0, notTold: 0, byWords: 0, stayed: 0 }
    for (let seed = 1; seed <= 100; seed++) {
      const { doc: drawn, picked, flat, own, focus } = made(seed)
      open(drawn)
      fitSheetsToOwnShapes(own)
      useUI.setState({ viewMode: flat ? '2d' : '3d', focusLayerIds: focus, selection: { nodeIds: picked, edgeIds: [] } })
      const moving = moveSet(doc(), picked, true).filter(isNodeShown)
      const lead = picked.find((id) => moving.includes(id))
      const layersBefore = moving.map(layerOf)
      if (besideTakes(doc(), picked)) {
        count.told++
        const across = acrossFrom(doc(), moving, lead!, movesFromPhaseOn(moving))!
        const mine = across.sheets.find((sheet) => sheet.id === across.from)
        const places = across.sheets.filter((sheet) => sheet !== mine).flatMap((sheet) => placesOn(sheet).filter((place) => !mine || !onSheet(mine, place.x, place.z)))
        if (places.length === 0) {
          count.noPlace++
          continue
        }
        for (const place of [places[0], places[places.length - 1]]) {
          const to = layerTaking(across.sheets, across.from, place)
          expect(to, `seed ${seed}`).not.toBe(across.from)
          expect(
            heldOver(lead!, place, () => moving.map(layerOf)),
            `seed ${seed}`,
          ).toEqual(moving.map(() => to))
          count.joined++
        }
        continue
      }
      count.notTold++
      // Not told by its words and not by the door: nothing may move, only the shapes of one layer of several would
      // go, or the layer keeps no box under a sheet that fits the whole drawing. (There the drag still reaches a
      // kept box beside that lies out past the sheet of the shapes it leaves behind.)
      if (lead === undefined || new Set(layersBefore).size > 1 || (!own && sheetBoxKept(layerIn(doc(), layersBefore[0])) === null)) {
        count.byWords++
        continue
      }
      const sheets = sheetPlaces(doc(), sheetsFitOwnShapes()).layers
      for (const layer of doc().layers) {
        const rect = sheets.get(layer.id)
        if (!rect) continue
        for (const place of placesOn({ rect, rim: sheetOutline(sheetShapeOf(layer), rect) })) {
          expect(
            heldOver(lead, place, () => moving.map(layerOf)),
            `seed ${seed}`,
          ).toEqual(layersBefore)
          count.stayed++
        }
      }
    }
    // Each side of the row has drawings to hold: the counts follow from the seeds.
    expect(count).toEqual({ told: 26, joined: 52, noPlace: 0, notTold: 74, byWords: 38, stayed: 2975 })
  })
})
