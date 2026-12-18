import type { MeshBasicMaterial } from 'three'
import { SANKEY_PICTURE } from '../../model/sankeyStyle'

/**
 * The fade of the bands of a Sankey while a bar or a band is pointed at. Each point of a band says, in the
 * fourth number of its colour, how strongly its band is then drawn (./bandArrays.ts, `bandsLit`). The material
 * reads that number by ONE SHARE for the whole Sankey: at 0 every band is drawn whole, at 1 each as strongly
 * as its points say. So pointing writes the numbers of the bands once, and the change itself is one number a
 * frame: no buffer is written while it eases, and none when the pointer leaves.
 */
export interface FadeShare {
  value: number
}

/** The name of the share in the program of the material. */
const SHARE = 'sankeyFade'

/** Where the plain material multiplies its colour by the colour of the point, all four numbers of it. */
const WHOLE_COLOUR = '#include <color_fragment>'

/** Makes a material of bands read how strongly each point is drawn by this share, in a program of its own. The material says the share as `userData.fade`. */
export function fadesByPoint(material: MeshBasicMaterial, fade: FadeShare): void {
  if (material.userData.fade === fade) return
  material.userData.fade = fade
  material.onBeforeCompile = (shader) => {
    shader.uniforms[SHARE] = fade
    shader.fragmentShader = `uniform float ${SHARE};\n${shader.fragmentShader.replace(WHOLE_COLOUR, `diffuseColor.rgb *= vColor.rgb;\n\tdiffuseColor.a *= mix( 1.0, vColor.a, ${SHARE} );`)}`
  }
  material.customProgramCacheKey = () => SHARE
  material.needsUpdate = true
}

/**
 * The share one frame on, `seconds` after it was `share`: evenly toward 1 while something is pointed at and
 * toward 0 once nothing is, in the time that the picture gives the change; at once for a person who asked for
 * less motion.
 */
export function fadeAfter(share: number, toward: 0 | 1, seconds: number, lessMotion: boolean): number {
  if (lessMotion) return toward
  const step = seconds / SANKEY_PICTURE.fade.seconds
  return toward === 1 ? Math.min(1, share + step) : Math.max(0, share - step)
}
