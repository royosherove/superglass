// @vitest-environment jsdom
import type { RootState, ThreeEvent } from '@react-three/fiber'
import * as THREE from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { endBurst } from '../../commands/burst'
import { routeEdge } from '../../geometry/routing'
import type { RoutedEdge } from '../../geometry/routeTypes'
import { THIN_ROOM, bandBetween, bandBowHeld } from '../../geometry/sankeyBand'
import { createDocument, createEdge, createNode } from '../../model/defaults'
import { SANKEY_LIMITS, isBandBow } from '../../model/sankey'
import { SANKEY_PICTURE } from '../../model/sankeyStyle'
import { BUDGET, budget, sankeyRecord, withSankeyOf } from '../../model/testing/sankeys'
import type { Link } from '../../model/testing/sankeys'
import type { ArchDocument, ID, Vec3 } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { bridge } from '../bridge'
import { BAND_BOW, bandBowByDoubleClick, bandBowByHand, bandCourse, bandDotDrawnNow, bandDotInSight, bandDotLook, bandDotStageNow, bandPlateSays, bandSaysBend, bandStopSaid, bandWithDot, bendBandInHand, noteBandDotInSight, setBandBow, startBandBowDrag, straightenBandInHand, straightenBands, useBandBowInHand, useBandDotInSight, watchBandDotInHand } from './bandBow'
import type { BandDotStage } from './bandBow'
import { cancelHandleDrag } from './drag'
import { IDLE, useHandleState } from './handleStore'
import { GIVE_BACK_PX, MID_SIZE, WAYPOINT_SIZE } from './metrics'

/**
 * The pure rows ask the function; the rows of the pull run the real drag over the real stores. Their scene is a
 * stand-in camera that looks straight down with one pixel per world unit: a pointer at client (x, y) is over the
 * plan point (x, z = y).
 */
vi.mock('../bridge', () => ({
  bridge: { camera: null, root: null, store: null, pointer: { clientX: 0, clientY: 0, overStage: false } },
  pointerRay: (x: number, y: number) => ({ origin: { x, y: 5000, z: y }, direction: { x: 0, y: -1, z: 0 } }),
  screenToPlane: (x: number, y: number, planeY: number) => ({ x, y: planeY, z: y }),
  worldToScreen: (p: Vec3) => ({ x: p.x, y: p.z, behind: false }),
  invalidate: () => {},
}))
vi.mock('../interaction', () => ({ interaction: { claimPointer: vi.fn() } }))

vi.mock('../../geometry/sankeyBand', async (real) => {
  const band = await real<typeof import('../../geometry/sankeyBand')>()
  return { ...band, bandBowHeld: vi.fn(band.bandBowHeld) }
})

/** The band from Salary to Budget: the widest of the budget. */
const WIDE = 'e-Salary-Budget'
/** The slimmest band of the budget that is drawn as a band. */
const SLIM = 'e-Budget-Spending'
/** A band that carries so little that it is drawn as a line, and one that carries nothing. */
const LINE = 'e-Budget-Crumbs'
const NOUGHT = 'e-Budget-Nothing'

const MORE: readonly Link[] = [...BUDGET, ['Budget', 'Crumbs', 0.05], ['Budget', 'Nothing', 0]]

const drawing = (): ArchDocument => withSankeyOf(createDocument('Budget'), MORE)

/** The same drawing with a bend said on a band. */
function bent(doc: ArchDocument, id: ID, bow: number): ArchDocument {
  return { ...doc, edges: { ...doc.edges, [id]: { ...doc.edges[id], bow } } }
}

const routeOf = (doc: ArchDocument, id: ID): RoutedEdge => routeEdge(doc, doc.edges[id]) as RoutedEdge

/** The two ends of a band and the room across that it is drawn with. */
function lies(doc: ArchDocument, id: ID): { from: Vec3; to: Vec3; room: number } {
  const route = routeOf(doc, id)
  const width = (route.reach as number) * 2
  return { from: route.points[0], to: route.points[1], room: width < SANKEY_PICTURE.thinBand ? THIN_ROOM : width }
}

/** How far a point lies from the middle line of a band as it is drawn. */
function offLine(route: RoutedEdge, at: Vec3): number {
  const far = (share: number): number => {
    const on = route.pointAt(share)
    return Math.hypot(on.x - at.x, on.y - at.y, on.z - at.z)
  }
  let best = 0
  for (let step = 0; step <= 2000; step++) if (far(step / 2000) < far(best)) best = step / 2000
  let [low, high] = [Math.max(0, best - 1 / 2000), Math.min(1, best + 1 / 2000)]
  for (let round = 0; round < 60; round++) {
    const third = (high - low) / 3
    if (far(low + third) < far(high - third)) high -= third
    else low += third
  }
  return far((low + high) / 2)
}

const asks = (): number => vi.mocked(bandBowHeld).mock.calls.length

