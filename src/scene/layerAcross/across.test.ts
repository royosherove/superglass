import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { acrossJoinedSays, acrossKeptSays, acrossLockedSays } from '../../commands/layerSend'
import { pressPhase } from '../../commands/phaseShownTestkit'
import { keyWord } from '../../commands/registry'
import { createDocument, createLayer, createNode } from '../../model/defaults'
import { keepSheetBox } from '../../model/layerSheet'
import { FIXTURE_PHASES, phasesFixture } from '../../model/phasesFixture'
import { sheetBoxRect, sheetPlaces } from '../../model/sheetPlace'
import { keepBeside } from '../../model/storey'
import type { ArchDocument, ID, Vec2 } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { createMoveGesture } from '../interaction/gestures/move'
import { HELD_DRAWINGS, OUT, openHeld } from '../interaction/heldBackTestkit'
import type { Mods, PointerSample } from '../interaction/pointer'
import { moveSet } from '../interaction/zones'
import { acrossFrom } from './across'
import { useAcrossSays } from './acrossSays'

/**
 * A thing that is dragged by its body over the floor of its layer, held against the store: which layer it is on
 * while it is held and once it is let go, where the sheets then lie, and what Undo has. The stage is a stand-in
 * camera that looks straight down with one pixel per unit: a pointer at client (x, y) is over the place (x, z = y).
 */
vi.mock('../bridge', () => ({
  bridge: { camera: null, root: null, store: null, pointer: { clientX: 0, clientY: 0, overStage: false } },
  pointerRay: (x: number, y: number) => ({ origin: { x, y: 5000, z: y }, direction: { x: 0, y: -1, z: 0 } }),
  screenToPlane: (x: number, y: number, planeY: number) => ({ x, y: planeY, z: y }),
  worldToScreen: (p: { x: number; z: number }) => ({ x: p.x, y: p.z, behind: false }),
  invalidate: () => {},
}))
vi.mock('../interaction/stage', () => ({ stageOrigin: () => ({ left: 0, top: 0 }), isOverStage: () => true }))
// The facts of a drag over a floor are the real ones, and the rows can tell whether a drag asked for them.
vi.mock('./across', async (importOriginal) => {
  const real = await importOriginal<typeof import('./across')>()
  return { ...real, acrossFrom: vi.fn(real.acrossFrom) }
})

const WEB_BOX = { x: -300, z: 0, width: 600, depth: 600 }
const DATA_BOX = { x: 400, z: 0, width: 600, depth: 600 }

/**
 * "Web" and "Data" side by side on one floor, each with a kept box, and "Above" over them. On "Web": a zone with
 * two shapes in it, a shape of its own and a group of two. On "Data" and on "Above": one shape each.
 */
function floor(): ArchDocument {
  const doc = createDocument('test')
  doc.id = 'floor'
  doc.settings.snapToGrid = false
  const [web] = doc.layers
  web.id = doc.groundLayerId = 'web'
  web.name = 'Web'
  keepSheetBox(web, WEB_BOX)
  const data = createLayer('Data', 1, 'data')
  keepBeside(data, true)
  keepSheetBox(data, DATA_BOX)
  doc.layers.push(data, createLayer('Above', 2, 'above'))
  doc.nodes.zone = createNode({ id: 'zone', kind: 'zone', layerId: 'web', x: -300, z: 0, size: { width: 400, depth: 300 } })
  for (const [id, layerId, x, z] of [
    ['p', 'web', -400, 0],
    ['q', 'web', -200, 0],
    ['a', 'web', -300, -230],
    ['g1', 'web', -450, 230],
    ['g2', 'web', -150, 230],
    ['b', 'data', 400, 0],
    ['c', 'above', 0, 0],
  ] as const) {
    doc.nodes[id] = createNode({ id, layerId, x, z })
  }
  doc.nodes.g1.groupId = doc.nodes.g2.groupId = 'pair'
  return doc
}

const doc = () => useDoc.getState().doc
const layerOf = (id: ID) => doc().nodes[id].layerId
const layersOf = (...shapes: ID[]) => shapes.map(layerOf)
const drawing = () => JSON.stringify(doc())
const steps = () => useDoc.getState().past.length
const said = () => useUI.getState().toasts.map((toast) => toast.message)

