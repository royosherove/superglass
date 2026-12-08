import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// The stage's own pointer handling is the interaction module's, tested there. Here its hook is a set of
// listeners the test can tell of a click, so that what recording does with one is seen without a pointer.
const stageClicks = vi.hoisted(() => new Set<(click: { node?: string; edge?: string; shift: boolean }) => void>())
vi.mock('../../../scene/interaction', async (original) => ({
  ...(await original<typeof import('../../../scene/interaction')>()),
  onStageClick: (listener: (click: { node?: string; edge?: string; shift: boolean }) => void) => {
    stageClicks.add(listener)
    return () => {
      stageClicks.delete(listener)
    }
  },
}))

import { IS_MAC, registerCommands, unregisterCommands } from '../../../commands/registry'
import { engine, factoryGraph, openScenario, pickScenario, useRun } from '../../../factory'
import { factoryDoc } from '../../../factory/engine/testkit'
import type { ConnectorSpec, ShapeSpec } from '../../../factory/engine/testkit'
import { batchWithInbox, ticketToPr, toldSplit } from '../../../factory/engine/testcases'
import type { CaseSpec } from '../../../factory/engine/testcases'
import { BUILT_IN_SCENARIOS, factoryOf } from '../../../model/factory'
import type { ArchDocument, ID, ScenarioStep } from '../../../model/types'
import { bridge } from '../../../scene/bridge'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import { record, setRecorder } from './actions'
import { addSelection, answer, clicked, keysInCaption, place, recordingKeys, recordingNote, sayHere, take, wayNote, waysNow } from './recording'
import { STORY_DEFAULTS, useStory } from './store'

/**
 * Recording on the real stores and the real engine (docs/design/ai-factory-story.md, 4.4, kept because it
 * works and brought in line with docs/design/ai-factory-spec.md): each kind of click applied, what the
 * document holds after, that one undo puts it back, where the stage is and what the card is left asking; that
 * a recorded step says its own written sentence (9.6), that Record never comes on by itself (9.7) and that
 * nothing is added while the stage is presented (2.8). No time and no sum is pinned.
 */

/** The one built-in scenario, "A working day": Story plays its lead alone. */
const BUILT_IN = BUILT_IN_SCENARIOS[0].id

vi.setConfig({ testTimeout: 60_000 })

/**
 *   trigger > agent > gate > ship > f1 > … > f7     the line; gate > ship twice, on passed and on changed
 *   agent > gateway                                  a call
 *   agent > left > meet, agent > right > meet        two chains just as short
 *   island                                           nothing leads there
 */
const SHAPES: ShapeSpec[] = [
  { id: 'trigger', role: 'source', by: 'system', makes: 'request', label: 'Trigger' },
  { id: 'agent', by: 'agent', takes: 600, label: 'Agent' },
  { id: 'gate', by: 'code', takes: 60, outcomes: { passed: 0.8, failed: 0.1, changed: 0.1 }, label: 'Gate' },
  { id: 'ship', by: 'system', takes: 5, label: 'Ship' },
  { id: 'gateway', by: 'system', takes: 0.05, label: 'Gateway' },
  { id: 'left', by: 'code', takes: 1, label: 'Left' },
  { id: 'right', by: 'code', takes: 1, label: 'Right' },
  { id: 'meet', by: 'code', takes: 1, label: 'Meet' },
  ...[1, 2, 3, 4, 5, 6, 7].map((n): ShapeSpec => ({ id: `f${n}`, by: 'code', takes: 1, label: `Far ${n}` })),
  { id: 'island', by: 'code', takes: 1, label: 'Island' },
]

const CONNECTORS: ConnectorSpec[] = [
  { id: 'e1', from: 'trigger', to: 'agent' },
  { id: 'e2', from: 'agent', to: 'gate' },
  { id: 'e3', from: 'gate', to: 'ship', on: 'passed' },
  { id: 'e4', from: 'gate', to: 'agent', on: 'failed' },
  { id: 'e5', from: 'gate', to: 'ship', on: 'changed' },
  { id: 'c1', from: 'agent', to: 'gateway', role: 'call', carries: 'model-call' },
  { id: 'l1', from: 'agent', to: 'left' },
  { id: 'l2', from: 'left', to: 'meet' },
  { id: 'r2', from: 'agent', to: 'right' },
  { id: 'r3', from: 'right', to: 'meet' },
  { id: 'g0', from: 'ship', to: 'f1' },
  ...[1, 2, 3, 4, 5, 6].map((n): ConnectorSpec => ({ id: `g${n}`, from: `f${n}`, to: `f${n + 1}` })),
]

const small = (): ArchDocument => factoryDoc(SHAPES, CONNECTORS)

const doc = () => useDoc.getState().doc
const own = () => factoryOf(doc()).scenarios
const story = () => useStory.getState()
const undoSteps = () => useDoc.getState().past.length
const undo = () => useDoc.getState().undo()
const redo = () => useDoc.getState().redo()
const toasts = () => useUI.getState().toasts.map((toast) => toast.message)
const hops = () => openScenario().steps.map((step) => step.hops.map((hop) => `${hop.back ? '<' : ''}${hop.edge}`).join('+'))
const connectors = () => Object.values(doc().edges).map((edge) => `${edge.source.nodeId}>${edge.target.nodeId}`)
/** The steps of the scenario in hand that the engine passes over. */
const refused = (): ID[] =>
  engine
    .checkScenario(factoryGraph(), openScenario())
    .filter((problem) => problem.code === 'stepCannotHappen' || problem.code === 'stepWithoutConnector')
    .map((problem) => ('step' in problem.at ? (problem.at.step ?? '') : ''))

const step = (id: ID, edge: ID): ScenarioStep => ({ id, hops: [{ edge }], say: id })
/** The stops of the run on the stage, each as the steps it tells: a step with no caption is told with the one before it (4.6). */
const stops = (): ID[][] => {
  const run = useRun.getState().run
  return run ? engine.readRun(run, factoryGraph()).beats().map((beat) => [...beat.steps]) : []
}
/** Lets every step that is still arriving arrive: no frame is drawn here, so each has the time a step takes. */
const letArrive = () => vi.advanceTimersByTime(20_000)

/** A scenario of the document in hand, with these steps, Record on at its last step. */
function recordOn(steps: ScenarioStep[] = [], start: ID | null = 'trigger'): ID {
  const id = useDoc.getState().addScenario({ name: 'A story', load: 'one', starts: start ? [{ at: { node: start }, when: 0 }] : [], steps })
  pickScenario(id)
  useRun.getState().rerun()
  record(true)
  return id
}

beforeEach(() => {
  vi.useFakeTimers()
  useUI.setState({
    appMode: 'factory',
    factoryView: 'story',
    scenarioId: null,
    toasts: [],
    selection: { nodeIds: [], edgeIds: [] },
    tool: 'select',
    exporting: false,
    presenting: false,
    showUI: true,
    sidePanel: 'design',
    diagramTransition: null,
  })
  useDoc.getState().setDocument(small())
  useRun.setState({ speed: 1, motion: 'beats', lightBeats: true })
  useStory.setState({ settings: { ...STORY_DEFAULTS }, recording: false, asking: null, route: false, angle: null, focus: null, draft: null })
  setRecorder({ addSelection })
  bridge.camera = null
})

afterEach(() => {
  vi.useRealTimers()
})

