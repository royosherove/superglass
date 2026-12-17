import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { agentReach, NO_SERVER, REACH_WORDS } from '../src/api/connect.ts'
import type { ConnectFacts } from '../src/api/connect.ts'
import {
  AT_THE_RIGHT,
  backTo,
  CLASSIC_BARS_HERE,
  CLASSIC_BARS_SAYS,
  classicBarsAre,
  CLOSE,
  closedPanel,
  CONNECTS_SHORT,
  howItIsTold,
  INSIDE,
  KEEP_OPEN,
  keepHere,
  MORE,
  MORE_ROWS,
  MORE_SAYS,
  moreOf,
  noLongerKept,
  outOf,
  PANEL_NAMES,
  PLACE_SAYS,
  SAID_EARLIER,
  scenarioIs,
  SHAPE,
  SHEET_NAMES,
  staysOpen,
  THE_RECORD,
  UNDER_THE_DRAWING,
} from '../src/factory/words/leanLines.ts'
import { COPY_COMMAND, COPY_PROMPT, DIALOG_TITLE, SET_UP_ONCE } from '../src/ui/connect/words.ts'
import { HOW_IT_IS_TOLD } from '../src/ui/factory/story/storyWords.ts'
import { TEXT_STEPS, USUAL } from '../src/ui/settings/textSizeChoice.ts'
import { DRAWINGS_OWN_LOOK } from '../src/ui/settings/words.ts'
import { drawnInSoftware, openApp, settled, shapeOnPage, toSettingsTab, viewAtRest } from './helpers.ts'
import { PLAY_KEY, pressOrRun } from './keys.ts'

/*
 * More, and the ladder, of the simple UI, UI-v2 (an interface that lets a person go as deep as they need and
 * shows no wall of buttons until they ask for one; and that says up front whether an agent of one's own
 * can connect, with the prompt and the steps at a press on it). By real keys and a real
 * pointer, at 1280 x 720, in a browser that kept nothing. No Superglass server is asked: every address under /api
 * is answered in the page by routes of this file's own, and each case holds that the page asked for none
 * beside them; nothing is typed into the chat, and of the dialog's steps nothing is carried out. No case pins
 * a place in px but "the same box before and after". The words are read from their files.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const BUILD = 'sample=ai-software-factory&mode=2d'
const LEAN = `${BUILD}&shell=lean`
/** The example whose drawing has phases: the roadmap has something to show. */
const PHASED = 'sample=ticket-in-three-phases&mode=2d&shell=lean'
const TOP = '[data-testid="lean-top"]'
const PLACE = '[data-testid="lean-place"]'
/** "More", which ends the place line; and a door to the panel under the drawing, which no place has before it. */
const MORE_BUTTON = `${PLACE} [data-testid="lean-more"] button`
const DOOR = `${PLACE} button[data-command="factory.dock"]`
const EARLIER = `${PLACE} [data-testid="lean-said-earlier"]`
const SAID_LIST = '.lean-said-list'
/** A list of the kit that is open: the first is the list itself, one after it a small list of one of its rows. */
const LIST = '.k-menu'
const SIDE = '.app__side'
/** A view's panel under the drawing, while it is in the page. */
const UNDER = '[data-testid="factory-dock"]'
const ROWS_OF_COMMANDS = '.palette__rows [role="option"]'
const HEAD = '[data-testid="lean-connects"]'
/** The head of the sheet at the right of the drawing: the name of the one page that stands there, and its "Close". */
const SHEET = '[data-testid="lean-sheet"]'
const SHEET_NAME = `${SHEET} .lean-sheet__name`
const SHEET_CLOSE = `${SHEET} button[data-command="view.panel.side"]`
/** "Keep open", in the sheet's head before "Close". */
const KEEP = `${SHEET} button[data-command="view.shell.keepSide"]`
/** What the classic UI floats over the drawing's corner, and the simple UI only where a place has its classic bars: the view bar with the zoom's seven and the stage's pair; and the legend. */
const VIEW_BAR = '.chrome-viewbar'
const ZOOMS = `${VIEW_BAR} [aria-label="Zoom and grid"] button`
const STAGE_PAIR = `${VIEW_BAR} .modes-stage-buttons button`
const LEGEND = '[data-testid="legend"]'
/** The bar over a pressed shape; its steps, each a mark on it while the bar has given that step up for room. */
const BAR = '[data-testid="selection-toolbar"]'
const BAR_STEPS = ['plain', 'trimmed', 'compact']
/** The words of one pressed shape at the right end of the tool line. */
const PRESSED_WORDS = '[data-testid="lean-tools"] [data-testid="lean-pressed"] button'
const FOOT = '[data-testid="lean-foot"]'
const CRUMBS = '[data-testid="diagram-breadcrumb"]'
/** The two keys under which this browser keeps what a place of the simple UI keeps open, and its classic bars. */
const OPEN_KEY = 'superglass.lean.open'
const BARS_KEY = 'superglass.lean.bars'
/** The classic UI's button at the drawing's corner, which brings the side panel back there. */
const CORNER = '[data-side-panel="show"]'
const STAGE = '[data-testid="stage"]'
const CHAT = '.app__side [data-agent-panel]'
const SWITCH = 'button.chrome-status__shell'

const HOME = '/home/ada'
const ADDRESS = 'http://127.0.0.1:4317'
const SCRIPT = `${HOME}/superglass/cli/bin.js`
/** What a server says of itself to the plug (as e2e/agent-connect.spec.ts stands one in). */
const FACTS = {
  address: ADDRESS,
  reach: 'this-computer',
  workspace: `${HOME}/diagrams`,
  home: HOME,
  command: { script: SCRIPT, built: true },
  entry: { mcpServers: { superglass: { command: 'node', args: [SCRIPT, 'mcp', '--server', ADDRESS] } } },
  skill: { folder: `${HOME}/superglass/skills/superglass`, address: `${ADDRESS}/api/skill` },
  open: [],
} as unknown as ConnectFacts

interface Server {
  /** Whether a server is there: what its two answers to the plug say. */
  is: boolean
  /** What the status's first answer waits for: the server says what it knows of itself once this is settled. Null: it says so at once. */
  held: Promise<void> | null
  /** What the page asked for under /api: every request it made there, and those among them that a route of this file answered. */
  asked: string[]
  answered: string[]
  /** The requests among them that would have written something. */
  wrote: string[]
}

/**
 * Stands in for a server on every address under /api: the plug's two answers as a server gives them, or as the
 * development server answers where none runs; every other address quietly, with nothing, as where no server
 * is. And the server's mark in the page, so that the page asks at all on a build of plain files too.
 */
async function standIn(page: Page, is: boolean): Promise<Server> {
  const server: Server = { is, held: null, asked: [], answered: [], wrote: [] }
  await page.addInitScript(() => {
    const lay = (): boolean => {
      if (!document.head) return false
      if (!document.querySelector('meta[name="superglass-server"]')) document.head.append(Object.assign(document.createElement('meta'), { name: 'superglass-server', content: '1' }))
      return true
    }
    if (!lay()) new MutationObserver((_, watch) => void (lay() && watch.disconnect())).observe(document, { childList: true, subtree: true })
  })
  const underApi = (address: string): boolean => new URL(address).pathname.startsWith('/api/')
  page.on('request', (request) => {
    if (underApi(request.url())) server.asked.push(request.url())
  })
  await page.route(
    (url) => url.pathname.startsWith('/api/'),
    async (route) => {
      const request = route.request()
      const { pathname } = new URL(request.url())
      server.answered.push(request.url())
      if (request.method() !== 'GET') server.wrote.push(`${request.method()} ${pathname}`)
      if (pathname === '/api/health') {
        return route.fulfill(server.is ? { json: { ok: true, name: 'arch3d', api: 1 } } : { status: 204, body: '' })
      }
      if (pathname === '/api/connect') {
        await server.held
        return route.fulfill(server.is ? { json: FACTS } : { status: 204, body: '' })
      }
      return route.fulfill({ status: 204, body: '' })
    },
  )
  return server
}

const box = async (locator: Locator): Promise<[number, number, number, number]> => {
  const { x, y, width, height } = (await locator.boundingBox())!
  return [x, y, width, height].map((one) => Math.round(one * 10) / 10) as [number, number, number, number]
}
/** A press as a hand makes it: the pointer travels to the middle of the control. */
async function press(page: Page, on: Locator): Promise<void> {
  const [x, y, width, height] = await box(on)
  await page.mouse.move(x + width / 2 - 20, y + height / 2 + 14, { steps: 2 })
  await page.mouse.move(x + width / 2, y + height / 2, { steps: 3 })
  await page.mouse.down()
  await page.mouse.up()
}
const agent = (page: Page) => page.locator(`${TOP} button.chrome-agent`)
const head = (page: Page) => page.locator(`${HEAD} button`)
/** The words that are drawn on the head's button, whether it is drawn at all, and the picture it wears. */
const headSays = (page: Page) =>
  head(page).evaluate((button) => ({
    drawn: getComputedStyle(button).visibility === 'visible',
    words: [...button.querySelectorAll<HTMLElement>('[data-current]')].filter((word) => word.getClientRects().length > 0 && getComputedStyle(word).visibility === 'visible').map((word) => word.textContent),
    picture: button.querySelector('svg')?.getAttribute('class') ?? '',
  }))
const wordsOnHead = async (page: Page) => (await headSays(page)).words
/** A state's words in the form the head's room is laid in: the long ones, the short ones, or none beside the plug. */
async function inItsForm(page: Page, state: keyof typeof REACH_WORDS): Promise<string[]> {
  const form = await page.locator(HEAD).getAttribute('data-form')
  return form === 'long' ? [REACH_WORDS[state].label] : form === 'short' ? [CONNECTS_SHORT[state]] : []
}
const dialog = (page: Page) => page.locator('.k-dialog')

/** What the page saw of the chat's head in every frame: how often it stood before the first answer, whether its button was drawn then, and the boxes of the head, its button and the chat in the last such frame and in the first after it. */
interface HeadSeen {
  unknown: number
  drawnWhileUnknown: number
  lastUnknown: string | null
  firstKnown: string | null
}

/** Watches the head in the page, in every frame, from before the page's own script runs. */
async function watchTheHead(page: Page): Promise<void> {
  await page.addInitScript(
    ([head, chat]) => {
      const seen: HeadSeen = { unknown: 0, drawnWhileUnknown: 0, lastUnknown: null, firstKnown: null }
      ;(window as unknown as { __head: HeadSeen }).__head = seen
      const boxOf = (one: Element): string => {
        const { x, y, width, height } = one.getBoundingClientRect()
        return [x, y, width, height].map((side) => Math.round(side * 10) / 10).join(' ')
      }
      const look = (): void => {
        const holder = document.querySelector(head)
        const button = holder?.querySelector('button')
        const panel = document.querySelector(chat)
        if (holder && button && panel && holder.getClientRects().length > 0) {
          const boxes = [holder, button, panel].map(boxOf).join(' | ')
          if (holder.getAttribute('data-state') === 'unknown') {
            seen.unknown += 1
            seen.lastUnknown = boxes
            if (getComputedStyle(button).visibility !== 'hidden') seen.drawnWhileUnknown += 1
          } else if (seen.firstKnown === null) seen.firstKnown = boxes
        }
        requestAnimationFrame(look)
      }
      requestAnimationFrame(look)
    },
    [HEAD, CHAT] as const,
  )
}

