// @vitest-environment jsdom
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { applyOps } from '../api/ops'
import { registerEveryCommand } from '../commands/defs/everyCommand'
import { allCommands, installHotkeys, IS_MAC, onCommandRan, registerCommands, runCommand } from '../commands/registry'
import { createDocument } from '../model/defaults'
import { bridge } from '../scene/bridge'
import type { CameraApi } from '../scene/bridge'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { beginTake } from './recorder'
import { readTake, writeTake } from './takeWritten'
import { MADE } from './takeWrittenTestkit'

vi.mock('../export', async () => (await import('../commands/defs/standIns')).exportStandIn())
vi.mock('../persistence', async () => (await import('../commands/defs/standIns')).persistenceStandIn())
vi.mock('../scene/interaction', async () => (await import('../commands/defs/standIns')).interactionStandIn())

/**
 * The keys that type a sign, pressed on the page with no field in hand while a recording runs, over the table of
 * commands as the app registers it: every id, key and flag as it stands, every run replaced by nothing.
 */

/** Every printable letter of ASCII, the blank first. */
const SIGNS = Array.from({ length: 95 }, (_, at) => String.fromCodePoint(32 + at))
/** The marks that Shift types on a US keyboard, each above the key that types the mark below it. */
const WITH_SHIFT = '~!@#$%^&*()_+{}|:"<>?'
const WITHOUT_SHIFT = "`1234567890-=[]\\;',./"
const MARK_KEYS: Record<string, string> = {
  '`': 'Backquote',
  '-': 'Minus',
  '=': 'Equal',
  '[': 'BracketLeft',
  ']': 'BracketRight',
  '\\': 'Backslash',
  ';': 'Semicolon',
  "'": 'Quote',
  ',': 'Comma',
  '.': 'Period',
  '/': 'Slash',
}

/** The press that types this sign on a US keyboard. */
function pressOf(sign: string): KeyboardEventInit {
  const shifted = WITH_SHIFT.indexOf(sign)
  const plain = shifted < 0 ? sign : WITHOUT_SHIFT[shifted]
  const code = /[a-z]/i.test(plain) ? `Key${plain.toUpperCase()}` : /\d/.test(plain) ? `Digit${plain}` : plain === ' ' ? 'Space' : MARK_KEYS[plain]
  return { key: sign, code, shiftKey: shifted >= 0 || /[A-Z]/.test(sign) }
}

describe('the keys that type a sign, pressed on the page while a recording runs', () => {
  let clock = 0
  let uninstall = (): void => {}
  let unhear = (): void => {}
  const ran: string[] = []
  const press = (init: KeyboardEventInit): void => {
    clock += 40
    document.body.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init }))
  }
  /** A take of what `sitting` does, a look after each of its presses. */
  const takeOf = (sitting: (look: () => void) => void): ReturnType<ReturnType<typeof beginTake>['end']> => {
    const taking = beginTake(() => clock)
    sitting(() => void taking.look())
    return taking.end()
  }
  const kept = (take: ReturnType<typeof takeOf>): string => {
    const written = writeTake(take, { made: MADE })
    if (!written.ok) throw new Error('the take was not written')
    return written.text
  }

  beforeAll(async () => {
    await registerEveryCommand()
    registerCommands([
      ...allCommands().map((command) => ({ ...command, run: () => {} })),
      { id: 'yard.sweep', title: 'Sweep the yard', group: 'Arrange', run: () => {} },
      { id: 'yard.gate', title: 'Open the gate', group: 'Arrange', keys: ['Mod+Alt+Shift+G'], run: () => {} },
    ])
    const pose = { position: [0, 40, 0], target: [0, 0, 0], projection: 'orthographic', zoom: 1 }
    bridge.camera = { getPose: () => pose } as unknown as CameraApi
    useDoc.getState().setDocument(applyOps(createDocument('Depot'), [{ op: 'addShape', id: 'crane', kind: 'box', label: 'Crane' }]).doc)
    useUI.setState({ presenting: false, exporting: false, diagramTransition: null, dialog: null })
    uninstall = installHotkeys(window)
    unhear = onCommandRan((id) => ran.push(id))
  })

  afterAll(() => {
    unhear()
    uninstall()
  })

  it('leave no command in the take and none in the text that is kept, each of the 95 alone and the blank with Shift', () => {
    ran.length = 0
    const take = takeOf((look) => {
      for (const init of [...SIGNS.map(pressOf), { ...pressOf(' '), shiftKey: true }]) {
        press(init)
        look()
      }
    })
    // Most of them are the key of a command: the row holds something only while that is so.
    expect(ran.length).toBeGreaterThan(40)
    expect('commands' in take).toBe(false)
    expect(kept(take)).not.toContain('"commands"')
  })

  it('leave nothing of a word of twelve letters, beside a command from a menu and one by a chord with a modifier', () => {
    ran.length = 0
    const take = takeOf((look) => {
      runCommand('yard.sweep')
      look()
      for (const letter of 'harbourcrane') {
        press(pressOf(letter))
        look()
      }
      press({ key: 'g', code: 'KeyG', altKey: true, shiftKey: true, [IS_MAC ? 'metaKey' : 'ctrlKey']: true })
      look()
    })
    expect(ran.length).toBeGreaterThan(8)
    expect(take.commands).toEqual([
      { ms: 0, is: { id: 'yard.sweep', byKey: false } },
      { ms: 520, is: { id: 'yard.gate', byKey: true } },
    ])
    const text = kept(take)
    expect(text.endsWith(',"commands":[[0,"yard.sweep",0],[520,"yard.gate",1]]}')).toBe(true)
    const back = readTake(text)
    expect(back.ok && back.take.commands).toEqual(take.commands)
  })
})
