import { describe, expect, it } from 'vitest'
import { looksAsMade } from '../../model/factory'
import { reversedEdge } from '../../model/reverse'
import type { ArchDocument, EdgeItem, ID } from '../../model/types'
import { loadSample } from '../../samples'
import { readFactory } from '../engine'
import { planTurn, shapeOfTurn, turnedSays } from './turned'
import type { TurnPlan } from './turned'

/** A shape by its whole name, on one line. */
const named = (doc: ArchDocument) => (id: ID) => doc.nodes[id].label.replace(/\s+/g, ' ').trim()

/**
 * One connector of an example, turned: found by the names of its two shapes, or by its own text. `set`: what a
 * person set on it for a run before the turn.
 */
function turnOf(sample: string, find: { from: string; to: string } | { text: string }, read = readFactory, set: EdgeItem['factory'] = {}) {
  const doc = loadSample(sample)!
  const name = named(doc)
  const edge = Object.values(doc.edges).find((one) => ('text' in find ? one.label === find.text : name(one.source.nodeId) === find.from && name(one.target.nodeId) === find.to))!
  if (Object.keys(set).length > 0) edge.factory = { ...edge.factory, ...set }
  const plan = planTurn(doc, doc, null, new Map([[edge.id, reversedEdge(edge)]]), read)
  return { doc, edge, plan, says: turnedSays(plan, name) }
}

const TICKET = 'ticket-to-pull-request'
const REFERENCE = 'agent-platform-2027'

describe('planTurn and turnedSays, on the examples', () => {
  it('a call read from the drawing becomes a hand-off, its look follows, and the stories that cannot be told on are counted', () => {
    const { edge, plan, says } = turnOf(TICKET, { from: 'Coding agent', to: 'LLM gateway' })
    expect(says).toBe('It is now a hand-off: it was a call. 2 stories have steps that cannot happen now.')
    const turned: EdgeItem = { ...edge, ...reversedEdge(edge), ...plan.looks[edge.id] }
    expect(looksAsMade(edge, 'call')).toBe(true)
    expect(looksAsMade(turned, 'flow')).toBe(true)
  })

  it('a call a person set stays a call, and says who asks whom now', () => {
    const { edge, plan, says } = turnOf(TICKET, { text: 'clones' })
    expect(edge.factory?.role).toBe('call')
    expect(plan.kinds).toEqual([])
    expect(says).toBe('Checkpoint now asks Coding agent. 2 stories have steps that cannot happen now.')
  })

  it('a use of a computer becomes a relation: nothing leaves a computer', () => {
    expect(turnOf(TICKET, { from: 'Coding agent', to: 'Cloud computers' }).says).toBe('It is now a relation: it was a use.')
  })

  it('a "When" stays as set, and where the shape the connector now leaves never ends that way the row of "To fix" is said', () => {
    const passed = turnOf(TICKET, { text: 'passed' })
    expect(passed.says).toBe('The connector to CI pipeline waits for passed, but Reviewer agent never ends that way. 2 stories have steps that cannot happen now.')
    expect(passed.plan.looks).toEqual({})
    expect(turnOf(TICKET, { text: 'failed' }).says).toBe('The connector to CI pipeline waits for failed, but Coding agent never ends that way. 1 story has steps that cannot happen now.')
  })

  it('says nothing of a "When" that names an outcome both shapes end with', () => {
    // Reviewer agent ends as "changed" and so does Reviewer: each has a connector to Coding agent that waits for it.
    const both = turnOf(TICKET, { from: 'Reviewer agent', to: 'Reviewer' }, readFactory, { on: 'changed' })
    expect(both.plan.neverEnds).toEqual([])
    expect(both.says).toBe('2 stories have steps that cannot happen now.')
  })

  it('names the other connectors that are another kind because of the turn, three by name and the rest counted', () => {
    const { plan, says } = turnOf(REFERENCE, { from: 'Classify documents', to: 'LLM gateway' })
    expect(says).toBe(
      'It is now a hand-off: it was a call. 4 other calls are hand-offs now too: Explain exceptions to LLM gateway, Lead agent to LLM gateway, Swarm to LLM gateway and 1 more. 3 stories have steps that cannot happen now.',
    )
    // Each of the five takes a hand-off's look in the turn's own step.
    expect(Object.keys(plan.looks)).toHaveLength(5)
  })

  it('counts the stories alone where the connector is what it was', () => {
    expect(turnOf(REFERENCE, { from: 'Partner', to: 'Conversation' }).says).toBe('2 stories have steps that cannot happen now.')
  })

  it('holds the kinds and the looks alone where the engine cannot read the drawing', () => {
    const unread = turnOf(TICKET, { from: 'Coding agent', to: 'LLM gateway' }, () => {
      throw new Error('unreadable')
    })
    expect(unread.says).toBe('It is now a hand-off: it was a call.')
    expect(Object.keys(unread.plan.looks)).toEqual([unread.edge.id])
  })

  it('reads the document it is handed and changes nothing of it', () => {
    const doc = loadSample(TICKET)!
    const before = structuredClone(doc)
    const edge = Object.values(doc.edges)[0]
    planTurn(doc, doc, null, new Map([[edge.id, reversedEdge(edge)]]), readFactory)
    expect(doc).toEqual(before)
  })
})

