import { describe, expect, it } from 'vitest'
import { createDocument } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { applyOps } from './ops'
import { readScript, SCRIPT_BOUNDS, SCRIPT_TAKES, SCRIPT_TICKS_A_SECOND } from './takeScript'
import { MAX_UI_ACTIONS, resolveUiActions, UI_ACTION_TYPES } from './view'

/**
 * The reader of a script of timed view steps: what it refuses, each in one sentence of fixed words, and what it
 * hands on to the page that films. Counts alone: no row reads a clock.
 */

/** A drawing of two shapes. */
const WEIR: ArchDocument = applyOps(createDocument('Weir'), [
  { op: 'addShape', id: 'sluice', kind: 'box', label: 'Sluice' },
  { op: 'addShape', id: 'gauge', kind: 'box', label: 'Gauge' },
]).doc

const ALL = { type: 'showAll' }
const film = (script: unknown, asked: { duration?: unknown; gif?: boolean } = {}): ReturnType<typeof readScript> => readScript(WEIR, script, { gif: false, ...asked })
const step = (at: unknown, actions: unknown = [ALL]): Record<string, unknown> => ({ at, actions })
/** This many steps, a second apart from the start. */
const steps = (count: number, actions: unknown[] = [ALL]): unknown[] => Array.from({ length: count }, (_, second) => step(second % 100, actions)).sort((a, b) => (a.at as number) - (b.at as number))

const A_LIST = 'A script is a list of one step or more: each step holds "at" (seconds from the start) and "actions" (a list of view commands).'
const A_STEP = 'a step holds "at" (seconds from the start) and "actions" (a list of view commands), and nothing else.'
const THE_KINDS = 'a script takes the view commands view, showOnly, showAll, focusLayers, openDiagram and closeDiagram, and no other kind.'
const AT_IS = '"at" is a number of seconds from the start, 0 or more.'
const TOO_LONG = 'The film of a script is 120 seconds at the most, 60 as a gif.'
const DURATION_IS = '"duration" is the length of the film in seconds: a number above 0.'

/** A text that a stranger could send to be obeyed, made from its code points: a line break, a mark of markup and a quotation mark. */
const HOSTILE = String.fromCodePoint(0x67, 0x61, 0x74, 0x65, 0x0a, 0x3c, 0x62, 0x3e, 0x22)

