import { describe, expect, it } from 'vitest'
import { keptOf, withKept } from '../look/kept'
import { applyLook } from '../look/palette'
import type { LookAsked } from '../look/palette'
import { createDocument, createNode, DEFAULT_NODE_STYLE } from '../model/defaults'
import { FILL_DIRECTIONS, FILL_DIRECTION_USUAL, FILL_RUN_WORDS, shapeFillRun, withFillRun } from '../model/fillRun'
import type { ArchDocument, NodeItem, ShapeKind } from '../model/types'
import { parseDocument, serializeDocument } from '../model/validate'
import { buildFragment, parseFragment, retargetFragment, serializeFragment } from './fragment'

/**
 * A fill that runs at the two doors for outside data: the clipboard takes the three words that a file takes.
 * Every style here is asked of BOTH doors, so that the two rules cannot part unseen; where they differ, the row
 * says so by name.
 */

/** Two unlike ends and the colour at their middle. */
const FERN = '#205030'
const LIME = '#a0d070'
const LEAF = '#609050'
const RUN = { fill: LEAF, fillFrom: FERN, fillTo: LIME }

const WORDS = Object.values(FILL_RUN_WORDS)
const LINE_BREAK = String.fromCharCode(10)

/** A drawing whose one shape `a` wears these words on its style, whatever they are. */
function drawingWith(words: Record<string, unknown>, kind: ShapeKind = 'box'): ArchDocument {
  const doc = createDocument('Test')
  doc.nodes.a = createNode({ id: 'a', kind, layerId: doc.layers[0].id, label: 'A', x: 40, z: 80 })
  Object.assign(doc.nodes.a.style, words)
  return doc
}

/** The shape as a file gives it back: saved, then opened. */
function opened(doc: ArchDocument): NodeItem {
  return parseDocument(serializeDocument(doc)).doc.nodes.a
}

/** The shape as the clipboard gives it back: copied, read from the text of the copy, and placed in the drawing. */
function pasted(doc: ArchDocument): NodeItem {
  const fragment = buildFragment(doc, ['a'], doc.layers[0].id)
  const read = fragment ? parseFragment(serializeFragment(fragment)) : null
  if (!read) throw new Error('the copy could not be read')
  return retargetFragment(read, doc, doc.layers[0].id).nodes[0]
}

/** What a shape keeps of the three words, with its fill. */
function kept(shape: NodeItem): Record<string, unknown> {
  const style = shape.style as unknown as Record<string, unknown>
  return Object.fromEntries(['fill', ...WORDS].filter((word) => word in style).map((word) => [word, style[word]]))
}

describe('the run of a pasted shape', () => {
  it.each(FILL_DIRECTIONS)('is the run of its original, running %s: the copy bears the three words as a file keeps them', (direction) => {
    const words = direction === FILL_DIRECTION_USUAL ? RUN : { ...RUN, fillDirection: direction }
    const doc = drawingWith(words)
    const run = shapeFillRun(doc.nodes.a)
    expect(run?.direction).toBe(direction)
    for (const copy of [opened(doc), pasted(doc)]) {
      expect(kept(copy)).toEqual(words)
      expect(shapeFillRun(copy)).toEqual(run)
    }
  })

  it('travels with the whole style: the pasted copy wears the style of its original', () => {
    const doc = drawingWith({ ...RUN, fillDirection: 'up' })
    expect(pasted(doc).style).toEqual(doc.nodes.a.style)
  })

  it('is the run of a zone as of a box: the copy and the opened file bear the three words and run as the original', () => {
    const doc = drawingWith({ ...RUN, fillDirection: 'left' }, 'zone')
    const run = shapeFillRun(doc.nodes.a)
    expect(run?.direction).toBe('left')
    for (const copy of [opened(doc), pasted(doc)]) {
      expect(kept(copy)).toEqual({ ...RUN, fillDirection: 'left' })
      expect(shapeFillRun(copy)).toEqual(run)
    }
  })

  it('is carried by a can, which draws none: the words stay and nothing runs, as for the original', () => {
    const doc = drawingWith({ ...RUN, fillDirection: 'left' }, 'cylinder')
    expect(shapeFillRun(doc.nodes.a)).toBeUndefined()
    for (const copy of [opened(doc), pasted(doc)]) {
      expect(kept(copy)).toEqual({ ...RUN, fillDirection: 'left' })
      expect(shapeFillRun(copy)).toBeUndefined()
    }
  })

  it('is kept where the fill is no longer its middle: the words go with the copy and nothing runs', () => {
    const doc = drawingWith({ ...RUN, fill: '#ff8800' })
    for (const copy of [opened(doc), pasted(doc)]) {
      expect(kept(copy)).toEqual({ ...RUN, fill: '#ff8800' })
      expect(shapeFillRun(copy)).toBeUndefined()
    }
  })

  it('takes the usual direction where it is written as no word, at both doors', () => {
    const doc = drawingWith({ ...RUN, fillDirection: 'down' })
    for (const copy of [opened(doc), pasted(doc)]) expect(kept(copy)).toEqual(RUN)
  })

  it.each(['spiral', 'Right'])('THE TWO DOORS DIFFER for the direction %s of a newer build: a file keeps the word, a pasted copy lays none, and both run downward', (word) => {
    const doc = drawingWith({ ...RUN, fillDirection: word })
    expect(kept(opened(doc))).toEqual({ ...RUN, fillDirection: word })
    expect(kept(pasted(doc))).toEqual(RUN)
    expect(shapeFillRun(pasted(doc))).toEqual(shapeFillRun(opened(doc)))
  })
})

