import { expect, test } from '@playwright/test'
import type { Locator, Page, Route } from '@playwright/test'
import { CONNECTIONS_WHOSE, copyLineName, LOOK, LOOK_AGAIN, NO_SERVER_HERE, RUN_THESE, TRIAL_SAYS, TRY_WHAT } from '../src/ui/settings/connectionsWords.ts'
import { TEXT_STEPS } from '../src/ui/settings/textSizeChoice.ts'
import { openApp, pressIsOver, servedByTheServer, sideTab, toSettingsTab } from './helpers.ts'

/*
 * The part "Connections" of Settings, with a real pointer and real keys: that opening Settings asks the server
 * for no agent, what the part says by what a look found, and that its three lists and the chat's header are one
 * choice. The browser tests run on the development server and start no server of the app: its answers are stood
 * in for here, as e2e/agent-chats.spec.ts stands them in, with the agents a test names, a count of how often
 * their list was asked for, and a switch for a server that is not there. No agent's program is started. The page
 * is handed out with the server's mark, as that server would hand it out: so the file holds against a build on
 * plain hosting too, where a page without the mark asks for no server.
 */

const DIAGRAM = { id: 'ticket-line', name: 'Ticket to merged pull request' }

interface Listed {
  id: string
  name: string
  installed: boolean
  note?: string
  how?: { install?: string; login?: string }
  models?: { id: string; name: string }[]
  efforts?: { id: string; name: string }[]
}

const FIRST: Listed = {
  id: 'stand-in',
  name: 'Stand-in agent',
  installed: true,
  models: [
    { id: 'quick', name: 'Quick' },
    { id: 'careful', name: 'Careful' },
  ],
  efforts: [{ id: 'high', name: 'High' }],
}
const SECOND: Listed = { id: 'second', name: 'Second stand-in', installed: true }
const AWAY: Listed = { id: 'away', name: 'Agent that is away', installed: false, note: 'It is not on this computer: install it, then look again.' }
// A made-up agent with made-up lines: the lines of a real one stand where the server declares them.
const FAR: Listed = { id: 'far', name: 'Far agent', installed: false, note: 'Install Far agent, then sign in to it.', how: { install: 'fetch-agent --get faraway', login: 'faraway hello' } }

interface StandIn {
  /** False: nothing answers under /api, as with no server behind the page. */
  there: boolean
  /** The agents the server lists, the first its default. */
  agents: Listed[]
  /** How often the list of agents was asked for, and how often with the word that has the server look anew. */
  asks: number
  anew: number
}

/** The door of trials of a stand-in server: what it answers the next trial with, and every POST that reached it, with the id, the body and the query that it came with. */
interface TrialDoor {
  answer: { status: number; body: unknown }
  posts: { id: string; body: string | null; query: string }[]
}

/**
 * Stands in for the app's server: on every address under /api its list of agents and a workspace that takes the diagram the page saves into it, and its mark in the page.
 * With `trials` its list says that it tries agents, and a POST to the door of trials is counted and answered with what the case laid there.
 */
