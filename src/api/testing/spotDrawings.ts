import { createDocument } from '../../model/defaults'
import { everyContent } from '../../model/factory'
import type { ArchDocument } from '../../model/types'
import { applyOps } from '../ops'

export type Op = Record<string, unknown>

/** A drawing and a batch for it whose shapes with no place take the next free spot. */
export interface SpotDrawing {
  doc: ArchDocument
  ops: Op[]
}

/** The sizes that the made shapes wear, by their number: the first is the size of a new box. */
const SIZES = [undefined, { width: 260, depth: 140, height: 40 }, { width: 120, depth: 120, height: 40 }, { width: 320, depth: 60, height: 40 }]

/** An addShape with no place. */
export const noPlace = (id: string, size = 0, more: Op = {}): Op => ({ op: 'addShape', id, kind: 'box', label: id, ...(SIZES[size] && { size: SIZES[size] }), ...more })

/** `count` addShape with no place, one after another. */
export const run = (prefix: string, count: number, size: (nth: number) => number = () => 0, more: (nth: number) => Op = () => ({})): Op[] =>
  Array.from({ length: count }, (_, nth) => noPlace(`${prefix}${nth}`, size(nth), more(nth)))

/** `count` shapes with no place, each followed by another operation made for it. */
export const pairs = (prefix: string, count: number, other: (shape: string, nth: number) => Op): Op[] =>
  run(prefix, count).flatMap((shape, nth) => [shape, other(shape.id as string, nth)])

/** What an agent sends after a shape that leaves every footprint as it is: a name, a property, a note. */
export const LEAVES_FOOTPRINTS: Record<string, (shape: string, nth: number) => Op> = {
  rename: (shape, nth) => ({ op: 'updateShape', shape, label: `Station ${nth}` }),
  property: (shape) => ({ op: 'updateShape', shape, factory: { role: 'work' } }),
  note: (shape, nth) => ({ op: 'updateShape', shape, explanation: `What station ${nth} does.` }),
}

/** Operations that move a footprint, size one, take one or lay a zone around two: the shapes `old<nth>` stand before the batch. */
export const TOUCHES_FOOTPRINTS: Record<string, (shape: string, nth: number) => Op> = {
  // Far from the rows of five: no shape is moved to the spot where it stands.
  move: (shape, nth) => ({ op: 'updateShape', shape, position: { x: 5_000 + nth * 230, z: -1_000 } }),
  size: (shape, nth) => ({ op: 'updateShape', shape, size: { width: 200 + (nth % 4) * 60, depth: 100 + (nth % 3) * 40 } }),
  removal: (_shape, nth) => ({ op: 'removeShape', shape: `old${nth}` }),
  'zone around it and another': (shape, nth) => ({ op: 'wrapShapes', shapes: [shape, `old${nth}`], id: `zone${nth}`, label: `Zone ${nth}` }),
}

const placed = (id: string, x: number, z: number, more: Op = {}): Op => noPlace(id, 0, { position: { x, z }, ...more })
const zone = (id: string, x: number, z: number, width: number, depth: number): Op => ({ op: 'addShape', id, kind: 'zone', label: id, size: { width, depth, height: 4 }, position: { x, z } })
const on = (ops: Op[]): ArchDocument => applyOps(createDocument('Spots'), ops).doc
const batch = (ops: Op[], before: Op[] = []): SpotDrawing => ({ doc: on(before), ops })
const gridOf = (grid: number): SpotDrawing => batch([{ op: 'setSettings', gridSize: grid }, placed('s', 13, 27), ...run('a', 8, (nth) => nth % 2)])
const INSIDE = [placed('host', 0, 0), { op: 'createSubDiagram', shape: 'host', name: 'Inside' }]