describe('a script that reads well', () => {
  it('is handed on as ticks and steps: thirtieths of a second, the actions as the reader of view commands resolves them', () => {
    const shown = [{ type: 'showOnly', shapes: ['Sluice'] }]
    const read = film([step(0, shown), step(0.5), step(2, [{ type: 'view', mode: '2d' }, ALL])])
    expect(read).toEqual({
      ticks: 90,
      steps: [
        { tick: 0, actions: resolveUiActions(WEIR, shown) },
        { tick: 15, actions: [ALL] },
        { tick: 60, actions: resolveUiActions(WEIR, [{ type: 'view', mode: '2d' }, ALL]) },
      ],
    })
    expect(read).toMatchObject({ steps: [{ actions: [{ type: 'showOnly', shapes: ['sluice'] }] }, {}, {}] })
  })

  it('is as long as duration says, else its last step and one second more', () => {
    expect(film([step(0), step(7)])).toMatchObject({ ticks: 8 * 30 })
    expect(film([step(0), step(7)], { duration: 7.5 })).toMatchObject({ ticks: 7.5 * 30, steps: [{ tick: 0 }, { tick: 210 }] })
    expect(film([step(0)], { duration: 0.001 })).toMatchObject({ ticks: 1 })
  })

  it('holds each time to the nearest thirtieth: steps inside one are of one tick, in the order of the list', () => {
    const read = film([step(0.7, [{ type: 'showOnly', shapes: ['gauge'] }]), step(0.71), step(0.72, [{ type: 'showOnly', shapes: ['sluice'] }])])
    expect(read).toMatchObject({ steps: [{ tick: 21, actions: [{ shapes: ['gauge'] }] }, { tick: 21, actions: [ALL] }, { tick: 22, actions: [{ shapes: ['sluice'] }] }] })
  })

  it('reads a time of minus nought as the start: the page is handed a count from 0', () => {
    const read = film([step(-0)])
    expect('steps' in read && Object.is(read.steps[0].tick, 0)).toBe(true)
  })

  it('takes each of the six kinds', () => {
    const four = [{ type: 'view', preset: 'top' }, { type: 'showOnly', shapes: ['gauge'] }, ALL, { type: 'focusLayers', layers: [WEIR.layers[0].id] }]
    expect(film([step(0, four)])).toMatchObject({ steps: [{ actions: four }] })
    const withInside = applyOps(WEIR, [{ op: 'createSubDiagram', shape: 'sluice', name: 'Inside the sluice' }]).doc
    const six = [...four, { type: 'openDiagram', shape: 'sluice' }, { type: 'closeDiagram' }]
    expect(readScript(withInside, [step(0, six)], { gif: false })).toMatchObject({ steps: [{ actions: six }] })
  })

  it('leaves the document that it was handed as it was', () => {
    const before = JSON.stringify(WEIR)
    film([step(0, [{ type: 'showOnly', shapes: ['Sluice'] }]), step(1, [{ type: 'view', phase: null }])])
    film([step(0, [{ type: 'showOnly', shapes: ['nobody'] }])])
    expect(JSON.stringify(WEIR)).toBe(before)
  })

  it('counts a second as the thirty pictures of the shape that the page is handed: 3,600 ticks at the most', () => {
    expect(SCRIPT_TICKS_A_SECOND).toBe(30)
    expect(SCRIPT_BOUNDS).toEqual({ seconds: 120, gifSeconds: 60, steps: 120, actions: 600, bytes: 2 * 1024 * 1024, depth: 8, ids: 250_000, labelReads: 2_000_000, goingsIn: 100 })
    expect(film([step(0)], { duration: 120 })).toMatchObject({ ticks: 3600 })
  })
})

describe('a script is refused whole, in one sentence of fixed words', () => {
  it.each([['an object', { at: 0 }], ['a text', '[]'], ['a number', 7], ['nothing', null], ['an empty list', []]])('where it is no list of steps: %s', (_what, script) => {
    expect(film(script)).toEqual({ refused: A_LIST })
  })

  it('past 120 steps, with the number that it holds; 120 are read', () => {
    expect(film(steps(121))).toEqual({ refused: 'A script holds 120 steps at the most: this one holds 121.' })
    expect(film(steps(120))).toMatchObject({ steps: { length: 120 } })
  })

  it('past 600 view commands in all, with the number that it holds; 600 are read', () => {
    const fifty = Array.from({ length: 50 }, () => ALL)
    expect(film([...steps(12, fifty), step(99)])).toEqual({ refused: 'A script holds 600 view commands at the most: this one holds 601.' })
    expect(film(steps(12, fifty))).toMatchObject({ steps: { length: 12 } })
  })

  it('past 2 MB of text, before a step of it is read', () => {
    const heavy = [step(0, [{ type: 'showOnly', shapes: ['x'.repeat(SCRIPT_BOUNDS.bytes)] }])]
    expect(film(heavy)).toEqual({ refused: 'A script is 2 MB of text at the most.' })
    // Letters of two bytes each: fewer letters than the bound, more bytes.
    expect(film([step(0, [{ type: 'showOnly', shapes: [String.fromCodePoint(0xe9).repeat(SCRIPT_BOUNDS.bytes / 2)] }])])).toEqual({ refused: 'A script is 2 MB of text at the most.' })
  })

  it('past 120 seconds, and past 60 as a gif: by duration and by its last step alike', () => {
    expect(film([step(0)], { duration: 120.1 })).toEqual({ refused: TOO_LONG })
    expect(film([step(0), step(119.5)])).toEqual({ refused: TOO_LONG })
    expect(film([step(0)], { duration: 60.1, gif: true })).toEqual({ refused: TOO_LONG })
    expect(film([step(0), step(59.5)], { gif: true })).toEqual({ refused: TOO_LONG })
    expect(film([step(0)], { duration: 60, gif: true })).toMatchObject({ ticks: 1800 })
    expect(film([step(0), step(1e308)])).toEqual({ refused: TOO_LONG })
  })

  it.each([['a text', '12'], ['nought', 0], ['a negative number', -3], ['no finite number', Number.POSITIVE_INFINITY], ['no number at all', Number.NaN], ['a list', [3]]])('with a duration that is no length: %s', (_what, duration) => {
    expect(film([step(0)], { duration })).toEqual({ refused: DURATION_IS })
  })
})

