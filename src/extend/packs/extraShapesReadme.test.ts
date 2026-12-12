import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { ART_LIMITS, parseArtwork } from '../../art'
import { RUN_FIELDS } from '../../model/runRow'
import { readCopiedShape } from '../../packs/copied'
import { canNameShapes } from '../../packs/id'
import { EXTENSION_LIMITS } from '../format'
import { COPIED_SHAPE_LISTS } from './lists'
import { PACK_FILE, PACK_LIMITS } from './manifest'

/**
 * The README of the packs of extra shapes (examples/extra-shapes/README.md), read as a text and held against the
 * folder it lies in and against the readers that the app reads a copied pack with. A number, a list and an
 * example of the page are found by the words around them, so a row fails where the page no longer says one.
 */
const REPOSITORY = resolve(import.meta.dirname, '../../..')
const ROOT = resolve(REPOSITORY, 'examples/extra-shapes')
const PAGE = 'README.md'
const LICENSE = 'LICENSE'
/** The pack whose files the page prints as its examples. */
const STARTER = 'starter'

const fileOf = (path: string): string => readFileSync(resolve(ROOT, path), 'utf8')
const jsonOf = (path: string): Record<string, unknown> => JSON.parse(fileOf(path)) as Record<string, unknown>

const README = fileOf(PAGE)
/** The page on one line: a sentence is found wherever its line breaks. */
const SAID = README.replace(/\s+/g, ' ')

/** Every file under the folder by its path from it, with forward slashes. */
function pathsUnder(from = ''): string[] {
  return readdirSync(resolve(ROOT, from), { withFileTypes: true }).flatMap((entry) => {
    const path = from === '' ? entry.name : `${from}/${entry.name}`
    return entry.isDirectory() ? pathsUnder(path) : [path]
  })
}

const AT_THE_TOP = readdirSync(ROOT, { withFileTypes: true })
const FOLDERS = AT_THE_TOP.filter((entry) => entry.isDirectory())
  .map((entry) => entry.name)
  .sort()

/** The words that a text holds in code marks, in their order. */
const inCodeMarks = (text: string): string[] => [...text.matchAll(/`([^`]+)`/g)].map((found) => found[1])

/** The heading of the page that ends with these words, as its line stands. */
function headingOf(end: string): string {
  const heading = README.split('\n').find((line) => line.startsWith('#') && line.endsWith(end))
  if (heading === undefined) throw new Error(`The README has no heading that ends with "${end}".`)
  return heading
}

/** What stands under a heading, up to the next heading. */
function under(heading: string): string {
  const rest = `\n${README}`.split(`\n${heading}\n`)[1] ?? ''
  const next = rest.search(/^#{1,6} /m)
  return next < 0 ? rest : rest.slice(0, next)
}

/** The first block between fences under a heading, without the fences. */
function blockUnder(heading: string): string {
  const found = /```[a-z]*\n([\s\S]*?)```/.exec(under(heading))
  if (!found) throw new Error(`The README has no block under "${heading}".`)
  return found[1]
}

/** The rows of the table under a heading, each as its cells, without the table's head. */
function tableUnder(heading: string): string[][] {
  const rows = under(heading)
    .split('\n')
    .filter((line) => line.startsWith('|'))
    .map((line) => line.slice(1, -1).split(' | ').map((cell) => cell.trim()))
  if (rows.length < 3) throw new Error(`The README has no table under "${heading}".`)
  return rows.slice(2)
}

/** The numbers that stand among these words, once for each place that says the words; fails where no place does. */
function said(around: RegExp, within = SAID): number[][] {
  const places = [...within.matchAll(around)].map((found) => found.slice(1).map((digits) => Number(digits.replaceAll(',', ''))))
  if (places.length === 0) throw new Error(`The README no longer says ${String(around)}.`)
  return places
}

const TITLE = README.split('\n')[0]
const SMALL_FILE = headingOf(PACK_FILE)
const A_SHAPE = headingOf('shapes/flag.json')
const A_PICTURE = headingOf('shapes/flag.svg')

/** The cell "Value" of a field's row in the table of a shape's fields. */
function valueOf(field: string): string {
  const row = tableUnder(A_SHAPE).find(([fields]) => fields === `\`${field}\``)
  if (!row) throw new Error(`The README has no row for "${field}".`)
  return row[2]
}

const FLAG = jsonOf(`${STARTER}/shapes/flag.json`)
/** The starter's flag with some fields said otherwise, as the reader of a copied pack reads its file. */
const flagWith = (other: Record<string, unknown>) => readCopiedShape('flag', JSON.stringify({ ...FLAG, ...other }), COPIED_SHAPE_LISTS)
/** Taken whole: the shape is read and nothing of its file is left. */
const taken = (other: Record<string, unknown>): boolean => {
  const read = flagWith(other)
  return read.ok && read.left.length === 0
}
const refused = (other: Record<string, unknown>): boolean => !flagWith(other).ok
/** The flag's size with one measure said otherwise. */
const sized = (measure: string, value: number) => ({ size: { ...(FLAG.size as object), [measure]: value } })