/** Puts a drawing on the stage in the 3D view, with those shapes selected and the Layers pane closed, so that what a landing says is heard. */
function open(made: ArchDocument, picked: readonly ID[]): void {
  useDoc.getState().setDocument(made)
  useUI.setState({ viewMode: '3d', tool: 'select', selection: { nodeIds: [...picked], edgeIds: [] }, activeLayerId: made.groundLayerId, focusLayerIds: [], gesture: null, toasts: [], panels: { layers: false, inspector: false } })
  pressPhase(null)
}

const PLAIN: Mods = { shift: false, alt: false, mod: false }

/** A hold of a shape by its middle: `to` carries the pointer so far from the press, with those keys held. */
function hold(id: ID) {
  const at = doc().nodes[id].position
  const pointer = (by: Vec2, mods: Mods): PointerSample => ({ clientX: at.x + by.x, clientY: at.z + by.z, mods })
  const gesture = createMoveGesture({ ...pointer({ x: 0, z: 0 }, PLAIN), pointerId: 1, pointerType: 'mouse' }, id, null)
  let last = { x: 0, z: 0 }
  return {
    to(x: number, z = 0, mods: Mods = PLAIN) {
      last = { x, z }
      gesture.move(pointer(last, mods))
    },
    keys: (mods: Mods) => gesture.modifiers?.(pointer(last, mods)),
    letGo: (mods: Mods = PLAIN) => gesture.release(pointer(last, mods)),
    callOff: () => gesture.cancel(),
    interrupt: () => gesture.interrupt?.(),
  }
}

/** So far to the right the middle of the zone, and of the shape "a", is over the sheet of "Data". */
const ONTO_DATA = 700
/** So far to the right it is over open ground between the two sheets. */
const BETWEEN = 350

beforeEach(() => open(floor(), ['zone']))
afterEach(() => pressPhase(null))

describe('a zone dragged onto the sheet of the layer beside', () => {
  it('joins that layer while it is held, with what stands in it, and the sheet it left lies where it is kept', () => {
    const held = hold('zone')
    held.to(BETWEEN)
    expect(layersOf('zone', 'p', 'q')).toEqual(['web', 'web', 'web'])
    held.to(ONTO_DATA)
    expect(layersOf('zone', 'p', 'q')).toEqual(['data', 'data', 'data'])
    expect(layersOf('a', 'g1', 'b')).toEqual(['web', 'web', 'data'])
    expect(sheetPlaces(doc(), true).layers.get('web')).toEqual(sheetBoxRect(WEB_BOX))
    expect([steps(), useUI.getState().activeLayerId, said()]).toEqual([0, 'web', []])
  })

  it('let go there: one step of Undo, that layer is the one in hand, one sentence says what went, and the zone still carries its shapes', () => {
    const before = drawing()
    const held = hold('zone')
    held.to(ONTO_DATA)
    held.letGo()
    expect(layersOf('zone', 'p', 'q')).toEqual(['data', 'data', 'data'])
    expect([steps(), useUI.getState().activeLayerId, said()]).toEqual([1, 'data', ['Moved 3 shapes to “Data”.']])
    expect(moveSet(doc(), ['zone'], true)).toEqual(expect.arrayContaining(['zone', 'p', 'q']))
    useDoc.getState().undo()
    expect(drawing()).toBe(before)
  })

  it('with the Layers pane open the pane shows it: nothing is said', () => {
    useUI.setState({ panels: { layers: true, inspector: false } })
    const held = hold('zone')
    held.to(ONTO_DATA)
    held.letGo()
    expect([layerOf('zone'), useUI.getState().activeLayerId, said()]).toEqual(['data', 'data', []])
  })

  it('called off: places and layers are those of before, with no step of Undo', () => {
    const before = drawing()
    const held = hold('zone')
    held.to(ONTO_DATA)
    held.callOff()
    expect([drawing(), steps(), useUI.getState().activeLayerId]).toEqual([before, 0, 'web'])
  })

  it('brought back to where it was pressed: on the layer of the press again, and let go there it has moved nothing', () => {
    const before = drawing()
    const held = hold('zone')
    held.to(ONTO_DATA)
    held.to(0)
    expect(drawing()).toBe(before)
    held.letGo()
    expect([drawing(), steps(), said()]).toEqual([before, 0, []])
  })

  it('out past the far side of that sheet it stays on that layer, and back over the sheet it left it is on its own again', () => {
    const held = hold('zone')
    held.to(ONTO_DATA)
    held.to(ONTO_DATA + 600)
    expect(layerOf('zone')).toBe('data')
    held.to(40)
    expect(layersOf('zone', 'p', 'q')).toEqual(['web', 'web', 'web'])
  })

  it('the key that turns snapping off keeps it on the layer of the press, pressed before or after it crossed, with the pointer still', () => {
    const key: Mods = { ...PLAIN, mod: true }
    const held = hold('zone')
    held.to(ONTO_DATA)
    expect(layerOf('p')).toBe('data')
    held.keys(key)
    expect(layersOf('zone', 'p', 'q')).toEqual(['web', 'web', 'web'])
    held.keys(PLAIN)
    expect(layersOf('zone', 'p', 'q')).toEqual(['data', 'data', 'data'])
    held.keys(key)
    held.letGo(key)
    expect([layerOf('zone'), steps(), useUI.getState().activeLayerId, said()]).toEqual(['web', 1, 'web', []])
  })
})