describe('turnedSays', () => {
  const nothing: TurnPlan = { looks: {}, turned: 1, kinds: [], asks: undefined, others: [], neverEnds: [], stories: 0 }
  const name = (id: ID) => id.toUpperCase()

  it('says nothing where a turn changed nothing of a run', () => {
    expect(turnedSays(nothing, name)).toBe('')
  })

  it('counts, among several turned connectors, those that are another kind, in the singular for one', () => {
    const kinds = [
      { id: 'e1', was: 'call', is: 'flow' },
      { id: 'e2', was: 'uses', is: 'link' },
    ] as const
    expect(turnedSays({ ...nothing, turned: 3, kinds: [...kinds] }, name)).toBe('2 of them are another kind now.')
    expect(turnedSays({ ...nothing, turned: 3, kinds: [kinds[0]] }, name)).toBe('1 of them is another kind now.')
  })

  it('says of one other connector what it is now and what it was, and of several that did not change alike only that they changed', () => {
    const call = { id: 'e2', was: 'call', is: 'flow', from: 'a', to: 'b' } as const
    const use = { id: 'e3', was: 'link', is: 'uses', from: 'c', to: 'd' } as const
    expect(turnedSays({ ...nothing, others: [call] }, name)).toBe('A to B is a hand-off now too: it was a call.')
    expect(turnedSays({ ...nothing, others: [call, use] }, name)).toBe('2 other connectors are another kind now too: A to B and C to D.')
  })

  it('counts, among several turned connectors, those that wait for an outcome the shape they now leave never ends with', () => {
    const rows = [
      { to: 'a', gives: 'b', outcome: 'passed' },
      { to: 'c', gives: 'd', outcome: 'failed' },
    ]
    expect(turnedSays({ ...nothing, turned: 4, neverEnds: rows }, name)).toBe('2 of them wait for an outcome the shape they now leave never ends with.')
    expect(turnedSays({ ...nothing, turned: 4, neverEnds: [rows[0]] }, name)).toBe('1 of them waits for an outcome the shape it now leaves never ends with.')
  })

  it('says the row that "To fix" gains at one turned connector in the names that the caller hands it, and names the shape inside where the connector comes out of one', () => {
    const marked = (id: ID, inside?: ID) => (inside === undefined ? `<${id}>` : `<${inside} in ${id}>`)
    expect(turnedSays({ ...nothing, neverEnds: [{ to: 'a', gives: 'b', outcome: 'passed' }] }, marked)).toBe('The connector to <a> waits for passed, but <b> never ends that way.')
    expect(turnedSays({ ...nothing, neverEnds: [{ to: 'a', gives: 'b', inside: 'c', outcome: 'failed' }] }, marked)).toBe('The connector to <a> waits for failed, but <c in b> never ends that way.')
  })

  it('finds the shape that a turn names: the one on the diagram, the one inside it where one is said and is there', () => {
    const doc = loadSample('ai-software-factory') as ArchDocument
    expect(shapeOfTurn(doc, doc, 'n_ci_pipeline').id).toBe('n_ci_pipeline')
    expect(shapeOfTurn(doc, doc, 'n_ci_pipeline', 'n_inside_ci_lint').id).toBe('n_inside_ci_lint')
    expect(shapeOfTurn(doc, doc, 'n_ci_pipeline', 'nobody').id).toBe('n_ci_pipeline')
  })

  it('says everything in one order: the kind, who asks, the others, the "When", the stories', () => {
    const all: TurnPlan = {
      ...nothing,
      kinds: [{ id: 'e1', was: 'call', is: 'flow' }],
      asks: { asker: 'b', asked: 'a' },
      others: [{ id: 'e2', was: 'call', is: 'flow', from: 'c', to: 'a' }],
      neverEnds: [{ to: 'a', gives: 'b', outcome: 'passed' }],
      stories: 1,
    }
    expect(turnedSays(all, name)).toBe(
      'It is now a hand-off: it was a call. B now asks A. C to A is a hand-off now too: it was a call. The connector to A waits for passed, but B never ends that way. 1 story has steps that cannot happen now.',
    )
  })
})
