import { BufferGeometry, Color as Paint, DoubleSide, Float32BufferAttribute, Mesh, ShaderMaterial, Sphere, Vector3, Vector4 } from 'three'
import { TONE_COLORS } from '../../model/factory'
import type { Color, Vec2 } from '../../model/types'
import { stageFrame } from '../factory/frame'
import type { Box } from '../factory/plateLayout'
import {
  noRaycast,
  OWN_WORK_RING_PX,
  RING_GAP_PX,
  RING_LIFT,
  RING_LINE_PX,
  RING_ORDER,
  ROOM_NAME_AIR_PX,
  ROOM_RING_LEAST_PX,
  ROOM_RING_PX,
  ROOM_RING_STAGE_PX,
  SELECTED_LINE_PX,
  WORK_NAME_OUTLINE_PX,
  WORK_RING_FOOT,
  WORK_RING_HAIRLINE_PX,
  WORK_RING_PX,
  WORK_WASH,
  WORK_WASH_ORDER,
} from './constants'
import { NAMES_KEPT_OFF, namesKeptOff } from './offNames'
import { markOnShape } from './onShape'

/**
 * The ring of a lens (docs/design/ai-factory-spec.md 2.7, 6.2): a line round a shape in the colour of its group.
 *
 * It follows the shape's footprint on the plane the shape stands on, and it is measured in pixels of the stage:
 * `RING_LINE_PX` wide at any zoom, in the flat and the 3D view, and always the same few pixels outside the
 * footprint, so that it never lies on the selection outline, which runs on the footprint itself.
 *
 * Both are the graphics card's work. The mesh holds the footprint and nothing else: every point of it twice,
 * once for each edge of the ring, with the points before and after it. The vertex shader finds where the three
 * are on screen, and moves the point out, square to the outline as the screen shows it, by the distance of its
 * edge. A corner is mitred, so the ring is one band that nowhere lies on itself: a ring that has stepped back
 * is evenly faint, with no beads at its corners. Nothing is worked out again when the camera moves.
 *
 * Unlike the marks of the pointer and of the selection it is part of the picture: it is hidden by what stands
 * in front of it, it is drawn in a capture, and work travels over it.
 */

/** A corner sharper than this is cut short rather than mitred to its full length (the cosine of half its turn). */
const MITRE_LEAST = 0.25

/** How far outside the footprint the two edges of the ring run, in pixels of the stage. */
export const RING_INNER_PX = SELECTED_LINE_PX / 2 + RING_GAP_PX
export const RING_OUTER_PX = RING_INNER_PX + RING_LINE_PX

/** Where the two edges of a ring run: how far outside the footprint, in pixels of the stage. */
export interface RingBand {
  inner: number
  outer: number
}

/** The band of a lens's ring: the same at any zoom and on any stage. */
export const LENS_BAND: RingBand = Object.freeze({ inner: RING_INNER_PX, outer: RING_OUTER_PX })

/**
 * The band of the ring round a shape that is lit while someone presents, on a stage `stageWidth` pixels wide
 * (constants.ts: `ROOM_RING_PX`). It begins outside the place of a lens's ring, the same gap further out, so a
 * shape that wears both shows two lines with the sheet between and the lit ring stays where it is when a lens
 * comes on.
 */
export function litBand(stageWidth: number): RingBand {
  const inner = RING_OUTER_PX + RING_GAP_PX
  const wide = stageWidth > 0 ? Math.max(ROOM_RING_LEAST_PX, (ROOM_RING_PX * stageWidth) / ROOM_RING_STAGE_PX) : ROOM_RING_LEAST_PX
  return { inner, outer: inner + wide }
}

/**
 * How far from its shape the name of a lit shape begins, in pixels of the stage, on a stage `stageWidth` pixels
 * wide: at the outer edge of the ring round the shape and a little air (constants.ts: `ROOM_NAME_AIR_PX`). The
 * one number for whoever writes a name beside a lit shape. The readable names (scene/names) are laid out in
 * pixels of the stage and read it as it is; the drawing's own name lies in the drawing's units and divides it by
 * the pixels a unit takes where it lies (NodeLabel.tsx).
 */
export function litNameClear(stageWidth: number): number {
  return litBand(stageWidth).outer + ROOM_NAME_AIR_PX
}

/** The name of the mesh of a lit shape's ring; a lens's is 'node-ring'. */
export const LIT_RING_NAME = 'node-lit-ring'

