/**
 * A sequence diagram as a reader hands it over: who takes part, and what happens in the order of the file. A
 * reader makes it of its file, and nothing of it is a word of the reader's format.
 */
export interface Sequence {
  participants: ReadonlyArray<Participant>
  /** The groups that the file gathers participants in. */
  groups: ReadonlyArray<{ label: string }>
  /** What happens, in the order of the file. */
  events: ReadonlyArray<SequenceEvent>
}

/** `person`: the file draws it as a person. `group`: the group that it stands in, by its place in `groups`. */
export interface Participant {
  label: string
  person?: true
  group?: number
}

/** The heads that open a block of messages. */
export const BLOCK_OPENS = ['alt', 'opt', 'loop', 'par', 'critical', 'break', 'group'] as const
/** The heads that begin a further branch of the block that is open. */
export const BLOCK_BRANCHES = ['else', 'and', 'option'] as const

export type BlockHead = (typeof BLOCK_OPENS)[number] | (typeof BLOCK_BRANCHES)[number]

/**
 * One thing that happens. A participant is named by its place in `participants`.
 * `message`: `dotted`: its line is dotted, as a reply is written; `words` are empty where it says nothing.
 * `note`: `at`: the participants that it stands at.
 * `block`: the head of a block or of a branch of one, with its condition; where a block ends is not kept.
 * `divider`: a line across the diagram, with its title.
 * `created`, `destroyed`: the participant begins or ends here.
 */
export type SequenceEvent =
  | { kind: 'message'; from: number; to: number; words: string; dotted?: true }
  | { kind: 'note'; words: string; at: readonly number[] }
  | { kind: 'block'; head: BlockHead; words: string }
  | { kind: 'divider'; words: string }
  | { kind: 'created' | 'destroyed'; participant: number }
