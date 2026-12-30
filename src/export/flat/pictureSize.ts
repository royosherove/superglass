import { sizeRead } from '../../files/pictureSize'
import type { ByteReader, PictureSize } from '../../files/pictureSize'
import type { Box } from './path'

/**
 * How the picture of an image shape lies on it, as the stage shows it (scene/nodes/NodePicture.tsx): whole, at
 * its own proportions, as large as fits the flat top of its slab less a thin margin, and centred. The slab's
 * fill shows around it and through its transparent parts.
 *
 * The exporters are pure and synchronous, so the picture's own size is read from the first bytes of its data
 * URL instead of from a decoded image: a vector picture's here, every other kind's by the one reader of a
 * picture's head (src/files/pictureSize.ts), which is handed a reader that makes only the bytes it is asked for.
 */

export type { PictureSize }

/** Space between the picture and the edge of its slab's flat top (the stage's own margin). */
export const PICTURE_MARGIN = 0.6

/** The largest rounding of a slab's top edge (`BEVEL` in geometry/shapes3d.ts). */
const BEVEL = 2.4

/**
 * How far the flat top of a slab lies inside its outline: `topFaceInset` in geometry/shapes3d.ts, written
 * down again because the exporters must not load the 3D code (flat/pictureSize.test.ts keeps the two equal).
 */
export function slabInset(width: number, depth: number, height: number): number {
  const r = Math.min(BEVEL, height * 0.22, Math.min(width, depth) * 0.1)
  return r < 0.5 ? 0 : r
}

/** The room a picture has on its shape, in the shape's own frame. */
export function pictureRoom(width: number, depth: number, height: number): Box {
  const inset = slabInset(width, depth, height) + PICTURE_MARGIN
  const w = Math.max(1, width - inset * 2)
  const d = Math.max(1, depth - inset * 2)
  return { minX: -w / 2, minY: -d / 2, maxX: w / 2, maxY: d / 2 }
}

/**
 * The box a picture of this size is drawn in: the whole picture, at its own proportions, as large as fits the
 * room and centred in it. The room itself when the picture's size is not known.
 */
export function containPicture(room: Box, size: PictureSize | null): Box {
  if (!size) return room
  const aspect = size.width / size.height
  const height = Math.min(room.maxY - room.minY, (room.maxX - room.minX) / aspect)
  const width = height * aspect
  const cx = (room.minX + room.maxX) / 2
  const cy = (room.minY + room.maxY) / 2
  return { minX: cx - width / 2, minY: cy - height / 2, maxX: cx + width / 2, maxY: cy + height / 2 }
}

/**
 * The box that the picture of an image shape takes on a shape of this size: `containPicture` in `pictureRoom`. The
 * one fit of a picture into its place: the flat drawing draws the picture in this box (./build.ts), and a table of
 * written pictures writes it at twice this box (./pictures.ts). `natural`: the picture's own size as `pictureSize`
 * reads it, null where it cannot be read.
 */
export function pictureBox(size: { width: number; depth: number; height: number }, natural: PictureSize | null): Box {
  return containPicture(pictureRoom(size.width, size.depth, size.height), natural)
}

/** A reader of the bytes of base64 data that starts at `start` in `href`: only what is asked for is made. */
function byteReader(href: string, start: number): ByteReader {
  return (offset, length) => {
    const from = start + Math.floor(offset / 3) * 4
    const to = start + Math.ceil((offset + length) / 3) * 4
    let binary = ''
    try {
      binary = atob(href.slice(from, to))
    } catch {
      return new Uint8Array(0)
    }
    const skip = offset % 3
    const out = new Uint8Array(Math.max(0, Math.min(length, binary.length - skip)))
    for (let i = 0; i < out.length; i++) out[i] = binary.charCodeAt(skip + i)
    return out
  }
}

function sized(width: number, height: number): PictureSize | null {
  return Number.isFinite(width) && Number.isFinite(height) && width > 0 && height > 0 ? { width, height } : null
}

/** A vector picture's size: its `width` and `height` when they are plain numbers, else its view box. */
function svgSize(text: string): PictureSize | null {
  const open = /<svg\b[^<>]*>/i.exec(text)?.[0]
  if (!open) return null
  const attribute = (name: string) => new RegExp(`\\s${name}\\s*=\\s*["']([^"']*)["']`, 'i').exec(open)?.[1]
  const length = (value: string | undefined) => {
    const match = value === undefined ? null : /^\s*(\d+(?:\.\d+)?|\.\d+)(?:px)?\s*$/.exec(value)
    return match ? Number(match[1]) : NaN
  }
  const stated = sized(length(attribute('width')), length(attribute('height')))
  if (stated) return stated
  const box = attribute('viewBox')?.trim().split(/[\s,]+/).map(Number)
  return box && box.length === 4 ? sized(box[2], box[3]) : null
}

/** How much of a base64 vector picture is read to find its opening tag before the whole of it is. */
const SVG_HEAD_CHARS = 16384

function svgText(data: string, base64: boolean, whole: boolean): string {
  try {
    if (base64) return atob(whole ? data : data.slice(0, SVG_HEAD_CHARS))
    return decodeURIComponent(data)
  } catch {
    return base64 ? '' : data
  }
}

/**
 * The size of the picture in a data URL, in its own pixels (a vector picture's in its own units), read from
 * the picture's header: PNG, JPEG, GIF, WebP, BMP and SVG. Null for anything else, and for data that is not
 * what it says. A JPEG's size is as stored: a turn asked for by a camera's orientation note is not applied
 * (the app stores every picture it takes in upright, without such a note).
 */
export function pictureSize(href: unknown): PictureSize | null {
  if (typeof href !== 'string' || !href.startsWith('data:') || typeof atob !== 'function') return null
  const comma = href.indexOf(',')
  if (comma < 0 || comma > 200) return null
  const [type, ...parameters] = href.slice(5, comma).toLowerCase().split(';')
  const base64 = parameters.includes('base64')
  if (type.trim() === 'image/svg+xml') {
    const data = href.slice(comma + 1)
    return svgSize(svgText(data, base64, false)) ?? (base64 && data.length > SVG_HEAD_CHARS ? svgSize(svgText(data, base64, true)) : null)
  }
  // Every other kind says its size in its first bytes: read by the one reader of them (src/files/pictureSize.ts).
  return base64 ? sizeRead(byteReader(href, comma + 1)) : null
}
