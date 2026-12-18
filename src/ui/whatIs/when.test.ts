import { describe, expect, it } from 'vitest'
import { createNode } from '../../model/defaults'
import { showsPicture, whatIsFor } from './when'
import type { WhatIsFacts } from './when'

const layerId = 'l'
const SHAPES = {
  agent: createNode({ id: 'agent', layerId, concept: 'ephemeral-agent' }),
  box: createNode({ id: 'box', layerId, kind: 'box' }),
  words: createNode({ id: 'words', layerId, kind: 'text' }),
  sticky: createNode({ id: 'sticky', layerId, kind: 'note' }),
  picture: createNode({ id: 'picture', layerId, kind: 'image' }),
  product: createNode({ id: 'product', layerId, concept: 'openclaw' }),
  copied: createNode({ id: 'copied', layerId, concept: 'x-mine.openclaw' }),
}

/** The shapes that hold a diagram inside, for a test that says so. */
const holding = (...nodes: string[]): Pick<WhatIsFacts, 'holdsDiagram'> => ({ holdsDiagram: (node) => nodes.includes(node) })

/** The shapes and the connectors that show an explanation, for a test that says so. */
const explaining = (...ids: string[]): Pick<WhatIsFacts, 'explains'> => ({ explains: (item) => ids.includes('node' in item ? item.node : item.connector) })

/** A quiet moment in AI factory: nothing is pointed at, nothing was walked to and nothing is in the way. */
const QUIET: WhatIsFacts = {
  factory: true,
  pointedAt: null,
  pointedAtConnector: null,
  keptAt: null,
  letGoAt: null,
  walkedTo: null,
  selectedAlone: null,
  armed: false,
  dragging: false,
  typing: false,
  layerOpen: false,
  capturing: false,
  moving: false,
  inBreakMarkReach: false,
  onModel: false,
  waitSpeaksFor: () => false,
  holdsDiagram: () => false,
  explains: () => false,
  decided: () => false,
  joins: () => false,
  hasMap: () => false,
  shape: (id) => (Object.hasOwn(SHAPES, id) ? SHAPES[id as keyof typeof SHAPES] : undefined),
}

/** The shape `id` wears `state`, for a test that says so. */
const wearing = (id: keyof typeof SHAPES, state: string): Pick<WhatIsFacts, 'shape'> => ({ shape: (one) => (one === id ? { ...SHAPES[id], state } : QUIET.shape(one)) })

const pointingAt = (node: string, more: Partial<WhatIsFacts> = {}) => whatIsFor({ ...QUIET, pointedAt: node, ...more })
const walkedTo = (node: string, more: Partial<WhatIsFacts> = {}) => whatIsFor({ ...QUIET, walkedTo: node, selectedAlone: node, ...more })
/** The pointer is on a connector that shows an explanation, and on no shape. */
const onExplained = (connector: string, more: Partial<WhatIsFacts> = {}) => whatIsFor({ ...QUIET, pointedAtConnector: connector, ...explaining(connector), ...more })

/** Everything a person can be doing that the card keeps out of the way of. */
const BUSY: Array<[string, Partial<WhatIsFacts>]> = [
  ['a tool other than the arrow is in hand', { armed: true }],
  ['a drag is going on', { dragging: true }],
  ['a name is being typed', { typing: true }],
  ['a menu, a dialog or the list of commands is open', { layerOpen: true }],
  ['a picture or a clip is being made', { capturing: true }],
  ['one diagram is being swapped for another', { moving: true }],
]

