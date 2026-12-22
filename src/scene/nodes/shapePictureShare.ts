import { useFrame, useThree } from '@react-three/fiber'
import { useCallback, useEffect, useMemo, useState } from 'react'
import type { RefObject } from 'react'
import type { Camera, Object3D } from 'three'
import { drawnSize, MOST_PIXELS_OF_A_SHAPE } from '../../art/drawnSize'
import { sizeSaid } from '../../art/imageText'
import type { ID } from '../../model/types'
import { useUI } from '../../store/uiStore'
import { invalidate } from '../bridge'
import { farOf } from '../noteDoc/farOfReader'
import { countOfStages } from '../noteDoc/noteDocShares'
import type { PageClaim } from '../noteDoc/noteDocShares'
import { PIXELS_OF_SHAPES_ON_STAGE, pictureShares } from '../noteDoc/notePictureShares'
import type { PictureShares } from '../noteDoc/notePictureShares'

/*
 * The share of an image shape in the pixels that the pictures of its stage hold at once. A shape asks with the
 * pixels of its picture and holds its texture only while the stage gives it its share: the shape in hand first,
 * then the nearest (src/scene/noteDoc/notePictureShares.ts). The others keep a bare slab that says why. Shapes
 * that show one picture share its texture, so the stage weighs that picture once for all of them.
 */

/**
 * The pixels that the card is handed for a picture, as far as the picture says before it has loaded: by the
 * size in its first bytes; null where they say none (an SVG picture, a kind whose bytes are not read).
 */
export function pixelsSaid(src: string): number | null {
  const said = sizeSaid(src)
  if (said === null) return null
  const { width, height } = drawnSize(said.width, said.height)
  return Math.min(width * height, MOST_PIXELS_OF_A_SHAPE)
}

/**
 * What a shape is told of its share: the pixels that it may hold, 0 where it waits for a nearer shape to give
 * some back, null until the stage has answered.
 */
export type ShapeShare = number | null

/**
 * One name for each picture that the shapes of a stage show, however many shapes show it and however many
 * copies of its address the drawing holds. An address is megabytes long: it is looked up where a shape first
 * asks, and what is said in every frame is the name.
 */
export function pictureNames() {
  const held = new Map<string, { holders: number }>()
  return {
    /** The name of the picture at `src`, the same for all who hold it, until each has given it back. */
    hold(src: string): object {
      const name = held.get(src) ?? { holders: 0 }
      name.holders += 1
      held.set(src, name)
      return name
    },
    /** Said once by each who held the name of the picture at `src`. */
    giveBack(src: string): void {
      const name = held.get(src)
      if (name === undefined) return
      name.holders -= 1
      if (name.holders === 0) held.delete(src)
    },
  }
}

/** What a stage keeps of the pictures of its image shapes: the count of their pixels and the names of the pictures. */
export interface ShapePictures<Shape> {
  count: PictureShares<Shape>
  names: ReturnType<typeof pictureNames>
}

/** What a stage keeps of the pictures of its image shapes, with none asked for yet. */
export function shapePictures<Shape>(): ShapePictures<Shape> {
  return { count: pictureShares<Shape>(PIXELS_OF_SHAPES_ON_STAGE), names: pictureNames() }
}

/**
 * One shape that shows the picture at `src`, before the count of its stage, frame by frame. The count answers
 * in the frame after an ask, so what the shape may hold is the weight that it asked with in the frame before: a
 * picture that turns out heavier than it asked for is not within its share until the count has answered its
 * true weight. The shape asks by the name of its picture: the count weighs one picture once.
 */
export function shapeAsks<Shape>({ count, names }: ShapePictures<Shape>, shape: Shape, src: string) {
  let askedBefore: number | null = null
  // Held from the first frame on: a shape that is never drawn holds no name.
  let picture: object | null = null
  return {
    /** Said once a frame: where the shape stands and what its picture weighs. `asksAFrame`: the count answers otherwise in the next. */
    frame(where: PageClaim, weight: number): { share: ShapeShare; asksAFrame: boolean } {
      picture ??= names.hold(src)
      const answered = askedBefore
      askedBefore = weight
      const asksAFrame = count.claim(shape, { ...where, count: 1, weight, picture })
      return { share: answered === null ? null : count.shareOf(shape) > 0 ? answered : 0, asksAFrame }
    },
    /** The shape is gone: it asks for nothing until its next frame. */
    release(): void {
      askedBefore = null
      if (picture !== null) names.giveBack(src)
      picture = null
      count.release(shape)
    },
  }
}

/**
 * The most pixels of pictures that the image shapes of one stage begin to draw in one frame. The card is handed
 * a picture in the frame that first draws it, and the page answers nothing meanwhile: the largest picture takes
 * it more than a tenth of a second, sixteen at once more than two seconds.
 */
export const PIXELS_FIRST_DRAWN_A_FRAME = MOST_PIXELS_OF_A_SHAPE

/**
 * The turns in which pictures are first drawn: in each frame as many as weigh `most` together, and the first
 * that asks whatever it weighs.
 */
export function drawingTurns(most: number) {
  let frame: number | null = null
  let left = most
  return {
    /** True where a picture of `weight` is first drawn after the frame `now`: asked once more in a later frame where not. */
    takes(now: number, weight: number): boolean {
      if (now !== frame) left = most
      frame = now
      if (left < most && weight > left) return false
      left -= weight
      return true
    },
  }
}

