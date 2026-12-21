import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp, shapeOnPage, ui, viewAtRest } from './helpers.ts'

/**
 * ONE RULE FOR THE KEYS (renaming took a right click and "Rename", or a double click and a dialog; the way
 * to rename has to be the same everywhere, easy to use and easy to remember, and it cannot rest on F2,
 * which is hard to reach on a Mac keyboard):
 *
 * With a shape, a connector or a layer in hand, Shift+Enter renames it; Enter or a double click opens what the
 * thing has. The right click says "Rename" and then "Options…". F2 does what Shift+Enter does in every state and
 * is taught nowhere. A connector follows the same row as a shape: its right click says
 * "Edit label" and then "Options…".
 *
 * Every cell of that table is tried here by real keys and a real pointer, in both interfaces, on the small
 * example (Client, Route, Database on one layer, joined in a row).
 */

test.use({ viewport: { width: 1280, height: 720 } })

const OPTIONS = 'shapeOptions'
/** The dialog of a sticky note, as the interface's store names it. */
const NOTE_DOC = 'noteDoc'
const NEEDS_ONE = 'Select one shape or one connector first'
/** The two chords that rename: the one that is taught, and the function key for the keyboards that have it. */
const RENAMES = ['Shift+Enter', 'F2'] as const

interface Shape {
  id: string
  label: string
  kind: string
  position: { x: number; z: number }
}
interface Editing {
  type: 'node' | 'edge'
  id: string
}
interface Selection {
  nodeIds: string[]
  edgeIds: string[]
}

const shapes = (page: Page) => page.evaluate(() => Object.values(window.__app.useDoc.getState().doc.nodes) as Shape[])
const named = async (page: Page, label: string) => (await shapes(page)).find((each) => each.label === label)!
const labelOf = (page: Page, id: string) => page.evaluate((id) => (window.__app.useDoc.getState().doc.nodes[id] as Shape).label, id)
const lineLabel = (page: Page, id: string) => page.evaluate((id) => (window.__app.useDoc.getState().doc.edges[id] as { label?: string }).label ?? '', id)
const select = (page: Page, nodeIds: string[], edgeIds: string[] = []) => page.evaluate(([nodeIds, edgeIds]) => window.__app.useUI.getState().select({ nodeIds, edgeIds }), [nodeIds, edgeIds])
const editing = (page: Page) => ui<Editing | null>(page, 'editing')
const dialog = (page: Page) => ui<string | null>(page, 'dialog')
const layerNamed = (page: Page) => ui<string | null>(page, 'renamingLayerId')
const undoSteps = (page: Page) => page.evaluate(() => window.__app.useDoc.getState().past.length)
const said = (page: Page) => page.evaluate(() => (window.__app.useUI.getState().toasts as Array<{ message: string }>).map((toast) => toast.message))
const keysOf = (page: Page, id: string) => page.evaluate((id) => (window.__app.allCommands() as Array<{ id: string; keys?: string[] }>).find((command) => command.id === id)?.keys ?? [], id)
/** The first rows of the menu that is open, each as its words and the chord beside them. */
const menuRows = (page: Page) =>
  page.evaluate(() => [...document.querySelectorAll('[role="menu"] [role^="menuitem"]')].slice(0, 3).map((row) => ({ words: row.querySelector('.k-menu__label')?.textContent ?? '', chord: row.getAttribute('aria-keyshortcuts') })))

/** Nothing open and nothing typed: the stage as a person finds it between two tries. */
async function atRest(page: Page): Promise<void> {
  for (let press = 0; press < 3; press++) await page.keyboard.press('Escape')
  await expect.poll(async () => [await editing(page), await dialog(page), await layerNamed(page)]).toEqual([null, null, null])
}

/**
 * Lets one file go over the stage and answers the shape it became. A pointer cannot carry a file in a test: the
 * drop is made of the events a browser sends, as in custom-shapes-drop.spec.ts; all after it is real keys and pointer.
 */
