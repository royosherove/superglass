// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createDocument } from '../../model/defaults'
import { gridColors } from '../../scene/stage/sheets/palette'
import { useDoc } from '../../store/docStore'
import { COLOUR_NOT_DRAWN, GRID_COLOUR, GRID_STYLE, GridLookRow } from './GridLookRow'

let host: HTMLDivElement
let root: Root
const settings = () => useDoc.getState().doc.settings
const radio = (name: string) => [...host.querySelectorAll<HTMLElement>(`[role="radiogroup"][aria-label="${GRID_STYLE}"] [role="radio"]`)].find((el) => el.textContent === name)
const swatch = () => host.querySelector<HTMLButtonElement>(`button[aria-label^="${GRID_COLOUR}"]`)
const click = (element: Element | null | undefined) => act(() => element?.dispatchEvent(new MouseEvent('click', { bubbles: true })))
const inPalette = (selector: string) => document.querySelector(`[role="radiogroup"][aria-label="${GRID_COLOUR}"] ${selector}`)

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  ;(globalThis as { ResizeObserver?: unknown }).ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  Element.prototype.scrollIntoView ??= () => {}
  useDoc.getState().setDocument(createDocument('Drawing'))
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => root.render(<GridLookRow />))
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

describe('the row "Grid style" of the Diagram panel', () => {
  it('on a new drawing says Lines and shows the usual ink under "Auto"; the drawing says neither setting', () => {
    expect(host.textContent).toContain(GRID_STYLE)
    expect(radio('Lines')?.getAttribute('aria-checked')).toBe('true')
    expect(radio('Dots')?.getAttribute('aria-checked')).toBe('false')
    expect(swatch()?.getAttribute('aria-label')).toBe(`${GRID_COLOUR}: Auto`)
    expect(Object.keys(settings())).not.toEqual(expect.arrayContaining(['gridStyle']))
    expect(Object.keys(settings())).not.toEqual(expect.arrayContaining(['gridColor']))
  })

  it('offers three styles in the order of the list: Lines, Dots, Scanlines', () => {
    const offered = [...host.querySelectorAll(`[role="radiogroup"][aria-label="${GRID_STYLE}"] [role="radio"]`)].map((el) => el.textContent)
    expect(offered).toEqual(['Lines', 'Dots', 'Scanlines'])
  })

  it('"Scanlines" writes the word in one step that Undo takes back; "Lines" leaves the drawing without the setting', () => {
    const steps = () => useDoc.getState().past.length
    const before = steps()
    click(radio('Scanlines'))
    expect(settings().gridStyle).toBe('scanlines')
    expect(steps()).toBe(before + 1)
    expect(radio('Scanlines')?.getAttribute('aria-checked')).toBe('true')
    act(() => useDoc.getState().undo())
    expect('gridStyle' in settings()).toBe(false)
    expect(radio('Lines')?.getAttribute('aria-checked')).toBe('true')
    act(() => useDoc.getState().redo())
    expect(settings().gridStyle).toBe('scanlines')
    click(radio('Lines'))
    expect('gridStyle' in settings()).toBe(false)
  })

  it('a drawing that says scanlines reads as Scanlines', () => {
    act(() => useDoc.getState().updateSettings({ gridStyle: 'scanlines' }))
    expect(['Lines', 'Dots', 'Scanlines'].map((name) => radio(name)?.getAttribute('aria-checked'))).toEqual(['false', 'false', 'true'])
  })

  it('"Dots" writes the style in one step that Undo takes back; "Lines" leaves the drawing without the setting', () => {
    click(radio('Dots'))
    expect(settings().gridStyle).toBe('dots')
    expect(radio('Dots')?.getAttribute('aria-checked')).toBe('true')
    act(() => useDoc.getState().undo())
    expect('gridStyle' in settings()).toBe(false)
    act(() => useDoc.getState().redo())
    click(radio('Lines'))
    expect('gridStyle' in settings()).toBe(false)
  })

  it('a colour of the palette is written, and "Auto" is the way back: the drawing keeps no colour', () => {
    click(swatch())
    click(inPalette('[role="radio"][aria-label="Red"]'))
    expect(settings().gridColor).toBe('#ff6b63')
    expect(swatch()?.getAttribute('aria-label')).toBe(`${GRID_COLOUR}: Red`)
    // A click on a colour leaves the palette open.
    click(inPalette('.k-colorpop__auto'))
    expect('gridColor' in settings()).toBe(false)
    expect(swatch()?.getAttribute('aria-label')).toBe(`${GRID_COLOUR}: Auto`)
    act(() => useDoc.getState().undo())
    expect(settings().gridColor).toBe('#ff6b63')
  })

  it('the chip beside "Auto" shows the ink of the usual grid on the canvas of the drawing', () => {
    click(swatch())
    const chip = document.querySelector<HTMLElement>('.k-colorpop__auto .k-chip')
    expect(chip?.style.getPropertyValue('--k-swatch')).toBe(gridColors(settings().background).ink)
  })

  it('says so where the colour of the drawing is too near the canvas colour to be drawn, and only there', () => {
    expect(host.textContent).not.toContain(COLOUR_NOT_DRAWN)
    act(() => useDoc.getState().updateSettings({ gridColor: settings().background }))
    expect(host.textContent).toContain(COLOUR_NOT_DRAWN)
    act(() => useDoc.getState().updateSettings({ gridColor: '#ff6b63' }))
    expect(host.textContent).not.toContain(COLOUR_NOT_DRAWN)
  })

  it.each([
    ['a number', 7],
    ['an object', { trim: 'no' }],
    ['the name of a colour', 'red'],
    ['four digits', '#abcd'],
  ])('a colour laid past the reader of a file that is %s reads as "Auto", as the stage draws it', (_, value) => {
    act(() => useDoc.getState().updateSettings({ gridColor: value as string }))
    expect(swatch()?.getAttribute('aria-label')).toBe(`${GRID_COLOUR}: Auto`)
    expect(host.textContent).not.toContain(COLOUR_NOT_DRAWN)
    click(swatch())
    click(inPalette('[role="radio"][aria-label="Red"]'))
    expect(settings().gridColor).toBe('#ff6b63')
  })

  it('a style of a file that this build does not draw reads as Lines, and stands until a style is chosen', () => {
    act(() => useDoc.getState().updateSettings({ gridStyle: 'herringbone' }))
    expect(radio('Lines')?.getAttribute('aria-checked')).toBe('true')
    expect(settings().gridStyle).toBe('herringbone')
    click(radio('Dots'))
    expect(settings().gridStyle).toBe('dots')
  })
})
