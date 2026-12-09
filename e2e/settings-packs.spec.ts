import { fileURLToPath } from 'node:url'
import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { mcpEntry } from '../src/api/connect.ts'
import type { ConnectFacts } from '../src/api/connect.ts'
import { healthNameWritten, pageMarkNames } from '../src/api/wire.mjs'
import type { PageMark } from '../src/api/wire.mjs'
import { NAME } from '../src/name.mjs'
import { openApp, toSettingsTab } from './helpers.ts'

/**
 * The tab "Icon packs" of the dialog "Settings": what comes with the app, the packs of the workspace and the
 * icon sets that a person added, each by name and where it lies, and how to add more. A person opens the dialog with its key in a window of 1280 x 720, in the
 * classic and in the simple interface, and reaches, reads and uses the tab by real keys alone. The server that
 * reads packs is stood in: the page's mark and the list it answers, and its own facts where a case reads the
 * home folder.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const INTERFACES = { classic: 'sample=tiny&mode=2d', simple: 'sample=tiny&mode=2d&shell=lean' }
const PACKS = 'Icon packs'

const dialog = (page: Page): Locator => page.locator('.k-dialog.settings')
/** The tab's rows: the panel that shows, which is the list that scrolls. */
const list = (page: Page): Locator => dialog(page).locator('[role="tabpanel"]:visible')
/** The line that folds the packs of shapes. */
const fold = (page: Page): Locator => list(page).getByRole('button', { name: /shapes? in \d+ packs?$/ })
/** The folders' lines of the tab, in its order: what each draws. */
const folderLines = (page: Page): Locator => list(page).locator('.k-copyline__text')
/** The group of what comes with the app: the tab's first. */
const comesWith = (page: Page): Locator => list(page).locator('.settings-packs__block').first()
/** The rows of a list as they read: the words of each, one space between them. */
const rowsOf = (rows: Locator): Promise<string[]> => rows.locator('.settings-packs__row').evaluateAll((all) => all.map((row) => [...row.children].map((cell) => cell.textContent).join(' ')))
const scrolled = (page: Page): Promise<number> => list(page).evaluate((panel) => panel.scrollTop)

/** Every request for the packs that the page makes from now on. */
function packRequests(page: Page): string[] {
  const asked: string[] = []
  page.on('request', (request) => {
    const { pathname } = new URL(request.url())
    if (pathname.startsWith('/api/packs')) asked.push(pathname)
  })
  return asked
}

const FOLDER = '/home/me/diagrams/packs'
/** The two other folders that a server of today names: the app's own, and the workspace's extensions. */
const FOLDERS = { shipped: '/home/me/app/builtin', extensions: '/home/me/diagrams/extensions' }
/** An icon set as a person has one in a file: the example that the app ships of the kind. */
const BLUEPRINT = fileURLToPath(new URL('../src/extend/icons/examples/blueprint.superglass-ext.json', import.meta.url))
const SCRIPT = '/home/me/app/cli/bin.js'
/** What the stood-in server says of itself: these cases read the home folder of it. */
const FACTS: ConnectFacts = { address: 'http://127.0.0.1:4317', reach: 'this-computer', workspace: '/home/me/diagrams', home: '/home/me', command: { script: SCRIPT, built: true }, entry: mcpEntry(SCRIPT), skill: { folder: '/home/me/app/skills' }, open: [] }
const HELLO = { id: 'hello', name: 'Hello pack', about: '', release: '1.0.0', from: null, mark: '1', icons: ['router', 'trap', 'gate'], shapes: [], left: [], faults: [] }

/**
 * The page as a server that reads packs hands it out, with that server's mark (server/static.ts), or as plain
 * files give it: without. `of` names the marks: the packs', and the server's own too where a case has the
 * server say its facts, which a page asks for by itself only where it is marked.
 */
async function pageMarked(page: Page, marked: boolean, of: PageMark[] = ['packs']): Promise<void> {
  const marks = of.flatMap((mark) => pageMarkNames(mark)).map((name) => `<meta name="${name}" content="1">`)
  await page.route(
    (url) => url.pathname === '/',
    async (route) => {
      const response = await route.fetch()
      const plain = marks.reduce((body, mark) => body.replaceAll(mark, ''), await response.text())
      await route.fulfill({ response, body: marked ? plain.replace('<head>', `<head>${marks.join('')}`) : plain })
    },
  )
}

/** What the stood-in server lists at this moment, and what it waits for before it answers. */
interface Listed {
  packs: unknown[]
  /** The two other folders, where the server is one that names them. */
  folders?: typeof FOLDERS
  wait?: Promise<void>
}

