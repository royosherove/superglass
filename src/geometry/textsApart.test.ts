import { describe, expect, it } from 'vitest'
import { createDocument, createEdge, createNode } from '../model/defaults'
import type { Rect2 } from '../model/geometry'
import { connectorTextSize } from '../model/textSize'
import type { ArchDocument, ID } from '../model/types'
import { labelBox } from './connectorText'
import { measurePath, nearestDistance, pointAtDistance } from './path'
import type { RoutedEdge } from './routeTypes'
import { dragOfShapes, exactRoutes, getRoutes, laysCable, routeEdge, ROUTES_IN_PARTS } from './routing'
import { TEXTS_APART, textsApart } from './textsApart'

type Line = { id: ID; from: ID; to: ID; words?: string; along?: number; routing?: 'straight' | 'curved' }

/** A made-up drawing: shapes of one size by their middles, and connectors between them. */
function drawing(shapes: Record<ID, [x: number, z: number]>, lines: Line[]): ArchDocument {
  const doc = createDocument('Pairs')
  const layerId = doc.layers[0].id
  for (const [id, [x, z]] of Object.entries(shapes)) doc.nodes[id] = createNode({ id, layerId, kind: 'box', x, z, label: id, size: { width: 120, depth: 60 } })
  for (const { id, from, to, words, along, routing } of lines) doc.edges[id] = createEdge({ id, source: from, target: to, label: words, labelAlong: along, routing })
  return doc
}

const ABOVE = { idle: [0, 0], busy: [0, 240] } satisfies Record<ID, [number, number]>
const BESIDE = { order: [0, 0], stock: [460, 0] } satisfies Record<ID, [number, number]>

const plate = (doc: ArchDocument, routes: ReadonlyMap<ID, RoutedEdge>, id: ID): Rect2 =>
  labelBox(doc.edges[id].label, routes.get(id)!.labelAt, connectorTextSize(doc.edges[id], doc.settings))!

/**
 * The room between two texts however the drawing is turned: how far their middles stand apart, less the half
 * width of each plate; negative where a turn of the view could lay one over the other.
 */
function room(a: Rect2, b: Rect2): number {
  const across = (a.minX + a.maxX - b.minX - b.maxX) / 2
  const down = (a.minZ + a.maxZ - b.minZ - b.maxZ) / 2
  return Math.hypot(across, down) - (a.maxX - a.minX) / 2 - (b.maxX - b.minX) / 2
}

/** How far a text stands off its own line. */
function offLine(route: RoutedEdge): number {
  const path = measurePath(route.samples)
  const on = pointAtDistance(path, nearestDistance(path, route.labelAt))
  return Math.hypot(on.x - route.labelAt.x, on.z - route.labelAt.z)
}

