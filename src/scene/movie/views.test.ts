import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { nodeCenter } from '../../model/geometry'
import type { CameraPose } from '../../model/types'
import { aiSoftwareFactory } from '../../samples/softwareFactory'
import { FULL_TAN } from '../stage/constants'
import { poseToView, viewProjector } from '../stage/math'
import type { StagePart, Viewport } from '../stage/math'
import { framing, poseForFilm, poseOnStage } from './views'

const doc = aiSoftwareFactory()
const middles = Object.values(doc.nodes).map((node) => {
  const at = nodeCenter(doc, node)
  return new THREE.Vector3(at.x, at.y, at.z)
})

/** Where the shapes' middles land in a frame of a place, each as a share of the frame's width and height. */
function inFrame(pose: CameraPose, place: Viewport, frame: StagePart): number[] {
  const view = poseToView(pose, place.height)
  const project = viewProjector(view, place, pose.projection === 'perspective' ? FULL_TAN : null)
  return middles.flatMap((middle) => {
    const at = project(middle)
    return at ? [(at.x - frame.x) / frame.width, (at.y - frame.y) / frame.height] : []
  })
}

describe('the picture of a film', () => {
  it('is planned for one picture of its shape wherever it is drawn, and lies in the middle of the place, as large as fits', () => {
    expect(framing(undefined, { width: 1280, height: 620 })).toEqual({
      picture: { width: 1920, height: 1080 },
      place: { width: 1280, height: 620 },
      frame: { x: (1280 - (620 * 16) / 9) / 2, y: 0, width: (620 * 16) / 9, height: 620 },
    })
    expect(framing('16:9', { width: 1920, height: 1080 }).frame).toEqual({ x: 0, y: 0, width: 1920, height: 1080 })
    expect(framing('9:16', { width: 1280, height: 720 }).frame).toEqual({ x: (1280 - 405) / 2, y: 0, width: 405, height: 720 })
    expect(framing('1:1', { width: 600, height: 900 }).frame).toEqual({ x: 0, y: 150, width: 600, height: 600 })
    expect(framing('1:1', { width: 0, height: Number.NaN }).picture).toEqual({ width: 1080, height: 1080 })
  })

  it.each([
    ['through the lens', doc.views[0].pose],
    ['in parallel projection', { ...doc.views[0].pose, projection: 'orthographic', zoom: 0.35 } as CameraPose],
  ])('a pose taken on a stage of 1280 x 620 shows the same shapes at the same places of a picture of 1920 x 1080: %s', (_, taken) => {
    const stage = framing('16:9', { width: 1280, height: 620 })
    const capture = framing('16:9', { width: 1920, height: 1080 })
    const film = poseForFilm(taken, stage)
    const onStage = inFrame(taken, stage.place, stage.frame)
    const inFilm = inFrame(poseOnStage(film, capture), capture.place, capture.frame)
    expect(onStage).toHaveLength(middles.length * 2)
    inFilm.forEach((share, index) => expect(share).toBeCloseTo(onStage[index], 6))
    // And upright, where the frame is a strip in the middle of the stage: the same again.
    const strip = framing('9:16', { width: 1280, height: 620 })
    const upright = inFrame(poseOnStage(poseForFilm(taken, strip), framing('9:16', { width: 1080, height: 1920 })), { width: 1080, height: 1920 }, { x: 0, y: 0, width: 1080, height: 1920 })
    const inStrip = inFrame(taken, strip.place, strip.frame)
    upright.forEach((share, index) => expect(share).toBeCloseTo(inStrip[index], 6))
  })

  it('brings a pose of the film back onto the stage it was taken on as it was', () => {
    const stage = framing('16:9', { width: 932, height: 614 })
    const taken = doc.views[1].pose
    const back = poseOnStage(poseForFilm(taken, stage), stage)
    back.position.forEach((n, index) => expect(n).toBeCloseTo(taken.position[index], 6))
    back.target.forEach((n, index) => expect(n).toBeCloseTo(taken.target[index], 6))
    expect(back.projection).toBe(taken.projection)
  })

  it('leaves a pose as it is where the place is the film’s own picture', () => {
    const capture = framing('16:9', { width: 1920, height: 1080 })
    const pose = doc.views[2].pose
    poseOnStage(pose, capture).position.forEach((n, index) => expect(n).toBeCloseTo(pose.position[index], 6))
  })
})
