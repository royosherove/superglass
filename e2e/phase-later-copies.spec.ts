import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { drag, lastNodeIds, nodeCount, openApp, shapeOnPage, viewAtRest } from './helpers.ts'

/**
 * A copy of a shape that is another shape from a later phase on. On the example "Ticket to pull request in three
 * phases" with classic shapes, in which a file says that "Review", a reviewer of "Today", is a database from
 * "Pilot" on; opened by File, Open diagram, in the view "Phases", in both interfaces, with a real pointer and
 * real keys. What the stage draws is read from the scene: the body of a shape as the pointer meets it.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const EXAMPLE = 'sample=ticket-in-three-phases&view=phases&mode=2d'
const INTERFACES = [
  ['the classic UI', ''],
  ['the simple UI', '&shell=lean'],
] as const
/** The reviewer of "Today" and the database it is from "Pilot" on, as classic shapes: width and depth. */
const REVIEWER = { width: 64, depth: 72 }
const DATABASE = { width: 120, depth: 120 }
const REDO = process.platform === 'darwin' ? 'Meta+Shift+z' : 'Control+y'

const phase = (page: Page, name: string) => page.getByTestId('phase-bar').getByRole('radio', { name, exact: true })
const text = (page: Page) => page.evaluate(() => JSON.stringify(window.__app.useDoc.getState().doc))
const toasts = (page: Page) => page.evaluate(() => (window.__app.useUI.getState() as unknown as { toasts: Array<{ message: string }> }).toasts.map((toast) => toast.message))

/** What the document says of a shape: its ready-made shape, the phase it comes in with, what it is later, and the whole of it as a text. */
const said = (page: Page, id: string) =>
  page.evaluate((nodeId) => {
    const shape = window.__app.useDoc.getState().doc.nodes[nodeId] as { concept?: string; phase?: string; later?: unknown }
    return { concept: shape.concept ?? null, phase: shape.phase ?? null, later: shape.later ?? null, whole: JSON.stringify(shape) }
  }, id)

interface Drawn {
  children: Array<{ isMesh?: boolean; visible: boolean; scale: { x: number; z: number }; geometry: { boundingBox: { min: Record<'x' | 'z', number>; max: Record<'x' | 'z', number> } | null; computeBoundingBox(): void } }>
}
/** The scene that the stage draws, as far as this case reads it. */
type Scene = { getObjectByName(name: string): Drawn | undefined }

/** The body of a shape as the stage draws it, in the diagram's units: the solid that the pointer meets. Null where the shape is not drawn. */
const body = (page: Page, id: string) =>
  page.evaluate((nodeId) => {
    const group = (window.__app.bridge.root!.scene as unknown as Scene).getObjectByName(`node:${nodeId}`)
    const solid = group?.children.find((child) => child.isMesh && !child.visible)
    if (!solid) return null
    solid.geometry.computeBoundingBox()
    const { min, max } = solid.geometry.boundingBox!
    return { width: Math.round((max.x - min.x) * solid.scale.x), depth: Math.round((max.z - min.z) * solid.scale.z) }
  }, id)

/** Where a place of the open diagram is on the page. */
const onPage = (page: Page, x: number, z: number) =>
  page.evaluate(
    ([east, south]) => {
      const { bridge } = window.__app
      const camera = bridge.root!.camera
      camera.updateMatrixWorld()
      const rect = bridge.root!.gl.domElement.getBoundingClientRect()
      const v = camera.position.clone().set(east, 0, south).project(camera)
      return { x: rect.left + ((v.x + 1) / 2) * rect.width, y: rect.top + ((1 - v.y) / 2) * rect.height }
    },
    [x, z] as const,
  )

/** Opens a drawing from its text by File, Open diagram, and waits until it is the drawing on the stage. */
async function openText(page: Page, file: { text: string; name: string }): Promise<void> {
  const chooser = page.waitForEvent('filechooser')
  await viewAtRest(page)
  await page.keyboard.press('ControlOrMeta+o')
  await (await chooser).setFiles({ name: 'review-later.superglass.json', mimeType: 'application/json', buffer: Buffer.from(file.text) })
  await expect.poll(() => page.evaluate(() => window.__app.useDoc.getState().doc.name), { timeout: 60_000 }).toBe(file.name)
  await expect(page.getByTestId('phase-bar')).toBeVisible()
  await viewAtRest(page)
}

/**
 * The example with classic shapes, in which the file says that "Review" is a database from "Pilot" on, opened
 * by File, Open diagram. Answers the id of "Review", where it stands and the id of "Pilot".
 */
async function openTheFile(page: Page, query: string): Promise<{ errors: string[]; review: string; at: { x: number; z: number }; pilot: string }> {
  const errors = await openApp(page, query)
  const file = await page.evaluate(() => {
    const store = window.__app.useDoc.getState() as unknown as { setShapeTheme(id: string): void }
    store.setShapeTheme('classic')
    const doc = JSON.parse(JSON.stringify(window.__app.useDoc.getState().doc)) as {
      phases: Array<{ id: string; name: string }>
      nodes: Record<string, { id: string; label: string; position: { x: number; z: number }; later?: unknown }>
    }
    const review = Object.values(doc.nodes).find((shape) => shape.label === 'Review')!
    const pilot = doc.phases.find((one) => one.name === 'Pilot')!.id
    review.later = [{ from: pilot, concept: 'database' }]
    return { text: JSON.stringify({ ...doc, id: 'd_review_later', name: 'Review is a database later' }), review: review.id, at: review.position, pilot }
  })
  await openText(page, { text: file.text, name: 'Review is a database later' })
  return { errors, review: file.review, at: file.at, pilot: file.pilot }
}