test('the chat’s head says in words on a button whether an agent of one’s own can connect, and one press on it opens the prompt and the steps, two presses from the top line; until the first answer is in nothing is drawn in the button’s place, and nothing beside it moves when the answer comes; with no server it says so and opens the one command to copy; the picture on “Agent” still follows a server that comes and goes after the chat was left; and the classic UI’s chat has no such button', async ({ page }) => {
  const server = await standIn(page, true)
  // The status's first answer waits until the head has stood for a frame, so that the head is seen before it comes.
  let headStood = (): void => {}
  server.held = new Promise((stood) => (headStood = stood))
  await watchTheHead(page)
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto(`/?${BUILD}&shell=lean`)

  // THE FIRST PRESS, on "Agent", as soon as the top line stands: the chat, and over it the sheet's head, which says "Agent" and holds the button; no row stands above the chat.
  await agent(page).click()
  await expect(page.locator(CHAT)).toBeVisible()
  await expect(page.locator(`${SHEET} ${HEAD}`)).toBeVisible()
  await expect(page.locator(SHEET_NAME)).toHaveText(SHEET_NAMES.agent)
  await expect(page.locator(`#side-panel-agent ${HEAD}`)).toHaveCount(0)
  await page.waitForFunction(() => (window as unknown as { __head: HeadSeen }).__head.unknown > 0)
  headStood()
  await expect.poll(async () => [await wordsOnHead(page), await head(page).getAttribute('aria-label')]).toEqual([await inItsForm(page, 'can'), `${REACH_WORDS.can.label}. ${DIALOG_TITLE}`])
  test.info().annotations.push({ type: 'the form the head’s button is laid in at 1280 px', description: String(await page.locator(HEAD).getAttribute('data-form')) })
  server.held = null
  await page.waitForFunction(() => !!window.__app?.bridge?.root)
  await viewAtRest(page)
  expect(await headSays(page)).toMatchObject({ drawn: true, picture: expect.stringMatching(/lucide-plug(\s|$)/) })
  const boxes = async () => [await box(page.locator(HEAD)), await box(head(page)), await box(page.locator(CHAT))]
  const withServer = await boxes()
  expect(withServer[0][1] + withServer[0][3], 'the head stands above the chat').toBeLessThanOrEqual(withServer[2][1])
  // UNTIL THE FIRST ANSWER: in every frame in which the head stood without it, its button was not drawn; and the
  // first frame with the answer has the boxes of the last one without. On a graphics card the head stands before
  // the answer comes, so both are held of real frames; in software the answer may come first, and they hold of none.
  const seen = await page.evaluate(() => (window as unknown as { __head: HeadSeen }).__head)
  test.info().annotations.push({ type: 'frames in which the head stood before the first answer', description: String(seen.unknown) })
  expect(seen.drawnWhileUnknown, 'frames in which the button was drawn before the first answer').toBe(0)
  if (seen.lastUnknown !== null) expect(seen.firstKnown, 'the boxes in the first frame after the answer').toBe(seen.lastUnknown)
  if (!(await drawnInSoftware(page))) expect(seen.unknown, 'frames in which the head stood before the first answer').toBeGreaterThan(0)

  // THE SECOND PRESS, on the head: the classic dialog with the state's sentence, the prompt and the steps. Nothing of it is carried out.
  await press(page, head(page))
  await expect(dialog(page)).toContainText(agentReach(FACTS, 0).detail)
  await expect(dialog(page).getByRole('button', { name: COPY_PROMPT })).toBeVisible()
  await expect(dialog(page)).toContainText(SET_UP_ONCE)
  await page.keyboard.press('Escape')
  await expect(dialog(page)).toHaveCount(0)

  // The server goes: at the page's next beat the head says so, and so does the picture on "Agent"; a press opens the one command to copy.
  server.is = false
  await expect.poll(async () => [await wordsOnHead(page), await head(page).getAttribute('aria-label')], { timeout: 20_000 }).toEqual([await inItsForm(page, 'cannot'), `${REACH_WORDS.cannot.label}. ${DIALOG_TITLE}`])
  await expect(agent(page).locator('svg')).toHaveClass(/lucide-unplug/)
  await settled(page)
  expect(await boxes(), 'the same boxes with no server as with one').toEqual(withServer)
  await press(page, head(page))
  await expect(dialog(page)).toContainText(NO_SERVER)
  await expect(dialog(page).getByRole('button', { name: COPY_COMMAND })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(dialog(page)).toHaveCount(0)

  // The chat is left, and the head with it; a server comes: the picture on "Agent" follows it still.
  await press(page, agent(page))
  await expect(page.locator(HEAD)).toBeHidden()
  server.is = true
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  await expect(agent(page).locator('svg')).toHaveClass(/lucide-plug(\s|$)/, { timeout: 20_000 })

  // In the classic UI the chat has no such button: the plug stands on the top bar, as it did.
  await press(page, page.locator(SWITCH))
  await expect(page.locator('.app')).not.toHaveClass(/(^| )app--lean( |$)/)
  await press(page, page.locator('.chrome-top button.chrome-agent'))
  await expect(page.locator(CHAT)).toBeVisible()
  await expect(page.locator(HEAD)).toHaveCount(0)
  await expect(page.locator('.chrome-top button.chrome-connect')).toBeVisible()

  expect(server.asked.filter((address) => !server.answered.includes(address)), 'requests under /api that no route of this file answered').toEqual([])
  expect(server.wrote, 'requests that would have written something').toEqual([])
  expect(errors).toEqual([])
})

/** The forms of the head's button, the roomiest first (src/ui/lean/AgentConnects.tsx). */
const HEAD_FORMS = ['long', 'short', 'picture'] as const

test('the chat’s head at each size of the text: its button is laid in the roomiest form that the head’s room holds whole, and its words are the classic plug’s long ones, the simple UI’s own short ones, or none beside the plug; in each form it names the state for a screen reader and says its sentence at a rest of the pointer', async ({ page }) => {
  test.slow()
  await standIn(page, true)
  await page.setViewportSize({ width: 1280, height: 720 })
  const errors = await opened(page, LEAN)
  for (const { step } of TEXT_STEPS) {
    const where = `at ${step} per cent`
    await page.evaluate(([key, kept]) => (kept === null ? window.localStorage.removeItem(key) : window.localStorage.setItem(key, kept)), ['superglass.textSize', step === USUAL.step ? null : JSON.stringify({ step })] as const)
    await reloaded(page)
    if (!(await page.locator(CHAT).isVisible())) await press(page, agent(page))
    await expect(page.locator(`${SHEET} ${HEAD}`), where).toBeVisible()
    await expect(head(page), `${where}: the state, for a screen reader`).toHaveAttribute('aria-label', `${REACH_WORDS.can.label}. ${DIALOG_TITLE}`)
    // How wide the button is in each form, and the room it has: each form laid and measured, as the house's fit does.
    const laid = await page.locator(HEAD).evaluate((room, forms) => {
      const button = room.querySelector('button')!
      const form = room.getAttribute('data-form')!
      const widths = forms.map((each) => {
        room.setAttribute('data-form', each)
        return button.getBoundingClientRect().width
      })
      room.setAttribute('data-form', form)
      return { form, widths, room: room.getBoundingClientRect().width }
    }, HEAD_FORMS)
    expect(laid.form, `${where}: the roomiest form that the room holds whole: ${JSON.stringify(laid)}`).toBe(HEAD_FORMS.find((_, n) => laid.widths[n] <= laid.room + 0.01) ?? 'picture')
    expect(await wordsOnHead(page), `${where}: the words on the button, in the form “${laid.form}”`).toEqual(await inItsForm(page, 'can'))
    // At a rest of the pointer, whatever the form: the state's sentence.
    await head(page).hover()
    await expect(page.locator('.k-tooltip'), where).toContainText(agentReach(FACTS, 0).detail)
    await page.mouse.move(640, 400)
  }
  expect(errors).toEqual([])
})

/* ------------------------------------------------------------------ "More" and the doors */

/** The places, by their names in the top line; Basic is the app's plain interface. */
const PLACES = ['build', 'observe', 'story', 'simulate', 'bottleneck', 'phases', 'movie'] as const
type PlaceId = (typeof PLACES)[number] | 'basic'
const NAMES: Record<PlaceId, string> = { build: 'Build', observe: 'Observe', story: 'Story', simulate: 'Simulate', bottleneck: 'Bottleneck', phases: 'Phases', movie: 'Movie', basic: 'Basic' }

/** Every view has said what it puts in its places: the views' files arrive after the page has started. */
const viewsHaveSaid = (page: Page) =>
  page.waitForFunction(() => {
    const app = window.__app
    const ids = (app.allCommands() as Array<{ id: string }>).map((command) => command.id)
    return ['build.', 'story.', 'simulate.', 'observe.', 'bottleneck.'].every((view) => ids.some((id) => id.startsWith(view))) && app.movie !== undefined
  })

async function opened(page: Page, query: string): Promise<string[]> {
  const errors = await openApp(page, query)
  await viewsHaveSaid(page)
  // The simple UI's lines come with their folder; the classic UI has none.
  if (query.includes('shell=lean')) await expect(page.locator(PLACE)).toBeVisible()
  await viewAtRest(page)
  return errors
}

const titleOf = (page: Page, id: string): Promise<string> => page.evaluate((command) => (window.__app.allCommands() as Array<{ id: string; title: string }>).find((one) => one.id === command)!.title, id)
const inPlace = (page: Page, place: PlaceId) =>
  page.waitForFunction((name) => {
    const ui = window.__app.useUI.getState()
    return name === 'basic' ? ui.appMode === 'basic' : ui.appMode === 'factory' && ui.factoryView === name
  }, place)

/** To a place as a person goes there: by its word in the top line; to Basic by its key. */
async function goTo(page: Page, place: PlaceId): Promise<void> {
  if (place === 'basic') await page.keyboard.press('Shift+0')
  else await press(page, page.locator(`${TOP} [role="tab"]`).filter({ hasText: new RegExp(`^${NAMES[place]}$`) }))
  await inPlace(page, place)
  await viewAtRest(page)
}

/** From Basic back to AI factory, by the top line's word for it, and there to Build. */
async function backToBuild(page: Page): Promise<void> {
  await press(page, page.locator(`${TOP} [role="tab"]`).filter({ hasText: /^AI factory$/ }))
  await page.waitForFunction(() => window.__app.useUI.getState().appMode === 'factory')
  await viewAtRest(page)
  if ((await page.evaluate(() => window.__app.useUI.getState().factoryView as string)) !== 'build') await goTo(page, 'build')
}

/** A row of an open list, as the page has it. */
interface RowSeen {
  words: string
  second: string | null
  note: string | null
  grey: boolean
  ticked: string | null
  small: boolean
  command: string | null
}

/** What an open list of the kit holds: its headings and its rows, in their order. */
const listSeen = (page: Page, at = 0): Promise<{ headings: string[]; rows: RowSeen[] }> =>
  page
    .locator(LIST)
    .nth(at)
    .evaluate((menu) => ({
      headings: [...menu.querySelectorAll('.k-menu__heading')].map((one) => one.textContent ?? ''),
      rows: [...menu.querySelectorAll<HTMLElement>('.k-menu__item')].map((row) => ({
        words: row.querySelector('.k-menu__label')?.textContent ?? '',
        second: row.querySelector('.k-menu__desc')?.textContent ?? null,
        note: row.querySelector('.k-menu__note')?.textContent ?? null,
        grey: row.getAttribute('aria-disabled') === 'true',
        ticked: row.getAttribute('aria-checked'),
        small: row.getAttribute('aria-haspopup') === 'menu',
        command: row.getAttribute('data-menu-command'),
      })),
    }))

/** One press on "More": its list stands. */
async function openMore(page: Page): Promise<void> {
  await expect(page.locator(LIST)).toHaveCount(0)
  await press(page, page.locator(MORE_BUTTON))
  await expect(page.locator(LIST).first()).toBeVisible()
}
const closeList = async (page: Page): Promise<void> => {
  await page.keyboard.press('Escape')
  await expect(page.locator(LIST)).toHaveCount(0)
}
/** The row of the open list that says the words. */
const row = (page: Page, words: string) => page.locator(LIST).first().locator('.k-menu__item').filter({ has: page.locator('.k-menu__label', { hasText: new RegExp(`^${words.replace(/[.*+?^${}()|[\]\\…]/g, '\\$&')}$`) }) })
/** Two presses: "More", then the row that says the words; the list closes as the row runs. */
async function byMore(page: Page, words: string): Promise<void> {
  await openMore(page)
  await press(page, row(page, words))
  await expect(page.locator(LIST)).toHaveCount(0)
  await settled(page)
}

/** A row that is in its place's list whatever the drawing holds, or (`whileItCanRun`) only while its command can run. */
interface Wanted {
  words: string
  whileItCanRun?: true
}
const always = (...words: string[]): Wanted[] => words.map((one) => ({ words: one }))
const maybe = (...words: string[]): Wanted[] => words.map((one) => ({ words: one, whileItCanRun: true }))

/** The rows of each place's list by their words, in their order: the table of src/ui/lean/moreRows.ts, which a browser file cannot import, said again from the words' file and the registry's titles. */
async function rowsWanted(page: Page, place: PlaceId): Promise<Wanted[]> {
  const R = MORE_ROWS
  const titles = async (...ids: string[]) => Promise.all(ids.map((id) => titleOf(page, id)))
  // The row that keeps the place's panel under the drawing, there while that panel stands: directly under the row that opens the panel.
  const keeps = place in PANEL_NAMES ? maybe(keepHere(PANEL_NAMES[place as keyof typeof PANEL_NAMES])) : []
  const own: Record<PlaceId, () => Promise<Wanted[]>> = {
    build: async () => [...always(scenarioIs(await page.evaluate(() => window.__app.factory.openScenario().name as string)), R.teams, R.notes, R.grid, R.check), ...keeps, ...always(R.basic)],
    observe: async () => [...always(R.worthALook, THE_RECORD), ...keeps, ...always(R.openRun, R.keepRun, R.fromPath, R.live)],
    story: async () => [...always(howItIsTold(HOW_IT_IS_TOLD), R.firstStep, R.anotherEnding, R.problems, R.storyboard), ...keeps],
    simulate: async () => [...always(R.load, R.compare, R.charts), ...keeps, ...always(R.fromPath, R.keepRun)],
    bottleneck: async () => [...always(R.beLed, ...(await titles('bottleneck.prove')), R.tried), ...keeps, ...always(R.asText, ...(await titles('bottleneck.play.new')))],
    phases: async () => [...always('Roadmap'), ...keeps, ...always(R.phases), ...maybe(R.phaseShows), ...always(R.businessCase), ...maybe(R.phasesWindow)],
    movie: async () => always(R.spotlight),
    basic: async () => [...always(R.counters, R.savedViews, R.phases), ...maybe(R.phasesWindow)],
  }
  const shapesShow = place === 'basic' ? [] : always('Shapes show')
  // The one row that opens the small list of breakpoints, after the own rows of every place of AI factory: there only while a row of that list can run.
  // It is found in the open list by the commands that it wears, and wanted under the words that it says there.
  const opensBreakpoints = ['debug.toBreakpoint', 'debug.breakpoints.clearAll', 'debug.watch', 'debug.watchAway', 'debug.backToBreakpoint'].map((id) => `.k-menu__item[aria-haspopup="menu"][data-menu-command~="${id}"]`).join(', ')
  const breakpoints = place === 'basic' ? [] : maybe(...(await page.locator(LIST).first().locator(opensBreakpoints).locator('.k-menu__label').allTextContents()))
  return [...always(R.layers, R.properties), ...(await own[place]()), ...breakpoints, ...shapesShow, ...always(R.iconSet), ...maybe(SAID_EARLIER), ...always(`Help for ${NAMES[place]}`), ...always(CLASSIC_BARS_HERE)]
}

/**
 * The open list is its place's: named for it, its first group headed, its rows the wanted ones in their order
 * (one that is there only while it can run may be missing), thirteen at the most, nothing twice; and of rows
 * that are grey one after another the first says why under its words.
 */
async function holdsItsRows(page: Page, place: PlaceId, state = ''): Promise<RowSeen[]> {
  const where = `${NAMES[place]}${state}`
  const { headings, rows } = await listSeen(page)
  expect(headings, where).toEqual([moreOf(NAMES[place]), AT_THE_RIGHT])
  const wanted = await rowsWanted(page, place)
  const seen = rows.map((one) => one.words)
  expect(seen.filter((words) => !wanted.some((one) => one.words === words)), `${where}: rows that the table does not have`).toEqual([])
  expect(wanted.filter((one) => seen.includes(one.words) || !one.whileItCanRun).map((one) => one.words), `${where}: the rows in their order`).toEqual(seen)
  expect(seen.length, where).toBeLessThanOrEqual(13)
  expect(new Set(seen).size, `${where}: nothing twice`).toBe(seen.length)
  rows.forEach((one, at) => {
    if (one.grey && !(at > 0 && rows[at - 1].grey)) expect(one.second ?? '', `${where}: “${one.words}” is grey and says why`).toMatch(/\w/)
  })
  return rows
}

test('in each of the seven places and in Basic one press on “More” opens its list: named for the place, its first group headed “At the right”, its rows by their words in their order, thirteen at the most and nothing twice; a grey row says why; so on a new, empty drawing, in 3D, inside a shape’s diagram, and in Observe while a run plays', async ({ page }) => {
  const errors = await opened(page, LEAN)
  await expect(page.locator(MORE_BUTTON)).toHaveText(MORE)
  for (const place of [...PLACES, 'basic'] as const) {
    if (place !== 'build') await goTo(page, place)
    await openMore(page)
    const rows = await holdsItsRows(page, place)
    // The pages lead, and a row that opens the panel under the drawing says so in its note.
    expect(rows.slice(0, 2).map((one) => [one.words, one.command]), place).toEqual([[MORE_ROWS.layers, 'view.panel.layers'], [MORE_ROWS.properties, 'view.panel.inspector']])
    expect(rows[1].second, place).toBe(place === 'build' ? MORE_SAYS.propertiesInBuild : place === 'basic' ? MORE_SAYS.propertiesInBasic : null)
    for (const one of rows.filter((seen) => seen.note !== null)) expect([one.note, [MORE_ROWS.check, MORE_ROWS.storyboard, MORE_ROWS.charts, MORE_ROWS.tried, THE_RECORD, 'Roadmap'].includes(one.words as never)], `${place}: ${one.words}`).toEqual([UNDER_THE_DRAWING, true])
    expect(rows.find((one) => one.words === `Help for ${NAMES[place]}`)?.second, place).toBe(MORE_SAYS.help)
    expect([rows[rows.length - 1].words, rows[rows.length - 1].second], `${place}: the list’s last row`).toEqual([CLASSIC_BARS_HERE, CLASSIC_BARS_SAYS])
    await closeList(page)
  }
  // Back in AI factory, in Build: a new, empty drawing; then inside a shape's diagram.
  await backToBuild(page)
  await page.evaluate(() => window.__app.runCommand('file.new'))
  await viewAtRest(page)
  await openMore(page)
  await holdsItsRows(page, 'build', ' on a new drawing')
  await closeList(page)
  expect(errors).toEqual([])

  const inside = await opened(page, LEAN)
  await page.evaluate(() => {
    const { useDoc } = window.__app
    const shape = (Object.values(useDoc.getState().doc.nodes) as Array<{ id: string; label: string }>).find((node) => node.label === 'Review agent')!
    useDoc.getState().enterDiagram(shape.id)
  })
  await expect(page.locator(`${PLACE} .lean-place__inside`)).toBeVisible()
  await viewAtRest(page)
  await openMore(page)
  await holdsItsRows(page, 'build', ' inside a diagram')
  await closeList(page)
  expect(inside).toEqual([])

  const in3d = await opened(page, `${LEAN.replace('mode=2d', 'mode=3d')}`)
  await openMore(page)
  await holdsItsRows(page, 'build', ' in 3D')
  await closeList(page)
  await goTo(page, 'observe')
  await page.waitForFunction(() => window.__app.factory?.useRun?.getState().status === 'ready', null, { timeout: 30_000 })
  await page.keyboard.press(PLAY_KEY)
  await page.waitForFunction(() => window.__app.factory.useRun.getState().playing === true)
  await openMore(page)
  await holdsItsRows(page, 'observe', ' while a run plays')
  await closeList(page)
  expect(in3d).toEqual([])
})

test('each row of “More” opens its thing: “Layers, all of them” and “Properties” the side panel, and again put it away; the place’s own page; the four panels under the drawing that have no door; a dialog; a switch turns its tick; a small list opens with its rows; the row of a recorded run is read and not pressed; and “Help for Basic” opens the list of lessons', async ({ page }) => {
  const server = await standIn(page, false)
  const errors = await opened(page, LEAN)
  const panels = () => page.evaluate(() => window.__app.useUI.getState().panels as { layers: boolean; inspector: boolean })
  const ticked = async (words: string): Promise<string | null> => {
    await openMore(page)
    const seen = (await listSeen(page)).rows.find((one) => one.words === words)!.ticked
    await closeList(page)
    return seen
  }
  // The side panel, by its two parts.
  await expect(page.locator(SIDE)).toBeHidden()
  for (const [words, part] of [[MORE_ROWS.layers, 'layers'], [MORE_ROWS.properties, 'inspector']] as const) {
    await byMore(page, words)
    await expect(page.locator(SIDE)).toBeVisible()
    expect((await panels())[part], words).toBe(true)
    expect(await ticked(words), words).toBe('true')
    await byMore(page, words)
    await expect(page.locator(SIDE), `${words} is put away by its ticked row`).toBeHidden()
  }
  // Build's panel under the drawing has no door: its row brings it, and its own command puts it away.
  await byMore(page, MORE_ROWS.check)
  await expect(page.locator(UNDER)).toBeVisible()
  // (The row puts the keyboard into the panel's list: from the drawing, the panel's own command puts it away.)
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
  await pressOrRun(page, 'factory.dock')
  await expect(page.locator(UNDER)).toHaveCount(0)
  // A small list opens with its rows: each of Build's three.
  for (const [words, least] of [[MORE_ROWS.teams, 2], [MORE_ROWS.notes, 4], [MORE_ROWS.grid, 3]] as const) {
    await openMore(page)
    await press(page, row(page, words))
    await expect(page.locator(LIST).nth(1)).toBeVisible()
    const small = await listSeen(page, 1)
    expect(small.rows.length, words).toBeGreaterThanOrEqual(least)
    await page.keyboard.press('Escape')
    await closeList(page)
  }

  // Observe: its own page, the dialog of live events, and the row of a recorded run, which opens the browser's own file window: read, not pressed.
  await goTo(page, 'observe')
  await byMore(page, MORE_ROWS.worthALook)
  await expect(page.locator(SIDE)).toBeVisible()
  await expect(page.locator(SHEET_NAME)).toHaveText(NAMES.observe)
  expect(await ticked(MORE_ROWS.worthALook)).toBe('true')
  await byMore(page, MORE_ROWS.worthALook)
  await openMore(page)
  expect((await listSeen(page)).rows.find((one) => one.words === MORE_ROWS.openRun)).toMatchObject({ grey: false, command: 'run.open' })
  await press(page, row(page, MORE_ROWS.live))
  await expect(dialog(page)).toContainText(DIALOG_TITLE)
  await page.keyboard.press('Escape')
  await expect(dialog(page)).toHaveCount(0)

  // The panels under the drawing of Story, Simulate and Bottleneck, each by its row; the row is ticked while its panel stands.
  for (const [place, words] of [['story', MORE_ROWS.storyboard], ['simulate', MORE_ROWS.charts], ['bottleneck', MORE_ROWS.tried]] as const) {
    await goTo(page, place)
    await expect(page.locator(UNDER), place).toHaveCount(0)
    await byMore(page, words)
    await expect(page.locator(UNDER), place).toBeVisible()
    await pressOrRun(page, 'factory.dock')
    await expect(page.locator(UNDER), place).toHaveCount(0)
  }
  // A switch turns its tick: Movie's spotlight, and Basic's packet counters.
  for (const [place, words] of [['movie', MORE_ROWS.spotlight], ['basic', MORE_ROWS.counters]] as const) {
    await goTo(page, place)
    const was = await ticked(words)
    await byMore(page, words)
    expect([was, await ticked(words)].sort(), words).toEqual(['false', 'true'])
    await byMore(page, words)
    expect(await ticked(words), words).toBe(was)
  }
  // Basic's lesson: the list of lessons, and nothing else comes.
  await byMore(page, 'Help for Basic')
  await expect(dialog(page)).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(dialog(page)).toHaveCount(0)

  expect(server.asked.filter((address) => !server.answered.includes(address)), 'requests under /api that no route of this file answered').toEqual([])
  expect(server.wrote, 'requests that would have written something').toEqual([])
  expect(errors).toEqual([])
})

/** A shape of the drawing by its name. */
const shapeCalled = (page: Page, label: string): Promise<string> => page.evaluate((name) => (Object.values(window.__app.useDoc.getState().doc.nodes) as Array<{ id: string; label: string }>).find((node) => node.label === name)!.id, label)
/** A shape pressed where it stands, as a person presses it. */
async function pressShape(page: Page, label: string): Promise<void> {
  await viewAtRest(page)
  const at = await shapeOnPage(page, await shapeCalled(page, label))
  // Put beside the shape in one move: what lies between where the pointer rested and the shape decides nothing (a shape passed on the way moves the bar that comes).
  await page.mouse.move(at.x - 40, at.y - 30)
  await page.mouse.move(at.x, at.y, { steps: 5 })
  await page.mouse.down()
  await page.mouse.up()
  await page.waitForFunction((name) => {
    const { useDoc, useUI } = window.__app
    const [id] = useUI.getState().selection.nodeIds
    return useUI.getState().selection.nodeIds.length === 1 && useDoc.getState().doc.nodes[id]?.label === name
  }, label)
}

test('Layers and Properties are two presses from the place line in each of the seven places and in Basic: “More”, then the row; with a shape pressed “Properties” is that shape’s, and it follows the next shape pressed', async ({ page }) => {
  const errors = await opened(page, LEAN)
  const part = (name: 'layers' | 'inspector') => page.evaluate((one) => window.__app.useUI.getState().panels[one] as boolean, name)
  for (const place of [...PLACES, 'basic'] as const) {
    if (place !== 'build') await goTo(page, place)
    for (const [words, name] of [[MORE_ROWS.layers, 'layers'], [MORE_ROWS.properties, 'inspector']] as const) {
      await expect(page.locator(SIDE), `${place}: before ${words}`).toBeHidden()
      await byMore(page, words)
      await expect(page.locator(SIDE), `${place}: ${words}`).toBeVisible()
      await expect(page.locator(SHEET_NAME), `${place}: ${words}`).toHaveText(name === 'layers' ? SHEET_NAMES.layers : SHEET_NAMES.properties)
      expect(await part(name), `${place}: ${words}`).toBe(true)
      await byMore(page, words)
    }
  }
  await backToBuild(page)
  await pressShape(page, 'Dreaming')
  await byMore(page, MORE_ROWS.properties)
  // The properties of what is pressed name it in their first field.
  const named = page.locator(`${SIDE} [data-testid="inspector"]`).getByPlaceholder(/shown (under|on) the shape/)
  await expect(named).toHaveValue('Dreaming')
  await pressShape(page, 'Review agent')
  await expect(named).toHaveValue('Review agent')
  expect(errors).toEqual([])
})

/** The key of a command as a row of a list and a sentence show it: the command's own, read from the page. */
/** The command that gives the typed letters to the shortcuts, and back. */
const LETTERS = 'view.shell.letters'
const keyOf = (page: Page, id: string): Promise<string> => page.evaluate((command) => (window.__app.allCommands() as Array<{ id: string; keys?: string[] }>).find((one) => one.id === command)!.keys![0], id)

test('no door: the place line ends in “More” alone in each of the seven places and in Basic, with a run on the stage, at the usual text and at the largest; the record in Observe and the roadmap in Phases are rows of “More” that wear no key: the row shows the panel, the keyboard stays on the drawing, and the command hides it; with the letters given back to the shortcuts the row of the record wears its key and the key hides it', async ({ page }) => {
  const errors = await opened(page, `${LEAN}&view=observe`)
  await runIsReady(page)
  const inTheEnd = (): Promise<(string | null)[]> => page.locator(`${PLACE} .lean-place__end`).evaluate((end) => [...end.querySelectorAll('button')].map((button) => button.textContent))
  for (const place of [...PLACES, 'basic'] as const) {
    if (place !== 'observe') await goTo(page, place)
    await expect(page.locator(DOOR), place).toHaveCount(0)
    expect(await inTheEnd(), place).toEqual([MORE])
    if (place === 'basic') await backToBuild(page)
  }
  for (const [words, query] of [[THE_RECORD, `${LEAN}&view=observe`], ['Roadmap', `${PHASED}&view=phases`]] as const) {
    expect(errors).toEqual([])
    errors.push(...(await opened(page, query)))
    await expect(page.locator(DOOR), words).toHaveCount(0)
    await expect(page.locator(UNDER)).toHaveCount(0)
    await openMore(page)
    await expect(row(page, words).locator('.k-menu__kbd'), `${words}: no key`).toHaveCount(0)
    await press(page, row(page, words))
    await expect(page.locator(UNDER), words).toBeVisible()
    expect(await page.evaluate(() => document.activeElement === document.body), `${words}: the keyboard is on the drawing`).toBe(true)
    await pressOrRun(page, 'factory.dock')
    await expect(page.locator(UNDER), words).toHaveCount(0)
  }
  // With the letters given back to the shortcuts the row of the record wears its key, and the key hides the panel; then the letters start names again.
  expect(errors).toEqual([])
  errors.push(...(await opened(page, `${LEAN}&view=observe`)))
  const lettersTurn = () => page.evaluate((id) => window.__app.runCommand(id) as boolean, LETTERS)
  const key = await keyOf(page, 'factory.dock')
  expect(await lettersTurn()).toBe(true)
  await openMore(page)
  await expect(row(page, THE_RECORD).locator('.k-menu__kbd'), 'the record: its key').toHaveText(key)
  await press(page, row(page, THE_RECORD))
  await expect(page.locator(UNDER)).toBeVisible()
  await page.keyboard.press(key)
  await expect(page.locator(UNDER), 'hidden by its key').toHaveCount(0)
  expect(await lettersTurn()).toBe(true)
  // At the largest text, where the line has the least room, and with something long said: still no door, and "More" whole.
  await page.evaluate((key) => window.localStorage.setItem(key, JSON.stringify({ step: '150' })), 'superglass.textSize')
  errors.push(...(await opened(page, `${LEAN}&view=observe`)))
  await page.evaluate(() => window.__app.useUI.getState().toast('A saying that is long enough to take the room that the place line has to spare, so that the line cannot hold all of its parts whole.'))
  await settled(page)
  await expect(page.locator(DOOR)).toHaveCount(0)
  expect(await inTheEnd()).toEqual([MORE])
  expect(errors).toEqual([])
})

/** The list of commands, opened by its key, with the words typed into it. */
async function typed(page: Page, words: string): Promise<void> {
  await page.keyboard.press('ControlOrMeta+k')
  await expect(page.locator('.palette__field')).toBeVisible()
  await page.keyboard.type(words)
  await settled(page)
}

test('“More of this place” by the list of commands opens the list with its first row lit, and Escape closes it; and from the round’s stop on the place line Tab comes to “More” and Return opens it', async ({ page }) => {
  const errors = await opened(page, LEAN)
  const title = await titleOf(page, 'view.shell.more')
  await typed(page, title)
  await expect(page.locator(ROWS_OF_COMMANDS).first()).toHaveAttribute('data-command', 'view.shell.more')
  await page.keyboard.press('Enter')
  await expect(page.locator(LIST).first()).toBeVisible()
  await holdsItsRows(page, 'build')
  const lit = () => page.locator(LIST).first().evaluate((menu) => [...menu.querySelectorAll('.k-menu__item')].findIndex((one) => one.hasAttribute('data-active')))
  await expect.poll(lit).toBe(0)
  await closeList(page)

  // The round of the window's parts: the top line, then the place line; from there Tab walks the line to its end.
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
  for (const cell of ['app__top', 'app__strip']) {
    await page.keyboard.press('Alt+ControlOrMeta+.')
    await page.waitForFunction((part) => document.activeElement !== document.body && document.activeElement?.closest(`.${part}`) !== null, cell)
  }
  const onMore = () => page.evaluate((selector) => document.activeElement === document.querySelector(selector), MORE_BUTTON)
  for (let n = 0; n < 12 && !(await onMore()); n++) await page.keyboard.press('Tab')
  expect(await onMore(), 'Tab comes to “More” inside the place line').toBe(true)
  await page.keyboard.press('Enter')
  await expect(page.locator(LIST).first()).toBeVisible()
  await expect.poll(lit).toBe(0)
  await closeList(page)
  expect(errors).toEqual([])
})

/** Every command's id, once the views have theirs and the registry has stood for twelve frames, looked at in the page. */
const commandIds = (page: Page): Promise<string[]> =>
  page.evaluate(
    (frames) =>
      new Promise<string[]>((resolve) => {
        const ids = (): string[] => (window.__app.allCommands() as Array<{ id: string }>).map((command) => command.id).sort()
        let was = ids().join(' ')
        let stood = 0
        const look = (): void => {
          const now = ids().join(' ')
          stood = now === was ? stood + 1 : 0
          was = now
          if (stood >= frames) resolve(ids())
          else requestAnimationFrame(look)
        }
        requestAnimationFrame(look)
      }),
    12,
  )

test('the two lists of commands: the simple UI’s holds every command of the classic UI’s and its own “More of this place”, and after the switch back the classic UI’s list is what it was; “panel”, “keep” and “here”, typed, lead with the same row in both', async ({ page }) => {
  const errors = await opened(page, BUILD)
  await expect(page.locator('.app')).not.toHaveClass(/(^| )app--lean( |$)/)
  const TYPED = ['panel', 'keep', 'here']
  const leads = async (): Promise<(string | null)[]> => {
    const first: (string | null)[] = []
    for (const words of TYPED) {
      await typed(page, words)
      first.push(await page.locator(ROWS_OF_COMMANDS).first().getAttribute('data-command'))
      await page.keyboard.press('Escape')
      await expect(page.locator('.palette__field')).toHaveCount(0)
    }
    return first
  }
  // The commands of CloudFormation's resource types are made when the list of commands is first seen (hidden ones:
  // only a search shows them). So the classic UI's list is read after the list has been typed into, not before.
  const classicLeads = await leads()
  const inClassic = await commandIds(page)
  expect(inClassic.filter((id) => id.startsWith('view.shell.'))).toEqual(['view.shell.full', 'view.shell.lean'])

  await press(page, page.locator(SWITCH))
  await expect(page.locator(PLACE)).toBeVisible()
  expect(await commandIds(page)).toEqual([...inClassic, 'view.shell.bars', 'view.shell.keepSide', 'view.shell.keepUnder', 'view.shell.letters', 'view.shell.more'].sort())
  expect(await leads()).toEqual(classicLeads)

  await press(page, page.locator(SWITCH))
  await expect(page.locator('.app')).not.toHaveClass(/(^| )app--lean( |$)/)
  expect(await commandIds(page)).toEqual(inClassic)
  expect(errors).toEqual([])
})

test('“Said earlier” in “More”: with nothing said it is no row and no button; after a delete it is a row of the list and no button of the line, and the row opens the list of what was said; once something could not be read the button stands in the line with its number, and the list opens by either', async ({ page }) => {
  const errors = await opened(page, LEAN)
  const saidRow = async (): Promise<boolean> => {
    await openMore(page)
    const there = (await listSeen(page)).rows.some((one) => one.words === SAID_EARLIER)
    await closeList(page)
    return there
  }
  expect(await saidRow()).toBe(false)
  await expect(page.locator(EARLIER)).toHaveCount(0)

  await pressShape(page, 'Dreaming')
  await page.keyboard.press('Delete')
  await expect(page.locator(`${PLACE} .lean-said__words`)).toBeVisible()
  await expect(page.locator(EARLIER)).toBeHidden()
  await byMore(page, SAID_EARLIER)
  await expect(page.locator(`${SAID_LIST} .lean-said-list__row`)).toHaveCount(1)
  // While its list is open the button stands in the line, and the list hangs under it, inside the window.
  await expect(page.locator(EARLIER)).toBeVisible()
  const [button, list] = [await box(page.locator(EARLIER)), await box(page.locator(SAID_LIST))]
  expect([list[1] >= button[1] + button[3] - 1, list[0] + list[2] <= 1280], `the list ${list} under the button ${button}`).toEqual([true, true])
  await page.keyboard.press('Escape')
  await expect(page.locator(SAID_LIST)).toHaveCount(0)
  await expect(page.locator(EARLIER)).toBeHidden()

  // Two sayings in one turn: the first could not be read.
  await page.evaluate(() => {
    const { toast } = window.__app.useUI.getState()
    toast('The first of two.')
    toast('The second of two.')
  })
  await expect(page.locator(EARLIER)).toHaveText(`${SAID_EARLIER} 1`)
  await expect(page.locator(EARLIER)).toBeVisible()
  // The button, "More" and what was last said stand side by side, each whole inside the window.
  const [earlier, more] = [await box(page.locator(EARLIER)), await box(page.locator(MORE_BUTTON))]
  expect([earlier[0] + earlier[2] <= more[0], more[0] + more[2] <= 1280], `“Said earlier” ${earlier} before “More” ${more}`).toEqual([true, true])
  await press(page, page.locator(EARLIER))
  await expect(page.locator(`${SAID_LIST} .lean-said-list__row`)).toHaveCount(3)
  await page.keyboard.press('Escape')
  await expect(page.locator(SAID_LIST)).toHaveCount(0)
  // Read now: the button leaves the line and the row of "More" opens the same list.
  await expect(page.locator(EARLIER)).toBeHidden()
  await byMore(page, SAID_EARLIER)
  await expect(page.locator(`${SAID_LIST} .lean-said-list__row`)).toHaveCount(3)
  await page.keyboard.press('Escape')
  expect(errors).toEqual([])
})

/* ------------------------------------------------------------------ the sheet: one page at the right, and a place as it was left */

const stageWidth = (page: Page): Promise<number> => page.locator(STAGE).evaluate((stage) => Math.round(stage.getBoundingClientRect().width))
/** Nothing stands at the right of the drawing, and no button at its corner. */
async function nothingAtRight(page: Page, where = ''): Promise<void> {
  await expect(page.locator(SIDE), where).toBeHidden()
  await expect(page.locator(CORNER), `${where}: a button at the drawing’s corner`).toHaveCount(0)
}
/** One page stands at the right, named in the head of its sheet; no tab stands there and no button at the drawing's corner. */
async function onePage(page: Page, name: string, where = ''): Promise<void> {
  await expect(page.locator(SIDE), where).toBeVisible()
  await expect(page.locator(SHEET_NAME), where).toHaveText(name)
  await expect(page.locator(`${SIDE} [role="tab"]`), `${where}: a tab of the side panel`).toHaveCount(0)
  await expect(page.locator(CORNER), `${where}: a button at the drawing’s corner`).toHaveCount(0)
}
/** The row of "More" that says the words, as the open list has it. */
async function rowOfMore(page: Page, words: string): Promise<RowSeen> {
  await openMore(page)
  const seen = (await listSeen(page)).rows.find((one) => one.words === words)!
  await closeList(page)
  return seen
}
/** A command run by the list of commands: its title typed, the first row that command, Return. */
async function byList(page: Page, command: string): Promise<void> {
  await typed(page, await titleOf(page, command))
  await expect(page.locator(ROWS_OF_COMMANDS).first()).toHaveAttribute('data-command', command)
  await page.keyboard.press('Enter')
  await expect(page.locator(ROWS_OF_COMMANDS)).toHaveCount(0)
  await settled(page)
}
/** A press on the drawing where no shape, bar or panel stands: the first such place along the stage's foot. */
async function pressTheDrawing(page: Page): Promise<void> {
  await viewAtRest(page)
  const at = await page.locator(STAGE).evaluate((stage) => {
    const { x, y, width, height } = stage.getBoundingClientRect()
    for (let across = 0.5; across < 0.95; across += 0.05) {
      const point = { x: Math.round(x + width * across), y: Math.round(y + height - 110) }
      if (document.elementFromPoint(point.x, point.y)?.tagName === 'CANVAS') return point
    }
    return null
  })
  expect(at, 'a free place on the drawing').not.toBeNull()
  await page.mouse.move(at!.x - 30, at!.y - 20, { steps: 3 })
  await page.mouse.move(at!.x, at!.y, { steps: 4 })
  await page.mouse.down()
  await page.mouse.up()
  await settled(page)
}
/** Nothing of the page asked a server that no route of the case answered, and nothing would have been written. */
function nothingLeftThePage(server: Server): void {
  expect(server.asked.filter((address) => !server.answered.includes(address)), 'requests under /api that no route of this file answered').toEqual([])
  expect(server.wrote, 'requests that would have written something').toEqual([])
}

test('the sheet: “Layers, all of them” opens the layers under a head that says “Layers”, with “Close”; no tab stands and no button at the drawing’s corner; it stays through a press on the drawing and through a shape pressed, until its “Close”; and its row in “More” is ticked while it stands', async ({ page }) => {
  const errors = await opened(page, LEAN)
  await nothingAtRight(page, 'as Build opens')
  expect(await stageWidth(page)).toBe(1280)
  await byMore(page, MORE_ROWS.layers)
  await onePage(page, SHEET_NAMES.layers)
  await expect(page.locator(`${SIDE} .layers`)).toBeVisible()
  await expect(page.locator(SHEET_CLOSE)).toHaveText(CLOSE)
  expect(await stageWidth(page)).toBe(984)
  expect((await rowOfMore(page, MORE_ROWS.layers)).ticked).toBe('true')
  await pressTheDrawing(page)
  await onePage(page, SHEET_NAMES.layers, 'after a press on the drawing')
  await pressShape(page, 'Dreaming')
  await onePage(page, SHEET_NAMES.layers, 'with a shape pressed')
  await press(page, page.locator(SHEET_CLOSE))
  await nothingAtRight(page, 'after “Close”')
  expect(await stageWidth(page)).toBe(1280)
  expect((await rowOfMore(page, MORE_ROWS.layers)).ticked).toBe('false')
  expect(errors).toEqual([])
})

test('one page at a time, by seven roads: a row of “More”, Shift+Q on a shape, “Show layers panel” by the list of commands, “Agent”, Shift+J in Observe, Option+\\ and “Rename layer” with the chat in front: after each one page stands, named in the head, and the stage is 984 px wide; Option+\\ hides it and brings that page back; the field of the layer’s name is there and takes the typing', async ({ page }) => {
  const server = await standIn(page, false)
  const errors = await opened(page, LEAN)
  const stands = async (name: string, road: string): Promise<void> => {
    await onePage(page, name, road)
    expect(await stageWidth(page), road).toBe(984)
  }
  await byMore(page, MORE_ROWS.layers)
  await stands(SHEET_NAMES.layers, 'the row of “More”')
  // Shift+Q on a shape: the properties of what is pressed take the layers' place.
  await pressShape(page, 'Dreaming')
  await page.keyboard.press('Shift+Q')
  await stands(SHEET_NAMES.properties, 'Shift+Q on a shape')
  await expect(page.locator(`${SIDE} .layers`)).toHaveCount(0)
  await byList(page, 'view.panel.layers')
  await stands(SHEET_NAMES.layers, '“Show layers panel” by the list of commands')
  await expect(page.locator(`${SIDE} [data-testid="inspector"]`)).toHaveCount(0)
  // "Agent" of the top line: the chat, alone. Nothing is typed into it.
  await press(page, agent(page))
  await stands(SHEET_NAMES.agent, '“Agent”')
  await expect(page.locator(CHAT)).toBeVisible()
  await expect(page.locator(`${SIDE} .layers`)).toHaveCount(0)
  // "Rename layer" with the chat in front: the layers, with the field of the layer in hand, which takes the typing.
  await page.evaluate(() => window.__app.runCommand('layer.rename'))
  await stands(SHEET_NAMES.layers, '“Rename layer” with the chat in front')
  const field = page.locator(`${SIDE} .layers input:focus`)
  await expect(field).toBeVisible()
  await page.keyboard.type('Renamed here')
  await expect(field).toHaveValue('Renamed here')
  await page.keyboard.press('Escape')
  // Observe's own page by its key, in Observe, where nothing stood; Option+\ hides it and brings that page back.
  await goTo(page, 'observe')
  await nothingAtRight(page, 'Observe, as it opens')
  await page.locator(STAGE).evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
  await page.keyboard.press('Shift+J')
  await stands(NAMES.observe, 'Shift+J in Observe')
  await page.keyboard.press('Alt+Backslash')
  await nothingAtRight(page, 'Option+\\')
  expect(await stageWidth(page)).toBe(1280)
  await page.keyboard.press('Alt+Backslash')
  await stands(NAMES.observe, 'Option+\\ again')
  nothingLeftThePage(server)
  expect(errors).toEqual([])
})

/** Watches in the page, in every frame from now on, which place is open and what stands at its right: the sheet's name, or nothing. */
const watchTheRight = (page: Page): Promise<void> =>
  page.evaluate(
    ([side, name]) => {
      const seen: string[] = []
      ;(window as unknown as { __right: string[] }).__right = seen
      const look = (): void => {
        const ui = window.__app.useUI.getState()
        const cell = document.querySelector(side)
        const stands = cell !== null && cell.getClientRects().length > 0
        const frame = `${ui.appMode === 'factory' ? ui.factoryView : 'basic'}: ${stands ? (document.querySelector(name)?.textContent ?? '') : 'nothing'}`
        if (seen[seen.length - 1] !== frame) seen.push(frame)
        requestAnimationFrame(look)
      }
      look()
    },
    [SIDE, SHEET_NAME] as const,
  )
const rightSeen = (page: Page): Promise<string[]> => page.evaluate(() => (window as unknown as { __right: string[] }).__right)

test('a place is as it was left: with the layers open in Build, round the seven places nothing stands at the right in the six others, in every frame, and the layers stand in Build again; Option+\\ in Observe brings Observe’s own page and not the layers; the chat opened in Observe stays through Build and Story; closed in Build, the layers stand again', async ({ page }) => {
  const server = await standIn(page, false)
  const errors = await opened(page, LEAN)
  await byMore(page, MORE_ROWS.layers)
  await onePage(page, SHEET_NAMES.layers)
  // Watched in the page from before the first change of place: no frame shows a place with another place's page.
  await watchTheRight(page)
  const others = PLACES.filter((place) => place !== 'build')
  for (const place of others) {
    await goTo(page, place)
    await nothingAtRight(page, NAMES[place])
  }
  await goTo(page, 'build')
  await onePage(page, SHEET_NAMES.layers, 'Build again')
  expect(await rightSeen(page), 'what stood at the right, frame by frame').toEqual([`build: ${SHEET_NAMES.layers}`, ...others.map((place) => `${place}: nothing`), `build: ${SHEET_NAMES.layers}`])

  await goTo(page, 'observe')
  await page.locator(STAGE).evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
  await page.keyboard.press('Alt+Backslash')
  await onePage(page, NAMES.observe, 'Option+\\ in Observe')
  await page.keyboard.press('Alt+Backslash')
  await nothingAtRight(page, 'Observe')
  // The chat is the window's, and a visit: it stays in front through the places, and when it goes the place's page stands again.
  await press(page, agent(page))
  await onePage(page, SHEET_NAMES.agent, 'the chat in Observe')
  for (const place of ['build', 'story', 'build'] as const) {
    await goTo(page, place)
    await onePage(page, SHEET_NAMES.agent, `the chat in ${NAMES[place]}`)
  }
  await press(page, page.locator(SHEET_CLOSE))
  await onePage(page, SHEET_NAMES.layers, 'the chat closed in Build')
  await goTo(page, 'story')
  await nothingAtRight(page, 'Story, where the chat lay over nothing')
  nothingLeftThePage(server)
  expect(errors).toEqual([])
})

test('the modes leave a place as it was left: with the sheet open, presenting shows the stage alone and after Escape the sheet stands; the distraction-free build shows a bare stage and gives the sheet back; ended by Observe’s key, Observe is as Observe was left and the layers stand in Build still; the hidden interface the same; and no list is left on the stage', async ({ page }) => {
  const errors = await opened(page, LEAN)
  await byMore(page, MORE_ROWS.layers)
  await onePage(page, SHEET_NAMES.layers)

  await page.evaluate(() => window.__app.runCommand('factory.present'))
  await page.waitForFunction(() => {
    const stage = document.querySelector('[data-testid="stage"]')!.getBoundingClientRect()
    return stage.x === 0 && stage.y === 0 && stage.width === window.innerWidth && stage.height === window.innerHeight
  })
  await page.keyboard.press('Escape')
  await page.waitForFunction(() => !window.__app.useUI.getState().presenting)
  await onePage(page, SHEET_NAMES.layers, 'after presenting')

  // The distraction-free build, by its key, there and back.
  await page.keyboard.press('ControlOrMeta+Shift+Backslash')
  await expect(page.locator(TOP)).toBeHidden()
  await expect(page.locator(SIDE), 'in the distraction-free build').toBeHidden()
  await page.keyboard.press('ControlOrMeta+Shift+Backslash')
  await expect(page.locator(TOP)).toBeVisible()
  await onePage(page, SHEET_NAMES.layers, 'after the distraction-free build')
  // Ended by Observe's key: Observe as Observe was left, and Build as Build was.
  await page.keyboard.press('ControlOrMeta+Shift+Backslash')
  await expect(page.locator(TOP)).toBeHidden()
  await page.keyboard.press('Shift+4')
  await inPlace(page, 'observe')
  await expect(page.locator(TOP)).toBeVisible()
  await nothingAtRight(page, 'Observe, after its key ended the mode')
  await goTo(page, 'build')
  await onePage(page, SHEET_NAMES.layers, 'Build, after the mode that Observe’s key ended')

  // The hidden interface, by its key, there and back.
  await page.locator(STAGE).evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
  await page.keyboard.press('ControlOrMeta+Backslash')
  await expect(page.locator(TOP)).toBeHidden()
  await expect(page.locator(SIDE), 'with the interface hidden').toBeHidden()
  await page.keyboard.press('ControlOrMeta+Backslash')
  await expect(page.locator(TOP)).toBeVisible()
  await onePage(page, SHEET_NAMES.layers, 'after the hidden interface')
  await expect(page.locator(LIST), 'a list left on the stage').toHaveCount(0)
  expect(errors).toEqual([])
})

test('in 3D with the sheet open the cube stands clear of it: its corner of the stage lies left of the sheet, the drawing is what is on top at its face, and a press on it turns the view', async ({ page }) => {
  const errors = await opened(page, 'sample=ai-software-factory&mode=3d&shell=lean')
  await byMore(page, MORE_ROWS.layers)
  await onePage(page, SHEET_NAMES.layers)
  await viewAtRest(page)
  const [stage, sheet] = [await box(page.locator(STAGE)), await box(page.locator(SIDE))]
  // The view cube keeps the upper right corner of the stage, 120 px each way.
  expect(stage[0] + stage[2], 'the stage’s right edge against the sheet’s left').toBeLessThanOrEqual(sheet[0])
  const face = { x: stage[0] + stage[2] - 87, y: stage[1] + 80 }
  expect(await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.tagName, face), 'what is on top at the cube’s face').toBe('CANVAS')
  const pose = () => page.evaluate(() => JSON.stringify(window.__app.bridge.camera.getPose()))
  const before = await pose()
  await page.mouse.click(face.x, face.y)
  await expect.poll(pose, 'the camera after a press on the cube').not.toBe(before)
  await onePage(page, SHEET_NAMES.layers, 'after the press on the cube')
  expect(errors).toEqual([])
})

