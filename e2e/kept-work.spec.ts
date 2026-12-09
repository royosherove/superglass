import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { PNG } from '../src/model/testing/pictures.ts'
import { TECH } from '../src/name.mjs'
import { viewAtRest } from './helpers.ts'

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

/** What a key begins with under today's word and under the word before it: where keys of both lie, today's is in use. */
const [NEWEST, EARLIER] = TECH.browserPrefix.read

/** How the name of a drawing's file ends: as a new file gets it, and an ending that only a file that is there can have. */
const END = TECH.drawing.written
const OTHER_END = TECH.drawing.read.find((end) => end !== END) ?? END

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

/**
 * Before a page's first load, and once, a browser gets what another browser kept under the written word: each
 * key under the word `to`, the keys that the list's rows name too, and beside them which interface stands, under
 * the word `shellUnder`.
 */
const lay = (page: Page, held: Record<string, string>, to: string, shellUnder: string, shell: string) =>
  page.addInitScript(
    ({ held, from, to, shellKey, shell, laid }) => {
      // Once: a reload keeps what the page kept since.
      if (window !== window.top || window.localStorage.getItem(laid) !== null) return
      const under = (key: string): string => (key.startsWith(from) ? `${to}${key.slice(from.length)}` : key)
      for (const [key, value] of Object.entries(held)) {
        const rows = key === `${from}recent.v1` ? (JSON.parse(value) as { key: string }[]).map((row) => ({ ...row, key: under(row.key) })) : null
        window.localStorage.setItem(under(key), rows ? JSON.stringify(rows) : value)
      }
      window.localStorage.setItem(shellKey, shell)
      window.localStorage.setItem(laid, '1')
    },
    { held, from: WRITTEN, to, shellKey: `${shellUnder}shell`, shell, laid: LAID },
  )

/** What the browser keeps under a word's keys, key by key. */
const keptUnder = async (page: Page, prefix: string) => Object.fromEntries(Object.entries(await kept(page)).filter(([key]) => key.startsWith(prefix)))

/** Opens File and rests on "Recent diagrams": the rows of the list as a person reads them. */
async function recentRows(page: Page) {
  await page.getByRole('menubar').getByRole('menuitem', { name: 'File', exact: true }).click()
  await page.getByRole('menuitem', { name: /^Recent diagrams/ }).hover()
  const rows = page.getByRole('menu').last().getByRole('menuitem')
  await expect(rows.last()).toHaveText(/^Clear this list/)
  return rows
}

/** File, Open diagram by its keys, answered with a file of that name which holds the stage's drawing under an id and a name of its own. */
async function openFile(page: Page, file: string, id: string, name: string): Promise<void> {
  const text = await page.evaluate(([as, named]) => JSON.stringify({ ...window.__arch3d.useDoc.getState().doc, id: as, name: named }), [id, name])
  const chooser = page.waitForEvent('filechooser')
  // A scripted browser closes a dialog by itself until the page has had the word to hand it over: the page answers the view's rest after it.
  await viewAtRest(page)
  await page.keyboard.press('ControlOrMeta+o')
  await (await chooser).setFiles({ name: file, mimeType: 'application/json', buffer: Buffer.from(text) })
}

/** Save by its keys, and the name of the file that it downloads: a scripted browser is shown no file dialog, and a download gets the name that a dialog would be proposed. */
async function saved(page: Page): Promise<string> {
  const [download] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('ControlOrMeta+s')])
  return download.suggestedFilename()
}

/** The files that a browser notes for drawings under a word's keys, each as a drawing's id and its file's name (`OPENED_KEY` of src/persistence/storage.ts). */
const filesNoted = (held: Record<string, string>, prefix: string): Array<[id: string, file: string]> =>
  (JSON.parse(held[`${prefix}opened.v1`] ?? '[]') as Array<{ id: string; place: string }>).map(({ id, place }) => [id, place])

/** The technical word that a key's prefix is made of: the pictures that did not fit a kept drawing lie in a database of that name. */
const wordOf = (prefix: string): string => [TECH.word, ...TECH.earlier][TECH.browserPrefix.read.indexOf(prefix)]

/** The text of the drawing that the browser keeps by itself under a word's keys. */
const slotText = async (page: Page, prefix: string): Promise<string> => (await kept(page))[`${prefix}autosave.v1`] ?? ''

/**
 * On a page of the case's own at the app's address, a browser gets what a copy of the app leaves of a drawing
 * that did not fit with its pictures: its keys, and the pictures under the drawing's id in a database.
 */
