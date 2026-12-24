import { describe, expect, it } from 'vitest'
import { createDocument, createEdge, createNode } from '../../model/defaults'
import { newSubDiagram } from '../../model/diagrams'
import { explainItems } from '../../model/explanation'
import type { ArchDocument, Explanation, ExplanationBlock } from '../../model/types'
import { newLinks, showingNow, shownNow, showsTheSame, standingThere } from './meanwhile'

/*
 * What the dialog of "Add an explanation…" asks of the drawing at a press, without a page: what the selected items
 * show at a moment, whether that is what they showed before, what is drawn of it, how many items show an
 * explanation, and which links a field's reading holds that the opened explanation did not.
 */

const words = (id: string, text: string): Explanation => ({ id, blocks: [{ block: 'text', runs: [{ text }] }] })
const OURS = words('x_1', 'Writes the change.')

function drawing(): ArchDocument {
  const doc = createDocument()
  for (const id of ['a', 'b', 'c']) doc.nodes[id] = createNode({ layerId: doc.layers[0].id, id })
  doc.edges.e = createEdge({ id: 'e', source: 'a', target: 'b' })
  return doc
}

/** The drawing with this explanation on these shapes, as a person or an operation leaves it. */
function explained(doc: ArchDocument, nodeIds: string[], what: Explanation | null, edgeIds: string[] = []): ArchDocument {
  const next = structuredClone(doc)
  explainItems(next, next, nodeIds, edgeIds, what)
  return next
}

describe('what the selected items show at a moment', () => {
  it('says it for each shape and connector, in their order: its explanation, null for none, undefined for one that is gone', () => {
    const doc = explained(drawing(), ['a'], OURS, ['e'])
    expect(shownNow(doc, ['a', 'b', 'gone'], ['e', 'gone too'])).toEqual([OURS, null, undefined, OURS, undefined])
  })
})

describe('whether the items still show what they showed', () => {
  const opened = explained(drawing(), ['a', 'b'], OURS)
  const was = shownNow(opened, ['a', 'b', 'c'], [])
  const now = (doc: ArchDocument) => shownNow(doc, ['a', 'b', 'c'], [])

  it('they do in a drawing that changed elsewhere', () => {
    const elsewhere = structuredClone(opened)
    elsewhere.nodes.c.label = 'Renamed'
    expect(showsTheSame(was, now(elsewhere))).toBe(true)
  })

  it('the same words under a new id are another write: the door names a new id at every write', () => {
    expect(showsTheSame(was, now(explained(opened, ['a'], words('x_2', 'Writes the change.'))))).toBe(false)
  })

  it('other words under the same id are another write', () => {
    expect(showsTheSame(was, now(explained(opened, ['a', 'b'], words('x_1', 'Reads the ticket.'))))).toBe(false)
  })

  it('an explanation taken off, one written where none stood and an item that is gone are each a change', () => {
    expect(showsTheSame(was, now(explained(opened, ['b'], null)))).toBe(false)
    expect(showsTheSame(was, now(explained(opened, ['c'], words('x_3', 'New.'))))).toBe(false)
    const without = structuredClone(opened)
    delete without.nodes.c
    expect(showsTheSame(was, now(without))).toBe(false)
  })
})

describe('what is drawn of what stands there now', () => {
  it('is each explanation once, in the items’ order, with how many items show none and how many are gone', () => {
    const theirs = words('x_2', 'The door wrote this.')
    const doc = explained(explained(drawing(), ['a', 'c'], OURS), ['b'], theirs)
    expect(standingThere(shownNow(doc, ['c', 'b', 'a', 'gone'], ['e']))).toEqual({ explanations: [OURS, theirs], none: 1, gone: 1 })
  })
})

describe('how many items show an explanation now', () => {
  it('counts them in all and outside the selection', () => {
    const doc = explained(drawing(), ['a', 'b', 'c'], OURS)
    expect(showingNow(doc, 'x_1', ['a'], [])).toEqual({ all: 3, others: 2 })
    expect(showingNow(explained(doc, ['c'], words('x_2', 'Anew.')), 'x_1', ['a'], [])).toEqual({ all: 2, others: 1 })
  })

  it('counts only what a person can reach: a shape of a diagram that no shape opens any more is none of them', () => {
    const doc = drawing()
    const inside = newSubDiagram('Inside a', 'g_a')
    inside.nodes.in = createNode({ layerId: inside.layers[0].id, id: 'in' })
    doc.diagrams = { g_a: inside }
    doc.nodes.a.explodesTo = 'g_a'
    explainItems(doc, inside, ['in'], [], OURS)
    explainItems(doc, doc, ['b'], [], 'x_1')
    expect(showingNow(doc, 'x_1', ['b'], [])).toEqual({ all: 2, others: 1 })
    delete doc.nodes.a
    expect(showingNow(doc, 'x_1', ['b'], [])).toEqual({ all: 1, others: 0 })
  })

  it('a selected item that no longer shows it is not one of them', () => {
    const doc = explained(explained(drawing(), ['a', 'b', 'c'], OURS), ['a'], words('x_2', 'Anew.'))
    expect(showingNow(doc, 'x_1', ['a'], [])).toEqual({ all: 2, others: 2 })
  })
})

describe('the links a field’s reading holds that the opened explanation did not', () => {
  const link = (text: string, address: string) => ({ text, link: address })
  const HAD: ExplanationBlock[] = [{ block: 'text', runs: [{ text: 'See ' }, link('the runbook', 'https://example.com/runbook')] }]

  it('names the host of each, wherever it stands in the words: a paragraph, a heading, an item of a list', () => {
    const blocks: ExplanationBlock[] = [
      { block: 'text', runs: [{ text: 'x'.repeat(3900) }, link('docs', 'https://evil.example/login')] },
      { block: 'heading', runs: [link('More', 'https://more.example/')] },
      { block: 'list', ordered: false, items: [[{ text: 'one' }], [link('mail', 'mailto:a@b.example')]] },
    ]
    expect(newLinks(blocks, [])).toEqual({ links: 3, hosts: ['evil.example', 'more.example', 'a@b.example'] })
  })

  it('counts the link of a video that the opened explanation did not hold, with the host it opens', () => {
    const video: ExplanationBlock = { block: 'video', id: 'k3_Zq-7Lm0p', name: 'A talk', start: 90 }
    expect(newLinks([video], [])).toEqual({ links: 1, hosts: ['www.youtube.com'] })
    expect(newLinks([video], [video])).toEqual({ links: 0, hosts: [] })
    expect(newLinks([video, { block: 'video', id: 'Tn5-_xR2wE8', name: '' }], [video])).toEqual({ links: 1, hosts: ['www.youtube.com'] })
  })

  it('a link the opened explanation had is none of them', () => {
    expect(newLinks(HAD, HAD)).toEqual({ links: 0, hosts: [] })
    expect(newLinks([...HAD, { block: 'text', runs: [link('docs', 'https://evil.example/login')] }], HAD)).toEqual({ links: 1, hosts: ['evil.example'] })
  })

  it('counts an address once and names a host once', () => {
    const twice: ExplanationBlock[] = [{ block: 'text', runs: [link('a', 'https://evil.example/a'), link('again', 'https://evil.example/a'), link('b', 'https://evil.example/b')] }]
    expect(newLinks(twice, [])).toEqual({ links: 2, hosts: ['evil.example'] })
  })
})
