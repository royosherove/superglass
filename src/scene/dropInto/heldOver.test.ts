import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocument, createNode } from '../../model/defaults'
import type { MoveIntoPlan } from '../../model/moveInto'
import type { ArchDocument } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { moveShapesInto } from '../../ui/moveInto/door'
import type { Gesture } from '../interaction/gesture'
import type { Mods, PointerSample, PressInfo } from '../interaction/pointer'
import { useVisuals } from '../interaction/visuals'
import { createLongPressTracker, LONG_PRESS_MS } from '../overlay/longPress'
import { heldOverAShape } from './heldOver'
import type { DragFacts } from './heldOver'
import { DROP_HOLD_MS } from './hold'
import { useDropInto } from './offer'
import { answerAt, candidateAt } from './target'
import type { Answer } from './target'

/**
 * The rest over a shape, behind a stand-in for the move gesture that writes down every call it hears. What the
 * shape under the pointer answers and the door are stand-ins too: each test says what they answer. The clock is
 * the test's.
 */
vi.mock('../bridge', () => ({
  bridge: { camera: null, root: null, store: null, pointer: { clientX: 0, clientY: 0, overStage: false } },
  invalidate: () => {},
}))
vi.mock('./target', () => ({ answerAt: vi.fn(), candidateAt: vi.fn() }))
vi.mock('../../ui/moveInto/door', () => ({ moveShapesInto: vi.fn() }))

const NONE: Mods = { shift: false, alt: false, mod: false }
const at = (x: number, y: number, mods: Partial<Mods> = {}): PointerSample => ({ clientX: x, clientY: y, mods: { ...NONE, ...mods } })
const press = (pointerType = 'mouse'): PressInfo => ({ ...at(0, 0), pointerId: 7, pointerType })

const PLAN: MoveIntoPlan = { target: 'b', makes: false, going: ['a'], between: [], crossing: [], joined: [], gone: [], shared: 0, forgot: 0, layersAdded: 0, crowded: 0, storySteps: 0, stalled: [] }
const OFFER: Answer = { targetId: 'b', plan: PLAN }

type Call = [name: string, ...said: unknown[]]
let calls: Call[]
let drag: DragFacts | null

/** A move gesture that only writes down what it hears. */
function standIn(): Gesture {
  return {
    pointerId: 7,
    ownsCamera: true,
    dragging: true,
    pending: false,
    move: (p) => void calls.push(['move', p]),
    modifiers: (p) => void calls.push(['modifiers', p]),
    release(p) {
      calls.push(['release', p])
      return 'done'
    },
    cancel: () => void calls.push(['cancel']),
    interrupt: () => void calls.push(['interrupt']),
  }
}

/** The gesture under test, with shape `inHand` pressed. */
const held = (inHand = 'a', pointerType = 'mouse'): Gesture => heldOverAShape(press(pointerType), inHand, standIn(), () => drag)

const offer = () => useDropInto.getState().offer
const rest = (ms = DROP_HOLD_MS) => vi.advanceTimersByTime(ms)
const names = () => calls.map(([name]) => name)

function load(): ArchDocument {
  const doc = createDocument('Held')
  const layerId = doc.layers[0].id
  doc.nodes.a = createNode({ id: 'a', layerId, x: 0, z: 0, label: 'Evals' })
  doc.nodes.b = createNode({ id: 'b', layerId, x: 300, z: 0, label: 'CI pipeline' })
  doc.nodes.t = createNode({ id: 't', layerId, kind: 'text', x: 0, z: 200, label: 'A word' })
  doc.nodes.z = createNode({ id: 'z', layerId, kind: 'zone', x: 0, z: 400 })
  useDoc.getState().setDocument(doc)
  return doc
}

