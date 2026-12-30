import { beforeEach, describe, expect, it } from 'vitest'
import type { ID } from '../model/types'
import { useDoc } from '../store/docStore'
import { levelsDrawing } from '../testing/idsOnLevels'
import { resolveFlowEvent } from './flowEvents'
import { buildTopology } from './topology'

/** A live event on a drawing whose levels give their shapes the same ids: it may say which level it is for. */
beforeEach(() => useDoc.getState().setDocument(levelsDrawing('alike')))

const doc = () => useDoc.getState().doc
const enter = (id: ID): void => expect(useDoc.getState().enterDiagram(id)).toBe(true)
const event = (fields: object) => resolveFlowEvent(doc(), buildTopology(doc(), { get: () => ({ length: 100 }) }), { from: 'n1', to: 'n2', ...fields })
const shown = (fields: object): boolean => event(fields).ok
const problem = (fields: object): string | null => {
  const result = event(fields)
  return result.ok ? null : result.problem
}

describe('a live event that names its diagram', () => {
  it('is shown while that diagram is open, by its id or its name, and on no other level', () => {
    expect([shown({ diagram: 'root' }), shown({ diagram: 'g1' }), shown({ diagram: 'g2' })]).toEqual([true, false, false])
    enter('n2')
    const { name } = doc().diagrams!.g1
    expect([shown({ diagram: 'root' }), shown({ diagram: 'g1' }), shown({ diagram: name.toUpperCase() }), shown({ diagram: 'g2' })]).toEqual([false, true, true, false])
  })

  it('says why it is not shown', () => {
    expect(problem({ diagram: 'g1' })).toBe('The event is for the diagram "g1", which is not the open one.')
    expect(problem({ diagram: 'cellar' })).toBe('No diagram inside a shape is called "cellar".')
    enter('n2')
    expect(problem({ diagram: 'root' })).toBe('The event is for the main diagram, which is not the open one.')
  })

  it('is shown on the open diagram where it names none', () => {
    expect(shown({})).toBe(true)
    enter('n2')
    expect(shown({})).toBe(true)
  })
})
