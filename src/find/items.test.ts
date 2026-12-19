import { describe, expect, it } from 'vitest'
import { conceptById, KINDS } from '../model/defaults'
import type { ExplanationBlock } from '../model/types'
import { findItems } from './find'
import { indexItems } from './items'
import { drawingOf, explain, indexOf, SAID, withInside } from './testkit'

/** The items of a drawing as the finder gathers them: what each is called, and every way of saying what it is. */

const kindsSaid = (shape: Parameters<typeof indexOf>[0][number]): string[] => indexOf([shape]).items[0].kinds.map((kind) => kind.said)

describe('the items of a drawing', () => {
  it('are its shapes in the order a person reads them, each by its name on one line', () => {
    const { items } = indexOf([
      { id: 'a', concept: 'database', label: 'Ledger\n  system' },
      { id: 'b', kind: 'text', label: 'A note' },
    ])
    expect(items.map((item) => [item.id, item.name, item.key])).toEqual([
      ['a', 'Ledger system', 'ledger system'],
      ['b', 'A note', 'a note'],
    ])
  })

  it('call a shape with no text by no name, and say what it is', () => {
    const [item] = indexOf([{ id: 'a', concept: 'database', label: '' }]).items
    expect(item).toMatchObject({ name: '', key: '', what: conceptById('database')!.name })
  })

  it('name the layer only where the diagram has several', () => {
    expect(indexOf([{ id: 'a', concept: 'queue' }]).items[0].layer).toBe('')
    expect(indexOf([{ id: 'a', concept: 'queue' }, { id: 'b', concept: 'queue', layerId: 'two' }]).items.map((item) => item.layer)).toEqual(['Layer one', 'Layer two'])
  })

  it('count the shapes whose rows would say the same words, each with its place among them', () => {
    const { items } = indexOf([
      { id: 'a', concept: 'reviewer', label: 'Build' },
      { id: 'b', concept: 'reviewer', label: 'build' },
      { id: 'c', concept: 'reviewer', label: 'Build', layerId: 'two' },
      { id: 'd', concept: 'queue', label: 'Build' },
    ])
    expect(items.map((item) => `${item.id} ${item.nth} of ${item.of}`)).toEqual(['a 1 of 2', 'b 2 of 2', 'c 1 of 1', 'd 1 of 1'])
  })

  it('say of each of several shapes of one name what leads into it: the first such shape in the order a person reads, and nothing of a shape that is the only one of its name', () => {
    const shapes = [
      { id: 'plan', concept: 'queue', label: 'Plan' },
      { id: 'b1', concept: 'reviewer', label: 'Build' },
      { id: 'noName', concept: 'database', label: '' },
      { id: 'b2', concept: 'reviewer', label: 'Build' },
      { id: 'b3', concept: 'reviewer', label: 'Build' },
      { id: 'ship', concept: 'queue', label: 'Ship' },
    ]
    const { items } = indexOf(shapes, [['noName', 'b1'], ['plan', 'b1'], ['noName', 'b2'], ['b2', 'b2'], ['b1', 'ship'], ['plan', 'ship']])
    expect(items.map((item) => `${item.id}: ${item.after}`)).toEqual(['plan: ', 'b1: Plan', `noName: `, `b2: ${conceptById('database')!.name}`, 'b3: ', 'ship: '])
  })
})

describe('what a shape is, in the order a person means it', () => {
  it('a shape of a concept: the concept’s name, its everyday words, the outline of the CONCEPT (never "Artwork"), its family', () => {
    const said = kindsSaid({ id: 'a', concept: 'database', label: 'Ledger' })
    expect(said).toEqual(['Database', 'db', 'sql', 'postgres', KINDS.cylinder.name, conceptById('database')!.group])
    expect(said).not.toContain(KINDS.art.name)
  })

  it('a service of AWS: its name, AWS’s short word, the concept it runs like with that one’s everyday words, AWS’s category', () => {
    const said = kindsSaid({ id: 'a', concept: 'aws-simple-storage-service', label: 'Logs' })
    expect(said.slice(0, 6)).toEqual(['AWS Simple Storage Service', 'S3', 'Storage', 'bucket', 'files', KINDS.box.name])
    expect(kindsSaid({ id: 'a', concept: 'aws-dynamodb' })).toEqual(expect.arrayContaining(['DynamoDB', 'Database', 'db', 'Databases']))
    expect(kindsSaid({ id: 'a', concept: 'aws-simple-notification-service' })).toEqual(expect.arrayContaining(['SNS', 'Queue']))
    expect(kindsSaid({ id: 'a', concept: 'aws-lambda' })).toEqual(expect.arrayContaining(['Lambda', 'Function', 'Compute']))
  })

  it('a shape of no concept: its own outline alone', () => {
    expect(kindsSaid({ id: 'a', kind: 'cylinder', label: 'Tank' })).toEqual([KINDS.cylinder.name])
    expect(kindsSaid({ id: 'a', kind: 'zone', label: 'Edge' })).toEqual([KINDS.zone.name])
    expect(kindsSaid({ id: 'a', kind: 'text', label: 'Words' })).toEqual([KINDS.text.name])
  })
})

