import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { advancePlayback, connectorLook, registerAdvice, stationLook, useRun } from '../../../factory'
import { adviseFactory } from '../../../factory/advice'
import type { Finding } from '../../../factory/advice'
import { gapsDoc, lineToFinishDoc } from '../../../factory/advice/testkit'
import { createScenario } from '../../../model/factory'
import type { ID } from '../../../model/types'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import type { FactoryLens } from '../../../store/uiStore'
import { openFinding, useShell } from '../shell'
import { applyFix, fixOpenFinding } from './actions'
import { goToFinding } from './goTo'
import { enterBuild, leaveBuild, resetBuildStage } from './stage'
import { findings, useBuild } from './store'
import { BACKGROUNDS } from '../../../model/defaults'
import { dimLevel } from '../../../factory/dim'
/** What steps back keeps of its opacity on these tests' drawings, which have a new document's background: its level (dim.ts), where it was a fixed quarter before. */
const STEPPED_BACK = dimLevel(BACKGROUNDS[0].color)

/**
 * What Build puts on the stage (docs/design/ai-factory-spec.md, 8.7), on "A line to finish": the loop round
 * Coding agent, Pull request, CI pipeline and Reviewer (a row about four shapes and four connectors), failed
 * work with no way on at CI pipeline (a row about one shape), and no way in to Staging and Production (one row
 * that stands for two shapes).
 */
/**
 * The one list is the runtime's (5.2): before each test the advice is handed to it as the view's `index.ts` hands
 * it when it loads, once the test's document is on the stage, and taken out again after it. So the list of each
 * test is made from its own drawing: the runtime keeps a list for as long as it says the same.
 */
let stopAdvice = (): void => {}

const LOOP_SHAPES = ['n_agent', 'n_pull_request', 'n_ci', 'n_reviewer']
const LOOP_CONNECTORS = ['e_agent_to_pull_request', 'e_pull_request_to_ci', 'e_ci_to_reviewer', 'e_reviewer_to_agent']

const run = (): ReturnType<typeof useRun.getState> => useRun.getState()
const open = (): string | null => useBuild.getState().openFinding
const lens = (): FactoryLens => useUI.getState().lens.build
const closedDocks = { build: { open: false, height: 240 }, story: { open: false, height: 240 }, simulate: { open: false, height: 240 }, observe: { open: false, height: 240 }, bottleneck: { open: false, height: 240 }, movie: { open: false, height: 240 }, phases: { open: false, height: 240 } }
/** The lens of each view as the app starts it. */
const lenses: Record<'build' | 'story' | 'simulate' | 'observe' | 'bottleneck' | 'movie' | 'phases', FactoryLens> = { build: 'none', story: 'none', simulate: 'waiting', observe: 'time', bottleneck: 'waiting', movie: 'none', phases: 'none' }

/** The row of the list with that code: ids are the advice's own. */
function row(code: string): Finding {
  const found = findings().find((one) => one.code === code)
  if (!found) throw new Error(`The list has no row ${code}`)
  return found
}
const loop = (): string => row('loopWithoutLimit').id
const noWayOn = (): string => row('badEndsHere').id
const noWayIn = (): string => row('unreached').id

let loaded = 0

/** Another document each time: the run of the test before goes with it. */
function load(doc = lineToFinishDoc()): void {
  doc.id = `${doc.id}-${++loaded}`
  useDoc.getState().setDocument(doc)
}

beforeEach(() => {
  resetBuildStage()
  useUI.setState({
    appMode: 'factory',
    factoryView: 'build',
    selection: { nodeIds: [], edgeIds: [] },
    scenarioId: null,
    dock: closedDocks,
    lens: lenses,
    toasts: [],
  })
  load()
  stopAdvice = registerAdvice(adviseFactory)
  useBuild.setState({ showIdeas: false, openFinding: null, lastEdge: null })
  useShell.setState({ wantedFinding: null })
  run().setCallouts('story', [])
  run().setSpotlight(null)
  run().setLightBeats(true)
})

