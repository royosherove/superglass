import type { ArchDocument, ID } from '../model/types'

/** How many things of one kind a diagram does not carry of a file. */
export type LeftOut = { kind: string; count: number }

/** Why a file was not opened. No word from inside a file is ever in a refusal or a count. */
export type Refused =
  | { kind: 'tooLarge' }
  | { kind: 'tooMany'; shapes: number; connectors: number; most: number }
  | { kind: 'tooDeep' | 'tooManyValues' | 'tooWide' | 'nothingDrawn' | 'damaged' | 'notText' | 'notThis' }
  | { kind: 'own'; key: string; line?: number } // a refusal of the format's own, by a key of its own fixed table; `line`: the line of the file where the fault stands, counted from 1, where the reader knows it

/** What a reader hands back: a refusal, or the diagram with what was counted. */
export type Imported =
  | { refused: Refused }
  | {
      doc: ArchDocument
      /** `parts`: how many pages, graphs, blocks or boards the file holds. */
      counts: { parts: number; shapes: number; connectors: number }
      /** Which part the diagram is, counted from 1. Absent: the first. */
      part?: number
      leftOut: LeftOut[]
      /** Superglass laid the drawing out: the file says no places. */
      laidOut: boolean
      /** How many steps the story has that came with the file. Absent: none came with it. */
      storySteps?: number
      /** The layer of the diagram that is in hand as the diagram opens in the window. Absent: the layer that every new diagram opens with. */
      layerInHand?: ID
    }

/** How far the reading of a file is: the bytes walked of the bytes of the file, and the shapes and connectors so far. */
export type ImportProgress = { read: number; of: number; shapes: number; connectors: number }

/** What is told how far the reading is. The reading waits for its answer before it walks on. */
export type ImportListener = (at: ImportProgress) => void | Promise<void>

/** The reader of one format: bytes and a name in, the result out. */
export interface Importer {
  read(bytes: Uint8Array, fileName: string, options?: { progress?: ImportListener }): Promise<Imported>
  /** The words of its own kinds of what was left out, and of a shared kind that it says in other words. */
  leftOut?: Readonly<Record<string, { one: string; several: (n: string) => string }>>
  /** For each `own` key: the middle of its sentence, and what to do instead where there is something. */
  refusals?: Readonly<Record<string, { why: string; advice?: string }>>
}
