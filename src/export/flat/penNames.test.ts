import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FREEHAND_NAME_SIZE, freehandNames, nameByHand } from '../../freehand/on'
import { penWords } from '../../freehand/penWords'
import { createEdge } from '../../model/defaults'
import { documentAsDrawn, LINKED_DIAGRAM_CONCEPT } from '../../model/linkedDiagram'
import type { ArchDocument } from '../../model/types'
import { bundledAdvance } from '../../scene/nodes/fontMetrics'
import { penTextLaid } from '../../scene/nodes/penTextLaid'
import { fontVariant } from '../../scene/nodes/textFit'
import { EXACT_SET, manyShapes, underSet } from '../testing/penFiles'
import { penDrawing, TWO_ENDS } from '../testing/penNameFiles'
import type { MadeShape } from '../testing/penNameFiles'
import { penPart } from '../testing/penPart'
import { LABEL_FONT_NAME, measureTextFromTable } from '../text'
import { buildFlatDiagram } from './build'
import type { FlatOptions } from './build'
import { pathBox } from './path'
import { measurePenName } from './penNames'
import { TAB_ROLE } from './symbols'
import type { FlatLabel } from './types'

/* The names that the flat drawing gives to the pen. */

vi.mock('../../freehand/on', async (original) => (await import('../testing/penPart')).penPartTaken(await original<typeof import('../../freehand/on')>()))

/** The label of a shape or of a connector of the flat drawing, by its id. */
function labelOf(doc: ArchDocument, id: string, options?: FlatOptions): FlatLabel | null | undefined {
  return buildFlatDiagram(doc, options)
    .layers.flatMap((layer) => [...layer.shapes, ...layer.connectors])
    .find((drawn) => drawn.id === id)?.label
}

/** The label with every name printed. */
function printed(doc: ArchDocument, id: string, options?: FlatOptions): FlatLabel | null | undefined {
  penPart.taken = false
  try {
    return labelOf(doc, id, options)
  } finally {
    penPart.taken = true
  }
}

