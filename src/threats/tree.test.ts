import { describe, expect, it } from 'vitest'
import type { EdgeItem, ID, NodeItem } from '../model/types'
import { readTrees, STOPPED, TREE_ALL, TREE_ANY, TREE_STEP, WAYS_BOUND } from './tree'
import type { TreesRead } from './tree'

/**
 * The reading of an attack tree, on trees that these rows make by hand: a shape is its id, its name and its
 * kind, a connector its two ends.
 */

interface Sketch {
  nodes: Record<ID, NodeItem>
  edges: Record<ID, EdgeItem>
}

const sketch = (): Sketch => ({ nodes: {}, edges: {} })

/** A shape named by its id. No kind: a part of the system. */
function shape(on: Sketch, id: ID, concept?: string, state?: string): ID {
  on.nodes[id] = { id, label: id, kind: 'box', concept, state } as NodeItem
  return id
}

let lines = 0

function line(on: Sketch, from: ID, to: ID): void {
  lines += 1
  const id = `line-${lines}`
  on.edges[id] = { id, source: { nodeId: from, side: 'auto' }, target: { nodeId: to, side: 'auto' }, label: '' } as EdgeItem
}

/** A node with a line down to each node under it. */
function over(on: Sketch, concept: string, id: ID, under: readonly ID[]): ID {
  shape(on, id, concept)
  for (const child of under) line(on, id, child)
  return id
}

const step = (on: Sketch, id: ID, state?: string): ID => shape(on, id, TREE_STEP, state)
const all = (on: Sketch, id: ID, ...under: ID[]): ID => over(on, TREE_ALL, id, under)
const any = (on: Sketch, id: ID, ...under: ID[]): ID => over(on, TREE_ANY, id, under)

function read(on: Sketch): TreesRead {
  const reading = readTrees(on)
  if ('refused' in reading) throw new Error(reading.refused)
  return reading
}

const refusal = (on: Sketch): string | undefined => {
  const reading = readTrees(on)
  return 'refused' in reading ? reading.refused : undefined
}

const stop = (on: Sketch, id: ID, state: string = STOPPED): void => {
  on.nodes[id].state = state
}

/**
 * The first example as the plan words it: four rows, five gates of which one needs all, seven steps.
 * "Ride without paying" needs any of three; "Use another rider's account" needs both nodes under it.
 */
function rideWithoutPaying(): Sketch {
  const on = sketch()
  const force = any(on, 'Open the lock by force', step(on, 'Cut the lock'), step(on, 'Replay the unlock signal'))
  const second = any(on, 'Get past the second check', step(on, 'Take their phone'), step(on, 'Ask support to switch it off'))
  const account = all(on, "Use another rider's account", step(on, 'Learn their password'), second)
  const charge = any(on, 'Keep the ride off the bill', step(on, 'Pay with a card that is not theirs'), step(on, 'Dispute the charge'))
  any(on, 'Ride without paying', force, account, charge)
  return on
}

/** The second example: the same tree with five parts of the system, and from each step a line to the part it attacks. */
const STRIKES: Readonly<Record<ID, ID>> = {
  'Cut the lock': 'Lock',
  'Replay the unlock signal': 'Lock',
  'Take their phone': 'App',
  'Ask support to switch it off': 'Support desk',
  'Learn their password': 'Accounts',
  'Pay with a card that is not theirs': 'Payments',
  'Dispute the charge': 'Payments',
}

function treeOverTheSystem(): Sketch {
  const on = rideWithoutPaying()
  for (const part of new Set(Object.values(STRIKES))) shape(on, part)
  for (const [from, part] of Object.entries(STRIKES)) line(on, from, part)
  return on
}

describe('the first example, an attack tree', () => {
  it('is one tree of twelve nodes under its goal, each node after every node over it', () => {
    const { trees, under, reads } = read(rideWithoutPaying())
    expect(trees.map((tree) => tree.goal)).toEqual(['Ride without paying'])
    const [tree] = trees
    expect(tree.nodes).toHaveLength(12)
    expect(tree.nodes[0]).toBe('Ride without paying')
    for (const [upper, lower] of under) for (const id of lower) expect(tree.nodes.indexOf(upper)).toBeLessThan(tree.nodes.indexOf(id))
    expect(under.get('Ride without paying')).toEqual(['Open the lock by force', "Use another rider's account", 'Keep the ride off the bill'])
    const count = (as: string): number => [...reads.values()].filter((read) => read === as).length
    expect({ all: count('all'), any: count('any'), step: count('step') }).toEqual({ all: 1, any: 4, step: 7 })
  })

  it('has every node open and six ways to the goal: two, two and two', () => {
    const { trees, open, stopped } = read(rideWithoutPaying())
    expect(open.size).toBe(12)
    expect(stopped.size).toBe(0)
    expect(trees[0].ways).toBe(6)
  })

  it('with one step of the node that needs all stopped: that node is closed, the node beside the step stays open, four ways are left', () => {
    const on = rideWithoutPaying()
    stop(on, 'Learn their password')
    const { trees, open, stopped } = read(on)
    expect([...stopped]).toEqual(['Learn their password'])
    expect(trees[0].nodes.filter((id) => !open.has(id))).toEqual(["Use another rider's account", 'Learn their password'])
    expect(open.has('Get past the second check')).toBe(true)
    expect(trees[0].ways).toBe(4)
  })

  it('with every step stopped but one the goal is still reached, by one way; with that one stopped too, by none', () => {
    const on = rideWithoutPaying()
    for (const id of Object.keys(STRIKES)) if (id !== 'Dispute the charge') stop(on, id)
    expect(read(on).open.has('Ride without paying')).toBe(true)
    expect(read(on).trees[0].ways).toBe(1)
    stop(on, 'Dispute the charge')
    expect(read(on).open.size).toBe(0)
    expect(read(on).trees[0].ways).toBe(0)
  })
})

