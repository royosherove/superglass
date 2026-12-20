import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { TECH } from '../src/name.mjs'
import { openApp } from './helpers.ts'

/*
 * The status on the top bar that says whether an agent of the person's own can connect, and the dialog behind
 * it, with a real pointer and real keys. The browser tests run on the development server and start no Superglass
 * server: where one is meant to answer, its two answers (`/api/health` and `/api/connect`) are stood in here.
 * What a real server answers, and a shape drawn from outside into the open tab, is not tried here:
 * that needs a built app with its server behind it.
 */

const HOME = '/home/ada'
const ADDRESS = 'http://127.0.0.1:4317'
const SCRIPT = `${HOME}/superglass/cli/bin.js`
const FACTS = {
  address: ADDRESS,
  reach: 'this-computer',
  workspace: `${HOME}/diagrams`,
  home: HOME,
  command: { script: SCRIPT, built: true },
  entry: { mcpServers: { superglass: { command: 'node', args: [SCRIPT, 'mcp', '--server', ADDRESS] } } },
  skill: { folder: `${HOME}/superglass/skills/superglass`, address: `${ADDRESS}/api/skill` },
  open: [],
}

const STATUS = 'button.chrome-connect'

/** The words the status shows now, and its state. */
const statusSays = (page: Page) =>
  page.locator(STATUS).evaluate((button) => ({
    state: button.getAttribute('data-state'),
    words: [...button.querySelectorAll<HTMLElement>('[data-current]')].filter((word) => word.offsetWidth > 0).map((word) => word.textContent),
    name: button.getAttribute('aria-label'),
  }))

const inFocus = (page: Page) => page.evaluate(() => (document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.textContent ?? '').trim())

/** A request for one address of the server, by its path: a pattern would also take the app's own source file of that name. */
const asks = (pathname: string) => (url: URL) => url.pathname === pathname

/** Stands in for a server: whether one is there, what it says of itself, and how often each of its two answers was asked for. */
async function standIn(page: Page, there: { is: boolean }, facts: () => unknown = () => FACTS): Promise<{ health: number; connect: number }> {
  const asked = { health: 0, connect: 0 }
  await page.route(asks('/api/health'), (route) => {
    asked.health++
    // With no server the development server answers the question with nothing, quietly.
    return there.is ? route.fulfill({ json: { ok: true, name: 'arch3d', api: 1 } }) : route.fulfill({ status: 204, body: '' })
  })
  await page.route(asks('/api/connect'), (route) => {
    asked.connect++
    // A server that stopped: nothing to read, said quietly, as the development server says it.
    return there.is ? route.fulfill({ json: facts() }) : route.fulfill({ status: 204, body: '' })
  })
  return asked
}

test('a server answers: the bar says so by its plug, and in words where it has room to spare; a press opens the dialog, and the prompt is copied whole', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.setViewportSize({ width: 1280, height: 720 })
  await standIn(page, { is: true })
  const errors = await openApp(page, 'sample=ticket-to-pull-request&theme=dark')
  // At 1280 the bar has nothing to spare beside this name: the status is its plug alone, and its name says the words.
  await expect.poll(() => statusSays(page)).toEqual({ state: 'can', words: [], name: 'Agents: can connect. Connect your own agent' })
  // In a wide window the room between the menus and the name holds the words, and gives them back when it narrows.
  await page.setViewportSize({ width: 2200, height: 720 })
  await expect.poll(() => statusSays(page).then((said) => said.words)).toEqual(['Agents: can connect'])
  await page.setViewportSize({ width: 1280, height: 720 })
  await expect.poll(() => statusSays(page).then((said) => said.words)).toEqual([])

  const box = (await page.locator(STATUS).boundingBox())!
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
  const dialog = page.locator('.k-dialog')
  await expect(dialog).toContainText(`Agents can connect. This app runs at ${ADDRESS} and answers this computer alone.`)
  // The example lives in this browser: the keyboard is on the save, so that Enter copies no prompt for another diagram.
  await expect(dialog).toContainText('This diagram lives only in this browser: an agent cannot reach it yet.')
  expect(await inFocus(page)).toBe('Save to the workspace')

  // By keys alone to the prompt's copy: the screen draws the folder from ~, the clipboard takes it whole.
  await page.keyboard.press('Tab')
  await page.keyboard.press('Tab')
  expect(await inFocus(page)).toBe('Copy the prompt')
  await expect(dialog.locator('.connect__prompt')).toContainText('node "~/superglass/cli/bin.js" add-shape THE-ID-OF-THE-DIAGRAM')
  await expect(dialog).not.toContainText(HOME)
  await page.keyboard.press('Enter')
  await expect.poll(() => inFocus(page)).toBe('Copied')
  const prompt = await page.evaluate(() => navigator.clipboard.readText())
  expect(prompt).toContain(`is running on this computer at ${ADDRESS}`)
  expect(prompt).toContain(`node "${SCRIPT}" add-shape THE-ID-OF-THE-DIAGRAM --concept service --label "Drawn from outside" --server ${ADDRESS}`)
  expect(prompt).toContain('No diagram of the workspace is open: make one')

  // The four kinds in one row, by the arrows; Codex takes its own form of the entry.
  await page.getByRole('radio', { name: 'Claude Code' }).focus()
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('ArrowRight')
  await expect(page.getByRole('radio', { name: 'Codex' })).toBeChecked()
  await expect(dialog.locator('[data-step="tools"]')).toContainText('[mcp_servers.superglass]')
  await expect(dialog.locator('[data-step="tools"]')).toContainText('Nobody has run this with Codex itself yet.')

  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  expect(errors).toEqual([])
})

