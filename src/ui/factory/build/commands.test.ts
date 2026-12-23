// @vitest-environment jsdom
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerViewCommands, VIEW_CHORDS } from '../../../commands/defs/factory'
import { registerAllCommands } from '../../../commands/defs/index'
import { doc, edge, node, press, resetApp, select, toasts, ui } from '../../../commands/defs/testkit'
import { commandMeta, commandUnavailable } from '../../../commands/meta'
import { allCommands, canonicalChord, getCommand, installHotkeys, isEnabled, runCommand, setSingleKeysEnabled } from '../../../commands/registry'
import { describeFactory } from '../../../api/factoryText'
import { registerAdvice, useRun } from '../../../factory'
import { adviseFactory } from '../../../factory/advice'
import type { Finding, Fix } from '../../../factory/advice'
import { lineToFinishDoc } from '../../../factory/advice/testkit'
import { MARK_ALL_ID, MARK_ALL_TITLE, NONE_CAN_BE_LEFT } from '../../../factory/words/allIntended'
import { createDocument, createEdge, createNode } from '../../../model/defaults'
import { resolveEdgeFactory, resolveNodeFactory } from '../../../model/factory'
import type { ArchDocument } from '../../../model/types'
import { useDoc } from '../../../store/docStore'
import * as actions from './actions'
import { USUAL_FOR_ALL } from './buildWords'
import { buildCommands } from './commands'
import * as goTo from './goTo'
import * as rows from './panel/connectorRows'
import * as store from './store'
import { useBuild } from './store'

/**
 * The Build view's commands (docs/design/ai-factory-spec.md, 8.8), registered the way the view registers them
 * and run against the real stores on "A line to finish" (`lineToFinishDoc`): New ticket, Coding agent, Pull
 * request, CI pipeline, Reviewer and Main branch in a line, Staging and Production with nothing leading to them,
 * and what the agent calls and uses. The view's actions are the real ones, watched: a command is one call into
 * them, and what that call does to the document and the interface is looked at too. The list of what to fix is
 * the real one unless a test writes one by hand.
 */

