import type { ArchDocument, ID } from '../model/types'

/**
 * Whether the stage is a reader's: it presents a drawing that nobody edits, and it answers a pointer at rest
 * with what the drawing says there. The still stage of an embedded diagram says so once, before it is drawn
 * (src/embed/viewer/holdStill.ts); the stage of the app never does.
 */
let readers = false

export function aReaderLooks(): void {
  readers = true
}

export const stageIsAReaders = (): boolean => readers

/**
 * What whoever shows a drawing to a reader hands to the stage, each thing said once and asked for here: a part
 * of the stage that the app loads too imports no file of the embedded viewer. While nothing is handed in, as
 * on the canvas of the app, each part does what it does there.
 */
export interface HandedToTheStage {
  /**
   * The way of the reader into the diagram inside that shape of the open diagram. On the stage of a reader
   * every press of a person that goes inside is answered by it and by nothing else
   * (src/ui/linked/goInside.ts). Answers whether the stage now shows the diagram.
   */
  goesInside?: (nodeId: ID) => Promise<boolean>
  /**
   * Whether the stage of the reader would show the diagram inside that shape of the drawing. Nothing is made
   * of a diagram that it would not show. The answer is for whoever asks: the reader is told nothing. `waits`
   * says whether whoever asked still waits for the answer: once it says no, the work on the answer stops where
   * it next hands the thread back, and the promise fails.
   */
  showsInside?: (doc: ArchDocument, nodeId: ID, waits: () => boolean) => Promise<boolean>
  /**
   * Tells `left` each time the pointer leaves the page of the stage, which hears no move of it from then on.
   * Answers with the way to stop.
   */
  pointerLeaves?: (left: () => void) => () => void
  /**
   * The boxes of what stands over the stage and yields to nothing that comes for a pointer at rest (a bar, a
   * plate), in the pixels of the window of the stage.
   */
  stands?: () => readonly { left: number; top: number; right: number; bottom: number }[]
  /**
   * Those of them that stay whatever the reader does. The names of a drawing that is framed close are laid out
   * clear of these (names/overTheStage.ts).
   */
  stays?: () => readonly { left: number; top: number; right: number; bottom: number }[]
  /**
   * The bar that comes and goes with the pointer, as the box that it has while it is away too. In the 3D view, and in
   * a drawing that is framed close, a name stands there only where it has no other place.
   */
  comes?: () => readonly { left: number; top: number; right: number; bottom: number }[]
  /**
   * The drawing is shown for a phone (`screen` of a block, src/embed/block/blockOptions.ts): the 3D view of all of
   * it is framed as close as its sheets, shapes, connectors and names allow (stage/rig/framing.ts), and no view
   * cube stands on the stage (stage/cubeShown.ts).
   */
  forAPhone?: boolean
  /**
   * The 3D view of all of the drawing is framed as close as for a phone, but from the corner and with the cube,
   * whose corner stays free of shapes and names (`screen` of a block again). For a phone it is always so.
   */
  close?: boolean
  /** What Fit of the bar does in place of the fit of everything (src/embed/viewer/phoneView.ts). */
  fits?: () => void
  /** How much larger than itself the mark of a shape that holds a diagram is drawn now, so that it is noticed: 1 is its own size. */
  markSwells?: () => number
  /** Told each time the reader turns the view by the view cube: by a drag on it, or by a click on a side of it. */
  cubeTurned?: () => void
}

let handed: HandedToTheStage = {}

/** Hands things to the stage of a reader. What was handed before, and is not handed anew, stands. */
export function handToTheStage(more: HandedToTheStage): void {
  handed = { ...handed, ...more }
}

/** What was handed to the stage: nothing on the canvas of the app. */
export const handedToTheStage = (): Readonly<HandedToTheStage> => handed
