// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { coverOf, setCover } from '../../model/cover'
import { createDocument } from '../../model/defaults'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { DISCARD } from '../decisions/words'
import { DocumentDialog } from './DocumentDialog'
import { KEYS_LINE, NOT_KEPT } from './words'

/**
 * The dialog "Design document" in a DOM without layout, on the real stores: the three typed things are never
 * left in silence, by a key or by the pointer. What it saves is seen in the running app (e2e/deliver-document.spec.ts).
 */

let host: HTMLDivElement
let root: Root

const part = <T extends HTMLElement = HTMLElement>(name: string) => document.querySelector<T>(`[data-deliver="${name}"]`)
const isOpen = () => useUI.getState().dialog === 'document'
const asks = () => part('asks')!.textContent
const esc = () => act(() => void part('for')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })))
/** Types into "Prepared for" as a person does: the browser's own setter, then the event React listens for. */
function type(words: string): void {
  const field = part<HTMLInputElement>('for')!
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
  act(() => {
    setter.call(field, words)
    field.dispatchEvent(new Event('input', { bubbles: true }))
  })
}
/** Opens the dialog on a drawing; `prepared`: what its file holds as "Prepared for". */
function open(prepared?: string): void {
  const doc = createDocument('A drawing')
  if (prepared !== undefined) setCover(doc, { for: prepared })
  act(() => {
    useDoc.getState().setDocument(doc)
    useUI.getState().openDialog('document')
  })
}

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  ;(globalThis as { ResizeObserver?: unknown }).ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  useUI.setState({ appMode: 'factory', dialog: null })
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => root.render(<DocumentDialog />))
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

describe('the three typed things are never left in silence', () => {
  it('Esc with nothing typed closes at once', () => {
    open()
    esc()
    expect(isOpen()).toBe(false)
  })

  it('Esc with the words the drawing already holds closes at once', () => {
    open('Northwind')
    expect(part<HTMLInputElement>('for')!.value).toBe('Northwind')
    esc()
    expect(isOpen()).toBe(false)
  })

  it('Esc with typed words asks once, says how they are kept, and the foot says what Esc does now', () => {
    open()
    type('Northwind')
    esc()
    expect(isOpen()).toBe(true)
    expect(asks()).toBe(`${NOT_KEPT} ${DISCARD}`)
    expect(document.querySelector('.deliver__keys')!.textContent).toBe(KEYS_LINE.leave)
    expect(part<HTMLInputElement>('for')!.value).toBe('Northwind')
  })

  it('a second Esc closes and nothing is written', () => {
    open()
    type('Northwind')
    esc()
    esc()
    expect(isOpen()).toBe(false)
    expect(coverOf(useDoc.getState().doc)).toEqual({})
  })

  it('the "x" asks too', () => {
    open()
    type('Northwind')
    act(() => document.querySelector<HTMLElement>('.k-dialog__head button')!.click())
    expect(isOpen()).toBe(true)
    expect(asks()).toContain(NOT_KEPT)
  })

  it('a press beside the dialog asks too', () => {
    open()
    type('Northwind')
    act(() => void document.querySelector('.k-scrim')!.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true })))
    expect(isOpen()).toBe(true)
    expect(asks()).toContain(NOT_KEPT)
  })

  it('"Discard them" puts the fields back as the drawing has them, and Esc then closes', () => {
    open('Northwind')
    type('Contoso')
    esc()
    act(() => part('discard')!.click())
    expect(part<HTMLInputElement>('for')!.value).toBe('Northwind')
    expect(asks()).toBe('')
    expect(document.querySelector('.deliver__keys')!.textContent).toBe(KEYS_LINE.close)
    esc()
    expect(isOpen()).toBe(false)
  })

  it('going on writing answers the question, and the next Esc asks again', () => {
    open()
    type('North')
    esc()
    type('Northwind')
    expect(asks()).toBe('')
    esc()
    expect(isOpen()).toBe(true)
    expect(asks()).toContain(NOT_KEPT)
  })
})

describe('what an agent writes on the first page while the window is open', () => {
  const field = (name: 'for' | 'by') => part<HTMLInputElement>(name)!.value
  const byAgent = (words: { for?: string; by?: string }) =>
    act(() => useDoc.getState().apply((draft) => setCover(draft, { ...coverOf(draft), ...words })))
  const saveText = () =>
    act(async () => {
      part('copy')!.click()
      await new Promise((done) => setTimeout(done, 100))
    })

  it('shows in a field that nobody typed in, and Esc asks nothing', () => {
    open('Northwind')
    byAgent({ for: 'The harbour council', by: 'The yard team' })
    expect([field('for'), field('by')]).toEqual(['The harbour council', 'The yard team'])
    esc()
    expect(isOpen()).toBe(false)
  })

  it('is not written over by a button, while the words typed here are kept', async () => {
    open('Northwind')
    type('Northwind Ltd')
    byAgent({ for: 'The harbour council', by: 'The yard team' })
    expect([field('for'), field('by')]).toEqual(['Northwind Ltd', 'The yard team'])
    await saveText()
    expect(coverOf(useDoc.getState().doc)).toMatchObject({ for: 'Northwind Ltd', by: 'The yard team' })
  })

  it('shows after a button kept what was typed here too', async () => {
    open('Northwind')
    type('Northwind Ltd')
    await saveText()
    byAgent({ for: 'The harbour council' })
    expect(field('for')).toBe('The harbour council')
  })
})
