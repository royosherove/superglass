import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { BAR_ROOM, FREE_STEP, FULL_TAN, ISO_AZIMUTH, ISO_POLAR } from './constants'
import { BAR_TALL, EDGE_REACH, FOOT_ROW, freePart, legendCorner, MOST_GIVEN, MOST_GIVEN_BOTH, samePart, stageInsets } from './freePart'
import type { FloatingBox } from './freePart'
import { clamp, frameCorners, partFrame, scaleForDistance, targetAtScale, viewBasis, viewHolds, viewProjector } from './math'
import type { Framing, StagePart, Viewport } from './math'

/**
 * The stage of a 1280 by 720 window in the AI factory interface, and what floats over it there, as measured in
 * the app on 23 November (pixels from the stage's top left-hand corner).
 */
const STAGE: Viewport = { width: 932, height: 614 }
const BOX = (x: number, y: number, width: number, height: number): FloatingBox => ({ x, y, width, height })
const ZOOM_BAR = BOX(662, 564, 258, 38)
const CAMERA_BAR = BOX(662, 520, 258, 38)
const PLAYBACK_BAR = BOX(12, 564, 642, 38)
const PLAYBACK_BAR_BUILD = BOX(393, 564, 146, 38)
const LEGEND = BOX(12, 470, 240, 86)
const LEGEND_BUILD = BOX(12, 522, 110, 34)
/** Simulate's card, 340 px wide. */
const SIMULATE_CARD = BOX(12, 12, 340, 357)
/** Story's card, 320 px wide: as it is, with Record on, and once a start is said and its list has grown. */
const STORY_CARD = BOX(12, 12, 320, 96)
const STORY_CARD_RECORDING = BOX(12, 12, 320, 288)
const STORY_CARD_GROWN = BOX(12, 12, 320, 319)
const OBSERVE_CARD = BOX(12, 12, 242, 76)
/** The welcome card: 12 px under the top, centred, touching neither side. */
const WELCOME_CARD = BOX(206, 12, 520, 146)

const whole = (stage: Viewport): StagePart => ({ x: 0, y: 0, width: stage.width, height: stage.height })

