// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { registerCommands, setSingleKeysEnabled, unregisterCommands } from '../../commands/registry'
import { workingChord } from './useShellCommand'

describe('the chord a button of the shell shows', () => {
  /** The chord shown for a command that has these keys. */
  const shownFor = (keys: string[] | undefined): string | undefined => {
    const id = 'test.shell.shownFor'
    registerCommands([{ id, title: 'Made for its keys', group: 'Factory', keys, run: () => {} }])
    try {
      return workingChord(id)
    } finally {
      unregisterCommands([id])
    }
  }

  afterEach(() => setSingleKeysEnabled(true))

  it('is the first a Mac reaches without fn where the command has one, and the function key where it has no other', () => {
    expect(shownFor(['F8', 'Alt+.'])).toBe('Alt+.')
    expect(shownFor(['Shift+F6'])).toBe('Shift+F6')
    expect(shownFor(['P', 'Mod+P'])).toBe('P')
    expect(shownFor(undefined)).toBeUndefined()
    expect(workingChord('test.shell.nobody')).toBeUndefined()
  })

  it('with single keys off, is chosen among the chords that still work', () => {
    setSingleKeysEnabled(false)
    expect(shownFor(['P', 'F8', 'Alt+.'])).toBe('Alt+.')
    expect(shownFor(['P', 'F8'])).toBe('F8')
    expect(shownFor(['P'])).toBeUndefined()
  })
})