describe('a click, applied', () => {
  it('the first click says where the work starts: one undo step', () => {
    recordOn([], null)
    const before = undoSteps()
    clicked({ node: 'agent' })
    expect(openScenario().starts).toEqual([{ at: { node: 'agent' }, when: 0 }])
    expect(openScenario().steps).toEqual([])
    expect(undoSteps()).toBe(before + 1)
    expect(story().recording).toBe(true)
    undo()
    expect(openScenario().starts).toEqual([])
  })

  it('one connector away: a step with the sentence Story writes, the stage on it, one undo step', () => {
    recordOn()
    const before = undoSteps()
    clicked({ node: 'agent' })
    expect(hops()).toEqual(['e1'])
    const [added] = openScenario().steps
    expect(added.say).toMatch(/Trigger/)
    expect(added.say).toMatch(/Agent/)
    expect(useRun.getState().beat).toBe(0)
    expect(useRun.getState().status).toBe('ready')
    expect(undoSteps()).toBe(before + 1)
    expect(refused()).toEqual([])
    expect(toasts()).toEqual([])
    undo()
    expect(hops()).toEqual([])
  })

  it('further away: one step for each hop, said in a toast, one undo step', () => {
    recordOn()
    const before = undoSteps()
    clicked({ node: 'gate' })
    expect(hops()).toEqual(['e1', 'e2'])
    expect(openScenario().steps.every((one) => one.say.trim() !== '')).toBe(true)
    expect(toasts()).toEqual(['Added 2 steps, through Agent.'])
    letArrive()
    expect(useRun.getState().beat).toBe(1)
    expect(undoSteps()).toBe(before + 1)
    expect(refused()).toEqual([])
    undo()
    expect(hops()).toEqual([])
  })

  it('two chains just as short: the first is taken and the toast names the other', () => {
    recordOn([step('s1', 'e1')])
    clicked({ node: 'meet' })
    expect(hops()).toEqual(['e1', 'l1', 'l2'])
    expect(toasts()).toEqual(['Added 2 steps, through Left. Another way, just as short, goes through Right.'])
    expect(refused()).toEqual([])
  })

  it('the shape the work is at: a caption with nothing moving, one undo step', () => {
    recordOn([step('s1', 'e1')])
    const before = undoSteps()
    clicked({ node: 'agent' })
    expect(hops()).toEqual(['e1', ''])
    expect(openScenario().steps[1]).toMatchObject({ hops: [], say: '', at: { node: 'agent' } })
    expect(useRun.getState().beat).toBe(1)
    expect(undoSteps()).toBe(before + 1)
    undo()
    expect(hops()).toEqual(['e1'])
  })

  it('a connector: its hop, or the card says where the work is (rule 8)', () => {
    recordOn([step('s1', 'e1')])
    clicked({ edge: 'c1' })
    expect(hops()).toEqual(['e1', 'c1'])
    const before = undoSteps()
    clicked({ edge: 'e3' })
    expect(hops()).toEqual(['e1', 'c1'])
    expect(undoSteps()).toBe(before)
    // Said in the recording part of the stage card, not in a toast.
    expect(recordingNote()).toBe('The work is at Agent. This connector starts at Gate.')
    expect(toasts()).toEqual([])
    // It was about that click: the next one takes it away, and so does the end of recording.
    clicked({ edge: 'e2' })
    expect(recordingNote()).toBeNull()
    clicked({ edge: 'nothing' })
    expect(recordingNote()).not.toBeNull()
    record(false)
    expect(recordingNote()).toBeNull()
  })

  it('with the card not on the screen, why nothing was added is said in a toast', () => {
    // A step asked for with Record off: the recording part is not there to say it.
    const id = useDoc.getState().addScenario({ name: 'A story', load: 'one', starts: [{ at: { node: 'trigger' }, when: 0 }], steps: [step('s1', 'e1')] })
    pickScenario(id)
    useRun.getState().rerun()
    useRun.getState().seekBeat(0)
    clicked({ edge: 'e3' })
    expect(recordingNote()).toBeNull()
    expect(toasts()).toEqual(['The work is at Agent. This connector starts at Gate.'])
  })

  it('"Which way?": the card asks, the answer adds the step as one undo step, "Not now" adds nothing', () => {
    recordOn([step('s1', 'e1'), step('s2', 'e2')])
    const before = undoSteps()
    clicked({ node: 'ship' })
    expect(story().asking).toMatchObject({ kind: 'which' })
    expect(hops()).toEqual(['e1', 'e2'])
    answer('cancel')
    expect(story().asking).toBeNull()
    expect(undoSteps()).toBe(before)
    clicked({ node: 'ship' })
    answer(1)
    expect(story().asking).toBeNull()
    expect(hops()).toEqual(['e1', 'e2', 'e5'])
    expect(undoSteps()).toBe(before + 1)
    expect(refused()).toEqual([])
  })

  it('a long chain is offered: "Add them" adds every step as one undo step', () => {
    recordOn([step('s1', 'e1'), step('s2', 'e2'), step('s3', 'e3')])
    const before = undoSteps()
    clicked({ node: 'f7' })
    expect(story().asking).toMatchObject({ kind: 'far' })
    expect(undoSteps()).toBe(before)
    answer('add')
    expect(hops().slice(3)).toEqual(['g0', 'g1', 'g2', 'g3', 'g4', 'g5', 'g6'])
    expect(toasts()[0]).toMatch(/^Added 7 steps, through Far 1, Far 2 and 4 more\.$/)
    expect(undoSteps()).toBe(before + 1)
    expect(refused()).toEqual([])
    undo()
    expect(hops()).toEqual(['e1', 'e2', 'e3'])
  })

  it('"Connect them": the connector and the step are one undo step, taken back together', () => {
    recordOn([step('s1', 'e1')])
    const before = undoSteps()
    const drawn = connectors()
    clicked({ node: 'island' })
    expect(story().asking).toEqual({ kind: 'connect', from: { node: 'agent' }, to: { node: 'island' } })
    expect(connectors()).toEqual(drawn)
    answer('connect')
    expect(story().asking).toBeNull()
    expect(connectors()).toEqual([...drawn, 'agent>island'])
    const added = openScenario().steps[1]
    const edge = Object.values(doc().edges).find((one) => one.target.nodeId === 'island')
    expect(added.hops).toEqual([{ edge: edge?.id }])
    expect(added.say).toMatch(/Island/)
    expect(useDoc.getState().inGesture()).toBe(false)
    expect(undoSteps()).toBe(before + 1)
    expect(refused()).toEqual([])
    undo()
    expect(connectors()).toEqual(drawn)
    expect(hops()).toEqual(['e1'])
    expect(undoSteps()).toBe(before)
  })

  it('"Connect them" for a long chain draws the short cut instead', () => {
    recordOn([step('s1', 'e1'), step('s2', 'e2'), step('s3', 'e3')])
    const before = undoSteps()
    clicked({ node: 'f7' })
    answer('connect')
    expect(connectors()).toContain('ship>f7')
    expect(hops()).toHaveLength(4)
    expect(undoSteps()).toBe(before + 1)
    expect(refused()).toEqual([])
  })

  it('in the middle of a story a hand-off asks first: "Replace them" is one undo step, "Cancel" changes nothing', () => {
    recordOn([step('s1', 'e1'), step('s2', 'e2'), step('s3', 'e3')])
    useRun.getState().seekBeat(0)
    expect(place().after).toBe(0)
    const before = undoSteps()
    clicked({ node: 'left' })
    expect(story().asking).toMatchObject({ kind: 'replace', lost: 2 })
    answer('cancel')
    expect(hops()).toEqual(['e1', 'e2', 'e3'])
    expect(undoSteps()).toBe(before)
    clicked({ node: 'left' })
    answer('replace')
    expect(hops()).toEqual(['e1', 'l1'])
    expect(useRun.getState().beat).toBe(1)
    expect(undoSteps()).toBe(before + 1)
    expect(refused()).toEqual([])
    undo()
    expect(hops()).toEqual(['e1', 'e2', 'e3'])
  })

  it('in the middle of a story a call and a caption go in after the step on the stage', () => {
    recordOn([step('s1', 'e1'), step('s2', 'e2'), step('s3', 'e3')])
    useRun.getState().seekBeat(0)
    clicked({ node: 'gateway' })
    expect(story().asking).toBeNull()
    expect(hops()).toEqual(['e1', 'c1', 'e2', 'e3'])
    expect(useRun.getState().beat).toBe(1)
    expect(refused()).toEqual([])
    clicked({ node: 'agent' })
    expect(hops()).toEqual(['e1', 'c1', '', 'e2', 'e3'])
    expect(refused()).toEqual([])
  })

  it('what the card asked is dropped when the stage goes to another step', () => {
    recordOn([step('s1', 'e1'), step('s2', 'e2')])
    clicked({ node: 'ship' })
    expect(story().asking).not.toBeNull()
    useRun.getState().seekBeat(0)
    expect(story().asking).toBeNull()
  })
})