/** The bytes of the text that a script is sent as. */
const sentAs = (script: unknown): number => new TextEncoder().encode(JSON.stringify(script)).length
const TOO_HEAVY = { refused: 'A script is 2 MB of text at the most.' }
const TOO_DEEP = { refused: 'A script nests lists and objects 8 deep at the most, itself counted: its steps, their view commands, and what a view command holds.' }
/** Refused by the reader of view commands at the first step: the walk let the script through. */
const WALKED_THROUGH = { refused: expect.stringMatching(/^steps\[0\]: actions\[0\]/) }

describe('a script is weighed and its depth is told by one walk that counts as it goes', () => {
  /** A list in a list, this many deep with the script itself, and under which depth each was read: every reading of a list is counted. */
  function nest(deep: number): { script: unknown[]; read: Map<number, number> } {
    const read = new Map<number, number>()
    let script: unknown[] = []
    for (let depth = deep; depth >= 1; depth -= 1) {
      script = new Proxy(depth === deep ? [] : [script], {
        get: (list, key, proxy) => {
          read.set(depth, (read.get(depth) ?? 0) + 1)
          return Reflect.get(list, key, proxy)
        },
      })
    }
    return { script, read }
  }

  it('a list 100,000 deep is refused after eight lists of it were read: nothing of the ninth is', () => {
    const { script, read } = nest(100_000)
    expect(film(script)).toEqual(TOO_DEEP)
    expect([...read.keys()].sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 6, 7, 8])
    // Each of the eight is asked its length, its walker and its one entry: a handful of readings, whatever lies under it.
    expect(Math.max(...read.values())).toBeLessThan(10)
  })

  /** A view command whose rule holds a list in a list, so that the innermost lies this deep in the script. */
  const ruleDeep = (deep: number): unknown[] => {
    let states: unknown = 'open'
    for (let depth = deep; depth > 5; depth -= 1) states = [states]
    return [step(0, [{ type: 'showOnly', where: { state: states } }])]
  }

  it('8 deep is walked through and 9 is refused; the deepest that a view command asks for, 6, is read', () => {
    expect(film(ruleDeep(8))).toEqual(WALKED_THROUGH)
    expect(film(ruleDeep(9))).toEqual(TOO_DEEP)
    const pose = { position: [4, 5, 6], target: [0, 0, 0], projection: 'perspective', zoom: 1 }
    expect(film([step(0, [{ type: 'view', pose }, { type: 'showOnly', where: { kind: ['box'] } }])])).toMatchObject({ steps: [{ actions: [{ pose }, { shapes: ['sluice', 'gauge'] }] }] })
  })

  /** A script of one name of a shape, padded with a letter of so many bytes until its text weighs this much; what is left over is filled with plain letters. */
  const weighing = (bytes: number, letter: string, each: number, more: Record<string, unknown> = {}): unknown[] => {
    const around = (name: string): unknown[] => [step(0.5, [{ type: 'showOnly', shapes: [name], ...more }])]
    const room = bytes - sentAs(around(''))
    const script = around(letter.repeat(Math.floor(room / each)) + 'x'.repeat(room % each))
    expect(sentAs(script)).toBe(bytes)
    return script
  }

  it.each([
    ['a plain letter', 0x78, 1],
    ['the last plain mark', 0x7f, 1],
    ['a letter of two bytes', 0xe9, 2],
    ['a letter of three bytes', 0x20ac, 3],
    ['a pair of four bytes', 0x1f600, 4],
    ['half a pair alone, written by its number', 0xd83d, 6],
    ['the other half alone', 0xde00, 6],
    ['a quotation mark', 0x22, 2],
    ['a backslash', 0x5c, 2],
    ['a line break', 0x0a, 2],
    ['a mark of control, written by its number', 0x01, 6],
  ])('to the byte of the text that it was sent as: 2 MB are walked through and one letter more is refused: %s', (_what, mark, each) => {
    const letter = String.fromCharCode(...(mark > 0xffff ? [0xd800 + ((mark - 0x10000) >> 10), 0xdc00 + ((mark - 0x10000) & 0x3ff)] : [mark]))
    expect(film(weighing(SCRIPT_BOUNDS.bytes, letter, each))).toEqual(WALKED_THROUGH)
    expect(film(weighing(SCRIPT_BOUNDS.bytes + 1, letter, each))).toEqual(TOO_HEAVY)
  })

  it('with its numbers, its yes and no, its nothing and its fields in fields weighed as they were sent', () => {
    const more = { even: true, keepZoom: false, phase: null, zoom: -0.5, far: 1e21, where: { state: ['open', 7], layer: {} }, none: [] }
    expect(film(weighing(SCRIPT_BOUNDS.bytes, 'x', 1, more))).toEqual(WALKED_THROUGH)
    expect(film(weighing(SCRIPT_BOUNDS.bytes + 1, 'x', 1, more))).toEqual(TOO_HEAVY)
  })

  it('a list of more entries than the bound has bytes is refused with no entry of it read', () => {
    let entries = 0
    const many = new Proxy(Array.from({ length: SCRIPT_BOUNDS.bytes }), {
      get: (list, key, proxy) => {
        if (typeof key === 'string' && /^\d+$/.test(key)) entries += 1
        return Reflect.get(list, key, proxy)
      },
    })
    expect(film([step(0, [{ type: 'showOnly', shapes: many }])])).toEqual(TOO_HEAVY)
    expect(entries).toBe(0)
  })

  it('nothing of a script is written again, be it refused for its weight or read: a writer would ask each list and object for toJSON first', () => {
    let asked = 0
    const watched = <T extends object>(held: T): T => Object.defineProperty(held, 'toJSON', { get: () => ((asked += 1), undefined) })
    const script = (name: string): unknown[] => watched([watched(step(0, watched([watched({ type: 'showOnly', shapes: watched([name]) })])))])
    expect(film(script('x'.repeat(SCRIPT_BOUNDS.bytes)))).toEqual(TOO_HEAVY)
    expect(film(script('sluice'))).toMatchObject({ steps: [{ actions: [{ shapes: ['sluice'] }] }] })
    expect(asked).toBe(0)
    JSON.stringify(script('sluice'))
    expect(asked).toBe(5)
  })
})

