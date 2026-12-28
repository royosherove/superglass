import { describe, expect, it } from 'vitest'
import { shapeAsOf } from '../model/phases'
import type { ArchDocument, NodeItem } from '../model/types'
import { serializeDocument } from '../model/validate'
import { readAgain, READ_AS_WRITTEN } from '../testing/readAgain'
import { editShapesFromPhase, NAMED_SHAPE_WORK, PICTURE_LETTERS_A_UNIT } from './shapeFromPhase'
import type { ShapeDoor } from './shapeFromPhase'
import { applyOps, BATCH_WORK_AT_MOST, NULL_TAKES_OFF, TOO_MUCH_WORK } from './ops'
import { orchardYard, orchardYardThatDiffers, SEASONS } from './testing/orchardYard'

/*
 * "fromPhase" of updateShape: which fields go with it, which shapes take them, what is refused by its name, what
 * the answer says, and what one such operation tells of its work. What it writes beside the hand of a person is
 * held in ./shapeFromPhase.byHand.test.ts.
 */

type Sent = Record<string, unknown>

const update = (sent: Sent): Sent => ({ op: 'updateShape', ...sent })
const fromSummer = (sent: Sent): Sent => update({ fromPhase: 'Summer', ...sent })
const said = (doc: ArchDocument, op: Sent): string | undefined => applyOps(doc, [op]).results[0].say

/** The refusal of an operation, with the document held against what it was. */
function refusal(op: Sent, doc = orchardYard()): string {
  const before = serializeDocument(doc)
  let why: string | undefined
  try {
    applyOps(doc, [op])
  } catch (error) {
    why = (error as Error).message.replace('ops[0] (updateShape): ', '')
  }
  expect(serializeDocument(doc)).toBe(before)
  return why ?? `not refused: ${JSON.stringify(op)}`
}

/** The fields that the operation reads, from its own list: the one that it says of a word that is no field. */
function fieldsRead(): string[] {
  const [, list] = refusal(update({ shape: 'press', nosuchword: 1 })).split('Fields here: ')
  return [...list.matchAll(/"([^"]+)"/g)].map(([, field]) => field)
}

/** A value that the operation takes for each field that goes with the word, and one for each that does not. */
const TAKEN: Sent = { label: 'Still', position: { x: 60 }, size: { width: 300 }, concept: 'code-review', kind: 'ellipse' }
const WHICH = ['fromPhase', 'shape', 'shapes']

