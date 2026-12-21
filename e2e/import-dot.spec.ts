import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { letGo, openByKeys, said, tabs } from './fileKit.ts'
import { openApp, viewAtRest } from './helpers.ts'

test.use({ viewport: { width: 1280, height: 720 } })

/*
 * A DOT file of Graphviz opens as a new diagram: let go on the drawing, or chosen in File, Open diagram. The
 * files are made here, a few lines each, and handed to the element under a point of the stage, as a drag hands
 * them.
 */

/** Three nodes, one of them in a cluster and one a record, and two edges. */
const PLAN = 'digraph {\n  intake [label="Intake"];\n  subgraph cluster_work { label="Work"; build [shape=box, label="Build"]; }\n  ship [shape=record, label="{Ship|by sea}"];\n  intake -> build -> ship;\n}\n'
const PLAN_LABELS = ['Build', 'Intake', 'Ship\nby sea', 'Work']
/** One node more than a diagram that the app lays out may hold. */
const MOST = 1_000
const TOO_MANY = `digraph {\n${Array.from({ length: MOST + 1 }, (_, at) => `  n${at};`).join('\n')}\n}\n`

/** Three boxes that say where they stand, in points with y upward, and their sides in inches; no cluster. */
const PLACED = 'digraph {\n  north [shape=box, pos="100,200", width="1", height="0.5"];\n  west [shape=box, pos="0,0", width="1", height="0.5"];\n  east [shape=box, pos="200,0", width="1", height="0.5"];\n  north -> west -> east;\n}\n'
/** Where the three stand in the diagram, round the middle of the whole drawing, and how large: two units to a point. */
const PLACED_STANDS = [
  ['north', 0, -200, 144, 72],
  ['west', -200, 200, 144, 72],
  ['east', 200, 200, 144, 72],
]

/** Two boxes that say where they stand and a cluster that says its own box round the first of them, in points with y upward. */
const BOXED = 'digraph {\n  subgraph cluster_hall { label="Hall"; bb="0,50,200,150"; desk [shape=box, pos="100,100", width="1", height="0.5"]; }\n  gate [shape=box, pos="400,100", width="1", height="0.5"];\n  desk -> gate;\n}\n'
/** Where the two and the zone of the cluster stand in the diagram, with their kinds: the zone at its box, after the shapes. */
const BOXED_STANDS = [
  ['box', 'desk', -236, 0, 144, 72],
  ['box', 'gate', 364, 0, 144, 72],
  ['zone', 'Hall', -236, 0, 400, 200],
]

const opened = (file: string): string => `Opened “${file}” as a new diagram, laid out by Superglass in its own colours. Left out: 1 record or table, now a box with its words. The DOT file stays as it is.`

/** What the drawing in front holds, as the page tells it: its labels in the order of the letters, its connectors and the files that it keeps. */
const onStage = (page: Page) =>
  page.evaluate(() => {
    const { doc, dirty } = window.__app.useDoc.getState()
    const labels = Object.values(doc.nodes as Record<string, { label: string }>).map((node) => node.label)
    const kept = Object.values((doc.files ?? {}) as Record<string, { name: string }>).map((entry) => entry.name)
    return { name: doc.name as string, labels: labels.sort(), connectors: Object.keys(doc.edges).length, kept, unsaved: dirty as boolean }
  })

