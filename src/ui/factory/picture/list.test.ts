// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import { factoryGraph, useRun } from '../../../factory'
import { findingsAtRest } from '../../../factory/advice'
import { gapsDoc } from '../../../factory/advice/testkit'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import '../build/index'
import { restLine, setRunsAsFactory } from './actions'
import { pictureCommands } from './commands'
import { restWords } from './words'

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

describe('the command that turns the mark', () => {
  it('is found by what it does, and by no word of a kind of drawing', () => {
    const [command] = pictureCommands()
    expect(command.keywords).toMatch(/\bnot meant to run\b.*\bfindings\b/)
    expect(`${command.title} ${command.keywords}`).not.toMatch(/picture|architecture|diagram|not a factory/i)
  })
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

  it('gives Build\'s dock one line that says how many findings are not listed, and none for a drawing without the mark', () => {
    expect(restLine(useDoc.getState().doc, factoryGraph())).toBeNull()
    setRunsAsFactory(false)
    const resting = findingsAtRest(useDoc.getState().doc, factoryGraph())
    expect(resting).toBeGreaterThan(1)
    expect(restLine(useDoc.getState().doc, factoryGraph())).toBe(`${resting} findings about running this drawing are not listed.`)
  })

  it('counts one finding as one, and names no kind of drawing', () => {
    expect([0, 1, 2].map(restWords)).toEqual([
      '0 findings about running this drawing are not listed.',
      '1 finding about running this drawing is not listed.',
      '2 findings about running this drawing are not listed.',
    ])
  })
})
