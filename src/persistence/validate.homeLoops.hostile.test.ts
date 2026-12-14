import { describe, expect, it } from 'vitest'
import { DocumentError, parseDocument, serializeDocument } from '../model/validate'
import { handwritten } from './testing/documents'
import type { Raw } from './testing/documents'

/**
 * Files that say hostile things under `loops`. Each is JSON TEXT, so that a key such as `__proto__` really is in
 * the file, and every mark that is not seen is made from its number. Whatever a file says, the reader answers
 * with a sound drawing, or with a refusal a person can read, and changes nothing else.
 */

const mark = (code: number) => String.fromCodePoint(code)
const text = JSON.stringify
const COLOUR = '#41e0ff'
const LONG = 100_000
const loop = (home: unknown, end: unknown, color: unknown = COLOUR, more: Raw = {}): Raw => ({ home, end, color, ...more })
const shape = (label: string, more: Raw = {}): Raw => ({ layerId: 'l_1', kind: 'box', label, position: { x: 0, z: 0 }, ...more })
const SHAPES = Object.fromEntries(Array.from({ length: 9 }, (_, at) => [`s${at}`, shape(`S${at}`)]))

/** The text of a file with nine shapes, s0 to s8, and this text under `loops`; `more` is text written after it. */
function file(loops: string | null, more = ''): string {
  const base = text(handwritten({ nodes: SHAPES }))
  return `${base.slice(0, -1)}${loops === null ? '' : `,"loops":${loops}`}${more}}`
}

/** A diagram inside a shape with two shapes, p and q; p opens `child`. */
const inner = (id: string, child: string | null, loops: unknown): Raw => ({
  id,
  name: id,
  layers: handwritten().layers,
  groundLayerId: 'l_1',
  nodes: { p: shape('P', child ? { diagramId: child } : {}), q: shape('Q') },
  edges: {},
  views: [],
  loops,
})
/** The file whose shape s0 opens the diagram g1. */
const opening = (written: string) => written.replace('"s0":{', '"s0":{"diagramId":"g1",')
const PROTOTYPE_SHAPES = ['toString', 'constructor', '__proto__'].map((id) => `"${id}":${text(shape(id))},`).join('')
const DEEP = {
  g1: inner('g1', 'g2', { h1: loop('p', 'q') }),
  g2: inner('g2', 'g3', { h1: loop('q', 'p'), bad: loop('p', 'p') }),
  g3: inner('g3', null, { h1: loop('p', 'q'), h2: loop('s0', 's1'), 'x\n': loop('q', 'p') }),
}

/** The file with a zone `zz` on its layer and, on a second layer `l_2`, a shape `up`. */
const withZoneAndLayer = (written: string) =>
  written
    .replace('"nodes":{', `"nodes":{"zz":${text(shape('Z', { kind: 'zone' }))},"up":${text(shape('Up', { layerId: 'l_2' }))},`)
    .replace('"layers":[', `"layers":[${text({ id: 'l_2', name: 'Layer 2', visible: true, locked: false, color: '#5b8cff' })},`)
/** A loop from s0 to s1 that says this beside its colour. */
const passing = (more: Raw): Raw => loop('s0', 's1', COLOUR, more)
/** As many loops as a diagram keeps among 46 shapes, each with twelve written entries of which some may not stand. */
const MANY_SHAPES = Array.from({ length: 37 }, (_, at) => `"s${at + 9}":${text(shape(`S${at + 9}`))},`).join('')
const MANY_IDS = Array.from({ length: 46 }, (_, at) => `s${at}`)
const MANY_LOOPS = Object.fromEntries(
  MANY_IDS.flatMap((home) => MANY_IDS.filter((end) => end !== home).map((end) => loop(home, end, COLOUR, { out: ['s0', 's1', 's2', 's3', 's4', 's5'], back: ['s6', 's7', 'gone', 's0', 7, 's8'] })))
    .slice(0, 2_000)
    .map((one, at) => [`h${at}`, one]),
)

