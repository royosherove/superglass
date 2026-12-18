// @vitest-environment jsdom
import JSZip from 'jszip'
import { describe, expect, it, vi } from 'vitest'
import { CLASSIC_THEME } from '../art/registry'
import { createDocument, createNode, KINDS } from '../model/defaults'
import { STATE_MAX_LENGTH } from '../model/shapeState'
import type { ArchDocument, ShapeKind } from '../model/types'
import { buildFlatDiagram, shapeExtent } from './flat/build'
import { drawnOnPages, heldByDiagrams } from './flat/drawn'
import { FREEHAND_ROLE } from './flat/freehand'
import type { FlatShape } from './flat/types'
import { buildPptx, heldByDeck } from './pptx'
import { heldBySvg, renderSvg } from './svg'
import { curvesIn, drawnInPdf } from './testing/pdfDrawn'

/*
 * A shape with a state wears the mark of that state at its bottom left in an SVG, and in a PDF, which is the
 * SVG converted. A drawing with no state is drawn as it was.
 */

// A stand-in of the shipped sets: Quill says that its lines are drawn by hand.
vi.mock('../art/shippedSets', async (original) => ({ ...(await original<typeof import('../art/shippedSets')>()), FREEHAND_SETS: new Set(['quill']) }))

const kinds = Object.keys(KINDS) as ShapeKind[]

/** One shape of a kind, with a state or with none. */
function drawing(kind: ShapeKind, state?: string, theme: string = CLASSIC_THEME): ArchDocument {
  const doc = createDocument('States')
  doc.settings.shapeTheme = theme
  doc.nodes.one = { ...createNode({ id: 'one', kind, layerId: doc.layers[0].id, label: 'One' }), ...(state !== undefined && { state }) }
  return doc
}

const shapeOf = (doc: ArchDocument): FlatShape => buildFlatDiagram(doc, { states: true }).layers[0].shapes[0]

/** The groups of an SVG that are the mark of a state. */
function marksIn(svg: string): Element[] {
  const parsed = new DOMParser().parseFromString(svg, 'image/svg+xml')
  expect(parsed.querySelector('parsererror')).toBeNull()
  return [...parsed.querySelectorAll('[data-state]')]
}

describe('the mark of a state in an SVG and a PDF', () => {
  it.each(kinds)('draws a %s with no state as it was: no mark, nothing of a state in its SVG, counted once', (kind) => {
    const doc = drawing(kind)
    expect(shapeOf(doc)).not.toHaveProperty('marks')
    const { svg } = renderSvg(doc)
    expect(svg).not.toContain('data-state')
    expect(svg).not.toContain('State:')
    expect(drawnOnPages([buildFlatDiagram(doc, { states: true })])).toBe(1)
    expect(heldByDiagrams(doc, undefined, false, true)).toBe(1)
  })

  it('has a row for each of the sixteen kinds', () => {
    expect(kinds).toHaveLength(16)
  })

  it.each(kinds)('seats the mark of a %s at its bottom left, 14 to 20 across, with a title that says its state', (kind) => {
    const doc = drawing(kind, 'planned')
    const shape = shapeOf(doc)
    expect(shape.marks).toHaveLength(1)
    const [mark] = shape.marks ?? []
    expect(mark).toMatchObject({ role: 'state', form: 'planned', word: 'planned', says: 'State: planned' })
    expect(mark.x).toBeLessThan(0)
    expect(mark.y).toBeGreaterThan(0)
    expect(mark.radius * 2).toBeGreaterThanOrEqual(14)
    expect(mark.radius * 2).toBeLessThanOrEqual(20)
    expect(mark.parts.map((part) => part.role)).toEqual(['plate', 'form'])
    // The mark is part of what the shape draws: the page leaves room for it.
    const whole = shapeExtent(shape)
    expect(whole.minX).toBeLessThanOrEqual(shape.cx + mark.x - mark.radius)
    expect(whole.maxY).toBeGreaterThanOrEqual(shape.cy + mark.y + mark.radius)
    const groups = marksIn(renderSvg(doc).svg)
    expect(groups).toHaveLength(1)
    expect(groups[0].getAttribute('data-state')).toBe('planned')
    expect(groups[0].querySelector('title')?.textContent).toBe('State: planned')
    expect(groups[0].querySelectorAll('path')).toHaveLength(2)
    // It is drawn inside the group of its shape, after the shape's own lines.
    expect(groups[0].parentElement?.getAttribute('data-id')).toBe('one')
  })

  it('draws a different form for each ready word and for a word of one\'s own, in the same two tones', () => {
    const forms = ['planned', 'built', 'tested', 'open', 'closed', 'in review'].map((state) => (shapeOf(drawing('box', state)).marks ?? [])[0])
    expect(forms.map((mark) => mark.form)).toEqual(['planned', 'built', 'tested', 'open', 'closed', 'other'])
    expect(new Set(forms.map((mark) => JSON.stringify(mark.parts[1].path))).size).toBe(6)
    for (const mark of forms) expect(mark.parts.map((part) => [part.fill, part.stroke])).toEqual(forms[0].parts.map((part) => [part.fill, part.stroke]))
    // The same on a fill of any colour and on a dark page.
    const dark = drawing('box', 'built')
    dark.settings.background = '#101216'
    dark.nodes.one.style = { ...dark.nodes.one.style, fill: '#3d6dff' }
    expect((shapeOf(dark).marks ?? [])[0].parts).toEqual(forms[1].parts)
  })

  it('counts each mark as one more thing drawn, before the drawing is built and on its pages alike', () => {
    const doc = drawing('box', 'built')
    doc.nodes.two = createNode({ id: 'two', layerId: doc.layers[0].id, x: 400 })
    // Two shapes, the mark of one and the one row of the key of the states.
    expect(drawnOnPages([buildFlatDiagram(doc, { states: true })])).toBe(4)
    expect(heldByDiagrams(doc, undefined, false, true)).toBe(4)
  })

  it('writes no mark on a shape that is too small for one of 14: nothing of its state in the SVG, and it counts once', () => {
    const sized = (side: number): ArchDocument => {
      const doc = drawing('box', 'built')
      doc.nodes.one.size = { ...doc.nodes.one.size, width: 120, depth: side }
      return doc
    }
    const small = sized(27)
    expect(shapeOf(small)).not.toHaveProperty('marks')
    expect(renderSvg(small).svg).not.toContain('data-state')
    expect(drawnOnPages([buildFlatDiagram(small, { states: true })])).toBe(1)
    expect(heldByDiagrams(small, undefined, false, true)).toBe(1)
    // With room for it the mark is 14 across, and no smaller on any shape.
    const least = sized(28)
    expect((shapeOf(least).marks ?? [])[0].radius).toBe(7)
    // The shape, its mark and the row of its state in the key.
    expect(heldByDiagrams(least, undefined, false, true)).toBe(3)
  })

  it('keeps the mark exact under a set that draws lines by hand: the pen draws the line of the shape alone', () => {
    const exact = shapeOf(drawing('box', 'tested'))
    const byHand = shapeOf(drawing('box', 'tested', 'quill'))
    expect(byHand.parts.some((part) => part.role === FREEHAND_ROLE)).toBe(true)
    expect(exact.parts.some((part) => part.role === FREEHAND_ROLE)).toBe(false)
    expect(byHand.marks).toEqual(exact.marks)
  })

  it('writes a word of a stranger as text alone, on one line and cut where a state ends, in the title and in the attribute', () => {
    // A mark that turns the text, then a tag's opening, a quotation mark and an ampersand, by their numbers.
    const hostile = [0x202e, 0x3c, 0x73, 0x76, 0x67, 0x3e, 0x22, 0x26, 0x0a].map((code) => String.fromCodePoint(code)).join('') + 'z'.repeat(40)
    const said = String.fromCodePoint(0x3c, 0x73, 0x76, 0x67, 0x3e, 0x22, 0x26) + ' ' + 'z'.repeat(STATE_MAX_LENGTH - 8)
    const { svg } = renderSvg(drawing('box', hostile))
    const groups = marksIn(svg)
    expect(groups).toHaveLength(1)
    expect(groups[0].getAttribute('data-state')).toBe(said)
    expect(groups[0].querySelector('title')?.textContent).toBe(`State: ${said}`)
    // Nothing of the word became an element or an attribute of the file.
    expect(groups[0].children).toHaveLength(3)
    expect(groups[0].getAttributeNames().sort()).toEqual(['data-state', 'id'])
    expect(svg).not.toContain(String.fromCodePoint(0x202e))
  })

  it('draws the mark in a PDF on the shape and in the key of the states: a plate and a disc each, sixteen curves more', async () => {
    const without = curvesIn(await drawnInPdf(drawing('box')))
    const withState = curvesIn(await drawnInPdf(drawing('box', 'built')))
    expect(withState - without).toBe(16)
  })
})

