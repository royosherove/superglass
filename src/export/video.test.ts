import * as THREE from 'three'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createDocument, createEdge, createLayer, createNode } from '../model/defaults'
import { layerElevation } from '../model/layers'
import { loadSample } from '../samples'
import type { ArchDocument, CameraPose } from '../model/types'
import { sheetRect } from '../model/geometry'
import { fadeDistances, presenceTargets, revealTargets } from '../scene/layerDive'
import { layerSheet } from '../scene/stage/sheets/sheetBox'
import { fitSheetsToOwnShapes } from '../scene/stage/sheets/sheetFit'
import {
  createGifWriter,
  DIVE_TILT,
  diveAt,
  diveAxis,
  diveOverview,
  divePose,
  diveStops,
  documentCanDive,
  documentHasFlow,
  gifDelay,
  orbitAt,
  orbitPose,
  orbitPoseAbout,
  planVideo,
  poseHeading,
  spreadAt,
  turnHeadings,
} from './video'
import type { DiveOptics, DiveStop, Gifenc, VideoContext } from './video'

const IN_3D: VideoContext = { viewMode: '3d', hasFlow: true, canDive: true }
const IN_2D: VideoContext = { viewMode: '2d', hasFlow: false, canDive: true }

// The rows of a dive hold its stops against the one sheet around all the shapes: every sheet as large as the whole drawing.
beforeEach(() => fitSheetsToOwnShapes(false))
afterEach(() => fitSheetsToOwnShapes(true))

describe('planVideo', () => {
  it('fills in the defaults for video', () => {
    expect(planVideo({ format: 'mp4' }, IN_3D)).toEqual({
      format: 'mp4',
      width: 1920,
      height: 1080,
      fps: 30,
      frames: 240,
      duration: 8,
      orbit: 360,
      flow: true,
      spread: false,
      dive: false,
      background: 'document',
      quality: 'high',
      playback: null,
      run: true,
    })
  })

  it('dives only when asked, in the 3D view, where there is a stack to dive through', () => {
    expect(planVideo({ format: 'mp4' }, IN_3D).dive).toBe(false)
    expect(planVideo({ format: 'mp4', motion: { dive: true } }, IN_3D).dive).toBe(true)
    expect(planVideo({ format: 'mp4', motion: { dive: true } }, IN_2D).dive).toBe(false)
    expect(planVideo({ format: 'mp4', motion: { dive: true } }, { ...IN_3D, canDive: false }).dive).toBe(false)
    expect(planVideo({ format: 'mp4', motion: { dive: true } }, { viewMode: '3d', hasFlow: true }).dive).toBe(false)
    expect(planVideo({ format: 'mp4', motion: { dive: 'yes' } } as never, IN_3D).dive).toBe(false)
  })

  it('makes a dive the camera’s whole move: no turn and no unfolding, but data still flows', () => {
    const plan = planVideo({ format: 'mp4', motion: { dive: true, orbit: 180, spread: true } }, IN_3D)
    expect([plan.dive, plan.orbit, plan.spread, plan.flow]).toEqual([true, 0, false, true])
    // Where the dive cannot happen the rest of the request stands.
    const flat = planVideo({ format: 'mp4', motion: { dive: true, orbit: 180, spread: true } }, { ...IN_3D, canDive: false })
    expect([flat.dive, flat.orbit, flat.spread]).toEqual([false, 180, true])
  })

  it('makes GIFs smaller and slower by default', () => {
    const plan = planVideo({ format: 'gif' }, IN_3D)
    expect([plan.width, plan.height, plan.fps, plan.frames]).toEqual([960, 540, 15, 120])
  })

  it('does not turn the camera in the 2D view, even when asked to', () => {
    expect(planVideo({ format: 'mp4' }, IN_2D).orbit).toBe(0)
    expect(planVideo({ format: 'mp4', motion: { orbit: 180 } }, IN_2D).orbit).toBe(0)
  })

  it('unfolds the layers only when asked, and only in the 3D view', () => {
    expect(planVideo({ format: 'mp4' }, IN_3D).spread).toBe(false)
    expect(planVideo({ format: 'mp4', motion: { spread: true } }, IN_3D).spread).toBe(true)
    expect(planVideo({ format: 'mp4', motion: { spread: true } }, IN_2D).spread).toBe(false)
  })

  it('follows the diagram for data flow unless told otherwise', () => {
    expect(planVideo({ format: 'webm' }, IN_2D).flow).toBe(false)
    expect(planVideo({ format: 'webm', motion: { flow: true } }, IN_2D).flow).toBe(true)
    expect(planVideo({ format: 'webm', motion: { flow: false } }, IN_3D).flow).toBe(false)
  })

  it('keeps both sides even for the video codecs, but not for GIF', () => {
    const video = planVideo({ format: 'mp4', width: 1001, height: 563 }, IN_3D)
    expect([video.width, video.height]).toEqual([1000, 562])
    const gif = planVideo({ format: 'gif', width: 1001, height: 563 }, IN_3D)
    expect([gif.width, gif.height]).toEqual([1001, 563])
  })

  it('derives a missing side as 16:9', () => {
    const plan = planVideo({ format: 'mp4', width: 1280 }, IN_3D)
    expect([plan.width, plan.height]).toEqual([1280, 720])
    const tall = planVideo({ format: 'mp4', height: 2160 }, IN_3D)
    expect([tall.width, tall.height]).toEqual([3840, 2160])
  })

  it('clamps the size to what the graphics card can draw', () => {
    const plan = planVideo({ format: 'mp4', width: 7680, height: 4320 }, { ...IN_3D, maxTextureSize: 4096 })
    expect([plan.width, plan.height]).toEqual([4096, 2304])
  })

  it('brings frame rate and length within range and reports the real length', () => {
    const fast = planVideo({ format: 'mp4', fps: 240, duration: 0.01 }, IN_3D)
    expect(fast.fps).toBe(60)
    expect(fast.frames).toBe(30)
    expect(fast.duration).toBe(0.5)
    expect(planVideo({ format: 'gif', fps: 90 }, IN_3D).fps).toBe(50)
    const long = planVideo({ format: 'mp4', fps: 60, duration: 500 }, IN_3D)
    expect(long.frames).toBe(3600)
    expect(long.duration).toBe(60)
  })

  it('has no transparent MP4: the diagram’s background is used instead', () => {
    expect(planVideo({ format: 'mp4', background: 'transparent' }, IN_3D).background).toBe('document')
    expect(planVideo({ format: 'webm', background: 'transparent' }, IN_3D).background).toBe('transparent')
    expect(planVideo({ format: 'gif', background: '#ffffff' }, IN_3D).background).toBe('#ffffff')
  })

  it('survives options that are not what they should be', () => {
    const plan = planVideo(
      { format: 'avi', width: 'wide', fps: null, duration: Number.NaN, motion: { orbit: 'lots' } } as never,
      IN_3D,
    )
    expect(plan.format).toBe('mp4')
    expect([plan.width, plan.height, plan.fps, plan.frames, plan.orbit]).toEqual([1920, 1080, 30, 240, 360])
  })
})

