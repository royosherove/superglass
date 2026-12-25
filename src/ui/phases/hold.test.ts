// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { keepShown } from '../../commands/context'
import { resetApp, select, toasts, ui } from '../../commands/defs/testkit'
import type { FakeCamera } from '../../commands/defs/testkit'
import { graphOfRun, useRun } from '../../factory/runStore'
import { agentSays, otlpOf } from '../../factory/traces/fixtures'
import { recorded } from '../../factory/traces/testkit'
import { phasesOf } from '../../model/phases'
import { FIXTURE_INSIDE, FIXTURE_PHASES, phasesFixture } from '../../model/phasesFixture'
import { bridge } from '../../scene/bridge'
import { useDoc } from '../../store/docStore'
import { isEdgeShown, isNodeShown } from '../../store/selectors'
import { FACTORY_VIEWS, useUI } from '../../store/uiStore'
import { arrived, firstNotThere, staysHereForPhases, holdsFor, inViewOfPhases, nearestWith, phaseOnStage, startHolding, whereItIs } from './hold'
import { phaseRemembered } from './remembered'

vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())

/*
 * What holds the stage to the phase in hand, case by case on the model's fixture: "Ticket, Build, Review,
 * Deploy" in the phases Today, Pilot, Scale. The reviewer agent (with a diagram inside) comes in with Pilot
 * and the connector Build to Review is gone from Pilot; the manual deploy is gone from Scale, where the deploy
 * pipeline comes in.
 */

const { today: TODAY, pilot: PILOT, scale: SCALE } = FIXTURE_PHASES
const EVERY_SHAPE = ['n_ticket', 'n_build', 'n_reviewer_agent', 'n_review', 'n_manual_deploy', 'n_deploy_pipeline', 'n_production']
const OF_TODAY = ['n_ticket', 'n_build', 'n_review', 'n_manual_deploy', 'n_production']
const doc = () => useDoc.getState().doc
const sorted = (ids: readonly string[] | null | undefined): string[] | null => (ids ? [...ids].sort() : null)

beforeEach(() => {
  resetApp(phasesFixture())
  useUI.setState({ appMode: 'factory', factoryView: 'phases', phaseAt: null, phaseHolds: null, shownNodeIds: null, shownBy: null, toasts: [] })
  useDoc.getState().setPhaseForNew(null)
  startHolding()
})

describe('what arrives on the stage', () => {
  const before = { of: 'd1/', ids: new Set(['a', 'b']) }

  it('is what is on the stage now and was not at the last look', () => {
    expect(arrived(before, 'd1/', ['a', 'b', 'c', 'd'])).toEqual(['c', 'd'])
    expect(arrived(before, 'd1/', ['a'])).toEqual([])
  })

  it('is nothing at the first look, and nothing when another diagram or drawing came onto the stage', () => {
    expect(arrived(null, 'd1/', ['a', 'c'])).toEqual([])
    expect(arrived(before, 'd1/inside', ['a', 'c'])).toEqual([])
    expect(arrived(before, 'd2/', ['c'])).toEqual([])
  })
})

describe('a row of a list for a shape the phase on the stage leaves out', () => {
  it('says the phase it comes in with, or the phase it is gone from', () => {
    useUI.getState().showPhase(TODAY)
    expect(whereItIs(doc(), 'n_reviewer_agent')).toBe('Comes in with “Pilot”')
    expect(whereItIs(doc(), 'n_deploy_pipeline')).toBe('Comes in with “Scale”')
    useUI.getState().showPhase(SCALE)
    expect(whereItIs(doc(), 'n_manual_deploy')).toBe('Gone from “Scale”')
  })

  it('says nothing where no phase holds the stage', () => {
    expect(whereItIs(doc(), 'n_reviewer_agent')).toBeUndefined()
  })
})

