import { describe, expect, it } from 'vitest'
import { measureTextFromTable } from '../export/text'
import { footprintBounds, rectsIntersect } from '../model/geometry'
import type { ArchDocument, DiagramContent, NodeItem } from '../model/types'
import { parseDocument, serializeDocument } from '../model/validate'
import { OpError } from './fields'
import { LEGEND_TEXT_SIZE } from './legendLaid'
import { coloursStanding, legendsStanding } from './legendStanding'
import { applyOps, createFromOps } from './ops'
import type { Op, OpResult } from './ops'

const BAKED = '#2f7d5b'
const COLOURS = { [BAKED]: 'We bake it', smoke: 'We buy it' }
const LEGEND = { op: 'addLegend', colours: COLOURS } as const

const shape = (label: string, fill: string, x: number, more: Record<string, unknown> = {}): Op => ({ op: 'addShape', kind: 'box', id: label.toLowerCase(), label, style: { fill }, position: { x, z: 0 }, ...more }) as Op

/** A bakery of three shapes in two colours, on a layer over an empty one that somebody named, with one connector. */
const bakery = (more: readonly unknown[] = []): ArchDocument =>
  createFromOps('Bakery', [
    { op: 'updateLayer', layer: 'Layer 1', name: 'Cellar' },
    { op: 'addLayer', name: 'Shop', id: 'shop' },
    shape('Bread', BAKED, 0, { layer: 'shop' }),
    shape('Cake', BAKED.toUpperCase(), 240, { layer: 'shop' }),
    shape('Milk', 'smoke', 480, { layer: 'shop' }),
    { op: 'connect', from: 'milk', to: 'cake', id: 'pours' },
    ...(more as Op[]),
  ]).doc

function refusal(doc: ArchDocument, op: unknown): string {
  try {
    applyOps(doc, [op])
  } catch (error) {
    expect(error).toBeInstanceOf(OpError)
    return (error as OpError).message
  }
  throw new Error('the operation was applied')
}

const shapesOf = (content: DiagramContent, result: OpResult): NodeItem[] => (result.ids ?? []).map((id) => content.nodes[id])
const wordsOf = (shapes: readonly NodeItem[]): string[] => shapes.filter((one) => one.kind === 'text').map((one) => one.label)
const legendsIn = (doc: ArchDocument): number => Object.values(doc.nodes).filter((one) => one.kind === 'zone' && one.label === 'Legend').length