describe('where the dot of a band stands', () => {
  it('lies on the middle line of the band as it is drawn, halfway along its run: straight, bent each way, between two heights and two places across, and on a band that goes back', () => {
    const flat = drawing()
    const stepped = drawing()
    stepped.nodes.Spending.lift = 70
    const back = withSankeyOf(createDocument('Round'), [['A', 'B', 10], ['B', 'C', 10], ['C', 'A', 4]])
    const cases: Array<[ArchDocument, ID]> = [
      [flat, SLIM],
      [bent(flat, SLIM, 40), SLIM],
      [bent(flat, SLIM, -40), SLIM],
      [stepped, SLIM],
      [bent(stepped, SLIM, 25), SLIM],
      [flat, LINE],
      [flat, NOUGHT],
      [back, 'e-C-A'],
      [bent(back, 'e-C-A', -12), 'e-C-A'],
    ]
    for (const [doc, id] of cases) {
      const answer = bandBowByHand(doc, id, 'curve')
      const route = routeOf(doc, id)
      expect(answer, id).not.toBeNull()
      expect(answer?.drawn).toBe(doc.edges[id].bow ?? 0)
      expect(offLine(route, answer!.at)).toBeLessThan(0.001)
      // Halfway along the run, and between the two heights.
      expect(answer!.at.x).toBeCloseTo((route.points[0].x + route.points[1].x) / 2, 6)
      expect(answer!.at.y).toBeCloseTo((route.points[0].y + route.points[1].y) / 2, 6)
    }
    // The cases are what they say: two places across, two heights, a run against the flow.
    expect(lies(flat, SLIM).from.z).not.toBe(lies(flat, SLIM).to.z)
    expect(lies(stepped, SLIM).from.y).not.toBe(lies(stepped, SLIM).to.y)
    expect(lies(back, 'e-C-A').to.x).toBeLessThan(lies(back, 'e-C-A').from.x)
  })

  it('stands on the straight line that is drawn where the file says a bend with which the band does not keep its width', () => {
    const doc = drawing()
    const most = bandBowByHand(doc, SLIM, 'curve')!.most
    const said = bent(doc, SLIM, most + 500)
    const answer = bandBowByHand(said, SLIM, 'curve')
    expect(routeOf(said, SLIM).bow).toBeUndefined()
    expect(answer?.drawn).toBe(0)
    expect(answer?.at.z).toBeCloseTo((lies(doc, SLIM).from.z + lies(doc, SLIM).to.z) / 2, 6)
  })
})

