/**
 * One word of a line that a person copies into a terminal: which text is clean enough to be said at all, and
 * how a word is written so that a shell hands it on as it stands. The rule stands here alone: the page
 * (connect.ts), the prompts and the command line (shellWord.ts) read it and write no second one.
 *
 * A leaf: it imports nothing, so connect.ts stays a file that a browser test loads by its name.
 */

/** The longest word that is said: the longest path that a system takes (Linux; the others take less). */
export const LONGEST_WORD = 4096

/**
 * The longest line that is laid for a terminal, in bytes of UTF-8. A terminal hands a shell on no more of a
 * pasted line than it takes in one read, and a shell that reads its line itself has a bound of its own: the
 * least of those of sh, dash, bash, zsh and busybox sh is 1,022 bytes.
 */
export const LONGEST_LINE = 1000

const asBytes = new TextEncoder()

/**
 * Whether a line is one that a terminal takes whole: no longer than `LONGEST_LINE`, counted in bytes, which a
 * letter beyond ASCII has several of. `typed` is counted with it: the bytes that the line grows by where a
 * person types a word into a place of it.
 */
export const lineFits = (line: string, typed = 0): boolean => asBytes.encode(line).length + typed <= LONGEST_LINE

/**
 * The marks that no person sees, as the inside of a character class: a control, a break of a line or of a
 * paragraph, a mark of direction or of no width, half of a pair, a mark of private use, a number that stands
 * for no mark yet; and the fillers, the selectors of a letter's variant and the mark that a copied page
 * leaves where a picture stood, which the tables call letters, accents or signs.
 */
const NEVER_SEEN = String.raw`\p{C}\p{Zl}\p{Zp}\u034f\u115f\u1160\u17b4\u17b5\u180b-\u180f\u3164\ufe00-\ufe0f\uffa0\ufffc\u{e0100}-\u{e01ef}`

/** The scripts that write a joiner between their letters: those whose letters join, and those that stack a letter under an accent. */
const WRITES_A_JOINER = ['Arabic', 'Syriac', 'Mongolian', 'Nko', 'Devanagari', 'Bengali', 'Gurmukhi', 'Gujarati', 'Oriya', 'Tamil', 'Telugu', 'Kannada', 'Malayalam', 'Sinhala', 'Khmer', 'Myanmar', 'Tibetan']

/** What a joiner may follow: a letter or an accent of such a script, or a picture mark, what colours it and its selector. */
const JOINED = String.raw`(?:(?=[\p{L}\p{M}])[${WRITES_A_JOINER.map((script) => String.raw`\p{Script=${script}}`).join('')}]|[\p{Extended_Pictographic}\p{Emoji_Modifier}\ufe0f])`

/**
 * A mark that no person sees. The two joiners (U+200C, U+200D) are seen only where a script writes them:
 * Persian and Hindi between two letters, an emoji of several parts between its pictures. A joiner that begins
 * a word, follows a letter of any other script, with an accent or without, or follows another joiner is
 * unseen, so two names that read alike are never told apart by one, and no word is made of joiners alone. The
 * selector that draws a mark as a picture (U+FE0F) is seen after a picture mark, and in a key cap: between a
 * digit, a hash or a star and the cap (U+20E3).
 */
const UNSEEN = new RegExp(String.raw`(?<!${JOINED})[\u200c\u200d]|(?<!\p{Extended_Pictographic}|[0-9#*](?=\ufe0f\u20e3))\ufe0f|(?![\u200c\u200d\ufe0f])[${NEVER_SEEN}]`, 'u')

/** A mark that is not seen in some word, asked of the mark alone: a joiner counts wherever it stands. */
const UNSEEN_SOMEWHERE = new RegExp(String.raw`[${NEVER_SEEN}\u200c\u200d]`, 'u')

