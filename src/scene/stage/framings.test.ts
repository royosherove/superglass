import { describe, expect, it } from 'vitest'
import { framingsMade, noteFraming } from './framings'

describe('the count of the framings the rig begins by itself', () => {
  it('stands still while the rig frames nothing, so that a move then is somebody else’s', () => {
    const was = framingsMade()
    expect(framingsMade()).toBe(was)
    expect(framingsMade()).toBe(was)
  })

  it('is one more for each framing the rig begins, and never the same number twice', () => {
    const was = framingsMade()
    noteFraming()
    expect(framingsMade()).toBe(was + 1)
    noteFraming()
    noteFraming()
    expect(framingsMade()).toBe(was + 3)
  })
})
