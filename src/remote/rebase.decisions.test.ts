import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { applyOps } from '../api/ops'
import { addDecision, changeDecision, decisionOf, decisionsOf, HIGHEST_NUMBER, removeDecision, tagOf } from '../model/decisions'
import { createDocument } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { parseDocument, serializeDocument } from '../model/validate'
import { carryOver, decisionsLeft, decisionsRenumbered, rebaseUnsaved } from './rebase'

const ops = (doc: ArchDocument, list: unknown[]): ArchDocument => applyOps(doc, list).doc

/** A drawing of two shapes that has recorded no decision yet. */
function shapesOnly(): ArchDocument {
  const doc = createDocument('Decisions')
  doc.id = 'd_decisions'
  doc.layers[0].id = 'l1'
  doc.groundLayerId = 'l1'
  return ops(doc, [
    { op: 'addShape', kind: 'roundedBox', label: 'A', position: { x: 0, z: 0 } },
    { op: 'addShape', kind: 'roundedBox', label: 'B', position: { x: 400, z: 0 } },
  ])
}

/** The version that the file and the tab last agreed on: the two shapes and the decisions D1 and D2. */
const agreed = (): ArchDocument => ops(shapesOnly(), [{ op: 'setDecision', title: 'first' }, { op: 'setDecision', title: 'second' }])

/** A version as a file hands it over: read from its text by the file's reader, with what the reader said of it. */
function read(doc: ArchDocument): { doc: ArchDocument; warnings: string[] } {
  return parseDocument(JSON.parse(serializeDocument(doc)))
}

const fromFile = (doc: ArchDocument): ArchDocument => read(doc).doc

/** The tab's own version: `doc` with what a person did in the Decisions window, which changes the table by the model's edits. */
function inTab(doc: ArchDocument, change: (draft: ArchDocument) => void): ArchDocument {
  const mine = structuredClone(doc)
  change(mine)
  return mine
}

const records = (title: string, id: string) => (draft: ArchDocument): void => void addDecision(draft, id, { title, state: 'decided', about: [] })

const table = (doc: ArchDocument | null): string => `given ${doc?.decisions?.given}: ${decisionsOf(doc as ArchDocument).map((record) => `${tagOf(record)} ${record.title}`).join(', ')}`

