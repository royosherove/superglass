import { describe, expect, it } from 'vitest'
import type { BlockWays } from '../../model/block'
import type { ArchDocument, ID } from '../../model/types'
import { OFFERED_PARTS, PARTS } from '../../patterns/registry'
import { loadSample } from '../../samples'
import { found, greyedWhy, NO_PLACE, offeredBlocks, placeAsked, waysOffered } from './offered'

const blocks = offeredBlocks(undefined, true)
const names = (typed: string): string[] => found(blocks, typed).map((one) => one.block.name)
const doc = loadSample('ticket-to-pull-request') as ArchDocument
const named = (name: string): ID => Object.values(doc.nodes).find((node) => node.label === name)?.id as ID

describe('the blocks the dialog offers', () => {
  it('are the app’s parts, each once, in the catalogue’s order', () => {
    expect(blocks.map((one) => one.id)).toEqual(OFFERED_PARTS.map((part) => part.id))
    expect(blocks.map((one) => one.block.name)).toEqual(OFFERED_PARTS.map((part) => part.name))
  })

  it('are the six parts of the first pattern in their order, though the registry lists the parts of every pattern', () => {
    expect(blocks.map((one) => one.id)).toEqual(['tickets', 'coding-agents', 'checks', 'review', 'release-gate', 'deploy'])
    expect(PARTS.length).toBeGreaterThan(blocks.length)
    expect(PARTS.slice(0, blocks.length)).toEqual(OFFERED_PARTS)
  })

  it('each hand the model ways that name shapes of the block’s own document: nothing is guessed', () => {
    for (const { block } of blocks) {
      const ways: BlockWays = block.ways
      const said = [...(ways.in !== undefined ? [ways.in] : []), ...ways.outs.map((out) => out.from), ...ways.backs.map((back) => back.from)]
      expect(said.filter((id) => !block.doc.nodes[id]), block.name).toEqual([])
      expect(block.doc.factory?.scenarios[0].steps.length, block.name).toBeGreaterThan(0)
      expect(block.doc.diagrams, block.name).toBeUndefined()
    }
  })

  it('come without their steps in Basic, which tells no story', () => {
    expect(offeredBlocks(undefined, false).map((one) => one.block.doc.factory)).toEqual(OFFERED_PARTS.map(() => undefined))
  })
})

describe('the search over names, sentences and words', () => {
  it('puts first the block whose name or word is what was typed', () => {
    expect(names('gate')[0]).toBe('Release gate')
    expect(names('review gate')[0]).toBe('Review')
    expect(names('approval')[0]).toBe('Release gate')
    expect(names('deploy')[0]).toBe('Deploy')
    expect(names('  CI ')[0]).toBe('Checks')
  })

  it('reads the sentence too, after the names and the words', () => {
    expect(names('office hours')).toEqual(['Tickets'])
    expect(names('agents')[0]).toBe('Coding agents')
  })

  it('offers all of them for nothing typed and none for what none of them says', () => {
    expect(names('')).toEqual(OFFERED_PARTS.map((part) => part.name))
    expect(names('kubernetes')).toEqual([])
  })
})

describe('where the selection asks for a block', () => {
  it('is after its one shape, on its one connector, in free room for none', () => {
    const line = Object.keys(doc.edges)[0]
    expect(placeAsked(doc, { nodeIds: [], edgeIds: [] })).toEqual({})
    expect(placeAsked(doc, { nodeIds: [named('Main branch')], edgeIds: [] })).toEqual({ after: named('Main branch') })
    expect(placeAsked(doc, { nodeIds: [], edgeIds: [line] })).toEqual({ on: line })
  })

  it('is a sentence for anything else, and for ids the diagram does not have nothing is selected', () => {
    expect(placeAsked(doc, { nodeIds: [named('Main branch'), named('Reviewer'), named('CI pipeline')], edgeIds: [] })).toBe(NO_PLACE)
    expect(placeAsked(doc, { nodeIds: [named('Main branch')], edgeIds: [Object.keys(doc.edges)[0]] })).toBe(NO_PLACE)
    expect(placeAsked(doc, { nodeIds: ['gone'], edgeIds: [] })).toEqual({})
  })
})

describe('the row "Where"', () => {
  it('lists each way out of a shape that several hand-offs leave, in the order drawn, and last a second way out', () => {
    const ci = named('CI pipeline')
    const ways = waysOffered(doc, ci)
    expect(ways.map((one) => one.label)).toEqual(['Before Reviewer agent, on “passed”', 'Before Coding agent, on “failed”', 'As a second way out'])
    expect(ways.map((one) => one.at)).toEqual([{ on: ways[0].value }, { on: ways[1].value }, { after: ci, branch: true }])
  })

  it('is not there for a shape that one hand-off leaves, or none', () => {
    expect(waysOffered(doc, named('Pull request'))).toEqual([])
    expect(waysOffered(doc, named('Main branch'))).toEqual([])
  })
})

describe('a block that only starts work', () => {
  it('is greyed with its reason where it would be wired, and offered with nothing selected', () => {
    const tickets = blocks.find((one) => one.id === 'tickets')
    const gate = blocks.find((one) => one.id === 'release-gate')
    if (!tickets || !gate) throw new Error('the parts Tickets and Release gate')
    expect(greyedWhy(tickets, { after: named('Main branch') })).toBe('“Tickets” only starts work: nothing can lead into it. Insert it with nothing selected.')
    expect(greyedWhy(tickets, {})).toBeNull()
    expect(greyedWhy(gate, { after: named('Main branch') })).toBeNull()
  })
})
