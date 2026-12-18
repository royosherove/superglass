import { afterEach, describe, expect, it, vi } from 'vitest'
import { readingTime, STORE_SHORTEST_MS } from '../ui/chrome/toastTiming'

/**
 * How long the store holds a toast: by its length: 3.2 s for a toast of up to 60
 * characters, 50 ms more for every character beyond, 12 s at the most; an error at least its 6 s.
 */

/** A fresh copy of the store, as a page load would make it. */
async function load() {
  vi.resetModules()
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {} })
  const { useUI } = await import('./uiStore')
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

describe('how long the store holds a toast', () => {
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
    vi.resetModules()
  })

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
