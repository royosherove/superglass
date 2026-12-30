import { readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import type { APIRequestContext, Page } from '@playwright/test'
import { headersSaying, isHealthName } from '../src/api/wire.mjs'
import { NAME_LIST } from '../src/factory/words/leanLines.ts'
import { exampleCard } from './exampleCard.ts'
import { openApp, stageCentre, viewAtRest } from './helpers.ts'

/**
 * Diagrams in tabs: a diagram that is opened goes into a new tab or takes the place of the one in front, and
 * a person makes new tabs to work on several diagrams, or on a whole new file, at once. One measure more:
 * a switch between diagrams says nothing.
 *
 * Several diagrams are open at once, each in a tab on a strip under the top bar, which stands with one diagram
 * open too, in the classic UI and in the simple UI. An opening takes the tab in front unless that one has changes that are not saved: then it
 * opens in a new tab beside it; a file picked with “Open diagram” always gets a tab of its own. Each tab keeps its shapes, its Undo steps, flat or 3D, the camera and the
 * selection. Here a person does it with a real pointer and real keys in a window of 1280 x 720.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const TAB = '.doc-tabs [role="tab"]'
/** How many tabs can be open at once (`MAX_TABS` of src/docTabs/tabs.ts). */
const MAX_TABS = 100
const FILE = 'src/persistence/testing/old/dev-workflow.arch3d.json'

interface Shape {
  id: string
  locked?: boolean
  kind: string
  position: { x: number; z: number }
}

/** The tabs as the strip names them, the one in front with a star; empty while the strip is not in the page. */
const tabs = (page: Page) => page.locator(TAB).evaluateAll((all) => all.map((tab) => `${tab.textContent}${tab.getAttribute('aria-selected') === 'true' ? '*' : ''}`))

/**
 * What a tab keeps, read off the stage: its diagram's name and shapes, Undo's length, flat or 3D, the camera and the
 * selection. Of the camera what is seen: where it looks and how close, and in 3D where it stands (in the flat view
 * it looks straight down, and how high it stands there changes nothing a person sees).
 */
const own = (page: Page) =>
  page.evaluate(() => {
    const { useDoc, useUI, bridge } = window.__app
    const { doc, past } = useDoc.getState()
    const { viewMode, selection } = useUI.getState() as { viewMode: string; selection: { nodeIds: string[] } }
    const pose = bridge.camera!.getPose()
    return {
      name: doc.name,
      shapes: Object.keys(doc.nodes).length,
      undo: past.length,
      mode: viewMode,
      zoom: Math.round(pose.zoom * 100) / 100,
      camera: [...pose.target, ...(viewMode === '3d' ? pose.position : [])].map((n) => Math.round(n)),
      selected: selection.nodeIds,
    }
  })

/**
 * Notes every message that stands on the screen at a frame from here on, each once, in the order they came: what
 * a person can have seen. (A message that is taken down within the turn it was said in is never drawn.)
 */
const noteMessages = (page: Page) =>
  page.evaluate(() => {
    const store = window.__app.useUI
    const up = (): string[] => (store.getState().toasts as Array<{ message: string }>).map((toast) => toast.message)
    const before = new Set(up())
    const said: string[] = []
    const look = (): void => {
      for (const message of up()) if (!before.has(message) && !said.includes(message)) said.push(message)
      requestAnimationFrame(look)
    }
    requestAnimationFrame(look)
    ;(window as unknown as { said: string[] }).said = said
  })
const said = (page: Page) => page.evaluate(() => (window as unknown as { said: string[] }).said)
const onScreen = (page: Page) => page.evaluate(() => (window.__app.useUI.getState().toasts as Array<{ message: string }>).map((toast) => toast.message))

/** Opens an example by a click on its card in File, Browse examples. */
async function openExample(page: Page, name: string, modifiers: Array<'ControlOrMeta'> = []): Promise<void> {
  await page.keyboard.press('ControlOrMeta+Alt+o')
  const card = await exampleCard(page, name)
  await card.click({ modifiers })
  await expect(page.locator('.ex-dialog')).toHaveCount(0)
  await expect.poll(async () => (await own(page)).name).toBe(name)
}

/** What the tab keeps once the camera has come to rest: the same read four times running, a moment apart (a glide ends slowly). */
async function atRest(page: Page): Promise<Awaited<ReturnType<typeof own>>> {
  let last = await own(page)
  let same = 0
  await expect
    .poll(
      async () => {
        const before = last
        last = await own(page)
        same = JSON.stringify(last) === JSON.stringify(before) ? same + 1 : 0
        return same
      },
      { intervals: [250], timeout: 15_000 },
    )
    .toBeGreaterThanOrEqual(3)
  return last
}

/** Selects a shape that can be moved and nudges it with a real arrow key: one change, one Undo step. */
async function change(page: Page): Promise<string> {
  const id = await page.evaluate(() => {
    const { useDoc, useUI } = window.__app
    const { doc } = useDoc.getState()
    const shape = (Object.values(doc.nodes) as Shape[]).find((node) => !node.locked && node.kind !== 'zone' && doc.layers.some((layer: { id: string; locked?: boolean }) => layer.id === (node as unknown as { layerId: string }).layerId && !layer.locked))!
    useUI.getState().select({ nodeIds: [shape.id], edgeIds: [] })
    return shape.id
  })
  const before = (await own(page)).undo
  await page.keyboard.press('ArrowRight')
  await expect.poll(async () => (await own(page)).undo).toBe(before + 1)
  return id
}

const position = (page: Page, id: string) => page.evaluate((nodeId) => (window.__app.useDoc.getState().doc.nodes[nodeId] as Shape | undefined)?.position ?? null, id)

/**
 * Adds a shape by a double click on the bare stage and names it. Whatever lies over that place takes the press
 * (a card, a bar; never a message, which lets the pointer through), and nothing is added: the case then says what
 * lay there, not that a name box never opened.
 */
async function addShape(page: Page, at: { x: number; y: number }, name: string): Promise<void> {
  const under = await page.evaluate(({ x, y }) => {
    const element = document.elementFromPoint(x, y)
    return element ? `${element.tagName.toLowerCase()} ${element.className}`.trim() : 'nothing'
  }, at)
  expect(under, 'what the double click falls on').toBe('canvas')
  await page.mouse.dblclick(at.x, at.y)
  // The name box opens a moment after the double click: what is typed before it is the stage's keys.
  await expect.poll(() => page.evaluate(() => window.__app.useUI.getState().editing !== null)).toBe(true)
  await page.keyboard.type(name)
  await page.keyboard.press('Enter')
}

/** Goes to a tab by a press on it, and waits until its diagram is the one on the stage. */
async function goTo(page: Page, name: string): Promise<void> {
  await page.locator(TAB, { hasText: new RegExp(`^${name}$`) }).click()
  await expect.poll(() => tabs(page)).toContain(`${name}*`)
}

/** The boxes of the window's top parts and its stage. */
const boxes = (page: Page) =>
  page.evaluate(() => {
    const box = (selector: string) => {
      const el = document.querySelector(selector)
      if (!el) return null
      const r = el.getBoundingClientRect()
      return { y: Math.round(r.top), bottom: Math.round(r.bottom), width: Math.round(r.width), height: Math.round(r.height) }
    }
    return { top: box('.app__top'), bar: box('.chrome-top'), views: box('.app__strip'), stage: box('.app__stage'), strip: box('.doc-tabs') }
  })

/** One diagram is open: its tab stands alone on the strip, which stays with it. */
const oneTab = (page: Page) => expect(page.locator(TAB)).toHaveCount(1)

test.describe('with one diagram open the strip stands: its one tab, with no cross, and “+”', () => {
  /** The strip as a person meets it at a first load: one tab, which cannot be closed, and “+”. */
  const oneTabAndPlus = async (page: Page) => {
    await oneTab(page)
    await expect(page.locator('.doc-tabs__close')).toHaveCount(0)
    await expect(page.getByRole('tablist', { name: 'Open diagrams' }).locator('.doc-tabs__new')).toBeVisible()
  }

  for (const theme of ['dark', 'light']) {
    test(`AI factory, ${theme}: the top bar 0 to 44, the strip 44 to 74, the views' strip 74 to 110, the stage 932 x 584`, async ({ page }) => {
      await openApp(page, `theme=${theme}`)
      await oneTabAndPlus(page)
      const found = await boxes(page)
      expect(found.bar).toMatchObject({ y: 0, bottom: 44 })
      expect(found.strip).toMatchObject({ y: 44, bottom: 74 })
      expect(found.views).toMatchObject({ y: 74, bottom: 110 })
      expect(found.stage).toMatchObject({ y: 110, width: 932, height: 584 })
    })

    test(`Basic, ${theme}: the top bar 0 to 44, the strip 44 to 74, the stage 932 x 620`, async ({ page }) => {
      await openApp(page, `app=basic&theme=${theme}`)
      await oneTabAndPlus(page)
      const found = await boxes(page)
      expect(found.bar).toMatchObject({ y: 0, bottom: 44 })
      expect(found.strip).toMatchObject({ y: 44, bottom: 74 })
      expect(found.views).toBeNull()
      expect(found.stage).toMatchObject({ y: 74, width: 932, height: 620 })
    })

    test(`the simple UI, ${theme}: the strip 44 to 74 between the top line and the place line, the stage 1280 x 544, and “+” makes a tab that moves nothing`, async ({ page }) => {
      await openApp(page, `shell=lean&theme=${theme}`)
      // The simple UI's two lines have come: the classic top bar has given its cell to the top line.
      await expect(page.locator('.app--lean')).toBeVisible()
      await expect(page.locator('.chrome-top')).toHaveCount(0)
      await oneTabAndPlus(page)
      const found = await boxes(page)
      expect(found.top).toMatchObject({ y: 0, bottom: 74 })
      expect(found.strip).toMatchObject({ y: 44, bottom: 74 })
      expect(found.views).toMatchObject({ y: 74, bottom: 110 })
      expect(found.stage).toMatchObject({ y: 110, width: 1280, height: 544 })
      await page.locator('.doc-tabs__new').click()
      await expect(page.locator(TAB)).toHaveCount(2)
      expect((await boxes(page)).stage).toEqual(found.stage)
    })
  }
})

test('Ctrl and a click on an example opens it in a new tab over an untouched diagram: the stage stays where it stood, and the cross of the tab in front leaves the first tab alone on the strip', async ({ page }) => {
  await openApp(page, '')
  const first = (await own(page)).name
  await page.keyboard.press('ControlOrMeta+Alt+o')
  await expect(page.locator('.doc-tabs-rule')).toHaveText(/^An example or a new diagram takes this tab, unless this one has changes that are not saved: then it opens in a new tab\. A file, a recent or a pasted diagram opens in a new tab, unless this one is empty and unchanged\. (Ctrl|Cmd) and a click: always a new tab\.$/)
  await page.keyboard.press('Escape')
  await noteMessages(page)
  await openExample(page, 'AI software factory', ['ControlOrMeta'])
  expect(await tabs(page)).toEqual([first, 'AI software factory*'])
  const two = await boxes(page)
  expect(two.bar).toMatchObject({ y: 0, height: 44 })
  expect(two.strip).toMatchObject({ y: 44, bottom: 74 })
  expect(two.views).toMatchObject({ y: 74, bottom: 110 })
  expect(two.stage).toMatchObject({ y: 110, width: 932, height: 584 })
  expect((await said(page)).join(' ')).not.toContain('is kept')
  // The cross of the tab in front: the first diagram is left, alone on the strip, and the stage is where it was.
  await page.locator('.doc-tabs__tab[data-front] .doc-tabs__close').click()
  await oneTab(page)
  expect((await own(page)).name).toBe(first)
  expect((await boxes(page)).stage).toMatchObject({ y: 110, height: 584 })
})

test('File has “New tab”, “Open diagram in a new tab” and “Close tab”, and “New tab” makes one with nothing said', async ({ page }) => {
  await openApp(page, '')
  await noteMessages(page)
  await page.getByRole('menuitem', { name: 'File', exact: true }).click()
  await expect(page.getByRole('menuitem', { name: /^Open diagram in a new tab/ })).toBeVisible()
  await expect(page.getByRole('menuitem', { name: /^Close tab/ })).toBeVisible()
  await page.getByRole('menuitem', { name: /^New tab/ }).click()
  await expect.poll(() => tabs(page)).toEqual(['Agent platform 2027', 'Untitled diagram*'])
  expect(await said(page)).toEqual([])
  expect(await onScreen(page)).toEqual([])
})

test('an example opened over a changed diagram opens beside it, and back in its tab nothing is lost: the shapes, Undo, flat or 3D, the camera, the selection', async ({ page }) => {
  await openApp(page, '')
  await page.keyboard.press('2')
  await viewAtRest(page)
  const centre = await stageCentre(page)
  await page.mouse.move(centre.x + 60, centre.y - 40)
  await page.mouse.wheel(0, -300)
  const moved = await change(page)
  const mine = await atRest(page)
  expect(mine).toMatchObject({ mode: '2d', undo: 1, selected: [moved] })
  await noteMessages(page)
  await openExample(page, 'Ticket to merged pull request')
  expect(await tabs(page)).toEqual(['Agent platform 2027', 'Ticket to merged pull request*'])
  expect((await said(page)).join(' ')).not.toContain('is kept')
  await page.keyboard.press('3')
  await goTo(page, 'Agent platform 2027')
  await expect.poll(() => own(page)).toEqual(mine)
  // The keys are the stage's after a press on a tab: an arrow moves the selected shape, Delete deletes it.
  const before = await position(page, moved)
  await page.keyboard.press('ArrowRight')
  await expect.poll(() => position(page, moved)).not.toEqual(before)
  await page.keyboard.press('Delete')
  await expect.poll(async () => (await own(page)).shapes).toBe(mine.shapes - 1)
  expect(await tabs(page)).toEqual(['Agent platform 2027*', 'Ticket to merged pull request'])
  // Undo walks this tab's steps, one by one, back to the diagram as it was opened.
  for (const undo of [2, 1, 0]) {
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(async () => (await own(page)).undo).toBe(undo)
  }
  expect((await own(page)).shapes).toBe(mine.shapes)
  await goTo(page, 'Ticket to merged pull request')
  expect(await own(page)).toMatchObject({ mode: '3d', undo: 0 })
})

test('what is copied in one tab is pasted in another, and Undo there takes it back', async ({ page }) => {
  await openApp(page, '')
  await change(page)
  await page.keyboard.press('ControlOrMeta+c')
  await openExample(page, 'Every email, filtered, answered')
  const before = (await own(page)).shapes
  await page.keyboard.press('ControlOrMeta+v')
  await expect.poll(async () => (await own(page)).shapes).toBe(before + 1)
  await page.keyboard.press('ControlOrMeta+z')
  await expect.poll(async () => (await own(page)).shapes).toBe(before)
})

/** A row of File pressed with a real pointer, answered with a file. */
async function openFileBy(page: Page, row: RegExp, file: { name: string; mimeType: string; buffer: Buffer }): Promise<void> {
  await page.getByRole('menubar').getByRole('menuitem', { name: 'File', exact: true }).click()
  const chooser = page.waitForEvent('filechooser')
  await page.getByRole('menuitem', { name: row }).click()
  await (await chooser).setFiles(file)
}

const fileNamed = (name: string) => ({ name: `${name}.superglass.json`, mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ ...JSON.parse(readFileSync(FILE, 'utf8')), id: `d_${name.toLowerCase().replace(/\W+/g, '_')}`, name })) })

