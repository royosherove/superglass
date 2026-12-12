import { describe, expect, it } from 'vitest'
import { whenItTurns } from './turns'

describe('telling that a step of a run moves', () => {
  it('tells when the answer turns and at no other frame: a step that begins and ends tells twice', () => {
    const told: boolean[] = []
    const tell = whenItTurns((is) => told.push(is))

    for (const moving of [false, false, true, true, true, false, false]) tell(moving)

    expect(told).toEqual([true, false])
  })
})