describe('the second example, the tree over the system', () => {
  it('says the part that each step attacks, and no node of the tree is a part', () => {
    const { attacks, trees } = read(treeOverTheSystem())
    expect(Object.fromEntries([...attacks].map(([from, parts]) => [from, parts[0]]))).toEqual(STRIKES)
    for (const parts of attacks.values()) expect(parts).toHaveLength(1)
    expect(trees).toHaveLength(1)
    expect(trees[0].nodes).toHaveLength(12)
    expect(trees[0].ways).toBe(6)
  })

  it('says the steps that strike a part', () => {
    const { strikes } = read(treeOverTheSystem())
    expect(strikes.get('Lock')).toEqual(['Cut the lock', 'Replay the unlock signal'])
    expect(strikes.get('Payments')).toEqual(['Pay with a card that is not theirs', 'Dispute the charge'])
    expect(strikes.get('Support desk')).toEqual(['Ask support to switch it off'])
    expect([...strikes.keys()].sort()).toEqual(['Accounts', 'App', 'Lock', 'Payments', 'Support desk'])
  })

  it('reads a line as an attack only from a node to a part: not from a part to a node, not between two parts, and two lines to one part once', () => {
    const on = sketch()
    any(on, 'Goal', step(on, 'Step'))
    shape(on, 'Gateway')
    shape(on, 'Store')
    line(on, 'Gateway', 'Step')
    line(on, 'Gateway', 'Store')
    expect(read(on).attacks.size).toBe(0)
    expect(read(on).strikes.size).toBe(0)
    line(on, 'Step', 'Store')
    line(on, 'Step', 'Store')
    line(on, 'Goal', 'Gateway')
    expect([...read(on).attacks]).toEqual([['Step', ['Store']], ['Goal', ['Gateway']]])
    expect([...read(on).strikes]).toEqual([['Store', ['Step']], ['Gateway', ['Goal']]])
  })
})

describe('all, any and stopped', () => {
  it('a node that needs all is closed by one stopped child', () => {
    const on = sketch()
    all(on, 'Goal', step(on, 'A'), step(on, 'B', STOPPED), step(on, 'C'))
    const { open, trees } = read(on)
    expect([...open].sort()).toEqual(['A', 'C'])
    expect(trees[0].ways).toBe(0)
  })

  it('a node that needs all, with every child open, is reached by one way that holds them all', () => {
    const on = sketch()
    all(on, 'Goal', step(on, 'A'), step(on, 'B'), step(on, 'C'))
    expect(read(on).open.has('Goal')).toBe(true)
    expect(read(on).trees[0].ways).toBe(1)
  })

  it('a node that needs any is open by one open child', () => {
    const on = sketch()
    any(on, 'Goal', step(on, 'A', STOPPED), step(on, 'B'), step(on, 'C', STOPPED))
    const { open, trees } = read(on)
    expect([...open].sort()).toEqual(['B', 'Goal'])
    expect(trees[0].ways).toBe(1)
  })

  it.each(['stopped', 'Stopped', ' STOPPED ', 'StOpPeD'])('the state %j stops a step', (state) => {
    const on = sketch()
    any(on, 'Goal', step(on, 'A', state))
    expect(read(on).stopped.has('A')).toBe(true)
    expect(read(on).open.size).toBe(0)
  })

  it.each(['tested', 'not stopped', 'stopped?', 'open'])('the state %j stops nothing', (state) => {
    const on = sketch()
    any(on, 'Goal', step(on, 'A', state))
    expect(read(on).stopped.size).toBe(0)
    expect(read(on).open.size).toBe(2)
  })

  it('a stopped node with open steps under it is closed, and the steps under it stay open', () => {
    const on = sketch()
    any(on, 'Goal', any(on, 'Half', step(on, 'A'), step(on, 'B')), step(on, 'C'))
    stop(on, 'Half')
    const { open, trees } = read(on)
    expect([...open].sort()).toEqual(['A', 'B', 'C', 'Goal'])
    expect(trees[0].ways).toBe(1)
  })

  it('a node with nothing under it is a step whatever its kind: open until it is stopped', () => {
    const on = sketch()
    any(on, 'Goal', all(on, 'Bare all'), any(on, 'Bare any'))
    const first = read(on)
    expect([first.reads.get('Bare all'), first.reads.get('Bare any')]).toEqual(['step', 'step'])
    expect(first.open.size).toBe(3)
    expect(first.trees[0].ways).toBe(2)
    stop(on, 'Bare all')
    expect(read(on).trees[0].ways).toBe(1)
  })

  it('a step with nodes under it needs any of them', () => {
    const on = sketch()
    step(on, 'Top')
    line(on, 'Top', step(on, 'A', STOPPED))
    line(on, 'Top', step(on, 'B'))
    const first = read(on)
    expect(first.reads.get('Top')).toBe('any')
    expect(first.trees.map((tree) => [tree.goal, tree.ways])).toEqual([['Top', 1]])
    stop(on, 'B')
    expect(read(on).open.size).toBe(0)
  })
})

