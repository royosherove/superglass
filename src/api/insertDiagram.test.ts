import { describe, expect, it } from 'vitest'
import { createDocument } from '../model/defaults'
import type { ArchDocument, DiagramContent } from '../model/types'
import { LIMITS, parseDocument, serializeDocument } from '../model/validate'
import { applyOps, TOO_MUCH_WORK } from './ops'
import type { ApplyResult } from './ops'
import type { Originals } from './originals'
import { SENT_DRAWING } from './testing/opExamples'

const drawn = (name: string, ops: unknown[]): ArchDocument => applyOps(createDocument(name), ops).doc

/** A bakery of three levels, whose ids are those that a street has too. */
const bakery = (more: unknown[] = []): ArchDocument =>
  drawn('Our bakery', [
    { op: 'addShape', kind: 'box', label: 'Counter' },
    { op: 'addShape', kind: 'box', label: 'Oven' },
    { op: 'connect', from: 'Counter', to: 'Oven' },
    { op: 'createSubDiagram', shape: 'Oven', name: 'In the oven' },
    { op: 'addShape', kind: 'box', label: 'Dough', diagram: 'g1' },
    { op: 'createSubDiagram', shape: 'Dough', name: 'In the dough', diagram: 'g1' },
    { op: 'addShape', kind: 'box', label: 'Flour', diagram: 'g2' },
    ...more,
  ])

const street = (more: unknown[] = []): ArchDocument =>
  drawn('Street', [{ op: 'addShape', kind: 'box', label: 'Bread' }, { op: 'addShape', kind: 'box', label: 'Milk' }, { op: 'connect', from: 'Bread', to: 'Milk' }, ...more])

const withThem = (read: Record<string, ArchDocument>, more: Partial<Originals> = {}): Originals => ({ itself: 'street', read: new Map(Object.entries(read).map(([id, doc]) => [id, { doc }])), there: [], ...more })
const INTO_BREAD = { op: 'insertDiagram', from: 'bakery', shape: 'Bread' }

const put = (ops: unknown[], doc = street(), originals: Originals | null = withThem({ bakery: bakery() })): ApplyResult => applyOps(doc, ops, { originals: originals ?? undefined })
const refusal = (ops: unknown[], doc = street(), originals: Originals | null = withThem({ bakery: bakery() })): string => {
  try {
    applyOps(doc, ops, { originals: originals ?? undefined })
  } catch (error) {
    return (error as Error).message
  }
  return 'nothing was refused'
}
const labels = (content: DiagramContent | undefined): string[] => Object.values(content?.nodes ?? {}).map((node) => node.label)
const later = (doc: ArchDocument, ops: unknown[]): ArchDocument => applyOps(doc, ops).doc

