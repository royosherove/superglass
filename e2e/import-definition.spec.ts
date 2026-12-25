import { readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { SAVE_TITLE } from '../src/ui/definition/saveWords.ts'
import { letGo, openByKeys, said, TAB, tabs } from './fileKit.ts'
import { openApp, viewAtRest } from './helpers.ts'

test.use({ viewport: { width: 1280, height: 720 } })

/*
 * A definition file that the app saved opens again as a drawing: by File, Open diagram and by a drop where it
 * came alone. The file is saved here from an example by the command, and handed back as a person hands it.
 */

const FILE = 'one-station-filled-two-ways.definition.yaml'
const DRAWING = 'One station, filled two ways'
/** The first kept file: a line, a platform under it and a product under that. */
const KEPT_FIRST = readFileSync(new URL('../src/definition/kept/first.definition.yaml', import.meta.url), 'utf8')
/** The second kept file: the first with scopes, standing checks and the gate for a change of a binding. */
const KEPT_SECOND = readFileSync(new URL('../src/definition/kept/second.definition.yaml', import.meta.url), 'utf8')
/** A picture of one dot, in base64. */
const DOT = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='

const opened = (file: string): string => `Opened “${file}” as a new diagram, in Superglass's own colours. The factory definition file stays as it is.`

/** What the stage holds, as the page tells it. */
const onStage = (page: Page) =>
  page.evaluate(() => {
    const { doc } = window.__app.useDoc.getState()
    return { name: doc.name as string, shapes: Object.keys(doc.nodes).length, connectors: Object.keys(doc.edges).length }
  })

/** The names of the layers: of the one in hand, and of those on which the shapes of a label stand. */
const layersSaid = (page: Page, label: string) =>
  page.evaluate((labelled) => {
    const { doc } = window.__app.useDoc.getState()
    const nameOf = (id: string) => (doc.layers as Array<{ id: string; name: string }>).find((layer) => layer.id === id)?.name
    const shapes = Object.values(doc.nodes as Record<string, { label: string; layerId: string }>)
    return { inHand: nameOf(window.__app.useUI.getState().activeLayerId), under: shapes.filter((shape) => shape.label === labelled).map((shape) => nameOf(shape.layerId)) }
  }, label)

/** The names of the files that the drawing in front keeps. */
const keptFiles = (page: Page) => page.evaluate(() => Object.values((window.__app.useDoc.getState().doc.files ?? {}) as Record<string, { name: string }>).map((entry) => entry.name))

/** Opens the list of commands by its key, types the words and presses Enter on the first row; answers the file that this saves. */
async function saveDefinitionByKeys(page: Page): Promise<{ name: string; text: string }> {
  await viewAtRest(page)
  await page.keyboard.press('ControlOrMeta+k')
  await page.keyboard.type('save definition')
  await expect(page.getByRole('option').first()).toContainText(SAVE_TITLE)
  const [download] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('Enter')])
  return { name: download.suggestedFilename(), text: readFileSync(await download.path(), 'utf8') }
}

