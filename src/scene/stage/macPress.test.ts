import { afterEach, describe, expect, it, vi } from 'vitest'

/** `IS_MAC` is read once as the registry loads, so each platform is a page of its own. */
async function on(platform: string): Promise<typeof import('./macPress')> {
  vi.stubGlobal('navigator', { platform, userAgent: '' })
  vi.resetModules()
  return import('./macPress')
}

afterEach(() => vi.unstubAllGlobals())

describe('macCtrlPress', () => {
  it('is the left button with Ctrl held, on a Mac', async () => {
    const { macCtrlPress } = await on('MacIntel')
    expect(macCtrlPress({ button: 0, ctrlKey: true })).toBe(true)
  })

  it('is no other press on a Mac: not without Ctrl, not the right or the middle button', async () => {
    const { macCtrlPress } = await on('MacIntel')
    expect(macCtrlPress({ button: 0, ctrlKey: false })).toBe(false)
    expect(macCtrlPress({ button: 0 })).toBe(false)
    expect(macCtrlPress({ button: 2, ctrlKey: true })).toBe(false)
    expect(macCtrlPress({ button: 1, ctrlKey: true })).toBe(false)
  })

  it('is no press at all elsewhere: Ctrl + press is the box’s key there', async () => {
    const { macCtrlPress } = await on('Linux x86_64')
    expect(macCtrlPress({ button: 0, ctrlKey: true })).toBe(false)
  })
})
