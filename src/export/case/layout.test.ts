import { describe, expect, it } from 'vitest'
import { example, NORTHWIND, pageOf } from '../../factory/case/testkit'
import type { CasePage } from '../../factory/case'
import { measureTextFromTable } from '../text'
import { CASE_PAGE, CASE_SIZES, caseInks, caseLayout } from './layout'
import type { CaseLine } from './layout'

const layoutOf = (page: CasePage, background = '#0f172a') => caseLayout(page, caseInks(background), measureTextFromTable)
const width = (line: CaseLine): number => measureTextFromTable(line.text, line.size, line.bold)
const onPage = (line: CaseLine): boolean => {
  const left = line.right ? line.x - width(line) : line.x
  return left >= 0 && left + width(line) <= CASE_PAGE.width && line.baseline - line.size >= 0 && line.baseline + line.size * 0.3 <= CASE_PAGE.height
}

/** Nine lines of the longest sentences the page writes: a kept run and typed numbers with a name of 120 characters, a what-if, a year. */
const LONGEST: string[] = [
  `Lead time, cost and people's time: the run '${'A kept run with a long name '.repeat(2).trim()}', kept on 20 November 2026, of the drawing as it was then. Changes a day: typed, as given by ${'the delivery lead '.repeat(7).slice(0, 120)}.`,
  'With the factory: simulated, run 1, with "Six reviewers and a second gate" tried: a change that is not in the drawing. Different chances change this: run it again.',
  'Assumed: 141 changes are sent a working day. More was sent than it finished: this is what the factory can do.',
  "Lead time is in whole days of 24 hours, nights and weekends counted, on both sides; people's time is in hours of work.",
  '65 of 78 shapes run on usual numbers: numbers the app assumes for a shape of its kind, not numbers measured at Northwind Traders International.',
  `People's time is priced at $80 an hour, as given by ${'the delivery lead '.repeat(7).slice(0, 120)}.`,
  'Cost of a change holds the $517.50 spent on work that was not finished.',
  'Not in it: what building and running the factory itself costs.',
  "By the year: 366 working days x 22 changes a day = 8,052 changes; 8,052 x 5.4 h of people's time less each = 43,481 h less; 8,052 x $1,402 of cost less each = $11,288,904 less.",
]

describe('the one layout of the business case (rule 9)', () => {
  it('a change that stands under its row is clear of the row\'s own figures and of the figures of the row under it', () => {
    const { lines } = layoutOf(pageOf(example('ai-software-factory'), 'A routine files its own task'))
    const figures = lines.filter((line) => line.part === 'figure')
    const notes = lines.filter((line) => line.part === 'change')
    expect(notes.map((note) => note.text.slice(0, 15))).toEqual(['no gain is said', 'no gain is said', 'no gain is said'])
    for (const note of notes) {
      const own = Math.max(...figures.filter((figure) => figure.baseline < note.baseline).map((figure) => figure.baseline))
      expect(note.baseline - note.size).toBeGreaterThan(own)
      for (const under of figures.filter((figure) => figure.baseline > note.baseline)) expect(under.baseline - under.size).toBeGreaterThanOrEqual(note.baseline + note.size / 4)
    }
  })

  it('reads from the back of a room: every figure of the two columns is 34 px, the row names 20, the lines 14', () => {
    const { lines } = layoutOf(pageOf(example('review-bottleneck')))
    const figures = lines.filter((line) => line.part === 'figure')
    expect(figures.length).toBeGreaterThanOrEqual(8)
    expect(figures.every((line) => line.size === CASE_SIZES.figure && line.size >= 34)).toBe(true)
    expect(lines.filter((line) => line.part === 'name').every((line) => line.size >= 20)).toBe(true)
    expect(lines.filter((line) => line.part === 'line').every((line) => line.size >= 14)).toBe(true)
  })

  it('nine lines of the longest sentences stand at 14 px, and none leaves the page', () => {
    const page = { ...pageOf(example('review-bottleneck')), lines: LONGEST }
    const { lines } = layoutOf(page)
    const rest = lines.filter((line) => line.part === 'line')
    expect(rest.every((line) => line.size === CASE_SIZES.line)).toBe(true)
    expect(lines.filter((line) => !onPage(line)).map((line) => line.text)).toEqual([])
    expect(Math.max(...rest.map((line) => line.baseline))).toBeLessThan(lines.find((line) => line.part === 'foot')?.baseline ?? 0)
  })

  it('nothing of any example page leaves the page or runs into the change beside it', () => {
    for (const [id, today] of [['ai-software-factory', NORTHWIND], ['ai-software-factory', { ...NORTHWIND, personHour: 80, workingDays: 220 }], ['review-bottleneck', NORTHWIND]] as const) {
      const { lines } = layoutOf(pageOf(example(id, today), undefined, 'Northwind'))
      expect(lines.filter((line) => !onPage(line)).map((line) => line.text)).toEqual([])
      for (const change of lines.filter((line) => line.part === 'change')) {
        const before = lines.filter((line) => line !== change && Math.abs(line.baseline - change.baseline) < 12 && line.x < change.x)
        expect(before.filter((line) => line.x + width(line) > change.x).map((line) => line.text)).toEqual([])
      }
    }
  })

  it('the dark and the light page follow the export\'s own rule: the drawing\'s background and the ink that reads on it', () => {
    const page = pageOf(example('ai-software-factory'))
    const dark = layoutOf(page, '#0f172a')
    const light = layoutOf(page, '#ffffff')
    expect(dark.background).toBe('#0f172a')
    expect(light.background).toBe('#ffffff')
    const title = (of: typeof dark) => of.lines.find((line) => line.part === 'title')?.color
    expect(title(dark)).not.toBe(title(light))
    expect(dark.lines.map((line) => [line.text, line.x, line.baseline])).toEqual(light.lines.map((line) => [line.text, line.x, line.baseline]))
  })

  it('a change that has no room beside its row stands under it, whole', () => {
    const { lines } = layoutOf(pageOf(example('ai-software-factory'), 'A routine files its own task'))
    const change = lines.find((line) => line.part === 'change' && line.text.startsWith('no gain is said: no time'))
    expect(change?.text).toBe('no gain is said: no time is set on the shapes this work passes')
  })

  it('heads the two columns with the page\'s own words as the page writes them: Today, With the factory', () => {
    const page = pageOf(example('review-bottleneck'))
    const heads = layoutOf(page).lines.filter((line) => line.part === 'head')
    expect(heads.map((line) => line.text)).toEqual([page.today.head, page.factory.head])
  })
})