test('a server that answers its entry under either key of the declaration: the bar says that agents can connect, and the dialog offers the entry under the key that is written', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  const [server] = Object.values(FACTS.entry.mcpServers)
  const answered = { key: '' }
  await standIn(page, { is: true }, () => ({ ...FACTS, entry: { mcpServers: { [answered.key]: server } } }))
  for (const key of TECH.mcpKey.read) {
    answered.key = key
    const errors = await openApp(page, 'sample=ticket-to-pull-request&theme=dark')
    await expect.poll(() => statusSays(page).then((said) => said.name), { message: key }).toBe('Agents: can connect. Connect your own agent')
    await page.locator(STATUS).click()
    const dialog = page.locator('.k-dialog')
    await expect(dialog).toContainText(`Agents can connect. This app runs at ${ADDRESS} and answers this computer alone.`)
    await page.getByRole('radio', { name: 'Claude Code' }).focus()
    await page.keyboard.press('ArrowRight')
    await page.keyboard.press('ArrowRight')
    await expect(page.getByRole('radio', { name: 'Codex' })).toBeChecked()
    await expect(dialog.locator('[data-step="tools"]'), key).toContainText(`[mcp_servers.${TECH.mcpKey.written}]`)
    await page.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)
    expect(errors, key).toEqual([])
  }
})

test('no server: the pulled plug says "Agents: cannot connect", nothing is asked that can fail, and "Check again" finds a server started meanwhile', { tag: '@smoke' }, async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  const there = { is: false }
  const asked = await standIn(page, there)
  const failed: string[] = []
  page.on('console', (message) => {
    if (message.type() === 'error') failed.push(message.text())
  })
  page.on('requestfailed', (request) => failed.push(request.url()))
  const errors = await openApp(page, 'sample=ticket-to-pull-request&app=basic')
  await expect.poll(() => statusSays(page)).toEqual({ state: 'cannot', words: [], name: 'Agents: cannot connect. Connect your own agent' })
  expect(asked.connect, 'the route is asked only after a server said it is there').toBe(0)

  await page.locator(STATUS).click()
  const dialog = page.locator('.k-dialog')
  await expect(dialog).toContainText('The local Superglass server is not running')
  await expect(dialog).toContainText('In the folder where Superglass is installed:')
  await expect(dialog).toContainText('npx superglass start')
  expect(await inFocus(page)).toBe('Copy the command')
  expect(asked.connect).toBe(0)

  there.is = true
  await page.keyboard.press('Tab')
  expect(await inFocus(page)).toBe('Check again')
  await page.keyboard.press('Enter')
  await expect(dialog).toContainText('Agents can connect.')
  await expect.poll(() => inFocus(page)).toBe('Save to the workspace')
  await page.keyboard.press('Escape')
  await expect.poll(() => statusSays(page).then((said) => said.state)).toBe('can')
  expect([...errors, ...failed]).toEqual([])
})

test('a server that stops and is started again: the status follows by itself, with no press, in a tab left in view', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  const there = { is: true }
  await standIn(page, there)
  const errors = await openApp(page, 'sample=ticket-to-pull-request')
  const state = () => statusSays(page).then((said) => said.state)
  await expect.poll(state).toBe('can')
  there.is = false
  await expect.poll(state, { timeout: 15_000 }).toBe('cannot')
  // Nothing is pressed and the tab is not hidden: the next asking finds the server that is back.
  there.is = true
  await expect.poll(state, { timeout: 15_000 }).toBe('can')
  expect(errors).toEqual([])
})

for (const shell of ['classic', 'simple'] as const) {
  test(`a page asks its server who it is once as it starts; a press that looks again asks once more (the ${shell} interface)`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 720 })
    const asked = await standIn(page, { is: true })
    // What each part goes on to once it knows of the server: the news to its own question, the dialog to a fresh reading.
    const went = { news: 0, fresh: 0 }
    page.on('request', (request) => {
      const { pathname, search } = new URL(request.url())
      if (pathname === '/api/update') went.news++
      if (pathname === '/api/connect' && search === '?fresh=1') went.fresh++
    })
    const errors = await openApp(page, `sample=ticket-to-pull-request&theme=dark${shell === 'simple' ? '&shell=lean' : ''}`)
    // The status and the news have their answer: every part that asks as the page starts has asked.
    await expect.poll(() => [asked.connect > 0, went.news > 0]).toEqual([true, true])
    expect(asked.health).toBe(1)

    // The dialog of the status looks again. The simple interface has no press on its plug: there the list of commands opens it.
    if (shell === 'classic') {
      const box = (await page.locator(STATUS).boundingBox())!
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
    } else {
      await page.keyboard.press('ControlOrMeta+k')
      await page.keyboard.type('Connect your own agent')
      await page.keyboard.press('Enter')
    }
    await expect(page.locator('.k-dialog')).toContainText('Agents can connect.')
    await expect.poll(() => went.fresh).toBe(1)
    expect(asked.health).toBe(2)
    expect(errors).toEqual([])
  })
}
