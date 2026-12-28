// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerCommands, setSingleKeysEnabled, unregisterCommands } from '../../commands/registry'
import type { Command } from '../../commands/registry'
import { createDocument } from '../../model/defaults'
import { useUI } from '../../store/uiStore'
import { clipDigests } from '../../tutorials/clips'
import { showClips } from '../../tutorials/clipsShown'
import { NO_TUTORIAL, useTutorial } from '../../tutorials/store'
import type { Phase } from '../../tutorials/store'
import type { Tutorial } from '../../tutorials/types'
import { Clip } from './Clip'
import TutorialsList from './TutorialsList'

/*
 * A task's clip in a DOM without layout and without films: when it draws nothing, what it is to a screen reader,
 * that it fetches one file a task and plays it quietly, and only while it has room in the card, that nothing it
 * gives up or is refused becomes an error of the page, its switch, on the clip and under the list of tutorials,
 * and what counts as a press of its button. Where it stands in the card and its size are measured in the app;
 * what its sheet says of them is held by ./clip.css.test.ts.
 */

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

/** The record of the clips in the build, as a test sets it: whether the tutorial was filmed, and the address every clip has. */
const record = vi.hoisted(() => ({ filmed: true, address: '/clips/made.webm' as string | null, asked: [] as string[] }))
vi.mock('../../tutorials/clipFiles', () => ({
  hasClips: () => record.filmed,
  clipAddress: (tutorial: string, task: string, digest: string, theme: string) => {
    record.asked.push(`${tutorial}/${task}.${theme}.${digest}`)
    return record.address
  },
}))

const command = (keys: string[]): Command => ({ id: 'made.grow', title: 'Grow the drawing', group: 'Help', keys, run: () => {} })

const MADE: Tutorial = {
  id: 'made',
  title: 'Made up',
  about: 'A tutorial of a test.',
  app: 'factory',
  drawing: () => createDocument('Practice: made up'),
  tasks: [
    { id: 'grow', say: 'Grow it: press {made.grow}.', point: { region: 'stage' }, keys: [{ run: 'made.grow' }], done: () => true },
    { id: 'wait', say: 'Wait.', point: { region: 'stage' }, keys: [], done: () => true },
  ],
}

/** The browser's part, as a test sets it: what it says it can play, what a fetch answers, what a play answers. */
const browser = {
  canPlay: 'probably' as CanPlayTypeResult,
  fetch: vi.fn(),
  play: vi.fn(),
  pause: vi.fn(),
  load: vi.fn(),
  errors: [] as unknown[],
}
const unhandled = (event: PromiseRejectionEvent | { reason: unknown }): void => void browser.errors.push(event.reason)

/** The room the card gives the clip: a DOM without layout has no boxes, so a test says how wide the clip's group is. */
const room = { width: 204, watches: new Set<RoomWatch>() }

/** The page's word on the group's box, as the clip asks for it: said when it is first watched, and again when a test changes the room. */
class RoomWatch {
  readonly heard: ResizeObserverCallback
  constructor(heard: ResizeObserverCallback) {
    this.heard = heard
  }
  say(): void {
    this.heard([{ contentRect: { width: room.width } } as ResizeObserverEntry], this as unknown as ResizeObserver)
  }
  observe(): void {
    room.watches.add(this)
    this.say()
  }
  disconnect(): void {
    room.watches.delete(this)
  }
}

/** The card is made wider or narrower: the clip's group is `width` px wide from now on. */
async function roomIs(width: number): Promise<void> {
  room.width = width
  act(() => room.watches.forEach((watch) => watch.say()))
  await settle()
}

let root: Root

/** What the page queued for after a change: a fetch's answer, a play's. */
const settle = (): Promise<void> =>
  act(async () => {
    for (let i = 0; i < 6; i++) await Promise.resolve()
  })

async function draw(props: { index?: number; phase?: Phase; doing?: boolean; tutorial?: Tutorial } = {}): Promise<void> {
  act(() => root.render(<Clip tutorial={props.tutorial ?? MADE} index={props.index ?? 0} phase={props.phase ?? 'task'} doing={props.doing ?? false} />))
  await settle()
}

const clip = () => document.querySelector<HTMLElement>('[data-tutorial-clip]')
const video = () => clip()?.querySelector('video') ?? null
/** A pointer goes down on something of the page. */
const pointerDownOn = (el: Element): void => act(() => void el.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true })))

