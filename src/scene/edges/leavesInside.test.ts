import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { readFactory } from '../../factory/engine/graph'
import { measurePath } from '../../geometry/path'
import type { MeasuredPath } from '../../geometry/path'
import { getRoutes, routeToPoint } from '../../geometry/routing'
import { shownStretch, strengthAt } from '../../geometry/shownStretch'
import { createDocument, createEdge, createNode } from '../../model/defaults'
import { trailOf } from '../../model/diagrams'
import { edgeAttachY } from '../../model/geometry'
import { layerElevation } from '../../model/layers'
import type { ArchDocument, EdgeItem, NodeItem, Vec3 } from '../../model/types'
import { loadSample } from '../../samples'
import { useDoc } from '../../store/docStore'
import { nameOf } from '../../ui/inside/ends'
import { setEndInside } from '../../ui/inside/setEndInside'
import { attachmentPoint } from '../handles/attach'
import { rimArrows } from '../inside/rimLayout'
import type { RimArrow } from '../inside/rimLayout'
import { layoutEdge } from './layout'
import { endAtShape, leavesFading, leavingId, leavingLines, leavingReach, SAID_CLEAR, SAID_LEAST, SAID_REACH } from './leavesInside'
import type { LeavingLine } from './leavesInside'

/**
 * A connector of the diagram above that comes through the opened shape is drawn inside it from its shape toward
 * its rim arrow, fading as a connector into a layer that is not shown fades (./leavesInside.ts). First what that
 * stands on, as main has it: the rule's own numbers for a level path, the rim of the example, and that a line
 * routed to a point in the air lies level.
 */

const s = () => useDoc.getState()
/** The sides of a shape at which a connector of the open diagram ends or begins, as the router draws them. */
function busySides(doc: ArchDocument, node: NodeItem): Set<string> {
  const busy = new Set<string>()
  for (const route of getRoutes(doc).values()) {
    const edge = doc.edges[route.id]
    if (edge?.source.nodeId === node.id) busy.add(route.sourceSide)
    if (edge?.target.nodeId === node.id) busy.add(route.targetSide)
  }
  return busy
}
const shape = (nodes: Record<string, NodeItem>, label: string): NodeItem => Object.values(nodes).find((node) => nameOf(node) === label)!

/** The example "AI software factory" (changed by `first` before anything is opened) with the diagram inside `name` open, and its rim as AI factory draws it. */
function inside(name: string, first?: (root: ArchDocument) => void): { doc: ArchDocument; arrows: RimArrow[] } {
  s().setDocument(loadSample('ai-software-factory')!)
  first?.(s().doc)
  s().enterDiagram(shape(s().doc.nodes, name).id)
  const doc = s().doc
  return { doc, arrows: rimArrows(doc, { factory: true, graph: readFactory(doc) }) }
}

/** A level path of a length, straight along x. */
function level(length: number): MeasuredPath {
  return measurePath([
    { x: 0, y: 12, z: 0 },
    { x: length, y: 12, z: 0 },
  ])
}

const VIEW = { flat: false, spread: 240, sheet: 0 }