describe('the free part of the stage', () => {
  it('is the whole stage with nothing floating over it', () => {
    expect(freePart(STAGE, [])).toEqual(whole(STAGE))
    expect(stageInsets(STAGE, [])).toEqual({ left: 0, top: 0, right: 0, bottom: 0 })
  })

  it("a card along the left edge takes its width: Simulate's 340 px card leaves the stage from 352 px on", () => {
    expect(freePart(STAGE, [SIMULATE_CARD])).toEqual({ x: 352, y: 0, width: 580, height: 614 })
    // the same card on the stage of a 1600 by 1000 window
    expect(freePart({ width: 1252, height: 894 }, [SIMULATE_CARD])).toEqual({ x: 352, y: 0, width: 900, height: 894 })
  })

  it("Story's 320 px card takes 332 px, and no more as it grows with Record on", () => {
    expect(freePart(STAGE, [STORY_CARD]).x).toBe(332)
    expect(freePart(STAGE, [STORY_CARD_RECORDING])).toEqual({ x: 332, y: 0, width: 600, height: 614 })
    expect(freePart(STAGE, [STORY_CARD_GROWN])).toEqual(freePart(STAGE, [STORY_CARD_RECORDING]))
    expect(freePart(STAGE, [OBSERVE_CARD]).x).toBe(254)
  })

  it('a card along the right edge takes its width off that side', () => {
    expect(freePart(STAGE, [BOX(932 - 12 - 340, 12, 340, 400)])).toEqual({ x: 0, y: 0, width: 580, height: 614 })
  })

  it('a bar along the foot or the top takes its height', () => {
    expect(freePart(STAGE, [PLAYBACK_BAR, ZOOM_BAR])).toEqual({ x: 0, y: 0, width: 932, height: 564 })
    expect(freePart(STAGE, [PLAYBACK_BAR_BUILD])).toEqual({ x: 0, y: 0, width: 932, height: 564 })
    // the breadcrumb of a diagram inside a shape, along the top
    expect(freePart(STAGE, [BOX(12, 12, 300, 38)])).toEqual({ x: 0, y: 50, width: 932, height: 564 })
  })

  it('a bar never takes width, wherever it is', () => {
    // the Camera bar stands over the zoom bar at the right, 56 px above the foot
    expect(freePart(STAGE, [CAMERA_BAR])).toEqual(whole(STAGE))
    // the toolbar of a selection near the left edge, and against it
    expect(freePart(STAGE, [BOX(8, 300, 420, 40)])).toEqual(whole(STAGE))
    // the legend while it is one line: a bar above the playback bar's row
    expect(freePart(STAGE, [LEGEND_BUILD])).toEqual(whole(STAGE))
    // the playback bar reaches the left edge and still takes only its height
    expect(freePart(STAGE, [PLAYBACK_BAR]).x).toBe(0)
  })

  it('a box that touches no edge takes nothing', () => {
    expect(freePart(STAGE, [BOX(300, 200, 420, 40)])).toEqual(whole(STAGE))
    expect(freePart(STAGE, [BOX(300, 150, 300, 300)])).toEqual(whole(STAGE))
    // a card within reach of the left edge takes its width; one just out of reach of it and of the top, nothing
    expect(freePart(STAGE, [BOX(EDGE_REACH, 100, 300, 300)]).x).toBe(EDGE_REACH + 300)
    expect(freePart(STAGE, [BOX(EDGE_REACH + 1, EDGE_REACH + 1, 300, 300)])).toEqual(whole(STAGE))
  })

  it('a card that stands along neither side takes its height: the welcome card under the top', () => {
    expect(freePart(STAGE, [WELCOME_CARD])).toEqual({ x: 0, y: 158, width: 932, height: 456 })
    // and one as wide as the stage is a band along the top, however tall
    expect(freePart(STAGE, [BOX(0, 0, 932, 100)])).toEqual({ x: 0, y: 100, width: 932, height: 514 })
  })

  it('the legend takes nothing at any size: a card in the corner over the playback bar, not a column', () => {
    // as Build opens, with a run on the stage, and with the six kinds of "What runs by itself" on the reference
    for (const legend of [LEGEND_BUILD, LEGEND, BOX(12, 444, 240, 112), BOX(12, 278, 240, 278)]) {
      expect(freePart(STAGE, [legend])).toEqual(whole(STAGE))
      expect(freePart(STAGE, [SIMULATE_CARD, legend]).x).toBe(352)
    }
    // so a press of 9 or of P, which changes its size, changes no framing
    expect(freePart(STAGE, [ZOOM_BAR, PLAYBACK_BAR_BUILD, LEGEND])).toEqual(freePart(STAGE, [ZOOM_BAR, PLAYBACK_BAR_BUILD, LEGEND_BUILD]))
    // on a lower stage (Observe with its dock open) too
    expect(freePart({ width: 932, height: 414 }, [BOX(12, 244, 240, 112)])).toEqual(whole({ width: 932, height: 414 }))
    expect(BAR_TALL).toBeLessThan(OBSERVE_CARD.height)
    expect(BAR_TALL).toBeGreaterThan(44)
  })

  it("the view's card takes its width under the breadcrumb of an inner diagram too, and so does a card under it", () => {
    // 58 px under the top: the breadcrumb, a bar along the top, stands over it
    expect(freePart(STAGE, [BOX(12, 12, 300, 38), BOX(12, 58, 340, 300)])).toEqual({ x: 352, y: 50, width: 580, height: 564 })
    // the welcome card where it stands under the view's card, along the same edge
    expect(freePart(STAGE, [STORY_CARD, BOX(12, 120, 364, 146)]).x).toBe(376)
    // as tall as it may be (it ends 108 px above the foot at the least), the view's card is still a column
    expect(freePart(STAGE, [BOX(12, 12, 340, 614 - 12 - 108)]).x).toBe(352)
    expect(FOOT_ROW).toBeLessThan(108)
    expect(FOOT_ROW).toBeGreaterThanOrEqual(58)
  })

  it('everything that floats in a view at once: Simulate, flat and in 3D', () => {
    const flat = [ZOOM_BAR, PLAYBACK_BAR, BOX(17, 569, 157, 28), BOX(422, 569, 227, 28), SIMULATE_CARD, LEGEND]
    expect(freePart(STAGE, flat)).toEqual({ x: 352, y: 0, width: 580, height: 564 })
    expect(freePart(STAGE, [CAMERA_BAR, ...flat])).toEqual({ x: 352, y: 0, width: 580, height: 564 })
    // Build: its bars and a one-line legend leave the stage as wide as it is
    expect(freePart(STAGE, [ZOOM_BAR, PLAYBACK_BAR_BUILD, LEGEND_BUILD])).toEqual({ x: 0, y: 0, width: 932, height: 564 })
  })

  it('no side gives up more than 45% of the stage', () => {
    const narrow = { width: 600, height: 614 }
    expect(freePart(narrow, [SIMULATE_CARD]).x).toBeCloseTo(600 * MOST_GIVEN)
    const low = { width: 932, height: 200 }
    expect(freePart(low, [WELCOME_CARD]).y).toBeCloseTo(200 * MOST_GIVEN)
    expect(freePart(low, [BOX(100, 60, 500, 130)]).height).toBeCloseTo(200 * (1 - MOST_GIVEN))
  })

  it('never a slit: two cards along opposite sides leave two fifths of the stage between them, each giving way in proportion', () => {
    // Two 340 px cards on a 600 px stage: 45% each would leave 60 px, a tenth of the stage.
    const narrow = { width: 600, height: 614 }
    const both = freePart(narrow, [SIMULATE_CARD, BOX(600 - 352, 12, 340, 400)])
    expect(both.x).toBeCloseTo(180)
    expect(both.width).toBeCloseTo(600 * (1 - MOST_GIVEN_BOTH))
    expect(both).toMatchObject({ y: 0, height: 614 })
    // What was seen at 1000 x 720: the scorecard along the left and a card flush against the right left 71 px of 652.
    const stage = { width: 652, height: 614 }
    const seen = stageInsets(stage, [SIMULATE_CARD, BOX(423, 12, 217, 220)])
    expect(652 - 352 - 229).toBe(71)
    expect(seen.left + seen.right).toBeCloseTo(652 * MOST_GIVEN_BOTH)
    // in proportion: the wider card gives up the more, and each still has most of its room
    expect(seen.left / seen.right).toBeCloseTo(Math.min(352, 652 * MOST_GIVEN) / 229)
    expect(freePart(stage, [SIMULATE_CARD, BOX(423, 12, 217, 220)]).width).toBeCloseTo(652 * 0.4)
    // top and foot the same: a card over the top and a tall strip along the foot of a low stage
    const low = { width: 932, height: 300 }
    const stacked = freePart(low, [BOX(206, 12, 520, 146), BOX(0, 180, 932, 120)])
    expect(stacked.height).toBeCloseTo(300 * (1 - MOST_GIVEN_BOTH))
    // and nothing changes where the two take no more than their share: a card and the usual bars, the welcome card over a dock
    expect(freePart(STAGE, [SIMULATE_CARD, BOX(932 - 12 - 180, 12, 180, 300)])).toEqual({ x: 352, y: 0, width: 388, height: 614 })
    expect(stageInsets({ width: 932, height: 414 }, [WELCOME_CARD, BOX(12, 364, 400, 38)])).toMatchObject({ top: 158, bottom: 50 })
  })

  it('only the part of a box that is on the stage counts, and a box that cannot be measured counts for nothing', () => {
    expect(freePart(STAGE, [BOX(-40, -20, 392, 389)]).x).toBe(352)
    expect(freePart(STAGE, [BOX(-400, 100, 300, 300)])).toEqual(whole(STAGE))
    expect(freePart(STAGE, [BOX(Number.NaN, 12, 340, 357)])).toEqual(whole(STAGE))
    expect(freePart({ width: 0, height: 0 }, [SIMULATE_CARD])).toEqual({ x: 0, y: 0, width: 0, height: 0 })
  })

  it('tells one free part from another by more than half a pixel', () => {
    const part = freePart(STAGE, [SIMULATE_CARD])
    expect(samePart(part, { ...part })).toBe(true)
    expect(samePart(part, { ...part, x: part.x + 0.4 })).toBe(true)
    expect(samePart(part, { ...part, x: part.x + 1 })).toBe(false)
    expect(samePart(part, freePart(STAGE, [STORY_CARD_RECORDING]))).toBe(false)
    // with room given: a card that is a hair wider for the words it holds just now is the same column
    expect(samePart(freePart(STAGE, [OBSERVE_CARD]), freePart(STAGE, [BOX(12, 12, 248, 76)]), FREE_STEP)).toBe(true)
    expect(samePart(freePart(STAGE, [STORY_CARD]), freePart(STAGE, [BOX(12, 12, 320, 319)]), FREE_STEP)).toBe(true)
    // and another view's card is another column, however little wider: Story's 320 px against Simulate's 340
    expect(samePart(freePart(STAGE, [STORY_CARD]), freePart(STAGE, [SIMULATE_CARD]), FREE_STEP)).toBe(false)
    expect(samePart(freePart(STAGE, [OBSERVE_CARD]), freePart(STAGE, [BOX(12, 12, 278, 76)]), FREE_STEP)).toBe(false)
    expect(samePart(freePart(STAGE, [OBSERVE_CARD]), freePart(STAGE, [SIMULATE_CARD]), FREE_STEP)).toBe(false)
    expect(samePart(freePart(STAGE, [OBSERVE_CARD]), null, FREE_STEP)).toBe(false)
    expect(samePart(null, null)).toBe(true)
    expect(samePart(part, null)).toBe(false)
    expect(samePart(null, part)).toBe(false)
  })
})

