import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp, viewAtRest } from './helpers.ts'

test.use({ viewport: { width: 1280, height: 720 } })

/*
 * An Excalidraw drawing opens as a new diagram where it is let go on the drawing and where File, Open diagram
 * picks it; a library of shapes is no drawing and is said so. The files are made here, a few lines each, and a
 * file that is let go is handed to the element under a point of the stage, as a drag hands it.
 */

/** Where a person reads a message: a pop-up in the classic UI, the right of the line at the top in the simple UI. */
const SAID = { full: '.chrome-toast', lean: '[data-testid="lean-place"] [data-testid="lean-said"] .lean-said__words' }

const TAB = '.doc-tabs [role="tab"]'

type Element = Record<string, unknown>

const element = (id: string, type: string, x: number, y: number, width: number, height: number, more: Element = {}): Element => ({ id, type, x, y, width, height, angle: 0, isDeleted: false, groupIds: [], link: null, ...more })
const box = (id: string, x: number, y: number): Element => element(id, 'rectangle', x, y, 160, 80, { roundness: null })
const label = (id: string, words: string, of: string): Element => element(id, 'text', 0, 0, 100, 25, { text: words, originalText: words, containerId: of })
const tie = (id: string | null): Element | null => (id === null ? null : { elementId: id, focus: 0, gap: 1 })
const arrow = (id: string, from: string | null, to: string | null, more: Element = {}): Element =>
  element(id, 'arrow', 0, 0, 0, 0, { points: [[0, 0], [0, 0]], startBinding: tie(from), endBinding: tie(to), startArrowhead: null, endArrowhead: 'arrow', strokeStyle: 'solid', roundness: null, ...more })
const drawing = (...elements: Element[]): string => JSON.stringify({ type: 'excalidraw', version: 2, source: 'https://drawings.example', elements, appState: {}, files: {} })

/** Three labelled boxes, two arrows between them, an arrow whose end lies at no shape, and a line. */
const PLAN = drawing(
  box('a', 100, 100),
  label('ta', 'Orders', 'a'),
  box('b', 400, 100),
  label('tb', 'Billing', 'b'),
  box('c', 800, 300),
  label('tc', 'Ledger', 'c'),
  arrow('ab', 'a', 'b'),
  arrow('bc', 'b', 'c'),
  arrow('loose', 'a', null, { x: 5000, y: 5000, points: [[0, 0], [40, 0]] }),
  element('line', 'line', 0, 600, 100, 0),
)
/** A library of shapes: a file of the same maker that holds no drawing. */
const LIBRARY = JSON.stringify({ type: 'excalidrawlib', version: 2, source: 'https://drawings.example', libraryItems: [] })

const opened = (file: string): string =>
  `Opened “${file}” as a new diagram, in Superglass's own colours. Left out: 1 arrow that ends on no shape; 1 line or drawing by hand. The Excalidraw file stays as it is.`
const LIBRARY_IS = 'is a library of Excalidraw shapes, not a drawing'

/** What the stage holds once the plan is opened under a name: every box as far from the first as in the file. */
const plan = (name: string) => ({ name, labels: ['Orders', 'Billing', 'Ledger'], kinds: ['box'], apart: [[0, 0], [300, 0], [700, 200]], connectors: 2, unsaved: true })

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

/** What the stage holds, as the page tells it: the shapes, a kept file among them, with how far each stands from the first, and the connectors. */
const onStage = (page: Page) =>
  page.evaluate(() => {
    const { doc, dirty } = window.__app.useDoc.getState()
    const nodes = Object.values(doc.nodes as Record<string, { label: string; kind: string; position: { x: number; z: number } }>)
    const first = nodes[0]?.position ?? { x: 0, z: 0 }
    return {
      name: doc.name as string,
      labels: nodes.map((node) => node.label),
      kinds: [...new Set(nodes.map((node) => node.kind))],
      apart: nodes.map((node) => [node.position.x - first.x, node.position.z - first.z]),
      connectors: Object.keys(doc.edges).length,
      unsaved: dirty as boolean,
    }
  })

/** The message of these words, where a person reads it. */
const said = (page: Page, shell: keyof typeof SAID, words: string) => page.locator(SAID[shell]).filter({ hasText: words }).first()

