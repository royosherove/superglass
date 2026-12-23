import { describe, expect, it } from 'vitest'
import { FIXTURE_INSIDE, FIXTURE_PHASES, phasesFixture } from '../model/phasesFixture'
import type { ArchDocument, LaterShape } from '../model/types'
import { LIMITS, parseDocument, serializeDocument } from '../model/validate'
import { problems } from './testing/documents'
import type { Raw } from './testing/documents'

/**
 * Files that say hostile things where a shape says its place from a later phase on. Each is JSON TEXT, so that
 * a key such as `__proto__` really is in the file. Whatever a file says, the reader answers with a sound
 * drawing, keeps the shape, never moves it, and changes nothing else.
 */

const text = JSON.stringify
const { pilot: PILOT, scale: SCALE } = FIXTURE_PHASES
const LONG = 'x'.repeat(100_000)
/** Markup, written by the numbers of its marks. */
const MARKUP = `${String.fromCodePoint(0x3c)}img src=x onerror=alert(1)${String.fromCodePoint(0x3e)}`
const SOUTH = { x: 120, z: 360 }
const MOVED: LaterShape = { from: PILOT, position: SOUTH }
const BASE = text(JSON.parse(serializeDocument(phasesFixture())))
/** What is read where no shape says the field. */
const SOUND = parseDocument(BASE).doc

/** The text of the file in which the shape `id` says this text under `later`. */
function file(later: string, id = 'n_build'): string {
  const head = `"${id}":{`
  expect(BASE.split(head)).toHaveLength(2)
  return BASE.replace(head, `${head}"later":${later},`)
}

/** An entry of "Pilot" that writes this text as its place, beside a change of shape or alone. */
const placed = (position: string, concept = true): string => file(`[{"from":"${PILOT}",${concept ? '"concept":"database",' : ''}"position":${position}}]`)

const DATABASE: LaterShape = { from: PILOT, concept: 'database' }
type Kept = LaterShape[] | undefined

/** What a file may write in the place of a place, or of one of its two numbers, that is none. */
const NO_PLACE: Array<[name: string, written: string]> = [
  ['a text', '"here"'],
  ['a number', '7'],
  ['null', 'null'],
  ['true', 'true'],
  ['a list', '[1,2]'],
  ['a list inside a list', '[[1,2]]'],
  ['an object with the keys 0 and length', '{"0":1,"length":2}'],
  ['an object with the key __proto__', '{"__proto__":{"x":1,"z":2}}'],
  ['an object with the keys constructor and toString', '{"constructor":1,"toString":2}'],
  ['an x alone', '{"x":1}'],
  ['a z alone', '{"z":1}'],
  ['an x that is a text of digits', '{"x":"1","z":2}'],
  ['a z that is null', '{"x":1,"z":null}'],
  ['an x that is an object', '{"x":{},"z":2}'],
  ['a z that is a list of one number', '{"x":1,"z":[2]}'],
  ['an x that no file can hold', '{"x":1e999,"z":2}'],
  ['an x one beyond the bound', '{"x":1000001,"z":0}'],
  ['a z one beyond the bound the other way', '{"x":0,"z":-1000001}'],
  ['an x that is a text of 100,000 characters', `{"x":${text(LONG)},"z":2}`],
]

const FILES: Array<[name: string, written: string, kept: Kept]> = [
  ...NO_PLACE.map(([name, written]): [string, string, Kept] => [`a place that is ${name}, beside a change of shape`, placed(written), [DATABASE]]),
  ...NO_PLACE.map(([name, written]): [string, string, Kept] => [`a place that is ${name}, alone`, placed(written, false), undefined]),
  ['a place of minus zero and the bound', placed('{"x":-0,"z":-1000000}', false), [{ from: PILOT, position: { x: 0, z: -1_000_000 } }]],
  ['a place with keys beside its two numbers', placed('{"x":120,"z":360,"y":9,"__proto__":{"x":5}}', false), [MOVED]],
  ['a place on a shape of a diagram inside', file(text([MOVED]), 'n_reviewer_agent_read'), [MOVED]],
  ['a place on the shape that holds a diagram', file(`[{"from":"${SCALE}","position":{"x":120,"z":360}}]`, 'n_reviewer_agent'), [{ from: SCALE, position: SOUTH }]],
  ['a name that is too long, a size that is none and a colour beside a place', file(`[{"from":"${PILOT}","position":{"x":120,"z":360},"label":${text(LONG)},"size":{"width":1e999},"style":{"fill":${text(MARKUP)}}}]`), [MOVED]],
  ['a name that is a list, a size that is none and a colour alone', file(`[{"from":"${PILOT}","label":[${text(MARKUP)}],"size":{"width":"9"},"style":{"fill":"#ff0000"}}]`), undefined],
  ['twelve entries that all say the place where the shape stands', file(text(Array.from({ length: 12 }, () => ({ from: PILOT, position: SOUND.nodes.n_build.position })))), undefined],
]