async function standInServer(page: Page, agents: Listed[], trials?: TrialDoor): Promise<StandIn> {
  const server: StandIn = { there: true, agents, asks: 0, anew: 0 }
  const diagrams = new Map<string, { document: unknown; revision: number }>()

  const diagramAsked = (route: Route, id: string, rest: string): Promise<void> | void => {
    const held = diagrams.get(id)
    const method = route.request().method()
    if (!held) return route.fulfill({ status: 404, json: { error: `There is no diagram called "${id}" in the workspace.` } })
    // The diagram's own stream says nothing in these tests: it stays open, as a quiet server's does.
    if (rest === '/events') return
    if (method === 'PUT' && rest === '') {
      held.document = route.request().postDataJSON()
      held.revision += 1
      return route.fulfill({ json: { id, revision: held.revision } })
    }
    if (method === 'PUT') return route.fulfill({ json: { ok: true } })
    return route.fulfill({ json: { id, name: DIAGRAM.name, document: held.document, revision: held.revision } })
  }

  await page.route(
    (url) => url.pathname.startsWith('/api/'),
    (route) => {
      const { pathname, searchParams } = new URL(route.request().url())
      const method = route.request().method()
      if (!server.there) return route.abort('connectionrefused')
      if (pathname === '/api/health') return route.fulfill({ json: { ok: true, name: 'arch3d', api: 1 } })
      if (pathname === '/api/agent/harnesses') {
        server.asks += 1
        if (searchParams.has('refresh')) server.anew += 1
        return route.fulfill({ json: { default: server.agents[0]?.id ?? '', harnesses: server.agents, keepsChats: true, ...(trials ? { trial: true } : {}) } })
      }
      const tried = trials && method === 'POST' ? /^\/api\/agent\/harnesses\/([^/]+)\/trial$/.exec(pathname) : null
      if (trials && tried) {
        trials.posts.push({ id: decodeURIComponent(tried[1]), body: route.request().postData(), query: new URL(route.request().url()).search })
        return route.fulfill({ status: trials.answer.status, json: trials.answer.body })
      }
      if (pathname === '/api/agent/chats') return route.fulfill({ json: { chats: [], most: 200, folder: '/work/.chats' } })
      if (pathname === '/api/diagrams' && method === 'POST') {
        diagrams.set(DIAGRAM.id, { document: route.request().postDataJSON(), revision: 1 })
        return route.fulfill({ status: 201, json: { id: DIAGRAM.id, revision: 1 } })
      }
      if (pathname === '/api/diagrams') return route.fulfill({ json: { diagrams: [...diagrams.keys()].map((id) => ({ id, name: DIAGRAM.name })) } })
      const diagram = /^\/api\/diagrams\/([^/]+)(\/.*)?$/.exec(pathname)
      if (diagram) return diagramAsked(route, decodeURIComponent(diagram[1]), diagram[2] ?? '')
      const chat = /^\/api\/agent\/chats\/([^/]+)(\/.*)?$/.exec(pathname)
      if (chat && chat[2] === '/events') return route.fulfill({ contentType: 'text/event-stream', body: `event: hello\ndata: ${JSON.stringify({ chatId: decodeURIComponent(chat[1]), running: null, turns: 0 })}\n\n` })
      if (chat) return route.fulfill({ status: 404, json: { error: 'The server knows no such chat.' } })
      return route.fulfill({ status: 404, json: { error: `The stand-in server has no ${method} ${pathname}.` } })
    },
  )
  // The page itself, as the app's server hands it out: with the server's mark in its head (server/static.ts). A page
  // on plain hosting carries none and asks for no server by itself: against a build the part's look would find nothing.
  await servedByTheServer(page)
  return server
}

const part = (page: Page): Locator => page.locator('section[data-settings-part="connections"]')
const row = (page: Page, name: string): Locator => part(page).getByRole('combobox', { name: new RegExp(`^${name}\\b`) })
/** What the part's three lists show, top to bottom. */
const shown = (page: Page): Promise<string[]> => part(page).locator('.k-select__value').allTextContents()
/** The lines of the part under its first: what a look found where the lists do not say it, then the server's note of the agent in use. */
const lines = async (page: Page): Promise<string[]> => (await part(page).locator('.settings__flag-whose').allTextContents()).slice(1)
/** What the chat's header shows in one of its three lists. */
const inHeader = (page: Page, which: string): Locator => page.locator(`[data-agent-setting="${which}"] .k-select__value`)

/** Whether the dialog stands whole in the window and in its middle, and whether its body holds more than its width, which it would scroll sideways. */
const dialogStands = (page: Page): Promise<{ inWindow: boolean; inTheMiddle: boolean; scrollsSideways: boolean }> =>
  page.evaluate(() => {
    const box = document.querySelector('.k-dialog')!.getBoundingClientRect()
    const body = document.querySelector('.k-dialog__body')!
    return { inWindow: box.left >= 0 && box.right <= window.innerWidth, inTheMiddle: Math.abs(box.left + box.right - window.innerWidth) <= 1, scrollsSideways: body.scrollWidth > body.clientWidth }
  })
const IN_ITS_PLACE = { inWindow: true, inTheMiddle: true, scrollsSideways: false }

/** Opens Settings by its key and brings the part into sight. */
async function openSettings(page: Page): Promise<void> {
  await page.keyboard.press('Control+Comma')
  await toSettingsTab(page, 'Agent')
  await expect(part(page).locator('.settings__part-head')).toHaveText('Connections')
  await part(page).scrollIntoViewIfNeeded()
}

/** Picks a choice of one of the part's lists with the pointer. */
async function pick(page: Page, name: string, choice: string): Promise<void> {
  await row(page, name).click()
  await page.getByRole('option', { name: new RegExp(`^${choice}\\b`) }).click()
}

