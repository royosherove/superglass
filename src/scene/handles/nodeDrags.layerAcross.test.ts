// @vitest-environment jsdom
import type { ThreeEvent } from '@react-three/fiber'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { pressPhase } from '../../commands/phaseShownTestkit'
import { createDocument, createLayer, createNode } from '../../model/defaults'
import { keepSheetBox } from '../../model/layerSheet'
import { FIXTURE_PHASES, phasesFixture } from '../../model/phasesFixture'
import { keepBeside } from '../../model/storey'
import { SKIP, YARD, yardCarriedBreaks, yardFixture } from '../../model/testing/zoneYard'
import type { ArchDocument, ID, Vec2 } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { HELD_DRAWINGS, OUT, openHeld } from '../interaction/heldBackTestkit'
import { acrossFrom } from '../layerAcross/across'
import { startAxisMove, startHeight, startLift, startPlaneMove } from './nodeDrags'

/**
 * Shapes that are moved over the floor by the arrow or by the square of the 3D handle, held against the store:
 * which layer of the floor they are on while they are held and once they are let go, and what Undo has. A move by
 * the handle joins the layer beside as a drag by the body does (scene/layerAcross), and the arrows that make a
 * shape taller or lift it never do.
 *
 * The scene is a stand-in camera that looks straight down with one pixel per world unit: a pointer at client
 * (x, y) is over the plan's point (x, z = y), and as high over it as y says.
 */
vi.mock('../bridge', () => ({
  bridge: { camera: null, root: null, store: null, pointer: { clientX: 0, clientY: 0, overStage: false } },
  pointerRay: (x: number, y: number) => ({ origin: { x, y: 5000, z: y }, direction: { x: 0, y: -1, z: 0 } }),
  screenToPlane: (x: number, y: number, planeY: number) => ({ x, y: planeY, z: y }),
  screenToVertical: (_x: number, y: number) => -y,
  worldToScreen: (p: { x: number; z: number }) => ({ x: p.x, y: p.z, behind: false }),
  invalidate: () => {},
}))
vi.mock('../interaction', () => ({ interaction: { claimPointer: vi.fn() } }))
// The facts of a move over a floor are the real ones, and the rows can tell whether a move asked for them.
vi.mock('../layerAcross/across', async (importOriginal) => {
  const real = await importOriginal<typeof import('../layerAcross/across')>()
  return { ...real, acrossFrom: vi.fn(real.acrossFrom) }
})

const KITCHEN_BOX = { x: -250, z: 0, width: 500, depth: 500 }
const PANTRY_BOX = { x: 350, z: 0, width: 500, depth: 500 }
/** From the middle of "Kitchen" to the middle of "Pantry". */
const TO_PANTRY = PANTRY_BOX.x - KITCHEN_BOX.x
/** So far east of the middle of "Kitchen" lies the ground between the two sheets. */
const TO_THE_GAP = 300
/** Past the east side of "Pantry". */
const PAST_PANTRY = 950

/**
 * "Kitchen" and "Pantry" side by side on one floor, each with a kept box, and "Attic" over them. On "Kitchen": a
 * bench (a zone) with a pot and a pan on it, a kettle of its own and two cups that are one group. On "Pantry" a
 * jar, in "Attic" a trunk.
 */
function house(): ArchDocument {
  const doc = createDocument('test')
  doc.id = 'house'
  doc.settings.snapToGrid = false
  const [kitchen] = doc.layers
  kitchen.id = doc.groundLayerId = 'kitchen'
  kitchen.name = 'Kitchen'
  keepSheetBox(kitchen, KITCHEN_BOX)
  const pantry = createLayer('Pantry', 1, 'pantry')
  keepBeside(pantry, true)
  keepSheetBox(pantry, PANTRY_BOX)
  doc.layers.push(pantry, createLayer('Attic', 2, 'attic'))
  doc.nodes.bench = createNode({ id: 'bench', kind: 'zone', layerId: 'kitchen', x: -250, z: 0, size: { width: 300, depth: 160 } })
  for (const [id, layerId, x, z] of [
    ['pot', 'kitchen', -320, 0],
    ['pan', 'kitchen', -180, 0],
    ['kettle', 'kitchen', -250, -180],
    ['cup1', 'kitchen', -330, 180],
    ['cup2', 'kitchen', -170, 180],
    ['jar', 'pantry', 350, 0],
    ['trunk', 'attic', 0, 0],
  ] as const) {
    doc.nodes[id] = createNode({ id, layerId, x, z })
  }
  doc.nodes.cup1.groupId = doc.nodes.cup2.groupId = 'cups'
  return doc
}

