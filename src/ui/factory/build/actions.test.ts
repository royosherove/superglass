import { OrthographicCamera } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { describeFactory } from '../../../api/factoryText'
import { keyHint } from '../../../commands/context'
import { registerAdvice, useRun } from '../../../factory'
import { adviseFactory, canBeMarked } from '../../../factory/advice'
import type { Finding, Fix } from '../../../factory/advice'
import { ROOT_FACTS, seedNurseryDoc } from '../../../factory/advice/intendedForAll.testkit'
import { gapsDoc, lineToFinishDoc } from '../../../factory/advice/testkit'
import { markedAllSaid } from '../../../factory/words/allIntended'
import { createDocument, createEdge, createNode } from '../../../model/defaults'
import { connectDefaults, createScenario, edgeLookForRole, relookDefaults, resolveEdgeFactory } from '../../../model/factory'
import type { ArchDocument, ID } from '../../../model/types'
import { bridge } from '../../../scene/bridge'
import type { CameraApi } from '../../../scene/bridge'
import { standInStage } from '../../../scene/overlay/testing/fakeStage'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import { withoutWayBack } from '../../lean/lineSays'
import {
  applyFix,
  backToUsual,
  copyFactoryText,
  editRunFields,
  fixOpenFinding,
  leaveOut,
  markAllIntended,
  markIntended,
  nextRoleOfSelection,
  setDoer,
  setRole,
  setStatus,
  showFindings,
  unmarkIntended,
} from './actions'
import { steppedFindings } from './goTo'
import { findings, useBuild } from './store'

/**
 * What a key, a button or a menu of Build does (docs/design/ai-factory-spec.md, 8.5 "How the list behaves", 8.7,
 * 8.8), on "A line to finish": the loop round Coding agent, Pull request, CI pipeline and Reviewer, failed work
 * with no way on at CI pipeline, and no way in to Staging and Production (one row for the two).
 */

/**
 * The one list is the runtime's (5.2): before each test the advice is handed to it as the view's `index.ts` hands
 * it when it loads, once the test's document is on the stage, and taken out again after it. So the list of each
 * test is made from its own drawing: the runtime keeps a list for as long as it says the same.
 */
let stopAdvice = (): void => {}

const doc = (): ArchDocument => useDoc.getState().doc
/** How many undo steps there are. */
const steps = (): number => useDoc.getState().past.length
const said = (): string[] => useUI.getState().toasts.map((toast) => toast.message)
/** The row of the list with that code: ids are the advice's own. */
const finding = (code: string): Finding => {
  const found = findings().find((one) => one.code === code)
  if (!found) throw new Error(`The list has no row ${code}`)
  return found
}
const closedDocks = { build: { open: false, height: 240 }, story: { open: false, height: 240 }, simulate: { open: false, height: 240 }, observe: { open: false, height: 240 }, bottleneck: { open: false, height: 240 }, movie: { open: false, height: 240 }, phases: { open: false, height: 240 } }

/**
 * Gives Coding agent a diagram inside: Planning hands work to Unit tests, and nothing leads to a Staging that
 * hands on to Production, so the list has a row inside it.
 */
function withInside(): { inner: ID } {
  const inner = useDoc.getState().createSubDiagram('n_agent')
  if (!inner) throw new Error('No diagram inside Coding agent')
  useDoc.getState().enterDiagram('n_agent')
  const layerId = doc().layers[0].id
  const plan = useDoc.getState().addNode({ concept: 'planning', layerId, x: 0, z: 0 })
  const tests = useDoc.getState().addNode({ concept: 'unit-tests', layerId, x: 240, z: 0 })
  const staging = useDoc.getState().addNode({ concept: 'staging', layerId, x: 0, z: 240 })
  const production = useDoc.getState().addNode({ concept: 'production', layerId, x: 240, z: 240 })
  useDoc.getState().addEdge({ source: plan, target: tests })
  useDoc.getState().addEdge({ source: staging, target: production })
  useDoc.getState().exitDiagram()
  return { inner }
}

beforeEach(() => {
  useUI.setState({
    appMode: 'factory',
    factoryView: 'build',
    selection: { nodeIds: [], edgeIds: [] },
    scenarioId: null,
    showUI: true,
    buildOnly: false,
    sidePanel: 'design',
    panels: { layers: true, inspector: true },
    dock: closedDocks,
    toasts: [],
  })
  useDoc.getState().setDocument(lineToFinishDoc())
  stopAdvice = registerAdvice(adviseFactory)
  useBuild.setState({ showIdeas: false, openFinding: null, lastEdge: null })
})

