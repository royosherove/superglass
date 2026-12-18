import { describe, expect, it } from 'vitest'
import type { ArchDocument, ID } from '../model/types'
import { threatsAndFixes } from '../samples/bikeShare/threats'
import { itByTheClock, quickestOf, steadyMs } from '../testing/time'
import { LEAST_TRUSTED_ON_TOP } from './crossings'
import { CHECK_CONCEPTS, CONTROL_MARK, checksOf, reachOf } from './reach'
import type { Reach, Reached } from './reach'
import { made } from './testing'
import type { Made } from './testing'

/** The reach of a shape that is there. */
function reach(doc: ArchDocument, shape: ID, way: Reach['way'] = 'from'): Reach {
  const answer = reachOf(doc, shape, way)
  if (!answer) throw new Error(`The shape ${shape} is not in the drawing.`)
  return answer
}

/** Shapes with their steps, as words: `b 1`, `c 2`. */
const stepped = (list: readonly Reached[]): string[] => list.map(({ shape, step }) => `${shape} ${step}`)

/** A drawing on one layer with these shapes in a row and a flow from each to the next. */
function row(...shapes: ID[]): Made {
  const d = made()
  shapes.forEach((id, at) => d.shape(id, 'ground', at * 300, 0))
  shapes.slice(1).forEach((id, at) => d.flow(shapes[at], id))
  return d
}

/** Makes a shape one that checks: the first concept of the list. */
const asCheck = (d: Made, shape: ID): void => {
  d.doc.nodes[shape].concept = CHECK_CONCEPTS[0]
}

/** Turns a flow into one that carries both ways: an arrow at each end. */
const bothWays = (d: Made, flow: ID): void => {
  d.doc.edges[flow].style = { ...d.doc.edges[flow].style, arrowStart: 'arrow', arrowEnd: 'arrow' }
}

describe('what can be reached from a shape', () => {
  it('each shape along the arrows with the fewest flows to it, and the flow that brought the reach there', () => {
    const { reached, stopped } = reach(row('a', 'b', 'c', 'd').doc, 'a')
    expect(reached).toEqual([
      { shape: 'b', step: 1, by: ['a>b'] },
      { shape: 'c', step: 2, by: ['b>c'] },
      { shape: 'd', step: 3, by: ['c>d'] },
    ])
    expect(stopped).toEqual([])
  })

  it('nothing behind the shape: a flow is not walked against its arrow', () => {
    expect(stepped(reach(row('a', 'b', 'c').doc, 'b').reached)).toEqual(['c 1'])
    expect(reach(row('a', 'b', 'c').doc, 'c').reached).toEqual([])
  })

  it('a flow with an arrow at each end is walked both ways', () => {
    const d = row('a', 'b', 'c')
    bothWays(d, 'a>b')
    expect(stepped(reach(d.doc, 'b').reached)).toEqual(['a 1', 'c 1'])
    expect(stepped(reach(d.doc, 'b', 'to').reached)).toEqual(['a 1'])
  })

  it('a line that carries nothing is not walked: an arrow at its start alone', () => {
    const d = row('a', 'b', 'c')
    d.doc.edges['b>c'].style = { ...d.doc.edges['b>c'].style, arrowStart: 'arrow', arrowEnd: 'none' }
    expect(stepped(reach(d.doc, 'a').reached)).toEqual(['b 1'])
    expect(reach(d.doc, 'c', 'to').reached).toEqual([])
  })

  it('a shape that two ways reach in the same steps names both flows; a longer way to it names none', () => {
    const d = row('a', 'b', 'd')
    d.shape('c', 'ground', 300, 300)
    d.shape('e', 'ground', 900, 0)
    d.flow('a', 'c')
    d.flow('c', 'd')
    d.flow('a', 'e')
    d.flow('d', 'e')
    expect(reach(d.doc, 'a').reached).toEqual([
      { shape: 'b', step: 1, by: ['a>b'] },
      { shape: 'c', step: 1, by: ['a>c'] },
      { shape: 'e', step: 1, by: ['a>e'] },
      { shape: 'd', step: 2, by: ['b>d', 'c>d'] },
    ])
  })

  it('a ring of flows ends: each shape once, and the flow that closes the ring is in no list', () => {
    const d = row('a', 'b', 'c')
    d.flow('c', 'a')
    d.flow('b', 'b')
    const { reached } = reach(d.doc, 'a')
    expect(reached).toEqual([
      { shape: 'b', step: 1, by: ['a>b'] },
      { shape: 'c', step: 2, by: ['b>c'] },
    ])
  })

  it('a shape that is not in the drawing has no reach, whatever word its id is', () => {
    const d = row('a', 'b')
    expect(reachOf(d.doc, 'gone', 'from')).toBeUndefined()
    expect(reachOf(d.doc, 'constructor', 'to')).toBeUndefined()
  })

  it('a connector with an end that is not there is left out', () => {
    const d = row('a', 'b')
    d.flow('b', 'constructor')
    d.flow('valueOf', 'a')
    expect(stepped(reach(d.doc, 'a').reached)).toEqual(['b 1'])
    expect(reach(d.doc, 'a', 'to').reached).toEqual([])
  })
})