describe('words of a run that neither door takes', () => {
  const LONG = 'f'.repeat(1_000_000)

  it.each([
    ['the first colour alone', { fillFrom: FERN }],
    ['the second colour alone', { fillTo: LIME }],
    ['a direction with no colours', { fillDirection: 'left' }],
    ['one colour and a direction', { fillTo: LIME, fillDirection: 'up' }],
    ['an end that is a number', { fillFrom: FERN, fillTo: 7 }],
    ['an end that is a list', { fillFrom: [FERN], fillTo: LIME }],
    ['an end that is an object', { fillFrom: FERN, fillTo: { color: LIME } }],
    ['an end that is the name of a stock colour', { fillFrom: FERN, fillTo: 'green' }],
    ['an end that is a text that is no colour', { fillFrom: '#20503', fillTo: LIME }],
    ['an end that is a name every object has', { fillFrom: 'constructor', fillTo: LIME }],
    ['an end with marks that no colour has', { fillFrom: FERN, fillTo: '__proto__' }],
    ['an end of 1,000,000 letters', { fillFrom: FERN, fillTo: LONG }],
    ['two ends that are none, and a direction', { fillFrom: null, fillTo: true, fillDirection: 'left' }],
  ])('%s: no word of the three on the copy, and its fill stands', (_what, words) => {
    const doc = drawingWith({ fill: LEAF, ...words })
    for (const copy of [opened(doc), pasted(doc)]) expect(kept(copy)).toEqual({ fill: LEAF })
  })

  it.each([7, true, ['left'], { way: 'left' }, 'to the right', 'r'.repeat(41), '__proto__', 'constructor', 'hasOwnProperty', 'toString', `left${LINE_BREAK}`, LONG])(
    'a direction that is none (%j): both ends stay, no direction is laid, and the copy runs downward',
    (word) => {
      const doc = drawingWith({ ...RUN, fillDirection: word })
      for (const copy of [opened(doc), pasted(doc)]) {
        expect(kept(copy)).toEqual(RUN)
        expect(shapeFillRun(copy)?.direction).toBe('down')
      }
    },
  )

  it('takes the spaces and a line break round a colour off, at both doors', () => {
    const doc = drawingWith({ ...RUN, fillFrom: `  ${FERN} `, fillTo: LIME + LINE_BREAK })
    for (const copy of [opened(doc), pasted(doc)]) expect(kept(copy)).toEqual(RUN)
  })

  it('leaves what every object has as it was', () => {
    const doc = drawingWith({ ...RUN, fillFrom: '__proto__', fillDirection: 'constructor' })
    pasted(doc)
    expect(Object.keys(Object.prototype)).toEqual([])
    expect(({} as Record<string, unknown>).fillFrom).toBeUndefined()
  })
})

describe('a pasted shape that runs, and the looks', () => {
  /** The drawing turned to a look, or back to as drawn, as everything that turns it lays it. */
  function turned(doc: ArchDocument, look: LookAsked): ArchDocument {
    const turn = applyLook(doc, look, keptOf(doc.settings))
    return { ...turn.doc, settings: withKept(turn.doc.settings, turn.kept) }
  }

  /** The drawing with the copy of its shape `a` laid beside the original, under an id of its own. */
  const withCopy = (doc: ArchDocument, copy: NodeItem): ArchDocument => ({ ...doc, nodes: { ...doc.nodes, twin: { ...copy, id: 'twin' } } })

  it('copied under Dark carries the words and the turned fill, and runs again as drawn', () => {
    const drawn = drawingWith({})
    drawn.nodes.a.style = withFillRun({ ...drawn.nodes.a.style, fill: DEFAULT_NODE_STYLE.fill }, { from: '#cad2e0', to: '#f4f8fc' })
    const run = shapeFillRun(drawn.nodes.a)
    expect(run?.stops.map((stop) => stop.color)).toEqual(['#cad2e0', '#f4f8fc'])
    const under = turned(drawn, 'dark')
    expect(under.nodes.a.style.fill).not.toBe(drawn.nodes.a.style.fill)
    expect(shapeFillRun(under.nodes.a)).toBeUndefined()
    const copy = pasted(under)
    expect(copy.style).toEqual(under.nodes.a.style)
    const back = turned(withCopy(under, copy), 'none')
    expect(shapeFillRun(back.nodes.twin)).toEqual(run)
    expect(back.nodes.twin.style).toEqual(back.nodes.a.style)
  })
})

describe('many pasted shapes that run', () => {
  it('each of 20,000 keeps a pair of its own', () => {
    const six = (n: number): string => `#${n.toString(16).padStart(6, '0')}`
    const doc = createDocument('Test')
    const count = 20_000
    for (let i = 0; i < count; i++) {
      const node = createNode({ id: `n${i}`, kind: 'box', layerId: doc.layers[0].id, label: `N${i}`, x: i * 10, z: 0 })
      node.style = withFillRun(node.style, { from: six(i * 811), to: six(0xffffff - i * 419) })
      doc.nodes[node.id] = node
    }
    const fragment = buildFragment(doc, Object.keys(doc.nodes), doc.layers[0].id)
    const read = fragment ? parseFragment(serializeFragment(fragment)) : null
    const own = (read?.nodes ?? []).filter((node, i) => {
      const run = shapeFillRun(node)
      return run?.stops[0].color === six(i * 811) && run.stops[1].color === six(0xffffff - i * 419)
    })
    expect(own).toHaveLength(count)
  })
})
