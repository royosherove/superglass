import { useFrame } from '@react-three/fiber'
import { useEffect, useRef } from 'react'
import { Mesh, Vector3 } from 'three'
import type { Camera, Group, Object3D, ShaderMaterial } from 'three'
import { stagePicture, stageScope } from '../../factory'
import { runStandsAtStop } from '../../factory/breakStop'
import type { ArchDocument, ID } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useRunDebug } from '../../store/runDebug'
import type { FlowStop, RunStop } from '../../store/runDebug'
import { withShapesOnStage } from '../../store/shapeOnStage'
import { useUI } from '../../store/uiStore'
import { flowAtStop } from '../../ui/breakpoints/flowAtStop'
import { invalidate } from '../bridge'
import { stageFrame } from '../factory/frame'
import { itemBoxes } from '../factory/itemPlaces'
import { createPlate } from '../factory/plate'
import type { Plate } from '../factory/plate'
import type { Box } from '../factory/plateLayout'
import { setTextBoxes, textBoxesOf } from '../factory/stageText'
import { signPlace } from '../factory/waitSource'
import { prefersReducedMotion } from '../stage/sheets/pulse'
import { useGraphicsEpoch } from '../stageSurface'
import { paintBreakMark, showGrown } from './breakPaint'
import { BEAT_GROWS, MARK_ORDER, markBox, markFoot, stopBeat } from './breakRules'
import { setBreakMarks } from './markAt'
import { signsDrawn } from './markRooms'
import { selectedNameBoxes } from './nameOf'

export { shapeIsDrawn } from './markRooms'

/**
 * The signs of the breakpoints on the stage, seen clearly hovering above their shapes while a run
 * plays: a red stop sign on a stem. A BREAKPOINT'S SIGN STANDS OVER ONE CORNER OF ITS SHAPE, THE
 * NORTH-WEST ONE, AND IT MOVES ONLY WHEN ITS SHAPE MOVES (it must not move as a person moves the
 * map around): its place in a drawing is `markFoot` as that drawing's camera sees it,
 * and nothing is remembered from one drawing to the next. One size on the page at any zoom, flat and in 3D,
 * drawn over everything and taking no pointer. The sign of the breakpoint a run stands at is larger, on the
 * same foot, with a white rim that beats three times by the wall clock and then stands, so that the stage
 * comes to rest.
 *
 * Drawn with no run and while a run plays, in both interfaces (in Basic the sign of the stop is the one its
 * data flow stands at), and before a room too: a breakpoint that was prepared stops what is presented, and its
 * sign says where. It is the editor's, as the selection's outline is: in no picture or film. The signs say
 * where they stand as the stage's texts do (`setTextBoxes('breaks', …)`: each sign's box AS DRAWN), so that
 * the plates, the words of a wait's sign, a flag and the bar over a selection keep off them; the readable
 * names keep off each sign's room, which they ask of ./markRooms.ts in their own drawing.
 *
 * This frame runs before the camera's rig moves the camera (priority -1 against -0.5), so the boxes it says
 * are of the camera as the LAST drawing left it; the graphics card pins each plate to its foot in the drawing
 * that is made. The book asks for one drawing more whenever a box of it has changed (stageText.ts), which
 * is the drawing in which the boxes are of the view that has come to rest: the signs ask for none of their
 * own but for the beat of a stop.
 *
 * ONE picture for every sign, and one for the stop (./breakPaint.ts): a sign is a stamp of the picture, a quad
 * that shares its material and hands the graphics card its own place as it is drawn.
 */

/** Where a sign stands in the drawing: at which shape, and over which point of the diagram (`markFoot`). */
interface Standing {
  shape: ID
  place: Vector3
}

/** Gives a sign's quad its own word of where it stands, for whoever looks (`userData.standing`, `userData.place`). */
function standingOf(mark: Mesh): Standing {
  const standing: Standing = { shape: '', place: new Vector3() }
  mark.userData.standing = standing
  mark.userData.place = standing.place
  return standing
}

