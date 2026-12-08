// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocument } from '../../model/defaults'
import type { ID } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import type { Box } from '../kit/placement'
import { closeCard, openCard, useOpenCard } from '../whatIs/open'
import { backFrom, cameraRests, cardStands, hop, hopBack, shapeRests } from './hop'
import { theLine } from './testing/line'
import { trailNow } from './trail'

/** What happened, in order: each door a hop went through writes its line here. */
const went = vi.hoisted(() => ({ steps: [] as string[], shows: false as boolean | (() => boolean), stage: null as Box | null, shape: null as Box | null, moving: false }))
vi.mock('../../commands/context', async (original) => ({
  ...(await original<typeof import('../../commands/context')>()),
  selectFromKeyboard: (ids: readonly ID[]) => void went.steps.push(`select ${ids.join(' ')}`),
  revealNodes: (ids: readonly ID[]) => void went.steps.push(`reveal ${ids.join(' ')}`),
}))
vi.mock('./shows', () => ({
  showShape: (id: ID) => {
    went.steps.push(`show ${id}`)
    return typeof went.shows === 'function' ? went.shows() : went.shows
  },
}))
vi.mock('../../scene/stage/marked', () => ({ restBeside: (id: ID, hung: Element | null) => void went.steps.push(`rest ${id} beside ${hung?.id}`) }))
vi.mock('../../scene/stage/Rig', () => ({ drawnAtRest: () => (went.moving ? () => ({ x: 0, y: 0, behind: false }) : null) }))
vi.mock('../whatIs/onStage', async (original) => ({ ...(await original<typeof import('../whatIs/onStage')>()), stageOnScreen: () => went.stage, shapeOnScreen: () => went.shape }))

/*
 * The hop's order, on stand-ins for the doors it goes through: the one door that takes a shape in hand, the
 * camera's least move, the door that shows what is not shown, the camera's rest beside a card, and the rig that
 * says whether a move is under way.
 */

/** The layer "People" of the tests' drawing is hidden, shown, locked. */
const people = (patch: { visible?: boolean; locked?: boolean }) => useDoc.setState(({ doc }) => ({ doc: { ...doc, layers: doc.layers.map((layer) => (layer.id === 'people' ? { ...layer, ...patch } : layer)) } }))
const CORNER = { left: 300, top: 200 }
const BY_POINTER = { by: 'pointer', corner: CORNER } as const
const opened = () => useOpenCard.getState()

beforeEach(() => {
  went.steps.length = 0
  went.shows = false
  went.stage = null
  went.shape = null
  went.moving = false
  useDoc.setState({ doc: theLine() })
  useUI.setState({ appMode: 'factory', presenting: false, focusLayerIds: [], ghostLayerIds: [], shownNodeIds: null, selection: { nodeIds: [], edgeIds: [] } })
})

afterEach(() => {
  closeCard()
  useUI.setState({ presenting: false })
  useDoc.setState({ doc: createDocument() })
})

