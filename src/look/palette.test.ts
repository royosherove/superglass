import { describe, expect, it } from 'vitest'
import { applyOps } from '../api'
import { artworkFor, CLASSIC_THEME, shapeThemes } from '../art/registry'
import { contrast, labelOnBackground, mix, resolveEdgeColor, resolveStroke, resolveTextColor } from '../model/colors'
import { BACKGROUNDS, conceptLook, CONCEPTS, createDocument, KINDS, LAYER_COLORS, LINE_COLORS, PALETTE } from '../model/defaults'
import { contentOf, flattenToRoot } from '../model/diagrams'
import { CONNECTOR_DRAWN, SHAPE_DRAWN, withoutDrawn } from '../model/drawn'
import { HOME_LOOP_COLORS } from '../model/homeLoop'
import { liveDiagrams } from '../model/insideEnds'
import { bandsOf, barsOf } from '../model/sankey'
import { SANKEY_HUES } from '../model/sankeyStyle'
import { budget } from '../model/testing/sankeys'
import type { ArchDocument, NodeItem } from '../model/types'
import { serializeDocument } from '../model/validate'
import { loadSample, SAMPLES } from '../samples'
import { keptOf, withKept } from './kept'
import { applyLook, connectorTurned, lookGround, LOOKS, lookWrites, madeAutomatic, READS, shapeTurned, themeDrawn, turned } from './palette'
import type { Look } from './palette'
import { drawingByChance, writtenAndRead } from './testing/chance'
import { FOUR_CHOSEN, fourOf, OWN_COLOURS } from './testing/ownColours'

type Content = Pick<ArchDocument, 'nodes' | 'edges'>

const diagramsOf = (doc: ArchDocument): Content[] => liveDiagrams(doc).map((one) => one.content)
const shapesOf = (doc: ArchDocument): NodeItem[] => diagramsOf(doc).flatMap((one) => Object.values(one.nodes))
const saved = (doc: ArchDocument): string => serializeDocument(doc)
const stockFill = (id: string): string => PALETTE.find((swatch) => swatch.id === id)!.color
const inner = (doc: ArchDocument) => Object.values(doc.diagrams ?? {})[0]

/**
 * A drawing with one of each plain thing in stock colours, a colour that a person chose, a shape of a concept,
 * a diagram inside a shape, a line, words and a connector in Ink, which do not read on a dark ground, and a
 * line and a connector in a colour that reads on any ground.
 */
function plain(): ArchDocument {
  return applyOps(loadSample('tiny', CLASSIC_THEME) as ArchDocument, [
    { op: 'setSettings', background: 'paper' },
    { op: 'addShape', id: 'white', kind: 'box', label: 'White box', style: { fill: 'white' } },
    { op: 'addShape', id: 'smoke', kind: 'roundedBox', label: 'Smoke box', style: { fill: 'smoke', stroke: 'ink', textColor: 'ink' } },
    { op: 'addShape', id: 'red', kind: 'box', label: 'Red box', style: { fill: 'red' } },
    { op: 'addShape', id: 'own', kind: 'box', label: 'A colour of my own', style: { fill: '#c0ffee' } },
    { op: 'addShape', id: 'lined', kind: 'box', label: 'A line of my own', style: { fill: 'white', stroke: '#ff00aa' } },
    { op: 'addShape', id: 'note', kind: 'note', label: 'A note' },
    { op: 'addShape', id: 'zone', kind: 'zone', label: 'A zone' },
    { op: 'addShape', id: 'words', kind: 'text', label: 'Words in ink', style: { textColor: 'ink' } },
    { op: 'addShape', id: 'person', kind: 'person', label: 'A person' },
    { op: 'addShape', id: 'picture', kind: 'image', label: 'A picture' },
    { op: 'addShape', id: 'db', concept: 'database', label: 'Orders' },
    { op: 'connect', id: 'inked', from: 'white', to: 'smoke', style: { color: 'ink' } },
    { op: 'connect', id: 'auto', from: 'smoke', to: 'red' },
    { op: 'connect', id: 'chosen', from: 'red', to: 'own', style: { color: '#ff00aa' } },
    { op: 'createSubDiagram', shape: 'white', name: 'Inside' },
    { op: 'addShape', id: 'inner', kind: 'box', label: 'Inner white', style: { fill: 'white' }, diagram: 'Inside' },
  ]).doc
}

