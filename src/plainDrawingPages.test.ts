import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { QUIET_LINE } from './factory/whileQuiet'

/**
 * What the pages and the skill say of a drawing in which nothing says how work runs: the sentence of the app, to
 * the letter, where a page quotes it, and nowhere a way to mark a drawing. The changelog tells what was and is
 * not read.
 */

const page = (file: string): string => readFileSync(fileURLToPath(new URL(`../${file}`, import.meta.url)), 'utf8').replace(/\s+/g, ' ')

/** The pages that quote the sentence for whoever sends operations. */
const QUOTE = ['docs/api.md', 'skills/superglass/run-a-factory.md']

/** Every page that tells of such a drawing. */
const TELL = [...QUOTE, 'docs/open-factory.md', 'docs/business-case.md', 'docs/scaffold.md', 'docs/design-document.md', 'docs/ARCHITECTURE.md', 'docs/mcp.md', 'skills/superglass/SKILL.md', 'SECURITY.md']

describe('the pages on a drawing in which nothing says how work runs', () => {
  it.each(QUOTE)('%s quotes the sentence of the app to the letter', (file) => {
    expect(page(file)).toContain(QUIET_LINE)
  })

  it.each(TELL)('%s tells of no mark on a drawing and of no operation that sets one', (file) => {
    expect(page(file)).not.toMatch(/not meant to run|"setFactory", "picture"|while the mark stands/)
  })
})
