import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { TO_SIMPLE } from '../src/factory/words/shellSwitch.ts'
import { WEB_IN_A_FOLDER, WEB_KEY, WEB_WORDS, WHOLE_WEB_COST } from '../src/ui/agent/webWords.ts'
import { openApp, viewAtRest } from './helpers.ts'
import { answerTo, standInServer } from './voice/standIn.ts'

/*
 * THE AGENT READS A LINK THE PERSON PASTES: a message pasted into the Agent tab may hold an address, and the
 * agent can then open that address, and the rest of the web where it is needed. The chat's header
 * has a row "Web" under "Folder": "Links I paste" with no choice made, "The whole web" and "No web" one choice
 * away, and each message names the stand in use to the server. In the classic UI and in the simple UI at
 * 1280 x 720, by real keys and the real pointer.
 *
 * The server is the voice files' stand-in (./voice/standIn.ts), whose one agent says that it is given the web:
 * no agent is asked anything and no address is fetched. What the server makes of a stand (the agent's command,
 * what it is told, the chat's line for a page it read) is held by server/agent/web.test.ts and web.turns.test.ts.
 */

const BOX = '[data-agent-message]'
const ROW = '[data-agent-setting="web"]'
const SELECT = `${ROW} .k-select`
const COST = '[data-agent-web-cost]'
const FOLDER = '[data-agent-setting="folder"] input'
const SWITCH = 'button.chrome-status__shell'
const SHELLS = ['classic', 'simple'] as const
type Shell = (typeof SHELLS)[number]

/** The page as the Superglass server hands it out, with the mark that tells the app a server stands behind it (as in ./agent-opens-ready.spec.ts). */
async function servedByTheServer(page: Page): Promise<void> {
  await page.route(
    (url) => url.pathname === '/',
    async (route) => {
      const response = await route.fetch()
      await route.fulfill({ response, body: (await response.text()).replace('<head>', '<head><meta name="superglass-server" content="1">') })
    },
  )
}

/** The app on a drawing of the browser's own, in the interface asked for, with the chat open and the keyboard in its message box. */
async function openChat(page: Page, shell: Shell): Promise<string[]> {
  await servedByTheServer(page)
  await page.setViewportSize({ width: 1280, height: 720 })
  const errors = await openApp(page, 'mode=2d&theme=dark')
  await viewAtRest(page)
  if (shell === 'simple') {
    await expect(page.locator(SWITCH)).toHaveText(TO_SIMPLE)
    await page.locator(SWITCH).click()
    await expect(page.locator('.app')).toHaveClass(/(^| )app--lean( |$)/)
    await viewAtRest(page)
  }
  await page.keyboard.press('ControlOrMeta+j')
  await expect(page.locator(BOX)).toBeFocused()
  return errors
}

/** Writes a message into the box, sends it with Enter and waits for the stand-in's answer: a chat takes its next message once the last is answered. */
async function send(page: Page, message: string): Promise<void> {
  await page.locator(BOX).click()
  await page.keyboard.type(message)
  await page.keyboard.press('Enter')
  await expect(page.locator('[data-agent-panel]').getByText(answerTo(message), { exact: true })).toBeVisible()
}

/** Takes a stand in the row's open list with the arrow keys and Enter, from the stand in use. */
async function choose(page: Page, steps: Array<'ArrowDown' | 'ArrowUp'>): Promise<void> {
  await page.locator(SELECT).click()
  await expect(page.getByRole('option')).toHaveCount(3)
  for (const key of steps) await page.keyboard.press(key)
  await page.keyboard.press('Enter')
  await expect(page.getByRole('option')).toHaveCount(0)
}

