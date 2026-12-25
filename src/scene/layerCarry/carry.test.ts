import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fromAboveSays, layerCarrySays, sendShapes } from '../../commands/layerSend'
import { pressPhase } from '../../commands/phaseShownTestkit'
import { toggleSolo } from '../../commands/solo'
import { BALE, BOLTED, HONEST_DRAWINGS, KEG, LINE, QUAY, QUAY_TAKES, quayFixture, quayOfNoPhase, quayWithoutLater, SPARE, SPENT, stageAtRest, TUB } from '../../commands/zoneQuayTestkit'
import type { HonestDrawing } from '../../commands/zoneQuayTestkit'
import { createDocument, createEdge, createLayer, createNode } from '../../model/defaults'
import { keepSheetBox } from '../../model/layerSheet'
import { thereIn } from '../../model/phases'
import { FIXTURE_PHASES } from '../../model/phasesFixture'
import { keepBeside } from '../../model/storey'
import type { ArchDocument, ID } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { isNodeShown } from '../../store/selectors'
import { useUI } from '../../store/uiStore'
import { takenToLayer } from '../handles/ridersInZone'
import type { Gesture } from '../interaction/gesture'
import { createMoveGesture } from '../interaction/gestures/move'
import type { Mods, PointerSample, PressInfo } from '../interaction/pointer'
import { useVisuals } from '../interaction/visuals'
import { moveSet } from '../interaction/zones'
import { resetLayerMotion } from '../layerMotion/motion'
import { alongTheStack, carryBarSentence, carryPull, useLayerCarry } from './carry'
import type { Held } from './feel'
import { platesOf } from './plates'
import { ladderOf, rungAt } from './rungs'

/**
 * The carry on stand-in cameras, each without perspective, one pixel a unit across the screen:
 *
 * - 'tilted' looks from the front and from above: a point (x, y, z) is at the pixel (x, 300 - 0.4 y + 0.5 z), so
 *   the stack runs straight up the screen, 0.4 px a unit (sheets 240 apart stand 96 px apart), and a layer's depth
 *   runs down it.
 * - 'rolled' looks at the stack lying on its side: the stack runs to the right across the screen.
 *
 * One that stands NEAR the stack: 'near' is 'tilted' with the stack running toward the camera, so a unit of height
 * is longer on the screen the higher it is (0.4 px at the ground, 0.6 px a storey up, 0.8 px two storeys up).
 *
 * And one WITH perspective: 'above' looks straight down from 1,200 units over the middle of the window (640,
 * 360), as the Top view does. A point on the ground (x, 0, z) is at the pixel (x, z). In the middle the stack is
 * a point; toward the edges it leans outward, so at the top edge it runs straight up the screen, and the
 * pointer's own sight line is slanted there (its sine is under the bound that the middle's is over).
 *
 * Everything else is the real thing: the stores, the move gesture, the one move of commands/layerSend.ts.
 */
const camera = vi.hoisted(() => ({ view: 'tilted' as 'tilted' | 'near' | 'above' | 'rolled' }))
const EYE = { x: 640, z: 360, height: 1200 }

vi.mock('../bridge', async (original) => ({
  ...(await original<typeof import('../bridge')>()),
  pointerRay: (x: number, y: number) => {
    if (camera.view !== 'above') return { origin: { x, y: 1000, z: 2000 }, direction: { x: 0, y: -0.5, z: -Math.sqrt(0.75) } }
    const length = Math.hypot(x - EYE.x, EYE.height, y - EYE.z)
    return { origin: { x: EYE.x, y: EYE.height, z: EYE.z }, direction: { x: (x - EYE.x) / length, y: -EYE.height / length, z: (y - EYE.z) / length } }
  },
  screenToPlane: (x: number, y: number, planeY: number) =>
    camera.view === 'above' ? { x, y: planeY, z: y } : { x, y: planeY, z: (y - 300 + 0.4 * planeY) / 0.5 },
  worldToScreen: (p: { x: number; y: number; z: number }) => {
    if (camera.view === 'above') {
      const near = EYE.height / (EYE.height - p.y)
      return { x: EYE.x + (p.x - EYE.x) * near, y: EYE.z + (p.z - EYE.z) * near, behind: false }
    }
    if (camera.view === 'rolled') return { x: p.x + 0.4 * p.y, y: 300 + 0.5 * p.z, behind: false }
    if (camera.view === 'near') return { x: p.x, y: 300 - 0.4 * p.y * (1 + p.y / 960) + 0.5 * p.z, behind: false }
    return { x: p.x, y: 300 - 0.4 * p.y + 0.5 * p.z, behind: false }
  },
}))
vi.mock('../interaction/stage', () => ({
  stageElement: () => ({ getBoundingClientRect: () => ({ left: 0, top: 0, width: 1280, height: 720 }) }),
  stageOrigin: () => ({ left: 0, top: 0 }),
  isOverStage: () => true,
}))

/**
 * What the carry tells the keeper of shapes on their way, call by call, with the layer the document has the shape
 * `a` on at that moment. The keeper itself is the real one; no stage is mounted, so no act follows a send here:
 * this file holds what is told and in which order, scene/layerMotion/hold.test.ts what the keeper draws of it.
 */
interface Told {
  call: 'hold' | 'let go'
  way: string | null
  /** How much of a spring's way past its place is to be drawn. */
  swing: number | undefined
  ids: ID[]
  held: Map<ID, Held> | null
  layerOfA: ID | undefined
}
const keeper = vi.hoisted(() => ({ told: [] as Told[] }))

vi.mock('../layerMotion/motion', async (original) => {
  const real = await original<typeof import('../layerMotion/motion')>()
  const layerOfA = () => useDoc.getState().doc.nodes.a?.layerId
  return {
    ...real,
    holdShapes: (...args: Parameters<typeof real.holdShapes>) => {
      keeper.told.push({ call: 'hold', way: args[1], swing: args[3], ids: [...args[0].keys()], held: new Map(args[0]), layerOfA: layerOfA() })
      real.holdShapes(...args)
    },
    letGoOfShapes: (...args: Parameters<typeof real.letGoOfShapes>) => {
      keeper.told.push({ call: 'let go', way: args[1], swing: args[3], ids: [...args[0]], held: null, layerOfA: layerOfA() })
      real.letGoOfShapes(...args)
    },
  }
})

/** How often the carry asked what a move to another layer takes; the asker itself is the real one. */
const riders = vi.hoisted(() => ({ asked: 0 }))

vi.mock('../handles/ridersInZone', async (original) => {
  const real = await original<typeof import('../handles/ridersInZone')>()
  return {
    ...real,
    takenToLayer: (...args: Parameters<typeof real.takenToLayer>) => {
      riders.asked += 1
      return real.takenToLayer(...args)
    },
  }
})

const NONE: Mods = { shift: false, alt: false, mod: false }
const SHIFT: Partial<Mods> = { shift: true }

function at(x: number, y: number, mods: Partial<Mods> = {}): PointerSample {
  return { clientX: x, clientY: y, mods: { ...NONE, ...mods } }
}

