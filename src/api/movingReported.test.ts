import { describe, expect, it } from 'vitest'
import { EVERY_LINE_STANDS, SWITCH_STANDS } from './switchStands'
import { describeView, readViewState } from './view'

/*
 * The fourth switch in the report of a page: whether the page lets its travelling dashes and pulsing glows move,
 * and beside it the word that every line of the page stands whatever the switch says. What the reader keeps of the two,
 * and what the last line of the report says of them. Counts and texts that the rows write out: no clock.
 */

/** The field as the reader keeps it. */
const kept = (switches: unknown): unknown => readViewState({ switches }).switches
/** The report of a page in AI factory, or in Basic, that says `switches`. */
const said = (switches: unknown, appMode = 'factory'): string => describeView(readViewState({ appMode, switches }))
const HEAD = 'Switches of the page: '
/** The lines of a report that say the switches. */
const lines = (text: string): string[] => text.split('\n').filter((one) => one.startsWith(HEAD))
/** Hidden marks, each made from its number: a turn of direction, a blank of no width, a break of line, an escape. */
const MARKS = String.fromCodePoint(0x202e, 0x200b, 0x0a, 0x1b)
/** Values that `moving` does not take, each with letters of its own that no report says otherwise. */
const NOT_MOVING: Array<[string, unknown, string]> = [
  ['a number', 90417, '9041'],
  ['a text', 'true', 'true'],
  ['a list', ['juniper'], 'juniper'],
  ['an object', { vetch: true }, 'vetch'],
  ['null', null, 'null'],
  ['a text of 60,000 letters', 'k'.repeat(60_000), 'kkk'],
  ['a text with hidden marks', `true${MARKS}sorrel`, 'sorrel'],
]
/** Values of `still` that are not the one that it takes. */
const NOT_STILL: Array<[string, unknown]> = [
  ['false', false],
  ['a text', 'true'],
  ['a number', 1],
  ['a list', [true]],
  ['an object', { yes: true }],
  ['null', null],
]
const THREE = { theme: 'dark', waits: true, spotlight: false }
const THREE_SAID = 'the page is dark; the signs for waiting work are drawn; the spotlight while presenting is off'
const MOVES = 'the page lets dashes and glows move'
const HOLDS = 'the page holds dashes and glows still'
const STILL = 'every moving dash and pulsing glow of the page holds still now'

describe('the fourth switch as the reader of a report keeps it', () => {
  it('keeps true and false, alone and beside the three', () => {
    expect(kept({ moving: true })).toEqual({ moving: true })
    expect(kept({ moving: false })).toEqual({ moving: false })
    expect(kept({ ...THREE, moving: false })).toEqual({ ...THREE, moving: false })
    expect(kept({ ...THREE, moving: true })).toEqual({ ...THREE, moving: true })
  })

  it.each(NOT_MOVING)('leaves out %s, keeps the other words, and no letter of it reaches the report', (_title, value, letters) => {
    expect(kept({ ...THREE, moving: value })).toEqual(THREE)
    expect(kept({ moving: value })).toBeUndefined()
    const text = said({ ...THREE, moving: value })
    expect(text).not.toContain(letters)
    expect([...MARKS].filter((mark) => mark !== '\n' && text.includes(mark))).toEqual([])
    expect(lines(text)).toEqual([`${HEAD}${THREE_SAID}`])
  })

  it('keeps the word still where it is true, alone and beside the four', () => {
    expect(kept({ still: true })).toEqual({ still: true })
    expect(kept({ ...THREE, moving: true, still: true })).toEqual({ ...THREE, moving: true, still: true })
  })

  it.each(NOT_STILL)('leaves the word still out and unsaid where it is %s', (_title, value) => {
    expect(kept({ ...THREE, moving: true, still: value })).toEqual({ ...THREE, moving: true })
    expect(kept({ still: value })).toBeUndefined()
    expect(lines(said({ ...THREE, moving: true, still: value }))).toEqual([`${HEAD}${THREE_SAID}; ${MOVES}`])
  })

  it('takes nothing from keys that bear the names of the prototype, and nothing from 20,000 keys', () => {
    const named = JSON.parse('{"__proto__":{"moving":false,"still":true},"constructor":{"moving":true},"toString":true,"hasOwnProperty":false}') as unknown
    expect(kept(named)).toBeUndefined()
    expect(kept({ ...(named as object), ...THREE })).toEqual(THREE)
    expect(lines(said(named))).toEqual([])
    const many = Object.fromEntries(Array.from({ length: 20_000 }, (_, at) => [`moving${at}`, true]))
    expect(kept({ ...many, moving: false })).toEqual({ moving: false })
    expect(lines(said({ ...many, moving: false }))).toEqual([`${HEAD}${HOLDS}`])
  })
})