beforeEach(() => {
  vi.useFakeTimers()
  calls = []
  drag = { ids: ['a'], copy: false, onRail: false }
  load()
  // The drag's open step, as the move gesture opens it when it begins.
  useDoc.getState().begin()
  useDropInto.setState({ offer: null, landed: null })
  vi.mocked(answerAt).mockReset().mockReturnValue(OFFER)
  vi.mocked(candidateAt).mockReset().mockImplementation(() => useDoc.getState().doc.nodes.b)
  vi.mocked(moveShapesInto).mockReset().mockImplementation((ids, target) => {
    calls.push(['door', ids, target])
    return true
  })
})

afterEach(() => {
  if (useDoc.getState().inGesture()) useDoc.getState().cancel()
  vi.useRealTimers()
})

describe('the move hears every call, in the same order with the same arguments', () => {
  const a = at(10, 10)
  const b = at(300, 10)
  const shift = at(300, 10, { shift: true })
  const plays: Array<[what: string, play: (gesture: Gesture) => void, heard: Call[]]> = [
    ['a pass that is let go at once', (g) => (g.move(a), g.move(b), g.release(b)), [['move', a], ['move', b], ['release', b]]],
    ['a rest over a place where nothing answers', (g) => (vi.mocked(answerAt).mockReturnValue(null), g.move(a), rest(), g.move(b), rest(), g.release(b)), [['move', a], ['move', b], ['release', b]]],
    ['a rest over a shape that refuses', (g) => (vi.mocked(answerAt).mockReturnValue({ targetId: 'b', refusal: 'No.' }), g.move(b), rest(), g.release(b)), [['move', b], ['release', b]]],
    ['a key in the middle of a drag', (g) => (g.move(a), g.modifiers?.(shift), g.move(shift), g.release(shift)), [['move', a], ['modifiers', shift], ['move', shift], ['release', shift]]],
    ['Escape', (g) => (g.move(a), g.cancel()), [['move', a], ['cancel']]],
    ['a lost window', (g) => (g.move(a), rest(), g.interrupt()), [['move', a], ['interrupt']]],
    ['a press that never drags', (g) => (drag = null, g.move(a), rest(), g.release(a)), [['move', a], ['release', a]]],
  ]
  it.each(plays)('%s', (_, play, heard) => {
    play(held())
    expect(calls).toEqual(heard)
    expect(vi.mocked(moveShapesInto)).not.toHaveBeenCalled()
  })

  it('and it is the move that says who drives it, whether it owns the camera, drags or waits', () => {
    const move = { ...standIn(), pointerId: 3, ownsCamera: false, dragging: false, pending: true }
    const gesture = heldOverAShape(press(), 'a', move, () => drag)
    expect([gesture.pointerId, gesture.ownsCamera, gesture.dragging, gesture.pending]).toEqual([3, false, false, true])
  })
})

describe('where no rest is counted, the shape under the pointer is never asked', () => {
  const never: Array<[what: string, set: () => { inHand?: string; mods?: Partial<Mods> }]> = [
    ['before the drag begins', () => ((drag = null), {})],
    ['a copy (Alt)', () => ((drag = { ids: ['a'], copy: true, onRail: false }), {})],
    ['a drag on a rail (a layer seen edge-on)', () => ((drag = { ids: ['a'], copy: false, onRail: true }), {})],
    ['Ctrl held: the shape is laid on the other on purpose', () => ({ mods: { mod: true } })],
    ['a text in hand', () => ((drag = { ids: ['t'], copy: false, onRail: false }), { inHand: 't' })],
    ['a zone in hand', () => ((drag = { ids: ['z'], copy: false, onRail: false }), { inHand: 'z' })],
  ]
  it.each(never)('%s', (_, set) => {
    const { inHand, mods } = set()
    const gesture = held(inHand)
    gesture.move(at(300, 10, mods))
    rest(4 * DROP_HOLD_MS)
    gesture.move(at(301, 10, mods))
    expect(vi.mocked(answerAt)).not.toHaveBeenCalled()
    expect(vi.mocked(candidateAt)).not.toHaveBeenCalled()
    expect(offer()).toBeNull()
  })

  it('an ordinary drag asks nothing at any move: only a rest does, once', () => {
    const gesture = held()
    for (let x = 0; x < 300; x += 20) gesture.move(at(x, 10))
    expect(vi.mocked(answerAt)).not.toHaveBeenCalled()
    expect(vi.mocked(candidateAt)).not.toHaveBeenCalled()
    rest()
    expect(vi.mocked(answerAt)).toHaveBeenCalledTimes(1)
    expect(vi.mocked(answerAt)).toHaveBeenCalledWith({ x: 280, y: 10 }, ['a'], 'a')
  })
})

