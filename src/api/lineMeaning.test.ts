import { describe, expect, it } from 'vitest'
import { readFactory, simulate } from '../factory/engine'
import { factoryDoc, scenario, spansOf } from '../factory/engine/testkit'
import { createDocument } from '../model/defaults'
import { resolveEdgeFactory } from '../model/factory'
import type { ArchDocument } from '../model/types'
import { parseDocument, serializeDocument } from '../model/validate'
import { describeChanges } from './diff'
import { OpError } from './fields'
import { applyOps } from './ops'
import { describeDocument } from './outline'

/**
 * An operation says what a connector means (`means` on connect, on updateConnector and in the "set" of
 * updateWhere), in a word of the model's one table (src/model/lineMeaning.ts), or null to take it off.
 */

const BASIC = { interface: 'basic' } as const

/** Two shapes in a zone and one beside it, with one plain connector. */
function drawing(): ArchDocument {
  return applyOps(createDocument('Trust'), [
    { op: 'addShape', kind: 'zone', label: 'Account B', id: 'zone', position: { x: 0, z: 0 }, size: { width: 600, depth: 400 } },
    { op: 'addShape', kind: 'roundedBox', label: 'Role A', id: 'a', position: { x: 800, z: 0 } },
    { op: 'addShape', kind: 'roundedBox', label: 'Role C', id: 'c', position: { x: 800, z: 300 } },
    { op: 'connect', from: 'a', to: 'c', id: 'plain' },
  ]).doc
}

function refusal(doc: ArchDocument, ...ops: unknown[]): string {
  try {
    applyOps(doc, ops)
  } catch (error) {
    expect(error).toBeInstanceOf(OpError)
    return (error as OpError).message
  }
  throw new Error('the batch was taken')
}

/** A text made from code points, so that no row holds a mark that a reader of this file cannot see. */
const marks = (...points: number[]) => String.fromCodePoint(...points)
/** True where a text holds a control character, a mark of direction or a letter of no width as it was sent. */
const raw = (text: string) => [...text].some((letter) => letter < ' ' || [0x7f, 0x200b, 0x202e].includes(letter.codePointAt(0)!))

describe('an operation says what a connector means: the word', () => {
  it.each([{}, BASIC])('connect lays it between two shapes, on a loop and at a zone, and the answer is the one of a connector without it (%j)', (options) => {
    const ops = (means?: string) => [
      { op: 'connect', from: 'a', to: 'c', label: 'may assume', id: 'e1', ...(means ? { means } : {}) },
      { op: 'connect', from: 'a', to: 'a', id: 'e2', ...(means ? { means } : {}) },
      { op: 'connect', from: 'a', to: 'zone', id: 'e3', ...(means ? { means } : {}) },
    ]
    const made = applyOps(drawing(), ops('trusts'), options)
    expect(['e1', 'e2', 'e3'].map((id) => made.doc.edges[id].means)).toEqual(['trusts', 'trusts', 'trusts'])
    expect(made.doc.edges.plain.means).toBeUndefined()
    if (options === BASIC) expect(made.results).toEqual(applyOps(drawing(), ops(), options).results)
  })

  it('connect with a null says nothing', () => {
    const made = applyOps(drawing(), [{ op: 'connect', from: 'c', to: 'a', id: 'e1', means: null }])
    expect('means' in made.doc.edges.e1).toBe(false)
    expect(made.warnings).toEqual([])
  })

  it('updateConnector lays the word on a connector that stands, lays it again with nothing new, and null takes it off', () => {
    const laid = applyOps(drawing(), [{ op: 'updateConnector', connector: 'plain', means: 'trusts' }]).doc
    expect(laid.edges.plain.means).toBe('trusts')
    const again = applyOps(laid, [{ op: 'updateConnector', connector: 'plain', means: 'trusts' }])
    expect(again.doc.edges.plain).toEqual(laid.edges.plain)
    expect(describeChanges(laid, again.doc)).toEqual([])
    const off = applyOps(laid, [{ op: 'updateConnector', connector: 'plain', means: null }]).doc
    expect('means' in off.edges.plain).toBe(false)
    expect(off.edges.plain).toEqual(drawing().edges.plain)
  })

  it('null on a connector that says nothing changes nothing and is no fault', () => {
    const doc = drawing()
    expect(applyOps(doc, [{ op: 'updateConnector', connector: 'plain', means: null }]).doc.edges.plain).toEqual(doc.edges.plain)
  })

  it('the "set" of updateWhere lays it on every connector matched, and null takes it off them', () => {
    const more = applyOps(drawing(), [{ op: 'connect', from: 'c', to: 'a', id: 'back' }]).doc
    const laid = applyOps(more, [{ op: 'updateWhere', connectors: {}, set: { means: 'trusts' } }])
    expect(Object.values(laid.doc.edges).map((edge) => edge.means)).toEqual(['trusts', 'trusts'])
    const off = applyOps(laid.doc, [{ op: 'updateWhere', connectors: { from: 'a' }, set: { means: null } }]).doc
    expect(off.edges.plain.means).toBeUndefined()
    expect(off.edges.back.means).toBe('trusts')
  })

  it('a look and a data flow of a connector that stands stay as they are when it gets the word', () => {
    const doc = drawing()
    const laid = applyOps(doc, [{ op: 'updateConnector', connector: 'plain', means: 'trusts' }]).doc
    expect(laid.edges.plain.style).toEqual(doc.edges.plain.style)
    expect(laid.edges.plain.flow).toEqual(doc.edges.plain.flow)
  })
})

