import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { MENU, SHEET_NAMES } from '../src/factory/words/leanLines.ts'
import { NOW_CLASSIC, NOW_SIMPLE, nowSimple, observeSaysInSimple, USE_CLASSIC, USE_SIMPLE, WINDOW_IS_AS_SIMPLE_OPENS } from '../src/factory/words/shellSwitch.ts'
import { openApp, settled, shapeOnPage, viewAtRest } from './helpers.ts'
import { pressOrRun } from './keys.ts'

/*
 * The room of the simple UI, UI-v2 (an interface that gets out of a person's way, does not overwhelm them
 * and shows no wall of buttons until they ask for one). In the simple UI the side panel and
 * every view's panel under the drawing are closed, through every change of view and every reload, until a person
 * asks for one; what is asked for comes as one page, named in a head of its own with no tab, and the same key
 * puts it away; no button stands at the drawing's right edge, and the panel's key brings one page; nothing of a
 * panel under the drawing is kept in the browser there; and the switch back gives the classic UI exactly what it had. By real
 * keys and a real pointer, at 1280 x 720. No case pins a place in px but the stage's box (1280 px wide with the
 * side panel away and 984 with it; 544 px high with nothing under the drawing and 344 with Observe's record),
 * and "inside the stage". The words are read from their one file and
 * never typed again here; a command's title is read from the command.
 */

test.use({ viewport: { width: 1280, height: 720 } })

/** Where this browser keeps the choice (src/store/shellChoice.ts). */
const KEY = 'superglass.shell'
const BUILD = 'sample=ai-software-factory&mode=2d'
const OBSERVE = 'sample=ai-software-factory&view=observe&mode=2d'
/** The example whose drawing has phases: the roadmap has something to show. */
const PHASED = 'sample=ticket-in-three-phases&mode=2d'
/** Where the store keeps the panels under the drawing that a person chose (src/store/uiStore.ts). */
const DOCK_KEY = 'superglass.dock.2'
/** A view's panel under the drawing, while it is in the page. */
const DOCK = '[data-testid="factory-dock"]'
const HINT = '.chrome-status__hint'
const SIDE = '.app__side'
/** The side panel's own button at the drawing's right edge, which stands in the classic UI while the panel is away, and never in the simple UI. */
const DOOR = '[data-side-panel="show"] button'
/** The name of the one page that stands at the right in the simple UI, in the head of its sheet. */
const PAGE_NAME = '[data-testid="lean-sheet"] .lean-sheet__name'
const SWITCH = 'button.chrome-status__shell'
const AGENT = '.app__top button.chrome-agent'
const BAR = '[data-testid="selection-toolbar"]'
/** The words of one pressed shape at the right end of the simple UI's tool line, where the classic UI lays its bar over the shape. */
const PRESSED = '[data-testid="lean-tools"] [data-testid="lean-pressed"]'
/** The distraction-free build's own button in the status bar, which brings the windows back. */
const MODE_BACK = '.app__status .modes-status__back'
const CLOSED = { layers: false, inspector: false }

/** The page's root: it wears `app--lean` while UI-v2 is in use. */
const root = (page: Page) => page.locator('.app')
const inSimpleUI = (page: Page) => expect(root(page)).toHaveClass(/(^| )app--lean( |$)/)
const inClassicUI = (page: Page) => expect(root(page)).not.toHaveClass(/(^| )app--lean( |$)/)
const kept = (page: Page) => page.evaluate((key) => window.localStorage.getItem(key), KEY)
/** A message that says the words. */
const message = (page: Page, words: string) => page.locator('.chrome-toast', { hasText: words })
/** What stands at the right of the simple UI’s place line, where the app speaks in it: a saying that holds the words. */
const atTheRight = (page: Page, words: string) => page.locator('[data-testid="lean-place"] .lean-said__words', { hasText: words })
const rowsOfList = (page: Page) => page.locator('.palette__rows [role="option"]')
const sideAway = (page: Page) => expect(page.locator(SIDE)).toBeHidden()
const sideInSight = (page: Page) => expect(page.locator(SIDE)).toBeVisible()
const nothingUnder = (page: Page, where = 'under the drawing') => expect(page.locator(DOCK), where).toHaveCount(0)
/** The views whose panel under the drawing is open, by the page's handle. */
const openDocks = (page: Page) => page.evaluate(() => Object.entries(window.__app.useUI.getState().dock as Record<string, { open: boolean }>).flatMap(([view, dock]) => (dock.open ? [view] : [])))
const keptDocks = (page: Page) => page.evaluate((key) => window.localStorage.getItem(key), DOCK_KEY)
/** A run is on the stage, worked out: Observe, Story, Simulate and Bottleneck read one. */
const runReady = (page: Page) => page.waitForFunction(() => window.__app.factory?.useRun?.getState().status === 'ready', null, { timeout: 30_000 })
/** The five views that have commands of their own, by the word their commands' ids begin with. */
const VIEWS_WITH_COMMANDS = ['build.', 'story.', 'simulate.', 'observe.', 'bottleneck.']

/**
 * Every view has said what it puts in its places. The views' files arrive after the page has started, and a
 * panel under the drawing gets its start as its view's file arrives, so a key of a panel does nothing before
 * that and the record of panels is not yet what the page settles on. Looked at in the page: the five views that
 * have commands of their own have theirs, Movie has put its handle on the page, in the classic UI Phases' panel
 * stands as it starts (open: no case of this file chooses for it), and the record of panels has stood for
 * twelve frames.
 */
const viewsHaveSaid = (page: Page) =>
  page.evaluate(
    ([views, frames]) =>
      new Promise<void>((resolve) => {
        const said = (): string | null => {
          const app = window.__app
          const ids = (app.allCommands() as Array<{ id: string }>).map((command) => command.id)
          if (!views.every((view) => ids.some((id) => id.startsWith(view))) || app.movie === undefined) return null
          const { dock } = app.useUI.getState()
          if (!document.querySelector('.app')?.classList.contains('app--lean') && !dock.phases.open) return null
          return JSON.stringify(dock)
        }
        let was = said()
        let stood = 0
        const look = () => {
          const now = said()
          stood = now !== null && now === was ? stood + 1 : 0
          was = now
          if (stood >= frames) resolve()
          else requestAnimationFrame(look)
        }
        requestAnimationFrame(look)
      }),
    [VIEWS_WITH_COMMANDS, 12] as const,
  )

/** The app opened as `openApp` opens it, once every view has said what it puts in its places. */
async function opened(page: Page, query: string): Promise<string[]> {
  const errors = await openApp(page, query)
  await viewsHaveSaid(page)
  return errors
}