describe('how far a band bends under a hand', () => {
  it.each([SLIM, LINE, NOUGHT])('says for %s, each way, the largest whole bend with which the band keeps its width, and a hand has no more', (id) => {
    const doc = drawing()
    const { from, to, room } = lies(doc, id)
    const answer = bandBowByHand(doc, id, 'curve')!
    expect(Number.isInteger(answer.least) && Number.isInteger(answer.most)).toBe(true)
    expect(answer.least).toBeLessThanOrEqual(-1)
    expect(answer.most).toBeGreaterThanOrEqual(1)
    for (const far of [answer.least, answer.most]) {
      expect(bandBetween(from, to, room, far).bow).toBe(far)
      expect(bandBetween(from, to, room, far + Math.sign(far)).bow).toBe(0)
      const pulled = bandBowByHand(doc, id, 'curve', far * 3)!.hand
      expect(pulled).toEqual({ bow: far, stopped: 'width' })
      expect(bandBowByHand(doc, id, 'curve', far)!.hand).toEqual({ bow: far, stopped: null })
    }
  })

  it('gives a wide band of a short run no dot: it bends less than one unit each way', () => {
    const short = withSankeyOf(createDocument('Short'), [['A', 'B', 100]])
    short.sankeys = { sk1: { ...sankeyRecord(), along: SANKEY_LIMITS.frameLeast } }
    expect(routeOf(short, 'e-A-B').reach).toBeGreaterThan(100)
    expect(bandBowByHand(short, 'e-A-B', 'curve')).toBeNull()
    expect(bandBowByHand(short, 'e-A-B', 'curve', 40)).toBeNull()
  })

  it('stops a line on a very long run at the bound of the file, each way', () => {
    const long = withSankeyOf(createDocument('Long'), [['A', 'B', 100], ['A', 'C', 0]])
    long.sankeys = { sk1: { ...sankeyRecord(), along: SANKEY_LIMITS.frameMost } }
    const answer = bandBowByHand(long, 'e-A-C', 'curve')!
    expect([answer.least, answer.most]).toEqual([-SANKEY_LIMITS.frameMost, SANKEY_LIMITS.frameMost])
    expect(bandBowByHand(long, 'e-A-C', 'curve', 50_000)!.hand).toEqual({ bow: SANKEY_LIMITS.frameMost, stopped: 'file' })
    expect(bandBowByHand(long, 'e-A-C', 'curve', -50_000)!.hand).toEqual({ bow: -SANKEY_LIMITS.frameMost, stopped: 'file' })
    expect(bandBowByHand(long, 'e-A-C', 'curve', 39_999.6)!.hand).toEqual({ bow: SANKEY_LIMITS.frameMost, stopped: null })
  })

  it('gives a hand a whole number that the file takes and that is drawn as it is set, whatever is asked', () => {
    const doc = drawing()
    for (const id of [SLIM, LINE, NOUGHT]) {
      const { from, to, room } = lies(doc, id)
      for (let asked = -2600; asked <= 2600; asked += 37.3) {
        const { bow } = bandBowByHand(doc, id, 'curve', asked)!.hand!
        if (bow === null) continue
        expect(Number.isInteger(bow)).toBe(true)
        expect(isBandBow(bow)).toBe(true)
        expect(bandBetween(from, to, room, bow).bow).toBe(bow)
        expect(routeOf(bent(doc, id, bow), id).bow).toBe(bow)
      }
    }
  })

  it('takes a bend nearer nought than one unit, or than the reach it is handed, as straight; and no number as straight', () => {
    const doc = drawing()
    const hand = (asked: number, within?: number) => bandBowByHand(doc, SLIM, 'curve', asked, within)!.hand
    for (const asked of [0, 0.4, -0.4, 0.6, -0.99, Number.NaN, Infinity]) expect(hand(asked)).toEqual({ bow: null, stopped: null })
    expect(hand(1)).toEqual({ bow: 1, stopped: null })
    expect(hand(-1.4)).toEqual({ bow: -1, stopped: null })
    expect(hand(4.9, 5)).toEqual({ bow: null, stopped: null })
    expect(hand(-5, 5)).toEqual({ bow: -5, stopped: null })
  })

  it('gives no dot for a course that is not one curve, for a plain connector and for a connector that is not there', () => {
    const doc = drawing()
    const layerId = doc.layers[0].id
    doc.nodes.left = createNode({ id: 'left', layerId, kind: 'box', x: 0, z: 520, label: 'Left' })
    doc.nodes.right = createNode({ id: 'right', layerId, kind: 'box', x: 400, z: 520, label: 'Right' })
    doc.edges.plain = createEdge({ id: 'plain', source: 'left', target: 'right', routing: 'straight' })
    expect(bandBowByHand(doc, SLIM, 'curve')).not.toBeNull()
    expect(bandBowByHand(doc, SLIM, 'slant')).toBeNull()
    expect(bandBowByHand(bent(doc, SLIM, 40), SLIM, 'slant', 20)).toBeNull()
    expect(bandBowByHand(doc, 'plain', 'curve')).toBeNull()
    expect(bandBowByHand(doc, 'gone', 'curve')).toBeNull()
  })

  it('reads the course of a band from the style of its Sankey as it is drawn', () => {
    const doc = budget()
    expect(bandCourse(doc, WIDE)).toBe('curve')
    // A style that is not drawn yet is drawn as the usual one.
    doc.sankeys = { sk1: { ...sankeyRecord(), style: 'outline' } }
    expect(bandCourse(doc, WIDE)).toBe('curve')
    // The style Paper runs straight on a slant.
    doc.sankeys = { sk1: { ...sankeyRecord(), style: 'paper' } }
    expect(bandCourse(doc, WIDE)).toBe('slant')
    expect(bandCourse(doc, 'gone')).toBe('curve')
  })

  it('asks the largest bend once each way for a band, nothing while the band lies as it lay, and once for a bend that is asked', () => {
    const doc = withSankeyOf(createDocument('Count'), [['A', 'B', 10], ['A', 'C', 30]])
    let before = asks()
    bandBowByHand(doc, 'e-A-B', 'curve')
    expect(asks() - before).toBe(2)
    before = asks()
    // At rest, and with a bend written since: the ends and the width stand.
    bandBowByHand(doc, 'e-A-B', 'curve')
    bandBowByHand(bent(doc, 'e-A-B', 12), 'e-A-B', 'curve')
    expect(asks() - before).toBe(0)
    bandBowByHand(bent(doc, 'e-A-B', 12), 'e-A-B', 'curve', 30)
    expect(asks() - before).toBe(1)
  })
})

describe('the writer of a bend', () => {
  it('sets a number that the file takes and takes the key away for anything else', () => {
    const doc = drawing()
    expect(setBandBow(doc, SLIM, 40)).toBe(true)
    expect(doc.edges[SLIM].bow).toBe(40)
    expect(setBandBow(doc, SLIM, 40)).toBe(false)
    expect(setBandBow(doc, SLIM, -SANKEY_LIMITS.frameMost)).toBe(true)
    expect(doc.edges[SLIM].bow).toBe(-SANKEY_LIMITS.frameMost)
    for (const none of [null, undefined, 0, -0, Number.NaN, 0.001, SANKEY_LIMITS.frameMost + 1, '40']) {
      doc.edges[SLIM].bow = 40
      expect(setBandBow(doc, SLIM, none)).toBe(true)
      expect(Object.hasOwn(doc.edges[SLIM], 'bow')).toBe(false)
      expect(setBandBow(doc, SLIM, none)).toBe(false)
    }
    expect(setBandBow(doc, 'gone', 40)).toBe(false)
  })
})