/* ------------------------------------------------------------ framing into the free part */

function box(min: [number, number, number], max: [number, number, number]): THREE.Vector3[] {
  const out: THREE.Vector3[] = []
  for (const x of [min[0], max[0]]) for (const y of [min[1], max[1]]) for (const z of [min[2], max[2]]) out.push(new THREE.Vector3(x, y, z))
  return out
}

/** Where a framing draws a set of points: the box around them in pixels of the stage (y down). */
function outline(points: readonly THREE.Vector3[], framing: Framing, azimuth: number, polar: number, stage: Viewport, tanHalf: number | null) {
  const project = viewProjector({ ...framing, azimuth, polar }, stage, tanHalf)
  let left = Infinity
  let right = -Infinity
  let top = Infinity
  let bottom = -Infinity
  for (const point of points) {
    const at = project(point)
    if (!at) throw new Error('a point behind the lens')
    left = Math.min(left, at.x)
    right = Math.max(right, at.x)
    top = Math.min(top, at.y)
    bottom = Math.max(bottom, at.y)
  }
  return { left, right, top, bottom, midX: (left + right) / 2, midY: (top + bottom) / 2 }
}

/**
 * `frameCorners` as it was before a fit knew of a free part (math.ts as it was at
 * first), word for word: what the framing with nothing floating over the stage is held against, to the number.
 */
