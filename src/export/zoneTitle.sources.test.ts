import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

/*
 * Where the title of a zone begins is said in one place (src/geometry/zoneTitle.ts). Held by the sources of the
 * four files that lay a title in an exported file: one that named an inset of its own, or wrote the number
 * beside a title, would say it a second time.
 */

const ROOT = fileURLToPath(new URL('../..', import.meta.url))
const textOf = (file: string): string => readFileSync(resolve(ROOT, file), 'utf8')

const FILES = ['src/export/flat/symbols.ts', 'src/export/flat/parts.ts', 'src/export/flat/pptxShapes.ts', 'src/export/glb.ts']
const AN_INSET_OF_ITS_OWN = /\b(?:ZONE_TITLE_INSET|CORNER_INSET|cornerLabelWidth)\b/
const THE_NUMBER = /(?<![\w.-])12(?![\w.])/
const OF_A_TITLE = /title|corner|inset/i

describe('the files of an export ask where the title of a zone begins', () => {
  it.each(FILES)('%s asks the one function', (file) => {
    const text = textOf(file)
    expect(text).toMatch(/import \{ (?:\w+, )*zoneTitle \} from '(?:\.\.\/)+geometry\/zoneTitle'/)
    expect(text).toMatch(/\bzoneTitle\(/)
  })

  it.each(FILES)('%s names no inset of its own and writes the number on no line of a title', (file) => {
    const lines = textOf(file).split('\n')
    expect(lines.filter((line) => AN_INSET_OF_ITS_OWN.test(line))).toEqual([])
    expect(lines.filter((line) => THE_NUMBER.test(line) && OF_A_TITLE.test(line))).toEqual([])
  })
})

/** A line that asks: a call, not the line that declares the function. */
const ASKS = /(?<!function )\bzoneTitle\(/
/** The files that ask with no radius, each with its reason. */
const NO_RADIUS: Record<string, string> = {
  'src/export/flat/pptxShapes.ts': 'the title of a zone on a slide is the own text of one rounded rectangle, which holds its text clear of its corners by itself',
}

describe('the files of an export ask where the title of a zone with round corners begins', () => {
  it.each(FILES)('%s hands the corner radius of the zone in wherever it asks, or is named with its reason', (file) => {
    const asks = textOf(file)
      .split('\n')
      .filter((line) => ASKS.test(line))
    expect(asks.length).toBeGreaterThan(0)
    const without = asks.filter((line) => !/radius/.test(line.replace(/sign(?:\?)?\.radius/g, '')))
    if (file in NO_RADIUS) expect(without).toEqual(asks)
    else expect(without).toEqual([])
  })

  it('names only files that ask, each with a reason', () => {
    for (const [file, why] of Object.entries(NO_RADIUS)) {
      expect(FILES).toContain(file)
      expect(why.length).toBeGreaterThan(20)
    }
  })
})
