import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_CHOICE } from '../../startEnd/flag/choice'
import { memoryStorage } from '../../store/testkit'

/**
 * A person's choice of the flags' look and motion as this browser keeps it: one object under `superglass.startEnd`,
 * read once a page, kept while it differs from the defaults and removed when it does not.
 */

const KEY = 'superglass.startEnd'

/** The module as a page that loads with `kept` in the browser's memory has it. */
async function pageWith(kept: string | null): Promise<typeof import('./startEndChoices')> {
  if (kept === null) localStorage.removeItem(KEY)
  else localStorage.setItem(KEY, kept)
  vi.resetModules()
  return import('./startEndChoices')
}

beforeEach(() => vi.stubGlobal('localStorage', memoryStorage()))
afterEach(() => vi.unstubAllGlobals())

describe('the kept choice of the start and end flags', () => {
  it('is the defaults in a browser that keeps nothing', async () => {
    expect((await pageWith(null)).flagChoice()).toEqual(DEFAULT_CHOICE)
  })

  it('is what the browser keeps under superglass.startEnd, field by field; what is no choice of a field is its default', async () => {
    expect((await pageWith('{"shown":"never"}')).flagChoice()).toEqual({ ...DEFAULT_CHOICE, shown: 'never' })
    expect((await pageWith('{"motion":"always","end":"triangle","colour":"red","pole":"gold"}')).flagChoice()).toEqual({ ...DEFAULT_CHOICE, motion: 'always' })
    expect((await pageWith('{"size":"small","colour":"sky"}')).flagChoice()).toEqual({ ...DEFAULT_CHOICE, size: 'small', colour: 'sky' })
    expect((await pageWith('not json')).flagChoice()).toEqual(DEFAULT_CHOICE)
  })

  it('a choice holds at once, is kept as one object, and whoever draws by it is told', async () => {
    const page = await pageWith(null)
    const told = vi.fn()
    const end = page.onFlagChoiceChange(told)
    page.chooseFlag('end', 'square')
    expect(page.flagChoice()).toEqual({ ...DEFAULT_CHOICE, end: 'square' })
    expect(JSON.parse(localStorage.getItem(KEY)!)).toEqual({ ...DEFAULT_CHOICE, end: 'square' })
    expect(told).toHaveBeenCalledTimes(1)
    // The choice that is made already tells nobody.
    page.chooseFlag('end', 'square')
    expect(told).toHaveBeenCalledTimes(1)
    end()
    page.chooseFlag('motion', 'still')
    expect(told).toHaveBeenCalledTimes(1)
    // The next page reads what was kept.
    expect((await pageWith(localStorage.getItem(KEY))).flagChoice()).toEqual({ ...DEFAULT_CHOICE, end: 'square', motion: 'still' })
  })

  it('keeps nothing once every field is its default again, by the reset or by hand', async () => {
    const page = await pageWith(null)
    page.chooseFlag('shown', 'never')
    expect(localStorage.getItem(KEY)).not.toBeNull()
    page.chooseFlag('shown', 'always')
    expect(localStorage.getItem(KEY)).toBeNull()
    page.chooseFlag('motion', 'always')
    page.resetFlagChoice()
    expect(page.flagChoice()).toEqual(DEFAULT_CHOICE)
    expect(localStorage.getItem(KEY)).toBeNull()
  })
})