function press(x: number, y: number): ThreeEvent<PointerEvent> {
  const native = new PointerEvent('pointerdown', { button: 0, isPrimary: true, pointerId: 1, pointerType: 'mouse', clientX: x, clientY: y })
  return { clientX: x, clientY: y, button: 0, pointerId: 1, pointerType: 'mouse', ctrlKey: false, nativeEvent: native, stopPropagation: () => {} } as unknown as ThreeEvent<PointerEvent>
}

function fire(type: 'pointermove' | 'pointerup', x: number, y: number): void {
  window.dispatchEvent(new PointerEvent(type, { bubbles: true, button: 0, isPrimary: true, pointerId: 1, clientX: x, clientY: y }))
}

const now = (): ArchDocument => useDoc.getState().doc
const bowNow = (id: ID = SLIM): number | undefined => now().edges[id].bow
const saysBow = (id: ID = SLIM): boolean => Object.hasOwn(now().edges[id], 'bow')
const dot = (id: ID = SLIM) => bandBowByHand(now(), id, 'curve')!
/** What the plate beside the dot in hand says; null while none is pulled. */
const plate = (): string | null => bandPlateSays(useBandBowInHand.getState().said, false, 0)
/** What the store holds that a change would turn: the document, the steps of Undo and Redo, and the unsaved mark. */
const held = () => {
  const { doc, past, future, dirty } = useDoc.getState()
  return [doc, past, future, dirty] as const
}
const sameAs = (one: ReturnType<typeof held>, other: ReturnType<typeof held>): boolean => one.every((part, at) => part === other[at])
const steps = (): number => useDoc.getState().past.length
const atRest = () => [useHandleState.getState().pressed, useDoc.getState().inGesture(), useUI.getState().gesture, plate()]

function open(doc: ArchDocument, id: ID = SLIM): void {
  useDoc.getState().setDocument(doc)
  useUI.setState({ selection: { nodeIds: [], edgeIds: [id] }, viewMode: '2d', gesture: null, editing: null, toasts: [], focusLayerIds: [], ghostLayerIds: [], shownNodeIds: null })
}

/** Takes hold of the dot of a band. `to` puts the pointer `across` units farther toward +z than at the press and `along` units along the flow; `letGo` lets go there. */
function hold(id: ID = SLIM): { to: (across: number, along?: number) => void; letGo: () => void } {
  const { at } = dot(id)
  let [x, z] = [at.x, at.z]
  expect(startBandBowDrag(press(x, z), id, at)).toBe(true)
  return {
    to: (across, along = 0) => {
      ;[x, z] = [at.x + along, at.z + across]
      fire('pointermove', x, z)
    },
    letGo: () => fire('pointerup', x, z),
  }
}

