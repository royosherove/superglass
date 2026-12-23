import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

// The export dialog, a new scenario and a path kept as steps are other modules' commands: here it is enough to
// see that each is asked for. The rest of the registry is the real one.
const { runCommand } = vi.hoisted(() => ({ runCommand: vi.fn((_id: string): boolean => true) }))
vi.mock('../../../commands/registry', async (original) => {
  const real = await original<typeof import('../../../commands/registry')>()
  // Every command is run for real: the mock only keeps a list of what was asked for.
  runCommand.mockImplementation((id: string) => real.runCommand(id))
  return { ...real, runCommand }
})

// The way into and out of a shape's diagram is the stage's, with its veil and its camera. A story that goes
// inside a shape asks for it; here the stage stays where it is.
vi.mock('../../../scene/diagramTransition', async (original) => ({
  ...(await original<typeof import('../../../scene/diagramTransition')>()),
  openDiagramOf: async () => true,
  closeTo: async () => true,
}))

import { factoryCommands } from '../../../commands/defs/factory'
import { splitDefs } from '../../../commands/meta'
import { registerCommands, shortcutLabel } from '../../../commands/registry'
import { engine, factoryGraph, openScenario, pickScenario, runReader, useRun } from '../../../factory'
import { buildStoryboard, storyScript } from '../../../factory/story'
import { ticketToPr } from '../../../factory/engine/testcases'
import { factoryDoc, scenario } from '../../../factory/engine/testkit'
import { leadCase, workName } from '../../../factory/story/path'
import * as steps from '../../../factory/story/steps'
import { otherWays } from '../../../factory/story/ways'
import { createDocument } from '../../../model/defaults'
import { factoryOf } from '../../../model/factory'
import { STATE_MAX_LENGTH } from '../../../model/shapeState'
import type { ArchDocument, ID, Scenario, ScenarioStep } from '../../../model/types'
import { FACTORY_LIMITS, parseDocument, serializeDocument } from '../../../model/validate'
import { bridge } from '../../../scene/bridge'
import { useDoc } from '../../../store/docStore'
import { shapeOnStage } from '../../../store/shapeOnStage'
import { startStoreSync } from '../../../store/sync'
import { useUI } from '../../../store/uiStore'
// The shell follows the scenario in hand through undo and redo too, and in the app it is loaded before these
// actions: so here, for the two to be told of a change in the app's order.
import { useShell } from '../shell'
import {
  addNote,
  addStep,
  branch,
  can,
  commitDraft,
  copyStory,
  deleteStep,
  editCaption,
  editLook,
  exportStory,
  fold,
  followStory,
  goToStep,
  goToSteps,
  goToWay,
  keepPath,
  lightSelection,
  lightsOff,
  lookAtStep,
  looksAtStep,
  moveStep,
  nameWork,
  newStory,
  nextProblem,
  otherWay,
  pickStep,
  record,
  recordFrom,
  removeImpossible,
  retell,
  selectedShape,
  setLook,
  setRecorder,
  setShows,
  setStart,
  setStory,
  setWhen,
  setWorkName,
  showSelection,
  takeFirstWay,
  takeWay,
  toggleRoute,
  whyNot,
} from './actions'
import type { LookChange } from './actions'
import { nextStepNow } from './nextStepNow'
import { onStage, runBeats, STORY_DEFAULTS, useStory, waysOnNow } from './store'

/**
 * Everything a person can do in the Story view, each action once on the real stores and the real engine
 * (docs/design/ai-factory-spec.md, 9.3 and 9.7; what the view keeps beyond them): what the
 * document holds after, that one undo puts it back, where the playhead is and what `useStory` says.
 *
 * On the engine's own fixture "ticket to pull request" (15.3), with a told scenario of 14 steps and a stream,
 * and on small factories drawn here. No time and no sum is pinned: what a run says is read from the run.
 */

vi.setConfig({ testTimeout: 60_000 })

/** Chat message → Agent (asks Model three times) → CI pipeline → Main branch, and a way back from CI on `failed`. */
function small(): ArchDocument {
  return factoryDoc(
    [
      { id: 'chat', label: 'Chat message', role: 'source', by: 'system', makes: 'request', every: 600, varies: 0 },
      { id: 'agent', label: 'Agent', by: 'agent', takes: 100, varies: 0 },
      { id: 'model', label: 'Model', by: 'system', takes: 5, varies: 0 },
      { id: 'ci', label: 'CI pipeline', by: 'code', takes: 200, varies: 0, outcomes: { passed: 0.5, failed: 0.5 } },
      { id: 'main', label: 'Main branch', by: 'system', takes: 1, varies: 0 },
      { id: 'zone', label: 'Sandbox', kind: 'zone', x: 200, z: 300 },
    ],
    [
      { id: 'e1', from: 'chat', to: 'agent' },
      { id: 'e2', from: 'agent', to: 'model', role: 'call', times: 3, carries: 'model-call' },
      { id: 'e3', from: 'agent', to: 'ci' },
      { id: 'e4', from: 'ci', to: 'main', on: 'passed' },
      { id: 'e5', from: 'ci', to: 'agent', on: 'failed' },
    ],
  )
}

/** What the shapes of the engine's fixture are called here, as a drawing would label them. */
const LABELS: Record<string, string> = {
  ticket: 'New ticket',
  agent: 'Coding agent',
  computers: 'Cloud computers',
  gateway: 'LLM gateway',
  model: 'Bedrock',
  tools: 'Tools',
  conversation: 'Conversation',
  pr: 'Pull request',
  ci: 'CI pipeline',
  reviewerAgent: 'Reviewer agent',
  reviewer: 'Reviewer',
  merge: 'Main branch',
  production: 'Production',
}

/** The told story: CI goes red once, the agent fixes it, a person approves. Fourteen steps, each a stop of its own. */
const TOLD: ReadonlyArray<readonly [edge: string, title: string, say: string]> = [
  ['e1', 'A ticket comes in', 'A ticket is assigned to the coding agent.'],
  ['e0', 'Clone the checkpoint', 'It clones the checkpoint, so the computer starts with the repository already in it.'],
  ['e2', 'A pickup note', 'The agent posts a pickup note and a short plan.'],
  ['e4', 'Ask a model', 'It asks a model what to change. Every model call goes through the gateway.'],
  ['e5', 'The model answers', 'The gateway passes the call to the model and brings the answer back.'],
  ['e6', 'Edit and test', 'It edits the code and runs lint and the tests with its tools.'],
  ['e7', 'Open a pull request', 'It opens a pull request with its evidence.'],
  ['e8', 'CI runs', 'CI runs on the pull request.'],
  ['e10', 'CI goes red', 'CI is red. The failure goes back to the agent.'],
  ['e7', 'The agent fixes it', 'The agent reads the log, fixes the test and pushes again.'],
  ['e8', 'CI runs again', 'CI runs again.'],
  ['e9', 'Green', 'Green. A reviewer agent takes the first pass and leaves its comments.'],
  ['e11', 'A person reads it', 'A person reads the pull request and the comments.'],
  ['e13', 'Approved', 'Approved: the pull request merges into the main branch.'],
]

/**
 * The factory these tests stand on: the engine's own fixture "ticket to pull request" (src/factory/engine/
 * testcases.ts; docs/design/ai-factory-spec.md, 15.3) with the names a drawing would give its shapes and one
 * more call, to a checkpoint the agent clones. Two scenarios of the document's own: `s_told`, a story of
 * fourteen steps, and `s_day`, a stream with no steps. No shipped example is read, so the tests hold whatever
 * the examples come to ship with.
 */
function example(): ArchDocument {
  const spec = ticketToPr()
  const shapes = [...spec.shapes.map((shape) => ({ ...shape, label: LABELS[shape.id] ?? shape.id })), { id: 'checkpoint', label: 'Checkpoint', by: 'system' as const, takes: 3 }]
  const connectors = [...spec.connectors, { id: 'e0', from: 'agent', to: 'checkpoint', role: 'call' as const, carries: 'context' as const }]
  const drawn = factoryDoc(shapes, connectors)
  const told = scenario({
    id: 's_told',
    name: 'Ticket to merged pull request',
    about: 'One ticket, step by step: CI goes red once, the agent fixes it, and a person approves the pull request.',
    steps: TOLD.map(([edge, title, say], index) => ({ id: `s_told_${index + 1}`, hops: [{ edge }], title, say })),
  })
  const day = scenario({ id: 's_day', name: 'A busy day of tickets', about: 'Tickets all day.', load: 'stream', clock: { lasts: 8 * 3600 } })
  return { ...drawn, factory: { ...factoryOf(drawn), scenarios: [told, day] } }
}

const doc = () => useDoc.getState().doc
const own = () => factoryOf(doc()).scenarios
const run = () => useRun.getState()
const story = () => useStory.getState()
const ui = () => useUI.getState()
const undoSteps = () => useDoc.getState().past.length
const toasts = () => ui().toasts.map((toast) => toast.message)
/** What a delete says once, with the key of Undo as the registry has it. */
const DELETED = (n: number): string => `Deleted step ${n}. ${shortcutLabel('edit.undo') ?? 'Undo'} brings it back.`
const titles = (scenario: Scenario = openScenario()) => scenario.steps.map((step) => step.title ?? step.say)
const nodeCalled = (label: string): ID => {
  const node = Object.values(doc().nodes).find((one) => one.label === label)
  if (!node) throw new Error(`no shape called ${label}`)
  return node.id
}
/** The steps of the scenario in hand that `checkScenario` rejects. */
const rejected = (scenario: Scenario = openScenario()) =>
  engine
    .checkScenario(factoryGraph(), scenario)
    .map((problem) => ('step' in problem.at ? problem.at.step : undefined))
    .filter((step): step is ID => step !== undefined)

/** The told example without its step "CI runs": the work never reaches CI the first time, so what follows there cannot happen. */
function breakTheStory(): ID[] {
  const told = openScenario()
  useDoc.getState().updateScenario(told.id, { steps: told.steps.filter((step) => step.title !== 'CI runs') })
  const bad = rejected()
  expect(bad.length).toBeGreaterThan(0)
  return bad
}

/** A second story that starts as the told example does (its first eight steps) and then goes straight to green. */
function addGreenWay(): ID {
  const told = own()[0]
  const after = (title: string) => told.steps.filter((step) => step.title === title).map((step) => ({ ...step, id: `green_${step.id}` }))
  const steps = [
    ...told.steps.slice(0, 8).map((step) => ({ ...step, id: `green_${step.id}` })),
    ...after('Green'),
    ...after('A person reads it'),
    ...after('Approved'),
  ]
  return useDoc.getState().addScenario({ name: 'Green the first time', about: 'CI passes at once.', steps })
}

// The shared commands Story runs for what every view does one way: a new scenario, a path kept as steps.
beforeAll(() => {
  registerCommands(splitDefs(factoryCommands()))
})