describe('the lines of a tree', () => {
  it('a line drawn from a step up to its node hangs the step under the node', () => {
    const on = sketch()
    shape(on, 'Goal', TREE_ALL)
    line(on, step(on, 'A'), 'Goal')
    line(on, 'Goal', step(on, 'B'))
    const { trees, under, over: parents } = read(on)
    expect(trees.map((tree) => tree.goal)).toEqual(['Goal'])
    expect(under.get('Goal')).toEqual(['A', 'B'])
    expect(parents.get('A')).toEqual(['Goal'])
    expect(trees[0].ways).toBe(1)
  })

  it('two lines between the same two nodes are one', () => {
    const on = sketch()
    any(on, 'Goal', step(on, 'A'))
    line(on, 'Goal', 'A')
    expect(read(on).under.get('Goal')).toEqual(['A'])
    expect(read(on).trees[0].ways).toBe(1)
  })

  it('a line to a shape that is not in the drawing, and a shape named as a property of every object, are read without a fault', () => {
    const on = sketch()
    any(on, 'constructor', step(on, 'valueOf'), step(on, 'toString'))
    line(on, 'constructor', 'gone')
    line(on, 'gone', 'toString')
    const { trees, attacks } = read(on)
    expect(trees).toEqual([{ goal: 'constructor', nodes: ['constructor', 'valueOf', 'toString'], ways: 2 }])
    expect(attacks.size).toBe(0)
  })

  it('a drawing with no node of a tree has no trees, and a node alone is a tree of one', () => {
    const on = sketch()
    shape(on, 'Gateway')
    line(on, 'Gateway', shape(on, 'Store'))
    expect(read(on).trees).toEqual([])
    step(on, 'Alone')
    expect(read(on).trees).toEqual([{ goal: 'Alone', nodes: ['Alone'], ways: 1 }])
  })
})

describe('a step under two parents', () => {
  it('is in the tree once and is counted once: two smallest sets, not four choices', () => {
    const on = sketch()
    const shared = step(on, 'Shared')
    all(on, 'Goal', any(on, 'Left', shared, step(on, 'B')), any(on, 'Right', shared, step(on, 'C')))
    const { trees, over: parents } = read(on)
    expect(trees[0].nodes.filter((id) => id === 'Shared')).toHaveLength(1)
    expect(parents.get('Shared')).toEqual(['Left', 'Right'])
    // "Shared" alone, or "B" with "C". "Shared" with "B" holds the first and is no way of its own.
    expect(trees[0].ways).toBe(2)
  })

  it('stopped, it closes both ways through it', () => {
    const on = sketch()
    const shared = step(on, 'Shared', STOPPED)
    all(on, 'Goal', any(on, 'Left', shared, step(on, 'B')), any(on, 'Right', shared, step(on, 'C')))
    expect(read(on).trees[0].ways).toBe(1)
    stop(on, 'B')
    expect(read(on).open.has('Goal')).toBe(false)
    expect(read(on).trees[0].ways).toBe(0)
  })

  it('under two goals it is in both trees', () => {
    const on = sketch()
    const shared = step(on, 'Shared')
    any(on, 'First goal', shared, step(on, 'A'))
    all(on, 'Second goal', shared, step(on, 'B'))
    expect(read(on).trees).toEqual([
      { goal: 'First goal', nodes: ['First goal', 'A', 'Shared'], ways: 2 },
      { goal: 'Second goal', nodes: ['Second goal', 'Shared', 'B'], ways: 1 },
    ])
  })
})

