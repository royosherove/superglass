import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { onPage, openApp, viewAtRest } from './helpers.ts'

/**
 * A shape whose file gives it another size from a later phase on: the first phase draws it in the size it
 * starts with and the later phase in the size of the entry, on the stage and in the SVG of that phase, and its
 * options say so with "Take it back". A made drawing, opened by File, Open diagram, in the view "Phases", in
 * both interfaces, with a real pointer and real keys. What the stage draws is read from the scene: a connector
 * ends where the side of its shape is drawn.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const MADE_FROM = 'sample=ticket-in-three-phases&view=phases&mode=2d'
const INTERFACES = [
  ['the classic UI', ''],
  ['the simple UI', '&shell=lean'],
] as const
/** The names of the first two phases of the made drawing, and of the shape. */
const EARLY = 'First season'
const LATE = 'Second season'
const NAME = 'Sorting desk'
/** How much wider the shape is from the later phase on. */
const WIDER = 48
const RESIZED_LINE = `From “${LATE}” on: resized.`
const TAKE_IT_BACK = 'Take it back'
const UNDO_KEY = process.platform === 'darwin' ? '⌘Z' : 'Ctrl+Z'

type Place = { x: number; z: number }
type Scene = {
  getObjectByName(name: string): { traverse(visit: (child: { geometry?: { attributes?: { instanceStart?: { data: { array: Float32Array } } } } }) => void): void } | undefined
}

const phase = (page: Page, name: string) => page.getByTestId('phase-bar').getByRole('radio', { name, exact: true })
const text = (page: Page) => page.evaluate(() => JSON.stringify(window.__app.useDoc.getState().doc))
const stepsOfUndo = (page: Page) => page.evaluate(() => (window.__app.useDoc.getState() as unknown as { past: unknown[] }).past.length)
const selected = (page: Page) => page.evaluate(() => window.__app.useUI.getState().selection.nodeIds)
/** What the app said since it was last asked: each sentence, and the list is emptied. */
const saidSince = (page: Page) =>
  page.evaluate(() => {
    const said = (window.__app.useUI.getState() as unknown as { toasts: Array<{ message: string }> }).toasts.map((toast) => toast.message)
    window.__app.useUI.setState({ toasts: [] } as never)
    return said
  })

/** The west end of a connector's line as the stage draws it. */
const westEndOf = (page: Page, id: string): Promise<number | null> =>
  page.evaluate((edgeId) => {
    const group = (window.__app.bridge.root!.scene as unknown as Scene).getObjectByName(`edge:${edgeId}`)
    const east: number[] = []
    group?.traverse((child) => {
      const held = child.geometry?.attributes?.instanceStart?.data.array
      for (let at = 0; held && at < held.length; at += 3) east.push(held[at])
    })
    return east.length === 0 ? null : Math.min(...east)
  }, id)

/** The west end of a connector's line as an SVG draws it. */
function westEndInSvg(svg: string, id: string): number {
  const numbers = (new RegExp(`data-id="${id}"[^>]*>\\s*<path d="([^"]*)"`).exec(svg)?.[1].match(/-?\d+(\.\d+)?/g) ?? []).map(Number)
  return Math.min(...numbers.filter((_, at) => at % 2 === 0))
}

async function show(page: Page, name: string): Promise<void> {
  await phase(page, name).click()
  await expect(phase(page, name)).toBeChecked()
  await viewAtRest(page)
}

/** A press on a shape where it is drawn, Enter for its options, and the tab "About it". */
async function openAbout(page: Page, id: string, at: Place): Promise<void> {
  const body = await onPage(page, at)
  await page.mouse.click(body.x, body.y)
  await expect.poll(() => selected(page)).toEqual([id])
  await page.keyboard.press('Enter')
  // The window may still find its place when it is first pressed: the press is made until the tab is the one shown.
  const tab = page.getByRole('dialog').getByRole('tab', { name: 'About it' })
  await expect(async () => {
    await tab.click()
    await expect(tab).toHaveAttribute('aria-selected', 'true', { timeout: 1_000 })
  }).toPass()
}

/**
 * A drawing made from an example with classic shapes: its first two phases and one shape bear names of their
 * own, and the file says that the shape is wider from the second phase on. The shape is one that both phases
 * draw, with a connector that both draw to a shape east of it in its row. Answers the id of the shape, where it
 * stands, how wide the file has it, and the id of that connector.
 */
