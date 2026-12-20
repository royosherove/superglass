import type { ExplanationBlock, ID } from '../../model/types'

/**
 * The design document as DATA: sections of blocks. `designDocument` (build.ts) makes it from the drawing;
 * `documentMarkdown` and `documentHtml` write it out. Every string in it is PLAIN WORDS (a person's, or a
 * sentence of the app): the format that writes it escapes it. Only an explanation's blocks become markup.
 */

/** The sections a document may have, by the name a caller asks for them with. */
export type SectionId = 'title' | 'short' | 'glance' | 'layers' | 'inside' | 'threats' | 'scenarios' | 'check' | 'decisions' | 'made'

/** A picture the document asks for: the drawing from above, whole or one layer of it, of the main diagram or of one inside. */
export interface PictureAsked {
  /** What the picture is handed in under (`documentHtml`'s `pictures`). Never written into the document. */
  key: string
  /** The diagram it shows: null for the main one. */
  diagram: ID | null
  /** The one layer it shows; absent: every layer. */
  layer?: ID
  /** What it shows, in words: its caption, and what a reader who cannot see it is told. */
  shows: string
  /** An overview: each layer it shows is drawn larger after it, so it stands whole in the page's column, however small its words. */
  overview?: true
}

export type HeadingLevel = 1 | 2 | 3 | 4 | 5 | 6

export type DocBlock =
  /** `page`: in print this heading begins a page (a layer, a diagram inside). */
  | { block: 'heading'; level: HeadingLevel; words: string; page?: true }
  /** One paragraph. */
  | { block: 'words'; words: string }
  | { block: 'list'; items: string[]; ordered?: true }
  | { block: 'table'; head: string[]; rows: string[][] }
  | ({ block: 'picture' } & PictureAsked)
  /** The shapes with nothing to say, in one line: "Also on this layer: a, b." */
  | { block: 'others'; lead: string; names: string[] }
  /** A person's explanation, its own headings written at `level`. */
  | { block: 'explanation'; blocks: ExplanationBlock[]; level: HeadingLevel }
  /** Blocks that belong together (a shape's): in print not broken over two pages. */
  | { block: 'together'; blocks: DocBlock[] }

export interface DocSection {
  id: SectionId
  blocks: DocBlock[]
}

export interface DesignDocument {
  /** The drawing's name. */
  name: string
  /** The moment it was made, as it was handed in. */
  made: string
  sections: DocSection[]
  /**
   * The same sections as a file or an agent gets them as text: each name that the drawing brought (a shape's, a
   * layer's, the words on a connector) in quotes, as the outline writes a name. Absent in a document that was
   * written by hand and names nothing of a drawing.
   */
  forText?: DocSection[]
  /** How many scenarios were run for it. */
  scenariosRun: number
  holds: DocumentHolds
}

/** What a document holds and what it lacks, counted: the dialog says it in one line before the file is saved. */
export interface DocumentHolds {
  /** The shapes of the main diagram, and its layers. */
  shapes: number
  layers: number
  /** The shapes of the diagrams inside, and how many diagrams those are. */
  shapesInside: number
  diagramsInside: number
  decisions: number
  /** How many things the check found to fix; null where nothing runs, so nothing was checked. */
  toFix: number | null
  /** The shapes the document tells nothing of but their name (those of "Also on this layer"). */
  quiet: number
}

/** What a caller tells `designDocument`. */
export interface DocumentTold {
  /** The moment the document is made (an ISO date and time): pure code reads no clock. */
  made: string
  /** The sections wanted; absent: all of them. Always written in the document's own order. */
  sections?: readonly SectionId[]
  /** The scenarios wanted, by name; absent: every scenario of the drawing, eight at most. */
  scenarios?: readonly string[]
  /**
   * Made in the Basic interface, where nothing runs and nothing is checked: a drawing that holds no scenario of
   * its own is then told as what is drawn. Absent: a factory wherever a shape takes part in a run.
   */
  inBasic?: boolean
  /**
   * On a drawing with phases, the phase the document is of: it then tells the drawing as of that phase. Absent,
   * or the id of no phase of the drawing: every phase at once, each scenario worked out phase by phase.
   */
  phase?: ID
  /**
   * The most visits to shapes that the document's own runs may record together, in the engine's count: a run that
   * ends at it ends the making (`DocumentOutgrown` of runs.ts). Absent: no bound, as where the app's own page makes it.
   */
  visitsAtMost?: number
}
