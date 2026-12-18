// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { CLASSIC_THEME } from '../art/registry'
import { createDocument, createLayer, createNode } from '../model/defaults'
import { STATE_MAX_LENGTH } from '../model/shapeState'
import type { ArchDocument } from '../model/types'
import { buildFlatDiagram, DEFAULT_PADDING, isolateLayer, shapeExtent } from './flat/build'
import { drawnOnPages, heldByDiagrams } from './flat/drawn'
import { FREEHAND_ROLE } from './flat/freehand'
import { KEY_TITLE } from './flat/key'
import { readableParts } from './flat/parts'
import { gridDocument } from './flat/testDiagrams'
import type { FlatDiagram, FlatKey } from './flat/types'
import { renderSvg, usedFontCuts } from './svg'
import { drawnInPdf } from './testing/pdfDrawn'

/*
 * An SVG, and a PDF, which is the SVG converted, carry a small key under the drawing at the left: the title
 * States and a row for each state that the page shows, with the mark, the state and how many shapes have it.
 * A drawing with no state is written as it was.
 */

// A stand-in of the shipped sets: Quill says that its lines are drawn by hand.
vi.mock('../art/shippedSets', async (original) => ({ ...(await original<typeof import('../art/shippedSets')>()), FREEHAND_SETS: new Set(['quill']) }))

/** Shapes in a row on the first layer, each with the state at its place, or with none where that is undefined. */
function drawing(states: readonly (string | undefined)[], theme: string = CLASSIC_THEME): ArchDocument {
  const doc = createDocument('Line')
  doc.settings.shapeTheme = theme
  states.forEach((state, at) => {
    doc.nodes[`s${at}`] = { ...createNode({ id: `s${at}`, layerId: doc.layers[0].id, label: `S${at}`, x: at * 230 }), ...(state !== undefined && { state }) }
  })
  return doc
}

/** Shapes in rows of `across` on the first layer, each with the state at its place: a drawing as wide as that many shapes. */
function drawingOf(across: number, states: readonly string[]): ArchDocument {
  const doc = createDocument('Block')
  states.forEach((state, at) => {
    doc.nodes[`s${at}`] = { ...createNode({ id: `s${at}`, layerId: doc.layers[0].id, label: `S${at}`, x: (at % across) * 230, z: Math.floor(at / across) * 150 }), state }
  })
  return doc
}

const keyed = (doc: ArchDocument, padding?: number): FlatDiagram => buildFlatDiagram(doc, { states: true, padding })

/** The key of a page that has one. */
function keyOf(page: FlatDiagram): FlatKey {
  expect(page.states).toBeDefined()
  return page.states as FlatKey
}

/** A number to six places: what is left of it when a sum has moved it by a hair. */
const settled = (value: number): number => Number(value.toFixed(6))

/** Every line and every text of a key, counted from the upper left corner of the key: what stays when the key is moved. */
function fromItsCorner(key: FlatKey) {
  const moved = <P extends object>(point: P): P =>
    Object.fromEntries(Object.entries(point).map(([name, value]) => [name, typeof value !== 'number' ? value : settled(value - (name.startsWith('x') ? key.x : key.y))])) as P
  return {
    size: [settled(key.width), settled(key.height)],
    texts: [key.title, ...key.rows.map((row) => row.label)].map(({ x, y, ...words }) => ({ ...moved({ x, y }), ...words })),
    marks: key.rows.map((row) => row.parts.map((part) => ({ ...part, path: part.path.map(moved) }))),
  }
}

/** The rows of a key as the state and how many. */
const rowsOf = (page: FlatDiagram): [string, number][] => keyOf(page).rows.map((row) => [row.word, row.count])

const bottomOf = ({ bounds }: FlatDiagram): number => bounds.y + bounds.height

/** The group of an SVG that is the key of the states, where it has one. */
function keyIn(svg: string): Element | null {
  const parsed = new DOMParser().parseFromString(svg, 'image/svg+xml')
  expect(parsed.querySelector('parsererror')).toBeNull()
  return parsed.querySelector('[data-key="states"]')
}