const doc = () => useDoc.getState().doc
const node = (id: ID) => doc().nodes[id]
const undoSteps = () => useDoc.getState().past.length
const selected = () => useUI.getState().selection.nodeIds
const carry = () => useLayerCarry.getState().carry
const toasts = () => useUI.getState().toasts.map((t) => t.message)
/** What the keeper was told, in short: each call with its way. */
const told = () => keeper.told.map(({ call, way }) => [call, way])
/** How far over its place the keeper was last told to hold a shape. */
const heldLast = (id: ID): Held | undefined => keeper.told.findLast((one) => one.call === 'hold' && one.held?.has(id))?.held?.get(id)

/**
 * Three layers 240 apart, bottom to top "Base" (the ground), "Mid" and "Top". On Mid: `a` (the shape in hand)
 * and `b`, joined; on Top: `t`, over `a`; on Base: a zone `z` with the shape `in` standing in it.
 */
function load(): void {
  const fresh: ArchDocument = createDocument('Carry')
  fresh.settings.shapeTheme = 'classic'
  fresh.layers = [createLayer('Base', 0, 'base'), createLayer('Mid', 1, 'mid'), createLayer('Top', 2, 'top')]
  fresh.groundLayerId = 'base'
  for (const shape of [
    createNode({ id: 'a', layerId: 'mid', x: 0, z: 0 }),
    createNode({ id: 'b', layerId: 'mid', x: 400, z: 0 }),
    createNode({ id: 't', layerId: 'top', x: 0, z: 0 }),
    createNode({ id: 'z', layerId: 'base', kind: 'zone', x: 800, z: 0, size: { width: 500, depth: 300 } }),
    createNode({ id: 'in', layerId: 'base', x: 800, z: 0 }),
  ]) {
    fresh.nodes[shape.id] = shape
  }
  fresh.edges.ab = createEdge({ id: 'ab', source: 'a', target: 'b' })
  useDoc.getState().setDocument(fresh)
  useUI.setState({
    tool: 'select',
    placing: null,
    selection: { nodeIds: [], edgeIds: [] },
    activeLayerId: 'mid',
    viewMode: '3d',
    focusLayerIds: [],
    ghostLayerIds: [],
    soloRestore: null,
    shownNodeIds: null,
    diagramTransition: null,
    editing: null,
    gesture: null,
    toasts: [],
    showUI: true,
    panels: { layers: true, inspector: true },
  })
  useVisuals.setState({ marquee: null, guides: [], ghost: null, connection: null, dotHostId: null, hotDot: null, carriedTo: null })
  useLayerCarry.setState({ carry: null, toldFromAbove: false })
}

beforeEach(() => {
  camera.view = 'tilted'
  load()
  resetLayerMotion()
  keeper.told = []
  vi.unstubAllGlobals()
})

/** Where a shape's place on its sheet is on the tilted camera's screen. */
function onScreen(id: ID): { x: number; y: number } {
  const { position, layerId } = node(id)
  const height = doc().layers.findIndex((l) => l.id === layerId) * 240
  return { x: position.x, y: 300 - 0.4 * height + 0.5 * position.z }
}

/** A press on a shape as the controller makes it: the move gesture, with the carry before it, and every call the move gesture hears. */
function pressOn(id: ID, mods: Partial<Mods> = SHIFT, where = onScreen(id)) {
  const press: PressInfo = { ...at(where.x, where.y, mods), pointerId: 1, pointerType: 'mouse' }
  const inner = createMoveGesture(press, id, null)
  const heard: Array<[call: string, sample?: PointerSample]> = []
  const listening: Gesture = {
    pointerId: inner.pointerId,
    pending: false,
    get ownsCamera() {
      return inner.ownsCamera
    },
    get dragging() {
      return inner.dragging
    },
    move: (p) => (heard.push(['move', p]), inner.move(p)),
    release: (p) => (heard.push(['release', p]), inner.release(p)),
    cancel: () => (heard.push(['cancel']), inner.cancel()),
    interrupt: () => (heard.push(['interrupt']), inner.interrupt()),
    modifiers: (p) => (heard.push(['modifiers', p]), inner.modifiers?.(p)),
  }
  const gesture = alongTheStack(press, id, listening)
  /** The pointer, so many px to the right of and up the screen from the press. */
  const to = (right: number, up: number, held: Partial<Mods> = mods): PointerSample => at(where.x + right, where.y - up, held)
  return { gesture, heard, to }
}

