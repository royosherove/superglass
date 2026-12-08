import { useEffect, useMemo, useState } from 'react'
import { SRGBColorSpace, Texture, TextureLoader } from 'three'
import { asTheStageShows, isOwnReason, isSvgAddress, notDrawnHere, rasterOf } from '../../art/drawn'
import type { OwnReason } from '../../art/drawn'
import { drawnSize } from '../../art/drawnSize'
import { brokenAddress, brokenBySize } from '../../art/imageText'
import { NAME } from '../../name.mjs'
import { invalidate } from '../bridge'
import { notify } from '../overlay/notify'

/**
 * Textures for image shapes, shared between shapes that show the same picture (copies, duplicates) and
 * freed when the last of them goes away. Pictures are data URLs stored in the document. A photo is loaded here;
 * an SVG picture is asked of the one place that draws one (src/art/drawn.ts).
 */

export interface LoadedImage {
  texture: Texture
  /** Width divided by height of the picture. */
  aspect: number
}

/**
 * What an image shape has to show: its picture (`ready`), nothing yet (`loading`), or nothing at all, because
 * the shape holds no picture (`missing`: the browser could not keep it, or the file never had one), holds one
 * that cannot be read (`failed`), holds an SVG picture that asks a browser for more than it is handed or a
 * photo of more pixels than a page draws (`over-full`, src/art/imageText.ts: no texture is made of it), or holds
 * an SVG picture that the one place did not draw for a reason of its own (`too-slow`, `no-room`).
 */
export type PictureState =
  | { status: 'ready'; image: LoadedImage }
  | { status: 'loading' | 'missing' | 'failed' | 'over-full' | OwnReason; image: null }

/**
 * How the load of a picture ended: with what the card shows, with a picture that cannot be read, with one that is
 * not handed to a browser, or with the reason for which the one place did not draw it.
 */
type Outcome = LoadedImage | 'failed' | 'over-full' | OwnReason

interface Entry {
  texture: Texture
  outcome: Outcome | null
  users: number
  waiting: Set<(outcome: Outcome) => void>
  /** Lets the ask for an SVG picture's drawing go once no shape waits for it; null for a photo, whose load cannot be let go. */
  letGo: (() => void) | null
}

const entries = new Map<string, Entry>()

/**
 * What the card is handed for a picture that has loaded: the picture itself where it is within the size at
 * which a picture is drawn, else a canvas of that size on which it is drawn once.
 */
function forTheCard(picture: HTMLImageElement): HTMLImageElement | HTMLCanvasElement {
  const { width, height } = drawnSize(picture.width, picture.height)
  if (width === picture.width && height === picture.height) return picture
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  canvas.getContext('2d')?.drawImage(picture, 0, 0, width, height)
  return canvas
}

/** The proportion that a shape keeps of its picture: the picture's width divided by its height, 1 where it says no height. */
function aspectOf({ width, height }: { width: number; height: number }): number {
  return height > 0 ? width / height : 1
}

/** A picture that could not be read: the shape stands without it, and the console says so. */
function unread(settle: (outcome: Outcome) => void): void {
  console.error(`${NAME.display}: an image shape holds a picture that could not be read.`)
  settle('failed')
}

/** A picture that the one place did not draw for a reason of its own: the slab says why, and the page says once what a person can do. */
function notDrawnHereSaid(why: OwnReason, settle: (outcome: Outcome) => void): void {
  notify(notDrawnHere(why))
  settle(why)
}

/** The texture of a photo, as the loader of textures makes it. */
function loadedTexture(src: string, settle: (outcome: Outcome) => void): Texture {
  return new TextureLoader().load(
    src,
    (texture: Texture) => {
      const picture = texture.image as HTMLImageElement
      // The browser has read the photo's size and decoded none of it yet: one of too many pixels is let go here, before anything draws it.
      if (brokenBySize(src, picture)) {
        texture.image = null
        settle('over-full')
        return
      }
      // The shape keeps the proportion of the picture itself, whatever the card is handed.
      texture.image = forTheCard(picture)
      texture.needsUpdate = true
      settle({ texture, aspect: aspectOf(picture) })
    },
    undefined,
    () => unread(settle),
  )
}

/**
 * The texture of an SVG picture: made at once, and handed the canvas on which the one place drew the picture. An
 * ask that was let go settles nothing.
 */
function drawnTexture(src: string, settle: (outcome: Outcome) => void, signal: AbortSignal): Texture {
  const texture = new Texture()
  void rasterOf(src, asTheStageShows, signal).then((drawn) => {
    if (signal.aborted) return
    if (!drawn.ok) {
      if (drawn.why === 'unreadable') unread(settle)
      else if (isOwnReason(drawn.why)) notDrawnHereSaid(drawn.why, settle)
      else settle('over-full')
      return
    }
    // The shape keeps the proportion that the picture says of itself, whatever size it is drawn at.
    texture.image = drawn.raster.picture
    texture.needsUpdate = true
    settle({ texture, aspect: aspectOf(drawn.raster.natural) })
  })
  return texture
}

function acquire(src: string, onLoad: (outcome: Outcome) => void): () => void {
  let entry = entries.get(src)
  if (!entry) {
    const created: Entry = { texture: null as unknown as Texture, outcome: null, users: 0, waiting: new Set(), letGo: null }
    const settle = (outcome: Outcome) => {
      created.outcome = outcome
      for (const notify of created.waiting) notify(outcome)
      created.waiting.clear()
      // The canvas only draws on demand: ask for a frame now that there is something to show.
      invalidate()
    }
    if (isSvgAddress(src)) {
      const ask = new AbortController()
      created.letGo = () => ask.abort()
      created.texture = drawnTexture(src, settle, ask.signal)
    } else {
      created.texture = loadedTexture(src, settle)
    }
    // Pictures are authored in sRGB. Sharp when seen at a slant, which is how the 3D view sees them.
    created.texture.colorSpace = SRGBColorSpace
    created.texture.anisotropy = 8
    entries.set(src, created)
    entry = created
  }
  const held = entry
  held.users++
  if (held.outcome) onLoad(held.outcome)
  else held.waiting.add(onLoad)
  return () => {
    held.waiting.delete(onLoad)
    held.users--
    if (held.users <= 0) {
      held.letGo?.()
      held.texture.dispose()
      entries.delete(src)
    }
  }
}

/** The picture of an image shape and how it stands: ready, still loading, missing or unreadable. */
export function usePicture(src: string | undefined): PictureState {
  const [settled, setSettled] = useState<{ src: string; outcome: Outcome } | null>(null)
  // Asked once an address, however often the shape is drawn again: an address is megabytes long.
  const overFull = useMemo(() => src !== undefined && brokenAddress(src) !== null, [src])
  useEffect(() => {
    if (!src || overFull) return
    return acquire(src, (outcome) => setSettled({ src, outcome }))
  }, [src, overFull])
  if (!src) return { status: 'missing', image: null }
  if (overFull) return { status: 'over-full', image: null }
  if (!settled || settled.src !== src) return { status: 'loading', image: null }
  return typeof settled.outcome === 'string' ? { status: settled.outcome, image: null } : { status: 'ready', image: settled.outcome }
}
