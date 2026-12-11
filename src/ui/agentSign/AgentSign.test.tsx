// @vitest-environment jsdom
import { act } from 'react'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useUI } from '../../store/uiStore'
import { placeInPage, takeOutOfPage } from '../agent/testing/panelDom'
import { AgentSign } from './AgentSign'
import type { Run, RunState } from './atWork'
import { useTailStore } from './tail'
import type { Tail } from './tail'

/*
 * The sign of an agent at work in a page without layout, on a clock that the cases turn. The chat is a stand-in
 * that makes no request: the newest run of the diagram on the stage, as ./atWork.ts reads it of the chat's store,
 * and what ./tail.ts knows of what that run did. No stream is opened and no agent is asked anything.
 */

const chat = vi.hoisted(() => ({ run: null as Run | null, tail: { lines: [], why: null, known: false } as Tail, hear: vi.fn(), stage: 1280, lean: false, readers: new Set<() => void>() }))
vi.mock('./tail', async (original) => {
  const { useSyncExternalStore } = await import('react')
  const subscribe = (reader: () => void) => {
    chat.readers.add(reader)
    return () => void chat.readers.delete(reader)
  }
  return { ...(await original<typeof import('./tail')>()), useTail: () => useSyncExternalStore(subscribe, () => chat.tail), hear: chat.hear }
})
vi.mock('./atWork', async (original) => {
  const { useSyncExternalStore } = await import('react')
  const subscribe = (reader: () => void) => {
    chat.readers.add(reader)
    return () => void chat.readers.delete(reader)
  }
  return { ...(await original<typeof import('./atWork')>()), useRunHere: () => useSyncExternalStore(subscribe, () => chat.run) }
})
vi.mock('../../store/shellChoice', async (original) => ({ ...(await original<typeof import('../../store/shellChoice')>()), useLeanInUse: () => chat.lean, leanInUse: () => chat.lean }))
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const START = 1_700_000_000_000
let page: { host: HTMLDivElement; root: Root }
let runs = 0
const sign = () => page.host.querySelector<HTMLElement>('[data-testid="agent-sign"]')
const heard = () => page.host.querySelector('[data-testid="agent-sign-heard"]')?.textContent ?? null
/** The clock turns, half a second at a time: the page draws between two of its own timers, as it does in a browser. */
const wait = (ms: number): void => {
  for (let left = ms; left > 0; left -= 500) act(() => void vi.advanceTimersByTime(Math.min(500, left)))
}
/** Something that the sign reads changes, and the sign looks: its look is a timer's, due at once. */
const changes = (change: () => void): void => {
  act(change)
  act(() => void vi.advanceTimersByTime(0))
}
/** The chat's newest run changes, and tells who reads it. */
const chatSays = (run: Run | null) =>
  changes(() => {
    chat.run = run
    for (const reader of [...chat.readers]) reader()
  })
/** The interface changes: what is shown, who presents, which tab of the side panel is in front. */
const interfaceTurns = (to: Partial<ReturnType<typeof useUI.getState>>) => changes(() => useUI.setState(to))
/** A new run begins now. */
const begins = (): Run => {
  const run: Run = { key: `run-${(runs += 1)}`, began: Date.now(), state: 'working' }
  chatSays(run)
  return run
}
const turns = (run: Run, state: RunState) => chatSays({ ...run, state })
/** What is known of what the run did changes, and tells who reads it. */
const tailSays = (tail: Partial<Tail>) =>
  changes(() => {
    chat.tail = { ...chat.tail, ...tail }
    for (const reader of [...chat.readers]) reader()
  })
