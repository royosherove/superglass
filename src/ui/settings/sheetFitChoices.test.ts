import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { memoryStorage } from '../../store/testkit'

/**
 * A person's choice of what a layer sheet fits in the 3D view, and how this browser keeps it: one object under
 * `superglass.sheetFit`, read once a page, kept while every sheet fits the whole drawing and removed once each
 * fits its own shapes.
 */

const KEY = 'superglass.sheetFit'

/** The module, and the stage's own question, as a page that loads with `kept` in the browser's memory has them. */
async function pageWith(kept: string | null) {
  if (kept === null) localStorage.removeItem(KEY)
  else localStorage.setItem(KEY, kept)
  vi.resetModules()
  const choice = await import('./sheetFitChoices')
  const { sheetsFitOwnShapes } = await import('../../scene/stage/sheets/sheetFit')
  return { ...choice, own: sheetsFitOwnShapes }
}

beforeEach(() => vi.stubGlobal('localStorage', memoryStorage()))
afterEach(() => vi.unstubAllGlobals())

describe('what a layer sheet fits in the 3D view, as this browser keeps it', () => {
  it('where nobody chose, each sheet fits its own shapes: without a page, and on a page that kept nothing or kept what is no choice', async () => {
    vi.resetModules()
    expect((await import('../../scene/stage/sheets/sheetFit')).sheetsFitOwnShapes()).toBe(true)
    for (const kept of [null, '{"fit":"sideways"}', '{"fit":true}', 'not json']) {
      const page = await pageWith(kept)
      expect([page.own(), page.sheetFit(), page.sheetFitAtDefault()], String(kept)).toEqual([true, 'own', true])
    }
  })

  it('every sheet fits the whole drawing on a page that kept it under superglass.sheetFit: the stage knows as the page loads, before anybody asks the choice', async () => {
    const page = await pageWith('{"fit":"whole"}')
    expect([page.own(), page.sheetFitAtDefault()]).toEqual([false, false])
  })

  it('a choice holds at once, is kept, and the stage knows it before whoever draws by it is told; the same choice again tells nobody', async () => {
    const page = await pageWith(null)
    const told: boolean[] = []
    const end = page.onSheetFitChange(() => told.push(page.own()))
    page.chooseSheetFit('whole')
    expect([page.own(), JSON.parse(localStorage.getItem(KEY)!), told]).toEqual([false, { fit: 'whole' }, [false]])
    page.chooseSheetFit('whole')
    expect(told).toEqual([false])
    end()
    page.chooseSheetFit('own')
    expect([told, page.own()]).toEqual([[false], true])
  })

  it('its own shapes is kept as nothing: the choice and the reset both remove what was kept', async () => {
    const page = await pageWith('{"fit":"whole"}')
    page.chooseSheetFit('own')
    expect(localStorage.getItem(KEY)).toBeNull()
    page.chooseSheetFit('whole')
    page.resetSheetFit()
    expect([page.own(), page.sheetFitAtDefault(), localStorage.getItem(KEY)]).toEqual([true, true, null])
  })

  it('a second window follows a choice made in the first: told by the browser that the key changed, it reads what is kept anew and tells whoever draws by it', async () => {
    const thisWindow = new EventTarget()
    vi.stubGlobal('window', thisWindow)
    const page = await pageWith(null)
    const told = vi.fn()
    page.onSheetFitChange(told)
    const changedElsewhere = (key: string | null) => thisWindow.dispatchEvent(Object.assign(new Event('storage'), { key }))

    localStorage.setItem(KEY, '{"fit":"whole"}')
    changedElsewhere('superglass.another')
    expect([told.mock.calls.length, page.own()]).toEqual([0, true])
    changedElsewhere(KEY)
    expect([told.mock.calls.length, page.own()]).toEqual([1, false])
    // Everything the browser kept was cleared in the other window: each sheet fits its own shapes again.
    localStorage.removeItem(KEY)
    changedElsewhere(null)
    expect([told.mock.calls.length, page.own()]).toEqual([2, true])
  })
})
