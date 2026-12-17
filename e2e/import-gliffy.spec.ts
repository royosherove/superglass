import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp, viewAtRest } from './helpers.ts'

test.use({ viewport: { width: 1280, height: 720 } })

/*
 * A Gliffy file that is let go on the drawing opens as a new diagram, also where its name has no ending. The
 * files are made here, a few lines each, and handed to the element under a point of the stage, as a drag hands
 * them.
 */

/** Where a person reads a message: a pop-up in the classic UI, the right of the line at the top in the simple UI. */
const SAID = { full: '.chrome-toast', lean: '[data-testid="lean-place"] [data-testid="lean-said"] .lean-said__words' }

const TAB = '.doc-tabs [role="tab"]'

const MARK = 'application/gliffy+json'

const words = (label: string) => ({ x: 0, y: 0, width: 100, height: 14, rotation: 0, graphic: { type: 'Text', Text: { html: `<p>${label}</p>` } }, children: [] })
const box = (id: number, x: number, label: string) => ({ id, x, y: 40, width: 120, height: 60, rotation: 0, uid: 'gliffy.shape.basic.rectangle', graphic: { type: 'Shape', Shape: {} }, children: [words(label)] })
const bound = (type: string, nodeId: number) => ({ type, [type]: { nodeId, px: 0.5, py: 0.5 } })
const arrow = (id: number, from: number, to: number) => ({
  id,
  x: 0,
  y: 0,
  width: 100,
  height: 100,
  rotation: 0,
  uid: 'gliffy.shape.basic.line',
  graphic: { type: 'Line', Line: { startArrow: 0, endArrow: 1, dashStyle: null, controlPath: [[-9000, -9000], [-9000, -9000]] } },
  constraints: { constraints: [], startConstraint: bound('StartPositionConstraint', from), endConstraint: bound('EndPositionConstraint', to) },
  children: [],
})

/** Three boxes and two arrows, as a Gliffy file writes them. */
const PLAN = JSON.stringify({ contentType: MARK, version: '1.3', stage: { objects: [box(1, 40, 'Orders'), box(2, 300, 'Billing'), box(3, 560, 'Ledger'), arrow(4, 1, 2), arrow(5, 2, 3)] } })

const opened = (file: string): string => `Opened “${file}” as a new diagram, in Superglass's own colours. The Gliffy file stays as it is.`

interface Carried {
  name: string
  text: string
  type?: string
}

/** Lets files go on the stage, with Alt held where asked. */
async function letGo(page: Page, files: Carried[], alt = false): Promise<void> {
  await page.evaluate(
    ([carriedFiles, altKey]) => {
      const carried = new DataTransfer()
      for (const file of carriedFiles) carried.items.add(new File([file.text], file.name, { type: file.type ?? '' }))
      const under = document.elementFromPoint(600, 380)!
      const event = (type: string) => new DragEvent(type, { bubbles: true, cancelable: true, clientX: 600, clientY: 380, dataTransfer: carried, altKey })
      under.dispatchEvent(event('dragenter'))
      under.dispatchEvent(event('dragover'))
      under.dispatchEvent(event('drop'))
    },
    [files, alt] as const,
  )
}

/** The tabs as a person reads them: each by its name, the one in front marked. */
const tabs = (page: Page) => page.locator(TAB).evaluateAll((all) => all.map((tab) => `${tab.querySelector('.doc-tabs__label')?.textContent}${tab.getAttribute('aria-selected') === 'true' ? '*' : ''}`))

/** What the stage holds, as the page tells it. */
const onStage = (page: Page) =>
  page.evaluate(() => {
    const { doc, dirty } = window.__app.useDoc.getState()
    const nodes = Object.values(doc.nodes as Record<string, { label: string; kind: string }>)
    return { name: doc.name as string, labels: nodes.map((node) => node.label), kinds: [...new Set(nodes.map((node) => node.kind))], connectors: Object.keys(doc.edges).length, unsaved: dirty as boolean }
  })

/** The files that the drawing in front keeps, each with the type under which it is kept. */
const keptFiles = (page: Page) =>
  page.evaluate(() => Object.values((window.__app.useDoc.getState().doc.files ?? {}) as Record<string, { name: string; type: string }>).map((entry) => `${entry.name} ${entry.type}`))

