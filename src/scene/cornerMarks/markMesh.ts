import {
  BufferAttribute,
  CanvasTexture,
  Color,
  DynamicDrawUsage,
  InstancedBufferGeometry,
  InstancedInterleavedBuffer,
  InterleavedBufferAttribute,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  ShaderMaterial,
  Vector2,
  Vector3,
} from 'three'
import type { Camera } from 'three'
import type { Artwork } from '../../art/parse'
import { FORMS } from '../../cornerMark/forms'
import type { FormName } from '../../cornerMark/forms'
import { INK_DARK, INK_LIGHT } from '../../model/colors'
import type { Vec3 } from '../../model/types'
import { createCellBook } from '../factory/atlasCells'
import { stageFrame } from '../factory/frame'
import { GLYPH_GONE_PIXELS } from '../factory/itemBuffers'
import { noRaycast } from '../nodes/constants'
import { CELL_PIXELS, PLATE_SHARE, paintMark, paintPicture } from './markPaint'
import { NAME_FLOOR } from '../names/nameRules'
import { hangs, MARK_LEAST_PIXELS, markMiddle, markSeen, WEAR } from './markRules'
import type { MarkSeat, MarkSeen, MarkStands, Wear } from './markRules'
import { MARKS_NAME } from './named'
import { createMarkSlots, SEAT_AT, SHOWN_AT, SIZE_AT, SLOT_FLOATS, STANDS_AT } from './slots'
import type { MarkSlot } from './slots'

/**
 * Every mark of a stage as ONE object of the scene and ONE draw: an instanced square a mark, lying flat on the
 * top face of its shape, all showing the one painted picture of the forms. Twenty thousand marks cost the
 * scene what one costs. The picture that a zone wears before its title is one of them: a cell printed from
 * the picture's own paths and shown in its own colours, which stands up where the title of its zone does and
 * hangs beside the readable name of a title that is seen small.
 *
 * A mark is part of its shape: it is hidden by what stands before it, it is in every picture that is taken of
 * the stage, and it takes no press. The graphics card puts each mark where its shape says it stands and keeps
 * it readable as the view is zoomed (./markRules.ts says the rule); nothing is written here while only the
 * camera moves.
 */

/** The picture of the forms and of the pictures that zones wear: this many cells across and down. */
const COLUMNS = 4
const ROWS = 2
/** The form shown for a mark that finds no cell of its own: the one of a word that is not a ready one. */
const SPARE: FormName = 'other'
/** The key of the cell of a picture that a zone wears: no form is named so. */
const pictureKey = (artwork: string): string => `picture ${artwork}`

const VERTEX = /* glsl */ `
  attribute vec4 stands; // where its shape stands (x, y, z) and how it is turned, in radians, clockwise seen from above
  attribute vec4 seat;   // the point of the shape's own frame the mark is tucked into (x, y, z) and its cell of the picture
  attribute vec4 size;   // toward which side that corner lies (x, z), how wide the mark is and how wide it may grow, in units
  attribute vec4 shown;  // how many times its size the shape is drawn, how solid it is, what is shown: a mark (0), a picture lying (1) or standing (2), and the size of the letters a picture stands before, in units
  uniform vec2 resolution;   // of the drawing buffer, in pixels
  uniform float pixelRatio;  // pixels of the drawing buffer for one pixel of the stage
  uniform vec2 leastPixels;  // the room of a mark at which it is gone, and at which it is drawn in full, in pixels of the stage
  uniform float nameFloor;   // the size under which letters are read from a readable name, in pixels of the stage
  uniform float cellReach;   // how many times the plate its cell is wide
  uniform vec2 atlas;        // columns, rows
  varying vec2 vUv;
  varying float vSolid;
  varying float vOwn;

  vec3 onStage(vec2 local) {
    float c = cos(stands.w);
    float s = sin(stands.w);
    return stands.xyz + vec3(local.x * c - local.y * s, seat.y, local.x * s + local.y * c) * shown.x;
  }

  void main() {
    // How many pixels of the stage one unit of the shape covers where the mark sits.
    vec4 viewCorner = modelViewMatrix * vec4(onStage(seat.xz), 1.0);
    float scale = length(modelMatrix[0].xyz);
    bool lens = projectionMatrix[2][3] == -1.0;
    float pixelsPerUnit = projectionMatrix[1][1] * resolution.y * 0.5 / (lens ? max(1.0, -viewCorner.z) : 1.0) / pixelRatio * shown.x * scale;
    // As wide as it is in the drawing, never under its floor, never wider than its room: it grows from its corner.
    float room = size.w * pixelsPerUnit;
    float natural = max(size.z * pixelsPerUnit, 1e-4);
    float across = min(room, max(natural, leastPixels.y));
    float reach = 0.5 * size.z * across / natural;
    vec2 middle = seat.xz - size.xy * reach;
    // The picture's upper edge lies to the north.
    vec4 lying = modelViewMatrix * vec4(onStage(middle + vec2(position.x, -position.y) * reach * cellReach), 1.0);
    // A picture that stands faces the camera, its lower left corner where it would lie tucked: as a title that stands.
    // Where the letters of that title are seen small, the title is read from the name that hangs under the corner of
    // its zone, and the picture hangs by its upper left corner on the row of that name (hangs of markRules.ts).
    float foot = shown.w > 0.0 && shown.w * pixelsPerUnit < min(nameFloor, shown.w) ? -1.0 : 1.0;
    vec4 standing = viewCorner + vec4((vec2(1.0, foot) + position.xy * cellReach) * reach * shown.x * scale, 0.0, 0.0);
    gl_Position = projectionMatrix * (shown.z > 1.5 ? standing : lying);
    vOwn = step(0.5, shown.z);
    vec2 inCell = vec2(position.x * 0.5 + 0.5, 0.5 - position.y * 0.5);
    vUv = vec2((mod(seat.w, atlas.x) + inCell.x) / atlas.x, 1.0 - (floor(seat.w / atlas.x) + inCell.y) / atlas.y);
    // Where the corner has no room for a mark that can be read, there is none: it fades over one pixel.
    vSolid = shown.y * smoothstep(leastPixels.x, leastPixels.y, room);
  }
`

