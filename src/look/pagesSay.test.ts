import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { NONE_BRINGS_BACK, OWN_STAYS_AUTOMATIC } from './words'

/**
 * What the pages say of the way back from the look of a whole drawing, held against the two sentences of
 * ./words.ts: what `none` brings back, and what stays automatic. Each place that names `palette` says both.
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
  ['skills/superglass/reference.md', 2],
]

describe('the pages on the way back from the look of a whole drawing', () => {
  it.each(PLACES)('%s says what "none" brings back, and that a colour of your own that the look made automatic stays automatic', (file, speaks) => {
    const text = page(file)
    expect([times(text, `none ${NONE_BRINGS_BACK}`), times(text, OWN_STAYS_AUTOMATIC)]).toEqual([speaks, speaks])
  })

  it.each(PLACES)('%s does not say that "none" gives the colours back', (file) => {
    expect(page(file)).not.toMatch(/none (?:to give|gives) (?:them|the colours) back|gives back every colour/)
  })
})
