import { produce } from 'immer'
import { describe, expect, it } from 'vitest'
import { CONCEPT_DEFAULTS } from '../../model/factory'
import type { ArchDocument } from '../../model/types'
import { FACTORY_LIMITS, parseDocument, serializeDocument } from '../../model/validate'
import { loadSample, SAMPLES } from '../../samples'
import { readFactory } from '../engine'
import { adviseFactory } from './advice'
import { canBeMarked, intendedForAll } from './intendedForAll'
import type { IntendedForAll } from './intendedForAll'
import { seedNurseryDoc, ROOT_FACTS } from './intendedForAll.testkit'
import { intendedFact, nodeOf } from './read'
import type { Finding } from './types'

/* Every row of a list marked as intended at once, on "Seed nursery" (./intendedForAll.testkit) and on every example. */

const listOf = (doc: ArchDocument): Finding[] => adviseFactory(doc, readFactory(doc))
const askAll = (doc: ArchDocument, list: readonly Finding[] = listOf(doc)): IntendedForAll => intendedForAll(doc, readFactory(doc), list)

/** A copy of the document with the writes laid, each by its reference. */
function laid(doc: ArchDocument, answer: IntendedForAll): ArchDocument {
  return produce(doc, (draft) => {
    for (const { at, facts } of answer.writes) {
      const node = nodeOf(draft, at)
      if (!node) throw new Error(`No shape ${at.node}`)
      node.factory = { ...node.factory, facts: { ...facts } }
    }
  })
}

function frozen<T>(value: T): T {
  if (typeof value === 'object' && value !== null && !Object.isFrozen(value)) {
    Object.freeze(value)
    for (const part of Object.values(value)) frozen(part)
  }
  return value
}

/** So many facts of a person's own on a shape. */
function manyFacts(count: number): Record<string, string> {
  return Object.fromEntries(Array.from({ length: count }, (_, at) => [`note${at + 1}`, 'kept']))
}

function withFactsAtPotter(count: number): ArchDocument {
  const doc = seedNurseryDoc()
  doc.nodes.potter.factory = { facts: manyFacts(count) }
  return doc
}