describe('where a phase holds the stage', () => {
  it('holds nothing while no phase is in hand: the drawing is as the file has it', () => {
    expect(ui().phaseHolds).toBeNull()
    expect(ui().shownNodeIds).toBeNull()
    expect(EVERY_SHAPE.every(isNodeShown)).toBe(true)
  })

  it('shows, in the view Phases, the shapes that are there as of the phase in hand and none that comes later', () => {
    ui().showPhase(TODAY)
    expect(ui().phaseHolds?.phase).toBe(TODAY)
    expect(sorted(ui().shownNodeIds)).toEqual(sorted(OF_TODAY))
    expect(ui().shownBy).toBe('phase')
    expect(isNodeShown('n_reviewer_agent')).toBe(false)
    expect(phaseOnStage()?.name).toBe('Today')
  })

  it('takes away a connector that is gone from the phase though both its ends stay', () => {
    ui().showPhase(PILOT)
    expect(ui().phaseHolds?.gone).toEqual(['e_build_review'])
    expect(isEdgeShown(doc().edges.e_build_review)).toBe(false)
    expect(isEdgeShown(doc().edges.e_ticket_build)).toBe(true)
    ui().showPhase(TODAY)
    expect(isEdgeShown(doc().edges.e_build_review)).toBe(true)
  })

  it.each(['bottleneck', 'movie', 'x-added'] as const)(
    'shows every phase in the view %s, where what is drawn is there from the first, and the phase in hand is as it was back in the view Phases, with no message',
    (view) => {
      ui().showPhase(PILOT)
      ui().setFactoryView(view)
      expect(ui().phaseHolds).toBeNull()
      expect(ui().shownNodeIds).toBeNull()
      expect(useDoc.getState().phaseForNew).toBeNull()
      ui().setFactoryView('phases')
      expect(ui().phaseAt).toBe(PILOT)
      expect(ui().phaseHolds?.phase).toBe(PILOT)
      expect(useDoc.getState().phaseForNew).toBe(PILOT)
      expect(ui().toasts).toEqual([])
    },
  )

  it('is the ONE place of the phases’ and the roadmap’s folders that names a view', async () => {
    const sources = import.meta.glob(['./*.{ts,tsx}', '../roadmap/*.{ts,tsx}', '!./*.test.{ts,tsx}', '!../roadmap/*.test.{ts,tsx}'], { query: '?raw', import: 'default' })
    const naming: string[] = []
    for (const [path, read] of Object.entries(sources)) if (/factoryView\s*[!=]==\s*'|setFactoryView\(|FACTORY_VIEW_INFO\.\w/.test((await read()) as string)) naming.push(path)
    expect(naming).toEqual([])
    expect((await sources['./hold.ts']()) as string).toContain("const HOLDS_IN: readonly AnyView[] = ['phases', 'build', 'story', 'simulate', 'observe']")
  })

  it('knows the view Phases itself apart from where a phase holds the stage: that view of AI factory, and no other place', () => {
    expect(inViewOfPhases({ appMode: 'factory', factoryView: 'phases' })).toBe(true)
    for (const view of FACTORY_VIEWS.filter((one) => one !== 'phases')) expect(inViewOfPhases({ appMode: 'factory', factoryView: view })).toBe(false)
    expect(inViewOfPhases({ appMode: 'basic', factoryView: 'phases' })).toBe(false)
  })

  it('holds the stage in Build, Story, Simulate and Observe as in the view Phases, with the phase that a new thing comes in with, and in neither Bottleneck nor Movie', () => {
    ui().showPhase(PILOT)
    const inTheView = holdsFor(doc(), { appMode: 'factory', factoryView: 'phases', phaseAt: PILOT })
    for (const view of ['build', 'story', 'simulate', 'observe'] as const) {
      ui().setFactoryView(view)
      expect(ui().phaseHolds, view).toEqual(inTheView)
      expect(ui().shownNodeIds, view).toEqual(inTheView?.shapes)
      expect(useDoc.getState().phaseForNew, view).toBe(PILOT)
    }
    for (const view of ['bottleneck', 'movie'] as const) {
      ui().setFactoryView(view)
      expect(ui().phaseHolds, view).toBeNull()
      expect(ui().shownNodeIds, view).toBeNull()
      expect(useDoc.getState().phaseForNew, view).toBeNull()
    }
  })

  it('keeps one phase in hand from view to view: chosen in Build it is in hand in Story, Simulate, Observe and the view Phases, and back', () => {
    ui().setFactoryView('build')
    ui().showPhase(SCALE)
    for (const view of ['build', 'story', 'simulate', 'observe', 'phases'] as const) {
      ui().setFactoryView(view)
      expect(ui().phaseAt, view).toBe(SCALE)
      expect(ui().phaseHolds?.phase, view).toBe(SCALE)
    }
    ui().showPhase(TODAY)
    ui().setFactoryView('build')
    expect(ui().phaseHolds?.phase).toBe(TODAY)
  })

  it('gives a run the drawing as of “Pilot” in Build, Story, Simulate and Observe, and the whole drawing in Bottleneck and in Movie; from Build to Bottleneck and back the run is of every phase and then of “Pilot” again', () => {
    const runHas = (shape: string): boolean => graphOfRun().stations.has(shape)
    ui().showPhase(PILOT)
    for (const view of ['build', 'story', 'simulate', 'observe'] as const) {
      ui().setFactoryView(view)
      expect([view, runHas('n_reviewer_agent'), runHas('n_deploy_pipeline')]).toEqual([view, true, false])
    }
    for (const view of ['bottleneck', 'movie'] as const) {
      ui().setFactoryView(view)
      expect([view, runHas('n_deploy_pipeline')]).toEqual([view, true])
    }
    ui().setFactoryView('build')
    expect(runHas('n_deploy_pipeline')).toBe(false)
    ui().setFactoryView('bottleneck')
    expect(runHas('n_deploy_pipeline')).toBe(true)
    ui().setFactoryView('build')
    expect(runHas('n_deploy_pipeline')).toBe(false)
  })

  it('keeps the phase in hand on the stage while presenting from Build, Story, Simulate and Observe, and nothing has turned when presenting ends; presenting from the view Phases keeps the phase on the stage', () => {
    ui().showPhase(PILOT)
    for (const view of ['build', 'story', 'simulate', 'observe'] as const) {
      ui().setFactoryView(view)
      const before = { holds: ui().phaseHolds, shown: ui().shownNodeIds }
      expect(before.holds?.phase).toBe(PILOT)
      useUI.setState({ presenting: true })
      expect({ holds: ui().phaseHolds, shown: ui().shownNodeIds }).toEqual(before)
      useUI.setState({ presenting: false })
      expect({ holds: ui().phaseHolds, shown: ui().shownNodeIds }).toEqual(before)
      expect(ui().phaseAt).toBe(PILOT)
    }
    ui().setFactoryView('phases')
    useUI.setState({ presenting: true })
    expect(ui().phaseHolds?.phase).toBe(PILOT)
    useUI.setState({ presenting: false })
  })

  it('holds the stage in Basic as in the view Phases, with the phase that a new thing comes in with, whatever view AI factory was left in; with all phases at once the whole drawing shows there', () => {
    ui().showPhase(PILOT)
    const inTheView = holdsFor(doc(), { appMode: 'factory', factoryView: 'phases', phaseAt: PILOT })
    for (const view of FACTORY_VIEWS) {
      useUI.setState({ appMode: 'factory' })
      ui().setFactoryView(view)
      useUI.setState({ appMode: 'basic' })
      expect(ui().phaseHolds, view).toEqual(inTheView)
      expect(ui().shownNodeIds, view).toEqual(inTheView?.shapes)
      expect(useDoc.getState().phaseForNew, view).toBe(PILOT)
    }
    ui().showPhase(null)
    expect(ui().phaseHolds).toBeNull()
    expect(ui().shownNodeIds).toBeNull()
    expect(useDoc.getState().phaseForNew).toBeNull()
  })

  it('keeps one phase in hand from Basic to AI factory and back: chosen in Basic it is in hand in Build, and what is chosen in Build is in hand in Basic, with no message', () => {
    useUI.setState({ appMode: 'basic' })
    ui().showPhase(SCALE)
    expect(ui().phaseHolds?.phase).toBe(SCALE)
    useUI.setState({ appMode: 'factory' })
    ui().setFactoryView('build')
    expect(ui().phaseAt).toBe(SCALE)
    expect(ui().phaseHolds?.phase).toBe(SCALE)
    ui().showPhase(TODAY)
    useUI.setState({ appMode: 'basic' })
    expect(ui().phaseAt).toBe(TODAY)
    expect(sorted(ui().shownNodeIds)).toEqual(sorted(OF_TODAY))
    expect(ui().toasts).toEqual([])
  })

  it('draws every phase while presenting from Basic, and the phase in hand holds the stage again when presenting ends', () => {
    ui().showPhase(PILOT)
    useUI.setState({ appMode: 'basic' })
    useUI.setState({ presenting: true })
    expect(ui().phaseHolds).toBeNull()
    expect(ui().shownNodeIds).toBeNull()
    expect(ui().phaseAt).toBe(PILOT)
    useUI.setState({ presenting: false })
    expect(ui().phaseHolds?.phase).toBe(PILOT)
  })

  it('makes the first phases of a drawing where the person is in Basic, and in the view Phases in AI factory', () => {
    expect(staysHereForPhases({ appMode: 'basic' })).toBe(true)
    expect(staysHereForPhases({ appMode: 'factory' })).toBe(false)
  })

  it('answers null for a phase the drawing has not', () => {
    expect(holdsFor(doc(), { appMode: 'factory', factoryView: 'phases', phaseAt: 'p_none' })).toBeNull()
  })
})

describe('an empty set is nothing, not everything', () => {
  it('shows no shape as of a first phase in which nothing is there, and keeps it so through "Show all"', () => {
    useDoc.getState().setPhaseOf({ nodes: EVERY_SHAPE, edges: [] }, { phase: PILOT, until: null })
    ui().showPhase(TODAY)
    expect(ui().shownNodeIds).toEqual([])
    expect(ui().shownBy).toBe('phase')
    expect(EVERY_SHAPE.some(isNodeShown)).toBe(false)
    ui().showOnly(null)
    expect(ui().shownNodeIds).toEqual([])
    ui().showOnly([])
    expect(ui().shownNodeIds).toEqual([])
  })

  it('shows nothing of the diagram inside a later shape as of Today', () => {
    useDoc.getState().enterDiagram('n_reviewer_agent')
    expect(doc().openDiagramId).toBe(FIXTURE_INSIDE)
    ui().showPhase(TODAY)
    expect(ui().shownNodeIds).toEqual([])
    ui().showPhase(PILOT)
    expect(ui().shownNodeIds?.length).toBeGreaterThan(0)
  })

  it('keeps the empty set when a shape drawn elsewhere joins the drawing', () => {
    useDoc.getState().setPhaseOf({ nodes: EVERY_SHAPE, edges: [] }, { phase: SCALE, until: null })
    ui().showPhase(TODAY)
    useDoc.getState().addNode({ kind: 'box', label: 'Later', layerId: 'l_line', phase: SCALE })
    expect(ui().shownNodeIds).toEqual([])
    expect(ui().shownBy).toBe('phase')
  })
})

describe('who holds the shown set while a phase holds the stage', () => {
  it('lets a person show only some of what is there, and gives the set back to the phase on "Show all"', () => {
    ui().showPhase(TODAY)
    ui().showOnly(['n_ticket', 'n_build'])
    expect(ui().shownNodeIds).toEqual(['n_ticket', 'n_build'])
    expect(ui().shownBy).toBe('person')
    ui().showOnly(null)
    expect(sorted(ui().shownNodeIds)).toEqual(sorted(OF_TODAY))
    expect(ui().shownBy).toBe('phase')
  })

  it('never lets a caller widen the set past the phase, whoever holds it', () => {
    ui().showPhase(TODAY)
    keepShown(['n_deploy_pipeline'])
    expect(sorted(ui().shownNodeIds)).toEqual(sorted(OF_TODAY))
    ui().showOnly(['n_ticket'])
    keepShown(['n_deploy_pipeline', 'n_build'])
    expect(ui().shownNodeIds).toEqual(['n_ticket', 'n_build'])
    ui().showOnly(['n_ticket', 'n_reviewer_agent'], 'story')
    expect(ui().shownNodeIds).toEqual(['n_ticket'])
    expect(ui().shownBy).toBe('story')
  })

  it('gives a person’s own "Show only" up when the phase moves, and says so', () => {
    ui().showPhase(TODAY)
    ui().showOnly(['n_ticket', 'n_build'])
    ui().showPhase(PILOT)
    expect(ui().shownBy).toBe('phase')
    expect(ui().shownNodeIds).toContain('n_reviewer_agent')
    expect(toasts()).toContain('Showing everything of “Pilot”.')
  })

  it('gives up a set that says a phase holds it where no phase holds (a window that closed put it back)', () => {
    useUI.setState({ shownNodeIds: ['n_ticket'], shownBy: 'phase' })
    expect(ui().shownNodeIds).toBeNull()
    expect(ui().shownBy).toBeNull()
  })

  it('puts the phase’s own set back when another hand wrote the set while the phase held it alone', () => {
    ui().showPhase(TODAY)
    useUI.setState({ shownNodeIds: null, shownBy: null })
    expect(sorted(ui().shownNodeIds)).toEqual(sorted(OF_TODAY))
    expect(ui().shownBy).toBe('phase')
  })

  it('keeps a person’s own set through a change of the drawing in the same phase', () => {
    ui().showPhase(TODAY)
    ui().showOnly(['n_ticket', 'n_build'])
    useDoc.getState().updateNode('n_ticket', { label: 'Ticket board' })
    expect(ui().shownNodeIds).toEqual(['n_ticket', 'n_build'])
    expect(ui().shownBy).toBe('person')
  })
})

describe('what is drawn while a phase is in hand', () => {
  it('comes in with the phase, is gone as of the phase before and arrives again', () => {
    ui().showPhase(PILOT)
    expect(useDoc.getState().phaseForNew).toBe(PILOT)
    const id = useDoc.getState().addNode({ kind: 'box', label: 'Drawn in Pilot', layerId: 'l_line' })
    expect(doc().nodes[id].phase).toBe(PILOT)
    expect(isNodeShown(id)).toBe(true)
    ui().showPhase(TODAY)
    expect(isNodeShown(id)).toBe(false)
    ui().showPhase(PILOT)
    expect(isNodeShown(id)).toBe(true)
  })

  it('is there from the first when no phase is in hand', () => {
    ui().showPhase(PILOT)
    ui().showPhase(null)
    expect(useDoc.getState().phaseForNew).toBeNull()
  })

  it('comes in with “Pilot” when it is drawn in Basic with “Pilot” in hand: gone as of “Today” and back as of “Pilot”', () => {
    useUI.setState({ appMode: 'basic' })
    ui().showPhase(PILOT)
    const id = useDoc.getState().addNode({ kind: 'box', label: 'Drawn in Basic', layerId: 'l_line' })
    expect(doc().nodes[id].phase).toBe(PILOT)
    ui().showPhase(TODAY)
    expect(isNodeShown(id)).toBe(false)
    ui().showPhase(PILOT)
    expect(isNodeShown(id)).toBe(true)
  })
})

describe('the phase in hand', () => {
  it('is kept for the tab as a person moves it and not while a capture runs: the phase that a film or a replay shows is not theirs, and the one in hand when the capture ends is', () => {
    useUI.getState().showPhase(TODAY)
    expect(phaseRemembered(doc().id)).toBe(TODAY)
    useUI.setState({ exporting: true })
    useUI.getState().showPhase(PILOT)
    expect([useUI.getState().phaseHolds?.phase, phaseRemembered(doc().id)]).toEqual([PILOT, TODAY])
    useUI.setState({ phaseAt: TODAY })
    useUI.setState({ exporting: false })
    expect(phaseRemembered(doc().id)).toBe(TODAY)
    // A capture that ends on another phase leaves that one in hand, and the tab keeps it.
    useUI.setState({ exporting: true })
    useUI.getState().showPhase(SCALE)
    useUI.setState({ exporting: false })
    expect(phaseRemembered(doc().id)).toBe(SCALE)
  })

  it('goes back to all phases at once when its phase is removed', () => {
    ui().showPhase(PILOT)
    useDoc.getState().removePhase(PILOT)
    expect(phasesOf(doc()).map((phase) => phase.name)).toEqual(['Today', 'Scale'])
    expect(ui().phaseAt).toBeNull()
    expect(ui().phaseHolds).toBeNull()
    expect(ui().shownNodeIds).toBeNull()
  })

  it('is all phases at once after another drawing is opened', () => {
    ui().showPhase(PILOT)
    useDoc.getState().setDocument(phasesFixture())
    expect(ui().phaseAt).toBeNull()
  })

  it('is the phase that holds the stage, or none where none holds it, after a diagram inside a shape is opened and left, presenting begins and ends, a phase goes by Redo and comes back by Undo, and another drawing is opened', () => {
    const same = (told: string): void => expect(useDoc.getState().phaseForNew, told).toBe(ui().phaseHolds?.phase ?? null)
    ui().showPhase(PILOT)
    expect(useDoc.getState().phaseForNew).toBe(PILOT)
    useDoc.getState().enterDiagram('n_reviewer_agent')
    same('a diagram inside opened')
    useDoc.getState().exitDiagram()
    same('the diagram inside left')
    for (const appMode of ['factory', 'basic'] as const) {
      useUI.setState({ appMode })
      useUI.setState({ presenting: true })
      same(`presenting from ${appMode}`)
      useUI.setState({ presenting: false })
      same(`presenting from ${appMode} ended`)
      expect(ui().phaseHolds?.phase, appMode).toBe(PILOT)
    }
    useDoc.getState().removePhase(PILOT)
    useDoc.getState().undo()
    ui().showPhase(PILOT)
    same('the phase back by Undo')
    useDoc.getState().redo()
    same('the phase gone by Redo')
    expect(ui().phaseHolds).toBeNull()
    useDoc.getState().undo()
    same('the phase back again')
    ui().showPhase(SCALE)
    useDoc.getState().setDocument(phasesFixture())
    same('another drawing opened')
    expect(ui().phaseHolds).toBeNull()
  })

  it('is not in the document: a save holds no trace of it', () => {
    const before = doc()
    ui().showPhase(SCALE)
    expect(doc()).toBe(before)
  })
})

describe('a pick of a thing that is not there', () => {
  it('finds the first selected thing that is not there, a connector the phase took away too', () => {
    ui().showPhase(PILOT)
    const holds = ui().phaseHolds!
    expect(firstNotThere(doc(), holds, { nodeIds: ['n_ticket'], edgeIds: [] })).toBeUndefined()
    expect(firstNotThere(doc(), holds, { nodeIds: ['n_ticket', 'n_deploy_pipeline'], edgeIds: [] })).toEqual({ kind: 'shape', id: 'n_deploy_pipeline' })
    expect(firstNotThere(doc(), holds, { nodeIds: [], edgeIds: ['e_build_review'] })).toEqual({ kind: 'connector', id: 'e_build_review' })
  })

  it('names the phase a later thing comes in with, and the last phase that had a thing that is gone', () => {
    expect(nearestWith(doc(), TODAY, { kind: 'shape', id: 'n_deploy_pipeline' })).toMatchObject({ phase: { id: SCALE }, comes: true })
    expect(nearestWith(doc(), SCALE, { kind: 'shape', id: 'n_manual_deploy' })).toMatchObject({ phase: { id: PILOT }, comes: false })
    expect(nearestWith(doc(), SCALE, { kind: 'connector', id: 'e_build_review' })).toMatchObject({ phase: { id: TODAY }, comes: false })
  })

  it('moves the phase in hand to where a later shape comes in, and says its name', () => {
    ui().showPhase(TODAY)
    select(['n_deploy_pipeline'])
    expect(ui().phaseAt).toBe(SCALE)
    expect(ui().selection.nodeIds).toEqual(['n_deploy_pipeline'])
    expect(toasts()).toContain('Showing “Scale”, where Deploy pipeline comes in.')
  })

  it('moves the phase in hand back to the last phase that had a shape that is gone', () => {
    ui().showPhase(SCALE)
    select(['n_manual_deploy'])
    expect(ui().phaseAt).toBe(PILOT)
    expect(toasts()).toContain('Showing “Pilot”, the last phase with Manual deploy.')
  })

  it('leaves the phase where it is when shapes are given a later phase: they leave the stage and the selection', () => {
    ui().showPhase(TODAY)
    select(['n_build', 'n_review'])
    useDoc.getState().setPhaseOf({ nodes: ['n_review'], edges: [] }, { phase: SCALE })
    expect(ui().phaseAt).toBe(TODAY)
    expect(ui().selection.nodeIds).toEqual(['n_build'])
    expect(isNodeShown('n_review')).toBe(false)
  })

  it('takes the story that can be told as of the phase with the press that moves the phase', () => {
    ui().setScenario('s_ticket')
    for (const [phase, story] of [[PILOT, 's_ticket_pilot'], [SCALE, 's_ticket_scale'], [TODAY, 's_ticket']]) {
      ui().showPhase(phase)
      expect(ui().scenarioId).toBe(story)
    }
  })

  it('leaves the story a person chooses while the phase stays, and takes none where no phase holds the stage', () => {
    ui().showPhase(PILOT)
    ui().setScenario('s_ticket')
    expect(ui().scenarioId).toBe('s_ticket')
    useUI.setState({ factoryView: 'bottleneck' })
    ui().showPhase(SCALE)
    expect(ui().scenarioId).toBe('s_ticket')
  })

  it('keeps the story and the recorded run on the stage at a press of a phase, and takes the story that fits once when the recording leaves the stage', async () => {
    ui().setScenario('s_ticket')
    const record = recorded(otlpOf([{ name: 'invoke_agent Build', from: 0, to: 900, says: agentSays('Build') }]), 'made-up.otlp.json', doc()).reading.run
    const before = useRun.getState()
    const taken: string[] = []
    const stop = useUI.subscribe((state, prev) => void (state.scenarioId !== prev.scenarioId && taken.push(String(state.scenarioId))))
    useRun.setState({ run: record, handed: true, status: 'ready' })
    try {
      ui().showPhase(SCALE)
      await Promise.resolve()
      expect(ui().phaseAt).toBe(SCALE)
      expect(useRun.getState().run).toBe(record)
      expect(taken).toEqual([])
      useRun.setState({ run: null, handed: false, status: 'none' })
      await Promise.resolve()
      expect(taken).toEqual(['s_ticket_scale'])
    } finally {
      stop()
      useRun.setState({ run: before.run, handed: before.handed, status: before.status })
    }
  })

  it('takes a connector the phase took away out of the selection', () => {
    ui().showPhase(TODAY)
    select([], ['e_ticket_build'])
    useDoc.getState().setPhaseOf({ nodes: [], edges: ['e_ticket_build'] }, { until: PILOT })
    ui().showPhase(PILOT)
    select([], [])
    useDoc.getState().setPhaseOf({ nodes: [], edges: ['e_ticket_build'] }, { until: null })
    select([], ['e_ticket_build'])
    useDoc.getState().setPhaseOf({ nodes: [], edges: ['e_ticket_build'] }, { until: PILOT })
    expect(ui().selection.edgeIds).toEqual([])
    expect(ui().phaseAt).toBe(PILOT)
  })
})

describe('a move to another phase brings what the phase adds into view, in Build with a view that a person placed', () => {
  /** What the camera was asked since the phase before was shown: each ask of a fit with its shapes, sorted, and its options. */
  const asks = () => (bridge.camera as FakeCamera).calls.filter(([name]) => name === 'fit').map(([, ids, options]) => [[...(ids as string[])].sort(), options])
  const FOR_ARRIVALS = { least: true, arriving: true, into: undefined }
  /** The phase that is on the stage as a case begins; nothing has been asked of the camera for it. */
  function from(phase: string | null, where: Partial<ReturnType<typeof ui>> = {}): void {
    useUI.setState({ factoryView: 'build', ...where })
    ui().showPhase(phase)
    ;(bridge.camera as FakeCamera).calls.length = 0
  }

  /** Whether the framing on the stage is the automatic one: no person has placed the view. */
  const rig = { automatic: false }

  beforeEach(() => {
    rig.automatic = false
    ;(bridge.camera as FakeCamera).framingIsAutomatic = () => rig.automatic
  })

  it('one phase on: asks once, in the turn of the press, for the shape that comes and for both ends of each connector that comes, as shapes that are being drawn in', () => {
    from(TODAY)
    ui().showPhase(PILOT)
    expect(asks()).toEqual([[['n_build', 'n_review', 'n_reviewer_agent'], FOR_ARRIVALS]])
    expect(ui().shownNodeIds).toContain('n_reviewer_agent')
    expect(((bridge.camera as FakeCamera).calls[0][1] as string[])[0], 'the shape that comes is named first').toBe('n_reviewer_agent')
  })

  it('two phases on in one step brings what both bring', () => {
    from(TODAY)
    ui().showPhase(SCALE)
    expect(asks()).toEqual([[['n_build', 'n_deploy_pipeline', 'n_production', 'n_review', 'n_reviewer_agent'], FOR_ARRIVALS]])
  })

  it('a phase back brings what it gives back: the two ends of a connector that the later phase took away between two shapes that stood', () => {
    from(PILOT)
    ui().showPhase(TODAY)
    expect(asks()).toEqual([[['n_build', 'n_review'], FOR_ARRIVALS]])
  })

  it('a phase that only takes things away asks nothing', () => {
    from(null)
    ui().showPhase(TODAY)
    expect(asks()).toEqual([])
  })

  it('all phases at once brings what it adds to the phase that was shown', () => {
    from(TODAY)
    ui().showPhase(null)
    expect(asks()).toEqual([[['n_build', 'n_deploy_pipeline', 'n_production', 'n_review', 'n_reviewer_agent'], FOR_ARRIVALS]])
  })

  it('names nothing of a diagram that is not open, and opens none: what “Scale” adds inside the reviewer agent is not asked for', () => {
    from(PILOT)
    ui().showPhase(SCALE)
    const named = asks().flatMap(([ids]) => ids as string[])
    expect(named).toContain('n_deploy_pipeline')
    expect(named.filter((id) => id.startsWith('n_reviewer_agent_'))).toEqual([])
    expect(doc().openDiagramId ?? null).toBeNull()
  })

  it('the same phase pressed again asks nothing more', () => {
    from(TODAY)
    ui().showPhase(PILOT)
    ui().showPhase(PILOT)
    expect(asks()).toHaveLength(1)
  })

  it('five phases pressed in one turn: one ask for each move, none twice, and no timer is left running', () => {
    vi.useFakeTimers()
    from(TODAY)
    for (const phase of [PILOT, SCALE, PILOT, TODAY, PILOT]) ui().showPhase(phase)
    expect(asks()).toHaveLength(5)
    expect(vi.getTimerCount()).toBe(0)
    vi.useRealTimers()
  })

  it('asks nothing while a button is held on the stage', () => {
    from(TODAY, { gesture: 'pan' })
    ui().showPhase(PILOT)
    expect(asks()).toEqual([])
    useUI.setState({ gesture: null })
  })

  it('asks nothing while presenting', () => {
    from(TODAY, { presenting: true })
    ui().showPhase(PILOT)
    expect(asks()).toEqual([])
    useUI.setState({ presenting: false })
  })

  it('asks nothing while a picture is exported', () => {
    from(TODAY, { exporting: true })
    ui().showPhase(PILOT)
    expect(asks()).toEqual([])
    useUI.setState({ exporting: false })
  })

  it('asks nothing in the view Movie, where no phase holds the stage', () => {
    from(TODAY, { factoryView: 'movie' })
    ui().showPhase(PILOT)
    expect(asks()).toEqual([])
  })

  it('stands back in the view Phases while the framing is the automatic one, where each phase is fitted whole; asks there too once a person placed the view', () => {
    rig.automatic = true
    from(TODAY, { factoryView: 'phases' })
    ui().showPhase(PILOT)
    expect(asks()).toEqual([])
    rig.automatic = false
    ui().showPhase(SCALE)
    expect(asks()).toHaveLength(1)
  })

  it('asks in Basic as in Build, and with the automatic framing too', () => {
    rig.automatic = true
    from(TODAY, { appMode: 'basic' })
    ui().showPhase(PILOT)
    expect(asks()).toEqual([[['n_build', 'n_review', 'n_reviewer_agent'], FOR_ARRIVALS]])
  })

  it('is no part of the drawing: the document and the steps of Undo are the same before and after a move', () => {
    from(TODAY)
    const before = { doc: doc(), steps: useDoc.getState().past.length }
    ui().showPhase(PILOT)
    expect(asks()).toHaveLength(1)
    expect(doc()).toBe(before.doc)
    expect(useDoc.getState().past.length).toBe(before.steps)
  })

  it('a shape that is drawn while the phase stays is no move between phases: the camera is not asked as for a phase', () => {
    from(PILOT)
    const id = useDoc.getState().addNode({ kind: 'box', label: 'Drawn while Pilot stays', layerId: 'l_line' })
    expect(ui().shownNodeIds).toContain(id)
    expect(asks()).toEqual([])
  })
})