/** The namespace on a picture's root, as the starter's picture says it. */
const NAMESPACE = /xmlns="[^"]+"/.exec(fileOf(`${STARTER}/shapes/flag.svg`))?.[0] ?? ''
const PART = '<rect x="1" y="1" width="6" height="6" fill="#e4572e"/>'
/** A picture of this root and these parts, as the strict reader of pictures reads it. */
const drawn = (root: string, parts = PART) => parseArtwork(`<svg ${NAMESPACE} ${root}>${parts}</svg>`)
const sides = (width: number, depth: number): string => `viewBox="0 0 ${width} ${depth}"`
const SMALLEST = sides(ART_LIMITS.minSize, ART_LIMITS.minSize)

/** Each element of a picture with a geometry of its own, and each attribute with a value, to draw what the page names. */
const GEOMETRY: Record<string, string> = {
  rect: 'x="1" y="1" width="6" height="6"',
  circle: 'cx="4" cy="4" r="3"',
  ellipse: 'cx="4" cy="4" rx="3" ry="2"',
  line: 'x1="1" y1="1" x2="7" y2="7"',
  polyline: 'points="1,1 7,1 7,7"',
  polygon: 'points="1,1 7,1 7,7"',
  path: 'd="M1 1 L7 1 L7 7 Z"',
}
const VALUE: Record<string, string> = {
  fill: '#e4572e',
  stroke: '#1d1f24',
  'stroke-width': '1',
  'stroke-linecap': 'round',
  'stroke-linejoin': 'round',
  'fill-rule': 'evenodd',
  opacity: '0.5',
  'data-role': 'body',
  'data-raise': '1',
}

