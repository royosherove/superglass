// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { QUIET_MS, standsOnStage } from '../flags/flagRules'
import { after, idOf, ticketLine } from '../flags/testing'
import { LAYER_LOOK, SETTINGS_LOOK, whatChanged } from '../flags/whatChanged'
import { LOOK } from '../persistence/look'
import { openAlong } from '../remote/glide'
import { clearFlag, clearFlags, dropFlagsOfGone, dropUndoneFlags, flagCount, flagsOf, noteOutsideChange, useFlags } from './flags'
import { useUI } from './uiStore'

const base = ticketLine()
const AGENT = { by: 'mcp' }
const told = (): string[] => flagsOf(base.id).map((flag) => `${flag.changed.how} ${flag.changed.name}`)
const messages = (): string[] => useUI.getState().toasts.map((toast) => toast.message)

describe('the page’s memory of what others changed', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    useFlags.setState({ runs: {} })
    useUI.setState({ toasts: [] })
  })

  afterEach(() => {
    vi.runOnlyPendingTimers()
    vi.useRealTimers()
  })

  it('flags every item others changed, by the drawing’s id, and forgets a drawing with no flag left', () => {
    const renamed = after(base, [{ op: 'updateShape', shape: 'Reviewer', label: 'Senior reviewer' }, { op: 'addShape', kind: 'box', label: 'Deploy' }])
    noteOutsideChange(base, renamed, AGENT)
    expect(told()).toEqual(['changed Senior reviewer', 'added Deploy'])
    expect(flagsOf('another drawing')).toEqual([])
    clearFlag(base.id, [flagsOf(base.id)[0].key])
    expect(told()).toEqual(['added Deploy'])
    expect(clearFlags(base.id)).toBe(1)
    expect(useFlags.getState().runs).toEqual({})
  })

  it('counts the flags that stand on a drawing, whatever wears them and what was removed alike, and none for a drawing nobody changed', () => {
    const changed = after(base, [{ op: 'updateShape', shape: 'Reviewer', label: 'Senior reviewer' }, { op: 'removeShape', shapes: ['Merged'] }])
    noteOutsideChange(base, changed, AGENT)
    const counted = (): number => flagCount(useFlags.getState().runs, base.id)
    expect(counted()).toBe(flagsOf(base.id).length)
    expect(counted()).toBeGreaterThan(1)
    expect(flagCount(useFlags.getState().runs, 'another drawing')).toBe(0)
    clearFlags(base.id)
    expect(counted()).toBe(0)
  })

  it('says what a run removed once, by name, when the run has been quiet, and counts it until it is cleared', () => {
    const one = after(base, [{ op: 'removeShape', shapes: ['Merged'] }])
    noteOutsideChange(base, one, AGENT)
    vi.advanceTimersByTime(QUIET_MS - 100)
    noteOutsideChange(one, after(one, [{ op: 'removeShape', shapes: ['Reviewer'] }]), AGENT)
    vi.advanceTimersByTime(QUIET_MS - 1)
    expect(messages()).toEqual([])
    vi.advanceTimersByTime(1)
    expect(messages()).toEqual(['Removed by an agent: “Merged”, “Reviewer”.'])
    vi.advanceTimersByTime(5 * QUIET_MS)
    expect(messages()).toHaveLength(1)
    expect(told().filter((said) => said.startsWith('removed'))).toEqual(['removed Merged', 'removed Reviewer'])
  })

  it('takes the flags of a run off when an Undo takes the run back, and keeps them through an Undo of something else', () => {
    const one = after(base, [{ op: 'updateShape', shape: 'Reviewer', label: 'Senior reviewer' }])
    const two = after(one, [{ op: 'addShape', kind: 'box', label: 'Deploy' }, { op: 'connect', from: 'Merged', to: 'Deploy' }])
    noteOutsideChange(base, one, AGENT)
    noteOutsideChange(one, two, AGENT)
    expect(told()).toHaveLength(3)
    const mine = after(two, [{ op: 'updateShape', shape: 'Ticket', lift: 20 }])
    dropUndoneFlags(mine, two)
    expect(told()).toHaveLength(3)
    dropUndoneFlags(two, after(base, []))
    expect(told()).toEqual([])
  })

  it('keeps no flag for a run that kept a run of its own once it is undone: a kept run is put back by no Undo', () => {
    const changed = after(base, [{ op: 'updateShape', shape: 'CI', label: 'Checks' }])
    noteOutsideChange(base, changed, AGENT)
    // What the Undo hands back: the drawing as it was, with the watching of now (`keepWatching` of ./docStore.ts).
    const undone = { ...base, settings: { ...base.settings, sim: { ...base.settings.sim, speed: 3 } } }
    dropUndoneFlags(changed, undone)
    expect(told()).toEqual([])
  })

  it('takes the flag off a shape that is removed later, whoever removes it', () => {
    const one = after(base, [{ op: 'updateShape', shape: 'Reviewer', label: 'Senior reviewer' }])
    noteOutsideChange(base, one, AGENT)
    dropFlagsOfGone(after(one, [{ op: 'removeShape', shapes: ['Senior reviewer'] }]))
    expect(told()).toEqual([])
  })

  it('reads a drawing with a diagram inside open as the same drawing: opening one is no change', () => {
    const wrapped = after(base, [{ op: 'createSubDiagram', shape: 'CI', name: 'Inside CI' }, { op: 'addShape', kind: 'box', label: 'Lint', diagram: 'g1' }])
    const open = openAlong(wrapped, [idOf(wrapped, 'CI')])
    expect(open.openDiagramId).toBe('g1')
    expect(whatChanged(wrapped, open)).toEqual([])
    noteOutsideChange(open, wrapped, AGENT)
    expect(useFlags.getState().runs).toEqual({})
  })

  it('tells a change below the open diagram from a change in any other diagram of the drawing', () => {
    const wrapped = after(base, [{ op: 'createSubDiagram', shape: 'CI', name: 'Inside CI' }, { op: 'addShape', kind: 'box', label: 'Lint', diagram: 'g1' }])
    const way = [idOf(wrapped, 'CI')]
    const [above] = whatChanged(wrapped, after(wrapped, [{ op: 'updateShape', shape: 'Reviewer', label: 'Senior reviewer' }]))
    const [below] = whatChanged(wrapped, after(wrapped, [{ op: 'updateShape', shape: 'Lint', diagram: 'g1', label: 'Linter' }]))
    expect([standsOnStage(above, wrapped), standsOnStage(below, wrapped)]).toEqual(['here', 'inside'])
    expect([standsOnStage(above, openAlong(wrapped, way)), standsOnStage(below, openAlong(wrapped, way))]).toEqual(['elsewhere', 'here'])
  })

  it('calls look what the list of the browser’s memory calls look (a pure folder cannot read that list)', () => {
    const parts = (of: 'layer' | 'settings'): string[] => LOOK.filter((look) => look.of === of).map((look) => look.part)
    expect([...LAYER_LOOK]).toEqual(parts('layer'))
    expect([...SETTINGS_LOOK]).toEqual(parts('settings'))
  })
})