/** One sign of the plain picture: a quad of the picture's own geometry and material, at a place of its own. */
function stampOf(picture: Plate): Mesh {
  const material = picture.mesh.material as ShaderMaterial
  const stamp = new Mesh(picture.mesh.geometry, material)
  const standing = standingOf(stamp)
  stamp.frustumCulled = false
  stamp.matrixAutoUpdate = false
  stamp.renderOrder = picture.mesh.renderOrder
  stamp.raycast = picture.mesh.raycast
  // The stamps share one material: each says where it stands at the moment it is drawn.
  stamp.onBeforeRender = () => {
    picture.uniforms.anchor.value.copy(standing.place)
    material.uniformsNeedUpdate = true
  }
  return stamp
}

/** The pieces of work that rest at a shape in the drawing in hand: filled anew for each. */
const resting = new Set<number>()

/**
 * What stands on the stage and steps aside for no flag and no tag, as the last drawing had it: every readable
 * name that rests (the names at rest, and of the names in hand those of the selected shapes: one lit by the
 * pointer's hover alone gives no leave, ./nameOf.ts `selectedNameBoxes`), the disc of every wait's sign, the
 * work that rests at a shape with what its tiles carry (a count's plate).
 */
export function takenBefore(doc: ArchDocument, camera: Camera, width: number, height: number, scene: Object3D): Box[] {
  const taken: Box[] = [...textBoxesOf('names'), ...selectedNameBoxes(scene, useUI.getState().selection.nodeIds)]
  for (const id of Object.keys(doc.nodes)) {
    const sign = signPlace(id)
    if (sign) taken.push({ x: sign.x - sign.reach, y: sign.y - sign.reach, width: sign.reach * 2, height: sign.reach * 2 })
  }
  const picture = stagePicture()
  if (!picture) return taken
  resting.clear()
  for (const item of picture.resting) resting.add(item.item)
  taken.push(...itemBoxes(resting, camera, width, height))
  return taken
}

const seen = new Vector3()
/** Where a point of the stage's content is seen, in pixels of the stage from its top left corner; null behind the camera. */
export function seenAt(point: Vector3, root: Object3D, camera: Camera, width: number, height: number): { x: number; y: number } | null {
  seen.copy(point).applyMatrix4(root.matrixWorld).project(camera)
  if (!(seen.z > -1 && seen.z < 1)) return null
  return { x: (seen.x * 0.5 + 0.5) * width, y: (0.5 - seen.y * 0.5) * height }
}

/**
 * The stop whose sign is the larger one, where the stage shows it: in AI factory the one the run stands at, in
 * the diagram that is open; in Basic the one its data flow stands at.
 */
function stopOnStage(): RunStop | FlowStop | null {
  const { stopped, flowStopped } = useRunDebug.getState()
  if (useUI.getState().appMode !== 'factory') return flowAtStop() ? flowStopped : null
  return stopped !== null && runStandsAtStop() && stopped.scope === stageScope() ? stopped : null
}

/** What the signs are drawn with: the two pictures (the stop's is its own one sign), and the stamps of the plain picture that are in the scene. */
interface Drawing {
  plain: Plate
  stopped: Plate
  stamps: Mesh[]
}

/** The stamp at a place of the list: made, and put on the stage, when the list is shorter. */
function stampAt(made: Drawing, root: Group, index: number): Mesh {
  let stamp = made.stamps[index]
  if (!stamp) {
    stamp = stampOf(made.plain)
    stamp.name = `break:${index}`
    made.stamps.push(stamp)
    root.add(stamp)
  }
  return stamp
}

/**
 * Says where a sign stands from this drawing on, and shows it: its shape, the point of the diagram it is
 * pinned to, and, for whoever looks (the hover of a paused breakpoint, a test, a script), the room it takes
 * on the page (`userData.box`, as the names say theirs; null where its foot is behind the eye).
 */