const FRAGMENT = /* glsl */ `
  uniform sampler2D map;
  uniform vec3 plate;
  uniform vec3 ink;
  varying vec2 vUv;
  varying float vSolid;
  varying float vOwn;

  // A colour as a picture's file writes it, as light.
  vec3 asLight(vec3 written) {
    return mix(written / 12.92, pow((written + 0.055) / 1.055, vec3(2.4)), step(0.04045, written));
  }

  void main() {
    if (vSolid <= 0.0) discard;
    // The picture is uploaded with its white and black already multiplied by their alpha: the smoothed edge of the plate picks up no dark fringe.
    vec4 texel = texture2D(map, vUv);
    if (texel.a < 0.003) discard;
    // A mark has the two tones of the stage. A picture keeps the colours it was printed in.
    gl_FragColor = vec4(vOwn > 0.5 ? asLight(texel.rgb / texel.a) : mix(ink, plate, texel.r / texel.a), texel.a * vSolid);
    #include <colorspace_fragment>
  }
`

/** Drawn after the pieces of a shape that lie on its face: its name and its picture. */
const MARKS_ORDER = 1

/**
 * One mark as it is seen by a camera: where its middle is in the frame the shapes stand in, how wide in pixels
 * of the stage, how strongly drawn, how solid its shape is and what it shows. A picture that stands is said
 * where it would lie, and whether it hangs there by its top.
 */
export interface MarkDrawn extends MarkSeen, Vec3 {
  solid: number
  wear: Wear
  hangs: boolean
}

/** A picture that a zone wears: its id among the pictures the app ships, and its paths. */
export interface MarkPicture {
  artwork: string
  art: Artwork
}

export interface MarkMesh {
  mesh: Mesh
  /** How many marks the object draws. */
  readonly taken: number
  take: () => MarkSlot
  give: (slot: MarkSlot) => void
  /** Says which form the mark of a slot shows and where it sits on its shape. */
  seat: (slot: MarkSlot, form: FormName, seat: MarkSeat) => void
  /**
   * Says that a slot shows a picture in the picture's own colours, where it sits, whether it stands up to
   * face the camera, and the size of the letters of the title it then stands before, in units: it hangs by its
   * top where they are seen small (0: it never hangs). A picture that finds no cell is not drawn: no other is
   * shown in its place.
   */
  picture: (slot: MarkSlot, picture: MarkPicture, seat: MarkSeat, standing: boolean, letters: number) => void
  /** Says how the shape of a slot stands at this moment. */
  stand: (slot: MarkSlot, stands: MarkStands) => void
  /** Paints the picture again: what a canvas holds can be emptied with the graphics context. */
  repaint: () => void
  /** Every mark as this camera sees it on a stage that is `height` pixels high: what the graphics card draws, for whoever looks. */
  seen: (camera: Camera, height: number) => MarkDrawn[]
  dispose: () => void
}

