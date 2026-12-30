// @vitest-environment jsdom
import { browserKey } from '../../store/browserMemory'
import type { Root } from 'react-dom/client'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { NPM_PACKAGE } from '../../name.mjs'
import { COPY_COMMAND } from '../connect/words'
import { COPIED } from '../kit/useCopy'
import { RELOAD_SAYS, runsNow } from './versionNow'
import { beforeSays, changelogAt, changelogSays, HOLDS, moreSays, newerSays, NEWS_NAME, notYetSays, PRESS_AGAIN, PRESS_NAME, runSays, skipSays, STEP_SAYS, updatingSays, WHILE_IT_RUNS, whereSays } from './words'

/**
 * The card of a newer version drawn in a page. The server is the test's own: every request of the page is
 * answered here, and no row asks a network. Each row is a page load of its own, with the page's modules made
 * anew, since the first card of a page load stays until its cross and a closed version stays closed for the load.
 */

let act: (typeof import('react'))['act']
let createRoot: (typeof import('react-dom/client'))['createRoot']
let useUI: (typeof import('../../store/uiStore'))['useUI']
let fillRunning: (typeof import('../../tutorials/running'))['fillRunning']
let runningChanged: (typeof import('../../tutorials/running'))['runningChanged']
let useExtendUi: (typeof import('../extend/open'))['useExtendUi']
let UpdateCard: (typeof import('./UpdateCard'))['UpdateCard']

/** A page load: every module of the page is made anew. What the browser keeps stays. */
async function pageLoad(): Promise<void> {
  vi.resetModules()
  ;({ act } = await import('react'))
  ;({ createRoot } = await import('react-dom/client'))
  ;({ useUI } = await import('../../store/uiStore'))
  ;({ fillRunning, runningChanged } = await import('../../tutorials/running'))
  ;({ useExtendUi } = await import('../extend/open'))
  ;({ UpdateCard } = await import('./UpdateCard'))
  // The card is a chunk of its own, loaded when there is news: here it is at hand before a row asks.
  await import('./UpdateCardBody')
  useUI.setState({ dialog: null, showUI: true, presenting: false, exporting: false, viewMode: '2d' })
  useExtendUi.setState({ notice: null, notNow: [] })
}

const lineFor = (latest: string): string => `npm install -g ${NPM_PACKAGE}@${latest}`
const LINE = lineFor('0.4.0')
const newer = (latest = '0.4.0', line = lineFor(latest)) => ({ check: 'on', state: 'newer', version: '0.3.0', latest, line })

/** The server behind the page: whether one is there, what it says of a newer version (undefined: it has no such route), and what was asked. */
const server = { is: true, update: newer() as unknown, asked: [] as string[], pressed: [] as string[], answer: { status: 202, body: {} as unknown } }

function answers(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const path = String(input)
  if (init?.method === 'POST') {
    server.pressed.push(`${path} ${String(init.body)}`)
    return Promise.resolve(Response.json(server.answer.body, { status: server.answer.status }))
  }
  server.asked.push(path)
  // With no server the development server answers the quiet question with nothing and the rest with a refusal.
  if (!server.is) return Promise.resolve(new Response(null, { status: path === '/api/health' ? 204 : 404 }))
  if (path === '/api/health') return Promise.resolve(Response.json({ ok: true, name: 'arch3d', api: 1 }))
  if (path === '/api/update' && server.update !== undefined) return Promise.resolve(typeof server.update === 'string' ? new Response(server.update) : Response.json(server.update))
  return Promise.resolve(new Response(null, { status: 404 }))
}

let host: HTMLDivElement
let root: Root
/** A field of the page that holds the keyboard before the card comes. */
let field: HTMLInputElement
const said = { error: vi.fn(), warn: vi.fn(), log: vi.fn() }

const card = (): HTMLElement | null => document.querySelector('[data-update-card]')
const copy = (): HTMLButtonElement => card()!.querySelectorAll('button')[0]
const cross = (): HTMLButtonElement => card()!.querySelectorAll('button')[1]
/** Every question of the page has been answered and what it led to is drawn. */
const settled = (): Promise<void> =>
  act(async () => {
    for (let turn = 0; turn < 6; turn++) await new Promise((done) => setTimeout(done, 0))
  })
