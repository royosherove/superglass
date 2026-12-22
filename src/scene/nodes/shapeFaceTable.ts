import type { RefObject } from 'react'
import type { Camera, Object3D, Texture } from 'three'
import type { DocFile } from '../../files/table'
import type { ID } from '../../model/types'
import { farOf } from '../noteDoc/farOfReader'
import { saysNow } from '../overlay/notify'
import { countOfStages } from '../noteDoc/noteDocShares'
import type { PageClaim } from '../noteDoc/noteDocShares'
import { giveBackSharedTwin, holdSharedTwin } from './imageTextures'
import type { LoadedImage } from './imageTextures'
import { facesNotDrawn } from './shapeFaceSays'
import type { FaceUndrawn } from './shapeFaceSays'

/*
 * The shapes of one stage that wear a picture on their tops, picture by picture. However many shapes wear one
 * picture, ONE of them holds it for all: it asks the bytes, loads them, asks the count of the stage once a frame
 * and says what is drawn; the others draw what it says. So 2,000 shapes of one picture are one texture, one
 * weight in the count and one claim a frame.
 *
 * The pictures that the tops do not draw are said in ONE sentence a stage, however many they are: each holder
 * tells the table the sentence of its picture, and the table speaks once after the changes of one go, in the
 * stead of what it said before. The sentence leaves with the last picture that it is said of. A picture that
 * the stage gives no share is counted only once no picture of the stage asks any more: while one still asks
 * for its share, its bytes or its turn, the shares may move, and a picture that is drawn in the end is never said.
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
  /** The sentence of this picture where the tops do not draw it. */
  says: string | null
  /** Its holder still asks for its share, its bytes or its turn. */
  asks: boolean
  /** Its sentence is of no share, and the stage has not stood settled since it was told. */
  waits: boolean
}

/** What a holder tells of its picture: that it still asks, or the sentence where the tops do not draw it (null: nothing to say) and whether that is for the share of the stage. */
export type FaceTold = 'asks' | { says: string | null; byShare: boolean }

/**
 * How a table keeps its one sentence on the page: `now` in the stead of `before`, null where there is none;
 * `more`: `now` counts a picture that `before` did not.
 */
export type FaceSayer = (before: string | null, now: string | null, more: boolean) => void

/** The tops of one stage, with none worn yet. `sayer`: how the sentence of the pictures that are not drawn is kept on the page. */
export function shapeFaces(sayer: FaceSayer) {
  const worn = new Map<DocFile, Worn>()
  /** The pictures that the tops do not draw, in the order in which shapes began to wear them. */
  const undrawn = (): (FaceUndrawn & { file: DocFile })[] => [...worn].flatMap(([file, { says, waits }]) => (says === null || waits ? [] : [{ file, name: file.name, says }]))
  /** What the table said last, and of which pictures. */
  let said: { sentence: string | null; of: ReadonlySet<DocFile> } = { sentence: null, of: new Set() }
  let due = false
  const speak = (): void => {
    due = false
    const pictures = [...worn.values()]
    if (!pictures.some(({ asks }) => asks)) for (const settled of pictures) settled.waits = false
    const now = undrawn()
    const sentence = facesNotDrawn(now)
    if (sentence !== said.sentence) sayer(said.sentence, sentence, now.some(({ file }) => !said.of.has(file)))
    said = { sentence, of: new Set(now.map(({ file }) => file)) }
  }
  /** Speaks once after everything that changes in this go: 2,000 holders that tell in one commit are one saying. */
  const speakSoon = (): void => {
    if (due) return
    due = true
    queueMicrotask(speak)
  }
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
        worn.set(file, { seats: new Set([seat]), holder: seat, twin: null, says: null, asks: true, waits: false })
        tell()
      }
      return () => {
        const left = worn.get(file)
        if (left === undefined || !left.seats.delete(seat)) return
        if (left.seats.size === 0) {
          letGo(left.twin)
          worn.delete(file)
          if (left.says !== null || left.asks) speakSoon()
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
    /** Said by the holder of the picture of `file`. While it asks, what it told before stands. */
    tells(file: DocFile, told: FaceTold): void {
      const known = worn.get(file)
      if (known === undefined) return
      const asks = told === 'asks'
      const says = asks ? known.says : told.says
      if (known.asks === asks && known.says === says) return
      if (!asks && known.says !== says) known.waits = told.byShare && says !== null
      known.asks = asks
      known.says = says
      speakSoon()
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
export const shapeFacesOn = countOfStages(() => shapeFaces(saysNow))
