import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { memoryStorage } from '../../store/testkit'

/**
 * A person's choice of where a shape's card appears, and how this browser keeps it: one object under
 * `superglass.cardAppears`, read once a page, kept while it is beside the shape and removed when it is the corner.
 */

const KEY = 'superglass.cardAppears'

/** The module as a page that loads with `kept` in the browser's memory has it. */
async function pageWith(kept: string | null): Promise<typeof import('./cardAppearsChoices')> {
  if (kept === null) localStorage.removeItem(KEY)
  else localStorage.setItem(KEY, kept)
  vi.resetModules()
  return import('./cardAppearsChoices')
}

beforeEach(() => {
  vi.stubGlobal('localStorage', memoryStorage())
  // A page with a window, so that the choice hears what another window of the browser kept.
  vi.stubGlobal('window', new EventTarget())
})
afterEach(() => vi.unstubAllGlobals())

describe('where a shape’s card appears, as this browser keeps it', () => {
  it('offers two places, the corner first, and the corner is what the app opens with', async () => {
    const page = await pageWith(null)

    expect(page.CARD_APPEARS).toEqual([
      { value: 'corner', label: 'In the nearest corner', onLine: 'In the corner' },
      { value: 'beside', label: 'Beside the shape' },
    ])
    expect(page.USUAL_APPEARS).toBe('corner')
  })

  it('is the nearest corner on a page that kept nothing, or kept what is no choice', async () => {
    expect((await pageWith(null)).cardAppears()).toBe('corner')
    expect((await pageWith('{"appears":"in the middle"}')).cardAppears()).toBe('corner')
    expect((await pageWith('not json')).cardAppears()).toBe('corner')
  })

  it('is what the browser keeps under superglass.cardAppears', async () => {
    expect((await pageWith('{"appears":"beside"}')).cardAppears()).toBe('beside')
    expect((await pageWith('{"appears":"corner"}')).cardAppears()).toBe('corner')
  })

  it('a choice holds at once, is kept, and whoever goes by it is told; the same choice again tells nobody', async () => {
    const page = await pageWith(null)
    const told = vi.fn()
    const end = page.onCardAppearsChange(told)

    page.chooseCardAppears('beside')
    expect(page.cardAppears()).toBe('beside')
    expect(JSON.parse(localStorage.getItem(KEY)!)).toEqual({ appears: 'beside' })
    expect(told).toHaveBeenCalledTimes(1)

    page.chooseCardAppears('beside')
    expect(told).toHaveBeenCalledTimes(1)
    end()
    page.chooseCardAppears('corner')
    expect(told).toHaveBeenCalledTimes(1)
  })

  it('nothing is kept once the choice is the corner again, by the choice or by the reset', async () => {
    const page = await pageWith('{"appears":"beside"}')

    page.resetCardAppears()
    expect(page.cardAppears()).toBe('corner')
    expect(localStorage.getItem(KEY)).toBeNull()

    page.chooseCardAppears('beside')
    page.chooseCardAppears('corner')
    expect(localStorage.getItem(KEY)).toBeNull()
  })

  it('a second window follows a choice made in the first, and hears no other key', async () => {
    const page = await pageWith(null)
    const told = vi.fn()
    page.onCardAppearsChange(told)
    const kept = (key: string | null): void => void window.dispatchEvent(Object.assign(new Event('storage'), { key }))
    // The page has read what the browser kept, once, before the other window chooses.
    expect(page.cardAppears()).toBe('corner')

    localStorage.setItem(KEY, '{"appears":"beside"}')
    kept('superglass.card')
    expect([page.cardAppears(), told.mock.calls.length]).toEqual(['corner', 0])

    kept(KEY)
    expect([page.cardAppears(), told.mock.calls.length]).toEqual(['beside', 1])
  })
})
