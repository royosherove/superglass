import { BufferAttribute, BufferGeometry, Color, DynamicDrawUsage, InstancedBufferAttribute, InstancedMesh, ShaderMaterial } from 'three'
import type { Camera, OrthographicCamera } from 'three'
import type { RoutedEdge } from '../../geometry/routeTypes'
import type { Flowing } from '../../hoverFlow/flowing'
import { phaseAt } from '../../hoverFlow/pace'
import type { ArchDocument, ID, NodeItem } from '../../model/types'
import { worldPerPixel } from '../edges/screen'
import { stageFrame } from '../factory/frame'
import { NAME_ORDER } from '../names/nameRules'
import { noRaycast } from '../nodes/constants'
import { flowLines, placeDots, spaceDots } from './dots'
import type { FlowLine } from './dots'
import { RIM_PX, ROOM } from './figures'

/*
 * The dots that show on the drawing which way a shape's connectors carry, as ONE instanced mesh: one draw call
 * while a dot is alive and none while none is. Its `frame` is handed for which shape the way is shown now and
 * the camera; everything else it reads through what it was made with. It makes the list of the connectors
 * that carry only when the shape, the routes as they are drawn or the picture of a run changed, spaces the
 * dots anew only when the camera moved, and otherwise writes where each dot stands into buffers made once.
 */

/** The name of the mesh on the stage. */
export const FLOW_NAME = 'hover-flow'

/** Over the connectors and the shapes' marks, under the readable names, the tags and the work of a run. */
const FLOW_ORDER = NAME_ORDER - 2

/** What the mesh reads, each handed in. */
export interface FlowReads {
  /** The time now in milliseconds, by the clock that the beat is counted from. */
  clock: () => number
  /** Whether dots may be drawn at all. */
  drawn: () => boolean
  /** The drawing on the stage. */
  doc: () => ArchDocument
  /** The routes of its connectors as they are drawn: the same object for as long as none moved. */
  routes: (doc: ArchDocument) => ReadonlyMap<ID, RoutedEdge>
  /** Whether each shape is on the stage. Asked when a list is made. */
  onStage: (doc: ArchDocument) => (shape: NodeItem) => boolean
  /** Whether a connector wears the sign of what work waits for. Asked when a list is made. */
  wearsWait: (connector: ID) => boolean
  /** A number that changes whenever the picture of a run may have: a sign of a wait may have come or gone. */
  picture: () => number
}

/** What the mesh says of itself, as `userData.flow`: one object, written into. */
export interface FlowFigures {
  /** How many connectors have dots now. */
  connectors: number
  /** How many dots stand now. */
  dots: number
  /** How far the beat had gone at the last frame with dots, from 0 up to 1. */
  phase: number
  /** How many frames the dots asked for. */
  asked: number
  /** How many lists of connectors were made. */
  lists: number
  /** How long the last frame's own work took, in milliseconds. */
  ms: number
}

export interface FlowMesh {
  mesh: InstancedMesh<BufferGeometry, ShaderMaterial>
  /**
   * Writes one frame: the dots of `flowing` under `camera` on a stage `height` pixels high, or none where
   * nothing travels. Answers whether a dot is alive: the caller then asks for the next frame.
   */
  frame(flowing: Flowing | null, camera: Camera, height: number): boolean
  dispose(): void
}

// A disc that faces the camera and keeps its size in pixels: the quad is laid out round the dot's place on the screen.
const VERTEX = /* glsl */ `
  uniform vec2 resolution;
  uniform float pixelRatio;
  uniform float rim;
  varying vec2 vAt;
  varying float vHalf;
  varying vec3 vInk;

  void main() {
    float size = instanceMatrix[0][0];
    vec4 place = projectionMatrix * modelViewMatrix * vec4(instanceMatrix[3].xyz, 1.0);
    vHalf = (size * 0.5 + rim) * pixelRatio;
    vAt = position.xy * vHalf;
    vInk = instanceColor;
    place.xy += vAt * 2.0 / resolution * place.w;
    gl_Position = size > 0.0 ? place : vec4(2.0, 2.0, 2.0, 1.0);
  }
`

const FRAGMENT = /* glsl */ `
  uniform vec3 ground;
  uniform float pixelRatio;
  uniform float rim;
  varying vec2 vAt;
  varying float vHalf;
  varying vec3 vInk;

  void main() {
    float reach = length(vAt);
    float alpha = 1.0 - smoothstep(vHalf - 1.0, vHalf, reach);
    if (alpha <= 0.0) discard;
    float core = vHalf - rim * pixelRatio;
    gl_FragColor = vec4(mix(vInk, ground, smoothstep(core - 0.5, core + 0.5, reach)), alpha);
    #include <colorspace_fragment>
  }
`

const NO_LINES: readonly FlowLine[] = []

/** Marks the first `count` items of an attribute for upload, and only those. */
function upload(attribute: BufferAttribute, count: number): void {
  attribute.clearUpdateRanges()
  attribute.addUpdateRange(0, count * attribute.itemSize)
  attribute.needsUpdate = true
}

