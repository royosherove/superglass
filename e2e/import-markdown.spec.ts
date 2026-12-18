import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp, viewAtRest } from './helpers.ts'

test.use({ viewport: { width: 1280, height: 720 } })

/*
 * A Markdown file whose fenced block holds a diagram opens as a new diagram: let go on the drawing alone, or
 * picked in File, Open diagram. A Markdown file with no such block, and one that is let go among other files, is
 * the kept file that it always was. The files are made here, a few lines each.
 */

/** Where a person reads a message: a pop-up in the classic UI, the right of the line at the top in the simple UI. */
const SAID = { full: '.chrome-toast', lean: '[data-testid="lean-place"] [data-testid="lean-said"] .lean-said__words' }

const TAB = '.doc-tabs [role="tab"]'

/** A fence, made from the number of its mark. */
const FENCE = String.fromCharCode(96).repeat(3)
/** A fenced block of a Markdown file. */
const block = (tag: string, lines: readonly string[]): string => [`${FENCE}${tag}`, ...lines, FENCE, ''].join('\n')

/** Three shapes and two links, as a Mermaid flowchart. */
const FLOW = ['flowchart LR', '  A[Orders] --> B{Paid}', '  B -->|yes| C[(Ledger)]']
/** A Mermaid diagram of a kind that is not opened. */
const SEQUENCE = ['sequenceDiagram', '  Shop->>Bank: charge']
/** A page with one block that opens; one with three of which the second opens; one with none. */
const PLAN = ['# Shop', '', 'How an order is paid.', '', block('mermaid', FLOW), 'More words.', ''].join('\n')
const THREE = ['# Shop', '', block('mermaid', SEQUENCE), 'Then:', '', block('Mermaid', FLOW), block('mermaid', FLOW)].join('\n')
const NOTES = '# Notes\n\nCall the bank back on Monday.\n'
/** A picture of one dot. */
const DOT = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='

const opened = (file: string): string => `Opened “${file}” as a new diagram, laid out by Superglass in its own colours. The Markdown file stays as it is.`
const NO_BLOCK = 'holds no diagram in a fenced block that Superglass opens, so nothing was opened.'

interface Carried {
  name: string
  text?: string
  /** The bytes of a picture, in base64. */
  picture?: string
  /** The type that the browser gives the file; none where it gives none. */
  type?: string
}

/** Lets files go on the stage, with Alt held where asked. */
async function letGo(page: Page, files: Carried[], alt = false): Promise<void> {
  await page.evaluate(
    ([carriedFiles, altKey]) => {
      const carried = new DataTransfer()
      for (const file of carriedFiles) {
        const picture = file.picture === undefined ? undefined : Uint8Array.from(atob(file.picture), (letter) => letter.charCodeAt(0))
        carried.items.add(new File([picture ?? file.text ?? ''], file.name, { type: picture ? 'image/png' : (file.type ?? '') }))
      }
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
const plan = (name: string) => ({ name, labels: ['Ledger', 'Orders', 'Paid'], kinds: ['box', 'cylinder', 'diamond'], connectors: 2, files: [], unsaved: true })

for (const [ui, shell] of [
  ['the classic UI', 'full'],
  ['the simple UI', 'lean'],
] as const) {
  test(`in ${ui} a Markdown file with a Mermaid block that is let go alone on the drawing opens as a new diagram in a tab of its own, File, Open diagram says which block it opened, and with Alt held the file is kept`, async ({ page }) => {
    const errors = await openApp(page, `sample=tiny&mode=2d&shell=${shell}`)
    await viewAtRest(page)
    const first = await onStage(page)

    // A browser gives a Markdown file its type, or none: the file opens by its name.
    await letGo(page, [{ name: 'shop.md', text: PLAN, type: shell === 'full' ? 'text/markdown' : '' }])
    await expect(said(page, shell, 'shop.md')).toContainText(opened('shop.md'), { timeout: 60_000 })
    await expect.poll(() => onStage(page), { timeout: 60_000 }).toEqual(plan('shop'))
    expect(await tabs(page)).toEqual([first.name, 'shop*'])
    // Nothing was asked on the way: no dialog stands.
    await expect(page.locator('[role="dialog"], [role="alertdialog"]')).toHaveCount(0)

    // Picked in Open, a file under the other ending whose first block does not open: the second is the diagram, and the sentence says so.
    await openByKeys(page, 'second.markdown', THREE)
    await expect(said(page, shell, 'second.markdown')).toContainText(
      'Opened diagram 2 of 3 of “second.markdown” as a new diagram, laid out by Superglass in its own colours. The other 2 diagrams were not opened. The Markdown file stays as it is.',
      { timeout: 60_000 },
    )
    await expect.poll(() => onStage(page), { timeout: 60_000 }).toEqual(plan('second'))

    // With Alt held the file is kept in the drawing in front as the file it is, and nothing is opened.
    const before = await tabs(page)
    await letGo(page, [{ name: 'kept.md', text: PLAN }], true)
    await expect.poll(async () => (await onStage(page)).files, { timeout: 60_000 }).toEqual(['kept.md text/plain'])
    expect((await onStage(page)).name).toBe('second')
    expect(await tabs(page)).toEqual(before)

    expect(errors).toEqual([])
  })
}

test('a Markdown file with no diagram in a fenced block is kept as a file when it is let go, with no word about diagrams; with a block it is kept among other files of one drop; picked in Open diagram a file with no block opens nothing', async ({ page }) => {
  const errors = await openApp(page, 'sample=tiny&mode=2d&shell=full')
  await viewAtRest(page)
  const first = await onStage(page)

  // Let go alone with no block: the kept file of before, and no tab is added.
  await letGo(page, [{ name: 'notes.md', text: NOTES }])
  const kept = said(page, 'full', 'notes.md')
  await expect(kept).toContainText('“notes.md” was added as the file “Notes”, kept inside this drawing.', { timeout: 60_000 })
  await expect(kept).not.toContainText('diagram')
  await expect(kept).not.toContainText('so it was kept')
  await expect.poll(async () => (await onStage(page)).files, { timeout: 60_000 }).toEqual(['notes.md text/plain'])

  // With a block, among three pictures: four shapes are added and nothing is opened.
  await letGo(page, [{ name: 'shop.md', text: PLAN }, { name: 'a.png', picture: DOT }, { name: 'b.png', picture: DOT }, { name: 'c.png', picture: DOT }])
  await expect(said(page, 'full', '4 files')).toContainText('4 files were added as shapes', { timeout: 60_000 })
  await expect.poll(async () => (await onStage(page)).files.filter((file) => file.endsWith('text/plain')), { timeout: 60_000 }).toEqual(['notes.md text/plain', 'shop.md text/plain'])
  expect((await onStage(page)).labels).toHaveLength(first.labels.length + 5)
  expect([(await onStage(page)).name, await tabs(page)]).toEqual([first.name, [`${first.name}*`]])

  // Picked in Open: one sentence, and the drawing stays as it is.
  const stays = await onStage(page)
  await openByKeys(page, 'notes.md', NOTES)
  await expect(said(page, 'full', 'so nothing was opened')).toContainText(`“notes.md” ${NO_BLOCK}`, { timeout: 60_000 })
  expect(await onStage(page)).toEqual(stays)
  expect(errors).toEqual([])
})
