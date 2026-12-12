// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { createDocument } from '../../model/defaults'
import { ticketToPullRequest } from '../../samples/factory/ticketToPullRequest'
import { useDoc } from '../../store/docStore'
import { factsNow } from '../whatIs/facts'
import { whatIsFor } from '../whatIs/when'
import type { WhatIsFacts } from '../whatIs/when'
import { between, onStage, takeOut } from './testing/lines'

/**
 * When the card of a connector comes and when not, said through the card's one question (`whatIsFor`): no new
 * rule was written for a connector, so each of the card's rules is held here for one.
 */

/** A pointer at rest on the connector `wire`, which joins two shapes and shows no explanation, in AI factory; nothing else is going on. */
const ON_THE_LINE: WhatIsFacts = {
  factory: true,
  pointedAt: null,
  pointedAtConnector: 'wire',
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
  joins: (connector) => connector === 'wire',
  hasMap: () => false,
  shape: (id) => (id === 'agent' ? { concept: 'ephemeral-agent', kind: 'box' } : undefined),
}
const CARD = { connector: 'wire', by: 'pointer' }

describe('when the card of a connector comes', () => {
  it('for the connector the pointer is on, with the arrow tool and nothing else going on', () => {
    expect(whatIsFor(ON_THE_LINE)).toEqual(CARD)
  })

  it('where the card of a wait is up as well: both come', () => {
    expect(whatIsFor({ ...ON_THE_LINE, waitSpeaksFor: () => true })).toEqual(CARD)
  })

  it('for the connector whose card the pointer has gone onto, whatever the pointer is on meanwhile', () => {
    expect(whatIsFor({ ...ON_THE_LINE, pointedAtConnector: 'other', keptAt: { connector: 'wire' } })).toEqual(CARD)
  })
})

describe('when it does not come', () => {
  it.each<[string, Partial<WhatIsFacts>]>([
    ['Connect or another tool is in hand', { armed: true }],
    ['a drag, a pan or a pull of a piece of the line is going on', { dragging: true }],
    ['a name is being typed', { typing: true }],
    ['a dialog, a menu or the list of commands is open', { layerOpen: true }],
    ['a picture or a clip is being made', { capturing: true }],
    ['the stage moves into or out of a diagram', { moving: true }],
    ['a press, the wheel or a key let it go, until the hand has left the line', { letGoAt: 'wire' }],
    ['the interface is Basic and the connector shows no explanation', { factory: false }],
    ['the connector joins no two shapes of the drawing', { joins: () => false }],
    ['the pointer is on no connector', { pointedAtConnector: null }],
  ])('while %s', (_what, facts) => {
    expect(whatIsFor({ ...ON_THE_LINE, ...facts })).toBeNull()
  })

  it('where a shape lies under the pointer: the shape’s card comes', () => {
    expect(whatIsFor({ ...ON_THE_LINE, pointedAt: 'agent' })).toEqual({ node: 'agent', by: 'pointer' })
  })

  it('while another item’s card is kept: no second card comes on the way into the first', () => {
    expect(whatIsFor({ ...ON_THE_LINE, keptAt: { node: 'agent' } })).toEqual({ node: 'agent', by: 'pointer' })
  })
})

describe('which connector joins two shapes, as the stores say it', () => {
  afterEach(() => useDoc.setState({ doc: createDocument() }))

  it('every connector of an example; not one whose shape at an end is gone, nor one that is not in the drawing', () => {
    onStage(ticketToPullRequest())
    const edge = between('CI pipeline', 'Coding agent')

    expect(Object.keys(useDoc.getState().doc.edges).every((id) => factsNow().joins(id))).toBe(true)
    expect(factsNow().joins('nothing')).toBe(false)
    takeOut(edge.source.nodeId)
    expect(factsNow().joins(edge.id)).toBe(false)
  })
})
