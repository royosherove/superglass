import { describe, expect, it } from 'vitest'
import { REST_MS, STILL_MS, STILL_PX } from './measures'
import type { Placed, ScreenBox, Side } from './place'
import { createRest, keptFor, modelInHand, modelKeeps, modelShape, onModelInHand, onModelStands, pointerOnModel, sayOfModel, viewTakes } from './state'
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
  it('the model is in hand while the pointer is on it, or has not yet left the box of the grown one, and a listener hears each change once', () => {
    let heard = 0
    const stop = onModelInHand(() => heard++)
    expect(modelInHand()).toBe(false)
    sayOfModel({ pointerOn: true })
    expect([modelInHand(), pointerOnModel(), heard]).toEqual([true, true, 1])
    sayOfModel({ pointerOn: false })
    expect([modelInHand(), heard]).toEqual([false, 2])
    // In hand: the pointer may be off the model and still inside the box of the grown one.
    sayOfModel({ pointerOn: true, inHand: true })
    sayOfModel({ pointerOn: false })
    expect([modelInHand(), pointerOnModel(), heard]).toEqual([true, false, 3])
    sayOfModel({ inHand: false })
    expect([modelInHand(), heard]).toEqual([false, 4])
    stop()
    sayOfModel({ pointerOn: true })
    expect(heard).toBe(4)
    sayOfModel({ pointerOn: false })
  })

  it('a model keeps nothing of the canvas until it says where it stands, and nothing again once it says so; that puts no model in hand', () => {
    const keeps: ScreenBox[] = [{ x: 10, y: 20, width: 30, height: 40 }]
    expect(modelKeeps()).toEqual([])
    sayOfModel({ keeps })
    expect([modelKeeps(), modelInHand()]).toEqual([keeps, false])
    sayOfModel({ keeps: [] })
    expect(modelKeeps()).toEqual([])
  })
})

describe('what the model says to a recording', () => {
  it('its shape while it stands; whoever hears it is told of another shape and of a hand that takes it or lets it go, and of nothing else', ({ onTestFinished }) => {
    const told: string[] = []
    const stop = onModelStands(() => void told.push(`${modelShape()} ${modelInHand()}`))
    onTestFinished(() => sayOfModel({ shape: null, pointerOn: false, inHand: false, keeps: [] }))
    expect(modelShape()).toBeNull()
    sayOfModel({ keeps: [], inHand: false, shape: 'shed' })
    sayOfModel({ keeps: [{ x: 1, y: 2, width: 3, height: 4 }] })
    sayOfModel({ pointerOn: true })
    sayOfModel({ inHand: true })
    sayOfModel({ pointerOn: false })
    sayOfModel({ inHand: false })
    sayOfModel({ keeps: [], shape: null })
    stop()
    sayOfModel({ shape: 'crane' })
    expect(told).toEqual(['shed false', 'shed true', 'shed false', 'null false'])
  })
})

describe('what a standing model keeps of the canvas', () => {
  const SHAPE: ScreenBox = { x: 400, y: 300, width: 100, height: 60 }
  const ORIGIN = { x: 0, y: 0, z: 0 }
  const placed = (side: Side, box: ScreenBox): Placed => ({ position: ORIGIN, scale: 1, width: box.width, foot: ORIGIN, shape: SHAPE, side, box })

  it.each<[string, Side, ScreenBox, ScreenBox, ScreenBox]>([
    ['above', 'above', { x: 410, y: 200, width: 80, height: 70 }, { x: 370, y: 130, width: 160, height: 140 }, { x: 370, y: 270, width: 160, height: 30 }],
    ['below', 'below', { x: 410, y: 390, width: 80, height: 70 }, { x: 370, y: 390, width: 160, height: 140 }, { x: 370, y: 360, width: 160, height: 30 }],
    ['right of', 'right', { x: 530, y: 295, width: 80, height: 70 }, { x: 530, y: 260, width: 160, height: 140 }, { x: 500, y: 260, width: 30, height: 140 }],
    ['left of', 'left', { x: 290, y: 295, width: 80, height: 70 }, { x: 210, y: 260, width: 160, height: 140 }, { x: 370, y: 260, width: 30, height: 140 }],
  ])('a model %s its shape: its box as it stands, its box grown, and the way from the shape to it, as wide as the shape and the model together', (_where, side, small, grown, way) => {
    expect(keptFor(placed(side, small), placed(side, grown))).toEqual([small, grown, way])
  })

  it('a model that does not grow under the pointer: its box and the way from the shape to it', () => {
    const small: ScreenBox = { x: 380, y: 200, width: 80, height: 70 }
    expect(keptFor(placed('above', small), null)).toEqual([small, { x: 380, y: 270, width: 120, height: 30 }])
  })
})

describe('what takes a standing model away at once, by what a frame of the stage knows', () => {
  const REST = { moved: false, onlyZoomed: false, zooming: false, keyed: false, going: false }

  it('nothing does while the view stands where the hand pointed and no key went down', () => {
    expect(viewTakes(REST)).toBe(false)
  })

  it('a zoom of the person does not: through its frames and after it', () => {
    expect(viewTakes({ ...REST, moved: true, onlyZoomed: true, zooming: true })).toBe(false)
    expect(viewTakes({ ...REST, moved: true, onlyZoomed: true })).toBe(false)
  })

  it('every other move of the view does, also in a frame in which the person zooms', () => {
    expect(viewTakes({ ...REST, moved: true })).toBe(true)
    expect(viewTakes({ ...REST, moved: true, zooming: true })).toBe(true)
  })

  it('a key does, but one that the rig answered with a zoom', () => {
    expect(viewTakes({ ...REST, keyed: true })).toBe(true)
    expect(viewTakes({ ...REST, keyed: true, zooming: true, moved: true, onlyZoomed: true })).toBe(false)
  })

  it('a model that has begun to go is taken by a zoom too', () => {
    expect(viewTakes({ ...REST, moved: true, onlyZoomed: true, zooming: true, going: true })).toBe(true)
    expect(viewTakes({ ...REST, going: true })).toBe(false)
  })
})