describe('the words of the explanation a shape shows', () => {
  const blocks: ExplanationBlock[] = [
    { block: 'heading', runs: [{ text: 'What it holds' }] },
    { block: 'text', runs: [{ text: 'The quokka ' }, { text: 'ledger', strong: true }, { text: '\nof every order.' }] },
    { block: 'picture', alt: 'A zebra crossing' },
    { block: 'list', ordered: false, items: [[{ text: 'Paid' }], [{ text: 'Refunded' }]] },
  ]

  it('are held on one line, as they were written and as they are compared: its headings, its text and its list items, never what a picture shows', () => {
    const doc = drawingOf([{ id: 'a', concept: 'database', label: 'Ledger' }])
    doc.nodes.a.explainedBy = 'x'
    doc.explanations = { x: { id: 'x', blocks } }
    expect(indexItems(doc, SAID).items[0].explained).toEqual({
      said: 'What it holds The quokka ledger of every order. Paid Refunded',
      key: 'what it holds the quokka ledger of every order. paid refunded',
    })
  })

  it('are absent for a shape that shows no explanation, one whose explanation is gone, and one with no words', () => {
    const doc = explain(drawingOf([{ id: 'a', concept: 'queue' }, { id: 'b', concept: 'queue' }, { id: 'c', concept: 'queue' }]), 'b', '  ')
    doc.nodes.c.explainedBy = 'gone'
    expect(indexItems(doc, SAID).items.map((item) => 'explained' in item)).toEqual([false, false, false])
  })
})

describe('the items of the document’s other drawings', () => {
  const FACTORY = () => withInside(drawingOf([{ id: 'a', concept: 'agent', label: 'Always-on agent' }, { id: 'b', concept: 'queue', label: 'Inbox' }]), 'a', 'Inside an agent', [{ id: 'x', concept: 'agent', label: 'Guardrail' }, { id: 'y', concept: 'queue', label: 'Tools' }])

  it('are the shapes of every other drawing, each saying which drawing it is in and the way of shapes there; an item of the open drawing says none', () => {
    const index = indexItems(FACTORY(), SAID)
    expect(index.items.map((item) => [item.id, 'where' in item])).toEqual([['a', false], ['b', false]])
    const where = { diagram: 'inside-a', name: 'Inside an agent', way: ['a'] }
    expect(index.elsewhere.map((item) => [item.id, item.name, item.where])).toEqual([['x', 'Guardrail', where], ['y', 'Tools', where]])
  })

  it('hold the words of the explanation each shows: an explanation is the document’s, in whichever drawing its shape stands', () => {
    const doc = FACTORY()
    doc.diagrams!['inside-a'].nodes.x.explainedBy = 'e'
    doc.explanations = { e: { id: 'e', blocks: [{ block: 'text', runs: [{ text: 'Stops the quokka' }] }] } }
    expect(indexItems(doc, SAID).elsewhere[0].explained?.said).toBe('Stops the quokka')
  })

  it('are none in a document with no diagram inside', () => {
    expect(indexOf([{ id: 'a', concept: 'queue' }]).elsewhere).toEqual([])
  })
})

describe('a sticky note among the items', () => {
  const typed = '# Plan\n\nBuy **fresh** milk at [the shop](https://shop.example/milk)\n\n- call *Ada*'
  const found = (index: ReturnType<typeof indexItems>, words: string): string[] => findItems(index, words, { limit: 10, away: () => false }).rows.map((row) => row.item.id)

  /** The index of one sticky note with these words: a small document, or a plain note. */
  function noteIndex(labelAs?: 'markdown'): ReturnType<typeof indexItems> {
    const doc = drawingOf([{ id: 'n', kind: 'note', label: typed }])
    if (labelAs) doc.nodes.n.labelAs = labelAs
    return indexItems(doc, SAID)
  }

  it('is named by its words on one line, without its marks, where it is a small document', () => {
    const [item] = noteIndex('markdown').items
    expect([item.name, item.key]).toEqual(['Plan Buy fresh milk at the shop - call Ada', 'plan buy fresh milk at the shop - call ada'])
  })

  it('is found by words that wear stars or stand in a link, and not by the address of the link', () => {
    const index = noteIndex('markdown')
    expect([found(index, 'fresh milk'), found(index, 'call ada'), found(index, 'the shop'), found(index, 'shop.example')]).toEqual([['n'], ['n'], ['n'], []])
  })

  it('is named as it was typed, stars and all, where it is a plain note', () => {
    const index = noteIndex()
    expect(index.items[0].name).toBe('# Plan Buy **fresh** milk at [the shop](https://shop.example/milk) - call *Ada*')
    expect([found(index, '**fresh**'), found(index, 'shop.example')]).toEqual([['n'], ['n']])
  })
})