describe('Shift and a drag up or down the screen, in the 3D view', () => {
  it('tells the move gesture nothing while the choice is open, and writes nothing', () => {
    const { gesture, heard, to } = pressOn('a')
    const before = doc()
    gesture.move(to(0, 2))
    expect(heard.map(([call]) => call)).toEqual(['move'])
    gesture.move(to(0, 5))
    gesture.move(to(1, 11))
    expect(heard).toHaveLength(1)
    expect(gesture.dragging).toBe(true)
    expect(carry()).toBeNull()
    expect(doc()).toBe(before)
  })

  it('becomes a carry 12 px up the screen: the shape stays on its layer until the pointer is past half way', () => {
    const { gesture, to } = pressOn('a')
    gesture.move(to(0, 12))
    expect(carry()).toMatchObject({ nodeId: 'a', plan: { steps: 0, lead: { from: { id: 'mid' }, stays: true } }, wordsAt: { x: 0, y: 240, z: 0 } })
    expect(useUI.getState().gesture).toBe('move')
    // The next sheet stands 96 px up: the target changes 8 px past half way.
    gesture.move(to(0, 55))
    expect(carry()?.plan.steps).toBe(0)
    gesture.move(to(0, 56))
    // The words stay where they stood: beside the shape's place on its own sheet for the whole carry, so that they
    // never leap (before, they stood at the sheet the shape would land on, and went there in one frame).
    expect(carry()).toMatchObject({ plan: { steps: 1, lead: { to: { id: 'top' }, stays: false } }, wordsAt: { x: 0, y: 240, z: 0 } })
  })

  it('goes down the stack as it goes up it', () => {
    const { gesture, to } = pressOn('a')
    gesture.move(to(0, -60))
    // The words at the shape's own sheet here too (the case above says why).
    expect(carry()).toMatchObject({ plan: { steps: -1, lead: { to: { id: 'base' } } }, wordsAt: { y: 240 } })
  })

  it('stands the words at the shape own sheet also where the sheet it would land on is far up the screen and nearer the camera', () => {
    camera.view = 'near'
    const { gesture, to } = pressOn('a')
    // The sheet of Top stands 168 px up the screen. The words no longer go there (the case above says why), so no
    // px are turned into units for them any more.
    gesture.move(to(0, 70))
    expect(carry()?.plan.steps).toBe(1)
    expect(carry()?.wordsAt).toEqual({ x: 0, y: 240, z: 0 })
  })

  it('offers one layer past the end of the stack, however far the pointer goes', () => {
    const { gesture, to } = pressOn('a')
    gesture.move(to(0, 150))
    expect(carry()?.plan).toMatchObject({ steps: 2, makes: 'above', lead: { to: 'new' } })
    gesture.move(to(0, 900))
    expect(carry()?.plan.steps).toBe(2)
    gesture.move(to(0, -900))
    expect(carry()?.plan).toMatchObject({ steps: -2, makes: 'below' })
  })

  it('writes nothing while it lasts: no document, no undo step, no layer in hand', () => {
    const { gesture, to } = pressOn('a')
    const before = doc()
    for (const up of [12, 60, 150, 40, -70]) gesture.move(to(0, up))
    expect(doc()).toBe(before)
    expect(undoSteps()).toBe(0)
    expect(useUI.getState().activeLayerId).toBe('mid')
  })

  it('gives the status bar its sentence for as long as it lasts, and none at rest', () => {
    const { gesture, to } = pressOn('a')
    const barSays = () => carryBarSentence(useLayerCarry.getState())
    expect(barSays()).toBeNull()
    gesture.move(to(0, 12))
    expect(barSays()).toBe('Stays on “Mid”. Esc puts it back.')
    gesture.move(to(0, 60))
    expect(barSays()).toBe('Moves to “Top”. Let go to do it. Esc puts it back.')
    gesture.release(to(0, 60))
    expect(barSays()).toBeNull()
  })

  it('lands the shape when the button is let go: on the layer above, where it stood, its connector with it, in one undo step', () => {
    const { gesture, heard, to } = pressOn('a')
    const { position } = node('a')
    const edges = doc().edges
    gesture.move(to(0, 60))
    expect(gesture.release(to(0, 60))).toBe('done')
    expect(node('a')).toMatchObject({ layerId: 'top', position })
    expect(doc().edges).toBe(edges)
    expect(useUI.getState().activeLayerId).toBe('top')
    expect(carry()).toBeNull()
    expect(undoSteps()).toBe(1)
    useDoc.getState().undo()
    expect(node('a').layerId).toBe('mid')
    expect(heard).toEqual([])
    expect(selected()).toEqual(['a'])
  })

  it('steps over the sheets where they stand with room under a layer: the layer above is twice as far up the screen, its plate is lit at the height it is drawn at, and the shape lands on it', () => {
    useDoc.getState().setLayerGap('top', 240)
    const { gesture, to } = pressOn('a')
    // With no room the pointer would be past half way to Top here: Top now stands 192 px up the screen.
    gesture.move(to(0, 60))
    expect(carry()?.plan.steps).toBe(0)
    gesture.move(to(0, 150))
    expect(carry()).toMatchObject({ plan: { steps: 1, lead: { to: { id: 'top' }, stays: false } } })
    expect(platesOf(doc(), carry()!.plan).map((plate) => plate.height)).toEqual([720])
    expect(gesture.release(to(0, 150))).toBe('done')
    expect(node('a').layerId).toBe('top')
    expect(useDoc.getState().layerGaps()).toEqual({ top: 240 })
    expect(undoSteps()).toBe(1)
  })

  it('makes the layer past the top and lands the shape on it, both in one undo step', () => {
    // A layer that loses its last shape goes by itself, as a step of its own (model/layersLeft.ts): that is not what this holds, so a shape stays on top.
    useDoc.getState().apply((d) => void (d.nodes.stays = createNode({ id: 'stays', layerId: 'top', x: 400, z: 0 })), { history: false })
    const { gesture, to } = pressOn('t')
    gesture.move(to(0, 300))
    gesture.release(to(0, 300))
    expect(doc().layers.map((l) => l.name)).toEqual(['Base', 'Mid', 'Top', 'Layer 4'])
    expect(node('t').layerId).toBe(doc().layers[3].id)
    expect(toasts()).toEqual(['Made the layer “Layer 4” and moved 1 shape to it.'])
    useDoc.getState().undo()
    expect(doc().layers).toHaveLength(3)
    expect(node('t').layerId).toBe('top')
  })

  it('lands nothing where the pointer is back at the shape own layer: nothing to undo', () => {
    const { gesture, heard, to } = pressOn('a')
    gesture.move(to(0, 60))
    gesture.move(to(0, 10))
    expect(carry()?.plan.steps).toBe(0)
    gesture.release(to(0, 10))
    expect([node('a').layerId, undoSteps(), carry()]).toEqual(['mid', 0, null])
    expect(heard).toEqual([])
    expect(selected()).toEqual(['a'])
  })

  it('lands nothing on Escape', () => {
    const { gesture, heard, to } = pressOn('a')
    const before = doc()
    gesture.move(to(0, 60))
    gesture.cancel()
    expect([doc(), undoSteps(), carry()]).toEqual([before, 0, null])
    expect(heard).toEqual([])
    expect(selected()).toEqual(['a'])
  })

  it('lands nothing when the window loses focus', () => {
    const { gesture, heard, to } = pressOn('a')
    const before = doc()
    gesture.move(to(0, 60))
    gesture.interrupt()
    expect([doc(), undoSteps(), carry()]).toEqual([before, 0, null])
    expect(heard).toEqual([])
    expect(selected()).toEqual(['a'])
  })

  it('goes on and lands when Shift is let go before the button, whatever keys go down meanwhile: the move gesture hears of none', () => {
    const { gesture, heard, to } = pressOn('a')
    gesture.move(to(0, 30))
    gesture.modifiers?.(to(0, 30, NONE))
    gesture.modifiers?.(to(0, 30, { alt: true, mod: true }))
    gesture.move(to(0, 60, NONE))
    expect(carry()?.plan.steps).toBe(1)
    gesture.release(to(0, 60, NONE))
    expect(node('a').layerId).toBe('top')
    expect(heard).toEqual([])
  })

  it('carries all that is selected, a shape added by the Shift press among it, and says how many before it lands', () => {
    useUI.getState().select({ nodeIds: ['t'], edgeIds: [] })
    const { gesture, to } = pressOn('a')
    expect(selected()).toEqual(['t', 'a'])
    gesture.move(to(0, 60))
    expect(carry()?.plan.groups.flatMap((g) => g.ids).sort()).toEqual(['a', 't'])
    expect(carry()?.plan.makes).toBe('above')
    gesture.release(to(0, 60))
    expect(node('a').layerId).toBe('top')
    expect(node('t').layerId).toBe(doc().layers[3].id)
    expect(undoSteps()).toBe(1)
  })

  it('takes what stands in a selected zone, and the zone alone with Control held as the carry begins', () => {
    const withIt = pressOn('z')
    withIt.gesture.move(withIt.to(0, 60))
    withIt.gesture.release(withIt.to(0, 60))
    expect([node('z').layerId, node('in').layerId]).toEqual(['mid', 'mid'])

    load()
    const alone = pressOn('z', { shift: true, mod: true })
    alone.gesture.move(alone.to(0, 60))
    alone.gesture.release(alone.to(0, 60))
    expect([node('z').layerId, node('in').layerId]).toEqual(['mid', 'base'])
  })

  it('says through its plan that a locked layer keeps the shape, and lands nothing there', () => {
    useDoc.getState().updateLayer('top', { locked: true })
    const before = undoSteps()
    const { gesture, to } = pressOn('a')
    gesture.move(to(0, 60))
    expect(carry()?.plan).toMatchObject({ locked: { id: 'top' }, lead: { stays: true } })
    gesture.release(to(0, 60))
    expect([node('a').layerId, undoSteps()]).toEqual(['mid', before])
  })

  it('promises that a hidden layer will be shown, and not while one layer is shown alone: the solo follows the shape', () => {
    useDoc.getState().updateLayer('top', { visible: false })
    const hidden = pressOn('a')
    hidden.gesture.move(hidden.to(0, 60))
    expect(carry()?.plan.shows.map((layer) => layer.id)).toEqual(['top'])
    hidden.gesture.cancel()

    toggleSolo()
    expect(doc().layers.map((layer) => layer.visible)).toEqual([false, true, false])
    const alone = pressOn('a')
    alone.gesture.move(alone.to(0, 60))
    expect(carry()?.plan).toMatchObject({ shows: [], lead: { to: { id: 'top' }, stays: false } })
  })
})

