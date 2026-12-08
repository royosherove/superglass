import * as THREE from 'three'
import type { ShadowVolume } from './bounds'

/**
 * The stage's light: designed so fills stay true to the colours people picked.
 *
 * With no tone mapping, a perfectly matte surface shows  colour × (light reaching it) / π.  The lights below are
 * balanced so that an upward-facing surface receives exactly π: a top face is its fill colour in the 2D view and
 * in 3D alike. The vertical faces receive less, each side a different amount, which is what makes a box read as a
 * solid from any direction:
 *
 *   top 100 % · south 72 % · west 58 % · east 46 % · north 35 % · underside 31 %   (linear; lighter on screen)
 *
 * A slope that leans toward the key light catches a little more than a flat top (up to 111 %): the highlight on the
 * shoulder of a pipe or on a bevel.
 *
 * Three directional lights share the work:
 * - the key, from the upper left of the default 3D view (the south-west), models the shapes;
 * - the fill, from the east, opens up the faces the key cannot reach;
 * - the overhead light, almost straight down, is the only one that casts shadows. Shadows therefore fall nearly
 *   under what casts them: a shape on an upper layer marks the spot it hovers over instead of throwing a blob far
 *   across the sheet below, and a shadowed top face loses only a sixth of its light.
 */

/** Unit vector pointing from the scene toward the key light: 47° off vertical, from the south-south-west. */
export const KEY_DIRECTION = new THREE.Vector3(-0.388, 0.68, 0.6225).normalize()
/** Unit vector pointing toward the fill light: from the east, 48° up. */
export const FILL_DIRECTION = new THREE.Vector3(0.743, 0.669, 0).normalize()
/** Unit vector pointing toward the overhead light: 15° off vertical, leaning the same way as the key. */
export const OVERHEAD_DIRECTION = new THREE.Vector3(-0.137, 0.966, 0.2195).normalize()

/** The balance described above, before `MATTE_GAIN`. */
const KEY = 1.685
const FILL = 0.452
const OVERHEAD = 0.5
const SKY = 0.662
const GROUND = 0.43
/** Whatever is left for an upward face to receive exactly π in total. */
const AMBIENT = Math.PI - SKY - KEY * KEY_DIRECTION.y - FILL * FILL_DIRECTION.y - OVERHEAD * OVERHEAD_DIRECTION.y

/**
 * Shapes are drawn with three.js's physically based material, which hands a few percent of the incoming light to
 * a specular layer even at full roughness (measured: a white top face came out at 97.35 % under a balance that
 * gives a perfectly matte one 100 %). Every light is turned up by that much, so white reads as white.
 */
export const MATTE_GAIN = 1 / 0.9735

export const KEY_INTENSITY = KEY * MATTE_GAIN
export const FILL_INTENSITY = FILL * MATTE_GAIN
export const OVERHEAD_INTENSITY = OVERHEAD * MATTE_GAIN
/** Hemisphere light: what comes from the sky and what bounces back up from below. */
export const SKY_INTENSITY = SKY * MATTE_GAIN
export const GROUND_INTENSITY = GROUND * MATTE_GAIN
export const AMBIENT_INTENSITY = AMBIENT * MATTE_GAIN

/**
 * The fraction of its own colour (linear) that a perfectly matte surface with the given unit normal shows under the
 * balance above (without `MATTE_GAIN`). `inShadow` = something stands between it and the overhead light.
 */
export function shade(nx: number, ny: number, nz: number, inShadow = false): number {
  const dot = (d: THREE.Vector3) => Math.max(0, nx * d.x + ny * d.y + nz * d.z)
  const hemisphere = GROUND + (SKY - GROUND) * (0.5 * ny + 0.5)
  const overhead = inShadow ? 0 : OVERHEAD * dot(OVERHEAD_DIRECTION)
  return (AMBIENT + hemisphere + KEY * dot(KEY_DIRECTION) + FILL * dot(FILL_DIRECTION) + overhead) / Math.PI
}

