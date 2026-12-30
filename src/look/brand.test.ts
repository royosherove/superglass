import { describe, expect, it } from 'vitest'
import { applyOps } from '../api/ops'
import type { Op } from '../api/ops'
import { defaultShapeTheme, formerFillsOf, hasOfficialArt, setFormerFills } from '../art/registry'
import { createDocument, createEdge, createNode, LAYER_COLORS } from '../model/defaults'
import { shapeThemeOf } from '../model/themes'
import type { ArchDocument, Layer, NodeItem } from '../model/types'
import { loadSample, SAMPLES } from '../samples'
import { applyBrand, brandWork, fontKeptSays, keptOfBrand, THING_AS_RULES, usualStyle } from './brand'
import type { Brand, BrandKept, BrandTurn } from './brand'
import { keptOf, withKept } from './kept'
import { applyLook } from './palette'
import { brandOf, CRUMB, file, SPOKE } from './testing/brandsMadeUp'

const PLUM = '#4a1d3f'
const RUST = '#b5482a'
const crumb = brandOf(CRUMB)
const spoke = brandOf(SPOKE)

const drawn = (ops: Op[], doc: ArchDocument = createDocument('Bakery')): ArchDocument => applyOps(doc, ops).doc
/** An oven, a store, a shelf with a zone round it, a note, a text, and a diagram inside the oven. */
const BAKERY: Op[] = [
  { op: 'addShape', id: 'oven', kind: 'box', label: 'Oven' },
  { op: 'addShape', id: 'flour', concept: 'database', label: 'Flour' },
  { op: 'addShape', id: 'shop', kind: 'zone', label: 'Shop' },
  { op: 'addShape', id: 'says', kind: 'text', label: 'Open at seven' },
  { op: 'connect', id: 'heat', from: 'flour', to: 'oven' },
  { op: 'createSubDiagram', shape: 'oven', name: 'inside' },
  { op: 'addShape', id: 'dough', kind: 'box', label: 'Dough', diagram: 'inside' },
  { op: 'addShape', id: 'bread', kind: 'box', label: 'Bread', diagram: 'inside' },
  { op: 'connect', id: 'rise', from: 'dough', to: 'bread', diagram: 'inside' },
]
const bakery = drawn(BAKERY)
const inside = (doc: ArchDocument, id: string): NodeItem => Object.values(doc.diagrams ?? {})[0].nodes[id]
/** A drawing with a brand on it, as its door would keep it. */
const laid = (doc: ArchDocument, brand: Brand | 'none', kept?: BrandKept): BrandTurn => applyBrand(doc, brand, kept)

