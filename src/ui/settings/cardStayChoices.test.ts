import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { memoryStorage } from '../../store/testkit'
import { CARD_STAYS, readStay, stayMs, USUAL_STAY, USUAL_STAY_MS } from '../whatIs/staysFor'

/**
 * A person's choice of how long a shape's card stays, and how this browser keeps it: one object under
 * `superglass.card`, read once a page, kept while it is not the usual and removed when it is.
 */

const KEY = 'superglass.card'

/** The module as a page that loads with `kept` in the browser's memory has it. */
async function pageWith(kept: string | null): Promise<typeof import('./cardStayChoices')> {
  if (kept === null) localStorage.removeItem(KEY)
  else localStorage.setItem(KEY, kept)
  vi.resetModules()
  return import('./cardStayChoices')
}

beforeEach(() => vi.stubGlobal('localStorage', memoryStorage()))
afterEach(() => vi.unstubAllGlobals())

describe('the times a shape’s card may stay', () => {
  it('are five, shortest first: half a second, 1 second, 2 seconds, 5 seconds, and until the person moves on; 1 second is the usual', () => {
    expect(CARD_STAYS.map((stay) => [stay.label, stay.ms])).toEqual([
      ['Half a second', 500],
      ['1 second', 1000],
      ['2 seconds', 2000],
      ['5 seconds', 5000],
      ['Until I move on to something else', null],
    ])
    expect([USUAL_STAY, stayMs(USUAL_STAY)]).toEqual(['one', USUAL_STAY_MS])
  })

  it('what is kept is read by its one field; nothing kept, or something no row offers, is the usual', () => {
    expect(readStay({ staysFor: 'five' })).toBe('five')
    expect(readStay({ staysFor: 'forever' })).toBe(USUAL_STAY)
    expect(readStay({})).toBe(USUAL_STAY)
    expect(readStay(null)).toBe(USUAL_STAY)
  })
})

describe('the choice as this browser keeps it', () => {
  it('is the usual second on a page that kept nothing, or kept what is no choice', async () => {
    expect((await pageWith(null)).cardStaysMs()).toBe(USUAL_STAY_MS)
    expect((await pageWith('{"staysFor":"a week"}')).cardStaysMs()).toBe(USUAL_STAY_MS)
    expect((await pageWith('not json')).cardStaysMs()).toBe(USUAL_STAY_MS)
  })

  it('is what the browser keeps under superglass.card', async () => {
    expect((await pageWith('{"staysFor":"two"}')).cardStaysMs()).toBe(2000)
    expect((await pageWith('{"staysFor":"untilMovedOn"}')).cardStaysMs()).toBeNull()
  })

  it('a choice holds at once, is kept, and whoever goes by it is told; the same choice again tells nobody', async () => {
    const page = await pageWith(null)
    const told = vi.fn()
    const end = page.onCardStayChange(told)
    page.chooseCardStay('five')
    expect(page.cardStaysMs()).toBe(5000)
    expect(JSON.parse(localStorage.getItem(KEY)!)).toEqual({ staysFor: 'five' })
    page.chooseCardStay('five')
    expect(told).toHaveBeenCalledTimes(1)
    end()
    page.chooseCardStay('half')
    expect(told).toHaveBeenCalledTimes(1)
    expect(page.cardStaysMs()).toBe(500)
  })

  it('the usual is kept as nothing: the choice and the reset both remove what was kept', async () => {
    const page = await pageWith('{"staysFor":"two"}')
    page.chooseCardStay('one')
    expect(localStorage.getItem(KEY)).toBeNull()
    page.chooseCardStay('five')
    page.resetCardStay()
    expect([page.cardStay(), localStorage.getItem(KEY)]).toEqual(['one', null])
  })

  it('a second window follows a choice made in the first: told by the browser that the key changed, it reads what is kept anew and tells whoever goes by it', async () => {
    const thisWindow = new EventTarget()
    vi.stubGlobal('window', thisWindow)
    const page = await pageWith(null)
    const told = vi.fn()
    page.onCardStayChange(told)
    expect(page.cardStaysMs()).toBe(USUAL_STAY_MS)
    const changedElsewhere = (key: string | null) => thisWindow.dispatchEvent(Object.assign(new Event('storage'), { key }))

    localStorage.setItem(KEY, '{"staysFor":"five"}')
    changedElsewhere('superglass.another')
    expect([told.mock.calls.length, page.cardStaysMs()]).toEqual([0, USUAL_STAY_MS])
    changedElsewhere(KEY)
    expect([told.mock.calls.length, page.cardStaysMs()]).toEqual([1, 5000])
    // Everything the browser kept was cleared in the other window: the usual second again.
    localStorage.removeItem(KEY)
    changedElsewhere(null)
    expect([told.mock.calls.length, page.cardStaysMs()]).toEqual([2, USUAL_STAY_MS])
  })
})
