import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { TECH } from '../src/name.mjs'
import { openApp, viewAtRest } from './helpers.ts'

test.use({ viewport: { width: 1280, height: 720 } })

/*
 * A draw.io file that is chosen in File, Open diagram opens as a new diagram. The files are made here, a few
 * lines each, and handed to the file input with a name, as a person's choice is. A scripted browser is handed no
 * file dialog, so Save is a download, and the download's name is the name that a dialog would propose.
 */

/** Where a person reads a message: a pop-up in the classic UI, the right of the line at the top in the simple UI. */
const SAID = { full: '.chrome-toast', lean: '[data-testid="lean-place"] [data-testid="lean-said"] .lean-said__words' }

const TAB = '.doc-tabs [role="tab"]'

/** The request by which the page loads the part that reads draw.io files, as the development server and a build name it. */
const READER = /\/src\/drawio\/index\.ts|\/assets\/drawio-[^/]*\.js/

const cell = (attributes: string, geometry: string): string => `<mxCell ${attributes}><mxGeometry ${geometry} as="geometry"/></mxCell>`
const box = (id: string, label: string, x: number, y: number, parent = '1', style = 'rounded=0;html=1;'): string =>
  cell(`id="${id}" value="${label}" style="${style}" vertex="1" parent="${parent}"`, `x="${x}" y="${y}" width="120" height="60"`)
const arrow = (id: string, ends: string): string => cell(`id="${id}" style="html=1;" edge="1" parent="1" ${ends}`, 'relative="1"')
const drawn = (...cells: string[]): string => `<mxfile><diagram name="Page-1"><mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/>${cells.join('')}</root></mxGraphModel></diagram></mxfile>`

/** Three boxes, one of them inside a container, two arrows and one arrow that ends on no shape. A style and a label name an address, which nothing asks. */
const PLAN = drawn(
  box('a', 'Orders', 40, 40),
  box('b', 'Billing &lt;img src=&quot;https://labels.example/mark.png&quot;&gt;', 300, 40, '1', 'swimlane;html=1;fillColor=#dae8fc;image=https://pictures.example/mark.png;'),
  box('c', 'Ledger', 20, 40, 'b'),
  arrow('d', 'source="a" target="b"'),
  arrow('e', 'source="b" target="c"'),
  arrow('f', 'source="a"'),
)
/** A page in the compressed form that was cut: a damaged file. */
const CUT = '<mxfile><diagram name="Page-1">7VhNc5swEP01HN0BBMQ+Jk7aHtqZzOTQ9KjAGjQViJHl2M6vrwQSIMCJ7ThOO9OLvPu0+tp9vEV20Dzf</diagram></mxfile>'

const OPENED = `Opened “plan.drawio” as a new diagram, in Superglass's own colours. Left out: 1 picture, now a plain box; 1 connector that ends on no shape. The draw.io file stays as it is.`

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

/** The message of these words while it is up: in the classic UI it goes by itself. */
const up = (page: Page, shell: keyof typeof SAID, words: string) => page.locator(shell === 'full' ? `${SAID.full}:not([data-leaving])` : SAID.lean).filter({ hasText: words })

/** What the stage holds, as the page tells it: the labels of the shapes and the count of connectors. */
const onStage = (page: Page) =>
  page.evaluate(() => {
    const { doc } = window.__app.useDoc.getState()
    return { name: doc.name as string, labels: Object.values(doc.nodes as Record<string, { label: string }>).map((node) => node.label), connectors: Object.keys(doc.edges).length, unsaved: window.__app.useDoc.getState().dirty as boolean }
  })

