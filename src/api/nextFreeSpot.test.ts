import { describe, expect, it } from 'vitest'
import { createDocument } from '../model/defaults'
import { everyContent } from '../model/factory'
import type { ArchDocument, DiagramContent } from '../model/types'
import { WORLD } from '../model/validate'
import { SAMPLES, loadSample } from '../samples'
import { applyOps } from './ops'
import { freeSpotAsItStood } from './testing/spotAsItStood'
import { LEAVES_FOOTPRINTS, SPOT_DRAWINGS, TOUCHES_FOOTPRINTS, pairs, placesOf, run, seededDrawing, twelveMoreEverywhere } from './testing/spotDrawings'
import type { SpotDrawing } from './testing/spotDrawings'

const gridOf = (doc: ArchDocument): number => Math.max(1, doc.settings.gridSize)
const diagramsOf = (doc: ArchDocument): DiagramContent[] => everyContent(doc) as DiagramContent[]

/**
 * Carries a batch out one operation a batch, and holds each shape that took a free spot against the search as it
 * stood, asked of the drawing as the operation met it. Gives back the drawing at the end.
 */
function heldAgainstTheSearchAsItStood({ doc, ops }: SpotDrawing): ArchDocument {
  let now = doc
  for (const [index, op] of ops.entries()) {
    const next = applyOps(now, [op]).doc
    const before = diagramsOf(now)
    const after = diagramsOf(next)
    if (op.op === 'addShape' && op.position === undefined && op.in === undefined) {
      const at = after.findIndex((content) => Object.hasOwn(content.nodes, op.id as string))
      const node = after[at].nodes[op.id as string]
      expect(node.position, `operation ${index}, ${node.id}`).toEqual(freeSpotAsItStood(before[at], node, gridOf(now)))
    }
    if (op.op === 'updateShape' && op.in === null) {
      // As the operation does: each shape that leaves its zone stands off to one side while its spot is searched for.
      const stood = structuredClone(before[0])
      for (const id of [op.shape, ...((op.shapes as string[] | undefined) ?? [])].filter((named) => typeof named === 'string')) {
        const node = stood.nodes[id]
        if (after[0].nodes[id].position.x === node.position.x && after[0].nodes[id].position.z === node.position.z) continue
        node.position = { x: WORLD, z: WORLD }
        node.position = freeSpotAsItStood(stood, node, gridOf(now))
        expect(after[0].nodes[id].position, `operation ${index}, ${id}`).toEqual(node.position)
      }
    }
    now = next
  }
  return now
}

/** The same places whether a batch is carried out at once or one operation a batch, each of them the place of the search as it stood. */
function holds(drawing: SpotDrawing): void {
  expect(placesOf(applyOps(drawing.doc, drawing.ops).doc)).toEqual(placesOf(heldAgainstTheSearchAsItStood(drawing)))
}

describe('a shape with no place stands where the search as it stood put it', () => {
  it.each(Object.keys(SPOT_DRAWINGS))('the made drawing: %s', (name) => {
    holds(SPOT_DRAWINGS[name]())
  })

  it.each([0, 100, 200])('100 batches made from the seeds after %i', (from) => {
    for (let seed = from + 1; seed <= from + 100; seed++) holds(seededDrawing(seed))
  })

  it('each shape followed by a connector to it, of three sizes in turn', () => {
    const pairs = run('a', 14, (nth) => nth % 3).flatMap((shape) => [shape, { op: 'connect', from: 'hub', to: shape.id }])
    holds({ doc: createDocument('Pairs'), ops: [...run('hub', 1).map((hub) => ({ ...hub, id: 'hub' })), ...pairs] })
  })

  it('zones that grow over free spots by the shapes put in the inner one, between two runs', () => {
    const zone = (id: string, x: number, z: number, width: number, depth: number) => ({ op: 'addShape', id, kind: 'zone', label: id, size: { width, depth, height: 4 }, position: { x, z } })
    const stands = [zone('outer', 500, 300, 700, 300), zone('inner', 330, 300, 200, 160), { ...run('beside', 1)[0], position: { x: 640, z: 300 } }]
    holds({ doc: createDocument('Grows'), ops: [...stands, ...run('a', 3), ...run('held', 8, () => 0, () => ({ in: 'inner' })), ...run('b', 9, (nth) => nth % 2)] })
  })

  it('a drawing with a footprint that is no number: the place that is no number, as before', () => {
    const doc = applyOps(createDocument('No number'), run('s', 3)).doc
    doc.nodes.s1.position.x = Number.NaN
    holds({ doc, ops: run('a', 2) })
  })

  it.each(SAMPLES.map((sample) => sample.id))('the example %s with twelve shapes of four sizes more in every diagram and on every layer', (id) => {
    const doc = loadSample(id)!
    holds({ doc, ops: twelveMoreEverywhere(doc) })
  })
})

describe('a shape with no place that another operation follows stands where the search as it stood put it', () => {
  it('2,000 shapes, each followed by a rename, by a property or by a note', () => {
    const [first, ...rest] = Object.values(LEAVES_FOOTPRINTS).map((other) => applyOps(createDocument('Pairs'), pairs('a', 2_000, other)).doc)
    // The search as it stood, asked for each shape of the shapes before it: the three batches lay the same footprints.
    const stood = createDocument('As it stood')
    for (const node of Object.values(first.nodes)) {
      expect(node.position, node.id).toEqual(freeSpotAsItStood(stood, node, gridOf(stood)))
      stood.nodes[node.id] = node
    }
    expect(Object.keys(stood.nodes)).toHaveLength(2_000)
    for (const [nth, doc] of rest.entries()) expect(placesOf(doc), Object.keys(LEAVES_FOOTPRINTS)[nth + 1]).toEqual(placesOf(first))
  })

  it.each(Object.keys(TOUCHES_FOOTPRINTS))('500 shapes on a drawing of 500, each followed by a %s', (kind) => {
    holds({ doc: applyOps(createDocument('Stands'), run('old', 500)).doc, ops: pairs('a', 500, TOUCHES_FOOTPRINTS[kind]) })
  })
})
