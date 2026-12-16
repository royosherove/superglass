import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { TECH } from '../src/name.mjs'
import { openApp, viewAtRest } from './helpers.ts'
import { PLAY_KEY } from './keys.ts'

test.use({ viewport: { width: 1280, height: 720 } })

/*
 * One file is kept for a drawing, whatever ending its file has: a drawing that is known to live in a file is
 * saved again under that file's ending, under today's technical word or an earlier one, and a drawing that
 * lives in no file gets the ending that is written. A scripted browser is handed no file dialog, so Save is a
 * download, and the download's name is the name that a dialog would propose.
 */

/** Every ending under which a drawing's file is read, the one that a new file gets, and one that only a file that is there can have. */
const ENDINGS = TECH.drawing.read
const WRITTEN = TECH.drawing.written
const OTHER = ENDINGS.find((end) => end !== WRITTEN) ?? WRITTEN

/** Where a person reads a message: a pop-up in the classic UI, the right of the line at the top in the simple UI. */
const SAID = { full: '.chrome-toast', lean: '[data-testid="lean-place"] [data-testid="lean-said"] .lean-said__words' }

/** The key under which the app keeps the facts of the drawing that it keeps by itself, its id among them (`AUTOSAVE_META_KEY` of src/persistence/storage.ts). */
const KEPT_FACTS_UNDER = `${TECH.browserPrefix.written}autosave.meta.v1`

/** The drawing on the stage as the text of a file of its own, under another id and name. */
const asFile = (page: Page, id: string, name: string) => page.evaluate(([as, named]) => JSON.stringify({ ...window.__app.useDoc.getState().doc, id: as, name: named }), [id, name])

const onStage = (page: Page) => page.evaluate(() => window.__app.useDoc.getState().doc.name)

/** File, Open diagram by its keys, answered with a file of that name. */
async function openByKeys(page: Page, file: string, text: string): Promise<void> {
  const chooser = page.waitForEvent('filechooser')
  // A scripted browser closes a dialog by itself until the page has had the word to hand it over: the page answers the view's rest after it.
  await viewAtRest(page)
  await page.keyboard.press('ControlOrMeta+o')
  await (await chooser).setFiles({ name: file, mimeType: 'application/json', buffer: Buffer.from(text) })
}

/** Lets a file of that name go on the stage. */
async function letGo(page: Page, file: string, text: string): Promise<void> {
  await page.evaluate(
    ([name, body]) => {
      const carried = new DataTransfer()
      carried.items.add(new File([body], name, { type: 'application/json' }))
      const under = document.elementFromPoint(600, 380)!
      const event = (type: string) => new DragEvent(type, { bubbles: true, cancelable: true, clientX: 600, clientY: 380, dataTransfer: carried })
      under.dispatchEvent(event('dragenter'))
      under.dispatchEvent(event('dragover'))
      under.dispatchEvent(event('drop'))
    },
    [file, text],
  )
}

/** Save by its keys, and the name of the file that it downloads. */
async function saved(page: Page): Promise<string> {
  const [download] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('ControlOrMeta+s')])
  return download.suggestedFilename()
}

for (const [ui, shell] of [
  ['the classic UI', 'full'],
  ['the simple UI', 'lean'],
] as const) {
  test(`in ${ui} a file of either ending that is opened by File, Open diagram, and one that is let go on the stage, is saved again under its own ending`, async ({ page }) => {
    const errors = await openApp(page, `sample=tiny&mode=2d&shell=${shell}`)
    for (const [n, end] of ENDINGS.entries()) {
      const opened = `Opened ${n + 1}`
      await openByKeys(page, `${opened}${end}`, await asFile(page, `d_opened_${n}`, opened))
      await expect.poll(() => onStage(page), { timeout: 60_000 }).toBe(opened)
      expect(await saved(page)).toBe(`${opened}${end}`)

      const dropped = `Let go ${n + 1}`
      await letGo(page, `${dropped}${end}`, await asFile(page, `d_dropped_${n}`, dropped))
      await expect.poll(() => onStage(page), { timeout: 60_000 }).toBe(dropped)
      expect(await saved(page)).toBe(`${dropped}${end}`)
    }
    expect(errors).toEqual([])
  })

  test(`in ${ui} a file that is no diagram is told every ending under which a diagram’s file is read, today’s first`, async ({ page }) => {
    const errors = await openApp(page, `sample=tiny&mode=2d&shell=${shell}`)
    await openByKeys(page, 'package.json', '{ "name": "checkout", "version": "1.0.0" }')
    await expect(page.locator(SAID[shell]).filter({ hasText: 'package.json' })).toContainText(`(its name ends in ${ENDINGS.join(' or ')}), or a draw.io file.`, { timeout: 60_000 })
    expect(errors).toEqual([])
  })

  test(`in ${ui} a run that is saved as a file is downloaded under the ending that the declaration writes, and the message says its name`, async ({ page }) => {
    const errors = await openApp(page, `sample=ticket-to-pull-request&mode=2d&shell=${shell}`)
    // The handle names the factory's side as soon as one part of it has loaded: the run's store comes with the runtime.
    await page.waitForFunction(() => !!window.__app.factory?.useRun)
    await page.keyboard.press(PLAY_KEY)
    // The command saves a whole run: one that is there and worked out.
    await page.waitForFunction(() => window.__app.factory.useRun.getState().run !== null && window.__app.factory.useRun.getState().status === 'ready', null, { timeout: 60_000 })
    const scenario = await page.evaluate(() => window.__app.factory.useRun.getState().run.scenario.name as string)
    const name = `${scenario}${TECH.run.written}`

    const title = await page.evaluate(() => (window.__app.allCommands() as Array<{ id: string; title: string }>).find((command) => command.id === 'run.save')!.title)
    await page.keyboard.press('ControlOrMeta+k')
    await page.keyboard.type(title)
    await expect(page.locator('[role="option"][data-command="run.save"]')).toBeVisible()
    const [download] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('Enter')])
    expect(download.suggestedFilename()).toBe(name)
    await expect(page.locator(SAID[shell]).filter({ hasText: 'Downloaded' })).toContainText(name, { timeout: 60_000 })
    expect(errors).toEqual([])
  })
}

test('a drawing that the browser kept of a file is saved in a new tab under that file’s ending, and a new drawing under the ending that is written', async ({ page, context }) => {
  const errors = await openApp(page)
  await openByKeys(page, `Kept${OTHER}`, await asFile(page, 'd_kept', 'Kept'))
  await expect.poll(() => onStage(page), { timeout: 60_000 }).toBe('Kept')
  // The browser has kept the drawing once the facts beside its kept copy name it.
  const keptId = () => page.evaluate((key) => (JSON.parse(localStorage.getItem(key) ?? '{}') as { id?: string }).id, KEPT_FACTS_UNDER)
  await expect.poll(keptId, { timeout: 60_000 }).toBe('d_kept')

  // A new tab shares what the browser keeps and remembers no file of its own: it names no example, so the kept drawing comes back.
  const tab = await context.newPage()
  const tabErrors = await openApp(tab, 'mode=2d')
  await expect.poll(() => onStage(tab), { timeout: 60_000 }).toBe('Kept')
  expect(await saved(tab)).toBe(`Kept${OTHER}`)

  // File's "New diagram" by its keys: a drawing that lives in no file.
  await tab.keyboard.press('Alt+ControlOrMeta+n')
  await expect.poll(() => onStage(tab), { timeout: 60_000 }).not.toBe('Kept')
  expect(await saved(tab)).toBe(`${await onStage(tab)}${WRITTEN}`)
  expect([...errors, ...tabErrors]).toEqual([])
})
