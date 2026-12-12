// @vitest-environment jsdom
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { altGrPress } from '../../commands/altGrTestkit'
import type { AltGrReported } from '../../commands/altGrTestkit'
import { registerCommands, unregisterCommands } from '../../commands/registry'
import { isAppChord } from './appChord'
import { isCommandChord } from './chord'

/*
 * A key pressed with AltGr, off a Mac, in the fields of the kit: a dialog and a menu cancel the app's chords (the
 * list of commands is a dialog), and a field hands its text over before a command runs. A character typed with
 * AltGr is neither.
 */
describe('a key pressed with AltGr in a field of the kit, off a Mac', () => {
  const IDS = ['kit-altgr.copyStyle', 'kit-altgr.layerDown', 'kit-altgr.tab', 'kit-altgr.next']
  let field: HTMLInputElement
  let row: HTMLDivElement

  beforeAll(() =>
    registerCommands([
      { id: IDS[0], title: 'Copy style', group: 'Help', keys: ['Alt+Mod+C'], run: () => {} },
      { id: IDS[1], title: 'Layer down', group: 'Help', keys: ['['], run: () => {} },
      { id: IDS[2], title: 'Tab 8', group: 'Help', keys: ['Alt+Mod+8'], run: () => {} },
      { id: IDS[3], title: 'Next part', group: 'Help', keys: ['Alt+Mod+.'], allowInInputs: true, run: () => {} },
    ]),
  )
  afterAll(() => unregisterCommands(IDS))

  beforeEach(() => {
    field = document.createElement('input')
    row = document.createElement('div')
    document.body.append(field, row)
  })
  afterEach(() => {
    field.remove()
    row.remove()
  })

  /** What a listener on the way of the key is told of it. */
  function heard<T>(target: Element, init: KeyboardEventInit, ask: (e: KeyboardEvent) => T): T {
    let answer!: T
    target.addEventListener('keydown', (e) => (answer = ask(e as KeyboardEvent)), { once: true })
    target.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, ...init }))
    return answer
  }
  const appChords = (target: Element, reported: AltGrReported) =>
    (['polishC', 'germanBracket'] as const).map((press) => heard(target, altGrPress(press, reported), isAppChord))

  it('reported with Ctrl and Alt, a Polish AltGr+C and a German AltGr+8 in a field are not the app’s chords: nothing cancels them', () => {
    expect(appChords(field, 'withCtrlAndAlt')).toEqual([false, false])
  })

  it('reported by the state alone, they never were the app’s chords', () => {
    expect(appChords(field, 'stateAlone')).toEqual([false, false])
  })

  it('Ctrl and Alt with no AltGr state in a field: C is the field’s, as every key that edits text, and 8 is the app’s chord', () => {
    expect(appChords(field, 'leftKeys')).toEqual([false, true])
  })

  it('outside a text field a key pressed with AltGr is the app’s chord where a command has it', () => {
    expect(appChords(row, 'withCtrlAndAlt')).toEqual([true, true])
  })

  it('a field hands its text over only for a chord that will run: not for a key pressed with AltGr', () => {
    const handsOver = (reported: AltGrReported) => heard(field, altGrPress('czechGreaterThan', reported), isCommandChord)
    expect([handsOver('withCtrlAndAlt'), handsOver('stateAlone'), handsOver('leftKeys')]).toEqual([false, false, true])
  })
})