describe('insertDiagram', () => {
  it('puts a copy of a diagram of the workspace inside a shape, with every level, and says where to go on', () => {
    const { doc, results, warnings } = put([INTO_BREAD])
    expect(results).toEqual([
      {
        op: 'insertDiagram',
        id: 'g1',
        ids: ['g2', 'g3'],
        say: 'Put a copy of "Our bakery" (bakery) inside "Bread" (n1) as g1: 4 shapes, 1 connector and 2 diagrams further in (g2, g3). Its shapes keep the ids they have in bakery: operations on them take "diagram": "g1".',
      },
    ])
    expect(warnings).toEqual([])
    expect(doc.nodes.n1.explodesTo).toBe('g1')
    expect([doc.diagrams?.g1.name, labels(doc.diagrams?.g1)]).toEqual(['Our bakery', ['Counter', 'Oven']])
    expect([labels(doc.diagrams?.g2), labels(doc.diagrams?.g3)]).toEqual([['Dough'], ['Flour']])
    const read = parseDocument(serializeDocument(doc))
    expect([read.warnings, serializeDocument(read.doc)]).toEqual([[], serializeDocument(doc)])
  })

  it('takes a file name for the id, a name and an id for the copy, and works in it in the same batch', () => {
    const { doc, results } = put([
      { ...INTO_BREAD, from: './bakery.superglass.json', name: 'Behind the counter', id: 'ovens' },
      { op: 'addShape', kind: 'box', label: 'Till', diagram: 'ovens' },
      { op: 'addShape', kind: 'box', label: 'Egg' },
    ])
    expect(results[0].say).toMatch(/^Put a copy of "Our bakery" \(bakery\) inside "Bread" \(n1\) as ovens, "Behind the counter": /)
    expect(doc.diagrams?.ovens.name).toBe('Behind the counter')
    // Ids that the copy brought are in use from then on.
    expect([results[1].id, results[2].id]).toEqual(['n5', 'n6'])
    expect(labels(doc.diagrams?.ovens)).toEqual(['Counter', 'Oven', 'Till'])
  })

  it('takes a whole drawing in the place of a name, read as a file is, also where there is no workspace', () => {
    const { doc, results, warnings } = put([{ op: 'insertDiagram', document: JSON.parse(serializeDocument(parseDocument(SENT_DRAWING).doc)), shape: 'Milk' }], street(), null)
    expect(warnings).toEqual([])
    expect(labels(doc.diagrams?.g1)).toEqual(['Till', 'Shelf'])
    expect(results[0].say).toBe('Put a copy of "Stall" inside "Milk" (n2) as g1: 2 shapes and 1 connector. Its shapes keep the ids they have there: operations on them take "diagram": "g1".')
    expect(put([{ op: 'insertDiagram', document: SENT_DRAWING, shape: 'Milk' }]).warnings[0]).toMatch(/^ops\[0\] \(insertDiagram\): in "document": Layer "l1": filled in the missing/)
    expect(refusal([{ op: 'insertDiagram', document: { nodes: 'none' }, shape: 'Milk' }])).toMatch(/^ops\[0\] \(insertDiagram\): "document" could not be read: /)
  })

  it('puts one original into several shapes, each copy with diagrams of its own', () => {
    const { doc, results } = put([INTO_BREAD, { ...INTO_BREAD, shape: 'Milk' }])
    expect(results.map(({ id, ids }) => [id, ids])).toEqual([['g1', ['g2', 'g3']], ['g4', ['g5', 'g6']]])
    expect(Object.keys(doc.diagrams!)).toHaveLength(6)
  })

  it('goes into a shape of a diagram further in', () => {
    const { doc } = put([INTO_BREAD, { ...INTO_BREAD, shape: 'Flour', diagram: 'g3' }])
    expect(doc.diagrams?.g3.nodes.n4.explodesTo).toBe('g4')
  })

  it('leaves the original as it was, whatever the batch does to the copy', () => {
    const original = bakery()
    const before = serializeDocument(original)
    put([INTO_BREAD, { op: 'updateWhere', everywhere: true, shapes: {}, set: { style: { fill: 'teal' } } }, { op: 'removeShape', shape: 'Oven', diagram: 'g1' }], street(), withThem({ bakery: original }))
    expect(serializeDocument(original)).toBe(before)
  })
})