/** The classic UI's side panel as a person has it: the store's parts and tab, the names of its tabs, and its box. */
const classicSide = (page: Page) =>
  page.evaluate((side) => {
    const ui = window.__app.useUI.getState()
    const cell = document.querySelector(side)!.getBoundingClientRect()
    return {
      panels: ui.panels as { layers: boolean; inspector: boolean },
      tab: ui.sidePanel as string,
      tabs: [...document.querySelectorAll(`${side} [role="tab"]`)].map((tab) => `${tab.textContent}${tab.getAttribute('aria-selected') === 'true' ? ' (in front)' : ''}`),
      box: [cell.x, cell.y, cell.width, cell.height].map(Math.round),
      docks: Object.entries(ui.dock as Record<string, { open: boolean }>).flatMap(([view, dock]) => (dock.open ? [view] : [])),
    }
  }, SIDE)
/** The switch pressed where it stands, in either interface. */
async function switchTo(page: Page, shell: 'simple' | 'classic'): Promise<void> {
  await expect(page.locator(SWITCH)).toBeVisible()
  await press(page, page.locator(SWITCH))
  await (shell === 'simple' ? expect(page.locator('.app')).toHaveClass(/(^| )app--lean( |$)/) : expect(page.locator('.app')).not.toHaveClass(/(^| )app--lean( |$)/))
  // The simple UI's lines come a moment after a page's first switch (their folder is fetched then), and the classic bars stand until they do: what is pressed next is pressed on the lines.
  if (shell === 'simple') await expect(page.locator(PLACE)).toBeVisible()
  await settled(page)
}

