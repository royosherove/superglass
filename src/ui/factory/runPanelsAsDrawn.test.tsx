// @vitest-environment jsdom
import { act } from 'react'
import type { ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { openScenario, REDO_DELAY, useRun } from '../../factory'
import { AT_REVIEWER } from '../../factory/bottleneck/testkit'
import { factoryDoc, HOUR } from '../../factory/engine/testkit'
import type { Constraint } from '../../factory/waits'
import { docAsOf } from '../../model/phases'
import type { ArchDocument, ID } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { startStoreSync } from '../../store/sync'
import { useUI } from '../../store/uiStore'
import './bottleneck'
import { Card as BottleneckCard } from './bottleneck/card/Card'
import { BottleneckDock } from './bottleneck/dock/Dock'
import { BottleneckPanel } from './bottleneck/panel/Panel'
import { context, plays, prove, resetSession, tryPlay } from './bottleneck/session'
import { stageOfRun } from './bottleneck/stageNotes'
import { initialBottleneck, useBottleneck } from './bottleneck/store'
import { ObservePanel } from './observe/ObservePanel'
import { startReading } from './observe/reading'
import './simulate'
import { Card as SimulateCard } from './simulate/card/Card'
import { simulateCommands } from './simulate/commands'
import { hint } from './simulate/enter'
import { Panel as SimulatePanel } from './simulate/panel/Panel'
import { initialSimulate, useSimulate } from './simulate/store'
import { whatIfActions } from './whatIfActions'

/*
 * The panels of the views that read a run (Simulate, Observe, Bottleneck) call each shape by the name that the
 * stage draws: under a phase from which on a shape has another name, that name. Each panel says there what it
 * says with no phase, but for the names. What is written into the scenario, copied, or put in the chat is the
 * same with the phase and without it.
 */

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
Element.prototype.scrollIntoView ??= () => {}

const LATER = 'p_later'
/** The names of the file, and those that the later phase draws. No word of a panel holds either. */
const NAMES: Readonly<Record<string, string>> = { 'Post room': 'Mail slot', 'Desk one': 'Second look', 'Shop floor': 'Back yard' }

const asLater = (text: string): string => Object.entries(NAMES).reduce((said, [file, drawn]) => said.replaceAll(file, drawn), text)

let host: HTMLDivElement
let root: Root
let stopSync: () => void
let scenarioId: ID

function settle(): void {
  act(() => void vi.advanceTimersByTime(REDO_DELAY + 50))
  for (let i = 0; i < 400 && useRun.getState().status !== 'ready'; i++) act(() => void vi.advanceTimersByTime(REDO_DELAY + 50))
  expect(useRun.getState().status).toBe('ready')
  act(() => useRun.setState({ constraint: AT_DESK }))
}

/** The bottleneck of that run, written out by hand. */
const AT_DESK: Constraint = { ...AT_REVIEWER, at: 'desk' }

/** Work comes every five minutes to a desk that takes half an hour for each piece, and goes on to a floor. */
function drawing(): ArchDocument {
  const doc = factoryDoc(
    [
      { id: 'post', label: 'Post room', role: 'source', by: 'system', makes: 'task', every: 300 },
      { id: 'desk', label: 'Desk one', role: 'work', by: 'person', workers: 1, takes: 1800, hours: 'always' },
      { id: 'floor', label: 'Shop floor', role: 'work', by: 'code', workers: 4, takes: 60 },
    ],
    [
      { id: 'in', from: 'post', to: 'desk' },
      { id: 'on', from: 'desk', to: 'floor' },
    ],
  )
  doc.phases = [{ id: 'p_first', name: 'First' }, { id: LATER, name: 'Later' }]
  for (const shape of Object.values(doc.nodes)) shape.later = [{ from: LATER, label: NAMES[shape.label] }]
  return doc
}

const showPhase = (phase: string | null): void => {
  act(() => useUI.getState().holdPhase(phase === null ? null : { phase, shapes: Object.keys(docAsOf(useDoc.getState().doc, phase).nodes), gone: [] }))
  settle()
}

function stage(): void {
  act(() => {
    useDoc.getState().setDocument(drawing())
    scenarioId = useDoc.getState().addScenario({
      name: 'A busy morning',
      load: 'stream',
      clock: { day: 0, hour: 9, lasts: 4 * HOUR, seed: 1 },
      starts: [{ at: { node: 'post' }, when: 0, label: 'The first' }],
      changes: [{ target: { node: 'floor' }, set: { takes: 90 } }],
      expects: [{ measure: 'done', at: { node: 'floor' }, is: 'over', value: 5 }],
      whatIfs: [{ id: 'w1', name: 'Quicker', changes: [{ target: { node: 'desk' }, set: { takes: 900 } }] }],
    })
    useUI.getState().setScenario(scenarioId)
    useRun.getState().setMotion('time')
    useRun.getState().wantPart('load')
    useRun.getState().rerun()
  })
  settle()
}

/** What a part of the window says, its spoken names too. */
const said = (): string => [host.textContent, ...[...host.querySelectorAll('[aria-label]')].map((el) => el.getAttribute('aria-label'))].join('\n')

function draw(part: ReactNode): void {
  act(() => root.render(part))
}

beforeAll(() => void (stopSync = startStoreSync()))
afterAll(() => stopSync())

beforeEach(() => {
  vi.useFakeTimers()
  localStorage.clear()
  resetSession()
  useUI.setState({ appMode: 'factory', factoryView: 'bottleneck', scenarioId: null, exporting: false, sidePanel: 'view', selection: { nodeIds: [], edgeIds: [] }, toasts: [] })
  useBottleneck.setState(initialBottleneck)
  useSimulate.setState(initialSimulate)
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  stage()
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  act(() => useUI.getState().holdPhase(null))
  vi.useRealTimers()
})

describe('a panel that reads a run says the names that the phase in hand draws', () => {
  const panels: Array<[string, () => ReactNode, 'simulate' | 'bottleneck', readonly string[]]> = [
    ['the card of Simulate', () => <SimulateCard />, 'simulate', ['Desk one']],
    ['the tab of Simulate', () => <SimulatePanel />, 'simulate', ['Post room', 'Shop floor']],
    ['the card of Bottleneck', () => <BottleneckCard />, 'bottleneck', ['Desk one']],
    ['the tab of Bottleneck', () => <BottleneckPanel />, 'bottleneck', ['Desk one', 'Shop floor']],
    ['the table of Bottleneck', () => <BottleneckDock />, 'bottleneck', ['Desk one']],
  ]
  it.each(panels)('%s', (_, part, view, names) => {
    act(() => useUI.setState({ factoryView: view }))
    act(() => useSimulate.setState({ cardFolded: false }))
    act(() => useBottleneck.setState({ cardUnfolded: true }))
    draw(part())
    const before = said()
    for (const name of names) expect(before).toContain(name)
    showPhase(LATER)
    expect(said()).toBe(asLater(before))
    showPhase(null)
    expect(said()).toBe(before)
  })

  it('the numbers of what is selected on the card of Simulate, with the what-if on the stage', () => {
    act(() => useUI.setState({ factoryView: 'simulate', selection: { nodeIds: ['desk'], edgeIds: [] } }))
    act(() => whatIfActions().putOnStage('w1'))
    settle()
    draw(<SimulateCard />)
    const before = said()
    const line = hint()
    expect(before).toContain('Desk one')
    expect(line).toContain('Desk one')
    showPhase(LATER)
    expect(said()).toBe(asLater(before))
    expect(hint()).toBe(asLater(line ?? ''))
  })

  it('what the what-if on the stage changes, in the tab of Simulate', () => {
    act(() => useUI.setState({ factoryView: 'simulate' }))
    act(() => whatIfActions().putOnStage('w1'))
    settle()
    draw(<SimulatePanel />)
    const before = said()
    expect(before).toContain('Desk one')
    showPhase(LATER)
    expect(said()).toBe(asLater(before))
  })

  it('the title of what is selected in the tab of Observe, a shape and a connector', () => {
    act(() => useUI.setState({ factoryView: 'observe' }))
    const stop = startReading()
    for (const [selection, name] of [
      [{ nodeIds: ['desk'], edgeIds: [] }, 'Desk one'],
      [{ nodeIds: [], edgeIds: ['in'] }, 'Post room to Desk one'],
    ] as const) {
      act(() => useUI.getState().select({ nodeIds: [...selection.nodeIds], edgeIds: [...selection.edgeIds] }))
      draw(<ObservePanel />)
      const before = said()
      expect(before).toContain(name)
      showPhase(LATER)
      expect(said()).toBe(asLater(before))
      showPhase(null)
    }
    act(stop)
  })

  it('the graph by which Bottleneck words its plates', () => {
    const names = (): string[] => [...stageOfRun().graph.stations.values()].map((station) => station.label)
    expect(names()).toEqual(Object.keys(NAMES))
    showPhase(LATER)
    expect(names()).toEqual(Object.values(NAMES))
  })

  it('what Simulate says as it takes a person to a shape', () => {
    act(() => useDoc.getState().updateLayer(useDoc.getState().doc.nodes.desk.layerId, { visible: false }))
    showPhase(LATER)
    act(() => void whatIfActions().selectStation('desk'))
    expect(useUI.getState().toasts.map((toast) => toast.message).join(' ')).toContain('to show Second look.')
  })

  it('why a number cannot be tried on a shape that runs the diagram inside it', () => {
    const takes = simulateCommands().find((command) => command.id === 'simulate.here.slower')
    act(() => {
      const doc = structuredClone(drawing())
      doc.diagrams = { inner: { id: 'inner', name: 'Inside', layers: doc.layers.map((layer) => ({ ...layer, id: 'l_in' })), groundLayerId: 'l_in', nodes: { step: { ...structuredClone(doc.nodes.desk), id: 'step', layerId: 'l_in' } }, edges: {}, views: [] } }
      doc.nodes.desk.explodesTo = 'inner'
      useDoc.getState().setDocument(doc)
      useUI.getState().select({ nodeIds: ['desk'] })
      useUI.getState().holdPhase({ phase: LATER, shapes: ['post', 'desk', 'floor'], gone: [] })
    })
    const why = takes?.meta?.unavailable
    expect(typeof why === 'function' ? why() : why).toMatch(/^Second look runs the diagram inside it\./)
  })
})

describe('what is written, copied or handed on keeps the names of the file', () => {
  /** The scenario without the ids that each edit makes anew. */
  const written = (): string => JSON.stringify({ ...openScenario(), id: '' }).replaceAll(/"id":"[^"]*"/g, '"id":""')

  /** What `act` leaves, once with no phase and once with the later one, each from the same start. */
  async function both(does: () => unknown, reads: () => unknown): Promise<unknown[]> {
    const out: unknown[] = []
    for (const phase of [null, LATER]) {
      act(() => useUI.getState().holdPhase(null))
      stage()
      resetSession()
      useBottleneck.setState(initialBottleneck)
      if (phase) showPhase(phase)
      await act(async () => {
        await does()
      })
      out.push(reads())
    }
    return out
  }

  it('the what-if of each thing to try', async () => {
    for (const { play, offer } of plays().filter((row) => row.offer?.makes === 'whatIf' && row.play.id !== 'prove')) {
      const [plain, later] = await both(() => tryPlay(play.id), written)
      expect(offer).not.toBeNull()
      expect(later, play.id).toBe(plain)
    }
  })

  it('the names of the trials of “Prove it”', async () => {
    const asked = vi.fn(async () => {})
    const [plain, later] = await both(
      async () => {
        asked.mockClear()
        const real = whatIfActions()
        vi.spyOn(real, 'tryTrials').mockImplementation(asked)
        await prove()
      },
      () => JSON.stringify(asked.mock.calls),
    )
    expect(plain).toContain('Trial: Shop floor')
    expect(later).toBe(plain)
  })

  it('the question for the agent, while the row says why by the name that is drawn', () => {
    const asks = (): unknown[] => plays().map((row) => row.offer?.ask ?? null)
    const before = { asks: asks(), why: plays().map((row) => row.offer?.why ?? row.not) }
    expect(JSON.stringify(before.asks)).toContain('Desk one')
    showPhase(LATER)
    expect(asks()).toEqual(before.asks)
    expect(plays().map((row) => row.offer?.why ?? row.not)).toEqual(before.why.map((why) => asLater(why ?? '')))
    expect(context()?.graph.stations.get('desk')?.label).toBe('Desk one')
  })
})
