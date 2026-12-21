// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { startShell } from '../store/shellChoice'
import { chooseTypedLetters, resetTypedLetters } from '../store/typedLetters'
import { useUI } from '../store/uiStore'
import { altGrPress } from './altGrTestkit'
import { atEveryPlace } from './letterPlacesTestkit'
import { END_PRESENTING_COMMAND } from './presentIds'
import {
  canonicalChord,
  chordConflicts,
  chordRuns,
  chordStartsName,
  chordFromEvent,
  chordsFromEvent,
  chordThatRuns,
  chordTokens,
  COMMAND_GROUPS,
  commandsForChord,
  formatChord,
  getCommand,
  holdForWalk,
  holdInput,
  inputHeld,
  installHotkeys,
  IS_MAC,
  isEnabled,
  isHeldBack,
  isSingleKey,
  keyWord,
  layFindDoor,
  layShapesDoor,
  liveChord,
  onCommandsChanged,
  PLATFORM,
  registerCommands,
  runCommand,
  setSingleKeysEnabled,
  shortcutLabel,
  shownOrder,
  singleKeysEnabled,
  typedWithAltGr,
  unregisterCommands,
} from './registry'
import type { Command } from './registry'

function key(init: Partial<KeyboardEvent>): KeyboardEvent {
  return { altKey: false, ctrlKey: false, metaKey: false, shiftKey: false, key: '', code: '', ...init } as KeyboardEvent
}
const mod = IS_MAC ? { metaKey: true } : { ctrlKey: true }

describe('chords', () => {
  it('normalises modifier order and letter case', () => {
    expect(canonicalChord('mod+shift+z')).toBe('Shift+Mod+Z')
    expect(canonicalChord('Shift+Mod+Z')).toBe('Shift+Mod+Z')
    expect(canonicalChord('v')).toBe('V')
    expect(canonicalChord('Alt+ArrowUp')).toBe('Alt+ArrowUp')
  })

  it('reads letters, digits, punctuation and named keys from events', () => {
    expect(chordFromEvent(key({ key: 'v', code: 'KeyV' }))).toBe('V')
    expect(chordFromEvent(key({ key: 'Z', code: 'KeyZ', shiftKey: true, ...mod }))).toBe('Shift+Mod+Z')
    expect(chordFromEvent(key({ key: '?', code: 'Slash', shiftKey: true }))).toBe('Shift+/')
    expect(chordFromEvent(key({ key: '!', code: 'Digit1', shiftKey: true }))).toBe('Shift+1')
    expect(chordFromEvent(key({ key: ']', code: 'BracketRight' }))).toBe(']')
    expect(chordFromEvent(key({ key: ' ', code: 'Space' }))).toBe('Space')
    expect(chordFromEvent(key({ key: 'ArrowLeft', code: 'ArrowLeft', altKey: true }))).toBe('Alt+ArrowLeft')
    expect(chordFromEvent(key({ key: 'Escape', code: 'Escape' }))).toBe('Escape')
  })

  it('falls back to the physical key when Alt turns a letter into a symbol', () => {
    expect(chordFromEvent(key({ key: '¬', code: 'KeyL', altKey: true }))).toBe('Alt+L')
  })

  it('ignores bare modifier presses', () => {
    expect(chordFromEvent(key({ key: 'Shift', code: 'ShiftLeft', shiftKey: true }))).toBe('')
  })

  it('a held key is named as the keyboard in front of the person has it: Cmd and Option on a Mac, Ctrl and Alt elsewhere', () => {
    const held = ['Mod', 'Alt', 'Shift', 'Ctrl'] as const
    expect(held.map((key) => keyWord(key, 'mac'))).toEqual(['Cmd', 'Option', 'Shift', 'Ctrl'])
    expect(held.map((key) => keyWord(key, 'other'))).toEqual(['Ctrl', 'Alt', 'Shift', 'Ctrl'])
    expect(PLATFORM).toBe(IS_MAC ? 'mac' : 'other')
    expect(held.map((key) => keyWord(key))).toEqual(held.map((key) => keyWord(key, PLATFORM)))
  })

  it('the Enter key is named in a sentence as the keyboard in front of the person has it: Return on a Mac, Enter elsewhere', () => {
    expect([keyWord('Enter', 'mac'), keyWord('Enter', 'other')]).toEqual(['Return', 'Enter'])
    expect(keyWord('Enter')).toBe(keyWord('Enter', PLATFORM))
  })

  it("a chord is printed for either platform on any machine, the held keys in that platform's order", () => {
    expect([formatChord('Shift+Alt+Q', 'mac'), formatChord('Shift+Alt+Q', 'other')]).toEqual(['⌥⇧Q', 'Alt+Shift+Q'])
    expect([formatChord('Mod+Alt+Shift+K', 'mac'), formatChord('Mod+Alt+Shift+K', 'other')]).toEqual(['⌥⇧⌘K', 'Ctrl+Alt+Shift+K'])
    expect([chordTokens('Ctrl+Alt+Shift+ArrowUp', 'mac'), chordTokens('Ctrl+Alt+Shift+ArrowUp', 'other')]).toEqual([['⌃', '⌥', '⇧', '↑'], ['Ctrl', 'Alt', 'Shift', '↑']])
    for (const chord of ['Shift+Mod+Z', 'Alt+ArrowUp', 'F2']) {
      expect([formatChord(chord), chordTokens(chord)]).toEqual([formatChord(chord, PLATFORM), chordTokens(chord, PLATFORM)])
      expect(formatChord(chord, 'mac')).toBe(chordTokens(chord, 'mac').join(''))
      expect(formatChord(chord, 'other')).toBe(chordTokens(chord, 'other').join('+'))
    }
  })

  it('off a Mac Enter and Backspace are printed as words, on a Mac as their signs', () => {
    expect([formatChord('Alt+Enter', 'other'), formatChord('Alt+Enter', 'mac')]).toEqual(['Alt+Enter', '⌥⏎'])
    expect([formatChord('Backspace', 'other'), formatChord('Backspace', 'mac')]).toEqual(['Backspace', '⌫'])
    expect([chordTokens('Shift+Mod+Enter', 'other'), chordTokens('Shift+Mod+Enter', 'mac')]).toEqual([['Ctrl', 'Shift', 'Enter'], ['⇧', '⌘', '⏎']])
    expect([chordTokens('Alt+Backspace', 'other'), chordTokens('Alt+Backspace', 'mac')]).toEqual([['Alt', 'Backspace'], ['⌥', '⌫']])
    // Every other key has one cap for both.
    for (const key of ['ArrowUp', 'Escape', 'Delete', 'PageDown', 'F2', 'k']) expect(chordTokens(key, 'other'), key).toEqual(chordTokens(key, 'mac'))
  })
})

describe('registry', () => {
  let ran: string[] = []
  beforeEach(() => {
    ran = []
    registerCommands([
      { id: 't.one', title: 'One', group: 'Edit', keys: ['Mod+J'], run: () => void ran.push('one') },
      { id: 't.off', title: 'Off', group: 'Edit', keys: ['J'], run: () => void ran.push('off'), enabled: () => false },
      { id: 't.on', title: 'On', group: 'Edit', keys: ['J'], run: () => void ran.push('on') },
    ])
  })

  it('runs commands by id and refuses disabled ones', () => {
    expect(runCommand('t.one')).toBe(true)
    expect(runCommand('t.off')).toBe(false)
    expect(runCommand('missing')).toBe(false)
    expect(ran).toEqual(['one'])
  })

  it('indexes chords, including shared ones, in registration order', () => {
    expect(commandsForChord('j').map((c) => c.id)).toEqual(['t.off', 't.on'])
    expect(chordConflicts().some((c) => c.chord === 'J')).toBe(true)
  })

  it('formats shortcut labels', () => {
    expect(shortcutLabel('t.one')).toBe(IS_MAC ? '⌘J' : 'Ctrl+J')
    expect(shortcutLabel('missing')).toBeUndefined()
    expect(getCommand('t.on')?.title).toBe('On')
  })
})

/** Any letter key of a Latin layout: what the registry learns the layout from. */
const typeLatinLetter = () => void chordsFromEvent(key({ key: 'e', code: 'KeyE' }))

