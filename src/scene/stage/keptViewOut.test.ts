// @vitest-environment jsdom
import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import type { CameraPose } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { ghostedLayerIds } from '../layerDive'
import { framingIsAutomatic, roomBesideOver } from './Rig'
import { afterResizeAlone, arrives, BESIDE, drawing, expectSamePlace, expectStandsAs, home, looks, mount, out, SMALLER, stageForEachCase, standing, text, TO_REST } from './testing/keptViewStage'
import type { Kit } from './testing/keptViewStage'

/**
 * A kept view while it is out and on its way home (`CameraApi.keepView`, `giveViewBack`, `forgetKeptView`), on a
 * real rig: the rig frames nothing by itself, a stage of another size, the person's takings, a capture, a stage
 * taken down, and the view forgotten. Keeping and home are keptView.test.ts. Each case is red without the line
 * of the rig it names.
 */

stageForEachCase()

describe('the rig frames nothing by itself while a view is kept, and what arrived is owed at home (rule 4)', () => {
  it('a shape that arrives while the view is out moves nothing, and is followed at home where the framing was the automatic one', async () => {
    const made = mount('2d')
    const was = standing(made)
    made.cam.keepView(() => {})
    out(made, 'all')
    const outAt = text(made.cam.getPose())
    arrives('late')
    looks(made)
    expect(text(made.cam.getPose())).toBe(outAt)
    await home(made)
    expect(JSON.parse(standing(made)).pose).toEqual(JSON.parse(was).pose)
    expect(framingIsAutomatic()).toBe(false)
    looks(made)
    expect(framingIsAutomatic()).toBe(true)
    expect(made.cam.getPose().zoom).toBeLessThan(JSON.parse(was).pose.zoom)
  })

  it('a framing that falls due while the view is out is not made there (`mayFrame`)', async () => {
    const made = mount('2d')
    const was = standing(made)
    made.cam.keepView(() => {})
    // Out by the least move beside a dialog, which leaves the framing automatic; then the dialog goes, and a framing is owed.
    made.cam.fit(['b'], { least: true, into: BESIDE })
    made.frames(TO_REST)
    roomBesideOver()
    expect(made.inside.owed).toBe(true)
    const outAt = text(made.cam.getPose())
    expect(outAt).not.toBe(text((JSON.parse(was) as { pose: CameraPose }).pose))
    looks(made)
    expect(text(made.cam.getPose())).toBe(outAt)
    await home(made)
    expect(standing(made)).toBe(was)
  })

  it('a framing that was owed when the view was kept is owed again at home, and made at the next look', async () => {
    const made = mount('2d')
    const framed = text(made.cam.getPose())
    made.cam.fit(['b'], { least: true, into: BESIDE })
    made.frames(TO_REST)
    expect(made.inside.madeRoom).toBe(true)
    made.cam.keepView(() => {})
    out(made, ['a'])
    // The dialog goes while the view is out: at home the room it made is remembered as it was kept.
    roomBesideOver()
    expect(made.inside.madeRoom).toBe(false)
    await home(made)
    expect(made.inside.madeRoom).toBe(true)
    roomBesideOver()
    expect(made.inside.owed).toBe(true)
    made.cam.keepView(() => {})
    out(made, ['a'])
    expect(made.inside.owed).toBe(false)
    await home(made)
    expect(made.inside.owed).toBe(true)
    looks(made)
    expect(text(made.cam.getPose())).toBe(framed)
  })

  it('a shape that arrives while the way home is in the air is owed too', async () => {
    const made = mount('2d')
    made.cam.keepView(() => {})
    out(made)
    const landed = made.cam.giveViewBack()
    made.frames(2)
    const zoom = made.inside.motion.goal().scale
    arrives('late')
    made.frames(TO_REST)
    await landed
    expect(made.cam.getPose().zoom).toBe(zoom)
    looks(made)
    expect(made.cam.getPose().zoom).toBeLessThan(zoom)
  })

  it('a view the person placed follows nothing at home, as before it went out', async () => {
    const made = mount('2d')
    made.cam.panBy(90, 40, { animate: false })
    made.frames(TO_REST)
    const was = standing(made)
    made.cam.keepView(() => {})
    out(made)
    arrives('late')
    await home(made)
    looks(made)
    expect(standing(made)).toBe(was)
  })

  it('after home a shape that arrives is followed again, in Basic as in AI factory', async () => {
    for (const appMode of ['basic', 'factory'] as const) {
      const made = mount('2d', appMode)
      made.cam.keepView(() => {})
      out(made)
      await home(made)
      const zoom = made.cam.getPose().zoom
      arrives('after')
      made.frames(TO_REST)
      expect(made.cam.getPose().zoom, appMode).toBeLessThan(zoom)
      made.rig.dispose()
    }
  })
})

