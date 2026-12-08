// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { useRun } from '../../factory/runStore'
import { createNode } from '../../model/defaults'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { ghostedLayerIds } from '../layerDive'
import { DURATION } from './constants'
import { framingsMade } from './framings'
import { framingIsAutomatic, framingOnItsWay } from './Rig'
import { BESIDE, drawing, expectSamePlace, FRAME, home, mount, out, stageForEachCase, standing, text, TO_REST } from './testing/keptViewStage'
import type { Kit } from './testing/keptViewStage'

/**
 * The view that is kept and given back (`CameraApi.keepView`, `giveViewBack`, `forgetKeptView`), on a real rig:
 * what is kept, when it may be, the going, and home. What the rig does while the view is out, the takings, the
 * capture and the stage of another size are keptViewOut.test.ts. Each case is red without the line of the rig
 * it names.
 */

stageForEachCase()

describe('keepView and giveViewBack: home is home (rules 1, 5 and 9)', () => {
  it('flat, from the view the stage opens with: the pose, the read-out and the automatic framing are what they were, as text', async () => {
    const made = mount('2d')
    const was = standing(made)
    expect(framingIsAutomatic()).toBe(true)
    expect(made.cam.keepView(() => {})).toBe(true)
    out(made)
    expect(standing(made)).not.toBe(was)
    await home(made)
    expect(standing(made)).toBe(was)
  })

  it('flat, from a view the person placed: home, and the framing stays theirs', async () => {
    const made = mount('2d')
    made.cam.panBy(140, -60, { animate: false })
    made.cam.zoomBy(1.7, { animate: false })
    made.frames(TO_REST)
    const was = standing(made)
    expect(framingIsAutomatic()).toBe(false)
    made.cam.keepView(() => {})
    out(made, 'all')
    expect(framingIsAutomatic()).toBe(true)
    await home(made)
    expect(standing(made)).toBe(was)
  })

  it('through the lens after an orbit past half a turn: every number of the pose within one part in 10^9, the read-out as text', async () => {
    const made = mount('3d')
    // A pose that looks at a point in the air: the focus slides down onto the drawing, and from then the read-out is not the camera's own scale.
    void made.cam.setPose({ position: [300, 2600, 2400], target: [300, 900, 0], projection: 'perspective', zoom: 1 }, { animate: false })
    made.frames(TO_REST)
    made.cam.orbitBy(200, 10, { animate: false })
    made.frames(TO_REST)
    const was = made.cam.getPose()
    const zoom = String(made.cam.getZoomPercent())
    expect(Math.abs(made.cam.getZoomPercent() / (made.inside.camera.scale * 100) - 1)).toBeGreaterThan(0.01)
    made.cam.keepView(() => {})
    out(made, ['c'])
    await home(made)
    made.frames(TO_REST)
    expectSamePlace(made.cam.getPose(), was)
    expect(String(made.cam.getZoomPercent())).toBe(zoom)
    expect(framingIsAutomatic()).toBe(false)
  })

  it('in 3D without the lens after an orbit past half a turn: the same', async () => {
    const made = mount('3d')
    useUI.getState().setProjection('orthographic')
    made.frames(TO_REST)
    made.cam.orbitBy(-230, 5, { animate: false })
    made.frames(TO_REST)
    const was = made.cam.getPose()
    made.cam.keepView(() => {})
    out(made, ['d'])
    await home(made)
    made.frames(TO_REST)
    expectSamePlace(made.cam.getPose(), was)
  })

  it('keeps the goal of a least move that is still in the air, not the place the camera passes', async () => {
    const made = mount('2d')
    made.cam.zoomBy(3, { animate: false })
    made.frames(TO_REST)
    made.cam.fit(['b'], { least: true })
    made.frames(1)
    expect(made.inside.motion.moving).toBe(true)
    const goal = made.inside.motion.goal()
    const passing = text(made.cam.getPose())
    expect(made.cam.keepView(() => {})).toBe(true)
    out(made)
    await home(made)
    const landed = made.inside.motion.goal()
    expect(landed.target.distanceTo(goal.target) * goal.scale).toBeLessThan(1e-6)
    expect(landed.scale).toBe(goal.scale)
    expect(text(made.cam.getPose())).not.toBe(passing)
  })

  it('goes home by the fit’s own time, as a framing that is on its way until it lands and is no move of the person’s', async () => {
    const made = mount('2d')
    made.cam.keepView(() => {})
    out(made)
    const framings = framingsMade()
    const landed = made.cam.giveViewBack()
    expect(framingsMade()).toBe(framings + 1)
    expect(framingOnItsWay()).toBe(true)
    // The first frame counts a sixtieth of a second and every later one a tenth: 0.45 s is over in the sixth.
    const framesOfAFit = 1 + Math.ceil((DURATION.fit - 1 / 60) / FRAME)
    made.frames(framesOfAFit - 1)
    expect(framingOnItsWay()).toBe(true)
    made.frames(1)
    expect(framingOnItsWay()).toBe(false)
    await landed
  })

  it('is home when the call returns with `animate: false`, also while an earlier way home is in the air', async () => {
    const made = mount('2d')
    const was = standing(made)
    made.cam.keepView(() => {})
    out(made)
    const eased = made.cam.giveViewBack()
    made.frames(2)
    expect(standing(made)).not.toBe(was)
    const atOnce = made.cam.giveViewBack({ animate: false })
    expect(standing(made)).toBe(was)
    expect(framingOnItsWay()).toBe(false)
    await Promise.all([eased, atOnce])
  })

  it('is home to the last digit from far off, at once and by the fit’s move, from each of 150 views a person placed', async () => {
    const made = mount('2d')
    for (let i = 1; i <= 150; i++) {
      made.cam.panBy(137.3 * Math.sin(i), -61.7 * Math.cos(i * 1.3), { animate: false })
      made.cam.zoomBy(1 + 0.37 * Math.sin(i * 0.7), { animate: false })
      made.frames(2)
      const was = standing(made)
      expect(made.cam.keepView(() => {}), `view ${i}`).toBe(true)
      out(made, [i % 2 ? 'a' : 'b'])
      if (i % 3) void made.cam.giveViewBack({ animate: false })
      else await home(made)
      expect(standing(made), `view ${i}`).toBe(was)
      made.frames(2)
    }
  })

  it('answers the same way home to a second call while it is in the air, and nothing where no view is kept', async () => {
    const made = mount('2d')
    const was = standing(made)
    await made.cam.giveViewBack()
    expect(standing(made)).toBe(was)
    made.cam.keepView(() => {})
    out(made)
    const first = made.cam.giveViewBack()
    made.frames(3)
    expect(made.cam.giveViewBack()).toBe(first)
    // The way in the air goes on and is not begun anew: it lands in the fit's six frames, counted from the first call.
    made.frames(3)
    expect(framingOnItsWay()).toBe(false)
    await first
    expect(standing(made)).toBe(was)
  })

  it('keeps again from the controls’ next frame after a landing: in the turn of a move made at once they have not come to rest', () => {
    const made = mount('2d')
    made.cam.keepView(() => {})
    out(made)
    void made.cam.giveViewBack({ animate: false })
    expect(made.cam.keepView(() => {})).toBe(false)
    made.frames(1)
    expect(made.cam.keepView(() => {})).toBe(true)
  })

  it('draws no frame for a way of no length: a view that never went out is home at once', async () => {
    const made = mount('2d')
    made.cam.keepView(() => {})
    void made.cam.giveViewBack()
    expect(framingOnItsWay()).toBe(false)
    expect(made.inside.motion.moving).toBe(false)
  })
})

