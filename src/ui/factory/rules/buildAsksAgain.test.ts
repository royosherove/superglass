// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { useRun } from '../../../factory'
import { flagging, putInForce, takeBackAll } from '../../../factory/advice/rulebook.testkit'
import { gapsDoc } from '../../../factory/advice/testkit'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import '../build/index'

/**
 * Build's list "To fix" follows the rulebook: the view hands its list to the runtime again when a rule comes or
 * goes, so the dock, the strip and the marks change with no change of the drawing. The stores are the real ones.
 */

/** The ids of the rows the dock lists: the runtime's list, which Build reads. */
const listed = (): string[] => useRun.getState().advice.map((row) => row.id)

beforeEach(() => {
  useUI.setState({ appMode: 'factory', factoryView: 'build', selection: { nodeIds: [], edgeIds: [] }, scenarioId: null })
  useDoc.getState().setDocument(gapsDoc())
})

afterEach(takeBackAll)

const gate = () => flagging('x-gate', 'warning', 'Gate before production', ['coder'])

describe('Build\'s list when the rulebook changes', () => {
  it('has a rule\'s row the moment the rule comes in and is as it was the moment the rule goes, the drawing unchanged', () => {
    const before = listed()
    const doc = useDoc.getState().doc
    const takeBack = putInForce(gate())
    expect(listed().filter((id) => !before.includes(id))).toEqual(['x-gate:coder'])
    takeBack()
    expect(listed()).toEqual(before)
    expect(useDoc.getState().doc).toBe(doc)
  })

  it('has the row of a rule that came while Basic was open as soon as AI factory is back', () => {
    const before = listed()
    useUI.getState().setAppMode('basic')
    putInForce(gate())
    // Basic reads nothing of the factory: the list is not asked there.
    expect(listed()).toEqual(before)
    useUI.getState().setAppMode('factory')
    expect(listed().filter((id) => !before.includes(id))).toEqual(['x-gate:coder'])
  })
})