/** A click on the stage, as the interaction module tells of one. */
function stageClick(click: { node?: ID; edge?: ID; shift?: boolean }): void {
  for (const listener of [...stageClicks]) listener({ shift: false, ...click })
}

describe('a click on the stage', () => {
  it('is heard only while Record is on', () => {
    expect(stageClicks.size).toBe(0)
    recordOn()
    expect(stageClicks.size).toBe(1)
    record(false)
    expect(stageClicks.size).toBe(0)
    record(true)
    record(true)
    expect(stageClicks.size).toBe(1)
    pickScenario(useDoc.getState().addScenario({ name: 'Another', load: 'one' }))
    expect(story().recording).toBe(false)
    expect(stageClicks.size).toBe(0)
  })

  it('on a shape or a connector does what the decision says', () => {
    recordOn()
    const before = undoSteps()
    stageClick({ node: 'agent' })
    expect(hops()).toEqual(['e1'])
    stageClick({ edge: 'e2' })
    expect(hops()).toEqual(['e1', 'e2'])
    expect(undoSteps()).toBe(before + 2)
    stageClick({ node: 'ship' })
    expect(story().asking).toMatchObject({ kind: 'which' })
    // The next click is a new decision: what was asked is dropped.
    stageClick({ node: 'gate' })
    expect(story().asking).toBeNull()
    expect(hops()).toEqual(['e1', 'e2', ''])
    expect(refused()).toEqual([])
  })

  it('that records clears the selection the stage made for it; one that adds nothing leaves it (rule 2)', () => {
    /** A click as the stage makes it: what was clicked is selected, then the click is told. */
    const pointerClick = (click: { node?: ID; edge?: ID }): void => {
      useUI.getState().select(click.node !== undefined ? { nodeIds: [click.node] } : { edgeIds: [click.edge ?? ''] })
      stageClick(click)
    }
    const selected = (): ID[] => [...useUI.getState().selection.nodeIds, ...useUI.getState().selection.edgeIds]
    recordOn([], null)
    // The start, a step, a connector's hop, a caption: each is recorded, and what was clicked is let go.
    pointerClick({ node: 'trigger' })
    expect(openScenario().starts).toHaveLength(1)
    expect(selected()).toEqual([])
    pointerClick({ node: 'agent' })
    expect(hops()).toEqual(['e1'])
    expect(selected()).toEqual([])
    pointerClick({ edge: 'e2' })
    expect(hops()).toEqual(['e1', 'e2'])
    expect(selected()).toEqual([])
    pointerClick({ node: 'gate' })
    expect(hops()).toEqual(['e1', 'e2', ''])
    expect(selected()).toEqual([])
    // A click that adds nothing leaves what was clicked selected: the card says why, and it is about that.
    pointerClick({ edge: 'g0' })
    expect(recordingNote()).toBe('The work is at Gate. This connector starts at Ship.')
    expect(selected()).toEqual(['g0'])
    // A click the card asks about first stays selected while it asks, and is let go once the answer has recorded the step.
    pointerClick({ node: 'ship' })
    expect(story().asking).toMatchObject({ kind: 'which' })
    expect(selected()).toEqual(['ship'])
    answer(0)
    expect(hops()).toEqual(['e1', 'e2', '', 'e3'])
    expect(selected()).toEqual([])
    // Several steps at once are recorded by the one click.
    pointerClick({ node: 'f2' })
    expect(hops()).toEqual(['e1', 'e2', '', 'e3', 'g0', 'g1'])
    expect(selected()).toEqual([])
    // "Not now" records nothing: the shape stays selected.
    pointerClick({ node: 'island' })
    expect(story().asking).toMatchObject({ kind: 'connect' })
    answer('cancel')
    expect(selected()).toEqual(['island'])
    // "Connect them": the connector and the step, and the shape is let go.
    pointerClick({ node: 'island' })
    answer('connect')
    expect(hops()).toHaveLength(7)
    expect(selected()).toEqual([])
    expect(refused()).toEqual([])
  })

  it('with Shift held adds nothing: that is the stage adding to the selection', () => {
    recordOn([step('s1', 'e1')])
    const before = undoSteps()
    stageClick({ node: 'gate', shift: true })
    expect(hops()).toEqual(['e1'])
    expect(undoSteps()).toBe(before)
    expect(story().asking).toBeNull()
  })

  it('while the stage is presented (the shared presenting) or exported adds nothing: the card is not there to show it', () => {
    recordOn([step('s1', 'e1')])
    const before = undoSteps()
    useUI.setState({ presenting: true })
    stageClick({ node: 'gate' })
    stageClick({ edge: 'e2' })
    expect(hops()).toEqual(['e1'])
    // Record was not turned off by presenting, and what a command cannot add is said in a toast: the card is hidden.
    expect(story().recording).toBe(true)
    clicked({ edge: 'e3' })
    expect(recordingNote()).toBeNull()
    expect(toasts()).toEqual(['The work is at Agent. This connector starts at Gate.'])
    useUI.setState({ presenting: false, toasts: [] })
    useUI.setState({ exporting: true })
    stageClick({ node: 'gate' })
    expect(hops()).toEqual(['e1'])
    expect(undoSteps()).toBe(before)
    expect(story().asking).toBeNull()
    // Record was not turned off by it: back in the interface, a click counts again.
    useUI.setState({ exporting: false })
    expect(story().recording).toBe(true)
    stageClick({ node: 'gate' })
    expect(hops()).toEqual(['e1', 'e2'])
  })

  it('that opens the diagram inside a shape (its badge) adds nothing', () => {
    recordOn([step('s1', 'e1')])
    const before = undoSteps()
    // The badge has begun to open the diagram by the time the click is told.
    useUI.setState({ diagramTransition: 'entering' })
    stageClick({ node: 'agent' })
    stageClick({ node: 'gate' })
    expect(hops()).toEqual(['e1'])
    expect(undoSteps()).toBe(before)
    useUI.setState({ diagramTransition: 'leaving' })
    stageClick({ node: 'gate' })
    expect(hops()).toEqual(['e1'])
    useUI.setState({ diagramTransition: null })
    stageClick({ node: 'gate' })
    expect(hops()).toEqual(['e1', 'e2'])
  })

  it('in another view, or in Basic, adds nothing', () => {
    recordOn([step('s1', 'e1')])
    useUI.setState({ factoryView: 'build' })
    stageClick({ node: 'gate' })
    useUI.setState({ factoryView: 'story', appMode: 'basic' })
    stageClick({ node: 'gate' })
    expect(hops()).toEqual(['e1'])
  })

  it('in the diagram inside a shape names that diagram', () => {
    // The agent gets a diagram of its own: in > check.
    useDoc.getState().setDocument(
      factoryDoc(
        [
          { id: 'trigger', role: 'source', by: 'system', makes: 'request', label: 'Trigger' },
          { id: 'agent', by: 'agent', takes: 60, inside: 'in', label: 'Agent' },
        ],
        [{ id: 'e1', from: 'trigger', to: 'agent' }],
        {
          in: {
            shapes: [
              { id: 'in', role: 'source', by: 'system', makes: 'request', label: 'In' },
              { id: 'check', by: 'code', takes: 5, label: 'Check' },
            ],
            connectors: [{ id: 'i1', from: 'in', to: 'check' }],
          },
        },
      ),
    )
    recordOn([step('s1', 'e1')])
    expect(place().at).toEqual(['agent/in'])
    expect(waysNow()).toMatchObject({ from: 'Agent', inside: { node: 'agent', label: 'Agent' }, ways: [] })
    useDoc.getState().enterDiagram('agent')
    expect(waysNow()).toMatchObject({ from: 'In', inside: null })
    expect(waysNow().ways.map((way) => way.label)).toEqual(['Check'])
    stageClick({ node: 'check' })
    expect(openScenario().steps[1].hops).toEqual([{ edge: 'i1', diagram: 'in' }])
    expect(story().recording).toBe(true)
    expect(refused()).toEqual([])
  })
})