describe('where layers stand side by side: one rung a floor', () => {
  /**
   * The stack of `load` with "Side" beside "Mid", on one floor 240 up: the sheet of Mid lies about x 0 and that of
   * Side about x 600. On Side: `s`; on Base, under the sheet of Side: `g`; on Top, over it: `u`.
   */
  beforeEach(() => {
    const split = structuredClone(doc())
    const side = createLayer('Side', 3, 'side')
    keepBeside(side, true)
    keepSheetBox(side, { x: 600, z: 0, width: 400, depth: 400 })
    keepSheetBox(split.layers[1], { x: 0, z: 0, width: 400, depth: 400 })
    split.layers.splice(2, 0, side)
    for (const [id, layerId] of [
      ['s', 'side'],
      ['g', 'base'],
      ['u', 'top'],
    ]) {
      split.nodes[id] = createNode({ id, layerId, x: 600, z: 0 })
    }
    useDoc.getState().setDocument(split)
  })

  /** A press on a shape that stands on the floor `floor` of the stack, the ground 0. */
  const pressOnFloor = (id: ID, floor: number) => pressOn(id, SHIFT, { x: node(id).position.x, y: 300 - 0.4 * 240 * floor })

  it('goes from a layer with a mate to the floor above, past half way to its sheet: no rung stands for the mate', () => {
    const { gesture, to } = pressOnFloor('a', 1)
    gesture.move(to(0, 12))
    gesture.move(to(0, 40))
    expect(carry()?.plan).toMatchObject({ steps: 0, lead: { stays: true } })
    gesture.move(to(0, 56))
    expect(carry()?.plan).toMatchObject({ steps: 1, lead: { to: { id: 'top' } } })
    expect(heldLast('a')?.layers).toBeCloseTo(1, 0)
    gesture.release(to(0, 56))
    expect(node('a').layerId).toBe('top')
  })

  it('goes from the mate down to the floor below', () => {
    const { gesture, to } = pressOnFloor('s', 1)
    gesture.move(to(0, -60))
    expect(carry()?.plan).toMatchObject({ steps: -1, lead: { to: { id: 'base' } } })
    gesture.release(to(0, -60))
    expect(node('s').layerId).toBe('base')
  })

  it('offers a layer past the top two floors up, not three layers up', () => {
    const { gesture, to } = pressOnFloor('a', 1)
    gesture.move(to(0, 150))
    expect(carry()?.plan).toMatchObject({ steps: 2, makes: 'above', lead: { to: 'new' } })
  })

  it.each([
    ['up from the floor below', 'g', 0, 60],
    ['down from the floor above', 'u', 2, -60],
  ])('lands a shape on the layer of the floor whose sheet holds its middle, %s, in one undo step', (_way, id, floor, up) => {
    const { gesture, to } = pressOnFloor(id, floor)
    gesture.move(to(0, up))
    expect(carry()?.plan).toMatchObject({ steps: Math.sign(up), lead: { to: { id: 'side' } } })
    expect(heldLast(id)?.units).toBeCloseTo(Math.sign(up) * 240, -2)
    const steps = undoSteps()
    gesture.release(to(0, up))
    expect(node(id).layerId).toBe('side')
    expect(undoSteps()).toBe(steps + 1)
  })

  it.each([
    ['up from the floor below', 'base', 0, 60],
    ['down from the floor above', 'top', 2, -60],
  ])('holds a shape over the open ground beside the two sheets at that floor, %s, and makes an island there in one undo step', (_way, layerId, floor, up) => {
    useDoc.getState().apply((draft) => {
      draft.nodes.o = createNode({ id: 'o', layerId, x: 300, z: 600 })
    })
    const { gesture, to } = pressOnFloor('o', floor)
    gesture.move(to(0, up))
    expect(carry()?.plan).toMatchObject({ steps: Math.sign(up), makes: { floor: 1, box: { x: 300, z: 600, width: 400, depth: 320 } }, lead: { to: 'new' } })
    expect(heldLast('o')?.units).toBeCloseTo(Math.sign(up) * 240, -2)
    expect(heldLast('o')?.layers).toBeCloseTo(Math.sign(up), 0)
    const [steps, before] = [undoSteps(), doc()]
    expect(before.layers).toHaveLength(4)
    gesture.release(to(0, up))
    expect(undoSteps()).toBe(steps + 1)
    expect(doc().layers.map((layer) => layer.id)).toEqual(['base', 'mid', 'side', node('o').layerId, 'top'])
    expect(doc().layers[3]).toMatchObject({ beside: true, sheetX: 300, sheetWidth: 400 })
    useDoc.getState().undo()
    expect(doc()).toBe(before)
  })

  it('writes nothing while the shape is held over the open ground, and lands nothing on Escape', () => {
    useDoc.getState().apply((draft) => {
      draft.nodes.o = createNode({ id: 'o', layerId: 'base', x: 300, z: 600 })
    })
    const before = doc()
    const { gesture, to } = pressOnFloor('o', 0)
    gesture.move(to(0, 60))
    expect(carry()?.plan.makes).toMatchObject({ floor: 1 })
    expect(doc()).toBe(before)
    gesture.cancel()
    expect([carry(), doc()]).toEqual([null, before])
  })
})

