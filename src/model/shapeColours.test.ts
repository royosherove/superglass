import { describe, expect, it } from 'vitest'
import { artworkFor, CLASSIC_THEME } from '../art/registry'
import { buildFragment, parseFragment, serializeFragment } from '../commands/fragment'
import { soundNode } from '../export/flat/sound'
import { inkFor, INK_DARK, INK_LIGHT, resolveTextColor } from './colors'
import { createDocument, createNode } from './defaults'
import { problems } from '../persistence/testing/documents'
import { asDrawn, autoMarkColor, backgroundPatch, colourParts, drawnFill, isRepainted, markPatch, resolveMarkColor, textPatch } from './shapeColours'
import { applyShapeTheme } from './themes'
import type { ArchDocument, AutoColor, NodeItem, NodeStyle, ShapeKind } from './types'
import { parseDocument, serializeDocument } from './validate'

const ORANGE = '#ed7100'
const WHITE = '#ffffff'
const FILL = { field: 'fill' }

function concept(id: string, theme = 'tiles', style: Partial<NodeStyle> = {}): NodeItem {
  return createNode({ concept: id, theme, layerId: 'l', style })
}
const drawn = (kind: ShapeKind) => createNode({ kind, layerId: 'l' })

/** A document in "Icon tiles" with one shape of a concept. */
function documentWith(node: NodeItem, theme = 'tiles'): ArchDocument {
  const doc = createDocument()
  doc.settings.shapeTheme = theme
  doc.nodes[node.id] = { ...node, layerId: doc.groundLayerId }
  return doc
}
const savedAndOpened = (doc: ArchDocument) => parseDocument(JSON.parse(serializeDocument(doc)))
const only = (doc: ArchDocument) => Object.values(doc.nodes)[0]

describe('which field is a shape\'s background and which its text', () => {
  it('a box and a note: the fill, and the name on them', () => {
    for (const node of [drawn('roundedBox'), drawn('note'), concept('model', CLASSIC_THEME)]) {
      expect(colourParts(node), node.kind).toEqual({ background: FILL, text: ['textColor'], nameApart: false })
    }
  })

  it('a free text: no background, because it is a text; its words', () => {
    expect(colourParts(drawn('text'))).toEqual({ background: { field: null, reason: 'text' }, text: ['textColor'], nameApart: false })
  })

  it('a zone: its floor, and its title', () => {
    expect(colourParts(drawn('zone'))).toEqual({ background: FILL, text: ['textColor'], nameApart: false })
  })

  it('a person and an image: the fill, nothing written on them, the name apart', () => {
    for (const node of [drawn('person'), drawn('actor'), drawn('image')]) {
      expect(colourParts(node), node.kind).toEqual({ background: FILL, text: [], nameApart: true })
    }
  })

  it('an "Icon tile" with a mark: the tile, the mark on it, the name apart', () => {
    expect(colourParts(concept('model'))).toEqual({ background: FILL, text: ['markColor'], nameApart: true })
  })

  it('an "Icon tile" with no mark, and a picture of another pack: the body, no text, the name apart', () => {
    const traces = createNode({ art: 'tiles/traces', layerId: 'l' })
    expect(colourParts(traces)).toEqual({ background: FILL, text: [], nameApart: true })
    expect(colourParts(concept('model', 'pictograms'))).toEqual({ background: FILL, text: [], nameApart: true })
  })

  it('"Notation"\'s Agent, a tile with no sign: a background that brings the whole tile with it, and no text; "As drawn" gives the plate back', () => {
    const agent = concept('agent', 'notation')
    expect(colourParts(agent)).toEqual({ background: FILL, text: [], nameApart: true })
    expect(backgroundPatch(agent, ORANGE)).toEqual({ fill: ORANGE, markColor: 'auto' })
    expect(markPatch(agent, WHITE)).toBeNull()
    expect(textPatch(agent, WHITE)).toBeNull()
    expect(asDrawn(agent)).toEqual({ fill: agent.style.fill, markColor: undefined })
    // Its neighbour with a sign takes both.
    expect(colourParts(concept('database', 'notation'))).toEqual({ background: FILL, text: ['markColor'], nameApart: true })
  })

  it('a "Silhouette" that carries its name on its face: the body, and the name on it', () => {
    const policy = createNode({ art: 'silhouettes/access-policy', layerId: 'l' })
    expect(artworkFor(policy)?.label).toBe('face')
    expect(colourParts(policy)).toEqual({ background: FILL, text: ['textColor'], nameApart: false })
  })

  it("AWS Lambda: its square and its sign in every picture theme, as a tile; a box with its name on it in \"Classic shapes\"", () => {
    for (const theme of ['tiles', 'notation', 'pictograms']) {
      expect(colourParts(concept('aws-lambda', theme)), theme).toEqual({ background: FILL, text: ['markColor'], nameApart: true })
    }
    expect(colourParts(concept('aws-lambda', CLASSIC_THEME))).toEqual({ background: FILL, text: ['textColor'], nameApart: false })
  })
})

