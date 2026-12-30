import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { describeView, readViewState } from '../../api/view'
import { pauseFlowAtBreak } from '../../factory/breakStop'
import { readFactory } from '../../factory/engine/graph'
import { simulate } from '../../factory/engine/simulate'
import type { ID } from '../../model/types'
import { arrivalsAt } from '../../runDebug/arrivals'
import { breakpointsHere, breakpointsNow, clearAllBreakpoints, hasBreakpoint, setBreakpoints, useRunDebug } from '../../store/runDebug'
import { useDoc } from '../../store/docStore'
import { idOn, levelsDrawing } from '../../testing/idsOnLevels'
import { breakpointsSaidNow } from './onStop'

/**
 * Breakpoints on a drawing whose main diagram and two diagrams inside it give their shapes the same ids: one is
 * of the shape it was set on, and says nothing of the shapes that wear the id elsewhere.
 */
const doc = () => useDoc.getState().doc
const enter = (...ways: ID[]): void => ways.forEach((id) => expect(useDoc.getState().enterDiagram(id)).toBe(true))
const leave = (): void => {
  while ((doc().trail?.length ?? 0) > 0) useDoc.getState().exitDiagram()
}
const clear = (): void => {
  clearAllBreakpoints(doc())
  useRunDebug.setState({ stopped: null, flowStopped: null })
}

beforeEach(() => useDoc.getState().setDocument(levelsDrawing('alike')))
afterEach(clear)

/** The stations at which work of the drawing's story arrives at a shape with a breakpoint, each once. */
function stopsAt(): string[] {
  const whole = levelsDrawing('alike')
  const graph = readFactory(whole)
  return [...new Set(arrivalsAt(simulate(graph, whole.factory!.scenarios[0]), graph, breakpointsNow(doc())).map((arrival) => arrival.station))]
}

describe('a breakpoint on a drawing that wears one id on three levels', () => {
  it('stands on the shape of the diagram that was open, and on none that wears its id elsewhere', () => {
    enter('n2')
    setBreakpoints(doc(), ['n2'], true)
    expect([hasBreakpoint(doc(), 'n2'), breakpointsHere(doc())]).toEqual([true, ['n2']])
    enter('n2')
    expect([hasBreakpoint(doc(), 'n2'), breakpointsHere(doc())]).toEqual([false, []])
    leave()
    expect([hasBreakpoint(doc(), 'n2'), breakpointsHere(doc())]).toEqual([false, []])
  })

  it('stops the work where it arrives at that shape alone', () => {
    enter('n2')
    setBreakpoints(doc(), ['n2'], true)
    expect(stopsAt()).toEqual(['n2/n2'])
    clear()
    leave()
    setBreakpoints(doc(), ['n3'], true)
    expect(stopsAt().every((station) => station === 'n3')).toBe(true)
  })

  it('is cleared on its own level, and the one of another level stays', () => {
    setBreakpoints(doc(), ['n1'], true)
    enter('n2')
    setBreakpoints(doc(), ['n1'], true)
    leave()
    setBreakpoints(doc(), ['n1'], false)
    expect([...breakpointsNow(doc())]).toEqual(['g1/n1'])
  })

  it('pauses the data flow of the diagram it is in alone', () => {
    enter('n2')
    setBreakpoints(doc(), ['n2'], true)
    let pauses = 0
    const step = (): number => {
      pauseFlowAtBreak({ arrivedAt: (shape) => (shape === 'n2' ? 5 : undefined), stats: { time: 5 } }, () => pauses++)
      return pauses
    }
    expect(step()).toBe(1)
    leave()
    expect(step()).toBe(1)
  })

  it('is told to an agent with its diagram where the id is worn on several, and by the id alone where on one', () => {
    enter('n2')
    setBreakpoints(doc(), ['n1'], true)
    const said = breakpointsSaidNow(false).breakpoints
    expect(said).toEqual({ count: 1, shapes: ['g1/n1'] })
    leave()
    setBreakpoints(doc(), ['n3'], true)
    const line = describeView(readViewState({ breakpoints: breakpointsSaidNow(false).breakpoints }), doc()).split('\n').find((one) => one.startsWith('Breakpoints'))
    expect(line).toBe('Breakpoints: on 2 shapes: n1 "Intake" in sub-diagram g1, n3 "Collection" in the main diagram')
    clear()
    useDoc.getState().setDocument(levelsDrawing('apart'))
    enter(idOn('apart', null, 'n2'))
    setBreakpoints(doc(), [idOn('apart', 'g1', 'n1')], true)
    expect(breakpointsSaidNow(false).breakpoints).toEqual({ count: 1, shapes: ['b-n1'] })
  })
})
