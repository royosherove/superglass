import { produce } from 'immer'
import { describe, expect, it } from 'vitest'
import { addDecision, aboutReader, decisionsOf } from './decisions'
import { about, drawing, fields } from './decisions.testkit'
import { followDecisions } from './decisionsFollow'
import { newSubDiagram } from './diagrams'
import type { ArchDocument } from './types'

/** The drawing with D1 about the shape a and the connector ab. */
function decided(): ArchDocument {
  return produce(drawing(), (d) => void addDecision(d, 'k1', fields('One gateway', { about: [about(d, { node: 'a' }), about(d, { edge: 'ab' })] })))
}

/** An edit as the store makes one: the recipe, then what the decisions follow. */
const edit = (doc: ArchDocument, recipe: (draft: ArchDocument) => void): ArchDocument => followDecisions(doc, produce(doc, recipe))
const entries = (doc: ArchDocument) => decisionsOf(doc)[0].about

describe('what a decision follows', () => {
  it('hands the same document back where nothing of a decision changed', () => {
    const doc = decided()
    const moved = produce(doc, (d) => void (d.nodes.c.position.x += 40))
    expect(followDecisions(doc, moved)).toBe(moved)
    expect(followDecisions(doc, doc)).toBe(doc)
    const plain = drawing()
    const renamed = produce(plain, (d) => void (d.nodes.a.label = 'Other'))
    expect(followDecisions(plain, renamed)).toBe(renamed)
  })

  it('a rename shows in the entry, of a shape and of a connector', () => {
    const doc = edit(decided(), (d) => {
      d.nodes.a.label = 'LLM gateway'
      d.edges.ab.label = 'asks'
    })
    expect(entries(doc)).toEqual([{ node: 'a', name: 'LLM gateway' }, { edge: 'ab', name: 'asks' }])
  })

  it('a deleted shape keeps its entry and the name it had; brought back under its id it is live again', () => {
    const before = edit(decided(), (d) => void (d.nodes.a.label = 'LLM gateway'))
    const gone = edit(before, (d) => void delete d.nodes.a)
    expect(entries(gone)[0]).toEqual({ node: 'a', name: 'LLM gateway' })
    expect(aboutReader(gone)(entries(gone)[0]).live).toBe(false)
    expect(aboutReader(before)(entries(before)[0]).live).toBe(true)
  })

  it('follows a shape and its connector into the one diagram they went to, and out again', () => {
    const inside = edit(decided(), (d) => {
      const sub = newSubDiagram('Inside', 'g_1')
      sub.nodes.a = d.nodes.a
      sub.nodes.b = d.nodes.b
      sub.edges.ab = d.edges.ab
      delete d.nodes.a
      delete d.nodes.b
      delete d.edges.ab
      d.diagrams = { g_1: sub }
      d.nodes.c.explodesTo = 'g_1'
    })
    expect(entries(inside)).toEqual([{ node: 'a', diagram: 'g_1', name: 'Gateway' }, { edge: 'ab', diagram: 'g_1', name: 'calls' }])
    expect(entries(inside).map((entry) => aboutReader(inside)(entry).live)).toEqual([true, true])
    const out = edit(inside, (d) => {
      const sub = d.diagrams!.g_1
      Object.assign(d.nodes, sub.nodes)
      Object.assign(d.edges, sub.edges)
      delete d.diagrams
      delete d.nodes.c.explodesTo
    })
    expect(entries(out)).toEqual([{ node: 'a', name: 'Gateway' }, { edge: 'ab', name: 'calls' }])
  })

  it('does not guess where two diagrams gained an item of that id', () => {
    const doc = edit(decided(), (d) => {
      const one = newSubDiagram('One', 'g_1')
      const two = newSubDiagram('Two', 'g_2')
      one.nodes.a = d.nodes.a
      two.nodes.a = d.nodes.a
      delete d.nodes.a
      d.diagrams = { g_1: one, g_2: two }
    })
    expect(entries(doc)[0]).toEqual({ node: 'a', name: 'Gateway' })
  })
})