describe('addLegend with "colours"', () => {
  const before = bakery()
  const { doc, results, warnings } = applyOps(before, [LEGEND])
  const [zone, ...inside] = shapesOf(doc, results[0])

  it('lays a zone and, for each colour in the order sent, a sample that wears it and its words', () => {
    expect(results[0].ids).toEqual(['legend-1', 'legend-1-colour-1', 'legend-1-text-1', 'legend-1-colour-2', 'legend-1-text-2'])
    expect([zone.kind, zone.label]).toEqual(['zone', 'Legend'])
    expect(inside.map((one) => one.kind)).toEqual(['art', 'text', 'art', 'text'])
    expect([inside[0].style.fill, inside[2].style.fill]).toEqual([BAKED, '#dfe5ee'])
    expect(wordsOf(inside)).toEqual(['We bake it', 'We buy it'])
    expect(warnings).toEqual([])
  })

  it('says each colour with its words and how many shapes wear it, however they spell it', () => {
    expect(results[0].say).toBe(
      'A legend of 2 colours: (1) "We bake it", #2f7d5b, worn by 2 shapes; (2) "We buy it", #dfe5ee, worn by 1 shape. It follows no later change: send addLegend with "colours" again, and the new legend takes the place of this one.',
    )
  })

  it('stands on the layer of the shapes where the lowest layer is empty, and lies on none of them', () => {
    expect(new Set([zone, ...inside].map((one) => one.layerId))).toEqual(new Set(['shop']))
    const others = Object.values(before.nodes).map(footprintBounds)
    expect(others.some((one) => rectsIntersect(one, footprintBounds(zone)))).toBe(false)
  })

  it('draws a colour that no shape wears, and says so', () => {
    const { doc: drawn, results: said } = applyOps(before, [{ op: 'addLegend', colours: { ...COLOURS, violet: 'We rent it' } }])
    expect(said[0].say).toContain('(3) "We rent it", #8f7df2, which no shape wears.')
    expect(wordsOf(shapesOf(drawn, said[0]))).toHaveLength(3)
  })

  it('is written to a file and read back to the letter', () => {
    const file = serializeDocument(doc)
    const read = parseDocument(file)
    expect([read.warnings, read.repairs]).toEqual([[], 0])
    expect(serializeDocument(read.doc)).toBe(file)
  })

  it('counts a shape that wears the colour from a later phase on', () => {
    const phased = applyOps(before, [{ op: 'setPhase', name: 'Now' }, { op: 'setPhase', name: 'Next' }]).doc
    phased.nodes.milk.later = [{ from: phased.phases?.[1].id as string, style: { fill: BAKED } }]
    expect(applyOps(phased, [LEGEND]).results[0].say).toContain('#2f7d5b, worn by 3 shapes; (2) "We buy it", #dfe5ee, worn by 1 shape')
  })

  it.each([
    ['dark', 'smoke', '#dfe5ee'],
    ['neon', 'teal', '#1fc8b8'],
  ])('paints a sample as the look %s draws the shapes of the colour, and keeps the colour that was sent', (palette, name, colour) => {
    const shop = bakery([{ op: 'updateShape', shapes: ['bread', 'milk'], style: { fill: name } }, { op: 'setSettings', palette }])
    const { doc: laid, results: said } = applyOps(shop, [{ op: 'addLegend', colours: { [name]: 'We bake it' } }])
    expect(said[0].say).toContain(`"We bake it", ${colour}, worn by 2 shapes`)
    expect(laid.nodes['legend-1-colour-1'].style.fill).toBe(laid.nodes.bread.style.fill)
    expect(laid.nodes.bread.style.fill).not.toBe(colour)
    expect(coloursStanding(laid, laid.settings)).toEqual([{ colour, words: 'We bake it' }])
  })

  it('is read back in the colour that its samples were painted over with', () => {
    const { doc: over } = applyOps(doc, [{ op: 'updateWhere', shapes: { fill: BAKED }, set: { style: { fill: 'violet' } } }])
    expect(coloursStanding(over, over.settings)).toEqual([{ colour: '#8f7df2', words: 'We bake it' }, { colour: '#dfe5ee', words: 'We buy it' }])
  })
})

