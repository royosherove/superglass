import { afterEach, describe, expect, it, vi } from 'vitest'
import { readingTime, STORE_HOLDS, STORE_SHORTEST_MS } from '../ui/chrome/toastTiming'

/**
 * How long the store holds a toast: by its length: 3.2 s for a toast of up to 60
 * characters, 50 ms more for every character beyond, 12 s at the most; an error at least its 6 s.
 */

/** A fresh copy of the store's module, as a page load would make it. */
async function loadStore() {
  vi.resetModules()
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {} })
  return import('./uiStore')
}

/** The state of a fresh copy of the store. */
async function load() {
  const { useUI } = await loadStore()
  return () => useUI.getState()
}

/** How long the store holds this toast, in ms: it is up one millisecond before, and gone at that time. */
async function life(message: string, tone?: 'info' | 'success' | 'error'): Promise<number> {
  const ui = await load()
  ui().toast(message, tone)
  let ms = 0
  while (ui().toasts.length > 0 && ms < 30_000) {
    vi.advanceTimersByTime(50)
    ms += 50
  }
  return ms
}

const text = (length: number): string => 'x'.repeat(length)

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.resetModules()
})

describe('how long the store holds a toast', () => {
  it('a short toast keeps its 3.2 s, to the millisecond', async () => {
    vi.useFakeTimers()
    const ui = await load()
    ui().toast('Wrapped 3 shapes in “Step”.', 'success')
    vi.advanceTimersByTime(3199)
    expect(ui().toasts).toHaveLength(1)
    vi.advanceTimersByTime(1)
    expect(ui().toasts).toHaveLength(0)
    // Up to 60 characters, whatever the tone but an error.
    expect(await life(text(1))).toBe(3200)
    expect(await life(text(60), 'success')).toBe(3200)
    expect(STORE_SHORTEST_MS).toBe(3200)
  })

  it('a message that is said to stay is let go by no timer: it goes when it is dismissed, and one said beside it keeps its own time', async () => {
    vi.useFakeTimers()
    const ui = await load()
    const said = (): string[] => ui().toasts.map((toast) => toast.message)
    ui().toast('Three shapes stand out.', 'info', { stays: true })
    ui().toast('Saved.')
    vi.advanceTimersByTime(3199)
    expect(said()).toEqual(['Three shapes stand out.', 'Saved.'])
    vi.advanceTimersByTime(1)
    expect(said()).toEqual(['Three shapes stand out.'])
    vi.advanceTimersByTime(600_000)
    expect(said()).toEqual(['Three shapes stand out.'])
    ui().dismissToast(ui().toasts[0].id)
    expect(said()).toEqual([])
  })

  it('a message that stays and is said again as a plain one has the time of a plain one again', async () => {
    vi.useFakeTimers()
    const ui = await load()
    ui().toast('Three shapes stand out.', 'info', { stays: true })
    ui().toast('Three shapes stand out.')
    vi.advanceTimersByTime(3200)
    expect(ui().toasts).toEqual([])
  })

  it('a longer one stays 50 ms more for every character beyond 60, and 12 s at the most', async () => {
    vi.useFakeTimers()
    expect(await life(text(61))).toBe(3250)
    expect(await life(text(100))).toBe(5200)
    // Unwrap's toast on "AI software factory": 209 characters stood 3.2 s.
    expect(await life(text(209), 'success')).toBe(10_650)
    expect(await life(text(236))).toBe(12_000)
    expect(await life(text(2000))).toBe(12_000)
    // Its length is that of what it says: blanks around it do not count.
    expect(await life(`  ${text(60)}  `)).toBe(3200)
  })

  it('an error stays at least its 6 s, and by its length when that is longer', async () => {
    vi.useFakeTimers()
    expect(await life('That did not work.', 'error')).toBe(6000)
    expect(await life(text(116), 'error')).toBe(6000)
    expect(await life(text(209), 'error')).toBe(10_650)
  })

  it('lets go before the screen does, whatever the length: the screen’s own reading time is what a person gets', async () => {
    vi.useFakeTimers()
    for (const length of [1, 20, 21, 59, 60, 61, 66, 67, 120, 209, 235, 236, 333, 334, 1000]) {
      const held = await life(text(length))
      expect(held, `${length} characters`).toBeLessThan(readingTime(text(length), 'info') as number)
    }
  })
})

/**
 * The store holds the newest four toasts. One that makes way for a newer one gives its timer back at that
 * moment, so however many are said at once, only the toasts on the pile have a timer.
 */