describe('keyboard layouts', () => {
  const chords = (init: Partial<KeyboardEvent>) => chordsFromEvent(key(init))

  beforeEach(typeLatinLetter)

  it('leaves every key of a US keyboard as it was, whatever is held with it', () => {
    expect(chords({ key: '/', code: 'Slash' })).toEqual(['/'])
    expect(chords({ key: '?', code: 'Slash', shiftKey: true })).toEqual(['Shift+/'])
    expect(chords({ key: '+', code: 'Equal', shiftKey: true, ...mod })).toEqual(['Shift+Mod+='])
    expect(chords({ key: '{', code: 'BracketLeft', shiftKey: true })).toEqual(['Shift+['])
    expect(chords({ key: '3', code: 'Digit3' })).toEqual(['3'])
    // some browsers keep reporting the digit while Mod is held with Shift: the chord as held comes first
    expect(chords({ key: '1', code: 'Digit1', shiftKey: true, ...mod })).toEqual(['Shift+Mod+1', 'Mod+1'])
    expect(chords({ key: '=', code: 'Equal', altKey: true })).toEqual(['Alt+='])
    expect(chords({ key: '+', code: 'NumpadAdd' })).toEqual(['='])
    expect(chords({ key: '-', code: 'NumpadSubtract' })).toEqual(['-'])
    expect(chords({ key: '7', code: 'Numpad7' })).toEqual(['7'])
  })

  it('reads a German keyboard by the characters on its caps', () => {
    expect(chords({ key: '/', code: 'Digit7', shiftKey: true })).toEqual(['Shift+7', '/'])
    expect(chords({ key: '?', code: 'Minus', shiftKey: true })).toEqual(['Shift+/'])
    expect(chords({ key: '=', code: 'Digit0', shiftKey: true })).toEqual(['Shift+0', '='])
    // off the digit row the character is all there is: "-" and "_" must not run what "/" and "?" run
    expect(chords({ key: '-', code: 'Slash' })).toEqual(['-'])
    expect(chords({ key: '_', code: 'Slash', shiftKey: true })).toEqual(['Shift+-'])
    expect(chords({ key: '+', code: 'BracketRight' })).toEqual(['Shift+='])
    expect(chords({ key: '<', code: 'IntlBackslash', ...mod })).toEqual(['Shift+Mod+,'])
    expect(chords({ key: 'z', code: 'KeyY' })).toEqual(['Z'])
    expect(chords({ key: 'y', code: 'KeyZ' })).toEqual(['Y'])
    // a character that names no chord goes by the place of its key
    expect(chords({ key: 'ü', code: 'BracketLeft' })).toEqual(['['])
    expect(chords({ key: '#', code: 'Backslash', ...mod })).toEqual(['Mod+\\'])
  })

  it('reads a French keyboard by the characters on its caps, and its top row as digits either way', () => {
    expect(chords({ key: '3', code: 'Digit3', shiftKey: true })).toEqual(['Shift+3', '3'])
    expect(chords({ key: '"', code: 'Digit3' })).toEqual(['3', "Shift+'"])
    expect(chords({ key: 'é', code: 'Digit2' })).toEqual(['2'])
    expect(chords({ key: '-', code: 'Digit6' })).toEqual(['6', '-'])
    expect(chords({ key: 'm', code: 'Semicolon' })).toEqual(['M'])
    expect(chords({ key: 'a', code: 'KeyQ' })).toEqual(['A'])
    expect(chords({ key: '.', code: 'Comma', shiftKey: true })).toEqual(['.'])
    expect(chords({ key: '/', code: 'Period', shiftKey: true })).toEqual(['/'])
    // the comma sits where M is on a US keyboard: it must never run what M runs
    expect(chords({ key: ',', code: 'KeyM' })).toEqual([','])
    expect(chords({ key: '?', code: 'KeyM', shiftKey: true })).toEqual(['Shift+/'])
  })

  it('goes by the place of every key once the layout types letters of another alphabet', () => {
    expect(chords({ key: 'ש', code: 'KeyA' })).toEqual(['A'])
    // a Hebrew keyboard types "/" on the Q key and "." on the slash key: the shortcuts stay where they are
    expect(chords({ key: '/', code: 'KeyQ' })).toEqual(['Q'])
    expect(chords({ key: '.', code: 'Slash' })).toEqual(['/'])
    expect(chords({ key: ']', code: 'BracketLeft' })).toEqual(['['])
    // Cmd types Latin letters on any layout, and says nothing about it
    expect(chords({ key: 'z', code: 'KeyZ', ...mod })).toEqual(['Mod+Z'])
    expect(chords({ key: '.', code: 'Slash' })).toEqual(['/'])
    // a Cyrillic one, then back to a German one
    expect(chords({ key: 'я', code: 'KeyZ' })).toEqual(['Z'])
    expect(chords({ key: '/', code: 'Digit7', shiftKey: true })).toEqual(['Shift+7'])
    expect(chords({ key: 'z', code: 'KeyY' })).toEqual(['Z'])
    expect(chords({ key: '/', code: 'Digit7', shiftKey: true })).toEqual(['Shift+7', '/'])
  })

  it('stays with the place of every key when a Hebrew keyboard types a Latin capital', () => {
    const capsLock = { getModifierState: (name: string) => name === 'CapsLock' } as Partial<KeyboardEvent>
    expect(chords({ key: 'ר', code: 'KeyR' })).toEqual(['R'])
    // Shift types Latin capitals there: the shortcut runs, and the layout is the same as before
    expect(chords({ key: 'R', code: 'KeyR', shiftKey: true })).toEqual(['Shift+R'])
    expect(chords({ key: '/', code: 'KeyQ' })).toEqual(['Q'])
    expect(chords({ key: '.', code: 'Slash' })).toEqual(['/'])
    expect(chords({ key: ']', code: 'BracketLeft' })).toEqual(['['])
    // so does Caps Lock, with Shift (Windows types small letters then) and without
    expect(chords({ key: 'R', code: 'KeyR', ...capsLock })).toEqual(['R'])
    expect(chords({ key: 'r', code: 'KeyR', shiftKey: true, ...capsLock })).toEqual(['Shift+R'])
    expect(chords({ key: '.', code: 'Slash' })).toEqual(['/'])
    // a small Latin letter typed with neither is a Latin layout again
    expect(chords({ key: 'r', code: 'KeyR' })).toEqual(['R'])
    expect(chords({ key: '-', code: 'Slash' })).toEqual(['-'])
  })

  it('learns nothing from a letter typed with AltGr', () => {
    // a German keyboard on Linux: AltGr+M types the micro sign, a letter that is not Latin, with no Alt reported
    const altGr = { getModifierState: (name: string) => name === 'AltGraph' } as Partial<KeyboardEvent>
    chords({ key: 'µ', code: 'KeyM', ...altGr })
    expect(chords({ key: '-', code: 'Slash' })).toEqual(['-'])
  })

  it('takes AltGr as part of typing the character, not of the chord', () => {
    const altGr = { altKey: true, ctrlKey: true, getModifierState: (name: string) => name === 'AltGraph' }
    expect(chords({ key: ']', code: 'Digit9', ...altGr } as Partial<KeyboardEvent>)).toEqual([']', 'Alt+Mod+9'])
    expect(chords({ key: '{', code: 'Digit7', ...altGr } as Partial<KeyboardEvent>)).toEqual(['Shift+[', 'Alt+Mod+7'])
    // a plain Alt on Windows and Linux types nothing new: it stays in the chord
    expect(chords({ key: '-', code: 'Slash', altKey: true })).toEqual(['Alt+-'])
  })

  it('has nothing to offer for a bare modifier press', () => {
    expect(chords({ key: 'Alt', code: 'AltRight', altKey: true })).toEqual([])
    expect(chords({ key: 'AltGraph', code: 'AltRight' })).toEqual([])
  })

  it('prefers the chord a command is bound to, and the character when none is', () => {
    registerCommands([
      { id: 't.slash', title: 'Slash', group: 'Help', keys: ['/'], run: () => {} },
      { id: 't.three', title: 'Three', group: 'View', keys: ['3'], run: () => {} },
    ])
    expect(chordFromEvent(key({ key: '/', code: 'Digit7', shiftKey: true }))).toBe('/')
    expect(chordFromEvent(key({ key: '"', code: 'Digit3' }))).toBe('3')
    expect(chordFromEvent(key({ key: '_', code: 'Digit8' }))).toBe('8')
  })
})

describe('what the lead added for the AI factory', () => {
  it('shows the chord of a hidden twin where the command\'s own keys do not work', () => {
    registerCommands([
      { id: 't.step', title: 'Next step', group: 'Help', keys: ["'"], run: () => {} },
      { id: 't.step.page', title: 'Next step', group: 'Help', keys: ['PageDown'], hidden: true, run: () => {} },
    ])
    expect(shortcutLabel('t.step')).toBe("'")
    setSingleKeysEnabled(false)
    try {
      expect(shortcutLabel('t.step')).toBe(shortcutLabel('t.step.page'))
      expect(shortcutLabel('t.step')).toBeDefined()
    } finally {
      setSingleKeysEnabled(true)
    }
  })

  it('forgets a command for good', () => {
    registerCommands([{ id: 't.gone', title: 'Gone', group: 'Help', keys: ['F9'], run: () => {} }])
    expect(getCommand('t.gone')).toBeDefined()
    unregisterCommands(['t.gone', 't.neverThere'])
    expect(getCommand('t.gone')).toBeUndefined()
    expect(commandsForChord('F9')).toEqual([])
  })
})

