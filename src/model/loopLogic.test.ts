import { describe, expect, it } from 'vitest'
import { createEdge } from './defaults'
import { isLoop, isLoopLogic, LOOP_LOGIC_KINDS, LOOP_LOGICS, loopLogicOf, NOTHING_SAID } from './loopLogic'

/** What a loop can say of itself: the one table of the kinds, and who may say one. */

describe('the kinds of logic a loop can say', () => {
  it('are two, each with the word a file keeps, words for a person and a drawing of its own', () => {
    expect(LOOP_LOGIC_KINDS).toEqual(['while', 'recursive'])
    expect(LOOP_LOGIC_KINDS.map((kind) => LOOP_LOGICS[kind].words)).toEqual(['While … is true', 'Calls itself'])
    expect(new Set(LOOP_LOGIC_KINDS.map((kind) => LOOP_LOGICS[kind].drawing)).size).toBe(2)
    expect(NOTHING_SAID).toBe('Nothing said')
  })

  it('tell a word of the table from every other value, a name that every object has among them', () => {
    expect(LOOP_LOGIC_KINDS.every(isLoopLogic)).toBe(true)
    for (const other of ['until', 'While', '', 'constructor', '__proto__', 'toString', 5, true, null, undefined, ['while'], { while: 1 }]) {
      expect(isLoopLogic(other), JSON.stringify(other)).toBe(false)
    }
  })
})

describe('who says a logic', () => {
  const loop = createEdge({ id: 'loop', source: 'a', target: 'a' })
  const line = createEdge({ id: 'line', source: 'a', target: 'b' })

  it('a loop is a connector whose two ends are one shape', () => {
    expect(isLoop(loop)).toBe(true)
    expect(isLoop(line)).toBe(false)
  })

  it('only a loop says one: a line between two shapes says nothing, whatever it holds', () => {
    expect(loopLogicOf({ ...loop, logic: 'while' })).toBe('while')
    expect(loopLogicOf({ ...loop, logic: 'recursive' })).toBe('recursive')
    expect(loopLogicOf(loop)).toBeUndefined()
    expect(loopLogicOf({ ...line, logic: 'while' })).toBeUndefined()
  })

  it('and only in a word of the table: a loop that holds anything else says nothing', () => {
    for (const other of ['until', 'While', 'constructor', '', 5, null]) {
      expect(loopLogicOf({ ...loop, logic: other as never }), JSON.stringify(other)).toBeUndefined()
    }
  })
})
