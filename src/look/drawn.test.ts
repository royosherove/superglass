import { describe, expect, it } from 'vitest'
import { applyOps } from '../api'
import { CLASSIC_THEME } from '../art/registry'
import { createDocument, createNode } from '../model/defaults'
import { CONNECTOR_DRAWN, SHAPE_DRAWN } from '../model/drawn'
import { liveDiagrams } from '../model/insideEnds'
import type { ArchDocument, NodeStyle } from '../model/types'
import { serializeDocument } from '../model/validate'
import { loadSample, SAMPLES } from '../samples'
import { keptOf, withKept } from './kept'
import { applyLook, LOOKS } from './palette'
import type { LookAsked } from './palette'
import { drawingByChance, handSteps, walked, walkedWithTwin, writtenAndRead } from './testing/chance'
import { OWN_COLOURS } from './testing/ownColours'

/** The rule laid as everything lays it: the drawing that it answers, with what it answers to keep in the two settings. */
function byTheRule(doc: ArchDocument, look: LookAsked, background?: string): ArchDocument {
  const turn = applyLook(doc, look, keptOf(doc.settings), background)
  return { ...turn.doc, settings: withKept(turn.doc.settings, turn.kept) }
}

const byTheOperation = (doc: ArchDocument, look: LookAsked, background?: string): ArchDocument =>
  applyOps(doc, [background === undefined ? { op: 'setSettings', palette: look } : { op: 'setSettings', palette: look, background }]).doc

/** Every name that a look keeps a value under, as often as it stands in the drawing. */
function keptIn(doc: ArchDocument): string[] {
  const names = [...Object.values(SHAPE_DRAWN), ...Object.values(CONNECTOR_DRAWN)]
  const styles = liveDiagrams(doc).flatMap(({ content }) => [...Object.values(content.nodes), ...Object.values(content.edges)].map((item) => item.style))
  return styles.flatMap((style) => names.filter((name) => name in style))
}

/** A drawing with a style laid on each shape as a file may hold it, whatever an operation would take. */
function styled(ops: readonly unknown[], styles: Record<string, Partial<NodeStyle>>): ArchDocument {
  const doc = structuredClone(applyOps(createDocument('One kind of value'), ops).doc)
  for (const [id, style] of Object.entries(styles)) Object.assign(doc.nodes[id].style, style)
  return writtenAndRead(doc).doc
}

const box = (id: string) => ({ op: 'addShape', id, kind: 'box', label: id })

const KINDS_OF_VALUE: Array<[name: string, doc: ArchDocument]> = [
  ['a line, a text colour and a connector colour of one\'s own that do not read on a dark canvas', applyOps(createDocument('Colours of my own'), OWN_COLOURS).doc],
  ['a wash of a zone set by hand at a wash that a look writes', styled([{ op: 'addShape', id: 'a', kind: 'zone', label: 'a' }, { op: 'addShape', id: 'b', kind: 'zone', label: 'b' }], { a: { opacity: 0.22 }, b: { opacity: 0.3 } })],
  ['a fill typed by hand that a look writes itself, and a connector in the bright colour of Neon', applyOps(styled([box('a'), box('b')], { a: { fill: '#150a11' }, b: { fill: '#1b212d' } }), [{ op: 'connect', id: 'c', from: 'a', to: 'b', style: { color: '#3df5ff' } }]).doc],
  ['a line typed by hand that Neon writes beside that fill', styled([box('a')], { a: { fill: '#45b6ff', stroke: '#4cc9ff' } })],
  ['a stock fill in capital letters', styled([box('a'), { op: 'addShape', id: 'n', kind: 'note', label: 'n' }], { a: { fill: '#45B6FF' }, n: { fill: '#FFD23F' } })],
  ['an icon mode on a plain shape with no mark colour', styled([box('a')], { a: { fill: '#ffffff', iconMode: 'mono', textColor: '#1d1f24' } })],
  ['an icon mode on a plain shape with a mark colour of its own', styled([box('a')], { a: { fill: '#ffffff', iconMode: 'outline', markColor: '#1d1f24', textColor: '#1d1f24' } })],
  ['shapes inside a shape', applyOps(createDocument('Inside'), [box('a'), { op: 'createSubDiagram', shape: 'a', name: 'In' }, { op: 'addShape', id: 'b', kind: 'box', label: 'b', diagram: 'In', style: { stroke: '#333333', textColor: '#d00000' } }]).doc],
]

