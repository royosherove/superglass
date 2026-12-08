import {
  BufferAttribute,
  DynamicDrawUsage,
  IcosahedronGeometry,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  InstancedMesh,
  Mesh,
  ShaderMaterial,
} from 'three'
import { createPacketBuffers } from './packetBuffers'
import type { DrawCounts, PacketBuffers } from './packetBuffers'

/**
 * The two draw calls that show every packet in the scene:
 * - one InstancedMesh of small unlit spheres (the packets themselves), and
 * - one mesh of camera-facing sprites (each packet's halo, rim and trail).
 * Both read straight from the arrays `writePackets` fills.
 */
export interface PacketMeshes {
  buffers: PacketBuffers
  spheres: InstancedMesh
  glow: Mesh
  /** Tells the GPU how much of the freshly written buffers to take and draw. */
  show: (counts: DrawCounts) => void
  dispose: () => void
}

/** Glow sprites are drawn after everything else that is see-through, so sheets and zones do not wash them out. */
const GLOW_RENDER_ORDER = 50

/** Spheres come just before them: they have to be there for a halo to wrap around. */
const SPHERE_RENDER_ORDER = GLOW_RENDER_ORDER - 1

// Unlit, with a colour and an opacity of its own per packet: a packet on a layer that is turning into a ghost
// is really see-through, not painted in a paler colour (which is what made a small one vanish on a light sheet).
const SPHERE_VERTEX = /* glsl */ `
  attribute float opacity; // per packet; its colour is the mesh's own per-instance colour (linear rgb)
  varying vec4 vTint;

  void main() {
    vTint = vec4(instanceColor, opacity);
    gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
  }
`

const SPHERE_FRAGMENT = /* glsl */ `
  varying vec4 vTint;

  void main() {
    gl_FragColor = vTint;
    #include <colorspace_fragment>
  }
`

const GLOW_VERTEX = /* glsl */ `
  attribute vec4 center; // position, radius (negative: a crisp disc instead of a soft glow)
  attribute vec4 tint;   // linear rgb, opacity
  varying vec2 vOffset;
  varying vec4 vTint;
  varying float vCrisp;

  void main() {
    vOffset = position.xy;
    vTint = tint;
    vCrisp = center.w < 0.0 ? 1.0 : 0.0;
    // Through the model matrix, like the spheres: the stage scales its whole content while a diagram bursts
    // open or shrinks away, and a halo has to stay on its packet (and stay in proportion to it) meanwhile.
    vec4 viewPosition = modelViewMatrix * vec4(center.xyz, 1.0);
    float scale = length(modelMatrix[0].xyz);
    // Offset the corner in view space: the sprite faces the camera whatever the projection.
    viewPosition.xy += position.xy * abs(center.w) * scale;
    gl_Position = projectionMatrix * viewPosition;
  }
`

const GLOW_FRAGMENT = /* glsl */ `
  varying vec2 vOffset;
  varying vec4 vTint;
  varying float vCrisp;

  void main() {
    float d = dot(vOffset, vOffset);
    if (d >= 1.0) discard;
    // (1 - r²)²: brightest in the middle, and flat at the rim so sprites melt into each other.
    float soft = (1.0 - d) * (1.0 - d);
    // A crisp disc is even all the way out, with only its edge feathered so it is not jagged.
    float crisp = 1.0 - smoothstep(0.8, 1.0, d);
    gl_FragColor = vec4(vTint.rgb, vTint.a * mix(soft, crisp, vCrisp));
    #include <colorspace_fragment>
  }
`

function noRaycast(): void {
  /* packets are scenery: the pointer goes straight through them */
}

function dynamic(array: Float32Array, itemSize: number): InstancedBufferAttribute {
  const attribute = new InstancedBufferAttribute(array, itemSize)
  attribute.setUsage(DynamicDrawUsage)
  return attribute
}

/** Marks the first `count` items of an attribute for upload (and only those: the rest is stale anyway). */
function upload(attribute: BufferAttribute, count: number): void {
  attribute.clearUpdateRanges()
  attribute.addUpdateRange(0, count * attribute.itemSize)
  attribute.needsUpdate = true
}

export function createPacketMeshes(capacity: number): PacketMeshes {
  const buffers = createPacketBuffers(capacity)

  // Unlit and not tone-mapped: a packet shows its exact colour on any background, like a small light.
  // Round enough to stay round when zoomed right in; coarser once the cap allows crowds, where each one is small.
  const sphereGeometry = new IcosahedronGeometry(1, capacity <= 1024 ? 4 : capacity <= 4096 ? 3 : 2)
  const sphereMaterial = new ShaderMaterial({
    vertexShader: SPHERE_VERTEX,
    fragmentShader: SPHERE_FRAGMENT,
    toneMapped: false,
  })
  const spheres = new InstancedMesh(sphereGeometry, sphereMaterial, capacity)
  const matrices = dynamic(buffers.matrices, 16)
  const colors = dynamic(buffers.colors, 3)
  const alphas = dynamic(buffers.alphas, 1)
  spheres.instanceMatrix = matrices
  spheres.instanceColor = colors
  sphereGeometry.setAttribute('opacity', alphas)
  spheres.renderOrder = SPHERE_RENDER_ORDER
  spheres.count = 0
  spheres.visible = false
  // The instances move every frame, so a bounding volume computed once would cull them wrongly.
  spheres.frustumCulled = false
  spheres.matrixAutoUpdate = false
  spheres.raycast = noRaycast

  const glowGeometry = new InstancedBufferGeometry()
  glowGeometry.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3))
  glowGeometry.setIndex([0, 1, 2, 0, 2, 3])
  const centers = dynamic(buffers.glowCenters, 4)
  const tints = dynamic(buffers.glowTints, 4)
  glowGeometry.setAttribute('center', centers)
  glowGeometry.setAttribute('tint', tints)
  glowGeometry.instanceCount = 0
  const glowMaterial = new ShaderMaterial({
    vertexShader: GLOW_VERTEX,
    fragmentShader: GLOW_FRAGMENT,
    transparent: true,
    depthWrite: false,
    toneMapped: false,
  })
  const glow = new Mesh(glowGeometry, glowMaterial)
  glow.visible = false
  glow.frustumCulled = false
  glow.matrixAutoUpdate = false
  glow.renderOrder = GLOW_RENDER_ORDER
  glow.raycast = noRaycast

  return {
    buffers,
    spheres,
    glow,
    show(counts) {
      spheres.count = counts.spheres
      spheres.visible = counts.spheres > 0
      if (counts.spheres > 0) {
        upload(matrices, counts.spheres)
        upload(colors, counts.spheres)
        upload(alphas, counts.spheres)
      }
      // Solid packets are drawn with everything else that is solid, exactly as they always were. Only while
      // some are see-through does the whole lot move to the see-through pass, late enough to show over sheets.
      sphereMaterial.transparent = counts.faint > 0
      glowGeometry.instanceCount = counts.glows
      glow.visible = counts.glows > 0
      if (counts.glows > 0) {
        upload(centers, counts.glows)
        upload(tints, counts.glows)
      }
    },
    dispose() {
      // Frees the per-instance buffers, which belong to the mesh rather than to its geometry.
      spheres.dispose()
      sphereGeometry.dispose()
      sphereMaterial.dispose()
      glowGeometry.dispose()
      glowMaterial.dispose()
    },
  }
}
