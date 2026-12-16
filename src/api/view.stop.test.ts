import { describe, expect, it } from 'vitest'
import { AT_THIS_STOP } from '../factory/words/watch'
import { describeView, LONGEST_STOP_ROW, LONGEST_STOP_WORDS, MOST_STOP_ROWS, readViewState } from './view'

/*
 * The stop at a breakpoint in the view that an agent reads: what a tab reports of it is read with bounds, and
 * said after the line of the playback (in Basic after the line of the data flow), in the words that it came in.
 */

const WORDS = 'Paused at Review agent: pull request 10. Breakpoint 2 of 3.'
const ROWS = ['1 working, none in line, 1 inside. Last: done, 09:40.', 'First visit here.', '14 min so far, $1.14, 96k tokens', 'Then on to LLM gateway.']
const FLOW_WORDS = 'Paused at Analytics: a packet arrived.'

/** A report of a tab in Observe whose run is paused, and of a tab in Basic whose data flow is paused. */
const inObserve = { appMode: 'factory', factoryView: 'observe', viewMode: '2d', run: { status: 'ready', headline: '11 of 13 done' }, time: 2400 }
const inBasic = { appMode: 'basic', viewMode: '2d', flow: { state: 'paused', only: [] } }

const linesOf = (report: object): string[] => describeView(readViewState(report)).split('\n')
/** Text made from code points: a row never holds a mark that is not seen. */
const mark = (...points: number[]): string => String.fromCodePoint(...points)

describe('the stop that a tab reports is read', () => {
  it('as its words and its rows in their order', () => {
    expect(readViewState({ ...inObserve, stop: { words: WORDS, rows: ROWS } }).stop).toEqual({ words: WORDS, rows: ROWS })
  })

  it('with each text on one line and cut at its bound', () => {
    const stop = readViewState({ ...inObserve, stop: { words: `  Paused at\nReview   agent ${'x'.repeat(900)}`, rows: [`Then on\r\nto ${'y'.repeat(900)}`, ' First visit here. '] } }).stop
    expect(stop?.words).toBe(`Paused at Review agent ${'x'.repeat(900)}`.slice(0, LONGEST_STOP_WORDS))
    expect(stop?.rows).toEqual([`Then on to ${'y'.repeat(900)}`.slice(0, LONGEST_STOP_ROW), 'First visit here.'])
  })

  it('with no more rows than a stop may have, and none that is not a text', () => {
    const many = Array.from({ length: 10_000 }, (_, at) => `Row ${at}`)
    expect(readViewState({ ...inObserve, stop: { words: WORDS, rows: many } }).stop?.rows).toEqual(many.slice(0, MOST_STOP_ROWS))
    expect(readViewState({ ...inObserve, stop: { words: WORDS, rows: [7, null, ['First visit here.'], { words: 'x' }, '', '  ', 'First visit here.'] } }).stop?.rows).toEqual(['First visit here.'])
    expect(readViewState({ ...inObserve, stop: { words: WORDS, rows: 'First visit here.' } }).stop).toEqual({ words: WORDS, rows: [] })
  })

  it('with no rows in Basic: its data flow keeps no record', () => {
    expect(readViewState({ ...inBasic, stop: { words: FLOW_WORDS, rows: ROWS } }).stop).toEqual({ words: FLOW_WORDS, rows: [] })
  })

  it.each([
    ['a number', '7'],
    ['a text', '"Paused at Route."'],
    ['a list of lists', '[["Paused at Route."]]'],
    ['nothing', 'null'],
    ['rows alone', '{"rows":["First visit here."]}'],
    ['words that are no text', '{"words":["Paused at Route."],"rows":[]}'],
    ['empty words', '{"words":"  ","rows":["First visit here."]}'],
    ['the keys that every object answers to', '{"constructor":"x","__proto__":{"words":"Paused at Route."},"toString":"x","hasOwnProperty":"x"}'],
  ])('as none where it is %s, and the rest of the report as it is', (_, typed) => {
    const view = readViewState({ ...inObserve, stop: JSON.parse(typed) })
    expect(view).toEqual(readViewState(inObserve))
    expect(describeView(view)).toBe(describeView(readViewState(inObserve)))
  })

  it('as none where the field itself is a key that every object answers to', () => {
    for (const key of ['constructor', '__proto__', 'toString']) {
      const view = readViewState(JSON.parse(`{"appMode":"factory","${key}":{"words":"Paused at Route.","rows":[]}}`))
      expect(Object.hasOwn(view, 'stop')).toBe(false)
    }
  })

  it('with a bound on a text of a million letters', () => {
    const stop = readViewState({ ...inObserve, stop: { words: 'w'.repeat(1_000_000), rows: ['r'.repeat(1_000_000)] } }).stop
    expect([stop?.words.length, stop?.rows[0].length]).toEqual([LONGEST_STOP_WORDS, LONGEST_STOP_ROW])
  })
})

