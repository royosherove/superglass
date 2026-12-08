import { describe, expect, it } from 'vitest'
import { createDocument, createEdge, createNode } from './defaults'
import { loadSample } from '../samples'
import { leftTheirLine, readOtherwise, reversedEdge, reversedInPlace, sidesWritten } from './reverse'
import type { DrawnLine, DrawnLines } from './reverse'
import type { ArchDocument, EdgeItem, Vec2, Vec3 } from './types'

/** The connector with the turn laid over it, as the app's act and a script's operation lay it. */
const turned = (edge: EdgeItem): EdgeItem => ({ ...edge, ...reversedEdge(edge) })

describe('reversedEdge', () => {
  it('swaps the ends, each keeping its side, and visits bend points backwards', () => {
    const edge = createEdge({
      source: 'a',
      target: 'b',
      sourceSide: 'e',
      targetSide: 'n',
      waypoints: [
        { x: 1, z: 1 },
        { x: 2, z: 2 },
      ],
    })
    expect(reversedEdge(edge)).toEqual({
      source: { nodeId: 'b', side: 'n' },
      target: { nodeId: 'a', side: 'e' },
      waypoints: [
        { x: 2, z: 2 },
        { x: 1, z: 1 },
      ],
    })
    // The original is not touched.
    expect(edge.source.nodeId).toBe('a')
    expect(edge.waypoints?.[0]).toEqual({ x: 1, z: 1 })
  })

  it('has no bend points to report when there were none', () => {
    expect(reversedEdge(createEdge({ source: 'a', target: 'b' })).waypoints).toBeUndefined()
  })

  it('keeps a spot along a side with the end it was pinned on', () => {
    const edge = createEdge({ source: 'a', target: 'b', sourceSide: 'n', sourceOffset: 0.5, targetSide: 'w' })
    expect(reversedEdge(edge)).toEqual({ source: { nodeId: 'b', side: 'w' }, target: { nodeId: 'a', side: 'n', offset: 0.5 } })
  })

  it('keeps the sides that lead to the layer above and below with their ends', () => {
    const edge = createEdge({ source: 'a', target: 'b', sourceSide: 'up', targetSide: 'down' })
    expect(reversedEdge(edge)).toEqual({ source: { nodeId: 'b', side: 'down' }, target: { nodeId: 'a', side: 'up' } })
  })

  it('takes the shape inside with its end: a way in becomes a way out', () => {
    const edge = createEdge({ source: 'a', target: 'b' })
    edge.target.inside = 'lint'
    expect(reversedEdge(edge)).toEqual({ source: { nodeId: 'b', side: 'auto', inside: 'lint' }, target: { nodeId: 'a', side: 'auto' } })
  })

  it('measures the place of a text from the other end, and says nothing of a place the app chooses', () => {
    expect(reversedEdge(createEdge({ source: 'a', target: 'b', labelAlong: 0.25 })).labelAlong).toBe(0.75)
    expect(Object.hasOwn(reversedEdge(createEdge({ source: 'a', target: 'b' })), 'labelAlong')).toBe(false)
  })

  it('leaves the arrowheads, the text, the look, the dots and what is set for a run as they are', () => {
    const edge: EdgeItem = {
      ...createEdge({ source: 'a', target: 'b', label: 'passed', routing: 'curved', style: { arrowStart: 'dot', arrowEnd: 'arrow', dash: 'dashed' }, flow: { weight: 3 } }),
      factory: { on: 'passed', role: 'call', times: 8 },
    }
    expect(turned(edge)).toEqual({ ...edge, source: edge.target, target: edge.source })
  })

  it('turned twice is the connector it was', () => {
    const edge: EdgeItem = {
      ...createEdge({
        source: 'a',
        target: 'b',
        sourceSide: 'n',
        sourceOffset: -0.4,
        targetSide: 'up',
        label: 'changed',
        labelAlong: 0.33333,
        waypoints: [
          { x: 0, z: -120 },
          { x: -600, z: -120 },
          { x: -600, z: 0 },
        ],
      }),
      factory: { on: 'changed' },
    }
    edge.source.inside = 'lint'
    expect(turned(turned(edge))).toEqual(edge)
  })
})

describe('the place of a turned connector\u2019s text', () => {
  /** The place a text at `along` has once its connector is turned round. */
  const mirrored = (along: number) => reversedEdge({ ...createEdge({ source: 'a', target: 'b' }), labelAlong: along }).labelAlong!

  it('is one minus the place, at five decimals', () => {
    expect(mirrored(0.25)).toBe(0.75)
    expect(mirrored(0.7)).toBe(0.3)
    expect(mirrored(1 / 3)).toBe(0.66667)
  })

  it('is the very place again when the connector is turned twice', () => {
    for (const along of [0, 0.08, 0.33333, 0.5, 0.92, 1]) expect(mirrored(mirrored(along)), `${along}`).toBe(along)
    for (let i = 0; i <= 1000; i++) expect(mirrored(mirrored(i / 1000)), `${i / 1000}`).toBe(i / 1000)
  })
})

