import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { createServer } from 'vite'
import { EIGHTY_ONE_RUNS, EXPLAINED_BY_OPERATION, ONE_KEY_FROM_A_MARK, TWO_SPACES } from '../src/api/explanationTestkit.ts'
import type { OneKey } from '../src/api/explanationTestkit.ts'
import { openApp, shapeOnPage, viewAtRest } from './helpers.ts'

/**
 * An explanation that an operation wrote shows on the shape's card. Before, an agent asked to add an
 * explanation to shapes changed something that a person could not then find. In the classic UI and in the simple
 * one, and the dialog a person opens on it makes no link of the address an agent wrote.
 *
 * The batch itself is not applied here: a browser under test has no server, and the operations are the server's.
 * The blocks are those `applyOps` keeps for the batch of src/api/explanationTestkit.ts (held by
 * src/api/explanationField.test.ts), laid on shapes of "AI software factory" as the operation lays them.
 *
 * But for the last case, which asks the door itself: the words of the two safety reads, which an operation once
 * left on a card for a person's next key to make a link of, go through `applyOps` in this test's own process,
 * and what a file keeps of them is laid and pressed.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const SAMPLE = 'sample=ai-software-factory&mode=2d'
const SWITCH = 'button.chrome-status__shell'
/** The simple UI's foot line: it comes a moment after the first switch of a page, and the stage takes its room then. */
const FOOT = '[data-testid="lean-foot"]'
/** What the card says of the explanation: its paragraph, then the two items of its list. */
const WORDS = 'Never merges alone: see the runbook (https://example.com/runbook).opens a pull requestwaits for a person'

const card = (page: Page) => page.locator('.whatis')

/** The id of the shape with this name. */
const shapeNamed = (page: Page, name: string) =>
  page.evaluate((label) => {
    const shapes = Object.values(window.__arch3d.useDoc.getState().doc.nodes) as Array<{ id: string; label: string }>
    const node = shapes.find((shape) => shape.label === label)
    if (!node) throw new Error(`No shape named ${label}`)
    return node.id
  }, name)

/** Lays the explanation on these shapes as `updateShape` with "shapes" does: one explanation, shown by all of them. */
async function explainedAsByAnOperation(page: Page, names: readonly string[]): Promise<string[]> {
  const ids = await Promise.all(names.map((name) => shapeNamed(page, name)))
  await page.evaluate(({ ids, blocks }) => window.__arch3d.useDoc.getState().explain(ids, [], { id: 'x1', blocks }), { ids, blocks: EXPLAINED_BY_OPERATION.blocks })
  return ids
}

/** The hand brings the pointer to rest on a shape. */
async function restOn(page: Page, id: string): Promise<void> {
  const at = await shapeOnPage(page, id)
  await page.mouse.move(at.x - 50, at.y - 30)
  await page.mouse.move(at.x, at.y, { steps: 6 })
}

/** The card at a rest on the shape: the words, strong where they were marked, and nothing in them that can be pressed. */
async function theCardShowsTheWords(page: Page, id: string): Promise<void> {
  await restOn(page, id)
  await expect(card(page).locator('.whatis__words')).toHaveText(WORDS)
  await expect(card(page).locator('.whatis__words strong')).toHaveText('a person')
  await expect(card(page).locator('.whatis__words').locator('a, button')).toHaveCount(0)
}

/** Every run of the drawing's explanations that carries a link. */
const links = (page: Page) =>
  page.evaluate(() => {
    const all = Object.values((window.__arch3d.useDoc.getState().doc.explanations ?? {}) as Record<string, { blocks: unknown[] }>)
    return JSON.stringify(all).match(/"link":/g)?.length ?? 0
  })
const wordsKept = (page: Page) =>
  page.evaluate(() => JSON.stringify(Object.values((window.__arch3d.useDoc.getState().doc.explanations ?? {}) as Record<string, { blocks: unknown[] }>).map((one) => one.blocks)))