const namesOf = (prototype: object) => Object.getOwnPropertyNames(prototype).sort()
const OBJECT_HAD = namesOf(Object.prototype)
const LIST_HAD = namesOf(Array.prototype)

const shapesOf = (doc: ArchDocument) => [...Object.values(doc.nodes), ...Object.values(doc.diagrams?.[FIXTURE_INSIDE].nodes ?? {})]

/** The shapes of every diagram of a document that say the field, by their ids. */
function sayLater(doc: ArchDocument): Record<string, LaterShape[]> {
  return Object.fromEntries(shapesOf(doc).filter((shape) => Object.hasOwn(shape, 'later')).map((shape) => [shape.id, shape.later as LaterShape[]]))
}

/** The document with the field taken off every shape: what the rest of it is held against. */
function withoutLater(doc: ArchDocument): ArchDocument {
  const bare = structuredClone(doc)
  for (const shape of shapesOf(bare)) delete shape.later
  return bare
}

function soundAndNothingElse(doc: ArchDocument, warnings: readonly string[]): void {
  for (const warning of warnings) {
    expect(warning.length).toBeLessThan(400)
    expect(warning).not.toContain(MARKUP)
    expect(warning).not.toContain('xxxx')
  }
  expect(warnings.length).toBeLessThanOrEqual(LIMITS.warnings)
  expect(problems(doc)).toEqual([])
  expect(withoutLater(doc)).toEqual(SOUND)
  for (const later of Object.values(sayLater(doc))) {
    expect(Object.getPrototypeOf(later)).toBe(Array.prototype)
    for (const entry of later) {
      expect(Object.getPrototypeOf(entry)).toBe(Object.prototype)
      expect(['from,concept', 'from,position', 'from,concept,position']).toContain(Object.keys(entry).join())
      if (entry.position) expect([Object.getPrototypeOf(entry.position), Object.keys(entry.position).join()]).toEqual([Object.prototype, 'x,z'])
    }
  }
  // What was repaired stays repaired: the file written from it reads with nothing to say and writes the same.
  const saved = serializeDocument(doc)
  expect(saved).not.toContain(MARKUP)
  expect(saved).not.toContain('xxxx')
  const again = parseDocument(saved)
  expect(again.warnings).toEqual([])
  expect(serializeDocument(again.doc)).toBe(saved)
  expect(namesOf(Object.prototype)).toEqual(OBJECT_HAD)
  expect(namesOf(Array.prototype)).toEqual(LIST_HAD)
  const any: Raw = {}
  expect([any.x, any.z, any.position, any.from]).toEqual([undefined, undefined, undefined, undefined])
}

