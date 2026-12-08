import { produce } from 'immer'
import { describe, expect, it } from 'vitest'
import { DECISION_LIMITS, HIGHEST_NUMBER, TABLE_FULL, aboutReader, addDecision, changeDecision, decisionTable, decisionsHere, decisionsOf, removeDecision, tagOf, takesNoDecision, takesNoneSays } from './decisions'
import { about, drawing, fields } from './decisions.testkit'
import { newSubDiagram } from './diagrams'
import type { ArchDocument } from './types'

const edit = (doc: ArchDocument, recipe: (draft: ArchDocument) => void): ArchDocument => produce(doc, recipe)
const numbers = (doc: ArchDocument): number[] => decisionsOf(doc).map((record) => record.number)

describe('a decision of a drawing', () => {
  it('a drawing that never had one has no table, and the first record is D1', () => {
    const doc = drawing()
    expect(decisionTable(doc)).toBeUndefined()
    const one = edit(doc, (d) => void addDecision(d, 'k1', fields('One gateway')))
    expect(decisionTable(one)).toEqual({ given: 1, records: [{ id: 'k1', number: 1, title: 'One gateway', state: 'decided', about: [] }] })
    expect(tagOf(decisionsOf(one)[0])).toBe('D1')
  })

  it('a number is never used again after a removal', () => {
    let doc = drawing()
    for (const id of ['k1', 'k2', 'k3']) doc = edit(doc, (d) => void addDecision(d, id, fields(id)))
    doc = edit(doc, (d) => removeDecision(d, 'k3'))
    doc = edit(doc, (d) => void addDecision(d, 'k4', fields('k4')))
    expect(numbers(doc)).toEqual([1, 2, 4])
  })

  it('with every record removed the table is kept, and the next record takes one more than the highest ever given', () => {
    let doc = drawing()
    for (const id of ['k1', 'k2', 'k3']) doc = edit(doc, (d) => void addDecision(d, id, fields(id)))
    for (const id of ['k1', 'k2', 'k3']) doc = edit(doc, (d) => removeDecision(d, id))
    expect(decisionTable(doc)).toEqual({ given: 3, records: [] })
    doc = edit(doc, (d) => void addDecision(d, 'k4', fields('k4')))
    expect(numbers(doc)).toEqual([4])
  })

  it('a change keeps the number and writes the parts in the order of a file, leaving out what says nothing', () => {
    let doc = edit(drawing(), (d) => void addDecision(d, 'k1', fields('One gateway')))
    doc = edit(doc, (d) => void changeDecision(d, 'k1', fields('One gateway for all', { on: '2026-11-27', by: 'the room', why: 'Keys in one place', follows: '', considered: [{ what: 'Direct calls', why: '' }] })))
    const [record] = decisionsOf(doc)
    expect(record).toEqual({ id: 'k1', number: 1, title: 'One gateway for all', state: 'decided', why: 'Keys in one place', considered: [{ what: 'Direct calls' }], about: [], by: 'the room', on: '2026-11-27' })
    expect(Object.keys(record)).toEqual(['id', 'number', 'title', 'state', 'why', 'considered', 'about', 'by', 'on'])
    expect(changeDecision(structuredClone(doc), 'nobody', fields('x'))).toBeUndefined()
  })

  it('"replaced by" names another record of the table and only with the state "replaced"; removing that record leaves it naming nothing', () => {
    let doc = edit(drawing(), (d) => void addDecision(d, 'k1', fields('Direct calls')))
    doc = edit(doc, (d) => void addDecision(d, 'k2', fields('One gateway')))
    doc = edit(doc, (d) => void changeDecision(d, 'k1', fields('Direct calls', { state: 'replaced', replacedBy: 'k2' })))
    expect(decisionsOf(doc)[0].replacedBy).toBe('k2')
    expect(decisionsOf(edit(doc, (d) => void changeDecision(d, 'k1', fields('Direct calls', { state: 'replaced', replacedBy: 'k1' }))))[0].replacedBy).toBeUndefined()
    expect(decisionsOf(edit(doc, (d) => void changeDecision(d, 'k1', fields('Direct calls', { state: 'decided', replacedBy: 'k2' }))))[0].replacedBy).toBeUndefined()
    expect(decisionsOf(edit(doc, (d) => removeDecision(d, 'k2')))[0]).toMatchObject({ state: 'replaced' })
    expect(decisionsOf(edit(doc, (d) => removeDecision(d, 'k2')))[0].replacedBy).toBeUndefined()
  })

  it(`refuses record ${DECISION_LIMITS.records + 1} and writes nothing`, () => {
    const doc = structuredClone(drawing())
    for (let n = 0; n < DECISION_LIMITS.records; n++) addDecision(doc, `k${n}`, fields(`Decision ${n}`))
    expect(addDecision(doc, 'over', fields('One too many'))).toBeUndefined()
    expect(decisionTable(doc)).toMatchObject({ given: DECISION_LIMITS.records })
    expect(TABLE_FULL).toContain('200')
    expect(takesNoDecision(doc)).toBe(true)
    expect(takesNoneSays(doc)).toBe(TABLE_FULL)
  })

  it('adds no decision past the highest number that one can have, and writes nothing: the dialog and an operation both add by this', () => {
    const doc = structuredClone(drawing())
    doc.decisions = { given: HIGHEST_NUMBER - 1, records: [] }
    expect(addDecision(doc, 'last', fields('The last'))?.number).toBe(HIGHEST_NUMBER)
    expect(addDecision(doc, 'over', fields('One too many'))).toBeUndefined()
    expect(decisionTable(doc)).toMatchObject({ given: HIGHEST_NUMBER, records: [{ id: 'last', number: HIGHEST_NUMBER }] })
  })

  it('says why a drawing takes no new decision: its last number is given, also where its table is full besides, since a deletion frees no number', () => {
    const lastGiven = 'This drawing has given the highest number that a decision can have (D999999999999999): no decision can be added to it.'
    const doc = structuredClone(drawing())
    expect(takesNoDecision(doc)).toBe(false)
    doc.decisions = { given: HIGHEST_NUMBER - 1, records: [] }
    expect(takesNoDecision(doc)).toBe(false)
    doc.decisions.given = HIGHEST_NUMBER
    expect(takesNoDecision(doc)).toBe(true)
    expect(takesNoneSays(doc)).toBe(lastGiven)
    const full = structuredClone(drawing())
    for (let n = 0; n < DECISION_LIMITS.records; n++) addDecision(full, `k${n}`, fields(`Decision ${n}`))
    full.decisions!.given = HIGHEST_NUMBER
    expect(takesNoneSays(full)).toBe(lastGiven)
  })
})