describe('a story that stays outside a shape', () => {
  it('lets the inside run by itself (T7), and can still be taken on from the shape or inside it, from the way in', () => {
    // The agent has a diagram of its own, in > check > done, and hands on to After.
    useDoc.getState().setDocument(
      factoryDoc(
        [
          { id: 'trigger', role: 'source', by: 'system', makes: 'request', label: 'Trigger' },
          { id: 'agent', by: 'agent', takes: 60, inside: 'in', label: 'Agent' },
          { id: 'after', by: 'code', takes: 5, label: 'After' },
        ],
        [
          { id: 'e1', from: 'trigger', to: 'agent' },
          { id: 'e2', from: 'agent', to: 'after' },
        ],
        {
          in: {
            shapes: [
              { id: 'in', role: 'source', by: 'system', makes: 'request', label: 'In' },
              { id: 'check', by: 'code', takes: 5, label: 'Check' },
              { id: 'done', by: 'code', takes: 5, label: 'Done' },
            ],
            connectors: [
              { id: 'i1', from: 'in', to: 'check' },
              { id: 'i2', from: 'check', to: 'done' },
            ],
          },
        },
      ),
    )
    recordOn([step('s1', 'e1')])
    // No step is told inside, so the work has run the inside by itself: the record has it at the end of it.
    const inside = (useRun.getState().run?.spans ?? []).filter((span) => span.kind === 'move').map((span) => span.at)
    expect(inside).toEqual(['e1', 'agent/i1', 'agent/i2'])
    // The story is at the shape still, where the work came in: it can leave the shape, or be told inside it.
    expect(place().at).toEqual(['agent/in'])
    expect(waysNow()).toMatchObject({ from: 'Agent', inside: { node: 'agent', label: 'Agent' }, cannot: null })
    expect(waysNow().ways.map((way) => way.label)).toEqual(['After'])
    useDoc.getState().enterDiagram('agent')
    expect(waysNow()).toMatchObject({ from: 'In', inside: null })
    expect(waysNow().ways.map((way) => way.label)).toEqual(['Check'])
    // Two hand-offs away, inside: the chain from the way in, each hop naming the diagram.
    stageClick({ node: 'done' })
    expect(openScenario().steps.slice(1).map((one) => one.hops)).toEqual([[{ edge: 'i1', diagram: 'in' }], [{ edge: 'i2', diagram: 'in' }]])
    expect(toasts()).toEqual(['Added 2 steps, through Check.'])
    expect(openScenario().steps.every((one) => one.say.trim() !== '')).toBe(true)
    expect(refused()).toEqual([])
    letArrive()
    // Told inside now, the work is where the story left it, and the next click outside is the hop out of the shape.
    expect(place().at).toEqual(['agent/done'])
    useDoc.getState().exitDiagram()
    stageClick({ node: 'after' })
    expect(hops()).toEqual(['e1', 'i1', 'i2', 'e2'])
    expect(refused()).toEqual([])
    expect(story().recording).toBe(true)
  })
})

describe('a diagram that two shapes share', () => {
  it('a step in the second of them is listed and added, and told in that shape (walk 1, step 7)', () => {
    const inner = {
      shapes: [
        { id: 'in', role: 'source' as const, by: 'system' as const, makes: 'request', label: 'In' },
        { id: 'check', by: 'code' as const, takes: 5, label: 'Check' },
      ],
      connectors: [{ id: 'i1', from: 'in', to: 'check' }],
    }
    useDoc.getState().setDocument(
      factoryDoc(
        [
          { id: 'trigger', role: 'source', by: 'system', makes: 'request', label: 'Trigger' },
          { id: 'door', by: 'agent', takes: 60, inside: 'in', label: 'Door' },
          { id: 'between', by: 'code', takes: 1, label: 'Between' },
          { id: 'twin', by: 'agent', takes: 60, inside: 'in', label: 'Twin' },
        ],
        [
          { id: 'e1', from: 'trigger', to: 'door' },
          { id: 'e2', from: 'door', to: 'between' },
          { id: 'e3', from: 'between', to: 'twin' },
        ],
        { in: inner },
      ),
    )
    // Through Door, with no step inside it, to Twin.
    recordOn([step('s1', 'e1'), step('s2', 'e2'), step('s3', 'e3')])
    expect(place().at).toEqual(['twin/in'])
    expect(waysNow()).toMatchObject({ from: 'Twin', inside: { node: 'twin' }, elsewhere: 0 })
    useDoc.getState().enterDiagram('twin')
    const now = waysNow()
    expect(now.ways.map((way) => way.label)).toEqual(['Check'])
    expect(now.cannot).toBeNull()
    const before = undoSteps()
    stageClick({ node: 'check' })
    expect(openScenario().steps[3].hops).toEqual([{ edge: 'i1', diagram: 'in' }])
    expect(undoSteps()).toBe(before + 1)
    expect(refused()).toEqual([])
    expect(toasts()).toEqual([])
    // The engine tells it in Twin's own copy of the diagram, and the work is then at Check inside Twin.
    const told = openScenario().steps[3].id
    const moves = (useRun.getState().run?.spans ?? []).filter((span) => span.kind === 'move' && span.step === told).map((span) => span.at)
    expect(moves).toEqual(['twin/i1'])
    expect(place().at).toEqual(['twin/check'])
    undo()
    expect(hops()).toEqual(['e1', 'e2', 'e3'])
    // In the first shape the work comes to, the same step is told there.
    useDoc.getState().exitDiagram()
    useRun.getState().seekBeat(0)
    expect(place().at).toEqual(['door/in'])
    useDoc.getState().enterDiagram('door')
    expect(waysNow().ways.map((way) => way.label)).toEqual(['Check'])
    // The hand-off out of Door leads to a shape of the diagram outside: it is counted, not listed.
    expect(waysNow().elsewhere).toBe(1)
  })
})

