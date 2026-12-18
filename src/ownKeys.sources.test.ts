import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { sourcesOf } from './testing/imports'

/*
 * A table of the code is asked for a name by its own keys. Held by the sources: `name in TABLE` is also true
 * for every name that any object has (constructor, toString), so a name that a file or a caller brings would
 * be taken for a row of the table. The way of the code is `Object.hasOwn(TABLE, name)`.
 *
 * What is seen: `key in TABLE` and `Reflect.has(TABLE, key)` with a table named in capitals (alone, or as
 * the last name after dots), on one line or broken over two, with a key that is not written out. What is not
 * seen: a table named in small letters or handed on under such a name (a record of data is asked the same
 * way), and an index `TABLE[key]` (most are asked with a key of the table's own type).
 */

const ROOT = fileURLToPath(new URL('..', import.meta.url))

/** Every source file of the app, the server, the command and the tools that is no test, with its text. */
const SOURCES: ReadonlyArray<readonly [file: string, text: string]> = ['src', 'server', 'cli', 'mcp']
  .flatMap(sourcesOf)
  .map((file) => [file, readFileSync(resolve(ROOT, file), 'utf8')])

/** A place where a table is asked: the words as they are written there, on which line of which file. */
interface Place {
  file: string
  line: number
  words: string
}

