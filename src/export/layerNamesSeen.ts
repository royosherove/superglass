import type * as THREE from 'three'
import { Vector3 } from 'three'
import type { ID } from '../model/types'
import { MORE_NAMES } from '../scene/stage/sheets/namePlate'
import { TAB } from '../scene/stage/sheets/tabSlide'

/** How high the letters of a layer's name are in a picture of the 3D view, in pixels of its file: 0 where the picture leaves that name out. */
export interface LayerNameHigh {
  id: ID
  high: number
}

const seen = new Vector3()

/**
 * The names of the layers as the picture that `camera` takes has them, in the order of `layers`, those that it shows.
 * `size`: of its file. A layer whose sheet has no name by itself is not among them: a name is left out where the frame
 * would cut it, and where a column of names says how many more there are.
 */
export function layerNamesSeen(scene: THREE.Object3D, camera: THREE.Camera, size: { width: number; height: number }, layers: readonly ID[]): LayerNameHigh[] {
  const high = new Map<ID, number>()
  let more = false
  scene.traverseVisible((object) => {
    if (object.name === MORE_NAMES) more = true
    // A name that the frame would cut is out of sight itself, its sheet is not: it is met from there.
    for (const tab of object.children) if (tab.name === 'sheet-tab' && typeof tab.userData.layerId === 'string') high.set(tab.userData.layerId, tab.visible ? lettersOf(tab, camera, size) : 0)
  })
  return layers.flatMap((id) => (high.has(id) || more ? [{ id, high: high.get(id) ?? 0 }] : []))
}

/** How high the letters on a name's tab are seen. */
function lettersOf(tab: THREE.Object3D, camera: THREE.Camera, size: { width: number; height: number }): number {
  const at = (y: number): [number, number] => {
    seen.set(0, y, 0).applyMatrix4(tab.matrixWorld).applyMatrix4(camera.matrixWorldInverse).applyMatrix4(camera.projectionMatrix)
    return [(seen.x * size.width) / 2, (seen.y * size.height) / 2]
  }
  const [foot, head] = [at(0), at(TAB.fontSize)]
  return Math.hypot(head[0] - foot[0], head[1] - foot[1])
}
