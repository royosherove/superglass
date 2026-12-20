import { describe, expect, it } from 'vitest'
import type { ArchDocument, EdgeItem, EdgeRouting, ID } from '../model/types'
import { dragOfShapes, getRoutes } from './routing'
import { makeDoc as drawingOf } from './testing/drawing'
import type { EdgeSpec as ConnectorSpec, NodeSpec as ShapeSpec } from './testing/drawing'
import {
  FIRST as LINE,
  KINDS_OF_LINE,
  SEEDED_SHAPES,
  SIDES_SAID,
  changed,
  everyConnector,
  madeDrawing,
  moved,
  movedTogether,
  routesAsText,
  seededCloseDrawing,
  stepsToRoute,
  twoAndAThird,
  withConnectors,
} from './testing/routesHeld'
import { seeded, throughFile } from './testing/sankeysByHand'

/**
 * A connector that changed is a new object. Where nothing changed that its way is worked out from (its two
 * ends, its kind of line, its bend points) it takes over what was worked out for the object it was, with
 * nothing searched, and every route of the drawing is what the drawing gives when it is read from the text
 * of its file and routed anew.
 *
 * The rows count search steps (`searchSteps` of ./path.ts) and read no clock.
 */

const recoloured = (edge: EdgeItem): EdgeItem => ({ ...edge, style: { ...edge.style, color: '#2f7d4a', width: edge.style.width + 2, dash: 'dashed', arrowStart: 'arrow' } })
const withOtherWords = (edge: EdgeItem): EdgeItem => ({ ...edge, label: `${edge.label} and back`, style: { ...edge.style, fontSize: 31 } })
const withTextAt = (labelAlong: number) => (edge: EdgeItem): EdgeItem => ({ ...edge, labelAlong })

/** The made drawing whose fat boxes close the lanes beside and under them (./testing/madeDrawings.ts). */
const closedLanes = (): ArchDocument => madeDrawing('rows-with-fat-shapes')
const twoLayers = (): ArchDocument => madeDrawing('two-layers')

const BOX = { width: 120, depth: 80 }

/** Two shapes joined by one connector that must go round a third between them. */
const roundAThird = (connector: ConnectorSpec = {}): ArchDocument => twoAndAThird('between', connector)

describe('connectors that change their looks or their text', () => {
  it.each([
    ['closed lanes', closedLanes],
    ['two layers', twoLayers],
  ])('search nothing on the drawing of %s, and every route is the route it was', (_, make) => {
    const opened = throughFile(make())
    expect(stepsToRoute(opened)).toBeGreaterThan(0)
    const routes = getRoutes(opened)
    const asText = routesAsText(opened)

    const inColour = everyConnector(opened, recoloured)
    expect(stepsToRoute(inColour)).toBe(0)
    expect(routesAsText(inColour)).toEqual(asText)
    // A route object of its own for each connector that changed: what is kept by a route is kept for one connector object.
    expect([...getRoutes(inColour)].every(([id, route]) => route !== routes.get(id))).toBe(true)

    const inWords = everyConnector(inColour, withOtherWords)
    expect(stepsToRoute(inWords)).toBe(0)
    // The way is the way it was. The place of a text is not held here: the texts of connectors that join the same two shapes are set apart.
    expect([...getRoutes(inWords)].every(([id, route]) => JSON.stringify(route.points) === JSON.stringify(routes.get(id)!.points))).toBe(true)
    expect(routesAsText(inWords)).toEqual(routesAsText(throughFile(inWords)))
  })

  it('search nothing where the text is put at another place along the line: the way is the way it was and the text stands where a file read anew has it', () => {
    const opened = throughFile(closedLanes())
    const before = getRoutes(opened)
    const textMoved = everyConnector(opened, withTextAt(0.2))
    expect(stepsToRoute(textMoved)).toBe(0)
    const after = getRoutes(textMoved)
    expect([...after].every(([id, route]) => JSON.stringify(route.points) === JSON.stringify(before.get(id)!.points))).toBe(true)
    expect([...after].some(([id, route]) => JSON.stringify(route.labelAt) !== JSON.stringify(before.get(id)!.labelAt))).toBe(true)
    expect(routesAsText(textMoved)).toEqual(routesAsText(throughFile(textMoved)))
  })

  it.each<EdgeRouting>(['orthogonal', 'curved', 'straight'])('search nothing as a line of the kind %s, recoloured, undone and done again', (routing) => {
    const first = roundAThird({ routing })
    const asText = routesAsText(first)
    const second = changed(first, LINE, recoloured)
    expect(stepsToRoute(second)).toBe(0)
    expect(stepsToRoute(first)).toBe(0)
    const third = changed(second, LINE, withOtherWords)
    expect(stepsToRoute(third)).toBe(0)
    expect(routesAsText(third)).toEqual(asText)
  })
})

