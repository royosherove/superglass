import { beforeAll, describe, expect, it, vi } from 'vitest'
import type { ArchDocument } from '../model/types'
import { loadSample } from '../samples'
import { LAYOUT_NOT_CHECKED } from './check'
import { applyOps } from './ops'
import type { OpResult } from './ops'
import { SIDES_WORK_AT_MOST, sidesNotChosen } from './reroute'
import { tries } from './testing/ordersAside'
import { crowded, placesOf } from './testing/yard'

/**
 * What the choosings of sides were handed and what they left: the bound of each, how many connectors each did not
 * look at, and what each told, its first routes first and then every route tried. `dear`: how many steps the
 * router's count shows for each step that its searches take.
 */
const seen = vi.hoisted(() => ({ dear: 1, bounds: [] as number[], left: [] as number[], told: [] as number[][] }))

// The count of the router's steps is watched: with `dear` over 1 a small drawing tells what a very large one tells, by the same routes.
// The cures at the end of a layout turn connectors too, and have rows of their own (./layoutCures.test.ts): here nothing counts as arranged.
vi.mock('./layoutCures', async (importOriginal) => {
  const real = await importOriginal<typeof import('./layoutCures')>()
  return { ...real, curesOfLayout: ((doc, diagram, found, _arranged, steps) => real.curesOfLayout(doc, diagram, found, new Set(), steps)) satisfies typeof real.curesOfLayout }
})

vi.mock('../geometry/path', async (importOriginal) => {
  const real = await importOriginal<typeof import('../geometry/path')>()
  return { ...real, searchSteps: () => real.searchSteps() * seen.dear }
})

// What is held here is the choosing of sides: no tidy follows it, for there is no work left for one.
vi.mock('./connectorTidy', async (importOriginal) => ({ ...(await importOriginal<typeof import('./connectorTidy')>()), TIDY_WORK_AT_MOST: 0 }))

// So are the choosings of sides: each is the real one, handed what the layout hands it.
vi.mock('./reroute', async (importOriginal) => {
  const real = await importOriginal<typeof import('./reroute')>()
  const chooseSides: typeof real.chooseSides = (doc, content, only, told, workAtMost, left) => {
    const tellings: number[] = []
    seen.bounds.push(workAtMost ?? Infinity)
    seen.told.push(tellings)
    return real.chooseSides(doc, content, only, (units) => (tellings.push(units), told?.(units)), workAtMost, (connectors) => (seen.left.push(connectors), left?.(connectors)))
  }
  return { ...real, chooseSides }
})

// What is held here is the choosing of sides after an arrangement: no other order is tried.
vi.mock('./layoutOrders', async (real) => (await import('./testing/ordersAside')).ordersAside(await real()))
beforeAll(() => {
  tries.aside = true
})

interface Arranged {
  doc: ArchDocument
  result: OpResult
  warnings: string[]
  /** How many connectors the choosing after the arrangement did not look at, what its tries told, and the dearest of them. */
  notLookedAt: number
  tried: number
  dearest: number
}

/** One layout with "force" of 12 crowded shapes and 120 connectors, where a step of the router counts `dear` steps. */
function arranged(dear: number): Arranged {
  seen.dear = dear
  const { doc, results, warnings } = applyOps(crowded(12, 120), [{ op: 'layout', force: true }])
  const tries = seen.told[seen.told.length - 1].slice(1)
  return { doc, result: results[0], warnings, notLookedAt: seen.left[seen.left.length - 1], tried: tries.reduce((sum, units) => sum + units, 0), dearest: Math.max(...tries) }
}

/** The warnings of a batch that say that connectors were not looked at. */
const notLookedAt = (warnings: readonly string[]): string[] => warnings.filter((warning) => warning.includes('not looked at'))