describe('what can reach a shape', () => {
  it('the same against the arrows: who sends to it, in steps', () => {
    const d = row('a', 'b', 'c')
    d.shape('other', 'ground', 0, 300)
    d.flow('other', 'b')
    expect(reach(d.doc, 'c', 'to').reached).toEqual([
      { shape: 'b', step: 1, by: ['b>c'] },
      { shape: 'a', step: 2, by: ['a>b'] },
      { shape: 'other', step: 2, by: ['other>b'] },
    ])
  })
})

describe('where a check stops the reach', () => {
  it('a check on the only way is met and not passed: nothing behind it is reached', () => {
    const d = row('a', 'b', 'gate', 'c', 'd')
    asCheck(d, 'gate')
    const { reached, stopped } = reach(d.doc, 'a')
    expect(reached).toEqual([{ shape: 'b', step: 1, by: ['a>b'] }])
    expect(stopped).toEqual([{ shape: 'gate', step: 2, by: ['b>gate'] }])
  })

  it('a check that another way goes round stops its own way alone', () => {
    const d = row('a', 'gate', 'c')
    d.shape('side', 'ground', 300, 300)
    d.flow('a', 'side')
    d.flow('side', 'c')
    asCheck(d, 'gate')
    const { reached, stopped } = reach(d.doc, 'a')
    expect(reached).toEqual([
      { shape: 'side', step: 1, by: ['a>side'] },
      { shape: 'c', step: 2, by: ['side>c'] },
    ])
    expect(stepped(stopped)).toEqual(['gate 1'])
  })

  it('against the arrows a check is met and what stands before it is not reached through it', () => {
    const d = row('a', 'gate', 'b', 'store')
    asCheck(d, 'gate')
    const { reached, stopped } = reach(d.doc, 'store', 'to')
    expect(stepped(reached)).toEqual(['b 1'])
    expect(stopped).toEqual([{ shape: 'gate', step: 2, by: ['gate>b'] }])
  })

  it('the reach leaves the shape it begins at also where that shape is a check', () => {
    const d = row('gate', 'b', 'c')
    asCheck(d, 'gate')
    const { reached, stopped } = reach(d.doc, 'gate')
    expect(stepped(reached)).toEqual(['b 1', 'c 2'])
    expect(stopped).toEqual([])
  })

  it('every kind of the list checks, and no other kind does', () => {
    const d = made()
    for (const kind of [...CHECK_CONCEPTS, 'gateway', CONTROL_MARK]) d.doc.nodes[d.shape(kind, 'ground', 0, 0)].concept = kind
    d.shape('plain', 'ground', 0, 0)
    expect([...checksOf(d.doc)]).toEqual(['access-policy', 'identity', 'guardrail', 'approval-gate', 'net-firewall', 'egress-gateway'])
  })

  it('a shape checks where a Security control mark stands in its group, and the mark with it', () => {
    const d = row('a', 'service', 'c')
    d.doc.nodes[d.shape('mark', 'ground', 300, -100)].concept = CONTROL_MARK
    d.doc.nodes.mark.groupId = 'guarded'
    d.doc.nodes.service.groupId = 'guarded'
    expect([...checksOf(d.doc)].sort()).toEqual(['mark', 'service'])
    expect(stepped(reach(d.doc, 'a').stopped)).toEqual(['service 1'])
    expect(reach(d.doc, 'a').reached).toEqual([])
  })

  it('a mark of another layer that wears the same word is in another group: the shape checks nothing', () => {
    const d = made(['low', 'ground'])
    d.shape('service', 'ground', 0, 0)
    d.shape('beside', 'ground', 300, 0)
    d.doc.nodes[d.shape('mark', 'low', 0, 0)].concept = CONTROL_MARK
    d.shape('under', 'low', 300, 0)
    for (const id of ['service', 'beside', 'mark', 'under']) d.doc.nodes[id].groupId = 'word'
    expect([...checksOf(d.doc)].sort()).toEqual(['mark', 'under'])
  })

  it('an asset mark or an actor mark in a group makes no check', () => {
    const d = made()
    d.shape('service', 'ground', 0, 0)
    d.doc.nodes[d.shape('asset', 'ground', 0, -100)].concept = 'threat-asset'
    d.doc.nodes[d.shape('actor', 'ground', 0, 100)].concept = 'threat-actor'
    for (const id of ['service', 'asset', 'actor']) d.doc.nodes[id].groupId = 'marked'
    expect([...checksOf(d.doc)]).toEqual([])
  })
})

