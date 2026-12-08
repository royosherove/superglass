// @vitest-environment jsdom
import { act, useState } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { ColorPanel } from './index'
import type { ColorSwatch } from './index'

/**
 * The one swatch of a colour palette that is in the Tab order (`ColorPanel`, behind every colour field of the
 * app), in a DOM without layout: Tab and Shift+Tab come back to the swatch whose `tabIndex` is 0, so that is
 * what is read here. That the keyboard really lands there is seen in the running app.
 */

let host: HTMLDivElement
let root: Root

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

const render = (node: ReactNode) => act(() => root.render(node))
const press = (el: Element, key: string) => act(() => void el.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })))

const READY_MADE: ColorSwatch[] = [
  { id: 'blueprint', name: 'Blueprint', color: '#0f2440' },
  { id: 'paper', name: 'Paper', color: '#f3f5f9' },
  { id: 'graphite', name: 'Graphite', color: '#1b1e24' },
]
const OWN = '#aabbcc'
const WITH_OWN: ColorSwatch[] = [...READY_MADE, { id: 'own', name: 'Your colour', color: OWN }]

const palette = (value: string, swatches: ColorSwatch[] = READY_MADE) => <ColorPanel value={value} onChange={() => {}} label="Canvas colour" swatches={swatches} allowAuto={false} close={() => {}} />
const swatch = (name: string) => document.querySelector<HTMLElement>(`[role="radio"][aria-label="${name}"]`)!
/** The swatches Tab comes back to, by name: one at every moment. */
const inTabOrder = () => [...document.querySelectorAll<HTMLElement>('[role="radio"]')].filter((cell) => cell.tabIndex === 0).map((cell) => cell.getAttribute('aria-label'))
/** Blueprint is in force and the arrows have taken the keyboard to Paper. */
function keyboardOnPaper(): void {
  render(palette('#0f2440'))
  press(swatch('Blueprint'), 'ArrowRight')
  expect(inTabOrder()).toEqual(['Paper'])
}

describe('the colour palette: which swatch Tab comes back to', () => {
  it('goes with the tick when the colour in force becomes another of the colours on offer', () => {
    keyboardOnPaper()
    render(palette('#1b1e24'))
    expect(inTabOrder()).toEqual(['Graphite'])
  })

  it('goes to a colour that comes on offer as the colour in force', () => {
    keyboardOnPaper()
    render(palette(OWN, WITH_OWN))
    expect(inTabOrder()).toEqual(['Your colour'])
  })

  it('goes with the tick after a code typed in the hex field, so that Enter there keeps the colour', () => {
    function Field() {
      const [value, setValue] = useState('#0f2440')
      return <ColorPanel value={value} onChange={setValue} label="Fill" swatches={READY_MADE} allowAuto={false} close={() => {}} />
    }
    render(<Field />)
    press(swatch('Blueprint'), 'ArrowRight')
    const hex = document.querySelector<HTMLInputElement>('input[aria-label="Hex colour"]')!
    act(() => {
      hex.focus()
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(hex, '1B1E24')
      hex.dispatchEvent(new Event('input', { bubbles: true }))
    })
    press(hex, 'Enter')
    expect(swatch('Graphite').getAttribute('aria-checked')).toBe('true')
    expect(inTabOrder()).toEqual(['Graphite'])
  })

  it('stays where the keyboard was while the colour in force is none of those on offer', () => {
    keyboardOnPaper()
    render(palette(OWN))
    expect(inTabOrder()).toEqual(['Paper'])
  })

  it('stays where the arrows put it while the colour in force is the same', () => {
    keyboardOnPaper()
    render(palette('#0f2440'))
    expect(inTabOrder()).toEqual(['Paper'])
  })
})

describe('a palette whose colour is only what the thing shows by itself (`unchosen`)', () => {
  it('ticks nothing, and the shown colour pressed is written as a choice; chosen, pressing it again writes nothing', () => {
    const written: string[] = []
    const shows = (unchosen: boolean) => <ColorPanel value="#f3f5f9" unchosen={unchosen} onChange={(colour) => written.push(colour)} label="Mark colour" swatches={READY_MADE} allowAuto close={() => {}} />
    render(shows(true))
    expect(document.querySelectorAll('[role="radio"][aria-checked="true"]')).toHaveLength(0)
    expect(document.querySelector<HTMLInputElement>('[aria-label="Hex colour"]')?.value).toBe('')
    act(() => swatch('Paper').click())
    expect(written).toEqual(['#f3f5f9'])
    render(shows(false))
    expect(swatch('Paper').getAttribute('aria-checked')).toBe('true')
    act(() => swatch('Paper').click())
    expect(written).toEqual(['#f3f5f9'])
  })
})
