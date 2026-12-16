// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerAllCommands } from '../../commands/defs'
import { doc, resetApp, sampleDocument, select, ui } from '../../commands/defs/testkit'
import { commandUnavailable } from '../../commands/meta'
import { getCommand, isEnabled, runCommand } from '../../commands/registry'
import { useRun } from '../../factory/runStore'
import { markNotMeantToRun } from '../../model/notMeantToRun'
import { phasesOf } from '../../model/phases'
import { FIXTURE_PHASES, phasesFixture } from '../../model/phasesFixture'
import { useUI } from '../../store/uiStore'
import { keyboardOnMark } from './actions'
import { openTabPressed } from './hold'
import { phaseFactChanged, registerPhaseFact } from './barParts'
import { PhaseBar } from './PhaseBar'
import { askRemoval, rename, showFirstCard, usePhaseBar } from './store'
import { placeWindow, putWindowAway, showWindow, usePhasesWindow } from './windowKept'
import * as words from './words'

vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())

/* The phases' ONE window in a DOM without layout: what it holds in each state, its x, and how it comes back. Where it stands and how tall it is are the running app's. */

const { pilot: PILOT, scale: SCALE } = FIXTURE_PHASES
const KEY = 'superglass.phasesWindow.v1'
let host: HTMLElement
let root: Root

const find = (testId: string) => host.querySelector<HTMLElement>(`[data-testid="${testId}"]`)
const radios = () => [...host.querySelectorAll<HTMLElement>('[role="radio"]')]
const x = () => host.querySelector<HTMLElement>(`[aria-label="${words.WINDOW.hide.title}"]`)!
const away = () => usePhasesWindow.getState().away

beforeAll(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  Element.prototype.scrollIntoView ??= () => {}
  useUI.setState({ appMode: 'factory' })
  registerAllCommands()
})

function mount(drawing = phasesFixture()): void {
  resetApp(drawing)
  useUI.setState({ appMode: 'factory', factoryView: 'phases', phaseAt: null, showUI: true, toasts: [] })
  usePhaseBar.setState({ card: null, renaming: null, removing: null, keyboard: null })
  showWindow()
  placeWindow(null)
  host = document.createElement('div')
  host.className = 'app__stage'
  document.body.append(host)
  root = createRoot(host)
  act(() => root.render(<PhaseBar />))
}

beforeEach(() => mount())
afterEach(() => {
  act(() => root.unmount())
  host.remove()
  vi.unstubAllGlobals()
})

