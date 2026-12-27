// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { penWords } from '../freehand/penWords'
import { bundledAdvance } from '../scene/nodes/fontMetrics'
import { buildFlatDiagram } from './flat/build'
import { curvesIn, drawnInPdf } from './testing/pdfDrawn'
import { timesIn } from './testing/pdfFile'
import { penDrawing } from './testing/penNameFiles'
import { penPart } from './testing/penPart'

/*
 * A PDF is the SVG of the drawing converted: a name by the pen is curves with round ends in it, and no text.
 * The rows take names as a part by hand, which the one place does not say.
 */

vi.mock('../freehand/on', async (original) => (await import('./testing/penPart')).penPartTaken(await original<typeof import('../freehand/on')>()))

/** One text shape with that name: a text shape has no line round it, so the name is all that the pen draws. */
const named = (name: string) => penDrawing([{ id: 'sort', kind: 'text', label: name }, { id: 'on-face', kind: 'box', label: '' }])

/** How often the instructions show a text, and whether a stroke is given round ends. */
const textsShown = (content: string): number => timesIn(content, ' Tj\n') + timesIn(content, ' TJ\n')
const roundEnds = (content: string): boolean => /(^|\n)1 J\n/.test(content)

beforeEach(() => {
  penPart.taken = true
})

describe('a name by the pen in a PDF', () => {
  it('is as many curves as the pen laid cubics, with round ends, and no text is shown for it', async () => {
    const label = buildFlatDiagram(named('Sort by door')).layers[0].shapes.find((shape) => shape.id === 'sort')?.label
    const laid = (penWords(label?.lines ?? [], label?.fontSize ?? 0, 'regular', 'sort|name', bundledAdvance) ?? []).reduce((sum, line) => sum + line.cubics.length / 8, 0)
    expect(laid).toBeGreaterThan(20)
    const bare = await drawnInPdf(named(''))
    const pen = await drawnInPdf(named('Sort by door'))
    expect(curvesIn(pen) - curvesIn(bare)).toBe(laid)
    expect(roundEnds(pen)).toBe(true)
    expect(textsShown(pen)).toBe(textsShown(bare))
  })

  it('with the one place asked as it is, the name is shown as a text and adds no curve', async () => {
    penPart.taken = false
    const bare = await drawnInPdf(named(''))
    const usual = await drawnInPdf(named('Sort by door'))
    expect(curvesIn(usual)).toBe(curvesIn(bare))
    expect(textsShown(usual)).toBe(textsShown(bare) + 1)
  })
})
