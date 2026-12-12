import { Vector3 } from 'three'
import type { Mesh, Object3D } from 'three'
import type { ID } from '../../model/types'
import { useUI } from '../../store/uiStore'
import { shownNameBox } from '../breakpoints/nameOf'
import { stageBars, textBoxesOf } from '../factory/stageText'
import { smallName } from '../names'
import { ownName } from '../nodes/ownName'
import { cubeCornerOf } from '../stage/freeNow'
import type { Room, ScreenBox, Sight } from './place'

const corner = new Vector3()

/** The box round everything shown that an object draws, as the camera draws the corners of its parts; null where it shows nothing. */
function drawnRound(object: Object3D, draws: Sight['draws']): ScreenBox | null {
  let left = Infinity
  let top = Infinity
  let right = -Infinity
  let bottom = -Infinity
  object.traverseVisible((part) => {
    const geometry = (part as Partial<Mesh>).geometry
    if (!geometry) return
    if (!geometry.boundingBox) geometry.computeBoundingBox()
    const bounds = geometry.boundingBox
    if (!bounds || bounds.isEmpty()) return
    for (const x of [bounds.min.x, bounds.max.x])
      for (const y of [bounds.min.y, bounds.max.y])
        for (const z of [bounds.min.z, bounds.max.z]) {
          const at = draws(corner.set(x, y, z).applyMatrix4(part.matrixWorld))
          left = Math.min(left, at.x)
          right = Math.max(right, at.x)
          top = Math.min(top, at.y)
          bottom = Math.max(bottom, at.y)
        }
  })
  return left <= right ? { x: left, y: top, width: right - left, height: bottom - top } : null
}

/**
 * Where a shape's own name is drawn, whichever of its names the stage shows. The readable name says its box
 * (the marker of a selection asks the same two: `ownNameSeen`, ../hereMarker/HereMarker.tsx). The drawing's own
 * name says none: it is the box round what its object draws, lying on the sheet or standing up, and it is known
 * only while the names are switched on ("Readable names").
 */
function nameSeen(scene: Object3D, id: ID, draws: Sight['draws']): ScreenBox | null {
  const hangs = scene.getObjectByName(`node:${id}`)?.children[0]
  const readable = shownNameBox(scene, id) ?? (hangs ? ownName(hangs) : null)
  if (readable) return readable
  const own = smallName(id)?.object
  return own ? drawnRound(own, draws) : null
}

/**
 * The canvas as the small model of a shape finds it: what floats on it that the model keeps off, read from the
 * page and from what the stage drew, whether the shape wears the handles of a selection, and where its name is.
 *
 * The bars are those of the page, the bar over a selection among them. The view cube is drawn after the stage
 * and over it: a model in its corner would stand under it. The marker of a selection and the name are where the
 * frame before drew them; a model stands only while the view rests, so that is where this frame draws them.
 */
export function roomOf(stage: { width: number; height: number }, nodeId: ID, scene: Object3D, draws: Sight['draws']): Room {
  const cube = cubeCornerOf(stage)
  return {
    ...stage,
    taken: [...stageBars(), ...(cube ? [cube] : []), ...textBoxesOf('here')],
    handles: useUI.getState().selection.nodeIds.includes(nodeId),
    name: nameSeen(scene, nodeId, draws),
  }
}
