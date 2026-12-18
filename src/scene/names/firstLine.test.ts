import { describe, expect, it } from 'vitest'
import { NAME_LINES_WHOLE, readableName } from './firstLine'

const labelOf = (lines: number): string => ['Order service', ...Array.from({ length: lines - 1 }, (_, at) => `row ${at + 2}`)].join('\n')

describe('what a label is named by where it is drawn small', () => {
  it('a label of one line is named by itself, whole', () => {
    expect(readableName('Order service')).toEqual({ text: 'Order service', whole: true })
  })

  it('a label of one line that the drawing wraps is one line still: only a typed break counts', () => {
    const long = 'A name of many words that no box of the usual size holds on one line'
    expect(readableName(long)).toEqual({ text: long, whole: true })
  })

  it('a label of two lines is a name that a person broke: it is named whole, by the very text of the label', () => {
    expect(readableName('Deploy to\nstaging')).toEqual({ text: 'Deploy to\nstaging', whole: true })
  })

  it.each([3, 4, 8, 12, 18])('a label of %i lines is named by its first line alone, and says that it holds more', (lines) => {
    expect(readableName(labelOf(lines))).toEqual({ text: 'Order service', whole: false })
  })

  it('a label of one line more than a name says whole is named by its first line', () => {
    expect(readableName(labelOf(NAME_LINES_WHOLE + 1))).toEqual({ text: 'Order service', whole: false })
  })

  it('a label of as many lines as a name says whole keeps them all', () => {
    expect(readableName(labelOf(NAME_LINES_WHOLE))).toEqual({ text: labelOf(NAME_LINES_WHOLE), whole: true })
  })

  it('an empty typed line is a line of the label', () => {
    expect(readableName(`Order service${'\n'.repeat(NAME_LINES_WHOLE + 1)}Takes orders`).text).toBe('Order service')
  })

  it('the first line loses the white space at its end', () => {
    expect(readableName(`Order service \t${'\n'.repeat(NAME_LINES_WHOLE)}more`).text).toBe('Order service')
  })
})