describe('insertDiagram on a shape that has a diagram inside', () => {
  const FULL = [{ op: 'createSubDiagram', shape: 'Bread', name: 'Baskets' }, { op: 'addShape', kind: 'box', label: 'Basket', diagram: 'g1' }]

  it('takes the place of an empty one, and says so', () => {
    const { doc, results, warnings } = put([{ op: 'createSubDiagram', shape: 'Bread', name: 'Baskets' }, INTO_BREAD])
    expect(Object.keys(doc.diagrams!)).toEqual(['g2', 'g3', 'g4'])
    expect(results[1].say).toContain(' It took the place of "Baskets" (g1), which is gone.')
    expect(results[0].say).toBeUndefined()
    expect(warnings).toEqual([])
  })

  it('is refused where that one holds shapes, and "replace" puts the copy in its place', () => {
    const doc = street(FULL)
    expect(refusal([INTO_BREAD], doc)).toBe('ops[0] (insertDiagram): "Bread" (n1) has a diagram inside already, "Baskets" (g1), with 1 shape. "replace": true puts the copy in its place.')
    const { doc: after, results, warnings } = put([{ ...INTO_BREAD, replace: true }], doc)
    expect(Object.keys(after.diagrams!)).toEqual(['g2', 'g3', 'g4'])
    expect(results[0].say).toContain(' It took the place of "Baskets" (g1), which is gone with its 1 shape.')
    expect(warnings).toEqual([])
  })

  it('leaves that one to the other shapes that open it', () => {
    const doc = street([...FULL, { op: 'linkSubDiagram', shape: 'Milk', to: 'g1' }])
    expect(refusal([INTO_BREAD], doc)).toContain(' Only this shape changes: 1 other shape still opens g1.')
    const { doc: after, results } = put([{ ...INTO_BREAD, replace: true }], doc)
    expect(after.nodes.n2.explodesTo).toBe('g1')
    expect(results[0].say).toContain(' 1 other shape still opens "Baskets" (g1).')
  })

  it('takes out what a story and a connector said of the one that is gone', () => {
    const doc = street([
      ...FULL,
      { op: 'addShape', kind: 'box', label: 'Loaf', diagram: 'g1' },
      { op: 'connect', from: 'Basket', to: 'Loaf', diagram: 'g1' },
      { op: 'updateConnector', connector: 'e1', fromInside: 'Basket' },
      { op: 'setScenario', scenario: 'Morning', steps: [{ say: 'A basket', diagram: 'g1', hop: { from: 'Basket', to: 'Loaf' } }] },
    ])
    expect(doc.edges.e1.source.inside).toBe('n3')
    expect(JSON.stringify(doc.factory?.scenarios)).toContain('"diagram":"g1"')
    const { doc: after, results } = put([{ ...INTO_BREAD, replace: true }], doc)
    expect(after.edges.e1.source.inside).toBeUndefined()
    expect(results[0].say).toContain(' which is gone with its 2 shapes. 1 thing that the stories said of it went too. ')
    expect(results[0].say).toMatch(/ 1 connector no longer says where it comes out\.$/)
    expect(JSON.stringify(after.factory?.scenarios)).not.toContain('"diagram":"g1"')
    expect(parseDocument(serializeDocument(after)).warnings).toEqual([])
  })

  it('counts what the stories lose and the explanations that nothing else shows, and counts nothing that stays', () => {
    const explained = [{ op: 'updateShape', diagram: 'g1', shape: 'Basket', explanation: 'Woven by hand.' }, { op: 'updateShape', shape: 'Milk', explanation: 'From the farm.' }]
    const said = (more: unknown[], replace = { ...INTO_BREAD, replace: true }): string => put([replace], street([...FULL, ...more])).results[0].say ?? ''
    expect(said(explained)).toContain(' which is gone with its 1 shape. 1 explanation that only its shapes showed went too.')
    const told = { op: 'setScenario', scenario: 'Morning', steps: [{ say: 'A basket', shows: [{ node: 'Basket', diagram: 'g1' }] }, { say: 'Another', shows: [{ node: 'Basket', diagram: 'g1' }] }] }
    expect(said([...explained, told])).toContain(' 2 things that the stories said of it and 1 explanation that only its shapes showed went too.')
    expect(said([{ op: 'updateShape', shape: 'Milk', explanation: 'From the farm.' }])).not.toContain(' went too')
    expect(said([...explained, told, { op: 'linkSubDiagram', shape: 'Milk', to: 'g1' }])).not.toContain(' went too')
  })
})

describe('what an answer of insertDiagram says of the original', () => {
  it('counts the stories, the decisions and the movies that stay behind', () => {
    const original = bakery([
      { op: 'setScenario', scenario: 'Morning', steps: [{ say: 'Open the door' }] },
      { op: 'setScenario', scenario: 'Evening', steps: [{ say: 'Close the door' }] },
      { op: 'setDecision', title: 'One oven' },
    ])
    expect(put([INTO_BREAD], street(), withThem({ bakery: original })).results[0].say).toContain(' Not copied: 2 stories and 1 decision. They stay in the original.')
    const one = bakery([{ op: 'setDecision', title: 'One oven' }])
    expect(put([INTO_BREAD], street(), withThem({ bakery: one })).results[0].say).toContain(' Not copied: 1 decision. It stays in the original.')
  })

  it('names the phase that it is copied as of, and how another is taken', () => {
    const original = bakery([{ op: 'setPhase', name: 'Today' }, { op: 'setPhase', name: 'After' }, { op: 'addShape', kind: 'box', label: 'Second oven', phase: 'After' }])
    const originals = withThem({ bakery: original })
    const first = put([INTO_BREAD], street(), originals)
    expect(first.results[0].say).toContain(' The copy shows "Our bakery" as of its phase "Today". For another: "phase": "After".')
    expect(labels(first.doc.diagrams?.g1)).not.toContain('Second oven')
    const asked = put([{ ...INTO_BREAD, phase: 'after' }], street(), originals)
    expect(asked.results[0].say).not.toContain('as of its phase')
    expect(labels(asked.doc.diagrams?.g1)).toContain('Second oven')
    expect(refusal([{ ...INTO_BREAD, phase: 'Aftr' }], street(), originals)).toBe('ops[0] (insertDiagram): "phase" "Aftr" is no phase of "Our bakery". Did you mean "After"? Its phases: "Today", "After".')
    expect(refusal([{ ...INTO_BREAD, phase: 'Now' }])).toBe('ops[0] (insertDiagram): "phase" "Now" is no phase of "Our bakery". It has no phases: leave "phase" out.')
  })

  it('takes a name and a phase without their control characters, so that the file reads back with nothing to say', () => {
    const escape = String.fromCharCode(27)
    const original = bakery([{ op: 'setPhase', name: 'Today' }, { op: 'setPhase', name: 'After' }])
    const { doc } = put([{ ...INTO_BREAD, name: `${escape}[2JOvens${String.fromCharCode(7)}`, phase: `Af${escape}ter` }], street(), withThem({ bakery: original }))
    expect(doc.diagrams?.g1.name).toBe('[2JOvens')
    expect(parseDocument(serializeDocument(doc)).warnings).toEqual([])
  })
})

