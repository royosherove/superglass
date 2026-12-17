import { expect, test } from '@playwright/test'
import { EMPTY_DIAGRAM_SUGGESTIONS, SUGGESTIONS } from '../src/ui/agent/thingsToAsk.ts'
import { appIsUp, nodeCount, servedByTheServer, viewAtRest } from './helpers.ts'
import { standInServer } from './voice/standIn.ts'

/*
 * WHAT THE EMPTY CHAT OFFERS TO ASK OVER THE EMPTY DIAGRAM OF A NEW INSTALL: five things that ask for a first
 * drawing. Once the diagram has a shape, the list is the one of a diagram with shapes.
 *
 * The page is opened without `openApp`, as e2e/first-screen.spec.ts opens its pages: a new browser. A stand-in
 * answers for the server, and no agent is asked anything.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const BOX = '[data-agent-message]'

test('the empty chat of a new browser offers five things that ask for a first drawing, and a press puts one in the message box; with a first shape on the diagram the list is the diagram’s', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await standInServer(page)
  await servedByTheServer(page)
  await page.goto('/')
  await appIsUp(page)
  await viewAtRest(page)
  expect(await nodeCount(page)).toBe(0)

  await page.keyboard.press('ControlOrMeta+j')
  // The agent works on diagrams of the workspace: the chat first offers to save this one there.
  await page.getByRole('button', { name: 'Save to the workspace and continue' }).click()
  const ideas = page.getByRole('list', { name: 'Things to ask' }).getByRole('button')
  await expect(ideas).toHaveText(EMPTY_DIAGRAM_SUGGESTIONS)

  await page.evaluate(() => {
    const { doc, addNode } = window.__app.useDoc.getState()
    addNode({ layerId: doc.layers[0].id, label: 'A shape', x: 0, z: 0 })
  })
  await expect(ideas).toHaveText(SUGGESTIONS)
  await page.evaluate(() => window.__app.useDoc.getState().undo())
  await expect(ideas).toHaveText(EMPTY_DIAGRAM_SUGGESTIONS)

  await ideas.first().click()
  await expect(page.locator(BOX)).toHaveValue(EMPTY_DIAGRAM_SUGGESTIONS[0])
  expect(errors).toEqual([])
})
