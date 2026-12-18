import { describe, expect, it } from 'vitest'
import { getRoutes } from '../geometry/routing'
import { KINDS } from '../model/defaults'
import { startDiagram } from './builder'
import type { DiagramBuilder } from './builder'
import {
  captionCrossings,
  captionRect,
  everyDiagram,
  explodingProblems,
  flowShape,
  missedBends,
  obstructedConnectors,
  occupiedRect,
  overlappingShapes,
  plannedRoute,
  routingShare,
  slantedConnectors,
} from './quality'

/** These checks guard the examples, so each one is shown here catching the mistake it exists for. */

function diagram(layers: string[] = ['base']): DiagramBuilder {
  const d = startDiagram('Check')
  for (const key of layers) d.layer(key, { name: key, color: '#5b8cff' })
  return d
}

describe('overlappingShapes', () => {
  it('accepts shapes with room between them', () => {
    const d = diagram()
    d.shape('base', 'a', { at: [0, 0] })
    d.shape('base', 'b', { at: [200, 0] })
    expect(overlappingShapes(d.build())).toEqual([])
  })

  it('reports shapes that overlap or nearly touch', () => {
    const d = diagram()
    d.shape('base', 'a', { at: [0, 0] })
    d.shape('base', 'b', { at: [100, -60] })
    d.shape('base', 'c', { at: [0, 84] })
    expect(overlappingShapes(d.build())).toEqual([
      { a: 'n_a', b: 'n_b' },
      { a: 'n_a', b: 'n_c' },
    ])
  })

  it('lets a zone hold shapes, but only completely', () => {
    const d = diagram()
    d.shape('base', 'zone', { kind: 'zone', at: [0, 0], size: { width: 400, depth: 200 } })
    d.shape('base', 'inside', { at: [0, 0] })
    d.shape('base', 'straddling', { at: [200, 0] })
    expect(overlappingShapes(d.build())).toEqual([{ a: 'n_zone', b: 'n_straddling' }])
  })

  it('counts overlaps between layers unless asked for one layer at a time', () => {
    const d = diagram(['low', 'high'])
    d.shape('low', 'a', { at: [0, 0] })
    d.shape('high', 'b', { at: [20, 10] })
    const doc = d.build()
    expect(overlappingShapes(doc)).toEqual([{ a: 'n_a', b: 'n_b' }])
    expect(overlappingShapes(doc, { sameLayerOnly: true })).toEqual([])
  })

  it('does not let a zone on one layer hold a shape on another', () => {
    const d = diagram(['low', 'high'])
    d.shape('low', 'zone', { kind: 'zone', at: [0, 0], size: { width: 400, depth: 200 } })
    d.shape('high', 'a', { at: [0, 0] })
    expect(overlappingShapes(d.build())).toEqual([{ a: 'n_zone', b: 'n_a' }])
  })

  it('keeps the caption under a person icon clear', () => {
    const d = diagram()
    d.shape('base', 'icon', { kind: 'person', at: [0, 0] })
    d.shape('base', 'under', { at: [0, 90] })
    const doc = d.build()
    expect(occupiedRect(doc.nodes.n_icon).maxZ).toBeGreaterThan(36)
    expect(overlappingShapes(doc)).toEqual([{ a: 'n_icon', b: 'n_under' }])
  })
})

/** Artwork 100 by 80, with its name underneath (the default) or on its face. */
const artwork = (label: 'below' | 'face' = 'below') =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 80"${label === 'face' ? ' data-label="face"' : ''}>` +
  '<rect x="0" y="0" width="100" height="80" fill="#2fc55e" data-role="body"/></svg>'