describe('the chord a command shows', () => {
  const mine: string[] = []
  const show = (id: string, keys: string[]): string | undefined => {
    registerCommands([{ id, title: id, group: 'Help', keys, run: () => {} }])
    mine.push(id)
    return shortcutLabel(id)
  }
  // Taken out again: a command left on F8 or F9 would be heard by the cases of the keys further down.
  afterEach(() => unregisterCommands(mine.splice(0)))

  it('is the first on no function key where the command has one: a Mac reaches a function key only with fn', () => {
    expect(show('t.shown.pause', ['F9', 'Alt+P'])).toBe(IS_MAC ? '⌥P' : 'Alt+P')
    expect(show('t.shown.out', ['Shift+F8', 'Alt+Shift+,'])).toBe(IS_MAC ? '⌥⇧,' : 'Alt+Shift+,')
    expect(commandsForChord('Shift+F8').map((command) => command.id)).toEqual(['t.shown.out'])
  })

  it('is the function key where the command has no other, and the first chord where none is a function key', () => {
    expect(show('t.shown.region', ['Shift+F6'])).toBe(IS_MAC ? '⇧F6' : 'Shift+F6')
    expect(show('t.shown.rename', ['Shift+Enter', 'F2'])).toBe(IS_MAC ? '⇧⏎' : 'Shift+Enter')
    expect(show('t.shown.none', [])).toBeUndefined()
    expect(shownOrder(['F9', 'Alt+P', 'F4', 'Mod+B'])).toEqual(['Alt+P', 'Mod+B', 'F9', 'F4'])
  })

  it('with single keys off, is chosen among the chords that still work', () => {
    expect(show('t.shown.three', ['B', 'F4', 'Alt+B'])).toBe('B')
    show('t.shown.two', ['B', 'F4'])
    setSingleKeysEnabled(false)
    try {
      expect(shortcutLabel('t.shown.three')).toBe(IS_MAC ? '⌥B' : 'Alt+B')
      expect(shortcutLabel('t.shown.two')).toBe('F4')
    } finally {
      setSingleKeysEnabled(true)
    }
  })
})

describe('the keyboard layout of the last visit', () => {
  afterEach(() => {
    localStorage.removeItem('superglass.keyboardLayout')
    vi.resetModules()
  })

  it('is where a page starts from, before any letter is pressed', async () => {
    chordsFromEvent(key({ key: 'ש', code: 'KeyA' }))
    expect(localStorage.getItem('superglass.keyboardLayout')).toBe('other')
    vi.resetModules()
    const reopened = await import('./registry')
    // a Hebrew keyboard again: the slash key types "." and the Q key types "/"
    expect(reopened.chordsFromEvent(key({ key: '.', code: 'Slash' }))).toEqual(['/'])
    expect(reopened.chordsFromEvent(key({ key: '/', code: 'KeyQ' }))).toEqual(['Q'])
    reopened.chordsFromEvent(key({ key: 'e', code: 'KeyE' }))
    expect(localStorage.getItem('superglass.keyboardLayout')).toBe('latin')
    typeLatinLetter()
  })
})

describe('keyboard layouts on a Mac', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.resetModules()
  })

  async function macChords(init: Partial<KeyboardEvent>): Promise<string[]> {
    vi.stubGlobal('navigator', { platform: 'MacIntel', userAgent: '' })
    localStorage.removeItem('superglass.keyboardLayout')
    vi.resetModules()
    const registry = await import('./registry')
    expect(registry.IS_MAC).toBe(true)
    return registry.chordsFromEvent(key(init))
  }

  it('matches Option with a letter by the key, since Option types another character there', async () => {
    expect(await macChords({ key: 'œ', code: 'KeyQ', altKey: true })).toEqual(['Alt+Q'])
    expect(await macChords({ key: 'Œ', code: 'KeyQ', altKey: true, shiftKey: true })).toEqual(['Alt+Shift+Q'])
    expect(await macChords({ key: 'Dead', code: 'KeyE', altKey: true })).toEqual(['Alt+E'])
    expect(await macChords({ key: 'ç', code: 'KeyC', altKey: true, metaKey: true })).toEqual(['Alt+Mod+C'])
    expect(await macChords({ key: '≠', code: 'Equal', altKey: true })).toEqual(['Alt+='])
    expect(await macChords({ key: '¡', code: 'Digit1', altKey: true })).toEqual(['Alt+1'])
  })

  it('hears the chords a Mac reaches in place of a function key by the key’s place, whatever Option types there', async () => {
    expect(await macChords({ key: '≥', code: 'Period', altKey: true, metaKey: true })).toContain('Alt+Mod+.')
    expect(await macChords({ key: '≤', code: 'Comma', altKey: true, metaKey: true })).toContain('Alt+Mod+,')
    expect(await macChords({ key: '÷', code: 'Slash', altKey: true, metaKey: true })).toContain('Alt+Mod+/')
    expect(await macChords({ key: '¿', code: 'Slash', altKey: true, shiftKey: true, metaKey: true })).toContain('Alt+Shift+Mod+/')
    expect(await macChords({ key: '∏', code: 'KeyP', altKey: true, shiftKey: true })).toContain('Alt+Shift+P')
    expect(await macChords({ key: 'Enter', code: 'Enter', altKey: true, shiftKey: true })).toContain('Alt+Shift+Enter')
  })

  it('takes Option as part of typing a character the layout keeps behind it', async () => {
    // a German Mac keyboard: ] is Option+6, \ is Shift+Option+7
    expect(await macChords({ key: ']', code: 'Digit6', altKey: true })).toEqual([']', 'Alt+6'])
    expect(await macChords({ key: '\\', code: 'Digit7', altKey: true, shiftKey: true, metaKey: true })).toEqual([
      'Mod+\\',
      'Alt+Shift+Mod+7',
    ])
  })
})

