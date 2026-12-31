import { useThree } from '@react-three/fiber'
import type { ThreeEvent } from '@react-three/fiber'
import { useEffect, useMemo } from 'react'
import { Vector3 } from 'three'
import type { Camera, Intersection, Matrix4, Ray, Object3D, Raycaster } from 'three'
import { nodeBaseY } from '../../model/geometry'
import type { ArchDocument, ID, NodeItem } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { withShapesOnStage } from '../../store/shapeOnStage'
import type { Box } from '../factory/plateLayout'
import { pickDropTarget } from '../handles/dropTarget'
import { rayOnStage } from '../inside/rimHit'
import { interaction } from '../interaction'
import { nodeReacts } from '../interaction/reach'
import { useVisuals } from '../interaction/visuals'
import { nameUnderPoint, sayNamesUnderHandles } from './index'
import { measureName } from './namePaint'
import type { NameWords } from './namePaint'
import { NAME_PAD } from './nameRules'
import type { Pt } from './nameRules'

/**
 * The pointer on a name that is read on its plate: the press, the double click, the hover and the menu there are
 * those of its shape, in the 3D view as in the flat one. A plate faces the screen and is drawn over the shapes and
 * the connectors, so it is asked in pixels of the stage and answers before them. It takes the pointer where it is
 * painted: on its words, line by line, and on its tab. On the soft rim round them, beside a short line and on the
 * hairline to its shape, the pointer is on what is seen there. A name that came or moved because its shape is pointed
 * at or selected leaves the pointer to another shape behind it: on the way from a shape to its neighbour, the neighbour
 * is reached.
 *
 * The handles of a selected shape come before the plates, and the two keep clear of each other so that both can be
 * gripped (handles/HitArea.tsx, handles/heightStand.ts). Where a name was pressed, and for as long as the pointer rests
 * there, the name comes before the handles and the dots too: the first click brings them up, and the second is the
 * name's still.
 */

/** Before every body and every line of the drawing, whose distances are never negative, and behind the handles and the dots (`IN_FRONT`). */
export const NAME_AHEAD = -1

/** Whether a point is on what is painted of a plate: `box` is the block of its words, in the pixels of `at`. */
export function onPlate(at: Pt, box: Box, words: Pick<NameWords, 'lines' | 'size' | 'bold' | 'italic' | 'mono' | 'type' | 'align' | 'tab'>): boolean {
  const [x, y] = [at.x - box.x, at.y - box.y]
  const { tab, lines } = words
  if (tab && x >= tab.left && x <= tab.right && y >= tab.top && y <= tab.bottom) return true
  if (x < 0 || x > box.width || y < 0 || y > box.height) return false
  const line = lines[Math.max(0, Math.min(lines.length - 1, Math.floor((y / box.height) * lines.length)))]
  const width = measureName(line, words.size, words.bold, words.italic, words.mono ? 'mono' : words.type) + NAME_PAD * 2
  const left = words.mono || words.align === 'left' ? 0 : (box.width - width) / 2
  return x >= left && x <= left + width
}

const PLATE = 'name:'
/** How far the pointer may stir and still be where it was, in pixels: the allowance of a click. */
const SAME_PLACE = 3

/** The shape on the plate of whose name the pointer is. */
let pointed: ID | null = null

/** The shape that is pointed at by the plate of its name; null while the pointer is on none. */
export function pointedByItsName(): ID | null {
  return pointed
}

/**
 * The pointer as it was last on a name, and what stood then. While pointer, camera and shape stay as they were, the
 * pointer is on that name still: a name may step to another place as its shape is pointed at or selected, and the
 * press that was on its way, or the second one of a double click, is the name's all the same.
 */
interface LastOn {
  node: NodeItem
  at: Pt
  world: Matrix4
  lens: Matrix4
}
/** Whether pointer, camera and shape are where they were. */
const standsStill = ({ node, at: was, world, lens }: LastOn, at: Pt, camera: Camera): boolean =>
  Math.hypot(at.x - was.x, at.y - was.y) < SAME_PLACE && camera.matrixWorld.equals(world) && camera.projectionMatrix.equals(lens) && drawing().nodes[node.id] === node && reacts(node.id)

