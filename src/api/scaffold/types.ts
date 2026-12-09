import type { ID } from '../../model/types'
import type { StarterNames } from './mark'

/**
 * A starter repository made from a drawing, as DATA: a list of paths and texts (docs/scaffold.md). `scaffoldOf`
 * (index.ts) makes it; the command line writes it into a folder, and every door says it by `scaffoldSays`.
 */

/** One file of the starter. */
export interface ScaffoldFile {
  /** Relative to the starter's folder, its parts joined by "/". */
  path: string
  text: string
  /** How many places in it are left for a person to write: counted as they were laid, never searched for. */
  toWrite: number
}

/** Where one shape that works has its place: its own file, or the page that holds its heading. */
export interface ScaffoldHome {
  /** The diagram the shape is in: null for the main one. */
  diagram: ID | null
  node: ID
  path: string
}

/** What a caller tells `scaffoldOf`. Nothing of a clock: the same drawing gives the same bytes on any day. */
export interface ScaffoldTold {
  /** On a drawing with phases, the phase the starter is of. Absent, or the id of no phase: the whole drawing. */
  phase?: ID
  /** The names of the starter that the folder to be written holds. Absent: a new starter's. */
  names?: StarterNames
}

export interface Scaffold {
  /** The drawing's name. */
  name: string
  files: ScaffoldFile[]
  /** The two names that this starter has. */
  names: StarterNames
  /** The shapes that work and so have a place. */
  shapes: number
  /** The places left for a person to write, in every file together. */
  toWrite: number
  homes: ScaffoldHome[]
  /** The diagrams the document keeps that no working shape opens: they are not in the starter. */
  leftOut: number
  /** What the drawing's own file carries as pasted: AWS account numbers, and files kept inside the drawing. */
  whole: { accounts: number; files: number }
  /** The drawing is marked as not meant to run: no figure of a run is written. */
  notMeantToRun: boolean
}