test('the classic UI’s side panel is what it was (a guard): its tabs, its two parts together, the button at the drawing’s corner while it is away, and the whole panel back by Option+\; no head of a sheet stands there', async ({ page }) => {
  const errors = await opened(page, BUILD)
  await expect(page.locator(SIDE)).toBeVisible()
  const was = await classicSide(page)
  expect([was.panels, was.tab, was.tabs]).toEqual([{ layers: true, inspector: true }, 'design', ['Design (in front)', 'Agent']])
  await expect(page.locator(`${SIDE} .layers`)).toBeVisible()
  await expect(page.locator(`${SIDE} [data-testid="inspector"]`)).toBeVisible()
  await expect(page.locator(SHEET)).toHaveCount(0)
  await expect(page.locator(`${SIDE} [data-side-panel="hide"] button`)).toBeVisible()
  await page.keyboard.press('Alt+Backslash')
  await expect(page.locator(SIDE)).toBeHidden()
  await expect(page.locator(`${CORNER} button`)).toBeVisible()
  await page.keyboard.press('Alt+Backslash')
  await expect(page.locator(SIDE)).toBeVisible()
  expect(await classicSide(page)).toEqual(was)
  // The chat by its tab: the two parts stay under it, and Design by its tab brings them in front again.
  await press(page, page.locator('#side-tab-agent'))
  await expect(page.locator('#side-tab-agent')).toHaveAttribute('aria-selected', 'true')
  expect((await classicSide(page)).panels).toEqual({ layers: true, inspector: true })
  await press(page, page.locator('#side-tab-design'))
  expect(await classicSide(page)).toEqual(was)
  expect(errors).toEqual([])
})