function frameCornersAsItWas(
  corners: readonly THREE.Vector3[],
  azimuth: number,
  polar: number,
  viewport: Viewport,
  padding: number,
  tanHalf: number | null,
  reserve = 0,
): Framing {
  const { right, up, forward } = viewBasis(azimuth, polar)
  const fromAxes = (x: number, y: number, z: number) =>
    new THREE.Vector3().addScaledVector(right, x).addScaledVector(up, y).addScaledVector(forward, z)
  const growX = 1 + 2 * Math.max(0, padding)
  const kept = clamp(reserve, 0, viewport.height / 4)
  const growY = Math.max(growX, viewport.height / Math.max(viewport.height - 2 * kept, 1))

  const points = corners.map((c) => ({ x: c.dot(right), y: c.dot(up), z: c.dot(forward) }))
  let minX = Infinity
  let maxX = -Infinity
  let minY = Infinity
  let maxY = -Infinity
  let minZ = Infinity
  let maxZ = -Infinity
  for (const p of points) {
    minX = Math.min(minX, p.x)
    maxX = Math.max(maxX, p.x)
    minY = Math.min(minY, p.y)
    maxY = Math.max(maxY, p.y)
    minZ = Math.min(minZ, p.z)
    maxZ = Math.max(maxZ, p.z)
  }
  if (points.length === 0) return { target: new THREE.Vector3(), scale: 1 }
  const midX = (minX + maxX) / 2
  const midY = (minY + maxY) / 2
  const midZ = (minZ + maxZ) / 2

  if (tanHalf === null) {
    const width = Math.max(maxX - minX, 1e-6) * growX
    const height = Math.max(maxY - minY, 1e-6) * growY
    return { target: fromAxes(midX, midY, midZ), scale: Math.min(viewport.width / width, viewport.height / height) }
  }

  const tanV = tanHalf / growY
  const tanH = (tanHalf * viewport.width) / Math.max(viewport.height, 1) / growX
  const distanceFor = (tx: number, ty: number) => {
    let distance = 1e-3
    for (const p of points) {
      distance = Math.max(distance, Math.max(Math.abs(p.x - tx) / tanH, Math.abs(p.y - ty) / tanV) - (p.z - midZ))
    }
    return distance
  }
  let tx = midX
  let ty = midY
  let distance = distanceFor(tx, ty)
  for (let i = 0; i < 8; i++) {
    let loU = Infinity
    let hiU = -Infinity
    let loV = Infinity
    let hiV = -Infinity
    for (const p of points) {
      const depth = Math.max(distance + (p.z - midZ), 1e-6)
      const u = (p.x - tx) / (depth * tanH)
      const v = (p.y - ty) / (depth * tanV)
      loU = Math.min(loU, u)
      hiU = Math.max(hiU, u)
      loV = Math.min(loV, v)
      hiV = Math.max(hiV, v)
    }
    const offU = (loU + hiU) / 2
    const offV = (loV + hiV) / 2
    if (Math.abs(offU) < 1e-4 && Math.abs(offV) < 1e-4) break
    tx += offU * distance * tanH
    ty += offV * distance * tanV
    distance = distanceFor(tx, ty)
  }
  return { target: fromAxes(tx, ty, midZ), scale: scaleForDistance(distance, viewport.height, tanHalf) }
}