describe('a brand laid on a drawing', () => {
  const before = structuredClone(bakery)
  const turn = laid(bakery, crumb)
  const { nodes, edges, layers, settings } = turn.doc

  it('colours what is as it came, in every diagram, by the last rule that holds', () => {
    expect(settings.background).toBe('#f7f1e5')
    expect([nodes.oven.style.fill, nodes.flour.style.fill, inside(turn.doc, 'dough').style.fill]).toEqual([PLUM, RUST, PLUM])
    expect(nodes.shop.style).toEqual({ ...bakery.nodes.shop.style, stroke: PLUM })
    expect(nodes.says.style.fill).toBe(bakery.nodes.says.style.fill)
    expect([edges.heat.style.color, Object.values(turn.doc.diagrams ?? {})[0].edges.rise.style.color]).toEqual([PLUM, PLUM])
    expect(layers[0]).toMatchObject({ color: PLUM, solid: 1, sheetTint: 0.4 })
  })

  it('writes a colour of words where it reads: on the plum box, and not beside a tile on the light canvas', () => {
    expect(nodes.oven.style.textColor).toBe('#ffffff')
    expect(nodes.flour.style.textColor).toBe('auto')
    expect(turn.count.unread).toEqual({ names: 3, connectors: 0 })
  })

  it('says what it wrote and what a door does with it', () => {
    expect(turn.count).toMatchObject({ shapes: 5, connectors: 2, layers: 2, diagrams: 2, left: { shapes: 0, connectors: 0, layers: 0, ids: [], settings: [] }, official: 0 })
    expect(turn.kept).toEqual(keptOfBrand(crumb))
    expect(turn.start).toEqual({ look: 'iso' })
    expect(turn.font).toEqual({ name: 'Kettle Sans', regular: 'KettleSans.ttf' })
    const slides = 'Slides (export --format pptx) are set in it, and whoever opens them needs the font.'
    expect(fontKeptSays({ name: 'Kettle Sans' })).toBe(`The font "Kettle Sans" is kept as a name: nothing is drawn in it without its file. ${slides}`)
    expect(fontKeptSays({ name: 'Kettle Sans', regular: 'KettleSans.ttf' })).toContain('Its file KettleSans.ttf could not be read: superglass brand font <id> <file.ttf> gives')
    expect(fontKeptSays({ name: 'Kettle Sans', regular: 'KettleSans.ttf', cuts: { regular: { hash: '0'.repeat(64), widths: [[0x41, [600]]] } } })).toBe(`The words of the drawing are drawn in the font "Kettle Sans", in the app and in the files that leave it. A 3D model (.glb) keeps the usual font. ${slides}`)
  })

  it('leaves the given drawing as it was, and a start view where the main diagram has one', () => {
    expect(bakery).toEqual(before)
    expect(laid(drawn([{ op: 'saveView', name: 'Front', look: 'front', start: true }], bakery), crumb).start).toBeUndefined()
  })

  it('laid again it changes nothing, and what came since joins it', () => {
    const again = laid(turn.doc, crumb, turn.kept)
    expect(again.doc).toBe(turn.doc)
    expect(again.count).toMatchObject({ shapes: 0, connectors: 0, layers: 0, diagrams: 0 })
    const since = drawn([{ op: 'addShape', id: 'till', kind: 'box', label: 'Till' }], turn.doc)
    const more = laid(since, crumb, turn.kept)
    expect(more.count).toMatchObject({ shapes: 1, connectors: 0, layers: 0, diagrams: 1 })
    expect(more.doc.nodes.till.style.fill).toBe(PLUM)
    expect(more.doc.nodes.oven).toBe(since.nodes.oven)
  })

  it('"none" gives back what every value was as it came', () => {
    const off = laid(turn.doc, 'none', turn.kept)
    expect(off.doc).toEqual(bakery)
    expect(off.kept).toBeUndefined()
    expect(laid(bakery, 'none').doc).toBe(bakery)
  })

  it('another brand takes its place, and is what it would be on the drawing as it came', () => {
    const other = laid(turn.doc, spoke, turn.kept)
    expect(other.doc).toEqual(laid(bakery, spoke).doc)
    expect(other.doc.edges.heat.style).toMatchObject({ color: '#9fe3c4', width: 4 })
  })
})

describe('what somebody chose', () => {
  const chosen = drawn(
    [
      { op: 'updateShape', shape: 'oven', style: { fill: 'red' } },
      { op: 'updateShape', shape: 'shop', style: { stroke: 'teal' } },
      { op: 'updateConnector', connector: 'heat', style: { color: 'orange' } },
      { op: 'updateLayer', layer: bakery.layers[0].id, color: '#123456' },
      { op: 'setSettings', background: 'paper' },
      { op: 'updateShape', shape: 'dough', diagram: 'inside', style: { textColor: 'yellow' } },
    ],
    bakery,
  )

  it('stays, a colour, a line and a letter alike, and is counted and named', () => {
    const { doc, count } = laid(chosen, crumb)
    expect(doc.nodes.oven.style.fill).toBe('#ff6b63')
    expect(doc.nodes.shop.style.stroke).toBe('#12a89b')
    expect(doc.edges.heat.style.color).toBe('#f08a24')
    expect(doc.layers[0].color).toBe('#123456')
    expect(doc.settings.background).toBe('#f3f5f9')
    expect(inside(doc, 'dough').style).toMatchObject({ fill: PLUM, textColor: '#f2c200' })
    expect(count.left).toEqual({ shapes: 3, connectors: 1, layers: 1, ids: ['oven', 'shop', 'heat', 'dough'], settings: ['background'] })
  })

  it('the words on a fill that stays are asked of that fill', () => {
    const { doc, count } = laid(chosen, crumb)
    expect(doc.nodes.oven.style.textColor).toBe('auto')
    expect(count.unread.names).toBeGreaterThan(0)
  })

  it('stays when the brand is laid again, when another is laid and when it is taken off', () => {
    const first = laid(chosen, crumb)
    const recoloured = drawn([{ op: 'updateShape', shape: 'bread', diagram: 'inside', style: { fill: 'sky' } }], first.doc)
    expect(inside(laid(recoloured, crumb, first.kept).doc, 'bread').style.fill).toBe('#45b6ff')
    expect(inside(laid(recoloured, spoke, first.kept).doc, 'bread').style.fill).toBe('#45b6ff')
    const off = laid(recoloured, 'none', first.kept).doc
    expect(inside(off, 'bread').style.fill).toBe('#45b6ff')
    expect(off.nodes).toEqual(chosen.nodes)
  })

  it('the canvas of a diagram inside a shape stays, and its names are asked of that canvas', () => {
    const own = structuredClone(bakery)
    Object.values(own.diagrams ?? {})[0].background = '#000000'
    const { doc } = laid(own, brandOf(file({ settings: { background: 'white' }, connectors: { color: PLUM } })))
    expect(Object.values(doc.diagrams ?? {})[0].background).toBe('#000000')
    expect([doc.edges.heat.style.color, Object.values(doc.diagrams ?? {})[0].edges.rise.style.color]).toEqual([PLUM, 'auto'])
  })
})