/** The server's list of packs stood in: each request is answered with what `listed` holds when its wait is over. */
async function packsAnswered(page: Page, listed: Listed): Promise<void> {
  await page.route(
    (url) => url.pathname === '/api/packs',
    async (route) => {
      await listed.wait
      await route.fulfill({ json: { folder: FOLDER, ...listed.folders, packs: listed.packs, left: [], unread: null } })
    },
  )
}

/**
 * The server's facts stood in, so that the page knows the home folder: every address under /api/ is answered,
 * the health, the facts, and nothing for the rest. Laid before `packsAnswered`, whose route then answers for the packs.
 */
async function factsAnswered(page: Page): Promise<void> {
  await page.route(
    (url) => url.pathname.startsWith('/api/'),
    (route) => {
      const { pathname } = new URL(route.request().url())
      if (pathname === '/api/health') return route.fulfill({ json: { ok: true, name: healthNameWritten(), api: 1 } })
      if (pathname === '/api/connect') return route.fulfill({ json: FACTS })
      return route.fulfill({ status: 204, body: '' })
    },
  )
}

async function showSettings(page: Page): Promise<void> {
  await page.keyboard.press('ControlOrMeta+Comma')
  await expect(dialog(page)).toBeVisible()
}

async function openSettings(page: Page, query: string): Promise<void> {
  await openApp(page, query)
  await showSettings(page)
}

/** Settings open at "Icon packs" on a page with a server that reads packs behind it, once the tab has its answer. `asked` holds the requests so far. */
async function openPacksOf(page: Page, query: string, listed: Listed): Promise<string[]> {
  await pageMarked(page, true)
  await packsAnswered(page, listed)
  const asked = packRequests(page)
  // The app asks once as it starts; opening Settings asks nothing more.
  await openApp(page, query)
  await expect.poll(() => asked).toEqual(['/api/packs'])
  await showSettings(page)
  await expect(dialog(page).getByRole('combobox', { name: /^Pan the view\b/ })).toBeFocused()
  expect(asked).toEqual(['/api/packs'])
  await toSettingsTab(page, PACKS)
  await expect(list(page).locator('.k-copyline__text')).toHaveText(FOLDER)
  expect(asked).toEqual(['/api/packs', '/api/packs'])
  return asked
}


