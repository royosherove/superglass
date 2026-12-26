import { useEffect, useLayoutEffect, useMemo, useState } from 'react'
import { RepeatWrapping, SRGBColorSpace, Texture, TextureLoader } from 'three'
import { asTheStageShows, isOwnReason, isSvgAddress, notDrawnHere, rasterOf } from '../../art/drawn'
import type { OwnReason } from '../../art/drawn'
import { drawnSize, MOST_PIXELS_OF_A_NOTE, MOST_PIXELS_OF_A_SHAPE } from '../../art/drawnSize'
import { brokenByRead, brokenFor, photoSaysNoSize } from '../../art/imageText'
import { NAME } from '../../name.mjs'
import { invalidate } from '../bridge'
import { countOfStages } from '../noteDoc/noteDocShares'
import { notify } from '../overlay/notify'

/**
 * Textures for image shapes, shared between shapes that show the same picture (copies, duplicates) and
 * freed at the end of the turn in which the last of them goes away. Pictures are data URLs stored in the document. A photo is loaded here;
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
 * that cannot be read, or a JPEG whose first bytes say no size, which no browser is handed (`failed`), holds an SVG picture that asks a browser for more than it is handed or a
 * photo of more pixels than its asker draws (`over-full`, src/art/imageText.ts: no texture is made of it), or holds
 * an SVG picture that the one place did not draw for a reason of its own (`too-slow`, `no-room`).
 */
export type PictureState =
  | { status: 'ready'; image: LoadedImage }
  | { status: 'loading' | 'missing' | 'failed' | 'over-full' | OwnReason; image: null }

/**
 * Who asks the table for a picture: the most pixels of a photo that it draws (a photo of which the browser read
 * more is `over-full` for it), and what it is called where the console says that its picture could not be read.
 */
export interface PictureAsker {
  most: number
  called: string
}

/** An image shape draws the largest picture that the app itself keeps. */
export const AN_IMAGE_SHAPE: PictureAsker = { most: MOST_PIXELS_OF_A_SHAPE, called: 'an image shape' }
/** A sticky note draws smaller pictures: a stage holds dozens of them at once. */
export const A_STICKY_NOTE: PictureAsker = { most: MOST_PIXELS_OF_A_NOTE, called: 'a sticky note' }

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

/**
 * The textures by who asks for them: askers of one kind share the texture of a picture, and a picture that one
 * kind draws and another does not is an entry of each.
 */
const tables = new Map<PictureAsker, Map<string, Entry>>()

function tableOf(asker: PictureAsker): Map<string, Entry> {
  const known = tables.get(asker)
  if (known) return known
  const made = new Map<string, Entry>()
  tables.set(asker, made)
  return made
}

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

/** A picture that could not be read: whoever asked stands without it, and the console says whose it is. */
function unread(asker: PictureAsker, settle: (outcome: Outcome) => void): void {
  console.error(`${NAME.display}: ${asker.called} holds a picture that could not be read.`)
  settle('failed')
}

/** A picture that the one place did not draw for a reason of its own: the slab says why, and the page says once what a person can do. */
function notDrawnHereSaid(why: OwnReason, settle: (outcome: Outcome) => void): void {
  notify(notDrawnHere(why))
  settle(why)
}