describe('hotkeys', () => {
  let ran: string[] = []
  let selectable = true
  let uninstall = () => {}

  function press(init: KeyboardEventInit): KeyboardEvent {
    const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init })
    document.body.dispatchEvent(event)
    return event
  }

  beforeEach(() => {
    typeLatinLetter()
    ran = []
    selectable = true
    useUI.setState({ diagramTransition: null, dialog: null })
    registerCommands([
      { id: 't.edit', title: 'Edit', group: 'Edit', keys: ['F6'], run: () => void ran.push('edit') },
      { id: 't.save', title: 'Save', group: 'File', keys: ['F7'], run: () => void ran.push('save') },
      { id: 't.help', title: 'Help', group: 'Help', keys: ['F8'], run: () => void ran.push('help') },
      { id: 't.chat', title: 'Chat', group: 'Agent', keys: ['F9'], run: () => void ran.push('chat') },
      { id: 't.never', title: 'Never', group: 'Edit', keys: ['F4'], run: () => void ran.push('never'), enabled: () => false },
      {
        id: 't.next',
        title: 'Next',
        group: 'Select',
        keys: ['Tab'],
        run: () => void ran.push('next'),
        enabled: () => selectable,
      },
      {
        id: 't.previous',
        title: 'Previous',
        group: 'Select',
        keys: ['Shift+Tab'],
        run: () => void ran.push('previous'),
        enabled: () => selectable,
      },
      { id: 't.slash', title: 'Palette', group: 'Help', keys: ['/'], run: () => void ran.push('palette') },
      { id: 't.three', title: 'Three dimensions', group: 'View', keys: ['3'], run: () => void ran.push('3d') },
      { id: 't.zoomOut', title: 'Zoom out', group: 'View', keys: ['-'], run: () => void ran.push('zoomOut') },
      { id: 't.delete', title: 'Delete', group: 'Edit', keys: ['Backspace', 'Delete'], run: () => void ran.push('delete') },
      { id: 't.layer', title: 'Layer', group: 'Layers', keys: ['Shift+L'], run: () => void ran.push('layer') },
      { id: 't.bold', title: 'Bold', group: 'Style', keys: ['B', 'Mod+B'], run: () => void ran.push('bold') },
      { id: 't.cancel', title: 'Cancel', group: 'Tools', keys: ['Escape'], run: () => void ran.push('cancel') },
    ])
    uninstall = installHotkeys(window)
  })

  afterEach(() => {
    uninstall()
    setSingleKeysEnabled(true)
  })

  it('says which chord is running a command for as long as it runs, and none where no key ran it', () => {
    const chords: (string | null)[] = []
    registerCommands([{ id: 't.asks', title: 'Asks', group: 'Help', keys: ['F2', 'F3'], run: () => void chords.push(chordThatRuns()) }])
    press({ key: 'F3', code: 'F3' })
    press({ key: 'F2', code: 'F2' })
    runCommand('t.asks')
    expect(chords).toEqual(['F3', 'F2', null])
    expect(chordThatRuns()).toBeNull()
    unregisterCommands(['t.asks'])
  })

  it('says Escape for an Escape that was kept through a swap of diagrams: it runs as the press of the key that it was', () => {
    vi.useFakeTimers()
    const chords: (string | null)[] = []
    unregisterCommands(['t.cancel'])
    registerCommands([{ id: 't.asks', title: 'Asks', group: 'Tools', keys: ['Escape'], run: () => void chords.push(chordThatRuns()) }])
    try {
      useUI.setState({ diagramTransition: 'leaving' })
      press({ key: 'Escape', code: 'Escape' })
      useUI.setState({ diagramTransition: null })
      vi.runAllTimers()
      expect(chords).toEqual(['Escape'])
      expect(chordThatRuns()).toBeNull()
    } finally {
      unregisterCommands(['t.asks'])
      vi.useRealTimers()
    }
  })

  it('leaves Mod+C to the browser while text is selected on the page, and takes it otherwise', () => {
    registerCommands([{ id: 't.copy', title: 'Copy', group: 'Edit', keys: ['Mod+C'], run: () => void ran.push('copy') }])
    const answer = document.createElement('p')
    answer.textContent = 'Inside CI pipeline there is now a line of four steps.'
    document.body.append(answer)
    const copyKey = () => press({ key: 'c', code: 'KeyC', metaKey: true, ctrlKey: true })

    // Nothing selected: the chord is the command's, and the browser does not get it.
    expect(copyKey().defaultPrevented).toBe(true)
    expect(ran).toEqual(['copy'])

    // A sentence of the answer selected with the mouse: the browser copies it, and no command runs.
    const range = document.createRange()
    range.selectNodeContents(answer)
    const selection = window.getSelection() as Selection
    selection.removeAllRanges()
    selection.addRange(range)
    expect(selection.toString()).toContain('four steps')
    expect(copyKey().defaultPrevented).toBe(false)
    expect(ran).toEqual(['copy'])

    // The selection let go (a click on the stage): the chord is the command's again.
    selection.removeAllRanges()
    expect(copyKey().defaultPrevented).toBe(true)
    expect(ran).toEqual(['copy', 'copy'])
    answer.remove()
  })

  describe('text selected on the page, and the person back at the stage', () => {
    let answer: HTMLElement
    const selectAnswer = () => {
      const range = document.createRange()
      range.selectNodeContents(answer)
      const selection = window.getSelection() as Selection
      selection.removeAllRanges()
      selection.addRange(range)
    }
    const selectedText = () => String(window.getSelection())
    const escapeKey = () => press({ key: 'Escape', code: 'Escape' })

    beforeEach(() => {
      answer = document.createElement('p')
      answer.textContent = 'CI pipeline waits 12 min for a runner.'
      document.body.append(answer)
      useUI.setState({ presenting: false, selection: { nodeIds: [], edgeIds: [] } })
      registerCommands([
        { id: 't.copy', title: 'Copy', group: 'Edit', keys: ['Mod+C'], run: () => void ran.push('copy') },
        {
          id: 't.all',
          title: 'Select all',
          group: 'Select',
          keys: ['Mod+A'],
          run: () => {
            ran.push('all')
            useUI.getState().select({ nodeIds: ['a', 'b', 'c'], edgeIds: [] })
          },
        },
      ])
    })

    afterEach(() => {
      window.getSelection()?.removeAllRanges()
      answer.remove()
      unregisterCommands(['t.copy', 't.all'])
      useUI.setState({ presenting: false, dialog: null, selection: { nodeIds: [], edgeIds: [] } })
    })

    it('Escape ends the selection of text and does nothing else; the next Escape is the command\'s (case e)', () => {
      selectAnswer()
      const first = escapeKey()
      expect(selectedText()).toBe('')
      expect(first.defaultPrevented).toBe(true)
      expect(ran).toEqual([])

      expect(escapeKey().defaultPrevented).toBe(true)
      expect(ran).toEqual(['cancel'])
    })

    it('Select all ends it, and Mod+C then copies the shapes (case c)', () => {
      selectAnswer()
      expect(press({ key: 'a', code: 'KeyA', ...mod }).defaultPrevented).toBe(true)
      expect(useUI.getState().selection.nodeIds).toEqual(['a', 'b', 'c'])
      expect(selectedText()).toBe('')
      expect(press({ key: 'c', code: 'KeyC', ...mod }).defaultPrevented).toBe(true)
      expect(ran).toEqual(['all', 'copy'])
    })

    it('a key that changes no selection of shapes leaves the text selected', () => {
      selectAnswer()
      press({ key: 'F6', code: 'F6' })
      expect(ran).toEqual(['edit'])
      expect(selectedText()).toBe(answer.textContent)
      // ... and Mod+C is still the browser's.
      expect(press({ key: 'c', code: 'KeyC', ...mod }).defaultPrevented).toBe(false)
      expect(ran).toEqual(['edit'])
    })

    it('nothing of this runs while the AI factory is presenting or a dialog is open (case h)', () => {
      // Presenting: Escape is at once the command's that ends presenting, and Select all, which no key runs in
      // front of a room (./presentKeys.ts), takes no text away.
      registerCommands([{ id: END_PRESENTING_COMMAND, title: 'Stop presenting', group: 'Factory', keys: ['Escape'], run: () => void ran.push('end') }])
      useUI.setState({ presenting: true })
      selectAnswer()
      expect(escapeKey().defaultPrevented).toBe(true)
      expect(press({ key: 'a', code: 'KeyA', ...mod }).defaultPrevented).toBe(true)
      expect(ran).toEqual(['end'])
      expect(selectedText()).toBe(answer.textContent)
      unregisterCommands([END_PRESENTING_COMMAND])

      // A dialog: its keys are its own, as before, and the text stays selected.
      ran = []
      useUI.setState({ presenting: false, dialog: 'export' })
      expect(escapeKey().defaultPrevented).toBe(false)
      expect(ran).toEqual([])
      expect(selectedText()).toBe(answer.textContent)
    })
  })

  it('leaves Backspace and Delete to a control that has the keyboard', () => {
    const slider = document.createElement('input')
    slider.type = 'range'
    document.body.append(slider)
    for (const name of ['Backspace', 'Delete']) {
      const event = new KeyboardEvent('keydown', { key: name, code: name, bubbles: true, cancelable: true })
      slider.dispatchEvent(event)
      expect(event.defaultPrevented).toBe(false)
    }
    slider.remove()
    expect(ran).toEqual([])
    // with nothing focused they delete, as ever
    expect(press({ key: 'Backspace', code: 'Backspace' }).defaultPrevented).toBe(true)
    press({ key: 'Delete', code: 'Delete' })
    expect(ran).toEqual(['delete', 'delete'])
  })

  it('can turn the single-character shortcuts off, and remembers it', () => {
    let notified = 0
    const stop = onCommandsChanged(() => void notified++)
    expect(singleKeysEnabled()).toBe(true)
    setSingleKeysEnabled(false)
    stop()
    expect(notified).toBe(1)
    expect(singleKeysEnabled()).toBe(false)
    expect(localStorage.getItem('superglass.singleKeys')).toBe('off')

    // characters on their own are typing again, and are left to the browser
    expect(press({ key: '/', code: 'Slash' }).defaultPrevented).toBe(false)
    expect(press({ key: 'b', code: 'KeyB' }).defaultPrevented).toBe(false)
    expect(press({ key: 'L', code: 'KeyL', shiftKey: true }).defaultPrevented).toBe(false)
    expect(press({ key: '3', code: 'Digit3' }).defaultPrevented).toBe(false)
    expect(ran).toEqual([])

    // chords with a modifier and the named keys work as before
    press({ key: 'b', code: 'KeyB', ...mod })
    press({ key: 'F6', code: 'F6' })
    press({ key: 'Delete', code: 'Delete' })
    press({ key: 'Tab', code: 'Tab' })
    expect(ran).toEqual(['bold', 'edit', 'delete', 'next'])

    // hints show a chord that still works, or none
    expect(shortcutLabel('t.bold')).toBe(IS_MAC ? '⌘B' : 'Ctrl+B')
    expect(shortcutLabel('t.layer')).toBeUndefined()
    expect(shortcutLabel('t.delete')).toBe(IS_MAC ? '⌫' : 'Backspace')

    setSingleKeysEnabled(true)
    expect(localStorage.getItem('superglass.singleKeys')).toBe('on')
    expect(shortcutLabel('t.bold')).toBe('B')
    press({ key: 'L', code: 'KeyL', shiftKey: true })
    expect(ran).toEqual(['bold', 'edit', 'delete', 'next', 'layer'])
  })

  it('tells which chords are a single character, for whatever lists chords itself', () => {
    // one character on its own, with or without Shift, however the chord is written
    for (const chord of ['V', 'r', '3', '/', '[', '`', 'Shift+L', 'shift+/', 'Shift+]']) expect(isSingleKey(chord), chord).toBe(true)
    // a strong modifier, or a named key, works whether single-character shortcuts are on or off
    for (const chord of ['Mod+B', 'Alt+Q', 'Shift+Alt+Q', 'Ctrl+J', 'Shift+Mod+Z', 'Tab', 'Shift+Tab', 'Delete', 'Escape', 'F2', 'ArrowUp', 'Space'])
      expect(isSingleKey(chord), chord).toBe(false)
  })

  it('knows the Agent group', () => {
    expect(COMMAND_GROUPS).toContain('Agent')
  })

  it('runs the command of the character a key types on another layout', () => {
    // German: "/" is Shift+7, and "-" sits where a US keyboard has "/"
    expect(press({ key: '/', code: 'Digit7', shiftKey: true }).defaultPrevented).toBe(true)
    press({ key: '-', code: 'Slash' })
    // French: the digits take Shift, and the same key without it still stands for its digit
    press({ key: '3', code: 'Digit3', shiftKey: true })
    press({ key: '"', code: 'Digit3' })
    expect(ran).toEqual(['palette', 'zoomOut', '3d', '3d'])
  })

  it('keeps the shortcuts where they are after a name was typed in another alphabet', () => {
    // typed into a field that keeps its keys to itself: the hotkeys still learn the layout from it
    const field = document.createElement('input')
    document.body.append(field)
    field.addEventListener('keydown', (e) => e.stopPropagation())
    field.dispatchEvent(new KeyboardEvent('keydown', { key: 'ש', code: 'KeyA', bubbles: true }))
    field.remove()
    // the slash key of a Hebrew keyboard types "."
    press({ key: '.', code: 'Slash' })
    expect(ran).toEqual(['palette'])
  })

  it('swallows a chord whose command is disabled, so the browser does not act on it', () => {
    expect(press({ key: 'F4', code: 'F4' }).defaultPrevented).toBe(true)
    expect(ran).toEqual([])
  })

  it('leaves a chord to the browser on which only hidden commands stand, none of which can run', () => {
    let presenting = false
    registerCommands([
      { id: 't.start', title: 'Back to the start while presenting', group: 'View', keys: ['Home'], hidden: true, run: () => void ran.push('start'), enabled: () => presenting },
      { id: 't.savePage', title: 'Save a copy', group: 'File', keys: ['Mod+S'], run: () => void ran.push('savePage'), enabled: () => false },
      { id: 't.neverTwin', title: 'Never', group: 'Edit', keys: ['F4'], hidden: true, run: () => void ran.push('neverTwin'), enabled: () => false },
    ])
    try {
      // No menu, palette or cheat sheet ever showed Home as the app's: at rest it is the browser's, as End is, which nothing stands on.
      expect(press({ key: 'Home', code: 'Home' }).defaultPrevented).toBe(false)
      expect(press({ key: 'End', code: 'End' }).defaultPrevented).toBe(false)
      // A listed command that cannot run still keeps its chord from the browser, and so does a chord it shares with a hidden one.
      expect(press({ key: 's', code: 'KeyS', ...mod }).defaultPrevented).toBe(true)
      expect(press({ key: 'F4', code: 'F4' }).defaultPrevented).toBe(true)
      expect(ran).toEqual([])
      // The hidden one, once it can run, runs and keeps the key.
      presenting = true
      expect(press({ key: 'Home', code: 'Home' }).defaultPrevented).toBe(true)
      expect(ran).toEqual(['start'])
      // And while input is held it is the app's key still, though it does not run: it would have, but for the hold.
      useUI.setState({ diagramTransition: 'leaving' })
      expect(press({ key: 'Home', code: 'Home' }).defaultPrevented).toBe(true)
      expect(ran).toEqual(['start'])
    } finally {
      unregisterCommands(['t.start', 't.savePage', 't.neverTwin'])
    }
  })

  it('takes no editing keys while one diagram is swapped for another, and takes them again afterwards', () => {
    useUI.setState({ diagramTransition: 'leaving' })
    expect(inputHeld()).toBe(true)
    const event = press({ key: 'F6', code: 'F6' })
    expect(ran).toEqual([])
    // still consumed: the key must not reach the browser either
    expect(event.defaultPrevented).toBe(true)

    press({ key: 'F7', code: 'F7' })
    press({ key: 'F8', code: 'F8' })
    press({ key: 'F9', code: 'F9' })
    expect(ran).toEqual(['save', 'help', 'chat'])

    useUI.setState({ diagramTransition: null })
    expect(inputHeld()).toBe(false)
    press({ key: 'F6', code: 'F6' })
    expect(ran).toEqual(['save', 'help', 'chat', 'edit'])
  })

  it('takes no editing keys while a walk of several swaps is under way, between two swaps too, and disables no command by it', () => {
    const arrived = holdForWalk()
    const twice = holdForWalk()
    expect([inputHeld(), isEnabled(getCommand('t.edit')!)]).toEqual([true, true])
    expect(press({ key: 'F6', code: 'F6' }).defaultPrevented).toBe(true)
    press({ key: 'F7', code: 'F7' })
    expect(ran).toEqual(['save'])
    // A command run by its id runs, as during one swap.
    expect(runCommand('t.edit')).toBe(true)
    // Each walk lets go once, however often its ending is called.
    arrived()
    arrived()
    expect(inputHeld()).toBe(true)
    twice()
    expect(inputHeld()).toBe(false)
    press({ key: 'F6', code: 'F6' })
    expect(ran).toEqual(['save', 'edit', 'edit'])
  })

  it('keeps an Escape pressed while one diagram is swapped for another, and runs it once when the swap is over', () => {
    vi.useFakeTimers()
    try {
      useUI.setState({ diagramTransition: 'leaving' })
      expect(press({ key: 'Escape', code: 'Escape' }).defaultPrevented).toBe(true)
      // a second one in the same swap is not kept as well, and no other key is kept at all
      press({ key: 'Escape', code: 'Escape' })
      press({ key: 'F6', code: 'F6' })
      expect(ran).toEqual([])

      useUI.setState({ diagramTransition: null })
      // not inside the update that ended the swap, but straight after it
      expect(ran).toEqual([])
      vi.runAllTimers()
      expect(ran).toEqual(['cancel'])

      // nothing is left over for the next swap
      useUI.setState({ diagramTransition: 'entering' })
      useUI.setState({ diagramTransition: null })
      vi.runAllTimers()
      expect(ran).toEqual(['cancel'])

      // an Escape held down repeats: the repeats are not kept
      useUI.setState({ diagramTransition: 'leaving' })
      press({ key: 'Escape', code: 'Escape', repeat: true })
      useUI.setState({ diagramTransition: null })
      vi.runAllTimers()
      expect(ran).toEqual(['cancel'])
    } finally {
      vi.useRealTimers()
    }
  })

  it('drops the kept Escape when it would land in a dialog, in a text field, or where input is held again', () => {
    vi.useFakeTimers()
    const field = document.createElement('input')
    document.body.append(field)
    try {
      // a dialog opened in the meantime
      useUI.setState({ diagramTransition: 'leaving' })
      press({ key: 'Escape', code: 'Escape' })
      useUI.setState({ diagramTransition: null, dialog: 'export' })
      vi.runAllTimers()
      expect(ran).toEqual([])
      useUI.setState({ dialog: null })

      // the cursor went into a field (the name of the shape that was just dropped, say)
      useUI.setState({ diagramTransition: 'leaving' })
      press({ key: 'Escape', code: 'Escape' })
      field.focus()
      useUI.setState({ diagramTransition: null })
      vi.runAllTimers()
      expect(ran).toEqual([])
      field.blur()

      // the graphics went while the swap was on
      useUI.setState({ diagramTransition: 'leaving' })
      press({ key: 'Escape', code: 'Escape' })
      const release = holdInput('test')
      useUI.setState({ diagramTransition: null })
      vi.runAllTimers()
      release()
      expect(ran).toEqual([])

      // and the hotkeys taken away forget it
      useUI.setState({ diagramTransition: 'leaving' })
      press({ key: 'Escape', code: 'Escape' })
      uninstall()
      useUI.setState({ diagramTransition: null })
      vi.runAllTimers()
      expect(ran).toEqual([])
    } finally {
      field.remove()
      vi.useRealTimers()
    }
  })

  it('takes no editing keys while someone holds the input, until every hold is released', () => {
    const releaseGraphics = holdInput('graphics')
    const releaseOther = holdInput('other')
    holdInput('graphics')
    expect(press({ key: 'F6', code: 'F6' }).defaultPrevented).toBe(true)
    releaseGraphics()
    expect(inputHeld()).toBe(true)
    releaseOther()
    expect(inputHeld()).toBe(false)
    expect(ran).toEqual([])
    press({ key: 'F6', code: 'F6' })
    expect(ran).toEqual(['edit'])
  })

  it('makes editing commands unavailable everywhere while someone holds the input', () => {
    let notified = 0
    const stop = onCommandsChanged(() => void notified++)
    const release = holdInput('graphics')
    expect(notified).toBe(1)
    // the palette, the menus and the buttons ask here, and run commands by id
    expect(isEnabled(getCommand('t.edit')!)).toBe(false)
    expect(isHeldBack(getCommand('t.edit')!)).toBe(true)
    expect(runCommand('t.edit')).toBe(false)
    expect(isEnabled(getCommand('t.save')!)).toBe(true)
    expect(isHeldBack(getCommand('t.save')!)).toBe(false)
    expect(runCommand('t.save')).toBe(true)
    expect(runCommand('t.help')).toBe(true)
    expect(runCommand('t.chat')).toBe(true)
    expect(ran).toEqual(['save', 'help', 'chat'])
    // nothing on the stage to walk through: Tab moves keyboard focus, to the button that reloads the page
    expect(press({ key: 'Tab', code: 'Tab' }).defaultPrevented).toBe(false)
    release()
    release()
    stop()
    expect(notified).toBe(2)
    expect(isHeldBack(getCommand('t.edit')!)).toBe(false)
    expect(runCommand('t.edit')).toBe(true)

    // a swap of diagrams stops key presses only: a command run by id during it is the caller's to decide
    useUI.setState({ diagramTransition: 'leaving' })
    expect(isEnabled(getCommand('t.edit')!)).toBe(true)
    expect(runCommand('t.edit')).toBe(true)
  })

  /** A key press at a given time, in milliseconds. */
  function pressAt(time: number, init: KeyboardEventInit): KeyboardEvent {
    const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init })
    Object.defineProperty(event, 'timeStamp', { value: time })
    document.body.dispatchEvent(event)
    return event
  }

  /** One key of a word is pressed while a diagram is swapped, at time 1000; the swap is over after it. */
  function typeIntoSwap(): void {
    useUI.setState({ diagramTransition: 'leaving' })
    pressAt(1000, { key: 'b', code: 'KeyB' })
    useUI.setState({ diagramTransition: null })
  }

  it('drops a word typed across a swap of diagrams whole', () => {
    typeIntoSwap()
    // the rest of the word arrives when the swap is over: no shortcut runs, and a correction deletes nothing
    expect(pressAt(1200, { key: 'b', code: 'KeyB' }).defaultPrevented).toBe(true)
    pressAt(1500, { key: 'Backspace', code: 'Backspace' })
    // a key that is no shortcut keeps the word going
    pressAt(1800, { key: 'q', code: 'KeyQ' })
    pressAt(2100, { key: 'B', code: 'KeyB', shiftKey: true })
    pressAt(2400, { key: '3', code: 'Digit3' })
    expect(ran).toEqual([])
    // after a pause a key is a shortcut again
    pressAt(2800, { key: 'b', code: 'KeyB' })
    expect(ran).toEqual(['bold'])
  })

  it('ends the dropped word at a press of the pointer', () => {
    typeIntoSwap()
    window.dispatchEvent(new Event('pointerdown'))
    pressAt(1100, { key: 'b', code: 'KeyB' })
    expect(ran).toEqual(['bold'])
  })

  it('ends the dropped word at a key that is not typing, and never holds up Tab', () => {
    typeIntoSwap()
    pressAt(1100, { key: 'Tab', code: 'Tab' })
    pressAt(1200, { key: 'b', code: 'KeyB' })
    expect(ran).toEqual(['next', 'bold'])

    typeIntoSwap()
    pressAt(3100, { key: 'b', code: 'KeyB', ...mod })
    pressAt(3200, { key: 'b', code: 'KeyB' })
    expect(ran).toEqual(['next', 'bold', 'bold', 'bold'])
  })

  it('still opens help in the middle of a dropped word', () => {
    typeIntoSwap()
    pressAt(1100, { key: '/', code: 'Slash' })
    expect(ran).toEqual(['palette'])
  })

  it('gives Tab back to the browser when there is nothing for it to select', () => {
    expect(press({ key: 'Tab', code: 'Tab' }).defaultPrevented).toBe(true)
    expect(press({ key: 'Tab', code: 'Tab', shiftKey: true }).defaultPrevented).toBe(true)
    expect(ran).toEqual(['next', 'previous'])

    selectable = false
    expect(press({ key: 'Tab', code: 'Tab' }).defaultPrevented).toBe(false)
    expect(press({ key: 'Tab', code: 'Tab', shiftKey: true }).defaultPrevented).toBe(false)
    expect(ran).toEqual(['next', 'previous'])
  })

  it('keeps Tab while the input is held: the selection is only out of reach for a moment', () => {
    useUI.setState({ diagramTransition: 'entering' })
    expect(press({ key: 'Tab', code: 'Tab' }).defaultPrevented).toBe(true)
    expect(ran).toEqual([])
  })
})

