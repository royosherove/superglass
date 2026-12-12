import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_MARKER } from '../../hereMarker/choice'
import { memoryStorage } from '../../store/testkit'

/**
 * A person's choice of the marker as this browser keeps it: one object under `superglass.marker`, read once a
 * page, kept while it differs from the defaults and removed when it does not.
 */

const KEY = 'superglass.marker'

/** The module as a page that loads with `kept` in the browser's memory has it. */
async function pageWith(kept: string | null): Promise<typeof import('./markerChoices')> {
  if (kept === null) localStorage.removeItem(KEY)
  else localStorage.setItem(KEY, kept)
  vi.resetModules()
  return import('./markerChoices')
}

beforeEach(() => vi.stubGlobal('localStorage', memoryStorage()))
afterEach(() => vi.unstubAllGlobals())

describe('the marker a person chose, as this browser keeps it', () => {
  it('is the defaults in a browser that keeps nothing', async () => {
    const page = await pageWith(null)
    expect(page.markerInUse()).toEqual(DEFAULT_MARKER)
  })

  it('is what the browser kept, read once: the same object at every asking', async () => {
    const page = await pageWith('{"shown":"never","shape":"arrow","colour":"#cc79a7","size":"large","pulses":"off"}')
    expect(page.markerInUse()).toEqual({ shown: 'never', shape: 'arrow', colour: '#cc79a7', size: 'large', pulses: 'off', appears: 'selecting' })
    localStorage.setItem(KEY, '{"shape":"pin"}')
    expect(page.markerInUse()).toBe(page.markerInUse())
    expect(page.markerInUse().shape).toBe('arrow')
  })

  it('gives a kept field it does not know its default, and keeps the others', async () => {
    const page = await pageWith('{"shown":"going","shape":"pin"}')
    expect(page.markerInUse()).toEqual({ ...DEFAULT_MARKER, shape: 'pin' })
  })

  it('reads the defaults from what is not a kept choice', async () => {
    const page = await pageWith('not json')
    expect(page.markerInUse()).toEqual(DEFAULT_MARKER)
  })

  it('holds a choice at once, keeps it whole, and tells who draws by it', async () => {
    const page = await pageWith(null)
    const told = vi.fn()
    page.onMarkerChange(told)
    page.chooseMarker('shown', 'never')
    expect(page.markerInUse().shown).toBe('never')
    expect(JSON.parse(localStorage.getItem(KEY) ?? 'null')).toEqual({ ...DEFAULT_MARKER, shown: 'never' })
    expect(told).toHaveBeenCalledTimes(1)
  })

  it('tells nobody, and writes nothing, for a choice that is already so', async () => {
    const page = await pageWith(null)
    const told = vi.fn()
    page.onMarkerChange(told)
    page.chooseMarker('shape', 'drop')
    expect(told).not.toHaveBeenCalled()
    expect(localStorage.getItem(KEY)).toBeNull()
  })

  it('no longer tells a reader that ended the telling', async () => {
    const page = await pageWith(null)
    const told = vi.fn()
    page.onMarkerChange(told)()
    page.chooseMarker('shape', 'pin')
    expect(told).not.toHaveBeenCalled()
  })

  it('keeps nothing once the choices are the defaults again, by hand or by the reset', async () => {
    const page = await pageWith(null)
    page.chooseMarker('shape', 'arrow')
    page.chooseMarker('shape', 'drop')
    expect(localStorage.getItem(KEY)).toBeNull()
    page.chooseMarker('colour', '#cc79a7')
    page.resetMarker()
    expect(page.markerInUse()).toEqual(DEFAULT_MARKER)
    expect(localStorage.getItem(KEY)).toBeNull()
  })

  it('is read anew by the next page: a choice is there after a reload', async () => {
    const page = await pageWith(null)
    page.chooseMarker('shape', 'arrow')
    page.chooseMarker('colour', '#cc79a7')
    const next = await pageWith(localStorage.getItem(KEY))
    expect(next.markerInUse()).toEqual({ ...DEFAULT_MARKER, shape: 'arrow', colour: '#cc79a7' })
  })
})
