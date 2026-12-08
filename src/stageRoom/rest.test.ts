import { describe, expect, expectTypeOf, it } from 'vitest'
import { placeRoom, PRESS_REACH } from './place'
import { BAR, barOf, build, emptyRoom, fixed, middleOf, moved, phasesRoom, plain, ROOMS, seededRooms, selected, touched } from './testkit'
import type { Declared, Placed, RoomAnchor, RoomInput, RoomPlaces, RoomPoint } from './types'

describe('rest: nothing chases, and a placed thing stays', () => {
  it.each(ROOMS)('(a) %s: fed its own answer, answers the same', (_name, input) => {
    const answer = placeRoom(input)
    expect(placeRoom({ ...input, before: answer.places })).toEqual(answer)
    expect(placeRoom(input)).toEqual(answer)
  })

  it.each(ROOMS)('%s: a thing of the list that finds nothing in sight (the voice sign and a link plate on main) changes no answer', (_name, input) => {
    const unseen = { x: 0, y: 0, width: input.stage.width, height: input.stage.height }
    const withRows = [...input.fixed, fixed('voice-sign-room', unseen, { inSight: false }), fixed('rim-plate', unseen, { inSight: false })]
    expect(placeRoom({ ...input, fixed: withRows })).toEqual(placeRoom(input))
  })

  it('(b) 180 calls in a row, each fed the last answer: 180 equal answers', () => {
    const input = phasesRoom('1366x768', 'Review')
    const first = placeRoom(input)
    let before = first.places
    for (let call = 0; call < 180; call++) {
      const next = placeRoom({ ...input, before })
      expect(next).toEqual(first)
      before = next.places
    }
  })

  const nudged = (input: RoomInput, by: number): RoomInput => ({ ...input, selection: selected('a', { ...input.selection!.shape!, y: input.selection!.shape!.y + by }) })

  it('(c) the selection moved 1 px and back: the first answer', () => {
    const input = plain()
    const first = placeRoom(input)
    const there = placeRoom({ ...nudged(input, 1), before: first.places })
    expect(there.places.get('selection-bar')!.box.y).toBe(first.places.get('selection-bar')!.box.y + 1)
    expect(placeRoom({ ...input, before: there.places })).toEqual(first)
  })

  it('(d) across the threshold of a side and back by less than 16 px: no flip', () => {
    const input = { ...build(), selection: selected('a', { x: 416, y: 120, width: 100, height: 60 }) }
    const first = placeRoom(input)
    expect(first.places.get('selection-bar')!.side).toBe('below')
    const there = placeRoom({ ...nudged(input, 12), before: first.places })
    expect(there.places.get('selection-bar')).toMatchObject({ side: 'below', box: { y: first.places.get('selection-bar')!.box.y + 12 } })
    expect(placeRoom({ ...nudged(input, 12), before: null }).places.get('selection-bar')!.side).toBe('above')
    expect(placeRoom({ ...input, before: there.places })).toEqual(first)
  })

  it('(d) an anchor moved by 16 px or more since the thing took its side: the side is chosen again', () => {
    const input = { ...build(), selection: selected('a', { x: 416, y: 120, width: 100, height: 60 }) }
    const there = placeRoom({ ...nudged(input, 40), before: placeRoom(input).places })
    expect(there.places.get('selection-bar')!.side).toBe('above')
  })

  it.each(ROOMS)('(e) %s: every box moved by 0.4 px moves no place by more than 0.4 px', (_name, input) => {
    const first = placeRoom(input)
    const then = placeRoom({ ...moved(input, 0.4), before: first.places })
    for (const [id, was] of first.places) {
      const now = then.places.get(id)!
      expect(now.hidden).toBe(was.hidden)
      expect(now.side).toBe(was.side)
      expect(Math.abs(now.box.x - was.box.x)).toBeLessThanOrEqual(0.4)
      expect(Math.abs(now.box.y - was.box.y)).toBeLessThanOrEqual(0.4)
    }
  })

  it('(f) two things that wish one place: the one placed first has it, the lower ranked alone moves', () => {
    const second: Declared = { ...BAR, id: 'offers' }
    const input = { ...plain(), things: [second, BAR] }
    const alone = barOf(plain())
    const both = placeRoom(input).places
    expect(both.get('selection-bar')).toEqual(alone)
    expect(both.get('offers')!.gave).toBe('shrink')
    expect(touched(both.get('offers')!.box, { ...input, fixed: [fixed('view-card', alone.box)] }, false, 'offers')).toEqual([])
    expect([...both.keys()]).toEqual(['selection-bar', 'offers'])
  })

  it('(g) the input holds no place of a declared thing but `before`, and no pointer that moves', () => {
    expectTypeOf<keyof RoomInput>().toEqualTypeOf<'stage' | 'free' | 'open' | 'fixed' | 'selection' | 'drawing' | 'pressed' | 'rested' | 'things' | 'before' | 'moving'>()
    expectTypeOf<keyof Declared>().toEqualTypeOf<'id' | 'key' | 'kind' | 'sizes' | 'keeps' | 'pinRoom' | 'room' | 'anchor' | 'sides' | 'gap' | 'gives' | 'pressable' | 'fit' | 'names'>()
    expectTypeOf<RoomAnchor['at']>().toEqualTypeOf<'selection' | 'box' | 'edge'>()
    expectTypeOf<RoomInput['before']>().toEqualTypeOf<RoomPlaces | null>()
  })

  it('(g) reads of `before` the place of the thing in hand alone: nonsense for every other thing changes nothing', () => {
    const second: Declared = { ...BAR, id: 'offers' }
    const input = { ...plain(), things: [BAR, second] }
    const first = placeRoom(input)
    const nonsense: Placed = { box: { x: -9000, y: 7000, width: 1, height: 99999 }, side: 'left', size: 7, gave: 'hide', hidden: false, said: null, stood: null }
    const poisoned = new Map(first.places).set('offers', nonsense).set('voice-sign', nonsense).set('messages', nonsense)
    expect(placeRoom({ ...input, before: poisoned }).places.get('selection-bar')).toEqual(first.places.get('selection-bar'))
    const other = new Map(first.places).set('selection-bar', nonsense)
    expect(placeRoom({ ...input, before: other }).places.get('offers')).toEqual(first.places.get('offers'))
  })

  it('(h) a press that ends, or lies anywhere off the place, moves nothing', () => {
    const input = phasesRoom('1440x820', 'Review')
    const first = placeRoom(input)
    expect(placeRoom({ ...input, pressed: null, before: first.places })).toEqual(first)
    expect(placeRoom({ ...input, pressed: { x: 30, y: 440 }, before: first.places })).toEqual(first)
  })

  it('(h) a press inside the place it has moves the thing off the pointer', () => {
    const input = plain()
    const first = barOf(input)
    const pressed = middleOf(first.box)
    const then = barOf({ ...input, pressed, before: placeRoom(input).places })
    expect(then.box).not.toEqual(first.box)
    expect(touched(then.box, { ...input, pressed })).toEqual([])
  })

  /** A stage so low that the tools have one place, over their shape: a press inside it hides them. */
  const oneWish = (): RoomInput => {
    const shape = { x: 260, y: 80, width: 100, height: 40 }
    return { ...emptyRoom({ width: 620, height: 170 }), things: [BAR], selection: { ...selected('a', shape), box: shape, pin: null } }
  }

  it('(h) a press that left the thing no place and hid it ends: the thing comes back in sight at its first wish, for a hidden thing has no place to stay at', () => {
    const room = oneWish()
    const wish = barOf(room)
    const pressedThere = placeRoom({ ...room, pressed: middleOf(wish.box) })
    expect(pressedThere.places.get('selection-bar')).toMatchObject({ hidden: true, gave: 'hide', said: { close: 'sidePanel' } })
    expect(barOf({ ...room, before: pressedThere.places })).toEqual(wish)
  })

  it("(h) the press that hid the thing ends and the page writes where the hand rests: the thing never comes back under the hand", () => {
    const room = oneWish()
    const wish = barOf(room)
    const pressed = middleOf(wish.box)
    const before = placeRoom({ ...room, pressed }).places
    const backWith = (rested: RoomPoint): Placed => barOf({ ...room, rested, before })
    expect(backWith(pressed)).toMatchObject({ hidden: true, gave: 'hide' })
    expect(backWith({ x: pressed.x + 60, y: pressed.y })).toMatchObject({ hidden: true, gave: 'hide' })
    expect(backWith({ x: pressed.x, y: wish.box.y + wish.box.height + PRESS_REACH + 1 })).toEqual(wish)
  })

  it('(i) a fixed thing that stood where the bar wished leaves: the bar does not move', () => {
    const inTheWay = fixed('voice-sign-room', { x: 200, y: 180, width: 500, height: 80 }, { fit: 'over' })
    const input = { ...plain(), fixed: [inTheWay] }
    const sent = placeRoom(input)
    expect(sent.places.get('selection-bar')!.gave).toBe('shrink')
    expect(placeRoom({ ...plain(), before: sent.places })).toEqual(sent)
    expect(barOf(plain()).gave).toBe('')
  })

  it('(j) a press sent the bar under its shape and the shape is nudged 1 px: the bar follows by 1 px and does not flip', () => {
    const input = plain()
    const wished = barOf(input).box
    const pressed = middleOf(wished)
    const under = placeRoom({ ...input, pressed })
    expect(under.places.get('selection-bar')).toMatchObject({ side: 'below', gave: 'shrink' })
    const then = placeRoom({ ...nudged({ ...input, pressed }, 1), before: under.places }).places.get('selection-bar')!
    expect(then).toMatchObject({ side: 'below', gave: 'shrink', box: { y: under.places.get('selection-bar')!.box.y + 1 } })
  })

  it('(k) a selection that arrives with no press and the pointer resting inside the first wish: the next candidate', () => {
    const input = plain()
    const rested = middleOf(barOf(input).box)
    const bar = barOf({ ...input, rested })
    expect(bar).toMatchObject({ side: 'below', gave: 'shrink' })
    expect(touched(bar.box, { ...input, rested })).toEqual([])
  })

  it('(l) what is said to close is open, or is the window', () => {
    const wall = fixed('view-card', { x: 0, y: 0, width: 400, height: 150 })
    for (const dock of [true, false]) {
      for (const sidePanel of [true, false]) {
        const input = { ...emptyRoom({ width: 400, height: 150 }), fixed: [wall], open: { dock, sidePanel }, selection: selected('a', { x: 150, y: 60, width: 60, height: 40 }), things: [{ ...BAR, sizes: [{ width: 300, height: 38 }] as const }] }
        const { close, also } = barOf(input).said!
        expect(close === 'window' || input.open[close]).toBe(true)
        expect(also === null || (input.open.sidePanel && close !== 'sidePanel')).toBe(true)
      }
    }
  })

  it('asks the first wish afresh when the selection or the stage changes', () => {
    const inTheWay = fixed('voice-sign-room', { x: 200, y: 180, width: 500, height: 80 }, { fit: 'over' })
    const sent = placeRoom({ ...plain(), fixed: [inTheWay] }).places
    expect(barOf({ ...plain(), selection: selected('b', plain().selection!.shape!), before: sent }).gave).toBe('')
    expect(barOf({ ...plain(), stage: { width: 932, height: 613 }, before: sent }).gave).toBe('')
  })

  it('in 400 seeded rooms: a place or hidden and said; fed its own answer 50 times, the same; trembling by 0.4 px, no move over 0.4 px', () => {
    let hidden = 0
    for (const input of seededRooms(400)) {
      const first = placeRoom(input)
      const bar = first.places.get('selection-bar')
      if (!bar) continue
      if (bar.hidden) hidden++
      else expect(touched(bar.box, input, bar.gave === 'onShape')).toEqual([])
      let before = first.places
      for (let call = 0; call < 50; call++) {
        const next = placeRoom({ ...input, before })
        expect(next).toEqual(first)
        before = next.places
      }
      const trembled = placeRoom({ ...moved(input, 0.4), before: first.places }).places.get('selection-bar')!
      expect(trembled.hidden).toBe(bar.hidden)
      expect(trembled.side).toBe(bar.side)
      expect(Math.abs(trembled.box.x - bar.box.x)).toBeLessThanOrEqual(0.4)
      expect(Math.abs(trembled.box.y - bar.box.y)).toBeLessThanOrEqual(0.4)
    }
    expect(hidden).toBeGreaterThan(0)
    expect(hidden).toBeLessThan(400)
  })

  it('does not write in its input', () => {
    const frozen = <T>(value: T): T => {
      if (value && typeof value === 'object' && !(value instanceof Map)) Object.values(value).forEach(frozen)
      return Object.freeze(value)
    }
    const input = frozen(phasesRoom('1512x860', 'Ticket'))
    expect(() => placeRoom({ ...input, before: placeRoom(input).places })).not.toThrow()
  })
})