/** A browser that kept nothing, at another address: what this one kept is let go of first. */
async function openedAnew(page: Page, query: string): Promise<void> {
  await page.evaluate(() => {
    window.localStorage.clear()
    window.sessionStorage.clear()
  })
  await loaded(page, () => page.goto(`/?${query}`))
  await viewsHaveSaid(page)
}
const tabInFront = (page: Page, tab: 'view' | 'design' | 'agent') => expect(page.locator(`#side-tab-${tab}`)).toHaveAttribute('aria-selected', 'true')
/** In the simple UI one page stands at the right, named in the head of its sheet; no tab stands there and no button at the drawing's corner. */
async function pageNamed(page: Page, name: string): Promise<void> {
  await expect(page.locator(PAGE_NAME)).toHaveText(name)
  await expect(page.locator(`${SIDE} [role="tab"]`), 'a tab of the side panel').toHaveCount(0)
  await expect(page.locator(DOOR), 'the button at the drawing’s corner').toHaveCount(0)
}
/** The open view's name, as its word in the row of views has it. */
async function viewName(page: Page): Promise<string> {
  const view = await page.evaluate(() => window.__app.useUI.getState().factoryView as string)
  return page.locator(VIEWS_ROW).getByRole('tab', { name: new RegExp(`^${view}$`, 'i') }).first().innerText()
}

/** The switch by the list of commands: its word typed, the first row the command that goes there, Return. */
async function switchByList(page: Page, word: 'simple' | 'classic'): Promise<void> {
  await page.keyboard.press('ControlOrMeta+k')
  await expect(rowsOfList(page).first()).toBeVisible()
  await page.keyboard.type(word)
  await expect(rowsOfList(page).first().locator('.palette__title')).toHaveText(word === 'simple' ? USE_SIMPLE : USE_CLASSIC)
  await page.keyboard.press('Enter')
  await (word === 'simple' ? inSimpleUI(page) : inClassicUI(page))
  await settled(page)
}

/** The page loaded anew, as `openApp` waits for it. */
async function loaded(page: Page, go: () => Promise<unknown>): Promise<void> {
  await go()
  await page.waitForFunction(() => !!window.__app?.bridge?.root, null, { timeout: 75_000 })
  await page.evaluate(() => document.fonts.ready)
}

/** One press of the pointer on what `selector` finds: it travels there, as a hand's does, and presses where it rests. */
async function press(page: Page, selector: string): Promise<void> {
  const box = (await page.locator(selector).boundingBox())!
  const at = { x: box.x + box.width / 2, y: box.y + box.height / 2 }
  await page.mouse.move(at.x - 60, Math.max(4, at.y - 40), { steps: 4 })
  await page.mouse.move(at.x, at.y, { steps: 6 })
  await page.mouse.down()
  await page.mouse.up()
  await settled(page)
}

/** The chat has the keyboard: its key puts the cursor there a moment after the tab comes, and the same key leaves the chat only from there. */
const keyboardInChat = (page: Page) => page.waitForFunction(() => document.activeElement instanceof HTMLElement && document.activeElement.closest('.app__side') !== null)

/** The view that is open, once the page's handle says so. */
const inView = (page: Page, view: string) => page.waitForFunction((name) => window.__app.useUI.getState().factoryView === name, view)

/** What the page's handle holds of the room: the side panel's two parts and its tab, every view's panel under the drawing, and what this browser keeps of those. */
const room = (page: Page) =>
  page.evaluate(() => {
    const { panels, sidePanel, dock } = window.__app.useUI.getState()
    return { panels, sidePanel, dock, kept: window.localStorage.getItem('superglass.dock.2') }
  })

/** A box of the page on whole px, read with the view at rest. */
async function boxOf(page: Page, selector: string) {
  await viewAtRest(page)
  const box = (await page.locator(selector).boundingBox())!
  return { x: Math.round(box.x), y: Math.round(box.y), width: Math.round(box.width), height: Math.round(box.height) }
}
const stageBox = (page: Page) => boxOf(page, '[data-testid="stage"]')

/**
 * How many controls a person has in sight, in the window or inside `within`: by the rule of the usability
 * review's count (a button, a tab, a field, a link …, whose box cut to the window is more than 4 x 4 px, that is
 * not hidden, and that is the page's top thing at one of five points of it; one that takes no pointer counts
 * where it is drawn).
 */
const inSight = (page: Page, within = 'body') =>
  page.evaluate((scope) => {
    const LIST = 'button,[role=button],[role=tab],[role=menuitem],[role=switch],[role=slider],[role=combobox],[role=option],a,input,select,textarea,summary'
    const takesNoPointer = (from: Element, upTo: Element): boolean => {
      for (let at: Element | null = from; at && at !== upTo; at = at.parentElement) if (getComputedStyle(at).pointerEvents === 'none') return true
      return false
    }
    const seen = (control: Element): boolean => {
      const box = control.getBoundingClientRect()
      const [left, top] = [Math.max(0, box.left), Math.max(0, box.top)]
      const [width, height] = [Math.min(window.innerWidth, box.right) - left, Math.min(window.innerHeight, box.bottom) - top]
      const style = getComputedStyle(control)
      if (width <= 4 || height <= 4 || style.visibility === 'hidden' || style.display === 'none') return false
      if (control instanceof HTMLInputElement && control.type === 'hidden') return false
      if (style.pointerEvents === 'none') return control.checkVisibility({ opacityProperty: true, visibilityProperty: true })
      const points = [[0.5, 0.5], [0.25, 0.3], [0.75, 0.3], [0.25, 0.7], [0.75, 0.7]]
      return points.some(([fx, fy]) => {
        const onTop = document.elementFromPoint(left + width * fx, top + height * fy)
        if (!onTop) return false
        if (onTop === control || control.contains(onTop) || (onTop.contains(control) && takesNoPointer(control, onTop))) return true
        const label = control.closest('label')
        return label !== null && (label === onTop || label.contains(onTop))
      })
    }
    return [...(document.querySelector(scope)?.querySelectorAll(LIST) ?? [])].filter(seen).length
  }, within)

/** The keys a made sentence names on the page: what stands where the words' own function lays each key. Null where the sentence is not there. */
function keysNamed(text: string, sentence: (...keys: string[]) => string, count: number): string[] | null {
  const marks = Array.from({ length: count }, (_, at) => String.fromCharCode(at))
  const pieces = sentence(...marks).split(new RegExp(`[${marks.join('')}]`))
  let from = text.indexOf(pieces[0])
  if (from < 0) return null
  from += pieces[0].length
  const keys: string[] = []
  for (const piece of pieces.slice(1)) {
    const to = text.indexOf(piece, from)
    if (to < 0) return null
    keys.push(text.slice(from, to))
    from = to + piece.length
  }
  return keys
}

/**
 * The sentence said at the switch to the simple UI is up, whole: where everything still is, with the key of the
 * list of commands as the page prints it, and the way back.
 */
