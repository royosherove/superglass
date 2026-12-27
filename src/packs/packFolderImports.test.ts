import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { fileOf, importsIn } from '../testing/imports'

/**
 * A pack folder of builtin/ reaches the code by a glob pattern, or by its address on the disk in a test or a
 * script, and never by an import line: a line that names a file of a pack makes the type check, and with it the
 * build, need that one folder, where a pattern that finds nothing gives an empty table. This holds it for every
 * file of TypeScript that a type check of the repository reads, the tests among them.
 */

const ROOT = fileURLToPath(new URL('../..', import.meta.url))
/** The folder of the packs at the repository's root. */
const PACKS = 'builtin'
const TYPESCRIPT = /\.[cm]?tsx?$/
/** The walk reads every file of the repository once and is held by its counts; it is given a bound of its own. */
const WHOLE_WALK = 600_000

const read = (file: string) => readFileSync(join(ROOT, file), 'utf8')
const named = (list: string) => [...list.matchAll(/"([^"]+)"/g)].map((match) => match[1])

/** The folders and files that the type checks read: what each configuration that tsconfig.json refers to includes. */
function typeCheckedPlaces(): string[] {
  return [...read('tsconfig.json').matchAll(/"path":\s*"([^"]+)"/g)].flatMap((reference) => named(/"include":\s*\[([^\]]*)\]/.exec(read(reference[1]))?.[1] ?? ''))
}

/** Every file of TypeScript in those places, by its path from the root. */
function typeCheckedFiles(): string[] {
  return typeCheckedPlaces().flatMap((place) =>
    TYPESCRIPT.test(place) ? [place] : readdirSync(join(ROOT, place), { recursive: true, encoding: 'utf8' }).map((name) => `${place}/${name.replaceAll('\\', '/')}`).filter((file) => TYPESCRIPT.test(file)),
  )
}

/** The files of a pack folder that an import line, an export from another file or a lazy import of a text names. */
function packFilesNamed(text: string, file: string): string[] {
  if (!text.includes(PACKS)) return []
  return importsIn(text)
    .map(({ from }) => fileOf(from.split('?')[0], file) ?? '')
    .filter((path) => path.startsWith(`${PACKS}/`))
}

describe('the pack folders reach the code by a pattern, never by an import line', () => {
  it('walks the folders and the files of all three type checks', () => {
    expect(typeCheckedPlaces().sort()).toEqual(['cli', 'e2e', 'mcp', 'playwright.config.ts', 'server', 'src', 'vite.config.ts'])
  })

  it(
    'no file that a type check reads names a file of a pack folder in an import line, an export from another file or a lazy import',
    () => {
      const files = typeCheckedFiles()
      expect(files.length).toBeGreaterThan(9000)
      expect(files.flatMap((file) => packFilesNamed(read(file), file).map((path) => `${file} names ${path}`))).toEqual([])
    },
    WHOLE_WALK,
  )
})

describe('what counts as a line that names a file of a pack folder', () => {
  // Each text is joined from its parts: the reader of imports takes a line inside a text for a line of the file.
  const TAKES = ['imp', 'ort'].join('')
  const PASSES_ON = ['exp', 'ort'].join('')
  const HERE = 'src/made/up/reader.ts'
  const ROWS = '../../../builtin/tin-pack/rows.json'
  const found = (text: string) => packFilesNamed(text, HERE)

  it.each([
    ['an import line', `${TAKES} rows from '${ROWS}'`],
    ['a line of types alone', `${TAKES} type { Rows } from '${ROWS}'`],
    ['an export from another file', `${PASSES_ON} { rows } from '${ROWS}'`],
    ['a lazy import', `const rows = await ${TAKES}('${ROWS}')`],
    ['an import line that asks for the text of the file', `${TAKES} rows from '${ROWS}?raw'`],
  ])('%s is found', (_, text) => {
    expect(found(text)).toEqual(['builtin/tin-pack/rows.json'])
  })

  it.each([
    ['a glob pattern', `const tables = ${TAKES}.meta.glob('../../../builtin/*/rows.json', { eager: true })`],
    ['a file that is read from the disk by its address', `const text = readFileSync(new URL('${ROWS}', ${TAKES}.meta.url), 'utf8')`],
    ['the letters of the folder inside another name', `${TAKES} { builtinHarnesses } from './builtinHarnesses'`],
    ['a folder of that name that is not at the root', `${TAKES} rows from './builtin/rows.json'`],
    ['a file beside the folder of the packs', `${TAKES} { tin } from '../../../builtinTin'`],
  ])('%s is not', (_, text) => {
    expect(found(text)).toEqual([])
  })
})