describe('the words of a legend of colours', () => {
  it('begin on one line, those of the connectors below them too', () => {
    const { doc } = applyOps(bakery(), [{ op: 'addLegend', connectors: true, colours: { teal: 'Ours', smoke: 'BOUGHT FROM A PARTNER' } }])
    const texts = Object.values(doc.nodes).filter((one) => one.id.startsWith('legend-1-text-'))
    expect(texts).toHaveLength(3)
    expect(new Set(texts.map((one) => footprintBounds(one).minX)).size).toBe(1)
    // A text is written in the middle of its room: the words begin where the free sides of each are alike.
    const free = texts.map((one) => one.size.width - measureTextFromTable(one.label, LEGEND_TEXT_SIZE))
    expect(Math.max(...free) - Math.min(...free)).toBeLessThan(1.1)
  })

  it.each(['Bought from a partner, reviewed each year', 'THE WAREHOUSE OWNS IT', 'MWMWMWMWMWMWMWMWMWMWMW', 'mmmmwwww@@@@%%%%', '0123456789 (24 of them)', String.fromCodePoint(0x304b, 0x3046, 0x3082, 0x306e), 'W'.repeat(80)])('have room on one line: %s', (words) => {
    const { doc } = applyOps(bakery(), [{ op: 'addLegend', colours: { teal: words } }])
    const text = doc.nodes['legend-1-text-1']
    // A text breaks its lines 8 units short of each side (src/scene/nodes/labelLayout.ts).
    expect(measureTextFromTable(words, LEGEND_TEXT_SIZE)).toBeLessThanOrEqual(text.size.width - 16)
    expect(text.size.width - 16 - measureTextFromTable(words, LEGEND_TEXT_SIZE)).toBeLessThan(5)
    expect(footprintBounds(text).maxX).toBeLessThan(footprintBounds(doc.nodes['legend-1']).maxX)
  })

  it('lie beside their samples in the 3D view, whichever way the names of the drawing face', () => {
    for (const labelMode of ['flat', 'billboard']) {
      const { doc } = applyOps(bakery(), [{ op: 'setSettings', labelMode }, { ...LEGEND, connectors: true }])
      const texts = legendsStanding(doc).shapes.map((id) => doc.nodes[id]).filter((one) => one.kind === 'text')
      expect(texts.map((one) => one.style.labelMode), labelMode).toEqual(['flat', 'flat', 'flat'])
    }
  })

  it('are as large as the names of the shapes, in a drawing that sets their size too, each whole in its room', () => {
    const sized = (shapeFontSize?: number): NodeItem[] => {
      const { doc } = applyOps(bakery(), [...(shapeFontSize === undefined ? [] : [{ op: 'setSettings', shapeFontSize }]), { ...LEGEND, connectors: true }])
      return legendsStanding(doc).shapes.map((id) => doc.nodes[id]).filter((one) => one.kind === 'text')
    }
    expect(sized().map((one) => one.style.fontSize)).toEqual([LEGEND_TEXT_SIZE, LEGEND_TEXT_SIZE, LEGEND_TEXT_SIZE])
    expect(LEGEND_TEXT_SIZE).toBeGreaterThanOrEqual(20)
    for (const one of sized(30)) {
      expect(one.style.fontSize).toBe(2 * LEGEND_TEXT_SIZE)
      expect(measureTextFromTable(one.label, one.style.fontSize)).toBeLessThanOrEqual(one.size.width - 16)
      expect(one.size.depth).toBeGreaterThan(one.style.fontSize)
    }
  })

  it('stay the text that was sent, whatever they hold', () => {
    const markup = `${String.fromCodePoint(60)}b${String.fromCodePoint(62)}ours`
    const { doc } = applyOps(bakery(), [{ op: 'addLegend', colours: { teal: markup } }])
    expect(doc.nodes['legend-1-text-1'].label).toBe('<b>ours')
    expect(doc.nodes['legend-1-colour-1'].artSvg).not.toContain('ours')
  })
})

describe('addLegend with "colours" beside the connectors', () => {
  const twoStyles = (): ArchDocument => bakery([{ op: 'connect', from: 'bread', to: 'milk', style: { dash: 'dashed' } }])

  it('lists the styles of the connectors below the colours where two or more are in use', () => {
    const { doc, results } = applyOps(twoStyles(), [LEGEND])
    expect(results[0].ids?.filter((id) => id.includes('sample'))).toEqual(['legend-1-sample-3', 'legend-1-sample-4'])
    expect(wordsOf(shapesOf(doc, results[0])).slice(0, 2)).toEqual(['We bake it', 'We buy it'])
    expect(results[0].say).toMatch(/worn by 1 shape\. Below, 2 styles of connector: \(1\) .+; \(2\) .+\. It follows no later change/)
  })

  it('leaves them out with "connectors": false, and lists a single style with true', () => {
    expect(applyOps(twoStyles(), [{ ...LEGEND, connectors: false }]).results[0].ids).toHaveLength(5)
    expect(applyOps(bakery(), [LEGEND]).results[0].ids).toHaveLength(5)
    const one = applyOps(bakery(), [{ ...LEGEND, connectors: true }]).results[0]
    expect(one.ids).toHaveLength(7)
    expect(one.say).toContain(' Below, 1 style of connector: (1) ')
  })
})