/** The open diagram with every shape as the stage draws it: a name is pressed for the shape that is seen. */
const drawing = (): ArchDocument => withShapesOnStage(useDoc.getState().doc)
const shapeOf = (plate: Object3D): ID => plate.name.slice(PLATE.length)
const reacts = (id: ID): boolean => {
  const doc = drawing()
  const node = doc.nodes[id]
  return !!node && nodeReacts(doc, node)
}

/** The shape on the plate of whose name a ray lands, or null. A ray with no direction is asked where its beginning is seen. */
export function nameUnderRay(ray: Ray, camera: Camera, size: { width: number; height: number }): ID | null {
  return nameUnderPoint(rayOnStage(ray, camera, size), reacts)
}

/** Whether a ray meets the body of a shape other than that one; a zone is the ground of the shapes in it, and no body. */
function overAnother(id: ID, ray: Ray): boolean {
  const doc = drawing()
  return pickDropTarget(doc, ray, (node) => node.id !== id && node.kind !== 'zone' && nodeReacts(doc, node)) !== null
}

/** What the group of the plates hears the pointer by. One object answers for every plate, so a move asks the camera once. */
export function useNamePointer() {
  const get = useThree((state) => state.get)
  const pointer = useMemo(() => {
    let last: LastOn | null = null
    /** Where a name was pressed last, for as long as the pointer rests there. A first click brings the handles of its shape up, and one may come up under it. */
    let pressed: LastOn | null = null
    const leave = (): void => {
      const left = pointed
      pointed = null
      if (left !== null) interaction.namePointerLeave(left)
    }
    /** The shape on whose name the pointer was there last, while nothing of it has gone elsewhere since. */
    const stillOn = (at: Pt, camera: Camera): ID | null => {
      if (last && !standsStill(last, at, camera)) last = null
      return last && last.node.id
    }
    /** The shape whose name was pressed there, until the pointer has gone on. */
    const stillPressed = (at: Pt, camera: Camera): ID | null => {
      if (pressed && !standsStill(pressed, at, camera)) pressed = null
      return pressed && pressed.node.id
    }
    return {
      leave,
      underHandles: {
        on: (ray: Ray, camera: Camera) => nameUnderRay(ray, camera, get().size),
        keepsPress: (ray: Ray, camera: Camera) => stillPressed(rayOnStage(ray, camera, get().size), camera) !== null,
      },
      handlers: {
        /** The plates have no body for a ray to meet; `false` keeps the ray from them. */
        raycast(this: Object3D, { ray, camera }: Raycaster, hits: Intersection[]): false {
          // Work of a run is drawn over the plates: where it is, the pointer is the work's.
          if (!camera || useVisuals.getState().onWork) return false
          const at = rayOnStage(ray, camera, get().size)
          const drawn = nameUnderPoint(at, (id, came) => reacts(id) && !(came && overAnother(id, ray)))
          const id = stillPressed(at, camera) ?? drawn ?? stillOn(at, camera)
          const plate = id === null ? undefined : this.getObjectByName(PLATE + id)
          if (id === null || !plate) return false
          const doc = drawing()
          const node = doc.nodes[id]
          if (drawn === id) last = { node, at, world: camera.matrixWorld.clone(), lens: camera.projectionMatrix.clone() }
          // A drag from a name goes along the ground that its shape stands on.
          hits.push({ distance: NAME_AHEAD, point: new Vector3(node.position.x, nodeBaseY(doc, node), node.position.z), object: plate })
          return false
        },
        onPointerDown(e: ThreeEvent<PointerEvent>) {
          const id = shapeOf(e.object)
          // The ray of this very press has said where the pointer is on the name.
          pressed = last?.node.id === id ? last : null
          interaction.nodePointerDown(e, id)
          e.stopPropagation()
        },
        onDoubleClick: (e: ThreeEvent<MouseEvent>) => interaction.nodeDoubleClick(e, shapeOf(e.object), true),
        onClick: (e: ThreeEvent<MouseEvent>) => e.stopPropagation(),
        // From one plate onto the next the group is not left: the move says which.
        onPointerMove(e: ThreeEvent<PointerEvent>) {
          const id = shapeOf(e.object)
          if (id !== pointed) leave()
          pointed = id
          interaction.namePointerEnter(id)
        },
        onPointerOut: leave,
      },
    }
  }, [get])
  useEffect(() => {
    const takeBack = sayNamesUnderHandles(pointer.underHandles)
    return () => {
      takeBack()
      pointer.leave()
    }
  }, [pointer])
  return pointer.handlers
}