/** The list of commands by its key, the words a person would type, Enter: the dialog comes with the keyboard in its field. */
async function openTheDialogByKeys(page: Page): Promise<void> {
  await page.keyboard.press('ControlOrMeta+k')
  await page.getByRole('dialog').getByRole('combobox').or(page.getByRole('dialog').locator('input')).first().waitFor()
  await page.keyboard.type('explain')
  await expect(page.getByRole('option').first()).toContainText('the explanation…')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('dialog').locator('textarea')).toBeFocused()
}

/** What this file reads of a drawing: which explanation a shape shows, and its blocks. */
interface Drawing {
  nodes: Record<string, { explainedBy?: string }>
  explanations?: Record<string, { blocks: unknown[] }>
}
/** The operations' door as this file asks it: the drawing these operations leave, as its file gives it back; or a refusal thrown. */
type Door = (doc: Drawing, ops: readonly unknown[]) => Drawing
/** What the door is made of (`applyOps` of src/api/ops.ts, the file's writer and reader of src/model/validate.ts). Their own types are not read here: this file is checked outside Vite. */
interface DoorParts {
  applyOps: (doc: Drawing, ops: readonly unknown[]) => { doc: Drawing }
  parseDocument: (file: string) => { doc: Drawing }
  serializeDocument: (doc: Drawing) => string
}

/**
 * The operations' door from the source, in this test's own process. Vite loads it, as it does for the server's
 * build: the door reads the shapes' catalogue, which only Vite's own loader reads. What it leaves is read back
 * from its file, as the server holds a drawing from the first moment and every tab does after a reload.
 */
async function byTheDoor<T>(ask: (door: Door) => T): Promise<T> {
  const vite = await createServer({ appType: 'custom', logLevel: 'silent', server: { middlewareMode: true, hmr: false, ws: false, watch: null }, optimizeDeps: { noDiscovery: true, include: [] } })
  try {
    const { applyOps } = (await vite.ssrLoadModule('/src/api/ops.ts')) as Pick<DoorParts, 'applyOps'>
    const { parseDocument, serializeDocument } = (await vite.ssrLoadModule('/src/model/validate.ts')) as Omit<DoorParts, 'applyOps'>
    return ask((doc, ops) => parseDocument(serializeDocument(applyOps(doc, ops).doc)).doc)
  } finally {
    await vite.close()
  }
}

/** A picture of one pixel, for "Add a picture". */
const PIXEL = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64')

/** In the open dialog: the caret where a person would click, then the one key; or the button "Add a picture". */
async function pressTheOneKey(page: Page, key: OneKey): Promise<void> {
  const field = page.getByRole('dialog').locator('textarea')
  if (key.press !== undefined) {
    const words = await field.inputValue()
    const caret = key.before === undefined ? words.length : words.indexOf(key.before)
    expect(caret, `the field holds ${JSON.stringify(key.before)}`).toBeGreaterThanOrEqual(0)
    await field.evaluate((element, at) => (element as HTMLTextAreaElement).setSelectionRange(at, at), caret)
    await (key.press.length === 1 ? page.keyboard.type(key.press) : page.keyboard.press(key.press))
  }
  if (key.addsAPicture) {
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: 'Add a picture' }).click()])
    await chooser.setFiles({ name: 'mine.png', mimeType: 'image/png', buffer: PIXEL })
    await expect(page.getByTestId('explain-look').locator('img').first()).toBeVisible()
  }
}

/** The pictures of the drawing's explanations that stand under these words. */
const picturesSaid = (page: Page, alt: string) =>
  page.evaluate((said) => {
    const all = Object.values((window.__arch3d.useDoc.getState().doc.explanations ?? {}) as Record<string, { blocks: Array<{ block: string; alt?: string }> }>)
    return all.flatMap((one) => one.blocks).filter((block) => block.block === 'picture' && block.alt === said).length
  }, alt)

