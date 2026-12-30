#!/usr/bin/env node
// Holds the product's name to its one declaration, src/name.mjs. `node scripts/name-guard.mjs` reads every text
// file that git tracks, but those that are history and a person's own diagrams under `diagrams/` (a film,
// a font and a picture are no text: it does not read them), and names each place where the name and the command
// stand, in any capitals: by the kind of place (the declaration, code that runs, a copy, the allowed list) and
// by its shape (the name in a sentence, the command in a line to type, a heading's anchor, a spelling that
// outlives a change of the name). It fails
//   - where a place has no shape and no row of the allowed list;
//   - where running code types the name or the command: no list allows such a place; where the small word
//     stands by itself, in running code, in a comment of it, in a page or in a file that is neither, in a place
//     that scripts/name-bare-words.tsv does not rule; where it stands after a dot in running code and no row
//     rules it; where the name's two halves stand side by side in running code;
//   - where it could not read a file of source as what it is: one that is no text, and one of running code
//     that ends inside a template, a comment or an element, so that its comments are not told from its code;
//   - where a spelling of the allowed list excuses nothing; where a link of a page names a heading that its page
//     does not have; where an earlier name of the product is left (`npm run name` turns it);
//   - where a spelling that follows the technical word of the declaration (`TECH`) is typed in running code,
//     and where a copy spells it with another word than the one that is written; the changelog may say an
//     earlier one, a sentence may name an earlier ending after today's, a path may name a drawing of an older
//     build as that build named it, an import may name a shipped example by its file, and a glob may spell the
//     small file of the packs that come with the app;
//   - where a tracked file's own name spells such a form with an earlier word, and where a line that the
//     allowed list lets name a file by its letters does: `npm run name` lists both;
//   - where a copy that no build writes says something else than the declaration (package.json,
//     package-lock.json, index.html, the skill's first page), where the declaration imports anything, and
//     where its own files spell the name beside the declaration itself and the list of the earlier names.
// Where the name is its own command, letter for letter, a place says which of the two it is by its shape: a
// line to type is the command, the word by itself in a sentence the name. A row of scripts/name-bare-words.tsv
// rules any place of such a name ("the command", "the name in small letters"), in a test too, and is read before
// the shape; the word right between two quotation marks or backticks is told by nothing, and is ruled as the
// small word by itself is. A row that says "the name or the command" holds a place that no row can tell: the
// command that changes the name leaves it for a person. Where two names of the declaration have one command and
// one of them is that word itself, that one is asked first what a place is: its shapes and its rows tell the
// name from the command, so a name may be given a capital, or lose it, and the name after it is still told.
// A name of several words is found in any capitals, so a name that lost its last or its first word, or both, is
// found as the longer one wherever those words stand beside it as ordinary words: such a place is read as the
// longest beginning, or else the longest end, or else the longest part between them, of what was found that is a
// name as it is declared.
// A line to type is the command's: where a command and the word of the command line behind it spell a name of
// several words in small letters, the place is the command before its word, in whichever shape of a line to
// type the command stands there (after npx, as a launcher, in a path of an installation), also where a comment's
// line ends between the two. And a name of several words is found only where its last word ends: that word is
// no beginning of a longer one.
// `--places` lists every place before the totals. `--recount` writes scripts/name-bare-words.tsv anew with the
// rows that rule a place: run it when a ruled line is gone. It lays no row for a new place: a person rules it.
// `--get display|article|command` prints one word, for a shell tool. Its test is src/nameGuard.test.ts.
// The command that changes the name, scripts/name-write.mjs, turns the copies by the shapes of this file.
// The makers that give each spelling, by the line of the guard that asks for one:
//   - "the home folder typed in running code", "a drawing's ending typed in running code", "a run's ending typed in
//     running code", "the skill's folder typed in running code", "the skill's name typed in running code", "the note
//     of start typed in running code", or "an extension's ending typed in running code": code typed a spelling that
//     follows the word of `TECH`. Take it from `src/name.mjs` (`TECH.homeFolder`, `TECH.skill`), or ask
//     `src/model/fileEnds.ts` for a file's ending. No list allows such a place. The MCP server's key, a tool's name,
//     a resource's scheme and an agent's profile are made of `TECH.mcpKey`. A starter's mark file and a starter's
//     drawing are named by `src/api/scaffold/mark.ts`. The note of `start` is named by `noteNames` of
//     `cli/host/found.ts`. A trace's own words are made by `src/model/traceWords.ts`, and the page's handle for a
//     script is named and laid by `src/sim/handle.ts`. A pack's small file is named by
//     `src/extend/packs/manifest.ts`.
//   - "a key of the browser typed in running code": code typed a key of the browser's storage. Make it with
//     `browserKey` (`src/store/browserMemory.ts`). A database or a channel between tabs whose name begins like a key
//     is named the same way, and opened under `storedKey` of that name. A page, a comment and a test spell a key with
//     today's word.
//   - "a variable's name typed in running code": code typed the name of a variable of the environment. Ask
//     `src/api/variables.mjs`: `variableValue` reads a variable under every word, and `variableWritten` gives the
//     name that a help or a sentence says. A page, a comment and a test spell a variable as the app says it.

import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, posix } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { EARLIER, NAME, NPM_PACKAGE, TECH } from '../src/name.mjs'
import { isHistory, linesOf, textBytes, trackedFiles, whatWasRead } from './public-guard.mjs'

const ROOT = fileURLToPath(new URL('..', import.meta.url))

/** The files that declare the name, the declaration first. */
export const DECLARATION = ['src/name.mjs', 'src/name.d.mts']

/**
 * The word inside the kept spellings that do not follow the technical word of the declaration yet: the guard
 * knows those by these letters. A shape that follows takes its words from the declaration (`TECH`).
 */
export const KEPT_WORD = 'arch3d'

/** The names that the guard holds where none is given: today's first, then each earlier one, by its words alone: an earlier name is held as it was written. */
const DECLARED = [NAME, ...EARLIER]

/** The folder in which a person keeps their own diagrams in a checkout: git may track it, and its files keep the names and the text that they have. */
const OWN_DIAGRAMS = 'diagrams/'

/** Whether the guard and the command that changes the name leave a file unread, its name and its text: one that is history, and a person's own diagram. */
export const isNotRead = (path) => isHistory(path) || path.startsWith(OWN_DIAGRAMS)

const inPattern = (text) => text.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&')

/**
 * The marks behind which a wrapped line goes on, each with what the line above begins with where it is the same
 * comment or quote: the mark itself, and for the star of a block comment also what opens the comment.
 */
const WRAP_MARKS = [[String.raw`\*`, String.raw`\/?\*`], [String.raw`\/\/`], ['#'], ['>']]

/**
 * What may stand between two words that a hand wrapped: white space, or a line's end with the mark of a comment
 * or of a quoted line behind it (a star, two slashes, a hash, a greater-than). It is said of words that are
 * known to be one thing: the words of a name that was found, and an article right before a name.
 */
export const BETWEEN_WORDS = String.raw`(?:[ \t]*\r?\n[ \t]*(?:${WRAP_MARKS.map(([mark]) => mark).join('|')})[ \t]+|\s+)`
const WORDS_APART = new RegExp(BETWEEN_WORDS, 'g')

/**
 * The same where a name is sought in a text. There a mark is a wrapped line's mark only where the line above
 * begins with it too, or opens the comment that the mark goes on: a heading, a quoted line, an item of a list
 * and a comment of a file of data that stand under a line which ends with a name's first words are no part of
 * the name. The line above is looked at only once the mark is found.
 */
const BETWEEN_SOUGHT = String.raw`(?:${WRAP_MARKS.map(([mark, above = mark]) => String.raw`[ \t]*\r?\n[ \t]*${mark}[ \t]+(?<=(?:^|\n)[ \t]*(?:${above})[^\n]*\n[ \t]*${mark}[ \t]+)`).join('|')}|\s+)`

/**
 * What finds a word however it is spaced: a page or a comment may wrap a name of several words between two of
 * them, or write two spaces there. Such a name is found only where no letter and no digit follows its last
 * word: that word is no beginning of a longer one, as "app" is of the command line's `apply`.
 */
const inAnySpacing = (word) => (word.includes(' ') ? `${inPattern(word).replace(/ /g, () => BETWEEN_SOUGHT)}(?![\\p{L}\\p{N}])` : inPattern(word))

/** A name as it is declared, whatever a text wrote between its words. */
export const asDeclared = (written) => written.replace(WORDS_APART, ' ')

/** The words of some names, the kept word and the technical words, in small letters, the longest first: a word is found before a shorter one that it holds. */
const soughtIn = (names, tech) => [...new Set(names.flatMap(({ display, command }) => [display, command]).concat(KEPT_WORD, tech.word, tech.earlier).map((word) => word.toLowerCase()))].sort((one, other) => other.length - one.length)

/**
 * The order in which names are asked what a place is: today's first, then each earlier one; but where two of
 * them have one command and one is that word itself, that one is asked before the other. Its shapes and its
 * rows tell a place of the name from a place of the command, where the other's letters would take every place
 * of the small word for its command.
 */
function askedInOrder(names) {
  const asked = []
  for (const name of names) {
    if (asked.includes(name)) continue
    asked.push(...names.filter((other) => !isOneWord(name) && isOneWord(other) && other.command === name.command && !asked.includes(other)), name)
  }
  return asked
}

/** For a list of names and the technical words: what finds their words in any capitals (`whole`), what finds one of them cut in two (`cut`), the names' display names as they are declared (`displays`), their `commands`, and the order in which they are `asked` what a place is. Made once for each pair of a list and the words. */
const seekers = new Map()
function seekersOf(names, tech) {
  if (!seekers.has(names)) seekers.set(names, new Map())
  const ofNames = seekers.get(names)
  if (!ofNames.has(tech)) {
    const sought = soughtIn(names, tech)
    ofNames.set(tech, { asked: askedInOrder(names), displays: new Set(names.map(({ display }) => display)), commands: new Set(names.map(({ command }) => command)), whole: new RegExp(sought.map(inAnySpacing).join('|'), 'giu'), cut: new RegExp(`(?<![A-Za-z0-9])(?:${sought.flatMap(cutsOf).join('|')})(?![A-Za-z0-9])`, 'gi') })
  }
  return ofNames.get(tech)
}

// The reader of source text: where the comments are.

/** The words that no value ends with: after one of them a slash begins a pattern, and a `<` an element. */
const BEFORE_A_VALUE = new Set(['return', 'typeof', 'instanceof', 'in', 'of', 'new', 'delete', 'void', 'throw', 'case', 'do', 'else', 'yield', 'await', 'default'])

