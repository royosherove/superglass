import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_GESTURES } from '../../pointer/gestures'
import { memoryStorage } from '../../store/testkit'

/**
 * The table is read from the browser once for each page, so each case here is a page of its own: the module is
 * loaded anew after the browser's memory has been set.
 */
async function pageWith(kept: string | null): Promise<typeof import('./choices')> {
  if (kept === null) localStorage.removeItem('superglass.pointer')
  else localStorage.setItem('superglass.pointer', kept)
  vi.resetModules()
  return import('./choices')
}

beforeEach(() => vi.stubGlobal('localStorage', memoryStorage()))
afterEach(() => vi.unstubAllGlobals())

describe('the table of gestures in use', () => {
  it('is the defaults where this browser keeps nothing', async () => {
    expect((await pageWith(null)).gesturesInUse()).toEqual(DEFAULT_GESTURES)
  })

  it.each([
    { pan: 'drag', orbit: 'rightDrag', box: 'modDrag' },
    { pan: 'modDrag', orbit: 'rightDrag', box: 'drag' },
    { pan: 'rightDrag', orbit: 'drag', box: 'modDrag' },
    { pan: 'rightDrag', orbit: 'modDrag', box: 'drag' },
  ])('is the arrangement kept under superglass.pointer: %j', async (kept) => {
    expect((await pageWith(JSON.stringify(kept))).gesturesInUse()).toEqual(kept)
  })

  it.each(['not json', '7', '[]', '{"pan":"drag","orbit":"drag","box":"modDrag"}', '{"pan":"drag","orbit":"modDrag","box":"rightDrag"}'])(
    'is the defaults whole where what is kept is no arrangement: %s',
    async (kept) => {
      expect((await pageWith(kept)).gesturesInUse()).toEqual(DEFAULT_GESTURES)
    },
  )

  it('reads the browser’s memory once: what is written there behind its back is not seen until the page loads again', async () => {
    const page = await pageWith(null)
    const first = page.gesturesInUse()
    localStorage.setItem('superglass.pointer', JSON.stringify({ pan: 'rightDrag', orbit: 'drag', box: 'modDrag' }))
    expect(page.gesturesInUse()).toBe(first)
  })
})

describe('the one writer, for Settings', () => {
  it('gives an action a gesture at once, keeps the new table in this browser and answers what else moved', async () => {
    const page = await pageWith(null)
    expect(page.chooseGesture('box', 'drag')).toEqual(['pan'])
    expect(page.gesturesInUse()).toEqual({ pan: 'modDrag', orbit: 'rightDrag', box: 'drag' })
    expect(JSON.parse(localStorage.getItem('superglass.pointer')!)).toEqual({ pan: 'modDrag', orbit: 'rightDrag', box: 'drag' })
  })

  it('what is kept is what the next page reads', async () => {
    ;(await pageWith(null)).chooseGesture('pan', 'rightDrag')
    expect((await pageWith(localStorage.getItem('superglass.pointer'))).gesturesInUse()).toEqual({ pan: 'rightDrag', orbit: 'drag', box: 'modDrag' })
  })

  it('a gesture the action has already, or is not offered, changes nothing and writes nothing', async () => {
    const page = await pageWith(null)
    expect(page.chooseGesture('pan', 'drag')).toEqual([])
    expect(page.chooseGesture('box', 'rightDrag')).toEqual([])
    expect(page.gesturesInUse()).toEqual(DEFAULT_GESTURES)
    expect(localStorage.getItem('superglass.pointer')).toBeNull()
  })

  it('tells who reads the table of each change, and of the reset, until they stop listening', async () => {
    const page = await pageWith(null)
    const reader = vi.fn()
    const stop = page.onGesturesChange(reader)
    page.chooseGesture('box', 'drag')
    expect(reader).toHaveBeenCalledTimes(1)
    page.chooseGesture('box', 'drag')
    expect(reader).toHaveBeenCalledTimes(1)
    page.resetGestures()
    expect(reader).toHaveBeenCalledTimes(2)
    stop()
    page.chooseGesture('box', 'drag')
    expect(reader).toHaveBeenCalledTimes(2)
  })

  it('a choice that brings the defaults back by hand keeps nothing, as the reset keeps nothing', async () => {
    const page = await pageWith(null)
    page.chooseGesture('box', 'drag')
    expect(localStorage.getItem('superglass.pointer')).not.toBeNull()
    expect(page.chooseGesture('box', 'modDrag')).toEqual(['pan'])
    expect(page.gesturesInUse()).toEqual(DEFAULT_GESTURES)
    expect(localStorage.getItem('superglass.pointer')).toBeNull()
  })

  it('the reset brings the defaults back and removes the kept key', async () => {
    const page = await pageWith(JSON.stringify({ pan: 'rightDrag', orbit: 'modDrag', box: 'drag' }))
    page.resetGestures()
    expect(page.gesturesInUse()).toEqual(DEFAULT_GESTURES)
    expect(localStorage.getItem('superglass.pointer')).toBeNull()
  })
})
