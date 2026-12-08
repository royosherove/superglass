// @vitest-environment jsdom
import { act } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { DRAG_A_DOT, ZOOM_FOR_DOTS } from '../../pointer/words'
import { DOT_SIDES } from '../../scene/interaction/dots'
import type { DotSide } from '../../scene/interaction/dots'
import { sayHeldBack } from '../../scene/interaction/view/dotsHeldBack'
import { useVisuals } from '../../scene/interaction/visuals'
import { useUI } from '../../store/uiStore'
import type { Box } from '../kit/placement'
import { AGENT, card, pointAt, rest, says, theCardOnAPage } from './testing/cardOnPage'

vi.mock('../layerSign/box', () => ({ layerSignBox: (): Box | null => null }))
/** Whether this person has pulled a dot twice (src/scene/interaction/view/dotsLearned.ts): a case says. */
const person = vi.hoisted(() => ({ learned: false }))
vi.mock('../../scene/interaction/view/dotsLearned', () => ({ dotsAreLearned: () => person.learned, onDotsLearned: () => () => {} }))
// The maker of the small picture is src/ui/diagramPicture's own to test: here a row draws its empty plate.
vi.mock('../diagramPicture/usePicture', () => ({ loadPictureMaker: async () => () => null, usePicture: () => null }))

/*
 * The line at the foot of a shape's card that says zooming in brings the connection dots the shape holds back
 * (the card is what a person reads, so the word stands there first), and, where the
 * shape offers them all, how a line is pulled from one, in a DOM without
 * layout. Which dots are held back is the dots' own to say (src/scene/interaction/view/dotsHeldBack.ts); how the
 * line looks is seen in the running app.
 */

theCardOnAPage()

const dotsLine = (): string | null => card()?.querySelector('.whatis__dots')?.textContent ?? null
/** The dots of the shape are up for the pointer, or have left the stage. */
const dotsUp = (nodeId: string | null) => act(() => useVisuals.setState({ dotHostId: nodeId }))
const held = (sides: readonly DotSide[], is = true) => act(() => sides.forEach((side) => sayHeldBack('agent', side, is)))

afterEach(() => {
  for (const side of DOT_SIDES) sayHeldBack('agent', side, false)
  useVisuals.setState({ dotHostId: null })
  useUI.getState().select({ nodeIds: [] })
  person.learned = false
})

describe('the foot of a shape’s card says that zooming in brings the dots the shape holds back, and how a line is pulled where it offers them all', () => {
  it('says that zooming in brings the other sides where the shape holds some of its dots back: one line, the card’s last', () => {
    pointAt('agent')
    dotsUp('agent')
    held(['e', 's'])
    rest()

    expect(says()).toEqual(AGENT)
    expect(dotsLine()).toBe(ZOOM_FOR_DOTS.some)
    expect(card()?.lastElementChild?.className).toBe('whatis__dots')
  })

  it('says that zooming in brings the shape its dots where it offers none', () => {
    pointAt('agent')
    dotsUp('agent')
    held(DOT_SIDES)
    rest()

    expect(dotsLine()).toBe(ZOOM_FOR_DOTS.all)
  })

  it('says how a line is pulled where every dot of the shape is offered: one line, the card’s last', () => {
    pointAt('agent')
    dotsUp('agent')
    rest()

    expect(says()).toEqual(AGENT)
    expect(dotsLine()).toBe(DRAG_A_DOT)
    expect(card()?.lastElementChild?.className).toBe('whatis__dots')
  })

  it('says nothing of the pull on a selected shape', () => {
    act(() => useUI.getState().select({ nodeIds: ['agent'] }))
    pointAt('agent')
    dotsUp('agent')
    rest()

    expect(dotsLine()).toBeNull()
  })

  it('has no line where every dot of the shape is offered, once a dot has been pulled twice: the card is what it was', () => {
    person.learned = true
    pointAt('agent')
    dotsUp('agent')
    rest()

    expect(says()).toEqual(AGENT)
    expect(dotsLine()).toBeNull()
    expect([...(card()?.children ?? [])].map((part) => part.className)).not.toContain('whatis__dots')
  })

  it('keeps its line while the shape’s dots have left the stage: the hand has gone into the card', () => {
    pointAt('agent')
    dotsUp('agent')
    held(['e'])
    rest()
    dotsUp(null)
    held(['e'], false)

    expect(dotsLine()).toBe(ZOOM_FOR_DOTS.some)
  })
})
