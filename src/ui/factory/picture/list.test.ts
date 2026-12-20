// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import { factoryGraph, useRun } from '../../../factory'
import { findingsAtRest } from '../../../factory/advice'
import { gapsDoc } from '../../../factory/advice/testkit'
import { madeToSayNothing } from '../../../model/testing/madeToSayNothing'
import { madeToSayWork } from '../../../model/testing/madeToSayWork'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import '../build/index'
import { findingsNotListed } from './actions'
import { restWords } from './words'

/**
 * What the window lists of a drawing in which nothing says how work runs: the runtime's list, which Build's dock
 * and the strip's count read, follows what the drawing holds the moment it changes. The stores are the real ones.
 */

/** The ids of the rows the dock lists and the strip counts. */
const listed = (): string[] => useRun.getState().advice.map((row) => row.id)

beforeEach(() => {
  useUI.setState({ appMode: 'factory', factoryView: 'build', selection: { nodeIds: [], edgeIds: [] }, scenarioId: null })
  useDoc.getState().setDocument(gapsDoc())
})

describe('the list of findings by what the drawing holds', () => {
  it('has no finding about running the drawing while nothing in it says work, and every one the moment a kind of work stands in it; the key of an older file turns none of it', () => {
    const quiet = madeToSayNothing(gapsDoc())
    useDoc.getState().setDocument(quiet)
    const folded = listed()
    const resting = findingsAtRest(useDoc.getState().doc, factoryGraph())
    expect(resting).toBeGreaterThan(0)
    // The key of an older file, taken off and set, decides nothing.
    useDoc.getState().updateFactory({ picture: false })
    expect(listed()).toEqual(folded)
    useDoc.getState().setDocument(madeToSayWork(quiet))
    expect(listed()).toHaveLength(folded.length + resting)
    useDoc.getState().updateFactory({ picture: true })
    expect(listed()).toHaveLength(folded.length + resting)
  })

  it('gives Build\'s dock one line that says how many findings are not listed, and none for a drawing that says work', () => {
    expect(findingsNotListed(useDoc.getState().doc, factoryGraph())).toBe(0)
    useDoc.getState().setDocument(madeToSayNothing(gapsDoc()))
    const resting = findingsAtRest(useDoc.getState().doc, factoryGraph())
    expect(resting).toBeGreaterThan(1)
    expect(findingsNotListed(useDoc.getState().doc, factoryGraph())).toBe(resting)
  })

  it('counts one finding as one, and names no kind of drawing', () => {
    expect([1, 2].map(restWords)).toEqual([
      '1 finding about running this drawing is not listed.',
      '2 findings about running this drawing are not listed.',
    ])
  })
})