describe('what a brand never takes', () => {
  it('an official icon keeps its colours, its picture and its turn, and takes how its name is written', () => {
    const made = drawn([{ op: 'addShape', id: 'fn', concept: 'aws-lambda', label: 'Bake' }, { op: 'addShape', id: 'box', kind: 'box', label: 'Box' }])
    expect(hasOfficialArt(made.nodes.fn)).toBe(true)
    made.nodes.fn.rotation = 30
    const { doc, count } = laid(made, brandOf(file({ settings: { background: 'white', shapeTheme: 'notation' }, shapes: [{ where: {}, style: { fill: PLUM, stroke: PLUM, markColor: 'white', opacity: 0.5, textColor: PLUM, italic: true } }] })))
    expect(doc.nodes.fn).toEqual({ ...made.nodes.fn, style: { ...made.nodes.fn.style, textColor: PLUM, italic: true } })
    expect(doc.nodes.box.style.fill).toBe(PLUM)
    expect(count.official).toBe(1)
  })

  it('a band of a Sankey keeps its colour, and a connector its dashes and its heads', () => {
    const doc = structuredClone(bakery)
    doc.edges.heat = { ...doc.edges.heat, sankey: 's1', style: { ...doc.edges.heat.style } }
    doc.edges.role = createEdge({ id: 'role', source: 'flour', target: 'oven', style: { dash: 'dotted', arrowEnd: 'none' } })
    const turn = laid(doc, crumb)
    expect(turn.doc.edges.heat).toBe(doc.edges.heat)
    expect(turn.doc.edges.role.style).toEqual({ ...doc.edges.role.style, color: PLUM })
  })

  it('a word that a shape does not show is not written on it', () => {
    const { nodes } = laid(bakery, brandOf(file({ shapes: [{ where: {}, style: { radius: 12, frame: 'brackets', fillOpacity: 0.2, iconMode: 'outline' } }] }))).doc
    expect(nodes.oven.style).toEqual({ ...bakery.nodes.oven.style, radius: 12 })
    expect(nodes.shop.style).toEqual({ ...bakery.nodes.shop.style, radius: 12, frame: 'brackets', fillOpacity: 0.2 })
    expect(nodes.flour.style).toEqual({ ...bakery.nodes.flour.style, iconMode: 'outline' })
    expect(nodes.says.style).toEqual(bakery.nodes.says.style)
  })
})

