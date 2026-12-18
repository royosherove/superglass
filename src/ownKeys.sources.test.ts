import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { sourcesOf } from './testing/imports'

/*
 * A table of the code is asked for a name by its own keys. Held by the sources: `name in TABLE` is also true
 * for every name that any object has (constructor, toString), so a name that a file or a caller brings would
 * be taken for a row of the table. The way of the code is `Object.hasOwn(TABLE, name)`.
 */

const ROOT = fileURLToPath(new URL('..', import.meta.url))

/** Every source file of the app, the server, the command and the tools that is no test, with its text. */
const SOURCES: ReadonlyArray<readonly [file: string, text: string]> = ['src', 'server', 'cli', 'mcp']
  .flatMap(sourcesOf)
  .map((file) => [file, readFileSync(resolve(ROOT, file), 'utf8')])

/** `key in TABLE`: what stands before the word where it can end a key (prose ends in a comma or a stop), and a name written in capitals after it. */
const ASKS_BY_IN = /(\S*[\w$\])'"`])[ \t]+in[ \t]+([A-Z][A-Z0-9_]+)\b/g
/** A key that is written out where it is asked: a text between quotes. */
const WRITTEN_OUT = /^(['"`]).*\1$/
/** A loop over the keys of a table asks for none. */
const LOOPS_OVER_KEYS = /\bfor\s*\(\s*(?:const|let|var)\s*$/

/** A line that is a comment whole. */
const COMMENT_LINE = /^\s*(?:\/\*|\*|\/\/).*$/gm

/** Whether a file makes or takes a constant of that name: prose that says "in AWS" names none. */
function hasConstant(text: string, name: string): boolean {
  return new RegExp(`\\b(?:const|let)\\s+${name}\\b`).test(text) || new RegExp(`\\bimport\\s[^'"]*?\\b${name}\\b[^'"]*?\\sfrom\\s`).test(text)
}

/** The places of a file where a table in capitals is asked by `in` with a key that is not written out there. */
function asksByIn(file: string, written: string): string[] {
  const text = written.replace(COMMENT_LINE, '')
  const places: string[] = []
  for (const found of text.matchAll(ASKS_BY_IN)) {
    const key = found[1].replace(/^[!(]+/, '')
    if (WRITTEN_OUT.test(key) || LOOPS_OVER_KEYS.test(text.slice(0, found.index)) || !hasConstant(text, found[2])) continue
    places.push(`${file}: ${key} in ${found[2]}`)
  }
  return places
}

/** The places that stay as they are, each with why no name from outside comes to it. */
const KEY_IS_THE_CODES_OWN: Readonly<Record<string, string>> = {
  'cli/release/plan.ts: name in ON_DEMAND': 'the names of the packages that the release itself imports',
  'src/export/pdf.ts: opts.pageSize in PAGE_SIZES': 'the export hands it a4, letter or nothing (src/export/index.ts)',
  'src/model/drawn.ts: field in WASH_DRAWN': 'a key of SHAPE_DRAWN, a table of the same file',
  'src/scene/factory/StationBadges.tsx: part.tone in TONE_COLORS': 'a tone that a view of the app gives its badge (Badge.parts)',
  'src/tutorials/doors.ts: view in FACTORY_VIEW_INFO': 'a word of a lesson that the app ships',
  'src/ui/kit/Kbd.tsx: piece in ARROWS': 'a piece of a key cap that the registry of commands words',
  'src/ui/lean/PressedTools.tsx: word in COMMAND_OF': 'one of the words that the bar is built from',
}

const FOUND = [...new Set(SOURCES.flatMap(([file, text]) => asksByIn(file, text)))].sort()

describe('a table of the code is asked by its own keys, held by the sources', () => {
  it('finds a key that is not written out, and passes a written key, a loop over the keys and prose', () => {
    const table = 'const KINDS = { path: 1 }\n'
    expect(asksByIn('a.ts', `${table}if (!(tag in KINDS)) return`)).toEqual(['a.ts: tag in KINDS'])
    expect(asksByIn('a.ts', `import { KINDS } from './kinds'\nconst known = value.kind in KINDS`)).toEqual(['a.ts: value.kind in KINDS'])
    expect(asksByIn('a.ts', `${table}if ('path' in KINDS) return`)).toEqual([])
    expect(asksByIn('a.ts', `${table}for (const kind in KINDS) list.push(kind)`)).toEqual([])
    expect(asksByIn('a.ts', `${table}const hint = 'Stands for a thing in AWS'`)).toEqual([])
    expect(asksByIn('a.ts', `${table}// A new kind gets its row in KINDS`)).toEqual([])
    expect(asksByIn('a.ts', `${table}const said = 'a path, in KINDS'`)).toEqual([])
  })

  it('no file asks a table in capitals by `in` with a name that is not written out: Object.hasOwn(TABLE, name) asks it', () => {
    expect(FOUND.filter((place) => !Object.hasOwn(KEY_IS_THE_CODES_OWN, place))).toEqual([])
  })

  it('every place that stays is still there', () => {
    expect(Object.keys(KEY_IS_THE_CODES_OWN).filter((place) => !FOUND.includes(place))).toEqual([])
  })
})