test('the keys reach the app: Ctrl+Alt+T makes a tab, Ctrl+Alt+1, 2, PageDown and PageUp go to one, and Shift+Ctrl+O is the app’s', async ({ page }) => {
  await openApp(page, '')
  await page.keyboard.press('ControlOrMeta+Alt+t')
  await expect.poll(() => tabs(page)).toEqual(['Agent platform 2027', 'Untitled diagram*'])
  await page.keyboard.press('ControlOrMeta+Alt+1')
  await expect.poll(() => tabs(page)).toEqual(['Agent platform 2027*', 'Untitled diagram'])
  await page.keyboard.press('ControlOrMeta+Alt+PageDown')
  await expect.poll(() => tabs(page)).toEqual(['Agent platform 2027', 'Untitled diagram*'])
  await page.keyboard.press('ControlOrMeta+Alt+PageUp')
  await expect.poll(() => tabs(page)).toEqual(['Agent platform 2027*', 'Untitled diagram'])
  await page.keyboard.press('ControlOrMeta+Alt+2')
  await expect.poll(() => tabs(page)).toEqual(['Agent platform 2027', 'Untitled diagram*'])
  // Shift+Ctrl+O: the app takes the key (whether the browser then shows its file dialog for a key is the browser's rule, as for Ctrl+O).
  await page.evaluate(() => window.addEventListener('keydown', (event) => event.key.toLowerCase() === 'o' && ((window as unknown as { tookO: boolean }).tookO = event.defaultPrevented)))
  await page.keyboard.press('ControlOrMeta+Shift+o')
  expect(await page.evaluate(() => (window as unknown as { tookO: boolean }).tookO)).toBe(true)
})

