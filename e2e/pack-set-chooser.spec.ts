import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { ICON_SET } from '../src/commands/defs/themeWords.ts'
import { openApp, viewAtRest } from './helpers.ts'

/*
 * A pack that a person keeps in the workspace may bring an icon set. Its set is a row wherever icon sets are
 * chosen: the Library's field, the View menu and the list of commands. It changes no drawing until it is chosen;
 * chosen, it draws the shapes; an export of a drawing in it waits for it while the page starts; and when the pack
 * is gone the drawing keeps its set, Icon tiles stand in, and the sentence names both ways back.
 *
 * The server's mark on the page and its routes of packs are stood in by the page's own routes, as
 * e2e/library-your-packs.spec.ts stands them in: no server is behind the page and no network is asked. The pack
 * is made up: its set is a grammar of two colours, with no picture.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const BUILD = 'sample=ai-software-factory&mode=2d'
const SET_ID = 'x-harbor'
const ROW = 'Harbor (pack harbor)'
/** The ink of the made-up set: no other set draws in it. */
const INK = '#7a1f5c'
const SET_FILES = { grammar: JSON.stringify({ paper: '#f4e9d8', ink: INK }), pictures: [] }
const HARBOR = { id: 'harbor', name: 'Harbor', about: 'Warm paper, plum lines.', release: '1.0.0', from: null, mark: '1', icons: [], shapes: [], iconSet: 'Icon set: every picture from its grammar.', left: [], faults: [] }
const BOTH_WAYS_BACK = `This diagram is drawn in the icon set "${SET_ID}", which is not in this app: Icon tiles stand in. It comes back when the pack "harbor" is installed (Settings, Packs) or it is added as an icon set (File, Extensions).`

const OPTION = '[role="listbox"] [role="option"]'
const LIST = '.k-menu'

/** The page as a server that reads packs hands it out: with its mark. */
async function markedForPacks(page: Page): Promise<void> {
  await page.route(
    (url) => url.pathname === '/',
    async (route) => {
      const response = await route.fetch()
      await route.fulfill({ response, body: (await response.text()).replace('<head>', '<head><meta name="superglass-packs" content="1">') })
    },
  )
}

/** The server's routes of the packs stood in: they answer the packs that `served` holds at that moment. The files of the set are answered once `setMayGo` settles. */
async function packRoutes(page: Page, served: { packs: unknown[] }, setMayGo: Promise<void> = Promise.resolve()): Promise<string[]> {
  const asked: string[] = []
  await page.route(
    (url) => url.pathname.startsWith('/api/packs'),
    async (route) => {
      const { pathname } = new URL(route.request().url())
      asked.push(pathname)
      if (pathname === '/api/packs') return route.fulfill({ json: { folder: '/srv/diagrams/packs', packs: served.packs, left: [], unread: null } })
      await setMayGo
      return route.fulfill({ json: { iconSet: served.packs.length > 0 ? SET_FILES : null }, headers: { 'X-Content-Type-Options': 'nosniff' } })
    },
  )
  return asked
}

interface Drawn {
  set: string
  /** The picture each shape names, for the shapes that name one. */
  art: string[]
  shapes: string
}

/** The set the drawing is drawn in, and every shape as the document holds it. */
const drawn = (page: Page): Promise<Drawn> =>
  page.evaluate(() => {
    const doc = window.__app.useDoc.getState().doc
    const art = Object.values(doc.nodes as Record<string, { art?: string }>).flatMap((node) => (node.art ? [node.art] : []))
    return { set: doc.settings.shapeTheme as string, art, shapes: JSON.stringify(doc.nodes) }
  })

/** The names of the sets that the app lists, in its order. */
const listed = (page: Page): Promise<string[]> => page.evaluate(() => (window.__app.art.shapeThemes() as Array<{ name: string }>).map((set) => set.name))

const setField = (page: Page) => page.locator('.rail-theme [role="combobox"]')
const said = (page: Page) => page.locator('.chrome-toast__text')

async function openLibrary(page: Page): Promise<void> {
  await page.locator('[data-rail="library"]').click()
  await expect(setField(page)).toBeVisible()
}