describe('the parts that turn more than one word', () => {
  it('a gradient lies on what draws one, its middle is the fill of the rest, and it goes as it came', () => {
    const brand = brandOf(file({ settings: { backgroundFrom: 'white', backgroundTo: '#f7f1e5' }, shapes: [{ where: {}, style: { fillFrom: PLUM, fillTo: RUST, fillDirection: 'right' } }] }))
    const { doc, kept } = laid(bakery, brand)
    expect(doc.nodes.oven.style).toMatchObject({ fillFrom: PLUM, fillTo: RUST, fillDirection: 'right' })
    expect(doc.nodes.flour.style).not.toHaveProperty('fillFrom')
    expect(doc.nodes.flour.style.fill).toBe(doc.nodes.oven.style.fill)
    expect(doc.settings).toMatchObject({ backgroundFrom: '#ffffff', backgroundTo: '#f7f1e5' })
    expect(laid(doc, brand, kept).doc).toBe(doc)
    expect(laid(doc, 'none', kept).doc).toEqual(bakery)
  })

  it('the shape theme of a brand is worn, the colours lie on its pictures, and "none" gives the usual theme back', () => {
    const plain = drawn([{ op: 'setSettings', shapeTheme: 'classic' }], bakery)
    const brand = brandOf(file({ settings: { shapeTheme: 'tiles' }, shapes: [{ where: { concept: 'database' }, style: { fill: PLUM } }] }))
    const { doc, kept } = laid(plain, brand)
    expect([shapeThemeOf(doc), doc.nodes.flour.kind, doc.nodes.flour.style.fill, doc.nodes.flour.style.markColor]).toEqual(['tiles', 'art', PLUM, 'auto'])
    expect(laid(doc, 'none', kept).doc.settings.shapeTheme).toBe(defaultShapeTheme())
    expect(laid(doc, 'none', kept).doc.nodes.flour.style).not.toHaveProperty('markColor')
  })

  it('a size of the text on shapes keeps every share, and laid again in another size the brand is still the brand', () => {
    const sized = (shapeFontSize: number): Brand => brandOf(file({ settings: { shapeFontSize }, shapes: [{ where: { kind: 'zone' }, style: { fontSize: 40 } }] }))
    const first = laid(bakery, sized(30))
    expect([first.doc.settings.shapeFontSize, first.doc.nodes.oven.style.fontSize, first.doc.nodes.shop.style.fontSize]).toEqual([30, 30, 40])
    const second = laid(first.doc, sized(20), first.kept)
    expect([second.doc.nodes.oven.style.fontSize, second.doc.nodes.shop.style.fontSize, second.count.left.shapes]).toEqual([20, 40, 0])
    expect(laid(second.doc, 'none', second.kept).doc).toEqual(bakery)
  })

  it('a colour of a later rule takes the place of a gradient, a gradient that of a colour, and null gives back what the shape comes with', () => {
    const run = { fillFrom: PLUM, fillTo: RUST }
    const ofRules = (...styles: object[]): object => laid(bakery, brandOf(file({ shapes: styles.map((style) => ({ where: { kind: 'box' }, style })) }))).doc.nodes.oven.style
    expect(ofRules(run, { fill: RUST })).toEqual({ ...bakery.nodes.oven.style, fill: RUST })
    expect(ofRules({ fill: RUST }, run)).toMatchObject(run)
    expect(ofRules(run, { fill: null })).toEqual(bakery.nodes.oven.style)
  })

  it('the size of a rule is said beside the size of its brand: in a drawing whose text somebody made larger it is larger by as much', () => {
    const large = drawn([{ op: 'setSettings', shapeFontSize: 30 }], bakery)
    const { doc, count } = laid(large, brandOf(file({ settings: { shapeFontSize: 20 }, shapes: [{ where: { kind: 'zone' }, style: { fontSize: 40 } }] })))
    expect([doc.settings.shapeFontSize, doc.nodes.oven.style.fontSize, doc.nodes.shop.style.fontSize]).toEqual([30, 30, 60])
    expect(count.left.settings).toEqual(['shapeFontSize'])
  })

  it('a size at which a text would lose its share is not laid, and is counted', () => {
    const huge = drawn([{ op: 'updateShape', shape: 'oven', style: { fontSize: 900 } }], bakery)
    const { doc, count } = laid(huge, brandOf(file({ settings: { shapeFontSize: 30 } })))
    expect(doc).toBe(huge)
    expect(count.left.settings).toEqual(['shapeFontSize'])
  })

  it('the ink of a mark comes with the fill of the brand and goes with it, and stays beside a fill that somebody chose since', () => {
    const { doc, kept } = laid(bakery, crumb)
    expect([bakery.nodes.flour.style.markColor, doc.nodes.flour.style.markColor]).toEqual([undefined, 'auto'])
    const since = drawn([{ op: 'updateShape', shape: 'flour', style: { fill: 'sky' } }], doc)
    expect(laid(since, 'none', kept).doc.nodes.flour.style).toMatchObject({ fill: '#45b6ff', markColor: 'auto' })
    const usual = brandOf(file({ shapes: [{ where: {}, style: { fill: bakery.nodes.flour.style.fill } }] }))
    expect(laid(bakery, usual).doc.nodes.flour).toBe(bakery.nodes.flour)
  })

  it('a body colour that a shape theme gave in an earlier state is not taken for a choice', () => {
    const theme = shapeThemeOf(bakery)
    const before = formerFillsOf(theme)
    setFormerFills(theme, ['#abcdef'])
    try {
      const old = structuredClone(bakery)
      old.nodes.flour.style.fill = '#abcdef'
      expect(laid(old, crumb).doc.nodes.flour.style.fill).toBe(RUST)
    } finally {
      setFormerFills(theme, before)
    }
  })

  it('the words of a connector are read against their own plate, else against the canvas', () => {
    const withWords = (connectors: object): object => laid(bakery, brandOf(file({ settings: { background: 'white' }, connectors }))).doc.edges.heat.style
    expect(withWords({ textColor: 'white', textBackground: PLUM })).toMatchObject({ textColor: '#ffffff', textBackground: PLUM })
    expect(withWords({ textColor: 'white' })).toEqual(bakery.edges.heat.style)
  })

  it('a drawing that was turned dark is first as it was drawn, and dark again when the brand is taken off', () => {
    const turn = applyLook(bakery, 'dark')
    const dark = { ...turn.doc, settings: withKept(turn.doc.settings, turn.kept) }
    const first = laid(dark, crumb)
    expect(first.doc).toEqual(laid(bakery, crumb).doc)
    const look = applyLook(first.doc, 'neon')
    const neon = { ...look.doc, settings: withKept(look.doc.settings, look.kept) }
    const off = laid(neon, 'none', first.kept).doc
    expect(off.settings.palette).toBe('neon')
    expect(applyLook(off, 'none', keptOf(off.settings)).doc.nodes).toEqual(bakery.nodes)
  })
})

