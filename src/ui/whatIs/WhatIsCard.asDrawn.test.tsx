// @vitest-environment jsdom
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { LINE_MEANINGS } from '../../model/lineMeaning'
import { FIXTURE_PHASES, phasesFixture } from '../../model/phasesFixture'
import type { ArchDocument, ID } from '../../model/types'
import { hold } from '../../scene/stage/testing/laterPlace'
import { useDoc } from '../../store/docStore'
import { wearOnStage } from '../../store/shapeOnStage'
import { useUI } from '../../store/uiStore'
import type { Box } from '../kit/placement'
import { arrivedBy } from '../neighbours/trail'
import { factsNow } from './facts'
import { closeCard, openCard, useOpenCard } from './open'
import { card, now, pointAt, rest, theCardOnAPage } from './testing/cardOnPage'

vi.mock('../layerSign/box', () => ({ layerSignBox: (): Box | null => null }))
vi.mock('../diagramPicture/usePicture', () => ({ loadPictureMaker: async () => () => null, usePicture: () => null }))

/*
 * Both cards, the one that comes to a hand and the one that is open, say a shape as the stage draws it: with a
 * phase shown from which on it has another name and is another shape, and at a step of a told story that gives it
 * a name and a state. The drawing of three phases, in which Review is a database named "Night desk" from Pilot on.
 */

theCardOnAPage()

const { today: TODAY, pilot: PILOT, scale: SCALE } = FIXTURE_PHASES
const REVIEW = 'n_review'
/** The connector that leaves Review: it says what it means of its two shapes, and work takes it when Review ends as failed. */
const LEAVES = 'e_review_manual_deploy'

function drawing(): ArchDocument {
  const doc = phasesFixture()
  doc.nodes[REVIEW].later = [{ from: PILOT, concept: 'database', label: 'Night\ndesk' }]
  Object.assign(doc.edges[LEAVES], { means: LINE_MEANINGS[0], factory: { role: 'flow', on: 'failed' } })
  return doc
}

const press = (phase: ID | null) => act(() => hold(phase))
const told = (looks: Record<ID, { label?: string; state?: string }>) => act(() => wearOnStage(new Map(Object.entries(looks))))
const pointAtLine = (edgeId: string) => {
  pointAt(null)
  act(() => useUI.getState().setHovered({ nodeId: null, edgeId }))
  rest()
}

const opened = () => document.querySelector<HTMLElement>('.whatis-open__card')
const texts = (of: HTMLElement | null, selector: string) => [...(of?.querySelectorAll(selector) ?? [])].map((one) => one.textContent)
/** The name, the kind and the state at the head of a card. */
const head = (of: HTMLElement | null) => ['.whatis__name', '.whatis__kind', '.whatis__state'].map((part) => texts(of, part)[0] ?? '')
const middle = (of: HTMLElement | null) => texts(of, '.neighbours__self-name')
const tiles = (of: HTMLElement | null) => texts(of, '.neighbours__tile .neighbours__name')

beforeEach(() => act(() => useDoc.getState().setDocument(drawing())))
afterEach(() => {
  act(() => closeCard())
  told({})
  press(null)
})

