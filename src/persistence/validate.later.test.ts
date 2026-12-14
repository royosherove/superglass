import { describe, expect, it } from 'vitest'
import { FIXTURE_INSIDE, FIXTURE_PHASES, phasesFixture } from '../model/phasesFixture'
import type { ArchDocument, NodeItem } from '../model/types'
import { DOCUMENT_VERSION, LIMITS, parseDocument, serializeDocument } from '../model/validate'
import { problems } from './testing/documents'
import type { Raw } from './testing/documents'

/**
 * What a shape of a file says it is from a later phase on (`later`): what stands is kept and written as it was
 * read, what cannot stand is left out with one sentence for the shape, and the file is never refused for it.
 * The drawing is the one in three phases, "Today", "Pilot" and "Scale".
 */

const { today: TODAY, pilot: PILOT, scale: SCALE } = FIXTURE_PHASES

type Saved = { phases?: unknown; version: number; nodes: Record<string, Raw>; diagrams: Record<string, { nodes: Record<string, Raw> }> }

/** Where the rows write a list: on a shape of the main diagram and on one of the diagram inside the reviewer agent. Each is there from the first phase. */
const PLACES = [
  { place: 'the main diagram', id: 'n_build', concept: 'ephemeral-agent', head: 'Shape "n_build"', inside: false },
  { place: 'a diagram inside a shape', id: 'n_reviewer_agent_read', concept: 'agent-step', head: `Shape "n_reviewer_agent_read" in diagram "${FIXTURE_INSIDE}"`, inside: true },
] as const
type Place = (typeof PLACES)[number]
const MAIN = PLACES[0]

const shapesOf = (file: Saved, place: Place): Record<string, Raw> => (place.inside ? file.diagrams[FIXTURE_INSIDE].nodes : file.nodes)

/** The text of the drawing's file with this under `later` of the place's shape; `change` writes what else a row needs. */
function fileWith(place: Place, later: unknown, change: (file: Saved, shape: Raw) => void = () => undefined): string {
  const file = JSON.parse(serializeDocument(phasesFixture())) as Saved
  const shape = shapesOf(file, place)[place.id]
  shape.later = later
  change(file, shape)
  return JSON.stringify(file)
}

const shapeOf = (doc: ArchDocument, place: Place, id: string = place.id): NodeItem => (place.inside ? (doc.diagrams?.[FIXTURE_INSIDE].nodes[id] as NodeItem) : doc.nodes[id])

/** What the reader kept under `later` of the place's shape, and every sentence it said. */
function readWith(place: Place, later: unknown, change?: (file: Saved, shape: Raw) => void) {
  const read = parseDocument(fileWith(place, later, change))
  expect(problems(read.doc)).toEqual([])
  for (const sentence of read.warnings) expect(sentence.length).toBeLessThan(400)
  return { kept: shapeOf(read.doc, place).later, said: read.warnings, repairs: read.repairs, doc: read.doc }
}

