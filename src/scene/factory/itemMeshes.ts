import {
  BufferAttribute,
  CanvasTexture,
  DynamicDrawUsage,
  InstancedBufferGeometry,
  InstancedInterleavedBuffer,
  InterleavedBufferAttribute,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  ShaderMaterial,
  SRGBColorSpace,
  Vector2,
  Vector3,
  Vector4,
} from 'three'
import type { Camera, Intersection, Object3D, Raycaster } from 'three'
import type { ID } from '../../model/types'
import { LABEL_FONT_FAMILY } from '../fonts'
import { createCellBook } from './atlasCells'
import { stageFrame } from './frame'
import {
  CALL_HALF_BELOW,
  CALL_LEAST_PIXELS,
  CALL_MOST_PIXELS,
  createItemBuffers,
  doorwayCode,
  doorwayIndex,
  foundBefore,
  GLYPH_FROM_PIXELS,
  GLYPH_GONE_PIXELS,
  REST_LEAST_PIXELS,
  restTallOnScreen,
  SPRITE_FLOATS,
  spriteCapacity,
  tileHalfOnScreen,
  WORK_LEAST_PIXELS,
  WORK_MOST_PIXELS,
} from './itemBuffers'
import type { ItemBuffers, ItemCells, ItemCounts } from './itemBuffers'
import { DIAMOND_REACH, FORM_CODE, GLYPH_HALF, TILE_CORNER, TILE_GLYPH_HALF, TRIANGLE_HALF_BASE, TRIANGLE_MIDDLE_DOWN } from '../../workMark/forms'
import type { ItemPlaces } from './itemPlaces'
import { drawnMark } from './marks'
import type { Box } from './plateLayout'

/**
 * The one draw call that shows all the work of a run: an instanced quad per tile, count, lap and reason mark,
 * each turned to the camera in the vertex shader and cut to its shape in the fragment shader. What is printed
 * on them (the glyph of a kind of work, a number) comes from one atlas texture, painted as it is first asked
 * for. Three thousand items cost what thirty do.
 */

/* ------------------------------------------------------------------ the atlas */

/** The atlas is a grid of square cells: 16 × 8 of them, 128 pixels each. */
export const ATLAS_COLUMNS = 16
export const ATLAS_ROWS = 8
const CELL = 128
/** A glyph is drawn on a 24-unit grid with a stroke of 2: a little heavier here, since tiles are small. */
const GLYPH_STROKE = 2.3
const GLYPH_GRID = 24

export interface ItemAtlas extends ItemCells {
  texture: CanvasTexture
  /** Starts a frame: the cells asked for from now on are on the stage together, and none of them is printed over. */
  begin: () => void
  /** Paints everything again: what a 2D canvas holds can be emptied with the graphics context. */
  repaint: () => void
  dispose: () => void
}

/** A number written in an SVG attribute, or a fallback. */
function num(value: string | undefined, fallback = 0): number {
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : fallback
}

/**
 * Strokes a mark (`marks.ts`: a glyph of src/glyphs, or one of the run's own) on a 24-unit grid at the origin,
 * with the context's own stroke. An id nobody has is a plain dot.
 */
export function strokeGlyph(context: CanvasRenderingContext2D, id: string): void {
  for (const [tag, attrs] of drawnMark(id)) {
    context.beginPath()
    if (tag === 'path') {
      context.stroke(new Path2D(attrs.d ?? ''))
      continue
    }
    if (tag === 'circle') context.arc(num(attrs.cx), num(attrs.cy), num(attrs.r), 0, Math.PI * 2)
    else if (tag === 'ellipse') context.ellipse(num(attrs.cx), num(attrs.cy), num(attrs.rx), num(attrs.ry), 0, 0, Math.PI * 2)
    else if (tag === 'rect') context.roundRect(num(attrs.x), num(attrs.y), num(attrs.width), num(attrs.height), num(attrs.rx ?? attrs.ry))
    else if (tag === 'line') {
      context.moveTo(num(attrs.x1), num(attrs.y1))
      context.lineTo(num(attrs.x2), num(attrs.y2))
    } else if (tag === 'polyline' || tag === 'polygon') {
      const values = (attrs.points ?? '').split(/[\s,]+/).filter(Boolean).map(Number)
      for (let i = 0; i + 1 < values.length; i += 2) {
        if (i === 0) context.moveTo(values[i], values[i + 1])
        else context.lineTo(values[i], values[i + 1])
      }
      if (tag === 'polygon') context.closePath()
    }
    context.stroke()
  }
}