test('Settings opens without asking the server for its agents; one press of the part\'s button looks, and what is chosen there stands in the chat\'s header, and back', async ({ page }) => {
  const server = await standInServer(page, [FIRST, SECOND, AWAY])
  await page.setViewportSize({ width: 1280, height: 720 })
  const errors = await openApp(page, 'sample=ticket-to-pull-request&mode=2d&theme=dark')

  await openSettings(page)
  await expect(part(page).locator('.settings__flag-whose')).toHaveText([CONNECTIONS_WHOSE])
  await expect(part(page).getByRole('combobox')).toHaveCount(0)
  await expect(part(page).getByRole('button')).toHaveText([LOOK])
  expect(server.asks, 'asks for the list of agents with Settings open and nothing pressed').toBe(0)

  // By keys: the button is pressed with Enter, keeps the keyboard, and the three rows come over it.
  await part(page).getByRole('button', { name: LOOK }).focus()
  await page.keyboard.press('Enter')
  await expect.poll(() => shown(page)).toEqual(['Stand-in agent', 'As it is set up', 'As it is set up'])
  await expect.poll(() => lines(page), { message: 'lines under the lists while an agent answers' }).toEqual([])
  await expect(part(page).getByRole('button', { name: LOOK_AGAIN })).toBeFocused()
  expect([server.asks, server.anew], 'the first look is the chat\'s own door\'s: one ask, and not for a look anew').toEqual([1, 0])

  await pick(page, 'Model', 'Careful')
  await pick(page, 'Effort', 'High')
  await expect.poll(() => shown(page)).toEqual(['Stand-in agent', 'Careful', 'High'])
  await page.keyboard.press('Escape')
  await expect(page.locator('.k-dialog')).toHaveCount(0)

  // The chat's header, once the drawing is in the workspace: the same three, and the same words.
  await sideTab(page, 'Agent').click()
  await page.getByRole('button', { name: 'Save to the workspace and continue' }).click()
  await expect(page.locator('[data-agent-message]')).toBeVisible()
  await expect(inHeader(page, 'agent')).toHaveText('Stand-in agent')
  await expect(inHeader(page, 'model')).toHaveText('Careful')
  await expect(inHeader(page, 'effort')).toHaveText('High')
  await expect(page.locator('[data-agent-answers]')).toContainText('Stand-in agent · Careful · high effort')

  // And back: an agent chosen in the header is the one Settings shows, with its own two lists.
  await page.locator('[data-agent-setting="agent"] [role="combobox"]').click()
  await page.getByRole('option', { name: /^Second stand-in\b/ }).click()
  await expect(inHeader(page, 'agent')).toHaveText('Second stand-in')
  const before = server.asks
  await openSettings(page)
  await expect.poll(() => shown(page)).toEqual(['Second stand-in', 'Its own', 'Its own'])
  await expect.poll(() => lines(page)).toEqual([])
  expect(server.asks, 'asks for the list of agents as Settings opens again').toBe(before)

  // An agent that is not on the computer is said not to answer, with the server's own note of it.
  await pick(page, 'Agent', 'Agent that is away')
  await expect.poll(() => lines(page)).toEqual(['Agent that is away cannot answer yet', AWAY.note])
  expect(errors).toEqual([])
})

test('where no server answers the part says so, and "Look again" finds the server once it is there, asking it to look anew', async ({ page }) => {
  const server = await standInServer(page, [SECOND])
  server.there = false
  await openApp(page, 'sample=tiny&mode=2d')
  await openSettings(page)
  await part(page).getByRole('button', { name: LOOK }).click()
  await expect.poll(() => lines(page), { timeout: 30_000 }).toEqual([NO_SERVER_HERE])
  await expect(part(page).getByRole('combobox')).toHaveCount(0)
  expect(server.asks).toBe(0)

  server.there = true
  await part(page).getByRole('button', { name: LOOK_AGAIN }).click()
  await expect.poll(() => shown(page), { timeout: 30_000 }).toEqual(['Second stand-in', 'Its own', 'Its own'])
  await expect.poll(() => lines(page)).toEqual([])
  expect([server.asks, server.anew], 'the second look is the person\'s own: the server is asked to look anew').toEqual([1, 1])
})

test('the part’s name typed into the list of commands and run opens Settings with the part in sight and the keyboard on its button; “conn” still leads with the Connector tool', async ({ page }) => {
  const server = await standInServer(page, [SECOND])
  await openApp(page, 'sample=tiny&mode=2d')
  await page.keyboard.press('ControlOrMeta+k')
  await page.keyboard.type('conn')
  await expect(page.locator('[role="option"]').first()).toHaveAttribute('data-command', 'tool.connect')
  await page.keyboard.type('ections')
  await expect(page.locator('[role="option"]').first()).toHaveAttribute('data-command', 'settings.connections')
  await page.keyboard.press('Enter')
  await expect(part(page)).toBeInViewport()
  await expect(part(page).getByRole('button', { name: LOOK })).toBeFocused()
  await expect(part(page).getByRole('button', { name: LOOK })).toBeInViewport({ ratio: 1 })
  expect(server.asks, 'the command asks the server for no agents').toBe(0)
})