const twelveOfOnesOwn = Array.from({ length: 12 }, (_, at) => `own ${String.fromCodePoint(0x61 + at)}`)

describe('the key of the states under a drawing', () => {
  it('builds and writes a drawing with no state as it was: no key on the page, none in the SVG, nothing more counted', () => {
    const doc = drawing([undefined, undefined])
    expect(keyed(doc)).toEqual(buildFlatDiagram(doc))
    expect(renderSvg(doc).svg).not.toContain('data-key')
    expect(drawnOnPages([keyed(doc)])).toBe(2)
    expect(heldByDiagrams(doc, undefined, false, true)).toBe(2)
  })

  it('lays the key under the drawing at its left edge, inside the bounds of the page', () => {
    const doc = drawing(['planned', 'built', undefined])
    const page = keyed(doc)
    const key = keyOf(page)
    const extents = page.layers[0].shapes.map(shapeExtent)
    // Its left edge is the left edge of what the shapes draw, and it begins under the lowest of them.
    expect(key.x).toBeCloseTo(Math.min(...extents.map((extent) => extent.minX)))
    expect(key.y).toBeGreaterThan(Math.max(...extents.map((extent) => extent.maxY)))
    expect(page.bounds.x).toBeCloseTo(key.x - DEFAULT_PADDING)
    expect(bottomOf(page)).toBeCloseTo(key.y + key.height + DEFAULT_PADDING)
    // The shapes stand where they stand on the page of a writer that draws no state.
    expect(page.layers[0].shapes.map(({ marks: _worn, ...shape }) => shape)).toEqual(buildFlatDiagram(doc).layers[0].shapes)
    expect(key.x + key.width).toBeLessThanOrEqual(page.bounds.x + page.bounds.width - DEFAULT_PADDING)
  })

  it('widens the page of a narrow drawing so that a long state lies inside it', () => {
    const doc = drawing(['w'.repeat(STATE_MAX_LENGTH)])
    const page = keyed(doc)
    const key = keyOf(page)
    expect(page.bounds.width).toBeCloseTo(key.width + 2 * DEFAULT_PADDING)
    expect(key.width).toBeGreaterThan(doc.nodes.s0.size.width)
  })

  it('keeps no room round the key on a page that keeps none round its drawing', () => {
    const page = keyed(drawing(['built']), 0)
    const key = keyOf(page)
    expect(key.x).toBe(page.bounds.x)
    expect(bottomOf(page)).toBeCloseTo(key.y + key.height)
  })

  it('has a row for each state: the ready words in their order, then the others from A to Z, as the first shape writes each, with how many', () => {
    const page = keyed(drawing(['zeta', 'built', 'Planned', ' planned', undefined, 'built', 'alpha']))
    expect(rowsOf(page)).toEqual([
      ['Planned', 2],
      ['built', 2],
      ['alpha', 1],
      ['zeta', 1],
    ])
    const key = keyOf(page)
    expect(key.title.text).toBe(KEY_TITLE)
    expect(key.rows.map((row) => row.label.text)).toEqual(['Planned (2)', 'built (2)', 'alpha (1)', 'zeta (1)'])
    expect(key).not.toHaveProperty('more')
  })

  it('draws in each row the mark that the shapes of that state wear: the same plate and the same form, smaller', () => {
    const page = keyed(drawing(['tested', 'own word']))
    const worn = page.layers[0].shapes.map((shape) => (shape.marks ?? [])[0])
    keyOf(page).rows.forEach((row, at) => {
      expect(row.parts.map((part) => [part.role, part.fill, part.path.map((step) => step.op).join('')])).toEqual(worn[at].parts.map((part) => [part.role, part.fill, part.path.map((step) => step.op).join('')]))
      expect(row.parts[0].path).not.toEqual(worn[at].parts[0].path)
    })
  })

  it('shows eight rows and says how many states more the page shows: one under another where the drawing is one shape wide', () => {
    const key = keyOf(keyed(drawingOf(1, twelveOfOnesOwn)))
    expect(key.rows).toHaveLength(8)
    expect(key.more?.text).toBe('and 4 more')
    // The title, eight rows and the line under them, each as high as the others.
    expect(key.height / 10).toBeCloseTo(key.rows[1].label.y - key.rows[0].label.y)
    expect(new Set(key.rows.map((row) => row.label.x)).size).toBe(1)
    expect(key.more?.x).toBe(key.rows[0].label.x)
  })

  it('lays the rows side by side under a wide drawing: one line of them under the title, the line that says how many more at its end', () => {
    const page = keyed(drawing(twelveOfOnesOwn))
    const key = keyOf(page)
    const line = key.rows[0].label.y
    expect(key.rows.map((row) => row.label.y)).toEqual(key.rows.map(() => line))
    expect(key.more?.y).toBe(line)
    // From left to right in the order of the rows, each mark before its own words and after the words of the row before.
    const lefts = [...key.rows.map((row) => row.label.x), key.more?.x ?? 0]
    expect(lefts).toEqual(lefts.toSorted((a, b) => a - b))
    key.rows.slice(1).forEach((row, at) => {
      const before = key.rows[at].label
      expect(Math.min(...row.parts[0].path.flatMap((step) => ('x' in step ? [step.x] : [])))).toBeGreaterThan(before.x + before.width)
    })
    // The title and one line: the page is two lines higher than its drawing, not ten.
    expect(key.height).toBeCloseTo(2 * (line - key.title.y))
    expect(key.x + key.width).toBeLessThanOrEqual(page.bounds.x + page.bounds.width - DEFAULT_PADDING)
    expect(page.bounds.width).toBe(buildFlatDiagram(drawing(twelveOfOnesOwn)).bounds.width)
  })

  it('lays as many columns as the width of the drawing holds, the rows down each column and then right', () => {
    const states = ['planned', 'built', 'tested', 'open', 'closed']
    const page = keyed(drawingOf(2, states))
    const key = keyOf(page)
    const labels = key.rows.map((row) => row.label)
    const [first, second, third, fourth, fifth] = labels
    // Five rows on two lines: two down the first column, two down the next, the last alone in a third.
    expect([second.x, fourth.x]).toEqual([first.x, third.x])
    expect(third.x).toBeGreaterThan(first.x)
    expect(fifth.x - third.x).toBeCloseTo(third.x - first.x)
    expect([third.y, fifth.y, fourth.y]).toEqual([first.y, first.y, second.y])
    expect(key.height).toBeCloseTo(3 * (second.y - first.y))
    // The columns are as wide as the widest row. Four of them lie in the page, which is as wide as its drawing, and five would not.
    const room = page.bounds.width - 2 * DEFAULT_PADDING
    const column = first.x - key.x + Math.max(...labels.map((label) => label.width))
    const between = third.x - first.x - column
    expect(page.bounds.width).toBe(buildFlatDiagram(drawingOf(2, states)).bounds.width)
    expect(between).toBeGreaterThan(0)
    expect(4 * column + 3 * between).toBeLessThanOrEqual(room)
    expect(5 * column + 4 * between).toBeGreaterThan(room)
    expect(key.x + key.width).toBeLessThanOrEqual(page.bounds.x + page.bounds.width - DEFAULT_PADDING)
  })

  it('counts the shapes whose mark the page draws: a shape too small for a mark has no part in the key', () => {
    const doc = drawing(['planned', 'built'])
    doc.nodes.s0.size = { ...doc.nodes.s0.size, width: 120, depth: 27 }
    expect(rowsOf(keyed(doc))).toEqual([['built', 1]])
    const none = drawing(['planned'])
    none.nodes.s0.size = { ...none.nodes.s0.size, width: 120, depth: 27 }
    expect(keyed(none)).not.toHaveProperty('states')
  })

  it('counts each line of the key as one more thing drawn, before the drawing is built and on its page alike', () => {
    const doc = drawing(['planned', 'built', 'built', undefined])
    // Four shapes, three marks, two rows.
    expect(drawnOnPages([keyed(doc)])).toBe(9)
    expect(heldByDiagrams(doc, undefined, false, true)).toBe(9)
    // Twelve shapes, twelve marks, eight rows and the line that says how many more.
    const many = drawing(twelveOfOnesOwn)
    expect(drawnOnPages([keyed(many)])).toBe(33)
    expect(heldByDiagrams(many, undefined, false, true)).toBe(33)
  })

  it('keeps the key exact under a set that draws lines by hand: the same key, under the frame of what the pen drew', () => {
    const exact = keyed(drawing(['planned', 'tested']))
    const byHand = keyed(drawing(['planned', 'tested'], 'quill'))
    expect(byHand.layers[0].shapes[0].parts.some((part) => part.role === FREEHAND_ROLE)).toBe(true)
    expect(keyOf(byHand).rows.flatMap((row) => row.parts.map((part) => part.role))).toEqual(['plate', 'form', 'plate', 'form'])
    expect(fromItsCorner(keyOf(byHand))).toEqual(fromItsCorner(keyOf(exact)))
  })
})

