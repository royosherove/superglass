import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flowingPlace, type FlowingPlace } from './flowing'

/** The clock's time, turned by hand. */
let time = 0
let place: FlowingPlace

beforeEach(() => {
  time = 1000
  place = flowingPlace(() => time)
})

describe('the shape whose dots may move now', () => {
  it('is none until a card with its small map is up', () => {
    expect(place.flowingNow()).toBeNull()
  })

  it('is the shape whose card is up, since the moment it came up, with something travelling', () => {
    place.tellShown({ shape: 'lead' })

    expect(place.flowingNow()).toEqual({ of: { shape: 'lead' }, since: 1000, travel: true })
  })

  it('keeps its moment and tells no listener while the same shape is told five times', () => {
    place.tellShown({ shape: 'lead' })
    const first = place.flowingNow()
    const told = vi.fn()
    const stop = place.onFlowing(told)
    time = 2000

    for (let times = 0; times < 5; times++) place.tellShown({ shape: 'lead' })

    expect(place.flowingNow()).toBe(first)
    expect(told).not.toHaveBeenCalled()
    stop()
  })

  it('takes a new moment for another shape and tells its listeners once', () => {
    place.tellShown({ shape: 'lead' })
    const told = vi.fn()
    const stop = place.onFlowing(told)
    time = 1400

    place.tellShown({ shape: 'board' })

    expect(place.flowingNow()).toEqual({ of: { shape: 'board' }, since: 1400, travel: true })
    expect(told).toHaveBeenCalledTimes(1)
    stop()
  })

  it('is none again when the card goes', () => {
    place.tellShown({ shape: 'lead' })

    place.tellShown(null)

    expect(place.flowingNow()).toBeNull()
  })

  it('is none while a run plays', () => {
    place.tellShown({ shape: 'lead' })

    place.tellPlaying(true)

    expect(place.flowingNow()).toBeNull()
  })

  it('is none while a step moves', () => {
    place.tellShown({ shape: 'lead' })

    place.tellMoving(true)

    expect(place.flowingNow()).toBeNull()
  })

  it('answers again when a run is paused', () => {
    place.tellShown({ shape: 'lead' })
    place.tellPlaying(true)

    place.tellPlaying(false)

    expect(place.flowingNow()?.of).toEqual({ shape: 'lead' })
  })

  it('stays none until no run plays and no step moves', () => {
    place.tellShown({ shape: 'lead' })
    place.tellPlaying(true)
    place.tellMoving(true)

    place.tellPlaying(false)

    expect(place.flowingNow()).toBeNull()
  })

  it('takes a new moment when a hold lifts', () => {
    place.tellShown({ shape: 'lead' })
    place.tellMoving(true)
    time = 3000

    place.tellMoving(false)

    expect(place.flowingNow()?.since).toBe(3000)
  })

  it('answers where less motion is asked, from the same moment, with nothing travelling', () => {
    place.tellShown({ shape: 'lead' })
    time = 1500

    place.tellLessMotion(true)

    expect(place.flowingNow()).toEqual({ of: { shape: 'lead' }, since: 1000, travel: false })
  })

  it('answers on a large drawing, from the same moment, with nothing travelling', () => {
    place.tellShown({ shape: 'lead' })
    time = 1500

    place.tellLarge(true)

    expect(place.flowingNow()).toEqual({ of: { shape: 'lead' }, since: 1000, travel: false })
  })

  it('never answers that something travels for a card that comes up on a large drawing', () => {
    place.tellLarge(true)
    const travels: (boolean | undefined)[] = []
    const stop = place.onFlowing(() => travels.push(place.flowingNow()?.travel))

    place.tellShown({ shape: 'lead' })

    expect(travels).toEqual([false])
    stop()
  })

  it('tells its listeners once when the drawing turns large while a card is up, and once when it is large no longer', () => {
    place.tellShown({ shape: 'lead' })
    const travels: (boolean | undefined)[] = []
    const stop = place.onFlowing(() => travels.push(place.flowingNow()?.travel))

    place.tellLarge(true)
    place.tellLarge(false)

    expect(travels).toEqual([false, true])
    stop()
  })

  it('lets nothing travel while less motion is asked or the drawing is large: neither lifts the other', () => {
    place.tellShown({ shape: 'lead' })
    place.tellLessMotion(true)
    place.tellLarge(true)

    place.tellLessMotion(false)
    const withoutLessMotion = place.flowingNow()?.travel
    place.tellLessMotion(true)
    place.tellLarge(false)
    const onASmallDrawing = place.flowingNow()?.travel

    expect([withoutLessMotion, onASmallDrawing]).toEqual([false, false])
  })

  it('tells a listener only where the answer changed', () => {
    const told = vi.fn()
    const stop = place.onFlowing(told)

    place.tellPlaying(true)
    place.tellPlaying(false)
    place.tellLessMotion(true)
    expect(told).not.toHaveBeenCalled()
    place.tellShown({ shape: 'lead' })
    place.tellLessMotion(false)
    place.tellShown(null)

    expect(told).toHaveBeenCalledTimes(3)
    stop()
  })

  it('tells nothing more to a listener that stopped hearing', () => {
    const told = vi.fn()
    place.onFlowing(told)()

    place.tellShown({ shape: 'lead' })

    expect(told).not.toHaveBeenCalled()
  })
})