describe('the texts of connectors between the same two shapes', () => {
  it('stand apart along their lines by their widths where the shapes stand one above the other, the first of the file above', () => {
    const doc = drawing(ABOVE, [
      { id: 'down', from: 'idle', to: 'busy', words: 'work comes' },
      { id: 'up', from: 'busy', to: 'idle', words: 'done' },
    ])
    const routes = textsApart(doc, getRoutes(doc))
    const between = room(plate(doc, routes, 'down'), plate(doc, routes, 'up'))
    expect(between).toBeGreaterThanOrEqual(TEXTS_APART.gap - 1e-6)
    expect(between).toBeLessThan(TEXTS_APART.gap + 2 * TEXTS_APART.step)
    expect(routes.get('down')!.labelAt.z).toBeLessThan(routes.get('up')!.labelAt.z)
    expect(offLine(routes.get('down')!)).toBeLessThan(1e-6)
    expect(offLine(routes.get('up')!)).toBeLessThan(1e-6)
    // Each went as far as the other from the middle of the way between the two shapes.
    expect((routes.get('down')!.labelAt.z + routes.get('up')!.labelAt.z) / 2).toBeCloseTo(120, 0)
  })

  it('stand apart by their widths where the shapes stand side by side, the first of the file to the left', () => {
    const doc = drawing(BESIDE, [
      { id: 'out', from: 'order', to: 'stock', words: 'reserve' },
      { id: 'back', from: 'stock', to: 'order', words: 'held' },
    ])
    const routes = textsApart(doc, getRoutes(doc))
    const between = room(plate(doc, routes, 'out'), plate(doc, routes, 'back'))
    expect(between).toBeGreaterThanOrEqual(TEXTS_APART.gap - 1e-6)
    expect(between).toBeLessThan(TEXTS_APART.gap + 2 * TEXTS_APART.step)
    expect(routes.get('out')!.labelAt.x).toBeLessThan(routes.get('back')!.labelAt.x)
    expect(offLine(routes.get('out')!)).toBeLessThan(1e-6)
    expect(offLine(routes.get('back')!)).toBeLessThan(1e-6)
  })

  it('keep the order of the file whichever way each connector runs', () => {
    for (const [from, to] of [['idle', 'busy'], ['busy', 'idle']] as const) {
      const doc = drawing(ABOVE, [
        { id: 'first', from, to, words: 'first words' },
        { id: 'second', from: 'idle', to: 'busy', words: 'second words' },
      ])
      const routes = textsApart(doc, getRoutes(doc))
      expect(routes.get('first')!.labelAt.z).toBeLessThan(routes.get('second')!.labelAt.z)
      expect(room(plate(doc, routes, 'first'), plate(doc, routes, 'second'))).toBeGreaterThanOrEqual(TEXTS_APART.gap - 1e-6)
    }
  })

  it('stand in the order of the file, each clear of the next, where three connectors run', () => {
    const doc = drawing(ABOVE, [
      { id: 'one', from: 'idle', to: 'busy', words: 'asks' },
      { id: 'two', from: 'busy', to: 'idle', words: 'answers' },
      { id: 'three', from: 'idle', to: 'busy', words: 'thanks' },
    ])
    const routes = textsApart(doc, getRoutes(doc))
    const down = ['one', 'two', 'three'].map((id) => routes.get(id)!.labelAt.z)
    expect(down[0]).toBeLessThan(down[1])
    expect(down[1]).toBeLessThan(down[2])
    expect(room(plate(doc, routes, 'one'), plate(doc, routes, 'two'))).toBeGreaterThanOrEqual(TEXTS_APART.gap - 1e-6)
    expect(room(plate(doc, routes, 'two'), plate(doc, routes, 'three'))).toBeGreaterThanOrEqual(TEXTS_APART.gap - 1e-6)
  })

  it('stand apart on curved and on straight lines too', () => {
    for (const routing of ['curved', 'straight'] as const) {
      const doc = drawing(ABOVE, [
        { id: 'down', from: 'idle', to: 'busy', words: 'work comes', routing },
        { id: 'up', from: 'busy', to: 'idle', words: 'done', routing },
      ])
      const routes = textsApart(doc, getRoutes(doc))
      expect(room(plate(doc, routes, 'down'), plate(doc, routes, 'up'))).toBeGreaterThanOrEqual(TEXTS_APART.gap - 1e-6)
      expect(offLine(routes.get('down')!)).toBeLessThan(1e-6)
    }
  })

  it('go no further than the straight stretch allows their plates where the room is short', () => {
    const doc = drawing({ order: [0, 0], stock: [300, 0] }, [
      { id: 'out', from: 'order', to: 'stock', words: 'reserve items' },
      { id: 'back', from: 'stock', to: 'order', words: 'items held' },
    ])
    const routes = textsApart(doc, getRoutes(doc))
    // The shapes leave the lines the stretch from 60 to 240: a little too short for the room the two texts ask.
    expect(room(plate(doc, routes, 'out'), plate(doc, routes, 'back'))).toBeLessThan(TEXTS_APART.gap)
    for (const id of ['out', 'back']) {
      expect(plate(doc, routes, id).minX).toBeGreaterThanOrEqual(60 + TEXTS_APART.endRoom - 1e-6)
      expect(plate(doc, routes, id).maxX).toBeLessThanOrEqual(240 - TEXTS_APART.endRoom + 1e-6)
      expect(offLine(routes.get(id)!)).toBeLessThan(1e-6)
    }
    expect(plate(doc, routes, 'out').minX).toBeCloseTo(60 + TEXTS_APART.endRoom, 6)
    expect(plate(doc, routes, 'back').maxX).toBeCloseTo(240 - TEXTS_APART.endRoom, 6)
  })
})

