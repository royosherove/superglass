import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { TECH } from '../src/name.mjs'

test.use({ viewport: { width: 1280, height: 720 } })

/*
 * What a browser kept for the app is found again under the word that the browser is on: a browser whose keys
 * begin with a word of the declaration that is not the one written goes on with that word, for its drawing, its
 * recent drawings, its interface and its theme, and a browser that kept nothing gets the word that is written.
 *
 * Every page here is opened WITHOUT `openApp`: that helper lays keys of its own before a page loads, and one
 * key of another word in the same browser changes the word that the browser is on.
 */

/** What a key of the app begins with: as it is written, and under the first other word that is read. */
const WRITTEN = TECH.browserPrefix.written
const OTHER = TECH.browserPrefix.read.find((prefix) => prefix !== WRITTEN) ?? WRITTEN

/** A key of this file's own, which no word of the app begins: set once the keys of a browser are laid. */
const LAID = 'e2e.kept-work.laid'

/** The page at an address that names no example (an example from a link keeps nothing), once the scene can be driven. */
async function at(page: Page): Promise<string[]> {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/?mode=2d')
  await up(page)
  return errors
}

async function up(page: Page): Promise<void> {
  await page.waitForFunction(() => !!window.__arch3d?.bridge?.root, null, { timeout: 75_000 })
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(500)
}

/** The drawing on the stage gets this name and one shape more: it has changes that were never saved. */
const change = (page: Page, name: string) =>
  page.evaluate((as) => {
    const { doc, renameDocument, addNode } = window.__arch3d.useDoc.getState()
    renameDocument(as)
    addNode({ layerId: doc.layers[0].id, label: `A shape of ${as}`, x: 40, z: 40 })
  }, name)

const onStage = (page: Page) => page.evaluate(() => window.__arch3d.useDoc.getState().doc.name)

/** Everything that the browser keeps between visits, key by key. */
const kept = (page: Page) => page.evaluate(() => Object.fromEntries(Object.entries(window.localStorage)) as Record<string, string>)

/** The name of the drawing that the browser keeps by itself under a word's keys, once it is written there. */
const inSlot = (page: Page, prefix: string) =>
  page.evaluate((key) => (JSON.parse(window.localStorage.getItem(key) ?? '{}') as { name?: string }).name, `${prefix}autosave.v1`)

/** The keys that begin with one of the words under which a key of the app is read. */
const ofTheApp = (keys: string[]) => keys.filter((key) => TECH.browserPrefix.read.some((prefix) => key.startsWith(prefix)))

/** What the page shows of what was kept: the drawing on the stage, the theme, and which of the two interfaces stands. */
async function shown(page: Page): Promise<{ drawing: string; theme: string; simple: boolean }> {
  const simple = await page.getByTestId('lean-top').isVisible()
  return { drawing: await onStage(page), theme: await page.evaluate(() => window.__arch3d.useUI.getState().theme), simple }
}

/** What the list of commands says of the first recent diagram, once a drawing's name is typed into it. */
async function firstRecent(page: Page, typed: string): Promise<string> {
  await page.keyboard.press('ControlOrMeta+k')
  await page.keyboard.type(typed)
  const row = page.locator('[role="option"][data-command="file.recent.1"]')
  await expect(row).toBeVisible()
  const words = (await row.innerText()).replace(/\s+/g, ' ')
  await page.keyboard.press('Escape')
  await expect(row).toBeHidden()
  return words
}

for (const [ui, shell] of [
  ['the classic UI', 'full'],
  ['the simple UI', 'lean'],
] as const) {
  test(`in ${ui} a browser that keeps its work under the word that is not written shows its drawing, its recent drawing with unsaved changes, its interface and its theme at the first visit; a reload keeps them; its keys are as they were`, async ({
    page,
    browser,
    baseURL,
    viewport,
  }) => {
    // A browser that kept nothing: a drawing with changes is put away for a new one, which is changed too, and the theme is chosen.
    const errors = await at(page)
    await change(page, 'First drawing')
    await page.evaluate(() => window.__arch3d.runCommand('file.new'))
    await change(page, 'Second drawing')
    await page.evaluate(() => window.__arch3d.useUI.getState().setTheme('light'))
    await expect.poll(() => inSlot(page, WRITTEN), { timeout: 60_000 }).toBe('Second drawing')
    const written = await kept(page)
    expect(errors).toEqual([])

    // A browser that was never here holds all of it under the other word, the keys that the list's rows name too, and the interface.
    const context = await browser.newContext({ baseURL, viewport })
    try {
      const fresh = await context.newPage()
      await fresh.addInitScript(
        ({ held, from, to, shell, laid }) => {
          // Once: a reload keeps what the page kept since.
          if (window !== window.top || window.localStorage.getItem(laid) !== null) return
          const under = (key: string): string => (key.startsWith(from) ? `${to}${key.slice(from.length)}` : key)
          for (const [key, value] of Object.entries(held)) {
            const rows = key === `${from}recent.v1` ? (JSON.parse(value) as { key: string }[]).map((row) => ({ ...row, key: under(row.key) })) : null
            window.localStorage.setItem(under(key), rows ? JSON.stringify(rows) : value)
          }
          window.localStorage.setItem(`${to}shell`, shell)
          window.localStorage.setItem(laid, '1')
        },
        { held: written, from: WRITTEN, to: OTHER, shell, laid: LAID },
      )
      const said = await at(fresh)
      const laid = Object.keys(await kept(fresh))

      for (const visit of ['the first visit', 'a reload']) {
        if (visit === 'a reload') {
          await fresh.reload()
          await up(fresh)
        }
        expect(await shown(fresh), visit).toEqual({ drawing: 'Second drawing', theme: 'light', simple: shell === 'lean' })
        expect(await firstRecent(fresh, 'First drawing'), visit).toContain('First drawing, not saved')
      }

      // Every key that was laid is still there, and whatever the page kept since lies under the same word.
      const after = Object.keys(await kept(fresh))
      expect(laid.filter((key) => !after.includes(key))).toEqual([])
      expect(ofTheApp(after).filter((key) => !key.startsWith(OTHER))).toEqual([])
      expect(ofTheApp(after).length).toBeGreaterThan(4)
      expect(said).toEqual([])
    } finally {
      await context.close()
    }
  })
}

test('a browser that kept nothing keeps its work under the word that the declaration writes', async ({ page }) => {
  const errors = await at(page)
  await change(page, 'First drawing')
  await expect.poll(() => inSlot(page, WRITTEN), { timeout: 60_000 }).toBe('First drawing')
  const keys = ofTheApp(Object.keys(await kept(page)))
  expect(keys.filter((key) => !key.startsWith(WRITTEN))).toEqual([])
  expect(keys.length).toBeGreaterThan(1)
  expect(errors).toEqual([])
})
