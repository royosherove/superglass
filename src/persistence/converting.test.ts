import { beforeEach, describe, expect, it, vi } from 'vitest'
import { convert, FRAME_BOUND, LOAD_BOUND, READ_BOUND, SHOWN_AT_LEAST, useConverting, waits } from './converting'
import type { Waits } from './converting'

/** Waits that a row hands in: each is counted and answers at once; the time is what the row says it is. */
function handedIn(): Waits & { asked: string[]; at: number } {
  const own = {
    asked: [] as string[],
    at: 0,
    frame: async () => void own.asked.push('frame'),
    rest: async (ms: number) => void own.asked.push(`rest ${ms}`),
    now: () => own.at,
  }
  return own
}

const state = () => useConverting.getState()

/** The first words of the bar of the file of the rows. */
const FIRST = 'Converting “plan.drawio”'

beforeEach(() => {
  void convert('before.drawio', 'Converting “before.drawio”', handedIn()).ends(false)
})

describe('the one place that knows that a file is being converted', () => {
  it('holds nothing while no file is converted', () => {
    expect(state()).toEqual({ bar: null, said: '', busy: null })
  })

  it('knows the file that is read and draws its bar from the first moment: its first words, which a screen reader is told, and activity with no per cent until the first report', async () => {
    const bar = convert('plan.drawio', FIRST, handedIn())
    expect(state()).toEqual({ bar: { label: FIRST, value: null }, said: FIRST, busy: 'plan.drawio' })
    await bar.tell({ label: FIRST, value: 0 })
    expect(state()).toEqual({ bar: { label: FIRST, value: 0 }, said: FIRST, busy: 'plan.drawio' })
  })

  it('waits for the part of the page that reads the file, and no longer than its bound: a part that has not come by then counts as none, and one that fails says why', async () => {
    const own = handedIn()
    let passed: () => void = () => undefined
    own.rest = (ms) => {
      own.asked.push(`rest ${ms}`)
      return new Promise((resolve) => (passed = resolve))
    }
    const bar = convert('plan.drawio', FIRST, own)
    // The part comes in time.
    expect(await bar.loaded(Promise.resolve('the part'))).toBe('the part')
    // The part fails: its own reason.
    await expect(bar.loaded(Promise.reject(new Error('no such file')))).rejects.toThrow('no such file')
    // The part does not come: the bound passes, and what the part does later is heard by nobody.
    let fails: (reason: Error) => void = () => undefined
    const late = bar.loaded(new Promise<string>((_, reject) => (fails = reject)))
    passed()
    expect(await late).toBeNull()
    fails(new Error('too late'))
    expect(own.asked).toEqual([`rest ${LOAD_BOUND}`, `rest ${LOAD_BOUND}`, `rest ${LOAD_BOUND}`])
    // The state is the door's to end: the bar stands until it does.
    expect(state()).toEqual({ bar: { label: FIRST, value: null }, said: FIRST, busy: 'plan.drawio' })
  })

  it('lets one frame be drawn for each report before the reading walks on, and what a screen reader is told changes at none of them', async () => {
    const own = handedIn()
    const bar = convert('plan.drawio', FIRST, own)
    await bar.tell({ label: FIRST, value: 0 })
    const told: string[] = []
    const stop = useConverting.subscribe((now, before) => now.said !== before.said && told.push(now.said))
    for (let report = 1; report <= 20; report++) {
      const telling = bar.tell({ label: `Converting “plan.drawio”: ${report} shapes`, value: report / 20 })
      expect(state().bar).toEqual({ label: `Converting “plan.drawio”: ${report} shapes`, value: report / 20 })
      await telling
      expect(own.asked).toHaveLength(report + 1)
    }
    stop()
    expect(own.asked.every((wait) => wait === 'frame')).toBe(true)
    expect(told).toEqual([])
    expect(state().said).toBe('Converting “plan.drawio”')
  })

  it('goes at once, with no wait, where the file was not opened', async () => {
    const own = handedIn()
    const bar = convert('plan.drawio', FIRST, own)
    await bar.tell({ label: FIRST, value: 0 })
    const ending = bar.ends(false)
    expect(state()).toEqual({ bar: null, said: '', busy: null })
    await ending
    expect(own.asked).toEqual(['frame'])
  })

  it('stays over the diagram that stands until a frame of it was drawn and the bar was shown long enough from its first drawn frame; meanwhile no file is being read', async () => {
    const own = handedIn()
    const bar = convert('plan.drawio', FIRST, own)
    own.at = 1_000
    await bar.tell({ label: FIRST, value: 0 })
    own.at = 1_100
    await bar.tell({ label: 'Drawing the diagram of “plan.drawio”', value: null })
    own.at = 1_150
    let rested: () => void = () => undefined
    own.rest = (ms) => {
      own.asked.push(`rest ${ms}`)
      return new Promise((resolve) => (rested = resolve))
    }
    const ending = bar.ends(true)
    expect(state()).toEqual({ bar: { label: 'Drawing the diagram of “plan.drawio”', value: null }, said: 'Converting “plan.drawio”', busy: null })
    await vi.waitFor(() => expect(own.asked).toEqual(['frame', 'frame', 'frame', `rest ${SHOWN_AT_LEAST - 150}`]))
    expect(state().bar).not.toBeNull()
    rested()
    await ending
    expect(state()).toEqual({ bar: null, said: '', busy: null })
  })

  it('goes with the first drawn frame of the diagram where the reading took longer than the bar is shown at the least', async () => {
    const own = handedIn()
    const bar = convert('plan.drawio', FIRST, own)
    await bar.tell({ label: FIRST, value: 0 })
    own.at = SHOWN_AT_LEAST
    await bar.ends(true)
    expect(own.asked).toEqual(['frame', 'frame'])
    expect(state().bar).toBeNull()
  })

  it('a bar that is only shown longer never ends or turns the bar of the file that came after it', async () => {
    const first = handedIn()
    let rested: () => void = () => undefined
    first.rest = () => new Promise((resolve) => (rested = resolve))
    const earlier = convert('first.drawio', 'Converting “first.drawio”', first)
    await earlier.tell({ label: 'Converting “first.drawio”', value: 0 })
    const ending = earlier.ends(true)
    const later = convert('second.drawio', 'Converting “second.drawio”', handedIn())
    await later.tell({ label: 'Converting “second.drawio”', value: 0 })
    await earlier.tell({ label: 'late', value: 1 })
    rested()
    await ending
    expect(state()).toEqual({ bar: { label: 'Converting “second.drawio”', value: 0 }, said: 'Converting “second.drawio”', busy: 'second.drawio' })
  })

  it.each<[what: string, fails: (own: ReturnType<typeof handedIn>) => void]>([
    ['a frame that rejects', (own) => (own.frame = () => Promise.reject(new Error('no frame')))],
    [
      'a frame that throws',
      (own) =>
        (own.frame = () => {
          throw new Error('no frame')
        }),
    ],
    ['a rest that rejects', (own) => (own.rest = () => Promise.reject(new Error('no rest')))],
    [
      'a time that throws',
      (own) =>
        (own.now = () => {
          throw new Error('no time')
        }),
    ],
  ])('always ends: with %s the bar over the diagram goes, and the end itself fails for nobody', async (_what, fails) => {
    const own = handedIn()
    const bar = convert('plan.drawio', FIRST, own)
    await bar.tell({ label: FIRST, value: 0 })
    fails(own)
    await expect(bar.ends(true)).resolves.toBeUndefined()
    expect(state()).toEqual({ bar: null, said: '', busy: null })
  })

  it('draws no bar for a report that comes after the end: not after a file that was not opened, and not while the bar is only shown longer', async () => {
    const own = handedIn()
    const refused = convert('plan.drawio', FIRST, own)
    await refused.ends(false)
    await refused.tell({ label: 'late', value: 0.5 })
    expect([state(), own.asked]).toEqual([{ bar: null, said: '', busy: null }, []])

    let rested: () => void = () => undefined
    own.rest = () => new Promise((resolve) => (rested = resolve))
    const opened = convert('plan.drawio', FIRST, own)
    await opened.tell({ label: 'Drawing the diagram of “plan.drawio”', value: null })
    const ending = opened.ends(true)
    await opened.tell({ label: 'late', value: 0.5 })
    expect(state()).toEqual({ bar: { label: 'Drawing the diagram of “plan.drawio”', value: null }, said: FIRST, busy: null })
    rested()
    await ending
    await opened.tell({ label: 'later still', value: 0.9 })
    expect(state()).toEqual({ bar: null, said: '', busy: null })
  })
})