describe('the pile of toasts and its timers', () => {
  const MANY = 2000

  /** A fresh store with `count` different messages said in one moment, and a count of how often it was set since. */
  async function saidAtOnce(count: number) {
    const { useUI } = await loadStore()
    for (let i = 0; i < count; i += 1) useUI.getState().toast(`Message ${i} of ${count}.`)
    const heard = { sets: 0 }
    useUI.subscribe(() => {
      heard.sets += 1
    })
    return { ui: () => useUI.getState(), heard }
  }

  it('2,000 different messages said in one moment leave one timer for each toast on the pile', async () => {
    vi.useFakeTimers()
    const { ui } = await saidAtOnce(MANY)
    expect(ui().toasts).toHaveLength(STORE_HOLDS)
    expect(vi.getTimerCount()).toBe(STORE_HOLDS)
  })

  it('when the time of all 2,000 is up, the store was set once for each toast on the pile', async () => {
    vi.useFakeTimers()
    const { ui, heard } = await saidAtOnce(MANY)
    vi.runAllTimers()
    expect(ui().toasts).toEqual([])
    expect(heard.sets).toBe(STORE_HOLDS)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('a toast that was pushed off the pile takes no later one down and tells nobody when its time would be up', async () => {
    vi.useFakeTimers()
    const { ui, heard } = await saidAtOnce(1)
    vi.advanceTimersByTime(3000)
    const later = ['Later 1.', 'Later 2.', 'Later 3.', 'Later 4.']
    for (const message of later) ui().toast(message)
    heard.sets = 0
    // 3,200 ms after the first was said: its time would be up now.
    vi.advanceTimersByTime(200)
    expect(heard.sets).toBe(0)
    expect(ui().toasts.map((t) => t.message)).toEqual(later)
    // The later ones go at their own time, 3,200 ms after they were said.
    vi.advanceTimersByTime(2999)
    expect(ui().toasts).toHaveLength(later.length)
    vi.advanceTimersByTime(1)
    expect(ui().toasts).toEqual([])
  })

  it('dismissing a toast that is not on the pile sets nothing', async () => {
    vi.useFakeTimers()
    const { ui, heard } = await saidAtOnce(2)
    const pile = ui().toasts
    ui().dismissToast(pile[1].id + 1)
    expect(heard.sets).toBe(0)
    expect(ui().toasts).toBe(pile)
    ui().dismissToast(pile[0].id)
    expect(heard.sets).toBe(1)
    expect(ui().toasts).toEqual([pile[1]])
    expect(vi.getTimerCount()).toBe(1)
  })

  it('the same message said again while it is up is one toast with one timer, up for as long again', async () => {
    vi.useFakeTimers()
    const ui = await load()
    ui().toast('Copied 2 shapes.')
    vi.advanceTimersByTime(3000)
    ui().toast('Copied 2 shapes.')
    expect(ui().toasts).toHaveLength(1)
    expect(vi.getTimerCount()).toBe(1)
    vi.advanceTimersByTime(3199)
    expect(ui().toasts).toHaveLength(1)
    vi.advanceTimersByTime(1)
    expect(ui().toasts).toEqual([])
  })

  it('a message that stays has no timer, on the pile and when it is pushed off it', async () => {
    vi.useFakeTimers()
    const ui = await load()
    ui().toast('Stays until it is dismissed.', 'info', { stays: true })
    expect(vi.getTimerCount()).toBe(0)
    vi.runAllTimers()
    expect(ui().toasts).toHaveLength(1)
    for (let i = 0; i < STORE_HOLDS; i += 1) ui().toast(`Plain ${i}.`)
    expect(ui().toasts.map((t) => t.message)).not.toContain('Stays until it is dismissed.')
    expect(vi.getTimerCount()).toBe(STORE_HOLDS)
  })

  it('names a toast as running out only while its timer takes it down, not when it is dismissed', async () => {
    vi.useFakeTimers()
    const { useUI, toastsRunningOut } = await loadStore()
    useUI.getState().toast('Dismissed by hand.')
    useUI.getState().toast('Left to run out.')
    const [dismissed, left] = useUI.getState().toasts.map((t) => t.id)
    const runningOut: number[][] = []
    useUI.subscribe(() => {
      runningOut.push([...toastsRunningOut])
    })
    useUI.getState().dismissToast(dismissed)
    vi.runAllTimers()
    expect(runningOut).toEqual([[], [left]])
    expect(toastsRunningOut.size).toBe(0)
  })
})
