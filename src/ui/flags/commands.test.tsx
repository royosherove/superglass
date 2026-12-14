// @vitest-environment jsdom
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { applyOps } from '../../api/ops'
import { registerEveryCommand } from '../../commands/defs/everyCommand'
import { doc, resetApp, sampleDocument, select, toasts, ui } from '../../commands/defs/testkit'
import { commandHint, commandUnavailable } from '../../commands/meta'
import { listed } from '../../commands/palette/testkit'
import { allCommands, getCommand, isEnabled, runCommand } from '../../commands/registry'
import { CLEAR_HINT, CLEAR_TITLE, NEXT_HINT, NEXT_TITLE, NOTHING_FLAGGED } from '../../flags/words'
import type { ArchDocument } from '../../model/types'
import { programBegins } from '../../remote/byProgram'
import { invalidate } from '../../scene/bridge'
import { useDoc } from '../../store/docStore'
import { flagsOf, noteOutsideChange, useFlags } from '../../store/flags'
import { useUI } from '../../store/uiStore'
import { openWay } from '../../visited/standing'
import { atRest, freshPage } from '../visited/testkit'
import { FlagCount } from './FlagCount'
import { FLAGS_CLEAR, FLAGS_NEXT } from './ids'
import { STEP_FLAGS, StepFlag } from './StepFlag'

vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
// The scene's own "draw a frame": counted here, so that a row can say when the count asked for one.
vi.mock('../../scene/bridge', async (original) => ({ ...(await original<typeof import('../../scene/bridge')>()), invalidate: vi.fn() }))
vi.mock('../../scene/interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())

/**
 * The flags' two commands, the chip and how a flag goes, on the real registry with every command of the app
 * beside them, on the commands' small document: a, b and c in a row on "Base", joined a to b and b to c, and m
 * on the layer above. "The agent" changes a copy of it by operations, as the server does, and the page is told
 * through the one door the link to the workspace uses.
 * The walk fetches the finder's going when it first goes to a shape (./commands.ts): a case that reads what
 * the going did waits for that fetch itself (`vi.dynamicImportSettled`), not for a span of time.
 */

const AGENT = { by: 'mcp' }
const command = (id: string) => getCommand(id)!
const enabled = (id: string): boolean => isEnabled(command(id))
const flagged = (): string[] => flagsOf(doc().id).map((flag) => `${flag.changed.how} ${flag.changed.name}`)
const found = (typed: string): string[] => listed(allCommands(), typed).map((row) => row.command.id)

/** Others change the drawing on the stage by a batch of operations: the page gets the newer version, and the flags are told. */
function othersChange(ops: readonly unknown[], outside = AGENT): ArchDocument {
  const before = doc()
  const after = applyOps(before, ops).doc
  noteOutsideChange(before, after, outside)
  useDoc.setState((state) => ({ doc: after, past: [...state.past, before], future: [], revision: state.revision + 1 }))
  return after
}

beforeAll(async () => {
  await registerEveryCommand()
}, 240_000)

beforeEach(() => {
  useFlags.setState({ runs: {} })
  resetApp()
})

/** A layer that loses its last shape goes by itself, as a step of its own (model/layersLeft.ts): that is not what this holds, so a shape stays on Mid when the agent removes Cache: the layer's going would be one more change of the agent's. */
const staysOnMid = () => useDoc.getState().addNode({ id: 'stays', layerId: 'mid', x: 300, z: 0 })

describe('the two commands of the flags', () => {
  it('are in both interfaces, filed under Edit where their menu rows are, each with a line that says what it does', () => {
    for (const appMode of ['factory', 'basic'] as const) {
      useUI.setState({ appMode })
      expect([command(FLAGS_NEXT).title, command(FLAGS_CLEAR).title]).toEqual([NEXT_TITLE, CLEAR_TITLE])
      expect([command(FLAGS_NEXT).group, command(FLAGS_CLEAR).group]).toEqual(['Edit', 'Edit'])
    }
    expect([commandHint(FLAGS_NEXT), commandHint(FLAGS_CLEAR)]).toEqual([NEXT_HINT, CLEAR_HINT])
  })

  it('have no key until the lead gives the chords', () => {
    expect([command(FLAGS_NEXT).keys, command(FLAGS_CLEAR).keys]).toEqual([undefined, undefined])
  })

  it('rest and say why while nothing is flagged', () => {
    expect([enabled(FLAGS_NEXT), enabled(FLAGS_CLEAR)]).toEqual([false, false])
    expect([commandUnavailable(FLAGS_NEXT), commandUnavailable(FLAGS_CLEAR)]).toEqual([NOTHING_FLAGGED, NOTHING_FLAGGED])
    othersChange([{ op: 'updateShape', shape: 'Client', label: 'Browser' }])
    expect([enabled(FLAGS_NEXT), enabled(FLAGS_CLEAR)]).toEqual([true, true])
  })

  it('are found in the list of commands by the words a person would type', () => {
    expect(found('clear flags')[0]).toBe(FLAGS_CLEAR)
    expect(found('next flag')[0]).toBe(FLAGS_NEXT)
    expect(found('flags').slice(0, 2).sort()).toEqual([FLAGS_CLEAR, FLAGS_NEXT].sort())
  })

  it('“Go to the next flag” selects the next changed shape and takes its flag, in the order the changes came', async () => {
    othersChange([{ op: 'updateShape', shape: 'Store', label: 'Database' }, { op: 'addShape', kind: 'box', label: 'Cache 2', layer: 'Base' }])
    expect(flagged()).toEqual(['changed Database', 'added Cache 2'])
    runCommand(FLAGS_NEXT)
    await vi.dynamicImportSettled()
    expect(ui().selection.nodeIds).toEqual(['c'])
    expect(flagged()).toEqual(['added Cache 2'])
    runCommand(FLAGS_NEXT)
    await vi.dynamicImportSettled()
    expect(ui().selection.nodeIds.map((id) => doc().nodes[id].label)).toEqual(['Cache 2'])
    expect(flagged()).toEqual([])
    expect(enabled(FLAGS_NEXT)).toBe(false)
  })

  it('“Go to the next flag” selects a changed connector', () => {
    othersChange([{ op: 'updateConnector', connector: 'bc', label: 'writes' }])
    runCommand(FLAGS_NEXT)
    expect(ui().selection).toEqual({ nodeIds: [], edgeIds: ['bc'] })
    expect(flagged()).toEqual([])
  })

  it('“Go to the next flag” says a change that has no place on the stage in one sentence, and takes it off the count', () => {
    staysOnMid()
    othersChange([{ op: 'removeShape', shapes: ['Cache'] }, { op: 'updateLayer', layer: 'Top', visible: false }, { op: 'updateShape', shape: 'Client', label: 'Browser' }, { op: 'updateLayer', layer: 'Base', visible: false }])
    const said: string[] = []
    for (let left = flagsOf(doc().id).length; left > 0; left--) {
      useUI.setState({ toasts: [] })
      runCommand(FLAGS_NEXT)
      said.push(...toasts())
      expect(flagsOf(doc().id)).toHaveLength(left - 1)
    }
    expect(said.sort()).toEqual(['Removed by an agent: “Cache”.', 'The layer “Base” was hidden by an agent.', 'The layer “Top” was hidden by an agent.', '“Browser” was renamed by an agent. It is on a hidden layer.'])
    expect(ui().selection.nodeIds).toEqual([])
  })

  it('“Go to the next flag” says a decision that others recorded, changed or removed, each in one sentence, and takes it off the count', () => {
    const walked = (ops: readonly unknown[]): string[] => {
      useUI.setState({ toasts: [] })
      othersChange(ops)
      runCommand(FLAGS_NEXT)
      return [...toasts(), ...flagged()]
    }
    expect(walked([{ op: 'setDecision', title: 'Nothing is kept for more than a day' }])).toEqual(['The decision D1 “Nothing is kept for more than a day” was added by an agent.'])
    expect(walked([{ op: 'setDecision', decision: 'D1', state: 'proposed' }])).toEqual(['The decision D1 “Nothing is kept for more than a day” was changed by an agent.'])
    expect(walked([{ op: 'removeDecision', decision: 'D1' }])).toEqual(['Removed by an agent: the decision D1 “Nothing is kept for more than a day”.'])
  })

  it('“Go to the next flag” goes to the first shape or connector that a decision is about, and says the decision there', async () => {
    othersChange([{ op: 'setDecision', title: 'One store for every agent', shapes: ['Store'] }, { op: 'setDecision', title: 'Writes go one way', connectors: ['bc'] }])
    runCommand(FLAGS_NEXT)
    await vi.dynamicImportSettled()
    expect(ui().selection.nodeIds).toEqual(['c'])
    expect([toasts(), flagged()]).toEqual([['The decision D1 “One store for every agent” was added by an agent.'], ['added Writes go one way']])
    useUI.setState({ toasts: [] })
    runCommand(FLAGS_NEXT)
    expect([ui().selection, toasts(), flagged()]).toEqual([{ nodeIds: [], edgeIds: ['bc'] }, ['The decision D2 “Writes go one way” was added by an agent.'], []])
  })

  it('“Go to the next flag” says a decision about a shape on a locked layer in one message: the decision, its title cut shorter, then why its shape was not selected', async () => {
    useDoc.getState().updateLayer('mid', { locked: true })
    othersChange([{ op: 'setDecision', title: 'The cache is read only and nothing but the gateway may write to it', shapes: ['Cache'] }])
    runCommand(FLAGS_NEXT)
    await vi.dynamicImportSettled()
    expect(toasts()).toEqual(['The decision D1 “The cache is read only and nothing but…” was added by an agent. Its shape is on a locked layer: not selected.'])
    expect([ui().selection.nodeIds, flagged()]).toEqual([[], []])
  })

  it('“Go to the next flag” goes into the diagram of the shape that a decision is about; in front of a room, where the stage may not go there, it says the decision alone', async () => {
    freshPage()
    othersChange([{ op: 'setDecision', title: 'Every answer is judged', diagram: 'Inside Client', shapes: ['Evaluator'] }, { op: 'setDecision', title: 'Every question is filtered', diagram: 'Inside Client', shapes: ['Guardrail'] }])
    useUI.setState({ presenting: true })
    runCommand(FLAGS_NEXT)
    expect([toasts(), openWay(doc()), flagged()]).toEqual([['The decision D1 “Every answer is judged” was added by an agent.'], [], ['added Every question is filtered']])
    useUI.setState({ presenting: false, toasts: [] })
    runCommand(FLAGS_NEXT)
    await atRest()
    expect([openWay(doc()), ui().selection.nodeIds, toasts(), flagged()]).toEqual([['a'], ['x'], ['The decision D2 “Every question is filtered” was added by an agent.'], []])
  })

  it('“Go to the next flag” goes into the diagram a changed shape is in; in front of a room, where the stage may not go there, it says the change', async () => {
    freshPage()
    othersChange([{ op: 'updateShape', shape: 'Guardrail', diagram: 'Inside Client', label: 'Filter' }, { op: 'updateShape', shape: 'Evaluator', diagram: 'Inside Client', label: 'Judge' }])
    useUI.setState({ presenting: true })
    runCommand(FLAGS_NEXT)
    expect(toasts()).toEqual(['“Filter” was renamed by an agent. It is in a diagram inside a shape that is not open.'])
    expect([openWay(doc()), flagged()]).toEqual([[], ['changed Judge']])
    useUI.setState({ presenting: false })
    runCommand(FLAGS_NEXT)
    await atRest()
    expect([openWay(doc()), ui().selection.nodeIds, flagged()]).toEqual([['a'], ['y'], []])
  })

  it('“Clear flags” takes every flag, on and off the stage, and says how many', () => {
    staysOnMid()
    othersChange([{ op: 'removeShape', shapes: ['Cache'] }, { op: 'updateShape', shape: 'Client', label: 'Browser' }, { op: 'updateShape', shape: 'Store', label: 'Database' }])
    runCommand(FLAGS_CLEAR)
    expect(flagged()).toEqual([])
    expect(toasts()).toContain('Cleared 3 flags')
  })
})

describe('how a flag goes by the person’s own hand', () => {
  beforeEach(() => {
    othersChange([{ op: 'updateShape', shape: 'Client', label: 'Browser' }, { op: 'updateShape', shape: 'Store', label: 'Database' }, { op: 'updateConnector', connector: 'ab', label: 'asks' }])
  })

  it('takes the flag of what the person selects, shape or connector, and of nothing else', () => {
    select(['a'])
    expect(flagged()).toEqual(['changed Database', 'changed asks (Browser to Route)'])
    select(['b'], ['ab'])
    expect(flagged()).toEqual(['changed Database'])
  })

  it('leaves the flag of what a program selects: an agent points at what it changed', () => {
    const over = programBegins()
    select(['a', 'c'])
    over()
    expect(flagged()).toHaveLength(3)
  })

  it('takes the flag of a shape that is selected already when the person’s press on the stage ends on it', () => {
    const over = programBegins()
    select(['a'])
    over()
    const canvas = document.body.appendChild(document.createElement('canvas'))
    canvas.dispatchEvent(new Event('pointerup', { bubbles: true }))
    canvas.remove()
    expect(flagged()).toEqual(['changed Database', 'changed asks (Browser to Route)'])
  })

  it('takes the flags of a run that the person undoes, and keeps a flag through an Undo of their own later change', () => {
    useDoc.getState().updateNode('a', { position: { x: 40, z: 40 } })
    useDoc.getState().undo()
    expect(flagged()).toHaveLength(3)
    useDoc.getState().undo()
    expect(doc().nodes.a.label).toBe('Client')
    expect(flagged()).toEqual([])
    useDoc.getState().redo()
    expect(flagged()).toEqual([])
  })

  it('takes the flag of a shape the person deletes', () => {
    useDoc.getState().removeNodes(['c'])
    expect(flagged()).toEqual(['changed Browser', 'changed asks (Browser to Route)'])
  })
})

describe('a loop that others added, changed or removed', () => {
  const LOOP = [{ op: 'addLoop', home: 'Client', end: 'Store' }]

  it('is counted as one change, and “Go to the next flag” picks it as a click on its line does and takes its flag', () => {
    othersChange(LOOP)
    expect(flagged()).toEqual(['added Client to Store'])
    select(['b'])
    runCommand(FLAGS_NEXT)
    expect([ui().pickedHomeLoopId, ui().selection]).toEqual(['h1', { nodeIds: [], edgeIds: [] }])
    expect(flagged()).toEqual([])
    expect(toasts()).toEqual([])
  })

  it('in front of a room, where nothing is picked, “Go to the next flag” says the loop in one sentence', () => {
    othersChange(LOOP)
    useUI.setState({ presenting: true })
    runCommand(FLAGS_NEXT)
    expect(ui().pickedHomeLoopId).toBeNull()
    expect(toasts()).toEqual(['The loop from “Client” to “Store” was added by an agent.'])
    expect(flagged()).toEqual([])
  })

  it('“Go to the next flag” says a loop with a shape on a hidden layer, and one that others removed, each in one sentence', () => {
    othersChange([...LOOP, { op: 'addLoop', home: 'Client', end: 'Cache' }])
    othersChange([{ op: 'updateLoop', loop: 'h2', color: '#ff8fb1' }, { op: 'updateLayer', layer: 'Mid', visible: false }, { op: 'removeLoop', loop: 'h1' }])
    const said: string[] = []
    for (let left = flagsOf(doc().id).length; left > 0; left--) {
      useUI.setState({ toasts: [] })
      runCommand(FLAGS_NEXT)
      said.push(...toasts())
    }
    expect(said.sort()).toEqual(['Removed by an agent: the loop from “Client” to “Store”.', 'The layer “Mid” was hidden by an agent.', 'The loop from “Client” to “Cache” was added by an agent. It is on a hidden layer.'])
    expect(ui().pickedHomeLoopId).toBeNull()
  })

  it('“Go to the next flag” goes into the diagram a changed loop is in, by its two shapes', async () => {
    freshPage()
    othersChange([{ op: 'addLoop', home: 'Guardrail', end: 'Evaluator', diagram: 'Inside Client' }])
    expect(flagged()).toEqual(['added Guardrail to Evaluator'])
    runCommand(FLAGS_NEXT)
    await atRest()
    expect([openWay(doc()), [...ui().selection.nodeIds].sort(), flagged()]).toEqual([['a'], ['x', 'y'], []])
  })

  it('a person who picks a flagged loop takes its flag; a program that picks it does not', () => {
    othersChange(LOOP)
    const over = programBegins()
    useUI.getState().pickHomeLoop('h1')
    over()
    expect(flagged()).toEqual(['added Client to Store'])
    useUI.getState().pickHomeLoop(null)
    useUI.getState().pickHomeLoop('h1')
    expect(flagged()).toEqual([])
  })

  it('a press on the stage that ends on a loop that is picked already takes its flag', () => {
    othersChange(LOOP)
    const over = programBegins()
    useUI.getState().pickHomeLoop('h1')
    over()
    const canvas = document.body.appendChild(document.createElement('canvas'))
    canvas.dispatchEvent(new Event('pointerup', { bubbles: true }))
    canvas.remove()
    expect(flagged()).toEqual([])
  })

  it('the flag of a loop goes with the loop that the person removes, and with an Undo that takes the loop back out', () => {
    othersChange(LOOP)
    useDoc.getState().undo()
    expect(flagged()).toEqual([])
    othersChange(LOOP)
    useDoc.getState().removeNodes(['c'])
    expect(flagged()).toEqual([])
  })

  it('says a loop that others removed in the message of what was removed, by its two shapes', async () => {
    othersChange(LOOP)
    runCommand(FLAGS_CLEAR)
    useUI.setState({ toasts: [] })
    othersChange([{ op: 'removeLoop', loop: 'h1' }])
    expect(flagged()).toEqual(['removed Client to Store'])
    await vi.waitFor(() => expect(toasts()).toEqual(['Removed by an agent: the loop from “Client” to “Store”.']))
  })
})

describe('the chip at the top of the stage and the flag on a step’s row', () => {
  const host = document.body.appendChild(document.createElement('div'))
  const root = createRoot(host)
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  const render = (...children: ReturnType<typeof createElement>[]): void => act(() => root.render(createElement('div', null, ...children)))
  const buttons = (): HTMLButtonElement[] => [...host.querySelectorAll<HTMLButtonElement>('.flag-count button')]

  it('is not in the page while nothing is flagged', () => {
    render(createElement(FlagCount))
    expect(host.querySelector('.flag-count')).toBeNull()
  })

  it('says the count and what each press does, with its key, and names itself to a screen reader', () => {
    render(createElement(FlagCount))
    staysOnMid()
    act(() => void othersChange([{ op: 'removeShape', shapes: ['Cache'] }, { op: 'updateShape', shape: 'Client', label: 'Browser' }, { op: 'updateShape', shape: 'Store', label: 'Database' }]))
    const chip = host.querySelector('.flag-count')!
    expect(chip.getAttribute('role')).toBe('group')
    expect(chip.getAttribute('aria-label')).toBe('Changes by others')
    expect(buttons().map((button) => button.getAttribute('aria-label'))).toEqual(['3 changes, 1 not on the stage. Go to the next flag', 'Clear flags, 3'])
    expect(host.querySelector('.flag-count__count')!.textContent).toBe('3 changes, 1 not on the stage')
    expect(buttons().map((button) => button.textContent)).toEqual(['3 changes, 1 not on the stageGo to next', 'Clear flags'])
  })

  it('asks the stage for one drawing as it comes: the flags on the changed shapes keep clear of it', () => {
    render(createElement(FlagCount))
    vi.mocked(invalidate).mockClear()
    act(() => void othersChange([{ op: 'updateShape', shape: 'Client', label: 'Browser' }]))
    expect(invalidate).toHaveBeenCalledTimes(1)
  })

  it('walks with a press on the count and clears with “Clear flags”', async () => {
    render(createElement(FlagCount))
    act(() => void othersChange([{ op: 'updateShape', shape: 'Client', label: 'Browser' }, { op: 'updateShape', shape: 'Store', label: 'Database' }]))
    act(() => buttons()[0].click())
    await vi.dynamicImportSettled()
    expect(ui().selection.nodeIds).toEqual(['a'])
    expect(host.querySelector('.flag-count__count')!.textContent).toBe('1 change')
    act(() => buttons()[1].click())
    expect(host.querySelector('.flag-count')).toBeNull()
  })

  it('puts a small flag on the row of a step others changed, which a press on the row takes', () => {
    const withStory = applyOps(sampleDocument(), [{ op: 'setScenario', scenario: 'The way in', steps: [{ hop: 'ab', say: 'Asked.' }, { hop: 'bc', say: 'Stored.' }] }]).doc
    resetApp(withStory)
    const [first, second] = withStory.factory!.scenarios[0].steps
    const row = (id: string) => createElement('div', { role: 'option', key: id, 'data-step': id }, createElement(StepFlag, { steps: [id] }))
    render(row(first.id), row(second.id))
    expect(host.querySelector(`[${STEP_FLAGS}]`)).toBeNull()
    const reworded: ArchDocument = { ...withStory, factory: { ...withStory.factory!, scenarios: [{ ...withStory.factory!.scenarios[0], steps: [first, { ...second, say: 'Kept.' }] }] } }
    act(() => noteOutsideChange(withStory, reworded, AGENT))
    const flag = host.querySelector(`[${STEP_FLAGS}]`)!
    expect(flag.closest('[data-step]')!.getAttribute('data-step')).toBe(second.id)
    expect(flag.textContent).toBe(', changed by somebody else')
    act(() => (flag.closest('[role="option"]') as HTMLElement).click())
    expect(host.querySelector(`[${STEP_FLAGS}]`)).toBeNull()
    expect(flagsOf(withStory.id)).toEqual([])
  })
})