describe('a key pressed with AltGr, off a Mac', () => {
  const FROM_A_FIELD = ['czechLessThan', 'czechGreaterThan', 'usInternationalQuestion'] as const
  const IDS = ['t.altgr.previous', 't.altgr.next', 't.altgr.tutorials']
  let ran: string[] = []
  let uninstall = () => {}
  let field: HTMLInputElement

  function pressIn(target: Element, init: KeyboardEventInit): KeyboardEvent {
    const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init })
    target.dispatchEvent(event)
    return event
  }

  beforeEach(() => {
    typeLatinLetter()
    ran = []
    useUI.setState({ diagramTransition: null, dialog: null })
    // The three chords with Ctrl and Alt that run from a text field too, on keys where a keyboard types with AltGr.
    registerCommands([
      { id: IDS[0], title: 'Previous part', group: 'Help', keys: ['Alt+Mod+,'], allowInInputs: true, run: () => void ran.push('previous') },
      { id: IDS[1], title: 'Next part', group: 'Help', keys: ['Alt+Mod+.'], allowInInputs: true, run: () => void ran.push('next') },
      { id: IDS[2], title: 'Tutorials', group: 'Help', keys: ['Alt+Mod+/'], allowInInputs: true, run: () => void ran.push('tutorials') },
    ])
    uninstall = installHotkeys(window)
    field = document.createElement('input')
    document.body.append(field)
  })

  afterEach(() => {
    uninstall()
    field.remove()
    unregisterCommands(IDS)
  })

  it('is known by the state AltGraph, reported with Ctrl and Alt or alone, and is not Ctrl and Alt without that state', () => {
    const typed = (reported: Parameters<typeof altGrPress>[1]) => typedWithAltGr(pressIn(field, altGrPress('polishC', reported)))
    expect([typed('withCtrlAndAlt'), typed('stateAlone'), typed('leftKeys')]).toEqual([true, true, false])
  })

  it('reported with Ctrl and Alt, runs no command from a text field and is not cancelled: a Czech less-than and greater-than, a US-International inverted question mark', () => {
    const cancelled = FROM_A_FIELD.map((press) => pressIn(field, altGrPress(press, 'withCtrlAndAlt')).defaultPrevented)
    expect(ran).toEqual([])
    expect(cancelled).toEqual([false, false, false])
  })

  it('reported by the state alone, runs no command from a text field and is not cancelled', () => {
    const cancelled = FROM_A_FIELD.map((press) => pressIn(field, altGrPress(press, 'stateAlone')).defaultPrevented)
    expect(ran).toEqual([])
    expect(cancelled).toEqual([false, false, false])
  })

  it('the same keys with Ctrl and Alt and no AltGr state run their commands from the field', () => {
    const cancelled = FROM_A_FIELD.map((press) => pressIn(field, altGrPress(press, 'leftKeys')).defaultPrevented)
    expect(ran).toEqual(['previous', 'next', 'tutorials'])
    expect(cancelled).toEqual([true, true, true])
  })

  it('on the drawing runs the same three commands, however the press is reported', () => {
    for (const press of FROM_A_FIELD) pressIn(document.body, altGrPress(press, 'withCtrlAndAlt'))
    expect(ran).toEqual(['previous', 'next', 'tutorials'])
    for (const press of FROM_A_FIELD) pressIn(document.body, altGrPress(press, 'stateAlone'))
    expect(ran).toEqual(['previous', 'next', 'tutorials', 'previous', 'next', 'tutorials'])
    for (const press of FROM_A_FIELD) pressIn(document.body, altGrPress(press, 'leftKeys'))
    expect(ran).toEqual(['previous', 'next', 'tutorials', 'previous', 'next', 'tutorials', 'previous', 'next', 'tutorials'])
  })
})

