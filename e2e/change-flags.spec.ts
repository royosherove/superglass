import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { drag, nodePosition, openApp, viewAtRest } from './helpers.ts'

/**
 * The flag on a shape that somebody else changed, in a real browser: it comes with the change, stands over
 * the north edge of its shape, goes when the person clicks the shape or clears the flags, and all flags are
 * drawn at the cost of one. No server stands behind these cases: a change is laid as the link to the workspace
 * lays it, the two versions of the drawing through the page's door for changes of others
 * (`window.__app.changeFlags`), by the name of an agent, and the newer one onto the stage.
 */

/** A flag on the page, in pixels of the stage: its room, and where in it the foot of its pole is. */
const ROOM = { width: 40, height: 48 }
const POLE_FOOT = { x: 8, y: 46 }
/** The most flags that are drawn at once. */
const MOST_FLAGS = 60

interface Drawn {
  shape: string
  box: { x: number; y: number; width: number; height: number } | null
}

interface Shape {
  id: string
  label: string
  position: { x: number; z: number }
  size: { width: number; depth: number }
}

const shapes = (page: Page) => page.evaluate(() => Object.values(window.__app.useDoc.getState().doc.nodes)) as Promise<Shape[]>
const selected = (page: Page) => page.evaluate(() => window.__app.useUI.getState().selection.nodeIds as string[])
const chip = (page: Page) => page.locator('.flag-count__count')

/** Somebody else changes the drawing: these shapes get another name and, where asked, a shape is added beside the first. */
const changedOutside = (page: Page, change: { rename: string[]; add?: string }) =>
  page.evaluate(({ rename, add }) => {
    const { useDoc, changeFlags } = window.__app
    const before = useDoc.getState().doc
    const nodes = { ...before.nodes }
    for (const id of rename) nodes[id] = { ...nodes[id], label: `${nodes[id].label} again` }
    if (add) {
      const like = before.nodes[rename[0]]
      nodes[add] = { ...like, id: add, label: 'Added', position: { x: like.position.x, z: like.position.z + 2 * like.size.depth } }
    }
    const after = { ...before, nodes }
    changeFlags.noteOutsideChange(before, after, { by: 'mcp' })
    useDoc.setState((state: { revision: number }) => ({ doc: after, revision: state.revision + 1 }))
  }, change)

/**
 * The flags the stage draws, read from the one object of the flags once the view rests and every flag has
 * come: null where nothing of the flags is in the scene. One more drawing is asked first, so that each room is
 * of the view as it rests.
 */
async function flagsOnStage(page: Page): Promise<Drawn[] | null> {
  await viewAtRest(page)
  return page.evaluate(async () => {
    const root = window.__app.bridge.root!
    const frame = () => new Promise((done) => requestAnimationFrame(done))
    for (let tries = 0; tries < 240; tries++) {
      root.invalidate()
      await frame()
      await frame()
      const object = root.scene.getObjectByName('change-flags')
      if (!object) return null
      const stands = object.geometry.getAttribute('stands')
      const drawn = object.userData.flags as Drawn[]
      if (drawn.every((_, at) => stands.getW(at) === 1)) return drawn
    }
    throw new Error('a flag still beats')
  })
}

const flagged = async (page: Page): Promise<string[]> => ((await flagsOnStage(page)) ?? []).map((flag) => flag.shape)

/** Where a point of the open diagram is seen: in pixels of the stage, and on the page. `y`: its height in the diagram. */
const seenAt = (page: Page, point: { x: number; y: number; z: number }) =>
  page.evaluate(({ x, y, z }) => {
    const root = window.__app.bridge.root!
    const camera = root.camera
    camera.updateMatrixWorld()
    const rect = root.gl.domElement.getBoundingClientRect()
    const v = camera.position.clone().set(x, y, z).project(camera)
    const stage = { x: ((v.x + 1) / 2) * rect.width, y: ((1 - v.y) / 2) * rect.height }
    return { stage, page: { x: rect.left + stage.x, y: rect.top + stage.y } }
  }, point)

/** The point of the diagram the flag at a place of the list is pinned to: the foot of its pole, at the height of the top of its shape. */
const pinnedAt = (page: Page, at: number) =>
  page.evaluate((index) => {
    const stands = window.__app.bridge.root!.scene.getObjectByName('change-flags').geometry.getAttribute('stands')
    return { x: stands.getX(index) as number, y: stands.getY(index) as number, z: stands.getZ(index) as number }
  }, at)

/** Where the foot of a flag's pole is on the stage, by its room. */
const footOf = (flag: Drawn): { x: number; y: number } => ({ x: flag.box!.x + POLE_FOOT.x, y: flag.box!.y + POLE_FOOT.y })

