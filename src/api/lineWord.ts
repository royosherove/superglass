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
 * The marks that no person sees, as the inside of a character class: a control, a break of a line or of a
 * paragraph, a mark of direction or of no width, half of a pair, a mark of private use, a number that stands
 * for no mark yet; and the fillers, the selectors of a letter's variant and the mark that a copied page
 * leaves where a picture stood, which the tables call letters, accents or signs.
 */
const NEVER_SEEN = String.raw`\p{C}\p{Zl}\p{Zp}\u034f\u115f\u1160\u17b4\u17b5\u180b-\u180f\u3164\ufe00-\ufe0f\uffa0\ufffc\u{e0100}-\u{e01ef}`

/** What a joiner may follow: a letter beyond plain ASCII, an accent, or a picture mark and what colours it. */
const JOINED = String.raw`(?![A-Za-z])[\p{L}\p{M}\p{Extended_Pictographic}\p{Emoji_Modifier}]`

/**
 * A mark that no person sees. The two joiners (U+200C, U+200D) are seen only where a script writes them:
 * Persian and Hindi between two letters, an emoji of several parts between its pictures. A joiner that begins
 * a word, follows a plain letter of ASCII or follows another joiner is unseen, so two names that read alike in
 * plain letters are never told apart by one, and no word is made of joiners alone. The selector that draws a
 * mark as a picture (U+FE0F) is seen after a picture mark alone.
 */
const UNSEEN = new RegExp(String.raw`(?<!${JOINED})[\u200c\u200d]|(?<!\p{Extended_Pictographic})\ufe0f|(?![\u200c\u200d\ufe0f])[${NEVER_SEEN}]`, 'u')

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
 * to a program. By the command prompt (its own help, `cmd /?` and `set /?`): a percent sign opens the name of
 * a variable inside quotes too, an exclamation mark does where delayed expansion is on, with a caret before
 * it, and a double quote ends the quotes. By PowerShell (about_Quoting_Rules, about_Special_Characters): a
 * dollar sign opens a variable or a command, a backtick takes the next mark for something else, and the
 * curly double quotes end the quotes as the plain one does. An ampersand, a bar and the two angle marks are
 * read by the command prompt where PowerShell hands a word with no blank on to a `.cmd` file without its
 * quotes (about_Parsing). The last five look like a double quote, and a program that reads its arguments in
 * a code page gets one for them. Every other mark is inert there: a blank, round brackets, an apostrophe,
 * a letter of any script.
 */
const READ_IN_A_PATH_OF_WINDOWS = /[%!^"$`&|<>\u00ab\u00bb\u201c-\u201f\u2033\uff02]/

/**
 * The path of a file as one word of a line that hands it to a program, as `node` is. An ordinary path stands
 * between double quotes as JSON writes it (a backslash twice): on Windows every path with no mark of
 * `READ_IN_A_PATH_OF_WINDOWS`, on Unix one of `ORDINARY_ON_UNIX`; any other path of Unix stands as `quoted`
 * writes it. `place` stands for a path that cannot be said (`isSaid`), for one of Windows with such a mark,
 * and for one that is not whole from its root: a program reads a word that begins with a hyphen as an option
 * of its own.
 */
export function pathInLine(path: string, place: string): string {
  if (!isSaid(path)) return place
  if (onWindows(path)) return READ_IN_A_PATH_OF_WINDOWS.test(path) ? place : JSON.stringify(path)
  if (!path.startsWith('/')) return place
  return ORDINARY_ON_UNIX.test(path) ? JSON.stringify(path) : quoted(path, false, place)
}