describe('what the lines that leave a diagram inside stand on', () => {
  it('the rule for a level path: nothing under 24, gone half way, never further than 240, full for a sixth and for 28 at the most', () => {
    const round = (n: number) => Math.round(n * 100) / 100
    const of = (length: number) => {
      const stretch = shownStretch(level(length), 'source', VIEW)
      return stretch && { full: round(stretch.full), foot: round(stretch.foot), gone: round(stretch.gone), mark: round(stretch.mark) }
    }
    expect(of(23)).toBeNull()
    expect(of(50)).toEqual({ full: 8.33, foot: 25, gone: 25, mark: 25 })
    expect(of(130)).toEqual({ full: 21.67, foot: 65, gone: 65, mark: 65 })
    expect(of(200)).toEqual({ full: 28, foot: 100, gone: 100, mark: 100 })
    expect(of(600)).toEqual({ full: 28, foot: 240, gone: 240, mark: 240 })
    // Seen from above the same: a level path never asks how it is seen.
    expect(shownStretch(level(200), 'target', { ...VIEW, flat: true })).toEqual(shownStretch(level(200), 'target', VIEW))
  })

  /** Each arrow as the rim has it: its key, its plate's words, the shape a person said, the shape the app chooses, its way, where its line ends. */
  const facts = ({ doc, arrows }: { doc: ArchDocument; arrows: RimArrow[] }) =>
    arrows.map((arrow) => [arrow.key, arrow.words, arrow.said, arrow.chosen === null ? null : nameOf(doc.nodes[arrow.chosen]), arrow.points, arrow.tie])

  it('the rim of "CI pipeline": three ways, each with a shape the app chooses', () => {
    expect(facts(inside('CI pipeline'))).toEqual([
      ['e_source_control_to_ci_pipeline.target', 'from Source control', null, 'PR event', 'in', { x: -649, z: -4.5 }],
      ['e_ci_pipeline_to_coding_agent.source', 'to Coding agent · failed', null, 'Failed build', 'out', { x: 551, z: -245 }],
      ['e_ci_pipeline_to_unit_tests.source', 'to Unit tests', null, 'Ready for review', 'out', { x: 664, z: -4.5 }],
    ])
  })

  it('the rim of "Coding agent": seven ways, four in at "Trigger" and three out of "Artifact", each chosen by the app', () => {
    expect(facts(inside('Coding agent'))).toEqual([
      ['e_ci_pipeline_to_coding_agent.target', 'from CI pipeline · failed', null, 'Trigger', 'in', { x: -889, z: -295 }],
      ['e_unit_tests_to_coding_agent.target', 'from Unit tests · failed', null, 'Trigger', 'in', { x: -889, z: -295 }],
      ['e_evals_to_coding_agent.target', 'from Evals · failed', null, 'Trigger', 'in', { x: -889, z: -295 }],
      ['e_planning_to_coding_agent.target', 'from Planning', null, 'Trigger', 'in', { x: -791, z: -385 }],
      ['e_coding_agent_to_developer.source', 'to Developer · gave up', null, 'Artifact', 'out', { x: 888, z: -185 }],
      ['e_coding_agent_to_rag_db.source', 'to RAG DB', null, 'Artifact', 'out', { x: 888, z: -185 }],
      ['e_coding_agent_to_pull_request.source', 'to Pull request', null, 'Artifact', 'out', { x: 888, z: -185 }],
    ])
  })

  it('a line routed from a low shape to a point in the air lies level, and fades evenly all the way', () => {
    const doc = createDocument('a low shape')
    const layerId = doc.layers[0].id
    doc.nodes.low = createNode({ id: 'low', x: 0, z: 0, layerId, size: { width: 100, height: 10, depth: 80 } })
    const low = doc.nodes.low
    expect(low.size.height).toBeLessThan(24)
    const edge = createEdge({ id: 'in the air', source: 'low', target: 'low' })
    const route = routeToPoint(doc, edge, 'target', { x: 100, y: edgeAttachY(doc, low), z: 0 })!
    expect(route.length).toBeCloseTo(50, 6)
    const { path, ramp } = layoutEdge(route, edge.style, { sheets: [0], label: null, half: { shown: 'source', flat: false, spread: doc.settings.layerSpacing, sheet: 0 } })
    const heights = path.samples.map((point) => point.y)
    expect(Math.max(...heights) - Math.min(...heights)).toBeLessThanOrEqual(1)
    // The even fall: nothing of a foot, the line gone where its fall ends.
    expect(ramp).toMatchObject({ atFoot: 0 })
    expect(ramp!.foot).toBe(ramp!.gone)
  })
})

const named = (arrows: readonly RimArrow[], words: string): RimArrow => arrows.find((arrow) => arrow.words === words)!
/** An arrow as it is where its way stands at no shape of the inside. */
const atNoShape = (arrow: RimArrow): RimArrow => ({ ...arrow, said: null, chosen: null, tie: null })
/** The connector of the diagram above that an arrow stands for. */
const aboveOf = (doc: ArchDocument, arrow: RimArrow): EdgeItem => trailOf(doc).at(-1)!.edges[arrow.edgeId]
/** The connector of the top diagram from one shape to another, by their names. */
function connector(doc: ArchDocument, from: string, to: string): EdgeItem {
  const a = shape(doc.nodes, from).id
  const b = shape(doc.nodes, to).id
  return Object.values(doc.edges).find((edge) => edge.source.nodeId === a && edge.target.nodeId === b)!
}
/** The half view the stage hands a line: 3D, the document's spread, its shape's sheet. */
const halfOf = (doc: ArchDocument, line: LeavingLine) => ({ shown: line.shown, flat: false, spread: doc.settings.layerSpacing, sheet: layerElevation(doc, line.layerId) })
const laidOut = (doc: ArchDocument, line: LeavingLine) =>
  layoutEdge(line.route, line.edge.style, { sheets: doc.layers.filter((layer) => layer.visible).map((layer) => layerElevation(doc, layer.id)), label: null, half: halfOf(doc, line) })