test('a file from File, “Open diagram” takes the tab of an empty diagram that was never changed and gets a tab of its own beside any other, as one from “Open diagram in a new tab” does', async ({ page }) => {
  await openApp(page, '')
  await page.locator('body').press('ControlOrMeta+Alt+t')
  await expect.poll(() => tabs(page)).toEqual(['Agent platform 2027', 'Untitled diagram*'])
  // Nothing was done to the empty diagram: the file takes its tab, and no empty tab is left.
  await openFileBy(page, /^Open diagram(?! in a new tab)/, fileNamed('From a file'))
  await expect.poll(() => tabs(page)).toEqual(['Agent platform 2027', 'From a file*'])
  await goTo(page, 'Agent platform 2027')
  await openFileBy(page, /^Open diagram in a new tab/, fileNamed('Another file'))
  await expect.poll(() => tabs(page)).toEqual(['Agent platform 2027', 'Another file*', 'From a file'])
  // The same file again is the same diagram: it goes to its tab, and no second tab of it is made.
  await openFileBy(page, /^Open diagram(?! in a new tab)/, fileNamed('From a file'))
  await expect.poll(() => tabs(page)).toEqual(['Agent platform 2027', 'Another file', 'From a file*'])
})

/** A diagram's file dropped on the middle of the stage. No real gesture drops a file in this browser: the page is sent the events of one. */
async function dropFile(page: Page, name: string): Promise<void> {
  const { x, y } = await stageCentre(page)
  await page.evaluate(
    ([text, fileName, atX, atY]) => {
      const carried = new DataTransfer()
      carried.items.add(new File([text as string], fileName as string, { type: 'application/json' }))
      const under = document.elementFromPoint(atX as number, atY as number)!
      for (const type of ['dragenter', 'dragover', 'drop']) under.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: carried, clientX: atX as number, clientY: atY as number }))
    },
    [fileNamed(name).buffer.toString('utf8'), `${name}.superglass.json`, x, y] as const,
  )
}

/** A diagram's text put on the clipboard and pasted by its key. */
async function pasteDiagram(page: Page, name: string): Promise<void> {
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.evaluate((text) => navigator.clipboard.writeText(text), fileNamed(name).buffer.toString('utf8'))
  await page.keyboard.press('ControlOrMeta+v')
}

/** A row of the recent diagrams pressed with a real pointer: under File in the classic UI, under the drawing's name in the simple UI. */
async function pressRecentRow(page: Page, simple: boolean, name: string): Promise<void> {
  if (simple) {
    await page.locator('[data-testid="lean-top"] .lean-name__button').click()
    await page.locator('.k-menu').last().locator(':scope > [role^="menuitem"]').filter({ hasText: new RegExp(`^${NAME_LIST.recent}`) }).click()
    await page.locator('.k-menu').last().locator(':scope > [role^="menuitem"]').filter({ hasText: name }).click()
    return
  }
  await page.getByRole('menubar').getByRole('menuitem', { name: 'File', exact: true }).click()
  await page.getByRole('menuitem', { name: /^Recent diagrams/ }).hover()
  await page.getByRole('menuitem', { name: new RegExp(`^${name}`) }).click()
}

