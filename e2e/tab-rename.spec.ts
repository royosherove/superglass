import { readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import type { APIRequestContext, Locator, Page } from '@playwright/test'
import { headersSaying, isHealthName } from '../src/api/wire.mjs'
import { NAME } from '../src/name.mjs'
import { openApp, stageCentre, viewAtRest } from './helpers.ts'
import { pressChord } from './keys.ts'

/**
 * A double click on a tab of an open diagram renames the diagram where its name stands, in the advanced UI and in
 * the simple UI alike. Here a person does it with the real pointer and real keys in a window of 1280 x 720.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const TAB = '.doc-tabs [role="tab"]'
const FIELD = 'input[aria-label="Diagram name"]'
const FILE = 'src/persistence/testing/old/dev-workflow.arch3d.json'
const FIRST = 'Agent platform 2027'
const UIS = [
  ['the advanced UI', ''],
  ['the simple UI', 'shell=lean'],
] as const

/** The tabs as the strip names them, the one in front with a star; a tab whose name is being typed is not among them. */
const tabs = (page: Page) => page.locator(TAB).evaluateAll((all) => all.map((tab) => `${tab.textContent}${tab.getAttribute('aria-selected') === 'true' ? '*' : ''}`))
const tabNamed = (page: Page, name: string): Locator => page.locator(TAB, { hasText: new RegExp(`^${name}$`) })
const undoSteps = (page: Page) => page.evaluate(() => window.__app.useDoc.getState().past.length as number)
const nameOnStage = (page: Page) => page.evaluate(() => window.__app.useDoc.getState().doc.name as string)
/** The name at the top of the window: the title of the top bar, or the name of the simple UI's top line. */
const nameAtTop = (page: Page) => page.locator('.chrome-title__name, .lean-name__button').first()
const tabField = (page: Page) => page.locator(`.doc-tabs ${FIELD}`)
/** What is selected in the field that has the keyboard. */
const selected = (page: Page) =>
  page.evaluate(() => {
    const field = document.activeElement
    return field instanceof HTMLInputElement ? field.value.slice(field.selectionStart ?? 0, field.selectionEnd ?? 0) : null
  })
/** Where each tab stands on the strip, with its cross. */
const boxes = (page: Page) =>
  page.locator('.doc-tabs__tab').evaluateAll((all) =>
    all.map((tab) => {
      const box = tab.getBoundingClientRect()
      return [box.left, box.width]
    }),
  )

const fileNamed = (name: string) => ({
  name: `${name}.superglass.json`,
  mimeType: 'application/json',
  buffer: Buffer.from(JSON.stringify({ ...JSON.parse(readFileSync(FILE, 'utf8')), id: `d_${name.toLowerCase().replace(/\W+/g, '_')}`, name })),
})

/** Opens a file of that name by the key of “Open diagram”: it gets a tab of its own beside the one in front. */
async function openFile(page: Page, name: string): Promise<void> {
  const chooser = page.waitForEvent('filechooser')
  await viewAtRest(page)
  await pressChord(page, 'Mod+O', 'windows')
  await (await chooser).setFiles(fileNamed(name))
  await expect.poll(() => tabs(page)).toContain(`${name}*`)
}

/** The middle of what the locator finds, on the page. */
async function middleOf(where: Locator): Promise<{ x: number; y: number }> {
  const box = await where.boundingBox()
  expect(box).not.toBeNull()
  return { x: box!.x + box!.width / 2, y: box!.y + box!.height / 2 }
}

/** A double click of the real pointer at the middle of the name on the tab called `name`. */
async function doubleClickTab(page: Page, name: string): Promise<void> {
  const { x, y } = await middleOf(tabNamed(page, name).locator('.doc-tabs__label'))
  await page.mouse.dblclick(x, y)
}

for (const [ui, query] of UIS) {
  test(`${ui}: a double click on a tab turns its name into a field with the whole name selected; a word and Enter rename the diagram on the tab, at the top of the window and in the title of the browser’s tab, in one step of Undo; Esc and an emptied field leave the name; a click elsewhere keeps it`, async ({ page }) => {
    await openApp(page, query)
    await openFile(page, 'Plan two')
    expect(await tabs(page)).toEqual([FIRST, 'Plan two*'])

    await doubleClickTab(page, 'Plan two')
    await expect(tabField(page)).toBeFocused()
    await expect(page.locator(FIELD)).toHaveCount(1)
    await expect.poll(() => selected(page)).toBe('Plan two')
    await expect(nameAtTop(page)).toHaveText('Plan two')

    // In the field the pointer is the field's: a double click on a word selects that word, and the field stands.
    const field = await tabField(page).boundingBox()
    await page.mouse.dblclick(field!.x + 14, field!.y + field!.height / 2)
    await expect.poll(async () => (await selected(page))?.trim()).toBe('Plan')
    await expect(tabField(page)).toBeFocused()
    const before = await undoSteps(page)
    await page.keyboard.type('Road')
    await page.keyboard.press('Enter')
    await expect.poll(() => tabs(page)).toEqual([FIRST, 'Road two*'])
    await expect(tabField(page)).toHaveCount(0)
    await expect(nameAtTop(page)).toHaveText('Road two')
    await expect(page).toHaveTitle(`Road two – ${NAME.display}`)
    expect([await nameOnStage(page), (await undoSteps(page)) - before]).toEqual(['Road two', 1])
    // The keyboard is the stage's again: Undo brings the old name back.
    await pressChord(page, 'Mod+Z', 'windows')
    await expect.poll(() => tabs(page)).toEqual([FIRST, 'Plan two*'])

    // Esc leaves the name.
    await doubleClickTab(page, 'Plan two')
    await expect.poll(() => selected(page)).toBe('Plan two')
    await page.keyboard.type('Never')
    await page.keyboard.press('Escape')
    await expect(tabField(page)).toHaveCount(0)
    expect([await tabs(page), await undoSteps(page)]).toEqual([[FIRST, 'Plan two*'], before])

    // So does an emptied field.
    await doubleClickTab(page, 'Plan two')
    await expect.poll(() => selected(page)).toBe('Plan two')
    await page.keyboard.press('Delete')
    await expect(tabField(page)).toHaveValue('')
    await page.keyboard.press('Enter')
    await expect(tabField(page)).toHaveCount(0)
    expect([await tabs(page), await undoSteps(page)]).toEqual([[FIRST, 'Plan two*'], before])

    // A click elsewhere keeps what was typed.
    await doubleClickTab(page, 'Plan two')
    await expect.poll(() => selected(page)).toBe('Plan two')
    await page.keyboard.type('Kept by a click')
    const stage = await stageCentre(page)
    await page.mouse.click(stage.x, stage.y)
    await expect.poll(() => tabs(page)).toEqual([FIRST, 'Kept by a click*'])
    await expect(tabField(page)).toHaveCount(0)
  })

  test(`${ui}: a double click on a tab behind brings it to the front and renames that diagram; a word typed and a press on another tab keeps the word on the first diagram; a single click goes to a tab and opens no field; the middle button and the cross close a tab and open no field`, async ({ page }) => {
    await openApp(page, query)
    await openFile(page, 'Plan')
    await openFile(page, 'Costs')
    expect(await tabs(page)).toEqual([FIRST, 'Plan', 'Costs*'])

    // A single click goes to the tab at once, and no field stands once the time of a double click has gone.
    await tabNamed(page, 'Plan').click()
    await expect.poll(() => tabs(page)).toEqual([FIRST, 'Plan*', 'Costs'])
    await page.waitForTimeout(700)
    await expect(page.locator(FIELD)).toHaveCount(0)

    // The field comes and no tab moves.
    const stood = await boxes(page)
    await doubleClickTab(page, 'Plan')
    await expect(tabField(page)).toBeFocused()
    const stands = await boxes(page)
    expect(stands).toHaveLength(stood.length)
    for (const [i, [left, width]] of stood.entries()) {
      expect(Math.abs(stands[i][0] - left), `tab ${i + 1}: its left edge`).toBeLessThanOrEqual(1)
      expect(Math.abs(stands[i][1] - width), `tab ${i + 1}: its width`).toBeLessThanOrEqual(1)
    }

    // A word typed, then a press on another tab: the word is the first diagram's, and the other tab is in front.
    await page.keyboard.type('Roadmap')
    await tabNamed(page, 'Costs').click()
    await expect.poll(() => tabs(page)).toEqual([FIRST, 'Roadmap', 'Costs*'])
    await expect(page.locator(FIELD)).toHaveCount(0)
    expect(await nameOnStage(page)).toBe('Costs')

    // A double click on a tab behind: it comes to the front and its own name is in the field.
    await doubleClickTab(page, 'Roadmap')
    await expect(tabField(page)).toBeFocused()
    await expect.poll(() => selected(page)).toBe('Roadmap')
    expect(await nameOnStage(page)).toBe('Roadmap')
    await page.keyboard.press('Escape')
    await expect.poll(() => tabs(page)).toEqual([FIRST, 'Roadmap*', 'Costs'])

    // Two fast presses on a cross close what two clicks close, and no tab is renamed.
    const cross = await middleOf(page.locator('.doc-tabs__tab').filter({ has: page.locator('[role="tab"]', { hasText: new RegExp(`^${FIRST}$`) }) }).locator('.doc-tabs__close'))
    await page.mouse.dblclick(cross.x, cross.y)
    await expect.poll(async () => (await tabs(page)).includes(FIRST)).toBe(false)
    await page.waitForTimeout(700)
    await expect(page.locator(FIELD)).toHaveCount(0)

    // The middle button closes a tab that is left, twice pressed too, and opens no field.
    const left = await tabs(page)
    if (left.length > 1) {
      const behind = left.find((name) => !name.endsWith('*'))!
      const { x, y } = await middleOf(tabNamed(page, behind).locator('.doc-tabs__label'))
      await page.mouse.click(x, y, { button: 'middle', clickCount: 2 })
      await expect.poll(async () => (await tabs(page)).length).toBeLessThan(left.length)
    }
    await page.waitForTimeout(700)
    await expect(page.locator(FIELD)).toHaveCount(0)
  })
}

/** Whether the app's server answers behind the page: a build that is served as plain files has none. */
async function serverIsBehind(request: APIRequestContext): Promise<boolean> {
  const health = await request.get('/api/health').catch(() => null)
  const body = (await health?.json().catch(() => null)) as { name?: string } | null
  return isHealthName(body?.name)
}

const linkedTo = (page: Page) => page.evaluate(() => window.__app.remote.useRemote.getState().documentId as string | null)
const listed = async (request: APIRequestContext) => ((await (await request.get('/api/diagrams')).json()) as { diagrams: Array<{ id: string }> }).diagrams.map((each) => each.id).toSorted()

/*
 * THIS CASE NEEDS THE APP'S OWN SERVER BEHIND THE PAGE, with a workspace it may write in: it makes its diagram
 * there through the API and takes it away again. Against a page with no server it is skipped.
 */
for (const [ui, query] of UIS) {
  test(`${ui}, with the app’s own server: a diagram linked to a file of the workspace is renamed by a double click on its tab: the workspace has the new name inside the same file, the page is still linked to the same id, and a name with a slash and two dots makes no other file`, async ({ page, request }) => {
    test.skip(!(await serverIsBehind(request)), 'The app’s own server is not behind this page: a workspace diagram comes from its workspace.')
    const tag = `${Date.now().toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`
    const name = `Plan ${tag}`
    // Made as a tab of the app makes one: an open app adds a tab for a diagram that anyone else made, also on the pages of the cases beside this one.
    const made = await request.post('/api/diagrams', { headers: headersSaying({ client: 'browser' }), data: { name, ops: [{ op: 'addShape', concept: 'service', label: `${name}, its shape` }] } })
    expect(made.status(), `the workspace makes "${name}"`).toBe(201)
    const { id } = (await made.json()) as { id: string }
    try {
      const files = await listed(request)
      await openApp(page, `doc=${id}${query && `&${query}`}`)
      await expect.poll(() => tabs(page)).toEqual([`${name}*`])
      await expect.poll(() => linkedTo(page)).toBe(id)

      const typed = `../.x/Plan 2 ${tag}`
      await doubleClickTab(page, name)
      await expect.poll(() => selected(page)).toBe(name)
      await page.keyboard.type(typed)
      await page.keyboard.press('Enter')
      await expect.poll(() => tabs(page)).toEqual([`${typed}*`])
      await expect.poll(async () => ((await (await request.get(`/api/diagrams/${id}`)).json()) as { document: { name: string } }).document.name).toBe(typed)
      expect(await linkedTo(page)).toBe(id)
      // The cases beside this one make and remove diagrams of their own in the same workspace: what this rename
      // could have made is a new file that carries this case's own tag.
      const after = await listed(request)
      expect(after).toContain(id)
      expect(after.filter((each) => !files.includes(each) && each.toLowerCase().includes(tag))).toEqual([])
    } finally {
      await request.delete(`/api/diagrams/${id}`).catch(() => null)
    }
  })
}
