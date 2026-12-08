import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { clientAndItsNorthDot, glide } from './dotPull.ts'
import { edgeCount, openApp, viewAtRest } from './helpers.ts'

/**
 * A loop says its logic: a line pulled out of a shape's dot and let go on the same shape, then "loop" typed into
 * the list of commands and Enter, with real keys and a real pointer on the tiny example. The sign the loop then
 * wears is read from the scene itself (the mesh `loop-sign:<connector id>`), in the flat view and in 3D, in both
 * interfaces, and again after a reload. Nothing here asks the page's server for a source file, so the same cases
 * run against a built app.
 */

/**
 * Opens the tiny example in a session the browser keeps: an example opened from a link is not kept, by the app's
 * own rule, so its document is taken from such a page and laid into a page of the browser's own.
 */
async function openTinyKept(page: Page, query: string): Promise<string[]> {
  await openApp(page, `${query}&sample=tiny`)
  const tiny = await page.evaluate(() => window.__arch3d.useDoc.getState().doc)
  const errors = await openApp(page, query)
  await page.evaluate((doc) => {
    window.__arch3d.useDoc.getState().setDocument(doc)
    window.__arch3d.runCommand('view.fit')
  }, tiny)
  await viewAtRest(page)
  return errors
}

/** Pulls a connector out of the north dot of "Client", away from the shape, and lets go back on the middle of "Client". */
async function pullBackOntoClient(page: Page): Promise<void> {
  const client = await clientAndItsNorthDot(page)
  await page.mouse.move(client.middle.x, client.middle.y, { steps: 6 })
  await page.waitForTimeout(400)
  await glide(page, client.middle, client.dot)
  await page.mouse.down()
  const away = { x: client.dot.x - 60, y: client.dot.y - 50 }
  await glide(page, client.dot, away)
  await glide(page, away, client.middle)
  await page.mouse.up()
}

interface Sign {
  /** The name of the shape the loop is on. */
  shape: string
  /** What the loop's connector says in the document. */
  says: string | null
  /** What the sign on the stage shows: the kind, and its drawing or the dot it is from far away. */
  logic: string
  form: string
  /** How many pixels across the ring is. */
  size: number
  /** The sign stands out past the corner of its shape: beyond its side both ways. */
  pastTheCorner: boolean
}

/** The signs of the loops that are drawn on the stage, each with what its connector says. */
const signs = (page: Page) =>
  page.evaluate(() => {
    const { bridge, useDoc } = window.__arch3d
    const { doc } = useDoc.getState()
    const found: Sign[] = []
    bridge.root!.scene.traverse((object: unknown) => {
      const o = object as {
        name: string
        visible: boolean
        userData: { logic: string; form: string; size: number }
        material: { uniforms: { opacity: { value: number }; anchor: { value: { x: number; z: number } } } }
      }
      if (!o.name.startsWith('loop-sign:') || !o.visible || !(o.material.uniforms.opacity.value > 0.01)) return
      const edge = doc.edges[o.name.slice('loop-sign:'.length)] as { logic?: string; source: { nodeId: string } }
      const node = doc.nodes[edge.source.nodeId] as { label: string; position: { x: number; z: number }; size: { width: number; depth: number } }
      const at = o.material.uniforms.anchor.value
      found.push({
        shape: node.label,
        says: edge.logic ?? null,
        ...o.userData,
        pastTheCorner: Math.abs(at.x - node.position.x) > node.size.width / 2 && Math.abs(at.z - node.position.z) > node.size.depth / 2,
      })
    })
    return found
  })

/** The words of the two kinds as the list of commands titles them, and the word a file keeps for each. */
const KIND_OF = { 'Loop: while … is true': 'while', 'Loop: calls itself': 'recursive' } as const

/** The list of commands, opened by its key, with these letters typed and Enter: answers the kind its first row names. */
async function byTheList(page: Page, letters: string): Promise<string> {
  await page.keyboard.press('ControlOrMeta+k')
  await expect(page.getByRole('combobox', { name: 'Find a command' })).toBeFocused()
  await page.keyboard.type(letters, { delay: 20 })
  const first = (await page.getByRole('option').first().textContent()) ?? ''
  const title = (Object.keys(KIND_OF) as Array<keyof typeof KIND_OF>).find((each) => first.startsWith(each))
  expect(title, `the first row for "${letters}" is one of the loop's kinds: ${first}`).toBeDefined()
  await page.keyboard.press('Enter')
  return KIND_OF[title!]
}

/** The drawing of the ring that stands beside the words of each of these rows; null for a row that has no ring. */
const rings = (rows: Locator) => rows.evaluateAll((all) => all.map((row) => row.querySelector('.line-sign')?.getAttribute('data-drawing') ?? null))

/** The sign of the loop on "Client" that says this kind, as the stage draws it at its outer corner. */
const wears = (kind: string) => ({ shape: 'Client', says: kind, logic: kind, form: 'drawing', pastTheCorner: true })

