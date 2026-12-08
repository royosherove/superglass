import { beforeEach, describe, expect, it } from 'vitest'
import { innerEnds, readFactory } from '../../factory/engine/graph'
import type { FactoryGraph } from '../../factory/engine/types'
import type { ArchDocument, EdgeItem, NodeItem } from '../../model/types'
import { loadSample } from '../../samples'
import { useDoc } from '../../store/docStore'
import { nameOf } from '../../ui/inside/ends'
import { setEndInside } from '../../ui/inside/setEndInside'
import { arrowHint, AS_NEAR, facingSide, LINE_REACH, lineUnder, NAME_OFF, nameAt, nearestTo, RIM_GAP, RIM_LENGTH, RIM_STEP, rimArrows, rimAt } from './rimLayout'
import type { SeenLine, SeenPlate } from './rimLayout'

const s = () => useDoc.getState()
const shape = (nodes: Record<string, NodeItem>, label: string): NodeItem => Object.values(nodes).find((node) => nameOf(node) === label)!
function connector(doc: ArchDocument, from: string, to: string): EdgeItem {
  const a = shape(doc.nodes, from).id
  const b = shape(doc.nodes, to).id
  return Object.values(doc.edges).find((edge) => edge.source.nodeId === a && edge.target.nodeId === b)!
}

