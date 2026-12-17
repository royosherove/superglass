import { createDocument, createLayer, createNode } from '../defaults'
import { contentOf } from '../diagrams'
import { HOME_LOOP_COLORS } from '../homeLoop'
import type { ArchDocument, HomeLoop, ID } from '../types'

/**
 * The document with `count` more loops in its open diagram (`m0`, `m1`, ...), each of a pair of its own among
 * shapes that are added for them on the first layer (`s0`, `s1`, ...). The document itself is changed.
 */
export function withManyHomeLoops<T extends ArchDocument>(doc: T, count: number): T {
  const shapes: ID[] = []
  while (shapes.length * (shapes.length - 1) < count) {
    const id = `s${shapes.length}`
    doc.nodes[id] = createNode({ id, layerId: doc.layers[0].id, x: shapes.length * 200, z: 400, label: id })
    shapes.push(id)
  }
  const pairs = shapes.flatMap((home) => shapes.filter((end) => end !== home).map((end) => ({ home, end })))
  const many: Record<ID, HomeLoop> = { ...doc.loops }
  pairs.slice(0, count).forEach((pair, at) => (many[`m${at}`] = { id: `m${at}`, ...pair, color: HOME_LOOP_COLORS[0] }))
  doc.loops = many
  return doc
}

/**
 * The document with `count` more diagrams inside it (`g0`, `g1`, ...), each with `each` loops among shapes of
 * its own, as `withManyHomeLoops` lays them. The document itself is changed.
 */
export function withLoopedDiagrams<T extends ArchDocument>(doc: T, count: number, each: number): T {
  const diagrams = { ...doc.diagrams }
  for (let at = 0; at < count; at++) diagrams[`g${at}`] = { id: `g${at}`, name: `g${at}`, ...contentOf(withManyHomeLoops(createDocument(`g${at}`), each)) }
  doc.diagrams = diagrams
  return doc
}

/**
 * The document with a counter at the loops of each of its diagrams, for a test that holds what a piece of code
 * costs by a count and not by the clock: `asked` is told each time a diagram is asked for its loops, which
 * whoever walks or copies them does first. A diagram keeps its counter when its loops are written anew. The
 * document itself is changed. The same figure on every machine.
 */
export function withLoopsAsked<T extends ArchDocument>(doc: T, asked: () => void): T {
  for (const diagram of [doc, ...Object.values(doc.diagrams ?? {})]) {
    let loops = diagram.loops
    Object.defineProperty(diagram, 'loops', {
      enumerable: true,
      configurable: true,
      get() {
        asked()
        return loops
      },
      set(next: typeof loops) {
        loops = next
      },
    })
  }
  return doc
}

/**
 * A document whose loop `h1` runs from `a` to `b` and passes these shapes on its trip out and on its trip back.
 * On its first layer stand `a`, `b`, the shapes `p1` to `p8` and the zone `z`; on a second layer stands `u`.
 */
export function ringed(out: ID[] = [], back: ID[] = []): ArchDocument {
  const doc = createDocument('Ring')
  const upper = createLayer('Upper', 1, 'l_upper')
  doc.layers.push(upper)
  const ids = ['a', 'b', ...Array.from({ length: 8 }, (_, at) => `p${at + 1}`)]
  ids.forEach((id, at) => (doc.nodes[id] = createNode({ id, layerId: doc.layers[0].id, x: at * 200, z: 0, label: id })))
  doc.nodes.z = createNode({ id: 'z', kind: 'zone', layerId: doc.layers[0].id, x: 0, z: 600, label: 'z' })
  doc.nodes.u = createNode({ id: 'u', layerId: upper.id, x: 0, z: 0, label: 'u' })
  doc.loops = { h1: { id: 'h1', home: 'a', end: 'b', color: HOME_LOOP_COLORS[0], ...(out.length > 0 ? { out } : {}), ...(back.length > 0 ? { back } : {}) } }
  return doc
}

/**
 * The document with six more shapes on its first layer (`q0` to `q5`) that every loop of its open diagram passes:
 * three on its trip out, three on its trip back. The document itself is changed.
 */
export function withSixPassed<T extends ArchDocument>(doc: T): T {
  const passed = Array.from({ length: 6 }, (_, at) => `q${at}`)
  passed.forEach((id, at) => (doc.nodes[id] = createNode({ id, layerId: doc.layers[0].id, x: at * 200, z: 800, label: id })))
  doc.loops = Object.fromEntries(Object.entries(doc.loops ?? {}).map(([id, loop]) => [id, { ...loop, out: passed.slice(0, 3), back: passed.slice(3) }]))
  return doc
}