/** A diagram about as the factory example: 2,400 by 1,300 on the ground, shapes up to 120 tall. */
const DIAGRAM = box([-1340, 0, -665], [1060, 120, 635])
/** A stack of sheets: the same ground, four layers 300 apart. */
const STACK = box([-1400, 0, -700], [1100, 900, 700])
const ANGLES: ReadonlyArray<[number, number]> = [
  [0, 0],
  [ISO_AZIMUTH, ISO_POLAR],
  [-1.2, 0.9],
  [2.4, 1.3],
  [Math.PI, 0.4],
]

describe('the legend’s corner at the foot of the stage, which a shape that is asked for by itself is kept out of', () => {
  /** The stage of a 1280 by 720 window with the side panel hidden, and what floats over it in 3D, as measured in the app on 25 November. */
  const WIDE: Viewport = { width: 1228, height: 614 }
  const SIDE_DOOR = BOX(1199, 3, 29, 30)
  const BARS = [SIDE_DOOR, BOX(884, 564, 68, 38), BOX(958, 520, 258, 38), BOX(958, 564, 258, 38), BOX(541, 564, 146, 38), BOX(546, 569, 136, 28)]
  /** The legend with the lens Nothing and no run on the stage, its title's line; and with a run on the stage, a card. */
  const TITLE_LINE = BOX(12, 522, 154, 34)
  const WITH_A_RUN = BOX(12, 378, 256, 178)

  it('is where the legend stands over the row of the bars: from the stage’s edge to its far side and from its top to the foot, with the air it keeps from the edge', () => {
    expect(legendCorner(WIDE, [...BARS, TITLE_LINE])).toEqual({ x: 0, y: 510, width: 178, height: 104 })
  })

  it('follows the legend as it grows with a run', () => {
    expect(legendCorner(WIDE, [...BARS, WITH_A_RUN])).toEqual({ x: 0, y: 366, width: 280, height: 248 })
  })

  it('takes no room from a fit at either height: a fit frames into the same part with the legend and without', () => {
    for (const legend of [TITLE_LINE, WITH_A_RUN]) expect(freePart(WIDE, [...BARS, legend])).toEqual(freePart(WIDE, BARS))
  })

  it('is null where no legend stands: the bars along the foot are the strip’s, and the Camera bar over them on the right is the view buttons’ corner', () => {
    expect(legendCorner(WIDE, BARS)).toBeNull()
    // "Distraction-free build": the switch of the view stands at the left, on the row of the bars
    expect(legendCorner({ width: 1228, height: 694 }, [BOX(12, 644, 129, 38), BOX(884, 644, 68, 38), BOX(958, 600, 258, 38), BOX(958, 644, 258, 38)])).toBeNull()
    // the playback bar of a run reaches the left edge on that row
    expect(legendCorner(STAGE, [PLAYBACK_BAR, ZOOM_BAR, CAMERA_BAR])).toBeNull()
  })

  it('is not a view’s card, which hangs from the top and takes its column', () => {
    expect(legendCorner(STAGE, [SIMULATE_CARD, STORY_CARD_GROWN])).toBeNull()
  })

  it('is null on a stage of no size', () => {
    expect(legendCorner({ width: 0, height: 0 }, [TITLE_LINE])).toBeNull()
  })
})