/** Side of the square shadow map, in texels. One map, one light: cheap. */
export const SHADOW_MAP_SIZE = 2048
/** Width of the soft edge of a shadow, in world units (as far as the map's resolution allows). */
const SHADOW_SOFTNESS = 3
/** The shadow camera's frame moves in steps of this many world units, so shadows do not shimmer while shapes are dragged. */
const SHADOW_SNAP = 64

const point = new THREE.Vector3()

/** Stands in for the content when nothing visible can cast a shadow: the light still has to come from its direction. */
const NOTHING: ShadowVolume = { casters: [new THREE.Vector3(-1, 0, -1), new THREE.Vector3(1, 1, 1)], floor: 0 }

/**
 * Points the overhead light at the content and fits its shadow camera around it: wide enough for every caster,
 * deep enough to reach the lowest sheet a shadow can land on.
 */
export function aimOverheadLight(light: THREE.DirectionalLight, volume: ShadowVolume = NOTHING): void {
  const shadow = light.shadow
  const camera = shadow.camera
  const snap = (v: number) => Math.round(v / SHADOW_SNAP) * SHADOW_SNAP

  const box = new THREE.Box3().setFromPoints(volume.casters)
  const centre = box.getCenter(new THREE.Vector3())
  centre.set(snap(centre.x), snap(centre.y), snap(centre.z))
  const radius = box.getSize(point).length() / 2 + SHADOW_SNAP

  light.target.position.copy(centre)
  // The target is not in the scene graph, so nothing else refreshes its world matrix.
  light.target.updateMatrixWorld()
  light.position.copy(centre).addScaledVector(OVERHEAD_DIRECTION, radius + 200)
  light.updateMatrixWorld()

  // Measure the casters in the shadow camera's own axes (three.js poses that camera the same way when it renders).
  camera.position.copy(light.position)
  camera.lookAt(centre)
  camera.updateMatrixWorld()
  let minX = Infinity
  let maxX = -Infinity
  let minY = Infinity
  let maxY = -Infinity
  let near = Infinity
  let far = -Infinity
  for (const corner of volume.casters) {
    point.copy(corner).applyMatrix4(camera.matrixWorldInverse)
    minX = Math.min(minX, point.x)
    maxX = Math.max(maxX, point.x)
    minY = Math.min(minY, point.y)
    maxY = Math.max(maxY, point.y)
    near = Math.min(near, -point.z)
    // Where this corner's shadow touches the lowest floor: the far plane has to reach it.
    const drop = Math.max(0, corner.y - volume.floor) / OVERHEAD_DIRECTION.y
    point.copy(corner).addScaledVector(OVERHEAD_DIRECTION, -drop).applyMatrix4(camera.matrixWorldInverse)
    far = Math.max(far, -point.z)
  }
  const margin = SHADOW_SOFTNESS * 4
  camera.left = Math.floor((minX - margin) / SHADOW_SNAP) * SHADOW_SNAP
  camera.right = Math.ceil((maxX + margin) / SHADOW_SNAP) * SHADOW_SNAP
  camera.bottom = Math.floor((minY - margin) / SHADOW_SNAP) * SHADOW_SNAP
  camera.top = Math.ceil((maxY + margin) / SHADOW_SNAP) * SHADOW_SNAP
  camera.near = Math.max(1, near - 50)
  camera.far = far + 50
  camera.updateProjectionMatrix()

  const texel = Math.max(camera.right - camera.left, camera.top - camera.bottom) / shadow.mapSize.x
  shadow.radius = THREE.MathUtils.clamp(SHADOW_SOFTNESS / texel, 1, 4)
  // Bias is in units of the depth range; keep it at about half a world unit whatever the range is.
  shadow.bias = -0.5 / (camera.far - camera.near)
  shadow.normalBias = texel * 1.5
}
