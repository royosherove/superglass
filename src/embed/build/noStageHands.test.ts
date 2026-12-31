// @vitest-environment jsdom
import type { ThreeEvent } from '@react-three/fiber'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { homeLoopsOf } from '../../model/homeLoop'
import { LINKED_DIAGRAM_CONCEPT } from '../../model/linkedDiagram'
import { sankeysOf } from '../../model/sankey'
import type { ArchDocument, ID } from '../../model/types'
import { CLICK_TRAVEL } from '../../pointer/gestures'
import { loadSample, SAMPLES } from '../../samples'
import * as controller from '../../scene/interaction/controller'
import { useVisuals } from '../../scene/interaction/visuals'
import { handToTheStage } from '../../scene/readersStage'
import { holdReadOnly } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { useWorkspaceNames } from '../../ui/linkedDiagram/workspaceNames'
import { holdStill } from '../viewer/holdStill'
import { drawingOfTwoLevels, ELSEWHERE, MILL, SACKS } from '../viewer/insideTestkit'
import * as noStageHands from './noStageHands.ts'

/**
 * The controller of the app as a still stage has it (never attached to a stage, so it follows no pointer and
 * begins no gesture) and the stand-in that the build lays for it, each taken through the same steps on the
 * same drawing: what they answer and what stands after every step is the same.
 */
type Hands = Pick<typeof controller, 'claimPointer' | 'nodePointerDown' | 'edgePointerDown' | 'nodeDoubleClick' | 'edgeDoubleClick' | 'homeLoopTextPointerDown' | 'homeLoopTextDoubleClick' | 'takePress' | 'nodePointerEnter' | 'nodePointerLeave' | 'namePointerEnter' | 'namePointerLeave' | 'edgePointerEnter' | 'edgePointerLeave' | 'setWorkProbe' | 'setHomeLoopProbe' | 'setBandProbe' | 'homeLoopUnderPointer' | 'bandUnderPointer' | 'forgetClick'>

/** The doors that only the editor opens: no file on the road of the viewer takes one. */
const OF_THE_EDITOR = [noStageHands.attachInteraction, noStageHands.cancelActiveGesture, noStageHands.cameraMoved, noStageHands.onStageClick, noStageHands.dotPointerDown, noStageHands.dotHover, noStageHands.loopUnderPointer, noStageHands.setOnRimArrow]

/** One step of a reader or of the scene, as data: both hands are given the same list. */
type Step =
  | { does: 'enter'; of: Entered; id: ID }
  | { does: 'leave'; of: Entered; id: ID }
  | { does: 'press'; on: Pressed; id: ID }
  | { does: 'double press'; on: Pressed; id: ID }
  | { does: 'probes'; set: boolean }
  | { does: 'under the pointer' }
  | { does: 'forget the click' }
  | { does: 'stage'; turn: Turn }
/** What the pointer comes onto: a shape, the plate that its name is read on, a connector. */
type Entered = 'shape' | 'name' | 'connector'
/** What a press lands on: a shape, a connector, the text of a loop, or what takes a press for itself (a miniature, the far half of a connector). */
type Pressed = 'shape' | 'connector' | 'loop text' | 'taken'
type Turn = 'a picture is taken' | 'the picture is done' | 'the Connect tool' | 'the Hand tool' | 'the Select tool' | 'one layer alone' | 'every layer'

const LOOP_PROBE: controller.HomeLoopProbe = () => ({ id: 'a-loop', piece: [], trip: 'out' })