describe('orbitAt', () => {
  it('turns a whole circle at constant speed and stops one step short, so the clip loops', () => {
    expect(orbitAt(0, 240, 360)).toBe(0)
    expect(orbitAt(120, 240, 360)).toBe(180)
    expect(orbitAt(239, 240, 360)).toBeCloseTo(358.5, 10)
    const step = orbitAt(1, 240, 360) - orbitAt(0, 240, 360)
    for (let i = 1; i < 240; i++) expect(orbitAt(i, 240, 360) - orbitAt(i - 1, 240, 360)).toBeCloseTo(step, 10)
  })

  it('eases a partial turn in and out and lands exactly on it', () => {
    expect(orbitAt(0, 100, 90)).toBe(0)
    expect(orbitAt(99, 100, 90)).toBe(90)
    const first = orbitAt(1, 100, 90) - orbitAt(0, 100, 90)
    const middle = orbitAt(50, 100, 90) - orbitAt(49, 100, 90)
    const last = orbitAt(99, 100, 90) - orbitAt(98, 100, 90)
    expect(first).toBeLessThan(middle / 5)
    expect(last).toBeLessThan(middle / 5)
  })

  it('goes the other way for a negative angle and nowhere for zero', () => {
    expect(orbitAt(60, 240, -360)).toBe(-90)
    expect(orbitAt(60, 240, 0)).toBe(0)
    expect(orbitAt(0, 1, 360)).toBe(0)
  })
})

describe('orbitPose', () => {
  const pose: CameraPose = { position: [0, 300, 500], target: [0, 40, 0], projection: 'perspective', zoom: 1 }

  it('keeps the height, the target and the distance to the vertical axis', () => {
    for (const degrees of [15, 90, 200, -45]) {
      const turned = orbitPose(pose, degrees)
      expect(turned.position[1]).toBe(300)
      expect(turned.target).toEqual([0, 40, 0])
      expect(Math.hypot(turned.position[0], turned.position[2])).toBeCloseTo(500, 9)
      expect(turned.projection).toBe('perspective')
    }
  })

  it('moves the camera clockwise seen from above: from the south to the west', () => {
    const quarter = orbitPose(pose, 90)
    expect(quarter.position[0]).toBeCloseTo(-500, 9)
    expect(quarter.position[2]).toBeCloseTo(0, 9)
  })

  it('turns about the target, not the origin', () => {
    const off: CameraPose = { ...pose, position: [100, 300, 500], target: [100, 0, 100] }
    const half = orbitPose(off, 180)
    expect(half.position[0]).toBeCloseTo(100, 9)
    expect(half.position[2]).toBeCloseTo(-300, 9)
  })

  it('comes back after a full turn and leaves a camera looking straight down where it is', () => {
    const full = orbitPose(pose, 360)
    expect(full.position[0]).toBeCloseTo(0, 9)
    expect(full.position[2]).toBeCloseTo(500, 9)
    const above: CameraPose = { ...pose, position: [0, 900, 0], target: [0, 0, 0] }
    expect(orbitPose(above, 123).position).toEqual([0, 900, 0])
  })

  it('does not share arrays with the pose it was given', () => {
    const turned = orbitPose(pose, 10)
    expect(turned.target).not.toBe(pose.target)
    expect(turned.position).not.toBe(pose.position)
  })
})