describe('the dot of a picked band pulled across the flow', () => {
  beforeEach(() => {
    // A row that failed with the dot in hand leaves the next one a free pointer.
    cancelHandleDrag()
    open(drawing())
    useHandleState.setState({ ...IDLE })
    useBandBowInHand.setState({ said: null })
  })

  it('bends the band by the travel across the flow in whole units, says it on the plate, and let go is one step of Undo that Redo lays again, with the band still picked', () => {
    const before = steps()
    const lay = dot()
    const hand = hold()
    hand.to(20.2)
    expect([bowNow(), plate(), useHandleState.getState().pressed, useUI.getState().gesture]).toEqual([20, 'Bend 20', BAND_BOW, 'resize'])
    hand.to(40.4, 300)
    expect([bowNow(), plate()]).toEqual([40, 'Bend 40'])
    // The dot stays under the hand, and the ends stay on their slots.
    expect(dot().at.z).toBeCloseTo(lay.at.z + 40, 6)
    expect([dot().from, dot().to]).toEqual([lay.from, lay.to])
    hand.letGo()
    expect([bowNow(), steps() - before, useUI.getState().selection.edgeIds]).toEqual([40, 1, [SLIM]])
    expect(atRest()).toEqual([null, false, null, null])
    useDoc.getState().undo()
    expect(saysBow()).toBe(false)
    useDoc.getState().redo()
    expect(bowNow()).toBe(40)
    // Toward the top of the page from there: the bend of the press and the travel since.
    const again = hold()
    again.to(-90)
    expect([bowNow(), plate()]).toEqual([-50, 'Bend -50'])
    again.letGo()
    expect(bowNow()).toBe(-50)
  })

  it('stops where the band keeps its width while the pointer goes on, says why, and follows again when the pointer comes back', () => {
    const { most, least } = dot()
    const hand = hold()
    hand.to(most + 300)
    expect([bowNow(), plate()]).toEqual([most, `Bend ${most.toLocaleString('en')}, as far as it goes: more room between the bars gives more`])
    expect(bandStopSaid(useBandBowInHand.getState().said)).toBe(plate())
    hand.to(most + 900)
    expect(bowNow()).toBe(most)
    expect(routeOf(now(), SLIM).bow).toBe(most)
    hand.to(30)
    expect([bowNow(), plate(), bandStopSaid(useBandBowInHand.getState().said)]).toEqual([30, 'Bend 30', null])
    hand.to(least - 300)
    expect(bowNow()).toBe(least)
    hand.letGo()
    expect(bowNow()).toBe(least)
  })

  it('on Escape leaves the very document of before and lays no step', () => {
    const before = held()
    const hand = hold()
    hand.to(40)
    expect(bowNow()).toBe(40)
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    expect(sameAs(held(), before)).toBe(true)
    expect(atRest()).toEqual([null, false, null, null])
  })

  it('pulled out and back to near straight says "Straight", and let go there lays no step: the connector says no bend at all', () => {
    const before = held()
    const hand = hold()
    hand.to(40)
    hand.to(GIVE_BACK_PX - 1)
    expect([saysBow(), plate()]).toEqual([false, 'Straight'])
    hand.letGo()
    expect(sameAs(held(), before)).toBe(true)
    expect(atRest()).toEqual([null, false, null, null])
  })

  it('pulled back to the bend of the press lays no step, and pulled back to straight from a bend takes the key away in one step', () => {
    open(bent(drawing(), SLIM, 40))
    const before = held()
    const hand = hold()
    hand.to(-25)
    hand.to(0)
    hand.letGo()
    expect(sameAs(held(), before)).toBe(true)
    const back = hold()
    back.to(-38)
    expect(plate()).toBe('Straight')
    back.letGo()
    expect([saysBow(), steps() - before[1].length]).toEqual([false, 1])
  })

  it('a press that does not travel changes nothing: the band stays picked and nothing is in hand', () => {
    const before = held()
    hold().letGo()
    expect(sameAs(held(), before)).toBe(true)
    expect(atRest()).toEqual([null, false, null, null])
    expect(useUI.getState().selection.edgeIds).toEqual([SLIM])
  })

  it('a window that loses focus ends the pull as letting go there does', () => {
    const before = steps()
    const hand = hold()
    hand.to(40)
    window.dispatchEvent(new Event('blur'))
    expect([bowNow(), steps() - before]).toEqual([40, 1])
    expect(atRest()).toEqual([null, false, null, null])
  })

  it('writes no more on a band that is gone meanwhile, and on one that is a band no more', () => {
    const hand = hold()
    hand.to(40)
    useDoc.getState().apply((draft) => {
      delete draft.edges[SLIM]
    })
    hand.to(60)
    expect([now().edges[SLIM], plate()]).toEqual([undefined, null])
    hand.letGo()
    expect(atRest()).toEqual([null, false, null, null])
    open(drawing())
    const other = hold()
    other.to(40)
    useDoc.getState().apply((draft) => {
      delete draft.edges[SLIM].sankey
    })
    other.to(60)
    expect([bowNow(), plate()]).toEqual([40, null])
    other.letGo()
  })

  it('starts on the straight line that is drawn where the file says a bend that is not drawn; what the pull writes replaces it, and a press that does not travel leaves it', () => {
    const far = dot().most + 500
    open(bent(drawing(), SLIM, far))
    const before = held()
    hold().letGo()
    expect(sameAs(held(), before)).toBe(true)
    const hand = hold()
    hand.to(25)
    expect(bowNow()).toBe(25)
    hand.letGo()
    expect([bowNow(), steps() - before[1].length]).toEqual([25, 1])
  })

  it('takes no press on a connector that wears no dot', () => {
    expect(startBandBowDrag(press(0, 0), 'gone', { x: 0, y: 0, z: 0 })).toBe(false)
    expect(useHandleState.getState().pressed).toBeNull()
  })

  it('asks the largest bend once at every move', () => {
    const hand = hold()
    hand.to(10)
    const before = asks()
    hand.to(20)
    hand.to(30)
    hand.to(5000)
    expect(asks() - before).toBe(3)
    hand.letGo()
  })
})