describe.each(['factory', 'basic'] as const)('the card of a shape in %s', (appMode) => {
  beforeEach(() => now({ appMode }))

  it.each([
    ['no phase', null, ['Review', 'Reviewer', '']],
    ['the first phase', TODAY, ['Review', 'Reviewer', '']],
    ['the phase that renames it', PILOT, ['Night desk', 'Database', '']],
    ['a phase after that one', SCALE, ['Night desk', 'Database', '']],
  ])('says the name and the kind that the stage draws with %s shown, in its head and in the middle of its map', (_, phase, says) => {
    press(phase)
    pointAt(REVIEW)
    rest()
    expect(head(card())).toEqual(says)
    expect(middle(card())).toEqual([says[0]])

    act(() => openCard({ node: REVIEW }, 'keys'))
    expect(head(opened())).toEqual(says)
    expect(middle(opened())).toEqual([says[0]])
  })

  it('turns its words while it stands: at a press on another phase, and at a step of a story that gives a name and a state', () => {
    pointAt(REVIEW)
    rest()
    const stands = card()
    press(PILOT)
    expect(head(card())).toEqual(['Night desk', 'Database', ''])
    told({ [REVIEW]: { label: 'Held', state: 'blocked' } })
    expect(head(card())).toEqual(['Held', 'Database', 'State: blocked'])
    told({})
    press(TODAY)
    expect(head(card())).toEqual(['Review', 'Reviewer', ''])
    expect(card()).toBe(stands)
  })

  it('does so in the card that is open, which is named anew for a screen reader', () => {
    act(() => openCard({ node: REVIEW }, 'keys'))
    const named = () => document.querySelector('.whatis-open')?.closest('[aria-label]')?.getAttribute('aria-label')
    expect(named()).toBe('What Review is')
    press(PILOT)
    expect([named(), ...head(opened())]).toEqual(['What Night desk is', 'Night desk', 'Database', ''])
    told({ [REVIEW]: { state: 'blocked' } })
    expect(head(opened())).toEqual(['Night desk', 'Database', 'State: blocked'])
  })

  it('names a neighbour on its tile, and the shape that the way back leads to, as the stage draws them', () => {
    press(PILOT)
    act(() => {
      openCard({ node: 'n_manual_deploy' }, 'keys')
      arrivedBy([REVIEW], null)
    })
    expect(tiles(opened())).toContain('Night desk')
    expect(texts(opened(), '.neighbours__back-name')).toEqual(['Back to Night desk'])
    press(TODAY)
    expect(tiles(opened())).toContain('Review')
    expect(texts(opened(), '.neighbours__back-name')).toEqual(['Back to Review'])
  })
})

describe('the map of a shape with a phase shown', () => {
  const side = (of: HTMLElement | null, at: 'in' | 'out') => texts(of, `.neighbours__tiles[data-side='${at}'] .neighbours__name`)
  const sides = (of: HTMLElement | null) => [...texts(of, '.neighbours__head'), side(of, 'in'), side(of, 'out')]

  it.each([
    ['no phase', null, ['Comes in · 2', 'Goes out · 2', ['Build', 'Reviewer agent'], ['Deploy pipeline', 'Manual deploy']]],
    ['the first phase', TODAY, ['Comes in · 1', 'Goes out · 1', ['Build'], ['Manual deploy']]],
    ['a phase in which a connector is gone between two shapes that stay', PILOT, ['Comes in · 1', 'Goes out · 1', ['Reviewer agent'], ['Manual deploy']]],
    ['a phase in which a shape is gone and another comes', SCALE, ['Comes in · 1', 'Goes out · 1', ['Reviewer agent'], ['Deploy pipeline']]],
  ])('counts and shows the connectors that are there with %s, in both cards', (_, phase, says) => {
    press(phase)
    pointAt(REVIEW)
    rest()
    expect(sides(card())).toEqual(says)
    act(() => openCard({ node: REVIEW }, 'keys'))
    expect(sides(opened())).toEqual(says)
  })

  it('follows a press on another phase, and goes where that phase joins the shape to none', () => {
    const doc = drawing()
    doc.edges.e_ticket_build.until = PILOT
    act(() => useDoc.getState().setDocument(doc))
    pointAt('n_ticket')
    rest()
    expect(sides(card())).toEqual(['Nothing comes in', 'Goes out · 1', [], ['Build']])
    press(PILOT)
    expect(head(card())[0]).toBe('Ticket')
    expect(card()?.querySelector('.neighbours')).toBeNull()
    expect(factsNow().hasMap('n_ticket')).toBe(false)
    press(TODAY)
    expect(side(card(), 'out')).toEqual(['Build'])
  })
})

