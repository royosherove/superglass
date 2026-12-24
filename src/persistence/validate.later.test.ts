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
    ['a text in place of the list', 'database', 'its changes from a phase on were not written as a list; ignored them.'],
    ['a change that is no object', [7], '1 change from a phase on was not written as an object; removed it.'],
    ['a change that names no phase', [{ concept: 'database' }], '1 change from a phase on did not name its phase; removed it.'],
    ['a change that says a ready-made shape and an outline', [{ from: PILOT, concept: 'database', kind: 'box' }], '1 change from a phase on named both a ready-made shape and an outline; kept neither.'],
    ['a change that says neither', [{ from: PILOT }], '1 change from a phase on said nothing that changes; removed it.'],
    ['a ready-made shape that nobody knows', [{ from: PILOT, concept: 'no-such-shape' }], '1 change of shape named a ready-made shape that is not known; removed it.'],
    ['an outline that nobody knows', [{ from: PILOT, kind: 'blob' }], '1 change of shape named no outline that a shape can change into; removed it.'],
    ['a picture as the outline', [{ from: PILOT, kind: 'art' }], '1 change of shape named no outline that a shape can change into; removed it.'],
    ['a picture from a file as the outline', [{ from: PILOT, kind: 'image' }], '1 change of shape named no outline that a shape can change into; removed it.'],
    ['a zone as the outline', [{ from: PILOT, kind: 'zone' }], '1 change of shape named no outline that a shape can change into; removed it.'],
    ['a ready-made shape that is drawn as a zone', [{ from: PILOT, concept: 'cloud-region' }], '1 change of shape was into a zone, which is one shape in every phase; removed it.'],
    ['a phase that does not exist', [{ from: 'p_none', concept: 'database' }], 'it changes from a phase that does not exist; removed that change.'],
    ['the first phase', [{ from: TODAY, concept: 'database' }], 'it changes from the phase it starts in or an earlier one; removed that change.'],
    ['the ready-made shape that it is already', [{ from: PILOT, concept: place.concept }], 'it changes into the shape that it already is; removed that change.'],
    ['a second change from one phase', [{ from: PILOT, kind: 'box' }, { from: PILOT, concept: 'database' }], 'it changes twice from the same phase; kept the first change.'],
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
      `${place.head}: 3 changes from a phase on were not written as objects; removed them.`,
      `${place.head}: 1 change from a phase on did not name its phase; removed it.`,
      `${place.head}: 1 change from a phase on said nothing that changes; removed it.`,
      `${place.head}: 2 changes of shape named ready-made shapes that are not known; removed them.`,
      `${place.head}: it changes from phases that do not exist; removed those 2 changes.`,
      `${place.head}: it changes from the phase it starts in or an earlier one; removed that change.`,
    ])
    expect(read.repairs).toBe(6)
  })

  it('reads the first twelve changes as written and no more', () => {
    const first = Array.from({ length: LIMITS.phases }, (_, at) => ({ from: `p_none_${at}`, concept: 'database' }))
    const read = readWith(place, [...first, { from: PILOT, concept: 'database' }, { from: SCALE, concept: 'queue' }, { from: SCALE, kind: 'box' }])
    expect(read.kept).toBeUndefined()
    expect(read.said).toEqual([`${place.head}: it had more than 12 changes from a phase on; read the first 12.`, `${place.head}: it changes from phases that do not exist; removed those 12 changes.`])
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
      { from: PILOT, concept: 'database', lift: { by: 9 }, state: 'x' },
      { from: SCALE, kind: 'box', lift: 4 },
    ])
    expect(read.kept).toEqual([
      { from: PILOT, concept: 'database' },
      { from: SCALE, kind: 'box' },
    ])
    expect(read.said).toEqual(['Ignored the unknown property "lift" on a change of a shape from a phase on.', 'Ignored the unknown property "state" on a change of a shape from a phase on.'])
  })

  it('keeps the id of a shape of a copied pack that is away, as a shape keeps it', () => {
    const read = readWith(place, [{ from: PILOT, concept: 'x-acme.widget' }])
    expect(read.kept).toEqual([{ from: PILOT, concept: 'x-acme.widget' }])
    expect(read.said).toEqual([])
  })

  it('keeps no change of shape on a zone, which is one shape in every phase', () => {
    const zone = (_file: Saved, shape: Raw): void => {
      delete shape.concept
      shape.kind = 'zone'
    }
    const one = readWith(place, [{ from: PILOT, concept: 'database' }], zone)
    expect([one.kept, one.said]).toEqual([undefined, said('1 change of shape was on a zone, which is one shape in every phase; removed it.')])
    const two = readWith(place, [{ from: PILOT, concept: 'database' }, 7], zone)
    expect([two.kept, two.said]).toEqual([undefined, [...said('1 change from a phase on was not written as an object; removed it.'), ...said('1 change of shape was on a zone, which is one shape in every phase; removed it.')]])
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
    expect(read.said).toEqual(['Shape "n_reviewer_agent": it changes 2 times from the phase it starts in or an earlier one; removed those changes.'])
  })

  it('leaves out a change from a phase that the shape is gone by, and keeps one from a phase before', () => {
    const deploy = on('n_manual_deploy')
    const read = readWith(deploy, [
      { from: PILOT, concept: 'database' },
      { from: SCALE, concept: 'queue' },
    ])
    expect(read.kept).toEqual([{ from: PILOT, concept: 'database' }])
    expect(read.said).toEqual(['Shape "n_manual_deploy": it changes from a phase that it is gone by; removed that change.'])
    const both = readWith(deploy, [{ from: SCALE, concept: 'queue' }, { from: 'p_after', kind: 'box' }], (file) => {
      ;(file.phases as Raw[]).push({ id: 'p_after', name: 'After' })
    })
    expect(both.said).toEqual(['Shape "n_manual_deploy": it changes 2 times from a phase that it is gone by; removed those changes.'])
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
    expect(read.said).toEqual(['Shape "n_build": it changes more than once from the same phase; kept the first change of each phase and removed 3 others.'])
  })

  it('keeps no change in a drawing that has no phases', () => {
    const read = readWith(MAIN, [{ from: PILOT, concept: 'database' }], (file) => {
      delete file.phases
    })
    expect(read.kept).toBeUndefined()
    expect(read.said).toContain('Shape "n_build": it changes from a phase that does not exist; removed that change.')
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

  it('never fails on a value that no file can hold, and writes no change that would name no phase or say nothing beside it', () => {
    const ring: Raw = {}
    ring.self = ring
    expect(written([{ from: PILOT, concept: 10n }, { from: PILOT, kind: ring }, { from: () => 1, kind: 'box' }])).toBeUndefined()
    expect(written([{ from: PILOT, concept: 10n, position: { x: 1, z: 2 } }, { from: SCALE, kind: 'box', position: { x: ring, z: 2 } }])).toEqual([{ from: PILOT, position: { x: 1, z: 2 } }, { from: SCALE, kind: 'box' }])
  })

  it('writes a place only as two numbers that a file can hold, by x and z, after the change of shape', () => {
    const later = [{ position: { z: 2, x: 1, y: 3 }, concept: 'database', from: PILOT }, { from: SCALE, position: { x: Number.NaN, z: 2 } }, { from: SCALE, position: { x: 1, z: Infinity } }, { from: SCALE, position: { x: 5 } }]
    expect(JSON.stringify(written(later))).toBe(`[{"from":"${PILOT}","concept":"database","position":{"x":1,"z":2}}]`)
  })

  it('stays the format of version 1', () => {
    const file = JSON.parse(textOf([{ from: PILOT, concept: 'database' }])) as Saved
    expect([file.version, DOCUMENT_VERSION]).toEqual([1, 1])
  })
})