// Each run is one class of characters and no group: a file may be one line of megabytes, and such a run costs
// the engine nothing for each character it takes.
const NAME_RUN = /[\w$\u0080-\uffff]+/y
const FLAGS_RUN = /[a-z]*/y
const TEMPLATE_RUN = /[^`\\$]*/y
const ELEMENT_TEXT_RUN = /[^{<]*/y
const TAG_RUN = /[^"'{/>]*/y
const STRING_RUN = { "'": /[^'\\\n]*/y, '"': /[^"\\\n]*/y }
const TAG_NAME = /[A-Za-z_$][\w$.:-]*/y

/** Where a run of characters that begins at `from` ends. */
function runEnd(run, text, from) {
  run.lastIndex = from
  run.exec(text)
  return run.lastIndex
}

/**
 * Where the comments of a source text are, each as [start, end), in the order they are read. A small reader
 * of JavaScript and TypeScript that knows just enough to tell a comment from what only looks like one: `//`
 * inside a string, a template or a pattern, and, where `elements` is set (a .tsx or .jsx file), inside the
 * text of an element. Whatever is no comment is code. `open` says that the text ended inside a template, a
 * comment or an element: the reader lost its place, and its answer for that text is not to be trusted. `openAt`
 * is then where the first of them that never closed begins.
 */
export function commentsOf(text, { elements = false } = {}) {
  const comments = []
  // What the reader is inside of, innermost last: code (with the braces it has open), a template, an element's
  // opening tag, or an element's own text.
  const inside = [{ of: 'code', braces: 0 }]
  // Whether a value stands right before: after one a slash divides and a `<` compares.
  let afterValue = false
  // Where the comment begins that the text ends in, if it ends in one.
  let unclosed
  const past = (found, length) => (found === -1 ? text.length : found + length)
  const lineEnd = (from) => past(text.indexOf('\n', from), 0)

  /** Reads the comment that begins at `from`, and says where it ends. */
  const comment = (from) => {
    const ofALine = text[from + 1] === '/'
    const closing = ofALine ? -1 : text.indexOf('*/', from + 2)
    if (!ofALine && closing === -1) unclosed = from
    const end = ofALine ? lineEnd(from) : past(closing, 2)
    comments.push([from, end])
    return end
  }

  /** Where the string that begins at `from` ends: at its closing mark, or with its line where it has none. */
  const stringEnd = (from) => {
    let at = from + 1
    for (;;) {
      at = runEnd(STRING_RUN[text[from]], text, at)
      if (text[at] !== '\\') return text[at] === text[from] ? at + 1 : at
      at += 2
    }
  }

  /** Where the pattern that begins with the slash at `from` ends, its flags too; -1 where the line holds no end of it: the slash divides. */
  const patternEnd = (from) => {
    let inClass = false
    for (let at = from + 1; at < text.length; at += 1) {
      const char = text[at]
      if (char === '\\') at += 1
      else if (char === '\n') return -1
      else if (char === '[') inClass = true
      else if (char === ']') inClass = false
      else if (char === '/' && !inClass) return runEnd(FLAGS_RUN, text, at + 1)
    }
    return -1
  }

  /** Where the angle brackets that open at `from` close: the type arguments after an element's name. */
  const anglesEnd = (from) => {
    let depth = 0
    for (let index = from; index < text.length; index += 1) {
      if (text[index] === '<') depth += 1
      else if (text[index] === '>' && text[index - 1] !== '=') {
        depth -= 1
        if (depth === 0) return index + 1
      }
    }
    return text.length
  }

  let at = text.startsWith('#!') ? lineEnd(0) : 0

  /** Enters the element that the `<` at `at` opens, past its name and the type arguments after it, and says whether there was one. */
  const entered = () => {
    if (text[at + 1] === '>') {
      inside.push({ of: 'text', from: at })
      at += 2
      return true
    }
    TAG_NAME.lastIndex = at + 1
    if (!TAG_NAME.exec(text)) return false
    const named = TAG_NAME.lastIndex
    // `<T,>(…)` and `<T extends …>(…)` are the type parameters of a function, not an element.
    if (/^\s*,|^\s+extends\b/.test(text.slice(named, named + 12))) return false
    inside.push({ of: 'tag', from: at })
    at = text[named] === '<' ? anglesEnd(named) : named
    return true
  }

  const leave = () => {
    inside.pop()
    afterValue = true
  }

  while (at < text.length) {
    const here = inside.at(-1)
    if (here.of === 'template') {
      at = runEnd(TEMPLATE_RUN, text, at)
      if (text[at] === '\\') at += 2
      else if (text[at] === '`') {
        leave()
        at += 1
      } else if (text[at] === '$' && text[at + 1] === '{') {
        inside.push({ of: 'code', braces: 0, from: at })
        afterValue = false
        at += 2
      } else at += 1
    } else if (here.of === 'text') {
      at = runEnd(ELEMENT_TEXT_RUN, text, at)
      if (text[at] === '{') {
        inside.push({ of: 'code', braces: 0, from: at })
        afterValue = false
        at += 1
      } else if (text[at] === '<' && text[at + 1] === '/') {
        leave()
        at = past(text.indexOf('>', at), 1)
      } else if (text[at] !== '<' || !entered()) at += 1
    } else if (here.of === 'tag') {
      at = runEnd(TAG_RUN, text, at)
      const [char, next] = [text[at], text[at + 1]]
      if (char === '"' || char === "'") at = past(text.indexOf(char, at + 1), 1)
      else if (char === '{') {
        inside.push({ of: 'code', braces: 0, from: at })
        afterValue = false
        at += 1
      } else if (char === '/' && next === '>') {
        leave()
        at += 2
      } else if (char === '/' && (next === '/' || next === '*')) at = comment(at)
      else if (char === '>') {
        here.of = 'text'
        at += 1
      } else at += 1
    } else {
      const [char, next] = [text[at], text[at + 1]]
      if (elements && char === '<' && !afterValue && entered()) continue
      if (char === '/' && (next === '/' || next === '*')) at = comment(at)
      else if (char === '/') {
        const end = afterValue ? -1 : patternEnd(at)
        afterValue = end !== -1
        at = end === -1 ? at + 1 : end
      } else if (char === '"' || char === "'") {
        at = stringEnd(at)
        afterValue = true
      } else if (char === '`') {
        inside.push({ of: 'template', from: at })
        at += 1
      } else if (char === '{') {
        here.braces += 1
        afterValue = false
        at += 1
      } else if (char === '}') {
        // The brace that closes a hole of a template or of an element gives the place back to it.
        if (here.braces === 0 && inside.length > 1) inside.pop()
        else here.braces = Math.max(0, here.braces - 1)
        afterValue = false
        at += 1
      } else if (char === ')' || char === ']') {
        afterValue = true
        at += 1
      } else if (runEnd(NAME_RUN, text, at) > at) {
        const end = NAME_RUN.lastIndex
        afterValue = !BEFORE_A_VALUE.has(text.slice(at, end))
        at = end
      } else {
        if (char !== ' ' && char !== '\n' && char !== '\t' && char !== '\r') afterValue = false
        at += 1
      }
    }
  }
  const openAt = inside[1]?.from ?? unclosed
  return { comments, open: openAt !== undefined, ...(openAt === undefined ? {} : { openAt }) }
}

// The kind of a place: where it stands.

const SOURCE = /\.(?:[cm]?[jt]s|[jt]sx)$/

/** What is a test's own: a test keeps its own letters, so its places are copies. */
const TESTS = [
  /\.(?:test|spec)\.[cm]?[jt]sx?$/,
  /testkit\.tsx?$/i,
  /(?:^|\/)testing(?:\/|\.tsx?$)/,
  // Fixtures and example files: the examples that the skill's install copies to an agent and the example packs
  // too, so the small word by itself needs no row there, and the command that changes the name lists it among
  // the tests'. Not src/aws/fixture/: the app runs that one.
  /(?:^|\/)(?:fixtures|recordings|examples)\//,
  /^e2e\//,
  /^scripts\/walk-/,
  // Programs that only tests and checks run.
  /^(?:server\/agent\/fake-harness\.mjs|mcp\/smoke\.mjs|mcp\/built\.mjs|mcp\/threeDoors\.ts)$/,
]

/** Named as a test's own, and the app runs it all the same (its list of samples and two lessons import it): it is read as code. */
const RUN_BY_THE_APP = ['src/samples/testing.ts']

const isTest = (path) => !RUN_BY_THE_APP.includes(path) && TESTS.some((shape) => shape.test(path))

/** Whether a file is code that runs: only there a comment is told from code. */
const runs = (path) => SOURCE.test(path) && !isTest(path) && !DECLARATION.includes(path)

/** The kind of a place of a file, and what sort of copy it is: for code that runs, by whether it stands in a comment. */
function kindOf(path, inComment) {
  if (DECLARATION.includes(path)) return { kind: 'the declaration', of: '' }
  if (isTest(path)) return { kind: 'a copy', of: 'a test' }
  if (SOURCE.test(path)) return inComment ? { kind: 'a copy', of: 'a comment' } : { kind: 'code that runs', of: '' }
  return { kind: 'a copy', of: path.endsWith('.md') ? 'a page' : 'another file' }
}

// The shape of a place: what stands around the word.

/** How much of the text on each side of a place its shape is known by. */
const AROUND = 48

/** How a file's ending ends: the marks of a pattern or none, `.json`, and no letter behind it. */
const ENDS_AS_JSON = String.raw`(?:\)\?)?\\?\.json(?!\w)`

/** What stands behind the word in the name of a starter's mark file, and behind it in the name of a starter's drawing. */
const ENDS_A_STARTERS_MARK_FILE = new RegExp(`^-starter${ENDS_AS_JSON}`, 'i')
const ENDS_A_STARTERS_DRAWING = new RegExp(`^${ENDS_AS_JSON}`, 'i')

/** What stands behind the word in the name of the note that `start` leaves. */
const ENDS_THE_NOTE_OF_START = new RegExp(`^-started${ENDS_AS_JSON}`, 'i')

/** What stands behind the word in the path of the app's own settings in a person's home. */
const ENDS_THE_HOME_SETTINGS = /^\/settings\.json(?![\w-])/i

/** What stands behind the word in the name of a pack's small file. */
const ENDS_A_PACKS_SMALL_FILE = new RegExp(`^-pack${ENDS_AS_JSON}`, 'i')

/** What stands behind the word in a name of the system's temporary folder: the chats' folder, the log of a server in the background, the folder of one export's own server, the folder of an MCP process's exports. */
const ENDS_A_TEMPORARY_NAME = /^-(?:chats-|serve-|render-|exports-)/

/**
 * What follows the word in a file's ending, for the technical words `tech`. `kept`, behind the kept word: a
 * second ending or none, and how the ending ends. `drawing`, behind a technical word: a second ending or none,
 * and how the ending ends. `run`, behind a technical word: `-run`, a second ending or none, and how the ending
 * ends. `extension`, behind a technical word: `-ext`, a second ending or none, and how the ending ends. A second
 * ending is a dot, the kept word or a technical word, and the kind of a run or of an extension, or none: a file
 * that is named after another file has that file's ending before its own. Made once for each list of technical
 * words.
 */
const afterADot = new Map()
function afterADotOf(tech) {
  if (!afterADot.has(tech)) {
    const second = String.raw`(?:\.(?:${[...new Set([KEPT_WORD, tech.word, ...tech.earlier])].join('|')})(?:-(?:run|ext))?)?`
    afterADot.set(tech, { kept: new RegExp(`^${second}${ENDS_AS_JSON}`, 'i'), drawing: new RegExp(`^${second}${ENDS_AS_JSON}`, 'i'), run: new RegExp(String.raw`^-run${second}${ENDS_AS_JSON}`, 'i'), extension: new RegExp(String.raw`^-ext${second}${ENDS_AS_JSON}`, 'i') })
  }
  return afterADot.get(tech)
}

/** The kept shape that says only where the word stands: after a dot, as code reads a field. Which family it is of, its place alone cannot say. */
const A_PROPERTY = "a property's name"

/** Whether a word is one of the technical words: today's, or an earlier one. */
const isTechWord = (word, { word: todays, earlier }) => word === todays || earlier.includes(word)

/** Whether a dot and a letter stand behind the word, and the letter begins no ending of a file and no made-up address. */
const beforeADotAndALetter = (after) => /^\.[A-Za-z]/.test(after) && !/^\.(?:cmd|json|example)(?!\w)/.test(after)

/**
 * What stands behind the word and its dot and is no key of the browser, each as the whole of it: a word of a
 * trace, and the page's handle in a line of script, which goes on with a dot or a bracket.
 */
const NO_KEY_AFTER_THE_DOT = /^\.(?:(?:shape|why|added|cost|made[_-]up)(?![\w.-])|flow[.(])/

/** What stands behind the word in a trace's word: a dot and one of five names, whole, or a colon and the word of no shape. */
const ENDS_A_TRACES_WORD = /^(?:\.(?:shape|why|added|cost|made[_-]up)(?![\w.-])|:none(?![\w-]))/

/**
 * Whether the word stands as a key of the browser's storage does. Right after a quotation mark or a backtick,
 * or in a sentence (after a letter or a colon, and one space), with a dot and a letter behind it; or between
 * two marks of one kind with the dot alone: what every key begins with, by itself.
 */
function standsAsAKeyOfTheBrowser(before, after) {
  const mark = /['"`]$/.exec(before)?.[0]
  if (mark && after.startsWith(`.${mark}`)) return true
  return (mark !== undefined || /[A-Za-z:] $/.test(before)) && beforeADotAndALetter(after) && !NO_KEY_AFTER_THE_DOT.test(after)
}

/** What stands behind the word in a file's mark that has a tail: a dash and the tail of a run, an extension, a brand, a pack or a note of where a pack came from, where it ends. */
const ENDS_A_FILES_MARK = /^-(?:brand|extension|pack-origin|pack|run)(?![\w-])/

/** What stands before the word where it is the value of "format": the key, its colon and the opening quotation mark, each as a string in a string writes it too. */
const BEGINS_A_FORMAT = /\bformat\\?["']?: ?\\?["'`]$/

/** What stands behind the word where it is the key of a mark: its colon and one of the three values that such a key holds. */
const ENDS_A_MARKS_KEY = /^\\?["']?: ?\\?["'`](?:shape\/1|reference|fragment)\\?["'`]/

/**
 * Whether the word stands as a mark inside a file does: with the tail of its kind, as the head of a kept chat,
 * as the value of "format" between its quotation marks, or as the key of the mark of parts, of a reference and
 * of a copied fragment.
 */
function standsAsAFilesMark(before, after) {
  if (/^Chat(?![\w$])/.test(after)) return true
  if (/[\w.-]$/.test(before)) return false
  return ENDS_A_FILES_MARK.test(after) || ENDS_A_MARKS_KEY.test(after) || (BEGINS_A_FORMAT.test(before) && /^\\?["'`]/.test(after))
}

/**
 * The spellings that outlive a change of the name: what files on a person's disk, a browser's storage, other
 * programs and agents know by their letters. Each is known by what stands right before and after the word, and
 * the first that fits a place is its shape. A shape that follows the technical word of the declaration names
 * its form there (`tech`), and its test takes the technical words: it is spelled with today's or an earlier one.
 */
const KEPT_SHAPES = [
  // A variable of the environment: a technical word in capitals, an underscore, and a capital or a digit. Also
  // inside a pattern, where a class or a closing bracket follows the underscore. The word in small letters
  // before an underscore stays what it is.
  { form: "a variable's name", tech: 'variable', is: ({ word, after }, tech) => word === word.toUpperCase() && isTechWord(word.toLowerCase(), tech) && /^_(?:[A-Z0-9[]|\)\?)/.test(after) },
  // A header that the server and its callers send: `x-`, a technical word, a dash and the header's own name, in any capitals.
  { form: "a header's name", tech: 'header', is: ({ word, before, after }, tech) => isTechWord(word.toLowerCase(), tech) && /(?<![\w-])x-$/i.test(before) && /^-[a-z]/i.test(after) },
  // A tool of the MCP server as an agent's program names it: its key after `mcp__`, with two or three underscores after it, or as a scope.
  { form: "a tool's name", tech: 'mcpKey', is: ({ word, before, after }, tech) => isTechWord(word, tech) && (before.endsWith('mcp__') || /^_[_{]/.test(after) || (before.endsWith('@') && !/^[\w.-]/.test(after))) },
  // What the address of a resource of the MCP server begins with: its key, before `://`.
  { form: "a resource's scheme", tech: 'mcpKey', is: ({ word, after }, tech) => isTechWord(word, tech) && after.startsWith('://') },
  // A drawing's file ends with a dot, a technical word and `.json`. In any capitals (a file system may not tell
  // them apart), inside a pattern, before a second ending, and the ending without its dot. A starter's drawing,
  // `docs/drawing.<word>.json`, is none: it keeps its name with the starter's mark.
  {
    form: "a drawing's ending",
    tech: 'drawing',
    is: ({ word, before, after }, tech) => isTechWord(word.toLowerCase(), tech) && ((before.endsWith('.') && !before.endsWith('docs/drawing.') && afterADotOf(tech).drawing.test(after)) || (!/[\w./\\-]$/.test(before) && /^\.json(?!\w)/.test(after))),
  },
  // A starter repository's two files that are spelled with the technical word. Both follow the form of the mark
  // file's name, so that a starter's two names are of one word.
  { form: "a starter's mark file", tech: 'starterMark', is: ({ word, before, after }, tech) => isTechWord(word.toLowerCase(), tech) && before.endsWith('.') && ENDS_A_STARTERS_MARK_FILE.test(after) },
  { form: "a starter's drawing", tech: 'starterMark', is: ({ word, before, after }, tech) => isTechWord(word.toLowerCase(), tech) && before.endsWith('docs/drawing.') && ENDS_A_STARTERS_DRAWING.test(after) },
  // A run's file ends with a dot, a technical word, `-run` and `.json`. In any capitals, inside a pattern and before a second ending.
  { form: "a run's ending", tech: 'run', is: ({ word, before, after }, tech) => isTechWord(word.toLowerCase(), tech) && before.endsWith('.') && afterADotOf(tech).run.test(after) },
  // The note that `start` leaves in a workspace: a dot, a technical word and `-started.json`, in any capitals and
  // inside a pattern.
  { form: 'the note of start', tech: 'startNote', is: ({ word, before, after }, tech) => isTechWord(word.toLowerCase(), tech) && before.endsWith('.') && ENDS_THE_NOTE_OF_START.test(after) },
  // The app's own settings in a person's home: a dot, a technical word and `/settings.json`, in any capitals.
  { form: "the app's settings in the home", tech: 'homeSettings', is: ({ word, before, after }, tech) => isTechWord(word.toLowerCase(), tech) && before.endsWith('.') && ENDS_THE_HOME_SETTINGS.test(after) },
  // An extension's file ends with a dot, a technical word, `-ext` and `.json`. In any capitals, inside a pattern and before a second ending.
  { form: "an extension's ending", tech: 'extension', is: ({ word, before, after }, tech) => isTechWord(word.toLowerCase(), tech) && before.endsWith('.') && afterADotOf(tech).extension.test(after) },
  // A pack's small file: a technical word, `-pack` and `.json`, in any capitals and inside a pattern.
  { form: "a pack's small file", tech: 'packFile', is: ({ word, after }, tech) => isTechWord(word.toLowerCase(), tech) && ENDS_A_PACKS_SMALL_FILE.test(after) },
  // The kept word between a dot and `.json`, where it is none of the technical words. In any capitals and inside a pattern.
  {
    form: "a file's ending or name",
    is: ({ word, before, after }, tech) => word.toLowerCase() === KEPT_WORD && before.endsWith('.') && afterADotOf(tech).kept.test(after),
  },
  // A mark in the page that the server hands out: a technical word, a dash and the mark's own name, where that name ends.
  { form: 'a mark of the page', tech: 'pageMark', is: ({ word, before, after }, tech) => isTechWord(word, tech) && !/[\w.-]$/.test(before) && /^-(?:extensions|packs|server)(?![\w-])/.test(after) },
  // A mark inside a file, made of a technical word.
  { form: 'a mark inside a file', tech: 'fileMark', is: ({ word, before, after }, tech) => isTechWord(word, tech) && standsAsAFilesMark(before, after) },
  // The two keys of an export; and an id inside a file, the mark of a kept chat and a mark of a served page where the kept word is none of the technical words.
  {
    form: 'a format id or mark',
    is: ({ word, before, after }) => word === KEPT_WORD && ((!/[\w.-]$/.test(before) && /^-(?:(?:extensions?|pack-origin|packs?|run|server)(?![\w-])|(?:model|solid):)/.test(after)) || /^Chat(?![\w$])/.test(after)),
  },
  // What a starter repository's mark file says made it, which a later run compares by its letters. It is known
  // by its own key right before the quotation mark: the same letters between the marks of a sentence are the command.
  { form: "a made file's mark", tech: 'fileMark', is: ({ word, before, after }, tech) => isTechWord(word, tech) && /(?:MADE_BY = |madeBy"?: ?)['"]$/.test(before) && /^ scaffold['"]/.test(after) },
  { form: 'the home folder', tech: 'homeFolder', is: ({ word, after }, tech) => isTechWord(word, tech) && /^-diagrams(?![\w-])/.test(after) },
  // What the app makes in the system's temporary folder.
  { form: 'a name in the temporary folder', tech: 'temporary', is: ({ word, after }, tech) => isTechWord(word, tech) && ENDS_A_TEMPORARY_NAME.test(after) },
  // Also where a sentence says the folder that the skill goes into.
  { form: "the skill's folder", tech: 'skill', is: ({ word, before, after }, tech) => isTechWord(word, tech) && !/^[\w-]/.test(after) && (before.endsWith('skills/') || /\bskill (?:goes into|ends up in:) [`<>\w…]*\/$/.test(before)) },
  // The name in the head of the skill's first page: right behind `name: ` where a line begins, as a page has it,
  // as a string writes a line's end and as a pattern anchors a line.
  { form: "the skill's name", tech: 'skill', is: ({ word, before, after }, tech) => isTechWord(word, tech) && /(?:^|\n|\\n|\^)name: $/.test(before) && !/^[\w.-]/.test(after) },
  // The page's handle for a person's script: the word behind `window.`, and where a line of script begins with it, before `.flow` and a dot or a bracket.
  { form: "the page's handle", tech: 'pageHandle', is: ({ word, before, after }, tech) => isTechWord(word, tech) && (before.endsWith('window.') || (!/[\w.-]$/.test(before) && /^\.flow[.(]/.test(after))) },
  // The element that holds an embedded diagram in a page of a person's own: its class, by itself or among the
  // person's own classes, between the quotation marks of `class=`, as a string in a string writes them too; and
  // its attribute, the word behind `data-` where nothing longer is named.
  { form: "the block's class", tech: 'embedClass', is: ({ word, before, after }, tech) => isTechWord(word, tech) && /(?<![\w-])class=\\?["'](?:[\w-]+ )*$/.test(before) && /^(?: [\w-]+)*\\?["']/.test(after) },
  { form: "the block's attribute", tech: 'embedAttribute', is: ({ word, before, after }, tech) => isTechWord(word, tech) && /(?<![\w-])data-$/.test(before) && !/^[\w-]/.test(after) },
  // The key as an entry spells it: behind `mcpServers.` and `mcp_servers.`, behind Gemini's option and `mcp add `, and
  // where `mcpServers` opens its entry, on one line or over a line's end, in JSON and in code.
  { form: "the MCP server's key", tech: 'mcpKey', is: ({ word, before }, tech) => isTechWord(word, tech) && /(?:\bmcp_?[sS]ervers\.|--allowed-mcp-server-names |\bmcp add |\bmcpServers["']?:\s*\{\s*["']?)$/.test(before) },
  // The profile that hands an agent's program the server: its file, and its name behind `--agent `.
  { form: "an agent's profile", tech: 'mcpKey', is: ({ word, before, after }, tech) => isTechWord(word, tech) && ((before.endsWith('agents/') && /^\.json(?!\w)/.test(after)) || before.endsWith('--agent ')) },
  { form: 'a key of the browser', tech: 'browserPrefix', is: ({ word, before, after }, tech) => isTechWord(word, tech) && standsAsAKeyOfTheBrowser(before, after) },
  // The app's own words in a trace.
  { form: "a trace's word", tech: 'traceWord', is: ({ word, before, after }, tech) => isTechWord(word, tech) && !/[\w.-]$/.test(before) && ENDS_A_TRACES_WORD.test(after) },
  // What else stands as the word, a dot and a letter: a field of a name in code, and a key where no mark and no
  // sentence shows it.
  { form: 'arch3d.<key>', is: ({ word, before, after }) => word === KEPT_WORD && !/[\w.-]$/.test(before) && beforeADotAndALetter(after) },
  // What else stands as the word, a colon and a small letter: the window's event, and the key of a made-up tag.
  { form: 'the word before a colon', is: ({ word, before, after }) => word === KEPT_WORD && !/[\w.-]$/.test(before) && /^:[a-z]/.test(after) },
  // The word after a dot in code: a field of a file, of a settings file, of `window`. No change of the name can turn it by its letters.
  { form: A_PROPERTY, is: ({ word, before, after }) => word === KEPT_WORD && /(?<![/\\])\b[A-Za-z_$][\w$]*\.$/.test(before) && !/^[\w$-]/.test(after) },
]

/** In source, what may stand right before a word that still stands by itself: the start of a pattern, or a line break as a string writes it. */
const BEFORE_IN_SOURCE = /(?:(?:^|[\s(,=:!&|?[{;])\/\^?(?:\\b)?|\\[nrt])$/

/** Whether nothing of a longer name, of a path or of a key stands right before a word. */
const aloneBefore = ({ before, source }) => !/[\w./@~$-]$/.test(before) || (source && BEFORE_IN_SOURCE.test(before))

/** Whether nothing of a longer name, of a path or of a key stands right after a word; in source a pattern may end there. */
const aloneAfter = ({ after, source }) => !/^(?:[\w/-]|\.\w|:[\w/])/.test(after) || (source && /^\/[dgimsuvy]*(?![\w/])/.test(after))

/** Whether a word stands by itself. */
const alone = (place) => aloneBefore(place) && aloneAfter(place)

/** Whether what follows the command is typed with it: one of the command line's own words, an option, the place of one in a line of usage, or a hole that gives one. */
const typedAfter = (after, words) => words.some((word) => after.startsWith(` ${word}`) && !/[\w-]/.test(after[word.length + 1] ?? '')) || /^ (?:--?[a-z]|<[a-z]|\[[a-z]|\$\{)/.test(after)

/** The form of the command in the name of the stack that a built-in example, its pages and its recorded files stand for. */
const IN_THE_STACK = "in an example's made-up stack"

/** The shapes of the command in a line to type, each known by what stands around it. The first that fits is the place's. */
const COMMAND_SHAPES = [
  // A person reads the stack's name on the stage and in the pages, so it follows the name: running code makes it of the command.
  { form: IN_THE_STACK, is: ({ before, after }) => !/[\w$-]$/.test(before) && /^-demo-agent(?![\w-])/.test(after) },
  { form: 'after npx', is: ({ before }) => /(?<![\w-])npx (?:-[-\w=]+ )*$/.test(before) },
  { form: 'as a launcher', is: (place) => (/(?<![\w.])\.[/\\]$/.test(place.before) && aloneAfter(place)) || /^\.cmd(?!\w)/.test(place.after) },
  // A page is wrapped by hand: where a line ends between the command and its word, the break stands for a space.
  { form: "before a command's word", is: (place, words) => aloneBefore(place) && typedAfter(place.page ? place.after.replace(/^\n[ \t]*/, ' ') : place.after, words) },
  // Where a sentence begins: in a string or a pattern, and at the start of a line of a file that is no source.
  { form: "as a failure's prefix", is: ({ before, after, source }) => /^:(?![\w/])/.test(after) && (/['"`^>]$/.test(before) || (!source && /(?:^|\n)[ \t]*$/.test(before))) },
  // A release's folder and its file: the command, a dash and the version.
  { form: 'before a version', is: ({ before, after }) => !/[\w.@~$-]$/.test(before) && /^-(?:\d+\.\d+\.\d+|<version>)/.test(after) },
  // A folder that the command names, in a path that stands for where the product is installed.
  { form: 'in a made-up path of an installation', is: ({ before, after, source }) => /[/\\]$/.test(before) && !(source && BEFORE_IN_SOURCE.test(before)) && !/^(?:[\w-]|\.\w|:\w)/.test(after) },
]

/** Whether a word stands right between two backticks or two quotation marks of one kind: there nothing around it says what it is. */
const betweenMarks = ({ before, after }) => /[`'"]$/.test(before) && after.startsWith(before.at(-1))

/** Whether a name is its own command, letter for letter: its letters then tell no place of the name from one of the command. */
export const isOneWord = ({ display, command }) => display === command

/**
 * The shape of a place as a word of one name: the command in a line to type, the name in a sentence, the command
 * by itself. Nothing where it is none of them. Where the name is its own command (`oneWord`), the word by itself
 * is the name in a sentence, but right between two marks, where it is as bare as the small word by itself; a row
 * of the list of bare words may rule any place of such a name, and is read before this shape.
 */
function shapeAs(place, words, name) {
  const { display, command } = name
  const typed = place.word === command ? COMMAND_SHAPES.find((shape) => shape.is(place, words)) : undefined
  if (isOneWord(name)) {
    if (typed) return { shape: 'the command', form: typed.form, oneWord: true }
    if (place.word !== command || !alone(place)) return undefined
    return betweenMarks(place) ? { shape: 'the command', form: 'bare', oneWord: true } : { shape: 'the display name', form: '', oneWord: true }
  }
  if (typed) return { shape: 'the command', form: typed.form }
  if (asDeclared(place.word) === display && alone(place)) return { shape: 'the display name', form: '' }
  if (place.word === command && alone(place)) return { shape: 'the command', form: 'bare' }
  return undefined
}

/**
 * What a place of a shape that follows the technical word says beside its shape: `tech`, the key of its form
 * in the declaration; `left`, that it spells an earlier word while the form is written with today's; `ahead`,
 * that it spells today's word while the form still waits in `notYet`. `word` is the place's word in small
 * letters: a shape may take it in any capitals.
 */
function followed(key, word, tech) {
  const waits = tech.notYet.includes(key)
  return { tech: key, left: word !== tech.word && !waits, ahead: word === tech.word && waits }
}

/**
 * The shape of a place: `word` as it is spelled there, `before` and `after` what stands on its two sides,
 * `source` whether its file is JavaScript or TypeScript, `page` whether it is a page and `inLink` whether it
 * stands in the anchor of a page's link. `words` are the command line's own command words, `names` today's name
 * and then each earlier one: a place that spells an earlier name is `earlier`. Among names of one command, the
 * one that is that word itself is asked first. `tech` are the technical words: a kept shape that follows them
 * stays a kept shape, and says its form's key and whether its word is the one that is written.
 */
function shapeOf(place, words, names, tech) {
  const kept = KEPT_SHAPES.find((shape) => shape.is(place, tech))
  if (kept) return { shape: 'a kept shape', form: kept.form, ...(kept.tech ? followed(kept.tech, place.word.toLowerCase(), tech) : {}) }
  // A link's anchor is its heading's words in small letters with dashes between them: it is made from the heading.
  // It is known by its link, whatever its length; one that stands in no link, by the `#` within the letters before it.
  if (place.page && (place.inLink || /#[\w-]*$/.test(place.before))) return { shape: "a heading's anchor", form: '' }
  for (const name of seekersOf(names, tech).asked) {
    const shaped = shapeAs(place, words, name)
    if (shaped) return name === names[0] ? shaped : { ...shaped, earlier: true }
  }
  return { shape: 'no shape', form: '' }
}

// The allowed list: what stands as it is, each row with its reason.

/** A spelling of the allowed list: the word with what must stand before and after it; `tests` where it is allowed in a test's own file alone. */
const spelled = (said, { word = KEPT_WORD, before = /(?:)/, after = /(?:)/, tests = false } = {}) => ({ said, tests, is: (place) => place.word === word && before.test(place.before) && after.test(place.after) })

/** A spelling that is one whole name: the letters before and after the word, and nothing of a longer name around them. */
function whole(name) {
  const at = name.toLowerCase().indexOf(KEPT_WORD)
  const [head, word, tail] = [name.slice(0, at), name.slice(at, at + KEPT_WORD.length), name.slice(at + KEPT_WORD.length)]
  const apart = (char) => !/[\w$-]/.test(char ?? '')
  return { said: name, tests: false, is: (place) => place.word === word && place.before.endsWith(head) && apart(place.before.at(-head.length - 1)) && place.after.startsWith(tail) && apart(place.after[tail.length]) }
}

/**
 * What stands as it is and is no spelling of the name that anything turns. A row holds whole files (`files`),
 * spellings, or the files in which an earlier spelling of a form that follows the technical word may stand
 * (`left`); the first row that fits a place excuses it, after the kept shapes and before every other shape.
 * The spellings of a row that says `beforeKept` are read before the kept shapes: they excuse a place that a
 * kept shape takes, in running code too.
 * A row that says `byHand` lets a line of running code name a tracked file by its letters, with every technical
 * word: a hand changes the word there when the file is renamed, and in a test's own file the row is passed over.
 * A row that holds no place, and a spelling that excuses none, fail: the list only holds what is there.
 */
const ALLOWED = [
  { row: "the guard's own file", why: 'It holds the patterns that find the name, and the places that the list rules.', files: /^(?:scripts\/name-(?:guard\.mjs|bare-words\.tsv)|src\/nameGuard\.test\.ts)$/ },
  { row: 'a drawing of an older build', why: 'These files stay as an older build wrote them: the reader of old drawings is held by them.', files: /^src\/persistence\/testing\/old\// },
  // The name is one file's: a template's hole may stand for it, and it holds no slash, space or quotation mark.
  {
    row: 'a path to a drawing of an older build',
    why: 'These lines reach such a drawing by its path, and the file keeps the name that an older build gave it.',
    beforeKept: true,
    spellings: [spelled('testing/old/<name>.arch3d.json', { before: /testing\/old\/[^/\s'"`]+\.$/, after: /^\.json(?!\w)/ })],
  },
  // Each spelling names one file, under every technical word of the declaration: the row stands through a change of that word.
  {
    row: 'an import of a shipped example',
    why: "An import names its file by its letters, which no code can make. These two lines of running code bring a shipped example into its kind's contract, and a hand turns them with the file.",
    beforeKept: true,
    byHand: true,
    spellings: ['blueprint-grammar', 'gate-before-production'].map((name) => ({ said: `from './examples/${name}.<word>-ext.json'`, tests: false, is: ({ word, before, after }, tech) => isTechWord(word, tech) && before.endsWith(` from './examples/${name}.`) && after.startsWith("-ext.json'") })),
  },
  // The ending that stands first is any word between two dots.
  {
    row: "an earlier ending named after today's",
    why: "A sentence that says every ending under which a diagram's file is read names an earlier one after today's.",
    beforeKept: true,
    spellings: [spelled('<an ending> or .arch3d.json', { before: /\.[a-z\d]+\.json or \.$/, after: /^\.json(?!\w)/ })],
  },
  {
    row: 'a glob of the packs that come with the app',
    why: 'The bundler reads the pattern of a glob as it is typed, so these lines spell the small file of each pack of builtin/, and a hand turns them with the files.',
    beforeKept: true,
    byHand: true,
    spellings: [{ said: "import.meta.glob('../../builtin/*/<the small file>'", tests: false, is: ({ word, before, after }, tech) => isTechWord(word, tech) && /import\.meta\.glob\('\.\.\/\.\.\/builtin\/\*\/$/.test(before) && /^-pack\.json'/.test(after) }],
  },
  {
    row: "the entry of a server's answer",
    why: 'The server answers its entry under the earliest key, which a page and a command line of every version read.',
    beforeKept: true,
    spellings: [spelled('"entry": { "mcpServers": { "arch3d"', { before: /"entry": \{ "mcpServers": \{ "$/ })],
  },
  { row: 'an earlier spelling in the changelog', why: 'The changelog says which spellings of an earlier word are still read, so it writes them. The name and the command are held there as in every page.', left: /^docs\/changelog\.md$/ },
  {
    row: "the debug handle's earlier name",
    why: 'The app hangs its debug handle under this name too, and the export looks for it there, so an older script and an older build of the page still work.',
    spellings: [
      spelled('<the window>.__arch3d = debug', { before: /\)\.__$/, after: /^ = debug(?![\w$])/ }),
      spelled('?? <the window>.__arch3d', { before: /\?\? \w+\.__$/, after: /^(?![\w$])/ }),
      spelled("'__arch3d' in a test", { before: /['"]__$/, after: /^['"]/, tests: true }),
      spelled('`window.__arch3d` still works', { before: /`window\.__$/, after: /^` still works/ }),
    ],
  },
  {
    row: 'an inner name',
    why: 'A name inside the code that no person and no other program reads.',
    spellings: ['isArch3dRoot', 'isArch3dSkill', 'isArch3dTool', 'arch3dServerIsUp', 'arch3dEdgeFaded', 'arch3dEdgeRamped', 'arch3dEdgeGlowing', 'arch3dEdgeLine', 'arch3dEdgeTinted', 'arch3d-own-parts-at-start', 'arch3d-ignore-output', 'arch3d-worker-without-artwork', 'arch3d-packs-without-spaces', 'arch3d-handle-cursor', 'arch3d-frames'].map(whole),
  },
  { row: "the tests' helper", why: 'The tests call the command line through a helper of this name.', spellings: [{ said: 'arch3d(…)', tests: true, is: (place) => place.word === KEPT_WORD && aloneBefore(place) && place.after.startsWith('(') }] },
  {
    row: "a file's name",
    why: 'A tracked file is named so, and these lines reach it by its letters.',
    spellings: [spelled('howArch3dIsBuilt…', { word: 'Arch3d', before: /(?<![\w$])how$/, after: /^IsBuilt/ }), spelled('how-superglass-is-built.md', { word: 'superglass', before: /how-$/, after: /^-is-built\.md/ })],
  },
  { row: "the repository's address", why: 'A repository is renamed by hand, and src/publicRepository.test.ts holds the pages to package.json.', spellings: [spelled('royosherove/superglass', { word: 'superglass', before: /royosherove\/$/, after: /^(?:\.git|#readme|\/issues|\/blob)(?![\w-])/ }), spelled('cd superglass', { word: 'superglass', before: /\.git\ncd $/, after: /^\n/ }), spelled('superglass-extra-shapes', { word: 'superglass', after: /^-extra-shapes(?![\w-])/ })] },
  { row: "the viewer's address", why: 'The address that serves the viewer of an embedded diagram is moved by hand, and src/embed/block holds it to package.json.', spellings: [spelled('royosherove.github.io/superglass', { word: 'superglass', before: /royosherove\.github\.io\/$/, after: /^(?![\w.-])/ })] },
  { row: "the website's address", why: 'A website is moved by hand: its address is no spelling of the name that the command turns.', spellings: [spelled('https://superglass.dev', { word: 'superglass', before: /https:\/\/$/, after: /^\.dev(?![\w.-])/ })] },
  {
    row: 'a made-up value',
    why: 'An example or a test made it up, and nothing reads it as the name.',
    spellings: [
      spelled('arch3d.example.com', { after: /^\.example\.com/ }),
      spelled('application/vnd.arch3d+json', { before: /\/vnd\.$/, after: /^\+json/, tests: true }),
      spelled('flow.arch3d', { before: /flow\.$/, after: /^(?![\w.-])/, tests: true }),
      spelled('arch3dnot.ours', { after: /^not\.ours/, tests: true }),
      spelled('ARCH3D', { word: 'ARCH3D', before: /(?<![\w.-])$/, after: /^(?![\w.-])/, tests: true }),
      spelled('a folder named Arch3D', { word: 'Arch3D', before: /\/$/, after: /^\//, tests: true }),
      spelled('arch3d-<small words>', { after: /^-[a-z]/, tests: true }),
    ],
  },
]

/** The row and the spelling of the allowed list that excuse a place, if any, among the rows that are read before the kept shapes (`beforeKept`) or among the others; `test` says that its file is a test's own, where a row of `byHand` is passed over: there the line is a copy. A spelling is handed the technical words, `tech`. */
function excusedBy(place, test, beforeKept, tech) {
  for (const { row, spellings = [], beforeKept: readFirst = false, byHand = false } of ALLOWED) {
    const spelling = readFirst === beforeKept && !(byHand && test) ? spellings.find(({ tests, is }) => (test || !tests) && is(place, tech)) : undefined
    if (spelling) return { row, spelling: spelling.said }
  }
  return undefined
}

// The name's two halves side by side: a word that code puts together is the word typed.

/**
 * Every way to cut a word in two that leaves two letters or more on each side, with what code may put between
 * the halves: quotes, a plus, a comma, the marks of a hole, brackets. A word of four letters has one such cut
 * and a word of three or fewer has none: its halves are not sought, since a half of one letter stands beside
 * such a mark on any line of code (`a + b`).
 */
const cutsOf = (word) => Array.from({ length: Math.max(0, word.length - 3) }, (_, nth) => `${inPattern(word.slice(0, nth + 2))}[ \\t]*['"\`+,\${}()[\\]][ \\t'"\`+,\${}()[\\]]*${inPattern(word.slice(nth + 2))}`)

/** Where a text puts the name together from two halves outside its comments: the index of each. */
function halvesIn(text, comments, cut) {
  const found = []
  let next = 0
  for (const { index } of text.matchAll(cut)) {
    while (next < comments.length && comments[next][1] <= index) next += 1
    if (next === comments.length || comments[next][0] > index) found.push(index)
  }
  return found
}

/** The line of a text that holds an index, without the space at its two ends. */
function lineAround(text, index) {
  const end = text.indexOf('\n', index)
  return text.slice(text.lastIndexOf('\n', index - 1) + 1, end === -1 ? text.length : end).trim()
}

/** How many letters on each side of the bare small word a row of the list holds. */
const BESIDE = 12

/**
 * What stands beside a word on its line: the word with the letters on each side of it, cut at the line's ends,
 * without the space at the two ends. A row of the list rules a place by this, so that a turn of the
 * sentence elsewhere on the line breaks no row.
 */
export function besideWord(text, index, length) {
  const end = text.indexOf('\n', index)
  return text.slice(Math.max(text.lastIndexOf('\n', index - 1) + 1, index - BESIDE), Math.min(end === -1 ? text.length : end, index + length + BESIDE)).trim()
}

/** What a row of scripts/name-bare-words.tsv may say of a place, beside "kept: " and the family. */
export const RULED_THE_COMMAND = 'the command'
export const RULED_THE_NAME = 'the name in small letters'
/** Of a name that is its own command: a place that nothing tells, which the command that changes the name leaves and lists. */
export const RULED_EITHER = 'the name or the command'
const RULED_KEPT = 'kept: '

/**
 * The families that a row may name after "kept: ": the kept shapes' own (but for the one that says only where
 * the word stands), and those that no shape can tell by what stands around the word.
 */
const FAMILIES = [...KEPT_SHAPES.map(({ form }) => form).filter((form) => form !== A_PROPERTY), "the health's name", 'the User-Agent']

/**
 * The copies that npm reads. The guard holds their `name`s and the first key of their `bin` to the command, and
 * the other keys of that `bin` to the commands of the earlier names, which keep working; the command that
 * changes the name turns them by those keys.
 */
const MANIFESTS = ['package.json', 'package-lock.json']

/**
 * Where a manifest's text holds the words that are held by their keys: the value of each `name`, and each key
 * of a `bin`. Such a place needs no row, fails nothing as a place and is turned by no place: the copies' own
 * check holds it, and the command that changes the name writes it by its key.
 */
function heldByKeys(text) {
  const held = new Set([...text.matchAll(/"name":\s*"/g)].map((found) => found.index + found[0].length))
  for (const bin of text.matchAll(/("bin":\s*\{)([^}]*)\}/g)) for (const key of bin[2].matchAll(/"[^"]*"\s*:/g)) held.add(bin.index + bin[1].length + key.index + 1)
  return held
}

/**
 * Whether a row of the list rules a place. The small word by itself, wherever no test would show a missed one:
 * in running code, in its comments, in a page and in a file that is neither. And the small word after a dot in
 * running code: there a key that code makes of the command and a mark that stays look alike. A test keeps its
 * own letters.
 */
const needsARuling = ({ kind, of, form }) => (form === 'bare' ? kind === 'code that runs' || of === 'a comment' || of === 'a page' || of === 'another file' : form === A_PROPERTY && kind === 'code that runs')

/** Whether a place may be a spelling that outlives the name: its word is the kept word. The command of another word cannot be, so no row is offered or taken that says so. */
const mayBeKept = ({ word }) => word === KEPT_WORD

/** Whether a row may rule a place kept: its word is the kept word, or a technical word, which the health's name is spelled with. */
const mayBeRuledKept = (place, tech) => mayBeKept(place) || isTechWord(place.word, tech)

/**
 * A place that needs a ruling, as the list rules it. By its letters it
 * may be the command, the name in small letters or a spelling that outlives the name, so each is ruled once, by
 * hand: `ruled` gives, for a file, what is ruled of the letters beside the word (`text`), or of the line's whole
 * text, as the first rows were laid. `by` is the row's text that rules the place; one that no row rules has no
 * `ruling`.
 */
function ruledPlace(place, text, ruled, tech) {
  const rows = ruled.get(place.path)
  const known = { ...place, text: besideWord(text, place.index, place.word.length) }
  const by = rows?.has(known.text) ? known.text : lineAround(text, place.index)
  const ruling = rows?.get(by)
  if (ruling === RULED_THE_COMMAND || ruling === RULED_EITHER) return { ...known, shape: 'the command', form: 'bare', by, ruling }
  if (ruling === RULED_THE_NAME) return { ...known, shape: 'the display name', form: 'in small letters', by, ruling }
  if (ruling?.startsWith(RULED_KEPT) && mayBeRuledKept(place, tech)) return { ...known, shape: 'a kept shape', form: ruling.slice(RULED_KEPT.length), by, ruling }
  return known
}

/**
 * Whether a place of an earlier name that was its own command is today's command: today's name has that command,
 * and the place's shape, or its row, says that it is the command. The word between two marks that no row rules,
 * and a row that says that nothing tells, stay the earlier name's: they may be the name, so the command that
 * changes the name leaves them and lists them.
 */
const isTodaysCommand = (place, [today]) => Boolean(place.earlier) && place.oneWord && place.word === today.command && place.shape === 'the command' && (place.form !== 'bare' || place.ruling === RULED_THE_COMMAND)

/**
 * A found word as the name that stands there, with where it begins. The seeker finds a name of several words in
 * any capitals. So where a name lost its last or its first word, the shorter name with that word beside it as an
 * ordinary word of the sentence is found as the longer name, in a spelling that no name has. Such a word is read
 * as its longest beginning, or else its longest end, that is a display name as it is declared; or else, for a
 * name that lost both at once, as its longest part between two of its gaps that is one.
 * Before that, a line to type is the command's: where such a word begins with a command of the names, letter for
 * letter, and `typed` says that the command stands there in a shape of a line to type, with what is typed with it
 * where the found word's next word begins, the place is that command alone. So the command and its word may
 * spell a name of several words in small letters, and stay a line to type.
 */
function nameWithin({ 0: word, index }, { displays, commands }, typed) {
  const gaps = displays.has(asDeclared(word)) ? [] : [...word.matchAll(WORDS_APART)]
  const first = gaps.length === 0 ? undefined : word.slice(0, gaps[0].index)
  if (commands.has(first) && typed(first, index, index + gaps[0].index + gaps[0][0].length)) return { word: first, index }
  const begin = gaps.map((gap) => word.slice(0, gap.index)).findLast((part) => displays.has(asDeclared(part)))
  if (begin !== undefined) return { word: begin, index }
  const end = gaps.map((gap) => word.slice(gap.index + gap[0].length)).find((part) => displays.has(asDeclared(part)))
  if (end !== undefined) return { word: end, index: index + word.length - end.length }
  const inner = gaps
    .flatMap((from, nth) => gaps.slice(nth + 1).map((to) => ({ word: word.slice(from.index + from[0].length, to.index), index: index + from.index + from[0].length })))
    .filter((part) => displays.has(asDeclared(part.word)))
    .sort((one, other) => other.word.length - one.word.length)[0]
  return inner ?? { word, index }
}

/** The places of a file's text, the line where the reader of comments lost its place in it (`lostAt`, where it did), and where its code puts the name together from two halves. */
function placesAndEnd(path, text, words, ruled, names, tech) {
  const { whole, cut, displays, commands } = seekersOf(names, tech)
  const [source, page, test] = [SOURCE.test(path), path.endsWith('.md'), isTest(path)]
  /**
   * Whether a command stands at an index in a shape of a line to type, with what is typed with it at `behind`,
   * where the next word of a found name begins: the gap that was found between the two is read as a space, as
   * it is between the words of a name.
   */
  const typed = (command, index, behind) => {
    const place = { word: command, before: text.slice(Math.max(0, index - AROUND), index), after: ` ${text.slice(behind, behind + AROUND)}`, source, page }
    return typedAfter(place.after, words) && COMMAND_SHAPES.some((shape) => shape.is(place, words))
  }
  const found = [...text.matchAll(whole)].map((match) => nameWithin(match, { displays, commands }, typed))
  const running = runs(path)
  const halved = running && text.search(cut) !== -1
  if (found.length === 0 && !halved) return { places: [], halves: [] }
  const { comments, openAt } = running ? commentsOf(text, { elements: /\.[jt]sx$/.test(path) }) : { comments: [] }
  const halves = halved ? linesOf(text, halvesIn(text, comments, cut)).map((line) => ({ path, line })) : []
  const lines = linesOf(text, found.map(({ index }) => index))
  const ownRow = ALLOWED.find((row) => row.files?.test(path))
  const leftRow = ALLOWED.find((row) => row.left?.test(path))
  const held = MANIFESTS.includes(path) ? heldByKeys(text) : undefined
  // Where the anchors of a page's links stand, each as [start, end).
  const anchors = page ? linksOf(text).map(({ index: from, anchor }) => [from, from + anchor.length]) : []
  let next = 0 // The first comment that ends after the place in hand: the places and the comments both rise.
  const places = found.map(({ word, index }, nth) => {
    while (next < comments.length && comments[next][1] <= index) next += 1
    const inComment = next < comments.length && comments[next][0] <= index
    const inLink = anchors.some(([from, to]) => index >= from && index < to)
    const around = { word, before: text.slice(Math.max(0, index - AROUND), index), after: text.slice(index + word.length, index + word.length + AROUND), source, page, inLink }
    const place = { path, line: lines[nth], index, word, ...kindOf(path, inComment), ...shapeOf(around, words, names, tech) }
    if (ownRow) return { ...place, kind: 'the allowed list', of: ownRow.row }
    if (leftRow && place.left) return { ...place, kind: 'the allowed list', of: leftRow.row }
    const excusedAs = ({ row, spelling }) => ({ ...place, kind: 'the allowed list', of: row, spelling })
    // A row that is read before the kept shapes excuses its place whatever shape and kind the place has.
    const reached = excusedBy(around, test, true, tech)
    if (reached) return excusedAs(reached)
    // A row rules a place that needs a ruling, and any place of a name that is its own command: there it is read before the shape.
    const asRuled = () => {
      if (held?.has(index)) return { ...place, held: true }
      if (!(needsARuling(place) || place.oneWord)) return place
      const known = ruledPlace(place, text, ruled, tech)
      return known.ruling || needsARuling(place) ? known : place
    }
    if (place.shape === 'a kept shape') return asRuled()
    // The stack of an example is read before the allowed list: in a test a made-up prefix would take it, and the test would keep the old word.
    const excused = place.form === IN_THE_STACK ? undefined : excusedBy(around, test, false, tech)
    if (excused) return excusedAs(excused)
    const settled = asRuled()
    return isTodaysCommand(settled, names) ? { ...settled, earlier: false } : settled
  })
  return { places, halves, ...(openAt === undefined ? {} : { lostAt: linesOf(text, [openAt])[0] }) }
}

/**
 * Every place of a file's text where the name, the command, the kept word or a technical word stands, in any
 * capitals, in the order it is read: its line, its kind and its shape. `words` are the command line's own
 * command words, `ruled` what scripts/name-bare-words.tsv rules of the lines of each file, `names` the names
 * that are sought: today's first, then each earlier one; and `tech` the technical words (the declaration's,
 * where none are given).
 */
export const placesOf = (path, text, words = [], ruled = new Map(), names = DECLARED, tech = TECH) => placesAndEnd(path, text, words, ruled, names, tech).places

/** The lines of a file's text where running code puts one of the `names` together from two halves (the declaration's, where none are given). */
export const putTogetherIn = (path, text, names = DECLARED) => placesAndEnd(path, text, [], new Map(), names, TECH).halves.map(({ line }) => line)

/**
 * The command line's own command words, read from the text of the files that declare them (plain Node reads no
 * TypeScript): the `name` of each command of cli/commands. None, where a folder holds no command line.
 */
export function commandWords(folder = ROOT) {
  const commands = join(folder, 'cli', 'commands')
  let files = []
  try {
    files = readdirSync(commands).filter((file) => file.endsWith('.ts') && !isTest(file))
  } catch {
    // A folder without a command line has no command words.
  }
  return files
    .flatMap((file) => {
      const text = readFileSync(join(commands, file), 'utf8')
      const constant = /^const NAME = '([^']+)'/m.exec(text)?.[1]
      return [...text.matchAll(/^ {2}name: (?:'([^']+)'|NAME),\n {2}group: /gm)].map(([, word]) => word ?? constant)
    })
    .sort()
}

// The list beside the guard: what the small word is, place by place, where it stands by itself and where it
// stands after a dot in running code. Running code that types the name or the command has no list: it fails.

/** For every place that needs a ruling: `file<TAB>which it is<TAB>the letters beside the word` (or the line's whole text). */
export const BARE_WORDS = 'scripts/name-bare-words.tsv'

/** The rows of a list's text: one a line, three cells between tabs; the last cell keeps its own tabs. */
const rowsOf = (text) =>
  (text ?? '')
    .split('\n')
    .filter((line) => line !== '')
    .map((line) => {
      const [file, second, ...rest] = line.split('\t')
      return [file, second, rest.join('\t')]
    })

/** The list as it is kept: `read` gives a file's text by its path, or null where it is not there. */
export function listsOf(read) {
  const bare = new Map()
  for (const [file, which, text] of rowsOf(read(BARE_WORDS))) bare.set(file, (bare.get(file) ?? new Map()).set(text, which))
  return { bare }
}

/** The line of the first NUL of a file, or nothing where it holds none or is not there: what makes a file no text. */
function lineOfNul(folder, path) {
  try {
    const bytes = readFileSync(join(folder, path))
    const at = bytes.indexOf(0)
    return at === -1 ? undefined : linesOf(bytes.toString('latin1'), [at])[0]
  } catch {
    return undefined
  }
}

/**
 * Reads every tracked text file of a checkout (this one, where no folder is named) but those that are history
 * and a person's own diagrams, and names every place of the name in them. `unread` are the files of
 * running code that the reader of comments could not read to their end, each with the line where it lost its
 * place; `notText` the files with a source's ending that are there and are no text, each with the line of its
 * first NUL; `halves` where running code puts the name together from two halves, `lists` the checkout's list of
 * bare words, and `links` what the pages' links to headings find. A folder that is no git checkout is not
 * walked. `tech` are the technical words that the places are held to (the declaration's, where none are given).
 */
export function walkNames(folder = ROOT, tech = TECH) {
  const tracked = trackedFiles(folder)
  if (!tracked) return { skipped: 'This folder is not a git checkout, so there are no tracked files to read.' }
  const words = commandWords(folder)
  const lists = listsOf(readIn(folder))
  const walked = { tracked, notPublished: tracked.filter(isHistory), read: [], bytes: 0, places: [], unread: [], notText: [], halves: [], lists, links: { sum: 0, broken: [] } }
  const pages = new Map()
  for (const path of tracked) {
    const bytes = isNotRead(path) ? null : textBytes(folder, path)
    if (!bytes) {
      const line = SOURCE.test(path) ? lineOfNul(folder, path) : undefined
      if (line !== undefined) walked.notText.push({ path, line })
      continue
    }
    walked.read.push(path)
    walked.bytes += bytes.length
    const text = bytes.toString('utf8')
    const { places, lostAt, halves } = placesAndEnd(path, text, words, lists.bare, DECLARED, tech)
    if (path.endsWith('.md')) pages.set(path, text)
    for (const place of places) walked.places.push(place)
    for (const half of halves) walked.halves.push(half)
    if (lostAt !== undefined) walked.unread.push({ path, line: lostAt })
  }
  walked.links = linksToHeadings(pages)
  return walked
}

/** Whether a place is the display name or the command typed in running code, outside a kept shape. */
const typedInRunningCode = ({ kind, shape }) => kind === 'code that runs' && (shape === 'the display name' || shape === 'the command')

/** The rows of the list that rule a place, each as `file<TAB>the row's text`. */
const ruledLines = (places) => new Set(places.filter((place) => place.ruling).map((place) => `${place.path}\t${place.by}`))

/**
 * Whether the command that changes the name turns a place: an earlier name in a copy, in a shape that says
 * which word it is. The small word by itself is turned where a row rules it the command (in a page, in a
 * comment, in a file that is neither), and where its letters are not the kept word's: there alone it cannot be
 * a spelling that stays. The words that a manifest holds by their keys are turned by no place: the command
 * writes them by those keys.
 * Where the earlier name was its own command, its word between two marks may be the name: it is turned where a
 * row rules it one of the two, and left where none does or where its row says that nothing tells.
 * This is the rule of the name: `spellingTurns` is the rule of the technical word.
 */
export const writerTurns = (place) => Boolean(place.earlier) && place.kind === 'a copy' && !place.held && place.shape !== 'a kept shape' && (place.form !== 'bare' || place.ruling === RULED_THE_COMMAND || (place.ruling !== RULED_EITHER && place.word !== KEPT_WORD && !place.oneWord))

/** Whether the command that changes the name turns a place of a shape that follows the technical word: an earlier spelling in a copy, outside the allowed list. */
export const spellingTurns = (place) => Boolean(place.tech && place.left) && place.kind === 'a copy' && !place.held

/** Whether a hand turns a place once the technical word has changed: a line that a row of `byHand` lets name a file by its letters, and that spells an earlier word. */
export const handTurns = (place) => Boolean(place.left) && place.kind === 'the allowed list' && ALLOWED.some(({ row, byHand }) => byHand && row === place.of)

/** What a file's own name is read as: the text of a copy that is no page, no source and no test, under a path that no row of the allowed list names. */
const A_FILES_NAME = 'the name of a file'

/** The files among these paths whose own names spell a form that follows the technical word with an earlier word, each with the form of its first such place and those places. A file that is history and a person's own diagram are not read. */
export function namesLeft(paths, names = DECLARED, tech = TECH) {
  return paths.flatMap((path) => {
    if (isNotRead(path)) return []
    const places = placesOf(A_FILES_NAME, path, [], new Map(), names, tech).filter(spellingTurns)
    return places.length === 0 ? [] : [{ path, form: places[0].form, places }]
  })
}

/** What a change of the technical word left to a hand in a walk, one line each: the tracked files that are named with an earlier word, then the lines that name such a file by its letters. */
export function byHandFailures({ tracked, places }, tech = TECH) {
  return [
    ...namesLeft(tracked, DECLARED, tech).map(({ path, form }) => `${path}  a file named with an earlier spelling of ${form}: rename it (\`npm run name\` lists the line to type)`),
    ...places.filter(handTurns).map(({ path, line, form }) => `${path}:${line}  an earlier spelling of ${form} in a line that names a file by its letters: change the word in this line when you rename the file`),
  ]
}

/** What the declaration gives in place of letters. */
const TAKE_IT = `take it from ${DECLARATION[0]}`

/**
 * What a walk found that may not stand, one line each (`failures`), and what it only says (`said`): a row of
 * the list that rules no line any more, and the bare words that the tests keep of an earlier name. A file of source
 * that was not read as what it is fails first: nothing holds what it says.
 */
export function nameFailures({ places, halves, lists, unread = [], notText = [] }) {
  const failures = [
    ...notText.map(({ path, line }) => `${path}:${line}  a NUL in a file of source: such a file is no text and was not read, so nothing holds what it says of the name: take the NUL out`),
    ...unread.map(({ path, line }) => `${path}:${line}  what opens here (a template, a comment or an element) is not closed where the file ends, so this file's comments are not told from its code: close it, or write the line so that the guard's reader of comments reads it`),
  ]
  let leftBare = 0
  for (const place of places) {
    const at = `${place.path}:${place.line}`
    // The allowed list stands as it is, the declaration holds the earlier names themselves, and the copies' own check holds what a manifest says by its keys.
    if (place.kind === 'the allowed list' || place.kind === 'the declaration' || place.held) continue
    if (place.tech) {
      // A form that follows the technical word: code takes it from the declaration, and a copy holds the word that is written. Nothing else is asked of it.
      if (place.kind === 'code that runs') failures.push(`${at}  ${place.form} typed in running code, and no list allows it: ${TAKE_IT} (\`TECH.${place.tech}\`)`)
      else if (place.left) failures.push(`${at}  an earlier spelling of ${place.form}: \`npm run name\` turns it`)
      else if (place.ahead) failures.push(`${at}  ${place.form} spelled with today's word, which ${DECLARATION[0]} does not write that form with yet (\`notYet\` of \`TECH\` names it): a copy holds the word that is written`)
      continue
    }
    if (place.earlier && place.shape !== 'a kept shape') {
      // The small word that no row rules is said below, once, with both of its ways out.
      if (place.kind === 'code that runs') failures.push(...(place.text === undefined || place.ruling ? [`${at}  an earlier name of the product in running code: ${TAKE_IT}`] : []))
      else if (writerTurns(place)) failures.push(`${at}  an earlier name of the product: \`npm run name\` turns what is left of it${place.oneWord && place.shape === 'the display name' && !place.ruling ? `, into the name: where the command is meant here, write it as a line to type has it, or lay its row ("${RULED_THE_COMMAND}") in ${BARE_WORDS} first` : ''}`)
      else if (place.text === undefined) leftBare += 1
    }
    if (place.shape === 'no shape') failures.push(`${at}  the name stands here in no shape that the guard knows: in running code ${TAKE_IT}; in a page or a test write it as a sentence or a line to type has it`)
    else if (place.text !== undefined && !place.ruling && place.kind === 'code that runs') failures.push(`${at}  the small word ${place.form === A_PROPERTY ? 'after a dot' : 'by itself'} in running code: ${mayBeKept(place) ? `where it is the command, ${TAKE_IT}; where it outlives the name, lay this row in ${BARE_WORDS} with its family in the place of the dots: ${place.path}\t${RULED_KEPT}…\t${place.text}` : `${TAKE_IT}: it is the command, and no spelling that outlives the name`}`)
    else if (place.text !== undefined && !place.ruling && place.oneWord) failures.push(`${at}  the small word by itself in ${place.of}: lay this row in ${BARE_WORDS} with "${RULED_THE_COMMAND}" or "${RULED_THE_NAME}" in the place of the dots (${place.earlier ? 'an earlier name was' : 'the name is'} its own command, and between two marks nothing tells which of the two stands here): ${place.path}\t…\t${place.text}`)
    else if (place.text !== undefined && !place.ruling) failures.push(`${at}  the small word by itself in ${place.of}: lay this row in ${BARE_WORDS} with "${RULED_THE_COMMAND}"${mayBeKept(place) ? `, or "${RULED_KEPT}" and its family,` : ''} in the place of the dots: ${place.path}\t…\t${place.text}`)
    // An earlier name in running code is said above, once.
    else if (typedInRunningCode(place) && !place.earlier) failures.push(`${at}  ${place.shape} typed in running code, and no list allows it: ${TAKE_IT} (\`NAME\`)`)
  }
  for (const { path, line } of halves) failures.push(`${path}:${line}  the name's two halves side by side: a word that code puts together is the word typed, so ${TAKE_IT}`)
  const ruling = ruledLines(places)
  let idle = 0
  for (const [file, rows] of lists.bare) {
    for (const [text, which] of rows) {
      if (!ruling.has(`${file}\t${text}`)) idle += 1
      if (which.startsWith(RULED_KEPT) && !FAMILIES.includes(which.slice(RULED_KEPT.length))) failures.push(`${BARE_WORDS}  the row of ${file} for "${text}": "${which}" names no family that the guard knows: after "${RULED_KEPT}" write one of: ${FAMILIES.join('; ')}`)
    }
  }
  const said = idle === 0 ? [] : [`${count(idle)} ${idle === 1 ? 'row' : 'rows'} of ${BARE_WORDS} ${idle === 1 ? 'rules' : 'rule'} no line any more: write the list anew with \`node scripts/name-guard.mjs --recount\`.`]
  if (leftBare > 0) said.push(`${count(leftBare)} ${leftBare === 1 ? 'place' : 'places'} of tests ${leftBare === 1 ? 'holds' : 'hold'} the small word of an earlier name by itself. By its letters it may be the old command or a spelling that stays, so they are left: read them once.`)
  return { failures, said }
}

/** The rows of files and the spellings of the allowed list that excuse no place of a whole walk, one line each: the list only holds what is there. */
export function idleAllowed(places) {
  const excusing = new Set(places.filter((place) => place.kind === 'the allowed list').map((place) => `${place.of}\n${place.spelling ?? ''}`))
  return ALLOWED.flatMap(({ row, spellings }) => (spellings ? spellings.map((spelling) => spelling.said) : ['']).filter((said) => !excusing.has(`${row}\n${said}`)).map((said) => `scripts/name-guard.mjs  the allowed list's row "${row}"${said ? `, its spelling ${said}` : ''}: it excuses nothing: take it out`))
}

/**
 * The list's text as the tree stands, by its path: a row for each place that a row rules, by the letters beside
 * its word; sorted, a row a line. A place that no row rules gets none: what a new place is, a person says.
 */
export function recounted({ places }) {
  const rows = [...new Set(places.filter((place) => place.ruling).map((place) => `${place.path}\t${place.ruling}\t${place.text}`))].sort()
  return { [BARE_WORDS]: rows.map((row) => `${row}\n`).join('') }
}

// The copies that no build writes: held to the declaration.

/** The line of a text that a pattern first finds (the `nth` time, counted from 0), or 1 where it finds nothing. */
function lineOf(text, pattern, nth = 0) {
  const found = [...text.matchAll(pattern)][nth]
  return found ? linesOf(text, [found.index])[0] : 1
}

/**
 * The failures of a manifest of npm, held to some names, today's first: its `name`s are the command, and its
 * `bin` holds the command first and after it none but the commands of the earlier names: an old command keeps
 * working until a person takes its key out.
 */
function manifestFailures(path, text, [{ command }, ...earlier], named) {
  const { names, bin } = named(JSON.parse(text))
  const failures = names.flatMap((name, nth) => (name === command ? [] : [`${path}:${lineOf(text, /^\s*"name"\s*:/gm, nth)}  the package's name: write "${command}", the command of ${DECLARATION[0]}`]))
  const [first, ...others] = Object.keys(bin ?? {})
  const old = earlier.map((name) => name.command)
  if (first !== command || others.some((key) => !old.includes(key)))
    failures.push(`${path}:${lineOf(text, /^\s*"bin"\s*:/gm)}  the keys of "bin": write "${command}", the command of ${DECLARATION[0]}, first, and after it ${old.length === 0 ? 'no other' : `none but ${old.map((key) => `"${key}"`).join(', ')}: the command of an earlier name, which keeps working`}`)
  return failures
}

/** Where the declaration's first file holds words in letters: today's three words, the list of the names that the product had, the technical words, and the name of the package at npm. */
const DECLARED_IN = [/\bNAME = nameForms\(\{[^}]*\}\)/, /\bEARLIER = Object\.freeze\(\[[^\]]*\]\)/, /\bTECH = techForms\(\{[^}]*\}\)/, /\bNPM_PACKAGE = '[^'\n]*'/]

/**
 * The failures of a file that declares the name: it spells the name in letters nowhere but where the name is
 * declared, in a comment neither. The command that changes the name turns nothing in these files, so a
 * sentence here would keep the old name: it takes the name from `NAME`. `names` are the names that are sought
 * (the declaration's, where none are given): that command asks for the names as a change would leave them.
 */
export function besideTheDeclaration(path, text, names = DECLARED) {
  const declared = (path === DECLARATION[0] ? DECLARED_IN : []).map((shape) => shape.exec(text)).filter(Boolean)
  return placesOf(path, text, [], new Map(), names)
    .filter(({ shape, index }) => shape !== 'a kept shape' && !declared.some((found) => index >= found.index && index < found.index + found[0].length))
    .map(({ line }) => `${path}:${line}  the name in letters beside its declaration: ${DECLARATION.join(' and ')} spell it in \`NAME\` and in \`EARLIER\` alone; a sentence takes it from \`NAME\`, and a comment says "the product's name"`)
}

/** The skill's first page: its folder has the name that the declaration writes the skill with. */
const SKILL_PAGE = `skills/${TECH.skill.written}/SKILL.md`

/** The workflow that publishes the app to npm: its line `PACKAGE:` names the package. */
const RELEASE_WORKFLOW = '.github/workflows/release.yml'

/** Each copy that is held, with what it must say: a failure names the file, the line and what to write. */
const HELD = [
  { path: 'package.json', failures: (text, names) => manifestFailures('package.json', text, names, ({ name, bin }) => ({ names: [name], bin })) },
  { path: 'package-lock.json', failures: (text, names) => manifestFailures('package-lock.json', text, names, ({ name, packages }) => ({ names: [name, packages?.['']?.name], bin: packages?.['']?.bin })) },
  {
    path: 'index.html',
    failures: (text) => [
      ...(/<title>([^<]*)<\/title>/.exec(text)?.[1] === NAME.display ? [] : [`index.html:${lineOf(text, /<title>/g)}  the title: write ${NAME.display}, the name of ${DECLARATION[0]}`]),
      ...(/<meta name="description" content="([^"]*)"/.exec(text)?.[1].startsWith(NAME.display) ? [] : [`index.html:${lineOf(text, /<meta name="description"/g)}  the description: begin it with ${NAME.display}, the name of ${DECLARATION[0]}`]),
    ],
  },
  {
    path: SKILL_PAGE,
    failures: (text) =>
      /^name:[ \t]*(.*)$/m.exec(/^---\n([\s\S]*?)\n---/.exec(text)?.[1] ?? '')?.[1].trim() === TECH.skill.written ? [] : [`${SKILL_PAGE}:${lineOf(text, /^name:/gm)}  the skill's name: write ${TECH.skill.written}, as ${DECLARATION[0]} writes it (\`TECH.skill\`): agents know the skill by it, and its folder has that name`],
  },
  {
    path: DECLARATION[0],
    failures: (text) => [...text.matchAll(/^\s*import\b|\bimport\s*\(|\brequire\s*\(|^\s*export\b[^\n]*\bfrom\s*['"]/gm)].map(({ index }) => `${DECLARATION[0]}:${linesOf(text, [index])[0]}  an import: the declaration imports nothing, so that every side can load it as it stands`),
  },
  ...DECLARATION.map((path) => ({ path, failures: (text) => besideTheDeclaration(path, text) })),
  {
    path: RELEASE_WORKFLOW,
    failures: (text) =>
      /^[ \t]*PACKAGE:[ \t]*(['"]?)([^'"\s#]*)\1[ \t]*(?:#.*)?$/m.exec(text)?.[2] === NPM_PACKAGE
        ? []
        : [`${RELEASE_WORKFLOW}:${lineOf(text, /^[ \t]*PACKAGE:/gm)}  the package's name at npm: write PACKAGE: '${NPM_PACKAGE}', the \`NPM_PACKAGE\` of ${DECLARATION[0]}: the workflow publishes under the name that the app says, so the two are turned together`],
  },
  {
    path: 'README.md',
    failures: (text) =>
      [...text.matchAll(/\bnpm (?:install|i)\b[^\n`]*?(@[\w.-]+\/[\w.-]+)/g)]
        .filter(({ 1: scoped }) => scoped !== NPM_PACKAGE)
        .map(({ index }) => `README.md:${linesOf(text, [index])[0]}  the package after npm install: write ${NPM_PACKAGE}, the \`NPM_PACKAGE\` of ${DECLARATION[0]}`),
  },
]

/**
 * What the copies that no build writes say otherwise than the declaration, one line each: package.json,
 * package-lock.json, index.html, the skill's first page; each import of the declaration itself, and each place
 * where its files spell the name beside it; the package that the release workflow publishes and the scoped package
 * that the README installs, where either is another than `NPM_PACKAGE`. `read` gives a file's text by its path, or null where it is not there;
 * `names` are the names that the two manifests are held to, today's first (the declaration's, where none are given).
 */
export function copyFailures(read, names = DECLARED) {
  return HELD.flatMap(({ path, failures }) => {
    const text = read(path)
    if (text === null) return [`${path}:1  the file is not there: the guard holds what it says of the name`]
    try {
      return failures(text, names)
    } catch (error) {
      // A text that is no JSON is named at the line where its reader stopped.
      return [`${path}:${/\(line (\d+) column \d+\)/.exec(error.message)?.[1] ?? 1}  the file cannot be read as what it is: the guard holds what it says of the name`]
    }
  })
}

/** A file of a folder as text, or null where it is not there. */
const readIn = (folder) => (path) => {
  try {
    return readFileSync(join(folder, path), 'utf8')
  } catch {
    return null
  }
}

// The links of the pages to their headings.

/** A heading's anchor as GitHub makes it: the heading's words in small letters, without their marks, a dash for each space. */
const anchorOf = (heading) =>
  heading
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[`*]/g, '')
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\p{M}\p{Pc} -]/gu, '')
    .replace(/ /g, '-')

/** The anchors of a page's headings, in the order of the headings: a second heading of the same words ends `-1`, a third `-2`. A line of a fenced block is no heading. */
export function anchorsOf(text) {
  const seen = new Map()
  const anchors = []
  let fence = ''
  for (const line of text.split('\n')) {
    const mark = /^ {0,3}(`{3,}|~{3,})/.exec(line)?.[1][0] ?? ''
    if (mark !== '' && (fence === '' || fence === mark)) fence = fence === '' ? mark : ''
    const heading = fence === '' && mark === '' ? /^ {0,3}#{1,6}[ \t]+(.*?)(?:[ \t]+#+)?[ \t]*$/.exec(line)?.[1] : undefined
    if (heading === undefined) continue
    const anchor = anchorOf(heading)
    const before = seen.get(anchor) ?? 0
    seen.set(anchor, before + 1)
    anchors.push(before === 0 ? anchor : `${anchor}-${before}`)
  }
  return anchors
}

/** The links of a page that name a heading, `[words](page#anchor)` or `[words](#anchor)`: where the anchor begins, the page as the link writes it (nothing for the link's own page) and the anchor. */
export const linksOf = (text) => [...text.matchAll(/\]\(([^)\s#]*)#([^)\s]+)\)/g)].map(({ 1: page, 2: anchor, index }) => ({ index: index + 2 + page.length + 1, page, anchor }))

/** The page that a link of a page names, by its path from the root; the link's own page where it names none. Nothing for an address of another site. */
export const pageOfLink = (from, page) => (page === '' ? from : /^[a-z][a-z0-9+.-]*:/i.test(page) ? undefined : posix.normalize(posix.join(posix.dirname(from), page)))

/** How many links of the pages name a heading of one of the pages (`sum`), and those that find none, one line each (`broken`). `pages` are the pages' texts by their paths. */
export function linksToHeadings(pages) {
  const anchors = new Map()
  const found = { sum: 0, broken: [] }
  for (const [path, text] of pages) {
    const links = linksOf(text)
    const lines = linesOf(text, links.map(({ index }) => index))
    links.forEach(({ page, anchor }, nth) => {
      const named = pageOfLink(path, page)
      if (named === undefined || !pages.has(named)) return
      if (!anchors.has(named)) anchors.set(named, new Set(anchorsOf(pages.get(named))))
      found.sum += 1
      if (!anchors.get(named).has(anchor)) found.broken.push(`${path}:${lines[nth]}  the link to ${page}#${anchor}: ${named} has no heading with this anchor`)
    })
  }
  return found
}

// What a run says.

const count = (number) => number.toLocaleString('en-US')

/** How many of the places have each value of a key, most first: `[value, how many]`. */
function tally(places, key) {
  const sums = new Map()
  for (const place of places) if (place[key]) sums.set(place[key], (sums.get(place[key]) ?? 0) + 1)
  return [...sums].sort(([, one], [, other]) => other - one)
}

/** One line of totals: each of the `names` with its places, and in brackets what they are made of. */
function totalLine(places, key, part, names) {
  return names
    .map((name) => {
      const here = places.filter((place) => place[key] === name)
      const parts = tally(here, part).map(([value, sum]) => `${value} ${count(sum)}`)
      return `${name} ${count(here.length)}${parts.length === 0 ? '' : ` (${parts.join(', ')})`}`
    })
    .join('; ')
}

/** One line for a place: where it is, its kind and its shape. */
export const placeLine = ({ path, line, kind, of, shape, form }) => `${path}:${line}  ${kind}${of ? `, ${of}` : ''}  ${shape}${form ? `, ${form}` : ''}`

/** The last lines of a report: the totals by kind and by shape. */
export function totals({ places, links }) {
  return [
    `  By kind:  ${totalLine(places, 'kind', 'of', ['the declaration', 'code that runs', 'a copy', 'the allowed list'])}.`,
    `  By shape, the allowed list apart: ${totalLine(places.filter((place) => place.kind !== 'the allowed list'), 'shape', 'form', ['the display name', 'the command', "a heading's anchor", 'a kept shape'])}.`,
    ...(links ? [`  The pages hold ${count(links.sum)} ${links.sum === 1 ? 'link' : 'links'} to a heading of a page, and each finds its heading.`] : []),
  ]
}

/** The three words of the name, each of which `--get` prints. */
const WORDS = ['display', 'article', 'command']

/** Says what does not hold on the error stream, under one line that counts it. */
function fails(lines, what) {
  console.error(`name-guard: ${count(lines.length)} ${lines.length === 1 ? 'place' : 'places'} ${what}`)
  for (const line of lines) console.error(`  ${line}`)
  return 1
}

function main([mode, word]) {
  if (mode === '--get') {
    if (!WORDS.includes(word)) throw new Error(`\`--get\` takes one of ${WORDS.join(', ')}.`)
    console.log(NAME[word])
    return 0
  }
  if (mode !== undefined && mode !== '--places' && mode !== '--recount') throw new Error('It takes `--places`, `--recount`, `--get display|article|command`, or nothing.')
  const walked = walkNames()
  if ('skipped' in walked) {
    console.log(`name-guard: skipped. ${walked.skipped}`)
    return 0
  }
  if (mode === '--recount') {
    const lists = recounted(walked)
    for (const [path, text] of Object.entries(lists)) writeFileSync(join(ROOT, path), text)
    console.log(`name-guard: wrote the rows that rule a place: ${Object.entries(lists).map(([path, text]) => `${path} (${count(text.split('\n').length - 1)} rows)`).join(', ')}. A place that no row rules got none: a person lays its row.`)
    return 0
  }
  const copies = copyFailures(readIn(ROOT))
  if (copies.length > 0) return fails(copies, `say something else than the declaration of the name, ${DECLARATION[0]}. No build writes these files, so they are held to it.`)
  if (mode === '--places') for (const place of walked.places) console.log(placeLine(place))
  const { failures: places, said } = nameFailures(walked)
  const failures = [...byHandFailures(walked), ...places, ...idleAllowed(walked.places), ...walked.links.broken]
  if (failures.length > 0) return fails(failures, `do not hold to the declaration of the name, ${DECLARATION[0]}.`)
  const files = new Set(walked.places.map((place) => place.path)).size
  console.log(`name-guard: the name is declared in ${DECLARATION[0]}, and every place where it stands holds to it. It stands in ${count(walked.places.length)} places of ${count(files)} files. ${whatWasRead(walked)}`)
  for (const line of [...totals(walked), ...said.map((line) => `  ${line}`)]) console.log(line)
  return 0
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    process.exitCode = main(process.argv.slice(2))
  } catch (error) {
    console.error(`name-guard: ${error.message}`)
    process.exitCode = 1
  }
}
