import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { nodeCount, openApp, viewAtRest } from './helpers.ts'

/**
 * A table of from, to and amount becomes a Sankey when it is pasted by the key of the page: the text is put on
 * the clipboard of the browser and the paste is the real chord (Command and V on a Mac, Control and V elsewhere).
 * Held: the bands are a mesh for each gap between their columns and none of them is a line, the nine bars and the
 * eight bands are selected, one toast says it, and Undo takes all of it away; in the tilted view every bar is
 * seen, under no bar or card of the page. A text that is no table is a text shape as before, and a table past its
 * bound is a text shape with the reason said. The message of a pasted Sankey offers to paste the text as text
 * instead: taken by the keys through the list of commands, and by the pointer on the button beside the message in
 * each interface, the Sankey goes, the text stands as a text shape, and one Undo leaves the drawing as it stood
 * before the paste.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const TAB = String.fromCodePoint(0x09)
const BUDGET: ReadonlyArray<readonly [string, string, number]> = [
  ['Salary', 'Budget', 80],
  ['Other', 'Budget', 20],
  ['Budget', 'Rent', 30],
  ['Budget', 'Food', 10],
  ['Budget', 'Travel', 15],
  ['Budget', 'Savings', 25],
  ['Budget', 'Fun', 15],
  ['Budget', 'Spending', 5],
]
const tableOf = (rows: ReadonlyArray<readonly [string, string, number]>): string => rows.map((row) => row.join(TAB)).join('\n')
const BARS = [...new Set(BUDGET.flatMap(([from, to]) => [from, to]))].sort()

/** A text put on the clipboard and pasted by its key. */
async function paste(page: Page, text: string): Promise<void> {
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.evaluate((said) => navigator.clipboard.writeText(said), text)
  await page.keyboard.press('ControlOrMeta+v')
}

/** What stands of a Sankey: the meshes of its bands with their count, the names of the selected shapes, the selected connectors, how many of them are mounted as lines, and what is said of a Sankey. */
const standing = (page: Page) =>
  page.evaluate(() => {
    const { bridge, useDoc, useUI } = window.__app
    const scene = bridge.store!.getState().scene
    const { nodes, edges } = useDoc.getState().doc
    const { selection, toasts } = useUI.getState()
    const bands = (selection.edgeIds as string[]).filter((id) => edges[id] !== undefined)
    return {
      meshes: (scene.getObjectByName('sankeys')?.children ?? []).filter((mesh: { name: string }) => mesh.name.startsWith('sankey-bands:')).map((mesh: { name: string; userData: { bands: number } }) => [mesh.name, mesh.userData.bands]),
      bars: (selection.nodeIds as string[]).flatMap((id) => (nodes[id] ? [nodes[id].label as string] : [])).sort(),
      bands: bands.length,
      lines: bands.filter((id) => scene.getObjectByName(`edge:${id}`) !== undefined).length,
      said: (toasts as Array<{ message: string }>).map((toast) => toast.message).filter((message) => message.includes('Sankey')),
    }
  })

const kinds = (page: Page): Promise<string[]> => page.evaluate(() => Object.values(window.__app.useDoc.getState().doc.nodes as Record<string, { kind: string }>).map((node) => node.kind))

test('a pasted table of three columns becomes a Sankey: a mesh for each gap between its columns, its bars and bands selected, one toast, and Undo takes it away', async ({ page }) => {
  await openApp(page, 'sample=tiny&mode=2d')
  const shapes = await nodeCount(page)
  await paste(page, tableOf(BUDGET))
  await expect(page.getByText('Made a Sankey from 8 rows.')).toBeVisible()
  await expect.poll(() => standing(page)).toEqual({ meshes: [['sankey-bands:sk1', 2], ['sankey-bands:sk1:1', 6]], bars: BARS, bands: 8, lines: 0, said: ['Made a Sankey from 8 rows.'] })
  expect(await nodeCount(page)).toBe(shapes + BARS.length)

  await page.keyboard.press('ControlOrMeta+z')
  await expect.poll(() => standing(page)).toMatchObject({ meshes: [], bars: [], bands: 0 })
  expect(await nodeCount(page)).toBe(shapes)
})