/** Does one step and answers what the door answered. */
function take(hands: Hands, step: Step, doc: ArchDocument): unknown {
  if (step.does === 'enter' && step.of === 'name') return hands.namePointerEnter(step.id)
  if (step.does === 'leave' && step.of === 'name') return hands.namePointerLeave(step.id)
  if (step.does === 'enter') return step.of === 'shape' ? hands.nodePointerEnter(step.id) : hands.edgePointerEnter(step.id)
  if (step.does === 'leave') return step.of === 'shape' ? hands.nodePointerLeave(step.id) : hands.edgePointerLeave(step.id)
  if (step.does === 'probes') return [hands.setWorkProbe(step.set ? () => true : null), hands.setHomeLoopProbe(step.set ? LOOP_PROBE : null), hands.setBandProbe(step.set ? () => ({ id: 'a-band', at: { x: 0, y: 0, z: 0 } }) : null)]
  if (step.does === 'under the pointer') return [hands.homeLoopUnderPointer(), hands.bandUnderPointer()]
  if (step.does === 'forget the click') return hands.forgetClick()
  if (step.does === 'stage') {
    const turns: Record<Turn, Partial<ReturnType<typeof useUI.getState>>> = {
      'a picture is taken': { exporting: true },
      'the picture is done': { exporting: false },
      'the Connect tool': { tool: 'connect' },
      'the Hand tool': { tool: 'hand' },
      'the Select tool': { tool: 'select' },
      'one layer alone': { focusLayerIds: [doc.layers[doc.layers.length - 1].id] },
      'every layer': { focusLayerIds: [] },
    }
    return void useUI.setState(turns[step.turn])
  }
  // A press or a double press of a reader: claimed before a thing of the scene forwards it.
  const native = new MouseEvent(step.does === 'press' ? 'pointerdown' : 'dblclick', { button: 0 })
  const stopPropagation = vi.fn()
  const event = { nativeEvent: native, stopPropagation } as unknown as ThreeEvent<PointerEvent> & ThreeEvent<MouseEvent>
  hands.claimPointer(native as PointerEvent)
  const answered =
    step.on === 'taken'
      ? hands.takePress(event, () => stopPropagation())
      : step.on === 'loop text'
        ? (step.does === 'press' ? hands.homeLoopTextPointerDown : hands.homeLoopTextDoubleClick)(event)
        : step.does === 'press'
          ? (step.on === 'shape' ? hands.nodePointerDown : hands.edgePointerDown)(event, step.id)
          : (step.on === 'shape' ? hands.nodeDoubleClick : hands.edgeDoubleClick)(event, step.id)
  return [answered, stopPropagation.mock.calls.length]
}

/** What stands on the stage: the hover, the marks of the editor, what is selected, taken in hand and typed in. */
function standing(): string {
  const { hoveredNodeId, hoveredEdgeId, selection, gesture, editing } = useUI.getState()
  const { dotHostId, hotDot, hotEnd, pullCursor, onWork } = useVisuals.getState()
  return JSON.stringify({ hoveredNodeId, hoveredEdgeId, selection, gesture, editing, dotHostId, hotDot, hotEnd, pullCursor, onWork })
}

/** Takes the steps, says what each answered and what stood after it, and leaves the stage as it found it. */
function walked(hands: Hands, steps: readonly Step[], doc: ArchDocument): string[] {
  const said = steps.map((step) => `${JSON.stringify(step)} -> ${JSON.stringify(take(hands, step, doc))} ${standing()}`)
  useUI.setState({ exporting: false, tool: 'select', focusLayerIds: [] })
  for (const step of steps) if (step.does === 'enter') take(hands, { ...step, does: 'leave' }, doc)
  said.push(`at the end ${standing()}`)
  return said
}

/** The same steps for every drawing: its first shapes and connectors entered, entered again, left, pressed. */
function plainSteps(doc: ArchDocument): Step[] {
  const shapes = Object.keys(doc.nodes).slice(0, 8)
  const connectors = Object.keys(doc.edges).slice(0, 6)
  const on = (id: ID | undefined): ID => id ?? 'nowhere'
  return [
    ...shapes.map((id): Step => ({ does: 'enter', of: 'shape', id })),
    ...connectors.map((id): Step => ({ does: 'enter', of: 'connector', id })),
    { does: 'enter', of: 'shape', id: on(shapes[0]) },
    { does: 'enter', of: 'shape', id: 'nowhere' },
    { does: 'enter', of: 'name', id: on(shapes[2]) },
    { does: 'enter', of: 'name', id: 'nowhere' },
    { does: 'enter', of: 'name', id: on(shapes[1]) },
    { does: 'leave', of: 'name', id: on(shapes[1]) },
    ...[...shapes].reverse().map((id): Step => ({ does: 'leave', of: 'shape', id })),
    { does: 'stage', turn: 'a picture is taken' },
    { does: 'enter', of: 'shape', id: on(shapes[1]) },
    { does: 'stage', turn: 'the picture is done' },
    ...connectors.map((id): Step => ({ does: 'leave', of: 'connector', id })),
    { does: 'probes', set: true },
    { does: 'under the pointer' },
    { does: 'probes', set: false },
    { does: 'forget the click' },
    ...(['press', 'double press'] as const).flatMap((does) => (['shape', 'connector', 'loop text', 'taken'] as const).map((where): Step => ({ does, on: where, id: on(where === 'connector' ? connectors[0] : shapes[0]) }))),
  ]
}