describe('what goes with the shape in hand', () => {
  it('a group goes as one and stays one group', () => {
    open(floor(), [])
    const held = hold('g1')
    held.to(ONTO_DATA + 150)
    held.letGo()
    expect(layersOf('g1', 'g2')).toEqual(['data', 'data'])
    expect([doc().nodes.g1.groupId, doc().nodes.g2.groupId]).toEqual(['pair', 'pair'])
    expect(said()).toEqual(['Moved 2 shapes to “Data”.'])
  })

  it('of several selected shapes those on the layer of the shape in hand go, and a shape of another layer keeps its own', () => {
    open(floor(), ['a', 'c'])
    const held = hold('a')
    held.to(ONTO_DATA)
    held.letGo()
    expect(layersOf('a', 'c')).toEqual(['data', 'above'])
    expect(said()).toEqual(['Moved 1 shape to “Data”.'])
  })

  it('a copy made while the drag is under way crosses, and its original stays', () => {
    open(floor(), ['a'])
    const held = hold('a')
    held.to(50)
    held.to(ONTO_DATA, 0, { ...PLAIN, alt: true })
    held.letGo()
    const copies = Object.values(doc().nodes).filter((node) => !(node.id in floor().nodes))
    expect(copies.map((copy) => [copy.layerId, copy.position])).toEqual([['data', { x: 400, z: -230 }]])
    expect([layerOf('a'), doc().nodes.a.position]).toEqual(['web', { x: -300, z: -230 }])
  })

  it('a copy that lands on the layer beside says nothing, as a copy on its own layer says nothing, and that layer is the one in hand', () => {
    open(floor(), ['a'])
    const held = hold('a')
    held.to(50)
    held.to(ONTO_DATA, 0, { ...PLAIN, alt: true })
    held.letGo()
    expect([said(), useUI.getState().activeLayerId]).toEqual([[], 'data'])
  })

  it('once it has crossed it lines up with the shapes of the layer it is on', () => {
    open(floor(), ['a'])
    const held = hold('a')
    held.to(ONTO_DATA - 3)
    expect([layerOf('a'), doc().nodes.a.position.x]).toEqual(['data', 397])
    held.to(ONTO_DATA - 2)
    expect(doc().nodes.a.position.x).toBe(doc().nodes.b.position.x)
  })
})

