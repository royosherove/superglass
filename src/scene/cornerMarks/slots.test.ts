import { describe, expect, it } from 'vitest'
import type { MarkSeat, MarkStands } from './markRules'
import { WEAR } from './markRules'
import { createMarkSlots, SLOT_FLOATS } from './slots'

const SEAT: MarkSeat = { x: -70, y: 25, z: 30, towardX: -1, towardZ: 1, across: 20, room: 40 }
const stands = (x: number): MarkStands => ({ x, y: 12, z: -40, turn: 0.5, growth: 1, solid: 0.75 })

describe('the slots of the marks', () => {
  it('a slot holds what its shape said, and is read back', () => {
    const slots = createMarkSlots()
    const slot = slots.take()
    slots.seat(slot, SEAT, 3)
    slots.stand(slot, stands(100))
    expect(slots.taken).toBe(1)
    expect(slots.held(slot.at)).toEqual({ seat: SEAT, stands: stands(100), cell: 3, wear: WEAR.mark, letters: 0 })
  })

  it('a new slot is of a shape that is not there at all until the shape has spoken', () => {
    const slots = createMarkSlots()
    const first = slots.take()
    slots.stand(first, stands(1))
    slots.give(first)
    const again = slots.take()
    expect(slots.held(again.at).stands).toEqual({ x: 0, y: 0, z: 0, turn: 0, growth: 0, solid: 0 })
  })

  it('writes nothing where nothing moved', () => {
    const slots = createMarkSlots()
    const slot = slots.take()
    slots.seat(slot, SEAT, 3)
    slots.stand(slot, stands(100))
    expect(slots.written).toEqual({ from: 0, count: 1 })
    slots.uploaded()
    slots.seat(slot, { ...SEAT }, 3)
    slots.stand(slot, stands(100))
    expect(slots.written.count).toBe(0)
  })

  it('keeps the stretch of the slots that were written, and no more', () => {
    const slots = createMarkSlots()
    const all = [slots.take(), slots.take(), slots.take(), slots.take()]
    for (const slot of all) slots.stand(slot, stands(1))
    slots.uploaded()
    slots.stand(all[2], stands(2))
    expect(slots.written).toEqual({ from: 2, count: 1 })
    slots.stand(all[1], stands(2))
    expect(slots.written).toEqual({ from: 1, count: 2 })
    slots.stand(all[3], stands(2))
    expect(slots.written).toEqual({ from: 1, count: 3 })
  })

  it('the last slot moves into the place of one that is given back, and its shape goes on speaking to it', () => {
    const slots = createMarkSlots()
    const [first, second, third] = [slots.take(), slots.take(), slots.take()]
    slots.stand(first, stands(1))
    slots.stand(second, stands(2))
    slots.stand(third, stands(3))
    slots.uploaded()
    slots.give(first)
    expect(slots.taken).toBe(2)
    expect(third.at).toBe(0)
    expect(slots.held(0).stands).toEqual(stands(3))
    expect(slots.held(1).stands).toEqual(stands(2))
    expect(slots.written).toEqual({ from: 0, count: 1 })
    slots.stand(third, stands(30))
    expect(slots.held(0).stands).toEqual(stands(30))
  })

  it('a slot that was given back is spoken to in vain', () => {
    const slots = createMarkSlots()
    const [first, second] = [slots.take(), slots.take()]
    slots.stand(second, stands(2))
    slots.give(first)
    slots.uploaded()
    slots.stand(first, stands(9))
    slots.seat(first, SEAT, 1)
    slots.give(first)
    expect(slots.taken).toBe(1)
    expect(slots.held(0).stands).toEqual(stands(2))
    expect(slots.written.count).toBe(0)
  })

  it('has room for twenty thousand, and the first keep what they held as the array is made larger', () => {
    const slots = createMarkSlots()
    const first = slots.take()
    slots.stand(first, stands(7))
    const small = slots.data
    for (let at = 1; at < 20_000; at++) slots.take()
    expect(slots.taken).toBe(20_000)
    expect(slots.data).not.toBe(small)
    expect(slots.data.length).toBeGreaterThanOrEqual(20_000 * SLOT_FLOATS)
    expect(slots.held(0).stands).toEqual(stands(7))
  })
})

describe('what a slot shows', () => {
  it('is a mark unless it is said to be a picture, lying or standing, and is read back', () => {
    const slots = createMarkSlots()
    const [mark, lying, standing] = [slots.take(), slots.take(), slots.take()]
    slots.seat(mark, SEAT, 3)
    slots.seat(lying, SEAT, 6, WEAR.lying)
    slots.seat(standing, SEAT, 6, WEAR.standing)
    expect([0, 1, 2].map((at) => slots.held(at).wear)).toEqual([WEAR.mark, WEAR.lying, WEAR.standing])
  })

  it('a slot that is taken again after a picture shows a mark until it is said otherwise', () => {
    const slots = createMarkSlots()
    const first = slots.take()
    slots.seat(first, SEAT, 6, WEAR.standing, 14)
    slots.give(first)
    expect(slots.held(slots.take().at)).toMatchObject({ wear: WEAR.mark, letters: 0 })
  })

  it('keeps the size of the letters that a picture is said to stand before, none unless it is said, and moves it with the slot', () => {
    const slots = createMarkSlots()
    const [mark, plain, beside] = [slots.take(), slots.take(), slots.take()]
    slots.seat(mark, SEAT, 3)
    slots.seat(plain, SEAT, 6, WEAR.standing)
    slots.seat(beside, SEAT, 6, WEAR.standing, 14)
    expect([0, 1, 2].map((at) => slots.held(at).letters)).toEqual([0, 0, 14])
    slots.give(mark)
    expect(slots.held(mark.at === -1 ? beside.at : 0).letters).toBe(14)
    expect(SLOT_FLOATS).toBe(16)
  })
})
