import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

/**
 * The sentences that tell an agent or a person which words the style of a shape takes, held against the fields
 * that addShape reads under "style", by the kept list of every field of every operation.
 */

const read = (file: string): string => readFileSync(fileURLToPath(new URL(`../../${file}`, import.meta.url)), 'utf8')

const STYLE_FIELDS = [...read('src/persistence/kept/operation-fields.txt').matchAll(/^addShape style\.(\w+):/gm)].map((found) => found[1])

/** The source of a file from the words it is found by to the words that stand after its end. */
function between(file: string, begins: string, ends: string): string {
  const text = read(file)
  const from = text.indexOf(begins)
  expect(from).toBeGreaterThanOrEqual(0)
  return text.slice(from, text.indexOf(ends, from + begins.length))
}

/** The one place that types the words for the help and for the tool add_shapes, and how a sentence reads it. */
const WORDS_READ_AS = 'shapeStyleWords('
const wordsTypedOnce = (): string => between('cli/vocabulary.ts', 'export const shapeStyleWords = ', '.join(join)')

/** Each sentence: what it is, its file, the words it begins with and the words that stand after its end. */
const SENTENCES: Array<[what: string, file: string, begins: string, ends: string]> = [
  ['the signature of addShape and updateShape in the help of the command', 'cli/vocabulary.ts', "const SHAPE_STYLE = '", '\n'],
  ['the style of a shape of the tool add_shapes', 'mcp/server.ts', 'Only to change the concept', "'),"],
  ['what the tool update_where sets on shapes', 'mcp/server.ts', 'Shapes: style {', '}'],
  ['the row of addShape in the reference of the skill', 'skills/superglass/shape-operations.md', '| `addShape` |', '`lift`'],
  ['addShape in the page of the operations', 'docs/api.md', '`style` (`fill`, `stroke`', '`lift` (height'],
]

describe('the words of the style of a shape, wherever they are listed', () => {
  it('addShape reads a dash among the fields of a style', () => {
    expect(STYLE_FIELDS).toEqual(expect.arrayContaining(['fill', 'strokeWidth', 'dash']))
  })

  it.each(SENTENCES)('%s names every field that addShape reads', (_what, file, begins, ends) => {
    // A sentence that reads the words typed once says them where it names them.
    const sentence = between(file, begins, ends).replaceAll(WORDS_READ_AS, wordsTypedOnce())
    expect(STYLE_FIELDS.filter((field) => !new RegExp(`\\b${field}\\b`).test(sentence))).toEqual([])
  })

  it.each(SENTENCES.slice(0, 2))('%s reads the words that are typed once', (_what, file, begins, ends) => {
    expect(between(file, begins, ends)).toContain(WORDS_READ_AS)
  })
})