describe('a step is refused with its number from 0, and the script with it', () => {
  it.each([
    ['a key more', { at: 1, actions: [ALL], [HOSTILE]: 1 }],
    ['no time', { actions: [ALL] }],
    ['no actions', { at: 1 }],
    ['neither', {}],
    ['actions that are no list', { at: 1, actions: ALL }],
    ['a step that is no object', 'showAll'],
    ['a step that is a list', [1, [ALL]]],
  ])('by its form: %s', (_what, second) => {
    expect(film([step(0), second])).toEqual({ refused: `steps[1]: ${A_STEP}` })
  })

  it('with ops: told that batches are not taken yet, in the sentence that lists the kinds', () => {
    const batch = 'steps[2]: a step with "ops" is a batch of operations, and batches are not taken yet: a script takes the view commands view, showOnly, showAll, focusLayers, openDiagram and closeDiagram.'
    expect(film([step(0), step(1), { at: 2, ops: [{ op: 'addShape', kind: 'box' }] }])).toEqual({ refused: batch })
    expect(film([step(0), step(1), { at: 2, actions: [ALL], ops: [] }])).toEqual({ refused: batch })
  })

  it.each([['a text', '1'], ['a negative number', -0.5], ['no finite number', Number.POSITIVE_INFINITY], ['no number at all', Number.NaN], ['nothing', null]])('with a time that is no time: %s', (_what, at) => {
    expect(film([step(0), step(0), step(at)])).toEqual({ refused: `steps[2]: ${AT_IS}` })
  })

  it('with a time that goes back, however little', () => {
    expect(film([step(0), step(2), step(1.999)])).toEqual({ refused: 'steps[2]: "at" is never earlier than the "at" of the step before.' })
    expect(film([step(2), step(2)])).toMatchObject({ steps: [{ tick: 60 }, { tick: 60 }] })
  })

  it('with a time at the last picture of the length that duration says, or past it: a step is seen from the picture after its own; the start is always read', () => {
    const noPicture = { refused: 'steps[1]: "at" is at or past the last picture of the film, whose length "duration" says, and a step is seen from the picture after its own: make the film longer or the step earlier.' }
    expect(noPicture.refused.length).toBeLessThan(200)
    // Three seconds are the pictures 0 to 89.
    for (const at of [89 / 30, 3, 3.1, 1e308]) expect(film([step(0), step(at)], { duration: 3 })).toEqual(noPicture)
    expect(film([step(0), step(88 / 30)], { duration: 3 })).toMatchObject({ ticks: 90, steps: [{ tick: 0 }, { tick: 88 }] })
    // The steps of the start are acted before the first picture, in a film of one picture too.
    expect(film([step(0), step(0)], { duration: 0.001 })).toMatchObject({ ticks: 1, steps: [{ tick: 0 }, { tick: 0 }] })
  })
})

