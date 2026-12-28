// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { BACKGROUNDS } from '../../model/defaults'
import { bridge } from '../../scene/bridge'
import { mountFakeStage } from '../../scene/overlay/testing/fakeStage'
import { useDoc } from '../../store/docStore'
import { closeCanvasColour, moveCanvasColour, openCanvasColour, useCanvasColour } from './colourPanel'
import { CanvasColourLayer } from './mount'

/**
 * The canvas's colour panel ("Choose a canvas colour…"): where it opens, what it holds and what it writes, in a
 * DOM without layout. Where it stands in the window and how it looks are seen in the running app.
 */

let root: Root
let host: HTMLDivElement

const at = () => useCanvasColour.getState().at
const background = () => useDoc.getState().doc.settings.background
const panel = () => document.querySelector<HTMLElement>('[role="dialog"][aria-label="Canvas colour"]')
const swatch = (name: string) => panel()!.querySelector<HTMLElement>(`[role="radio"][aria-label="${name}"]`)!
const picker = () => panel()!.querySelector<HTMLInputElement>('input[type="color"]')!

/** A stage of 800 × 600 whose corner is at (100, 50) of the window. */
const mountStage = () => mountFakeStage({ box: { left: 100, top: 50, width: 800, height: 600 } })

/** The panel on the page: opened, and its own chunk loaded and drawn. */
async function opened(): Promise<void> {
  act(() => openCanvasColour())
  await act(async () => void (await import('./CanvasColourPanel')))
}

/** What the system's picker sends while a colour is dragged in it (`input`), and when it is let go (`change`). */
function pick(color: string): void {
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
  act(() => {
    set.call(picker(), color)
    picker().dispatchEvent(new Event('input', { bubbles: true }))
  })
}

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  useDoc.getState().newDocument('Test')
  closeCanvasColour()
  mountStage()
  host = document.body.appendChild(document.createElement('div'))
  root = createRoot(host)
  act(() => root.render(<CanvasColourLayer />))
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  bridge.store = null
})

describe('where the canvas’s colour panel opens', () => {
  it('is the middle of the stage when no click says where', () => {
    openCanvasColour()
    expect(at()).toEqual({ x: 500, y: 350 })
  })

  it('is where the canvas was right-clicked, once it is open', () => {
    openCanvasColour()
    moveCanvasColour({ x: 320, y: 240 })
    expect(at()).toEqual({ x: 320, y: 240 })
  })

  it('stays closed when it is only moved, and while there is no stage', () => {
    moveCanvasColour({ x: 320, y: 240 })
    expect(at()).toBeNull()
    bridge.store = null
    openCanvasColour()
    expect(at()).toBeNull()
  })
})