describe('captions', () => {
  it('puts the name of a shape made of artwork under it, 8 units below the footprint', () => {
    const d = diagram()
    d.shape('base', 'art', { artSvg: artwork(), label: 'Robot', at: [0, 0] })
    const node = d.build().nodes.n_art
    const caption = captionRect(node)!
    expect(caption.minZ).toBe(48)
    // One line, at the size names under pictures are set in.
    expect(node.style.fontSize).toBe(KINDS.art.style.fontSize)
    expect(caption.maxZ).toBeCloseTo(48 + node.style.fontSize * 1.2)
    // Centred under the shape, and no wider than its words.
    expect((caption.minX + caption.maxX) / 2).toBe(0)
    expect(caption.maxX - caption.minX).toBeLessThan(60)
    expect(occupiedRect(node)).toEqual({ minX: -50, maxX: 50, minZ: -40, maxZ: caption.maxZ })
  })

  it('wraps a long caption at 140 units, or at the width of a wider shape', () => {
    const d = diagram()
    d.shape('base', 'narrow', { artSvg: artwork(), label: 'A name that is much too long for a single line of caption', at: [0, 0] })
    d.shape('base', 'wide', { artSvg: artwork(), label: 'A name that is much too long for a single line of caption', at: [600, 0], size: { width: 400 } })
    const { nodes } = d.build()
    const narrow = captionRect(nodes.n_narrow)!
    const wide = captionRect(nodes.n_wide)!
    const fontSize = nodes.n_narrow.style.fontSize
    expect(narrow.maxX - narrow.minX).toBeLessThanOrEqual(140)
    // At least three lines.
    expect(narrow.maxZ - narrow.minZ).toBeGreaterThan(2.99 * fontSize * 1.2)
    expect(wide.maxX - wide.minX).toBeGreaterThan(140)
    expect(wide.maxZ - wide.minZ).toBeLessThan(narrow.maxZ - narrow.minZ)
    // A line break in the name is kept.
    const two = diagram()
    two.shape('base', 'art', { artSvg: artwork(), label: 'Short-term\nmemory', at: [0, 0] })
    const lines = captionRect(two.build().nodes.n_art)!
    expect(lines.maxZ - lines.minZ).toBeCloseTo(2 * fontSize * 1.2)
  })

  it('has none for a shape lettered on its face, for artwork that says so, or for a shape without a name', () => {
    const d = diagram()
    d.shape('base', 'box', { label: 'Box', at: [0, 0] })
    d.shape('base', 'face', { artSvg: artwork('face'), label: 'On the face', at: [300, 0] })
    d.shape('base', 'nameless', { artSvg: artwork(), label: '', at: [600, 0] })
    const { nodes } = d.build()
    expect(captionRect(nodes.n_box)).toBeNull()
    expect(captionRect(nodes.n_face)).toBeNull()
    expect(captionRect(nodes.n_nameless)).toBeNull()
    expect(occupiedRect(nodes.n_face)).toEqual({ minX: 250, maxX: 350, minZ: -40, maxZ: 40 })
  })

  it('counts a caption as part of its shape when looking for overlaps', () => {
    const d = diagram()
    d.shape('base', 'art', { artSvg: artwork(), label: 'Robot', at: [0, 0] })
    d.shape('base', 'under', { at: [0, 100] })
    d.shape('base', 'clear', { at: [0, 300] })
    expect(overlappingShapes(d.build())).toEqual([{ a: 'n_art', b: 'n_under' }])
  })
})