test('an agent whose name, note and model hold one long unbroken word leaves Settings in its place: the word breaks, and the dialog neither moves nor scrolls sideways', async ({ page }) => {
  const word = 'W'.repeat(300)
  // It offers a model and no effort: the sentence under the greyed list of efforts holds its name too.
  const wordy: Listed = { id: 'wordy', name: `Agent ${word}`, installed: true, note: `See https://example.invalid/${'a'.repeat(300)} for how to sign in.`, models: [{ id: 'long', name: `Model ${word}` }] }
  await standInServer(page, [wordy])
  await page.setViewportSize({ width: 1280, height: 720 })
  await openApp(page, 'sample=tiny&mode=2d')
  await openSettings(page)
  await expect.poll(() => dialogStands(page)).toEqual(IN_ITS_PLACE)

  await part(page).getByRole('button', { name: LOOK }).focus()
  await page.keyboard.press('Enter')
  await expect.poll(() => lines(page)).toEqual([wordy.note])
  await expect(part(page).locator('.k-field__hint')).toHaveText([new RegExp(`^${wordy.name} offers no choice of effort`)])
  await expect.poll(() => dialogStands(page)).toEqual(IN_ITS_PLACE)

  // With the long model chosen, the list of models holds such a word too.
  await pick(page, 'Model', 'Model')
  await expect.poll(() => shown(page)).toEqual([wordy.name, wordy.models![0].name, 'Its own'])
  await expect.poll(() => dialogStands(page)).toEqual(IN_ITS_PLACE)
})

test('under an agent that cannot answer, Connections shows the lines to run in a terminal, each with a button that copies it to the letter; once Look again finds that the agent answers, the lines are gone and the keyboard is still on the button', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  const { install, login } = FAR.how as { install: string; login: string }
  const server = await standInServer(page, [FIRST, FAR])
  await page.setViewportSize({ width: 1280, height: 720 })
  const errors = await openApp(page, 'sample=tiny&mode=2d')
  const copyLines = part(page).locator('.k-copyline')
  const again = part(page).getByRole('button', { name: LOOK_AGAIN })

  await openSettings(page)
  await part(page).getByRole('button', { name: LOOK }).click()
  await expect.poll(() => shown(page)).toEqual(['Stand-in agent', 'As it is set up', 'As it is set up'])
  await expect(copyLines).toHaveCount(0)

  await pick(page, 'Agent', 'Far agent')
  await expect.poll(() => lines(page)).toEqual(['Far agent cannot answer yet', FAR.note, RUN_THESE])
  await expect.poll(() => copyLines.locator('code').allTextContents()).toEqual([install, login])

  // Tab from the lists: the button of the first line, of the second, then "Look again". Enter copies, and the keyboard stays.
  await row(page, 'Agent').focus()
  for (const [at, line] of [install, login].entries()) {
    await page.keyboard.press('Tab')
    await expect(part(page).getByRole('button', { name: copyLineName(line), exact: true })).toBeFocused()
    await page.keyboard.press('Enter')
    await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe(line)
    await expect(copyLines.nth(at).getByRole('button', { name: 'Copied', exact: true })).toBeFocused()
  }
  await page.keyboard.press('Tab')
  await expect(again).toBeFocused()
  await expect.poll(() => dialogStands(page)).toEqual(IN_ITS_PLACE)

  // A line of 200 characters with no blank wraps inside the part.
  const long = 'x'.repeat(200)
  server.agents = [FIRST, { ...FAR, how: { install: long, login } }]
  await page.keyboard.press('Enter')
  await expect.poll(() => copyLines.locator('code').allTextContents()).toEqual([long, login])
  await expect.poll(() => dialogStands(page)).toEqual(IN_ITS_PLACE)
  await expect(again).toBeFocused()

  // The person has run the lines: the next look finds that the agent answers.
  server.agents = [FIRST, { id: FAR.id, name: FAR.name, installed: true }]
  await page.keyboard.press('Enter')
  await expect(copyLines).toHaveCount(0)
  await expect.poll(() => lines(page)).toEqual([])
  await expect(part(page).getByRole('button', { name: /^Copy/ })).toHaveCount(0)
  await expect(again).toBeFocused()
  expect(errors).toEqual([])
})

/* The chat's header where the agent in use cannot answer yet: its line of words and the button that ends it. */

/** The word of the button, as the app says it (src/ui/agent/words.ts, whose module a browser file cannot load). */
const SET_IT_UP = 'Set it up…'
const BOX = '[data-agent-message]'
const answersLine = (page: Page): Locator => page.locator('.agent__head > [data-agent-answers]')
const setUp = (page: Page): Locator => answersLine(page).getByRole('button', { name: SET_IT_UP, exact: true })

