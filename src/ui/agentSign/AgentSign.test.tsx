// @vitest-environment jsdom
import { act } from 'react'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useUI } from '../../store/uiStore'
import { placeInPage, takeOutOfPage } from '../agent/testing/panelDom'
import { AgentSign } from './AgentSign'
import type { Run, RunState } from './atWork'

/*
 * The sign of an agent at work in a page without layout, on a clock that the cases turn. The chat is a stand-in
 * that makes no request: the newest run of the diagram on the stage, as ./atWork.ts reads it of the chat's store.
 * No agent is asked anything.
 */

const chat = vi.hoisted(() => ({ run: null as Run | null, lean: false, readers: new Set<() => void>() }))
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

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(START)
  vi.stubGlobal('ResizeObserver', class { observe(): void {} disconnect(): void {} })
  chat.run = null
  chat.lean = false
  useUI.setState({ presenting: false, exporting: false, showUI: true, sidePanel: 'design' })
  page = placeInPage()
  act(() => page.root.render(<AgentSign />))
})

afterEach(() => {
  takeOutOfPage(page)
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
    expect([sign()?.tagName, sign()?.textContent, sign()?.getAttribute('title'), sign()?.getAttribute('aria-label')]).toEqual(['BUTTON', 'Agent did not finish0:05', 'Dismiss', 'Agent did not finish. Dismiss'])
    act(() => void sign()!.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })))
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
    expect([...sign()!.children].map((part) => part.getAttribute('aria-hidden'))).toEqual(['true', 'true', 'true'])
  })
})