describe('insertDiagram with the stories and the decisions of the original', () => {
  /** The bakery with two stories, three decisions and a movie. */
  const told = (): ArchDocument =>
    bakery([
      { op: 'setScenario', scenario: 'Morning', steps: [{ say: 'An order comes in.', hop: { from: 'Counter', to: 'Oven' } }] },
      { op: 'setScenario', scenario: 'Evening', steps: [{ say: 'The door closes.' }] },
      { op: 'setDecision', title: 'One oven', shapes: ['Oven'] },
      { op: 'setDecision', title: 'Rye on Fridays' },
      { op: 'setDecision', title: 'No tins', state: 'proposed' },
      { op: 'setMovie', movie: 'The bakery', story: 'Morning', make: 'auto' },
    ])
  const originals = withThem({ bakery: told() })
  const HOW = 'To take the stories and decisions along: "with": ["stories", "decisions"].'

  it('leaves them in the original where nobody asks, and says once in a batch how they come along', () => {
    const { doc, results } = put([INTO_BREAD, { ...INTO_BREAD, shape: 'Milk' }], street(), originals)
    expect(results[0].say).toContain(` Not copied: 2 stories, 3 decisions and 1 movie. They stay in the original. ${HOW}`)
    expect(results[1].say).toMatch(/ Not copied: 2 stories, 3 decisions and 1 movie\. They stay in the original\.$/)
    expect([doc.factory?.scenarios ?? [], doc.decisions]).toEqual([[], undefined])
  })

  it('brings them, names each story and the numbers of the decisions, and counts what cannot come', () => {
    const { doc, results, warnings } = put([{ ...INTO_BREAD, with: ['stories', 'decisions'] }], street(), originals)
    expect(results[0].say).toMatch(/ 2 stories came along, told inside "Bread" \(n1\): "Our bakery: Morning" \(s1\), "Our bakery: Evening" \(s2\)\. 3 decisions came along as D1 to D3\. Not copied: 1 movie\. It stays in the original\.$/)
    expect(warnings).toEqual([])
    expect(doc.decisions?.records.map(({ title, about }) => [title, about])).toEqual([
      ['One oven', [{ node: 'n2', diagram: 'g1', name: 'Oven' }]],
      ['Rye on Fridays', [{ node: 'n1', name: 'Bread' }]],
      ['No tins', [{ node: 'n1', name: 'Bread' }]],
    ])
    const read = parseDocument(serializeDocument(doc))
    expect([read.warnings, serializeDocument(read.doc)]).toEqual([[], serializeDocument(doc)])
  })

  it('brings one of the two, and says how the other comes', () => {
    const said = put([{ ...INTO_BREAD, with: ['stories'] }], street(), originals).results[0].say
    expect(said).toContain(' Not copied: 3 decisions and 1 movie. They stay in the original. To take the decisions along: "with": ["decisions"].')
    expect(put([{ ...INTO_BREAD, with: [] }], street(), originals).results[0].say).toContain(HOW)
  })

  it('says nothing of them where the original has none', () => {
    expect(put([{ ...INTO_BREAD, with: ['stories', 'decisions'] }]).results[0].say).toMatch(/"diagram": "g1"\.$/)
  })

  it('brings those of a drawing that is sent whole', () => {
    const { doc } = put([{ op: 'insertDiagram', document: JSON.parse(serializeDocument(told())), shape: 'Bread', with: ['stories'] }], street(), null)
    expect(doc.factory?.scenarios.map(({ name }) => name)).toEqual(['Our bakery: Morning', 'Our bakery: Evening'])
  })

  it('gives ids that later operations of the batch can name, and that nothing made after them wears', () => {
    const { doc, results } = put([{ ...INTO_BREAD, with: ['stories'] }, { op: 'setScenario', scenario: 'Our bakery: Morning', addStep: { say: 'And out it goes.' } }, { op: 'setScenario', scenario: 'New', steps: [{ say: 'Hello.' }] }], street(), originals)
    expect([results[1].id, results[2].id]).toEqual(['s1', 's3'])
    expect(doc.factory?.scenarios[0].steps.at(-1)?.say).toBe('And out it goes.')
  })

  it('says why some stayed though they were asked for, and not how they come along', () => {
    const full = street(Array.from({ length: 99 }, (_, at) => ({ op: 'setScenario', scenario: `S${at}`, steps: [{ say: 'Hello.' }] })))
    const said = put([{ ...INTO_BREAD, with: ['stories', 'decisions'] }], full, originals).results[0].say
    expect(said).toContain(' 1 story came along, told inside "Bread" (n1): "Our bakery: Morning" (s100). ')
    expect(said).toMatch(/ Not copied: 1 story and 1 movie\. They stay in the original\. A drawing holds 100 stories at the most\.$/)
  })

  it('counts the steps that start the work again, which none does inside a shape', () => {
    const again = bakery([{ op: 'setScenario', scenario: 'Twice', steps: [{ say: 'One.', hop: 'Counter -> Oven' }, { say: 'Two.', hop: 'Counter -> Oven', startsAgain: true }] }])
    expect(put([{ ...INTO_BREAD, with: ['stories'] }], street(), withThem({ bakery: again })).results[0].say).toContain(' 1 step no longer starts the work again: that is for connectors of the main diagram alone.')
  })

  it('warns of a story that has more steps which cannot happen than it had in the original, and of no other', () => {
    const work = (steps: unknown[]): ArchDocument =>
      drawn('Our bakery', [{ op: 'addShape', concept: 'user', label: 'Till' }, { op: 'addShape', concept: 'code-step', label: 'Oven' }, { op: 'addShape', concept: 'code-step', label: 'Shelf' }, { op: 'connect', from: 'Till', to: 'Oven' }, { op: 'connect', from: 'Oven', to: 'Shelf' }, { op: 'setScenario', scenario: 'Twice', steps }])
    const warned = (steps: unknown[]): string[] => put([{ ...INTO_BREAD, with: ['stories'] }], street(), withThem({ bakery: work(steps) })).warnings
    const once = [{ say: 'One.', hop: 'Till -> Oven' }, { say: 'Baked.', hop: 'Oven -> Shelf' }]
    expect(warned(once)).toEqual([])
    expect(warned([...once, { say: 'Two.', hop: 'Till -> Oven', startsAgain: true }])).toEqual(['Scenario "Our bakery: Twice": 1 of its steps cannot happen now.'])
    expect(warned([...once, { say: 'Two.', hop: 'Till -> Oven' }]), 'a source sends new work in the main diagram alone').toEqual(['Scenario "Our bakery: Twice": 1 of its steps cannot happen now.'])
    expect(warned([...once, { say: 'Again.', hop: 'Oven -> Shelf' }]), 'it could not happen in the original').toEqual([])
  })
})