export function createItemAtlas(): ItemAtlas {
  const canvas = document.createElement('canvas')
  canvas.width = ATLAS_COLUMNS * CELL
  canvas.height = ATLAS_ROWS * CELL
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  // Tiles are drawn far smaller than a cell most of the time: without the smaller copies glyphs would shimmer.
  texture.generateMipmaps = true
  texture.minFilter = LinearMipmapLinearFilter
  texture.magFilter = LinearFilter
  const paint = (key: string, cell: number): void => {
    const context = canvas.getContext('2d')
    if (!context) return
    const x = (cell % ATLAS_COLUMNS) * CELL
    const y = Math.floor(cell / ATLAS_COLUMNS) * CELL
    context.save()
    context.clearRect(x, y, CELL, CELL)
    // Printed in white: the shader gives each sprite its own ink.
    context.strokeStyle = '#ffffff'
    context.fillStyle = '#ffffff'
    if (key.startsWith('g:')) {
      const scale = CELL / GLYPH_GRID
      context.translate(x, y)
      context.scale(scale, scale)
      context.lineWidth = GLYPH_STROKE
      context.lineCap = 'round'
      context.lineJoin = 'round'
      strokeGlyph(context, key.slice(2))
    } else {
      const text = key.slice(2)
      // One or two characters at full size; a longer number is set smaller, to stay inside its disc. Nothing
      // is printed outside the cell: the next cell is another sprite's.
      const size = CELL * (text.length <= 1 ? 0.78 : text.length === 2 ? 0.62 : text.length === 3 ? 0.46 : text.length === 4 ? 0.36 : 0.29)
      context.beginPath()
      context.rect(x, y, CELL, CELL)
      context.clip()
      context.font = `700 ${size}px ${LABEL_FONT_FAMILY}`
      context.textAlign = 'center'
      context.textBaseline = 'alphabetic'
      const metrics = context.measureText(text)
      const baseline = (CELL + metrics.actualBoundingBoxAscent - metrics.actualBoundingBoxDescent) / 2
      context.fillText(text, x + CELL / 2, y + baseline)
    }
    context.restore()
    texture.needsUpdate = true
  }

  // The cell of everything printed, by "g:<glyph id>" or "t:<text>". A frame with more marks than cells shows
  // an ellipsis for the ones that found no room, never another mark's drawing.
  const book = createCellBook(ATLAS_COLUMNS * ATLAS_ROWS, paint, 't:…')

  return {
    texture,
    begin: book.begin,
    glyph: (id) => book.cellOf(`g:${id}`),
    text: (text) => book.cellOf(`t:${text}`),
    repaint() {
      book.each(paint)
    },
    dispose() {
      texture.dispose()
    },
  }
}

/* ----------------------------------------------------------------- the shader */

/** A tile's quad reaches this far beyond the tile, in half-sizes: room for the ring of the followed work. */
const RING_REACH = 1.5
/**
 * A piece of work is never drawn smaller than this many pixels of the stage from its middle to its edge, nor
 * larger than the other (docs/design/ai-factory-spec.md, 6.4: 9 to 28 px across; a call 6 to 17). Between the
 * two it is as large as it is in the world. `tileHalfOnScreen` of `itemBuffers.ts` says the same of any tile.
 */
export const MIN_HALF_PIXELS = WORK_LEAST_PIXELS / 2
export const MAX_HALF_PIXELS = WORK_MOST_PIXELS / 2
/** A count, a lap or a reason is printed on its disc from this many pixels from the disc's middle to its edge; a smaller disc is a dot of its colour. */
const CHIP_PRINT_FROM = 4.2
const CHIP_PRINT_GONE = 3