describe('the rim arrows of an open diagram', () => {
  let root: ArchDocument
  let into: EdgeItem
  let back: EdgeItem

  beforeEach(() => {
    s().setDocument(loadSample('ai-software-factory')!)
    root = s().doc
    into = connector(root, 'Source control', 'CI pipeline')
    back = connector(root, 'CI pipeline', 'Coding agent')
  })

  it('none at the root', () => {
    expect(rimArrows(root, { factory: true })).toEqual([])
  })

  it('AI factory: one for each connector of the shape the person came through, on the side it meets the shape, named for the other shape', () => {
    s().enterDiagram(shape(root.nodes, 'CI pipeline').id)
    const arrows = rimArrows(s().doc, { factory: true, graph: readFactory(s().doc) })
    expect(arrows.map((arrow) => [arrow.words, arrow.side, arrow.points])).toEqual([
      ['from Source control', 'w', 'in'],
      ['to Coding agent · failed', 'n', 'out'],
      ['to Unit tests', 'e', 'out'],
    ])
    // Nothing is said: no line of its own; the arriving hand-off shows where the app sends the work.
    expect(arrows.map((arrow) => arrow.said)).toEqual([null, null, null])
    const pr = shape(s().doc.nodes, 'PR event')
    expect(arrows[0].chosen).toBe(pr.id)
    expect(arrows[0].tie).not.toBeNull()
  })

  it('is the link to the shape it is named for, in the diagram above, and says on pointing what a press does on its words, its ring’s square and the arrow itself', () => {
    s().enterDiagram(shape(root.nodes, 'CI pipeline').id)
    const arrows = rimArrows(s().doc, { factory: true, graph: readFactory(s().doc) })
    expect(arrows.map((arrow) => arrow.outside)).toEqual(
      ['Source control', 'Coding agent', 'Unit tests'].map((name) => ({ id: shape(root.nodes, name).id, name })),
    )
    expect(arrows[0]).toMatchObject({
      goHint: 'Go to Source control, outside this diagram.',
      hint: 'Go to Source control, outside this diagram. Drag onto a shape to say where this goes in.',
      listHint: 'The list: where this goes in.',
    })
    expect(arrows[1]).toMatchObject({
      goHint: 'Go to Coding agent, outside this diagram.',
      hint: 'Go to Coding agent, outside this diagram. Drag onto a shape to say where this comes out.',
      listHint: 'The list: where this comes out.',
    })
  })

  it('the arrow says one sentence wherever it is pointed at, and that the app chose the shape inside where nobody said it', () => {
    s().enterDiagram(shape(root.nodes, 'CI pipeline').id)
    const [chosen] = rimArrows(s().doc, { factory: true, graph: readFactory(s().doc) })
    const drag = 'Drag the arrow onto a shape, or along its edge, to put it there.'
    expect([chosen.said, arrowHint(chosen)]).toEqual([null, `Go to Source control, outside this diagram. The app chooses. ${drag}`])
    expect(arrowHint({ ...chosen, said: chosen.chosen })).toBe(`Go to Source control, outside this diagram. ${drag}`)
    expect(arrowHint({ ...chosen, chosen: null })).toBe(`Go to Source control, outside this diagram. ${drag}`)
  })

  it('the faint dotted line goes to the shape the app chooses, by its id: two shapes inside may share a name', () => {
    const ci = shape(root.nodes, 'CI pipeline')
    // Lint is renamed "PR event" and stands first in the diagram's record: a look by name would find it.
    s().apply((draft) => {
      const inside = draft.diagrams![ci.explodesTo!]
      const lint = Object.values(inside.nodes).find((node) => nameOf(node) === 'Lint')!
      const rest = { ...inside.nodes }
      delete rest[lint.id]
      inside.nodes = { [lint.id]: { ...lint, label: 'PR event' }, ...rest }
    })
    s().enterDiagram(ci.id)
    const doc = s().doc
    const graph = readFactory(doc)
    const entry = graph.stations.get(ci.id)?.inner?.entries[0]
    expect(entry).toBe(`${ci.id}/n_inside_ci_pr_event`)
    expect(Object.values(doc.nodes).filter((node) => nameOf(node) === 'PR event').map((node) => node.id)).toEqual(['n_inside_ci_lint', 'n_inside_ci_pr_event'])
    const [arrow] = rimArrows(doc, { factory: true, graph })
    expect(arrow.words).toBe('from Source control')
    expect(arrow.chosen).toBe('n_inside_ci_pr_event')
    // Its line ends at the side of that very shape.
    const chosen = doc.nodes.n_inside_ci_pr_event
    expect(arrow.tie).not.toBeNull()
    expect(Math.abs(arrow.tie!.x - chosen.position.x)).toBeLessThanOrEqual(chosen.size.width / 2 + 1e-6)
    expect(Math.abs(arrow.tie!.z - chosen.position.z)).toBeLessThanOrEqual(chosen.size.depth / 2 + 1e-6)
    expect(arrow.layerId).toBe(chosen.layerId)
  })

  it('stands just outside the box round the shapes, pointing along its side', () => {
    s().enterDiagram(shape(root.nodes, 'CI pipeline').id)
    const doc = s().doc
    const [west, north, east] = rimArrows(doc, { factory: true })
    const xs = Object.values(doc.nodes).map((node) => node.position.x)
    const zs = Object.values(doc.nodes).map((node) => node.position.z)
    // West of every shape, by the gap; as long as an arrow is.
    expect(west.inner.x).toBeLessThan(Math.min(...xs) - RIM_GAP)
    expect(west.inner.x - west.outer.x).toBe(RIM_LENGTH)
    expect(west.inner.z).toBe(west.outer.z)
    expect(east.inner.x).toBeGreaterThan(Math.max(...xs) + RIM_GAP)
    expect(east.outer.x - east.inner.x).toBe(RIM_LENGTH)
    expect(north.inner.z).toBeLessThan(Math.min(...zs) - RIM_GAP)
    expect(north.inner.z - north.outer.z).toBe(RIM_LENGTH)
    expect(north.inner.x).toBe(north.outer.x)
  })

  it('one that says a shape is tied to it, at that shape’s side, and says what to do next', () => {
    const inside = root.diagrams!.g_inside_ci.nodes
    setEndInside(into.id, 'target', shape(inside, 'Lint').id)
    setEndInside(back.id, 'source', shape(inside, 'Failed build').id)
    s().enterDiagram(shape(root.nodes, 'CI pipeline').id)
    const doc = s().doc
    const arrows = rimArrows(doc, { factory: true, graph: readFactory(doc) })
    const lint = shape(doc.nodes, 'Lint')
    const failed = shape(doc.nodes, 'Failed build')
    expect(arrows[0]).toMatchObject({ said: lint.id, chosen: null, layerId: lint.layerId, hint: 'Go to Source control, outside this diagram. Goes in at Lint: drag onto another shape to change it.' })
    expect(arrows[1]).toMatchObject({ said: failed.id, layerId: failed.layerId, hint: 'Go to Coding agent, outside this diagram. Comes out of Failed build: drag onto another shape to change it.' })
    // The line ends at the shape's side, not at its middle.
    expect(arrows[0].tie!.x).toBe(lint.position.x - lint.size.width / 2)
    expect(arrows[1].tie!.z).toBe(failed.position.z - failed.size.depth / 2)
  })

  it('Basic: with nothing said every connector has its arrow too, at the shape the drawing’s own connectors name: the first for one that comes in, a last one for one that goes out; what a person said wins', () => {
    s().enterDiagram(shape(root.nodes, 'CI pipeline').id)
    const doc = s().doc
    const arrows = rimArrows(doc, { factory: false })
    expect(arrows.map((arrow) => [arrow.words, arrow.side, arrow.said, arrow.chosen === null ? null : nameOf(doc.nodes[arrow.chosen])])).toEqual([
      ['from Source control', 'w', null, 'PR event'],
      ['to Coding agent · failed', 'n', null, 'Failed build'],
      ['to Unit tests', 'e', null, 'Ready for review'],
    ])
    expect(arrows.map((arrow) => arrow.tie !== null)).toEqual([true, true, true])
    s().exitDiagram()
    setEndInside(back.id, 'source', shape(root.diagrams!.g_inside_ci.nodes, 'Lint').id)
    s().enterDiagram(shape(root.nodes, 'CI pipeline').id)
    const said = rimArrows(s().doc, { factory: false })[1]
    expect([said.words, nameOf(s().doc.nodes[said.said!]), said.chosen]).toEqual(['to Coding agent · failed', 'Lint', null])
  })

  it('a diagram that several shapes open shows the connectors of the shape the person came through, and no other’s', () => {
    const coding = shape(root.nodes, 'Coding agent')
    const review = shape(root.nodes, 'Review agent')
    expect(coding.explodesTo).toBe(review.explodesTo)
    const of = (node: NodeItem): string[] => {
      s().enterDiagram(node.id)
      const edges = rimArrows(s().doc, { factory: true }).map((arrow) => arrow.edgeId).sort()
      s().exitDiagram()
      return edges
    }
    const ofNode = (node: NodeItem): string[] =>
      Object.values(root.edges)
        .filter((edge) => edge.source.nodeId === node.id || edge.target.nodeId === node.id)
        .map((edge) => edge.id)
        .sort()
    expect(of(coding)).toEqual(ofNode(coding))
    expect(of(review)).toEqual(ofNode(review))
    expect(of(coding)).not.toEqual(of(review))
  })

  it('several on one side stand in the order they meet the shape, a step apart', () => {
    s().enterDiagram(shape(root.nodes, 'Coding agent').id)
    const arrows = rimArrows(s().doc, { factory: true })
    for (const side of ['n', 's', 'e', 'w'] as const) {
      const here = arrows.filter((arrow) => arrow.side === side)
      const along = here.map((arrow) => (side === 'n' || side === 's' ? arrow.inner.x : arrow.inner.z))
      for (let i = 1; i < along.length; i++) expect(along[i] - along[i - 1]).toBe(RIM_STEP)
    }
    expect(arrows.length).toBeGreaterThanOrEqual(4)
  })

  it('an end with no compass side stands on the side of the shape that faces the other shape', () => {
    const at = (x: number, z: number): NodeItem => ({ ...shape(root.nodes, 'CI pipeline'), position: { x, z } })
    expect(facingSide(at(0, 0), at(300, 40))).toBe('e')
    expect(facingSide(at(0, 0), at(-300, 40))).toBe('w')
    expect(facingSide(at(0, 0), at(40, -300))).toBe('n')
    expect(facingSide(at(0, 0), at(40, 300))).toBe('s')
  })
})

