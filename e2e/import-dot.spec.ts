import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp, viewAtRest } from './helpers.ts'

test.use({ viewport: { width: 1280, height: 720 } })

/*
 * A DOT file of Graphviz opens as a new diagram: let go on the drawing, or chosen in File, Open diagram. The
 * files are made here, a few lines each, and handed to the element under a point of the stage, as a drag hands
 * them.
 */

/** Where a person reads a message: a pop-up in the classic UI, the right of the line at the top in the simple UI. */
const SAID = { full: '.chrome-toast', lean: '[data-testid="lean-place"] [data-testid="lean-said"] .lean-said__words' }

const TAB = '.doc-tabs [role="tab"]'

/** Three nodes, one of them in a cluster and one a record, and two edges. */
const PLAN = 'digraph {\n  intake [label="Intake"];\n  subgraph cluster_work { label="Work"; build [shape=box, label="Build"]; }\n  ship [shape=record, label="{Ship|by sea}"];\n  intake -> build -> ship;\n}\n'
const PLAN_LABELS = ['Build', 'Intake', 'Ship\nby sea', 'Work']
/** One node more than a diagram that the app lays out may hold. */
const MOST = 1_000
const TOO_MANY = `digraph {\n${Array.from({ length: MOST + 1 }, (_, at) => `  n${at};`).join('\n')}\n}\n`

const opened = (file: string): string => `Opened “${file}” as a new diagram, laid out by Superglass in its own colours. Left out: 1 record or table, now a box with its words. The DOT file stays as it is.`

/** Lets a file go on the stage, with Alt held where asked. */
async function letGo(page: Page, name: string, text: string, alt = false): Promise<void> {
  await page.evaluate(
    ([fileName, fileText, altKey]) => {
      const carried = new DataTransfer()
      carried.items.add(new File([fileText], fileName, { type: '' }))
      const under = document.elementFromPoint(600, 380)!
      const event = (type: string) => new DragEvent(type, { bubbles: true, cancelable: true, clientX: 600, clientY: 380, dataTransfer: carried, altKey })
      under.dispatchEvent(event('dragenter'))
      under.dispatchEvent(event('dragover'))
      under.dispatchEvent(event('drop'))
    },
    [name, text, alt] as const,
  )
}

/** File, Open diagram by its keys, answered with a file of that name. */
async function openByKeys(page: Page, file: string, text: string): Promise<void> {
  const chooser = page.waitForEvent('filechooser')
  // A scripted browser closes a dialog by itself until the page has had the word to hand it over: the page answers the view's rest after it.
  await viewAtRest(page)
  await page.keyboard.press('ControlOrMeta+o')
  await (await chooser).setFiles({ name: file, mimeType: '', buffer: Buffer.from(text) })
}

/** The tabs as a person reads them: each by its name, the one in front marked. */
const tabs = (page: Page) => page.locator(TAB).evaluateAll((all) => all.map((tab) => `${tab.querySelector('.doc-tabs__label')?.textContent}${tab.getAttribute('aria-selected') === 'true' ? '*' : ''}`))

/** What the drawing in front holds, as the page tells it: its labels in the order of the letters, its connectors and the files that it keeps. */
const onStage = (page: Page) =>
  page.evaluate(() => {
    const { doc, dirty } = window.__app.useDoc.getState()
    const labels = Object.values(doc.nodes as Record<string, { label: string }>).map((node) => node.label)
    const kept = Object.values((doc.files ?? {}) as Record<string, { name: string }>).map((entry) => entry.name)
    return { name: doc.name as string, labels: labels.sort(), connectors: Object.keys(doc.edges).length, kept, unsaved: dirty as boolean }
  })

/** The message of these words, where a person reads it. */
const said = (page: Page, shell: keyof typeof SAID, words: string) => page.locator(SAID[shell]).filter({ hasText: words }).first()

for (const [ui, shell] of [
  ['the classic UI', 'full'],
  ['the simple UI', 'lean'],
] as const) {
  test(`in ${ui} a DOT file that is let go on the drawing opens as a new diagram in its own tab, with Alt held it is kept as a file, and File, Open diagram opens it too`, async ({ page }) => {
    const errors = await openApp(page, `sample=tiny&mode=2d&shell=${shell}`)
    await viewAtRest(page)
    const first = await onStage(page)

    await letGo(page, 'plan.gv', PLAN)
    await expect(said(page, shell, 'plan.gv')).toContainText(opened('plan.gv'), { timeout: 60_000 })
    const plan = { name: 'plan', labels: PLAN_LABELS, connectors: 2, kept: [], unsaved: true }
    await expect.poll(() => onStage(page), { timeout: 60_000 }).toEqual(plan)
    expect(await tabs(page)).toEqual([first.name, 'plan*'])
    // Nothing was asked on the way: no dialog stands.
    await expect(page.locator('[role="dialog"], [role="alertdialog"]')).toHaveCount(0)

    // With Alt held the file is kept in the drawing in front as a file, and no tab is added.
    await letGo(page, 'kept.gv', PLAN, true)
    await expect.poll(async () => (await onStage(page)).kept, { timeout: 60_000 }).toEqual(['kept.gv'])
    expect((await onStage(page)).connectors).toBe(2)
    expect(await tabs(page)).toEqual([first.name, 'plan*'])

    // File, Open diagram opens the same text under another name, in a tab of its own.
    await openByKeys(page, 'second.dot', PLAN)
    await expect.poll(() => onStage(page), { timeout: 60_000 }).toEqual({ ...plan, name: 'second' })
    expect((await tabs(page)).toSorted()).toEqual([first.name, 'plan', 'second*'].toSorted())

    // The command that opens a diagram is found by typing the name of the tool.
    const title = await page.evaluate(() => (window.__app.allCommands() as Array<{ id: string; title: string }>).find((one) => one.id === 'file.open')!.title)
    await viewAtRest(page)
    await page.keyboard.press('ControlOrMeta+k')
    await page.keyboard.type('graphviz')
    await expect(page.locator('.palette__rows [role="option"][data-command="file.open"]')).toContainText(title, { timeout: 60_000 })
    await page.keyboard.press('Escape')
    expect(errors).toEqual([])
  })
}

test('a DOT file with one node more than is opened is kept as a file where it is let go, with the sentence that counts its nodes, and no tab is added', async ({ page }) => {
  const errors = await openApp(page, 'sample=tiny&mode=2d&shell=full')
  await viewAtRest(page)
  const first = await onStage(page)

  await letGo(page, 'big.gv', TOO_MANY)
  await expect(said(page, 'full', 'big.gv')).toContainText('It holds 1,001 shapes and zones together, and 1,000 is the most that is opened, so it was kept as a file.', { timeout: 60_000 })
  await expect.poll(async () => (await onStage(page)).kept, { timeout: 60_000 }).toEqual(['big.gv'])
  expect((await onStage(page)).name).toBe(first.name)
  expect(await tabs(page)).toHaveLength(1)
  expect(errors).toEqual([])
})
