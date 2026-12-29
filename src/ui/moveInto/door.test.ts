// @vitest-environment jsdom
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerAllCommands } from '../../commands/defs'
import { doc, press, resetApp, select, toasts, ui } from '../../commands/defs/testkit'
import { drawnAsFile, showLaterNames, wearNames } from '../../commands/phaseShownTestkit'
import { installHotkeys } from '../../commands/registry'
import { readFactory } from '../../factory/engine'
import { NOTHING_WORN } from '../../factory/story/looksAt'
import { createDocument, createNode } from '../../model/defaults'
import { homeLoopsOf } from '../../model/homeLoop'
import { lostInsides } from '../../model/insideEnds'
import { sankeysOf } from '../../model/sankey'
import { applyOps } from '../../api/ops'
import { READ_AS_WRITTEN, readAgain } from '../../testing/readAgain'
import { unwrapSelected } from '../wrap/commands'
import type { ArchDocument, ID } from '../../model/types'
import { loadSample } from '../../samples'
import { ticketToPullRequest } from '../../samples/factory/ticketToPullRequest'
import { useDoc } from '../../store/docStore'
import { wearOnStage } from '../../store/shapeOnStage'
import { useUI } from '../../store/uiStore'
import { markWords, readEnd } from '../inside/ends'
import { forgetMoves, moveShapesInto } from './door'
import { mayMoveInto } from './may'
import { targetsFor } from './targets'

vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())
vi.mock('../../factory/engine', async (original) => {
  const actual = await original<typeof import('../../factory/engine')>()
  return { ...actual, readFactory: vi.fn(actual.readFactory) }
})

let uninstall = () => {}

beforeAll(() => {
  registerAllCommands()
  uninstall = installHotkeys(window)
})

afterAll(() => uninstall())

afterEach(drawnAsFile)
beforeEach(() => {
  forgetMoves()
  resetApp(ticketToPullRequest('classic'))
})

const WAYS = 'Ctrl+Enter opens it, Ctrl+Z puts everything back.'
const CASE_A = `Made a diagram inside CI pipeline and moved Pull request into it. 1 connector between them was removed, and 3 story steps lost it. 2 connectors that leave CI pipeline now carry no work: nothing inside ends “passed” or “failed” yet. ${WAYS}`
const held = (shape: ID): string[] => Object.keys(doc().diagrams?.[doc().nodes[shape].explodesTo as ID]?.nodes ?? {})
/** A note beside the line, with a diagram inside when asked. */
function withNote(inside: boolean): void {
  useDoc.getState().apply((d) => {
    d.nodes.note = createNode({ id: 'note', kind: 'note', label: 'Remember', layerId: d.nodes.n_ci.layerId, x: 0, z: 900 })
    if (!inside) return
    d.nodes.note.explodesTo = 'gn'
    d.diagrams = { ...d.diagrams, gn: { id: 'gn', name: 'Inside Remember', layers: [{ ...d.layers[0], id: 'gnl' }], groundLayerId: 'gnl', nodes: {}, edges: {}, views: [] } }
  })
}

