import { describe, expect, it } from 'vitest'
import { bakery, cut, HEADING, headingStands, jsonBlocksOf, kindsNamed, lengthAndSteps, SAID_OF_BOUNDS, TAKEN } from '../server/testing/scriptOfPage'
import { readScript } from '../src/api/takeScript'
import type { TakeScript } from '../src/api/takeScript'
import { videoOf } from '../src/export/testing/videoOfViewport'
import { read } from '../src/testing/pages'

/**
 * What the reference of the skill says of a video made by a script, held against the code: its numbers are
 * read from the code and its example is cut out of the page and read against a drawing.
 */

const PAGE = read('skills/superglass/reference.md')

/** The paragraph on a video made by a script, with its example, as far as the rule that ends the export options. */
const PART = cut(PAGE, '\n**A video made by a script.**', '\n---\n')

describe('the paragraph of the skill on a video made by a script', () => {
  it('stands, and the row of the formats of a video leads to it', () => {
    expect(PART).not.toBe('')
    expect(PAGE.split('\n').find((row) => row.startsWith('| `mp4`, `webm`, `gif` |'))).toContain('a video made by a script')
  })

  it('says the bounds that it names with the numbers of the code', () => {
    for (const said of [SAID_OF_BOUNDS.seconds, SAID_OF_BOUNDS.gifSeconds, SAID_OF_BOUNDS.steps, SAID_OF_BOUNDS.text]) expect(PART).toContain(said)
  })

  it('names the four kinds of view command that a script takes, and no other kind', () => {
    expect(kindsNamed(PART)).toEqual(TAKEN)
  })

  it('points to the heading of docs/api.md, which stands', () => {
    expect(PART).toContain(`\`docs/api.md\`, "${HEADING}"`)
    expect(headingStands()).toBe(true)
  })

  it('has an example that reads well against its drawing, with the length and the steps that the page says', () => {
    const script = readScript(bakery(), jsonBlocksOf(PART)[0], { gif: false })
    expect(script).not.toHaveProperty('refused')
    expect(PART).toContain(`${lengthAndSteps(script as TakeScript)}.`)
  })
})

describe('the size of a video made by a script in the paragraph of the skill', () => {
  it('types the size for the command and for the tool side by side, the same sides in both, with the video that they give', () => {
    const [, wide, high] = PART.match(/`--option viewport\.width=(\d+) --option viewport\.height=(\d+)`/) ?? []
    const viewport = { width: Number(wide), height: Number(high) }
    expect(PART).toContain(`For a video in the size of a slide, ${videoOf(viewport)} pixels, add \`--option viewport.width=${wide} --option viewport.height=${high}\` / \`viewport: { width: ${wide}, height: ${high} }\` in \`options\`, beside \`script\`.`)
  })
})