describe('a rest over a shape', () => {
  it('shows nothing for 450 ms, then the offer: its words, the bar\'s sentence, and no lining-up guide', () => {
    const written = vi.fn()
    const forget = useDropInto.subscribe(written)
    const gesture = held()
    useVisuals.setState({ guides: [{ axis: 'x', value: 0, from: 0, to: 1 }] as never })
    gesture.move(at(300, 10))
    rest(DROP_HOLD_MS - 1)
    expect(offer()).toBeNull()
    rest(1)
    expect(offer()).toMatchObject({ targetId: 'b', ids: ['a'], says: 'Put in the diagram inside CI pipeline', more: [], refused: false, makes: false })
    expect(offer()?.bar).toMatch(/^Let go to put Evals inside CI pipeline\. Move away to keep moving it, hold (Ctrl|Cmd) to lay it on top\. Esc cancels\.$/)
    expect(useVisuals.getState().guides).toHaveLength(0)
    expect(written).toHaveBeenCalledTimes(1)
    forget()
  })

  it('stays while the pointer is over that shape, however it moves there, and the store is not written again', () => {
    const gesture = held()
    gesture.move(at(300, 10))
    rest()
    const shown = offer()
    for (const x of [310, 330, 290, 350]) gesture.move(at(x, 20))
    rest(3 * DROP_HOLD_MS)
    expect(offer()).toBe(shown)
    expect(vi.mocked(answerAt)).toHaveBeenCalledTimes(1)
  })

  it('takes the guides down again after every move under an offer', () => {
    const gesture = held()
    gesture.move(at(300, 10))
    rest()
    useVisuals.setState({ guides: [{ axis: 'x', value: 0, from: 0, to: 1 }] as never })
    gesture.move(at(320, 10))
    expect(useVisuals.getState().guides).toHaveLength(0)
  })

  it('goes in the move that leaves the shape, and comes again only after a new rest', () => {
    const gesture = held()
    gesture.move(at(300, 10))
    rest()
    vi.mocked(candidateAt).mockReturnValue(null)
    gesture.move(at(500, 10))
    expect(offer()).toBeNull()
    vi.mocked(candidateAt).mockImplementation(() => useDoc.getState().doc.nodes.b)
    gesture.move(at(300, 10))
    rest(DROP_HOLD_MS - 1)
    expect(offer()).toBeNull()
    rest(1)
    expect(offer()?.targetId).toBe('b')
  })

  it('a tremble of 3 px at the shape\'s edge changes nothing, though the pointer is off the shape', () => {
    const gesture = held()
    gesture.move(at(300, 10))
    rest()
    vi.mocked(candidateAt).mockReturnValue(null)
    gesture.move(at(303, 10))
    expect(offer()?.targetId).toBe('b')
    gesture.move(at(305, 10))
    expect(offer()).toBeNull()
  })

  it('a hand that slowed into its stop at the edge: the tremble is counted from where it stopped', () => {
    const gesture = held()
    for (const x of [270, 296.5, 299.5, 300]) gesture.move(at(x, 10))
    rest()
    expect(vi.mocked(answerAt)).toHaveBeenCalledWith({ x: 300, y: 10 }, ['a'], 'a')
    vi.mocked(candidateAt).mockReturnValue(null)
    gesture.move(at(303, 10))
    expect(offer()?.targetId).toBe('b')
    gesture.move(at(305, 10))
    expect(offer()).toBeNull()
  })

  it('moved within the shape and rested anew at its edge: a tremble there changes nothing, and the store is not written', () => {
    const gesture = held()
    gesture.move(at(300, 10))
    rest()
    const shown = offer()
    for (const x of [320, 345, 352.5, 353]) gesture.move(at(x, 10))
    rest()
    vi.mocked(candidateAt).mockReturnValue(null)
    gesture.move(at(356, 10))
    expect(offer()).toBe(shown)
    expect(vi.mocked(answerAt)).toHaveBeenCalledTimes(1)
    gesture.move(at(358, 10))
    expect(offer()).toBeNull()
  })

  it('a rest off the shape, within the tremble, moves nothing: the offer still goes at the slop from where it rested on the shape', () => {
    const gesture = held()
    gesture.move(at(300, 10))
    rest()
    vi.mocked(candidateAt).mockReturnValue(null)
    gesture.move(at(303, 10))
    rest(3 * DROP_HOLD_MS)
    expect(offer()?.targetId).toBe('b')
    gesture.move(at(306, 10))
    expect(offer()).toBeNull()
  })

  it('goes when Ctrl goes down, and when Alt makes the drag a copy', () => {
    for (const key of ['mod', 'alt'] as const) {
      const gesture = held()
      gesture.move(at(300, 10))
      rest()
      expect(offer()).not.toBeNull()
      if (key === 'alt') drag = { ids: ['a2'], copy: true, onRail: false }
      gesture.modifiers?.(at(300, 10, { [key]: true }))
      expect(offer()).toBeNull()
      gesture.cancel()
      drag = { ids: ['a'], copy: false, onRail: false }
    }
  })

  it('a refusal shows its sentence, and a shape too small its own in the bar: both go as an offer goes', () => {
    vi.mocked(answerAt).mockReturnValue({ targetId: 'b', refusal: 'CI pipeline is locked: unlock it to put shapes inside it.' })
    const gesture = held()
    gesture.move(at(300, 10))
    rest()
    expect(offer()).toMatchObject({ refused: true, says: 'CI pipeline is locked: unlock it to put shapes inside it.', bar: 'CI pipeline is locked: unlock it to put shapes inside it. Let go to lay it here.' })
    vi.mocked(candidateAt).mockReturnValue(null)
    gesture.move(at(500, 10))
    expect(offer()).toBeNull()
    vi.mocked(answerAt).mockReturnValue({ targetId: 'b', tooSmall: true })
    gesture.move(at(300, 10))
    rest()
    expect(offer()).toMatchObject({ refused: true, says: '', bar: 'Zoom in to put it inside CI pipeline.' })
  })
})