vi.mock('../../../export', async () => (await import('../../../commands/defs/standIns')).exportStandIn())
vi.mock('../../../persistence', async () => (await import('../../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../../scene/interaction', async () => (await import('../../../commands/defs/standIns')).interactionStandIn())
vi.mock('../../../sim/simStore', () => ({ useSim: { getState: () => ({ playing: false, toggle: vi.fn(), stop: vi.fn(), burst: vi.fn() }) } }))

/** Every function of a module as itself, watched. */
function watched(actual: object): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  for (const [name, value] of Object.entries(actual)) out[name] = typeof value === 'function' ? vi.fn(value as (...args: never[]) => unknown) : value
  return out
}

vi.mock('./actions', async (importOriginal) => watched(await importOriginal<object>()))
vi.mock('./goTo', async (importOriginal) => watched(await importOriginal<object>()))
vi.mock('./store', async (importOriginal) => watched(await importOriginal<object>()))
vi.mock('./panel/connectorRows', async (importOriginal) => watched(await importOriginal<object>()))

/** The table of 8.8, in its order: the id, the title and the chords. */
const SPECIFIED: Array<[id: string, title: string, ...chords: string[]]> = [
  ['build.edit', 'Edit what it does in a run', 'Shift+Q'],
  ['build.finding.next', 'Go to the next thing to fix', 'Shift+Y', 'Shift+9'],
  ['build.finding.previous', 'Go to the previous thing to fix', 'Shift+8'],
  ['build.fix', 'Fix it: the first fix offered', 'Shift+Z'],
  ['build.intended', 'Mark this finding as intended'],
  [MARK_ALL_ID, MARK_ALL_TITLE],
  ['build.findings', 'Show what to fix'],
  ['build.role.next', 'Connector: next kind (hand-off, call, use, relation)'],
  ['build.role.flow', 'Connector: make it a hand-off'],
  ['build.role.call', 'Connector: make it a call'],
  ['build.role.uses', 'Connector: make it a use'],
  ['build.role.link', 'Connector: make it a relation'],
  ['build.by.agent', 'Set who does the work here: an agent'],
  ['build.by.code', 'Set who does the work here: code'],
  ['build.by.person', 'Set who does the work here: a person'],
  ['build.usual', 'Put the usual numbers back'],
  ['build.leaveOut', 'Leave it out of runs'],
  ['build.hours', 'Set the office hours'],
  ['build.kinds', 'Edit the kinds of work'],
  ['build.copy', 'Copy the factory as text'],
]

/** What the view keeps beside the table: working, and on no chord. After "Leave it out of runs", as they were. */
const KEPT: Array<[id: string, title: string]> = [
  ['build.status.built', 'Mark as built'],
  ['build.status.planned', 'Mark as planned'],
  ['build.status.borrowed', 'Mark as someone else’s'],
  ['build.status.none', 'Remove the built or planned mark'],
]

/** The whole list in the order of the Factory menu's "Build" submenu. */
const TABLE: Array<[id: string, title: string, ...chords: string[]]> = [...SPECIFIED.slice(0, 17), ...KEPT, ...SPECIFIED.slice(17)]
const IDS = TABLE.map(([id]) => id)

/** The six chords a view may have (2.6), and what each is in Build. Shift+6 adds a block, later: nothing yet. */
const GRAMMAR: Array<[chord: string, id: string | null]> = [
  ['Shift+6', null],
  ['Shift+8', 'build.finding.previous'],
  ['Shift+9', 'build.finding.next'],
  ['Shift+Y', 'build.finding.next'],
  ['Shift+Z', 'build.fix'],
  ['Shift+Q', 'build.edit'],
]

const enabled = (id: string) => isEnabled(getCommand(id)!)
const checked = (id: string) => getCommand(id)!.checked?.()
const why = (id: string) => commandUnavailable(id)
const run = (id: string) => runCommand(id)
const roleOf = (id: string) => resolveEdgeFactory(doc(), edge(id)).role
const inRun = (id: string) => resolveNodeFactory(doc(), node(id))
const undo = () => useDoc.getState().undo()

/* ------------------------------------------------------- a list written by hand */

/** A fix that puts a second reviewer on the line. */
const addReviewer: Fix = {
  id: 'addReviewer',
  label: 'Add a second reviewer',
  say: 'Added Second reviewer after Reviewer.',
  apply(draft: ArchDocument) {
    draft.nodes.second = createNode({ id: 'second', layerId: 'line', x: 480, z: 400, label: 'Second reviewer' })
    return { nodes: ['second'], edges: [] }
  },
}

const intended: Fix = {
  id: 'intended',
  label: 'That is intended',
  say: 'Marked as intended.',
  apply(draft: ArchDocument) {
    const shape = draft.nodes.n_main
    shape.factory = { ...shape.factory, facts: { ...shape.factory?.facts, 'intended.oneReview': 'yes' } }
    return { nodes: [], edges: [] }
  },
}

function finding(id: string, over: Partial<Finding> = {}): Finding {
  return {
    id,
    code: 'oneReview',
    level: 'warning',
    at: { node: 'n_main' },
    say: 'Work reaches Main branch after one review.',
    title: 'One review on the way',
    all: [{ node: 'n_main' }],
    involves: { nodes: ['n_new_ticket', 'n_main'], edges: [] },
    fixes: [addReviewer, intended],
    intendedAt: { node: 'n_main' },
    ...over,
  }
}

const oneReview = finding('oneReview:n_main')
const noWayIn = finding('unreached:n_staging', {
  code: 'unreached',
  at: { node: 'n_staging' },
  all: [{ node: 'n_staging' }, { node: 'n_production' }],
  involves: { nodes: ['n_staging', 'n_production'], edges: [] },
  say: 'No work can get to Staging and Production.',
  title: 'No way in',
  fixes: [],
  intendedAt: null,
})
const idea = finding('unreached:*', {
  code: 'unreached',
  level: 'hint',
  at: { node: 'n_bedrock' },
  all: [{ node: 'n_bedrock' }],
  involves: { nodes: ['n_bedrock'], edges: [] },
  say: 'Bedrock has no connector that carries work, so nothing in a run reaches it.',
  title: 'Not connected',
  fixes: [],
  intendedAt: null,
})

/** From now until the next test the list is this one. */
function listIs(...list: Finding[]): void {
  vi.mocked(store.findings).mockReturnValue(list)
}

let uninstall = () => {}
/**
 * The one list is the runtime's (5.2): before each test the advice is handed to it as the view's `index.ts` hands
 * it when it loads, once the test's document is on the stage, and taken out again after it. So the list of each
 * test is made from its own drawing: the runtime keeps a list for as long as it says the same.
 */
let stopAdvice = (): void => {}

beforeAll(() => {
  registerAllCommands()
  registerViewCommands('build', buildCommands())
  uninstall = installHotkeys(window)
})
afterAll(() => uninstall())

beforeEach(() => {
  vi.clearAllMocks()
  // Back to the real list and the real reading: a test that wrote one by hand does not hand it on.
  vi.mocked(store.findings).mockReset()
  setSingleKeysEnabled(true)
  resetApp(lineToFinishDoc())
  stopAdvice = registerAdvice(adviseFactory)
  useBuild.setState({ showIdeas: false, openFinding: null, lastEdge: null })
})
afterEach(() => stopAdvice())

describe('the list of commands', () => {
  it('is the table of 8.8: its ids, its titles and its chords, in its order', () => {
    const defs = buildCommands()
    const specified = defs.filter((def) => SPECIFIED.some(([id]) => id === def.id))
    expect(specified.map((def) => def.id)).toEqual(SPECIFIED.map(([id]) => id))
    for (const [id, title, ...chords] of SPECIFIED) {
      const def = defs.find((one) => one.id === id)!
      expect(def.title, id).toBe(title)
      expect(def.keys ?? [], id).toEqual(chords)
    }
  })

  it('names the button at the head of a section of “In a run” by the title of the command that does the same', () => {
    expect(USUAL_FOR_ALL).toBe('Put the usual numbers back for everything here')
  })

  it('keeps what worked beside the table, on no chord: the status of a shape', () => {
    const defs = buildCommands()
    expect(defs.map((def) => def.id)).toEqual(IDS)
    expect(defs).toHaveLength(SPECIFIED.length + KEPT.length)
    for (const [id, title] of KEPT) {
      const def = defs.find((one) => one.id === id)!
      expect(def.title, id).toBe(title)
      expect(def.keys ?? [], id).toEqual([])
    }
  })

  it('has no colouring of its own any more: what the shapes show is the lens, and 9 is its key in every view', () => {
    expect(IDS.filter((id) => id.startsWith('build.lens'))).toEqual([])
    expect(allCommands().filter((command) => command.id.startsWith('build.lens'))).toEqual([])
  })

  it('is registered in the Factory group after the shared commands, each command of the Build view alone', () => {
    const ids = allCommands().map((command) => command.id)
    for (const id of IDS) {
      expect(getCommand(id)?.group, id).toBe('Factory')
      expect(ids.indexOf(id), id).toBeGreaterThan(ids.indexOf('scenario.delete'))
      expect(commandMeta(id), id).toMatchObject({ only: 'factory', view: 'build' })
    }
    // In the order of the table, which is the order of the Factory menu's "Build" submenu.
    expect(ids.filter((id) => id.startsWith('build.'))).toEqual(IDS)
  })

  it('runs nothing outside Build: in Story and in Basic every command is greyed and says where to go', () => {
    select(['n_agent'], ['e_new_ticket_to_agent'])
    listIs(oneReview)
    ui().setFactoryView('story')
    for (const id of IDS) {
      expect(enabled(id), id).toBe(false)
      expect(why(id), id).toMatch(/^Go to Build first/)
      expect(run(id), id).toBe(false)
    }
    const before = doc()
    for (const [chord] of GRAMMAR) press(chord)
    expect(useBuild.getState().openFinding).toBeNull()
    expect(doc()).toBe(before)
    for (const action of Object.values(actions)) expect(action).not.toHaveBeenCalled()
    expect(goTo.stepFinding).not.toHaveBeenCalled()

    ui().setFactoryView('build')
    ui().setAppMode('basic')
    for (const id of IDS) expect(enabled(id), id).toBe(false)
  })

  it('says why, as an instruction, wherever a command can be greyed in Build', () => {
    listIs()
    const greyed = IDS.filter((id) => !enabled(id))
    expect(greyed).toEqual([
      'build.finding.next',
      'build.finding.previous',
      'build.fix',
      'build.intended',
      MARK_ALL_ID,
      'build.role.next',
      'build.role.flow',
      'build.role.call',
      'build.role.uses',
      'build.role.link',
      'build.by.agent',
      'build.by.code',
      'build.by.person',
      'build.usual',
      'build.leaveOut',
      'build.status.built',
      'build.status.planned',
      'build.status.borrowed',
      'build.status.none',
    ])
    for (const id of greyed) expect(why(id), id).toMatch(/^[A-Z].*[a-z]$/)
    // The five that are always there on a drawing.
    for (const id of IDS.filter((one) => !greyed.includes(one))) expect(why(id), id).toBeUndefined()
  })
})

describe('the six chords a view may have', () => {
  it('are the grammar of the keys in Build: five run their command, and Shift+6 is left for later', () => {
    const defs = buildCommands()
    for (const [chord, id] of GRAMMAR) {
      expect(VIEW_CHORDS.map(canonicalChord), chord).toContain(canonicalChord(chord))
      const bound = defs.filter((def) => (def.keys ?? []).map(canonicalChord).includes(canonicalChord(chord))).map((def) => def.id)
      expect(bound, chord).toEqual(id === null ? [] : [id])
    }
    // And no command of Build has a chord that is not one of them.
    const chords = defs.flatMap((def) => def.keys ?? []).map(canonicalChord)
    expect([...new Set(chords)].sort()).toEqual(GRAMMAR.filter(([, id]) => id !== null).map(([chord]) => canonicalChord(chord)).sort())
  })

  it('each runs its command in Build, by a real press of the key', () => {
    listIs(oneReview, noWayIn)
    select(['n_agent'])
    press('Shift+Q')
    expect(actions.editRunFields).toHaveBeenCalledTimes(1)
    press('Shift+Y')
    expect(goTo.stepFinding).toHaveBeenLastCalledWith(1)
    expect(useBuild.getState().openFinding).toBe(oneReview.id)
    press('Shift+9')
    expect(goTo.stepFinding).toHaveBeenCalledTimes(2)
    expect(goTo.stepFinding).toHaveBeenLastCalledWith(1)
    expect(useBuild.getState().openFinding).toBe(noWayIn.id)
    press('Shift+8')
    expect(goTo.stepFinding).toHaveBeenLastCalledWith(-1)
    expect(useBuild.getState().openFinding).toBe(oneReview.id)
    press('Shift+Z')
    expect(actions.fixOpenFinding).toHaveBeenCalledTimes(1)
    expect(node('second')?.label).toBe('Second reviewer')
    // Shift+6 is the sixth: nothing of Build's is on it yet.
    const before = doc()
    const calls = Object.values(actions).map((action) => vi.mocked(action as () => void).mock.calls.length)
    press('Shift+6')
    expect(doc()).toBe(before)
    expect(Object.values(actions).map((action) => vi.mocked(action as () => void).mock.calls.length)).toEqual(calls)
  })

  it('has no command of Build on the two chords that are shared, nor on Shift+6', () => {
    for (const chord of ['Shift+5', 'Shift+6', 'Shift+7']) {
      expect(
        allCommands()
          .filter((command) => command.id.startsWith('build.'))
          .some((command) => (command.keys ?? []).map(canonicalChord).includes(canonicalChord(chord))),
        chord,
      ).toBe(false)
    }
  })
})

describe('build.edit, build.hours, build.kinds', () => {
  it('are always there, and show the Design tab with the interface', () => {
    for (const id of ['build.edit', 'build.hours', 'build.kinds']) expect(enabled(id), id).toBe(true)
    ui().setSidePanel('agent')
    ui().setShowUI(false)
    select(['n_agent'])
    expect(run('build.edit')).toBe(true)
    expect(actions.editRunFields).toHaveBeenLastCalledWith()
    expect(ui()).toMatchObject({ sidePanel: 'design', showUI: true })
    // What is selected stays: the rows are those of the selection.
    expect(ui().selection.nodeIds).toEqual(['n_agent'])
  })

  it('go to "Office hours" and to "Kinds of work" with nothing selected', () => {
    select(['n_agent'], ['e_new_ticket_to_agent'])
    ui().setSidePanel('agent')
    run('build.hours')
    expect(actions.editRunFields).toHaveBeenLastCalledWith('office')
    expect(ui().selection).toEqual({ nodeIds: [], edgeIds: [] })
    expect(ui().sidePanel).toBe('design')
    select(['n_agent'])
    run('build.kinds')
    expect(actions.editRunFields).toHaveBeenLastCalledWith('kinds')
    expect(ui().selection).toEqual({ nodeIds: [], edgeIds: [] })
  })
})

describe('what a connector is', () => {
  const ROLES = ['build.role.flow', 'build.role.call', 'build.role.uses', 'build.role.link']

  it('is greyed until a connector is selected', () => {
    select(['n_agent'])
    for (const id of [...ROLES, 'build.role.next']) {
      expect(enabled(id), id).toBe(false)
      expect(why(id), id).toBe('Select a connector first')
    }
    select([], ['e_new_ticket_to_agent'])
    for (const id of [...ROLES, 'build.role.next']) expect(enabled(id), id).toBe(true)
  })

  it('makes the selected connectors that, in one undo step, and is checked when they all are', () => {
    select([], ['e_new_ticket_to_agent', 'e_agent_to_pull_request'])
    expect(ROLES.map(checked)).toEqual([true, false, false, false])
    run('build.role.call')
    expect(actions.setRole).toHaveBeenLastCalledWith(['e_new_ticket_to_agent', 'e_agent_to_pull_request'], 'call')
    expect([roleOf('e_new_ticket_to_agent'), roleOf('e_agent_to_pull_request')]).toEqual(['call', 'call'])
    expect(ROLES.map(checked)).toEqual([false, true, false, false])
    undo()
    expect([roleOf('e_new_ticket_to_agent'), roleOf('e_agent_to_pull_request')]).toEqual(['flow', 'flow'])

    // Two that differ, a hand-off and a call: none is checked.
    select([], ['e_new_ticket_to_agent', 'e_agent_to_llm_gateway'])
    expect(ROLES.map(checked)).toEqual([false, false, false, false])
    run('build.role.link')
    expect([roleOf('e_new_ticket_to_agent'), roleOf('e_agent_to_llm_gateway')]).toEqual(['link', 'link'])
    expect(ROLES.map(checked)).toEqual([false, false, false, true])
    run('build.role.uses')
    expect(checked('build.role.uses')).toBe(true)
    run('build.role.flow')
    expect(checked('build.role.flow')).toBe(true)
  })

  it('"the next" makes them the next thing, round and round; it has no chord, and stays in the palette and the menu', () => {
    expect(getCommand('build.role.next')?.keys ?? []).toEqual([])
    select([], ['e_new_ticket_to_agent'])
    const seen: string[] = []
    for (let i = 0; i < 4; i++) {
      expect(run('build.role.next')).toBe(true)
      seen.push(roleOf('e_new_ticket_to_agent'))
    }
    expect(seen).toEqual(['call', 'uses', 'link', 'flow'])
    expect(actions.nextRoleOfSelection).toHaveBeenCalledTimes(4)
  })

  it('with none selected, "the next" takes the connector that was made last', () => {
    expect(enabled('build.role.next')).toBe(false)
    useDoc.getState().apply((draft) => {
      draft.edges.fresh = createEdge({ id: 'fresh', source: 'n_pull_request', target: 'n_reviewer' })
    })
    expect(useBuild.getState().lastEdge).toBe('fresh')
    expect(enabled('build.role.next')).toBe(true)
    // The others still want a selection.
    expect(enabled('build.role.call')).toBe(false)
    const was = roleOf('fresh')
    run('build.role.next')
    expect(ui().selection.edgeIds).toEqual(['fresh'])
    expect(roleOf('fresh')).not.toBe(was)
    // It is gone again: nothing to change.
    ui().clearSelection()
    useDoc.getState().removeEdges(['fresh'])
    expect(enabled('build.role.next')).toBe(false)
    expect(why('build.role.next')).toBe('Select a connector first')
  })
})

describe('who does the work', () => {
  const DOERS = ['build.by.agent', 'build.by.code', 'build.by.person']

  it('is greyed until a shape that does work is selected', () => {
    for (const id of DOERS) {
      expect(enabled(id), id).toBe(false)
      expect(why(id), id).toBe('Select a shape that does work first')
    }
    // New ticket starts work; it does none.
    select(['n_new_ticket'])
    for (const id of DOERS) expect(enabled(id), id).toBe(false)
    select(['n_agent'])
    for (const id of DOERS) expect(enabled(id), id).toBe(true)
  })

  it('changes the selected shapes that do work, in one undo step, and is checked when they all are', () => {
    select(['n_new_ticket', 'n_agent', 'n_ci'])
    expect(inRun('n_agent').by).toBe('agent')
    expect(inRun('n_ci').by).toBe('code')
    expect(DOERS.map(checked)).toEqual([false, false, false])
    run('build.by.person')
    // Not New ticket: it starts work.
    expect(actions.setDoer).toHaveBeenLastCalledWith(['n_agent', 'n_ci'], 'person')
    expect([inRun('n_agent').by, inRun('n_ci').by]).toEqual(['person', 'person'])
    expect(DOERS.map(checked)).toEqual([false, false, true])
    undo()
    expect([inRun('n_agent').by, inRun('n_ci').by]).toEqual(['agent', 'code'])
    select(['n_agent'])
    expect(DOERS.map(checked)).toEqual([true, false, false])
    run('build.by.code')
    expect(checked('build.by.code')).toBe(true)
    run('build.by.agent')
    expect(checked('build.by.agent')).toBe(true)
  })
})

describe('build.usual', () => {
  it('is greyed with nothing selected, and when everything selected has its usual numbers', () => {
    expect(enabled('build.usual')).toBe(false)
    expect(why('build.usual')).toBe('Select a shape or a connector first')
    select(['n_ci'], ['e_pull_request_to_ci'])
    // The hand-off has its role stored (the fixture draws it so); the shape has nothing.
    useDoc.getState().updateEdge('e_pull_request_to_ci', { factory: { role: undefined } })
    expect(edge('e_pull_request_to_ci').factory).toBeUndefined()
    expect(enabled('build.usual')).toBe(false)
    expect(why('build.usual')).toBe('Everything selected has its usual numbers')
  })

  it('takes away what was set about a run and keeps what is said about the shape, in one undo step', () => {
    useDoc.getState().updateNode('n_ci', { factory: { workers: 6, takes: 90, facts: { status: 'built' } } })
    select(['n_ci'], ['e_agent_to_llm_gateway'])
    expect(enabled('build.usual')).toBe(true)
    run('build.usual')
    // The shapes through the view's action; the connectors as the panel's "Put the usual numbers back for everything here".
    expect(actions.backToUsual).toHaveBeenCalledWith(['n_ci'], [])
    expect(rows.allToUsual).toHaveBeenLastCalledWith(['e_agent_to_llm_gateway'])
    expect(node('n_ci').factory).toEqual({ facts: { status: 'built' } })
    expect(edge('e_agent_to_llm_gateway').factory).toBeUndefined()
    expect(enabled('build.usual')).toBe(false)
    undo()
    expect(node('n_ci').factory).toMatchObject({ workers: 6, takes: 90 })
    expect(edge('e_agent_to_llm_gateway').factory).toMatchObject({ role: 'call', times: 8 })
  })
})

describe('build.leaveOut', () => {
  it('leaves the selected shapes out of runs, and again lets them take part', () => {
    expect(enabled('build.leaveOut')).toBe(false)
    expect(why('build.leaveOut')).toBe('Select a shape first')
    select(['n_staging', 'n_production'])
    expect(enabled('build.leaveOut')).toBe(true)
    expect(checked('build.leaveOut')).toBe(false)
    run('build.leaveOut')
    expect(actions.leaveOut).toHaveBeenLastCalledWith(['n_staging', 'n_production'], true)
    expect([inRun('n_staging').role, inRun('n_production').role]).toEqual(['none', 'none'])
    expect(checked('build.leaveOut')).toBe(true)
    run('build.leaveOut')
    expect(actions.leaveOut).toHaveBeenLastCalledWith(['n_staging', 'n_production'], false)
    expect(inRun('n_staging').role).not.toBe('none')
    expect(checked('build.leaveOut')).toBe(false)
    undo()
    expect([inRun('n_staging').role, inRun('n_production').role]).toEqual(['none', 'none'])
  })

  it('with one in and one out, leaves both out', () => {
    useDoc.getState().updateNode('n_staging', { factory: { role: 'none' } })
    select(['n_staging', 'n_production'])
    expect(checked('build.leaveOut')).toBe(false)
    run('build.leaveOut')
    expect([inRun('n_staging').role, inRun('n_production').role]).toEqual(['none', 'none'])
  })

  it('is greyed, with the reason, for a text: it takes no part by what it is, and nothing can be done for it', () => {
    const note = useDoc.getState().addNode({ kind: 'text', label: 'A note', x: 900, z: 500, layerId: 'line' })
    select([note])
    expect(inRun(note).role).toBe('none')
    expect(enabled('build.leaveOut')).toBe(false)
    expect(why('build.leaveOut')).toBe('Select a shape that can take part in a run first')
    // It takes no part, and the menu says so.
    expect(checked('build.leaveOut')).toBe(true)
    const steps = useDoc.getState().past.length
    expect(run('build.leaveOut')).toBe(false)
    expect(actions.leaveOut).not.toHaveBeenCalled()
    expect(node(note).factory).toBeUndefined()
    expect(useDoc.getState().past).toHaveLength(steps)
  })

  it('beside a text, leaves out and lets back in only the shape that can take part', () => {
    const note = useDoc.getState().addNode({ kind: 'text', label: 'A note', x: 900, z: 500, layerId: 'line' })
    select([note, 'n_production'])
    expect(enabled('build.leaveOut')).toBe(true)
    expect(checked('build.leaveOut')).toBe(false)
    run('build.leaveOut')
    expect(actions.leaveOut).toHaveBeenLastCalledWith(['n_production'], true)
    expect(inRun('n_production').role).toBe('none')
    // Nothing is stored on the text: it was never what the command was about.
    expect(node(note).factory).toBeUndefined()
    expect(checked('build.leaveOut')).toBe(true)
    run('build.leaveOut')
    expect(actions.leaveOut).toHaveBeenLastCalledWith(['n_production'], false)
    expect(inRun('n_production').role).not.toBe('none')
    expect(node(note).factory).toBeUndefined()
  })
})

describe('build.status.*', () => {
  const STATUS = ['build.status.built', 'build.status.planned', 'build.status.borrowed', 'build.status.none']

  it('marks the selected shapes, and is checked for the one they all have; taking the mark off carries no tick and needs a mark', () => {
    for (const id of STATUS) {
      expect(enabled(id), id).toBe(false)
      expect(why(id), id).toBe('Select a shape first')
    }
    select(['n_production', 'n_staging'])
    expect(STATUS.map(checked)).toEqual([false, false, false, undefined])
    expect([enabled('build.status.none'), why('build.status.none')]).toEqual([false, 'These shapes have no mark'])
    run('build.status.planned')
    expect(actions.setStatus).toHaveBeenLastCalledWith(['n_production', 'n_staging'], 'planned')
    expect([inRun('n_production').facts.status, inRun('n_staging').facts.status]).toEqual(['planned', 'planned'])
    expect(STATUS.map(checked)).toEqual([false, true, false, undefined])
    expect([enabled('build.status.none'), why('build.status.none')]).toEqual([true, undefined])
    undo()
    expect(inRun('n_production').facts.status).toBeUndefined()

    run('build.status.built')
    select(['n_production'])
    run('build.status.borrowed')
    expect(actions.setStatus).toHaveBeenLastCalledWith(['n_production'], 'borrowed')
    expect(STATUS.map(checked)).toEqual([false, false, true, undefined])
    // Two that differ: none is checked.
    select(['n_production', 'n_staging'])
    expect(STATUS.map(checked)).toEqual([false, false, false, undefined])
    run('build.status.none')
    expect(actions.setStatus).toHaveBeenLastCalledWith(['n_production', 'n_staging'], null)
    expect([inRun('n_production').facts.status, inRun('n_staging').facts.status]).toEqual([undefined, undefined])
    expect(STATUS.map(checked)).toEqual([false, false, false, undefined])
    select(['n_production'])
    expect(why('build.status.none')).toBe('This shape has no mark')
  })
})

describe('what to fix', () => {
  const WALK = ['build.finding.next', 'build.finding.previous', 'build.fix']

  it('is greyed while the list has nothing to walk', () => {
    listIs()
    for (const id of WALK) {
      expect(enabled(id), id).toBe(false)
      expect(why(id), id).toBe('Nothing to fix')
    }
    for (const chord of ['Shift+Y', 'Shift+9', 'Shift+8', 'Shift+Z']) press(chord)
    expect(goTo.stepFinding).not.toHaveBeenCalled()
    expect(actions.fixOpenFinding).not.toHaveBeenCalled()
    // An idea is walked only while ideas are shown.
    listIs(idea)
    for (const id of WALK) expect(enabled(id), id).toBe(false)
    useBuild.getState().setShowIdeas(true)
    for (const id of WALK) expect(enabled(id), id).toBe(true)
    useBuild.getState().setShowIdeas(false)
  })

  it('Shift+Y and Shift+9 go to the next, round at the end; Shift+8 goes back, round at the start', () => {
    listIs(oneReview, noWayIn, idea)
    press('Shift+Y')
    expect(goTo.stepFinding).toHaveBeenLastCalledWith(1)
    expect(useBuild.getState().openFinding).toBe(oneReview.id)
    expect(ui().selection.nodeIds).toEqual(['n_main'])
    press('Shift+9')
    expect(useBuild.getState().openFinding).toBe(noWayIn.id)
    expect(ui().selection.nodeIds).toEqual(['n_staging', 'n_production'])
    // The idea is not shown, so the walk is round already.
    press('Shift+Y')
    expect(useBuild.getState().openFinding).toBe(oneReview.id)
    press('Shift+8')
    expect(goTo.stepFinding).toHaveBeenLastCalledWith(-1)
    expect(useBuild.getState().openFinding).toBe(noWayIn.id)
    press('Shift+8')
    expect(useBuild.getState().openFinding).toBe(oneReview.id)
    useBuild.getState().setShowIdeas(true)
    press('Shift+8')
    expect(useBuild.getState().openFinding).toBe(idea.id)
    press('Shift+9')
    expect(useBuild.getState().openFinding).toBe(oneReview.id)
    useBuild.getState().setShowIdeas(false)
  })

  it('Shift+Z goes to the first thing to fix, and at the second press applies its first fix in one undo step', () => {
    listIs(oneReview, noWayIn)
    const before = doc()
    press('Shift+Z')
    expect(actions.fixOpenFinding).toHaveBeenCalledTimes(1)
    expect(useBuild.getState().openFinding).toBe(oneReview.id)
    expect(doc()).toBe(before)

    press('Shift+Z')
    expect(actions.fixOpenFinding).toHaveBeenCalledTimes(2)
    expect(node('second')?.label).toBe('Second reviewer')
    expect(ui().selection.nodeIds).toEqual(['second'])
    expect(toasts()).toContain('Added Second reviewer after Reviewer.')
    expect(useBuild.getState().openFinding).toBeNull()
    undo()
    expect(node('second')).toBeUndefined()
    expect(doc().nodes).toEqual(before.nodes)
  })

  it('is greyed for an open finding that has no fix of its own, and says so', () => {
    listIs(oneReview, noWayIn)
    useBuild.getState().setOpenFinding(noWayIn.id)
    expect(enabled('build.fix')).toBe(false)
    expect(why('build.fix')).toBe('This one has no fix of its own: change the drawing by hand')
    // The walk goes on.
    expect(enabled('build.finding.next')).toBe(true)
  })

  it('"That is intended" is there for an open finding that can be left as it is', () => {
    listIs(oneReview, noWayIn)
    expect(enabled('build.intended')).toBe(false)
    expect(why('build.intended')).toBe('Go to something that can be left as it is first')
    useBuild.getState().setOpenFinding(noWayIn.id)
    expect(enabled('build.intended')).toBe(false)
    useBuild.getState().setOpenFinding(oneReview.id)
    expect(enabled('build.intended')).toBe(true)
    run('build.intended')
    expect(actions.markIntended).toHaveBeenLastCalledWith(oneReview)
    expect(node('n_main').factory?.facts).toEqual({ 'intended.oneReview': 'yes' })
    undo()
    expect(node('n_main').factory).toBeUndefined()
  })

  it('"Mark all findings as intended" is there while the list shows a finding that can be left as it is, and says why when not', () => {
    listIs()
    expect(enabled(MARK_ALL_ID)).toBe(false)
    expect(why(MARK_ALL_ID)).toBe('Nothing to fix')
    listIs(noWayIn)
    expect(enabled(MARK_ALL_ID)).toBe(false)
    expect(why(MARK_ALL_ID)).toBe(NONE_CAN_BE_LEFT)
    // An idea counts only while ideas are shown.
    listIs(noWayIn, { ...idea, fixes: [intended], intendedAt: { node: 'n_bedrock' } })
    expect(enabled(MARK_ALL_ID)).toBe(false)
    useBuild.getState().setShowIdeas(true)
    expect(enabled(MARK_ALL_ID)).toBe(true)
    expect(why(MARK_ALL_ID)).toBeUndefined()
    useBuild.getState().setShowIdeas(false)
  })

  it('"Mark all findings as intended" marks every listed finding that can be left, with none open, in one undo step', () => {
    listIs(oneReview, noWayIn)
    expect(useBuild.getState().openFinding).toBeNull()
    expect(getCommand(MARK_ALL_ID)?.keys ?? []).toEqual([])
    run(MARK_ALL_ID)
    expect(actions.markAllIntended).toHaveBeenCalledTimes(1)
    expect(node('n_main').factory?.facts).toEqual({ 'intended.oneReview': 'yes' })
    undo()
    expect(node('n_main').factory).toBeUndefined()
  })

  it('"Show what to fix" opens the dock', () => {
    expect(enabled('build.findings')).toBe(true)
    expect(ui().dock.build.open).toBe(false)
    run('build.findings')
    expect(actions.showFindings).toHaveBeenCalledTimes(1)
    expect(ui().dock.build.open).toBe(true)
    ui().setDock({ open: false })
  })
})

describe('a scenario from the selection', () => {
  it('is the shared command’s (Shift+7 in every view): Build registers no command of its own for it, and keeps no action for it', () => {
    expect(getCommand('build.scenario.fromSelection')).toBeUndefined()
    expect(buildCommands().some((def) => def.id.startsWith('build.scenario'))).toBe(false)
    expect(Object.keys(actions)).not.toContain('makeScenarioFromSelection')
  })
})

describe('build.copy', () => {
  /** A clipboard that takes what is written, or refuses as a browser without the permission does. */
  function clipboard(refuses = false): { written: string[] } {
    const written: string[] = []
    const writeText = async (text: string): Promise<void> => {
      if (refuses) throw new Error('NotAllowedError')
      written.push(text)
    }
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    return { written }
  }

  it('puts the factory as text on the clipboard, the words the agent reads, and says so', async () => {
    const { written } = clipboard()
    expect(enabled('build.copy')).toBe(true)
    expect(run('build.copy')).toBe(true)
    expect(actions.copyFactoryText).toHaveBeenCalledTimes(1)
    await vi.waitFor(() => expect(toasts()).toContain('Copied the factory as text.'))
    expect(written).toEqual([describeFactory(doc())])
    // Its parts, and what is left to fix as the dock says it.
    expect(written[0]).toContain('Coding agent')
    expect(written[0]).toContain(store.findings()[0].say)
    // It changes nothing.
    expect(useDoc.getState().past).toHaveLength(0)
  })

  it('says so when the browser does not let the page write', async () => {
    const { written } = clipboard(true)
    run('build.copy')
    await vi.waitFor(() => expect(toasts()).toContain('The factory could not be copied: this browser does not let a page write to the clipboard.'))
    expect(written).toEqual([])
  })

  it('is greyed, with the reason, while nothing is drawn', () => {
    resetApp(createDocument('Nothing yet'))
    ui().setAppMode('factory')
    ui().setFactoryView('build')
    expect(enabled('build.copy')).toBe(false)
    expect(why('build.copy')).toBe('Draw a shape first')
  })
})

describe('check 7 on a line to finish, with the real list', () => {
  /** The rows under "Will not run" and "Worth fixing": what Shift+Y walks while ideas are folded. */
  const toFix = (): readonly Finding[] => store.findings().filter((one) => one.level !== 'hint')

  it('has three rows, the loop first, and Shift+Y opens it with its four shapes selected through Coding agent', () => {
    expect(toFix().map((one) => one.code)).toEqual(['loopWithoutLimit', 'badEndsHere', 'unreached'])
    press('Shift+Y')
    const loop = toFix()[0]
    expect(useBuild.getState().openFinding).toBe(loop.id)
    expect(ui().selection.nodeIds).toEqual(['n_agent'])
    expect(loop.involves.nodes).toEqual(['n_agent', 'n_pull_request', 'n_ci', 'n_reviewer'])
    // No run is made for it: Build is about the factory.
    expect(useRun.getState().run).toBeNull()
    expect(useRun.getState().status).toBe('none')
  })

  it('Shift+Z applies the first fix of the open row in one undo step: the laps are set at Coding agent, and a toast says so', () => {
    press('Shift+Y')
    const loop = toFix()[0]
    const before = doc()
    const steps = useDoc.getState().past.length
    press('Shift+Z')
    expect(doc()).not.toBe(before)
    expect(useDoc.getState().past).toHaveLength(steps + 1)
    expect(inRun('n_agent').laps).toBe(3)
    expect(store.findings().some((one) => one.id === loop.id)).toBe(false)
    expect(useBuild.getState().openFinding).toBeNull()
    expect(toasts()).toContain(loop.fixes[0].say)
    undo()
    expect(doc().nodes).toEqual(before.nodes)
    expect(doc().edges).toEqual(before.edges)
    expect(store.findings().some((one) => one.id === loop.id)).toBe(true)
  })

  it('Shift+Y and Shift+Z in a row until nothing is left to fix: one undo step and a toast for each, and the undos take every fix back', () => {
    const before = doc()
    let fixes = 0
    // Every fix removes its row, and may show another that was behind it: more presses than rows there were.
    while (toFix().length > 0 && fixes < 12) {
      const first = toFix()[0]
      press('Shift+Y')
      expect(useBuild.getState().openFinding, `press ${fixes + 1}`).toBe(first.id)
      const said = toasts().length
      press('Shift+Z')
      fixes++
      expect(useDoc.getState().past, first.id).toHaveLength(fixes)
      expect(toasts().length, first.id).toBeGreaterThan(said)
      expect(store.findings().some((one) => one.id === first.id), first.id).toBe(false)
    }
    expect(toFix()).toEqual([])
    expect(fixes).toBeGreaterThanOrEqual(3)
    for (const id of ['build.finding.next', 'build.finding.previous', 'build.fix']) expect(why(id), id).toBe('Nothing to fix')
    for (let step = 0; step < fixes; step++) undo()
    expect(useDoc.getState().past).toHaveLength(0)
    expect(doc().nodes).toEqual(before.nodes)
    expect(doc().edges).toEqual(before.edges)
    expect(toFix().map((one) => one.code)).toEqual(['loopWithoutLimit', 'badEndsHere', 'unreached'])
  })
})