test('in the classic UI the card of each shape the operation named shows its words, the address as words that cannot be pressed', async ({ page }) => {
  const errors = await openApp(page, SAMPLE)
  const [agent, reviewer] = await explainedAsByAnOperation(page, ['Coding agent', 'Review agent'])
  await expect(page.locator('.app')).not.toHaveClass(/(^| )app--lean( |$)/)
  await theCardShowsTheWords(page, agent)
  await theCardShowsTheWords(page, reviewer)
  expect(errors).toEqual([])
})

test('in the simple UI, switched on by a press on the switch, the same card shows the same words', async ({ page }) => {
  const errors = await openApp(page, SAMPLE)
  const [agent] = await explainedAsByAnOperation(page, ['Coding agent', 'Review agent'])
  const box = (await page.locator(SWITCH).boundingBox())!
  await page.mouse.move(box.x + box.width / 2 - 70, box.y + box.height / 2 - 50, { steps: 4 })
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 6 })
  await page.mouse.down()
  await page.mouse.up()
  await expect(page.locator('.app')).toHaveClass(/(^| )app--lean( |$)/)
  // Where the shape is on the page is asked once the simple UI's lines have come and the stage stands still.
  await expect(page.locator(FOOT)).toBeVisible()
  await viewAtRest(page)
  await theCardShowsTheWords(page, agent)
  expect(errors).toEqual([])
})

test('the dialog opened on it lays the words back as they were written and makes no link: at Done with nothing changed, and with a word typed after them', async ({ page }) => {
  const errors = await openApp(page, SAMPLE)
  const [agent] = await explainedAsByAnOperation(page, ['Coding agent'])
  await page.evaluate((id) => window.__arch3d.useUI.getState().select({ nodeIds: [id], edgeIds: [] }), agent)
  const before = await wordsKept(page)

  await openTheDialogByKeys(page)
  const field = page.getByRole('dialog').locator('textarea')
  await expect(field).toHaveValue('Never merges alone: see the runbook (https://example.com/runbook).\n\n- opens a pull request\n- waits for **a person**')
  // Read back as the marks say it: nothing warns that the explanation cannot be written as marks.
  await expect(page.getByRole('dialog').locator('.explain-dialog__mind')).toHaveCount(0)
  await expect(page.getByTestId('explain-look').locator('a')).toHaveCount(0)
  await page.keyboard.press('ControlOrMeta+Enter')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  expect(await wordsKept(page)).toBe(before)
  expect(await links(page)).toBe(0)

  await openTheDialogByKeys(page)
  await page.keyboard.press('ControlOrMeta+End')
  await page.keyboard.type(' Always.')
  await expect(page.getByTestId('explain-look')).toContainText('waits for a person Always.')
  await page.keyboard.press('ControlOrMeta+Enter')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  expect(await wordsKept(page)).toContain('(https://example.com/runbook).')
  expect(await wordsKept(page)).toContain(' Always.')
  expect(await links(page)).toBe(0)
  expect(errors).toEqual([])
})

test('read back from the browser\'s own copy of the drawing after a reload, the words make no link when a person changes a letter in the dialog', async ({ page }) => {
  const errors = await openApp(page, 'sample=tiny&mode=2d')
  // A drawing of the tab's own, which the browser keeps: a reload reads it back as a file is read.
  const gate = await page.evaluate(async (blocks) => {
    const { runCommand, useDoc } = window.__arch3d
    await runCommand('file.new')
    const { doc, addNode } = useDoc.getState()
    const id = addNode({ kind: 'roundedBox', layerId: doc.layers[0].id, label: 'Gate', x: 0, z: 0 })
    useDoc.getState().explain([id], [], { id: 'x1', blocks })
    return id
  }, EXPLAINED_BY_OPERATION.blocks)
  const before = await wordsKept(page)

  await page.reload()
  await page.waitForFunction(() => !!window.__arch3d?.bridge?.root)
  await expect.poll(() => wordsKept(page)).toBe(before)
  await page.evaluate((id) => window.__arch3d.useUI.getState().select({ nodeIds: [id], edgeIds: [] }), gate)
  await openTheDialogByKeys(page)
  await page.keyboard.press('ControlOrMeta+End')
  await page.keyboard.type('!')
  await page.keyboard.press('ControlOrMeta+Enter')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  expect(await wordsKept(page)).toContain('(https://example.com/runbook).')
  expect(await wordsKept(page)).toContain('{"text":"!"}')
  expect(await links(page)).toBe(0)
  expect(errors).toEqual([])
})

