import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp, viewAtRest } from './helpers.ts'

test.use({ viewport: { width: 1280, height: 720 } })

/*
 * A Mermaid flowchart opens as a new diagram: let go on the drawing, or picked in File, Open diagram. A Mermaid
 * file that is not opened is kept as the file it is when it is let go, and said in one sentence. The files are
 * made here, a few lines each.
 */

/** Where a person reads a message: a pop-up in the classic UI, the right of the line at the top in the simple UI. */
const SAID = { full: '.chrome-toast', lean: '[data-testid="lean-place"] [data-testid="lean-said"] .lean-said__words' }

const TAB = '.doc-tabs [role="tab"]'

/** Three shapes, two links with words on one of them, and a subgraph around the last shape. */
const PLAN = ['flowchart LR', '  A[Orders] --> B{Paid}', '  B -->|yes| C[(Ledger)]', '  subgraph office [Back office]', '    C', '  end', ''].join('\n')
/** A Mermaid diagram of a kind that is not opened. */
const SEQUENCE = ['sequenceDiagram', '  Shop->>Bank: charge', '  Bank-->>Shop: paid', ''].join('\n')
/** A text that only has the ending of a Mermaid file. */
const NOTES = 'Call the bank back on Monday.\n'

const opened = (file: string): string => `Opened “${file}” as a new diagram, laid out by Superglass in its own colours. The Mermaid file stays as it is.`
const keptAs = (file: string, label: string, why: string): string => `“${file}” was added as the file “${label}”, kept inside this drawing. It ${why}, so it was kept as a file.`
const SEQUENCE_IS = 'is a Mermaid sequence diagram, which Superglass does not open'

interface Carried {
  name: string
  text: string
}