/** The name of the mesh of the ring round a shape at work. */
export const WORK_RING_NAME = 'node-work-ring'

/** The name of the mesh that draws the ground of a shape at work: it hangs under the mesh of that shape's ring. */
export const WORK_GROUND_NAME = 'node-work-ground'

/**
 * The colour of the ring round a shape at work: the tone of what goes well, in both interfaces. On a light
 * canvas it is deepened as a lens's ring is (NodeRing.tsx).
 */
export const WORK_RING_COLOR: Color = TONE_COLORS.good

/**
 * The band of the ring round a shape at work, on a stage `stageWidth` pixels wide, `beat` of the way from the
 * foot of its beat (0) to the top (1); `own`: the shape works on the piece of work in hand, and wears the wider
 * ring.
 *
 * THE ONE ORDER OF THE BANDS round a shape is lens, lit, work, and this ring takes the innermost place that is
 * free. Where the shape wears neither of the other two it begins where a lens's ring would; beside a lens's
 * ring it begins where the lit ring would, the same gap further out; round a lit shape it runs outside the lit
 * ring. So a shape that wears two or three of them shows as many lines, with the sheet between.
 */
export function workBand(stageWidth: number, lens: boolean, lit: boolean, own: boolean, beat: number): RingBand {
  const inner = lit ? litBand(stageWidth).outer + RING_GAP_PX : lens ? RING_OUTER_PX + RING_GAP_PX : RING_INNER_PX
  const { foot, top } = own ? OWN_WORK_RING_PX : WORK_RING_PX
  return { inner, outer: inner + foot + (top - foot) * beat }
}

/** How strong the ring round a shape at work is drawn, `beat` of the way from the foot of its beat to the top. */
export function workStrength(beat: number): number {
  return WORK_RING_FOOT + (1 - WORK_RING_FOOT) * beat
}

/** How strong the ground of a shape at work is washed where it is (onShape.ts), of its ring's strength, `beat` of the way from the foot of its beat to the top. */
export function workWash(beat: number): number {
  return WORK_WASH.foot + (WORK_WASH.top - WORK_WASH.foot) * beat
}

const VERTEX = /* glsl */ `
  uniform vec2 resolution;  // of the drawing buffer
  uniform float pixelRatio; // pixels of the drawing buffer for one pixel of the stage
  uniform float inner;      // from the footprint to the ring's inner edge, in pixels of the stage
  uniform float outer;      // and to its outer edge
  uniform float hairline;   // the hairline outside both edges, in pixels of the stage; 0 for a ring that has none
  attribute vec3 before;    // the point of the footprint before this one
  attribute vec3 after;     // and the one after it
  attribute float edge;     // 0 on the inner edge of the ring, 1 on the outer; on the shape's own ground -1 at its rim and -2 in its middle; on the outline round its name -3 on the inner edge and -4 on the outer
  varying float across;     // the same, for every pixel between the two; on the ground 0 at its rim to 1 in its middle
  varying float onGround;   // 1 on the shape's own ground, which lies inside the footprint and is moved by nothing
  varying float onName;     // 1 on the outline round the shape's own name
  #ifdef CLEAR_OF_NAMES
  uniform vec4 nameBox;     // where that name stands: left, top, right, bottom, in pixels of the stage, y down
  uniform float wash;
  #endif

  vec2 onScreen(vec4 clip) {
    return clip.xy / max(clip.w, 1e-6) * resolution * 0.5;
  }

  void main() {
    vec4 view = modelViewMatrix * vec4(position, 1.0);
    vec4 clip = projectionMatrix * view;
    vec2 here = onScreen(clip);
    vec2 a = here - onScreen(projectionMatrix * modelViewMatrix * vec4(before, 1.0));
    vec2 b = onScreen(projectionMatrix * modelViewMatrix * vec4(after, 1.0)) - here;
    float la = length(a);
    float lb = length(b);
    // Two points of the footprint may fall on one pixel when the view is far out: go by the other side then.
    vec2 da = la > 1e-5 ? a / la : (lb > 1e-5 ? b / lb : vec2(1.0, 0.0));
    vec2 db = lb > 1e-5 ? b / lb : da;
    // The footprint runs clockwise as seen from above, so outside is on the left of the way it runs; seen
    // from below it is on the right.
    vec3 up = normalMatrix * vec3(0.0, 1.0, 0.0);
    bool lens = projectionMatrix[2][3] == -1.0;
    float above = lens ? -dot(up, view.xyz) : up.z;
    float turn = above < 0.0 ? -1.0 : 1.0;
    vec2 na = vec2(-da.y, da.x) * turn;
    vec2 nb = vec2(-db.y, db.x) * turn;
    vec2 mitre = na + nb;
    float lm = length(mitre);
    mitre = lm > 1e-4 ? mitre / lm : na;
    float reach = 1.0 / max(dot(mitre, na), ${MITRE_LEAST.toFixed(2)});
    // A hairline lies outside the ring's colour on both sides: the colour keeps its band.
    float pixels = edge < 0.0 ? 0.0 : (mix(inner, outer, edge) + (edge * 2.0 - 1.0) * hairline) * pixelRatio * reach;
    clip.xy += mitre * pixels / (resolution * 0.5) * clip.w;
    across = edge < -1.5 ? 1.0 : max(edge, 0.0);
    onGround = edge < 0.0 && edge > -2.5 ? 1.0 : 0.0;
    onName = 0.0;
    #ifdef CLEAR_OF_NAMES
    if (edge < -2.5) {
      // The outline round the name lies on the stage itself, in front of everything of the drawing: a corner of the
      // name's box (the vertex says which, 0 or 1 each way) moved outwards. It is as wide as the wash is strong: both
      // go by the one beat.
      float beat = clamp((wash - ${WORK_WASH.foot.toFixed(3)}) / ${(WORK_WASH.top - WORK_WASH.foot).toFixed(3)}, 0.0, 1.0);
      float line = edge < -3.5 ? mix(${WORK_NAME_OUTLINE_PX.foot.toFixed(1)}, ${WORK_NAME_OUTLINE_PX.top.toFixed(1)}, beat) : 0.0;
      vec2 at = (mix(nameBox.xy, nameBox.zw, position.xz) + (position.xz * 2.0 - 1.0) * (${WORK_NAME_OUTLINE_PX.gap.toFixed(1)} + line)) * pixelRatio / resolution;
      clip = vec4(at.x * 2.0 - 1.0, 1.0 - at.y * 2.0, -0.999, 1.0);
      onName = 1.0;
    }
    #endif
    gl_Position = clip;
  }
`