describe('what choosing a colour writes', () => {
  it('a background on a tile with a mark brings the automatic mark colour, once', () => {
    const model = concept('model')
    expect(backgroundPatch(model, ORANGE)).toEqual({ fill: ORANGE, markColor: 'auto' })
    const chosen = { ...model, style: { ...model.style, markColor: WHITE } }
    expect(backgroundPatch(chosen, ORANGE)).toEqual({ fill: ORANGE })
  })

  it('a background on a plain box is the fill alone', () => {
    expect(backgroundPatch(drawn('roundedBox'), ORANGE)).toEqual({ fill: ORANGE })
    expect(backgroundPatch(createNode({ art: 'tiles/traces', layerId: 'l' }), ORANGE)).toEqual({ fill: ORANGE })
  })

  it('a box made from a concept takes the mark colour unseen, so that its pair arrives on its tile', () => {
    const model = concept('model', CLASSIC_THEME)
    expect(model.kind).not.toBe('art')
    expect(backgroundPatch(model, ORANGE)).toEqual({ fill: ORANGE, markColor: 'auto' })
    expect(textPatch(model, WHITE)).toEqual({ textColor: WHITE, markColor: WHITE })
  })

  it('a text colour: the mark of a tile, the name of a box, the words of a text', () => {
    expect(textPatch(concept('model'), WHITE)).toEqual({ markColor: WHITE })
    expect(textPatch(concept('model'), 'auto')).toEqual({ markColor: 'auto' })
    expect(textPatch(drawn('roundedBox'), WHITE)).toEqual({ textColor: WHITE })
    expect(textPatch(drawn('text'), WHITE)).toEqual({ textColor: WHITE })
  })

  it("AWS's own icon takes both as a tile does: the automatic mark colour beside its first background", () => {
    const lambda = concept('aws-lambda')
    expect(backgroundPatch(lambda, '#2563eb')).toEqual({ fill: '#2563eb', markColor: 'auto' })
    expect(textPatch(lambda, '#141b2d')).toEqual({ markColor: '#141b2d' })
    expect(asDrawn(lambda)).toEqual({ fill: ORANGE, markColor: undefined })
  })

  it("AWS's own icon saved with another fill is drawn in AWS's colour: its first mark colour is written with THAT, and later ones alone", () => {
    const stored = concept('bedrock', 'tiles', { fill: '#ff9900' })
    const teal = artworkFor(stored)?.bodyFill
    expect(teal).toBe('#01a88d')
    expect(drawnFill(stored)).toBe(teal)
    expect(markPatch(stored, WHITE)).toEqual({ fill: teal, markColor: WHITE })
    expect(textPatch(stored, 'auto')).toEqual({ fill: teal, markColor: 'auto' })
    // In a person's colours the fill is what is drawn, and the mark's colour is written alone.
    const coloured = { ...stored, style: { ...stored.style, markColor: WHITE } }
    expect(drawnFill(coloured)).toBe('#ff9900')
    expect(markPatch(coloured, '#141b2d')).toEqual({ markColor: '#141b2d' })
    // A tile's fill was always what is drawn.
    expect(drawnFill(concept('model', 'tiles', { fill: ORANGE }))).toBe(ORANGE)
    expect(markPatch(drawn('roundedBox'), WHITE)).toBeNull()
  })

  it('no background for a text, and no text colour where nothing is written on the shape', () => {
    expect(backgroundPatch(drawn('text'), ORANGE)).toBeNull()
    expect(textPatch(drawn('person'), WHITE)).toBeNull()
    expect(textPatch(concept('model', 'pictograms'), WHITE)).toBeNull()
  })

  it('"As drawn" writes the fill the picture was drawn in, and the mark colour as undefined', () => {
    const patch = asDrawn(concept('model', 'tiles', { fill: ORANGE, markColor: WHITE }))
    expect(patch).toEqual({ fill: '#b18cff', markColor: undefined })
    expect(patch && 'markColor' in patch).toBe(true)
  })

  it.each([
    ["AWS's Lambda", 'aws-lambda', '#ed7100'],
    ['a Slack', 'slack', '#7b2a86'],
    ['a GitHub', 'github', '#2b313c'],
    ['a Person, a picture with no mark', 'person', '#7c879b'],
  ])('%s made blue is repainted, and "As drawn" gives it its own background back', (_, id, own) => {
    const fresh = concept(id)
    expect(isRepainted(fresh)).toBe(false)
    const blue = { ...fresh, style: { ...fresh.style, ...backgroundPatch(fresh, '#2563eb') } }
    expect(isRepainted(blue)).toBe(true)
    expect(asDrawn(blue)).toMatchObject({ fill: own, markColor: undefined })
    expect(isRepainted({ ...blue, style: { ...blue.style, ...asDrawn(blue) } })).toBe(false)
  })

  it('a mark colour alone is a repaint too; AWS\'s icon saved with another fill and no mark colour is as AWS drew it', () => {
    expect(isRepainted(concept('slack', 'tiles', { markColor: 'auto' }))).toBe(true)
    expect(isRepainted(concept('bedrock', 'tiles', { fill: '#ff9900' }))).toBe(false)
  })

  it('a plain box is no picture: it has no colours it was drawn in', () => {
    const box = { ...drawn('roundedBox'), style: { ...drawn('roundedBox').style, fill: ORANGE } }
    expect(asDrawn(box)).toBeNull()
    expect(isRepainted(box)).toBe(false)
  })

  it('a mixed selection: each shape takes its own patch', () => {
    const shapes = [concept('model'), drawn('roundedBox'), concept('aws-lambda'), drawn('text')]
    const pair = { fill: ORANGE, markColor: 'auto' }
    expect(shapes.map((node) => backgroundPatch(node, ORANGE))).toEqual([pair, { fill: ORANGE }, pair, null])
    expect(shapes.map((node) => textPatch(node, WHITE))).toEqual([{ markColor: WHITE }, { textColor: WHITE }, { markColor: WHITE }, { textColor: WHITE }])
  })
})