describe('addLegend with "colours" sent again', () => {
  const once = applyOps(bakery(), [LEGEND]).doc
  const corner = (doc: ArchDocument): [number, number] => {
    const [zone] = legendsStanding(doc).zones
    return [footprintBounds(zone).minX, footprintBounds(zone).minZ]
  }

  it('takes the place of the legend that stands, with the colours as they are sent now', () => {
    const { doc, results } = applyOps(once, [{ op: 'addLegend', colours: { ...COLOURS, violet: 'We rent it' } }])
    expect([legendsIn(doc), corner(doc)]).toEqual([1, corner(once)])
    expect(coloursStanding(doc, doc.settings).map((row) => row.words)).toEqual(['We bake it', 'We buy it', 'We rent it'])
    expect(results[0].say).toContain(' It replaces the legend that stood: the 5 shapes of that one are removed. It follows no later change')
  })

  it('goes under everything where it would grow over a shape, and says so', () => {
    const [x, z] = corner(once)
    const low = footprintBounds(legendsStanding(once).zones[0]).maxZ
    const crowded = applyOps(once, [shape('Flour', 'smoke', x + 60, { layer: 'shop', position: { x: x + 60, z: low + 60 }, size: { width: 80, depth: 80 } })]).doc
    const { doc, results } = applyOps(crowded, [{ op: 'addLegend', colours: { ...COLOURS, violet: 'We rent it', sky: 'We lend it', pink: 'We try it' } }])
    const zone = footprintBounds(legendsStanding(doc).zones[0])
    expect(zone.minZ).toBeGreaterThan(z)
    expect(rectsIntersect(zone, footprintBounds(doc.nodes.flour))).toBe(false)
    expect(results[0].say).toContain('It stands under everything the diagram holds: a shape stands where it would have grown.')
  })

  it('says what is lost where a legend of the connectors alone takes its place', () => {
    const { doc, results } = applyOps(once, [{ op: 'addLegend' }])
    expect(coloursStanding(doc, doc.settings)).toEqual([])
    expect(results[0].say).toContain(' That one said what 2 colours mean: send "colours" to list them again. It follows no restyle')
  })
})

describe('addLegend refuses', () => {
  it.each<[string, Record<string, unknown>, RegExp]>([
    ['a name that is no colour', { colours: { grass: 'We bake it' } }, /"colours\.grass" must be a colour like "#3d6dff" or one of "white", "smoke", .+; got "grass"\./],
    ['one colour in two spellings', { colours: { teal: 'We bake it', '#1FC8B8': 'We buy it' } }, /names one colour twice, as "teal" and as "#1FC8B8"\. Give it one line of words\./],
    ['no colour', { colours: {} }, /"colours" names no colour\. Give each colour its words, like /],
    ['words that say nothing', { colours: { teal: ' ' } }, /"colours\.teal" must not be empty/],
    ['words on two lines', { colours: { teal: `We${String.fromCodePoint(10)}bake it` } }, /"colours\.teal" is one line of a legend: write its words without a line break\./],
    ['more letters than a line has room for', { colours: { teal: 'a'.repeat(81) } }, /too long \(81 characters; the limit is 80\)/],
    ['more than twelve colours', { colours: Object.fromEntries(Array.from({ length: 13 }, (_, at) => [`#0000${10 + at}`, 'One'])) }, /names 13 colours, and a legend lists 12 at the most/],
    ['a legend of nothing', { connectors: false }, /"connectors": false leaves a legend with nothing to list/],
  ])('%s', (_, sent, says) => {
    expect(refusal(bakery(), { op: 'addLegend', ...sent })).toMatch(says)
  })

  it('a diagram with no shape', () => {
    expect(refusal(createFromOps('Empty', []).doc, LEGEND)).toMatch(/holds no shape whose colour a legend could say\. Send addLegend after its shapes\./)
  })
})