/** A generator of numbers from 0 to 1 that gives the same row for the same seed. */
function seeded(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state)
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296
  }
}

/** Steps drawn by a seed: enters and leaves most of all, then presses, turns of the stage and the other doors. */
function seededSteps(doc: ArchDocument, seed: number, count: number): Step[] {
  const next = seeded(seed)
  const one = <T,>(of: readonly T[]): T => of[Math.floor(next() * of.length)]
  const shapes = [...Object.keys(doc.nodes), 'nowhere']
  const connectors = [...Object.keys(doc.edges), 'nowhere']
  return Array.from({ length: count }, (): Step => {
    const draw = next()
    if (draw < 0.24) return { does: 'enter', of: 'shape', id: one(shapes) }
    if (draw < 0.3) return { does: 'enter', of: 'name', id: one(shapes) }
    if (draw < 0.5) return { does: 'enter', of: 'connector', id: one(connectors) }
    if (draw < 0.58) return { does: 'leave', of: 'shape', id: one(shapes) }
    if (draw < 0.62) return { does: 'leave', of: 'name', id: one(shapes) }
    if (draw < 0.72) return { does: 'leave', of: 'connector', id: one(connectors) }
    if (draw < 0.82) return { does: one(['press', 'double press'] as const), on: one(['shape', 'connector', 'loop text', 'taken'] as const), id: one(shapes) }
    if (draw < 0.92) return { does: 'stage', turn: one(['a picture is taken', 'the picture is done', 'the Connect tool', 'the Hand tool', 'the Select tool', 'one layer alone', 'every layer'] as const) }
    return one<Step>([{ does: 'probes', set: true }, { does: 'probes', set: false }, { does: 'under the pointer' }, { does: 'forget the click' }])
  })
}

/** An example with one shape turned into a link to another diagram: no example of the app holds one. */
function withALink(): ArchDocument {
  const doc = loadSample('layered-system')!
  const [first] = Object.keys(doc.nodes)
  return { ...doc, id: 'with-a-link', nodes: { ...doc.nodes, [first]: { ...doc.nodes[first], concept: LINKED_DIAGRAM_CONCEPT } } }
}

/** Every example of the app, and the made-up one. */
const DRAWINGS: readonly (readonly [id: string, make: () => ArchDocument])[] = [...SAMPLES.map(({ id }) => [id, () => loadSample(id)!] as const), ['with-a-link', withALink]]

/** The drawings of the seeded runs: between them a loop, a band of a Sankey, a zone, layers with names, a diagram inside a shape and a link. */
const SEEDED = ['review-bottleneck', 'five-loops', 'household-budget', 'layered-system', 'built-the-fast-lane', 'agent-platform-2027', 'ticket-in-three-phases', 'with-a-link']
const RUNS = 2000
const STEPS_A_RUN = 24

afterEach(() => {
  holdReadOnly(false)
  useWorkspaceNames.setState({ names: undefined })
  useUI.setState({ appMode: 'factory' })
})

