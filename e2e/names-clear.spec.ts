import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { nodeCount, openApp, shapeOnPage, viewAtRest } from './helpers.ts'

/*
 * A readable name (the name drawn larger where it would be too small to read) stands clear of a sticky note.
 *
 * The drawing is laid from numbers by the store: three shapes in a row, each with its name under it, far enough
 * apart that every name shows. The view is zoomed out by the key until the names are the small readable ones.
 * Then a sticky note is laid where the middle name stands, beside the middle of its shape, so that it reaches
 * that name alone. Each name is read from the page's own record (the group `shape-names` and its plates, in
 * src/scene/names/ShapeNames.tsx), once the view rests and the name is whole: a name fades in.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const INTERFACES = [
  { where: 'the classic interface', shell: '' },
  { where: 'the simple interface', shell: '&shell=lean' },
]

type Box = { x: number; y: number; width: number; height: number }
type Name = { place: string; box: Box }
type Seen = { names: Array<Name | null>; before: Box[]; shapes: Array<{ id: string; box: Box }> }

/** What the page records of the names: each asked name where it is whole (null where it does not show or still fades), what stands before every name, and the shapes. */
const seen = (page: Page, ids: readonly string[]): Promise<Seen> =>
  page.evaluate((asked) => {
    const group = window.__app.bridge.root!.scene.getObjectByName('shape-names')
    const names = asked.map((id) => {
      const plate = group?.getObjectByName(`name:${id}`)
      return plate?.visible && plate.userData.box && plate.userData.shown >= 1 ? { place: plate.userData.place as string, box: plate.userData.box as Box } : null
    })
    return { names, before: [...((group?.userData.before as Box[] | undefined) ?? [])], shapes: [...((group?.userData.shapes as Array<{ id: string; box: Box }> | undefined) ?? [])] }
  }, ids)

/** True where two boxes come nearer than `air` pixels. */
const near = (a: Box, b: Box, air: number): boolean => a.x < b.x + b.width + air && b.x < a.x + a.width + air && a.y < b.y + b.height + air && b.y < a.y + a.height + air

/** Nothing selected, the pointer off the shapes, the view at rest. */
async function leftAlone(page: Page): Promise<void> {
  await page.evaluate(() => window.__app.useUI.getState().clearSelection())
  const stage = await page.evaluate(() => {
    const box = window.__app.bridge.root!.gl.domElement.getBoundingClientRect()
    return { x: box.x, y: box.y, width: box.width, height: box.height }
  })
  await page.mouse.move(stage.x + stage.width * 0.5, stage.y + stage.height * 0.12, { steps: 4 })
  await viewAtRest(page)
}

for (const { where, shell } of INTERFACES) {
  test(`${where}: a readable name stands clear of a sticky note that is laid where the name stood, and every other name stays where it stood`, async ({ page }) => {
    const errors = await openApp(page, `sample=tiny&mode=2d&theme=dark${shell}`)
    await page.evaluate(() => window.__app.runCommand('file.new'))
    await expect.poll(() => nodeCount(page)).toBe(0)
    const ids = await page.evaluate(() => {
      const { useDoc, runCommand } = window.__app
      const layer = useDoc.getState().doc.layers[0].id
      const made = ['Left shape', 'Middle shape', 'Right shape'].map((label, at) => useDoc.getState().addNode({ concept: 'agent', layerId: layer, x: (at - 1) * 420, z: 0, label }))
      runCommand('view.fit')
      return made
    })
    // Zoomed out by the key until the three names are the small readable ones.
    let small = false
    for (let presses = 0; presses <= 6 && !small; presses++) {
      await leftAlone(page)
      small = await expect
        .poll(async () => (await seen(page, ids)).names.every((name) => name !== null), { timeout: 1500 })
        .toBe(true)
        .then(
          () => true,
          () => false,
        )
      if (!small) await page.keyboard.press('-')
    }
    expect(small, 'the three names are the small readable ones').toBe(true)
    const first = await seen(page, ids)
    const [, middle] = first.names as Name[]

    // A sticky note where the middle name stands: its top edge just under the shape, its middle to the right of the shape's.
    const note = await page.evaluate((shape) => {
      const { useDoc } = window.__app
      const { position, size, layerId } = useDoc.getState().doc.nodes[shape]
      return useDoc.getState().addNode({ kind: 'note', layerId, x: position.x + 60, z: position.z + size.depth / 2 + 8 + 75 })
    }, ids[1])
    await leftAlone(page)
    const noteBox = async (): Promise<Box | undefined> => (await seen(page, ids)).shapes.find((shape) => shape.id === note)?.box
    await expect.poll(noteBox).toBeDefined()
    const laid = (await noteBox())!
    expect(near(middle.box, laid, 0), 'the note is laid on the place the middle name had').toBe(true)

    // The note's box is one more box of what stands before every name, and nothing else of it changed.
    await expect.poll(async () => (await seen(page, ids)).before).toEqual([...first.before, laid])
    // The middle name is whole at another place or does not show; the two others stand where they stood.
    await expect
      .poll(async () => {
        const now = await seen(page, ids)
        return now.names[1] === null || now.names[1].place !== middle.place
      })
      .toBe(true)
    await viewAtRest(page)
    await expect.poll(async () => [(await seen(page, ids)).names[0], (await seen(page, ids)).names[2]]).toEqual([first.names[0], first.names[2]])
    const after = await seen(page, [...ids, note])
    for (const name of after.names) if (name) expect(near(name.box, laid, 2), `the name ${name.place} its shape keeps 2 pixels from the note`).toBe(false)
    // The note's words are its own: it has no readable name.
    expect(after.names[3]).toBeNull()

    // The note is deleted by its key: what stands before every name is what it was.
    const at = await shapeOnPage(page, note)
    await page.mouse.click(at.x, at.y)
    await expect.poll(() => page.evaluate(() => window.__app.useUI.getState().selection.nodeIds)).toEqual([note])
    await page.keyboard.press('Delete')
    await expect.poll(() => nodeCount(page)).toBe(3)
    await leftAlone(page)
    await expect.poll(async () => (await seen(page, ids)).before).toEqual(first.before)
    expect(errors).toEqual([])
  })
}