describe('marking every row of a list as intended', () => {
  it('lists Seed nursery with rows of all three levels, in the main diagram and inside a shape', () => {
    const list = listOf(seedNurseryDoc())
    expect(new Set(list.map((one) => one.level))).toEqual(new Set(['error', 'warning', 'hint']))
    expect(list.some((one) => one.intendedAt?.diagram === 'potting')).toBe(true)
    expect(list.some((one) => one.intendedAt !== null && one.intendedAt.diagram === undefined)).toBe(true)
  })

  it('marks every row under the two lower levels and leaves each row that will not run', () => {
    const doc = seedNurseryDoc()
    const list = listOf(doc)
    const answer = askAll(doc, list)
    const wontRun = list.filter((one) => one.level === 'error').map((one) => one.id)
    expect(wontRun.length).toBeGreaterThan(0)
    expect(answer.left).toEqual(wontRun)
    expect(answer.marked).toBe(list.length - wontRun.length)
    expect(answer.writes.some((write) => write.at.diagram === 'potting')).toBe(true)
  })

  it('with the writes laid, the list holds none of the rows that were marked and still each that was left', () => {
    const doc = seedNurseryDoc()
    const list = listOf(doc)
    const answer = askAll(doc, list)
    const again = listOf(laid(doc, answer)).map((one) => one.id)
    expect(again).toEqual(answer.left)
  })

  it('keeps every other fact of a shape to the letter', () => {
    const doc = seedNurseryDoc()
    const next = laid(doc, askAll(doc))
    const { facts, ...others } = next.nodes.roots.factory ?? {}
    expect(facts).toEqual({ ...ROOT_FACTS, [intendedFact('badEndsHere')]: 'yes' })
    expect(others).toEqual({})
    // What is stored about a run beside the facts stays as it was.
    expect(next.nodes.trowel.factory).toEqual({ role: 'none' })
  })

  it('writes the usual facts of its kind beside the mark on a shape that stored none', () => {
    const doc = seedNurseryDoc()
    expect(doc.nodes.gauge.factory).toBeUndefined()
    const write = askAll(doc).writes.find((one) => one.at.node === 'gauge')
    expect(write?.facts).toEqual({ ...CONCEPT_DEFAULTS.monitoring?.facts, [intendedFact('unreached')]: 'yes' })
  })

  it('marks no idea of a list that is handed in without its ideas', () => {
    const doc = seedNurseryDoc()
    const list = listOf(doc)
    const ideas = list.filter((one) => one.level === 'hint')
    expect(ideas.length).toBeGreaterThan(0)
    const answer = askAll(doc, list.filter((one) => one.level !== 'hint'))
    const again = listOf(laid(doc, answer)).map((one) => one.id)
    for (const idea of ideas) expect(again, idea.id).toContain(idea.id)
    expect(answer.marked).toBe(list.filter((one) => one.level === 'warning').length)
  })

  it('never marks a row that has no fix to mark it, whatever its level', () => {
    const doc = seedNurseryDoc()
    const bare = listOf(doc).map((one) => ({ ...one, fixes: one.fixes.filter((fix) => fix.id !== 'intended') }))
    expect(bare.some(canBeMarked)).toBe(false)
    expect(askAll(doc, bare)).toEqual({ writes: [], marked: 0, left: bare.map((one) => one.id) })
  })

  it('gives a shape that holds as many facts as a file keeps no mark, and its rows stay', () => {
    const doc = withFactsAtPotter(FACTORY_LIMITS.facts)
    const list = listOf(doc)
    const atPotter = list.filter((one) => one.all.some((ref) => 'node' in ref && ref.node === 'potter'))
    expect(atPotter.length).toBeGreaterThan(0)
    const answer = askAll(doc, list)
    expect(answer.writes.some((write) => write.at.node === 'potter')).toBe(false)
    for (const row of atPotter) expect(answer.left, row.id).toContain(row.id)
  })

  it('counts the room as the marks are laid: of two rows at a shape with room for one fact, one is marked', () => {
    const doc = withFactsAtPotter(FACTORY_LIMITS.facts - 1)
    const list = listOf(doc)
    const atPotter = list.filter((one) => one.intendedAt?.node === 'potter' && one.intendedAt.diagram === undefined)
    expect(atPotter.map((one) => one.code)).toEqual(['badEndsHere', 'wayInNotSaid'])
    expect(atPotter.every(canBeMarked)).toBe(true)
    const answer = askAll(doc, list)
    expect(answer.left).toContain(atPotter[1].id)
    expect(answer.left).not.toContain(atPotter[0].id)
    const write = answer.writes.find((one) => one.at.node === 'potter')
    expect(write?.facts).toEqual({ ...manyFacts(FACTORY_LIMITS.facts - 1), [intendedFact('badEndsHere')]: 'yes' })
  })

  it('holds no write where nothing can be marked', () => {
    const doc = seedNurseryDoc()
    expect(askAll(doc, [])).toEqual({ writes: [], marked: 0, left: [] })
    const wontRun = listOf(doc).filter((one) => one.level === 'error')
    expect(askAll(doc, wontRun)).toEqual({ writes: [], marked: 0, left: wontRun.map((one) => one.id) })
  })

  it('leaves the document it is handed the same to the letter', () => {
    const doc = seedNurseryDoc()
    const before = JSON.stringify(doc)
    const list = listOf(doc)
    askAll(frozen(doc), list)
    expect(JSON.stringify(doc)).toBe(before)
  })

  it('is saved and opened again with every mark, in the main diagram and inside a shape, and no repair', () => {
    const doc = seedNurseryDoc()
    const answer = askAll(doc)
    const opened = parseDocument(JSON.parse(serializeDocument(laid(doc, answer))))
    expect(opened.repairs).toBe(0)
    expect(opened.warnings).toEqual([])
    expect(answer.writes.some((write) => write.at.diagram === 'potting')).toBe(true)
    for (const { at, facts } of answer.writes) expect(nodeOf(opened.doc, at)?.factory?.facts, at.node).toEqual(facts)
    expect(listOf(opened.doc).map((one) => one.id)).toEqual(answer.left)
  })

  it('writes nothing for a row whose shape is gone or that has the mark already, and does not count it', () => {
    const doc = seedNurseryDoc()
    const list = listOf(doc)
    const all = askAll(doc, list)
    const since = produce(doc, (draft) => {
      delete draft.nodes.gauge
      draft.nodes.roots.factory = { facts: { ...ROOT_FACTS, [intendedFact('badEndsHere')]: 'yes' } }
    })
    const answer = intendedForAll(since, readFactory(doc), list)
    expect(answer.marked).toBe(all.marked - 2)
    expect(answer.writes.some((write) => write.at.node === 'gauge' || write.at.node === 'roots')).toBe(false)
    expect(answer.left).toEqual(expect.arrayContaining(['unreached:*', 'badEndsHere:roots:failed']))
  })
})

describe('every example with every row of its list marked as intended', () => {
  for (const sample of SAMPLES) {
    it(`${sample.id}: no marked row is listed again, and the saved copy opens with every mark and no repair`, () => {
      const doc = loadSample(sample.id) as ArchDocument
      const list = listOf(doc)
      const answer = askAll(doc, list)
      expect(answer.marked + answer.left.length).toBe(list.length)
      const next = laid(doc, answer)
      const again = new Set(listOf(next).map((one) => one.id))
      for (const row of list) if (!answer.left.includes(row.id)) expect(again.has(row.id), row.id).toBe(false)

      const opened = parseDocument(JSON.parse(serializeDocument(next)))
      expect(opened.repairs).toBe(0)
      expect(opened.warnings).toEqual([])
      for (const { at, facts } of answer.writes) expect(nodeOf(opened.doc, at)?.factory?.facts, at.node).toEqual(facts)
    })
  }
})