const doc = () => useDoc.getState().doc
const layerOf = (id: ID) => doc().nodes[id].layerId
const layersOf = (...shapes: ID[]) => shapes.map(layerOf)
const layers = () => doc().layers.map((layer) => layer.id)
const drawing = () => JSON.stringify(doc())
const steps = () => useDoc.getState().past.length
const said = () => useUI.getState().toasts.map((toast) => toast.message)

/** Puts a drawing on the stage in the 3D view, with those shapes selected and the Layers pane closed, so that what a landing says is heard. */
function open(made: ArchDocument, picked: readonly ID[]): void {
  useDoc.getState().setDocument(made)
  useUI.setState({ viewMode: '3d', tool: 'select', selection: { nodeIds: [...picked], edgeIds: [] }, activeLayerId: made.groundLayerId, focusLayerIds: [], gesture: null, toasts: [], panels: { layers: false, inspector: false } })
  pressPhase(null)
}

/** The keys held with the pointer: the one that turns snapping off (and keeps the layer), and Option. */
interface Keys {
  ctrlKey?: boolean
  altKey?: boolean
}

const pointer = (at: Vec2, keys: Keys) => ({ bubbles: true, button: 0, isPrimary: true, pointerId: 1, pointerType: 'mouse', clientX: at.x, clientY: at.z, ...keys })

function press(at: Vec2): ThreeEvent<PointerEvent> {
  const native = new PointerEvent('pointerdown', pointer(at, {}))
  return { clientX: at.x, clientY: at.z, button: 0, pointerId: 1, pointerType: 'mouse', nativeEvent: native, stopPropagation: () => {} } as unknown as ThreeEvent<PointerEvent>
}

type Start = (picked: readonly ID[], at: Vec2) => void

const ARROW: Start = (picked, at) => startAxisMove(press(at), picked, { x: at.x, y: 0, z: at.z }, 'x', 'ew-resize')
const SQUARE: Start = (picked, at) => startPlaneMove(press(at), picked, { x: at.x, y: 0, z: at.z })
const HANDLES: ReadonlyArray<[name: string, start: Start]> = [
  ['the arrow along x', ARROW],
  ['the square between the arrows', SQUARE],
]

/** A hold of the handle, pressed where the first of the selected shapes stands: `to` carries the pointer so far east of the press. */
function hold(start: Start) {
  const picked = useUI.getState().selection.nodeIds
  const at = { ...doc().nodes[picked[0]].position }
  let last = at
  start(picked, at)
  return {
    to(x: number, keys: Keys = {}, z = 0) {
      last = { x: at.x + x, z: at.z + z }
      window.dispatchEvent(new PointerEvent('pointermove', pointer(last, keys)))
    },
    /** A key goes down or up with the pointer still. */
    key(type: 'keydown' | 'keyup', key: 'Control' | 'Alt', keys: Keys) {
      window.dispatchEvent(new KeyboardEvent(type, { key, ...keys }))
    },
    letGo(keys: Keys = {}) {
      window.dispatchEvent(new PointerEvent('pointerup', pointer(last, keys)))
    },
    callOff() {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    },
  }
}

const KEEP: Keys = { ctrlKey: true }
const OPTION: Keys = { altKey: true }
const ON_BENCH = ['bench', 'pot', 'pan'] as const

beforeEach(() => open(house(), ['bench']))