describe('the door: shapes go into the diagram inside a shape', () => {
  it('moves them in one undo step and leaves the person where they are: the shape selected, its layer in hand, its diagram closed', () => {
    const steps = useDoc.getState().past.length
    select(['n_pull_request'])
    expect(moveShapesInto(['n_pull_request'], 'n_ci')).toBe(true)
    expect(useDoc.getState().past.length).toBe(steps + 1)
    expect(held('n_ci')).toEqual(['n_pull_request'])
    expect(ui().selection).toEqual({ nodeIds: ['n_ci'], edgeIds: [] })
    expect(ui().activeLayerId).toBe(doc().nodes.n_ci.layerId)
    expect(doc().openDiagramId ?? null).toBeNull()
    expect(ui().dialog).toBeNull()
  })

  it('says what was done in ONE message, word for word, and the store says nothing of lost ways beside it', () => {
    const before = doc()
    moveShapesInto(['n_pull_request'], 'n_ci')
    expect(toasts()).toEqual([CASE_A])
    expect(lostInsides(before, doc())).toEqual([])
    moveShapesInto(['n_reviewer_agent'], 'n_ci')
    expect(toasts()[1]).toBe(`Moved Reviewer agent into the diagram inside CI pipeline. 2 connectors now end at CI pipeline. 1 connector to CI pipeline now joins Pull request inside. ${WAYS}`)
    expect(toasts()).toHaveLength(2)
  })

  it('names the shapes in that message as the stage draws them, by the phase that is shown and by the step that is told', () => {
    showLaterNames({ n_ci: 'Night checks', n_reviewer_agent: 'Second look' })
    moveShapesInto(['n_pull_request'], 'n_ci')
    expect(toasts()).toEqual([CASE_A.replaceAll('CI pipeline', 'Night checks')])
    wearNames({ n_reviewer_agent: 'Look at noon' })
    moveShapesInto(['n_reviewer_agent'], 'n_ci')
    expect(toasts()[1]).toContain('Moved Look at noon into the diagram inside Night checks.')
  })

  it('says a warning in place of what the eye sees, and a message that warns of nothing as it always did', () => {
    const id = (label: string): ID => Object.values(doc().nodes).find((shape) => shape.label === label)?.id as ID
    const says = (going: string, into: string): string => {
      resetApp(ticketToPullRequest('classic'))
      moveShapesInto([id(going)], id(into))
      return toasts()[0]
    }
    // No warning: the connector that now ends at the shape and the work that now goes inside it are said.
    expect(says('Tools', 'Cloud computers')).toBe(`Made a diagram inside Cloud computers and moved Tools into it. 1 connector now ends at Cloud computers. In a run, work now goes inside Cloud computers. ${WAYS}`)
    // One warning, of connectors removed: it alone.
    expect(says('Reviewer', 'Coding agent')).toBe(`Made a diagram inside Coding agent and moved Reviewer into it. 2 connectors between them were removed. ${WAYS}`)
    // The other, of hand-offs that carry no work: it alone.
    expect(says('Conversation', 'Reviewer')).toBe(`Made a diagram inside Reviewer and moved Conversation into it. 2 connectors that leave Reviewer now carry no work: nothing inside ends “approved” or “changed” yet. ${WAYS}`)
  })

  it('takes along a loop between two of them, says how many others were let go, and one Undo gives all of it back', () => {
    const loop = (home: ID, end: ID): void => void useDoc.getState().addHomeLoop({ home, end })
    loop('n_tools', 'n_computers')
    loop('n_tools', 'n_reviewer_agent')
    loop('n_computers', 'n_pull_request')
    const before = doc()
    const steps = useDoc.getState().past.length
    moveShapesInto(['n_tools', 'n_computers'], 'n_ci')
    const inner = doc().diagrams![doc().nodes.n_ci.explodesTo as ID]
    expect(homeLoopsOf(inner)).toEqual([homeLoopsOf(before)[0]])
    expect(homeLoopsOf(doc())).toEqual([])
    expect(toasts().at(-1)).toContain(' 2 loops were let go: their two shapes are no longer in one diagram. Ctrl+Enter opens it')
    expect(useDoc.getState().past.length).toBe(steps + 1)
    useDoc.getState().undo()
    expect(doc()).toEqual(before)
  })

  it('says nothing of a run in Basic, and the document is the same', () => {
    moveShapesInto(['n_pull_request'], 'n_ci')
    const inFactory = structuredClone(doc())
    resetApp(ticketToPullRequest('classic'))
    useUI.setState({ appMode: 'basic' })
    moveShapesInto(['n_pull_request'], 'n_ci')
    expect(toasts()).toEqual([CASE_A.replace(/ 2 connectors that leave .* yet\./, '')])
    const same = (of: ArchDocument) => ({ nodes: of.nodes, edges: of.edges, factory: of.factory, held: Object.values(of.diagrams ?? {}).map((one) => ({ ...one, id: '', layers: one.layers.map((layer) => ({ ...layer, id: '' })), groundLayerId: '', nodes: Object.values(one.nodes).map((shape) => ({ ...shape, layerId: '' })) })) })
    const strip = (of: ArchDocument) => JSON.parse(JSON.stringify(same(of)).replaceAll(of.nodes.n_ci.explodesTo as ID, 'g'))
    expect(strip(doc())).toEqual(strip(inFactory))
  })

  it('lets the selection follow the one way back: after Ctrl+Z the shapes that went, after Shift+Ctrl+Z the shape that holds them', () => {
    const before = doc()
    moveShapesInto(['n_pull_request'], 'n_ci')
    const after = doc()
    press('Mod+Z')
    expect(doc()).toEqual(before)
    expect(ui().selection).toEqual({ nodeIds: ['n_pull_request'], edgeIds: [] })
    press('Shift+Mod+Z')
    expect(doc()).toEqual(after)
    expect(ui().selection).toEqual({ nodeIds: ['n_ci'], edgeIds: [] })
  })

  it('follows a Ctrl+Z that is pressed inside the diagram, after Ctrl+Enter', () => {
    moveShapesInto(['n_pull_request'], 'n_ci')
    useDoc.getState().enterDiagram('n_ci')
    useDoc.getState().undo()
    expect(doc().openDiagramId ?? null).toBeNull()
    expect(ui().selection.nodeIds).toEqual(['n_pull_request'])
  })

  it.each([
    ['a diagram the move made', []],
    ['a diagram that was there', [['n_pull_request']]],
  ] as Array<[string, ID[][]]>)('where Shift+Ctrl+Z lands inside the diagram (%s), the shapes that went are selected there', (_name, first) => {
    for (const ids of first) moveShapesInto(ids, 'n_ci')
    const went = first.length > 0 ? 'n_reviewer_agent' : 'n_pull_request'
    moveShapesInto([went], 'n_ci')
    useDoc.getState().enterDiagram('n_ci')
    const inside = doc().openDiagramId
    press('Mod+Z')
    expect(ui().selection.nodeIds).toEqual([went])
    press('Shift+Mod+Z')
    expect(doc().openDiagramId).toBe(inside)
    expect(ui().selection).toEqual({ nodeIds: [went], edgeIds: [] })
  })

  it('selects them inside under the ids they went in by, where the diagram had a shape of the same id', () => {
    useDoc.getState().apply((d) => {
      d.nodes.n_ci.explodesTo = 'g'
      d.diagrams = { ...d.diagrams, g: { id: 'g', name: 'Inside CI pipeline', layers: [{ ...d.layers[0], id: 'gl' }], groundLayerId: 'gl', nodes: { n_pull_request: createNode({ id: 'n_pull_request', label: 'Lint', layerId: 'gl', x: 0, z: 0 }) }, edges: {}, views: [] } }
    })
    moveShapesInto(['n_pull_request'], 'n_ci')
    const [, came] = held('n_ci')
    expect(came).not.toBe('n_pull_request')
    useDoc.getState().enterDiagram('n_ci')
    press('Mod+Z')
    press('Shift+Mod+Z')
    expect(doc().openDiagramId).toBe('g')
    expect(ui().selection.nodeIds).toEqual([came])
  })

  it('moves shapes of a diagram that is open inside a shape too, and Ctrl+Z there gives them back selected', () => {
    moveShapesInto(['n_pull_request', 'n_reviewer_agent'], 'n_ci')
    useDoc.getState().enterDiagram('n_ci')
    const before = doc()
    expect(moveShapesInto(['n_pull_request'], 'n_reviewer_agent')).toBe(true)
    expect(held('n_reviewer_agent')).toEqual(['n_pull_request'])
    expect(doc().openDiagramId).toBe(before.openDiagramId)
    expect(ui().selection.nodeIds).toEqual(['n_reviewer_agent'])
    press('Mod+Z')
    expect(doc()).toEqual(before)
    expect(ui().selection.nodeIds).toEqual(['n_pull_request'])
  })

  it('answers false and says why in one message where the shapes cannot go, and changes nothing', () => {
    useDoc.getState().updateNode('n_ci', { locked: true })
    const before = doc()
    expect(moveShapesInto(['n_pull_request'], 'n_ci')).toBe(false)
    expect(toasts()).toEqual(['CI pipeline is locked: unlock it to put shapes inside it.'])
    expect(doc()).toBe(before)
  })

  it('refuses by the names that the stage draws: of the phase that is shown, and of the step that is told', () => {
    useDoc.getState().apply((d) => {
      d.phases = [{ id: 'p1', name: 'First' }, { id: 'p2', name: 'Later' }]
      d.nodes.n_ci.locked = true
      d.nodes.n_ci.later = [{ from: 'p2', label: 'Night checks' }]
    })
    const before = doc()
    const refused = (name: string): void => {
      const why = `${name} is locked: unlock it to put shapes inside it.`
      useUI.setState({ toasts: [] })
      expect(mayMoveInto(['n_pull_request'], 'n_ci')).toEqual({ refusal: why })
      expect(moveShapesInto(['n_pull_request'], 'n_ci')).toBe(false)
      expect(toasts()).toEqual([why])
    }
    refused('CI pipeline')
    ui().showPhase('p2')
    refused('Night checks')
    // The list of the dialog calls its rows by the phase, so its reasons do too; the stage says the step's name.
    wearOnStage(new Map([['n_ci', { label: 'Checks at noon' }]]))
    refused('Checks at noon')
    expect(targetsFor(doc(), ['n_pull_request']).barred.get('n_ci')?.why).toBe('Night checks is locked: unlock it to put shapes inside it.')
    ui().showPhase('p1')
    expect(targetsFor(doc(), ['n_pull_request']).barred.get('n_ci')?.why).toBe('CI pipeline is locked: unlock it to put shapes inside it.')
    wearOnStage(NOTHING_WORN)
    refused('CI pipeline')
    expect(doc()).toBe(before)
  })

  it('answers false and says nothing where there is nothing to say: the target among the shapes, no such shape', () => {
    const before = doc()
    expect(moveShapesInto(['n_pull_request', 'n_ci'], 'n_ci')).toBe(false)
    expect(moveShapesInto(['n_pull_request'], 'nobody')).toBe(false)
    expect(toasts()).toEqual([])
    expect(doc()).toBe(before)
  })

  it('makes no diagram in a note, and says what does; a note that has a diagram takes the shape', () => {
    withNote(false)
    expect(moveShapesInto(['n_pull_request'], 'note')).toBe(false)
    expect(toasts()).toEqual(['A drop makes no diagram inside a note: Ctrl+Enter does.'])
    expect(doc().nodes.note.explodesTo).toBeUndefined()
    resetApp(ticketToPullRequest('classic'))
    withNote(true)
    expect(moveShapesInto(['n_pull_request'], 'note')).toBe(true)
    expect(held('note')).toEqual(['n_pull_request'])
  })
})