describe('the fields that go with "fromPhase"', () => {
  it('each field that the operation reads is taken, or refused by its name with nothing changed', () => {
    const fields = fieldsRead().filter((field) => !WHICH.includes(field))
    expect(fields.length).toBeGreaterThan(20)
    expect(fields).toEqual(expect.arrayContaining(Object.keys(TAKEN)))
    for (const field of fields) {
      if (Object.hasOwn(TAKEN, field)) {
        const { doc, warnings } = applyOps(orchardYard(), [fromSummer({ shape: 'press', [field]: TAKEN[field] })])
        expect(doc.nodes.press.later, field).toMatchObject([{ from: SEASONS.summer, [field]: TAKEN[field] }])
        expect({ ...doc.nodes.press, later: undefined }, field).toEqual(orchardYard().nodes.press)
        expect(warnings).toEqual([])
      } else {
        // Whatever is sent in it: the field is refused before it is read.
        for (const value of ['Summer', true, 3, {}]) {
          expect(refusal(fromSummer({ shape: 'press', label: 'Still', [field]: value }))).toBe(`"${field}" counts in every phase: send "${field}" in an operation without "fromPhase".`)
        }
      }
    }
  })

  it('the refusal of an unknown field lists it behind the fields that name the shapes', () => {
    expect(fieldsRead().slice(0, 3)).toEqual(['shapes', 'shape', 'fromPhase'])
  })

  it('null: says nothing where it says nothing without the word, and is refused where it takes something off', () => {
    const takesOff = [...NULL_TAKES_OFF.updateShape, 'explanation']
    for (const field of fieldsRead().filter((one) => !WHICH.includes(one))) {
      const op = fromSummer({ shape: 'press', position: { x: 60 }, [field]: null })
      if (field === 'position') continue
      if (takesOff.includes(field)) expect(refusal(op), field).toContain(`"${field}" counts in every phase: send "${field}" in an operation without "fromPhase".`)
      else expect(applyOps(orchardYard(), [op]).doc.nodes.press.later, field).toEqual([{ from: SEASONS.summer, position: { x: 60, z: 0 } }])
    }
  })

  it('several fields that do not go with it are named together, and a word that is no field is refused as one', () => {
    expect(refusal(fromSummer({ shape: 'press', label: 'Still', style: { fill: 'teal' }, lift: 4, locked: true }))).toBe('"style", "lift" and "locked" count in every phase: send "style", "lift" and "locked" in an operation without "fromPhase".')
    expect(refusal(fromSummer({ shape: 'press', label: 'Still', nosuchword: 1 }))).toMatch(/^unknown field "nosuchword"\./)
  })

  it('with nothing that counts from a phase on it is refused, and so are "concept" and "kind" together', () => {
    const nothing = '"fromPhase" says from which phase on a change counts: send with it "label", "position", "size", and "concept" or "kind".'
    for (const sent of [{}, { label: null }, { position: null, size: null }]) expect(refusal(fromSummer({ shape: 'press', ...sent }))).toBe(nothing)
    expect(refusal(fromSummer({ shape: 'press', concept: 'database', kind: 'box' }))).toBe('"concept" and "kind" each say what the shape becomes: with "fromPhase" send one of the two.')
  })

  it('what is sent is read and bounded as without the word', () => {
    for (const sent of [{ position: { x: 1e9 } }, { position: { y: 1 } }, { position: 'auto' }, { size: { width: 0 } }, { size: { width: '3' } }, { size: { deep: 1 } }, { label: 'x'.repeat(10_001) }, { concept: 'no such concept' }, { kind: 'blob' }, { position: { x: Number.NaN } }]) {
      expect(refusal(fromSummer({ shape: 'press', ...sent }))).toBe(refusal(update({ shape: 'press', ...sent })))
    }
  })

  it('a name is cleaned as without the word, and its file is read again with no repair', () => {
    for (const label of ['A\u200bB\r\nC', 'tab\there\u0007', '\ud800 half', '\u202eturned', ' ', '', 'x'.repeat(10_000)]) {
      const [later, plain] = [fromSummer({ shape: 'press', label }), update({ shape: 'press', label })].map((op) => applyOps(orchardYard(), [op]).doc)
      expect(later.nodes.press.later).toEqual([{ from: SEASONS.summer, label: plain.nodes.press.label }])
      expect(readAgain(later)).toMatchObject(READ_AS_WRITTEN)
    }
  })
})

describe('the phase', () => {
  it('is named by its id or its name, and a word that names none is refused in the standing sentence', () => {
    const { doc } = applyOps(orchardYard(), [fromSummer({ shape: 'press', label: 'Still' })])
    for (const word of ['p2', ' summer ']) expect(serializeDocument(applyOps(orchardYard(), [update({ shape: 'press', fromPhase: word, label: 'Still' })]).doc)).toBe(serializeDocument(doc))
    expect(refusal(update({ shape: 'press', fromPhase: 'Winter', label: 'x' }))).toBe('"fromPhase": No phase “Winter”. The phases are “Spring”, “Summer”, “Autumn”.')
    const noPhases = applyOps(orchardYard(), ['Autumn', 'Summer', 'Spring'].map((phase) => ({ op: 'removePhase', phase }))).doc
    expect(refusal(fromSummer({ shape: 'press', label: 'x' }), noPhases)).toMatch(/^"fromPhase": .*setPhase/)
  })

  it('a word that is the id of one phase and the name of another means the id, and a warning says so', () => {
    const doc = applyOps(orchardYard(), [{ op: 'setPhase', phase: 'Autumn', name: 'p2' }]).doc
    const { doc: after, warnings } = applyOps(doc, [update({ shape: 'press', fromPhase: 'p2', label: 'Still' })])
    expect(after.nodes.press.later).toEqual([{ from: 'p2', label: 'Still' }])
    expect(warnings).toHaveLength(1)
    expect(warnings[0]).toContain('"fromPhase" "p2" is the id of p2 “Summer” and the name of p3 “p2”')
  })

  it('the first phase: the operation without the word, for every shape, and the answer says that it counts in every phase', () => {
    for (const sent of [{ shape: 'press', label: 'Still' }, { shape: 'cart', position: { x: 9 } }, { shape: 'field', label: 'Meadow' }, { shape: 'memo', label: 'Mind' }, { shape: 'press', kind: 'zone' }, { shape: 'Apples', size: { height: 400 } }, { shape: 'press', concept: 'database', kind: 'box' }]) {
      const [first, without] = [update({ ...sent, fromPhase: 'Spring' }), update(sent)].map((op) => applyOps(orchardYardThatDiffers(), [op]))
      expect(serializeDocument(first.doc)).toBe(serializeDocument(without.doc))
      expect(first.warnings).toEqual(without.warnings)
      expect(first.results).toEqual([{ ...without.results[0], say: [without.results[0].say, 'p1 “Spring” is the first phase, so this counts in every phase.'].filter(Boolean).join(' ') }])
    }
    expect(refusal(update({ shape: 'press', fromPhase: 'Spring', lift: 3 }))).toBe('"lift" counts in every phase: send "lift" in an operation without "fromPhase".')
  })
})