/** True for a camera with no lens that looks straight down: there a line is seen by the ground it covers. */
function seesThePlan(camera: Camera): boolean {
  return (camera as OrthographicCamera).isOrthographicCamera === true && camera.matrixWorld.elements[9] >= 0.999
}

export function createFlowMesh(reads: FlowReads): FlowMesh {
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3))
  geometry.setIndex([0, 1, 2, 0, 2, 3])
  const ground = new Color()
  const material = new ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    uniforms: { resolution: stageFrame.resolution, pixelRatio: stageFrame.pixelRatio, rim: { value: RIM_PX }, ground: { value: ground } },
    transparent: true,
    depthWrite: false,
    toneMapped: false,
  })
  const mesh = new InstancedMesh(geometry, material, ROOM)
  mesh.name = FLOW_NAME
  mesh.instanceMatrix.setUsage(DynamicDrawUsage)
  mesh.instanceColor = new InstancedBufferAttribute(new Float32Array(ROOM * 3), 3)
  mesh.renderOrder = FLOW_ORDER
  mesh.count = 0
  mesh.visible = false
  // The dots move at every frame, so a bounding volume reckoned once would cull them wrongly.
  mesh.frustumCulled = false
  mesh.matrixAutoUpdate = false
  mesh.raycast = noRaycast
  const flow: FlowFigures = { connectors: 0, dots: 0, phase: 0, asked: 0, lists: 0, ms: 0 }
  mesh.userData.flow = flow

  const places = mesh.instanceMatrix.array as Float32Array
  const colours = mesh.instanceColor!.array as Float32Array
  /** What the list was made for, and the list. */
  let listedFor: Flowing | null = null
  let listedRoutes: ReadonlyMap<ID, RoutedEdge> | null = null
  let listedPicture = 0
  let lines = NO_LINES
  let inks: Color[] = []
  let slots = 0
  /** The camera the dots are spaced for: its two matrices and the height of the stage. */
  const spacedFor = new Float64Array(33)
  let lens: Camera | null = null
  let stageHeight = 0
  const at = { x: 0, y: 0, z: 0 }
  const perPixel = (x: number, y: number, z: number): number => {
    at.x = x
    at.y = y
    at.z = z
    return lens ? worldPerPixel(lens, stageHeight, at) : 0
  }

  /** True when the camera or the stage's height is not what the dots were spaced for; it is remembered. */
  function cameraMoved(camera: Camera, height: number): boolean {
    let moved = spacedFor[32] !== height
    spacedFor[32] = height
    const view = camera.matrixWorldInverse.elements
    const cast = camera.projectionMatrix.elements
    for (let i = 0; i < 16; i++) {
      if (spacedFor[i] !== view[i] || spacedFor[16 + i] !== cast[i]) moved = true
      spacedFor[i] = view[i]
      spacedFor[16 + i] = cast[i]
    }
    return moved
  }

  function list(flowing: Flowing, doc: ArchDocument, routes: ReadonlyMap<ID, RoutedEdge>, picture: number): void {
    lines = flowLines(doc, flowing.of.shape, routes, reads.onStage(doc), reads.wearsWait)
    inks = lines.map((line) => new Color(line.color))
    ground.set(doc.settings.background)
    listedFor = flowing
    listedRoutes = routes
    listedPicture = picture
    flow.lists++
  }

  /** Spaces the dots for the camera and gives every slot the colour of its line. */
  function space(camera: Camera, height: number): void {
    lens = camera
    stageHeight = height
    slots = spaceDots(lines, perPixel, seesThePlan(camera))
    let connectors = 0
    lines.forEach((line, i) => {
      if (line.slots > 0) connectors++
      for (let slot = line.first; slot < line.first + line.slots; slot++) inks[i].toArray(colours, slot * 3)
    })
    flow.connectors = connectors
    upload(mesh.instanceColor!, slots)
  }

  /** No dot: the mesh is hidden and the list forgotten. */
  function rest(): boolean {
    if (listedFor === null) return false
    listedFor = null
    listedRoutes = null
    lines = NO_LINES
    inks = []
    mesh.visible = false
    mesh.count = 0
    flow.connectors = 0
    flow.dots = 0
    return false
  }

  return {
    mesh,
    frame(flowing, camera, height) {
      if (!flowing || !flowing.travel || !reads.drawn()) return rest()
      const began = reads.clock()
      const doc = reads.doc()
      const routes = reads.routes(doc)
      const picture = reads.picture()
      const listed = flowing !== listedFor || routes !== listedRoutes || picture !== listedPicture
      if (listed) list(flowing, doc, routes, picture)
      if (cameraMoved(camera, height) || listed) space(camera, height)
      flow.phase = phaseAt(began, flowing.since)
      flow.dots = placeDots(lines, flow.phase, places)
      mesh.count = slots
      upload(mesh.instanceMatrix, slots)
      mesh.visible = flow.dots > 0
      flow.ms = reads.clock() - began
      if (!mesh.visible) return false
      flow.asked++
      return true
    },
    dispose() {
      geometry.dispose()
      material.dispose()
    },
  }
}