beforeEach(() => {
  record.filmed = true
  record.address = '/clips/made.webm'
  record.asked.length = 0
  browser.canPlay = 'probably'
  browser.errors.length = 0
  browser.fetch.mockReset().mockImplementation(async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(3) }))
  browser.play.mockReset().mockImplementation(async () => {})
  browser.pause.mockReset()
  browser.load.mockReset()
  room.width = 204
  vi.stubGlobal('ResizeObserver', RoomWatch)
  vi.stubGlobal('fetch', browser.fetch)
  vi.spyOn(HTMLMediaElement.prototype, 'canPlayType').mockImplementation(() => browser.canPlay)
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(browser.play)
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(browser.pause)
  vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(browser.load)
  URL.createObjectURL = vi.fn(() => 'blob:made')
  URL.revokeObjectURL = vi.fn()
  process.on('unhandledRejection', unhandled)
  window.localStorage.clear()
  registerCommands([command(['='])])
  useUI.setState({ theme: 'dark', toasts: [] })
  const host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  document.body.replaceChildren()
  process.off('unhandledRejection', unhandled)
  unregisterCommands(['made.grow'])
  setSingleKeysEnabled(true)
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('where clips are not shown', () => {
  it('draws nothing in a tutorial that was not filmed', async () => {
    record.filmed = false
    await draw()
    expect(clip()).toBeNull()
    expect(browser.fetch).not.toHaveBeenCalled()
  })

  it('draws the clip of a tutorial of Basic that was filmed as of every other, and nothing of one that was not', async () => {
    const ofBasic: Tutorial = { ...MADE, app: 'basic' }
    record.filmed = false
    await draw({ tutorial: ofBasic })
    expect(clip()).toBeNull()
    expect(browser.fetch).not.toHaveBeenCalled()
    // The clip asks once, as it is first drawn, whether its tutorial was filmed.
    act(() => root.render(null))
    record.filmed = true
    await draw({ tutorial: ofBasic })
    expect(video()?.getAttribute('src')).toBe('blob:made')
    expect(record.asked).toEqual([`made/grow.dark.${clipDigests(ofBasic).get('grow')}`])
    expect(browser.fetch).toHaveBeenCalledTimes(1)
  })

  it('draws nothing in a browser that cannot play the file', async () => {
    browser.canPlay = ''
    await draw()
    expect(clip()).toBeNull()
  })

  it('draws nothing once the tutorial was left or has ended', async () => {
    for (const phase of ['left', 'ended'] as const) {
      await draw({ phase })
      expect(clip(), phase).toBeNull()
    }
  })

  it('draws nothing while single-key shortcuts are off: the film would show a key that does nothing', async () => {
    await draw()
    expect(clip()).not.toBeNull()
    act(() => setSingleKeysEnabled(false))
    expect(clip()).toBeNull()
  })

  it('draws nothing when the person asked their machine for less motion', async () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener: () => {}, removeEventListener: () => {} }))
    await draw()
    expect(clip()).toBeNull()
  })
})