describe('the letting go', () => {
  it('under an offer: the move is called off, then the door, in that order, and the move\'s release never', () => {
    const gesture = held()
    gesture.move(at(300, 10))
    rest()
    expect(gesture.release(at(300, 10))).toBe('done')
    expect(names()).toEqual(['move', 'cancel', 'door'])
    expect(calls[2]).toEqual(['door', ['a'], 'b'])
    expect(offer()).toBeNull()
    expect(useDropInto.getState().landed).toEqual({ targetId: 'b', makes: false })
  })

  it('a door that answers false: nothing closes onto the shape', () => {
    vi.mocked(moveShapesInto).mockReturnValue(false)
    const gesture = held()
    gesture.move(at(300, 10))
    rest()
    gesture.release(at(300, 10))
    expect(useDropInto.getState().landed).toBeNull()
    expect(names()).toEqual(['move', 'cancel'])
  })

  const plain: Array<[what: string, play: (gesture: Gesture) => PointerSample]> = [
    ['under no offer', (g) => (g.move(at(300, 10)), at(300, 10))],
    ['under a refusal', (g) => (vi.mocked(answerAt).mockReturnValue({ targetId: 'b', refusal: 'No.' }), g.move(at(300, 10)), rest(), at(300, 10))],
    ['under an offer with Ctrl held', (g) => (g.move(at(300, 10)), rest(), at(300, 10, { mod: true }))],
    ['under an offer, away from the shape', (g) => (g.move(at(300, 10)), rest(), vi.mocked(candidateAt).mockReturnValue(null), at(600, 10))],
  ]
  it.each(plain)('%s: the move\'s own release alone, and nothing through the door', (_, play) => {
    const gesture = held()
    const up = play(gesture)
    expect(gesture.release(up)).toBe('done')
    expect(calls).toEqual([['move', at(300, 10)], ['release', up]])
    expect(vi.mocked(moveShapesInto)).not.toHaveBeenCalled()
    expect(useDropInto.getState()).toEqual({ offer: null, landed: null })
  })

  it('Escape under an offer: the offer down, the move called off, nothing through the door', () => {
    const gesture = held()
    gesture.move(at(300, 10))
    rest()
    gesture.cancel()
    expect(offer()).toBeNull()
    expect(names()).toEqual(['move', 'cancel'])
  })

  it('a lost window under an offer: the offer down, the move kept as it was seen, nothing through the door', () => {
    const gesture = held()
    gesture.move(at(300, 10))
    rest()
    gesture.interrupt()
    expect(offer()).toBeNull()
    expect(names()).toEqual(['move', 'interrupt'])
  })
})