/** Each change of what the way of a route is worked out from, on the connector that goes round the third shape. */
const CHANGES_OF_THE_WAY: ReadonlyArray<[string, (edge: EdgeItem) => EdgeItem]> = [
  ['a side is said at its start', (edge) => ({ ...edge, source: { ...edge.source, side: 'n' } })],
  ['a side is said at its end', (edge) => ({ ...edge, target: { ...edge.target, side: 'n' } })],
  ['it gets a bend point', (edge) => ({ ...edge, waypoints: [{ x: 240, z: -130 }] })],
  ['it becomes a curved line', (edge) => ({ ...edge, routing: 'curved' })],
  ['it becomes a straight line', (edge) => ({ ...edge, routing: 'straight' })],
]

/** The same changes on a connector whose two sides are said: what is put on a side, and how high. */
const CHANGES_AT_A_SAID_SIDE: ReadonlyArray<[string, (edge: EdgeItem) => EdgeItem]> = [
  ['its start is put along its side', (edge) => ({ ...edge, source: { ...edge.source, offset: 0.6 } })],
  ['its end is put along its side', (edge) => ({ ...edge, target: { ...edge.target, offset: -0.6 } })],
  ['its start meets its shape higher', (edge) => ({ ...edge, source: { ...edge.source, rise: 0.9 } })],
  ['its end meets its shape higher', (edge) => ({ ...edge, target: { ...edge.target, rise: 0.9 } })],
]