describe('the canvas’s colour panel', () => {
  it('is not on the page until it is asked for', () => {
    expect(panel()).toBeNull()
  })

  it('offers the ready-made colours by name, a field for a colour’s code and the system’s picker', async () => {
    await opened()
    expect([...panel()!.querySelectorAll('[role="radio"]')].map((el) => el.getAttribute('aria-label'))).toEqual(BACKGROUNDS.map((preset) => preset.name))
    expect(panel()!.querySelector('input[aria-label="Hex colour"]')).not.toBeNull()
    expect(picker().getAttribute('aria-label')).toBe('More colours')
  })

  it('says its keys in one line', async () => {
    await opened()
    expect(panel()!.textContent).toContain('Arrows choose, Space tries, Enter keeps, Esc closes')
  })

  it('has the keyboard, on the colour the canvas has', async () => {
    await opened()
    expect(document.activeElement).toBe(swatch('Blueprint'))
    expect(swatch('Blueprint').getAttribute('aria-checked')).toBe('true')
  })

  it('offers a colour of the person’s own with the ready-made ones, with the keyboard on it: Enter keeps it and closes', async () => {
    act(() => useDoc.getState().updateSettings({ background: '#2a4d3a' }))
    const before = useDoc.getState().past.length
    await opened()
    expect(document.activeElement).toBe(swatch('Your colour'))
    expect(swatch('Your colour').getAttribute('aria-checked')).toBe('true')
    act(() => void document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })))
    expect(panel()).toBeNull()
    expect(background()).toBe('#2a4d3a')
    expect(useDoc.getState().past.length).toBe(before)
  })

  it('keeps the person’s own colour on offer while another is tried, so that it can be had back', async () => {
    act(() => useDoc.getState().updateSettings({ background: '#2A4D3A' }))
    await opened()
    act(() => swatch('Paper').click())
    expect(background()).toBe('#f3f5f9')
    act(() => swatch('Your colour').click())
    expect(background()).toBe('#2a4d3a')
  })

  it('offers a colour made while it is open as “Your colour” too, ticked: Enter on it keeps it', async () => {
    await opened()
    pick('#2a4d3a')
    act(() => void picker().dispatchEvent(new Event('change', { bubbles: true })))
    expect(swatch('Your colour').getAttribute('aria-checked')).toBe('true')
    act(() => swatch('Your colour').focus())
    act(() => void document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })))
    expect([panel(), background()]).toEqual([null, '#2a4d3a'])
  })

  it('keeps the colour made last on offer, one colour of the person’s own, while a ready-made one is tried', async () => {
    act(() => useDoc.getState().updateSettings({ background: '#2a4d3a' }))
    await opened()
    pick('#774411')
    act(() => void picker().dispatchEvent(new Event('change', { bubbles: true })))
    act(() => swatch('Paper').click())
    expect(panel()!.querySelectorAll('[role="radio"]')).toHaveLength(BACKGROUNDS.length + 1)
    act(() => swatch('Your colour').click())
    expect(background()).toBe('#774411')
  })

  it('takes a ready-made colour written short and in capitals for that one, as the palette that ticks it does', async () => {
    act(() => useDoc.getState().updateSettings({ background: '#FFF' }))
    await opened()
    expect([...panel()!.querySelectorAll('[role="radio"]')].map((el) => el.getAttribute('aria-label'))).toEqual(BACKGROUNDS.map((preset) => preset.name))
    expect(swatch('White').getAttribute('aria-checked')).toBe('true')
  })

  it('colours the canvas at a click on a colour, in one undo step, and stays open', async () => {
    await opened()
    act(() => swatch('Paper').click())
    expect(background()).toBe('#f3f5f9')
    expect(panel()).not.toBeNull()
    act(() => useDoc.getState().undo())
    expect(background()).toBe('#0f2440')
  })

  it('makes ONE undo step of everything a drag in the system’s picker changes', async () => {
    await opened()
    const before = useDoc.getState().past.length
    pick('#2a4d3a')
    pick('#2a5d4a')
    pick('#2a6d5a')
    act(() => void picker().dispatchEvent(new Event('change', { bubbles: true })))
    expect(background()).toBe('#2a6d5a')
    expect(useDoc.getState().past.length).toBe(before + 1)
    act(() => useDoc.getState().undo())
    expect(background()).toBe('#0f2440')
  })

  it('changes the open diagram where it is drawn on a colour of its own, a whole drag in one step, and leaves the one of the drawing', async () => {
    const store = () => useDoc.getState()
    const shed = store().addNode({ layerId: store().doc.layers[0].id, label: 'Shed' })
    const inside = store().createSubDiagram(shed, 'Inside the shed')!
    store().apply((draft) => void (draft.diagrams![inside].background = '#14202e'))
    store().enterDiagram(shed)
    await opened()
    const before = store().past.length
    pick('#2a4d3a')
    pick('#2a6d5a')
    act(() => void picker().dispatchEvent(new Event('change', { bubbles: true })))
    expect([store().doc.diagrams![inside].background, background(), store().past.length]).toEqual(['#2a6d5a', '#0f2440', before + 1])
  })

  it('closes on Escape and hands the keyboard back to the page', async () => {
    await opened()
    act(() => void document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })))
    expect(at()).toBeNull()
    expect(panel()).toBeNull()
    expect(document.activeElement).toBe(document.body)
  })
})