export function createMarkMesh(): MarkMesh {
  const slots = createMarkSlots()

  const canvas = document.createElement('canvas')
  canvas.width = COLUMNS * CELL_PIXELS
  canvas.height = ROWS * CELL_PIXELS
  const texture = new CanvasTexture(canvas)
  texture.premultiplyAlpha = true
  // A mark is drawn far smaller than a cell most of the time: without the smaller copies its form would shimmer.
  texture.generateMipmaps = true
  texture.minFilter = LinearMipmapLinearFilter
  texture.magFilter = LinearFilter
  /** The pictures that have a cell, by the key of the cell. */
  const pictures = new Map<string, Artwork>()
  const paint = (key: string, cell: number): void => {
    const context = canvas.getContext('2d')
    if (!context) return
    const x = (cell % COLUMNS) * CELL_PIXELS
    const y = Math.floor(cell / COLUMNS) * CELL_PIXELS
    const art = pictures.get(key)
    if (art) paintPicture(context, art, x, y)
    else paintMark(context, FORMS[key as FormName], x, y)
    texture.needsUpdate = true
  }
  const book = createCellBook(COLUMNS * ROWS, paint, SPARE)

  const geometry = new InstancedBufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3))
  geometry.setIndex([0, 1, 2, 0, 2, 3])
  geometry.instanceCount = 0
  /** The one stretch of the array that is sent to the graphics card next, kept up to date until it is sent. */
  const sent = { start: 0, count: 0 }
  /** True from when the card is asked to take something until it has. */
  let waiting = false
  /** Hands the array as it is now to the geometry: the graphics card takes all of it with the next drawing. */
  const bind = (): InstancedInterleavedBuffer => {
    waiting = true
    const all = new InstancedInterleavedBuffer(slots.data, SLOT_FLOATS)
    all.setUsage(DynamicDrawUsage)
    all.onUpload(() => {
      waiting = false
      slots.uploaded()
    })
    geometry.setAttribute('stands', new InterleavedBufferAttribute(all, 4, STANDS_AT))
    geometry.setAttribute('seat', new InterleavedBufferAttribute(all, 4, SEAT_AT))
    geometry.setAttribute('size', new InterleavedBufferAttribute(all, 4, SIZE_AT))
    geometry.setAttribute('shown', new InterleavedBufferAttribute(all, 4, SHOWN_AT))
    return all
  }
  let interleaved = bind()

  /** Hands what was written since the last drawing to the graphics card with the next one. */
  const send = (): void => {
    if (slots.data !== interleaved.array) {
      // Lets go of what the graphics card holds of the smaller array; the larger one is sent whole.
      geometry.dispose()
      interleaved = bind()
    }
    geometry.instanceCount = slots.taken
    if (slots.written.count === 0) return
    sent.start = slots.written.from * SLOT_FLOATS
    sent.count = slots.written.count * SLOT_FLOATS
    if (waiting) return
    waiting = true
    interleaved.clearUpdateRanges()
    interleaved.updateRanges.push(sent)
    interleaved.needsUpdate = true
  }

  const material = new ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    uniforms: {
      map: { value: texture },
      plate: { value: new Color(INK_LIGHT) },
      ink: { value: new Color(INK_DARK) },
      atlas: { value: new Vector2(COLUMNS, ROWS) },
      resolution: stageFrame.resolution,
      pixelRatio: stageFrame.pixelRatio,
      leastPixels: { value: new Vector2(GLYPH_GONE_PIXELS, MARK_LEAST_PIXELS) },
      nameFloor: { value: NAME_FLOOR },
      cellReach: { value: 1 / PLATE_SHARE },
    },
    transparent: true,
    depthWrite: false,
    toneMapped: false,
  })

  const mesh = new Mesh(geometry, material)
  mesh.name = MARKS_NAME
  // Placed in the vertex shader: the square's own bounds say nothing about where the marks are drawn.
  mesh.frustumCulled = false
  mesh.renderOrder = MARKS_ORDER
  mesh.raycast = noRaycast

  const corner = new Vector3()

  return {
    mesh,
    get taken() {
      return slots.taken
    },
    take() {
      const slot = slots.take()
      send()
      return slot
    },
    give(slot) {
      slots.give(slot)
      send()
    },
    seat(slot, form, seat) {
      slots.seat(slot, seat, book.cellOf(form))
      send()
    },
    picture(slot, { artwork, art }, seat, standing, letters) {
      const key = pictureKey(artwork)
      pictures.set(key, art)
      const cell = book.cellOf(key)
      // The first cell is the spare form's: a picture that was given it has none of its own, and has no room to be drawn in.
      slots.seat(slot, cell === 0 ? { ...seat, room: 0 } : seat, cell, standing ? WEAR.standing : WEAR.lying, standing ? letters : 0)
      send()
    },
    stand(slot, stands) {
      slots.stand(slot, stands)
      send()
    },
    repaint() {
      book.each(paint)
    },
    seen(camera, height) {
      mesh.updateWorldMatrix(true, false)
      const scale = corner.setFromMatrixColumn(mesh.matrixWorld, 0).length()
      const projection = camera.projectionMatrix.elements
      const lens = projection[11] === -1
      const drawn: MarkDrawn[] = []
      for (let at = 0; at < slots.taken; at++) {
        const { seat, stands, wear, letters } = slots.held(at)
        const tucked = markMiddle(seat, stands, 0)
        const depth = -corner.set(tucked.x, tucked.y, tucked.z).applyMatrix4(mesh.matrixWorld).applyMatrix4(camera.matrixWorldInverse).z
        const pixelsPerUnit = ((projection[5] * height * 0.5) / (lens ? Math.max(1, depth) : 1)) * stands.growth * scale
        const seen = markSeen(seat, pixelsPerUnit)
        drawn.push({ ...markMiddle(seat, stands, pixelsPerUnit > 0 ? seen.across / pixelsPerUnit : 0), ...seen, solid: stands.solid, wear, hangs: hangs(letters, pixelsPerUnit) })
      }
      return drawn
    },
    dispose() {
      geometry.dispose()
      material.dispose()
      texture.dispose()
    },
  }
}