describe('captionCrossings', () => {
  function captioned() {
    const d = diagram()
    d.shape('base', 'top', { artSvg: artwork(), label: 'Top', at: [0, 0] })
    d.shape('base', 'below', { artSvg: artwork(), label: 'Below', at: [0, 300] })
    d.shape('base', 'beside', { artSvg: artwork(), label: 'Beside', at: [300, 0] })
    return d
  }

  it('reports a connector that leaves a captioned shape by its south side, through its own name', () => {
    const d = captioned()
    d.link('top', 'below', { from: 's', to: 'n' })
    const doc = d.build()
    expect(captionCrossings(doc)).toEqual([{ edge: 'e_top_to_below', caption: 'n_top' }])
    // The check for shapes in the way has nothing to say: the caption belongs to a shape the connector joins.
    expect(obstructedConnectors(doc)).toEqual([])
  })

  it('reports a connector that arrives from the south, and one that runs under a neighbour', () => {
    const d = captioned()
    d.link('below', 'top', { from: 'n', to: 's' })
    d.link('top', 'beside', {
      from: 'w',
      to: 'e',
      via: [
        [-100, 0],
        [-100, 55],
        [400, 55],
        [400, 0],
      ],
    })
    expect(captionCrossings(d.build())).toEqual([
      { edge: 'e_below_to_top', caption: 'n_top' },
      { edge: 'e_top_to_beside', caption: 'n_top' },
      { edge: 'e_top_to_beside', caption: 'n_beside' },
    ])
  })

  it('accepts connectors that keep to the sides and come in from the north', () => {
    const d = captioned()
    d.link('top', 'beside', { from: 'e', to: 'w' })
    d.link('top', 'below', {
      from: 'w',
      to: 'n',
      via: [
        [-120, 0],
        [-120, 200],
        [0, 200],
      ],
    })
    const doc = d.build()
    expect(captionCrossings(doc)).toEqual([])
    // Whatever route it is given: here one that cuts straight down through the name.
    expect(captionCrossings(doc, () => [{ x: 0, z: 40 }, { x: 0, z: 260 }]).map((c) => c.caption)).toEqual(['n_top', 'n_top'])
  })

  it('has nothing to report in a diagram without captions', () => {
    const d = diagram()
    d.shape('base', 'a', { at: [0, 0] })
    d.shape('base', 'b', { at: [0, 300] })
    d.link('a', 'b', { from: 's', to: 'n' })
    expect(captionCrossings(d.build())).toEqual([])
  })
})