describe.each(HANDLES)('a zone moved by %s onto the sheet of the layer beside', (_handle, start) => {
  it('joins that layer while it is held, with what stands in it, and nothing else does', () => {
    const held = hold(start)
    held.to(TO_PANTRY)
    expect(layersOf(...ON_BENCH, 'kettle', 'cup1')).toEqual(['pantry', 'pantry', 'pantry', 'kitchen', 'kitchen'])
    expect(steps()).toBe(0)
    held.letGo()
  })

  it('let go there: one step of Undo, that layer is the one in hand and one sentence says what went', () => {
    const before = drawing()
    const held = hold(start)
    held.to(TO_PANTRY)
    held.letGo()
    expect([layersOf(...ON_BENCH), steps(), useUI.getState().activeLayerId]).toEqual([['pantry', 'pantry', 'pantry'], 1, 'pantry'])
    expect(said()).toEqual(['Moved 3 shapes to “Pantry”.'])
    useDoc.getState().undo()
    expect(drawing()).toBe(before)
  })

  it('called off: places and layers are those of before, with no step of Undo and nothing said', () => {
    const before = drawing()
    const held = hold(start)
    held.to(TO_PANTRY)
    held.callOff()
    expect([drawing(), steps(), said(), useUI.getState().activeLayerId]).toEqual([before, 0, [], 'kitchen'])
  })

  it('brought back to where the handle was pressed: on the layer of the press again, and let go there it has moved nothing', () => {
    const before = drawing()
    const held = hold(start)
    held.to(TO_PANTRY)
    held.to(0)
    expect(drawing()).toBe(before)
    held.letGo()
    expect([drawing(), steps(), said()]).toEqual([before, 0, []])
  })

  it('on the ground between the sheets it stays where it is, out past the far side of that sheet it stays on that layer, and back over the sheet it left it is on its own again', () => {
    const held = hold(start)
    held.to(TO_THE_GAP)
    expect(layerOf('bench')).toBe('kitchen')
    held.to(TO_PANTRY)
    held.to(PAST_PANTRY)
    expect(layersOf(...ON_BENCH)).toEqual(['pantry', 'pantry', 'pantry'])
    held.to(40)
    expect(layersOf(...ON_BENCH)).toEqual(['kitchen', 'kitchen', 'kitchen'])
    held.letGo()
  })

  it('the key that turns snapping off keeps it on the layer of the press, held from the first step or pressed after it crossed, with the pointer still', () => {
    const held = hold(start)
    held.to(TO_PANTRY, KEEP)
    expect(layersOf(...ON_BENCH)).toEqual(['kitchen', 'kitchen', 'kitchen'])
    held.key('keyup', 'Control', {})
    expect(layersOf(...ON_BENCH)).toEqual(['pantry', 'pantry', 'pantry'])
    held.key('keydown', 'Control', KEEP)
    expect(layersOf(...ON_BENCH)).toEqual(['kitchen', 'kitchen', 'kitchen'])
    held.letGo(KEEP)
    expect([layerOf('bench'), doc().nodes.bench.position.x, said(), steps()]).toEqual(['kitchen', KITCHEN_BOX.x + TO_PANTRY, [], 1])
  })

  it('moved without what stands in it (Option) it stays on its layer, and with Option let go it joins with what stands in it', () => {
    const held = hold(start)
    held.to(TO_PANTRY, OPTION)
    expect([layersOf(...ON_BENCH), doc().nodes.pot.position.x]).toEqual([['kitchen', 'kitchen', 'kitchen'], -320])
    held.key('keyup', 'Alt', {})
    expect([layersOf(...ON_BENCH), doc().nodes.pot.position.x]).toEqual([['pantry', 'pantry', 'pantry'], -320 + TO_PANTRY])
    held.key('keydown', 'Alt', OPTION)
    expect([layersOf(...ON_BENCH), doc().nodes.pot.position.x]).toEqual([['kitchen', 'kitchen', 'kitchen'], -320])
    held.callOff()
  })
})

