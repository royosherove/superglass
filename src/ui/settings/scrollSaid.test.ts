// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { memoryStorage } from '../../store/testkit'
import { messageLife } from '../../store/uiStore'

/**
 * The three messages that are said once, as the stage's word of a scroll brings them: when each is raised, its words, and that it counts as said only once
 * it has lived its life on the screen.
 */

vi.mock('../chrome/usePaletteChord', () => ({ paletteKeyLabel: () => '⌘K' }))

const S1 = 'Scrolling zooms the diagram. For a track pad\'s two fingers to pan as before: press ⌘K and choose “Scrolling: mouse zooms, track pad pans”.'
const S2 = 'That scroll was taken for a track pad, so it panned. For every scroll to zoom: press ⌘K and choose “Scrolling zooms the diagram”.'
const S3 = 'Scrolling is set to pan, so the mouse wheel panned. For the wheel to zoom and two fingers to pan: press ⌘K and choose “Scrolling: mouse zooms, track pad pans”.'

/** The interface's store of the page that is loaded now. */
let ui: typeof import('../../store/uiStore').useUI

const messages = () => ui.getState().toasts.map((toast) => toast.message)
const takeDown = () => ui.getState().toasts.forEach((toast) => ui.getState().dismissToast(toast.id))
const kept = (key: string) => localStorage.getItem(key)

/** A page newly loaded, its three commands on its list: nothing raised yet, what the browser keeps read anew. */
async function page(): Promise<{ scrollCarriedOut: typeof import('./scrollChoices').scrollCarriedOut; choices: typeof import('./scrollChoices') }> {
  vi.resetModules()
  ui = (await import('../../store/uiStore')).useUI
  const { registerCommands } = await import('../../commands/registry')
  registerCommands((await import('./scrollCommands')).scrollCommands())
  const choices = await import('./scrollChoices')
  return { scrollCarriedOut: choices.scrollCarriedOut, choices }
}

beforeEach(() => {
  vi.stubGlobal('localStorage', memoryStorage())
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('the word about the default', () => {
  it('is said at the first scroll that zooms and looks like a track pad’s, to the letter, with the command’s own title', async () => {
    const { scrollCarriedOut } = await page()
    scrollCarriedOut('zoom', 'mouse', 'zoom')
    expect(messages()).toEqual([])
    scrollCarriedOut('zoom', 'trackpad', 'zoom')
    expect(messages()).toEqual([S1])
  })

  it('is one message for a whole stroke, and counts as said only when it has lived its life', async () => {
    const { scrollCarriedOut } = await page()
    for (let i = 0; i < 7; i++) scrollCarriedOut('zoom', 'trackpad', 'zoom')
    expect(messages()).toEqual([S1])
    vi.advanceTimersByTime(messageLife(S1) - 101)
    expect(kept('superglass.scrollSaid')).toBeNull()
    vi.advanceTimersByTime(1)
    expect(kept('superglass.scrollSaid')).toBe('on')
    vi.advanceTimersByTime(200)
    expect(messages()).toEqual([])
    scrollCarriedOut('zoom', 'trackpad', 'zoom')
    expect(messages()).toEqual([])
    // and never after a reload
    ;(await page()).scrollCarriedOut('zoom', 'trackpad', 'zoom')
    expect(messages()).toEqual([])
  })

  it('taken down sooner, stays owed and is said at the next such scroll, three times at the most in one loading of the page', async () => {
    const { scrollCarriedOut } = await page()
    for (let time = 1; time <= 3; time++) {
      scrollCarriedOut('zoom', 'trackpad', 'zoom')
      expect(messages(), `time ${time}`).toEqual([S1])
      takeDown()
      vi.advanceTimersByTime(messageLife(S1))
      expect(kept('superglass.scrollSaid')).toBeNull()
    }
    scrollCarriedOut('zoom', 'trackpad', 'zoom')
    expect(messages()).toEqual([])
    // the next loading of the page owes it still
    ;(await page()).scrollCarriedOut('zoom', 'trackpad', 'zoom')
    expect(messages()).toEqual([S1])
  })

  it('is not said while presenting, and is owed after', async () => {
    const { scrollCarriedOut } = await page()
    ui.setState({ presenting: true })
    scrollCarriedOut('zoom', 'trackpad', 'zoom')
    expect(messages()).toEqual([])
    ui.setState({ presenting: false })
    scrollCarriedOut('zoom', 'trackpad', 'zoom')
    expect(messages()).toEqual([S1])
  })

  it('is never said to who made a choice here', async () => {
    const { scrollCarriedOut, choices } = await page()
    choices.chooseScroll('zoom')
    scrollCarriedOut('zoom', 'trackpad', 'zoom')
    expect(messages()).toEqual([])
  })
})

describe('the two other messages', () => {
  it('by the device, the first scroll that pans is told how every scroll zooms', async () => {
    const { scrollCarriedOut } = await page()
    scrollCarriedOut('byDevice', 'mouse', 'zoom')
    expect(messages()).toEqual([])
    scrollCarriedOut('byDevice', 'trackpad', 'pan')
    expect(messages()).toEqual([S2])
    vi.advanceTimersByTime(messageLife(S2))
    expect(kept('superglass.scrollPanSaid')).toBe('on')
  })

  it('where every scroll pans, the first mouse wheel is told how the wheel zooms again', async () => {
    const { scrollCarriedOut } = await page()
    scrollCarriedOut('pan', 'trackpad', 'pan')
    expect(messages()).toEqual([])
    scrollCarriedOut('pan', 'mouse', 'pan')
    expect(messages()).toEqual([S3])
    vi.advanceTimersByTime(messageLife(S3))
    expect(kept('superglass.scrollWheelSaid')).toBe('on')
  })
})
