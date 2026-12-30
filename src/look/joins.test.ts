import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { isRefusal, planInsert } from '../model/block'
import type { Block, InsertPlan } from '../model/block'
import { createDocument, createEdge, createNode } from '../model/defaults'
import type { NewNodeInput } from '../model/defaults'
import { newSubDiagram } from '../model/diagrams'
import type { ArchDocument, DocSettings, NodeItem } from '../model/types'
import { sourcesOf } from '../testing/imports'
import { blockTurned, copyTurned, joinsLook } from './joins'
import { keptOf, LOOKS_ASKED, withKept } from './kept'
import { applyLook, lookGround, LOOKS, lookWrites, shapeOutOfLook } from './palette'
import type { Look, LookAsked } from './palette'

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

describe('a copy that is pasted into a drawing', () => {
  /** A drawing in no look: one of each sort of shape, a connector, and a diagram inside the box with a shape and a connector of its own. */
  function drawn(): ArchDocument {
    const doc = createDocument('Copied from')
    const inside = newSubDiagram('Inside', 'inside')
    for (const kind of ['box', 'note'] as const) inside.nodes[`in-${kind}`] = createNode({ id: `in-${kind}`, layerId: inside.groundLayerId, kind })
    inside.edges.within = createEdge({ id: 'within', source: 'in-box', target: 'in-note' })
    SORTS.forEach(([, input], at) => (doc.nodes[`s${at}`] = createNode({ id: `s${at}`, layerId: doc.groundLayerId, ...input })))
    doc.nodes.s0.explodesTo = inside.id
    doc.edges.line = createEdge({ id: 'line', source: 's0', target: 's2', style: { color: '#111111' } })
    return { ...doc, diagrams: { [inside.id]: inside } }
  }
  /** The drawing as the commands of the look leave it, from the look that it is in. */
  function turnedTo(doc: ArchDocument, look: LookAsked): ArchDocument {
    const turn = applyLook(doc, look, keptOf(doc.settings))
    return { ...turn.doc, settings: withKept(turn.doc.settings, turn.kept) }
  }
  const copyOf = (doc: ArchDocument, palette?: LookAsked) => ({ palette, nodes: Object.values(doc.nodes), edges: Object.values(doc.edges), diagrams: doc.diagrams })
  const ROADS = LOOKS_ASKED.flatMap((from) => LOOKS_ASKED.filter((to) => to !== from).map((to) => [from, to] as const))

  it.each(ROADS)('made in the look "%s" comes into a drawing in the look "%s" as its drawing would stand there: every shape, every connector and every diagram that came along', (from, to) => {
    const first = drawn()
    const stood = turnedTo(first, from)
    const stands = turnedTo(stood, to)
    expect(copyTurned(copyOf(stood, from), stands.settings)).toEqual(copyOf(stands, from))
    expect(copyOf(turnedTo(stands, 'none'))).toEqual(copyOf(first))
  })

  it.each(LOOKS_ASKED)('made in the look of the drawing that it comes into (%s) is the very copy, and so is a copy that does not say its look', (look) => {
    const stands = turnedTo(drawn(), look)
    const same = copyOf(stands, look)
    expect(copyTurned(same, stands.settings)).toBe(same)
    const silent = copyOf(drawn())
    expect(copyTurned(silent, stands.settings)).toBe(silent)
  })

  it('that says a look which its shapes are not in keeps every colour that is not of that look', () => {
    const stood = drawn()
    for (const look of LOOKS) expect(copyTurned(copyOf(stood, look), stood.settings)).toEqual(copyOf(stood, look))
  })
})

