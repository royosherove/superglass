import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

/*
 * Where the title of a zone begins is said in one place (src/geometry/zoneTitle.ts). Held by the sources of the
 * files that lay a title on the stage, or reckon the room of one there: one that named an inset of its own, or
 * wrote the number beside a title, would say it a second time.
 */

const ROOT = fileURLToPath(new URL('../../..', import.meta.url))
const textOf = (file: string): string => readFileSync(resolve(ROOT, file), 'utf8')

/** The files that ask the function itself. */
const ASK = ['src/scene/nodes/labelLayout.ts', 'src/ui/putIn/reach.ts', 'src/geometry/copyBeside.ts', 'src/scene/interaction/zones.ts']
/** The files that draw a title where the stage's one reading of the function says (`cornerTitle` of labelLayout.ts). */
const DRAW = ['src/scene/nodes/NodeLabel.tsx', 'src/scene/overlay/labelFrame.ts', 'src/scene/names/ShapeNames.tsx']
const AN_INSET_OF_ITS_OWN = /\b(?:TITLE_INSET|CORNER_INSET|cornerLabelWidth)\b/
const THE_NUMBER = /(?<![\w.-])12(?![\w.])/
const OF_A_TITLE = /title|corner|inset/i

describe('the stage asks where the title of a zone begins', () => {
  it.each(ASK)('%s asks the one function', (file) => {
    const text = textOf(file)
    expect(text).toMatch(/import \{[^}]*\bzoneTitle\b[^}]*\} from '(?:\.\.?\/)+(?:geometry\/)?zoneTitle'/)
    expect(text).toMatch(/\bzoneTitle\(/)
  })

  it.each(DRAW)('%s lays the title by the reading of the stage', (file) => {
    const text = textOf(file)
    expect(text).toMatch(/\bcornerTitle\b[^}]*\} from '(?:\.\.?\/)+(?:nodes\/)?labelLayout'/)
    expect(text).toMatch(/\bcornerTitle\(/)
  })

  it.each([...ASK, ...DRAW].filter((file) => file !== 'src/scene/nodes/labelLayout.ts'))('%s names no inset of its own', (file) => {
    expect(textOf(file).split('\n').filter((line) => AN_INSET_OF_ITS_OWN.test(line))).toEqual([])
  })

  it.each([...ASK, ...DRAW])('%s writes the number on no line of a title', (file) => {
    expect(textOf(file).split('\n').filter((line) => THE_NUMBER.test(line) && OF_A_TITLE.test(line))).toEqual([])
  })
})