describe('the answer for the offer, while a shape is held', () => {
  it('is the plan, a refusal in one sentence, or nothing', () => {
    expect(mayMoveInto(['n_pull_request'], 'n_ci')).toMatchObject({ plan: { target: 'n_ci', makes: true, going: ['n_pull_request'], gone: ['e_pull_request_to_ci'], storySteps: 3, stalled: [{ edge: 'e_ci_to_reviewer_agent', on: 'passed' }, { edge: 'e_ci_to_agent', on: 'failed' }] } })
    withNote(false)
    expect(mayMoveInto(['n_pull_request'], 'note')).toEqual({ refusal: 'A drop makes no diagram inside a note: Ctrl+Enter does.' })
    useDoc.getState().updateNode('n_ci', { locked: true })
    expect(mayMoveInto(['n_pull_request'], 'n_ci')).toEqual({ refusal: 'CI pipeline is locked: unlock it to put shapes inside it.' })
    expect(mayMoveInto(['n_ci'], 'n_ci')).toBeNull()
    expect(mayMoveInto(['n_pull_request'], 'nobody')).toBeNull()
  })

  it('changes nothing, and reads the factory only where a connector joins a shape that goes and a target whose diagram holds shapes', () => {
    const before = doc()
    vi.mocked(readFactory).mockClear()
    mayMoveInto(['n_pull_request'], 'n_ci')
    mayMoveInto(['n_tools'], 'n_ci')
    expect(readFactory).not.toHaveBeenCalled()
    expect(doc()).toBe(before)
    moveShapesInto(['n_pull_request'], 'n_ci')
    vi.mocked(readFactory).mockClear()
    mayMoveInto(['n_tools'], 'n_ci')
    expect(readFactory).not.toHaveBeenCalled()
    expect(mayMoveInto(['n_reviewer_agent'], 'n_ci')).toMatchObject({ plan: { joined: [{ edge: 'e_ci_to_reviewer_agent', at: 'n_pull_request', name: 'Pull request' }] } })
    expect(readFactory).toHaveBeenCalledTimes(1)
  })
})

