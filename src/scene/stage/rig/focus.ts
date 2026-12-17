import * as THREE from 'three'
import { diagramAsDrawn } from '../drawn'
import { useUI } from '../../../store/uiStore'
import { focusSlab, pickDistance } from '../bounds'
import { clamp, rayToHeight } from '../math'
import { ghostLayers, isDiving, shownSet } from './dive'
import type { PointerRay, RigCamera } from './RigCamera'

/**
 * The focus point is what the camera orbits around, and (with a lens) the depth at which a pan follows the pointer
 * and against which zoom limits are measured. Panning and zooming in 3D can leave it hanging in empty air; these
 * helpers put it back on the diagram. None of them changes the picture: the focus only ever slides along the line
 * of sight.
 */

const scratch = new THREE.Vector3()

/** How far along a ray the diagram is: a shape, a layer's plane, else the plane the camera is focused on. */
export function contentAlong(ray: PointerRay, focusHeight: number): number | null {
  const ui = useUI.getState()
  return (
    pickDistance(diagramAsDrawn(), ray.origin, ray.direction, {
      activeLayerId: ui.activeLayerId,
      ghosts: ghostLayers(),
      dive: isDiving(),
      shown: shownSet(ui.shownNodeIds),
    }) ?? rayToHeight(ray.origin, ray.direction, focusHeight)
  )
}

/** Slides the focus point along the line of sight by `t` world units. */
export function slideFocus(camera: RigCamera, t: number): void {
  const c = camera.controls
  if (camera.kind === 'perspective') {
    const distance = c.distance + t
    if (distance < Math.max(1, c.distance * 0.05) || distance > c.distance * 20) return
    c.setDistance(distance)
  }
  const target = c.getTarget(new THREE.Vector3(), false).addScaledVector(camera.forward(), t)
  void c.moveTo(target.x, target.y, target.z, false)
  camera.settle()
}

/**
 * Pulls the focus point back into the band of heights the diagram occupies. Otherwise orbiting would swing the
 * diagram around empty air, and zooming in would stall short of it.
 */
export function keepFocusOnContent(camera: RigCamera): void {
  const c = camera.controls
  const target = c.getTarget(scratch, false)
  const slab = focusSlab(diagramAsDrawn(), ghostLayers())
  const height = clamp(target.y, slab.min, slab.max)
  if (Math.abs(height - target.y) < 0.5) return
  const forwardY = -Math.cos(c.polarAngle)
  // A level line of sight never reaches another height.
  if (Math.abs(forwardY) < 0.08) return
  slideFocus(camera, (height - target.y) / forwardY)
}

/** Puts the focus at the depth of what is under the pointer, so a pan with the lens drags exactly that. */
export function focusUnderPointer(camera: RigCamera, clientX: number, clientY: number): void {
  const ray = camera.pointerRay(clientX, clientY)
  if (!ray) return
  const c = camera.controls
  const reach = contentAlong(ray, c.getTarget(scratch, false).y)
  if (reach === null) return
  slideFocus(camera, reach * ray.direction.dot(camera.forward(scratch)) - c.distance)
}
