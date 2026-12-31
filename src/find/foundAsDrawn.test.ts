import { describe, expect, it } from 'vitest'
import type { ArchDocument, ID } from '../model/types'
import { findElsewhere, findItems } from './find'
import { indexItems } from './items'
import { drawingOf, SAID, withInside } from './testkit'
import { afterName, namedAloud, rowSays } from './words'

/** Shapes that a phase draws by another name than they start with: found by both, and said by the one that is drawn. */

const ALL = { limit: 100, away: () => false }

/** The drawing with some of its shapes drawn by another name. */
const drawnAs = (doc: ArchDocument, names: Record<ID, string>): ArchDocument => ({
  ...doc,
  nodes: Object.fromEntries(Object.entries(doc.nodes).map(([id, node]) => [id, names[id] === undefined ? node : { ...node, label: names[id] }])),
})

const FILE = drawingOf(
  [
    { id: 'check', concept: 'reviewer', label: 'Review' },
    { id: 'store', concept: 'database', label: 'Ledger' },
    { id: 'app', concept: 'function', label: 'Review app' },
    { id: 'plan', concept: 'queue', label: 'Plan' },
  ],
  [['check', 'store']],
)
const index = indexItems(FILE, SAID, drawnAs(FILE, { check: 'Second look' }))
const rows = (typed: string, of = index) => findItems(of, typed, ALL).rows
const said = (typed: string, of = index): string[] => rows(typed, of).map((row) => `${rowSays(row).name}: ${afterName(rowSays(row))}`)

describe('a shape that is drawn by another name than it starts with', () => {
  it('is found by the drawn name, with the typed part marked, and says no other name', () => {
    const [row] = rows('second')
    expect(row).toMatchObject({ item: { id: 'check', name: 'Second look' }, rung: 2, runs: [[0, 6]] })
    expect(row.also).toBeUndefined()
    expect(namedAloud(row)).toBe('Second look, Reviewer')
  })

  it('is found by the name it starts with too, says the drawn one and says the other after “also:”', () => {
    expect(said('review')).toEqual(['Second look: also: Review · Reviewer', 'Review app: Function'])
    expect(rows('review')[0].runs).toEqual([])
  })

  it('by the name it starts with stands under a drawn name that says the typing as well, and over one that says it less well', () => {
    const doc = drawingOf([
      { id: 'inside', kind: 'text', label: 'My audit' },
      { id: 'first', kind: 'text', label: 'Audit' },
      { id: 'now', kind: 'text', label: 'Audit' },
      { id: 'longer', kind: 'text', label: 'Audit room' },
    ])
    const found = rows('audit', indexItems(doc, SAID, drawnAs(doc, { first: 'Desk' })))
    expect(found.map((row) => `${row.item.id} ${row.rung}`)).toEqual(['now 1', 'first 1', 'longer 2', 'inside 3'])
  })

  it('is found by words of either name typed as one', () => {
    expect(rows('secondlook')).toMatchObject([{ item: { id: 'check' }, runs: [[0, 6], [7, 11]] }])
    const doc = drawingOf([{ id: 'desk', kind: 'text', label: 'Audit room' }])
    expect(said('auditroom', indexItems(doc, SAID, drawnAs(doc, { desk: 'Desk' })))).toEqual([expect.stringMatching(/^Desk: also: Audit room/)])
  })

  it('is found by a word of each of its names, and by one of them with a word of what it is', () => {
    expect(said('look review')).toEqual(['Second look: also: Review · Reviewer'])
    const store = indexItems(FILE, SAID, drawnAs(FILE, { store: 'Night store' }))
    expect(said('ledger sql', store)).toEqual(['Night store: also: Ledger, sql · Database'])
  })

  it('is found by nothing more where the two names differ in capitals and spaces alone, or where it starts with none', () => {
    const doc = drawingOf([{ id: 'a', kind: 'text', label: 'Plan' }, { id: 'b', kind: 'text', label: '' }])
    const { items } = indexItems(doc, SAID, drawnAs(doc, { a: 'plan ', b: 'Named now' }))
    expect(items.map((item) => item.startsAs)).toEqual([undefined, undefined])
  })

  it('is said by the drawn name where it tells two shapes of one name apart, and is counted among those of that name', () => {
    const doc = drawingOf(
      [{ id: 'check', kind: 'text', label: 'Review' }, { id: 'one', concept: 'queue', label: 'Wait' }, { id: 'two', concept: 'queue', label: 'Later' }],
      [['check', 'two']],
    )
    const { items } = indexItems(doc, SAID, drawnAs(doc, { check: 'Second look', two: 'Wait' }))
    expect(items.map((item) => `${item.name} ${item.nth} of ${item.of} ${item.after}`.trim())).toEqual(['Second look 1 of 1', 'Wait 1 of 2', 'Wait 2 of 2 Second look'])
  })

  it('leaves the other drawings as the file has them', () => {
    const doc = withInside(drawingOf([{ id: 'top', kind: 'text', label: 'Top' }]), 'top', 'Inner', [{ id: 'deep', kind: 'text', label: 'Deep' }])
    const both = indexItems(doc, SAID, drawnAs(doc, { top: 'Roof' }))
    expect(both.elsewhere).toEqual(indexItems(doc, SAID).elsewhere)
    expect(findElsewhere(both, 'deep', 5).rows).toHaveLength(1)
  })
})