describe('how deep the reach gets', () => {
  /** Three levels, named from the lowest up, with one shape on each and a flow down from each to the next. */
  function storeys(): Made {
    const d = made(['data', 'services', 'outside'])
    d.shape('user', 'outside', 0, 0)
    d.shape('gateway', 'services', 0, 0)
    d.shape('store', 'data', 0, 0)
    d.flow('user', 'gateway')
    d.flow('gateway', 'store')
    return d
  }
  const mostTrusted = LEAST_TRUSTED_ON_TOP ? 'data' : 'outside'

  it('the deepest level is the level of most trust among the shape and what it reaches', () => {
    expect(reach(storeys().doc, 'user').deepest).toBe(mostTrusted)
    expect(reach(storeys().doc, 'store', 'to').deepest).toBe(mostTrusted)
    expect(reach(storeys().doc, 'store').deepest).toBe('data')
    expect(reach(storeys().doc, 'user', 'to').deepest).toBe('outside')
  })

  it('a check that was met is not counted: the reach got no deeper than the level before it', () => {
    const d = storeys()
    asCheck(d, 'gateway')
    expect(reach(d.doc, 'user').deepest).toBe('outside')
    d.doc.nodes.gateway.layerId = 'data'
    expect(reach(d.doc, 'user').deepest).toBe('outside')
  })

  it('nothing reached: the level of the shape itself', () => {
    expect(reach(storeys().doc, 'store')).toEqual({ shape: 'store', way: 'from', reached: [], stopped: [], deepest: 'data' })
  })
})

describe('the shipped example of threats and fixes', () => {
  const drawing = threatsAndFixes()
  const idOf = (name: string): ID => {
    const found = Object.values(drawing.nodes).filter((shape) => shape.label.replace('\n', ' ') === name)
    expect(found).toHaveLength(1)
    return found[0].id
  }
  const named = (list: readonly Reached[]): string[] => list.map(({ shape, step }) => `${drawing.nodes[shape].label.replace('\n', ' ')} ${step}`)

  it('from the rider the requests reach the database in four steps, and nothing stops them', () => {
    const { reached, stopped } = reach(drawing, idOf('Rider'))
    expect(named(reached)).toEqual(["Rider's app 1", 'Gateway 2', 'Rentals 3', 'Rentals database 4'])
    expect(stopped).toEqual([])
  })

  it('what can reach the database: the services, then the app and the dock, then the rider', () => {
    const { reached, stopped } = reach(drawing, idOf('Rentals database'), 'to')
    expect(named(reached)).toEqual(['Rentals 1', 'Gateway 2', "Rider's app 3", 'Dock 3', 'Rider 4'])
    expect(stopped).toEqual([])
  })

  it('a warning and a fix point at their thing with a line that carries nothing: neither reaches it, and no fix is a check on a way', () => {
    const fixes = Object.values(drawing.nodes).filter((shape) => shape.concept !== undefined && CHECK_CONCEPTS.includes(shape.concept))
    expect(fixes.map((shape) => shape.label.replace('\n', ' ')).sort()).toEqual(['A code works once', 'Only my rides'])
    for (const fix of fixes) expect(reach(drawing, fix.id).reached).toEqual([])
  })
})