const COLOURS: unknown[] = [
  12, { r: 1 }, ['#fff'], null, true, 'c'.repeat(LONG), 'url(javascript:alert(1))', 'expression(alert(1))', 'red', '#fff', '#FFF', '#ffffff80', '#ffff',
  '#fff\n', '#fff\n</style><script>', '\n#abcdef', ' #ABCDEF ', 'auto', `#abcdef${mark(0x202e)}`, `#abcdef${mark(0xfeff)}`, `#abcdef${mark(0x2028)}`,
  `${mark(0xa0)}#abcdef`, 'rgb(1,2,3)', '#gggggg', '', `#${mark(0xff11).repeat(6)}`, `a${mark(0x1b)}[31m${mark(0x9b)}b\nc`,
]
const VERSIONS = ['0', '"1"', '1.0', 'null', '-1', '0.5', '"x"']
const NEWER = ['2', '999']

const FILES: Array<[name: string, written: string]> = [
  // `loops` as other things.
  ['no loops in a list', file('[]')],
  ['a list of one loop', file(text([{ id: 'h1', ...loop('s0', 's1') }]))],
  ['a list of loops with no id among things that are no loop', file(text([loop('s0', 's1'), loop('s1', 's0'), null, 5, 'x', [loop('s0', 's2')]]))],
  ['a text', file(text('a text'))],
  ['a long text with a line break and a mark that turns the direction', file(text(`${'a'.repeat(20)}\n${mark(0x202e)}${'b'.repeat(LONG)}`))],
  ['a number', file('7')],
  ['a number past every number', file('1e999')],
  ['nothing', file('null')],
  ['true', file('true')],
  ['an empty object', file('{}')],
  ['lists 10,000 deep', file('['.repeat(10_000) + ']'.repeat(10_000))],
  ['objects 10,000 deep', file(`${'{"a":'.repeat(10_000)}1${'}'.repeat(10_000)}`)],
  // A loop as other things.
  ['loops that are nothing, a list, a text, a number and true', file(`{"h1":null,"h2":[],"h3":"s0","h4":5,"h5":true,"h6":${text(loop('s0', 's1'))}}`)],
  ['a loop that is an empty object', file('{"h1":{}}')],
  ['a loop that is a list holding a loop', file(text({ h1: [loop('s0', 's1')] }))],
  // The names every object has.
  ['ids that every object has as a key', file(`{${['__proto__', 'constructor', 'prototype', 'toString', 'hasOwnProperty', 'valueOf', '__defineGetter__'].map((id, at) => `"${id}":${text(loop(`s${at}`, `s${at + 1}`))}`).join(',')}}`)],
  ['such ids inside a list', file(text(['__proto__', 'constructor', 'toString'].map((id, at) => ({ id, ...loop(`s${at}`, `s${at + 1}`) }))))],
  ['a home or an end that every object has as a key', file(text({ h1: loop('__proto__', 's1'), h2: loop('s0', 'constructor'), h3: loop('toString', 'hasOwnProperty'), h4: loop('hasOwnProperty', 's0'), h5: loop('s0', '__proto__') }))],
  ['a loop with the fields __proto__ and constructor', file(`{"h1":{"home":"s0","end":"s1","color":"${COLOUR}","__proto__":{"polluted":1,"home":"s2"},"constructor":{"prototype":{"polluted":1}},"extra":1}}`)],
  ['a loop whose home comes only through __proto__', file(`{"h1":{"__proto__":${text(loop('s0', 's1'))}}}`)],
  ['loops whose only key is __proto__', file(`{"__proto__":{"h9":${text(loop('s0', 's1'))}}}`)],
  ['shapes named toString, constructor and __proto__, and loops that name them', file(text({ h1: loop('toString', 's1'), h2: loop('s1', 'constructor'), h3: loop('__proto__', 's1') })).replace('"nodes":{', `"nodes":{${PROTOTYPE_SHAPES}`)],
  // Ids.
  ['an id of 100,000 letters', file(text({ ['x'.repeat(LONG)]: loop('s0', 's1') }))],
  ['an id of 81 letters', file(text({ ['x'.repeat(81)]: loop('s0', 's1') }))],
  ['an id of 80 letters', file(text({ ['x'.repeat(80)]: loop('s0', 's1') }))],
  ['an id with a line break', file(text({ 'h\n1': loop('s0', 's1') }))],
  ['an id with a carriage return, a line break and an escape', file(text({ [`h\r\n${mark(0x1b)}[31mRED`]: loop('s0', 's1') }))],
  ['an id with a bell and a zero', file(text({ [`h${mark(7)}${mark(0)}1`]: loop('s0', 's1') }))],
  ['an id with the one-letter escape of a terminal and a next line', file(text({ [`h${mark(0x9b)}31m${mark(0x85)}x`]: loop('s0', 's1') }))],
  ['an id with marks that turn the direction', file(text({ [`h${mark(0x202e)}dab${mark(0x2066)}x`]: loop('s0', 's1') }))],
  ['an id with a line separator and a byte-order mark', file(text({ [`h${mark(0x2028)}x${mark(0xfeff)}`]: loop('s0', 's1') }))],
  ['an id with half of a pair of surrogates', file(`{"h\\ud800x":${text(loop('s0', 's1'))}}`)],
  ['an id with a tag, a quote and backticks', file(text({ '"><script>alert(1)</script>`$(id)`': loop('s0', 's1') }))],
  ['an empty id, one with a star, one with a blank', file(text({ '': loop('s0', 's1'), 'h*': loop('s1', 's0'), 'h 1': loop('s0', 's2') }))],
  ['ids that differ from their keys', file(text({ h1: { id: 'h2', ...loop('s0', 's1') }, h2: { id: 'h1', ...loop('s1', 's0') } }))],
  ['an id inside that differs and is hostile', file(text({ h1: { id: `z\n${mark(0x202e)}${'q'.repeat(LONG)}`, ...loop('s0', 's1') } }))],
  ['an id inside that is a number, an object, nothing', file(text({ h1: { id: 5, ...loop('s0', 's1') }, h2: { id: { a: 1 }, ...loop('s1', 's0') }, h3: { id: null, ...loop('s0', 's2') } }))],
  ['a list with two loops of one id', file(text([{ id: 'h1', ...loop('s0', 's1') }, { id: 'h1', ...loop('s1', 's0') }]))],
  ['one key twice in the text', file(`{"h1":${text(loop('s0', 's1'))},"h1":${text(loop('s1', 's0'))}}`)],
  ['a loop with the id of a shape, and one with an id that a made-up id would take', file(text({ s0: loop('s0', 's1'), 'h 1': loop('s1', 's0'), h_1: loop('s0', 's2') }))],
  // Home and end.
  ['a home or an end that is a number', file(text({ h1: loop(0, 's1'), h2: loop('s0', 1.5), h3: loop('PAST', 's1') })).replace('"PAST"', '1e999')],
  ['a home that is an object, a list, nothing, true, or not there', file(text({ h1: loop({ id: 's0' }, 's1'), h2: loop(['s0'], 's1'), h3: loop(null, 's1'), h4: loop(true, 's1'), h5: { end: 's1', color: COLOUR }, h6: { home: 's0', color: COLOUR }, h7: { color: COLOUR } }))],
  ['a home and an end with hostile text', file(text({ h1: loop(`s\n${mark(0x202e)}${'x'.repeat(LONG)}`, 's1'), h2: loop('s0', `${mark(0x1b)}[2J`) }))],
  ['a loop from a shape to itself', file(text({ h1: loop('s0', 's0') }))],
  ['two loops of one pair, and the pair turned round', file(text({ h1: loop('s0', 's1'), h2: loop('s0', 's1', '#3ddc97'), h3: loop('s1', 's0'), h4: loop('s1', 's0') }))],
  ['a pair taken by a loop with a hostile id', file(text({ [`a\n${mark(0x202e)}`]: loop('s0', 's1'), h2: loop('s0', 's1') }))],
  ['loops that name shapes of another diagram, both ways', opening(file(text({ h1: loop('s0', 'p'), h2: loop('p', 'q'), h3: loop('s0', 's1') }), `,"diagrams":${text({ g1: inner('g1', null, { h1: loop('p', 'q'), h2: loop('s0', 's1'), h3: loop('p', 's0') }) })}`))],
  // Colours.
  ...COLOURS.map((color, at): [string, string] => [`colour ${at + 1} that is none, or one with something around it`, file(text({ h1: loop('s0', 's1', color) }))]),
  ['no colour', file(text({ h1: { home: 's0', end: 's1' } }))],
  ['seven loops at one home whose colours are none', file(text(Object.fromEntries(Array.from({ length: 7 }, (_, at) => [`h${at}`, loop('s0', `s${at + 1}`, 'bad')]))))],
  // Fields nobody knows, depth, versions.
  ['fields that a loop does not have', file(text({ h1: loop('s0', 's1', COLOUR, { label: 'x', width: 3, logic: 'while', style: { color: 'red' }, flow: true }), h2: loop('s1', 's0', COLOUR, { label: 'y' }) }))],
  ['a field with a hostile name', file(text({ h1: loop('s0', 's1', COLOUR, { [`f\n${mark(0x202e)}${'z'.repeat(LONG)}`]: 1 }) }))],
  ['loops three diagrams deep, with faults', opening(file(text({ h1: loop('s0', 's1') }), `,"diagrams":${text(DEEP)}`))],
  ['loops of a diagram inside that are a text', file(null, `,"diagrams":${text({ g1: inner('g1', null, 'nope') })}`)],
  ...[...VERSIONS, ...NEWER].map((version): [string, string] => [`loops beside the version ${version}`, file(text({ h1: loop('s0', 's1') })).replace('"version":1', `"version":${version}`)]),
  ['loops with no version', file(text({ h1: loop('s0', 's1') })).replace('"version":1,', '')],
  ['the key twice', file(text({ h1: loop('s0', 's1') }), `,"loops":${text({ h2: loop('s1', 's0') })}`)],
  ['keys that are nearly the key', file(text({ h1: loop('s0', 's1') }), ',"Loops":{},"LOOPS":1,"loops ":[]')],
  // The shapes a loop passes on its two trips: `out` and `back`.
  ['a list of a million shapes', file(`{"h1":{"home":"s0","end":"s1","color":"${COLOUR}","out":[${'"s2",'.repeat(999_999)}"s3"],"back":["s4"]}}`)],
  ['an object with the keys 0 and length where a list stands', file(text({ h1: passing({ out: { 0: 's2', length: 1_000_000 }, back: { length: 4_000_000_000 } }) }))],
  ['lists that are a text, a number, nothing, true and an object', file(text({ h1: passing({ out: 's2', back: 7 }), h2: loop('s1', 's0', COLOUR, { out: null, back: true }), h3: loop('s0', 's2', COLOUR, { out: {}, back: 'PAST' }) })).replace('"PAST"', '1e999')],
  ['a list inside a list, and lists 10,000 deep', file(`{"h1":{"home":"s0","end":"s1","color":"${COLOUR}","out":[["s2"],"s3"],"back":${'['.repeat(10_000)}${']'.repeat(10_000)}}}`)],
  ['entries that are an object, a number, nothing, true and a list', file(text({ h1: passing({ out: [{ id: 's2' }, 2, null, true, ['s3'], 's4'], back: [1.5, {}, 's5'] }) }))],
  ['an entry of 100,000 letters, and entries with marks that are not seen', file(text({ h1: passing({ out: ['x'.repeat(LONG), `s2${mark(0x202e)}`, `${mark(0xfeff)}s3`, `s\n${mark(0x1b)}[31m`], back: [`s4${mark(0x200b)}`, 's5'] }) }))],
  ['entries that every object has as a key', file(text({ h1: passing({ out: ['__proto__', 'constructor', 'toString'], back: ['hasOwnProperty', 'valueOf', 'prototype'] }) }))],
  ['such entries where shapes have those ids', file(text({ h1: passing({ out: ['toString', 'constructor', '__proto__'], back: ['hasOwnProperty'] }) })).replace('"nodes":{', `"nodes":{${PROTOTYPE_SHAPES}`)],
  ['a shape twice in one list and in both, the home and the end', file(text({ h1: passing({ out: ['s2', 's2', 's3', 's0', 's1'], back: ['s3', 's2', 's1', 's0', 's4'] }) }))],
  ['a zone and a shape of another layer in a list', withZoneAndLayer(file(text({ h1: passing({ out: ['zz', 's2', 'up'], back: ['up', 'zz'] }) })))],
  ['a home on another layer than every entry, and a zone as a home', withZoneAndLayer(file(text({ h1: loop('up', 's1', COLOUR, { out: ['s2'], back: ['s3'] }), h2: loop('zz', 's1', COLOUR, { out: ['s2', 'zz'] }) })))],
  ['entries that name shapes of another diagram, both ways', opening(file(text({ h1: passing({ out: ['p', 's2'], back: ['q'] }) }), `,"diagrams":${text({ g1: inner('g1', null, { h1: loop('p', 'q', COLOUR, { out: ['s0', 's1'], back: ['p', 'q', 's2'] }) }) })}`))],
  ['an entry that names a shape whose id the reader changed, and one that names the id it was given', file(text({ h1: passing({ out: ['s 9', 's_9'], back: ['s*', 's 9'] }) })).replace('"nodes":{', `"nodes":{"s 9":${text(shape('Nine'))},"s*":${text(shape('Star'))},`)],
  ['seven in one list and five in the other', file(text({ h1: passing({ out: ['s2', 's3', 's4', 's5', 's6', 's7', 's8'], back: ['s8', 's7', 's6', 's5', 's4'] }) }))],
  ['as many loops as a diagram keeps, each with twelve written entries', file(text(MANY_LOOPS)).replace('"nodes":{', `"nodes":{${MANY_SHAPES}`)],
  ['the two lists on loops that are removed', file(text({ h1: loop('s0', 's0', COLOUR, { out: 7, back: ['gone'] }), h2: loop('gone', 's1', COLOUR, { out: ['s2'], back: [null] }), h3: passing({ out: ['s2'] }), h4: passing({ out: ['s3'], back: 'x' }) }))],
  ['the lists in a list of loops with no id', file(text([passing({ out: ['s2', 'gone'] }), null, loop('s1', 's0', COLOUR, { back: ['s2', 's2'] })]))],
  ['keys that are nearly the two keys', file(text({ h1: passing({ Out: ['s2'], OUT: ['s3'], 'out ': ['s4'], [`back${mark(0x200b)}`]: ['s5'], Back: 1, outs: [], members: ['s6'] }) }))],
  ['each of the two keys twice in the text', file(`{"h1":{"home":"s0","end":"s1","color":"${COLOUR}","out":["s2"],"out":["s3","gone"],"back":["s4"],"back":"x"}}`)],
  ['the two keys only through __proto__', file(`{"h1":{"home":"s0","end":"s1","color":"${COLOUR}","__proto__":{"out":["s2"],"back":["s3"]}}}`)],
]