describe('a press on a neighbour', () => {
  it('takes it in hand by the one door, then its card comes at once at the corner of the card that was pressed, for the hand that pressed', () => {
    hop('agent', 'pr', BY_POINTER)

    expect(went.steps).toEqual(['select pr'])
    expect(opened()).toMatchObject({ item: { node: 'pr' }, by: 'pointer', corner: CORNER })
  })

  it('goes to a sticky note as to any other neighbour', () => {
    hop('agent', 'memo', BY_POINTER)

    expect(went.steps).toEqual(['select memo'])
    expect(opened().item).toEqual({ node: 'memo' })
  })

  it('does nothing for a shape that is gone', () => {
    hop('agent', 'nobody', BY_POINTER)

    expect(went.steps).toEqual([])
    expect(opened().item).toBeNull()
  })

  it('asks the door first for a neighbour that is not shown, and goes to it once it is shown', () => {
    people({ visible: false })
    went.shows = () => (people({ visible: true }), true)

    hop('agent', 'reviewer', BY_POINTER)

    expect(went.steps).toEqual(['show reviewer', 'select reviewer'])
    expect(opened().item).toEqual({ node: 'reviewer' })
  })

  it('selects nothing, moves nothing and opens no card where the door shows nothing: the way back is what it was', () => {
    openCard({ node: 'agent' }, 'pointer')
    const before = opened().item
    people({ visible: false })

    hop('agent', 'reviewer', BY_POINTER)

    expect(went.steps).toEqual(['show reviewer'])
    expect(opened().item).toBe(before)
    expect(trailNow()).toEqual([])
  })

  it('brings a neighbour on a locked layer into view and shows its card: nothing is selected', () => {
    people({ locked: true })

    hop('agent', 'reviewer', BY_POINTER)

    expect(went.steps).toEqual(['reveal reviewer'])
    expect(opened().item).toEqual({ node: 'reviewer' })
  })

  it('looks at a neighbour on a dimmed layer in the same way', () => {
    useUI.setState({ focusLayerIds: [useDoc.getState().doc.layers[0].id] })

    hop('agent', 'reviewer', BY_POINTER)

    expect(went.steps).toEqual(['reveal reviewer'])
  })

  it('shows a layer that is hidden AND locked, then looks at the shape: it is gone to as what it now is', () => {
    people({ visible: false, locked: true })
    went.shows = () => (people({ visible: true }), true)

    hop('agent', 'reviewer', BY_POINTER)

    expect(went.steps).toEqual(['show reviewer', 'reveal reviewer'])
    expect(opened().item).toEqual({ node: 'reviewer' })
  })
})

describe('in front of a room', () => {
  beforeEach(() => useUI.setState({ presenting: true }))

  it('selects nothing: the neighbour is brought into view and the card shows it', () => {
    hop('agent', 'pr', BY_POINTER)

    expect(went.steps).toEqual(['reveal pr'])
    expect(opened()).toMatchObject({ item: { node: 'pr' }, corner: CORNER })
  })

  it('shows nothing that is not shown: no press changes the drawing there', () => {
    people({ visible: false })
    went.shows = true

    hop('agent', 'reviewer', BY_POINTER)

    expect(went.steps).toEqual([])
    expect(opened().item).toBeNull()
  })
})

describe('once the card of arrival stands', () => {
  const STAGE = { left: 52, top: 80, width: 932, height: 614 }
  const card = Object.assign(document.createElement('div'), { id: 'card-of-arrival' })

  it('brings a shape that was not whole on the stage as the press was made to rest beside that card, once a hop', () => {
    went.stage = STAGE
    went.shape = { left: 960, top: 300, width: 60, height: 40 }
    hop('agent', 'pr', BY_POINTER)

    cardStands(card)
    cardStands(card)

    expect(went.steps).toEqual(['select pr', 'rest pr beside card-of-arrival'])
  })

  it('moves nothing for a shape that was whole on the stage: the card gave way to it, or stands clear of it', () => {
    went.stage = STAGE
    went.shape = { left: 500, top: 300, width: 60, height: 40 }
    hop('agent', 'pr', BY_POINTER)

    cardStands(card)

    expect(went.steps).toEqual(['select pr'])
  })

  it('moves nothing for a card that another door opened meanwhile', () => {
    went.stage = STAGE
    went.shape = null
    hop('agent', 'pr', BY_POINTER)
    openCard({ node: 'agent' }, 'keys')

    cardStands(card)

    expect(went.steps).toEqual(['select pr'])
  })
})