describe('the cost of the reach', () => {
  /**
   * A drawing of so many shapes on three levels and as many flows: each shape sends to the next, so the whole
   * is one ring; every hundredth shape is a check unless none is asked for, and every fiftieth flow carries both ways.
   */
  function many(shapes: number, checks = true): ArchDocument {
    const d = made(['data', 'services', 'outside'])
    const layers = d.doc.layers.map((layer) => layer.id)
    for (let at = 0; at < shapes; at++) d.shape(`s${at}`, layers[at % 3], at * 10, 0)
    for (let at = 0; at < shapes; at++) {
      const flow = d.flow(`s${at}`, `s${(at + 1) % shapes}`)
      if (at % 50 === 24) bothWays(d, flow)
      if (checks && at % 100 === 99) asCheck(d, `s${at}`)
    }
    return d.doc
  }

  /** The same drawing with every shape and every connector behind a counter of how often one of its properties is read. */
  function counted(doc: ArchDocument): { doc: ArchDocument; reads: () => number } {
    let reads = 0
    const read = (target: object, key: string | symbol, receiver: unknown): unknown => {
      reads++
      return Reflect.get(target, key, receiver)
    }
    const watched = <T extends object>(entries: Record<ID, T>): Record<ID, T> =>
      Object.fromEntries(Object.entries(entries).map(([id, one]) => [id, new Proxy(one, { get: (target, key, receiver) => read(target, key, receiver) })]))
    return { doc: { ...doc, nodes: watched(doc.nodes), edges: watched(doc.edges) }, reads: () => reads }
  }

  it('20,000 shapes in one ring of 20,000 flows: the reach goes 99 steps to the first check and ends', () => {
    const { reached, stopped, deepest } = reach(many(20_000), 's0')
    expect(reached).toHaveLength(98)
    expect(stepped(stopped)).toEqual(['s99 99'])
    expect(deepest).toBe(LEAST_TRUSTED_ON_TOP ? 'data' : 'outside')
  })

  it('20,000 shapes with no check: every shape of the ring is reached once, the last after 19,999 steps', () => {
    const { reached } = reach(many(20_000, false), 's0')
    expect(reached).toHaveLength(19_999)
    expect(reached.at(-1)).toEqual({ shape: 's19999', step: 19_999, by: ['s19998>s19999'] })
  })

  it('a drawing of 20,000 shapes is read no more than ten times as often as one of 2,000', () => {
    const readsOf = (shapes: number): number => {
      const { doc, reads } = counted(many(shapes, false))
      expect(reach(doc, 's0').reached).toHaveLength(shapes - 1)
      return reads()
    }
    const [tenth, whole] = [readsOf(2_000), readsOf(20_000)]
    expect(whole).toBeLessThanOrEqual(tenth * 10)
  })

  // Measured on a machine of 64 processors, eight runs: 20,000 shapes in 55 to 94 ms, 2,000 in 2.7 to 5.6 ms, so 12 to 28
  // times (the small drawing fits the processor's own memory); 100,000 take 4 to 7 times what 20,000 take. A reading
  // that grew with the square of the drawing would take a hundred times.
  itByTheClock('20,000 shapes take under sixty times what 2,000 take', () => {
    const timeOf = (doc: ArchDocument, runs: number): number => quickestOf(runs, () => reachOf(doc, 's0', 'from'), steadyMs)
    const tenth = timeOf(many(2_000, false), 10)
    const whole = timeOf(many(20_000, false), 3)
    expect(whole).toBeLessThan(Math.max(tenth, 1) * 60)
  })
})
