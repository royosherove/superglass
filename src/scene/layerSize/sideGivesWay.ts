import type * as THREE from 'three'
import { docOnStage } from '../../store/docOnStage'
import { useDoc } from '../../store/docStore'
import { bandUnderPointer, homeLoopUnderPointer } from '../interaction'
import { pickNode } from '../interaction/pick'
import { nameOnRay } from '../stage/sheets/tabHit'

/**
 * Whether the pointer on that ray is another's though a side of a sheet runs there: a name keeps its press, and so
 * does a shape under the pointer though the side runs in front of it. So do the line of a loop and a band of a
 * Sankey: neither is an object of the scene, and a click picks one only where nothing in the scene took the press
 * (interaction/controller.ts). The two are asked last, and so only where the pointer is near a side: finding one
 * walks every drawn loop or band.
 */
export function sideGivesWay(ray: THREE.Ray): boolean {
  if (nameOnRay(ray) !== null || pickNode(docOnStage(useDoc.getState().doc), ray, () => true) !== null) return true
  return homeLoopUnderPointer() !== null || bandUnderPointer() !== null
}