describe('a ring is refused in a sentence', () => {
  it('two nodes that stand under each other', () => {
    const on = sketch()
    any(on, 'Get in', any(on, 'Pick the lock', step(on, 'Find a pick')))
    line(on, 'Pick the lock', 'Get in')
    expect(refusal(on)).toBe('"Pick the lock" stands under itself by way of "Get in", so no attack tree can be read here.')
  })

  it('a node with a line to itself', () => {
    const on = sketch()
    any(on, 'Goal', step(on, 'Again'))
    line(on, 'Again', 'Again')
    expect(refusal(on)).toBe('"Again" has a line to itself, so no attack tree can be read here.')
  })

  it('a ring of four under a goal, said with its count; the node under the ring is not named, though it is the first shape of the drawing', () => {
    const on = sketch()
    const below = any(on, 'D', step(on, 'Under the ring'))
    any(on, 'Goal', any(on, 'A', any(on, 'B', any(on, 'C', below))))
    line(on, 'D', 'A')
    expect(Object.keys(on.nodes)[0]).toBe('Under the ring')
    expect(refusal(on)).toBe('"D" stands under itself by way of 3 other nodes, so no attack tree can be read here.')
  })

  it('quotes a long name cut to forty characters and a name of several lines on one', () => {
    const on = sketch()
    const long = 'A name that goes on and on and on and on and on'
    any(on, 'B', any(on, long))
    line(on, long, 'B')
    on.nodes.B.label = 'two\nlines'
    expect(refusal(on)).toBe('"A name that goes on and on and on and on" stands under itself by way of "two lines", so no attack tree can be read here.')
  })

  it('a ring beside a sound tree refuses the whole reading', () => {
    const on = rideWithoutPaying()
    any(on, 'Y', any(on, 'X'))
    line(on, 'X', 'Y')
    expect(refusal(on)).toBe('"X" stands under itself by way of "Y", so no attack tree can be read here.')
  })
})

describe('the bounds', () => {
  /** A goal that needs all of `gates` nodes, each of which needs any of two steps of its own: two to the power of `gates` ways. */
  function doubling(gates: number): Sketch {
    const on = sketch()
    const pairs = Array.from({ length: gates }, (_, at) => any(on, `any-${at}`, step(on, `a-${at}`), step(on, `b-${at}`)))
    all(on, 'Goal', ...pairs)
    return on
  }

  it('counts 512 ways and does not count 2,048: the goal is reached and the ways are null', () => {
    expect(read(doubling(9)).trees[0].ways).toBe(512)
    expect(2 ** 11).toBeGreaterThan(WAYS_BOUND)
    const past = read(doubling(11))
    expect(past.open.has('Goal')).toBe(true)
    expect(past.trees[0].ways).toBeNull()
  })

  it('past the bound a closed goal still has no way, said as 0', () => {
    const on = doubling(11)
    stop(on, 'a-3')
    stop(on, 'b-3')
    const { open, trees } = read(on)
    expect(open.has('Goal')).toBe(false)
    expect(trees[0].ways).toBe(0)
  })

  it('counts a thousand steps under one node, and not a thousand and one', () => {
    const wide = (steps: number): Sketch => {
      const on = sketch()
      any(on, 'Goal', ...Array.from({ length: steps }, (_, at) => step(on, `s-${at}`)))
      return on
    }
    expect(read(wide(WAYS_BOUND)).trees[0].ways).toBe(WAYS_BOUND)
    expect(read(wide(WAYS_BOUND + 1)).trees[0].ways).toBeNull()
  })

  it('stops counting where the work passes its bound: a ladder whose one way holds a step of every rung', () => {
    /** Every rung needs a step of its own and the rung under it: one way, a step longer at every rung. */
    const ladder = (rungs: number): Sketch => {
      const on = sketch()
      let below = step(on, 'foot')
      for (let at = 0; at < rungs; at += 1) below = all(on, `rung-${at}`, step(on, `step-${at}`), below)
      return on
    }
    expect(read(ladder(500)).trees[0].ways).toBe(1)
    const past = read(ladder(2_000))
    expect(past.open.has('rung-1999')).toBe(true)
    expect(past.trees[0].ways).toBeNull()
  })

  it('reads a chain of twenty thousand nodes, one under the other', () => {
    const on = sketch()
    let below = step(on, 'step')
    for (let at = 0; at < 20_000; at += 1) below = any(on, `any-${at}`, below)
    const { trees, open } = read(on)
    expect(trees).toHaveLength(1)
    expect(trees[0].goal).toBe('any-19999')
    expect(trees[0].nodes).toHaveLength(20_001)
    expect(open.size).toBe(20_001)
    expect(trees[0].ways).toBe(1)
  })
})