describe('an operation says what a connector means: what is refused, with the whole batch', () => {
  it.each([
    ['connect', { op: 'connect', from: 'a', to: 'c' }, 'means'],
    ['updateConnector', { op: 'updateConnector', connector: 'plain' }, 'means'],
  ])('%s refuses a word that is not of the table, to the letter, and names the words', (_name, op, path) => {
    const doc = drawing()
    expect(refusal(doc, { ...op, means: 'Trusts' })).toContain(`"${path}" must be one of "trusts", not "Trusts". Did you mean "trusts"?`)
    expect(refusal(doc, { ...op, means: 'trusts ' })).toContain(`"${path}" must be one of "trusts", not "trusts ".`)
    expect(refusal(doc, { ...op, means: 5 })).toContain(`"${path}" must be one of "trusts", not 5.`)
    expect(refusal(doc, { ...op, means: ['trusts'] })).toContain(`"${path}" must be one of "trusts", not `)
    expect(refusal(doc, { ...op, means: 'constructor' })).toContain(`"${path}" must be one of "trusts", not "constructor".`)
  })

  it('the "set" of updateWhere refuses it by its path', () => {
    expect(refusal(drawing(), { op: 'updateWhere', connectors: {}, set: { means: 'owns' } })).toContain('"set.means" must be one of "trusts", not "owns".')
  })

  it('an empty or a blank text is refused with the way to take the word off, where null takes it off', () => {
    const doc = drawing()
    expect(refusal(doc, { op: 'updateConnector', connector: 'plain', means: '' })).toContain('"means" must be one of "trusts", not "": send null to take off what the connector means.')
    expect(refusal(doc, { op: 'updateConnector', connector: 'plain', means: '  ' })).toContain('"means" must be one of "trusts", not "  ": send null to take off what the connector means.')
    expect(refusal(doc, { op: 'updateWhere', connectors: {}, set: { means: '' } })).toContain('"set.means" must be one of "trusts", not "": send null to take off what the connector means.')
    // connect has nothing to take off: its refusal is the plain one.
    expect(refusal(doc, { op: 'connect', from: 'a', to: 'c', means: '' })).toContain('"means" must be one of "trusts", not "".')
    expect(refusal(doc, { op: 'connect', from: 'a', to: 'c', means: '' })).not.toContain('send null')
  })

  it('what was sent is said back cut and cleaned', () => {
    const hostile = `trusts${marks(0x1b, 0x5b, 0x32, 0x4a)}${marks(0x202e)}${'x'.repeat(100_000)}`
    const message = refusal(drawing(), { op: 'updateConnector', connector: 'plain', means: hostile })
    expect(message.length).toBeLessThan(600)
    expect(raw(message)).toBe(false)
  })

  it('a batch that is refused after the word was laid writes nothing', () => {
    const doc = drawing()
    const before = JSON.stringify(doc)
    refusal(doc, { op: 'updateConnector', connector: 'plain', means: 'trusts' }, { op: 'updateConnector', connector: 'nobody', means: 'trusts' })
    expect(JSON.stringify(doc)).toBe(before)
  })
})