describe('the shape comes with the hand: what the carry tells the keeper of shapes on their way', () => {
  it('leans the shape from the click allowance on, further as the pointer goes on, and stands its handles down', () => {
    const { gesture, heard, to } = pressOn('a')
    const before = doc()
    gesture.move(to(0, 2))
    expect(told()).toEqual([])
    gesture.move(to(0, 5))
    // The first hold with no wobble; then the held place moves with the hand.
    expect(told()).toEqual([['hold', 'plain']])
    expect(useUI.getState().gesture).toBe('move')
    const first = heldLast('a')!
    gesture.move(to(1, 11))
    expect(told()).toEqual([
      ['hold', 'plain'],
      ['hold', null],
    ])
    expect(heldLast('a')!.units).toBeGreaterThan(first.units)
    expect(first.units).toBeGreaterThan(0)
    expect(first.layers).toBeCloseTo(first.units / 240, 9)
    expect(carryPull()).toMatchObject({ toward: 1, pastEnd: false, rung: 2 })
    // The choice is open still: the move gesture heard of the click allowance alone, and nothing is written.
    expect(heard).toHaveLength(1)
    expect([carry(), doc()]).toEqual([null, before])
  })

  it('leans down the stack as up it', () => {
    const { gesture, to } = pressOn('a')
    gesture.move(to(0, -6))
    expect(heldLast('a')!.units).toBeLessThan(0)
    expect(carryPull()?.toward).toBe(-1)
    // And no pull is left once the gesture is over.
    gesture.cancel()
    expect(carryPull()).toBeNull()
  })

  it('leans nothing on a travel along the layer: Shift and a drag sideways is the move gesture own, as before', () => {
    const { gesture, to } = pressOn('a')
    for (const p of [to(5, 0), to(9, 1), to(11, 4), to(30, 5)]) gesture.move(p)
    expect(told()).toEqual([])
    expect(carryPull()).toBeNull()
  })

  it('lets go of a lean that the choice turns into a move, before the move gesture hears of it', () => {
    const { gesture, heard, to } = pressOn('a')
    gesture.move(to(1, 8))
    gesture.move(to(12, 9))
    expect(told()).toEqual([
      ['hold', 'plain'],
      ['let go', 'plain'],
    ])
    expect(heard.map(([call]) => call)).toEqual(['move'])
    expect(carryPull()).toBeNull()
  })

  it('lets go of a lean when the pointer leaves the way of a carry before the choice, and takes it up again', () => {
    const { gesture, to } = pressOn('a')
    for (const p of [to(0, 5), to(6, 5), to(1, 9)]) gesture.move(p)
    expect(told()).toEqual([
      ['hold', 'plain'],
      ['let go', 'plain'],
      ['hold', 'plain'],
    ])
  })

  it.each([
    ['Shift is let go', (gesture: Gesture, p: PointerSample) => gesture.modifiers?.({ ...p, mods: NONE })],
    ['the button is let go', (gesture: Gesture, p: PointerSample) => gesture.release(p)],
    ['Escape comes', (gesture: Gesture) => gesture.cancel()],
    ['the window is lost', (gesture: Gesture) => gesture.interrupt()],
  ])('lets go of a lean when %s before the choice', (_name, end) => {
    const { gesture, to } = pressOn('a')
    gesture.move(to(0, 8))
    end(gesture, to(0, 8))
    expect(told()).toEqual([
      ['hold', 'plain'],
      ['let go', 'plain'],
    ])
  })

  it('tells the keeper at every move of the pointer, and writes the store only when another layer holds the shape', () => {
    const { gesture, to } = pressOn('a')
    let writes = 0
    const stop = useLayerCarry.subscribe(() => (writes += 1))
    for (const up of [12, 20, 30, 40, 55]) gesture.move(to(0, up))
    // The first is the choice: every carried shape joins by a spring. Then the held place moves with the hand.
    expect(told()).toEqual([['hold', 'spring'], ...Array<[string, null]>(4).fill(['hold', null])])
    expect(writes).toBe(1)
    // 56 px: the layer lets go, and the layer above holds the shape from its far side, a little short of it.
    gesture.move(to(0, 56))
    expect(told().at(-1)).toEqual(['hold', 'spring'])
    expect(writes).toBe(2)
    expect(heldLast('a')!.units).toBeGreaterThan(240 - 60)
    expect(heldLast('a')!.units).toBeLessThan(240)
    expect(carryPull()).toMatchObject({ toward: -1, rung: 3 })
    // At the layer's rung the shape stands on it, to the bit.
    gesture.move(to(0, 96))
    expect(heldLast('a')).toEqual({ units: 240, layers: 1 })
    stop()
  })

  it('writes nothing of it: the document and the undo stack are as they were while the shape is held', () => {
    const { gesture, to } = pressOn('a')
    const before = doc()
    for (const up of [5, 12, 60, 150, 40, -70]) gesture.move(to(0, up))
    expect([doc(), undoSteps()]).toEqual([before, 0])
  })

  it('holds every carried shape by the same pull, each over its own sheets', () => {
    useUI.getState().select({ nodeIds: ['t'], edgeIds: [] })
    const { gesture, to } = pressOn('a')
    gesture.move(to(0, 30))
    expect(keeper.told.at(-1)?.ids.sort()).toEqual(['a', 't'])
    expect(heldLast('t')).toEqual(heldLast('a'))
    // One layer up: `a` under the sheet of Top, `t` as far under the layer to be.
    gesture.move(to(0, 70))
    expect(heldLast('t')!.units).toBeCloseTo(heldLast('a')!.units, 9)
    expect(heldLast('a')!.layers).toBeGreaterThan(0.75)
  })

  // A plan lists only the shapes that go: the outline of a shape whose own layer still holds it is drawn from this.
  it('names every shape it holds from the choice on, also while none of them goes', () => {
    useUI.getState().select({ nodeIds: ['t'], edgeIds: [] })
    const { gesture, to } = pressOn('a')
    gesture.move(to(0, 30))
    expect(carry()?.plan.steps).toBe(0)
    expect([...(carry()?.carried ?? [])].sort()).toEqual(['a', 't'])
  })

  it('says with the pull what letting go would do once the layer ahead had taken the shape; nothing before the choice or past an end', () => {
    const { gesture, to } = pressOn('a')
    gesture.move(to(0, 6))
    expect(carryPull()?.ahead).toBeNull()
    gesture.move(to(0, 30))
    expect(carryPull()?.ahead).toMatchObject({ steps: 1, lead: { to: { id: 'top' } } })
    gesture.move(to(0, 290))
    expect(carryPull()).toMatchObject({ pastEnd: true, ahead: null })
  })

  it('holds a shape that a locked layer keeps on its own layer, with no give', () => {
    useDoc.getState().updateLayer('top', { locked: true })
    const { gesture, to } = pressOn('a')
    gesture.move(to(0, 40))
    expect(heldLast('a')!.units).toBeGreaterThan(0)
    gesture.move(to(0, 60))
    expect(told().at(-1)).toEqual(['hold', 'spring'])
    expect(heldLast('a')).toEqual({ units: 0, layers: 0 })
  })

  it('lets go of every hold before the send, as a travel that the send goes on from', () => {
    useUI.getState().select({ nodeIds: ['t'], edgeIds: [] })
    const { gesture, to } = pressOn('a')
    gesture.move(to(0, 60))
    gesture.release(to(0, 60))
    const last = keeper.told.at(-1)!
    expect([last.call, last.way, [...last.ids].sort()]).toEqual(['let go', 'travel', ['a', 't']])
    // The keeper was told while the document still had the shape on its layer: the send came after.
    expect([last.layerOfA, node('a').layerId]).toEqual(['mid', 'top'])
    expect(carryPull()).toBeNull()
  })

  it('holds a shape lifted off its sheet by the sheets alone: at the layer its hold is that layer, whole', () => {
    useDoc.getState().updateNode('a', { lift: 60 })
    const { gesture, to } = pressOn('a')
    gesture.move(to(0, 96))
    expect(heldLast('a')).toEqual({ units: 240, layers: 1 })
    gesture.release(to(0, 96))
    expect(told().at(-1)).toEqual(['let go', 'travel'])
    expect(node('a')).toMatchObject({ layerId: 'top', lift: 60 })
  })

  it.each([
    ['the button is let go back at the shape own layer', (gesture: Gesture, p: PointerSample) => gesture.release(p), 10],
    ['Escape comes', (gesture: Gesture) => gesture.cancel(), 60],
    ['the window is lost', (gesture: Gesture) => gesture.interrupt(), 60],
  ])('springs the shapes back where nothing is sent: %s', (_name, end, up) => {
    const { gesture, to } = pressOn('a')
    gesture.move(to(0, 60))
    gesture.move(to(0, up))
    end(gesture, to(0, up))
    expect(told().at(-1)).toEqual(['let go', 'spring'])
    expect([node('a').layerId, undoSteps(), carry(), carryPull()]).toEqual(['mid', 0, null, null])
  })

  it('lets a short flight swing whole and keeps a long one from swinging more than 12 px, the release and the spring back alike', () => {
    const near = pressOn('a')
    near.gesture.move(near.to(0, 56))
    expect(keeper.told.at(-1)).toMatchObject({ way: 'spring', swing: 1 })
    near.gesture.cancel()

    // The sheets 360 px apart on the screen: the shape flies some 310 px when its layer lets go, and as far back on Escape.
    load()
    useDoc.getState().updateSettings({ layerSpacing: 900 })
    const far = pressOn('a')
    far.gesture.move(far.to(0, 68))
    expect(keeper.told.at(-1)?.way).toBe('spring')
    expect(keeper.told.at(-1)?.swing).toBeCloseTo(12 / (0.125 * 313), 1)
    far.gesture.cancel()
    expect(keeper.told.at(-1)).toMatchObject({ call: 'let go', way: 'spring' })
    expect(keeper.told.at(-1)?.swing).toBeCloseTo(12 / (0.125 * 337), 1)
  })

  it('still follows the hand for a person who asked for less motion, and does everything else at once', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }))
    const { gesture, to } = pressOn('a')
    for (const up of [5, 8, 12, 30, 60]) gesture.move(to(0, up))
    gesture.release(to(0, 60))
    expect(told()).toEqual([
      ['hold', 'at once'],
      ['hold', null],
      ['hold', 'at once'],
      ['hold', null],
      ['hold', 'at once'],
      ['hold', null],
      ['let go', 'at once'],
    ])
    expect(node('a').layerId).toBe('top')
  })

  /** Where the document has the shape `a` after a letting go, for the steps the ladder alone names. */
  const LANDS: Record<number, [layer: string, index: number]> = { [-2]: ['Layer 4', 0], [-1]: ['Base', 0], 0: ['Mid', 1], 1: ['Top', 2], 2: ['Layer 4', 3] }
  // On the tilted camera the sheets stand 96 px apart at the shape; `a` is on the middle one.
  const LADDER = ladderOf([-192, -96, 0, 96, 192], 2)
  const STOPS = Array.from({ length: 76 }, (_, index) => index * 4)
  const THERE_AND_BACK = [...STOPS, ...STOPS.toReversed()]

  it.each([
    ['up', 1],
    ['down', -1],
  ])('THE GUARD: a letting go sends the steps the ladder names, and no other, %s the stack and back (0 to 300 px in steps of 4)', (_name, way) => {
    const path = THERE_AND_BACK.map((px) => px * way)
    path.forEach((_, last) => {
      load()
      const { gesture, to } = pressOn('a')
      let rung = 2
      for (const up of path.slice(0, last + 1)) {
        gesture.move(to(0, up))
        rung = rungAt(LADDER, up, rung)
      }
      gesture.release(to(0, path[last]))
      const on = doc().layers.findIndex((layer) => layer.id === node('a').layerId)
      expect([doc().layers[on].name, on], `let go at ${path[last]} px, the ${last + 1}th stop`).toEqual(LANDS[rung - 2])
    })
  })
})