const row = () => sign()?.querySelector<HTMLElement>('.agent-sign__row') ?? null
const lines = () => [...(sign()?.querySelectorAll('.agent-sign__lines > li') ?? [])].map((line) => line.textContent)
const mark = () => row()?.querySelector('.agent-sign__mark') ?? null
const named = () => [row()?.tagName, row()?.getAttribute('title'), row()?.getAttribute('aria-label'), row()?.getAttribute('aria-expanded')]
const press = () => act(() => void row()!.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })))
const escOnTheRow = () => act(() => void row()!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })))
/** A run that the command line started, and one of another tab, as the server's news gives them. */
const ofTheCommandLine = (): Run => ({ key: 'describe-1@1', began: Date.now() - 20_000, state: 'working', told: true, hears: 'describe-1', from: 'command' })
/** The tab goes to the background, or comes to the front again. */
const pageIs = (state: DocumentVisibilityState) =>
  changes(() => {
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue(state)
    document.dispatchEvent(new Event('visibilitychange'))
  })
const ofAnotherTab = (): Run => ({ key: 'c7@1', began: Date.now() - 20_000, state: 'working', told: true, hears: 'c7', from: 'page' })

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(START)
  vi.stubGlobal('ResizeObserver', class { observe(): void {} disconnect(): void {} })
  chat.run = null
  chat.tail = { lines: [], why: null, known: false }
  chat.stage = 1280
  chat.hear.mockClear()
  chat.lean = false
  useTailStore.setState({ chosen: new Map(), quiet: false, offered: null, heard: null })
  useUI.setState({ presenting: false, exporting: false, showUI: true, sidePanel: 'design' })
  page = placeInPage()
  // The page has no layout: the stage says its own width, which decides whether the card may unfold.
  page.host.getBoundingClientRect = () => new DOMRect(0, 0, chat.stage, 720)
  act(() => page.root.render(<AgentSign />))
})

