import type { Material, Object3D } from 'three'
import type { ID } from '../../model/types'
import { isLayerOutOfFocus } from '../../store/selectors'
import { DIMMED_OPACITY } from '../edges/look'
import { presenceOpacity } from '../layerDive'

/** How strongly what stands on a layer is drawn now: it fades in the dive and steps back while another layer is in focus. Whole where there is no layer. */
export const layerStrength = (layer: ID | undefined): number => (layer === undefined ? 1 : presenceOpacity(layer) * (isLayerOutOfFocus(layer) ? DIMMED_OPACITY : 1))

/** A mesh of a Sankey is drawn as strongly as `wanted`: the strength of its material, and whether it is drawn at all, are set where they differ. */
export function drawnAsStrongly(mesh: Object3D | null, material: Material | null, wanted: number): void {
  if (material && material.opacity !== wanted) material.opacity = wanted
  if (mesh && mesh.visible !== wanted > 0) mesh.visible = wanted > 0
}