for (const shell of SHELLS) {
  test(`${shell} UI: a pasted link is the agent's to read with no choice made; "The whole web" and "No web" are one choice away, and each message names the stand`, async ({ page }) => {
    const server = await standInServer(page, { agent: { web: true }, list: { folders: true } })
    const errors = await openChat(page, shell)

    // The row stands in the chat's header, inside the panel, and says "Links I paste" before any choice.
    await expect(page.locator(`${ROW} .agent__pick-name`)).toHaveText('Web')
    await expect(page.locator(SELECT)).toHaveText(WEB_WORDS.links.name)
    const row = (await page.locator(ROW).boundingBox())!
    const panel = (await page.locator('[data-agent-panel]').boundingBox())!
    expect(row.x).toBeGreaterThanOrEqual(panel.x)
    expect(row.x + row.width).toBeLessThanOrEqual(panel.x + panel.width)
    await send(page, 'Read https://example.com/post and draw the pipeline it describes')
    await expect.poll(() => server.turns.length).toBe(1)
    expect(server.turns[0]).toMatchObject({ message: 'Read https://example.com/post and draw the pipeline it describes', web: 'links' })

    // The keyboard reaches the select by Tab from the header's first one; its list names the three stands, each with what the agent may then do.
    await page.getByRole('combobox', { name: 'Agent', exact: true }).focus()
    for (let presses = 0; presses < 12 && !(await page.locator(SELECT).evaluate((select) => select === document.activeElement)); presses += 1) await page.keyboard.press('Tab')
    await expect(page.locator(SELECT)).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(page.getByRole('option')).toHaveText(
      (['links', 'web', 'none'] as const).map((stand) => `${WEB_WORDS[stand].name}${WEB_WORDS[stand].does}`),
    )
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('Enter')
    await expect(page.locator(SELECT)).toHaveText(WEB_WORDS.web.name)
    await send(page, 'Look up how a kanban board limits work in progress')
    await expect.poll(() => server.turns.length).toBe(2)
    expect(server.turns[1]).toMatchObject({ web: 'web' })

    // The whole web says its own cost in one line; with a folder set the folder's line stands in its place, for each stand that gives some web.
    await expect(page.locator(COST)).toHaveText(WHOLE_WEB_COST)
    expect((await page.locator(COST).boundingBox())!.height).toBeLessThan((await page.locator(SELECT).boundingBox())!.height)
    await page.locator(FOLDER).click()
    await page.keyboard.type('~/code/shop')
    await page.keyboard.press('Enter')
    await expect(page.locator(COST)).toHaveText(WEB_IN_A_FOLDER.web)
    await choose(page, ['ArrowUp'])
    await expect(page.locator(SELECT)).toHaveText(WEB_WORDS.links.name)
    await expect(page.locator(COST)).toHaveText(WEB_IN_A_FOLDER.links)
    // One line: the sentence is no higher than the select above it.
    expect((await page.locator(COST).boundingBox())!.height).toBeLessThan((await page.locator(SELECT).boundingBox())!.height)

    // "No web": nothing to say of a cost; the message says so, the folder goes with it as before, and the browser keeps the choice.
    await choose(page, ['ArrowDown', 'ArrowDown'])
    await expect(page.locator(SELECT)).toHaveText(WEB_WORDS.none.name)
    await expect(page.locator(COST)).toHaveCount(0)
    await send(page, 'Compare it with https://example.org/guide')
    await expect.poll(() => server.turns.length).toBe(3)
    expect(server.turns[2]).toMatchObject({ message: 'Compare it with https://example.org/guide', web: 'none', folder: '~/code/shop' })
    expect(await page.evaluate((key) => window.localStorage.getItem(key), WEB_KEY)).toBe('none')
    expect(errors).toEqual([])
  })
}

test('a server that gives no agent the web: the header has no row "Web" and a message names no stand', async ({ page }) => {
  const server = await standInServer(page, { list: { folders: true } })
  const errors = await openChat(page, 'classic')
  await expect(page.locator('[data-agent-setting="folder"]')).toBeVisible()
  await expect(page.locator(ROW)).toHaveCount(0)
  await send(page, 'Read https://example.com/post')
  await expect.poll(() => server.turns.length).toBe(1)
  expect('web' in server.turns[0]).toBe(false)
  expect(errors).toEqual([])
})