describe('a decision of the person\'s, carried over onto a newer version: a number is given once', () => {
  it('two sides each record a decision at one moment: the person\'s takes the next number, and the file\'s reader keeps both', () => {
    const was = agreed()
    const mine = inTab(was, records('the person\'s', 'dec_mine'))
    const theirs = fromFile(ops(was, [{ op: 'setDecision', title: 'the agent\'s' }]))
    const both = carryOver(was, mine, theirs)
    expect(table(both)).toBe('given 4: D1 first, D2 second, D3 the agent\'s, D4 the person\'s')
    const back = read(both as ArchDocument)
    expect(back.warnings).toEqual([])
    expect(table(back.doc)).toBe(table(both))
    // What the person did not touch is the newer version's own object.
    expect(decisionsOf(both as ArchDocument)[2]).toBe(decisionsOf(theirs)[2])
  })

  it('the newer version recorded two: the person\'s stands above both, and the highest number given is never under a record\'s', () => {
    const was = agreed()
    const mine = inTab(was, records('the person\'s', 'dec_mine'))
    const theirs = fromFile(ops(was, [{ op: 'setDecision', title: 'one' }, { op: 'setDecision', title: 'two' }]))
    const both = carryOver(was, mine, theirs) as ArchDocument
    expect(table(both)).toBe('given 5: D1 first, D2 second, D3 one, D4 two, D5 the person\'s')
    expect(read(both).warnings).toEqual([])
  })

  it('a number that the newer version gave and took away again is still given: the person\'s stands above it', () => {
    const was = agreed()
    const mine = inTab(was, records('the person\'s', 'dec_mine'))
    const theirs = fromFile(ops(was, [{ op: 'setDecision', title: 'given and removed' }, { op: 'removeDecision', decision: 'D3' }]))
    expect(table(theirs)).toBe('given 3: D1 first, D2 second')
    expect(table(carryOver(was, mine, theirs))).toBe('given 4: D1 first, D2 second, D4 the person\'s')
  })

  it('the first decision of a drawing, recorded on both sides at one moment: the person\'s is D2', () => {
    const none = shapesOnly()
    const mine = inTab(none, records('the person\'s', 'dec_mine'))
    const theirs = fromFile(ops(none, [{ op: 'setDecision', title: 'the agent\'s' }]))
    expect(table(carryOver(none, mine, theirs))).toBe('given 2: D1 the agent\'s, D2 the person\'s')
  })

  it('several decisions of the person\'s keep their order, in every step of the history; no step holds one under a number that the newer version gave', () => {
    const synced = agreed()
    const step = inTab(synced, records('the person\'s first', 'dec_a'))
    const live = inTab(step, records('the person\'s second', 'dec_b'))
    const theirs = fromFile(ops(synced, [{ op: 'setDecision', title: 'the agent\'s' }]))
    const { past, doc } = rebaseUnsaved([synced, step], synced, live, theirs) as { past: ArchDocument[]; doc: ArchDocument }
    expect(past.map(table)).toEqual([
      'given 2: D1 first, D2 second',
      'given 3: D1 first, D2 second, D3 the agent\'s',
      'given 4: D1 first, D2 second, D3 the agent\'s, D4 the person\'s first',
    ])
    expect(table(doc)).toBe('given 5: D1 first, D2 second, D3 the agent\'s, D4 the person\'s first, D5 the person\'s second')
    expect(read(doc).warnings).toEqual([])
  })

  it('a decision whose number the newer version has not given keeps it, and so does one that the newer version holds', () => {
    const was = agreed()
    const mine = inTab(was, records('the person\'s', 'dec_mine'))
    // The newer version took an older decision away and moved a shape: it gave no number.
    const theirs = fromFile(ops(was, [{ op: 'removeDecision', decision: 'D1' }, { op: 'updateShape', shape: 'A', position: { x: 60, z: 0 } }]))
    const both = carryOver(was, mine, theirs) as ArchDocument
    expect(table(both)).toBe('given 3: D2 second, D3 the person\'s')
    expect(both.nodes.n1.position).toEqual({ x: 60, z: 0 })
    // The person wrote a new title onto a decision of the file while the newer version recorded one more.
    const second = decisionsOf(was)[1]
    const retitled = inTab(was, (draft) => void changeDecision(draft, second.id, { ...second, title: 'second, said better' }))
    const more = fromFile(ops(was, [{ op: 'setDecision', title: 'the agent\'s' }]))
    expect(table(carryOver(was, retitled, more))).toBe('given 3: D1 first, D2 second, said better, D3 the agent\'s')
  })

  it('"Replaced by" names a record by its id: it names the person\'s decision under its new number too', () => {
    const was = agreed()
    const first = decisionsOf(was)[0]
    const mine = inTab(was, (draft) => {
      records('the person\'s', 'dec_mine')(draft)
      changeDecision(draft, first.id, { ...first, state: 'replaced', replacedBy: 'dec_mine' })
    })
    const theirs = fromFile(ops(was, [{ op: 'setDecision', title: 'the agent\'s' }]))
    const back = read(carryOver(was, mine, theirs) as ArchDocument)
    expect(back.warnings).toEqual([])
    expect(tagOf(decisionOf(back.doc, 'dec_mine')!)).toBe('D4')
    expect(decisionOf(back.doc, first.id)).toMatchObject({ number: 1, state: 'replaced', replacedBy: 'dec_mine' })
  })

  it('the person also moved a shape and took a decision of their own away again: all of it is carried', () => {
    const was = agreed()
    const mine = inTab(ops(was, [{ op: 'updateShape', shape: 'B', position: { x: 460, z: 30 } }]), (draft) => {
      records('recorded and removed', 'dec_gone')(draft)
      removeDecision(draft, 'dec_gone')
      records('the person\'s', 'dec_mine')(draft)
    })
    expect(table(mine)).toBe('given 4: D1 first, D2 second, D4 the person\'s')
    const theirs = fromFile(ops(was, [{ op: 'setDecision', title: 'the agent\'s' }]))
    const both = carryOver(was, mine, theirs) as ArchDocument
    // D4 is above every number that the newer version gave: it stays D4.
    expect(table(both)).toBe('given 4: D1 first, D2 second, D3 the agent\'s, D4 the person\'s')
    expect(both.nodes.n2.position).toEqual({ x: 460, z: 30 })
    expect(read(both).warnings).toEqual([])
  })

  it('names the two numbers of each decision that took another one, in their order, and none that kept its own', () => {
    const was = agreed()
    const mine = inTab(was, (draft) => {
      records('the person\'s first', 'dec_a')(draft)
      records('the person\'s second', 'dec_b')(draft)
    })
    const theirs = fromFile(ops(was, [{ op: 'setDecision', title: 'the agent\'s' }]))
    expect(decisionsRenumbered(mine, carryOver(was, mine, theirs) as ArchDocument)).toEqual([{ was: 3, now: 4 }, { was: 4, now: 5 }])
    const moved = fromFile(ops(was, [{ op: 'updateShape', shape: 'A', position: { x: 60, z: 0 } }]))
    expect(decisionsRenumbered(mine, carryOver(was, mine, moved) as ArchDocument)).toEqual([])
  })

  it('the page of the API says what becomes of a decision that both sides recorded at one moment', () => {
    const page = readFileSync(new URL('../../docs/api.md', import.meta.url), 'utf8').replace(/\s+/g, ' ')
    expect(page).toContain(
      'A decision that the person recorded in the same moment as the other side takes the next number, for a decision\'s number is given once, and the tab says both numbers; where the drawing has given the highest number that a decision can have, that decision alone is not kept, and the tab says so.',
    )
  })
})

