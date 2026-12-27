import { beforeEach, describe, expect, it, vi } from 'vitest'
import { CUBIC } from '../freehand/line'
import { FREEHAND_NAMES, freehandLoad, freehandNames, freehandPlan } from '../freehand/on'
import { penWords } from '../freehand/penWords'
import type { ArchDocument } from '../model/types'
import { bundledAdvance } from '../scene/nodes/fontMetrics'
import { cubicsPath } from './flat/freehand'
import { toSvgPath } from './flat/path'
import { renderSvg } from './svg'
import { curvesOf, penDrawing } from './testing/penNameFiles'
import type { MadeShape } from './testing/penNameFiles'
import { penPart } from './testing/penPart'

/*
 * What the names by the pen may cost a saved file, held by counts: a long name and a drawing of many names are
 * never handed to the pen, and one written file holds no more cubics of names than the names of a drawing may
 * weigh. The rows take names as a part by hand, which the one place does not say.
 */

vi.mock('../freehand/on', async (original) => (await import('./testing/penPart')).penPartTaken(await original<typeof import('../freehand/on')>()))
vi.mock('../freehand/penWords', async (original) => {
  const real = await original<typeof import('../freehand/penWords')>()
  return { ...real, penWords: vi.fn(real.penWords) }
})

/** Twelve small letters. */
const TWELVE = 'weighandpack'
const TAB = String.fromCharCode(9)

/** How many cubics the pen lays for a name of one line. */
const weighs = (name: string): number => (penWords([name], 15, 'regular', 'made-up|name', bundledAdvance)?.[0].cubics.length ?? 0) / CUBIC

/** So many text shapes, each with the name that `nameOf` says for its place: a text has no line round it, so the drawing keeps its plan. */
function texts(count: number, nameOf: (at: number) => string): ArchDocument {
  return penDrawing(Array.from({ length: count }, (_, at): MadeShape => ({ id: `t${at}`, kind: 'text', label: nameOf(at) })))
}

/** The paths of the names by the pen in a file. */
const penPaths = (svg: string): string[] => [...svg.matchAll(/<g id="name-[^"]*" role="img">\s*<title>[^<]*<\/title>\s*<path d="([^"]*)"/g)].map((found) => found[1])
const penCurves = (svg: string): number => penPaths(svg).reduce((sum, d) => sum + curvesOf(d), 0)
const textElements = (svg: string): number => svg.match(/<text[ >]/g)?.length ?? 0

/** A sign that the pen lays as one cubic, found in the pen itself. */
const oneCubic = (): string => Array.from({ length: 94 }, (_, at) => String.fromCharCode(33 + at)).find((sign) => weighs(sign) === 1) as string

/** Names that weigh `cubics` together: as many of twelve letters as fit, and one of a sign of one cubic for the rest. */
function namesThatWeigh(cubics: number): string[] {
  const twelve = weighs(TWELVE)
  const rest = cubics % twelve
  return [...Array.from({ length: Math.floor(cubics / twelve) }, () => TWELVE), ...(rest ? [oneCubic().repeat(rest)] : [])]
}

beforeEach(() => {
  penPart.taken = true
  vi.mocked(penWords).mockClear()
  vi.mocked(freehandNames).mockClear()
})

describe('what the names by the pen may cost a saved SVG', () => {
  it('a name of 10,000 letters is written in the usual letters as without the pen, and the pen is never asked for it', () => {
    const doc = texts(1, () => 'weigh '.repeat(2000))
    const { svg } = renderSvg(doc)
    expect(vi.mocked(penWords)).toHaveBeenCalledTimes(0)
    expect(penPaths(svg)).toHaveLength(0)
    penPart.taken = false
    expect(svg).toBe(renderSvg(doc).svg)
  }, 60_000)

  it('a drawing of 20,000 names of twelve letters keeps its plan, has its names weighed once, and no name of it is by the pen', () => {
    const doc = texts(20_000, () => TWELVE)
    expect(freehandPlan(doc.settings, freehandLoad(doc))).not.toBeNull()
    const { svg } = renderSvg(doc)
    expect(vi.mocked(freehandNames)).toHaveBeenCalledTimes(1)
    expect(vi.mocked(penWords)).toHaveBeenCalledTimes(0)
    expect(penPaths(svg)).toHaveLength(0)
    expect(textElements(svg)).toBe(20_000)
  }, 240_000)

  it('20,000 names that weigh nought as the file says them and are drawn without their tab: the file holds no more cubics of names than a drawing may weigh', () => {
    const doc = texts(20_000, () => TWELVE + TAB)
    expect(freehandNames(doc)).toBe(0)
    const twelve = weighs(TWELVE)
    vi.mocked(penWords).mockClear()
    const { svg } = renderSvg(doc)
    const byPen = penPaths(svg).length
    expect(byPen).toBe(Math.floor(FREEHAND_NAMES / twelve))
    expect(penCurves(svg)).toBe(byPen * twelve)
    expect(penCurves(svg)).toBeLessThanOrEqual(FREEHAND_NAMES)
    // The name that did not fit and every name after it are in the usual letters, and the pen was asked for one name more than it wrote.
    expect(textElements(svg)).toBe(20_000 - byPen)
    expect(vi.mocked(penWords)).toHaveBeenCalledTimes(byPen + 1)
  }, 240_000)

  it('a drawing whose names weigh the most to the cubic is by the pen whole, and with one cubic more no name of it is', () => {
    const atTheBound = namesThatWeigh(FREEHAND_NAMES)
    const doc = texts(atTheBound.length, (at) => atTheBound[at])
    expect(freehandNames(doc)).toBe(FREEHAND_NAMES)
    const { svg } = renderSvg(doc)
    expect(penPaths(svg)).toHaveLength(atTheBound.length)
    expect(penCurves(svg)).toBe(FREEHAND_NAMES)
    expect(textElements(svg)).toBe(0)
    // No path of a name has more letters than its cubics at their longest: a sign, as many digits as the widest drawing has, a point and two decimals.
    const [, , width, height] = (svg.match(/viewBox="([^"]*)"/)?.[1] ?? '').split(' ').map(Number)
    const longest = -(10 ** String(Math.ceil(Math.max(width, height))).length - 0.01)
    const cubicLetters = toSvgPath(cubicsPath(new Float64Array(CUBIC).fill(longest))).length + 1
    expect(penPaths(svg).reduce((sum, d) => sum + d.length, 0)).toBeLessThanOrEqual(FREEHAND_NAMES * cubicLetters)

    expect(weighs(oneCubic())).toBe(1)
    const over = [...atTheBound, oneCubic()]
    const oneMore = texts(over.length, (at) => over[at])
    expect(freehandNames(oneMore)).toBe(FREEHAND_NAMES + 1)
    vi.mocked(penWords).mockClear()
    const heavy = renderSvg(oneMore).svg
    expect(penPaths(heavy)).toHaveLength(0)
    expect(textElements(heavy)).toBe(over.length)
    expect(vi.mocked(penWords)).toHaveBeenCalledTimes(0)
  }, 240_000)
})
