import { describe, expect, it } from 'vitest'
import { createDocument, createEdge, createNode } from './defaults'
import type { NewNodeInput } from './defaults'
import { defaultLinkRole, linkRoleByRule, resolveEdgeFactory } from './factory'
import type { EdgeItem } from './types'

/** A drawing made shape by shape and connector by connector, and what one of its connectors is read as. */
function sketch() {
  const doc = createDocument()
  const shape = (id: string, input: Partial<NewNodeInput> = {}): void => {
    doc.nodes[id] = createNode({ id, layerId: doc.layers[0].id, ...input })
  }
  const link = (id: string, source: string, target: string, more: Partial<EdgeItem> = {}): void => {
    doc.edges[id] = { ...createEdge({ id, source, target }), ...more }
  }
  return { doc, shape, link, read: (id: string) => linkRoleByRule(doc, doc.edges[id]) }
}

describe('what a connector is read as, with the rule that read it', () => {
  it('is a call by "asked" from a shape worked by an agent to a person who hands work on to no other shape', () => {
    const { shape, link, read } = sketch()
    shape('desk', { concept: 'agent' })
    shape('owner', { concept: 'person' })
    link('ask', 'desk', 'owner')
    link('answer', 'owner', 'desk')
    expect(read('ask')).toEqual({ role: 'call', rule: 'asked' })
    expect(read('answer')).toEqual({ role: 'flow', rule: 'handsOn' })
  })

  it('is a call by "asked" to a channel, and a hand-off once the person or the channel hands work on', () => {
    const { shape, link, read } = sketch()
    shape('desk', { concept: 'agent' })
    shape('room', { concept: 'slack' })
    shape('owner', { concept: 'person' })
    shape('next', { concept: 'agent' })
    link('post', 'desk', 'room')
    link('ask', 'desk', 'owner')
    link('on', 'owner', 'next')
    expect(read('post')).toEqual({ role: 'call', rule: 'asked' })
    expect(read('ask')).toEqual({ role: 'flow', rule: 'handsOn' })
  })

  it('names each other rule by which a connector is no hand-off', () => {
    const { shape, link, read } = sketch()
    shape('desk', { concept: 'agent' })
    shape('owner', { concept: 'person' })
    shape('tray', { concept: 'inbox' })
    shape('step', { concept: 'ask-person' })
    shape('brain', { concept: 'bedrock' })
    shape('box', { concept: 'computer' })
    shape('words', { kind: 'note' })
    link('round', 'desk', 'desk')
    link('lent', 'desk', 'box')
    link('off', 'owner', 'desk', { flow: { enabled: false } as EdgeItem['flow'] })
    link('aside', 'desk', 'words')
    link('in', 'owner', 'tray')
    link('asks', 'desk', 'step')
    link('calls', 'owner', 'brain')
    expect(Object.fromEntries(['round', 'lent', 'off', 'aside', 'in', 'asks', 'calls'].map((id) => [id, read(id)]))).toEqual({
      round: { role: 'link', rule: 'itself' },
      lent: { role: 'uses', rule: 'lent' },
      off: { role: 'link', rule: 'flowOff' },
      aside: { role: 'link', rule: 'noPart' },
      in: { role: 'call', rule: 'inbox' },
      asks: { role: 'call', rule: 'asksStep' },
      calls: { role: 'call', rule: 'called' },
    })
  })

  it('answers the role that the drawing gives, whatever is stored on the connector', () => {
    const { doc, shape, link, read } = sketch()
    shape('desk', { concept: 'agent' })
    shape('owner', { concept: 'person' })
    link('ask', 'desk', 'owner', { factory: { role: 'flow' } })
    expect(read('ask')).toEqual({ role: 'call', rule: 'asked' })
    expect(defaultLinkRole(doc, doc.edges.ask)).toBe('call')
    expect(resolveEdgeFactory(doc, doc.edges.ask).role).toBe('flow')
  })
})