for (const [ui, shell] of [
  ['the classic UI', 'full'],
  ['the simple UI', 'lean'],
] as const) {
  test(`in ${ui} a DOT file that is let go on the drawing opens as a new diagram in its own tab, with Alt held it is kept as a file, and File, Open diagram opens it too`, async ({ page }) => {
    const errors = await openApp(page, `sample=tiny&mode=2d&shell=${shell}`)
    await viewAtRest(page)
    const first = await onStage(page)

    await letGo(page, [{ name: 'plan.gv', text: PLAN }])
    await expect(said(page, shell, 'plan.gv')).toContainText(opened('plan.gv'), { timeout: 60_000 })
    const plan = { name: 'plan', labels: PLAN_LABELS, connectors: 2, kept: [], unsaved: true }
    await expect.poll(() => onStage(page), { timeout: 60_000 }).toEqual(plan)
    expect(await tabs(page)).toEqual([first.name, 'plan*'])
    // Nothing was asked on the way: no dialog stands.
    await expect(page.locator('[role="dialog"], [role="alertdialog"]')).toHaveCount(0)

    // With Alt held the file is kept in the drawing in front as a file, and no tab is added.
    await letGo(page, [{ name: 'kept.gv', text: PLAN }], true)
    await expect.poll(async () => (await onStage(page)).kept, { timeout: 60_000 }).toEqual(['kept.gv'])
    expect((await onStage(page)).connectors).toBe(2)
    expect(await tabs(page)).toEqual([first.name, 'plan*'])

    // File, Open diagram opens the same text under another name, in a tab of its own.
    await openByKeys(page, 'second.dot', PLAN)
    await expect.poll(() => onStage(page), { timeout: 60_000 }).toEqual({ ...plan, name: 'second' })
    expect((await tabs(page)).toSorted()).toEqual([first.name, 'plan', 'second*'].toSorted())

    // The command that opens a diagram is found by typing the name of the tool.
    const title = await page.evaluate(() => (window.__app.allCommands() as Array<{ id: string; title: string }>).find((one) => one.id === 'file.open')!.title)
    await viewAtRest(page)
    await page.keyboard.press('ControlOrMeta+k')
    await page.keyboard.type('graphviz')
    await expect(page.locator('.palette__rows [role="option"][data-command="file.open"]')).toContainText(title, { timeout: 60_000 })
    await page.keyboard.press('Escape')
    expect(errors).toEqual([])
  })
}

test('a DOT file with one node more than is opened is kept as a file where it is let go, with the sentence that counts its nodes, and no tab is added', async ({ page }) => {
  const errors = await openApp(page, 'sample=tiny&mode=2d&shell=full')
  await viewAtRest(page)
  const first = await onStage(page)

  await letGo(page, [{ name: 'big.gv', text: TOO_MANY }])
  await expect(said(page, 'full', 'big.gv')).toContainText('It holds 1,001 shapes and zones together, and 1,000 is the most that is opened, so it was kept as a file.', { timeout: 60_000 })
  await expect.poll(async () => (await onStage(page)).kept, { timeout: 60_000 }).toEqual(['big.gv'])
  expect((await onStage(page)).name).toBe(first.name)
  expect(await tabs(page)).toHaveLength(1)
  expect(errors).toEqual([])
})

test('a DOT file whose nodes say where they stand opens with its shapes there, at the sizes of the file, and is not said to be laid out', async ({ page }) => {
  const errors = await openApp(page, 'sample=tiny&mode=2d&shell=full')
  await viewAtRest(page)

  await letGo(page, [{ name: 'placed.gv', text: PLACED }])
  await expect(said(page, 'full', 'placed.gv')).toHaveText(/^Opened “placed.gv” as a new diagram, in \S+ own colours\. The DOT file stays as it is\.$/, { timeout: 60_000 })
  const stands = () =>
    page.evaluate(() => {
      const shapes = Object.values(window.__app.useDoc.getState().doc.nodes as Record<string, { label: string; position: { x: number; z: number }; size: { width: number; depth: number } }>)
      return shapes.map((shape) => [shape.label, shape.position.x, shape.position.z, shape.size.width, shape.size.depth])
    })
  await expect.poll(stands, { timeout: 60_000 }).toEqual(PLACED_STANDS)
  expect((await onStage(page)).connectors).toBe(2)
  expect(errors).toEqual([])
})

test('a DOT file that places its nodes and holds a cluster with a box of its own opens with a zone at that box, beside its shapes', async ({ page }) => {
  const errors = await openApp(page, 'sample=tiny&mode=2d&shell=full')
  await viewAtRest(page)

  await letGo(page, [{ name: 'boxed.gv', text: BOXED }])
  await expect(said(page, 'full', 'boxed.gv')).toHaveText(/^Opened “boxed.gv” as a new diagram, in \S+ own colours\. The DOT file stays as it is\.$/, { timeout: 60_000 })
  const stands = () =>
    page.evaluate(() => {
      const shapes = Object.values(window.__app.useDoc.getState().doc.nodes as Record<string, { kind: string; label: string; position: { x: number; z: number }; size: { width: number; depth: number } }>)
      return shapes.map((shape) => [shape.kind, shape.label, shape.position.x, shape.position.z, shape.size.width, shape.size.depth])
    })
  await expect.poll(stands, { timeout: 60_000 }).toEqual(BOXED_STANDS)
  expect((await onStage(page)).connectors).toBe(1)
  expect(errors).toEqual([])
})