describe('planned routes', () => {
  it('runs from the source side through the bend points to the target side', () => {
    const d = diagram()
    d.shape('base', 'a', { at: [0, 0] })
    d.shape('base', 'b', { at: [300, 200] })
    d.link('a', 'b', { from: 'e', to: 'n', via: [[300, 0]] })
    const doc = d.build()
    expect(plannedRoute(doc, doc.edges.e_a_to_b)).toEqual([
      { x: 80, z: 0 },
      { x: 300, z: 0 },
      { x: 300, z: 160 },
    ])
    expect(slantedConnectors(doc)).toEqual([])
  })

  it('is unknown when a side is left to the router', () => {
    const d = diagram()
    d.shape('base', 'a', { at: [0, 0] })
    d.shape('base', 'b', { at: [300, 0] })
    d.link('a', 'b', { from: 'e' })
    const doc = d.build()
    expect(plannedRoute(doc, doc.edges.e_a_to_b)).toBeNull()
  })

  it('reports an orthogonal connector that is missing a bend', () => {
    const d = diagram()
    d.shape('base', 'a', { at: [0, 0] })
    d.shape('base', 'b', { at: [300, 200] })
    d.link('a', 'b', { from: 'e', to: 'n' })
    d.link('a', 'b', { key: 'curved', from: 'e', to: 'n', routing: 'curved' })
    expect(slantedConnectors(d.build())).toEqual(['e_a_to_b'])
  })

  it('finds the one corner of a connector whose end was put along its side, which carries no bend point', () => {
    const d = diagram()
    d.shape('base', 'a', { at: [0, 0] })
    d.shape('base', 'b', { at: [300, 200] })
    // Out of the east side, and down onto the north side half way from its middle to its east end.
    d.link('a', 'b', { from: 'e', to: 'n', toOffset: 0.5 })
    // Up out of the north side west of its middle, and west into the east side of the shape above.
    d.link('b', 'a', { key: 'up', from: 'n', fromOffset: -0.5, to: 'e' })
    const doc = d.build()
    expect(plannedRoute(doc, doc.edges.e_a_to_b)).toEqual([
      { x: 80, z: 0 },
      { x: 340, z: 0 },
      { x: 340, z: 160 },
    ])
    // The corner is under the end, where the line out of one side meets the line into the other.
    expect(plannedRoute(doc, doc.edges.e_up)).toEqual([
      { x: 260, z: 160 },
      { x: 260, z: 0 },
      { x: 80, z: 0 },
    ])
    expect(slantedConnectors(doc)).toEqual([])
  })

  it('finds the corner between an end put along its side and the bend point next to it, where the router turns', () => {
    const d = diagram()
    d.shape('base', 'a', { at: [0, 0] })
    d.shape('base', 'b', { at: [400, -300] })
    // Up out of the north side west of its middle, round by the west and over the top, and down onto the north
    // side of the other shape east of its middle. Neither end is in line with the bend point next to it.
    d.link('a', 'b', {
      from: 'n',
      fromOffset: -0.5,
      to: 'n',
      toOffset: 0.5,
      via: [
        [-200, -120],
        [-200, -420],
        [300, -420],
      ],
    })
    const doc = d.build()
    const planned = plannedRoute(doc, doc.edges.e_a_to_b) ?? []
    expect(planned).toEqual([
      { x: -40, z: -40 },
      // Straight out of the side until level with the first bend point.
      { x: -40, z: -120 },
      { x: -200, z: -120 },
      { x: -200, z: -420 },
      { x: 300, z: -420 },
      // Along from the last bend point until over the end, then straight into the side.
      { x: 440, z: -420 },
      { x: 440, z: -340 },
    ])
    expect(slantedConnectors(doc)).toEqual([])
    // It is the route the router draws: every corner of each lies on the other (an end the router places stands
    // a unit or so from where the footprint's bounds put it).
    const drawn = getRoutes(doc).get('e_a_to_b')?.points ?? []
    // (The router leaves out a bend point that turns nothing: the last one here is on the way to the corner.)
    expect(drawn.length).toBeGreaterThanOrEqual(planned.length - 1)
    const off = (p: { x: number; z: number }, route: ReadonlyArray<{ x: number; z: number }>) => {
      let nearest = Infinity
      for (let i = 1; i < route.length; i++) {
        const [a, b] = [route[i - 1], route[i]]
        const [dx, dz] = [b.x - a.x, b.z - a.z]
        const along = dx === 0 && dz === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz)))
        nearest = Math.min(nearest, Math.hypot(p.x - (a.x + along * dx), p.z - (a.z + along * dz)))
      }
      return nearest
    }
    for (const corner of planned) expect(off(corner, drawn), `planned ${corner.x}, ${corner.z}`).toBeLessThan(3)
    for (const corner of drawn) expect(off(corner, planned), `drawn ${corner.x}, ${corner.z}`).toBeLessThan(3)
  })

  it('finds no such corner for a bend point that is not out in front of the side, nor for a connector that is not orthogonal', () => {
    const d = diagram()
    d.shape('base', 'a', { at: [0, 0] })
    d.shape('base', 'b', { at: [400, -300] })
    // The first bend point is south of the north side the connector leaves by: the router has to go round.
    d.link('a', 'b', { from: 'n', fromOffset: -0.5, to: 'w', via: [[-200, 100], [-200, -300]] })
    // A curved connector goes through its bend points as it likes: it turns no corner.
    d.link('a', 'b', { key: 'curved', routing: 'curved', from: 'n', fromOffset: -0.5, to: 'w', via: [[-200, -120], [-200, -300]] })
    // Without an offset the missing bend is still a mistake in the sample.
    d.link('a', 'b', { key: 'middle', from: 'n', to: 'w', via: [[-200, -120], [-200, -300]] })
    const doc = d.build()
    expect(plannedRoute(doc, doc.edges.e_a_to_b)).toHaveLength(4)
    expect(plannedRoute(doc, doc.edges.e_curved)).toHaveLength(4)
    expect(plannedRoute(doc, doc.edges.e_middle)).toHaveLength(4)
    expect(slantedConnectors(doc)).toEqual(['e_a_to_b', 'e_middle'])
  })

  it('still reports one that cannot get there by turning a single corner', () => {
    const d = diagram()
    d.shape('base', 'a', { at: [0, 0] })
    d.shape('base', 'b', { at: [300, 200] })
    // Out of the west side, away from the shape it is going to: the router has to go round, and the data does not say how.
    d.link('a', 'b', { from: 'w', to: 'n', toOffset: 0.5 })
    // Two sides that face the same way have no corner between them.
    d.link('a', 'b', { key: 'level', from: 'e', fromOffset: 0.5, to: 'e' })
    expect(slantedConnectors(d.build())).toEqual(['e_a_to_b', 'e_level'])
  })
})