for (const [ui, shell] of [
  ['the classic UI', 'full'],
  ['the simple UI', 'lean'],
] as const) {
  test(`in ${ui} a saved definition file opens again in a tab of its own by Open diagram and by a drop where it came alone, and is saved again as the same file; beside a picture or with Alt held it is kept as a file; a file with a tab at the head of a line opens nothing`, async ({ page }) => {
    const errors = await openApp(page, `sample=abstract-one-station&mode=2d&shell=${shell}`)
    await viewAtRest(page)
    const first = await onStage(page)
    const saved = await saveDefinitionByKeys(page)
    expect(saved.name).toBe(FILE)
    expect(saved.text.split('\n')[0]).toBe('definition: 1')

    // File, Open diagram: the file stands in a tab of its own, and the drawing that stood is still in its tab.
    await openByKeys(page, 'saved.definition.yaml', saved.text)
    await expect(said(page, shell, 'saved.definition.yaml')).toContainText(opened('saved.definition.yaml'), { timeout: 60_000 })
    const again = { name: DRAWING, shapes: 7, connectors: 5 }
    await expect.poll(() => onStage(page), { timeout: 60_000 }).toEqual(again)
    // The tab of a second drawing of one name says which it is.
    expect(await tabs(page)).toEqual([first.name, `${DRAWING} 2*`])
    await page.locator(TAB).first().click()
    await expect.poll(() => onStage(page), { timeout: 60_000 }).toEqual(first)
    await page.locator(TAB).nth(1).click()
    await expect.poll(() => onStage(page), { timeout: 60_000 }).toEqual(again)

    // Saved again from the new tab, the file is the first download.
    expect(await saveDefinitionByKeys(page)).toEqual(saved)

    // Let go alone on the drawing, it opens in one more tab.
    await letGo(page, [{ name: 'alone.definition.yaml', text: saved.text }])
    await expect(said(page, shell, 'alone.definition.yaml')).toContainText(opened('alone.definition.yaml'), { timeout: 60_000 })
    await expect.poll(async () => (await tabs(page)).length, { timeout: 60_000 }).toBe(3)
    await expect.poll(() => onStage(page), { timeout: 60_000 }).toEqual(again)

    // Beside a picture it is kept as the file it is, and the picture is drawn: two shapes more, and no tab.
    await letGo(page, [{ name: 'beside.definition.yaml', text: saved.text }, { name: 'loaf.png', picture: DOT }])
    await expect.poll(async () => (await onStage(page)).shapes, { timeout: 60_000 }).toBe(again.shapes + 2)
    expect((await keptFiles(page)).filter((name) => name.endsWith('.yaml'))).toEqual(['beside.definition.yaml'])
    expect(await tabs(page)).toHaveLength(3)

    // With Alt held it is kept as a file too.
    // Its text differs by a comment: a drawing keeps the same bytes once.
    await letGo(page, [{ name: 'held.definition.yaml', text: `${saved.text}# kept\n` }], true)
    await expect.poll(async () => (await onStage(page)).shapes, { timeout: 60_000 }).toBe(again.shapes + 3)
    expect((await keptFiles(page)).filter((name) => name.endsWith('.yaml'))).toEqual(['beside.definition.yaml', 'held.definition.yaml'])
    expect(await tabs(page)).toHaveLength(3)

    // A tab at the head of the third line: nothing is opened, the message names the tab and the line, and the drawing stays.
    const tabbed = saved.text.split('\n').map((line, at) => (at === 2 ? `${String.fromCodePoint(9)}${line}` : line)).join('\n')
    await openByKeys(page, 'tabbed.definition.yaml', tabbed)
    await expect(said(page, shell, 'tabbed.definition.yaml')).toContainText('“tabbed.definition.yaml” has a tab where a line begins (line 3), so nothing was opened: indent each level with two blanks.', { timeout: 60_000 })
    expect(await tabs(page)).toHaveLength(3)
    expect((await onStage(page)).shapes).toBe(again.shapes + 3)
    expect(errors).toEqual([])
  })

  test(`in ${ui} the tab of an opened definition file has the layer Line in hand, and a station added next from the list of shapes stands on the line`, async ({ page }) => {
    const errors = await openApp(page, `sample=tiny&mode=2d&shell=${shell}`)
    await openByKeys(page, 'first.definition.yaml', KEPT_FIRST)
    await expect(said(page, shell, 'first.definition.yaml')).toContainText('Opened', { timeout: 60_000 })
    await expect.poll(() => layersSaid(page, 'Verify'), { timeout: 60_000 }).toEqual({ inHand: 'Line', under: [] })
    await viewAtRest(page)
    await page.keyboard.press('/')
    await page.keyboard.type('Verify station')
    await expect(page.getByRole('option').first()).toContainText('Verify')
    await page.keyboard.press('Enter')
    // Where the shape is in hand after the list, one click on an empty place of the stage lays it.
    await page.mouse.click(760, 440)
    await expect.poll(() => layersSaid(page, 'Verify'), { timeout: 60_000 }).toEqual({ inHand: 'Line', under: ['Line'] })
    expect(errors).toEqual([])
  })

  test(`in ${ui} a definition file with scopes and standing checks opens by Open diagram with nothing left out, has the layer Line in hand and its standing checks on the lowest layer, and is saved again as the same file`, async ({ page }) => {
    const errors = await openApp(page, `sample=tiny&mode=2d&shell=${shell}`)
    await openByKeys(page, 'second.definition.yaml', KEPT_SECOND)
    await expect(said(page, shell, 'second.definition.yaml')).toContainText(opened('second.definition.yaml'), { timeout: 60_000 })
    await expect.poll(() => layersSaid(page, 'Fresh evidence'), { timeout: 60_000 }).toEqual({ inHand: 'Line', under: ['Standing checks'] })
    expect(await page.evaluate(() => (window.__app.useDoc.getState().doc.layers as Array<{ name: string }>).map((layer) => layer.name))).toEqual(['Standing checks', 'Product', 'Platform', 'Line'])
    expect((await saveDefinitionByKeys(page)).text).toBe(KEPT_SECOND)
    expect(errors).toEqual([])
  })
}
