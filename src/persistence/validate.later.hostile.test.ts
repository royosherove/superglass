import { describe, expect, it } from 'vitest'
import { FIXTURE_INSIDE, FIXTURE_PHASES, phasesFixture } from '../model/phasesFixture'
import type { ArchDocument, LaterShape } from '../model/types'
import { LIMITS, parseDocument, serializeDocument } from '../model/validate'
import { problems } from './testing/documents'
import type { Raw } from './testing/documents'

/**
 * Files that say hostile things under `later` of a shape. Each is JSON TEXT, so that a key such as `__proto__`
 * really is in the file, and every mark that is not seen is made from its number. Whatever a file says, the
 * reader answers with a sound drawing, keeps the shape, and changes nothing else.
 */

const mark = (code: number) => String.fromCodePoint(code)
const text = JSON.stringify
const { pilot: PILOT, scale: SCALE } = FIXTURE_PHASES
const LONG = 'x'.repeat(100_000)
const DATABASE = { from: PILOT, concept: 'database' }
const BASE = text(JSON.parse(serializeDocument(phasesFixture())))
/** What is read where no shape says the field. */
const SOUND = parseDocument(BASE).doc

/** The text of the file in which the shape `id` says this text under `later`. */
function file(later: string, id = 'n_build'): string {
  const head = `"${id}":{`
  expect(BASE.split(head)).toHaveLength(2)
  return BASE.replace(head, `${head}"later":${later},`)
}

/** Words that a file may write where an id is read: keys that every object has, what is no text, a mark that is not seen, markup. */
const WORDS: Array<[name: string, written: string]> = [
  ['__proto__', text('__proto__')],
  ['constructor', text('constructor')],
  ['toString', text('toString')],
  ['a number', '7'],
  ['an object', '{"id":"p_pilot"}'],
  ['a text with marks that are not seen', text(`${PILOT}${mark(0x202e)}${mark(0x200b)}${mark(0x07)}`)],
  ['a text of markup', text('<img src=x onerror=alert(1)>"\'</script>')],
  ['a text of 100,000 characters', text(LONG)],
]

type Kept = LaterShape[] | undefined
const FILES: Array<[name: string, written: string, kept: Kept]> = [
  ['a text in place of the list', file('"database"'), undefined],
  ['a number in place of the list', file('7'), undefined],
  ['null in place of the list', file('null'), undefined],
  ['true in place of the list', file('true'), undefined],
  ['an object with the keys 0 and length in place of the list', file(`{"0":${text(DATABASE)},"length":1}`), undefined],
  ['a list inside the list', file(`[[${text(DATABASE)}]]`), undefined],
  ['a list of a million entries', file(`[${text(DATABASE)},${Array.from({ length: 1_000_000 }, () => '7').join(',')}]`), [DATABASE]],
  ['a change that is null', file(`[null,${text(DATABASE)}]`), [DATABASE]],
  ['a change that is a number', file(`[1e999,${text(DATABASE)}]`), [DATABASE]],
  ['a change that is a list', file(`[[],${text(DATABASE)}]`), [DATABASE]],
  ['a change that is a text of 100,000 characters', file(`[${text(LONG)},${text(DATABASE)}]`), [DATABASE]],
  ...WORDS.map(([name, written]): [string, string, Kept] => [`the phase of a change as ${name}`, file(`[{"from":${written},"concept":"database"}]`), undefined]),
  ...WORDS.map(([name, written]): [string, string, Kept] => [`the ready-made shape of a change as ${name}`, file(`[{"from":"${PILOT}","concept":${written}}]`), undefined]),
  ...WORDS.map(([name, written]): [string, string, Kept] => [`the outline of a change as ${name}`, file(`[{"from":"${PILOT}","kind":${written}}]`), undefined]),
  ['a change with the fields __proto__ and constructor', file(`[{"from":"${PILOT}","concept":"database","__proto__":{"polluted":1,"kind":"box"},"constructor":{"prototype":{"polluted":1}}}]`), [DATABASE]],
  ['a change whose keys are those that every object has', file(`[{"__proto__":"${PILOT}","toString":"database","hasOwnProperty":"box","valueOf":1}]`), undefined],
  ['a ready-made shape of a copied pack that is away', file(`[{"from":"${PILOT}","concept":"x-acme.widget"}]`), [{ from: PILOT, concept: 'x-acme.widget' }]],
  ['a ready-made shape of AWS', file(`[{"from":"${PILOT}","concept":"aws-res-lambda-lambda-function"}]`), [{ from: PILOT, concept: 'aws-res-lambda-lambda-function' }]],
  ['a ready-made shape of the long list of cloud resources', file(`[{"from":"${PILOT}","concept":"AWS::S3::Bucket"}]`), [{ from: PILOT, concept: 'AWS::S3::Bucket' }]],
  ['a ready-made shape that is drawn as a zone', file(`[{"from":"${PILOT}","concept":"cloud-region"}]`), undefined],
  ['a shape of a diagram inside whose change names a phase', file(`[${text(DATABASE)},{"from":"${SCALE}","kind":"note"}]`, 'n_reviewer_agent_read'), [DATABASE, { from: SCALE, kind: 'note' }]],
  ['the shape that opens a diagram, changed into a text', file(`[{"from":"${SCALE}","kind":"text"}]`, 'n_reviewer_agent'), [{ from: SCALE, kind: 'text' }]],
  ['fifteen changes of which the first twelve cannot stand', file(text([...Array.from({ length: 12 }, (_, at) => ({ from: `p_${at}`, kind: 'box' })), DATABASE, DATABASE, DATABASE])), undefined],
  ['twelve changes that all name one phase', file(text(Array.from({ length: 12 }, () => DATABASE))), [DATABASE]],
]

