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

/** The files of the stage that ask where a title lies: the function itself, or the reading of the stage. */
const ROUND = [...ASK, ...DRAW, 'src/scene/cornerMarks/zoneSignRules.ts']
/** A line that asks: a call, not the line that declares the function. */
const ASKS = /(?<!function )\b(?:zoneTitle|cornerTitle)\(/
/** The lines that ask with no radius, each by its words and with its reason. */
const NO_RADIUS: ReadonlyArray<{ file: string; line: string; why: string }> = [
  { file: 'src/scene/nodes/labelLayout.ts', line: 'export const CORNER_INSET = zoneTitle({ width: 0, fontSize: 0 }).north', why: 'it reads how far under the north edge a title lies, which no radius moves' },
  { file: 'src/scene/nodes/labelLayout.ts', line: 'return cornerTitle(size, fontSize).width', why: 'the width of a title in a zone with the corners of its kind' },
  { file: 'src/geometry/copyBeside.ts', line: "const title = zone.label.trim() === '' ? 0 : zoneTitle({ width: zone.size.width, fontSize }).north + fontSize * LINE_HEIGHT", why: 'it reads how far under the north edge a title lies, which no radius moves' },
]

describe('the stage asks where the title of a zone with round corners begins', () => {
  it.each(ROUND)('%s hands the corner radius of the zone in wherever it asks, or the line is named with its reason', (file) => {
    const named = NO_RADIUS.filter((one) => one.file === file).map((one) => one.line)
    const asks = textOf(file)
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => ASKS.test(line))
    expect(asks.length).toBeGreaterThan(0)
    expect(asks.filter((line) => !/radius/i.test(line) && !named.includes(line))).toEqual([])
  })

  it('names no line that the sources no longer hold, and gives each a reason', () => {
    for (const { file, line, why } of NO_RADIUS) {
      expect(textOf(file), `${file}: ${line}`).toContain(line)
      expect(why.length).toBeGreaterThan(20)
    }
  })
})
