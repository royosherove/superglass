import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { ALWAYS_ON, NAMED_AGENTS } from '../src/testing/namedAgents.ts'
import { lastNodeIds, nodeCount, openApp, stageCentre } from './helpers.ts'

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