describe('the door on "AI software factory"', () => {
  const id = (label: string): ID => Object.values(doc().nodes).find((shape) => shape.label === label)?.id as ID

  beforeEach(() => resetApp(loadSample('ai-software-factory', 'classic') as ArchDocument))

  it('a diagram that six shapes hold takes the shape, says how many others hold it, and the shape shows in each', () => {
    expect(moveShapesInto([id('Dreaming')], id('Always-on agent'))).toBe(true)
    expect(toasts()).toEqual([`Moved Dreaming into the diagram inside Always-on agent. 2 connectors now end at Always-on agent. That diagram is also inside 5 other shapes: it shows there too. ${WAYS}`])
    for (const holder of ['Always-on agent', 'Chief of staff', 'Orchestrator', 'Coding agent', 'Review agent', 'Infra agent']) expect(held(id(holder))).toContain('n_dreaming')
    // The connector from "Orchestrator", which holds that diagram too, ends at the shape dropped on and says the shape.
    expect(doc().edges.e_orchestrator_to_dreaming).toMatchObject({ source: { nodeId: id('Orchestrator') }, target: { nodeId: id('Always-on agent'), inside: 'n_dreaming' } })
  })

  it('the end of a connector that now ends at the shape wears the mark that says where it goes in', () => {
    moveShapesInto([id('Evals')], id('CI pipeline'))
    expect(toasts()).toEqual([`Moved Evals into the diagram inside CI pipeline. 3 connectors now end at CI pipeline. ${WAYS}`])
    const said = (edge: ID, end: 'source' | 'target'): string | null => {
      const reading = readEnd(doc(), edge, end, { factory: true })
      return reading && markWords(reading)
    }
    expect(said('e_unit_tests_to_evals', 'target')).toBe('Goes in at Evals, inside CI pipeline.')
    expect(said('e_evals_to_cd_pipeline', 'source')).toBe('Comes out of Evals, inside CI pipeline.')
    expect(said('e_evals_to_coding_agent', 'source')).toBe('Comes out of Evals, inside CI pipeline.')
  })
})