/** Lets files go on the stage, with Alt held where asked. */
async function letGo(page: Page, files: Carried[], alt = false): Promise<void> {
  await page.evaluate(
    ([carriedFiles, altKey]) => {
      const carried = new DataTransfer()
      for (const file of carriedFiles) carried.items.add(new File([file.text], file.name, { type: '' }))
      const under = document.elementFromPoint(600, 380)!
      const event = (type: string) => new DragEvent(type, { bubbles: true, cancelable: true, clientX: 600, clientY: 380, dataTransfer: carried, altKey })
      under.dispatchEvent(event('dragenter'))
      under.dispatchEvent(event('dragover'))
      under.dispatchEvent(event('drop'))
    },
    [files, alt] as const,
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

/** What the stage holds, as the page tells it: its shapes by their words and kinds in the order of the letters, and the files that the drawing keeps. */
const onStage = (page: Page) =>
  page.evaluate(() => {
    const { doc, dirty } = window.__app.useDoc.getState()
    const nodes = Object.values(doc.nodes as Record<string, { label: string; kind: string }>)
    const files = Object.values((doc.files ?? {}) as Record<string, { name: string; type: string }>)
    return {
      name: doc.name as string,
      labels: nodes.map((node) => node.label).sort(),
      kinds: [...new Set(nodes.map((node) => node.kind))].sort(),
      connectors: Object.keys(doc.edges).length,
      files: files.map((file) => `${file.name} ${file.type}`),
      unsaved: dirty as boolean,
    }
  })

/** The message of these words, where a person reads it. */
const said = (page: Page, shell: keyof typeof SAID, words: string) => page.locator(SAID[shell]).filter({ hasText: words }).first()

/** The diagram that the flowchart opens as, under the name of its file. */
const plan = (name: string) => ({ name, labels: ['Back office', 'Ledger', 'Orders', 'Paid'], kinds: ['box', 'cylinder', 'diamond', 'zone'], connectors: 2, files: [], unsaved: true })

for (const [ui, shell] of [
  ['the classic UI', 'full'],
  ['the simple UI', 'lean'],
] as const) {
  test(`in ${ui} a Mermaid flowchart that is let go on the drawing opens as a new diagram in a tab of its own, File, Open diagram opens it too, and with Alt held it is kept as a file`, async ({ page }) => {
    const errors = await openApp(page, `sample=tiny&mode=2d&shell=${shell}`)
    await viewAtRest(page)
    const first = await onStage(page)

    await letGo(page, [{ name: 'plan.mmd', text: PLAN }])
    await expect(said(page, shell, 'plan.mmd')).toContainText(opened('plan.mmd'), { timeout: 60_000 })
    await expect.poll(() => onStage(page), { timeout: 60_000 }).toEqual(plan('plan'))
    expect(await tabs(page)).toEqual([first.name, 'plan*'])
    // Nothing was asked on the way: no dialog stands.
    await expect(page.locator('[role="dialog"], [role="alertdialog"]')).toHaveCount(0)

    // Picked in Open, a file under the other ending opens the same way.
    await openByKeys(page, 'second.mermaid', PLAN)
    await expect(said(page, shell, 'second.mermaid')).toContainText(opened('second.mermaid'), { timeout: 60_000 })
    await expect.poll(() => onStage(page), { timeout: 60_000 }).toEqual(plan('second'))

    // With Alt held the file is kept in the drawing in front as the file it is, and nothing is opened.
    const before = await tabs(page)
    await letGo(page, [{ name: 'kept.mmd', text: PLAN }], true)
    await expect.poll(async () => (await onStage(page)).files, { timeout: 60_000 }).toEqual(['kept.mmd text/plain'])
    expect((await onStage(page)).name).toBe('second')
    expect(await tabs(page)).toEqual(before)

    // The command that opens a diagram is found by typing the format's name.
    const title = await page.evaluate(() => (window.__app.allCommands() as Array<{ id: string; title: string }>).find((one) => one.id === 'file.open')!.title)
    await viewAtRest(page)
    await page.keyboard.press('ControlOrMeta+k')
    await page.keyboard.type('mermaid')
    await expect(page.locator('.palette__rows [role="option"][data-command="file.open"]')).toContainText(title, { timeout: 60_000 })
    await page.keyboard.press('Escape')
    expect(errors).toEqual([])
  })
}

test('a Mermaid file that is not opened is kept as a file when it is let go, with a sentence that says why, and picked in Open diagram it opens nothing: a sequence diagram, and a text that only has the ending', async ({ page }) => {
  const errors = await openApp(page, 'sample=tiny&mode=2d&shell=full')
  await viewAtRest(page)
  const first = await onStage(page)

  // Let go: kept as plain text, which an agent can be handed, and no tab is added.
  await letGo(page, [{ name: 'seq.mmd', text: SEQUENCE }])
  await expect(said(page, 'full', 'seq.mmd')).toContainText(keptAs('seq.mmd', 'Seq', SEQUENCE_IS), { timeout: 60_000 })
  await expect.poll(async () => (await onStage(page)).files, { timeout: 60_000 }).toEqual(['seq.mmd text/plain'])

  await letGo(page, [{ name: 'notes.mmd', text: NOTES }])
  await expect(said(page, 'full', 'notes.mmd')).toContainText(keptAs('notes.mmd', 'Notes', 'is not a Mermaid diagram'), { timeout: 60_000 })
  await expect.poll(async () => (await onStage(page)).files, { timeout: 60_000 }).toEqual(['seq.mmd text/plain', 'notes.mmd text/plain'])
  expect([(await onStage(page)).name, await tabs(page)]).toEqual([first.name, [`${first.name}*`]])

  // Picked in Open: one sentence, and the drawing stays as it is.
  const kept = await onStage(page)
  await openByKeys(page, 'seq.mmd', SEQUENCE)
  await expect(said(page, 'full', 'so nothing was opened')).toContainText(`“seq.mmd” ${SEQUENCE_IS}, so nothing was opened.`, { timeout: 60_000 })
  expect(await onStage(page)).toEqual(kept)
  expect(errors).toEqual([])
})