const TABLE = '((?:[\\w$]+\\.)*[A-Z][A-Z0-9_]+)\\b'
/** `key in TABLE`: what stands before the word where it can end a key (prose ends in a comma or a stop), and a name written in capitals after it. */
const ASKS_BY_IN = new RegExp(`(\\S*[\\w$\\])'"\`]!?)\\s+in\\s+${TABLE}`, 'g')
/** `Reflect.has(TABLE, key)` asks as `in` does. */
const ASKS_BY_REFLECT = new RegExp(`\\bReflect\\.has\\(\\s*${TABLE}\\s*,\\s*([^,)]+?)\\s*\\)`, 'g')
/** A loop over the keys of a table asks for none. */
const LOOPS_OVER_KEYS = /\bfor\s*\(\s*(?:const|let|var)\s*$/

/** A comment that begins its line, to its end: the code that follows a closed one on the same line stays. */
const COMMENT_AT_LINE_START = /^[ \t]*(?:\/\*[\s\S]*?\*\/|\/\/.*$)/gm

/** A key that is written out where it is asked: a text between quotes that takes nothing in. */
function isWrittenOut(key: string): boolean {
  return /^(['"]).*\1$/.test(key) || (/^`.*`$/.test(key) && !key.includes('${'))
}

/** Whether a file makes or takes that name, as a constant, out of an object, by an import or as a parameter: prose that says "in AWS" names none. */
function hasName(text: string, name: string): boolean {
  const word = name.replace(/\$/g, '\\$')
  return [`\\b(?:const|let)\\s+${word}\\b`, `\\b(?:const|let)\\s*\\{[^}]*\\b${word}\\b[^}]*\\}\\s*=`, `\\bimport\\s[^'"]*?\\b${word}\\b[^'"]*?\\sfrom\\s`, `[(,]\\s*${word}\\s*[:,)]`].some((made) => new RegExp(made).test(text))
}

/** The places of a file where a table in capitals is asked by `in` or by `Reflect.has` with a key that is not written out there. */
function asksByIn(file: string, written: string): Place[] {
  const text = written.replace(COMMENT_AT_LINE_START, (comment) => comment.replace(/[^\n]/g, ''))
  const lineOf = (index: number): number => text.slice(0, index).split('\n').length
  const known = (table: string): boolean => hasName(text, table.split('.')[0])
  const places: Place[] = []
  for (const found of text.matchAll(ASKS_BY_IN)) {
    const key = found[1].replace(/^[!(]+/, '')
    if (isWrittenOut(key) || LOOPS_OVER_KEYS.test(text.slice(0, found.index)) || !known(found[2])) continue
    places.push({ file, line: lineOf(found.index + found[1].length), words: `${key} in ${found[2]}` })
  }
  for (const found of text.matchAll(ASKS_BY_REFLECT)) {
    if (isWrittenOut(found[2]) || !known(found[1])) continue
    places.push({ file, line: lineOf(found.index), words: `Reflect.has(${found[1]}, ${found[2]})` })
  }
  return places
}

/** A place as a list of them names it: by its file and its words, whatever its line. */
const heldAs = (place: Place): string => `${place.file}: ${place.words}`
/** A place as a failure names it: with its line. */
const named = (place: Place): string => `${place.file}:${place.line}: ${place.words}`

/** The places that stay as they are: how often the file asks so, and why no name from outside comes to it. */
const KEY_IS_THE_CODES_OWN: Readonly<Record<string, { uses: number; why: string }>> = {
  'cli/release/plan.ts: name in ON_DEMAND': { uses: 3, why: 'the names of the packages that the release itself imports' },
  'src/export/pdf.ts: opts.pageSize in PAGE_SIZES': { uses: 1, why: 'the export hands it a4, letter or nothing (src/export/index.ts)' },
  'src/model/drawn.ts: field in WASH_DRAWN': { uses: 1, why: 'a key of SHAPE_DRAWN, a table of the same file' },
  'src/scene/factory/StationBadges.tsx: part.tone in TONE_COLORS': { uses: 1, why: 'a tone that a view of the app gives its badge (Badge.parts)' },
  'src/tutorials/doors.ts: view in FACTORY_VIEW_INFO': { uses: 1, why: 'a word of a lesson that the app ships' },
  'src/ui/kit/Kbd.tsx: piece in ARROWS': { uses: 1, why: 'a piece of a key cap that the registry of commands words' },
  'src/ui/lean/PressedTools.tsx: word in COMMAND_OF': { uses: 1, why: 'one of the words that the bar is built from' },
}

const FOUND: readonly Place[] = SOURCES.flatMap(([file, text]) => asksByIn(file, text))

describe('a table of the code is asked by its own keys, held by the sources', () => {
  const table = 'const KINDS = { path: 1 }\n'
  const asks = (text: string): string[] => asksByIn('a.ts', text).map(named)

  it('finds a key that is not written out, and passes a written key, a loop over the keys and prose', () => {
    expect(asks(`${table}if (!(tag in KINDS)) return`)).toEqual(['a.ts:2: tag in KINDS'])
    expect(asks(`import { KINDS } from './kinds'\nconst known = value.kind in KINDS`)).toEqual(['a.ts:2: value.kind in KINDS'])
    expect(asks(`${table}if ('path' in KINDS) return`)).toEqual([])
    expect(asks(`${table}if (\`path\` in KINDS) return`)).toEqual([])
    expect(asks(`${table}for (const kind in KINDS) list.push(kind)`)).toEqual([])
    expect(asks(`${table}const hint = 'Stands for a thing in AWS'`)).toEqual([])
    expect(asks(`${table}// A new kind gets its row in KINDS`)).toEqual([])
    expect(asks(`${table}/*\n * A new kind gets its row in KINDS\n */\nconst other = 1`)).toEqual([])
    expect(asks(`${table}const said = 'a path, in KINDS'`)).toEqual([])
  })

  it('names the line of the key, also where the table stands on the next line or a comment stands before the code', () => {
    expect(asks(`${table}\n\nconst known =\n  tag in\n  KINDS`)).toEqual(['a.ts:5: tag in KINDS'])
    expect(asks(`${table}/* why */ const known = tag in KINDS`)).toEqual(['a.ts:2: tag in KINDS'])
    expect(asks(`${table}/**\n * Two lines.\n */\nconst known = tag in KINDS`)).toEqual(['a.ts:5: tag in KINDS'])
  })

  it('finds a key that is surely there or laid into a text, a table after a dot, out of an object or handed in, and Reflect.has', () => {
    expect(asks(`${table}const known = tag! in KINDS`)).toEqual(['a.ts:2: tag! in KINDS'])
    expect(asks(`${table}const known = \`\${tag}\` in KINDS`)).toEqual(['a.ts:2: `${tag}` in KINDS'])
    expect(asks(`import { tables } from './tables'\nconst known = tag in tables.KINDS`)).toEqual(['a.ts:2: tag in tables.KINDS'])
    expect(asks(`const { KINDS } = tables\nconst known = tag in KINDS`)).toEqual(['a.ts:2: tag in KINDS'])
    expect(asks(`const known = (KINDS: object, tag: string) => tag in KINDS`)).toEqual(['a.ts:1: tag in KINDS'])
    expect(asks(`${table}const known = Reflect.has(KINDS, tag)`)).toEqual(['a.ts:2: Reflect.has(KINDS, tag)'])
    expect(asks(`${table}const known = Reflect.has(KINDS, 'path')`)).toEqual([])
  })

  it('no file asks a table in capitals by `in` with a name that is not written out: Object.hasOwn(TABLE, name) asks it', () => {
    expect(FOUND.filter((place) => !Object.hasOwn(KEY_IS_THE_CODES_OWN, heldAs(place))).map(named)).toEqual([])
  })

  it('every place that stays is asked as often as it is held: a use more or less names each line', () => {
    const differs = Object.entries(KEY_IS_THE_CODES_OWN).flatMap(([held, { uses }]) => {
      const there = FOUND.filter((place) => heldAs(place) === held)
      return there.length === uses ? [] : [`${held} is held for ${uses} and stands at ${there.length}: ${there.map(named).join(', ')}`]
    })
    expect(differs).toEqual([])
  })
})
