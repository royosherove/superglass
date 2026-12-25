import { describe, expect, it } from 'vitest'
import { describeView, readViewState } from './view'

/*
 * How the three switches of the page of the person stand, as a page reports them: what the reader keeps of the
 * field, and the one line that the report says of it, in the words of the app alone. Counts and texts: no clock.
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
/** Values that no switch takes, each with letters of its own that no report says otherwise. */
const NONE: Array<[string, unknown, string]> = [
  ['a number', 77410, '7741'],
  ['a list', ['zebrawood'], 'zebrawood'],
  ['an object', { quince: true }, 'quince'],
  ['a text of 60,000 letters', 'q'.repeat(60_000), 'qqq'],
  ['a text with hidden marks', `dark${MARKS}xylem`, 'xylem'],
  ['a word in capitals', 'DARK', 'DARK'],
  ['null', null, 'null'],
]
const ALL = { theme: 'dark', waits: true, spotlight: false }

describe('the switches of a page as the reader of its report keeps them', () => {
  it('keeps each of the three alone, and all three', () => {
    expect(kept({ theme: 'dark' })).toEqual({ theme: 'dark' })
    expect(kept({ theme: 'light' })).toEqual({ theme: 'light' })
    expect(kept({ waits: false })).toEqual({ waits: false })
    expect(kept({ spotlight: true })).toEqual({ spotlight: true })
    expect(kept(ALL)).toEqual(ALL)
  })

  it.each(NONE)('leaves out a key whose value is %s, keeps the other two, and no letter of it reaches the report', (_title, value, letters) => {
    for (const key of ['theme', 'waits', 'spotlight'] as const) {
      const { [key]: _left, ...others } = ALL
      expect(kept({ ...ALL, [key]: value }), key).toEqual(others)
      const text = said({ ...ALL, [key]: value })
      expect(text, key).not.toContain(letters)
      expect([...MARKS].filter((mark) => mark !== '\n' && text.includes(mark)), key).toEqual([])
      expect(lines(text), key).toHaveLength(1)
    }
  })

  it('says nothing where no key holds a value that its word takes', () => {
    expect(kept({ theme: 4, waits: 'on', spotlight: [true] })).toBeUndefined()
    expect(kept({})).toBeUndefined()
  })

  it('drops a key that is none of the three, a key __proto__ among them, and nothing of it is kept anywhere', () => {
    const sent: unknown = JSON.parse('{"theme":"light","walls":true,"__proto__":{"waits":true,"plinth":"granite"}}')
    expect(kept(sent)).toEqual({ theme: 'light' })
    expect(kept(JSON.parse('{"__proto__":{"theme":"dark"}}'))).toBeUndefined()
    expect(Object.keys(kept(sent) as object)).toEqual(['theme'])
    expect(({} as Record<string, unknown>).plinth).toBeUndefined()
    expect(said(sent)).not.toMatch(/walls|plinth|granite/)
  })

  it.each([['a text', 'dark'], ['a number', 3], ['a list', [ALL]], ['true', true], ['null', null]])('reads a field that is %s as a report without the field, and throws nothing', (_title, field) => {
    expect(kept(field)).toBeUndefined()
    expect(said(field)).toBe(said(undefined))
  })
})

describe('the line of the switches in the report of a page', () => {
  it('is one line, the last, in the words by which the answer of a turn says how a switch stands', () => {
    const text = said(ALL)
    expect(lines(text)).toEqual([`${HEAD}the page is dark; the signs for waiting work are drawn; the spotlight while presenting is off`])
    expect(text.endsWith(lines(text)[0])).toBe(true)
    expect(lines(said({ theme: 'light', waits: false, spotlight: true }))).toEqual([`${HEAD}the page is light; the signs for waiting work are hidden; the spotlight while presenting is on`])
  })

  it('says only the switches that the page said', () => {
    expect(lines(said({ waits: true }))).toEqual([`${HEAD}the signs for waiting work are drawn`])
    expect(lines(said({ spotlight: true, theme: 'dark' }))).toEqual([`${HEAD}the page is dark; the spotlight while presenting is on`])
  })

  it('of a page in Basic says the theme and the spotlight alone, and the field keeps all three', () => {
    expect(lines(said(ALL, 'basic'))).toEqual([`${HEAD}the page is dark; the spotlight while presenting is off`])
    expect(lines(said({ waits: false }, 'basic'))).toEqual([])
    expect(readViewState({ appMode: 'basic', switches: ALL }).switches).toEqual(ALL)
  })

  it('is the one thing that the field adds: a report without it reads to the letter as before', () => {
    for (const appMode of ['factory', 'basic']) {
      const [without, withAll] = [said(undefined, appMode), said(ALL, appMode)]
      expect(lines(without)).toEqual([])
      expect(withAll).toBe(`${without}\n${lines(withAll)[0]}`)
      expect(readViewState({ appMode })).not.toHaveProperty('switches')
    }
  })

  it('has 117 letters in its longest form', () => {
    const forms = ['dark', 'light'].flatMap((theme) => [true, false].flatMap((waits) => [true, false].map((spotlight) => lines(said({ theme, waits, spotlight }))[0])))
    expect(new Set(forms).size).toBe(8)
    expect(Math.max(...forms.map((form) => form.length))).toBe(117)
  })
})