describe('the phases’ window: what it is', () => {
  it('is ONE named group that is no bar of the stage: a head with its name first and the x last, then a body', () => {
    const bar = find('phase-bar')!
    expect(host.querySelectorAll('.k-window')).toHaveLength(1)
    expect(bar.className).toBe('k-window ph-bar')
    expect(bar.getAttribute('role')).toBe('group')
    expect(bar.getAttribute('aria-label')).toBe('Phases')
    expect(bar.hasAttribute('data-stage-bar')).toBe(false)
    expect(bar.closest('.ph-band')).not.toBeNull()
    const head = bar.querySelector('.k-window__head')!
    expect(head.firstElementChild?.textContent).toBe('Phases')
    expect(head.lastElementChild).toBe(x())
    expect(head.contains(find('phase-named'))).toBe(true)
    expect([...bar.querySelector('.k-window__body')!.children].map((row) => row.className)).toEqual(['ph-row', 'ph-row ph-row--quiet'])
  })

  it('with no phase in hand names “All phases at once” in its head and says what that means in its news', () => {
    expect(find('phase-named')?.textContent).toBe('All phases at once')
    expect(find('phase-news')?.textContent).toBe(words.ALL_AT_ONCE_LINE)
    expect(find('phase-named')?.hasAttribute('title')).toBe(false)
  })

  it('says the number of the phase in hand whole in the number’s own tooltip: cut in the window, it is one rest of the pointer away', () => {
    const whole = 'Done 16 a day, was 16 a day (the same)'
    const stop = registerPhaseFact(() => ({ say: whole }))
    act(() => radios()[1].click())
    act(() => phaseFactChanged())
    const fact = find('phase-named')!.querySelector('.ph-plate__fact')
    stop()
    expect(fact?.textContent).toBe(whole)
    expect(fact?.getAttribute('title')).toBe(whole)
  })

  it('says no fact in its head for a drawing marked as a picture, whatever is told: the phase’s name and its place alone', () => {
    const stop = registerPhaseFact(() => ({ say: 'No number: this drawing is marked as a picture.' }))
    act(() => root.unmount())
    host.remove()
    const marked = phasesFixture()
    markNotMeantToRun(marked.factory!, true)
    mount(marked)
    act(() => radios()[1].click())
    const named = find('phase-named')!
    stop()
    expect(named.querySelector('.ph-plate__fact')).toBeNull()
    expect(named.textContent).toBe('Pilot2 of 3')
  })

  it('names the phase in hand in its head by the plate’s own part, with its place; its sentence is the head’s tooltip and no row', () => {
    act(() => radios()[2].click())
    const named = find('phase-named')!
    expect(named.querySelector('.ph-plate__name')?.textContent).toBe('Scale')
    expect(named.querySelector('.ph-plate__name')?.getAttribute('title')).toBe('Scale')
    expect(named.querySelector('.ph-plate__at')?.textContent).toBe('3 of 3')
    const about = phasesOf(doc())[2].about
    expect(about).toBeTruthy()
    expect(named.getAttribute('title')).toBe(about)
    expect([...find('phase-bar')!.querySelector('.k-window__body')!.children].map((row) => row.className)).toEqual(['ph-row', 'ph-row ph-row--quiet'])
  })

  it('holds the field of a name in the radios’ place while a phase is renamed', () => {
    act(() => rename(PILOT))
    const row = find('phase-bar')!.querySelector('.ph-row')!
    expect(row.querySelector('input')?.value).toBe('Pilot')
    expect(radios()).toEqual([])
  })

  it('holds the row “Comes in with / Gone from” in the place of the news’ row while something is selected: one row for the other', () => {
    const rows = (): number => find('phase-bar')!.querySelectorAll('.k-window__body > .ph-row').length
    const before = rows()
    expect(find('phase-marks')).toBeNull()
    act(() => select(['n_reviewer_agent']))
    expect(find('phase-bar')!.querySelector('.k-window__body')!.contains(find('phase-marks'))).toBe(true)
    expect(find('phase-news')).toBeNull()
    expect(rows()).toBe(before)
    act(() => select([]))
    expect(find('phase-marks')).toBeNull()
    expect(find('phase-news')).not.toBeNull()
  })

  it('says the news whole in its tooltip, so a line the row cuts can still be read', () => {
    expect(find('phase-news')?.getAttribute('title')).toBe(words.ALL_AT_ONCE_LINE)
  })

  it('has the same rows with a run on the stage as without: what the run is of is the status line’s to say, not the window’s', async () => {
    const body = (): Element => find('phase-bar')!.querySelector('.k-window__body')!
    const rows = body().childElementCount
    await act(async () => useRun.getState().ensure())
    expect(useRun.getState().run).not.toBeNull()
    expect(body().childElementCount).toBe(rows)
    expect(find('phase-bar')!.textContent).not.toContain(words.RUN_OF_ALL)
  })
})