for (const { where, query } of [
  { where: 'Basic', query: 'app=basic&mode=2d' },
  { where: 'AI factory', query: 'app=factory&view=build&mode=2d' },
]) {
  test(`in ${where} a pulled loop takes what it says from the list of commands ("loop", Enter) and wears its sign, flat and in 3D, and after a reload`, async ({ page }) => {
    const errors = await openTinyKept(page, query)
    const before = await edgeCount(page)
    await pullBackOntoClient(page)
    expect(await edgeCount(page)).toBe(before + 1)
    // A loop that says nothing wears no sign.
    expect(await signs(page)).toEqual([])

    const WORN = wears(await byTheList(page, 'loop'))
    await expect.poll(() => signs(page)).toMatchObject([WORN])
    expect((await signs(page))[0].size).toBeGreaterThanOrEqual(22)

    await page.evaluate(() => window.__arch3d.runCommand('view.3d'))
    await viewAtRest(page)
    await expect.poll(() => signs(page)).toMatchObject([WORN])

    // One undo takes what the loop says away and leaves the loop; redo brings it back.
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(() => signs(page)).toEqual([])
    expect(await edgeCount(page)).toBe(before + 1)
    await page.keyboard.press('ControlOrMeta+Shift+z')
    await expect.poll(() => signs(page)).toMatchObject([WORN])

    // What the browser kept comes back, through the reader of files: the loop says the same and wears the same.
    await page.waitForTimeout(1500)
    await page.reload()
    await page.waitForFunction(() => !!window.__arch3d?.bridge?.root, null, { timeout: 75_000 })
    await expect.poll(() => signs(page)).toMatchObject([WORN])
    expect(errors).toEqual([])
  })
}

test('the button "Loop" on a selected loop’s bar offers the three, each a click: "Calls itself" changes the sign, "Nothing said" takes it off', async ({ page }) => {
  const errors = await openTinyKept(page, 'app=basic&mode=2d')
  await pullBackOntoClient(page)
  const loop = page.getByRole('button', { name: 'Loop', exact: true })
  await loop.click()
  await expect(page.getByRole('menuitemcheckbox')).toHaveText(['While … is true', 'Calls itself', 'Nothing said'])
  await page.getByRole('menuitemcheckbox', { name: 'Calls itself' }).click()
  await expect.poll(() => signs(page)).toMatchObject([{ shape: 'Client', says: 'recursive', logic: 'recursive', form: 'drawing', pastTheCorner: true }])

  await loop.click()
  await expect(page.getByRole('menuitemcheckbox', { name: 'Calls itself' })).toHaveAttribute('aria-checked', 'true')
  await page.getByRole('menuitemcheckbox', { name: 'Nothing said' }).click()
  await expect.poll(() => signs(page)).toEqual([])
  expect(errors).toEqual([])
})

test('the row "Loop" shows each kind with the ring of the bar’s row and "Nothing said" with no picture, in the side panel and in the dialog of the loop’s options', async ({ page }) => {
  const errors = await openTinyKept(page, 'app=basic&mode=2d')
  await pullBackOntoClient(page)
  await page.getByRole('button', { name: 'Loop', exact: true }).click()
  const [whileRing, callsRing] = await rings(page.getByRole('menuitemcheckbox'))
  await page.keyboard.press('Escape')
  expect(whileRing, 'the bar’s row of each kind has a ring of its own').not.toBeNull()
  expect(callsRing).not.toBeNull()
  expect(callsRing).not.toBe(whileRing)

  /** The row "Loop" of a part of the page: its open list has the three rings, and the closed row the ring of what the loop says. */
  const shows = async (where: Locator, says: 'Nothing said' | 'Calls itself'): Promise<void> => {
    const row = where.getByRole('combobox', { name: /^Loop / })
    await expect(row).toHaveText(says)
    expect(await rings(row)).toEqual([says === 'Calls itself' ? callsRing : null])
    await row.click()
    const options = page.getByRole('option')
    await expect(options).toHaveText(['While … is true', 'Calls itself', 'Nothing said'])
    expect(await rings(options)).toEqual([whileRing, callsRing, null])
    // The empty choice has no picture of any kind beside its words: the tick of the row in force is the list's own.
    expect(await options.last().locator(':scope > .k-icon').count()).toBe(0)
  }

  const panel = page.getByTestId('inspector')
  await shows(panel, 'Nothing said')
  await page.getByRole('option', { name: 'Calls itself' }).click()
  await expect.poll(() => signs(page)).toMatchObject([wears('recursive')])
  await shows(panel, 'Calls itself')
  await page.keyboard.press('Escape')

  // The same row in the dialog of the loop's options: Enter on the selected loop, the tab "Look".
  await page.getByTestId('stage').focus()
  await page.keyboard.press('Enter')
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('tab', { name: 'Look' }).click()
  await shows(dialog, 'Calls itself')
  expect(errors).toEqual([])
})

test('the row "Loop" in the side panel of a selected loop lays what the bar’s button lays: "Calls itself" puts the sign on the stage and ticks the bar’s row, and one undo takes the sign off', async ({ page }) => {
  const errors = await openTinyKept(page, 'app=basic&mode=2d')
  await pullBackOntoClient(page)
  // The field is named by its label and what it reads: "Loop Nothing said".
  const row = page.getByRole('combobox', { name: /^Loop / })
  await expect(row).toHaveText('Nothing said')
  await row.click()
  await expect(page.getByRole('option')).toHaveText(['While … is true', 'Calls itself', 'Nothing said'])
  await page.getByRole('option', { name: 'Calls itself' }).click()
  await expect.poll(() => signs(page)).toMatchObject([wears('recursive')])
  await expect(row).toHaveText('Calls itself')

  await page.getByRole('button', { name: 'Loop', exact: true }).click()
  await expect(page.getByRole('menuitemcheckbox', { name: 'Calls itself' })).toHaveAttribute('aria-checked', 'true')
  await page.keyboard.press('Escape')

  await page.keyboard.press('ControlOrMeta+z')
  await expect.poll(() => signs(page)).toEqual([])
  await expect(row).toHaveText('Nothing said')
  expect(errors).toEqual([])
})
