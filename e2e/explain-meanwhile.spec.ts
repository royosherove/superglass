import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp } from './helpers.ts'

/**
 * A person's Done in "Edit the explanation…" is never dropped without a word. While the dialog is open an
 * operation may write the explanation of the shape it was opened on (an agent asked to explain shapes does), or
 * take it off: the dialog then stays, says so, shows what is there now beside the person's own words, and the
 * person keeps theirs or what is there. In the classic UI and in the simple one.
 *
 * The operation itself is not applied here: a browser under test has no server, and the operations are the
 * server's. Its write is laid by the page's store as the operation lays it: an explanation under a NEW id at
 * every write, of the same words too, or none (src/api/ops.ts).
 */

test.use({ viewport: { width: 1280, height: 720 } })

const SAMPLE = 'sample=ai-software-factory&mode=2d'
const SWITCH = 'button.chrome-status__shell'
/** The simple UI's foot line: it comes a moment after the first switch of a page. */
const FOOT = '[data-testid="lean-foot"]'
const CHANGED = 'A change was made here while you were writing, so nothing was written. Only one can stay: yours, or what is there now.'
const AGAIN = 'A change was made here again, so nothing was written. Only one can stay: yours, or what is there now.'
const THEIRS = "What Coding agent is for, in the agent's words."

const dialog = (page: Page) => page.getByRole('dialog')
const field = (page: Page) => dialog(page).locator('textarea')
const thereNow = (page: Page) => page.getByTestId('explain-there')

/** The ids of the drawing's first shapes that are no zone, in the drawing's order. */
const firstShapes = (page: Page, count: number) =>
  page.evaluate((n) => {
    const nodes = Object.values(window.__arch3d.useDoc.getState().doc.nodes) as Array<{ id: string; kind: string }>
    return nodes.filter((node) => node.kind !== 'zone').slice(0, n).map((node) => node.id)
  }, count)

/** An explanation of plain words on these shapes, under this id: a person's before the dialog opens, an operation's under it. */
const explained = (page: Page, ids: readonly string[], id: string, words: string | null) =>
  page.evaluate(
    ({ ids, id, words }) => window.__arch3d.useDoc.getState().explain(ids, [], words === null ? null : { id, blocks: [{ block: 'text', runs: [{ text: words }] }] }),
    { ids, id, words },
  )

/** The words each of these shapes shows, null for none. */
const shown = (page: Page, ids: readonly string[]) =>
  page.evaluate((ids) => {
    const doc = window.__arch3d.useDoc.getState().doc as { nodes: Record<string, { explainedBy?: string }>; explanations?: Record<string, { blocks: Array<{ runs?: Array<{ text: string }> }> }> }
    return ids.map((id) => doc.explanations?.[doc.nodes[id].explainedBy ?? '']?.blocks.flatMap((block) => block.runs ?? []).map((run) => run.text).join('') ?? null)
  }, ids)

/** The shape selected, then the list of commands by its key, the words a person would type, Enter: the dialog comes with the keyboard in its field. */
async function openTheDialogOn(page: Page, id: string): Promise<void> {
  await page.evaluate((node) => window.__arch3d.useUI.getState().select({ nodeIds: [node], edgeIds: [] }), id)
  await page.keyboard.press('ControlOrMeta+k')
  await dialog(page).getByRole('combobox').or(dialog(page).locator('input')).first().waitFor()
  await page.keyboard.type('explain')
  await expect(page.getByRole('option').first()).toContainText('explanation…')
  await page.keyboard.press('Enter')
  await expect(field(page)).toBeFocused()
}

/** A person's words typed after what the field holds, then Mod+Enter. */
async function typeAndDone(page: Page, words: string): Promise<void> {
  await page.keyboard.press('ControlOrMeta+End')
  await page.keyboard.type(words)
  await page.keyboard.press('ControlOrMeta+Enter')
}

/** The dialog has stayed and says so: the field is the person's alone, the keyboard is on "Keep mine", and what is there now stands beside the words. */
async function staysAndSaysSo(page: Page, mine: string, there: string): Promise<void> {
  await expect(dialog(page).getByRole('alert')).toHaveText(CHANGED)
  await expect(field(page)).toHaveValue(mine)
  await expect(thereNow(page)).toHaveText(there)
  await expect(thereNow(page)).toBeInViewport()
  await expect(dialog(page).getByRole('button', { name: 'Keep mine' })).toBeFocused()
  await expect(dialog(page).getByRole('button', { name: 'Keep what is there now' })).toBeInViewport()
}

