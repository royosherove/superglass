// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { sampleDocument } from '../../commands/defs/testkit'
import { splitDefs } from '../../commands/meta'
import type { CommandDef } from '../../commands/meta'
import { PRESENTING, presentCommands } from '../../commands/present'
import { installHotkeys, registerCommands, runCommand, unregisterCommands } from '../../commands/registry'
import { registerSlides } from '../../commands/slides'
import type { Slides } from '../../commands/slides'
import { openScenario, useRun } from '../../factory'
import type { CameraPose } from '../../model/types'
import { setRightClickAt } from '../../scene/overlay/rightClickAt'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { PRESENTING_KEYS_MS } from '../chrome/toastList'
import { scenarioName } from '../factory/scenarios'
import { Toasts } from '../Toasts'
import ModeNote, { STAYS_MS } from './ModeNote'

/*
 * The line while presenting, in a DOM without layout and with the clock in hand: when it stands, what it says,
 * and that its controls turn the slides and end presenting without taking the keyboard. The chrome's messages
 * are on the page beside it, as in the app, and the commands that are heard while presenting are the
 * registry's own; the three commands of other files that the line has a control for are stand-ins that write
 * down that they ran. How it looks is seen in the running app.
 */

/** What the stand-ins ran, and whether the spotlight can be turned and is on. */
const ran: string[] = []
const light = { on: true, canRun: true }
const OTHERS: CommandDef[] = [
  { id: 'view.saveView', title: 'Save this view', group: 'View', keys: ['Alt+Shift+S'], run: () => void ran.push('view.saveView') },
  { id: 'diagram.close', title: 'Back to the diagram above', group: 'View', keys: ['Shift+Mod+Enter'], run: () => void ran.push('diagram.close') },
  {
    id: 'factory.present.spotlight',
    title: 'Spotlight while presenting',
    group: 'Factory',
    run: () => void (light.on = !light.on),
    enabled: () => light.canRun,
    checked: () => light.on,
    meta: { hint: 'What the step touches stands out', unavailable: 'Spotlight marks the steps of a story' },
  },
]

let host: HTMLDivElement
let root: Root

const note = () => host.querySelector<HTMLElement>('.modes-note')!
const shown = () => note().hasAttribute('data-shown')
const pointerMoves = () => act(() => void window.dispatchEvent(new Event('pointermove')))
const line = () => note().querySelector('.modes-note__line')!.textContent
/** The line's controls by what each says, its key caps with it. */
const controls = () => [...note().querySelectorAll('button')]
const control = (words: string) => controls().find((button) => button.textContent?.startsWith(words))!
const wait = (ms: number) => act(() => void vi.advanceTimersByTime(ms))
/** The pointer comes onto the line, or leaves it: React hears an enter and a leave as an over and an out. */
const pointerOnLine = (on: boolean) => act(() => void note().dispatchEvent(new MouseEvent(on ? 'pointerover' : 'pointerout', { bubbles: true })))
/** The words of the chrome's messages that are on the page, one that is fading out among them. */
const messagesOnPage = (): string[] => [...host.querySelectorAll('.chrome-toast__text')].map((words) => words.textContent ?? '')
/** A message is drawn and taken away a moment after the store changes: the observers of the page hear of it then. */
const pageSettles = () => act(async () => void (await Promise.resolve()))
/** A key pressed while a control of the line has the keyboard, as the browser tells that control. */
const pressOn = (button: HTMLElement, key: string): KeyboardEvent => {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })
  act(() => void button.dispatchEvent(event))
  return event
}

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  vi.useFakeTimers()
  registerCommands(splitDefs([...presentCommands(), ...OTHERS]))
  ran.length = 0
  Object.assign(light, { on: true, canRun: true })
  useUI.setState({ appMode: 'factory', presenting: true, showUI: false, toasts: [] })
  useRun.setState({ beat: -1, beats: 0, motion: 'beats' })
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() =>
    root.render(
      <>
        <Toasts />
        <ModeNote />
      </>,
    ),
  )
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  vi.useRealTimers()
  useUI.setState({ presenting: false, showUI: true, toasts: [] })
  useRun.setState({ beat: -1, beats: 0, motion: 'beats' })
  unregisterCommands([...presentCommands(), ...OTHERS].map((command) => command.id))
})