/** The same drawing with its inner diagram open: the open diagram on top, the first one under it. */
function opened(doc: ArchDocument): ArchDocument {
  const sub = inner(doc)
  return { ...doc, ...contentOf(sub), openDiagramId: sub.id, trail: [{ ...contentOf(doc), diagramId: null, viaNodeId: 'white' }] }
}

/** A drawing without the colours that a look may write and without what it keeps of them: what is left must be the same before and after. */
function withoutColours(doc: ArchDocument): unknown {
  const content = (one: Content) => ({
    ...one,
    nodes: Object.values(one.nodes).map(({ style: { fill: _fill, stroke: _stroke, textColor: _words, opacity: _wash, ...style }, ...node }) => ({ ...node, style: withoutDrawn(style, SHAPE_DRAWN) })),
    edges: Object.values(one.edges).map(({ style: { color: _colour, ...style }, ...edge }) => ({ ...edge, style: withoutDrawn(style, CONNECTOR_DRAWN) })),
  })
  const { background: _ground, ...settings } = doc.settings
  return { ...content(doc), settings, diagrams: Object.values(doc.diagrams ?? {}).map(content) }
}

const EXAMPLES = SAMPLES.filter((one) => !one.unlisted).map((one) => ({ id: one.id, doc: loadSample(one.id, CLASSIC_THEME) as ArchDocument }))

/** Every colour of a stock list, and every fill that a shape theme gives a shape. */
function stockColours(): Set<string> {
  const ofThemes = shapeThemes().flatMap((theme) =>
    CONCEPTS.flatMap((concept) => {
      const look = conceptLook(concept, theme.id)
      return [look.style.fill, artworkFor({ art: look.art })?.bodyFill ?? look.style.fill]
    }),
  )
  const ofLists = [...PALETTE, ...LINE_COLORS, ...BACKGROUNDS].map((one) => one.color)
  return new Set([...ofLists, ...LAYER_COLORS, ...HOME_LOOP_COLORS, ...ofThemes].map((colour) => colour.toLowerCase()))
}

const STOCK = stockColours()