describe.each(HANDLES)('what goes with the first of the shapes that %s moves', (_handle, start) => {
  it('a group goes as one and stays one group', () => {
    open(house(), ['cup1', 'cup2'])
    const held = hold(start)
    held.to(TO_PANTRY)
    held.letGo()
    expect([layersOf('cup1', 'cup2'), doc().nodes.cup1.groupId, doc().nodes.cup2.groupId, steps()]).toEqual([['pantry', 'pantry'], 'cups', 'cups', 1])
  })

  it('of several selected shapes those on the layer of the first go, and a shape of another layer keeps its own', () => {
    open(house(), ['kettle', 'trunk'])
    const held = hold(start)
    held.to(TO_PANTRY)
    held.letGo()
    expect([layersOf('kettle', 'trunk'), said()]).toEqual([['pantry', 'attic'], ['Moved 1 shape to “Pantry”.']])
  })

  it('a copy made while the move is under way crosses, and its original stays; a copy is not said as a move', () => {
    open(house(), ['kettle'])
    const held = hold(start)
    held.to(TO_PANTRY)
    expect(layerOf('kettle')).toBe('pantry')
    held.to(TO_PANTRY, OPTION)
    const [copy] = useUI.getState().selection.nodeIds
    expect([copy === 'kettle', layerOf('kettle'), doc().nodes.kettle.position.x, layerOf(copy)]).toEqual([false, 'kitchen', -250, 'pantry'])
    held.letGo(OPTION)
    expect([layerOf(copy), steps(), useUI.getState().activeLayerId, said()]).toEqual(['pantry', 1, 'pantry', []])
  })

  it('the layer that the move leaves empty stands while the thing is held and goes when it is let go: two steps of Undo', () => {
    open(house(), ['jar'])
    const before = drawing()
    const held = hold(start)
    held.to(-TO_PANTRY)
    expect([layerOf('jar'), layers()]).toEqual(['kitchen', ['kitchen', 'pantry', 'attic']])
    held.to(-30)
    expect(layerOf('jar')).toBe('pantry')
    held.to(-TO_PANTRY)
    held.letGo()
    expect([layerOf('jar'), layers(), steps()]).toEqual(['kitchen', ['kitchen', 'attic'], 2])
    useDoc.getState().undo()
    useDoc.getState().undo()
    expect(drawing()).toBe(before)
  })
})

describe('no crossing by the handle', () => {
  /** The bench moved by the square onto the sheet of "Pantry" and let go: the layer it is then on. */
  const moved = (id: ID = 'bench', by = TO_PANTRY): ID => {
    const held = hold(SQUARE)
    held.to(by)
    held.letGo()
    return layerOf(id)
  }

  it('in the flat view', () => {
    useUI.setState({ viewMode: '2d' })
    expect(moved()).toBe('kitchen')
  })

  it('with the sheets switched off', () => {
    const made = house()
    made.settings.showLayerPlanes = false
    open(made, ['bench'])
    expect(moved()).toBe('kitchen')
  })

  it.each([
    ['locked', { locked: true }],
    ['hidden', { visible: false }],
  ])('onto a layer that is %s', (_how, mark) => {
    const made = house()
    Object.assign(made.layers[1], mark)
    open(made, ['bench'])
    expect(moved()).toBe('kitchen')
  })

  it('onto a layer that is out of focus', () => {
    useUI.setState({ focusLayerIds: ['kitchen'] })
    expect(moved()).toBe('kitchen')
  })

  it('from a floor of one layer', () => {
    open(house(), ['trunk'])
    expect(moved('trunk', 350)).toBe('attic')
  })

  it('with one bar of a Sankey in hand: its move never asks for the sheets of the floor, and the move of a plain shape does', () => {
    const [, , , byHand] = HELD_DRAWINGS
    const asked = vi.mocked(acrossFrom)
    asked.mockClear()
    openHeld(byHand, { grid: false, near: false })
    useUI.setState({ viewMode: '3d' })
    const bar = hold(SQUARE)
    bar.to(OUT.x, {}, OUT.z)
    bar.letGo()
    expect(asked).not.toHaveBeenCalled()
    open(house(), ['kettle'])
    hold(SQUARE).letGo()
    expect(asked).toHaveBeenCalledTimes(1)
  })

  it('in a move that counts from a later phase in hand on, where the same move of every phase crosses', () => {
    const { pilot } = FIXTURE_PHASES
    const review = 'n_review'
    const FAR = 7000
    const phased = (): ArchDocument => {
      const made = phasesFixture()
      made.settings.snapToGrid = false
      keepSheetBox(made.layers[0], { x: 0, z: 0, width: 30, depth: 30 })
      const annex = createLayer('Annex', 1, 'annex')
      keepBeside(annex, true)
      keepSheetBox(annex, { x: FAR, z: FAR, width: 400, depth: 400 })
      made.layers.splice(1, 0, annex)
      return made
    }
    const toAnnex = (): ID => {
      const from = doc().nodes[review].position
      const held = hold(SQUARE)
      held.to(FAR - from.x, {}, FAR - from.z)
      held.letGo()
      return layerOf(review)
    }
    open(phased(), [review])
    const ground = layerOf(review)
    expect(toAnnex()).toBe('annex')
    open(phased(), [review])
    pressPhase(pilot)
    expect(toAnnex()).toBe(ground)
  })

  it.each([
    ['lifts a shape', startLift],
    ['makes a shape taller', startHeight],
  ])('by the arrow that %s, with the pointer carried over the sheet of the layer beside', (_what, start) => {
    open(house(), ['kettle'])
    const toLayer = vi.spyOn(useDoc.getState(), 'moveNodesToLayer')
    const asked = vi.mocked(acrossFrom)
    asked.mockClear()
    const before = doc().nodes.kettle
    const held = hold((picked, at) => start(press(at), picked, { x: at.x, y: 0, z: at.z }, 'ns-resize'))
    held.to(TO_PANTRY, {}, -120)
    const now = doc().nodes.kettle
    expect([now.lift, now.size.height]).not.toEqual([before.lift, before.size.height])
    held.letGo()
    expect([layerOf('kettle'), doc().nodes.kettle.position]).toEqual(['kitchen', before.position])
    expect(asked).not.toHaveBeenCalled()
    expect(toLayer).not.toHaveBeenCalled()
    toLayer.mockRestore()
  })
})

