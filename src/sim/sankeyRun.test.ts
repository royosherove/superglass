import { describe, expect, it } from 'vitest'
import { withKept } from '../look/kept'
import { applyLook } from '../look/palette'
import type { Look } from '../look/palette'
import { isDark } from '../model/colors'
import { createEdge, createNode } from '../model/defaults'
import { SANKEY_RUN } from '../model/sankeyStyle'
import { BUDGET, budget, withSankeyOf, type Link } from '../model/testing/sankeys'
import type { ArchDocument, ID } from '../model/types'
import { autoList } from '../workMark/auto'
import { FlowEngine } from './engine'
import { flowLines, MOST_FLOWING } from './flowLines'
import { docOf } from './testkit'
import { buildTopology } from './topology'

/** How a run reads a Sankey: weights, rates, one speed and the colours, in the graph of the run alone. */

/** Every connector with a route of one length. */
const routesOf = (length: number) => ({ get: () => ({ length }) })

/** A new drawing whose one Sankey has these links. */
const drawingOf = (links: readonly Link[]): ArchDocument => withSankeyOf(docOf([]), links)

/** The budget on a drawing that lets 400 dots live, every band 220 long: checked by hand, one dot is 0.1. */
const budgetGraph = (doc: ArchDocument = budget()) => buildTopology(doc, routesOf(220))

/** The drawing with a line of shapes outside its Sankeys, the first sending 100 dots a second. */
function withPlainLine(doc: ArchDocument, ids: readonly ID[]): ArchDocument {
  ids.forEach((id, at) => {
    doc.nodes[id] = createNode({ id, layerId: doc.layers[0].id, x: 0, z: 0, ...(at === 0 ? { sim: { rate: 100 } } : {}) })
    if (at > 0) doc.edges[`${ids[at - 1]}-${id}`] = createEdge({ id: `${ids[at - 1]}-${id}`, source: ids[at - 1], target: id })
  })
  return doc
}

const frozen = <T>(value: T): T => {
  if (typeof value === 'object' && value !== null && !Object.isFrozen(value)) {
    Object.freeze(value)
    for (const inner of Object.values(value)) frozen(inner)
  }
  return value
}

describe('the bands of a Sankey in a run', () => {
  it('splits two bands of 2 and 4 million 1 to 2: a weight is a share of the largest amount, not the amount', () => {
    const graph = buildTopology(drawingOf([['a', 'b', 2e6], ['a', 'c', 4e6]]), routesOf(100))
    expect([graph.edges.get('e-a-b')!.weight, graph.edges.get('e-a-c')!.weight]).toEqual([SANKEY_RUN.weight / 2, SANKEY_RUN.weight])
  })

  it('takes the largest amount from every band of the Sankey, also one that does not play', () => {
    const doc = drawingOf([['a', 'b', 2], ['a', 'c', 8]])
    doc.edges['e-a-c'].flow = { enabled: false }
    const graph = buildTopology(doc, routesOf(100))
    expect([...graph.edges.keys()]).toEqual(['e-a-b'])
    expect(graph.edges.get('e-a-b')!.weight).toBe(SANKEY_RUN.weight / 4)
  })

  it('gives every band one speed and one dot size, whatever flow the band stores', () => {
    const doc = budget()
    doc.edges['e-Salary-Budget'].flow = { speed: 10, weight: 7, size: 50 }
    for (const edge of budgetGraph(doc).edges.values()) expect([edge.speed, edge.size]).toEqual([SANKEY_RUN.speed, SANKEY_RUN.dotRadius])
    expect(budgetGraph(doc).edges.get('e-Salary-Budget')!.weight).toBe(SANKEY_RUN.weight)
  })

  it('says in the graph which connectors are bands, so that the run can hold a bar to its amounts', () => {
    const graph = buildTopology(withPlainLine(drawingOf([['a', 'b', 2]]), ['p', 'q']), routesOf(100))
    expect([...graph.edges.values()].map((edge) => [edge.id, edge.band])).toEqual([['e-a-b', true], ['p-q', false]])
  })

  it('weighs nothing where every amount is nought, and divides by nothing', () => {
    const graph = buildTopology(drawingOf([['a', 'b', 0], ['a', 'c', 0]]), routesOf(100))
    expect([...graph.edges.values()].map((edge) => edge.weight)).toEqual([0, 0])
    expect(graph.sources).toEqual([])
    expect([...graph.nodes.values()].map((node) => node.rate)).toEqual([0, 0, 0])
  })

  it('leaves a plain connector of the same drawing its own flow', () => {
    const graph = budgetGraph(withPlainLine(budget(), ['p', 'q']))
    const plain = graph.edges.get('p-q')!
    expect([plain.speed, plain.weight, plain.size]).toEqual([240, 1, 6])
    expect(graph.nodes.get('p')!.rate).toBe(100)
    expect(graph.nodes.get('q')!.delay).toBe(0.3)
  })
})

