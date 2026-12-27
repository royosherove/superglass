import { describe, expect, it } from 'vitest'
import { fitScale, layoutText } from './textFit'
import { tableTexts } from './textTable.testkit'

/**
 * The numbers of the layout of a text, pinned: the answers of `layoutText` and of `fitScale` over a table of
 * seeded texts, as sums and as one mark that every answer goes into in its order. A change of the walk that
 * moves any line, width, height, wide word or fit of any text of the table turns this row.
 */

const thousandths = (value: number): number => Math.round(value * 1000)

/** One more number into a mark of 32 bits (FNV-1a over the number as a whole count). */
function marked(mark: number, value: number): number {
  let next = mark
  for (let rest = Math.trunc(value), byte = 0; byte < 6; byte++, rest = Math.floor(rest / 256)) next = Math.imul(next ^ (rest & 255), 16777619)
  return next >>> 0
}

function answers() {
  const sums = { texts: 0, lines: 0, width: 0, height: 0, wideWords: 0, fit: 0, mark: 2166136261 }
  for (const { text, size, room, high, cut, font } of tableTexts()) {
    const block = layoutText(text, size, room, cut, font)
    const fit = fitScale(text, size, room, high, cut, font)
    sums.texts++
    sums.lines += block.lines
    sums.width += thousandths(block.width)
    sums.height += thousandths(block.height)
    sums.wideWords += block.wideWords
    sums.fit += thousandths(fit)
    for (const value of [block.lines, thousandths(block.width), thousandths(block.height), block.wideWords, thousandths(fit)]) sums.mark = marked(sums.mark, value)
  }
  return sums
}

describe('the numbers of the layout of a text', () => {
  it('are what they were over a table of 4,000 seeded texts: the lines, the widths, the heights, the wide words and the fits', () => {
    expect(answers()).toEqual({ texts: 4000, lines: 71881, width: 1638367750, height: 2171154000, wideWords: 42349, fit: 2857160, mark: 981275497 })
  })
})
