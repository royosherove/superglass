import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { memoryStorage } from '../../store/testkit'

/**
 * A person's choice of whether the layers have their names on the stage, and how this browser keeps it: one
 * object under `superglass.layerNames`, read once a page, kept while the names are gone and removed once they
 * stay.
 */

const KEY = 'superglass.layerNames'

/** The module, and the stage's own question, as a page that loads with `kept` in the browser's memory has them. */
async function pageWith(kept: string | null) {
  if (kept === null) localStorage.removeItem(KEY)
  else localStorage.setItem(KEY, kept)
  vi.resetModules()
  const choice = await import('./layerNameChoices')
  const { nameTabsOnStage } = await import('../../scene/stage/sheets/nameTabs')
  return { ...choice, onStage: nameTabsOnStage }
}

beforeEach(() => vi.stubGlobal('localStorage', memoryStorage()))
afterEach(() => vi.unstubAllGlobals())

describe('whether the layers have their names on the stage, as this browser keeps it', () => {
  it('they stay on a page that kept nothing, or kept what is no choice', async () => {
    for (const kept of [null, '{"shown":"sometimes"}', 'not json']) {
      const page = await pageWith(kept)
      expect([page.layerNamesShown(), page.layerNamesAtDefault(), page.onStage()], String(kept)).toEqual(['always', true, true])
    }
  })

  it('they are gone on a page that kept "never" under superglass.layerNames: the stage knows as the page loads, before anybody asks the choice', async () => {
    const page = await pageWith('{"shown":"never"}')
    expect(page.onStage()).toBe(false)
    expect([page.layerNamesShown(), page.layerNamesAtDefault()]).toEqual(['never', false])
  })

  it('a choice holds at once, is kept, and the stage knows it before whoever draws by it is told; the same choice again tells nobody', async () => {
    const page = await pageWith(null)
    const told: boolean[] = []
    const end = page.onLayerNamesChange(() => told.push(page.onStage()))
    page.chooseLayerNames('never')
    expect([page.layerNamesShown(), JSON.parse(localStorage.getItem(KEY)!), told]).toEqual(['never', { shown: 'never' }, [false]])
    page.chooseLayerNames('never')
    expect(told).toEqual([false])
    end()
    page.chooseLayerNames('always')
    expect([told, page.onStage()]).toEqual([[false], true])
  })

  it('names that stay are kept as nothing: the choice and the reset both remove what was kept', async () => {
    const page = await pageWith('{"shown":"never"}')
    page.chooseLayerNames('always')
    expect(localStorage.getItem(KEY)).toBeNull()
    page.chooseLayerNames('never')
    page.resetLayerNames()
    expect([page.layerNamesShown(), page.onStage(), localStorage.getItem(KEY)]).toEqual(['always', true, null])
  })

  it('a second window follows a choice made in the first: told by the browser that the key changed, it reads what is kept anew and tells whoever draws by it', async () => {
    const thisWindow = new EventTarget()
    vi.stubGlobal('window', thisWindow)
    const page = await pageWith(null)
    const told = vi.fn()
    page.onLayerNamesChange(told)
    const changedElsewhere = (key: string | null) => thisWindow.dispatchEvent(Object.assign(new Event('storage'), { key }))

    localStorage.setItem(KEY, '{"shown":"never"}')
    changedElsewhere('superglass.another')
    expect([told.mock.calls.length, page.onStage()]).toEqual([0, true])
    changedElsewhere(KEY)
    expect([told.mock.calls.length, page.layerNamesShown(), page.onStage()]).toEqual([1, 'never', false])
    // Everything the browser kept was cleared in the other window: the names stay again.
    localStorage.removeItem(KEY)
    changedElsewhere(null)
    expect([told.mock.calls.length, page.layerNamesShown(), page.onStage()]).toEqual([2, 'always', true])
  })
})