it('a Sankey goes inside with its bars, and comes out again, as the Sankey that it was: one Undo for each', () => {
  const LOOK = { unit: 'kg', style: 'paper', theme: 'pastel', fall: 30 }
  resetApp(applyOps(createDocument('Mill'), [{ op: 'addShape', id: 'shed', label: 'Shed', position: { x: -900, z: 0 } }, { op: 'setSankey', id: 'flows', links: [{ from: 'Orchard', to: 'Press', value: 9 }], ...LOOK }]).doc)
  const bars = Object.keys(doc().nodes).filter((id) => id !== 'shed')
  const was = doc()
  expect(moveShapesInto(bars, 'shed')).toBe(true)
  expect(sankeysOf(doc().diagrams![doc().nodes.shed.explodesTo!])).toMatchObject([{ id: 'flows', ...LOOK }])
  expect(readAgain(doc())).toMatchObject(READ_AS_WRITTEN)
  useDoc.getState().undo()
  expect(doc()).toEqual(was)
  const holder = useDoc.getState().wrapNodes(bars, { label: 'Mill floor' })!
  expect(readAgain(doc())).toMatchObject(READ_AS_WRITTEN)
  select([holder])
  expect(unwrapSelected()).toHaveLength(2)
  expect(sankeysOf(doc())).toMatchObject([{ id: 'flows', ...LOOK }])
  expect(readAgain(doc())).toMatchObject(READ_AS_WRITTEN)
})
