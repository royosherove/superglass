import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { markedAllSaid, MARK_ALL_TITLE } from '../src/factory/words/allIntended.ts'
import { listedAgain } from '../src/factory/words/runningFindings.ts'
import { openByKeys, SAID, said } from './fileKit.ts'
import { chordOf, openApp, viewAtRest } from './helpers.ts'
import { pressChord } from './keys.ts'

/**
 * A file that an older copy of the app saved with the key of its factory part, opened by File, Open diagram: the
 * message that counts the findings listed again has one button, Mark all findings as intended. A press marks
 * every row that the list shows and that can be left as it is, and one Undo brings them back. The button is
 * there only while the drawing of the message is in front.
 */

const OLDER = 'Signal box.superglass.json'
const SECOND = 'Goods yard.superglass.json'

/** The button beside a message, in the classic UI. */
const OFFER = '.chrome-toast-offer'

/**
 * The text of a file of a made drawing, as the app saves it. A signal box: Bell from the next box hands to
 * Signalman, Points check and Platform two; nothing leads to Siding, which hands to Platform two as well;
 * Signalman calls Spare flag, which takes no part in a run; Timetable stands alone. Five findings are about
 * running it: one will not run (the call), two can be left as they are (the failed work of Points check has no
 * way on, and no work gets to Siding) and two are ideas. With `older` the file bears the key of an older copy
 * of the app.
 */
async function fileOf(page: Page, id: string, name: string, older: boolean): Promise<string> {
  const saved = await page.evaluate(
    async ([id, name]) => {
      const store = () => window.__app.useDoc.getState()
      store().setDocument({ ...store().doc, id, name, nodes: {}, edges: {}, factory: { scenarios: [], kinds: [], office: { from: 7, to: 15, weekends: false }, kept: [] } })
      const layerId = store().doc.layers[0].id
      const row: Array<[id: string, concept: string, label: string]> = [
        ['bell', 'webhook', 'Bell from the next box'],
        ['signalman', 'ephemeral-agent', 'Signalman'],
        ['points', 'unit-tests', 'Points check'],
        ['siding', 'staging', 'Siding'],
        ['platform', 'production', 'Platform two'],
        ['flag', 'monitoring', 'Spare flag'],
        ['timetable', 'planning', 'Timetable'],
      ]
      row.forEach(([shape, concept, label], at) => store().addNode({ id: shape, concept, label, layerId, x: at * 240, z: 0 }))
      store().updateNode('flag', { factory: { role: 'none' } })
      const line = (source: string, target: string, role: 'flow' | 'call'): void => store().updateEdge(store().addEdge({ source, target }), { factory: { role } })
      line('bell', 'signalman', 'flow')
      line('signalman', 'points', 'flow')
      line('points', 'platform', 'flow')
      line('siding', 'platform', 'flow')
      line('signalman', 'flag', 'call')
      const out = await window.__app.exportApi.exportDiagram('json', {})
      const blob = out instanceof Blob ? out : ((out as { blob?: Blob; data?: Blob }).blob ?? (out as { data: Blob }).data)
      // Nothing of the drawing in the page is left to save, so the message of the opening says no word of a kept copy.
      store().markSaved()
      return blob.text()
    },
    [id, name] as const,
  )
  if (!older) return saved
  const stored = JSON.parse(saved) as { factory: Record<string, unknown> }
  return JSON.stringify({ ...stored, factory: { picture: true, ...stored.factory } }, null, 2)
}

/** The findings that the list shows with ideas not shown, and those among them that can be left as they are. */
const listed = (page: Page): Promise<{ shown: string[]; canBeLeft: number }> =>
  page.evaluate(() => {
    const rows = (window.__app.factory.build.findings() as Array<{ id: string; level: string; fixes: Array<{ id: string }> }>).filter((row) => row.level !== 'hint')
    return { shown: rows.map((row) => row.id), canBeLeft: rows.filter((row) => row.fixes.some((fix) => fix.id === 'intended')).length }
  })

const drawing = (page: Page): Promise<{ id: string; steps: number }> =>
  page.evaluate(() => ({ id: window.__app.useDoc.getState().doc.id as string, steps: window.__app.useDoc.getState().past.length as number }))