describe('a view command is refused with the number of its step and its own, from 0', () => {
  const REFUSED = UI_ACTION_TYPES.filter((kind) => !SCRIPT_TAKES[kind])

  it('every kind of view command is taken or refused: six are taken, ten are not', () => {
    expect(Object.keys(SCRIPT_TAKES).sort()).toEqual([...UI_ACTION_TYPES].sort())
    expect(Object.keys(SCRIPT_TAKES).filter((kind) => SCRIPT_TAKES[kind as keyof typeof SCRIPT_TAKES])).toEqual(['view', 'showOnly', 'showAll', 'focusLayers', 'openDiagram', 'closeDiagram'])
    expect(REFUSED).toHaveLength(10)
  })

  it.each(REFUSED)('a kind that is not taken, by its name, in the sentence that lists the kinds: %s', (kind) => {
    expect(film([step(0), step(1, [ALL, { type: kind }])])).toEqual({ refused: `steps[1]: actions[1] (${kind}): ${THE_KINDS}` })
  })

  it.each([['a kind of nobody', { type: HOSTILE }], ['a word of every object', { type: '__proto__' }], ['no kind', { shapes: [] }], ['a kind that is no text', { type: 3 }], ['no object', HOSTILE], ['nothing', null]])(
    'what is no kind of view command, with no letter of it: %s',
    (_what, action) => {
      expect(film([step(0, [action])])).toEqual({ refused: `steps[0]: actions[0]: ${THE_KINDS}` })
    },
  )

  it('a shape that is not there: the sentence of the reader of view commands itself, after the number of the step', () => {
    const actions = [ALL, { type: 'showOnly', shapes: ['nobody'] }]
    let says = ''
    try {
      resolveUiActions(WEIR, actions)
    } catch (error) {
      says = (error as Error).message
    }
    expect(says).toMatch(/^actions\[1\] \(showOnly\): /)
    expect(film([step(0), step(1), step(4, actions)])).toEqual({ refused: `steps[2]: ${says}` })
  })

  it('a step of no view command and one of 51 are told what a step holds; 50 are read', () => {
    expect(film([step(0), step(1, [])])).toEqual({ refused: 'steps[1]: a step holds one view command or more, like { "type": "showAll" }.' })
    expect(film([step(0, Array.from({ length: MAX_UI_ACTIONS + 1 }, () => ALL))])).toEqual({ refused: 'steps[0]: a step holds 50 view commands at the most: this one holds 51.' })
    expect(film([step(0, Array.from({ length: MAX_UI_ACTIONS }, () => ALL))])).toMatchObject({ steps: [{ actions: { length: 50 } }] })
  })

  it('a field that a kind does not have: the sentence of the reader of view commands', () => {
    expect(film([step(0, [{ type: 'showAll', shapes: [] }])])).toMatchObject({ refused: expect.stringMatching(/^steps\[0\]: actions\[0\] \(showAll\): unknown field "shapes"/) })
  })

  it('a text of the script is said on one line, cut and with its marks written out, as the reader of view commands names it', () => {
    const read = film([step(0, [{ type: 'showOnly', shapes: [HOSTILE.repeat(400)] }])])
    const refused = 'refused' in read ? read.refused : ''
    expect(refused).toMatch(/^steps\[0\]: actions\[0\] \(showOnly\): /)
    expect(refused).not.toMatch(/\n/)
    expect(refused.length).toBeLessThan(1200)
  })
})