test('the icon set of a pack is a row of the Library’s field, of the View menu and of the list of commands; it changes no drawing until chosen, and chosen it draws the shapes', async ({ page }) => {
  await markedForPacks(page)
  const asked = await packRoutes(page, { packs: [HARBOR] })
  const errors = await openApp(page, BUILD)
  await viewAtRest(page)
  await expect.poll(() => listed(page)).toContain(ROW)
  expect(asked).toEqual(['/api/packs', '/api/packs/harbor/iconSet'])
  const before = await drawn(page)
  expect(before.set).not.toBe(SET_ID)

  // The Library's field: after the sets that ship, before Classic shapes, with the sentence of the pack under its name.
  await openLibrary(page)
  await setField(page).click()
  const rows = await page.locator(`${OPTION} .k-menu__label`).allInnerTexts()
  expect(rows).toEqual(await listed(page))
  expect(rows.slice(-2)).toEqual([ROW, 'Classic shapes'])
  await expect(page.locator(OPTION).filter({ hasText: ROW }).locator('.k-menu__desc')).toHaveText(HARBOR.about)
  expect((await drawn(page)).shapes).toBe(before.shapes)

  await page.locator(OPTION).filter({ hasText: ROW }).click()
  const inSet = await drawn(page)
  expect(inSet.set).toBe(SET_ID)
  expect(inSet.art.length).toBeGreaterThan(0)
  expect(inSet.art.filter((id) => !id.startsWith(`${SET_ID}/`))).toEqual([])
  await expect(setField(page).locator('.k-select__value')).toHaveText(ROW)

  // The View menu ticks it, and the list of commands finds it by its row.
  await page.getByRole('menuitem', { name: 'View', exact: true }).click()
  await page.locator(LIST).last().locator('.k-menu__item').filter({ hasText: ICON_SET }).first().click()
  await expect(page.locator(LIST).last().locator('.k-menu__item[aria-checked="true"] .k-menu__label')).toHaveText([ROW])
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')
  await page.keyboard.press('ControlOrMeta+k')
  await page.keyboard.type('harbor')
  await expect(page.locator(OPTION).first()).toContainText(`${ICON_SET}: ${ROW}`)
  await page.keyboard.press('Escape')
  expect(errors).toEqual([])
})

test('with the pack gone the drawing keeps its set, Icon tiles stand in, and the sentence names both ways back', async ({ page }) => {
  await markedForPacks(page)
  const served = { packs: [HARBOR] as unknown[] }
  await packRoutes(page, served)
  const errors = await openApp(page, BUILD)
  await viewAtRest(page)
  await expect.poll(() => listed(page)).toContain(ROW)
  await page.evaluate((id) => window.__app.runCommand(`theme.${id}`), SET_ID)
  const inSet = await drawn(page)
  expect(inSet.set).toBe(SET_ID)

  // The folder is taken away, and the window comes forward again: the page looks once a second at the most.
  served.packs = []
  await expect
    .poll(async () => {
      await page.evaluate(() => window.dispatchEvent(new Event('focus')))
      return listed(page)
    })
    .not.toContain(ROW)
  expect(await drawn(page)).toEqual(inSet)
  await expect(said(page).filter({ hasText: 'not in this app' })).toHaveText(BOTH_WAYS_BACK)
  await openLibrary(page)
  await expect(setField(page).locator('.k-select__value')).toHaveText(`${SET_ID} (not in this app)`)
  expect(errors).toEqual([])
})

test('an export of a drawing in the set of a pack waits, while the page starts, until the set has come', async ({ page }) => {
  await markedForPacks(page)
  let letTheSetGo: () => void = () => undefined
  const asked = await packRoutes(page, { packs: [HARBOR] }, new Promise((resolve) => (letTheSetGo = resolve)))
  const errors = await openApp(page, BUILD)
  await viewAtRest(page)
  await expect.poll(() => asked).toContain('/api/packs/harbor/iconSet')

  // The drawing names the set that is still on its way; the export is asked for and kept on the page.
  await page.evaluate((id) => {
    window.__app.useDoc.getState().setShapeTheme(id)
    const kept = window as unknown as { __export: { text: string | null } }
    kept.__export = { text: null }
    void window.__app.exportApi.exportDiagram('svg', {}).then(async (made: { blob: Blob }) => {
      kept.__export.text = await made.blob.text()
    })
  }, SET_ID)
  expect((await drawn(page)).set).toBe(SET_ID)
  const exported = (): Promise<string | null> => page.evaluate(() => (window as unknown as { __export: { text: string | null } }).__export.text)
  // Two frames and more pass, and no export is made with what stands in.
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(resolve, 300)))))
  expect(await exported()).toBeNull()

  letTheSetGo()
  await expect.poll(exported).not.toBeNull()
  expect(await exported()).toContain(INK)
  expect(errors).toEqual([])
})