describe('a drawing in which no layer stands beside another', () => {
  /** The house with "Pantry" over "Kitchen" and not beside it: the kept boxes lie side by side in plan all the same. */
  const stacked = (): ArchDocument => {
    const made = house()
    keepBeside(made.layers[1], false)
    return made
  }
  /** The house with no kept box and no layer beside another. */
  const bare = (): ArchDocument => {
    const made = stacked()
    for (const layer of made.layers) keepSheetBox(layer, null)
    return made
  }
  const MOVES: ReadonlyArray<[picked: readonly ID[], x: number, z: number]> = [
    [['bench'], TO_PANTRY, 0],
    [['bench'], TO_THE_GAP, -70],
    [['kettle'], TO_PANTRY, 173],
    [['cup1', 'cup2'], 810, -310],
    [['jar'], -TO_PANTRY, 9],
    [['trunk'], 350, 0],
  ]

  describe.each(HANDLES)('moved by %s', (_handle, start) => {
    it.each([
      ['kept boxes side by side in plan', stacked],
      ['no kept box', bare],
    ])('%s: every move leaves the drawing that the same move leaves in the flat view, which never crosses, and writes no layer', (_name, make) => {
      const toLayer = vi.spyOn(useDoc.getState(), 'moveNodesToLayer')
      const left = (picked: readonly ID[], x: number, z: number, viewMode: '2d' | '3d'): string => {
        open(make(), picked)
        useUI.setState({ viewMode })
        const held = hold(start)
        held.to(x / 2, {}, z / 2)
        held.to(x, {}, z)
        held.letGo()
        return drawing()
      }
      for (const [picked, x, z] of MOVES) expect(left(picked, x, z, '3d')).toBe(left(picked, x, z, '2d'))
      expect(toLayer).not.toHaveBeenCalled()
      toLayer.mockRestore()
    })
  })
})

describe.each(HANDLES)('a zone moved by %s with a later phase in hand', (_handle, start) => {
  const { pilot, scale } = FIXTURE_PHASES

  it('stands there from that phase on and carries what that phase draws in it; earlier phases draw all of it as they did, in one step of Undo', () => {
    for (const phase of [pilot, scale]) {
      open(yardFixture(), [YARD])
      pressPhase(phase)
      const was = doc()
      const held = hold(start)
      held.to(40, KEEP)
      held.letGo(KEEP)
      expect(yardCarriedBreaks(was, doc(), phase, { x: 40, z: 0 }), phase).toEqual([])
      expect(steps(), phase).toBe(1)
      expect(said(), phase).toEqual([])
    }
  })

  it('with Option it copies the zone with what that phase draws in it: a shape that the phase has gone is not copied', () => {
    open(yardFixture(), [YARD, 'n_ticket'])
    pressPhase(scale)
    const was = doc()
    const held = hold(start)
    held.to(40, { ...KEEP, ...OPTION })
    held.letGo({ ...KEEP, ...OPTION })
    const copies = Object.values(doc().nodes).filter((shape) => !was.nodes[shape.id])
    // The two that were selected and the four that "Scale" draws in the yard.
    expect(copies).toHaveLength(6)
    expect(copies.filter((shape) => shape.until !== undefined)).toEqual([])
    expect(doc().nodes[SKIP]).toBe(was.nodes[SKIP])
  })
})