describe('without the word', () => {
  it('and with null in it the operation is what it is', () => {
    for (const sent of [{ shape: 'press', label: 'Still' }, { shape: 'cart', position: { x: 9 } }, { shapes: 'all', style: { fill: 'teal' } }, { shape: 'vat', kind: 'ellipse', lift: 3 }, { shape: 'press', in: 'field' }]) {
      const [without, withNull] = [update(sent), update({ ...sent, fromPhase: null })].map((op) => applyOps(orchardYardThatDiffers(), [op]))
      expect(serializeDocument(withNull.doc)).toBe(serializeDocument(without.doc))
      expect([withNull.results, withNull.warnings]).toEqual([without.results, without.warnings])
      expect(JSON.stringify(without.doc.nodes)).not.toContain('Summer')
    }
    // A move is said to be of the phases before a later place, as ever; with the word it is not.
    expect(applyOps(orchardYardThatDiffers(), [update({ shape: 'cart', position: { x: 9 } })]).warnings).toHaveLength(1)
    expect(applyOps(orchardYardThatDiffers(), [fromSummer({ shape: 'cart', position: { x: 9 } })]).warnings).toEqual([])
  })

  it('updateWhere takes no such word in its "set"', () => {
    expect(() => applyOps(orchardYard(), [{ op: 'updateWhere', shapes: {}, set: { fromPhase: 'Summer', size: { width: 300 } } }])).toThrow(/unknown field "set\.fromPhase"/)
  })
})

