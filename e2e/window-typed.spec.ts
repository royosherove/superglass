import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { ui } from './helpers.ts'
import { madeMicrophone, openOnWorkspaceDiagram, standInServer } from './voice/standIn.ts'

/*
 * A window of the app that is asked for while the keyboard rests in the box of the chat: where the person who
 * asked the agent of the chat left it.
 *
 * No server of the app runs. The workspace and the chat are stood in (./voice/standIn.ts), and a list of actions
 * is written into the next answer of the stream of the drawing, as e2e/window-asked.spec.ts writes one; what the
 * page says of it is read from its report.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const BOX = '[data-agent-message]'
const OPENED = ['done; the window “Settings” is open on the page of the person.']
const TYPING = ["dropped: the hand was busy. The person's hand was busy (typing): nothing was changed. Try again."]

/** The stream of the drawing of the stand-in workspace, with the lists of actions that a caller sends to its page. */
async function streamOf(page: Page) {
  let revision = 0
  let unsaid: string[] = []
  let requests = 0
  const did = new Map<number, string[]>()
  // The revision that the stand-in keeps, counted beside it: the stream says it as a server does.
  await page.route(
    (url) => /^\/api\/diagrams(\/[^/]+)?$/.test(url.pathname),
    (route) => {
      const method = route.request().method()
      if (method === 'POST') revision = 1
      if (method === 'PUT') revision += 1
      return route.fallback()
    },
  )
  await page.route(
    (url) => /^\/api\/diagrams\/[^/]+\/(ui|events)$/.test(url.pathname),
    (route) => {
      const request = route.request()
      const [, written, rest] = /^\/api\/diagrams\/([^/]+)\/(ui|events)$/.exec(new URL(request.url()).pathname) ?? []
      if (rest === 'ui') {
        const report = JSON.parse(request.postData() ?? '{}') as { request?: number; did?: string[] }
        if (typeof report.request === 'number' && Array.isArray(report.did)) did.set(report.request, report.did)
        return route.fulfill({ json: {} })
      }
      const id = decodeURIComponent(written)
      const lists = unsaid.map((list) => `event: ui\ndata: ${JSON.stringify({ id, revision, ...JSON.parse(list) })}\n\n`)
      unsaid = []
      return route.fulfill({ contentType: 'text/event-stream', body: `retry: 300\n\nevent: hello\ndata: ${JSON.stringify({ id, revision })}\n\n${lists.join('')}` })
    },
  )
  return {
    /** Sends the page a list that opens Settings at the packs, and answers with what the page says of it. */
    async opensPacks(): Promise<string[]> {
      const request = ++requests
      unsaid.push(JSON.stringify({ actions: [{ type: 'open', what: 'settings', at: 'packs' }], by: 'mcp', request }))
      await expect.poll(() => did.get(request), { timeout: 30_000 }).toBeDefined()
      return did.get(request)!
    },
  }
}

/** The app on a drawing of the workspace with the chat open, and the keyboard in its box. */
async function chatOpen(page: Page) {
  await madeMicrophone(page)
  await standInServer(page)
  const stream = await streamOf(page)
  const errors = await openOnWorkspaceDiagram(page)
  await page.locator(BOX).click()
  await expect(page.locator(BOX)).toBeFocused()
  return { stream, errors }
}

/** What holds the keyboard: the element by its tag and its role, and whether it is the box of the chat. */
const keyboardOn = (page: Page): Promise<string> =>
  page.evaluate((box) => {
    const at = document.activeElement
    return at?.matches(box) ? 'the box of the chat' : `${at?.tagName} ${at?.getAttribute('role') ?? ''}`.trim()
  }, BOX)

/** What a key could change: what the app keeps of its windows and settings, what the browser keeps, the drawing, the address and the count of windows on the page. */
const stateOf = (page: Page): Promise<string> =>
  page.evaluate(() => {
    const { useDoc, useUI } = window.__app
    const { toasts: _toasts, ...kept } = useUI.getState()
    return JSON.stringify([kept, { ...localStorage }, useDoc.getState().doc, location.href, document.querySelectorAll('[role="dialog"]').length])
  })

test('from the empty box of the chat Settings opens at the packs with the keyboard on the window, Enter and Space change nothing, and Escape gives the keyboard back to the box', async ({ page }, testInfo) => {
  test.slow()
  const { stream, errors } = await chatOpen(page)
  await expect(page.locator(BOX)).toHaveValue('')
  expect(await stream.opensPacks()).toEqual(OPENED)
  const settings = page.getByRole('dialog', { name: 'Settings', exact: true })
  await expect(settings.getByRole('tab', { name: 'Packs', selected: true })).toBeVisible()
  await expect.poll(() => keyboardOn(page)).toBe('DIV dialog')
  await page.screenshot({ path: testInfo.outputPath('settings-over-the-chat.png') })
  const before = await stateOf(page)
  for (const key of ['Enter', 'Space']) {
    await page.keyboard.press(key)
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))))
    expect(await stateOf(page), key).toBe(before)
  }
  await page.keyboard.press('Escape')
  await expect(settings).toHaveCount(0)
  await expect.poll(() => keyboardOn(page)).toBe('the box of the chat')
  await expect(page.locator(BOX)).toHaveValue('')
  await page.screenshot({ path: testInfo.outputPath('the-chat-after-the-window.png') })
  expect(errors).toEqual([])
})

test('with letters in the box of the chat the window is dropped: the letters stand and the keyboard stays in the box', async ({ page }) => {
  test.slow()
  const { stream, errors } = await chatOpen(page)
  await page.keyboard.type('Rye')
  expect(await stream.opensPacks()).toEqual(TYPING)
  expect(await ui<string | null>(page, 'dialog')).toBeNull()
  await expect(page.locator(BOX)).toHaveValue('Rye')
  expect(await keyboardOn(page)).toBe('the box of the chat')
  expect(errors).toEqual([])
})
