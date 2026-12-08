import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { freeOf, standsBeforeARoom } from '../../scene/stage/freeNow'
import { useUI } from '../../store/uiStore'

/** The stage before a room at 1280 x 720, and the plate's band on it: from the stage's top to 12 px under the plate, as wide as the stage. */
const STAGE = { width: 1280, height: 720 }
const BAND = { x: 0, y: 0, width: 1280, height: 206 }

describe('the room the phase’s plate takes of a fit made before a room', () => {
  beforeEach(() => {
    useUI.setState({ appMode: 'factory', showUI: false, exporting: false, presenting: true })
  })

  afterEach(() => {
    standsBeforeARoom(null)
    useUI.setState({ showUI: true, exporting: false, presenting: false })
  })

  it('is the strip from the stage’s top to the band’s foot: the drawing is framed under the plate, at the stage’s whole width', () => {
    standsBeforeARoom(BAND)
    expect(freeOf(STAGE)).toEqual({ x: 0, y: 206, width: 1280, height: 514 })
  })

  it('is the same strip whatever the plate says: a band as wide as the stage is no column at the left', () => {
    standsBeforeARoom({ ...BAND, height: 251 })
    expect(freeOf(STAGE)).toMatchObject({ x: 0, width: 1280 })
  })

  it('is nothing once the plate has gone (the closing slide, the end of presenting), and in a capture', () => {
    standsBeforeARoom(BAND)
    useUI.setState({ exporting: true })
    expect(freeOf(STAGE)).toBeNull()
    useUI.setState({ exporting: false })
    standsBeforeARoom(null)
    expect(freeOf(STAGE)).toBeNull()
  })

  it('never takes more than the stage can give: on a low stage the drawing keeps more than half of it', () => {
    standsBeforeARoom(BAND)
    expect(freeOf({ width: 1280, height: 400 })?.height).toBeGreaterThanOrEqual(220)
  })
})