describe('what the step leaves as it was', () => {
  it('a text that a person or a file placed, and the other text of its pair', () => {
    const doc = drawing(ABOVE, [
      { id: 'down', from: 'idle', to: 'busy', words: 'work comes', along: 0.5 },
      { id: 'up', from: 'busy', to: 'idle', words: 'done' },
    ])
    const routes = getRoutes(doc)
    expect(textsApart(doc, routes)).toBe(routes)
  })

  it('texts that are wider than the stretch between their shapes', () => {
    const doc = drawing({ order: [0, 0], stock: [200, 0] }, [
      { id: 'out', from: 'order', to: 'stock', words: 'reserve the items' },
      { id: 'back', from: 'stock', to: 'order', words: 'the items are held' },
    ])
    expect(textsApart(doc, getRoutes(doc))).toBe(getRoutes(doc))
  })

  it('a single connector, a pair of which one says nothing, and texts that do not lie over each other', () => {
    const single = drawing(ABOVE, [{ id: 'down', from: 'idle', to: 'busy', words: 'work comes' }])
    expect(textsApart(single, getRoutes(single))).toBe(getRoutes(single))
    const silent = drawing(ABOVE, [
      { id: 'down', from: 'idle', to: 'busy', words: 'work comes' },
      { id: 'up', from: 'busy', to: 'idle' },
    ])
    expect(textsApart(silent, getRoutes(silent))).toBe(getRoutes(silent))
    const elsewhere = drawing({ ...ABOVE, ...BESIDE, order: [300, 0], stock: [760, 0] }, [
      { id: 'down', from: 'idle', to: 'busy', words: 'work comes' },
      { id: 'out', from: 'order', to: 'stock', words: 'reserve' },
    ])
    expect(textsApart(elsewhere, getRoutes(elsewhere))).toBe(getRoutes(elsewhere))
  })

  it('the route of every other connector, and the drawing itself', () => {
    const doc = drawing({ ...ABOVE, far: [400, 0] }, [
      { id: 'down', from: 'idle', to: 'busy', words: 'work comes' },
      { id: 'up', from: 'busy', to: 'idle', words: 'done' },
      { id: 'alone', from: 'idle', to: 'far', words: 'checked' },
    ])
    const written = JSON.stringify(doc)
    const own = getRoutes(doc)
    const routes = textsApart(doc, own)
    expect(routes.get('alone')).toBe(own.get('alone'))
    expect([...routes.keys()]).toEqual([...own.keys()])
    expect(JSON.stringify(doc)).toBe(written)
    // Of a text that moved, the line itself is the same line.
    expect(routes.get('down')!.samples).toBe(own.get('down')!.samples)
    expect(routes.get('down')!.points).toBe(own.get('down')!.points)
  })

  it('the very same answer for the same routes, and the same route objects where a later drawing keeps the lines', () => {
    const doc = drawing({ ...ABOVE, far: [400, 0] }, [
      { id: 'down', from: 'idle', to: 'busy', words: 'work comes' },
      { id: 'up', from: 'busy', to: 'idle', words: 'done' },
    ])
    const routes = textsApart(doc, getRoutes(doc))
    expect(textsApart(doc, getRoutes(doc))).toBe(routes)
    expect(textsApart(doc, routes)).toBe(routes)
    const later: ArchDocument = { ...doc, name: 'Pairs, named anew' }
    const laterRoutes = textsApart(later, new Map(getRoutes(doc)))
    expect(laterRoutes.get('down')).toBe(routes.get('down'))
    expect(laterRoutes.get('up')).toBe(routes.get('up'))
  })
})

describe('whoever asks the router for the routes', () => {
  const pair = (): ArchDocument =>
    drawing(ABOVE, [
      { id: 'down', from: 'idle', to: 'busy', words: 'work comes' },
      { id: 'up', from: 'busy', to: 'idle', words: 'done' },
    ])

  it('is handed the texts apart: the stage, what leaves the page, and the asker of one connector', () => {
    const doc = pair()
    const routes = getRoutes(doc)
    expect(room(plate(doc, routes, 'down'), plate(doc, routes, 'up'))).toBeGreaterThanOrEqual(TEXTS_APART.gap - 1e-6)
    expect(textsApart(doc, routes)).toBe(routes)
    expect(exactRoutes(doc)).toBe(routes)
    expect(dragOfShapes.drawn(doc)).toBe(routes)
    expect(routeEdge(doc, doc.edges.down)).toBe(routes.get('down'))
  })

  it('is told that a drawing with no cable lays none, also where a text moved', () => {
    expect(laysCable(pair())).toBe(false)
  })

  it('is handed them apart while the parts of a long drag last', () => {
    const pairs = Array.from({ length: ROUTES_IN_PARTS.over / 2 + 1 }, (_, i) => i)
    const start = drawing(
      Object.fromEntries(pairs.flatMap((i) => [[`idle${i}`, [i * 200, 0]], [`busy${i}`, [i * 200, 240]]])),
      pairs.flatMap((i) => [
        { id: `down${i}`, from: `idle${i}`, to: `busy${i}`, words: 'work comes' },
        { id: `up${i}`, from: `busy${i}`, to: `idle${i}`, words: 'done' },
      ]),
    )
    getRoutes(start)
    const nodes = Object.fromEntries(Object.entries(start.nodes).map(([id, node]) => [id, { ...node, position: { ...node.position, x: node.position.x + 40 } }]))
    const dragged: ArchDocument = { ...start, nodes }
    dragOfShapes.step(dragged, start)
    getRoutes(dragged)
    expect(dragOfShapes.end()).toBeGreaterThan(ROUTES_IN_PARTS.over)
    const drawn = dragOfShapes.drawn(dragged)
    expect(room(plate(dragged, drawn, 'down0'), plate(dragged, drawn, 'up0'))).toBeGreaterThanOrEqual(TEXTS_APART.gap - 1e-6)
    for (let left = dragOfShapes.part(); left > 0; left = dragOfShapes.part()) expect(left).toBeGreaterThan(0)
    expect(dragOfShapes.drawn(dragged)).toBe(getRoutes(dragged))
  })
})