describe('a hand-off that leaves and says no shape inside: the app names a shape at which work ends', () => {
  /** A graph of one shape W with shapes inside it: for each its role, the shapes its hand-offs go to, and whether W's work goes in at it. */
  function inside(shapes: Record<string, { role?: string; to?: string[]; entry?: boolean }>): FactoryGraph {
    const stations = new Map<string, unknown>()
    const links = new Map<string, unknown>()
    stations.set('W', { id: 'W', parent: null, role: 'worker', flows: [], inner: { entries: Object.keys(shapes).filter((id) => shapes[id].entry).map((id) => `W/${id}`) } })
    for (const [id, shape] of Object.entries(shapes)) {
      const flows = (shape.to ?? []).map((to) => {
        links.set(`W/${id}>${to}`, { to: `W/${to}` })
        return `W/${id}>${to}`
      })
      stations.set(`W/${id}`, { id: `W/${id}`, parent: 'W', role: shape.role ?? 'worker', flows })
    }
    return { stations, links } as unknown as FactoryGraph
  }

  it('one end: the shape that work comes to and that no hand-off of the inside leaves', () => {
    expect(innerEnds(inside({ a: { entry: true, to: ['b'] }, b: { to: ['c'] }, c: {} }), 'W')).toEqual(['W/c'])
  })

  it('several ends, in the graph’s order; a way in that hands on to nothing is one too', () => {
    expect(innerEnds(inside({ a: { entry: true, to: ['b', 'c'] }, b: {}, c: {} }), 'W')).toEqual(['W/b', 'W/c'])
    expect(innerEnds(inside({ a: { entry: true } }), 'W')).toEqual(['W/a'])
  })

  it('none: every shape hands on (a loop), the shape has no inside that work travels, or it is not there', () => {
    expect(innerEnds(inside({ a: { entry: true, to: ['b'] }, b: { to: ['a'] } }), 'W')).toEqual([])
    expect(innerEnds(inside({}), 'W')).toEqual([])
    expect(innerEnds(inside({ a: { entry: true } }), 'nowhere')).toEqual([])
  })

  it('a shape that is only called or used, and one that takes no part, is no end: work never stands there', () => {
    expect(innerEnds(inside({ a: { entry: true, to: ['b'] }, b: {}, model: {}, note: { role: 'none' } }), 'W')).toEqual(['W/b'])
  })

  it('of some shapes the nearest a point, and of two as near the first', () => {
    const at = (x: number, z: number) => ({ position: { x, z } })
    const shapes = [at(0, 0), at(100, 0), at(-100, 0)]
    expect(nearestTo(shapes, { x: 90, z: 10 })).toBe(shapes[1])
    expect(nearestTo(shapes, { x: 50, z: 0 })).toBe(shapes[0])
    expect(nearestTo([], { x: 0, z: 0 })).toBeUndefined()
  })

  describe('at the rim', () => {
    beforeEach(() => {
      s().setDocument(loadSample('ai-software-factory')!)
    })

    it('AI factory: a leaving hand-off stands at the end nearest its arrow; a way a person said wins; with no graph, and in Basic, the drawing’s own connectors name the shape', () => {
      const root = s().doc
      const ci = shape(root.nodes, 'CI pipeline')
      s().enterDiagram(ci.id)
      const doc = s().doc
      const graph = readFactory(doc)
      expect(innerEnds(graph, ci.id).map((id) => nameOf(doc.nodes[graph.stations.get(id)!.nodeId]))).toEqual(['Ready for review', 'Failed build'])
      const arrows = rimArrows(doc, { factory: true, graph })
      expect(arrows.map((arrow) => [arrow.words, arrow.chosen === null ? null : nameOf(doc.nodes[arrow.chosen])])).toEqual([
        ['from Source control', 'PR event'],
        ['to Coding agent · failed', 'Failed build'],
        ['to Unit tests', 'Ready for review'],
      ])
      // Chosen by the app, never said: the line ends at that shape's side and the arrow stands at its layer.
      expect(arrows[2]).toMatchObject({ said: null, layerId: shape(doc.nodes, 'Ready for review').layerId })
      expect(arrows[2].tie).not.toBeNull()
      // With no graph in hand (the runtime is not there), and in Basic, the drawing's own connectors name them.
      const byTheDrawing = ['PR event', 'Failed build', 'Ready for review']
      expect(rimArrows(doc, { factory: true }).map((arrow) => nameOf(doc.nodes[arrow.chosen!]))).toEqual(byTheDrawing)
      expect(rimArrows(doc, { factory: false, graph }).map((arrow) => nameOf(doc.nodes[arrow.chosen!]))).toEqual(byTheDrawing)
      s().exitDiagram()
      setEndInside(connector(root, 'CI pipeline', 'Unit tests').id, 'source', shape(root.diagrams!.g_inside_ci.nodes, 'Lint').id)
      s().enterDiagram(ci.id)
      const said = rimArrows(s().doc, { factory: true, graph: readFactory(s().doc) })[2]
      expect([nameOf(s().doc.nodes[said.said!]), said.chosen]).toEqual(['Lint', null])
    })
  })
})