/** What no sentence about a file carries on, by its numbers: controls, the separators that break a line, a zero-width space, a byte-order mark and the marks that turn the direction of text. */
const UNSEEN_RANGES = [[0x00, 0x1f], [0x7f, 0x9f], [0x61c, 0x61c], [0x200b, 0x200b], [0x200e, 0x200f], [0x2028, 0x202e], [0x2066, 0x2069], [0xfeff, 0xfeff]]
const UNSEEN = new RegExp(`[${UNSEEN_RANGES.map(([from, to]) => `\\u{${from.toString(16)}}-\\u{${to.toString(16)}}`).join('')}]`, 'u')
const namesOf = (prototype: object) => Object.getOwnPropertyNames(prototype).sort()
const OBJECT_HAD = namesOf(Object.prototype)
const LIST_HAD = namesOf(Array.prototype)

describe('hostile loops in a file', () => {
  it('are 112 files', () => {
    expect(FILES).toHaveLength(112)
    expect(new Set(FILES.map(([name]) => name)).size).toBe(112)
  })

  it.each(FILES)('%s: a sound drawing or a refusal, and nothing else changes', (name, written) => {
    if (NEWER.some((version) => name.endsWith(` ${version}`))) {
      expect(() => parseDocument(written)).toThrow(DocumentError)
      return
    }
    const { doc, warnings } = parseDocument(written)
    for (const warning of warnings) {
      expect(warning.length).toBeLessThan(400)
      expect(warning).not.toMatch(UNSEEN)
    }
    for (const diagram of [doc, ...Object.values(doc.diagrams ?? {})]) {
      if (diagram.loops !== undefined) expect(Object.getPrototypeOf(diagram.loops)).toBe(Object.prototype)
      for (const kept of Object.values(diagram.loops ?? {})) {
        expect(Object.getPrototypeOf(kept)).toBe(Object.prototype)
        expect(['id', 'home', 'end', 'color'].filter((key) => !Object.hasOwn(kept, key))).toEqual([])
        // Whatever else it holds is a property that this build does not know, kept as written: a plain name with true or false, a number or a text.
        for (const [key, value] of Object.entries(kept).filter(([key]) => !['id', 'home', 'end', 'color', 'out', 'back'].includes(key))) {
          expect(key).toMatch(/^[A-Za-z][A-Za-z0-9]*$/)
          expect(['boolean', 'number', 'string']).toContain(typeof value)
        }
        expect(kept.color).toMatch(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i)
        expect([kept.home, kept.end].every((id) => Object.hasOwn(diagram.nodes, id))).toBe(true)
        // The shapes it passes: lists that are lists and never empty; six shapes at the most, each once, each a
        // shape of the diagram that is no zone and neither the home nor the end.
        const lists = [kept.out, kept.back].filter((list) => list !== undefined)
        for (const list of lists) {
          expect(Object.getPrototypeOf(list)).toBe(Array.prototype)
          expect(list.length).toBeGreaterThan(0)
        }
        const passed = lists.flat()
        expect(passed.length).toBeLessThanOrEqual(6)
        expect(new Set(passed).size).toBe(passed.length)
        const fits = (id: unknown) => typeof id === 'string' && Object.hasOwn(diagram.nodes, id) && id !== kept.home && id !== kept.end && diagram.nodes[id].kind !== 'zone'
        expect(passed.filter((id) => !fits(id))).toEqual([])
      }
    }
    // What was repaired stays repaired: the file written from it reads with nothing to say and writes the same.
    const saved = serializeDocument(doc)
    const again = parseDocument(saved)
    expect(again.warnings).toEqual([])
    expect(serializeDocument(again.doc)).toBe(saved)
    expect(namesOf(Object.prototype)).toEqual(OBJECT_HAD)
    expect(namesOf(Array.prototype)).toEqual(LIST_HAD)
    const any: Raw = {}
    expect([any.home, any.end, any.color, any.polluted]).toEqual([undefined, undefined, undefined, undefined])
  })
})
