import { describe, expect, it, vi } from 'vitest'
import { lineWidth } from '../names/nameRules'
import { wordsStayWhole, wrapLines } from './labelText'
import { layoutText, textLines } from './textFit'

/** How often the prediction asked the font for the width of a letter. */
const asked = vi.hoisted(() => ({ widths: 0 }))
vi.mock('./fontMetrics', async (original) => {
  const metrics = await original<typeof import('./fontMetrics')>()
  return {
    ...metrics,
    bundledAdvance: (...args: Parameters<typeof metrics.bundledAdvance>) => {
      asked.widths++
      return metrics.bundledAdvance(...args)
    },
  }
})

const letters = (count: number, code = 0x61) => String.fromCodePoint(code).repeat(count)
const codePoints = (text: string) => Array.from(text).length

/** The widths asked of the font while a name is laid out at the size 36 in a room of 140. */
function widthsAsked(name: string): { asked: number; width: number; lines: number } {
  asked.widths = 0
  const block = layoutText(name, 36, 140, 'regular')
  return { asked: asked.widths, width: block.width, lines: block.lines }
}

describe('what a long word costs to lay out', () => {
  const names = Array.from({ length: 1000 }, (_, index) => `Internationalization${letters(1 + (index % 30))}`)

  it('the prediction asks the width of every letter of 1,000 long words once', () => {
    let all = 0
    let total = 0
    for (const name of names) {
      all += widthsAsked(name).asked
      total += codePoints(name)
    }
    expect(all).toBe(total)
    expect(total).toBe(35_400)
  })

  it('painted text asks its measure once for each of 1,000 long words, not once a letter', () => {
    let measured = 0
    for (const name of names) expect(wrapLines(name, 140, (run) => (measured++, run.length * 20))).toEqual([name])
    expect(measured).toBe(1000)
  })

  it('a made name is laid out in one walk and is never wider than 60 letters of its size', () => {
    // A word of 10,000 letters, one of 61, one of 60 letters of two code points each, and 2,000 words of 60 letters.
    const marked = `${letters(1, 0x65)}${letters(1, 0x301)}`.repeat(60)
    const many = Array.from({ length: 2000 }, () => letters(60)).join(' ')
    const cut = { tenThousand: letters(10_000), sixtyOne: letters(61), marked }
    for (const [name, text] of Object.entries({ ...cut, many })) {
      const laid = widthsAsked(text)
      expect(laid.asked, name).toBe(codePoints(text))
      expect(laid.width, name).toBeLessThanOrEqual(60 * 36)
    }
    for (const [name, text] of Object.entries(cut)) expect(widthsAsked(text).width, name).toBeLessThanOrEqual(140)
    expect(widthsAsked(many).lines).toBe(2000)
  })

  it('the lines of a text are handed out in one walk: 2,000 words of 60 letters as 2,000 lines, the width of every letter asked once', () => {
    const many = Array.from({ length: 2000 }, () => letters(60)).join(' ')
    asked.widths = 0
    const lines = textLines(many, 36, 140, 'regular')
    expect(asked.widths).toBe(codePoints(many))
    expect(lines).toHaveLength(2000)
    expect(new Set(lines)).toEqual(new Set([letters(60)]))
  })
})

/** Lines broken by asking after every word, and after every letter of a word that is cut, whether the line still fits. */
function walkedLines(text: string, maxWidth: number, measure: (run: string) => number): string[] {
  const whole = wordsStayWhole(text)
  return text.split('\n').flatMap((paragraph) => {
    const lines: string[] = []
    let line = ''
    for (const word of paragraph.split(/(?<=[^\S\u00a0]|[-\u2014])/)) {
      if (measure((line + word).trimEnd()) <= maxWidth) {
        line += word
        continue
      }
      if (line.trimEnd() !== '') lines.push(line.trimEnd())
      line = whole ? word : ''
      for (const letter of whole ? '' : word) {
        if (line !== '' && measure((line + letter).trimEnd()) > maxWidth) {
          lines.push(line.trimEnd())
          line = ''
        }
        line += letter
      }
    }
    return [...lines, line.trimEnd()]
  })
}

describe('what a long line costs to break', () => {
  /** What is measured while a text is broken, where every letter is 5 wide. */
  function measuredIn(text: string, maxWidth: number): { asked: string[]; letters: number; lines: string[] } {
    const asked: string[] = []
    const lines = wrapLines(text, maxWidth, (run) => (asked.push(run), run.length * 5))
    return { asked, letters: asked.reduce((sum, run) => sum + run.length, 0), lines }
  }

  it.each([
    ['5,000 words of one letter on one line', 'a '.repeat(5000), 50_000, 1],
    ['one word of 10,000 letters on two lines', letters(10_000), 25_000, 2],
  ])('%s: fewer than 200,000 letters are measured', (_, text, maxWidth, count) => {
    const { letters: measured, lines } = measuredIn(text, maxWidth)
    expect(lines).toHaveLength(count)
    expect(measured).toBeLessThan(200_000)
  })

  it('a line of up to 64 words, or 64 letters of a word that is cut, is measured word by word', () => {
    const words = Array.from({ length: 64 }, (_, at) => String.fromCharCode(0x61 + (at % 26)))
    expect(measuredIn(words.join(' '), 5000).asked).toEqual(words.map((_, at) => words.slice(0, at + 1).join(' ')))
    const long = letters(61)
    expect(measuredIn(long, 300).asked).toEqual([long, ...Array.from({ length: 60 }, (_, at) => letters(at + 2))])
  })

  it('the lines are those of a walk that measures after every word', () => {
    let seed = 11
    const next = (most: number) => {
      seed = (Math.imul(seed, 1103515245) + 12345) >>> 1
      return Math.floor((seed / 2 ** 31) * most)
    }
    const bits = ['a', 'i ', 'oven', 'flour ', ' ', '-', '\n', '\t', '\u00a0', '\u5c0f\u9ea6', '\u00e9', letters(70), 'the ', '\u2014']
    const measure = (run: string) => lineWidth(run, 12, 'regular')
    let long = 0
    for (let made = 0; made < 600; made++) {
      const text = Array.from({ length: next(400) }, () => bits[next(made % 2 ? bits.length : 5)]).join('')
      const width = [0, 40, 300, 1500, 6000][next(5)] + next(30)
      const lines = wrapLines(text, width, measure)
      if (lines.some((line) => line.split(/[\s-]/).length > 64)) long++
      expect(lines, JSON.stringify({ text, width })).toEqual(walkedLines(text, width, measure))
    }
    expect(long).toBeGreaterThan(50)
  })
})