describe('the README of the packs of extra shapes (examples/extra-shapes/README.md)', () => {
  it('the table lists every folder, A to Z, and no other', () => {
    const listed = tableUnder(TITLE).map(([pack, folder]) => ({ pack, folder }))
    expect(listed).toEqual(FOLDERS.map((id) => ({ pack: `[${String(jsonOf(`${id}/${PACK_FILE}`).name)}](${id}/${PAGE})`, folder: `\`${id}\`` })))
  })

  it("the three examples are the starter's files", () => {
    expect(JSON.parse(blockUnder(SMALL_FILE))).toEqual(jsonOf(`${STARTER}/${PACK_FILE}`))
    expect(JSON.parse(blockUnder(A_SHAPE))).toEqual(FLAG)
    expect(blockUnder(A_PICTURE)).toBe(fileOf(`${STARTER}/shapes/flag.svg`))
  })

  it('the starter says every field of the two tables', () => {
    const shapes = pathsUnder(`${STARTER}/shapes`)
      .filter((path) => path.endsWith('.json'))
      .map(jsonOf)
    const tables = [
      { rows: tableUnder(SMALL_FILE), files: [jsonOf(`${STARTER}/${PACK_FILE}`)] },
      { rows: tableUnder(A_SHAPE), files: shapes },
    ]
    const notSaid = tables.flatMap(({ rows, files }) =>
      rows.flatMap(([fields, , value]) =>
        inCodeMarks(fields).flatMap((field) => {
          const values = files.map((file) => file[field]).filter((one) => one !== undefined)
          if (values.length === 0) return [field]
          // A field that holds fields of its own: each of them that its cell names is said too.
          const inside = values.filter((one) => typeof one === 'object' && one !== null && !Array.isArray(one)).flatMap((one) => Object.keys(one as object))
          return inside.length === 0 ? [] : inCodeMarks(value).filter((word) => /^[A-Za-z]+$/.test(word) && !inside.includes(word)).map((word) => `${field}.${word}`)
        }),
      ),
    )
    expect(notSaid).toEqual([])
  })

  describe("every number is the reader's", () => {
    it('a bound that the app holds as a constant', () => {
      const held: [RegExp, number[]][] = [
        [/The pack's name \(([\d,]+) characters at most\)/g, [PACK_LIMITS.name]],
        [/what it is \(([\d,]+)\), when to use it \(([\d,]+)\), how its shapes go together \(([\d,]+)\)/g, [EXTENSION_LIMITS.about, PACK_LIMITS.use, PACK_LIMITS.together]],
        [/Your version of the pack \(([\d,]+)\), who made it \(([\d,]+)\), its license, such as `MIT` \(([\d,]+)\)/g, [PACK_LIMITS.release, PACK_LIMITS.author, PACK_LIMITS.license]],
        [/Up to ([\d,]+) ids of the pack's shapes/g, [PACK_LIMITS.samples]],
        [/holds up to ([\d,]+) shapes and ([\d,]+) icons/g, [PACK_LIMITS.shapes, PACK_LIMITS.icons]],
        [/`\.svg` file is ([\d,]+) bytes at most, a shape's `\.json` file ([\d,]+)\./g, [PACK_LIMITS.svgBytes, PACK_LIMITS.shapeBytes]],
        [/written like the pack's id, ([\d,]+) at most/g, [PACK_LIMITS.fileName]],
        [/what people see, ([\d,]+) at most/g, [PACK_LIMITS.fileName]],
        [/every pack of the repository, ([\d,]+) at most/g, [PACK_LIMITS.packs]],
        [/What the shape is called, ([\d,]+) characters at most/g, [PACK_LIMITS.name]],
        [/when it is not `name`, ([\d,]+) at most/g, [PACK_LIMITS.name]],
        [/in one sentence, ([\d,]+) at most/g, [EXTENSION_LIMITS.about]],
        [/W and D from ([\d,]+) to ([\d,]+)/g, [ART_LIMITS.minSize, ART_LIMITS.maxSize]],
        [/up to ([\d,]+) of `rect`/g, [ART_LIMITS.elements]],
        [/`data-raise` \(0 to ([\d,]+):/g, [ART_LIMITS.raise]],
      ]
      expect(held.map(([around]) => said(around))).toEqual(held.map(([, bounds]) => [bounds]))
    })

    it("a folder's name: its length, and no hyphen first", () => {
      const lengths = said(/hyphens(?: \(not first\))?, ([\d,]+) at most/g).flat()
      // The steps say the length and so does the picture of a pack's folder.
      expect(lengths).toHaveLength(2)
      for (const most of lengths) expect([canNameShapes('a'.repeat(most)), canNameShapes('a'.repeat(most + 1))]).toEqual([true, false])
      expect([canNameShapes('a-1'), canNameShapes('-a1')]).toEqual([true, false])
    })

    it("a shape's size and its order", () => {
      const [[side, above, most]] = said(/from ([\d,]+)\. `height`: how tall it stands in 3D, above ([\d,]+)\. Each ([\d,]+) at most/g)
      for (const measure of ['width', 'depth']) {
        expect([taken(sized(measure, side)), refused(sized(measure, side - 0.01)), taken(sized(measure, most)), refused(sized(measure, most + 1))], measure).toEqual([true, true, true, true])
      }
      expect([taken(sized('height', above + 0.01)), refused(sized('height', above)), taken(sized('height', most)), refused(sized('height', most + 1))]).toEqual([true, true, true, true])
      const [[first, last]] = said(/A number from ([\d,]+) to ([\d,]+)\./g, valueOf('order'))
      expect([taken({ order: first }), refused({ order: first - 1 }), taken({ order: last }), refused({ order: last + 1 })]).toEqual([true, true, true, true])
    })

    it("a shape's words: what is past the length is left, with a note", () => {
      const [[most]] = said(/([\d,]+) characters at most/g, valueOf('words'))
      expect(taken({ words: 'a'.repeat(most) })).toBe(true)
      const past = flagWith({ words: 'a'.repeat(most + 1) })
      expect(past.ok && { kept: past.shape.words?.length, notes: past.left.length }).toEqual({ kept: most, notes: 1 })
    })

    it('the numbers of style, and a fill of three or six hex digits', () => {
      const style = valueOf('style')
      for (const [, field, from, to] of [...style.matchAll(/`([A-Za-z]+)` \(([\d,]+) to ([\d,]+)\)/g)]) {
        const [least, most] = [Number(from), Number(to)]
        const styled = (value: number) => ({ style: { [field]: value } })
        expect([taken(styled(least)), refused(styled(least - 0.01)), taken(styled(most)), refused(styled(most + 0.01))], field).toEqual([true, true, true, true])
      }
      expect(said(/\(([\d,]+) to ([\d,]+)\)/g, style)).toHaveLength(3)
      const digits = inCodeMarks(style)
        .filter((word) => word.startsWith('#'))
        .map((form) => form.length - 1)
      expect(digits).toEqual([3, 6])
      for (let count = 1; count <= 8; count++) expect(taken({ style: { fill: `#${'a'.repeat(count)}` } }), `${count} digits`).toBe(digits.includes(count))
    })

    it("a picture's sides", () => {
      const [[least, most]] = said(/W and D from ([\d,]+) to ([\d,]+)/g)
      const read = (width: number, depth: number): boolean => {
        const { artwork, problems } = drawn(sides(width, depth))
        return artwork !== null && problems.length === 0
      }
      expect([read(least, least), read(least - 1, least), read(least, least - 1), read(most, most), read(most + 1, most), read(most, most + 1)]).toEqual([true, false, false, true, false, false])
    })

    it("a height and a raise past their bounds are read as the bound", () => {
      const [[low, high]] = said(/`data-height` \(how tall the shape stands in 3D, ([\d,]+) to ([\d,]+)\)/g)
      const heightOf = (height: number) => drawn(`${SMALLEST} data-height="${height}"`).artwork?.height
      expect([low, low - 0.5, high, high + 1].map(heightOf)).toEqual([low, low, high, high])
      const [[top]] = said(/`data-raise` \(0 to ([\d,]+):/g)
      const raiseOf = (raise: number) => drawn(SMALLEST, PART.replace('/>', ` data-raise="${raise}"/>`)).artwork?.elements[0].raise
      expect([top, top + 1].map(raiseOf)).toEqual([top, top])
    })

    it('an element past the most is not kept, and that is said', () => {
      const [[most]] = said(/up to ([\d,]+) of `rect`/g)
      const read = (count: number) => {
        const { artwork, problems } = drawn(SMALLEST, PART.repeat(count))
        return { kept: artwork?.elements.length, said: problems.length }
      }
      expect([read(most), read(most + 1)]).toEqual([
        { kept: most, said: 0 },
        { kept: most, said: 1 },
      ])
    })
  })

  it("the groups and the outlines are the app's", () => {
    const groups = README.split('\n\n').find((paragraph) => paragraph.startsWith('Groups:')) ?? ''
    expect(inCodeMarks(groups)).toEqual(COPIED_SHAPE_LISTS.groups)
    expect(inCodeMarks(valueOf('kind'))).toEqual(COPIED_SHAPE_LISTS.kinds.filter((kind) => kind !== 'art' && kind !== 'image'))
    const roles = inCodeMarks(valueOf('run'))
      .filter((word) => word.startsWith('{'))
      .map((word) => (JSON.parse(word) as { role: string }).role)
    expect(roles).toEqual(['none'])
    expect(RUN_FIELDS.role).toEqual(expect.arrayContaining(roles))
  })

  it('a picture takes the seven elements and the nine attributes that the README names', () => {
    const points = under(A_PICTURE).split('\n- ')
    const naming = (word: string): string => points.find((point) => point.includes(`\`${word}\``)) ?? ''
    const elements = inCodeMarks(naming('rect').split('.')[0])
    // What stands in brackets says a value or what an attribute is for, and names no attribute.
    const attributes = inCodeMarks(naming('stroke-width').replace(/\([^)]*\)/g, '')).map((word) => word.split('=')[0])
    expect(elements.toSorted()).toEqual(Object.keys(GEOMETRY).toSorted())
    expect(attributes.toSorted()).toEqual(Object.keys(VALUE).toSorted())
    const each = attributes.map((name) => `${name}="${VALUE[name]}"`).join(' ')
    for (const element of elements) expect(drawn(SMALLEST, `<${element} ${GEOMETRY[element]} ${each}/>`), element).toMatchObject({ problems: [] })
    expect(drawn(SMALLEST, `${PART}<text x="1" y="5">a</text>`).problems).toHaveLength(1)
  })

  it('the README holds five web addresses and no other', () => {
    const { repository } = JSON.parse(readFileSync(resolve(REPOSITORY, 'package.json'), 'utf8')) as { repository: { url: string } }
    const app = repository.url.replace(/^git\+/, '').replace(/\.git$/, '')
    const addresses = [...new Set(README.match(/[a-z]+:\/\/[^\s)"`]+/g))]
    expect(addresses.toSorted()).toEqual(
      [app, `${app}-extra-shapes.git`, `${app}#install-from-source`, `${app}/blob/main/builtin/README.md#a-pack-of-shapes`, NAMESPACE.slice('xmlns="'.length, -1)].toSorted(),
    )
  })

  it('no other file holds a web address but the namespace of a picture, and no file a character above 126', () => {
    const holding = pathsUnder().filter((path) => {
      const text = fileOf(path)
      const looked = path.endsWith('.svg') ? text.replace(NAMESPACE, '') : text
      return [...text].some((character) => character.charCodeAt(0) > 126) || (path !== PAGE && /[a-z][a-z0-9+.-]*:\/\/|www\./i.test(looked))
    })
    expect(holding).toEqual([])
  })

  it("LICENSE is the repository's, byte for byte", () => {
    expect(readFileSync(resolve(ROOT, LICENSE)).equals(readFileSync(resolve(REPOSITORY, LICENSE)))).toBe(true)
  })

  it('the top holds README.md, LICENSE and folders of packs, and nothing else', () => {
    expect(AT_THE_TOP.filter((entry) => !entry.isDirectory()).map((entry) => entry.name).sort()).toEqual([LICENSE, PAGE])
    expect(FOLDERS.filter((id) => !pathsUnder(id).includes(`${id}/${PACK_FILE}`))).toEqual([])
  })
})