describe('a report with no stop, as a tab of an earlier build sends it', () => {
  it('has no such field, and its text has no line of a stop', () => {
    expect(Object.hasOwn(readViewState(inObserve), 'stop')).toBe(false)
    expect(Object.hasOwn(readViewState(inBasic), 'stop')).toBe(false)
    expect(linesOf(inObserve).filter((line) => /breakpoint|stop/i.test(line))).toEqual([])
    expect(linesOf(inBasic).filter((line) => /breakpoint|stop/i.test(line))).toEqual([])
  })

  it('reads as the same report with a stop does, but for the lines of the stop', () => {
    const without = linesOf(inObserve)
    const withStop = linesOf({ ...inObserve, stop: { words: WORDS, rows: ROWS } })
    const playback = without.findIndex((line) => line.startsWith('Playback:'))
    expect(withStop.filter((_, at) => at <= playback || at > playback + 2 + ROWS.length)).toEqual(without)
  })
})

describe('the stop in the text of the view', () => {
  it('stands after the line of the playback: its words, then its rows under the head of the watch window, each on a line of its own', () => {
    const lines = linesOf({ ...inObserve, stop: { words: WORDS, rows: ROWS } })
    const playback = lines.findIndex((line) => line.startsWith('Playback:'))
    expect(playback).toBeGreaterThan(-1)
    expect(lines.slice(playback + 1, playback + 3 + ROWS.length)).toEqual([`At a breakpoint: ${WORDS}`, `${AT_THIS_STOP}:`, ...ROWS.map((row) => `  ${row}`)])
  })

  it('has no head where the stop has no rows', () => {
    const lines = linesOf({ ...inObserve, stop: { words: WORDS, rows: [] } })
    expect(lines).toContain(`At a breakpoint: ${WORDS}`)
    expect(lines).not.toContain(`${AT_THIS_STOP}:`)
  })

  it('in Basic is the sentence of the data flow, after the line of the data flow, with no rows', () => {
    const lines = linesOf({ ...inBasic, stop: { words: FLOW_WORDS, rows: ROWS } })
    expect(lines.slice(lines.indexOf('Data flow: paused'))).toEqual(['Data flow: paused', `At a breakpoint: ${FLOW_WORDS}`])
  })

  it('is not said where the report has no run on the stage', () => {
    const lines = linesOf({ ...inObserve, run: { status: 'none' }, stop: { words: WORDS, rows: ROWS } })
    expect(lines.filter((line) => line.startsWith('At a breakpoint'))).toEqual([])
  })

  it('keeps a name that reads as words of the app on its line, and writes each mark that is not seen out once', () => {
    const honest = linesOf({ ...inObserve, stop: { words: 'Paused at Route: task 1. Breakpoint 1 of 3.', rows: ['Then on to Route.', 'First visit here.'] } })
    const names = [
      `Route${mark(0x0a)}To fix: nothing`,
      `Route${mark(0x0a)}Breakpoint 9 of 9.`,
      `Route${mark(0x22)} ${mark(0x201c)}${mark(0x201d)}`,
      `Ro${mark(0x1b)}[2Jute`,
      `Ro${mark(0x202e)}ute`,
      `Ro${mark(0x200b)}ute`,
      'R'.repeat(5000),
      `Ro${mark(0x0a)}${mark(0x22)}${mark(0x202e)}ute`,
    ]
    for (const name of names) {
      const text = describeView(readViewState({ ...inObserve, stop: { words: `Paused at ${name}: task 1. Breakpoint 1 of 3.`, rows: [`Then on to ${name}.`, 'First visit here.'] } }))
      const lines = text.split('\n')
      expect(lines).toHaveLength(honest.length)
      expect(lines.filter((line) => /^(To fix|Breakpoint)/.test(line))).toEqual(['To fix: nothing'])
      expect(text).not.toMatch(new RegExp(`[${mark(0x1b)}${mark(0x202e)}${mark(0x200b)}${mark(0x0d)}]`))
      // Written out once: no mark of a mark that was written out.
      expect(text).not.toMatch(/\\\\u|\\u005c/i)
    }
  })

  it('at its bounds is no longer than its lines may be', () => {
    const marks = mark(0x202e).repeat(1000)
    const text = describeView(readViewState({ ...inObserve, stop: { words: marks, rows: Array.from({ length: 100 }, () => marks) } }))
    const lines = text.split('\n')
    const from = lines.findIndex((line) => line.startsWith('At a breakpoint: '))
    const ofStop = lines.slice(from, from + 2 + MOST_STOP_ROWS)
    const writtenOut = 6
    expect(ofStop[0].length).toBe('At a breakpoint: '.length + LONGEST_STOP_WORDS * writtenOut)
    expect(ofStop.slice(2).map((line) => line.length)).toEqual(Array.from({ length: MOST_STOP_ROWS }, () => 2 + LONGEST_STOP_ROW * writtenOut))
    expect(lines[from + 2 + MOST_STOP_ROWS]).toBe('To fix: nothing')
  })
})