describe('the card of a connector whose end has another name on the stage', () => {
  const lines = (of: HTMLElement | null) => Object.fromEntries([...(of?.querySelectorAll<HTMLElement>('[data-line]') ?? [])].map((line) => [line.dataset.line, line.textContent]))

  it('says that name in its own, in every sentence and on the tile of that end', () => {
    pointAtLine(LEAVES)
    expect(head(card())[0]).toBe('Review to Manual deploy')
    press(PILOT)
    expect(head(card())[0]).toBe('Night desk to Manual deploy')
    expect(tiles(card())).toEqual(['Night desk', 'Manual deploy'])
    expect(lines(card()).means).toBe('Night desk trusts Manual deploy.')
    expect(lines(card()).taken).toBe('Taken when Night desk ends as failed.')
    told({ n_manual_deploy: { label: 'By hand' } })
    expect(head(card())[0]).toBe('Night desk to By hand')
    expect(lines(card())).toMatchObject({ means: 'Night desk trusts By hand.', is: 'A hand-off: the work travels on to By hand.' })

    act(() => openCard({ connector: LEAVES }, 'keys'))
    expect(head(opened())[0]).toBe('Night desk to By hand')
    expect(tiles(opened())).toEqual(['Night desk', 'By hand'])
  })
})

describe('the card that is open when another phase is shown', () => {
  const isOpen = () => opened() !== null
  const AGENT = 'n_reviewer_agent'

  it('goes with its shape where that phase does not have it, as it goes with a shape that is deleted', () => {
    press(PILOT)
    act(() => openCard({ node: AGENT }, 'keys'))
    expect(isOpen()).toBe(true)
    press(TODAY)
    expect([isOpen(), useOpenCard.getState().item]).toEqual([false, null])
    const afterPhase = document.activeElement
    press(PILOT)
    expect(isOpen()).toBe(false)

    act(() => openCard({ node: AGENT }, 'keys'))
    act(() => useDoc.getState().removeNodes([AGENT]))
    expect(isOpen()).toBe(false)
    expect(document.activeElement).toBe(afterPhase)
  })

  it('goes with a connector that the phase does not have, one that lost an end and one that is gone between two shapes', () => {
    act(() => openCard({ connector: 'e_reviewer_agent_review' }, 'keys'))
    press(TODAY)
    expect(isOpen()).toBe(false)
    act(() => openCard({ connector: 'e_build_review' }, 'keys'))
    expect(isOpen()).toBe(true)
    press(PILOT)
    expect(isOpen()).toBe(false)
  })

  it('stays where the phase has what it is for, and where all phases are shown again', () => {
    act(() => openCard({ node: REVIEW }, 'keys'))
    for (const phase of [TODAY, PILOT, SCALE, null]) {
      press(phase)
      expect(isOpen(), String(phase)).toBe(true)
    }
  })

  it('stays while a step of a story leaves its shape out of what is shown', () => {
    press(PILOT)
    act(() => openCard({ node: AGENT }, 'keys'))
    act(() => useUI.getState().showOnly([REVIEW], 'story'))
    expect(isOpen()).toBe(true)
    act(() => useUI.getState().showOnly(null))
    expect(isOpen()).toBe(true)
  })
})

describe('what stays with the file', () => {
  it('is all of it: the cards write nothing, and the door to the explanation takes the shape of the file', () => {
    const file = useDoc.getState().doc
    press(PILOT)
    act(() => openCard({ node: REVIEW }, 'keys'))
    act(() => opened()?.querySelector<HTMLElement>('.whatis__edit')?.click())
    expect(useUI.getState().selection).toEqual({ nodeIds: [REVIEW], edgeIds: [] })
    expect(useDoc.getState().doc).toBe(file)
  })
})

it('whether a shape has a card goes by the kind that the stage draws', () => {
  const kind = () => factsNow().shape(REVIEW)?.concept
  expect(kind()).toBe('reviewer')
  press(PILOT)
  expect(kind()).toBe('database')
})