test('there and back with pages asked for: the classic UI’s side panel, with what a person had put away, and every view’s panel under the drawing are what they were before the switch; and back in the simple UI each place is as it was left', async ({ page }) => {
  const errors = await opened(page, BUILD)
  // The classic UI's own, to be found again: the layers switched off by a person.
  await page.evaluate(() => window.__app.runCommand('view.panel.layers'))
  await expect(page.locator(`${SIDE} .layers`)).toHaveCount(0)
  const was = await classicSide(page)
  expect(was.panels).toEqual({ layers: false, inspector: true })

  await switchTo(page, 'simple')
  await nothingAtRight(page, 'after the switch')
  await byMore(page, MORE_ROWS.layers)
  await onePage(page, SHEET_NAMES.layers, 'Build')
  await goTo(page, 'observe')
  await nothingAtRight(page, 'Observe')
  await byMore(page, MORE_ROWS.worthALook)
  await onePage(page, NAMES.observe, 'Observe')
  // Things kept, too: the record in Observe, by its row; Layers in Build, by "Keep open"; and classic bars put on in Build.
  await byMore(page, THE_RECORD)
  await expect(page.locator(UNDER)).toBeVisible()
  await byMore(page, keepHere(PANEL_NAMES.observe))
  await goTo(page, 'build')
  await press(page, page.locator(KEEP))
  await expect(page.locator(KEEP)).toHaveAttribute('aria-pressed', 'true')
  await byMore(page, CLASSIC_BARS_HERE)
  await expect(page.locator(ZOOMS)).toHaveCount(7)

  await switchTo(page, 'classic')
  await expect(page.locator(SIDE)).toBeVisible()
  expect(await classicSide(page), 'the classic UI’s side panel and panels under the drawing').toEqual(was)

  await switchTo(page, 'simple')
  await onePage(page, SHEET_NAMES.layers, 'Build, back in the simple UI')
  await expect(page.locator(ZOOMS), 'Build’s classic bars, back in the simple UI').toHaveCount(7)
  await goTo(page, 'observe')
  await onePage(page, NAMES.observe, 'Observe, back in the simple UI')
  await expect(page.locator(UNDER), 'the kept record, back in the simple UI').toBeVisible()
  await expect(page.locator(VIEW_BAR), 'Observe has no classic bars').toHaveCount(0)
  expect(errors).toEqual([])
})

/** The words of what the app last said, at the right of the place line. */
const SAID = `${PLACE} [data-testid="lean-said"] .lean-said__words`
/** What the place line says at its right; null where nothing stands there. */
const lineSays = (page: Page): Promise<string | null> => page.locator(PLACE).evaluate((line) => line.querySelector('[data-testid="lean-said"] .lean-said__words')?.textContent ?? null)
const toolIs = (page: Page, tool: string) => page.waitForFunction((name) => window.__app.useUI.getState().tool === name, tool)
const noneSelected = (page: Page) => page.waitForFunction(() => window.__app.useUI.getState().selection.nodeIds.length === 0)
const runIsReady = (page: Page) => page.waitForFunction(() => window.__app.factory?.useRun?.getState().status === 'ready', null, { timeout: 30_000 })