describe('the stand-in of the controller of the stage', () => {
  it('is walked over drawings with a loop, a band of a Sankey, a zone, layers with names, a diagram inside a shape and a link to a diagram', () => {
    const held = SEEDED.map((id) => DRAWINGS.find(([name]) => name === id)![1]())
    const shapes = held.flatMap((doc) => Object.values(doc.nodes))
    expect(held.some((doc) => homeLoopsOf(doc).length > 0)).toBe(true)
    expect(held.some((doc) => sankeysOf(doc).length > 0)).toBe(true)
    expect(shapes.some((shape) => shape.kind === 'zone')).toBe(true)
    expect(held.some((doc) => doc.layers.length > 1 && doc.layers.every((layer) => layer.name !== ''))).toBe(true)
    expect(held.some((doc) => Object.keys(doc.diagrams ?? {}).length > 0)).toBe(true)
    expect(shapes.some((shape) => shape.concept === LINKED_DIAGRAM_CONCEPT)).toBe(true)
  })

  it.each(DRAWINGS)('answers as the controller of the app after every step of a walk over a still drawing: %s', (_id, make) => {
    const doc = make()
    holdStill(doc)
    const steps = plainSteps(doc)
    const [app, still] = [controller, noStageHands].map((hands) => walked(hands, steps, doc))
    expect(app.length).toBeGreaterThan(20)
    expect(still).toEqual(app)
  })

  it.each(SEEDED)(`answers as the controller of the app after every step of ${RUNS / SEEDED.length} seeded runs of ${STEPS_A_RUN} steps: %s`, (id) => {
    const at = SEEDED.indexOf(id)
    const doc = DRAWINGS.find(([name]) => name === id)![1]()
    holdStill(doc)
    const apart: string[] = []
    let hovers = 0
    for (let run = 0; run < RUNS / SEEDED.length; run++) {
      const seed = at * 100_000 + run
      const steps = seededSteps(doc, seed, STEPS_A_RUN)
      const [app, still] = [controller, noStageHands].map((hands) => walked(hands, steps, doc))
      hovers += app.filter((line) => !line.includes('"hoveredNodeId":null,"hoveredEdgeId":null')).length
      const first = app.findIndex((line, index) => line !== still[index])
      if (first >= 0) apart.push(`seed ${seed}, step ${first}: the app ${app[first]} | the stand-in ${still[first]}`)
    }
    expect(apart.slice(0, 3)).toEqual([])
    // The runs are no empty walk: something is hovered after many of their steps.
    expect(hovers).toBeGreaterThan(RUNS / SEEDED.length)
  })

  it('says its sentence, to the console first, at a press, a double press and a taken press that no reader claimed, and at every door that only the editor opens', () => {
    const told = vi.spyOn(console, 'error').mockImplementation(() => {})
    const event = { nativeEvent: new MouseEvent('pointerdown', { button: 0 }), stopPropagation: vi.fn() }
    const doors = [noStageHands.nodePointerDown, noStageHands.edgePointerDown, noStageHands.nodeDoubleClick, noStageHands.edgeDoubleClick, noStageHands.homeLoopTextPointerDown, noStageHands.homeLoopTextDoubleClick, noStageHands.takePress, ...OF_THE_EDITOR] as ((e: unknown, id: string) => unknown)[]
    for (const door of doors) expect(() => door(event, 'a-shape')).toThrow(/^The viewer shows a still drawing: it cannot [a-z ]+\.$/)
    expect(told.mock.calls).toEqual(doors.map(() => ['The viewer shows a still drawing: it cannot take a thing of the drawing in hand.']))
    told.mockRestore()
  })
})

/** An event of a pointer on the page, at a place of the window. */
function pointerEvent(type: string, x: number, more: { button?: number; pointerId?: number } = {}): PointerEvent {
  return Object.assign(new MouseEvent(type, { button: more.button ?? 0, clientX: x, clientY: 40, bubbles: true }), { pointerId: more.pointerId ?? 1 }) as PointerEvent
}

/** A press that the reader claimed and a thing of the scene hands on as taken, with its click. */
function takenPress(more: { button?: number } = {}) {
  const press = pointerEvent('pointerdown', 100, more)
  const event = { nativeEvent: press, stopPropagation: vi.fn() } as unknown as ThreeEvent<PointerEvent>
  const click = vi.fn()
  noStageHands.claimPointer(press)
  return { press, event, click, answered: noStageHands.takePress(event, click) }
}

const sends = (...events: PointerEvent[]): void => events.forEach((event) => window.dispatchEvent(event))