describe('obstructedConnectors', () => {
  it('reports a connector that runs through another shape', () => {
    const d = diagram()
    d.shape('base', 'a', { at: [0, 0] })
    d.shape('base', 'blocker', { at: [300, 0] })
    d.shape('base', 'b', { at: [600, 0] })
    d.link('a', 'b', { from: 'e', to: 'w' })
    expect(obstructedConnectors(d.build())).toEqual([{ edge: 'e_a_to_b', through: 'n_blocker' }])
  })

  it('reports a connector that runs through a shape on another layer', () => {
    const d = diagram(['low', 'high'])
    d.shape('low', 'a', { at: [0, 0] })
    d.shape('high', 'blocker', { at: [300, 0] })
    d.shape('low', 'b', { at: [600, 0] })
    d.link('a', 'b', { from: 'e', to: 'w' })
    expect(obstructedConnectors(d.build())).toEqual([{ edge: 'e_a_to_b', through: 'n_blocker' }])
  })

  it('accepts a connector that goes around, or that only brushes past', () => {
    const d = diagram()
    d.shape('base', 'a', { at: [0, 0] })
    d.shape('base', 'blocker', { at: [300, 0] })
    d.shape('base', 'b', { at: [600, 0] })
    d.link('a', 'b', {
      from: 'n',
      to: 'n',
      via: [
        [0, -40],
        [600, -40],
      ],
    })
    expect(obstructedConnectors(d.build())).toEqual([])
  })

  it('lets a connector cross a zone border', () => {
    const d = diagram()
    d.shape('base', 'a', { at: [0, 0] })
    d.shape('base', 'zone', { kind: 'zone', at: [600, 0], size: { width: 400, depth: 300 } })
    d.shape('base', 'b', { at: [700, 0] })
    d.link('a', 'b', { from: 'e', to: 'w' })
    expect(obstructedConnectors(d.build())).toEqual([])
  })

  it('lets a connector cross a boundary that is drawn as a line', () => {
    const d = diagram()
    d.shape('base', 'a', { at: [0, 0] })
    d.shape('base', 'line', { concept: 'threat-trust-line', at: [300, 0] })
    d.shape('base', 'b', { at: [600, 0] })
    d.link('a', 'b', { from: 'e', to: 'w' })
    expect(obstructedConnectors(d.build())).toEqual([])
  })

  it('checks whatever route it is given, such as the one the router drew', () => {
    const d = diagram()
    d.shape('base', 'a', { at: [0, 0] })
    d.shape('base', 'blocker', { at: [300, 0] })
    d.shape('base', 'b', { at: [600, 0] })
    d.link('a', 'b', { from: 'n', to: 'n' })
    const doc = d.build()
    const overTheTop = () => [
      { x: 0, z: -40 },
      { x: 0, z: -80 },
      { x: 600, z: -80 },
      { x: 600, z: -40 },
    ]
    const straightThrough = () => [
      { x: 80, z: 0 },
      { x: 520, z: 0 },
    ]
    expect(obstructedConnectors(doc, overTheTop)).toEqual([])
    expect(obstructedConnectors(doc, straightThrough)).toEqual([{ edge: 'e_a_to_b', through: 'n_blocker' }])
    // A connector with no route has nothing to check.
    expect(obstructedConnectors(doc, () => null)).toEqual([])
  })
})

describe('missedBends', () => {
  function bent() {
    const d = diagram()
    d.shape('base', 'a', { at: [0, 0] })
    d.shape('base', 'b', { at: [400, 300] })
    d.link('a', 'b', { from: 'e', to: 'n', via: [[400, 0]] })
    return d.build()
  }

  it('accepts a route that turns at the bend point, or runs straight through it', () => {
    const doc = bent()
    const turning = () => [
      { x: 80, z: 0 },
      { x: 400, z: 0 },
      { x: 400, z: 260 },
    ]
    const passing = () => [
      { x: 80, z: 0 },
      { x: 600, z: 0 },
    ]
    expect(missedBends(doc, turning)).toEqual([])
    expect(missedBends(doc, passing)).toEqual([])
  })

  it('reports a route that goes another way, and by how much', () => {
    const doc = bent()
    const elsewhere = () => [
      { x: 80, z: 0 },
      { x: 240, z: 0 },
      { x: 240, z: 300 },
      { x: 320, z: 300 },
    ]
    expect(missedBends(doc, elsewhere)).toEqual([{ edge: 'e_a_to_b', bend: { x: 400, z: 0 }, by: 160 }])
  })

  it('has nothing to say about connectors without bend points or without a route', () => {
    const d = diagram()
    d.shape('base', 'a', { at: [0, 0] })
    d.shape('base', 'b', { at: [400, 0] })
    d.link('a', 'b', { from: 'e', to: 'w' })
    expect(missedBends(d.build(), () => [{ x: 0, z: 500 }, { x: 9, z: 500 }])).toEqual([])
    expect(missedBends(bent(), () => undefined)).toEqual([])
  })
})