async function saysWhereEverythingIs(page: Page): Promise<void> {
  const said = atTheRight(page, NOW_SIMPLE)
  await expect(said).toBeVisible()
  const keys = keysNamed(await said.innerText(), (listKey) => nowSimple(listKey), 1)
  expect(keys, 'the sentence names “More”, “Menu” and the key of the list of commands, and the way back').not.toBeNull()
  await expect(said).toHaveText(nowSimple(keys![0]))
  expect(keys![0].endsWith('K'), `the key of the list of commands: ${keys![0]}`).toBe(true)
}

/** Observe's sentence in the status bar of the simple UI, as it names what is not in sight: the tab's key. The record has no key to name: a typed letter opens the list of shapes. */
async function observeSays(page: Page, recordShown: boolean): Promise<void> {
  const made = (tabKey: string) => observeSaysInSimple('', { shown: false, key: tabKey }, { shown: recordShown })
  await expect(page.locator(HINT)).toContainText(made('\u0000').split('\u0000')[0])
  const keys = keysNamed(await page.locator(HINT).innerText(), made, 1)
  expect(keys, `the status bar’s sentence with the record ${recordShown ? 'open' : 'closed'}`).not.toBeNull()
  await expect(page.locator(HINT)).toHaveText(made(keys![0]))
  expect(keys![0].endsWith('J'), `the key the sentence names: ${keys![0]}`).toBe(true)
}

/** From the page's first node on, in every frame and at every change: whether the side panel was displayed, whether a panel under the drawing was in the page, and whether the switch's sentence was said. */
async function watchFromTheStart(page: Page): Promise<void> {
  await page.addInitScript(([said, dock]) => {
    const seen = { sideShown: 0, dockShown: 0, said: 0 }
    ;(window as unknown as { __roomFromTheStart: typeof seen }).__roomFromTheStart = seen
    const look = () => {
      const side = document.querySelector<HTMLElement>('.app__side')
      if (side && side.offsetWidth > 0 && getComputedStyle(side).visibility !== 'hidden') seen.sideShown += 1
      if (document.querySelector(dock)) seen.dockShown += 1
      for (const toast of document.querySelectorAll('.chrome-toast')) if (toast.textContent?.includes(said)) seen.said += 1
    }
    new MutationObserver(look).observe(document, { subtree: true, childList: true, attributes: true })
    const everyFrame = () => {
      look()
      requestAnimationFrame(everyFrame)
    }
    requestAnimationFrame(everyFrame)
  }, [NOW_SIMPLE, DOCK])
}
const seenFromTheStart = (page: Page) => page.evaluate(() => (window as unknown as { __roomFromTheStart: { sideShown: number; dockShown: number; said: number } }).__roomFromTheStart)
const NOTHING_SEEN = { sideShown: 0, dockShown: 0, said: 0 }

/** The seven views, each by its own key or, where it has none in reach, by its tab; and whether it has a tab of its own in the side panel. */
/** Where the row of views stands: the classic UI's strip, and in the simple UI the top line, whose places stand for its tabs. */
const VIEWS_ROW = '.app__strip, .app__top'
const ROUND: Array<[view: string, go: (page: Page) => Promise<unknown>, ownTab: boolean]> = [
  ['story', (page) => page.keyboard.press('Shift+2'), true],
  ['simulate', (page) => page.keyboard.press('Shift+3'), true],
  ['observe', (page) => page.keyboard.press('Shift+4'), true],
  ['bottleneck', (page) => page.keyboard.press('Alt+Shift+5'), true],
  ['movie', (page) => page.locator(VIEWS_ROW).getByRole('tab', { name: 'Movie', exact: true }).click(), false],
  ['phases', (page) => page.locator(VIEWS_ROW).getByRole('tab', { name: 'Phases', exact: true }).click(), false],
  ['build', (page) => page.keyboard.press('Shift+1'), false],
]

/** A command's title, read from the command. */
const titleOf = (page: Page, command: string) => page.evaluate((id) => window.__app.allCommands().find((one: { id: string }) => one.id === id).title as string, command)

/** A menu of the top bar opened by the pointer, and in it, or in its part `under`, the row of the command. */
async function menuRow(page: Page, menu: string, command: string, under?: RegExp) {
  const title = await titleOf(page, command)
  // In the simple UI the menus are rows of “Menu”, each a list beside it: one list more stands.
  const simple = await root(page).evaluate((app) => app.classList.contains('app--lean'))
  if (simple) {
    await page.getByTestId('lean-top').getByRole('button', { name: MENU, exact: true }).click()
    await page.getByRole('menuitem', { name: menu, exact: true }).hover()
  } else await page.getByRole('menubar').getByRole('menuitem', { name: menu, exact: true }).click()
  if (under) await page.getByRole('menuitem', { name: under }).hover()
  await expect(page.locator('.k-menu')).toHaveCount((under ? 2 : 1) + (simple ? 1 : 0))
  const row = page.locator('.k-menu').last().locator(':scope > [role^="menuitem"]', { hasText: title })
  await expect(row).toBeVisible()
  return row
}
const interfaceRow = (page: Page, command: string) => menuRow(page, 'View', command, /^Interface/)

/** A command run by the list of commands: its title typed, the first row that command, Return. */
async function runByList(page: Page, command: string): Promise<void> {
  const title = await titleOf(page, command)
  await page.keyboard.press('ControlOrMeta+k')
  await expect(rowsOfList(page).first()).toBeVisible()
  await page.keyboard.type(title)
  await expect(rowsOfList(page).first()).toHaveAttribute('data-command', command)
  await page.keyboard.press('Enter')
  await settled(page)
}

test('the switch pressed in Build with the side panel open: the panel goes and the drawing has its room, no button stands at the drawing’s right edge, the keyboard is on the drawing, and one sentence says where everything still is and where the way back stands', { tag: '@smoke' }, async ({ page }) => {
  const errors = await opened(page, BUILD)
  await sideInSight(page)
  expect((await stageBox(page)).width).toBe(932)

  await press(page, SWITCH)
  await inSimpleUI(page)
  await sideAway(page)
  const stage = await stageBox(page)
  await expect(page.locator('.app__rail'), 'no cell of the rail').toHaveCount(0)
  expect([stage.x, stage.width], 'the stage begins at the window’s left edge and has the side panel’s room').toEqual([0, 1280])
  await expect(page.locator(DOOR), 'the button at the drawing’s right edge').toHaveCount(0)
  expect(await page.evaluate(() => document.activeElement === document.body), 'the keyboard is on the drawing').toBe(true)
  expect(await kept(page)).toBe('lean')
  await saysWhereEverythingIs(page)
  expect(errors).toEqual([])
})