describe('on a stage of another size home is no place (rule 5)', () => {
  it('the automatic framing is made anew for the new stage, and stays automatic', async () => {
    const made = mount('2d')
    made.cam.keepView(() => {})
    out(made)
    made.resize(900, 720)
    const outAt = text(made.cam.getPose())
    await home(made)
    expect(framingIsAutomatic()).toBe(true)
    expect(text(made.cam.getPose())).not.toBe(outAt)
    const framed = text(made.cam.getPose())
    made.cam.fit('all', { animate: false })
    expect(text(made.cam.getPose())).toBe(framed)
  })

  it('a view the person placed stays where the camera is, and is theirs', async () => {
    const made = mount('2d')
    made.cam.panBy(90, 40, { animate: false })
    made.frames(TO_REST)
    made.cam.keepView(() => {})
    out(made)
    made.resize(900, 720)
    const outAt = text(made.cam.getPose())
    await home(made)
    expect(text(made.cam.getPose())).toBe(outAt)
    expect(framingIsAutomatic()).toBe(false)
  })

  it('a stage that takes another size while the view is out moves nothing there, also where the keeper went out by a fit of everything; at home the framing is the new stage’s', async () => {
    const alone = afterResizeAlone('2d')
    const made = mount('2d')
    made.cam.keepView(() => {})
    out(made, 'all')
    // A flat camera stands higher or lower over a stage of another height: what it shows is its target and zoom.
    const shows = (): string => JSON.stringify([made.cam.getPose().target, made.cam.getPose().zoom])
    const outAt = shows()
    made.resize(...SMALLER)
    made.frames(TO_REST)
    expect(shows()).toBe(outAt)
    await home(made)
    expect(standing(made)).toBe(alone)
  })

  for (const mode of ['2d', '3d'] as const) {
    it(`${mode}: a stage that takes another size while the way home is in the air: the automatic framing lands where that change of size alone leaves it, by one move`, async () => {
      const alone = afterResizeAlone(mode)
      const made = mount(mode)
      made.cam.keepView(() => {})
      out(made)
      const landed = made.cam.giveViewBack()
      made.frames(2)
      made.resize(...SMALLER)
      const goes = made.inside.motion.goal()
      made.frames(TO_REST)
      await landed
      made.frames(1)
      expectStandsAs(made, alone)
      expect(made.inside.motion.goal().scale).toBe(goes.scale)
      made.cam.fit('all', { animate: false })
      expectStandsAs(made, alone)
    })
  }

  it('with `animate: false` on a stage that took another size the camera is where it will stand when the call returns, also with a move in the air', async () => {
    const alone = afterResizeAlone('2d')
    const made = mount('2d')
    made.cam.keepView(() => {})
    out(made)
    const landed = made.cam.giveViewBack()
    made.frames(2)
    made.resize(...SMALLER)
    void made.cam.giveViewBack({ animate: false })
    expect(made.inside.motion.moving).toBe(false)
    expectStandsAs(made, alone)
    await landed
    made.frames(TO_REST)
    expectStandsAs(made, alone)
  })

  it('a stage that takes another size while the way home is in the air: a view the person placed lands where that change of size alone leaves it, and is theirs', async () => {
    const placed = (made: Kit): void => made.cam.panBy(90, 40, { animate: false })
    const alone = afterResizeAlone('3d', placed)
    const made = mount('3d')
    placed(made)
    made.frames(TO_REST)
    made.cam.keepView(() => {})
    out(made)
    const landed = made.cam.giveViewBack()
    made.frames(2)
    made.resize(...SMALLER)
    made.frames(TO_REST)
    await landed
    made.frames(1)
    expectStandsAs(made, alone)
    expect(framingIsAutomatic()).toBe(false)
  })
})