describe('addLegend with "everywhere"', () => {
  const nested = (): ArchDocument =>
    bakery([
      { op: 'createSubDiagram', shape: 'bread', name: 'Dough' },
      { op: 'addLayer', diagram: 'Dough', name: 'Bench', id: 'bench' },
      shape('Knead', BAKED, 0, { diagram: 'Dough', layer: 'bench' }),
      { op: 'createSubDiagram', shape: 'milk', name: 'Dairy' },
    ])
  const EVERYWHERE = { ...LEGEND, everywhere: true }

  it('lays one in every diagram that holds a shape, on a layer that holds something', () => {
    const { doc, results } = applyOps(nested(), [EVERYWHERE])
    const [dough, dairy] = ['Dough', 'Dairy'].map((name) => Object.values(doc.diagrams ?? {}).find((one) => one.name === name) as DiagramContent)
    expect([legendsStanding(doc).zones.length, legendsStanding(dough).zones.length, legendsStanding(dairy).zones.length]).toEqual([1, 1, 0])
    expect(legendsStanding(dough).zones[0].layerId).toBe('bench')
    expect(coloursStanding(dough, doc.settings)).toEqual(coloursStanding(doc, doc.settings))
    expect(results[0].ids).toEqual([...legendsStanding(doc).shapes, ...legendsStanding(dough).shapes])
  })

  it('counts the shapes of the whole document, and says where the legends stand and where none does', () => {
    expect(applyOps(nested(), [EVERYWHERE]).results[0].say).toMatch(
      /^A legend of 2 colours: \(1\) "We bake it", #2f7d5b, worn by 3 shapes; \(2\) .+\. It stands in the diagram \(legend-1\), sub-diagram "Dough" \(\w+\) \(legend-\d\)\. 1 diagram has none: no shape stands there\. It follows no later change/,
    )
  })

  it('sent again takes the place of each, and leaves one in each', () => {
    const once = applyOps(nested(), [EVERYWHERE])
    const twice = applyOps(once.doc, [EVERYWHERE])
    expect(twice.results[0].removedShapes).toEqual(once.results[0].ids)
    expect(twice.results[0].say).toContain(' 2 of them take the place of a legend that stood.')
    expect(Object.keys(twice.doc.nodes)).toHaveLength(Object.keys(once.doc.nodes).length)
  })

  it('without "colours" lists the connectors of each diagram that has one', () => {
    const { doc, results } = applyOps(nested(), [{ op: 'addLegend', everywhere: true }])
    expect(legendsStanding(doc).zones).toHaveLength(1)
    expect(results[0].say).toMatch(/^A legend of the connector styles stands in the diagram \(legend-1\)\. 2 diagrams have none: no connector is there to list\./)
  })

  it.each([
    ['a layer', { layer: 'shop' }, /"layer" names a place in one diagram/],
    ['a point', { at: { x: 0, z: 0 } }, /"at" names a place in one diagram/],
    ['a diagram', { diagram: 'Dough' }, /"everywhere" already means every diagram of the document: leave "diagram" out\./],
  ])('is refused beside %s', (_, more, says) => {
    expect(refusal(nested(), { ...EVERYWHERE, ...more })).toMatch(says)
  })
})

describe('a legend in a drawing that is laid out', () => {
  /** Where each row of the legend stands, measured from its first one. */
  const standing = (doc: ArchDocument): Record<string, readonly number[]> => {
    const [rows] = legendsStanding(doc).rows
    const first = doc.nodes[rows[0]].position
    return Object.fromEntries(rows.map((id) => [id, [doc.nodes[id].position.x - first.x, doc.nodes[id].position.z - first.z].map(Math.round)]))
  }
  const legend = applyOps(bakery(), [LEGEND]).doc

  it.each([[{}], [{ direction: 'down' }], [{ strategy: 'grid' }], [{ layer: 'shop' }]])('keeps its words beside their samples, and its rows in its zone: layout %j', (asked) => {
    const laid = applyOps(legend, [{ op: 'layout', force: true, ...asked }]).doc
    expect(laid.nodes['legend-1'].position).not.toEqual(legend.nodes['legend-1'].position)
    expect(standing(laid)).toEqual(standing(legend))
    const zone = footprintBounds(laid.nodes['legend-1'])
    for (const id of legendsStanding(laid).rows.flat()) expect(rectsIntersect(zone, footprintBounds(laid.nodes[id])), id).toBe(true)
  })

  it('is clear of the shapes, and laid out again nothing moves', () => {
    const once = applyOps(legend, [{ op: 'layout', force: true }]).doc
    const zone = footprintBounds(once.nodes['legend-1'])
    for (const id of ['bread', 'cake', 'milk']) expect(rectsIntersect(zone, footprintBounds(once.nodes[id])), id).toBe(false)
    expect(applyOps(once, [{ op: 'layout', force: true }]).doc.nodes).toEqual(once.nodes)
  })
})