describe('orbitPoseAbout', () => {
  // A view whose focus has slid along the line of sight, far from the middle of the diagram (at the origin).
  const pose: CameraPose = { position: [-1500, 1800, 2100], target: [418, 720, 832], projection: 'perspective', zoom: 1 }
  const middle = { x: 0, z: 0 }

  it('is the pose itself before the turn begins, so the clip opens on the stage’s view', () => {
    const start = orbitPoseAbout(pose, middle, 0)
    expect(start.position).toEqual(pose.position)
    expect(start.target).toEqual(pose.target)
  })

  it('takes the camera and the point it looks at round the axis together', () => {
    for (const degrees of [30, 90, 180, 275, -60]) {
      const turned = orbitPoseAbout(pose, middle, degrees)
      // Each keeps its height and its distance from the axis...
      expect(turned.position[1]).toBe(1800)
      expect(turned.target[1]).toBe(720)
      expect(Math.hypot(turned.position[0], turned.position[2])).toBeCloseTo(Math.hypot(-1500, 2100), 6)
      expect(Math.hypot(turned.target[0], turned.target[2])).toBeCloseTo(Math.hypot(418, 832), 6)
      // ...and the view its length and its tilt: the camera sees the axis from the same place all the way round.
      const before = [pose.target[0] - pose.position[0], pose.target[2] - pose.position[2]]
      const after = [turned.target[0] - turned.position[0], turned.target[2] - turned.position[2]]
      expect(Math.hypot(after[0], after[1])).toBeCloseTo(Math.hypot(before[0], before[1]), 6)
      const toAxisBefore = (-pose.position[0] * before[0] - pose.position[2] * before[1]) / Math.hypot(before[0], before[1])
      const toAxisAfter = (-turned.position[0] * after[0] - turned.position[2] * after[1]) / Math.hypot(after[0], after[1])
      expect(toAxisAfter).toBeCloseTo(toAxisBefore, 6)
    }
  })

  it('goes the same way round as a turn about the target, and is that turn when the axis is through the target', () => {
    const plain: CameraPose = { position: [0, 300, 500], target: [0, 40, 0], projection: 'perspective', zoom: 1 }
    expect(orbitPoseAbout(plain, { x: 0, z: 0 }, 90)).toEqual(orbitPose(plain, 90))
    const quarter = orbitPoseAbout(plain, { x: 0, z: 0 }, 90)
    expect(quarter.position[0]).toBeCloseTo(-500, 9)
    expect(quarter.position[2]).toBeCloseTo(0, 9)
  })

  it('comes back after a full turn', () => {
    const full = orbitPoseAbout(pose, middle, 360)
    full.position.forEach((value, axis) => expect(value).toBeCloseTo(pose.position[axis], 6))
    full.target.forEach((value, axis) => expect(value).toBeCloseTo(pose.target[axis], 6))
  })
})

describe('turnHeadings', () => {
  it('covers the turn from its start to its end in small steps', () => {
    expect(turnHeadings(90)).toEqual(Array.from({ length: 19 }, (_, i) => i * 5))
    expect(turnHeadings(-90).at(-1)).toBe(-90)
    expect(turnHeadings(360)).toHaveLength(73)
    expect(turnHeadings(7)).toEqual([0, 3.5, 7])
  })

  it('goes round once at most, and nowhere for a camera that stays', () => {
    expect(turnHeadings(1080).at(-1)).toBe(360)
    expect(turnHeadings(-720)[0]).toBe(0)
    expect(turnHeadings(-720).at(-1)).toBe(-360)
    expect(turnHeadings(0)).toEqual([0])
    expect(turnHeadings(Number.NaN)).toEqual([0])
  })
})

describe('spreadAt', () => {
  it('starts flat, is fully open from 40% of the clip on, and never overshoots', () => {
    expect(spreadAt(0, 100, 240)).toBe(0)
    expect(spreadAt(40, 100, 240)).toBe(240)
    expect(spreadAt(99, 100, 240)).toBe(240)
    let previous = -1
    for (let i = 0; i < 100; i++) {
      const value = spreadAt(i, 100, 240)
      expect(value).toBeGreaterThanOrEqual(previous)
      expect(value).toBeLessThanOrEqual(240)
      previous = value
    }
  })

  it('copes with a clip of a single frame', () => {
    expect(spreadAt(0, 1, 240)).toBe(0)
  })
})

/* ------------------------------------------------------------------ diving through the layers */

/** The first-run diagram: three visible layers (People above Workflow above Agents), 300 apart. */
function stack(): ArchDocument {
  return structuredClone(loadSample('workflow-3d') as ArchDocument)
}

/** The stage's 3D lens (35°) over a stage one and a half times as wide as it is high. */
const LENS: DiveOptics = { tanHalfFov: Math.tan((35 * Math.PI) / 360), aspect: 1.5 }

/** What the stage's dive sees of a camera placed by `divePose`: its height, how steeply it looks down, its lens. */
function diveCamera(pose: CameraPose, optics: DiveOptics = LENS) {
  const [x, y, z] = pose.position.map((value, axis) => pose.target[axis] - value)
  return { y: pose.position[1], forwardY: y / Math.hypot(x, y, z), ...optics }
}

describe('documentCanDive', () => {
  it('needs two visible layers with space between them', () => {
    const doc = stack()
    expect(documentCanDive(doc)).toBe(true)
    expect(documentCanDive({ ...doc, settings: { ...doc.settings, layerSpacing: 0 } })).toBe(false)
    doc.layers[0].visible = false
    expect(documentCanDive(doc)).toBe(true)
    doc.layers[1].visible = false
    expect(documentCanDive(doc)).toBe(false)
    expect(documentCanDive(loadSample('tiny') as ArchDocument)).toBe(loadSample('tiny')!.layers.length >= 2)
  })
})