describe('a rule of updateWhere picks connectors by what they mean', () => {
  /** The drawing with four connectors, two of which say the word. */
  const some = (): ArchDocument =>
    applyOps(drawing(), [
      { op: 'connect', from: 'c', to: 'a', id: 'e2', means: 'trusts' },
      { op: 'connect', from: 'a', to: 'zone', id: 'e3', means: 'trusts' },
      { op: 'connect', from: 'c', to: 'zone', id: 'e4' },
    ], BASIC).doc

  it('one operation colours every connector that means the word, and no other', () => {
    const done = applyOps(some(), [{ op: 'updateWhere', connectors: { means: 'trusts' }, set: { style: { color: 'teal' } } }])
    expect(done.results[0]).toMatchObject({ matched: 2, ids: ['e2', 'e3'] })
    expect(Object.values(done.doc.edges).filter((edge) => edge.style.color !== 'auto').map((edge) => edge.id)).toEqual(['e2', 'e3'])
  })

  it('takes the word in a list and in capitals, and inside "not" picks the connectors that say nothing', () => {
    const doc = some()
    expect(applyOps(doc, [{ op: 'updateWhere', connectors: { means: [' TRUSTS '] }, set: { routing: 'curved' } }]).results[0]).toMatchObject({ matched: 2 })
    expect(applyOps(doc, [{ op: 'updateWhere', connectors: { not: { means: ['Trusts'] } }, set: { routing: 'curved' } }]).results[0]).toMatchObject({ ids: ['plain', 'e4'] })
  })

  it('works in a rule sent with "everywhere"', () => {
    expect(applyOps(some(), [{ op: 'updateWhere', connectors: { means: 'trusts' }, set: { means: null }, everywhere: true }]).results[0]).toMatchObject({ matched: 2 })
  })

  it('refuses a word that is not of the table, null, and an empty list, each by the path of the field', () => {
    const doc = some()
    const set = { routing: 'curved' }
    expect(refusal(doc, { op: 'updateWhere', connectors: { means: 'owns' }, set })).toContain('"connectors.means" "owns" is not one of "trusts".')
    expect(refusal(doc, { op: 'updateWhere', connectors: { means: null }, set })).toContain('"connectors.means" must not be null: leave it out, or match the connectors without "means" through "not"')
    expect(refusal(doc, { op: 'updateWhere', connectors: { means: [] }, set })).toContain('"connectors.means" must be a text or a list of texts (any of them matches), not an empty list.')
  })
})