test('Escape, rung by rung: in Observe with a shape pressed, the record and Properties open, the first press lets go of the shape, both stand and nothing is said; the next closes the record and the line says so; the next Properties; a tool that is let go is said, whichever tool it is, and inside a shape’s diagram the press is the way out, said by the shape’s name, before anything closes; in the classic UI the same road closes no panel and says nothing new', async ({ page }) => {
  // The classic UI first (a guard): a tool armed, a shape pressed, the record and the side panel open.
  const errors = await opened(page, `${BUILD}&view=observe`)
  await runIsReady(page)
  await pressShape(page, 'Dreaming')
  if (!(await page.evaluate(() => window.__app.useUI.getState().dock.observe.open as boolean))) await page.keyboard.press('y')
  await expect(page.locator(UNDER)).toBeVisible()
  await expect(page.locator(SIDE)).toBeVisible()
  await page.keyboard.press('c')
  await toolIs(page, 'connect')
  const saidInStore = (): Promise<string[]> => page.evaluate(() => (window.__app.useUI.getState().toasts as Array<{ message: string }>).map((toast) => toast.message))
  const saidInClassic = await saidInStore()
  for (let presses = 0; presses < 4; presses++) await page.keyboard.press('Escape')
  await toolIs(page, 'select')
  await noneSelected(page)
  await settled(page)
  await expect(page.locator(UNDER), 'the classic UI: the record').toBeVisible()
  await expect(page.locator(SIDE), 'the classic UI: the side panel').toBeVisible()
  expect((await saidInStore()).filter((message) => !saidInClassic.includes(message)), 'the classic UI: said anew').toEqual([])
  expect(errors).toEqual([])

  // The simple UI, by its address: Observe as it opens.
  errors.push(...(await opened(page, `${LEAN}&view=observe`)))
  await runIsReady(page)
  /** The record under the drawing and Properties at the right, each by its row of "More". */
  const withBoth = async (): Promise<void> => {
    await byMore(page, THE_RECORD)
    await expect(page.locator(UNDER)).toBeVisible()
    await byMore(page, MORE_ROWS.properties)
    await onePage(page, SHEET_NAMES.properties)
  }
  await pressShape(page, 'Dreaming')
  await withBoth()
  expect(await page.evaluate(() => window.__app.useUI.getState().selection.nodeIds.length), 'the shape is still pressed').toBe(1)
  const saidBefore = await lineSays(page)
  await page.keyboard.press('Escape')
  await noneSelected(page)
  await settled(page)
  await expect(page.locator(UNDER), 'the record, after the shape was let go').toBeVisible()
  await onePage(page, SHEET_NAMES.properties, 'after the shape was let go')
  expect(await lineSays(page), 'a shape that is let go says nothing').toBe(saidBefore)

  await page.keyboard.press('Escape')
  await expect(page.locator(UNDER)).toHaveCount(0)
  await expect(page.locator(SAID)).toHaveText(closedPanel(PANEL_NAMES.observe, undefined))
  await onePage(page, SHEET_NAMES.properties, 'after the record went')
  await page.keyboard.press('Escape')
  await nothingAtRight(page, 'after the page went')
  await expect(page.locator(SAID)).toHaveText(closedPanel(SHEET_NAMES.properties, await keyOf(page, 'view.panel.inspector')))

  // A tool other than Select. The Connector tool is put down by the stage itself, which keeps the key and tells Escape's door: one press goes back to Select, and says so by that tool's own title.
  await pressOrRun(page, 'tool.connect')
  await toolIs(page, 'connect')
  await page.keyboard.press('Escape')
  await toolIs(page, 'select')
  await settled(page)
  await expect(page.locator(SAID)).toHaveText(backTo(await titleOf(page, 'tool.select')))
  /** Properties opened by its row of "More" and closed by Escape, which the line says: what the next press says is then seen to be said anew (a sentence that still stands is not said a second time). */
  const propertiesClosedAnew = async (): Promise<void> => {
    await byMore(page, MORE_ROWS.properties)
    await onePage(page, SHEET_NAMES.properties)
    await page.keyboard.press('Escape')
    await nothingAtRight(page)
    await expect(page.locator(SAID)).toHaveText(closedPanel(SHEET_NAMES.properties, await keyOf(page, 'view.panel.inspector')))
  }
  // A shape armed to be placed, by Shift held at a press on its row of the list of shapes, is the stage's to put down too: with nothing placed, the same sentence.
  await propertiesClosedAnew()
  const shapes = (): Promise<number> => page.evaluate(() => Object.keys(window.__app.useDoc.getState().doc.nodes).length)
  const shapesBefore = await shapes()
  await page.locator('[data-testid="lean-tools"]').getByRole('button', { name: SHAPE, exact: true }).click()
  await page.keyboard.type('ai agent', { delay: 20 })
  const row = page.locator('.lean-shapes [role="option"]').first()
  await expect(row).toHaveAttribute('aria-selected', 'true')
  await row.click({ modifiers: ['Shift'] })
  await toolIs(page, 'place')
  await page.keyboard.press('Escape')
  await toolIs(page, 'select')
  await expect(page.locator(SAID)).toHaveText(backTo(await titleOf(page, 'tool.select')))
  expect(await shapes(), 'nothing was placed').toBe(shapesBefore)
  // A drag with the Select tool that Escape calls off is no tool put down: the shape stands where it stood and nothing is said.
  await propertiesClosedAnew()
  await viewAtRest(page)
  const dreaming = await shapeCalled(page, 'Dreaming')
  const standsAt = (): Promise<unknown> => page.evaluate((id) => window.__app.useDoc.getState().doc.nodes[id].position, dreaming)
  const stoodAt = await standsAt()
  const at = await shapeOnPage(page, dreaming)
  await page.mouse.move(at.x, at.y, { steps: 3 })
  await page.mouse.down()
  await page.mouse.move(at.x + 60, at.y + 40, { steps: 4 })
  expect(await standsAt(), 'the shape goes with the pointer').not.toEqual(stoodAt)
  await page.keyboard.press('Escape')
  await page.mouse.up()
  await settled(page)
  expect(await standsAt(), 'the drag was called off').toEqual(stoodAt)
  await expect(page.locator(SAID)).toHaveText(closedPanel(SHEET_NAMES.properties, await keyOf(page, 'view.panel.inspector')))
  // The press of that drag took the shape in hand: one more press lets go of it, and says nothing.
  await page.keyboard.press('Escape')
  await noneSelected(page)
  await settled(page)
  await expect(page.locator(SAID)).toHaveText(closedPanel(SHEET_NAMES.properties, await keyOf(page, 'view.panel.inspector')))
  // The Hand tool is the command's to put down: one press goes back to Select, and says so by that tool's own title.
  await pressOrRun(page, 'tool.hand')
  await toolIs(page, 'hand')
  await page.keyboard.press('Escape')
  await toolIs(page, 'select')
  await expect(page.locator(SAID)).toHaveText(backTo(await titleOf(page, 'tool.select')))

  // Inside a shape's diagram, with the record and Properties open: the press is the way out, and both stand.
  await pressShape(page, 'Review agent')
  await page.keyboard.press('ControlOrMeta+Enter')
  await expect(page.locator(`${PLACE} .lean-place__where`)).toHaveText(`${INSIDE} Review agent`)
  await viewAtRest(page)
  await withBoth()
  await page.keyboard.press('Escape')
  await expect(page.locator(`${PLACE} .lean-place__inside`)).toHaveCount(0)
  await expect(page.locator(SAID)).toHaveText(outOf('Review agent'))
  await viewAtRest(page)
  await expect(page.locator(UNDER), 'the record, after the way out').toBeVisible()
  await onePage(page, SHEET_NAMES.properties, 'after the way out')
  expect(errors).toEqual([])
})

/* ------------------------------------------------------------------ What a place keeps, and its classic bars */

/** The page loaded anew, as a person reloads it: the browser keeps what it kept, and the address still asks for the simple UI. */
async function reloaded(page: Page): Promise<void> {
  await page.reload()
  await page.waitForFunction(() => !!window.__app?.bridge?.root, null, { timeout: 75_000 })
  await viewsHaveSaid(page)
  await expect(page.locator(PLACE)).toBeVisible()
  await viewAtRest(page)
}
/** What this browser keeps under a key, as JSON. */
const keptUnder = (page: Page, key: string): Promise<unknown> => page.evaluate((name) => JSON.parse(window.localStorage.getItem(name) ?? 'null'), key)
/** Watches in the page, in every frame from before the page's own script runs, what stands at the right while the place line stands: for a page that starts. */
async function watchFromTheStart(page: Page): Promise<void> {
  await page.addInitScript(
    ([place, side, name]) => {
      const seen: string[] = []
      ;(window as unknown as { __start: string[] }).__start = seen
      const look = (): void => {
        const line = document.querySelector(place)
        const cell = document.querySelector(side)
        if (line !== null && line.getClientRects().length > 0) {
          const frame = cell !== null && cell.getClientRects().length > 0 ? (document.querySelector(name)?.textContent ?? '') : 'nothing'
          if (seen[seen.length - 1] !== frame) seen.push(frame)
        }
        requestAnimationFrame(look)
      }
      requestAnimationFrame(look)
    },
    [PLACE, SIDE, SHEET_NAME] as const,
  )
}
const seenFromTheStart = (page: Page): Promise<string[]> => page.evaluate(() => (window as unknown as { __start: string[] }).__start)
/** The panel under the drawing of a view, as the store has it. */
const panelOf = (page: Page, view: string): Promise<{ open: boolean; height: number }> => page.evaluate((name) => window.__app.useUI.getState().dock[name] as { open: boolean; height: number }, view)
/** How many of its steps the bar over a pressed shape has given up for room. */
const stepsTaken = (page: Page): Promise<number> => page.locator(BAR).evaluate((bar, steps) => steps.filter((step) => bar.getAttribute(`data-${step}`) === 'true').length, BAR_STEPS)
const lensNow = (page: Page): Promise<string> =>
  page.evaluate(() => {
    const ui = window.__app.useUI.getState()
    return ui.lens[ui.factoryView] as string
  })

test('kept: “Keep open” on Layers in Build is lit and the line says so; after a reload in Build Layers stands in every frame the place line stands in, and after one in Observe nothing is at the right; “Close” does not end it, and pressed again it ends; the record kept in Observe by its row of “More” stands after a reload there, 200 px tall, and not in Build; closed by its command it stands again after the next reload', async ({ page }) => {
  test.slow()
  await watchFromTheStart(page)
  const errors = await opened(page, LEAN)
  await byMore(page, MORE_ROWS.layers)
  await onePage(page, SHEET_NAMES.layers)
  const keep = page.locator(KEEP)
  await expect(keep).toHaveText(KEEP_OPEN)
  await expect(keep).toHaveAttribute('aria-pressed', 'false')
  await press(page, keep)
  await expect(keep).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator(SAID)).toHaveText(staysOpen(SHEET_NAMES.layers, NAMES.build))
  expect(await keptUnder(page, OPEN_KEY)).toEqual({ build: { side: 'layers' } })

  await reloaded(page)
  await onePage(page, SHEET_NAMES.layers, 'after a reload in Build')
  expect(await seenFromTheStart(page), 'what stood at the right in every frame of that page in which the place line stood').toEqual([SHEET_NAMES.layers])
  await expect(page.locator(KEEP)).toHaveAttribute('aria-pressed', 'true')

  // What Build keeps is Build's: a page that starts in Observe has nothing at its right; and Build, opened there for the first time, has Layers.
  await goTo(page, 'observe')
  await nothingAtRight(page, 'Observe')
  await reloaded(page)
  await inPlace(page, 'observe')
  await nothingAtRight(page, 'after a reload in Observe')
  expect(await seenFromTheStart(page)).toEqual(['nothing'])
  await goTo(page, 'build')
  await onePage(page, SHEET_NAMES.layers, 'Build, opened for the first time in that page')

  // "Close" does not end the keeping; "Keep open" pressed again does.
  await press(page, page.locator(SHEET_CLOSE))
  await nothingAtRight(page, 'after “Close”')
  await reloaded(page)
  await onePage(page, SHEET_NAMES.layers, 'after “Close” and a reload')
  await press(page, page.locator(KEEP))
  await expect(page.locator(KEEP)).toHaveAttribute('aria-pressed', 'false')
  await expect(page.locator(SAID)).toHaveText(noLongerKept(SHEET_NAMES.layers, NAMES.build))
  expect(await keptUnder(page, OPEN_KEY)).toEqual({})
  await reloaded(page)
  await nothingAtRight(page, 'let go, after a reload')

  // The record, kept in Observe by its row of "More", which is there while the record stands and ticked while it is kept.
  await goTo(page, 'observe')
  const keepsTheRecord = keepHere(PANEL_NAMES.observe)
  await openMore(page)
  await expect(row(page, keepsTheRecord)).toHaveCount(0)
  await closeList(page)
  await byMore(page, THE_RECORD)
  await expect(page.locator(UNDER)).toBeVisible()
  // The row stands directly under the record's own: a person looks for it there.
  await openMore(page)
  const wordsOfRows = (await holdsItsRows(page, 'observe', ', the record standing')).map((one) => one.words)
  expect(wordsOfRows[wordsOfRows.indexOf(THE_RECORD) + 1]).toBe(keepsTheRecord)
  await closeList(page)
  await byMore(page, keepsTheRecord)
  await expect(page.locator(SAID)).toHaveText(staysOpen(PANEL_NAMES.observe, NAMES.observe))
  expect((await rowOfMore(page, keepsTheRecord)).ticked).toBe('true')
  expect(await keptUnder(page, OPEN_KEY)).toEqual({ observe: { under: true } })
  await reloaded(page)
  await inPlace(page, 'observe')
  await expect(page.locator(UNDER), 'the record after a reload in Observe').toBeVisible()
  expect(await panelOf(page, 'observe')).toEqual({ open: true, height: 200 })
  await goTo(page, 'build')
  await expect(page.locator(UNDER), 'nothing under the drawing in Build').toHaveCount(0)
  await goTo(page, 'observe')
  await expect(page.locator(UNDER)).toBeVisible()
  await pressOrRun(page, 'factory.dock')
  await expect(page.locator(UNDER), 'closed by its command').toHaveCount(0)
  await reloaded(page)
  await expect(page.locator(UNDER), 'after its command and a reload').toBeVisible()
  expect(errors).toEqual([])
})

test('“Advanced bars here” in Build: the zoom bar’s seven and the stage’s pair stand in Build and not in Story, and the legend whole; the bar over a pressed shape has its longer forms; the line says so and the row is ticked; the top line holds its twelve; after a reload still; pressed again they go; and “Put the window back as it opens” ends it, with what was kept', async ({ page }) => {
  test.slow()
  const errors = await opened(page, LEAN)
  const inTop = (): Promise<number> => page.locator(TOP).evaluate((line) => [...line.querySelectorAll<HTMLElement>('button, [role="tab"]')].filter((one) => one.getClientRects().length > 0).length)
  expect(await inTop()).toBe(12)
  await expect(page.locator(VIEW_BAR)).toHaveCount(0)
  await expect(page.locator(LEGEND)).toHaveCount(0)
  // A pressed shape brings the bar and, in the tool line, its five words. The shape is one the stage has room over for the whole bar
  // (the stage is 544 px high under the row of the open diagrams' tabs and over the tool line): with the classic bars, below, that bar comes in its longer forms.
  const withRoom = 'Review agent'
  await pressShape(page, withRoom)
  await expect(page.locator(PRESSED_WORDS)).toHaveCount(5)
  await expect(page.locator(BAR)).toHaveCount(1)
  await page.keyboard.press('Escape')
  await noneSelected(page)

  await byMore(page, CLASSIC_BARS_HERE)
  await expect(page.locator(SAID)).toHaveText(classicBarsAre(true, NAMES.build))
  await expect(page.locator(ZOOMS)).toHaveCount(7)
  await expect(page.locator(STAGE_PAIR)).toHaveCount(2)
  await expect(page.locator(LEGEND)).toBeVisible()
  expect((await rowOfMore(page, CLASSIC_BARS_HERE)).ticked).toBe('true')
  expect(await inTop(), 'the top line with classic bars').toBe(12)
  expect(await keptUnder(page, BARS_KEY)).toEqual({ build: true })
  await pressShape(page, withRoom)
  await expect(page.locator(BAR)).toBeVisible()
  expect(await stepsTaken(page), 'the steps the bar over a pressed shape has given up').toBeLessThan(BAR_STEPS.length)
  await page.keyboard.press('Escape')
  await noneSelected(page)

  // In Build alone.
  await goTo(page, 'story')
  await expect(page.locator(VIEW_BAR)).toHaveCount(0)
  await expect(page.locator(LEGEND)).toHaveCount(0)
  expect((await rowOfMore(page, CLASSIC_BARS_HERE)).ticked).toBe('false')
  await goTo(page, 'build')
  await expect(page.locator(ZOOMS)).toHaveCount(7)
  await reloaded(page)
  await expect(page.locator(ZOOMS), 'after a reload').toHaveCount(7)
  await expect(page.locator(LEGEND), 'after a reload').toBeVisible()

  await byMore(page, CLASSIC_BARS_HERE)
  await expect(page.locator(SAID)).toHaveText(classicBarsAre(false, NAMES.build))
  await expect(page.locator(VIEW_BAR)).toHaveCount(0)
  await expect(page.locator(LEGEND)).toHaveCount(0)
  expect(await keptUnder(page, BARS_KEY)).toEqual({})

  // "Put the window back as it opens" ends classic bars, and what was kept.
  await byMore(page, CLASSIC_BARS_HERE)
  await expect(page.locator(ZOOMS)).toHaveCount(7)
  await byMore(page, MORE_ROWS.layers)
  await press(page, page.locator(KEEP))
  await expect(page.locator(KEEP)).toHaveAttribute('aria-pressed', 'true')
  await byList(page, 'view.windowBack')
  await expect(page.locator(VIEW_BAR)).toHaveCount(0)
  await nothingAtRight(page, 'after “Put the window back as it opens”')
  expect([await keptUnder(page, OPEN_KEY), await keptUnder(page, BARS_KEY)]).toEqual([{}, {}])
  await reloaded(page)
  await nothingAtRight(page, 'after a reload')
  await expect(page.locator(VIEW_BAR)).toHaveCount(0)
  expect(errors).toEqual([])
})

