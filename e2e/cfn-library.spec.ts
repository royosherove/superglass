import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { SHAPE, SHAPE_FIELD } from '../src/factory/words/leanLines.ts'
import { lastNodeIds, nodeCount, openApp, stageCentre } from './helpers.ts'

/**
 * AWS CloudFormation's resource types in the Library's search of the classic UI, in the list of shapes of the
 * simple UI, and behind the door “AWS” in both. Typed by the words of its label, a type's tile stands after the
 * services of AWS, with the picture a new shape of it wears; a press on the tile takes the type in hand and a
 * press on the drawing lays it. In the list of shapes the type's row stands after every other row, and one press
 * on the row lands the shape. For one letter, and with nothing typed, no type is listed.
 */

const SHELLS = [
  ['the simple UI', 'lean'],
  ['the classic UI', 'full'],
] as const
/** The Library is on the rail of tools and shapes: its search is held where that is the road to a shape, in the classic UI. */
const WITH_THE_LIBRARY = SHELLS.filter(([, shell]) => shell === 'full')
/** In the simple UI: “Shape…” on the tool line, and the rows of the list of shapes that it opens. */
const SHAPE_BUTTON = `[data-testid="lean-tools"] button:has(.k-btn__label:text-is("${SHAPE}"))`
const LIST_ROWS = '.lean-shapes [role="option"]'

const TYPE = 'AWS::S3::Bucket'
/** AWS's resource icon of a bucket, which a new S3 bucket wears. */
const PICTURE = 'tiles/aws-res-simple-storage-service-bucket'
/** What the door calls the section of the types. */
const TYPES = 'AWS CloudFormation'

const inHand = (page: Page) => page.evaluate(() => window.__arch3d.useUI.getState().placing?.concept ?? null)
/** The ids of the tiles drawn inside a part of a flyout, in their order. */
const picks = (within: Locator) => within.locator('[data-pick]').evaluateAll((tiles) => tiles.map((tile) => tile.getAttribute('data-pick') ?? ''))
const isType = (id: string) => id.includes('::')

/** The tile of the S3 bucket's type, once AWS's sign of a bucket is drawn in it. */
async function tileWithItsPicture(within: Locator): Promise<Locator> {
  const tile = within.locator(`[data-pick="${TYPE}"]`)
  await expect(tile).toBeVisible()
  await expect(tile.locator('.pick__name')).toHaveText('S3 Bucket')
  await expect.poll(() => tile.locator('svg path').count()).toBeGreaterThan(0)
  return tile
}

/** The shape that landed last, once there is one more than `before`: its kind of the catalogue, its name, its outline and its picture. */
async function landedAfter(page: Page, before: number): Promise<{ concept?: string; label: string; kind: string; art?: string }> {
  await expect.poll(() => nodeCount(page)).toBe(before + 1)
  const [id] = await lastNodeIds(page, 1)
  return page.evaluate((nodeId) => {
    const node = window.__arch3d.useDoc.getState().doc.nodes[nodeId]
    return { concept: node.concept, label: node.label, kind: node.kind, art: node.art }
  }, id)
}

/** Presses on the drawing with the type in hand, and answers the shape that landed. */
async function lay(page: Page): Promise<{ concept?: string; label: string; kind: string; art?: string }> {
  await expect.poll(() => inHand(page)).toBe(TYPE)
  const before = await nodeCount(page)
  const centre = await stageCentre(page)
  await page.mouse.click(centre.x + 260, centre.y + 220)
  return landedAfter(page, before)
}

for (const [name, shell] of WITH_THE_LIBRARY) {
  test(`a resource type is found in the Library's search in ${name}, after the services of AWS, and its tile lays it`, async ({ page }, testInfo) => {
    const errors = await openApp(page, `sample=tiny&mode=2d&shell=${shell}`)
    await page.evaluate(() => window.__arch3d.useDoc.getState().setShapeTheme('tiles'))
    await page.locator('[data-rail="library"]').click()
    const field = page.getByRole('combobox', { name: 'Search concepts' })
    await expect(field).toBeFocused()
    const library = page.locator('.rail-library')

    // No type with nothing typed, nor for one letter.
    await expect(library.locator('[data-pick]').first()).toBeVisible()
    expect((await picks(library)).filter(isType)).toEqual([])
    await field.fill('s')
    await expect(library.locator('[data-section="AWS"] [data-pick]').first()).toBeVisible()
    expect((await picks(library)).filter(isType)).toEqual([])

    // By its words: in the last section "AWS", after the services and their parts, and whatever led leads still.
    await field.fill('s3 bucket')
    const aws = library.locator('[data-section="AWS"]')
    const tile = await tileWithItsPicture(aws)
    const inAws = await picks(aws)
    const first = inAws.findIndex(isType)
    expect(first).toBeGreaterThan(0)
    expect(inAws.slice(first).every(isType)).toBe(true)
    expect(isType((await library.locator('[data-pick][data-active]').getAttribute('data-pick')) ?? '')).toBe(false)
    await tile.scrollIntoViewIfNeeded()
    await page.screenshot({ path: testInfo.outputPath(`library-${shell}.png`) })

    await tile.click()
    expect(await lay(page)).toEqual({ concept: TYPE, label: 'S3 Bucket', kind: 'art', art: PICTURE })
    expect(errors).toEqual([])
  })
}

