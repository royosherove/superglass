import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { heardStop } from './outputOfMany'

/** A stop of a run that makes several files: when it is heard, and when it is left to the system. */

const heardBy = (): number => process.listenerCount('SIGHUP')

let before = 0
let stop: ReturnType<typeof heardStop>

beforeEach(() => {
  before = heardBy()
  // The number that a stopped command ends with is no matter of the process of these rows.
  vi.spyOn(process, 'once').mockReturnValue(process)
  stop = heardStop()
})

afterEach(() => {
  stop.noLonger()
  vi.restoreAllMocks()
})

/** Whether a promise has settled once everything that is due has run. */
async function settled(promise: Promise<unknown>): Promise<boolean> {
  let done = false
  void promise.then(() => (done = true))
  for (let turn = 0; turn < 10; turn++) await new Promise((next) => setImmediate(next))
  return done
}

describe('a stop of a run of several', () => {
  it('that came while one was worked on is heard before the next begins', async () => {
    const begun: string[] = []
    const one = stop.during(async ({ stopHeard }) => {
      begun.push('one')
      process.emit('SIGHUP')
      await stopHeard()
      begun.push('the rest of one')
    })
    expect(await settled(one)).toBe(false)
    expect(await settled(stop.during(async () => begun.push('two')))).toBe(false)
    expect(begun).toEqual(['one'])
    expect(stop.signal.aborted).toBe(true)
  })

  it('is told to the run once what is being written is written', async () => {
    let written = (): void => undefined
    const one = stop.during(async ({ mayWrite }) => {
      await mayWrite()
      await new Promise<void>((resolve) => (written = resolve))
    })
    await settled(one)
    process.emit('SIGHUP')
    await settled(one)
    expect([stop.heard(), stop.signal.aborted]).toEqual([true, false])
    written()
    expect(await settled(one)).toBe(true)
    expect(stop.signal.aborted).toBe(true)
  })

  it('is the system’s while one is worked on that takes long in one go, and is heard again from its writing on', async () => {
    const listeners: number[] = []
    await stop.during(async ({ mayWrite }) => {
      listeners.push(heardBy() - before)
      await mayWrite()
      listeners.push(heardBy() - before)
    }, { long: true })
    await expect(stop.during(async () => Promise.reject(new Error('no')), { long: true })).rejects.toThrow('no')
    listeners.push(heardBy() - before)
    stop.noLonger()
    listeners.push(heardBy() - before)
    expect(listeners).toEqual([0, 1, 1, 0])
  })
})