/** “New tab” by its key until the “+” is grey: every tab is taken, however many the app allows. */
async function takeEveryTab(page: Page, but = 0): Promise<void> {
  for (let open = await page.locator(TAB).count(); open < MAX_TABS - but; open++) await page.keyboard.press('ControlOrMeta+Alt+t')
  await expect(page.locator(TAB)).toHaveCount(MAX_TABS - but)
}

/**
 * The key of “Open diagram”, answered with a file. The dialog is listened for BEFORE the view's rest: a scripted browser
 * closes a dialog by itself until the page has had the word to hand it over, and the page answers the rest after it.
 */
async function openFileByKey(page: Page, file: ReturnType<typeof fileNamed>): Promise<void> {
  const chooser = page.waitForEvent('filechooser')
  await viewAtRest(page)
  await page.keyboard.press('ControlOrMeta+o')
  await (await chooser).setFiles(file)
}

for (const [ui, query] of [
  ['the classic UI', ''],
  ['the simple UI', 'shell=lean'],
] as const) {
  test(`${ui}: Ctrl+O opens the file a person picks in a new tab beside the one in front, which keeps its drawing; the same file again goes to its tab`, async ({ page }) => {
    await openApp(page, query)
    const { name, shapes } = await own(page)
    await openFileByKey(page, fileNamed('From a file'))
    await expect.poll(() => tabs(page)).toEqual([name, 'From a file*'])
    await goTo(page, name)
    expect(await own(page)).toMatchObject({ name, shapes })
    await openFileByKey(page, fileNamed('Another file'))
    await expect.poll(() => tabs(page)).toEqual([name, 'Another file*', 'From a file'])
    // The same file again is the same diagram: it goes to its tab, and no third tab is made.
    await openFileByKey(page, fileNamed('From a file'))
    await expect.poll(() => tabs(page)).toEqual([name, 'Another file', 'From a file*'])
  })

  test(`${ui}: Ctrl+O takes the tab of an empty diagram that was never changed, and a recent diagram, a dropped file and a pasted diagram each open in a new tab beside a diagram without changes`, async ({ page }) => {
    await openApp(page, query)
    const { name } = await own(page)
    // “New diagram” takes the tab of the example nobody changed, which is a row of the recent diagrams from then on.
    await page.keyboard.press('ControlOrMeta+k')
    await page.keyboard.type('new diagram')
    await page.keyboard.press('Enter')
    await expect.poll(() => tabs(page)).toEqual(['Untitled diagram*'])
    await openFileByKey(page, fileNamed('From a file'))
    await expect.poll(() => tabs(page)).toEqual(['From a file*'])
    await pressRecentRow(page, query !== '', name)
    await expect.poll(() => tabs(page)).toEqual(['From a file', `${name}*`])
    await dropFile(page, 'Dropped file')
    await expect.poll(() => tabs(page)).toEqual(['From a file', name, 'Dropped file*'])
    await pasteDiagram(page, 'Pasted file')
    await expect.poll(() => tabs(page)).toEqual(['From a file', name, 'Dropped file', 'Pasted file*'])
    // Each of the three keeps its own drawing: the first is as its file gave it.
    await goTo(page, 'From a file')
    expect((await own(page)).name).toBe('From a file')
  })

  test(`${ui}: after a reload the tabs that were open stand again in their order with the same one in front, a change in a tab behind it is still there, and nothing is said`, async ({ page }) => {
    await openApp(page, query)
    const { name } = await own(page)
    const moved = await change(page)
    const where = await position(page, moved)
    await openFileByKey(page, fileNamed('From a file'))
    await openFileByKey(page, fileNamed('Another file'))
    await goTo(page, 'From a file')
    await expect.poll(() => tabs(page)).toEqual([name, 'From a file*', 'Another file'])
    await openApp(page, query)
    await expect.poll(() => tabs(page)).toEqual([name, 'From a file*', 'Another file'])
    expect(await onScreen(page)).toEqual([])
    // The first tab's change was never saved to a file: it comes back with its tab, and is still a change to save.
    await goTo(page, name)
    expect(await position(page, moved)).toEqual(where)
    expect(await page.evaluate(() => window.__app.useDoc.getState().dirty)).toBe(true)
    await goTo(page, 'Another file')
    expect((await own(page)).name).toBe('Another file')
  })

  test(`${ui}: with every tab taken Ctrl+O opens the file in the tab in front, and the app says why and where the diagram that was there is kept`, async ({ page }) => {
    await openApp(page, query)
    const { name } = await own(page)
    await takeEveryTab(page)
    await goTo(page, name)
    await noteMessages(page)
    await openFileByKey(page, fileNamed('From a file'))
    await expect.poll(() => tabs(page)).toContain('From a file*')
    await expect(page.locator(TAB)).toHaveCount(MAX_TABS)
    await expect
      .poll(async () => (await said(page)).filter((message) => !message.startsWith('Opened ')))
      .toEqual([expect.stringMatching(/^\d+ tabs are open, the most there can be, so this diagram took the tab in front\. The one that was there is kept: File, Reopen previous\.$/)])
  })

  test(`${ui}: eight diagrams are open at once in a window 1,024 px wide: every tab and “+” stand whole, a name with no room is cut and said whole under the pointer; with every tab taken the grey “+” is still in sight and says why`, async ({ page }) => {
    await page.setViewportSize({ width: 1024, height: 720 })
    await openApp(page, query)
    const { name } = await own(page)
    await takeEveryTab(page, MAX_TABS - 8)
    const row = await page.locator('.doc-tabs__tab, .doc-tabs__new').evaluateAll((all) => all.map((part) => part.getBoundingClientRect()).map(({ left, right, width }) => ({ left, right, width })))
    expect(Math.min(...row.map((part) => part.left))).toBeGreaterThanOrEqual(0)
    expect(Math.max(...row.map((part) => part.right))).toBeLessThanOrEqual(1024)
    for (const tab of row.slice(0, -1)) expect(tab.width).toBeGreaterThanOrEqual(90)
    // The first diagram's name has no room on its tab: it is cut there, and whole under a real pointer.
    const first = page.locator(TAB).first()
    expect(await first.locator('.doc-tabs__label').evaluate((label) => label.scrollWidth > label.clientWidth)).toBe(true)
    await first.hover()
    await expect(page.locator('.doc-tabs__tip strong')).toHaveText(name)
    // The grey “+” under a real pointer: a press makes no tab and says why.
    await takeEveryTab(page)
    await noteMessages(page)
    const plus = (await page.locator('.doc-tabs__new').boundingBox())!
    await page.mouse.click(plus.x + plus.width / 2, plus.y + plus.height / 2)
    await expect.poll(() => said(page)).toEqual([`${MAX_TABS} tabs are open, the most there can be: close one first.`])
    await expect(page.locator(TAB)).toHaveCount(MAX_TABS)
  })
}