test('round the seven views, twice: each opens with no side panel that nobody asked for, and no button stands at the drawing’s corner', { tag: '@smoke' }, async ({ page }) => {
  const errors = await opened(page, BUILD)
  await switchByList(page, 'simple')
  await sideAway(page)
  for (const time of ['the first time', 'the second time']) {
    for (const [view, go, ownTab] of ROUND) {
      await go(page)
      await inView(page, view)
      if (ownTab) await page.locator(`[data-view-panel="${view}"]`).waitFor({ state: 'attached' })
      await settled(page)
      await expect(page.locator(SIDE), `the side panel after ${view} opened, ${time}`).toBeHidden()
      await expect(page.locator(DOOR), `a button at the drawing’s corner in ${view}, ${time}`).toHaveCount(0)
      expect((await room(page)).panels, `the two parts in ${view}, ${time}`).toEqual(CLOSED)
    }
  }
  expect(errors).toEqual([])
})

test('asked for, the side panel comes as one page, named in a head of its own, and what brought it puts it away: the panel’s key brings the place’s own page; the chat’s key, “Agent”, “Show layers panel” over the chat, the view’s key and “Show properties panel” each bring one page and take it away again; no tab stands and no button at the drawing’s corner', { tag: '@smoke' }, async ({ page }) => {
  const errors = await opened(page, OBSERVE)
  await page.locator('[data-view-panel="observe"]').waitFor({ state: 'attached' })
  await switchByList(page, 'simple')
  await sideAway(page)
  expect((await stageBox(page)).width).toBe(1280)
  await expect(page.locator(DOOR)).toHaveCount(0)
  const observe = await viewName(page)

  // The panel's key, where nothing stood in this place yet: the place's own page, alone; the key again puts it away.
  await page.keyboard.press('Alt+Backslash')
  await sideInSight(page)
  await pageNamed(page, observe)
  expect((await stageBox(page)).width).toBe(984)
  expect(await room(page)).toMatchObject({ panels: CLOSED, sidePanel: 'view' })
  await page.keyboard.press('Alt+Backslash')
  await sideAway(page)
  expect((await stageBox(page)).width).toBe(1280)

  // The chat by its key: alone, with no part of Design under it; its own key puts it away. Nothing is typed, nothing is sent.
  await page.keyboard.press('ControlOrMeta+j')
  await pageNamed(page, SHEET_NAMES.agent)
  await sideInSight(page)
  expect((await room(page)).panels).toEqual(CLOSED)
  await keyboardInChat(page)
  await page.keyboard.press('ControlOrMeta+j')
  await sideAway(page)

  // "Agent" in the top bar, pressed twice by the pointer: shown, away, and as many controls in sight as before the first press.
  await settled(page)
  const before = await inSight(page)
  await press(page, AGENT)
  await pageNamed(page, SHEET_NAMES.agent)
  await sideInSight(page)
  await press(page, AGENT)
  await sideAway(page)
  expect(await inSight(page), 'the controls in sight after “Agent” twice').toBe(before)

  // The chat, then "Show layers panel": the layers take the chat's place, one page; the panel's key puts it away.
  await page.keyboard.press('ControlOrMeta+j')
  await pageNamed(page, SHEET_NAMES.agent)
  await page.evaluate(() => window.__app.runCommand('view.panel.layers'))
  await pageNamed(page, SHEET_NAMES.layers)
  await expect(page.locator(`${SIDE} .layers`)).toBeVisible()
  expect(await room(page)).toMatchObject({ panels: { layers: true, inspector: false }, sidePanel: 'design' })
  await page.keyboard.press('Alt+Backslash')
  await sideAway(page)

  // The view's own page by its key, twice: alone, and away.
  await page.keyboard.press('Shift+J')
  await pageNamed(page, observe)
  await sideInSight(page)
  expect((await room(page)).panels).toEqual(CLOSED)
  await page.keyboard.press('Shift+J')
  await sideAway(page)

  // "Show properties panel" of View > Interface, by the pointer, twice: the properties alone, and away.
  await (await interfaceRow(page, 'view.panel.inspector')).click()
  await sideInSight(page)
  await pageNamed(page, SHEET_NAMES.properties)
  expect(await room(page)).toMatchObject({ panels: { layers: false, inspector: true }, sidePanel: 'design' })
  await expect(page.locator(`${SIDE} .layers`)).toHaveCount(0)
  await (await interfaceRow(page, 'view.panel.inspector')).click()
  await sideAway(page)
  expect(errors).toEqual([])
})

test('a reload keeps the room, from the page’s first frame, and nothing is said; and so does the address `shell=lean` in a browser that kept nothing', async ({ page }) => {
  await watchFromTheStart(page)
  const errors = await opened(page, BUILD)
  await switchByList(page, 'simple')

  await loaded(page, () => page.reload())
  await viewsHaveSaid(page)
  await inSimpleUI(page)
  await sideAway(page)
  await expect(page.locator(DOOR)).toHaveCount(0)
  await settled(page)
  expect(await seenFromTheStart(page), 'after a reload in the simple UI').toEqual(NOTHING_SEEN)
  expect((await stageBox(page)).width).toBe(1280)

  // A browser that kept nothing, sent to the simple UI by its address: the same, for that load, and nothing is kept.
  await openedAnew(page, `shell=lean&${OBSERVE}`)
  await inSimpleUI(page)
  await page.locator('[data-view-panel="observe"]').waitFor({ state: 'attached' })
  await sideAway(page)
  await expect(page.locator(DOOR)).toHaveCount(0)
  await settled(page)
  expect(await seenFromTheStart(page), 'opened by the address').toEqual(NOTHING_SEEN)
  expect(await kept(page)).toBeNull()
  expect(errors).toEqual([])
})

test('there and back, the side panel exactly: the classic UI’s tab in front, its two parts and its box are what they were, whatever was brought and put away in the simple UI', async ({ page }) => {
  const errors = await opened(page, OBSERVE)
  await page.locator('[data-view-panel="observe"]').waitFor({ state: 'attached' })
  // The classic UI's own: the layers switched off, and the view's own tab in front.
  await press(page, '#side-tab-design')
  await page.evaluate(() => window.__app.runCommand('view.panel.layers'))
  await press(page, '#side-tab-view')
  const read = async () => ({ ...(await room(page)), side: await boxOf(page, SIDE), stage: await stageBox(page) })
  const was = await read()
  expect([was.panels, was.sidePanel]).toEqual([{ layers: false, inspector: true }, 'view'])

  await switchByList(page, 'simple')
  await sideAway(page)
  await page.keyboard.press('Shift+3')
  await inView(page, 'simulate')
  await page.locator('[data-view-panel="simulate"]').waitFor({ state: 'attached' })
  await page.keyboard.press('Alt+Backslash')
  await sideInSight(page)
  await pageNamed(page, await viewName(page))
  await page.keyboard.press('Alt+Backslash')
  await sideAway(page)
  await page.keyboard.press('ControlOrMeta+j')
  await pageNamed(page, SHEET_NAMES.agent)
  await keyboardInChat(page)
  await page.keyboard.press('ControlOrMeta+j')
  await sideAway(page)
  await page.keyboard.press('Shift+4')
  await inView(page, 'observe')

  await switchByList(page, 'classic')
  await expect(message(page, NOW_CLASSIC)).toBeVisible()
  await expect(message(page, NOW_SIMPLE)).toHaveCount(0)
  await sideInSight(page)
  expect(await read()).toEqual(was)
  expect(errors).toEqual([])
})

