import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { liveChord, registerCommands, setSingleKeysEnabled, unregisterCommands } from '../commands/registry'
import { paletteKeyLabel } from '../ui/chrome/usePaletteChord'
import { FACTORY_VIEW_INFO } from '../ui/factory/views'
import { chordAsText, commandOfToken, tokensOf, wordsAsText, wordsOf } from './words'

/*
 * The words of a task as the card draws them: a key is the command's key at that moment, never written out.
 */

const IDS = ['test.words.single', 'test.words.both', 'test.words.none', 'help.palette']

beforeEach(() => {
  registerCommands([
    { id: 'test.words.single', title: 'Add a box', group: 'Insert', keys: ['R'], run: () => {} },
    { id: 'test.words.both', title: 'Play it', group: 'View', keys: ['P', 'Alt+P'], run: () => {} },
    { id: 'test.words.none', title: 'Do the thing', group: 'View', run: () => {} },
    { id: 'help.palette', title: 'Find a command', group: 'Help', keys: ['Mod+K', '/'], run: () => {} },
  ])
  setSingleKeysEnabled(true)
})

afterEach(() => {
  setSingleKeysEnabled(true)
  unregisterCommands(IDS)
})

describe('wordsOf', () => {
  it('prints a command by its key, a key that is no command as a key, a title and a view by their names', () => {
    expect(wordsOf('Press {test.words.single}, then {key:Enter}.')).toEqual([
      { kind: 'text', text: 'Press ' },
      { kind: 'key', chord: 'R' },
      { kind: 'text', text: ', then ' },
      { kind: 'key', chord: 'Enter' },
      { kind: 'text', text: '.' },
    ])
    expect(wordsOf('Choose {title:test.words.none} in {view:story}.')).toEqual([{ kind: 'text', text: `Choose Do the thing in ${FACTORY_VIEW_INFO.story.name}.` }])
  })

  it('prints the palette\'s key and the command\'s title where the command has no key', () => {
    expect(wordsOf('{test.words.none}')).toEqual([{ kind: 'named', chord: '/', title: 'Do the thing' }])
    expect(wordsAsText('Then {test.words.none}.')).toBe('Then / and “Do the thing”.')
  })

  it('names ONE key for the palette, the one the screen names: in a sentence and before a title alike', () => {
    // The palette has two chords; the status bar's corner names the slash, so a card does too.
    expect(liveChord('help.palette')).toBe('Mod+K')
    expect(wordsOf('Press {help.palette}.')[1]).toEqual({ kind: 'key', chord: '/' })
    expect(wordsAsText('Press {help.palette}.')).toBe(`Press ${paletteKeyLabel()}.`)
    expect(wordsOf('{test.words.none}')[0]).toMatchObject({ chord: '/' })
  })

  it('names the palette\'s chord that works once single-key shortcuts are off, as the screen does', () => {
    setSingleKeysEnabled(false)
    expect(wordsOf('Press {help.palette}.')[1]).toEqual({ kind: 'key', chord: 'Mod+K' })
    expect(wordsAsText('Press {help.palette}.')).toBe(`Press ${paletteKeyLabel()}.`)
    expect(wordsOf('{test.words.single}')[0]).toMatchObject({ chord: 'Mod+K' })
  })

  it('prints a key that works with single-key shortcuts off: the next chord, or the palette\'s with the name', () => {
    setSingleKeysEnabled(false)
    expect(liveChord('test.words.both')).toBe('Alt+P')
    expect(wordsOf('{test.words.both}')).toEqual([{ kind: 'key', chord: 'Alt+P' }])
    expect(wordsOf('{test.words.single}')).toEqual([{ kind: 'named', chord: 'Mod+K', title: 'Add a box' }])
  })

  it('says a sentence as plain text, with nothing left in braces', () => {
    const text = wordsAsText('Press {test.words.single}, or {title:test.words.both}, in {view:build}; then {key:Escape}.')
    expect(text).toBe(`Press R, or Play it, in ${FACTORY_VIEW_INFO.build.name}; then Esc.`)
    expect(text).not.toMatch(/[{}]/)
  })
})

describe('a sentence that is said aloud', () => {
  it('names a key whose cap is a sign', () => {
    expect(wordsAsText('Then press {key:Enter}.')).toBe('Then press Enter.')
    expect(chordAsText('Mod+ArrowRight')).toMatch(/Right arrow$/)
    expect(chordAsText('Backspace')).toBe('Backspace')
    expect(wordsAsText('{key:ArrowUp}, {key:ArrowDown}, {key:ArrowLeft}')).toBe('Up arrow, Down arrow, Left arrow')
  })
})

describe('the tokens of a sentence', () => {
  it('lists them in order, and says which command each names', () => {
    expect(tokensOf('Press {a.b}, {title:c.d}, {view:story} and {key:Tab}.')).toEqual(['a.b', 'title:c.d', 'view:story', 'key:Tab'])
    expect(tokensOf('Nothing here.')).toEqual([])
    expect(['a.b', 'title:c.d', 'view:story', 'key:Tab'].map(commandOfToken)).toEqual(['a.b', 'c.d', null, null])
  })
})
