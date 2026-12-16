import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp, settled, shapeOnPage, ui, viewAtRest } from './helpers.ts'

/**
 * The field in which the text of a connector is typed stands on the plate of that connector, in the colour of
 * its text. The plate reaches the field as a custom property, which can hold any text, so the sheet lays it as
 * a colour alone: a text that is no colour leaves the field without a backing and asks no address.
 *
 * Every request to another host is refused by the test itself, so nothing leaves the machine it runs on.
 */

const TEXT = '#aabbcc'
const PLATE = '#113355'
/** A picture named by an address on this machine at which nothing listens, with its first four characters by their numbers. */
const NO_COLOUR = `${String.fromCodePoint(117, 114, 108, 40)}http://127.0.0.1:20209/plate.png)`

async function refuseOtherHosts(page: Page, baseURL: string | undefined): Promise<string[]> {
  const own = new URL(baseURL ?? '').host
  const asked: string[] = []
  await page.context().route(
    (url) => url.host !== own,
    (route) => {
      asked.push(route.request().url())
      return route.abort()
    },
  )
  return asked
}

interface Connector {
  id: string
  source: { nodeId: string }
  target: { nodeId: string }
}

const connectors = (page: Page) => page.evaluate(() => Object.values(window.__app.useDoc.getState().doc.edges) as Connector[])

/**
 * One press on a connector, where the stage says the pointer is on it: the pointer goes from the connector's
 * first shape towards its second until the connector is lit, and presses there. Answers whether it met the
 * connector on that way.
 */
async function pressConnector(page: Page, { id, source, target }: Connector): Promise<boolean> {
  await viewAtRest(page)
  const [from, to] = [await shapeOnPage(page, source.nodeId), await shapeOnPage(page, target.nodeId)]
  const steps = Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) / 4)
  for (let step = 1; step < steps; step++) {
    await page.mouse.move(from.x + ((to.x - from.x) * step) / steps, from.y + ((to.y - from.y) * step) / steps)
    if ((await ui<string | null>(page, 'hoveredEdgeId')) !== id) continue
    await page.mouse.down()
    await page.mouse.up()
    return true
  }
  return false
}

/** The file of the open drawing, as "Save" writes it, with a text on one connector in colours of its own. */
const fileWithColours = (page: Page, id: string) =>
  page.evaluate(
    async ([line, textColor, textBackground]) => {
      const out = await window.__app.exportApi.exportDiagram('json', {})
      const blob = out instanceof Blob ? out : ((out as { blob?: Blob; data?: Blob }).blob ?? (out as { data: Blob }).data)
      const file = JSON.parse(await blob.text()) as { edges: Record<string, { label?: string; style: object }> }
      file.edges[line].label = 'asks'
      file.edges[line].style = { ...file.edges[line].style, textColor, textBackground }
      return JSON.stringify(file)
    },
    [id, TEXT, PLATE],
  )

/** Opens a drawing's file as a person does: File, Open diagram, and the file in the chooser. */
async function openFile(page: Page, file: string): Promise<void> {
  await page.getByRole('menubar').getByRole('menuitem', { name: 'File', exact: true }).click()
  const chooser = page.waitForEvent('filechooser')
  await page.getByRole('menuitem', { name: /^Open diagram(?! in a new tab)/ }).click()
  await (await chooser).setFiles({ name: 'plate.superglass.json', mimeType: 'application/json', buffer: Buffer.from(file) })
}

const styleOf = (page: Page, line: string) => page.evaluate((id) => window.__app.useDoc.getState().doc.edges[id]?.style as { textColor?: string; textBackground?: string } | undefined, line)

/** Opens the field on the text of a connector as a person does: the connector pressed, then Shift+Enter, the key of Rename. */
async function openField(page: Page, line: Connector): Promise<void> {
  expect(await pressConnector(page, line), 'the pointer meets the connector between its two shapes').toBe(true)
  await expect.poll(() => ui<{ edgeIds: string[] }>(page, 'selection').then((pressed) => pressed.edgeIds)).toEqual([line.id])
  await page.keyboard.press('Shift+Enter')
  await expect(page.getByTestId('label-editor').locator('textarea')).toBeFocused()
  await settled(page)
}

/** What the browser reckons of the open field: the backing of its box, and the colour of its letters. */
const fieldLook = (page: Page) =>
  page.evaluate(() => {
    const box = document.querySelector<HTMLElement>('[data-testid="label-editor"]')!
    const look = getComputedStyle(box)
    return { backing: look.backgroundColor, picture: look.backgroundImage, letters: getComputedStyle(box.querySelector('textarea')!).color }
  })

test('the field in which the text of a connector is typed stands on the plate of that connector, as a colour and nothing more, and no other address is asked', async ({ page, baseURL }) => {
  // It opens the app and a file, and walks the pointer to a connector three times: on a busy machine that takes long.
  test.slow()
  const asked = await refuseOtherHosts(page, baseURL)
  await openApp(page)
  // A connector of the first example that the pointer meets between its two shapes.
  let line: Connector | undefined
  for (const one of await connectors(page)) {
    if (!(await pressConnector(page, one))) continue
    line = one
    break
  }
  expect(line, 'a connector that the pointer meets between its two shapes').toBeDefined()
  await openFile(page, await fileWithColours(page, line!.id))
  await expect.poll(() => styleOf(page, line!.id)).toMatchObject({ textColor: TEXT, textBackground: PLATE })

  await openField(page, line!)
  expect(await fieldLook(page)).toEqual({ backing: 'rgb(17, 51, 85)', picture: 'none', letters: 'rgb(170, 187, 204)' })
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('label-editor')).toBeHidden()

  // A plate that is no colour, laid by code: the field takes no picture from it and the page asks nothing.
  await page.evaluate(([id, plate]) => window.__app.useDoc.getState().updateEdge(id, { style: { textBackground: plate } }), [line!.id, NO_COLOUR])
  await expect.poll(() => styleOf(page, line!.id)).toMatchObject({ textBackground: NO_COLOUR })
  await openField(page, line!)
  expect((await fieldLook(page)).picture).toBe('none')
  expect(asked).toEqual([])
})