describe('the bars of a Sankey in a run', () => {
  it('sends from a source bar in proportion to what leaves it: the budget by hand, one dot is 0.1', () => {
    const graph = budgetGraph()
    expect(graph.sources).toEqual(['Salary', 'Other'])
    expect(['Salary', 'Other', 'Budget'].map((bar) => graph.nodes.get(bar)!.rate)).toEqual([40, 10, 50])
  })

  it('sends nothing from a source bar of nought', () => {
    const graph = buildTopology(drawingOf([['a', 'b', 0], ['c', 'b', 5]]), routesOf(100))
    expect(graph.sources).toEqual(['c'])
    expect(graph.nodes.get('a')!.rate).toBe(0)
  })

  it('holds a dot for no time and shares what leaves a bar by weight, whatever the bar stores', () => {
    const doc = budget()
    doc.nodes.Budget.sim = { delay: 5, routing: 'all', rate: 99 }
    const bar = budgetGraph(doc).nodes.get('Budget')!
    expect([bar.delay, bar.routing, bar.rate]).toEqual([0, 'random', 50])
    for (const node of budgetGraph().nodes.values()) expect([node.delay, node.routing]).toEqual([0, 'random'])
  })

  it('never sends more than the most of one bar, and keeps the proportions under it', () => {
    const graph = buildTopology(drawingOf([['a', 'c', 9e14], ['b', 'c', 3e14]]), routesOf(1))
    const [a, b] = [graph.nodes.get('a')!.rate, graph.nodes.get('b')!.rate]
    expect(a).toBeLessThanOrEqual(SANKEY_RUN.dotsASecond)
    expect(a / b).toBeCloseTo(3, 9)
  })

  it('thins the dots of the Sankey by the dots that the other connectors keep alive', () => {
    // 100 dots a second down two connectors of 220 at 240 a second: 183 alive; the room left makes one dot 0.2.
    const graph = budgetGraph(withPlainLine(budget(), ['p', 'q', 'r']))
    expect(['Salary', 'Other'].map((bar) => graph.nodes.get(bar)!.rate)).toEqual([20, 5])
  })

  it('counts a connector that closes a ring of the other shapes once', () => {
    const doc = withPlainLine(budget(), ['p', 'q'])
    doc.edges['q-p'] = createEdge({ id: 'q-p', source: 'q', target: 'p' })
    doc.nodes.p.sim = { role: 'source', rate: 100 }
    expect(budgetGraph(doc).nodes.get('Salary')!.rate).toBe(20)
  })

  it('shares the room of the drawing evenly between two Sankeys', () => {
    const second = BUDGET.map(([from, to, value]): Link => [`${from}2`, `${to}2`, value])
    const graph = budgetGraph(withSankeyOf(budget(), second, 'sk2'))
    expect(['Salary', 'Salary2', 'Other', 'Other2'].map((bar) => graph.nodes.get(bar)!.rate)).toEqual([20, 20, 5, 5])
  })

  it('stores nothing: the drawing that played is the drawing as it was, and no bar has a mark', () => {
    const doc = frozen(budget())
    const before = JSON.stringify(doc)
    const graph = budgetGraph(doc)
    expect(JSON.stringify(doc)).toBe(before)
    expect([...graph.nodes.values()].map((node) => node.mark)).toEqual(Array.from({ length: graph.nodes.size }, () => null))
  })
})

