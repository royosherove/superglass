import { readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import type { APIRequestContext, Locator, Page } from '@playwright/test'
import { headersSaying, isHealthName } from '../src/api/wire.mjs'
import { layerCount, nodeCount, openApp, viewAtRest } from './helpers.ts'
import { pressChord } from './keys.ts'

/**
 * "Duplicate tab": a right click on a tab of an open diagram offers it, in the advanced UI and in the simple UI
 * alike, and the list of commands has it for the tab in front. Here a person does it with the real right button
 * and real keys in a window of 1280 x 720.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const TAB = '.doc-tabs [role="tab"]'
const FILE = 'src/persistence/testing/old/dev-workflow.arch3d.json'
/** How many tabs can be open at once, and what a row that would make one more says then. */
const MAX_TABS = 100
const EVERY_TAB_IS_OPEN = '100 tabs are open, the most there can be: close one first'
const HINT = 'A copy of this diagram in a new tab, as a diagram of its own'
const UIS = [
  ['the advanced UI', ''],
  ['the simple UI', 'shell=lean'],
] as const

/** The tabs as the strip names them, the one in front with a star. */
const tabs = (page: Page) => page.locator(TAB).evaluateAll((all) => all.map((tab) => `${tab.textContent}${tab.getAttribute('aria-selected') === 'true' ? '*' : ''}`))
const tabNamed = (page: Page, name: string): Locator => page.locator(TAB, { hasText: new RegExp(`^${name}$`) })
const dotOf = (page: Page, name: string): Locator => tabNamed(page, name).locator('.doc-tabs__dot')
const undoSteps = (page: Page) => page.evaluate(() => window.__app.useDoc.getState().past.length as number)
const drawingId = (page: Page) => page.evaluate(() => window.__app.useDoc.getState().doc.id as string)

const fileNamed = (name: string) => ({
  name: `${name}.superglass.json`,
  mimeType: 'application/json',
  buffer: Buffer.from(JSON.stringify({ ...JSON.parse(readFileSync(FILE, 'utf8')), id: `d_${name.toLowerCase()}`, name })),
})

/** Opens a file of that name by the key of “Open diagram”: it gets a tab of its own beside the one in front. */
async function openFile(page: Page, name: string): Promise<void> {
  const chooser = page.waitForEvent('filechooser')
  await viewAtRest(page)
  await pressChord(page, 'Mod+O', 'windows')
  await (await chooser).setFiles(fileNamed(name))
  await expect.poll(() => tabs(page)).toContain(`${name}*`)
}

/** Selects a shape that can be copied. */
const selectAShape = (page: Page) =>
  page.evaluate(() => {
    const { useDoc, useUI } = window.__app
    const { doc } = useDoc.getState()
    const free = (layerId: string): boolean => doc.layers.some((layer: { id: string; locked?: boolean }) => layer.id === layerId && !layer.locked)
    const shape = (Object.values(doc.nodes) as Array<{ id: string; locked?: boolean; kind: string; layerId: string }>).find((node) => !node.locked && node.kind !== 'zone' && free(node.layerId))!
    useUI.getState().select({ nodeIds: [shape.id], edgeIds: [] })
  })

/** A press of the real right button at the middle of `target`. */
async function rightClick(page: Page, target: Locator): Promise<void> {
  const box = (await target.boundingBox())!
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2, { button: 'right' })
}

const menu = (page: Page): Locator => page.getByRole('menu', { name: 'Tab options' })
const row = (page: Page, command: string): Locator => menu(page).locator(`[data-menu-command="${command}"]`)
const rowsShown = (page: Page) => menu(page).locator('[data-menu-command] .k-menu__label').allTextContents()

/** The row “Duplicate tab” of the menu of the tab called `name`, by the real right button and a real press on the row. */
async function duplicateByMenu(page: Page, name: string): Promise<void> {
  await viewAtRest(page)
  await rightClick(page, tabNamed(page, name))
  await expect(row(page, 'tabs.duplicate')).toBeVisible()
  await row(page, 'tabs.duplicate').click()
  await expect(menu(page)).toHaveCount(0)
}

/** The list of commands with `typed` in its field: the command of its first row. */
async function firstRowFor(page: Page, typed: string): Promise<string | null> {
  await pressChord(page, 'Mod+K', 'windows')
  await expect(page.locator('.palette__field input')).toBeFocused()
  await page.keyboard.type(typed)
  await expect(page.locator('.palette__field input')).toHaveValue(typed)
  await expect(page.locator('.palette__row').first()).toBeVisible()
  return page.locator('.palette__row').first().getAttribute('data-command')
}

