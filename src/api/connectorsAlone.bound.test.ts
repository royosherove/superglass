import { describe, expect, it } from 'vitest'
import { phasesFixtureMoved } from '../model/phasesFixture'
import type { ArchDocument } from '../model/types'
import { drawnConnectors } from './connectorCrossings'
import { tidyConnectorsAlone } from './connectorsAlone'
import { measureDrawing, planTidy, tidied } from './connectorTidy'
import { describeChanges } from './diff'
import { applyOps, BATCH_LAYOUT_WORK_AT_MOST, TOO_MUCH_ARRANGING } from './ops'
import { describeDocument } from './outline'
import { SIDES_WORK_AT_MOST } from './reroute'
import { market, TIDY_ALONE } from './testing/marketStalls'
import { crowded } from './testing/yard'

/**
 * `layout` with "connectorsOnly" at its bound of work and in the budget of a batch, on strange drawings, and in
 * the list of what changed. Every row counts work or compares drawings; none reads a clock. The two rows that
 * reach the true bounds have a bound of time of their own.
 */

const PROMISED = ['through', 'shared', 'label', 'crossings'] as const
/** The bound of time of a row that counts as much work as the true bounds hold. */
const HEAVY = 600_000

const tidy = (doc: ArchDocument) => {
  const applied = applyOps(doc, [TIDY_ALONE])
  return { doc: applied.doc, result: applied.results[0], warnings: applied.warnings }
}

describe('a tidy at the true bound of work', () => {
  it('ends early on a crowded drawing of 200 connectors, says so, and the drawing reads no worse by the four counts', () => {
    const drawing = crowded(40, 200)
    const { doc, result, warnings } = tidy(drawing)
    expect(result.say).toContain('It ended early at its bound of work')
    expect(result.say).toContain('updateConnector fromSide / toSide / waypoints')
    expect(result.rerouted?.length).toBeGreaterThan(0)
    expect(warnings).toEqual([])
    const was = measureDrawing(drawing)
    const is = measureDrawing(doc)
    for (const count of PROMISED) expect(is[count]).toBeLessThanOrEqual(was[count])
  }, HEAVY)

  it('tells the budget of a batch what the plan heard: tidies of one tidy drawing are refused at the place that the counts give', () => {
    const drawing = tidy(market(41, 20, 30)).doc
    let heard = 0
    const alone = tidyConnectorsAlone(drawing, SIDES_WORK_AT_MOST, (units) => (heard += units))
    expect(alone.changed).toEqual([])
    expect(heard).toBeGreaterThan(0)
    // A tidy begins while the work told so far is under the budget: the first that does not is the one refused.
    const refusedAt = Math.ceil(BATCH_LAYOUT_WORK_AT_MOST / heard)
    const batch = (count: number) => Array.from({ length: count }, () => TIDY_ALONE)
    // The place in the message says that every tidy before it was carried out.
    expect(() => applyOps(drawing, batch(refusedAt + 1))).toThrow(`ops[${refusedAt}] (layout): ${TOO_MUCH_ARRANGING}`)
  }, HEAVY)
})

describe('a tidy on strange drawings', () => {
  it('2,000 connectors between 40 shapes under a small bound: nothing is asked, and the sentence is one line of counts', () => {
    const drawing = crowded(40, 2_000)
    const { changed, counts, say } = tidyConnectorsAlone(drawing, 1)
    expect(changed).toEqual([])
    expect(counts).toMatchObject({ asked: 2_000, endedEarly: true, due: 2_000 })
    expect(say.length).toBeLessThanOrEqual(400)
    expect(say).not.toMatch(/[\n\r]/)
  })

  it('connectors called constructor and toString are tidied and named as every other', () => {
    const drawing = market(11, 12, 18)
    for (const [id, like] of [['constructor', 'ln0'], ['toString', 'ln3']]) drawing.edges[id] = { ...structuredClone(drawing.edges[like]), id }
    const plan = planTidy(drawing, drawnConnectors(drawing).map((edge) => edge.id), false)
    const { doc, result } = tidy(drawing)
    expect(doc.edges).toEqual(tidied(drawing, plan).edges)
    expect([...(result.rerouted ?? [])].sort()).toEqual(Object.keys(plan.edges).sort())
    expect(result.say).toMatch(/ of 20 connectors; /)
  })

  it('a connector may not be made under the name of the chain of an object, by connect as before', () => {
    const name = `${'_'.repeat(2)}proto${'_'.repeat(2)}`
    expect(() => applyOps(market(11, 12, 18), [{ op: 'connect', id: name, from: 'st0', to: 'st1' }])).toThrow(/\(connect\)/)
  })

  it('a label of 10,000 letters on a connector: the sentence holds no word of it and stays within its bound', () => {
    const drawing = market(11, 12, 18)
    drawing.edges.ln2.label = 'plum '.repeat(2_000)
    const { result } = tidy(drawing)
    expect(result.say).not.toContain('plum')
    expect(result.say?.length).toBeLessThanOrEqual(400)
  })

  it('a drawing in which a later phase draws a shape elsewhere is tidied on the places of its file, with no warning', () => {
    const drawing = phasesFixtureMoved()
    const plan = planTidy(drawing, drawnConnectors(drawing).map((edge) => edge.id), false)
    const { doc, result, warnings } = tidy(drawing)
    expect(doc.edges).toEqual(tidied(drawing, plan).edges)
    expect(doc.nodes).toEqual(drawing.nodes)
    expect([...(result.rerouted ?? [])].sort()).toEqual(Object.keys(plan.edges).sort())
    expect(warnings).toEqual([])
  })
})

describe('what the list of changes and the outline say after a tidy', () => {
  const before = market(11, 12, 18)
  const { doc, result } = tidy(before)

  it('the list says where connectors attach and whose bends changed, of the connectors that the answer names alone, and no shape', () => {
    const lines = describeChanges(before, doc, { limit: 1_000 })
    expect(lines.length).toBeGreaterThan(0)
    for (const line of lines) expect(line).toMatch(/^changed (where|the bends of) /)
    const named = new Set(lines.flatMap((line) => line.match(/\bln\d+\b/g) ?? []))
    for (const id of named) expect(result.rerouted).toContain(id)
  })

  it('the outline says the bends that are left on each connector', () => {
    const outline = describeDocument(doc)
    for (const edge of Object.values(doc.edges)) {
      const line = outline.split('\n').find((one) => one.includes(`(${edge.id}`)) ?? ''
      const bends = edge.waypoints?.length ?? 0
      if (bends > 0) expect(line).toContain(`${bends} ${bends === 1 ? 'bend' : 'bends'}`)
      else expect(line).not.toMatch(/\d+ bends?\b/)
    }
  })
})
