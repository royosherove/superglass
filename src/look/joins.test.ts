import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { createDocument, createNode } from '../model/defaults'
import type { NewNodeInput } from '../model/defaults'
import type { ArchDocument, DocSettings, NodeItem } from '../model/types'
import { sourcesOf } from '../testing/imports'
import { joinsLook } from './joins'
import { keptOf, withKept } from './kept'
import { applyLook, lookGround, LOOKS, lookWrites, shapeOutOfLook } from './palette'
import type { Look } from './palette'

/** An empty drawing in a look, as the look leaves its settings. */
function drawingIn(look: Look): ArchDocument {
  const doc = createDocument('A look')
  const turn = applyLook(doc, look)
  return { ...turn.doc, settings: withKept(turn.doc.settings, turn.kept) }
}

const made = (doc: ArchDocument, input: Partial<NewNodeInput>): NodeItem => createNode({ id: 'new', layerId: doc.groundLayerId, drawing: doc.settings, ...input })
const withShape = (doc: ArchDocument, node: NodeItem): ArchDocument => ({ ...doc, nodes: { ...doc.nodes, [node.id]: node } })

/** One of each sort of shape that a look tells apart: plain shapes, and shapes that a shape theme draws. */
const SORTS: Array<[name: string, input: Partial<NewNodeInput>]> = [
  ['a plain box', { kind: 'box' }],
  ['a rounded box', { kind: 'roundedBox' }],
  ['a sticky note', { kind: 'note' }],
  ['a zone', { kind: 'zone' }],
  ['a text', { kind: 'text' }],
  ['a ready-made database', { concept: 'database' }],
  ['a ready-made zone', { concept: 'agent-runtime' }],
]

describe.each(LOOKS)('a new shape in a drawing in the look "%s"', (look) => {
  it.each(SORTS)('%s is what the look laid on the whole drawing makes of it, the look laid again turns nothing, and out of the look it is as it was made', (_name, input) => {
    const doc = drawingIn(look)
    const fresh = made(doc, input)
    const joined = joinsLook(fresh, doc.settings)
    const asDrawn = applyLook(doc, 'none', keptOf(doc.settings)).doc
    expect(joined).toEqual(applyLook(withShape(asDrawn, fresh), look).doc.nodes.new)
    const stands = withShape(doc, joined)
    expect(applyLook(stands, look, keptOf(stands.settings)).doc).toBe(stands)
    expect(applyLook(stands, 'none', keptOf(stands.settings)).doc.nodes.new).toEqual(fresh)
  })

  it('a plain box wears a fill of the look, a zone its wash, and a shape that a shape theme draws no colour of the look', () => {
    const doc = drawingIn(look)
    const styleOf = (input: Partial<NewNodeInput>) => ({ fresh: made(doc, input).style, joined: joinsLook(made(doc, input), doc.settings).style })
    const box = styleOf({ kind: 'box' })
    expect(lookWrites(look)).toContain(box.joined.fill)
    expect(box.joined.fill).not.toBe(box.fresh.fill)
    const zone = styleOf({ kind: 'zone' })
    expect([zone.joined.fill, zone.joined.opacityDrawn]).toEqual([zone.fresh.fill, zone.fresh.opacity])
    expect(zone.joined.opacity).not.toBe(zone.fresh.opacity)
    const database = styleOf({ concept: 'database' })
    expect(database.joined).toEqual(database.fresh)
    const themed = styleOf({ concept: 'agent-runtime' })
    expect({ ...themed.joined, opacity: themed.fresh.opacity, opacityDrawn: undefined }).toEqual({ ...themed.fresh, opacityDrawn: undefined })
  })

  it('a box that is made in the fill and the line of the plain box beside it stands in them, and out of the look it has them still', () => {
    const doc = drawingIn(look)
    const { fill, stroke } = joinsLook(made(doc, { kind: 'box' }), doc.settings).style
    const fresh = made(doc, { kind: 'box', style: { fill, stroke } })
    const joined = joinsLook(fresh, doc.settings)
    expect([joined.style.fill, joined.style.stroke]).toEqual([fill, stroke])
    expect(shapeOutOfLook(joined, doc.settings)).toEqual(fresh)
  })

  it('a box and a zone that are made in any fill and line that a look writes come out of the look as they were made', () => {
    const doc = drawingIn(look)
    const colours = LOOKS.flatMap(lookWrites)
    for (const kind of ['box', 'zone'] as const) {
      for (const fill of colours) {
        for (const stroke of colours) {
          const fresh = made(doc, { kind, style: { fill, stroke } })
          expect(shapeOutOfLook(joinsLook(fresh, doc.settings), doc.settings)).toEqual(fresh)
        }
      }
    }
  })
})

