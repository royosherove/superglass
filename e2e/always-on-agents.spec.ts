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

/** Clicks the shape in hand onto the stage and answers the id of what landed; in the simple UI, the id of the shape that the list has just put on the drawing. */
async function layAt(page: Page, dx: number, dy: number): Promise<string> {
  // In the simple UI the list's Return has put the shape on the drawing already: nothing is in the hand to click down.
  if (!(await simple(page))) {
    const before = await nodeCount(page)
    const centre = await stageCentre(page)
    await page.mouse.click(centre.x + dx, centre.y + dy)
    await expect.poll(() => nodeCount(page)).toBe(before + 1)
  }
  const [id] = await lastNodeIds(page, 1)
  // The new shape's name is being edited: leave it as it is.
  await page.keyboard.press('Escape')
  return id
}

/** Whether the page is in the simple UI, where the list's Return puts a shape on the drawing. */
const simple = (page: Page): Promise<boolean> => page.evaluate(() => document.querySelector('.app--lean') !== null)

/**
 * Takes a shape by what is typed after "/". In the classic UI it waits in the hand (with a shape selected AI factory
 * would lay it at once, joined to it). In the simple UI the same Return puts it on the drawing as a shape of its own,
 * its name open.
 */
async function takeByTyping(page: Page, typed: string, title: string, concept: string): Promise<void> {
  await page.evaluate(() => window.__app.useUI.getState().clearSelection())
  const before = await nodeCount(page)
  await page.keyboard.press('/')
  await page.keyboard.type(typed)
  await expect(lit(page), typed).toContainText(title)
  await page.keyboard.press('Enter')
  if (!(await simple(page))) {
    await expect.poll(() => inHand(page), typed).toBe(concept)
    return
  }
  await expect.poll(() => nodeCount(page), typed).toBe(before + 1)
  await expect(page.locator('[data-testid="label-editor"] textarea'), typed).toBeFocused()
  const [id] = await lastNodeIds(page, 1)
  expect(await page.evaluate((nodeId) => window.__app.useDoc.getState().doc.nodes[nodeId].concept, id), typed).toBe(concept)
}

/** Lets the shape in hand go again. */
async function letGo(page: Page, said: string): Promise<void> {
  await page.keyboard.press('Escape')
  await expect.poll(() => inHand(page), said).toBeNull()
}

