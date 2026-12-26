// @vitest-environment jsdom
import { beforeAll, describe, expect, it } from 'vitest'
import { hearingWhatAPreviewLeavesOut } from '../art/drawn'
import { applyLook } from '../look/palette'
import { createDocument, createNode } from '../model/defaults'
import { contentOf, diagramAsDocument, subDiagramsOf } from '../model/diagrams'
import { FILL_DIRECTIONS, withCanvasRun, withFillRun } from '../model/fillRun'
import type { FillDirection } from '../model/fillRun'
import type { ArchDocument } from '../model/types'
import { loadSample, SAMPLES } from '../samples'
import { buildFlatDiagram } from './flat/build'
import { drawingOfPicture, tileThatRuns } from './flat/runByHand.testkit'
import { loadSvgFonts, renderFlatSvg, renderSvg } from './svg'
import type { SvgOptions } from './svg'
import { entriesOf, idsOf } from './testing/lanterns'
import { endsOf, INDIGO, LINEN, LINEN_INDIGO, onLinenIndigo, onLinenIntoIndigo, pageOf, printShop, viewBoxOf } from './testing/printShop'

/*
 * A saved SVG draws a canvas that runs from one colour into another: its page is one rect that names one gradient
 * of the head, with the page colour behind it. A page that is see-through or in another colour shows none.
 */

const saved = (doc: ArchDocument, options: SvgOptions = {}): string => renderSvg(doc, options).svg

/** Where a run begins and where it ends on the page, in shares of its width and of its height. */
const SIDES: Record<FillDirection, readonly [readonly [number, number], readonly [number, number]]> = {
  down: [[0.5, 0], [0.5, 1]],
  right: [[0, 0.5], [1, 0.5]],
  up: [[0.5, 1], [0.5, 0]],
  left: [[1, 0.5], [0, 0.5]],
}

/** What a file writes of a number: two decimals. */
const WRITTEN_TO = 0.01

/** How far the two ends of the one gradient of a file lie from the middles of the two sides of its page that `direction` says: the most of the four numbers. */
function offTheSides(svg: string, direction: FillDirection): number {
  const [left, top, width, height] = viewBoxOf(svg)
  const [dx, dy] = pageOf(svg)!.moved
  const ends = endsOf(entriesOf(svg)[0].text)
  const [[fromX, fromY], [toX, toY]] = SIDES[direction]
  return Math.max(Math.abs(ends.x1 + dx - (left + fromX * width)), Math.abs(ends.y1 + dy - (top + fromY * height)), Math.abs(ends.x2 + dx - (left + toX * width)), Math.abs(ends.y2 + dy - (top + toY * height)))
}

/** The same drawing without the three words of the run of its canvas. */
function withoutTheWords(doc: ArchDocument): ArchDocument {
  const { backgroundFrom: _from, backgroundTo: _to, backgroundDirection: _direction, ...settings } = doc.settings
  return { ...doc, settings }
}

/** The same drawing with these words laid on its settings as they are: a drawing built in memory. */
const withWords = (doc: ArchDocument, words: object): ArchDocument => ({ ...doc, settings: { ...doc.settings, ...words } as ArchDocument['settings'] })

const SHOP = printShop(3)
const RUNS = onLinenIntoIndigo(SHOP)
const ONE_COLOUR = onLinenIndigo(SHOP)