/** The made drawings of the table, by what each holds. */
export const SPOT_DRAWINGS: Record<string, () => SpotDrawing> = {
  'one size': () => batch(run('a', 12)),
  'four sizes in turn': () => batch(run('a', 20, (nth) => nth % 4)),
  'every seventh of another size': () => batch(run('a', 22, (nth) => (nth % 7 === 6 ? 1 : 0))),
  'places given between shapes with none, also left of and above everything': () =>
    batch([...run('a', 3), placed('p1', 500, 300), ...run('b', 2), placed('p2', -400, -300), ...run('c', 3, (nth) => nth % 2), placed('p3', -900, 100), ...run('d', 2), placed('p4', 200, -700), ...run('e', 3, (nth) => nth)]),
  'two layers in turn': () => batch([{ op: 'addLayer', id: 'l2', name: 'Second' }, ...run('a', 12, (nth) => nth % 3, (nth) => (nth % 2 ? { layer: 'l2' } : {}))]),
  'a diagram inside a shape in turn with the main one': () => batch([...INSIDE, ...run('a', 12, (nth) => nth % 3, (nth) => (nth % 2 ? { diagram: 'Inside' } : {}))]),
  'strewn shapes, turned ones and zones stand already': () =>
    batch(run('a', 15, (nth) => nth % 2), [
      placed('s1', 40, 60),
      placed('s2', 610, -80, { rotation: 30 }),
      placed('s3', -230, 410, { rotation: 45, size: SIZES[1] }),
      zone('z1', 300, 300, 400, 300),
      placed('s4', 900, 500),
      zone('z2', 1300, -200, 300, 500),
      placed('s5', 130, 990, { rotation: 30, size: SIZES[3] }),
    ]),
  'a grid of 1': () => gridOf(1),
  'a grid of 7': () => gridOf(7),
  'a grid of 20': () => gridOf(20),
  'a grid of 40': () => gridOf(40),
  'a shape put in a zone between two with no place': () => batch([zone('z', 500, 400, 600, 400), ...run('a', 2), noPlace('held', 0, { in: 'z' }), ...run('b', 3)]),
  'one shape and six shapes taken out of their zone': () =>
    batch(
      [{ op: 'updateShape', shape: 'in0', in: null }, { op: 'updateShape', shapes: ['in1', 'in2', 'in3', 'in4', 'in5', 'in6'], in: null }, ...run('after', 3)],
      [zone('z', 700, 500, 900, 700), ...run('in', 7, () => 0, () => ({ in: 'z' })), ...run('out', 4)],
    ),
  'other operations between two runs': () =>
    batch([
      ...run('a', 5),
      { op: 'removeShape', shape: 'a1' },
      ...run('b', 3),
      { op: 'updateShape', shape: 'a2', size: { width: 400, depth: 200 } },
      ...run('c', 3),
      { op: 'copyShapes', shapes: ['a0', 'a3'] },
      ...run('d', 3),
      { op: 'layout' },
      ...run('e', 3),
      { op: 'connect', from: 'a0', to: 'a3' },
      { op: 'addLegend' },
      ...run('f', 3),
    ]),
  'a drawing that wears a look': () => batch([{ op: 'setSettings', palette: 'neon' }, ...run('a', 8, (nth) => nth % 2)]),
  'shapes 1 by 1 and as wide as a side may be': () =>
    batch([
      ...run('small', 7, () => 0, () => ({ size: { width: 1, depth: 1, height: 1 } })),
      ...run('wide', 3, () => 0, () => ({ size: { width: 100_000, depth: 100_000, height: 40 } })),
      ...run('last', 3, () => 0, () => ({ size: { width: 1, depth: 1, height: 1 } })),
    ]),
}

/** The place of every shape of a drawing, a line for each diagram, in the order that the shapes came. */
export const placesOf = (doc: ArchDocument): string[] => everyContent(doc).map((content) => Object.values(content.nodes).map((node) => `${node.position.x},${node.position.z}`).join(' '))

/** Numbers from nought to under one, the same for a seed at every run. */
function numbersOf(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state)
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4_294_967_296
  }
}

const TURNS = [0, 0, 0, 30, 45, 90]

/**
 * A batch of 5 to 60 operations made from a seed, on a drawing with a second layer, a diagram inside a shape and
 * a zone: shapes with no place of four sizes on either layer and in either diagram, some turned, among shapes
 * with a place, shapes put in the zone and taken out of it, connectors, and shapes removed, sized and copied. No layout: it
 * arranges a drawing whose shapes its own batch placed otherwise than one that it meets.
 */
export function seededDrawing(seed: number): SpotDrawing {
  const next = numbersOf(seed)
  const under = (most: number): number => Math.floor(next() * most)
  const length = 5 + under(56)
  const ops: Op[] = []
  // The shapes of the main diagram that the batch may still name: those outside the zone, and those put in it.
  const outside: string[] = []
  const inZone: string[] = []
  const taken = (from: string[]): string => from.splice(under(from.length), 1)[0]
  const leaves = (shape: string): void => {
    outside.push(shape)
    ops.push({ op: 'updateShape', shape, in: null })
  }
  for (let made = 0; ops.length < length; made++) {
    const id = `n${made}`
    const dice = under(100)
    const turn = TURNS[under(TURNS.length)]
    const adds = (op: Op, among?: string[]): void => {
      ops.push(op)
      among?.push(id)
    }
    if (dice < 46) adds(noPlace(id, under(4), turn ? { rotation: turn } : {}), outside)
    else if (dice < 56) adds(noPlace(id, under(4), { layer: 'l2' }))
    else if (dice < 66) adds(noPlace(id, under(4), { diagram: 'Inside' }))
    else if (dice < 76) adds(placed(id, under(2400) - 1200, under(2400) - 1200), outside)
    else if (dice < 82) adds(noPlace(id, 0, { in: 'z' }), inZone)
    else if (dice < 87 && inZone.length > 0) leaves(taken(inZone))
    else if (dice < 91 && outside.length > 0) ops.push({ op: 'removeShape', shape: taken(outside) })
    else if (dice < 94 && outside.length > 0) ops.push({ op: 'updateShape', shape: outside[under(outside.length)], size: { width: 100 + under(300), depth: 60 + under(200) } })
    else if (dice < 96 && outside.length > 0) ops.push({ op: 'copyShapes', shapes: [outside[under(outside.length)]] })
    else if (dice < 99 && outside.length > 1) ops.push({ op: 'connect', from: outside[0], to: outside[1 + under(outside.length - 1)] })
  }
  return batch(ops, [{ op: 'addLayer', id: 'l2', name: 'Second' }, ...INSIDE, zone('z', -1500, 900, 700, 500)])
}

/** Twelve addShape with no place, of four sizes, for every layer of every diagram of a drawing. */
export function twelveMoreEverywhere(doc: ArchDocument): Op[] {
  const inside = Object.entries(doc.diagrams ?? {}).map(([diagram, content]) => ({ content, more: { diagram } }))
  return [{ content: doc, more: {} }, ...inside].flatMap(({ content, more }, diagram) =>
    content.layers.flatMap((layer, nth) => run(`spot-${diagram}-${nth}-`, 12, (shape) => shape % 4, () => ({ ...more, layer: layer.id }))),
  )
}