for (const [ui, query] of UIS) {
  test(`${ui}: a right click on a tab and Duplicate tab open a copy of that diagram in a new tab in front, named after the first with copy at its end; the copy has its own id, no step of Undo and the dot of changes; a change in the copy leaves the first as it was; the first tab keeps its name, its place and no dot`, async ({ page }) => {
    await openApp(page, query)
    await openFile(page, 'Plan')
    await openFile(page, 'Costs')
    await tabNamed(page, 'Plan').click()
    await expect.poll(() => tabs(page)).toEqual(['Agent platform 2027', 'Plan*', 'Costs'])
    const first = { id: await drawingId(page), shapes: await nodeCount(page), layers: await layerCount(page) }

    await rightClick(page, tabNamed(page, 'Plan'))
    await expect(menu(page)).toBeVisible()
    const title = await page.evaluate(() => (window.__app.allCommands() as Array<{ id: string; title: string }>).find((one) => one.id === 'tabs.duplicate')!.title)
    expect(title).toBe('Duplicate tab')
    expect(await rowsShown(page)).toEqual(['New tab', title, 'Pin tab', 'Close', 'Close other tabs', 'Close tabs to the right'])
    await row(page, 'tabs.duplicate').click()
    await expect.poll(() => tabs(page)).toEqual(['Agent platform 2027', 'Plan', 'Plan copy*', 'Costs'])
    await expect.poll(() => nodeCount(page)).toBe(first.shapes)
    expect(await layerCount(page)).toBe(first.layers)
    expect(await drawingId(page)).not.toBe(first.id)
    expect(await undoSteps(page)).toBe(0)
    await expect(dotOf(page, 'Plan copy')).toHaveCount(1)
    await expect(dotOf(page, 'Plan')).toHaveCount(0)

    // A shape more in the copy, by the key that duplicates the selection.
    await viewAtRest(page)
    await selectAShape(page)
    await pressChord(page, 'Mod+D', 'windows')
    await expect.poll(() => nodeCount(page)).toBe(first.shapes + 1)
    await tabNamed(page, 'Plan').click()
    await expect.poll(() => tabs(page)).toEqual(['Agent platform 2027', 'Plan*', 'Plan copy', 'Costs'])
    await expect.poll(() => nodeCount(page)).toBe(first.shapes)
    expect(await drawingId(page)).toBe(first.id)
    await expect(dotOf(page, 'Plan')).toHaveCount(0)

    // A second copy of the first is counted, and stands directly right of it.
    await duplicateByMenu(page, 'Plan')
    await expect.poll(() => tabs(page)).toEqual(['Agent platform 2027', 'Plan', 'Plan copy 2*', 'Plan copy', 'Costs'])
    // The row of a tab that is behind copies THAT diagram.
    await duplicateByMenu(page, 'Costs')
    await expect.poll(() => tabs(page)).toEqual(['Agent platform 2027', 'Plan', 'Plan copy 2', 'Plan copy', 'Costs', 'Costs copy*'])
    expect(await drawingId(page)).not.toBe('d_costs')
    await expect.poll(() => nodeCount(page)).toBe(first.shapes)

    // After a reload every tab stands again with its name.
    await page.reload()
    await page.waitForFunction(() => !!window.__app?.bridge?.root)
    await expect.poll(async () => (await tabs(page)).map((name) => name.replace(/\*$/, ''))).toEqual(['Agent platform 2027', 'Plan', 'Plan copy 2', 'Plan copy', 'Costs', 'Costs copy'])
  })

  test(`${ui}: with every tab taken Duplicate tab is grey and says why, as New tab does; the list of commands finds Duplicate tab once tab is typed and copies the tab in front; Duplicate of a selected shape still leads for duplicate`, async ({ page }) => {
    await openApp(page, query)
    await openFile(page, 'Plan')
    expect(await firstRowFor(page, 'duplicate tab')).toBe('tabs.duplicate')
    await expect(page.locator('.palette__row').first().locator('.palette__hint')).toHaveText(HINT)
    await page.keyboard.press('Enter')
    await expect.poll(() => tabs(page)).toEqual(['Agent platform 2027', 'Plan', 'Plan copy*'])

    await viewAtRest(page)
    await selectAShape(page)
    expect(await firstRowFor(page, 'duplicate')).toBe('edit.duplicate')
    await page.keyboard.press('Escape')
    await expect(page.locator('.palette__field input')).toHaveCount(0)

    await viewAtRest(page)
    await pressChord(page, 'Alt+Mod+T', 'windows')
    await expect(page.locator(TAB)).toHaveCount(4)
    await page.evaluate((more) => {
      for (let made = 0; made < more; made++) window.__app.runCommand('tabs.new')
    }, MAX_TABS - 4)
    await expect(page.locator(TAB)).toHaveCount(MAX_TABS)
    await viewAtRest(page)
    // The row has rolled to the last tab: this one is brought into sight for the pointer.
    await tabNamed(page, 'Plan').scrollIntoViewIfNeeded()
    await rightClick(page, tabNamed(page, 'Plan'))
    await expect(row(page, 'tabs.duplicate')).toHaveAttribute('aria-disabled', 'true')
    await expect(row(page, 'tabs.duplicate')).toContainText(EVERY_TAB_IS_OPEN)
    await expect(row(page, 'tabs.new')).toContainText(EVERY_TAB_IS_OPEN)
    const box = (await row(page, 'tabs.duplicate').boundingBox())!
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
    await page.keyboard.press('Escape')
    await expect(menu(page)).toHaveCount(0)
    await expect(page.locator(TAB)).toHaveCount(MAX_TABS)
    expect((await tabs(page)).filter((name) => name.startsWith('Plan'))).toEqual(['Plan', 'Plan copy'])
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
const fileAt = async (request: APIRequestContext, id: string) => (await (await request.get(`/api/diagrams/${id}`)).json()) as { document: { id: string; name: string; nodes: Record<string, unknown> }; revision: number }

/*
 * THIS CASE NEEDS THE APP'S OWN SERVER BEHIND THE PAGE, with a workspace it may write in: it makes its diagrams
 * there through the API and takes every diagram it made away again. Against a page with no server it is skipped.
 */
for (const [ui, query] of UIS) {
  test(`${ui}, with the app’s own server: a workspace diagram is duplicated into a new file of the workspace: the workspace lists one diagram more, the page is linked to the new id, the two files hold different ids of a document, a change in the copy is saved into the copy alone and the first file keeps its revision; a first that is called with a slash and two dots makes one plain file more`, async ({ page, request }) => {
    test.skip(!(await serverIsBehind(request)), 'The app’s own server is not behind this page: a workspace diagram comes from its workspace.')
    const tag = `${Date.now().toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`
    // The diagrams of this case, by the tag in their ids: another case may write in the same workspace meanwhile.
    const mine = async (): Promise<string[]> => (await listed(request)).filter((each) => each.includes(tag))
    const make = async (name: string): Promise<string> => {
      // Made as a tab of the app makes one: an open app adds a tab for a diagram that anyone else made, also on the pages of the cases beside this one.
      const made = await request.post('/api/diagrams', { headers: headersSaying({ client: 'browser' }), data: { name, ops: [{ op: 'addShape', concept: 'service', label: `${name}, its shape` }] } })
      expect(made.status(), `the workspace makes "${name}"`).toBe(201)
      return ((await made.json()) as { id: string }).id
    }
    try {
      const name = `Plan ${tag}`
      const id = await make(name)
      const first = await fileAt(request, id)
      await openApp(page, `doc=${id}${query && `&${query}`}`)
      await expect.poll(() => tabs(page)).toEqual([`${name}*`])
      await expect.poll(() => linkedTo(page)).toBe(id)

      await duplicateByMenu(page, name)
      await expect.poll(() => tabs(page)).toEqual([name, `${name} copy*`])
      await expect.poll(async () => (await mine()).length).toBe(2)
      const copyId = (await mine()).find((each) => each !== id)!
      await expect.poll(() => linkedTo(page)).toBe(copyId)
      const copy = await fileAt(request, copyId)
      expect(copy.document.name).toBe(`${name} copy`)
      expect(copy.document.id).not.toBe(first.document.id)
      await expect(dotOf(page, `${name} copy`)).toHaveCount(0)

      // A shape more in the copy is saved into the copy alone.
      await viewAtRest(page)
      await selectAShape(page)
      await pressChord(page, 'Mod+D', 'windows')
      await expect.poll(async () => (await fileAt(request, copyId)).revision).toBeGreaterThan(copy.revision)
      expect(Object.keys((await fileAt(request, copyId)).document.nodes)).toHaveLength(Object.keys(first.document.nodes).length + 1)
      const firstNow = await fileAt(request, id)
      expect(firstNow.revision).toBe(first.revision)
      expect(Object.keys(firstNow.document.nodes)).toEqual(Object.keys(first.document.nodes))

      // A first whose name holds a slash and two dots: one plain file more.
      const odd = `../.x/Plan ${tag}`
      const oddId = await make(odd)
      await page.goto('about:blank')
      await openApp(page, `doc=${oddId}${query && `&${query}`}`)
      await expect.poll(() => linkedTo(page)).toBe(oddId)
      const files = await mine()
      expect(files).toHaveLength(3)
      await duplicateByMenu(page, odd)
      await expect.poll(async () => (await mine()).length).toBe(4)
      const oddCopy = (await mine()).find((each) => !files.includes(each))!
      expect(oddCopy).toMatch(/^[a-z0-9][a-z0-9-]*$/)
      expect((await fileAt(request, oddCopy)).document.name).toBe(`${odd} copy`)
      await expect.poll(() => linkedTo(page)).toBe(oddCopy)
    } finally {
      for (const made of await mine()) await request.delete(`/api/diagrams/${made}`).catch(() => null)
    }
  })
}