describe('the colour a mark is drawn in', () => {
  const mark = (style: Partial<NodeStyle>) => {
    const model = concept('model', 'tiles', style)
    return resolveMarkColor(model, artworkFor(model))
  }

  it('the chosen colour; with none chosen the picture\'s own; null for a shape with no mark', () => {
    expect(mark({ fill: ORANGE, markColor: WHITE })).toBe(WHITE)
    expect(mark({ fill: ORANGE })).toBe('#141b2d')
    expect(resolveMarkColor(drawn('roundedBox'), null)).toBeNull()
    // AWS's sign: white as AWS drew it, and the chosen colour.
    const lambda = concept('aws-lambda')
    expect(resolveMarkColor(lambda, artworkFor(lambda))).toBe(WHITE)
    const navy = concept('aws-lambda', 'tiles', { markColor: '#0b1f4d' })
    expect(resolveMarkColor(navy, artworkFor(navy))).toBe('#0b1f4d')
  })

  it.each([
    ['#ed7100', INK_LIGHT],
    ['#ff6b63', INK_LIGHT],
    ['#8f7df2', INK_LIGHT],
    ['#3d6dff', INK_LIGHT],
    ['#0b1f4d', INK_LIGHT],
    ['#ff9a3d', INK_DARK],
    ['#2fc55e', INK_DARK],
    ['#ffd23f', INK_DARK],
  ])('"automatic" on %s is %s: the ink a box\'s name takes on that fill', (fill, ink) => {
    expect(mark({ fill, markColor: 'auto' })).toBe(ink)
    expect(autoMarkColor({ fill })).toBe(ink)
    expect(inkFor(fill)).toBe(ink)
    const box = createNode({ kind: 'roundedBox', layerId: 'l', style: { fill } })
    expect(resolveTextColor(box, '#ffffff')).toBe(ink)
  })
})

