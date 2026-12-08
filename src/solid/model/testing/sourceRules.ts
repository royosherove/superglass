/**
 * THE RULES OF THIS FOLDER'S SOURCES, judged on what `scanSource` tells of one of them. A stranger's file is read
 * here, so: no pattern is ever run over text, no text is made of a file's bytes, nothing can reach the network,
 * another realm or the browser's stores, and nothing is imported from outside the folder. A word is refused in
 * code and in a string alike, since a string can name what code may not.
 */
import { isWordLetter, scanSource } from './scan'

/** Names that run a pattern over text. */
const PATTERN_WORDS = ['RegExp', 'match', 'matchAll', 'replace', 'replaceAll', 'search', 'test', 'exec']
/** Names that reach the network or the browser's stores. */
const ROAD_WORDS = ['fetch', 'XMLHttpRequest', 'WebSocket', 'EventSource', 'importScripts', 'createImageBitmap', 'sendBeacon', 'WebTransport', 'BroadcastChannel', 'indexedDB', 'caches', 'createObjectURL']
/** Names by which code reaches its realm's own names, makes code of a text or makes another realm: each is let be in the one file whose work it is. */
const REALM_WORDS = ['eval', 'Function', 'Worker', 'SharedWorker', 'WebSocketStream', 'FontFace', 'URLPattern', 'navigator', 'Reflect', 'globalThis', 'self', 'window']
/** The names that the worker closes before it listens, as its one file holds them: tests hold that file to this list. */
export const ROADS_CLOSED = ['fetch', 'XMLHttpRequest', 'WebSocket', 'EventSource', 'importScripts', 'WebTransport', 'WebSocketStream', 'caches', 'indexedDB', 'BroadcastChannel', 'Worker', 'FontFace']
/** The endings of a source that a build takes. */
const SOURCE_ENDINGS = ['.ts', '.tsx', '.mts', '.cts', '.js', '.jsx', '.mjs', '.cjs']
/** Names that make text of a file's bytes, or have the engine read a number out of text: a file is walked as bytes. */
const TEXT_WORDS = ['TextDecoder', 'parseFloat', 'parseInt', 'fromCharCode', 'fromCodePoint']
/** Names that do so only where they are called: `Number(text)`, `file.text()`. */
const CALLED_FOR_TEXT = ['Number', 'text']
/** The one argument `split` may take: a string of one character. */
const ONE_LETTER = "('_')"

interface Word {
  word: string
  /** The code that follows the word, its leading blanks gone. */
  then: string
}

function wordsOf(code: string): Word[] {
  const words: Word[] = []
  for (let at = 0; at < code.length; ) {
    if (!isWordLetter(code[at])) {
      at++
      continue
    }
    let end = at
    while (isWordLetter(code[end])) end++
    words.push({ word: code.slice(at, end), then: code.slice(end, end + 40).trimStart() })
    at = end
  }
  return words
}

/** What one file may hold because holding it is its work: words of its code, and strings, each whole. */
export interface LetBe {
  words?: readonly string[]
  texts?: readonly string[]
}

/** Whether a build can carry this file, named from the folder: every source, in its subfolders too, but a test and what is for tests alone. */
export function isCarried(path: string): boolean {
  const parts = path.split('/')
  const name = parts[parts.length - 1]
  return SOURCE_ENDINGS.some((ending) => name.endsWith(ending)) && !name.includes('.test.') && !parts.includes('testing')
}

/** What a word names that this folder's rules forbid, as the end of a sentence; null where it names nothing of the kind. */
function refusedAs(word: string): string | null {
  if (PATTERN_WORDS.includes(word)) return `${word}, which runs a pattern`
  if (REALM_WORDS.includes(word)) return `${word}, by which code reaches its realm or makes another`
  return ROAD_WORDS.includes(word) ? word : null
}

/**
 * What a source does that this folder's rules forbid, one sentence each; nothing where it keeps them. `letBe` is
 * what the one file that is read may hold all the same.
 */
export function faultsOf(source: string, letBe: LetBe = {}): string[] {
  const { code, texts, patterns, imports } = scanSource(source)
  const faults = patterns.map((pattern) => `it holds the pattern ${pattern}`)
  const words = wordsOf(code)
  words.forEach(({ word, then }, at) => {
    const refused = letBe.words?.includes(word) ? null : refusedAs(word)
    if (refused !== null) faults.push(`it names ${refused}`)
    if (word === 'split' && !then.startsWith(ONE_LETTER)) faults.push('it splits by something that is not a string of one character')
    if (!letBe.words?.includes(word) && (TEXT_WORDS.includes(word) || (CALLED_FOR_TEXT.includes(word) && then.startsWith('(')))) faults.push(`it names ${word}, which makes text of bytes or a number of text`)
    if (word === 'import' && then.startsWith('(')) faults.push('it imports while it runs: import(')
    if (word === 'new' && words[at + 1]?.word === 'Image') faults.push('it makes a picture that the browser would go and get: new Image')
  })
  for (const text of texts.filter((text) => !letBe.texts?.includes(text))) {
    for (const { word } of wordsOf(text)) if (refusedAs(word) !== null) faults.push(`a string of it names ${word}`)
    if (text.includes('../')) faults.push('a string of it names a place outside the folder')
  }
  for (const from of imports) {
    if (!from.startsWith('./') || from.includes('..')) faults.push(`it imports ${from}, from outside the folder`)
    else if (from.startsWith('./testing')) faults.push(`it imports ${from}, which is for tests alone`)
  }
  return faults
}
