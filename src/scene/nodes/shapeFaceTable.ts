import type { RefObject } from 'react'
import type { Camera, Object3D, Texture } from 'three'
import type { DocFile } from '../../files/table'
import type { ID } from '../../model/types'
import { farOf } from '../noteDoc/farOfReader'
import { countOfStages } from '../noteDoc/noteDocShares'
import type { PageClaim } from '../noteDoc/noteDocShares'
import { giveBackSharedTwin, holdSharedTwin } from './imageTextures'
import type { LoadedImage } from './imageTextures'

/*
 * The shapes of one stage that wear a picture on their tops, picture by picture. However many shapes wear one
 * picture, ONE of them holds it for all: it asks the bytes, loads them, asks the count of the stage once a frame
 * and says what is drawn; the others draw what it says. So 2,000 shapes of one picture are one texture, one
 * weight in the count and one claim a frame.
 */

/** One shape that wears a picture on its top: where it stands, and which shape of the drawing it is. */
export interface FaceSeat {
  place: RefObject<Object3D | null>
  nodeId: ID
}

/** What every top of one picture draws: the twin that they share, and the width of the picture divided by its height. */
export interface FaceTwin {
  of: LoadedImage
  map: Texture
  aspect: number
}

interface Worn {
  seats: Set<FaceSeat>
  holder: FaceSeat
  twin: FaceTwin | null
}

/** The tops of one stage, with none worn yet. */
export function shapeFaces() {
  const worn = new Map<DocFile, Worn>()
  const watchers = new Set<() => void>()
  const tell = (): void => {
    for (const heard of [...watchers]) heard()
  }
  const letGo = (twin: FaceTwin | null): void => {
    if (twin !== null) giveBackSharedTwin(twin.of)
  }
  return {
    /** Hears whenever a holder or what a picture draws changes; answers how to stop hearing. */
    watch(heard: () => void): () => void {
      watchers.add(heard)
      return () => void watchers.delete(heard)
    },
    /**
     * A shape begins to wear the picture of `file`; the answer is said once, when it wears it no longer. The first
     * shape of a picture holds it. When the holder goes, the shape that came last holds it next: shapes that
     * go in the order in which they came then change the holder once, not once a shape.
     */
    join(file: DocFile, seat: FaceSeat): () => void {
      const known = worn.get(file)
      if (known) known.seats.add(seat)
      else {
        worn.set(file, { seats: new Set([seat]), holder: seat, twin: null })
        tell()
      }
      return () => {
        const left = worn.get(file)
        if (left === undefined || !left.seats.delete(seat)) return
        if (left.seats.size === 0) {
          letGo(left.twin)
          worn.delete(file)
        } else if (left.holder === seat) {
          left.holder = [...left.seats][left.seats.size - 1]
          tell()
        }
      }
    },
    /** Whether this shape holds the picture of `file` for all that wear it. */
    holds(file: DocFile, seat: FaceSeat): boolean {
      return worn.get(file)?.holder === seat
    },
    /** What the tops of `file` draw now: null while nothing is drawn. The same object until it changes. */
    twinOf(file: DocFile): FaceTwin | null {
      return worn.get(file)?.twin ?? null
    },
    /**
     * Said by the holder: the picture that the tops of `file` draw from now on, or null where they draw none. What
     * was drawn stays until the holder says otherwise, so a holder that is new changes nothing while it asks.
     */
    shows(file: DocFile, image: LoadedImage | null): void {
      const known = worn.get(file)
      if (known === undefined || (known.twin?.of ?? null) === image) return
      const before = known.twin
      known.twin = image === null ? null : { of: image, map: holdSharedTwin(image), aspect: image.aspect }
      letGo(before)
      tell()
    },
    /** Where the shapes of `file` stand before the count: in hand where one of them is selected, and as far as the nearest. */
    stands(file: DocFile, camera: Camera, selected: readonly ID[]): PageClaim {
      const picked = selected.length === 0 ? null : new Set(selected)
      let inHand = false
      let far = Number.POSITIVE_INFINITY
      for (const { place, nodeId } of worn.get(file)?.seats ?? []) {
        inHand ||= picked !== null && picked.has(nodeId)
        if (place.current) far = Math.min(far, farOf(place.current, camera))
      }
      return { inHand, far }
    },
  }
}

export type ShapeFaces = ReturnType<typeof shapeFaces>

/** The tops of the shapes of a stage: one table a stage. */
export const shapeFacesOn = countOfStages(shapeFaces)
