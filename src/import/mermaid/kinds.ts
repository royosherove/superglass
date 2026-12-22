/** A kind of Mermaid diagram that is not opened, as a refusal names it. */
export interface OtherKind {
  /** The key of its refusal. */
  key: string
  /** The header words that begin such a diagram. */
  words: readonly string[]
  /** What it is, as a sentence says it. */
  phrase: string
  /** Whether it is meant to open one day. */
  yet: boolean
  /** Whether no plain text begins with its header word, so that the word alone tells the file. */
  sure: boolean
}

/** The kinds of Mermaid diagram that are known by their header word and not opened. A word that is not here names no kind. */
export const OTHER_KINDS: readonly OtherKind[] = [
  { key: 'gitGraph', words: ['gitGraph'], phrase: 'a Mermaid git graph', yet: false, sure: true },
  { key: 'gantt', words: ['gantt'], phrase: 'a Mermaid Gantt chart', yet: false, sure: false },
  { key: 'pie', words: ['pie'], phrase: 'a Mermaid pie chart', yet: false, sure: false },
]

/** The header words of a Mermaid state diagram, which opens. */
export const STATE_WORDS: readonly string[] = ['stateDiagram', 'stateDiagram-v2']

/** The header word of a Mermaid entity relationship diagram, which opens. */
export const ENTITY_WORDS: readonly string[] = ['erDiagram']

/** The header words of a Mermaid class diagram, which opens. */
export const CLASS_WORDS: readonly string[] = ['classDiagram', 'classDiagram-v2']

/** The header words of a Mermaid architecture diagram, which opens. */
export const ARCHITECTURE_WORDS: readonly string[] = ['architecture', 'architecture-beta']

/** The header word of a Mermaid mind map, which opens. */
export const MINDMAP_WORDS: readonly string[] = ['mindmap']

/** The header words of a Mermaid block diagram, which opens. */
export const BLOCK_WORDS: readonly string[] = ['block', 'block-beta']

/** The header words of a Mermaid C4 diagram, which opens. */
export const C4_WORDS: readonly string[] = ['C4Context', 'C4Container', 'C4Component', 'C4Dynamic', 'C4Deployment']

/** The header word of a Mermaid sequence diagram, which opens. */
export const SEQUENCE_WORDS: readonly string[] = ['sequenceDiagram']

/**
 * The kinds of Mermaid diagram that open by a walk of their own over the statements after the header. `sure`: no plain text begins
 * with a header word of the kind, so the word alone tells the file; where it is false the ending of the name tells it.
 */
export const BODIED_KINDS = [
  { kind: 'state', words: STATE_WORDS, sure: true },
  { kind: 'entity', words: ENTITY_WORDS, sure: true },
  { kind: 'class', words: CLASS_WORDS, sure: true },
  { kind: 'architecture', words: ARCHITECTURE_WORDS, sure: false },
  { kind: 'mindmap', words: MINDMAP_WORDS, sure: false },
  { kind: 'block', words: BLOCK_WORDS, sure: false },
  { kind: 'sequence', words: SEQUENCE_WORDS, sure: true },
  { kind: 'c4', words: C4_WORDS, sure: true },
] as const satisfies ReadonlyArray<{ kind: string; words: readonly string[]; sure: boolean }>
export type BodiedKind = (typeof BODIED_KINDS)[number]['kind']

/** The header words of a Mermaid Sankey, which opens: the same words that the reader of Sankey tables takes as its heading. */
export const SANKEY_WORDS: readonly string[] = ['sankey', 'sankey-beta']

/** The kind that a header word begins, where it begins one. */
export const KIND_OF_WORD: ReadonlyMap<string, OtherKind> = new Map(OTHER_KINDS.flatMap((kind) => kind.words.map((word) => [word, kind] as const)))
