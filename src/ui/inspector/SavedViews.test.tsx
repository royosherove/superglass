// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createDocument } from '../../model/defaults'
import { useDoc } from '../../store/docStore'
import { SavedViews } from './SavedViews'

/**
 * Renaming a saved view in the properties panel: Enter ends it and Esc backs out, but not the Enter and the Esc
 * of an input method that is still putting a word together.
 */

let host: HTMLDivElement
let root: Root

const field = () => host.querySelector<HTMLInputElement>('input[aria-label="View name"]')
const names = () => useDoc.getState().doc.views.map((view) => view.name)

/** Types into a controlled input the way a browser would: through the native setter, then an input event. */
function type(input: HTMLInputElement, text: string): void {
  const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
  act(() => {
    input.focus()
    setValue?.call(input, text)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

function press(input: HTMLInputElement, key: string, init: KeyboardEventInit = {}): void {
  act(() => {
    input.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init }))
  })
}

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  const doc = createDocument('Views')
  doc.views = [{ id: 'v1', name: 'Overview', pose: { position: [0, 800, 0], target: [0, 0, 0], projection: 'orthographic', zoom: 1 } }]
  useDoc.getState().setDocument(doc)
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
  act(() => root.render(<SavedViews />))
  act(() => host.querySelector<HTMLButtonElement>('button[aria-label="Rename view"]')!.click())
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

describe('renaming a saved view', () => {
  it('Enter ends the rename with what was typed', () => {
    type(field()!, 'The whole line')
    press(field()!, 'Enter')
    expect(field()).toBeNull()
    expect(names()).toEqual(['The whole line'])
  })

  it('Esc backs out and keeps the name', () => {
    type(field()!, 'Half a na')
    press(field()!, 'Escape')
    expect(field()).toBeNull()
    expect(names()).toEqual(['Overview'])
  })

  it('the Enter that accepts a word of an input method does not end the rename', () => {
    type(field()!, 'ぜんたい')
    press(field()!, 'Enter', { isComposing: true })
    expect(field()).not.toBeNull()
    expect(names()).toEqual(['Overview'])
    // Safari marks the key that ends a composition with key code 229 and no `isComposing`.
    press(field()!, 'Enter', { keyCode: 229 })
    expect(field()).not.toBeNull()
    expect(names()).toEqual(['Overview'])
    // The word is in: the next Enter is the person's own.
    type(field()!, '全体')
    press(field()!, 'Enter')
    expect(field()).toBeNull()
    expect(names()).toEqual(['全体'])
  })

  it('the Esc that takes a candidate back does not give the rename up', () => {
    type(field()!, 'ぜん')
    press(field()!, 'Escape', { isComposing: true })
    expect(field()).not.toBeNull()
    expect(field()!.value).toBe('ぜん')
  })
})