describe('reversedInPlace', () => {
  /** A drawing of one connector, "e", between two shapes; only what a turn reads of it matters here. */
  function drawing(edge: Partial<EdgeItem>): ArchDocument {
    const doc = createDocument('Turn')
    doc.nodes.a = createNode({ id: 'a', layerId: doc.layers[0].id })
    doc.nodes.b = createNode({ id: 'b', layerId: doc.layers[0].id, x: 400 })
    doc.edges.e = { ...createEdge({ id: 'e', source: 'a', target: 'b' }), ...edge }
    return doc
  }
  const at = (x: number, z: number): Vec3 => ({ x, y: 0, z })
  /** The line "e" stands along: out of "a", round one corner, into "b"; its two outer legs are equally long. */
  const STOOD = [at(60, 0), at(200, 0), at(200, 90), at(340, 90)]
  /** Where the app puts the text of a line drawn from "a", and of one drawn from "b": on the outer leg nearer its start. */
  const TEXT_FROM_A = at(130, 0)
  const TEXT_FROM_B = at(270, 90)
  const line = (points: Vec3[], labelAt: Vec3): DrawnLine => ({ points, samples: points, labelAt })
  /**
   * A stand-in for the router. It draws "e" along STOOD while it starts at "a". Started at "b" it draws the
   * same line from the other end where `holds` says the bend points hold it there, and else the line that
   * `walk` names, which leaves it somewhere.
   */
  const router =
    (holds: (waypoints: Vec2[]) => boolean, walk: Vec3[] = [at(340, 90), at(60, 90), at(60, 0)]): DrawnLines =>
    (doc) => {
      const e = doc.edges.e
      if (e.source.nodeId === 'a') return new Map([['e', line(STOOD, TEXT_FROM_A)]])
      return new Map([['e', line(holds(e.waypoints ?? []) ? STOOD.toReversed() : walk, e.labelAlong === undefined ? TEXT_FROM_B : TEXT_FROM_A)]])
    }
  const never: DrawnLines = () => {
    throw new Error('the router was asked')
  }
  /** A walk from "b" that the room between 20 and 50 on the middle stretch leads round, unless a bend point lies in it. */
  const ROUND_THE_ROOM = [at(340, 90), at(200, 90), at(200, 60), at(170, 60), at(170, 10), at(200, 10), at(200, 0), at(60, 0)]
  const inTheRoom = (waypoints: Vec2[]) => waypoints.some((p) => p.x === 200 && p.z > 20 && p.z < 50)

  it('answers the plain turn of every connector, without asking how one is drawn, where none is walked through bend points and none has a text for the app to place', () => {
    const straight = drawing({ routing: 'straight', waypoints: [{ x: 200, z: 40 }] })
    expect(reversedInPlace(straight, ['e'], never).get('e')).toEqual(reversedEdge(straight.edges.e))
    const unbent = drawing({ routing: 'orthogonal' })
    expect(reversedInPlace(unbent, ['e'], never).get('e')).toEqual(reversedEdge(unbent.edges.e))
    const placed = drawing({ routing: 'curved', label: 'passed', labelAlong: 0.3 })
    expect(reversedInPlace(placed, ['e'], never).get('e')).toEqual(reversedEdge(placed.edges.e))
  })

  it('answers the plain turn where the walk from the other end draws the same line', () => {
    const doc = drawing({ routing: 'orthogonal', waypoints: [{ x: 200, z: 40 }] })
    expect(reversedInPlace(doc, ['e'], router(() => true)).get('e')).toEqual(reversedEdge(doc.edges.e))
  })

  it('gives a connector that the walk from the other end would draw elsewhere the corners of the line as it is drawn, from its new start', () => {
    const doc = drawing({ routing: 'orthogonal', waypoints: [{ x: 230, z: 70 }], labelAlong: 0.2 })
    const turned = reversedInPlace(doc, ['e'], router((waypoints) => waypoints.length === 2)).get('e')
    expect(turned).toEqual({
      ...reversedEdge(doc.edges.e),
      waypoints: [
        { x: 200, z: 90 },
        { x: 200, z: 0 },
      ],
    })
  })

  it('names a place where the line climbs to another layer once', () => {
    const doc = drawing({ routing: 'orthogonal', waypoints: [{ x: 230, z: 70 }] })
    const up = (x: number): Vec3 => ({ x, y: 240, z: 0 })
    const climbing: DrawnLines = (asked) =>
      asked.edges.e.source.nodeId === 'a'
        ? new Map([['e', line([at(60, 0), at(200, 0), up(200), up(340)], at(130, 0))]])
        : new Map([['e', line(asked.edges.e.waypoints?.length === 1 && asked.edges.e.waypoints[0].x === 200 ? [up(340), up(200), at(200, 0), at(60, 0)] : [at(340, 0), at(60, 0)], at(130, 0))]])
    expect(reversedInPlace(doc, ['e'], climbing).get('e')?.waypoints).toEqual([{ x: 200, z: 0 }])
  })

  it('gives a line that the walk leaves on the stretch that arrives its own end for a last bend point: a line along its shape’s outline is arrived at by no walk', () => {
    const doc = drawing({ routing: 'orthogonal', waypoints: [{ x: 230, z: 70 }] })
    const squareToTheSide = [at(340, 90), at(200, 90), at(200, 0), at(200, -40), at(60, -40), at(60, 0)]
    const turned = reversedInPlace(doc, ['e'], router((waypoints) => waypoints.at(-1)?.x === 60, squareToTheSide)).get('e')
    expect(turned?.waypoints).toEqual([
      { x: 200, z: 90 },
      { x: 200, z: 0 },
      { x: 60, z: 0 },
    ])
  })

  it('gives a line that the walk leads round a room one bend point more, halfway between where the walk left the line and the next bend point', () => {
    const doc = drawing({ routing: 'orthogonal', waypoints: [{ x: 230, z: 70 }] })
    expect(reversedInPlace(doc, ['e'], router(inTheRoom, ROUND_THE_ROOM)).get('e')?.waypoints).toEqual([
      { x: 200, z: 90 },
      { x: 200, z: 30 },
      { x: 200, z: 0 },
    ])
  })

  it('halves again where the point halfway is not in the room yet', () => {
    const doc = drawing({ routing: 'orthogonal', waypoints: [{ x: 230, z: 70 }] })
    /** A room between 5 and 20: the walk leaves the line at 60 first, and at 25 once a bend point stands at 30. */
    const walk: DrawnLines = (asked) => {
      const e = asked.edges.e
      if (e.source.nodeId === 'a') return new Map([['e', line(STOOD, TEXT_FROM_A)]])
      const waypoints = e.waypoints ?? []
      if (waypoints.some((p) => p.x === 200 && p.z > 5 && p.z < 20)) return new Map([['e', line(STOOD.toReversed(), TEXT_FROM_A)]])
      const leaves = waypoints.some((p) => p.z === 30) ? 25 : 60
      return new Map([['e', line([at(340, 90), at(200, 90), at(200, leaves), at(170, leaves), at(170, 2), at(200, 2), at(200, 0), at(60, 0)], TEXT_FROM_A)]])
    }
    expect(reversedInPlace(doc, ['e'], walk).get('e')?.waypoints).toEqual([
      { x: 200, z: 90 },
      { x: 200, z: 30 },
      { x: 200, z: 12.5 },
      { x: 200, z: 0 },
    ])
  })

  it('takes a bend point the connector has on that stretch before the point halfway', () => {
    const doc = drawing({ routing: 'orthogonal', waypoints: [{ x: 200, z: 40 }, { x: 230, z: 70 }] })
    expect(reversedInPlace(doc, ['e'], router((waypoints) => waypoints.length === 3 && inTheRoom(waypoints), ROUND_THE_ROOM)).get('e')?.waypoints).toEqual([
      { x: 200, z: 90 },
      { x: 200, z: 40 },
      { x: 200, z: 0 },
    ])
  })

  it('answers the plain turn where no bend points hold the line, after asking the router a bounded number of times', () => {
    const doc = drawing({ routing: 'orthogonal', waypoints: [{ x: 230, z: 70 }], label: 'passed' })
    let asked = 0
    const counted: DrawnLines = (document) => {
      asked++
      return router(() => false)(document)
    }
    expect(reversedInPlace(doc, ['e'], counted).get('e')).toEqual(reversedEdge(doc.edges.e))
    expect(asked).toBeLessThan(24)
  })

  it('turns a connector whose end leaves its side to the app on the side that end is drawn on, only where neither the plain turn nor bend points hold its line, and writes no spot that a file kept at such an end', () => {
    const doc = drawing({ routing: 'orthogonal', waypoints: [{ x: 200, z: 45 }] })
    doc.edges.e.source = { nodeId: 'a', side: 'e' }
    doc.edges.e.target = { nodeId: 'b', side: 'auto', offset: 0.5 }
    /** A router that chooses another side for the free end where the line starts at it, and says the sides it draws on. */
    const sided: DrawnLines = (asked) => {
      const e = asked.edges.e
      const stands = e.source.nodeId === 'a' || e.source.side === 'w'
      return new Map([['e', { ...line(e.source.nodeId === 'a' ? STOOD : stands ? STOOD.toReversed() : [at(340, 90), at(60, 90), at(60, 0)], at(200, 45)), sourceSide: 'e', targetSide: 'w' }]])
    }
    expect(reversedInPlace(doc, ['e'], sided).get('e')).toEqual({ source: { nodeId: 'b', side: 'w' }, target: { nodeId: 'a', side: 'e' }, waypoints: [{ x: 200, z: 45 }] })
    expect(sidesWritten(doc.edges.e, reversedInPlace(doc, ['e'], sided).get('e')!)).toEqual(['source'])
    // Where its corners hold the line with the end as it is, the end keeps its choice: the corners, and no side.
    const byCorners: DrawnLines = (asked) => {
      const e = asked.edges.e
      const walk = e.source.nodeId === 'a' ? STOOD : e.waypoints?.length === 2 ? STOOD.toReversed() : [at(340, 90), at(60, 90), at(60, 0)]
      return new Map([['e', { ...line(walk, at(200, 45)), sourceSide: 'e', targetSide: 'w' }]])
    }
    const held = reversedInPlace(doc, ['e'], byCorners).get('e')!
    expect(held).toEqual({ ...reversedEdge(doc.edges.e), waypoints: [{ x: 200, z: 90 }, { x: 200, z: 0 }] })
    expect(sidesWritten(doc.edges.e, held)).toEqual([])
    // Where the plain turn holds the line, the end keeps its choice.
    const holds: DrawnLines = (asked) => new Map([['e', { ...line(asked.edges.e.source.nodeId === 'a' ? STOOD : STOOD.toReversed(), at(200, 45)), sourceSide: 'e', targetSide: 'w' }]])
    expect(reversedInPlace(doc, ['e'], holds).get('e')).toEqual(reversedEdge(doc.edges.e))
  })

  it('is asked which connectors its turns do not leave on their line: one that no bend points hold, and none that stands', () => {
    const doc = drawing({ routing: 'orthogonal', waypoints: [{ x: 230, z: 70 }] })
    expect(leftTheirLine(doc, reversedInPlace(doc, ['e'], router(() => false)), router(() => false))).toEqual(['e'])
    const held = router((waypoints) => waypoints.length === 2)
    expect(leftTheirLine(doc, reversedInPlace(doc, ['e'], held), held)).toEqual([])
  })

  it('writes the place of a text that the app would put on the other of two equally long legs, so that it stands where it stood', () => {
    const doc = drawing({ routing: 'orthogonal', label: 'passed' })
    // The text stands 70 units along a path of 370; from the other end that is 300 of 370.
    expect(reversedInPlace(doc, ['e'], router(() => true)).get('e')).toEqual({ ...reversedEdge(doc.edges.e), labelAlong: 0.81081 })
  })

  it('writes no place for a text that the app puts where it stood', () => {
    const doc = drawing({ routing: 'orthogonal', label: 'passed' })
    const sameText: DrawnLines = (asked) => new Map([['e', line(asked.edges.e.source.nodeId === 'a' ? STOOD : STOOD.toReversed(), at(200, 45))]])
    expect(reversedInPlace(doc, ['e'], sameText).get('e')).toEqual(reversedEdge(doc.edges.e))
  })
})

describe('readOtherwise', () => {
  it('names the connectors that are another kind once one of them is turned, with what each was and is, and none whose kind a person set', () => {
    const doc = loadSample('ticket-to-pull-request')!
    const name = (id: string) => doc.nodes[id].label.replace(/\s+/g, ' ')
    const call = Object.values(doc.edges).find((edge) => name(edge.source.nodeId) === 'Coding agent' && name(edge.target.nodeId) === 'LLM gateway')!
    const set = Object.values(doc.edges).find((edge) => edge.label === 'clones')!
    const fresh = (edges: ArchDocument['edges']) => ({ ...doc, nodes: { ...doc.nodes }, edges })
    const turnedIn = (edge: EdgeItem) => fresh({ ...doc.edges, [edge.id]: turned(edge) })

    expect(readOtherwise(fresh({ ...doc.edges }), turnedIn(call))).toEqual([{ id: call.id, was: 'call', is: 'flow' }])
    expect(set.factory?.role).toBe('call')
    expect(readOtherwise(fresh({ ...doc.edges }), turnedIn(set))).toEqual([])
    expect(readOtherwise(fresh({ ...doc.edges }), fresh({ ...doc.edges }))).toEqual([])
  })
})
