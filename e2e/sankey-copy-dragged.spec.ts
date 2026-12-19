import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp, shapeOnPage, viewAtRest } from './helpers.ts'

/**
 * Bars dragged with Alt, with the bands between them, are a second Sankey that stands where the drag let it go:
 * its frame and its bars are as far from the first as the drag went, the first stays as it was, and one Undo
 * takes the copy back.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const TAB = String.fromCodePoint(0x09)
const BUDGET = [
  ['Salary', 'Budget', 80],
  ['Other', 'Budget', 20],
  ['Budget', 'Rent', 30],
  ['Budget', 'Food', 10],
  ['Budget', 'Travel', 15],
]
const tableOf = (rows: ReadonlyArray<ReadonlyArray<string | number>>): string => rows.map((row) => row.join(TAB)).join('\n')

async function paste(page: Page, text: string): Promise<void> {
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.evaluate((plain) => navigator.clipboard.writeText(plain), text)
  await page.keyboard.press('ControlOrMeta+v')
}

type At = { x: number; z: number }
/** What these cases read of the drawing of the page. */
interface Drawn {
  nodes: Record<string, { id: string; label: string; position: At }>
  edges: Record<string, { sankey?: string; source: { nodeId: string }; target: { nodeId: string } }>
}

/** The module of the app that reads the Sankeys of a drawing, as the page of the development server names it. */
const MODEL = '/src/model/sankey.ts'

interface Stands {
  /** The corner of the frame of each Sankey, by its id. */
  frames: Record<string, At>
  /** The middle of each bar, by its Sankey and its name. */
  bars: Record<string, At>
  shapes: number
}

/** Where the Sankeys of the drawing and their bars stand. */
const stands = (page: Page): Promise<Stands> =>
  page.evaluate(async (model) => {
    const { sankeysOf } = await import(model)
    const doc = window.__app.useDoc.getState().doc as Drawn
    const bars: Record<string, At> = {}
    for (const edge of Object.values(doc.edges)) {
      if (edge.sankey === undefined) continue
      for (const end of [edge.source.nodeId, edge.target.nodeId]) bars[`${edge.sankey} ${doc.nodes[end].label}`] = { ...doc.nodes[end].position }
    }
    const frames = Object.fromEntries((sankeysOf(doc) as Array<{ id: string; at: At }>).map(({ id, at }) => [id, { ...at }]))
    return { frames, bars, shapes: Object.keys(doc.nodes).length }
  }, MODEL)

const between = (from: At, to: At): At => ({ x: Math.round((to.x - from.x) * 100) / 100, z: Math.round((to.z - from.z) * 100) / 100 })

test('bars dragged with Alt are a second Sankey where the drag let go, and one Undo takes it back', async ({ page }) => {
  await openApp(page, 'sample=tiny&mode=2d')
  await paste(page, tableOf(BUDGET))
  await expect(page.getByText('Made a Sankey from 5 rows.')).toBeVisible()
  await viewAtRest(page)
  const before = await stands(page)
  const budget = await page.evaluate(() => Object.values((window.__app.useDoc.getState().doc as Drawn).nodes).find((node) => node.label === 'Budget')!.id)
  const from = await shapeOnPage(page, budget)

  await page.keyboard.down('Alt')
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  for (let step = 1; step <= 4; step += 1) await page.mouse.move(from.x + 55 * step, from.y + 45 * step)
  await page.mouse.up()
  await page.keyboard.up('Alt')
  await viewAtRest(page)

  const after = await stands(page)
  expect(Object.keys(after.frames)).toEqual(['sk1', 'sk2'])
  const went = between(after.frames.sk1, after.frames.sk2)
  expect(Math.abs(went.x)).toBeGreaterThan(50)
  expect(Math.abs(went.z)).toBeGreaterThan(50)
  for (const name of ['Salary', 'Other', 'Budget', 'Rent', 'Food', 'Travel']) {
    expect(between(after.bars[`sk1 ${name}`], after.bars[`sk2 ${name}`]), name).toEqual(went)
    expect(after.bars[`sk1 ${name}`], name).toEqual(before.bars[`sk1 ${name}`])
  }
  expect(after.frames.sk1).toEqual(before.frames.sk1)
  if (process.env.LOOK_OUT) await page.screenshot({ path: `${process.env.LOOK_OUT}/dragged-with-alt.png` })

  await page.keyboard.press('ControlOrMeta+z')
  expect(await stands(page)).toEqual(before)
})
