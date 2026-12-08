import type { ReactElement } from 'react'
import type { Object3D } from 'three'
import { wordsComingMark, wordsComingSince } from './wordsComing'

/** Says on the object when it was put on the stage: once, however often the words around it are drawn again. */
function stamp(object: Object3D | null): void {
  if (object && wordsComingSince(object) === null) object.userData = wordsComingMark(performance.now())
}

/**
 * What stands where a text will be while its font is on its way. It has no geometry: nothing is drawn there,
 * the pointer picks nothing, and no box is measured by it.
 */
export function WordsToCome(): ReactElement {
  return <object3D ref={stamp} />
}
