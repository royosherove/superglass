import { beforeEach, describe, expect, it, vi } from 'vitest'
import { factoryGraph, openScenario, useRun } from '../../../../factory'
import { triedRows } from '../../../../factory/bottleneck'
import type { Tried } from '../../../../factory/bottleneck'
import { lineAtReviewer } from '../../../../factory/waits/testkit'
import { useDoc } from '../../../../store/docStore'
import { initialBottleneck, keptFor, useBottleneck } from '../store'
import { triedWithDrawing } from './rows'

/*
 * The rows the dock "Tried" reads (ai-factory-toc.md, T3.5): the pure half's
 * `triedRows`, handed the scenario in hand, the runtime's trail, what the view's store kept AND the drawing, so
 * that a round before is named by its changes in words. What `triedRows` makes of them is its seat's, held by
 * its own tests: here it is watched for what it is handed.
 */

vi.mock('../../../../factory/bottleneck', async (original) => ({ ...(await original<typeof import('../../../../factory/bottleneck')>()), triedRows: vi.fn((): Tried[] => []) }))

const initialRun = useRun.getState()

beforeEach(() => {
  useDoc.getState().setDocument(lineAtReviewer().doc)
  useRun.setState(initialRun, true)
  useBottleneck.setState(initialBottleneck())
  vi.mocked(triedRows).mockReset().mockImplementation(() => [])
})

describe('the rows of the dock', () => {
  it('are `triedRows` of the scenario in hand, the trail, what was kept and the drawing', () => {
    const rows: Tried[] = [{ whatIf: null, name: 'No what-if', play: null, by: null, totals: null, constraint: null, before: null, trial: false }]
    vi.mocked(triedRows).mockReturnValue(rows)
    expect(triedWithDrawing()).toBe(rows)
    const scenario = openScenario()
    expect(vi.mocked(triedRows)).toHaveBeenLastCalledWith(scenario, useRun.getState().tried, keptFor(useBottleneck.getState(), scenario.id), factoryGraph())
    // The drawing is the fourth: without it a round before is named by what was kept, and two rounds may read one line.
    expect(vi.mocked(triedRows).mock.calls.at(-1)?.[3]).toBe(factoryGraph())
  })

  it('are asked once for the same four, and again when the trail is another', () => {
    triedWithDrawing()
    const asked = vi.mocked(triedRows).mock.calls.length
    triedWithDrawing()
    triedWithDrawing()
    expect(vi.mocked(triedRows).mock.calls.length).toBe(asked)
    useRun.setState({ tried: [] })
    triedWithDrawing()
    expect(vi.mocked(triedRows).mock.calls.length).toBe(asked + 1)
  })
})