async function dropFile(page: Page, file: { name: string; type: string; text?: string; png?: number }, at: { x: number; y: number }): Promise<Shape> {
  const before = (await shapes(page)).map((shape) => shape.id)
  await page.evaluate(
    async ({ file, at }) => {
      let body: BlobPart = file.text ?? ''
      if (file.png) {
        const canvas = document.createElement('canvas')
        canvas.width = canvas.height = file.png
        canvas.getContext('2d')!.fillRect(0, 0, file.png, file.png)
        body = await new Promise<Blob>((done) => canvas.toBlob((blob) => done(blob!), 'image/png'))
      }
      const carried = new DataTransfer()
      carried.items.add(new File([body], file.name, { type: file.type }))
      const under = document.elementFromPoint(at.x, at.y)!
      const send = (type: string) => under.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, clientX: at.x, clientY: at.y, dataTransfer: carried }))
      send('dragenter')
      send('dragover')
      await new Promise((done) => setTimeout(done, 120))
      send('drop')
    },
    { file, at },
  )
  await expect.poll(async () => (await shapes(page)).length).toBe(before.length + 1)
  return (await shapes(page)).find((shape) => !before.includes(shape.id))!
}

/** A point of the page where the pointer is on the connector between two shapes, found as a hand finds it: by moving along the way between them. */
async function pointOnTheLine(page: Page, from: Shape, to: Shape): Promise<{ id: string; x: number; y: number }> {
  const [a, b] = [await shapeOnPage(page, from.id), await shapeOnPage(page, to.id)]
  for (let step = 4; step <= 16; step++) {
    const at = { x: a.x + ((b.x - a.x) * step) / 20, y: a.y + ((b.y - a.y) * step) / 20 }
    await page.mouse.move(at.x, at.y, { steps: 3 })
    const id = await page
      .waitForFunction(() => window.__app.useUI.getState().hoveredEdgeId as string | null, null, { timeout: 300 })
      .then((found) => found.jsonValue())
      .catch(() => null)
    if (id) return { id, ...at }
  }
  throw new Error(`The pointer found no connector between ${from.label} and ${to.label}.`)
}