/** The end of a line's route at its shape, and the one in the air. */
const atShape = endAtShape
const inTheAir = (line: LeavingLine): Vec3 => (line.shown === 'source' ? line.route.samples.at(-1)! : line.route.samples[0])
/** The diagram inside "CI pipeline" with "Lint" said for the way in from Source control. */
const withLintSaid = () => inside('CI pipeline', (root) => setEndInside(connector(root, 'Source control', 'CI pipeline').id, 'target', shape(root.diagrams!.g_inside_ci.nodes, 'Lint').id))

describe('the lines that leave a diagram inside', () => {
  it('a way in whose shape the app chooses: one line from that shape, the connector above in its look, its target shown', () => {
    const { doc, arrows } = inside('CI pipeline')
    const arrow = named(arrows, 'from Source control')
    const lines = leavingLines(doc, [arrow])
    expect(lines).toHaveLength(1)
    const pr = shape(doc.nodes, 'PR event')
    const above = aboveOf(doc, arrow)
    expect(lines[0]).toMatchObject({ key: arrow.key, shown: 'target', layerId: pr.layerId })
    expect(lines[0].edge).toMatchObject({ routing: above.routing, style: above.style, label: '' })
    expect([lines[0].edge.source.nodeId, lines[0].edge.target.nodeId]).toEqual([pr.id, pr.id])
  })

  it('a hand-off that leaves: from the shape at which its work ends, its source shown', () => {
    const { doc, arrows } = inside('CI pipeline')
    const arrow = named(arrows, 'to Coding agent · failed')
    const [line] = leavingLines(doc, [arrow])
    const failed = shape(doc.nodes, 'Failed build')
    expect(line).toMatchObject({ key: arrow.key, shown: 'source', layerId: failed.layerId })
    expect([line.edge.source.nodeId, line.edge.target.nodeId]).toEqual([failed.id, failed.id])
  })

  it('a shape a person said: the line leaves that shape, not the one the app would choose', () => {
    const { doc, arrows } = withLintSaid()
    const arrow = named(arrows, 'from Source control')
    const lint = shape(doc.nodes, 'Lint')
    expect(arrow.said).toBe(lint.id)
    const [line] = leavingLines(doc, [arrow])
    expect([line.edge.source.nodeId, line.edge.target.nodeId]).toEqual([lint.id, lint.id])
  })

  it('an end a person put on its shape’s outline: the line leaves the shape there, on that side at that place', () => {
    const { doc, arrows } = inside('CI pipeline', (root) => setEndInside(connector(root, 'Source control', 'CI pipeline').id, 'target', shape(root.diagrams!.g_inside_ci.nodes, 'Lint').id, 'open', { side: 'n', offset: -0.4 }))
    const arrow = named(arrows, 'from Source control')
    const lint = shape(doc.nodes, 'Lint')
    const [line] = leavingLines(doc, [arrow])
    expect(line.edge.target).toEqual({ nodeId: lint.id, side: 'n', offset: -0.4 })
    const at = attachmentPoint(lint, 'n', -0.4)
    expect(atShape(line).x).toBeCloseTo(at.x, 3)
    expect(atShape(line).z).toBeCloseTo(at.z, 3)
    // A way whose shape the app chooses has no place of a person's: it leaves by the side that faces its arrow.
    const chosen = named(arrows, 'to Coding agent · failed')
    expect(leavingLines(doc, [chosen])[0].edge.source.side).toBe(chosen.side)
  })

  it('an end in the hand: its line stands where it would be let go, at the shape under the pointer and the place there; over nothing it has none', () => {
    const { doc, arrows } = withLintSaid()
    const arrow = named(arrows, 'from Source control')
    const unit = shape(doc.nodes, 'Unit tests')
    const others = leavingLines(doc, arrows).filter((line) => line.key !== arrow.key)

    const over = leavingLines(doc, arrows, { key: arrow.key, overId: unit.id, at: { side: 'e', offset: 0.5 } })
    const carried = over.find((line) => line.key === arrow.key)!
    expect(carried.edge.target).toEqual({ nodeId: unit.id, side: 'e', offset: 0.5 })
    const at = attachmentPoint(unit, 'e', 0.5)
    expect([atShape(carried).x, atShape(carried).z].map(Math.round)).toEqual([at.x, at.z].map(Math.round))
    // Over the middle of a shape the app chooses the place: the middle of a side where no connector of the diagram ends or begins.
    const middle = leavingLines(doc, arrows, { key: arrow.key, overId: unit.id, at: null }).find((line) => line.key === arrow.key)!
    expect(middle.edge.target.nodeId).toBe(unit.id)
    expect(busySides(doc, unit).has(middle.edge.target.side)).toBe(false)
    // Over nothing that takes it: no line of its own, and every other line as it was.
    const nowhere = leavingLines(doc, arrows, { key: arrow.key, overId: null, at: null })
    expect(nowhere.some((line) => line.key === arrow.key)).toBe(false)
    expect(nowhere.map((line) => line.key)).toEqual(others.map((line) => line.key))
    expect(over.filter((line) => line.key !== arrow.key).map((line) => line.route.samples)).toEqual(others.map((line) => line.route.samples))
  })

  it('a shape a person said, its end put nowhere: the arrow stands on the first side where no connector of the diagram ends or begins, beginning with the one that faces its place at the rim', () => {
    const { doc, arrows } = withLintSaid()
    const arrow = named(arrows, 'from Source control')
    const lint = shape(doc.nodes, 'Lint')
    const busy = busySides(doc, lint)
    // "Lint" is fed from the side on which the arrow's place at the rim lies.
    expect([arrow.side, busy.has(arrow.side)]).toEqual(['w', true])
    const [line] = leavingLines(doc, [arrow])
    expect(line.edge.target).toEqual({ nodeId: lint.id, side: (['n', 's', 'e'] as const).find((side) => !busy.has(side)), offset: 0 })
    // A shape nothing is drawn to from the rim's side keeps that side.
    const free = Object.values(doc.nodes).find((node) => node.kind !== 'zone' && !busySides(doc, node).has('w'))!
    expect(leavingLines(doc, arrows, { key: arrow.key, overId: free.id, at: null }).find((one) => one.key === arrow.key)!.edge.target.side).toBe('w')
  })

  it('a shape a person said: the line runs straight out of its side, is drawn half way and gone there: where its name stands', () => {
    const { doc, arrows } = inside('CI pipeline', (root) => setEndInside(connector(root, 'Source control', 'CI pipeline').id, 'target', shape(root.diagrams!.g_inside_ci.nodes, 'Lint').id, 'open', { side: 'n', offset: 0.5 }))
    const arrow = named(arrows, 'from Source control')
    const [line] = leavingLines(doc, [arrow])
    const at = attachmentPoint(shape(doc.nodes, 'Lint'), 'n', 0.5)
    const far = inTheAir(line)
    expect([far.x, far.z].map(Math.round)).toEqual([at.x, at.z - SAID_REACH].map(Math.round))
    const tail = leavingReach(doc, line, true).at(-1)!
    expect([tail.x, tail.z].map(Math.round)).toEqual([at.x, at.z - SAID_REACH / 2].map(Math.round))
    // A way whose shape the app chooses still runs toward its place at the rim.
    const chosen = named(arrows, 'to Unit tests')
    const out = inTheAir(leavingLines(doc, [chosen])[0])
    expect([out.x, out.z]).toEqual([chosen.outer.x, chosen.outer.z])
  })

  describe('a shape a person said, on a side that faces a neighbour', () => {
    /** "Lint" with the way in put on its top, east of the middle, and a copy of it standing `gap` units north of that side, `east` units to the east of the arrow. */
    function facing(gap: number, east = 0, kind: NodeItem['kind'] | null = null): { tail: Vec3; far: Vec3; at: { x: number; z: number } } {
      const { doc: opened } = inside('CI pipeline', (root) => setEndInside(connector(root, 'Source control', 'CI pipeline').id, 'target', shape(root.diagrams!.g_inside_ci.nodes, 'Lint').id, 'open', { side: 'n', offset: 0.5 }))
      const lint = shape(opened.nodes, 'Lint')
      const at = attachmentPoint(lint, 'n', 0.5)
      s().apply((draft) => {
        draft.nodes.near = { ...draft.nodes[lint.id], id: 'near', label: 'Near', ...(kind ? { kind } : {}), position: { ...lint.position, x: at.x + east, z: at.z - gap - lint.size.depth / 2 } }
      })
      const doc = s().doc
      const [line] = leavingLines(doc, [named(rimArrows(doc, { factory: true, graph: readFactory(doc) }), 'from Source control')])
      return { tail: leavingReach(doc, line, true).at(-1)!, far: inTheAir(line), at }
    }

    it('the line stops short of the neighbour: it is no longer than the room it has', () => {
      const { tail, far, at } = facing(45)
      expect([tail.x, tail.z].map(Math.round)).toEqual([at.x, at.z - (45 - SAID_CLEAR)].map(Math.round))
      // It is gone half way, as every such line: routed twice as far as it is drawn.
      expect(Math.round(far.z)).toBe(Math.round(at.z - 2 * (45 - SAID_CLEAR)))
    })

    it('however near the neighbour, the least of it is drawn: a head and as much line again', () => {
      const { tail, at } = facing(20)
      expect([tail.x, tail.z].map(Math.round)).toEqual([at.x, at.z - SAID_LEAST].map(Math.round))
    })

    it('a neighbour beyond its length, one that stands beside its way, and a zone leave it whole', () => {
      const whole = (found: { tail: Vec3; at: { x: number; z: number } }) => expect(Math.round(found.tail.z)).toBe(Math.round(found.at.z - SAID_REACH / 2))
      whole(facing(SAID_REACH / 2 + SAID_CLEAR + 1))
      whole(facing(45, shape(s().doc.nodes, 'Lint').size.width / 2 + 20))
      whole(facing(45, 0, 'zone'))
    })
  })

  it('no shape, no line: a way that stands at no shape of the inside', () => {
    const { doc, arrows } = inside('CI pipeline')
    expect(leavingLines(doc, arrows.map(atNoShape))).toEqual([])
  })

  it('Basic: a line for every way too, at the shape said or at the one the drawing’s own connectors name', () => {
    const { doc } = withLintSaid()
    const basic = rimArrows(doc, { factory: false })
    expect(basic.map((arrow) => nameOf(doc.nodes[(arrow.said ?? arrow.chosen)!]))).toEqual(['Lint', 'Failed build', 'Ready for review'])
    expect(leavingLines(doc, basic).map((line) => [line.key, line.edge[line.shown].nodeId])).toEqual(basic.map((arrow) => [arrow.key, arrow.said ?? arrow.chosen]))
  })

  it('a shape on a layer that is not shown: none', () => {
    const { arrows } = inside('CI pipeline')
    const arrow = named(arrows, 'from Source control')
    s().updateLayer(shape(s().doc.nodes, 'PR event').layerId, { visible: false })
    expect(leavingLines(s().doc, [arrow])).toEqual([])
  })

  it('runs to the outer end of its arrow’s place, under its plate, at the height connectors attach at its shape', () => {
    const { doc, arrows } = inside('CI pipeline')
    for (const [words, name] of [['from Source control', 'PR event'], ['to Unit tests', 'Ready for review']] as const) {
      const arrow = named(arrows, words)
      const [line] = leavingLines(doc, [arrow])
      const y = edgeAttachY(doc, shape(doc.nodes, name))
      const end = inTheAir(line)
      expect([end.x, end.y, end.z]).toEqual([arrow.outer.x, y, arrow.outer.z])
      expect(atShape(line).y).toBe(y)
    }
  })

  it('takes the look, the routing and the kind of the connector above and nothing of its place there', () => {
    const { doc, arrows } = inside('CI pipeline', (root) => {
      const into = connector(root, 'Source control', 'CI pipeline')
      const lint = shape(root.diagrams!.g_inside_ci.nodes, 'Lint').id
      const changed: EdgeItem = { ...into, label: 'pushes', labelAlong: 0.3, waypoints: [{ x: -300, z: 40 }], flow: { speed: 3 }, factory: { role: 'call', times: 2 }, target: { ...into.target, side: 'n', offset: 0.5, inside: lint } }
      s().setDocument({ ...root, edges: { ...root.edges, [into.id]: changed } })
    })
    // By its key: a call's plate says other words.
    const arrow = arrows.find((one) => one.key === 'e_source_control_to_ci_pipeline.target')!
    const above = aboveOf(doc, arrow)
    expect(above).toMatchObject({ label: 'pushes', labelAlong: 0.3, waypoints: [{ x: -300, z: 40 }], target: { side: 'n', offset: 0.5 } })
    const [line] = leavingLines(doc, [arrow])
    const lint = shape(doc.nodes, 'Lint').id
    expect(line.edge).toEqual({
      id: leavingId(arrow.key),
      source: { nodeId: lint, side: 'auto' },
      target: { nodeId: lint, side: arrow.side, offset: expect.any(Number) },
      routing: above.routing,
      label: '',
      style: above.style,
      factory: { role: 'call' },
    })
  })

  it('has an id no connector has, and a connector with both its ends at the opened shape has two', () => {
    const { doc, arrows } = inside('CI pipeline')
    const arrow = named(arrows, 'from Source control')
    const back: RimArrow = { ...arrow, key: `${arrow.edgeId}.source`, end: 'source', points: 'out' }
    const ids = leavingLines(doc, [arrow, back]).map((line) => line.edge.id)
    expect(ids).toEqual([leavingId(arrow.key), leavingId(back.key)])
    expect(new Set(ids).size).toBe(2)
    for (const id of ids) {
      expect(id.startsWith('\u0000')).toBe(true)
      expect(doc.edges[id]).toBeUndefined()
      expect(aboveOf(doc, arrow).id).not.toBe(id)
    }
  })

  it('is worked out once for a document and its arrows: asked again, the very same answer', () => {
    const { doc, arrows } = inside('Coding agent')
    const lines = leavingLines(doc, arrows)
    expect(lines).toHaveLength(7)
    expect(leavingLines(doc, arrows)).toBe(lines)
  })

  it('six ways to one shape leave it at six places, and no two share a stretch at full strength', () => {
    const { doc, arrows } = inside('Coding agent', (root) => {
      const agent = shape(root.nodes, 'Coding agent')
      const nodes = { ...root.nodes }
      const edges = { ...root.edges }
      for (const k of [0, 1, 2]) {
        const id = `more${k}`
        nodes[id] = createNode({ id, x: agent.position.x - 900, z: agent.position.z + 400 + k * 150, layerId: agent.layerId, label: `More ${k}` })
        edges[`e_${id}`] = createEdge({ id: `e_${id}`, source: id, target: agent.id, targetSide: 'w' })
      }
      s().setDocument({ ...root, nodes, edges })
    })
    const trigger = shape(doc.nodes, 'Trigger')
    const west = arrows.filter((arrow) => arrow.side === 'w' && arrow.chosen === trigger.id)
    expect(west).toHaveLength(6)
    const lines = leavingLines(doc, arrows).filter((line) => west.some((arrow) => arrow.key === line.key))
    expect(lines).toHaveLength(6)
    // Six places on the shape's side, no two nearer than a line is wide thrice over.
    const starts = lines.map(atShape)
    /** Each line where it is at full strength, a point for every unit of it. */
    const full = lines.map((line) => {
      const { path } = laidOut(doc, line)
      const { full: far } = shownStretch(path, line.shown, halfOf(doc, line))!
      const points: Vec3[] = []
      for (let d = 0; d <= far; d++) {
        const at = line.route.pointAt((line.shown === 'source' ? d : path.length - d) / path.length)
        points.push(at)
      }
      return points
    })
    for (let i = 0; i < lines.length; i++) {
      for (let j = i + 1; j < lines.length; j++) {
        expect(Math.hypot(starts[i].x - starts[j].x, starts[i].z - starts[j].z)).toBeGreaterThanOrEqual(7.5)
        const nearest = Math.min(...full[i].flatMap((a) => full[j].map((b) => Math.hypot(a.x - b.x, a.z - b.z))))
        expect(nearest).toBeGreaterThanOrEqual(7.5)
      }
    }
  })

  it('where the router has no route there is no line', () => {
    const { doc, arrows } = inside('CI pipeline')
    const pr = shape(doc.nodes, 'PR event')
    const within: RimArrow = { ...named(arrows, 'from Source control'), outer: { x: pr.position.x, z: pr.position.z } }
    expect(leavingLines(doc, [within])).toEqual([])
  })

  it('says for each arrow whether its line fades: yes for a said and for a chosen shape, in Basic too; no for no shape, a hidden layer and no route', () => {
    const said = withLintSaid()
    const saidArrow = named(said.arrows, 'from Source control')
    expect(leavesFading(leavingLines(said.doc, said.arrows), saidArrow)).toBe(true)
    const inBasic = rimArrows(said.doc, { factory: false })
    expect(inBasic.map((arrow) => leavesFading(leavingLines(said.doc, inBasic), arrow))).toEqual([true, true, true])

    const { doc, arrows } = inside('CI pipeline')
    const lines = leavingLines(doc, arrows)
    expect(arrows.map((arrow) => leavesFading(lines, arrow))).toEqual([true, true, true])
    const bare = arrows.map(atNoShape)
    expect(bare.map((arrow) => leavesFading(leavingLines(doc, bare), arrow))).toEqual([false, false, false])
    const chosen = named(arrows, 'from Source control')
    const pr = shape(doc.nodes, 'PR event')
    const within: RimArrow = { ...chosen, outer: { x: pr.position.x, z: pr.position.z } }
    expect(leavesFading(leavingLines(doc, [within]), within)).toBe(false)
    s().updateLayer(pr.layerId, { visible: false })
    expect(leavesFading(leavingLines(s().doc, [chosen]), chosen)).toBe(false)
  })

  it('hands the press the reach the layout itself draws, from the shape outward, the same seen from above and in 3D', () => {
    const { doc, arrows } = inside('Coding agent')
    const lines = leavingLines(doc, arrows)
    expect(lines.map((line) => line.shown)).toEqual(['target', 'target', 'target', 'target', 'source', 'source', 'source'])
    for (const line of lines) {
      const reach = leavingReach(doc, line, false)
      const laid = laidOut(doc, line).reach
      // The layout's reach runs the way the connector does: one that comes in ends at its shape.
      expect(reach).toEqual(line.shown === 'source' ? laid : laid.toReversed())
      expect(leavingReach(doc, line, true)).toEqual(reach)
      expect(reach.length).toBeGreaterThanOrEqual(2)
      // It begins at the shape: at the end of the route that stands there.
      const first = reach[0]
      const shapeEnd = atShape(line)
      expect(Math.hypot(first.x - shapeEnd.x, first.z - shapeEnd.z)).toBeLessThan(1e-6)
    }
  })

  it('reads nothing but what it is handed: no store, no React, not the rim’s source', () => {
    const text = readFileSync(new URL('./leavesInside.ts', import.meta.url), 'utf8')
    const imports = [...text.matchAll(/from '([^']+)'/g)].map((found) => found[1])
    expect(imports.length).toBeGreaterThan(3)
    expect(imports.filter((from) => /store|react|rimSource|graphDoor|\/ui\//i.test(from))).toEqual([])
  })

  it('what is seen of a way in: the arrowhead whole and at full strength at its shape, then a tail that fades to nothing half way to its plate', () => {
    const { doc, arrows } = inside('CI pipeline')
    const [line] = leavingLines(doc, [named(arrows, 'from Source control')])
    const { path, heads, ramp, drawnLength } = laidOut(doc, line)
    const stretch = shownStretch(path, line.shown, halfOf(doc, line))!
    const round = (n: number) => Math.round(n * 100) / 100
    // The line is SEEN, that is, as far as literals go:
    expect({ length: round(path.length), full: round(stretch.full), gone: round(stretch.gone) }).toEqual(SEEN.rule)
    // One head, the connector's own at its shape, whole and not in flight: the first 15 units from the shape.
    expect(heads.map((head) => [head.kind, head.length, head.inFlight ?? false])).toEqual([['arrow', 15, false]])
    // Full strength reaches past the head, so the head is whole; beyond it the line is a tail that only fades.
    expect(stretch.full).toBeGreaterThan(heads[0].length)
    expect({ tail: round(stretch.gone - heads[0].length), strengthAtBase: round(strengthAt(stretch, heads[0].length)), drawn: round(drawnLength), atFoot: ramp!.atFoot }).toEqual(SEEN.tail)
  })
})

/** What the rule gives the way in from Source control, in the diagram's units. */
const SEEN = { rule: { length: 130.05, full: 21.67, gone: 65.02 }, tail: { tail: 50.02, strengthAtBase: 1, drawn: 56.02, atFoot: 0 } }

describe('in the 3D view an arrow nobody placed keeps to the sides of its shape that face the camera', () => {
  /** A camera in the south-east: the east and the south side of every shape face it. */
  const SOUTH_EAST = { x: 'e', z: 's' } as const
  /** The first of some sides at which no connector of the open diagram ends or begins; with none free, the first. */
  const firstFree = (doc: ArchDocument, node: NodeItem, sides: readonly ('n' | 's' | 'e' | 'w')[]) => sides.find((side) => !busySides(doc, node).has(side)) ?? sides[0]

  it('a way in whose shape the app chooses, its side at the rim facing away: it comes to the side in sight beside that one, or to the far one where a connector holds it, and stands at its shape: straight out of the middle of that side', () => {
    const { doc, arrows } = inside('CI pipeline')
    const arrow = named(arrows, 'from Source control')
    const pr = shape(doc.nodes, 'PR event')
    expect(arrow.side).toBe('w')
    const [line] = leavingLines(doc, [arrow], null, SOUTH_EAST)
    const side = firstFree(doc, pr, ['s', 'e'])
    expect(line.edge.target).toEqual({ nodeId: pr.id, side, offset: 0 })
    expect(line.atShape).toBe(true)
    const at = attachmentPoint(pr, side, 0)
    const far = inTheAir(line)
    expect(side === 's' ? [Math.round(far.x), far.z > at.z] : [Math.round(far.z), far.x > at.x]).toEqual([Math.round(side === 's' ? at.x : at.z), true])
  })

  it('at a side that faces the camera the arrow stays as it is seen from above: toward its place at the rim', () => {
    const { doc, arrows } = inside('CI pipeline')
    const arrow = named(arrows, 'from Source control')
    const [above] = leavingLines(doc, [arrow])
    const [line] = leavingLines(doc, [arrow], null, { x: 'w', z: 's' })
    expect(line.route.samples).toEqual(above.route.samples)
    expect([above.atShape, line.atShape]).toEqual([false, false])
  })

  it('an end a person put on its shape’s outline stays there, whichever sides face the camera', () => {
    const { doc, arrows } = inside('CI pipeline', (root) => setEndInside(connector(root, 'Source control', 'CI pipeline').id, 'target', shape(root.diagrams!.g_inside_ci.nodes, 'Lint').id, 'open', { side: 'n', offset: -0.4 }))
    const [line] = leavingLines(doc, [named(arrows, 'from Source control')], null, SOUTH_EAST)
    expect(line.edge.target).toEqual({ nodeId: shape(doc.nodes, 'Lint').id, side: 'n', offset: -0.4 })
  })

  it('a shape a person said, its end put nowhere: the first side in sight where no connector of the diagram ends or begins', () => {
    const { doc, arrows } = withLintSaid()
    const lint = shape(doc.nodes, 'Lint')
    const [line] = leavingLines(doc, [named(arrows, 'from Source control')], null, SOUTH_EAST)
    expect(line.edge.target).toEqual({ nodeId: lint.id, side: firstFree(doc, lint, ['s', 'e']), offset: 0 })
    // From the north-west the side that faces its place at the rim comes first, then the top.
    const [other] = leavingLines(doc, [named(arrows, 'from Source control')], null, { x: 'w', z: 'n' })
    expect(other.edge.target.side).toBe(firstFree(doc, lint, ['w', 'n']))
  })

  it('several ways the app sends to one shape stay toward the rim, where their names stand in a column', () => {
    const { doc, arrows } = inside('Coding agent')
    const trigger = shape(doc.nodes, 'Trigger')
    const sent = arrows.filter((arrow) => arrow.chosen === trigger.id)
    expect(sent).toHaveLength(4)
    const lines = leavingLines(doc, arrows, null, SOUTH_EAST)
    expect(sent.map((arrow) => lines.find((line) => line.key === arrow.key)!).map((line) => [line.edge.target.side, line.atShape])).toEqual(sent.map((arrow) => [arrow.side, false]))
  })

  it('is worked out once for the sides that face the camera, and anew for others', () => {
    const { doc, arrows } = inside('CI pipeline')
    const lines = leavingLines(doc, arrows, null, SOUTH_EAST)
    expect(leavingLines(doc, arrows, null, SOUTH_EAST)).toBe(lines)
    expect(leavingLines(doc, arrows, null, null)).not.toBe(lines)
  })
})
