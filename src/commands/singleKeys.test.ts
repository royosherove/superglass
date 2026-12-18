// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { startShell } from '../store/shellChoice'
import { registerAllCommands } from './defs/index'
import { atEveryPlace } from './letterPlacesTestkit'
import { allCommands, formatChord, setSingleKeysEnabled, shortcutLabel, shownChord } from './registry'
import { isSingleKeyChord, liveChords } from './singleKeys'

vi.mock('../export', async () => (await import('./defs/standIns')).exportStandIn())
vi.mock('../persistence', async () => (await import('./defs/standIns')).persistenceStandIn())
vi.mock('../scene/interaction', async () => (await import('./defs/standIns')).interactionStandIn())

beforeAll(() => registerAllCommands())
afterEach(() => setSingleKeysEnabled(true))

describe('single-key chords', () => {
  it('are one character on its own, with Shift or without', () => {
    for (const chord of ['V', 'r', '3', '/', '[', '`', 'Shift+L', 'Shift+/', 'Shift+]']) expect(isSingleKeyChord(chord), chord).toBe(true)
    for (const chord of ['Mod+K', 'Alt+Q', 'Shift+Mod+L', 'Ctrl+A', 'Alt+Shift+H', 'Tab', 'Shift+Tab', 'Enter', 'Escape', 'ArrowLeft', 'Delete', 'F2', 'PageUp', 'Space']) {
      expect(isSingleKeyChord(chord), chord).toBe(false)
    }
  })

  it('are the chords the hotkey dispatcher switches off: the same rule as the registry, for every command there is', () => {
    const withKeys = allCommands().filter((command) => (command.keys ?? []).length > 0)
    expect(withKeys.length).toBeGreaterThan(100)
    // Both kinds are there to compare: commands that lose every chord, and commands that keep one.
    expect(withKeys.some((command) => liveChords(command.keys, false).length === 0)).toBe(true)
    expect(withKeys.some((command) => liveChords(command.keys, false).length > 0)).toBe(true)
    setSingleKeysEnabled(false)
    for (const command of withKeys) {
      // Of the chords left, the one shown is the first on no function key (`shownChord`: F9 runs "Set a breakpoint", Alt+P is shown).
      const left = shownChord(liveChords(command.keys))
      // A command that loses every chord of its own shows the chord of its hidden twin, where it has one
      // (`run.stepForward` shows Page Down, the key of `run.stepForward.page`).
      const twin = allCommands().find((other) => other.hidden && other.id.startsWith(`${command.id}.`) && other.title === command.title)
      const shown = left ?? (twin ? shownChord(liveChords(twin.keys)) : undefined)
      expect(shortcutLabel(command.id), command.id).toBe(shown ? formatChord(shown) : undefined)
    }
    setSingleKeysEnabled(true)
    for (const command of withKeys) expect(liveChords(command.keys), command.id).toEqual(command.keys)
  })

  it('leave a command the chords it has that are more than a character', () => {
    expect(liveChords(['Mod+K', '/'], false)).toEqual(['Mod+K'])
    expect(liveChords(['=', 'Shift+=', 'Mod+=', 'Shift+Mod+='], false)).toEqual(['Mod+=', 'Shift+Mod+='])
    expect(liveChords(['V'], false)).toEqual([])
    expect(liveChords(['V'], true)).toEqual(['V'])
    expect(liveChords(undefined, false)).toEqual([])
  })

  it('leave out a single letter where a typed letter starts the name of a shape, and nothing else of a command', () => {
    const keys = ['J', 'Mod+J', '3', '/', 'Shift+J', 'Space', 'Enter']
    startShell('lean')
    const met = atEveryPlace((letterDoes, where) => {
      expect(liveChords(keys), where).toEqual(letterDoes === 'shortcut' ? keys : keys.slice(1))
      expect(liveChords(keys, false), `handed single keys off: ${where}`).toEqual(['Mod+J', 'Space', 'Enter'])
    })
    expect(new Set(met)).toEqual(new Set(['name', 'find', 'shortcut']))
    startShell('full')
    atEveryPlace((_, where) => expect(liveChords(keys), where).toEqual(keys))
  })
})
