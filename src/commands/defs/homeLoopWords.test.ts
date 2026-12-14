import { describe, expect, it } from 'vitest'
import { loopRoomRefusalSays, movedAsideSays } from './homeLoopWords'

describe('what a drag says after it laid a loop where shapes stood under the new line', () => {
  it('how many stepped aside, with the key of Undo where it has one', () => {
    expect(movedAsideSays(2, '⌘Z')).toBe('Moved 2 shapes aside for the loop. ⌘Z takes the loop and the moves back.')
    expect(movedAsideSays(1, 'Ctrl+Z')).toBe('Moved 1 shape aside for the loop. Ctrl+Z takes the loop and the moves back.')
    expect(movedAsideSays(1, undefined)).toBe('Moved 1 shape aside for the loop.')
  })

  it('why none did, each reason in one sentence by the name of the shape', () => {
    expect(loopRoomRefusalSays('locked', 'Billing')).toBe('"Billing" is locked and stays under the loop.')
    expect(loopRoomRefusalSays('inert', 'Billing')).toBe('"Billing" is on a layer that is not in use and stays under the loop.')
    expect(loopRoomRefusalSays('zone', 'Billing')).toBe('"Billing" stays in its zone, under the loop.')
    expect(loopRoomRefusalSays('tooMany', 'Billing')).toBe('Too many shapes would have to move aside for the loop: they stay where they are.')
    expect(loopRoomRefusalSays('noPlace', 'Billing')).toBe('No free place near "Billing": it stays under the loop.')
    expect(loopRoomRefusalSays('line', 'Billing')).toBe('"Billing" stays under the loop: beside it another loop is in the way.')
  })

  it('a shape without a name is a shape, and a long name is cut: every sentence fits one line', () => {
    expect(loopRoomRefusalSays('locked', '')).toBe('A shape is locked and stays under the loop.')
    expect(loopRoomRefusalSays('noPlace', '')).toBe('No free place near a shape: it stays under the loop.')
    const long = 'A shape whose name goes on and on and on'
    for (const why of ['locked', 'inert', 'zone', 'tooMany', 'noPlace', 'line'] as const) expect(loopRoomRefusalSays(why, long).length).toBeLessThanOrEqual(120)
  })
})
