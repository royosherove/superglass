import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { lastNodeIds, nodeCount, openApp, stageCentre } from './helpers.ts'

/**
 * AWS CloudFormation's resource types are found in the list of commands: by AWS's own name of a type, typed or
 * pasted ("AWS::Lambda::Function"), where the type leads, and by the words of its label ("lambda function"),
 * where it stands under every row the list has of its own. With nothing typed the list holds no type. Their
 * commands are made when the list is first opened, and a type's shape lands with the picture AWS drew for it.
 */

const PLACES = [
  ['AI factory', 'sample=tiny&mode=2d&shell=full'],
  ['Basic', 'sample=tiny&mode=2d&app=basic&shell=full'],
  ['the simple UI', 'sample=tiny&mode=2d&shell=lean'],
] as const

const TYPE = 'AWS::Lambda::Function'
const COMMAND = `insert.concept.${TYPE}`
const PICTURE = 'tiles/aws-res-lambda-lambda-function'

const field = (page: Page) => page.getByRole('combobox', { name: 'Find a command' })
const rows = (page: Page) => page.getByRole('listbox', { name: 'Commands' }).getByRole('option')
/** The commands of the rows the list draws now (it draws the rows in sight). */
const drawn = (page: Page) => rows(page).evaluateAll((options) => options.map((option) => option.getAttribute('data-command') ?? ''))
const isType = (command: string) => command.includes('::')
/** True when the type's command is registered. */
const made = (page: Page) => page.evaluate((id) => window.__app.allCommands().some((command: { id: string }) => command.id === id), COMMAND)

for (const [place, query] of PLACES) {
  test(`a resource type is found after "/" by AWS's name of it and by its words in ${place}, and lands with its picture`, async ({ page }) => {
    const errors = await openApp(page, query)
    await page.evaluate(() => window.__app.useDoc.getState().setShapeTheme('tiles'))
    const before = await nodeCount(page)
    expect(await made(page), 'no command of a type before the list is opened').toBe(false)

    // With nothing typed the list holds no type, from its first row to its last.
    await page.keyboard.press('/')
    await expect(field(page)).toBeFocused()
    expect(await made(page)).toBe(true)
    await expect(rows(page).first()).toBeVisible()
    expect((await drawn(page)).filter(isType)).toEqual([])
    await page.keyboard.press('End')
    expect((await drawn(page)).filter(isType)).toEqual([])

    // By its words: the row the list led with leads, and the type stands under the list's own rows.
    await page.keyboard.type('lambda function')
    const lit = page.getByRole('listbox', { name: 'Commands' }).locator('[role="option"][aria-selected="true"]')
    await expect(lit).not.toHaveAttribute('data-command', COMMAND)
    await page.keyboard.press('End')
    const row = page.locator(`[role="option"][data-command="${COMMAND}"]`)
    await expect(row).toBeVisible()
    await expect(row).toContainText('Lambda Function')
    await expect(row).toContainText(TYPE)
    await expect(row).toContainText('AWS CloudFormation')
    const above = (await drawn(page)).slice(0, (await drawn(page)).indexOf(COMMAND))
    expect(above.length).toBeGreaterThan(0)
    expect(above.filter(isType)).toEqual([])

    // By AWS's own name, laid into the field at once as a paste lays it: the type leads, Return arms it, a press lays it.
    await page.keyboard.press('ControlOrMeta+a')
    await page.keyboard.press('Backspace')
    await expect(field(page)).toHaveValue('')
    await page.keyboard.insertText(TYPE)
    await expect(lit).toHaveAttribute('data-command', COMMAND)
    await page.keyboard.press('Enter')
    // In the simple UI that Return has put the shape on the drawing: nothing waits in the hand for a press.
    if (!query.includes('shell=lean')) {
      await expect.poll(() => page.evaluate(() => window.__app.useUI.getState().placing?.concept)).toBe(TYPE)
      const centre = await stageCentre(page)
      await page.mouse.click(centre.x + 260, centre.y + 220)
    }
    await expect.poll(() => nodeCount(page)).toBe(before + 1)
    const [id] = await lastNodeIds(page, 1)
    const shape = await page.evaluate((nodeId) => {
      const node = window.__app.useDoc.getState().doc.nodes[nodeId]
      return { concept: node.concept, label: node.label, kind: node.kind, art: node.art }
    }, id)
    expect(shape).toEqual({ concept: TYPE, label: 'Lambda Function', kind: 'art', art: PICTURE })
    // Its picture has come: AWS's sign of a Lambda function.
    await expect.poll(() => page.evaluate((art) => (window.__app.art.packArtwork(art) as { elements: unknown[] } | null)?.elements.length ?? 0, PICTURE)).toBeGreaterThan(0)
    expect(errors).toEqual([])
  })
}
