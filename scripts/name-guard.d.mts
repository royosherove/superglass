import type { NameWords, TechWords } from '../src/name.mjs'
import type { NotWalked } from './public-guard.mjs'

/** The files that declare the name, the declaration first. */
export const DECLARATION: readonly string[]

/** The list of the lines that hold the bare small word, by its path. */
export const BARE_WORDS: string

/**
 * Where the comments of a source text are, each as [start, end), in the order they are read; `elements` says
 * that the text may hold elements (a .tsx or .jsx file). `open` says that the reader lost its place: the text
 * ended inside a template, a comment or an element; `openAt` is then where the first of them that never closed
 * begins.
 */
export function commentsOf(text: string, options?: { elements?: boolean }): { comments: [start: number, end: number][]; open: boolean; openAt?: number }

/** One place where the name, the command, the kept word or a technical word stands, in any capitals. */
export interface NamePlace {
  path: string
  /** The line it is on, counted from 1. */
  line: number
  /** Where the word begins in the file's text. */
  index: number
  /** The word as it is spelled there: a name of several words with the white space that the text wrote between them. */
  word: string
  /** Set where the word is an earlier name's, and not today's. */
  earlier?: boolean
  /** Set where the word is of a name that is its own command, letter for letter: a row of the list may rule any such place. */
  oneWord?: boolean
  /** Set where a manifest holds the word by its key (a `name`, a key of `bin`): the copies' check holds it, and the command that changes the name writes it there. */
  held?: boolean
  kind: 'the declaration' | 'code that runs' | 'a copy' | 'the allowed list'
  /** What sort of copy ("a comment", "a test", "a page", "another file"), or which row of the allowed list. Empty for the other kinds. */
  of: string
  shape: 'the display name' | 'the command' | "a heading's anchor" | 'a kept shape' | 'no shape'
  /** Which form of the command or of the display name, or which kept shape. Empty where there is one form. */
  form: string
  /** For a kept shape that follows the technical word: the key of its form in the declaration (`TECH`). */
  tech?: string
  /** For such a shape: set where it spells an earlier word while the form is written with today's. */
  left?: boolean
  /** For such a shape: set where it spells today's word while the form still waits in `notYet`. */
  ahead?: boolean
  /** The spelling of the allowed list's row that excuses the place, where the row holds spellings. */
  spelling?: string
  /** For a place that needs a ruling (the small word by itself in running code, in its comments, in a page and in a file that is neither; the small word after a dot in running code): the letters beside the word on its line, which a row of scripts/name-bare-words.tsv rules it by. */
  text?: string
  /** The text of the row that rules it: those letters, or the line's whole text. Missing where no row rules it. */
  by?: string
  /** What that row rules of it. */
  ruling?: string
}

/** The word inside the spellings that outlive a change of the name. */
export const KEPT_WORD: string

/** What may stand between two words that a hand wrapped, as the source of a pattern: white space, or a line's end with the mark of a comment or of a quoted line behind it. */
export const BETWEEN_WORDS: string

/** A name as it is declared, whatever a text wrote between its words. */
export function asDeclared(written: string): string

/** What stands beside a word on its line: the word with twelve letters on each side of it, cut at the line's ends, without the space at the two ends. */
export function besideWord(text: string, index: number, length: number): string

/** What scripts/name-bare-words.tsv rules in each file: by the file, then by a row's text (the letters beside a word, or a line's whole text). */
export type RuledLines = ReadonlyMap<string, ReadonlyMap<string, string>>

/**
 * Every place of a file's text, in the order it is read. `words` are the command line's own command words,
 * `ruled` the rulings of the bare small word, `names` the names that are sought: today's first, then each
 * earlier one; `tech` the technical words (the declaration's, where none are given).
 */
export function placesOf(path: string, text: string, words?: readonly string[], ruled?: RuledLines, names?: readonly Pick<NameWords, 'display' | 'command'>[], tech?: TechWords): NamePlace[]

/** Whether a name is its own command, letter for letter. */
export function isOneWord(name: Pick<NameWords, 'display' | 'command'>): boolean

/** What a row of the list of bare words says of a place that is the command, of one that is the name, and of one of a name that is its own command where nothing tells the two apart. */
export const RULED_THE_COMMAND: string
export const RULED_THE_NAME: string
export const RULED_EITHER: string

/** Whether the command that changes the name turns a place: an earlier name in a copy, in a shape that says which word it is. */
export function writerTurns(place: NamePlace): boolean

/** Whether the command that changes the name turns a place of a shape that follows the technical word: an earlier spelling in a copy, outside the allowed list. */
export function spellingTurns(place: NamePlace): boolean

/** Whether a hand turns a place once the technical word has changed: a line that the allowed list lets name a file by its letters, and that spells an earlier word. */
export function handTurns(place: NamePlace): boolean

/** A file whose own name spells a form that follows the technical word with an earlier word: the form of the first such place of its path, and those places, each with its `index` in the path. */
export interface NameLeft {
  path: string
  form: string
  places: NamePlace[]
}

