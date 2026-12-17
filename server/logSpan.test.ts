import { afterEach, describe, expect, it, vi } from 'vitest'
import { itByTheClock } from '../src/testing/time'
import { LOG_LINES_MOST, LOG_SPAN_MS, logWithinSpan } from './logSpan'
import { logKept } from './testing/logKept'

/*
 * The log within its bound (./logSpan.ts). The rows hand the logger a clock of their own and move it: none waits.
 */

afterEach(() => {
  vi.restoreAllMocks()
})

/** A logger over a clock that the row sets, with the lines it wrote. */
const logger = (): { log: (line: string) => void; lines: string[]; at: (ms: number) => void } => {
  let now = 0
  return { log: logWithinSpan(() => now), lines: logKept(), at: (ms) => void (now = ms) }
}

describe('a line of the log that is asked for again', () => {
  it('is written once within the span, and again when the span is over, with the count of what was left out', () => {
    const { log, lines, at } = logger()
    for (let ask = 0; ask < 13; ask++) log('Diagram file: shut')
    at(LOG_SPAN_MS - 1)
    log('Diagram file: shut')
    expect(lines).toEqual(['Diagram file: shut'])
    at(LOG_SPAN_MS)
    log('Diagram file: shut')
    expect(lines).toEqual(['Diagram file: shut', 'Diagram file: shut (13 lines left out before this one)'])
  })

  it('counts its span from the time it was written, not from the last ask', () => {
    const { log, lines, at } = logger()
    log('a')
    at(LOG_SPAN_MS - 1)
    log('a')
    at(LOG_SPAN_MS + 1)
    log('a')
    at(2 * LOG_SPAN_MS)
    log('a')
    expect(lines).toEqual(['a', 'a (1 line left out before this one)'])
  })

  it('says the count once, with the next line that is written, whichever line that is', () => {
    const { log, lines } = logger()
    log('a')
    log('a')
    log('a')
    log('b')
    log('c')
    expect(lines).toEqual(['a', 'b (2 lines left out before this one)', 'c'])
  })

  it('writes a count of a thousand and more with its comma', () => {
    const { log, lines } = logger()
    for (let ask = 0; ask < 1235; ask++) log('a')
    log('b')
    expect(lines[1]).toBe('b (1,234 lines left out before this one)')
  })
})

describe('the lines that the log remembers', () => {
  const different = (count: number, from = 0): string[] => Array.from({ length: count }, (_, index) => `line ${from + index}`)

  it('are as many as its bound: one more within the span is left out and counted, however many differ', () => {
    const { log, lines, at } = logger()
    different(LOG_LINES_MOST).forEach(log)
    expect(lines).toHaveLength(LOG_LINES_MOST)
    at(LOG_SPAN_MS - 1)
    different(5000, LOG_LINES_MOST).forEach(log)
    expect(lines).toHaveLength(LOG_LINES_MOST)
    at(LOG_SPAN_MS)
    log('late')
    expect(lines.at(-1)).toBe('late (5,000 lines left out before this one)')
  })

  it('leave when their span is over, the one written longest ago first, and no sooner', () => {
    const { log, lines, at } = logger()
    log('first')
    at(10)
    different(LOG_LINES_MOST - 1).forEach(log)
    at(LOG_SPAN_MS)
    // The span of "first" alone is over: there is room for one line, and "first" may be written again after it.
    log('new')
    log('first')
    log('line 0')
    expect(lines.slice(LOG_LINES_MOST)).toEqual(['new'])
    at(LOG_SPAN_MS + 10)
    log('first')
    expect(lines.slice(LOG_LINES_MOST)).toEqual(['new', 'first (2 lines left out before this one)'])
  })

  it('write no more than the bound within any span, asked for a new line at every step', () => {
    const { log, lines, at } = logger()
    const step = LOG_SPAN_MS / (4 * LOG_LINES_MOST)
    const writtenAt: number[] = []
    for (let ask = 0; ask < 20 * LOG_LINES_MOST; ask++) {
      at(ask * step)
      const before = lines.length
      log(`line ${ask}`)
      if (lines.length > before) writtenAt.push(ask * step)
    }
    const withinASpanOf = (start: number): number => writtenAt.filter((time) => time >= start && time < start + LOG_SPAN_MS).length
    expect(Math.max(...writtenAt.map(withinASpanOf))).toBe(LOG_LINES_MOST)
  })
})

describe('a logger that is handed no clock', () => {
  // By the clock of the process, read and not waited on: three asks that follow one another stand within the span.
  itByTheClock('writes a line once that is asked for three times in a row', () => {
    const lines = logKept()
    const log = logWithinSpan()
    for (let ask = 0; ask < 3; ask++) log('Export: asked in a row')
    expect(lines).toEqual(['Export: asked in a row'])
  })

  it('holds a line back for a minute and remembers a hundred', () => {
    expect([LOG_SPAN_MS, LOG_LINES_MOST]).toEqual([60_000, 100])
  })
})