describe('a key pressed with AltGr on the drawing, off a Mac', () => {
  const EVERY_WAY = ['withCtrlAndAlt', 'stateAlone', 'leftKeys'] as const
  let ran: string[] = []
  let tabs = 8
  let uninstall = () => {}
  let ids: string[] = []

  const command = (name: string, chord: string, enabled = () => true): Command => ({
    id: `t.place.${name}`,
    title: name,
    group: 'Help',
    keys: [chord],
    enabled,
    run: () => void ran.push(name),
  })

  function pressOn(target: Element, press: Parameters<typeof altGrPress>[0], reported: Parameters<typeof altGrPress>[1]): KeyboardEvent {
    const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...altGrPress(press, reported) })
    target.dispatchEvent(event)
    return event
  }

  beforeEach(() => {
    typeLatinLetter()
    ran = []
    tabs = 8
    useUI.setState({ diagramTransition: null, dialog: null })
    const defs = [
      command('new diagram', 'Alt+Mod+N'),
      command('tab 8', 'Alt+Mod+8', () => tabs >= 8),
      command('previous part', 'Alt+Mod+,'),
      command('next part', 'Alt+Mod+.'),
      command('tutorials', 'Alt+Mod+/'),
      // What the same presses stand for when they are read by their character, or as the key alone.
      command('note', 'N'),
      command('layer up', 'Shift+]'),
      command('layer down', '['),
    ]
    ids = defs.map((def) => def.id)
    registerCommands(defs)
    uninstall = installHotkeys(window)
  })

  afterEach(() => {
    uninstall()
    unregisterCommands(ids)
  })

  it.each(EVERY_WAY)(
    'runs the command on Ctrl+Alt with the key at that place, whatever the keyboard types there (%s): a Polish ń and a Czech } on N, a German [ on 8, a Czech < and >, a US-International ¿',
    (reported) => {
      for (const press of ['polishN', 'czechBrace', 'germanBracket', 'czechLessThan', 'czechGreaterThan', 'usInternationalQuestion'] as const) {
        pressOn(document.body, press, reported)
      }
      expect(ran).toEqual(['new diagram', 'new diagram', 'tab 8', 'previous part', 'next part', 'tutorials'])
    },
  )

  it('is read by its character, as before, where no command is on Ctrl+Alt with that key: a Czech [ on F', () => {
    for (const reported of EVERY_WAY) pressOn(document.body, 'czechBracket', reported)
    // With Ctrl and Alt and no AltGr state the key says F, and nothing is on Ctrl+Alt+F.
    expect(ran).toEqual(['layer down', 'layer down'])
  })

  it('is read by its character while the command at its place cannot run: a German [ with seven tabs', () => {
    tabs = 7
    pressOn(document.body, 'germanBracket', 'withCtrlAndAlt')
    pressOn(document.body, 'germanBracket', 'stateAlone')
    expect(ran).toEqual(['layer down', 'layer down'])
  })

  it('is read as before in a text field', () => {
    const field = document.createElement('input')
    document.body.append(field)
    const readings = EVERY_WAY.map((reported) => chordsFromEvent(pressOn(field, 'czechBrace', reported)))
    field.remove()
    expect(readings).toEqual([['Shift+]'], ['Shift+]'], ['Alt+Mod+N']])
    expect(ran).toEqual([])
  })
})

