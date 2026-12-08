import { describe, expect, it } from 'vitest'
import { FLAG_FORMS } from './forms'
import { FIRST_SEAT, flagSeats, NAME_SEATS } from './seats'

const medium = FLAG_FORMS.medium.box
const corners = { northWest: { x: 100, y: 200 }, southEast: { x: 124, y: 221 }, southWest: { x: 100, y: 221 } }
const name = { x: 88, y: 226, width: 49, height: 16 }

describe('the places of a start or an end flag', () => {
  it('are six, in the order a flag tries them: north-west corner, the name\'s head, its tail, south-east, south-west, over the name', () => {
    const seats = flagSeats(corners, name, medium)
    expect(seats).toHaveLength(6)
    expect(seats.flatMap((seat, index) => (seat?.form === 'corner' ? [] : [index]))).toEqual([...NAME_SEATS])
    expect(seats.map((seat) => seat?.form)).toEqual(['corner', 'head', 'head', 'corner', 'corner', 'over'])
    expect(seats.map((seat) => seat?.foot)).toEqual([
      { x: 100, y: 200 },
      { x: 88 - 2 - 26, y: 242 },
      { x: 88 + 49 + 2, y: 242 },
      { x: 124, y: 221 },
      { x: 100, y: 221 },
      { x: 88 + (49 - 26) / 2, y: 224 },
    ])
    expect(seats[FIRST_SEAT]?.foot).toEqual(corners.northWest)
  })

  it('stands the foot on the box\'s lower LEFT corner, not on its middle: the cloth flies to the right', () => {
    for (const seat of flagSeats(corners, name, medium)) {
      expect(seat!.box).toEqual({ x: seat!.foot.x, y: seat!.foot.y - medium.height, width: medium.width, height: medium.height })
    }
  })

  it('has no place at the north-east corner', () => {
    const northEast = { x: 124, y: 200 }
    expect(flagSeats(corners, name, medium).some((seat) => seat?.foot.x === northEast.x && seat.foot.y === northEast.y)).toBe(false)
  })

  it('at the name\'s head ends two pixels before the first letter, and at its tail begins two after the last', () => {
    const [, head, tail] = flagSeats(corners, name, medium)
    expect(head!.box.x + head!.box.width).toBe(name.x - 2)
    expect(tail!.box.x).toBe(name.x + name.width + 2)
  })

  it('has no place at a name that is not shown, nor at a corner behind the camera', () => {
    expect(flagSeats(corners, null, medium).map((seat) => seat !== null)).toEqual([true, false, false, true, true, false])
    expect(flagSeats({ northWest: null, southEast: null, southWest: corners.southWest }, name, medium).map((seat) => seat !== null)).toEqual([false, true, true, false, true, true])
  })

  it('takes the room of the size it is given: a flag with two cloths is taller at the same foot', () => {
    const both = { width: 26, height: 48 }
    expect(flagSeats(corners, null, both)[FIRST_SEAT]!.box).toEqual({ x: 100, y: 152, width: 26, height: 48 })
  })
})
