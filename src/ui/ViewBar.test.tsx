// @vitest-environment jsdom
import { act } from 'react'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerAllCommands } from '../commands/defs'
import { resetApp } from '../commands/defs/testkit'
import { startShell } from '../store/shellChoice'
import { useUI } from '../store/uiStore'
import type { FactoryLens } from '../store/uiStore'
import { placeInPage, takeOutOfPage } from './agent/testing/panelDom'
import { forgetClassicBars, setClassicBars } from './chrome/leanPlace'
import { usePartsShown } from './modes/parts'
import { ViewBar } from './ViewBar'

/*
 * What the chrome floats over the stage, in a page without layout: the view bar's own bars, and the three things
 * it draws beside them, each stood in by its name here (Basic's two arrows, the breadcrumb, the stage's pair:
 * each has its own cases). In the simple UI (UI-v2) the breadcrumb alone is drawn unless the open place has its
 * classic bars. What a window paints is the browser cases'.
 */

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

vi.mock('./chrome/DiagramBreadcrumb', () => ({ DiagramBreadcrumb: () => <i data-drawn="breadcrumb" /> }))
vi.mock('./visited/Corner', () => ({ VisitedCorner: () => <i data-drawn="arrows" /> }))
vi.mock('./modes/ModeButtons', () => ({ StageModeButtons: () => <i data-drawn="pair" /> }))

let page: { host: HTMLDivElement; root: Root }
/** What stands in the page, in its order: a stand-in by its name, the bars' holder as "bars". */
const drawn = (): string[] => [...page.host.children].map((part) => part.getAttribute('data-drawn') ?? (part.classList.contains('chrome-viewbar') ? 'bars' : part.tagName))
const buttonsOf = (bar: string): number => page.host.querySelectorAll(`[aria-label="${bar}"] button`).length
const WHOLE = ['arrows', 'breadcrumb', 'bars']

beforeEach(() => {
  resetApp()
  registerAllCommands()
  useUI.setState({ appMode: 'factory', factoryView: 'build', showUI: true, buildOnly: false, viewMode: '2d' })
  page = placeInPage()
})

afterEach(() => {
  takeOutOfPage(page)
  forgetClassicBars()
  startShell(null)
})

describe('what floats over the stage', () => {
  it('in the classic UI is the whole bar: Basic’s two arrows, the breadcrumb, the stage’s pair and the zoom’s seven; and in 3D the camera’s row of five (a guard)', () => {
    act(() => page.root.render(<ViewBar />))
    expect([drawn(), buttonsOf('Zoom and grid'), buttonsOf('Camera'), page.host.querySelectorAll('.chrome-viewbar [data-drawn="pair"]').length]).toEqual([WHOLE, 7, 0, 1])
    act(() => useUI.setState({ viewMode: '3d' }))
    expect(buttonsOf('Camera')).toBe(5)
  })

  it('in the simple UI is the breadcrumb alone; with the open place’s classic bars the whole bar stands again, in that place alone, and goes with them', () => {
    startShell('lean')
    act(() => page.root.render(<ViewBar />))
    expect(drawn()).toEqual(['breadcrumb'])
    act(() => setClassicBars('build', true))
    expect([drawn(), buttonsOf('Zoom and grid')]).toEqual([WHOLE, 7])
    act(() => useUI.getState().setFactoryView('story'))
    expect(drawn()).toEqual(['breadcrumb'])
    act(() => useUI.getState().setFactoryView('build'))
    expect(drawn()).toEqual(WHOLE)
    act(() => setClassicBars('build', false))
    expect(drawn()).toEqual(['breadcrumb'])
  })
})

describe('a component that asks which parts of the window are shown', () => {
  let draws = 0
  function Asks() {
    draws += 1
    const shown = usePartsShown()
    return <i data-legend={shown('legend')} />
  }
  const legend = (): string | null => page.host.querySelector('i')!.getAttribute('data-legend')
  const show = (lens: FactoryLens): void => act(() => useUI.getState().setLens(lens))

  it('is not drawn again in the classic UI at a change of what the shapes show (a guard)', () => {
    act(() => page.root.render(<Asks />))
    const before = draws
    show('waiting')
    show('none')
    expect([draws, legend()]).toEqual([before, 'true'])
  })

  it('is drawn again in the simple UI when the legend comes or goes, and not at a step from one lens to the next', () => {
    startShell('lean')
    act(() => page.root.render(<Asks />))
    expect(legend()).toBe('false')
    show('waiting')
    expect(legend()).toBe('true')
    const before = draws
    show('time')
    expect([draws, legend()]).toEqual([before, 'true'])
    show('none')
    expect(legend()).toBe('false')
  })
})