const turnsOn = countOfStages(() => drawingTurns(PIXELS_FIRST_DRAWN_A_FRAME))

/**
 * True once a picture that has loaded, of `pixels` on the card, has its turn to be drawn; null for a picture
 * that is not there to draw. One that has its turn keeps it.
 */
export function useDrawingTurn(pixels: number | null): boolean {
  const stage = useThree((state) => state.scene)
  const turns = useMemo(() => turnsOn(stage), [stage])
  const [taken, setTaken] = useState(false)
  useFrame(({ clock }) => {
    if (taken || pixels === null) return
    if (turns.takes(clock.elapsedTime, pixels)) setTaken(true)
    invalidate()
  })
  return taken
}

/** What the pictures of image shapes hold, one count a stage. */
const shapePicturesOn = countOfStages(() => shapePictures<object>())

/**
 * The share of the shape that stands at `place` for its picture `src`, asked in every frame that is drawn; a
 * shape without a picture asks for nothing. `weighed`: said by whoever loaded the picture, with the pixels that
 * the card is handed: the shape asks with them from then on, while it shows that picture. Until its weight is
 * known (`weightKnown`: by its first bytes, or once it has loaded) a picture asks as the largest that a shape
 * draws, and a shape that waits then waits for its turn to load, not for a person to come nearer.
 */
export function useShapePictureShare(src: string | undefined, nodeId: ID | undefined, place: RefObject<Object3D | null>): PictureShare {
  const stands = useCallback((shape: Object3D, camera: Camera) => ({ inHand: nodeId !== undefined && useUI.getState().selection.nodeIds.includes(nodeId), far: farOf(shape, camera) }), [nodeId])
  return usePictureShare(src, src, place, stands)
}

/** The name under which a stage weighs the repeating twin of its canvas picture: one a stage, and no address of a picture. */
export const CANVAS_TWIN = 'the repeating twin of the canvas picture'

/** The canvas picture asks before every shape: as one in hand, nearer than any. */
export const BEFORE_EVERY_SHAPE: PageClaim = { inHand: true, far: -1 }

const beforeEveryShape = (): PageClaim => BEFORE_EVERY_SHAPE

/**
 * The share of the canvas picture `src`, which the mesh at `place` repeats: asked of the count of the picture
 * shapes of its stage, before each of them. Its texture is a twin that repeats, a copy of its own on the card
 * (imageTextures.ts `useRepeatingTwin`): it is weighed under a name of its own, beside the same picture on a shape.
 */
export function useCanvasPictureShare(src: string | undefined, place: RefObject<Object3D | null>): PictureShare {
  return usePictureShare(src, CANVAS_TWIN, place, beforeEveryShape)
}

/** The name under which a stage weighs the twin that the tops of its shapes share for the picture `src`: one a picture. */
const faceTwinNamed = (src: string): string => `the repeating twin on shapes of ${src}`

/**
 * The share of the picture `src` that shapes wear on their tops, asked ONCE a frame for all of them by whoever
 * holds it at `place`. `stands`: where the nearest of those shapes stands before the count. Their texture is a
 * twin that repeats, one for all of them (imageTextures.ts `holdSharedTwin`): it is weighed once, under a name of
 * its own, beside the same picture on a picture shape.
 */
export function useFacePictureShare(src: string | undefined, place: RefObject<Object3D | null>, stands: (holder: Object3D, camera: Camera) => PageClaim): PictureShare {
  const name = useMemo(() => (src === undefined ? undefined : faceTwinNamed(src)), [src])
  return usePictureShare(src, name, place, stands)
}

/** What whoever asks is told of its share, and how it says the weight of its picture: see `useShapePictureShare`. */
export interface PictureShare {
  share: ShapeShare
  weightKnown: boolean
  weighed: (pixels: number) => void
}

/** The share of whoever stands at `place` for the picture `src`, weighed under `name`; `stands`: where it stands before the count, asked in every frame. */
function usePictureShare(src: string | undefined, name: string | undefined, place: RefObject<Object3D | null>, stands: (shape: Object3D, camera: Camera) => PageClaim): PictureShare {
  const stage = useThree((state) => state.scene)
  const asks = useMemo(() => (src && name ? shapeAsks(shapePicturesOn(stage), place, name) : null), [stage, place, src, name])
  const said = useMemo(() => (src ? pixelsSaid(src) : null), [src])
  const [loaded, setLoaded] = useState<{ src: string; pixels: number } | null>(null)
  const weight = loaded !== null && loaded.src === src ? loaded.pixels : said
  // What the stage told the shape of the picture that it shows: of another picture it has been told nothing yet.
  const [told, setTold] = useState<{ src: string; share: ShapeShare } | null>(null)
  const share = told !== null && told.src === src ? told.share : null
  useEffect(() => () => asks?.release(), [asks])
  useFrame(({ camera }) => {
    const shape = place.current
    if (!shape || !src || !asks) return
    const now = asks.frame(stands(shape, camera), weight ?? MOST_PIXELS_OF_A_SHAPE)
    if (now.asksAFrame) invalidate()
    if (now.share !== share) setTold({ src, share: now.share })
  })
  const weighed = useCallback(
    (pixels: number) => {
      if (!src) return
      setLoaded((was) => (was !== null && was.src === src && was.pixels === pixels ? was : { src, pixels }))
      invalidate()
    },
    [src],
  )
  return { share, weightKnown: weight !== null, weighed }
}
