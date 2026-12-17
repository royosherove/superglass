import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp, viewAtRest } from './helpers.ts'

test.use({ viewport: { width: 1280, height: 720 } })

/*
 * A PlantUML file opens as a new diagram where it is let go on the drawing and by File, Open diagram. A file of a
 * kind that is not opened is kept as a file on a drop, and opens nothing in Open; one sentence says which. The
 * files are made here, a few lines each.
 */

/** Where a person reads a message: a pop-up in the classic UI, the right of the line at the top in the simple UI. */
const SAID = { full: '.chrome-toast', lean: '[data-testid="lean-place"] [data-testid="lean-said"] .lean-said__words' }

const TAB = '.doc-tabs [role="tab"]'

const file = (...lines: string[]): string => ['@startuml', ...lines, '@enduml'].join('\n')

/** A shop: a buyer, a group of three shapes, a class with a body, and three links. */
const ORDERS = file('left to right direction', 'actor Buyer', 'package Shop {', '  [Checkout] --> (Pay)', '  database Orders', '}', 'class Receipt {', '  +total', '}', 'Buyer --> Checkout', 'Checkout --> Orders : saves')
const SEQUENCE = file('participant Buyer', 'Buyer -> Shop : order', 'Shop --> Buyer : receipt')
const MACROS = file('!include /opt/kit/Container.puml', 'Person(buyer, "Buyer")', 'Container(shop, "Shop")', 'Rel(buyer, shop, "orders")')

const OPENED = 'Opened “orders.puml” as a new diagram, laid out by Superglass in its own colours. Left out: the fields and methods of 1 class. The PlantUML file stays as it is.'
const WHY = {
  'seq.puml': 'a PlantUML sequence diagram, which Superglass does not open',
  'kit.puml': 'draws with included files or macros, which Superglass does not read',
} as const
const NOT_OPENED = {
  'seq.puml': `“seq.puml” is ${WHY['seq.puml']}, so nothing was opened.`,
  'kit.puml': `“kit.puml” ${WHY['kit.puml']}, so nothing was opened.`,
} as const
const KEPT = {
  'seq.puml': `“seq.puml” was added as the file “Seq”, kept inside this drawing. It is ${WHY['seq.puml']}, so it was kept as a file.`,
  'kit.puml': `“kit.puml” was added as the file “Kit”, kept inside this drawing. It ${WHY['kit.puml']}, so it was kept as a file.`,
} as const

const ON_STAGE = { name: 'orders', labels: ['Buyer', 'Checkout', 'Orders', 'Pay', 'Receipt', 'Shop'], connectors: 3, unsaved: true }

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
async function openByKeys(page: Page, name: string, text: string): Promise<void> {
  const chooser = page.waitForEvent('filechooser')
  // A scripted browser closes a dialog by itself until the page has had the word to hand it over: the page answers the view's rest after it.
  await viewAtRest(page)
  await page.keyboard.press('ControlOrMeta+o')
  await (await chooser).setFiles({ name, mimeType: '', buffer: Buffer.from(text) })
}

/** The tabs as a person reads them: each by its name, the one in front marked. */
const tabs = (page: Page) => page.locator(TAB).evaluateAll((all) => all.map((tab) => `${tab.querySelector('.doc-tabs__label')?.textContent}${tab.getAttribute('aria-selected') === 'true' ? '*' : ''}`))

/** What the stage holds, as the page tells it: the labels in the order of the alphabet. */
const onStage = (page: Page) =>
  page.evaluate(() => {
    const { doc, dirty } = window.__app.useDoc.getState()
    const labels = Object.values(doc.nodes as Record<string, { label: string }>).map((node) => node.label)
    return { name: doc.name as string, labels: labels.sort(), connectors: Object.keys(doc.edges).length, unsaved: dirty as boolean }
  })

/** The message of these words, where a person reads it. */
const said = (page: Page, shell: keyof typeof SAID, words: string) => page.locator(SAID[shell]).filter({ hasText: words }).first()

for (const [ui, shell] of [
  ['the classic UI', 'full'],
  ['the simple UI', 'lean'],
] as const) {
  test(`in ${ui} a PlantUML file that is let go on the drawing opens laid out in a tab of its own, with Alt held it is kept as a file, and a sequence diagram and a file of macros are each kept as a file with a sentence that says why`, async ({ page }) => {
    const errors = await openApp(page, `sample=tiny&mode=2d&shell=${shell}`)
    await viewAtRest(page)
    const first = await onStage(page)

    await letGo(page, 'orders.puml', ORDERS)
    await expect(said(page, shell, 'orders.puml')).toContainText(OPENED, { timeout: 60_000 })
    await expect.poll(() => onStage(page), { timeout: 60_000 }).toEqual(ON_STAGE)
    expect(await tabs(page)).toEqual([first.name, 'orders*'])
    // Nothing was asked on the way: no dialog stands.
    await expect(page.locator('[role="dialog"], [role="alertdialog"]')).toHaveCount(0)

    // With Alt held the file is kept in the drawing in front as the file it is, and no tab is added.
    await letGo(page, 'held.puml', ORDERS, true)
    await expect.poll(async () => (await onStage(page)).labels, { timeout: 60_000 }).toEqual([...ON_STAGE.labels, 'Held'].sort())

    // A file of a kind that is not opened is kept as a file too, and the sentence says why.
    for (const [name, text] of [['seq.puml', SEQUENCE], ['kit.puml', MACROS]] as const) {
      await letGo(page, name, text)
      await expect(said(page, shell, name)).toContainText(KEPT[name], { timeout: 60_000 })
    }
    await expect.poll(async () => (await onStage(page)).labels, { timeout: 60_000 }).toEqual([...ON_STAGE.labels, 'Held', 'Kit', 'Seq'].sort())
    expect(await tabs(page)).toEqual([first.name, 'orders*'])

    // The command that opens a diagram is found by typing the name of the format.
    const title = await page.evaluate(() => (window.__app.allCommands() as Array<{ id: string; title: string }>).find((one) => one.id === 'file.open')!.title)
    await viewAtRest(page)
    await page.keyboard.press('ControlOrMeta+k')
    await page.keyboard.type('plantuml')
    await expect(page.locator('.palette__rows [role="option"][data-command="file.open"]')).toContainText(title, { timeout: 60_000 })
    await page.keyboard.press('Escape')
    expect(errors).toEqual([])
  })

  test(`in ${ui} File, Open diagram opens a PlantUML file laid out in a tab of its own, and says of a sequence diagram and of a file of macros that nothing was opened`, async ({ page }) => {
    const errors = await openApp(page, `sample=tiny&mode=2d&shell=${shell}`)
    const first = await onStage(page)

    await openByKeys(page, 'orders.puml', ORDERS)
    await expect(said(page, shell, 'orders.puml')).toContainText(OPENED, { timeout: 60_000 })
    await expect.poll(() => onStage(page), { timeout: 60_000 }).toEqual(ON_STAGE)
    expect(await tabs(page)).toEqual([first.name, 'orders*'])

    for (const [name, text] of [['seq.puml', SEQUENCE], ['kit.puml', MACROS]] as const) {
      await openByKeys(page, name, text)
      await expect(said(page, shell, name)).toContainText(NOT_OPENED[name], { timeout: 60_000 })
    }
    // Nothing was opened and nothing was kept: the diagram in front is as it was.
    expect(await onStage(page)).toEqual(ON_STAGE)
    expect(await tabs(page)).toEqual([first.name, 'orders*'])
    expect(errors).toEqual([])
  })
}