describe('the key of the states in an SVG and a PDF', () => {
  it('writes the key last in the SVG: its title, then a row a state with its mark and its words', () => {
    const { svg } = renderSvg(drawing(['built', 'planned', 'built']))
    const key = keyIn(svg)
    expect(key).not.toBeNull()
    expect(key?.parentElement?.lastElementChild).toBe(key)
    expect(key?.firstElementChild?.textContent).toBe(KEY_TITLE)
    const rows = [...(key?.querySelectorAll('[data-row]') ?? [])]
    expect(rows.map((row) => [row.getAttribute('data-row'), row.querySelector('text')?.textContent, row.querySelectorAll('path').length])).toEqual([
      ['planned', 'planned (1)', 2],
      ['built', 'built (2)', 2],
    ])
    // The key is no mark of a shape: a viewer finds three of those, as before.
    expect(svg.match(/data-state=/g)).toHaveLength(3)
  })

  it('frames the SVG on the drawing and its key', () => {
    const doc = drawing(['built'])
    const page = keyed(doc)
    const { svg, height } = renderSvg(doc)
    expect(height).toBe(Number(page.bounds.height.toFixed(2)))
    expect(height).toBeGreaterThan(buildFlatDiagram(doc).bounds.height)
    expect(svg).toContain(`height="${height}"`)
  })

  it('writes a word of a stranger as text alone, on one line and cut where a state ends', () => {
    // A mark that turns the text, then a tag's opening, a quotation mark and an ampersand, by their numbers.
    const hostile = [0x202e, 0x3c, 0x73, 0x76, 0x67, 0x3e, 0x22, 0x26, 0x0a].map((code) => String.fromCodePoint(code)).join('') + 'z'.repeat(40)
    const said = String.fromCodePoint(0x3c, 0x73, 0x76, 0x67, 0x3e, 0x22, 0x26) + ' ' + 'z'.repeat(STATE_MAX_LENGTH - 8)
    const { svg } = renderSvg(drawing([hostile]))
    const rows = [...(keyIn(svg)?.querySelectorAll('[data-row]') ?? [])]
    expect(rows).toHaveLength(1)
    expect(rows[0].getAttribute('data-row')).toBe(said)
    expect(rows[0].querySelector('text')?.textContent).toBe(`${said} (1)`)
    // Nothing of the word became an element or an attribute of the file.
    expect(rows[0].children).toHaveLength(3)
    expect(rows[0].getAttributeNames()).toEqual(['data-row'])
    // The title and its line, the row, its two outlines, its text and that text's line.
    expect(keyIn(svg)?.querySelectorAll('*')).toHaveLength(7)
    expect(svg).not.toContain(String.fromCodePoint(0x202e))
  })

  it('asks for the cuts of the label font that the key is written in: bold for its title, regular for its rows', () => {
    const doc = drawing(['built'])
    doc.nodes.s0.label = ''
    expect(usedFontCuts(buildFlatDiagram(doc))).toEqual(new Set())
    expect(usedFontCuts(keyed(doc))).toEqual(new Set(['bold', 'regular']))
  })

  it('writes the title and the row of the key into a PDF as its two last texts, and none into a PDF with no state', async () => {
    /** How many letters each text of a PDF has: a text is written as four digits a letter. */
    const texts = (drawn: string): number[] => [...drawn.matchAll(/<([0-9a-f]+)> Tj/g)].map(([, digits]) => digits.length / 4)
    const without = texts(await drawnInPdf(drawing([undefined, undefined])))
    const withState = texts(await drawnInPdf(drawing(['in review', undefined])))
    expect(withState).toEqual([...without, KEY_TITLE.length, 'in review (1)'.length])
  })
})

