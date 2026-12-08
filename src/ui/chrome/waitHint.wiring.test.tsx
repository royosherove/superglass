// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { resetApp } from '../../commands/defs/testkit'
import { connectorLook, stationLook, useRun, waitCard } from '../../factory'
import type { WaitSign } from '../../factory'
import { lineWithReviewer } from '../../factory/engine/testcases'
import { factoryDoc } from '../../factory/engine/testkit'
import type { WaitCard } from '../../factory/waits'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { StatusBar } from '../StatusBar'
import { StageStatus } from './StageStatus'
import { ASK_AGAIN_MS, waitVoiceNow } from './useStatus'

/*
 * What work waits for, in the status bar and for a screen reader (docs/design/ai-factory-toc.md, T2.5 and
 * T2.6): the wiring. A record of the product's engine is on the stage (a line that grows in front of one
 * reviewer); what the stage answers about signs and cards is set by each test, since the bar must say what the
 * stage says and nothing of its own. Whose wait it is and how the sentence is made are waitHint.test.ts.
 */

// The stage's three answers, as they are: wrapped, so that a test can have the stage carry a sign and a card.
vi.mock('../../factory', async (original) => {
  const real = await original<typeof import('../../factory')>()
  return { ...real, stationLook: vi.fn(real.stationLook), connectorLook: vi.fn(real.connectorLook), waitCard: vi.fn(real.waitCard) }
})
const REAL = await vi.importActual<typeof import('../../factory')>('../../factory')

const SETTLE_MS = 150

let host: HTMLDivElement
let root: Root

const hint = () => document.querySelector('.chrome-status__hint')?.textContent ?? null
const region = () => document.querySelector('[data-testid="stage-status"]')?.textContent?.replace(/ $/, '') ?? null
const run = () => useRun.getState()

const sign = (over: Partial<WaitSign> = {}): WaitSign => ({
  sign: 'holds',
  cause: 'closed',
  line: true,
  text: 'closed · 403 wait',
  count: 403,
  keeps: false,
  never: false,
  tone: 'plain',
  pace: false,
  beat: 1,
  past: false,
  ...over,
})

/** What the stage carries from now on: a sign at each of these shapes, a tie on each of these connectors, and their cards. */
function stageCarries(signs: Record<string, WaitSign>, cards: Record<string, WaitCard>, ties: string[] = []): void {
  vi.mocked(stationLook).mockImplementation((id) => ({ ...REAL.stationLook(id), wait: signs[id] }))
  vi.mocked(connectorLook).mockImplementation((id) => ({ ...REAL.connectorLook(id), tie: ties.includes(id) ? { toward: 'to', travel: 0, end: 'bar', never: false } : undefined }))
  vi.mocked(waitCard).mockImplementation((at) => cards['node' in at ? at.node : 'edge' in at ? at.edge : ''] ?? null)
}

/** The scenario's part on the stage, worked out whole, in the view that plays it. */
async function stage(part: 'lead' | 'load'): Promise<void> {
  act(() => useUI.setState({ appMode: 'factory', factoryView: part === 'load' ? 'simulate' : 'build' }))
  act(() => {
    run().setPart(part)
    run().ensure()
  })
  await vi.waitFor(() => expect(run().status).toBe('ready'), { timeout: 20_000, interval: 10 })
  expect(run().run).not.toBeNull()
}

const select = (nodeIds: string[], edgeIds: string[] = []): void => act(() => useUI.getState().select({ nodeIds, edgeIds }))
/** Lets the bar ask again, and the live region settle. */
const wait = (ms: number): void => act(() => void vi.advanceTimersByTime(ms))

const CLOSED: WaitCard = {
  title: 'Reviewer holds up 403',
  lines: ['Closed until Mon 09:00.', '403 pull requests wait in line, the first for 3.6 days: Pull request 12, Pull request 15, Pull request 19 and 400 more.'],
}
const SELECTED = 'Drag to move it. Double-click or press Enter for its options. Drag a dot on its side to connect it.'

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  const spec = lineWithReviewer()
  resetApp(factoryDoc(spec.shapes, spec.connectors))
  useUI.setState({ appMode: 'factory', factoryView: 'simulate', showUI: true, waits: true, tool: 'select', gesture: null, editing: null, viewMode: '2d' })
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  vi.useRealTimers()
  vi.mocked(stationLook).mockImplementation(REAL.stationLook)
  vi.mocked(connectorLook).mockImplementation(REAL.connectorLook)
  vi.mocked(waitCard).mockImplementation(REAL.waitCard)
  act(() => {
    run().pause()
    useUI.setState({ waits: true, factoryView: 'build' })
  })
})

function mount(): void {
  vi.useFakeTimers()
  act(() =>
    root.render(
      <>
        <StatusBar />
        <StageStatus />
      </>,
    ),
  )
}