describe('diveStops', () => {
  it('has a stop for each visible layer under the top one, each lower than the last', () => {
    const doc = stack()
    const stops = diveStops(doc, { x: 120, z: -40 }, LENS)
    const heights = [...doc.layers].reverse().slice(1).map((layer) => layerElevation(doc, layer.id))
    expect(stops.map((stop) => stop.target[1])).toEqual(heights)
    expect(heights).toEqual([...heights].sort((a, b) => b - a))
    // The camera itself only ever comes down, and closer.
    const eye = stops.map((stop) => divePose(stop, 35).position[1])
    expect(eye).toEqual([...eye].sort((a, b) => b - a))
    expect(stops[1].distance).toBeLessThan(stops[0].distance)
  })

  it('shows each layer solid with every layer above it a ghost, by the stage’s own rules', () => {
    for (const optics of [LENS, { ...LENS, aspect: 0.6 }, { ...LENS, aspect: 2.4 }]) {
      for (const spacing of [60, 240, 300, 900]) {
        const doc = stack()
        doc.settings.layerSpacing = spacing
        const top = [...doc.layers].reverse()
        diveStops(doc, { x: 0, z: 0 }, optics).forEach((stop, index) => {
          const presence = presenceTargets(doc, diveCamera(divePose(stop, 35), optics))
          const layer = index + 1
          expect(presence.get(top[layer].id)).toBeCloseTo(1, 6)
          for (const above of top.slice(0, layer)) expect(presence.get(above.id)).toBeCloseTo(0, 6)
          for (const below of top.slice(layer + 1)) expect(presence.get(below.id)).toBe(1)
        })
      }
    }
  })

  it('stays as far back as it can: any further and the layer above would no longer be a full ghost', () => {
    const doc = stack()
    const top = [...doc.layers].reverse()
    const [second] = diveStops(doc, { x: 0, z: 0 }, LENS)
    const further = { ...second, distance: second.distance * 1.05 }
    expect(presenceTargets(doc, diveCamera(divePose(further, 0))).get(top[0].id)).toBeGreaterThan(0.01)
    // From there most of the sheet is still in the picture, which is the point of fading by size.
    const sheet = sheetRect(doc)
    const seen = 2 * second.distance * LENS.tanHalfFov
    expect(seen).toBeGreaterThan(0.6 * Math.max((sheet.maxX - sheet.minX) / LENS.aspect, sheet.maxZ - sheet.minZ))
  })

  it('centres a frame that takes in the whole sheet, wherever the view was centred', () => {
    const doc = stack()
    // Far apart, the layer above is a ghost while the camera is still a long way off.
    doc.settings.layerSpacing = 2000
    const sheet = sheetRect(doc)
    const [second] = diveStops(doc, { x: sheet.maxX, z: sheet.minZ }, LENS)
    expect(second.target[0]).toBeCloseTo((sheet.minX + sheet.maxX) / 2, 9)
    expect(second.target[2]).toBeCloseTo((sheet.minZ + sheet.maxZ) / 2, 9)
  })

  /**
   * Three layers on a sheet so wide that every stop is a close-up of its middle: `a` on the top layer, `b` and
   * a farther shape on the middle one, `c` and a farther shape on the bottom one.
   */
  function tower() {
    const doc = createDocument('Tower')
    const bottom = doc.layers[0]
    const middle = createLayer('Middle', 1)
    const upper = createLayer('Upper', 2)
    doc.layers = [bottom, middle, upper]
    const add = (layerId: string, x: number, z: number, kind: 'box' | 'zone' = 'box') => {
      const node = createNode({ kind, layerId, x, z })
      doc.nodes[node.id] = node
      return node
    }
    for (const x of [-2000, 2000]) for (const z of [-2000, 2000]) add(upper.id, x, z)
    const a = add(upper.id, 100, 50)
    const b = add(middle.id, 160, 80)
    add(middle.id, -300, 0)
    const c = add(bottom.id, 220, 120)
    add(bottom.id, -280, 20)
    return { doc, bottom, middle, upper, a, b, c }
  }

  it('looks at a shape when it is close: the one nearest to the shape it left on the layer above', () => {
    const { doc, b, c } = tower()
    const stops = diveStops(doc, { x: 90, z: 40 }, LENS)
    expect([stops[0].target[0], stops[0].target[2]]).toEqual([b.position.x, b.position.z])
    expect([stops[1].target[0], stops[1].target[2]]).toEqual([c.position.x, c.position.z])
  })

  it('with each sheet around its own shapes, a stop on a narrow layer under a wide one takes in the whole sheet of that layer and is centred on it', () => {
    fitSheetsToOwnShapes(true)
    const { doc, middle, bottom } = tower()
    const stops = diveStops(doc, { x: 90, z: 40 }, LENS)
    for (const [index, layer] of [middle, bottom].entries()) {
      const sheet = layerSheet(doc, layer.id)
      expect(sheet.maxX - sheet.minX).toBeLessThan(1000)
      expect([stops[index].target[0], stops[index].target[2]]).toEqual([(sheet.minX + sheet.maxX) / 2, (sheet.minZ + sheet.maxZ) / 2])
    }
  })

  it('keeps the middle of the frame inside the sheet when the shape it follows is out at the edge', () => {
    const { doc } = tower()
    const sheet = sheetRect(doc)
    const [second] = diveStops(doc, { x: 2000, z: 2000 }, LENS)
    // Not the corner shape, which would leave most of the frame looking past the sheet…
    expect(second.target[0]).toBeLessThan(1000)
    expect(second.target[2]).toBeLessThan(1000)
    // …but as far that way as the frame can go and still be on the sheet.
    expect(second.target[0]).toBeGreaterThan((sheet.minX + sheet.maxX) / 2)
    expect(second.target[2]).toBeGreaterThan((sheet.minZ + sheet.maxZ) / 2)
  })

  it('goes straight down through a layer that has no shapes, and looks at a zone only when there is nothing else', () => {
    const { doc, middle, bottom, a, c } = tower()
    for (const node of Object.values(doc.nodes)) if (node.layerId === middle.id) delete doc.nodes[node.id]
    const stops = diveStops(doc, { x: 90, z: 40 }, LENS)
    expect(stops[0].target).toEqual([a.position.x, layerElevation(doc, middle.id), a.position.z])

    // A zone right under the stop above is not where the camera goes while the layer has anything else…
    const zone = createNode({ kind: 'zone', layerId: bottom.id, x: a.position.x, z: a.position.z })
    doc.nodes[zone.id] = zone
    const withZone = diveStops(doc, { x: 90, z: 40 }, LENS)[1]
    expect([withZone.target[0], withZone.target[2]]).toEqual([c.position.x, c.position.z])
    // …and is when it is all the layer has.
    for (const node of Object.values(doc.nodes)) if (node.layerId === bottom.id && node.id !== zone.id) delete doc.nodes[node.id]
    const onlyZone = diveStops(doc, { x: 90, z: 40 }, LENS)[1]
    expect([onlyZone.target[0], onlyZone.target[2]]).toEqual([a.position.x, a.position.z])
  })

  it('skips hidden layers and leaves the document’s own order alone', () => {
    const doc = stack()
    const order = doc.layers.map((layer) => layer.id)
    doc.layers[1].visible = false
    const stops = diveStops(doc, { x: 0, z: 0 }, LENS)
    expect(stops.map((stop) => stop.target[1])).toEqual([layerElevation(doc, order[0])])
    expect(doc.layers.map((layer) => layer.id)).toEqual(order)
    // The one layer above is two gaps up, and still the ghost the stop was placed for.
    expect(presenceTargets(doc, diveCamera(divePose(stops[0], 0))).get(order[2])).toBeCloseTo(0, 6)
  })

  it('has nothing to offer a single layer', () => {
    const doc = stack()
    doc.layers[0].visible = false
    doc.layers[1].visible = false
    expect(diveStops(doc, { x: 0, z: 0 }, LENS)).toEqual([])
    expect(fadeDistances(doc, LENS).size).toBe(0)
  })
})