describe('a taken press on the still stage', () => {
  it(`runs its click once where the press of the main button is let go no more than ${CLICK_TRAVEL} px from where it went down, with the place of the release`, () => {
    const { click, answered } = takenPress()
    expect(answered).toBe(false)
    expect(click).not.toHaveBeenCalled()
    sends(pointerEvent('pointermove', 100 + CLICK_TRAVEL - 1), pointerEvent('pointerup', 100 + CLICK_TRAVEL), pointerEvent('pointerup', 100))
    expect(click.mock.calls).toEqual([[{ clientX: 100 + CLICK_TRAVEL, clientY: 40, mods: { shift: false, alt: false, mod: false } }]])
  })

  it.each<[string, { button?: number }, () => PointerEvent[]]>([
    ['a press that travelled and came back to where it went down', {}, () => [pointerEvent('pointermove', 100 + CLICK_TRAVEL + 1), pointerEvent('pointerup', 100)]],
    ['a press that is let go far from where it went down', {}, () => [pointerEvent('pointerup', 100 + CLICK_TRAVEL + 1)]],
    ['a press that the browser called off', {}, () => [pointerEvent('pointercancel', 100), pointerEvent('pointerup', 100)]],
    ['a press of the other button', { button: 2 }, () => [pointerEvent('pointerup', 100, { button: 2 })]],
    ['a press whose end was not heard before the next press of the reader', {}, () => [pointerEvent('pointerup', 100)]],
    ['the release of another pointer', {}, () => [pointerEvent('pointerup', 100, { pointerId: 2 }), pointerEvent('pointermove', 300)]],
  ])('runs no click for %s', (what, button, then) => {
    const { click } = takenPress(button)
    if (what.includes('next press')) noStageHands.claimPointer(pointerEvent('pointerdown', 100))
    sends(...then(), pointerEvent('pointerup', 100))
    expect(click).not.toHaveBeenCalled()
  })

  it('does nothing else: the press is taken from nobody and no event is stopped, nothing is selected, hovered or taken in hand, and after the click it hears no pointer more', () => {
    holdStill(DRAWINGS[0][1]())
    const before = JSON.stringify([useUI.getState().selection, useUI.getState().gesture, useUI.getState().hoveredNodeId, useVisuals.getState()])
    const { press, event, click, answered } = takenPress()
    const release = pointerEvent('pointerup', 100)
    sends(release)
    expect(answered).toBe(false)
    expect(event.stopPropagation).not.toHaveBeenCalled()
    expect([press.defaultPrevented, release.defaultPrevented]).toEqual([false, false])
    expect(JSON.stringify([useUI.getState().selection, useUI.getState().gesture, useUI.getState().hoveredNodeId, useVisuals.getState()])).toBe(before)
    sends(pointerEvent('pointermove', 100), pointerEvent('pointerup', 100))
    expect(click).toHaveBeenCalledTimes(1)
  })

  it('a press that no reader claimed runs no click', () => {
    const told = vi.spyOn(console, 'error').mockImplementation(() => {})
    const click = vi.fn()
    expect(() => noStageHands.takePress(pointerEvent('pointerdown', 100), click)).toThrow('The viewer shows a still drawing')
    sends(pointerEvent('pointerup', 100))
    expect(click).not.toHaveBeenCalled()
    told.mockRestore()
  })
})

describe('a click on a shape of a still stage', () => {
  /** Presses a shape as the scene forwards it, and lets go `travel` px away. */
  function clicks(shape: ID, { travel = 0, button = 0 } = {}): void {
    const press = pointerEvent('pointerdown', 100, { button })
    noStageHands.claimPointer(press)
    noStageHands.nodePointerDown({ nativeEvent: press, stopPropagation: () => {} } as unknown as ThreeEvent<PointerEvent>, shape)
    sends(pointerEvent('pointerup', 100 + travel, { button }))
  }
  const goesInside = vi.fn(async () => true)
  beforeEach(() => {
    goesInside.mockClear()
    holdStill(drawingOfTwoLevels())
    handToTheStage({ goesInside })
  })
  afterEach(() => {
    handToTheStage({ goesInside: undefined })
    useUI.setState({ diagramTransition: null })
  })

  it('goes into the diagram that the shape holds, by the way in of the reader', () => {
    clicks(MILL)
    expect(goesInside.mock.calls).toEqual([[MILL]])
  })

  it('opens nothing for a shape that holds none, a press that travelled, another button, and while a diagram is on its way in or out', () => {
    clicks(SACKS)
    clicks(ELSEWHERE)
    clicks(MILL, { travel: CLICK_TRAVEL + 1 })
    clicks(MILL, { button: 2 })
    useUI.setState({ diagramTransition: 'entering' })
    clicks(MILL)
    expect(goesInside).not.toHaveBeenCalled()
  })

  it('has the hand of the pointer over such a shape and over no other', () => {
    const hands = [MILL, SACKS].map((shape) => {
      noStageHands.nodePointerEnter(shape)
      const { cursor } = document.body.style
      noStageHands.nodePointerLeave(shape)
      return [cursor, document.body.style.cursor]
    })
    expect(hands).toEqual([['pointer', ''], ['', '']])
  })
})
