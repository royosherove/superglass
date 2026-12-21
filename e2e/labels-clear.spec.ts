import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import type { Object3D } from 'three'
import { nodeCount, openApp, viewAtRest } from './helpers.ts'

/*
 * Where the labels of a drawing face the camera, a text stands up out of its footprint and the words of a
 * sticky note float on a tag over the note. A readable name (the name drawn larger where it would be too small
 * to read) keeps clear of those words where they are drawn, not of the ground under them.
 *
 * The drawing is laid from numbers by the store, in the 3D view: a box behind a text of large words, so that
 * the box's label stands over the standing text and its readable name has its first place among those words; a
 * box behind a small note, its label over the note's tag; a box with a label of three typed lines behind a
 * second text; and a box that stands on a large note. The view is zoomed out by the
 * key until the names are the small readable ones. Where the words of a text or a note are drawn is read off
 * the scene (the block of the words and the plates of the tag behind them); what the names keep clear of is
 * read from the page's own record (the group `shape-names` and its plates, src/scene/names/ShapeNames.tsx).
 */

test.use({ viewport: { width: 1280, height: 720 } })

type Box = { x: number; y: number; width: number; height: number }
type Name = { place: string; box: Box }
type Seen = { small: number; names: Array<Name | null>; before: Box[]; shapes: Array<{ id: string; box: Box }> }

/** The shapes of the drawing, in the units of the drawing. `on`: what a row of this file calls the shape. */
const LAID = [
  { on: 'ledger', kind: 'text', label: 'Ledger of the week', x: 0, z: 0, size: { width: 260, depth: 30, height: 1 }, fontSize: 44 },
  { on: 'clerk', kind: 'box', label: 'Clerk', x: 0, z: -78, size: { width: 110, depth: 50 } },
  { on: 'memo', kind: 'note', label: 'Ask Mira', x: -460, z: 0, size: { width: 120, depth: 44 } },
  { on: 'porter', kind: 'box', label: 'Porter', x: -460, z: -82, size: { width: 110, depth: 50 } },
  { on: 'rota', kind: 'text', label: 'Rota of May', x: 460, z: 0, size: { width: 220, depth: 36 }, fontSize: 30 },
  { on: 'intake', kind: 'box', label: 'Intake\nsorts the mail\nby urgency', x: 460, z: -78, size: { width: 130, depth: 50 } },
  { on: 'store', kind: 'note', label: 'Store room', x: 0, z: 330, size: { width: 420, depth: 240 } },
  { on: 'keeper', kind: 'box', label: 'Keeper', x: 40, z: 350, size: { width: 110, depth: 50 } },
] as const
type On = (typeof LAID)[number]['on']
/** The boxes: the shapes that have a name. */
const NAMED: readonly On[] = ['clerk', 'porter', 'intake', 'keeper']
/** The texts and notes, each with the words that the scene draws for it. */
const WORDS: ReadonlyArray<{ on: On; label: string }> = LAID.filter((each) => each.kind !== 'box').map(({ on, label }) => ({ on, label }))

/** Lays the drawing in an empty diagram and answers the id of each shape. */
const layDrawing = (page: Page, floating: boolean): Promise<Record<On, string>> =>
  page.evaluate(
    ([laid, floats]) => {
      const { useDoc, runCommand } = window.__app
      const layerId = useDoc.getState().doc.layers[0].id
      useDoc.getState().updateSettings({ labelMode: floats ? 'billboard' : 'flat' })
      const ids = Object.fromEntries(laid.map((each) => [each.on, useDoc.getState().addNode({ kind: each.kind, layerId, x: each.x, z: each.z, label: each.label, size: each.size, ...('fontSize' in each && { style: { fontSize: each.fontSize } }) })]))
      runCommand('view.fit')
      return ids as Record<On, string>
    },
    [LAID, floating] as const,
  )

/** What the page records of the names: how many are small, each asked name where it is whole (null where it does not show or still fades), what stands before every name, and the shapes. */
const seen = (page: Page, ids: readonly string[]): Promise<Seen> =>
  page.evaluate((asked) => {
    const group = window.__app.bridge.root!.scene.getObjectByName('shape-names')
    const names = asked.map((id) => {
      const plate = group?.getObjectByName(`name:${id}`)
      return plate?.visible && plate.userData.box && plate.userData.shown >= 1 ? { place: plate.userData.place as string, box: plate.userData.box as Box } : null
    })
    return { small: Number(group?.userData.small ?? 0), names, before: [...((group?.userData.before as Box[] | undefined) ?? [])], shapes: [...((group?.userData.shapes as Array<{ id: string; box: Box }> | undefined) ?? [])] }
  }, ids)

/**
 * Where the words of a text or a note are drawn, in pixels of the stage: the block of the words as the scene
 * has laid them out and, where they are on a tag, the plates of the tag. Null until the scene has laid them out.
 */