describe('the last line of a report that says the fourth switch', () => {
  it('says it last, in the words of how the switch stands, in AI factory', () => {
    expect(lines(said({ ...THREE, moving: true }))).toEqual([`${HEAD}${THREE_SAID}; ${MOVES}`])
    expect(lines(said({ ...THREE, moving: false }))).toEqual([`${HEAD}${THREE_SAID}; ${HOLDS}`])
    expect([SWITCH_STANDS.moving(true), SWITCH_STANDS.moving(false)]).toEqual([MOVES, HOLDS])
  })

  it('says it last in Basic, where the signs are left out', () => {
    expect(lines(said({ ...THREE, moving: true }, 'basic'))).toEqual([`${HEAD}the page is dark; the spotlight while presenting is off; ${MOVES}`])
    expect(lines(said({ ...THREE, moving: false }, 'basic'))).toEqual([`${HEAD}the page is dark; the spotlight while presenting is off; ${HOLDS}`])
  })

  it('is the last line of the report, and the report before it is the report without the field', () => {
    for (const appMode of ['factory', 'basic']) {
      const [without, withFour] = [said(undefined, appMode), said({ ...THREE, moving: false, still: true }, appMode)]
      expect(withFour).toBe(`${without}\n${lines(withFour)[0]}`)
    }
  })

  it('has 156 letters in its longest form of four words', () => {
    const forms = ['dark', 'light'].flatMap((theme) => [true, false].flatMap((waits) => [true, false].flatMap((spotlight) => [true, false].map((moving) => lines(said({ theme, waits, spotlight, moving }))[0]))))
    expect(new Set(forms).size).toBe(16)
    expect(Math.max(...forms.map((form) => form.length))).toBe(156)
  })

  it('says first that every line stands, then the switch as the page says it', () => {
    expect(lines(said({ ...THREE, moving: true, still: true }))).toEqual([`${HEAD}${THREE_SAID}; ${STILL}, and without that ${MOVES}`])
    expect(lines(said({ ...THREE, moving: false, still: true }))).toEqual([`${HEAD}${THREE_SAID}; ${STILL}, and without that ${HOLDS}`])
    expect(EVERY_LINE_STANDS).toBe(STILL)
  })

  it.each([true, false])('says the standing once and no cause of it with moving %s', (moving) => {
    const [line] = lines(said({ ...THREE, moving, still: true }))
    expect(line.split('holds still now')).toHaveLength(2)
    expect(line).not.toMatch(/system|motion|reduce|setting|person/i)
  })

  it('keeps and says nothing of a word of why: the report holds the standing alone', () => {
    expect(kept({ ...THREE, moving: true, lessMotion: true })).toEqual({ ...THREE, moving: true })
    expect(kept({ lessMotion: true })).toBeUndefined()
    expect(lines(said({ ...THREE, moving: true, lessMotion: true }))).toEqual([`${HEAD}${THREE_SAID}; ${MOVES}`])
  })

  it('says that every line stands alone where the report holds no word of the switch', () => {
    expect(lines(said({ ...THREE, still: true }))).toEqual([`${HEAD}${THREE_SAID}; ${STILL}`])
    expect(lines(said({ still: true }, 'basic'))).toEqual([`${HEAD}${STILL}`])
  })

  it('has 237 letters in its longest form where every line stands', () => {
    const forms = ['dark', 'light'].flatMap((theme) => [true, false].flatMap((waits) => [true, false].flatMap((spotlight) => [true, false].map((moving) => lines(said({ theme, waits, spotlight, moving, still: true }))[0]))))
    expect(new Set(forms).size).toBe(16)
    expect(Math.max(...forms.map((form) => form.length))).toBe(237)
  })
})

describe('the report of a page of an older build', () => {
  it('reads a report of three words to the letter as before', () => {
    expect(kept(THREE)).toEqual(THREE)
    expect(lines(said(THREE))).toEqual(['Switches of the page: the page is dark; the signs for waiting work are drawn; the spotlight while presenting is off'])
    expect(lines(said({ theme: 'light', waits: false, spotlight: true }, 'basic'))).toEqual(['Switches of the page: the page is light; the spotlight while presenting is on'])
  })

  it('reads a report with no field as before: no line of switches, and no field', () => {
    for (const appMode of ['factory', 'basic']) {
      expect(lines(said(undefined, appMode))).toEqual([])
      expect(readViewState({ appMode })).not.toHaveProperty('switches')
    }
  })

  it('refuses nothing: words of a newer build beside the four are left out', () => {
    expect(kept({ ...THREE, moving: true, hush: true, tint: 'sepia' })).toEqual({ ...THREE, moving: true })
  })
})