describe('a task’s clip', () => {
  it('is one group: a picture named by the task’s sentence, with its button beside it and not inside', async () => {
    await draw()
    expect([...clip()!.children].map((el) => [el.getAttribute('role'), el.getAttribute('aria-label')])).toEqual([['group', 'A clip of this task']])
    const picture = clip()!.querySelector('[role="img"]')!
    expect(picture.getAttribute('aria-label')).toBe('Shown: Grow it: press =.')
    expect(video()?.getAttribute('aria-hidden')).toBe('true')
    const button = clip()!.querySelector('button')!
    expect(button.getAttribute('aria-label')).toBe('Hide the clips')
    expect(picture.contains(button)).toBe(false)
    expect(clip()!.querySelector('[aria-live], [role="status"]')).toBeNull()
  })

  it('fetches the one clip of its task in the theme in force, and plays it as a silent film that begins again', async () => {
    useUI.setState({ theme: 'light' })
    await draw()
    const digest = clipDigests(MADE).get('grow')
    expect(record.asked.at(-1)).toBe(`made/grow.light.${digest}`)
    expect(browser.fetch).toHaveBeenCalledTimes(1)
    expect(browser.fetch.mock.calls[0][0]).toBe('/clips/made.webm')
    expect(video()?.getAttribute('src')).toBe('blob:made')
    expect(video()?.muted).toBe(true)
    expect(video()?.loop).toBe(true)
    expect(browser.play).toHaveBeenCalled()
  })

  it('is there through “Putting the drawing back”, and stands still then and while the task is done for the person', async () => {
    await draw({ phase: 'opening' })
    expect(clip()).not.toBeNull()
    expect(browser.play).not.toHaveBeenCalled()
    expect(browser.pause).toHaveBeenCalled()
    await draw({ phase: 'task' })
    expect(browser.play).toHaveBeenCalledTimes(1)
    browser.pause.mockClear()
    await draw({ phase: 'task', doing: true })
    expect(browser.pause).toHaveBeenCalledTimes(1)
  })

  it('fetches the next task’s clip when the task changes, and lets the earlier one go', async () => {
    await draw({ index: 0 })
    await draw({ index: 1 })
    expect(browser.fetch).toHaveBeenCalledTimes(2)
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:made')
  })

  it('empties a video before its film is let go: taken off the page it would ask for the film again at its next loop', async () => {
    const order: string[] = []
    browser.pause.mockImplementation(() => void order.push('pause'))
    browser.load.mockImplementation(() => void order.push('load'))
    vi.mocked(URL.revokeObjectURL).mockImplementation(() => void order.push('revoke'))
    await draw({ index: 0 })
    const first = video()!
    order.length = 0
    await draw({ index: 1 })
    expect(order.slice(0, 3)).toEqual(['pause', 'load', 'revoke'])
    expect(first.hasAttribute('src')).toBe(false)
  })

  it('asks by the digest of now when a key changes', async () => {
    await draw()
    const was = clipDigests(MADE).get('grow')
    act(() => registerCommands([command(['Shift+='])]))
    await settle()
    const now = clipDigests(MADE).get('grow')
    expect(now).not.toBe(was)
    expect(record.asked.at(-1)).toBe(`made/grow.dark.${now}`)
  })

  it('draws nothing and asks for nothing where the build has no file at the digest', async () => {
    record.address = null
    await draw()
    expect(clip()).toBeNull()
    expect(browser.fetch).not.toHaveBeenCalled()
  })

  it('draws the film of the next task where the one before has no file', async () => {
    record.address = null
    await draw()
    record.address = '/clips/made.webm'
    await draw({ index: 1 })
    expect(video()?.getAttribute('src')).toBe('blob:made')
  })
})

describe('in a card that has no room for the clip', () => {
  beforeEach(() => {
    room.width = 0
  })

  it('keeps its element in the card, and neither asks for a film nor plays one', async () => {
    await draw()
    expect(clip()).not.toBeNull()
    expect(browser.fetch).not.toHaveBeenCalled()
    expect(video()).toBeNull()
    expect(browser.play).not.toHaveBeenCalled()
  })

  it('fetches the film once the card has room for it', async () => {
    await draw()
    await roomIs(204)
    expect(browser.fetch).toHaveBeenCalledTimes(1)
    expect(video()?.getAttribute('src')).toBe('blob:made')
    expect(browser.play).toHaveBeenCalled()
  })

  it('lets the film go quietly when the room is gone again', async () => {
    await draw()
    await roomIs(204)
    await roomIs(0)
    expect(video()).toBeNull()
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:made')
    expect(clip()!.textContent).toBe('')
    expect(browser.errors).toEqual([])
  })

  it('asks no second time for a film that did not load, when the room comes again', async () => {
    room.width = 204
    browser.fetch.mockImplementation(async () => ({ ok: false, status: 404 }))
    await draw()
    await roomIs(0)
    await roomIs(204)
    expect(browser.fetch).toHaveBeenCalledTimes(1)
    expect(clip()!.textContent).toBe('The clip did not load.')
  })
})

