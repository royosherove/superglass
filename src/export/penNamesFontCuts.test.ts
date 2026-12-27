// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ArchDocument } from '../model/types'
import { buildFlatDiagram } from './flat/build'
import { loadSvgFonts, renderFlatSvg, renderSvg, usedFontCuts } from './svg'
import { penDrawing } from './testing/penNameFiles'
import type { MadeShape } from './testing/penNameFiles'
import { penPart } from './testing/penPart'

/*
 * A saved SVG that carries its font carries a cut for a label that is printed in it, and none for a name that
 * the pen writes: such a name is strokes. A name that the pen was to write and that is printed after all keeps
 * its cut. The rows take names as a part by hand, which the one place does not say.
 */

vi.mock('../freehand/on', async (original) => (await import('./testing/penPart')).penPartTaken(await original<typeof import('../freehand/on')>()))

/** The sign for which the table of the usual letters answers no advance in a row, or none: the pen lays no name that holds it. */
const lacks = vi.hoisted(() => ({ code: -1 }))
vi.mock('../scene/nodes/fontMetrics', async (original) => {
  const real = await original<typeof import('../scene/nodes/fontMetrics')>()
  return { ...real, bundledAdvance: (code: number, variant: Parameters<typeof real.bundledAdvance>[1]) => (code === lacks.code ? undefined : real.bundledAdvance(code, variant)) }
})

const text = (id: string, label: string, style: MadeShape['style'] = {}): MadeShape => ({ id, kind: 'text', label, style })
/** A sign that the pen does not write: a name that holds it is printed. */
const E_ACUTE = String.fromCharCode(0xe9)
const rules = (svg: string): string[] => svg.match(/@font-face\{[^}]*?font-style:(\w+);font-weight:(\d+)/g) ?? []
const carried = (doc: ArchDocument): string => renderSvg(doc, { embedFont: true }).svg

/** The file as the one place, asked as it is, has it written. */
function printed(doc: ArchDocument): string {
  penPart.taken = false
  try {
    return carried(doc)
  } finally {
    penPart.taken = true
  }
}

beforeEach(async () => {
  penPart.taken = true
  lacks.code = -1
  await loadSvgFonts()
})

describe('the font cuts of a saved SVG with names by the pen', () => {
  it('a file whose every name is by the pen carries no font: it is the file that is saved without its font, to the letter', () => {
    const doc = penDrawing([text('plain', 'Sort by door', { bold: false }), text('bold', 'Weigh the trays', { bold: true }), text('slanted', 'Pack by van', { bold: false, italic: true })])
    expect(rules(printed(doc))).toHaveLength(3)
    expect(rules(carried(doc))).toEqual([])
    expect(carried(doc)).toBe(renderSvg(doc).svg)
    expect(printed(doc).length - carried(doc).length).toBeGreaterThan(50_000)
  })

  it('a file with a printed name beside the names by the pen carries the cut of the printed name alone', () => {
    const doc = penDrawing([text('plain', 'Sort by door', { bold: false }), text('slanted', 'Pack by van', { bold: false, italic: true }), text('bold', `Caf${E_ACUTE} of the yard`, { bold: true })])
    expect(rules(printed(doc))).toHaveLength(3)
    const pen = carried(doc)
    expect(rules(pen)).toHaveLength(1)
    expect(rules(pen)[0]).toBe(rules(printed(penDrawing([text('bold', `Caf${E_ACUTE} of the yard`, { bold: true })])))[0])
    expect(pen.indexOf('@font-face')).toBeLessThan(pen.indexOf('role="img"'))
  })

  it('a name that the pen was to write and does not lay is printed and keeps its cut', () => {
    const doc = penDrawing([text('quay', 'Quay of the yard', { bold: false, italic: true })])
    expect(rules(carried(doc))).toEqual([])
    lacks.code = 'y'.charCodeAt(0)
    expect(carried(doc)).not.toContain('role="img"')
    expect(rules(carried(doc))).toEqual(rules(printed(doc)))
    expect(rules(carried(doc))).toHaveLength(1)
  })

  it('a name that finds the room of its file spent is printed and keeps its cut: the writer says which labels the pen wrote', () => {
    const flat = buildFlatDiagram(penDrawing([text('one', 'Sort by door', { bold: false }), text('two', 'Weigh the trays', { bold: true })]))
    const [one, two] = flat.layers[0].shapes.map((shape) => shape.label)
    const heard: ReadonlySet<unknown>[] = []
    const hears = (byPen: ReadonlySet<unknown>): string => (heard.push(new Set(byPen)), '')
    renderFlatSvg(flat, { fontCss: hears })
    renderFlatSvg(flat, { fontCss: hears, penRoom: { left: 0 } })
    expect(heard).toEqual([new Set([one, two]), new Set()])
    expect(usedFontCuts(flat)).toEqual(new Set(['regular', 'bold']))
    expect(usedFontCuts(flat, new Set(two ? [two] : []))).toEqual(new Set(['regular']))
    expect(usedFontCuts(flat, new Set(one && two ? [one, two] : []))).toEqual(new Set())
  })

  it('with the one place asked as it is, the file with its font is written as before: a cut for each printed name', () => {
    const doc = penDrawing([text('plain', 'Sort by door', { bold: false }), text('bold', 'Weigh the trays', { bold: true })])
    expect(rules(printed(doc))).toHaveLength(2)
    expect(printed(doc).indexOf('<defs><style>')).toBe(printed(doc).indexOf('</title>') + '</title>\n  '.length)
  })
})