describe('the phases’ window: its x and the ways back', () => {
  it('the x puts it away and that is kept in the browser; Escape on the window does not', () => {
    act(() => void radios()[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })))
    expect(find('phase-bar')).not.toBeNull()
    act(() => x().click())
    expect(find('phase-bar')).toBeNull()
    expect(host.querySelector('.ph-band')).toBeNull()
    expect(JSON.parse(localStorage.getItem(KEY)!)).toEqual({ away: true, at: null })
  })

  it('the x pressed by a key asks the keyboard onto what brings the window back; pressed by a pointer it asks nothing', () => {
    act(() => void x().dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 })))
    expect(away()).toBe(true)
    expect(usePhaseBar.getState().keyboard).toBeNull()
    act(() => showWindow())
    act(() => x().click())
    expect(away()).toBe(true)
    expect(usePhaseBar.getState().keyboard).toBe('show')
    usePhaseBar.setState({ keyboard: null })
  })

  it('the x is named by what it does, in the words of the command that hides', () => {
    expect(x().getAttribute('aria-label')).toBe(getCommand('phase.windowHide')!.title)
    expect(getCommand('phase.windowHide')!.title).toBe('Hide the phases’ window')
  })

  it('with the window in sight “Hide the phases’ window” can run and “Show the phases’ window” cannot, and says why; a press hides', () => {
    expect(isEnabled(getCommand('phase.windowHide')!)).toBe(true)
    expect(isEnabled(getCommand('phase.window')!)).toBe(false)
    expect(commandUnavailable('phase.window')).toBe(words.WINDOW.show.cannot)
    act(() => void runCommand('phase.windowHide'))
    expect(away()).toBe(true)
  })

  it('with the window put away “Show the phases’ window” can run and “Hide the phases’ window” cannot, and says why; a press shows', () => {
    act(() => putWindowAway())
    expect(isEnabled(getCommand('phase.window')!)).toBe(true)
    expect(isEnabled(getCommand('phase.windowHide')!)).toBe(false)
    expect(commandUnavailable('phase.windowHide')).toBe(words.WINDOW.hide.cannot)
    act(() => void runCommand('phase.window'))
    expect(away()).toBe(false)
    expect(find('phase-bar')).not.toBeNull()
  })

  it('neither command changes its title or has a key', () => {
    for (const putAway of [false, true]) {
      if (putAway) act(() => putWindowAway())
      expect([getCommand('phase.window')!.title, getCommand('phase.windowHide')!.title]).toEqual(['Show the phases’ window', 'Hide the phases’ window'])
    }
    expect([getCommand('phase.window')!.keys ?? [], getCommand('phase.windowHide')!.keys ?? []]).toEqual([[], []])
  })

  it('from a view that shows every phase “Show the phases’ window” can run, goes to the view Phases and shows a window that was away; “Hide” cannot run there', () => {
    act(() => putWindowAway())
    act(() => useUI.setState({ factoryView: 'bottleneck' }))
    expect(isEnabled(getCommand('phase.windowHide')!)).toBe(false)
    act(() => void runCommand('phase.window'))
    expect(ui().factoryView).toBe('phases')
    expect(away()).toBe(false)
  })

  it('from a view that shows every phase, with the window not away, “Show” can still run: the window is not in sight there', () => {
    act(() => useUI.setState({ factoryView: 'bottleneck' }))
    expect(isEnabled(getCommand('phase.window')!)).toBe(true)
    act(() => void runCommand('phase.window'))
    expect(ui().factoryView).toBe('phases')
    expect(away()).toBe(false)
  })

  it('both are greyed on a drawing with no phases, and say why', () => {
    act(() => root.unmount())
    host.remove()
    mount(sampleDocument())
    for (const id of ['phase.window', 'phase.windowHide']) {
      expect(isEnabled(getCommand(id)!), id).toBe(false)
      expect(commandUnavailable(id), id).toBe(words.NO_PHASES)
    }
  })

  it('what is drawn IN the window brings a window that was away: the field of a name, the question before a removal, the first card', () => {
    act(() => putWindowAway())
    act(() => rename(PILOT))
    expect(find('phase-bar')!.querySelector('input')).not.toBeNull()
    act(() => rename(null))
    act(() => putWindowAway())
    act(() => askRemoval(SCALE))
    expect(away()).toBe(false)
    act(() => askRemoval(null))
    act(() => putWindowAway())
    act(() => showFirstCard(doc().id))
    expect(find('phase-card')).not.toBeNull()
  })

  it('a press on the open tab shows a window that was away, in the view Phases alone and on a drawing with phases alone', () => {
    act(() => putWindowAway())
    act(() => useUI.setState({ factoryView: 'build' }))
    openTabPressed()
    expect(away()).toBe(true)
    act(() => useUI.setState({ factoryView: 'phases' }))
    act(() => openTabPressed())
    expect(away()).toBe(false)
    act(() => root.unmount())
    host.remove()
    mount(sampleDocument())
    putWindowAway()
    openTabPressed()
    expect(away()).toBe(true)
  })

  it('“Comes in with” from the list of commands goes to the options’ row while the window is away, and to the window’s field while it is in sight', () => {
    act(() => select(['n_reviewer_agent']))
    act(() => keyboardOnMark('comesIn'))
    expect(usePhaseBar.getState().keyboard).toBe('comesIn')
    act(() => usePhaseBar.setState({ keyboard: null }))
    act(() => putWindowAway())
    act(() => keyboardOnMark('comesIn'))
    expect(usePhaseBar.getState().keyboard).toBeNull()
  })

  it('tells the stage its height while it stands at its first place and takes the word back when it is put away or moved', () => {
    act(() => root.unmount())
    host.remove()
    vi.stubGlobal(
      'ResizeObserver',
      class {
        private readonly told: () => void
        constructor(told: () => void) {
          this.told = told
        }
        observe() {
          this.told()
        }
        disconnect() {}
      },
    )
    mount()
    expect(host.style.getPropertyValue('--ph-h')).toBe('0px')
    act(() => x().click())
    expect(host.style.getPropertyValue('--ph-h')).toBe('')
    act(() => showWindow())
    expect(host.style.getPropertyValue('--ph-h')).toBe('0px')
    act(() => placeWindow({ x: 300, y: 200 }))
    expect(host.style.getPropertyValue('--ph-h')).toBe('')
  })
})

