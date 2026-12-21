import type { Object3D } from 'three'

/**
 * Whether the canvas picture of a stage shows (GroundPicture.tsx), for whoever takes a picture of the stage: the
 * picture belongs to the drawing's own background, so a picture taken over another background hides it for as
 * long as it lasts; and a picture of the stage waits a moment for a canvas picture that is on its way.
 */

/** What the mesh of the canvas picture is called on the stage, and the group that holds its place while it is named. */
export const GROUND_PICTURE = 'ground-picture'
export const GROUND_PICTURE_PLACE = 'ground-picture-place'

/** How many hide the canvas picture now. */
let hiders = 0

/** Hides the canvas picture on every stage until the answer is called; calling the answer again does nothing. */
export function hideGroundPicture(): () => void {
  hiders += 1
  let hidden = true
  return () => {
    if (hidden) hiders -= 1
    hidden = false
  }
}

/** True while nobody hides the canvas picture. */
export const groundPictureShows = (): boolean => hiders === 0

/** What the place of a canvas picture says of it: `awaited` while the drawing names a picture of which nothing was said. */
export interface GroundPicturePlace {
  awaited: boolean
}

/** True while the canvas picture of this stage is on its way: named, not said to be left out, and not drawn yet. */
export function groundPictureOnItsWay(scene: Object3D): boolean {
  const place = scene.getObjectByName(GROUND_PICTURE_PLACE)
  return place !== undefined && (place.userData as GroundPicturePlace).awaited && place.children.length === 0
}