const VERTEX = /* glsl */ `
  attribute vec4 center; // x, y, z and half-size
  attribute vec4 place;  // shift in the view's plane (x, y), atlas cell, and for a chip its tile's half-size (0: a tile)
  attribute vec4 tint;   // linear rgb, opacity
  attribute vec4 ink;    // linear rgb of what is printed on it; then for a tile its ring and its form (1: a ring; twice the form's code on top), for a chip how wide it is for its height (0: a disc)
  uniform vec2 resolution; // of the drawing buffer, in pixels
  uniform float pixelRatio; // pixels of the drawing buffer for one pixel of the stage
  uniform vec4 limits;     // middle to edge, in pixels of the stage: a call's least and most, a piece of work's least and most
  uniform float callBelow; // a tile with a half-size under this is a call
  uniform vec4 printFrom;  // in the same pixels: a tile's glyph gone and printed in full, a chip's words gone and printed in full
  uniform float restLeast; // in the same pixels: the count of the rest is never smaller than this, from its middle to its upper edge
  uniform vec2 atlas;      // columns, rows
  varying vec2 vAt;        // -reach..reach across the quad, in half-sizes (of its height, for a chip)
  varying vec4 vTint;
  varying vec4 vInk;
  varying vec2 vCell;
  varying float vChip;
  varying float vPixels;   // half-size on screen, in pixels
  varying float vPrint;    // how strongly what it carries is printed, 0 to 1

  void main() {
    vec4 viewPosition = modelViewMatrix * vec4(center.xyz, 1.0);
    // The stage scales its whole content while a diagram bursts open or shrinks away.
    float scale = length(modelMatrix[0].xyz);
    bool lens = projectionMatrix[2][3] == -1.0;
    float pixelsPerUnit = projectionMatrix[1][1] * resolution.y * 0.5 / (lens ? max(1.0, -viewPosition.z) : 1.0);
    bool chip = place.w > 0.0;
    float tileHalf = chip ? place.w : center.w;
    // A tile is as large as it is in the world at this zoom, but never under its floor (seen from far away it
    // can still be found) nor over its ceiling (seen from close by it does not cover the drawing). What it
    // carries keeps its share of it.
    vec2 bounds = (tileHalf < callBelow ? limits.xy : limits.zw) * pixelRatio;
    float natural = max(tileHalf * pixelsPerUnit, 1e-4);
    float growth = clamp(natural, bounds.x, bounds.y) / natural;
    float reach = chip ? 1.0 : ${RING_REACH.toFixed(1)};
    // A chip is a disc, or a lozenge so many times wider than it is tall (the count of the rest).
    vec2 span = vec2(chip ? max(ink.a, 1.0) : 1.0, 1.0) * reach;
    // The count of the rest is a number to be read: its lozenge is never smaller than its floor, whatever the
    // size of its tile. It grows upward from where its lower edge lies, so it covers no more of its tile.
    float chipSeen = center.w * growth * pixelsPerUnit / pixelRatio;
    float raise = chip && ink.a > 0.0 ? max(1.0, restLeast / max(chipSeen, 1e-4)) : 1.0;
    vec2 shift = place.xy + vec2(0.0, (raise - 1.0) * center.w);
    viewPosition.xy += (shift + position.xy * span * center.w * raise) * growth * scale;
    gl_Position = projectionMatrix * viewPosition;
    vAt = position.xy * span;
    vTint = tint;
    vInk = ink;
    vCell = vec2(mod(place.z, atlas.x), floor(place.z / atlas.x));
    vChip = chip ? 1.0 : 0.0;
    vPixels = center.w * raise * growth * scale * pixelsPerUnit;
    // A glyph on a tile under 14 px across is a smudge, a number on a dot is noise: they fade out, and the
    // tile is its kind's colour alone.
    float seen = chipSeen * raise;
    vPrint = chip ? smoothstep(printFrom.z, printFrom.w, seen) : smoothstep(printFrom.x, printFrom.y, seen);
  }
`