const FRAGMENT = /* glsl */ `
  uniform vec3 color;
  uniform vec3 ink;        // the colour of the hairline
  uniform float opacity;
  uniform float inner;
  uniform float outer;
  uniform float hairline;
  uniform float wash;      // how strong the shape's own ground is washed, of the ring's strength
  uniform float washWhole; // 1: the wash is drawn where the names stand too, under their letters (onShape.ts)
  varying float across;
  varying float onGround;
  varying float onName;
  #ifdef CLEAR_OF_NAMES
  uniform vec2 resolution;
  uniform float pixelRatio;
  uniform vec4 names[${NAMES_KEPT_OFF}]; // where the readable names stand: left, top, right, bottom, in pixels of the stage, y down
  uniform int nameCount;                 // how many of them count
  #endif

  void main() {
    bool ground = onGround > 0.5;
    bool name = onName > 0.5;
    #ifdef CLEAR_OF_NAMES
    // A ring of work is not drawn where a name stands (offNames.ts): nor is the outline round its shape's own name,
    // which runs just outside the air that name keeps and gives way to every other name (ownName.ts).
    vec2 at = vec2(gl_FragCoord.x, resolution.y - gl_FragCoord.y) / pixelRatio;
    for (int k = 0; k < ${NAMES_KEPT_OFF}; k++) {
      if (k >= nameCount || (ground && washWhole > 0.5)) break;
      if (at.x > names[k].x && at.y > names[k].y && at.x < names[k].z && at.y < names[k].w) discard;
    }
    #endif
    // Pixels of the stage from the nearer edge of the whole band, hairlines included.
    float fromEdge = min(across, 1.0 - across) * (outer - inner + 2.0 * hairline);
    // The ground wears the ring's hairline along its rim, so that a green shape washed green is told too.
    if (ground) fromEdge = across / max(fwidth(across), 1e-6);
    gl_FragColor = vec4(fromEdge < hairline && !name ? ink : color, ground && fromEdge >= hairline ? opacity * wash : opacity);
    #include <colorspace_fragment>
  }
`

/** World units allowed round a footprint for its ring when deciding whether it is in the picture at all. */
const RING_REACH = 96