describe.each(LOOKS)('the look "%s"', (look) => {
  const before = plain()
  const { doc: after, kept, count } = applyLook(before, look)
  const partnerOfWhite = after.nodes.white.style.fill

  it('writes its own ground and answers what it replaced, to be kept until the next turn', () => {
    expect(after.settings).toEqual({ ...before.settings, background: lookGround(look) })
    expect(kept).toEqual({ look, over: before.settings.background })
  })

  it('leaves the drawing that it was given untouched', () => {
    const given = plain()
    const asGiven = JSON.stringify(given)
    const there = applyLook(given, look)
    applyLook(there.doc, 'none', there.kept)
    expect(JSON.stringify(given)).toBe(asGiven)
  })

  it('answers the very drawing that it was given where nothing turns', () => {
    expect(applyLook(before, 'none').doc).toBe(before)
    expect(applyLook(after, look, kept).doc).toBe(after)
  })

  it('takes a drawing that comes with no record as drawn: "none" turns nothing of it', () => {
    const back = applyLook(after, 'none')
    expect(back.doc).toBe(after)
    expect(turned(back.count)).toBe(0)
  })

  it('sends a stock fill to its partner in every diagram and leaves a colour that a person chose', () => {
    expect(partnerOfWhite).not.toBe(stockFill('white'))
    expect(inner(after).nodes.inner.style.fill).toBe(partnerOfWhite)
    expect(after.nodes.note.style.fill).not.toBe(before.nodes.note.style.fill)
    expect(after.nodes.own.style.fill).toBe('#c0ffee')
    expect(count.own).toBe(1)
  })

  it('turns the white slab of a picture as it turns a white box', () => {
    expect(before.nodes.picture.style.fill).toBe(stockFill('white'))
    expect(after.nodes.picture.style.fill).toBe(partnerOfWhite)
  })

  it('leaves a person in the colour that it comes in and does not count it as a colour that a person chose', () => {
    expect(after.nodes.person.style.fill).toBe(KINDS.person.style.fill)
    expect(count.own).toBe(1)
  })

  it('leaves alone every shape that a shape theme draws, and counts them', () => {
    expect(after.nodes.db).toBe(before.nodes.db)
    expect(count.themeDrawn).toBe(shapesOf(before).filter(themeDrawn).length)
  })

  it('writes no colour of a mark on a plain shape', () => {
    expect(shapesOf(after).filter((node) => !themeDrawn(node) && 'markColor' in node.style)).toEqual([])
  })

  it('changes nothing but colours', () => {
    expect(withoutColours(after)).toEqual(withoutColours(before))
  })

  it('keeps the tint of a zone and strengthens its stock wash', () => {
    expect(after.nodes.zone.style.fill).toBe(before.nodes.zone.style.fill)
    expect(after.nodes.zone.style.opacity).toBeGreaterThan(before.nodes.zone.style.opacity)
  })

  it('strengthens the stock wash of a zone that a shape theme draws, keeps its colours, and "none" gives the wash back', () => {
    const zoned = applyOps(before, [{ op: 'addShape', id: 'ci', concept: 'ci-pipeline', kind: 'zone', label: 'CI' }]).doc
    expect(themeDrawn(zoned.nodes.ci)).toBe(true)
    const there = applyLook(zoned, look)
    const { style } = there.doc.nodes.ci
    expect(style).toEqual({ ...zoned.nodes.ci.style, opacity: style.opacity, opacityDrawn: zoned.nodes.ci.style.opacity })
    expect(contrast(mix(there.doc.settings.background, style.fill, style.opacity), there.doc.settings.background)).toBeGreaterThanOrEqual(READS.wash)
    expect(applyLook(there.doc, 'none', there.kept).doc.nodes.ci.style).toEqual(zoned.nodes.ci.style)
  })

  it('leaves a wash that a person set, there and back', () => {
    const byHand = applyOps(before, [{ op: 'updateShape', shape: 'zone', style: { opacity: 0.46 } }]).doc
    const there = applyLook(byHand, look)
    expect(there.doc.nodes.zone.style.opacity).toBe(0.46)
    expect(applyLook(there.doc, 'none', there.kept).doc.nodes.zone.style.opacity).toBe(0.46)
  })

  it('laid twice changes nothing and counts nothing', () => {
    const again = applyLook(after, look, kept)
    expect(again.doc).toBe(after)
    expect(again.kept).toEqual(kept)
    expect(turned(again.count)).toBe(0)
  })

  it('turns a shape that was added since when it is laid again, and counts one', () => {
    const added = applyOps(after, [{ op: 'addShape', id: 'late', kind: 'box', label: 'Added later', style: { fill: 'white' } }]).doc
    expect(added.nodes.late.style.fill).toBe(stockFill('white'))
    const again = applyLook(added, look, kept)
    expect(again.doc.nodes.late.style.fill).toBe(partnerOfWhite)
    expect(again.count.fills).toBe(1)
    expect(again.kept).toEqual(kept)
  })

  it('counts a shape of an open diagram once: the count and the saved drawing are those of the same drawing closed', () => {
    const there = applyLook(opened(before), look)
    expect(there.count).toEqual(count)
    expect(saved(flattenToRoot(there.doc))).toBe(saved(after))
  })

  it('"none" gives the fills, the washes and the background back and answers nothing to keep', () => {
    const back = applyLook(after, 'none', kept)
    expect(back.kept).toBeUndefined()
    expect(back.doc.settings).toEqual(before.settings)
    for (const id of ['white', 'smoke', 'red', 'own', 'note', 'zone', 'person', 'picture', 'db']) {
      expect({ fill: back.doc.nodes[id].style.fill, opacity: back.doc.nodes[id].style.opacity }, id).toEqual({ fill: before.nodes[id].style.fill, opacity: before.nodes[id].style.opacity })
    }
    expect(inner(back.doc).nodes.inner.style.fill).toBe(stockFill('white'))
  })

  it('"none" leaves a box and a background that a person changed since', () => {
    const changed: ArchDocument = { ...after, settings: { ...after.settings, background: '#123456' }, nodes: { ...after.nodes, white: { ...after.nodes.white, style: { ...after.nodes.white.style, fill: '#abcdef' } } } }
    const back = applyLook(changed, 'none', kept).doc
    expect(back.nodes.white.style.fill).toBe('#abcdef')
    expect(back.settings.background).toBe('#123456')
  })

  it('leaves a line and a connector in a colour that reads, there and back', () => {
    const back = applyLook(after, 'none', kept).doc
    for (const doc of [after, back]) {
      expect(doc.nodes.lined.style.stroke).toBe('#ff00aa')
      expect(doc.edges.chosen.style.color).toBe('#ff00aa')
    }
  })

  it('takes a background that is given in the same turn in place of its own ground, and does not keep one as replaced', () => {
    const there = applyLook(before, look, undefined, '#101418')
    expect(there.doc.settings.background).toBe('#101418')
    expect(there.kept).toEqual({ look })
    expect(applyLook(there.doc, 'none', there.kept).doc.settings.background).toBe('#101418')
  })

  it('a switch to the other look equals that look laid on the drawing as it was', () => {
    const other = LOOKS.find((one) => one !== look)!
    const switched = applyLook(after, other, kept)
    const straight = applyLook(before, other)
    expect(saved(switched.doc)).toBe(saved(straight.doc))
    expect(switched.kept).toEqual(straight.kept)
  })

  it('gives a note a fill that tells from the ground, and its automatic words read on it', () => {
    const note = after.nodes.note
    expect(contrast(note.style.fill, lookGround(look))).toBeGreaterThanOrEqual(READS.line)
    expect(note.style.textColor).toBe('auto')
    expect(contrast(resolveTextColor(note, lookGround(look)), note.style.fill)).toBeGreaterThanOrEqual(READS.words)
  })

  it('writes no colour of a stock list or of a shape theme, and no colour twice', () => {
    expect(lookWrites(look).filter((colour) => STOCK.has(colour))).toEqual([])
    // One to one: no two stock fills share a partner, so the way back is never a guess.
    expect(new Set(lookWrites(look)).size).toBe(lookWrites(look).length)
  })
})