describe.each(PLACES)('a shape of $place that says what it is from a later phase on', (place) => {
  const said = (sentence: string): string[] => [`${place.head}: ${sentence}`]

  it('keeps a list that is true, says nothing, and writes the same text again', () => {
    const later = [
      { from: PILOT, kind: 'cylinder' },
      { from: SCALE, concept: 'database' },
    ]
    const read = readWith(place, later)
    expect(read.kept).toEqual(later)
    expect([read.said, read.repairs]).toEqual([[], 0])
    const saved = serializeDocument(read.doc)
    const again = parseDocument(saved)
    expect([again.warnings, again.repairs]).toEqual([[], 0])
    expect(serializeDocument(again.doc)).toBe(saved)
  })

  it.each<[title: string, later: unknown, sentence: string]>([
    ['a text in place of the list', 'database', 'its changes of shape were not written as a list; ignored them.'],
    ['a change that is no object', [7], '1 change of shape was not written as an object; removed it.'],
    ['a change that names no phase', [{ concept: 'database' }], '1 change of shape did not name its phase; removed it.'],
    ['a change that says a ready-made shape and an outline', [{ from: PILOT, concept: 'database', kind: 'box' }], '1 change of shape did not say exactly one of "concept" and "kind"; removed it.'],
    ['a change that says neither', [{ from: PILOT }], '1 change of shape did not say exactly one of "concept" and "kind"; removed it.'],
    ['a ready-made shape that nobody knows', [{ from: PILOT, concept: 'no-such-shape' }], '1 change of shape named a ready-made shape that is not known; removed it.'],
    ['an outline that nobody knows', [{ from: PILOT, kind: 'blob' }], '1 change of shape named no outline that a shape can change into; removed it.'],
    ['a picture as the outline', [{ from: PILOT, kind: 'art' }], '1 change of shape named no outline that a shape can change into; removed it.'],
    ['a picture from a file as the outline', [{ from: PILOT, kind: 'image' }], '1 change of shape named no outline that a shape can change into; removed it.'],
    ['a zone as the outline', [{ from: PILOT, kind: 'zone' }], '1 change of shape named no outline that a shape can change into; removed it.'],
    ['a ready-made shape that is drawn as a zone', [{ from: PILOT, concept: 'cloud-region' }], '1 change of shape was into a zone, which is one shape in every phase; removed it.'],
    ['a phase that does not exist', [{ from: 'p_none', concept: 'database' }], 'it changes shape from a phase that does not exist; removed that change.'],
    ['the first phase', [{ from: TODAY, concept: 'database' }], 'it changes shape from the phase it starts in or an earlier one; removed that change.'],
    ['the ready-made shape that it is already', [{ from: PILOT, concept: place.concept }], 'it changes into the shape that it already is; removed that change.'],
    ['a second change from one phase', [{ from: PILOT, kind: 'box' }, { from: PILOT, concept: 'database' }], 'it changes shape twice from the same phase; kept the first change.'],
  ])('leaves out %s, says so in one sentence and keeps the shape', (title, later, sentence) => {
    const read = readWith(place, later)
    expect(read.said).toEqual(said(sentence))
    expect(read.repairs).toBe(1)
    // Of two changes from one phase the first as written stays; every other row leaves nothing.
    expect(read.kept).toEqual(title.startsWith('a second') ? [{ from: PILOT, kind: 'box' }] : undefined)
    expect(Object.hasOwn(shapeOf(read.doc, place), 'later')).toBe(title.startsWith('a second'))
  })

  it('says each case once for the shape, with the count of the changes that fall to it, in the order they are tried', () => {
    const later = [7, 'x', [], { concept: 'queue' }, { from: PILOT }, { from: PILOT, concept: 'nope' }, { from: PILOT, concept: 'nope-2' }, { from: 'p_a', kind: 'box' }, { from: 'p_b', kind: 'box' }, { from: TODAY, kind: 'box' }]
    const read = readWith(place, later)
    expect(read.kept).toBeUndefined()
    expect(read.said).toEqual([
      `${place.head}: 3 changes of shape were not written as objects; removed them.`,
      `${place.head}: 1 change of shape did not name its phase; removed it.`,
      `${place.head}: 1 change of shape did not say exactly one of "concept" and "kind"; removed it.`,
      `${place.head}: 2 changes of shape named ready-made shapes that are not known; removed them.`,
      `${place.head}: it changes shape from phases that do not exist; removed those 2 changes.`,
      `${place.head}: it changes shape from the phase it starts in or an earlier one; removed that change.`,
    ])
    expect(read.repairs).toBe(6)
  })

  it('reads the first twelve changes as written and no more', () => {
    const first = Array.from({ length: LIMITS.phases }, (_, at) => ({ from: `p_none_${at}`, concept: 'database' }))
    const read = readWith(place, [...first, { from: PILOT, concept: 'database' }, { from: SCALE, concept: 'queue' }, { from: SCALE, kind: 'box' }])
    expect(read.kept).toBeUndefined()
    expect(read.said).toEqual([`${place.head}: it had more than 12 changes of shape; read the first 12.`, `${place.head}: it changes shape from phases that do not exist; removed those 12 changes.`])
  })

  it('writes what stays in the order of the phases, and says nothing of the order', () => {
    const read = readWith(place, [
      { from: SCALE, concept: 'queue' },
      { from: PILOT, concept: 'database' },
    ])
    expect(read.kept).toEqual([
      { from: PILOT, concept: 'database' },
      { from: SCALE, concept: 'queue' },
    ])
    expect(read.said).toEqual([])
  })

  it('leaves out a change into what the shape is just before it: after an earlier change, and an outline on a shape of no ready-made shape', () => {
    const twice = readWith(place, [
      { from: PILOT, concept: 'database' },
      { from: SCALE, concept: 'database' },
    ])
    expect(twice.kept).toEqual([{ from: PILOT, concept: 'database' }])
    expect(twice.said).toEqual(said('it changes into the shape that it already is; removed that change.'))
    const plain = (_file: Saved, shape: Raw): void => {
      delete shape.concept
      shape.kind = 'box'
    }
    const outline = readWith(place, [{ from: PILOT, kind: 'box' }, { from: SCALE, kind: 'box' }], plain)
    expect(outline.kept).toBeUndefined()
    expect(outline.said).toEqual(said('it changes 2 times into the shape that it already is; removed those changes.'))
  })

  it('keeps a change into the outline that its ready-made shape is drawn as: it becomes the plain outline', () => {
    const drawn = shapeOf(phasesFixture(), place).kind
    const read = readWith(place, [{ from: PILOT, kind: drawn }])
    expect(read.kept).toEqual([{ from: PILOT, kind: drawn }])
    expect(read.said).toEqual([])
  })

  it('leaves out a key of a change that nobody knows and says it once, however many changes hold it', () => {
    const read = readWith(place, [
      { from: PILOT, concept: 'database', size: { width: 9 }, label: 'x' },
      { from: SCALE, kind: 'box', size: 4 },
    ])
    expect(read.kept).toEqual([
      { from: PILOT, concept: 'database' },
      { from: SCALE, kind: 'box' },
    ])
    expect(read.said).toEqual(['Ignored the unknown property "size" on a change of shape.', 'Ignored the unknown property "label" on a change of shape.'])
  })

  it('keeps the id of a shape of a copied pack that is away, as a shape keeps it', () => {
    const read = readWith(place, [{ from: PILOT, concept: 'x-acme.widget' }])
    expect(read.kept).toEqual([{ from: PILOT, concept: 'x-acme.widget' }])
    expect(read.said).toEqual([])
  })

  it('keeps no change on a zone, which is one shape in every phase', () => {
    const zone = (_file: Saved, shape: Raw): void => {
      delete shape.concept
      shape.kind = 'zone'
    }
    const one = readWith(place, [{ from: PILOT, concept: 'database' }], zone)
    expect([one.kept, one.said]).toEqual([undefined, said('a zone is one shape in every phase; removed its change of shape.')])
    const two = readWith(place, [{ from: PILOT, concept: 'database' }, 7], zone)
    expect([two.kept, two.said]).toEqual([undefined, said('a zone is one shape in every phase; removed its 2 changes of shape.')])
  })

  it('names a change by a count and never by what the file wrote there', () => {
    const WRITTEN = 'WRITTEN_BY_THE_FILE'
    const later = [WRITTEN, { from: WRITTEN, concept: 'database' }, { from: PILOT, concept: WRITTEN }, { from: PILOT, kind: WRITTEN }, { from: PILOT, concept: WRITTEN, kind: WRITTEN }, { from: 7, kind: WRITTEN }]
    const read = readWith(place, later)
    expect(read.said).toHaveLength(6)
    expect(read.said.join('\n')).not.toContain(WRITTEN)
    expect(readWith(place, WRITTEN).said.join('\n')).not.toContain(WRITTEN)
  })
})