describe('of several lines of the rim within the pointer’s reach, the nearest answers', () => {
  /** A stretch of a line that leaves, from left to right at a height of the stage, `along` pixels from its own shape at its left end. */
  const stretch = (key: string, y: number, along: number, [from, to] = [0, 100]): SeenLine => ({ key, part: 'tie', ax: from, ay: y, bx: to, by: y, along, words: `Go to ${key}` })
  const answers = (lines: SeenLine[], x: number, y: number) => lineUnder(lines, x, y)?.key ?? null

  it('the nearest of two within reach, whichever was laid first', () => {
    const lines = [stretch('first', 0, 0), stretch('second', 4, 0)]
    expect(answers(lines, 50, 1)).toBe('first')
    expect(answers(lines, 50, 3)).toBe('second')
    expect(answers(lines, 50, 4 + LINE_REACH)).toBe('second')
    expect(answers(lines, 50, 4 + LINE_REACH + 1)).toBeNull()
  })

  it('a line nearer by half a pixel or more answers alone', () => {
    expect(AS_NEAR).toBe(0.5)
    const lines = [stretch('first', 0, 0), stretch('second', 4, 90)]
    // 2.25 px from the first, 1.75 from the second, which has come much the longer way.
    expect(answers(lines, 50, 2.25)).toBe('second')
  })

  it('of two that lie on each other, the one that has come the shortest way from its own shape to that place', () => {
    const lines = [stretch('long way', 0, 40), stretch('short way', 0, 10)]
    expect(answers(lines, 50, 0)).toBe('short way')
    expect(answers(lines, 50, 3)).toBe('short way')
    // Two that run the same stretch from its two ends: each has it nearer its own shape.
    const meeting = [stretch('from the left', 0, 0), stretch('from the right', 0, 0, [100, 0])]
    expect(answers(meeting, 20, 0)).toBe('from the left')
    expect(answers(meeting, 80, 0)).toBe('from the right')
  })

  it('less than half a pixel apart is as near: the shortest way decides', () => {
    const lines = [stretch('long way', 0, 30), stretch('short way', 0.4, 0)]
    expect(answers(lines, 50, 0)).toBe('short way')
  })

  it('of two as near that have come as far, the one laid first', () => {
    expect(answers([stretch('laid first', 0, 12), stretch('laid second', 0, 12)], 50, 0)).toBe('laid first')
  })

  it('an arrow’s own shaft is a line as the others are: the nearest answers, and of a shaft and a line as near, the shaft', () => {
    const shaft: SeenLine = { key: 'arrow', part: 'shaft', ax: 0, ay: 0, bx: 100, by: 0, words: 'Go to arrow' }
    const lines = [shaft, stretch('line', 4, 0)]
    expect(answers(lines, 50, 3)).toBe('line')
    expect(answers(lines, 50, 1)).toBe('arrow')
    expect(answers([stretch('line', 0, 0), shaft], 50, 0)).toBe('arrow')
  })
})