test('by the keyboard alone: F6 and Tab reach the strip, Left and Right go to the next tab, Delete closes it, and with one tab left the keys are the stage’s', async ({ page }) => {
  await openApp(page, '')
  await page.keyboard.press('ControlOrMeta+Alt+t')
  await page.keyboard.press('ControlOrMeta+Alt+t')
  await expect.poll(() => tabs(page)).toEqual(['Agent platform 2027', 'Untitled diagram', 'Untitled diagram 2*'])
  // F6 walks the parts of the window to the menu bar; from there Tab goes on, past the top bar's buttons, to the strip, which is one stop.
  const keyboardIs = () =>
    page.evaluate(() => {
      const el = document.activeElement
      return { inTop: el !== document.body && el?.closest('.app__top') !== null, onTab: el?.getAttribute('role') === 'tab' && el.closest('.doc-tabs') !== null, says: (el?.getAttribute('aria-label') ?? el?.textContent ?? '').slice(0, 30) }
    })
  // From the stage ONE F6 is the menu bar: the case sees the keyboard there, as a person does, before it walks on
  // with Tab. A second F6 goes on to the next part of the window, past the strip.
  await page.keyboard.press('F6')
  await expect.poll(async () => (await keyboardIs()).inTop).toBe(true)
  const walked: string[] = []
  for (let press = 0; press < 30 && !(await keyboardIs()).onTab; press++) {
    await page.keyboard.press('Tab')
    walked.push(`Tab: ${(await keyboardIs()).says}`)
  }
  expect((await keyboardIs()).onTab, `the keyboard's way: ${walked.join(' | ')}`).toBe(true)
  await expect(page.locator(`${TAB}:focus`)).toHaveText('Untitled diagram 2')
  await page.keyboard.press('ArrowLeft')
  await expect.poll(() => tabs(page)).toEqual(['Agent platform 2027', 'Untitled diagram*', 'Untitled diagram 2'])
  await page.keyboard.press('ArrowLeft')
  await expect.poll(() => tabs(page)).toEqual(['Agent platform 2027*', 'Untitled diagram', 'Untitled diagram 2'])
  await page.keyboard.press('ArrowRight')
  await expect.poll(() => tabs(page)).toEqual(['Agent platform 2027', 'Untitled diagram*', 'Untitled diagram 2'])
  await page.keyboard.press('Delete')
  await expect.poll(() => tabs(page)).toEqual(['Agent platform 2027', 'Untitled diagram*'])
  await page.keyboard.press('Delete')
  await oneTab(page)
  expect((await own(page)).name).toBe('Agent platform 2027')
  // The tab that closed took the keyboard's place with it: nothing has the keyboard, which is how the stage has it, and Tab goes to a shape.
  await page.keyboard.press('Tab')
  await expect.poll(async () => (await own(page)).selected).toHaveLength(1)
  expect(await page.evaluate(() => document.activeElement === document.body)).toBe(true)
})

test('Back, after a switch, goes to the tab that was left, with its Undo steps', async ({ page }) => {
  await openApp(page, '')
  await change(page)
  await openExample(page, 'Every email, filtered, answered')
  await change(page)
  await goTo(page, 'Agent platform 2027')
  await expect.poll(async () => (await own(page)).undo).toBe(1)
  await goTo(page, 'Every email, filtered, answered')
  await page.keyboard.press('ControlOrMeta+[')
  await expect.poll(() => tabs(page), { timeout: 15_000 }).toEqual(['Agent platform 2027*', 'Every email, filtered, answered'])
  await expect.poll(async () => (await own(page)).undo).toBe(1)
})

test('a busy session: from a list of five changed diagrams, three changed diagrams in tabs and ten switches: each tab keeps its own, nothing is asked, no switch says anything, and no message names an open tab', async ({ page }) => {
  test.slow()
  let dialogs = 0
  page.on('dialog', () => dialogs++)
  await openApp(page, '')
  // Five diagrams with changes on the list of recent diagrams: each changed, then closed from beside the next.
  const listed = ['Delivery workflow', 'Shape pack', 'Layered system', 'Event pipeline', 'Every email, filtered, answered']
  await openExample(page, listed[0])
  for (let n = 0; n < listed.length; n++) {
    await change(page)
    const next = listed[n + 1] ?? 'Ticket to merged pull request'
    await openExample(page, next)
    await page.locator('.doc-tabs__tab').first().locator('.doc-tabs__close').click()
    await oneTab(page)
  }
  await noteMessages(page)
  // Three changed diagrams in tabs: an example flat and zoomed, an example in 3D, and a drawing of the person's own.
  await page.keyboard.press('2')
  await viewAtRest(page)
  const centre = await stageCentre(page)
  await page.mouse.move(centre.x, centre.y)
  await page.mouse.wheel(0, -240)
  await change(page)
  await openExample(page, 'Review becomes the bottleneck')
  await page.keyboard.press('3')
  await change(page)
  await page.locator('.doc-tabs__new').click()
  await expect.poll(() => tabs(page)).toEqual(['Ticket to merged pull request', 'Review becomes the bottleneck', 'Untitled diagram*'])
  await page.keyboard.press('2')
  // Where a pile of four messages stood before the three closings were said together in one: a message lets the
  // pointer through, so the double click is the stage's wherever the messages reach.
  await addShape(page, { x: centre.x, y: centre.y + 40 }, 'Mine')
  await expect.poll(async () => (await own(page)).shapes).toBe(1)
  const open = ['Ticket to merged pull request', 'Review becomes the bottleneck', 'Untitled diagram']
  const kept: Record<string, Awaited<ReturnType<typeof own>>> = { [open[2]]: await atRest(page) }
  for (const name of open.slice(0, 2)) {
    await goTo(page, name)
    kept[name] = await atRest(page)
  }
  expect(kept[open[0]]).toMatchObject({ mode: '2d', undo: 1 })
  expect(kept[open[1]]).toMatchObject({ mode: '3d', undo: 1 })
  const saidBefore = await said(page)
  // Ten switches.
  for (const at of [2, 0, 1, 2, 1, 0, 2, 0, 1, 0]) {
    await goTo(page, open[at])
    await expect.poll(() => own(page), { message: `switch to ${open[at]}` }).toEqual(kept[open[at]])
  }
  expect(await said(page), 'no switch says anything').toEqual(saidBefore)
  expect(dialogs).toBe(0)
  expect(await page.evaluate(() => window.__app.useUI.getState().dialog)).toBeNull()
  // What the openings said: the list was full of work that was never saved, and it grew. Nothing made way, and none says "is kept".
  for (const message of await said(page)) {
    expect(message).not.toMatch(/had to make way|is gone|are gone|no room left/)
    expect(message).not.toContain('is kept')
  }
})