describe('in a card that has no room for the clip, once the film is asked for', () => {
  const group = () => clip()!.querySelector<HTMLElement>('[role="group"]')!
  const rect = (left: number, top: number, width: number, height: number): DOMRect => ({ left, top, right: left + width, bottom: top + height, width, height }) as DOMRect

  /** The page as it lays the card out at 1280 x 720: the stage, a narrow card at its left, and the clip's column, `column` px wide; the group is the film's size. */
  function laidOut(column: number): void {
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      if (this.matches('[data-tutorial-card]')) return rect(72, 351, 320, 187)
      return this.matches('[data-tutorial-clip]') ? rect(379, 360, column, 108) : rect(52, 80, 932, 614)
    })
    vi.spyOn(Element.prototype, 'clientWidth', 'get').mockImplementation(function (this: Element) {
      return this.matches('[data-tutorial-clip]') ? column : 0
    })
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(384)
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(216)
  }

  async function drawInCard(): Promise<void> {
    act(() =>
      root.render(
        <div data-tutorial-card="made">
          <Clip tutorial={MADE} index={0} phase="task" doing={false} />
        </div>,
      ),
    )
    await settle()
  }

  beforeEach(() => {
    room.width = 0
  })

  it('says where the film opens: right of the card, level with its top, from the clip’s own corner', async () => {
    laidOut(0)
    await drawInCard()
    expect(group().hasAttribute('data-opens')).toBe(false)

    await roomIs(384)
    expect([group().hasAttribute('data-opens'), group().style.left, group().style.top]).toEqual([true, '13px', '-9px'])
    expect(browser.fetch).toHaveBeenCalledTimes(1)
    expect(browser.play).toHaveBeenCalled()
  })

  it('says it no longer once the film is not asked for, and lets the film go', async () => {
    laidOut(0)
    await drawInCard()
    await roomIs(384)
    await roomIs(0)

    expect([group().hasAttribute('data-opens'), group().style.left, group().style.top]).toEqual([false, '', ''])
    expect(video()).toBeNull()
  })

  it('says nothing in a card that has room for the clip', async () => {
    laidOut(204)
    await drawInCard()
    await roomIs(204)

    expect([group().hasAttribute('data-opens'), group().style.left]).toEqual([false, ''])
  })
})

describe('a clip that does not come', () => {
  it('says once that it did not load, in the box, with no message of the app and no error of the page', async () => {
    browser.fetch.mockImplementation(async () => ({ ok: false, status: 404 }))
    await draw()
    expect(clip()!.textContent).toBe('The clip did not load.')
    expect(video()).toBeNull()
    expect(browser.fetch).toHaveBeenCalledTimes(1)
    expect(useUI.getState().toasts).toEqual([])
    expect(browser.errors).toEqual([])
  })

  it('says the same when the film is refused, and nothing when a pause cut the play short', async () => {
    browser.play.mockImplementation(async () => Promise.reject(Object.assign(new Error('cut short'), { name: 'AbortError' })))
    await draw()
    expect(clip()!.textContent).toBe('')
    browser.play.mockImplementation(async () => Promise.reject(Object.assign(new Error('refused'), { name: 'NotAllowedError' })))
    await draw({ index: 1 })
    expect(clip()!.textContent).toBe('The clip did not load.')
    expect(browser.errors).toEqual([])
  })

  it('gives a fetch up quietly when its task is no longer shown', async () => {
    let signal: AbortSignal | undefined
    browser.fetch.mockImplementation(
      (_: string, init: { signal: AbortSignal }) =>
        new Promise((_resolve, reject) => {
          signal = init.signal
          init.signal.addEventListener('abort', () => reject(new DOMException('given up', 'AbortError')))
        }),
    )
    await draw()
    await draw({ phase: 'left' })
    expect(signal?.aborted).toBe(true)
    expect(browser.errors).toEqual([])
  })
})