beforeEach(() => {
  penPart.taken = true
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('which names the flat drawing gives to the pen', () => {
  it.each<[string, MadeShape]>([
    ['the name on the face of a box', { id: 'on-face', kind: 'box', label: 'Weigh the trays' }],
    ['the name under a picture shape', { id: 'under', kind: 'person', label: 'Night porter' }],
    ['the bold title of a zone', { id: 'yard', kind: 'zone', label: 'Goods yard' }],
    ['a text shape', { id: 'free', kind: 'text', label: 'Vans leave at six' }],
  ])('%s says the seed text of its shape', (_, shape) => {
    expect(labelOf(penDrawing([shape]), shape.id)?.penSeed).toBe(`${shape.id}|name`)
    expect(printed(penDrawing([shape]), shape.id)?.penSeed).toBeUndefined()
  })

  it('the label of a connector says the seed text of its connector', () => {
    const doc = penDrawing(TWO_ENDS, [createEdge({ id: 'hands', source: 'porter', target: 'clerk', label: 'hands over' })])
    expect(labelOf(doc, 'hands')?.penSeed).toBe('hands|name')
    expect(printed(doc, 'hands')?.penSeed).toBeUndefined()
  })

  it('a name and a label whose accents come after their letters are those of one sign a letter, and the drawing keeps its words', () => {
    const cafe = `Caf${String.fromCharCode(233)}`
    const drawn = (label: string) => penDrawing([{ id: 'cafe', kind: 'box', label }, ...TWO_ENDS], [createEdge({ id: 'hands', source: 'porter', target: 'clerk', label })])
    const apart = drawn(cafe.normalize('NFD'))
    for (const id of ['cafe', 'hands']) {
      expect(labelOf(apart, id)?.penSeed).toBe(`${id}|name`)
      expect(labelOf(apart, id)).toEqual(labelOf(drawn(cafe), id))
      expect(printed(apart, id)?.text).toBe(cafe.normalize('NFD'))
    }
    expect(apart.nodes.cafe.label).toBe(cafe.normalize('NFD'))
  })

  it.each<[string, MadeShape]>([
    ['in the monospace font', { id: 'mono', kind: 'box', label: 'bay_04', style: { font: 'mono' } }],
    ['of a note', { id: 'note', kind: 'note', label: 'Ask the yard before nine' }],
    ['of two inks', { id: 'inks', kind: 'box', label: 'const trays = 4', style: { inks: 'code' } }],
    ['with a sign that the pen does not write', { id: 'prime', kind: 'box', label: `Caf${String.fromCharCode(8242)}` }],
    ['of 201 inked signs', { id: 'long', kind: 'text', label: 'a'.repeat(201) }],
    ['set under the least size', { id: 'small', kind: 'box', label: 'Weigh', style: { fontSize: 11 } }],
    ['shrunk under the least size', { id: 'shrunk', kind: 'box', label: 'Weigh and label every tray of the morning twice', size: { width: 80, depth: 40 } }],
  ])('a name %s says no seed text and is the label of today, field by field', (_, shape) => {
    const doc = penDrawing([shape])
    const label = labelOf(doc, shape.id)
    expect(label).toBeTruthy()
    expect(label?.penSeed).toBeUndefined()
    expect(label).toEqual(printed(doc, shape.id))
  })

  it('a shape that is drawn with a line of its link under its name says no seed text, in the drawing as it is kept and as it is drawn, and weighs the same in both', () => {
    const doc = penDrawing([{ id: 'plan', kind: 'box', label: 'Yard plan' }, ...TWO_ENDS])
    doc.nodes.plan = { ...doc.nodes.plan, concept: LINKED_DIAGRAM_CONCEPT, linkedDiagram: 'yard.superglass.json' }
    const drawn = documentAsDrawn(doc, new Map([['yard', 'The whole of the yard']]))
    expect(drawn.nodes.plan.label).toContain('\n')
    for (const one of [doc, drawn]) {
      expect(labelOf(one, 'plan')?.penSeed).toBeUndefined()
      expect(labelOf(one, 'plan')).toEqual(printed(one, 'plan'))
      expect(labelOf(one, 'porter')?.penSeed).toBe('porter|name')
    }
    expect(freehandNames(drawn)).toBe(freehandNames(doc))
  })

  it.each<[string, string, number, number, boolean]>([
    ['40 lines is the pen\'s', Array.from({ length: 40 }, () => 'w').join(' '), 9, 40, true],
    ['41 lines keeps the usual letters', Array.from({ length: 41 }, () => 'w').join(' '), 9, 41, false],
    ['32 lines, in one word of 190 letters, is the pen\'s', 'w'.repeat(190), 105, 32, true],
  ])('a name that its room breaks into %s, as on the stage', (_, label, width, lines, byPen) => {
    const written = labelOf(penDrawing([{ id: 'narrow', kind: 'text', label, size: { width, depth: 40 } }]), 'narrow')
    expect(written?.lines).toHaveLength(lines)
    expect(written?.penSeed).toBe(byPen ? 'narrow|name' : undefined)
    const asked = { text: label, fontSize: written?.fontSize ?? 0, bold: false, italic: false, maxWidth: written?.maxWidth ?? 0, anchorX: 'center', anchorY: 'middle', shapeId: 'narrow' } as const
    expect(penTextLaid(asked) !== null).toBe(byPen)
  })

  it('the rows of two inks and of a shrunk name hold what they say', () => {
    expect(labelOf(penDrawing([{ id: 'inks', kind: 'box', label: 'const trays = 4', style: { inks: 'code' } }]), 'inks')?.inks).toBeDefined()
    const shrunk = labelOf(penDrawing([{ id: 'shrunk', kind: 'box', label: 'Weigh and label every tray of the morning twice', size: { width: 80, depth: 40 } }]), 'shrunk')
    expect(shrunk?.shrunk).toBe(true)
    expect(shrunk?.fontSize).toBeLessThan(FREEHAND_NAME_SIZE)
  })

  it('under another set and under a writer of exact lines no label says a seed text, and each is the label of today', () => {
    const doc = penDrawing([{ id: 'on-face', kind: 'box', label: 'Weigh the trays' }, ...TWO_ENDS], [createEdge({ id: 'hands', source: 'porter', target: 'clerk', label: 'hands over' })])
    for (const id of ['on-face', 'hands']) {
      const exactSet = underSet(doc, EXACT_SET)
      expect(labelOf(exactSet, id)?.penSeed).toBeUndefined()
      expect(labelOf(exactSet, id)).toEqual(printed(exactSet, id))
      expect(labelOf(doc, id, { lines: 'exact' })?.penSeed).toBeUndefined()
      expect(labelOf(doc, id, { lines: 'exact' })).toEqual(printed(doc, id, { lines: 'exact' }))
    }
  })
})

describe('a pen name is measured by the table always', () => {
  /** A stand-in for a page whose canvas measures every line twice as wide as the table of the regular cut. */
  function canvasTwiceAsWide(): void {
    vi.stubGlobal('document', {
      fonts: { check: () => true, forEach: (each: (face: { family: string }) => void) => each({ family: LABEL_FONT_NAME }) },
      createElement: () => ({ getContext: () => ({ font: '', measureText: (text: string) => ({ width: 2 * measureTextFromTable(text, 100) }) }) }),
    })
  }

  it('a canvas that measures twice the width moves a printed name and not one number of a pen name', () => {
    const shapes: MadeShape[] = [{ id: 'under', kind: 'person', label: 'Night porter' }, { id: 'on-face', kind: 'box', label: 'Weigh the trays of the morning' }, ...TWO_ENDS]
    const doc = penDrawing(shapes, [createEdge({ id: 'hands', source: 'porter', target: 'clerk', label: 'hands over' })])
    const ids = ['under', 'on-face', 'hands']
    const before = { pen: ids.map((id) => labelOf(doc, id)), printed: ids.map((id) => printed(doc, id)) }
    canvasTwiceAsWide()
    expect(ids.map((id) => labelOf(doc, id))).toEqual(before.pen)
    const moved = ids.map((id) => printed(doc, id))
    // Twice as wide where the name keeps its lines; the name on a face is broken and shrunk otherwise.
    for (const at of [0, 2]) expect(moved[at]?.width).toBeCloseTo(2 * (before.printed[at]?.width ?? 0), 6)
    expect(moved[1]?.lines).not.toEqual(before.printed[1]?.lines)
  })

  it.each([
    [false, false],
    [true, false],
    [false, true],
    [true, true],
  ])('bold %s, slanted %s: every line is as wide as the pen lays it, and the label as wide as its widest line', (bold, italic) => {
    const lines = ['Weigh the trays', 'of the morning, twice']
    const laid = penWords(lines, 15, fontVariant(bold, italic), 'made-up|name', bundledAdvance)
    expect(laid).toHaveLength(2)
    laid?.forEach((line, at) => expect(Math.abs(line.width - measurePenName(lines[at], 15, bold, italic))).toBeLessThan(1e-6))
    const label = labelOf(penDrawing([{ id: 'words', kind: 'text', label: lines.join('\n'), style: { bold, italic } }]), 'words')
    expect(label?.penSeed).toBe('words|name')
    expect(label?.lines).toEqual(lines)
    const widths = penWords(label?.lines ?? [], label?.fontSize ?? 0, fontVariant(bold, italic), 'words|name', bundledAdvance)?.map((line) => line.width) ?? []
    expect(Math.abs((label?.width ?? 0) - Math.max(...widths))).toBeLessThan(1e-6)
  })

  it('the tab under the title of a zone is as much wider than its title by the pen as by the usual letters', () => {
    const doc = penDrawing([{ id: 'bay', kind: 'zone', label: 'Loading bay', style: { titleAs: 'tab' } }])
    const tabOver = (taken: boolean): number => {
      penPart.taken = taken
      const shape = buildFlatDiagram(doc).layers[0].shapes[0]
      const tab = pathBox(shape.parts.find((part) => part.role === TAB_ROLE)?.path ?? [])
      expect(tab).not.toBeNull()
      expect(shape.label?.penSeed === undefined).toBe(!taken)
      return (tab?.maxX ?? 0) - (tab?.minX ?? 0) - (shape.label?.width ?? 0)
    }
    expect(tabOver(true)).toBeCloseTo(tabOver(false), 6)
  })
})

describe('what the names of a drawing cost the flat drawing', () => {
  it('a drawing of 500 names has its names weighed once and asks the one place at the most twice a name', () => {
    const doc = manyShapes(500, 'box', 160)
    vi.mocked(freehandNames).mockClear()
    vi.mocked(nameByHand).mockClear()
    const flat = buildFlatDiagram(doc)
    expect(flat.layers[0].shapes.filter((shape) => shape.label?.penSeed === `${shape.id}|name`)).toHaveLength(500)
    expect(vi.mocked(freehandNames)).toHaveBeenCalledTimes(1)
    expect(vi.mocked(nameByHand).mock.calls.length).toBeLessThanOrEqual(1000)
  })
})