for (const { name, query } of INTERFACES) {
  for (const { name: ui, shell } of SHELLS) {
    test(`${name}, ${ui}: each of the nine named agents ${shell === 'lean' ? 'is put on the drawing' : 'is taken in hand'} by its name typed after the slash and lands as its own shape; OpenCode is still the first row of openc`, async ({ page }) => {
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

/** Where this browser keeps the size of the interface text, as e2e/text-size-fit.spec.ts keeps it before the page opens. */
const TEXT_SIZE_KEY = 'superglass.textSize'
/** The first words of what the person of the case wrote about the agent. */
const OWN_WORDS = 'My own words begin here: see '

for (const { name, query } of CARD_PLACES) {
  test(`${name}: at the largest text the card of a named agent with words of a person and two neighbours shows the first lines of those words; the sentences about the product give way first; the link, More and the map are whole and nothing is drawn outside the card`, async ({ page, context, baseURL }) => {
    // No maker's site is asked: every request to another host than the app's own is answered here, and counted.
    const elsewhere: string[] = []
    await context.route(
      (url) => url.host !== new URL(baseURL!).host,
      (route) => {
        elsewhere.push(route.request().url())
        return route.fulfill({ status: 204, body: '' })
      },
    )
    await page.setViewportSize({ width: 1280, height: 720 })
    await page.addInitScript((key) => {
      if (window.localStorage.getItem(key) === null) window.localStorage.setItem(key, JSON.stringify({ step: '150' }))
    }, TEXT_SIZE_KEY)
    const errors = await openApp(page, query)
    await expect(page.locator('html')).toHaveAttribute('data-text-size', '150')
    const hermes = NAMED_AGENTS.find((agent) => agent.id === 'hermes-agent')!
    const product = productFacts(hermes.id)!
    await takeByTyping(page, hermes.name.toLowerCase(), hermes.name, hermes.id)
    const id = await layAt(page, 260, 220)
    // Ten lines of the person's own, the first with a link to the app's own address, and a shape on each side.
    await page.evaluate(
      ({ id, address, first }) => {
        const store = window.__app.useDoc.getState() as unknown as {
          doc: { nodes: Record<string, unknown> }
          addEdge(edge: { source: string; target: string }): unknown
          explain(nodes: string[], edges: string[], explanation: unknown): unknown
        }
        const [before, after] = Object.keys(store.doc.nodes).filter((one) => one !== id)
        store.addEdge({ source: before, target: id })
        store.addEdge({ source: id, target: after })
        const line = (n: number) => ({ block: 'text', runs: [{ text: `Line ${n} of what I wrote about this agent.` }] })
        const blocks = [{ block: 'text', runs: [{ text: first }, { text: 'the runbook', link: address }, { text: '.' }] }, ...Array.from({ length: 9 }, (_, i) => line(i + 2))]
        store.explain([id], [], { id: 'x_e2e', blocks })
        window.__app.useUI.getState().clearSelection()
      },
      { id, address: `${new URL(page.url()).origin}/?sample=tiny`, first: OWN_WORDS },
    )

    // After a press no card comes until the hand has left the shape: it leaves, and comes to rest on it.
    const at = await shapeOnPage(page, id)
    await page.mouse.move(at.x - 120, at.y - 8, { steps: 4 })
    await page.mouse.move(at.x, at.y, { steps: 8 })
    const card = page.locator('.whatis')
    const words = card.locator('.whatis__words .explain-cut')
    await expect(words).toContainText(OWN_WORDS)
    await expect(card.getByRole('button', { name: 'More' })).toBeVisible()

    // The sentences about the product gave way, to no fewer than two of their lines; the words have the room that leaves:
    // the card draws the map of the neighbours too, so the first line and half the next.
    const sentences = card.locator('.whatis__is')
    await expect(sentences).toHaveText(product.is)
    await expect(sentences).toHaveAttribute('data-cut', 'true')
    const lines = (box: typeof words) => box.evaluate((el) => Math.round((10 * el.getBoundingClientRect().height) / parseFloat(getComputedStyle(el.querySelector('p')!).lineHeight)) / 10)
    await expect.poll(() => lines(sentences), 'lines of the sentences about the product').toBeGreaterThanOrEqual(2)
    await expect.poll(() => lines(words), 'lines of the person’s own words').toBeGreaterThanOrEqual(1.5)
    expect(await words.evaluate((el) => el.querySelector('p')!.getBoundingClientRect().bottom <= el.getBoundingClientRect().bottom + 1), 'the first line of the words is in their box').toBe(true)

    // The link is whole and in the card; nothing of the card is past its plate; the card is no higher than its most.
    const link = card.getByRole('link', { name: MAKERS_PAGE, exact: true })
    await expect(link).toHaveAttribute('href', product.page)
    const drawn = await card.evaluate((el) => {
      const plate = el.getBoundingClientRect()
      const inside = (box: DOMRect) => box.top >= plate.top - 1 && box.bottom <= plate.bottom + 1 && box.left >= plate.left - 1 && box.right <= plate.right + 1
      const parts = [...el.querySelectorAll(':scope > :not(.whatis__product), .whatis__product > *')]
      return {
        past: parts.filter((part) => !inside(part.getBoundingClientRect())).map((part) => part.className),
        link: inside(el.querySelector('.whatis__product a')!.getBoundingClientRect()),
        over: Math.max(0, plate.height - parseFloat(getComputedStyle(el).maxHeight)),
      }
    })
    expect(drawn).toEqual({ past: [], link: true, over: 0 })
    await expect(card.locator('.neighbours')).toBeVisible()

    expect(elsewhere).toEqual([])
    expect(errors).toEqual([])
  })
}