describe.each(LOOKS)('line, text and connector colours of one\'s own that do not read in the look "%s"', (look) => {
  const before = applyOps(createDocument('Colours of my own'), OWN_COLOURS).doc
  const there = applyLook(before, look)

  it('give way and are counted: two lines, the colour of the words of one shape and one connector colour', () => {
    expect(fourOf(before)).toEqual(FOUR_CHOSEN)
    expect([there.count.ownLines, there.count.words, there.count.ownInks, madeAutomatic(there.count)]).toEqual([2, 1, 1, 4])
  })

  it('are automatic in the look and come back with "none", which counts them, and the colours that read are as they were chosen', () => {
    const back = applyLook(there.doc, 'none', there.kept)
    expect([fourOf(there.doc).filter((colour) => FOUR_CHOSEN.includes(colour)), fourOf(back.doc)]).toEqual([[], FOUR_CHOSEN])
    expect([back.count.lines >= 2, back.count.words, back.count.inks >= 1]).toEqual([true, 1, true])
    for (const doc of [there.doc, back.doc]) expect([doc.nodes.brightline.style.stroke, doc.nodes.mine.style.textColor]).toEqual(['#ff9a3d', '#003300'])
  })

  it('are counted once where the look is laid again, and anew at a switch to the other look, which takes them as the first did', () => {
    expect(madeAutomatic(applyLook(there.doc, look, there.kept).count)).toBe(0)
    expect(madeAutomatic(applyLook(there.doc, LOOKS.find((one) => one !== look)!, there.kept).count)).toBe(4)
  })
})

