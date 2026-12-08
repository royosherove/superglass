// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { forgetSlash, onSlashFound, paletteChord, slashIsOnDigitRow, typesSlashOnDigitRow } from './paletteKey'

const KEYS = ['Mod+K', '/']

function press(key: string, code: string): void {
  window.dispatchEvent(new KeyboardEvent('keydown', { key, code, bubbles: true }))
}

afterEach(forgetSlash)

describe('paletteChord: the key the status bar names for the command palette', () => {
  it('is the slash where it is bound, else the first chord: as it always was', () => {
    expect(paletteChord(KEYS, { factory: false, slashOnDigitRow: false })).toBe('/')
    expect(paletteChord(KEYS, { factory: true, slashOnDigitRow: false })).toBe('/')
    expect(paletteChord(['Mod+K'], { factory: true, slashOnDigitRow: true })).toBe('Mod+K')
    expect(paletteChord([], { factory: true, slashOnDigitRow: true })).toBeUndefined()
  })

  it('is the other chord in AI factory on a keyboard that types its slash with Shift+7', () => {
    expect(paletteChord(KEYS, { factory: true, slashOnDigitRow: true })).toBe('Mod+K')
    // With the slash as the only key there is nothing better to name.
    expect(paletteChord(['/'], { factory: true, slashOnDigitRow: true })).toBe('/')
  })

  it('stays the slash in Basic on every keyboard: there it opens the palette', () => {
    expect(paletteChord(KEYS, { factory: false, slashOnDigitRow: true })).toBe('/')
  })
})

describe('where the slash is', () => {
  it('is on the digit row for a key press that types "/" from a digit key, and for no other', () => {
    expect(typesSlashOnDigitRow({ key: '/', code: 'Digit7' })).toBe(true)
    expect(typesSlashOnDigitRow({ key: '/', code: 'Slash' })).toBe(false)
    expect(typesSlashOnDigitRow({ key: '/', code: 'NumpadDivide' })).toBe(false)
    expect(typesSlashOnDigitRow({ key: '&', code: 'Digit7' })).toBe(false)
    expect(typesSlashOnDigitRow({ key: '7', code: 'Digit7' })).toBe(false)
  })

  it('is learnt from the first such key press, said once, and kept', () => {
    let told = 0
    const stop = onSlashFound(() => told++)
    expect(slashIsOnDigitRow()).toBe(false)
    press('/', 'Slash')
    press('7', 'Digit7')
    expect(slashIsOnDigitRow()).toBe(false)
    expect(told).toBe(0)
    press('/', 'Digit7')
    expect(slashIsOnDigitRow()).toBe(true)
    expect(told).toBe(1)
    press('/', 'Digit7')
    expect(told).toBe(1)
    stop()
    expect(slashIsOnDigitRow()).toBe(true)
  })

  it('hears nothing once nobody listens', () => {
    const stop = onSlashFound(() => {})
    stop()
    press('/', 'Digit7')
    expect(slashIsOnDigitRow()).toBe(false)
  })
})
