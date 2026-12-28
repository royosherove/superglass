import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { fileOf, importsOf, sourcesOf } from '../testing/imports'

/*
 * One place says whether the lines of a drawing are drawn by hand (on.ts). Held by the sources: a file that read
 * the list of such sets by itself, or a painter that compared the id of the drawing's set with a text, would
 * answer the question a second time, and the two answers would part with the next set.
 */

const ROOT = fileURLToPath(new URL('../..', import.meta.url))
const textOf = (file: string): string => readFileSync(resolve(ROOT, file), 'utf8')

const THE_ONE_PLACE = 'src/freehand/on.ts'
/** Where the list is made from the small files of the sets. */
const MAKES_THE_LIST = 'src/art/shippedSets.ts'
/** Every source of the app, the Node side too. */
const SOURCES = ['src', 'server', 'cli', 'mcp']
/** Who draws: the stage, the exports, the geometry and the interface. */
const PAINTERS = ['src/scene', 'src/export', 'src/geometry', 'src/ui']

/** The table of the letters of the pen, and the pen for words that lays them. */
const THE_TABLE = 'src/freehand/penSigns.ts'
const THE_PEN = 'src/freehand/penWords.ts'
/** The files that read the pen for words, in the order of their paths: each lays the names of one painter or writer. */
const READ_THE_PEN = ['src/export/flat/penNames.ts', 'src/scene/names/nameByPen.ts', 'src/scene/nodes/penTextLaid.ts']

/** The source files that import a file. */
const importersOf = (target: string): string[] => SOURCES.flatMap(sourcesOf).filter((file) => importsOf(file).some(({ from }) => fileOf(from, file) === target))

const NAMES_THE_LIST = /\bFREEHAND_SETS\b/

const TEXT = String.raw`['"\`]`
const SET_ID = String.raw`\bshapeTheme\w*(?:\([^()]*\))?`
const IS = String.raw`\s*[!=]==?\s*`
/** The id of the set compared with a text, from either side, or a `switch` over it. */
const COMPARES_THE_SET = new RegExp(`${SET_ID}${IS}${TEXT}|${TEXT}${IS}[\\w.?!()]*${SET_ID}|\\bswitch\\s*\\([^)]*${SET_ID}`, 'g')

/** The lines of a text at which the id of the drawing's set is compared with a text. */
function comparesTheSetAt(text: string): number[] {
  return [...text.matchAll(COMPARES_THE_SET)].map((found) => text.slice(0, found.index).split('\n').length)
}

describe('the one place that says whether lines are drawn by hand, held by the sources', () => {
  it('no source file but the one place reads the list of the sets that are drawn by hand', () => {
    const naming = SOURCES.flatMap(sourcesOf).filter((file) => NAMES_THE_LIST.test(textOf(file)))
    expect(naming.sort()).toEqual([MAKES_THE_LIST, THE_ONE_PLACE])
  })

  it('no source file but the one place and the pen for words reads the table of the letters of the pen, and the pen for words is read by the files that lay the names of a painter or a writer alone', () => {
    expect(importersOf(THE_TABLE)).toEqual([THE_ONE_PLACE, THE_PEN])
    expect(importersOf(THE_PEN).sort()).toEqual(READ_THE_PEN)
  })

  it('the seed text of a name is written in the pen for words alone', () => {
    const written = SOURCES.flatMap(sourcesOf).filter((file) => /\|name[`'"]/.test(textOf(file)))
    expect(written).toEqual([THE_PEN])
  })

  it('no painter compares the id of the set of a drawing with a text', () => {
    const files = PAINTERS.flatMap(sourcesOf)
    expect(files.length).toBeGreaterThan(500)
    expect(files.flatMap((file) => comparesTheSetAt(textOf(file)).map((line) => `${file}:${line}`))).toEqual([])
  })

  it.each([
    ["if (doc.settings.shapeTheme === 'pen') return wobbly", [1]],
    ['const exact = settings.shapeTheme !== "pen"', [1]],
    ["const by = 'pen' === doc.settings?.shapeTheme", [1]],
    ['if (shapeThemeOf(doc) == `pen`) draw()', [1]],
    ["const a = 1\nconst hand =\n  settings.shapeTheme ===\n  'pen'", [3]],
    ['switch (doc.settings.shapeTheme) {', [1]],
    ["a.shapeTheme === 'pen'\nb()\n'quill' !== b.shapeTheme", [1, 3]],
  ])('the finder finds %j', (text, lines) => {
    expect(comparesTheSetAt(text)).toEqual(lines)
  })

  it.each([
    ['if (doc.settings.shapeTheme === CLASSIC_THEME) return'],
    ["if (linesOf(doc.settings) === 'freehand') draw()"],
    ["setSettings({ shapeTheme: 'pen' })"],
    ["const shapeTheme = 'pen'"],
    ['if (a.shapeTheme === b.shapeTheme) return'],
    ["const same = kind === 'box' && theme(shapeTheme)"],
  ])('the finder lets %j be', (text) => {
    expect(comparesTheSetAt(text)).toEqual([])
  })
})