describe('a writer that draws no state: the slides', () => {
  /** Three shapes of three kinds, each with a state. */
  function drawingOfThree(): ArchDocument {
    const doc = createDocument('States')
    ;(['box', 'diamond', 'zone'] as const).forEach((kind, at) => {
      doc.nodes[`s${at}`] = { ...createNode({ id: `s${at}`, kind, layerId: doc.layers[0].id, label: `S${at}`, x: at * 300 }), state: 'built' }
    })
    return doc
  }

  /** The same drawing with no state on any shape. */
  function withNoState(doc: ArchDocument): ArchDocument {
    const bare = structuredClone(doc)
    for (const node of Object.values(bare.nodes)) delete node.state
    return bare
  }

  /** Every file of a deck but the one that says when it was made, by its name. */
  async function filesOf(doc: ArchDocument): Promise<Record<string, string>> {
    const zip = await JSZip.loadAsync(await (await buildPptx(doc)).arrayBuffer())
    const names = Object.keys(zip.files).filter((name) => !zip.files[name].dir && name !== 'docProps/core.xml')
    return Object.fromEntries(await Promise.all(names.map(async (name) => [name, await zip.files[name].async('string')] as const)))
  }

  it('builds the pages of a writer that draws no state without marks: no mark on a shape, the bounds of the drawing with none', () => {
    const doc = drawingOfThree()
    const page = buildFlatDiagram(doc)
    for (const shape of page.layers[0].shapes) expect(shape).not.toHaveProperty('marks')
    expect(page).toEqual(buildFlatDiagram(withNoState(doc)))
    expect(buildFlatDiagram(doc, { states: true }).bounds).not.toEqual(page.bounds)
  })

  it('writes the deck of a drawing with states as the deck of the same drawing with none, file for file', async () => {
    const doc = drawingOfThree()
    const files = await filesOf(doc)
    expect(Object.keys(files).some((name) => /^ppt\/slides\/slide\d+\.xml$/.test(name))).toBe(true)
    expect(files).toEqual(await filesOf(withNoState(doc)))
  })

  it('holds for a deck what the drawing holds with no state, and for an SVG a mark and a row of the key more', () => {
    const doc = drawingOfThree()
    expect(heldByDeck(doc)).toBe(heldByDeck(withNoState(doc)))
    expect(heldBySvg(doc)).toBe(heldBySvg(withNoState(doc)) + 3 + 1)
  })
})
