import { describe, expect, it } from 'vitest'
import type { ScenarioStep } from '../../model/types'
import { lineWidth } from '../../scene/names/nameRules'
import { CAPTION_CHARS as STAGE_CHARS, CAPTION_LINES as STAGE_LINES, captionLines, captionMetrics, captionWidest } from '../../scene/factory/stageText'
import { CAPTION_CHARS, CAPTION_LETTER, CAPTION_LIMIT, CAPTION_LINES, CAPTION_RULE, captionCut, cutWarnings, cutWords, titleCut } from './captionFit'

/** A caption of exactly so many characters of digits and spaces that ends in a full stop, as the readers' drawing 4 has them: "0005 0010 0015 … 0100.". */
function digits(length: number): string {
  let text = ''
  for (let n = 5; text.length < length; n += 5) text += `${text === '' ? '' : ' '}${String(n).padStart(4, '0')}`
  return `${text.slice(0, length - 1).replace(/ $/, '0')}.`
}

const step = (say: string, title?: string): ScenarioStep => ({ id: `st${say.length}`, hops: [], say, ...(title === undefined ? {} : { title }) })

describe('the caption\'s rule is the stage\'s', () => {
  it('three lines, 64 characters and six tenths of the letter size are the stage\'s own numbers', () => {
    expect([CAPTION_LINES, CAPTION_CHARS]).toEqual([STAGE_LINES, STAGE_CHARS])
    const metrics = captionMetrics(1000, false)
    // The widest caption's room for words, on a stage wide enough: what `captionWidest` gives less its padding and stripe.
    expect((captionWidest(100000, metrics) - metrics.padX * 2 - metrics.stripe) / metrics.font).toBeCloseTo(CAPTION_CHARS * CAPTION_LETTER, 9)
  })

  it('a caption is cut exactly where the stage\'s own lines end in "…"', () => {
    const font = 20
    const stage = (text: string): string[] => captionLines(text, CAPTION_CHARS * CAPTION_LETTER * font, (line) => lineWidth(line, font, 'bold'))
    for (const text of [digits(100), digits(181), digits(194), digits(195), digits(200), digits(400), 'MMMM '.repeat(34).trim(), 'a '.repeat(150).trim()]) {
      const lines = stage(text)
      const cut = captionCut(text)
      expect(cut !== null, text.slice(0, 20)).toBe(lines[lines.length - 1].endsWith('…'))
      if (cut) expect(cut.shown).toBe(lines.join(' ').length - 1)
    }
  })

  it('digits and spaces: 181 characters are shown whole, 200 are cut after 193', () => {
    for (const length of [100, 170, 180, 181]) expect(captionCut(digits(length)), String(length)).toBeNull()
    expect(captionCut(digits(200))).toEqual({ of: 200, shown: 193, ends: '0185 0190 019' })
    expect(captionCut(digits(400))?.shown).toBe(193)
  })

  it('the rule is the wrap, not a count: 181 characters whose words wrap to four lines are cut', () => {
    // Words of 33 characters: one fits a line of 64 and two do not (67), so four words need four lines.
    const words = Array.from({ length: 5 }, (_, i) => `${i}${'x'.repeat(32)}`).join(' ')
    expect(words.length).toBeLessThan(181)
    expect(captionCut(words)).not.toBeNull()
  })

  it('170 capitals are cut: wide letters end a line before 64 characters', () => {
    const capitals = 'WWWWW '.repeat(29).trim().slice(0, 170)
    expect(capitals.length).toBe(170)
    const cut = captionCut(capitals)
    expect(cut).not.toBeNull()
    expect(cut?.shown).toBeLessThan(170)
  })

  it('a title has one line: 80 characters are cut, 40 are not', () => {
    expect(titleCut(digits(80))).not.toBeNull()
    expect(titleCut(digits(40))).toBeNull()
  })
})

describe('what setScenario says of a step that will be cut', () => {
  it('one short line a step, for its caption and for its title', () => {
    expect(cutWords(5, step(digits(200)))).toEqual(['Step 5\'s caption will be cut: 200 characters, a picture shows it as far as "…0185 0190 019" (193).'])
    expect(cutWords(2, step('Short.', digits(80)))).toEqual([expect.stringMatching(/^Step 2's title will be cut: 80 characters, a picture shows it as far as "…/)])
    expect(cutWords(1, step('Short.', 'Short'))).toEqual([])
  })

  it('a line for each step the operation wrote, the rule once, then the other steps that are cut too', () => {
    const steps = [100, 170, 400, 180, 200, 181, 400].map((length) => step(digits(length)))
    steps.forEach((one, index) => (one.id = `st${index + 1}`))
    const wrote = new Set(['st5', 'st6'])
    expect(cutWarnings(steps, (one) => wrote.has(one.id))).toEqual([
      'Step 5\'s caption will be cut: 200 characters, a picture shows it as far as "…0185 0190 019" (193).',
      CAPTION_RULE,
      'Also cut: steps 3 and 7.',
    ])
    expect(CAPTION_RULE).toBe('A caption shows on three lines of at most 64 characters, fewer with wide letters, in a narrow picture or presenting; nothing was shortened.')
    expect(CAPTION_LIMIT).toBe('A caption shows on three lines of at most 64 characters (about 180 of ordinary words); a longer one is cut with "…".')
  })

  it('says nothing where no step it wrote is cut, whatever the others are', () => {
    const steps = [step(digits(400)), step('Short.')]
    expect(cutWarnings(steps, (one) => one.say === 'Short.')).toEqual([])
    expect(cutWarnings(steps, () => true)).toHaveLength(2)
  })
})
