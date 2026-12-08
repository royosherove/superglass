// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerCommands, unregisterCommands } from '../../commands/registry'
import { installScreenStandIn } from '../../commands/screenStandIn'
import { openScenario } from '../../factory'
import { useUI } from '../../store/uiStore'
import { scenarioName } from '../factory/scenarios'
import { ModeButtons, StageModeButtons } from './ModeButtons'
import { BUILD_ONLY_WORD, MODES, PRESENT_DRAWING_TIP } from './words'

/*
 * The modes' buttons of the top bar, in a DOM without layout: which are drawn, what each says and when one is
 * lit. How much of each the bar has room for is ./fit.test.ts on a model of the bar, and e2e/top-bar.spec.ts in
 * the running app.
 */

let host: HTMLDivElement
let root: Root
const ran: string[] = []
const screen = installScreenStandIn()
const browserChangesScreen = (element: Element | null) => act(() => screen.change(element))

function registerModes(): void {
  registerCommands(
    Object.values(MODES).map((mode) => ({ id: mode.command, title: mode.title, group: 'View', keys: mode === MODES.fullScreen ? ['Alt+Enter'] : ['Shift+5'], run: () => void ran.push(mode.command) })),
  )
}

const button = (command: string) => host.querySelector<HTMLButtonElement>(`button[data-command="${command}"]`)

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  ran.length = 0
  screen.reset()
  registerModes()
  useUI.setState({ appMode: 'factory', showUI: true, presenting: false })
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => root.render(<ModeButtons />))
})

/** Draws the stage's bar's two buttons in place of the top bar's. */
const drawStageButtons = () => act(() => root.render(<StageModeButtons />))

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  unregisterCommands(Object.values(MODES).map((mode) => mode.command))
  useUI.setState({ appMode: 'factory' })
})