describe('the colour of a dot of a Sankey', () => {
  const coloured = (theme: string, fills: Record<ID, string> = { Salary: '#FF6B63', Other: '#2fc55e' }): ArchDocument => {
    const doc = budget()
    doc.sankeys = { sk1: { ...doc.sankeys!.sk1, theme } }
    for (const [bar, fill] of Object.entries(fills)) doc.nodes[bar].style.fill = fill
    return doc
  }
  const autoOf = (doc: ArchDocument) => ['Salary', 'Other', 'Budget'].map((bar) => budgetGraph(doc).nodes.get(bar)!.auto)

  it('is the fill of its source bar under the drawing colours and under Pastel, as Auto gives a colour', () => {
    expect(autoOf(coloured('drawing'))).toEqual(['#ff6b63', '#2fc55e', null])
    expect(autoOf(coloured('pastel'))).toEqual(['#ff6b63', '#2fc55e', null])
  })

  it('is one of the colours of Auto, as before, under One colour and under By meaning', () => {
    for (const theme of ['one', 'meaning']) {
      const doc = coloured(theme)
      const [first, second] = autoList(isDark(doc.settings.background))
      expect(autoOf(doc)).toEqual([first.color, second.color, null])
    }
  })

  it('is the fill of a source bar that stands alone too', () => {
    const doc = drawingOf([['a', 'b', 1]])
    doc.nodes.a.style.fill = '#45b6ff'
    expect(buildTopology(doc, routesOf(100)).nodes.get('a')!.auto).toBe('#45b6ff')
  })

  it('has a line above the play bar for each source bar, in its fill and by its name, folded after the most as every list of colours', () => {
    const doc = coloured('drawing')
    expect(flowLines(doc.nodes, budgetGraph(doc), true).lines.map(({ name, color }) => [name, color])).toEqual([['Salary', '#ff6b63'], ['Other', '#2fc55e']])
    const many = drawingOf(Array.from({ length: MOST_FLOWING + 3 }, (_, at): Link => [`from${at}`, 'to', at + 1]))
    const folded = flowLines(many.nodes, buildTopology(many, routesOf(100)), true)
    expect([folded.lines.length, folded.more]).toEqual([MOST_FLOWING, 3])
  })

  it('gives way to a mark by hand on the bar', () => {
    const doc = coloured('drawing')
    doc.nodes.Salary.mark = { color: '#cc79a7' }
    const salary = budgetGraph(doc).nodes.get('Salary')!
    expect([salary.mark, salary.auto]).toEqual(['#cc79a7', null])
  })

  it('is a colour of Auto for a bar whose fill is no colour', () => {
    const doc = coloured('drawing', { Salary: 'no colour', Other: '#2fc55e' })
    const [first] = autoList(isDark(doc.settings.background))
    expect(autoOf(doc)).toEqual([first.color, '#2fc55e', null])
  })

  it('is the fill of its source bar as it was drawn where the whole drawing is in a look, in the line above the play bar too', () => {
    /** The drawing laid into a look, as the store lays it: the look is written beside the drawing. */
    const inLook = (look: Look): ArchDocument => {
      const turn = applyLook(coloured('drawing'), look)
      return { ...turn.doc, settings: withKept(turn.doc.settings, turn.kept) }
    }
    for (const look of ['dark', 'neon'] as const) {
      const doc = inLook(look)
      expect(autoOf(doc), look).toEqual(['#ff6b63', '#2fc55e', null])
      expect(flowLines(doc.nodes, budgetGraph(doc), true).lines.map(({ color }) => color), look).toEqual(['#ff6b63', '#2fc55e'])
    }
    // Neon stores a fill of its own in a bar: under it the fill that is stored is not the one that was drawn.
    expect(inLook('neon').nodes.Salary.style.fill).not.toBe('#FF6B63')
  })
})

describe('a seeded run of the budget', () => {
  it('carries dots to the end bars by their amounts, each dot in the fill of the source bar it left', () => {
    const doc = budget()
    doc.nodes.Salary.style.fill = '#ff6b63'
    doc.nodes.Other.style.fill = '#2fc55e'
    const engine = new FlowEngine()
    engine.setTopology(budgetGraph(doc))
    const worn = new Map<string, number>()
    // Two rounds of the Sankey, a hundredth of a second a step.
    for (let step = 0; step < 4000; step++) {
      engine.step(0.01)
      if (step % 100 === 99) for (const { color } of engine.packets) worn.set(color, (worn.get(color) ?? 0) + 1)
    }
    const ends = BUDGET.slice(2)
    const taken = ends.map(([, bar]) => engine.handledBy(bar))
    const all = taken.reduce((sum, count) => sum + count, 0)
    expect(all).toBeGreaterThan(1500)
    // The margin: a twentieth of all dots, several times what chance moves a share of 2,000 dots.
    ends.forEach(([, , amount], at) => expect(Math.abs(taken[at] / all - amount / 100)).toBeLessThan(0.05))
    expect([...worn.keys()].sort()).toEqual(['#2fc55e', '#ff6b63'])
    // Salary sends four dots for each one of Other.
    expect(worn.get('#ff6b63')! / worn.get('#2fc55e')!).toBeGreaterThan(3)
    expect(worn.get('#ff6b63')! / worn.get('#2fc55e')!).toBeLessThan(5)
  })
})