interface Place {
  left: number
  top: number
  right: number
  bottom: number
}

/** Where the header, its line of words and the button of that line stand, and whether the header holds more than its width. */
const headPlaces = (page: Page): Promise<{ head: Place; line: Place; button: Place | null; sideways: boolean }> =>
  page.evaluate(() => {
    const place = (el: Element): Place => {
      const { left, top, right, bottom } = el.getBoundingClientRect()
      return { left, top, right, bottom }
    }
    const head = document.querySelector('.agent__head')!
    const button = head.querySelector('[data-agent-answers] button')
    return { head: place(head), line: place(head.querySelector(':scope > [data-agent-answers]')!), button: button ? place(button) : null, sideways: head.scrollWidth > head.clientWidth }
  })

/** The places once they stand still: two readings that agree. */
async function placesAtRest(page: Page): Promise<Awaited<ReturnType<typeof headPlaces>>> {
  let last = await headPlaces(page)
  await expect
    .poll(async () => {
      const now = await headPlaces(page)
      const still = JSON.stringify(now) === JSON.stringify(last)
      last = now
      return still
    })
    .toBe(true)
  return last
}

/** Whether the button stands whole inside the header and on the line of the words. */
const wholeOnTheLine = ({ head, line, button }: Awaited<ReturnType<typeof headPlaces>>): boolean =>
  button !== null && button.right - button.left > 0 && button.left >= head.left && button.right <= head.right && button.top >= line.top && button.bottom <= line.bottom

/** Chooses an agent in the chat's header with the pointer. */
async function chooseInHeader(page: Page, name: string): Promise<void> {
  await page.locator('[data-agent-setting="agent"] [role="combobox"]').click()
  await page.getByRole('option', { name: new RegExp(`^${name}\\b`) }).click()
  await expect(inHeader(page, 'agent')).toHaveText(name)
}

/** Presses Tab until the keyboard is on a control, a few times at the most. */
async function tabTo(page: Page, control: Locator): Promise<void> {
  for (let presses = 0; presses < 12 && !(await control.evaluate((el) => el === document.activeElement)); presses++) await page.keyboard.press('Tab')
  await expect(control).toBeFocused()
}

