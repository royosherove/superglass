import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { openApp, stageCentre } from './helpers.ts'

/**
 * “AWS context” typed into the list of commands is the list's first row in the simple UI and in the classic one,
 * though every service of AWS is said “AWS …”. The row itself shows AWS's own architecture icon of AWS Context
 * (a white sign on AWS's purple square), the shape it arms wears that icon as a service of AWS wears its own,
 * and the door “AWS” finds the shape by its name, though it is no service.
 */

const SHELLS = [
  ['the simple UI', 'lean'],
  ['the classic UI', 'full'],
] as const

const list = (page: Page) => page.getByRole('listbox', { name: 'Commands' }).getByRole('option')

/** AWS's architecture icon of AWS Context as the page draws it: the square's colour and the colours of the sign's paths. */
const ICON = { square: '#825cf6', sign: ['#ffffff', '#ffffff', '#ffffff'] }

/** What a picture in the page draws: its square and its sign by their colours. Null where there is no picture. */
const drawnIn = (within: Locator) =>
  within.evaluate((element) => {
    const picture = element.querySelector('svg')
    if (!picture) return null
    return { square: picture.querySelector('rect')?.getAttribute('fill') ?? null, sign: [...picture.querySelectorAll('path')].map((path) => path.getAttribute('fill')) }
  })

/** Opens the list of commands with its key and types into it. */
async function typeInList(page: Page, typed: string): Promise<void> {
  await page.keyboard.press('ControlOrMeta+k')
  await expect(page.getByRole('combobox', { name: 'Find a command' })).toBeFocused()
  await page.keyboard.type(typed)
}

interface Placed {
  kind: string
  art: string | null
  label: string
  theme: string
  official: boolean
  squareFill: string | null
}

/** The AWS context shape of the open diagram, with what its picture is. */
const awsContext = (page: Page): Promise<Placed | null> =>
  page.evaluate(() => {
    const { useDoc, art } = window.__app
    const doc = useDoc.getState().doc
    const node = (Object.values(doc.nodes) as Array<{ concept?: string; kind: string; art?: string; label: string }>).find((one) => one.concept === 'aws-context')
    if (!node) return null
    return {
      kind: node.kind,
      art: node.art ?? null,
      label: node.label,
      theme: doc.settings.shapeTheme as string,
      official: art.isOfficialArt(node.art),
      squareFill: (node.art ? art.packArtwork(node.art)?.bodyFill : null) ?? null,
    }
  })

for (const [name, shell] of SHELLS) {
  test(`“AWS context” typed into the list is its first row in ${name}, and the shape it places wears AWS’s own icon`, async ({ page }, testInfo) => {
    const errors = await openApp(page, `sample=tiny&mode=2d&shell=${shell}`)
    expect(await awsContext(page), 'the drawing has no AWS context yet').toBeNull()

    for (const typed of ['aws context', 'AWS context']) {
      await typeInList(page, typed)
      await expect(list(page).first(), typed).toHaveAttribute('data-command', 'insert.concept.aws-context')
      await expect(list(page).first(), typed).toContainText('AWS context')
      // The row shows what a click will place: AWS's icon at the size of a row's sign, and no chip of colour.
      const lead = list(page).first().locator('.palette__lead')
      expect(await drawnIn(lead), typed).toEqual(ICON)
      await expect(lead.locator('.palette__swatch'), typed).toHaveCount(0)
      expect(await lead.locator('svg').boundingBox(), typed).toMatchObject({ width: 16, height: 16 })
      if (typed === 'aws context') await page.keyboard.press('Escape')
    }

    // Return arms the shape, a click on the drawing places it; in the simple UI the same Return puts it on the drawing.
    await page.keyboard.press('Enter')
    if (shell === 'full') {
      await expect.poll(() => page.evaluate(() => window.__app.useUI.getState().placing?.concept)).toBe('aws-context')
      const centre = await stageCentre(page)
      await page.mouse.click(centre.x + 150, centre.y + 110)
    }
    await expect.poll(() => awsContext(page)).not.toBeNull()

    const placed = (await awsContext(page))!
    expect(placed.label).toBe('AWS context')
    // A new diagram is drawn with pictures: the shape is AWS's purple square with the white sign, not a theme's own cloud.
    expect(placed.theme).not.toBe('classic')
    expect(placed).toMatchObject({ kind: 'art', art: `${placed.theme}/aws-context`, official: true, squareFill: ICON.square })

    // What a person meets, kept with the run's results: the list open on the two words, the shape beside it.
    await typeInList(page, 'AWS context')
    await expect(list(page).first()).toHaveAttribute('data-command', 'insert.concept.aws-context')
    await page.screenshot({ path: testInfo.outputPath(`aws-context-${shell}.png`) })
    expect(errors).toEqual([])
  })

  test(`the door “AWS” finds “AWS context” by its name in ${name}, and says where the parts of a service are`, async ({ page }, testInfo) => {
    const errors = await openApp(page, `sample=tiny&mode=2d&shell=${shell}`)
    await page.keyboard.press('Alt+a')
    const field = page.getByRole('combobox', { name: 'Search AWS services' })
    await expect(field).toBeFocused()

    for (const typed of ['aws context', 'context']) {
      await field.fill(typed)
      const found = page.locator('.rail-library--aws [data-pick][data-active]')
      await expect(found, typed).toHaveAttribute('data-pick', 'aws-context')
      expect(await drawnIn(found), typed).toEqual(ICON)
    }
    await page.screenshot({ path: testInfo.outputPath(`door-${shell}.png`) })

    // A part of a service that is no resource type is no tile of the door: its sentence names the list that finds it.
    await field.fill('bucket with objects')
    await expect(page.locator('.rail-library--aws [data-pick]')).toHaveCount(0)
    await expect(page.locator('.rail-flyout__none')).toContainText('is found in “Find a command”')

    // Enter on the name arms the shape, and a click places it.
    await field.fill('aws context')
    await page.keyboard.press('Enter')
    await expect.poll(() => page.evaluate(() => window.__app.useUI.getState().placing?.concept)).toBe('aws-context')
    const centre = await stageCentre(page)
    await page.mouse.click(centre.x + 150, centre.y + 110)
    await expect.poll(() => awsContext(page)).toMatchObject({ kind: 'art', official: true, squareFill: ICON.square })
    expect(errors).toEqual([])
  })
}
