import { describe, expect, it } from 'vitest'
import { Euler, Quaternion } from 'three'
import { followLabelView, isLowView, isTurned, labelSide, LOW_VIEW_ENTER, LOW_VIEW_LEAVE, lowView, SIDE_KEEP, sideOf, textFacing, viewOf } from './labelView'

/** A camera orbiting the origin: `azimuth` degrees round from the south, looking down by `elevation` degrees. */
function orbit(azimuth: number, elevation: number) {
  const q = new Quaternion().setFromEuler(new Euler((-elevation * Math.PI) / 180, (azimuth * Math.PI) / 180, 0, 'YXZ'))
  return { quaternion: q }
}

describe('where the reader looks from', () => {
  it('from the south, looking down: facing north, at the angle of the view', () => {
    const view = viewOf(orbit(0, 35))!
    expect(view.x).toBeCloseTo(0, 6)
    expect(view.z).toBeCloseTo(-1, 6)
    expect(view.elevation).toBeCloseTo(35, 4)
  })

  it('straight down (the flat view, the Top preset): the way the top of the screen points', () => {
    const top = viewOf(orbit(0, 90))!
    expect(top.z).toBeCloseTo(-1, 6)
    expect(top.elevation).toBeCloseTo(90, 4)
    // Turned a quarter round while looking straight down, the top of the screen points west.
    const turned = viewOf(orbit(90, 90))!
    expect(turned.x).toBeCloseTo(-1, 6)
    expect(turned.z).toBeCloseTo(0, 6)
  })

  it('level (the Front and Side presets): the way the camera looks', () => {
    const front = viewOf(orbit(0, 0))!
    expect(front.z).toBeCloseTo(-1, 6)
    expect(front.elevation).toBeCloseTo(0, 4)
    const side = viewOf(orbit(-90, 0))!
    expect(side.x).toBeCloseTo(1, 6)
  })

  it('from the north the reader faces south, and from below the elevation is negative', () => {
    expect(viewOf(orbit(180, 40))!.z).toBeCloseTo(1, 6)
    expect(viewOf(orbit(0, -30))!.elevation).toBeCloseTo(-30, 4)
  })
})

describe('names standing up at low angles', () => {
  it('stand up below 20 degrees, which covers level views and views from below', () => {
    expect(isLowView(35, false)).toBe(false)
    expect(isLowView(LOW_VIEW_ENTER + 0.1, false)).toBe(false)
    expect(isLowView(LOW_VIEW_ENTER - 0.1, false)).toBe(true)
    expect(isLowView(0, false)).toBe(true)
    expect(isLowView(-60, false)).toBe(true)
  })

  it('lie down again only a few degrees higher, so they do not flutter at the boundary', () => {
    expect(isLowView(LOW_VIEW_ENTER + 2, true)).toBe(true)
    expect(isLowView(LOW_VIEW_LEAVE + 0.1, true)).toBe(false)
    expect(LOW_VIEW_LEAVE).toBeGreaterThan(LOW_VIEW_ENTER)
  })
})

describe('flat text turning to stay the right way up', () => {
  const facingFrom = (azimuth: number, rotationY = 0) => textFacing(rotationY, viewOf(orbit(azimuth, 40))!)

  it('lies as drawn seen from the south, and turns half round seen from the north', () => {
    expect(facingFrom(0)).toBeCloseTo(1, 6)
    expect(isTurned(facingFrom(0), false)).toBe(false)
    expect(facingFrom(180)).toBeCloseTo(-1, 6)
    expect(isTurned(facingFrom(180), false)).toBe(true)
  })

  it('turns a little past side-on, and back a little past side-on the other way', () => {
    expect(isTurned(facingFrom(95), false)).toBe(false)
    expect(isTurned(facingFrom(105), false)).toBe(true)
    expect(isTurned(facingFrom(95), true)).toBe(true)
    expect(isTurned(facingFrom(75), true)).toBe(false)
  })

  it('goes by the shape: one turned half round reads right from the north as it is', () => {
    expect(facingFrom(180, Math.PI)).toBeCloseTo(1, 6)
    expect(isTurned(facingFrom(180, Math.PI), false)).toBe(false)
    expect(isTurned(facingFrom(0, Math.PI), false)).toBe(true)
    // Turned a quarter clockwise (seen from above) its text runs north to south: upright from the west.
    const quarter = -Math.PI / 2
    expect(facingFrom(-90, quarter)).toBeCloseTo(1, 6)
    expect(isTurned(facingFrom(90, quarter), false)).toBe(true)
  })
})

describe('a flat name reading from the side the reader is on', () => {
  const from = (azimuth: number, was: number, elevation = 40) => sideOf(viewOf(orbit(azimuth, elevation))!, was)

  it('is a quarter turn round for each side: from the south, the east, the north and the west', () => {
    expect([0, 90, 180, 270, -90].map((azimuth) => from(azimuth, 0))).toEqual([0, 1, 2, 3, 3])
    // Whichever side it read from before.
    for (const was of [0, 1, 2, 3]) expect([0, 90, 180, 270].map((azimuth) => from(azimuth, was))).toEqual([0, 1, 2, 3])
  })

  it('goes to the next side five degrees past a diagonal, and back five degrees past it the other way', () => {
    for (const side of [0, 1, 2, 3]) {
      const diagonal = side * 90 + 45
      const next = (side + 1) % 4
      expect(from(diagonal + 4, side), `past ${diagonal} from side ${side}`).toBe(side)
      expect(from(diagonal + 5, side), `past ${diagonal} from side ${side}`).toBe(next)
      expect(from(diagonal - 4, next), `back past ${diagonal} from side ${next}`).toBe(next)
      expect(from(diagonal - 5, next), `back past ${diagonal} from side ${next}`).toBe(side)
    }
  })

  it('leaves the name within fifty degrees of upright for its reader, wherever the reader goes', () => {
    for (const step of [1, -1]) {
      let side = 0
      for (let turned = 0; turned <= 720; turned++) {
        const heading = viewOf(orbit(step * turned, 35))!
        side = sideOf(heading, side)
        expect(textFacing((side * Math.PI) / 2, heading), `${step * turned} degrees round`).toBeGreaterThan(SIDE_KEEP)
      }
    }
  })

  it('stays the side the reader came from when the view goes straight down', () => {
    // From the east and straight down, the top of the screen points west.
    expect(from(90, 1, 90)).toBe(1)
    expect(from(270, 3, 90)).toBe(3)
  })

  it('is followed with the camera, for a frame callback', () => {
    const seenFrom = (azimuth: number): number => {
      followLabelView(orbit(azimuth, 35))
      return labelSide()
    }
    expect([0, 49, 50, 90, 41, 40, 0].map(seenFrom)).toEqual([0, 0, 1, 1, 1, 0, 0])
    expect([180, 270, 0].map(seenFrom)).toEqual([2, 3, 0])
  })
})

describe('the low view as a frame callback reads it', () => {
  it('is low once the followed camera looks down by less than 20 degrees or from below, and not again until it looks down by more than 26', () => {
    const seenFrom = (elevation: number): boolean => {
      followLabelView(orbit(30, elevation))
      return lowView()
    }
    expect(seenFrom(35)).toBe(false)
    expect(seenFrom(21)).toBe(false)
    expect(seenFrom(19)).toBe(true)
    expect(seenFrom(25)).toBe(true)
    expect(seenFrom(-20)).toBe(true)
    expect(seenFrom(27)).toBe(false)
    expect(seenFrom(21)).toBe(false)
  })
})