const wordsDrawn = (page: Page, id: string, label: string): Promise<Box | null> =>
  page.evaluate(
    ([id, label]) => {
      const { camera, scene, size } = window.__app.bridge.root!
      type Part = Object3D & { text?: unknown; isMesh?: boolean; textRenderInfo?: { blockBounds: number[] } | null; geometry?: { type: string; boundingBox: { min: { x: number; y: number }; max: { x: number; y: number } } | null; computeBoundingBox(): void } }
      let west = Infinity
      let north = Infinity
      let east = -Infinity
      let south = -Infinity
      const take = (part: Part, [left, bottom, right, top]: number[]): void => {
        for (const [x, y] of [
          [left, bottom],
          [right, bottom],
          [right, top],
          [left, top],
        ]) {
          const at = part.position.clone().set(x, y, 0).applyMatrix4(part.matrixWorld).project(camera)
          const px = (at.x * 0.5 + 0.5) * size.width
          const py = (0.5 - at.y * 0.5) * size.height
          west = Math.min(west, px)
          east = Math.max(east, px)
          north = Math.min(north, py)
          south = Math.max(south, py)
        }
      }
      scene.getObjectByName(`node:${id}`)?.traverse((object: Object3D) => {
        const words = object as Part
        if (words.text !== label || !words.textRenderInfo) return
        take(words, words.textRenderInfo.blockBounds)
        // The plates of a tag stand beside the words, or beside the group that holds them.
        for (const group of [words.parent, words.parent?.parent]) {
          for (const plate of (group?.children ?? []) as Part[]) {
            if (!plate.isMesh || plate.geometry?.type !== 'ShapeGeometry') continue
            plate.geometry.computeBoundingBox()
            const { min, max } = plate.geometry.boundingBox!
            take(plate, [min.x, min.y, max.x, max.y])
          }
        }
      })
      return Number.isFinite(west) ? { x: west, y: north, width: east - west, height: south - north } : null
    },
    [id, label] as const,
  )

/** True where two boxes come nearer than `air` pixels. */
const near = (a: Box, b: Box, air: number): boolean => a.x < b.x + b.width + air && b.x < a.x + a.width + air && a.y < b.y + b.height + air && b.y < a.y + a.height + air
/** True where each edge of one box is within `by` pixels of the same edge of the other. */
const sameWithin = (a: Box, b: Box, by: number): boolean => Math.abs(a.x - b.x) <= by && Math.abs(a.y - b.y) <= by && Math.abs(a.x + a.width - b.x - b.width) <= by && Math.abs(a.y + a.height - b.y - b.height) <= by

/** Nothing selected, the pointer off the shapes, the view at rest. */
async function leftAlone(page: Page): Promise<void> {
  await page.evaluate(() => window.__app.useUI.getState().clearSelection())
  const stage = await page.evaluate(() => {
    const box = window.__app.bridge.root!.gl.domElement.getBoundingClientRect()
    return { x: box.x, y: box.y, width: box.width, height: box.height }
  })
  await page.mouse.move(stage.x + stage.width * 0.5, stage.y + stage.height * 0.04, { steps: 4 })
  await viewAtRest(page)
}

/** An empty diagram in the 3D view with the drawing laid in it, zoomed out by the key until every box wears a small readable name. */
async function drawingWithSmallNames(page: Page, floating: boolean): Promise<{ errors: string[]; ids: Record<On, string> }> {
  const errors = await openApp(page, 'sample=tiny&mode=3d&theme=dark')
  await page.evaluate(() => window.__app.runCommand('file.new'))
  await expect.poll(() => nodeCount(page)).toBe(0)
  const ids = await layDrawing(page, floating)
  let small = false
  for (let presses = 0; presses <= 8 && !small; presses++) {
    await leftAlone(page)
    small = await expect
      .poll(async () => (await seen(page, [])).small, { timeout: 1500 })
      .toBe(NAMED.length)
      .then(
        () => true,
        () => false,
      )
    if (!small) await page.keyboard.press('-')
  }
  expect(small, 'the names of the boxes are the small readable ones').toBe(true)
  await leftAlone(page)
  return { errors, ids }
}

test('labels that face the camera: the readable names keep clear of a standing text and of the tag of a note where their words are drawn', async ({ page }) => {
  const { errors, ids } = await drawingWithSmallNames(page, true)
  const named = NAMED.map((on) => ids[on])
  const now = await seen(page, named)
  for (const { on, label } of WORDS) {
    const drawn = (await wordsDrawn(page, ids[on], label))!
    expect(drawn, `the words of ${on} are drawn`).not.toBeNull()
    const ground = now.shapes.find((shape) => shape.id === ids[on])!.box
    // No name comes nearer than 2 pixels to them, but for the name of the box that stands on the large note.
    NAMED.forEach((box, at) => {
      const name = now.names[at]
      if (name && !(on === 'store' && box === 'keeper')) expect(near(name.box, drawn, 2), `the name of ${box} (${name.place}) keeps 2 pixels from the words of ${on}`).toBe(false)
    })
    // The words stand over their ground: the box that stands before the names is theirs, and the ground's is not among them.
    expect(sameWithin(drawn, ground, 3), `the words of ${on} stand out of its footprint`).toBe(false)
    expect(now.before.some((box) => sameWithin(box, drawn, 2)), `what stands before the names holds the words of ${on} where they are drawn`).toBe(true)
    expect(now.before.some((box) => sameWithin(box, ground, 0.01)), `what stands before the names holds no footprint of ${on}`).toBe(false)
  }
  // The box on the large note is named all the same.
  expect(now.names[NAMED.indexOf('keeper')], 'the box that stands on a note has its name').not.toBeNull()
  expect(errors).toEqual([])
})

test('labels that lie flat: the readable names keep clear of the footprint of each text and note, as they did', async ({ page }) => {
  const { errors, ids } = await drawingWithSmallNames(page, false)
  const now = await seen(page, [])
  const grounds = WORDS.map(({ on }) => now.shapes.find((shape) => shape.id === ids[on])!.box)
  expect(now.before.slice(-grounds.length)).toEqual(grounds)
  expect(errors).toEqual([])
})
