import { describe, expect, it } from 'vitest'
import { createNode } from '../../model/defaults'
import { budget } from '../../model/testing/sankeys'
import type { ArchDocument } from '../../model/types'
import { parseDocument } from '../../model/validate'
import { loadSample } from '../../samples'
import { itByTheClock, quickestOf } from '../../testing/time'
import { sankeyBesideCounted, walksForABar } from '../testing/sankeyCounted'
import { renderSvg } from '../svg'
import { buildFlatDiagram } from './build'

/**
 * The work that a Sankey takes in a flat drawing, and the clock that it asks: `whileWorking` is asked around
 * each step that the stage does for a Sankey, and no step of the flat drawing walks the list of shapes once a
 * bar or once an end of a band. The drawings here are as a file gives them: their list of shapes can still be
 * written.
 */

const STOP = new Error('stop here')
const EXAMPLES = ['household-budget', 'energy-balance', 'shop-funnel', 'agent-run-tokens']

/** How often the list of shapes of a drawing is walked at the most between two askings of the clock while its flat drawing is laid. */
function mostWalksBetweenAskings(bands: boolean): number {
  const { doc, read } = sankeyBesideCounted(30)
  let before = 0
  let most = 0
  const whileWorking = (): void => {
    most = Math.max(most, read() - before)
    before = read()
  }
  buildFlatDiagram(doc, { bands, whileWorking })
  return most
}

/** How often the flat drawing with bands asks the clock. */
function asked(doc: ArchDocument): number {
  let times = 0
  buildFlatDiagram(doc, { bands: true, whileWorking: () => void times++ })
  return times
}

/** A drawing as a file gives it: read from its text, with `plain` more shapes beside what it holds. */
function fromAFile(doc: ArchDocument, plain: number): ArchDocument {
  for (let nth = 0; nth < plain; nth++) doc.nodes[`plain-${nth}`] = createNode({ id: `plain-${nth}`, layerId: doc.layers[0].id, x: 4000 + (nth % 50) * 200, z: Math.floor(nth / 50) * 120, label: `Plain ${nth}` })
  return parseDocument(JSON.parse(JSON.stringify(doc))).doc
}

describe('the bands of a Sankey in a flat drawing: the work and the clock', () => {
  it('walks the list of shapes no oftener for more bars, with bands and with the bands as connectors', async () => {
    expect(await walksForABar((doc) => buildFlatDiagram(doc, { bands: true }))).toBe(0)
    expect(await walksForABar(buildFlatDiagram)).toBe(0)
  })

  it('leaves the drawing of the caller as it was: its list of shapes is the same list, can still be written and holds what it held', () => {
    const doc = fromAFile(budget(), 3)
    const { nodes } = doc
    const before = structuredClone(doc)
    buildFlatDiagram(doc, { bands: true, states: true })
    renderSvg(doc, { embedFont: false })
    expect(doc.nodes).toBe(nodes)
    expect(Object.isFrozen(doc.nodes)).toBe(false)
    expect(doc).toEqual(before)
  })

  it('walks the list of shapes between two askings of the clock no oftener with bands than without', () => {
    expect(mostWalksBetweenAskings(true)).toBeLessThanOrEqual(mostWalksBetweenAskings(false))
  })

  it('asks before a Sankey is laid out, around each step of its bands, at each band, once a bar or oftener while its words are measured and at the words of each bar', () => {
    const doc = budget()
    const bars = Object.keys(doc.nodes).length
    const bands = Object.keys(doc.edges).length
    const withoutSankey = { ...doc, sankeys: {} }
    // Without the Sankey: once a shape and three times a connector by the router and once where it is laid.
    expect(asked(withoutSankey)).toBe(bars + 4 * bands)
    // With it: once a shape; for a band where the connectors are passed, once by the router and where the band is laid; for the Sankey before it is
    // laid out for its members and for the page, before and after its bands are asked and before its words are; and at the words of each bar.
    // And each time the stage takes up the list of shapes while it measures the words: once a bar at the least.
    expect(asked(doc)).toBeGreaterThanOrEqual(bars + 3 * bands + 5 + bars + bars)
  })

  it('ends with what the clock throws at any of its askings', () => {
    const doc = budget()
    for (let at = 1; at <= asked(doc); at++) {
      let times = 0
      const whileWorking = (): void => {
        if (++times === at) throw STOP
      }
      expect(() => buildFlatDiagram(doc, { bands: true, whileWorking })).toThrow(STOP)
      expect(times).toBe(at)
    }
  })

  it.each(EXAMPLES)('%s: the file of a drawing read from a file is the file of the drawing as the app holds it', (id) => {
    const held = loadSample(id)
    const read = parseDocument(JSON.parse(JSON.stringify(held))).doc
    expect(Object.isFrozen(read.nodes)).toBe(false)
    const frozen = { ...read, nodes: Object.freeze({ ...read.nodes }) }
    expect(renderSvg(read, { embedFont: false }).svg).toBe(renderSvg(frozen, { embedFont: false }).svg)
    expect(buildFlatDiagram(read, { bands: true, states: true })).toEqual(buildFlatDiagram(frozen, { bands: true, states: true }))
  })

  itByTheClock('a drawing from a file is laid with bands within two and a half times the time of the same drawing as the app holds it, by a clock that refuses at an asking as the server does', () => {
    // Each drawing is read anew, so that nothing is remembered of a run before.
    const drawings = Array.from({ length: 4 }, () => fromAFile(sankeyBesideCounted(400).doc, 1600))
    const bound = 2.5 * quickestOf(3, (run) => buildFlatDiagram({ ...drawings[run], nodes: Object.freeze({ ...drawings[run].nodes }) }, { bands: true, states: true }))
    let began: number | undefined
    const whileWorking = (): void => {
      began ??= performance.now()
      if (performance.now() - began > bound) throw STOP
    }
    // The server asks once more when the drawing is laid.
    expect(() => {
      buildFlatDiagram(drawings[3], { bands: true, states: true, whileWorking })
      whileWorking()
    }).not.toThrow()
  })
})
