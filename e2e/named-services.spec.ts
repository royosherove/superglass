import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { NAMED_SERVICES } from '../src/testing/namedServices.ts'
import { lastNodeIds, nodeCount, openApp, stageCentre } from './helpers.ts'

/**
 * The named services that have a shape of their own (GitHub Issues, Jira, Linear, Notion, E2B, Docker Sandboxes,
 * Claude Platform, Ollama, Octopus Deploy, Datadog) are found after "/" by their names, in both interfaces and both UIs, and land as their own shapes.
 * "github" and "claude" still lead to GitHub and to Claude Code.
 */

const INTERFACES = [
  { name: 'AI factory', query: 'sample=tiny&mode=2d' },
  { name: 'Basic', query: 'app=basic&sample=tiny&mode=2d' },
]
const SHELLS = [
  { name: 'the simple UI', shell: 'lean' },
  { name: 'the classic UI', shell: 'full' },
]
/** The older shapes that the first words of two of the names lead to, as before the services had shapes. */
const STILL_FIRST = [
  { typed: 'github', title: 'GitHub', concept: 'github' },
  { typed: 'claude', title: 'Claude Code', concept: 'claude-code' },
]

const inHand = (page: Page): Promise<string | null> => page.evaluate(() => window.__app.useUI.getState().placing?.concept ?? null)
const lit = (page: Page) => page.locator('[role="dialog"] [role="option"][aria-selected="true"]')
const laid = (page: Page, id: string): Promise<{ concept?: string; label: string; kind: string; fill: string }> =>
  page.evaluate((nodeId) => {
    const node = window.__app.useDoc.getState().doc.nodes[nodeId]
    return { concept: node.concept, label: node.label, kind: node.kind, fill: node.style.fill }
  }, id)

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
    test(`${name}, ${ui}: each of the named services ${shell === 'lean' ? 'is put on the drawing' : 'is taken in hand'} by its name typed after the slash and lands as its own shape; GitHub and Claude Code are still the first rows of their words`, async ({ page }) => {
      const errors = await openApp(page, `${query}&shell=${shell}`)

      for (const service of NAMED_SERVICES) {
        await takeByTyping(page, service.name.toLowerCase(), service.name, service.id)
        await letGo(page, service.name)
      }
      const datadog = NAMED_SERVICES.find((service) => service.id === 'datadog')!
      await takeByTyping(page, datadog.name.toLowerCase(), datadog.name, datadog.id)
      const id = await layAt(page, 260, 220)
      await expect.poll(() => laid(page, id)).toMatchObject({ concept: datadog.id, label: datadog.name })

      for (const { typed, title, concept } of STILL_FIRST) {
        await takeByTyping(page, typed, title, concept)
        await letGo(page, typed)
      }
      expect(errors).toEqual([])
    })
  }
}

test('AI factory, Classic shapes: Datadog and Monitoring side by side are the same outline in two colours', async ({ page }) => {
  const errors = await openApp(page, 'sample=tiny&mode=2d&shell=full')
  await page.evaluate(() => window.__app.useDoc.getState().setShapeTheme('classic'))
  await takeByTyping(page, 'datadog', 'Datadog', 'datadog')
  const datadog = await laid(page, await layAt(page, 60, 220))
  await takeByTyping(page, 'monitoring', 'Monitoring', 'monitoring')
  const monitoring = await laid(page, await layAt(page, 300, 220))
  expect(datadog).toMatchObject({ kind: 'box', fill: '#632ca6' })
  expect(monitoring).toMatchObject({ kind: 'box', fill: '#dfe5ee' })
  expect(errors).toEqual([])
})