/** The marks that a shell of Unix or a terminal of Windows reads between double quotes: a person types one more mark before each. */
const READ_BETWEEN_DOUBLE_QUOTES = /["$`\\!%^&|<>]/

/** The most bytes that a shell has one mark written with: a mark of four bytes, each as a backslash, an x and two digits. */
const LONGEST_ESCAPE = 16

/** The quotes around a typed word: the two, and the dollar sign before a word that holds an escape. */
const QUOTES_TYPED = 3

/**
 * The most bytes that a person types for a word that a line has a place for (`quoted`, `pathInLine`): the word
 * between quotes, with one more mark before each that is read there, and each mark that may not be seen as its
 * longest escape. A line that fits with so many fits however the person spells the word.
 */
export function typedAtMost(word: string): number {
  let bytes = QUOTES_TYPED
  for (const mark of word) bytes += UNSEEN_SOMEWHERE.test(mark) ? LONGEST_ESCAPE : asBytes.encode(mark).length + (READ_BETWEEN_DOUBLE_QUOTES.test(mark) ? 1 : 0)
  return bytes
}

/** Whether a text is clean: no longer than `LONGEST_WORD`, with no mark of `UNSEEN`. The empty text is clean. */
export const isClean = (text: string): boolean => text.length <= LONGEST_WORD && !UNSEEN.test(text)

/** Whether a text can be said as a word of a line: clean, and not empty. */
export const isSaid = (text: string): boolean => text !== '' && isClean(text)

/**
 * Whether a path is of Windows: it begins with a letter of a drive and a colon, or with the two backslashes
 * of a shared folder. Where its separators point is not asked: Windows takes a slash too.
 */
export const onWindows = (path: string): boolean => /^(?:[A-Za-z]:[\\/]|\\\\)/.test(path)

/**
 * What a word of a line may hold on Windows, as the inside of a character class: the letters and digits of
 * plain ASCII, the underscore, the dot, the slash, the colon, the backslash and the hyphen. The command
 * prompt, PowerShell, a `.cmd` file and the reader of a program's arguments each hand such a word on as it is
 * written, with quotes around it or without. This is the whole list for a word that may reach a `.cmd` file:
 * PowerShell hands a word with no blank on without its quotes, and the command prompt then reads it bare.
 */
const MAY_STAND_ON_WINDOWS = String.raw`A-Za-z0-9_./:\\-`

/** What a word holds that stands bare in a line: on Windows a backslash too, which its paths are made of. */
const BARE = { unix: /^[\w./:-]+$/, windows: new RegExp(`^[${MAY_STAND_ON_WINDOWS}]+$`) }

/** What a word holds that stands between double quotes on Windows: the same and a blank. */
const BETWEEN_DOUBLE_QUOTES = new RegExp(`^[ ${MAY_STAND_ON_WINDOWS}]+$`)

/**
 * The backslashes that stand in a bare word only: one that ends the word, which a reader of arguments takes
 * together with the closing quote, and one before another, which a shell that came from Unix takes as a pair
 * for one.
 */
const BACKSLASH_FOR_A_BARE_WORD = /\\(?:\\|$)/

/**
 * A word as a shell takes it for one word that it leaves as written: bare where nothing in it means anything
 * to a shell, else in single quotes on Unix and between double quotes on Windows, whose shells know no single
 * ones. On Unix a single quote and a backslash stand outside the quotes, each behind a backslash of its own:
 * sh, bash, dash, zsh and fish each read back the word that was written, also where it ends with a backslash.
 * A word with a tilde is never bare there: a shell puts a home folder where a tilde begins a word.
 *
 * `place` stands in the line where the word is no clean text (`isClean`): its line break would forge a line
 * and a terminal would obey the rest. It says what belongs there. On Windows `place` stands for every word that
 * holds more than `MAY_STAND_ON_WINDOWS` and a blank, for an empty one, and for one with a blank and a
 * backslash of `BACKSLASH_FOR_A_BARE_WORD`: the line holds a word only where each way of typing it gives the
 * program the word. A word that is spelled as `place` is never bare: where the bare word stands in a line, it
 * is the place.
 */
export function quoted(word: string, windows: boolean, place: string): string {
  if (!isClean(word)) return place
  if (word !== place && (windows ? BARE.windows : BARE.unix).test(word)) return word
  if (windows) return BETWEEN_DOUBLE_QUOTES.test(word) && !BACKSLASH_FOR_A_BARE_WORD.test(word) ? `"${word}"` : place
  return word === '' ? "''" : word.replace(/[^'\\]+|['\\]/g, (part) => (part === "'" || part === '\\' ? `\\${part}` : `'${part}'`))
}

/** A path of Unix that every shell hands on as it is written between double quotes: letters and digits of any script, blanks, and the marks that mean nothing to a shell there. */
const ORDINARY_ON_UNIX = /^[\p{L}\p{M}\p{N} _./:\\~@+=,-]+$/u

/**
 * The marks of a path of Windows that are read although the path stands between double quotes and is handed
 * to a program, each with the words that say it to a person. By the command prompt (its own help, `cmd /?`
 * and `set /?`): a percent sign opens the name of a variable inside quotes too, an exclamation mark does where
 * delayed expansion is on, with a caret before it, and a double quote ends the quotes. By PowerShell
 * (about_Quoting_Rules, about_Special_Characters): a dollar sign opens a variable or a command, a backtick
 * takes the next mark for something else, and the curly double quotes end the quotes as the plain one does.
 * A dollar sign that a backslash follows opens nothing, there and in a shell that came from Unix: the shared
 * folders of a drive and of WSL are named with one. An ampersand, a bar and the two angle marks are read by the
 * command prompt where PowerShell hands a word with no blank on to a `.cmd` file without its quotes
 * (about_Parsing). The last five of the last row look like a double quote, and a program that reads its
 * arguments in a code page gets one for them. Every other mark is inert there: a blank, round brackets, an
 * apostrophe, a letter of any script.
 */
const READ_IN_A_PATH_OF_WINDOWS: ReadonlyArray<readonly [RegExp, string]> = [
  [/%/, 'a percent sign, which the command prompt reads as the start of a variable'],
  [/!/, 'an exclamation mark, which the command prompt can read as the start of a variable'],
  [/\^/, 'a caret, which the command prompt can take out of a word'],
  [/&/, 'an ampersand, which a terminal of Windows can read as the end of a command'],
  [/[|<>]/, 'a bar or an angle mark, which a terminal of Windows can read as the end of a command'],
  [/\$(?!\\)/, 'a dollar sign, which PowerShell reads as the start of a variable'],
  [/`/, 'a backtick, which PowerShell reads together with the mark after it'],
  [/["\u00ab\u00bb\u201c-\u201f\u2033\uff02]/, 'a double quote or a mark that is read as one, which ends the quotes around the path'],
]

/**
 * The square brackets that an address of IPv6 is written in. The command prompt's own help lists them with the
 * marks that need quotes, and PowerShell hands a word with no blank on without its quotes: `quoted` writes no
 * word of Windows with one.
 */
const BRACKETS_IN_A_WORD_OF_WINDOWS: readonly [RegExp, string] = [/[[\]]/, 'a square bracket, which a terminal of Windows does not always hand on as written']

const firstRead = (text: string, marks: ReadonlyArray<readonly [RegExp, string]>): string | undefined => marks.find(([mark]) => mark.test(text))?.[1]

/**
 * The first mark of a path of Windows that is read between double quotes (`READ_IN_A_PATH_OF_WINDOWS`), in
 * words: what the mark is and who reads it. Nothing for a path of Unix, and for one of Windows with no such mark.
 */
export function readInPath(path: string): string | undefined {
  return onWindows(path) ? firstRead(path, READ_IN_A_PATH_OF_WINDOWS) : undefined
}

/** The same for a word of a line on Windows that is no path, as an address is: the marks of a path, and the square brackets. */
export function readInWord(word: string): string | undefined {
  return firstRead(word, [...READ_IN_A_PATH_OF_WINDOWS, BRACKETS_IN_A_WORD_OF_WINDOWS])
}

/** The two backslashes that a path of a shared folder of Windows begins with. */
const SHARED = '\\\\'

/**
 * A path of Windows with no mark that is read there, between double quotes. On a drive as JSON writes it (a
 * backslash twice): Windows folds the pair inside a path, and a shell that came from Unix reads it as one. In a
 * shared folder as it is written: Windows folds no pair at the head of a path, so the two backslashes that
 * name the folder as shared stay two for the command prompt and PowerShell, which take a backslash between
 * quotes as it stands. `place` for a shared path that ends with a backslash, which the reader of a program's
 * arguments takes together with the closing quote.
 */
function betweenQuotesOnWindows(path: string, place: string): string {
  if (!path.startsWith(SHARED)) return JSON.stringify(path)
  return path.endsWith('\\') ? place : `"${path}"`
}

/**
 * The path of a file as one word of a line that hands it to a program, as `node` is. An ordinary path stands
 * between double quotes: on Windows every path with no mark that `readInPath` names
 * (`betweenQuotesOnWindows`), on Unix one of `ORDINARY_ON_UNIX`, as JSON writes it; any other path of Unix
 * stands as `quoted` writes it. `place` stands for a path that cannot be said (`isSaid`), for one of Windows
 * with such a mark, and for one that is not whole from its root: a program reads a word that begins with a
 * hyphen as an option of its own.
 */
export function pathInLine(path: string, place: string): string {
  if (!isSaid(path)) return place
  if (onWindows(path)) return readInPath(path) === undefined ? betweenQuotesOnWindows(path, place) : place
  if (!path.startsWith('/')) return place
  return ORDINARY_ON_UNIX.test(path) ? JSON.stringify(path) : quoted(path, false, place)
}