describe('the person takes the camera: the kept view is dropped and `taken` is told once (rule 6)', () => {
  const takings: Array<[string, (made: Kit) => void]> = [
    ['a notch of the wheel (`wheel`)', (made) => made.rig.wheel(0.2, 640, 360)],
    ['a drag (`dragStarted`)', (made) => made.rig.dragStarted('pan', 640, 360)],
    ['a zoom from a key or a button (`nudge`, by `zoomBy`)', (made) => made.cam.zoomBy(1.2)],
    ['a pan from the keys (`nudge`, by `panBy`)', (made) => made.cam.panBy(40, 0)],
    ['an orbit from the keys (`nudge`, by `orbitBy`)', (made) => made.cam.orbitBy(15, 0)],
    ['a preset view (`setView`)', (made) => made.cam.setView('front')],
    ['the view cube (`lookFrom`)', (made) => made.rig.lookFrom(new THREE.Vector3(1, 1, 1))],
    ['a change between the flat and the 3D view (`setMode`)', () => useUI.getState().setViewMode('2d')],
    ['a change of lens (`setProjection`)', () => useUI.getState().setProjection('orthographic')],
    ['a pose from anyone (`setPose`)', (made) => void made.cam.setPose({ position: [0, 900, 900], target: [0, 0, 0], projection: 'perspective', zoom: 1 })],
    ['another document (`documentReplaced`)', () => useDoc.getState().setDocument(drawing('another'))],
  ]

  it.each(takings)('%s while the view is out: told once, and nothing goes home after', async (_, take) => {
    const made = mount('3d')
    let told = 0
    made.cam.keepView(() => told++)
    out(made, ['c'])
    take(made)
    expect(told).toBe(1)
    made.frames(TO_REST)
    made.rig.dragEnded()
    const theirs = text(made.cam.getPose())
    await made.cam.giveViewBack()
    made.frames(TO_REST)
    expect(text(made.cam.getPose())).toBe(theirs)
    expect(told).toBe(1)
    // And the view is kept no longer: the rig frames by itself again, and the next `keepView` keeps this view.
    expect(made.cam.keepView(() => {})).toBe(true)
    out(made, ['d'])
    await home(made)
    made.frames(TO_REST)
    expectSamePlace(made.cam.getPose(), JSON.parse(theirs) as CameraPose)
  })

  it('another diagram of the document (`diagramChanged`) while the view is out: told once', async () => {
    const made = mount('2d')
    let told = 0
    made.cam.keepView(() => told++)
    out(made)
    useDoc.setState({ doc: { ...useDoc.getState().doc, openDiagramId: 'a' } })
    await Promise.resolve()
    expect(told).toBe(1)
  })

  it.each(takings)('%s while the way home is in the air: the camera is theirs, home’s promise resolves, and nobody is told', async (_, take) => {
    const made = mount('3d')
    const was = text(made.cam.getPose())
    let told = 0
    made.cam.keepView(() => told++)
    out(made, ['c'])
    const landed = made.cam.giveViewBack()
    made.frames(2)
    take(made)
    await landed
    made.frames(TO_REST)
    made.rig.dragEnded()
    expect(told).toBe(0)
    expect(text(made.cam.getPose())).not.toBe(was)
    expect(made.cam.keepView(() => {})).toBe(true)
  })

  it('a fit while the way home is in the air is the person’s (T6): the view ends at that fit, the framing and the read-out are what the fit alone leaves, a shape that arrives after is followed, and the next keepView keeps the new view', async () => {
    const made = mount('3d')
    // A view the person placed, looking at a point in the air: its read-out is not the camera's own scale.
    const placed: CameraPose = { position: [300, 2600, 2400], target: [300, 900, 0], projection: 'perspective', zoom: 1 }
    void made.cam.setPose(placed, { animate: false })
    made.frames(TO_REST)
    made.cam.fit('all', { animate: false })
    made.frames(TO_REST)
    const alone = { pose: made.cam.getPose(), zoom: made.cam.getZoomPercent() }
    void made.cam.setPose(placed, { animate: false })
    made.frames(TO_REST)
    expect(framingIsAutomatic()).toBe(false)

    let told = 0
    made.cam.keepView(() => told++)
    out(made, ['c'])
    const landed = made.cam.giveViewBack()
    made.cam.fit('all')
    await landed
    made.frames(TO_REST)
    expectSamePlace(made.cam.getPose(), alone.pose)
    expect(made.cam.getZoomPercent()).toBeCloseTo(alone.zoom, 9)
    expect(framingIsAutomatic()).toBe(true)
    expect(told).toBe(0)

    made.cam.keepView(() => {})
    out(made, ['c'])
    await home(made)
    made.frames(TO_REST)
    expectSamePlace(made.cam.getPose(), alone.pose)
    const distance = made.cam.getPose().position[1]
    arrives('after')
    made.frames(TO_REST)
    expect(made.cam.getPose().position[1]).toBeGreaterThan(distance)
  })

  it('a fit while the view is out is the keeper’s: nobody is told, and home is still there', async () => {
    const made = mount('2d')
    const was = standing(made)
    let told = 0
    made.cam.keepView(() => told++)
    out(made, ['a'])
    out(made, 'all')
    made.cam.fit(['b'], { least: true })
    made.frames(TO_REST)
    expect(told).toBe(0)
    await home(made)
    expect(standing(made)).toBe(was)
  })
})