describe('the shapes that cannot take it', () => {
  it.each([
    ['a name for a zone', { shape: 'field', label: 'Meadow' }, 'a zone has one name in every phase, and "Field" (field) is one: send "label" in an operation without "fromPhase".'],
    ['a text for a sticky note', { shape: 'memo', label: 'Mind' }, 'a sticky note has one text in every phase, and "Mind the wasps" (memo) is one: send "label" in an operation without "fromPhase".'],
    ['another kind for a zone', { shape: 'field', kind: 'box' }, 'a zone is a zone in every phase, and "Field" (field) is one: send "kind" in an operation without "fromPhase".'],
    ['a concept for a zone', { shape: 'field', concept: 'database' }, 'a zone is a zone in every phase, and "Field" (field) is one: send "concept" in an operation without "fromPhase".'],
    ['what makes a zone', { shape: 'press', kind: 'zone' }, 'no shape becomes a zone or a picture from a later phase on, and "kind" "zone" would make "Press" (press) one: send "kind" in an operation without "fromPhase".'],
    ['what makes a picture', { shape: 'press', kind: 'image' }, 'no shape becomes a zone or a picture from a later phase on, and "kind" "image" would make "Press" (press) one: send "kind" in an operation without "fromPhase".'],
    ['a concept that is a zone', { shape: 'press', concept: 'cloud-account' }, 'no shape becomes a zone or a picture from a later phase on, and "concept" "cloud-account" would make "Press" (press) one: send "concept" in an operation without "fromPhase".'],
    ['a place for a bar of a Sankey', { shape: 'Apples', position: { x: 1 } }, '"Apples" (n1) is a bar of a Sankey, which has one place and one size in every phase: send "position" in an operation without "fromPhase".'],
    ['a size for a bar of a Sankey', { shape: 'Apples', size: { height: 9 } }, '"Apples" (n1) is a bar of a Sankey, which has one place and one size in every phase: send "size" in an operation without "fromPhase".'],
    ['a shape that comes in later', { shape: 'lamp', fromPhase: 'Summer', label: 'x' }, ''],
    ['a shape that is gone by then', { shape: 'tarp', fromPhase: 'Autumn', label: 'x' }, 'p3 “Autumn” does not draw "Tarp" (tarp): it is gone from p3 “Autumn” on. Name a phase in "fromPhase" that draws it.'],
  ])('%s', (_, sent, says) => {
    if (says !== '') return expect(refusal(fromSummer(sent))).toBe(says)
    const later = applyOps(orchardYard(), [update({ shape: 'lamp', phase: 'Autumn' })]).doc
    expect(refusal(fromSummer(sent), later)).toBe('p2 “Summer” does not draw "Lamp" (lamp): it comes in with p3 “Autumn”. Name a phase in "fromPhase" that draws it.')
    expect(refusal(fromSummer({ shape: 'wick', diagram: 'Inside Lamp', label: 'x' }), later)).toBe('p2 “Summer” does not draw "Wick" (wick): the diagram that it stands in is not there. Name a phase in "fromPhase" that draws it.')
  })

  it('of several the first that cannot take it is named, and none is changed', () => {
    expect(refusal(fromSummer({ shapes: ['press', 'vat', 'field', 'cart'], kind: 'ellipse' }))).toContain('"Field" (field) is one')
    expect(refusal(fromSummer({ shapes: 'all', size: { height: 40 } }))).toContain('is a bar of a Sankey')
    expect(refusal(update({ shapes: ['press', 'tarp'], fromPhase: 'Autumn', size: { height: 40 } }))).toContain('does not draw "Tarp" (tarp)')
    for (const sent of [{ label: 'x' }, { position: { x: 1 } }]) expect(refusal(fromSummer({ shapes: ['press', 'vat'], ...sent }))).toBe(refusal(update({ shapes: ['press', 'vat'], ...sent })))
  })

  it('what the phase draws so already is no refusal, alone and beside a value that differs', () => {
    const doc = orchardYardThatDiffers()
    const { field, memo, n1: bar } = doc.nodes
    for (const sent of [{ shape: 'field', label: field.label, kind: 'zone', position: field.position }, { shape: 'memo', label: memo.label }, { shape: 'Apples', position: bar.position, size: bar.size }, { shape: 'vat', label: 'Big vat' }]) {
      const { doc: after, results } = applyOps(doc, [fromSummer(sent)])
      expect(serializeDocument(after)).toBe(serializeDocument(doc))
      expect(results[0].say).toMatch(/^p2 “Summer” draws ".*" \(\w+\) so already: nothing was to change\.$/)
    }
    expect(applyOps(doc, [fromSummer({ shape: 'field', label: field.label, position: { x: 77 } })]).doc.nodes.field.later).toEqual([{ from: 'p2', position: { x: 77, z: field.position.z } }])
    expect(said(doc, fromSummer({ shape: 'vat', label: 'Big vat', size: { height: 91 } }))).toBe('The size of "Big vat" (vat) counts from p2 “Summer” on. Earlier phases keep the shape as it was.')
  })

  it('a sticky note that comes in with the phase keeps its pictures: another kind is refused', () => {
    const doc = applyOps(orchardYard(), [update({ shape: 'memo', phase: 'Summer', labelAs: 'markdown' })]).doc
    doc.nodes.memo.label = '![a wasp](picture 1)'
    doc.nodes.memo.pictures = [{ hash: 'a'.repeat(64), bytes: 9, type: 'image/png', name: 'wasp.png' }] as unknown as NonNullable<typeof doc.nodes.memo.pictures>
    expect(refusal(fromSummer({ shape: 'memo', kind: 'box' }), doc)).toContain('has 1 picture')
  })
})

