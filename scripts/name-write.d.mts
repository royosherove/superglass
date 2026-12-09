import type { NameWords, TechWords } from '../src/name.mjs'

/** Today's three words, the earlier names and the technical words, as the declaration's text holds them. It throws where the text does not declare them in the form that the command reads. */
export function declaredIn(text: string | undefined): { now: NameWords; earlier: NameWords[]; tech: TechWords }

/** The declaration's text with these three words for today's name, and these earlier names. */
export function declarationWith(text: string, now: NameWords, earlier: readonly NameWords[]): string

/** The declaration's text with these technical words, each on its line; the word that the forms of `notYet` are written with stands on a fourth, only where `notYet` names a form and a word is given. */
export function declarationWithTech(text: string, tech: TechWords): string

/** The text files that the command reads in a folder, by their paths: those that git tracks, or every file where the folder is no checkout; not those that are not published, and not a person's own diagrams (the folder `diagrams/`). */
export function textsIn(folder: string): Map<string, string>

/** What a change of the name writes and says. */
export interface NameChange {
  /** The new texts by their paths: none where it stopped. */
  writes: Map<string, string>
  /** What it says, a line each. */
  said: string[]
  /** Whether it stopped before it wrote anything: the new technical word is an earlier one, or the command of an earlier name while today's name has another; the new name and a name of the declaration have one command and one of the two is that word itself in a way that the command does not carry, the new name is the command of a name of the declaration and has another command itself, the letters of the new words already stand in the tree, running code still types the old name, the guard would not pass once the change is written, or a file that it would write cannot be written. */
  stopped: boolean
  /** Set where the change went on, with `though` or with nothing to write, and the guard will not pass after it: its last line says in how many places of the name, and the command ends with a failure. */
  guardFails?: true
}

/** What a change asks: the three words of a new name (nothing, or today's own, to turn only what is left of an earlier name; today's with another article, to turn the article alone), a new technical word (nothing, or today's own, to keep it), and whether to go on where the command would stop. */
export interface NameAsked {
  to?: NameWords
  word?: string
  though?: boolean
}

/** A row of the table of what is typed into the list of commands: what is typed, in which state, and the rule that the row holds. */
export interface TypedRow {
  typed: string
  state: string
  rule: string
}

/** The rows of a folder's table of what is typed into the list of commands, as Node reads the file: none where the folder has no table; `unread` says why where Node could not load it. */
export function typedRowsIn(folder: string): { rows: TypedRow[]; unread?: string }

/** The test that reads each row of the table, and the title that it gives a row. */
export const TYPED_ROWS: { test: string; title: string }

/** The row of another test that types the whole table. */
export const WHOLE_TABLE_ROW: { test: string; title: string }

/** The widest line that a page's hand wraps its sentences to: the command names each line of a page that a new name pushed past it. */
export const WRAP: number

/** What a change of the name writes into a tree, and what it says: it turns an earlier name in the copies, and an earlier technical word in the shapes that follow it, by the words that the tree's own declaration holds; a new technical word is written into the declaration, and today's is turned with the earlier ones. `texts` are the tree's text files by their paths, `words` the command line's own command words, `links` the paths among the texts that are links or files with a second name: none of them is turned. It writes nothing itself. */
export function nameChange(texts: ReadonlyMap<string, string>, asked?: NameAsked & { words?: readonly string[]; links?: readonly string[]; table?: { rows: readonly TypedRow[]; unread?: string } }): NameChange

/** Changes the name in a folder: gives `say` what the change says, and only then writes what the change turns, unless it stopped or `dry` is set. It writes through no link and into no file that has a second name, and stops before the first write where a file that it would write cannot be written. */
export function changeIn(folder: string, asked?: NameAsked & { dry?: boolean; say?: (change: NameChange) => void }): NameChange