for (const app of ['factory', 'basic'] as const) {
  const QUERY = `sample=tiny&mode=2d&app=${app}`

  test.describe(`the rule of the keys, in ${app === 'factory' ? 'AI factory' : 'Basic'}`, () => {
    test('a shape: Enter and a double click open its options with the name in hand; Shift+Enter renames in place, one Undo step; F2 does the same; the right click says "Rename", then "Options…"', async ({ page }) => {
      await openApp(page, QUERY)
      const client = await named(page, 'Client')
      const at = await shapeOnPage(page, client.id)

      await page.mouse.click(at.x, at.y)
      await page.keyboard.press('Enter')
      await expect.poll(() => dialog(page)).toBe(OPTIONS)
      await expect(page.getByRole('dialog').locator('[data-part~="name"] textarea')).toBeFocused()
      expect(await editing(page)).toBeNull()
      await atRest(page)

      await page.mouse.dblclick(at.x, at.y)
      await expect.poll(() => dialog(page)).toBe(OPTIONS)
      expect(await editing(page)).toBeNull()
      await atRest(page)

      const steps = await undoSteps(page)
      await select(page, [client.id])
      await page.keyboard.press('Shift+Enter')
      await expect.poll(() => editing(page)).toEqual({ type: 'node', id: client.id })
      expect(await dialog(page)).toBeNull()
      await page.keyboard.press('ControlOrMeta+a')
      await page.keyboard.type('Caller')
      await page.keyboard.press('Enter')
      await expect.poll(() => labelOf(page, client.id)).toBe('Caller')
      // The Enter that keeps a name opens nothing: the options wait for the next one.
      expect([await editing(page), await dialog(page)]).toEqual([null, null])
      expect(await undoSteps(page)).toBe(steps + 1)
      await page.keyboard.press('ControlOrMeta+z')
      await expect.poll(() => labelOf(page, client.id)).toBe('Client')

      await select(page, [client.id])
      await page.keyboard.press('F2')
      await expect.poll(() => editing(page)).toEqual({ type: 'node', id: client.id })
      await atRest(page)

      await page.mouse.click(at.x, at.y, { button: 'right' })
      await expect(page.getByRole('menu')).toBeVisible()
      expect((await menuRows(page)).slice(0, 2)).toEqual([
        { words: 'Rename', chord: 'Shift+Enter' },
        { words: 'Options…', chord: 'Enter' },
      ])
      // The row renames: the same command as the chord.
      await page.getByRole('menuitem', { name: /^Rename/ }).click()
      await expect.poll(() => editing(page)).toEqual({ type: 'node', id: client.id })
    })

    test('a connector: Enter and a double click open its options with its text in hand; Shift+Enter labels it in place, and so does F2; the right click says "Edit label", then "Options…"; the bar’s button says "Edit label" with Shift+Enter', async ({ page }) => {
      await openApp(page, QUERY)
      const line = await pointOnTheLine(page, await named(page, 'Client'), await named(page, 'Route'))
      const open = { type: 'edge', id: line.id }

      await page.mouse.click(line.x, line.y)
      await expect.poll(async () => (await ui<Selection>(page, 'selection')).edgeIds).toEqual([line.id])
      const button = page.locator('.seltool__text')
      await expect(button).toHaveAttribute('aria-label', 'Edit label')
      await expect(button).toHaveAttribute('aria-keyshortcuts', 'Shift+Enter')

      await page.keyboard.press('Shift+Enter')
      await expect.poll(() => editing(page)).toEqual(open)
      await page.keyboard.type('asks')
      await page.keyboard.press('Enter')
      await expect.poll(() => lineLabel(page, line.id)).toBe('asks')
      expect([await editing(page), await dialog(page)]).toEqual([null, null])

      await select(page, [], [line.id])
      await page.keyboard.press('F2')
      await expect.poll(() => editing(page)).toEqual(open)
      expect(await dialog(page)).toBeNull()
      await atRest(page)

      // Enter is the connector's options: its text is in hand there, and no label opens in place. Typed and
      // kept by Enter, the text is the connector's label, in one Undo step.
      const text = page.locator(`[data-testid="shape-options"] [data-part~="label"] textarea`)
      await select(page, [], [line.id])
      await page.keyboard.press('Enter')
      await expect.poll(() => dialog(page)).toBe(OPTIONS)
      expect(await editing(page)).toBeNull()
      await expect(page.getByRole('dialog')).toContainText('asks: options')
      await expect(text).toBeFocused()
      const before = await undoSteps(page)
      await page.keyboard.type('asks for')
      await page.keyboard.press('Enter')
      await expect.poll(() => lineLabel(page, line.id)).toBe('asks for')
      expect(await undoSteps(page)).toBe(before + 1)
      await atRest(page)

      // A double click is the same command, on a connector that was not selected.
      await select(page, [])
      await page.mouse.dblclick(line.x, line.y)
      await expect.poll(() => dialog(page)).toBe(OPTIONS)
      expect(await editing(page)).toBeNull()
      await expect(text).toBeFocused()
      expect((await ui<Selection>(page, 'selection')).edgeIds).toEqual([line.id])
      await atRest(page)

      // The right click says both, in a shape's order; in AI factory "This is" stands over them.
      await page.mouse.click(line.x, line.y, { button: 'right' })
      await expect(page.getByRole('menu')).toBeVisible()
      const rows = await menuRows(page)
      const first = rows.findIndex((row) => row.words === 'Edit label')
      expect(first).toBe(app === 'factory' ? 1 : 0)
      expect(rows.slice(first, first + 2)).toEqual([
        { words: 'Edit label', chord: 'Shift+Enter' },
        { words: 'Options…', chord: 'Enter' },
      ])
      await page.getByRole('menuitem', { name: /^Options…/ }).click()
      await expect.poll(() => dialog(page)).toBe(OPTIONS)
    })

    test('a layer: with nothing selected Shift+Enter and F2 open the active layer’s name in the list; in the list Enter, Shift+Enter and F2 do; a double click on its row does; its menu says "Rename" with Shift+Enter', async ({ page }) => {
      await openApp(page, QUERY)
      const active = await ui<string>(page, 'activeLayerId')

      // Enter with nothing selected is nobody's on the stage.
      await select(page, [])
      await page.keyboard.press('Enter')
      expect([await layerNamed(page), await dialog(page), await editing(page)]).toEqual([null, null, null])

      for (const chord of RENAMES) {
        await select(page, [])
        await page.keyboard.press(chord)
        await expect.poll(() => layerNamed(page), chord).toBe(active)
        await expect(page.getByRole('textbox', { name: 'Layer name' })).toBeFocused()
        await atRest(page)
      }

      // The keyboard in the list: the list's own keys rename its layer, whatever is selected on the stage.
      const client = await named(page, 'Client')
      for (const chord of ['Enter', ...RENAMES]) {
        await select(page, [client.id])
        await page.getByRole('grid', { name: 'Layers, top layer first' }).focus()
        await page.keyboard.press(chord)
        await expect.poll(() => layerNamed(page), chord).toBe(active)
        expect([await editing(page), await dialog(page)], chord).toEqual([null, null])
        await atRest(page)
      }

      await select(page, [])
      const row = (await page.locator('[data-layer-row].is-active').first().boundingBox())!
      await page.mouse.dblclick(row.x + row.width / 2, row.y + row.height / 2)
      await expect.poll(() => layerNamed(page)).toBe(active)
      await atRest(page)

      await page.mouse.click(row.x + row.width / 2, row.y + row.height / 2, { button: 'right' })
      await expect(page.getByRole('menu')).toBeVisible()
      expect((await menuRows(page))[0]).toEqual({ words: 'Rename', chord: 'Shift+Enter' })
    })

    test('two shapes: Enter opens their options; Shift+Enter and F2 open nothing, name no layer and say why', async ({ page }) => {
      await openApp(page, QUERY)
      const ids = [(await named(page, 'Client')).id, (await named(page, 'Route')).id]

      await select(page, ids)
      await page.keyboard.press('Enter')
      await expect.poll(() => dialog(page)).toBe(OPTIONS)
      await expect(page.getByRole('dialog')).toContainText('2 shapes: options')
      await atRest(page)

      for (const chord of RENAMES) {
        await select(page, ids)
        await page.keyboard.press(chord)
        await expect.poll(() => said(page), chord).toContain(NEEDS_ONE)
        expect([await editing(page), await dialog(page), await layerNamed(page)], chord).toEqual([null, null, null])
      }

      // A double click on one of two selected shapes: the first press leaves that one selected, and the options are its own.
      const at = await shapeOnPage(page, ids[0])
      await select(page, ids)
      await page.mouse.dblclick(at.x, at.y)
      await expect.poll(() => dialog(page)).toBe(OPTIONS)
      expect((await ui<Selection>(page, 'selection')).nodeIds).toEqual([ids[0]])
      await expect(page.getByRole('dialog')).toContainText('Client: options')
    })

    test('a shape in the hand: Enter drops it with its name open, and so do F2 and Shift+Enter; no layer’s name opens and nothing is said; Enter once more on the new shape opens its options', async ({ page }) => {
      await openApp(page, QUERY)
      for (const chord of ['Enter', ...RENAMES]) {
        await select(page, [])
        const before = (await shapes(page)).map((shape) => shape.id)
        await page.keyboard.press('r')
        await expect.poll(() => ui<string>(page, 'tool')).toBe('place')
        await page.keyboard.press(chord)
        await expect.poll(async () => (await shapes(page)).length, chord).toBe(before.length + 1)
        const dropped = (await shapes(page)).find((shape) => !before.includes(shape.id))!
        await expect.poll(() => editing(page), chord).toEqual({ type: 'node', id: dropped.id })
        expect([await layerNamed(page), await said(page)], chord).toEqual([null, []])
        await page.keyboard.type('Check')
        await page.keyboard.press('Enter')
        await expect.poll(() => labelOf(page, dropped.id), chord).toBe('Check')
        expect(await dialog(page), chord).toBeNull()
      }
      await page.keyboard.press('Enter')
      await expect.poll(() => dialog(page)).toBe(OPTIONS)
      await page.keyboard.press('Escape')
      await expect.poll(() => dialog(page)).toBeNull()
      await expect(page.locator('body')).toBeFocused()
    })

    test('a double click opens the words of a text in place and a sticky note in its dialog, with no field in place; on both Enter opens their options and Shift+Enter the words in place', async ({ page }) => {
      await openApp(page, QUERY)
      const layer = await ui<string>(page, 'activeLayerId')
      for (const kind of ['text', 'note'] as const) {
        const id = await page.evaluate(([layerId, kind]) => window.__app.useDoc.getState().addNode({ layerId, kind, x: 40, z: kind === 'text' ? 170 : -170, label: kind }) as string, [layer, kind])
        // A shape that is added may move the view (it is framed a moment later): its place is read once the view rests,
        // else the double click lands on empty ground, which in Basic makes a new shape (seen once against a build).
        await viewAtRest(page)
        const at = await shapeOnPage(page, id)
        await select(page, [])
        await page.mouse.dblclick(at.x, at.y)
        // A sticky note is a document: its double click opens it as Markdown in a dialog. A text is typed where it stands.
        const opens = kind === 'note' ? { editing: null, dialog: NOTE_DOC } : { editing: { type: 'node', id }, dialog: null }
        await expect.poll(async () => ({ editing: await editing(page), dialog: await dialog(page) }), kind).toEqual(opens)
        await atRest(page)

        await select(page, [id])
        await page.keyboard.press('Enter')
        await expect.poll(() => dialog(page), kind).toBe(OPTIONS)
        await atRest(page)

        await select(page, [id])
        await page.keyboard.press('Shift+Enter')
        await expect.poll(() => editing(page), kind).toEqual({ type: 'node', id })
        await atRest(page)
      }
    })

    test('inside an open name Enter keeps it and opens no options; Shift+Enter is a new line; a held Shift+Enter opens the name once and the kept name has no empty line at its end', async ({ page }) => {
      await openApp(page, QUERY)
      const client = await named(page, 'Client')

      await select(page, [client.id])
      await page.keyboard.press('Shift+Enter')
      await expect.poll(() => editing(page)).toEqual({ type: 'node', id: client.id })
      await page.keyboard.press('ControlOrMeta+a')
      await page.keyboard.type('Two')
      await page.keyboard.press('Shift+Enter')
      await page.keyboard.type('lines')
      await page.keyboard.press('Enter')
      await expect.poll(() => labelOf(page, client.id)).toBe('Two\nlines')
      expect([await editing(page), await dialog(page)]).toEqual([null, null])

      // Held: the first press opens the name, the repeats are new lines in it, and none of them is kept at its end.
      await select(page, [client.id])
      await page.keyboard.down('Shift')
      for (let press = 0; press < 4; press++) await page.keyboard.down('Enter')
      await page.keyboard.up('Enter')
      await page.keyboard.up('Shift')
      await expect.poll(() => editing(page)).toEqual({ type: 'node', id: client.id })
      await page.keyboard.press('Enter')
      await expect.poll(() => editing(page)).toBeNull()
      expect(await labelOf(page, client.id)).toBe('Two\nlines')
      expect(await dialog(page)).toBeNull()
    })

    test('while presenting Enter is the next step: a double click, Shift+Enter and F2 open nothing, and no dialog stands before a room', async ({ page }) => {
      await openApp(page, QUERY)
      const client = await named(page, 'Client')
      const at = await shapeOnPage(page, client.id)
      await page.keyboard.press('Shift+5')
      await expect.poll(() => ui<boolean>(page, 'presenting')).toBe(true)
      await page.mouse.dblclick(at.x, at.y)
      for (const chord of ['Enter', ...RENAMES]) await page.keyboard.press(chord)
      expect([await editing(page), await dialog(page), await layerNamed(page)]).toEqual([null, null, null])
      expect(await said(page)).not.toContain(NEEDS_ONE)
      expect(await ui<boolean>(page, 'presenting')).toBe(true)
    })

    test('just after a button was pressed with the pointer, in the right bar, Shift+Enter still renames the shape: the press left the keyboard on the stage', async ({ page }) => {
      await openApp(page, QUERY)
      const client = await named(page, 'Client')
      await select(page, [client.id])
      const heading = page.getByTestId('inspector').getByRole('button', { name: /^Explanation/ }).first()
      await expect(heading).toBeVisible()
      const box = (await heading.boundingBox())!
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
      expect((await ui<Selection>(page, 'selection')).nodeIds).toEqual([client.id])
      // The kit hands the keyboard back by a timer of 0 ms after the press (src/ui/kit/focus.ts): a person's next
      // key comes after it, a script's may come before, and would find the button still in hand.
      await page.waitForFunction(() => document.activeElement === document.body)
      await page.keyboard.press('Shift+Enter')
      await expect.poll(() => editing(page)).toEqual({ type: 'node', id: client.id })
    })

    test('a file shape gives its file back on a double click and has its options on Enter, with the tab "File"; a dropped picture is a shape like any other: its double click opens its options', async ({ page }) => {
      await openApp(page, QUERY)
      const pdf = await dropFile(page, { name: 'small.pdf', type: 'application/pdf', text: '%PDF-1.4 a page' }, { x: 420, y: 230 })
      await atRest(page)
      const onPdf = await shapeOnPage(page, pdf.id)
      await select(page, [])
      const [download] = await Promise.all([page.waitForEvent('download'), page.mouse.dblclick(onPdf.x, onPdf.y)])
      expect(download.suggestedFilename()).toBe('small.pdf')
      expect(await dialog(page)).toBeNull()
      expect(await editing(page)).toBeNull()
      // Basic's status line says what the double click does here; Build's own sentence names Enter alone.
      if (app === 'basic') await expect(page.locator('.chrome-status__hint')).toContainText(/Double-click to get its file back, press Enter for its options, \S+ to rename it\./)

      await page.keyboard.press('Enter')
      await expect.poll(() => dialog(page)).toBe(OPTIONS)
      await expect(page.getByRole('dialog').getByRole('tab', { name: 'File', exact: true })).toHaveCount(1)
      await atRest(page)
      await select(page, [pdf.id])
      await page.keyboard.press('Shift+Enter')
      await expect.poll(() => editing(page)).toEqual({ type: 'node', id: pdf.id })
      await atRest(page)

      const picture = await dropFile(page, { name: 'photo.png', type: 'image/png', png: 96 }, { x: 860, y: 230 })
      await atRest(page)
      const onPicture = await shapeOnPage(page, picture.id)
      await select(page, [])
      await page.mouse.dblclick(onPicture.x, onPicture.y)
      await expect.poll(() => dialog(page)).toBe(OPTIONS)
      expect(await ui<Selection>(page, 'selection')).toMatchObject({ nodeIds: [picture.id] })
      await atRest(page)
    })

    test('the words: "Rename" teaches Shift+Enter and never a function key; the sheet of keys says what Enter and a double click do', async ({ page }) => {
      await openApp(page, QUERY)
      expect(await keysOf(page, 'edit.text')).toEqual(['Shift+Enter', 'F2'])
      expect(await keysOf(page, 'layer.rename')).toEqual(['Shift+Enter', 'F2'])
      expect(await keysOf(page, 'edit.options')).toEqual(['Enter'])
      // What the stage says of its keys to a screen reader.
      await expect(page.locator('#app-stage-keys')).toContainText(/Enter for a shape's options, \S+ to rename it/)
      // The empty diagram's first hint means the drop, and prints its key: Enter.
      expect(await keysOf(page, 'edit.drop')).toEqual(['Enter', 'Shift+Enter', 'F2'])

      await select(page, [(await named(page, 'Client')).id])
      const hint = page.locator('.chrome-status__hint')
      await expect(hint).not.toContainText(/edit its text|F2/)
      if (app === 'basic') await expect(hint).toContainText(/Double-click or press Enter for its options, \S+ to rename it\./)
      else await expect(hint).toContainText('Enter opens its options.')
      // A connector: the line says a shape's two ways, in each interface's own words, and the whole sentence is in sight.
      const [line] = await page.evaluate(() => Object.keys(window.__app.useDoc.getState().doc.edges))
      await select(page, [], [line])
      if (app === 'basic') await expect(hint).toContainText(/Double-click or press Enter for its options\. \S+ labels it\./)
      else await expect(hint).toContainText(/^Enter opens its options\. .* \S+ labels it\.$/)
      expect(await hint.evaluate((line) => line.scrollWidth <= line.clientWidth)).toBe(true)
      await expect(hint).not.toContainText(/(^|\s)Enter labels|F2/)

      await select(page, [])
      await page.keyboard.press('Shift+Slash')
      await expect.poll(() => dialog(page)).toBe('shortcuts')
      const sheet = page.getByRole('dialog')
      await expect(sheet.getByText('Click or press Enter with a shape armed')).toHaveCount(1)
      await expect(sheet.getByText('Double-click a shape or connector', { exact: true })).toHaveCount(1)
      await expect(sheet.getByText('Opens its options.')).toHaveCount(1)
      await expect(sheet.getByText('Edits its text.')).toHaveCount(0)
    })
  })
}