/** True when an outline that runs clockwise never turns left: it has no dent. */
function convex(points: readonly Vec2[]): boolean {
  const n = points.length
  for (let k = 0; k < n; k++) {
    const a = points[k]
    const b = points[(k + 1) % n]
    const c = points[(k + 2) % n]
    if ((b.x - a.x) * (c.z - b.z) - (b.z - a.z) * (c.x - b.x) < -1e-9) return false
  }
  return true
}

/** The corners of the hull of some points, in the order the hull runs. */
function hullRound(points: readonly Vec2[]): number[] {
  const order = points.map((_, k) => k).sort((a, b) => points[a].x - points[b].x || points[a].z - points[b].z)
  const turn = (o: number, a: number, b: number) =>
    (points[a].x - points[o].x) * (points[b].z - points[o].z) - (points[a].z - points[o].z) * (points[b].x - points[o].x)
  const half = (indices: readonly number[]): number[] => {
    const chain: number[] = []
    for (const k of indices) {
      while (chain.length >= 2 && turn(chain[chain.length - 2], chain[chain.length - 1], k) <= 0) chain.pop()
      chain.push(k)
    }
    chain.pop()
    return chain
  }
  return [...half(order), ...half(order.slice().reverse())]
}

/** Which points of an outline are corners of its hull, in the outline's own order. */
function hullCorners(points: readonly Vec2[]): number[] {
  return hullRound(points).sort((a, b) => a - b)
}

/**
 * The line a ring follows, running clockwise as seen from above: the footprint itself, or, for a footprint with
 * dents in it (a cloud, artwork with a part standing off), the band stretched round it, which goes straight
 * across each dent from one bulge to the next. Every point of it is a point of the footprint.
 *
 * A ring is a band a few pixels wide, a few pixels out, at whatever size the view shows the shape. It cannot
 * go into a dent narrower than itself and its distance on both sides: there it would fold over itself, more
 * the further out the view is. Stretched round the shape it is right at every zoom.
 * Empty for an outline with fewer than three distinct points.
 */
export function ringLine(footprint: readonly Vec2[]): Vec2[] {
  const points = clean(footprint)
  if (points.length < 3 || convex(points)) return points
  const corners = hullCorners(points)
  return corners.length < 3 ? points : corners.map((k) => points[k])
}

/**
 * The line a ring follows round several outlines at once: the band stretched round all of them. For a picture:
 * its marks go round the parts it paints (NodeHighlight), and paint may poke out of the footprint a little, so
 * the ring goes round the footprint and the parts together. It is then outside the selection outline wherever
 * that runs, by as many pixels at every zoom. Empty when the outlines hold fewer than three distinct points.
 */
export function ringRound(outlines: readonly (readonly Vec2[])[]): Vec2[] {
  const points: Vec2[] = []
  for (const outline of outlines) for (const p of outline) if (Number.isFinite(p.x) && Number.isFinite(p.z)) points.push(p)
  if (points.length < 3) return []
  return clean(hullRound(points).map((k) => points[k]))
}

/** The distinct points of an outline, running clockwise as seen from above; none when they are no outline. */
function clean(outline: readonly Vec2[]): Vec2[] {
  let points: Vec2[] = []
  for (const p of outline) {
    if (!Number.isFinite(p.x) || !Number.isFinite(p.z)) continue
    const last = points[points.length - 1]
    if (!last || Math.hypot(p.x - last.x, p.z - last.z) > 1e-6) points.push(p)
  }
  while (points.length > 1 && Math.hypot(points[0].x - points[points.length - 1].x, points[0].z - points[points.length - 1].z) <= 1e-6) points.pop()
  if (points.length < 3) return []
  // Shoelace in (x, z): positive is clockwise on screen in the flat view (x right, z down), which the shader assumes.
  let area = 0
  for (let k = 0; k < points.length; k++) {
    const a = points[k]
    const b = points[(k + 1) % points.length]
    area += a.x * b.z - b.x * a.z
  }
  if (area < 0) points = points.slice().reverse()
  return points
}

