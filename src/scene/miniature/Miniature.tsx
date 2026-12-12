import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useRef, useState } from 'react'
import { MathUtils, PerspectiveCamera, Vector3 } from 'three'
import type { Camera, Group } from 'three'
import type { ArchDocument, ID, NodeItem, Vec3 } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { stageBars } from '../factory/stageText'
import { shapeCorners } from '../hereMarker/corners'
import { viewMovedSinceHand } from '../interaction/viewAtHand'
import { pageIsFilm } from '../stage/cubeShown'
import { stageView } from '../stage/viewState'
import { createModelMaker } from './make'
import type { Model } from './make'
import { placeModel } from './place'
import type { Placed, Sight } from './place'
import { createRest } from './state'
import { answers } from './when'
import type { Facts } from './when'

/** The model that stands, and the shape it stands over. */
interface Standing {
  nodeId: ID
  model: Model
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
function factsNow(pointer: string): Facts {
  const ui = useUI.getState()
  return { doc: useDoc.getState().doc, viewMode: ui.viewMode, flat: stageView.flat, tool: ui.tool, selected: ui.selection.nodeIds, film: pageIsFilm(ui), pointer }
}

/**
 * The small 3D model of the diagram inside a shape, over that shape while the pointer rests on it in the 3D view.
 * It is drawn after everything of the stage and over it, takes no press, and goes when the pointer leaves the shape.
 * Nothing of it is on the stage, and none of the 3D export's code is asked for, until a pointer comes onto a shape
 * that holds a diagram.
 */
export function Miniature() {
  const gl = useThree((three) => three.gl)
  const get = useThree((three) => three.get)
  const invalidate = useThree((three) => three.invalidate)
  const holder = useRef<Group>(null)
  const [standing, setStanding] = useState<Standing | null>(null)

  useEffect(() => {
    const maker = createModelMaker()
    const rest = createRest()
    let pointer = 'mouse'
    let over: ID | null = null
    let raising: ID | null = null
    let compiled = false
    let timer = 0
    let alive = true

    const stand = (next: Standing | null) => {
      over = next?.nodeId ?? null
      setStanding(next)
      invalidate()
    }
    const mayStand = (nodeId: ID) => useUI.getState().hoveredNodeId === nodeId && answers(factsNow(pointer), nodeId)

    const raise = async (nodeId: ID) => {
      const doc = useDoc.getState().doc
      const diagramId = doc.nodes[nodeId]?.explodesTo
      const model = diagramId ? await maker.make(doc, diagramId) : null
      if (!model || !alive) return
      // The first model's shaders are made ready before it is shown: the frame that shows it does not wait for them.
      if (!compiled) await gl.compileAsync(model.group, get().camera, get().scene)
      compiled = true
      // A drawing that changed meanwhile gets its model at the next rest.
      if (alive && doc === useDoc.getState().doc && mayStand(nodeId)) stand({ nodeId, model })
    }

    const look = () => {
      const nodeId = rest.on(performance.now())
      if (nodeId === null) return wait()
      if (nodeId === over || nodeId === raising) return
      if (viewMovedSinceHand()) return rest.breaks()
      if (!mayStand(nodeId)) return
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
      if (over !== null && !mayStand(over)) stand(null)
      if (hovered !== null && answers(factsNow(pointer), hovered)) maker.ask()
      wait()
    }
    const moved = (event: PointerEvent) => {
      pointer = event.pointerType
      rest.moves(event.clientX, event.clientY, performance.now())
      wait()
    }
    const broke = (event: PointerEvent) => {
      pointer = event.pointerType
      rest.breaks()
    }

    const stopUI = useUI.subscribe(settle)
    const stopDoc = useDoc.subscribe(settle)
    const heard = { capture: true, passive: true }
    window.addEventListener('pointermove', moved, heard)
    for (const kind of ['pointerdown', 'pointerup', 'pointercancel'] as const) window.addEventListener(kind, broke, heard)
    return () => {
      alive = false
      window.clearTimeout(timer)
      stopUI()
      stopDoc()
      window.removeEventListener('pointermove', moved, heard)
      for (const kind of ['pointerdown', 'pointerup', 'pointercancel'] as const) window.removeEventListener(kind, broke, heard)
      maker.drop()
    }
  }, [gl, get, invalidate])

  useFrame(({ camera, size }) => {
    const group = holder.current
    if (!group || !standing) return
    const doc = useDoc.getState().doc
    const node = doc.nodes[standing.nodeId]
    const placed = node ? placedOver(doc, node, standing.model, camera, size) : null
    group.visible = placed !== null
    if (!placed) return
    group.position.set(placed.position.x, placed.position.y, placed.position.z)
    group.scale.setScalar(placed.scale)
  })

  return (
    <group ref={holder} name="miniature">
      {standing ? <primitive object={standing.model.group} dispose={null} /> : null}
    </group>
  )
}
