import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useRef, useState } from 'react'
import { BoxGeometry, MathUtils, PerspectiveCamera, Vector3 } from 'three'
import type { Camera, Group, Mesh } from 'three'
import type { ArchDocument, ID, NodeItem, Vec3 } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { stageBars } from '../factory/stageText'
import { shapeCorners } from '../hereMarker/corners'
import { isPrimaryPress } from '../interaction/pointer'
import { viewMovedSinceHand } from '../interaction/viewAtHand'
import { pageIsFilm } from '../stage/cubeShown'
import { stageView } from '../stage/viewState'
import { createKeep, inKept, keptArea } from './keep'
import { createModelMaker } from './make'
import type { Model } from './make'
import { placeModel } from './place'
import type { Placed, Sight } from './place'
import { createModelPress, rayTaker } from './press'
import type { ModelPress } from './press'
import { createRest, pointerOnModel, sayOfModel } from './state'
import { answers } from './when'
import type { Facts } from './when'

/** A model and the shape it is of. */
interface Raised {
  nodeId: ID
  model: Model
}

/** The model that stands over its shape, with the unseen box that takes the pointer for it. */
interface Standing extends Raised {
  press: ModelPress
  raycast: Mesh['raycast']
  /** The middle and the size of that box, about the model's origin. */
  middle: [number, number, number]
  size: [number, number, number]
}

const UNIT_BOX = new BoxGeometry(1, 1, 1)
/** A key that only goes with another does not take a model away. */
const GOES_WITH_ANOTHER: ReadonlySet<string> = new Set(['Shift', 'Control', 'Alt', 'AltGraph', 'Meta', 'CapsLock'])

/** The box round all the corners of a model. */
function boxRound(corners: readonly Vec3[]): Pick<Standing, 'middle' | 'size'> {
  const span = (axis: keyof Vec3): [number, number] => [Math.min(...corners.map((corner) => corner[axis])), Math.max(...corners.map((corner) => corner[axis]))]
  const spans = [span('x'), span('y'), span('z')]
  return { middle: spans.map(([min, max]) => (min + max) / 2) as Standing['middle'], size: spans.map(([min, max]) => max - min) as Standing['size'] }
}

const right = new Vector3()
const up = new Vector3()
const ahead = new Vector3()
const eye = new Vector3()
const point = new Vector3()

/** How the lens sees the middle of a shape's top; null for the parallel camera, which shows no model, and for a point behind the eye. */
function sightOf(camera: Camera, top: Vec3, size: { width: number; height: number }): Sight | null {
  if (!(camera instanceof PerspectiveCamera)) return null
  camera.updateMatrixWorld()
  right.setFromMatrixColumn(camera.matrixWorld, 0)
  up.setFromMatrixColumn(camera.matrixWorld, 1)
  camera.getWorldDirection(ahead)
  const depth = point.set(top.x, top.y, top.z).sub(camera.getWorldPosition(eye)).dot(ahead)
  if (depth <= 0) return null
  const pixels = size.height / (2 * depth * Math.tan(MathUtils.degToRad(camera.fov) / 2))
  const seen = point.set(top.x, top.y, top.z).project(camera)
  const at = { x: ((seen.x + 1) / 2) * size.width, y: ((1 - seen.y) / 2) * size.height }
  return { right, up, ahead, near: camera.near, far: camera.far, pixels, depth, at }
}

/** Where the model of the diagram inside a shape stands in this frame; null where it has no place. */
function placedOver(doc: ArchDocument, node: NodeItem, model: Model, camera: Camera, size: { width: number; height: number }): Placed | null {
  const corners = shapeCorners(doc, node)
  const top = { x: node.position.x, y: Math.max(...corners.map((corner) => corner.y)), z: node.position.z }
  const sight = sightOf(camera, top, size)
  return sight ? placeModel(top, corners, model.corners, sight, { ...size, bars: stageBars() }) : null
}

/** What the stage and the hand say now. */
function factsNow(pointer: string, cameAnew: boolean): Facts {
  const ui = useUI.getState()
  const { nodeIds, edgeIds } = ui.selection
  const alone = nodeIds.length === 1 && edgeIds.length === 0 ? nodeIds[0] : null
  return { doc: useDoc.getState().doc, viewMode: ui.viewMode, flat: stageView.flat, tool: ui.tool, selected: nodeIds, alone, cameAnew, film: pageIsFilm(ui), pointer }
}

