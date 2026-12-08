// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { useUI } from '../store/uiStore'
import { LayersPanel } from './LayersPanel'

/*
 * The layers panel with no head over it (the classic UI's Design tab) and under a head that says "Layers" already
 * (the sheet of the simple UI, UI-v2), in a page without layout: which nodes hold its title and the two buttons
 * that add a layer. How the row looks is seen in the running app.
 */

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const sheet = readFileSync('src/ui/layers/layers.css', 'utf8').replace(/\s+/g, ' ')
const ADD = '[data-layers="add-above"], [data-layers="add-below"]'
let host: HTMLDivElement
let root: Root
const draw = (headed?: boolean) => act(() => root.render(<LayersPanel headed={headed} />))
const pane = () => host.querySelector<HTMLElement>('section.layers')!
const firstRow = () => pane().querySelector<HTMLElement>('[data-layers="tick-all"]')!
const named = (buttons: NodeListOf<Element>) => [...buttons].map((button) => button.getAttribute('data-layers'))

beforeEach(() => {
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  useUI.setState({ viewMode: '2d' })
})

describe('the layers panel', () => {
  it('with no head over it is what it was: its title row holds “Layers” and the two buttons that add a layer, and the first row of the list holds neither (a guard)', () => {
    draw()
    expect([pane().className, pane().querySelector('.k-section__head h2')?.textContent]).toEqual(['k-section layers', 'Layers'])
    expect(named(pane().querySelectorAll('.k-section__head .k-section__actions button'))).toEqual(['add-above', 'add-below'])
    expect([firstRow().querySelectorAll(ADD).length, firstRow().querySelector('.layers__ticks-end')]).toEqual([0, null])
  })

  it('under a head that says “Layers” draws no title row of its own: the sheet takes it off the page and the title still names the panel; the two buttons end the first row of the list, after “Sheet sliders” in the 3D view', () => {
    draw(true)
    expect(pane().className).toBe('k-section layers layers--headed')
    expect(sheet).toContain('.layers--headed > .k-section__head { display: none; }')
    expect([document.getElementById(pane().getAttribute('aria-labelledby') ?? '')?.textContent, pane().querySelector('.k-section__actions')]).toEqual(['Layers', null])
    expect(named(firstRow().querySelectorAll('.layers__ticks-end button'))).toEqual(['add-above', 'add-below'])
    // Each button stands once.
    expect(pane().querySelectorAll(ADD).length).toBe(2)
    expect(firstRow().lastElementChild?.className).toBe('layers__ticks-end')
    act(() => useUI.setState({ viewMode: '3d' }))
    expect([...firstRow().children].slice(-2).map((one) => one.getAttribute('data-layers') ?? one.className)).toEqual(['sheet-sliders', 'layers__ticks-end'])
  })
})
