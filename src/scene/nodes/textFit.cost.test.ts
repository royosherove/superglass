import { describe, expect, it, vi } from 'vitest'
import { wrapLines } from './labelText'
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
