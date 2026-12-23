// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { useRun } from '../factory/runStore'
import { PLAY_KEY } from '../factory/words/playKey'
import { useLoopsAlone } from '../sim/loopsPlay'
import { useSim } from '../sim/simStore'
import { docOf } from '../sim/testkit'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { Button } from '../ui/kit'
import { registerAllCommands } from './defs/index'
import { press, resetApp } from './defs/testkit'
import { commandHint } from './meta'
import { NEXT_SLIDE } from './presentIds'
import { commandsForChord, formatChord, getCommand, installHotkeys, setSingleKeysEnabled, spaceGoesOn } from './registry'

/*
 * Space plays and pauses, by real key events through the hotkeys of the page: the data flow in Basic, the
 * scenario in AI factory. And who has Space: a control that the keyboard reached, a field and an open dialog keep
 * it; everywhere else it is the key of Play.
 */

vi.mock('../export', async () => (await import('./defs/standIns')).exportStandIn())
vi.mock('../persistence', async () => (await import('./defs/standIns')).persistenceStandIn())
vi.mock('../scene/interaction', async () => (await import('./defs/standIns')).interactionStandIn())

type Interface = 'basic' | 'factory'
const PLAY: Record<Interface, string> = { basic: 'flow.toggle', factory: 'run.toggle' }
const INTERFACES: Interface[] = ['basic', 'factory']

let uninstall = () => {}
let host: HTMLDivElement
let root: Root

beforeAll(() => {
  registerAllCommands()
  uninstall = installHotkeys(window)
})
afterAll(() => uninstall())

/** Whether Play is on: what the Play button of the interface shows. */
const plays = (ui: Interface) => getCommand(PLAY[ui])!.checked?.() === true

/** A drawing on which both interfaces have something to play: two shapes and a loop between them. */
function open(ui: Interface): void {
  resetApp(docOf([{ id: 'a' }, { id: 'b', x: 240 }]))
  useDoc.getState().addHomeLoop({ home: 'a', end: 'b' })
  useUI.setState({ appMode: ui, factoryView: 'build', viewMode: '2d', shownNodeIds: null, dialog: null, presenting: false, toasts: [] })
}

/** Space as a keyboard sends it, to whatever has the keyboard. */
const space = (init: KeyboardEventInit = {}) => press('Space', document.activeElement ?? document.body, { key: ' ', ...init })

/** The keyboard reaches a control as Tab brings it there: the control shows the focus ring. */
const reachByKeyboard = (control: HTMLElement) => control.focus()

/**
 * A press of the pointer leaves the focus on a control and shows no focus ring. This DOM draws a ring on whatever
 * has the focus, so the control is made to answer as a browser's does; the real press is a browser case.
 */
function reachByPointer(control: HTMLElement): void {
  const matches = control.matches.bind(control)
  Object.defineProperty(control, 'matches', { value: (selector: string) => selector !== ':focus-visible' && matches(selector) })
  control.focus()
}

function add<K extends keyof HTMLElementTagNameMap>(tag: K, parent: HTMLElement = host): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag)
  parent.append(element)
  return element
}

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  setSingleKeysEnabled(true)
  useSim.setState({ playing: false })
  useLoopsAlone.setState({ playing: false })
  useRun.setState({ playing: false })
  useUI.setState({ appMode: 'basic', viewMode: '2d', dialog: null, presenting: false })
})

