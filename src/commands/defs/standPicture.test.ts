// @vitest-environment jsdom
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { artworkFor } from '../../art'
import { flattenElement } from '../../art/flatten'
import { importSvgWithWords } from '../../art/importSvg'
import { createDocument, createNode } from '../../model/defaults'
import type { ArchDocument, NodeItem } from '../../model/types'
import { parseDocument, serializeDocument } from '../../model/validate'
import * as reader from '../../solid/words'
import { LEGO_PERSON } from '../../solid/testing/figures'
import { readParts } from '../../solid/parts'
import type { ShapeParts } from '../../solid/parts'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { commandUnavailable } from '../meta'
import { paletteRows } from '../palette/model'
import type { PaletteItem } from '../palette/model'
import { allCommands, getCommand, isEnabled, runCommand } from '../registry'
import { registerAllCommands } from './index'
import { forAPerson, LAY_FLAT, NOT_TURNED, STAND_UP, STAND_WORDS, STANDS_NOT } from './standPictureWords'
import { doc, node, resetApp, select, toasts } from './testkit'

vi.mock('../../export', async () => (await import('./standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('./standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('./standIns')).interactionStandIn())

/** The sign of a made-up bakery: a plate in one colour with a hole, and a loaf in another. */
const SIGN =
  '<svg viewBox="0 0 200 120"><path d="M0 0H200V120H0ZM20 20V50H60V20Z" fill="#e2572b" data-role="body"/><circle cx="130" cy="60" r="30" fill="#fff4e0"/></svg>'
const LINES = '<svg viewBox="0 0 100 60"><path d="M5 5H95V55H5Z" fill="none" stroke="#223344" stroke-width="3"/></svg>'

const bakery = (artSvg: string, more: Partial<NodeItem> = {}): ArchDocument => {
  const drawing = createDocument('Bakery')
  const layerId = drawing.layers[0].id
  drawing.nodes.sign = { ...createNode({ id: 'sign', layerId, x: 0, z: 0, label: 'Corner bakery', artSvg }), ...more }
  drawing.nodes.oven = createNode({ id: 'oven', layerId, kind: 'box', x: 400, z: 0, label: 'Oven' })
  return drawing
}

function open(drawing: ArchDocument, ...ids: string[]): void {
  resetApp(drawing)
  select(ids.length > 0 ? ids : ['sign'])
}

/** Runs a command as a press on its row does, and waits until its code is loaded and the drawing is laid. */
async function press(id: string): Promise<void> {
  runCommand(id)
  for (let turn = 0; turn < 3; turn++) {
    await vi.dynamicImportSettled()
    await new Promise((done) => setTimeout(done, 0))
  }
}
const why = (id: string) => (isEnabled(getCommand(id)!) ? undefined : commandUnavailable(id))
const steps = (): number => useDoc.getState().past.length
const colours = (of: NodeItem) => (of.parts as ShapeParts).parts.map((part) => part.colour)

beforeAll(() => registerAllCommands())
beforeEach(() => resetApp())

describe('"Stand it up in 3D"', () => {
  it('makes the picture a body of outlines in its colours, as wide as it lay, in one step of Undo', async () => {
    open(bakery(SIGN))
    const [before, lay] = [steps(), node('sign')]
    await press(STAND_UP)
    expect(node('sign').artSvg).toBeUndefined()
    expect(colours(node('sign'))).toEqual(['#e2572b', '#fff4e0'])
    expect(node('sign').size).toMatchObject({ width: 200, height: 120 })
    expect(steps()).toBe(before + 1)
    useDoc.getState().undo()
    expect(node('sign')).toEqual(lay)
  })

  it('stands as large as it was drawn, where the picture has room around it', async () => {
    open(bakery('<svg viewBox="0 0 200 120"><rect x="50" y="30" width="100" height="60" fill="#e2572b"/></svg>'))
    await press(STAND_UP)
    expect(node('sign').size).toMatchObject({ width: 100, height: 60 })
  })

  it('stands the body in the colour that the shape was given', async () => {
    open(bakery(SIGN))
    useDoc.getState().updateNodes(['sign'], { style: { fill: '#2266AA' } })
    await press(STAND_UP)
    expect(colours(node('sign'))).toEqual(['#2266aa', '#fff4e0'])
  })

  it('works on a shape of a diagram inside another', async () => {
    const drawing = bakery(SIGN)
    open(drawing, 'oven')
    useDoc.getState().createSubDiagram('oven')
    useDoc.getState().enterDiagram('oven')
    const id = useDoc.getState().addNode({ layerId: doc().layers[0].id, artSvg: SIGN, x: 0, z: 0, label: 'Inside' })
    select([id])
    await press(STAND_UP)
    expect(colours(node(id))).toEqual(['#e2572b', '#fff4e0'])
  })

  it('is as see-through as it was drawn, standing and lying again', async () => {
    open(bakery(SIGN.replace('<circle ', '<circle opacity="0.5" ')))
    await press(STAND_UP)
    expect(node('sign').partsLook).toEqual([{ part: 2, opacity: 0.5 }])
    await press(LAY_FLAT)
    expect(node('sign').artSvg).toMatch(/fill="#fff4e0" opacity="0\.5"/)
    expect('partsLook' in node('sign')).toBe(false)
  })

  it('says that it stands, where to see it from the flat view, and what was left out', async () => {
    open(bakery(SIGN.replace(/<circle [^>]*>/, '<defs><linearGradient id="g"><stop offset="0" stop-color="#ff0000"/><stop offset="1" stop-color="#0000ff"/></linearGradient></defs><circle cx="12" cy="12" r="6" fill="url(#g)"/>')))
    useUI.getState().setViewMode('3d')
    await press(STAND_UP)
    expect(toasts().at(-1)).toMatch(/^It stands in 3D now\. Undo.* lays it flat again\. A gradient stands in its middle colour\.$/)
    open(bakery(SIGN))
    useUI.getState().setViewMode('2d')
    await press(STAND_UP)
    expect(toasts().at(-1)).toMatch(/^It stands in the 3D view now.*\. Undo.* lays it flat again\.$/)
  })

  it('says why where only trying tells, and leaves the drawing as it is', async () => {
    const squares = Array.from({ length: 15 }, (_, row) => Array.from({ length: 20 }, (_, column) => `M${column * 10} ${row * 8}h6v5h-6Z`).join('')).join('')
    open(bakery(`<svg viewBox="0 0 200 120"><path d="${squares}" fill="#335577"/></svg>`))
    const before = doc()
    await press(STAND_UP)
    expect(toasts().at(-1)).toBe('It cannot stand in 3D: this SVG makes 300 outlines, and a figure has at most 200 parts. Simplify it.')
    expect(doc()).toBe(before)
  })

  it('stands a line drawing up as large as its lines are drawn, without the plate that it got when it was dropped', async () => {
    const dropped = await importSvgWithWords(LINES)
    open(bakery(dropped!.svg))
    expect(artworkFor(node('sign'))?.elements.some((element) => element.fill !== null)).toBe(true)
    const [{ width, depth }, picture] = [node('sign').size, artworkFor(node('sign'))!]
    await press(STAND_UP)
    expect((node('sign').parts as ShapeParts).parts).toHaveLength(1)
    const line = picture.elements.find((element) => element.stroke !== null)!
    const corners = flattenElement(line.tag, line.geometry).flatMap((ring) => ring.points)
    const [across, down] = [corners.map(({ x }) => x), corners.map(({ y }) => y)]
    const scale = Math.min(width / picture.width, depth / picture.depth)
    expect(node('sign').size.width).toBeCloseTo((Math.max(...across) - Math.min(...across) + line.strokeWidth) * scale, 0)
    expect(node('sign').size.height).toBeCloseTo((Math.max(...down) - Math.min(...down) + line.strokeWidth) * scale, 0)
  })

  it.each([
    ['nothing is selected', () => open(bakery(SIGN)), [], STANDS_NOT.none],
    ['a plain box is', () => open(bakery(SIGN)), ['oven'], STANDS_NOT.none],
    ['two shapes are', () => open(bakery(SIGN)), ['sign', 'oven'], STANDS_NOT.none],
    ['the shape is a ready-made one', () => open(bakery(SIGN, { concept: 'service' })), ['sign'], STANDS_NOT.readyMade],
  ])('is greyed with its reason where %s', (_what, lay, ids, reason) => {
    lay()
    select(ids)
    expect(why(STAND_UP)).toBe(reason)
  })

  it('is greyed on a locked shape, and says how it comes free', () => {
    open(bakery(SIGN, { locked: true }))
    expect(why(STAND_UP)).toMatch(/is locked\. Unlock it/)
  })
})

describe('"Lay it flat"', () => {
  it('draws the picture again from what stands, after the file was saved and opened too', async () => {
    open(bakery(SIGN))
    await press(STAND_UP)
    open(parseDocument(serializeDocument(doc())).doc)
    const before = steps()
    await press(LAY_FLAT)
    expect(node('sign').parts).toBeUndefined()
    expect(node('sign').size).toEqual({ width: 200, depth: 120, height: 22 })
    expect(artworkFor(node('sign'))?.elements.map((element) => element.fill)).toEqual(['#e2572b', '#fff4e0'])
    expect(node('sign').style.fill).toBe('#e2572b')
    expect(steps()).toBe(before + 1)
    expect(toasts().at(-1)).toMatch(/^It lies flat now\. Undo.* stands it up again\.$/)
  })

  it('stands up again as it stood: the hole is a hole, and nothing is upside down', async () => {
    open(bakery(SIGN))
    await press(STAND_UP)
    const stood = node('sign').parts as ShapeParts
    await press(LAY_FLAT)
    await press(STAND_UP)
    const again = node('sign').parts as ShapeParts
    expect(again.parts).toHaveLength(stood.parts.length)
    const numbers = (figure: ShapeParts) => figure.parts.map((part) => (part.is === 'outline' ? [part.at, part.height, boxOf(part.path)] : []))
    numbers(again).flat(3).forEach((n, i) => expect(n).toBeCloseTo(numbers(stood).flat(3)[i] as number, 0))
    expect(again.parts[0]).toMatchObject({ is: 'outline', path: expect.stringMatching(/Z.*Z/) })
  })

  it.each([
    ['a picture that lies', () => open(bakery(SIGN))],
    ['a figure of boxes', () => open(bakery(SIGN, { artSvg: undefined, parts: figureOf(LEGO_PERSON) }))],
    ['a plain box', () => open(bakery(SIGN), 'oven')],
  ])('is greyed on %s', (_what, lay) => {
    lay()
    expect(why(LAY_FLAT)).toBe(STANDS_NOT.noFigure)
  })
})

describe('the list of commands', () => {
  const found = (typed: string) => paletteRows(allCommands(), typed).filter((row): row is PaletteItem => row.type === 'command').map((row) => row.command.id)
  const first = (typed: string) => found(typed)[0]

  it('finds each by its title and one by the word logo, and leaves "lie flat" and "3d" to what they led to', async () => {
    open(bakery(SIGN))
    expect(first(STAND_WORDS.up.title)).toBe(STAND_UP)
    expect(first('stand it up')).toBe(STAND_UP)
    expect(found('logo')).toContain(STAND_UP)
    expect(first('lie flat')).toBe('view.labels')
    expect(first('3d')).toBe('view.3d')
    await press(STAND_UP)
    expect(first(STAND_WORDS.flat.title)).toBe(LAY_FLAT)
    expect(first('lay')).not.toBe(LAY_FLAT)
  })
})

describe('the words of the reader, for a person', () => {
  it('name no field of an operation', () => {
    const said = [
      reader.SVG_STANDS_NOT, reader.svgLinesLeftOut(1), reader.svgOutlines(300, 200), reader.svgPoints(300, 200), reader.svgPathTooLong(300, 200), reader.svgPathsTooLong(300, 200),
      reader.svgLinesLeftOut(2), reader.svgCrossed(1), reader.svgCrossed(2), reader.SVG_GRADIENTS, reader.SVG_SIMPLIFIED,
    ].map(forAPerson)
    for (const sentence of said) {
      expect(sentence).not.toContain('"')
      expect(sentence).toMatch(/\.$/)
    }
    expect(NOT_TURNED).not.toContain('"')
  })
})

/** The numbers of a path from its least to its greatest, across and down. */
function boxOf(path: string): number[] {
  const all = path.match(/-?\d+(?:\.\d+)?/g)!.map(Number)
  const [across, down] = [0, 1].map((side) => all.filter((_, i) => i % 2 === side))
  return [Math.min(...across), Math.max(...across), Math.min(...down), Math.max(...down)]
}

function figureOf(value: unknown): ShapeParts {
  const read = readParts(value)
  if (!read.ok) throw new Error(read.problems.join(' '))
  return read.parts
}