test('the distraction-free build and presenting inside the simple UI: the mode has no panel to close and gives none back, the switch back made inside it gives the classic UI its panel as the mode ends, and after presenting the simple UI is as it was with nothing new said', async ({ page }) => {
  const errors = await opened(page, BUILD)
  // The classic UI's own, to be found again: the layers switched off.
  await page.evaluate(() => window.__app.runCommand('view.panel.layers'))
  const was = await room(page)
  expect(was.panels).toEqual({ layers: false, inspector: true })
  await switchByList(page, 'simple')
  await sideAway(page)

  await page.keyboard.press('ControlOrMeta+Shift+\\')
  await expect(page.locator('.app__top')).toBeHidden()
  await sideAway(page)
  await expect(page.locator(DOOR)).toHaveCount(0)
  await expect(page.locator(MODE_BACK)).toBeVisible()
  await page.keyboard.press('ControlOrMeta+Shift+\\')
  await expect(page.locator('.app__top')).toBeVisible()
  await inSimpleUI(page)
  await sideAway(page)
  await expect(page.locator(DOOR)).toHaveCount(0)

  // The switch back made inside the mode: the stage stays bare; the mode left: the classic UI's panel as it was.
  await page.keyboard.press('ControlOrMeta+Shift+\\')
  await expect(page.locator('.app__top')).toBeHidden()
  await switchByList(page, 'classic')
  await sideAway(page)
  await page.keyboard.press('ControlOrMeta+Shift+\\')
  await sideInSight(page)
  expect(await room(page)).toEqual(was)

  // Presenting: the stage alone; at Esc the simple UI as it was, and the switch says nothing new.
  await switchByList(page, 'simple')
  await sideAway(page)
  const switchSaid = (): Promise<unknown[]> => page.evaluate(([simple, classic]) => window.__app.useUI.getState().toasts.filter((one: { message: string }) => one.message.startsWith(simple) || one.message === classic).map((one: { id: unknown }) => one.id), [NOW_SIMPLE, NOW_CLASSIC])
  const saidBefore = await switchSaid()
  await page.evaluate(() => window.__app.runCommand('factory.present'))
  await page.waitForFunction(() => {
    const stage = document.querySelector('[data-testid="stage"]')!.getBoundingClientRect()
    return stage.x === 0 && stage.y === 0 && stage.width === window.innerWidth && stage.height === window.innerHeight
  })
  await page.keyboard.press('Escape')
  await page.waitForFunction(() => !window.__app.useUI.getState().presenting)
  await inSimpleUI(page)
  await sideAway(page)
  await expect(page.locator(DOOR)).toHaveCount(0)
  expect((await switchSaid()).filter((id) => !saidBefore.includes(id)), 'a sentence of the switch that was not up before presenting').toEqual([])
  expect(errors).toEqual([])
})

test('Basic and a lesson: in Basic the side panel is away in the simple UI and its key brings one page, Properties; switched in Basic, the sentence is the one AI factory hears; and a lesson runs in the classic UI, with its side panel, though this browser keeps the simple one', async ({ page }) => {
  const errors = await opened(page, BUILD)
  await switchByList(page, 'simple')
  await page.keyboard.press('Shift+0')
  await page.waitForFunction(() => window.__app.useUI.getState().appMode === 'basic')
  await settled(page)
  await sideAway(page)
  await page.keyboard.press('Alt+Backslash')
  await sideInSight(page)
  await pageNamed(page, SHEET_NAMES.properties)

  // Basic in a browser that kept nothing: the sentence names no panel there either.
  await openedAnew(page, `app=basic&${BUILD}`)
  await inClassicUI(page)
  await switchByList(page, 'simple')
  await saysWhereEverythingIs(page)

  // A lesson is laid out for the classic UI.
  expect(await kept(page)).toBe('lean')
  await loaded(page, () => page.goto('/?tutorial=firstSteps'))
  await inClassicUI(page)
  await sideInSight(page)
  expect(errors).toEqual([])
})

test('a press on a shape lays the bar on the drawing in the simple UI too, at 1280 x 720 and at 1440 x 820: its words stand in the tool line, fewer than the bar’s tools in the same window', async ({ page }) => {
  const errors = await opened(page, BUILD)
  const shape = await page.evaluate(() => (Object.values(window.__app.useDoc.getState().doc.nodes) as Array<{ id: string; label: string }>).find((node) => node.label === 'Review agent')!.id)
  /** The shape pressed by the pointer. */
  const press = async () => {
    await viewAtRest(page)
    const at = await shapeOnPage(page, shape)
    await page.mouse.move(at.x - 50, at.y + 40, { steps: 4 })
    await page.mouse.move(at.x, at.y, { steps: 6 })
    await page.mouse.down()
    await page.mouse.up()
  }
  for (const size of [{ width: 1280, height: 720 }, { width: 1440, height: 820 }]) {
    const where = `${size.width} x ${size.height}`
    await page.setViewportSize(size)
    await settled(page)
    // The classic UI: the bar over the shape, its tools in sight, inside the stage.
    await press()
    await expect(page.locator(BAR)).toHaveAttribute('data-placed', 'true')
    const [bar, stage] = [await boxOf(page, BAR), await stageBox(page)]
    const inside = bar.x >= stage.x && bar.y >= stage.y && bar.x + bar.width <= stage.x + stage.width && bar.y + bar.height <= stage.y + stage.height
    const tools = await inSight(page, BAR)
    expect([tools > 0, inside], `the classic UI’s bar at ${where}`).toEqual([true, true])
    await page.keyboard.press('Escape')
    await switchByList(page, 'simple')
    // The simple UI: the bar comes too; the shape's five words stand in the tool line.
    await press()
    await expect(page.locator(`${PRESSED} button`)).toHaveCount(5)
    await expect(page.locator(BAR)).toHaveAttribute('data-placed', 'true')
    const words = await inSight(page, PRESSED)
    expect([words, words < tools], `the words of the pressed shape in the tool line at ${where}, and whether they are fewer than the classic bar’s ${tools} tools`).toEqual([5, true])
    await page.keyboard.press('Escape')
    await switchByList(page, 'classic')
  }
  expect(errors).toEqual([])
})

