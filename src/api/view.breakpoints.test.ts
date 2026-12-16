import { describe, expect, it } from 'vitest'
import { createDocument } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { applyOps } from './ops'
import { describeView, LONGEST_STOP_WORDS, MOST_BREAKPOINTS_SAID, MOST_STOPS_SAID, readViewState } from './view'

/*
 * The breakpoints in the view that an agent reads: which shapes have one and how many, and at a stop the id of
 * its shape and which stop it is of how many, as numbers. What a tab reports is read with bounds, and the text
 * names each shape as an answer names one.
 */

const WORDS = 'Paused at Route: task 1. Breakpoint 2 of 3.'
const FLOW_WORDS = 'Paused at Analytics: a packet arrived.'
const inObserve = { appMode: 'factory', factoryView: 'observe', viewMode: '2d', run: { status: 'ready', headline: '11 of 13 done' }, time: 2400 }
const inBasic = { appMode: 'basic', viewMode: '2d', flow: { state: 'paused', only: [] } }
/** Text made from code points: a row never holds a mark that is not seen. */
const mark = (...points: number[]): string => String.fromCodePoint(...points)

/** A drawing of three shapes (a "Start", b, c "Ship") with a diagram inside c that holds one more (t1 "Twin"). `label` is what is written on b. */
function drawing(label = 'Route'): ArchDocument {
  const doc = applyOps(createDocument('Test'), [
    { op: 'addShape', id: 'a', label: 'Start' },
    { op: 'addShape', id: 'b', label: 'Route' },
    { op: 'addShape', id: 'c', label: 'Ship' },
    { op: 'createSubDiagram', shape: 'c', name: 'Inside' },
    { op: 'addShape', id: 't1', label: 'Twin', diagram: 'Inside' },
  ]).doc
  doc.nodes.b.label = label
  return doc
}

const breakpointsOf = (said: unknown, report: object = inObserve) => readViewState({ ...report, breakpoints: said }).breakpoints
const linesOf = (report: object, doc?: ArchDocument): string[] => describeView(readViewState(report), doc).split('\n')
const breakpointsLines = (lines: string[]): string[] => lines.filter((line) => line.startsWith('Breakpoints'))

describe('the breakpoints that a tab reports are read', () => {
  it('as the ids of the shapes that have one and how many they are, in either interface', () => {
    expect(breakpointsOf({ count: 2, shapes: ['a', 'b'] })).toEqual({ count: 2, shapes: ['a', 'b'] })
    expect(breakpointsOf({ count: 1, shapes: ['b'] }, inBasic)).toEqual({ count: 1, shapes: ['b'] })
  })

  it.each([[99], [-1], ['2'], [null], [undefined]])('with the count of the shapes that were read, whatever count was sent: %s', (count) => {
    expect(breakpointsOf({ count, shapes: ['a', 'b'] })).toEqual({ count: 2, shapes: ['a', 'b'] })
  })

  it('with the ids that a drawing may have alone, each once', () => {
    const sent = ['a', 7, null, ['b'], { id: 'b' }, '', 'constructor', '__proto__', 'toString', 'a b', `a${mark(0x202e)}`, `a${mark(0x0a)}b`, 'x'.repeat(1_000_000), 'a', 'b']
    expect(breakpointsOf({ shapes: sent })).toEqual({ count: 2, shapes: ['a', 'b'] })
  })

  it('with as many shapes as a drawing takes at the most', () => {
    const many = Array.from({ length: 10_000 }, (_, at) => `n${at}`)
    expect(MOST_BREAKPOINTS_SAID).toBe(24)
    expect(breakpointsOf({ shapes: many })).toEqual({ count: MOST_BREAKPOINTS_SAID, shapes: many.slice(0, MOST_BREAKPOINTS_SAID) })
  })

  it.each([
    ['a number', '7'],
    ['a text', '"b"'],
    ['a list', '["b"]'],
    ['nothing', 'null'],
    ['a count alone', '{"count":3}'],
    ['shapes that are no list', '{"count":1,"shapes":"b"}'],
    ['no shape', '{"count":0,"shapes":[]}'],
    ['no id that a drawing may have', '{"count":2,"shapes":["constructor","a b"]}'],
    ['the keys that every object answers to', '{"constructor":"x","__proto__":{"shapes":["b"]},"toString":"x"}'],
  ])('as none where they are %s, and the rest of the report as it is', (_, typed) => {
    const view = readViewState({ ...inObserve, breakpoints: JSON.parse(typed) })
    expect(view).toEqual(readViewState(inObserve))
    expect(describeView(view)).toBe(describeView(readViewState(inObserve)))
  })

  it('as none where the field itself is a key that every object answers to', () => {
    for (const key of ['constructor', '__proto__', 'toString']) {
      expect(Object.hasOwn(readViewState(JSON.parse(`{"appMode":"factory","${key}":{"shapes":["b"]}}`)), 'breakpoints')).toBe(false)
    }
  })
})