describe('the clip’s switch', () => {
  it('hides the clips at a press, says where they come back, and shows them again when switched on', async () => {
    await draw()
    act(() => clip()!.querySelector('button')!.click())
    expect(clip()).toBeNull()
    expect(window.localStorage.getItem('superglass.tutorial.clips')).toBe('off')
    expect(useUI.getState().toasts.map((toast) => toast.message)).toEqual(['Clips are hidden. To bring them back, open Tutorials at the top and switch on “Show a clip of each task”.'])
    act(() => showClips(true))
    expect(clip()).not.toBeNull()
  })

  it('stands under the list of tutorials by its own name, and brings the clips back from there', async () => {
    act(() => showClips(false))
    await draw()
    expect(clip()).toBeNull()
    const beside = document.createElement('div')
    document.body.append(beside)
    const list = createRoot(beside)
    // The list brings the row the keyboard is put on into sight; a page without layout has nothing to scroll.
    Element.prototype.scrollIntoView = () => {}
    act(() => list.render(<TutorialsList />))
    act(() => useUI.setState({ dialog: 'tutorials' }))
    const inTheList = document.querySelector<HTMLInputElement>('[role="switch"]')!
    expect(inTheList.closest('label')!.textContent).toBe('Show a clip of each task')
    expect(inTheList.checked).toBe(false)
    act(() => inTheList.click())
    expect(inTheList.checked).toBe(true)
    expect(clip()).not.toBeNull()
    expect(window.localStorage.getItem('superglass.tutorial.clips')).toBeNull()
    act(() => useUI.setState({ dialog: null }))
    act(() => list.unmount())
  })
})

describe('the keyboard, once the clip’s button has hidden the clips', () => {
  /** The clip in a card, after two buttons of the card's foot: the first cannot be pressed. */
  async function drawInACard(): Promise<HTMLButtonElement> {
    act(() =>
      root.render(
        <div data-tutorial-card="">
          <button disabled>Back</button>
          <button>Do it for me</button>
          <Clip tutorial={MADE} index={0} phase="task" doing={false} />
        </div>,
      ),
    )
    await settle()
    const hide = clip()!.querySelector('button')!
    hide.focus()
    return hide
  }

  beforeEach(() => useTutorial.setState({ phase: 'task' }))
  afterEach(() => useTutorial.setState(NO_TUTORIAL))

  it('is on the card’s first button that can be pressed, where the keyboard pressed it', async () => {
    const hide = await drawInACard()
    // A click that no pointer made: Enter or Space on the button.
    act(() => void hide.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 0 })))
    expect(clip()).toBeNull()
    expect(document.activeElement?.textContent).toBe('Do it for me')
  })

  it('is left with the drawing, where a pointer pressed it', async () => {
    const hide = await drawInACard()
    pointerDownOn(hide)
    act(() => void hide.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 })))
    expect(clip()).toBeNull()
    expect(document.activeElement).toBe(document.body)
  })

  it('presses nothing more while the key is held: what it repeats is heard by nothing until a key is let go', async () => {
    const hide = await drawInACard()
    act(() => void hide.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 0 })))
    const next = document.activeElement as HTMLElement
    const heard: string[] = []
    next.addEventListener('keydown', (event) => heard.push(event.repeat ? 'a repeat' : 'a press'))
    const enter = (type: 'keydown' | 'keyup', repeat = false): boolean => !next.dispatchEvent(new KeyboardEvent(type, { key: 'Enter', bubbles: true, cancelable: true, repeat }))
    expect([enter('keydown', true), enter('keydown', true)]).toEqual([true, true])
    expect(heard).toEqual([])
    enter('keyup')
    // The next press is the person's own, and what it repeats is that button's.
    expect([enter('keydown'), enter('keydown', true)]).toEqual([false, false])
    expect(heard).toEqual(['a press', 'a repeat'])
  })
})

describe('a pointer’s click of the clip’s button', () => {
  it('is no press where the pointer went down beside the button: a finger’s tap where the button is not shown', async () => {
    await draw()
    const hide = clip()!.querySelector('button')!
    pointerDownOn(clip()!.querySelector('[role="img"]')!)
    act(() => void hide.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 })))
    expect(clip()).not.toBeNull()
    expect(window.localStorage.getItem('superglass.tutorial.clips')).toBeNull()
    expect(useUI.getState().toasts).toEqual([])
  })

  it('is no press after an earlier press of the button that ended elsewhere', async () => {
    await draw()
    const hide = clip()!.querySelector('button')!
    pointerDownOn(hide)
    pointerDownOn(clip()!.querySelector('[role="img"]')!)
    act(() => void hide.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 })))
    expect(clip()).not.toBeNull()
  })

  it('is a press where the pointer went down on the button', async () => {
    await draw()
    const hide = clip()!.querySelector('button')!
    pointerDownOn(hide.firstElementChild ?? hide)
    act(() => void hide.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 })))
    expect(clip()).toBeNull()
    expect(window.localStorage.getItem('superglass.tutorial.clips')).toBe('off')
  })
})