describe('the list and the key', () => {
  it('lists where work can start, then the ways on from where it is', () => {
    recordOn([], null)
    let now = waysNow()
    expect(now.begun).toBe(false)
    expect(now.starts).toEqual([{ at: { node: 'trigger' }, label: 'Trigger' }])
    clicked({ node: 'trigger' })
    now = waysNow()
    expect([now.begun, now.startsAt, now.from]).toEqual([true, 'Trigger', 'Trigger'])
    expect(now.ways.map((way) => `${way.label}: ${wayNote(way)}`)).toEqual(['Agent: hand-off'])
    take(now.ways[0])
    now = waysNow()
    expect([now.startsAt, now.from]).toEqual([null, 'Agent'])
    // Hand-offs, then calls. The ways against an arrow (to Trigger, to Gate) and new work from Trigger are not listed.
    expect(now.ways.map((way) => `${way.label}: ${wayNote(way)}`)).toEqual(['Gate: hand-off', 'Left: hand-off', 'Right: hand-off', 'Gateway: call'])
    expect(now.canSay).toBe(true)
    expect(now.inside).toBeNull()
  })

  it('a way taken from the list is applied as a click is', () => {
    recordOn([step('s1', 'e1')])
    useUI.getState().select({ nodeIds: ['island'] })
    const before = undoSteps()
    take(waysNow().ways[0])
    expect(hops()).toEqual(['e1', 'e2'])
    expect(undoSteps()).toBe(before + 1)
    // It is no click on the stage: whatever is selected stays selected.
    expect(useUI.getState().selection.nodeIds).toEqual(['island'])
    // In the middle of the story the same choice asks first.
    useRun.getState().seekBeat(0)
    take(waysNow().ways[1])
    expect(story().asking).toMatchObject({ kind: 'replace', lost: 1 })
  })

  it('"Say something here" adds a caption about the shape the work is at', () => {
    recordOn([step('s1', 'e1')])
    const before = undoSteps()
    sayHere()
    expect(openScenario().steps[1]).toMatchObject({ hops: [], at: { node: 'agent' } })
    expect(undoSteps()).toBe(before + 1)
  })

  it('"Add the next step" with nothing selected never turns Record on: the keyboard goes to a list "Ways on"', () => {
    const id = useDoc.getState().addScenario({ name: 'A story', load: 'one', starts: [{ at: { node: 'trigger' }, when: 0 }], steps: [step('s1', 'e1'), step('s2', 'e2')] })
    pickScenario(id)
    useRun.getState().rerun()
    useRun.getState().seekBeat(0)
    const before = undoSteps()
    addSelection()
    // Record off: the list is the Story tab's, which comes in front. Nothing is recorded and the stage stays.
    expect(story().recording).toBe(false)
    expect(stageClicks.size).toBe(0)
    expect(story().focus).toBe('waysOn')
    expect(useUI.getState().sidePanel).toBe('view')
    expect(useRun.getState().beat).toBe(0)
    expect(undoSteps()).toBe(before)
    // While a person has Record on the list is the stage card's: no tab is brought in front, the stage stays at its step.
    record(true)
    useRun.getState().seekBeat(0)
    useStory.setState({ focus: null })
    useUI.setState({ sidePanel: 'design' })
    addSelection()
    expect(story().recording).toBe(true)
    expect(story().focus).toBe('waysOn')
    expect(useUI.getState().sidePanel).toBe('design')
    expect(useRun.getState().beat).toBe(0)
    expect(hops()).toEqual(['e1', 'e2'])
  })

  it('"Add the next step" with one shape or connector selected, while Record is on, does what a click on it does', () => {
    recordOn([step('s1', 'e1')])
    useUI.getState().select({ nodeIds: ['gate'] })
    addSelection()
    expect(hops()).toEqual(['e1', 'e2'])
    // From the keyboard the selection stays: the next shape is reached from it (Alt+arrows).
    expect(useUI.getState().selection.nodeIds).toEqual(['gate'])
    useUI.getState().select({ edgeIds: ['e3'] })
    addSelection()
    expect(hops()).toEqual(['e1', 'e2', 'e3'])
    // What the card then asks is answered from the keyboard.
    useUI.getState().select({ nodeIds: ['island'] })
    addSelection()
    expect(story().asking).toMatchObject({ kind: 'connect' })
    expect(story().focus).toBe('waysOn')
    answer('cancel')
    useUI.getState().select({ nodeIds: ['gate', 'ship'] })
    addSelection()
    expect(hops()).toEqual(['e1', 'e2', 'e3'])
    expect(toasts()).toContain('Select one shape or one connector: the step goes there.')
    expect(story().recording).toBe(true)
  })

  it('a step asked for through the recorder with Record off is added as a click adds it, and Record stays off', () => {
    const id = useDoc.getState().addScenario({ name: 'A story', load: 'one', starts: [{ at: { node: 'trigger' }, when: 0 }], steps: [step('s1', 'e1')] })
    pickScenario(id)
    useRun.getState().rerun()
    useRun.getState().seekBeat(0)
    useUI.getState().select({ nodeIds: ['gate'] })
    addSelection()
    expect(hops()).toEqual(['e1', 'e2'])
    expect(openScenario().steps[1].say).toMatch(/Gate/)
    useUI.getState().select({ nodeIds: ['island'] })
    addSelection()
    expect(story().asking).toMatchObject({ kind: 'connect' })
    answer('cancel')
    expect(story().recording).toBe(false)
    expect(stageClicks.size).toBe(0)
  })

  it('with "Caption each step as I go" the caption takes the cursor when the Story tab is showing', () => {
    recordOn()
    clicked({ node: 'agent' })
    expect(story().focus).toBeNull()
    useUI.setState({ sidePanel: 'view' })
    clicked({ node: 'gate' })
    expect(story().focus).toBe('caption')
    useStory.setState({ focus: null })
    story().set({ captionAsIGo: false })
    clicked({ node: 'gate' })
    expect(story().focus).toBeNull()
  })

  it('an answer given with a button of the card leaves the keyboard where it is; a way chosen of "Which way?" is captioned', () => {
    useUI.setState({ sidePanel: 'view' })
    recordOn([step('s1', 'e1')])
    // "Connect them": the next key is the stage's, so that Mod+Z takes the connector and the step back (walk 2, step 6).
    clicked({ node: 'island' })
    answer('connect')
    expect(hops()).toHaveLength(2)
    expect(story().focus).toBeNull()
    undo()
    expect(hops()).toEqual(['e1'])
    // "Replace them".
    useDoc.getState().updateScenario(openScenario().id, { steps: [step('s1', 'e1'), step('s2', 'e2'), step('s3', 'e3')] })
    useRun.getState().rerun()
    useRun.getState().seekBeat(0)
    clicked({ node: 'left' })
    answer('replace')
    expect(hops()).toEqual(['e1', 'l1'])
    expect(story().focus).toBeNull()
    // "Add them".
    useDoc.getState().updateScenario(openScenario().id, { steps: [step('s1', 'e1'), step('s2', 'e2'), step('s3', 'e3')] })
    useRun.getState().rerun()
    useRun.getState().seekBeat(2)
    clicked({ node: 'f7' })
    answer('add')
    expect(hops()).toHaveLength(10)
    expect(story().focus).toBeNull()
    // A row of "Which way?" is a choice of a list, as a row of "Ways on" is.
    useDoc.getState().updateScenario(openScenario().id, { steps: [step('s1', 'e1'), step('s2', 'e2')] })
    useRun.getState().rerun()
    useRun.getState().seekBeat(1)
    clicked({ node: 'ship' })
    answer(0)
    expect(hops()).toEqual(['e1', 'e2', 'e3'])
    expect(story().focus).toBe('caption')
  })
})