describe('Option with a key on a Mac', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.resetModules()
  })

  it('is read as before where the browser reports Option as the state AltGraph: Option+N is not Option+Cmd+N', async () => {
    vi.stubGlobal('navigator', { platform: 'MacIntel', userAgent: '' })
    vi.resetModules()
    const registry = await import('./registry')
    const ran: string[] = []
    registry.registerCommands([
      { id: 't.mac.new', title: 'New diagram', group: 'Help', keys: ['Alt+Mod+N'], run: () => void ran.push('new diagram') },
      { id: 't.mac.option', title: 'Option N', group: 'Help', keys: ['Alt+N'], run: () => void ran.push('option n') },
    ])
    const uninstall = registry.installHotkeys(window)
    document.body.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key: 'ń', code: 'KeyN', altKey: true, modifierAltGraph: true }))
    uninstall()
    expect(ran).toEqual(['option n'])
  })
})

describe('Option in a text field on a Mac', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.resetModules()
  })

  it('runs Option+Cmd+Period from the field, also where the browser reports Option as the state AltGraph', async () => {
    vi.stubGlobal('navigator', { platform: 'MacIntel', userAgent: '' })
    vi.resetModules()
    const registry = await import('./registry')
    const ran: string[] = []
    registry.registerCommands([
      { id: 't.mac.next', title: 'Next part', group: 'Help', keys: ['Alt+Mod+.'], allowInInputs: true, run: () => void ran.push('next') },
    ])
    const uninstall = registry.installHotkeys(window)
    const field = document.createElement('input')
    document.body.append(field)
    const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key: '≥', code: 'Period', altKey: true, metaKey: true, modifierAltGraph: true })
    field.dispatchEvent(event)
    uninstall()
    field.remove()
    expect(registry.typedWithAltGr(event)).toBe(false)
    expect(ran).toEqual(['next'])
    expect(event.defaultPrevented).toBe(true)
  })
})

/** What a letter opens in the simple UI: the choice that gives the letters to it, the door that the registry asks for it, and the door of the other. */
const LETTER_DOORS = [
  ['adds a shape: the door of the list of shapes', 'shape', layShapesDoor, layFindDoor],
  ['finds a shape: the door of the dialog that goes to one', 'find', layFindDoor, layShapesDoor],
] as const

describe.each(LETTER_DOORS)('a letter typed on the drawing where it %s, in the simple UI', (_opens, letters, layDoor, layOtherDoor) => {
  let ran: string[] = []
  /** What the door of the choice was handed, press by press. */
  let opened: Array<string | undefined> = []
  /** How often the door of the other choice was asked. */
  let otherAsked = 0
  let uninstall = () => {}
  const defs: Command[] = [
    { id: 't.box', title: 'Box', group: 'Tools', keys: ['R'], run: () => void ran.push('box') },
    { id: 't.all', title: 'All layers', group: 'Layers', keys: ['Shift+R'], run: () => void ran.push('all layers') },
    { id: 't.reload', title: 'Reload', group: 'File', keys: ['Mod+R'], run: () => void ran.push('reload') },
    { id: 't.rotate', title: 'Rotate', group: 'Edit', keys: ['Alt+R'], run: () => void ran.push('rotate') },
    { id: 't.three', title: 'Three dimensions', group: 'View', keys: ['3'], run: () => void ran.push('3d') },
    { id: 't.slash', title: 'Palette', group: 'Help', keys: ['/'], run: () => void ran.push('palette') },
    { id: 't.play', title: 'Play', group: 'View', keys: ['Space'], run: () => void ran.push('play') },
  ]

  function press(init: KeyboardEventInit, on: Element = document.body): KeyboardEvent {
    const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init })
    on.dispatchEvent(event)
    return event
  }
  const r = (init: KeyboardEventInit = {}): KeyboardEvent => press({ key: 'r', code: 'KeyR', ...init })

  beforeEach(() => {
    typeLatinLetter()
    ran = []
    opened = []
    otherAsked = 0
    startShell('lean')
    chooseTypedLetters(letters)
    useUI.setState({ appMode: 'factory', factoryView: 'build', diagramTransition: null, dialog: null, presenting: false, gesture: null })
    layDoor((text) => opened.push(text) > 0)
    layOtherDoor(() => (otherAsked += 1) > 0)
    registerCommands(defs)
    uninstall = installHotkeys(window)
  })

  afterEach(() => {
    uninstall()
    unregisterCommands(defs.map((def) => def.id))
    layDoor(null)
    layOtherDoor(null)
    resetTypedLetters()
    setSingleKeysEnabled(true)
    startShell('full')
    useUI.setState({ appMode: 'factory', factoryView: 'build', diagramTransition: null, dialog: null, presenting: false, gesture: null })
    document.body.replaceChildren()
  })

  it('hands its door the letter as the first text of the field, cancels the press so that the field never gets the letter twice, runs no shortcut and never asks the other door; in Basic and where a run is read too', () => {
    const inBuild = r()
    useUI.setState({ factoryView: 'observe' })
    const inObserve = r()
    useUI.setState({ appMode: 'basic' })
    const inBasic = r()
    expect(opened).toEqual(['r', 'r', 'r'])
    expect([ran, otherAsked]).toEqual([[], 0])
    expect([inBuild.defaultPrevented, inObserve.defaultPrevented, inBasic.defaultPrevented]).toEqual([true, true, true])
  })

  it('takes one letter of any alphabet as it was typed, a capital that Caps Lock types among them: Shift is not held', () => {
    press({ key: 'я', code: 'KeyZ' })
    press({ key: 'ö', code: 'Semicolon' })
    press({ key: 'R', code: 'KeyR' })
    expect(opened).toEqual(['я', 'ö', 'R'])
    expect(ran).toEqual([])
  })

  it.each([
    ['Shift', { shiftKey: true, key: 'R' }, 'all layers'],
    [IS_MAC ? 'Cmd' : 'Ctrl', IS_MAC ? { metaKey: true } : { ctrlKey: true }, 'reload'],
    ['Option', { altKey: true }, 'rotate'],
  ] as const)('leaves a letter pressed with %s to its chord, as today', (_held, init, command) => {
    r(init)
    expect(opened).toEqual([])
    expect(ran).toEqual([command])
  })

  it('leaves a digit, a sign and Space to their shortcuts, as today', () => {
    press({ key: '3', code: 'Digit3' })
    press({ key: '/', code: 'Slash' })
    press({ key: ' ', code: 'Space' })
    expect(opened).toEqual([])
    expect(ran).toEqual(['3d', 'palette', 'play'])
  })

  it.each([
    ['a letter typed with AltGr off a Mac', { key: 'ń', code: 'KeyN', modifierAltGraph: true }],
    ['a dead key', { key: 'Dead', code: 'BracketLeft' }],
    ['a key of a word that an input method is putting together', { key: 'r', code: 'KeyR', isComposing: true }],
    ['the key by which an input method ends its word', { key: 'r', code: 'KeyR', keyCode: 229 }],
  ] as const)('opens nothing at %s', (_what, init) => {
    press(init)
    expect(opened).toEqual([])
  })

  it('leaves a letter typed in a field to the field: nothing opens, nothing runs and the press is not cancelled', () => {
    const field = document.body.appendChild(document.createElement('input'))
    expect(r().target).toBe(document.body)
    opened = []
    const typed = press({ key: 'r', code: 'KeyR' }, field)
    expect([opened, ran, typed.defaultPrevented]).toEqual([[], [], false])
  })

  it('opens nothing while a dialog is open, in front of a room, and while one diagram is swapped for another: the key is kept as every chord is kept there', () => {
    useUI.setState({ dialog: 'palette' })
    r()
    useUI.setState({ dialog: null, presenting: true })
    r()
    useUI.setState({ presenting: false, diagramTransition: {} as never })
    const duringSwap = r()
    expect([opened, ran]).toEqual([[], []])
    // A word typed across a swap is dropped whole: its next letter opens nothing either.
    useUI.setState({ diagramTransition: null })
    r({ timeStamp: duringSwap.timeStamp + 1 } as KeyboardEventInit)
    expect([opened, ran]).toEqual([[], []])
  })

  /** What stands in the way of what a letter opens, each laid before the one press. */
  const IN_THE_WAY: ReadonlyArray<readonly [string, KeyboardEventInit, () => void]> = [
    ['at a held key that repeats', { repeat: true }, () => {}],
    ['while a press of the pointer is down on the stage', {}, () => useUI.setState({ gesture: 'move' })],
    ['while another panel of the kit is open', {}, () => document.body.appendChild(document.createElement('div')).setAttribute('data-k-layer', '1')],
    ['where its door is not laid: the interface is hidden', {}, () => layDoor(null)],
  ]

  it.each(IN_THE_WAY)('opens nothing and runs no shortcut %s', (_when, init, lay) => {
    lay()
    r(init)
    expect([opened, ran, otherAsked]).toEqual([[], [], 0])
  })

  it('runs the shortcut of today where a person gave the letters back to the shortcuts, and in the advanced UI', () => {
    chooseTypedLetters('shortcuts')
    r()
    startShell('full')
    r()
    expect(opened).toEqual([])
    expect(ran).toEqual(['box', 'box'])
  })

  it('does nothing with single-key shortcuts off, as today', () => {
    setSingleKeysEnabled(false)
    r()
    expect([opened, ran]).toEqual([[], []])
  })
})