describe('what of the rim is under a point of the stage: the one answer of the pointing and of the press', () => {
  const plate: SeenPlate = { key: 'a.target', x: 100, y: 100, width: 80, height: 20 }
  const line: SeenLine = { key: 'b.source', part: 'tie', ax: 0, ay: 110, bx: 300, by: 110, along: 0, words: 'Go to B' }
  const seen = { plates: [plate], lines: [line] }

  it('a plate stands over every line: under it no line answers', () => {
    expect(rimAt(seen, 140, 110)).toEqual({ plate, line: null })
  })

  it('off every plate, the line that answers there', () => {
    expect(rimAt(seen, 240, 112)).toEqual({ plate: null, line })
  })

  it('on nothing of the rim, neither', () => {
    expect(rimAt(seen, 240, 140)).toEqual({ plate: null, line: null })
  })
})

describe('a line’s first pixels at its own shape are the shape’s for every line of the rim', () => {
  /** A line that leaves its shape at `from` toward the right at a height of the stage: six kept pixels, then the stretch that answers. */
  const leaving = (key: string, y: number, from = 0): SeenLine[] => [
    { key, part: 'tie', ax: from, ay: y, bx: from + 6, by: y, along: 0, kept: true, words: `Go to ${key}` },
    { key, part: 'tie', ax: from + 6, ay: y, bx: 100, by: y, along: 6, words: `Go to ${key}` },
  ]
  /** As the 3D view shows them at a slanted side: the second three pixels under the first and begun six pixels further along. */
  const lines = [...leaving('first', 0), ...leaving('second', 3, 6)]
  const answers = (seen: SeenLine[], x: number, y: number) => lineUnder(seen, x, y)?.key ?? null

  it('on a line’s kept stretch nothing answers: not the line, and not a neighbour that lies nearer than the line’s own stretch that answers', () => {
    // Two pixels along the second: four from where it answers, three from the first line.
    expect(answers(lines, 8, 3)).toBeNull()
    expect(answers(lines, 6.5, 3)).toBeNull()
    expect(answers(lines, 11.5, 3)).toBeNull()
    expect(rimAt({ plates: [], lines }, 8, 3)).toEqual({ plate: null, line: null })
    // Alone, too: where today its own stretch reached back to it.
    expect(answers(leaving('alone', 0), 2, 0)).toBeNull()
    expect(answers(leaving('alone', 0), 3, 4)).toBeNull()
  })

  it('from the kept stretch’s end on, the line answers as if nothing were kept: the kept stretch is not the nearer part of it there', () => {
    expect(answers(lines, 12, 3)).toBe('second')
    expect(answers(lines, 12.3, 3)).toBe('second')
    expect(answers(lines, 13, 3 + 4)).toBe('second')
    expect(answers(leaving('alone', 0), 6, LINE_REACH)).toBe('alone')
  })

  it('a neighbour answers on its own line beside a kept stretch, where it is the nearer by half a pixel or more', () => {
    expect(answers(lines, 8, 0)).toBe('first')
    expect(answers(lines, 8, 1)).toBe('first')
  })

  it('a kept stretch and a neighbour as near: the kept stretch has come the shorter way, and nothing answers', () => {
    expect(answers(lines, 8, 1.5)).toBeNull()
    expect(answers(lines, 8, 1.4)).toBeNull()
  })

  it('an arrow’s own shaft keeps its answer on a kept stretch that lies as near', () => {
    const shaft: SeenLine = { key: 'arrow', part: 'shaft', ax: 0, ay: 3.2, bx: 100, by: 3.2, words: 'Go to arrow' }
    expect(answers([...lines, shaft], 8, 3)).toBe('arrow')
  })

  it('a plate still stands over a kept stretch', () => {
    const plate: SeenPlate = { key: 'a.target', x: 0, y: -10, width: 40, height: 20 }
    expect(rimAt({ plates: [plate], lines }, 8, 3)).toEqual({ plate, line: null })
  })
})

