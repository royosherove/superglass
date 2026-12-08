/**
 * What the graphics card holds of the solids on the stage: one geometry and one flat picture for each solid in
 * each fill that changes it, shared by every shape that shows it, counted, and let go with the last of them.
 * A solid is a figure of parts, known by its parts' text, or a stored 3D model, known by its file's hash.
 * The solids themselves are plain arrays (src/solid); only here do they become three.js objects.
 */
import { BufferAttribute, BufferGeometry, DataTexture, LinearFilter, LinearMipmapLinearFilter, SRGBColorSpace } from 'three'
import type { Texture } from 'three'
import type { Color } from '../../model/types'
import type { SolidArrays } from '../../solid/build'
import { frontPicture } from '../../solid/front'
import type { ModelBody, ModelPicture } from '../../solid/model'
import { writeParts } from '../../solid/parts'
import type { ShapeParts } from '../../solid/parts'
import { fillKey, paintedColours, solidOf } from '../../solid/solid'

/** The picture that lies on a solid's base in the flat view. */
interface Lying {
  texture: Texture
  /** The two sides of the solid that the picture shows, in the solid's own units: the one across the base, and the one along its depth. */
  across: number
  along: number
  /** What the picture is multiplied by: the shape's fill for a picture that was painted white, else white. */
  tint: Color
}

interface StageSolid {
  solid: SolidArrays
  /** The solid in its own units, standing on y = 0 in the middle of its box, its colours in it. */
  geometry(): BufferGeometry
  /**
   * Its picture for the flat view: the front of a figure of parts, painted here; of a stored model what the worker
   * painted of it (`painted`: its front, or its top where it is lower than deep), and null while there is none.
   */
  lying(painted?: ModelPicture | null): Lying | null
}

const WHITE: Color = '#ffffff'

interface Entry {
  key: string
  holds: number
  geometry?: BufferGeometry
  front?: Texture
}

const entries = new Map<string, Entry>()
const entryOf = new WeakMap<StageSolid, Entry>()

/** Colours in a geometry are read as linear light; the parts say them as they look on a screen. */
const LINEAR = Float32Array.from({ length: 256 }, (_, byte) => {
  const c = byte / 255
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
})

/**
 * The solid of a shape of parts as the stage draws it, or null where the parts cannot be built. Nothing is made
 * for the card until it is asked for; hold it with `retainStageSolid` while a shape shows it.
 */
export function stageSolid(parts: ShapeParts, fill: Color): StageSolid | null {
  const built = solidOf(parts)
  if (!built.ok) return null
  const { solid } = built
  const entry = entryFor(`${fillKey(solid, fill)}|${writeParts(parts)}`)
  const held: StageSolid = {
    solid,
    geometry: () => (entry.geometry ??= geometryOf(solid, fill)),
    lying: () => ({ texture: (entry.front ??= textureOf(frontPicture(solid, fill))), across: solid.width, along: solid.height, tint: WHITE }),
  }
  entryOf.set(held, entry)
  return held
}

/**
 * A stored 3D model as the stage draws it: the body that the form's own reader gave, under its fill and its
 * file's hash. A plain model takes the shape's fill: in its geometry, and as the tint of its flat picture.
 */
export function stageModel(hash: string, body: ModelBody, fill: Color): StageSolid {
  const entry = entryFor(`${fillKey(body, fill)}|${hash}`)
  const held: StageSolid = {
    solid: body,
    geometry: () => (entry.geometry ??= geometryOf(body, fill)),
    lying: (painted) =>
      painted
        ? {
            texture: (entry.front ??= textureOf({ width: painted.width, height: painted.height, data: painted.rgba })),
            across: body.width,
            along: painted.seen === 'above' ? body.depth : body.height,
            tint: body.plain ? fill : WHITE,
          }
        : null,
  }
  entryOf.set(held, entry)
  return held
}

function entryFor(key: string): Entry {
  const entry = entries.get(key) ?? { key, holds: 0 }
  entries.set(key, entry)
  return entry
}

export function retainStageSolid(held: StageSolid): void {
  const entry = entryOf.get(held)
  if (!entry) return
  entry.holds++
  // A view lets its old solid go and only then holds the new one, which may be the same: it is the map's again.
  entries.set(entry.key, entry)
}

export function releaseStageSolid(held: StageSolid): void {
  const entry = entryOf.get(held)
  if (!entry) return
  entry.holds = Math.max(0, entry.holds - 1)
  if (entry.holds > 0) return
  entry.geometry?.dispose()
  entry.front?.dispose()
  entry.geometry = undefined
  entry.front = undefined
  if (entries.get(entry.key) === entry) entries.delete(entry.key)
}

function geometryOf(solid: SolidArrays, fill: Color): BufferGeometry {
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(solid.positions, 3))
  geometry.setAttribute('normal', new BufferAttribute(solid.normals, 3))
  geometry.setAttribute('color', new BufferAttribute(Float32Array.from(paintedColours(solid, fill), (byte) => LINEAR[byte]), 3))
  geometry.computeBoundingSphere()
  return geometry
}

/** A texture of plain pixels: red, green, blue and alpha of each, row by row from the top. */
function textureOf({ width, height, data }: { width: number; height: number; data: Uint8ClampedArray }): Texture {
  // The picture's rows run from the top; a texture's from the bottom.
  const rows = new Uint8Array(data.length)
  for (let row = 0; row < height; row++) rows.set(data.subarray(row * width * 4, (row + 1) * width * 4), (height - 1 - row) * width * 4)
  const texture = new DataTexture(rows, width, height)
  texture.colorSpace = SRGBColorSpace
  texture.magFilter = LinearFilter
  texture.minFilter = LinearMipmapLinearFilter
  texture.generateMipmaps = true
  texture.needsUpdate = true
  return texture
}
