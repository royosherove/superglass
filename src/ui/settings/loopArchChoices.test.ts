import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { memoryStorage } from '../../store/testkit'

/**
 * A person's choice of which trip of a loop stands as its arch in the 3D view, and how this browser keeps it:
 * one object under `superglass.loopArch`, read once a page, kept while it is the way back and removed once it
 * is the way out.
 */

const KEY = 'superglass.loopArch'

/** The module, and the stage's own question, as a page that loads with `kept` in the browser's memory has them. */
async function pageWith(kept: string | null) {
  if (kept === null) localStorage.removeItem(KEY)
  else localStorage.setItem(KEY, kept)
  vi.resetModules()
  const choice = await import('./loopArchChoices')
  const { archedTrip } = await import('../../scene/homeLoops/arched')
  return { ...choice, archedTrip }
}

beforeEach(() => vi.stubGlobal('localStorage', memoryStorage()))
afterEach(() => vi.unstubAllGlobals())

describe('which trip of a loop stands as its arch in the 3D view, as this browser keeps it', () => {
  it('where nobody chose, the arch of a loop is its way out: without a page, and on a page that kept nothing or kept what is no choice', async () => {
    vi.resetModules()
    expect((await import('../../scene/homeLoops/arched')).archedTrip()).toBe('wayOut')
    for (const kept of [null, '{"trip":"sideways"}', '{"trip":true}', 'not json']) {
      const page = await pageWith(kept)
      expect([page.archedTrip(), page.loopArchAtDefault()], String(kept)).toEqual(['wayOut', true])
    }
  })

  it('the arch is the way back on a page that kept it under superglass.loopArch: the stage knows as the page loads, before anybody asks the choice', async () => {
    const page = await pageWith('{"trip":"wayBack"}')
    expect([page.archedTrip(), page.loopArchAtDefault()]).toEqual(['wayBack', false])
  })

  it('a choice holds at once, is kept, and the stage knows it before whoever draws by it is told; the same choice again tells nobody', async () => {
    const page = await pageWith(null)
    const told: string[] = []
    const end = page.onLoopArchChange(() => told.push(page.archedTrip()))
    page.chooseLoopArch('wayBack')
    expect([page.archedTrip(), JSON.parse(localStorage.getItem(KEY)!), told]).toEqual(['wayBack', { trip: 'wayBack' }, ['wayBack']])
    page.chooseLoopArch('wayBack')
    expect(told).toEqual(['wayBack'])
    end()
    page.chooseLoopArch('wayOut')
    expect([told, page.archedTrip()]).toEqual([['wayBack'], 'wayOut'])
  })

  it('the way out is kept as nothing: the choice and the reset both remove what was kept', async () => {
    const page = await pageWith('{"trip":"wayBack"}')
    page.chooseLoopArch('wayOut')
    expect(localStorage.getItem(KEY)).toBeNull()
    page.chooseLoopArch('wayBack')
    page.resetLoopArch()
    expect([page.archedTrip(), page.loopArchAtDefault(), localStorage.getItem(KEY)]).toEqual(['wayOut', true, null])
  })

  it('a second window follows a choice made in the first: told by the browser that the key changed, it reads what is kept anew and tells whoever draws by it', async () => {
    const thisWindow = new EventTarget()
    vi.stubGlobal('window', thisWindow)
    const page = await pageWith(null)
    const told = vi.fn()
    page.onLoopArchChange(told)
    const changedElsewhere = (key: string | null) => thisWindow.dispatchEvent(Object.assign(new Event('storage'), { key }))

    localStorage.setItem(KEY, '{"trip":"wayBack"}')
    changedElsewhere('superglass.another')
    expect([told.mock.calls.length, page.archedTrip()]).toEqual([0, 'wayOut'])
    changedElsewhere(KEY)
    expect([told.mock.calls.length, page.archedTrip()]).toEqual([1, 'wayBack'])
    // Everything the browser kept was cleared in the other window: the arch is the way out again.
    localStorage.removeItem(KEY)
    changedElsewhere(null)
    expect([told.mock.calls.length, page.archedTrip()]).toEqual([2, 'wayOut'])
  })
})