test('the message of an older file has one button that marks every finding that can be left, and no button over another drawing', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  const errors = await openApp(page, 'sample=tiny&mode=2d&view=build')
  await viewAtRest(page)
  // The dock is open: its head counts what the list shows.
  if (!(await page.getByTestId('build-dock').isVisible())) await pressChord(page, await chordOf(page, 'factory.dock'), 'windows')
  const second = await fileOf(page, 'goods-yard', 'Goods yard', false)
  const older = await fileOf(page, 'signal-box', 'Signal box', true)

  // The message counts the five; its one button says the title of the command and stands beside its words.
  await openByKeys(page, OLDER, older)
  const message = said(page, 'full', listedAgain(5))
  await expect(message).toBeVisible()
  await expect(message.locator('.chrome-toast__text')).toHaveText(`Opened “${OLDER}”. ${listedAgain(5)}`)
  const button = page.locator(OFFER)
  await expect(button).toHaveCount(1)
  await expect(button).toHaveText(MARK_ALL_TITLE)
  await expect(page.locator('.chrome-toast-kept button')).toHaveCount(2)
  const [wordsBox, buttonBox] = [await message.boundingBox(), await button.boundingBox()]
  expect(buttonBox!.x).toBeGreaterThanOrEqual(wordsBox!.x + wordsBox!.width)
  expect(buttonBox!.x + buttonBox!.width).toBeLessThanOrEqual(1280)
  const before = await listed(page)
  expect([before.shown.length, before.canBeLeft]).toEqual([3, 2])
  await expect(page.getByTestId('build-dock-count')).toHaveText('3')

  // A press marks the two that can be left, in one step, and says so with the way back.
  await button.hover()
  await button.click()
  await expect(page.getByTestId('build-dock-count')).toHaveText('1')
  expect((await listed(page)).canBeLeft).toBe(0)
  expect((await drawing(page)).steps).toBe(1)
  const [counts] = markedAllSaid(2, 1, '').split(' Undo')
  await expect(said(page, 'full', counts)).toBeVisible()
  await expect(button).toHaveCount(0)

  // Undo, by its chord: both rows are back.
  await pressChord(page, await chordOf(page, 'edit.undo'), 'windows')
  await expect(page.getByTestId('build-dock-count')).toHaveText('3')
  expect(await listed(page)).toEqual(before)

  // A second file without the key, whose drawing has findings of its own that can be left: no button stands over it.
  await openByKeys(page, SECOND, second)
  await expect(said(page, 'full', `Opened “${SECOND}”.`)).toBeVisible()
  await expect.poll(async () => (await drawing(page)).id).toBe('goods-yard')
  await expect(page.locator(OFFER)).toHaveCount(0)
  expect((await listed(page)).canBeLeft).toBe(2)

  // "Show recent messages" brings the message of the older file back with what it offered: still no button.
  await page.evaluate(() => window.__app.runCommand('help.messages'))
  await expect(said(page, 'full', listedAgain(5))).toBeVisible()
  await expect(page.locator('.chrome-toast-kept[data-offers]')).toHaveCount(1)
  await expect(page.locator(OFFER)).toHaveCount(0)
  expect([(await listed(page)).canBeLeft, (await drawing(page)).steps]).toEqual([2, 0])
  expect(errors).toEqual([])
})

test('in the simple interface the message stands on the place line with its button after the words, and a press marks', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  const errors = await openApp(page, 'sample=tiny&mode=2d&view=build&shell=lean')
  await viewAtRest(page)

  await openByKeys(page, OLDER, await fileOf(page, 'signal-box', 'Signal box', true))
  const words = page.locator(SAID.lean)
  await expect(words).toContainText(listedAgain(5))
  const button = page.getByTestId('lean-said').getByRole('button', { name: MARK_ALL_TITLE, exact: true })
  await expect(button).toBeVisible()
  await expect(page.getByTestId('lean-said').getByRole('button')).toHaveCount(1)
  const [wordsBox, buttonBox] = [await words.boundingBox(), await button.boundingBox()]
  expect(buttonBox!.x).toBeGreaterThanOrEqual(wordsBox!.x + wordsBox!.width)
  expect(buttonBox!.x + buttonBox!.width).toBeLessThanOrEqual(1280)

  await button.hover()
  await button.click()
  await expect.poll(async () => (await listed(page)).canBeLeft).toBe(0)
  expect((await drawing(page)).steps).toBe(1)
  const [counts] = markedAllSaid(2, 1, '').split(' Undo')
  await expect(words).toContainText(counts)
  expect(errors).toEqual([])
})