describe('what insertDiagram refuses', () => {
  const said = (op: object, originals?: Originals): string => refusal([{ op: 'insertDiagram', shape: 'Bread', ...op }], street(), originals ?? withThem({ bakery: bakery() })).replace('ops[0] (insertDiagram): ', '')

  it('both originals, and none', () => {
    expect(said({ from: 'bakery', document: SENT_DRAWING })).toBe('give "from" or "document", not both.')
    expect(said({})).toBe('"from" is required: the id or the file name of a diagram of the workspace, such as "bakery". A drawing that is not in the workspace goes in whole, as "document".')
  })

  it('none for a shape that links to a diagram: it says which one is meant', () => {
    const linked = drawn('Street', [{ op: 'addShape', concept: 'linked-diagram', label: 'Bread', linkedDiagram: 'bakery' }])
    expect(refusal([{ op: 'insertDiagram', shape: 'Bread' }], linked)).toContain('"from" is required. The shape links to the diagram "bakery": send "from": "bakery" to put a copy of that one inside.')
  })

  it('a diagram inside itself, by its id and by its file', () => {
    for (const from of ['street', 'street.superglass.json', './street.superglass.json']) expect(said({ from }), from).toBe('a diagram cannot be put inside itself. To copy shapes of this one: copyShapes.')
  })

  it('an id that the workspace does not have: the nearest, the id behind a name, and those there are', () => {
    const there = [{ id: 'bakery', name: 'Our bakery' }, { id: 'dairy', name: 'Dairy' }, { id: 'dairy-two', name: 'dairy' }, { id: 'street', name: 'Street' }]
    const originals = withThem({}, { there })
    expect(said({ from: 'bakry' }, originals)).toBe('"from" "bakry": the workspace has no diagram of that id. Did you mean "bakery" or "dairy"? Its diagrams: "bakery", "dairy", "dairy-two".')
    expect(said({ from: 'our Bakery' }, originals)).toBe('"from" "our Bakery" is the name of the diagram "bakery": send that id.')
    expect(said({ from: 'DAIRY' }, originals)).toBe('"from" "DAIRY" is the name of 2 diagrams: send the id of one, "dairy", "dairy-two".')
    expect(said({ from: 'bakery' }, withThem({}))).toBe('"from" "bakery": the workspace has no diagram of that id. It has no other diagram yet: make the small one first.')
    const many = Array.from({ length: 23 }, (_, at) => ({ id: `stall-${at}`, name: `Stall ${at}` }))
    expect(said({ from: 'xxxxxxxxxxxxxx' }, withThem({}, { there: many }))).toMatch(/"stall-19" and 3 more\.$/)
  })

  it('an address of the web and a path out of the folder', () => {
    for (const from of ['https://example.com/bakery.json', 'http://example.com', '../bakery', '/srv/bakery.superglass.json', '~/bakery', 'file:bakery']) {
      expect(said({ from }), from).toMatch(/^"from" is the id or the file name of a diagram of the workspace, such as "bakery", and ".*" is none\. A drawing that is not in the workspace goes in whole, as "document"\.$/)
    }
  })

  it('an original that could not be read, in the words of its reader', () => {
    expect(said({ from: 'bakery' }, { itself: 'street', there: [], read: new Map([['bakery', { unreadable: 'The file is no drawing.' }]]) })).toBe('"from" "bakery" could not be read: The file is no drawing.')
  })

  it('a diagram of a workspace for a drawing that is in none', () => {
    expect(refusal([INTO_BREAD], street(), null)).toBe('ops[0] (insertDiagram): "from" needs a workspace, and this drawing is in none here. Send the original as "document".')
  })

  it('a "with" that is no list of the two words: it names both, and what was sent', () => {
    const takes = '"with" is a list of what comes along beside the drawing: "stories", "decisions" or both, as in "with": ["stories", "decisions"], not '
    expect(said({ from: 'bakery', with: ['stories', 'movies'] })).toBe(`${takes}"movies".`)
    expect(said({ from: 'bakery', with: 'stories' })).toBe(`${takes}"stories".`)
    expect(said({ from: 'bakery', with: {} })).toContain(takes)
  })

  it('an id that the drawing uses, as createSubDiagram does', () => {
    expect(said({ from: 'bakery', id: 'root' })).toMatch(/^"id" "root" cannot be used/)
    expect(said({ from: 'bakery', id: 'n2' })).toMatch(/^"id" "n2" is already in use in this document\./)
  })
})