describe('keepView keeps once (rule 1)', () => {
  it('keeps nothing new at a second call: home stays the first view, and the newer `taken` stands for the older', async () => {
    const made = mount('2d')
    const was = standing(made)
    let older = 0
    let newer = 0
    made.cam.keepView(() => older++)
    out(made, ['a'])
    expect(made.cam.keepView(() => newer++)).toBe(true)
    out(made, ['b'])
    made.cam.zoomBy(1.2, { animate: false })
    expect([older, newer]).toEqual([0, 1])
    made.cam.keepView(() => {})
    out(made, ['a'])
    await home(made)
    expect(standing(made)).not.toBe(was)
  })

  it('from tile to tile there is no way home in between: keep, fit, keep, fit, give back is the first view', async () => {
    const made = mount('2d')
    const was = standing(made)
    made.cam.keepView(() => {})
    out(made, ['a'])
    made.cam.keepView(() => {})
    out(made, ['b'])
    await home(made)
    expect(standing(made)).toBe(was)
  })

  it('kept again while the way home is in the air: that way’s promise resolves, a fit is the keeper’s once more, and home is still the first view', async () => {
    const made = mount('2d')
    const was = standing(made)
    made.cam.keepView(() => {})
    out(made, ['a'])
    const first = made.cam.giveViewBack()
    made.frames(2)
    expect(made.cam.keepView(() => {})).toBe(true)
    await first
    out(made, ['b'])
    expect(standing(made)).not.toBe(was)
    await home(made)
    expect(standing(made)).toBe(was)
  })
})