describe('the field `markColor` in a file, a fragment, an export and a theme switch', () => {
  it.each<[string, AutoColor | undefined]>([['a colour', WHITE], ['automatic', 'auto'], ['none', undefined]])('%s is saved and opened as it was, with no repair', (_, markColor) => {
    const doc = documentWith(concept('model', 'tiles', { fill: ORANGE, markColor }))
    const opened = savedAndOpened(doc)
    expect(opened.repairs).toBe(0)
    expect(only(opened.doc).style.markColor).toBe(markColor)
    expect('markColor' in only(opened.doc).style).toBe(markColor !== undefined)
    expect(savedAndOpened(opened.doc).doc).toEqual(opened.doc)
    expect(serializeDocument(doc).includes('markColor')).toBe(markColor !== undefined)
  })

  it('a value that is no colour is dropped with one repair, as an optional field is', () => {
    const raw = JSON.parse(serializeDocument(documentWith(concept('model', 'tiles', { markColor: WHITE }))))
    Object.values(raw.nodes as Record<string, { style: Record<string, unknown> }>)[0].style.markColor = 'chartreuse'
    const opened = parseDocument(raw)
    expect(opened.repairs).toBe(1)
    expect(opened.warnings[0]).toContain('"style.markColor"')
    expect('markColor' in only(opened.doc).style).toBe(false)
  })

  it('the persistence tests\' own judge takes a drawing with a mark colour as sound, and refuses one whose mark colour is no colour', () => {
    const doc = savedAndOpened(documentWith(concept('model', 'tiles', { fill: ORANGE, markColor: WHITE }))).doc
    expect(problems(doc)).toEqual([])
    const model = only(doc)
    const wrong = { ...doc, nodes: { [model.id]: { ...model, style: { ...model.style, markColor: 'chartreuse' } } } }
    expect(problems(wrong)).toEqual([`shape ${model.id} mark colour`])
  })

  it('after "As drawn" a drawing is saved and opened as if no colour had ever been set', () => {
    const never = documentWith(concept('model'))
    const model = only(never)
    const set: ArchDocument = { ...never, nodes: { [model.id]: { ...model, style: { ...model.style, fill: ORANGE, markColor: WHITE } } } }
    const back: ArchDocument = { ...set, nodes: { [model.id]: { ...model, style: { ...only(set).style, ...asDrawn(only(set)) } } } }
    expect(serializeDocument(back)).toBe(serializeDocument(never))
    expect(savedAndOpened(back).doc).toEqual(savedAndOpened(never).doc)
  })

  it('a fragment copied to another diagram keeps it, and brings none where there was none', () => {
    const doc = documentWith(concept('model', 'tiles', { fill: ORANGE, markColor: WHITE }))
    const plain = concept('agent')
    doc.nodes[plain.id] = { ...plain, layerId: doc.groundLayerId }
    const fragment = buildFragment(doc, Object.keys(doc.nodes), doc.groundLayerId)
    const read = parseFragment(serializeFragment(fragment as NonNullable<typeof fragment>))
    const styles = read?.nodes.map((node) => node.style) ?? []
    expect(styles.map((style) => style.markColor)).toEqual([WHITE, undefined])
    expect('markColor' in styles[1]).toBe(false)
  })

  it('the exports\' sound shape keeps it and adds none', () => {
    const set = concept('model', 'tiles', { fill: ORANGE, markColor: '#FFF' })
    expect(soundNode(set).style.markColor).toBe(WHITE)
    expect(soundNode({ ...set, style: { ...set.style, markColor: 'auto' } }).style.markColor).toBe('auto')
    expect('markColor' in soundNode(concept('model')).style).toBe(false)
  })

  it('on the way to "Classic shapes" the mark\'s colour becomes the name\'s, and the way back gives the tile it was', () => {
    for (const caption of ['auto', '#45b6ff'] as const) {
      const doc = documentWith(concept('model', 'tiles', { fill: ORANGE, markColor: WHITE, textColor: caption }))
      const classic = applyShapeTheme(doc, CLASSIC_THEME)
      expect(only(classic).kind, caption).not.toBe('art')
      // An orange box with a white name; the caption's colour waits, unseen, where the mark's was.
      expect(only(classic).style, caption).toMatchObject({ fill: ORANGE, textColor: WHITE, markColor: caption })
      expect(resolveTextColor(only(classic), '#ffffff'), caption).toBe(WHITE)
      expect(applyShapeTheme(classic, 'tiles').nodes, caption).toEqual(doc.nodes)
    }
  })

  it('between two themes whose names stand under the shape nothing changes places, and a shape with no mark colour gains none', () => {
    const doc = documentWith(concept('model', 'tiles', { fill: ORANGE, markColor: WHITE, textColor: '#45b6ff' }))
    expect(only(applyShapeTheme(doc, 'slate')).style).toMatchObject({ markColor: WHITE, textColor: '#45b6ff' })
    const plain = applyShapeTheme(documentWith(concept('model', 'tiles', { textColor: '#45b6ff' })), CLASSIC_THEME)
    expect(only(plain).style.textColor).toBe('#45b6ff')
    expect('markColor' in only(plain).style).toBe(false)
  })

  it("AWS's icon in a person's colours becomes a box in those colours: its fill, and its sign's colour as its name's", () => {
    const doc = documentWith(concept('aws-lambda', 'tiles', { fill: '#2563eb', markColor: WHITE }))
    const classic = applyShapeTheme(doc, CLASSIC_THEME)
    expect(only(classic).kind).not.toBe('art')
    expect(only(classic).style).toMatchObject({ fill: '#2563eb', textColor: WHITE })
    expect(applyShapeTheme(classic, 'tiles').nodes).toEqual(doc.nodes)
  })

  it('a pair chosen on a box in "Classic shapes" arrives in "Icon tiles" as an orange tile with a white mark', () => {
    const doc = documentWith(concept('model', CLASSIC_THEME), CLASSIC_THEME)
    const box = only(doc)
    const style = { ...box.style, ...backgroundPatch(box, ORANGE) }
    const paired: NodeItem = { ...box, style: { ...style, ...textPatch({ ...box, style }, WHITE) } }
    const tiles = applyShapeTheme({ ...doc, nodes: { [box.id]: paired } }, 'tiles')
    expect(only(tiles)).toMatchObject({ kind: 'art', art: 'tiles/model', style: { fill: ORANGE, markColor: WHITE, textColor: WHITE } })
    expect(resolveMarkColor(only(tiles), artworkFor(only(tiles)))).toBe(WHITE)
  })
})