describe('with nothing floating over the stage the framing is what it was, to the number', () => {
  const stages: Viewport[] = [STAGE, { width: 932, height: 650 }, { width: 1252, height: 894 }, { width: 1250, height: 930 }, { width: 600, height: 120 }]
  const cases = () => {
    const out: Array<Parameters<typeof frameCornersAsItWas>> = []
    for (const stage of stages) {
      for (const corners of [DIAGRAM, STACK, box([-80, 0, -40], [80, 28, 40])]) {
        for (const [azimuth, polar] of ANGLES) {
          for (const padding of [0.03, 0.06, 0.12, 0.35]) {
            for (const tanHalf of [null, FULL_TAN]) {
              for (const reserve of [0, BAR_ROOM]) out.push([corners, azimuth, polar, stage, padding, tanHalf, reserve])
            }
          }
        }
      }
    }
    return out
  }
  const same = (now: Framing, was: Framing) => {
    expect(now.scale).toBe(was.scale)
    expect(now.target.toArray()).toEqual(was.target.toArray())
  }

  it('no free part given: Basic, where no card floats', () => {
    const all = cases()
    expect(all.length).toBe(1200)
    for (const args of all) same(frameCorners(...args), frameCornersAsItWas(...args))
    for (const args of all) same(frameCorners(...args, null), frameCornersAsItWas(...args))
  })

  it('the free part of a stage with no boxes over it', () => {
    for (const args of cases()) same(frameCorners(...args, freePart(args[3], [])), frameCornersAsItWas(...args))
  })

  it('bars along the foot within the room the framing keeps for them anyway, and bars that take nothing', () => {
    for (const args of cases()) {
      const stage = args[3]
      // the bars as they stand on any stage: 38 px tall, 12 px above the foot; the Camera bar over the zoom bar
      const bars = [
        BOX(stage.width - 270, stage.height - 50, 258, 38),
        BOX(stage.width - 270, stage.height - 94, 258, 38),
        BOX(stage.width / 2 - 99, stage.height - 50, 198, 38),
        BOX(8, stage.height / 2, 400, 40),
      ]
      const free = freePart(stage, bars)
      // with the interface showing the framing keeps 56 px for them; a framing that keeps none is of a stage with no bars
      if (args[6] === BAR_ROOM && stage.height >= 4 * BAR_ROOM) {
        expect(free.height).toBe(stage.height - 50)
        expect(partFrame(stage, free, BAR_ROOM)).toBeNull()
        same(frameCorners(...args, free), frameCornersAsItWas(...args))
      }
    }
  })
})