describe('a capture that begins while a view is kept (rule 7)', () => {
  it('gives the view back at once first: the picture shows home, and so does the stage after', () => {
    const made = mount('2d', 'basic')
    const was = standing(made)
    made.cam.keepView(() => {})
    out(made)
    useUI.getState().setExporting(true)
    expect(text(made.cam.getPose())).toBe(text((JSON.parse(was) as { pose: CameraPose }).pose))
    useUI.getState().setExporting(false)
    made.frames(TO_REST)
    expect(standing(made)).toBe(was)
    // Kept no longer: a fit after the capture is the person's own and nothing brings the camera back.
    out(made)
    void made.cam.giveViewBack({ animate: false })
    expect(standing(made)).not.toBe(was)
  })
})

describe('a stage that is taken down while a view is kept', () => {
  it('takes the kept view with it: the next stage’s fade starts clean after a fit, as ever', () => {
    const made = mount('3d')
    made.cam.keepView(() => {})
    out(made, ['a'])
    made.rig.dispose()

    const next = mount('3d')
    for (let i = 0; i < 40 && ghostedLayerIds().length === 0; i++) {
      next.cam.zoomBy(1.5)
      next.frames(TO_REST)
    }
    expect(ghostedLayerIds()).toEqual(['top'])
    out(next, ['a'])
    expect(ghostedLayerIds()).toEqual([])
  })

  it('answers whoever waits for a way home that is in the air', async () => {
    const made = mount('2d')
    made.cam.keepView(() => {})
    out(made)
    const landed = made.cam.giveViewBack()
    made.frames(1)
    made.rig.dispose()
    await landed
  })
})

describe('forgetKeptView (rule 8)', () => {
  it('makes the view the camera has the person’s: nothing moves, nobody is told, and the memory is what the going’s fit left', async () => {
    const made = mount('2d')
    let told = 0
    made.cam.keepView(() => told++)
    out(made)
    const there = standing(made)
    made.cam.forgetKeptView()
    made.frames(TO_REST)
    expect(standing(made)).toBe(there)
    expect(framingIsAutomatic()).toBe(false)
    await made.cam.giveViewBack()
    made.frames(TO_REST)
    expect(standing(made)).toBe(there)
    expect(told).toBe(0)
  })

  it('answers whoever waits for a way home that is in the air, and lets the move go on to its end', async () => {
    const made = mount('2d')
    const was = standing(made)
    made.cam.keepView(() => {})
    out(made)
    const landed = made.cam.giveViewBack()
    made.frames(1)
    made.cam.forgetKeptView()
    await landed
    made.frames(TO_REST)
    expect(JSON.parse(standing(made)).pose).toEqual(JSON.parse(was).pose)
  })
})