describe('everywhere else the move gesture hears every call, as without the carry', () => {
  it('hands over at 12 px where the pointer goes any other way than up or down the screen', () => {
    const { gesture, heard, to } = pressOn('a')
    const samples = [to(4, 0), to(13, 2), to(40, 3)]
    for (const p of samples) gesture.move(p)
    gesture.modifiers?.(to(40, 3, NONE))
    gesture.release(to(40, 3, NONE))
    expect(heard).toEqual([
      ['move', samples[1]],
      ['move', samples[2]],
      ['modifiers', to(40, 3, NONE)],
      ['release', to(40, 3, NONE)],
    ])
    expect(carry()).toBeNull()
    expect(node('a').layerId).toBe('mid')
  })

  it('ends a Shift drag of under 12 px as the move gesture ends it: the sample of the release, then the release', () => {
    const { gesture, heard, to } = pressOn('a')
    gesture.move(to(0, 8))
    expect(gesture.release(to(0, 8))).toBe('done')
    expect(heard).toEqual([
      ['move', to(0, 8)],
      ['release', to(0, 8)],
    ])
    expect(carry()).toBeNull()
  })

  it('hands over when Shift is let go while the choice is open: that sample, then the call', () => {
    const { gesture, heard, to } = pressOn('a')
    gesture.move(to(0, 8))
    gesture.modifiers?.(to(0, 8, NONE))
    gesture.move(to(0, 60, NONE))
    expect(heard).toEqual([
      ['move', to(0, 8, NONE)],
      ['modifiers', to(0, 8, NONE)],
      ['move', to(0, 60, NONE)],
    ])
    expect(carry()).toBeNull()
  })

  it('leaves Escape and a lost window to the move gesture while the choice is open', () => {
    const escaped = pressOn('a')
    escaped.gesture.move(escaped.to(0, 8))
    escaped.gesture.cancel()
    expect(escaped.heard).toEqual([['cancel']])

    load()
    const lost = pressOn('a')
    lost.gesture.move(lost.to(0, 8))
    lost.gesture.interrupt()
    expect(lost.heard).toEqual([['interrupt']])
  })

  it('leaves a Shift click to the move gesture: it takes a selected shape out of the selection', () => {
    useUI.getState().select({ nodeIds: ['a', 'b'], edgeIds: [] })
    const { gesture, heard, to } = pressOn('a')
    gesture.release(to(0, 0))
    expect(heard).toEqual([['release', to(0, 0)]])
    expect(selected()).toEqual(['b'])
  })

  it.each([
    ['without Shift', () => pressOn('a', NONE)],
    ['in the flat view', () => (useUI.setState({ viewMode: '2d' }), pressOn('a'))],
    ['on a locked shape', () => (useDoc.getState().updateNode('a', { locked: true }), pressOn('a'))],
    ['on a shape that "show only" has taken off the stage', () => (useUI.setState({ shownNodeIds: ['b'] }), pressOn('a'))],
  ])('%s hands every sample on from the first, and says nothing', (_name, begin) => {
    const { gesture, heard, to } = begin()
    const samples = [to(0, 2), to(0, 5), to(0, 30), to(0, 80)]
    for (const p of samples) gesture.move(p)
    gesture.release(samples[3])
    expect(heard).toEqual([...samples.map((p) => ['move', p]), ['release', samples[3]]])
    expect(carry()).toBeNull()
    expect(toasts()).toEqual([])
  })

  it('leaves a drag that began without Shift to the move gesture when Shift is pressed on the way, also straight up the screen', () => {
    const { gesture, heard, to } = pressOn('a', NONE)
    const begun = to(0, 5)
    const later = [to(0, 30, SHIFT), to(0, 80, SHIFT)]
    gesture.move(begun)
    gesture.modifiers?.(to(0, 5, SHIFT))
    for (const p of later) gesture.move(p)
    gesture.release(later[1])
    expect(heard.map(([call]) => call)).toEqual(['move', 'modifiers', 'move', 'move', 'release'])
    expect(carry()).toBeNull()
    expect(node('a').layerId).toBe('mid')
  })
})

