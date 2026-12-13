import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { MAKERS_PAGE, productFacts } from '../src/model/productFacts.ts'
import { ALWAYS_ON, NAMED_AGENTS } from '../src/testing/namedAgents.ts'
import { lastNodeIds, nodeCount, openApp, shapeOnPage, stageCentre } from './helpers.ts'

/**
 * The named agents that have a shape of their own (../src/testing/namedAgents.ts) are found after "/" by their
 * names, in both interfaces and both UIs, and land as their own shapes. "openc" still leads to OpenCode.
 */

const INTERFACES = [
  { name: 'AI factory', query: 'sample=tiny&mode=2d' },
  { name: 'Basic', query: 'app=basic&sample=tiny&mode=2d' },
]
const SHELLS = [
  { name: 'the simple UI', shell: 'lean' },
  { name: 'the classic UI', shell: 'full' },
]

const inHand = (page: Page): Promise<string | null> => page.evaluate(() => window.__app.useUI.getState().placing?.concept ?? null)
const lit = (page: Page) => page.locator('[role="dialog"] [role="option"][aria-selected="true"]')
const laid = (page: Page, id: string): Promise<{ concept?: string; label: string; art?: string }> =>
  page.evaluate((nodeId) => {
    const node = window.__app.useDoc.getState().doc.nodes[nodeId]
    return { concept: node.concept, label: node.label, art: node.art }
  }, id)
const pictureOf = (page: Page, art: string | undefined): Promise<string> => page.evaluate((id) => JSON.stringify(window.__app.art.packArtwork(id)), art)

/** Clicks the shape in hand onto the stage and answers the id of what landed. */
async function layAt(page: Page, dx: number, dy: number): Promise<string> {
  const before = await nodeCount(page)
  const centre = await stageCentre(page)
  await page.mouse.click(centre.x + dx, centre.y + dy)
  await expect.poll(() => nodeCount(page)).toBe(before + 1)
  const [id] = await lastNodeIds(page, 1)
  // The new shape's name is being edited: leave it as it is.
  await page.keyboard.press('Escape')
  return id
}

/** Takes a shape in hand by what is typed after "/". With a shape selected AI factory would lay it at once, joined to it. */
async function takeByTyping(page: Page, typed: string, title: string, concept: string): Promise<void> {
  await page.evaluate(() => window.__app.useUI.getState().clearSelection())
  await page.keyboard.press('/')
  await page.keyboard.type(typed)
  await expect(lit(page), typed).toContainText(title)
  await page.keyboard.press('Enter')
  await expect.poll(() => inHand(page), typed).toBe(concept)
}

/** Lets the shape in hand go again. */
async function letGo(page: Page, said: string): Promise<void> {
  await page.keyboard.press('Escape')
  await expect.poll(() => inHand(page), said).toBeNull()
}

for (const { name, query } of INTERFACES) {
  for (const { name: ui, shell } of SHELLS) {
    test(`${name}, ${ui}: each of the nine named agents is taken in hand by its name typed after the slash and lands as its own shape; OpenCode is still the first row of openc`, async ({ page }) => {
      const errors = await openApp(page, `${query}&shell=${shell}`)

      for (const agent of NAMED_AGENTS) {
        await takeByTyping(page, agent.name.toLowerCase(), agent.name, agent.id)
        await letGo(page, agent.name)
      }
      const [openclaw] = NAMED_AGENTS
      await takeByTyping(page, openclaw.name.toLowerCase(), openclaw.name, openclaw.id)
      const id = await layAt(page, 260, 220)
      await expect.poll(() => laid(page, id)).toMatchObject({ concept: openclaw.id, label: openclaw.name })

      await takeByTyping(page, 'openc', 'OpenCode', 'opencode')
      await letGo(page, 'openc')
      expect(errors).toEqual([])
    })
  }
}

test('AI factory, Icon tiles: OpenClaw and Meta Muse beside Always-on agent are each a picture of its own', async ({ page }) => {
  const errors = await openApp(page, 'sample=tiny&mode=2d&shell=full')
  const [openclaw] = NAMED_AGENTS
  await takeByTyping(page, openclaw.name.toLowerCase(), openclaw.name, openclaw.id)
  const own = await laid(page, await layAt(page, 60, 220))
  await takeByTyping(page, 'always-on agent', 'Always-on agent', ALWAYS_ON)
  const general = await laid(page, await layAt(page, 300, 220))
  expect(own.art).toBe(`tiles/${openclaw.id}`)
  expect(general.art).toBe(`tiles/${ALWAYS_ON}`)
  expect(await pictureOf(page, own.art)).not.toBe(await pictureOf(page, general.art))
  expect(await pictureOf(page, own.art)).toContain('#c8402f')
  const muse = NAMED_AGENTS.find((agent) => agent.id === 'meta-muse')!
  await takeByTyping(page, muse.name.toLowerCase(), muse.name, muse.id)
  const museLaid = await laid(page, await layAt(page, 540, 220))
  expect(museLaid.art).toBe(`tiles/${muse.id}`)
  expect(await pictureOf(page, museLaid.art)).not.toBe(await pictureOf(page, general.art))
  expect(await pictureOf(page, museLaid.art)).toContain('#0668e1')
  expect(errors).toEqual([])
})