/** The files among these paths whose own names spell such a form with an earlier word (the declaration's names and technical words, where none are given). A file that is not published and a person's own diagram are not read. */
export function namesLeft(paths: readonly string[], names?: readonly Pick<NameWords, 'display' | 'command'>[], tech?: TechWords): NameLeft[]

/** What a change of the technical word left to a hand in a walk, one line each: the tracked files that are named with an earlier word, then the lines that name such a file by its letters. */
export function byHandFailures(walked: Pick<NamesWalked, 'tracked' | 'places'>, tech?: TechWords): string[]

/** The lines of a file's text where running code puts one of the `names` together from two halves (the declaration's, where none are given). */
export function putTogetherIn(path: string, text: string, names?: readonly Pick<NameWords, 'display' | 'command'>[]): number[]

/** The command line's own command words, read from the text of the files that declare them (this checkout's, where no folder is named). */
export function commandWords(folder?: string): string[]

/** The list beside the guard: what is ruled of the places that need a ruling. */
export interface NameLists {
  bare: Map<string, Map<string, string>>
}

/** The list as it is kept: `read` gives a file's text by its path, or null where it is not there. */
export function listsOf(read: (path: string) => string | null): NameLists

/** A line of a file: where running code puts the name together from two halves, or where a file could not be read as what it is. */
export interface HalvesPlace {
  path: string
  line: number
}

/** How many links of the pages name a heading of a page, and those that find none, one line each. */
export interface LinksFound {
  sum: number
  broken: string[]
}

/** The anchors of a page's headings as GitHub makes them, in the order of the headings. */
export function anchorsOf(text: string): string[]

/** The links of a page that name a heading: where the anchor begins, the page as the link writes it (nothing for its own page) and the anchor. */
export function linksOf(text: string): { index: number; page: string; anchor: string }[]

/** The page that a link of a page names, by its path from the root; nothing for an address of another site. */
export function pageOfLink(from: string, page: string): string | undefined

/** What the links of some pages to headings find: `pages` are the pages' texts by their paths. */
export function linksToHeadings(pages: ReadonlyMap<string, string>): LinksFound

/** Whether the guard and the command that changes the name leave a file unread, its name and its text: one that is not published, and a person's own diagram (the folder `diagrams/` of a checkout). */
export function isNotRead(path: string): boolean

/** What a walk of a checkout's tracked files read and found. */
export interface NamesWalked {
  /** Every file that git tracks. */
  tracked: string[]
  /** The files that are not published and that git tracks here: not read. */
  notPublished: string[]
  /** Those that were read: the text files, but for those that are not published and a person's own diagrams. */
  read: string[]
  /** The bytes of the files that were read. */
  bytes: number
  /** Every place of the name. */
  places: NamePlace[]
  /** The files of running code that the reader of comments could not read to their end, each with the line where it lost its place. */
  unread: HalvesPlace[]
  /** The files with a source's ending that are there and are no text, each with the line of its first NUL. */
  notText: HalvesPlace[]
  /** Where running code puts the name together from two halves. */
  halves: HalvesPlace[]
  /** The checkout's list of bare words. */
  lists: NameLists
  /** What the pages' links to headings find. */
  links: LinksFound
}

/** Reads every tracked text file of a checkout (this one, where no folder is named) but those that are not published, and holds its places to the technical words `tech` (the declaration's, where none are given). A folder that is no git checkout is not walked. */
export function walkNames(folder?: string, tech?: TechWords): NamesWalked | NotWalked

/**
 * What a walk found that may not stand, one line each, and what it only says: a row that rules no line any
 * more, and the bare words that the tests keep of an earlier name. A file that was not read as what it is fails first.
 */
export function nameFailures(walked: Pick<NamesWalked, 'places' | 'halves' | 'lists'> & Partial<Pick<NamesWalked, 'unread' | 'notText'>>): { failures: string[]; said: string[] }

/** The rows of files and the spellings of the allowed list that excuse no place of a whole walk, one line each. */
export function idleAllowed(places: readonly NamePlace[]): string[]

/** The list's text as the tree stands, by its path: the rows that rule a place, sorted, a row a line. A place that no row rules gets none. */
export function recounted(walked: Pick<NamesWalked, 'places'>): Record<string, string>

/** Where a file that declares the name spells a name in letters beside the declaration, one line each. `names` are the names that are sought: the declaration's, where none are given. */
export function besideTheDeclaration(path: string, text: string, names?: readonly Pick<NameWords, 'display' | 'command'>[]): string[]

/**
 * What the copies that no build writes say otherwise than the declaration, and where the declaration's own
 * files spell the name beside it, one line each: the file, the line and what to write. `read` gives a file's
 * text by its path, or null where it is not there.
 */
export function copyFailures(read: (path: string) => string | null, names?: readonly Pick<NameWords, 'command'>[]): string[]

/** One line for a place: where it is, its kind and its shape. */
export function placeLine(place: NamePlace): string

/** The last lines of a report: the totals by kind and by shape. */
export function totals(walked: Pick<NamesWalked, 'places'> & Partial<Pick<NamesWalked, 'links'>>): string[]