describe('the line while presenting', () => {
  it('is not seen while the pointer rests: the stage is bare', () => {
    expect(shown()).toBe(false)
    wait(10_000)
    expect(shown()).toBe(false)
  })

  it('stands when the pointer moves and goes three seconds after it rests', () => {
    pointerMoves()
    expect(shown()).toBe(true)
    wait(STAYS_MS - 1)
    expect(shown()).toBe(true)
    wait(1)
    expect(shown()).toBe(false)
    // Each move starts the three seconds again.
    pointerMoves()
    wait(2000)
    pointerMoves()
    wait(2000)
    expect(shown()).toBe(true)
    expect(STAYS_MS).toBe(3000)
  })

  it('stays while the pointer lies on it, and goes three seconds after the pointer left it', () => {
    pointerMoves()
    pointerOnLine(true)
    wait(STAYS_MS * 3)
    expect(shown()).toBe(true)
    pointerOnLine(false)
    wait(STAYS_MS)
    expect(shown()).toBe(false)
  })

  it('waits until the keys have left the page, not only the store: the two never stand together', async () => {
    act(() => useUI.getState().toast(PRESENTING))
    await pageSettles()
    pointerMoves()
    expect(shown()).toBe(false)
    // The command lets go of the keys in the store a little before their three seconds on the page are up.
    act(() => useUI.setState({ toasts: [] }))
    await pageSettles()
    expect(messagesOnPage()).toEqual([PRESENTING])
    expect(shown()).toBe(false)
    // Their three seconds are up: the message fades, and is still on the page while it does.
    wait(PRESENTING_KEYS_MS)
    await pageSettles()
    pointerMoves()
    expect(messagesOnPage()).toEqual([PRESENTING])
    expect(shown()).toBe(false)
    wait(500)
    await pageSettles()
    pointerMoves()
    expect(messagesOnPage()).toEqual([])
    expect(shown()).toBe(true)
  })

  it('names the scenario in hand and says how far it is, with no count before the first step', () => {
    const name = scenarioName(openScenario())
    expect(note().querySelector('.modes-note__line')!.textContent).toBe(`Presenting “${name}”.`)
    act(() => useRun.setState({ beat: 1, beats: 7 }))
    expect(note().querySelector('.modes-note__line')!.textContent).toBe(`Presenting “${name}”, step 2 of 7.`)
  })

  it('says no count where the run plays in time (Simulate, Observe): there the playhead is not on a step', () => {
    const name = scenarioName(openScenario())
    act(() => useRun.setState({ motion: 'time', beat: 11, beats: 12 }))
    expect(note().querySelector('.modes-note__line')!.textContent).toBe(`Presenting “${name}”.`)
  })

  it('says the last step, since "next" goes nowhere there, and comes when "next" is asked on it', () => {
    const name = scenarioName(openScenario())
    act(() => useRun.setState({ beat: 6, beats: 7 }))
    expect(line()).toBe(`Presenting “${name}”, step 7 of 7, the last. Home goes back to the start.`)
    expect(control('Next').disabled).toBe(true)
    // It came with the step and went again: the pointer rests.
    wait(STAYS_MS)
    expect(shown()).toBe(false)
    act(() => void window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' })))
    expect(shown()).toBe(false)
    act(() => void runCommand('run.stepForward.present'))
    expect(shown()).toBe(true)
    wait(STAYS_MS)
    expect(shown()).toBe(false)
  })

  it('comes by itself with every change of slide, the pointer at rest, and goes after three seconds: the count is seen with a clicker in hand', () => {
    act(() => useRun.setState({ beat: 1, beats: 7 }))
    expect(shown()).toBe(true)
    wait(STAYS_MS - 1)
    expect(shown()).toBe(true)
    wait(1)
    expect(shown()).toBe(false)
    act(() => useRun.setState({ beat: 2 }))
    expect(shown()).toBe(true)
    wait(STAYS_MS)
    // A run that plays by itself turns its steps with nobody at the keys: the stage stays bare.
    act(() => useRun.setState({ playing: true, beat: 3 }))
    expect(shown()).toBe(false)
    act(() => useRun.setState({ playing: false }))
  })

  it('comes by itself when the keys have left the page: what is presented and how far it is, before the first key', async () => {
    act(() => useUI.getState().toast(PRESENTING))
    await pageSettles()
    act(() => useUI.setState({ toasts: [] }))
    await pageSettles()
    // Their three seconds are up, and their message has faded: nothing is beside the line when it comes.
    wait(PRESENTING_KEYS_MS)
    await pageSettles()
    expect(shown()).toBe(false)
    wait(500)
    await pageSettles()
    expect(messagesOnPage()).toEqual([])
    expect(shown()).toBe(true)
    wait(STAYS_MS)
    expect(shown()).toBe(false)
  })

  it('comes with a button of the pointer pressed on the stage, as with a move', () => {
    act(() => void window.dispatchEvent(new Event('pointerdown')))
    expect(shown()).toBe(true)
    wait(STAYS_MS)
    expect(shown()).toBe(false)
  })

  it('has "Back", "Next", the checkbox "Spotlight" and "End presenting" in AI factory, each with the key of the command it runs', () => {
    const stepped = { stepForward: vi.fn(), stepBack: vi.fn(), holdCamera: vi.fn() }
    act(() => useRun.setState({ ...stepped, beat: 1, beats: 7 }))
    expect(controls().map((button) => button.textContent)).toEqual(['Back←', 'Next→', 'Spotlight', 'End presentingEsc'])
    act(() => control('Next').click())
    act(() => control('Back').click())
    expect([stepped.stepForward, stepped.stepBack].map((move) => move.mock.calls.length)).toEqual([1, 1])
    const end = control('End presenting')
    expect(end.getAttribute('aria-keyshortcuts')).toBe('Escape')
    act(() => end.click())
    expect(useUI.getState().presenting).toBe(false)
  })

  it('has no answer of its own to a right click: the one door of presenting hands it to the stage under it, at the point of the click, and keeps the browser’s own menu away', () => {
    const stageAnswers = vi.fn()
    setRightClickAt(stageAnswers)
    try {
      const asked = new MouseEvent('contextmenu', { button: 2, bubbles: true, cancelable: true, clientX: 900, clientY: 20 })
      act(() => void note().dispatchEvent(asked))
      expect(asked.defaultPrevented).toBe(true)
      expect(stageAnswers.mock.calls).toEqual([[{ x: 900, y: 20 }]])
    } finally {
      setRightClickAt(null)
    }
  })

  it('greys "Back" before the first step, where nothing is before', () => {
    expect(control('Back').disabled).toBe(true)
    expect(control('Next').disabled).toBe(false)
    act(() => useRun.setState({ beat: 0, beats: 7 }))
    expect(control('Back').disabled).toBe(false)
  })

  it('turns the spotlight by its checkbox, live, and shows its tick', () => {
    const box = () => control('Spotlight')
    expect(box().getAttribute('role')).toBe('checkbox')
    expect(box().getAttribute('aria-checked')).toBe('true')
    act(() => box().click())
    expect(light.on).toBe(false)
    // The command says its state through the stores it reads: any change of them reads it again.
    act(() => useUI.setState({ toasts: [] }))
    expect(box().getAttribute('aria-checked')).toBe('false')
  })

  it('greys the checkbox where its command cannot run and says the command’s own reason; with no such command it is not drawn', () => {
    light.canRun = false
    act(() => useRun.setState({ motion: 'time' }))
    const box = control('Spotlight')
    expect(box.getAttribute('aria-disabled')).toBe('true')
    act(() => box.click())
    expect(light.on).toBe(true)
    act(() => void box.dispatchEvent(new MouseEvent('pointerover', { bubbles: true })))
    wait(2000)
    expect(document.querySelector('[role="tooltip"]')?.textContent).toContain('Spotlight marks the steps of a story')
    act(() => unregisterCommands(['factory.present.spotlight']))
    expect(controls().map((button) => button.textContent)).toEqual(['Back←', 'Next→', 'End presentingEsc'])
  })

  it('has "Save this view" before the checkbox in Basic, names the drawing and its saved view, and says how a slide is made where there is none', () => {
    const name = useDoc.getState().doc.name
    act(() => useUI.setState({ appMode: 'basic' }))
    act(() => useUI.setState({ presenting: true }))
    expect(line()).toBe(`Presenting “${name}”. No saved view yet: place the view and press “Save this view”. Each one is a slide.`)
    expect(controls().map((button) => button.textContent)).toEqual(['Back←', 'Next→', 'Save this viewAltShiftS', 'Spotlight', 'End presentingEsc'])
    expect(control('Back').disabled && control('Next').disabled).toBe(true)
    act(() => control('Save this view').click())
    expect(ran).toEqual(['view.saveView'])
    // A view saved while presenting is a slide at once, and the line says it at once.
    const pose: CameraPose = { position: [0, 500, 0], target: [0, 0, 0], projection: 'orthographic', zoom: 2 }
    const saved = useDoc.getState().doc.views.length
    act(() => void useDoc.getState().saveView('Overview', pose))
    expect(line()).toBe(`Presenting “${name}”, view ${saved + 1} of ${saved + 1}, the last: “Overview”.`)
  })

  it('turns the spotlight by its checkbox in Basic too, live, with its tick, and Tab reaches it', () => {
    act(() => useUI.setState({ appMode: 'basic' }))
    act(() => useUI.setState({ presenting: true }))
    const box = () => control('Spotlight')
    expect(box().getAttribute('role')).toBe('checkbox')
    expect(box().tabIndex).toBe(0)
    expect(box().getAttribute('aria-checked')).toBe('true')
    act(() => box().click())
    expect(light.on).toBe(false)
    act(() => useUI.setState({ toasts: [] }))
    expect(box().getAttribute('aria-checked')).toBe('false')
  })

  it('has no checkbox in a walk of phases in Basic, where it would turn nothing', () => {
    let walks = true
    const phase: Slides = { word: 'phase', count: 3, at: 1, canGoBack: false, empty: false, canGoOn: true, next: () => true, back: () => undefined, first: () => undefined, to: () => true }
    registerSlides(() => walks, { begin: () => undefined, now: () => phase })
    try {
      act(() => useUI.setState({ appMode: 'basic' }))
      act(() => useUI.setState({ presenting: true }))
      expect(controls().map((button) => button.textContent)).toEqual(['Back←', 'Next→', 'Save this viewAltShiftS', 'End presentingEsc'])
    } finally {
      walks = false
    }
  })

  it('has the way out of a diagram inside a shape while the stage is in one, by that command’s own title, and with Esc on it: there Esc goes back out, and "End presenting" names no key', () => {
    act(() => {
      useDoc.getState().setDocument(sampleDocument())
      useDoc.getState().createSubDiagram('b', 'Inside it')
      useDoc.getState().enterDiagram('b')
    })
    expect(line()).toContain('inside “Inside it”')
    expect(controls().map((button) => button.textContent)).toEqual(['Back←', 'Next→', 'Back to the diagram aboveEsc', 'Spotlight', 'End presenting'])
    const out = control('Back to the diagram above')
    expect(out.getAttribute('aria-keyshortcuts')).toBe('Escape')
    expect(control('End presenting').getAttribute('aria-keyshortcuts')).toBeNull()
    act(() => out.click())
    expect(ran).toEqual(['diagram.close'])
    // "End presenting" ends it from inside the diagram too, by a press.
    act(() => control('End presenting').click())
    expect(useUI.getState().presenting).toBe(false)
    // On the top diagram Esc is the key of "End presenting" again.
    act(() => {
      useUI.setState({ presenting: true })
      useDoc.getState().setDocument(sampleDocument())
    })
    expect(control('End presenting').textContent).toBe('End presentingEsc')
  })

  it('takes the keyboard by Tab alone: each control can be tabbed to, the line says what it is and stands while one has the keyboard, and a press with the pointer moves no focus', () => {
    expect(note().getAttribute('role')).toBe('group')
    expect(note().getAttribute('aria-label')).toBe('Presenting')
    // What it says of the slides is told to a screen reader as it changes.
    expect(note().querySelector('.modes-note__line')!.getAttribute('role')).toBe('status')
    for (const button of controls()) {
      expect(button.tabIndex, button.textContent ?? '').toBe(0)
      const press = new MouseEvent('mousedown', { bubbles: true, cancelable: true })
      act(() => void button.dispatchEvent(press))
      expect(press.defaultPrevented, button.textContent ?? '').toBe(true)
    }
    act(() => control('Next').focus())
    expect(shown()).toBe(true)
    wait(STAYS_MS * 2)
    expect(shown()).toBe(true)
    act(() => control('Next').blur())
    expect(shown()).toBe(false)
  })

  it('gives a key the stage hears back to the stage from a control that has the keyboard, and the keyboard with it: a clicker is never dead', () => {
    /** The page's keyboard, as the registry is in the app: it takes the arrows and Escape, and nothing else here. */
    const heard: string[] = []
    const onPage = (event: KeyboardEvent) => {
      if (event.target !== document.body || !['ArrowRight', 'Escape'].includes(event.key)) return
      heard.push(event.key)
      event.preventDefault()
    }
    window.addEventListener('keydown', onPage)
    try {
      act(() => control('Next').focus())
      expect(pressOn(control('Next'), 'ArrowRight').defaultPrevented).toBe(true)
      expect(heard).toEqual(['ArrowRight'])
      expect(document.activeElement).not.toBe(control('Next'))
      // What presses the control and what leaves it are its own, and a key no command takes goes its own way.
      act(() => control('Next').focus())
      for (const key of ['Enter', ' ', 'Tab', 'Shift', 'End']) expect(pressOn(control('Next'), key).defaultPrevented, key).toBe(false)
      expect(heard).toEqual(['ArrowRight'])
      expect(document.activeElement).toBe(control('Next'))
    } finally {
      window.removeEventListener('keydown', onPage)
    }
  })

  it('leaves the keyboard on the control while a modifier goes down: Shift on the way to Shift+Tab is no command’s key, and the keyboard never leaves', () => {
    const left = vi.fn()
    act(() => control('Next').focus())
    control('Next').addEventListener('blur', left)
    const shift = new KeyboardEvent('keydown', { key: 'Shift', shiftKey: true, bubbles: true, cancelable: true })
    act(() => void control('Next').dispatchEvent(shift))
    expect(left).not.toHaveBeenCalled()
    expect(document.activeElement).toBe(control('Next'))
  })

  it('ends presenting at the first Esc from a control that has the keyboard: the app’s own keyboard hears it, where the kit lets Esc only leave a control', () => {
    const uninstall = installHotkeys(window)
    // No button of the pointer is down: with one down the kit leaves Esc to the gesture, which is another rule.
    window.dispatchEvent(new Event('pointerup'))
    try {
      // On the top diagram: inside the diagram of a shape Esc goes back out first (the next test).
      act(() => useDoc.getState().setDocument(sampleDocument()))
      act(() => control('Next').focus())
      expect(pressOn(control('Next'), 'Escape').defaultPrevented).toBe(true)
      expect(useUI.getState().presenting).toBe(false)
    } finally {
      uninstall()
    }
  })

  it('goes back out of the diagram inside a shape at Esc from a control that has the keyboard, and presenting goes on', () => {
    const uninstall = installHotkeys(window)
    window.dispatchEvent(new Event('pointerup'))
    try {
      act(() => {
        useDoc.getState().setDocument(sampleDocument())
        useDoc.getState().createSubDiagram('b', 'Inside it')
        useDoc.getState().enterDiagram('b')
      })
      act(() => control('Next').focus())
      expect(pressOn(control('Next'), 'Escape').defaultPrevented).toBe(true)
      expect(ran).toEqual(['diagram.close'])
      expect(useUI.getState().presenting).toBe(true)
    } finally {
      act(() => useDoc.getState().setDocument(sampleDocument()))
      uninstall()
    }
  })
})