describe('a change of shape held against the phases of its own shape', () => {
  /** The reviewer agent comes in with Pilot; the manual deploy is gone from Scale. */
  const on = (id: string) => ({ ...MAIN, id, head: `Shape "${id}"` }) as unknown as Place

  it('leaves out a change from the phase the shape comes in with and from one before it, and keeps one from a phase after', () => {
    const agent = on('n_reviewer_agent')
    const read = readWith(agent, [
      { from: PILOT, concept: 'database' },
      { from: TODAY, concept: 'queue' },
      { from: SCALE, concept: 'database' },
    ])
    expect(read.kept).toEqual([{ from: SCALE, concept: 'database' }])
    expect(read.said).toEqual(['Shape "n_reviewer_agent": it changes shape 2 times from the phase it starts in or an earlier one; removed those changes.'])
  })

  it('leaves out a change from a phase that the shape is gone by, and keeps one from a phase before', () => {
    const deploy = on('n_manual_deploy')
    const read = readWith(deploy, [
      { from: PILOT, concept: 'database' },
      { from: SCALE, concept: 'queue' },
    ])
    expect(read.kept).toEqual([{ from: PILOT, concept: 'database' }])
    expect(read.said).toEqual(['Shape "n_manual_deploy": it changes shape from a phase that it is gone by; removed that change.'])
    const both = readWith(deploy, [{ from: SCALE, concept: 'queue' }, { from: 'p_after', kind: 'box' }], (file) => {
      ;(file.phases as Raw[]).push({ id: 'p_after', name: 'After' })
    })
    expect(both.said).toEqual(['Shape "n_manual_deploy": it changes shape 2 times from a phase that it is gone by; removed those changes.'])
  })

  it('keeps the first of several changes from one phase and counts the others', () => {
    const read = readWith(MAIN, [
      { from: PILOT, concept: 'database' },
      { from: PILOT, concept: 'queue' },
      { from: SCALE, kind: 'box' },
      { from: PILOT, kind: 'cylinder' },
      { from: SCALE, kind: 'cylinder' },
    ])
    expect(read.kept).toEqual([
      { from: PILOT, concept: 'database' },
      { from: SCALE, kind: 'box' },
    ])
    expect(read.said).toEqual(['Shape "n_build": it changes shape more than once from the same phase; kept the first change of each phase and removed 3 others.'])
  })

  it('keeps no change in a drawing that has no phases', () => {
    const read = readWith(MAIN, [{ from: PILOT, concept: 'database' }], (file) => {
      delete file.phases
    })
    expect(read.kept).toBeUndefined()
    expect(read.said).toContain('Shape "n_build": it changes shape from a phase that does not exist; removed that change.')
  })

  it('keeps the sentences of a whole file under the most a reading says', () => {
    const read = parseDocument(
      fileWith(MAIN, [7], (file) => {
        for (let at = 0; at < 400; at++) file.nodes[`n_more_${at}`] = { ...file.nodes.n_build, id: `n_more_${at}`, later: [7] }
      }),
    )
    expect(read.warnings).toHaveLength(LIMITS.warnings)
    expect(read.repairs).toBe(401)
  })
})