test('a new tab, at once a double click, a name and a second shape: both stand a second later, after a switch away and back, and after a reload in their tab, which stands again', { tag: '@smoke' }, async ({ page }) => {
  await openApp(page, '')
  const centre = await stageCentre(page)
  const names = () => page.evaluate(() => (Object.values(window.__app.useDoc.getState().doc.nodes) as Array<{ label: string }>).map((node) => node.label).sort())
  await page.keyboard.press('ControlOrMeta+Alt+t')
  await addShape(page, centre, 'Mine')
  // In front of the first, on the layer's sheet: clear of the bar over the selection and of the layer's name with its eye.
  await addShape(page, { x: centre.x + 100, y: centre.y + 110 }, 'Second')
  await expect.poll(names).toEqual(['Mine', 'Second'])
  await page.waitForTimeout(1000)
  expect(await names()).toEqual(['Mine', 'Second'])
  expect(await tabs(page)).toEqual(['Agent platform 2027', 'Untitled diagram*'])
  await goTo(page, 'Agent platform 2027')
  await goTo(page, 'Untitled diagram')
  await expect.poll(names).toEqual(['Mine', 'Second'])
  // Left behind another tab and the page loaded again: the drawing was never saved to a file, and its tab stands again with it whole.
  await goTo(page, 'Agent platform 2027')
  await openApp(page, '')
  await expect.poll(() => tabs(page)).toEqual(['Agent platform 2027*', 'Untitled diagram'])
  await goTo(page, 'Untitled diagram')
  expect(await names()).toEqual(['Mine', 'Second'])
})

test('while presenting, with the interface hidden and in the distraction-free build nothing of the strip is on the screen, and its keys do nothing in front of a room', async ({ page }) => {
  await openApp(page, '')
  await page.keyboard.press('ControlOrMeta+Alt+t')
  await expect.poll(() => tabs(page)).toEqual(['Agent platform 2027', 'Untitled diagram*'])
  const gone = async (how: string) => {
    await expect.poll(() => boxes(page), { message: how }).toMatchObject({ top: { height: 0 }, strip: { height: 0 }, stage: { y: 0 } })
  }
  const back = () => expect.poll(() => boxes(page)).toMatchObject({ top: { y: 0, bottom: 74 }, strip: { y: 44, bottom: 74 }, stage: { y: 110, height: 584 } })
  await page.evaluate(() => window.__app.runCommand('factory.present'))
  await gone('presenting')
  await page.keyboard.press('ControlOrMeta+Alt+1')
  await page.keyboard.press('ControlOrMeta+Alt+t')
  await page.keyboard.press('Escape')
  await back()
  expect(await tabs(page)).toEqual(['Agent platform 2027', 'Untitled diagram*'])
  await page.keyboard.press('ControlOrMeta+\\')
  await gone('the interface hidden')
  await page.keyboard.press('ControlOrMeta+\\')
  await back()
  await page.keyboard.press('ControlOrMeta+Shift+\\')
  await gone('the distraction-free build')
  await page.keyboard.press('ControlOrMeta+Shift+\\')
  await back()
})

/* ------------------------------------------------------------------ the messages that are drawn */

/**
 * Notes the words of every message that is DRAWN at a frame from here on (the page's own list of messages, as a
 * person sees it), each once. Not the store's list: a sentence that is said and taken off again in the store is
 * still drawn, for as long as the message lives.
 */
const noteDrawn = (page: Page) =>
  page.evaluate(() => {
    const drawn: string[] = []
    const look = (): void => {
      for (const message of document.querySelectorAll('.chrome-toast__text')) {
        const words = (message.textContent ?? '').trim()
        if (!drawn.includes(words)) drawn.push(words)
      }
      requestAnimationFrame(look)
    }
    requestAnimationFrame(look)
    ;(window as unknown as { drawn: string[] }).drawn = drawn
  })
const drawn = (page: Page) => page.evaluate(() => (window as unknown as { drawn: string[] }).drawn)

const fileRow = async (page: Page, row: RegExp): Promise<void> => {
  await page.getByRole('menubar').getByRole('menuitem', { name: 'File', exact: true }).click()
  await page.getByRole('menuitem', { name: row }).click()
}

/** The doors that open another diagram over changed work, each as a person uses it, with what it says. */
const DOORS: Array<[door: string, open: (page: Page) => Promise<void>, says: RegExp]> = [
  ['File, New diagram', (page) => fileRow(page, /^New diagram/), /^Started a new diagram\.$/],
  ['File, Open diagram, a file', (page) => openFileBy(page, /^Open diagram(?! in a new tab)/, fileNamed('From a file')), /^Opened “From a file\.superglass\.json”\./],
  ['File, Reopen previous diagram', (page) => fileRow(page, /^Reopen previous/), /^Reopened "Agent platform 2027"\.$/],
  [
    'a row of File, Recent diagrams',
    (page) => pressRecentRow(page, false, 'Agent platform 2027'),
    /^Reopened "Agent platform 2027"\.$/,
  ],
  ['a file dropped on the stage', (page) => dropFile(page, 'Dropped file'), /^Opened “Dropped file\.superglass\.json”\./],
  ['a diagram’s text pasted', (page) => pasteDiagram(page, 'Pasted file'), /^Opened "Pasted file"\./],
  [
    'the list of commands, “new diagram”',
    async (page) => {
      await page.keyboard.press('ControlOrMeta+k')
      await page.keyboard.type('new diagram')
      await page.keyboard.press('Enter')
    },
    /^Started a new diagram\.$/,
  ],
  ['an example, a plain click', (page) => openExample(page, 'Ticket to merged pull request'), /^Opened Ticket to merged pull request/],
]

for (const [door, open, says] of DOORS) {
  test(`no frame draws “… is kept: File, Reopen previous.” of a diagram that keeps its tab: ${door}`, async ({ page }) => {
    await openApp(page, '')
    await openExample(page, 'Every email, filtered, answered')
    await change(page)
    await oneTab(page)
    await noteDrawn(page)
    await open(page)
    await expect.poll(async () => (await tabs(page)).length).toBe(2)
    expect((await tabs(page))[0]).toBe('Every email, filtered, answered')
    // The door's own message is drawn (the watcher sees what a person sees), and through its first second no frame has the sentence.
    await expect.poll(() => drawn(page)).toContainEqual(expect.stringMatching(says))
    await page.waitForTimeout(1000)
    for (const words of await drawn(page)) expect(words).not.toContain('is kept')
  })
}