describe('hostile words where a shape says its place from a later phase on', () => {
  it('are 45 files, each with a name of its own', () => {
    expect(FILES).toHaveLength(45)
    expect(new Set(FILES.map(([name]) => name)).size).toBe(45)
  })

  it.each(FILES)('%s: a sound drawing with the shape kept where it stood, and nothing else changes', (_name, written, kept) => {
    const { doc, warnings } = parseDocument(written)
    soundAndNothingElse(doc, warnings)
    expect(Object.values(sayLater(doc))).toEqual(kept === undefined ? [] : [kept])
  })

  it('a key that nobody knows inside a place is said once however many entries hold it, as under a shape’s own place, and the place stands', () => {
    const said = (key: string, noun = 'the position of a shape from a phase on'): string => `Ignored the unknown property "${key}" on ${noun}.`
    const read = parseDocument(file(`[{"from":"${PILOT}","position":{"x":120,"z":360,"y":9}},{"from":"${SCALE}","position":{"x":120,"z":600,"y":7,"lift":5}}]`))
    expect(read.warnings).toEqual([said('y'), said('lift')])
    expect(read.doc.nodes.n_build.later).toEqual([MOVED, { from: SCALE, position: { x: 120, z: 600 } }])
    soundAndNothingElse(read.doc, read.warnings)
    // The same key under the shape's own place is said in the same words but for what it is on.
    const drawing = JSON.parse(BASE) as { nodes: Record<string, Raw> }
    drawing.nodes.n_build = { ...drawing.nodes.n_build, position: { ...(drawing.nodes.n_build.position as Raw), y: 9 }, later: [{ from: PILOT, position: { ...SOUTH, y: 9 } }] }
    expect(parseDocument(text(drawing)).warnings).toEqual([said('y'), said('y', 'the position of a shape')])
  })

  it('ten thousand keys inside a place, a key of markup and "__proto__" are said as every unknown key is: cut, and no more sentences than a reading says', () => {
    const many = text(Object.fromEntries(Array.from({ length: 10_000 }, (_, at) => [`key${at}`, at]))).slice(1)
    const inPlace = parseDocument(file(`[{"from":"${PILOT}","position":{"x":120,"z":360,"__proto__":{"x":5},${text(LONG)}:1,${text(MARKUP)}:2,${many}}]`))
    const inEntry = parseDocument(file(`[{"from":"${PILOT}","position":{"x":120,"z":360},"__proto__":{"x":5},${text(LONG)}:1,${text(MARKUP)}:2,${many}]`))
    expect(inPlace.doc.nodes.n_build.later).toEqual([MOVED])
    expect(inPlace.warnings).toHaveLength(LIMITS.warnings)
    expect(inPlace.warnings[0]).toBe('Ignored the unknown property "__proto__" on the position of a shape from a phase on.')
    // To the letter what the same keys say beside the place, but for what they are on.
    expect(inPlace.warnings.map((sentence) => sentence.replace('the position of a shape from a phase on', 'a change of a shape from a phase on'))).toEqual(inEntry.warnings)
    for (const sentence of inPlace.warnings) expect(sentence.length).toBeLessThan(400)
    const saved = serializeDocument(inPlace.doc)
    expect(parseDocument(saved).warnings).toEqual([])
    expect(saved).not.toContain('key9999')
    expect(namesOf(Object.prototype)).toEqual(OBJECT_HAD)
  })

  it('a place on a zone goes with one sentence, and the zone stays where it stood', () => {
    const drawing = JSON.parse(BASE) as { nodes: Record<string, Raw> }
    drawing.nodes.n_build = { ...drawing.nodes.n_build, kind: 'zone', concept: undefined, later: [MOVED] }
    const { doc, warnings } = parseDocument(text(drawing))
    expect(warnings).toEqual(['Shape "n_build": a zone is the same in every phase; removed its change from a phase on.'])
    expect([doc.nodes.n_build.later, doc.nodes.n_build.position]).toEqual([undefined, SOUND.nodes.n_build.position])
    expect(problems(doc)).toEqual([])
  })

  it('five hundred shapes that each write twelve places in a drawing of twelve phases: a sound drawing, and no more sentences than a reading says', () => {
    const drawing = JSON.parse(BASE) as { phases: Raw[]; nodes: Record<string, Raw> }
    for (let at = 3; at < LIMITS.phases; at++) drawing.phases.push({ id: `p_${at}`, name: `Phase ${at + 1}` })
    const ids = drawing.phases.map((phase) => phase.id)
    // Eleven places that stand, each one step on from the phase before, and one that is no place.
    const later = [...ids.slice(1).map((from, at) => ({ from, position: { x: at * 10, z: 5 } })), { from: ids[1], position: 'nowhere' }]
    for (let at = 0; at < 500; at++) drawing.nodes[`n_many_${at}`] = { ...drawing.nodes.n_build, id: `n_many_${at}`, later }
    const { doc, warnings, repairs } = parseDocument(text(drawing))
    expect(warnings).toHaveLength(LIMITS.warnings)
    expect(repairs).toBe(500)
    expect(problems(doc)).toEqual([])
    expect(Object.values(sayLater(doc)).map((kept) => kept.length)).toEqual(Array.from({ length: 500 }, () => 11))
    const saved = serializeDocument(doc)
    expect(parseDocument(saved).warnings).toEqual([])
  })
})
