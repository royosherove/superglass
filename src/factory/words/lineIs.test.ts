import { describe, expect, it } from 'vitest'
import { createDocument, createEdge, createNode } from '../../model/defaults'
import { resolveEdgeFactory } from '../../model/factory'
import type { ArchDocument, EdgeItem } from '../../model/types'
import { agentPlatform } from '../../samples/factory/agentPlatform'
import { ticketToPullRequest } from '../../samples/factory/ticketToPullRequest'
import { readFactory } from '../engine'
import type { FactoryGraph } from '../engine'
import { idleWords, linkAsSaid, tagsAloneWords, thisIsWords } from './lineIs'
import { roleSentence } from './setup'

/**
 * What a connector is, in the Design tab's sentence, on the examples as the engine reads them: the four things
 * a connector can be, the end that takes no part in a run, a drawing the engine could not read, and what only
 * the tags say.
 */

const name = (label: string): string => label.replace(/\s+/g, ' ').trim()

/** The connector of a drawing that leaves the shape called `from` and arrives at the one called `to`. */
function between(doc: ArchDocument, from: string, to: string): EdgeItem {
  const edge = Object.values(doc.edges).find((one) => name(doc.nodes[one.source.nodeId].label) === from && name(doc.nodes[one.target.nodeId].label) === to)
  if (!edge) throw new Error(`no connector from ${from} to ${to}`)
  return edge
}

const says = (doc: ArchDocument, graph: FactoryGraph, edge: EdgeItem): string => thisIsWords(doc, graph, '', edge, resolveEdgeFactory(doc, edge))

const NOTHING_READ: FactoryGraph = { ...readFactory(createDocument()), stations: new Map(), links: new Map() }

describe('what a connector is, in the sentence of “This is”', () => {
  const ticket = ticketToPullRequest()
  const graph = readFactory(ticket)

  it('a hand-off names the shape the work travels on to', () => {
    expect(says(ticket, graph, between(ticket, 'CI pipeline', 'Coding agent'))).toBe('A hand-off: the work travels on to Coding agent.')
  })

  it('a call names the shape that asks, twice, and the one that answers', () => {
    expect(says(ticket, graph, between(ticket, 'Coding agent', 'Conversation'))).toBe('A call: Coding agent asks Conversation and waits for the answer. The work stays at Coding agent.')
  })

  it('a use names what holds and what is held', () => {
    expect(says(ticket, graph, between(ticket, 'Coding agent', 'Cloud computers'))).toBe('A use: while it works, Coding agent holds one of Cloud computers.')
  })

  it('a relation says that nothing travels', () => {
    const platform = agentPlatform()
    const edge = Object.values(platform.edges).find((one) => one.label === 'inspects')!

    expect(resolveEdgeFactory(platform, edge).role).toBe('link')
    expect(says(platform, readFactory(platform), edge)).toMatch(/^A relation: nothing travels\. It only says that .+ has to do with .+\.$/)
  })

  it('names a shape of two lines whole, as the engine labels it', () => {
    const platform = agentPlatform()

    expect(says(platform, readFactory(platform), between(platform, 'Wait for documents', 'Classify documents'))).toBe('A hand-off: the work travels on to Classify documents.')
  })

  it('says that nothing travels where a shape at one end takes no part in a run, whatever the connector is said to be', () => {
    const doc = createDocument()
    const layerId = doc.layers[0].id
    doc.nodes = {
      agent: createNode({ id: 'agent', layerId, concept: 'ephemeral-agent', label: 'Coding agent' }),
      memo: createNode({ id: 'memo', layerId, kind: 'note', label: 'Ask legal\nfirst' }),
    }
    doc.edges = { wire: { ...createEdge({ id: 'wire', source: 'agent', target: 'memo' }), factory: { role: 'flow' } } }

    expect(says(doc, readFactory(doc), doc.edges.wire)).toBe(idleWords('Ask legal first'))
    expect(idleWords('Ask legal first')).toBe('Ask legal first takes no part in a run, so nothing travels here: in a run this is a relation.')
  })

  it('says the same sentence as the engine’s own connector would where the engine read nothing: the two shapes are then “this shape”', () => {
    const edge = between(ticket, 'CI pipeline', 'Coding agent')
    const said = resolveEdgeFactory(ticket, edge)

    expect(says(ticket, NOTHING_READ, edge)).toBe(roleSentence(linkAsSaid(NOTHING_READ, '', edge, said), NOTHING_READ))
    expect(says(ticket, NOTHING_READ, edge)).toBe('A hand-off: the work travels on to this shape.')
  })

  it('keeps what a connector is said to be where the engine read it as something else', () => {
    const edge = between(ticket, 'CI pipeline', 'Coding agent')

    expect(linkAsSaid(graph, '', edge, { ...resolveEdgeFactory(ticket, edge), role: 'call' }).role).toBe('call')
    expect(linkAsSaid(graph, '', edge, resolveEdgeFactory(ticket, edge))).toBe(graph.links.get(edge.id))
  })
})

describe('what only the tags of a connector say', () => {
  const ticket = ticketToPullRequest()
  const graph = readFactory(ticket)
  const tags = (from: string, to: string): string => {
    const edge = between(ticket, from, to)
    return tagsAloneWords(linkAsSaid(graph, '', edge, resolveEdgeFactory(ticket, edge)), graph)
  }

  it('a call made twice says “×2”', () => {
    expect(tags('Coding agent', 'Conversation')).toBe('×2')
  })

  it('nothing for a plain hand-off, and nothing of the outcome a hand-off asks for: the card’s own sentence says that', () => {
    expect(tags('New ticket', 'Coding agent')).toBe('')
    expect(tags('CI pipeline', 'Coding agent')).toBe('')
  })

  it('joins several by a dot: a call made eight times that lets go while it waits', () => {
    const edge = between(ticket, 'Coding agent', 'Conversation')
    const link = { ...linkAsSaid(graph, '', edge, resolveEdgeFactory(ticket, edge)), times: 8, parks: true }

    expect(tagsAloneWords(link, graph)).toBe('×8 · parks')
  })
})
