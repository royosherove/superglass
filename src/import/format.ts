import type { Importer } from './result'

/** One format of another diagram tool, as a row of the list: what tells such a file, what Open offers for it, and how a sentence names it. */
export interface ImportFormat {
  /** The teller's word and the folder's name: 'mermaid'. A literal: each row is written `as const satisfies ImportFormat`. */
  word: string
  /** As a sentence names it: 'Mermaid', 'draw.io'. */
  name: string
  /** What stands before the name: "a Mermaid file", "an Excalidraw file". */
  article: 'a' | 'an'
  /** What one such file holds, as a refusal names it: "is not a DOT graph", "is not an Excalidraw drawing", "is not a factory definition file". */
  thing: 'diagram' | 'graph' | 'drawing' | 'file'
  /** What `tooMany` counts beside the connectors: 'shapes and zones together'. */
  counted: string
  /** Lower case, with the dot. Open offers them, a path that an agent names must end in one, and where `nameTells` they tell the format. */
  endings: readonly string[]
  /** Whether an ending tells the format where the bytes tell nothing and the head is text. draw.io: false. */
  nameTells: boolean
  /** Endings that tell the format too and are no gate, and that Open offers only where `alsoOffered` holds them: a file that the reader refuses in a sentence of its own (a Visio stencil, an Excalidraw library), or one that any folder holds (Markdown). */
  toldAlso?: readonly string[]
  /** Endings that Open offers besides. They tell nothing unless `toldAlso` holds them too. draw.io: ['.xml']. */
  alsoOffered?: readonly string[]
  /** The type under which the Open dialog lists the endings: 'text/plain', 'application/json', 'application/xml', 'application/octet-stream'. */
  type: string
  /** Whether a file that a browser gives this type, while it is held over the drawing, may be this format. Absent: no type is known for it. */
  heldAs?: (type: string) => boolean
  /** The first 1,024 bytes as text, byte order mark and leading blanks off: is it this format for sure. `whole`: the text is the whole file. */
  head?: (text: string, whole: boolean) => boolean
  /** For a zip: its first 1,024 bytes as latin1, and the file's name in lower case. */
  zip?: (head: string, lowerName: string) => boolean
  /** A larger file is refused before a byte of it is read. */
  fileBytes: number
  /** What a file holds several of: ['page', 'pages'], ['graph', 'graphs'], ['diagram', 'diagrams'], ['board', 'boards']. */
  part: readonly [one: string, several: string]
  /** The file is plain text: kept as a file it can be handed to an agent, and a drop keeps it where its reader does not open it. */
  plainText: boolean
  /** A drop opens it only where it came alone; among other files it is the file it was. */
  aloneInADrop?: boolean
  /** Where its reader does not open it, a drop keeps it with no sentence of the import. */
  quietWhenKept?: boolean
  /** The tags of a fenced block of Markdown that hold it. */
  fences?: readonly string[]
  /** Words that find "Open diagram" in the command list. */
  keywords: string
  /** The reader, loaded when the first such file comes. WRITTEN EXACTLY `load: () => import('./index')`. Absent for draw.io alone, which is read by its own reader. */
  load?: () => Promise<{ importer: Importer }>
}

/** A tiny file of a format, of its folder's own make, with what its reader makes of it. `word`: one word of a label of the sample that no answer of a command or a tool may hold. */
export interface ImportSample { name: string; bytes: Uint8Array; shapes: number; connectors: number; word: string }