describe('flowShape', () => {
  function pipeline() {
    const d = diagram()
    d.shape('base', 'in', { at: [0, 0] })
    d.shape('base', 'choose', { at: [200, 0] })
    d.shape('base', 'left', { at: [400, -100] })
    d.shape('base', 'right', { at: [400, 100] })
    d.shape('base', 'bystander', { at: [800, 0] })
    d.link('in', 'choose')
    d.link('choose', 'left', { flow: { weight: 3 } })
    d.link('choose', 'right', { flow: { weight: 1 } })
    return d
  }

  it('finds sources and sinks from the connectors when roles are automatic', () => {
    const doc = pipeline().build()
    const flow = flowShape(doc)
    expect(flow.sources.map((n) => n.id)).toEqual(['n_in'])
    expect(flow.sinks.map((n) => n.id)).toEqual(['n_left', 'n_right'])
    expect([...flow.reachable].sort()).toEqual(['n_choose', 'n_in', 'n_left', 'n_right'])
  })

  it('leaves a shape with no flow connector out of the flow', () => {
    const flow = flowShape(pipeline().build())
    expect(flow.sources.some((n) => n.id === 'n_bystander')).toBe(false)
    expect(flow.sinks.some((n) => n.id === 'n_bystander')).toBe(false)
    expect(flow.reachable.has('n_bystander')).toBe(false)
  })

  it('ignores connectors with the flow switched off', () => {
    const d = pipeline()
    d.link('bystander', 'in', { flow: { enabled: false } })
    const flow = flowShape(d.build())
    expect(flow.sources.map((n) => n.id)).toEqual(['n_in'])
  })

  it('honours explicit roles', () => {
    const d = diagram()
    d.shape('base', 'a', { at: [0, 0], sim: { role: 'sink' } })
    d.shape('base', 'b', { at: [200, 0], sim: { role: 'source' } })
    d.shape('base', 'c', { at: [400, 0] })
    d.link('a', 'b')
    d.link('b', 'c')
    const flow = flowShape(d.build())
    expect(flow.sources.map((n) => n.id)).toEqual(['n_b'])
    expect(flow.sinks.map((n) => n.id)).toEqual(['n_a', 'n_c'])
    expect(flow.reachable.has('n_a')).toBe(false)
  })

  it('works out the share of each branch from the weights', () => {
    const doc = pipeline().build()
    expect(routingShare(doc, 'n_choose', 'e_choose_to_left')).toBeCloseTo(0.75)
    expect(routingShare(doc, 'n_choose', 'e_choose_to_right')).toBeCloseTo(0.25)
    expect(routingShare(doc, 'n_choose', 'e_in_to_choose')).toBe(0)
  })
})