describe('when the card says what a shape is', () => {
  it('says nothing while nothing is pointed at and nothing was walked to', () => {
    expect(whatIsFor(QUIET)).toBeNull()
  })

  it('no pointer’s card comes while the small model is in hand: the pointer is on it, or has not yet left it grown', () => {
    expect(pointingAt('agent', { onModel: true })).toBeNull()
    // Nor is a card kept that the pointer had gone onto.
    expect(whatIsFor({ ...QUIET, keptAt: { node: 'agent' }, onModel: true })).toBeNull()
    // The card that a walk by keys brought is the keys'.
    expect(walkedTo('agent', { onModel: true })).toEqual({ node: 'agent', by: 'keys' })
  })

  it('is for the shape the pointer is on: one made from a concept, and a plain outline', () => {
    expect(pointingAt('agent')).toEqual({ node: 'agent', by: 'pointer' })
    expect(pointingAt('box')).toEqual({ node: 'box', by: 'pointer' })
  })

  it('is for the one selected shape a walk by keys arrived at', () => {
    expect(walkedTo('box')).toEqual({ node: 'box', by: 'keys' })
  })

  it('the keys come first: after a walk the pointer rests wherever it was left', () => {
    expect(walkedTo('box', { pointedAt: 'agent' })).toEqual({ node: 'box', by: 'keys' })
  })

  it('a walk counts only while the shape it arrived at is the one selected shape', () => {
    expect(whatIsFor({ ...QUIET, walkedTo: 'box', selectedAlone: null })).toBeNull()
    expect(whatIsFor({ ...QUIET, walkedTo: 'box', selectedAlone: 'agent' })).toBeNull()
  })

  it('stays away from the pointed shape whose card went at a press, a wheel or a key, and comes for another', () => {
    expect(pointingAt('agent', { letGoAt: 'agent' })).toBeNull()
    expect(pointingAt('box', { letGoAt: 'agent' })).toEqual({ node: 'box', by: 'pointer' })
  })

  it('Basic has the card of a shape whose kind has a sentence, by the pointer and by keys, and none for a text, a sticky note or a picture', () => {
    for (const id of ['agent', 'box']) {
      expect(pointingAt(id, { factory: false })).toEqual({ node: id, by: 'pointer' })
      expect(walkedTo(id, { factory: false })).toEqual({ node: id, by: 'keys' })
    }
    for (const id of ['words', 'sticky', 'picture']) {
      expect(pointingAt(id, { factory: false })).toBeNull()
      expect(walkedTo(id, { factory: false })).toBeNull()
    }
  })

  it.each(BUSY)('says nothing in Basic while %s', (_what, busy) => {
    expect(pointingAt('box', { factory: false, ...busy })).toBeNull()
    expect(walkedTo('box', { factory: false, ...busy })).toBeNull()
  })

  it('Basic has the card of a shape that is a named product, by the pointer and by keys, and of a shape of a copied pack that is named alike', () => {
    expect(pointingAt('product', { factory: false })).toEqual({ node: 'product', by: 'pointer' })
    expect(walkedTo('product', { factory: false })).toEqual({ node: 'product', by: 'keys' })
    expect(pointingAt('copied', { factory: false })).toEqual({ node: 'copied', by: 'pointer' })
  })

  it('comes where the card of a wait speaks for a shape that is a named product, in both interfaces: under that card, without its head', () => {
    for (const factory of [true, false]) expect(pointingAt('product', { factory, waitSpeaksFor: () => true })).toEqual({ node: 'product', by: 'pointer', underWait: true })
  })

  it('Basic has the card of a text that shows an explanation, by the pointer and by keys, and of no other text', () => {
    const basic = { factory: false, ...explaining('words') }

    expect(pointingAt('words', basic)).toEqual({ node: 'words', by: 'pointer' })
    expect(walkedTo('words', basic)).toEqual({ node: 'words', by: 'keys' })
    expect(pointingAt('sticky', basic)).toBeNull()
  })

  it('an item that a decision names has a card wherever cards are: Basic’s shape and connector, and in AI factory a text, a sticky note and a picture', () => {
    const named = (...ids: string[]): Pick<WhatIsFacts, 'decided'> => ({ decided: (item) => ids.includes('node' in item ? item.node : item.connector) })

    expect(pointingAt('box', { factory: false, ...named('box') })).toEqual({ node: 'box', by: 'pointer' })
    expect(walkedTo('box', { factory: false, ...named('box') })).toEqual({ node: 'box', by: 'keys' })
    expect(whatIsFor({ ...QUIET, factory: false, pointedAtConnector: 'other', ...named('wire') })).toBeNull()
    for (const id of ['words', 'sticky', 'picture']) {
      expect(pointingAt(id)).toBeNull()
      expect(pointingAt(id, named(id))).toEqual({ node: id, by: 'pointer' })
    }
    expect(whatIsFor({ ...QUIET, factory: false, pointedAtConnector: 'wire', ...named('wire') })).toEqual({ connector: 'wire', by: 'pointer' })
  })

  it('Basic has the card of a picture that holds a diagram inside, and of no other picture', () => {
    const basic = { factory: false, ...holding('picture') }

    expect(pointingAt('picture', basic)).toEqual({ node: 'picture', by: 'pointer' })
    expect(walkedTo('picture', basic)).toEqual({ node: 'picture', by: 'keys' })
    expect(pointingAt('words', basic)).toBeNull()
  })

  it('is for the shape whose card the pointer has gone onto, whatever the scene says the pointer is on', () => {
    expect(whatIsFor({ ...QUIET, keptAt: { node: 'agent' } })).toEqual({ node: 'agent', by: 'pointer' })
    expect(pointingAt('box', { keptAt: { node: 'agent' } })).toEqual({ node: 'agent', by: 'pointer' })
  })

  it('keeps that card though its shape was let go: the press was on the card', () => {
    expect(pointingAt('agent', { keptAt: { node: 'agent' }, letGoAt: 'agent' })).toEqual({ node: 'agent', by: 'pointer' })
  })

  it.each(BUSY)('says nothing while %s', (_what, busy) => {
    expect(pointingAt('agent', busy)).toBeNull()
    expect(walkedTo('agent', busy)).toBeNull()
  })

  it('stands off where the card of a wait speaks for the shape, and there alone', () => {
    const waitSpeaksFor = (node: string) => node === 'agent'

    expect(pointingAt('agent', { waitSpeaksFor })).toBeNull()
    expect(walkedTo('agent', { waitSpeaksFor })).toBeNull()
    expect(pointingAt('box', { waitSpeaksFor })).toEqual({ node: 'box', by: 'pointer' })
  })

  it.each(['words', 'sticky', 'picture'])('says nothing for a %s of a person’s own: it has no sentence', (node) => {
    expect(pointingAt(node)).toBeNull()
    expect(walkedTo(node)).toBeNull()
  })

  it.each(['words', 'sticky', 'picture'])('is for a %s that holds a diagram inside: it has that to show', (node) => {
    expect(pointingAt(node, holding(node))).toEqual({ node, by: 'pointer' })
  })

  it.each(['words', 'sticky', 'picture'])('is for a %s that shows an explanation: it has a person’s own words to show', (node) => {
    expect(pointingAt(node, explaining(node))).toEqual({ node, by: 'pointer' })
    expect(walkedTo(node, explaining(node))).toEqual({ node, by: 'keys' })
  })

  it('comes all the same where the card of a wait speaks, for a shape that holds a diagram inside or shows an explanation: under that card, without its head', () => {
    expect(pointingAt('agent', { ...holding('agent'), waitSpeaksFor: () => true })).toEqual({ node: 'agent', by: 'pointer', underWait: true })
    expect(pointingAt('words', { ...explaining('words'), waitSpeaksFor: () => true })).toEqual({ node: 'words', by: 'pointer', underWait: true })
    expect(walkedTo('agent', { ...holding('agent'), waitSpeaksFor: () => true })).toEqual({ node: 'agent', by: 'keys', underWait: true })
  })

  it('comes where the card of a wait speaks for a shape that has a map of its neighbours too: a hover shows everything its item has', () => {
    const waits = { hasMap: (node: string) => node === 'agent', waitSpeaksFor: () => true }

    expect(pointingAt('agent', waits)).toEqual({ node: 'agent', by: 'pointer', underWait: true })
    expect(walkedTo('agent', waits)).toEqual({ node: 'agent', by: 'keys', underWait: true })
    expect(pointingAt('box', waits)).toBeNull()
  })

  it('comes where the card of a wait speaks for a shape that has a state and nothing else of its own: under that card, to say the state', () => {
    const waits = { ...wearing('agent', 'planned'), waitSpeaksFor: () => true }

    expect(pointingAt('agent', waits)).toEqual({ node: 'agent', by: 'pointer', underWait: true })
    expect(walkedTo('agent', waits)).toEqual({ node: 'agent', by: 'keys', underWait: true })
    expect(pointingAt('box', waits)).toBeNull()
  })

  it('stands off where the card of a wait speaks for a shape whose state says nothing', () => {
    const noWidth = String.fromCodePoint(0x200b)
    for (const state of ['', '   ', noWidth]) expect(pointingAt('agent', { ...wearing('agent', state), waitSpeaksFor: () => true })).toBeNull()
  })

  it('comes as it did for a shape with a state where no wait speaks: with its head', () => {
    expect(pointingAt('agent', wearing('agent', 'planned'))).toEqual({ node: 'agent', by: 'pointer' })
  })

  it.each(['words', 'sticky', 'picture'] as const)('says nothing for a %s with a state, with a wait or without: a state by itself brings no card', (node) => {
    expect(pointingAt(node, wearing(node, 'planned'))).toBeNull()
    expect(pointingAt(node, { ...wearing(node, 'planned'), waitSpeaksFor: () => true })).toBeNull()
  })

  it.each(['words', 'sticky', 'picture'])('says nothing for a %s that connectors alone join to other shapes: a map by itself brings no card', (node) => {
    expect(pointingAt(node, { hasMap: () => true })).toBeNull()
    expect(pointingAt(node, { hasMap: () => true, waitSpeaksFor: () => true })).toBeNull()
  })

  it('says nothing for a shape that is no longer in the drawing', () => {
    expect(pointingAt('gone')).toBeNull()
  })
})