const FRAGMENT = /* glsl */ `
  uniform sampler2D map;
  uniform vec2 atlas;
  uniform vec3 ring; // linear rgb of the ring round the followed piece of work
  varying vec2 vAt;
  varying vec4 vTint;
  varying vec4 vInk;
  varying vec2 vCell;
  varying float vChip;
  varying float vPixels;
  varying float vPrint;

  // How strongly the atlas cell is printed at a place from -1 to 1 across it.
  float printed(vec2 at) {
    if (vPrint <= 0.0 || max(abs(at.x), abs(at.y)) >= 1.0) return 0.0;
    vec2 inCell = vec2(at.x * 0.5 + 0.5, 0.5 - at.y * 0.5);
    vec2 uv = vec2((vCell.x + inCell.x) / atlas.x, 1.0 - (vCell.y + inCell.y) / atlas.y);
    return texture2D(map, uv).a * vPrint;
  }

  // How far a place lies outside a diamond that reaches this far from its middle (inside: under zero).
  float diamondEdge(vec2 at, float reach) {
    vec2 p = abs(at);
    float h = clamp((p.y - p.x) / reach, -1.0, 1.0);
    return length(p - 0.5 * reach * vec2(1.0 - h, 1.0 + h)) * sign(p.x + p.y - reach);
  }

  // The same for a triangle with equal sides, its point up, its middle at 0: half its base is given.
  float triangleEdge(vec2 at, float halfBase) {
    const float k = 1.7320508;
    vec2 p = vec2(abs(at.x) - halfBase, at.y + halfBase / k);
    if (p.x + k * p.y > 0.0) p = vec2(p.x - k * p.y, -k * p.x - p.y) / 2.0;
    p.x -= clamp(p.x, -2.0 * halfBase, 0.0);
    return -length(p) * sign(p.y);
  }

  void main() {
    // One pixel, in half-sizes: edges are smoothed over it.
    float pixel = 1.0 / max(vPixels, 1.0);
    vec3 color;
    float alpha;
    if (vChip > 0.5) {
      // A count, a lap or a reason: a disc with what it says. The count of the rest: a lozenge, round at its
      // two ends, its number as wide as it has room for.
      float wide = max(vInk.a, 1.0);
      float edge = length(vec2(max(abs(vAt.x) - (wide - 1.0), 0.0), vAt.y)) - 1.0;
      alpha = 1.0 - smoothstep(-pixel, pixel, edge);
      color = mix(vTint.rgb, vInk.rgb, printed(vAt / (0.74 * wide)));
    } else {
      // A tile: a rounded square with a darker rim and its kind's glyph. Work that carries a mark with a form
      // of its own is that form (src/workMark/forms.ts), its glyph as large as stays inside it.
      float form = floor(vInk.a * 0.5 + 0.25);
      vec2 glyphAt = vAt / ${TILE_GLYPH_HALF.toFixed(1)};
      float edge;
      if (form < 0.5) {
        const float corner = ${TILE_CORNER.toFixed(2)};
        vec2 q = abs(vAt) - (1.0 - corner);
        edge = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - corner;
      } else if (form < ${FORM_CODE.dot.toFixed(1)} + 0.5) {
        edge = length(vAt) - 1.0;
        glyphAt = vAt / ${GLYPH_HALF.dot.toFixed(3)};
      } else if (form < ${FORM_CODE.diamond.toFixed(1)} + 0.5) {
        edge = diamondEdge(vAt, ${DIAMOND_REACH.toFixed(4)});
        glyphAt = vAt / ${GLYPH_HALF.diamond.toFixed(3)};
      } else {
        vec2 fromMiddle = vAt + vec2(0.0, ${TRIANGLE_MIDDLE_DOWN.toFixed(4)});
        edge = triangleEdge(fromMiddle, ${TRIANGLE_HALF_BASE.toFixed(4)});
        glyphAt = fromMiddle / ${GLYPH_HALF.triangle.toFixed(3)};
      }
      float body = 1.0 - smoothstep(-pixel, pixel, edge);
      float rim = smoothstep(-0.13 - pixel, -0.13 + pixel, edge);
      color = mix(vTint.rgb, vTint.rgb * 0.55, rim);
      color = mix(color, vInk.rgb, printed(glyphAt));
      alpha = body;
      if (mod(vInk.a, 2.0) > 0.5) {
        // The followed piece of work: a ring a little way out.
        float band = smoothstep(0.16 - pixel, 0.16 + pixel, edge) * (1.0 - smoothstep(0.34 - pixel, 0.34 + pixel, edge));
        color = mix(ring, color, body);
        alpha = max(body, band);
      }
    }
    alpha *= vTint.a;
    if (alpha < 0.004) discard;
    gl_FragColor = vec4(color, alpha);
    #include <colorspace_fragment>
  }
`

