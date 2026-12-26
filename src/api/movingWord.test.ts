import { describe, expect, it } from 'vitest'
import { factoryDoc } from '../factory/engine/testkit'
import type { ArchDocument } from '../model/types'
import { asksSwitch, goesToOnePage, resolveUiActions, SWITCH_ALONE_IN_ACTION, SWITCH_STANDS_ALONE, SWITCH_WORDS, UiActionError } from './view'

/**
 * `moving`, the word of a `view` action that lets every travelling dash and pulsing glow of the page of the
 * person move (true) or holds them still (false): what the reader takes and what it refuses, and that every
 * action that was taken before the word is taken to the letter.
 */

/** An observatory of two shapes. */
function observatory(): ArchDocument {
  return factoryDoc([{ id: 'dome', label: 'Dome' }, { id: 'mirror', label: 'Mirror' }], [{ id: 'domeToMirror', from: 'dome', to: 'mirror' }])
}

const read = (actions: unknown): unknown => resolveUiActions(observatory(), actions)

function refused(actions: unknown): string {
  try {
    resolveUiActions(observatory(), actions)
  } catch (error) {
    if (error instanceof UiActionError) return error.message
    throw error
  }
  return ''
}

/** A text made from the numbers of its marks: an escape, a mark that turns the direction of a line, a mark of no width and a NUL. */
const MARKS = String.fromCodePoint(0x1b, 0x202e, 0x200b, 0)
const MUST = '"moving" must be true (the page lets dashes and glows move) or false (the page holds them still), not'

describe('the word moving of a view action', () => {
  it('is the last of the four words that turn a switch of the page', () => {
    expect(SWITCH_WORDS).toHaveLength(4)
    expect(SWITCH_WORDS.at(-1)).toBe('moving')
  })

  it.each([true, false])('takes %j alone, as the one action of its list', (moving) => {
    expect(read({ type: 'view', moving })).toEqual([{ type: 'view', moving }])
    expect(read([{ type: 'view', moving }])).toEqual([{ type: 'view', moving }])
  })

  it.each([
    [{ moving: false, mode: '3d' }],
    [{ moving: true, zoom: 'in' }],
    [{ moving: false, fit: 'all' }],
    [{ moving: true, phase: null }],
    [{ moving: false, evenPresenting: true }],
    [{ moving: false, theme: 'dark' }],
    [{ moving: true, waits: false }],
    [{ moving: false, spotlight: true }],
  ])('refuses the word beside another field or another switch: %j', (fields) => {
    expect(refused({ type: 'view', ...fields })).toBe(`actions[0] (view): ${SWITCH_ALONE_IN_ACTION}`)
  })

  it('names the four words in the sentence of a switch that does not stand alone', () => {
    for (const word of SWITCH_WORDS) expect(SWITCH_ALONE_IN_ACTION).toContain(`"${word}"`)
  })

  it.each([true, false])('refuses %j in a list of two, before the other action, behind it, and twice in one list', (moving) => {
    expect(refused([{ type: 'view', moving }, { type: 'toast', message: 'Seen' }])).toBe(`actions[0] (view): ${SWITCH_STANDS_ALONE}`)
    expect(refused([{ type: 'toast', message: 'Seen' }, { type: 'view', moving }])).toBe(`actions[1] (view): ${SWITCH_STANDS_ALONE}`)
    expect(refused([{ type: 'view', moving }, { type: 'view', moving }])).toBe(`actions[0] (view): ${SWITCH_STANDS_ALONE}`)
    expect(refused([{ type: 'view', moving }, { type: 'view', moving: !moving }])).toBe(`actions[0] (view): ${SWITCH_STANDS_ALONE}`)
  })

  it.each([
    ['a number', 0, '0'],
    ['a text', 'off', '"off"'],
    ['the word of the command line', 'false', '"false"'],
    ['a list', [false], 'a list'],
    ['an object', { held: true }, 'an object'],
    ['null', null, 'null'],
    ['a name of the prototype', '__proto__', '"__proto__"'],
    ['the name of the maker', 'constructor', '"constructor"'],
  ])('refuses %s in one sentence that says what the word takes', (_what, value, shown) => {
    expect(refused({ type: 'view', moving: value })).toBe(`actions[0] (view): ${MUST} ${shown}.`)
  })

  it('writes a text of 60,000 letters out cut, and hidden marks by their numbers, in under 400 letters', () => {
    const long = refused({ type: 'view', moving: 'm'.repeat(60_000) })
    expect(long.length).toBeLessThan(400)
    expect(long).toContain(MUST)
    expect(long).toContain('…')
    const marked = refused({ type: 'view', moving: `false${MARKS}` })
    expect(marked.length).toBeLessThan(400)
    for (const mark of MARKS) expect(marked).not.toContain(mark)
    expect(marked).toContain('\\u202e')
  })

  it('refuses a name of the prototype as a field of the action, with the word and without it', () => {
    const own = (name: string, value: unknown): Record<string, unknown> => Object.defineProperty({ type: 'view' }, name, { value, enumerable: true })
    for (const name of ['__proto__', 'constructor']) {
      expect(refused(own(name, true))).toContain(`unknown field "${name}"`)
      expect(refused({ ...own(name, true), moving: false })).toContain(`unknown field "${name}"`)
    }
  })

  it('asks for a switch, whatever its value and whatever stands beside it, and goes to one page', () => {
    for (const value of [true, false, null, 'on', 7]) expect(asksSwitch({ type: 'view', moving: value })).toBe(true)
    expect(asksSwitch({ type: 'view', moving: false, mode: '3d' })).toBe(true)
    expect(goesToOnePage({ type: 'view', moving: false })).toBe(true)
    expect(goesToOnePage({ type: 'view', moving: true })).toBe(true)
    expect(asksSwitch({ type: 'toast', message: 'moving' })).toBe(false)
    expect(asksSwitch({ type: 'factory', moving: false })).toBe(false)
  })
})

describe('every action that was taken before the word', () => {
  it.each([[{ theme: 'dark' }], [{ theme: 'light' }], [{ waits: true }], [{ waits: false }], [{ spotlight: true }], [{ spotlight: false }]])('takes %j to the letter', (word) => {
    expect(read({ type: 'view', ...word })).toEqual([{ type: 'view', ...word }])
  })

  it('reads a view action that says none of the four words as it did', () => {
    expect(read({ type: 'view', mode: '3d', preset: 'top', evenPresenting: true })).toEqual([{ type: 'view', mode: '3d', preset: 'top', evenPresenting: true }])
    expect(read([{ type: 'view', zoom: 'in' }, { type: 'view', pan: 'left' }])).toEqual([{ type: 'view', zoom: 'in' }, { type: 'view', pan: 'left' }])
    expect(refused({ type: 'view' })).toBe('actions[0] (view): give at least one of "mode", "preset", "fit", "layers", "saved", "pose", "zoom", "pan", "orbit", "projection" and "phase".')
    expect(refused({ type: 'view', mode: '3d', tint: 'dark' })).toContain('unknown field "tint"')
  })
})
