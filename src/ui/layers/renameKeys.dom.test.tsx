// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createDocument, createLayer } from '../../model/defaults'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { LayerList } from './LayerList'

/**
 * The rule of the keys in the Layers pane (Shift+Enter renames, since a Mac's keyboard has no F2 in reach):
 * with the keyboard in the list, Shift+Enter opens the active layer's name, beside Enter and F2. The real list in
 * a DOM without layout; the keys arrive on the list itself, as they do when the keyboard brought the focus there.
 */

let host: HTMLDivElement
let root: Root

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  const doc = createDocument('Test')
  doc.layers = [createLayer('Base', 0, 'base'), createLayer('Top', 1, 'top')]
  doc.groundLayerId = 'base'
  useDoc.getState().setDocument(doc)
  useUI.setState({ activeLayerId: 'top', renamingLayerId: null })
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => root.render(<LayerList />))
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  useUI.setState({ renamingLayerId: null })
})

const field = () => host.querySelector<HTMLInputElement>('input[aria-label="Layer name"]')
const nameOf = (id: string) => useDoc.getState().doc.layers.find((layer) => layer.id === id)?.name

/** One key pressed in the open name. */
function pressInName(key: string): void {
  act(() => void field()!.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })))
}

/** Types into the open name the way a browser would: through the native setter, then an input event. */
function type(text: string): void {
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(field(), text)
    field()!.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

/** One key pressed with the keyboard on the list. */
function press(key: string, shiftKey = false): void {
  const list = host.querySelector('[role="grid"]')!
  act(() => void list.dispatchEvent(new KeyboardEvent('keydown', { key, shiftKey, bubbles: true, cancelable: true })))
}

describe('renaming a layer by keys in the layers’ list', () => {
  it.each([
    ['Shift+Enter', 'Enter', true],
    ['Enter', 'Enter', false],
    ['F2', 'F2', false],
  ] as const)('%s opens the active layer’s name', (_, key, shift) => {
    press(key, shift)
    expect(useUI.getState().renamingLayerId).toBe('top')
  })

  it('Shift with an arrow still ticks a run and opens no name', () => {
    press('ArrowDown', true)
    expect(useUI.getState().renamingLayerId).toBeNull()
    expect(useUI.getState().activeLayerId).toBe('base')
  })
})

describe('a layer that is given another name while its field is open', () => {
  const store = () => useDoc.getState()
  const givenAnother = () => act(() => store().updateLayer('top', { name: 'Services' }))

  beforeEach(() => press('Enter'))

  it.each([
    ['Enter', () => pressInName('Enter')],
    ['a press elsewhere', () => act(() => field()!.blur())],
  ])('shows that name, whole selected, and keeps it on %s with nothing typed: no step of Undo is made', (_, leave) => {
    givenAnother()
    expect([field()!.value, field()!.selectionStart, field()!.selectionEnd]).toEqual(['Services', 0, 8])
    const steps = store().past.length
    leave()
    expect(field()).toBeNull()
    expect(nameOf('top')).toBe('Services')
    expect(store().past).toHaveLength(steps)
  })

  it('keeps that name on Escape, whatever was typed', () => {
    type('Half a na')
    givenAnother()
    expect(field()!.value).toBe('Half a na')
    pressInName('Escape')
    expect(nameOf('top')).toBe('Services')
  })

  it('takes the first name again where a person typed it', () => {
    givenAnother()
    type('Top')
    pressInName('Enter')
    expect(nameOf('top')).toBe('Top')
  })

  it('closes the field when the layer is deleted, writes nothing, and opens none when Undo brings the layer back', () => {
    type('Half a na')
    act(() => store().removeLayer('top'))
    expect(field()).toBeNull()
    expect(useUI.getState().renamingLayerId).toBeNull()
    act(() => store().undo())
    expect(field()).toBeNull()
    expect(nameOf('top')).toBe('Top')
  })
})
