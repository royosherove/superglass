// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'

/** A page load of the same tab. */
async function load() {
  vi.resetModules()
  return { ...(await import('./pressed')), ...(await import('../../store/browserMemory')) }
}

describe('the version that a page pressed for', () => {
  beforeEach(() => window.sessionStorage.clear())

  it('is kept by the tab over a load of the page, and gone once it is forgotten', async () => {
    const page = await load()
    expect(page.pressedHere()).toBeNull()
    page.keepPressed({ version: '0.4.0', then: ['Type /mcp.'] })
    const next = await load()
    expect(next.pressedHere()).toEqual({ version: '0.4.0', then: ['Type /mcp.'] })
    next.keepPressed(null)
    expect([next.pressedHere(), (await load()).pressedHere()]).toEqual([null, null])
  })

  it('is none where the tab holds another form', async () => {
    for (const said of ['no JSON {', '"0.4.0"', '{"version":"latest","then":[]}', '{"version":"0.4.0"}', '{"version":"0.4.0","then":[4]}', JSON.stringify({ version: '0.4.0', then: ['a'.repeat(401)] })]) {
      const { writeTabItem, browserKey, pressedHere } = await load()
      writeTabItem(browserKey('update.pressed'), said)
      expect([said, pressedHere()]).toEqual([said, null])
    }
  })

  it('is known to the page itself where the tab can keep nothing', async () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('full')
    })
    const page = await load()
    page.keepPressed({ version: '0.4.0', then: [] })
    expect(page.pressedHere()?.version).toBe('0.4.0')
    vi.restoreAllMocks()
  })
})
