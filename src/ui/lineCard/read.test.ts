import { afterEach, describe, expect, it } from 'vitest'
import { NOTHING_WORN } from '../../factory/story/looksAt'
import { createDocument, createEdge, createNode } from '../../model/defaults'
import { joinedBy } from '../../model/neighbours'
import { wire } from '../../model/testing/drawing'
import { agentPlatform } from '../../samples/factory/agentPlatform'
import { ticketToPullRequest } from '../../samples/factory/ticketToPullRequest'
import { useDoc } from '../../store/docStore'
import { wearOnStage } from '../../store/shapeOnStage'
import { readConnectors, roleSentenceOf } from '../factory/build/panel/connectorRows'
import { lineNow } from './read'
import { openInside } from '../neighbours/testing/insideDiagram'
import { aRelation, between, onStage, takeOut } from './testing/lines'

/**
 * The one reading of a connector for its card, on the drawing in the stores: each sentence laid beside the
 * Design tab's "This is" for the same connector, which must be the same words; what only the tags say; and that
 * a connector which joins no two shapes of the drawing is not read.
 */

/** What the Design tab says under "This is" with that one connector selected. */
const thisIs = (id: string): string => roleSentenceOf(readConnectors(useDoc.getState().doc, [id])!)

afterEach(() => useDoc.setState({ doc: createDocument() }))

describe('what the card says a connector is', () => {
  it.each([
    ['a hand-off', 'CI pipeline', 'Coding agent', 'A hand-off: the work travels on to Coding agent.'],
    ['a call', 'Coding agent', 'Conversation', 'A call: Coding agent asks Conversation and waits for the answer. The work stays at Coding agent.'],
    ['a use', 'Coding agent', 'Cloud computers', 'A use: while it works, Coding agent holds one of Cloud computers.'],
  ])('%s: the Design tab’s sentence, word for word', (_kind, from, to, sentence) => {
    onStage(ticketToPullRequest())
    const { id } = between(from, to)

    expect(lineNow(id)?.is).toBe(sentence)
    expect(lineNow(id)?.is).toBe(thisIs(id))
  })

  it('a relation, and every connector of the largest example: the Design tab’s sentence', () => {
    onStage(agentPlatform())

    expect(lineNow(aRelation().id)?.is).toMatch(/^A relation: nothing travels\./)
    for (const id of Object.keys(useDoc.getState().doc.edges)) expect(lineNow(id)?.is, id).toBe(thisIs(id))
  })

  it('an end that takes no part in a run: nothing travels, as the Design tab says, and no work can travel it', () => {
    const doc = createDocument()
    const layerId = doc.layers[0].id
    doc.nodes = { agent: createNode({ id: 'agent', layerId, concept: 'ephemeral-agent', label: 'Coding agent' }), memo: createNode({ id: 'memo', layerId, kind: 'note', label: 'Ask legal first' }) }
    doc.edges = { wire: { ...createEdge({ id: 'wire', source: 'agent', target: 'memo' }), factory: { role: 'flow' } } }
    onStage(doc)

    expect(lineNow('wire')?.is).toBe('Ask legal first takes no part in a run, so nothing travels here: in a run this is a relation.')
    expect(lineNow('wire')?.is).toBe(thisIs('wire'))
    expect(lineNow('wire')?.travels).toBe(false)
  })

  it('work can travel a hand-off, a call and a use between shapes that take part; never a relation', () => {
    onStage(agentPlatform())

    expect(lineNow(between('Wait for documents', 'Classify documents').id)?.travels).toBe(true)
    expect(lineNow(aRelation().id)?.travels).toBe(false)
  })
})

describe('what the card says of a connector’s tags', () => {
  it('“posts”, a call made twice, says “×2”; a plain hand-off says nothing', () => {
    onStage(ticketToPullRequest())

    expect(lineNow(between('Coding agent', 'Conversation').id)?.tags).toBe('×2')
    expect(lineNow(between('New ticket', 'Coding agent').id)?.tags).toBe('')
  })
})

describe('which connector is read', () => {
  it('one with its two shapes: the one it leaves and the one it arrives at', () => {
    onStage(ticketToPullRequest())
    const edge = between('CI pipeline', 'Coding agent')
    const line = lineNow(edge.id)

    expect([line?.edge, line?.from.id, line?.to.id]).toEqual([edge, edge.source.nodeId, edge.target.nodeId])
  })

  it('none for a connector that is gone, for one whose shape at an end is gone, nor for a word that is no connector', () => {
    onStage(ticketToPullRequest())
    const edge = between('CI pipeline', 'Coding agent')

    expect(lineNow('nothing')).toBeUndefined()
    expect(joinedBy(useDoc.getState().doc, 'constructor')).toBeUndefined()
    takeOut(edge.target.nodeId)
    expect(lineNow(edge.id)).toBeUndefined()
  })

  it('names its two shapes as the stage draws them at a step of a told story, and as the file does once the story stops', () => {
    onStage(ticketToPullRequest())
    const call = between('Coding agent', 'Conversation')
    wearOnStage(new Map([[call.source.nodeId, { label: 'Night\nbuilder' }]]))
    expect(lineNow(call.id)?.is).toBe('A call: Night builder asks Conversation and waits for the answer. The work stays at Night builder.')
    wearOnStage(NOTHING_WORN)
    expect(lineNow(call.id)?.is).toBe(thisIs(call.id))
  })

  it('names them so in an inner diagram too, where a run knows a shape by the way to it', () => {
    const drawing = openInside(['first', 'second'], [wire('inner', 'first', 'second')], [], [])
    drawing.trail![0].nodes.door.explodesTo = 'g_inside'
    onStage(drawing)
    wearOnStage(new Map([['second', { label: 'Last look' }]]))
    const said = lineNow('inner')?.is
    wearOnStage(NOTHING_WORN)
    expect([said, lineNow('inner')?.is]).toEqual(['Last look', 'second'].map((name) => `A hand-off: the work travels on to ${name}.`))
  })

  it('remembers its answer for one drawing and connector, and reads anew when the drawing changes', () => {
    onStage(ticketToPullRequest())
    const { id } = between('CI pipeline', 'Coding agent')
    const first = lineNow(id)

    expect(lineNow(id)).toBe(first)
    useDoc.setState(({ doc }) => ({ doc: { ...doc } }))
    expect(lineNow(id)).not.toBe(first)
    expect(lineNow(id)).toEqual(first)
  })
})