describe('two clicks on the dot of a band', () => {
  const twice = (id: ID = SLIM): void => bandBowByDoubleClick({ stopPropagation: () => {} } as unknown as ThreeEvent<MouseEvent>, id)

  beforeEach(() => {
    cancelHandleDrag()
    useHandleState.setState({ ...IDLE })
  })

  it('straighten a band that is drawn bent in one step of Undo, and open no amount', () => {
    open(bent(drawing(), SLIM, 40))
    const before = steps()
    twice()
    expect([saysBow(), steps() - before, useUI.getState().editing]).toEqual([false, 1, null])
    useDoc.getState().undo()
    expect(bowNow()).toBe(40)
  })

  it('open the amount of a band that is drawn straight, as two clicks on the band do, and write nothing', () => {
    open(drawing())
    useUI.setState({ selection: { nodeIds: [], edgeIds: [] } })
    const before = held()
    twice()
    expect(sameAs(held(), before)).toBe(true)
    expect([useUI.getState().editing, useUI.getState().selection.edgeIds]).toEqual([{ type: 'amount', id: SLIM }, [SLIM]])
  })
})

describe('the look and the plate of the dot', () => {
  it('is the faint dot of a connector on a band that is drawn straight and the solid dot of a bend point on a bent one', () => {
    expect(bandDotLook(0)).toMatchObject({ size: MID_SIZE, tone: 'ghost' })
    expect(bandDotLook(-12)).toMatchObject({ size: WAYPOINT_SIZE, tone: 'solid' })
  })

  it('says on the plate the bend in hand and what stopped it, at rest on a bent band what two clicks do, and nothing on a straight band at rest', () => {
    expect(bandPlateSays({ bow: 40, stopped: null }, false, 12)).toBe('Bend 40')
    expect(bandPlateSays({ bow: 62, stopped: 'width' }, false, 0)).toBe('Bend 62, as far as it goes: more room between the bars gives more')
    expect(bandPlateSays({ bow: 40_000, stopped: 'file' }, true, 0)).toBe('Bend 40,000, as far as it goes')
    expect(bandPlateSays({ bow: null, stopped: 'width' }, false, 40)).toBe('Straight')
    expect(bandPlateSays(null, true, -40)).toBe('Bend -40. Double-click to straighten.')
    expect(bandPlateSays(null, true, 0)).toBeNull()
    expect(bandPlateSays(null, false, 40)).toBeNull()
  })
})

describe('where a band that is picked alone wears its dot', () => {
  const SLIM = 'e-Budget-Spending'
  /** The stage at rest under the tool Select, with no layer faint. */
  const AT_REST: BandDotStage = { tool: 'select', exporting: false, diagramTransition: null, editing: null, gesture: null, viewMode: '2d', gizmo: false, presenting: false, ownDrag: false, layerInert: () => false }
  const layersOf = (doc: ArchDocument, patch: Partial<ArchDocument['layers'][number]>): ArchDocument => ({ ...doc, layers: doc.layers.map((layer) => ({ ...layer, ...patch })) })

  it('wears it on the stage at rest, where a hand finds it', () => {
    const doc = budget()
    expect(bandWithDot(doc, SLIM, AT_REST)).toEqual(bandBowByHand(doc, SLIM, 'curve'))
    expect(bandWithDot(doc, SLIM, AT_REST)).not.toBeNull()
  })

  it.each<[string, Partial<BandDotStage>]>([
    ['under another tool than Select', { tool: 'hand' }],
    ['on a faint layer', { layerInert: () => true }],
    ['before a room', { presenting: true }],
    ['in a picture that is being taken', { exporting: true }],
    ['while a name is typed', { editing: { type: 'amount', id: SLIM } }],
    ['while shapes are moved', { gesture: 'move' }],
    ['where its bars are taken off the stage', { shown: () => false }],
  ])('wears none %s', (_where, turned) => {
    expect(bandWithDot(budget(), SLIM, { ...AT_REST, ...turned })).toBeNull()
  })

  it('wears none on a locked layer and none on a hidden one', () => {
    expect(bandWithDot(layersOf(budget(), { locked: true }), SLIM, AT_REST)).toBeNull()
    expect(bandWithDot(layersOf(budget(), { visible: false }), SLIM, AT_REST)).toBeNull()
  })

  it('wears none where the band takes no bend, and a plain connector none', () => {
    const wide = budget()
    wide.sankeys = { sk1: { ...wide.sankeys!.sk1, along: 80 } }
    expect(bandWithDot(wide, 'e-Salary-Budget', AT_REST)).toBeNull()
    const plain = budget()
    const layerId = plain.layers[0].id
    plain.nodes.left = createNode({ id: 'left', layerId, kind: 'box', x: 0, z: 520, label: 'Left' })
    plain.nodes.right = createNode({ id: 'right', layerId, kind: 'box', x: 400, z: 520, label: 'Right' })
    plain.edges.plain = createEdge({ id: 'plain', source: 'left', target: 'right', routing: 'straight' })
    expect(bandWithDot(plain, 'plain', AT_REST)).toBeNull()
  })

  it('reads the stage from the stores: the tool, the room, a handle in a hand', () => {
    useUI.setState({ tool: 'hand', presenting: true })
    useHandleState.setState({ ...IDLE, pressed: 'end:source' })
    try {
      expect(bandDotStageNow()).toMatchObject({ tool: 'hand', presenting: true, ownDrag: true })
    } finally {
      useUI.setState({ tool: 'select', presenting: false })
      useHandleState.setState({ ...IDLE })
    }
    expect(bandDotStageNow()).toMatchObject({ tool: 'select', presenting: false, ownDrag: false })
  })
})