describe('diagrams inside shapes', () => {
  /** A root with two shapes, both exploding into "inside", whose own shape explodes into "deeper". */
  function nested() {
    const d = diagram()
    d.shape('base', 'a', { at: [0, 0] })
    d.shape('base', 'b', { at: [200, 0] })
    const inside = d.diagram('inside', 'Inside')
    inside.layer('base', { name: 'base', color: '#5b8cff' })
    inside.shape('base', 'x', { at: [0, 0] })
    inside.shape('base', 'y', { at: [100, -60] })
    const deeper = d.diagram('deeper', 'Deeper')
    deeper.layer('base', { name: 'base', color: '#5b8cff' })
    deeper.shape('base', 'z', { at: [0, 0] })
    d.explode(['a', 'b'], 'inside')
    inside.explode('x', 'deeper')
    return d.build()
  }

  it('hands out the root and every sub-diagram as documents of their own', () => {
    const doc = nested()
    const all = everyDiagram(doc)
    expect(all.map((d) => [d.diagramId, d.name])).toEqual([
      [null, 'Check'],
      ['g_inside', 'Inside'],
      ['g_deeper', 'Deeper'],
    ])
    expect(all[0].doc).toBe(doc)
    expect(Object.keys(all[1].doc.nodes)).toEqual(['n_inside_x', 'n_inside_y'])
    expect(all[1].doc.settings).toEqual(doc.settings)
    // So the other checks see inside a shape: these two overlap, one level down.
    expect(overlappingShapes(all[0].doc)).toEqual([])
    expect(overlappingShapes(all[1].doc)).toEqual([{ a: 'n_inside_x', b: 'n_inside_y' }])
  })

  it('sees the same diagrams while one of them is open', () => {
    const doc = nested()
    const sub = doc.diagrams!.g_inside
    const open = {
      ...doc,
      layers: sub.layers,
      groundLayerId: sub.groundLayerId,
      nodes: sub.nodes,
      edges: sub.edges,
      views: sub.views,
      openDiagramId: sub.id,
      trail: [
        { diagramId: null, viaNodeId: 'n_a', layers: doc.layers, groundLayerId: doc.groundLayerId, nodes: doc.nodes, edges: doc.edges, views: doc.views },
      ],
    }
    expect(everyDiagram(open).map((d) => d.diagramId)).toEqual([null, 'g_inside', 'g_deeper'])
    expect(Object.keys(everyDiagram(open)[0].doc.nodes)).toEqual(['n_a', 'n_b'])
    expect(explodingProblems(open)).toEqual([])
  })

  it('finds nothing wrong with shapes that share a diagram, or with diagrams inside diagrams', () => {
    expect(explodingProblems(nested())).toEqual([])
    const plain = diagram()
    plain.shape('base', 'a', { at: [0, 0] })
    expect(explodingProblems(plain.build())).toEqual([])
  })

  it('reports a shape that explodes into a diagram that is not there', () => {
    const doc = nested()
    doc.nodes.n_b.explodesTo = 'g_gone'
    expect(explodingProblems(doc)).toEqual(['"n_b" explodes into "g_gone", which does not exist'])
  })

  it('reports a diagram that no shape leads to', () => {
    const doc = nested()
    delete doc.nodes.n_a.explodesTo
    delete doc.nodes.n_b.explodesTo
    expect(explodingProblems(doc)).toEqual(['no shape leads to the diagram "g_inside"', 'no shape leads to the diagram "g_deeper"'])
  })

  it('reports a shape that explodes into its own diagram, and diagrams that lead back to themselves', () => {
    const own = nested()
    own.diagrams!.g_inside.nodes.n_inside_y.explodesTo = 'g_inside'
    expect(explodingProblems(own)).toEqual(['"n_inside_y" explodes into the diagram it is in, "g_inside"'])

    const circle = nested()
    circle.diagrams!.g_deeper.nodes.n_deeper_z.explodesTo = 'g_inside'
    expect(explodingProblems(circle)).toEqual([
      'the diagram "g_inside" leads back to itself',
      'the diagram "g_deeper" leads back to itself',
    ])
  })

  it('reports a diagram filed under the wrong id, without a name or without a ground layer', () => {
    const doc = nested()
    doc.diagrams!.g_deeper.id = 'g_other'
    doc.diagrams!.g_deeper.name = ' '
    doc.diagrams!.g_deeper.groundLayerId = 'l_missing'
    expect(explodingProblems(doc)).toEqual([
      'the diagram filed under "g_deeper" calls itself "g_other"',
      'the diagram "g_deeper" has no name',
      'the diagram "g_deeper" has no layer on the ground',
    ])
  })

  it('reports an id that two diagrams both use', () => {
    const doc = nested()
    const sub = doc.diagrams!.g_inside
    sub.nodes.n_a = { ...sub.nodes.n_inside_y, id: 'n_a' }
    expect(explodingProblems(doc)).toEqual(['the id "n_a" is used twice (in the root diagram and in "g_inside")'])
  })
})
