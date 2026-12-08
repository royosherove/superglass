import { describe, expect, it } from 'vitest'
import { FROM_EDGE } from '../whatIs/place'
import { staysAt, wholeOn } from './stays'

/** The stage of Build at 1280 x 720: it begins under the top bar and right of the rail. */
const STAGE = { left: 52, top: 80, width: 932, height: 614 }
/** The open card of a shape with a map. */
const CARD = { width: 324, height: 230 }
/** A shape far from every card of these cases. */
const FAR = { left: 800, top: 600, width: 60, height: 40 }

describe('where the card of arrival stands', () => {
  it('stands where the last card stood where it is whole on the stage there', () => {
    expect(staysAt({ left: 300, top: 200 }, CARD, STAGE, FAR)).toEqual({ left: 300, top: 200 })
  })

  it('comes at the corner itself before its size is known: it says its size there', () => {
    expect(staysAt({ left: 300, top: 640 }, null, STAGE, FAR)).toEqual({ left: 300, top: 640 })
  })

  it('is moved up by what it lacks under its corner, and stays in its column', () => {
    const foot = STAGE.top + STAGE.height - FROM_EDGE
    expect(staysAt({ left: 300, top: 520 }, CARD, STAGE, FAR)).toEqual({ left: 300, top: foot - CARD.height })
  })

  it('is moved left by what it lacks to its right, and stays at its height', () => {
    const edge = STAGE.left + STAGE.width - FROM_EDGE
    expect(staysAt({ left: 800, top: 200 }, CARD, STAGE, FAR)).toEqual({ left: edge - CARD.width, top: 200 })
  })

  it('is never turned to the other side of a corner at the stage’s right edge: it is moved left by what it lacks, no more', () => {
    const edge = STAGE.left + STAGE.width
    const stands = staysAt({ left: edge - 10, top: 200 }, CARD, STAGE, null)
    expect(stands).toEqual({ left: edge - FROM_EDGE - CARD.width, top: 200 })
    expect(stands!.left + CARD.width).toBeGreaterThan(edge - 10)
  })

  it('stands whole in the lowest third of the stage: up by what it lacks, with the hand’s place still inside it', () => {
    const corner = { left: 400, top: STAGE.top + (STAGE.height * 5) / 6 }
    const stands = staysAt(corner, CARD, STAGE, FAR)!
    expect(wholeOn({ ...stands, ...CARD }, STAGE)).toBe(true)
    expect(stands.left).toBe(corner.left)
    expect(stands.top).toBeLessThan(corner.top)
    expect(stands.top + CARD.height).toBeGreaterThan(corner.top)
  })

  it('never passes the stage’s top or left edge, for a card that is larger than the stage or began outside it', () => {
    expect(staysAt({ left: 8, top: 8 }, CARD, STAGE, FAR)).toEqual({ left: STAGE.left + FROM_EDGE, top: STAGE.top + FROM_EDGE })
    expect(staysAt({ left: 300, top: 200 }, { width: 324, height: 900 }, STAGE, FAR)).toEqual({ left: 300, top: STAGE.top + FROM_EDGE })
  })

  it('gives way to the shape gone to where it would lie on it: null, and the card stands at the shape', () => {
    expect(staysAt({ left: 300, top: 200 }, CARD, STAGE, { left: 400, top: 300, width: 60, height: 40 })).toBeNull()
  })

  it('gives way where it lies on the shape only after it was moved up', () => {
    expect(staysAt({ left: 300, top: 520 }, CARD, STAGE, { left: 320, top: 470, width: 60, height: 40 })).toBeNull()
  })

  it('stays beside a shape it shares no more than 4 px with either way', () => {
    const corner = { left: 300, top: 200 }
    expect(staysAt(corner, CARD, STAGE, { left: 244, top: 300, width: 60, height: 40 })).toEqual(corner)
    expect(staysAt(corner, CARD, STAGE, { left: 400, top: 164, width: 60, height: 40 })).toEqual(corner)
    expect(staysAt(corner, CARD, STAGE, { left: 245, top: 300, width: 60, height: 40 })).toBeNull()
  })

  it('gives way to no shape that is not whole on the stage: the camera brings that one to rest beside the card', () => {
    const corner = { left: 700, top: 200 }
    const overTheEdge = { left: 960, top: 300, width: 60, height: 40 }
    expect(wholeOn(overTheEdge, STAGE)).toBe(false)
    expect(staysAt(corner, CARD, STAGE, overTheEdge)).toEqual({ left: STAGE.left + STAGE.width - FROM_EDGE - CARD.width, top: 200 })
  })

  it('stays where the camera does not see the shape gone to', () => {
    expect(staysAt({ left: 300, top: 200 }, CARD, STAGE, null)).toEqual({ left: 300, top: 200 })
  })
})
