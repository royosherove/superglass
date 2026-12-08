// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { setSingleKeysEnabled } from '../../commands/registry'
import { workingChord } from './useShellCommand'

describe('the chord a button of the shell shows', () => {
  afterEach(() => setSingleKeysEnabled(true))

  it('is the first a Mac reaches without fn where the command has one, and the function key where it has no other', () => {
    expect(workingChord(['F8', 'Alt+.'])).toBe('Alt+.')
    expect(workingChord(['Shift+F6'])).toBe('Shift+F6')
    expect(workingChord(['P', 'Mod+P'])).toBe('P')
    expect(workingChord(undefined)).toBeUndefined()
  })

  it('with single keys off, is chosen among the chords that still work', () => {
    setSingleKeysEnabled(false)
    expect(workingChord(['P', 'F8', 'Alt+.'])).toBe('Alt+.')
    expect(workingChord(['P', 'F8'])).toBe('F8')
    expect(workingChord(['P'])).toBeUndefined()
  })
})