describe('several steps at once', () => {
  it('are seen arriving one after the other, and the card is about the last of them from the start', () => {
    useUI.setState({ sidePanel: 'view' })
    recordOn([step('s1', 'e1'), step('s2', 'e2'), step('s3', 'e3')])
    clicked({ node: 'f3' })
    expect(hops()).toEqual(['e1', 'e2', 'e3', 'g0', 'g1', 'g2'])
    // The stage takes the first of the three as a step forward; the card and the next click are at the last.
    expect(useRun.getState().beat).toBe(3)
    expect(waysNow().from).toBe('Far 3')
    expect(story().focus).toBeNull()
    const seen = [useRun.getState().beat]
    for (let i = 0; i < 200 && useRun.getState().beat < 5; i++) {
      vi.advanceTimersByTime(100)
      if (seen[seen.length - 1] !== useRun.getState().beat) seen.push(useRun.getState().beat)
    }
    expect(seen).toEqual([3, 4, 5])
    expect(useRun.getState().playing).toBe(false)
    expect(story().recording).toBe(true)
    // "Caption each step as I go": the caption of the last takes the cursor once it is on the stage.
    expect(story().focus).toBe('caption')
    letArrive()
    expect(useRun.getState().beat).toBe(5)
  })

  it('a click while they arrive is about the end of them, and the stage is there', () => {
    recordOn()
    clicked({ node: 'gate' })
    expect(useRun.getState().beat).toBe(0)
    clicked({ node: 'gate' })
    // The shape the work is at once both have happened: a caption there, after the second.
    expect(hops()).toEqual(['e1', 'e2', ''])
    expect(useRun.getState().beat).toBe(2)
    letArrive()
    expect(useRun.getState().beat).toBe(2)
    expect(refused()).toEqual([])
  })

  it('stay where somebody takes the stage meanwhile, and are all there when recording ends', async () => {
    recordOn()
    // Three connectors away (of the two ways from Gate to Ship, the one drawn first).
    clicked({ node: 'ship' })
    expect(hops()).toEqual(['e1', 'e2', 'e3'])
    expect(useRun.getState().beat).toBe(0)
    useRun.getState().seekBeat(-1)
    letArrive()
    expect(useRun.getState().beat).toBe(-1)
    // An undo while they arrive: the stage is where the person was, and stays there.
    useRun.getState().seekBeat(2)
    clicked({ node: 'f2' })
    expect(useRun.getState().beat).toBe(3)
    undo()
    await Promise.resolve()
    letArrive()
    expect([hops(), useRun.getState().beat]).toEqual([['e1', 'e2', 'e3'], 2])
    // Recording ended while they arrive: the stage is on the last of them.
    clicked({ node: 'f2' })
    expect(useRun.getState().beat).toBe(3)
    record(false)
    expect(useRun.getState().beat).toBe(4)
    letArrive()
    expect(useRun.getState().beat).toBe(4)
  })
})

describe('an undo or a redo while recording', () => {
  it('that takes back every step leaves the stage at the start of the story, Record on', async () => {
    recordOn()
    clicked({ node: 'gate' })
    letArrive()
    expect([hops(), useRun.getState().beat]).toEqual([['e1', 'e2'], 1])
    undo()
    await Promise.resolve()
    expect(hops()).toEqual([])
    expect(story().recording).toBe(true)
    // Not the second beat of the path the work finds by itself, which is what a story with no steps plays as.
    expect(useRun.getState().beat).toBe(-1)
    expect(useRun.getState().status).toBe('ready')
    expect(waysNow()).toMatchObject({ startsAt: 'Trigger', from: 'Trigger' })
    // Redone: the stage is on the step again, as after the click.
    redo()
    await Promise.resolve()
    expect([hops(), useRun.getState().beat]).toEqual([['e1', 'e2'], 1])
    expect(place().at).toEqual(['gate'])
  })

  it('that takes back the last step leaves the stage on the last step that is left', async () => {
    recordOn([step('s1', 'e1')])
    clicked({ node: 'gate' })
    expect(useRun.getState().beat).toBe(1)
    undo()
    await Promise.resolve()
    expect([hops(), useRun.getState().beat]).toEqual([['e1'], 0])
    expect(place().at).toEqual(['agent'])
  })

  it('that takes back a step put in the middle leaves the stage where the person was', async () => {
    recordOn([step('s1', 'e1'), step('s2', 'e2'), step('s3', 'e3')])
    useRun.getState().seekBeat(0)
    clicked({ node: 'agent' })
    expect([hops(), useRun.getState().beat]).toEqual([['e1', '', 'e2', 'e3'], 1])
    undo()
    await Promise.resolve()
    expect([hops(), useRun.getState().beat]).toEqual([['e1', 'e2', 'e3'], 0])
    redo()
    await Promise.resolve()
    expect([hops(), useRun.getState().beat]).toEqual([['e1', '', 'e2', 'e3'], 1])
  })

  it('that takes back "Replace them" puts the steps back and the stage on the step they follow', async () => {
    recordOn([step('s1', 'e1'), step('s2', 'e2'), step('s3', 'e3')])
    useRun.getState().seekBeat(0)
    clicked({ node: 'left' })
    answer('replace')
    expect([hops(), useRun.getState().beat]).toEqual([['e1', 'l1'], 1])
    undo()
    await Promise.resolve()
    expect([hops(), useRun.getState().beat]).toEqual([['e1', 'e2', 'e3'], 0])
    redo()
    await Promise.resolve()
    expect([hops(), useRun.getState().beat]).toEqual([['e1', 'l1'], 1])
  })

  it('that changes no step of the story leaves the stage alone, and so does one with Record off', async () => {
    recordOn([step('s1', 'e1'), step('s2', 'e2')])
    useRun.getState().seekBeat(0)
    useDoc.getState().updateNode('island', { label: 'An island' })
    undo()
    await Promise.resolve()
    expect(useRun.getState().beat).toBe(0)
    // With Record off the playhead is the telling's to place.
    clicked({ node: 'agent' })
    expect([hops(), useRun.getState().beat]).toEqual([['e1', '', 'e2'], 1])
    record(false)
    undo()
    await Promise.resolve()
    expect([hops(), useRun.getState().beat]).toEqual([['e1', 'e2'], 1])
  })
})

describe('the sentence of a recorded step (9.6)', () => {
  it('three steps recorded on the ticket fixture are three stops, each with the written sentence of its own hop', () => {
    const spec = ticketToPr()
    useDoc.getState().setDocument(factoryDoc(spec.shapes, spec.connectors, spec.inner))
    recordOn([], 'ticket')
    const before = undoSteps()
    clicked({ node: 'agent' })
    clicked({ node: 'pr' })
    clicked({ node: 'ci' })
    letArrive()
    expect(hops()).toEqual(['e1', 'e7', 'e8'])
    // The rows of the table of 9.6: the first hop out of a source; a hand-off the kind changes on; a hand-off, the kind stays.
    expect(openScenario().steps.map((one) => one.say)).toEqual([
      'A task comes in at ticket and goes to agent.',
      'agent hands it on to pr, as a pull request.',
      'pr hands the pull request to ci.',
    ])
    expect(undoSteps()).toBe(before + 3)
    expect(refused()).toEqual([])
    // Three stops: no step is told together with the one before it.
    expect(stops()).toEqual(openScenario().steps.map((one) => [one.id]))
    expect(useRun.getState().beats).toBe(3)
    expect(useRun.getState().beat).toBe(2)
    // Mod+Z after each recorded step: one step each.
    undo()
    expect(hops()).toEqual(['e1', 'e7'])
    undo()
    expect(hops()).toEqual(['e1'])
  })

  it('a chain gets a sentence for each of its steps, none of them another step\'s', () => {
    recordOn()
    clicked({ node: 'ship' })
    const said = openScenario().steps.map((one) => one.say)
    expect(said).toHaveLength(3)
    expect(new Set(said).size).toBe(3)
    expect(said[0]).toMatch(/Trigger.*Agent/)
    expect(said[1]).toMatch(/Agent.*Gate/)
    expect(said[2]).toMatch(/Gate.*Ship/)
  })

  it('a step recorded after one that is told together with the step before it is a stop of its own, with its own sentence', () => {
    // Step 2 has no caption: it is told in the stop of step 1 (4.6), and that stop is where Record begins.
    recordOn([step('s1', 'e1'), { id: 's2', hops: [{ edge: 'l1' }], say: '' }])
    expect(stops()).toEqual([['s1', 's2']])
    expect(useRun.getState().beat).toBe(0)
    // The new step goes after the last step the stop tells.
    expect(place().after).toBe(1)
    expect(place().at).toEqual(['left'])
    clicked({ node: 'meet' })
    expect(hops()).toEqual(['e1', 'l1', 'l2'])
    const added = openScenario().steps[2]
    expect(added.say).toMatch(/Left.*Meet/)
    expect(added.say).not.toMatch(/Trigger|Agent/)
    expect(stops()).toEqual([['s1', 's2'], [added.id]])
    expect(useRun.getState().beat).toBe(1)
    expect(refused()).toEqual([])
  })

  it('emptying one caption of a recorded story folds that step alone', () => {
    recordOn()
    clicked({ node: 'agent' })
    clicked({ node: 'gate' })
    clicked({ edge: 'e3' })
    letArrive()
    const [first, second, third] = openScenario().steps
    expect(stops()).toEqual([[first.id], [second.id], [third.id]])
    useDoc.getState().updateScenario(openScenario().id, { steps: [first, { ...second, say: '' }, third] })
    useRun.getState().rerun()
    expect(stops()).toEqual([[first.id, second.id], [third.id]])
  })
})