test('a diagram with nothing drawn wears no dot and says nothing of keeping, and an opening takes its tab as it takes an untouched one', async ({ page }) => {
  await openApp(page, '')
  await change(page)
  await page.keyboard.press('ControlOrMeta+Alt+t')
  await expect.poll(() => tabs(page)).toEqual(['Agent platform 2027', 'Untitled diagram*'])
  await page.getByRole('button', { name: 'Add layer above' }).click()
  await expect.poll(() => page.evaluate(() => window.__app.useDoc.getState().dirty)).toBe(true)
  const marks = () => page.locator('.doc-tabs__tab').evaluateAll((all) => all.map((tab) => tab.querySelector('.doc-tabs__dot')?.getAttribute('data-mark') ?? 'none'))
  expect(await marks()).toEqual(['changes', 'none'])
  // The tooltip's second line, drawn under a real pointer.
  await page.locator(TAB).nth(1).hover()
  await expect(page.locator('.doc-tabs__tip')).toContainText('No changes that are not saved.')
  await expect(page.locator('.doc-tabs__tip')).not.toContainText('keeps')
  await openExample(page, 'Ticket to merged pull request')
  await expect.poll(() => tabs(page)).toEqual(['Agent platform 2027', 'Ticket to merged pull request*'])
})

test('a second tab comes and goes ten times, and the one diagram left is drawn where it was: the zoom’s read-out and twenty shapes, to the pixel', async ({ page }) => {
  test.slow()
  await openApp(page, '')
  /** The zoom's read-out, the stage's box, and where twenty shapes are drawn on the page. */
  const seen = () =>
    page.evaluate(() => {
      const { useDoc, bridge } = window.__app
      const camera = bridge.root!.camera
      camera.updateMatrixWorld()
      const rect = bridge.root!.gl.domElement.getBoundingClientRect()
      const shapes = (Object.values(useDoc.getState().doc.nodes) as Array<{ position: { x: number; z: number } }>).slice(0, 20).map((node) => {
        const v = camera.position.clone().set(node.position.x, 0, node.position.z).project(camera)
        return [rect.left + ((v.x + 1) / 2) * rect.width, rect.top + ((1 - v.y) / 2) * rect.height]
      })
      return { zoom: document.querySelector('.chrome-viewbar__zoom')?.textContent, stage: [rect.top, rect.height], shapes }
    })
  await atRest(page)
  const before = await seen()
  expect(before.shapes).toHaveLength(20)
  for (let round = 1; round <= 10; round++) {
    await page.keyboard.press('ControlOrMeta+Alt+t')
    await expect.poll(async () => (await tabs(page)).length).toBe(2)
    await page.locator('.doc-tabs__tab').nth(1).locator('.doc-tabs__close').click()
    await oneTab(page)
  }
  await atRest(page)
  const after = await seen()
  expect(after.zoom).toBe(before.zoom)
  expect(after.stage).toEqual(before.stage)
  after.shapes.forEach(([x, y], i) => {
    expect(Math.abs(x - before.shapes[i][0]), `shape ${i + 1}, across`).toBeLessThan(0.5)
    expect(Math.abs(y - before.shapes[i][1]), `shape ${i + 1}, down`).toBeLessThan(0.5)
  })
})

test('the Delete that closed the last tab but one deletes no shape, held or pressed again at once; a Delete after that is the stage’s again', async ({ page }) => {
  await openApp(page, '')
  await change(page)
  const shapes = (await own(page)).shapes
  await page.keyboard.press('ControlOrMeta+Alt+t')
  await expect.poll(() => tabs(page)).toEqual(['Agent platform 2027', 'Untitled diagram*'])
  await page.locator(TAB).nth(1).focus()
  await page.keyboard.down('Delete')
  // The same key down again while it is held is what the keyboard repeats; then a new press at once. A hand does not
  // wait for the page between them: drawn in software the frame of the diagram that came forward holds it over half a second.
  await Promise.all([page.keyboard.down('Delete'), page.keyboard.up('Delete'), page.keyboard.press('Delete')])
  await oneTab(page)
  expect(await own(page)).toMatchObject({ name: 'Agent platform 2027', shapes, undo: 1 })
  expect((await own(page)).selected).toHaveLength(1)
  // After the time of a double click the key is the stage's: it deletes the selected shape.
  await page.waitForTimeout(700)
  await page.keyboard.press('Delete')
  await expect.poll(async () => (await own(page)).shapes).toBe(shapes - 1)
})

/** Whether the app's server answers behind the page: a build that is served as plain files has none. */
async function serverIsBehind(request: APIRequestContext): Promise<boolean> {
  const health = await request.get('/api/health').catch(() => null)
  const body = (await health?.json().catch(() => null)) as { name?: string } | null
  return isHealthName(body?.name)
}

/** A diagram of the workspace with one shape, made through the server: the id the workspace knows it by, and its name. */
async function inWorkspace(request: APIRequestContext, name: string): Promise<{ id: string; name: string }> {
  // Made as a tab of the app makes one: an open app adds a tab for a diagram that anyone else made, also on the pages of the cases beside this one.
  const made = await request.post('/api/diagrams', { headers: headersSaying({ client: 'browser' }), data: { name, ops: [{ op: 'addShape', concept: 'service', label: `${name}, its shape` }] } })
  expect(made.status(), `the workspace makes "${name}"`).toBe(201)
  return { id: ((await made.json()) as { id: string }).id, name }
}

const linkedTo = (page: Page) => page.evaluate(() => window.__app.remote.useRemote.getState().documentId as string | null)

/** The page is loaded anew, as the browser's own reload does it: at the address the page has by now. */
async function reloadPage(page: Page): Promise<void> {
  await page.reload()
  await page.waitForFunction(() => !!window.__app?.bridge?.root)
}

/*
 * THESE CASES NEED THE APP'S OWN SERVER BEHIND THE PAGE, with a workspace it may write in: each makes its two
 * diagrams there through the API and takes them away again. Against a page with no server they are skipped.
 */
