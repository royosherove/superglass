import { Vector3 } from 'three'
import { describe, expect, it } from 'vitest'
import type { View } from '../math'
import { Motion } from './Motion'
import type { RigCamera } from './RigCamera'

const view = (scale: number): View => ({ target: new Vector3(), azimuth: 0, polar: 0, scale, perspective: 0, flat: 1 })

/** A motion over a camera that keeps the view it was last given. */
function motion(): Motion {
  let at = view(1)
  const camera = { kind: 'orthographic', read: () => at, write: (to: View) => void (at = to), invalidate: () => {} }
  return new Motion(camera as unknown as RigCamera, { lock: () => {}, arrived: () => {} })
}

/** Frames enough for a move of 0.4 s to land. */
function land(m: Motion): void {
  for (let frame = 0; frame < 8; frame++) m.step(0.1)
}

describe('which move of the camera is in progress', () => {
  it('is none at rest, and none for a move that is made at once', () => {
    const m = motion()
    expect(m.inProgress).toBeNull()
    void m.go(view(2), 0)
    expect(m.inProgress).toBeNull()
  })

  it('is the one move from when it is asked for until it lands', () => {
    const m = motion()
    void m.go(view(2), 0.4)
    const move = m.inProgress
    expect(move).not.toBeNull()
    m.step(0.1)
    expect(m.inProgress).toBe(move)
    land(m)
    expect(m.moving).toBe(false)
    expect(m.inProgress).toBeNull()
  })

  it('is another move when a second one takes the camera: the first is in progress no longer, though the camera still moves', () => {
    const m = motion()
    void m.go(view(2), 0.4)
    const first = m.inProgress
    void m.go(view(3), 0.4)
    expect(m.moving).toBe(true)
    expect(m.inProgress).not.toBeNull()
    expect(m.inProgress).not.toBe(first)
  })

  it('is the same move when its end is put elsewhere: the stage changed size under it', () => {
    const m = motion()
    void m.go(view(2), 0.4)
    const move = m.inProgress
    expect(m.retarget({ target: new Vector3(40, 0, 0), scale: 3 })).toBe(true)
    expect(m.inProgress).toBe(move)
  })

  it('is none once the move is stopped where it is, and a move that lands later is not taken for it', () => {
    const m = motion()
    void m.go(view(2), 0.4)
    const stopped = m.inProgress
    m.stop()
    expect(m.inProgress).toBeNull()
    void m.go(view(3), 0.4)
    expect(m.inProgress).not.toBe(stopped)
  })
})