function standAt(mark: Mesh, shape: ID, foot: Vector3, box: Box | null): void {
  const standing = mark.userData.standing as Standing
  standing.shape = shape
  standing.place.copy(foot)
  mark.userData.box = box
  mark.visible = true
}

export function BreakMarks() {
  const group = useRef<Group>(null)
  const drawing = useRef<Drawing | null>(null)
  /** The stop whose sign beats, and when it was first drawn. */
  const beating = useRef<{ stop: RunStop | FlowStop; since: number } | null>(null)

  useEffect(() => {
    const root = group.current
    const made: Drawing = {
      plain: createPlate({ order: MARK_ORDER, depthTest: false }),
      stopped: createPlate({ order: MARK_ORDER + 1, depthTest: false }),
      stamps: [],
    }
    made.stopped.mesh.name = 'break:stopped'
    standingOf(made.stopped.mesh)
    root?.add(made.stopped.mesh)
    drawing.current = made
    return () => {
      drawing.current = null
      setTextBoxes('breaks', [])
      setBreakMarks([], null)
      for (const stamp of made.stamps) root?.remove(stamp)
      root?.remove(made.stopped.mesh)
      made.plain.dispose()
      made.stopped.dispose()
    }
  }, [])

  // What a 2D canvas holds can be emptied with the graphics context: both pictures are painted again.
  const graphics = useGraphicsEpoch()
  useEffect(() => {
    drawing.current?.plain.forget()
    drawing.current?.stopped.forget()
    invalidate()
  }, [graphics])

  // Nothing else draws a frame when a breakpoint is set or cleared, when a run or the data flow stops, or when a picture has been taken.
  const kept = useRunDebug((s) => s.kept)
  const stopped = useRunDebug((s) => s.stopped)
  const flowStopped = useRunDebug((s) => s.flowStopped)
  const hidden = useUI((s) => s.exporting)
  useEffect(() => {
    invalidate()
  }, [kept, stopped, flowStopped, hidden])

  // After the playback has moved the playhead (priority -2), so that "the run stands at a stop" is this frame's.
  useFrame(({ camera, size }) => {
    const root = group.current
    const made = drawing.current
    if (!root || !made) return
    const doc = withShapesOnStage(useDoc.getState().doc)
    const signs = signsDrawn(doc, useUI.getState())
    const stopHere = signs.length > 0 ? stopOnStage() : null
    const resolution = Math.max(1, Math.min(4, Math.ceil(stageFrame.pixelRatio.value * 2)))
    const boxes: Box[] = []
    let used = 0
    let stands = false
    made.stopped.hide()
    if (signs.length > 0) paintBreakMark(made.plain, { stopped: false, resolution })
    for (const node of signs) {
      const stopped = stopHere !== null && stopHere.shape === node.id
      const foot = markFoot(doc, node)
      const at = seenAt(foot, root, camera, size.width, size.height)
      const box = at ? markBox(at, stopped) : null
      if (stopped) {
        paintBreakMark(made.stopped, { stopped: true, resolution })
        standAt(made.stopped.mesh, node.id, foot, box)
        made.stopped.uniforms.anchor.value.copy(foot)
        stands = true
      } else standAt(stampAt(made, root, used++), node.id, foot, box)
      if (box) boxes.push(box)
    }
    for (let i = used; i < made.stamps.length; i++) made.stamps[i].visible = false
    setTextBoxes('breaks', boxes)
    setBreakMarks(made.stamps.slice(0, used), stands ? made.stopped.mesh : null)

    // The sign of the stop beats three times from the moment it is first drawn, then stands: the stage sleeps.
    if (!stands || stopHere === null) {
      beating.current = null
      return
    }
    if (beating.current?.stop !== stopHere) beating.current = { stop: stopHere, since: performance.now() }
    const beat = stopBeat(performance.now() - beating.current.since, prefersReducedMotion())
    showGrown(made.stopped, true, 1 + BEAT_GROWS * (beat ?? 0))
    if (beat !== null) invalidate()
  }, -1)

  return <group ref={group} />
}