describe('diveAxis', () => {
  it('dives where the view is centred, as long as that is over the diagram', () => {
    const doc = stack()
    const centre = diveAxis(doc, [Number.NaN, 0, Number.NaN])
    expect(diveAxis(doc, [centre.x + 30, 500, centre.z - 20])).toEqual({ x: centre.x + 30, z: centre.z - 20 })
  })

  it('stays over the diagram when the view is centred somewhere else, or nowhere', () => {
    const doc = stack()
    const far = diveAxis(doc, [1e7, 0, -1e7])
    const centre = diveAxis(doc, [])
    expect(far.x).toBeGreaterThan(centre.x)
    expect(far.z).toBeLessThan(centre.z)
    expect(Number.isFinite(far.x + far.z + centre.x + centre.z)).toBe(true)
    expect(diveAxis(doc, [far.x, 0, far.z])).toEqual(far)
  })
})

describe('diveAt', () => {
  const stops: DiveStop[] = [
    { target: [0, 150, 0], distance: 2400 },
    { target: [40, 300, 20], distance: 480 },
    { target: [40, 0, 20], distance: 480 },
    { target: [40, -300, 20], distance: 480 },
  ]

  it('opens on the overview and ends exactly on the lowest layer', () => {
    expect(diveAt(0, 240, stops)).toEqual(stops[0])
    expect(diveAt(239, 240, stops)).toEqual(stops[3])
  })

  it('rests at both ends, so the first and last layers get their moment', () => {
    expect(diveAt(10, 240, stops)).toEqual(stops[0])
    expect(diveAt(220, 240, stops)).toEqual(stops[3])
    expect(diveAt(30, 240, stops)).not.toEqual(stops[0])
  })

  it('only ever goes down and closer, without a jump from one frame to the next', () => {
    let previous = diveAt(0, 240, stops)
    for (let i = 1; i < 240; i++) {
      const now = diveAt(i, 240, stops)
      const height = (stop: DiveStop) => stop.target[1] + stop.distance
      expect(height(now)).toBeLessThanOrEqual(height(previous) + 1e-9)
      expect(now.distance).toBeLessThanOrEqual(previous.distance + 1e-9)
      expect(height(previous) - height(now)).toBeLessThan(60)
      previous = now
    }
  })

  it('pauses on every layer on the way down', () => {
    // Somewhere in the clip the camera is (all but) standing on each stop.
    for (const stop of stops.slice(1)) {
      let nearest = Infinity
      for (let i = 0; i < 480; i++) {
        const now = diveAt(i, 480, stops)
        nearest = Math.min(nearest, Math.abs(now.target[1] - stop.target[1]) + Math.abs(now.distance - stop.distance))
      }
      expect(nearest).toBeLessThan(1)
    }
  })

  it('gives every leg of the way down the same share of the clip', () => {
    const arrival = (stop: DiveStop) => {
      for (let i = 0; i < 1000; i++) if (Math.abs(diveAt(i, 1000, stops).target[1] - stop.target[1]) < 0.5) return i
      return -1
    }
    const [top, middle, bottom] = stops.slice(1).map(arrival)
    expect(Math.abs(middle - top - (bottom - middle))).toBeLessThan(40)
    expect(Math.abs(middle - top - (top - 60))).toBeLessThan(60)
  })

  it('copes with a single stop, a single frame and frames outside the clip', () => {
    expect(diveAt(5, 10, [stops[1]])).toEqual(stops[1])
    expect(diveAt(0, 1, stops)).toEqual(stops[0])
    expect(diveAt(-4, 240, stops)).toEqual(stops[0])
    expect(diveAt(900, 240, stops)).toEqual(stops[3])
  })

  it('does not share arrays with the stops it was given', () => {
    expect(diveAt(0, 240, stops).target).not.toBe(stops[0].target)
    expect(diveAt(239, 240, stops).target).not.toBe(stops[3].target)
  })
})