/** The texture of a photo, as the loader of textures makes it, where the browser reads no more pixels of it than its asker draws. */
function loadedTexture(src: string, asker: PictureAsker, settle: (outcome: Outcome) => void): Texture {
  return new TextureLoader().load(
    src,
    (texture: Texture) => {
      const picture = texture.image as HTMLImageElement
      // The browser has read the photo's size and decoded none of it yet: one of too many pixels is let go here, before
      // anything draws it. The bound is asked of what its first bytes say as well: a browser answers by a photo's density.
      if (brokenByRead(src, picture, asker.most)) {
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
    () => unread(asker, settle),
  )
}

/**
 * The texture of an SVG picture: made at once, and handed the canvas on which the one place drew the picture. An
 * ask that was let go settles nothing.
 */
function drawnTexture(src: string, asker: PictureAsker, settle: (outcome: Outcome) => void, signal: AbortSignal): Texture {
  const texture = new Texture()
  void rasterOf(src, asTheStageShows, signal).then((drawn) => {
    if (signal.aborted) return
    if (!drawn.ok) {
      if (drawn.why === 'unreadable') unread(asker, settle)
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

function acquire(src: string, asker: PictureAsker, onLoad: (outcome: Outcome) => void): () => void {
  const entries = tableOf(asker)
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
      created.texture = drawnTexture(src, asker, settle, ask.signal)
    } else {
      created.texture = loadedTexture(src, asker, settle)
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
    if (held.users > 0) return
    // Given back at the end of the turn, where nobody asked for it again by then: an asker that is drawn anew in
    // the same turn keeps the texture, and the browser is not handed the picture a second time.
    queueMicrotask(() => {
      if (held.users > 0 || entries.get(src) !== held) return
      held.letGo?.()
      held.texture.dispose()
      entries.delete(src)
    })
  }
}

/**
 * Why `asker` hands no browser the picture of this address, or null where it may: the picture breaks a bound or
 * its first bytes say more pixels than the asker draws (`over-full`), or it is a JPEG, a GIF or a file of boxes
 * whose first bytes say no size, so that nothing read here bounds what a browser would decode of it (`failed`).
 */
function notHanded(src: string, asker: PictureAsker): 'over-full' | 'failed' | null {
  if (brokenFor(src, asker.most) !== null) return 'over-full'
  return photoSaysNoSize(src) ? 'failed' : null
}

/** True where `asker` may hand a browser the picture of this address. */
export const mayBeHanded = (src: string, asker: PictureAsker): boolean => notHanded(src, asker) === null

/** The picture that `asker` holds at this address and how it stands: ready, still loading, missing or unreadable. */
export function usePicture(src: string | undefined, asker: PictureAsker): PictureState {
  const [settled, setSettled] = useState<{ src: string; outcome: Outcome } | null>(null)
  // Asked once an address, however often the shape is drawn again: an address is megabytes long.
  const refused = useMemo(() => (src === undefined ? null : notHanded(src, asker)), [src, asker])
  useEffect(() => {
    if (!src || refused !== null) return
    return acquire(src, asker, (outcome) => setSettled({ src, outcome }))
  }, [src, refused, asker])
  if (!src) return { status: 'missing', image: null }
  if (refused !== null) return { status: refused, image: null }
  if (!settled || settled.src !== src) return { status: 'loading', image: null }
  return typeof settled.outcome === 'string' ? { status: settled.outcome, image: null } : { status: 'ready', image: settled.outcome }
}

/** The pixels of a picture as the card is handed it. */
export function pixelsOnCard({ texture }: LoadedImage): number {
  const { width, height } = texture.image as { width: number; height: number }
  return width * height
}

/** A copy of a texture that repeats along both sides: it shares the decoded picture with the texture it was made of. */
function repeatingCopyOf(texture: Texture): Texture {
  const made = texture.clone()
  made.wrapS = made.wrapT = RepeatWrapping
  made.needsUpdate = true
  return made
}

/**
 * A twin of the texture of a picture that has loaded, which repeats along both sides: for a picture that fills
 * the canvas in tiles. It shares the decoded picture with the texture it was made of, and is a copy of its own on
 * the card, since a card keeps a texture by how it wraps: whoever counts what a stage holds weighs it under a
 * name of its own. Let go when its picture changes and when whoever asked goes away. Null for no picture.
 */
export function useRepeatingTwin(image: LoadedImage | null): Texture | null {
  const twin = useMemo(() => (image === null ? null : repeatingCopyOf(image.texture)), [image])
  useEffect(() => () => twin?.dispose(), [twin])
  return twin
}

/** The one twin of a texture that all who lay its picture by coordinates of their own share, and how many hold it. */
const sharedTwins = new WeakMap<Texture, { twin: Texture; holders: number }>()

/**
 * The repeating twin of the picture `image` that every holder shares: one, however many hold it, made for the
 * first. Nobody writes a repeat or an offset into it: a holder lays the repeat in the coordinates of what it
 * draws. Each holder gives it back once (`giveBackSharedTwin`).
 */
export function holdSharedTwin(image: LoadedImage): Texture {
  const kept = sharedTwins.get(image.texture) ?? { twin: repeatingCopyOf(image.texture), holders: 0 }
  kept.holders += 1
  sharedTwins.set(image.texture, kept)
  return kept.twin
}

/** Said once by each holder of the shared twin of `image`: the twin leaves the card with its last holder. */
export function giveBackSharedTwin(image: LoadedImage): void {
  const kept = sharedTwins.get(image.texture)
  if (kept === undefined) return
  kept.holders -= 1
  if (kept.holders > 0) return
  sharedTwins.delete(image.texture)
  kept.twin.dispose()
}

/** How many pictures each stage still waits for: a shape of it will draw them and has not drawn them yet. */
const awaitedOn = countOfStages(() => ({ pictures: 0 }))

/**
 * Says to `stage`, for as long as `comes` holds, that a shape of it will draw a picture which it has not drawn
 * yet: the stage has not answered its share, the picture is being read, or it waits for its turn to be drawn.
 * Said in the commit itself and not after it: whoever asks in the next turn is answered by what the stage shows.
 */
export function usePictureComes(stage: object, comes: boolean): void {
  useLayoutEffect(() => {
    if (!comes) return
    const awaited = awaitedOn(stage)
    awaited.pictures += 1
    return () => void (awaited.pictures -= 1)
  }, [stage, comes])
}

/**
 * True while a shape of `stage` waits for a picture that it will draw (`usePictureComes`): whoever keeps a
 * picture of the stage asks this before the picture is kept. A shape that stands without its picture for good,
 * or until the stage gives it a share of its pixels, waits for none.
 */
export const picturesOnTheirWay = (stage: object): boolean => awaitedOn(stage).pictures > 0
