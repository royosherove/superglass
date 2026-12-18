import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { ACCOUNT_ID_ROW, AWS_ACCOUNT_ID_FORM, NO_ACCOUNT_ID } from '../src/ui/inspector/accountIdWords.ts'
import { PART } from '../src/ui/inspector/partNames.ts'
import { STATE_ROW, STATES_DIFFER } from '../src/ui/inspector/stateWords.ts'
import { openApp, shapeOnPage, viewAtRest } from './helpers.ts'

/*
 * The row "Account id" of the side panel: a person selects an account zone and types, under its state, the id of
 * the account that the zone stands for. The drawing keeps the id, and Undo takes it back in one step. By real
 * keys and a real pointer, in the right bar.
 */

test.use({ viewport: { width: 1280, height: 800 } })

/** The drawing of the case: an account zone of AWS, an account zone of any cloud, and a box. */
const AWS = 'z_aws'
const CLOUD = 'z_cloud'
const BOX = 'n_box'

const panel = (page: Page) => page.getByTestId('inspector')
const field = (page: Page) => panel(page).getByRole('textbox', { name: ACCOUNT_ID_ROW, exact: true })
/** The rows of the name of the selected shapes, by what each is called. */
const rows = (page: Page) => panel(page).locator(`[data-part~="${PART.name}"] .k-field__label`)

const idOf = (page: Page, id: string) => page.evaluate((one) => (window.__app.useDoc.getState().doc.nodes[one].accountId as string | undefined) ?? null, id)
const idsOf = (page: Page) => Promise.all([AWS, CLOUD].map((id) => idOf(page, id)))
const keepsId = (page: Page, id: string) => page.evaluate((one) => 'accountId' in window.__app.useDoc.getState().doc.nodes[one], id)
const steps = (page: Page) => page.evaluate(() => window.__app.useDoc.getState().past.length as number)

async function layTheDrawing(page: Page): Promise<void> {
  await page.evaluate(
    ([aws, cloud, box]) => {
      const { useDoc, useUI, runCommand } = window.__app
      const store = useDoc.getState()
      store.removeNodes(Object.keys(store.doc.nodes))
      const layerId = store.doc.layers[0].id
      store.addNode({ id: aws, concept: 'aws-account', layerId, x: -340, z: 0, label: 'Billing' })
      store.addNode({ id: cloud, concept: 'cloud-account', layerId, x: 340, z: 0, label: 'Sandbox' })
      store.addNode({ id: box, kind: 'box', layerId, x: 0, z: 420, label: 'Notes' })
      useUI.getState().select({ nodeIds: [], edgeIds: [] })
      runCommand('view.fit')
    },
    [AWS, CLOUD, BOX] as const,
  )
  await viewAtRest(page)
}

/** A point of a zone where a press takes the zone: the middle of its west rim. The ground inside it is the drawing's. */
const rimOf = (page: Page, id: string) =>
  page.evaluate((zone) => {
    const { useDoc, bridge } = window.__app
    const { position, size } = useDoc.getState().doc.nodes[zone] as { position: { x: number; z: number }; size: { width: number } }
    const camera = bridge.root!.camera
    camera.updateMatrixWorld()
    const rect = bridge.root!.gl.domElement.getBoundingClientRect()
    const v = camera.position.clone().set(position.x - size.width / 2, 0, position.z).project(camera)
    return { x: rect.left + ((v.x + 1) / 2) * rect.width, y: rect.top + ((1 - v.y) / 2) * rect.height }
  }, id)

/** A press on the last of those shapes, after which the selection is those; with Shift it joins the selection. */
async function pressShape(page: Page, selected: string[], joins = false): Promise<void> {
  const last = selected[selected.length - 1]
  const at = last === BOX ? await shapeOnPage(page, last) : await rimOf(page, last)
  await page.mouse.move(at.x - 40, at.y - 30)
  await page.mouse.move(at.x, at.y, { steps: 5 })
  if (joins) await page.keyboard.down('Shift')
  await page.mouse.down()
  await page.mouse.up()
  if (joins) await page.keyboard.up('Shift')
  await expect.poll(() => page.evaluate(() => window.__app.useUI.getState().selection.nodeIds as string[])).toEqual(selected)
}

/** An id typed over what the field holds, and Enter. */
async function typeId(page: Page, id: string): Promise<void> {
  await field(page).click()
  await page.keyboard.press('ControlOrMeta+a')
  if (id === '') await page.keyboard.press('Backspace')
  else await page.keyboard.type(id)
  await page.keyboard.press('Enter')
}

/** One step of Undo from the stage: the field is left first, so that the key is the drawing's. */
async function undo(page: Page): Promise<void> {
  if (await field(page).evaluate((input) => input === document.activeElement)) await page.keyboard.press('Escape')
  await page.keyboard.press('ControlOrMeta+z')
}

test('the side panel of an account zone has the row Account id under the state: an id typed and Enter is kept, several zones take it together, an emptied field takes it off, and Undo takes each back in one step', async ({ page }) => {
  const errors = await openApp(page, 'sample=tiny&app=basic&mode=2d')
  await layTheDrawing(page)

  // A shape that is no account zone has no such row.
  await pressShape(page, [BOX])
  await expect(rows(page).last()).toHaveText(STATE_ROW)
  await expect(field(page)).toHaveCount(0)

  // An account zone of AWS that keeps no id: the last row under the state, empty, saying the form of an id of AWS.
  await pressShape(page, [AWS])
  await expect(rows(page).last()).toHaveText(ACCOUNT_ID_ROW)
  await expect(rows(page).nth((await rows(page).count()) - 2)).toHaveText(STATE_ROW)
  await expect(field(page)).toHaveValue('')
  await expect(field(page)).toHaveAttribute('placeholder', AWS_ACCOUNT_ID_FORM)

  // An id typed, then Enter: the drawing keeps it to the letter, in one step, and the keyboard stays in the field.
  const before = await steps(page)
  await typeId(page, '0042-prod')
  await expect.poll(() => idOf(page, AWS)).toBe('0042-prod')
  await expect(field(page)).toBeFocused()
  expect(await steps(page)).toBe(before + 1)

  // Two account zones whose ids differ say so, and an id typed goes to both in one step.
  await pressShape(page, [AWS, CLOUD], true)
  await expect(field(page)).toHaveValue('')
  await expect(field(page)).toHaveAttribute('placeholder', STATES_DIFFER)
  await typeId(page, 'team-a')
  await expect.poll(() => idsOf(page)).toEqual(['team-a', 'team-a'])
  expect(await steps(page)).toBe(before + 2)

  // An emptied field takes the id off both, and neither zone keeps a property of it.
  await typeId(page, '')
  await expect.poll(() => idsOf(page)).toEqual([null, null])
  expect([await keepsId(page, AWS), await keepsId(page, CLOUD)]).toEqual([false, false])
  await expect(field(page)).toHaveAttribute('placeholder', NO_ACCOUNT_ID)
  expect(await steps(page)).toBe(before + 3)

  // Undo, step by step, gives each zone its own id back.
  for (const was of [['team-a', 'team-a'], ['0042-prod', null], [null, null]]) {
    await undo(page)
    await expect.poll(() => idsOf(page)).toEqual(was)
  }
  expect(await steps(page)).toBe(before)
  expect(errors).toEqual([])
})
