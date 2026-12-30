import { describe, expect, it } from 'vitest'
import { bakeryStack, joinIn } from '../model/testing/bakeryStack'
import type { ArchDocument } from '../model/types'
import { checkReport } from './check'
import { planTidy } from './connectorTidy'
import { applyOps } from './ops'

/** The bakery with its shapes moved a little along the page and up to eight connectors more, dealt by a seed. */
function dealt(seed: number): ArchDocument {
  let state = seed
  const next = (most: number): number => {
    state = (state * 48271) % 2147483647
    return state % most
  }
  const doc = bakeryStack()
  const ids = Object.keys(doc.nodes)
  for (let nth = 0; nth < 8; nth++) {
    const [from, to] = [ids[next(ids.length)], ids[next(ids.length)]]
    if (from !== to && !doc.edges[`${from}-${to}`]) joinIn(doc, from, to)
  }
  for (const id of ids) doc.nodes[id].position.x += next(4) * 40
  return doc
}

const SEEDS = Array.from({ length: 60 }, (_, at) => at + 1)

/** How many things the check finds in each drawing before a tidy and after it. */
const found = SEEDS.map((seed) => {
  const doc = dealt(seed)
  const { doc: tidy } = applyOps(doc, [{ op: 'layout', connectorsOnly: true }])
  return { seed, before: checkReport(doc).findings.length, after: checkReport(tidy).findings.length }
})

describe('a tidy of a drawing that lays its layers apart in the flat view', () => {
  it('leaves the check no more to find', () => {
    expect(found.filter(({ before, after }) => after > before)).toEqual([])
  })

  it('takes things away that are found with the layers apart', () => {
    const sum = (of: 'before' | 'after'): number => found.reduce((all, one) => all + one[of], 0)
    expect(sum('after')).toBeLessThan(sum('before') / 2)
  })

  it('leaves a connector that it does not turn as the file has it, bend points and all', () => {
    const doc = bakeryStack()
    joinIn(doc, 'Stores1', 'Stores4')
    const bends = [{ x: 0, z: 100 }, { x: 300, z: 100 }]
    doc.edges['Stores1-Stores4'].waypoints = bends
    const { edges } = planTidy(doc, Object.keys(doc.edges), false)
    for (const turned of Object.values(edges)) expect(turned.waypoints ?? []).toEqual([])
    const { doc: tidy } = applyOps(doc, [{ op: 'layout', connectorsOnly: true, connectors: ['Shop1-Kitchen1'] }])
    expect(tidy.edges['Stores1-Stores4'].waypoints).toEqual(bends)
  })
})