describe('a single letter is shown as a shortcut only where a press of it runs its command', () => {
  /** A letter of another alphabet (the Cyrillic Zhe), made from its number. */
  const FAR_LETTER = String.fromCodePoint(0x416)
  let ran: string[] = []
  const quiet = (id: string, keys: string[], more: Partial<Command> = {}): Command => ({ id, title: id, group: 'Help', keys, run: () => void ran.push(id), ...more })
  const defs: Command[] = [
    quiet('t.shown.chat', ['J', 'Mod+J']),
    quiet('t.shown.tool', ['V']),
    quiet('t.shown.far', [FAR_LETTER]),
    quiet('t.shown.step', ['E'], { title: 'Step', group: 'View' }),
    quiet('t.shown.step.page', ['PageDown'], { title: 'Step', group: 'View', hidden: true }),
    quiet('t.shown.digit', ['3']),
    quiet('t.shown.sign', ['/']),
    quiet('t.shown.question', ['Shift+/']),
    quiet('t.shown.space', ['Space']),
    quiet('t.shown.named', ['Enter']),
    quiet('t.shown.capital', ['Shift+L']),
  ]
  /** What each command shows where a letter starts a name; every other one shows its first key, as everywhere. */
  const WHERE_LETTERS_NAME: Record<string, string | undefined> = { 't.shown.chat': 'Mod+J', 't.shown.tool': undefined, 't.shown.far': undefined, 't.shown.step': 'PageDown' }
  const SHOWN = defs.filter((def) => !def.hidden)
  const firstKeys = () => SHOWN.map((def) => def.keys![0])
  const shown = () => SHOWN.map((def) => liveChord(def.id))

  beforeEach(() => {
    ran = []
    startShell('lean')
    useUI.setState({ appMode: 'factory', factoryView: 'build', diagramTransition: null, dialog: null, presenting: false, gesture: null })
    registerCommands(defs)
  })

  afterEach(() => {
    unregisterCommands(defs.map((def) => def.id))
    layShapesDoor(null)
    resetTypedLetters()
    setSingleKeysEnabled(true)
    startShell('full')
    useUI.setState({ appMode: 'factory', factoryView: 'build', diagramTransition: null, dialog: null, presenting: false, gesture: null })
  })

  it('shows the other key of a command, or none, where a typed letter starts a name, of a shape to add or of one to go to; a digit, a sign, Space, a named key and Shift with a letter as everywhere', () => {
    const met = atEveryPlace((letterDoes, where) => {
      const names = letterDoes === 'name' || letterDoes === 'find'
      expect(shown(), where).toEqual(SHOWN.map((def) => (names && def.id in WHERE_LETTERS_NAME ? WHERE_LETTERS_NAME[def.id] : def.keys![0])))
      expect(shortcutLabel('t.shown.chat'), where).toBe(formatChord(names ? 'Mod+J' : 'J'))
    })
    expect(new Set(met)).toEqual(new Set(['name', 'find', 'shortcut']))
  })

  it('shows every first key in the advanced UI, and with single-key shortcuts off what stays without them, whatever the place and the choice', () => {
    startShell('full')
    expect(new Set(atEveryPlace((_, where) => expect(shown(), where).toEqual(firstKeys())))).toEqual(new Set(['shortcut']))
    startShell('lean')
    setSingleKeysEnabled(false)
    const withoutSingleKeys = SHOWN.map((def) => (def.id === 't.shown.step' ? 'PageDown' : def.keys!.find((key) => !isSingleKey(key))))
    expect(new Set(atEveryPlace((_, where) => expect(shown(), where).toEqual(withoutSingleKeys)))).toEqual(new Set(['nothing']))
  })

  it('answers for one chord: a single letter with no Shift, Ctrl, Cmd or Alt runs nothing where letters start a name, and no single character with single keys off', () => {
    const letters = ['V', 'j', FAR_LETTER]
    const others = ['Shift+V', 'Mod+J', 'Alt+J', 'Ctrl+J', '3', '/', 'Shift+/', 'Space', 'Enter', 'F2']
    atEveryPlace((letterDoes, where) => {
      const names = letterDoes === 'name' || letterDoes === 'find'
      for (const chord of letters) expect([chordStartsName(chord), chordRuns(chord)], `${chord}: ${where}`).toEqual([names, !names])
      for (const chord of others) expect([chordStartsName(chord), chordRuns(chord)], `${chord}: ${where}`).toEqual([false, true])
      for (const chord of [...letters, ...others]) expect(chordRuns(chord, false), `${chord} with single keys off: ${where}`).toBe(!isSingleKey(chord))
    })
    setSingleKeysEnabled(false)
    atEveryPlace((_, where) => {
      for (const chord of [...letters, ...others]) expect([chordStartsName(chord), chordRuns(chord)], `${chord}: ${where}`).toEqual([false, !isSingleKey(chord)])
    })
  })

  it('shows a letter exactly where a press of it runs the command', () => {
    layShapesDoor(() => true)
    layFindDoor(() => true)
    const uninstall = installHotkeys(window)
    atEveryPlace((_, where) => {
      ran = []
      document.body.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key: 'v', code: 'KeyV' }))
      expect(ran.length === 1, where).toBe(liveChord('t.shown.tool') === 'V')
    })
    uninstall()
    layFindDoor(null)
  })

  it('tells whoever listens to the registry the moment the choice of typed letters changes, and shows the letter again at once; no letter is shown while letters find a shape', () => {
    let told = 0
    const stop = onCommandsChanged(() => void told++)
    expect(letterShown()).toBe(false)
    chooseTypedLetters('shortcuts')
    expect([told, letterShown()]).toEqual([1, true])
    chooseTypedLetters('shape')
    expect([told, letterShown()]).toEqual([2, false])
    chooseTypedLetters('find')
    expect([told, letterShown()]).toEqual([3, false])
    stop()

    function letterShown(): boolean {
      return liveChord('t.shown.tool') === 'V'
    }
  })
})
