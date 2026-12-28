// @vitest-environment jsdom
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { drawnConnectors } from '../../../api/connectorCrossings'
import { applyOps } from '../../../api/ops'
import { market, TIDY_ALONE, wardedMarket } from '../../../api/testing/marketStalls'
import { reachableEdges } from '../../../commands/context'
import { registerAllCommands } from '../../../commands/defs'
import { doc, resetApp } from '../../../commands/defs/testkit'
import { runCommand } from '../../../commands/registry'
import type { ArchDocument } from '../../../model/types'
import { serializeDocument } from '../../../model/validate'
import { loadSample } from '../../../samples'
import { useUI } from '../../../store/uiStore'

vi.mock('../../../export', async () => (await import('../../../commands/defs/standIns')).exportStandIn())
vi.mock('../../../persistence', async () => (await import('../../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../../scene/layerMotion/seen', () => ({ stageSeen: () => null }))

/**
 * "Tidy the connectors" pressed with nothing selected, and the operation `layout` with "connectorsOnly": the
 * drawing that each leaves is written to the same bytes, wherever a person reaches every drawn connector.
 */

beforeAll(() => registerAllCommands())

function example(id: string): ArchDocument {
  const sample = loadSample(id)
  if (!sample) throw new Error(`no example ${id}`)
  return sample
}

const DRAWINGS: [string, () => ArchDocument][] = [
  ['a seeded market', () => market(11, 12, 18)],
  ['a market with a zone and a locked stall', wardedMarket],
  ['the example ticket-to-pull-request', () => example('ticket-to-pull-request')],
  ['the example ai-software-factory', () => example('ai-software-factory')],
]

describe('the command by hand and the word of an agent', () => {
  it.each(DRAWINGS)('%s: a person reaches exactly the drawn connectors, and both tidies write the same bytes', (_name, make) => {
    const before = make()
    resetApp(structuredClone(before))
    expect(reachableEdges().map((edge) => edge.id).sort()).toEqual(drawnConnectors(doc()).map((edge) => edge.id).sort())
    const asItStood = serializeDocument(doc())
    runCommand('arrange.tidyConnectors')
    const byHand = serializeDocument(doc())
    expect(byHand).not.toBe(asItStood)
    expect(serializeDocument(applyOps(before, [TIDY_ALONE]).doc)).toBe(byHand)
  })
  it.each(DRAWINGS)('%s: with connectors selected the command writes the bytes of the operation that names them', (_name, make) => {
    const before = make()
    // Every third connector that has a pair of sides to choose.
    const named = drawnConnectors(before).filter((edge) => edge.source.nodeId !== edge.target.nodeId).filter((_, at) => at % 3 === 1).map((edge) => edge.id)
    expect(named.length).toBeGreaterThan(1)
    resetApp(structuredClone(before))
    const asItStood = serializeDocument(doc())
    useUI.getState().select({ nodeIds: [], edgeIds: named })
    runCommand('arrange.tidyConnectors')
    const byHand = serializeDocument(doc())
    expect(byHand).not.toBe(asItStood)
    expect(serializeDocument(applyOps(before, [{ ...TIDY_ALONE, connectors: named }]).doc)).toBe(byHand)
  })
})