/** The message of these words, where a person reads it. */
const said = (page: Page, shell: keyof typeof SAID, sentence: string) => page.locator(SAID[shell]).filter({ hasText: sentence }).first()

for (const [ui, shell] of [
  ['the classic UI', 'full'],
  ['the simple UI', 'lean'],
] as const) {
  test(`in ${ui} a Gliffy file that is let go on the drawing opens as a new diagram in its own tab, also under a name with no ending; with Alt held it is kept as a file of plain text; and JSON of another kind with the ending is kept as a file with its sentence`, async ({ page }) => {
    const errors = await openApp(page, `sample=tiny&mode=2d&shell=${shell}`)
    await viewAtRest(page)
    const first = await onStage(page)

    await letGo(page, [{ name: 'plan.gliffy', text: PLAN }])
    await expect(said(page, shell, 'plan.gliffy')).toContainText(opened('plan.gliffy'), { timeout: 60_000 })
    // Counted once the count stands still.
    const plan = { name: 'plan', labels: ['Orders', 'Billing', 'Ledger'], kinds: ['box'], connectors: 2, unsaved: true }
    await expect.poll(() => onStage(page), { timeout: 60_000 }).toEqual(plan)
    expect(await tabs(page)).toEqual([first.name, 'plan*'])
    await expect(page.locator(`${TAB}[aria-selected="true"]`)).toHaveAttribute('aria-description', /^Changes are not saved to a file/)
    // Nothing was asked on the way: no dialog stands.
    await expect(page.locator('[role="dialog"], [role="alertdialog"]')).toHaveCount(0)

    // A file that a wiki page stored has no ending: its first bytes tell it.
    await page.locator(TAB).first().click()
    await expect.poll(() => onStage(page), { timeout: 60_000 }).toEqual(first)
    await letGo(page, [{ name: 'attachment', text: PLAN }])
    await expect(said(page, shell, 'attachment')).toContainText(opened('attachment'), { timeout: 60_000 })
    await expect.poll(() => onStage(page), { timeout: 60_000 }).toEqual({ ...plan, name: 'attachment' })
    expect(await tabs(page)).toEqual([first.name, 'attachment*', 'plan'])

    // With Alt held the file is kept in the drawing in front as a file of plain text, which can be handed to an agent, and no tab is added.
    await letGo(page, [{ name: 'kept.gliffy', text: PLAN }], true)
    await expect.poll(async () => (await onStage(page)).kinds, { timeout: 60_000 }).toEqual(['box', 'image'])
    expect(await keptFiles(page)).toEqual(['kept.gliffy text/plain'])
    expect(await tabs(page)).toEqual([first.name, 'attachment*', 'plan'])

    // JSON of another kind that ends as a Gliffy file is kept as a file, and the message says why.
    await letGo(page, [{ name: 'rows.gliffy', text: '{"rows":[1,2,3]}' }])
    await expect(said(page, shell, 'rows.gliffy')).toContainText('“rows.gliffy” was added as the file “Rows.gliffy”, kept inside this drawing. It is not a Gliffy diagram, so it was kept as a file.', { timeout: 60_000 })
    await expect.poll(async () => (await onStage(page)).labels, { timeout: 60_000 }).toEqual(['Orders', 'Billing', 'Ledger', 'Kept.gliffy', 'Rows.gliffy'])
    expect(await keptFiles(page)).toEqual(['kept.gliffy text/plain', 'rows.gliffy text/plain'])
    expect(await tabs(page)).toEqual([first.name, 'attachment*', 'plan'])

    // The command that opens a diagram is found by typing the name of the format.
    const title = await page.evaluate(() => (window.__app.allCommands() as Array<{ id: string; title: string }>).find((one) => one.id === 'file.open')!.title)
    await viewAtRest(page)
    await page.keyboard.press('ControlOrMeta+k')
    await page.keyboard.type('gliffy')
    await expect(page.locator('.palette__rows [role="option"][data-command="file.open"]')).toContainText(title, { timeout: 60_000 })
    await page.keyboard.press('Escape')
    expect(errors).toEqual([])
  })
}