const mount = async (): Promise<void> => {
  root = createRoot(host)
  await act(async () => root.render(<UpdateCard />))
  await settled()
}
/** The page is closed and loaded again, in the same browser. */
const loadedAgain = async (): Promise<void> => {
  act(() => root.unmount())
  await pageLoad()
  await mount()
}
const press = (button: HTMLElement): Promise<void> => act(async () => button.click())
const pointerDown = (target: Element): boolean => {
  let went = true
  act(() => {
    went = target.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }))
  })
  return went
}

beforeAll(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver
})

beforeEach(async () => {
  Object.assign(server, { is: true, update: newer(), asked: [], pressed: [], answer: { status: 202, body: {} } })
  window.sessionStorage.clear()
  vi.stubGlobal('fetch', answers)
  vi.spyOn(console, 'error').mockImplementation(said.error)
  vi.spyOn(console, 'warn').mockImplementation(said.warn)
  vi.spyOn(console, 'log').mockImplementation(said.log)
  window.localStorage.clear()
  await pageLoad()
  host = document.createElement('div')
  field = document.createElement('input')
  document.body.append(field, host)
  field.focus()
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  field.remove()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  for (const spy of Object.values(said)) spy.mockClear()
})

describe('the card of a newer version', () => {
  it('says the newer version, the one that runs and the command, once to a reader of the screen, and takes the keyboard from nothing', async () => {
    await mount()
    expect(server.asked).toEqual(['/api/health', '/api/update'])
    expect(card()!.getAttribute('role')).toBe('status')
    expect([...card()!.querySelectorAll('p, code')].map((part) => part.textContent)).toEqual([newerSays('0.4.0', '0.3.0'), 'To update, run:', LINE])
    expect(card()!.querySelector('code')!.textContent).toBe(LINE)
    expect([copy(), cross()].map((button) => button.getAttribute('aria-label'))).toEqual([COPY_COMMAND, skipSays('0.4.0')])
    expect(document.activeElement).toBe(field)
  })

  it('Copy takes the command of the answer to the letter and says so; a press of the pointer on the card leaves the keyboard where it was', async () => {
    const writeText = vi.fn(() => Promise.resolve())
    vi.stubGlobal('navigator', Object.assign(Object.create(navigator), { clipboard: { writeText } }))
    await mount()
    expect([copy(), cross(), card()!.querySelector('code')!].map(pointerDown)).toEqual([false, false, false])
    await press(copy())
    expect(writeText.mock.calls).toEqual([[LINE]])
    expect(copy().getAttribute('aria-label')).toBe(COPIED)
    expect(document.activeElement).toBe(field)
  })

  it('the cross closes the card for good for that version: one key of the browser holds it, and the keyboard goes back to where it came from', async () => {
    server.update = newer('0.9.0')
    // What the page itself keeps as it loads is not the card's, and neither is the mark that this browser was here.
    const loaded = Object.keys(window.localStorage)
    await mount()
    const before = Object.keys(window.localStorage)
    expect(before.filter((key) => !loaded.includes(key))).toEqual([browserKey('update.visited')])
    act(() => cross().focus())
    await press(cross())
    expect(card()).toBeNull()
    expect(document.activeElement).toBe(field)
    const added = Object.keys(window.localStorage).filter((key) => !before.includes(key))
    expect(added).toHaveLength(1)
    expect(window.localStorage.getItem(added[0])).toBe('0.9.0')

    // The page is loaded again: the same version brings no card, another one does.
    await loadedAgain()
    expect(card()).toBeNull()
    server.update = newer('0.9.1')
    await loadedAgain()
    expect(card()!.textContent).toContain(newerSays('0.9.1', '0.3.0'))
  })

  it('a copy that npm laid into one project: the same words over the command, and one line under it that says where to run it', async () => {
    const line = `npm install ${NPM_PACKAGE}@0.4.0`
    server.update = newer('0.4.0', line)
    await mount()
    expect([...card()!.querySelectorAll('p, code')].map((part) => part.textContent)).toEqual([newerSays('0.4.0', '0.3.0'), runSays('local'), line, whereSays('local')])
    expect(whereSays('local')).not.toBeNull()
    expect(card()!.querySelectorAll('button')).toHaveLength(2)
  })

  it('a copy that npx fetched: the words over the command say that it is used, and nothing stands under it', async () => {
    const line = `npx ${NPM_PACKAGE}@0.4.0 start`
    server.update = newer('0.4.0', line)
    await mount()
    expect([...card()!.querySelectorAll('p, code')].map((part) => part.textContent)).toEqual([newerSays('0.4.0', '0.3.0'), 'To use it, run:', line])
  })

  it('in the 3D view the card stands under the view cube, 120 px lower than in the 2D view; it stands at the top again in the 2D view and while the cube is off the stage', async () => {
    await mount()
    const top = (): string => card()!.parentElement!.style.top
    const high = top()
    expect(high).toBe('56px')
    act(() => useUI.setState({ viewMode: '3d' }))
    expect(top()).toBe('176px')
    act(() => useUI.setState({ exporting: true }))
    expect(top()).toBe(high)
    act(() => useUI.setState({ exporting: false }))
    expect(top()).toBe('176px')
    act(() => useUI.setState({ viewMode: '2d' }))
    expect(top()).toBe(high)
    expect(document.activeElement).toBe(field)
  })

  it('the rule of room counts the place under the cube: a stage that holds the card at its top and not 120 px lower does not draw it in the 3D view, and draws it again in the 2D view', async () => {
    // A stage of 250 px under a bar of 44 px, and a card of 125 px that stands where its corner puts it.
    const stage = document.createElement('div')
    stage.className = 'app__stage'
    document.body.append(stage)
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      const top = this === stage ? 44 : parseInt((this.parentElement as HTMLElement | null)?.style.top ?? '0', 10)
      const height = this === stage ? 250 : 125
      return { left: 0, right: 1024, width: 1024, top, bottom: top + height, height, x: 0, y: top, toJSON: () => ({}) }
    })
    try {
      await mount()
      const drawn = (): boolean => !card()!.classList.contains('upd-card--no-room')
      expect(card()!.parentElement!.style.top).toBe('56px')
      expect(drawn()).toBe(true)
      act(() => useUI.setState({ viewMode: '3d' }))
      expect(card()!.parentElement!.style.top).toBe('176px')
      expect(drawn()).toBe(false)
      act(() => useUI.setState({ viewMode: '2d' }))
      expect(drawn()).toBe(true)
    } finally {
      stage.remove()
    }
  })

  describe('what is new', () => {
    const LATEST = { version: '0.4.0', lines: ['Boats have sails.', 'Oars float.', 'Ropes are <b>long</b>.', 'Flags wave.', 'https://example.com is a word.'] }
    const BETWEEN = { version: '0.3.1', lines: ['Boats float.'] }
    const news = (): HTMLElement | null => card()!.querySelector('.upd-card__whats-new')
    const lines = (): (string | null)[] => [...card()!.querySelectorAll('.upd-card__version, li')].map((part) => part.textContent)
    const more = (): HTMLButtonElement | null => card()!.querySelector('button[aria-expanded]')

    it('the first three lines of the newest release stand in the card, and one button says how many more there are; it shows them, each release under its number, and folds them again', async () => {
      server.update = { ...newer(), whatsNew: [LATEST, BETWEEN] }
      await mount()
      expect(lines()).toEqual(LATEST.lines.slice(0, 3))
      expect([more()!.textContent, more()!.getAttribute('aria-expanded')]).toEqual([moreSays(3, false), 'false'])
      expect(pointerDown(more()!)).toBe(false)
      await press(more()!)
      expect(lines()).toEqual(['0.4.0', ...LATEST.lines, '0.3.1', ...BETWEEN.lines])
      expect([more()!.textContent, more()!.getAttribute('aria-expanded')]).toEqual([moreSays(3, true), 'true'])
      expect([news()!.getAttribute('aria-label'), news()!.tabIndex]).toEqual([NEWS_NAME, 0])
      await press(more()!)
      expect(lines()).toEqual(LATEST.lines.slice(0, 3))
      expect(document.activeElement).toBe(field)
    })

    it('a line is text: no markup of it is drawn, and no address in it is a link', async () => {
      server.update = { ...newer(), whatsNew: [LATEST] }
      await mount()
      await press(more()!)
      expect(lines()).toEqual(LATEST.lines)
      expect(news()!.querySelectorAll('a, b')).toHaveLength(0)
    })

    it('with three lines or fewer in one release there is no button', async () => {
      server.update = { ...newer(), whatsNew: [{ ...LATEST, lines: LATEST.lines.slice(0, 3) }] }
      await mount()
      expect(lines()).toEqual(LATEST.lines.slice(0, 3))
      expect(more()).toBeNull()
    })

    it('where the release that is out says nothing, the newest one that does is named over its lines', async () => {
      server.update = { ...newer(), whatsNew: [BETWEEN] }
      await mount()
      expect(lines()).toEqual(['0.3.1', ...BETWEEN.lines])
    })

    it.each([
      ['no list', undefined],
      ['a list with a mark of direction in a line', [{ ...LATEST, lines: [`One${String.fromCharCode(0x202e)}two`] }]],
    ])('%s: the card stands as it does without one, with the link to the changelog', async (_, whatsNew) => {
      server.update = { ...newer(), whatsNew }
      await mount()
      expect(news()).toBeNull()
      expect(more()).toBeNull()
      expect(card()!.querySelectorAll('a')).toHaveLength(1)
    })

    it('one link opens the changelog of that version in a new window and hands it no address of this page', async () => {
      server.update = { ...newer(), whatsNew: [LATEST], changelog: 'https://example.com' }
      await mount()
      const [link, ...others] = card()!.querySelectorAll('a')
      expect(others).toEqual([])
      expect([link.textContent, link.getAttribute('href'), link.target, link.rel]).toEqual([changelogSays('0.4.0'), changelogAt('0.4.0'), '_blank', 'noopener noreferrer'])
    })
  })

  describe('where the app can install it', () => {
    const texts = (): (string | null)[] => [...card()!.querySelectorAll('p, code, button')].map((part) => part.textContent || part.getAttribute('aria-label'))
    const named = (name: string): HTMLButtonElement | undefined => [...card()!.querySelectorAll('button')].find((one) => one.textContent === name)
    const failed = { state: 'failed', version: '0.4.0', says: 'It failed.', line: null, again: true }

    it('the button stands in the place of the line to type, under what is kept and what stops; in a project also what npm changes there', async () => {
      server.update = { ...newer(), press: { state: 'ready' } }
      await mount()
      expect(texts()).toEqual([newerSays('0.4.0', '0.3.0'), ...beforeSays('global'), PRESS_NAME, skipSays('0.4.0')])
      expect(document.activeElement).toBe(field)
      server.update = { ...newer('0.4.0', `npm install ${NPM_PACKAGE}@0.4.0`), press: { state: 'ready' } }
      await loadedAgain()
      expect(texts()).toEqual([newerSays('0.4.0', '0.3.0'), ...beforeSays('local'), PRESS_NAME, skipSays('0.4.0')])
    })

    it('a press sends the version of the card; then the step stands there and nothing to press, and a keyboard that was on the button stays on the card', async () => {
      server.update = { ...newer(), press: { state: 'ready' } }
      await mount()
      act(() => named(PRESS_NAME)!.focus())
      await press(named(PRESS_NAME)!)
      await settled()
      expect(server.pressed).toEqual(['/api/update {"version":"0.4.0"}'])
      expect(texts()).toEqual([updatingSays('0.4.0'), STEP_SAYS.waiting, WHILE_IT_RUNS])
      expect(document.activeElement).toBe(card())
    })

    it('a press that the server refuses says its sentence over the button, and one while this page makes a video is not sent', async () => {
      server.update = { ...newer(), press: { state: 'ready' } }
      server.answer = { status: 409, body: { error: 'An agent is working in a chat.' } }
      await mount()
      await press(named(PRESS_NAME)!)
      await settled()
      expect(texts()).toEqual([newerSays('0.4.0', '0.3.0'), notYetSays('An agent is working in a chat.'), ...beforeSays('global'), PRESS_NAME, skipSays('0.4.0')])
      act(() => useUI.setState({ exporting: true }))
      await press(named(PRESS_NAME)!)
      await settled()
      expect([texts()[1], server.pressed.length]).toEqual([notYetSays(HOLDS.film), 1])
    })

    it('where no press can install, the line to type stands under why; where there is no line, why alone', async () => {
      server.update = { ...newer(), press: { state: 'refused', says: 'You may not write /opt/lib.', line: LINE } }
      await mount()
      expect(texts()).toEqual([newerSays('0.4.0', '0.3.0'), 'You may not write /opt/lib.', runSays('global'), LINE, COPY_COMMAND, skipSays('0.4.0')])
      server.update = { ...newer(), press: { state: 'refused', says: 'Another tool than npm keeps it.', line: null } }
      await loadedAgain()
      expect(texts()).toEqual([newerSays('0.4.0', '0.3.0'), 'Another tool than npm keeps it.', skipSays('0.4.0')])
    })

    it('one that failed says what happened, with a second try or the line that repairs the copy', async () => {
      server.update = { ...newer(), press: failed }
      await mount()
      expect(texts()).toEqual([newerSays('0.4.0', '0.3.0'), 'It failed.', PRESS_AGAIN, skipSays('0.4.0')])
      server.update = { ...newer(), press: { ...failed, line: 'npm repair', again: false } }
      await loadedAgain()
      expect(texts()).toEqual([newerSays('0.4.0', '0.3.0'), 'It failed.', 'npm repair', COPY_COMMAND, skipSays('0.4.0')])
    })

    it('one that another window began shows its step and speaks of no load of this page; once the new version runs the card is gone', async () => {
      server.update = { ...newer(), press: { state: 'running', version: '0.4.0', step: 'fetching' } }
      await mount()
      expect(texts()).toEqual([updatingSays('0.4.0'), STEP_SAYS.fetching])
      server.update = { check: 'on', state: 'current', version: '0.4.0', latest: '0.4.0', line: null }
      await act(async () => void (await vi.waitFor(() => expect(card()).toBeNull(), { timeout: 4000 })))
    })

    it('a page that holds a message that is not sent does not load itself again: it says so, with the button that does', async () => {
      server.update = { ...newer(), press: { state: 'ready' } }
      await mount()
      const { agent } = await import('../agent/agent')
      agent.store.setState({ drafts: { checkout: 'Draw a' } })
      await press(named(PRESS_NAME)!)
      server.update = { check: 'on', state: 'current', version: '0.4.0', latest: '0.4.0', line: null }
      await act(async () => void (await vi.waitFor(() => expect(texts()).toEqual([runsNow('0.4.0'), HOLDS.message, RELOAD_SAYS]), { timeout: 4000 })))
    })
  })

  it('Esc does not close it', async () => {
    await mount()
    act(() => cross().focus())
    act(() => void cross().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })))
    expect(card()).not.toBeNull()
  })

  it('is not drawn while a dialog is open, with the interface hidden, while someone presents, while a tutorial runs or while a word on an extension stands in its corner, and is back when they are gone', async () => {
    await mount()
    const during = (begin: () => void, end: () => void): boolean[] => {
      act(begin)
      const gone = card() === null
      act(end)
      return [gone, card() !== null]
    }
    expect(during(() => useUI.setState({ dialog: 'settings' }), () => useUI.setState({ dialog: null }))).toEqual([true, true])
    expect(during(() => useUI.setState({ showUI: false }), () => useUI.setState({ showUI: true }))).toEqual([true, true])
    expect(during(() => useUI.setState({ presenting: true }), () => useUI.setState({ presenting: false }))).toEqual([true, true])
    let over = (): void => {}
    const tutorial = (): void => {
      over = fillRunning({ running: () => true })
      runningChanged()
    }
    const noTutorial = (): void => {
      over()
      runningChanged()
    }
    expect(during(tutorial, noTutorial)).toEqual([true, true])
    expect(during(() => useExtendUi.setState({ notice: { id: 'costs', name: 'Costs', what: 'changed' } }), () => useExtendUi.setState({ notice: null }))).toEqual([true, true])
    expect(document.activeElement).toBe(field)
  })

  it.each([
    ['a server that knows of nothing newer', { check: 'on', state: 'current', version: '0.3.0', latest: '0.3.0', line: null }],
    ['a server that has not heard yet', { check: 'on', state: 'unknown', version: '0.3.0', latest: null, line: null }],
    ['a server that does not look', { check: 'off', why: 'installed', state: null, version: '0.3.0', latest: null, line: null }],
    ['a newer version with no command', { check: 'on', state: 'newer', version: '0.3.0', latest: '0.4.0', line: null }],
    ['a server that has no such route', undefined],
    ['an answer that cannot be read', 'not an object {'],
  ])('%s: no card and not a word', async (_, update) => {
    server.update = update
    await mount()
    expect(server.asked).toEqual(['/api/health', '/api/update'])
    expect(card()).toBeNull()
    expect(host.textContent).toBe('')
    expect([said.error, said.warn, said.log].map((spy) => spy.mock.calls.length)).toEqual([0, 0, 0])
  })

  it('a server that has not heard yet is asked once more 90 seconds later, and the card comes with that answer; an hour later nothing more was asked', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const turn = (ms: number): Promise<void> => act(async () => void (await vi.advanceTimersByTimeAsync(ms)))
    try {
      server.update = { check: 'on', state: 'unknown', version: '0.3.0', latest: null, line: null }
      root = createRoot(host)
      await act(async () => root.render(<UpdateCard />))
      await turn(20)
      expect(server.asked).toEqual(['/api/health', '/api/update'])
      expect(card()).toBeNull()
      server.update = newer()
      await turn(89_900)
      expect(server.asked).toHaveLength(2)
      await turn(100)
      expect(server.asked).toEqual(['/api/health', '/api/update', '/api/health', '/api/update'])
      expect(card()!.querySelector('code')!.textContent).toBe(LINE)
      await turn(60 * 60 * 1000)
      expect(server.asked).toHaveLength(4)
      expect(document.activeElement).toBe(field)
    } finally {
      vi.useRealTimers()
    }
  })

  it('a page that stays open asks again after ten minutes; put away it asks nothing, and once when it is looked at again', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const turn = (ms: number): Promise<void> => act(async () => void (await vi.advanceTimersByTimeAsync(ms)))
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(false)
    try {
      server.update = { check: 'on', state: 'current', version: '0.3.0', latest: '0.3.0', line: null }
      root = createRoot(host)
      await act(async () => root.render(<UpdateCard />))
      await turn(20)
      expect(server.asked).toHaveLength(2)
      await turn(10 * 60_000)
      expect(server.asked).toHaveLength(4)
      hidden.mockReturnValue(true)
      document.dispatchEvent(new Event('visibilitychange'))
      await turn(60 * 60_000)
      expect(server.asked).toHaveLength(4)
      server.update = newer()
      hidden.mockReturnValue(false)
      document.dispatchEvent(new Event('visibilitychange'))
      await turn(20)
      expect(server.asked).toHaveLength(6)
      expect(card()!.querySelector('code')!.textContent).toBe(LINE)
      expect(document.activeElement).toBe(field)
    } finally {
      vi.useRealTimers()
    }
  })

  it('no server: the news is not asked for, no card and not a word', async () => {
    server.is = false
    await mount()
    expect(server.asked).toEqual(['/api/health'])
    expect(card()).toBeNull()
    expect([said.error, said.warn, said.log].map((spy) => spy.mock.calls.length)).toEqual([0, 0, 0])
  })

  it.each([
    ['a command with more behind it', newer('0.4.0', `${LINE} && more`)],
    ['a command that holds markup', newer('0.4.0', `${LINE} <b>now</b> <img src=x>`)],
    ['a command of another tool', newer('0.4.0', 'install-it --version 0.4.0')],
    ['a version that holds markup', newer('<b>0.4.0</b>')],
    ['a version that is called newer and is older than the one that runs', newer('0.2.0')],
    ['a version that is called newer and is the one that runs', newer('0.3.0')],
  ])('%s: no card and not a word, and nothing of the answer is drawn', async (_, update) => {
    server.update = update
    await mount()
    expect(server.asked).toEqual(['/api/health', '/api/update'])
    expect(card()).toBeNull()
    expect(host.innerHTML).toBe('')
    expect([said.error, said.warn, said.log].map((spy) => spy.mock.calls.length)).toEqual([0, 0, 0])
  })
})