/* ----------------------------------------------------------------- the meshes */

/** What the pointer finds on the work: a piece of work, or the tile that stands for the work inside a shape. */
export interface ItemHit {
  /** The item whose tile it is; -1 for the tile of the work inside a shape's own diagram. */
  item: number
  case: number
  /** Set for that tile: the shape it stands for. */
  doorway?: ID
}

export interface ItemMeshes {
  mesh: Mesh
  atlas: ItemAtlas
  /** The arrays `writeItems` fills, with room for at least `sprites` of them. Ask before every write. */
  buffersFor: (sprites: number) => ItemBuffers
  /** Tells the GPU how much of the freshly written buffers to draw, and remembers them for the pointer. */
  show: (counts: ItemCounts) => void
  setRing: (rgb: readonly [number, number, number]) => void
  /** The item whose tile is drawn under a point of the stage (in pixels from its top left corner), the one on top first. */
  itemAt: (x: number, y: number, camera: Camera, width: number, height: number) => ItemHit | null
  /** What the pointer's last ray test found: the item under it, or null. */
  hit: () => ItemHit | null
  /**
   * Says which shapes a tile stands against (the shape its work rests at, the two ends of the connector it
   * rides): the pointer finds a tile in front of the part of such a shape's pick solid that shows nothing.
   */
  setShapesOf: (find: ((hit: ItemHit) => readonly ID[]) | null) => void
  /** Where an item's tile is drawn now, in the space of the stage's content; false when it is not drawn. */
  placeOf: (item: number, out: Vector3) => boolean
  /** The same for what the pointer found: a piece of work, or the tile of the work inside a shape. */
  placeOfHit: (hit: ItemHit, out: Vector3) => boolean
  /**
   * The pile of work as it is drawn, for whatever keeps off it: the box, in pixels of the stage, of the tile of
   * each of `resting` and of the tile for the work inside a shape, and of what such a tile carries (a count, a
   * lap, a reason, the count of the rest).
   */
  boxesOf: ItemPlaces['boxesOf']
  dispose: () => void
}

const projected = new Vector3()
const viewPoint = new Vector3()
const pointerAt = new Vector3()
const met: Intersection[] = []
/** The name of the scene's group of the layers' sheets (src/scene/LayerSheets.tsx): of them the name tabs take the pointer. */
const SHEETS = 'layer-sheets'

/**
 * How far along the pointer's ray a tile is to be found, when it is drawn `tileAt` along it and stands
 * against `shape`.
 *
 * A shape made of artwork is picked by a plain solid (its footprint, as tall as its tallest part), which is
 * larger than its picture: a tile that stands behind the air of that solid is seen, and the solid would be
 * found first. Where the ray enters such a solid (a mesh of the shape that is not drawn) before the tile and
 * meets nothing of the shape before it that hides the tile, the tile is found just in front of the solid.
 * What hides a tile is what is drawn solid in front of it: a part of the shape that writes its depth. An
 * outline, a glow or a name does not: the work is drawn over those. Where a solid part of the shape is in
 * front of the tile, the tile is hidden there and the shape is rightly found.
 */