describe.each([0, 30_000])('a saved SVG of a drawing that lies %i units from nought, on a canvas that runs', (far) => {
  it.each(FILL_DIRECTIONS)('holds one gradient more than on the middle, %s from the middle of one side of the page to the middle of the other, and its page names it', (direction) => {
    const shop = printShop(3, far)
    const svg = saved(onLinenIntoIndigo(shop, direction))
    expect(entriesOf(saved(onLinenIndigo(shop)))).toEqual([])
    const [entry, ...more] = entriesOf(svg)
    expect(more).toEqual([])
    expect(entry.id).toMatch(/^run-[0-9a-f]{12}$/)
    expect(Array.from(entry.text.matchAll(/ stop-color="([^"]*)"/g), (found) => found[1])).toEqual([LINEN, INDIGO])
    expect(pageOf(svg)?.fill).toBe(`url(#${entry.id}) ${LINEN_INDIGO}`)
    expect(offTheSides(svg, direction)).toBeLessThanOrEqual(WRITTEN_TO)
  })
})

describe('the page of a saved SVG whose canvas runs', () => {
  it('covers what the page in one colour covers, on a page of an odd size', () => {
    const odd = printShop(2)
    odd.nodes.folder = createNode({ id: 'folder', layerId: odd.layers[0].id, kind: 'box', x: 1017.337, z: 333.333, label: 'Folder' })
    const runs = pageOf(saved(onLinenIntoIndigo(odd, 'left'), { padding: 23.456 }))!
    const plain = pageOf(saved(onLinenIndigo(odd), { padding: 23.456 }))!
    expect(plain.width % 1).not.toBe(0)
    expect([runs.width, runs.height]).toEqual([plain.width, plain.height])
    expect(Math.abs(runs.x + runs.moved[0] - plain.x)).toBeLessThanOrEqual(WRITTEN_TO)
    expect(Math.abs(runs.y + runs.moved[1] - plain.y)).toBeLessThanOrEqual(WRITTEN_TO)
  })

  it('is one gradient for one size of page, wherever the drawing lies', () => {
    const [near] = entriesOf(saved(onLinenIntoIndigo(printShop(3), 'right')))
    const [far] = entriesOf(saved(onLinenIntoIndigo(printShop(3, 30_000), 'right')))
    expect(far).toEqual(near)
  })

  it('differs from the file on the middle in three lines of the head and in the line of the page alone', () => {
    const there = saved(RUNS).split('\n')
    const plain = saved(ONE_COLOUR).split('\n')
    const head = there.indexOf('  <defs>')
    expect(there.slice(head, head + 3)).toEqual(['  <defs>', expect.stringMatching(/^ {4}<linearGradient /), '  </defs>'])
    const rest = [...there.slice(0, head), ...there.slice(head + 3)]
    expect(rest).toHaveLength(plain.length)
    const differ = rest.flatMap((line, at) => (line === plain[at] ? [] : [at]))
    expect(differ.map((at) => plain[at])).toEqual([pageOf(saved(ONE_COLOUR))!.line])
    expect(differ.map((at) => rest[at])).toEqual([pageOf(saved(RUNS))!.line])
  })

  it('beside fills and pictures that run is one line more in the head and the line of the page: every id stands as it stood and none stands twice', () => {
    const doc = drawingOfPicture(tileThatRuns(61, 'body').text, 3)
    for (let n = 1; n <= 3; n++) {
      const press = createNode({ id: `press-${n}`, layerId: doc.layers[0].id, kind: 'box', x: n * 260, z: 500, label: `Press ${n}` })
      doc.nodes[press.id] = { ...press, style: withFillRun(press.style, { from: '#ffd9a0', to: '#b3541e', direction: 'right' }) }
    }
    const there = saved(onLinenIntoIndigo(doc)).split('\n')
    const plain = saved(onLinenIndigo(doc)).split('\n')
    expect(entriesOf(plain.join('\n')).length).toBeGreaterThanOrEqual(2)
    expect(entriesOf(there.join('\n'))).toHaveLength(entriesOf(plain.join('\n')).length + 1)
    const added = there.filter((line) => !plain.includes(line))
    expect(added).toEqual([expect.stringMatching(/^ {4}<linearGradient /), expect.stringMatching(/^ {2}<rect /)])
    expect(there).toHaveLength(plain.length + 1)
    const ids = idsOf(there.join('\n'))
    expect(idsOf(plain.join('\n')).filter((id) => !ids.includes(id))).toEqual([])
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('shares one gradient with a shape of its size whose fill is written alike', () => {
    const doc = printShop(1)
    const sheet = createNode({ id: 'sheet', layerId: doc.layers[0].id, kind: 'box', x: 260, z: 300, size: { width: 640, depth: 280 }, label: '' })
    doc.nodes.sheet = { ...sheet, style: withFillRun(sheet.style, { from: LINEN, to: INDIGO }) }
    const flat = buildFlatDiagram(onLinenIntoIndigo(doc))
    const { svg } = renderFlatSvg({ ...flat, bounds: { ...flat.bounds, width: sheet.size.width, height: sheet.size.depth } })
    const [entry, ...more] = entriesOf(svg)
    expect(more).toEqual([])
    expect(svg.match(new RegExp(` fill="url\\(#${entry.id}\\) `, 'g'))).toHaveLength(2)
  })
})

describe('a saved SVG whose page shows no run is the file of the same drawing without the three words, to the byte', () => {
  it.each([null, 'transparent', 'light', 'dark', '#8c3b2e'] as const)('on the page %j', (background) => {
    const file = saved(RUNS, { background })
    expect(file).toBe(saved(withoutTheWords(RUNS), { background }))
    expect(entriesOf(file)).toEqual([])
    expect(pageOf(file) === null).toBe(background === null || background === 'transparent')
  })

  it('on the page colour that is asked for and is the middle it runs', () => {
    expect(saved(RUNS, { background: LINEN_INDIGO })).toBe(saved(RUNS))
  })

  it('under the look Dark; as drawn again it runs as it ran', () => {
    const dark = applyLook(RUNS, 'dark')
    expect(dark.doc.settings.background).not.toBe(LINEN_INDIGO)
    expect(dark.doc.settings.backgroundFrom).toBe(LINEN)
    expect(saved(dark.doc)).toBe(saved(withoutTheWords(dark.doc)))
    expect(saved(applyLook(dark.doc, 'none', dark.kept).doc)).toBe(saved(RUNS))
  })

  it.each([
    ['a background that was chosen after the run', withWords(RUNS, { background: '#8c3b2e' })],
    ['two ends alike', { ...SHOP, settings: withCanvasRun(SHOP.settings, { from: INDIGO, to: INDIGO }) }],
    ['one end alone', withWords(ONE_COLOUR, { backgroundTo: INDIGO })],
  ])('of %s', (_what, doc) => {
    expect(saved(doc)).toBe(saved(withoutTheWords(doc)))
    expect(entriesOf(saved(doc))).toEqual([])
  })

  it.each([
    ['a number', { backgroundFrom: 12, backgroundTo: INDIGO }],
    ['a list', { backgroundFrom: LINEN, backgroundTo: [INDIGO] }],
    ['an object', { backgroundFrom: { colour: LINEN }, backgroundTo: INDIGO }],
    ['false', { backgroundFrom: LINEN, backgroundTo: false }],
    ['the name of a stock colour', { backgroundFrom: 'teal', backgroundTo: INDIGO }],
    ['a colour of eight digits', { backgroundFrom: LINEN, backgroundTo: `${INDIGO}80` }],
    ['300 letters', { backgroundFrom: 'e'.repeat(300), backgroundTo: INDIGO }],
    ['a name that every object has', { backgroundFrom: 'toString', backgroundTo: INDIGO }],
    ['a direction with no ends', { backgroundDirection: 'up' }],
  ])('of settings built in memory whose words are %s', (_what, words) => {
    expect(saved(withWords(ONE_COLOUR, words))).toBe(saved(ONE_COLOUR))
  })

  it.each([
    ['a word that this build does not know', 'slanted'],
    ['a name of every object', 'valueOf'],
  ])('but a direction that is %s runs downward: the file of the same ends with no direction word', (_what, backgroundDirection) => {
    expect(saved(withWords(RUNS, { backgroundDirection }))).toBe(saved(RUNS))
    expect(entriesOf(saved(RUNS))).toHaveLength(1)
  })
})

describe('a writer that is handed a drawing whose canvas runs', () => {
  it('writes no page and no gradient where the page is see-through, as the PDF asks it', () => {
    const flat = buildFlatDiagram(RUNS)
    expect(flat.canvasRun).toBeDefined()
    const { svg } = renderFlatSvg({ ...flat, background: null })
    expect(pageOf(svg)).toBeNull()
    expect(entriesOf(svg)).toEqual([])
    expect(svg).toBe(renderFlatSvg({ ...buildFlatDiagram(ONE_COLOUR), background: null }).svg)
  })

  it('writes the page in one colour for the preview of a PDF or of slides, which says so once', async () => {
    const { made, leftOut } = await hearingWhatAPreviewLeavesOut(async (tell) => saved(RUNS, { tell, pictures: 'one-colour' }))
    expect(made).toBe(saved(ONE_COLOUR, { pictures: 'one-colour' }))
    expect(entriesOf(made)).toEqual([])
    expect(leftOut).toBe('Each gradient is one colour in this preview: the colour at its middle.')
  })
})

describe('a page that reaches further than a gradient is written', () => {
  /** A print shop of two presses whose page is `wide` units wide. */
  function shopAcross(wide: number): ArchDocument {
    const apart = (far: number): ArchDocument => {
      const doc = printShop(1)
      doc.nodes.far = createNode({ id: 'far', layerId: doc.layers[0].id, kind: 'box', x: 260 + far, z: 0, label: 'Bindery' })
      return doc
    }
    return apart(wide - (viewBoxOf(saved(apart(1000)))[2] - 1000))
  }

  it('is the file on the middle to the byte where it is 20,400 units wide and runs to the right; downward it runs', () => {
    const shop = shopAcross(20_400)
    expect(viewBoxOf(saved(shop))[2]).toBe(20_400)
    expect(saved(onLinenIntoIndigo(shop, 'right'))).toBe(saved(onLinenIndigo(shop)))
    expect(saved(onLinenIntoIndigo(shop, 'left'))).toBe(saved(onLinenIndigo(shop)))
    const downward = saved(onLinenIntoIndigo(shop, 'down'))
    expect(entriesOf(downward)).toHaveLength(1)
    expect(offTheSides(downward, 'down')).toBeLessThanOrEqual(WRITTEN_TO)
  })
})

describe('a drawing on a canvas that runs is still saved', () => {
  beforeAll(() => loadSvgFonts())

  const hidden: ArchDocument = { ...RUNS, layers: RUNS.layers.map((layer) => ({ ...layer, visible: false })) }
  const planned: ArchDocument = { ...RUNS, nodes: { ...RUNS.nodes, 'press-2': { ...RUNS.nodes['press-2'], state: 'planned' } } }
  const inside: ArchDocument = {
    ...RUNS,
    nodes: { ...RUNS.nodes, 'press-1': { ...RUNS.nodes['press-1'], explodesTo: 'rollers' } },
    diagrams: { rollers: { ...createDocument('Rollers'), ...contentOf(printShop(2)), id: 'rollers', name: 'Rollers' } },
  }

  it.each<[string, () => string]>([
    ['with no shape', () => saved(onLinenIntoIndigo(printShop(0)))],
    ['with every layer hidden', () => saved(hidden)],
    ['of one layer asked alone', () => saved(RUNS, { layerIds: [RUNS.layers[0].id] })],
    ['showing only two of its shapes', () => saved(RUNS, { shownNodeIds: ['press-1', 'press-3'] })],
    ['with no padding', () => saved(RUNS, { padding: 0 })],
    ['at twice its size', () => saved(RUNS, { scale: 2 })],
    ['with its font in the file', () => saved(RUNS, { embedFont: true })],
    ['with the key of its states', () => saved(planned)],
    ['with a diagram inside a shape', () => saved(inside)],
    ['of the diagram inside that shape', () => saved(diagramAsDocument(inside, 'rollers') as ArchDocument)],
    ['with its ends in three digits and in upper case', () => saved({ ...SHOP, settings: withCanvasRun(SHOP.settings, { from: '#FED', to: '#1A3' }) })],
    ['with a picture on its canvas', () => saved(withWords(RUNS, { backgroundPicture: 'p1', backgroundPictureTile: 80 }))],
  ])('%s: one gradient, one page that names it, from the upper side to the lower', (_what, file) => {
    const svg = file()
    expect(entriesOf(svg)).toHaveLength(1)
    expect(svg.split('\n').filter((line) => line.startsWith('  <rect '))).toHaveLength(1)
    expect(pageOf(svg)?.fill).toMatch(new RegExp(`^url\\(#${entriesOf(svg)[0].id}\\) #[0-9a-f]{6}$`))
    expect(offTheSides(svg, 'down')).toBeLessThanOrEqual(WRITTEN_TO)
  })

  it('writes the key of the states on the page that runs, and ends in three digits as six in lower case', () => {
    expect(saved(planned)).toContain('data-key="states"')
    expect(viewBoxOf(saved(planned))[3]).toBeGreaterThan(viewBoxOf(saved(RUNS))[3])
    expect(entriesOf(saved({ ...SHOP, settings: withCanvasRun(SHOP.settings, { from: '#FED', to: '#1A3' }) }))[0].text).toContain('stop-color="#ffeedd"/><stop offset="1" stop-color="#11aa33"')
  })

  it('saved twice it is one text', () => {
    expect(saved(RUNS)).toBe(saved(structuredClone(RUNS)))
  })
})

describe('the examples', () => {
  it('say no end of a run of the canvas, in no drawing and in no diagram inside one', () => {
    const drawings = SAMPLES.flatMap(({ id }) => {
      const doc = loadSample(id) as ArchDocument
      return [doc, ...Object.keys(subDiagramsOf(doc)).map((diagram) => diagramAsDocument(doc, diagram) as ArchDocument)]
    })
    expect(drawings.length).toBeGreaterThan(SAMPLES.length)
    expect(drawings.filter(({ settings }) => 'backgroundFrom' in settings || 'backgroundTo' in settings)).toEqual([])
  })
})