test('the zoom bar and the legend leave the drawing: no control of the view bar stands on it in any of the seven places or in Basic, and the legend stands where the shapes show something, so in Observe as it opens; inside “Review agent” the breadcrumb stands and “Rename this diagram” lays its field; “3D” in the foot line turns the view and lays no camera’s row; the key 9 in Build brings the legend, and round to nothing the legend goes and the line says so', async ({ page }) => {
  test.slow()
  const errors = await opened(page, LEAN)
  for (const place of [...PLACES, 'basic'] as const) {
    if (place !== 'build') await goTo(page, place)
    await expect(page.locator(VIEW_BAR), NAMES[place]).toHaveCount(0)
    const shows = place !== 'basic' && (await lensNow(page)) !== 'none'
    await expect(page.locator(LEGEND), `${NAMES[place]}: the legend`).toHaveCount(shows ? 1 : 0)
    if (place === 'observe') expect(shows, 'Observe’s shapes show something as it opens').toBe(true)
  }
  await backToBuild(page)

  // "3D" stands in the foot line and turns the view; the camera's row is the view bar's and is not drawn.
  const threeD = page.locator(`${FOOT} button[data-command="view.toggleMode"]`)
  await press(page, threeD)
  await page.waitForFunction(() => window.__app.useUI.getState().viewMode === '3d')
  await viewAtRest(page)
  await expect(page.locator(VIEW_BAR)).toHaveCount(0)
  await press(page, threeD)
  await page.waitForFunction(() => window.__app.useUI.getState().viewMode === '2d')
  await viewAtRest(page)

  // The key 9: the legend comes and names what the shapes show; round to nothing it goes, and the line says so.
  await pressTheDrawing(page)
  await page.keyboard.press('9')
  await expect(page.locator(LEGEND)).toBeVisible()
  const nothing = await titleOf(page, 'factory.lens.none')
  expect(await lineSays(page), 'with the legend there to say it the line says nothing of it').not.toBe(nothing)
  for (let steps = 0; steps < 20 && (await lensNow(page)) !== 'none'; steps += 1) {
    await page.keyboard.press('9')
    await settled(page)
  }
  await expect(page.locator(LEGEND)).toHaveCount(0)
  await expect(page.locator(SAID)).toHaveText(nothing)

  // Inside a shape's diagram the breadcrumb stands, and "Rename this diagram" lays its field there.
  await pressShape(page, 'Review agent')
  await page.keyboard.press('ControlOrMeta+Enter')
  await expect(page.locator(`${PLACE} .lean-place__where`)).toHaveText(`${INSIDE} Review agent`)
  await viewAtRest(page)
  await expect(page.locator(CRUMBS)).toBeVisible()
  await expect(page.locator(VIEW_BAR)).toHaveCount(0)
  await byList(page, 'diagram.rename')
  await expect(page.locator(`${CRUMBS} input`)).toBeFocused()
  await page.keyboard.press('Escape')
  expect(errors).toEqual([])
})

test('the fits: at 1280 x 720 at the four sizes of the text and at 1024 x 640 at three, the sheet’s head holds the page’s name, “Keep open” and “Close” whole, one after the other inside the sheet; and Observe’s list of “More” with the record standing stands inside the window', async ({ page }) => {
  test.slow()
  const errors = await opened(page, LEAN)
  const SIZES = [
    [1280, 720, '100'],
    [1280, 720, '115'],
    [1280, 720, '130'],
    [1280, 720, '150'],
    [1024, 640, '100'],
    [1024, 640, '115'],
    [1024, 640, '130'],
  ] as const
  /** Whether a button's words are whole: none of them is cut at its sides. */
  const whole = (on: Locator): Promise<boolean> => on.evaluate((one) => one.scrollWidth <= one.clientWidth + 1)
  for (const [width, height, text] of SIZES) {
    const where = `${width} px at ${text} per cent`
    await page.setViewportSize({ width, height })
    await page.evaluate(([key, size]) => (size === '100' ? window.localStorage.removeItem(key) : window.localStorage.setItem(key, JSON.stringify({ step: size }))), ['superglass.textSize', text] as const)
    await reloaded(page)
    if ((await page.evaluate(() => window.__app.useUI.getState().factoryView as string)) !== 'build') await goTo(page, 'build')

    await byMore(page, MORE_ROWS.layers)
    await onePage(page, SHEET_NAMES.layers, where)
    const [sheet, name, keep, close] = await Promise.all([SHEET, SHEET_NAME, KEEP, SHEET_CLOSE].map((one) => box(page.locator(one))))
    const right = (one: number[]): number => one[0] + one[2]
    expect([name[0] >= sheet[0], right(name) <= keep[0] + 0.5, right(keep) <= close[0] + 0.5, right(close) <= right(sheet) + 0.5], `${where}: the name, “Keep open” and “Close”, one after the other inside the sheet: ${JSON.stringify([sheet, name, keep, close])}`).toEqual([true, true, true, true])
    expect([await whole(page.locator(KEEP)), await whole(page.locator(SHEET_CLOSE))], `${where}: the two buttons’ words, whole`).toEqual([true, true])
    await press(page, page.locator(SHEET_CLOSE))
    await nothingAtRight(page, where)

    await goTo(page, 'observe')
    await byMore(page, THE_RECORD)
    await expect(page.locator(UNDER)).toBeVisible()
    await openMore(page)
    const list = await box(page.locator(LIST).first())
    expect([list[0] >= 0, list[1] >= 0, right(list) <= width + 0.5, list[1] + list[3] <= height + 0.5], `${where}: Observe’s list inside the window: ${JSON.stringify(list)}`).toEqual([true, true, true, true])
    const rows = (await listSeen(page)).rows.map((one) => one.words)
    expect([rows[rows.indexOf(THE_RECORD) + 1], rows.at(-1)], `${where}: the row under “The record”, and the list’s last row`).toEqual([keepHere(PANEL_NAMES.observe), CLASSIC_BARS_HERE])
    await closeList(page)
    await pressOrRun(page, 'factory.dock')
    await expect(page.locator(UNDER)).toHaveCount(0)
  }
  expect(errors).toEqual([])
})

/**
 * The requests of the simple UI's folder: counted and let through, each held back `held` ms first where a slow
 * link is stood in. A file is the folder's by its address on the development server, by what it holds on a
 * built copy (the place line's words, the top line's class).
 */
