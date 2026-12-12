import { describe, expect, it } from 'vitest'
import { REST_MS, STILL_MS, STILL_PX } from './measures'
import { cardWouldCoverModel, createRest, onCardWouldCoverModel, pointerOnModel, sayOfModel } from './state'
import type { Rest } from './state'

/** Moves the pointer along x at a speed in pixels a second, one step every 10 ms; true where it rested at any step. */
function rested(rest: Rest, speed: number, from: number, until: number): boolean {
  let any = false
  for (let at = from; at <= until; at += 10) {
    rest.moves((speed * at) / 1000, 40, at)
    any ||= rest.on(at) !== null
  }
  return any
}

describe('a pointer at rest on a shape', () => {
  it('rests after 300 ms of one hover without a break', () => {
    const rest = createRest()
    rest.moves(0, 0, 0)
    rest.hovers('a', 0)
    expect(REST_MS).toBe(300)
    expect(rest.due()).toBe(REST_MS)
    expect(rest.on(REST_MS - 1)).toBeNull()
    expect(rest.on(REST_MS)).toBe('a')
  })

  it('starts anew with another shape, and has none to rest on where no shape is under it', () => {
    const rest = createRest()
    rest.moves(0, 0, 0)
    rest.hovers('a', 0)
    rest.hovers('b', 200)
    expect(rest.on(REST_MS)).toBeNull()
    expect(rest.on(200 + REST_MS)).toBe('b')
    rest.hovers(null, 600)
    expect(rest.due()).toBeNull()
    expect(rest.on(5000)).toBeNull()
  })

  it('a pointer that crosses a shape at 100 px a second or faster raises nothing', () => {
    for (const speed of [100, 400]) {
      const rest = createRest()
      rest.hovers('a', 0)
      expect(rested(rest, speed, 0, 2000)).toBe(false)
    }
  })

  it('rests once the last 150 ms hold 10 px of travel at the most', () => {
    expect([STILL_PX, STILL_MS]).toEqual([10, 150])
    const rest = createRest()
    rest.hovers('a', 0)
    expect(rested(rest, 400, 0, 1000)).toBe(false)
    // The hand stops at 1,000 ms. Its last 8 px were made after 980 ms: they are all of the window from 1,130 ms on.
    expect(rest.due()).toBe(980 + STILL_MS)
    expect(rest.on(1129)).toBeNull()
    expect(rest.on(1130)).toBe('a')
  })

  it('a slow hand on a shape does not keep the model away', () => {
    const rest = createRest()
    rest.hovers('a', 0)
    expect(rested(rest, 50, 0, 1000)).toBe(true)
  })

  it('a gesture that ends over a shape raises nothing until the hand moves', () => {
    const rest = createRest()
    rest.moves(0, 0, 0)
    rest.hovers('a', 0)
    rest.breaks()
    expect(rest.due()).toBeNull()
    expect(rest.on(5000)).toBeNull()
    rest.moves(1, 0, 5000)
    expect(rest.on(5000)).toBe('a')
  })

  it('a pointer that stayed on a shape through a press has not come onto it anew; one that left and came back has', () => {
    const rest = createRest()
    rest.hovers('a', 0)
    expect(rest.cameAnew()).toBe(true)
    rest.breaks()
    expect(rest.cameAnew()).toBe(false)
    rest.hovers(null, 10)
    expect(rest.cameAnew()).toBe(false)
    rest.hovers('a', 20)
    expect(rest.cameAnew()).toBe(true)
  })

  it('a shape that came under a pointer the hand never moved raises nothing', () => {
    const rest = createRest()
    rest.hovers('a', 0)
    expect(rest.on(5000)).toBeNull()
  })
})

describe('what the model says to the card of the pointer', () => {
  it('the card would lie on the model while the pointer is on it or it does not stand above its shape, and a listener hears each change once', () => {
    let heard = 0
    const stop = onCardWouldCoverModel(() => heard++)
    expect(cardWouldCoverModel()).toBe(false)
    sayOfModel({ notAbove: true })
    expect([cardWouldCoverModel(), pointerOnModel(), heard]).toEqual([true, false, 1])
    sayOfModel({ pointerOn: true })
    sayOfModel({ notAbove: false })
    expect([cardWouldCoverModel(), pointerOnModel(), heard]).toEqual([true, true, 1])
    sayOfModel({ pointerOn: false })
    expect([cardWouldCoverModel(), heard]).toEqual([false, 2])
    // In hand: the pointer may be off the model and still inside the box of the grown one.
    sayOfModel({ pointerOn: true, inHand: true })
    sayOfModel({ pointerOn: false })
    expect([cardWouldCoverModel(), pointerOnModel(), heard]).toEqual([true, false, 3])
    sayOfModel({ inHand: false })
    expect([cardWouldCoverModel(), heard]).toEqual([false, 4])
    stop()
    sayOfModel({ notAbove: true })
    expect(heard).toBe(4)
    sayOfModel({ notAbove: false })
  })
})
