// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { useUI } from '../store/uiStore'
import { headOf, lookingOf, LOOKING, notYet, restOf, sameRest, shownOfHead } from './takeLooking'
import type { LookRest } from './takeLooking'

/** The fields of a state of the store of looking that hold a value: not its actions. */
const fieldsOf = (state: object): string[] =>
  Object.entries(state)
    .filter(([, value]) => typeof value !== 'function')
    .map(([field]) => field)
    .sort()

const NONE: LookRest = { phaseAt: null, phaseHolds: null, shownNodeIds: null, shownBy: null, focusLayerIds: [] }

describe('the closed list of looking', () => {
  it('names every field of the store of looking and no other: a field that the store gains is found until somebody has decided', () => {
    expect(fieldsOf(useUI.getState())).toEqual(Object.keys(LOOKING).sort())
    expect(fieldsOf({ ...useUI.getState(), glow: true }).filter((field) => !(field in LOOKING))).toEqual(['glow'])
  })

  it('says of each field what a take does with it, and a word of why', () => {
    for (const [field, [does, why]] of Object.entries(LOOKING)) {
      expect(['view', 'recorded', 'head', 'noted', 'back', 'left', 'no'], field).toContain(does)
      expect(why.length, field).toBeGreaterThan(5)
    }
  })

  it('reads the rest of looking, the head of a take and what a replay puts back by the list, each as the very value of the store', () => {
    const ui = useUI.getState()
    expect(fieldsOf(restOf(ui))).toEqual(['focusLayerIds', 'phaseAt', 'phaseHolds', 'shownBy', 'shownNodeIds'])
    expect(fieldsOf(headOf(ui))).toEqual(['names', 'theme'])
    // The theme is noted for a film and not laid on the canvas: it would turn the bars of the page.
    expect(fieldsOf(shownOfHead(headOf(ui)))).toEqual(['names'])
    const back = ['activeLayerId', 'pickedHomeLoopId', 'pinnedLayerId', 'scenarioId', 'selection', 'soloRestore', 'standOut']
    expect(fieldsOf(lookingOf(ui))).toEqual([...fieldsOf(restOf(ui)), 'names', ...back].sort())
    expect([restOf(ui).focusLayerIds, lookingOf(ui).selection]).toEqual([ui.focusLayerIds, ui.selection])
    expect(lookingOf(ui).selection).toBe(ui.selection)
  })

  it('holds two moments alike by what their lists hold, whatever objects hold it; a take with none is alike another with none alone', () => {
    const phase: LookRest = { ...NONE, phaseAt: 'spring', phaseHolds: { phase: 'spring', shapes: ['a', 'b'], gone: [] } }
    expect([sameRest(phase, structuredClone(phase)), sameRest(undefined, undefined)]).toEqual([true, true])
    const others: LookRest[] = [NONE, { ...phase, phaseHolds: { phase: 'spring', shapes: ['a'], gone: [] } }, { ...phase, shownNodeIds: [] }, { ...phase, focusLayerIds: ['yard'] }]
    expect(others.map((other) => sameRest(phase, other))).toEqual([false, false, false, false])
    expect([sameRest(phase, undefined), sameRest(undefined, NONE)]).toEqual([false, false])
  })

  it('says what the store does not hold yet as the very values asked, and nothing where it holds them all', () => {
    const ui = lookingOf(useUI.getState())
    const focus = ['yard']
    expect(notYet(ui, { focusLayerIds: ui.focusLayerIds, phaseAt: ui.phaseAt })).toBeNull()
    const asked = notYet(ui, { focusLayerIds: focus, phaseAt: ui.phaseAt, names: !ui.names })
    expect(asked).toEqual({ focusLayerIds: focus, names: !ui.names })
    expect(asked?.focusLayerIds).toBe(focus)
  })
})