const UNSEEN_RANGES = [[0x00, 0x1f], [0x7f, 0x9f], [0x61c, 0x61c], [0x200b, 0x200b], [0x200e, 0x200f], [0x2028, 0x202e], [0x2066, 0x2069], [0xfeff, 0xfeff]]
const UNSEEN = new RegExp(`[${UNSEEN_RANGES.map(([from, to]) => `\\u{${from.toString(16)}}-\\u{${to.toString(16)}}`).join('')}]`, 'u')
const namesOf = (prototype: object) => Object.getOwnPropertyNames(prototype).sort()
const OBJECT_HAD = namesOf(Object.prototype)
const LIST_HAD = namesOf(Array.prototype)

/** The shapes of every diagram of a document that say the field, by their ids. */
function sayLater(doc: ArchDocument): Record<string, LaterShape[]> {
  const shapes = [...Object.values(doc.nodes), ...Object.values(doc.diagrams?.[FIXTURE_INSIDE].nodes ?? {})]
  return Object.fromEntries(shapes.filter((shape) => Object.hasOwn(shape, 'later')).map((shape) => [shape.id, shape.later as LaterShape[]]))
}

/** The document with the field taken off every shape: what the rest of it is held against. */
function withoutLater(doc: ArchDocument): ArchDocument {
  const bare = structuredClone(doc)
  for (const shape of [...Object.values(bare.nodes), ...Object.values(bare.diagrams?.[FIXTURE_INSIDE].nodes ?? {})]) delete shape.later
  return bare
}

function soundAndNothingElse(doc: ArchDocument, warnings: readonly string[]): void {
  for (const warning of warnings) {
    expect(warning.length).toBeLessThan(400)
    expect(warning).not.toMatch(UNSEEN)
  }
  expect(warnings.length).toBeLessThanOrEqual(LIMITS.warnings)
  expect(problems(doc)).toEqual([])
  expect(withoutLater(doc)).toEqual(SOUND)
  for (const later of Object.values(sayLater(doc))) {
    expect(Object.getPrototypeOf(later)).toBe(Array.prototype)
    for (const change of later) {
      expect(Object.getPrototypeOf(change)).toBe(Object.prototype)
      expect(['from,concept', 'from,kind']).toContain(Object.keys(change).join())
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
  expect([any.from, any.concept, any.kind, any.polluted]).toEqual([undefined, undefined, undefined, undefined])
}

describe('hostile words under what a shape is from a later phase on', () => {
  it('are 45 files, each with a name of its own', () => {
    expect(FILES).toHaveLength(45)
    expect(new Set(FILES.map(([name]) => name)).size).toBe(45)
  })

  it.each(FILES)('%s: a sound drawing with the shape kept, and nothing else changes', (_name, written, kept) => {
    const { doc, warnings } = parseDocument(written)
    soundAndNothingElse(doc, warnings)
    expect(Object.values(sayLater(doc))).toEqual(kept === undefined ? [] : [kept])
  })

  it('a list in memory that only claims its length is read by its first twelve places and no more', () => {
    const drawing = JSON.parse(BASE) as { nodes: Record<string, Raw> }
    const claims: unknown[] = []
    claims.length = 100_000_000
    drawing.nodes.n_build.later = claims
    const { doc, warnings } = parseDocument(drawing)
    soundAndNothingElse(doc, warnings)
    expect(warnings).toEqual(['Shape "n_build": it had more than 12 changes from a phase on; read the first 12.', 'Shape "n_build": 12 changes from a phase on were not written as objects; removed them.'])
  })

  it('five hundred shapes that each write twelve changes in a drawing of twelve phases: a sound drawing, and no more sentences than a reading says', () => {
    const drawing = JSON.parse(BASE) as { phases: Raw[]; nodes: Record<string, Raw> }
    for (let at = 3; at < LIMITS.phases; at++) drawing.phases.push({ id: `p_${at}`, name: `Phase ${at + 1}` })
    const ids = drawing.phases.map((phase) => phase.id)
    // Eleven that stand (a box and a pipe in turn, from the second phase on) and one from a phase that is not there.
    const later = [...ids.slice(1).map((from, at) => ({ from, kind: at % 2 === 0 ? 'box' : 'cylinder' })), { from: 'p_none', kind: 'box' }]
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
