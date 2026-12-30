import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { describeDocument } from './outline'
import { cut, gradient, lineOf, settingsLine, SLATE, STRAW, yard } from './testing/kilnYard'

/**
 * What the two pages say of cut corners and of a gradient of the canvas in the outline: each page says both
 * sentences under its heading of the outline, and the outline says the words that they quote.
 */

const read = (file: string): string => readFileSync(fileURLToPath(new URL(`../../${file}`, import.meta.url)), 'utf8')

/** Each page with the heading of the part that tells the outline. */
const PAGES: Array<[file: string, heading: string]> = [
  ['docs/api.md', '## The outline'],
  ['skills/superglass/read-an-outline.md', '## Reading a diagram: the outline'],
]

/** The sentence of a page for the line of a shape whose corners are cut. */
const CORNERS_SAID = 'A line of a shape that says `corners cut` tells that the `corner` of the `style` of the shape says cut in the drawing file: a box, a rounded box or a zone that has a corner radius is drawn with its corners cut straight instead of round, and no other shape draws a cut.'

/** The sentence of a page for the line of the settings of a canvas that draws a gradient. */
const CANVAS_SAID =
  'Where the canvas draws a gradient, the line `Settings:` says it right after the background, as in `canvas gradient #204060 into #e0c080 rightward`: the first colour runs into the second `downward`, `rightward`, `upward` or `leftward`, and the background is the middle of the two colours.'

/** The part of a page under a heading, up to the next heading of its rank. */
function partOf(file: string, heading: string): string {
  return read(file).split(/^(?=## )/m).find((candidate) => candidate.startsWith(`${heading}\n`)) ?? ''
}

/** What a sentence quotes between its first pair of marks that begins with this word. */
const quoted = (sentence: string, begins: string): string => sentence.match(new RegExp(`\`(${begins}[^\`]*)\``))?.[1] ?? ''

describe('the pages on cut corners and a gradient of the canvas in the outline', () => {
  it.each(PAGES)('%s says what a line of a shape that says corners cut means', (file, heading) => {
    expect(partOf(file, heading)).toContain(CORNERS_SAID)
  })

  it.each(PAGES)('%s says what the line of the settings says of a gradient of the canvas', (file, heading) => {
    expect(partOf(file, heading)).toContain(CANVAS_SAID)
  })

  it('the outline says the words that the two sentences quote', () => {
    const drawn = gradient(cut(yard(), 'kiln'), { from: SLATE, to: STRAW, direction: 'right' })
    const outline = describeDocument(drawn)
    expect(lineOf(outline, 'kiln')).toMatch(new RegExp(`, ${quoted(CORNERS_SAID, 'corners')}$`))
    expect(settingsLine(outline)).toContain(`background ${drawn.settings.background}, ${quoted(CANVAS_SAID, 'canvas gradient')}, `)
  })

  it.each(['downward', 'rightward', 'upward', 'leftward'])('the outline says %s for one of the four directions', (word) => {
    const said = (['down', 'right', 'up', 'left'] as const).map((direction) => settingsLine(describeDocument(gradient(yard(), { from: SLATE, to: STRAW, direction }))))
    expect(said.filter((line) => line.includes(` ${word}, `))).toHaveLength(1)
    expect(CANVAS_SAID).toContain(`\`${word}\``)
  })
})