describe('the work of insertDiagram', () => {
  const big = later(createDocument('Big'), Array.from({ length: 4_000 }, (_, at) => ({ op: 'addShape', kind: 'box', label: `B${at}`, position: { x: at * 200, z: 0 } })))

  it('is counted: a batch that puts a large one in again and again is refused, and nothing is changed', () => {
    const again = Array.from({ length: 400 }, () => ({ op: 'insertDiagram', from: 'big', shape: 'Bread', replace: true }))
    expect(refusal(again, street(), withThem({ big }))).toContain(TOO_MUCH_WORK)
  })

  it('is held to what a document may hold before anything is laid', () => {
    const five = ['a', 'b', 'c', 'd', 'e'].map((id) => ({ op: 'addShape', id, kind: 'box', label: id }))
    const doc = later(street(), five)
    const said = refusal(five.map(({ id }) => ({ op: 'insertDiagram', from: 'big', shape: id })), doc, withThem({ big }))
    expect(said).toMatch(/^ops\[4\] \(insertDiagram\): /)
    expect(said).toContain(LIMITS.nodes.toLocaleString('en-US'))
  })
})

describe('the way to insertDiagram from what was typed in its place', () => {
  const EXAMPLE = '{ "op": "insertDiagram", "from": "bakery", "shape": "Bread" }'
  const known = { diagramCalled: (text: string) => (['bakery', 'Bakery'].includes(text) ? 'bakery' : text === 'dairy' ? 'dairy' : undefined) }
  const said = (op: object, doc = street()): string => {
    try {
      applyOps(doc, [op], known)
    } catch (error) {
      return (error as Error).message
    }
    return 'nothing was refused'
  }

  it.each(['nestDiagram', 'addDiagram', 'importDiagram', 'embedDiagram'])('%s names it before the list of operations', (op) => {
    expect(said({ op, from: 'bakery' })).toMatch(new RegExp(`there is no operation called "${op}"\\. insertDiagram puts a copy of a diagram that you already have inside a shape, with every diagram inside it: \\{ "op": "insertDiagram".*\\}\\. Operations: `))
  })

  it('the original sent with createSubDiagram or copyShapes', () => {
    for (const field of ['from', 'document']) expect(said({ op: 'createSubDiagram', shape: 'Bread', [field]: 'bakery' })).toContain(`unknown field "${field}". "${field}" is a field of insertDiagram, which puts a copy of a diagram inside a shape: ${EXAMPLE}.`)
    expect(said({ op: 'copyShapes', shapes: ['Counter'], from: 'bakery' })).toContain(`unknown field "from". "from" is a field of insertDiagram, which puts a copy of a diagram inside a shape: ${EXAMPLE}.`)
  })

  it('a diagram of the workspace that a shape is linked to as if it were inside', () => {
    expect(said({ op: 'linkSubDiagram', shape: 'Bread', to: 'Bakery' })).toContain('"to" "Bakery": "bakery" is a diagram of the workspace, not one inside this document. insertDiagram puts a copy of a diagram that you already have inside a shape')
    const inside = street([{ op: 'createSubDiagram', shape: 'Bread', name: 'Bakery' }])
    expect(said({ op: 'linkSubDiagram', shape: 'Milk', to: 'Bakery' }, inside)).toBe('nothing was refused')
    expect(said({ op: 'linkSubDiagram', shape: 'Bread', to: 'Elsewhere' })).toContain('this document has no sub-diagrams yet')
  })

  it('a link on a shape that is no Diagram shape', () => {
    expect(said({ op: 'updateShape', shape: 'Bread', linkedDiagram: 'bakery' })).toMatch(/ To have the diagram INSIDE the shape: insertDiagram\.$/)
  })

  it('an empty diagram made under the name of one of the workspace is said once a batch, and not where the copy went in after all', () => {
    const made = (...names: string[]): string[] => applyOps(street(), names.map((name, at) => ({ op: 'createSubDiagram', shape: at === 0 ? 'Bread' : 'Milk', name })), known).warnings
    expect(made('Bakery')).toEqual(['The workspace has a diagram "bakery" already: insertDiagram puts a copy of it inside a shape, with every diagram inside it.'])
    expect(made('Bakery', 'dairy')).toEqual(['The workspace has the diagrams "bakery", "dairy" already: insertDiagram puts a copy of one inside a shape, with every diagram inside it.'])
    expect(made('Baskets')).toEqual([])
    expect(applyOps(street(), [{ op: 'createSubDiagram', shape: 'Bread', name: 'Bakery' }, INTO_BREAD], { ...known, originals: withThem({ bakery: bakery() }) }).warnings).toEqual([])
  })
})
