import { readdirSync, readFileSync } from 'node:fs'
import { setImmediate } from 'node:timers/promises'
import { afterEach, describe, expect, it } from 'vitest'
import { zoneOfNode } from '../model/factory'
import type { ArchDocument, ID } from '../model/types'
import { SAMPLES, loadSample } from '../samples'
import { checkContent } from './check'
import { LAYOUT_STRATEGIES, LAYOUT_STRATEGY_NAMES } from './layoutStrategies'
import { applyOps, createFromOps } from './ops'
import { placesOf } from './testing/yard'

/*
 * Every strategy of the table, to each of its directions, for every layer, for one layer and for some shapes,
 * over the drawings that come with the app. A strategy that joins the table is walked here by being in it. Of an
 * example the main diagram is walked; the diagrams inside its shapes are not.
 */

/** The drawings that the operations files of a folder make. */
function madeFrom(folder: URL): Array<[string, () => ArchDocument]> {
  return readdirSync(folder)
    .filter((file) => file.endsWith('.ops.json'))
    .sort()
    .map((file) => [file, () => createFromOps(file, JSON.parse(readFileSync(new URL(file, folder), 'utf8')) as unknown[]).doc])
}

const DRAWINGS: Array<[string, () => ArchDocument]> = [
  ...SAMPLES.map(({ id }): [string, () => ArchDocument] => [id, () => loadSample(id) as ArchDocument]),
  ...madeFrom(new URL('../../skills/superglass/examples/', import.meta.url)),
  ...madeFrom(new URL('./testing/layout/', import.meta.url)),
]

/** The shapes of the layer that holds the most shapes that a layout of some shapes can move. */
function busiest(doc: ArchDocument): { layer: ID; shapes: ID[] } {
  const free = (layer: ID): ID[] => Object.values(doc.nodes).filter((node) => node.layerId === layer && node.kind !== 'zone' && !node.locked).map((node) => node.id)
  const layer = doc.layers.map((one) => one.id).sort((a, b) => free(b).length - free(a).length)[0]
  return { layer, shapes: free(layer) }
}

/** What each scope writes into the operation, and the shapes that it may move. */
const SCOPES: Record<string, (doc: ArchDocument) => { fields: Record<string, unknown>; asked: ID[] }> = {
  'every layer': (doc) => ({ fields: { force: true }, asked: Object.keys(doc.nodes) }),
  'one layer': (doc) => ({ fields: { force: true, layer: busiest(doc).layer }, asked: Object.keys(doc.nodes).filter((id) => doc.nodes[id].layerId === busiest(doc).layer) }),
  'some shapes': (doc) => ({ fields: { shapes: busiest(doc).shapes.slice(0, SHAPES_ASKED) }, asked: busiest(doc).shapes.slice(0, SHAPES_ASKED) }),
}
const SHAPES_ASKED = 6

/**
 * The shapes that lie on each other, as the check finds them. A layout of some shapes moves and resizes no zone and
 * keeps each shape in the zone that its middle stood in, so it may leave a shape across the edge of a zone, which the
 * check counts too: for that scope (`zonesToo` false) a pair with a zone in it is passed over.
 */
const lying = (doc: ArchDocument, zonesToo = true): string[] =>
  checkContent(doc, doc, null)
    .filter((finding) => finding.kind === 'overlap' || finding.kind === 'stacked')
    .filter((finding) => zonesToo || finding.shapes.every((id) => doc.nodes[id].kind !== 'zone'))
    .map((finding) => `${finding.kind} ${[...finding.shapes].sort().join(' ')}`)

/** The zone that each shape stands in. */
const zones = (doc: ArchDocument): Record<ID, ID | null> => Object.fromEntries(Object.values(doc.nodes).map((node) => [node.id, zoneOfNode(doc, node)?.id ?? null]))

/** The drawing without what a layout may write: places, the size and the turn of a zone, the sides and the bend points of connectors, and how far along its line a label stands. */
function rest(doc: ArchDocument): unknown {
  const nodes = Object.values(doc.nodes).map(({ position: _place, ...node }) => (node.kind === 'zone' ? { ...node, size: null, rotation: null } : node))
  const edges = Object.values(doc.edges).map(({ waypoints: _bends, labelAlong: _place, ...edge }) => ({ ...edge, source: { ...edge.source, side: null, offset: null }, target: { ...edge.target, side: null, offset: null } }))
  return { ...doc, nodes, edges, updatedAt: null }
}

describe('every strategy of a layout, walked over the drawings that come with the app', () => {
  // The routes of a drawing are held weakly, and what is held so is let go only between two tasks: rows that follow each other in one task keep them all.
  afterEach(async () => void (await setImmediate()))

  it('walks the examples of the app, the operations files of the skill and the drawings of the layout\'s own rows', () => {
    expect(DRAWINGS.length).toBeGreaterThan(SAMPLES.length)
    expect(LAYOUT_STRATEGY_NAMES.length).toBeGreaterThan(1)
  })

  it.each(DRAWINGS)('%s', (_name, drawing) => {
    const before = drawing()
    const [stood, kept] = [zones(before), rest(before)]
    for (const strategy of LAYOUT_STRATEGY_NAMES) {
      for (const direction of LAYOUT_STRATEGIES[strategy].directions) {
        for (const [scope, read] of Object.entries(SCOPES)) {
          const { fields, asked } = read(before)
          if (scope === 'some shapes' && asked.length < 2) continue
          const op = { op: 'layout', strategy, direction, ...fields }
          const how = `${strategy}, ${direction}, ${scope}`
          const { doc } = applyOps(before, [op])
          expect(placesOf(applyOps(structuredClone(before), [op]).doc.nodes), `${how}: the same drawing, the same places`).toEqual(placesOf(doc.nodes))
          expect(applyOps(doc, [op]).results[0].ids, `${how}: a second run moves nothing`).toEqual([])
          const stays = Object.keys(before.nodes).filter((id) => before.nodes[id].locked || !asked.includes(id))
          expect(placesOf(doc.nodes, stays), `${how}: a locked shape and a shape that was not asked for stay`).toEqual(placesOf(before.nodes, stays))
          const was = lying(before, scope !== 'some shapes')
          expect(lying(doc, scope !== 'some shapes').filter((pair) => !was.includes(pair)), `${how}: no shape lies on another that did not before`).toEqual([])
          expect(zones(doc), `${how}: every shape stands in the zone it stood in`).toEqual(stood)
          expect(rest(doc), `${how}: nothing is written but places, fitted zones, sides, bend points and places of labels`).toEqual(kept)
        }
      }
    }
  })
})