describe('a drag that holds some shapes of a group and not all of them', () => {
  /** The floor with a third shape in the group, and those of the group's shapes moved to stand in the zone. */
  const floorOfThree = (...inZone: Array<'g1' | 'g2'>): ArchDocument => {
    const made = floor()
    made.nodes.g3 = { ...createNode({ id: 'g3', layerId: 'web', x: -300, z: 230 }), groupId: 'pair' }
    for (const id of inZone) made.nodes[id].position.z = 90
    return made
  }
  /** The floor with one shape of its group of two in the zone. */
  const floorOfTwo = (...inZone: Array<'g1' | 'g2'>): ArchDocument => {
    const made = floorOfThree(...inZone)
    delete made.nodes.g3
    return made
  }
  const groupOf = (...shapes: ID[]) => shapes.map((id) => doc().nodes[id].groupId)
  /** So far to the right the middle of the shape "g1" is over the sheet of "Data". */
  const G1_ONTO_DATA = ONTO_DATA + 150

  it('a zone with one shape of a group of two in it stays on its layer over the sheet beside, and back at the press it has laid no step', () => {
    open(floorOfTwo('g1'), ['zone'])
    const before = drawing()
    const held = hold('zone')
    held.to(ONTO_DATA)
    expect([layersOf('zone', 'g1', 'g2'), groupOf('g1', 'g2')]).toEqual([
      ['web', 'web', 'web'],
      ['pair', 'pair'],
    ])
    held.to(0)
    held.letGo()
    expect([drawing() === before, steps()]).toEqual([true, 0])
  })

  it('let go on its own layer after it was over the sheet beside: the group stands, in one step, and nothing is said', () => {
    open(floorOfTwo('g1'), ['zone'])
    const held = hold('zone')
    held.to(ONTO_DATA)
    held.to(100)
    held.letGo()
    expect([groupOf('g1', 'g2'), steps(), said()]).toEqual([['pair', 'pair'], 1, []])
  })

  it('a zone with two shapes of a group of three in it leaves the group of three', () => {
    open(floorOfThree('g1', 'g2'), ['zone'])
    const held = hold('zone')
    held.to(ONTO_DATA)
    held.to(100)
    held.letGo()
    expect([layersOf('g1', 'g2', 'g3'), groupOf('g1', 'g2', 'g3')]).toEqual([
      ['web', 'web', 'web'],
      ['pair', 'pair', 'pair'],
    ])
  })

  it('one shape of a group of three, picked alone: over the sheet beside, back, and the drag interrupted, the group stands', () => {
    open(floorOfThree(), ['g1'])
    const held = hold('g1')
    held.to(G1_ONTO_DATA)
    held.to(100)
    held.interrupt()
    expect([layerOf('g1'), groupOf('g1', 'g2', 'g3'), said()]).toEqual(['web', ['pair', 'pair', 'pair'], []])
  })

  it('the same shape with the key that keeps the layer pressed over the sheet beside: the group stands', () => {
    open(floorOfThree(), ['g1'])
    const kept: Mods = { ...PLAIN, mod: true }
    const held = hold('g1')
    held.to(G1_ONTO_DATA)
    held.keys(kept)
    held.letGo(kept)
    expect([layerOf('g1'), groupOf('g1', 'g2', 'g3')]).toEqual(['web', ['pair', 'pair', 'pair']])
  })

  it('a zone with a whole group in it crosses, and the group is one group on the layer beside', () => {
    open(floorOfTwo('g1', 'g2'), ['zone'])
    const held = hold('zone')
    held.to(ONTO_DATA)
    held.letGo()
    expect([layersOf('zone', 'g1', 'g2'), groupOf('g1', 'g2')]).toEqual([
      ['data', 'data', 'data'],
      ['pair', 'pair'],
    ])
  })

  it('a shape picked with one shape of a group of another layer crosses: that group is not in its way', () => {
    const made = floor()
    made.nodes.c2 = { ...createNode({ id: 'c2', layerId: 'above', x: 200, z: 0 }), groupId: 'over' }
    made.nodes.c.groupId = 'over'
    open(made, ['a', 'c'])
    const held = hold('a')
    held.to(ONTO_DATA)
    held.letGo()
    expect([layersOf('a', 'c', 'c2'), groupOf('c', 'c2')]).toEqual([
      ['data', 'above', 'above'],
      ['over', 'over'],
    ])
  })

  it('a copy of one shape of a group crosses: it is in no group, and the group stands', () => {
    open(floorOfThree(), ['g1'])
    const held = hold('g1')
    held.to(50)
    held.to(G1_ONTO_DATA, 0, { ...PLAIN, alt: true })
    held.letGo()
    const copies = Object.values(doc().nodes).filter((node) => !(node.id in floorOfThree().nodes))
    expect([copies.map((copy) => [copy.layerId, copy.groupId]), groupOf('g1', 'g2', 'g3')]).toEqual([[['data', undefined]], ['pair', 'pair', 'pair']])
  })
})

describe('the layer that a drag leaves empty', () => {
  it('stands while the thing is held, so that the thing can come back onto it, and goes when the thing is let go', () => {
    open(floor(), ['b'])
    const before = drawing()
    const held = hold('b')
    held.to(-ONTO_DATA)
    expect([layerOf('b'), doc().layers.map((layer) => layer.id)]).toEqual(['web', ['web', 'data', 'above']])
    held.to(-40)
    expect(layerOf('b')).toBe('data')
    held.to(-ONTO_DATA)
    held.letGo()
    expect([layerOf('b'), doc().layers.map((layer) => layer.id), steps()]).toEqual(['web', ['web', 'above'], 2])
    useDoc.getState().undo()
    expect([layerOf('b'), doc().layers.map((layer) => layer.id)]).toEqual(['web', ['web', 'data', 'above']])
    useDoc.getState().undo()
    expect(drawing()).toBe(before)
  })
})