describe('a dive with the stage revealing lower layers as the camera closes in', () => {
  /** Where the corners of the top layer's sheet land in the picture of a camera at a stop, in the frame's own −1..1. */
  function sheetInFrame(doc: ArchDocument, stop: DiveStop, heading: number, optics: DiveOptics) {
    const pose = divePose(stop, heading)
    const camera = new THREE.PerspectiveCamera((Math.atan(optics.tanHalfFov) * 360) / Math.PI, optics.aspect, 1, 1e6)
    camera.position.set(...pose.position)
    camera.lookAt(...pose.target)
    camera.updateMatrixWorld()
    const sheet = sheetRect(doc)
    const corners = [sheet.minX, sheet.maxX].flatMap((x) =>
      [sheet.minZ, sheet.maxZ].map((z) => new THREE.Vector3(x, stop.target[1], z).project(camera)),
    )
    return { x: Math.max(...corners.map((p) => Math.abs(p.x))), y: Math.max(...corners.map((p) => Math.abs(p.y))) }
  }

  it('opens on the top layer alone: its whole sheet in the frame, as large as the margin allows', () => {
    let tight = 0
    for (const optics of [LENS, { ...LENS, aspect: 16 / 9 }, { ...LENS, aspect: 0.6 }]) {
      for (const heading of [0, 35, 90, -140]) {
        const doc = stack()
        const stop = diveOverview(doc, heading, optics) as DiveStop
        const top = [...doc.layers].reverse()[0]
        const sheet = sheetRect(doc)
        expect(stop.target).toEqual([(sheet.minX + sheet.maxX) / 2, layerElevation(doc, top.id), (sheet.minZ + sheet.maxZ) / 2])
        const reach = Math.max(...Object.values(sheetInFrame(doc, stop, heading, optics)))
        expect(reach).toBeLessThanOrEqual(0.84 + 1e-6)
        // Either the sheet reaches the margin, or the camera is as near as it can be before the layer would fade.
        const fadeStart = fadeDistances(doc, optics).get(top.id)?.start ?? 0
        if (Math.abs(reach - 0.84) < 1e-3) tight++
        else expect(stop.distance).toBeCloseTo(fadeStart, 6)
        expect(stop.distance).toBeGreaterThanOrEqual(fadeStart)
      }
    }
    expect(tight).toBeGreaterThanOrEqual(6)
  })

  it('opens with the top layer solid and nothing below it in sight, by the stage’s own rules', () => {
    for (const heading of [0, 35]) {
      const doc = stack()
      const order = [...doc.layers].reverse().map((layer) => layer.id)
      const camera = diveCamera(divePose(diveOverview(doc, heading, LENS) as DiveStop, heading))
      expect(presenceTargets(doc, camera).get(order[0])).toBe(1)
      const shown = revealTargets(doc, camera)
      expect(shown.get(order[0])).toBe(1)
      expect(shown.get(order[1])).toBe(0)
      expect(shown.get(order[2])).toBe(0)
    }
  })

  it('then shows one layer at each stop: the ones above as ghosts, the ones below not yet revealed', () => {
    const doc = stack()
    const order = [...doc.layers].reverse().map((layer) => layer.id)
    diveStops(doc, { x: 0, z: 0 }, LENS).forEach((stop, index) => {
      const camera = diveCamera(divePose(stop, 35))
      const shown = revealTargets(doc, camera)
      const solid = presenceTargets(doc, camera)
      // the layer the stop is for has fully arrived and is fully there
      expect(shown.get(order[index + 1])).toBeCloseTo(1, 6)
      expect(solid.get(order[index + 1])).toBeCloseTo(1, 6)
      // everything further down is still out of sight
      for (const below of order.slice(index + 2)) expect(shown.get(below)).toBeCloseTo(0, 6)
    })
  })

  it('has nowhere to open without a visible layer', () => {
    const doc = stack()
    for (const layer of doc.layers) layer.visible = false
    expect(diveOverview(doc, 0, LENS)).toBeNull()
  })
})