for (const mode of ['2d', '3d'] as const) {
  test(`a shape that somebody else changed wears a red flag over its north edge until the person clicks it; what the person changes wears none; Clear flags takes every flag (${mode})`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    const errors = await openApp(page, `sample=agent-platform-2027&mode=${mode}`)
    const byLabel = new Map((await shapes(page)).map((shape) => [shape.label, shape]))
    const [renamed, dragged, second, third] = ['Inbox', 'Kill switch', 'Partner', 'Agent console'].map((label) => byLabel.get(label)!)
    expect(await flagsOnStage(page)).toBeNull()

    // A shape is renamed from outside: one flag, of that shape, over its north edge.
    await changedOutside(page, { rename: [renamed.id] })
    await expect.poll(() => flagged(page)).toEqual([renamed.id])
    const [flag] = (await flagsOnStage(page))!
    expect([flag.box!.width, flag.box!.height]).toEqual([ROOM.width, ROOM.height])
    // The shapes of this layer stand at one height: the middle of a shape's top is where a pointer meets it, in both views.
    // The room is true to the drawing: the foot of the pole is seen where the flag is pinned, to 2 px.
    const pin = await pinnedAt(page, 0)
    const pinned = (await seenAt(page, pin)).stage
    const foot = footOf(flag)
    expect(Math.abs(foot.x - pinned.x)).toBeLessThanOrEqual(2)
    expect(Math.abs(foot.y - pinned.y)).toBeLessThanOrEqual(2)
    // The pin is on the north edge of the shape, in its west half: what the example draws of a shape is a picture inside the shape's box.
    const { position, size } = renamed
    expect(pin.x).toBeGreaterThanOrEqual(position.x - size.width / 2)
    expect(pin.x).toBeLessThan(position.x)
    expect(pin.z).toBeGreaterThanOrEqual(position.z - size.depth / 2)
    expect(pin.z).toBeLessThan(position.z)
    // The shapes of this layer stand at one height: the middle of a shape's top is where a pointer meets it, in both views.
    const middleOf = async (shape: Shape) => (await seenAt(page, { ...(await nodePosition(page, shape.id)), y: pin.y })).page
    const middle = await seenAt(page, { ...position, y: pin.y })
    expect(foot.y).toBeLessThan(middle.stage.y)
    if (mode === '2d') expect(foot.x).toBeLessThan(middle.stage.x)
    await expect(chip(page)).toHaveText('1 change')

    // A real click on the shape: it is selected, and its flag is gone with the count.
    await page.mouse.click(middle.page.x, middle.page.y)
    await expect.poll(() => selected(page)).toEqual([renamed.id])
    await expect.poll(() => flagsOnStage(page)).toBeNull()
    await expect(chip(page)).toHaveCount(0)

    // What the person changes with their own hand wears no flag: a shape dragged by a real pointer.
    const stood = await nodePosition(page, dragged.id)
    const grab = await middleOf(dragged)
    await drag(page, grab, { x: grab.x + 40, y: grab.y + 30 })
    const moved = await nodePosition(page, dragged.id)
    expect(Math.hypot(moved.x - stood.x, moved.z - stood.z)).toBeGreaterThan(5)
    expect(await flagsOnStage(page)).toBeNull()
    await expect(chip(page)).toHaveCount(0)

    // Two shapes changed and one added in one change from outside: three flags, and "Clear flags" takes them all.
    await changedOutside(page, { rename: [second.id, third.id], add: 'n_added_outside' })
    await expect.poll(async () => (await flagged(page)).sort()).toEqual([second.id, third.id, 'n_added_outside'].sort())
    await expect(chip(page)).toHaveText('3 changes')
    await page.getByRole('button', { name: /^Clear flags/ }).click()
    await expect.poll(() => flagsOnStage(page)).toBeNull()
    await expect(chip(page)).toHaveCount(0)
    expect(errors).toEqual([])
  })
}

test('seventy changed shapes wear sixty flags, and sixty flags take the draw calls of one', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  const errors = await openApp(page)
  await viewAtRest(page)
  const SHAPES = 70

  // A drawing of seventy shapes, laid through the store: the first shape of the example on a grid.
  await page.evaluate((count) => {
    const { useDoc, runCommand } = window.__app
    const { doc } = useDoc.getState()
    const like = Object.values(doc.nodes)[0] as { size: { width: number; depth: number } }
    const nodes = Object.fromEntries(Array.from({ length: count }, (_, at) => [`n_${at}`, { ...like, id: `n_${at}`, label: `Shape ${at}`, position: { x: (at % 10) * 3 * like.size.width, z: Math.floor(at / 10) * 3 * like.size.depth } }]))
    useDoc.getState().setDocument({ ...doc, nodes, edges: {} })
    runCommand('view.fit')
  }, SHAPES)
  await viewAtRest(page)

  /**
   * The draw calls of a frame at rest while the first `count` shapes wear a flag. Somebody else is said to
   * have renamed them to the names they have, so the drawing itself is the same at every count.
   */
  const callsWith = async (count: number): Promise<number> => {
    await page.evaluate((count) => {
      const { useDoc, changeFlags, runCommand } = window.__app
      runCommand('flags.clear')
      const now = useDoc.getState().doc
      const before = { ...now, nodes: Object.fromEntries(Object.entries(now.nodes).map(([id, node], at) => [id, at < count ? { ...(node as object), label: 'Before' } : node])) }
      if (count > 0) changeFlags.noteOutsideChange(before, now, { by: 'mcp' })
    }, count)
    await expect.poll(async () => (await flagged(page)).length).toBe(Math.min(count, MOST_FLAGS))
    // The names of the shapes come onto the stage over a few frames: the count is taken once three frames in a row agree.
    return page.evaluate(async () => {
      const root = window.__app.bridge.root!
      const frame = () => new Promise((done) => requestAnimationFrame(done))
      const counts: number[] = []
      while (counts.length < 60 && !(counts.length >= 3 && counts.slice(-3).every((calls) => calls === counts.at(-1)))) {
        root.invalidate()
        await frame()
        await frame()
        counts.push(root.gl.info.render.calls)
      }
      return counts.at(-1)!
    })
  }

  const none = await callsWith(0)
  const one = await callsWith(1)
  const many = await callsWith(SHAPES)
  await expect(chip(page)).toHaveText(`${SHAPES} changes`)
  expect(one).toBe(none + 1)
  expect(many).toBe(one)
  expect(errors).toEqual([])
})