describe('the answer', () => {
  it('names the phase, what earlier phases keep and what a later phase still says of its own', () => {
    const doc = orchardYardThatDiffers()
    expect(said(doc, fromSummer({ shape: 'cart', size: { width: 340 }, position: { x: 5 } }))).toBe('The size and place of "Cart" (cart) count from p2 “Summer” on. Earlier phases keep the shape as it was. It still has its own from p3 “Autumn” (size).')
    expect(said(doc, fromSummer({ shape: 'lamp', label: 'Lantern' }))).toBe('The name of "Lantern" (lamp) counts from p2 “Summer” on. No earlier phase draws it.')
    expect(said(doc, fromSummer({ shapes: ['press', 'cart', 'lamp'], size: { width: 340 } }))).toBe('The size of 3 shapes counts from p2 “Summer” on. Earlier phases keep 2 of them as they were, and draw none of the others. "Cart" (cart) still has its own from p3 “Autumn” (size).')
  })

  it('a value that the phase before draws takes the word of the phase away again', () => {
    const doc = applyOps(orchardYardThatDiffers(), [fromSummer({ shape: 'vat', label: 'Vat' }), fromSummer({ shape: 'cart', position: { z: 0 } })]).doc
    expect(doc.nodes.vat).toEqual(orchardYard().nodes.vat)
    expect(doc.nodes.cart.later?.map(({ from }) => from)).toEqual([SEASONS.autumn])
  })
})

describe('several operations in one batch', () => {
  const OPS: Sent[] = [
    { op: 'addShape', id: 'sieve', label: 'Sieve', kind: 'box', position: { x: 0, z: 2000 } },
    fromSummer({ shape: 'sieve', label: 'Fine sieve', position: { x: 50 } }),
    { op: 'connect', id: 'ps', from: 'press', to: 'sieve' },
    update({ shape: 'sieve', label: 'Old sieve', size: { width: 260 }, style: { fill: 'teal' } }),
    update({ shape: 'sieve', fromPhase: 'Autumn', kind: 'ellipse', size: { width: 310 } }),
    fromSummer({ shape: 'sieve', size: { width: 280 } }),
    update({ shape: 'sieve', fromPhase: 'Autumn', position: { z: 2100 } }),
    { op: 'updateConnector', connector: 'pv', waypoints: [{ x: 210, z: -60 }] },
    fromSummer({ shape: 'press', position: { z: 60 } }),
    { op: 'updateConnector', connector: 'pv', waypoints: [{ x: 230, z: -90 }] },
    fromSummer({ shape: 'plate', diagram: 'Inside Press', label: 'Hot plate' }),
    update({ shape: 'plate', diagram: 'Inside Press', size: { height: 33 } }),
    update({ shape: 'plate', diagram: 'Inside Press', fromPhase: 'Autumn', size: { height: 44 } }),
  ]

  it('leave what the same operations leave one by one, and the file is read again as it was written', () => {
    const batch = applyOps(orchardYard(), OPS)
    let doc = orchardYard()
    const results = OPS.map((op) => {
      const done = applyOps(doc, [op])
      doc = done.doc
      return done.results[0]
    })
    expect(serializeDocument(batch.doc)).toBe(serializeDocument(doc))
    expect(batch.results).toEqual(results)
    expect(readAgain(batch.doc)).toMatchObject(READ_AS_WRITTEN)
    // What each phase draws is asked of the document that the batch hands back, not of what was remembered on the way.
    const fresh = structuredClone(batch.doc)
    for (const phase of Object.values(SEASONS)) for (const id of Object.keys(fresh.nodes)) expect(shapeAsOf(batch.doc, batch.doc.nodes[id], phase)).toEqual(shapeAsOf(fresh, fresh.nodes[id], phase))
  })
})