describe('no crossing', () => {
  /** The zone dragged onto the sheet of "Data" and let go: the layer it is then on. */
  const dragged = (id: ID = 'zone'): ID => {
    const held = hold(id)
    held.to(ONTO_DATA)
    held.letGo()
    return layerOf(id)
  }

  it('in the flat view', () => {
    useUI.setState({ viewMode: '2d' })
    expect(dragged()).toBe('web')
  })

  it('with the sheets switched off', () => {
    const made = floor()
    made.settings.showLayerPlanes = false
    open(made, ['zone'])
    expect(dragged()).toBe('web')
  })

  it.each([
    ['locked', { locked: true }],
    ['hidden', { visible: false }],
  ])('onto a layer that is %s', (_how, mark) => {
    const made = floor()
    Object.assign(made.layers[1], mark)
    open(made, ['zone'])
    expect(dragged()).toBe('web')
  })

  it('onto a layer that is out of focus', () => {
    useUI.setState({ focusLayerIds: ['web'] })
    expect(dragged()).toBe('web')
  })

  it('from a floor of one layer', () => {
    open(floor(), ['c'])
    const held = hold('c')
    held.to(400)
    held.letGo()
    expect(layerOf('c')).toBe('above')
  })

  it('with one bar of a Sankey in hand, which keeps to the room of its Sankey: its drag never asks for the sheets of the floor', () => {
    const [, , , byHand] = HELD_DRAWINGS
    const asked = vi.mocked(acrossFrom)
    asked.mockClear()
    openHeld(byHand, { grid: false, near: false })
    useUI.setState({ viewMode: '3d' })
    const bar = hold(byHand.pressed)
    bar.to(OUT.x, OUT.z)
    bar.letGo()
    expect(asked).not.toHaveBeenCalled()
    open(floor(), ['a'])
    hold('a').to(ONTO_DATA)
    expect(asked).toHaveBeenCalledTimes(1)
  })

  it('in a drag that counts from the phase in hand on, where the same drag of every phase crosses', () => {
    const { pilot } = FIXTURE_PHASES
    const review = 'n_review'
    const phased = (): ArchDocument => {
      const made = phasesFixture()
      made.settings.snapToGrid = false
      keepSheetBox(made.layers[0], { x: 0, z: 0, width: 20, depth: 20 })
      const side = createLayer('Side', 1, 'side')
      keepBeside(side, true)
      keepSheetBox(side, { x: 9000, z: 9000, width: 600, depth: 600 })
      made.layers.splice(1, 0, side)
      return made
    }
    const toSide = (): ID => {
      const from = doc().nodes[review].position
      const held = hold(review)
      held.to(9000 - from.x, 9000 - from.z)
      held.letGo()
      return layerOf(review)
    }
    open(phased(), [review])
    const ground = layerOf(review)
    expect(toSide()).toBe('side')
    open(phased(), [review])
    pressPhase(pilot)
    expect(toSide()).toBe(ground)
  })
})

describe('a drawing in which no layer stands beside another', () => {
  /** The floor with "Data" over "Web" and not beside it: the sheets lie side by side in plan all the same. */
  const stacked = (): ArchDocument => {
    const made = floor()
    keepBeside(made.layers[1], false)
    return made
  }
  /** The floor with no kept box and no layer beside another. */
  const bare = (): ArchDocument => {
    const made = stacked()
    for (const layer of made.layers) keepSheetBox(layer, null)
    return made
  }
  const DRAGS: ReadonlyArray<[id: ID, x: number, z: number]> = [
    ['zone', ONTO_DATA, 0],
    ['zone', BETWEEN, -90],
    ['a', ONTO_DATA, 227],
    ['g1', 900, -400],
    ['b', -ONTO_DATA, 12],
    ['c', 400, 0],
  ]

  it.each([
    ['kept boxes side by side in plan', stacked],
    ['no kept box', bare],
  ])('%s: every drag leaves the drawing that the same drag leaves in the flat view, which never crosses, and writes no layer', (_name, make) => {
    const toLayer = vi.spyOn(useDoc.getState(), 'moveNodesToLayer')
    const left = (id: ID, x: number, z: number, viewMode: '2d' | '3d'): string => {
      open(make(), [id])
      useUI.setState({ viewMode })
      const held = hold(id)
      held.to(x / 2, z / 2)
      held.to(x, z)
      held.letGo()
      return drawing()
    }
    for (const [id, x, z] of DRAGS) expect(left(id, x, z, '3d')).toBe(left(id, x, z, '2d'))
    expect(toLayer).not.toHaveBeenCalled()
    toLayer.mockRestore()
  })
})