describe('Escape in the stage card', () => {
  // No page here: the card's handler asks the page only which control has the keyboard.
  beforeEach(() => {
    vi.stubGlobal('document', { activeElement: null })
    vi.stubGlobal('HTMLElement', class {})
  })
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  /** Escape, as the card hears it: whether the key was taken, and kept from going further. */
  function escape(): { prevented: boolean; stopped: boolean } {
    const heard = { prevented: false, stopped: false }
    const event = {
      key: 'Escape',
      defaultPrevented: false,
      metaKey: false,
      ctrlKey: false,
      altKey: false,
      shiftKey: false,
      currentTarget: { contains: () => false },
      preventDefault: () => {
        heard.prevented = true
      },
      stopPropagation: () => {
        heard.stopped = true
      },
    } as unknown as Parameters<typeof recordingKeys>[0]
    recordingKeys(event)
    return heard
  }

  it('takes back what the card asks, then ends recording, and the key goes no further', () => {
    recordOn([step('s1', 'e1')])
    clicked({ node: 'island' })
    expect(story().asking).not.toBeNull()
    expect(escape()).toMatchObject({ prevented: true, stopped: true })
    expect(story().asking).toBeNull()
    expect(story().recording).toBe(true)
    expect(escape()).toMatchObject({ prevented: true, stopped: true })
    expect(story().recording).toBe(false)
    // Nothing is recorded or asked: the key is not the card's.
    expect(escape()).toMatchObject({ prevented: false, stopped: false })
  })

  it('is left to the shared presenting while the stage is presented: Record stays on', () => {
    recordOn([step('s1', 'e1')])
    useUI.setState({ presenting: true })
    expect(escape()).toMatchObject({ prevented: false, stopped: false })
    expect(story().recording).toBe(true)
  })
})

describe('the keyboard after a click that records ("Caption each step as I go", rule 13)', () => {
  // No page here: the caption is a field of the Story tab, which answers the wish for the cursor. This stands
  // in for it: a field that can be given the cursor, hears keys and can lose the cursor again.
  class Field {
    hears = new Map<string, (event: unknown) => void>()
    addEventListener(type: string, listener: (event: unknown) => void): void {
      this.hears.set(type, listener)
    }
    removeEventListener(type: string, listener: (event: unknown) => void): void {
      if (this.hears.get(type) === listener) this.hears.delete(type)
    }
    blur(): void {
      if (page.activeElement !== this) return
      page.activeElement = null
      this.hears.get('blur')?.({})
    }
  }
  const page: { activeElement: Field | null } = { activeElement: null }
  let field: Field

  beforeEach(() => {
    field = new Field()
    page.activeElement = null
    vi.stubGlobal('document', page)
    vi.stubGlobal('HTMLTextAreaElement', Field)
    registerCommands([{ id: 'edit.undo', title: 'Undo', group: 'Edit', keys: ['Mod+Z'], run: () => undo(), enabled: () => undoSteps() > 0 }])
    useUI.setState({ sidePanel: 'view', dialog: null })
  })
  afterEach(() => {
    unregisterCommands(['edit.undo'])
    vi.unstubAllGlobals()
  })

  /** The Story tab answers the wish: its caption field takes the cursor and clears the wish. */
  function tabAnswers(): void {
    expect(story().focus).toBe('caption')
    page.activeElement = field
    useStory.setState({ focus: null })
  }

  /** A key pressed in the field, as the field hears it: whether the key was taken from it. */
  function press(key: string, held: { mod?: boolean; shift?: boolean; repeat?: boolean } = {}): { taken: boolean } {
    const heard = { taken: false }
    field.hears.get('keydown')?.({
      key,
      code: /^[a-z]$/i.test(key) ? `Key${key.toUpperCase()}` : key === '%' ? 'Digit5' : key,
      ctrlKey: !!held.mod && !IS_MAC,
      metaKey: !!held.mod && IS_MAC,
      altKey: false,
      shiftKey: !!held.shift,
      repeat: !!held.repeat,
      isComposing: false,
      defaultPrevented: false,
      getModifierState: () => false,
      preventDefault: () => {
        heard.taken = true
      },
      stopPropagation: () => undefined,
    })
    return heard
  }

  it('Mod+Z with nothing typed takes the step back and gives the keyboard back to the stage: one press, one step', async () => {
    recordOn()
    clicked({ node: 'agent' })
    tabAnswers()
    expect(keysInCaption()).toBe(true)
    clicked({ node: 'gate' })
    // The stage went on to the next step: the cursor is asked for again, for the caption of that one.
    expect(keysInCaption()).toBe(false)
    tabAnswers()
    expect([hops(), keysInCaption()]).toEqual([['e1', 'e2'], true])

    expect(press('z', { mod: true })).toEqual({ taken: true })
    await Promise.resolve()
    expect([hops(), useRun.getState().beat]).toEqual([['e1'], 0])
    expect(page.activeElement).toBeNull()
    expect([keysInCaption(), field.hears.size, story().recording]).toEqual([false, 0, true])
    // The next Mod+Z is the stage's own: nothing of recording's listens any more.
    expect(press('z', { mod: true })).toEqual({ taken: false })
  })

  it('after several steps added at once the caption of the last has the cursor, and Mod+Z there takes them all back', () => {
    recordOn()
    clicked({ node: 'gate' })
    // The cursor is asked for once the last of them is on the stage, not while they arrive.
    expect(story().focus).toBeNull()
    letArrive()
    tabAnswers()
    expect([hops(), useRun.getState().beat, keysInCaption()]).toEqual([['e1', 'e2'], 1, true])
    expect(press('z', { mod: true })).toEqual({ taken: true })
    expect([hops(), story().recording, keysInCaption()]).toEqual([[], true, false])
  })

  it('every other key is the caption\'s: P, Shift+5 and the step keys type there, and so does Mod+Z once something is typed', () => {
    recordOn()
    clicked({ node: 'agent' })
    tabAnswers()
    for (const key of ['p', "'", ';', 'PageDown', 'Enter']) expect(press(key)).toEqual({ taken: false })
    expect(press('%', { shift: true })).toEqual({ taken: false })
    expect(press('a', { mod: true })).toEqual({ taken: false })
    expect(press('z', { mod: true, shift: true })).toEqual({ taken: false })
    expect([hops(), useRun.getState().playing, useUI.getState().presenting, story().recording]).toEqual([['e1'], false, false, true])
    // Typed: taking it back is the field's own, as in any field.
    useStory.setState({ draft: { step: openScenario().steps[0].id, say: 'P' } })
    expect(press('z', { mod: true })).toEqual({ taken: false })
    expect(hops()).toEqual(['e1'])
    // Typed back to what the document holds: nothing of the field's is left to take back.
    useStory.setState({ draft: null })
    expect(press('z', { mod: true })).toEqual({ taken: true })
    expect(hops()).toEqual([])
  })

  it('is the stage\'s again when the field is left, when Record goes off, and when no field took the cursor', () => {
    recordOn()
    clicked({ node: 'agent' })
    tabAnswers()
    expect(keysInCaption()).toBe(true)
    field.blur()
    expect([keysInCaption(), field.hears.size]).toEqual([false, 0])

    clicked({ node: 'gate' })
    tabAnswers()
    expect(keysInCaption()).toBe(true)
    record(false)
    expect([keysInCaption(), field.hears.size]).toEqual([false, 0])

    // The wish was dropped (the tab had no field for it): nothing has the cursor, and nothing is said.
    record(true)
    page.activeElement = null
    sayHere()
    expect(story().focus).toBe('caption')
    useStory.setState({ focus: null })
    expect(keysInCaption()).toBe(false)

    // With the option off the keyboard stays with the stage after a step is added.
    story().set({ captionAsIGo: false })
    sayHere()
    expect([story().focus, keysInCaption()]).toEqual([null, false])
  })

  it('a held key, a dialog and a swap of diagrams: the step stays', () => {
    recordOn()
    clicked({ node: 'agent' })
    tabAnswers()
    useUI.setState({ dialog: 'export' })
    expect(press('z', { mod: true })).toEqual({ taken: false })
    useUI.setState({ dialog: null, diagramTransition: 'entering' })
    expect(press('z', { mod: true })).toEqual({ taken: false })
    useUI.setState({ diagramTransition: null })
    expect(hops()).toEqual(['e1'])
    // A key that is still held from before is taken (the field must not take its own step back) and runs nothing.
    expect(press('z', { mod: true, repeat: true })).toEqual({ taken: true })
    expect([hops(), keysInCaption()]).toEqual([['e1'], false])
  })
})