function inFrontOf(shape: Object3D, raycaster: Raycaster, tileAt: number): number {
  let solidAt = Infinity
  let hidden = false
  const visit = (object: Object3D, shown: boolean): void => {
    const drawn = shown && object.visible
    if ((object as Mesh).isMesh) {
      met.length = 0
      try {
        // The mesh's plain geometry, whatever ray test of its own the object has: drawn parts take no pointer.
        Mesh.prototype.raycast.call(object as Mesh, raycaster, met)
      } catch {
        // A mesh with nothing a ray can be tested against hides nothing and is no solid.
        met.length = 0
      }
      const material = (object as Mesh).material
      const solid = Array.isArray(material) ? material.some((one) => one.visible && one.depthWrite) : material.visible && material.depthWrite
      for (const one of met) {
        if (!(one.distance < tileAt)) continue
        if (!drawn) {
          if (one.distance < solidAt) solidAt = one.distance
        } else if (solid) hidden = true
      }
    }
    if (!hidden) for (const child of object.children) visit(child, drawn)
  }
  visit(shape, true)
  met.length = 0
  return hidden || solidAt === Infinity ? tileAt : solidAt - 1
}

export function createItemMeshes(): ItemMeshes {
  const atlas = createItemAtlas()
  let buffers = createItemBuffers(spriteCapacity(0))
  let shown = 0
  let lastHit: ItemHit | null = null
  let shapesOf: ((hit: ItemHit) => readonly ID[]) | null = null
  /** An object of the scene, by its name: looked up once, and again when it has left the scene. */
  const named = new Map<string, Object3D>()
  const objectNamed = (name: string): Object3D | null => {
    let top: Object3D = mesh
    while (top.parent) top = top.parent
    const known = named.get(name)
    if (known && known.name === name) {
      let above: Object3D | null = known
      while (above && above !== top) above = above.parent
      if (above) return known
    }
    const found = top.getObjectByName(name) ?? null
    if (found) named.set(name, found)
    else named.delete(name)
    return found
  }
  /** The scene's object of a shape, by its id. */
  const shapeObject = (id: ID): Object3D | null => objectNamed(`node:${id}`)
  const tabsAt: number[] = []
  /**
   * How far along the pointer's ray the layers' name tabs are met. A tab lies flat beside its sheet, see-through
   * and drawn before the work, and takes a press a few pixels round itself: work on its way between two layers
   * is seen on the tab of the sheet above, and is drawn over it.
   */
  const tabsMet = (raycaster: Raycaster): readonly number[] => {
    tabsAt.length = 0
    const sheets = objectNamed(SHEETS)
    if (!sheets) return tabsAt
    met.length = 0
    try {
      // Of the sheets only the name tabs answer a ray, each by its own test.
      raycaster.intersectObject(sheets, true, met)
    } catch {
      // A tab that cannot be asked is in nobody's way.
      met.length = 0
    }
    for (const one of met) tabsAt.push(one.distance)
    met.length = 0
    return tabsAt
  }

  const geometry = new InstancedBufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3))
  geometry.setIndex([0, 1, 2, 0, 2, 3])
  geometry.instanceCount = 0
  let interleaved: InstancedInterleavedBuffer | null = null
  const bind = (): void => {
    interleaved = new InstancedInterleavedBuffer(buffers.data, SPRITE_FLOATS)
    interleaved.setUsage(DynamicDrawUsage)
    geometry.setAttribute('center', new InterleavedBufferAttribute(interleaved, 4, 0))
    geometry.setAttribute('place', new InterleavedBufferAttribute(interleaved, 4, 4))
    geometry.setAttribute('tint', new InterleavedBufferAttribute(interleaved, 4, 8))
    geometry.setAttribute('ink', new InterleavedBufferAttribute(interleaved, 4, 12))
  }
  bind()

  const uniforms = {
    map: { value: atlas.texture },
    atlas: { value: new Vector2(ATLAS_COLUMNS, ATLAS_ROWS) },
    resolution: stageFrame.resolution,
    pixelRatio: stageFrame.pixelRatio,
    limits: { value: new Vector4(CALL_LEAST_PIXELS / 2, CALL_MOST_PIXELS / 2, WORK_LEAST_PIXELS / 2, WORK_MOST_PIXELS / 2) },
    callBelow: { value: CALL_HALF_BELOW },
    printFrom: { value: new Vector4(GLYPH_GONE_PIXELS / 2, GLYPH_FROM_PIXELS / 2, CHIP_PRINT_GONE, CHIP_PRINT_FROM) },
    restLeast: { value: REST_LEAST_PIXELS / 2 },
    ring: { value: new Vector3(1, 1, 1) },
  }
  const material = new ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    uniforms,
    transparent: true,
    depthWrite: false,
    toneMapped: false,
  })
  const mesh = new Mesh(geometry, material)
  mesh.visible = false
  // The instances move every frame, so a bounding volume computed once would cull them wrongly.
  mesh.frustumCulled = false
  // Drawn after everything else that is see-through, as packets are: sheets and zones do not wash the work out.
  mesh.renderOrder = 50

  /** The half-size a tile is drawn at, in pixels of the stage, at a depth along the camera's line of sight: what the shader does. */
  const halfOnScreen = (half: number, depth: number, camera: Camera, height: number): number => {
    const e = camera.projectionMatrix.elements
    const lens = e[11] === -1
    return tileHalfOnScreen(half, (e[5] * height * 0.5) / (lens ? Math.max(1, depth) : 1))
  }

  const itemAt: ItemMeshes['itemAt'] = (x, y, camera, width, height) => {
    const { staged, order, item, case: cases, doorways } = buffers
    // The last drawn is on top: asked first.
    for (let i = shown - 1; i >= 0; i--) {
      const n = order[i]
      // A count, a lap or a reason is part of its tile's picture, not a thing to point at.
      if (item[n] === -1) continue
      const at = n * SPRITE_FLOATS
      projected.set(staged[at], staged[at + 1], staged[at + 2]).applyMatrix4(mesh.matrixWorld)
      viewPoint.copy(projected).applyMatrix4(camera.matrixWorldInverse)
      const depth = -viewPoint.z
      projected.project(camera)
      if (projected.z < -1 || projected.z > 1) continue
      const half = halfOnScreen(staged[at + 3], depth, camera, height) + 1
      const px = (projected.x * 0.5 + 0.5) * width
      const py = (0.5 - projected.y * 0.5) * height
      if (Math.abs(px - x) > half || Math.abs(py - y) > half) continue
      if (item[n] >= 0) return { item: item[n], case: cases[n] }
      const doorway = doorways[doorwayIndex(item[n])]
      if (doorway !== undefined) return { item: -1, case: -1, doorway }
    }
    return null
  }

  // The pointer finds work by where its tile is drawn, not by geometry: a tile is turned to the camera and
  // sized on the graphics card. The hit is reported at the tile's own distance, so what stands in front of it
  // is found first and what it stands on is not; in front of the pick solid of a shape it stands against,
  // where that solid shows nothing (`inFrontOf`); and in front of a layer's name tab, which the work is drawn
  // over (`tabsMet`).
  mesh.raycast = (raycaster: Raycaster, intersects: Intersection[]): void => {
    const camera = raycaster.camera
    lastHit = null
    if (!mesh.visible || shown === 0 || !camera) return
    const { width, height } = stageFrame
    if (!(width > 0) || !(height > 0)) return
    pointerAt.copy(raycaster.ray.origin).addScaledVector(raycaster.ray.direction, 100).project(camera)
    const x = (pointerAt.x * 0.5 + 0.5) * width
    const y = (0.5 - pointerAt.y * 0.5) * height
    const hit = itemAt(x, y, camera, width, height)
    lastHit = hit
    if (!hit) return
    const point = new Vector3()
    if (!placeOfHit(hit, point)) return
    point.applyMatrix4(mesh.matrixWorld)
    let distance = raycaster.ray.origin.distanceTo(point)
    if (shapesOf) {
      for (const id of shapesOf(hit)) {
        const shape = shapeObject(id)
        if (shape) distance = Math.min(distance, inFrontOf(shape, raycaster, distance))
      }
    }
    distance = foundBefore(distance, tabsMet(raycaster))
    intersects.push({ distance, point, object: mesh, instanceId: hit.item })
  }

  const placeOf: ItemMeshes['placeOf'] = (wanted, out) => {
    const { staged, item } = buffers
    for (let n = 0; n < shown; n++) {
      if (item[n] !== wanted) continue
      const at = n * SPRITE_FLOATS
      out.set(staged[at], staged[at + 1], staged[at + 2])
      return true
    }
    return false
  }

  const placeOfHit: ItemMeshes['placeOfHit'] = (hit, out) => {
    if (hit.doorway === undefined) return placeOf(hit.item, out)
    const index = buffers.doorways.indexOf(hit.doorway)
    return index >= 0 && placeOf(doorwayCode(index), out)
  }

  const boxesOf: ItemMeshes['boxesOf'] = (resting, camera, width, height) => {
    const { staged, item } = buffers
    const boxes: Box[] = []
    let rests = false
    for (let n = 0; n < shown; n++) {
      const at = n * SPRITE_FLOATS
      const chip = staged[at + 7] > 0
      const wide = chip ? staged[at + 15] : 0
      // What a tile carries is staged right after it; the count of the rest (the one chip that is wide) stands
      // on the last tile of a row at a shape.
      if (!chip) rests = resting.has(item[n]) || doorwayIndex(item[n]) >= 0
      if (!rests && !(wide > 0)) continue
      projected.set(staged[at], staged[at + 1], staged[at + 2]).applyMatrix4(mesh.matrixWorld)
      viewPoint.copy(projected).applyMatrix4(camera.matrixWorldInverse)
      projected.project(camera)
      if (projected.z < -1 || projected.z > 1) continue
      const x = (projected.x * 0.5 + 0.5) * width
      const y = (0.5 - projected.y * 0.5) * height
      const tileHalf = halfOnScreen(chip ? staged[at + 7] : staged[at + 3], -viewPoint.z, camera, height)
      if (!chip) {
        boxes.push({ x: x - tileHalf, y: y - tileHalf, width: tileHalf * 2, height: tileHalf * 2 })
        continue
      }
      // What the shader does with a chip: its share of its tile, shifted from the tile's middle in the view's
      // plane; the count of the rest never under its floor, grown upward from its lower edge.
      const perUnit = tileHalf / staged[at + 7]
      const natural = staged[at + 3] * perUnit
      const high = wide > 0 ? restTallOnScreen(tileHalf * 2) / 2 : natural
      const across = Math.max(wide, 1) * high
      const middleY = y - staged[at + 5] * perUnit - (high - natural)
      boxes.push({ x: x + staged[at + 4] * perUnit - across, y: middleY - high, width: across * 2, height: high * 2 })
    }
    return boxes
  }

  return {
    mesh,
    atlas,
    buffersFor(sprites) {
      if (sprites > buffers.capacity) {
        buffers = createItemBuffers(spriteCapacity(sprites))
        shown = 0
        // Lets go of what the graphics card holds of the smaller arrays; the rest is uploaded again as it is drawn.
        geometry.dispose()
        bind()
      }
      return buffers
    },
    show(counts) {
      shown = counts.sprites
      geometry.instanceCount = shown
      mesh.visible = shown > 0
      if (shown > 0 && interleaved) {
        interleaved.clearUpdateRanges()
        interleaved.addUpdateRange(0, shown * SPRITE_FLOATS)
        interleaved.needsUpdate = true
      }
    },
    setRing(rgb) {
      uniforms.ring.value.set(rgb[0], rgb[1], rgb[2])
    },
    itemAt,
    hit: () => lastHit,
    setShapesOf(find) {
      shapesOf = find
      if (!find) named.clear()
    },
    placeOf,
    placeOfHit,
    boxesOf,
    dispose() {
      geometry.dispose()
      material.dispose()
      atlas.dispose()
    },
  }
}