describe('where a camera shows the dot of a band', () => {
  const SLIM = 'e-Budget-Spending'
  const HEIGHT = 720
  /** A camera that looks straight down on the page, one pixel a unit at a zoom of one. */
  const above = (zoom: number): THREE.OrthographicCamera => {
    const camera = new THREE.OrthographicCamera(-640, 640, HEIGHT / 2, -HEIGHT / 2, 0.1, 5000)
    camera.position.set(0, 1000, 0)
    camera.up.set(0, 0, -1)
    camera.lookAt(0, 0, 0)
    camera.zoom = zoom
    camera.updateMatrixWorld()
    camera.updateProjectionMatrix()
    return camera
  }
  const doc = budget()
  const band = bandBowByHand(doc, SLIM, 'curve')!
  const run = Math.hypot(band.to.x - band.from.x, band.to.z - band.from.z)

  it('shows it while the band is thirty pixels long on the screen, and not from farther out', () => {
    expect(bandDotInSight(doc, band, { camera: above(1), viewportHeight: HEIGHT })).toBe(true)
    expect(bandDotInSight(doc, band, { camera: above(31 / run), viewportHeight: HEIGHT })).toBe(true)
    expect(bandDotInSight(doc, band, { camera: above(29 / run), viewportHeight: HEIGHT })).toBe(false)
  })

  it('shows none where the level plane that the dot is pulled on is seen edge-on', () => {
    const level = above(1)
    level.position.set(0, 0, 1000)
    level.up.set(0, 1, 0)
    level.lookAt(0, 0, 0)
    level.updateMatrixWorld()
    expect(bandDotInSight(doc, band, { camera: level, viewportHeight: HEIGHT })).toBe(false)
  })

  it('says of the stores and the camera of the stage whether the dot is drawn now; with no stage, no camera hides it', () => {
    /** The stand-in bridge of this file, whose root is a plain field. */
    const stage = bridge as { root: RootState | null }
    const under = (zoom: number): void => {
      stage.root = { camera: above(zoom), size: { width: 1280, height: HEIGHT } } as unknown as RootState
    }
    useUI.setState({ tool: 'select', editing: null, gesture: null, exporting: false, diagramTransition: null, presenting: false })
    useHandleState.setState({ ...IDLE })
    try {
      expect(bandDotDrawnNow(doc, SLIM)).toBe(true)
      under(1)
      expect(bandDotDrawnNow(doc, SLIM)).toBe(true)
      under(29 / run)
      expect(bandDotDrawnNow(doc, SLIM)).toBe(false)
      under(1)
      useUI.setState({ tool: 'hand' })
      expect(bandDotDrawnNow(doc, SLIM)).toBe(false)
    } finally {
      stage.root = null
      useUI.setState({ tool: 'select' })
    }
  })

  it('tells who follows it only when what a frame shows turns', () => {
    let told = 0
    const stop = useBandDotInSight.subscribe(() => (told += 1))
    try {
      for (const seen of [true, true, false, false, false, true, true]) expect(noteBandDotInSight(seen)).toBe(seen)
      expect(told).toBe(2)
    } finally {
      stop()
      useBandDotInSight.setState({ seen: true })
    }
  })
})