describe('once the camera rests', () => {
  const STAGE = { left: 52, top: 80, width: 932, height: 614 }
  /** The card of arrival, where it stands on the page: at the corner of the card that was pressed. */
  const cardAt = (box: Box): Element => Object.assign(document.createElement('div'), { getBoundingClientRect: () => box })
  const card = cardAt({ ...CORNER, width: 324, height: 230 })

  it('says that the camera rests while the rig has no move under way', () => {
    expect(cameraRests()).toBe(true)
    went.moving = true
    expect(cameraRests()).toBe(false)
  })

  it('the card gives way to the shape the camera brought under it: it stands at the shape', () => {
    went.stage = STAGE
    went.shape = { left: 960, top: 300, width: 60, height: 40 }
    hop('agent', 'pr', BY_POINTER)
    went.shape = { left: 400, top: 300, width: 60, height: 40 }

    shapeRests(card)

    expect(opened()).toMatchObject({ item: { node: 'pr' }, corner: null })
    expect(trailNow()).toEqual(['agent'])
  })

  it('the card stays where the shape came to rest clear of it, and beside a shape it shares no more than 4 px with', () => {
    went.stage = STAGE
    hop('agent', 'pr', BY_POINTER)

    went.shape = { left: 700, top: 300, width: 60, height: 40 }
    shapeRests(card)
    went.shape = { left: 244, top: 300, width: 60, height: 40 }
    shapeRests(card)

    expect(opened().corner).toEqual(CORNER)
  })

  it('the card stays where the shape is still not whole on the stage: the camera is held, and nothing moved', () => {
    went.stage = STAGE
    went.shape = { left: 40, top: 300, width: 60, height: 40 }
    hop('agent', 'pr', BY_POINTER)

    shapeRests(cardAt({ left: 60, top: 200, width: 324, height: 230 }))

    expect(opened().corner).toEqual(CORNER)
  })

  it('the card that is no longer whole on the stage, which has another size, is moved back onto it by what it lacks', () => {
    went.stage = STAGE
    hop('agent', 'pr', BY_POINTER)
    // The window was made smaller: the stage ends at 704 and at 594, and the kit kept the card in the window alone.
    went.stage = { left: 52, top: 80, width: 652, height: 514 }

    shapeRests(cardAt({ left: 534, top: 137, width: 324, height: 239 }))

    expect(opened().corner).toEqual({ left: 372, top: 137 })
  })

  it('keeps the opening it has: the same card, with its way back, stands anew', () => {
    went.stage = STAGE
    hop('agent', 'pr', BY_POINTER)
    const opening = opened().item
    went.shape = { left: 400, top: 300, width: 60, height: 40 }

    shapeRests(card)

    expect(opened().item).toBe(opening)
  })
})

describe('the way back', () => {
  it('grows by the shape that was left at every hop', () => {
    hop('ticket', 'agent', BY_POINTER)
    hop('agent', 'pr', BY_POINTER)

    expect(trailNow()).toEqual(['ticket', 'agent'])
  })

  it('“Back” goes to the shape left last as a press on its tile would, and takes it off the way back', () => {
    hop('ticket', 'agent', BY_POINTER)
    hop('agent', 'pr', BY_POINTER)
    went.steps.length = 0

    hopBack({ by: 'pointer', corner: { left: 10, top: 20 } })

    expect(went.steps).toEqual(['select agent'])
    expect(opened()).toMatchObject({ item: { node: 'agent' }, corner: { left: 10, top: 20 } })
    expect(trailNow()).toEqual(['ticket'])
  })

  it('passes over a shape that has left the drawing, and one that is not shown', () => {
    hop('ticket', 'reviewer', BY_POINTER)
    hop('reviewer', 'agent', BY_POINTER)
    hop('agent', 'pr', BY_POINTER)
    useDoc.setState(({ doc }) => ({ doc: { ...doc, nodes: Object.fromEntries(Object.entries(doc.nodes).filter(([id]) => id !== 'agent')) } }))
    people({ visible: false })

    expect(backFrom(trailNow())).toEqual({ to: 'ticket', left: [] })
    hopBack(BY_POINTER)

    expect(opened().item).toEqual({ node: 'ticket' })
    expect(trailNow()).toEqual([])
  })

  it('leads nowhere once the card has closed, and “Back” then does nothing', () => {
    hop('ticket', 'agent', BY_POINTER)
    closeCard()
    went.steps.length = 0

    hopBack(BY_POINTER)

    expect(went.steps).toEqual([])
    expect(opened().item).toBeNull()
  })

  it('leads nowhere from a card that “More” or “What is this shape?” opened', () => {
    hop('ticket', 'agent', BY_POINTER)
    openCard({ node: 'agent' }, 'keys')

    expect(trailNow()).toEqual([])
  })
})