describe('the work that one operation tells', () => {
  /** A drawing of so many boxes in twelve phases. */
  const boxes = (count: number): ArchDocument => {
    const doc = applyOps(orchardYard(), Array.from({ length: 9 }, (_, at) => ({ op: 'setPhase', name: `Month ${at + 4}` }))).doc
    for (let at = 0; at < count; at++) doc.nodes[`b${at}`] = { ...structuredClone(doc.nodes.press), id: `b${at}`, label: `Box ${at}`, explodesTo: undefined, position: { x: at * 300, z: 3000 } }
    return doc
  }

  it('a batch that asks for more than one batch may do is refused in the standing sentence, at the operation that the count says, and one operation alone never is', { timeout: 300_000 }, () => {
    const doc = boxes(4_000)
    const last = doc.phases!.length - 1
    const shapes = [doc, ...Object.values(doc.diagrams ?? {})].reduce((all, { nodes }) => all + Object.keys(nodes).length, 0)
    const each = (2 * last + 3) * shapes + NAMED_SHAPE_WORK
    const fits = Math.floor(BATCH_WORK_AT_MOST / each)
    const ops = Array.from({ length: fits + 1 }, (_, at) => update({ shape: `b${at}`, fromPhase: doc.phases![last].id, size: { height: 200 + at } }))
    expect(fits).toBeGreaterThan(200)
    expect(() => applyOps(doc, ops)).toThrow(`ops[${fits}] (updateShape): ${TOO_MUCH_WORK}`)
    // Each shape that an operation names counts too, and twice where it becomes another kind.
    const every = Array.from({ length: 4_000 }, (_, at) => `b${at}`)
    for (const [sent, times] of [[(at: number) => ({ size: { height: 200 + at } }), 1], [(at: number) => ({ kind: at % 2 ? 'box' : 'ellipse' }), 2]] as const) {
      const allFit = Math.floor(BATCH_WORK_AT_MOST / ((2 * last + 3) * shapes + times * NAMED_SHAPE_WORK * every.length))
      const all = Array.from({ length: allFit + 1 }, (_, at) => update({ shapes: every, fromPhase: doc.phases![last].id, ...sent(at) }))
      expect(() => applyOps(doc, all)).toThrow(`ops[${allFit}] (updateShape): ${TOO_MUCH_WORK}`)
    }
    expect(Object.values(applyOps(doc, [update({ shapes: every, fromPhase: doc.phases![last].id, size: { height: 200 } })]).doc.nodes).filter((node) => node.later)).toHaveLength(4_000)
  })

  it('the picture of a shape that becomes another kind counts by its letters, and that of a shape that is moved does not', { timeout: 120_000 }, () => {
    const doc = boxes(40)
    const last = doc.phases!.length - 1
    const picture = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 9 9"><path d="${'M1 1L2 2'.repeat(5_000)}" fill="#123456"/></svg>`
    const every = Array.from({ length: 40 }, (_, at) => `b${at}`)
    for (const id of every) Object.assign(doc.nodes[id], { kind: 'art', artSvg: picture })
    const shapes = [doc, ...Object.values(doc.diagrams ?? {})].reduce((all, { nodes }) => all + Object.keys(nodes).length, 0)
    const tells = (2 * last + 3) * shapes + every.length * (2 * NAMED_SHAPE_WORK + Math.ceil(picture.length / PICTURE_LETTERS_A_UNIT))
    const fits = Math.floor(BATCH_WORK_AT_MOST / tells)
    const kinds = Array.from({ length: fits + 1 }, (_, at) => update({ shapes: every, fromPhase: doc.phases![last].id, kind: at % 2 ? 'box' : 'ellipse' }))
    expect(() => applyOps(doc, kinds)).toThrow(`ops[${fits}] (updateShape): ${TOO_MUCH_WORK}`)
    const sizes = Array.from({ length: fits + 1 }, (_, at) => update({ shapes: every, fromPhase: doc.phases![last].id, size: { height: 200 + at } }))
    expect(applyOps(doc, sizes).results).toHaveLength(fits + 1)
  })

  it('what a shape that is not named says of later phases is not read', () => {
    const doc = orchardYardThatDiffers()
    let read = 0
    const later = doc.nodes.vat.later
    Object.defineProperty(doc.nodes.vat, 'later', { enumerable: true, get: () => (read++, later) })
    const fail = (message: string): never => {
      throw new Error(message)
    }
    const nothing = (): void => undefined
    const door = { doc, fail, warn: nothing, nameShape: (shape: NodeItem) => shape.id, labelKept: (_: NodeItem, label: string) => label, signFits: nothing, keepPictures: nothing, kindWent: nothing, ownBodyWent: nothing, sayColumns: nothing, barsAmong: () => new Set(), tellWork: nothing } as unknown as ShapeDoor
    editShapesFromPhase(door, { content: doc, diagramId: null }, [doc.nodes.cart], doc.phases![1], { label: 'Barrow' })
    expect(doc.nodes.cart.later).toMatchObject([{ from: SEASONS.summer, label: 'Barrow' }, { from: SEASONS.autumn }])
    expect(read).toBe(0)
  })
})