describe('from above, where the camera looks down the stack', () => {
  const PLACES: Array<[where: string, x: number, y: number]> = [
    ['in the middle', 640, 360],
    ['at the right edge', 1270, 360],
    ['in a corner', 6, 714],
    // Here the stack runs straight up the screen and the pointer's own sight line is slanted: only the middle's says no.
    ['at the top edge', 640, 6],
  ]
  const WAYS: Array<[way: string, right: number, up: number]> = [
    ['to the right', 40, 0],
    ['up', 0, 40],
    ['on a slant', 30, 30],
  ]
  const TRIALS = PLACES.flatMap(([where, x, y]) => WAYS.map(([way, right, up]) => ({ where, x, y, way, right, up })))

  /** The Top view, with the shape in hand on the ground at this pixel. */
  function fromAbove(x = 640, y = 360) {
    camera.view = 'above'
    useDoc.getState().apply((d) => {
      d.nodes.a.layerId = 'base'
      d.nodes.a.position = { x, z: y }
    })
    return pressOn('a', SHIFT, { x, y })
  }

  it.each(TRIALS)('a Shift drag $way with the shape $where is the move gesture own, from the first sample', ({ x, y, right, up }) => {
    const { gesture, heard, to } = fromAbove(x, y)
    const samples = [to(right / 10, up / 10), to(right / 2, up / 2), to(right, up)]
    for (const p of samples) gesture.move(p)
    gesture.release(samples[2])
    expect(heard).toEqual([...samples.map((p) => ['move', p]), ['release', samples[2]]])
    expect(carry()).toBeNull()
    expect(node('a').layerId).toBe('base')
  })

  it('says once why the layer does not change, when the pointer goes up or down the screen', () => {
    const { gesture, to } = fromAbove()
    gesture.move(to(0, 11))
    expect(toasts()).toEqual([])
    gesture.move(to(0, 40))
    gesture.move(to(0, 80))
    expect(toasts()).toEqual([fromAboveSays()])
  })

  it('does not say it a second time on the same page', () => {
    const first = fromAbove()
    first.gesture.move(first.to(0, 40))
    first.gesture.release(first.to(0, 40))
    // The message has gone from the screen by the next drag.
    useUI.setState({ toasts: [] })
    const second = fromAbove()
    second.gesture.move(second.to(0, -40))
    expect(toasts()).toEqual([])
  })

  it('does not say it for a drag across the screen', () => {
    const { gesture, to } = fromAbove()
    gesture.move(to(40, 3))
    gesture.move(to(40, 60))
    expect(toasts()).toEqual([])
  })

  it('is the move gesture own, with the same sentence, where the stack runs across the screen', () => {
    camera.view = 'rolled'
    const { gesture, heard, to } = pressOn('a')
    gesture.move(to(0, 40))
    expect(heard).toEqual([['move', to(0, 40)]])
    expect(carry()).toBeNull()
    expect(toasts()).toEqual([fromAboveSays()])
  })
})