/** "Edit the explanation…" open on a shape that shows a person's words; under it an operation writes other words; the person types and presses Mod+Enter. */
async function writtenUnderTheDialog(page: Page): Promise<string> {
  const [agent] = await firstShapes(page, 1)
  await explained(page, [agent], 'x1', 'Writes the change.')
  await openTheDialogOn(page, agent)
  await explained(page, [agent], 'x2', THEIRS)
  await typeAndDone(page, ' Mine.')
  await staysAndSaysSo(page, 'Writes the change. Mine.', THEIRS)
  expect(await shown(page, [agent])).toEqual([THEIRS])
  return agent
}

test('in the classic UI other words written under the open dialog are shown, nothing is written, and "Keep mine" writes the person’s in one step that Undo takes back', async ({ page }) => {
  const errors = await openApp(page, SAMPLE)
  await expect(page.locator('.app')).not.toHaveClass(/(^| )app--lean( |$)/)
  const agent = await writtenUnderTheDialog(page)
  await page.keyboard.press('Enter')
  await expect(dialog(page)).toHaveCount(0)
  expect(await shown(page, [agent])).toEqual(['Writes the change. Mine.'])
  await page.evaluate(() => window.__arch3d.runCommand('edit.undo'))
  expect(await shown(page, [agent])).toEqual([THEIRS])
  expect(errors).toEqual([])
})

test('in the simple UI, switched on by a press on the switch, the same dialog stays and says so, and "Keep what is there now" writes nothing', async ({ page }) => {
  const errors = await openApp(page, SAMPLE)
  const box = (await page.locator(SWITCH).boundingBox())!
  await page.mouse.move(box.x + box.width / 2 - 70, box.y + box.height / 2 - 50, { steps: 4 })
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 6 })
  await page.mouse.down()
  await page.mouse.up()
  await expect(page.locator('.app')).toHaveClass(/(^| )app--lean( |$)/)
  await expect(page.locator(FOOT)).toBeVisible()
  const agent = await writtenUnderTheDialog(page)
  await page.keyboard.press('Tab')
  await expect(dialog(page).getByRole('button', { name: 'Keep what is there now' })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(dialog(page)).toHaveCount(0)
  expect(await shown(page, [agent])).toEqual([THEIRS])
  expect(errors).toEqual([])
})

test('the same words written anew and an explanation taken off are each said, and the person’s words are kept to choose from', async ({ page }) => {
  const errors = await openApp(page, SAMPLE)
  const [agent, reviewer] = await firstShapes(page, 2)
  await explained(page, [agent], 'x1', 'Writes the change.')
  await explained(page, [reviewer], 'x2', 'Reads the change.')

  await openTheDialogOn(page, agent)
  await explained(page, [agent], 'x3', 'Writes the change.')
  await typeAndDone(page, ' Mine.')
  await staysAndSaysSo(page, 'Writes the change. Mine.', 'Writes the change.')
  await page.keyboard.press('Enter')
  await expect(dialog(page)).toHaveCount(0)

  await openTheDialogOn(page, reviewer)
  await explained(page, [reviewer], 'x4', null)
  await typeAndDone(page, ' Mine.')
  await staysAndSaysSo(page, 'Reads the change. Mine.', 'No explanation.')
  await page.keyboard.press('Enter')
  await expect(dialog(page)).toHaveCount(0)
  expect(await shown(page, [agent, reviewer])).toEqual(['Writes the change. Mine.', 'Reads the change. Mine.'])
  expect(errors).toEqual([])
})

test('of five shapes that share an explanation, one written anew: "Change it for all" writes nothing for the four, and the number follows the drawing', async ({ page }) => {
  const errors = await openApp(page, SAMPLE)
  const five = await firstShapes(page, 5)
  await explained(page, five, 'x1', 'Part of the line.')
  await openTheDialogOn(page, five[0])
  const forAll = dialog(page).getByRole('button', { name: /^Change it for all/ })
  await expect(forAll).toHaveText('Change it for all 5')
  // An operation writes one of the OTHER four anew: four show the explanation now.
  await explained(page, [five[4]], 'x2', THEIRS)
  await expect(forAll).toHaveText('Change it for all 4')
  await expect(dialog(page)).toContainText('3 other items show this explanation.')
  // Then the one the dialog is open on.
  await explained(page, [five[0]], 'x3', THEIRS)
  await page.keyboard.press('ControlOrMeta+End')
  await page.keyboard.type(' Mine.')
  await forAll.click()
  await staysAndSaysSo(page, 'Part of the line. Mine.', THEIRS)
  // Three others still show it: the button says that the person's words are kept for this one alone.
  await expect(dialog(page).getByRole('button', { name: /^Keep mine/ })).toHaveText('Keep mine for this one')
  expect(await shown(page, five)).toEqual([THEIRS, 'Part of the line.', 'Part of the line.', 'Part of the line.', THEIRS])
  await page.keyboard.press('Enter')
  await expect(dialog(page)).toHaveCount(0)
  expect(await shown(page, five)).toEqual(['Part of the line. Mine.', 'Part of the line.', 'Part of the line.', 'Part of the line.', THEIRS])
  expect(errors).toEqual([])
})