describe('a selected shape that carries a sign', () => {
  it('the bar says the card’s title and first line as one sentence, and its own sentence for a shape that carries none', async () => {
    await stage('load')
    stageCarries({ reviewer: sign() }, { reviewer: CLOSED })
    mount()
    select(['reviewer'])
    expect(hint()).toBe('Reviewer holds up 403: closed until Mon 09:00.')
    expect(vi.mocked(waitCard).mock.calls.at(-1)).toEqual([{ node: 'reviewer' }])
    select(['agent'])
    expect(hint()).toBe(SELECTED)
    select(['reviewer', 'agent'])
    expect(hint()).not.toContain('holds up')
    select(['reviewer'])
    expect(hint()).toBe('Reviewer holds up 403: closed until Mon 09:00.')
  })

  it('the bar says it also while the keyboard is in a dock that says what its keys do, as Observe opens', async () => {
    await stage('load')
    stageCarries({ reviewer: sign() }, { reviewer: CLOSED })
    mount()
    const ROWS = 'Enter shows it on the diagram. Right arrow opens it.'
    const dock = document.createElement('div')
    dock.tabIndex = 0
    dock.setAttribute('data-status-hint', ROWS)
    document.body.append(dock)
    try {
      act(() => dock.focus())
      // Nothing is selected: the dock says what its keys do.
      expect(hint()).toBe(ROWS)
      // Alt+G selects the shape that holds work up, and the keyboard stays in the dock.
      select(['reviewer'])
      expect(document.activeElement).toBe(dock)
      expect(hint()).toBe('Reviewer holds up 403: closed until Mon 09:00.')
      // A shape that carries no sign, and no shape: the dock speaks again.
      select(['agent'])
      expect(hint()).toBe(ROWS)
      select(['reviewer'])
      expect(hint()).toBe('Reviewer holds up 403: closed until Mon 09:00.')
      select([])
      expect(hint()).toBe(ROWS)
    } finally {
      dock.remove()
    }
  })

  it('a screen reader hears it when the shape is selected, after what was selected, as one message', async () => {
    await stage('load')
    stageCarries({ reviewer: sign() }, { reviewer: CLOSED })
    mount()
    select(['reviewer'])
    wait(SETTLE_MS)
    expect(region()).toMatch(/^.+, selected\. Reviewer holds up 403: closed until Mon 09:00\.$/)
    // A shape that carries no sign is said as it always was.
    select(['agent'])
    wait(SETTLE_MS)
    expect(region()).toMatch(/, selected$/)
    expect(region()).not.toContain('holds up')
    // Selected again, it is said again.
    select(['reviewer'])
    wait(SETTLE_MS)
    expect(region()).toMatch(/, selected\. Reviewer holds up 403: closed until Mon 09:00\.$/)
  })

  it('a count that changes is in the bar within half a second and is never said aloud; a cause that changes is', async () => {
    await stage('load')
    stageCarries({ reviewer: sign() }, { reviewer: CLOSED })
    mount()
    select(['reviewer'])
    wait(SETTLE_MS)
    const heard = region()
    // The load plays on: four more wait, for the same cause. No store says so: the bar asks again by itself.
    stageCarries({ reviewer: sign({ count: 407, text: 'closed · 407 wait' }) }, { reviewer: { ...CLOSED, title: 'Reviewer holds up 407' } })
    wait(ASK_AGAIN_MS)
    expect(hint()).toBe('Reviewer holds up 407: closed until Mon 09:00.')
    wait(4 * ASK_AGAIN_MS)
    expect(region()).toBe(heard)
    // Monday morning: open again, and every place taken. Another cause is news.
    const FULL: WaitCard = { title: 'Reviewer holds up 395', lines: ['Every place is taken until about 09:20.', '395 pull requests wait in line.'] }
    stageCarries({ reviewer: sign({ cause: 'full', count: 395, text: 'full · 395 wait' }) }, { reviewer: FULL })
    wait(ASK_AGAIN_MS + SETTLE_MS)
    expect(hint()).toBe('Reviewer holds up 395: every place is taken until about 09:20.')
    expect(region()).toBe('Reviewer holds up 395: every place is taken until about 09:20.')
    // Nothing waits there any more: the bar's own sentence again, and nothing is said of it.
    stageCarries({}, {})
    wait(ASK_AGAIN_MS + SETTLE_MS)
    expect(hint()).toBe(SELECTED)
    expect(region()).toBe('Reviewer holds up 395: every place is taken until about 09:20.')
  })

  it('a selected connector that carries a tie says the tie’s sentence', async () => {
    await stage('load')
    const edge = Object.keys(useDoc.getState().doc.edges)[0]
    stageCarries({}, { [edge]: { title: 'Coding agent waits for Reviewer', lines: ['Until Mon 09:00, then Reviewer.'] } }, [edge])
    mount()
    select([], [edge])
    expect(hint()).toBe('Coding agent waits for Reviewer: until Mon 09:00, then Reviewer.')
    wait(SETTLE_MS)
    expect(region()).toMatch(/, selected\. Coding agent waits for Reviewer: until Mon 09:00, then Reviewer\.$/)
  })
})