describe.each(PLACES)('a shape of $place that says where it stands from a later phase on', (place) => {
  const said = (sentence: string): string[] => [`${place.head}: ${sentence}`]
  const NOT_WHOLE = '1 place from a phase on was not written as two numbers, x and z, within the bounds of a drawing; removed it.'
  const THERE_ALREADY = 'it moves from a phase on to the place where it stands already; removed that move.'
  const SOUTH = { x: 120, z: 360 }
  const FAR_SOUTH = { x: 120, z: 600 }
  /** Where the shape stands as the drawing has it. */
  const own = (): { x: number; z: number } => ({ ...shapeOf(parseDocument(fileWith(place, undefined)).doc, place).position })

  it('keeps a place alone and a place beside a change of shape, says nothing, and writes the same text again, each by its keys in one order', () => {
    const later = [
      { from: PILOT, position: SOUTH },
      { from: SCALE, concept: 'database', position: FAR_SOUTH },
    ]
    const read = readWith(place, [
      { position: { z: 360, x: 120 }, from: PILOT },
      { position: FAR_SOUTH, concept: 'database', from: SCALE },
    ])
    expect(read.kept).toEqual(later)
    expect([read.said, read.repairs]).toEqual([[], 0])
    expect(shapeOf(read.doc, place).position).toEqual(own())
    const saved = serializeDocument(read.doc)
    expect(JSON.stringify(shapesOf(JSON.parse(saved) as Saved, place)[place.id].later)).toBe(JSON.stringify(later))
    const again = parseDocument(saved)
    expect([again.warnings, again.repairs]).toEqual([[], 0])
    expect(serializeDocument(again.doc)).toBe(saved)
  })

  it.each<[title: string, position: unknown]>([
    ['a text', 'here'],
    ['a number', 7],
    ['null', null],
    ['true', true],
    ['a list', [1, 2]],
    ['an x alone', { x: 1 }],
    ['a z alone', { z: 1 }],
    ['an x that is a text of digits', { x: '1', z: 2 }],
    ['a z that is null', { x: 1, z: null }],
    ['an x that is a list of one number', { x: [1], z: 2 }],
    ['an x one beyond the bound', { x: 1_000_001, z: 0 }],
    ['a z one beyond the bound the other way', { x: 0, z: -1_000_001 }],
  ])('leaves out a place that is %s, says so in one sentence, never moves the shape, and keeps a change of shape beside it', (_title, position) => {
    const beside = readWith(place, [{ from: PILOT, concept: 'database', position }])
    expect([beside.kept, beside.said, beside.repairs]).toEqual([[{ from: PILOT, concept: 'database' }], said(NOT_WHOLE), 1])
    const alone = readWith(place, [{ from: PILOT, position }])
    expect([alone.kept, alone.said, alone.repairs]).toEqual([undefined, said(NOT_WHOLE), 1])
    expect(shapeOf(alone.doc, place).position).toEqual(own())
  })

  it('keeps a place at the bound', () => {
    const later = [{ from: PILOT, position: { x: -1_000_000, z: 1_000_000 } }]
    expect(readWith(place, later)).toMatchObject({ kept: later, said: [] })
  })

  it('leaves out a place where the shape stands already just before: its own place, or the place of the nearest earlier phase', () => {
    const first = readWith(place, [{ from: PILOT, position: own() }])
    expect([first.kept, first.said, first.repairs]).toEqual([undefined, said(THERE_ALREADY), 1])
    const second = readWith(place, [
      { from: PILOT, position: SOUTH },
      { from: SCALE, position: SOUTH },
    ])
    expect([second.kept, second.said]).toEqual([[{ from: PILOT, position: SOUTH }], said(THERE_ALREADY)])
    const both = readWith(place, [
      { from: PILOT, position: own() },
      { from: SCALE, position: own() },
    ])
    expect([both.kept, both.said]).toEqual([undefined, said('it moves 2 times from a phase on to the place where it stands already; removed those moves.')])
  })

  it('keeps a place that is back where the shape started, after a phase in which it stood elsewhere', () => {
    const later = [
      { from: PILOT, position: SOUTH },
      { from: SCALE, position: own() },
    ]
    expect(readWith(place, later)).toMatchObject({ kept: later, said: [] })
  })

  it('keeps the place beside a change of shape that falls: into what the shape is already, both a ready-made shape and an outline, a ready-made shape that nobody knows', () => {
    const kept = [{ from: PILOT, position: SOUTH }]
    expect(readWith(place, [{ from: PILOT, concept: place.concept, position: SOUTH }])).toMatchObject({ kept, said: said('it changes into the shape that it already is; removed that change.') })
    expect(readWith(place, [{ from: PILOT, concept: 'database', kind: 'box', position: SOUTH }])).toMatchObject({ kept, said: said('1 change from a phase on named both a ready-made shape and an outline; kept neither.') })
    expect(readWith(place, [{ from: PILOT, concept: 'no-such-shape', position: SOUTH }])).toMatchObject({ kept, said: said('1 change of shape named a ready-made shape that is not known; removed it.') })
  })

  it('lets in no state and no colour: each is said as a key that nobody knows, and nothing of what it held is kept or written', () => {
    const read = readWith(place, [{ from: PILOT, position: SOUTH, state: 'Zebra crossing', style: { fill: '#fe01dc' } }])
    expect(read.kept).toEqual([{ from: PILOT, position: SOUTH }])
    expect(read.said).toEqual(['state', 'style'].map((key) => `Ignored the unknown property "${key}" on a change of a shape from a phase on.`))
    const alone = readWith(place, [{ from: PILOT, state: 'Zebra crossing', style: { fill: '#fe01dc' } }])
    expect(alone.kept).toBeUndefined()
    expect(alone.said).toContain(`${place.head}: 1 change from a phase on said nothing that changes; removed it.`)
    for (const text of [serializeDocument(read.doc), serializeDocument(alone.doc), ...read.said, ...alone.said]) expect(text).not.toMatch(/Zebra|fe01dc/)
  })

  it('says each case once for the shape, with its count', () => {
    const read = readWith(place, [{ from: PILOT }, { from: SCALE }, { from: PILOT, concept: 'database', kind: 'box' }, { from: SCALE, concept: 'queue', kind: 'box' }, { from: PILOT, position: 7 }, { from: SCALE, position: 'x' }])
    expect(read.kept).toBeUndefined()
    expect(read.said).toEqual([
      `${place.head}: 2 changes from a phase on said nothing that changes; removed them.`,
      `${place.head}: 2 changes from a phase on named both a ready-made shape and an outline; kept neither.`,
      `${place.head}: 2 places from a phase on were not written as two numbers, x and z, within the bounds of a drawing; removed them.`,
    ])
  })

  it('holds a place alone to the phases as a change of shape is held: a phase that does not exist, the first phase, two from one phase', () => {
    expect(readWith(place, [{ from: 'p_none', position: SOUTH }])).toMatchObject({ kept: undefined, said: said('it changes from a phase that does not exist; removed that change.') })
    const early = readWith(place, [{ from: TODAY, position: SOUTH }])
    expect([early.kept, early.said, shapeOf(early.doc, place).position]).toEqual([undefined, said('it changes from the phase it starts in or an earlier one; removed that change.'), own()])
    const twice = readWith(place, [
      { from: PILOT, position: SOUTH },
      { from: PILOT, position: FAR_SOUTH },
    ])
    expect([twice.kept, twice.said]).toEqual([[{ from: PILOT, position: SOUTH }], said('it changes twice from the same phase; kept the first change.')])
  })

  it('makes two entries of one phase that say different things one, and says so only where something of a later one is lost', () => {
    const [place_, shape] = [{ from: PILOT, position: SOUTH }, { from: PILOT, concept: 'database' }]
    const one = [{ from: PILOT, concept: 'database', position: SOUTH }]
    // A place and then a change of shape, and the other way round: both stand, nothing is said and nothing is repaired.
    for (const later of [[place_, shape], [shape, place_]]) {
      const read = readWith(place, later)
      expect([read.kept, read.said, read.repairs]).toEqual([one, [], 0])
      const saved = serializeDocument(read.doc)
      const again = parseDocument(saved)
      expect([again.warnings, again.repairs, serializeDocument(again.doc)]).toEqual([[], 0, saved])
    }
    // Three of one phase: the third says what the first two say already, and that is lost.
    const three = readWith(place, [place_, shape, { from: PILOT, concept: 'queue', position: FAR_SOUTH }])
    expect([three.kept, three.said, three.repairs]).toEqual([one, said('it changes twice from the same phase; kept the first change.'), 1])
    // Two that each lose something, and one beside them that loses nothing: counted are the two.
    const counted = readWith(place, [place_, { from: PILOT, position: FAR_SOUTH }, shape, { from: PILOT, kind: 'box' }])
    expect([counted.kept, counted.said]).toEqual([one, said('it changes more than once from the same phase; kept the first change of each phase and removed 2 others.')])
  })

  it('keeps a place on a zone, as on any shape', () => {
    const zone = (_file: Saved, shape: Raw): void => {
      delete shape.concept
      shape.kind = 'zone'
    }
    const read = readWith(place, [{ from: PILOT, position: SOUTH }], zone)
    expect([read.kept, read.said, shapeOf(read.doc, place).position]).toEqual([[{ from: PILOT, position: SOUTH }], [], own()])
  })

  it('keeps no place in a drawing that has no phases', () => {
    const read = readWith(place, [{ from: PILOT, position: SOUTH }], (file) => delete file.phases)
    expect(read.kept).toBeUndefined()
    expect(shapeOf(read.doc, place).position).toEqual(own())
  })
})