/** A drawing of this many shapes ("Gate 0" on, by the ids g0 on, or by ids of 63 letters) and this many layers ("Reach 1" on, after the layer that a new drawing has). */
function canalOf(shapes: number, { layers = 1, longIds = false } = {}): ArchDocument {
  const { doc } = applyOps(createDocument('Canal'), [{ op: 'addShape', id: 'g0', kind: 'box', label: 'Gate 0' }])
  const id = (n: number): string => (longIds ? `g${n}`.padEnd(63, 'x') : `g${n}`)
  return {
    ...doc,
    nodes: Object.fromEntries(Array.from({ length: shapes }, (_, n) => [id(n), { ...doc.nodes.g0, id: id(n), label: `Gate ${n}` }])),
    layers: Array.from({ length: layers }, (_, n) => (n === 0 ? doc.layers[0] : { ...doc.layers[0], id: `reach${n}`, name: `Reach ${n}` })),
  }
}

const read = (drawing: ArchDocument, script: unknown): ReturnType<typeof readScript> => readScript(drawing, script, { gif: false })
/** Every list of shapes and layers that a script as read hands on, as one count. */
const handedOn = (script: ReturnType<typeof readScript>): number =>
  'refused' in script ? -1 : script.steps.flatMap((one) => one.actions.flatMap((action) => Object.values(action).filter((value) => Array.isArray(value)))).reduce((sum, list) => sum + list.length, 0)
const gates = (count: number, from = 0): string[] => Array.from({ length: count }, (_, n) => `Gate ${from + n}`)

describe('the shapes and layers that a script hands on are counted over all its steps', () => {
  const EVERY_GATE = { type: 'showOnly', where: { kind: 'box' } }
  const fifty = Array.from({ length: 50 }, () => EVERY_GATE)
  const TOO_MANY = (held: number): string => `the view commands of a script show, frame and focus 250000 shapes and layers at the most in all: with this step they come to ${held}.`

  it('past 250000 the step that passes it is refused with the count so far, and no later step is read', () => {
    const canal = canalOf(5000, { longIds: true })
    // Twelve steps of fifty rules that each match 5,000 shapes: 3,000,000 in all. The third names a shape that is not there.
    const script = Array.from({ length: 12 }, (_, second) => step(second, second === 2 ? [{ type: 'showOnly', shapes: ['nobody'] }] : fifty))
    expect(JSON.stringify(script).length).toBeLessThan(30_000)
    expect(read(canal, script)).toEqual({ refused: `steps[1]: ${TOO_MANY(500_000)}` })
  })

  it.each([
    ['the shapes of showOnly', { type: 'showOnly', shapes: ['g7'] }],
    ['the shapes that a view frames', { type: 'view', fit: ['g7'] }],
    ['the layers that a view frames', { type: 'view', layers: ['reach1'] }],
    ['the layers in focus', { type: 'focusLayers', layers: ['reach1'] }],
    ['the layers set aside', { type: 'focusLayers', hide: ['reach1'] }],
    ['the layers brought back', { type: 'focusLayers', show: ['reach1'] }],
  ])('250000 are read and one more is refused: %s', (_what, one) => {
    const canal = canalOf(5000, { layers: 2 })
    expect(handedOn(read(canal, [step(0, fifty)]))).toBe(SCRIPT_BOUNDS.ids)
    expect(read(canal, [step(0, fifty), step(1, [ALL, one])])).toEqual({ refused: `steps[1]: ${TOO_MANY(250_001)}` })
  })
})