/** Where the card of a named agent is tried: in the default interface with every panel, and in Basic as the simple UI opens. */
const CARD_PLACES = [
  { name: 'AI factory, the classic UI', query: 'sample=tiny&mode=2d&shell=full', factory: true },
  { name: 'Basic, the simple UI', query: 'app=basic&sample=tiny&mode=2d&shell=lean', factory: false },
]

for (const { name, query, factory } of CARD_PLACES) {
  test(`${name}: the card of a named agent says what the product is in two sentences and has a link to its maker's page that opens a new tab with no referrer; by keys the open card reaches the link`, async ({ page, context, baseURL }) => {
    // No maker's site is asked: every request to another host than the app's own is answered here, and counted.
    const elsewhere: string[] = []
    await context.route(
      (url) => url.host !== new URL(baseURL!).host,
      (route) => {
        elsewhere.push(route.request().url())
        return route.fulfill({ status: 204, body: '' })
      },
    )
    const errors = await openApp(page, query)
    const openclaw = NAMED_AGENTS[0]
    const product = productFacts(openclaw.id)!
    await takeByTyping(page, openclaw.name.toLowerCase(), openclaw.name, openclaw.id)
    const id = await layAt(page, 260, 220)

    // After a press no card comes until the hand has left the shape: it leaves, and comes to rest on it.
    const at = await shapeOnPage(page, id)
    await page.mouse.move(at.x - 120, at.y - 8, { steps: 4 })
    await page.mouse.move(at.x, at.y, { steps: 8 })
    const card = page.locator('.whatis')
    const said = card.locator('.whatis__product p')
    await expect(said).toHaveText([product.is, `${MAKERS_PAGE} (${new URL(product.page).hostname})`])
    if (factory) await expect(card.locator('.whatis__sentence')).toHaveCount(0)
    await expect(card.getByRole('link')).toHaveCount(1)
    const link = card.getByRole('link', { name: MAKERS_PAGE, exact: true })
    await expect(link).toHaveAttribute('href', product.page)
    await expect(link).toHaveAttribute('target', '_blank')
    await expect(link).toHaveAttribute('rel', 'noopener noreferrer')

    // The card takes the pointer: the hand goes from the shape onto the link, and the card still stands.
    await expect(card).toHaveCSS('pointer-events', 'auto')
    const onLink = (await link.boundingBox())!
    await page.mouse.move(onLink.x + onLink.width / 2, onLink.y + onLink.height / 2, { steps: 12 })
    await expect.poll(() => link.evaluate((it) => it.matches(':hover'))).toBe(true)
    await expect(said.first()).toHaveText(product.is)

    // By keys: the shape selected, the command run from the list of commands, and the link holds the keyboard.
    await page.keyboard.press('Escape')
    await page.mouse.click(at.x, at.y)
    await expect.poll(() => page.evaluate(() => window.__app.useUI.getState().selection.nodeIds)).toEqual([id])
    const title = await page.evaluate(() => window.__app.allCommands().find((command: { id: string }) => command.id === 'whatIs.open')!.title as string)
    await page.keyboard.press('ControlOrMeta+k')
    await expect(page.locator('input:focus')).toBeVisible()
    await page.keyboard.type(title)
    await page.keyboard.press('Enter')
    const open = page.getByRole('dialog', { name: `What ${openclaw.name} is` })
    await expect(open.locator('.whatis__product p').first()).toHaveText(product.is)
    await expect(open.getByRole('link', { name: MAKERS_PAGE, exact: true })).toBeFocused()
    await page.keyboard.press('Tab')
    await page.keyboard.press('Shift+Tab')
    await expect(open.getByRole('link', { name: MAKERS_PAGE, exact: true })).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(open).toHaveCount(0)

    expect(elsewhere).toEqual([])
    expect(context.pages()).toHaveLength(1)
    expect(errors).toEqual([])
  })
}