beforeEach(() => {
  vi.useFakeTimers()
  runCommand.mockClear()
  useUI.setState({
    appMode: 'factory',
    factoryView: 'story',
    scenarioId: null,
    toasts: [],
    selection: { nodeIds: [], edgeIds: [] },
    exporting: false,
    showUI: true,
    sidePanel: 'design',
  })
  useDoc.getState().setDocument(example())
  useRun.setState({ speed: 1, motion: 'beats', lightBeats: true })
  // Story plays the lead alone (2.3): the shell says so when the view opens.
  useRun.getState().wantPart('lead')
  useStory.setState({ settings: { ...STORY_DEFAULTS }, recording: false, asking: null, route: false, angle: null, picked: null, focus: null, draft: null })
  useUI.getState().setPresenting(false)
  setRecorder(null)
  bridge.camera = null
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('the example it is tried on', () => {
  it('is a told story of 14 steps that runs with no step that cannot happen', () => {
    const told = openScenario()
    expect(told.name).toBe('Ticket to merged pull request')
    expect(told.steps).toHaveLength(14)
    expect(rejected()).toEqual([])
    expect(undoSteps()).toBe(0)
  })
})

describe('record', () => {
  it('on: pauses, goes to the last step and sets recording; off: clears what the card asks', () => {
    run().play()
    expect(run().playing).toBe(true)
    record()
    expect(run().playing).toBe(false)
    expect(run().beat).toBe(13)
    expect(onStage().steps.map((step) => step.title)).toEqual(['Approved'])
    expect(story().recording).toBe(true)

    useStory.setState({ asking: { kind: 'connect', from: { node: 'a' }, to: { node: 'b' } } })
    record()
    expect(story().recording).toBe(false)
    expect(story().asking).toBeNull()
    expect(undoSteps()).toBe(0)
  })

  it('with a truth value it is set, not toggled', () => {
    record(false)
    expect(story().recording).toBe(false)
    record(true)
    record(true)
    expect(story().recording).toBe(true)
  })

  it('on a scenario with no steps it starts at the start', () => {
    pickScenario('builtin:day')
    run().seekBeat(2)
    expect(run().beat).toBe(2)
    record(true)
    expect(story().recording).toBe(true)
    expect(run().beat).toBe(-1)
    // Nothing is written until the first click: the built-in scenario is still the one in hand.
    expect(openScenario().id).toBe('builtin:day')
    expect(own()).toHaveLength(2)
  })

  it('needs a shape', () => {
    useDoc.getState().setDocument(createDocument('Empty'))
    record(true)
    expect(story().recording).toBe(false)
    expect(toasts()).toEqual(['Draw a shape first: a story follows work from shape to shape.'])
  })
})

describe('addStep', () => {
  it('while Record is on, one selected shape goes to the recording piece, as a click on it does', () => {
    const addSelection = vi.fn()
    setRecorder({ addSelection })
    useUI.setState({ selection: { nodeIds: [nodeCalled('Reviewer')], edgeIds: [] } })
    // Record is off: the selection is not the recorder's.
    addStep()
    expect(addSelection).not.toHaveBeenCalled()
    record(true)
    addStep()
    expect(addSelection).toHaveBeenCalledTimes(1)
    // With nothing selected the recorder is not asked, Record on or off.
    useUI.setState({ selection: { nodeIds: [], edgeIds: [] } })
    addStep()
    expect(addSelection).toHaveBeenCalledTimes(1)
    expect(story().focus).toBe('waysOn')
  })

  it('with nothing selected, where several ways lead on: nothing is added, the Story tab in front and the keyboard in the rows; Record is never turned on', () => {
    newStory()
    takeFirstWay()
    const history = undoSteps()
    useUI.setState({ showUI: false, sidePanel: 'design' })
    useStory.setState({ focus: null })
    run().play()
    addStep()
    expect(story().recording).toBe(false)
    expect(story().focus).toBe('waysOn')
    expect(ui().sidePanel).toBe('view')
    expect(ui().showUI).toBe(true)
    expect(run().playing).toBe(false)
    expect(undoSteps()).toBe(history)
  })

  it('with nothing selected and one way on: the step is added along it, the Story tab comes to the front, and the keyboard stays where it was', () => {
    newStory()
    useStory.setState({ focus: null })
    useUI.setState({ showUI: false, sidePanel: 'agent' })
    const history = undoSteps()
    addStep()
    expect(openScenario().steps.map((step) => step.hops.map((hop) => hop.edge))).toEqual([['e1']])
    expect(undoSteps()).toBe(history + 1)
    expect(ui().sidePanel).toBe('view')
    expect(ui().showUI).toBe(true)
    expect(story().focus).toBeNull()
    expect(run().beat).toBe(0)
  })

  it('adds after the LAST step from whatever step is on the stage: along the only way, then, at the end of the line, a step that is only a caption with the cursor in it', () => {
    run().seekBeat(1)
    // A shape no way leads to is selected: where one way counts the press does not heed it.
    useUI.setState({ selection: { nodeIds: [nodeCalled('Reviewer')], edgeIds: [] } })
    addStep()
    expect(openScenario().steps).toHaveLength(15)
    expect(openScenario().steps[14].hops).toHaveLength(1)
    expect(run().beat).toBe(14)
    expect(story().focus).toBeNull()
    expect(toasts()).toEqual([])
    // Nothing leads on from Production: the next press is words alone, pointing at where the work is.
    run().seekBeat(1)
    addStep()
    const told = openScenario().steps
    expect(told).toHaveLength(16)
    expect(told[15]).toMatchObject({ hops: [], say: '', at: { node: nodeCalled('Production') } })
    expect(undoSteps()).toBe(2)
    expect(run().beat).toBe(15)
    expect(story().focus).toBe('caption')
    expect(ui().sidePanel).toBe('view')
    useDoc.getState().undo()
    expect(openScenario().steps).toHaveLength(15)
  })

  it('cannot run where no connector leads on and there is no step: the reason says what to draw first', () => {
    useDoc.getState().setDocument(factoryDoc([{ id: 'only', label: 'Inbox', role: 'source', by: 'system', makes: 'request', every: 600, varies: 0 }], []))
    expect(whyNot('addStep')).toBe('Join Inbox to another shape first: a step moves the work along a connector')
    addStep()
    expect(openScenario().steps).toEqual([])
    expect(toasts()).toEqual(['Join Inbox to another shape first: a step moves the work along a connector.'])
  })

  it('needs a shape', () => {
    const addSelection = vi.fn()
    setRecorder({ addSelection })
    useDoc.getState().setDocument(createDocument('Empty'))
    addStep()
    expect(addSelection).not.toHaveBeenCalled()
    expect(story().recording).toBe(false)
  })
})

describe('ways on: takeWay, takeFirstWay and addStep with a selection (9.4, 9.7; check 13)', () => {
  /** The connectors the steps of the scenario in hand travel, in order. */
  const edges = () => openScenario().steps.map((step) => step.hops.map((hop) => hop.edge).join('+'))

  it('a new story, then the first way on five times: five steps along the main way, each with its written sentence, each one undo step, Record never on', () => {
    newStory()
    const made = openScenario().id
    expect(waysOnNow().from).toBe('New ticket')
    const history = undoSteps()
    for (let n = 1; n <= 5; n++) {
      takeFirstWay()
      expect(openScenario().steps).toHaveLength(n)
      expect(undoSteps()).toBe(history + n)
      // The stage shows the new hop arrive: the playhead is on the step that was added.
      expect(run().beat).toBe(n - 1)
      expect(onStage().step?.id).toBe(openScenario().steps[n - 1].id)
      expect(story().recording).toBe(false)
    }
    expect(openScenario().id).toBe(made)
    expect(edges()).toEqual(['e1', 'e7', 'e8', 'e9', 'e11'])
    const said = openScenario().steps.map((step) => step.say)
    expect(said[0]).toBe('A task comes in at New ticket and goes to Coding agent.')
    expect(said[1]).toBe('Coding agent hands it on to Pull request, as a pull request.')
    expect(said[3]).toBe('Passed at CI pipeline. The pull request goes on to Reviewer agent.')
    for (const sentence of said) expect(sentence).toMatch(/^[A-Z].*\.$/s)
    expect(new Set(openScenario().steps.map((step) => step.id)).size).toBe(5)
    expect(rejected()).toEqual([])
    expect(run().status).toBe('ready')
    expect(run().beats).toBe(5)
    expect(waysOnNow().from).toBe('Reviewer')
    expect(toasts()).toEqual([])

    // Each press was one undo step: five undos take the five steps back, one at a time.
    for (let n = 4; n >= 0; n--) {
      useDoc.getState().undo()
      expect(openScenario().steps).toHaveLength(n)
    }
    expect(openScenario().id).toBe(made)
  })

  it('pressed again and again it walks the main path to its end, and then says that nothing leads on', () => {
    newStory()
    for (let n = 0; n < 7; n++) takeFirstWay()
    expect(edges()).toEqual(['e1', 'e7', 'e8', 'e9', 'e11', 'e13', 'e15'])
    expect(rejected()).toEqual([])
    const before = doc()
    takeFirstWay()
    // No second ticket is sent: what is left at the end of the line is a new piece of work out of the source.
    expect(doc()).toBe(before)
    expect(toasts()).toEqual(['No connector leads on from Production.'])
  })

  it('the first step of a built-in scenario copies it into the document first: one undo step takes the step and the copy back', () => {
    pickScenario('builtin:day')
    takeFirstWay()
    const copy = openScenario()
    expect(copy.id).not.toBe('builtin:day')
    expect(own()).toHaveLength(3)
    expect(copy).toMatchObject({ name: 'A working day', load: 'stream' })
    expect(edges()).toEqual(['e1'])
    expect(onStage().step?.id).toBe(copy.steps[0].id)
    expect(undoSteps()).toBe(1)
    useDoc.getState().undo()
    expect(own()).toHaveLength(2)
    expect(openScenario().id).toBe('builtin:day')
  })

  it('takeWay adds the step along the way it is given, after the last step, wherever the stage is', () => {
    const told = openScenario()
    useDoc.getState().updateScenario(told.id, { steps: told.steps.slice(0, 8) })
    run().seekBeat(2)
    run().play()
    // After "CI runs" the lead is at CI: the main way is on passed, the other way goes back to the agent.
    const now = waysOnNow()
    expect(now.from).toBe('CI pipeline')
    expect(now.ways.map((way) => way.label).slice(0, 2)).toEqual(['Reviewer agent, on passed', 'Coding agent, on failed'])
    const back = now.ways[1]
    const history = undoSteps()
    takeWay(back)
    const after = openScenario()
    expect(after.steps).toHaveLength(9)
    expect(after.steps.slice(0, 8)).toEqual(told.steps.slice(0, 8))
    expect(after.steps[8].hops).toEqual([back.hop])
    expect(after.steps[8].say).toBe('Failed at CI pipeline. The pull request goes back to Coding agent.')
    expect(run().playing).toBe(false)
    expect(run().beat).toBe(8)
    expect(rejected()).toEqual([])
    expect(undoSteps()).toBe(history + 1)
    // The answer a caller holds is its own: taking a way changes none of it.
    expect(back.hop).toEqual({ edge: 'e10' })
  })

  it('a way on of a second piece of told work is written from the drawing: what the lead is, and where it has been, is said only of a hop the lead makes', () => {
    newStory()
    for (let n = 0; n < 12 && can('wayOn.first'); n++) takeFirstWay()
    const walked = openScenario().steps.length
    // The lead's line has ended: a row of new work sends a second ticket, and that ticket's ways on are offered.
    const more = waysOnNow().ways.find((way) => way.kind === 'newWork')
    expect(more).toBeDefined()
    takeWay(more!)
    const next = waysOnNow().ways.find((way) => way.kind === 'next' && way.label.startsWith('Pull request'))
    expect(next).toBeDefined()
    takeWay(next!)
    const steps = openScenario().steps
    expect(steps).toHaveLength(walked + 2)
    // The second ticket is a task at Coding agent, whatever the lead has become by the end of its line.
    expect(steps[walked + 1].say).toBe(steps[1].say)
    expect(steps[walked + 1].say).toBe('Coding agent hands it on to Pull request, as a pull request.')
    expect(rejected()).toEqual([])
  })

  it('a new step is its own stop even when the last step is told together with the one before it', () => {
    const told = openScenario()
    useDoc.getState().updateScenario(told.id, { steps: told.steps.slice(0, 8).map((step, at) => (at === 7 ? { ...step, say: '' } : step)) })
    takeFirstWay()
    expect(openScenario().steps).toHaveLength(9)
    expect(run().beats).toBe(8)
    expect(run().beat).toBe(7)
    expect(onStage().step?.id).toBe(openScenario().steps[8].id)
  })

  it('addStep with one shape selected takes the way on that leads to it; with one a way does not lead to, the rows are the person’s to choose from', () => {
    newStory()
    useUI.setState({ toasts: [] })
    useUI.setState({ selection: { nodeIds: [nodeCalled('Coding agent')], edgeIds: [] } })
    addStep()
    expect(edges()).toEqual(['e1'])
    expect(story().recording).toBe(false)
    // From the coding agent no connector leads to the reviewer agent, and several ways lead on: nothing is added,
    // the rows under the button take the keyboard, and the tab says above them that no connector leads there.
    useUI.setState({ selection: { nodeIds: [nodeCalled('Reviewer agent')], edgeIds: [] } })
    useStory.setState({ focus: null })
    const before = doc()
    addStep()
    expect(doc()).toBe(before)
    expect(toasts()).toEqual([])
    expect(story().focus).toBe('waysOn')
    expect(nextStepNow().aside).toBe('No connector leads from Coding agent to Reviewer agent.')
    // A call is a way on too: "Tools, a call".
    useUI.setState({ toasts: [], selection: { nodeIds: [nodeCalled('Tools')], edgeIds: [] } })
    addStep()
    expect(edges()).toEqual(['e1', 'e6'])
    expect(toasts()).toEqual([])
  })

  it('addStep with one connector selected takes the way on along it; where no way on goes along it, the rows are the person’s to choose from', () => {
    newStory()
    useUI.setState({ toasts: [], selection: { nodeIds: [], edgeIds: ['e1'] } })
    addStep()
    expect(edges()).toEqual(['e1'])
    useUI.setState({ selection: { nodeIds: [], edgeIds: ['e13'] } })
    addStep()
    expect(edges()).toEqual(['e1'])
    expect(toasts()).toEqual([])
    expect(nextStepNow().aside).toBe('No connector leads from Coding agent to Main branch.')
  })

  it('check 13: five steps, a connector deleted, the next step that cannot happen, and the story mended', () => {
    newStory()
    for (let n = 0; n < 5; n++) takeFirstWay()
    useDoc.getState().removeEdges(['e8'])
    vi.advanceTimersByTime(400)
    // Pull request no longer leads to CI: its step keeps its caption and moves nothing (words a person may have
    // written are not deleted behind their back), and the two steps beyond it cannot happen.
    expect(edges()).toEqual(['e1', 'e7', '', 'e9', 'e11'])
    expect(openScenario().steps[2].say).toBe('Pull request hands the pull request to CI pipeline.')
    const bad = rejected()
    expect(bad).toEqual(openScenario().steps.slice(3).map((step) => step.id))
    expect(can('problem.next')).toBe(true)
    nextProblem()
    expect(onStage().step?.id).toBe(bad[0])
    expect(story().focus).toBe('problems')
    removeImpossible()
    expect(edges()).toEqual(['e1', 'e7', ''])
    expect(rejected()).toEqual([])
    expect(can('problem.next')).toBe(false)
    expect(toasts()).toContain('Removed 2 steps that could not happen.')
  })
})

describe('how a shape looks from the step in hand on: setLook', () => {
  const GREY = '#8a8f98'
  const RED = '#d64545'
  const looksOf = (at: number) => openScenario().steps[at].looks
  const select = (...nodeIds: ID[]) => useUI.setState({ selection: { nodeIds, edgeIds: [] } })
  /** The step at that place in hand, with the shape selected. */
  const at = (place: number, node: ID = 'ci') => {
    run().seekBeat(place)
    select(node)
  }
  /** Looks laid on a step as a file or an agent brings them: one edit of the document. */
  const lay = (place: number, looks: unknown[]) =>
    useDoc.getState().apply((draft) => {
      const told = factoryOf(draft).scenarios.find((one) => one.id === openScenario().id)
      if (told) told.steps[place].looks = looks as ScenarioStep['looks']
    })
  const onStageNow = () => {
    const { label, style } = shapeOnStage(doc(), doc().nodes.ci)
    return { name: label, fill: style.fill }
  }

  it('gives a shape that wears nothing a name, then a fill colour beside it: one look of that shape, one undo step each, and the drawing is not written', () => {
    at(3)
    const drawn = doc().nodes.ci
    setLook('ci', { name: 'CI: red' })
    expect(looksOf(3)).toEqual([{ node: 'ci', label: 'CI: red' }])
    expect(undoSteps()).toBe(1)
    setLook('ci', { fill: RED })
    expect(looksOf(3)).toEqual([{ node: 'ci', label: 'CI: red', style: { fill: RED } }])
    expect(undoSteps()).toBe(2)
    expect(lookAtStep('ci')).toEqual({ name: 'CI: red', fill: RED, worn: true })
    expect(doc().nodes.ci).toBe(drawn)
    // The same again is no edit.
    setLook('ci', { name: 'CI: red' })
    setLook('ci', { fill: RED.toUpperCase() })
    expect(undoSteps()).toBe(2)
    expect(run().beat).toBe(3)
  })

  it('says only what an earlier step does not say already, and puts a shape back as drawn by `asDrawn` where an earlier step dresses it', () => {
    lay(2, [{ node: 'ci', label: 'CI: red', style: { fill: RED } }])
    at(4)
    expect(lookAtStep('ci')).toEqual({ name: 'CI: red', fill: RED, worn: true })
    // What the shape wears already is not said again.
    const history = undoSteps()
    setLook('ci', { name: 'CI: red' })
    setLook('ci', { fill: RED })
    expect(looksOf(4)).toBeUndefined()
    expect(undoSteps()).toBe(history)
    setLook('ci', { fill: GREY })
    expect(looksOf(4)).toEqual([{ node: 'ci', style: { fill: GREY } }])
    expect(lookAtStep('ci')).toEqual({ name: 'CI: red', fill: GREY, worn: true })
    // A colour chosen back to the one it would wear without this step takes the fill off the look, and the look goes.
    setLook('ci', { fill: RED })
    expect('looks' in openScenario().steps[4]).toBe(false)
    setLook('ci', { asDrawn: true })
    expect(looksOf(4)).toEqual([{ node: 'ci', asDrawn: true }])
    expect(lookAtStep('ci')).toEqual({ name: doc().nodes.ci.label, fill: doc().nodes.ci.style.fill, worn: false })
    // A name typed on a step that puts the shape back: the look says the name, and the colour of the earlier step is worn again.
    setLook('ci', { name: 'CI: green' })
    expect(looksOf(4)).toEqual([{ node: 'ci', label: 'CI: green' }])
    expect(lookAtStep('ci')).toEqual({ name: 'CI: green', fill: RED, worn: true })
    expect(looksOf(2)).toEqual([{ node: 'ci', label: 'CI: red', style: { fill: RED } }])
  })

  it('keeps the state that the step gives a shape where its name or its colour is changed by hand, and takes it off with the rest by "as drawn"', () => {
    lay(3, [{ node: 'ci', state: 'closed' }])
    at(3)
    setLook('ci', { name: 'CI: red' })
    expect(looksOf(3)).toEqual([{ node: 'ci', label: 'CI: red', state: 'closed' }])
    setLook('ci', { fill: RED })
    expect(JSON.stringify(looksOf(3))).toBe(JSON.stringify([{ node: 'ci', label: 'CI: red', state: 'closed', style: { fill: RED } }]))
    // The name and the colour typed back to those of the drawing: the look is left with its state alone, and stays.
    setLook('ci', { name: doc().nodes.ci.label })
    setLook('ci', { fill: doc().nodes.ci.style.fill })
    expect(looksOf(3)).toEqual([{ node: 'ci', state: 'closed' }])
    setLook('ci', { asDrawn: true })
    expect('looks' in openScenario().steps[3]).toBe(false)
    expect(doc().nodes.ci.state).toBeUndefined()
  })

  it('gives a shape a state from the step in hand on: one look of that shape, beside the name and the fill that the step gives it, one undo step, and the drawing is not written', () => {
    at(3)
    const drawn = doc().nodes.ci
    expect(lookAtStep('ci')?.state).toBeUndefined()
    setLook('ci', { state: '  In review \n' })
    expect(looksOf(3)).toEqual([{ node: 'ci', state: 'In review' }])
    expect(undoSteps()).toBe(1)
    expect(lookAtStep('ci')).toEqual({ name: drawn.label, fill: drawn.style.fill, state: 'In review', worn: true })
    setLook('ci', { name: 'CI: red' })
    setLook('ci', { fill: RED })
    setLook('ci', { state: 'closed' })
    expect(JSON.stringify(looksOf(3))).toBe(JSON.stringify([{ node: 'ci', label: 'CI: red', state: 'closed', style: { fill: RED } }]))
    expect(undoSteps()).toBe(4)
    expect(doc().nodes.ci).toBe(drawn)
    // From that step on, and not before it.
    run().seekBeat(4)
    expect(lookAtStep('ci')?.state).toBe('closed')
    run().seekBeat(2)
    expect(lookAtStep('ci')?.state).toBeUndefined()
  })

  it('takes the state of this step off by an emptied field, by a text that says nothing and by the word None in any capitals, and leaves the name and the fill of this step', () => {
    at(3)
    for (const off of ['', '   ', 'None', 'none', 'NONE']) {
      setLook('ci', { name: 'CI: red' })
      setLook('ci', { state: 'closed' })
      expect(looksOf(3), off).toEqual([{ node: 'ci', label: 'CI: red', state: 'closed' }])
      setLook('ci', { state: off })
      expect(looksOf(3), off).toEqual([{ node: 'ci', label: 'CI: red' }])
      expect(lookAtStep('ci')?.state, off).toBeUndefined()
    }
    // A state alone that is taken off leaves no look.
    setLook('ci', { name: doc().nodes.ci.label })
    setLook('ci', { state: 'closed' })
    setLook('ci', { state: '' })
    expect('looks' in openScenario().steps[3]).toBe(false)
  })

  it('does not say a state that is the same word, in any capitals, as the one the shape would wear without this step, and shows that one again once the state of this step is off', () => {
    lay(2, [{ node: 'ci', state: 'open' }])
    at(3)
    const step = onStage().step
    expect(lookAtStep('ci')).toMatchObject({ state: 'open', stateWithout: 'open' })
    setLook('ci', { state: 'Open' })
    expect(openScenario().steps[3]).toEqual(step)
    expect(undoSteps()).toBe(1)
    setLook('ci', { state: 'closed' })
    expect(lookAtStep('ci')).toMatchObject({ state: 'closed', stateWithout: 'open' })
    setLook('ci', { state: '' })
    expect(openScenario().steps[3]).toEqual(step)
    expect(lookAtStep('ci')).toMatchObject({ state: 'open', stateWithout: 'open' })
    // The state of the shape in the drawing is what it wears where no step says another.
    useDoc.getState().updateNodes(['pr'], { state: 'tested' })
    select('pr')
    expect(lookAtStep('pr')).toMatchObject({ state: 'tested', stateWithout: 'tested', worn: false })
    setLook('pr', { state: 'TESTED' })
    expect(openScenario().steps[3]).toEqual(step)
  })

  it('does not write a state that is longer than a state can be, and keeps the one that the step gives', () => {
    at(3)
    setLook('ci', { state: 'W'.repeat(STATE_MAX_LENGTH) })
    expect(looksOf(3)).toEqual([{ node: 'ci', state: 'W'.repeat(STATE_MAX_LENGTH) }])
    const steps = undoSteps()
    setLook('ci', { state: 'W'.repeat(STATE_MAX_LENGTH + 1) })
    expect(looksOf(3)).toEqual([{ node: 'ci', state: 'W'.repeat(STATE_MAX_LENGTH) }])
    expect(undoSteps()).toBe(steps)
  })

  it('takes a look off where a name is typed back to what the shape would wear without this step, where the name is empty, and by "as drawn"', () => {
    at(3)
    const step = onStage().step
    const drawn = doc().nodes.ci.label
    setLook('ci', { name: 'CI: red' })
    setLook('ci', { name: drawn })
    expect(openScenario().steps[3]).toEqual(step)
    setLook('ci', { name: 'CI: red' })
    setLook('ci', { name: '  ' })
    expect('looks' in openScenario().steps[3]).toBe(false)
    setLook('ci', { name: 'CI: red' })
    setLook('ci', { fill: GREY })
    setLook('ci', { name: '' })
    expect(looksOf(3)).toEqual([{ node: 'ci', style: { fill: GREY } }])
    setLook('ci', { asDrawn: true })
    expect('looks' in openScenario().steps[3]).toBe(false)
    // Nothing is worn: as drawn again writes nothing.
    const history = undoSteps()
    setLook('ci', { asDrawn: true })
    expect(undoSteps()).toBe(history)
  })

  it('leaves one look of the shape where the step held two, at the place of the first, and every other look and step to the letter', () => {
    lay(3, [{ node: 'pr', label: 'PR: open' }, { node: 'ci', label: 'CI: red' }, { node: 'agent', asDrawn: true }, { node: 'ci', style: { fill: RED } }, { node: 'ci', diagram: 'within', label: 'Inside' }])
    lay(5, [{ node: 'ci', asDrawn: true }])
    const others = openScenario().steps.map((step) => step.looks)
    at(3)
    expect(lookAtStep('ci')).toEqual({ name: 'CI: red', fill: RED, worn: true })
    setLook('ci', { fill: GREY })
    expect(looksOf(3)).toEqual([{ node: 'pr', label: 'PR: open' }, { node: 'ci', label: 'CI: red', style: { fill: GREY } }, { node: 'agent', asDrawn: true }, { node: 'ci', diagram: 'within', label: 'Inside' }])
    expect(openScenario().steps.map((step, place) => (place === 3 ? null : step.looks))).toEqual(others.map((looks, place) => (place === 3 ? null : looks)))
    expect(undoSteps()).toBe(3)
    setLook('ci', { asDrawn: true })
    expect(looksOf(3)).toEqual([{ node: 'pr', label: 'PR: open' }, { node: 'agent', asDrawn: true }, { node: 'ci', diagram: 'within', label: 'Inside' }])
  })

  it('names the shapes that look different at the step in hand: those of this step first, each once, then those that an earlier step dressed', () => {
    lay(2, [{ node: 'ci', label: 'CI: red' }, { node: 'pr', style: { fill: GREY } }])
    lay(4, [{ node: 'agent', label: 'Busy' }, { node: 'pr', asDrawn: true }, { node: 'agent', style: { fill: RED } }])
    run().seekBeat(1)
    expect(looksAtStep()).toEqual({ fromThis: [], fromEarlier: [] })
    run().seekBeat(2)
    expect(looksAtStep()).toEqual({ fromThis: [{ node: 'ci' }, { node: 'pr' }], fromEarlier: [] })
    run().seekBeat(3)
    expect(looksAtStep()).toEqual({ fromThis: [], fromEarlier: [{ node: 'ci' }, { node: 'pr' }] })
    run().seekBeat(4)
    expect(looksAtStep()).toEqual({ fromThis: [{ node: 'agent' }, { node: 'pr' }], fromEarlier: [{ node: 'ci' }] })
  })

  it('keeps a name as a file keeps the name of a shape, and refuses the look past what a step holds in one sentence', () => {
    at(3)
    setLook('ci', { name: `  A${String.fromCharCode(27)}[31m\r\nB${String.fromCharCode(0x202e)}  ` })
    const kept = looksOf(3)?.[0].label ?? ''
    expect([...kept].every((letter) => letter === '\n' || letter >= ' ')).toBe(true)
    expect(kept.startsWith('A')).toBe(true)
    setLook('ci', { name: 'N'.repeat(10_001) })
    expect(looksOf(3)?.[0].label).toHaveLength(10_000)
    setLook('ci', { fill: 'crimson' })
    expect(looksOf(3)?.[0].style).toBeUndefined()
    // Every act through the hand is what a file keeps: written and read again with no repair, the same looks.
    setLook('ci', { fill: GREY })
    const read = parseDocument(serializeDocument(doc()))
    expect(read.warnings).toEqual([])
    expect(factoryOf(read.doc).scenarios.find((one) => one.id === openScenario().id)?.steps[3].looks).toEqual(looksOf(3))
    // The 201st look of a step.
    lay(4, Array.from({ length: 200 }, () => ({ node: 'pr', label: 'PR' })))
    at(4)
    const history = undoSteps()
    setLook('ci', { name: 'One more' })
    expect(looksOf(4)).toHaveLength(200)
    expect(undoSteps()).toBe(history)
    expect(toasts()).toContain('A step holds 200 looks of shapes at most.')
    // A look of the shape that the step holds already is changed in its place.
    setLook('pr', { name: 'PR: merged' })
    expect(looksOf(4)).toEqual([{ node: 'pr', label: 'PR: merged' }])
  })

  it('the stage draws what the story now says after each act and after its undo, with no press between', () => {
    at(3)
    const drawn = onStageNow()
    setLook('ci', { name: 'CI: red' })
    expect(onStageNow()).toEqual({ name: 'CI: red', fill: drawn.fill })
    setLook('ci', { fill: GREY })
    expect(onStageNow()).toEqual({ name: 'CI: red', fill: GREY })
    useDoc.getState().undo()
    expect(onStageNow()).toEqual({ name: 'CI: red', fill: drawn.fill })
    useDoc.getState().undo()
    expect(onStageNow()).toEqual(drawn)
    expect(shapeOnStage(doc(), doc().nodes.ci)).toBe(doc().nodes.ci)
    useDoc.getState().redo()
    expect(onStageNow()).toEqual({ name: 'CI: red', fill: drawn.fill })
  })

  it('needs a step of a story in hand and one shape selected, and says which', () => {
    run().seekBeat(3)
    expect(whyNot('story.look')).toBe('Select one shape first')
    select('ci', 'pr')
    expect(whyNot('story.look')).toBe('Select one shape first')
    useUI.setState({ selection: { nodeIds: ['ci'], edgeIds: ['e6'] } })
    expect(whyNot('story.look')).toBe('Select one shape first')
    setLook('ci', { name: 'CI: red' })
    expect(looksOf(3)).toBeUndefined()
    select('ci')
    expect(can('story.look')).toBe(true)
    run().seekBeat(-1)
    expect(whyNot('story.look')).toBe(whyNot('story.shows'))
    expect(lookAtStep('ci')).toBeUndefined()
  })

  /** Ids that are no shape of the drawing, though every object answers to each of them. */
  const NO_SHAPES: ID[] = ['constructor', 'toString', '__proto__', 'hasOwnProperty', 'valueOf']

  it('selectedShape answers as for no selection where the selected id is no shape of the drawing, whatever word it is', () => {
    run().seekBeat(3)
    for (const id of NO_SHAPES) {
      select(id)
      expect(selectedShape(), id).toBeUndefined()
      expect(whyNot('story.look'), id).toBe('Select one shape first')
    }
    select('ci')
    expect(selectedShape()).toBe('ci')
  })

  it('lookAtStep answers nothing for an id that is no shape of the drawing, whatever word it is', () => {
    at(3)
    for (const id of NO_SHAPES) expect(lookAtStep(id), id).toBeUndefined()
    expect(lookAtStep('ci')).toEqual({ name: doc().nodes.ci.label, fill: doc().nodes.ci.style.fill, worn: false })
  })

  it('setLook writes nothing and throws nothing for an id that is no shape of the drawing, whatever word it is', () => {
    // A shape is selected, so the command is on: the act itself asks whether its id is a shape.
    at(3)
    const before = doc()
    const changes: LookChange[] = [{ name: 'A look of no shape' }, { fill: RED }, { asDrawn: true }]
    for (const id of NO_SHAPES) {
      for (const change of changes) {
        expect(() => setLook(id, change), `${id} ${Object.keys(change)[0]}`).not.toThrow()
        expect(doc(), `${id} ${Object.keys(change)[0]}`).toBe(before)
      }
    }
    expect(toasts()).toEqual([])
    // The same with that id as the selection: the command is off, and says so.
    for (const id of NO_SHAPES) {
      select(id)
      for (const change of changes) expect(() => setLook(id, change), `${id} ${Object.keys(change)[0]}`).not.toThrow()
      expect(doc(), id).toBe(before)
    }
    expect(new Set(toasts())).toEqual(new Set(['Select one shape first.']))
    expect(undoSteps()).toBe(0)
    // A shape of the drawing takes its look after it.
    select('ci')
    setLook('ci', { name: 'CI: red' })
    expect(looksOf(3)).toEqual([{ node: 'ci', label: 'CI: red' }])
  })

  it('editLook shows the Story tab, pauses and asks the name field of the look to take the cursor', () => {
    at(3)
    editLook()
    expect(ui().sidePanel).toBe('view')
    expect(story().focus).toBe('look')
    expect(run().playing).toBe(false)
  })
})

describe('what a step brings onto the stage: setShows and showSelection (9.3, 6.6)', () => {
  it('setShows writes the shapes on the step in hand, each once, as one undo step, and the run is not worked out again', () => {
    run().seekBeat(3)
    const step = onStage().step
    if (!step) throw new Error('no step')
    const record = run().run
    setShows([{ node: 'ci' }, { node: 'pr' }, { node: 'ci' }, { node: 'loop', diagram: 'within' }])
    const shown = openScenario().steps[3]
    expect(shown).toEqual({ ...step, shows: [{ node: 'ci' }, { node: 'pr' }, { node: 'loop', diagram: 'within' }] })
    expect(undoSteps()).toBe(1)
    // No new run: what a step shows moves no work. The record's copy of the scenario carries it.
    expect(run().status).toBe('ready')
    expect(run().run?.spans).toBe(record?.spans)
    expect(run().beat).toBe(3)
    // The same again is no edit.
    setShows([{ node: 'ci' }, { node: 'pr' }, { node: 'loop', diagram: 'within' }])
    expect(undoSteps()).toBe(1)
    useDoc.getState().undo()
    expect(openScenario().steps[3]).toEqual(step)
  })

  it('null or none takes the field away', () => {
    run().seekBeat(3)
    const step = onStage().step
    setShows([{ node: 'ci' }])
    expect(openScenario().steps[3].shows).toEqual([{ node: 'ci' }])
    setShows(null)
    expect('shows' in openScenario().steps[3]).toBe(false)
    expect(openScenario().steps[3]).toEqual(step)
    setShows([{ node: 'pr' }])
    setShows([])
    expect('shows' in openScenario().steps[3]).toBe(false)
    // Nothing to take away: no edit.
    const history = undoSteps()
    setShows(null)
    expect(undoSteps()).toBe(history)
  })

  it('holds a step to 200 shapes, as a file does', () => {
    run().seekBeat(0)
    setShows(Array.from({ length: 250 }, (_, n) => ({ node: `n_${n}` })))
    const shows = openScenario().steps[0].shows
    expect(shows).toHaveLength(200)
    expect(shows?.[199]).toEqual({ node: 'n_199' })
  })

  it('showSelection brings the selected shapes of the diagram on the stage; with nothing selected, nothing', () => {
    run().seekBeat(5)
    useUI.setState({ selection: { nodeIds: [nodeCalled('Tools'), nodeCalled('Conversation')], edgeIds: ['e6'] } })
    showSelection()
    expect(openScenario().steps[5].shows).toEqual([{ node: 'tools' }, { node: 'conversation' }])
    expect(undoSteps()).toBe(1)
    useUI.setState({ selection: { nodeIds: [], edgeIds: [] } })
    showSelection()
    expect('shows' in openScenario().steps[5]).toBe(false)
    expect(undoSteps()).toBe(2)
  })

  it('what a step shows is kept through a file', () => {
    run().seekBeat(1)
    setShows([{ node: 'ci' }, { node: 'pr' }])
    const read = parseDocument(JSON.parse(serializeDocument(doc())))
    expect(read.warnings).toEqual([])
    expect(factoryOf(read.doc).scenarios[0].steps[1].shows).toEqual([{ node: 'ci' }, { node: 'pr' }])
  })

  it('needs a step of the story on the stage', () => {
    setShows([{ node: 'ci' }])
    showSelection()
    expect(undoSteps()).toBe(0)
    expect(toasts()).toEqual(["Go to a step first: press ' for the first one."])
  })
})

describe('what else a step lights: lightSelection and lightsOff', () => {
  const NOTHING_SELECTED = 'Select a shape or a connector first'
  const lightsAt = (place: number) => openScenario().steps[place].lights
  const select = (nodeIds: ID[], edgeIds: ID[] = []) => useUI.setState({ selection: { nodeIds, edgeIds } })
  /** Lights laid on a step of a scenario of the document as a file or an agent brings them: one edit of the document. */
  const lay = (place: number, lights: unknown[]) =>
    useDoc.getState().apply((draft) => {
      const told = factoryOf(draft).scenarios.find((one) => one.id === openScenario().id)
      if (told) told.steps[place].lights = lights as ScenarioStep['lights']
    })
  /** Lights of a diagram that is not on the stage, as many as asked for. */
  const elsewhere = (count: number) => Array.from({ length: count }, (_, n) => ({ node: `n_${n}`, diagram: 'within' }))

  it('lights the selected shapes and connectors at the step in hand, shapes first and each once: one undo step, the drawing is not written, the run is not worked out again and the playhead stays', () => {
    run().seekBeat(3)
    const step = onStage().step
    const record = run().run
    const drawn = doc()
    select(['ci', 'pr', 'ci'], ['e6', 'e6'])
    lightSelection()
    expect(openScenario().steps[3]).toEqual({ ...step, lights: [{ node: 'ci' }, { node: 'pr' }, { edge: 'e6' }] })
    expect(openScenario().steps.filter((one) => one.lights !== undefined)).toHaveLength(1)
    expect(undoSteps()).toBe(1)
    expect(doc().nodes).toBe(drawn.nodes)
    expect(doc().edges).toBe(drawn.edges)
    expect(run().status).toBe('ready')
    expect(run().run?.spans).toBe(record?.spans)
    expect(run().beat).toBe(3)
    // The same again is no edit.
    lightSelection()
    expect(undoSteps()).toBe(1)
    expect(toasts()).toEqual([])
    useDoc.getState().undo()
    expect(openScenario().steps[3]).toEqual(step)
  })

  it('the selection becomes the lights of the diagram on the stage: what the step lit there before goes, and a light of another diagram stays before the new ones', () => {
    lay(3, [{ node: 'pr' }, { node: 'loop', diagram: 'within' }, { edge: 'e1' }, { edge: 'i1', diagram: 'within' }])
    run().seekBeat(3)
    select(['ci'])
    lightSelection()
    expect(lightsAt(3)).toEqual([{ node: 'loop', diagram: 'within' }, { edge: 'i1', diagram: 'within' }, { node: 'ci' }])
  })

  it('may light the connector that the step itself travels', () => {
    run().seekBeat(3)
    const [hop] = openScenario().steps[3].hops
    select([], [hop.edge])
    lightSelection()
    expect(openScenario().steps[3]).toMatchObject({ hops: [{ edge: hop.edge }], lights: [{ edge: hop.edge }] })
  })

  it('inside a shape, names the diagram that is on the stage with each light', () => {
    useDoc.getState().setDocument(
      factoryDoc(
        [
          { id: 'chat', label: 'Chat message', role: 'source', by: 'system', makes: 'request', every: 600, varies: 0 },
          { id: 'agent', label: 'Agent', by: 'agent', takes: 100, varies: 0, inside: 'within' },
        ],
        [{ id: 'e1', from: 'chat', to: 'agent' }],
        {
          within: {
            shapes: [
              { id: 'loop', label: 'Agent loop', by: 'agent', takes: 10, varies: 0 },
              { id: 'judge', label: 'Evaluator', by: 'agent', takes: 10, varies: 0 },
            ],
            connectors: [{ id: 'i1', from: 'loop', to: 'judge' }],
          },
        },
      ),
    )
    pickScenario(useDoc.getState().addScenario({ name: 'Inside', steps: [{ id: 'st_1', hops: [{ edge: 'e1' }], say: 'In.' }] }))
    run().seekBeat(0)
    useDoc.getState().enterDiagram('agent')
    // A shape and a connector of the diagram outside are not of this one.
    select(['judge', 'chat'], ['i1', 'e1'])
    lightSelection()
    expect(lightsAt(0)).toEqual([{ node: 'judge', diagram: 'within' }, { edge: 'i1', diagram: 'within' }])
  })

  it('needs a step of a story in hand and a shape or a connector of the diagram selected, and says which; with nothing selected no light is taken off', () => {
    lay(3, [{ node: 'pr' }])
    run().seekBeat(3)
    expect(whyNot('story.lights')).toBe(NOTHING_SELECTED)
    lightSelection()
    expect(lightsAt(3)).toEqual([{ node: 'pr' }])
    expect(toasts()).toEqual([`${NOTHING_SELECTED}.`])
    // Ids that are no shape and no connector of the drawing, though every object answers to each of them.
    for (const id of ['constructor', 'toString', '__proto__', 'hasOwnProperty', 'valueOf']) {
      select([id], [id])
      expect(whyNot('lights'), id).toBe(NOTHING_SELECTED)
    }
    select([], ['e6'])
    expect(can('story.lights')).toBe(true)
    select(['ci'])
    expect(can('lights')).toBe(true)
    run().seekBeat(-1)
    expect(whyNot('story.lights')).toBe(whyNot('story.shows'))
    const history = undoSteps()
    lightSelection()
    expect(undoSteps()).toBe(history)
  })

  it('holds a step to 200 lights: one more than that writes nothing and says so, and 200 are written', () => {
    lay(0, elsewhere(FACTORY_LIMITS.lights - 1))
    run().seekBeat(0)
    select(['ci', 'pr'])
    lightSelection()
    expect(lightsAt(0)).toHaveLength(199)
    expect(toasts()).toEqual(['A step lights 200 shapes and connectors at most.'])
    select(['ci'])
    lightSelection()
    expect(lightsAt(0)).toHaveLength(200)
    expect(lightsAt(0)?.at(-1)).toEqual({ node: 'ci' })
    expect(toasts()).toHaveLength(1)
  })

  it('holds a drawing to 200,000 lights over all its scenarios: one more than that writes nothing and says so, and 200,000 are held', () => {
    const full = elsewhere(FACTORY_LIMITS.lights)
    const steps = FACTORY_LIMITS.lightsInAll / FACTORY_LIMITS.lights
    useDoc.getState().apply((draft) => {
      const day = factoryOf(draft).scenarios.find((one) => one.id === 's_day')
      if (day) day.steps = Array.from({ length: steps }, (_, n) => ({ id: `s_day_${n}`, hops: [], say: 'Meanwhile.', lights: n === 0 ? full.slice(1) : full }))
    })
    run().seekBeat(3)
    select(['ci', 'pr'])
    lightSelection()
    expect(lightsAt(3)).toBeUndefined()
    expect(toasts()).toEqual(['A drawing holds 200,000 lights at most.'])
    select(['ci'])
    lightSelection()
    expect(lightsAt(3)).toEqual([{ node: 'ci' }])
    expect(toasts()).toHaveLength(1)
  })

  it('lightsOff takes every light of the step off, of whichever diagram, as one undo step; with none to take off it is no edit', () => {
    lay(3, [{ node: 'pr' }, { node: 'loop', diagram: 'within' }, { edge: 'e6' }])
    run().seekBeat(3)
    const lit = lightsAt(3)
    const history = undoSteps()
    lightsOff()
    expect('lights' in openScenario().steps[3]).toBe(false)
    expect(undoSteps()).toBe(history + 1)
    lightsOff()
    expect(undoSteps()).toBe(history + 1)
    useDoc.getState().undo()
    expect(lightsAt(3)).toEqual(lit)
  })

  it('a selection that lights what the step lights already in another order is written in the order selected', () => {
    run().seekBeat(3)
    select(['ci', 'pr'])
    lightSelection()
    select(['pr', 'ci'])
    lightSelection()
    expect(lightsAt(3)).toEqual([{ node: 'pr' }, { node: 'ci' }])
    expect(undoSteps()).toBe(2)
  })

  it('shows the Story tab and leaves a story that plays playing', () => {
    run().seekBeat(3)
    useUI.setState({ showUI: false })
    select(['ci'])
    run().play()
    lightSelection()
    expect(ui().showUI).toBe(true)
    expect(ui().sidePanel).toBe('view')
    expect(run().playing).toBe(true)
  })

  it('what a step lights is kept through a file', () => {
    run().seekBeat(1)
    select(['ci'], ['e6'])
    lightSelection()
    const read = parseDocument(JSON.parse(serializeDocument(doc())))
    expect(read.warnings).toEqual([])
    expect(factoryOf(read.doc).scenarios[0].steps[1].lights).toEqual([{ node: 'ci' }, { edge: 'e6' }])
  })
})
describe('fold: telling a step together with the step before it (9.7, 4.6)', () => {
  it('empties the caption of the step in hand, and the stop before tells both; the step stays in hand', () => {
    const told = openScenario()
    run().seekBeat(6)
    run().play()
    fold()
    const after = openScenario()
    expect(after.steps[6]).toEqual({ ...told.steps[6], say: '' })
    expect(after.steps.filter((_step, at) => at !== 6)).toEqual(told.steps.filter((_step, at) => at !== 6))
    expect(undoSteps()).toBe(1)
    // Thirteen stops for fourteen steps, and the playhead on the stop that tells the step.
    expect(run().beats).toBe(13)
    expect(run().beat).toBe(5)
    expect(run().playing).toBe(false)
    expect(onStage().steps.map((step) => step.id)).toEqual([told.steps[5].id, told.steps[6].id])
    expect(onStage().step?.id).toBe(told.steps[6].id)
    expect(rejected()).toEqual([])
    useDoc.getState().undo()
    expect(openScenario().steps).toEqual(told.steps)
  })

  it('asks for no run: words make no run old (5.3), and the store counts the stops anew by itself', () => {
    run().seekBeat(6)
    const spans = run().run?.spans
    expect(spans).toBeDefined()
    fold()
    expect(run().beats).toBe(13)
    expect(run().status).toBe('ready')
    expect(run().run?.spans).toBe(spans)
    fold()
    expect(run().beats).toBe(14)
    expect(run().run?.spans).toBe(spans)
    // The same for a caption emptied and written again in its field.
    const id = onStage().step!.id
    useStory.setState({ draft: { step: id, say: '' } })
    commitDraft()
    expect(run().beats).toBe(13)
    expect(onStage().step?.id).toBe(id)
    useStory.setState({ draft: { step: id, say: 'Mine.' } })
    commitDraft()
    expect(run().beats).toBe(14)
    expect(onStage().step?.id).toBe(id)
    expect(run().run?.spans).toBe(spans)
  })

  it('again, on a step with no caption: the sentence Story writes for it is written back, and it is a stop of its own', () => {
    const told = openScenario()
    run().seekBeat(6)
    fold()
    fold()
    const after = openScenario()
    expect(after.steps[6].say).toBe('Coding agent hands it on to Pull request, as a pull request.')
    expect(run().beats).toBe(14)
    expect(run().beat).toBe(6)
    expect(onStage().steps.map((step) => step.id)).toEqual([told.steps[6].id])
    expect(undoSteps()).toBe(2)
  })

  it('twice on a step that has its written sentence leaves the story as it was', () => {
    newStory()
    for (let n = 0; n < 5; n++) takeFirstWay()
    const before = openScenario().steps
    for (const at of [1, 2, 3, 4]) {
      goToStep(at)
      fold()
      expect(openScenario().steps[at].say).toBe('')
      fold()
      expect(openScenario().steps).toEqual(before)
      expect(run().beat).toBe(at)
    }
  })

  it('is refused, with the reason, for the first step that moves and for a caption with nothing moving', () => {
    run().seekBeat(0)
    fold()
    expect(toasts()).toEqual(['This is the first step that moves: no step before it can tell it.'])
    run().seekBeat(3)
    useUI.setState({ toasts: [] })
    addNote()
    expect(onStage().step?.hops).toEqual([])
    fold()
    expect(toasts()).toEqual(['A caption with nothing moving is a stop of its own.'])
    // A caption before the first step that moves does not make that step foldable.
    const told = openScenario()
    useDoc.getState().updateScenario(told.id, { steps: [{ id: 'st_before', hops: [], say: 'Before anything moves.' }, ...told.steps] })
    run().seekBeat(1)
    useUI.setState({ toasts: [] })
    fold()
    expect(toasts()).toEqual(['This is the first step that moves: no step before it can tell it.'])
  })

  it('ends what was being typed for the step', () => {
    run().seekBeat(6)
    const step = onStage().step
    if (!step) throw new Error('no step')
    useStory.setState({ draft: { step: step.id, say: 'Half a sentence' } })
    fold()
    expect(story().draft).toBeNull()
    expect(openScenario().steps[6].say).toBe('')
  })

  it('deleteStep removes the step in hand alone: a step told together with the one before goes, and the stop stays', () => {
    const told = openScenario()
    run().seekBeat(6)
    fold()
    expect(onStage().step?.id).toBe(told.steps[6].id)
    deleteStep()
    expect(openScenario().steps.map((step) => step.id)).toEqual(told.steps.filter((_step, at) => at !== 6).map((step) => step.id))
    // And with nothing picked the first step the stop tells is the one in hand.
    useDoc.getState().undo()
    run().seekBeat(5)
    expect(onStage().steps).toHaveLength(2)
    expect(onStage().step?.id).toBe(told.steps[5].id)
    deleteStep()
    expect(openScenario().steps.map((step) => step.id)).toEqual(told.steps.filter((_step, at) => at !== 5).map((step) => step.id))
  })
})

describe('the draft: a caption, a title and notes being typed (5.6)', () => {
  it('commitDraft writes the caption, the title and the notes as one undo step', () => {
    const step = openScenario().steps[3]
    run().seekBeat(3)
    useStory.setState({ draft: { step: step.id, say: 'It asks a model.', title: 'A model', notes: '  Pause here.\r\nThen ask the room.  ' } })
    commitDraft()
    expect(openScenario().steps[3]).toEqual({ ...step, say: 'It asks a model.', title: 'A model', notes: 'Pause here.\nThen ask the room.' })
    expect(story().draft).toBeNull()
    expect(undoSteps()).toBe(1)
    // Notes are for the presenter: no run is worked out again for them, and the record's copy carries them.
    expect(run().status).toBe('ready')
    expect(run().beat).toBe(3)
    useDoc.getState().undo()
    expect(openScenario().steps[3]).toEqual(step)
  })

  it('a caption emptied in its field tells the step with the one before it: the stops are counted anew and the step stays in hand', () => {
    const told = openScenario()
    run().seekBeat(13)
    useStory.setState({ draft: { step: told.steps[13].id, say: '   ' } })
    commitDraft()
    expect(openScenario().steps[13].say).toBe('')
    expect(runBeats()).toHaveLength(13)
    expect(run().beats).toBe(13)
    // The last step: its own stop is gone, and the stage is on the stop that now tells it, not past the end.
    expect(run().beat).toBe(12)
    expect(onStage().steps.map((step) => step.id)).toEqual([told.steps[12].id, told.steps[13].id])
    expect(onStage().step?.id).toBe(told.steps[13].id)
    expect(undoSteps()).toBe(1)

    // And written again, it is a stop of its own again.
    useStory.setState({ draft: { step: told.steps[13].id, say: 'Approved, and merged.' } })
    commitDraft()
    expect(run().beats).toBe(14)
    expect(run().beat).toBe(13)
    expect(onStage().steps.map((step) => step.id)).toEqual([told.steps[13].id])
  })

  it('notes are held to 2,000 characters, and notes that were emptied take the field away', () => {
    const step = openScenario().steps[2]
    useStory.setState({ draft: { step: step.id, notes: 'n'.repeat(2500) } })
    commitDraft()
    expect(openScenario().steps[2].notes).toHaveLength(2000)
    useStory.setState({ draft: { step: step.id, notes: '   ' } })
    commitDraft()
    expect('notes' in openScenario().steps[2]).toBe(false)
    expect(openScenario().steps[2]).toEqual(step)
    // Notes alone leave the caption and the title as they were.
    useStory.setState({ draft: { step: step.id, notes: 'Only notes.' } })
    commitDraft()
    expect(openScenario().steps[2]).toEqual({ ...step, notes: 'Only notes.' })
  })

  it('notes are kept through a file', () => {
    const step = openScenario().steps[2]
    useStory.setState({ draft: { step: step.id, notes: 'Say why the checkpoint matters.\nThen go on.' } })
    commitDraft()
    const read = parseDocument(JSON.parse(serializeDocument(doc())))
    expect(read.warnings).toEqual([])
    expect(factoryOf(read.doc).scenarios[0].steps[2].notes).toBe('Say why the checkpoint matters.\nThen go on.')
  })

  it('a draft whose step is removed by another change ends, and a toast says so', () => {
    const told = openScenario()
    const step = told.steps[4]
    run().seekBeat(4)
    useStory.setState({ draft: { step: step.id, say: 'Typing this when the agent rewrites the story' } })
    // The agent's `set_scenario`, an undo, another tab: the scenario comes back without the step.
    useDoc.getState().updateScenario(told.id, { steps: told.steps.filter((one) => one.id !== step.id) })
    expect(story().draft).toBeNull()
    expect(toasts()).toEqual(['The step you were writing was removed by another change.'])
    // Nothing is written for it afterwards.
    const before = doc()
    commitDraft()
    expect(doc()).toBe(before)
  })

  it('a draft whose step is still there after another change stays', () => {
    const told = openScenario()
    const draft = { step: told.steps[4].id, say: 'Still typing' }
    useStory.setState({ draft })
    useDoc.getState().updateScenario(told.id, { steps: told.steps.filter((one) => one.id !== told.steps[9].id), name: 'Renamed by the agent' })
    useDoc.getState().updateNode(nodeCalled('Tools'), { label: 'Toolbox' })
    expect(story().draft).toBe(draft)
    expect(toasts()).toEqual([])
    commitDraft()
    expect(openScenario().steps[4].say).toBe('Still typing')
  })

  it('a step the person removes themselves, and another document on the stage, end the draft without a word', () => {
    run().seekBeat(4)
    const step = onStage().step
    if (!step) throw new Error('no step')
    useStory.setState({ draft: { step: step.id, say: 'Typing' } })
    deleteStep()
    expect(story().draft).toBeNull()
    // Of the draft nothing is said: the one sentence is the delete's own.
    expect(toasts()).toEqual([DELETED(5)])
    useUI.setState({ toasts: [] })
    useStory.setState({ draft: { step: openScenario().steps[0].id, say: 'Typing' } })
    useDoc.getState().setDocument(small())
    expect(story().draft).toBeNull()
    expect(toasts()).toEqual([])
  })

  it('a draft for a step of another scenario of the document is written to that step', () => {
    const told = openScenario()
    useStory.setState({ draft: { step: told.steps[1].id, say: 'Typed while the scenario in hand changed.' } })
    pickScenario('s_day')
    commitDraft()
    expect(own()[0].steps[1].say).toBe('Typed while the scenario in hand changed.')
    expect(openScenario().id).toBe('s_day')
  })
})

describe('naming the lead (9.3; K7)', () => {
  it('before the first step: the name goes on a start where the engine starts the lead anyway, and the run is the same', () => {
    newStory()
    const history = undoSteps()
    setWorkName('Fix the login timeout')
    expect(openScenario().starts).toEqual([{ at: { node: 'ticket' }, when: 0, label: 'Fix the login timeout' }])
    expect(workName(openScenario())).toBe('Fix the login timeout')
    expect(undoSteps()).toBe(history + 1)
    // The story then walks on from there as it would have.
    takeFirstWay()
    expect(openScenario().steps[0].hops).toEqual([{ edge: 'e1' }])
    expect(rejected()).toEqual([])
    // An emptied name takes the label away and leaves the start.
    setWorkName('  ')
    expect(openScenario().starts).toEqual([{ at: { node: 'ticket' }, when: 0 }])
  })

  it('of a built-in scenario: it is copied first, and one undo takes the name and the copy back', () => {
    pickScenario('builtin:day')
    setWorkName('Ticket 4711')
    const copy = openScenario()
    expect(copy.id).not.toBe('builtin:day')
    expect(own()).toHaveLength(3)
    expect(workName(copy)).toBe('Ticket 4711')
    expect(undoSteps()).toBe(1)
    useDoc.getState().undo()
    expect(own()).toHaveLength(2)
    expect(openScenario().id).toBe('builtin:day')
  })

  it('a tour has no lead: naming it is refused, with the reason, and nothing is written', () => {
    const tour = useDoc.getState().addScenario({ name: 'Round the line', steps: [{ id: 'tour_1', hops: [], say: 'Tickets come in here.', at: { node: nodeCalled('New ticket') } }] })
    pickScenario(tour)
    const before = doc()
    setWorkName('Nobody')
    nameWork()
    expect(doc()).toBe(before)
    expect(story().focus).toBeNull()
    expect(toasts()).toEqual(['A tour has no lead: nothing travels in it.'])
  })
})

describe('the caption field and the name of the work', () => {
  it('editCaption shows the Story tab, pauses and asks the Caption field to take the cursor', () => {
    useUI.setState({ showUI: false })
    run().seekBeat(3)
    run().play()
    editCaption()
    expect(story().focus).toBe('caption')
    expect(ui().sidePanel).toBe('view')
    expect(ui().showUI).toBe(true)
    expect(run().playing).toBe(false)
    expect(run().beat).toBe(3)
    expect(undoSteps()).toBe(0)
  })

  it('editCaption needs a step of the document on the stage', () => {
    editCaption()
    expect(story().focus).toBeNull()
    expect(ui().sidePanel).toBe('design')
    expect(toasts()).toEqual(["Go to a step first: press ' for the first one."])
  })

  it('editCaption on a scenario with no steps keeps the path first, and the cursor goes to the caption of the step on the stage', () => {
    pickScenario('builtin:day')
    run().seekBeat(1)
    useUI.setState({ selection: { nodeIds: [nodeCalled('Reviewer')], edgeIds: [] } })
    editCaption()
    expect(runCommand.mock.calls).toEqual([['scenario.fromHere']])
    // The path, not a scenario told along the selection: the selection was cleared first.
    expect(ui().selection.nodeIds).toEqual([])
    const kept = openScenario()
    expect(kept.id).not.toBe('builtin:day')
    expect(kept.name).toBe('A working day')
    expect(kept.steps.length).toBeGreaterThan(1)
    expect(kept.steps.every((step) => step.say.trim() !== '')).toBe(true)
    expect(story().focus).toBe('caption')
    expect(ui().sidePanel).toBe('view')
    expect(onStage().step).not.toBeNull()
    expect(undoSteps()).toBe(1)
  })

  it('editCaption at the start of a scenario with no steps keeps the path and goes to its first step', () => {
    pickScenario('s_day')
    run().ensure()
    expect(run().beat).toBe(-1)
    editCaption()
    expect(openScenario().steps.length).toBeGreaterThan(1)
    expect(onStage().step?.id).toBe(openScenario().steps[0].id)
    expect(story().focus).toBe('caption')
  })

  it('nameWork shows the Story tab with the cursor in "The work is called"', () => {
    run().play()
    nameWork()
    expect(story().focus).toBe('work')
    expect(ui().sidePanel).toBe('view')
    expect(run().playing).toBe(false)
  })

  it('where there is nothing to tell, nameWork and setWorkName say why: no wish is left for a field the tab does not have, and nothing is written', () => {
    useDoc.getState().setDocument(createDocument('Empty'))
    const before = doc()
    nameWork()
    expect(story().focus).toBeNull()
    expect(toasts()).toEqual(['Draw a factory first: there is nothing to tell yet.'])
    useUI.setState({ toasts: [] })
    setWorkName('Nobody')
    expect(doc()).toBe(before)
    expect(toasts()).toEqual(['Draw a factory first: there is nothing to tell yet.'])
  })

  it('setWorkName keeps what the work is called, as one undo step', () => {
    const before = doc().factory
    setWorkName('  Fix the login\ntimeout  ')
    expect(workName(openScenario())).toBe('Fix the login timeout')
    expect(undoSteps()).toBe(1)
    useDoc.getState().undo()
    expect(doc().factory).toEqual(before)
    expect(workName(openScenario())).not.toBe('Fix the login timeout')
  })

  it('a name of the work is held to 80 characters', () => {
    setWorkName('n'.repeat(200))
    expect(workName(openScenario())).toBe('n'.repeat(80))
  })

  it('a name of the work that is cut inside a flag written in several signs loses the whole flag', () => {
    const flag = String.fromCodePoint(0x1f3f4, 0xe0067, 0xe0062, 0xe0073, 0xe0063, 0xe0074, 0xe007f)
    setWorkName(`${'n'.repeat(77)}${flag}`)
    expect(workName(openScenario())).toBe('n'.repeat(77))
  })
})

describe('the route and the camera', () => {
  it('toggleRoute only sets the route, and needs a step on the stage to turn it on', () => {
    toggleRoute()
    expect(story().route).toBe(false)
    expect(toasts()).toEqual(["Go to a step first: press ' for the first one."])
    run().seekBeat(4)
    toggleRoute()
    expect(story().route).toBe(true)
    run().restart()
    toggleRoute()
    expect(story().route).toBe(false)
  })

  it('followStory gives the camera to the story from the angle it has now, and back', () => {
    const pose = { position: [100, 100, 0] as [number, number, number], target: [0, 0, 0] as [number, number, number], projection: 'perspective' as const, zoom: 1 }
    bridge.camera = { getPose: () => pose } as never
    expect(story().settings.closeIn).toBe(false)
    run().holdCamera(true)
    followStory(true)
    expect(story().settings.closeIn).toBe(true)
    // One driver (6.7): the directed camera takes the camera, so the core's hold on it is let go.
    expect(run().cameraHeld).toBe(false)
    expect(story().angle?.azimuth).toBeCloseTo(Math.PI / 2, 6)
    expect(story().angle?.polar).toBeCloseTo(Math.PI / 4, 6)
    followStory(false)
    expect(story().settings.closeIn).toBe(false)
    expect(story().angle).toBeNull()
    // Off gives the camera to the person: the core's hold is not taken back for them.
    expect(run().cameraHeld).toBe(false)
    // With nothing said it is a switch: on while the story does not hold the camera.
    followStory()
    expect(story().angle).not.toBeNull()
    followStory()
    expect(story().angle).toBeNull()
  })

  it('followStory with no camera on the page holds it from straight above', () => {
    followStory(true)
    expect(story().angle).toEqual({ azimuth: 0, polar: 0 })
  })
})

describe('going to a step', () => {
  it('goToStep lands on the beat, at rest, and pauses what plays', () => {
    run().play()
    goToStep(5)
    expect(run().beat).toBe(5)
    expect(run().playing).toBe(false)
    expect(onStage().steps.map((step) => step.title)).toEqual(['Edit and test'])
    goToStep(-1)
    expect(run().beat).toBe(-1)
    goToStep(99)
    expect(run().beat).toBe(13)
    goToStep(Number.NaN)
    expect(run().beat).toBe(13)
  })

  it('goToSteps brings the Story tab to the front and asks its list to take the keyboard; no dock is opened', () => {
    run().stepForward()
    useUI.setState({ showUI: false })
    const dock = ui().dock.story.open
    goToSteps()
    expect(ui().dock.story.open).toBe(dock)
    expect(ui().showUI).toBe(true)
    expect(ui().sidePanel).toBe('view')
    expect(story().focus).toBe('steps')
  })

  it('pickStep goes to the stop that tells a step, at rest; a step the story does not have is not gone to', () => {
    run().play()
    pickStep(openScenario().steps[5].id)
    expect(run().beat).toBe(5)
    expect(run().playing).toBe(false)
    expect(onStage().step?.title).toBe('Edit and test')
    // Each step of this story is a stop of its own: the first its stop tells is the one in hand, and nothing is picked.
    expect(story().picked).toBeNull()
    pickStep('no_such_step')
    expect(run().beat).toBe(5)
  })

  it('goToSteps needs a run', () => {
    goToSteps()
    expect(story().focus).toBeNull()
    expect(toasts()).toEqual(["Press ' or Space first: this scenario has not been worked out yet."])
  })
})

describe('steps that cannot happen', () => {
  it('nextProblem goes to the next one after the step on the stage, going round, and shows the Story tab', () => {
    const bad = breakTheStory()
    const order = openScenario().steps.map((step) => step.id)
    const places = bad.map((id) => order.indexOf(id)).sort((a, b) => a - b)
    expect(new Set(run().problems.flatMap((problem) => ('step' in problem.at && problem.at.step ? [problem.at.step] : [])))).toEqual(new Set(bad))

    nextProblem()
    expect(run().beat).toBe(places[0])
    expect(ui().sidePanel).toBe('view')
    for (const place of places.slice(1)) {
      nextProblem()
      expect(run().beat).toBe(place)
    }
    nextProblem()
    expect(run().beat).toBe(places[0])
    expect(undoSteps()).toBe(1)
  })

  it('removeImpossible removes every step checkScenario rejects, in one undo step, and the stage stays with its step', () => {
    const bad = breakTheStory()
    const before = openScenario()
    const stays = before.steps.findIndex((step) => step.title === 'Green')
    run().seekBeat(stays)
    const history = undoSteps()

    removeImpossible()
    const after = openScenario()
    expect(after.steps.map((step) => step.id)).toEqual(before.steps.filter((step) => !bad.includes(step.id)).map((step) => step.id))
    expect(rejected()).toEqual([])
    expect(run().problems.some((problem) => 'step' in problem.at && problem.at.step !== undefined)).toBe(false)
    expect(onStage().steps.map((step) => step.title)).toEqual(['Green'])
    expect(toasts()).toContain(`Removed ${bad.length} step${bad.length === 1 ? '' : 's'} that could not happen.`)
    expect(undoSteps()).toBe(history + 1)

    useDoc.getState().undo()
    expect(openScenario().steps).toEqual(before.steps)
  })

  it('removeImpossible from a step that goes: the stage is at the last step before it that is left', () => {
    const bad = breakTheStory()
    const before = openScenario()
    const first = before.steps.findIndex((step) => step.id === bad[0])
    run().seekBeat(first)
    removeImpossible()
    expect(onStage().steps.map((step) => step.id)).toEqual([before.steps[first - 1].id])
  })

  it('neither does anything while every step can happen', () => {
    const before = doc()
    nextProblem()
    removeImpossible()
    expect(doc()).toBe(before)
    expect(run().beat).toBe(-1)
    expect(toasts()).toEqual(['Every step of this story can happen.'])
  })
})

describe('addNote', () => {
  it('adds a step with no hop after the one on the stage, pointing at the selected shape, with the cursor in its caption', () => {
    const before = openScenario()
    const reviewer = nodeCalled('Reviewer')
    run().seekBeat(4)
    run().play()
    useUI.getState().select({ nodeIds: [reviewer] })

    addNote()
    const after = openScenario()
    expect(after.steps).toHaveLength(15)
    expect(after.steps.slice(0, 5)).toEqual(before.steps.slice(0, 5))
    expect(after.steps.slice(6)).toEqual(before.steps.slice(5))
    expect(after.steps[5]).toMatchObject({ hops: [], at: { node: reviewer } })
    expect(after.steps[5].at?.diagram).toBeUndefined()
    expect(run().beat).toBe(5)
    expect(run().playing).toBe(false)
    expect(onStage().steps).toEqual([after.steps[5]])
    expect(story().focus).toBe('caption')
    expect(ui().sidePanel).toBe('view')
    expect(rejected()).toEqual([])
    expect(undoSteps()).toBe(1)

    useDoc.getState().undo()
    expect(openScenario().steps).toEqual(before.steps)
  })

  it('with nothing selected it points at the shape the work is at', () => {
    // Step 3 is a call: the agent posts a note, and the work stays with the agent.
    run().seekBeat(2)
    addNote()
    expect(openScenario().steps[3]).toMatchObject({ hops: [], at: { node: nodeCalled('Coding agent') } })
  })

  it('with the diagram inside a shape on the stage, the caption points at a shape of that diagram', () => {
    useDoc.getState().setDocument(
      factoryDoc(
        [
          { id: 'chat', label: 'Chat message', role: 'source', by: 'system', makes: 'request', every: 600, varies: 0 },
          { id: 'agent', label: 'Agent', by: 'agent', takes: 100, varies: 0, inside: 'within' },
        ],
        [{ id: 'e1', from: 'chat', to: 'agent' }],
        { within: { shapes: [{ id: 'loop', label: 'Agent loop', by: 'agent', takes: 10, varies: 0 }], connectors: [] } },
      ),
    )
    const id = useDoc.getState().addScenario({ name: 'Inside', steps: [{ id: 'st_1', hops: [{ edge: 'e1' }], say: 'In.' }] })
    pickScenario(id)
    run().seekBeat(0)
    useDoc.getState().enterDiagram('agent')
    expect(doc().openDiagramId).toBe('within')
    useUI.getState().select({ nodeIds: ['loop'] })
    addNote()
    expect(openScenario().steps).toHaveLength(2)
    expect(openScenario().steps[1]).toMatchObject({ hops: [], at: { node: 'loop', diagram: 'within' } })
    expect(rejected()).toEqual([])
    // And the work can be said to start at a shape of that diagram.
    setStart({ node: 'loop', diagram: 'within' })
    expect(openScenario().starts).toEqual([{ at: { node: 'loop', diagram: 'within' }, when: 0 }])
  })

  it('at the start it goes before the first step', () => {
    run().seekBeat(-1)
    useUI.getState().select({ nodeIds: [nodeCalled('New ticket')] })
    addNote()
    expect(openScenario().steps).toHaveLength(15)
    expect(openScenario().steps[0]).toMatchObject({ hops: [], at: { node: nodeCalled('New ticket') } })
    expect(run().beat).toBe(0)
  })

  it('needs a story of the scenario’s own', () => {
    pickScenario('builtin:day')
    run().seekBeat(1)
    addNote()
    expect(own()).toHaveLength(2)
    expect(toasts()).toEqual(['Keep this path as a story first.'])
  })
})

describe('newStory', () => {
  it('runs the shared command for a new scenario, then puts its name ready for typing in the Story tab; Record stays off', () => {
    run().seekBeat(6)
    newStory()
    expect(runCommand.mock.calls).toEqual([['scenario.new']])
    expect(own()).toHaveLength(3)
    const made = openScenario()
    expect(made).toBe(own()[2])
    expect(made).toMatchObject({ about: '', load: 'one', starts: [], steps: [], changes: [], expects: [], clock: { day: 0, hour: 9 } })
    // Check 13 selects and deletes a connector next: a click must not be a step.
    expect(story().recording).toBe(false)
    expect(story().focus).toBe('name')
    // One field for one name: the strip's own renaming, which the shared command starts, is ended for the tab's.
    expect(useShell.getState().renamingScenario).toBeNull()
    expect(ui().sidePanel).toBe('view')
    expect(run().beat).toBe(-1)
    expect(undoSteps()).toBe(1)

    useDoc.getState().undo()
    expect(own()).toHaveLength(2)
  })

  it('one undo takes it back and the scenario the person was on is in hand again; a redo brings it back in hand', () => {
    // Not the document's first scenario: an undo must not leave the person on that one.
    pickScenario('s_day')
    newStory()
    const made = openScenario().id
    expect(made).not.toBe('s_day')
    useDoc.getState().undo()
    expect(own()).toHaveLength(2)
    expect(openScenario().id).toBe('s_day')
    useDoc.getState().redo()
    expect(openScenario().id).toBe(made)
  })

  it('on an empty diagram the tab has no field for the name (9.4, "A new diagram"): it stays ready to type over in the strip, and no wish is left', () => {
    useDoc.getState().setDocument(createDocument('Empty'))
    newStory()
    expect(own()).toHaveLength(1)
    expect(openScenario().id).toBe(own()[0].id)
    expect(story().recording).toBe(false)
    // The shared command left the name ready to type over in the strip: that field is the one there is.
    expect(useShell.getState().renamingScenario).toBe(own()[0].id)
    expect(story().focus).toBeNull()
    expect(toasts()).toEqual([])
    // Once a factory is drawn the tab has its header, and a new story's name is typed there.
    useDoc.getState().setDocument(small())
    newStory()
    expect(story().focus).toBe('name')
    expect(useShell.getState().renamingScenario).toBeNull()
  })
})

describe('keepPath', () => {
  it('runs the shared command, which writes the path the lead finds by itself into the document’s own copy of a built-in scenario', () => {
    pickScenario('builtin:day')
    run().seekBeat(2)
    const edge = runBeats()[2].edges[0]
    // With shapes selected the shared command would tell a scenario along them: this is "Keep this path".
    useUI.setState({ selection: { nodeIds: [nodeCalled('Reviewer')], edgeIds: [] } })

    keepPath()
    expect(runCommand.mock.calls).toEqual([['scenario.fromHere']])
    expect(ui().selection.nodeIds).toEqual([])
    expect(own()).toHaveLength(3)
    const kept = openScenario()
    expect(kept).toBe(own()[2])
    expect(kept.id).not.toBe('builtin:day')
    expect(kept.name).toBe('A working day')
    expect(kept.steps.length).toBeGreaterThan(2)
    // Real sentences: every step has one, and they end as sentences do.
    for (const step of kept.steps) expect(step.say).toMatch(/^[A-Z].*\.$/s)
    expect(kept.steps[0].say).toContain('New ticket')
    expect(rejected()).toEqual([])
    expect(toasts()).toEqual([`This path is now a story of ${kept.steps.length} steps. Empty a caption to tell that step with the one before it.`])
    expect(undoSteps()).toBe(1)

    // The playhead stays with the work: the step in hand travels the connector the beat did.
    expect(onStage().told).toBe(true)
    expect(onStage().step?.hops[0].edge).toBe(edge)

    // One undo: the copy is gone and the built-in scenario is in hand again; redo brings the story back in hand.
    useDoc.getState().undo()
    expect(own()).toHaveLength(2)
    expect(openScenario().id).toBe('builtin:day')
    useDoc.getState().redo()
    expect(own()).toHaveLength(3)
    expect(openScenario().id).toBe(kept.id)
  })

  it('writes into a scenario of the document as it is, and stays at the start when the playhead was there', () => {
    useDoc.getState().setDocument(small())
    const id = useDoc.getState().addScenario({ name: 'Mine' })
    pickScenario(id)
    run().stepForward()
    run().restart()
    const history = undoSteps()

    keepPath()
    expect(own()).toHaveLength(1)
    const kept = openScenario()
    expect(kept.id).toBe(id)
    expect(kept.steps.length).toBeGreaterThan(1)
    expect(kept.steps[0]).toMatchObject({ hops: [{ edge: 'e1' }], say: 'A request comes in at Chat message and goes to Agent.' })
    expect(rejected()).toEqual([])
    expect(run().beat).toBe(-1)
    expect(undoSteps()).toBe(history + 1)
    useDoc.getState().undo()
    expect(openScenario().steps).toEqual([])
  })

  it('says what the shared command says when there is no path to keep, and writes nothing', () => {
    // A tour: captions only, nothing listed (2.3).
    const tour = useDoc.getState().addScenario({ name: 'Round the line', steps: [{ id: 'tour_1', hops: [], say: 'This is where tickets come in.', at: { node: nodeCalled('New ticket') } }] })
    pickScenario(tour)
    run().ensure()
    const history = undoSteps()
    keepPath()
    expect(runCommand.mock.calls).toEqual([['scenario.fromHere']])
    expect(toasts()).toEqual(['This scenario is a tour: nothing travels, so there is no path to keep.'])
    expect(undoSteps()).toBe(history)
    expect(openScenario().id).toBe(tour)
  })
})

describe('branch', () => {
  it('makes "<name>: another way" with the steps so far, in hand, with Record on', () => {
    const told = openScenario()
    run().seekBeat(4)
    branch()
    expect(own()).toHaveLength(3)
    const way = openScenario()
    expect(way).toBe(own()[1])
    expect(way.name).toBe('Ticket to merged pull request: another way')
    expect(way.about).toBe(told.about)
    expect(way.steps).toHaveLength(5)
    expect(way.steps.map(({ id: _id, ...step }) => step)).toEqual(told.steps.slice(0, 5).map(({ id: _id, ...step }) => step))
    // Its steps are its own: none shares an id with the story it was copied from.
    expect(way.steps.some((step) => told.steps.some((other) => other.id === step.id))).toBe(false)
    expect(own()[0]).toBe(told)
    expect(story().recording).toBe(true)
    expect(run().beat).toBe(4)
    expect(run().beats).toBe(5)
    expect(rejected()).toEqual([])
    expect(undoSteps()).toBe(1)

    useDoc.getState().undo()
    expect(own()).toEqual([told, own()[1]])
    expect(own()).toHaveLength(2)
  })

  it('each of the two stories then lists the other', () => {
    const told = openScenario()
    run().seekBeat(4)
    branch()
    const way = openScenario()
    expect(otherWays(doc(), way).map((other) => other.scenario.id)).toEqual([told.id])
    expect(otherWays(doc(), told).map((other) => other.scenario.id)).toEqual([way.id])
    // A second one from the same step gets a name of its own.
    pickScenario(told.id)
    run().seekBeat(4)
    branch()
    expect(openScenario().name).toBe('Ticket to merged pull request: another way 2')
  })

  it('one undo takes it back and the story it was told from is in hand again, with the stores kept in step as the app keeps them', () => {
    const stop = startStoreSync()
    try {
      const green = addGreenWay()
      pickScenario(green)
      run().seekBeat(2)
      const history = undoSteps()
      branch()
      const way = openScenario().id
      expect(way).not.toBe(green)
      expect(undoSteps()).toBe(history + 1)
      useDoc.getState().undo()
      expect(own().some((scenario) => scenario.id === way)).toBe(false)
      expect(openScenario().id).toBe(green)
      useDoc.getState().redo()
      expect(openScenario().id).toBe(way)
    } finally {
      stop()
    }
  })

  it('from a path the work finds by itself: the path so far, as steps', () => {
    pickScenario('builtin:day')
    run().seekBeat(1)
    const edges = runBeats()
      .slice(0, 2)
      .map((beat) => beat.edges[0])
    branch()
    const way = openScenario()
    expect(way.name).toBe('A working day: another way')
    expect(way.steps.length).toBeGreaterThanOrEqual(2)
    expect(way.steps[0].hops[0].edge).toBe(edges[0])
    expect(way.steps[way.steps.length - 1].hops[0].edge).toBe(edges[1])
    expect(rejected()).toEqual([])
    expect(story().recording).toBe(true)
    expect(run().beat).toBe(way.steps.length - 1)
  })

  it('needs a step on the stage', () => {
    branch()
    expect(own()).toHaveLength(2)
    expect(story().recording).toBe(false)
    expect(toasts()).toEqual(["Go to a step first: press ' for the first one."])
  })
})

describe('retell and recordFrom', () => {
  it('retell removes the steps after the one on the stage and turns Record on', () => {
    const told = openScenario()
    run().seekBeat(4)
    retell()
    expect(openScenario().steps).toEqual(told.steps.slice(0, 5))
    expect(story().recording).toBe(true)
    expect(run().beat).toBe(4)
    expect(run().beats).toBe(5)
    expect(undoSteps()).toBe(1)
    useDoc.getState().undo()
    expect(openScenario().steps).toEqual(told.steps)
  })

  it('retell is not for the last step, nor for the start', () => {
    run().seekBeat(13)
    retell()
    expect(story().recording).toBe(false)
    expect(toasts()).toEqual(['This is the last step: nothing comes after it.'])
    run().seekBeat(-1)
    retell()
    expect(openScenario().steps).toHaveLength(14)
    expect(undoSteps()).toBe(0)
  })

  it('recordFrom keeps the steps up to one, wherever the playhead is, and records from there', () => {
    const told = openScenario()
    run().seekBeat(9)
    recordFrom(1)
    expect(openScenario().steps).toEqual(told.steps.slice(0, 2))
    expect(story().recording).toBe(true)
    expect(run().beat).toBe(1)
    expect(undoSteps()).toBe(1)
  })

  it('recordFrom the last step removes nothing, and from before the first step removes them all', () => {
    recordFrom(13)
    expect(openScenario().steps).toHaveLength(14)
    expect(undoSteps()).toBe(0)
    expect(story().recording).toBe(true)
    expect(run().beat).toBe(13)

    record(false)
    recordFrom(-1)
    expect(openScenario().steps).toEqual([])
    expect(story().recording).toBe(true)
    expect(run().beat).toBe(-1)
    expect(undoSteps()).toBe(1)
  })

  it('recordFrom a step the story does not have does nothing', () => {
    recordFrom(14)
    recordFrom(-2)
    recordFrom(1.5)
    recordFrom(Number.NaN)
    expect(openScenario().steps).toHaveLength(14)
    expect(story().recording).toBe(false)
  })
})

describe('deleteStep and moveStep', () => {
  it('deleteStep removes the step on the stage; the stage goes to the step that takes its place', () => {
    const told = openScenario()
    run().seekBeat(2)
    deleteStep()
    expect(titles()).toEqual(titles(told).filter((title) => title !== 'A pickup note'))
    expect(run().beat).toBe(2)
    expect(onStage().steps.map((step) => step.title)).toEqual(['Ask a model'])
    expect(undoSteps()).toBe(1)
    // It says once which step went and the key that brings it back.
    expect(toasts()).toEqual([DELETED(3)])
    useDoc.getState().undo()
    expect(openScenario().steps).toEqual(told.steps)
  })

  it('deleteStep on the last step leaves the stage on the one before it', () => {
    run().seekBeat(13)
    deleteStep()
    expect(openScenario().steps).toHaveLength(13)
    expect(run().beat).toBe(12)
    expect(onStage().steps.map((step) => step.title)).toEqual(['A person reads it'])
  })

  it('deleteStep of the only step leaves a scenario with no story, at the start', () => {
    recordFrom(0)
    record(false)
    deleteStep()
    expect(openScenario().steps).toEqual([])
    expect(run().beat).toBe(-1)
    expect(onStage().told).toBe(false)
  })

  it('deleteStep needs a step of the document on the stage', () => {
    deleteStep()
    expect(openScenario().steps).toHaveLength(14)
    expect(toasts()).toEqual(["Go to a step first: press ' for the first one."])
  })

  it('moveStep swaps the step on the stage with its neighbour, and the stage stays with it', () => {
    const told = openScenario()
    run().seekBeat(2)
    moveStep(1)
    expect(titles().slice(1, 5)).toEqual(['Clone the checkpoint', 'Ask a model', 'A pickup note', 'The model answers'])
    expect(run().beat).toBe(3)
    expect(onStage().steps.map((step) => step.title)).toEqual(['A pickup note'])
    expect(undoSteps()).toBe(1)

    moveStep(-1)
    expect(titles()).toEqual(titles(told))
    expect(run().beat).toBe(2)
    expect(undoSteps()).toBe(2)
    useDoc.getState().undo()
    useDoc.getState().undo()
    expect(openScenario().steps).toEqual(told.steps)
  })

  it('moveStep needs that neighbour', () => {
    run().seekBeat(0)
    moveStep(-1)
    expect(toasts()).toEqual(['This is the first step.'])
    run().seekBeat(13)
    moveStep(1)
    expect(toasts()).toContain('This is the last step.')
    expect(undoSteps()).toBe(0)
  })
})

describe('other ways', () => {
  it('goToWay takes the other scenario in hand at the same place', () => {
    const told = openScenario()
    const green = addGreenWay()
    run().seekBeat(5)
    const history = undoSteps()
    goToWay(green)
    expect(openScenario().id).toBe(green)
    expect(run().beat).toBe(5)
    expect(onStage().steps.map((step) => step.title)).toEqual(['Edit and test'])
    expect(run().run?.scenario.id).toBe(green)
    expect(run().status).toBe('ready')
    goToWay(told.id)
    expect(openScenario().id).toBe(told.id)
    expect(run().beat).toBe(5)
    expect(undoSteps()).toBe(history)
  })

  it('goToWay from the start is the other story’s start, and a scenario that is not there is not taken', () => {
    const told = openScenario()
    const green = addGreenWay()
    goToWay(green)
    expect(openScenario().id).toBe(green)
    expect(run().beat).toBe(-1)
    goToWay('s_nowhere')
    goToWay(green)
    expect(openScenario().id).toBe(green)
    expect(told.id).not.toBe(green)
  })

  it('otherWay goes to the next and the previous of the ways, going round, this story among them', () => {
    const told = openScenario()
    const green = addGreenWay()
    run().seekBeat(6)
    branch()
    record(false)
    const third = openScenario().id
    // The document's order: the told story, the one branched from it, the green one.
    expect(own().map((scenario) => scenario.id)).toEqual([told.id, third, 's_day', green])
    pickScenario(told.id)
    run().seekBeat(3)

    otherWay()
    expect(openScenario().id).toBe(third)
    expect(run().beat).toBe(3)
    otherWay(1)
    expect(openScenario().id).toBe(green)
    expect(run().beat).toBe(3)
    otherWay()
    expect(openScenario().id).toBe(told.id)
    otherWay(-1)
    expect(openScenario().id).toBe(green)
    expect(run().beat).toBe(3)
  })

  it('otherWay needs another story that parts from this one', () => {
    otherWay()
    otherWay(-1)
    expect(openScenario().name).toBe('Ticket to merged pull request')
    expect(toasts()).toEqual(['No other story starts with the same steps as this one.'])
  })
})

describe('the words', () => {
  it('commitDraft writes a caption being typed to the document once, as one undo step', () => {
    const told = openScenario()
    run().seekBeat(3)
    const step = told.steps[3]
    useStory.setState({ draft: { step: step.id, say: '  It asks a model what to change.\r\nTwice.  ' } })
    commitDraft()
    expect(openScenario().steps[3]).toEqual({ ...step, say: 'It asks a model what to change.\nTwice.' })
    expect(story().draft).toBeNull()
    expect(run().beat).toBe(3)
    expect(run().status).toBe('ready')
    expect(run().run?.scenario.steps[3].say).toBe('It asks a model what to change.\nTwice.')
    expect(undoSteps()).toBe(1)
    useDoc.getState().undo()
    expect(openScenario().steps).toEqual(told.steps)
  })

  it('commitDraft writes a title, and takes an emptied title away', () => {
    const step = openScenario().steps[0]
    useStory.setState({ draft: { step: step.id, title: ' A ticket\tarrives ' } })
    commitDraft()
    expect(openScenario().steps[0]).toEqual({ ...step, title: 'A ticket arrives' })
    useStory.setState({ draft: { step: step.id, title: '   ', say: 'New words.' } })
    commitDraft()
    expect(openScenario().steps[0]).toEqual({ id: step.id, hops: step.hops, say: 'New words.' })
    expect('title' in openScenario().steps[0]).toBe(false)
    expect(undoSteps()).toBe(2)
  })

  it('commitDraft with nothing typed, the same words or a step that is gone writes nothing and ends the draft', () => {
    const before = doc()
    commitDraft()
    const step = openScenario().steps[2]
    useStory.setState({ draft: { step: step.id, say: step.say, title: step.title } })
    commitDraft()
    useStory.setState({ draft: { step: 'st_gone', say: 'Words for nobody.' } })
    commitDraft()
    expect(doc()).toBe(before)
    expect(story().draft).toBeNull()
    expect(undoSteps()).toBe(0)
  })

  it('a caption is held to what a file keeps', () => {
    const step = openScenario().steps[1]
    useStory.setState({ draft: { step: step.id, say: 'x'.repeat(2500), title: 't'.repeat(300) } })
    commitDraft()
    expect(openScenario().steps[1].say).toHaveLength(2000)
    expect(openScenario().steps[1].title).toHaveLength(200)
  })

  it('setStory writes the name and what the story shows; an empty name is not taken', () => {
    const told = openScenario()
    setStory({ name: ' A ticket,\nstep by step ', about: 'What happens to one ticket.' })
    expect(openScenario()).toMatchObject({ id: told.id, name: 'A ticket, step by step', about: 'What happens to one ticket.' })
    expect(undoSteps()).toBe(1)
    setStory({ name: '   ' })
    setStory({ about: 'What happens to one ticket.' })
    setStory({})
    expect(openScenario().name).toBe('A ticket, step by step')
    expect(undoSteps()).toBe(1)
    setStory({ about: '' })
    expect(openScenario().about).toBe('')
    expect(undoSteps()).toBe(2)
  })

  it('the first edit of a built-in scenario copies it into the document, and the copy is then the one in hand', () => {
    pickScenario('builtin:day')
    setStory({ name: 'One ticket' })
    expect(own()).toHaveLength(3)
    const copy = openScenario()
    expect(copy).toBe(own()[2])
    expect(copy.id).not.toBe('builtin:day')
    expect(copy).toMatchObject({ name: 'One ticket', load: 'stream', steps: [], starts: [] })
    // The copy and the change are one undo step, and the built-in scenario is in hand again after it.
    expect(undoSteps()).toBe(1)
    useDoc.getState().undo()
    expect(own()).toHaveLength(2)
    expect(openScenario().id).toBe('builtin:day')

    // The second edit is of the copy: no second copy.
    useDoc.getState().redo()
    expect(openScenario().id).toBe(copy.id)
    setStory({ about: 'One ticket, start to end.' })
    expect(own()).toHaveLength(3)
    expect(openScenario()).toMatchObject({ id: copy.id, name: 'One ticket', about: 'One ticket, start to end.' })
  })

  it('goes back to the built-in scenario after an undo with the stores kept in step as the app keeps them', () => {
    const stop = startStoreSync()
    try {
      pickScenario('builtin:day')
      setWhen(3, 7)
      const copy = openScenario()
      expect(copy.id).not.toBe('builtin:day')
      expect(copy).toMatchObject({ name: 'A working day', load: 'stream', clock: { day: 3, hour: 7 } })
      useDoc.getState().undo()
      expect(ui().scenarioId).toBe('builtin:day')
      expect(openScenario().id).toBe('builtin:day')
    } finally {
      stop()
    }
  })
})

describe('where and when the work starts', () => {
  it('setStart writes where the work starts and as what, and keeps the rest of the start', () => {
    const told = openScenario()
    const agent = nodeCalled('Coding agent')
    setStart({ node: agent })
    expect(openScenario().starts).toEqual([{ at: { node: agent }, when: 0 }])
    expect(undoSteps()).toBe(1)
    setStart({ node: agent }, 'pull-request')
    expect(openScenario().starts).toEqual([{ at: { node: agent }, when: 0, kind: 'pull-request' }])
    // The same again is no edit; without a kind the work is what the shape makes.
    setStart({ node: agent }, 'pull-request')
    expect(undoSteps()).toBe(2)
    setStart({ node: nodeCalled('New ticket') })
    expect(openScenario().starts).toEqual([{ at: { node: nodeCalled('New ticket') }, when: 0 }])
    expect(openScenario().steps).toEqual(told.steps)
    expect(undoSteps()).toBe(3)
  })

  it('setStart keeps when the first piece of work starts, how many, and the starts after it', () => {
    const agent = nodeCalled('Coding agent')
    const ticket = nodeCalled('New ticket')
    useDoc.getState().updateScenario(openScenario().id, {
      starts: [
        { at: { node: ticket }, when: 30, count: 2 },
        { at: { node: ticket }, when: 600 },
      ],
    })
    setStart({ node: agent }, 'task')
    expect(openScenario().starts).toEqual([
      { at: { node: agent }, when: 30, count: 2, kind: 'task' },
      { at: { node: ticket }, when: 600 },
    ])
  })

  it('setStart does not take a shape or a kind the diagram does not have', () => {
    const before = doc()
    setStart({ node: 'n_nowhere' })
    setStart({ node: nodeCalled('Coding agent'), diagram: 'd_nowhere' })
    expect(doc()).toBe(before)
    setStart({ node: nodeCalled('Coding agent') }, 'no-such-kind')
    expect(openScenario().starts).toEqual([{ at: { node: nodeCalled('Coding agent') }, when: 0 }])
  })

  it('setWhen writes the day and the hour and nothing else of the clock', () => {
    const { clock } = openScenario()
    setWhen(2, 14.5)
    expect(openScenario().clock).toEqual({ ...clock, day: 2, hour: 14.5 })
    expect(undoSteps()).toBe(1)
    setWhen(2, 14.5)
    expect(undoSteps()).toBe(1)
    setWhen(9, -3)
    expect(openScenario().clock).toEqual({ ...clock, day: 6, hour: 0 })
    setWhen(1.4, 30)
    expect(openScenario().clock).toEqual({ ...clock, day: 1, hour: 24 })
    setWhen(Number.NaN, 5)
    setWhen(1, Number.POSITIVE_INFINITY)
    expect(openScenario().clock).toEqual({ ...clock, day: 1, hour: 24 })
  })
})

describe('what Story writes', () => {
  it('is the name, what it shows, the first start, the day and the hour, and the steps: nothing else', () => {
    const before = doc()
    const told = openScenario()
    useDoc.getState().updateScenario(told.id, {
      changes: [{ target: { concept: 'reviewer' }, set: { workers: 2 }, say: 'A second reviewer' }],
      expects: [{ measure: 'done', is: 'over', value: 0, say: 'It is merged' }],
    })
    const kept = openScenario()
    setStory({ name: 'Renamed', about: 'Other words.' })
    setWhen(4, 16)
    setStart({ node: nodeCalled('New ticket') })
    run().seekBeat(3)
    addNote()
    moveStep(1)
    deleteStep()
    useStory.setState({ draft: { step: openScenario().steps[0].id, say: 'Typed.' } })
    commitDraft()
    run().seekBeat(5)
    retell()

    const after = openScenario()
    expect(after.id).toBe(told.id)
    expect(after.load).toBe(kept.load)
    expect(after.changes).toBe(kept.changes)
    expect(after.expects).toBe(kept.expects)
    expect(after.clock).toEqual({ ...kept.clock, day: 4, hour: 16 })
    expect(own()[1]).toBe(factoryOf(before).scenarios[1])
    // Nothing of the drawing is touched: not a shape, not a connector, no run property.
    expect(doc().nodes).toBe(before.nodes)
    expect(doc().edges).toBe(before.edges)
    expect(doc().layers).toBe(before.layers)
    expect(factoryOf(doc()).kinds).toBe(factoryOf(before).kinds)
    expect(factoryOf(doc()).office).toBe(factoryOf(before).office)
  })

  it('an edit made inside a gesture is part of that gesture’s undo step', () => {
    const told = openScenario()
    useDoc.getState().begin()
    setStory({ name: 'Inside a gesture' })
    run().seekBeat(2)
    deleteStep()
    expect(undoSteps()).toBe(0)
    useDoc.getState().commit()
    expect(undoSteps()).toBe(1)
    useDoc.getState().undo()
    expect(openScenario()).toEqual(told)
  })
})

describe('what a file is held to', () => {
  it('a story holds 400 steps: one more is not written, and the action says so', () => {
    const told = openScenario()
    const steps = Array.from({ length: 400 }, (_, i) => ({ id: `st_n${i}`, hops: [], say: `Caption ${i + 1}.` }))
    useDoc.getState().updateScenario(told.id, { steps })
    run().seekBeat(10)
    const before = doc()
    addNote()
    expect(doc()).toBe(before)
    expect(openScenario().steps).toHaveLength(400)
    expect(toasts()).toEqual(['A story holds 400 steps at most.'])
  })

  it('a diagram holds 100 scenarios: no new story, no other way and no copy of a built-in one past that, for a name or for a step', () => {
    for (let i = own().length; i < 100; i++) useDoc.getState().addScenario({ name: `Filler ${i}` })
    expect(own()).toHaveLength(100)
    run().seekBeat(3)
    const before = doc()
    newStory()
    branch()
    pickScenario('builtin:day')
    setStory({ name: 'One more' })
    takeFirstWay()
    expect(doc()).toBe(before)
    expect(openScenario().id).toBe('builtin:day')
    expect(story().recording).toBe(false)
    expect(toasts()).toEqual(['A diagram holds 100 scenarios at most. Delete one first.'])
  })
})

describe('a story that goes inside a shape', () => {
  /** Chat message → Agent → CI pipeline, and inside the agent: Agent loop → Evaluator. */
  function withInside(): ArchDocument {
    return factoryDoc(
      [
        { id: 'chat', label: 'Chat message', role: 'source', by: 'system', makes: 'request', every: 600, varies: 0 },
        { id: 'agent', label: 'Agent', by: 'agent', takes: 100, varies: 0, inside: 'within' },
        { id: 'ci', label: 'CI pipeline', by: 'code', takes: 200, varies: 0 },
      ],
      [
        { id: 'e1', from: 'chat', to: 'agent' },
        { id: 'e2', from: 'agent', to: 'ci' },
      ],
      {
        within: {
          shapes: [
            { id: 'loop', label: 'Agent loop', by: 'agent', takes: 10, varies: 0 },
            { id: 'judge', label: 'Evaluator', by: 'agent', takes: 10, varies: 0 },
          ],
          connectors: [{ id: 'i1', from: 'loop', to: 'judge' }],
        },
      },
    )
  }

  it('keepPath keeps the path from the outside (9.6): no step names a connector inside the shape, and the story runs the inside by itself', () => {
    useDoc.getState().setDocument(withInside())
    // A scenario of the document's own that sends one piece of work: other ways are told of such stories.
    const mine = useDoc.getState().addScenario({ name: 'Through the agent' })
    pickScenario(mine)
    run().stepForward()
    run().restart()
    // The lead walks through the diagram inside the agent by itself.
    expect(runBeats().some((beat) => beat.scope !== '')).toBe(true)
    keepPath()
    const kept = openScenario()
    expect(kept.id).toBe(mine)
    expect(kept.steps.map((step) => step.hops)).toEqual([[{ edge: 'e1' }], [{ edge: 'e2' }]])
    expect(rejected()).toEqual([])
    expect(run().beats).toBe(2)
    // T7: told from outside, the work still runs the diagram inside the shape.
    expect(run().run?.spans.some((span) => span.at.startsWith('agent/'))).toBe(true)

    // Another way from the first step, and over to it and back at the same place.
    goToStep(0)
    branch()
    record(false)
    const way = openScenario()
    expect(way.steps.map((step) => step.hops)).toEqual([[{ edge: 'e1' }]])
    expect(run().beat).toBe(0)
    expect(can('otherWay')).toBe(true)
    otherWay()
    expect(openScenario().id).toBe(kept.id)
    expect(run().beat).toBe(0)
  })

  it('a caption with nothing moving, added with nothing selected, points at the shape the story is at, not at a shape inside it', () => {
    useDoc.getState().setDocument(withInside())
    const id = useDoc.getState().addScenario({ name: 'Outside', steps: [{ id: 'st_1', hops: [{ edge: 'e1' }], say: 'In.' }] })
    pickScenario(id)
    run().seekBeat(0)
    addNote()
    expect(openScenario().steps).toHaveLength(2)
    expect(openScenario().steps[1]).toMatchObject({ hops: [], at: { node: 'agent' } })
    expect(openScenario().steps[1].at?.diagram).toBeUndefined()
    expect(rejected()).toEqual([])
  })
})

describe('a stream of work', () => {
  it('keepPath tells the first piece of work of a stream and leaves the scenario a stream', () => {
    useDoc.getState().setDocument(small())
    pickScenario('builtin:day')
    run().seekBeat(0)
    expect(run().beats).toBeGreaterThan(0)
    keepPath()
    const kept = openScenario()
    expect(kept.id).not.toBe('builtin:day')
    expect(kept).toMatchObject({ name: 'A working day', load: 'stream' })
    expect(kept.steps.length).toBeGreaterThan(1)
    expect(kept.steps[0].hops).toEqual([{ edge: 'e1' }])
    expect(rejected()).toEqual([])
    expect(run().beats).toBe(kept.steps.length)
    expect(run().beat).toBe(0)
  })
})

describe('taking it away', () => {
  it('exportStory opens the export dialog', () => {
    exportStory()
    expect(runCommand).toHaveBeenCalledTimes(1)
    expect(runCommand).toHaveBeenCalledWith('file.export')
  })

  it('exportStory needs something to run', () => {
    useDoc.getState().setDocument(createDocument('Empty'))
    exportStory()
    expect(runCommand).not.toHaveBeenCalled()
  })

  it('copyStory puts the story on the clipboard as a numbered list, and says so', async () => {
    const writeText = vi.fn(async (_text: string) => {})
    vi.stubGlobal('navigator', { clipboard: { writeText } })
    const told = openScenario()
    await copyStory()
    expect(writeText).toHaveBeenCalledTimes(1)
    const text = writeText.mock.calls[0][0]
    expect(text).toContain('Ticket to merged pull request')
    // Every caption is in it, in the story's order, under its number (how a line is laid out is script.ts's).
    const words = text.replaceAll('**', '')
    for (const step of told.steps) expect(words).toContain(step.say)
    expect(words.indexOf(told.steps[0].say)).toBeLessThan(words.indexOf(told.steps[13].say))
    for (let n = 1; n <= 14; n++) expect(text).toMatch(new RegExp(`^${n}\\. `, 'm'))
    expect(text).not.toMatch(/^15\. /m)
    expect(toasts()).toEqual(['The story is on the clipboard as text: 14 steps.'])
    expect(run().status).toBe('ready')
    expect(undoSteps()).toBe(0)
  })

  it('copyStory is the text of the one list of frames (9.9): `storyScript(buildStoryboard(…))`', async () => {
    const writeText = vi.fn(async (_text: string) => {})
    vi.stubGlobal('navigator', { clipboard: { writeText } })
    await copyStory()
    const { run: record } = run()
    const reader = runReader()
    if (!record || !reader) throw new Error('no run')
    expect(writeText.mock.calls[0][0]).toBe(storyScript(buildStoryboard(doc(), factoryGraph(), record, reader, runBeats())))
  })

  it('copyStory of a scenario with no story is the path the lead finds, in the sentences Story writes', async () => {
    const writeText = vi.fn(async (_text: string) => {})
    vi.stubGlobal('navigator', { clipboard: { writeText } })
    pickScenario('builtin:day')
    await copyStory()
    const text = writeText.mock.calls[0][0]
    expect(text).toContain('A working day')
    expect(text).toContain('A task comes in at New ticket and goes to Coding agent.')
    expect(toasts()).toEqual([`The story is on the clipboard as text: ${run().beats} steps.`])
    expect(own()).toHaveLength(2)
  })

  it('copyStory says so when the browser does not let it write', async () => {
    vi.stubGlobal('navigator', {
      clipboard: {
        writeText: async () => {
          throw new Error('denied')
        },
      },
    })
    await copyStory()
    expect(toasts()).toEqual(['The story could not be copied: this browser does not let a page write to the clipboard.'])
  })

  it('copyStory needs something to run', async () => {
    const writeText = vi.fn(async (_text: string) => {})
    vi.stubGlobal('navigator', { clipboard: { writeText } })
    useDoc.getState().setDocument(createDocument('Empty'))
    await copyStory()
    expect(writeText).not.toHaveBeenCalled()
    expect(toasts()).toEqual(['Draw a factory first: there is nothing to tell yet.'])
  })
})

describe('can and whyNot, for each command of the view', () => {
  /** The eighteen commands of the specification's 9.7, in its order, by what comes after `story.` in their ids. */
  const TABLE = [
    'caption', 'addStep', 'wayOn.first', 'problem.next', 'note', 'shows', 'fold', 'deleteStep', 'stepEarlier', 'stepLater', 'removeImpossible', 'nameWork',
    'new', 'steps', 'end', 'dim', 'nameTag', 'copy',
  ] as const
  /** The seven the view keeps beyond that table. */
  const KEPT = ['record', 'otherWay', 'route', 'branch', 'retell', 'camera', 'export'] as const
  const ALL = [...TABLE, ...KEPT]

  const able = () => ALL.filter((command) => can(command))

  it('knows the eighteen of 9.7 and the seven kept, by their id and by their name alone', () => {
    expect(TABLE).toHaveLength(18)
    expect(KEPT).toHaveLength(7)
    expect(new Set(ALL).size).toBe(25)
    for (const command of ALL) {
      expect(can(`story.${command}`)).toBe(can(command))
      expect(whyNot(`story.${command}`)).toBe(whyNot(command))
      expect(can(command)).toBe(whyNot(command) === undefined)
      expect(whyNot(command)).not.toBe('Story has no such command')
    }
    // The way back through the other ways has no command in this version; it is answered as `otherWay` is.
    expect(can('previousWay')).toBe(can('otherWay'))
    expect(can('story.pinShot')).toBe(false)
    expect(whyNot('story.pinShot')).toBe('Story has no such command')
    expect(whyNot('toString')).toBe('Story has no such command')
  })

  it('has none of the five that gave way: presenting and keeping a path are shared commands, two were renamed, parts arrive by `shows`', () => {
    for (const gone of ['present', 'keepPath', 'nextProblem', 'copyScript', 'buildUp']) {
      expect(can(gone)).toBe(false)
      expect(whyNot(`story.${gone}`)).toBe('Story has no such command')
    }
  })

  it('on an empty diagram: a new story and the three switches, and a reason for every other', () => {
    useDoc.getState().setDocument(createDocument('Empty'))
    expect(able()).toEqual(['new', 'dim', 'nameTag', 'camera'])
    // The tab has no field "One piece of work" there (9.4, "A new diagram"): the command says why, as the caption's does.
    expect(whyNot('nameWork')).toBe('Draw a factory first: there is nothing to tell yet')
    // No story is there for a step of it to be wrong: the two that mend a story say what the other step commands say.
    expect(whyNot('problem.next')).toBe('Keep this path as a story first')
    expect(whyNot('removeImpossible')).toBe('Keep this path as a story first')
    for (const command of ALL) {
      // A reason reads as the palette's others do: a capital first, no full stop.
      if (!can(command)) expect(whyNot(command)).toMatch(/^[A-Z].*[^.]$/)
    }
    expect(whyNot('copy')).toBe('Draw a factory first: there is nothing to tell yet')
    expect(whyNot('caption')).toBe('Draw a factory first: there is nothing to tell yet')
    expect(whyNot('record')).toBe('Draw a shape first: a story follows work from shape to shape')
    expect(whyNot('wayOn.first')).toBe('Draw a shape first: a story follows work from shape to shape')
  })

  it('a diagram of zones and notes alone has a shape to record on, and nothing to run', () => {
    useDoc.getState().setDocument(factoryDoc([{ id: 'zone', label: 'Sandbox', kind: 'zone' }], []))
    expect(can('record')).toBe(true)
    // No connector and no step: a press on "Add the first step" would add nothing.
    expect(whyNot('addStep')).toBe('Join a shape to another shape first: a step moves the work along a connector')
    expect(can('export')).toBe(false)
    expect(can('copy')).toBe(false)
    // Nothing starts there, so the lead is nowhere.
    expect(whyNot('wayOn.first')).toBe('No connector leads on from here')
  })

  it('a told story before its first run, at the start', () => {
    expect(able()).toEqual(['addStep', 'wayOn.first', 'note', 'nameWork', 'new', 'dim', 'nameTag', 'copy', 'record', 'camera', 'export'])
    expect(whyNot('steps')).toBe("Press ' or Space first: this scenario has not been worked out yet")
    expect(whyNot('caption')).toBe("Go to a step first: press ' for the first one")
    expect(whyNot('shows')).toBe("Go to a step first: press ' for the first one")
    expect(whyNot('fold')).toBe("Go to a step first: press ' for the first one")
  })

  it('a told story on a step in the middle', () => {
    run().seekBeat(4)
    expect(able()).toEqual([
      'caption', 'addStep', 'wayOn.first', 'note', 'shows', 'fold', 'deleteStep', 'stepEarlier', 'stepLater', 'nameWork', 'new', 'steps', 'end', 'dim',
      'nameTag', 'copy', 'record', 'route', 'branch', 'retell', 'camera', 'export',
    ])
  })

  it('on the first step there is no moving earlier and no telling it with the step before, on the last no moving later and no telling differently', () => {
    run().seekBeat(0)
    expect(can('stepEarlier')).toBe(false)
    expect(can('stepLater')).toBe(true)
    expect(can('retell')).toBe(true)
    expect(whyNot('fold')).toBe('This is the first step that moves: no step before it can tell it')
    run().seekBeat(13)
    expect(can('stepEarlier')).toBe(true)
    expect(can('stepLater')).toBe(false)
    expect(can('retell')).toBe(false)
    expect(can('fold')).toBe(true)
    expect(whyNot('stepLater')).toBe('This is the last step')
  })

  it('other ways and steps that cannot happen', () => {
    expect(can('otherWay')).toBe(false)
    expect(can('previousWay')).toBe(false)
    addGreenWay()
    expect(can('otherWay')).toBe(true)
    expect(can('previousWay')).toBe(true)

    expect(can('problem.next')).toBe(false)
    expect(can('removeImpossible')).toBe(false)
    expect(whyNot('problem.next')).toBe('Every step of this story can happen')
    breakTheStory()
    expect(can('problem.next')).toBe(true)
    expect(can('removeImpossible')).toBe(true)

    // A scenario with no steps has no story for the sentence to speak of: it says what the other step commands say.
    pickScenario('s_day')
    expect(whyNot('problem.next')).toBe('Keep this path as a story first')
    expect(whyNot('removeImpossible')).toBe('Keep this path as a story first')
    useUI.setState({ toasts: [] })
    nextProblem()
    expect(toasts()).toEqual(['Keep this path as a story first.'])
  })

  it('the first way on: only a way that leads on from the shape the lead is at (9.7: it walks the main path)', () => {
    // The told story ends at the main branch, which hands on to production.
    expect(can('wayOn.first')).toBe(true)
    takeFirstWay()
    expect(openScenario().steps[14].hops).toEqual([{ edge: 'e15' }])
    // At the end of the line the ways left are new pieces of work out of the source: a person's to choose, not the key's.
    expect(waysOnNow().ways.length).toBeGreaterThan(0)
    expect(waysOnNow().ways.every((way) => way.kind === 'newWork')).toBe(true)
    expect(can('wayOn.first')).toBe(false)
    expect(whyNot('wayOn.first')).toBe('No connector leads on from Production')
  })

  it('a scenario with no story: the caption keeps the path first, and what needs a step of the story says so', () => {
    pickScenario('builtin:day')
    // Before any run the shared command that keeps a path makes the run itself: the caption can be asked for.
    expect(can('caption')).toBe(true)
    run().seekBeat(1)
    expect(able()).toEqual(['caption', 'addStep', 'wayOn.first', 'nameWork', 'new', 'steps', 'end', 'dim', 'nameTag', 'copy', 'record', 'route', 'branch', 'camera', 'export'])
    expect(whyNot('note')).toBe('Keep this path as a story first')
    expect(whyNot('shows')).toBe('Keep this path as a story first')
    expect(whyNot('fold')).toBe('Keep this path as a story first')
    expect(whyNot('deleteStep')).toBe('Keep this path as a story first')
    expect(whyNot('retell')).toBe('Keep this path as a story first')
  })

  it('the lead can be named before the first step; a tour has no lead to name', () => {
    newStory()
    expect(can('nameWork')).toBe(true)
    const tour = useDoc.getState().addScenario({ name: 'Round the line', steps: [{ id: 'tour_1', hops: [], say: 'Tickets come in here.', at: { node: nodeCalled('New ticket') } }] })
    pickScenario(tour)
    expect(can('nameWork')).toBe(false)
    expect(whyNot('nameWork')).toBe('A tour has no lead: nothing travels in it')
    // No connector leads on where nothing travels: the next stop of a tour is a caption (`story.note`).
    expect(whyNot('wayOn.first')).toBe('A tour has no lead: nothing travels in it')
    expect(whyNot('addStep')).toBe('A tour has no lead: nothing travels in it')
    expect(can('note')).toBe(true)
    useStory.setState({ focus: null })
    useUI.setState({ toasts: [] })
    addStep()
    expect(story().focus).toBeNull()
    expect(toasts()).toEqual(['A tour has no lead: nothing travels in it.'])
    // While Record is on a click may give it its first hop: the selection is the recorder's.
    useStory.setState({ recording: true })
    expect(can('addStep')).toBe(true)
  })
})

describe('with nothing on the stage', () => {
  it('no action throws on an empty diagram, and none writes to it', async () => {
    useDoc.getState().setDocument(createDocument('Empty'))
    const before = doc()
    vi.stubGlobal('navigator', { clipboard: { writeText: async () => {} } })
    const each: Array<() => unknown> = [
      record, addStep, takeFirstWay, editCaption, otherWay, () => otherWay(-1), () => goToWay('s_told'), toggleRoute, nextProblem, addNote, branch,
      retell, () => recordFrom(0), deleteStep, () => moveStep(1), () => moveStep(-1), removeImpossible, () => goToStep(3), goToSteps, nameWork, exportStory,
      commitDraft, () => setWorkName('A name'), () => setStart({ node: 'n_1' }), copyStory, fold, showSelection, () => setShows([{ node: 'n_1' }]), () => pickStep('st_1'),
      () => takeWay({ hop: { edge: 'e_1' }, to: { node: 'n_1' }, role: 'flow', on: '', kind: 'next', label: 'Nowhere' }),
    ]
    for (const action of each) {
      expect(action).not.toThrow()
      await Promise.resolve()
    }
    expect(doc()).toBe(before)
    expect(run().run).toBeNull()
    expect(story()).toMatchObject({ recording: false, route: false, draft: null })
    // Keeping the path is the shared command's: it looks for a path (a run of nothing) and says there is none.
    useUI.setState({ toasts: [] })
    expect(keepPath).not.toThrow()
    expect(doc()).toBe(before)
    expect(toasts()).toHaveLength(1)
  })

  it('the same just after another document came onto the stage, with the last one’s step still in mind', () => {
    run().seekBeat(6)
    record(true)
    useDoc.getState().setDocument(small())
    expect(onStage().beat).toBeNull()
    expect(openScenario().id).toBe('builtin:day')
    const before = doc()
    for (const action of [deleteStep, retell, () => moveStep(1), addNote, removeImpossible, nextProblem, toggleRoute, commitDraft, fold, showSelection, () => setShows(null)]) {
      expect(action).not.toThrow()
    }
    expect(doc()).toBe(before)
  })
})

describe('a path that goes through shapes that open one diagram', () => {
  /**
   * Chat message → First agent → Second agent → Main branch. Both agents open one diagram: Agent loop asks the
   * LLM gateway, which asks a model, and hands on to Handoff.
   */
  function twoDoors(): ArchDocument {
    return factoryDoc(
      [
        { id: 'chat', label: 'Chat message', role: 'source', by: 'system', makes: 'request', every: 600, varies: 0 },
        { id: 'first', label: 'First agent', by: 'agent', takes: 100, varies: 0, inside: 'within' },
        { id: 'second', label: 'Second agent', by: 'agent', takes: 100, varies: 0, inside: 'within' },
        { id: 'main', label: 'Main branch', by: 'system', takes: 1, varies: 0 },
      ],
      [
        { id: 'e1', from: 'chat', to: 'first' },
        { id: 'e2', from: 'first', to: 'second' },
        { id: 'e3', from: 'second', to: 'main' },
      ],
      {
        within: {
          shapes: [
            { id: 'loop', label: 'Agent loop', by: 'agent', takes: 10, varies: 0 },
            { id: 'gateway', label: 'LLM gateway', by: 'system', takes: 1, varies: 0 },
            { id: 'model', label: 'Model', by: 'system', takes: 5, varies: 0 },
            { id: 'handoff', label: 'Handoff', by: 'agent', takes: 10, varies: 0 },
          ],
          connectors: [
            { id: 'i1', from: 'loop', to: 'gateway', role: 'call' },
            { id: 'i2', from: 'gateway', to: 'model', role: 'call' },
            { id: 'i3', from: 'loop', to: 'handoff' },
          ],
        },
      },
    )
  }

  const hopsOf = (step: ScenarioStep) => step.hops.map((hop) => `${hop.diagram ?? ''}/${hop.edge}`).join('+')

  it('keepPath keeps it from the outside: a step for each hand-off of the main diagram, and nothing that is kept is rejected', () => {
    useDoc.getState().setDocument(twoDoors())
    run().stepForward()
    run().restart()
    expect(runBeats().some((beat) => beat.scope !== '')).toBe(true)

    keepPath()
    const kept = openScenario()
    expect(kept.steps.map(hopsOf)).toEqual(['/e1', '/e2', '/e3'])
    expect(rejected()).toEqual([])
    expect(run().problems.filter((problem) => 'step' in problem.at && problem.at.step)).toEqual([])
    expect(toasts()).toEqual(['This path is now a story of 3 steps. Empty a caption to tell that step with the one before it.'])
    expect(kept.steps.every((step) => step.say.trim() !== '')).toBe(true)
    expect(undoSteps()).toBe(1)
    expect(run().beats).toBe(3)
    useDoc.getState().undo()
    expect(own()).toHaveLength(0)
  })

  it('branch from a beat inside a shape copies the path as far as the story has got: up to the door, and only steps that can happen', () => {
    useDoc.getState().setDocument(twoDoors())
    run().stepForward()
    const inside = runBeats().findIndex((beat) => beat.scope !== '')
    expect(inside).toBeGreaterThan(0)
    run().seekBeat(inside)
    branch()
    record(false)
    expect(openScenario().name).toBe('A working day: another way')
    expect(openScenario().steps.map(hopsOf)).toEqual(['/e1'])
    expect(rejected()).toEqual([])
  })

  it('branch from the last beat of such a path copies it whole', () => {
    useDoc.getState().setDocument(twoDoors())
    run().seekBeat(runBeatsCount() - 1)
    branch()
    record(false)
    expect(openScenario().steps.map(hopsOf)).toEqual(['/e1', '/e2', '/e3'])
    expect(rejected()).toEqual([])
  })
})

describe('another way from a path the story cannot tell whole', () => {
  const hopsOf = (step: ScenarioStep) => step.hops.map((hop) => hop.edge).join('+')
  /** The path of the lead as the product writes it (9.6), before Story asks the engine whether it can be told. */
  const walkedSteps = () => steps.stepsFromRun(doc(), factoryGraph(), run().run!, runReader()!)

  it('a step the engine would pass over is left out of what is copied', () => {
    useDoc.getState().setDocument(small())
    run().seekBeat(runBeatsCount() - 1)
    const walked = walkedSteps()
    expect(walked.length).toBeGreaterThan(2)
    // The path as it is, and after it a hand-off out of the agent, where the work no longer is.
    const stray: ScenarioStep = { id: 'st_stray', hops: [{ edge: 'e3' }], say: 'Agent hands the request to CI pipeline.' }
    const written = vi.spyOn(steps, 'stepsFromRun').mockImplementation(() => [...walked, stray])
    try {
      expect(rejected({ ...openScenario(), steps: [...walked, stray] })).toEqual(['st_stray'])
      branch()
      expect(written).toHaveBeenCalledTimes(1)
    } finally {
      written.mockRestore()
    }
    record(false)
    expect(openScenario().steps.map(hopsOf)).toEqual(walked.map(hopsOf))
    expect(rejected()).toEqual([])
  })

  it('a step that strands the steps before it is the one left out, not the steps it strands', () => {
    useDoc.getState().setDocument(small())
    run().seekBeat(runBeatsCount() - 1)
    const walked = walkedSteps()
    const culprits = (list: ScenarioStep[]) => rejected({ ...openScenario(), steps: list })
    // Tried one at a time in the story's order: the first step whose coming makes the engine pass a step over.
    const strays: ScenarioStep[] = [
      { id: 'st_a', hops: [{ edge: 'e4' }], say: 'Passed at CI pipeline.' },
      { id: 'st_b', hops: [{ edge: 'e3' }], say: 'Agent hands the request to CI pipeline.' },
    ]
    const list = [walked[0], ...strays, ...walked.slice(1)]
    const expected: ScenarioStep[] = []
    for (const step of list) if (culprits([...expected, step]).length === 0) expected.push(step)
    expect(expected.length).toBeLessThan(list.length)
    const written = vi.spyOn(steps, 'stepsFromRun').mockImplementation(() => list)
    try {
      branch()
    } finally {
      written.mockRestore()
    }
    record(false)
    expect(openScenario().steps.map(hopsOf)).toEqual(expected.map(hopsOf))
    expect(rejected()).toEqual([])
  })
})

/** How many beats the run on the stage has, once there is one. */
function runBeatsCount(): number {
  run().stepForward()
  return run().beats
}

describe('the playhead stays with the person when the scenario in hand changes under them', () => {
  it('the first edit of a built-in scenario that changes its run (when it starts) leaves the playhead on its beat', () => {
    pickScenario('builtin:day')
    run().seekBeat(3)
    const edge = onStage().beat?.edges[0]
    expect(edge).toBeDefined()
    setWhen(2, 14)
    expect(onStage()).toMatchObject({ own: true, index: 3 })
    expect(onStage().beat?.edges[0]).toBe(edge)
    expect(run().status).toBe('ready')
    vi.advanceTimersByTime(400)
    expect(onStage().index).toBe(3)
    expect(openScenario().clock).toMatchObject({ day: 2, hour: 14 })
    expect(undoSteps()).toBe(1)
  })

  it('the same for where it starts, and a beat the new run does not have is its last', () => {
    pickScenario('builtin:day')
    run().seekBeat(2)
    setStart({ node: nodeCalled('New ticket') })
    expect(onStage()).toMatchObject({ own: true, index: 2 })
    expect(run().status).toBe('ready')

    // From the reviewer on, the work has fewer hops to make than the beat the person was on.
    useDoc.getState().undo()
    pickScenario('builtin:day')
    const last = runBeatsCount() - 1
    run().seekBeat(last)
    setStart({ node: nodeCalled('Reviewer') })
    expect(onStage().own).toBe(true)
    expect(run().beats).toBeLessThan(last + 1)
    expect(onStage().index).toBe(run().beats - 1)
  })

  it('an undo of a new story, of another way and of a kept path puts the person back on the step they were on; a redo, where they were in the new one', () => {
    const stop = startStoreSync()
    try {
      goToStep(6)
      newStory()
      const made = openScenario().id
      useDoc.getState().undo()
      expect(openScenario().id).toBe('s_told')
      expect(onStage().index).toBe(6)
      expect(run()).toMatchObject({ status: 'ready', beats: 14 })
      useDoc.getState().redo()
      expect(openScenario().id).toBe(made)
      expect(onStage().index).toBe(-1)
      useDoc.getState().undo()
      expect(onStage()).toMatchObject({ index: 6, told: true })
      record(false)

      goToStep(4)
      branch()
      const way = openScenario().id
      expect(onStage().index).toBe(4)
      goToStep(2)
      useDoc.getState().undo()
      expect(openScenario().id).toBe('s_told')
      expect(onStage().index).toBe(4)
      expect(run()).toMatchObject({ status: 'ready', beats: 14 })
      useDoc.getState().redo()
      expect(openScenario().id).toBe(way)
      expect(onStage().index).toBe(2)
      expect(run().beats).toBe(5)
      useDoc.getState().undo()
      record(false)

      pickScenario('builtin:day')
      run().seekBeat(1)
      const edge = onStage().beat?.edges[0]
      keepPath()
      const copy = openScenario().id
      const at = onStage().index
      expect(onStage().steps[0].hops[0].edge).toBe(edge)
      useDoc.getState().undo()
      expect(openScenario().id).toBe('builtin:day')
      expect(onStage().index).toBe(1)
      expect(onStage().beat?.edges[0]).toBe(edge)
      useDoc.getState().redo()
      expect(openScenario().id).toBe(copy)
      expect(onStage().index).toBe(at)
      expect(onStage().steps[0].hops[0].edge).toBe(edge)
    } finally {
      stop()
    }
  })

  it('the same without the stores’ own tidying (the order the two are told in does not matter)', () => {
    goToStep(6)
    newStory()
    useDoc.getState().undo()
    expect(openScenario().id).toBe('s_told')
    expect(onStage().index).toBe(6)
  })

  it('a path kept with Shift+7 itself, and a scenario made by the picker’s "New": the shared commands, run without these actions, end as the tab’s buttons do', () => {
    const stop = startStoreSync()
    try {
      // 9.3 gives the key and the button for one thing: the key runs the shared command, not Story's `keepPath`.
      pickScenario('builtin:day')
      run().seekBeat(2)
      runCommand('scenario.fromHere')
      const kept = openScenario().id
      expect(kept).not.toBe('builtin:day')
      const landed = onStage().index
      expect(landed).toBeGreaterThanOrEqual(0)
      run().seekBeat(landed + 2)
      useDoc.getState().undo()
      expect(openScenario().id).toBe('builtin:day')
      expect(onStage().index).toBe(2)
      useDoc.getState().redo()
      expect(openScenario().id).toBe(kept)
      expect(onStage().index).toBe(landed + 2)
      expect(run().status).toBe('ready')
      // Each undo notes the place anew.
      run().seekBeat(landed + 1)
      useDoc.getState().undo()
      expect(openScenario().id).toBe('builtin:day')
      useDoc.getState().redo()
      expect(openScenario().id).toBe(kept)
      expect(onStage().index).toBe(landed + 1)

      // "New" in the scenario picker: `scenario.new`, by itself.
      pickScenario('s_told')
      goToStep(6)
      runCommand('scenario.new')
      const made = openScenario().id
      expect(made).not.toBe('s_told')
      // The path the lead finds by itself is worked out a moment later, and the person steps into it.
      vi.advanceTimersByTime(400)
      run().seekBeat(3)
      expect(onStage().index).toBe(3)
      useDoc.getState().undo()
      expect(openScenario().id).toBe('s_told')
      expect(onStage().index).toBe(6)
      useDoc.getState().redo()
      expect(openScenario().id).toBe(made)
      expect(onStage().index).toBe(3)
    } finally {
      stop()
    }
  })

  it('a scenario that came into the document by another hand is not one a command made: taken in hand later, it is the person’s choice', async () => {
    const stop = startStoreSync()
    try {
      goToStep(4)
      // The agent's `set_scenario`, another tab: the scenario is added and nobody takes it in hand in that turn.
      const added = useDoc.getState().addScenario({ name: 'From the agent' })
      await Promise.resolve()
      goToStep(8)
      pickScenario(added)
      vi.advanceTimersByTime(400)
      run().seekBeat(2)
      // An undo takes it out of the document while it is in hand: that is the stores' to tidy, not a way back to a
      // step the person left long before the scenario was theirs.
      useDoc.getState().undo()
      await Promise.resolve()
      expect(own().some((scenario) => scenario.id === added)).toBe(false)
      expect(onStage().index).not.toBe(4)
    } finally {
      stop()
    }
  })
})

describe('the scenario in hand changes only on the person’s command', () => {
  it('a new story the person left stays out of hand when the undo of its delete brings it back', () => {
    const stop = startStoreSync()
    try {
      goToStep(5)
      newStory()
      record(false)
      const made = openScenario().id
      pickScenario('s_told')
      goToStep(5)
      useDoc.getState().removeScenario(made)
      expect(openScenario().id).toBe('s_told')
      useDoc.getState().undo()
      vi.advanceTimersByTime(400)
      expect(own().some((scenario) => scenario.id === made)).toBe(true)
      expect(openScenario().id).toBe('s_told')
      expect(onStage().index).toBe(5)
    } finally {
      stop()
    }
  })

  it('a new story the person left stays out of hand through an undo and a redo', () => {
    const stop = startStoreSync()
    try {
      newStory()
      record(false)
      const made = openScenario().id
      pickScenario('s_told')
      goToStep(3)
      useDoc.getState().undo()
      expect(own().some((scenario) => scenario.id === made)).toBe(false)
      expect(openScenario().id).toBe('s_told')
      useDoc.getState().redo()
      vi.advanceTimersByTime(400)
      expect(own().some((scenario) => scenario.id === made)).toBe(true)
      expect(openScenario().id).toBe('s_told')
      expect(onStage().index).toBe(3)
    } finally {
      stop()
    }
  })

  it('after an undo took a new story away, a scenario the person then chose stays in hand through the redo', async () => {
    const stop = startStoreSync()
    try {
      newStory()
      record(false)
      const made = openScenario().id
      useDoc.getState().undo()
      // A person's next move comes a moment later (the shell reads where the undo left them in that moment).
      await Promise.resolve()
      expect(openScenario().id).toBe('s_told')
      pickScenario('s_day')
      run().seekBeat(2)
      useDoc.getState().redo()
      await Promise.resolve()
      expect(own().some((scenario) => scenario.id === made)).toBe(true)
      expect(openScenario().id).toBe('s_day')
      expect(onStage().index).toBe(2)
    } finally {
      stop()
    }
  })

  it('a new story and another way from it, undone and redone twice, end on the other way', () => {
    const stop = startStoreSync()
    try {
      goToStep(4)
      branch()
      record(false)
      const first = openScenario().id
      goToStep(2)
      branch()
      record(false)
      const second = openScenario().id
      useDoc.getState().undo()
      expect(openScenario().id).toBe(first)
      expect(onStage().index).toBe(2)
      useDoc.getState().undo()
      expect(openScenario().id).toBe('s_told')
      expect(onStage().index).toBe(4)
      useDoc.getState().redo()
      expect(openScenario().id).toBe(first)
      useDoc.getState().redo()
      expect(openScenario().id).toBe(second)
      expect(onStage().index).toBe(2)
    } finally {
      stop()
    }
  })
})

describe('an enabled command runs, and a refused one says what to do', () => {
  it('while another piece of work of a told stream is followed, no step of the story is on the stage', () => {
    pickScenario('builtin:day')
    run().seekBeat(1)
    keepPath()
    // The load of the day, as Simulate and Observe play it: the lead among the rest of the stream.
    run().setPart('load')
    vi.advanceTimersByTime(400)
    const told = run().run
    if (!told) throw new Error('no run')
    const lead = runReader()?.cases().find((one) => one.lead)?.case ?? leadCase(told)
    const other = told.items.map((item) => item.case).find((one) => one !== lead)
    expect(other).toBeDefined()
    run().follow(other as number)
    run().seekBeat(1)
    useUI.setState({ toasts: [] })
    expect(onStage()).toMatchObject({ told: true, index: 1, steps: [] })

    const reason = "Follow the story's own work first: this is another piece of work"
    for (const command of ['branch', 'caption', 'deleteStep', 'retell', 'stepEarlier', 'stepLater', 'shows', 'fold']) expect(whyNot(command)).toBe(reason)
    expect(can('route')).toBe(true)
    const before = own().length
    const steps = openScenario().steps
    for (const action of [branch, deleteStep, fold, showSelection]) {
      useUI.setState({ toasts: [] })
      action()
      expect(toasts()).toEqual([`${reason}.`])
    }
    expect(own()).toHaveLength(before)
    expect(openScenario().steps).toBe(steps)
    expect(story().recording).toBe(false)

    // The story's own work again: there is a step to tell another way from.
    run().follow(null)
    run().seekBeat(1)
    expect(can('branch')).toBe(true)
    branch()
    expect(own()).toHaveLength(before + 1)
  })

  it('a run in which the work goes nowhere: what needs a step says to connect the shapes, not to press a key', () => {
    useDoc.getState().setDocument(createDocument('From nothing'))
    const layerId = doc().groundLayerId
    for (const [concept, x] of [['chat-message', 0], ['agent', 300], ['ci-pipeline', 600]] as const) useDoc.getState().addNode({ concept, layerId, x, z: 0 })
    // Before anything is worked out, a key is what it takes.
    expect(whyNot('steps')).toBe("Press ' or Space first: this scenario has not been worked out yet")
    run().stepForward()
    expect(run().run).not.toBeNull()
    expect(run().beats).toBe(0)
    const reason = 'Connect the shapes first: the work goes nowhere yet'
    for (const command of ['steps', 'end', 'route', 'branch']) expect(whyNot(command)).toBe(reason)
    for (const action of [goToSteps, toggleRoute, branch]) {
      useUI.setState({ toasts: [] })
      action()
      expect(toasts()).toEqual([`${reason}.`])
    }
    expect(story().route).toBe(false)
    // Keeping the path is the shared command's, and it says in its own words that there is none.
    useUI.setState({ toasts: [] })
    keepPath()
    expect(toasts()).toHaveLength(1)
    expect(own()).toHaveLength(0)
  })

  it('nextProblem asks the tab to show "Problems"', () => {
    breakTheStory()
    nextProblem()
    expect(ui().sidePanel).toBe('view')
    expect(story().focus).toBe('problems')
  })
})

describe('what a person types or pastes is kept as a file keeps it', () => {
  it('control characters are taken out of a name, what it shows, a caption, a title and the name of the work', () => {
    run().seekBeat(2)
    const step = onStage().steps[0]
    setStory({ name: 'Na\u0007me\u000b here', about: 'Abo\u0000ut\u001f it\r\nand more\ufffe' })
    useStory.setState({ draft: { step: step.id, say: 'Cap\u0001tion\u007f text\rnext line\ttabbed', title: 'Ti\u0002tle\nof two\tlines' } })
    commitDraft()
    setWorkName('Wo\u0003rk\uffff')
    const scenario = openScenario()
    const kept = scenario.steps.find((one) => one.id === step.id)
    expect(scenario.name).toBe('Name here')
    expect(scenario.about).toBe('About it\nand more')
    expect(kept?.say).toBe('Caption text\nnext line\ttabbed')
    expect(kept?.title).toBe('Title of two lines')
    expect(workName(scenario)).toBe('Work')
    // Read back from the file it would be saved to: nothing is "repaired".
    expect(parseDocument(JSON.parse(serializeDocument(doc()))).warnings).toEqual([])
  })

  it('a name that is only control characters is not taken', () => {
    setStory({ name: '\u0007\u0008' })
    expect(openScenario().name).toBe('Ticket to merged pull request')
    expect(undoSteps()).toBe(0)
  })
})