afterEach(() => {
  stopAdvice()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('applying a fix', () => {
  it('changes the drawing in one undo step, selects what it made, says so and closes the finding', async () => {
    const noWayIn = finding('unreached')
    useBuild.getState().setOpenFinding(noWayIn.id)
    const before = doc()
    const past = steps()
    const fix = noWayIn.fixes[0]
    await applyFix(noWayIn, fix)

    // A hand-off to Staging, from where work ends.
    const drawn = Object.keys(doc().edges).filter((id) => !before.edges[id])
    expect(drawn).toHaveLength(1)
    expect(doc().edges[drawn[0]].target.nodeId).toBe('n_staging')
    expect(steps()).toBe(past + 1)
    expect(useUI.getState().selection).toEqual({ nodeIds: [], edgeIds: drawn })
    expect(said()).toEqual([fix.say])
    expect(useBuild.getState().openFinding).toBeNull()
    expect(findings().some((one) => one.id === noWayIn.id)).toBe(false)

    useDoc.getState().undo()
    expect(doc().nodes).toEqual(before.nodes)
    expect(doc().edges).toEqual(before.edges)
    expect(findings().some((one) => one.id === noWayIn.id)).toBe(true)
  })

  it('the first fix of the loop sets the laps at Coding agent, in one undo step', async () => {
    const loop = finding('loopWithoutLimit')
    expect(loop.fixes[0].label).toBe('Give up after 3 laps at Coding agent')
    const past = steps()
    await applyFix(loop, loop.fixes[0])
    expect(doc().nodes.n_agent.factory?.laps).toBe(3)
    expect(steps()).toBe(past + 1)
    expect(findings().some((one) => one.code === 'loopWithoutLimit')).toBe(false)
    useDoc.getState().undo()
    expect(doc().nodes.n_agent.factory).toBeUndefined()
  })

  it('is done before it returns when the finding is in the diagram on the stage', () => {
    const noWayIn = finding('unreached')
    const past = steps()
    void applyFix(noWayIn, noWayIn.fixes[0])
    expect(steps()).toBe(past + 1)
  })

  it('selects the shapes a fix made and not its connectors, so that the floating toolbar offers what a new shape does in a run', async () => {
    const both: Fix = {
      id: 'both',
      label: 'Both',
      say: 'Made a shape and a connector.',
      apply: (draft) => {
        draft.nodes.added = { ...draft.nodes.n_ci, id: 'added', position: { x: 0, z: 480 } }
        draft.edges.fresh = createEdge({ id: 'fresh', source: 'n_ci', target: 'added' })
        return { nodes: ['added'], edges: ['fresh'] }
      },
    }
    await applyFix(finding('badEndsHere'), both)
    expect(useUI.getState().selection).toEqual({ nodeIds: ['added'], edgeIds: [] })
  })

  it('selects the connectors of a fix that makes no shape', async () => {
    const drawn: Fix = {
      id: 'draw',
      label: 'Draw',
      say: 'Drew a connector.',
      apply: (draft) => {
        draft.edges.fresh = createEdge({ id: 'fresh', source: 'n_main', target: 'n_staging' })
        return { nodes: [], edges: ['fresh', 'gone'] }
      },
    }
    useUI.getState().select({ nodeIds: ['n_ci'] })
    await applyFix(finding('badEndsHere'), drawn)
    expect(useUI.getState().selection).toEqual({ nodeIds: [], edgeIds: ['fresh'] })
  })

  it('selects nothing of what it made on a layer the person hid: the fix works there, and is said', async () => {
    // Two layers: Unit tests and Evals on Delivery, which is hidden; Coding agent and RAG DB on Agents.
    useDoc.getState().setDocument(gapsDoc())
    useDoc.getState().updateLayer('delivery', { visible: false })
    const noWayOn = finding('badEndsHere')
    useBuild.getState().setOpenFinding(noWayOn.id)
    const before = doc()
    const past = steps()
    await applyFix(noWayOn, noWayOn.fixes[0])
    // Hand-offs for failed work, from Unit tests and Evals on the hidden layer back to Coding agent.
    const drawn = Object.keys(doc().edges).filter((id) => !before.edges[id])
    expect(drawn.length).toBeGreaterThan(0)
    expect(steps()).toBe(past + 1)
    expect(useUI.getState().selection).toEqual({ nodeIds: [], edgeIds: [] })
    expect(said()).toEqual([noWayOn.fixes[0].say])
    expect(useBuild.getState().openFinding).toBeNull()

    // A shape it made on the hidden layer is not selected either; a connector between shapes that show is.
    const mixed: Fix = {
      id: 'mixed',
      label: 'Mixed',
      say: 'Made a shape and two connectors.',
      apply: (draft) => {
        draft.nodes.hiddenOne = { ...draft.nodes.unit, id: 'hiddenOne' }
        draft.edges.seen = createEdge({ id: 'seen', source: 'rag', target: 'coder' })
        draft.edges.unseen = createEdge({ id: 'unseen', source: 'coder', target: 'hiddenOne' })
        return { nodes: ['hiddenOne'], edges: ['seen', 'unseen'] }
      },
    }
    await applyFix(findings()[0], mixed)
    expect(useUI.getState().selection).toEqual({ nodeIds: [], edgeIds: ['seen'] })
  })

  it('leaves "the connector made last" the one the person drew: the next role after a fix changes none the fix made', async () => {
    // With none drawn: the hand-off to Staging is the fix's, and "the next role" has nothing to change.
    const noWayIn = finding('unreached')
    await applyFix(noWayIn, noWayIn.fixes[0])
    expect(useBuild.getState().lastEdge).toBeNull()
    useUI.getState().clearSelection()
    const fixed = doc()
    nextRoleOfSelection()
    expect(doc()).toBe(fixed)
    expect(useUI.getState().selection.edgeIds).toEqual([])

    // With one drawn before: it is still the one, also after a fix that makes a single connector beside a shape.
    useDoc.getState().apply((draft) => {
      draft.edges.drawn = createEdge({ id: 'drawn', source: 'n_bedrock', target: 'n_computers' })
    })
    expect(useBuild.getState().lastEdge).toBe('drawn')
    const one: Fix = {
      id: 'one',
      label: 'One',
      say: 'Made a shape and a connector.',
      apply: (draft) => {
        draft.nodes.added = { ...draft.nodes.n_bedrock, id: 'added' }
        draft.edges.fixed = createEdge({ id: 'fixed', source: 'added', target: 'n_bedrock' })
        return { nodes: ['added'], edges: ['fixed'] }
      },
    }
    await applyFix(finding('badEndsHere'), one)
    expect(useUI.getState().selection).toEqual({ nodeIds: ['added'], edgeIds: [] })
    expect(useBuild.getState().lastEdge).toBe('drawn')
    // And none when the fix took the drawn one away.
    await applyFix(finding('badEndsHere'), {
      id: 'takes',
      label: 'Takes',
      say: 'Drew another connector.',
      apply: (draft) => {
        delete draft.edges.drawn
        draft.edges.other = createEdge({ id: 'other', source: 'n_bedrock', target: 'n_production' })
        return { nodes: [], edges: ['other'] }
      },
    })
    expect(useBuild.getState().lastEdge).toBeNull()
  })

  it('brings a shape that arrived out of view into view with what the finding was about, and leaves the camera alone otherwise', async () => {
    // The stage is 1000 by 1000 pixels and shows 2000 by 2000 of the drawing round its middle, from straight above.
    const eye = new OrthographicCamera(-1000, 1000, 1000, -1000, 1, 5000)
    eye.position.set(0, 1000, 0)
    eye.up.set(0, 0, -1)
    eye.lookAt(0, 0, 0)
    eye.updateMatrixWorld()
    eye.updateProjectionMatrix()
    const stage = { left: 0, top: 0, right: 1000, bottom: 1000, width: 1000, height: 1000 }
    standInStage({ camera: eye, gl: { domElement: { getBoundingClientRect: () => stage } } })
    const fit = vi.fn<CameraApi['fit']>()
    bridge.camera = { fit, zoomBy: vi.fn(), setPose: vi.fn(() => Promise.resolve()), getZoomPercent: () => 100, getPose: () => ({ position: [0, 0, 0], target: [0, 0, 0], zoom: 1 }) } as unknown as CameraApi
    const adds = (id: string, z: number): Fix => ({
      id,
      label: 'Add',
      say: 'Added a shape.',
      apply: (draft) => {
        draft.nodes[id] = { ...draft.nodes.n_ci, id, position: { x: 0, z } }
        return { nodes: [id], edges: [] }
      },
    })
    try {
      // South of everything the stage shows: framed together with Staging and Production, which the finding is about.
      await applyFix(finding('unreached'), adds('far', 1800))
      expect(useUI.getState().selection.nodeIds).toEqual(['far'])
      expect(fit).toHaveBeenCalledTimes(1)
      expect(fit).toHaveBeenLastCalledWith(['n_staging', 'n_production', 'far'], { padding: 0.2, animate: false })
      // On the stage as it stands, clear of its foot: the camera is the person's.
      await applyFix(finding('unreached'), adds('near', 600))
      expect(useUI.getState().selection.nodeIds).toEqual(['near'])
      expect(fit).toHaveBeenCalledTimes(1)
      // On the stage, and under the playback bar and the toast at its foot (60 pixels from the lower edge): framed.
      await applyFix(finding('unreached'), adds('under', 880))
      expect(useUI.getState().selection.nodeIds).toEqual(['under'])
      expect(fit).toHaveBeenCalledTimes(2)
      expect(fit).toHaveBeenLastCalledWith(['n_staging', 'n_production', 'under'], { padding: 0.2, animate: false })
    } finally {
      bridge.store = null
      bridge.camera = null
    }
  })

  it('says nothing, and leaves the finding open, for a fix that changes nothing and makes nothing', async () => {
    const noWayOn = finding('badEndsHere')
    useUI.getState().select({ nodeIds: ['n_ci'] })
    useBuild.getState().setOpenFinding(noWayOn.id)
    await applyFix(noWayOn, { id: 'idle', label: 'Idle', say: 'Did something.', apply: () => ({ nodes: [], edges: [] }) })
    expect(useUI.getState().selection).toEqual({ nodeIds: ['n_ci'], edgeIds: [] })
    expect(said()).toEqual([])
    expect(useBuild.getState().openFinding).toBe(noWayOn.id)
  })

  it('selects what a fix points at, and says so, also when it changes nothing in the document', async () => {
    await applyFix(finding('badEndsHere'), { id: 'point', label: 'Point', say: 'Here it is.', apply: () => ({ nodes: ['n_reviewer'], edges: [] }) })
    expect(useUI.getState().selection).toEqual({ nodeIds: ['n_reviewer'], edgeIds: [] })
    expect(said()).toEqual(['Here it is.'])
  })

  it('applies the first choice of a fix that is a menu', async () => {
    const first: Fix = { id: 'a', label: 'A', say: 'Did A.', apply: vi.fn((draft: ArchDocument) => ((draft.nodes.n_ci.label = 'A'), { nodes: ['n_ci'], edges: [] })) }
    const second: Fix = { id: 'b', label: 'B', say: 'Did B.', apply: vi.fn(() => ({ nodes: [], edges: [] })) }
    const menu: Fix = { id: 'menu', label: 'Choose', say: '', choices: [first, second], apply: vi.fn(() => ({ nodes: [], edges: [] })) }
    await applyFix(finding('badEndsHere'), menu)
    expect(first.apply).toHaveBeenCalledTimes(1)
    expect(second.apply).not.toHaveBeenCalled()
    expect(menu.apply).not.toHaveBeenCalled()
    expect(doc().nodes.n_ci.label).toBe('A')
    expect(useUI.getState().selection).toEqual({ nodeIds: ['n_ci'], edgeIds: [] })
    expect(said()).toEqual(['Did A.'])
  })

  it('goes to the step in Story for a fix that is a place to go, and changes nothing', async () => {
    const scenarioId = useDoc.getState().addScenario(
      createScenario({
        name: 'Told',
        steps: [
          { id: 's1', hops: [{ edge: 'e_new_ticket_to_agent' }], say: '' },
          { id: 's2', hops: [{ edge: 'gone' }], say: '' },
        ],
      }),
    )
    useUI.getState().setScenario(scenarioId)
    const step = findings().find((one) => 'scenario' in one.at && one.at.step === 's2')
    if (!step) throw new Error('The advice says nothing about the step')
    const open = step.fixes.find((fix) => fix.go)
    if (!open) throw new Error('No fix that goes to the step')
    const apply = vi.spyOn(open, 'apply')
    const seekBeat = vi.spyOn(useRun.getState(), 'seekBeat').mockImplementation(() => {})
    useUI.getState().setScenario(null)
    const before = doc()

    await applyFix(step, open)
    expect(useUI.getState().factoryView).toBe('story')
    expect(useUI.getState().scenarioId).toBe(scenarioId)
    expect(seekBeat).toHaveBeenCalledWith(1)
    expect(apply).not.toHaveBeenCalled()
    expect(doc()).toBe(before)
  })

  it('opens the diagram inside a shape for a fix that leads there', async () => {
    const { inner } = withInside()
    const apply = vi.fn(() => ({ nodes: [], edges: [] }))
    await applyFix(finding('badEndsHere'), { id: 'open', label: 'Open it', say: '', go: { inside: { node: 'n_agent' } }, apply })
    expect(doc().openDiagramId).toBe(inner)
    expect(apply).not.toHaveBeenCalled()
  })

  it('opens the diagram a finding is in before it changes it there', async () => {
    const { inner } = withInside()
    const inside = findings().find((one) => 'node' in one.at && one.at.diagram === inner)
    if (!inside) throw new Error('The advice says nothing inside Coding agent')
    const past = steps()
    const main = doc()
    expect(main.openDiagramId ?? null).toBeNull()

    await applyFix(inside, inside.fixes[0])
    expect(doc().openDiagramId).toBe(inner)
    // The change is in the diagram inside: the main one is as it was, and one undo step takes the change back.
    expect(doc().trail?.[0].nodes).toEqual(main.nodes)
    expect(doc().trail?.[0].edges).toEqual(main.edges)
    expect(steps()).toBe(past + 1)
    expect(findings().some((one) => one.id === inside.id)).toBe(false)
    expect(said()).toEqual([inside.fixes[0].say])
    useDoc.getState().undo()
    expect(findings().some((one) => one.id === inside.id)).toBe(true)
  })

  it('says so and changes nothing when a fix fails', async () => {
    const before = doc()
    const broken: Fix = {
      id: 'broken',
      label: 'Broken',
      say: 'Never said.',
      apply: (draft) => {
        delete draft.nodes.n_ci
        throw new Error('not built yet')
      },
    }
    const complaints = vi.spyOn(console, 'error').mockImplementation(() => {})
    await expect(applyFix(finding('badEndsHere'), broken)).resolves.toBeUndefined()
    expect(doc()).toBe(before)
    expect(said()).toEqual(['That fix did not work: nothing was changed.'])
    expect(complaints).toHaveBeenCalledTimes(1)
  })
})

describe('"Fix it"', () => {
  it('opens the first finding when none is open, and applies its first fix on the second press', () => {
    const before = doc()
    const past = steps()
    const loop = finding('loopWithoutLimit')
    fixOpenFinding()
    expect(useBuild.getState().openFinding).toBe(loop.id)
    expect(useUI.getState().selection.nodeIds).toEqual(['n_agent'])
    expect(doc()).toBe(before)

    fixOpenFinding()
    expect(doc().nodes.n_agent.factory?.laps).toBe(3)
    expect(steps()).toBe(past + 1)
    expect(said()).toEqual([loop.fixes[0].say])
    expect(useBuild.getState().openFinding).toBeNull()
    useDoc.getState().undo()
    expect(doc().nodes).toEqual(before.nodes)
    expect(doc().edges).toEqual(before.edges)
  })

  it('a second press straight after the first, and the next row straight after that: the list is read as it is now', () => {
    fixOpenFinding()
    fixOpenFinding()
    // The loop is fixed; the row that is first now is opened by the next press, and fixed by the one after.
    const next = findings().find((one) => one.level !== 'hint')
    if (!next) throw new Error('Nothing is left to fix after the first fix')
    expect(next.code).not.toBe('loopWithoutLimit')
    fixOpenFinding()
    expect(useBuild.getState().openFinding).toBe(next.id)
    const past = steps()
    fixOpenFinding()
    expect(steps()).toBe(past + 1)
    expect(findings().some((one) => one.id === next.id)).toBe(false)
  })

  it('starts with an idea only while ideas are shown', () => {
    // On the factory with gaps, with its one row worth fixing marked as intended: nothing is left but ideas.
    useDoc.getState().setDocument(gapsDoc())
    for (const ref of finding('badEndsHere').all) {
      if ('node' in ref) useDoc.getState().updateNode(ref.node, { factory: { facts: { 'intended.badEndsHere': 'yes' } } })
    }
    expect(findings().length).toBeGreaterThan(0)
    expect(findings().every((one) => one.level === 'hint')).toBe(true)
    fixOpenFinding()
    expect(useBuild.getState().openFinding).toBeNull()
    useBuild.getState().setShowIdeas(true)
    fixOpenFinding()
    expect(useBuild.getState().openFinding).toBe(findings()[0].id)
  })
})

describe('"That is intended"', () => {
  it('marks the finding as intended on its shape, in one undo step, and the list leaves it out', () => {
    const past = steps()
    markIntended(finding('badEndsHere'))
    expect(doc().nodes.n_ci.factory?.facts).toEqual({ 'intended.badEndsHere': 'yes' })
    expect(steps()).toBe(past + 1)
    expect(findings().some((one) => one.code === 'badEndsHere')).toBe(false)
  })

  it('does nothing for a finding that cannot be intended', () => {
    const before = doc()
    markIntended({ ...finding('badEndsHere'), fixes: [], intendedAt: null })
    expect(doc()).toBe(before)
  })

  it('is taken off again, the other facts kept, and the list says it again', () => {
    useDoc.getState().updateNode('n_ci', { factory: { workers: 2, facts: { status: 'built' } } })
    markIntended(finding('badEndsHere'))
    expect(doc().nodes.n_ci.factory?.facts).toEqual({ status: 'built', 'intended.badEndsHere': 'yes' })
    const past = steps()
    unmarkIntended({ node: 'n_ci' }, 'badEndsHere')
    expect(doc().nodes.n_ci.factory).toEqual({ workers: 2, facts: { status: 'built' } })
    expect(steps()).toBe(past + 1)
    expect(findings().some((one) => one.code === 'badEndsHere')).toBe(true)
  })

  it('is written beside the facts the shape has now, not the ones it had when the list was made', () => {
    // CI pipeline is marked as built, and renamed: the list is made anew while the fact is there.
    setStatus(['n_ci'], 'built')
    useDoc.getState().updateNode('n_ci', { label: 'Checks' })
    // The person takes "Built" off again. Every sentence reads as before, and the runtime may keep the list it
    // had (it keeps one for as long as it reads the same): the fix must not write back what the shape had then.
    setStatus(['n_ci'], null)
    expect(doc().nodes.n_ci.factory).toBeUndefined()
    markIntended(finding('badEndsHere'))
    expect(doc().nodes.n_ci.factory).toEqual({ facts: { 'intended.badEndsHere': 'yes' } })
    // And a fact written since the list was made is kept beside the mark.
    useDoc.getState().undo()
    setStatus(['n_ci'], 'planned')
    markIntended(finding('badEndsHere'))
    expect(doc().nodes.n_ci.factory).toEqual({ facts: { status: 'planned', 'intended.badEndsHere': 'yes' } })
  })

  it('leaves nothing stored behind when the mark was all there was', () => {
    markIntended(finding('badEndsHere'))
    unmarkIntended({ node: 'n_ci' }, 'badEndsHere')
    expect(doc().nodes.n_ci.factory).toBeUndefined()
    // Taking off a mark that is not there changes nothing.
    const before = doc()
    unmarkIntended({ node: 'n_ci' }, 'badEndsHere')
    unmarkIntended({ node: 'nobody' }, 'badEndsHere')
    expect(doc()).toBe(before)
  })

  it('is taken off a shape of a diagram that is not on the stage', async () => {
    const { inner } = withInside()
    const inside = findings().find((one) => 'node' in one.at && one.at.diagram === inner)
    if (!inside || !inside.intendedAt) throw new Error('The advice says nothing inside Coding agent that can be intended')
    markIntended(inside)
    await vi.waitFor(() => expect(findings().some((one) => one.id === inside.id)).toBe(false))
    await vi.waitFor(() => expect(doc().openDiagramId).toBe(inner))
    useDoc.getState().exitDiagram()
    expect(findings().some((one) => one.id === inside.id)).toBe(false)
    unmarkIntended(inside.intendedAt, inside.code)
    expect(doc().openDiagramId ?? null).toBeNull()
    expect(findings().some((one) => one.id === inside.id)).toBe(true)
  })
})

describe('"Mark all findings as intended"', () => {
  /** The ids of the rows that the list shows. */
  const shown = (): string[] => steppedFindings().map((one) => one.id)
  const mark = (code: string): Record<string, string> => ({ [`intended.${code}`]: 'yes' })
  /** The rows that the list shows and a press cannot mark. */
  const stays = (): string[] => steppedFindings().filter((one) => !canBeMarked(one)).map((one) => one.id)

  beforeEach(() => {
    useDoc.getState().setDocument(seedNurseryDoc())
  })

  it('marks every listed row that can be marked, on the stage and inside a shape, in one undo step', () => {
    const rows = steppedFindings()
    expect(rows.some((one) => canBeMarked(one) && one.intendedAt?.diagram === 'potting')).toBe(true)
    expect(rows.some((one) => canBeMarked(one) && one.intendedAt?.diagram === undefined)).toBe(true)
    const left = stays()
    expect(left.length).toBeGreaterThan(0)
    useUI.getState().select({ nodeIds: ['roots'] })
    const past = steps()

    markAllIntended()
    expect(steps()).toBe(past + 1)
    expect(shown()).toEqual(left)
    expect(doc().nodes.roots.factory?.facts).toEqual({ ...ROOT_FACTS, ...mark('badEndsHere') })
    expect(doc().diagrams?.potting.nodes.frame.factory?.facts).toEqual(mark('unreached'))
    // No diagram is opened and nothing else is selected.
    expect(doc().openDiagramId ?? null).toBeNull()
    expect(useUI.getState().selection).toEqual({ nodeIds: ['roots'], edgeIds: [] })
  })

  it('is taken back whole by one Undo, and Redo marks every row again', () => {
    const before = doc()
    const listed = shown()
    markAllIntended()
    const after = shown()
    useDoc.getState().undo()
    expect(doc().nodes).toEqual(before.nodes)
    expect(doc().diagrams).toEqual(before.diagrams)
    expect(shown()).toEqual(listed)
    useDoc.getState().redo()
    expect(shown()).toEqual(after)
    expect(doc().nodes.potter.factory?.facts).toEqual(mark('badEndsHere'))
  })

  it('marks no idea while ideas are not shown, and marks them while they are', () => {
    const ideas = findings().filter((one) => one.level === 'hint').map((one) => one.id)
    expect(ideas.length).toBeGreaterThan(0)
    markAllIntended()
    expect(findings().filter((one) => one.level === 'hint').map((one) => one.id)).toEqual(ideas)
    useBuild.getState().setShowIdeas(true)
    markAllIntended()
    expect(findings().some((one) => one.level === 'hint')).toBe(false)
    expect(doc().nodes.gauge.factory?.facts).toEqual(mark('unreached'))
  })

  it('says once how many rows were marked and how many are still listed, with the way back', () => {
    useBuild.getState().setShowIdeas(true)
    const can = steppedFindings().filter(canBeMarked).length
    const left = stays().length
    expect(can).toBeGreaterThan(1)
    markAllIntended()
    expect(said()).toEqual([markedAllSaid(can, left, keyHint('edit.undo'))])
  })

  it('says only how many were marked where no row is still listed', () => {
    useDoc.getState().setDocument(lineToFinishDoc())
    const can = steppedFindings().length
    markAllIntended()
    expect(shown()).toEqual([])
    expect(said()).toEqual([markedAllSaid(can, 0, keyHint('edit.undo'))])
  })

  it('does and says nothing at a second press', () => {
    markAllIntended()
    const after = doc()
    const past = steps()
    useUI.setState({ toasts: [] })
    markAllIntended()
    expect(doc()).toBe(after)
    expect(steps()).toBe(past)
    expect(said()).toEqual([])
  })

  it('closes the open finding where its row went, and keeps open one that stays', () => {
    const gone = steppedFindings().find(canBeMarked)!
    const [kept] = stays()
    useBuild.getState().setOpenFinding(gone.id)
    markAllIntended()
    expect(useBuild.getState().openFinding).toBeNull()

    useDoc.getState().undo()
    useBuild.getState().setOpenFinding(kept)
    markAllIntended()
    expect(useBuild.getState().openFinding).toBe(kept)
  })

  it('marks the rows of the other diagrams too with the diagram inside a shape on the stage, and stays there', () => {
    useDoc.getState().enterDiagram('potter')
    expect(doc().openDiagramId).toBe('potting')
    const left = stays()
    const past = steps()
    markAllIntended()
    expect(doc().openDiagramId).toBe('potting')
    expect(steps()).toBe(past + 1)
    expect(shown()).toEqual(left)
    expect(doc().nodes.frame.factory?.facts).toEqual(mark('unreached'))
    useDoc.getState().exitDiagram()
    expect(doc().nodes.roots.factory?.facts).toEqual({ ...ROOT_FACTS, ...mark('badEndsHere') })
  })

  it('marks nothing where the document does not take the change, and says that nothing was changed', () => {
    const before = doc()
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.spyOn(useDoc.getState(), 'apply').mockImplementation(() => {
      throw new Error('not taken')
    })
    markAllIntended()
    expect(doc()).toBe(before)
    expect(said()).toEqual(['That fix did not work: nothing was changed.'])
  })

  it('writes on a shape of a locked layer, as the mark of one finding does', () => {
    const locked = seedNurseryDoc()
    locked.layers[0].locked = true
    useDoc.getState().setDocument(locked)
    markIntended(finding('badEndsHere'))
    expect(doc().nodes.potter.factory?.facts).toEqual(mark('badEndsHere'))
    markAllIntended()
    expect(doc().nodes.roots.factory?.facts).toEqual({ ...ROOT_FACTS, ...mark('badEndsHere') })
  })

  it('is said beside the Undo of the simple interface without its last sentence, in 80 letters at the most', () => {
    // The key of Undo on a Mac, by its number: the sign of the Command key and Z.
    const key = '\u2318Z'
    const beside = withoutWayBack(markedAllSaid(9999, 9999, ` (${key})`), key)
    expect(beside).toBe('Marked 9,999 findings as intended. 9,999 are still listed.')
    expect(beside.length).toBeLessThanOrEqual(80)
  })
})

describe('what a connector is', () => {
  it('makes connectors a call in one undo step, with the look of a call', () => {
    const past = steps()
    setRole(['e_pull_request_to_ci', 'e_new_ticket_to_agent', 'gone'], 'call')
    expect(doc().edges.e_pull_request_to_ci.factory?.role).toBe('call')
    expect(doc().edges.e_new_ticket_to_agent.factory?.role).toBe('call')
    expect(doc().edges.e_pull_request_to_ci.style).toMatchObject(edgeLookForRole('call'))
    expect(steps()).toBe(past + 1)
    useDoc.getState().undo()
    expect(doc().edges.e_pull_request_to_ci.factory?.role).toBe('flow')
    expect(doc().edges.e_new_ticket_to_agent.factory?.role).toBe('flow')
  })

  it('is no undo step for a connector that has that role stored already, and stores the role of one that only read as it', () => {
    const before = doc()
    const past = steps()
    // What `build.role.flow` runs when its ticked entry is chosen again.
    setRole(['e_pull_request_to_ci'], 'flow')
    setRole([], 'call')
    setRole(['gone'], 'call')
    expect(doc()).toBe(before)
    expect(steps()).toBe(past)

    // Of two, only the one that changes is written, in one step.
    setRole(['e_pull_request_to_ci', 'e_new_ticket_to_agent'], 'call')
    const half = steps()
    setRole(['e_pull_request_to_ci', 'e_new_ticket_to_agent', 'e_agent_to_pull_request'], 'call')
    expect(steps()).toBe(half + 1)
    expect(doc().edges.e_agent_to_pull_request.factory?.role).toBe('call')

    // A connector from before roles were stored follows the drawing; choosing what it reads as stores it.
    useDoc.getState().updateEdge('e_staging_to_production', { factory: { role: undefined } })
    expect(doc().edges.e_staging_to_production.factory?.role).toBeUndefined()
    const reads = resolveEdgeFactory(doc(), doc().edges.e_staging_to_production).role
    const stored = steps()
    setRole(['e_staging_to_production'], reads)
    expect(doc().edges.e_staging_to_production.factory?.role).toBe(reads)
    expect(steps()).toBe(stored + 1)
  })

  it('"the next" goes round hand-off, call, use and relation on the selected connectors, and says nothing', () => {
    useUI.getState().select({ edgeIds: ['e_pull_request_to_ci', 'e_new_ticket_to_agent'] })
    const seen: Array<string | undefined> = []
    for (let press = 0; press < 4; press++) {
      nextRoleOfSelection()
      seen.push(doc().edges.e_pull_request_to_ci.factory?.role)
      expect(doc().edges.e_new_ticket_to_agent.factory?.role).toBe(seen[press])
    }
    expect(seen).toEqual(['call', 'uses', 'link', 'flow'])
    expect(steps()).toBe(4)
    expect(said()).toEqual([])
  })

  it('"the next" with no connector selected selects the one made last and changes it', () => {
    useDoc.getState().apply((draft) => {
      draft.edges.fresh = createEdge({ id: 'fresh', source: 'n_bedrock', target: 'n_computers' })
    })
    expect(useBuild.getState().lastEdge).toBe('fresh')
    useUI.getState().select({ nodeIds: ['n_computers'] })
    const before = doc().edges.fresh.factory?.role
    nextRoleOfSelection()
    expect(useUI.getState().selection).toEqual({ nodeIds: [], edgeIds: ['fresh'] })
    expect(doc().edges.fresh.factory?.role).toBeDefined()
    expect(doc().edges.fresh.factory?.role).not.toBe(before)
  })

  it('"the next" does nothing with no connector selected and none made', () => {
    const before = doc()
    nextRoleOfSelection()
    expect(doc()).toBe(before)
    expect(useUI.getState().selection).toEqual({ nodeIds: [], edgeIds: [] })
  })

  /**
   * A line drawn left to right as the app draws it, each connector with the look it is made with and the looks
   * of the others following (`connectDefaults`, `relookDefaults`): a ticket to an agent ('a'), the agent to a
   * reviewer ('b'), the reviewer to a merge ('c'). All three are hand-offs: the reviewer hands the work on.
   */
  function lineLeftToRight(): ArchDocument {
    const first = createDocument()
    const layerId = first.layers[0].id
    const concepts = { ticket: 'new-ticket', agent: 'ephemeral-agent', reviewer: 'reviewer', merge: 'deploy' }
    Object.entries(concepts).forEach(([id, concept], column) => {
      first.nodes[id] = createNode({ id, layerId, concept, x: column * 240, z: 0 })
    })
    let drawn: ArchDocument = first
    for (const [id, source, target] of [['a', 'ticket', 'agent'], ['b', 'agent', 'reviewer'], ['c', 'reviewer', 'merge']]) {
      const edge = createEdge({ id, source, target })
      const after: ArchDocument = { ...drawn, edges: { ...drawn.edges, [id]: edge } }
      after.edges[id] = { ...edge, ...connectDefaults(after, edge) }
      for (const [other, look] of Object.entries(relookDefaults(drawn, after))) after.edges[other] = { ...after.edges[other], ...look }
      drawn = after
    }
    return drawn
  }
  /** What a connector reads as, and the look it has: "call solid 1.75 arrow". */
  const reads = (id: ID): string => {
    const { style } = doc().edges[id]
    return `${resolveEdgeFactory(doc(), doc().edges[id]).role} ${style.dash} ${style.width} ${style.arrowEnd}`
  }

  it('gives the other connectors that read otherwise after it the look of what they are now, in the same undo step', () => {
    useDoc.getState().setDocument(lineLeftToRight())
    const before = doc()
    expect(['a', 'b', 'c'].map(reads)).toEqual(['flow solid 2.5 arrow', 'flow solid 2.5 arrow', 'flow solid 2.5 arrow'])
    const past = steps()

    // "This is: a relation" on the reviewer's connector to the merge: the reviewer hands no work on any more,
    // so the agent asks the reviewer. Its connector is a call now, and is drawn as one: thin.
    setRole(['c'], 'link')
    expect(['a', 'b', 'c'].map(reads)).toEqual(['flow solid 2.5 arrow', 'call solid 1.75 arrow', 'link dotted 2.5 none'])
    // Nothing is stored on the connector that was not chosen: it goes on following the drawing.
    expect(doc().edges.b.factory).toBeUndefined()
    expect(steps()).toBe(past + 1)

    // One undo takes both back; and said a hand-off after all, both look as hand-offs again.
    useDoc.getState().undo()
    expect(doc().edges).toEqual(before.edges)
    useDoc.getState().redo()
    setRole(['c'], 'flow')
    expect(['a', 'b', 'c'].map(reads)).toEqual(['flow solid 2.5 arrow', 'flow solid 2.5 arrow', 'flow solid 2.5 arrow'])
    expect(steps()).toBe(past + 2)
  })

  it('leaves another connector’s look alone when a person gave it one, and when it reads as it did', () => {
    const drawn = lineLeftToRight()
    const own = { ...drawn.edges.b.style, width: 4 }
    useDoc.getState().setDocument({ ...drawn, edges: { ...drawn.edges, b: { ...drawn.edges.b, style: own } } })
    setRole(['c'], 'link')
    // It reads as a call now, and keeps the width the person gave it.
    expect(resolveEdgeFactory(doc(), doc().edges.b).role).toBe('call')
    expect(doc().edges.b.style).toEqual(own)
    // The ticket's connector reads as it did: the very same connector, untouched.
    expect(doc().edges.a).toBe(drawn.edges.a)
  })

  it('the command for the usual numbers leads all of them back: the connectors look as they did before anything was said', () => {
    useDoc.getState().setDocument(lineLeftToRight())
    const before = doc()
    setRole(['c'], 'link')
    const past = steps()
    backToUsual([], ['c'])
    expect(['a', 'b', 'c'].map(reads)).toEqual(['flow solid 2.5 arrow', 'flow solid 2.5 arrow', 'flow solid 2.5 arrow'])
    for (const id of ['a', 'b', 'c']) expect(doc().edges[id].style, id).toEqual(before.edges[id].style)
    expect(doc().edges.c.factory?.role).toBeUndefined()
    expect(steps()).toBe(past + 1)
    useDoc.getState().undo()
    expect(['b', 'c'].map(reads)).toEqual(['call solid 1.75 arrow', 'link dotted 2.5 none'])
  })
})

describe('what a shape is in a run', () => {
  it('says who does the work, one undo step for all', () => {
    const past = steps()
    // CI pipeline is worked by code and Coding agent by an agent: both are given to a person.
    setDoer(['n_ci', 'n_agent', 'gone'], 'person')
    expect(doc().nodes.n_ci.factory?.by).toBe('person')
    expect(doc().nodes.n_agent.factory?.by).toBe('person')
    expect(steps()).toBe(past + 1)
    useDoc.getState().undo()
    expect(doc().nodes.n_ci.factory).toBeUndefined()
    expect(doc().nodes.n_agent.factory).toBeUndefined()
  })

  it('goes back to the usual: everything stored about a run is removed, the facts apart', () => {
    useDoc.getState().updateNode('n_ci', { factory: { workers: 6, takes: 30, outcomes: { passed: 0.5, failed: 0.5 }, facts: { status: 'built' } } })
    useDoc.getState().updateNode('n_reviewer', { factory: { laps: 2 } })
    expect(doc().edges.e_agent_to_llm_gateway.factory).toEqual({ role: 'call', times: 8 })
    const past = steps()
    backToUsual(['n_ci', 'n_reviewer', 'n_production'], ['e_agent_to_llm_gateway', 'gone'])
    expect(doc().nodes.n_ci.factory).toEqual({ facts: { status: 'built' } })
    expect(doc().nodes.n_reviewer.factory).toBeUndefined()
    expect(doc().edges.e_agent_to_llm_gateway.factory).toBeUndefined()
    expect(steps()).toBe(past + 1)
  })

  it('gives a connector whose role was chosen its usual look back with its usual role', () => {
    const look = doc().edges.e_pull_request_to_ci.style
    setRole(['e_pull_request_to_ci'], 'link')
    expect(doc().edges.e_pull_request_to_ci.style).toMatchObject(edgeLookForRole('link'))
    backToUsual([], ['e_pull_request_to_ci'])
    expect(doc().edges.e_pull_request_to_ci.factory).toBeUndefined()
    expect(doc().edges.e_pull_request_to_ci.style).toEqual(look)
  })

  it('leaves shapes out of runs and lets them take part again, one undo step each', () => {
    const past = steps()
    leaveOut(['n_staging', 'n_production'], true)
    expect(doc().nodes.n_staging.factory).toEqual({ role: 'none' })
    expect(doc().nodes.n_production.factory).toEqual({ role: 'none' })
    expect(steps()).toBe(past + 1)
    // Nothing has to get to a shape that takes no part.
    expect(findings().some((one) => one.code === 'unreached' && one.level !== 'hint')).toBe(false)
    leaveOut(['n_staging', 'n_production'], false)
    expect(doc().nodes.n_staging.factory).toBeUndefined()
    expect(steps()).toBe(past + 2)
  })

  it("marks shapes as built, planned or someone else's, and takes the mark off, the other facts kept", () => {
    useDoc.getState().updateNode('n_production', { factory: { facts: { notes: 'The real one' } } })
    const past = steps()
    setStatus(['n_production', 'n_staging'], 'planned')
    expect(doc().nodes.n_production.factory?.facts).toEqual({ notes: 'The real one', status: 'planned' })
    expect(doc().nodes.n_staging.factory?.facts).toEqual({ status: 'planned' })
    expect(steps()).toBe(past + 1)
    setStatus(['n_production', 'n_staging'], 'borrowed')
    expect(doc().nodes.n_staging.factory?.facts).toEqual({ status: 'borrowed' })
    setStatus(['n_production', 'n_staging'], null)
    expect(doc().nodes.n_production.factory?.facts).toEqual({ notes: 'The real one' })
    expect(doc().nodes.n_staging.factory).toBeUndefined()
  })
})

describe('"Copy the factory as text"', () => {
  it('writes what `describeFactory` says of the document to the clipboard, and says so', async () => {
    const written: string[] = []
    vi.stubGlobal('navigator', { clipboard: { writeText: async (text: string) => void written.push(text) } })
    const before = doc()
    await copyFactoryText()
    expect(written).toEqual([describeFactory(doc())])
    expect(said()).toEqual(['Copied the factory as text.'])
    expect(doc()).toBe(before)
  })

  it('says so when the browser does not let the page write, and when it has no clipboard at all', async () => {
    vi.stubGlobal('navigator', { clipboard: { writeText: async () => Promise.reject(new Error('NotAllowedError')) } })
    await copyFactoryText()
    expect(said()).toEqual(['The factory could not be copied: this browser does not let a page write to the clipboard.'])
    vi.stubGlobal('navigator', {})
    await expect(copyFactoryText()).resolves.toBeUndefined()
    expect(useUI.getState().toasts.at(-1)).toMatchObject({ tone: 'error' })
  })
})

/**
 * A place of the stand-in page. `folded`: it is in a section of the panel that is folded, which unfolds at a
 * click on its title, or `'slowly'`, a frame after it. `behind`: it is on the page but not on the screen until
 * the next frame (its tab is behind another, the interface was hidden).
 */
interface Place {
  own?: boolean
  folded?: boolean | 'slowly'
  behind?: boolean
  controls: string[]
}

/**
 * A stand-in for the page: the places that can be found, in the order of the page, and what took the keyboard.
 * As on the real page, a control in a folded section takes no keyboard, `document.activeElement` is the
 * control that has it, and a control knows the place it stands in and lets the keyboard go. `clicks` counts the
 * titles of folded sections that were clicked.
 */
function page(places: Record<string, Place[]>): { focused: string[]; clicks: () => number } {
  const focused: string[] = []
  const unfolding: Array<() => void> = []
  let clicks = 0
  let frames = 0
  const stand: { activeElement: object | null; querySelectorAll: (selector: string) => object[] } = { activeElement: null, querySelectorAll: () => [] }
  const sections = new Map<Place, { folded: boolean; rows: object }>()
  const sectionOf = (place: Place): { folded: boolean; rows: object } => {
    let section = sections.get(place)
    if (section) return section
    const made = { folded: !!place.folded, rows: {} }
    const title = {
      click: () => {
        clicks++
        const open = (): void => void (made.folded = false)
        if (place.folded === 'slowly') unfolding.push(open)
        else open()
      },
    }
    const whole = { querySelector: (selector: string) => (selector === '.k-section__toggle[aria-expanded="false"]' && made.folded ? title : null) }
    made.rows = { closest: (selector: string) => (selector === '.k-section' ? whole : null), parentElement: { closest: () => null } }
    section = made
    sections.set(place, section)
    return section
  }
  const element = (name: string, place: Place, attributes: Record<string, string> = {}): object => {
    const made = {
      hasAttribute: (attribute: string) => attribute in attributes,
      getAttribute: (attribute: string) => attributes[attribute] ?? null,
      matches: () => false,
      closest: (selector: string) => {
        if (selector === '.k-section__body[hidden]') return sectionOf(place).folded ? sectionOf(place).rows : null
        return places[selector]?.includes(place) ? place : null
      },
      blur: () => void (stand.activeElement = null),
      focus: () => {
        if (sectionOf(place).folded || (place.behind && frames === 0)) return
        focused.push(name)
        stand.activeElement = made
      },
      querySelectorAll: (): object[] => [],
    }
    return made
  }
  const found = new Map<Place, object>()
  stand.querySelectorAll = (selector: string) =>
    (places[selector] ?? []).map((place) => {
      let it = found.get(place)
      if (!it) {
        const controls = place.controls.map((name) => element(name, place, name.startsWith('disabled') ? { disabled: '' } : name.startsWith('not in hand') ? { tabindex: '-1' } : {}))
        it = Object.assign(element(selector, place, place.own ? { tabindex: '0' } : {}), { querySelectorAll: () => controls })
        found.set(place, it)
      }
      return it
    })
  vi.stubGlobal('document', stand)
  // The next frame: what was unfolding is unfolded by then.
  vi.stubGlobal('requestAnimationFrame', (frame: () => void) => {
    frames++
    for (const open of unfolding.splice(0)) open()
    frame()
    return 0
  })
  return { focused, clicks: () => clicks }
}

describe('"Edit what it does in a run"', () => {
  it('shows the interface, the Design tab and the properties, and puts the keyboard in the first row of "In a run"', () => {
    // The first place has nothing to type in (a sentence); the rows come after it.
    const { focused } = page({ '.side [data-build-run]': [{ controls: [] }, { controls: ['disabled one', 'workers', 'takes'] }] })
    useUI.setState({ showUI: false, sidePanel: 'agent', panels: { layers: true, inspector: false } })
    useUI.getState().select({ nodeIds: ['n_ci'] })
    editRunFields()
    const ui = useUI.getState()
    expect(ui.showUI).toBe(true)
    expect(ui.sidePanel).toBe('design')
    expect(ui.panels.inspector).toBe(true)
    expect(ui.selection.nodeIds).toEqual(['n_ci'])
    expect(focused).toEqual(['workers'])
  })

  it('lands on the option in hand of a group that is walked with the arrows, not on the first one drawn', () => {
    const { focused } = page({ '.side [data-build-run]': [{ controls: ['not in hand: hand-off', 'call', 'not in hand: uses'] }] })
    useUI.getState().select({ edgeIds: ['e_agent_to_llm_gateway'] })
    editRunFields()
    expect(focused).toEqual(['call'])
  })

  it('lands on the first control when none of them is a stop for Tab', () => {
    const { focused } = page({ '.side [data-build-run]': [{ controls: ['not in hand: one', 'not in hand: two'] }] })
    editRunFields()
    expect(focused).toEqual(['not in hand: one'])
  })

  it('clears the selection for the office hours and for the kinds of work, and lands in that row', () => {
    const { focused } = page({ '.side [data-build-row="office"]': [{ controls: ['from'] }], '.side [data-build-row="kinds"]': [{ controls: ['add a kind'] }] })
    useUI.getState().select({ nodeIds: ['n_ci'] })
    editRunFields('office')
    expect(useUI.getState().selection).toEqual({ nodeIds: [], edgeIds: [] })
    editRunFields('kinds')
    expect(focused).toEqual(['from', 'add a kind'])
  })

  it('unfolds "In a run" when it is folded, and lands in it', () => {
    const { focused, clicks } = page({ '.side [data-build-run]': [{ folded: true, controls: ['workers', 'takes'] }] })
    useUI.getState().select({ nodeIds: ['n_ci'] })
    editRunFields()
    expect(clicks()).toBe(1)
    expect(focused).toEqual(['workers'])
  })

  it('waits a frame for a section that unfolds a moment later, and does not land in another place meanwhile', () => {
    const { focused, clicks } = page({ '.side [data-build-run]': [{ folded: 'slowly', controls: ['workers'] }, { controls: ['on another section'] }] })
    editRunFields()
    expect(clicks()).toBe(1)
    expect(focused).toEqual(['workers'])
  })

  it('tries again on the next frame when the place is on the page but cannot take the keyboard yet', () => {
    // The Design tab was behind the Agent tab: its rows are in the page, hidden, until it has come forward.
    const { focused } = page({ '.side [data-build-run]': [{ behind: true, controls: ['done by', 'workers'] }] })
    useUI.setState({ sidePanel: 'agent' })
    useUI.getState().select({ nodeIds: ['n_ci'] })
    editRunFields()
    expect(useUI.getState().sidePanel).toBe('design')
    expect(focused).toEqual(['done by'])
  })

  it('unfolds "Factory" for the office hours and for the kinds of work', () => {
    const { focused, clicks } = page({ '.side [data-build-row="office"]': [{ folded: true, controls: ['from'] }], '.side [data-build-row="kinds"]': [{ folded: true, controls: ['add a kind'] }] })
    editRunFields('office')
    editRunFields('kinds')
    expect(clicks()).toBe(2)
    expect(focused).toEqual(['from', 'add a kind'])
  })

  it('changes nothing in the document, and fails nowhere without a page', () => {
    const before = doc()
    editRunFields()
    editRunFields('office')
    expect(doc()).toBe(before)
  })

  /** The distraction-free build as it leaves the windows: the mode on, the properties closed, a shape selected. */
  function inTheBuildMode(): { focused: string[] } {
    const { focused } = page({ '.side [data-build-run]': [{ controls: ['workers', 'takes'] }] })
    useUI.setState({ buildOnly: true, panels: { layers: false, inspector: false } })
    useUI.getState().select({ nodeIds: ['n_ci'] })
    return { focused }
  }

  it('pressed again in the distraction-free build, with the keyboard still in "In a run", puts the properties away and gives the keyboard back', () => {
    const { focused } = inTheBuildMode()
    editRunFields()
    expect(useUI.getState().panels.inspector).toBe(true)
    editRunFields()
    expect(useUI.getState().panels).toEqual({ layers: false, inspector: false })
    expect(document.activeElement).toBeNull()
    expect(focused).toEqual(['workers'])
    expect(useUI.getState().selection.nodeIds).toEqual(['n_ci'])
  })

  it('pressed in the distraction-free build with the keyboard elsewhere, puts the keyboard back in "In a run" and leaves the properties open', () => {
    const { focused } = inTheBuildMode()
    editRunFields()
    // Esc on the real page: the keyboard is the stage's again, and the properties stay.
    ;(document.activeElement as HTMLElement).blur()
    editRunFields()
    expect(useUI.getState().panels.inspector).toBe(true)
    expect(focused).toEqual(['workers', 'workers'])
  })

  it('pressed again outside that mode, leaves the properties open and the keyboard in "In a run"', () => {
    const { focused } = page({ '.side [data-build-run]': [{ controls: ['workers', 'takes'] }] })
    useUI.getState().select({ nodeIds: ['n_ci'] })
    editRunFields()
    editRunFields()
    expect(useUI.getState().panels.inspector).toBe(true)
    expect(focused).toEqual(['workers', 'workers'])
  })
})

describe('"Show what to fix"', () => {
  it('opens the dock of Build and puts the keyboard on the list', () => {
    const { focused } = page({ '[data-build-fixlist]': [{ own: true, controls: ['first row'] }] })
    showFindings()
    expect(useUI.getState().dock.build).toEqual({ open: true, height: 240 })
    expect(focused).toEqual(['[data-build-fixlist]'])
  })

  it('puts the keyboard in the first row when the list itself does not take it', () => {
    const { focused } = page({ '[data-build-fixlist]': [{ controls: ['first row', 'second row'] }] })
    showFindings()
    expect(focused).toEqual(['first row'])
  })

  it('opens the dock as tall as it is, in a low window and in a tall one: how a dock starts is the shell’s, and Build remembers nothing about it', () => {
    const kept = new Map<string, string>()
    vi.stubGlobal('localStorage', { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => void kept.set(key, value) })
    for (const innerHeight of [720, 1000]) {
      vi.stubGlobal('window', { innerHeight })
      // As the shell starts it in a low window, as every dock starts, and as a person left it.
      for (const height of [200, 240, 310]) {
        useUI.setState({ dock: { ...closedDocks, build: { open: false, height } } })
        showFindings()
        expect(useUI.getState().dock.build, `${innerHeight}: ${height}`).toEqual({ open: true, height })
      }
    }
    expect([...kept.keys()].filter((key) => key.startsWith('superglass.build'))).toEqual([])
  })

  it('goes to Build first when another view is open, and does nothing in Basic', () => {
    useUI.getState().setFactoryView('observe')
    showFindings()
    expect(useUI.getState().factoryView).toBe('build')
    expect(useUI.getState().dock.build.open).toBe(true)
    expect(useUI.getState().dock.observe.open).toBe(false)

    useUI.setState({ appMode: 'basic', dock: closedDocks })
    showFindings()
    expect(useUI.getState().dock.build.open).toBe(false)
  })
})