describe('the labels that are read to find the names of a script are counted before a step is read', () => {
  const TOO_MANY = (held: number): string => `A script reads 2000000 labels at the most to find what it names (a name that is no id is held against every shape, or every layer): this one reads ${held}. Name shapes and layers by their ids.`

  it('9000 names that are no ids on a drawing of 2000 shapes are refused, and no label is read', () => {
    const canal = canalOf(2000)
    let labelsRead = 0
    for (const node of Object.values(canal.nodes)) {
      const { label } = node
      Object.defineProperty(node, 'label', { get: () => (labelsRead++, label) })
    }
    // Sixty lists of 150 names, each a label in another case.
    const named = (list: number): unknown => ({ type: 'showOnly', shapes: gates(150, list * 30).map((name) => name.toUpperCase()) })
    const script = Array.from({ length: 12 }, (_, second) => step(second, Array.from({ length: 5 }, (_, place) => named(second * 5 + place))))
    expect(read(canal, script)).toEqual({ refused: TOO_MANY(18_000_000) })
    expect(labelsRead).toBe(0)
  })

  it('2000000 are read and one name more is refused; a name that is an id reads none', () => {
    const canal = canalOf(2000)
    const thousand = { type: 'showOnly', shapes: gates(1000) }
    expect(handedOn(read(canal, [step(0, [thousand, { type: 'view', fit: Object.keys(canal.nodes) }])]))).toBe(3000)
    expect(read(canal, [step(0, [thousand]), step(1, [{ type: 'view', fit: ['Gate 7', 'g8'] }])])).toEqual({ refused: TOO_MANY(2_002_000) })
  })

  it('a name of a layer that is no id is counted times the layers, in each of its lists', () => {
    const canal = canalOf(1, { layers: 400 })
    const reaches = Array.from({ length: 2500 }, () => 'Reach 1')
    const twice = [{ type: 'focusLayers', layers: reaches }, { type: 'view', layers: reaches }]
    expect(handedOn(read(canal, [step(0, twice)]))).toBe(2)
    expect(read(canal, [step(0, [...twice, { type: 'focusLayers', hide: ['Reach 2', 'reach3'] }])])).toEqual({ refused: TOO_MANY(2_000_400) })
    expect(read(canal, [step(0, [...twice, { type: 'focusLayers', show: ['Reach 2', 'reach3'] }])])).toEqual({ refused: TOO_MANY(2_000_400) })
  })

  it('a script at the bounds of steps and view commands on a drawing of 2000 shapes is read, under both counts', () => {
    const canal = canalOf(2000, { layers: 3 })
    // Each step: a viewpoint, 400 shapes by their ids, two layers by their names, five shapes by their labels, everything again.
    const script = Array.from({ length: 120 }, (_, second) =>
      step(second * 0.9, [
        { type: 'view', preset: 'iso' },
        { type: 'showOnly', shapes: Array.from({ length: 400 }, (_, n) => `g${second * 10 + n}`) },
        { type: 'focusLayers', layers: ['Reach 1', 'Reach 2'] },
        { type: 'view', fit: gates(5, second * 10) },
        ALL,
      ]),
    )
    const film = read(canal, script)
    expect(film).toMatchObject({ steps: { length: 120 } })
    // Handed on: 120 times 400, 2 and 5. Labels read: 120 times 2 names against 3 layers and 5 against 2,000 shapes.
    expect(handedOn(film)).toBe(48_840)
    expect(120 * (2 * 3 + 5 * 2000)).toBeLessThan(SCRIPT_BOUNDS.labelReads)
  })
})