for (const [ui, shell] of [
  ['the classic UI', 'full'],
  ['the simple UI', 'lean'],
] as const) {
  test(`in ${ui} File, Open diagram opens a draw.io file as a new diagram in its own tab, with unsaved changes and no file of its own, and says what it left out; a file in the compressed form is refused in one sentence and nothing changes`, async ({ page, baseURL }) => {
    const errors = await openApp(page, `sample=tiny&mode=2d&shell=${shell}`)
    // A first drawing with one change that is not saved, made by keys: every shape moves one step.
    await viewAtRest(page)
    await page.keyboard.press('ControlOrMeta+a')
    await page.keyboard.press('ArrowRight')
    await expect.poll(() => page.evaluate(() => window.__app.useDoc.getState().dirty as boolean)).toBe(true)
    const first = await page.evaluate(() => window.__app.useDoc.getState().doc.name as string)
    const elsewhere: string[] = []
    page.on('request', (request) => {
      if (!request.url().startsWith(baseURL!) && !request.url().startsWith('data:') && !request.url().startsWith('blob:')) elsewhere.push(request.url())
    })

    await openByKeys(page, 'plan.drawio', PLAN)
    await expect(up(page, shell, 'plan.drawio').first()).toContainText(OPENED, { timeout: 60_000 })
    // Counted once the count stands still.
    await expect.poll(() => onStage(page), { timeout: 60_000 }).toEqual({ name: 'plan', labels: ['Orders', 'Billing', 'Ledger'], connectors: 2, unsaved: true })
    expect(await tabs(page)).toEqual([first, 'plan*'])
    await expect(page.locator(`${TAB}[aria-selected="true"]`)).toHaveAttribute('aria-description', /^Changes are not saved to a file/)
    expect(elsewhere).toEqual([])

    // "Show recent messages" brings the sentence back: as a message once it has gone in the classic UI, in the list of what was said in the simple UI.
    if (shell === 'full') await expect(up(page, shell, 'plan.drawio')).toHaveCount(0, { timeout: 60_000 })
    await page.evaluate(() => window.__app.runCommand('help.messages'))
    await expect((shell === 'full' ? up(page, shell, 'plan.drawio') : page.locator('.lean-said-list').filter({ hasText: 'plan.drawio' })).first()).toContainText(OPENED)
    await page.keyboard.press('Escape')

    // Save asks where and proposes the diagram's name with the ending of a diagram: nothing writes the draw.io file.
    const [download] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('ControlOrMeta+s')])
    expect(download.suggestedFilename()).toBe(`plan${TECH.drawing.written}`)
    await expect.poll(async () => (await onStage(page)).unsaved).toBe(false)

    const stood = await onStage(page)
    await openByKeys(page, 'old.drawio', CUT)
    await expect(page.locator(SAID[shell]).filter({ hasText: 'old.drawio' }).first()).toContainText('“old.drawio” is a draw.io diagram, but the file is damaged or incomplete, so nothing was opened.', { timeout: 60_000 })
    expect(await tabs(page)).toEqual([first, 'plan*'])
    expect(await onStage(page)).toEqual(stood)

    await openByKeys(page, 'package.json', '{ "name": "checkout", "version": "1.0.0" }')
    await expect(page.locator(SAID[shell]).filter({ hasText: 'package.json' }).first()).toContainText(`(its name ends in ${TECH.drawing.read.join(' or ')}), or a draw.io file.`, { timeout: 60_000 })
    expect(await tabs(page)).toEqual([first, 'plan*'])
    expect(errors).toEqual([])
  })

  test(`in ${ui} a draw.io file is refused in one sentence of the app while the part that reads such files does not load, nothing changes, and the same file opens once it loads`, async ({ page }) => {
    const errors = await openApp(page, `sample=tiny&mode=2d&shell=${shell}`)
    await viewAtRest(page)
    await page.keyboard.press('ControlOrMeta+a')
    await page.keyboard.press('ArrowRight')
    await expect.poll(() => page.evaluate(() => window.__app.useDoc.getState().dirty as boolean)).toBe(true)
    const stood = await onStage(page)
    const before = await tabs(page)
    // The reader is asked for when the first draw.io file is opened: here the browser is refused it, as on a page that lost its network.
    const refusedLoads: string[] = []
    await page.route(READER, (route) => {
      refusedLoads.push(route.request().url())
      return route.abort()
    })

    await openByKeys(page, 'plan.drawio', PLAN)
    const said = page.locator(SAID[shell]).filter({ hasText: 'plan.drawio' }).first()
    await expect(said).toContainText('“plan.drawio” was not opened, because the part of Superglass that reads draw.io files could not be loaded: try again, or reload the page.', { timeout: 60_000 })
    expect(await said.textContent()).not.toMatch(/fetch|module|http|\.ts|\.js/i)
    expect(refusedLoads.length).toBeGreaterThan(0)
    expect(await tabs(page)).toEqual(before)
    expect(await onStage(page)).toEqual(stood)

    await page.unroute(READER)
    await openByKeys(page, 'plan.drawio', PLAN)
    await expect(up(page, shell, 'as a new diagram').first()).toContainText(OPENED, { timeout: 60_000 })
    expect(await tabs(page)).toEqual([...before.map((tab) => tab.replace('*', '')), 'plan*'])
    expect(errors).toEqual([])
  })
}
