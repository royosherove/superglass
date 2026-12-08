// @vitest-environment jsdom
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { useUI } from '../store/uiStore'
import { registerFactoryView } from '../ui/factory/slots'
import { ALT_AND_THE_KEY, filterSections, SAVED_VIEWS_ROW, shortcutSections } from './cheatsheet/model'
import type { SheetRow } from './cheatsheet/model'
import { registerAllCommands } from './defs/index'
import { resetApp } from './defs/testkit'
import { digitsBehindShift, forgetDigitRow, installDigitRow, onDigitRowFound, typesDigitWithShift } from './digitRow'
import { allCommands, chordsFromEvent, commandsForChord, installHotkeys, IS_MAC } from './registry'
import { waitForCard } from '../ui/factory/viewsTestkit'

// `needsCard` has left the table of views: the fifth view is in the first paint, as the
// four are. This file holds the digit row before and after the fifth
// view has its tab, so it makes the view wait for its card itself, before the registry is made.
waitForCard('bottleneck')

/*
 * A keyboard that keeps its digits behind Shift (French, Czech), the fifth view's chord and the saved camera views
 * (docs/design/ai-factory-toc.md, T7.3). On such a keyboard a digit is typed with Shift held, so "Alt+5" as
 * the cheat sheet writes it is Alt+Shift with the fifth key of the digit row: Bottleneck's chord, once that view
 * is on the strip. What is held here: how the registry reads the two presses, that the keyboard shows itself by
 * a key press, and that the sheet's line for the saved views then says "Alt and the key".
 *
 * Not held here, and nobody's to hold on this machine: the same on a real French keyboard.
 */

vi.mock('../export', async () => (await import('./defs/standIns')).exportStandIn())
vi.mock('../persistence', async () => (await import('./defs/standIns')).persistenceStandIn())
vi.mock('../scene/interaction', async () => (await import('./defs/standIns')).interactionStandIn())

/** The fifth key of the digit row as a French keyboard sends it: "(" alone, "5" with Shift. */
const french = (init: KeyboardEventInit): KeyboardEvent => new KeyboardEvent('keydown', { code: 'Digit5', bubbles: true, cancelable: true, ...init })
const ALT_KEY_ALONE = { key: '(', altKey: true }
const ALT_AS_WRITTEN = { key: '5', altKey: true, shiftKey: true }

let uninstall = () => {}
let takeBack: Array<() => void> = []

beforeAll(() => {
  registerAllCommands()
  uninstall = installHotkeys(window)
})
afterAll(() => uninstall())

beforeEach(() => {
  resetApp()
  forgetDigitRow()
  useUI.setState({ appMode: 'factory', factoryView: 'build' })
})
afterEach(() => {
  for (const undo of takeBack) undo()
  takeBack = []
  forgetDigitRow()
})

/** Bottleneck on the strip, as it is once its card is built. */
function withTheFifthView(): void {
  takeBack.push(registerFactoryView('bottleneck', { part: 'load', needsRun: true, Card: () => null }))
}

const ids = (chord: string): string[] => commandsForChord(chord).map((command) => command.id)
/** The command a press runs: of the first reading that has one, the first that can run. */
function heard(event: KeyboardEvent): string | undefined {
  for (const chord of chordsFromEvent(event)) {
    const on = commandsForChord(chord)
    if (on.length > 0) return on[0].id
  }
  return undefined
}

describe.skipIf(IS_MAC)('how the registry reads the fifth key of the digit row on a French keyboard', () => {
  it('Alt and the key alone is saved view 5, read by the key’s place, with the fifth view on the strip or not', () => {
    expect(chordsFromEvent(french(ALT_KEY_ALONE)).at(-1)).toBe('Alt+5')
    expect(heard(french(ALT_KEY_ALONE))).toBe('view.saved.5')
    withTheFifthView()
    expect(heard(french(ALT_KEY_ALONE))).toBe('view.saved.5')
    // The same on a Czech keyboard, whose fifth key types a letter of its own.
    expect(heard(new KeyboardEvent('keydown', { key: 'ř', code: 'Digit5', altKey: true }))).toBe('view.saved.5')
  })

  it('the key alone is not the way to every saved view there: the sixth French key types a hyphen, and Alt with it brings the layers closer', () => {
    // As it was before the fifth view: the line of the sheet therefore speaks of view 5 alone.
    const alone = (keys: string[]): Array<string | undefined> => keys.map((key, index) => heard(new KeyboardEvent('keydown', { key, code: `Digit${index + 1}`, altKey: true })))
    const saved = (but: Record<number, string> = {}): string[] => Array.from({ length: 9 }, (_, index) => but[index + 1] ?? `view.saved.${index + 1}`)
    expect(alone(['&', 'é', '"', "'", '(', '-', 'è', '_', 'ç'])).toEqual(saved({ 6: 'layer.spreadLess' }))
    expect(alone(['+', 'ě', 'š', 'č', 'ř', 'ž', 'ý', 'á', 'í'])).toEqual(saved())
    withTheFifthView()
    expect(alone(['&', 'é', '"', "'", '(', '-', 'è', '_', 'ç'])).toEqual(saved({ 6: 'layer.spreadLess' }))
  })

  it('"Alt+5" as it is written there is Alt+Shift+5: saved view 5 until the fifth view has its tab, Bottleneck from then on', () => {
    expect(chordsFromEvent(french(ALT_AS_WRITTEN))).toEqual(['Alt+Shift+5', 'Alt+5'])
    // Nobody has the chord yet: the press is read the second way.
    expect(ids('Alt+Shift+5')).toEqual([])
    expect(heard(french(ALT_AS_WRITTEN))).toBe('view.saved.5')
    withTheFifthView()
    expect(ids('Alt+Shift+5')).toEqual(['factory.view.bottleneck'])
    expect(heard(french(ALT_AS_WRITTEN))).toBe('factory.view.bottleneck')
    // The other eight are still reached as written: no command stands on Alt+Shift with their digits.
    for (const digit of [1, 2, 3, 4, 6, 7, 8, 9]) {
      const event = new KeyboardEvent('keydown', { key: String(digit), code: `Digit${digit}`, altKey: true, shiftKey: true })
      expect(heard(event), `Alt+Shift+${digit}`).toBe(`view.saved.${digit}`)
    }
  })

  it('on a keyboard with its digits in front, Alt+5 and Alt+Shift+5 are two chords, as written', () => {
    withTheFifthView()
    expect(heard(new KeyboardEvent('keydown', { key: '5', code: 'Digit5', altKey: true }))).toBe('view.saved.5')
    expect(heard(new KeyboardEvent('keydown', { key: '%', code: 'Digit5', altKey: true, shiftKey: true }))).toBe('factory.view.bottleneck')
  })
})

