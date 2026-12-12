import { BufferAttribute, CanvasTexture, DynamicDrawUsage, InstancedBufferAttribute, InstancedBufferGeometry, LinearFilter, Mesh, ShaderMaterial, SRGBColorSpace, Vector2 } from 'three'
import type { Vector3 } from 'three'
import type { ID } from '../../model/types'
import { stageFrame } from '../factory/frame'
import type { Box } from '../factory/plateLayout'
import { paintPennant } from './flagPaint'
import { CHANGE_FLAG_ORDER, FLAG_SIZE, FLAG_TIMES, MOST_FLAGS, POLE_FOOT } from './flagStands'
import type { FlagPlace } from './flagStands'

/**
 * Every flag of a drawing as ONE object of the scene and ONE draw call: an instanced quad, each instance
 * pinned by the graphics card to its own point of the diagram and measured in pixels of the stage, all showing
 * the one painted picture. Sixty flags cost what one costs.
 *
 * A plate (../factory/plate.ts) pins a quad and shows a painted canvas in the same way, for one quad with one
 * anchor: the two shaders here say that pinning and that showing for many anchors at once.
 */

const VERTEX = /* glsl */ `
  attribute vec4 stands;    // xyz: the point of the diagram the foot of the pole is pinned to. w: how many times its size the flag is drawn
  uniform vec2 size;        // of a flag, in pixels of the stage
  uniform vec2 foot;        // the point of the flag that is put there, 0..1 from its lower left corner
  uniform vec2 resolution;  // of the drawing buffer
  uniform float pixelRatio; // pixels of the drawing buffer for one pixel of the stage
  varying vec2 vUv;

  void main() {
    gl_Position = projectionMatrix * modelViewMatrix * vec4(stands.xyz, 1.0);
    gl_Position.xy += (position.xy - foot) * size * stands.w * (2.0 * pixelRatio / resolution) * gl_Position.w;
    vUv = position.xy;
  }
`

const FRAGMENT = /* glsl */ `
  uniform sampler2D map;
  varying vec2 vUv;

  void main() {
    // The canvas is uploaded with its colours already multiplied by their alpha: the smoothed rim picks up no dark fringe.
    vec4 texel = texture2D(map, vUv);
    if (texel.a < 0.003) discard;
    gl_FragColor = vec4(texel.rgb / texel.a, texel.a);
    #include <colorspace_fragment>
    gl_FragColor.rgb *= gl_FragColor.a;
  }
`

/** The name by which the one object of the flags is found in the scene. */
export const FLAGS_NAME = 'change-flags'

/** How many numbers say where one flag stands: its point of the diagram and how far it has grown. */
const STANDS = 4

/** One flag as a drawing has it: its shape, which of its places it took, and the room it takes on the page in pixels of the stage (null where its foot is behind the eye). */
export interface FlagDrawn {
  shape: ID
  place: FlagPlace
  box: Box | null
}

export interface FlagMesh {
  mesh: Mesh
  /** Paints the one picture, once for a resolution (canvas pixels for one pixel of the stage). */
  paint: (resolution: number) => void
  /** Forgets what was painted: the next painting is done whatever its resolution. */
  forget: () => void
  /** Pins the flag at this place of the list to a point of the diagram, drawn `grown` times its size about its foot. */
  stand: (at: number, foot: Vector3, grown: number) => void
  /** Draws as many flags of the list as this drawing has, and says them for whoever looks (`userData.flags`). */
  show: (drawn: readonly FlagDrawn[]) => void
  dispose: () => void
}

function noRaycast(): void {
  /* a flag takes no press: the pointer goes through to what lies under it */
}

export function createFlagMesh(): FlagMesh {
  const canvas = document.createElement('canvas')
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  texture.premultiplyAlpha = true
  texture.generateMipmaps = false
  texture.minFilter = LinearFilter
  texture.magFilter = LinearFilter

  const stands = new InstancedBufferAttribute(new Float32Array(MOST_FLAGS * STANDS), STANDS)
  stands.setUsage(DynamicDrawUsage)
  const geometry = new InstancedBufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(new Float32Array([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0]), 3))
  geometry.setIndex([0, 1, 2, 0, 2, 3])
  geometry.setAttribute('stands', stands)
  geometry.instanceCount = 0

  const material = new ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    uniforms: {
      map: { value: texture },
      size: { value: new Vector2(FLAG_SIZE.width, FLAG_SIZE.height) },
      foot: { value: new Vector2(POLE_FOOT.x / FLAG_SIZE.width, 1 - POLE_FOOT.y / FLAG_SIZE.height) },
      resolution: stageFrame.resolution,
      pixelRatio: stageFrame.pixelRatio,
    },
    transparent: true,
    premultipliedAlpha: true,
    depthWrite: false,
    depthTest: false,
    toneMapped: false,
  })

  const mesh = new Mesh(geometry, material)
  mesh.name = FLAGS_NAME
  // Placed in the vertex shader: the quad's own bounds say nothing about where the flags are drawn.
  mesh.frustumCulled = false
  mesh.matrixAutoUpdate = false
  mesh.renderOrder = CHANGE_FLAG_ORDER
  mesh.raycast = noRaycast

  let painted = 0
  return {
    mesh,
    paint(resolution) {
      if (painted === resolution) return
      painted = resolution
      const wide = FLAG_SIZE.width * resolution
      const high = FLAG_SIZE.height * resolution
      if (canvas.width !== wide || canvas.height !== high) {
        canvas.width = wide
        canvas.height = high
        // A texture keeps the size it was first given on the graphics card: another size is another texture.
        texture.dispose()
      }
      const context = canvas.getContext('2d')
      if (!context) return
      context.setTransform(1, 0, 0, 1, 0, 0)
      context.clearRect(0, 0, wide, high)
      context.setTransform(FLAG_TIMES * resolution, 0, 0, FLAG_TIMES * resolution, 0, 0)
      paintPennant(context)
      texture.needsUpdate = true
    },
    forget() {
      painted = 0
    },
    stand(at, foot, grown) {
      stands.setXYZW(at, foot.x, foot.y, foot.z, grown)
      stands.needsUpdate = true
    },
    show(drawn) {
      geometry.instanceCount = drawn.length
      mesh.userData.flags = drawn
    },
    dispose() {
      geometry.dispose()
      material.dispose()
      texture.dispose()
    },
  }
}