for (const shell of ['classic', 'simple'] as const) {
  /** The chat in front, in the interface of this case. */
  const openChat = async (page: Page): Promise<void> => {
    await (shell === 'simple' ? page.getByRole('button', { name: 'Agent chat' }) : sideTab(page, 'Agent')).click()
  }

  test(`where the agent in use cannot answer yet and the server lists commands to run, the line under the selects of the chat ends with a button that opens Settings at Connections with the commands in sight and asks the server nothing; once Look again finds that the agent answers and Settings is closed, the button is gone and the keyboard is in the message box (the ${shell} interface)`, async ({ page }) => {
    const { install, login } = FAR.how as { install: string; login: string }
    const server = await standInServer(page, [FIRST, FAR, AWAY])
    await page.setViewportSize({ width: 1280, height: 720 })
    const errors = await openApp(page, shell === 'simple' ? 'sample=tiny&mode=2d&shell=lean' : 'sample=tiny&mode=2d')
    await openChat(page)
    await page.getByRole('button', { name: 'Save to the workspace and continue' }).click()
    await expect(page.locator(BOX)).toBeVisible()

    // An agent that answers: its words, and no button.
    await expect(answersLine(page)).toContainText('Stand-in agent, as it is set up')
    await expect(answersLine(page).getByRole('button')).toHaveCount(0)
    const answering = await placesAtRest(page)

    // One that cannot, with commands to run: the words, then the button, and nothing has moved.
    await chooseInHeader(page, 'Far agent')
    await expect(answersLine(page)).toHaveText(`Far agent cannot answer yet${SET_IT_UP}`)
    const cannot = await placesAtRest(page)
    expect(cannot.head, 'the header with the button, beside the header of an agent that answers').toEqual(answering.head)
    expect(cannot.line).toEqual(answering.line)
    expect(wholeOnTheLine(cannot), `the button whole inside the header and on the line: ${JSON.stringify(cannot)}`).toBe(true)

    // One that cannot and lists no command: no button.
    await chooseInHeader(page, 'Agent that is away')
    await expect(answersLine(page)).toHaveText('Agent that is away cannot answer yet')
    await expect(answersLine(page).getByRole('button')).toHaveCount(0)

    // By keys: Tab reaches the button, Enter opens Settings on its tab "Agent" with both commands whole in the window.
    await chooseInHeader(page, 'Far agent')
    const asked = server.asks
    await pressIsOver(page)
    await page.locator('[data-agent-setting="agent"] [role="combobox"]').focus()
    await tabTo(page, setUp(page))
    await page.keyboard.press('Enter')
    await expect(page.locator('.k-dialog.settings').getByRole('tab', { name: 'Agent', exact: true })).toHaveAttribute('aria-selected', 'true')
    const commands = part(page).locator('.k-copyline code')
    await expect.poll(() => commands.allTextContents()).toEqual([install, login])
    for (const command of await commands.all()) await expect(command).toBeInViewport({ ratio: 1 })
    expect(server.asks, 'asks for the list of agents after the press, beside those before it').toBe(asked)

    // The person has run the commands: "Look again" by keys, Settings closed by its key.
    server.agents = [FIRST, { id: FAR.id, name: FAR.name, installed: true }, AWAY]
    await tabTo(page, part(page).getByRole('button', { name: LOOK_AGAIN }))
    await page.keyboard.press('Enter')
    await expect(commands).toHaveCount(0)
    await page.keyboard.press('Escape')
    await expect(page.locator('.k-dialog')).toHaveCount(0)
    await expect(answersLine(page)).toContainText('Far agent, as it is set up')
    await expect(answersLine(page).getByRole('button')).toHaveCount(0)
    await expect(page.locator(BOX)).toBeFocused()

    // At the largest text, kept before the page loads: the button is whole, on the line of the words, and nothing scrolls sideways.
    const long = 'A'.repeat(200)
    server.agents = [FIRST, FAR, AWAY, { ...FAR, id: 'long', name: long }]
    await page.addInitScript((step) => window.localStorage.setItem('superglass.textSize', JSON.stringify({ step })), TEXT_STEPS.at(-1)!.step)
    await page.reload()
    await page.waitForFunction(() => !!window.__app?.bridge?.root, null, { timeout: 75_000 })
    expect(await page.evaluate(() => document.documentElement.getAttribute('data-text-size'))).toBe(String(TEXT_STEPS.at(-1)!.step))
    await openChat(page)
    await expect(page.locator('.agent__head')).toBeVisible()
    await page.evaluate(() => document.fonts.ready)
    await chooseInHeader(page, 'Far agent')
    await expect(setUp(page)).toBeVisible()
    const largest = await placesAtRest(page)
    expect(wholeOnTheLine(largest), `the button whole inside the header and on the line at the largest text: ${JSON.stringify(largest)}`).toBe(true)
    expect(largest.sideways).toBe(false)

    // A name of 200 letters with no blank: the words give way, the button does not.
    await chooseInHeader(page, long)
    const longest = await placesAtRest(page)
    expect(wholeOnTheLine(longest), `the button whole inside the header and on the line after a long name: ${JSON.stringify(longest)}`).toBe(true)
    expect([longest.sideways, longest.head.right - longest.head.left]).toEqual([false, largest.head.right - largest.head.left])
    expect(errors).toEqual([])
  })
}

/*
 * "Try it" beside the list of agents. The stand-in server says that it tries agents and answers its door of
 * trials with what a case lays there: no server of the app runs behind the page, and no agent program is started.
 */

// The words of the button stand in src/ui/voice/hearing/words.ts (TRY_IT and TRY_AGAIN), whose imports bear no endings: a browser file cannot load it.
const TRY_IT = 'Try it'
const TRY_AGAIN = 'Try again'

// Two stand-ins by the room that their names take: the longest name of an agent that the app knows (11 letters), and a made-up one of 24.
const ELEVEN: Listed = { id: 'eleven', name: 'Claude Code', installed: true }
const TWENTY_FOUR: Listed = { id: 'twenty-four', name: 'Stand-in agent of a name', installed: true }

const tryButton = (page: Page): Locator => part(page).locator('button.settings__try')
/** The lines of the region that says what a trial came to. */
const triedLines = (page: Page): Locator => part(page).locator('.settings__tried > p')

/** On how many lines the words of each of these places stand. */
const linesOf = (places: Locator): Promise<number[]> =>
  places.evaluateAll((all) =>
    all.map((one) => {
      const words = document.createRange()
      words.selectNodeContents(one)
      return new Set([...words.getClientRects()].map((box) => Math.round(box.top))).size
    }),
  )

/** Whether the button stands whole in the window, to the right of the list of agents and on its line. */
async function buttonStands(page: Page): Promise<{ whole: boolean; besideTheList: boolean; onItsLine: boolean }> {
  const button = (await tryButton(page).boundingBox())!
  const list = (await row(page, 'Agent').boundingBox())!
  return {
    whole: button.x >= 0 && button.x + button.width <= 1280 && button.y >= 0 && button.y + button.height <= 720,
    besideTheList: button.x >= list.x + list.width,
    onItsLine: Math.abs(button.y + button.height / 2 - (list.y + list.height / 2)) <= 2,
  }
}
const BESIDE_THE_LIST = { whole: true, besideTheList: true, onItsLine: true }