afterEach(() => {
  resetBuildStage()
  stopAdvice()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('entering and leaving Build', () => {
  it('keeps the whole drawing lit while a run plays, and gives the beats their light back on the way out', () => {
    enterBuild()
    expect(run().lightBeats).toBe(false)
    leaveBuild()
    expect(run().lightBeats).toBe(true)
  })

  it('takes off exactly what is Build\'s own', async () => {
    const theirs = [{ id: 'theirs', at: { node: 'n_new_ticket' }, text: 'A callout of Story' }]
    run().setCallouts('story', theirs)
    enterBuild()
    await goToFinding(loop())
    expect(run().callouts).toHaveLength(2)
    expect(run().spotlight).not.toBeNull()
    leaveBuild()
    expect(run().callouts).toMatchObject(theirs)
    expect(run().callouts).toHaveLength(1)
    expect(run().spotlight).toBeNull()
    expect(open()).toBeNull()
  })

  it('leaves a spotlight alone that something else put on the stage since', async () => {
    enterBuild()
    await goToFinding(loop())
    const theirs = { nodes: ['n_new_ticket'], edges: [] }
    run().setSpotlight(theirs)
    leaveBuild()
    expect(run().spotlight).toBe(theirs)
  })

  it('puts nothing on the stage while Build is closed', async () => {
    await goToFinding(loop())
    expect(open()).toBe(loop())
    expect(run().callouts).toEqual([])
    expect(run().spotlight).toBeNull()
    expect(run().run).toBeNull()
  })
})

describe('the open finding on the stage', () => {
  beforeEach(() => enterBuild())

  it('is one plate with the finding\'s title, its sentence and its tone, and a spotlight on everything it involves', async () => {
    await goToFinding(loop())
    const finding = row('loopWithoutLimit')
    expect(run().callouts).toMatchObject([{ id: `build:${finding.id}`, at: { node: 'n_agent' }, title: 'Goes round for ever', text: finding.say, tone: 'warn' }])
    expect(run().callouts).toHaveLength(1)
    expect(finding.say).toBe('Work can go round Coding agent, Pull request, CI pipeline and Reviewer for ever.')
    expect(run().spotlight).toEqual({ nodes: LOOP_SHAPES, edges: LOOP_CONNECTORS })
  })

  it('asks for no run: the plate is pinned and the rest steps back with none on the stage', async () => {
    expect(run().run).toBeNull()
    await goToFinding(loop())
    expect(run().callouts).toHaveLength(1)
    for (let frame = 0; frame < 60; frame++) advancePlayback(1 / 60)
    expect(stationLook('n_agent').emphasis).toBe(1)
    expect(stationLook('n_production').emphasis).toBeCloseTo(STEPPED_BACK)
    // Going on to the next, a fix and Esc make none either: Build is about the factory, not about a run.
    await goToFinding(noWayOn())
    const finding = row('badEndsHere')
    await applyFix(finding, finding.fixes[0])
    await goToFinding(noWayIn())
    useUI.getState().clearSelection()
    expect(run().run).toBeNull()
    expect(run().status).toBe('none')
  })

  it('steps the rest back on the stage: what is involved is drawn as usual, everything else at a quarter', async () => {
    await goToFinding(loop())
    // A second of watching, a frame at a time: the easing of what is lit is over.
    for (let frame = 0; frame < 60; frame++) advancePlayback(1 / 60)
    for (const id of LOOP_SHAPES) expect(stationLook(id).emphasis).toBe(1)
    for (const id of LOOP_CONNECTORS) expect(connectorLook(id).emphasis).toBe(1)
    for (const id of ['n_new_ticket', 'n_main', 'n_staging', 'n_production', 'n_bedrock']) expect(stationLook(id).emphasis).toBeCloseTo(STEPPED_BACK)
    expect(connectorLook('e_new_ticket_to_agent').emphasis).toBeCloseTo(STEPPED_BACK)
    expect(connectorLook('e_staging_to_production').emphasis).toBeCloseTo(STEPPED_BACK)
  })

  it('lights the shapes of a row that stands for several', async () => {
    await goToFinding(noWayIn())
    expect(run().callouts).toMatchObject([{ at: { node: 'n_staging' }, title: 'No way in', tone: 'warn' }])
    expect(run().spotlight).toEqual({ nodes: ['n_staging', 'n_production'], edges: [] })
  })

  it('is a plate and no spotlight for a finding about one thing', async () => {
    await goToFinding(noWayOn())
    expect(run().callouts).toMatchObject([{ at: { node: 'n_ci' }, title: 'No way on', tone: 'warn' }])
    expect(run().spotlight).toBeNull()
  })

  it('is in the plain tone for an idea', async () => {
    load(gapsDoc())
    useBuild.getState().setShowIdeas(true)
    const idea = findings().find((one) => one.level === 'hint' && 'node' in one.at)
    if (!idea) throw new Error('The factory with gaps has no idea')
    await goToFinding(idea.id)
    expect(run().callouts).toMatchObject([{ id: `build:${idea.id}`, tone: 'plain' }])
  })

  it('is in the bad tone for what will not run', async () => {
    // Coding agent calls LLM gateway, which now takes no part in a run.
    useDoc.getState().updateNode('n_llm_gateway', { factory: { role: 'none' } })
    const broken = findings().find((one) => one.level === 'error' && !('scenario' in one.at))
    if (!broken) throw new Error('The advice finds nothing that will not run')
    await goToFinding(broken.id)
    expect(run().callouts).toMatchObject([{ id: `build:${broken.id}`, tone: 'bad' }])
  })

  it('is closed when the selection moves off it, as Esc does', async () => {
    await goToFinding(loop())
    useUI.getState().clearSelection()
    expect(open()).toBeNull()
    expect(run().callouts).toEqual([])
    expect(run().spotlight).toBeNull()

    await goToFinding(loop())
    useUI.getState().select({ nodeIds: ['n_new_ticket'] })
    expect(open()).toBeNull()
    expect(run().callouts).toEqual([])
  })

  it('stays open while what it is about is still selected', async () => {
    await goToFinding(noWayIn())
    useUI.getState().select({ nodeIds: ['n_new_ticket'] }, { additive: true })
    expect(open()).toBe(noWayIn())
    // One of the two shapes of the row is enough.
    useUI.getState().select({ nodeIds: ['n_production'] })
    expect(open()).toBe(noWayIn())
    expect(run().callouts).toHaveLength(1)
  })

  it('gives way to another finding that is opened: one plate at a time', async () => {
    await goToFinding(loop())
    await goToFinding(noWayIn())
    expect(open()).toBe(noWayIn())
    expect(run().callouts.map((callout) => callout.id)).toEqual([`build:${noWayIn()}`])
    expect(run().spotlight).toEqual({ nodes: ['n_staging', 'n_production'], edges: [] })
  })

  it('is closed when it is gone from the list: its shape is deleted under the open plate', async () => {
    await goToFinding(noWayOn())
    useDoc.getState().removeNodes(['n_ci'])
    expect(open()).toBeNull()
    expect(run().callouts).toEqual([])
    expect(run().spotlight).toBeNull()
  })

  it('is closed when a drag ends and it is gone from the list: the row is another one where the shapes came to stand', async () => {
    load(gapsDoc())
    const before = row('badEndsHere')
    expect(before.all).toEqual([{ node: 'unit' }, { node: 'evals' }])
    await goToFinding(before.id)
    // Evals alone is still selected, so the finding stays open; then Evals is dragged to the west of Unit tests.
    useUI.getState().select({ nodeIds: ['evals'] })
    expect(open()).toBe(before.id)
    useDoc.getState().begin()
    for (let frame = 1; frame <= 30; frame++) useDoc.getState().updateNode('evals', { position: { x: 240 - frame * 12, z: 200 } })
    // While it is held nothing is looked at again: the plate stays where it is.
    expect(open()).toBe(before.id)
    expect(run().callouts).toHaveLength(1)
    useDoc.getState().commit()
    // Let go: the row now leads with Evals, the finding that was open is in no list, and nothing of it is left.
    const after = row('badEndsHere')
    expect(after.all).toEqual([{ node: 'evals' }, { node: 'unit' }])
    expect(after.id).not.toBe(before.id)
    expect(open()).toBeNull()
    expect(run().callouts).toEqual([])
    expect(run().spotlight).toBeNull()
    // "Fix it" now starts from the list as it is: it opens its first finding, and fixes nothing unseen.
    const shapes = Object.keys(useDoc.getState().doc.nodes).length
    fixOpenFinding()
    expect(open()).toBe(findings()[0].id)
    expect(Object.keys(useDoc.getState().doc.nodes)).toHaveLength(shapes)
  })

  it('stays open through a drag that leaves the list as it was, and through one that is called off', async () => {
    await goToFinding(loop())
    const plate = run().callouts
    useDoc.getState().begin()
    for (let frame = 1; frame <= 30; frame++) useDoc.getState().updateNode('n_agent', { position: { x: -600 + frame } })
    useDoc.getState().commit()
    expect(open()).toBe(loop())
    expect(run().callouts).toBe(plate)

    await goToFinding(noWayIn())
    useUI.getState().select({ nodeIds: ['n_production'] })
    useDoc.getState().begin()
    for (let frame = 1; frame <= 30; frame++) useDoc.getState().updateNode('n_production', { position: { x: 240 - frame * 12, z: 200 } })
    useDoc.getState().cancel()
    expect(open()).toBe(noWayIn())
    expect(run().callouts).toHaveLength(1)
  })

  it('is closed when its fix is applied', async () => {
    await goToFinding(loop())
    const finding = row('loopWithoutLimit')
    await applyFix(finding, finding.fixes[0])
    expect(open()).toBeNull()
    expect(run().callouts).toEqual([])
    expect(run().spotlight).toBeNull()
  })

  it('says the sentence as it is now: a shape that is renamed is renamed on the plate', async () => {
    await goToFinding(loop())
    useDoc.getState().updateNode('n_ci', { label: 'Checks' })
    expect(open()).toBe(loop())
    expect(run().callouts[0].text).toBe('Work can go round Coding agent, Pull request, Checks and Reviewer for ever.')
  })

  it('pins and lights nothing for a finding on a layer the person hid, until the layer is shown', async () => {
    useDoc.getState().updateLayer('line', { visible: false })
    await goToFinding(loop())
    expect(open()).toBe(loop())
    expect(run().callouts).toEqual([])
    expect(run().spotlight).toBeNull()
    useDoc.getState().updateLayer('line', { visible: true })
    expect(open()).toBe(loop())
    expect(run().callouts).toHaveLength(1)
    expect(run().spotlight).toEqual({ nodes: LOOP_SHAPES, edges: LOOP_CONNECTORS })
  })

  it('pins nothing for a finding about a scenario, and nothing for one whose diagram is not on the stage', async () => {
    const scenarioId = useDoc.getState().addScenario(createScenario({ name: 'Told', steps: [{ id: 's1', hops: [{ edge: 'gone' }], say: '' }] }))
    useUI.getState().setScenario(scenarioId)
    const step = findings().find((one) => 'scenario' in one.at)
    if (!step) throw new Error('The advice says nothing about the step')
    await goToFinding(step.id)
    expect(open()).toBe(step.id)
    expect(run().callouts).toEqual([])
    expect(run().spotlight).toBeNull()

    // Inside Coding agent: Planning hands work to Unit tests, and nothing leads to a Staging that hands on to Production.
    const inner = useDoc.getState().createSubDiagram('n_agent') as ID
    useDoc.getState().enterDiagram('n_agent')
    const layerId = useDoc.getState().doc.layers[0].id
    const plan = useDoc.getState().addNode({ concept: 'planning', layerId, x: 0, z: 0 })
    const tests = useDoc.getState().addNode({ concept: 'unit-tests', layerId, x: 240, z: 0 })
    const staging = useDoc.getState().addNode({ concept: 'staging', layerId, x: 0, z: 240 })
    const production = useDoc.getState().addNode({ concept: 'production', layerId, x: 240, z: 240 })
    useDoc.getState().addEdge({ source: plan, target: tests })
    useDoc.getState().addEdge({ source: staging, target: production })
    useDoc.getState().exitDiagram()
    const inside = findings().find((one) => 'node' in one.at && one.at.diagram === inner)
    if (!inside) throw new Error('The advice says nothing inside Coding agent')
    useBuild.getState().setOpenFinding(inside.id)
    expect(run().callouts).toEqual([])
    expect(run().spotlight).toBeNull()
  })
})

describe('Esc with a finding open that selected nothing', () => {
  interface Press {
    prevented: boolean
    stopped: boolean
  }

  /** A stand-in for the page's keys: what listens on `document`, and a press of a key there. */
  function keys(): { press: (more?: object) => Press; listening: () => number } {
    const listeners = new Set<(event: KeyboardEvent) => void>()
    vi.stubGlobal('document', {
      addEventListener: (type: string, listener: (event: KeyboardEvent) => void) => void (type === 'keydown' && listeners.add(listener)),
      removeEventListener: (type: string, listener: (event: KeyboardEvent) => void) => void (type === 'keydown' && listeners.delete(listener)),
    })
    // What kind of element has the keyboard is asked of the page (`isTextInput`).
    vi.stubGlobal('HTMLElement', class {})
    return {
      listening: () => listeners.size,
      press: (more = {}) => {
        const result: Press = { prevented: false, stopped: false }
        const event = {
          key: 'Escape',
          defaultPrevented: false,
          isComposing: false,
          repeat: false,
          metaKey: false,
          ctrlKey: false,
          altKey: false,
          shiftKey: false,
          target: null,
          preventDefault: () => void (result.prevented = true),
          stopPropagation: () => void (result.stopped = true),
          ...more,
        }
        for (const listener of [...listeners]) listener(event as unknown as KeyboardEvent)
        return result
      },
    }
  }

  /** A scenario with a step that names a connector that is not there, in hand: the list has a finding about the step. */
  function aboutAStep(): string {
    const scenarioId = useDoc.getState().addScenario(createScenario({ name: 'Told', steps: [{ id: 's1', hops: [{ edge: 'gone' }], say: '' }] }))
    useUI.getState().setScenario(scenarioId)
    const step = findings().find((one) => 'scenario' in one.at)
    if (!step) throw new Error('The advice says nothing about the step')
    return step.id
  }

  afterEach(() => useUI.setState({ dialog: null, tool: 'select', gesture: null }))

  it('closes a finding about a step of a scenario, and the key goes no further', async () => {
    const { press } = keys()
    enterBuild()
    const step = aboutAStep()
    await goToFinding(step)
    expect(open()).toBe(step)
    // The app's own Esc has no selection to clear, and would go on to show everything or leave the open diagram.
    expect(press()).toEqual({ prevented: true, stopped: true })
    expect(open()).toBeNull()
    // With none open the key is the app's again.
    expect(press()).toEqual({ prevented: false, stopped: false })
  })

  it('closes a finding on a layer the person hid, so that “Fix it” fixes nothing there unseen', async () => {
    const { press } = keys()
    enterBuild()
    useDoc.getState().updateLayer('line', { visible: false })
    const hidden = noWayOn()
    await goToFinding(hidden)
    expect(open()).toBe(hidden)
    expect(useUI.getState().selection).toEqual({ nodeIds: [], edgeIds: [] })
    expect(press().prevented).toBe(true)
    expect(open()).toBeNull()
    const before = useDoc.getState().doc
    fixOpenFinding()
    expect(useDoc.getState().doc).toBe(before)
  })

  it('leaves the key to the app when the finding has a selection: clearing it closes the finding', async () => {
    const { press } = keys()
    enterBuild()
    await goToFinding(loop())
    expect(press()).toEqual({ prevented: false, stopped: false })
    expect(open()).toBe(loop())
  })

  it('leaves the key to whatever Esc is for first: a dialog, a field, a drag, a tool, a key something else took', async () => {
    const { press } = keys()
    enterBuild()
    const step = aboutAStep()
    await goToFinding(step)
    const left = { prevented: false, stopped: false }

    useUI.setState({ dialog: 'palette' })
    expect(press()).toEqual(left)
    useUI.setState({ dialog: null, tool: 'connect' })
    expect(press()).toEqual(left)
    useUI.setState({ tool: 'select', gesture: 'marquee' })
    expect(press()).toEqual(left)
    useUI.setState({ gesture: null, diagramTransition: 'entering' })
    expect(press()).toEqual(left)
    useUI.setState({ diagramTransition: null })
    const field = Object.assign(new (globalThis as unknown as { HTMLElement: new () => object }).HTMLElement(), { isContentEditable: true })
    expect(press({ target: field })).toEqual(left)
    expect(press({ defaultPrevented: true })).toEqual(left)
    expect(press({ repeat: true })).toEqual(left)
    expect(press({ shiftKey: true })).toEqual(left)
    expect(press({ key: 'Enter' })).toEqual(left)
    expect(open()).toBe(step)
    // And with none of them in the way it is closed.
    expect(press().prevented).toBe(true)
    expect(open()).toBeNull()
  })

  it('listens only while Build is open', async () => {
    const { press, listening } = keys()
    enterBuild()
    expect(listening()).toBe(1)
    leaveBuild()
    expect(listening()).toBe(0)
    const step = aboutAStep()
    await goToFinding(step)
    expect(press()).toEqual({ prevented: false, stopped: false })
    expect(open()).toBe(step)
  })
})

describe('quiet at rest: Build never sets the lens', () => {
  it('leaves the lens as it is when Build opens, with its dock closed and with its dock open', () => {
    expect(lens()).toBe('none')
    enterBuild()
    expect(lens()).toBe('none')
    leaveBuild()
    useUI.setState({ dock: { ...closedDocks, build: { open: true, height: 240 } } })
    enterBuild()
    expect(lens()).toBe('none')
  })

  it('leaves it when the dock is opened and closed, and through a finding that is opened and fixed', async () => {
    enterBuild()
    useUI.getState().setDock({ open: true })
    expect(lens()).toBe('none')
    await goToFinding(loop())
    fixOpenFinding()
    useUI.getState().setDock({ open: false })
    expect(lens()).toBe('none')
    expect(useUI.getState().lens).toEqual(lenses)
  })

  it('keeps the lens the person chose: opening and closing the dock, and leaving and coming back, change nothing', () => {
    enterBuild()
    useUI.getState().setLens('setup')
    useUI.getState().setDock({ open: true })
    useUI.getState().setDock({ open: false })
    expect(lens()).toBe('setup')
    leaveBuild()
    enterBuild()
    expect(lens()).toBe('setup')
    useUI.getState().setLens('by')
    useUI.getState().setDock({ open: true })
    expect(lens()).toBe('by')
  })

  it('lights nothing by itself: with no finding open the whole drawing is lit, whatever the lens', () => {
    enterBuild()
    for (const one of ['none', 'setup', 'by', 'memory'] as const) {
      useUI.getState().setLens(one)
      expect(run().spotlight, one).toBeNull()
      expect(run().callouts, one).toEqual([])
    }
  })

  it('tells the stage nothing while a shape is dragged', () => {
    enterBuild()
    const setSpotlight = vi.spyOn(run(), 'setSpotlight')
    const setCallouts = vi.spyOn(run(), 'setCallouts')
    useDoc.getState().begin()
    for (let frame = 1; frame <= 60; frame++) useDoc.getState().updateNode('n_ci', { position: { x: frame * 3 } })
    useDoc.getState().commit()
    expect(setSpotlight).not.toHaveBeenCalled()
    expect(setCallouts).not.toHaveBeenCalled()
  })
})

describe('a finding the shell was asked to open', () => {
  it('is gone to when Build opens: its shape selected, its plate pinned, and the wish taken back', () => {
    useUI.setState({ factoryView: 'simulate' })
    const wanted = noWayOn()
    useShell.setState({ wantedFinding: wanted })
    useUI.setState({ factoryView: 'build' })
    enterBuild()
    expect(open()).toBe(wanted)
    expect(useUI.getState().selection.nodeIds).toEqual(['n_ci'])
    expect(run().callouts.map((callout) => callout.id)).toEqual([`build:${wanted}`])
    expect(useShell.getState().wantedFinding).toBeNull()
    // No run is made for it.
    expect(run().run).toBeNull()
  })

  it('is gone to while Build is open, through the shell\'s own `openFinding`, which opens the dock', () => {
    enterBuild()
    const wanted = noWayIn()
    openFinding(wanted)
    expect(open()).toBe(wanted)
    expect(useUI.getState().selection.nodeIds).toEqual(['n_staging', 'n_production'])
    expect(useUI.getState().dock.build.open).toBe(true)
    expect(useShell.getState().wantedFinding).toBeNull()
    // Asked again for the one that is open: it stays open.
    openFinding(wanted)
    expect(open()).toBe(wanted)
  })

  it('shows the ideas when the one asked for is an idea', () => {
    load(gapsDoc())
    enterBuild()
    const idea = findings().find((one) => one.level === 'hint' && 'node' in one.at)
    if (!idea) throw new Error('The factory with gaps has no idea')
    expect(useBuild.getState().showIdeas).toBe(false)
    openFinding(idea.id)
    expect(useBuild.getState().showIdeas).toBe(true)
    expect(open()).toBe(idea.id)
  })

  it('takes the wish back, and opens nothing, for a finding the list no longer has', () => {
    enterBuild()
    openFinding('badEndsHere:gone:failed')
    expect(open()).toBeNull()
    expect(useShell.getState().wantedFinding).toBeNull()
    expect(useUI.getState().selection).toEqual({ nodeIds: [], edgeIds: [] })
  })

  it('is left where it is while Build is closed, and gone to when Build is entered', () => {
    enterBuild()
    leaveBuild()
    const wanted = loop()
    useShell.setState({ wantedFinding: wanted })
    expect(open()).toBeNull()
    expect(useShell.getState().wantedFinding).toBe(wanted)
    enterBuild()
    expect(open()).toBe(wanted)
    expect(useShell.getState().wantedFinding).toBeNull()
  })
})