describe.each(INTERFACES)('the key of Play in %s', (ui) => {
  beforeEach(() => open(ui))

  it('is Space: a press plays, the next one pauses, and the page does not scroll', () => {
    const first = space()
    expect([plays(ui), first.defaultPrevented]).toEqual([true, true])
    space()
    expect(plays(ui)).toBe(false)
  })

  it('is no longer P: no command has that key, a press of it plays nothing and is left to the browser', () => {
    expect(getCommand(PLAY[ui])!.keys).toEqual(['Space'])
    expect(commandsForChord('P')).toEqual([])
    const letter = press('p')
    expect([plays(ui), letter.defaultPrevented]).toEqual([false, false])
  })

  it('turns Play once while Space is held down: the repeats of the key run nothing', () => {
    space()
    const repeat = space({ repeat: true })
    expect([plays(ui), repeat.defaultPrevented]).toEqual([true, true])
  })

  it('plays with the single-letter shortcuts switched off, as every named key does', () => {
    setSingleKeysEnabled(false)
    space()
    expect(plays(ui)).toBe(true)
  })

  it('plays while presenting too, and is no key of the next step', () => {
    useUI.setState({ presenting: true })
    space()
    expect(plays(ui)).toBe(true)
    const onSpace = commandsForChord('Space').map((command) => command.id)
    expect([onSpace.includes(PLAY[ui]), onSpace.includes(NEXT_SLIDE)]).toEqual([true, false])
  })

  it('plays and then pauses while presenting with the single-letter shortcuts switched off', () => {
    useUI.setState({ presenting: true })
    setSingleKeysEnabled(false)
    space()
    expect(plays(ui)).toBe(true)
    space()
    expect(plays(ui)).toBe(false)
  })
})

describe.each(INTERFACES)('who has Space in %s', (ui) => {
  beforeEach(() => open(ui))

  it('a control that the keyboard reached keeps it: the control is pressed by it and nothing plays', () => {
    reachByKeyboard(add('button'))
    const event = space()
    expect([plays(ui), event.defaultPrevented]).toEqual([false, false])
  })

  it('a control on which the keyboard only stayed after a press of the pointer does not: Space plays and does not press it again', () => {
    reachByPointer(add('button'))
    const event = space()
    expect([plays(ui), event.defaultPrevented]).toEqual([true, true])
  })

  it('a control that hands Space on does not, with the keyboard on it: Space plays, once for a held key', () => {
    const box = add('div')
    for (const [name, value] of Object.entries(spaceGoesOn)) box.setAttribute(name, value)
    const row = add('div', box)
    row.tabIndex = 0
    reachByKeyboard(row)
    const event = space()
    expect([plays(ui), event.defaultPrevented]).toEqual([true, true])
    space({ repeat: true })
    expect(plays(ui)).toBe(true)
  })

  it('a control that hands Space on keeps the other keys of a control: Enter is left to it', () => {
    const box = add('div')
    for (const [name, value] of Object.entries(spaceGoesOn)) box.setAttribute(name, value)
    const row = add('button', box)
    reachByKeyboard(row)
    expect(press('Enter', row).defaultPrevented).toBe(false)
  })

  it('a field keeps it: Space types a blank and nothing plays', () => {
    add('input').focus()
    const event = space()
    expect([plays(ui), event.defaultPrevented]).toEqual([false, false])
  })

  it('an open dialog keeps it: nothing plays behind the dialog', () => {
    useUI.setState({ dialog: 'settings' })
    const event = space()
    expect([plays(ui), event.defaultPrevented]).toEqual([false, false])
  })

  it('a button of a bar that was pressed with the pointer lets the keyboard go: Space then plays and the button is not pressed a second time', async () => {
    const pressed = vi.fn()
    act(() => root.render(<Button onClick={pressed}>3D</Button>))
    const button = host.querySelector('button')!
    reachByPointer(button)
    button.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }))
    await act(() => new Promise((done) => setTimeout(done, 0)))
    expect(document.activeElement).toBe(document.body)
    space()
    expect([plays(ui), pressed.mock.calls.length]).toEqual([true, 1])
  })
})

describe('the Hand tool, now that holding Space pans nothing', () => {
  it('is not what the Hand tool says or is found by: its hint is the drag alone', () => {
    expect(commandHint('tool.hand')).toBe('Drag to pan the view')
    expect(getCommand('tool.hand')!.keywords).not.toMatch(/space/i)
  })
})

describe('the word for the key of Play', () => {
  it('is one word that every sentence can say as it stands: the registry writes it the same on every keyboard', () => {
    expect([formatChord(PLAY_KEY, 'mac'), formatChord(PLAY_KEY, 'other')]).toEqual([PLAY_KEY, PLAY_KEY])
  })
})