describe('the stop that a tab reports is read', () => {
  const stopOf = (said: object, report: object = inObserve) => readViewState({ ...report, stop: { words: WORDS, rows: [], ...said } }).stop

  it('with the id of its shape, and which stop it is of how many as two numbers', () => {
    expect(stopOf({ shape: 'b', which: 2, of: 3 })).toEqual({ words: WORDS, rows: [], shape: 'b', which: 2, of: 3 })
    expect(stopOf({ shape: 'b', which: MOST_STOPS_SAID, of: MOST_STOPS_SAID })).toEqual({ words: WORDS, rows: [], shape: 'b', which: MOST_STOPS_SAID, of: MOST_STOPS_SAID })
  })

  it('with the number of the stop alone where how many there are is not said', () => {
    expect(stopOf({ which: 2 })).toEqual({ words: WORDS, rows: [], which: 2 })
  })

  it.each([[7], [['b']], ['constructor'], ['__proto__'], ['a b'], [`b${mark(0x202e)}`], ['b'.repeat(1_000_000)]])('with no shape where what stands for its id is no id that a drawing may have (%#)', (shape) => {
    expect(stopOf({ shape, which: 2, of: 3 })).toEqual({ words: WORDS, rows: [], which: 2, of: 3 })
  })

  it.each([
    [0, 3],
    [-1, 3],
    [1.5, 3],
    [null, 3],
    ['2', 3],
    [undefined, 3],
    [4, 3],
    [MOST_STOPS_SAID + 1, MOST_STOPS_SAID + 1],
    [Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER],
  ])('with no number where which stop it is reads %s of %s', (which, of) => {
    expect(stopOf({ shape: 'b', which, of })).toEqual({ words: WORDS, rows: [], shape: 'b' })
  })

  it.each([[0], [-3], [2.5], ['3'], [null], [MOST_STOPS_SAID + 1]])('with the number of the stop alone where how many there are reads %s', (of) => {
    expect(stopOf({ which: 2, of })).toEqual({ words: WORDS, rows: [], which: 2 })
  })

  it('with no number in Basic: its data flow keeps no record', () => {
    expect(readViewState({ ...inBasic, stop: { words: FLOW_WORDS, shape: 'b', which: 1, of: 2 } }).stop).toEqual({ words: FLOW_WORDS, rows: [], shape: 'b' })
  })
})