/** The room of the part as the browser lays it out: how wide a line is, how many letters of the quiet sentence would fill it, and how wide the three lists are with the button and without it. */
const roomOfThePart = (page: Page): Promise<{ line: number; letters: number; lists: number[]; listsWithoutTheButton: number[]; button: number }> =>
  part(page).evaluate((section) => {
    const quiet = section.querySelectorAll<HTMLElement>('.settings__flag-whose')[1]
    const words = document.createRange()
    words.selectNodeContents(quiet)
    const button = section.querySelector<HTMLElement>('.settings__try')!
    const widths = (): number[] => [...section.querySelectorAll('.k-select')].map((list) => Math.round(list.getBoundingClientRect().width))
    const lists = widths()
    const buttonWidth = Math.round(button.getBoundingClientRect().width)
    button.style.display = 'none'
    const listsWithoutTheButton = widths()
    button.style.display = ''
    const line = quiet.getBoundingClientRect().width
    return { line: Math.round(line), letters: Math.floor(line / (words.getBoundingClientRect().width / quiet.textContent!.length)), lists, listsWithoutTheButton, button: buttonWidth }
  })

/** One press of the button by keys, to the sentence that the answer of the door brings. */
async function tryByKeys(page: Page, door: TrialDoor, status: number, body: unknown, sentence: string): Promise<void> {
  door.answer = { status, body }
  await tryButton(page).focus()
  await page.keyboard.press('Enter')
  await expect(triedLines(page).first()).toHaveText(sentence)
  await expect(tryButton(page)).toBeFocused()
  await expect(tryButton(page)).toHaveText(TRY_AGAIN)
}