describe('a layout whose choosing of sides ends at its bound of work', () => {
  /** The layout as it is where its choosing stays under the bound, and where the same tries tell four times the bound. */
  let whole: Arranged
  let ended: Arranged
  beforeAll(() => {
    whole = arranged(1)
    ended = arranged(Math.ceil((4 * SIDES_WORK_AT_MOST) / whole.tried))
  }, 60_000)

  it('is carried out: the shapes stand where the whole layout sets them, and the answer has the fields of every layout', () => {
    expect(ended.notLookedAt).toBeGreaterThan(0)
    expect(placesOf(ended.doc.nodes)).toEqual(placesOf(whole.doc.nodes))
    expect(Object.keys(ended.result)).toEqual(Object.keys(whole.result))
    expect(ended.result).toMatchObject({ op: 'layout', ids: (whole.result as { ids: string[] }).ids })
  })

  it('says once how many connectors were not looked at and what to do, before it says that the drawing was not checked to the end', () => {
    expect(notLookedAt(ended.warnings)).toEqual([`ops[0] (layout): ${sidesNotChosen(ended.notLookedAt)}`])
    const at = (words: string): number => ended.warnings.findIndex((warning) => warning.includes(words))
    expect(at(LAYOUT_NOT_CHECKED)).toBeGreaterThan(at('not looked at'))
  })

  it('gives sides to the connectors that it looked at, the sides of the whole layout, and leaves the others as they are', () => {
    const order = Object.keys(ended.doc.edges)
    const looked = order.length - ended.notLookedAt
    const sides = (doc: ArchDocument, ids: readonly string[]): string[] => ids.map((id) => `${doc.edges[id].source.side} > ${doc.edges[id].target.side}`)
    expect(sides(ended.doc, order.slice(0, looked))).toEqual(sides(whole.doc, order.slice(0, looked)))
    expect(new Set(sides(ended.doc, order.slice(looked)))).toEqual(new Set(['auto > auto']))
    const { rerouted } = whole.result as { rerouted: string[] }
    expect(ended.result).toMatchObject({ rerouted: rerouted.filter((id) => order.indexOf(id) < looked) })
    expect(rerouted.length).toBeGreaterThan((ended.result as { rerouted: string[] }).rerouted.length)
  })

  it('tells for its tries no more than the bound and the tries of one connector beyond it', () => {
    expect(ended.tried).toBeGreaterThanOrEqual(SIDES_WORK_AT_MOST)
    expect(ended.tried).toBeLessThan(SIDES_WORK_AT_MOST + (1 + 5 * 5) * ended.dearest)
  })

  it('leaves a connector that was not looked at to updateConnector: a side that is set after the layout stands', () => {
    const last = Object.keys(ended.doc.edges)[119]
    expect(ended.doc.edges[last].source.side).toBe('auto')
    const { doc } = applyOps(ended.doc, [{ op: 'updateConnector', connector: last, fromSide: 'n', toSide: 's' }])
    expect(doc.edges[last]).toMatchObject({ source: { side: 'n' }, target: { side: 's' } })
  })

  it('says no such thing where the choosing stays under the bound: every connector is looked at', () => {
    expect(whole.notLookedAt).toBe(0)
    expect(notLookedAt(whole.warnings)).toEqual([])
    expect(whole.warnings.some((warning) => warning.includes('the arrangement leaves'))).toBe(true)
  })

  it('hands every choosing the bound of one choosing', () => {
    expect(seen.bounds.length).toBeGreaterThan(0)
    expect(new Set(seen.bounds)).toEqual(new Set([SIDES_WORK_AT_MOST]))
  })
})

describe('a layout of several layers whose choosings of sides all end at their bound', () => {
  it('hands the two choosings of its count and the one after the arrangement the bound whole, and says once what the last one left', () => {
    const from = seen.left.length
    // So dear that a choosing ends after the first connector whose route goes round a shape.
    seen.dear = SIDES_WORK_AT_MOST
    const { warnings } = applyOps(loadSample('agent-platform-2027')!, [{ op: 'layout', force: true, direction: 'down' }])
    const left = seen.left.slice(from)
    expect(seen.bounds.slice(from)).toEqual([SIDES_WORK_AT_MOST, SIDES_WORK_AT_MOST, SIDES_WORK_AT_MOST])
    expect(Math.min(...left)).toBeGreaterThan(0)
    expect(notLookedAt(warnings)).toEqual([`ops[0] (layout): ${sidesNotChosen(left[2])}`])
  })
})