describe('a connector that changes what its way is worked out from', () => {
  it.each(CHANGES_OF_THE_WAY)('is routed as a file read anew gives it when %s, with its looks changed in the same edit', (_, change) => {
    const first = roundAThird()
    getRoutes(first)
    const second = changed(first, LINE, (edge) => recoloured(change(edge)))
    expect(routesAsText(second)).not.toEqual(routesAsText(first))
    expect(routesAsText(second)).toEqual(routesAsText(throughFile(second)))
    const back = changed(second, LINE, () => withOtherWords(first.edges[LINE]))
    expect(routesAsText(back)).toEqual(routesAsText(first))
  })

  it.each(CHANGES_AT_A_SAID_SIDE)('is routed as a file read anew gives it when %s', (_, change) => {
    const first = roundAThird({ sourceSide: 'n', targetSide: 'n' })
    getRoutes(first)
    const second = changed(first, LINE, (edge) => recoloured(change(edge)))
    expect(routesAsText(second)).not.toEqual(routesAsText(first))
    expect(routesAsText(second)).toEqual(routesAsText(throughFile(second)))
  })

  it('is routed as a file read anew gives it when its looks change after a shape came into its way', () => {
    const first = twoAndAThird('aside')
    getRoutes(first)
    const inTheWay = moved(first, 'm', { x: 240, z: 0 })
    const second = changed(inTheWay, LINE, recoloured)
    expect(routesAsText(second)).not.toEqual(routesAsText(first))
    expect(routesAsText(second)).toEqual(routesAsText(throughFile(second)))
  })

  it('is routed as a file read anew gives it when its looks change while one of its two shapes moves', () => {
    const first = roundAThird()
    getRoutes(first)
    const second = changed(moved(first, 'b', { x: 520, z: 90 }), LINE, recoloured)
    expect(routesAsText(second)).toEqual(routesAsText(throughFile(second)))
  })

  it('is routed as a file read anew gives it when its looks change while the shape at its end grows taller on the same ground', () => {
    const first = changed(roundAThird({ targetSide: 'n' }), LINE, (edge) => ({ ...edge, target: { ...edge.target, rise: 0.9 } }))
    getRoutes(first)
    const b = first.nodes.b
    const taller: ArchDocument = { ...first, nodes: { ...first.nodes, b: { ...b, size: { ...b.size, height: b.size.height * 3 } } } }
    const second = changed(taller, LINE, recoloured)
    expect(routesAsText(second)).not.toEqual(routesAsText(first))
    expect(routesAsText(second)).toEqual(routesAsText(throughFile(second)))
  })

  it('is routed as a file read anew gives it when its looks change while another connector takes the side its automatic end had', () => {
    const shapes: ShapeSpec[] = [
      { id: 'a', x: 0, z: 0, size: BOX },
      { id: 'b', x: 400, z: 300, size: BOX },
      { id: 'd', x: 800, z: 300, size: BOX },
    ]
    const first = throughFile(drawingOf(shapes, [{ id: LINE, sourceSide: 'e' }, { id: 'leaves', source: 'b', target: 'd', sourceSide: 'e' }]))
    const lineBefore = routesAsText(first)[LINE]
    const second = changed(changed(first, 'leaves', (edge) => ({ ...edge, source: { ...edge.source, side: 'n' } })), LINE, recoloured)
    expect(routesAsText(second)[LINE]).not.toBe(lineBefore)
    expect(routesAsText(second)).toEqual(routesAsText(throughFile(second)))
  })

  it('is routed as a file read anew gives it when its looks change while the layers are spread, and what stands on one layer is not searched', () => {
    const opened = throughFile(twoLayers())
    getRoutes(opened)
    const onOneLayer = (id: ID): boolean => opened.nodes[opened.edges[id].source.nodeId].layerId === opened.nodes[opened.edges[id].target.nodeId].layerId
    const spread: ArchDocument = { ...everyConnector(opened, recoloured), settings: { ...opened.settings, layerSpacing: opened.settings.layerSpacing + 80 } }
    // The connectors between the layers alone, routed once before the spread as `opened` was: what is kept with the shapes is kept in both.
    const alone = withConnectors(throughFile(opened), (id) => !onOneLayer(id))
    getRoutes(alone)
    const between: ArchDocument = { ...everyConnector(alone, recoloured), settings: spread.settings }
    expect(stepsToRoute(spread)).toBe(stepsToRoute(between))
    expect(routesAsText(spread)).not.toEqual(routesAsText(opened))
    expect(routesAsText(spread)).toEqual(routesAsText(throughFile(spread)))
  })
})

describe('a connector that a drag moved with its two shapes', () => {
  /** The drawing with all three shapes moved by one step, held by the drag as a step from `doc`. */
  function dragged(doc: ArchDocument): ArchDocument {
    const next = movedTogether(doc, ['a', 'm', 'b'], { x: 33.333, z: 7.77 })
    dragOfShapes.step(next, doc)
    return next
  }

  it('is routed as a file read anew gives it when its looks change while the drag is held', () => {
    const doc = roundAThird()
    getRoutes(doc)
    const held = dragged(doc)
    try {
      getRoutes(held)
      expect(dragOfShapes.moved(held).size).toBe(1)
      const inColour = changed(held, LINE, recoloured)
      dragOfShapes.step(inColour, held)
      expect(routesAsText(inColour)).toEqual(routesAsText(throughFile(inColour)))
    } finally {
      dragOfShapes.end()
    }
  })

  it('is routed as a file read anew gives it when its looks change after the drag', () => {
    const doc = roundAThird()
    getRoutes(doc)
    const held = dragged(doc)
    getRoutes(held)
    dragOfShapes.end()
    const inColour = changed(held, LINE, recoloured)
    expect(routesAsText(inColour)).toEqual(routesAsText(throughFile(inColour)))
  })
})