describe('a drawing whose inner diagram is open', () => {
  it('takes the brand in the diagram on the stage and in the one under it', () => {
    const [sub] = Object.values(bakery.diagrams ?? {})
    const open: ArchDocument = { ...bakery, layers: sub.layers, groundLayerId: sub.groundLayerId, nodes: sub.nodes, edges: sub.edges, views: sub.views, openDiagramId: sub.id, trail: [{ diagramId: null, viaNodeId: 'oven', layers: bakery.layers, groundLayerId: bakery.groundLayerId, nodes: bakery.nodes, edges: bakery.edges, views: bakery.views }] }
    const { doc, count, start } = laid(open, crumb)
    expect([doc.nodes.dough.style.fill, doc.trail?.[0].nodes.oven.style.fill]).toEqual([PLUM, PLUM])
    expect(count).toMatchObject({ shapes: 5, connectors: 2, diagrams: 2 })
    expect(start).toEqual({ look: 'iso' })
  })
})

it('every example takes a brand, takes it once, and is as it came without it, but for which stock colour a layer has', () => {
  const stock = (layer: Layer): Layer => (LAYER_COLORS.includes(layer.color) ? { ...layer, color: 'stock' } : layer)
  const inStock = (doc: ArchDocument): ArchDocument => ({ ...doc, layers: doc.layers.map(stock), diagrams: Object.fromEntries(Object.entries(doc.diagrams ?? {}).map(([id, sub]) => [id, { ...sub, layers: sub.layers.map(stock) }])) })
  // A drawing that comes dark or neon is as it was drawn once a brand was on it.
  for (const { id } of SAMPLES) {
    const doc = loadSample(id)
    if (!doc || doc.settings.palette !== undefined) continue
    const turn = laid(doc, crumb)
    expect(turn.doc, id).not.toBe(doc)
    expect(laid(turn.doc, crumb, turn.kept).doc, id).toBe(turn.doc)
    expect(inStock(laid(turn.doc, 'none', turn.kept).doc), id).toEqual(inStock(doc))
  }
})

describe('the work of a brand', () => {
  it('is told from the counts alone: a hundred rules on twenty thousand shapes', () => {
    const doc = createDocument('Many')
    doc.nodes = Object.fromEntries(Array.from({ length: 20_000 }, (_, at) => [`n${at}`, at === 0 ? made0 : new Proxy(made0, { get: () => expect.unreachable('a shape was read') })]))
    const rules = brandOf(file({ shapes: Array.from({ length: 100 }, () => ({ where: {}, style: { bold: true } })) }))
    expect(brandWork(doc, rules)).toBe((100 + THING_AS_RULES) * 20_000 + THING_AS_RULES)
    expect(brandWork(doc, rules, keptOfBrand(rules))).toBe((200 + 2 * THING_AS_RULES) * 20_000 + 2 * THING_AS_RULES)
    expect(brandWork(doc, 'none')).toBe(THING_AS_RULES * 20_001)
  })
  const made0 = createNode({ id: 'n0', kind: 'box', layerId: 'l' })
})

it('the usual style of a new shape is the style that it was made with', () => {
  for (const node of Object.values(bakery.nodes)) expect(usualStyle(node, { shapeTheme: shapeThemeOf(bakery) })).toEqual(node.style)
})