describe('the modes’ buttons in the top bar', () => {
  it('are "Present" and "Distraction-free" in AI factory, each with its word in the bar’s folding class, and run their commands: "Full screen" is not there', () => {
    const inOrder = [MODES.present, MODES.buildOnly]
    expect([...host.querySelectorAll('button')].map((b) => b.dataset.command)).toEqual(inOrder.map((mode) => mode.command))
    for (const mode of inOrder) {
      // The word on a button is the mode's name, but for the last, whose name would be a word too many in the bar.
      const word = mode === MODES.buildOnly ? BUILD_ONLY_WORD : mode.title
      const drawn = button(mode.command)!
      expect(drawn.getAttribute('aria-label'), mode.command).toBe(word)
      expect(drawn.querySelector('.chrome-top__word')?.textContent, mode.command).toBe(word)
      expect(drawn.classList.contains('chrome-top__action'), mode.command).toBe(true)
      act(() => drawn.click())
    }
    expect(ran).toEqual(inOrder.map((mode) => mode.command))
  })

  it('names "Distraction-free" in its tooltip as the menu and the list of commands name it: "Distraction-free build"', () => {
    vi.useFakeTimers()
    try {
      act(() => void button(MODES.buildOnly.command)!.dispatchEvent(new MouseEvent('pointerover', { bubbles: true })))
      act(() => void vi.advanceTimersByTime(2000))
      expect(document.querySelector('[role="tooltip"]')?.textContent).toContain('Distraction-free build')
    } finally {
      vi.useRealTimers()
    }
  })

  it('are "Present" alone in Basic’s top bar, with its word, and its tooltip says that the drawing is presented', () => {
    act(() => useUI.setState({ appMode: 'basic' }))
    const buttons = [...host.querySelectorAll('button')]
    expect(buttons.map((b) => b.getAttribute('data-command'))).toEqual([MODES.present.command])
    expect(buttons[0].querySelector('.chrome-top__word')!.textContent).toBe('Present')
    act(() => buttons[0].click())
    expect(ran).toEqual([MODES.present.command])
    vi.useFakeTimers()
    try {
      act(() => void buttons[0].dispatchEvent(new MouseEvent('pointerover', { bubbles: true })))
      act(() => void vi.advanceTimersByTime(2000))
      expect(document.querySelector('[role="tooltip"]')?.textContent).toContain(PRESENT_DRAWING_TIP)
    } finally {
      vi.useRealTimers()
    }
  })

  it('draws no button for a mode whose command is not there: never a greyed dead end', () => {
    act(() => unregisterCommands([MODES.buildOnly.command]))
    expect(button(MODES.buildOnly.command)).toBeNull()
    expect(button(MODES.present.command)).not.toBeNull()
  })

  it('says in the tooltip of "Present" which scenario it will present, by the name the strip shows', () => {
    vi.useFakeTimers()
    try {
      act(() => void button(MODES.present.command)!.dispatchEvent(new MouseEvent('pointerover', { bubbles: true })))
      act(() => void vi.advanceTimersByTime(2000))
      expect(document.querySelector('[role="tooltip"]')?.textContent).toContain(`Present “${scenarioName(openScenario())}”`)
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('the modes’ buttons in the stage’s bar, beside the grid and the zoom', () => {
  const inOrder = [MODES.fullScreen, MODES.present]
  const drawn = () => [...host.querySelectorAll('button')]

  it.each(['factory', 'basic'] as const)('are "Full screen", then "Present", in %s: each a picture named by what a press does, and runs its command', (appMode) => {
    act(() => useUI.setState({ appMode }))
    drawStageButtons()
    expect(drawn().map((b) => b.dataset.command)).toEqual(inOrder.map((mode) => mode.command))
    expect(drawn()[0].getAttribute('aria-label')).toBe('Full screen')
    expect(drawn()[1].getAttribute('aria-label')).toBe(appMode === 'basic' ? PRESENT_DRAWING_TIP : `Present “${scenarioName(openScenario())}”`)
    for (const one of drawn()) act(() => one.click())
    expect(ran).toEqual(inOrder.map((mode) => mode.command))
  })

  it('light "Full screen" and make it say "Leave full screen" for as long as the page has the whole screen', () => {
    drawStageButtons()
    const fullScreen = () => button(MODES.fullScreen.command)!
    expect(fullScreen().getAttribute('aria-pressed')).toBe('false')
    browserChangesScreen(document.documentElement)
    expect(fullScreen().getAttribute('aria-pressed')).toBe('true')
    expect(fullScreen().getAttribute('aria-label')).toBe('Leave full screen')
    // Presenting that found the whole screen leaves it there when it ends: the button is still lit then.
    act(() => useUI.setState({ presenting: true }))
    act(() => useUI.setState({ presenting: false }))
    expect(fullScreen().getAttribute('aria-pressed')).toBe('true')
    // The browser's own way out is followed.
    browserChangesScreen(null)
    expect(fullScreen().getAttribute('aria-pressed')).toBe('false')
    expect(fullScreen().getAttribute('aria-label')).toBe('Full screen')
  })

  it('never light "Present", which is no switch: while presenting the bar is not on the stage', () => {
    drawStageButtons()
    expect(button(MODES.present.command)!.hasAttribute('aria-pressed')).toBe(false)
  })

  it('draw no button for a mode whose command is not there: never a greyed dead end', () => {
    act(() => unregisterCommands([MODES.fullScreen.command]))
    drawStageButtons()
    expect(drawn().map((b) => b.dataset.command)).toEqual([MODES.present.command])
  })
})

describe('"Full screen" in the top bar, where the stage’s pair has given way', () => {
  /** What the page's style sheet leaves of the pair's bar, said by hand: a bar that it took off the stage has no box. */
  let pairHasBox = true
  let boxChanged = () => {}

  beforeEach(() => {
    pairHasBox = true
    vi.stubGlobal(
      'ResizeObserver',
      class {
        tell: () => void
        constructor(tell: () => void) {
          this.tell = tell
        }
        observe(element: Element) {
          if (element.classList.contains('modes-stage-buttons')) boxChanged = this.tell
        }
        disconnect() {}
      },
    )
    vi.spyOn(HTMLElement.prototype, 'getClientRects').mockImplementation(() => (pairHasBox ? [{}] : []) as unknown as DOMRectList)
    // The browser's next frame comes at once.
    vi.stubGlobal('requestAnimationFrame', (run: () => void) => (run(), 0))
    vi.stubGlobal('cancelAnimationFrame', () => {})
    drawBoth()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  const drawBoth = () =>
    act(() =>
      root.render(
        <>
          <ModeButtons />
          <StageModeButtons />
        </>,
      ),
    )
  const sheetTakesPairOff = (off: boolean) =>
    act(() => {
      pairHasBox = !off
      boxChanged()
    })
  const inTopBar = () => [...host.querySelectorAll<HTMLButtonElement>('.modes-buttons button')].map((drawn) => drawn.dataset.command)
  const fullScreenInTopBar = () => host.querySelector<HTMLButtonElement>(`.modes-buttons button[data-command="${MODES.fullScreen.command}"]`)

  it('is not there while the pair stands on the stage: never two', () => {
    expect(inTopBar()).toEqual([MODES.present.command, MODES.buildOnly.command])
  })

  it('stands first in the bar, with its word and its command, for as long as the pair is off the stage: never fewer than before', () => {
    sheetTakesPairOff(true)
    expect(inTopBar()).toEqual([MODES.fullScreen.command, MODES.present.command, MODES.buildOnly.command])
    const drawn = fullScreenInTopBar()!
    expect([drawn.getAttribute('aria-label'), drawn.querySelector('.chrome-top__word')?.textContent]).toEqual([MODES.fullScreen.title, MODES.fullScreen.title])
    act(() => drawn.click())
    expect(ran).toEqual([MODES.fullScreen.command])

    sheetTakesPairOff(false)
    expect(inTopBar()).toEqual([MODES.present.command, MODES.buildOnly.command])
  })

  it('is lit and says "Leave full screen" for as long as the page has the whole screen', () => {
    sheetTakesPairOff(true)
    browserChangesScreen(document.documentElement)
    expect([fullScreenInTopBar()!.getAttribute('aria-label'), fullScreenInTopBar()!.getAttribute('aria-pressed')]).toEqual(['Leave full screen', 'true'])
    browserChangesScreen(null)
    expect([fullScreenInTopBar()!.getAttribute('aria-label'), fullScreenInTopBar()!.getAttribute('aria-pressed')]).toEqual([MODES.fullScreen.title, 'false'])
  })

  it('is AI factory’s, as it was: Basic’s top bar has "Present" alone whatever the stage has room for', () => {
    sheetTakesPairOff(true)
    act(() => useUI.setState({ appMode: 'basic' }))
    expect(inTopBar()).toEqual([MODES.present.command])
  })

  it('leaves the top bar when the stage’s bars leave the page: with the interface hidden nothing has given way', () => {
    sheetTakesPairOff(true)
    act(() => root.render(<ModeButtons />))
    expect(inTopBar()).toEqual([MODES.present.command, MODES.buildOnly.command])
  })
})