describe('what a connector means is read back', () => {
  const trusted = (doc = drawing()): ArchDocument => applyOps(doc, [{ op: 'connect', from: 'a', to: 'c', label: 'may assume', id: 'e7', means: 'trusts' }], BASIC).doc

  it('the outline says the word right after the id and the label, and nothing of a connector that says none', () => {
    const outline = describeDocument(trusted())
    expect(outline).toContain('(e7 "may assume", trusts, relation)')
    expect(outline).toContain('(plain)')
    expect(describeDocument(drawing())).not.toContain('trusts')
  })

  it('a label that is the word, or that holds a quotation mark and a bracket, still reads as one connector', () => {
    const doc = applyOps(drawing(), [
      { op: 'connect', from: 'a', to: 'c', label: 'trusts', id: 'e8', means: 'trusts' },
      { op: 'connect', from: 'c', to: 'a', label: 'a "b") (c', id: 'e9', means: 'trusts' },
    ], BASIC).doc
    const outline = describeDocument(doc)
    expect(outline).toContain('(e8 "trusts", trusts, relation)')
    // The row of the connector alone: the id of the document is drawn by chance and may hold the same two letters.
    expect(outline.split('\n').filter((row) => row.includes('(e9 '))).toHaveLength(1)
  })

  it('the lines of what changed say that a connector now means the word, no longer does, and count many', () => {
    const doc = drawing()
    const laid = applyOps(doc, [{ op: 'updateConnector', connector: 'plain', means: 'trusts' }]).doc
    expect(describeChanges(doc, laid)).toEqual(['connector plain now means "trusts"'])
    expect(describeChanges(laid, doc)).toEqual(['connector plain no longer means "trusts"'])
    const many = applyOps(doc, [
      { op: 'connect', from: 'c', to: 'a', id: 'e2' },
      { op: 'connect', from: 'a', to: 'zone', id: 'e3' },
      { op: 'connect', from: 'c', to: 'zone', id: 'e4' },
    ], BASIC).doc
    const all = applyOps(many, [{ op: 'updateWhere', connectors: {}, set: { means: 'trusts' } }]).doc
    expect(describeChanges(many, all)).toEqual(['changed what 4 connectors mean: plain, e2, e3, e4'])
  })

  it('the line of a connector that was added says the word', () => {
    const doc = drawing()
    expect(describeChanges(doc, trusted(doc))).toEqual(['added connector e7 "may assume" from a "Role A" to c "Role C", which means "trusts"'])
  })

  it('the drawing as JSON holds the field, and the file reads back with no repair', () => {
    const text = serializeDocument(trusted())
    expect(JSON.parse(text).edges.e7.means).toBe('trusts')
    const again = parseDocument(JSON.parse(text))
    expect(again.repairs).toBe(0)
    expect(serializeDocument(again.doc)).toBe(text)
  })

  it('a turned connector keeps the word, and so does a copy of two shapes with the connector between them', () => {
    const doc = trusted()
    const turned = applyOps(doc, [{ op: 'updateConnector', connector: 'e7', reverse: true }]).doc.edges.e7
    expect(turned.means).toBe('trusts')
    expect([turned.source.nodeId, turned.target.nodeId]).toEqual(['c', 'a'])
    const copied = applyOps(doc, [{ op: 'copyShapes', shapes: ['a', 'c'] }]).doc
    expect(Object.values(copied.edges).filter((edge) => edge.means === 'trusts')).toHaveLength(2)
  })
})