/** A name that stands under its shape in Ink, which does not read on a dark canvas: on a standing figure, a person and a picture. */
function namesUnder(): ArchDocument {
  return applyOps(createDocument('Names under shapes'), [
    { op: 'addShape', id: 'actor', kind: 'actor', label: 'A figure', style: { textColor: 'ink' } },
    { op: 'addShape', id: 'person', kind: 'person', label: 'A person', style: { textColor: 'ink' } },
    { op: 'addShape', id: 'picture', kind: 'image', label: 'A picture', style: { fill: '#c0ffee', textColor: 'ink' } },
  ]).doc
}

/** How many shapes and connectors of a drawing differ from the drawing before in each value that a look counts. */
function lettersChanged(before: ArchDocument, after: ArchDocument): Record<'fills' | 'lines' | 'inks' | 'words' | 'washes', number> {
  const real = { fills: 0, lines: 0, inks: 0, words: 0, washes: 0 }
  const now = diagramsOf(after)
  diagramsOf(before).forEach((content, index) => {
    for (const [id, { style: was }] of Object.entries(content.nodes)) {
      const { style } = now[index].nodes[id]
      const fill = style.fill !== was.fill
      if (fill) real.fills += 1
      if (style.stroke !== was.stroke) real.lines += 1
      if (style.opacity !== was.opacity) real.washes += 1
      // A mark colour that comes with a new fill, where the shape had none, is part of that fill.
      if (style.textColor !== was.textColor || (style.markColor !== was.markColor && !(fill && was.markColor === undefined))) real.words += 1
    }
    for (const [id, edge] of Object.entries(content.edges)) if (now[index].edges[id].style.color !== edge.style.color) real.inks += 1
  })
  return real
}

describe.each(LOOKS)('what the look "%s" counts', (look) => {
  it('is no text colour where it writes none: a name under a figure, a person or a picture stays as it is and is not counted as a colour of one\'s own', () => {
    const before = namesUnder()
    const there = applyLook(before, look)
    expect(shapesOf(there.doc).map((node) => [node.style.textColor, 'textColorDrawn' in node.style])).toEqual(Array(3).fill(['#1d1f24', false]))
    expect([there.count.words, madeAutomatic(there.count)]).toEqual([0, 0])
  })

  it('is nothing where the look is laid again on such a drawing: the very drawing is answered', () => {
    const there = applyLook(namesUnder(), look)
    const again = applyLook(there.doc, look, there.kept)
    expect(again.doc).toBe(there.doc)
    expect([turned(again.count), madeAutomatic(again.count)]).toEqual([0, 0])
  })

  it('is one text colour where it makes the mark of an icon automatic, and nothing where it is laid again', () => {
    const before = structuredClone(namesUnder())
    before.nodes.person.style.iconMode = 'outline'
    const there = applyLook(before, look)
    expect([there.doc.nodes.person.style.markColor, there.doc.nodes.person.style.markColorDrawn, there.count.words]).toEqual(['auto', 'none', 1])
    const again = applyLook(there.doc, look, there.kept)
    expect([again.doc === there.doc, turned(again.count), madeAutomatic(again.count)]).toEqual([true, 0, 0])
  })

  it('is the letters that changed, on every example and on 500 drawings made by chance from the seeds 7100 to 7599; laid again it changes and counts nothing', () => {
    const drawings: Array<[name: string, doc: ArchDocument]> = [...EXAMPLES.map(({ id, doc }): [string, ArchDocument] => [id, doc]), ...Array.from({ length: 500 }, (_, index): [string, ArchDocument] => [`seed ${7100 + index}`, writtenAndRead(drawingByChance(7100 + index)).doc])]
    const red: string[] = []
    for (const [name, doc] of drawings) {
      const there = applyLook(doc, look)
      const { fills, lines, inks, words, washes } = there.count
      const again = applyLook(there.doc, look, there.kept)
      if (JSON.stringify({ fills, lines, inks, words, washes }) !== JSON.stringify(lettersChanged(doc, there.doc)) || again.doc !== there.doc || turned(again.count) + madeAutomatic(again.count) > 0) red.push(name)
    }
    expect(red).toEqual([])
  })
})

