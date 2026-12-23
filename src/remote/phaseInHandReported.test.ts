// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { applyOps } from '../api/ops'
import { describeView, readViewState } from '../api/view'
import type { ViewState } from '../api/view'
import { resetApp } from '../commands/defs/testkit'
import { presentingStage } from '../commands/presentTestkit'
import { createDocument } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { serializeDocument } from '../model/validate'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { startHolding } from '../ui/phases/hold'
import { startWalking } from '../ui/phases/walk'
import { disconnectFromWorkspace, openWorkspaceDiagram } from './sync'
import { Stream } from './testkit'
import { applyAndTell, currentViewState } from './uiActions'

/*
 * The phase in hand as a tab reports it: its id wherever one is in hand, and beside it that the stage shows
 * every phase wherever no phase holds the stage. The stores, the commands and the one holder of the
 * phase are the app's own; the browser's whole screen and the server are stand-ins.
 */

vi.mock('../export', async () => (await import('../commands/defs/standIns')).exportStandIn())
// The link to the workspace asks more of the persistence than the stand-in of the commands answers: the rest is the app's own.
vi.mock('../persistence', async (original) => ({ ...(await original<typeof import('../persistence')>()), ...(await import('../commands/defs/standIns')).persistenceStandIn() }))
vi.mock('../scene/interaction', async () => (await import('../commands/defs/standIns')).interactionStandIn())

presentingStage(() => {})

/** An orchard drawn in the phases that are named, p1 onward. */
const orchard = (...names: string[]): ArchDocument =>
  applyOps(createDocument('Orchard'), [
    { op: 'addShape', id: 'press', kind: 'box', label: 'Press' },
    { op: 'addShape', id: 'cellar', kind: 'box', label: 'Cellar' },
    ...names.map((name) => ({ op: 'setPhase' as const, name })),
  ]).doc
const THREE = ['Saplings', 'First harvest', 'Cider house']

/** The orchard on the stage of a tab, with the one holder of the phase at work. */
function open(doc = orchard(...THREE), where: Partial<Pick<ViewState, 'appMode' | 'factoryView'>> = {}): string[] {
  resetApp(doc)
  startHolding()
  startWalking()
  useUI.setState({ appMode: 'factory', factoryView: 'build', ...where })
  useUI.getState().showPhase(null)
  return (doc.phases ?? []).map((phase) => phase.id)
}

const reported = (): string | undefined => currentViewState().phase
/** What the tab answers one action, as an agent is told it. */
const did = async (action: Record<string, unknown>): Promise<string> => (await applyAndTell([action]))[0].did
/** The line of the phase in hand in the text that the server makes of this tab's report. */
const lineSaid = (): string | undefined =>
  describeView(readViewState(currentViewState()), useDoc.getState().doc)
    .split('\n')
    .find((line) => line.startsWith('The phase in hand is'))

const HOLDS = [
  ['Basic', { appMode: 'basic' }],
  ['Build', { factoryView: 'build' }],
  ['Story', { factoryView: 'story' }],
  ['Simulate', { factoryView: 'simulate' }],
  ['Observe', { factoryView: 'observe' }],
  ['Phases', { factoryView: 'phases' }],
] as const