describe('the timer belongs to its gesture', () => {
  it.each(['release', 'cancel', 'interrupt'] as const)('%s clears it, and it fires into nothing after', (end) => {
    const gesture = held()
    gesture.move(at(300, 10))
    expect(vi.getTimerCount()).toBe(1)
    if (end === 'release') gesture.release(at(300, 10))
    else gesture[end]()
    expect(vi.getTimerCount()).toBe(0)
    rest(4 * DROP_HOLD_MS)
    expect(vi.mocked(answerAt)).not.toHaveBeenCalled()
    expect(offer()).toBeNull()
  })

  it('a drag left open, a new document, a second drag: the first timer fires into nothing', () => {
    held().move(at(300, 10))
    load()
    useDoc.getState().begin()
    const second = held()
    second.move(at(40, 10))
    rest(DROP_HOLD_MS - 1)
    second.move(at(300, 40))
    rest(1)
    // The first drag's time is up over "b", on a document it never saw: nothing is asked and nothing shown.
    expect(vi.mocked(answerAt)).not.toHaveBeenCalled()
    expect(offer()).toBeNull()
  })

  it('a drag whose step the document has ended (an undo in the middle of it) is offered nothing', () => {
    held().move(at(300, 10))
    useDoc.getState().cancel()
    rest()
    expect(vi.mocked(answerAt)).not.toHaveBeenCalled()
  })
})

describe('a finger', () => {
  it('may wander 8 px where it rests', () => {
    const gesture = held('a', 'touch')
    gesture.move(at(300, 10))
    rest(200)
    gesture.move(at(307, 10))
    rest(DROP_HOLD_MS - 200)
    expect(offer()?.targetId).toBe('b')
  })

  it('that has dragged never opens the long press\'s menu at its rest: the long press gave up when it travelled', () => {
    const menu = vi.fn()
    const longPress = createLongPressTracker(menu)
    const finger = { pointerId: 7, pointerType: 'touch', isPrimary: true, button: 0, timeStamp: 0 }
    longPress.down({ ...finger, clientX: 0, clientY: 0 })
    const gesture = held('a', 'touch')
    for (const x of [20, 150, 300]) {
      longPress.move({ ...finger, clientX: x, clientY: 10 })
      gesture.move(at(x, 10))
    }
    rest(LONG_PRESS_MS + DROP_HOLD_MS)
    expect(offer()?.targetId).toBe('b')
    expect(menu).not.toHaveBeenCalled()
    expect(longPress.holding()).toBe(false)
  })
})