const EXAMPLES = SAMPLES.map((one) => ({ id: one.id, doc: loadSample(one.id, CLASSIC_THEME) as ArchDocument }))
/** The one example with line and text colours of its own that do not read on a dark canvas. */
const OWN_COLOURED = 'whiteboard-workflow'
const SEEDS = Array.from({ length: 500 }, (_, index) => 7100 + index)

describe('Dark, Neon and both, each then "As drawn" and each twice over, give the written drawing back to the letter', () => {
  it.each(KINDS_OF_VALUE)('with %s', (_name, doc) => {
    const drawn = serializeDocument(doc)
    for (const lay of [byTheRule, byTheOperation]) {
      for (const reads of [false, true]) expect(walked(doc, lay, reads)).toEqual({ texts: Array(6).fill(drawn), said: [] })
    }
  })

  it.each(EXAMPLES)('on the example "$id", also written and read again between every two turns', ({ doc }) => {
    const drawn = serializeDocument(doc)
    expect(walked(doc, byTheRule, false).texts.filter((text) => text !== drawn)).toEqual([])
    expect(walked(doc, byTheRule, true)).toEqual({ texts: Array(6).fill(drawn), said: [] })
  })

  it('on 500 drawings made by chance from the seeds 7100 to 7599, by the rule and by the operation, also written and read again between every two turns', () => {
    const red: number[] = []
    for (const seed of SEEDS) {
      const doc = writtenAndRead(drawingByChance(seed)).doc
      const drawn = serializeDocument(doc)
      const whole = [walked(doc, byTheRule, false), walked(doc, byTheOperation, false), walked(doc, byTheRule, true)]
      if (whole.some((one) => one.said.length > 0 || one.texts.some((text) => text !== drawn))) red.push(seed)
    }
    expect(red).toEqual([])
  })

  it.each(LOOKS)('the rule and the operation write the same letters in the look "%s" on every example', (look) => {
    for (const { doc } of EXAMPLES) expect(serializeDocument(byTheOperation(doc, look))).toBe(serializeDocument(byTheRule(doc, look)))
  })
})

const drawing = (ops: readonly unknown[]): ArchDocument => applyOps(createDocument('Changed by hand'), ops).doc
const restyle = (shape: string, style: Partial<NodeStyle>) => [{ op: 'updateShape', shape, style }]

/** A drawing, and a change by hand to ONE value of a shape or connector: every other value of it that a look wrote must come back. */
const OTHER_VALUE: Array<[name: string, doc: ArchDocument, hand: readonly unknown[]]> = [
  ['an automatic line beside a stock fill, after the fill is changed', drawing([{ ...box('a'), style: { fill: '#dfe5ee' } }, { op: 'addShape', id: 'n', kind: 'note', label: 'n' }]), [...restyle('a', { fill: '#ff0000' }), ...restyle('n', { fill: '#00ff00' })]],
  ['a line of one\'s own that does not read, after the fill is changed', drawing([{ ...box('a'), style: { fill: '#dfe5ee', stroke: '#333333' } }]), restyle('a', { fill: '#ff0000' })],
  ['a stock fill, after the line is changed', drawing([{ ...box('a'), style: { fill: '#45b6ff' } }]), restyle('a', { stroke: '#00ff00' })],
  ['a stock fill, after the text colour is changed', drawing([{ ...box('a'), style: { fill: '#45b6ff' } }]), restyle('a', { textColor: '#00ff00' })],
  ['a text colour of one\'s own that does not read, after the fill is changed', drawing([{ ...box('a'), style: { fill: '#ffffff', textColor: '#d00000' } }]), restyle('a', { fill: '#00ff00' })],
  ['a text colour of one\'s own that does not read, after the line is changed', drawing([{ ...box('a'), style: { fill: '#ffffff', textColor: '#d00000' } }]), restyle('a', { stroke: '#00ff00' })],
  ['the mark colour that a look writes beside a fill, after the line is changed', styled([box('a')], { a: { fill: '#ffffff', iconMode: 'mono' } }), restyle('a', { stroke: '#00ff00' })],
  ['an automatic connector colour and one of one\'s own, after the width is changed', drawing([box('a'), box('b'), { op: 'connect', id: 'c', from: 'a', to: 'b' }, { op: 'connect', id: 'd', from: 'b', to: 'a', style: { color: '#101060' } }]), [{ op: 'updateConnector', connector: 'c', style: { width: 4 } }, { op: 'updateConnector', connector: 'd', style: { width: 4 } }]],
  ['the wash of a zone, after its tint is changed', drawing([{ op: 'addShape', id: 'z', kind: 'zone', label: 'z' }]), restyle('z', { fill: '#ff0000' })],
  ['the wash of a zone, after the canvas colour is changed', drawing([{ op: 'addShape', id: 'z', kind: 'zone', label: 'z' }]), [{ op: 'setSettings', background: '#123456' }]],
]

