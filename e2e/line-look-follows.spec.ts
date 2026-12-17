import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp } from './helpers.ts'

/**
 * In AI factory the Design tab says how much of a selected connector's look follows what the connector is in a
 * run: all of it while the look is as the app made it, and all but an end once a person picks that end in the
 * tab. "Look of its role" gives the end back. The example is "Ticket to merged pull request" in the flat view.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const HAND_OFF = 'e_new_ticket_to_agent'
const FOLLOWS = 'Dashes, width and ends follow what this connector is in a run until you change one here.'
const END_STAYS =
  'The end you chose stays. Dashes, width and the other end follow what this connector is in a run. Look of its role makes that end follow again.'

const connector = (page: Page) =>
  page.evaluate((id) => {
    const edge = window.__app.useDoc.getState().doc.edges[id]
    return { end: edge.style.arrowEnd, dash: edge.style.dash, chosen: edge.headsSaid ?? null }
  }, HAND_OFF)

test('the Design tab says that a connector’s look follows its role, that an end picked there stays while the rest follows, and Look of its role gives the end back', async ({ page }) => {
  const errors = await openApp(page, 'sample=ticket-to-pull-request&mode=2d&app=factory')
  await page.evaluate((id) => window.__app.useUI.getState().select({ nodeIds: [], edgeIds: [id] }), HAND_OFF)
  // The tab's section "Look" is folded in AI factory until a person opens it.
  const side = page.locator('.app__side')
  await side.getByRole('button', { name: 'Look', exact: true }).click()
  const look = side.getByTestId('connector-role-look')
  const back = look.getByRole('button', { name: 'Look of its role', exact: true })
  await expect(look.locator('p')).toBeVisible()
  await expect(look.locator('p')).toHaveText(FOLLOWS)
  await expect(back).toHaveCount(0)
  expect(await connector(page)).toEqual({ end: 'arrow', dash: 'solid', chosen: null })

  // An end picked in the tab's own list: it is the person's from now on, and the tab says what still follows.
  const endHead = side.locator('.k-field').filter({ has: page.locator('.k-field__label', { hasText: /^End head$/ }) })
  await endHead.locator('.k-select').click()
  await page.getByRole('option', { name: 'Dot', exact: true }).click()
  await expect.poll(() => connector(page)).toEqual({ end: 'dot', dash: 'solid', chosen: 'end' })
  await expect(look.locator('p')).toHaveText(END_STAYS)
  await expect(back).toBeVisible()

  await back.click()
  await expect.poll(() => connector(page)).toEqual({ end: 'arrow', dash: 'solid', chosen: null })
  await expect(look.locator('p')).toHaveText(FOLLOWS)
  await expect(back).toHaveCount(0)
  expect(errors).toEqual([])
})
