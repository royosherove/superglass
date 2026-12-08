// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import { factoryGraph, useRun } from '../../../factory'
import { findingsAtRest } from '../../../factory/advice'
import { gapsDoc } from '../../../factory/advice/testkit'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import '../build/index'
import { restLine, setRunsAsFactory } from './actions'
import { CHIP } from './words'

/**
 * What the window lists while a drawing is marked as not meant to run as a factory: the runtime's list, which
 * Build's dock and the strip's count read, follows the mark the moment it turns, both ways. The stores are the
 * real ones.
 */

/** The ids of the rows the dock lists and the strip counts. */
const listed = (): string[] => useRun.getState().advice.map((row) => row.id)

beforeEach(() => {
  useUI.setState({ appMode: 'factory', factoryView: 'build', selection: { nodeIds: [], edgeIds: [] }, scenarioId: null })
  useDoc.getState().setDocument(gapsDoc())
})

describe('the list of findings when the mark turns', () => {
  it('loses the findings about running the drawing the moment the mark is set, and has them back the moment it is taken off', () => {
    const before = listed()
    setRunsAsFactory(false)
    const resting = findingsAtRest(useDoc.getState().doc, factoryGraph())
    expect(resting).toBeGreaterThan(0)
    expect(listed()).toHaveLength(before.length - resting)
    setRunsAsFactory(true)
    expect(listed()).toEqual(before)
  })

  it('gives Build\'s dock one line in the chip\'s words, with how many findings rest, and none for a drawing that runs', () => {
    expect(restLine(useDoc.getState().doc, factoryGraph())).toBeNull()
    setRunsAsFactory(false)
    const resting = findingsAtRest(useDoc.getState().doc, factoryGraph())
    expect(restLine(useDoc.getState().doc, factoryGraph())).toBe(`${CHIP}: ${resting} findings about running it rest.`)
  })
})