/** A press on a phase with nothing selected, and the stage at rest after it. */
async function show(page: Page, name: string): Promise<void> {
  await page.keyboard.press('Escape')
  await phase(page, name).click()
  await expect(phase(page, name)).toBeChecked()
  await viewAtRest(page)
}

for (const [ui, shell] of INTERFACES) {
  test(`in ${ui} a copy of a shape that is another shape from the phase shown on is the shape that is drawn, and stays it after the drawing is written and read again`, async ({ page }) => {
    const { errors, review, at, pilot } = await openTheFile(page, `${EXAMPLE}${shell}`)
    await show(page, 'Pilot')
    await expect.poll(() => body(page, review)).toEqual(DATABASE)
    const original = (await said(page, review)).whole
    let shapes = await nodeCount(page)

    /** A press on "Review", which is then the one selected shape. */
    const pressOnReview = async (): Promise<void> => {
      await viewAtRest(page)
      const here = await shapeOnPage(page, review)
      await page.mouse.click(here.x, here.y)
      await expect.poll(() => page.evaluate(() => window.__app.useUI.getState().selection.nodeIds)).toEqual([review])
    }
    /** The three roads of a copy, each to a place of its own beside "Review". */
    const roads: Array<[road: string, copy: () => Promise<void>]> = [
      [
        'a drag with Alt held (Option on a Mac)',
        async () => {
          const from = await shapeOnPage(page, review)
          await page.keyboard.down('Alt')
          await drag(page, from, await onPage(page, at.x, at.z + 220))
          await page.keyboard.up('Alt')
        },
      ],
      [
        'Copy, then Paste',
        async () => {
          await page.keyboard.press('ControlOrMeta+c')
          // Paste lays the copy under the pointer: an empty place of the stage, clear of the bar over "Review".
          const free = await onPage(page, at.x - 260, at.z + 220)
          await page.mouse.move(free.x, free.y)
          await page.keyboard.press('ControlOrMeta+v')
        },
      ],
      ['Duplicate', () => page.keyboard.press('ControlOrMeta+d')],
    ]
    const copies: string[] = []
    for (const [road, copy] of roads) {
      await test.step(road, async () => {
        await pressOnReview()
        await copy()
        await expect.poll(() => nodeCount(page)).toBe(shapes + 1)
        const [made] = await lastNodeIds(page, 1)
        // The copy is the shape that is drawn: a database that comes in with "Pilot" and changes no more.
        await expect.poll(() => body(page, made)).toEqual(DATABASE)
        expect(await said(page, made)).toMatchObject({ concept: 'database', phase: pilot, later: null })
        expect((await said(page, review)).whole).toBe(original)
        await expect.poll(() => body(page, review)).toEqual(DATABASE)
        // One Undo takes the copy away, and Redo lays it again.
        await page.keyboard.press('ControlOrMeta+z')
        await expect.poll(() => nodeCount(page)).toBe(shapes)
        await page.keyboard.press(REDO)
        await expect.poll(() => nodeCount(page)).toBe(shapes + 1)
        expect((await lastNodeIds(page, 1))[0]).toBe(made)
        copies.push(made)
        shapes += 1
      })
    }

    await show(page, 'Today')
    await expect.poll(() => body(page, review)).toEqual(REVIEWER)
    for (const copy of copies) await expect.poll(() => body(page, copy)).toBeNull()

    // With "All phases at once" a copy keeps what its original says: a reviewer that is a database from "Pilot" on.
    await page.keyboard.press('Escape')
    await page.getByTestId('phase-all').click()
    await pressOnReview()
    await page.keyboard.press('ControlOrMeta+d')
    await expect.poll(() => nodeCount(page)).toBe(shapes + 1)
    const [whole] = await lastNodeIds(page, 1)
    expect(await said(page, whole)).toMatchObject({ phase: null, later: [{ from: pilot, concept: 'database' }] })
    for (const [name, drawn] of [['Today', REVIEWER], ['Pilot', DATABASE], ['Scale', DATABASE]] as const) {
      await show(page, name)
      await expect.poll(() => body(page, review)).toEqual(drawn)
      await expect.poll(() => body(page, whole)).toEqual(drawn)
    }

    // Written and opened again, it is the same drawing, and the app repaired nothing.
    const written = JSON.parse(await text(page)) as { nodes: unknown }
    await openText(page, { text: JSON.stringify({ ...written, id: 'd_review_later_again', name: 'Review is a database later, again' }), name: 'Review is a database later, again' })
    expect((JSON.parse(await text(page)) as { nodes: unknown }).nodes).toEqual(written.nodes)
    expect((await toasts(page)).filter((message) => /repaired/.test(message))).toEqual([])
    expect(await nodeCount(page)).toBe(shapes + 1)
    await show(page, 'Pilot')
    for (const copy of [...copies, whole, review]) await expect.poll(() => body(page, copy)).toEqual(DATABASE)
    expect(errors).toEqual([])
  })
}
