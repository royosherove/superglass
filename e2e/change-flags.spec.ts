import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { drag, nodePosition, openApp, viewAtRest } from './helpers.ts'

/**
 * The flag on a shape that somebody else changed, in a real browser: it comes with the change, stands on its
 * shape at the first of its places that is free (clear of the count of changes, of the names and of the sign of
 * a breakpoint) or, where something stands on each of them, at the one that covers least, goes when the person clicks the shape or clears the flags, and all flags are drawn at the cost
 * of one. No server stands behind these cases: a change is laid as the link to the workspace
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
  /** Which of its places the flag took: its first, on the north edge of its shape, or a south corner. */
  place: 'north' | 'south-east' | 'south-west'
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

type Box = NonNullable<Drawn['box']>
const meet = (a: Box, b: Box): boolean => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
/** How much of a box others lie on, in square pixels. */
const covers = (box: Box, others: readonly Box[]): number =>
  others.filter((other) => meet(box, other)).reduce((sum, other) => sum + (Math.min(box.x + box.width, other.x + other.width) - Math.max(box.x, other.x)) * (Math.min(box.y + box.height, other.y + other.height) - Math.max(box.y, other.y)), 0)

/**
 * What stands on the stage that a flag keeps clear of, in pixels of the stage: the count of changes (read from
 * the page, less the corner of the canvas; null while it is not up), and the readable names ("name:") and the
 * signs of the breakpoints ("break:") that are drawn. With them, how large the stage is.
 */
const standing = (page: Page) =>
  page.evaluate(() => {
    const root = window.__app.bridge.root!
    const canvas = root.gl.domElement.getBoundingClientRect()
    const count = document.querySelector('.flag-count')?.getBoundingClientRect()
    const marks: Array<{ name: string; box: { x: number; y: number; width: number; height: number } }> = []
    root.scene.traverse((object: { name: string; visible: boolean; userData: { box?: { x: number; y: number; width: number; height: number } | null } }) => {
      const { box } = object.userData
      if ((object.name.startsWith('name:') || object.name.startsWith('break:')) && object.visible && box) marks.push({ name: object.name, box })
    })
    return { stage: { width: canvas.width, height: canvas.height }, count: count ? { x: count.left - canvas.left, y: count.top - canvas.top, width: count.width, height: count.height } : null, marks }
  })

