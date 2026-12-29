import type { ID } from '../../model/types'
import type { ScreenBox } from './place'

/**
 * The small 3D model that a recording shows at the picture it draws: whoever draws the recording lays it
 * (src/export/hoverLaid.ts), the stage draws it (./FilmMiniature.tsx), and what it keeps of the canvas is said
 * here for the card that the recording shows. It shares nothing with the model of the person at the page
 * (./state.ts). It holds all that the drawing of it asks beside the stage: the same moment of the same recording
 * is the same model, however often and at whatever pace it is drawn.
 */
export interface FilmModelLaid {
  readonly shape: ID
  /** The millisecond of the recording at which it came: a model that comes again over the same shape is another one. */
  readonly came: number
  /** The millisecond that is drawn. */
  readonly ms: number
  /** How large it is drawn while it comes and goes, in its own sizes. */
  readonly size: number
  /** How long it has turned, in milliseconds. */
  readonly turned: number
  /** How far it is grown toward its place in hand, from 0 to 1. */
  readonly grown: number
  readonly inHand: boolean
  /** It has begun to shrink away. */
  readonly goes: boolean
  /** Its shape was selected: it wore the handles of a selection. */
  readonly selected: boolean
}

const NOTHING: readonly ScreenBox[] = []

/** The longest that a picture waits for a model to be made, in milliseconds. */
const PATIENCE = 5000

let laid: FilmModelLaid | null = null
/** A recording with a model is being drawn: from the first model it lays until all of it is taken back. */
let drawn = false
let keeps = NOTHING
/** The model that stands made, by the millisecond at which it came; null while none does. */
let madeFor: number | null = null
/** No picture waits for a model any more: one did not come in its time, or what makes them did not load. */
let given = false
const listeners = new Set<() => void>()
const waiting = new Set<() => void>()

const tell = (those: Set<() => void>): void => {
  for (const listener of those) listener()
}

/** The model of the picture that is drawn; null where it shows none. */
export const filmModelLaid = (): FilmModelLaid | null => laid

/** Whether a recording that has shown a model is still being drawn. */
export const filmHasModels = (): boolean => drawn

/** Lays the model of the next picture, or none. */
export function layFilmModel(next: FilmModelLaid | null): void {
  const another = next?.came !== laid?.came
  laid = next
  if (another) {
    keeps = NOTHING
    drawn ||= next !== null
    tell(listeners)
  }
}

/** Takes back every model of a recording: nothing of it is on the stage any more. */
export function endFilmModels(): void {
  if (!drawn) return
  laid = null
  drawn = false
  keeps = NOTHING
  madeFor = null
  given = false
  tell(listeners)
  tell(waiting)
}

/** Calls the listener whenever another model is laid or none, and when all are taken back; what it returns ends that. */
export function onFilmModel(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** The stage says that the model that came at `came` stands made, or that it cannot be made. */
export function sayFilmModelMade(came: number): void {
  madeFor = came
  tell(waiting)
}

/** What makes the models did not load: no picture waits for one. */
export function giveUpFilmModels(): void {
  given = true
  tell(waiting)
}

/**
 * Resolves once the model that is laid can be drawn, or cannot be made: at once where none is laid and where no
 * stage draws one. A model that is not there in its time is waited for no longer, nor is one after it.
 */
export function filmModelMade(): Promise<void> {
  const ready = (): boolean => laid === null || given || listeners.size === 0 || madeFor === laid.came
  if (ready()) return Promise.resolve()
  return new Promise((resolve) => {
    const look = (): void => {
      if (!ready()) return
      clearTimeout(timer)
      waiting.delete(look)
      resolve()
    }
    const timer = setTimeout(giveUpFilmModels, PATIENCE)
    waiting.add(look)
  })
}

/** What the model of the picture keeps of the canvas, in pixels of the stage (`keptFor`, ./state.ts): nothing where none stands and from where it begins to go. */
export const filmModelKeeps = (): readonly ScreenBox[] => keeps

/** The stage says what the model that it drew keeps. */
export function sayFilmModelKeeps(boxes: readonly ScreenBox[]): void {
  keeps = boxes
}
