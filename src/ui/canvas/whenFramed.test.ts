import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeCamera } from '../../commands/defs/testkit'
import { bridge } from '../../scene/bridge'
import { whenFramed } from './whenFramed'

/** One frame of the stand-in stage, in milliseconds of the test's clock. */
const FRAME = 16
const frames = (count: number) => vi.advanceTimersByTime(count * FRAME)

let shown: string[]
const show = (what: string) => void shown.push(what)

beforeEach(() => {
  vi.useFakeTimers()
  vi.stubGlobal('requestAnimationFrame', (callback: (time: number) => void) => setTimeout(() => callback(Date.now()), FRAME))
  shown = []
  bridge.camera = null
})

afterEach(() => {
  bridge.camera = null
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('the wait for a stage that has framed its drawing', () => {
  it('leaves a stage that is there three frames to frame the drawing, then shows what is wanted', () => {
    bridge.camera = fakeCamera()
    whenFramed(() => 'the view', show)
    frames(3)
    expect(shown).toEqual([])
    frames(1)
    expect(shown).toEqual(['the view'])
  })

  it('waits for a stage that is still starting', () => {
    whenFramed(() => 'the view', show)
    frames(100)
    expect(shown).toEqual([])
    bridge.camera = fakeCamera()
    frames(4)
    expect(shown).toEqual(['the view'])
  })

  it('shows what is wanted at the end of the wait, not what was wanted when it began', () => {
    let wanted = 'first'
    bridge.camera = fakeCamera()
    whenFramed(() => wanted, show)
    frames(2)
    wanted = 'second'
    frames(2)
    expect(shown).toEqual(['second'])
  })

  it('ends with nothing done once nothing is wanted any more', () => {
    let wanted: string | undefined = 'the view'
    whenFramed(() => wanted, show)
    frames(2)
    wanted = undefined
    frames(1)
    wanted = 'the view'
    bridge.camera = fakeCamera()
    frames(10)
    expect(shown).toEqual([])
  })

  it('gives a stage that does not come up after half a minute', () => {
    whenFramed(() => 'the view', show)
    vi.advanceTimersByTime(30_000 + FRAME)
    bridge.camera = fakeCamera()
    frames(10)
    expect(shown).toEqual([])
  })

  it('does nothing where no frame is ever drawn', () => {
    vi.stubGlobal('requestAnimationFrame', undefined)
    bridge.camera = fakeCamera()
    whenFramed(() => 'the view', show)
    frames(10)
    expect(shown).toEqual([])
  })
})