describe('which keyboard it is shows by a key press', () => {
  it('a digit typed on the digit row with Shift held shows it; nothing else does', () => {
    expect(typesDigitWithShift({ key: '5', code: 'Digit5', shiftKey: true })).toBe(true)
    expect(typesDigitWithShift({ key: '0', code: 'Digit0', shiftKey: true })).toBe(true)
    // A keyboard with its digits in front types a sign there, and a digit without Shift.
    expect(typesDigitWithShift({ key: '%', code: 'Digit5', shiftKey: true })).toBe(false)
    expect(typesDigitWithShift({ key: '5', code: 'Digit5', shiftKey: false })).toBe(false)
    // The number pad is no digit row, with Shift or without.
    expect(typesDigitWithShift({ key: '5', code: 'Numpad5', shiftKey: true })).toBe(false)
    expect(typesDigitWithShift({ key: '(', code: 'Digit5', shiftKey: false })).toBe(false)
  })

  it('is known from the first such press for the rest of the session, and says so once', () => {
    installDigitRow(window)
    installDigitRow(window)
    const told = vi.fn()
    takeBack.push(onDigitRowFound(told))
    expect(digitsBehindShift()).toBe(false)
    window.dispatchEvent(new KeyboardEvent('keydown', { key: '%', code: 'Digit5', shiftKey: true }))
    window.dispatchEvent(new KeyboardEvent('keydown', { key: '5', code: 'Digit5' }))
    expect(digitsBehindShift()).toBe(false)
    expect(told).not.toHaveBeenCalled()
    // Typed in a field or pressed as a chord: either shows the keyboard.
    const field = document.createElement('input')
    document.body.append(field)
    field.dispatchEvent(new KeyboardEvent('keydown', { key: '2', code: 'Digit2', shiftKey: true, bubbles: true }))
    field.remove()
    expect(digitsBehindShift()).toBe(true)
    window.dispatchEvent(new KeyboardEvent('keydown', { key: '3', code: 'Digit3', shiftKey: true }))
    expect(told).toHaveBeenCalledTimes(1)
  })
})

describe('the cheat sheet’s line for the saved views', () => {
  const sheet = (appMode: 'factory' | 'basic', digitsBehindShift?: boolean) => shortcutSections(allCommands(), true, { appMode, factoryView: 'build', digitsBehindShift })
  const savedViews = (sections: ReturnType<typeof sheet>): SheetRow => {
    const row = sections.flatMap((section) => section.rows).find((one) => one.key === SAVED_VIEWS_ROW)
    if (!row) throw new Error('The sheet has no line for the saved views')
    return row
  }

  it('says "Alt and the key" for view 5 on a keyboard that keeps its digits behind Shift, once the fifth view has taken Alt+Shift+5, in both interfaces', () => {
    withTheFifthView()
    for (const appMode of ['factory', 'basic'] as const) {
      const row = savedViews(sheet(appMode, true))
      expect(row.title, appMode).toBe('Go to a saved view')
      expect(row.chords, appMode).toEqual(['Alt+1 – 9'])
      expect(row.when, appMode).toEqual({ 'Alt+1 – 9': ALT_AND_THE_KEY })
    }
    expect(ALT_AND_THE_KEY).toBe(IS_MAC ? 'view 5 on this keyboard: Option and the key, without Shift' : 'view 5 on this keyboard: Alt and the key, without Shift')
    // The filter finds the line by those words.
    const found = filterSections(sheet('factory', true), 'without shift').flatMap((section) => section.rows.map((row) => row.key))
    expect(found).toContain(SAVED_VIEWS_ROW)
  })

  it('reads as it always did on every other keyboard, and there while no command stands on Alt+Shift with a digit', () => {
    // The fifth view is not on the strip: the press as written still reaches the saved view, and nothing is said.
    expect(savedViews(sheet('factory', true)).when).toBeUndefined()
    expect(savedViews(sheet('basic', true)).when).toBeUndefined()
    withTheFifthView()
    for (const appMode of ['factory', 'basic'] as const) {
      expect(savedViews(sheet(appMode, false)).when, appMode).toBeUndefined()
      expect(savedViews(sheet(appMode)).when, appMode).toBeUndefined()
      expect(savedViews(sheet(appMode)), appMode).toEqual(savedViews(sheet(appMode, false)))
    }
    // No other row of the sheet changes with the keyboard.
    const others = (sections: ReturnType<typeof sheet>) => sections.flatMap((section) => section.rows).filter((row) => row.key !== SAVED_VIEWS_ROW)
    expect(others(sheet('factory', true))).toEqual(others(sheet('factory', false)))
  })
})
