import type { Moves } from '../ranks.ts'

/*
 * WHAT THE TABLE'S ONE READER READS (e2e/stage-room/read.ts), as plain boxes: the rules of a cell (./judge.ts)
 * are pure functions of these, so that unit cases can hand them the looks' own figures.
 */

export interface Box {
  x: number
  y: number
  width: number
  height: number
}

export interface Thing {
  /** Its row of src/stageRoom/ranks.ts, or `unlisted:<what the page calls it>` for a thing no row names. */
  id: string
  /** What a person calls it. */
  name: string
  /** Of the page, or drawn by the scene (which says its box itself). */
  of: 'page' | 'drawing'
  /** In px of the window. */
  box: Box
  pressable: boolean
  moves: Moves
  /** The controls inside it that are in sight, how many of them a press reaches, and the first that it does not reach with what lies on it. */
  controls: number
  reached: number
  notReached: string | null
  /** The shape a drawn thing is of, where the scene says it (a shape's name). */
  shape?: string
  /** What a link's plate says, where the scene says it ("from Source control"); what a message says. */
  words?: string
  /** Which of its row's things a drawn thing is (a link's plate: its connector and end), where its row names its objects. */
  key?: string
  /** What the stage's room did to stand a drawn thing where it is, where the scene says it: '' at its home, 'sent'. */
  gave?: string
}

/**
 * What the page says the stage's room gave a thing it placed (`data-room`, `data-room-at`, `data-room-gave`:
 * src/ui/stageRoom/useStagePlace.ts), beside what the room's last pass holds for it (`window.__arch3d.stageRoom`).
 */
export interface Said {
  /** The thing's id, as the page says it. */
  id: string
  /** Of a thing the drawing draws and the room stood (a link's plate): which of its row's things it is. Left out: a thing of the page. */
  key?: string
  /** Where the page says the room put it, in px of the window; null where it is hidden or has nothing to stand at. */
  at: Box | null
  /** What it did to stand there: '' its first wish, 'sent', 'shrink', 'onShape', 'hide'; null where the page says none. */
  gave: string | null
  /** The page says it stands folded to its one button (`data-folded`: src/ui/stageRoom/barInRoom.ts). */
  folded: boolean
  /** The same thing in the room's last pass; null where that pass holds no place for it. */
  door: { at: Box | null; gave: string } | null
}

export interface Shape {
  id: string
  name: string
  /** The middle of its body, where a person presses it, in px of the window. */
  middle: { x: number; y: number }
  /** The box of its eight corners. */
  box: Box
  /** A zone holds other shapes: its middle is an empty place, or another's. */
  zone: boolean
  selected: boolean
  textSize: number
  /** What a press on its middle meets: null for the drawing itself, else the thing in the way. */
  under: string | null
  /** The read thing of the page that lies in the way, by its id of ../ranks.ts: null for the drawing itself, and for what no row reads. */
  underThing: string | null
}

export interface Room {
  window: { width: number; height: number }
  /** The stage: the canvas, in px of the window. */
  stage: Box
  flat: boolean
  things: Thing[]
  shapes: Shape[]
  /** What the room placed, as the page says it: nothing on a build whose things the room does not place yet. */
  said: Said[]
  /** The things that told the room a fit keeps no room for them (`room: 'none'` of ../types.ts, in the room's last pass), by their ids: such a thing lies over the drawing by rule. */
  noRoomKept: string[]
  /** What the status line says in this frame: the sentence of no room stands there and nowhere else (src/ui/stageRoom/noRoomNotice.ts). */
  statusLine: string
}

/** The room read in every frame for a while: how many frames, and for each thing how it stood. */
export interface Stood {
  frames: number
  things: (Pick<Thing, 'id' | 'name' | 'of' | 'moves'> & { framesSeen: number; timesMoved: number; furthest: number })[]
}