describe('keepView refuses (rule 2)', () => {
  const refused = (made: Kit): void => {
    const was = standing(made)
    expect(made.cam.keepView(() => {})).toBe(false)
    // Nothing is kept: a fit is the person's own, and nothing brings the camera back from it.
    out(made)
    void made.cam.giveViewBack({ animate: false })
    expect(standing(made)).not.toBe(was)
  }

  it('within the glide of one notch of the wheel, and keeps once the glide is over', () => {
    const made = mount('2d')
    made.rig.wheel(0.2, 640, 360)
    expect(made.cam.keepView(() => {})).toBe(false)
    made.frames(1)
    expect(made.cam.keepView(() => {})).toBe(false)
    made.frames(60)
    expect(made.cam.keepView(() => {})).toBe(true)
  })

  it('while the playback holds the camera on the step in hand, and while it follows a piece of work', () => {
    const made = mount('2d')
    useRun.setState({ cameraHeld: true })
    expect(made.cam.keepView(() => {})).toBe(false)
    useRun.setState({ cameraHeld: true, playing: true })
    refused(made)
  })

  it('while a capture renders', () => {
    const made = mount('2d')
    useUI.getState().setExporting(true)
    expect(made.cam.keepView(() => {})).toBe(false)
    useUI.getState().setExporting(false)
  })

  it('while a diagram is on its way onto the stage', () => {
    const made = mount('2d')
    useUI.getState().setDiagramTransition('entering')
    refused(made)
  })

  it('while a drag is in hand', () => {
    const made = mount('2d')
    made.rig.dragStarted('pan', 640, 360)
    expect(made.cam.keepView(() => {})).toBe(false)
    made.rig.dragEnded()
    expect(made.cam.keepView(() => {})).toBe(true)
  })
})

describe('while a view is kept a fit is the keeper’s going (rule 3)', () => {
  it('puts back at home what the fit wrote into the rig’s memory: the automatic framing, what it was made for, a hand at work and the place a line comes back to', async () => {
    const made = mount('2d')
    // A hand at work on a line begun on an empty stage: the rig remembers where it left the camera.
    useDoc.getState().setDocument({ ...drawing('begun'), nodes: {} })
    made.frames(TO_REST)
    const doc = useDoc.getState().doc
    useDoc.setState({ doc: { ...doc, nodes: { first: createNode({ id: 'first', layerId: 'base', x: 0, z: 0 }), second: createNode({ id: 'second', layerId: 'base', x: 300, z: 0 }) } } })
    made.frames(TO_REST)
    const { inside } = made
    const memory = () => ({ autoFit: inside.autoFit, owed: inside.owed, framedInto: inside.framedInto, askedOnGround: inside.askedOnGround, built: inside.built, atWork: inside.atWork })
    const was = memory()
    expect(was.atWork).toBe(true)
    expect(was.built).not.toBeNull()
    made.cam.keepView(() => {})
    out(made, 'all')
    expect(inside.built).toBeNull()
    expect(inside.atWork).toBe(false)
    expect(inside.askedOnGround).not.toBe(was.askedOnGround)
    made.cam.fit(['first'], { into: BESIDE })
    made.frames(TO_REST)
    expect(inside.autoFit).toBe(false)
    expect(inside.framedInto).toEqual(BESIDE)
    await home(made)
    expect(memory()).toEqual(was)
    expect(memory().built).toBe(was.built)
  })

  it('leaves the layers the person zoomed down through as ghosts, out and home', async () => {
    const made = mount('3d')
    for (let i = 0; i < 40 && ghostedLayerIds().length === 0; i++) {
      made.cam.zoomBy(1.5)
      made.frames(TO_REST)
    }
    const ghosts = ghostedLayerIds()
    expect(ghosts).toEqual(['top'])
    made.cam.keepView(() => {})
    out(made, ['a'])
    expect(ghostedLayerIds()).toEqual(ghosts)
    await home(made)
    made.frames(TO_REST)
    expect(ghostedLayerIds()).toEqual(ghosts)
    expect(useUI.getState().ghostLayerIds).toEqual(ghosts)
  })

  it('puts the fade back as the person left it where something brought a layer back while the view was out', async () => {
    const made = mount('3d')
    for (let i = 0; i < 40 && ghostedLayerIds().length === 0; i++) {
      made.cam.zoomBy(1.5)
      made.frames(TO_REST)
    }
    expect(ghostedLayerIds()).toEqual(['top'])
    made.cam.keepView(() => {})
    out(made, ['a'])
    // Another hand picks a shape of the ghost layer and lets it go: a layer that is worked on comes back for good.
    useUI.setState({ selection: { nodeIds: ['c'], edgeIds: [] } })
    made.frames(TO_REST * 4)
    useUI.setState({ selection: { nodeIds: [], edgeIds: [] } })
    made.frames(TO_REST)
    expect(ghostedLayerIds()).toEqual([])
    await home(made)
    made.frames(TO_REST)
    expect(ghostedLayerIds()).toEqual(['top'])
  })

  it('the person’s own fit, with no view kept, makes every layer solid again, as ever', () => {
    const made = mount('3d')
    for (let i = 0; i < 40 && ghostedLayerIds().length === 0; i++) {
      made.cam.zoomBy(1.5)
      made.frames(TO_REST)
    }
    expect(ghostedLayerIds()).toEqual(['top'])
    out(made, ['a'])
    expect(ghostedLayerIds()).toEqual([])
  })
})