for (const [ui, shell] of [
  ['the classic UI', ''],
  ['the simple UI', '&shell=lean'],
] as const) {
  test(`${ui}, with the app’s own server: after a reload the tabs of workspace diagrams stand again in their order with the same one in front, each as the workspace has it, and a press goes to one; where the server no longer answers they are left out and one sentence says so`, async ({ page, request }) => {
    test.skip(!(await serverIsBehind(request)), 'The app’s own server is not behind this page: a workspace diagram comes from its workspace.')
    const tag = `${Date.now().toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`
    const plan = await inWorkspace(request, `Plan ${tag}`)
    const map = await inWorkspace(request, `Map ${tag}`)
    try {
      // Each was open in this browser once, so each has its row of the recent diagrams.
      await openApp(page, `doc=${map.id}${shell}`)
      await expect.poll(() => tabs(page)).toEqual([`${map.name}*`])
      await openApp(page, `doc=${plan.id}${shell}`)
      await expect.poll(() => tabs(page)).toEqual([`${plan.name}*`])
      await pressRecentRow(page, shell !== '', map.name)
      await expect.poll(() => tabs(page)).toEqual([plan.name, `${map.name}*`])
      await openFileByKey(page, fileNamed('From a file'))
      await expect.poll(() => tabs(page)).toEqual([plan.name, map.name, 'From a file*'])
      // A change in the workspace diagram, which the workspace has a moment later.
      await goTo(page, plan.name)
      await expect.poll(() => linkedTo(page)).toBe(plan.id)
      const moved = await change(page)
      const where = await position(page, moved)
      await expect
        .poll(async () => ((await (await request.get(`/api/diagrams/${plan.id}`)).json()) as { document: { nodes: Record<string, Shape> } }).document.nodes[moved]?.position)
        .toEqual(where)

      await reloadPage(page)
      await expect.poll(() => tabs(page)).toEqual([`${plan.name}*`, map.name, 'From a file'])
      await expect.poll(() => linkedTo(page)).toBe(plan.id)
      expect(await position(page, moved)).toEqual(where)
      expect(await onScreen(page)).toEqual([])
      // A press on the other workspace diagram's tab goes to it as the workspace has it, and the page is linked to it.
      await goTo(page, map.name)
      await expect.poll(() => linkedTo(page)).toBe(map.id)
      expect((await own(page)).shapes).toBe(1)
      await goTo(page, 'From a file')
      expect((await own(page)).name).toBe('From a file')

      // The server no longer answers: the page still loads, and its questions for the workspace's diagrams fail.
      await page.route('**/api/**', (route) => route.abort())
      await reloadPage(page)
      await expect.poll(() => tabs(page)).toEqual(['From a file*'])
      await expect.poll(async () => (await onScreen(page)).filter((message) => message.includes('not open again'))).toEqual([`“${plan.name}”, “${map.name}” are not open again: the workspace did not answer.`])
    } finally {
      for (const each of [plan, map]) await request.delete(`/api/diagrams/${each.id}`).catch(() => null)
    }
  })

  test(`${ui}, with the app’s own server: a tab whose diagram the workspace no longer has is left out after a reload, and the one sentence that says so is still read when the workspace diagram in front has taken the stage`, async ({ page, request }) => {
    test.skip(!(await serverIsBehind(request)), 'The app’s own server is not behind this page: a workspace diagram comes from its workspace.')
    const tag = `${Date.now().toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`
    const plan = await inWorkspace(request, `Plan ${tag}`)
    const map = await inWorkspace(request, `Map ${tag}`)
    try {
      await openApp(page, `doc=${map.id}${shell}`)
      await expect.poll(() => tabs(page)).toEqual([`${map.name}*`])
      await openApp(page, `doc=${plan.id}${shell}`)
      await expect.poll(() => tabs(page)).toEqual([`${plan.name}*`])
      await pressRecentRow(page, shell !== '', map.name)
      await expect.poll(() => tabs(page)).toEqual([plan.name, `${map.name}*`])
      await goTo(page, plan.name)
      await expect.poll(() => linkedTo(page)).toBe(plan.id)
      // The workspace loses the diagram of the tab behind the front.
      expect((await request.delete(`/api/diagrams/${map.id}`)).ok()).toBe(true)

      await reloadPage(page)
      // Where a person reads it: a pop-up in the classic UI, the right of the line at the top in the simple UI.
      const said = page.locator(shell === '' ? '.chrome-toast' : '[data-testid="lean-place"] [data-testid="lean-said"] .lean-said__words')
      const sentence = `“${map.name}” is not open again: the workspace no longer has it.`
      await expect(said).toHaveText(sentence)
      // The page starts on the drawing this browser kept; the diagram of its address takes the stage after it.
      await expect.poll(() => page.evaluate(() => window.__app.remote.useRemote.getState().state as string)).toBe('saved')
      expect(await own(page)).toMatchObject({ name: plan.name })
      await page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))))
      await expect(said).toHaveText(sentence)
      expect(await tabs(page)).toEqual([`${plan.name}*`])
    } finally {
      for (const each of [plan, map]) await request.delete(`/api/diagrams/${each.id}`).catch(() => null)
    }
  })
}

test('with the app’s own server: a workspace diagram in a tab behind the one in front is counted as held behind and the one in front is not; brought to the front, closed and after a reload the count follows', async ({ page, request }) => {
  test.skip(!(await serverIsBehind(request)), 'The app’s own server is not behind this page: it is the one that counts the tabs.')
  const tag = `${Date.now().toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`
  const plan = await inWorkspace(request, `Plan ${tag}`)
  const map = await inWorkspace(request, `Map ${tag}`)
  /** How many tabs of the app have each of the two in front and how many hold it behind, as the server counts them: the plan, then the map. */
  const counted = () =>
    Promise.all(
      [plan, map].map(async ({ id }) => {
        const { tabs, behind } = (await (await request.get(`/api/diagrams/${id}/ui`)).json()) as { tabs: number; behind: number }
        return { tabs, behind }
      }),
    )
  const [IN_FRONT, BEHIND, NOWHERE] = [
    { tabs: 1, behind: 0 },
    { tabs: 0, behind: 1 },
    { tabs: 0, behind: 0 },
  ]
  try {
    // Each was open in this browser once, so each has its row of the recent diagrams.
    await openApp(page, `doc=${map.id}`)
    await expect.poll(() => tabs(page)).toEqual([`${map.name}*`])
    const errors = await openApp(page, `doc=${plan.id}`)
    await expect.poll(() => tabs(page)).toEqual([`${plan.name}*`])
    await expect.poll(counted).toEqual([IN_FRONT, NOWHERE])
    // The map is opened beside the plan: the plan goes behind.
    await pressRecentRow(page, false, map.name)
    await expect.poll(() => tabs(page)).toEqual([plan.name, `${map.name}*`])
    await expect.poll(counted).toEqual([BEHIND, IN_FRONT])
    await goTo(page, plan.name)
    await expect.poll(counted).toEqual([IN_FRONT, BEHIND])
    await reloadPage(page)
    await expect.poll(() => tabs(page)).toEqual([`${plan.name}*`, map.name])
    await expect.poll(counted).toEqual([IN_FRONT, BEHIND])
    // The tab behind is closed: its diagram is in no tab.
    await page.locator('.doc-tabs__tab').nth(1).locator('.doc-tabs__close').click()
    await expect.poll(() => tabs(page)).toEqual([`${plan.name}*`])
    await expect.poll(counted).toEqual([IN_FRONT, NOWHERE])
    expect(errors).toEqual([])
    await page.close()
    await expect.poll(counted).toEqual([NOWHERE, NOWHERE])
  } finally {
    for (const each of [plan, map]) await request.delete(`/api/diagrams/${each.id}`).catch(() => null)
  }
})