describe('a change of shape as a file is written', () => {
  const textOf = (later: unknown): string => {
    const doc = phasesFixture()
    ;(doc.nodes.n_build as { later?: unknown }).later = later
    return serializeDocument(doc)
  }
  const written = (later: unknown): unknown => (JSON.parse(textOf(later)) as Saved).nodes.n_build.later

  it('says nothing for a shape that has none: the drawing of today is written with no such key', () => {
    expect(serializeDocument(phasesFixture())).not.toContain('"later"')
  })

  it('is written after the two fields of a phase, each change by its own keys in one order and by nothing else that memory holds there', () => {
    const later = [
      { concept: 'database', more: 1, from: PILOT },
      { size: {}, kind: 'box', from: SCALE },
    ]
    const shape = (JSON.parse(textOf(later)) as Saved).nodes.n_build
    expect(Object.keys(shape).at(-1)).toBe('later')
    expect(JSON.stringify(shape.later)).toBe(`[{"from":"${PILOT}","concept":"database"},{"from":"${SCALE}","kind":"box"}]`)
  })

  it.each<[title: string, later: unknown]>([
    ['an empty list', []],
    ['a text', 'database'],
    ['a number', 7],
    ['an object', { from: PILOT, concept: 'database' }],
    ['a list of what is no object', [null, 7, 'x', []]],
  ])('never fails and writes no key where memory holds %s', (_title, later) => {
    expect(written(later)).toBeUndefined()
  })

  it('never fails on a value that no file can hold, and writes a text alone under each key', () => {
    const ring: Raw = {}
    ring.self = ring
    expect(written([{ from: PILOT, concept: 10n }, { from: PILOT, kind: ring }, { from: () => 1, kind: 'box' }])).toEqual([{ from: PILOT }, { from: PILOT }, { kind: 'box' }])
  })

  it('stays the format of version 1', () => {
    const file = JSON.parse(textOf([{ from: PILOT, concept: 'database' }])) as Saved
    expect([file.version, DOCUMENT_VERSION]).toEqual([1, 1])
  })
})