for (const [ui, shell] of [
  ['the classic UI', 'full'],
  ['the simple UI', 'lean'],
] as const) {
  test(`in ${ui} an Excalidraw drawing that is let go on the drawing opens as a new diagram in its own tab, its shapes as far from one another as in the file; a library is kept as a file with its sentence, and so is a drawing with Alt held`, async ({ page }) => {
    const errors = await openApp(page, `sample=tiny&mode=2d&shell=${shell}`)
    await viewAtRest(page)
    const first = await onStage(page)

    await letGo(page, [{ name: 'plan.excalidraw', text: PLAN }])
    await expect(said(page, shell, 'plan.excalidraw')).toContainText(opened('plan.excalidraw'), { timeout: 60_000 })
    // Counted once the count stands still.
    await expect.poll(() => onStage(page), { timeout: 60_000 }).toEqual(plan('plan'))
    expect(await tabs(page)).toEqual([first.name, 'plan*'])
    await expect(page.locator(`${TAB}[aria-selected="true"]`)).toHaveAttribute('aria-description', /^Changes are not saved to a file/)
    // Nothing was asked on the way: no dialog stands.
    await expect(page.locator('[role="dialog"], [role="alertdialog"]')).toHaveCount(0)

    // A library is no drawing: it is kept in the drawing in front as the file it is, and the sentence says why.
    await letGo(page, [{ name: 'kit.excalidrawlib', text: LIBRARY }])
    await expect(said(page, shell, 'kit.excalidrawlib')).toContainText('“kit.excalidrawlib” was added as the file “Kit.excalidrawlib”', { timeout: 60_000 })
    await expect(said(page, shell, 'kit.excalidrawlib')).toContainText(`It ${LIBRARY_IS}, so it was kept as a file.`)
    await expect.poll(async () => (await onStage(page)).labels, { timeout: 60_000 }).toEqual([...plan('plan').labels, 'Kit.excalidrawlib'])
    expect(await tabs(page)).toEqual([first.name, 'plan*'])

    // With Alt held a drawing is kept as a file too, and no tab is added.
    await letGo(page, [{ name: 'kept.excalidraw', text: PLAN }], true)
    await expect.poll(async () => (await onStage(page)).labels, { timeout: 60_000 }).toEqual([...plan('plan').labels, 'Kit.excalidrawlib', 'Kept.excalidraw'])
    expect((await onStage(page)).kinds).toEqual(['box', 'image'])
    expect(await tabs(page)).toEqual([first.name, 'plan*'])

    // The first drawing is as it was.
    await page.locator(TAB).first().click()
    await expect.poll(() => onStage(page), { timeout: 60_000 }).toEqual(first)
    expect(errors).toEqual([])
  })

  test(`in ${ui} File, Open diagram opens an Excalidraw drawing as a new diagram in its own tab, with unsaved changes, and says what it left out; a library is refused in one sentence and nothing changes`, async ({ page }) => {
    const errors = await openApp(page, `sample=tiny&mode=2d&shell=${shell}`)
    await viewAtRest(page)
    const first = await onStage(page)

    await openByKeys(page, 'plan.excalidraw', PLAN)
    await expect(said(page, shell, 'plan.excalidraw')).toContainText(opened('plan.excalidraw'), { timeout: 60_000 })
    await expect.poll(() => onStage(page), { timeout: 60_000 }).toEqual(plan('plan'))
    expect(await tabs(page)).toEqual([first.name, 'plan*'])
    await expect(page.locator(`${TAB}[aria-selected="true"]`)).toHaveAttribute('aria-description', /^Changes are not saved to a file/)

    await openByKeys(page, 'kit.excalidrawlib', LIBRARY)
    await expect(said(page, shell, 'kit.excalidrawlib')).toContainText(`“kit.excalidrawlib” ${LIBRARY_IS}, so nothing was opened.`, { timeout: 60_000 })
    expect(await onStage(page)).toEqual(plan('plan'))
    expect(await tabs(page)).toEqual([first.name, 'plan*'])
    expect(errors).toEqual([])
  })
}

test('an Excalidraw drawing that is kept as a file with Alt held can still be handed to an agent as text', async ({ page }) => {
  await openApp(page, 'sample=tiny&mode=2d')
  await viewAtRest(page)
  await letGo(page, [{ name: 'kept.excalidraw', text: PLAN }], true)
  // The judgement that the app asks of a kept file before it offers it to an agent, read from the page's own sources.
  const judged = () =>
    page.evaluate(async () => {
      const { readableEntry } = await import(/* @vite-ignore */ '/src/fromFile/readable.ts' as string)
      return Object.values((window.__app.useDoc.getState().doc.files ?? {}) as Record<string, { name: string }>).map((file) => [file.name, readableEntry(file) as string])
    })
  await expect.poll(judged, { timeout: 60_000 }).toEqual([['kept.excalidraw', 'offer']])
})
