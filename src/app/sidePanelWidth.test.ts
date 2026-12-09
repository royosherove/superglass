// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'

const STORAGE = 'superglass.sidePanelWidth'

/** The module reads the remembered width once, when it loads: each test loads it afresh. */
async function load() {
  vi.resetModules()
  return import('./sidePanelWidth')
}

describe('the side panel width', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it('is the standard width until someone changes it', async () => {
    const m = await load()
    expect(m.sidePanelWidth()).toBe(m.SIDE_PANEL_MIN)
    // The width the panels are designed for, --panel-w in tokens.css.
    expect(m.SIDE_PANEL_MIN).toBe(296)
  })

  it('keeps a width between the standard one and the widest, in whole pixels', async () => {
    const m = await load()
    expect(m.clampSidePanelWidth(100)).toBe(m.SIDE_PANEL_MIN)
    expect(m.clampSidePanelWidth(5000)).toBe(m.SIDE_PANEL_MAX)
    expect(m.clampSidePanelWidth(380.4)).toBe(380)
    expect(m.clampSidePanelWidth(Number.NaN)).toBe(m.SIDE_PANEL_MIN)
    expect(m.clampSidePanelWidth(Number.POSITIVE_INFINITY)).toBe(m.SIDE_PANEL_MIN)
  })

  it('remembers the width in the browser and starts from it next time', async () => {
    const first = await load()
    first.setSidePanelWidth(420)
    expect(first.sidePanelWidth()).toBe(420)
    expect(localStorage.getItem(STORAGE)).toBe('420')

    const next = await load()
    expect(next.sidePanelWidth()).toBe(420)
  })

  it('shows a width in the middle of a drag without remembering it until the drag ends', async () => {
    const m = await load()
    m.setSidePanelWidth(350, { remember: false })
    expect(m.sidePanelWidth()).toBe(350)
    expect(localStorage.getItem(STORAGE)).toBeNull()

    // The end of the drag: the same width, remembered.
    m.setSidePanelWidth(m.sidePanelWidth())
    expect(localStorage.getItem(STORAGE)).toBe('350')
  })

  it('goes back to the width a drag began at when the drag is abandoned, and remembers nothing new', async () => {
    // Nothing was ever remembered: nothing is after a drag that Escape abandoned (App.tsx) either.
    const fresh = await load()
    fresh.setSidePanelWidth(360, { remember: false })
    fresh.setSidePanelWidth(fresh.SIDE_PANEL_MIN, { remember: false })
    expect(fresh.sidePanelWidth()).toBe(fresh.SIDE_PANEL_MIN)
    expect(localStorage.getItem(STORAGE)).toBeNull()

    // A width was remembered: it is still the one after a drag that went elsewhere and was abandoned.
    const m = await load()
    m.setSidePanelWidth(400)
    m.setSidePanelWidth(460, { remember: false })
    m.setSidePanelWidth(520, { remember: false })
    m.setSidePanelWidth(400, { remember: false })
    expect(m.sidePanelWidth()).toBe(400)
    expect(localStorage.getItem(STORAGE)).toBe('400')

    const next = await load()
    expect(next.sidePanelWidth()).toBe(400)
  })

  it('starts from the standard width when what was remembered is not a width', async () => {
    for (const stored of ['', 'wide', '-40', '12']) {
      localStorage.setItem(STORAGE, stored)
      const m = await load()
      expect(m.sidePanelWidth(), stored).toBe(m.SIDE_PANEL_MIN)
    }
    localStorage.setItem(STORAGE, '99999')
    const m = await load()
    expect(m.sidePanelWidth()).toBe(m.SIDE_PANEL_MAX)
  })

  it('draws a component again when the width changes, and only then', async () => {
    const m = await load()
    // Loaded after the module, so that they are the copies of React the freshly loaded module uses.
    const { act, createElement } = await import('react')
    const { createRoot } = await import('react-dom/client')
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    let renders = 0
    function Width() {
      renders++
      return createElement('output', null, m.useSidePanelWidth())
    }
    const host = document.createElement('div')
    const root = createRoot(host)
    try {
      act(() => root.render(createElement(Width)))
      expect(host.textContent).toBe(String(m.SIDE_PANEL_MIN))

      // Asked for more than the widest: clamped.
      act(() => m.setSidePanelWidth(9000))
      expect(host.textContent).toBe(String(m.SIDE_PANEL_MAX))

      const before = renders
      act(() => m.setSidePanelWidth(9000))
      expect(renders).toBe(before)
    } finally {
      act(() => root.unmount())
    }
  })

  it('still works where the browser refuses storage', async () => {
    const m = await load()
    const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('denied')
    })
    try {
      expect(() => m.setSidePanelWidth(400)).not.toThrow()
      expect(m.sidePanelWidth()).toBe(400)
    } finally {
      setItem.mockRestore()
    }
  })
})