describe('at the highest number that a decision can have', () => {
  /** The drawing has given all numbers but the last one: by a file written by hand. */
  function nearlyAll(): ArchDocument {
    const doc = agreed()
    doc.decisions!.given = HIGHEST_NUMBER - 1
    return doc
  }

  it('both sides take the last number: the person\'s decision alone is not carried over, the rest of their work is', () => {
    const was = nearlyAll()
    const mine = inTab(ops(was, [{ op: 'updateShape', shape: 'B', position: { x: 460, z: 30 } }]), records('the person\'s', 'dec_mine'))
    const theirs = fromFile(ops(was, [{ op: 'setDecision', title: 'the agent\'s' }]))
    const both = carryOver(was, mine, theirs) as ArchDocument
    expect(table(both)).toBe(`given ${HIGHEST_NUMBER}: D1 first, D2 second, D${HIGHEST_NUMBER} the agent's`)
    expect(both.nodes.n2.position).toEqual({ x: 460, z: 30 })
    expect(read(both).warnings).toEqual([])
    expect(decisionsLeft(was, mine, both).map((record) => record.title)).toEqual(['the person\'s'])
  })

  it('nothing is said to be left where every decision of the person\'s found a number, or where the newer version took one away', () => {
    const was = agreed()
    const mine = inTab(was, records('the person\'s', 'dec_mine'))
    const theirs = fromFile(ops(was, [{ op: 'setDecision', title: 'the agent\'s' }, { op: 'removeDecision', decision: 'D1' }]))
    const both = carryOver(was, mine, theirs) as ArchDocument
    expect(table(both)).toBe('given 4: D2 second, D3 the agent\'s, D4 the person\'s')
    expect(decisionsLeft(was, mine, both)).toEqual([])
  })
})