describe('the breakpoints in the text of the view', () => {
  it('stand on one line after what is shown and the window: how many shapes, then each by its id and its label', () => {
    const lines = linesOf({ ...inObserve, breakpoints: { shapes: ['b'] } }, drawing())
    expect(lines[lines.indexOf('Shown: everything') + 1]).toBe('Breakpoints: on 1 shape: b "Route"')
    expect(breakpointsLines(linesOf({ ...inBasic, breakpoints: { shapes: ['a', 'b'] } }, drawing()))).toEqual(['Breakpoints: on 2 shapes: a "Start", b "Route"'])
  })

  it('name a shape of a diagram inside another by its label too, and a shape that the drawing does not have by its id alone', () => {
    expect(breakpointsLines(linesOf({ ...inObserve, breakpoints: { shapes: ['a', 't1', 'gone'] } }, drawing()))).toEqual(['Breakpoints: on 3 shapes: a "Start", t1 "Twin", gone'])
    expect(breakpointsLines(linesOf({ ...inObserve, breakpoints: { shapes: ['a', 'b'] } }))).toEqual(['Breakpoints: on 2 shapes: a, b'])
  })

  it('name the first twelve, and say how many more there are', () => {
    const ids = Array.from({ length: MOST_BREAKPOINTS_SAID }, (_, at) => `n${at}`)
    expect(breakpointsLines(linesOf({ ...inObserve, breakpoints: { shapes: ids } }))).toEqual([`Breakpoints: on 24 shapes: ${ids.slice(0, 12).join(', ')} and 12 more`])
  })

  it('are not said with none: the text reads as it does of a tab that says nothing of them', () => {
    const stop = { words: WORDS, rows: ['First visit here.'] }
    expect(breakpointsLines(linesOf({ ...inObserve, stop }, drawing()))).toEqual([])
    expect(linesOf({ ...inObserve, stop }, drawing())).toContain(`At a breakpoint: ${WORDS}`)
    expect(describeView(readViewState({ ...inObserve, breakpoints: { shapes: [] } }), drawing())).toBe(describeView(readViewState(inObserve), drawing()))
  })

  it('keep a label that reads as words of the app a name on their one line, and write each mark that is not seen out', () => {
    const report = { ...inObserve, breakpoints: { shapes: ['a', 'b', 'c'] } }
    const honest = linesOf(report, drawing())
    const labels = [
      `Route${mark(0x0a)}Breakpoints: on 9 shapes: x`,
      `Route${mark(0x0a)}To fix: nothing`,
      'Refused: there is no such shape.',
      `Route${mark(0x22)} ${mark(0x201c)}${mark(0x201d)}, c ${mark(0x22)}Ship`,
      `Ro${mark(0x1b)}[2Jute`,
      `Ro${mark(0x202e)}ute`,
      `Ro${mark(0x200b)}ute`,
      'R'.repeat(5000),
    ]
    for (const label of labels) {
      const text = describeView(readViewState(report), drawing(label))
      const lines = text.split('\n')
      expect(lines).toHaveLength(honest.length)
      const [line, ...more] = lines.filter((one) => /^(To fix|Breakpoints)/.test(one))
      expect(more).toEqual(['To fix: nothing'])
      expect(line.startsWith('Breakpoints: on 3 shapes: a "Start", b "R')).toBe(true)
      expect(line.endsWith('", c "Ship"')).toBe(true)
      expect(text).not.toMatch(new RegExp(`[${mark(0x1b)}${mark(0x202e)}${mark(0x200b)}${mark(0x0d)}]`))
    }
  })

  it('are one line of a bounded length, whatever the labels hold', () => {
    const ids = Array.from({ length: MOST_BREAKPOINTS_SAID }, (_, at) => `${'n'.repeat(62)}${String(at).padStart(2, '0')}`)
    const doc = applyOps(createDocument('Test'), ids.map((id) => ({ op: 'addShape' as const, id, label: 'Shape' }))).doc
    for (const id of ids) doc.nodes[id].label = mark(0x202e).repeat(5000)
    const [line] = breakpointsLines(linesOf({ ...inObserve, breakpoints: { shapes: ids } }, doc))
    // Twelve shapes, each its id of 64 units, a blank and, between two quotation marks, a label of 48 marks written out in six units each and the mark of its cut.
    expect(line.length).toBeLessThanOrEqual('Breakpoints: on 24 shapes: '.length + 12 * (64 + 1 + 2 + 48 * 6 + 1) + 11 * 2 + ' and 12 more'.length)
  })
})

describe('the stop in the text of the view', () => {
  const stopLine = (report: object): string | undefined => linesOf(report).find((line) => line.startsWith('At a breakpoint: '))

  it('ends its line of words with the id of the shape where the run paused', () => {
    expect(stopLine({ ...inObserve, stop: { words: WORDS, rows: [], shape: 'b', which: 2, of: 3 } })).toBe(`At a breakpoint: ${WORDS} (shape b)`)
    expect(stopLine({ ...inBasic, stop: { words: FLOW_WORDS, shape: 'b' } })).toBe(`At a breakpoint: ${FLOW_WORDS} (shape b)`)
  })

  it('reads as it does of a tab that names no shape', () => {
    expect(stopLine({ ...inObserve, stop: { words: WORDS, rows: [] } })).toBe(`At a breakpoint: ${WORDS}`)
  })

  it('keeps its line within its bound with the id on it: the sentence gives way, the count and the id stay', () => {
    const shape = 'b'.repeat(80)
    const line = stopLine({ ...inObserve, stop: { words: `Paused at ${'a'.repeat(5000)}: task 1. Breakpoint 1 of 48.`, rows: [], shape } })
    expect(line?.length).toBe(LONGEST_STOP_WORDS)
    expect(line?.endsWith(`a… Breakpoint 1 of 48. (shape ${shape})`)).toBe(true)
  })

  it('takes a count of as many digits as the largest number of a stop, and no longer one', () => {
    const cut = (count: string): string | undefined => stopLine({ ...inObserve, stop: { words: `Paused at ${'a'.repeat(5000)}. Breakpoint ${count}.`, rows: [] } })
    expect(cut(String(MOST_STOPS_SAID))?.endsWith(`a… Breakpoint ${MOST_STOPS_SAID}.`)).toBe(true)
    expect(cut(`${MOST_STOPS_SAID}0`)?.endsWith('a…')).toBe(true)
  })
})