test('a Sankey pasted in the tilted view is whole in sight: the middle of every bar is the stage and nothing of the page lies over it', async ({ page }) => {
  await openApp(page, 'sample=tiny&mode=3d&app=basic')
  // A new drawing, as a person begins one: in Basic the view of new shapes is slid and never zoomed, and a Sankey is wider than that.
  await page.evaluate(async (path) => {
    const { createDocument } = await import(path)
    window.__app.useDoc.getState().setDocument(createDocument('Budget'))
  }, '/src/model/defaults.ts')
  await viewAtRest(page)
  await paste(page, tableOf(BUDGET))
  await expect.poll(async () => (await standing(page)).bars).toEqual(BARS)
  await viewAtRest(page)
  const covered = await page.evaluate(() => {
    const { bridge, useDoc, useUI } = window.__app
    const { camera, gl, scene } = bridge.store!.getState()
    const stage = gl.domElement.getBoundingClientRect()
    const { nodes } = useDoc.getState().doc
    return (useUI.getState().selection.nodeIds as string[]).flatMap((id) => {
      const point = scene.getObjectByName(`node:${id}`).position.clone().project(camera)
      const over = document.elementFromPoint(stage.left + ((point.x + 1) / 2) * stage.width, stage.top + ((1 - point.y) / 2) * stage.height)
      return over === gl.domElement ? [] : [nodes[id].label as string]
    })
  })
  expect(covered).toEqual([])
})

test('a pasted text that is no table is a text shape as before, and a table past its bound is a text shape with the reason said', async ({ page }) => {
  await openApp(page, 'sample=tiny&mode=2d')
  const before = await kinds(page)
  await paste(page, 'Salary, Budget and Rent')
  await expect.poll(() => kinds(page)).toEqual([...before, 'text'])
  expect(await standing(page)).toMatchObject({ meshes: [], said: [] })

  await paste(page, tableOf(Array.from({ length: 2001 }, (_, at) => [`From ${at}`, `To ${at}`, 1] as const)))
  await expect(page.getByText('This table is too long for a Sankey (2,000 rows at the most), so it was pasted as text.')).toBeVisible()
  await expect.poll(() => kinds(page)).toEqual([...before, 'text', 'text'])
  expect((await standing(page)).meshes).toEqual([])
})

const ACTION = 'Paste as text instead'
/** The ways to the action that the message of a pasted Sankey offers, each with the address of its page. */
const WAYS: ReadonlyArray<readonly [way: string, query: string, take: (page: Page) => Promise<void>]> = [
  [
    'the keys, through the list of commands',
    'sample=tiny&mode=2d',
    async (page) => {
      await page.keyboard.press('ControlOrMeta+k')
      await page.keyboard.type(ACTION)
      await page.keyboard.press('Enter')
    },
  ],
  ['the pointer, on the button beside the pop-up', 'sample=tiny&mode=2d', (page) => page.locator('.chrome-toast-offer').click()],
  ['the pointer, on the button in the place line of the simple interface', 'sample=tiny&mode=2d&shell=lean', (page) => page.locator('[data-testid="lean-said"] button').click()],
]

for (const [way, query, take] of WAYS) {
  test(`the message of a pasted Sankey offers to paste it as text instead, taken by ${way}: the Sankey goes, the text is a text shape, and Undo leaves the drawing as before the paste`, async ({ page }) => {
    await openApp(page, query)
    const before = await kinds(page)
    await paste(page, tableOf(BUDGET))
    await expect(page.getByRole('button', { name: ACTION })).toBeVisible()
    await take(page)
    await expect.poll(() => kinds(page)).toEqual([...before, 'text'])
    expect(await standing(page)).toMatchObject({ meshes: [], said: [] })
    expect(await page.evaluate(() => Object.values(window.__app.useDoc.getState().doc.nodes as Record<string, { label: string }>).at(-1)?.label)).toBe(tableOf(BUDGET))
    await expect(page.getByRole('button', { name: ACTION })).toHaveCount(0)

    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(() => kinds(page)).toEqual(before)
  })
}