describe('what the bar is given to say while a thing is held over the floor', () => {
  const says = () => useAcrossSays.getState().says
  const KEY: Mods = { ...PLAIN, mod: true }
  const web = { name: 'Web' }
  const data = { name: 'Data' }
  const onData = acrossJoinedSays(data, web, keyWord('Mod'))
  const staysOnWeb = acrossKeptSays(web, keyWord('Mod'))

  /** "Data" locked: the one other layer of the floor takes nothing. */
  const withDataLocked = (): ArchDocument => {
    const made = floor()
    made.layers[1].locked = true
    return made
  }

  it('nothing on its own sheet and over open ground; once it has joined the layer beside: that layer, the key that keeps it and Esc, until it is on its own layer again', () => {
    const held = hold('zone')
    const heard = [40, BETWEEN, ONTO_DATA, ONTO_DATA + 600, 40].map((x) => {
      held.to(x)
      return says()
    })
    expect(heard).toEqual([null, null, onData, onData, null])
  })

  it('with the key held over the sheet of the layer beside: that it stays while the key is held, pressed before or after it crossed; with the key held anywhere else, nothing', () => {
    const held = hold('zone')
    held.to(ONTO_DATA, 0, KEY)
    expect(says()).toBe(staysOnWeb)
    held.to(BETWEEN, 0, KEY)
    expect(says()).toBeNull()
    held.to(ONTO_DATA)
    expect(says()).toBe(onData)
    held.keys(KEY)
    expect(says()).toBe(staysOnWeb)
    held.keys(PLAIN)
    expect(says()).toBe(onData)
  })

  it('over the sheet of a locked layer beside: that it is locked and the thing stays, with the key held too, where no other layer of the floor takes a thing', () => {
    open(withDataLocked(), ['zone'])
    const held = hold('zone')
    held.to(BETWEEN)
    expect(says()).toBeNull()
    held.to(ONTO_DATA)
    expect([says(), layerOf('zone')]).toEqual([acrossLockedSays(data, web), 'web'])
    held.to(ONTO_DATA, 0, KEY)
    expect(says()).toBe(acrossLockedSays(data, web))
    held.letGo(KEY)
    expect([says(), layerOf('zone'), said()]).toEqual([null, 'web', []])
  })

  it('a thing that lay over the sheet beside as it was pressed joins it at the first step, and back at the press nothing is said of a held key', () => {
    const made = floor()
    made.nodes.a.position.x = DATA_BOX.x
    open(made, ['a'])
    const held = hold('a')
    held.to(30)
    expect([says(), layerOf('a')]).toEqual([onData, 'data'])
    held.to(0)
    expect([says(), layerOf('a')]).toEqual([null, 'web'])
  })

  it.each([
    ['let go', (held: ReturnType<typeof hold>) => held.letGo()],
    ['interrupted', (held: ReturnType<typeof hold>) => held.interrupt()],
    // The controller takes the word of the bar down as it ends a drag that was called off.
    ['called off', (held: ReturnType<typeof hold>) => (held.callOff(), useUI.getState().setGesture(null))],
  ])('says nothing once the drag is %s', (_how, end) => {
    const held = hold('zone')
    held.to(ONTO_DATA)
    expect(says()).toBe(onData)
    end(held)
    expect(says()).toBeNull()
  })

  it('is written where what it says changes and at no step between', () => {
    let written = 0
    const stop = useAcrossSays.subscribe(() => written++)
    const held = hold('zone')
    for (const x of [40, 80, BETWEEN, ONTO_DATA, ONTO_DATA + 20, ONTO_DATA + 40]) held.to(x)
    stop()
    expect(written).toBe(1)
  })
})