afterEach(() => {
  takeOutOfPage(page)
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('the sign of an agent at work over the diagram', () => {
  it('comes 400 ms after the agent began, says Agent at work and counts the time', () => {
    expect(sign()).toBeNull()
    begins()
    wait(399)
    expect(sign()).toBeNull()
    wait(1)
    expect([sign()?.tagName, sign()?.textContent, sign()?.getAttribute('data-state')]).toEqual(['DIV', 'Agent at work0:00', 'working'])
    wait(6600)
    expect(sign()?.querySelector('.agent-sign__clock')?.textContent).toBe('0:07')
    wait(753_000)
    expect(sign()?.textContent).toBe('Agent at work12:40')
  })

  it('does not come at all for a run that ended sooner than 400 ms', () => {
    const run = begins()
    wait(300)
    turns(run, 'done')
    wait(10_000)
    expect([sign(), heard()]).toEqual([null, ''])
  })

  it.each([
    ['done', 'Agent is done'],
    ['stopped', 'Agent was stopped'],
  ] as const)('stays 4 s with how it ended (%s), its clock still, then leaves', (how, words) => {
    const run = begins()
    wait(3000)
    turns(run, how)
    expect([sign()?.textContent, sign()?.getAttribute('data-state')]).toEqual([`${words}0:03`, how])
    wait(3999)
    expect(sign()?.textContent).toBe(`${words}0:03`)
    wait(1)
    expect(sign()).toBeNull()
  })

  it('says Stopping the agent from the press on Stop to the end', () => {
    const run = begins()
    wait(2000)
    turns(run, 'stopping')
    wait(1000)
    expect(sign()?.textContent).toBe('Stopping the agent0:03')
  })

  it('a failure stays until it is pressed: only then is the sign a button', () => {
    const run = begins()
    wait(5000)
    turns(run, 'failed')
    wait(600_000)
    expect([sign()?.textContent, ...named()]).toEqual(['Agent did not finish0:05', 'BUTTON', 'Dismiss', 'Agent did not finish. Dismiss', null])
    press()
    expect(sign()).toBeNull()
  })

  it('a failure leaves when the chat is shown, and when the next run begins', () => {
    const first = begins()
    wait(5000)
    turns(first, 'failed')
    expect(sign()).not.toBeNull()
    interfaceTurns({ sidePanel: 'agent' })
    expect(sign()).toBeNull()

    interfaceTurns({ sidePanel: 'design' })
    const second = begins()
    wait(5000)
    turns(second, 'failed')
    expect(sign()?.textContent).toBe('Agent did not finish0:05')
    begins()
    expect(sign()).toBeNull()
    wait(400)
    expect(sign()?.textContent).toBe('Agent at work0:00')
  })

  it('a failure with the chat on screen stays 4 s, as the other ends do', () => {
    interfaceTurns({ sidePanel: 'agent' })
    const run = begins()
    wait(5000)
    turns(run, 'failed')
    wait(3999)
    expect(sign()?.textContent).toBe('Agent did not finish0:05')
    wait(1)
    expect(sign()).toBeNull()
  })

  it('is drawn in the simple interface for a run that this tab did not start: no line says that one', () => {
    chat.lean = true
    chatSays({ key: 'describe-1@1', began: Date.now() - 20_000, state: 'working', told: true })
    expect(sign()?.textContent).toBe('Agent at work0:20')
    chatSays(null)
    expect(sign()).toBeNull()
  })

  it('stands at once, with the time it has run, for a run that began before this tab heard of it', () => {
    chatSays({ key: 'describe-1@1', began: Date.now() - 62_000, state: 'working', told: true })
    expect(sign()?.textContent).toBe('Agent at work1:02')
    wait(1000)
    expect(sign()?.textContent).toBe('Agent at work1:03')
  })

  it('waits a minute at the most for its next look, also where the computer’s clock was put back by a month', () => {
    begins()
    wait(1000)
    vi.setSystemTime(Date.now() - 30 * 86_400_000)
    const timers = vi.spyOn(globalThis, 'setTimeout')
    wait(2000)
    expect(timers.mock.calls.filter(([, delay]) => (delay ?? 0) > 60_000)).toEqual([])
    expect(timers.mock.calls.length).toBeLessThan(50)
    timers.mockRestore()
  })

  it('is not on the page while someone presents or a picture is taken, and is back after', () => {
    begins()
    wait(1000)
    for (const bare of [{ presenting: true }, { exporting: true }]) {
      interfaceTurns(bare)
      expect([sign(), heard()]).toEqual([null, ''])
      interfaceTurns({ presenting: false, exporting: false })
      expect(sign()?.textContent).toBe('Agent at work0:01')
    }
  })

  it('does not come while someone presents, and comes at once when they stop', () => {
    interfaceTurns({ presenting: true })
    begins()
    wait(5000)
    expect(sign()).toBeNull()
    interfaceTurns({ presenting: false })
    expect(sign()?.textContent).toBe('Agent at work0:05')
  })

  it('stands with the interface hidden, and with the chat in front', () => {
    interfaceTurns({ showUI: false })
    begins()
    wait(400)
    expect(sign()?.textContent).toBe('Agent at work0:00')
    interfaceTurns({ showUI: true, sidePanel: 'agent' })
    expect(sign()?.textContent).toBe('Agent at work0:00')
  })

  it('is not drawn where the simple interface’s line says Agent at work for the same run, and is drawn there with the interface hidden', () => {
    chat.lean = true
    const run = begins()
    wait(5000)
    expect(sign()).toBeNull()
    interfaceTurns({ showUI: false })
    expect(sign()?.textContent).toBe('Agent at work0:05')
    interfaceTurns({ showUI: true })
    expect(sign()).toBeNull()
    turns(run, 'done')
    expect(sign()?.textContent).toBe('Agent is done0:05')
  })

  it('tells a screen reader the start and the end once, and never the clock', () => {
    const said: (string | null)[] = [heard()]
    const hear = () => void (said[said.length - 1] !== heard() && said.push(heard()))
    const run = begins()
    for (let second = 0; second < 8; second += 1) {
      wait(500)
      hear()
    }
    turns(run, 'stopping')
    hear()
    turns(run, 'done')
    hear()
    wait(4000)
    hear()
    expect(said).toEqual(['', 'The agent is at work on this diagram.', 'The agent is done.', ''])
    expect(page.host.querySelector('[data-testid="agent-sign-heard"]')?.getAttribute('aria-live')).toBe('polite')
  })

  it('hides its words and its clock from a screen reader, which hears the sentences instead', () => {
    begins()
    wait(400)
    expect([...row()!.children].map((part) => part.getAttribute('aria-hidden'))).toEqual(['true', 'true', 'true'])
  })
})

describe('the card of the sign: the last things that the agent did', () => {
  const DID = ['Read a.ts', 'Read b.ts', 'Added a shape']

  it('a press on the sign at work unfolds a card with the last three things done above the row, the newest last, and a second press folds it', () => {
    tailSays({ lines: DID, known: true })
    begins()
    wait(400)
    expect([lines(), ...named()]).toEqual([[], 'BUTTON', 'Show what it is doing', 'Agent at work. Show what it is doing', 'false'])
    press()
    expect([lines(), ...named()]).toEqual([DID, 'BUTTON', 'Hide what it is doing', 'Agent at work. Hide what it is doing', 'true'])
    expect([sign()?.hasAttribute('data-unfolded'), sign()?.lastElementChild === row()]).toEqual([true, true])
    press()
    wait(5000)
    expect([lines(), sign()?.hasAttribute('data-unfolded'), row()?.getAttribute('aria-expanded')]).toEqual([[], false, 'false'])
  })

  it('moves on as the agent works, and shows the row alone at the card’s width before the first thing is done', () => {
    tailSays({ lines: [], known: true })
    begins()
    wait(400)
    press()
    expect([sign()?.hasAttribute('data-unfolded'), sign()?.querySelector('.agent-sign__lines')]).toEqual([true, null])
    tailSays({ lines: ['Read a.ts'] })
    expect(lines()).toEqual(['Read a.ts'])
    tailSays({ lines: ['Read b.ts', 'Added a shape', 'Read d.ts'] })
    expect(lines()).toEqual(['Read b.ts', 'Added a shape', 'Read d.ts'])
  })

  it('a line is a text of its own on the page, never markup, and no name or tip is made of it', () => {
    tailSays({ lines: ['<img src=x onerror=alert(1)>', 'Read \\u202etxt.exe'], known: true })
    begins()
    wait(400)
    press()
    expect(lines()).toEqual(['<img src=x onerror=alert(1)>', 'Read \\u202etxt.exe'])
    expect([sign()!.querySelector('img'), sign()!.querySelectorAll('.agent-sign__lines > li > *').length]).toEqual([null, 0])
    expect(sign()!.outerHTML.match(/(title|aria-label)="[^"]*(onerror|txt\.exe)/)).toBeNull()
  })

  it('Esc on the sign folds the card and goes no further; on a folded sign Esc is left to the stage', () => {
    const reached: string[] = []
    const stage = (event: KeyboardEvent): void => void reached.push(event.key)
    document.addEventListener('keydown', stage)
    tailSays({ lines: DID, known: true })
    begins()
    wait(400)
    press()
    escOnTheRow()
    expect([lines(), reached]).toEqual([[], []])
    escOnTheRow()
    expect(reached).toEqual(['Escape'])
    document.removeEventListener('keydown', stage)
  })

  it('is unfolded as it comes for a run that the command line started and listens to that chat while its card shows; folded, it hangs up; a press brings it back', () => {
    tailSays({ lines: ['Read a.ts'], known: true })
    const run = ofTheCommandLine()
    chatSays(run)
    expect([lines(), named()[2]]).toEqual([['Read a.ts'], 'Agent at work. Hide what it is doing'])
    expect(chat.hear.mock.lastCall).toEqual([{ key: run.key, hears: 'describe-1' }])
    press()
    expect([lines(), chat.hear.mock.lastCall]).toEqual([[], [null]])
    wait(5000)
    expect(lines()).toEqual([])
    press()
    expect([lines(), chat.hear.mock.lastCall]).toEqual([['Read a.ts'], [{ key: run.key, hears: 'describe-1' }]])
    chatSays(null)
    expect([sign(), chat.hear.mock.lastCall]).toEqual([null, [null]])
  })

  it('a run of another tab is folded as it comes and opens no stream, until a press unfolds its card', () => {
    tailSays({ lines: ['Read a.ts'], known: true })
    const run = ofAnotherTab()
    chatSays(run)
    expect([lines(), row()?.tagName, row()?.getAttribute('aria-expanded')]).toEqual([[], 'BUTTON', 'false'])
    expect(chat.hear.mock.calls.every(([heard]) => heard === null)).toBe(true)
    press()
    expect([lines(), chat.hear.mock.lastCall]).toEqual([['Read a.ts'], [{ key: run.key, hears: 'c7' }]])
  })

  it('a card that opened by itself and was folded stays folded for the next run of the command line, until a press', () => {
    tailSays({ lines: ['Read a.ts'], known: true })
    const first = ofTheCommandLine()
    chatSays(first)
    press()
    chatSays(null)
    chatSays({ ...first, key: 'describe-1@2' })
    expect([lines(), row()?.getAttribute('aria-expanded'), chat.hear.mock.lastCall]).toEqual([[], 'false', [null]])
    press()
    expect(lines()).toEqual(['Read a.ts'])
  })

  it('hangs up while the page is hidden, its lines left as they stand, and listens again when the page is seen', () => {
    tailSays({ lines: ['Read a.ts'], known: true })
    const run = ofTheCommandLine()
    chatSays(run)
    pageIs('hidden')
    expect([lines(), chat.hear.mock.lastCall]).toEqual([['Read a.ts'], [null]])
    pageIs('visible')
    expect(chat.hear.mock.lastCall).toEqual([{ key: run.key, hears: 'describe-1' }])
  })

  it('this tab’s own run is folded until asked, and opens no stream folded or unfolded', () => {
    tailSays({ lines: DID, known: true })
    begins()
    wait(400)
    expect(lines()).toEqual([])
    press()
    expect(lines()).toEqual(DID)
    expect(chat.hear.mock.calls.every(([run]) => run === null)).toBe(true)
  })

  it('says Agent at work where the chat cannot be listened to: no button, no line', () => {
    chatSays(ofTheCommandLine())
    expect([sign()?.textContent, row()?.tagName, lines(), sign()?.hasAttribute('data-unfolded')]).toEqual(['Agent at work0:20', 'DIV', [], false])
    expect(chat.hear.mock.calls.every(([run]) => run === null)).toBe(true)
  })

  it('on a stage under 600 px wide the card does not unfold: the sign at work is no button, and a press on a failure lets it go', () => {
    chat.stage = 390
    tailSays({ lines: DID, why: 'The agent ended with code 2', known: true })
    const run = begins()
    wait(400)
    expect([row()?.tagName, lines(), useTailStore.getState().offered, mark()]).toEqual(['DIV', [], null, null])
    turns(run, 'failed')
    expect([...named(), mark()]).toEqual(['BUTTON', 'Dismiss', 'Agent did not finish. Dismiss', null, null])
    press()
    expect(sign()).toBeNull()
  })

  it('on a stage under 600 px wide no stream is opened for the command line’s run, not even before the stage is measured', () => {
    chat.stage = 599
    tailSays({ lines: ['Read a.ts'], known: true })
    chatSays(ofTheCommandLine())
    expect([row()?.tagName, lines()]).toEqual(['DIV', []])
    expect(chat.hear.mock.calls.every(([heard]) => heard === null)).toBe(true)
  })

  it('the keyboard stays on the sign when a press stops doing anything: its row is then a button that does nothing, and is no button once the keyboard has left', () => {
    tailSays({ lines: DID, known: true })
    const run = begins()
    wait(400)
    act(() => row()!.focus())
    turns(run, 'done')
    expect([document.activeElement === row(), row()?.tagName, row()?.getAttribute('aria-disabled'), row()?.getAttribute('title'), row()?.getAttribute('aria-label')]).toEqual([true, 'BUTTON', 'true', null, 'Agent is done'])
    press()
    escOnTheRow()
    expect([sign()?.getAttribute('data-state'), lines()]).toEqual(['done', []])
    act(() => row()!.blur())
    expect(row()?.tagName).toBe('DIV')
  })

  it('a press on the sign of a failure shows why: the last things done and the failure’s sentence; a second press lets it go', () => {
    tailSays({ lines: ['Read a.ts'], known: true })
    const run = begins()
    wait(5000)
    tailSays({ why: 'The agent ended with code 2' })
    turns(run, 'failed')
    wait(600_000)
    expect([sign()?.textContent, ...named()]).toEqual(['Agent did not finish0:05', 'BUTTON', 'Show why', 'Agent did not finish. Show why', 'false'])
    press()
    expect([lines(), ...named()]).toEqual([['Read a.ts', 'The agent ended with code 2'], 'BUTTON', 'Dismiss', 'Agent did not finish. Dismiss', 'true'])
    press()
    expect(sign()).toBeNull()
  })

  it('a failure whose card was unfolded while the agent worked shows why at once, and Esc lets it go', () => {
    tailSays({ lines: ['Read a.ts'], known: true })
    const run = begins()
    wait(400)
    press()
    tailSays({ why: 'The agent ended with code 2' })
    turns(run, 'failed')
    expect(lines()).toEqual(['Read a.ts', 'The agent ended with code 2'])
    escOnTheRow()
    expect(sign()).toBeNull()
  })

  it('Agent is done and Agent was stopped are no button, and a card that was unfolded stays for them', () => {
    tailSays({ lines: DID, known: true })
    const run = begins()
    wait(400)
    press()
    turns(run, 'done')
    expect([row()?.tagName, lines(), row()?.textContent]).toEqual(['DIV', DID, 'Agent is done0:00'])
  })

  it('a sign that a press unfolds or folds shows a small mark in its row, which a screen reader does not hear; once why is shown the next press lets the sign go, and the mark is gone', () => {
    tailSays({ lines: DID, known: true })
    const run = begins()
    wait(400)
    expect([mark()?.tagName, mark()?.getAttribute('aria-hidden'), mark()?.textContent, row()?.lastElementChild === mark()]).toEqual(['SPAN', 'true', '', true])
    press()
    expect(mark()).not.toBeNull()
    press()
    tailSays({ why: 'The agent ended with code 2' })
    turns(run, 'failed')
    expect([named()[1], mark() !== null]).toEqual(['Show why', true])
    press()
    expect([named()[1], mark()]).toEqual(['Dismiss', null])
  })

  it('no mark where a press does nothing: Agent is done, and a chat that cannot be heard', () => {
    tailSays({ lines: DID, known: true })
    const run = begins()
    wait(400)
    turns(run, 'done')
    expect([row()?.tagName, mark()]).toEqual(['DIV', null])
    tailSays({ known: false })
    begins()
    wait(400)
    expect([row()?.tagName, mark()]).toEqual(['DIV', null])
  })

  it('why the run did not finish is the one line that may wrap: it is marked for the sheet', () => {
    tailSays({ lines: ['Read a.ts'], why: 'The agent ended with code 2', known: true })
    const run = begins()
    wait(400)
    press()
    turns(run, 'failed')
    expect([...sign()!.querySelectorAll('.agent-sign__lines > li')].map((line) => line.className)).toEqual(['', 'agent-sign__why'])
  })

  it('offers the command a card only while a sign that a press unfolds is on the page', () => {
    tailSays({ lines: DID, known: true })
    const run = begins()
    expect(useTailStore.getState().offered).toBeNull()
    wait(400)
    expect(useTailStore.getState().offered).toBe(run.key)
    interfaceTurns({ presenting: true })
    expect(useTailStore.getState().offered).toBeNull()
  })

  it('speaks no line: the lines are a plain list, and the polite region says its sentence of the start alone', () => {
    tailSays({ lines: DID, known: true })
    begins()
    wait(400)
    press()
    tailSays({ lines: ['Read z.ts'] })
    expect(heard()).toBe('The agent is at work on this diagram.')
    expect([sign()!.querySelector('[aria-live]'), sign()!.querySelector('[role]'), sign()!.querySelector('.agent-sign__lines')?.tagName]).toEqual([null, null, 'OL'])
  })
})