describe('the dot of a band in hand after a pull', () => {
  let endWatch = (): void => {}
  const inHand = (): ID | null => useHandleState.getState().bandDotInHand
  /** What the plate says of the dot as it stands, with nothing pulled and no pointer on it. */
  const plateInHand = (): string | null => bandPlateSays(null, false, dot().drawn, inHand() === SLIM)
  /** Pulls the dot of the slim band to this bend and lets go. */
  function pulledTo(bow: number): void {
    const hand = hold()
    hand.to(bow - dot().drawn)
    hand.letGo()
  }

  beforeEach(() => {
    cancelHandleDrag()
    endBurst()
    open(drawing())
    useHandleState.setState({ ...IDLE })
    useBandBowInHand.setState({ said: null })
    endWatch = watchBandDotInHand(SLIM)
  })
  afterEach(() => endWatch())

  it('a pull that travelled and was let go takes the dot in hand, whatever bend it left, and the plate says the bend and the keys', () => {
    pulledTo(40)
    expect([inHand(), plateInHand()]).toEqual([SLIM, 'Bend 40. Arrow keys move it, Delete straightens it.'])
    pulledTo(0)
    expect([saysBow(), inHand(), plateInHand()]).toEqual([false, SLIM, 'Straight. Arrow keys bend it.'])
    // Out and back to where the press found it: no step is laid, and the dot is in hand all the same.
    const steps0 = steps()
    const hand = hold()
    hand.to(30)
    hand.to(0)
    hand.letGo()
    expect([steps() - steps0, inHand()]).toEqual([0, SLIM])
  })

  it('a click on the dot and a pull that Escape puts back take nothing in hand', () => {
    hold().letGo()
    expect(inHand()).toBeNull()
    hold().to(40)
    cancelHandleDrag()
    expect([saysBow(), inHand(), plateInHand()]).toEqual([false, null, null])
  })

  it('a step of the keys writes the bend that a hand may have and keeps the dot in hand; at the bound it writes nothing and lays no step', () => {
    pulledTo(40)
    const { most, least } = dot()
    expect(bendBandInHand(-20)).toBe(true)
    expect([bowNow(), inHand(), plateInHand()]).toEqual([20, SLIM, 'Bend 20. Arrow keys move it, Delete straightens it.'])
    expect(bendBandInHand(SANKEY_LIMITS.frameMost * 2)).toBe(true)
    expect([bowNow(), dot().drawn]).toEqual([most, most])
    const atBound = held()
    expect(bendBandInHand(20)).toBe(false)
    expect(sameAs(held(), atBound)).toBe(true)
    expect(bendBandInHand(-SANKEY_LIMITS.frameMost * 4)).toBe(true)
    // Past nought in one step the band is straight first.
    expect([saysBow(), inHand()]).toEqual([false, SLIM])
    expect(bendBandInHand(-SANKEY_LIMITS.frameMost * 4)).toBe(true)
    expect(bowNow()).toBe(least)
  })

  it('a step that reaches nought or would carry the bend past it leaves no bend, and the next one bends the other way', () => {
    pulledTo(41)
    for (const expected of [21, 1, undefined, -20]) {
      bendBandInHand(-20)
      expect([bowNow(), inHand()]).toEqual([expected, SLIM])
    }
    expect(saysBow()).toBe(true)
    bendBandInHand(20)
    expect([saysBow(), plateInHand()]).toEqual([false, 'Straight. Arrow keys bend it.'])
  })

  it('no travel across the flow, and no dot in hand, write nothing', () => {
    pulledTo(40)
    const before = held()
    expect(bendBandInHand(0)).toBe(false)
    useHandleState.setState({ bandDotInHand: null })
    expect(bendBandInHand(20)).toBe(false)
    straightenBandInHand()
    expect(sameAs(held(), before)).toBe(true)
  })

  it('steps in quick succession are one step of Undo, and one Undo puts the bend back and lets the dot go', () => {
    pulledTo(40)
    const before = steps()
    for (const by of [-10, -10, -10]) bendBandInHand(by)
    expect([bowNow(), steps() - before]).toEqual([10, 1])
    useDoc.getState().undo()
    expect([bowNow(), inHand()]).toEqual([40, null])
  })

  it('Delete straightens the band in one step, and the band stays picked with its dot in hand', () => {
    pulledTo(40)
    const before = steps()
    straightenBandInHand()
    expect([saysBow(), steps() - before, inHand(), useUI.getState().selection.edgeIds]).toEqual([false, 1, SLIM, [SLIM]])
  })

  it('whether a connector says a bend is asked of what it says, drawn or not; and one function takes the bend off several in one step', () => {
    open(bent(bent(drawing(), SLIM, 40), WIDE, SANKEY_LIMITS.frameMost))
    expect([SLIM, WIDE, LINE, 'no such'].map((id) => bandSaysBend(now(), id))).toEqual([true, true, false, false])
    const before = steps()
    straightenBands([SLIM, WIDE, LINE])
    expect([saysBow(SLIM), saysBow(WIDE), steps() - before]).toEqual([false, false, 1])
  })

  it.each([
    ['another hand changes the bend of the band', () => useDoc.getState().apply((draft) => void setBandBow(draft, SLIM, 12))],
    ['the bend is taken off by another door', () => straightenBands([SLIM])],
    ['a step back', () => useDoc.getState().undo()],
    ['another handle is pressed', () => useHandleState.setState({ pressed: 'end:source' })],
    ['the dot goes', () => endWatch()],
  ])('it is let go when %s', (_when, act) => {
    pulledTo(40)
    expect(inHand()).toBe(SLIM)
    act()
    expect(inHand()).toBeNull()
  })

  it('it stays in hand through a change of something else, and a step forward lets it go', () => {
    pulledTo(40)
    useDoc.getState().apply((draft) => void (draft.edges[WIDE].label = 'Pay'))
    expect(inHand()).toBe(SLIM)
    useDoc.getState().undo()
    useHandleState.setState({ bandDotInHand: SLIM })
    useDoc.getState().redo()
    expect(inHand()).toBeNull()
  })
})