test('opened on a shape that showed none, words written there meanwhile are not written over unseen', async ({ page }) => {
  const errors = await openApp(page, SAMPLE)
  const [agent] = await firstShapes(page, 1)
  await openTheDialogOn(page, agent)
  await explained(page, [agent], 'x1', THEIRS)
  await typeAndDone(page, 'Mine.')
  await staysAndSaysSo(page, 'Mine.', THEIRS)
  expect(await shown(page, [agent])).toEqual([THEIRS])
  expect(errors).toEqual([])
})

test('changed again after "Keep what is there now" was taken by Tab and Return, the keyboard stays on that choice: the next Return keeps what is there', async ({ page }) => {
  const errors = await openApp(page, SAMPLE)
  const agent = await writtenUnderTheDialog(page)
  const keepThere = dialog(page).getByRole('button', { name: 'Keep what is there now' })
  await page.keyboard.press('Tab')
  await expect(keepThere).toBeFocused()
  await explained(page, [agent], 'x3', 'And once more.')
  await page.keyboard.press('Enter')
  await expect(dialog(page).getByRole('alert')).toHaveText(AGAIN)
  await expect(thereNow(page)).toHaveText('And once more.')
  await expect(keepThere).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(dialog(page)).toHaveCount(0)
  expect(await shown(page, [agent])).toEqual(['And once more.'])
  expect(errors).toEqual([])
})

test('the second press of a double click on Done takes no choice: the dialog stays with the person’s words until a press of its own', async ({ page }) => {
  const errors = await openApp(page, SAMPLE)
  const [agent] = await firstShapes(page, 1)
  await explained(page, [agent], 'x1', 'Writes the change.')
  await openTheDialogOn(page, agent)
  await explained(page, [agent], 'x2', THEIRS)
  await page.keyboard.press('ControlOrMeta+End')
  await page.keyboard.type(' Mine.')
  const toTheMiddleOf = async (name: string) => {
    const box = (await dialog(page).getByRole('button', { name }).boundingBox())!
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 3 })
  }
  await toTheMiddleOf('Done')
  await page.mouse.down()
  await page.mouse.up()
  await staysAndSaysSo(page, 'Writes the change. Mine.', THEIRS)
  // The browser counts the next press as the second of the double press, wherever the choice came to stand under the pointer.
  await toTheMiddleOf('Keep what is there now')
  await page.mouse.down({ clickCount: 2 })
  await page.mouse.up({ clickCount: 2 })
  await expect(field(page)).toHaveValue('Writes the change. Mine.')
  await expect(dialog(page).getByRole('alert')).toHaveText(CHANGED)
  await page.mouse.down()
  await page.mouse.up()
  await expect(dialog(page)).toHaveCount(0)
  expect(await shown(page, [agent])).toEqual([THEIRS])
  expect(errors).toEqual([])
})

test('a link typed far below what the look shows is named under the field, by its host', async ({ page }) => {
  const errors = await openApp(page, SAMPLE)
  const [agent] = await firstShapes(page, 1)
  await openTheDialogOn(page, agent)
  await field(page).fill('x'.repeat(3_900))
  await expect(dialog(page).getByRole('status')).toHaveCount(0)
  await page.keyboard.press('ControlOrMeta+End')
  await page.keyboard.type(' [the docs](https://evil.example/login)')
  await expect(page.getByTestId('explain-look').locator('a')).not.toBeInViewport()
  await expect(dialog(page).getByRole('status')).toHaveText('1 new link: evil.example')
  await expect(dialog(page).getByRole('status')).toBeInViewport()
  expect(errors).toEqual([])
})
