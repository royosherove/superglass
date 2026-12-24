/** One place in a text that the guard refuses. */
export interface PrivateLooking {
  /** What it looks like, in plain words: "a home folder", "a key or a token", "a ruling by its number". */
  kind: string
  /** The line it is on, counted from 1. */
  line: number
  /** What to write in its stead. */
  instead: string
}

/** Every private-looking place of a text, in the order it is read. */
export function privateLooking(text: string): PrivateLooking[]

/** Every note of the project's builders in a text, in the order it is read: such a note means nothing to a reader of the repository. */
export function buildersNotes(text: string): PrivateLooking[]

/** One line for each private-looking place of a file: where it is and what to write, never the value. */
export function refusals(path: string, text: string): string[]

/** The line each index of a text is on, counted from 1, for indexes in rising order. */
export function linesOf(text: string, indexes: readonly number[]): number[]

/**
 * Every sentence of the four kinds in a page, in the order it is read: a page that speaks of itself, the writers
 * of the page, how a thing came to be, a promise or a denial. A page is read folded: without its marks `*` and
 * the backtick, each line break a blank. The line is the one that the sentence's phrase begins on.
 */
export function sentencesOfAKind(page: string): PrivateLooking[]

/** A sentence that stays, of the four kinds or one that names what is not published: its page, its kind, and its letters as the folded page has them. */
export interface AllowedSentence {
  page: string
  kind: string
  letters: string
}

/** The sentences that stay. A row excuses each sentence of its kind inside its letters; a row that excuses nothing fails the guard. */
export const ALLOWED_SENTENCES: readonly AllowedSentence[]

/** What the pages of a checkout are held to: the sentences that stay. */
export interface PageRules {
  allowed: readonly AllowedSentence[]
  /** The tests that may name what is not published; none where it is left out. */
  mayName?: readonly TestThatMayName[]
}

/** A test that names what is not published and may, with its reason in one line. */
export interface TestThatMayName {
  test: string
  why: string
}

/**
 * The tests of this repository that name what is not published: each asks first whether the path is there, or
 * holds the name as a word of a rule and opens nothing. A row that excuses nothing fails the guard.
 */
export const TESTS_THAT_MAY_NAME: readonly TestThatMayName[]

/** Whether a path is a published test: a file under src, server, cli, mcp, e2e or scripts whose name says `test` or `spec` before its ending, and which the list does not name. */
export function isPublishedTest(path: string): boolean

/**
 * Each place where the code of a test names an entry of `NOT_PUBLISHED`, in the order of the lines: whole, in
 * quoted parts that a comma or a plus joins, or by its first parts before a name where a quoted text of the
 * test begins with the others. Comments and the titles of cases are not read.
 */
export function namedByATest(text: string): { line: number; entry: string }[]

/** The files git tracks in a folder, or null where the folder is no git checkout. It throws where git names no file of a checkout. */
export function trackedFiles(folder: string): string[] | null

/** A tracked file's bytes, or null for a file that is gone from the folder or is not text. A link is read as git keeps it: by the path it names. */
export function textBytes(folder: string, path: string): Buffer | null

/**
 * The history of the working repository: two notes of its builders, and the folder of its design papers. Not
 * published, and not read.
 */
export const HISTORY: readonly string[]

/**
 * Packs that are published in a repository of their own, with the tests that hold them: not published with this
 * repository, and read here as every other file.
 */
export const PUBLISHED_ELSEWHERE: readonly string[]

/**
 * What the working repository holds and does not publish: the history, then what is published elsewhere. An
 * entry that ends in "/" is a folder, and stands for every file under it.
 */
export const NOT_PUBLISHED: readonly string[]

/** Whether a path is not published: whether the list names it, or a folder above it. */
export function isNotPublished(path: string): boolean

/** Whether a path is history: not published, and not read. */
export function isHistory(path: string): boolean

/**
 * The files that a page sends its reader to: each `](target)` and each `src="target"` or `href="target"` that is
 * no address and no place on the page itself, from the page's folder, without its `#place`.
 */
export function linkedFiles(page: string, text: string): string[]

/** What a walk of a checkout's tracked files read and found. */
export interface Walked {
  /** Every file that git tracks. */
  tracked: string[]
  /** The files that git tracks here and `HISTORY` names, by themselves or by their folder: none, in the public repository. */
  notPublished: string[]
  /** Those that were read: the text files, but for those of `HISTORY`. */
  read: string[]
  /** The bytes of the files that were read. */
  bytes: number
  /**
   * One line for each private-looking place, for each sentence of the four kinds in a page, for each allowed
   * sentence that excuses nothing, for each fault of a page's own list of parts, for each page of `docs/` that
   * `docs/README.md` does not link, and for each line that imports, opens, names or links what is not published.
   */
  refusals: string[]
}

/** Why a folder was not walked. */
export interface NotWalked {
  skipped: string
}

/**
 * Reads every tracked text file of a checkout (this one, where no folder is named) but those of `HISTORY`,
 * and holds each page of it (`*.md`) to the four kinds, by this repository's allowed sentences where no rules
 * are given. A page that lists its parts at its head (list items before its first `## ` heading that begin with
 * a link to a place on the page) is held to its `## ` headings, each once, in the page's order; and
 * `docs/README.md`, where the checkout has it, to a link for every page under `docs/`. A file that is no page
 * fails where it imports a path of `NOT_PUBLISHED` or hands one to a reader of files, as a quoted path; a page
 * fails where it links one, or names one outside an allowed sentence; a page of `PUBLISHED_ELSEWHERE` only
 * where the one is of `HISTORY`. A published test fails where its code names a path of `NOT_PUBLISHED`, unless
 * the rules list the test. A folder that is no git checkout is not walked. A checkout in which git names no file throws.
 */
export function walkTracked(folder?: string, rules?: PageRules): Walked | NotWalked

/** Names as a sentence lists them: "one", "one and two", "one, two and three". */
export function withAnd(names: readonly string[]): string

/** How much a walk read, and what it left out: each entry of `HISTORY` that held a file, a folder by its own name. */
export function whatWasRead(walked: Walked): string

/** A line that a diff adds: its file, its number there, and its text. */
export interface AddedLine {
  path: string
  line: number
  text: string
}

/** The lines that a diff adds. It reads what `git diff --unified=0` prints. */
export function addedLines(diff: string): AddedLine[]

/** What the lines that a landing adds hold. */
export interface WalkedAdded {
  /** How many files gained a line. */
  files: number
  /** How many lines were added, and read. */
  lines: number
  /** One line for each private-looking place and each note of the builders. */
  refusals: string[]
}

/**
 * Reads the lines that the commits from `base` to HEAD add (in this checkout, where no folder is named), but for
 * the files of `HISTORY`: where `base` is no ancestor of HEAD, the lines added since the two parted. Throws
 * where `base` is not a commit's hexadecimal digits or git cannot show the diff.
 */
export function walkAdded(base: string, folder?: string): WalkedAdded