test('the two deeds that ask for a shape’s properties bring them in the simple UI: “Show the shape’s properties” of a row of Observe’s record, and “Say what this shape stands for in AWS…” in Build, each the properties alone', async ({ page }) => {
  const errors = await opened(page, `shell=lean&${BUILD}`)
  await sideAway(page)
  // Observe opened from Build reads the one piece of work that was on the stage: the rows of its record are shapes'.
  await page.keyboard.press('Shift+4')
  await inView(page, 'observe')
  await runReady(page)
  const selected = () => page.evaluate(() => window.__app.useUI.getState().selection.nodeIds.length as number)
  const propertiesAlone = async () => {
    await sideInSight(page)
    expect(await room(page)).toMatchObject({ panels: { layers: false, inspector: true }, sidePanel: 'design' })
    await expect(page.locator(`${SIDE} .layers`)).toHaveCount(0)
    expect(await selected()).toBe(1)
  }

  // The record, and the menu of a row that is a shape's.
  await pressOrRun(page, 'factory.dock')
  const rows = page.locator('.app__dock .observe-dock__rows [data-row]')
  await expect(rows.first()).toBeVisible()
  const deed = new RegExp((await titleOf(page, 'observe.properties')).replace('’', '[’\']'))
  let asked = false
  for (let at = 1; at < 6 && !asked; at += 1) {
    await rows.nth(at).click({ button: 'right' })
    const item = page.getByRole('menuitem', { name: deed })
    await expect(item).toBeVisible()
    asked = (await item.getAttribute('aria-disabled')) !== 'true'
    if (asked) await item.click()
    else await page.keyboard.press('Escape')
  }
  expect(asked, 'a row of the piece of work is a shape’s').toBe(true)
  await propertiesAlone()

  // In Build, with one shape pressed: the row "Stands for" is a field of the drawing's own, and no service is asked.
  await page.keyboard.press('Alt+\\')
  await sideAway(page)
  await page.keyboard.press('Shift+1')
  await inView(page, 'build')
  await viewAtRest(page)
  const shape = await page.evaluate(() => (Object.values(window.__app.useDoc.getState().doc.nodes) as Array<{ id: string; label: string }>).find((node) => node.label === 'Review agent')!.id)
  const at = await shapeOnPage(page, shape)
  await page.mouse.move(at.x - 50, at.y + 40, { steps: 4 })
  await page.mouse.move(at.x, at.y, { steps: 6 })
  await page.mouse.down()
  await page.mouse.up()
  await expect(page.locator(`${PRESSED} button`)).toHaveCount(5)
  await runByList(page, 'aws.standsFor')
  await propertiesAlone()
  await page.waitForFunction(() => document.activeElement?.closest('.aws-stands-for') !== null && document.activeElement !== document.body)
  expect(errors).toEqual([])
})

test('Observe opens in the simple UI with nothing at its right and nothing under it, and its status sentence names the key that shows its tab; switched to from the classic UI’s Observe, the record goes', async ({ page }) => {
  const errors = await opened(page, `shell=lean&${OBSERVE}`)
  await runReady(page)
  await sideAway(page)
  await nothingUnder(page)
  const stage = await stageBox(page)
  expect([stage.width, stage.height]).toEqual([1280, 544])
  expect([await openDocks(page), await keptDocks(page)]).toEqual([[], null])
  await observeSays(page, false)

  // The classic UI's Observe opens on its record; the switch takes it, and the drawing has its room.
  await openedAnew(page, OBSERVE)
  await runReady(page)
  await expect(page.locator('.app__dock')).toContainText('All work')
  expect((await stageBox(page)).height).toBe(384)
  await switchByList(page, 'simple')
  await nothingUnder(page)
  await sideAway(page)
  const after = await stageBox(page)
  expect([after.width, after.height]).toEqual([1280, 544])
  expect(errors).toEqual([])
})

test('round the seven views, twice, in a page that started in the simple UI: nothing comes under the drawing that nobody asked for, in Observe and Phases either, also when the window changes its height', async ({ page }) => {
  const errors = await opened(page, `shell=lean&${BUILD}`)
  await sideAway(page)
  for (const time of ['the first time', 'the second time']) {
    for (const [view, go, ownTab] of ROUND) {
      await go(page)
      await inView(page, view)
      if (ownTab) await page.locator(`[data-view-panel="${view}"]`).waitFor({ state: 'attached' })
      await settled(page)
      await nothingUnder(page, `under the drawing in ${view}, ${time}`)
      await expect(page.locator(SIDE), `the side panel in ${view}, ${time}`).toBeHidden()
      expect(await openDocks(page), `the panels under the drawing by the page’s handle in ${view}, ${time}`).toEqual([])
    }
  }
  // A window that changes its height asks every panel nobody chose for its start again: closed, there too.
  for (const [view, go] of [ROUND[2], ROUND[5]]) {
    await go(page)
    await inView(page, view)
    for (const height of [820, 720]) {
      await page.setViewportSize({ width: 1280, height })
      await settled(page)
      await nothingUnder(page, `under the drawing in ${view} at 1280 x ${height}`)
      expect(await openDocks(page)).toEqual([])
    }
  }
  expect(errors).toEqual([])
})