describe('the switch of the signs, Basic, and a stage with no run', () => {
  it('with the signs off the bar is as it was, and a screen reader hears the switch', async () => {
    await stage('load')
    stageCarries({ reviewer: sign() }, { reviewer: CLOSED })
    mount()
    select(['reviewer'])
    wait(SETTLE_MS)
    act(() => useUI.getState().setWaits(false))
    expect(hint()).toBe(SELECTED)
    wait(SETTLE_MS)
    expect(region()).toBe('The signs for waiting work: hidden')
    act(() => useUI.getState().setWaits(true))
    expect(hint()).toBe('Reviewer holds up 403: closed until Mon 09:00.')
    wait(SETTLE_MS)
    // On again: the switch, and what it shows where the person is.
    expect(region()).toBe('The signs for waiting work: shown. Reviewer holds up 403: closed until Mon 09:00.')
  })

  it('Basic says nothing of a run, and neither does AI factory before one is on the stage', async () => {
    stageCarries({ reviewer: sign() }, { reviewer: CLOSED })
    mount()
    select(['reviewer'])
    expect(run().run).toBeNull()
    expect(hint()).toBe(SELECTED)
    expect(waitVoiceNow()).toBeNull()
    vi.useRealTimers()
    await stage('load')
    expect(waitVoiceNow()?.sentence).toBe('Reviewer holds up 403: closed until Mon 09:00.')
    act(() => useUI.setState({ appMode: 'basic' }))
    expect(waitVoiceNow()).toBeNull()
    expect(hint()).toBe(SELECTED)
  })

  it('a stage whose answer throws leaves the bar its own sentence', async () => {
    await stage('load')
    vi.mocked(stationLook).mockImplementation(() => {
      throw new Error('a look that throws')
    })
    mount()
    select(['reviewer'])
    expect(hint()).toBe(SELECTED)
    expect(waitVoiceNow()).toBeNull()
  })
})

describe('the step that rests in Build', () => {
  const HELD = sign({ sign: 'waits', cause: 'answer', line: false, keeps: true, text: 'waits 2.6 days', count: 1 })
  const ASKS: WaitCard = { title: 'Coding agent waits for an answer: 2.6 days so far', lines: ['Its ask stands in line for Reviewer, which is closed until Mon 09:00.', 'Meanwhile it keeps its place.'] }
  const SAID = 'Coding agent waits for an answer: 2.6 days so far. Its ask stands in line for Reviewer, which is closed until Mon 09:00.'

  it('with nothing selected the bar says the wait of the shape the piece of work stands still at, and a screen reader hears it once', async () => {
    await stage('lead')
    mount()
    const before = hint()
    expect(before).not.toContain('waits for')
    // The glide of the step is over: the stage shows the signs. No store says so: the bar asks again by itself.
    stageCarries({ agent: HELD, reviewer: sign({ count: 1, text: 'closed · 1 waits' }) }, { agent: ASKS, reviewer: CLOSED })
    wait(ASK_AGAIN_MS)
    expect(hint()).toBe(SAID)
    wait(SETTLE_MS)
    expect(region()).toBe(SAID)
    // The step rests on: nothing more is said.
    wait(6 * ASK_AGAIN_MS)
    expect(region()).toBe(SAID)
    // The next step: the piece of work has passed the wait, and its signs stay on the drawing, still.
    stageCarries({ agent: { ...HELD, past: true }, reviewer: sign({ count: 1, past: true }) }, { agent: ASKS, reviewer: CLOSED })
    wait(ASK_AGAIN_MS + SETTLE_MS)
    expect(hint()).toBe(before)
    expect(region()).toBe(SAID)
  })

  it('a selected shape speaks for itself there, and Story leaves the wait to its caption', async () => {
    await stage('lead')
    stageCarries({ agent: HELD, reviewer: sign({ count: 1 }) }, { agent: ASKS, reviewer: CLOSED })
    mount()
    expect(hint()).toBe(SAID)
    select(['reviewer'])
    expect(hint()).toBe('Reviewer holds up 403: closed until Mon 09:00.')
    select(['tickets'])
    expect(hint()).not.toContain('waits for')
    select([])
    expect(hint()).toBe(SAID)
    act(() => useUI.getState().setFactoryView('story'))
    expect(hint()).not.toContain('waits for')
  })
})