describe('after a change by hand to another value of the same shape or connector, "As drawn" still brings back what the look wrote', () => {
  describe.each(LOOKS)('in the look "%s"', (look) => {
    it.each(OTHER_VALUE)('%s', (_name, doc, hand) => {
      const twin = serializeDocument(applyOps(doc, hand).doc)
      for (const lay of [byTheRule, byTheOperation]) {
        expect(walkedWithTwin(doc, [{ look }, { ops: hand }], { lay })).toEqual({ lit: twin, twin, said: [] })
        expect(walkedWithTwin(doc, [{ look }, { read: true }, { ops: hand }, { read: true }], { lay })).toEqual({ lit: twin, twin, said: [] })
      }
    })
  })

  it('on 400 drawings made by chance from the seeds 7600 to 7999 in which nobody typed a colour that a look writes, each walked through looks with changes by hand between them, by the rule and by the operation: each comes out of its look as its twin that never was in one', () => {
    const red: number[] = []
    for (let seed = 7600; seed < 8000; seed += 1) {
      const doc = writtenAndRead(drawingByChance(seed, false)).doc
      const steps = handSteps(seed)
      const whole = [walkedWithTwin(doc, steps, { lay: byTheRule }), walkedWithTwin(doc, steps, { lay: byTheOperation })]
      if (whole.some((one) => one.lit !== one.twin || one.said.length > 0)) red.push(seed)
    }
    expect(red).toEqual([])
  })
})