const layKept = (page: Page, held: { keys: Record<string, string>; database: string; id: string; pictures: Record<string, string> }) =>
  page.evaluate(async ({ keys, database, id, pictures }) => {
    for (const [key, value] of Object.entries(keys)) window.localStorage.setItem(key, value)
    await new Promise<void>((done, refused) => {
      const opening = window.indexedDB.open(database, 1)
      opening.onupgradeneeded = () => opening.result.createObjectStore('pictures')
      opening.onerror = () => refused(opening.error)
      opening.onsuccess = () => {
        const writing = opening.result.transaction('pictures', 'readwrite')
        writing.objectStore('pictures').put(pictures, id)
        writing.onerror = () => refused(writing.error)
        writing.oncomplete = () => {
          opening.result.close()
          done()
        }
      }
    })
  }, held)

/** From a page's start on, every message that the app says is noted where `seen` reads it: a message goes by itself. */
const noteMessages = (page: Page) =>
  page.addInitScript(() => {
    const said: string[] = []
    Object.assign(window, { saidFromTheStart: said })
    type Messages = ReadonlyArray<{ message: string }>
    const note = (toasts: Messages): void => {
      for (const { message } of toasts) if (!said.includes(message)) said.push(message)
    }
    const waiting = setInterval(() => {
      const useUI = window.__arch3d?.useUI
      if (!useUI) return
      clearInterval(waiting)
      note(useUI.getState().toasts)
      useUI.subscribe((state: { toasts: Messages }) => note(state.toasts))
    }, 10)
  })

/** What a page shows of a kept picture: the picture of the shape, the browser's databases by name, and what the app said since the page's start. */
const seen = (page: Page, shape: string) =>
  page.evaluate(async (id) => {
    const databases = (await window.indexedDB.databases()).map((one) => one.name ?? '').sort()
    const said = (window as unknown as { saidFromTheStart: string[] }).saidFromTheStart
    return { picture: window.__arch3d.useDoc.getState().doc.nodes[id]?.imageSrc, databases, said: [...said] }
  }, shape)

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
      await lay(fresh, written, OTHER, OTHER, shell)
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

  test(`in ${ui} the pictures that a browser kept beside its drawing under the word that is not written are back at the first visit and after a reload, from that word's database, and nothing is said`, async ({
    page,
    browser,
    baseURL,
    viewport,
  }) => {
    // A browser that kept nothing: a drawing with a change and one picture shape, kept whole.
    const errors = await at(page)
    await change(page, 'Drawing with a picture')
    const shot = await page.evaluate((src) => {
      const { doc, addNode } = window.__arch3d.useDoc.getState()
      return addNode({ kind: 'image', layerId: doc.layers[0].id, label: 'A picture', x: 0, z: 220, imageSrc: src })
    }, PNG)
    await expect.poll(() => slotText(page, WRITTEN), { timeout: 60_000 }).toContain(shot)
    const whole = JSON.parse(await slotText(page, WRITTEN)) as { id: string }
    expect(errors).toEqual([])

    // A browser that was never here holds what a copy on the other word leaves where the drawing did not fit with
    // its picture: the text without it, the facts that say so, the interface, and the picture in that word's database.
    const context = await browser.newContext({ baseURL, viewport })
    try {
      const fresh = await context.newPage()
      await fresh.route(`${baseURL}/laid-by-this-case`, (route) => route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Laid by this case</title>' }))
      await fresh.goto('/laid-by-this-case')
      await layKept(fresh, {
        keys: {
          [`${OTHER}autosave.v1`]: JSON.stringify(whole, (key, value: unknown) => (key === 'imageSrc' ? undefined : value)),
          [`${OTHER}autosave.meta.v1`]: JSON.stringify({ dirty: true, withoutPictures: true, id: whole.id }),
          [`${OTHER}shell`]: shell,
        },
        database: wordOf(OTHER),
        id: whole.id,
        // A shape's picture is kept by a line break and the shape's id.
        pictures: { [`\n${shot}`]: PNG },
      })
      await noteMessages(fresh)
      const said = await at(fresh)

      const back = { picture: PNG, databases: [wordOf(OTHER)], said: [] }
      for (const visit of ['the first visit', 'a reload']) {
        if (visit === 'a reload') {
          await fresh.reload()
          await up(fresh)
        }
        await expect.poll(() => seen(fresh, shot), { message: visit, timeout: 30_000 }).toEqual(back)
        expect(await onStage(fresh), visit).toBe('Drawing with a picture')
        expect(await fresh.getByTestId('lean-top').isVisible(), visit).toBe(shell === 'lean')
      }

      // Nothing more was said since, and whatever the page kept lies under the same word.
      expect(await seen(fresh, shot)).toEqual(back)
      expect(ofTheApp(Object.keys(await kept(fresh))).filter((key) => !key.startsWith(OTHER))).toEqual([])
      expect(said).toEqual([])
    } finally {
      await context.close()
    }
  })
}