describe('the phases’ window: moved by a person', () => {
  const PLACE = { x: 300, y: 200 }
  const twice = (on: Element) => act(() => void on.dispatchEvent(new MouseEvent('dblclick', { bubbles: true })))

  it('at its first place it stands in the band and carries no mark; moved, it carries `data-moved`, stands in a layer of its own that takes no press, and its place is kept', () => {
    expect(find('phase-bar')!.hasAttribute('data-moved')).toBe(false)
    act(() => placeWindow(PLACE))
    const bar = find('phase-bar')!
    expect(bar.hasAttribute('data-moved')).toBe(true)
    expect(host.querySelector('.ph-band')).toBeNull()
    expect(bar.parentElement?.className).toBe('ph-moved')
    expect(JSON.parse(localStorage.getItem(KEY)!)).toEqual({ away: false, at: PLACE })
    const sheet = readFileSync('src/ui/phases/phases.css', 'utf8')
    expect(sheet).toMatch(/\n\.ph-band,\n\.ph-moved \{[^}]*pointer-events: none;/)
    // What starts the page's bars under the window names the band alone: a moved window ends no strip of the stage's top.
    expect(sheet).not.toContain(':has(.ph-moved)')
  })

  it('the x on a moved window keeps its place: shown again, it stands where it stood', () => {
    act(() => placeWindow(PLACE))
    act(() => x().click())
    expect(usePhasesWindow.getState()).toMatchObject({ away: true, at: PLACE })
    act(() => void runCommand('phase.window'))
    expect(find('phase-bar')!.hasAttribute('data-moved')).toBe(true)
  })

  it('the command of the chip’s corner waits while the window is in sight and where no phase holds, and says why; with the window away each run takes the chip one corner on, round the four, with no key of its own', () => {
    const corner = getCommand('phase.chipCorner')!
    expect(corner.title).toBe(words.WINDOW.corner.title)
    expect(corner.title).toContain(words.SHOW_PHASES)
    expect(corner.keys ?? []).toEqual([])
    expect(isEnabled(corner)).toBe(false)
    expect(commandUnavailable('phase.chipCorner')).toBe(words.WINDOW.corner.cannot)
    act(() => putWindowAway())
    expect(isEnabled(corner)).toBe(true)
    const seen: string[] = []
    for (let run = 0; run < 4; run++) {
      act(() => void runCommand('phase.chipCorner'))
      seen.push(usePhasesWindow.getState().corner)
    }
    expect(seen).toEqual(['bottomLeft', 'topLeft', 'topRight', 'bottomRight'])
    expect(usePhasesWindow.getState().away).toBe(true)
    act(() => useUI.setState({ factoryView: 'bottleneck' }))
    expect(isEnabled(corner)).toBe(false)
    expect(commandUnavailable('phase.chipCorner')).toBe(words.WINDOW.corner.elsewhere)
  })

  it('“Return the phases’ window to its place” is greyed while the window is in its place, and says why; moved, it runs from any view: from one that shows every phase it goes to Phases and shows the window at its first place', () => {
    expect(isEnabled(getCommand('phase.windowHome')!)).toBe(false)
    expect(commandUnavailable('phase.windowHome')).toBe(words.WINDOW.home.cannot)
    act(() => {
      placeWindow(PLACE)
      putWindowAway()
      useUI.setState({ factoryView: 'bottleneck' })
    })
    expect(isEnabled(getCommand('phase.windowHome')!)).toBe(true)
    act(() => void runCommand('phase.windowHome'))
    expect(useUI.getState().factoryView).toBe('phases')
    expect(usePhasesWindow.getState()).toMatchObject({ away: false, at: null })
    expect(find('phase-bar')!.closest('.ph-band')).not.toBeNull()
  })

  it('“Move the phases’ window” brings a window that was away and puts the keyboard on its grip, which is named by what a pull at it does; the keys are then said on the screen, none of them a function key', async () => {
    act(() => putWindowAway())
    await act(async () => {
      runCommand('phase.windowMove')
      await new Promise((served) => setTimeout(served, 5))
    })
    const grip = find('phase-bar')!.querySelector<HTMLElement>('.k-window__grip')!
    // The keyboard comes to the grip a moment after the command; on a busy machine that moment is longer than the five
    // milliseconds above (the case failed about every second run under a load of 65), so the case waits for it.
    await act(async () => {
      await vi.waitFor(() => expect(document.activeElement).toBe(grip), { timeout: 3000, interval: 10 })
    })
    expect(document.activeElement).toBe(grip)
    expect(grip.getAttribute('aria-label')).toBe(words.MOVE_WINDOW)
    expect(getCommand('phase.windowMove')!.title).toBe('Move the phases’ window with the arrow keys')
    const said = find('phase-bar')!.querySelector('.k-window__keys')!.textContent!
    expect(said).toMatch(/^Arrow keys move this window/)
    expect(said).toMatch(/Enter puts it back/)
    expect(said).not.toMatch(/\bF\d/)
    expect([getCommand('phase.windowMove')!.keys ?? [], getCommand('phase.windowHome')!.keys ?? []]).toEqual([[], []])
  })

  it('a double press on the head puts a moved window back in its place; on the phase’s name it renames the phase and sends nothing home', () => {
    act(() => {
      useUI.setState({ phaseAt: PILOT })
      placeWindow(PLACE)
    })
    twice(find('phase-named')!.querySelector('.ph-plate__name')!)
    expect(usePhaseBar.getState().renaming).toBe(PILOT)
    expect(usePhasesWindow.getState().at).toEqual(PLACE)
    twice(find('phase-bar')!.querySelector('.k-window__title')!)
    expect(usePhasesWindow.getState().at).toBeNull()
  })
})
