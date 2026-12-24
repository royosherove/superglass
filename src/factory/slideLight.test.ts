import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { useUI } from '../store/uiStore'
import { DIM_MOST } from './dim'
import { laySlideLight, slideLightNow } from './slideLight'
import { connectorLook, stationLook } from './stage'

/*
 * The light of a slide of Basic (./slideLight.ts) and the two doors of the stage that answer by it
 * (`stationLook`, `connectorLook`): 200 made shapes in a row, each joined to the next. The first 60 stand out.
 */

const SHAPES = Array.from({ length: 200 }, (_, at) => `crate-${at}`)
const CONNECTORS = SHAPES.slice(1).map((_, at) => `rope-${at}`)
const WHOLE = 60
const SLIDE = { nodes: new Set(SHAPES.slice(0, WHOLE)), edges: new Set(CONNECTORS.slice(0, WHOLE - 1)) }

/** The looks of Basic with no light of a slide: the stage hands out ONE object for every shape and one for every connector. */
let neutral: { station: ReturnType<typeof stationLook>; connector: ReturnType<typeof connectorLook> }

const room = { presenting: true, appMode: 'basic', exporting: false, roomLight: true } as const

beforeEach(() => {
  laySlideLight(null)
  useUI.setState({ ...room, presenting: false })
  neutral = { station: stationLook('nobody'), connector: connectorLook('nothing') }
})
afterEach(() => {
  laySlideLight(null)
  useUI.setState({ presenting: false, appMode: 'factory', exporting: false, roomLight: true })
})

const stations = () => SHAPES.map(stationLook)
const connectors = () => CONNECTORS.map(connectorLook)
const allNeutral = () => stations().every((look) => look === neutral.station) && connectors().every((look) => look === neutral.connector)

describe('the looks of Basic with nobody presenting', () => {
  it('are the very objects they were, for 200 shapes and their connectors, with the tick on and with it off', () => {
    expect(neutral.station).toMatchObject({ emphasis: 1, pulse: 0 })
    expect(neutral.connector).toMatchObject({ emphasis: 1, role: 'flow', glow: 0 })
    for (const roomLight of [true, false]) {
      useUI.setState({ roomLight })
      expect(allNeutral()).toBe(true)
      // A set that was laid lights nothing without a room.
      laySlideLight(SLIDE)
      expect(slideLightNow()).toBeNull()
      expect(allNeutral()).toBe(true)
      laySlideLight(null)
    }
  })
})

describe('the looks of Basic in front of a room, with a slide laid and the tick on', () => {
  beforeEach(() => {
    useUI.setState(room)
    laySlideLight(SLIDE)
  })

  it('leave what stands out as it is drawn and step the rest back to 0.7 at the first look, with no ring, pulse or colour', () => {
    expect(DIM_MOST).toBe(0.7)
    const shapes = stations()
    expect(shapes.slice(0, WHOLE).every((look) => look === neutral.station)).toBe(true)
    expect(shapes.slice(WHOLE).every((look) => look.emphasis === DIM_MOST)).toBe(true)
    expect(shapes[WHOLE]).toEqual({ ...neutral.station, emphasis: DIM_MOST })
    expect(shapes[WHOLE]).toMatchObject({ pulse: 0, tint: null, badge: null, mark: null, now: null })
    expect(shapes[WHOLE].lit).toBeUndefined()
    const lines = connectors()
    expect(lines.slice(0, WHOLE - 1).every((look) => look === neutral.connector)).toBe(true)
    expect(lines.slice(WHOLE - 1).every((look) => look.emphasis === DIM_MOST)).toBe(true)
    expect(lines[WHOLE]).toEqual({ ...neutral.connector, emphasis: DIM_MOST })
    expect(lines[WHOLE].lit).toBeUndefined()
  })

  it('hand out the same object on two frames, and one object for everything that steps back', () => {
    const first = stations()
    const second = stations()
    expect(second.every((look, at) => look === first[at])).toBe(true)
    expect(new Set(first).size).toBe(2)
    expect(new Set([...connectors(), ...connectors()]).size).toBe(2)
  })

  it('are the neutral objects while a picture is taken', () => {
    useUI.setState({ exporting: true })
    expect(slideLightNow()).toBeNull()
    expect(allNeutral()).toBe(true)
  })

  it('are the neutral objects with the tick off, and step back again when it is turned on: the set is kept', () => {
    useUI.setState({ roomLight: false })
    expect(allNeutral()).toBe(true)
    useUI.setState({ roomLight: true })
    expect(slideLightNow()).toBe(SLIDE)
    expect(stationLook(SHAPES[WHOLE]).emphasis).toBe(DIM_MOST)
  })

  it('are the neutral objects once the set is taken off, and when presenting ends', () => {
    expect(laySlideLight(null)).toBe(true)
    expect(allNeutral()).toBe(true)
    expect(laySlideLight(SLIDE)).toBe(true)
    expect(laySlideLight(SLIDE)).toBe(false)
    useUI.setState({ presenting: false })
    expect(allNeutral()).toBe(true)
  })

  it('light nothing in AI factory: a slide of saved views is of Basic alone', () => {
    useUI.setState({ appMode: 'factory' })
    expect(slideLightNow()).toBeNull()
  })
})