async function folderAsked(page: Page, held = 0): Promise<string[]> {
  const seen: string[] = []
  const slowLink = async (): Promise<void> => {
    if (held > 0) await new Promise((done) => setTimeout(done, held))
  }
  await page.route(/\.(js|css|ts|tsx)(\?.*)?$/, async (route) => {
    const url = route.request().url()
    if (/\/src\/ui\/lean\//.test(url)) {
      seen.push(url)
      await slowLink()
      return route.continue()
    }
    if (!/\/assets\//.test(url)) return route.continue()
    const response = await route.fetch()
    const body = await response.text()
    if (!body.includes(PLACE_SAYS.observe) && !body.includes('.lean-top')) return route.fulfill({ response })
    seen.push(url)
    await slowLink()
    return route.fulfill({ response })
  })
  return seen
}

test('a lesson, and the first download (a guard): a tutorial’s page in a browser that keeps the simple UI, a kept page, a kept panel and classic bars is the classic UI’s, with its zoom bar and no sheet; it asks for no file of the simple UI’s folder and holds none of the simple UI’s own commands; and the page that starts after it finds the simple UI’s keys as they were', async ({ page }) => {
  const seen = await folderAsked(page)
  const errors = await opened(page, BUILD)
  expect(seen, 'a page in the classic UI').toEqual([])
  const KEPT = { 'superglass.shell': 'lean', [OPEN_KEY]: '{"build":{"side":"layers","under":true}}', [BARS_KEY]: '{"story":true}' }
  await page.evaluate((kept) => {
    for (const [key, value] of Object.entries(kept)) window.localStorage.setItem(key, value)
  }, KEPT)
  await page.goto('/?tutorial=firstSteps')
  await page.waitForFunction(() => !!window.__app?.bridge?.root, null, { timeout: 75_000 })
  await viewsHaveSaid(page)
  // A lesson that arrives closes every dialog: the page is read only once the lesson stands.
  await expect(page.locator('[data-tutorial-card="firstSteps"]')).toHaveAttribute('data-phase', 'task')
  await viewAtRest(page)
  await expect(page.locator('.app')).not.toHaveClass(/(^| )app--lean( |$)/)
  await expect(page.locator(SHEET)).toHaveCount(0)
  await expect(page.locator(ZOOMS)).toHaveCount(7)
  expect(seen, 'a tutorial’s page').toEqual([])
  expect((await commandIds(page)).filter((id) => id.startsWith('view.shell.')), 'the simple UI’s own commands in a lesson’s list').toEqual(['view.shell.full', 'view.shell.lean'])
  // A lesson's page serves the keys that begin "superglass." from a map of its own: what the browser itself keeps is read in the page that starts after it.
  await page.goto(`/?${BUILD}`)
  await page.waitForFunction(() => !!window.__app?.bridge?.root, null, { timeout: 75_000 })
  expect(await page.evaluate((keys) => keys.map((key) => window.localStorage.getItem(key)), Object.keys(KEPT)), 'what the browser keeps for the simple UI, after the lesson').toEqual(Object.values(KEPT))
  expect(errors).toEqual([])
})

/* ------------------------------------------------------------------ The first switch on a slow link */

/** The picker of the scenario: the classic strip's until the simple UI's lines stand, the place line's after. */
const SCENARIO = '[data-testid="scenario-picker"] button'
/** The simple UI's folder has come: its own commands are registered as it starts. */
const folderHasCome = (page: Page) => page.waitForFunction(() => (window.__app.allCommands() as Array<{ id: string }>).some((command) => command.id === 'view.shell.keepSide'))

test('the first switch on a slow link: with the simple UI’s folder held back 800 ms, a menu of the classic strip that is opened meanwhile stays open when the folder has come, its row can be pressed, and the two lines stand once it has closed; with no menu open the lines come as the folder does', async ({ page }) => {
  const errors = await opened(page, BUILD)
  const held = await folderAsked(page, 800)
  await press(page, page.locator(SWITCH))
  await expect(page.locator('.app')).toHaveClass(/(^| )app--lean( |$)/)
  // The folder is on its way and the classic strip stands on: its picker's menu is opened.
  await press(page, page.locator(`.app__strip ${SCENARIO}`))
  await expect(page.locator(LIST)).toBeVisible()
  const other = page.locator(LIST).locator('.k-menu__item').nth(1)
  const scenario = await other.locator('.k-menu__label').innerText()
  // The folder has come: the menu stands, and the lines wait for it.
  await folderHasCome(page)
  await settled(page)
  expect(held.length, 'the folder’s files were held back').toBeGreaterThan(0)
  await expect(page.locator(LIST), 'the menu, once the folder has come').toBeVisible()
  await expect(page.locator(TOP), 'the top line, while the menu is open').toHaveCount(0)
  // Its row is pressed: the scenario is that one, the menu has closed, and the two lines stand with the foot line.
  await press(page, other)
  await expect(page.locator(LIST)).toHaveCount(0)
  await expect(page.locator(TOP)).toBeVisible()
  await expect(page.locator(FOOT)).toBeVisible()
  // Build's place line draws no picker: the scenario in hand is asked of the app.
  await expect.poll(() => page.evaluate(() => window.__app.factory.openScenario().name as string)).toBe(scenario)

  // With no menu open: back in the classic UI the page is loaded anew, and at its first switch the lines stand as the folder has come.
  await press(page, page.locator(SWITCH))
  await expect(page.locator('.app')).not.toHaveClass(/(^| )app--lean( |$)/)
  await page.reload()
  await page.waitForFunction(() => !!window.__app?.bridge?.root, null, { timeout: 75_000 })
  await viewsHaveSaid(page)
  await viewAtRest(page)
  await expect(page.locator(TOP)).toHaveCount(0)
  await press(page, page.locator(SWITCH))
  await folderHasCome(page)
  await expect(page.locator(TOP)).toBeVisible()
  await expect(page.locator(PLACE)).toBeVisible()
  expect(errors).toEqual([])
})

/* ------------------------------------------------------------------ A tab of the side panel, named by what the simple UI shows in its place */

/** The second line of a command's row in the list of commands, found by its whole title. */
async function secondLineOf(page: Page, command: string): Promise<string> {
  await typed(page, await titleOf(page, command))
  const row = page.locator(ROWS_OF_COMMANDS).first()
  await expect(row).toHaveAttribute('data-command', command)
  const says = await row.locator('.palette__hint').innerText()
  await page.keyboard.press('Escape')
  await expect(page.locator(ROWS_OF_COMMANDS)).toHaveCount(0)
  return says
}
/** The last line of the tab “Look” of the Settings dialog, which is opened by the list of commands, taken to that tab by keys and closed again. */
async function settingsSay(page: Page): Promise<string> {
  await byList(page, 'file.settings')
  await toSettingsTab(page, 'Look')
  const says = await dialog(page).locator('[role="tabpanel"]:not([hidden]) > :last-child').innerText()
  await page.keyboard.press('Escape')
  await expect(dialog(page)).toHaveCount(0)
  return says
}

test('a tab of the side panel is named by what the simple UI shows in its place: in the simple UI the list of commands says “the chat” under “Chat with an agent” and “Properties” under “More canvas properties…”, and the Settings dialog says “Properties”; after the switch back the classic UI reads its own letters in all three', async ({ page }) => {
  const errors = await opened(page, LEAN)
  const three = async (): Promise<string[]> => [await secondLineOf(page, 'agent.chat'), await secondLineOf(page, 'view.canvas'), await settingsSay(page)]
  expect(await three(), 'the simple UI').toEqual([
    'Opens the chat, ready to type. Again puts it away',
    `Grid size, shadows, labels and the icon set, in ${SHEET_NAMES.properties}`,
    DRAWINGS_OWN_LOOK.replace('the Design tab', SHEET_NAMES.properties),
  ])
  await switchTo(page, 'classic')
  expect(await three(), 'the classic UI').toEqual(['Opens the Agent tab, ready to type. Again for Design', 'Grid size, shadows, labels and the icon set, in the Design tab', DRAWINGS_OWN_LOOK])
  expect(DRAWINGS_OWN_LOOK).toContain('the Design tab')
  expect(errors).toEqual([])
})

/** What draws a button's frame at rest, as the browser computed it: the border, its corner, the ground, the ink, the weight of the letters, the height. */
const frameOf = (button: Locator): Promise<string[]> =>
  button.evaluate((element) => {
    const style = getComputedStyle(element)
    return [style.borderTopWidth, style.borderTopStyle, style.borderTopColor, style.borderRadius, style.backgroundColor, style.color, style.fontWeight, style.height]
  })

test('“More” is drawn as the button it is: at rest, in each of the seven places and in Basic, it wears the frame that the way back of the foot line wears, and after its word the “v” of a button that opens a list; its word is whole', async ({ page }) => {
  const errors = await opened(page, LEAN)
  const classic = await frameOf(page.locator(SWITCH))
  expect(classic.slice(0, 2), 'the foot line’s button has a frame').toEqual(['1px', 'solid'])
  for (const place of [...PLACES, 'basic'] as const) {
    if (place !== 'build') await goTo(page, place)
    const more = page.locator(MORE_BUTTON)
    expect(await frameOf(more), place).toEqual(classic)
    const v = await more.evaluate((element) => {
      const after = getComputedStyle(element, '::after')
      return [after.content !== 'none', parseFloat(after.width) > 0, parseFloat(after.borderBottomWidth) > 0, parseFloat(after.borderRightWidth) > 0]
    })
    expect(v, `${place}: the “v”`).toEqual([true, true, true, true])
    await expect(more, place).toHaveText(MORE)
    // Whole: nothing of the button lies outside the place line.
    const [line, button] = await Promise.all([page.locator(PLACE).boundingBox(), more.boundingBox()])
    expect(button!.x + button!.width, place).toBeLessThanOrEqual(line!.x + line!.width)
  }
  expect(errors).toEqual([])
})

test('the layers’ page says “Layers” once: under the sheet’s head the layers draw no title row of their own, and the two buttons that add a layer end the row of “All 4 layers”, where a press on one adds a layer; in 3D they follow “Sheet sliders” in that row; in the classic UI the layers keep their title row with the two buttons in it (a guard)', async ({ page }) => {
  const ADD = '[data-layers="add-above"], [data-layers="add-below"]'
  const pane = page.locator(`${SIDE} .layers`)
  /** How often a person reads "Layers" as a name at the right: in the sheet's head, and in the pane's own title row. */
  const saysLayers = (): Promise<number> =>
    page.locator(SIDE).evaluate((side, word) => [...side.querySelectorAll('.lean-sheet__name, .k-section__title')].filter((one) => one.textContent === word && one.getClientRects().length > 0).length, SHEET_NAMES.layers)
  /** Whether each of the two buttons lies whole inside the list's first row; and what that row holds, from its left. */
  const firstRow = async (): Promise<{ inside: boolean[]; holds: string[] }> => {
    const row = await box(pane.locator('[data-layers="tick-all"]'))
    const boxes = await pane.locator(ADD).evaluateAll((all) => all.map((one) => one.getBoundingClientRect()).map((b) => [b.x, b.y, b.width, b.height]))
    const holds = await pane.locator('[data-layers="tick-all"]').evaluate((first) =>
      [...first.querySelectorAll<HTMLElement>('input, button')].sort((a, b) => a.getBoundingClientRect().x - b.getBoundingClientRect().x).map((one) => one.getAttribute('data-layers') ?? one.tagName.toLowerCase()),
    )
    return { inside: boxes.map(([x, y, width, height]) => x >= row[0] - 0.5 && y >= row[1] - 0.5 && x + width <= row[0] + row[2] + 0.5 && y + height <= row[1] + row[3] + 0.5), holds }
  }
  const errors = await opened(page, LEAN)
  await byMore(page, MORE_ROWS.layers)
  await onePage(page, SHEET_NAMES.layers)
  expect(await saysLayers(), 'the simple UI').toBe(1)
  await expect(pane.locator(ADD)).toHaveCount(2)
  expect(await firstRow(), 'flat').toEqual({ inside: [true, true], holds: ['input', 'add-above', 'add-below'] })
  const layers = (): Promise<number> => page.evaluate(() => (window.__app.useDoc.getState().doc.layers as unknown[]).length)
  const had = await layers()
  await press(page, pane.locator('[data-layers="add-above"]'))
  expect(await layers()).toBe(had + 1)
  await page.keyboard.press('ControlOrMeta+z')
  expect(await layers()).toBe(had)

  errors.push(...(await opened(page, LEAN.replace('mode=2d', 'mode=3d'))))
  await byMore(page, MORE_ROWS.layers)
  await onePage(page, SHEET_NAMES.layers)
  expect(await saysLayers(), 'the simple UI, in 3D').toBe(1)
  expect(await firstRow(), 'in 3D').toEqual({ inside: [true, true], holds: ['input', 'sheet-sliders', 'add-above', 'add-below'] })
  // At the largest text the three do not stand whole in one row: the two take a second line of that row, and lie on no layer's row.
  await page.evaluate((key) => window.localStorage.setItem(key, JSON.stringify({ step: '150' })), 'superglass.textSize')
  errors.push(...(await opened(page, LEAN.replace('mode=2d', 'mode=3d'))))
  await byMore(page, MORE_ROWS.layers)
  await onePage(page, SHEET_NAMES.layers)
  expect((await firstRow()).inside, 'in 3D at the largest text').toEqual([true, true])
  await page.evaluate((key) => window.localStorage.removeItem(key), 'superglass.textSize')

  // The classic UI, as it opens: the title row stands, the two buttons in it and none in the list's first row.
  errors.push(...(await opened(page, BUILD)))
  await expect(pane.locator('.k-section__head .k-section__title')).toHaveText(SHEET_NAMES.layers)
  await expect(pane.locator('.k-section__head').locator(ADD)).toHaveCount(2)
  await expect(pane.locator('[data-layers="tick-all"]').locator(ADD)).toHaveCount(0)
  expect(errors).toEqual([])
})

test('“Shapes show” is a row of “More” in Build as in the six other places: Build’s list has twelve rows as it opens; the row’s list holds the lenses and the step to the next one, and no row of teams; a lens chosen there is what the shapes show; “Set the team…” and the lanes by team stand in Build’s “Teams, lanes, a diagram inside”', async ({ page }) => {
  const errors = await opened(page, LEAN)
  const SHOW = 'Shapes show'
  await openMore(page)
  const scenario = await page.evaluate(() => window.__app.factory.openScenario().name as string)
  expect((await holdsItsRows(page, 'build')).map((one) => one.words)).toEqual([MORE_ROWS.layers, MORE_ROWS.properties, scenarioIs(scenario), MORE_ROWS.teams, MORE_ROWS.notes, MORE_ROWS.grid, MORE_ROWS.check, MORE_ROWS.basic, SHOW, MORE_ROWS.iconSet, `Help for ${NAMES.build}`, CLASSIC_BARS_HERE])
  await press(page, row(page, SHOW))
  await expect(page.locator(LIST).nth(1)).toBeVisible()
  const lenses = (await listSeen(page, 1)).rows
  // Thirteen lenses and the step to the next one: the lenses' own fourteen, and nothing else.
  expect(lenses.map((one) => one.command).filter((id) => !id?.startsWith('factory.lens.'))).toEqual([])
  expect([lenses.length, lenses.at(-1)?.command]).toEqual([14, 'factory.lens.next'])
  const ofTeams = ['teams.set', 'arrange.lanes.team', 'arrange.lanes.back']
  const titles = await Promise.all(ofTeams.map((id) => titleOf(page, id)))
  expect(lenses.map((one) => one.words).filter((words) => titles.includes(words))).toEqual([])
  // A lens that can be chosen now and is not the one in use: chosen, it is what the shapes show.
  const pick = lenses.find((one) => !one.grey && one.ticked !== 'true' && one.command !== 'factory.lens.next')!
  await press(page, page.locator(LIST).nth(1).locator(`.k-menu__item[data-menu-command="${pick.command}"]`))
  await expect(page.locator(LIST)).toHaveCount(0)
  expect(await lensNow(page)).toBe(pick.command!.replace('factory.lens.', ''))
  await expect(page.locator(LEGEND)).toBeVisible()
  // The six other places have the same row, in the same place of their list: after their own rows, before the lesson.
  for (const place of PLACES.filter((one) => one !== 'build')) {
    await goTo(page, place)
    await openMore(page)
    const words = (await holdsItsRows(page, place)).map((one) => one.words)
    expect(words.indexOf(SHOW), place).toBeGreaterThan(1)
    await closeList(page)
  }
  // The rows of teams are where teams are worked on: Build's small list.
  await goTo(page, 'build')
  await openMore(page)
  await press(page, row(page, MORE_ROWS.teams))
  await expect(page.locator(LIST).nth(1)).toBeVisible()
  expect((await listSeen(page, 1)).rows.map((one) => one.command).slice(0, 2)).toEqual(ofTeams.slice(0, 2))
  await page.keyboard.press('Escape')
  await closeList(page)
  expect(errors).toEqual([])
})

test('one name for a place’s own page: in Observe, Story, Simulate and Bottleneck the third row of “More” begins with the name that the head of the page it opens says, and says its part after it; and the sentence of the classic bars says how they go again, by the row’s own name', async ({ page }) => {
  const errors = await opened(page, LEAN)
  for (const place of ['observe', 'story', 'simulate', 'bottleneck'] as const) {
    await goTo(page, place)
    await openMore(page)
    const third = (await listSeen(page)).rows[2]
    await press(page, row(page, third.words))
    await expect(page.locator(LIST)).toHaveCount(0)
    await expect(page.locator(SHEET_NAME), place).toHaveText(NAMES[place])
    expect(third.words, place).toMatch(new RegExp(`^${NAMES[place]}: [a-z]`))
    await press(page, page.locator(SHEET_CLOSE))
    await nothingAtRight(page, place)
  }
  await goTo(page, 'build')
  await byMore(page, CLASSIC_BARS_HERE)
  const says = await page.locator(SAID).innerText()
  expect(says).toBe(classicBarsAre(true, NAMES.build))
  expect([says.includes(`“${CLASSIC_BARS_HERE}”`), says.includes(MORE), says.length <= 80]).toEqual([true, true, true])
  await byMore(page, CLASSIC_BARS_HERE)
  await expect(page.locator(SAID)).toHaveText(classicBarsAre(false, NAMES.build))
  expect(errors).toEqual([])
})

test('the warning’s sign of “Said earlier” stands off its words: with errors that were not read the button wears the sign before its words, and between the two lies a gap of no less than a quarter of the sign’s width', async ({ page }) => {
  const errors = await opened(page, LEAN)
  // Three errors in one turn: the last stands at the line's right, the two before it could not be read.
  await page.evaluate(() => {
    for (const n of [1, 2, 3]) window.__app.useUI.getState().toast(`The file “notes-${n}.txt” could not be opened.`, 'error')
  })
  await expect(page.locator(EARLIER)).toHaveAttribute('data-unread', 'error')
  await expect(page.locator(EARLIER)).toHaveText(new RegExp(`^${SAID_EARLIER} \\d+$`))
  const [gap, sign] = await page.locator(EARLIER).evaluate((button) => {
    const picture = button.querySelector('svg')!.getBoundingClientRect()
    const words = [...button.querySelectorAll('*')].flatMap((one) => [...one.childNodes]).find((node) => node.nodeType === Node.TEXT_NODE && (node.textContent ?? '').trim() !== '')!
    const first = document.createRange()
    first.setStart(words, 0)
    first.setEnd(words, 1)
    return [first.getBoundingClientRect().left - picture.right, picture.width]
  })
  expect(sign).toBeGreaterThan(0)
  expect(gap, `the gap after a sign ${sign} px wide`).toBeGreaterThanOrEqual(sign / 4)
  expect(errors).toEqual([])
})

test('“Extensions” is in Basic as in AI factory: in the simple UI and in the classic UI, in Basic, the list of commands finds it, Return opens the dialog, and File has its row', async ({ page }) => {
  for (const [where, query] of [['the simple UI', `${BUILD}&app=basic&shell=lean`], ['the classic UI', `${BUILD}&app=basic`]] as const) {
    const errors = await opened(page, query)
    await inPlace(page, 'basic')
    await typed(page, 'Extensions')
    await page.keyboard.press('Enter')
    await expect(dialog(page), where).toBeVisible()
    expect(await page.evaluate(() => window.__app.useUI.getState().dialog), where).toBe('extensions')
    await page.keyboard.press('Escape')
    await expect(dialog(page), where).toHaveCount(0)
    // File's row: under "Menu" in the simple UI, in the bar's own menu in the classic UI.
    if (query.includes('shell=lean')) {
      await page.locator(`${TOP} .lean-top__menu`).click()
      await page.getByRole('menuitem', { name: 'File', exact: true }).hover()
    } else await page.locator('[data-menu="file"]').click()
    await expect(page.locator(`${LIST} .k-menu__item[data-menu-command="extend.manage"]`), where).toBeVisible()
    await page.keyboard.press('Escape')
    await page.keyboard.press('Escape')
    expect(errors, where).toEqual([])
  }
})

test('the two commands that find a shape by its name are in Basic as in AI factory: in the simple UI and in the classic UI, in Basic, the list of commands finds each by its title and Return opens its dialog, the one that connects with one shape selected', async ({ page }) => {
  const open = () => page.evaluate(() => window.__app.useUI.getState().dialog)
  for (const [where, query] of [['the simple UI', `${BUILD}&app=basic&shell=lean`], ['the classic UI', `${BUILD}&app=basic`]] as const) {
    const errors = await opened(page, query)
    await inPlace(page, 'basic')
    for (const [command, asks, select] of [['select.byName', 'shapeByName', false], ['insert.connectTo', 'connectTo', true]] as const) {
      if (select) await pressShape(page, 'Review agent')
      await typed(page, await titleOf(page, command))
      await page.keyboard.press('Enter')
      await expect.poll(open, `${where}, ${command}`).toBe(asks)
      await expect(page.getByRole('dialog'), `${where}, ${command}`).toBeVisible()
      await page.keyboard.press('Escape')
      await expect.poll(open, `${where}, ${command}`).toBeNull()
    }
    expect(errors, where).toEqual([])
  }
})