describe('an id that comes back for another connector object', () => {
  const made = (first: ArchDocument, change: (edge: EdgeItem) => EdgeItem = (edge) => edge): ArchDocument => {
    const without = withConnectors(first, (id) => id !== LINE)
    getRoutes(without)
    // Made anew from its values: no part of it is the object it was.
    const anew = change(JSON.parse(JSON.stringify(first.edges[LINE])) as EdgeItem)
    return { ...without, edges: { ...without.edges, [LINE]: anew } }
  }

  it('takes over where its ends, its kind of line and its bend points are what they were: nothing searched, the same route', () => {
    const first = roundAThird({ waypoints: [{ x: 240, z: -130 }] })
    const asText = routesAsText(first)
    const again = made(first, recoloured)
    expect(stepsToRoute(again)).toBe(0)
    expect(routesAsText(again)).toEqual(asText)
    expect(routesAsText(again)).toEqual(routesAsText(throughFile(again)))
  })

  it.each(CHANGES_OF_THE_WAY)('takes nothing over when %s', (_, change) => {
    const first = roundAThird()
    getRoutes(first)
    const again = made(first, change)
    expect(routesAsText(again)).not.toEqual(routesAsText(first))
    expect(routesAsText(again)).toEqual(routesAsText(throughFile(again)))
  })

  it('takes nothing over in a copy of the drawing: the copy is searched as a drawing never routed', () => {
    const first = roundAThird()
    const steps = stepsToRoute(first)
    expect(steps).toBeGreaterThan(0)
    expect(stepsToRoute(everyConnector(throughFile(first), recoloured))).toBe(steps)
  })
})

const COLOURS = ['#b3261e', '#1f6feb', '#2f7d4a', '#8250df']

/** One seeded edit of the document; `earlier` are the documents before it, for an undo. */
function seededEdit(doc: ArchDocument, earlier: readonly ArchDocument[], random: () => number): ArchDocument {
  const whole = (most: number): number => Math.floor(random() * most)
  const ids = Object.keys(doc.edges)
  const one: ID = ids[whole(ids.length)]
  const pick = random()
  // Looks and text, of one connector or of all.
  if (pick < 0.2) return changed(doc, one, (edge) => ({ ...edge, style: { ...edge.style, color: COLOURS[whole(COLOURS.length)], width: 1 + whole(5) } }))
  if (pick < 0.3) return everyConnector(doc, (edge) => ({ ...edge, style: { ...edge.style, dash: whole(2) ? 'dashed' : 'solid' } }))
  if (pick < 0.45) return changed(doc, one, (edge) => ({ ...edge, label: `Words ${whole(1000)}`, style: { ...edge.style, fontSize: 12 + whole(30) } }))
  if (pick < 0.55) return changed(doc, one, withTextAt(whole(11) / 10))
  // Edits that move a route.
  if (pick < 0.63) return changed(doc, one, (edge) => ({ ...edge, target: { ...edge.target, side: SIDES_SAID[whole(SIDES_SAID.length)] }, style: { ...edge.style, color: COLOURS[whole(COLOURS.length)] } }))
  if (pick < 0.7) return changed(doc, one, (edge) => ({ ...edge, waypoints: whole(2) ? [{ x: whole(750), z: whole(360) }] : [] }))
  if (pick < 0.77) return changed(doc, one, (edge) => ({ ...edge, routing: KINDS_OF_LINE[whole(KINDS_OF_LINE.length)] }))
  if (pick < 0.87) return moved(doc, `s${whole(SEEDED_SHAPES)}`, { x: whole(6) * 150, z: whole(4) * 120 })
  if (pick < 0.92) return { ...doc, settings: { ...doc.settings, layerSpacing: 120 + whole(4) * 60 } }
  // An undo: a document that was routed before, with the connector objects it had.
  return earlier[whole(earlier.length)]
}

describe('edits of looks and text among edits that move a route', () => {
  it('leave every route what a file read anew gives, over 240 seeded edits of 30 seeded drawings', () => {
    for (let seed = 1; seed <= 30; seed++) {
      const random = seeded(seed)
      const docs = [throughFile(seededCloseDrawing(random))]
      getRoutes(docs[0])
      for (let edit = 1; edit <= 8; edit++) {
        const doc = seededEdit(docs[docs.length - 1], docs, random)
        expect(routesAsText(doc), `drawing ${seed}, edit ${edit}`).toEqual(routesAsText(throughFile(doc)))
        docs.push(doc)
      }
    }
  })
})
