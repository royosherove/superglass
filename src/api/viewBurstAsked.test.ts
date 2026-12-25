import { describe, expect, it } from 'vitest'
import { createDocument } from '../model/defaults'
import { FLOW_VERBS, resolveUiActions, UiActionError } from './view'

/**
 * The verb `burst` of the `flow` action: what the reader takes and what it refuses, and the three verbs that
 * stood read as they did.
 */

const doc = createDocument('Dairy')

function refused(action: unknown): string {
  try {
    resolveUiActions(doc, [action])
  } catch (error) {
    if (error instanceof UiActionError) return error.message
    throw error
  }
  return ''
}

describe('the verb burst of a flow action', () => {
  it('stands last in the list of the verbs', () => {
    expect(FLOW_VERBS).toEqual(['play', 'pause', 'stop', 'burst'])
  })

  it('is taken alone', () => {
    expect(resolveUiActions(doc, [{ type: 'flow', do: 'burst' }])).toEqual([{ type: 'flow', do: 'burst' }])
  })

  it.each([[['Goat shed']], [[]]])('is refused beside "only" in one sentence: %j', (only) => {
    const said = refused({ type: 'flow', do: 'burst', only })
    expect(said).toBe('actions[0] (flow): "burst" sends from the selected shapes or from every source, as the command of the person does, and "only" shows colours alone: send "only" in an action of its own.')
    expect(said.split('\n')).toHaveLength(1)
  })

  it('takes no field more', () => {
    expect(refused({ type: 'flow', do: 'burst', shapes: ['shed'] })).toContain('unknown field "shapes"')
    expect(refused({ type: 'flow', do: 'burst', count: 5 })).toContain('unknown field "count"')
  })

  it('is named where a verb that is none is refused, and where nothing is given', () => {
    expect(refused({ type: 'flow', do: 'Burst' })).toBe('actions[0] (flow): "do" must be one of "play", "pause", "stop", "burst", not "Burst".')
    expect(refused({ type: 'flow' })).toContain('"do" ("play", "pause", "stop" or "burst")')
  })

  it('leaves play, pause and stop with their names as they were', () => {
    for (const action of [{ type: 'flow', do: 'play', only: ['Goat shed'] }, { type: 'flow', do: 'pause' }, { type: 'flow', do: 'stop', only: [] }, { type: 'flow', only: [] }]) {
      expect(resolveUiActions(doc, [action])).toEqual([action])
    }
    expect(refused({ type: 'flow', do: 'stop', only: ['Goat shed'] })).toContain('"stop" shows every colour again')
  })
})