/**
 * The footprint as the ring's mesh holds it, lying at height `y` in the shape's own frame: two vertices for
 * every point (the ring's inner and outer edge), each with its neighbours, zipped into one closed band. Null
 * for an outline with fewer than three distinct points. The caller owns the geometry and must dispose it.
 *
 * `ground`: the mesh also holds the shape's own ground, the ring's line filled, lying at that height (the top
 * of the shape): one more vertex for every point and one in their middle, after the band's. And after those the
 * outline round the shape's own name, a band of eight vertices that the shader puts round a box of the stage.
 * Both are drawn only where they are asked for (`drawGround`): the mesh is given as the band alone, and the ground
 * is drawn by a mesh of its own, from these same points (`groundMesh`).
 */
export function ringGeometry(outline: readonly Vec2[], y: number, ground: number | null = null): BufferGeometry | null {
  const points = ringLine(outline)
  const n = points.length
  if (n < 3) return null
  const positions: number[] = []
  const before: number[] = []
  const after: number[] = []
  const edges: number[] = []
  // The outline round the name stands first, so that one range draws the band, the band and the ground, or all three.
  const indices: number[] = ground === null ? [] : nameOutlineIndices(3 * n + 1)
  let reach = 0
  for (let k = 0; k < n; k++) {
    const p = points[k]
    const a = points[(k + n - 1) % n]
    const b = points[(k + 1) % n]
    for (const edge of [0, 1]) {
      positions.push(p.x, y, p.z)
      before.push(a.x, y, a.z)
      after.push(b.x, y, b.z)
      edges.push(edge)
    }
    reach = Math.max(reach, Math.hypot(p.x, p.z))
    const next = (k + 1) % n
    indices.push(k * 2, k * 2 + 1, next * 2 + 1, k * 2, next * 2 + 1, next * 2)
  }
  if (ground !== null) {
    // The ring's line is a line with no dent (`ringLine`): a fan from its middle fills it.
    const middle = { x: 0, z: 0 }
    for (const p of points) {
      positions.push(p.x, ground, p.z)
      middle.x += p.x / n
      middle.z += p.z / n
    }
    positions.push(middle.x, ground, middle.z)
    for (let k = 0; k <= n; k++) {
      // Nothing moves these: the shader asks for no neighbour of theirs.
      before.push(0, 0, 0)
      after.push(0, 0, 0)
      edges.push(k < n ? -1 : -2)
    }
    for (let k = 0; k < n; k++) indices.push(2 * n + k, 2 * n + ((k + 1) % n), 3 * n)
    // The four corners of a box, round with the clock: which side of it each is on, 0 or 1 across and down.
    for (const [across, down] of [[0, 0], [1, 0], [1, 1], [0, 1]]) {
      for (const edge of [-3, -4]) {
        positions.push(across, 0, down)
        before.push(0, 0, 0)
        after.push(0, 0, 0)
        edges.push(edge)
      }
    }
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geometry.setAttribute('before', new Float32BufferAttribute(before, 3))
  geometry.setAttribute('after', new Float32BufferAttribute(after, 3))
  geometry.setAttribute('edge', new Float32BufferAttribute(edges, 1))
  geometry.setIndex(indices)
  geometry.setDrawRange(ground === null ? 0 : NAME_OUTLINE_INDICES, BAND_INDICES * n)
  geometry.userData.points = n
  // The ring is drawn a few pixels outside these points, however far out the view is: leave room for it, so
  // that a shape just off the edge of the picture does not take its ring with it.
  geometry.boundingSphere = new Sphere(new Vector3(0, y, 0), reach + RING_REACH + Math.abs((ground ?? y) - y))
  return geometry
}

/** The band of a ring is two triangles for every point of its line. */
const BAND_INDICES = 6

/** The outline round a name is a band round the four corners of a box: two triangles for each. */
const NAME_OUTLINE_INDICES = 4 * BAND_INDICES

/** That band, zipped as the ring's is, of the eight vertices from `first` on. */
function nameOutlineIndices(first: number): number[] {
  const indices: number[] = []
  for (let k = 0; k < 4; k++) {
    const here = first + 2 * k
    const next = first + 2 * ((k + 1) % 4)
    indices.push(here, here + 1, next + 1, here, next + 1, next)
  }
  return indices
}

/** How many points the line of a ring's mesh has: the first of its vertices are two for each, in the line's order. */
export function ringPoints(ring: RingMesh): number {
  return ring.geometry.userData.points as number
}

/** The mesh that draws the ground of a ring of work (`groundMesh`); none for a ring that washes no ground. */
export function ringGround(ring: RingMesh): RingMesh | undefined {
  return ring.children[0] as RingMesh | undefined
}

/** Has a geometry draw those of its triangles, where it does not already. */
function drawOnly(geometry: BufferGeometry, start: number, count: number): void {
  if (geometry.drawRange.start !== start || geometry.drawRange.count !== count) geometry.setDrawRange(start, count)
}

/**
 * Has a ring of work draw the shape's own ground with its band, or the band alone; `whole`: the ground is drawn
 * where the names stand too; `name`: with the ground, the outline round the shape's own name, which stands in
 * that box of the stage. The band and the outline are the ring's own mesh's, the ground is its ground's mesh's.
 */
export function drawGround(ring: RingMesh, on: boolean, whole = false, name: Box | null = null): void {
  const band = BAND_INDICES * ringPoints(ring)
  const outline = on && name ? NAME_OUTLINE_INDICES : 0
  drawOnly(ring.geometry, NAME_OUTLINE_INDICES - outline, outline + band)
  const ground = ringGround(ring)
  if (ground) drawOnly(ground.geometry, NAME_OUTLINE_INDICES + band, on ? Number.POSITIVE_INFINITY : 0)
  ring.material.uniforms.washWhole.value = whole ? 1 : 0
  if (name) (ring.material.uniforms.nameBox.value as Vector4).set(name.x, name.y, name.x + name.width, name.y + name.height)
}

/** The ground's own geometry: the buffers of its ring's, with a draw range of its own, nothing until the ground is asked for. */
function groundGeometry(ring: BufferGeometry): BufferGeometry {
  const geometry = new BufferGeometry()
  for (const [name, attribute] of Object.entries(ring.attributes)) geometry.setAttribute(name, attribute)
  geometry.setIndex(ring.index)
  geometry.setDrawRange(0, 0)
  geometry.boundingSphere = ring.boundingSphere
  return geometry
}

/**
 * The mesh that draws the ground of a shape at work: the points and the paint of its ring's mesh, which it hangs
 * under, at a place of its own in the order of drawing: UNDER EVERY NAME'S LETTERS (`WORK_WASH_ORDER`),
 * where the band is drawn after the work of a run. It is drawn before the band, so it is the one
 * that has the ring decide what both draw (`markOnShape`): when every name of the drawing has its place and the
 * camera its own.
 */
function groundMesh(ring: RingMesh): RingMesh {
  const mesh: RingMesh = new Mesh(groundGeometry(ring.geometry), ring.material)
  mesh.name = WORK_GROUND_NAME
  mesh.renderOrder = WORK_WASH_ORDER
  mesh.raycast = noRaycast
  mesh.castShadow = false
  mesh.receiveShadow = false
  mesh.onBeforeRender = (_renderer, _scene, camera) => markOnShape(ring, camera)
  return mesh
}

/**
 * Where one edge of the ring runs in the flat view, `pixels` of the stage outside the footprint when a pixel
 * covers `unitsPerPixel` world units: the shader's arithmetic, in the plane. For measuring and for tests; the
 * scene never calls it.
 */
export function ringEdge(outline: readonly Vec2[], pixels: number, unitsPerPixel: number): Vec2[] {
  const points = ringLine(outline)
  const n = points.length
  return points.map((p, k) => {
    const a = points[(k + n - 1) % n]
    const b = points[(k + 1) % n]
    const la = Math.hypot(p.x - a.x, p.z - a.z) || 1
    const lb = Math.hypot(b.x - p.x, b.z - p.z) || 1
    // Outside is on the left of the way a clockwise outline runs: (dz, -dx) with z down the screen.
    const na = { x: (p.z - a.z) / la, z: -(p.x - a.x) / la }
    const nb = { x: (b.z - p.z) / lb, z: -(b.x - p.x) / lb }
    let mx = na.x + nb.x
    let mz = na.z + nb.z
    const lm = Math.hypot(mx, mz)
    if (lm > 1e-4) {
      mx /= lm
      mz /= lm
    } else {
      mx = na.x
      mz = na.z
    }
    const reach = 1 / Math.max(mx * na.x + mz * na.z, MITRE_LEAST)
    const distance = pixels * unitsPerPixel * reach
    return { x: p.x + mx * distance, z: p.z + mz * distance }
  })
}

export type RingMesh = Mesh<BufferGeometry, ShaderMaterial>

/**
 * A ring round `outline` in `color`, as strong as `strength` (0 to 1), its edges where `band` says: a lens's
 * unless another is given. `ink`: the ring wears a hairline in that colour outside both its edges
 * (`WORK_RING_HAIRLINE_PX`); none unless one is given. `ground`: it is a ring of work, with the shape's own
 * ground at that height: it is not drawn where a readable name stands (offNames.ts), and where that leaves too
 * little of it the ground is washed in its colour (onShape.ts), by a mesh of its own under the ring's
 * (`ringGround`). Null when the outline is no outline.
 * It takes no pointer, casts and takes no shadow, and is not tone-mapped: the colour is the group's, exactly.
 */
export function createRing(outline: readonly Vec2[], color: Color, strength: number, band: RingBand = LENS_BAND, ink: Color | null = null, ground: number | null = null): RingMesh | null {
  const geometry = ringGeometry(outline, RING_LIFT, ground)
  if (!geometry) return null
  const clearOfNames = ground !== null
  const material = new ShaderMaterial({
    uniforms: {
      color: { value: new Paint(color) },
      opacity: { value: strength },
      inner: { value: band.inner },
      outer: { value: band.outer },
      ink: { value: new Paint(ink ?? color) },
      hairline: { value: ink ? WORK_RING_HAIRLINE_PX : 0 },
      wash: { value: WORK_WASH.top },
      washWhole: { value: 0 },
      // One object each for every ring and everything else of the run: read once a frame (scene/factory/frame.ts).
      resolution: stageFrame.resolution,
      pixelRatio: stageFrame.pixelRatio,
      ...(clearOfNames ? { names: namesKeptOff.boxes, nameCount: namesKeptOff.count, nameBox: { value: new Vector4() } } : null),
    },
    defines: clearOfNames ? { CLEAR_OF_NAMES: '' } : {},
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    toneMapped: false,
    // It lies a hair above the plane, like the glow of a selected shape: never in a tie with what is on the plane.
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  })
  material.opacity = strength
  const mesh: RingMesh = new Mesh(geometry, material)
  mesh.name = 'node-ring'
  mesh.renderOrder = RING_ORDER
  mesh.raycast = noRaycast
  mesh.castShadow = false
  mesh.receiveShadow = false
  if (clearOfNames) mesh.add(groundMesh(mesh))
  return mesh
}

/** The colour a ring is drawn in, as it was given: '#8f7df2'. */
export function ringColor(ring: RingMesh): Color {
  return `#${(ring.material.uniforms.color.value as Paint).getHexString()}`
}

/** Paints a ring in another colour. Nothing else of it changes. */
export function paintRingColor(ring: RingMesh, color: Color): void {
  ;(ring.material.uniforms.color.value as Paint).set(color)
}

/** Paints the hairline of a ring that wears one in another colour. Nothing else of it changes. */
export function paintRingInk(ring: RingMesh, ink: Color): void {
  ;(ring.material.uniforms.ink.value as Paint).set(ink)
}

/** Puts the two edges of a ring at other distances from the footprint. Nothing else of it changes. */
export function paintRingBand(ring: RingMesh, band: RingBand): void {
  const { inner, outer } = ring.material.uniforms
  if (inner.value !== band.inner) inner.value = band.inner
  if (outer.value !== band.outer) outer.value = band.outer
}

/** Sets how strong the ground of a shape at work is washed where it is, of its ring's strength (`workWash`). */
export function paintRingWash(ring: RingMesh, wash: number): void {
  ring.material.uniforms.wash.value = wash
}

/** Sets how strong a ring is drawn: what its shape is drawn with. */
export function paintRingStrength(ring: RingMesh, strength: number): void {
  const { material } = ring
  if (material.opacity === strength) return
  material.opacity = strength
  material.uniforms.opacity.value = strength
}

/** Puts a ring round another outline (`ground`: as `createRing` has it). False when that is no outline: the ring keeps the one it had. */
export function reshapeRing(ring: RingMesh, outline: readonly Vec2[], ground: number | null = null): boolean {
  const geometry = ringGeometry(outline, RING_LIFT, ground)
  if (!geometry) return false
  ring.geometry.dispose()
  ring.geometry = geometry
  const wash = ringGround(ring)
  if (wash) {
    wash.geometry.dispose()
    wash.geometry = groundGeometry(geometry)
  }
  return true
}

/** Takes a ring out of the scene for good. */
export function disposeRing(ring: RingMesh): void {
  ring.removeFromParent()
  ring.geometry.dispose()
  ringGround(ring)?.geometry.dispose()
  ring.material.dispose()
}
