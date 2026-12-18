import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { resetApp } from '../../commands/defs/testkit'
import { NOTHING_WORN } from '../../factory/story/looksAt'
import { useDoc } from '../../store/docStore'
import { wearOnStage } from '../../store/shapeOnStage'
import { useUI } from '../../store/uiStore'
import { pressRow } from './press'
import { statesOnStage } from './rows'
import { drawing, idOf } from './testkit'

const doc = drawing(['planned', 'built', 'planned', undefined])
const [planned, built] = statesOnStage(doc, null).rows
const ids = (...labels: string[]) => labels.map((label) => idOf(doc, label))
const shown = () => useUI.getState().shownNodeIds
const said = () => useUI.getState().toasts.map((toast) => toast.message)

beforeEach(() => {
  resetApp(doc)
  useUI.setState({ shownNodeIds: null, shownBy: null, phaseHolds: null, toasts: [] })
})

afterEach(() => wearOnStage(NOTHING_WORN))

describe('a press on a row of the card States', () => {
  it('shows only the shapes of that state, as a person who shows a part alone, and says how many and the ways back', () => {
    pressRow(planned, false)
    expect(shown()).toEqual(ids('Shape 1', 'Shape 3'))
    expect(useUI.getState().shownBy).toBe('person')
    expect(said()).toEqual(['Showing only 2 of 4 shapes: planned. Esc or the same row again shows everything.'])
  })

  it('on another row shows the shapes of that state', () => {
    pressRow(planned, false)
    pressRow(built, false)
    expect(shown()).toEqual(ids('Shape 2'))
    expect(said().at(-1)).toBe('Showing only 1 of 4 shapes: built. Esc or the same row again shows everything.')
  })

  it('on the row that is on shows everything again, in the words of Show everything', () => {
    pressRow(planned, false)
    pressRow(planned, true)
    expect(shown()).toBeNull()
    expect(said().at(-1)).toBe('Showing everything again: all 4 shapes.')
  })

  it('while a phase holds the stage shows the shapes of that state that are there, and the second press gives the stage back to the phase', () => {
    const there = ids('Shape 1', 'Shape 2')
    useUI.getState().holdPhase({ phase: 'p1', shapes: there, gone: [] })
    pressRow(planned, false)
    expect(shown()).toEqual(ids('Shape 1'))
    expect(said()).toEqual(['Showing only 1 of 2 shapes: planned. Esc or the same row again shows everything.'])
    pressRow(planned, true)
    expect(shown()).toEqual(there)
    expect(useUI.getState().shownBy).toBe('phase')
  })

  it('while a story is told shows the shapes that wear that state on the stage, and says how many', () => {
    wearOnStage(new Map([[idOf(doc, 'Shape 1'), { state: 'built' }], [idOf(doc, 'Shape 4'), { state: 'planned' }]]))
    pressRow(planned, false)
    expect(shown()).toEqual(ids('Shape 3', 'Shape 4'))
    expect(said()).toEqual(['Showing only 2 of 4 shapes: planned. Esc or the same row again shows everything.'])
  })

  it('changes nothing of the drawing: there is nothing to undo', () => {
    const before = useDoc.getState()
    pressRow(planned, false)
    pressRow(planned, true)
    expect(useDoc.getState()).toBe(before)
  })
})