/** The first safety read's two arrangements: there the key was any letter, typed at the end. */
const A_LETTER: OneKey = { press: 'x' }
/** Words the door keeps that stand nearest to a mark, with the key that comes nearest to making one: so the keys are pressed in the app whatever the door refuses. */
const KEPT_AND_PRESSED: ReadonlyArray<{ name: string; written: string; key: OneKey }> = [
  { name: 'the form the door itself lays for a link', written: 'See the runbook (https://example.com/runbook).', key: { before: '(https', press: 'Backspace' } },
  { name: 'a bracket\'s end before a round bracket of plain words', written: 'Status [ok] (https is on).', key: { before: '(https', press: 'Backspace' } },
]

test('whatever the operations\' door keeps of the words the safety reads sent makes no link and no picture of the operation\'s in the dialog, by the one key that made one', async ({ page }) => {
  const errors = await openApp(page, SAMPLE)
  const agent = await shapeNamed(page, 'Coding agent')
  const drawing = (await page.evaluate(() => window.__arch3d.useDoc.getState().doc)) as Drawing
  const sent = [
    { name: 'the first read\'s first arrangement', written: EIGHTY_ONE_RUNS, key: A_LETTER },
    { name: 'the first read\'s second arrangement', written: TWO_SPACES, key: A_LETTER },
    ...ONE_KEY_FROM_A_MARK,
    ...KEPT_AND_PRESSED,
  ]
  // The door is asked in this process, of the page's own drawing: what it refuses reaches no drawing.
  const answered = await byTheDoor((door) =>
    sent.map(({ name, written, key }) => {
      try {
        const made = door(drawing, [{ op: 'updateShape', shape: agent, explanation: written }])
        return { name, key, kept: made.explanations?.[made.nodes[agent].explainedBy ?? '']?.blocks ?? [] }
      } catch (error) {
        return { name, key, refused: (error as Error).message }
      }
    }),
  )
  for (const { refused } of answered) if (refused !== undefined) expect(refused).toMatch(/"explanation" holds (words that would read as a link in the dialog|the mark of a picture)/)

  const kept = answered.flatMap(({ name, key, kept }) => (kept === undefined ? [] : [{ name, key, kept }]))
  // The forms the door keeps are pressed in any case: this case is of the app, not of the door alone.
  expect(kept.map(({ name }) => name)).toEqual(expect.arrayContaining(KEPT_AND_PRESSED.map(({ name }) => name)))
  await page.evaluate((id) => window.__arch3d.useUI.getState().select({ nodeIds: [id], edgeIds: [] }), agent)
  for (const { name, key, kept: blocks } of kept) {
    await page.evaluate(({ id, blocks }) => window.__arch3d.useDoc.getState().explain([id], [], { id: 'x1', blocks }), { id: agent, blocks })
    await openTheDialogByKeys(page)
    await pressTheOneKey(page, key)
    await page.keyboard.press('ControlOrMeta+Enter')
    await expect(page.getByRole('dialog')).toHaveCount(0)
    expect([name, await links(page), await picturesSaid(page, 'Approved')]).toEqual([name, 0, 0])
  }
  expect(errors).toEqual([])
})