describe('the frame that a report waits for in a page', () => {
  const frames: Array<() => void> = []

  beforeEach(() => {
    frames.length = 0
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    vi.stubGlobal('requestAnimationFrame', (drawn: () => void) => frames.push(drawn))
    return () => {
      vi.useRealTimers()
      vi.unstubAllGlobals()
    }
  })

  /** Whether the wait has ended, once every promise that was ready has run. */
  async function ended(wait: Promise<void>): Promise<boolean> {
    let over = false
    void wait.then(() => (over = true))
    await vi.advanceTimersByTimeAsync(0)
    return over
  }

  it('ends a turn of the timers after the frame, not with the frame: the frame is painted by then', async () => {
    const wait = waits.frame()
    expect(await ended(wait)).toBe(false)
    frames[0]()
    let over = false
    void wait.then(() => (over = true))
    await Promise.resolve()
    expect(over).toBe(false)
    expect(await ended(wait)).toBe(true)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('ends by a bound of its own in a page that draws no frame, so that the reading never stands still', async () => {
    const wait = waits.frame()
    await vi.advanceTimersByTimeAsync(FRAME_BOUND - 1)
    expect(await ended(wait)).toBe(false)
    await vi.advanceTimersByTimeAsync(1)
    expect(await ended(wait)).toBe(true)
    expect(frames).toHaveLength(1)
  })

  it('leaves no bar in a browser that has no frames to ask for: a report fails for the one that tells it, and the end goes through', async () => {
    vi.stubGlobal('requestAnimationFrame', undefined)
    const bar = convert('plan.drawio', 'Converting “plan.drawio”')
    await expect(bar.tell({ label: 'Converting “plan.drawio”', value: 0 })).rejects.toThrow()
    expect(useConverting.getState().bar).toEqual({ label: 'Converting “plan.drawio”', value: 0 })
    await expect(bar.ends(true)).resolves.toBeUndefined()
    expect(useConverting.getState()).toEqual({ bar: null, said: '', busy: null })
  })
})

describe('the reading of a file that is being converted', () => {
  it('is waited for no longer than its bound, four times the bound of the loading: an answer that has not come by then counts as none, and what comes later is heard by nobody', async () => {
    const own = handedIn()
    let passed: () => void = () => undefined
    own.rest = (ms) => {
      own.asked.push(`rest ${ms}`)
      return new Promise((resolve) => (passed = resolve))
    }
    const bar = convert('plan.drawio', FIRST, own)
    expect(await bar.read(Promise.resolve('the diagram'))).toBe('the diagram')
    await expect(bar.read(Promise.reject(new Error('no such file')))).rejects.toThrow('no such file')
    let answers: (answer: string) => void = () => undefined
    const late = bar.read(new Promise<string>((resolve) => (answers = resolve)))
    passed()
    expect(await late).toBeNull()
    answers('too late')
    expect(own.asked).toEqual([`rest ${READ_BOUND}`, `rest ${READ_BOUND}`, `rest ${READ_BOUND}`])
    expect([READ_BOUND, LOAD_BOUND]).toEqual([60_000, 15_000])
    // The state is the door's to end: the bar stands until it does.
    expect(state()).toEqual({ bar: { label: FIRST, value: null }, said: FIRST, busy: 'plan.drawio' })
  })
})