describe('the phase in hand in the report of a tab', () => {
  it.each(HOLDS)('in %s the report holds the id of the phase in hand, and nothing with all phases at once', (_name, where) => {
    const [, second] = open(undefined, where)
    expect(reported()).toBeUndefined()
    expect('phase' in currentViewState()).toBe(false)
    useUI.getState().showPhase(second)
    expect(reported()).toBe(second)
    expect('everyPhaseDrawn' in currentViewState()).toBe(false)
    useUI.getState().showPhase(null)
    expect('phase' in currentViewState()).toBe(false)
  })

  it.each([
    ['Bottleneck', 'bottleneck'],
    ['Movie', 'movie'],
  ] as const)('in %s the report holds the phase in hand and says that the stage shows every phase, and the text says both on one line', (_name, factoryView) => {
    const [, second] = open()
    useUI.getState().showPhase(second)
    expect(currentViewState()).toMatchObject({ phase: second })
    expect('everyPhaseDrawn' in currentViewState()).toBe(false)
    useUI.setState({ factoryView })
    expect(currentViewState()).toMatchObject({ phase: second, everyPhaseDrawn: true, shown: null })
    expect(lineSaid()).toBe('The phase in hand is “First harvest”, phase 2 of 3; the stage shows every phase, not this one alone')
    useUI.setState({ factoryView: 'build' })
    expect('everyPhaseDrawn' in currentViewState()).toBe(false)
    expect(lineSaid()).toBe('The phase in hand is “First harvest”, phase 2 of 3')
  })

  it('the report holds none on a drawing with no phases, and none for an id in hand that no phase of the drawing bears', () => {
    open(orchard())
    useUI.getState().showPhase('p2')
    expect('phase' in currentViewState()).toBe(false)
    open()
    useUI.getState().showPhase('p9')
    expect('phase' in currentViewState()).toBe(false)
    expect('everyPhaseDrawn' in currentViewState()).toBe(false)
  })

  it('in Basic while it presents the report says that the stage shows every phase, and no longer when presenting ends', async () => {
    const [, second] = open(undefined, { appMode: 'basic' })
    useUI.getState().showPhase(second)
    expect(await did({ type: 'factory', present: true })).toMatch(/^done/)
    expect(currentViewState()).toMatchObject({ presenting: true, phase: second, everyPhaseDrawn: true })
    expect(lineSaid()).toBe('The phase in hand is “First harvest”, phase 2 of 3; the stage shows every phase, not this one alone')
    expect(await did({ type: 'factory', present: false })).toMatch(/^done/)
    expect(reported()).toBe(second)
    expect('everyPhaseDrawn' in currentViewState()).toBe(false)
  })

  it('while the tab presents in the view Phases the report holds the phase that the slide in hand names, and the text says the phase once, by the slide', async () => {
    const [, second] = open(undefined, { factoryView: 'phases' })
    expect(await did({ type: 'factory', present: true })).toMatch(/^done/)
    expect(await did({ type: 'factory', slide: 2 })).toBe('done. Slide in hand: phase 2 of 3, "First harvest".')
    expect(reported()).toBe(second)
    expect(currentViewState().slides).toMatchObject({ word: 'phase', at: 2, count: 3, name: 'First harvest' })
    const text = describeView(readViewState(currentViewState()), useDoc.getState().doc)
    expect(text).toContain('; slide in hand: phase 2 of 3, "First harvest"')
    expect(lineSaid()).toBeUndefined()
    expect(await did({ type: 'factory', present: false })).toMatch(/^done/)
    expect(lineSaid()).toBe('The phase in hand is “First harvest”, phase 2 of 3')
  })

  it('after a step the report holds the phase that the step named, and the text says it in the same letters', async () => {
    const [first, second] = open()
    const stepped = await did({ type: 'view', phase: { step: 'next' } })
    expect(stepped).toBe('done; the phase in hand is “Saplings”, phase 1 of 3')
    expect(reported()).toBe(first)
    expect(lineSaid()).toBe(`T${stepped.slice('done; t'.length)}`)
    await did({ type: 'view', phase: { step: 'next' } })
    expect(reported()).toBe(second)
  })

  it('says the id in the one field of the phase and in no other field of the report', () => {
    const [, second] = open()
    useUI.getState().showPhase(second)
    expect(Object.entries(currentViewState()).filter(([, value]) => value === second)).toEqual([['phase', second]])
  })
})

describe('a report goes out when the phase that the stage shows changes', () => {
  /** A stand-in for the server that holds the orchard as "orchard" and keeps every report of the view that it is sent. */
  function serverOf(doc: ArchDocument): Array<string | undefined> {
    const phases: Array<string | undefined> = []
    const answer = (body: unknown, status = 200): Response => new Response(JSON.stringify(body), { status })
    Stream.open = []
    vi.stubGlobal('EventSource', Stream)
    vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
      const path = String(input)
      if (path === '/api/health') return answer({ name: 'arch3d' })
      if (path === '/api/diagrams/orchard' && (init?.method ?? 'GET') === 'GET') return answer({ document: JSON.parse(serializeDocument(doc)) as unknown, revision: 1 })
      if (path === '/api/diagrams/orchard/ui') {
        phases.push((JSON.parse(String(init?.body)) as { view: ViewState }).view.phase)
        return answer({})
      }
      return answer({ error: 'Not here.' }, 404)
    })
    return phases
  }
  const settle = async (): Promise<void> => {
    await vi.advanceTimersByTimeAsync(2000)
  }

  afterEach(() => {
    disconnectFromWorkspace()
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('with the phase, with the next one, and with none when every phase is put back while a person holds the shown set', async () => {
    const [first, second] = open()
    vi.useFakeTimers()
    const phases = serverOf(useDoc.getState().doc)
    expect(await openWorkspaceDiagram('orchard')).toBe(true)
    startHolding()
    await settle()
    const before = phases.length
    useUI.getState().showPhase(first)
    await settle()
    useUI.getState().showPhase(second)
    await settle()
    useUI.getState().showOnly(['press'], 'person')
    await settle()
    const held = phases.length
    useUI.getState().showPhase(null)
    await settle()
    expect(phases.slice(before, held).filter((phase, at, all) => phase !== all[at - 1])).toEqual([first, second])
    expect(phases.slice(held)).toEqual([undefined])
  })
})
