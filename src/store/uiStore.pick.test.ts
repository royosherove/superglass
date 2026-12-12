import { beforeEach, describe, expect, it } from 'vitest'
import type { Selection } from '../model/types'
import { useUI } from './uiStore'

const ui = () => useUI.getState()

describe('a picked loop stands beside the selection and never with it', () => {
  beforeEach(() => useUI.setState({ selection: { nodeIds: ['a'], edgeIds: ['ab'] }, pickedHomeLoopId: null }))

  it('picking a loop empties the selection, and picking another lets the first go', () => {
    ui().pickHomeLoop('h1')
    expect(ui()).toMatchObject({ pickedHomeLoopId: 'h1', selection: { nodeIds: [], edgeIds: [] } })
    ui().pickHomeLoop('h2')
    expect(ui().pickedHomeLoopId).toBe('h2')
    ui().pickHomeLoop(null)
    expect(ui().pickedHomeLoopId).toBeNull()
  })

  it('every select lets the pick go, whatever it carries', () => {
    const asks: [Partial<Selection>, { additive?: boolean; toggle?: boolean }?][] = [[{ nodeIds: ['a'] }], [{ edgeIds: ['ab'] }, { additive: true }], [{ nodeIds: ['a'] }, { toggle: true }], [{}]]
    for (const [ids, opts] of asks) {
      ui().pickHomeLoop('h1')
      ui().select(ids, opts)
      expect(ui().pickedHomeLoopId).toBeNull()
    }
  })

  it('clearSelection lets the pick go, also where nothing is selected, and leaves an empty selection the very one it was', () => {
    ui().pickHomeLoop('h1')
    const empty = ui().selection
    ui().clearSelection()
    expect(ui().pickedHomeLoopId).toBeNull()
    expect(ui().selection).toBe(empty)
  })
})
