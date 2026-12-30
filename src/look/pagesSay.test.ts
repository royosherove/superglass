import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { NONE_BRINGS_BACK } from './words'

/**
 * What the pages say of the way back from the look of a whole drawing, held against the one clause of
 * ./words.ts: what `none` brings back. Each place that names `palette` says it.
 */

/** A file as one line of plain words: no mark of code, no star of a comment, one space between words. */
const page = (file: string): string =>
  readFileSync(fileURLToPath(new URL(`../../${file}`, import.meta.url)), 'utf8')
    .replace(/^\s*\* ?/gm, '')
    .replace(/[`"\\]/g, '')
    .replace(/\s+/g, ' ')

const times = (text: string, said: string): number => text.split(said).length - 1

/** Each place, and how often it speaks of the way back. */
const PLACES: Array<[file: string, speaks: number]> = [
  ['src/api/ops.ts', 1],
  ['docs/api.md', 1],
  ['cli/vocabulary.ts', 1],
  ['docs/mcp.md', 1],
  ['mcp/server.ts', 1],
  ['skills/superglass/change-and-look.md', 2],
]

describe('the pages on the way back from the look of a whole drawing', () => {
  it.each(PLACES)('%s says that "none" brings back every colour that the look turned and nobody changed since', (file, speaks) => {
    expect(times(page(file), `none ${NONE_BRINGS_BACK}`)).toBe(speaks)
  })

  it.each(PLACES)('%s names no colour that does not come back', (file) => {
    expect(page(file)).not.toMatch(/stays automatic|does not (?:give|bring)/)
  })
})