describe('a line and a connector colour that Neon wrote', () => {
  it('are the look\'s: where they give way on a background that is given later, a line becomes automatic and is not counted as a colour of one\'s own', () => {
    const there = applyLook(plain(), 'neon')
    const again = applyLook(there.doc, 'neon', there.kept, '#ffffff')
    expect([again.count.lines > 0, madeAutomatic(again.count)]).toEqual([true, 0])
  })

  it('a connector that stands in the colour of Neon is not written again and not counted, and the look laid once more on that background answers the very drawing', () => {
    const there = applyLook(plain(), 'neon')
    const again = applyLook(there.doc, 'neon', there.kept, '#ffffff')
    expect([again.doc.edges.auto, again.count.inks]).toEqual([there.doc.edges.auto, 0])
    const once = applyLook(again.doc, 'neon', again.kept, '#ffffff')
    expect([once.doc === again.doc, turned(once.count)]).toEqual([true, 0])
  })
})

/** What is under its bound in a drawing: each thing against what it is read on. */
function unreadable(doc: ArchDocument): string[] {
  const ground = doc.settings.background
  const under: string[] = []
  const hold = (what: string, ratio: number, least: number): void => {
    if (ratio < least) under.push(`${what}: ${ratio.toFixed(2)} to 1, under ${least}`)
  }
  for (const content of diagramsOf(doc)) {
    for (const edge of Object.values(content.edges)) hold(`connector ${edge.id}`, contrast(resolveEdgeColor(edge, ground), ground), READS.line)
    for (const node of Object.values(content.nodes)) {
      // Of a shape that a shape theme draws a look turns the wash of a zone alone: that wash is held, and nothing else of it.
      if (node.kind === 'zone') hold(`the wash of zone ${node.id}`, contrast(mix(ground, node.style.fill, node.style.opacity), ground), READS.wash)
      if (themeDrawn(node)) continue
      if (node.label.trim() !== '') hold(`the words of ${node.id}`, contrast(resolveTextColor(node, ground), labelOnBackground(node) ? ground : node.style.fill), READS.words)
      if (node.kind === 'zone') hold(`the line of zone ${node.id}`, contrast(resolveStroke(node, ground), ground), READS.line)
    }
  }
  return under
}

/**
 * What a look leaves under its bound that was not under it, by the same figure, before. (Automatic words on a
 * fill of a middle tone, such as the stock Red, are under the bound with and without a look: neither the fill
 * nor the automatic colour is the look's to change.)
 */
function leftUnreadable(before: ArchDocument, look: Look): string[] {
  // Held by what is under its bound, without its figure: a wash that a pack gives a zone of its own may be under the bound on every background, by another figure on each.
  const named = (one: string): string => one.slice(0, one.lastIndexOf(':'))
  const known = new Set(unreadable(before).map(named))
  return unreadable(applyLook(before, look).doc).filter((one) => !known.has(named(one)))
}

