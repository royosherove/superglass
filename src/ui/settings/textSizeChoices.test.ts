// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { memoryStorage } from '../../store/testkit'
import { sizesOf, USUAL } from './textSizeChoice'
import type { TextStep } from './textSizeChoice'

/**
 * A person's choice of the interface text's size as this browser keeps it: one object under `superglass.textSize`,
 * read once a page, kept while it is not the usual size and removed when it is; and the page's root, laid by it.
 */

const KEY = 'superglass.textSize'

/** The module as a page that loads with `kept` in the browser's memory has it. */
async function pageWith(kept: string | null): Promise<typeof import('./textSizeChoices')> {
  if (kept === null) localStorage.removeItem(KEY)
  else localStorage.setItem(KEY, kept)
  vi.resetModules()
  return import('./textSizeChoices')
}

const root = () => document.documentElement

/** What is written on the page's root: the step, and each of the five sizes that is set there. */
const laid = () => ({ step: root().getAttribute('data-text-size'), style: root().getAttribute('style') })

/** The root as a step lays it. */
const laidAt = (step: TextStep) => ({
  step,
  style: Object.entries(sizesOf(step))
    .map(([name, px]) => `--text-${name}: ${px}px;`)
    .join(' '),
})

const BARE = { step: null, style: null }

beforeEach(() => {
  vi.stubGlobal('localStorage', memoryStorage())
  root().removeAttribute('style')
  root().removeAttribute('data-text-size')
})
afterEach(() => vi.unstubAllGlobals())

describe('the interface text size a person chose, as this browser keeps it', () => {
  it('is the usual size in a browser that keeps nothing', async () => {
    const page = await pageWith(null)
    expect(page.textSizeInUse()).toEqual(USUAL)
  })

  it('is what the browser kept, read once: the same object at every asking', async () => {
    const page = await pageWith('{"step":"130"}')
    expect(page.textSizeInUse()).toEqual({ step: '130' })
    localStorage.setItem(KEY, '{"step":"150"}')
    expect(page.textSizeInUse()).toBe(page.textSizeInUse())
    expect(page.textSizeInUse().step).toBe('130')
  })

  it('gives a kept step it does not know the usual size', async () => {
    const page = await pageWith('{"step":"200"}')
    expect(page.textSizeInUse()).toEqual(USUAL)
  })

  it('reads the usual size from what is not a kept choice', async () => {
    const page = await pageWith('not json')
    expect(page.textSizeInUse()).toEqual(USUAL)
  })

  it('holds a choice at once, keeps it whole, and tells who draws by it', async () => {
    const page = await pageWith(null)
    const told = vi.fn()
    page.onTextSizeChange(told)
    page.chooseTextSize('130')
    expect(page.textSizeInUse().step).toBe('130')
    expect(JSON.parse(localStorage.getItem(KEY) ?? 'null')).toEqual({ step: '130' })
    expect(told).toHaveBeenCalledTimes(1)
  })

  it('tells nobody, and writes nothing, for a choice that is already so', async () => {
    const page = await pageWith(null)
    const told = vi.fn()
    page.onTextSizeChange(told)
    page.chooseTextSize('100')
    page.resetTextSize()
    expect(told).not.toHaveBeenCalled()
    expect(localStorage.getItem(KEY)).toBeNull()
    expect(laid()).toEqual(BARE)
  })

  it('no longer tells a reader that ended the telling', async () => {
    const page = await pageWith(null)
    const told = vi.fn()
    page.onTextSizeChange(told)()
    page.chooseTextSize('115')
    expect(told).not.toHaveBeenCalled()
  })

  it('keeps nothing once the size is the usual one again, by hand or by the reset', async () => {
    const page = await pageWith(null)
    page.chooseTextSize('150')
    page.chooseTextSize('100')
    expect(localStorage.getItem(KEY)).toBeNull()
    page.chooseTextSize('115')
    page.resetTextSize()
    expect(page.textSizeInUse()).toEqual(USUAL)
    expect(localStorage.getItem(KEY)).toBeNull()
  })

  it('is read anew by the next page: a choice is there after a reload', async () => {
    const page = await pageWith(null)
    page.chooseTextSize('150')
    const next = await pageWith(localStorage.getItem(KEY))
    expect(next.textSizeInUse()).toEqual({ step: '150' })
  })
})

describe('the page’s root', () => {
  it('is not touched by a page that loads at the usual size', async () => {
    await pageWith(null)
    expect(laid()).toEqual(BARE)
  })

  it('is laid as the page loads with a kept size: the five sizes in whole px and the step beside them', async () => {
    await pageWith('{"step":"130"}')
    expect(laid()).toEqual(laidAt('130'))
    expect(laid().style).toBe('--text-xs: 14px; --text-sm: 16px; --text-md: 17px; --text-lg: 20px; --text-xl: 25px;')
  })

  it('is laid anew at each choice, and bare again at the usual size, by hand and by the reset', async () => {
    const page = await pageWith(null)
    page.chooseTextSize('115')
    expect(laid()).toEqual(laidAt('115'))
    page.chooseTextSize('150')
    expect(laid()).toEqual(laidAt('150'))
    page.chooseTextSize('100')
    expect(laid()).toEqual(BARE)
    page.chooseTextSize('130')
    page.resetTextSize()
    expect(laid()).toEqual(BARE)
  })

  it('keeps what else is written on it when the sizes are taken away', async () => {
    root().style.setProperty('color', 'red')
    const page = await pageWith(null)
    page.chooseTextSize('130')
    page.resetTextSize()
    expect(laid()).toEqual({ step: null, style: 'color: red;' })
  })
})

describe('a second window of this browser', () => {
  it('follows a choice made in the first: told that the key changed, it reads what is kept anew, lays its root and tells whoever draws by it', async () => {
    const page = await pageWith(null)
    const told = vi.fn()
    page.onTextSizeChange(told)
    const changedElsewhere = (key: string | null) => window.dispatchEvent(Object.assign(new Event('storage'), { key }))

    localStorage.setItem(KEY, '{"step":"130"}')
    changedElsewhere('superglass.another')
    expect([told.mock.calls.length, page.textSizeInUse().step, laid()]).toEqual([0, '100', BARE])
    changedElsewhere(KEY)
    expect([told.mock.calls.length, page.textSizeInUse().step, laid()]).toEqual([1, '130', laidAt('130')])
    // Everything the browser kept was cleared in the other window: the usual size again.
    localStorage.removeItem(KEY)
    changedElsewhere(null)
    expect([told.mock.calls.length, page.textSizeInUse().step, laid()]).toEqual([2, '100', BARE])
  })
})
