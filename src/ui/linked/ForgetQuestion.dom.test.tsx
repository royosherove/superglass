// @vitest-environment jsdom
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { shutdownPersistence } from '../../persistence'
import { freshPage } from '../docTabs/testkit'
import { mount, prepare, unmountAll } from '../factory/build/panel/testkit'
import { TAKES_NO_PRESS_MS } from './firstMoment'
import { askToForget, forgetByAnswer, useForgetQuestion } from './forget'
import { ForgetQuestion } from './ForgetQuestion'
import { FORGET, QUESTION } from './words'

vi.mock('../../samples', async () => (await import('../../persistence/testing/app')).fakeSamplesModule())
vi.mock('./forget', async (importOriginal) => ({ ...(await importOriginal<typeof import('./forget')>()), forgetByAnswer: vi.fn(async () => undefined) }))

/**
 * The question before a kept copy is forgotten: what it shows, that "Keep it" is what Enter and Esc say, and
 * that only a press on "Forget it", after the question's first moment, forgets.
 */

const HOST = `${'a-very-long-name-of-a-host.'.repeat(6)}example`
const ASKED = { address: `https://${HOST}/team/${'plans/'.repeat(30)}payments.superglass.json?token=abc`, host: HOST }

const dialog = (): HTMLElement | null => document.querySelector('[role="dialog"]')
const keep = (): HTMLButtonElement => document.querySelector<HTMLButtonElement>('[data-forget-no]')!
const forget = (): HTMLButtonElement => document.querySelector<HTMLButtonElement>('[data-forget-yes]')!
const isOpen = (): boolean => useForgetQuestion.getState().asked !== null && dialog() !== null

/** A press of the pointer, as a browser tells of one: a click with a press behind it. */
function press(el: Element): void {
  act(() => {
    el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 }))
  })
}

/** Enter on the button that has the focus, as a browser tells of it: a click with no press behind it. */
function enterOn(el: Element): void {
  act(() => {
    el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 0 }))
  })
}

function escape(): void {
  act(() => {
    ;(document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
  })
}

function wait(ms = TAKES_NO_PRESS_MS): void {
  act(() => {
    vi.advanceTimersByTime(ms)
  })
}

beforeEach(() => {
  prepare()
  freshPage()
  vi.useFakeTimers()
  vi.mocked(forgetByAnswer).mockClear()
  mount(<ForgetQuestion />)
})

afterEach(() => {
  act(() => useForgetQuestion.setState({ asked: null }))
  unmountAll()
  vi.useRealTimers()
  shutdownPersistence()
})

describe('the question before a kept copy is forgotten', () => {
  it('is not there until a person asks to forget', () => {
    expect(dialog()).toBeNull()
  })

  it('shows the host on a line of its own and the whole address, however long, and says what goes and what follows', () => {
    act(() => askToForget(ASKED))
    expect(dialog()!.querySelector('.k-dialog__title')!.textContent).toBe(FORGET.title)
    expect(document.querySelector('[data-linked-host]')!.textContent).toBe(HOST)
    expect(document.querySelector('[data-linked-address]')!.textContent).toBe(ASKED.address)
    expect([...dialog()!.querySelectorAll('.linked-ask__body p')].map((line) => line.textContent)).toEqual([FORGET.host, HOST, QUESTION.address, ASKED.address, FORGET.goes, FORGET.after])
    expect([keep().textContent, forget().textContent]).toEqual([FORGET.keep, FORGET.forget])
  })

  it('has "Keep it" under the focus: Enter keeps, at once, and nothing is forgotten', () => {
    act(() => askToForget(ASKED))
    expect(document.activeElement).toBe(keep())
    enterOn(keep())
    expect(isOpen()).toBe(false)
    expect(forgetByAnswer).not.toHaveBeenCalled()
  })

  it('keeps at Esc, at once, and nothing is forgotten', () => {
    act(() => askToForget(ASKED))
    escape()
    expect(isOpen()).toBe(false)
    expect(forgetByAnswer).not.toHaveBeenCalled()
  })

  it('takes no press for its first moment: a press that opened it forgets nothing and closes nothing', () => {
    act(() => askToForget(ASKED))
    wait(TAKES_NO_PRESS_MS - 1)
    press(forget())
    press(keep())
    expect(isOpen()).toBe(true)
    expect(forgetByAnswer).not.toHaveBeenCalled()
    expect(forget().getAttribute('aria-disabled')).toBe('true')
  })

  it('forgets at a press on "Forget it" after that moment, for the address it shows, once', () => {
    act(() => askToForget(ASKED))
    wait()
    expect(forget().getAttribute('aria-disabled')).toBeNull()
    press(forget())
    expect(vi.mocked(forgetByAnswer).mock.calls).toEqual([[ASKED]])
  })

  it('keeps at a press on "Keep it" after that moment', () => {
    act(() => askToForget(ASKED))
    wait()
    press(keep())
    expect(isOpen()).toBe(false)
    expect(forgetByAnswer).not.toHaveBeenCalled()
  })
})
