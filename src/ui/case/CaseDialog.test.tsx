// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { example, NORTHWIND } from '../../factory/case/testkit'
import { factoryOf } from '../../model/factory'
import { todayOf } from '../../model/today'
import type { Today } from '../../model/today'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { DISCARD } from '../decisions/words'
import { CaseDialog } from './CaseDialog'
import { NOT_KEPT, notTakenSays } from './words'

/**
 * The dialog "Business case…" in a DOM without layout, on the real stores: a typed number is never left in
 * silence, by a key or by the pointer, and a number the page cannot take is refused at its field. The page
 * itself is seen in the running app (e2e/deliver-case.spec.ts): here the clock stands still and no run is made.
 */

let host: HTMLDivElement
let root: Root

const part = <T extends HTMLElement = HTMLElement>(name: string) => document.querySelector<T>(`[data-case="${name}"]`)
const isOpen = () => useUI.getState().dialog === 'case'
const asks = () => part('asks')!.textContent
const inFile = () => todayOf(factoryOf(useDoc.getState().doc))
const field = (name: string) => part<HTMLInputElement>(name)!.value

/** The three ways out of the dialog that are no button of its foot. */
const WAYS = {
  Esc: () => void part('leadTime')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })),
  'the "x"': () => document.querySelector<HTMLElement>('.k-dialog__head button')!.click(),
  'a press beside the dialog': () => void document.querySelector('.k-scrim')!.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true })),
} as const
const WAY_NAMES = Object.keys(WAYS) as Array<keyof typeof WAYS>
const leaveBy = (way: keyof typeof WAYS) => act(WAYS[way])

/** Types into a field as a person does: the browser's own setter, then the event React listens for. */
function type(name: string, words: string): void {
  const input = part<HTMLInputElement>(name)!
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
  act(() => {
    setter.call(input, words)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

/** Opens the dialog on the example; `today`: what its file holds, none at first. */
function open(today: Today | null = null): void {
  act(() => {
    useDoc.getState().setDocument(example('ai-software-factory', today))
    useUI.getState().openDialog('case')
  })
}

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  ;(globalThis as { ResizeObserver?: unknown }).ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  vi.useFakeTimers()
  useUI.setState({ appMode: 'factory', dialog: null })
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => root.render(<CaseDialog />))
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  vi.useRealTimers()
})

describe('leaving the business case', () => {
  it.each(WAY_NAMES)('with nothing typed %s closes at once', (way) => {
    open()
    leaveBy(way)
    expect(isOpen()).toBe(false)
  })

  it.each(WAY_NAMES)('with three numbers typed %s asks once, the numbers stand and nothing is written', (way) => {
    open()
    type('leadTime', '9 days')
    type('perDay', '3')
    type('costPerDone', '410')
    leaveBy(way)
    expect(isOpen()).toBe(true)
    expect(asks()).toBe(`${NOT_KEPT} ${DISCARD}`)
    expect(['leadTime', 'perDay', 'costPerDone'].map(field)).toEqual(['9 days', '3', '410'])
    expect(inFile()).toEqual({})
  })

  it('a text no field takes is typed work too: it is asked about, not dropped', () => {
    open()
    type('perDay', 'three')
    leaveBy('the "x"')
    expect(isOpen()).toBe(true)
    expect(asks()).toContain(NOT_KEPT)
    expect(field('perDay')).toBe('three')
  })

  it('asked a second time it closes, and nothing is written', () => {
    open()
    type('leadTime', '9 days')
    leaveBy('Esc')
    leaveBy('Esc')
    expect(isOpen()).toBe(false)
    expect(inFile()).toEqual({})
  })

  it('"Discard them" puts the form back as the file has it, and Esc then closes', () => {
    open(NORTHWIND)
    type('leadTime', '12 days')
    leaveBy('a press beside the dialog')
    act(() => part('discard')!.click())
    expect(field('leadTime')).toBe('9 days')
    expect(asks()).toBe('')
    leaveBy('Esc')
    expect(isOpen()).toBe(false)
    expect(inFile()).toEqual(NORTHWIND)
  })

  it('going on typing answers the question, and the next Esc asks again', () => {
    open()
    type('leadTime', '9 days')
    leaveBy('Esc')
    type('perDay', '3')
    expect(asks()).toBe('')
    leaveBy('Esc')
    expect(isOpen()).toBe(true)
    expect(asks()).toContain(NOT_KEPT)
  })

  it('what reads as the file\'s own number is no typed work: Esc closes at once', () => {
    open(NORTHWIND)
    type('leadTime', '216 h')
    leaveBy('Esc')
    expect(isOpen()).toBe(false)
  })

  it('a kept number that the page shows rounded opens as itself: with nothing typed Esc closes at once, and "Done" writes nothing', () => {
    const kept = { leadTime: 40 * 3600, costPerDone: 1250.75 }
    open(kept)
    expect([field('leadTime'), field('costPerDone')]).toEqual(['40 h', '$1,250.75'])
    leaveBy('Esc')
    expect(isOpen()).toBe(false)

    open(kept)
    const before = useDoc.getState().doc
    act(() => part('done')!.click())
    expect(useDoc.getState().doc).toBe(before)
    expect(inFile()).toEqual(kept)
  })

  it('"Done" keeps the numbers in the file and closes with no question', () => {
    open()
    type('leadTime', '9 days')
    act(() => part('done')!.click())
    expect(isOpen()).toBe(false)
    expect(inFile()).toEqual({ leadTime: 9 * 86_400 })
  })
})

describe('a number the page cannot take', () => {
  it('is refused at its field in a sentence that says the bound, and in the foot; nothing can be kept or saved', () => {
    open()
    type('leadTime', '400 days')
    const says = 'The most this field takes is 366 days.'
    expect(document.querySelector('.case__numbers')!.textContent).toContain(says)
    expect(part('leadTime')!.getAttribute('aria-invalid')).toBe('true')
    expect(part('reason')!.textContent).toBe(notTakenSays('A change takes', says))
    for (const button of ['done', 'copy', 'pdf']) expect(part<HTMLButtonElement>(button)!.disabled).toBe(true)
  })
})