describe('when the card says a person’s own words about a connector', () => {
  it('is for the connector the pointer is on where it shows an explanation, in both interfaces', () => {
    expect(onExplained('wire')).toEqual({ connector: 'wire', by: 'pointer' })
    expect(onExplained('wire', { factory: false })).toEqual({ connector: 'wire', by: 'pointer' })
  })

  it('says nothing in Basic for a connector that shows no explanation, nor in AI factory for one that joins no two shapes of the drawing', () => {
    expect(whatIsFor({ ...QUIET, factory: false, joins: () => true, pointedAtConnector: 'wire' })).toBeNull()
    expect(whatIsFor({ ...QUIET, pointedAtConnector: 'wire' })).toBeNull()
  })

  it('is for every connector that joins two shapes in AI factory, explained or not', () => {
    expect(whatIsFor({ ...QUIET, joins: () => true, pointedAtConnector: 'wire' })).toEqual({ connector: 'wire', by: 'pointer' })
  })

  it('a shape under the pointer comes before a connector, and a shape that was let go does not give way to one', () => {
    expect(onExplained('wire', { pointedAt: 'agent' })).toEqual({ node: 'agent', by: 'pointer' })
    expect(onExplained('wire', { pointedAt: 'agent', letGoAt: 'agent' })).toBeNull()
  })

  it('stays away from the connector whose card went at a press, a wheel or a key', () => {
    expect(onExplained('wire', { letGoAt: 'wire' })).toBeNull()
  })

  it('gives way to the card the pointer has gone onto, and to a walk by keys', () => {
    expect(onExplained('wire', { keptAt: { node: 'agent' } })).toEqual({ node: 'agent', by: 'pointer' })
    expect(onExplained('wire', { walkedTo: 'box', selectedAlone: 'box' })).toEqual({ node: 'box', by: 'keys' })
  })

  it('is for the connector whose card the pointer has gone onto, whatever the pointer is on meanwhile', () => {
    expect(whatIsFor({ ...QUIET, ...explaining('wire'), keptAt: { connector: 'wire' }, pointedAt: 'agent' })).toEqual({ connector: 'wire', by: 'pointer' })
  })

  it('comes where the card of a wait is up as well: a hover shows everything its item has, and no wait says a person’s words', () => {
    expect(onExplained('wire', { waitSpeaksFor: () => true })).toEqual({ connector: 'wire', by: 'pointer' })
  })

  it.each(BUSY)('says nothing while %s', (_what, busy) => {
    expect(onExplained('wire', busy)).toBeNull()
  })
})

describe('whether a card shows the small flat picture of the diagram inside its shape', () => {
  const AT_REST = { presenting: false, runPlays: false }

  it('the pointer’s card shows it in the 2D view and not in the 3D view, where the small 3D model shows that diagram', () => {
    expect(showsPicture('pointer', { ...AT_REST, viewMode: '2d' })).toBe(true)
    expect(showsPicture('pointer', { ...AT_REST, viewMode: '3d' })).toBe(false)
  })

  it('the card that keys brought shows it in both views', () => {
    expect(showsPicture('keys', { ...AT_REST, viewMode: '2d' })).toBe(true)
    expect(showsPicture('keys', { ...AT_REST, viewMode: '3d' })).toBe(true)
  })

  it.each([
    ['someone presents', { presenting: true }],
    ['a run plays', { runPlays: true }],
  ])('in the 3D view the pointer’s card shows it while %s: no small 3D model comes then', (_when, now) => {
    expect(showsPicture('pointer', { ...AT_REST, ...now, viewMode: '3d' })).toBe(true)
  })
})