describe.each(LOOKS)('the look "%s" on the examples', (look) => {
  it('leaves nothing unreadable on the drawing of plain things', () => {
    expect(leftUnreadable(plain(), look)).toEqual([])
  })

  it.each(EXAMPLES)('leaves nothing unreadable on the example "$id"', ({ doc }) => {
    expect(leftUnreadable(doc, look)).toEqual([])
  })

  it.each(EXAMPLES)('changes nothing but colours on the example "$id"', ({ doc }) => {
    expect(withoutColours(applyLook(doc, look).doc)).toEqual(withoutColours(doc))
  })
})

describe('one shape or connector turned alone', () => {
  it('is what the turn of its whole drawing leaves of it: a look laid, laid again on another canvas, switched and taken off, on 60 drawings made by chance', () => {
    for (let seed = 7100; seed < 7160; seed += 1) {
      let doc = writtenAndRead(drawingByChance(seed)).doc
      for (const [look, background] of [['neon'], ['neon', '#ffffff'], ['dark'], ['none']] as const) {
        const turn = applyLook(doc, look, keptOf(doc.settings), background)
        const next = { ...turn.doc, settings: withKept(turn.doc.settings, turn.kept) }
        for (const [id, node] of Object.entries(doc.nodes)) expect(shapeTurned(node, doc.settings, next.settings)).toEqual(next.nodes[id])
        for (const [id, edge] of Object.entries(doc.edges)) expect(connectorTurned(edge, doc.settings, next.settings)).toEqual(next.edges[id])
        doc = next
      }
    }
  })
})

describe('a Sankey in a look', () => {
  /** The budget with a hue in every bar, and one plain connector between two of its bars. */
  function coloured(): ArchDocument {
    const hues = budget()
    barsOf(hues, 'sk1').forEach((bar, at) => (bar.style.fill = SANKEY_HUES[at % SANKEY_HUES.length]))
    return applyOps(hues, [{ op: 'connect', id: 'plain', from: 'Rent', to: 'Food' }]).doc
  }

  it.each(LOOKS)('under %s no band is stored in a colour: every band stays automatic', (look) => {
    const there = applyLook(coloured(), look).doc
    expect(bandsOf(there, 'sk1')).toHaveLength(8)
    for (const band of bandsOf(there, 'sk1')) expect(band.style.color, band.id).toBe('auto')
  })

  it('under Neon the plain connector beside the bands is stored in the bright colour of the look', () => {
    const there = applyLook(coloured(), 'neon').doc
    expect(there.edges.plain.style.color).not.toBe('auto')
    expect(lookWrites('neon')).toContain(there.edges.plain.style.color)
  })

  it('through Dark, Neon and back loses no colour: the file is the one that it was', () => {
    const before = coloured()
    const dark = applyLook(before, 'dark')
    const neon = applyLook(dark.doc, 'neon', dark.kept)
    expect(barsOf(neon.doc, 'sk1').map((bar) => bar.style.fill)).not.toEqual(barsOf(before, 'sk1').map((bar) => bar.style.fill))
    const back = applyLook(neon.doc, 'none', neon.kept)
    expect(saved(back.doc)).toBe(saved(before))
    expect(saved(applyLook(applyLook(before, 'neon').doc, 'none', applyLook(before, 'neon').kept).doc)).toBe(saved(before))
  })

  it('a band whose own colour does not read on the ground of the look becomes automatic, and “As drawn” gives the colour back', () => {
    const before = coloured()
    const band = bandsOf(before, 'sk1')[0]
    band.style.color = lookGround('neon')
    const there = applyLook(before, 'neon')
    expect(there.doc.edges[band.id].style.color).toBe('auto')
    expect(applyLook(there.doc, 'none', there.kept).doc.edges[band.id].style.color).toBe(lookGround('neon'))
  })
})