describe('what a decision is about', () => {
  it('an entry names a shape or a connector of the open diagram with the name it has', () => {
    const doc = drawing()
    expect(about(doc, { node: 'a' })).toEqual({ node: 'a', name: 'Gateway' })
    expect(about(doc, { edge: 'ab' })).toEqual({ edge: 'ab', name: 'calls' })
    doc.edges.ab.label = ''
    expect(about(doc, { edge: 'ab' }).name).toBe('Gateway to Bedrock')
  })

  it('keeps a long name cut by whole letters: 139 letters and an emoji are kept as the 139 letters, with no half of a pair', () => {
    const doc = drawing()
    doc.nodes.a.label = `${'n'.repeat(139)}\u{1f600}`
    expect(about(doc, { node: 'a' }).name).toBe('n'.repeat(139))
    doc.nodes.a.label = `${'n'.repeat(138)}\u{1f600}`
    expect(about(doc, { node: 'a' }).name).toBe(`${'n'.repeat(138)}\u{1f600}`)
  })

  it('an item that is deleted is said gone with the name it had; nothing of that is stored', () => {
    let doc = edit(drawing(), (d) => void addDecision(d, 'k1', fields('One gateway', { about: [about(d, { node: 'a' })] })))
    const [entry] = decisionsOf(doc)[0].about
    expect(aboutReader(doc)(entry)).toEqual({ type: 'shape', id: 'a', diagram: null, name: 'Gateway', live: true })
    doc = edit(doc, (d) => void delete d.nodes.a)
    expect(aboutReader(doc)(decisionsOf(doc)[0].about[0])).toEqual({ type: 'shape', id: 'a', diagram: null, name: 'Gateway', live: false })
    expect(decisionsOf(doc)[0].about[0]).toEqual({ node: 'a', name: 'Gateway' })
  })

  it('an item of a diagram that no shape opens any more is gone too', () => {
    const doc = drawing()
    const inside = newSubDiagram('Inside', 'g_1')
    inside.nodes.in = { ...doc.nodes.c, id: 'in', label: 'Inner', layerId: inside.layers[0].id }
    doc.diagrams = { g_1: inside }
    doc.nodes.a.explodesTo = 'g_1'
    const entry = { node: 'in', diagram: 'g_1', name: 'Inner' }
    expect(aboutReader(doc)(entry).live).toBe(true)
    delete doc.nodes.a.explodesTo
    expect(aboutReader(doc)(entry)).toMatchObject({ live: false, name: 'Inner' })
  })

  it('the records of the open diagram by item: live ones alone, in the order of their numbers', () => {
    const doc = structuredClone(drawing())
    addDecision(doc, 'k1', fields('One', { about: [about(doc, { node: 'a' }), about(doc, { edge: 'ab' })] }))
    addDecision(doc, 'k2', fields('Two', { about: [about(doc, { node: 'a' }), { node: 'gone', name: 'Was here' }, { node: 'a', diagram: 'elsewhere', name: 'Another a' }] }))
    addDecision(doc, 'k3', fields('Whole drawing'))
    changeDecision(doc, 'k1', fields('One', { state: 'replaced', replacedBy: 'k2', about: decisionsOf(doc)[0].about }))
    const here = decisionsHere(doc)
    expect([...here.shapes.keys()]).toEqual(['a'])
    expect(here.shapes.get('a')?.map(tagOf)).toEqual(['D1', 'D2'])
    expect(here.connectors.get('ab')?.map(tagOf)).toEqual(['D1'])
  })
})