it('a new shape in a drawing in no look is the very shape that was made', () => {
  const doc = createDocument('No look')
  const fresh = made(doc, { kind: 'box' })
  expect(joinsLook(fresh, doc.settings)).toBe(fresh)
  const ground: DocSettings = { ...doc.settings, background: lookGround('neon') }
  expect(joinsLook(fresh, ground)).toBe(fresh)
})

const ROOT = fileURLToPath(new URL('../..', import.meta.url))
const MAKES = 'createNode('
const LAYS = 'joinsLook('

/** Every call in the text that makes a shape for a drawing: the call to its closing bracket, and whether the one function stands round it. */
function madeForADrawing(text: string): Array<{ call: string; laid: boolean }> {
  const calls: Array<{ call: string; laid: boolean }> = []
  for (let at = text.indexOf(MAKES); at !== -1; at = text.indexOf(MAKES, at + 1)) {
    let depth = 0
    let end = at + MAKES.length - 1
    do {
      if (text[end] === '(') depth += 1
      if (text[end] === ')') depth -= 1
      end += 1
    } while (depth > 0 && end < text.length)
    const call = text.slice(at, end)
    if (call.includes('drawing:')) calls.push({ call, laid: text.slice(0, at).endsWith(LAYS) })
  }
  return calls
}

/**
 * The makers that do not hand their shape to the one function themselves, each by words of its call: who lays
 * the shape into the look instead (those words stand in that file), or why nobody does.
 */
const LAID_ELSEWHERE: Array<{ file: string; call: string; by?: Array<[file: string, words: string]>; why: string }> = [
  { file: 'src/api/ops.ts', call: 'style: present(withoutMarkColour(style))', by: [['src/api/ops.ts', 'node.style = joinsLook(node, c.doc.settings).style']], why: 'the operation lays its own style on the shape first' },
  { file: 'src/model/wrap.ts', call: "kind: as.kind ?? 'roundedBox'", by: [['src/api/ops.ts', 'joinsLook(wrapShape('], ['src/store/docStore.ts', 'shape: joinsLook(wrap.plan.shape, ']], why: 'the model reads no look: the operation and the step of the store lay the shape of a wrap' },
  { file: 'src/model/block.ts', call: 'label: block.name', why: 'the holder of a block is unwrapped in the step that inserts it: it never stands in a drawing' },
  { file: 'src/scene/interaction/create.ts', call: "layerId: ''", why: 'the shape that is shown in hand before the drop: it is never laid into a drawing' },
]

describe('whatever makes a new shape for a drawing hands it to the one function that lays it into the look', () => {
  const sources = sourcesOf('src').map((file) => [file, readFileSync(resolve(ROOT, file), 'utf8')] as const)
  const textOf = (file: string): string => sources.find(([name]) => name === file)?.[1] ?? ''
  const notLaid = sources.flatMap(([file, text]) => madeForADrawing(text).filter((one) => !one.laid).map((one) => ({ file, call: one.call })))

  it('each call that makes a shape for a drawing stands inside the one function, but for the makers that are named with who lays their shape', () => {
    const unnamed = notLaid.filter((one) => !LAID_ELSEWHERE.some((named) => named.file === one.file && one.call.includes(named.call)))
    expect(unnamed).toEqual([])
    expect(sources.flatMap(([, text]) => madeForADrawing(text)).length).toBeGreaterThan(notLaid.length + 5)
  })

  it.each(LAID_ELSEWHERE)('$file: $why', ({ file, call, by }) => {
    expect(notLaid.filter((one) => one.file === file && one.call.includes(call))).toHaveLength(1)
    for (const [where, words] of by ?? []) expect(textOf(where)).toContain(words)
  })
})