test('a browser that an older copy filled and that holds one key of today’s word shows its earlier drawings in File, Recent diagrams, opens one by a press, and its earlier keys are as they were', async ({
  page,
  browser,
  baseURL,
  viewport,
}) => {
  // A browser that kept nothing: a drawing with changes is put away for a new one, which is changed too.
  const errors = await at(page)
  await change(page, 'First drawing')
  await page.evaluate(() => window.__arch3d.runCommand('file.new'))
  await change(page, 'Second drawing')
  await expect.poll(() => inSlot(page, WRITTEN), { timeout: 60_000 }).toBe('Second drawing')
  const written = await kept(page)
  expect(errors).toEqual([])

  // A browser that was never here holds all of it under the earlier word, and one key of today's word: the classic interface.
  const context = await browser.newContext({ baseURL, viewport })
  try {
    const fresh = await context.newPage()
    await lay(fresh, written, EARLIER, NEWEST, 'full')
    const said = await at(fresh)
    const laid = await keptUnder(fresh, EARLIER)
    expect(Object.keys(laid).length).toBeGreaterThan(4)

    // Today's word is in use, and it holds no drawing: the app starts as on a first visit.
    expect(['First drawing', 'Second drawing']).not.toContain(await onStage(fresh))
    const rows = await recentRows(fresh)
    await expect(rows.filter({ hasText: 'First drawing' })).toHaveText(/^First drawing\s*not saved · (just now|\d\d:\d\d)$/)
    await expect(rows.filter({ hasText: 'Second drawing' })).toHaveText(/^Second drawing\s*not saved$/)

    await rows.filter({ hasText: 'Second drawing' }).click()
    await expect.poll(() => onStage(fresh)).toBe('Second drawing')
    // Once the page has kept it under today's word, the list names it once: it is the open row.
    await expect.poll(() => inSlot(fresh, NEWEST), { timeout: 60_000 }).toBe('Second drawing')
    await expect((await recentRows(fresh)).filter({ hasText: 'Second drawing' })).toHaveText(/^Second drawing\s*not saved · open now$/)

    expect(await keptUnder(fresh, EARLIER)).toEqual(laid)
    expect(said).toEqual([])
  } finally {
    await context.close()
  }
})

test('a browser that an older copy filled and that holds one key of today’s word saves a drawing that it opens from File, Recent diagrams under the ending of the file that its earlier keys name for it, and its earlier keys are as they were', async ({
  page,
  browser,
  baseURL,
  viewport,
}) => {
  // A browser that kept nothing opens a file of the ending that is not written, and keeps its drawing.
  const errors = await at(page)
  const file = `Filed drawing${OTHER_END}`
  await openFile(page, file, 'd_filed', 'Filed drawing')
  await expect.poll(() => inSlot(page, WRITTEN), { timeout: 60_000 }).toBe('Filed drawing')
  const written = await kept(page)
  expect(filesNoted(written, WRITTEN)).toEqual([['d_filed', file]])
  expect(errors).toEqual([])

  // A browser that was never here holds all of it under the earlier word, and one key of today's word: the classic interface.
  const context = await browser.newContext({ baseURL, viewport })
  try {
    const fresh = await context.newPage()
    await lay(fresh, written, EARLIER, NEWEST, 'full')
    const said = await at(fresh)
    const laid = await keptUnder(fresh, EARLIER)
    expect(filesNoted(laid, EARLIER)).toEqual([['d_filed', file]])

    // Today's word is in use and names no file for the drawing: a press on its row puts it on the stage.
    expect(await onStage(fresh)).not.toBe('Filed drawing')
    await (await recentRows(fresh)).filter({ hasText: 'Filed drawing' }).click()
    await expect.poll(() => onStage(fresh)).toBe('Filed drawing')

    expect(await saved(fresh)).toBe(file)
    expect(await keptUnder(fresh, EARLIER)).toEqual(laid)
    expect(said).toEqual([])
  } finally {
    await context.close()
  }
})

test('a browser that kept nothing keeps its work under the word that the declaration writes', async ({ page }) => {
  const errors = await at(page)
  await change(page, 'First drawing')
  await expect.poll(() => inSlot(page, WRITTEN), { timeout: 60_000 }).toBe('First drawing')
  const keys = ofTheApp(Object.keys(await kept(page)))
  expect(keys.filter((key) => !key.startsWith(WRITTEN))).toEqual([])
  expect(keys.length).toBeGreaterThan(1)
  expect(errors).toEqual([])
})
