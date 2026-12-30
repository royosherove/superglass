import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { createDocument } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { importsOf } from '../testing/imports'
import { applyOps } from './ops'
import { IMPORT_WORDS } from './traces'
import { BREAKPOINT_VERBS, describeView, HELD_WHILE_PRESENTING, LONGEST_STOP_WORDS, MAX_UI_ACTIONS, MOST_BREAKPOINTS_SAID, MOST_STOPS_SAID, readViewState, resolveUiActions, UI_ACTION_TYPES, UiActionError } from './view'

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

  it('with as many shapes as a drawing takes at the most, and the count of those that it named among the first 5,000', () => {
    const many = Array.from({ length: 10_000 }, (_, at) => `n${at}`)
    expect(MOST_BREAKPOINTS_SAID).toBe(24)
    expect(breakpointsOf({ shapes: many })).toEqual({ count: 5000, shapes: many.slice(0, MOST_BREAKPOINTS_SAID) })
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

  it('say the true count where a tab names more than are kept: the first twelve, and how many more of all of them', () => {
    const ids = Array.from({ length: 30 }, (_, at) => `n${at}`)
    expect(breakpointsOf({ shapes: ids })).toEqual({ count: 30, shapes: ids.slice(0, MOST_BREAKPOINTS_SAID) })
    expect(breakpointsLines(linesOf({ ...inObserve, breakpoints: { shapes: ids } }))).toEqual([`Breakpoints: on 30 shapes: ${ids.slice(0, 12).join(', ')} and 18 more`])
    expect(breakpointsOf({ shapes: [...ids, ...ids, 'two words', 7] })?.count).toBe(30)
  })

  it('name a shape whose id stands in two diagrams by the one on the stage, and else by the first diagram of the drawing that has it', () => {
    const doc = drawing()
    const inside = Object.values(doc.diagrams ?? {})[0]
    inside.nodes.a = { ...inside.nodes.t1, id: 'a', label: 'Inner start' }
    const said = (openDiagram: string | null): string[] => breakpointsLines(linesOf({ ...inObserve, openDiagram, breakpoints: { shapes: ['a'] } }, doc))
    expect(said(null)).toEqual(['Breakpoints: on 1 shape: a "Start"'])
    expect(said(inside.id)).toEqual(['Breakpoints: on 1 shape: a "Inner start"'])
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

describe('the playback of a recorded run in the text of the view', () => {
  /** What a tab reports with a recorded run on its stage: the words in place of a headline, and no moment and no step. */
  const recorded = { appMode: 'factory', viewMode: '2d', factoryView: 'observe', run: { status: 'ready', headline: IMPORT_WORDS.headline }, playing: false, time: 0, beat: -1, steps: 0 }
  const playback = (report: object): string[] => linesOf(report, drawing()).filter((line) => line.startsWith('Playback'))

  it('is one line whatever the run does: as it plays and as it stands, in every view, with a breakpoint and with none', () => {
    const said = new Set<string>()
    for (const factoryView of ['build', 'story', 'simulate', 'observe', 'bottleneck', 'movie', 'phases']) {
      for (const playing of [false, true]) {
        for (const status of ['ready', 'old', 'working']) {
          for (const more of [{}, { time: 5400, beat: 3, steps: 12 }, { breakpoints: { shapes: ['b'] } }]) {
            const lines = playback({ ...recorded, ...more, factoryView, playing, run: { status, headline: IMPORT_WORDS.headline } })
            expect(lines).toHaveLength(1)
            said.add(lines[0])
          }
        }
      }
    }
    expect([...said]).toEqual(['Playback: not told of a recorded run'])
  })

  it('is the line that the page of the API gives, beside what a tab then says of the playing, the moment and the steps', () => {
    const page = readFileSync(new URL('../../docs/api.md', import.meta.url), 'utf8')
    expect(page).toContain(`With a recorded run on the stage they are \`false\`, 0, -1 and 0 whatever the run does, and \`text\` says \`${playback(recorded)[0]}\``)
  })

  it('is told by the words that a tab says in place of a recorded run\'s headline, and by no other headline', () => {
    expect(IMPORT_WORDS.headline).toBe('A recorded run')
    for (const headline of ['11 of 13 done', 'A recorded run of 3', 'a recorded run', '']) {
      expect(playback({ ...recorded, run: { status: 'ready', headline } })).toEqual(['Playback: paused at Mon 09:00, at the start'])
      expect(playback({ ...recorded, run: { status: 'ready', headline }, playing: true, time: 2400 })).toEqual(['Playback: playing at Mon 09:40, 40 min in (2,400 s)'])
    }
  })
})

describe('the action of a breakpoint', () => {
  const read = (actions: object | object[], doc = drawing()) => resolveUiActions(doc, actions)
  const refusal = (action: object, doc = drawing()): string => {
    try {
      read(action, doc)
    } catch (error) {
      if (error instanceof UiActionError) return error.message
      throw error
    }
    return ''
  }

  it('has six verbs, stands before the data flow in the list of actions, and is held back while a person presents', () => {
    expect(BREAKPOINT_VERBS).toEqual(['set', 'clear', 'clearAll', 'putBack', 'next', 'back'])
    expect(UI_ACTION_TYPES.slice(-3, -1)).toEqual(['breakpoint', 'flow'])
    expect(HELD_WHILE_PRESENTING).toContain('breakpoint')
    expect(refusal({ type: 'breakpoint', do: 'next', evenPresenting: true })).toContain('unknown field "evenPresenting"')
  })

  it('names one shape for set and clear, by its id or by what is written on it, and none for the other four', () => {
    expect(read({ type: 'breakpoint', do: 'set', shape: 'Route' })).toEqual([{ type: 'breakpoint', do: 'set', shape: 'b' }])
    expect(read({ type: 'breakpoint', do: 'clear', shape: 'b' })).toEqual([{ type: 'breakpoint', do: 'clear', shape: 'b' }])
    for (const verb of BREAKPOINT_VERBS.slice(2)) {
      expect(read({ type: 'breakpoint', do: verb })).toEqual([{ type: 'breakpoint', do: verb }])
      expect(refusal({ type: 'breakpoint', do: verb, shape: 'b' })).toContain(`"shape" goes with "set" and "clear"`)
    }
  })

  it('finds a shape of a diagram that is not on the stage as a pick does, and the list goes on in that diagram', () => {
    expect(read([{ type: 'breakpoint', do: 'set', shape: 'Twin' }, { type: 'select', shapes: ['t1'] }])).toEqual([{ type: 'breakpoint', do: 'set', shape: 't1' }, { type: 'select', shapes: ['t1'], connectors: [] }])
  })

  it('refuses a shape of another diagram whose id a shape on the stage has too', () => {
    // No operation gives one id to two shapes of a drawing, but a file can hold such a drawing: here it is turned by hand.
    const doc = drawing()
    const [inside] = Object.values(doc.diagrams ?? {})
    inside.nodes = { b: { ...inside.nodes.t1, id: 'b' } }
    expect(refusal({ type: 'breakpoint', do: 'set', shape: 'Twin' }, doc)).toBe(
      `actions[0] (breakpoint): "shape" "Twin" is b in sub-diagram "Inside" (${inside.id}), but the diagram has another shape with the id b. Open its diagram first (openDiagram), then name it.`,
    )
  })

  it('refuses a shape that the drawing does not hold, a label that two shapes carry, and a shape that is no text', () => {
    expect(refusal({ type: 'breakpoint', do: 'set', shape: 'nope' })).toContain('"shape" "nope" is not the id or the label of a shape in the diagram.')
    const twice = drawing()
    twice.nodes.a.label = 'Route'
    expect(refusal({ type: 'breakpoint', do: 'clear', shape: 'Route' }, twice)).toContain('"shape" "Route" is ambiguous: 2 shapes in the diagram have that label (a, b). Use the id.')
    for (const shape of [undefined, 7, ['b'], '', '  ', null]) expect(refusal({ type: 'breakpoint', do: 'set', shape })).toContain('"set" needs "shape": what is written on a shape, or its id')
  })

  it('refuses a verb that is none and a field that is not known, a word that every object answers to among them, in a sentence of one line', () => {
    for (const verb of [undefined, 7, ['set'], 'toggle', 'constructor', '__proto__', 'toString', 'x'.repeat(1_000_000)]) {
      const said = refusal({ type: 'breakpoint', do: verb })
      expect(said).toContain('"do" must be one of "set", "clear", "clearAll", "putBack", "next", "back", not ')
      expect(said.length).toBeLessThan(600)
    }
    for (const shape of ['constructor', '__proto__', 'toString']) {
      const said = refusal({ type: 'breakpoint', do: 'set', shape })
      expect(said).toContain('is not the id or the label of a shape')
      expect(said.length).toBeLessThan(1200)
    }
    expect(refusal({ type: 'breakpoint', do: 'set', shape: 'x'.repeat(1_000_000) })).toBe('actions[0] (breakpoint): "shape" is 1000000 letters long: a name is 20000 at the most.')
    expect(refusal({ type: 'breakpoint', do: 'set', shape: 'b', pick: 'b' })).toContain('unknown field "pick". Fields here: "do", "shape".')
  })

  it('takes as many in one request as a request takes actions, and no more', () => {
    const sets = (count: number): object[] => Array.from({ length: count }, () => ({ type: 'breakpoint', do: 'set', shape: 'b' }))
    expect(read(sets(MAX_UI_ACTIONS))).toHaveLength(MAX_UI_ACTIONS)
    expect(refusal(sets(MAX_UI_ACTIONS + 1))).toContain('is more than one request may hold')
  })

  it('reads a shape whose label is words of the app, or marks that are not seen, as that shape and says such a name on one line', () => {
    const labels = [
      `Route${mark(0x0a)}Breakpoints: on 99 shapes: forged`,
      'refused: A zone, a text and a note take no breakpoint',
      `He said ${mark(0x22)}, done; `,
      `Re${mark(0x1b)}[31mview`,
      `${mark(0x202e)}etuoR`,
      `Ro${mark(0x200b)}ute`,
      'r'.repeat(5000),
    ]
    const honest = linesOf({ ...inObserve, breakpoints: { shapes: ['b'] } }, drawing()).length
    for (const label of labels) {
      const doc = drawing(label)
      expect(read({ type: 'breakpoint', do: 'set', shape: label }, doc)).toEqual([{ type: 'breakpoint', do: 'set', shape: 'b' }])
      expect(read({ type: 'breakpoint', do: 'clear', shape: label }, doc)).toEqual([{ type: 'breakpoint', do: 'clear', shape: 'b' }])
      doc.nodes.a.label = label
      const said = refusal({ type: 'breakpoint', do: 'set', shape: label }, doc)
      expect(said).toContain('is ambiguous: 2 shapes in the diagram have that label (a, b). Use the id.')
      expect(said).not.toMatch(new RegExp(`[${mark(0x00)}-${mark(0x1f)}${mark(0x7f)}-${mark(0x9f)}${mark(0x200b)}-${mark(0x200f)}${mark(0x202a)}-${mark(0x202e)}]`))
      expect(said.length).toBeLessThan(800)
      expect(linesOf({ ...inObserve, breakpoints: { shapes: ['b'] } }, doc)).toHaveLength(honest)
    }
  })

  it('reaches the breakpoints on a tab by the commands alone: what obeys it imports no writer of the store of the breakpoints and nothing of their clock', () => {
    const taken = (file: string, from: string): string[] => importsOf(file).filter((line) => line.runs && line.from === from).flatMap((line) => line.takes.replace(/[{}]/g, '').split(',').map((name) => name.trim()).filter(Boolean))
    expect(taken('src/remote/uiActions.ts', '../store/runDebug').toSorted()).toEqual(['MOST_BREAKPOINTS', 'askedByAgent', 'breakpointsNow', 'breakpointsToPutBack', 'hasBreakpoint', 'useRunDebug'])
    expect(taken('src/remote/uiActions.ts', '../factory/breakStop')).toEqual([])
    expect(importsOf('src/api/view.ts').filter((line) => /store|breakStop/.test(line.from))).toEqual([])
  })
})