test('asked for, a panel under the drawing comes, takes its room as in the classic UI, and its own command puts it away: Observe’s record by its command, the roadmap by its command, “To fix” by its command and by the Factory menu; nothing of it is kept; and a panel a person left open is its view’s own', async ({ page }) => {
  const errors = await opened(page, `shell=lean&${OBSERVE}`)
  await runReady(page)
  const keptWas = await keptDocks(page)
  const dock = page.locator('.app__dock')

  // Observe's record by its command: the stage gives it its room, and the status sentence names no key for it, open or closed.
  await pressOrRun(page, 'factory.dock')
  await expect(dock).toContainText('All work')
  expect((await stageBox(page)).height).toBe(344)
  await observeSays(page, true)
  await pressOrRun(page, 'factory.dock')
  await nothingUnder(page)
  expect((await stageBox(page)).height).toBe(544)
  await observeSays(page, false)

  // What a person left open is their view's: the record is not in Simulate, and stands again back in Observe.
  await pressOrRun(page, 'factory.dock')
  await expect(dock).toContainText('All work')
  await page.keyboard.press('Shift+3')
  await inView(page, 'simulate')
  await settled(page)
  await nothingUnder(page, 'under the drawing in Simulate')
  await page.keyboard.press('Shift+4')
  await inView(page, 'observe')
  await expect(dock).toContainText('All work')
  await pressOrRun(page, 'factory.dock')
  await nothingUnder(page)

  expect(await keptDocks(page), 'what the browser keeps of the panels under the drawing').toBe(keptWas)

  // The roadmap by its own command, in Phases, on the example that has phases; and away by the panel's command.
  await openedAnew(page, `shell=lean&${PHASED}&view=phases`)
  await inSimpleUI(page)
  await settled(page)
  await nothingUnder(page, 'under the drawing as Phases opens')
  await runByList(page, 'roadmap.show')
  await expect(page.locator(DOCK)).toBeVisible()
  expect(await openDocks(page)).toEqual(['phases'])
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
  await pressOrRun(page, 'factory.dock')
  await nothingUnder(page)

  // Build's own panel by its command (a letter typed there starts the name of a shape), and by the row of the Factory menu, each there and away.
  await page.keyboard.press('Shift+1')
  await inView(page, 'build')
  for (const toggle of [() => pressOrRun(page, 'factory.dock'), async () => (await menuRow(page, 'Factory', 'factory.dock')).click()]) {
    await toggle()
    await expect(page.locator(DOCK)).toBeVisible()
    expect(await openDocks(page)).toEqual(['build'])
    await toggle()
    await nothingUnder(page)
  }
  expect(await keptDocks(page), 'what the browser keeps of the panels under the drawing').toBe(keptWas)
  expect(errors).toEqual([])
})

test('a reload keeps the room over a panel the browser kept open: nothing is under the drawing in Build nor in Observe from the page’s first frame, what the browser keeps is the same text, and a record opened in the simple UI is gone after a reload', async ({ page }) => {
  await watchFromTheStart(page)
  const errors = await opened(page, BUILD)
  // The classic UI keeps "To fix" open in this browser.
  await page.keyboard.press('y')
  await expect(page.locator(DOCK)).toBeVisible()
  const keptWas = await keptDocks(page)
  expect(JSON.parse(keptWas!).build.open).toBe(true)
  await switchByList(page, 'simple')
  await nothingUnder(page)

  await loaded(page, () => page.reload())
  await viewsHaveSaid(page)
  await inSimpleUI(page)
  await settled(page)
  await nothingUnder(page, 'under the drawing in Build after a reload')
  await page.keyboard.press('Shift+4')
  await inView(page, 'observe')
  await runReady(page)
  await settled(page)
  await nothingUnder(page, 'under the drawing in Observe after a reload')
  expect(await seenFromTheStart(page), 'from the page’s first frame').toEqual(NOTHING_SEEN)
  expect(await keptDocks(page)).toBe(keptWas)

  // A record opened inside the simple UI is the page's own: a reload closes it again.
  await pressOrRun(page, 'factory.dock')
  await expect(page.locator(DOCK)).toBeVisible()
  await loaded(page, () => page.reload())
  await viewsHaveSaid(page)
  await inSimpleUI(page)
  await page.keyboard.press('Shift+4')
  await inView(page, 'observe')
  await runReady(page)
  await settled(page)
  await nothingUnder(page, 'under the drawing in Observe after a second reload')
  expect(await keptDocks(page)).toBe(keptWas)
  expect(errors).toEqual([])
})

test('there and back, exactly, round the views: the classic UI’s side panel, every view’s panel under the drawing, the window’s cells, the camera and what the browser keeps are what they were, a panel nobody chose still nobody’s and a person’s still theirs; and a reload of the classic UI finds them so', async ({ page }) => {
  const errors = await opened(page, BUILD)
  // The classic UI's own: "To fix" opened by the person in Build; then Observe, whose record opens by itself (as
  // Phases' roadmap does: nobody's), its own tab in front and the layers switched off.
  await page.keyboard.press('y')
  await expect(page.locator(DOCK)).toBeVisible()
  await page.evaluate(() => window.__app.runCommand('view.panel.layers'))
  await page.keyboard.press('Shift+4')
  await inView(page, 'observe')
  await runReady(page)
  await page.locator('[data-view-panel="observe"]').waitFor({ state: 'attached' })
  await expect(page.locator(DOCK)).toBeVisible()
  const cells = () =>
    page.evaluate(() =>
      ['[data-testid="stage"]', '.app__top', '.app__strip', '.app__rail', '.app__side', '.app__dock'].map((cell) => {
        const { x, y, width, height } = document.querySelector(cell)!.getBoundingClientRect()
        return [x, y, width, height].map((px) => Math.round(px * 10) / 10)
      }),
    )
  const read = async () => {
    await viewAtRest(page)
    return { room: await room(page), cells: await cells(), camera: await page.evaluate(() => JSON.stringify(window.__app.bridge.camera.getPose())) }
  }
  const was = await read()
  expect([was.room.panels, was.room.sidePanel, await openDocks(page)]).toEqual([{ layers: false, inspector: true }, 'view', ['build', 'observe', 'phases']])

  await switchByList(page, 'simple')
  await page.keyboard.press('Shift+2')
  await inView(page, 'story')
  await page.keyboard.press('Shift+4')
  await inView(page, 'observe')
  await pressOrRun(page, 'factory.dock')
  await expect(page.locator(DOCK)).toBeVisible()
  await pressOrRun(page, 'factory.dock')
  await nothingUnder(page)
  await page.keyboard.press('Alt+Backslash')
  await sideInSight(page)
  await pageNamed(page, await viewName(page))
  await page.keyboard.press('Alt+Backslash')
  await sideAway(page)

  await switchByList(page, 'classic')
  await sideInSight(page)
  expect(await read()).toEqual(was)

  // The classic UI kept, and the page loaded anew: Observe's record opens by itself again, and "To fix" is as the browser kept it.
  await loaded(page, () => page.reload())
  await viewsHaveSaid(page)
  await inClassicUI(page)
  await runReady(page)
  await expect(page.locator(DOCK)).toBeVisible()
  expect([await openDocks(page), await keptDocks(page)]).toEqual([['build', 'observe', 'phases'], was.room.kept])
  expect(errors).toEqual([])
})