for (const mode of ['2d', '3d'] as const) {
  test(`a shape that somebody else changed wears a red flag at a free place on its shape until the person clicks it; what the person changes wears none; Clear flags takes every flag (${mode})`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    const errors = await openApp(page, `sample=agent-platform-2027&mode=${mode}`)
    const byLabel = new Map((await shapes(page)).map((shape) => [shape.label, shape]))
    const [renamed, dragged, second, third] = ['Tool gateway', 'Kill switch', 'Partner', 'Agent console'].map((label) => byLabel.get(label)!)
    expect(await flagsOnStage(page)).toBeNull()

    // A shape is renamed from outside: one flag, of that shape, clear of the count of changes and of every name.
    await changedOutside(page, { rename: [renamed.id] })
    await expect.poll(() => flagged(page)).toEqual([renamed.id])
    const [flag] = (await flagsOnStage(page))!
    expect([flag.box!.width, flag.box!.height]).toEqual([ROOM.width, ROOM.height])
    // The room is true to the drawing: the foot of the pole is seen where the flag is pinned, to 2 px.
    const pin = await pinnedAt(page, 0)
    const pinned = (await seenAt(page, pin)).stage
    const foot = footOf(flag)
    expect(Math.abs(foot.x - pinned.x)).toBeLessThanOrEqual(2)
    expect(Math.abs(foot.y - pinned.y)).toBeLessThanOrEqual(2)
    // The pin is on the shape, at the place the flag says it took: on the north edge in its west half, or on a south corner. What the example draws of a shape is a picture inside the shape's box.
    const { position, size } = renamed
    expect(Math.abs(pin.x - position.x)).toBeLessThanOrEqual(size.width / 2)
    expect(Math.abs(pin.z - position.z)).toBeLessThanOrEqual(size.depth / 2)
    expect({ north: pin.z < position.z, west: pin.x < position.x }).toEqual({ north: flag.place === 'north', west: flag.place !== 'south-east' })
    const { count, marks } = await standing(page)
    expect([count!, ...marks.filter((mark) => mark.name.startsWith('name:')).map((mark) => mark.box)].filter((box) => meet(flag.box!, box))).toEqual([])
    // The middle of the shape's top is where a pointer meets it, in both views.
    const middle = await seenAt(page, { ...position, y: pin.y })
    expect(foot.y < middle.stage.y).toBe(flag.place === 'north')
    if (mode === '2d') expect(foot.x < middle.stage.x).toBe(flag.place !== 'south-east')
    await expect(chip(page)).toHaveText('1 change')

    // A real click on the shape: it is selected, and its flag is gone with the count.
    await page.mouse.click(middle.page.x, middle.page.y)
    await expect.poll(() => selected(page)).toEqual([renamed.id])
    await expect.poll(() => flagsOnStage(page)).toBeNull()
    await expect(chip(page)).toHaveCount(0)

    // What the person changes with their own hand wears no flag: a shape dragged by a real pointer.
    const stood = await nodePosition(page, dragged.id)
    // It is taken at half its height, on the layer it stands on.
    const halfWayUp = await page.evaluate((id) => (window.__app.bridge.root!.scene.getObjectByName(`node:${id}`).position.y as number) + (window.__app.useDoc.getState().doc.nodes[id].size.height as number) / 2, dragged.id)
    const grab = (await seenAt(page, { ...stood, y: halfWayUp })).page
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

/** Where the foot of a flag's pole would stand at each of its places on a shape, from the shape's middle, by the box of the shape. */
const FEET: Record<Drawn['place'], (size: Shape['size']) => { x: number; z: number }> = {
  north: ({ width, depth }) => ({ x: -width / 4, z: -depth / 2 }),
  'south-east': ({ width, depth }) => ({ x: width / 2, z: depth / 2 }),
  'south-west': ({ width, depth }) => ({ x: -width / 2, z: depth / 2 }),
}
/** What is drawn of a shape ends less than this many px inside its box: a room by the box is as true as that, along its longer side. */
const INSIDE_THE_BOX = 1

test('a shape with a name read across each of the places of its flag wears the flag all the same, at the place that covers least, and no name moves for it (3d)', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  const errors = await openApp(page, 'sample=agent-platform-2027&mode=3d')
  const shape = (await shapes(page)).find(({ label }) => label === 'Inbox')!
  await viewAtRest(page)

  await changedOutside(page, { rename: [shape.id] })
  await expect.poll(() => flagged(page)).toEqual([shape.id])
  const [flag] = (await flagsOnStage(page))!
  const { stage, count, marks } = await standing(page)
  const kept = [count!, ...marks.map(({ box }) => box)]
  expect(flag.box!.x >= 0 && flag.box!.y >= 0 && flag.box!.x + ROOM.width <= stage.width && flag.box!.y + ROOM.height <= stage.height).toBe(true)

  const pin = await pinnedAt(page, 0)
  const lies: Partial<Record<Drawn['place'], number>> = {}
  for (const [place, from] of Object.entries(FEET) as Array<[Drawn['place'], (typeof FEET)['north']]>) {
    const { x, z } = from(shape.size)
    const foot = (await seenAt(page, { x: shape.position.x + x, y: pin.y, z: shape.position.z + z })).stage
    lies[place] = covers({ x: foot.x - POLE_FOOT.x, y: foot.y - POLE_FOOT.y, ...ROOM }, kept)
  }
  const slack = INSIDE_THE_BOX * ROOM.height
  for (const [place, least] of Object.entries(lies)) {
    expect(least, `something stands ${place}`).toBeGreaterThan(0)
    expect(covers(flag.box!, kept), `no more is covered than ${place}`).toBeLessThanOrEqual(least + slack)
  }

  // The names stand where they stand without the flag.
  const names = marks.filter(({ name }) => name.startsWith('name:'))
  await page.evaluate(() => window.__app.runCommand('flags.clear'))
  await expect.poll(() => flagsOnStage(page)).toBeNull()
  expect((await standing(page)).marks.filter(({ name }) => name.startsWith('name:'))).toEqual(names)
  expect(errors).toEqual([])
})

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

test('the eight changed shapes of the top row wear eight whole flags, none under the red count and none on the sign of a breakpoint; Clear flags takes them all', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  const errors = await openApp(page, 'sample=agent-platform-2027&mode=2d')
  const byLabel = new Map((await shapes(page)).map((shape) => [shape.label, shape]))
  const row = ['Partner', 'Conversation', 'Inbox', 'Reviewer', 'Review app', 'Client app', 'Kill switch', 'Agent console'].map((label) => byLabel.get(label)!.id)
  const signs = async () => (await standing(page)).marks.filter((mark) => mark.name.startsWith('break:')).map(({ box }) => [box.x, box.y].map(Math.round))

  // A breakpoint on "Partner" before any change, by its key: the shape is taken through the store and let go again, which takes no flag yet.
  await page.evaluate((shape) => window.__app.useUI.getState().select({ nodeIds: [shape], edgeIds: [] }), row[0])
  await page.keyboard.press('Alt+p')
  await page.evaluate(() => window.__app.useUI.getState().select({ nodeIds: [], edgeIds: [] }))
  await expect.poll(async () => (await signs()).length).toBe(1)
  await viewAtRest(page)
  const sign = await signs()

  // The eight shapes are renamed in one change from outside.
  await changedOutside(page, { rename: row })
  await expect(chip(page)).toHaveText('8 changes')

  /**
   * What is wrong with the flags as they stand, once the view rests and no flag beats: nothing. The shapes of
   * this row are about 23 pixels across and their longer names stand over every other one, so most of the
   * eight flags have no place that is clear of every name and stand where they cover least: the names are not
   * held here. The count and the sign of a breakpoint are.
   */
  const wrong = async (): Promise<string[]> => {
    const flags = (await flagsOnStage(page)) ?? []
    const { stage, count, marks } = await standing(page)
    const said: string[] = flags.length === row.length ? [] : [`${flags.length} flags`]
    for (const { shape, place, box } of flags) {
      if (!box || box.x < 0 || box.y < 0 || box.x + box.width > stage.width || box.y + box.height > stage.height) said.push(`${shape} is not whole on the stage`)
      else if (!count || meet(box, count)) said.push(`${shape} stands under the count`)
      else if (marks.some((mark) => mark.name.startsWith('break:') && meet(box, mark.box))) said.push(`${shape} stands on the sign of a breakpoint`)
      if (!['north', 'south-east', 'south-west'].includes(place)) said.push(`${shape} says no place`)
    }
    // The count stands over the first place of a flag of this row: that flag took another.
    if (flags.every((flag) => flag.place === 'north')) said.push('every flag stands at its first place')
    return said
  }
  await expect.poll(wrong).toEqual([])
  expect(await signs()).toEqual(sign)

  // "Clear flags" by a real press: no flag, no count, and the sign of the breakpoint where it stood.
  await page.getByRole('button', { name: /^Clear flags/ }).click()
  await expect.poll(() => flagsOnStage(page)).toBeNull()
  await expect(chip(page)).toHaveCount(0)
  await expect.poll(signs).toEqual(sign)
  expect(errors).toEqual([])
})
