import { describe, expect, it } from 'vitest'
import { factoryDoc } from '../factory/engine/testkit'
import type { ArchDocument } from '../model/types'
import { asksSwitch, goesToOnePage, resolveUiActions, SWITCH_ALONE_IN_ACTION, SWITCH_STANDS_ALONE, SWITCH_WORDS, UiActionError } from './view'

/**
 * The three words of a `view` action that turn a switch of the page of the person: `theme` (dark or light),
 * `waits` (the signs that a run draws for waiting work) and `spotlight` (the spotlight while presenting). What
 * the reader takes and what it refuses, the one test that says whether an action asks for a switch, and the
 * one page that such an action goes to.
 */

/** A dairy of two shapes. */
function dairy(): ArchDocument {
  return factoryDoc([{ id: 'churn', label: 'Churn' }, { id: 'cellar', label: 'Cellar' }], [{ id: 'churnToCellar', from: 'churn', to: 'cellar' }])
}

function read(actions: unknown): unknown {
  return resolveUiActions(dairy(), actions)
}

function refused(actions: unknown): string {
  try {
    resolveUiActions(dairy(), actions)
  } catch (error) {
    if (error instanceof UiActionError) return error.message
    throw error
  }
  return ''
}

/** A text made from the numbers of its marks: an escape, a mark that turns the direction of a line, a mark of no width and a NUL. */
const MARKS = String.fromCodePoint(0x1b, 0x202e, 0x200b, 0)

const TAKEN: ReadonlyArray<Record<string, unknown>> = [{ theme: 'dark' }, { theme: 'light' }, { waits: true }, { waits: false }, { spotlight: true }, { spotlight: false }]

describe('a view action that turns a switch of the page of the person', () => {
  it('names the three words, and the fourth behind them', () => {
    expect(SWITCH_WORDS).toEqual(['theme', 'waits', 'spotlight', 'moving'])
  })

  it.each(TAKEN)('takes %j alone, as the one action of its list', (word) => {
    expect(read({ type: 'view', ...word })).toEqual([{ type: 'view', ...word }])
    expect(read([{ type: 'view', ...word }])).toEqual([{ type: 'view', ...word }])
  })

  it.each([
    [{ theme: 'dark', waits: true }],
    [{ waits: false, spotlight: false }],
    [{ theme: 'light', spotlight: true }],
    [{ theme: 'dark', waits: true, spotlight: true }],
  ])('refuses two of the words together: %j', (words) => {
    expect(refused({ type: 'view', ...words })).toBe(`actions[0] (view): ${SWITCH_ALONE_IN_ACTION}`)
  })

  it.each([
    [{ theme: 'dark', mode: '3d' }],
    [{ waits: true, zoom: 'in' }],
    [{ spotlight: false, preset: 'top' }],
    [{ theme: 'light', fit: 'all' }],
    [{ waits: false, phase: null }],
    [{ theme: 'dark', evenPresenting: true }],
    [{ spotlight: true, evenPresenting: false }],
  ])('refuses a word beside another field of the action: %j', (fields) => {
    expect(refused({ type: 'view', ...fields })).toBe(`actions[0] (view): ${SWITCH_ALONE_IN_ACTION}`)
  })

  it.each(TAKEN)('refuses %j in a list of two, before the other action and behind it', (word) => {
    expect(refused([{ type: 'view', ...word }, { type: 'toast', message: 'Milked' }])).toBe(`actions[0] (view): ${SWITCH_STANDS_ALONE}`)
    expect(refused([{ type: 'toast', message: 'Milked' }, { type: 'view', ...word }])).toBe(`actions[1] (view): ${SWITCH_STANDS_ALONE}`)
    expect(refused([{ type: 'view', ...word }, { type: 'view', ...word }])).toBe(`actions[0] (view): ${SWITCH_STANDS_ALONE}`)
  })

  it.each([
    ['a number', 1, '1'],
    ['a list', ['dark'], 'a list'],
    ['an object', { to: 'dark' }, 'an object'],
    ['null', null, 'null'],
    ['the other spelling', 'Dark', '"Dark"'],
  ])('refuses %s for each word in a sentence that says what the word takes', (_what, value, shown) => {
    expect(refused({ type: 'view', theme: value })).toBe(`actions[0] (view): "theme" must be "dark" or "light", not ${shown}.`)
    expect(refused({ type: 'view', waits: value })).toBe(`actions[0] (view): "waits" must be true (the signs for waiting work are drawn) or false (they are hidden), not ${shown}.`)
    expect(refused({ type: 'view', spotlight: value })).toBe(`actions[0] (view): "spotlight" must be true (the spotlight while presenting is on) or false (it is off), not ${shown}.`)
  })

  it('refuses a boolean for the theme and a word for the two others', () => {
    expect(refused({ type: 'view', theme: true })).toContain('"theme" must be "dark" or "light", not true.')
    expect(refused({ type: 'view', waits: 'on' })).toContain('or false (they are hidden), not "on".')
    expect(refused({ type: 'view', spotlight: 'off' })).toContain('or false (it is off), not "off".')
  })

  it.each(SWITCH_WORDS)('writes a text of 60,000 letters after %s out cut, and its hidden marks by their numbers', (word) => {
    const long = refused({ type: 'view', [word]: 'm'.repeat(60_000) })
    expect(long.length).toBeLessThan(400)
    expect(long).toContain('…')
    const marked = refused({ type: 'view', [word]: `dark${MARKS}` })
    for (const mark of MARKS) expect(marked).not.toContain(mark)
    expect(marked).toContain('\\u202e')
  })
})