describe('the key of the states on the pages of one drawing', () => {
  /** Three layers: planned and built on the first, built and a word of its own on the second, no state on the third. */
  function layered(): ArchDocument {
    const doc = createDocument('Layers')
    doc.layers.push(createLayer('Second', 1, 'l_second'), createLayer('Third', 2, 'l_third'))
    const put = (id: string, layer: number, x: number, state?: string) => {
      doc.nodes[id] = { ...createNode({ id, layerId: doc.layers[layer].id, label: id, x, z: layer * 200 }), ...(state !== undefined && { state }) }
    }
    put('a', 0, 0, 'planned')
    put('b', 0, 230, 'built')
    put('c', 1, 0, 'built')
    put('d', 1, 230, 'waiting')
    put('e', 2, 0)
    return doc
  }

  it('gives the page of one layer the key of the states of that layer, where the key of all layers lies, in the same frame', () => {
    const doc = layered()
    const whole = keyed(doc)
    expect(rowsOf(whole)).toEqual([
      ['planned', 1],
      ['built', 2],
      ['waiting', 1],
    ])
    const second = isolateLayer(whole, 'l_second')
    expect(rowsOf(second)).toEqual([
      ['built', 1],
      ['waiting', 1],
    ])
    expect(second.bounds).toEqual(whole.bounds)
    expect(keyOf(second)).toMatchObject({ x: keyOf(whole).x, y: keyOf(whole).y })
    expect(keyOf(second).title).toEqual(keyOf(whole).title)
  })

  it('gives the page of a layer with no state no key, in the frame of the page of all layers', () => {
    const whole = keyed(layered())
    const third = isolateLayer(whole, 'l_third')
    expect(third).not.toHaveProperty('states')
    expect(third.bounds).toEqual(whole.bounds)
  })

  it('gives each part of a drawing that is cut the key of its own shapes, under its own frame', () => {
    const doc = gridDocument(64, 0)
    const words = ['planned', 'built', 'tested', undefined]
    Object.values(doc.nodes).forEach((node, at) => {
      const state = words[at % words.length]
      if (state !== undefined) node.state = state
    })
    const whole = keyed(doc)
    const parts = readableParts(whole, { width: 400, height: 300 }, 0.5)
    expect(parts.length).toBeGreaterThan(1)
    let counted = 0
    for (const part of parts) {
      const marks = part.layers.flatMap((layer) => layer.shapes.flatMap((shape) => shape.marks ?? []))
      const key = keyOf(part)
      expect(key.rows.reduce((sum, row) => sum + row.count, 0)).toBe(marks.length)
      expect(key.rows.length).toBeLessThanOrEqual(3)
      expect(bottomOf(part)).toBeCloseTo(key.y + key.height + DEFAULT_PADDING)
      for (const shape of part.layers[0].shapes) expect(shapeExtent(shape).maxY).toBeLessThan(key.y)
      counted += marks.length
    }
    expect(counted).toBe(48)
    expect(rowsOf(whole).reduce((sum, [, count]) => sum + count, 0)).toBe(48)
  })

  it('gives the parts and the layer pages of a writer that draws no state no key', () => {
    const doc = gridDocument(64, 0)
    for (const node of Object.values(doc.nodes)) node.state = 'built'
    const whole = buildFlatDiagram(doc)
    const parts = readableParts(whole, { width: 400, height: 300 }, 0.5)
    expect(parts.length).toBeGreaterThan(1)
    for (const part of [...parts, isolateLayer(whole, doc.layers[0].id)]) expect(part).not.toHaveProperty('states')
  })
})