/**
 * The small 3D model of the diagram inside a shape, over that shape while the pointer rests on it in the 3D view.
 * It is drawn after everything of the stage and over it. A click on it goes inside the shape. It stays while the
 * pointer is on the shape, on the model or on the way between them, and goes at once with a press anywhere else,
 * a key, a gesture or a move of the view.
 * Nothing of it is on the stage, and none of the 3D export's code is asked for, until a pointer comes onto a shape
 * that holds a diagram.
 */
export function Miniature() {
  const gl = useThree((three) => three.gl)
  const get = useThree((three) => three.get)
  const invalidate = useThree((three) => three.invalidate)
  const holder = useRef<Group>(null)
  const [standing, setStanding] = useState<Standing | null>(null)
  /** Where the standing model was drawn in the last frame. */
  const drawn = useRef<Placed | null>(null)
  /** Takes the standing model away. */
  const away = useRef(() => {})

  useEffect(() => {
    const canvas = gl.domElement
    const maker = createModelMaker()
    const rest = createRest()
    let keep = createKeep()
    let press: ModelPress | null = null
    let pointer = 'mouse'
    let over: ID | null = null
    let raising: ID | null = null
    let compiled = false
    let timer = 0
    let leaving = 0
    let alive = true

    const says = (onModel: boolean) => {
      sayOfModel({ pointerOn: onModel })
      // An empty value hands the cursor back to whatever the stage asks for.
      canvas.style.cursor = onModel ? 'pointer' : ''
    }
    const stand = (next: Raised | null) => {
      window.clearTimeout(leaving)
      const before = press
      // What the old model takes back is heard by the stores: by then no model stands.
      over = null
      press = null
      before?.letGo()
      sayOfModel({ below: false })
      over = next?.nodeId ?? null
      keep = createKeep()
      press = next ? createModelPress(next.nodeId, says) : null
      drawn.current = null
      setStanding(next && press ? { ...next, press, raycast: rayTaker(performance.now()), ...boxRound(next.model.corners) } : null)
      invalidate()
    }
    away.current = () => stand(null)
    const mayCome = (nodeId: ID) => useUI.getState().hoveredNodeId === nodeId && answers(factsNow(pointer, rest.cameAnew()), nodeId)
    /** A model that stands needs no pointer on its shape: what keeps it is the kept area (./keep.ts). */
    const stays = (nodeId: ID) => {
      const ui = useUI.getState()
      return ui.gesture === null && ui.diagramTransition === null && !ui.exporting && !ui.presenting && answers(factsNow(pointer, true), nodeId)
    }
    /** Takes the model away once the pointer has been out of the kept area long enough. */
    const leaveWhenDue = () => {
      window.clearTimeout(leaving)
      const due = keep.due()
      if (due === null) return
      leaving = window.setTimeout(() => {
        if (over !== null && keep.gone(performance.now())) stand(null)
      }, Math.max(0, due - performance.now()) + 1)
    }
    /** Whether the pointer is in the kept area; before the model's first frame, whether it is on the shape. */
    const kept = (event: PointerEvent): boolean => {
      const placed = drawn.current
      if (!placed) return useUI.getState().hoveredNodeId === over
      const frame = canvas.getBoundingClientRect()
      return inKept(keptArea(placed.shape, placed.box), { x: event.clientX - frame.left, y: event.clientY - frame.top })
    }

    const raise = async (nodeId: ID) => {
      const doc = useDoc.getState().doc
      const diagramId = doc.nodes[nodeId]?.explodesTo
      const model = diagramId ? await maker.make(doc, diagramId) : null
      if (!model || !alive) return
      // The first model's shaders are made ready before it is shown: the frame that shows it does not wait for them.
      if (!compiled) await gl.compileAsync(model.group, get().camera, get().scene)
      compiled = true
      // A drawing that changed meanwhile gets its model at the next rest.
      if (alive && doc === useDoc.getState().doc && mayCome(nodeId)) stand({ nodeId, model })
    }

    const look = () => {
      const nodeId = rest.on(performance.now())
      if (nodeId === null) return wait()
      if (nodeId === over || nodeId === raising) return
      if (viewMovedSinceHand()) return rest.breaks()
      if (!mayCome(nodeId)) return
      raising = nodeId
      void raise(nodeId).finally(() => {
        raising = null
      })
    }
    /** Looks again when the pointer will have come to rest. */
    function wait() {
      window.clearTimeout(timer)
      const due = rest.due()
      if (due !== null) timer = window.setTimeout(look, Math.max(0, due - performance.now()) + 1)
    }

    const settle = () => {
      const hovered = useUI.getState().hoveredNodeId
      rest.hovers(hovered, performance.now())
      if (over !== null && !stays(over)) stand(null)
      if (hovered !== null && answers(factsNow(pointer, rest.cameAnew()), hovered)) maker.ask()
      wait()
    }
    const moved = (event: PointerEvent) => {
      pointer = event.pointerType
      const now = performance.now()
      rest.moves(event.clientX, event.clientY, now)
      if (over !== null) {
        keep.points(kept(event), now)
        leaveWhenDue()
      }
      wait()
    }
    const pressed = (event: PointerEvent) => {
      pointer = event.pointerType
      // Another button on the model is swallowed here, before the stage hears of it: no menu opens, the view
      // does not turn, and the model stays.
      if (over !== null && pointerOnModel() && !isPrimaryPress(event)) return event.stopPropagation()
      rest.breaks()
    }
    /** Heard after the scene: the model's own box has said by now whether the press is the model's. */
    const landed = (event: PointerEvent) => {
      if (over === null) return
      if (!press?.owns(event)) return stand(null)
      keep.holds(true, performance.now())
    }
    const released = (event: PointerEvent) => {
      pointer = event.pointerType
      rest.breaks()
      if (over === null) return
      keep.holds(false, performance.now())
      leaveWhenDue()
    }
    /** The browser's event for a menu (a right click, Ctrl-click on a Mac) on the model: swallowed as its press was. */
    const menuAsked = (event: MouseEvent) => {
      if (over === null || !pointerOnModel()) return
      event.preventDefault()
      event.stopPropagation()
    }
    const typed = (event: KeyboardEvent) => {
      if (over === null || GOES_WITH_ANOTHER.has(event.key)) return
      // A key is no pointing: the model does not come back before the hand moves.
      rest.breaks()
      stand(null)
    }

    const stopUI = useUI.subscribe(settle)
    const stopDoc = useDoc.subscribe(settle)
    const heard = { capture: true, passive: true }
    window.addEventListener('pointermove', moved, heard)
    window.addEventListener('pointerdown', pressed, heard)
    window.addEventListener('pointerdown', landed)
    for (const kind of ['pointerup', 'pointercancel'] as const) window.addEventListener(kind, released, heard)
    window.addEventListener('contextmenu', menuAsked, true)
    window.addEventListener('keydown', typed, heard)
    return () => {
      alive = false
      window.clearTimeout(timer)
      stand(null)
      stopUI()
      stopDoc()
      window.removeEventListener('pointermove', moved, heard)
      window.removeEventListener('pointerdown', pressed, heard)
      window.removeEventListener('pointerdown', landed)
      for (const kind of ['pointerup', 'pointercancel'] as const) window.removeEventListener(kind, released, heard)
      window.removeEventListener('contextmenu', menuAsked, true)
      window.removeEventListener('keydown', typed, heard)
      maker.drop()
    }
  }, [gl, get, invalidate])

  useFrame(({ camera, size }) => {
    const group = holder.current
    if (!group || !standing) return
    // The view moved under a pointer at rest: the hand does not point at this model's shape any more.
    if (viewMovedSinceHand()) return away.current()
    const doc = useDoc.getState().doc
    const node = doc.nodes[standing.nodeId]
    const placed = node ? placedOver(doc, node, standing.model, camera, size) : null
    drawn.current = placed
    sayOfModel({ below: placed !== null && placed.box.y > placed.shape.y })
    group.visible = placed !== null
    if (!placed) return
    group.position.set(placed.position.x, placed.position.y, placed.position.z)
    group.scale.setScalar(placed.scale)
  })

  return (
    <group ref={holder} name="miniature">
      {standing ? (
        <>
          <primitive object={standing.model.group} dispose={null} />
          <mesh name="miniature-press" geometry={UNIT_BOX} visible={false} position={standing.middle} scale={standing.size} raycast={standing.raycast} {...standing.press.handlers} />
        </>
      ) : null}
    </group>
  )
}