describe('divePose', () => {
  const stop: DiveStop = { target: [100, 300, -50], distance: 500 }

  it('looks at the stop from the given distance, steeply down, through the lens', () => {
    const pose = divePose(stop, 0)
    expect(pose.target).toEqual([100, 300, -50])
    expect(pose.projection).toBe('perspective')
    expect(Math.hypot(...pose.position.map((value, axis) => value - pose.target[axis]))).toBeCloseTo(500, 9)
    expect(diveCamera(pose).forwardY).toBeCloseTo(-Math.cos((DIVE_TILT * Math.PI) / 180), 9)
    // Heading 0: the camera stands to the south (+Z) of what it looks at.
    expect(pose.position[0]).toBeCloseTo(100, 9)
    expect(pose.position[2]).toBeGreaterThan(-50)
  })

  it('keeps the heading it is given, which is the one read from the view', () => {
    for (const heading of [35, 90, -120, 179]) expect(poseHeading(divePose(stop, heading))).toBeCloseTo(heading, 9)
    // East of the target is a heading of 90.
    expect(divePose(stop, 90).position[0]).toBeGreaterThan(100)
  })

  it('reads no heading from a camera that looks straight down', () => {
    expect(poseHeading({ position: [0, 900, 0], target: [0, 0, 0], projection: 'perspective', zoom: 1 })).toBe(0)
    expect(poseHeading(divePose(stop, 60, 0))).toBe(0)
  })
})

describe('gifDelay', () => {
  it('adds up to the length of the clip although no single delay can be exact', () => {
    for (const fps of [10, 12, 15, 20, 24, 25, 30, 50]) {
      const frames = fps * 8
      let total = 0
      for (let i = 0; i < frames; i++) total += gifDelay(i, fps)
      expect(total).toBe(800)
    }
  })

  it('never goes below the two hundredths players honour', () => {
    for (let i = 0; i < 100; i++) expect(gifDelay(i, 50)).toBe(2)
  })
})

/* ------------------------------------------------------------------ GIF writer */

async function gifenc(): Promise<Gifenc> {
  // @ts-expect-error gifenc ships no type declarations
  const loaded = (await import('gifenc')) as Partial<Gifenc> & { default?: Gifenc }
  return typeof loaded.GIFEncoder === 'function' ? (loaded as Gifenc) : (loaded.default as Gifenc)
}

interface GifFrame {
  delay: number
  transparent: boolean
  dispose: number
  bytes: number
}

/** Walks a GIF's blocks. Enough of a decoder to check structure, not pixels. */
function readGif(bytes: Uint8Array): { width: number; height: number; colors: number; loops: boolean; frames: GifFrame[]; ended: boolean } {
  const text = String.fromCharCode(...bytes.subarray(0, 6))
  if (text !== 'GIF89a') throw new Error(`not a GIF: ${text}`)
  const width = bytes[6] | (bytes[7] << 8)
  const height = bytes[8] | (bytes[9] << 8)
  const colors = bytes[10] & 0x80 ? 1 << ((bytes[10] & 7) + 1) : 0
  let at = 13 + colors * 3
  const frames: GifFrame[] = []
  let loops = false
  let pending = { delay: 0, transparent: false, dispose: 0 }
  const skipSubBlocks = () => {
    while (bytes[at] !== 0) at += bytes[at] + 1
    at++
  }
  let ended = false
  while (at < bytes.length) {
    const block = bytes[at++]
    if (block === 0x3b) {
      ended = true
      break
    }
    if (block === 0x21) {
      const label = bytes[at++]
      if (label === 0xf9) {
        const packed = bytes[at + 1]
        pending = { delay: bytes[at + 2] | (bytes[at + 3] << 8), transparent: (packed & 1) === 1, dispose: (packed >> 2) & 7 }
      }
      if (label === 0xff) loops = true
      skipSubBlocks()
    } else if (block === 0x2c) {
      const start = at
      const packed = bytes[at + 8]
      at += 9
      if (packed & 0x80) at += 3 * (1 << ((packed & 7) + 1))
      at++ // LZW minimum code size
      skipSubBlocks()
      frames.push({ ...pending, bytes: at - start })
    } else {
      throw new Error(`unexpected block 0x${block.toString(16)} at ${at - 1}`)
    }
  }
  return { width, height, colors, loops, frames, ended }
}

function solidFrame(width: number, height: number, color: [number, number, number, number]): Uint8Array {
  const rgba = new Uint8Array(width * height * 4)
  for (let i = 0; i < width * height; i++) rgba.set(color, i * 4)
  return rgba
}

