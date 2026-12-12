import { describe, expect, it } from 'vitest'
import { neighboursOf } from '../model/neighbours'
import { drawing, wire } from '../model/testing/drawing'
import type { EdgeFactory, EdgeItem, EdgeStyle, ID } from '../model/types'
import { agentPlatform } from '../samples/factory/agentPlatform'
import { flowOf, wayOf, wayTogether } from './rule'

const onStage = () => true

/** Which way a connector from one box to another carries, stored with that role and drawn with those heads. */
function wayWith(factory: Partial<EdgeFactory>, style?: Partial<EdgeStyle>, more?: Partial<EdgeItem>) {
  const doc = drawing(['from', 'to'], [{ ...wire('w', 'from', 'to', '', factory, style), ...more }])
  const [{ connector, says }] = neighboursOf(doc, 'from')
  return wayOf(connector, says)
}

/** A list in short: each connector with its way and the end of it that is at the shape. */
const short = (found: ReturnType<typeof flowOf>) => found.map((one) => `${one.connector.id}: ${one.way} way, its ${one.end} at the shape`)

describe('which way one connector carries', () => {
  it('a hand-off carries one way', () => {
    expect(wayWith({ role: 'flow' })).toBe('one')
  })

  it('a call carries one way, with no way back', () => {
    expect(wayWith({ role: 'call' })).toBe('one')
  })

  it('a use is still', () => {
    expect(wayWith({ role: 'uses' })).toBeNull()
  })

  it('a relation is still', () => {
    expect(wayWith({ role: 'link' })).toBeNull()
  })

  it('a connector stored as a hand-off carries with its data flow switched off', () => {
    expect(wayWith({ role: 'flow' }, undefined, { flow: { enabled: false } })).toBe('one')
  })

  it('arrows at both ends carry both ways', () => {
    expect(wayWith({ role: 'flow' }, { arrowStart: 'arrow', arrowEnd: 'arrow' })).toBe('both')
  })

  it('an arrow at the start alone is still', () => {
    expect(wayWith({ role: 'flow' }, { arrowStart: 'arrow', arrowEnd: 'none' })).toBeNull()
  })

  it('a connector with no head carries one way', () => {
    expect(wayWith({ role: 'flow' }, { arrowStart: 'none', arrowEnd: 'none' })).toBe('one')
  })

  it('a dot or a bar at the start with an arrow at the end carries one way', () => {
    expect(wayWith({ role: 'flow' }, { arrowStart: 'dot', arrowEnd: 'arrow' })).toBe('one')
    expect(wayWith({ role: 'flow' }, { arrowStart: 'bar', arrowEnd: 'arrow' })).toBe('one')
  })
})

describe('the connectors of a shape that carry', () => {
  it('names the end that is at the shape: a hand-off that ends there comes with its target, one that starts there with its source', () => {
    const doc = drawing(['hub', 'before', 'after'], [wire('in', 'before', 'hub'), wire('out', 'hub', 'after')])

    expect(short(flowOf(doc, 'hub', onStage))).toEqual(['in: one way, its target at the shape', 'out: one way, its source at the shape'])
  })

  it('leaves out what is still and keeps the order of the document', () => {
    const doc = drawing(
      ['hub', 'next', 'computer', 'tool', 'owner'],
      [wire('hands', 'hub', 'next', '', { role: 'flow' }), wire('holds', 'hub', 'computer', '', { role: 'uses' }), wire('asks', 'hub', 'tool', '', { role: 'call' }), wire('owned', 'owner', 'hub', '', { role: 'link' })],
    )

    expect(flowOf(doc, 'hub', onStage).map((one) => one.connector.id)).toEqual(['hands', 'asks'])
  })

  it('lists two connectors to one neighbour as two', () => {
    const doc = drawing(['hub', 'next'], [wire('first', 'hub', 'next'), wire('second', 'hub', 'next')])

    expect(flowOf(doc, 'hub', onStage).map((one) => one.connector.id)).toEqual(['first', 'second'])
  })

  it('leaves out a connector whose other shape is not on the stage', () => {
    const doc = drawing(['hub', 'seen', 'hidden'], [wire('shown', 'hub', 'seen'), wire('ghost', 'hub', 'hidden')])

    expect(flowOf(doc, 'hub', (shape) => shape.id !== 'hidden').map((one) => one.connector.id)).toEqual(['shown'])
  })

  it('leaves out a connector from the shape to itself', () => {
    const doc = drawing(['hub'], [wire('again', 'hub', 'hub')])

    expect(flowOf(doc, 'hub', onStage)).toEqual([])
  })

  it('is empty for a shape with no connector and for an id that is no shape of the drawing', () => {
    const doc = drawing(['alone', 'from', 'to'], [wire('w', 'from', 'to')])

    expect(flowOf(doc, 'alone', onStage)).toEqual([])
    expect(flowOf(doc, 'nowhere', onStage)).toEqual([])
  })
})

describe('the connectors that carry in the example "Agent platform 2027"', () => {
  const doc = agentPlatform()
  const called = (label: string): ID => Object.values(doc.nodes).filter((shape) => shape.label === label)[0].id

  it('seven of the eight connectors of "Lead agent" carry, one in and six out, and the one to "Cloud computers" is still', () => {
    const all = neighboursOf(doc, called('Lead agent'))
    const carry = flowOf(doc, called('Lead agent'), onStage)
    const still = all.filter((one) => !carry.some((other) => other.connector === one.connector))

    expect(all).toHaveLength(8)
    expect(carry.map((one) => one.end).sort()).toEqual(['source', 'source', 'source', 'source', 'source', 'source', 'target'])
    expect(still.map((one) => one.other.label)).toEqual(['Cloud computers'])
  })

  it('none of the six connectors of "Cloud computers" carries: five are uses and one is a relation', () => {
    expect(neighboursOf(doc, called('Cloud computers')).map((one) => one.says.role).sort()).toEqual(['link', 'uses', 'uses', 'uses', 'uses', 'uses'])
    expect(flowOf(doc, called('Cloud computers'), onStage)).toEqual([])
  })
})

describe('several connectors together', () => {
  const bothWays = { arrowStart: 'arrow', arrowEnd: 'arrow' } as const
  const together = (...connectors: EdgeItem[]) => wayTogether(neighboursOf(drawing(['hub', 'other'], connectors), 'hub'))

  it('carry if one of them carries', () => {
    expect(together(wire('holds', 'hub', 'other', '', { role: 'uses' }), wire('hands', 'hub', 'other', '', { role: 'flow' }))).toBe('one')
  })

  it('carry both ways only if every one that carries goes both ways', () => {
    const there = wire('there', 'hub', 'other', '', { role: 'flow' }, bothWays)

    expect(together(there, wire('holds', 'hub', 'other', '', { role: 'uses' }))).toBe('both')
    expect(together(there, wire('hands', 'hub', 'other', '', { role: 'flow' }))).toBe('one')
  })

  it('are still where none of them carries', () => {
    expect(together(wire('holds', 'hub', 'other', '', { role: 'uses' }), wire('knows', 'hub', 'other', '', { role: 'link' }))).toBeNull()
  })
})