async function openTheFile(page: Page, query: string): Promise<{ errors: string[]; shape: string; home: Place; width: number; line: string }> {
  const errors = await openApp(page, query)
  const file = await page.evaluate(
    ([early, late, name, wider]) => {
      const store = window.__app.useDoc.getState() as unknown as { setShapeTheme(id: string): void }
      store.setShapeTheme('classic')
      type Marked = { phase?: string; until?: string }
      type Shape = Marked & { id: string; kind: string; label: string; position: { x: number; z: number }; size: { width: number }; later?: unknown }
      type Line = Marked & { id: string; source: { nodeId: string }; target: { nodeId: string }; waypoints?: unknown }
      const doc = JSON.parse(JSON.stringify(window.__app.useDoc.getState().doc)) as { phases: Array<{ id: string; name: string }>; nodes: Record<string, Shape>; edges: Record<string, Line> }
      const [first, second] = doc.phases
      const inBoth = (item: Marked): boolean => (item.phase === undefined || item.phase === first.id) && (item.until === undefined || item.until !== second.id)
      const line = Object.values(doc.edges).find((one) => {
        const [from, to] = [doc.nodes[one.source.nodeId], doc.nodes[one.target.nodeId]]
        return inBoth(one) && inBoth(from) && inBoth(to) && one.waypoints === undefined && from.kind !== 'zone' && from.position.z === to.position.z && from.position.x < to.position.x
      })!
      const shape = doc.nodes[line.source.nodeId]
      first.name = early
      second.name = late
      shape.label = name
      shape.later = [{ from: second.id, size: { width: shape.size.width + wider } }]
      return { text: JSON.stringify({ ...doc, id: 'd_wider_later', name: 'A desk that grows' }), shape: shape.id, home: { ...shape.position }, width: shape.size.width, line: line.id }
    },
    [EARLY, LATE, NAME, WIDER] as const,
  )
  const chooser = page.waitForEvent('filechooser')
  await viewAtRest(page)
  await page.keyboard.press('ControlOrMeta+o')
  await (await chooser).setFiles({ name: 'desk-grows.superglass.json', mimeType: 'application/json', buffer: Buffer.from(file.text) })
  await expect.poll(() => page.evaluate(() => window.__app.useDoc.getState().doc.name), { timeout: 60_000 }).toBe('A desk that grows')
  await expect(page.getByTestId('phase-bar')).toBeVisible()
  await viewAtRest(page)
  return { errors, shape: file.shape, home: file.home, width: file.width, line: file.line }
}

for (const [ui, shell] of INTERFACES) {
  test(`in ${ui} a shape whose file gives it another size from a later phase on is drawn in that size while that phase is shown, in the SVG of that phase too; its options say resized with Take it back, and a press draws it as the phase before does, in one step of Undo`, async ({ page }, testInfo) => {
    const { errors, shape, home, width, line } = await openTheFile(page, `${MADE_FROM}${shell}`)
    const opening = await text(page)
    const options = page.getByRole('dialog')
    const row = options.locator('.ph-later__line')
    const button = options.getByRole('button', { name: TAKE_IT_BACK, exact: true })
    const close = async (): Promise<void> => {
      await page.keyboard.press('Escape')
      await expect(options).toHaveCount(0)
    }
    /** Where the east side of the shape is drawn, in the size of the file and in the size of the entry. */
    const [asFiled, asEntered] = [home.x + width / 2, home.x + (width + WIDER) / 2]
    /** How far the connector starts from where the east side of the shape should be drawn. */
    const offBy = (side: number) => async (): Promise<number> => Math.abs(((await westEndOf(page, line)) ?? Number.POSITIVE_INFINITY) - side)

    // The first phase draws the shape as the file has it; the later phase in the size of the entry. A press on a phase writes nothing.
    await show(page, EARLY)
    await expect.poll(offBy(asFiled)).toBeLessThan(3)
    await openAbout(page, shape, home)
    await expect(row.locator('p')).toHaveText([RESIZED_LINE])
    await page.screenshot({ path: testInfo.outputPath('first-phase.png') })
    await close()
    await show(page, LATE)
    await expect.poll(offBy(asEntered)).toBeLessThan(3)
    expect(await text(page)).toBe(opening)
    const svg = await page.evaluate(async () => (await window.__app.exportApi.exportDiagram('svg', {})).blob.text())
    expect(Math.abs(westEndInSvg(svg, line) - asEntered)).toBeLessThan(3)

    // The options say the row of that phase, to the letter, with its button.
    await openAbout(page, shape, home)
    await expect(row.locator('p')).toHaveText([RESIZED_LINE])
    await expect(button).toBeVisible()
    await page.screenshot({ path: testInfo.outputPath('later-phase.png') })

    // The button, taken by Tab and pressed by Enter: the shape is drawn as the phase before draws it, in one step of Undo.
    await saidSince(page)
    for (let presses = 0; presses < 60 && !(await button.evaluate((el) => el === document.activeElement)); presses++) await page.keyboard.press('Tab')
    await expect(button).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(row).toHaveCount(0)
    expect(await saidSince(page)).toEqual([`${NAME} is the same in every phase again. ${UNDO_KEY} turns it back.`])
    expect(await stepsOfUndo(page)).toBe(1)
    await close()
    await viewAtRest(page)
    await expect.poll(offBy(asFiled)).toBeLessThan(3)

    // One Undo: the later phase draws the shape wide again, the document is the one that was opened, and the row is back.
    await page.keyboard.press('ControlOrMeta+z')
    await viewAtRest(page)
    await expect.poll(offBy(asEntered)).toBeLessThan(3)
    expect(await text(page)).toBe(opening)
    await openAbout(page, shape, home)
    await expect(row.locator('p')).toHaveText([RESIZED_LINE])
    await close()
    expect(errors).toEqual([])
  })
}