describe('a block that is inserted into a drawing', () => {
  /** A drawing in no look with one hand-off in a colour of its own, and a block of a box and a note with a hand-off of its own. */
  function drawn(): ArchDocument {
    const doc = createDocument('Lands in')
    for (const [id, x] of [['left', 0], ['right', 1200]] as const) doc.nodes[id] = createNode({ id, layerId: doc.groundLayerId, kind: 'box', x, z: 0 })
    doc.edges.line = { ...createEdge({ id: 'line', source: 'left', target: 'right', style: { color: '#111111' } }), factory: { role: 'flow' } }
    return doc
  }
  function block(own: boolean): Block {
    const doc = createDocument('A block')
    doc.nodes.first = createNode({ id: 'first', layerId: doc.groundLayerId, kind: 'box', x: 0, z: 0 })
    doc.nodes.second = createNode({ id: 'second', layerId: doc.groundLayerId, kind: 'note', x: 300, z: 0 })
    if (own) doc.edges.own = { ...createEdge({ id: 'own', source: 'first', target: 'second', style: { color: '#222222' } }), factory: { role: 'flow' } }
    return { name: doc.name, doc, ways: { in: 'first', outs: [{ from: 'second' }], backs: [{ from: 'first', on: 'No' }] } }
  }
  function turnedTo(doc: ArchDocument, look: LookAsked): ArchDocument {
    const turn = applyLook(doc, look, keptOf(doc.settings))
    return { ...turn.doc, settings: withKept(turn.doc.settings, turn.kept) }
  }
  function planned(doc: ArchDocument, one: Block): InsertPlan {
    const plan = planInsert(doc, doc, one, { on: 'line' })
    if (isRefusal(plan)) throw new Error(plan)
    return plan
  }
  /** What a paste would hold of the plan: every shape and every connector that the block brings. */
  const copyOf = (plan: InsertPlan, palette: LookAsked) => ({ palette, nodes: Object.values(plan.diagram.nodes), edges: [...Object.values(plan.diagram.edges), ...plan.wires] })
  const ROADS = LOOKS_ASKED.flatMap((from) => LOOKS.filter((to) => to !== from).map((to) => [from, to] as const))

  it.each(ROADS)('made in the look "%s" comes into a drawing in the look "%s" as a pasted copy of it does: its shapes, its connectors and its wires', (from, to) => {
    const stands = turnedTo(drawn(), to)
    const made = turnedTo(block(true).doc, from)
    const plan = planned(stands, { ...block(true), doc: made })
    const turned = blockTurned(plan, made.settings.palette, stands.settings)
    expect(plan.asLandedOn).toEqual([])
    expect(copyOf(turned, from)).toEqual(copyTurned(copyOf(plan, from), stands.settings))
    expect(copyOf(turned, from)).not.toEqual(copyOf(plan, from))
    expect({ ...turned, diagram: plan.diagram, wires: plan.wires }).toEqual(plan)
  })

  it.each(LOOKS)('with no hand-off of its own keeps each wire that is drawn as the connector it lands on (%s) as the very wire, and its shapes come in the look', (look) => {
    const stands = turnedTo(drawn(), look)
    const plan = planned(stands, block(false))
    const turned = blockTurned(plan, undefined, stands.settings)
    expect(plan.asLandedOn).toEqual(plan.wires.map((wire) => wire.id))
    expect(turned.wires.map((wire, at) => wire === plan.wires[at])).toEqual(plan.wires.map(() => true))
    expect(Object.values(turned.diagram.nodes)).toEqual(Object.values(plan.diagram.nodes).map((node) => joinsLook(node, stands.settings)))
  })

  it.each(LOOKS_ASKED)('that says the look of the drawing that it comes into (%s) is laid by the very plan', (look) => {
    const stands = turnedTo(drawn(), look)
    const made = turnedTo(block(true).doc, look)
    const plan = planned(stands, { ...block(true), doc: made })
    expect(blockTurned(plan, made.settings.palette, stands.settings)).toBe(plan)
  })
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
  { file: 'src/api/ops.ts', call: 'style: present(withoutMarkColour(style))', by: [['src/api/ops.ts', 'node.style = joinsLook(node, drawnWith(c, scope)).style']], why: 'the operation lays its own style on the shape first' },
  { file: 'src/model/wrap.ts', call: "kind: as.kind ?? 'roundedBox'", by: [['src/api/ops.ts', 'joinsLook(wrapShape('], ['src/store/docStore.ts', 'shape: joinsLook(wrap.plan.shape, ']], why: 'the model reads no look: the operation and the step of the store lay the shape of a wrap' },
  { file: 'src/model/sankeyMade.ts', call: "kind: 'box', layerId: ask.layer", by: [['src/commands/clipboard.ts', 'made.bars.map((bar) => joinsLook(']], why: 'the model reads no look: a new bar of a Sankey wears the hue that its dealer deals, and the door that lays the made Sankey into a drawing lays its bars into the look' },
  { file: 'src/model/block.ts', call: 'label: block.name', by: [['src/store/docStore.ts', 'blockTurned(planned, block.doc.settings.palette, doc.settings)']], why: 'the holder of a block is unwrapped in the step that inserts it: it never stands in a drawing, and the step of the store lays what it holds into the look' },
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
