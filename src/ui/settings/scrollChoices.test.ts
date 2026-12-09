// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { storedElsewhere } from '../../store/doorTestkit'
import { memoryStorage } from '../../store/testkit'

/**
 * What scrolling on the diagram does as this browser keeps it: the plain word under `superglass.scroll`, read once a
 * page, nothing at the default; and the three messages that are said once.
 */

const KEY = 'superglass.scroll'

/** The module as a page that loads with `kept` in the browser's memory has it. */
async function pageWith(kept: Record<string, string> = {}): Promise<typeof import('./scrollChoices')> {
  for (const [key, value] of Object.entries(kept)) localStorage.setItem(key, value)
  vi.resetModules()
  return import('./scrollChoices')
}

/** What another window's writing tells this one. */
const heard = (key: string | null) => window.dispatchEvent(new StorageEvent('storage', { key }))

/** While a row says so, the door knows a key by other letters than the key is declared with. */
const door = vi.hoisted(() => ({ elsewhere: false }))
vi.mock('../../store/browserMemory', async (original) =>
  (await import('../../store/doorTestkit')).doorHearingElsewhere(await original<typeof import('../../store/browserMemory')>(), () => door.elsewhere),
)

beforeEach(() => vi.stubGlobal('localStorage', memoryStorage()))
afterEach(() => {
  vi.unstubAllGlobals()
  door.elsewhere = false
})

describe('what scrolling does, as this browser keeps it', () => {
  it('zooms in a browser that keeps nothing, and where what is kept is no value', async () => {
    expect((await pageWith()).scrollInUse()).toBe('zoom')
    expect((await pageWith({ [KEY]: 'wheel' })).scrollInUse()).toBe('zoom')
  })

  it('is the kept word on a page that loads with one', async () => {
    expect((await pageWith({ [KEY]: 'byDevice' })).scrollInUse()).toBe('byDevice')
  })

  it('keeps a choice as its plain word, at once, and tells who says it', async () => {
    const page = await pageWith()
    const told = vi.fn()
    page.onScrollChange(told)
    page.chooseScroll('pan')
    expect(page.scrollInUse()).toBe('pan')
    expect(localStorage.getItem(KEY)).toBe('pan')
    expect(told).toHaveBeenCalledTimes(1)
  })

  it('keeps nothing once the default is chosen again, by hand or by a reset', async () => {
    const page = await pageWith({ [KEY]: 'pan' })
    page.chooseScroll('zoom')
    expect(localStorage.getItem(KEY)).toBeNull()
    page.chooseScroll('byDevice')
    page.resetScroll()
    expect(page.scrollInUse()).toBe('zoom')
    expect(localStorage.getItem(KEY)).toBeNull()
  })

  it('follows a choice made in another window of this browser', async () => {
    const page = await pageWith()
    const told = vi.fn()
    page.onScrollChange(told)
    localStorage.setItem(KEY, 'byDevice')
    heard(KEY)
    expect(page.scrollInUse()).toBe('byDevice')
    expect(told).toHaveBeenCalledTimes(1)
    heard('superglass.pointer')
    expect(told).toHaveBeenCalledTimes(1)
  })

  it('a listener hears a key by the door\'s answer, not by its letters', async () => {
    door.elsewhere = true
    const page = await pageWith()
    const told = vi.fn()
    page.onScrollChange(told)
    // The letters that the key is declared with are nobody's to a door that knows it by others.
    heard(KEY)
    expect(told).not.toHaveBeenCalled()
    heard(storedElsewhere(KEY))
    expect(told).toHaveBeenCalledTimes(1)
  })
})

describe('what the stage tells of a scroll', () => {
  it('reaches whoever hears, until they stop hearing', async () => {
    const page = await pageWith()
    const heard = vi.fn()
    const stop = page.onScrollCarriedOut(heard)
    page.scrollCarriedOut('zoom', 'trackpad', 'zoom')
    expect(heard).toHaveBeenCalledWith('zoom', 'trackpad', 'zoom')
    stop()
    page.scrollCarriedOut('zoom', 'trackpad', 'zoom')
    expect(heard).toHaveBeenCalledTimes(1)
  })
})

describe('the messages that are said once', () => {
  it('are owed in a browser that keeps nothing, and said for good once kept', async () => {
    const page = await pageWith()
    expect(page.isSaid('panned')).toBe(false)
    page.keepSaid('panned')
    expect(page.isSaid('panned')).toBe(true)
    expect(localStorage.getItem('superglass.scrollPanSaid')).toBe('on')
    expect((await pageWith()).isSaid('panned')).toBe(true)
    expect(page.isSaid('wheelPanned')).toBe(false)
  })

  it('the word about the default is not owed to who made a choice, whatever they chose', async () => {
    const page = await pageWith()
    page.chooseScroll('zoom')
    expect(page.isSaid('zoomed')).toBe(true)
    expect(localStorage.getItem('superglass.scrollSaid')).toBe('on')
  })

  it('a reset leaves what was said as said and owes nothing anew', async () => {
    const page = await pageWith({ [KEY]: 'pan', 'superglass.scrollWheelSaid': 'on' })
    page.resetScroll()
    expect(page.isSaid('wheelPanned')).toBe(true)
    expect(page.isSaid('zoomed')).toBe(false)
  })

  it('what another window said is said here too', async () => {
    const page = await pageWith()
    expect(page.isSaid('zoomed')).toBe(false)
    localStorage.setItem('superglass.scrollSaid', 'on')
    heard('superglass.scrollSaid')
    expect(page.isSaid('zoomed')).toBe(true)
  })
})