describe('what a look keeps of a drawing', () => {
  it.each(LOOKS)('in the look "%s" a drawing in stock colours keeps the wash of its zones, under Neon that a line was automatic, and nothing else: every example but the one with colours of its own', (look) => {
    const names: string[] = look === 'neon' ? [SHAPE_DRAWN.opacity, SHAPE_DRAWN.stroke] : [SHAPE_DRAWN.opacity]
    for (const { id, doc } of EXAMPLES) {
      if (id === OWN_COLOURED) continue
      const laid = byTheRule(doc, look)
      expect([id, ...new Set(keptIn(laid))].filter((name) => !names.includes(name))).toEqual([id])
      const lines = liveDiagrams(laid).flatMap(({ content }) => Object.values(content.nodes).flatMap((node) => ('strokeDrawn' in node.style ? [node.style.strokeDrawn] : [])))
      expect([id, ...new Set(lines)].filter((line) => line !== 'auto')).toEqual([id])
    }
    expect(keptIn(byTheRule(EXAMPLES.find((one) => one.id === OWN_COLOURED)!.doc, look))).toContain(SHAPE_DRAWN.stroke)
  })

  it('under Neon a shape in a stock fill keeps that its line was automatic, in 31 letters of the file; under Dark it keeps nothing', () => {
    const doc = drawing(Array.from({ length: 100 }, (_, index) => box(`b${index}`)))
    const [dark, neon] = [byTheRule(doc, 'dark'), byTheRule(doc, 'neon')]
    expect(keptIn(dark)).toEqual([])
    expect(Object.values(neon.nodes).map((node) => node.style.strokeDrawn)).toEqual(Array(100).fill('auto'))
    expect(keptIn(neon)).toHaveLength(100)
    const bare: ArchDocument = { ...neon, nodes: Object.fromEntries(Object.entries(neon.nodes).map(([id, { style: { strokeDrawn: _kept, ...style }, ...node }]) => [id, { ...node, style }])) }
    expect((serializeDocument(neon).length - serializeDocument(bare).length) / 100).toBe(31)
    expect(serializeDocument(byTheRule(neon, 'none'))).toBe(serializeDocument(doc))
  })

  it('is never written over: Dark then Neon, the same look again and a look with a canvas colour leave what the first turn kept', () => {
    const drawn = applyOps(createDocument('Colours of my own'), OWN_COLOURS).doc
    const dark = byTheRule(drawn, 'dark')
    const first = [dark.nodes.redwords.style.textColorDrawn, dark.nodes.ownline.style.strokeDrawn, dark.nodes.mine.style.strokeDrawn, dark.edges.navy.style.colorDrawn]
    expect(first).toEqual(['#d00000', '#333333', '#002200', '#101060'])
    const laterTurns = [byTheRule(dark, 'neon'), byTheRule(dark, 'dark'), applyOps(dark, [{ op: 'setSettings', palette: 'dark', background: '#101010' }]).doc, byTheRule(byTheRule(dark, 'neon'), 'dark')]
    for (const doc of laterTurns) expect([doc.nodes.redwords.style.textColorDrawn, doc.nodes.ownline.style.strokeDrawn, doc.nodes.mine.style.strokeDrawn, doc.edges.navy.style.colorDrawn]).toEqual(first)
  })

  it('gives nothing back over a colour that is no longer the look\'s: one that a copy of the app which knows nothing of what is kept changed stays', () => {
    const elsewhere = structuredClone(byTheRule(applyOps(createDocument('Colours of my own'), OWN_COLOURS).doc, 'dark'))
    elsewhere.nodes.ownline.style.stroke = '#00ff00'
    const back = byTheRule(elsewhere, 'none')
    expect([back.nodes.ownline.style.stroke, back.nodes.mine.style.stroke, keptIn(back)]).toEqual(['#00ff00', '#002200', []])
  })

  it('comes back only where the kind of shape can hold it: "As drawn" writes no colour on a shape that its shape theme draws and no wash on a shape that is no zone, counts none of them, and takes every kept value away', () => {
    const drawn = drawing([box('a'), { op: 'addShape', id: 'z', kind: 'zone', label: 'z' }, { op: 'addShape', id: 'db', concept: 'database', label: 'db' }, { op: 'addShape', id: 'ci', concept: 'ci-pipeline', kind: 'zone', label: 'ci' }])
    const laid = structuredClone(byTheRule(drawn, 'dark'))
    Object.assign(laid.nodes.db.style, { fillDrawn: '#ff0000', strokeDrawn: '#00ff00', textColorDrawn: '#0000ff', markColorDrawn: '#ff00ff', opacityDrawn: 0 })
    Object.assign(laid.nodes.ci.style, { strokeDrawn: '#00ff00', textColorDrawn: '#0000ff' })
    Object.assign(laid.nodes.a.style, { opacity: 0.22, opacityDrawn: 0 })
    for (const lay of [byTheRule, byTheOperation]) {
      const back = lay(laid, 'none')
      expect([back.nodes.db.style, back.nodes.ci.style, back.nodes.z.style]).toEqual([drawn.nodes.db.style, drawn.nodes.ci.style, drawn.nodes.z.style])
      expect(back.nodes.a.style).toEqual({ ...drawn.nodes.a.style, opacity: 0.22 })
      expect(keptIn(back)).toEqual([])
    }
    const { fills, lines, words, washes } = applyLook(laid, 'none', keptOf(laid.settings)).count
    expect({ fills, lines, words, washes }).toEqual({ fills: 1, lines: 0, words: 0, washes: 2 })
  })

  it('stands in no drawing that is as drawn', () => {
    for (const seed of SEEDS.slice(0, 50)) {
      const doc = drawingByChance(seed)
      for (const look of LOOKS) expect(keptIn(byTheRule(byTheRule(doc, look), 'none'))).toEqual([])
    }
  })

  it('makes a drawing of 20,000 shapes with a value kept beside every fill, line, text colour and mark colour less than half as long again', () => {
    const doc = createDocument('Twenty thousand')
    for (let index = 0; index < 20_000; index += 1) {
      const node = createNode({ id: `n${index}`, kind: 'box', layerId: doc.groundLayerId, x: index % 200, z: Math.floor(index / 200) })
      Object.assign(node.style, { fill: '#FFFFFF', stroke: '#333333', textColor: '#d00000', iconMode: 'mono' })
      doc.nodes[node.id] = node
    }
    const dark = byTheRule(doc, 'dark')
    expect(keptIn(dark)).toHaveLength(80_000)
    const [drawn, kept] = [serializeDocument(doc).length, serializeDocument(dark).length]
    expect(kept / drawn).toBeLessThan(1.5)
    expect(serializeDocument(byTheRule(dark, 'none'))).toBe(serializeDocument(doc))
  })
})