describe('a zone carried while a phase is shown', () => {
  const { today: TODAY, pilot: PILOT, scale: SCALE } = FIXTURE_PHASES
  const LOFT = 'l_loft'
  const MOD: Partial<Mods> = { shift: true, mod: true }

  /** Opens that drawing with a layer "Loft" above its line, its shapes selected and that phase pressed (null: no phase). */
  function open(file: ArchDocument, phase: ID | null, { lay, selected, stage }: HonestDrawing = HONEST_DRAWINGS[0]): ArchDocument {
    lay?.(file)
    file.layers.push(createLayer('Loft', file.layers.length, LOFT))
    useDoc.getState().setDocument(file)
    useUI.setState({ activeLayerId: LINE, selection: { nodeIds: selected, edgeIds: [] } })
    pressPhase(phase)
    stage?.()
    riders.asked = 0
    return doc()
  }

  afterEach(() => {
    stageAtRest()
    pressPhase(null)
  })

  const sorted = (ids: readonly ID[] = []): ID[] => [...ids].sort()
  /** The shapes of `was` that stand on another layer now. */
  const sentSince = (was: ArchDocument): ID[] => sorted(Object.keys(was.nodes).filter((id) => node(id).layerId !== was.nodes[id].layerId))
  /** The name of the layer that every shape stands on. */
  const layerOfEach = (): Record<ID, string | undefined> =>
    Object.fromEntries(Object.values(doc().nodes).map((shape) => [shape.id, doc().layers.find((layer) => layer.id === shape.layerId)?.name]))
  /** The shapes that the plan in hand moves. */
  const planned = (): ID[] => sorted(carry()?.plan.groups.flatMap((group) => group.ids))
  /** The shapes that the keeper was last told to hold. */
  const kept = (): ID[] => keeper.told.findLast((one) => one.call === 'hold')?.ids ?? []
  /** The first number of a sentence. */
  const numberIn = (sentence: string | undefined): number => Number(/\d+/.exec(sentence ?? '')?.[0])

  /** The quay pressed and carried one floor up, the button still held. */
  function lift(hand: ID = QUAY, mods: Partial<Mods> = SHIFT) {
    const { gesture, to } = pressOn(hand, mods)
    gesture.move(to(0, 60))
    return { letGo: () => gesture.release(to(0, 60)) }
  }

  it.each([PILOT, SCALE])('under the later phase %s holds, plans and lands the quay with the shapes that the phase draws in it, as the key does, in one step of Undo', (phase) => {
    const was = open(quayFixture(), phase)
    const { sent } = QUAY_TAKES[phase]
    const { letGo } = lift()
    expect([sorted(carry()?.carried), sorted(kept()), planned()]).toEqual([sorted(sent), sorted(sent), sorted(sent)])
    letGo()
    expect(sentSince(was)).toEqual(sorted(sent))
    for (const id of [BALE, TUB, BOLTED]) expect(node(id).layerId, id).toBe(LINE)
    expect(undoSteps()).toBe(1)
    const byTheCarry = layerOfEach()
    useDoc.getState().undo()
    expect(doc()).toBe(was)

    sendShapes(takenToLayer([QUAY]), 1, [QUAY])
    expect(layerOfEach()).toEqual(byTheCarry)
  })

  it('under a later phase takes the quay alone with Control held as the carry begins', () => {
    const was = open(quayFixture(), PILOT)
    lift(QUAY, MOD).letGo()
    expect(sentSince(was)).toEqual([QUAY])
  })

  const PLAIN: HonestDrawing = { name: 'one plain shape with no zone', selected: [TUB] }

  it.each([...HONEST_DRAWINGS, PLAIN])('with no later phase in hand carries what it carried, in its order: $name', (drawing) => {
    const onlyHeld = (file: ArchDocument): void => useUI.getState().holdPhase({ phase: PILOT, ...thereIn(file, PILOT, null) })
    for (const [fixture, phase, holds] of [
      [quayFixture, null, null],
      [quayFixture, TODAY, null],
      [quayOfNoPhase, null, null],
      [quayFixture, null, onlyHeld],
    ] as const) {
      for (const mods of [SHIFT, MOD]) {
        const was = open(fixture(), phase, drawing)
        holds?.(was)
        const hand = drawing.selected.includes(QUAY) ? QUAY : drawing.selected[0]
        // With the first phase pressed and the zones carrying, the spare goes along unseen: it stands in the quay of the file and comes in with a later phase.
        const unseenToo = phase === TODAY && !mods.mod ? [SPARE] : []
        const asBefore = moveSet(was, drawing.selected, !mods.mod).filter((id) => isNodeShown(id) || unseenToo.includes(id))
        const said = `${fixture.name} ${phase} ${holds?.name} ${mods.mod}`
        const { letGo } = lift(hand, mods)
        expect([carry()?.carried, kept()], said).toEqual([asBefore, asBefore])
        expect(planned(), said).toEqual(sorted(asBefore))
        letGo()
        expect(sentSince(was), said).toEqual(sorted(asBefore))
        stageAtRest()
        pressPhase(null)
      }
    }
  })

  it('with the first phase shown takes what the key takes: with the quay, unseen, the shape of it that comes in with a later phase; the words and the sentence count it', () => {
    const was = open(quayFixture(), TODAY)
    const byTheKey = sorted(takenToLayer([QUAY]))
    expect(byTheKey).toContain(SPARE)
    useUI.setState({ panels: { layers: false, inspector: true } })
    const { letGo } = lift()
    expect([sorted(carry()?.carried), sorted(kept()), planned()]).toEqual([byTheKey, byTheKey, byTheKey])
    expect(numberIn(layerCarrySays(carry()!.plan).before)).toBe(byTheKey.length)
    letGo()
    expect(sentSince(was)).toEqual(byTheKey)
    expect(numberIn(toasts().at(-1))).toBe(byTheKey.length)
    expect(undoSteps()).toBe(1)
  })

  it('takes along, unseen, what the phase in hand has gone and what comes in after it', () => {
    const was = open(quayFixture(), PILOT)
    const { letGo } = lift()
    expect(carry()?.carried).toEqual(expect.arrayContaining([SPENT, SPARE]))
    letGo()
    expect(sentSince(was)).toEqual(expect.arrayContaining([SPENT, SPARE]))
  })

  it.each([PILOT, SCALE])('asks the file where a shape that the phase %s has gone stood: in the quay it goes, beside the quay it stays', (phase) => {
    const [HUSK, SHED] = ['n_husk', 'n_shed']
    const lay = (file: ArchDocument): void => {
      file.nodes[HUSK] = { ...createNode({ id: HUSK, kind: 'box', label: HUSK, layerId: LINE, x: -250, z: 1900 }), until: PILOT }
      file.nodes[SHED] = { ...createNode({ id: SHED, kind: 'box', label: SHED, layerId: LINE, x: 800, z: 1900 }), until: PILOT }
    }
    const was = open(quayFixture(), phase, { name: 'two shapes gone by the pilot', lay, selected: [QUAY] })
    lift().letGo()
    expect(sentSince(was)).toEqual(sorted([...QUAY_TAKES[phase].sent, HUSK]))
    expect(node(SHED)).toBe(was.nodes[SHED])
  })

  it('under a later phase leaves a rider that "show only" has taken off the stage, and a selected shape that is not shown', () => {
    const offStage = HONEST_DRAWINGS.find((drawing) => drawing.name === 'a shape that show only has taken off the stage')!
    const rider = open(quayFixture(), PILOT, offStage)
    lift().letGo()
    expect(sentSince(rider)).toEqual(sorted(QUAY_TAKES[PILOT].sent.filter((id) => id !== KEG)))

    for (const selected of [
      [QUAY, KEG],
      [QUAY, SPENT],
    ]) {
      pressPhase(null)
      stageAtRest()
      const named = open(quayFixture(), PILOT, { ...offStage, selected })
      const left = selected[1]
      lift().letGo()
      expect(sentSince(named), left).toEqual(sorted(QUAY_TAKES[PILOT].sent.filter((id) => id !== KEG && id !== left)))
    }
  })

  it('measures the ladder and stands the words at the shape in hand where the stage draws it: where a later phase in hand has it, else where the file has it', () => {
    open(quayFixture(), PILOT)
    lift()
    expect(carry()?.wordsAt).toMatchObject({ x: 400, z: 2000 })

    for (const phase of [null, TODAY]) {
      pressPhase(null)
      const file = open(quayFixture(), phase)
      if (phase === null) useUI.getState().holdPhase({ phase: PILOT, ...thereIn(file, PILOT, null) })
      lift()
      expect(carry()?.wordsAt, `${phase}`).toMatchObject({ x: 0, z: 2000 })
    }
  })

  it('says before the letting go the number that the sentence says after it: the shapes whose layer changed', () => {
    const was = open(quayFixture(), PILOT)
    useUI.setState({ panels: { layers: false, inspector: true } })
    const { letGo } = lift()
    const { before } = layerCarrySays(carry()!.plan)
    letGo()
    expect([numberIn(before), numberIn(toasts().at(-1))]).toEqual([sentSince(was).length, sentSince(was).length])
    expect(sentSince(was).length).toBe(QUAY_TAKES[PILOT].sent.length)
  })

  it('asks once what the move takes, however far the pointer goes', () => {
    open(quayFixture(), PILOT)
    const { gesture, to } = pressOn(QUAY)
    for (let move = 1; move <= 40; move++) gesture.move(to(0, move * 4))
    for (let move = 40; move >= 1; move--) gesture.move(to(0, 60 - move * 4))
    expect(new Set(keeper.told.filter((one) => one.call === 'hold' && one.way !== null).map((one) => one.held?.get(QUAY)?.layers)).size).toBeGreaterThanOrEqual(3)
    gesture.release(to(0, 60))
    expect(riders.asked).toBe(1)
  })

  it('on a drawing in which no shape says a later place or size takes what the key takes: the gone shape and the one that comes in after', () => {
    for (const phase of [PILOT, SCALE]) {
      const was = open(quayWithoutLater(), phase)
      const byTheKey = takenToLayer([QUAY])
      expect(byTheKey, phase).toEqual(expect.arrayContaining([SPENT, SPARE]))
      riders.asked = 0
      lift().letGo()
      expect(sentSince(was), phase).toEqual(sorted(byTheKey))
      pressPhase(null)
    }
  })
})