test('a resource type is found in the list of shapes in the simple UI by the words of its label, under “AWS CloudFormation” after the other rows, and its row lands it', async ({ page }, testInfo) => {
  const errors = await openApp(page, 'sample=tiny&mode=2d&shell=lean')
  await page.evaluate(() => window.__arch3d.useDoc.getState().setShapeTheme('tiles'))
  await page.locator(SHAPE_BUTTON).click()
  const field = page.getByRole('combobox', { name: SHAPE_FIELD })
  await expect(field).toBeFocused()
  const rows = page.locator(LIST_ROWS)
  const commands = () => rows.evaluateAll((all) => all.map((row) => row.getAttribute('data-command') ?? ''))

  // No type with nothing typed, nor for one letter: a row says its family once letters are typed.
  await expect(rows.first()).toBeVisible()
  expect((await commands()).filter(isType)).toEqual([])
  await field.fill('s')
  await expect(rows.first().locator('.lean-shapes__family')).toBeVisible()
  expect((await commands()).filter(isType)).toEqual([])

  // By its words: under “AWS CloudFormation”, after every other row, and whatever led leads still.
  await field.fill('s3 bucket')
  const row = page.locator(`${LIST_ROWS}[data-command="insert.concept.${TYPE}"]`)
  await expect(row.locator('.lean-shapes__name')).toHaveText('S3 Bucket')
  await expect(row.locator('.lean-shapes__family')).toHaveText(TYPES)
  const found = await commands()
  const first = found.findIndex(isType)
  expect(first).toBeGreaterThan(0)
  expect(found.slice(first).every(isType)).toBe(true)
  expect(isType((await page.locator(`${LIST_ROWS}[aria-selected="true"]`).getAttribute('data-command')) ?? '')).toBe(false)
  await row.scrollIntoViewIfNeeded()
  await page.screenshot({ path: testInfo.outputPath('list-lean.png') })

  // One press on the row lands the shape, with no press on the drawing, and nothing is left in the hand.
  const before = await nodeCount(page)
  await row.click()
  expect(await landedAfter(page, before)).toEqual({ concept: TYPE, label: 'S3 Bucket', kind: 'art', art: PICTURE })
  expect(await inHand(page)).toBeNull()
  expect(errors).toEqual([])
})

for (const [name, shell] of SHELLS) {
  test(`a resource type is found behind the door “AWS” in ${name}, in one last section, and its tile lays it`, async ({ page }) => {
    const errors = await openApp(page, `sample=tiny&mode=2d&shell=${shell}`)
    await page.evaluate(() => window.__arch3d.useDoc.getState().setShapeTheme('tiles'))
    await page.keyboard.press('Alt+a')
    const field = page.getByRole('combobox', { name: 'Search AWS services' })
    await expect(field).toBeFocused()
    const door = page.locator('.rail-library--aws')

    // No type with nothing typed, nor for one letter.
    await expect(door.locator('[data-pick]').first()).toBeVisible()
    expect((await picks(door)).filter(isType)).toEqual([])
    await field.fill('s')
    await expect(door.locator('[data-pick]').first()).toBeVisible()
    expect((await picks(door)).filter(isType)).toEqual([])

    // Many types: sixty are drawn, and one line says how many more there are.
    await field.fill('ec2')
    const types = door.locator(`[data-section="${TYPES}"]`)
    await expect(types.locator('[data-pick]')).toHaveCount(60)
    await expect(types.locator('.picks__more')).toHaveText(/^\d+ more resource types match\. Type more to narrow them\.$/)

    // By its words: in one last section, under the services that the same words find.
    await field.fill('s3 bucket')
    const tile = await tileWithItsPicture(types)
    expect(await door.locator('[data-section]').last().getAttribute('data-section')).toBe(TYPES)
    expect((await picks(types)).every(isType)).toBe(true)
    await expect(types.locator('.picks__more')).toHaveCount(0)

    await tile.click()
    expect(await lay(page)).toEqual({ concept: TYPE, label: 'S3 Bucket', kind: 'art', art: PICTURE })
    expect(errors).toEqual([])
  })
}