describe('createGifWriter', () => {
  const palette = [
    [15, 36, 64],
    [255, 255, 255],
    [255, 107, 99],
  ]

  it('writes a looping GIF with one palette and one image per frame', async () => {
    const writer = createGifWriter(await gifenc(), 32, 20, palette)
    writer.addFrame(solidFrame(32, 20, [15, 36, 64, 255]), 7)
    writer.addFrame(solidFrame(32, 20, [255, 255, 255, 255]), 6)
    writer.addFrame(solidFrame(32, 20, [255, 107, 99, 255]), 7)
    const gif = readGif(writer.finish())
    expect([gif.width, gif.height]).toEqual([32, 20])
    expect(gif.colors).toBe(256)
    expect(gif.loops).toBe(true)
    expect(gif.ended).toBe(true)
    expect(gif.frames.map((f) => f.delay)).toEqual([7, 6, 7])
  })

  it('keeps unchanged pixels from the previous frame, so a still picture costs almost nothing', async () => {
    const api = await gifenc()
    // Noise that LZW cannot squeeze, so the first frame is large and the saving on the others is plain to see.
    const noise = new Uint8Array(64 * 64 * 4)
    let seed = 12345
    for (let i = 0; i < 64 * 64; i++) {
      seed = (Math.imul(seed, 1103515245) + 12345) >>> 0
      noise.set([...palette[(seed >>> 16) % 3], 255], i * 4)
    }
    const writer = createGifWriter(api, 64, 64, palette)
    writer.addFrame(noise, 7)
    writer.addFrame(noise, 7)
    const changed = noise.slice()
    changed.set([255, 255, 255, 255], 0)
    writer.addFrame(changed, 7)
    const gif = readGif(writer.finish())
    expect(gif.frames).toHaveLength(3)
    expect(gif.frames[0].transparent).toBe(false)
    expect(gif.frames[1].transparent).toBe(true)
    expect(gif.frames.every((f) => f.dispose === 1)).toBe(true)
    expect(gif.frames[1].bytes).toBeLessThan(gif.frames[0].bytes / 4)
    expect(gif.frames[2].bytes).toBeLessThan(gif.frames[0].bytes / 4)
  })

  it('clears between frames instead when the background is transparent', async () => {
    const writer = createGifWriter(await gifenc(), 16, 16, palette, { transparent: true })
    const frame = solidFrame(16, 16, [255, 107, 99, 255])
    frame.set([0, 0, 0, 0], 0)
    writer.addFrame(frame, 7)
    writer.addFrame(frame, 7)
    const gif = readGif(writer.finish())
    expect(gif.frames.every((f) => f.transparent && f.dispose === 2)).toBe(true)
    // No frame differencing here: both frames carry the whole picture.
    expect(gif.frames[1].bytes).toBe(gif.frames[0].bytes)
  })

  it('draws what is partly see-through on the page colour, and leaves out only what is all but clear', async () => {
    // A stand-in for the encoder that keeps the indexed frames it is given.
    const written: Uint8Array[] = []
    const fake: Gifenc = {
      GIFEncoder: () => ({
        writeFrame: (index) => void written.push(index.slice()),
        finish: () => undefined,
        bytes: () => new Uint8Array(0),
      }),
      quantize: () => [],
    }
    const colours = [
      [255, 255, 255],
      [22, 24, 29],
      [230, 232, 236],
    ]
    const writer = createGifWriter(fake, 4, 1, colours, { transparent: true, matte: [255, 255, 255] })
    const frame = new Uint8Array(16)
    frame.set([22, 24, 29, 255], 0) // solid ink
    frame.set([22, 24, 29, 26], 4) // a sheet: a tint of a tenth
    frame.set([22, 24, 29, 8], 8) // all but clear
    frame.set([0, 0, 0, 0], 12) // clear
    writer.addFrame(frame, 7)
    // Ink; the tint as it looks on white (the lightest grey, not the ink and not nothing); clear; clear.
    expect(Array.from(written[0])).toEqual([1, 2, 255, 255])

    // Without a page colour a pixel under half is left out, as before.
    written.length = 0
    const plain = createGifWriter(fake, 4, 1, colours, { transparent: true })
    plain.addFrame(frame, 7)
    expect(Array.from(written[0])).toEqual([1, 255, 255, 255])
  })

  it('gives the same bytes for the same frames', async () => {
    const api = await gifenc()
    const make = () => {
      const writer = createGifWriter(api, 24, 24, palette)
      writer.addFrame(solidFrame(24, 24, [200, 30, 30, 255]), 7)
      writer.addFrame(solidFrame(24, 24, [10, 30, 60, 255]), 6)
      return writer.finish()
    }
    expect(Array.from(make())).toEqual(Array.from(make()))
  })

  it('refuses a frame that is too small for the picture', async () => {
    const writer = createGifWriter(await gifenc(), 10, 10, palette)
    expect(() => writer.addFrame(new Uint8Array(40), 7)).toThrow(/smaller/)
  })
})

describe('documentHasFlow', () => {
  it('is true for a diagram whose connectors carry data from a source', () => {
    expect(documentHasFlow(loadSample('tiny') as ArchDocument)).toBe(true)
  })

  it('is true all the same when a shape on the way has a loop, and for a drawing whose only connector is a loop: its way round is worked out like any other', () => {
    const doc = structuredClone(loadSample('tiny') as ArchDocument)
    const [shape] = Object.keys(doc.nodes)
    doc.edges.round = { ...createEdge({ id: 'round', source: shape, target: shape }), logic: 'while' }
    expect(documentHasFlow(doc)).toBe(true)
    doc.edges = { round: doc.edges.round }
    expect(documentHasFlow(doc)).toBe(true)
  })

  it('is false without connectors, and when every layer is hidden', () => {
    const doc = structuredClone(loadSample('tiny') as ArchDocument)
    doc.edges = {}
    expect(documentHasFlow(doc)).toBe(false)
    const hidden = structuredClone(loadSample('tiny') as ArchDocument)
    for (const layer of hidden.layers) layer.visible = false
    expect(documentHasFlow(hidden)).toBe(false)
  })
})