describe('the one test that says whether an action asks for a switch', () => {
  it.each(TAKEN)('is true for %j', (word) => {
    expect(asksSwitch({ type: 'view', ...word })).toBe(true)
  })

  it('is true for every spelling that carries one of the words, whatever stands beside it and whatever its value', () => {
    expect(asksSwitch({ type: 'view', theme: 7 })).toBe(true)
    expect(asksSwitch({ type: 'view', waits: null })).toBe(true)
    expect(asksSwitch({ type: 'view', spotlight: 'yes', mode: '3d', evenPresenting: true })).toBe(true)
  })

  it.each([
    [{ type: 'view', mode: '3d' }],
    [{ type: 'view', zoom: 'in', evenPresenting: true }],
    [{ type: 'view', phase: null }],
    [{ type: 'view' }],
    [{ type: 'select', shapes: ['churn'] }],
    [{ type: 'playback', do: 'speed', speed: 2 }],
    [{ type: 'playback', do: 'sendOne' }],
    [{ type: 'flow', do: 'burst' }],
    [{ type: 'raiseLayer', do: 'raise', layer: 'top' }],
    [{ type: 'open', what: 'settings' }],
    [{ type: 'factory', present: true }],
    [{ type: 'toast', message: 'theme' }],
    [{ type: 'factory', theme: 'dark' }],
    [{ theme: 'dark' }],
    ['theme'],
    [null],
    [['view', 'theme']],
  ])('is false for %j', (action) => {
    expect(asksSwitch(action)).toBe(false)
  })

  it('sends a switch to one page, and leaves every other view action to all of them', () => {
    for (const word of TAKEN) expect(goesToOnePage({ type: 'view', ...word })).toBe(true)
    expect(goesToOnePage({ type: 'view', mode: '2d' })).toBe(false)
    expect(goesToOnePage({ type: 'view', zoom: 150 })).toBe(false)
  })
})

describe('a view action without the three words', () => {
  it('is read to the letter as before', () => {
    expect(read({ type: 'view', mode: '3d', preset: 'top', evenPresenting: true })).toEqual([{ type: 'view', mode: '3d', preset: 'top', evenPresenting: true }])
    expect(read([{ type: 'view', zoom: 'in' }, { type: 'view', pan: 'left' }])).toEqual([{ type: 'view', zoom: 'in' }, { type: 'view', pan: 'left' }])
    expect(refused({ type: 'view' })).toBe('actions[0] (view): give at least one of "mode", "preset", "fit", "layers", "saved", "pose", "zoom", "pan", "orbit", "projection" and "phase".')
    expect(refused({ type: 'view', mode: '3d', tint: 'dark' })).toContain('unknown field "tint"')
  })
})