describe('where an arrow’s name stands', () => {
  const atRim = { inner: { x: -150, z: 0 }, outer: { x: -230, z: 0 }, side: 'w' } as const
  /** What is drawn of a line that leaves the top of a shape at (40, -30) and has faded out 80 further up. */
  const up = [
    { x: 40, z: -30 },
    { x: 40, z: -70 },
    { x: 40, z: -110 },
  ]

  it('at the rim while the app chooses the shape, whatever is drawn of its line', () => {
    expect(nameAt({ said: null, ...atRim }, up, false)).toEqual(atRim)
    expect(nameAt({ said: null, ...atRim }, undefined, false)).toEqual(atRim)
  })

  it('at its line once a person said the shape: from a little off the shape to where the line has faded out, stepping away the way the line leaves its shape', () => {
    expect(nameAt({ said: 'lint', ...atRim }, up, false)).toEqual({ inner: { x: 40, z: -30 - NAME_OFF }, outer: { x: 40, z: -110 }, side: 'n' })
    // A line shorter than that: its whole length.
    expect(nameAt({ said: 'lint', ...atRim }, [up[0], { x: 40, z: -36 }], false)).toEqual({ inner: { x: 40, z: -36 }, outer: { x: 40, z: -36 }, side: 'n' })
    // Out of the bottom, and out of the east side.
    expect(nameAt({ said: 'lint', ...atRim }, [{ x: 0, z: 60 }, { x: 0, z: 140 }], false).side).toBe('s')
    expect(nameAt({ said: 'lint', ...atRim }, [{ x: 50, z: 0 }, { x: 130, z: 0 }], false)).toEqual({ inner: { x: 50 + NAME_OFF, z: 0 }, outer: { x: 130, z: 0 }, side: 'e' })
  })

  it('goes with an end in the hand over a shape, said or not; with no line drawn (over nothing, a hidden layer) it is at the rim', () => {
    expect(nameAt({ said: null, ...atRim }, up, true).outer).toEqual({ x: 40, z: -110 })
    expect(nameAt({ said: null, ...atRim }, undefined, true)).toEqual(atRim)
    expect(nameAt({ said: 'lint', ...atRim }, [up[0]], false)).toEqual(atRim)
  })
})