describe('a fit frames into the free part', () => {
  const free = freePart(STAGE, [ZOOM_BAR, PLAYBACK_BAR, SIMULATE_CARD, LEGEND])
  const middle = { x: free.x + free.width / 2, y: STAGE.height / 2 }

  it('flat: the scale from the free part, the middle of the picture in its middle, clear of the card', () => {
    const framing = frameCorners(DIAGRAM, 0, 0, STAGE, 0.06, null, BAR_ROOM, free)
    // 2,400 wide in 580 px with 6% on either side; the height (1,300) would allow more
    expect(framing.scale).toBeCloseTo(580 / (2400 * 1.12), 10)
    const drawn = outline(DIAGRAM, framing, 0, 0, STAGE, null)
    expect(drawn.midX).toBeCloseTo(middle.x, 6)
    expect(drawn.midY).toBeCloseTo(middle.y, 6)
    expect(drawn.left).toBeGreaterThan(352 + 25)
    expect(drawn.right).toBeLessThan(932 - 25)
    // as it was, the left third of the same diagram lay under the card
    const was = outline(DIAGRAM, frameCorners(DIAGRAM, 0, 0, STAGE, 0.06, null, BAR_ROOM), 0, 0, STAGE, null)
    expect(was.left).toBeLessThan(352 - 250)
  })

  it('flat, a tall subject: the strip for the bars is kept at the top and at the foot as ever', () => {
    const tall = box([-100, 0, -900], [100, 0, 900])
    const framing = frameCorners(tall, 0, 0, STAGE, 0.06, null, BAR_ROOM, free)
    expect(framing.scale).toBeCloseTo((614 - 2 * BAR_ROOM) / 1800, 10)
    const drawn = outline(tall, framing, 0, 0, STAGE, null)
    expect(drawn.top).toBeCloseTo(BAR_ROOM, 6)
    expect(drawn.bottom).toBeCloseTo(614 - BAR_ROOM, 6)
    expect(drawn.midX).toBeCloseTo(middle.x, 6)
  })

  it('through the lens and from any angle: inside the free part, touching its padded frame, centred in it', () => {
    for (const corners of [DIAGRAM, STACK]) {
      for (const [azimuth, polar] of ANGLES) {
        for (const padding of [0.03, 0.12]) {
          const framing = frameCorners(corners, azimuth, polar, STAGE, padding, FULL_TAN, BAR_ROOM, free)
          const drawn = outline(corners, framing, azimuth, polar, STAGE, FULL_TAN)
          const grow = 1 + 2 * padding
          const roomX = free.width / grow
          const roomY = Math.min(614 / grow, 614 - 2 * BAR_ROOM)
          expect(drawn.left).toBeGreaterThan(middle.x - roomX / 2 - 0.5)
          expect(drawn.right).toBeLessThan(middle.x + roomX / 2 + 0.5)
          expect(drawn.top).toBeGreaterThan(middle.y - roomY / 2 - 0.5)
          expect(drawn.bottom).toBeLessThan(middle.y + roomY / 2 + 0.5)
          // one of the two fills its room
          expect(Math.max((drawn.right - drawn.left) / roomX, (drawn.bottom - drawn.top) / roomY)).toBeCloseTo(1, 2)
          expect(drawn.midX).toBeCloseTo(middle.x, 0)
          expect(drawn.midY).toBeCloseTo(middle.y, 0)
          expect(drawn.left).toBeGreaterThan(352)
        }
      }
    }
  })

  it('a card at the right, and one under the top: the picture moves the other way, and down', () => {
    const atRight = freePart(STAGE, [BOX(932 - 352, 12, 340, 400)])
    const flat = outline(DIAGRAM, frameCorners(DIAGRAM, 0, 0, STAGE, 0.06, null, BAR_ROOM, atRight), 0, 0, STAGE, null)
    expect(flat.right).toBeLessThan(580)
    expect(flat.midX).toBeCloseTo(290, 6)
    const underTop = freePart(STAGE, [WELCOME_CARD, PLAYBACK_BAR])
    for (const tanHalf of [null, FULL_TAN]) {
      const framing = frameCorners(STACK, ISO_AZIMUTH, ISO_POLAR, STAGE, 0.03, tanHalf, BAR_ROOM, underTop)
      const drawn = outline(STACK, framing, ISO_AZIMUTH, ISO_POLAR, STAGE, tanHalf)
      expect(drawn.top).toBeGreaterThan(158 - 0.5)
      expect(drawn.bottom).toBeLessThan(614 - BAR_ROOM + 0.5)
      expect(drawn.midY).toBeCloseTo((158 + 614 - BAR_ROOM) / 2, 0)
      expect(drawn.midX).toBeCloseTo(932 / 2, 0)
    }
  })

  it('at another scale the picture stays about the middle of the free part', () => {
    const into = partFrame(STAGE, free, BAR_ROOM)
    if (!into) throw new Error('the card takes a part of the stage')
    expect(into).toEqual({ width: 580, height: 614 - 2 * BAR_ROOM, tall: 614, dx: 352 + 290 - 466, dy: 0 })
    for (const tanHalf of [null, FULL_TAN]) {
      const framing = frameCorners(DIAGRAM, ISO_AZIMUTH, ISO_POLAR, STAGE, 0.06, tanHalf, BAR_ROOM, free)
      const smaller = { target: targetAtScale(framing, framing.scale * 0.6, ISO_AZIMUTH, ISO_POLAR, into.dx, into.dy), scale: framing.scale * 0.6 }
      const drawn = outline(DIAGRAM, smaller, ISO_AZIMUTH, ISO_POLAR, STAGE, tanHalf)
      // through a lens the outline of a box is not quite the same shape from further off: a few pixels, as it
      // is for a framing about the middle of the stage that backs off
      expect(Math.abs(drawn.midX - middle.x)).toBeLessThan(tanHalf === null ? 1e-6 : 10)
      expect(Math.abs(drawn.midY - middle.y)).toBeLessThan(tanHalf === null ? 1e-6 : 10)
      expect(drawn.left).toBeGreaterThan(352)
      // the same scale gives the same target
      expect(targetAtScale(framing, framing.scale, ISO_AZIMUTH, ISO_POLAR, into.dx, into.dy).distanceTo(framing.target)).toBeLessThan(1e-9)
    }
  })

  it('what is under the card is not in the picture', () => {
    const shape = (x: number, z: number) => box([x - 80, 0, z - 40], [x + 80, 28, z + 40])
    const view = { target: new THREE.Vector3(), azimuth: 0, polar: 0, scale: 0.5 }
    // 932 px at 50%: the stage shows 1,864 units; the card's far side is 228 units left of the middle
    expect(viewHolds(shape(-500, 0), view, STAGE, null, BAR_ROOM)).toBe(true)
    expect(viewHolds(shape(-500, 0), view, STAGE, null, BAR_ROOM, free)).toBe(false)
    expect(viewHolds(shape(-140, 0), view, STAGE, null, BAR_ROOM, free)).toBe(true)
    expect(viewHolds(shape(400, 0), view, STAGE, null, BAR_ROOM, free)).toBe(true)
    // the strip at the foot counts as ever, whichever is more
    expect(viewHolds(shape(400, 480), view, STAGE, null, BAR_ROOM, free)).toBe(false)
    expect(viewHolds(shape(400, 480), view, STAGE, null, 0, whole(STAGE))).toBe(true)
  })
})
