import { expect, test } from '@playwright/test'
import type { Locator, Page, Route } from '@playwright/test'
import { CONNECTIONS_WHOSE, copyLineName, LOOK, LOOK_AGAIN, NO_SERVER_HERE, RUN_THESE } from '../src/ui/settings/connectionsWords.ts'
import { TEXT_STEPS } from '../src/ui/settings/textSizeChoice.ts'
import { openApp, servedByTheServer, sideTab, toSettingsTab } from './helpers.ts'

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

/** Stands in for the app's server: on every address under /api its list of agents and a workspace that takes the diagram the page saves into it, and its mark in the page. */
async function standInServer(page: Page, agents: Listed[]): Promise<StandIn> {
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
        return route.fulfill({ json: { default: server.agents[0]?.id ?? '', harnesses: server.agents, keepsChats: true } })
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

/**
 * Waits until the kit has let go of what the pointer pressed last. It lets go a timer after the press is over
 * (docs/ui-kit.md, section 2, rule 1; `installFocusPolicy` of src/ui/kit/focus.ts) and then takes the keyboard
 * off the docked control that has it without a ring: off one that the case put it on meanwhile, too, and Tab is
 * the drawing's from there. A timer set after the kit's runs after it.
 */
const pressIsOver = (page: Page): Promise<void> => page.evaluate(() => new Promise<void>((over) => void window.setTimeout(over, 0)))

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