describe('a run reads a connector that says what it means as a relation', () => {
  /** Work starts at "Start", comes to "Tests" and goes on to "Merge"; the connector between them stores no role. */
  const line = (): ArchDocument => applyOps(stored(), [{ op: 'updateConnector', connector: 'onward', factory: null }]).doc
  const stored = (): ArchDocument =>
    factoryDoc(
      [{ id: 'start', label: 'Start', role: 'source', by: 'system' }, { id: 'tests', label: 'Tests', takes: 60 }, { id: 'merge', label: 'Merge', takes: 60 }],
      [
        { id: 'in', from: 'start', to: 'tests' },
        { id: 'onward', from: 'tests', to: 'merge' },
      ],
    )
  const travels = (doc: ArchDocument): number => spansOf(simulate(readFactory(doc), scenario({ load: 'stream', starts: [{ at: { node: 'start' }, when: 0, count: 5 }] })), { at: 'onward', kind: 'move' }).length

  it('nothing travels along it once it has the word, and work travels again when null took the word off', () => {
    const doc = line()
    expect(travels(doc)).toBe(5)
    const laid = applyOps(doc, [{ op: 'updateConnector', connector: 'onward', means: 'trusts' }]).doc
    expect(resolveEdgeFactory(laid, laid.edges.onward).role).toBe('link')
    expect(travels(laid)).toBe(0)
    // The connector kept its look and its data flow, so with the word gone it is the hand-off it was.
    const off = applyOps(laid, [{ op: 'updateConnector', connector: 'onward', means: null }]).doc
    expect(off.edges.onward).toEqual(doc.edges.onward)
    expect(travels(off)).toBe(5)
  })

  it('a role that is stored wins over the word', () => {
    const stored = applyOps(line(), [{ op: 'updateConnector', connector: 'onward', means: 'trusts', factory: { role: 'flow' } }]).doc
    expect(travels(stored)).toBe(5)
    expect(describeDocument(stored)).toContain('trusts')
  })

  it('connect makes it dashed with the head at its end and no data flow for a person who works in AI factory, and plain in Basic', () => {
    const made = applyOps(line(), [{ op: 'connect', from: 'merge', to: 'tests', id: 'e9', means: 'trusts' }]).doc.edges.e9
    expect(made.style).toMatchObject({ dash: 'dashed', arrowStart: 'none', arrowEnd: 'arrow' })
    expect(made.flow?.enabled).toBe(false)
    const basic = applyOps(line(), [{ op: 'connect', from: 'merge', to: 'tests', id: 'e9', means: 'trusts' }], BASIC).doc.edges.e9
    expect(basic.style).toMatchObject({ dash: 'solid', arrowEnd: 'arrow' })
    expect(basic.flow?.enabled).not.toBe(false)
  })

  it('connect with a role beside the word keeps the head at its end for a person who works in Basic, unless the operation says a head', () => {
    const made = (extra: object) => applyOps(line(), [{ op: 'connect', from: 'merge', to: 'tests', id: 'e9', means: 'trusts', ...extra }], BASIC).doc.edges.e9
    // The role's look, dashed where the role is dotted, and the head of every new connector at the end.
    expect(made({ factory: { role: 'link' } }).style).toMatchObject({ dash: 'dashed', arrowStart: 'none', arrowEnd: 'arrow' })
    expect(made({ factory: { role: 'uses' } }).style).toMatchObject({ dash: 'dashed', arrowStart: 'none', arrowEnd: 'arrow' })
    expect(made({ factory: { role: 'call' } }).style).toMatchObject({ dash: 'solid', width: 1.75, arrowEnd: 'arrow' })
    // What the operation says of the look wins, field by field.
    expect(made({ factory: { role: 'link' }, style: { arrowEnd: 'none' } }).style).toMatchObject({ dash: 'dashed', arrowEnd: 'none' })
    expect(made({ factory: { role: 'link' }, style: { dash: 'dotted' } }).style).toMatchObject({ dash: 'dotted', arrowEnd: 'arrow' })
    expect(made({ factory: { role: 'uses' }, style: { arrowEnd: 'dot' } }).style.arrowEnd).toBe('dot')
    // Without the word a role lays its own look, as it always did.
    const plain = applyOps(line(), [{ op: 'connect', from: 'merge', to: 'tests', id: 'e9', factory: { role: 'link' } }], BASIC).doc.edges.e9
    expect(plain.style).toMatchObject({ dash: 'dotted', arrowEnd: 'none' })
  })

  it('connect reads its fields and says its refusals in the order it always did: the role, the points, the word, the amount', () => {
    const said = (extra: object) => refusal(line(), { op: 'connect', from: 'merge', to: 'tests', ...extra })
    expect(said({ factory: { role: 'pipe' }, waypoints: 'here', means: 'loves', value: -1 })).toContain('role')
    expect(said({ factory: { role: 'link' }, waypoints: 'here', means: 'loves', value: -1 })).toContain('waypoints')
    expect(said({ factory: { role: 'link' }, means: 'loves', value: -1 })).toContain('means')
    expect(said({ factory: { role: 'link' }, means: 'trusts', value: -1 })).toContain('value')
  })
})
