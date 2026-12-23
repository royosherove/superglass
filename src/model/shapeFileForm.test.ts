import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { fileOf, INSIDE, likeSaid, shapeFiles } from '../../scripts/lib/shape-file-form.mjs'
import { readShape } from '../packs/shape'
import type { Liked, ShapeLists } from '../packs/shape'
import { CONCEPT_GROUPS, CONCEPTS, SHIPPED_PACKS } from './defaults'
import { SIM_FIELDS } from './simRow'

/**
 * The writer of the built-in shape files (scripts/lib/shape-file-form.mjs, run by scripts/shape-files.mjs) against
 * the reader of a shape's file: what the reader takes, the writer writes, and every file under builtin/ stands as
 * the writer writes it.
 */

/** The shapes that a made file can be like: a kiln, and a small kiln that is itself like the kiln. */
const KILN = { kind: 'drum', group: 'Yard', size: { height: 31 }, sim: { delay: 7 } } as const
const LIKED: Record<string, Liked<'drum' | 'text', 'Yard'>> = {
  kiln: KILN,
  'kiln-small': { ...KILN, like: 'kiln' },
}
const LISTS: ShapeLists<'drum' | 'text', 'Yard'> = { kinds: ['drum', 'text'], groups: ['Yard'], hasGlyph: () => false, shipped: (id) => LIKED[id] }

/** The text of a shape's file with these lines. */
const textOf = (lines: readonly string[]): string => `{\n${lines.map((line) => `  ${line}`).join(',\n')}\n}\n`

/** What the reader takes from `text`, and the text that the writer then writes for it. */
function readAndWritten(text: string) {
  const read = readShape('made-shape', text, LISTS)
  if (!read.ok) throw new Error(read.faults.join(' '))
  return { shape: read.shape, written: fileOf(read.shape, read.order, likeSaid(text)) }
}

const STYLE_WORDS = ['"fill": "#2b6f4e"', '"opacity": 0.4', '"stroke": "#7a3d12"', '"strokeWidth": 3', '"dash": "dotted"', '"font": "mono"', '"fontSize": 21', '"bold": true']

describe('the writer of the built-in shape files', () => {
  it('writes each of the eight words of a style, and what it wrote reads and writes the same again', () => {
    const first = readAndWritten(textOf(['"name": "Ledger line"', '"hint": "One line of the ledger"', '"group": "Yard"', '"kind": "text"', `"style": { ${STYLE_WORDS.join(', ')} }`, '"order": 70']))
    const second = readAndWritten(first.written)

    expect(STYLE_WORDS.filter((word) => !first.written.includes(word))).toEqual([])
    expect(second.shape).toEqual(first.shape)
    expect(second.written).toBe(first.written)
  })

  it('leaves to the shape that a file is like what the file leaves to it, and writes like as the file says it', () => {
    const text = textOf(['"name": "Glaze oven"', '"hint": "Fires the glaze onto a pot"', '"like": "kiln-small"', '"style": { "fill": "#7d5a2c" }', '"order": 30'])
    const { shape, written } = readAndWritten(text)

    expect({ kind: shape.kind, group: shape.group, size: shape.size, sim: shape.sim, like: shape.like }).toEqual({ ...KILN, like: 'kiln' })
    expect(written).toBe(text)
  })

  it('keeps a kind that a file says beside like', () => {
    const text = textOf(['"name": "Glaze note"', '"hint": "What the glaze is made of"', '"kind": "text"', '"like": "kiln"', '"order": 40'])

    expect(readAndWritten(text).written).toBe(text)
  })

  it('writes the settings of a data flow in the order of the table that the app reads them by', () => {
    expect(INSIDE.sim).toEqual(Object.keys(SIM_FIELDS))
  })
})

/** The text of the file that stands at this place under builtin/, read from the disk. */
function standing(file: string): string | undefined {
  try {
    return readFileSync(new URL(`../../builtin/${file}`, import.meta.url), 'utf8')
  } catch {
    return undefined
  }
}

/** The first line of `written` that the standing text does not have at its place, with its number. */
function firstLineThatDiffers(written: string, stands: string | undefined): string {
  const lines = written.split('\n')
  const others = (stands ?? '').split('\n')
  const at = lines.findIndex((line, index) => line !== others[index])
  return at === -1 ? `line ${lines.length + 1}: ${others[lines.length]}` : `line ${at + 1}: ${lines[at]}`
}

describe('the built-in shape files', () => {
  it('stand byte for byte as the writer writes them, each shape of the app in one file', () => {
    const files = shapeFiles({ shapes: CONCEPTS, groups: CONCEPT_GROUPS, packs: SHIPPED_PACKS }, standing)
    const differ = files.filter(({ file, text }) => standing(file) !== text).map(({ file, text }) => `${file} at ${firstLineThatDiffers(text, standing(file))}`)

    expect(CONCEPTS.length).toBeGreaterThan(400)
    expect(files.filter(({ file }) => file.includes('/shapes/'))).toHaveLength(CONCEPTS.length)
    expect({ differ: differ.length, firstFive: differ.slice(0, 5) }).toEqual({ differ: 0, firstFive: [] })
  })
})
