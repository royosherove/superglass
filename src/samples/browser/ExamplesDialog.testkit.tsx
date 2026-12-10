import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach } from 'vitest'
import { createDocument, createNode } from '../../model/defaults'
import { useSim } from '../../sim/simStore'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { ExamplesDialog } from '../../ui/ExamplesDialog'
import { useGallery } from '../../ui/patterns/store'
import { START } from './catalog'

/**
 * What the test files of the examples dialog share: the examples browser wired to the real stores, in a DOM
 * without layout, and what a test reads of that page and does on it. Where the cards sit is faked (three to a
 * row); what needs a real browser (the focus ring, scrolling, Enter activating a button) is checked against the
 * running app instead.
 */

let host: HTMLDivElement
let root: Root
const original = {
  rect: HTMLElement.prototype.getBoundingClientRect,
  scroll: HTMLElement.prototype.scrollIntoView,
}

export const doc = () => useDoc.getState().doc
export const dialog = () => document.querySelector<HTMLElement>('[role="dialog"]')
export const cards = () => [...document.querySelectorAll<HTMLButtonElement>('.ex-card')]
export const card = (id: string) => document.querySelector<HTMLButtonElement>(`.ex-card[data-example="${id}"]`)!
/** The ids of the cards on the page, in their order. */
export const shown = () => cards().map((c) => c.getAttribute('data-example'))
export const focused = () => document.activeElement?.getAttribute('data-example')
export const open = () => act(() => useUI.getState().openDialog('examples'))
export const tabs = () => [...document.querySelectorAll<HTMLButtonElement>('[role="tab"]')]
export const inFront = () => document.querySelector<HTMLButtonElement>('[role="tab"][aria-selected="true"]')!
/** A press on a tab of the strip, by the pointer. */
export const show = (name: string) => act(() => tabs().find((tab) => tab.textContent === name)!.click())

export function press(key: string): void {
  act(() => {
    document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }))
  })
}

/** Lays the dialog on a page of its own before each test of the file that calls this, and takes it away after. */
export function dialogOnAPage(): void {
  beforeEach(() => {
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    // Where a card would be laid out: three to a row, in the order the cards of the tab in front are on the page.
    HTMLElement.prototype.getBoundingClientRect = function (this: HTMLElement) {
      const at = cards().indexOf(this as HTMLButtonElement)
      const box = at < 0 ? { left: 0, top: 0, width: 0, height: 0 } : { left: (at % 3) * 290, top: Math.floor(at / 3) * 300, width: 270, height: 280 }
      return { ...box, x: box.left, y: box.top, right: box.left + box.width, bottom: box.top + box.height, toJSON: () => box }
    }
    HTMLElement.prototype.scrollIntoView = () => {}

    const own = createDocument('My diagram')
    const node = createNode({ id: 'n_mine', layerId: own.layers[0].id })
    own.nodes[node.id] = node
    useDoc.getState().setDocument(own)
    useSim.getState().stop()
    useUI.setState({ dialog: null, toasts: [], viewMode: '3d' })
    useGallery.setState({ tab: START, asked: null })

    host = document.createElement('div')
    document.body.append(host)
    root = createRoot(host)
    act(() => root.render(<ExamplesDialog />))
  })

  afterEach(() => {
    act(() => root.unmount())
    host.remove()
    HTMLElement.prototype.getBoundingClientRect = original.rect
    HTMLElement.prototype.scrollIntoView = original.scroll
  })
}