test('the controls a person has in sight: Build and Observe as they open in the simple UI have no more than the classic UI has with its side panel hidden and its record closed by a person’s own keys; and what is asked for and put away again leaves as many as before', async ({ page }) => {
  const errors = await opened(page, BUILD)
  /** The count with the pointer parked on the status bar's sentence and the view at rest. */
  const counted = async () => {
    await page.mouse.move(200, 712, { steps: 2 })
    await viewAtRest(page)
    return inSight(page)
  }
  // The classic UI's own floor: Build after the side panel's key; Observe after that key and the record's.
  await page.keyboard.press('Alt+\\')
  await sideAway(page)
  const classicBuild = await counted()
  await openedAnew(page, OBSERVE)
  await runReady(page)
  await expect(page.locator('.app__dock')).toContainText('All work')
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
  await page.keyboard.press('Alt+\\')
  await page.keyboard.press('y')
  await sideAway(page)
  await nothingUnder(page)
  const classicObserve = await counted()

  await openedAnew(page, `shell=lean&${BUILD}`)
  await inSimpleUI(page)
  const build = await counted()
  expect(build, 'Build as it opens in the simple UI').toBeLessThanOrEqual(classicBuild)
  // The chat by its key and away by it; "Show properties panel" twice; the panel under the drawing by its command, twice.
  await page.keyboard.press('ControlOrMeta+j')
  await pageNamed(page, SHEET_NAMES.agent)
  await keyboardInChat(page)
  await page.keyboard.press('ControlOrMeta+j')
  await sideAway(page)
  expect(await counted(), 'after the chat’s key and its way back').toBe(build)
  for (const what of ['shown', 'away']) {
    await (await interfaceRow(page, 'view.panel.inspector')).click()
    await (what === 'shown' ? sideInSight(page) : sideAway(page))
  }
  expect(await counted(), 'after “Show properties panel” twice').toBe(build)
  await pressOrRun(page, 'factory.dock')
  await expect(page.locator(DOCK)).toBeVisible()
  await pressOrRun(page, 'factory.dock')
  await nothingUnder(page)
  expect(await counted(), 'after the panel under the drawing, twice').toBe(build)

  await openedAnew(page, `shell=lean&${OBSERVE}`)
  await inSimpleUI(page)
  await runReady(page)
  const observe = await counted()
  expect(observe, 'Observe as it opens in the simple UI').toBeLessThanOrEqual(classicObserve)
  await page.keyboard.press('Shift+J')
  await pageNamed(page, await viewName(page))
  await sideInSight(page)
  await page.keyboard.press('Shift+J')
  await sideAway(page)
  expect(await counted(), 'after the key of the view’s own page, twice').toBe(observe)
  expect(errors).toEqual([])
})

test('the classic UI is what it was, in a browser that kept nothing (a guard): after a person’s own hide the panel’s button stands and a view’s key leaves the panel away, the chat’s key brings the chat with the two parts under it, Observe opens on its record and says its own sentence, the panel under the drawing is kept in the browser, and a pressed shape’s bar has its longer forms', async ({ page }) => {
  const errors = await opened(page, BUILD)
  await inClassicUI(page)
  await page.keyboard.press('Alt+\\')
  await sideAway(page)
  await expect(page.locator(DOOR)).toBeVisible()
  await page.keyboard.press('Shift+3')
  await inView(page, 'simulate')
  await page.locator('[data-view-panel="simulate"]').waitFor({ state: 'attached' })
  await settled(page)
  await sideAway(page)
  await page.keyboard.press('j')
  await tabInFront(page, 'agent')
  expect((await room(page)).panels).toEqual({ layers: true, inspector: true })

  // Observe opens on its record; with the keyboard off the record's rows the status bar says the view's own sentence, which names no key.
  await openedAnew(page, OBSERVE)
  await runReady(page)
  await expect(page.locator('.app__dock')).toContainText('All work')
  await sideInSight(page)
  await tabInFront(page, 'view')
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
  await expect(page.locator(HINT)).not.toHaveText('')
  await expect(page.locator(HINT)).not.toContainText(observeSaysInSimple('', { shown: false }, { shown: false }))

  // Build's panel under the drawing, opened by its key, is kept in this browser.
  await page.keyboard.press('Shift+1')
  await inView(page, 'build')
  await page.keyboard.press('y')
  await expect(page.locator(DOCK)).toBeVisible()
  expect(JSON.parse((await keptDocks(page))!).build.open).toBe(true)
  await page.keyboard.press('y')

  // In a wide window a pressed shape's bar stands with its quick fills: the classic UI's bar is not the short one.
  await page.setViewportSize({ width: 1920, height: 1080 })
  await settled(page)
  await viewAtRest(page)
  const shape = await page.evaluate(() => (Object.values(window.__app.useDoc.getState().doc.nodes) as Array<{ id: string; label: string }>).find((node) => node.label === 'Review agent')!.id)
  const at = await shapeOnPage(page, shape)
  await page.mouse.move(at.x - 50, at.y + 40, { steps: 4 })
  await page.mouse.move(at.x, at.y, { steps: 6 })
  await page.mouse.down()
  await page.mouse.up()
  await expect(page.locator(BAR)).toHaveAttribute('data-placed', 'true')
  await expect(page.locator(BAR)).not.toHaveAttribute('data-compact', 'true')
  expect(errors).toEqual([])
})

test('“Put the window back as it opens” in the simple UI lays the simple UI’s own room and says so: Build, no side panel and nothing under the drawing; the panel’s key then brings one page, Properties; and the classic UI still gets what it had', async ({ page }) => {
  const errors = await opened(page, OBSERVE)
  await runReady(page)
  await page.locator('[data-view-panel="observe"]').waitFor({ state: 'attached' })
  const was = await room(page)
  await switchByList(page, 'simple')
  // In the simple UI: the record and the side panel brought, each by its own way.
  await pressOrRun(page, 'factory.dock')
  await expect(page.locator(DOCK)).toBeVisible()
  await page.keyboard.press('Alt+Backslash')
  await sideInSight(page)

  // "reset" in the list leads with the command; Return.
  await page.keyboard.press('ControlOrMeta+k')
  await expect(rowsOfList(page).first()).toBeVisible()
  await page.keyboard.type('reset')
  await expect(rowsOfList(page).first()).toHaveAttribute('data-command', 'view.windowBack')
  await page.keyboard.press('Enter')
  await inView(page, 'build')
  await settled(page)
  await sideAway(page)
  await nothingUnder(page)
  await expect(atTheRight(page, WINDOW_IS_AS_SIMPLE_OPENS)).toBeVisible()
  const said = await page.evaluate((switchSays) => (window.__app.useUI.getState().toasts as Array<{ message: string }>).map((one) => one.message).filter((one) => !one.startsWith(switchSays)), NOW_SIMPLE)
  expect(said, 'what was said, but for the switch’s own sentence').toEqual([WINDOW_IS_AS_SIMPLE_OPENS])

  // The panel's key, in a place that was not open yet in this page and has no page of its own: one page, Properties.
  await page.keyboard.press('Alt+Backslash')
  await sideInSight(page)
  await pageNamed(page, SHEET_NAMES.properties)
  expect((await room(page)).panels).toEqual({ layers: false, inspector: true })

  // The way back: the classic UI's panels as they were before the simple UI, and what the browser keeps as before.
  await switchByList(page, 'classic')
  expect(await room(page)).toEqual(was)
  expect(errors).toEqual([])
})