describe('when Record goes off by itself', () => {
  it('on Play', () => {
    recordOn([step('s1', 'e1'), step('s2', 'e2')])
    useRun.getState().seekBeat(-1)
    useRun.getState().play()
    expect(story().recording).toBe(false)
  })

  it('on another scenario', () => {
    recordOn([step('s1', 'e1')])
    const other = useDoc.getState().addScenario({ name: 'Another', load: 'one' })
    expect(story().recording).toBe(true)
    pickScenario(other)
    expect(story().recording).toBe(false)
  })

  it('not when a built-in scenario becomes the document\'s own by the first click', () => {
    pickScenario(BUILT_IN)
    record(true)
    expect(story().recording).toBe(true)
    expect(own()).toHaveLength(0)
    clicked({ node: 'trigger' })
    expect(own()).toHaveLength(1)
    expect(openScenario().id).toBe(own()[0].id)
    expect(openScenario().starts[0]?.at).toEqual({ node: 'trigger' })
    expect(story().recording).toBe(true)
    clicked({ node: 'agent' })
    expect(hops()).toEqual(['e1'])
    expect(story().recording).toBe(true)
  })

  it('nor when an undo takes that copy back: the built-in scenario is the story again', async () => {
    // Another scenario of the document comes first, so "the first" is not the built-in one.
    useDoc.getState().addScenario({ name: 'Another', load: 'one' })
    pickScenario(BUILT_IN)
    expect(openScenario().id).toBe(BUILT_IN)
    record(true)
    clicked({ node: 'trigger' })
    expect(own()).toHaveLength(2)
    expect(story().recording).toBe(true)
    undo()
    await Promise.resolve()
    expect(own()).toHaveLength(1)
    expect(openScenario().id).toBe(BUILT_IN)
    expect(story().recording).toBe(true)
    // A story that an undo removes altogether ends its recording.
    const made = recordOn([step('s1', 'e1')])
    expect(openScenario().id).toBe(made)
    undo()
    await Promise.resolve()
    expect(own().some((one) => one.id === made)).toBe(false)
    expect(story().recording).toBe(false)
  })
})

describe('a story recorded by clicks alone on the engine\'s fixtures', () => {
  /** Record on, on one of the fixtures, the lead starting at that shape. */
  function open(spec: CaseSpec, start: ID): void {
    useDoc.getState().setDocument(factoryDoc(spec.shapes, spec.connectors, spec.inner))
    recordOn([], start)
  }
  /** A click on each of these shapes in turn, each seen arriving. */
  function clickEach(...nodes: ID[]): void {
    for (const node of nodes) {
      clicked({ node })
      letArrive()
    }
  }
  const said = () => openScenario().steps.map((one) => one.say)

  it('a call into an inbox and the hand-off that picks it up: five stops, each with the row of 9.6 for its hop', () => {
    open(batchWithInbox(), 'mails')
    const before = undoSteps()
    clickEach('filter', 'step', 'inbox')
    // The call leaves the lead where it is, and the hand-off that picks the call up is a way on from there.
    expect(place().at).toEqual(['step'])
    expect(waysNow().ways.map((way) => `${way.label}: ${wayNote(way)}`)).toEqual(['Sent: hand-off', 'Inbox: call', 'Reviewer, from Inbox: hand-off'])
    clickEach('reviewer', 'sent')
    expect(hops()).toEqual(['toFilter', 'kept', 'ask', 'serve', 'toSent'])
    expect(said()).toEqual([
      'An event comes in at Mailbox and goes to Filter.',
      'Kept at Filter. The event goes on to Explain the exceptions.',
      'Explain the exceptions asks Inbox and waits for an answer.',
      'Reviewer picks it up from Inbox.',
      'Explain the exceptions hands the event to Sent.',
    ])
    // One undo step a click, five stops, no step that cannot happen, and nothing left to ask or to say.
    expect(undoSteps()).toBe(before + 5)
    expect(stops()).toEqual(openScenario().steps.map((one) => [one.id]))
    expect(refused()).toEqual([])
    expect([story().asking, recordingNote(), toasts()]).toEqual([null, null, []])
    // The story is at its end: the lead is at Sent, and nothing leads on from there.
    expect(waysNow().ways).toEqual([])
    expect(place().at).toEqual(['sent'])
  })

  it('a split: the story follows the lane that is clicked, through the join, a call into an inbox and its pick-up', () => {
    open(toldSplit(), 'issue')
    clickEach('builder', 'pr')
    // The three lanes are the ways on; a click takes one of them.
    expect(waysNow().ways.map((way) => way.label)).toEqual(['correctness', 'security', 'tests'])
    clickEach('correctness')
    expect(hops()).toEqual(['a', 'b', 'c1'])
    // The lead is in that lane now: another lane is no way on from there, and the card asks before it draws one.
    clicked({ node: 'security' })
    expect(story().asking).toMatchObject({ kind: 'connect' })
    answer('cancel')
    // Two connectors lead to the join, one for each outcome: "Which way?".
    clicked({ node: 'router' })
    expect(story().asking).toMatchObject({ kind: 'which' })
    answer(0)
    letArrive()
    // And two lead on from the join to the release, on approved and on mixed.
    clicked({ node: 'release' })
    expect(story().asking).toMatchObject({ kind: 'which' })
    answer(0)
    letArrive()
    clickEach('inbox', 'owner', 'production')
    expect(hops()).toEqual(['a', 'b', 'c1', 'd1', 'e', 'g', 'h', 'i'])
    const all = said()
    expect(new Set(all).size).toBe(8)
    expect(all.slice(5, 7)).toEqual(['release asks inbox and waits for an answer.', 'owner picks it up from inbox.'])
    expect(stops()).toEqual(openScenario().steps.map((one) => [one.id]))
    expect(refused()).toEqual([])
    expect(place().at).toEqual(['production'])
  })
})