for (const shell of ['classic', 'simple'] as const) {
  const query = (theme: string): string => `sample=tiny&mode=2d&theme=${theme}${shell === 'simple' ? '&shell=lean' : ''}`

  test(`in the ${shell} interface "Try it" asks the server at a press alone, by keys, and each sentence of what a trial came to stands on the lines that it is given`, async ({ page }, testInfo) => {
    const door: TrialDoor = { answer: { status: 200, body: {} }, posts: [] }
    await standInServer(page, [ELEVEN, TWENTY_FOUR], door)
    await page.setViewportSize({ width: 1280, height: 720 })
    const errors = await openApp(page, query('dark'))

    await openSettings(page)
    await expect(tryButton(page)).toHaveCount(0)
    await part(page).getByRole('button', { name: LOOK }).focus()
    await page.keyboard.press('Enter')
    await expect(tryButton(page)).toHaveText(TRY_IT)
    expect(await buttonStands(page)).toEqual(BESIDE_THE_LIST)
    expect((await lines(page))[0]).toBe(TRY_WHAT)
    expect(await linesOf(part(page).locator('.settings__flag-whose').nth(1)), 'lines of the quiet sentence').toEqual([1])
    await expect(triedLines(page)).toHaveCount(0)
    expect(door.posts, 'trials asked for with Settings open and a look made').toEqual([])
    const room = await roomOfThePart(page)

    // By keys: Enter on the button asks once, with no body and no query, and the button keeps the keyboard.
    await tryByKeys(page, door, 200, { harness: ELEVEN.id, kind: 'answers' }, TRIAL_SAYS.answers(ELEVEN.name))
    expect(door.posts).toEqual([{ id: ELEVEN.id, body: null, query: '' }])
    expect(await linesOf(triedLines(page))).toEqual([1])
    expect(await buttonStands(page)).toEqual(BESIDE_THE_LIST)
    await page.screenshot({ path: testInfo.outputPath(`answers-${shell}.png`) })

    await tryByKeys(page, door, 409, { error: 'A sentence of the stand-in.', code: 'trial-running' }, TRIAL_SAYS.running(ELEVEN.name))
    expect(await linesOf(triedLines(page))).toEqual([1])

    // The four longest sentences whose cause is a word of the table, under both names: whole, on two lines at the most.
    const longest: Record<string, number[]> = {}
    for (const agent of [ELEVEN, TWENTY_FOUR]) {
      if (agent !== ELEVEN) {
        await pick(page, 'Agent', agent.name)
        await expect(triedLines(page)).toHaveCount(0)
        await expect(tryButton(page)).toHaveText(TRY_IT)
      }
      const rows: [number, unknown, string][] = [
        [200, { harness: agent.id, kind: 'timed-out' }, TRIAL_SAYS.timedOut(agent.name)],
        [200, { harness: agent.id, kind: 'Answers' }, TRIAL_SAYS.unread(agent.name)],
        [429, { error: 'A sentence of the stand-in.', code: 'trial-resting', seconds: 3600 }, TRIAL_SAYS.resting(agent.name, 3600)],
        [200, { harness: agent.id, kind: 'fault', cause: 'not-allowed' }, TRIAL_SAYS.fault(agent.name, 'its account is not allowed to use the model')],
      ]
      longest[agent.name] = []
      for (const [status, body, sentence] of rows) {
        await tryByKeys(page, door, status, body, sentence)
        const [stands] = await linesOf(triedLines(page))
        expect(stands, `lines of: ${sentence}`).toBeLessThanOrEqual(2)
        longest[agent.name].push(stands)
        expect(await buttonStands(page)).toEqual(BESIDE_THE_LIST)
        expect(await dialogStands(page)).toEqual(IN_ITS_PLACE)
      }
    }
    await page.screenshot({ path: testInfo.outputPath(`longest-${shell}.png`) })
    expect(door.posts.map((post) => [post.body, post.query])).toEqual(Array.from({ length: 10 }, () => [null, '']))
    await testInfo.attach(`room-${shell}`, { body: JSON.stringify({ room, longest }), contentType: 'application/json' })
    expect(errors).toEqual([])
  })

  test(`in the ${shell} interface the first line of a failed program is quoted text on one line of words, and no name, cause or line widens Settings`, async ({ page }, testInfo) => {
    const wordy: Listed = { id: 'wordy', name: `Agent ${'W'.repeat(300)}`, installed: true }
    const door: TrialDoor = { answer: { status: 200, body: {} }, posts: [] }
    await standInServer(page, [ELEVEN, wordy], door)
    await page.setViewportSize({ width: 1280, height: 720 })
    const errors = await openApp(page, query('light'))
    await openSettings(page)
    await part(page).getByRole('button', { name: LOOK }).focus()
    await page.keyboard.press('Enter')
    await expect(tryButton(page)).toHaveText(TRY_IT)

    await tryByKeys(page, door, 429, { code: 'trial-resting', seconds: 7 }, TRIAL_SAYS.resting(ELEVEN.name, 7))
    await page.screenshot({ path: testInfo.outputPath(`rest-${shell}.png`) })

    // A line of 200 letters with a tag: it is laid in as text, written out between quotation marks.
    const line = `<img src=x onerror=1><u>${'made-up words of a program '.repeat(8)}`.slice(0, 200)
    await tryByKeys(page, door, 200, { harness: ELEVEN.id, kind: 'fault', line }, TRIAL_SAYS.fault(ELEVEN.name))
    await expect(triedLines(page)).toHaveText([TRIAL_SAYS.fault(ELEVEN.name), TRIAL_SAYS.said(JSON.stringify(line))])
    await expect(part(page).locator('img, u')).toHaveCount(0)
    expect(await dialogStands(page)).toEqual(IN_ITS_PLACE)
    const counted: Record<string, number[]> = { 'a line of 200 letters': await linesOf(triedLines(page)) }
    await page.screenshot({ path: testInfo.outputPath(`fault-line-${shell}.png`) })

    // 200 marks that turn the direction of text (8238), each written out in six letters: 40 of them are shown, and none is obeyed.
    await tryByKeys(page, door, 200, { harness: ELEVEN.id, kind: 'fault', cause: 'x'.repeat(5000), line: String.fromCodePoint(8238).repeat(200) }, TRIAL_SAYS.fault(ELEVEN.name, TRIAL_SAYS.causeNamed(`"${'x'.repeat(40)}"`)))
    await expect(triedLines(page).nth(1)).toHaveText(TRIAL_SAYS.said(`"${'\\u202e'.repeat(40)}"`))
    expect(await part(page).evaluate((section, number) => section.textContent!.includes(String.fromCodePoint(number)), 8238)).toBe(false)
    expect(await dialogStands(page)).toEqual(IN_ITS_PLACE)
    counted['a cause that the table does not know, and a line of marks'] = await linesOf(triedLines(page))

    // A name of one long unbroken word: its sentence breaks inside the part.
    await pick(page, 'Agent', 'Agent')
    await tryByKeys(page, door, 200, { harness: wordy.id, kind: 'answers' }, TRIAL_SAYS.answers(wordy.name))
    expect(await dialogStands(page)).toEqual(IN_ITS_PLACE)
    expect((await buttonStands(page)).whole).toBe(true)
    counted['a name of 306 letters'] = await linesOf(triedLines(page))
    await testInfo.attach(`lines-${shell}`, { body: JSON.stringify(counted), contentType: 'application/json' })
    expect(door.posts).toHaveLength(4)
    expect(errors).toEqual([])
  })
}