for (const [name, query] of Object.entries(INTERFACES)) {
  test.describe(`in the ${name} interface`, () => {
    test('by keys alone to “Icon packs”: the seven icon sets that come with the app, each by its name and its folder’s name, “Done” alone in the foot, and no request for the packs', async ({ page }) => {
      await pageMarked(page, false)
      const asked = packRequests(page)
      await openSettings(page, query)
      await toSettingsTab(page, PACKS)

      await expect(list(page).getByRole('heading', { name: `Comes with ${NAME.display}`, exact: true })).toBeVisible()
      expect(await rowsOf(list(page).getByRole('list', { name: 'Icon sets', exact: true }))).toEqual([
        'Icon tiles tiles/',
        'Notation notation/',
        'Schematic schematic/',
        'Slate slate/',
        'Pictograms pictograms/',
        'Factory floor factory-floor/',
        'Silhouettes silhouettes/',
      ])
      await expect(dialog(page).locator('.k-dialog__foot button')).toHaveText(['Done'])
      expect(asked).toEqual([])
    })

    test('Tab from the strip is on the list and the next Tab on the fold; Enter opens it to a row for each pack and Space closes it; while it is open, Down and Up scroll the list', async ({ page }) => {
      await openSettings(page, query)
      await toSettingsTab(page, PACKS)
      await page.keyboard.press('Tab')
      await expect(list(page)).toBeFocused()
      await page.keyboard.press('Tab')
      await expect(fold(page)).toBeFocused()
      await expect(fold(page)).toHaveAttribute('aria-expanded', 'false')
      const behind = page.locator(`[id="${await fold(page).getAttribute('aria-controls')}"]`)
      await expect(behind).toBeHidden()

      await page.keyboard.press('Enter')
      await expect(fold(page)).toHaveAttribute('aria-expanded', 'true')
      await expect(behind).toBeVisible()
      // The line's own count is what its rows hold: as many rows as packs, and their shapes sum to its shapes.
      const [, shapes, packs] = /^(\d+) shapes in (\d+) packs$/.exec((await fold(page).textContent()) ?? '') ?? []
      const rows = await rowsOf(behind)
      expect(rows).toContain('Kiro 9 shapes kiro/')
      expect(rows).toHaveLength(Number(packs))
      expect(rows.reduce((sum, row) => sum + Number(/ (\d+) shapes? /.exec(row)?.[1]), 0)).toBe(Number(shapes))

      // The open fold is longer than the dialog: the list scrolls by the keys once the keyboard is on it.
      await page.keyboard.press('Shift+Tab')
      await expect(list(page)).toBeFocused()
      expect(await scrolled(page)).toBe(0)
      for (let down = 0; down < 3; down++) await page.keyboard.press('ArrowDown')
      await expect.poll(() => scrolled(page)).toBeGreaterThan(0)
      for (let up = 0; up < 3; up++) await page.keyboard.press('ArrowUp')
      await expect.poll(() => scrolled(page)).toBe(0)

      await page.keyboard.press('Tab')
      await expect(fold(page)).toBeFocused()
      await page.keyboard.press('Space')
      await expect(fold(page)).toHaveAttribute('aria-expanded', 'false')
      await expect(behind).toBeHidden()
    })

    test('with a pack in the workspace: the server is asked when the tab shows, not as Settings opens; the pack is a row; “Copy” puts the folder’s whole path on the clipboard; “My shapes…” opens that dialog', async ({ page, context }) => {
      await context.grantPermissions(['clipboard-read', 'clipboard-write'])
      await openPacksOf(page, query, { packs: [HELLO] })
      expect(await rowsOf(list(page).getByRole('list', { name: 'Your packs', exact: true }))).toEqual(['Hello pack 3 icons hello/'])

      // Tab: the list, the fold, then the button that copies the folder.
      for (let stop = 0; stop < 3; stop++) await page.keyboard.press('Tab')
      await expect(list(page).getByRole('button', { name: 'Copy this folder’s path', exact: true })).toBeFocused()
      await page.keyboard.press('Enter')
      await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe(FOLDER)

      await page.keyboard.press('Tab')
      await expect(list(page).getByRole('button', { name: 'My shapes…', exact: true })).toBeFocused()
      await page.keyboard.press('Enter')
      await expect(page.getByRole('dialog', { name: 'My shapes' })).toBeVisible()
      await expect(dialog(page)).toBeHidden()
    })

    test('a server that says where the app’s own folder lies: the folder stands under the heading of what comes with the app, drawn from the home folder’s sign, and “Copy” puts its whole path on the clipboard', async ({ page, context }) => {
      await context.grantPermissions(['clipboard-read', 'clipboard-write'])
      await pageMarked(page, true, ['packs', 'server'])
      await factsAnswered(page)
      await packsAnswered(page, { packs: [HELLO], folders: FOLDERS })
      await openSettings(page, query)
      await toSettingsTab(page, PACKS)

      await expect(comesWith(page).getByRole('heading', { name: `Comes with ${NAME.display}`, exact: true })).toBeVisible()
      await expect(comesWith(page).locator('.k-copyline__text')).toHaveText('~/app/builtin')
      await expect(folderLines(page)).toHaveText(['~/app/builtin', '~/diagrams/packs'])

      // Tab: the list, then the button that copies the app's own folder; the fold comes after it.
      for (let stop = 0; stop < 2; stop++) await page.keyboard.press('Tab')
      await expect(comesWith(page).getByRole('button', { name: 'Copy this folder’s path', exact: true })).toBeFocused()
      await page.keyboard.press('Enter')
      await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe(FOLDERS.shipped)
      await page.keyboard.press('Tab')
      await expect(fold(page)).toBeFocused()
    })

    test('a server that says no such folder: no line stands under the heading of what comes with the app', async ({ page }) => {
      await openPacksOf(page, query, { packs: [HELLO] })
      await expect(comesWith(page).getByRole('heading', { name: `Comes with ${NAME.display}`, exact: true })).toBeVisible()
      await expect(comesWith(page).locator('.k-copyline')).toHaveCount(0)
      await expect(folderLines(page)).toHaveText([FOLDER])
    })

    test('a pack laid into the folder is listed after “Look again”: “None yet.” before it; the button reads “Looking”, greyed, and keeps the keyboard while the server is asked, and a press meanwhile asks nothing more', async ({ page }) => {
      const listed: Listed = { packs: [] }
      const asked = await openPacksOf(page, query, listed)
      await expect(list(page).getByText('None yet.', { exact: true })).toBeVisible()
      await expect(list(page).getByRole('button', { name: 'My shapes…', exact: true })).toHaveCount(0)

      // The folder gets a pack, and the server is slow to say so.
      let answerNow = (): void => {}
      listed.packs = [HELLO]
      listed.wait = new Promise((over) => (answerNow = over))
      // Tab: the list, the fold, the copy button, then the button that looks again.
      for (let stop = 0; stop < 4; stop++) await page.keyboard.press('Tab')
      const look = list(page).getByRole('button', { name: /^Look(ing| again)$/ })
      await expect(look).toBeFocused()
      await expect(look).toHaveText('Look again')
      await page.keyboard.press('Enter')
      await expect(look).toHaveText('Looking')
      await expect(look).toHaveAttribute('aria-disabled', 'true')
      await page.keyboard.press('Enter')
      await expect(look).toBeFocused()

      answerNow()
      await expect(look).toHaveText('Look again')
      await expect(look).not.toHaveAttribute('aria-disabled')
      expect(await rowsOf(list(page).getByRole('list', { name: 'Your packs', exact: true }))).toEqual(['Hello pack 3 icons hello/'])
      await expect(list(page).getByRole('button', { name: 'My shapes…', exact: true })).toBeVisible()
      await expect(look).toBeFocused()
      expect(asked).toEqual(['/api/packs', '/api/packs', '/api/packs'])
    })

    test('an icon set added in File, Extensions stands under “Your icon sets” by its name and its file’s name, and reads “switched off” once it is switched off there; no such group before', async ({ page }) => {
      // A page that keeps what is added itself, wherever these cases run.
      await pageMarked(page, false, ['packs', 'extensions', 'server'])
      await openSettings(page, query)
      await toSettingsTab(page, PACKS)
      const head = list(page).getByRole('heading', { name: 'Your icon sets', exact: true })
      const yours = list(page).getByRole('list', { name: 'Your icon sets', exact: true })
      await expect(head).toHaveCount(0)

      // Tab: the list, the fold, then “Add from a file…”: File, Extensions opens on the file chooser and adds the chosen set.
      for (let stop = 0; stop < 3; stop++) await page.keyboard.press('Tab')
      const chooser = page.waitForEvent('filechooser')
      await page.keyboard.press('Enter')
      await (await chooser).setFiles(BLUEPRINT)
      const on = page.getByRole('dialog', { name: 'Extensions' }).getByRole('switch', { name: 'Blueprint: on', exact: true })
      await expect(on).toBeChecked()

      await page.keyboard.press('Escape')
      await showSettings(page)
      await toSettingsTab(page, PACKS)
      await expect(head).toBeVisible()
      await expect.poll(() => rowsOf(yours)).toEqual(['Blueprint x-blueprint'])
      // The browser keeps what was added on this page, so there is no folder to name.
      await expect(list(page).locator('.k-copyline')).toHaveCount(0)

      await page.keyboard.press('Escape')
      await page.evaluate(() => window.__app.runCommand('extend.manage'))
      // The switch of its row there, by the keyboard: the kit draws a track over a box that takes the keys.
      await on.focus()
      await page.keyboard.press('Space')
      await expect(on).not.toBeChecked()
      await page.keyboard.press('Escape')
      await showSettings(page)
      await toSettingsTab(page, PACKS)
      await expect.poll(() => rowsOf(yours)).toEqual(['Blueprint switched off x-blueprint'])
    })

    test('with no server behind the page the tab says so, shows no folder and no “Look again”; “Add from a file…” opens the file chooser of File, Extensions', async ({ page }) => {
      await pageMarked(page, false)
      await openSettings(page, query)
      await toSettingsTab(page, PACKS)
      await expect(list(page).getByText('Packs are read by the app’s server, and this page has none behind it.', { exact: true })).toBeVisible()
      await expect(list(page).locator('.k-copyline')).toHaveCount(0)
      await expect(list(page).getByRole('button', { name: 'Look again', exact: true })).toHaveCount(0)

      // Tab: the list, the fold, then the one button of “Add more”.
      for (let stop = 0; stop < 3; stop++) await page.keyboard.press('Tab')
      await expect(list(page).getByRole('button', { name: 'Add from a file…', exact: true })).toBeFocused()
      const chooser = page.waitForEvent('filechooser')
      await page.keyboard.press('Enter')
      await chooser
      await expect(dialog(page)).toBeHidden()
    })

    test('“icon pack” typed into the list of commands leads with “Icon packs…”; Enter opens Settings at that tab, with what comes with the app in sight and the keyboard on the list; Esc closes', async ({ page }) => {
      await openApp(page, query)
      await page.keyboard.press('ControlOrMeta+k')
      await page.keyboard.type('icon pack')
      await expect(page.locator('[role="option"]').first()).toHaveAttribute('data-command', 'settings.iconPacks')
      await page.keyboard.press('Enter')

      await expect(dialog(page).getByRole('tab', { name: PACKS, exact: true })).toHaveAttribute('aria-selected', 'true')
      await expect(list(page).getByRole('heading', { name: `Comes with ${NAME.display}`, exact: true })).toBeInViewport()
      await expect(list(page)).toBeFocused()
      await page.keyboard.press('Escape')
      await expect(dialog(page)).toBeHidden()
    })
  })
}
