import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import type { Camera, Object3D } from 'three'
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
 *
 * A single picture of the stage goes one step further. There a label that is large enough on its tag gives the
 * tag up where the tag would cover the words of a text or of a note: the name is plain words clear of them and
 * the tag is out of the picture. The last case lays the same shapes with each text and the small note close
 * behind its box, where the tag over the box lies on their words, and reads the picture as it is drawn.
 *
 * Nor do two labels lie on each other in a single picture: of two tags that meet, the one of the shape that the
 * drawing holds later gives way in the same manner. The case after it lays boxes in pairs for that.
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
type Laid<Name extends string = On> = { on: Name; kind: 'text' | 'box' | 'note'; label: string; x: number; z: number; size: { width: number; depth: number; height?: number }; fontSize?: number }
/** The same shapes for a picture: each text and the small note stand close behind their box, so that the tag over the box lies on their words; the large note lies under its box as before. The boxes wear large labels: none is a small name, on the stage or in the picture. */
const BEHIND: readonly Laid[] = [
  { on: 'ledger', kind: 'text', label: 'Ledger', x: -75, z: -75, size: { width: 80, depth: 20, height: 1 }, fontSize: 20 },
  { on: 'clerk', kind: 'box', label: 'Clerk', x: 0, z: 0, size: { width: 110, depth: 50 }, fontSize: 24 },
  { on: 'memo', kind: 'note', label: 'Ask Mira', x: -315, z: -75, size: { width: 70, depth: 20 } },
  { on: 'porter', kind: 'box', label: 'Porter', x: -240, z: 0, size: { width: 110, depth: 50 }, fontSize: 24 },
  { on: 'rota', kind: 'text', label: 'Rota', x: 165, z: -75, size: { width: 80, depth: 20, height: 1 }, fontSize: 20 },
  { on: 'intake', kind: 'box', label: 'Intake\nsorts the mail\nby urgency', x: 240, z: 0, size: { width: 130, depth: 50 }, fontSize: 24 },
  { on: 'store', kind: 'note', label: 'Store room', x: 0, z: 210, size: { width: 320, depth: 170 } },
  { on: 'keeper', kind: 'box', label: 'Keeper', x: 20, z: 220, size: { width: 110, depth: 50 }, fontSize: 24 },
]
/** The boxes: the shapes that have a name. */
const NAMED: readonly On[] = ['clerk', 'porter', 'intake', 'keeper']
/** The texts and notes, each with the words that the scene draws for it. */
const WORDS: ReadonlyArray<{ on: On; label: string }> = LAID.filter((each) => each.kind !== 'box').map(({ on, label }) => ({ on, label }))

/** Lays the drawing in an empty diagram and answers the id of each shape. */
const layDrawing = <Name extends string>(page: Page, floating: boolean, shapes: readonly Laid<Name>[]): Promise<Record<Name, string>> =>
  page.evaluate(
    ([laid, floats]) => {
      const { useDoc, runCommand } = window.__app
      const layerId = useDoc.getState().doc.layers[0].id
      useDoc.getState().updateSettings({ labelMode: floats ? 'billboard' : 'flat' })
      const ids = Object.fromEntries(laid.map((each) => [each.on, useDoc.getState().addNode({ kind: each.kind, layerId, x: each.x, z: each.z, label: each.label, size: each.size, ...(each.fontSize !== undefined && { style: { fontSize: each.fontSize } }) })]))
      runCommand('view.fit')
      return ids as Record<Name, string>
    },
    [shapes, floating] as const,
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

/** The page's own reader of where the words of a shape are drawn by a camera in a frame: laid once by `layReader`. */
type Reader = (id: string, label: string, camera: Camera, size: { width: number; height: number }) => Box | null
type WithReader = { wordsDrawnBy: Reader }

/**
 * Lays the reader into the page. It answers where the words of a shape are drawn, in pixels of the frame: the
 * block of the words as the scene has laid them out and, where they are on a tag, the plates of the tag. Null
 * until the scene has laid them out, and where they are not in the drawing.
 */
const layReader = (page: Page): Promise<void> =>
  page.evaluate(() => {
    ;(window as unknown as WithReader).wordsDrawnBy = (id, label, camera, size) => {
      const { scene } = window.__app.bridge.root!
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
        for (let part: Object3D | null = words; part; part = part.parent) if (!part.visible) return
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
    }
  })

/** Where the words of a shape are drawn on the stage, in pixels of the stage. */
const wordsDrawn = (page: Page, id: string, label: string): Promise<Box | null> =>
  page.evaluate(
    ([id, label]) => {
      const { camera, size } = window.__app.bridge.root!
      return (window as unknown as WithReader).wordsDrawnBy(id, label, camera, size)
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

/** An empty diagram in the 3D view with a drawing laid in it and the reader of its words in the page. */
async function drawingLaid<Name extends string>(page: Page, floating: boolean, shapes: readonly Laid<Name>[]): Promise<{ errors: string[]; ids: Record<Name, string> }> {
  const errors = await openApp(page, 'sample=tiny&mode=3d&theme=dark')
  await page.evaluate(() => window.__app.runCommand('file.new'))
  await expect.poll(() => nodeCount(page)).toBe(0)
  await layReader(page)
  return { errors, ids: await layDrawing(page, floating, shapes) }
}

/** That diagram with the drawing of the first cases, zoomed out by the key until every box wears a small readable name. */
async function drawingWithSmallNames(page: Page, floating: boolean): Promise<{ errors: string[]; ids: Record<On, string> }> {
  const { errors, ids } = await drawingLaid(page, floating, LAID)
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

const PICTURE = { width: 1280, height: 800 }
type Shot = {
  /** How many names the picture asks the layout of the names for. */
  asked: number
  /** The readable name of each box, where the picture shows one. */
  names: Array<{ place: string; lines: string[]; box: Box } | null>
  /** The tag of each box as the picture draws it; null where the tag is not in the picture. */
  tags: Array<Box | null>
  /** The words of each text and note as the picture draws them. */
  words: Array<Box | null>
}

/**
 * A picture of the stage by the page's own export, and what its last drawing shows, in the frame that the names
 * are laid out in (the stage's own: a picture is that frame at another count of pixels). What stands in the scene
 * as a drawing begins is what that drawing draws: the tags are read there, the names and the words once it is made.
 */
const pictured = (page: Page, boxes: ReadonlyArray<{ id: string; label: string }>, words: ReadonlyArray<{ id: string; label: string }>): Promise<Shot | null> =>
  page.evaluate(
    async ([boxes, words, size]) => {
      const { bridge, exportApi } = window.__app
      const { scene } = bridge.root!
      const read = (window as unknown as WithReader).wordsDrawnBy
      const begins = scene.onBeforeRender
      const ends = scene.onAfterRender
      type Draws = { domElement: { width: number; height: number } }
      const ofThePicture = (renderer: Draws): boolean => renderer.domElement.width === size.width && renderer.domElement.height === size.height
      let tags: Array<Box | null> = []
      let shot: Shot | null = null
      scene.onBeforeRender = (renderer: Draws, drawn: unknown, camera: Camera, ...rest: unknown[]) => {
        if (ofThePicture(renderer)) tags = boxes.map(({ id, label }) => read(id, label, camera, bridge.root!.size))
        begins.call(scene, renderer, drawn, camera, ...rest)
      }
      scene.onAfterRender = (renderer: Draws, drawn: unknown, camera: Camera, ...rest: unknown[]) => {
        if (ofThePicture(renderer)) {
          const group = scene.getObjectByName('shape-names')
          const names = boxes.map(({ id }) => {
            const plate = group?.getObjectByName(`name:${id}`)
            return plate?.visible && plate.userData.box && plate.userData.shown >= 1 ? { place: plate.userData.place as string, lines: [...(plate.userData.lines as string[])], box: plate.userData.box as Box } : null
          })
          shot = { asked: Number(group?.userData.small ?? 0), names, tags, words: words.map(({ id, label }) => read(id, label, camera, bridge.root!.size)) }
        }
        ends.call(scene, renderer, drawn, camera, ...rest)
      }
      try {
        await exportApi.exportDiagram('png', { ...size, scale: 1 })
      } finally {
        scene.onBeforeRender = begins
        scene.onAfterRender = ends
      }
      return shot
    },
    [boxes, words, PICTURE] as const,
  )

test('a single picture of labels that face the camera: a label whose tag would cover a text or the tag of a note is plain words clear of them and its tag is out of the picture; the stage keeps every tag', async ({ page }) => {
  const { errors, ids } = await drawingLaid(page, true, BEHIND)
  await leftAlone(page)
  const boxes = NAMED.map((on) => ({ id: ids[on], label: BEHIND.find((each) => each.on === on)!.label }))
  const words = WORDS.map(({ on }) => ({ on, id: ids[on], label: BEHIND.find((each) => each.on === on)!.label }))
  const named = boxes.map(({ id }) => id)
  /** On the stage every label is large enough on its tag: no name is asked, and each box wears its tag. */
  const onStage = async (): Promise<void> => {
    await expect.poll(async () => (await seen(page, named)).small).toBe(0)
    for (const { id, label } of boxes) await expect.poll(() => wordsDrawn(page, id, label), `the tag of "${label}" is on the stage`).not.toBeNull()
  }
  await onStage()

  const shot = (await pictured(page, boxes, words))!
  expect(shot, 'the picture was drawn').not.toBeNull()
  const of = (on: On): number => NAMED.indexOf(on)
  // Three labels give way: the one before each text and the one before the tag of the small note.
  expect(shot.asked).toBe(3)
  for (const on of ['clerk', 'porter', 'intake'] as const) {
    const name = shot.names[of(on)]
    expect(name, `${on} is named in plain words`).not.toBeNull()
    expect(shot.tags[of(on)], `the tag of ${on} is out of the picture`).toBeNull()
    words.forEach((each, at) => expect(near(name!.box, shot.words[at]!, 2), `the name of ${on} (${name!.place}) keeps 2 pixels from the words of ${each.on}`).toBe(false))
  }
  // A label of three typed lines leaves whole and is named by its first line.
  expect(shot.names[of('intake')]!.lines).toEqual(['Intake'])
  // The box on the large note keeps its tag, though the tag lies on the tag of the note; and every text and note keeps its words.
  expect(shot.names[of('keeper')]).toBeNull()
  const keeper = shot.tags[of('keeper')]
  expect(keeper, 'the tag of keeper is in the picture').not.toBeNull()
  expect(near(keeper!, shot.words[words.findIndex((each) => each.on === 'store')]!, 0)).toBe(true)
  for (const [at, each] of words.entries()) expect(shot.words[at], `the words of ${each.on} are in the picture`).not.toBeNull()

  // The picture leaves nothing on the stage: each tag is back, and no name is asked.
  await leftAlone(page)
  await onStage()
  expect(errors).toEqual([])
})

/**
 * Boxes with large labels, in the order in which the drawing holds them: two so close that the tag of the second
 * lies on the tag of the first, one that stands apart, and a second pair whose later box wears a label of three
 * typed lines. No text and no note.
 */
const CLOSE = [
  { on: 'baker', kind: 'box', label: 'Baker', x: -300, z: 0, size: { width: 110, depth: 50 }, fontSize: 24 },
  { on: 'miller', kind: 'box', label: 'Miller', x: -270, z: -60, size: { width: 110, depth: 50 }, fontSize: 24 },
  { on: 'cooper', kind: 'box', label: 'Cooper', x: 0, z: 170, size: { width: 110, depth: 50 }, fontSize: 24 },
  { on: 'weaver', kind: 'box', label: 'Weaver', x: 270, z: 0, size: { width: 110, depth: 50 }, fontSize: 24 },
  { on: 'dyer', kind: 'box', label: 'Dyer\nsoaks the cloth\nin three vats', x: 300, z: -60, size: { width: 110, depth: 50 }, fontSize: 24 },
] as const
/** The later box of each pair, and the boxes whose tags stay. */
const LATER = ['miller', 'dyer'] as const
const STAY = ['baker', 'cooper', 'weaver'] as const

test('a single picture of labels that face the camera: of two labels whose tags meet the later is plain words clear of the tag that stays and its own tag is out of the picture; the stage keeps every tag', async ({ page }) => {
  const { errors, ids } = await drawingLaid(page, true, CLOSE)
  await leftAlone(page)
  const boxes = CLOSE.map(({ on, label }) => ({ id: ids[on], label }))
  const named = boxes.map(({ id }) => id)
  const of = (on: (typeof CLOSE)[number]['on']): number => CLOSE.findIndex((each) => each.on === on)
  /** On the stage every label is large enough on its tag: no name is asked, and each box wears its tag. */
  const onStage = async (): Promise<Box[]> => {
    await expect.poll(async () => (await seen(page, named)).small).toBe(0)
    for (const { id, label } of boxes) await expect.poll(() => wordsDrawn(page, id, label), `the tag of "${label.split('\n')[0]}" is on the stage`).not.toBeNull()
    return Promise.all(boxes.map(async ({ id, label }) => (await wordsDrawn(page, id, label))!))
  }
  const stood = await onStage()
  // The drawing is what the case says it is: on the stage the tag of each later box lies on the tag before it, and the three others meet no tag.
  expect(near(stood[of('miller')], stood[of('baker')], 0), 'the tags of the first pair meet on the stage').toBe(true)
  expect(near(stood[of('dyer')], stood[of('weaver')], 0), 'the tags of the second pair meet on the stage').toBe(true)
  for (const on of STAY) for (const other of STAY) if (on !== other) expect(near(stood[of(on)], stood[of(other)], 0), `the tags of ${on} and ${other} stand apart`).toBe(false)

  const shot = (await pictured(page, boxes, []))!
  expect(shot, 'the picture was drawn').not.toBeNull()
  // Two labels give way: the later one of each pair.
  expect(shot.asked).toBe(LATER.length)
  // Every other tag is in the picture where the stage has it, and its box has no name beside it.
  for (const on of STAY) {
    expect(shot.names[of(on)], `${on} keeps its label`).toBeNull()
    expect(shot.tags[of(on)], `the tag of ${on} is in the picture`).not.toBeNull()
    expect(sameWithin(shot.tags[of(on)]!, stood[of(on)], 1), `the tag of ${on} is where it was`).toBe(true)
  }
  for (const on of LATER) {
    const name = shot.names[of(on)]
    expect(name, `${on} is named in plain words`).not.toBeNull()
    expect(shot.tags[of(on)], `the tag of ${on} is out of the picture`).toBeNull()
    for (const stays of STAY) expect(near(name!.box, shot.tags[of(stays)]!, 2), `the name of ${on} (${name!.place}) keeps 2 pixels from the tag of ${stays}`).toBe(false)
  }
  // A label of three typed lines leaves whole and is named by its first line.
  expect(shot.names[of('miller')]!.lines).toEqual(['Miller'])
  expect(shot.names[of('dyer')]!.lines).toEqual(['Dyer'])

  // The picture leaves nothing on the stage: each tag is back, and no name is asked.
  await leftAlone(page)
  await onStage()
  expect(errors).toEqual([])
})

/** Two boxes side by side, each with a name large enough to read where it is drawn. The first says of its own name the other of what the drawing says for all. */
const PAIR = [
  { label: 'Usher', x: -190 },
  { label: 'Teller', x: 190 },
] as const

/** Whether the name of each shape is drawn on a tag: a plate stands beside its words. Null until the scene has laid the words out. */
const onTags = (page: Page, shapes: ReadonlyArray<{ id: string; label: string }>): Promise<Array<boolean | null>> =>
  page.evaluate((asked) => {
    const { scene } = window.__app.bridge.root!
    type Part = Object3D & { text?: unknown; isMesh?: boolean; textRenderInfo?: unknown; geometry?: { type: string } }
    return asked.map(({ id, label }) => {
      let tag: boolean | null = null
      scene.getObjectByName(`node:${id}`)?.traverse((object: Object3D) => {
        const words = object as Part
        if (words.text !== label || !words.textRenderInfo) return
        for (let part: Object3D | null = words; part; part = part.parent) if (!part.visible) return
        tag = [words.parent, words.parent?.parent].some((group) => ((group?.children ?? []) as Part[]).some((plate) => plate.isMesh === true && plate.geometry?.type === 'ShapeGeometry'))
      })
      return tag
    })
  }, shapes)

test('a shape whose style says its own label mode: one name lies on its shape among names on tags, and one floats on a tag among names that lie', async ({ page }) => {
  for (const own of ['flat', 'billboard'] as const) {
    const errors = await openApp(page, 'sample=tiny&mode=3d&theme=dark')
    await page.evaluate(() => window.__app.runCommand('file.new'))
    await expect.poll(() => nodeCount(page)).toBe(0)
    // The word comes in by the document of the store, as a file that says it lays it there.
    const ids = await page.evaluate(
      ([pair, word]) => {
        const { useDoc, runCommand } = window.__app
        const layerId = useDoc.getState().doc.layers[0].id
        useDoc.getState().updateSettings({ labelMode: word === 'flat' ? 'billboard' : 'flat' })
        const made = pair.map((each, at) => useDoc.getState().addNode({ kind: 'box', layerId, x: each.x, z: 0, label: each.label, size: { width: 130, depth: 70 }, style: { fontSize: 26, ...(at === 0 && { labelMode: word }) } }))
        runCommand('view.fit')
        return made
      },
      [PAIR, own] as const,
    )
    await leftAlone(page)
    const shapes = PAIR.map((each, at) => ({ id: ids[at], label: each.label }))
    // The shape that says the word goes by it; its neighbour, which says none, goes by the drawing.
    await expect.poll(() => onTags(page, shapes), { message: `the name that says ${own}, beside one that says nothing` }).toEqual(own === 'flat' ? [false, true] : [true, false])
    // The drawing says the word of that shape alone, and writes it as the file keeps it.
    const styles = await page.evaluate((asked) => asked.map((id) => window.__app.useDoc.getState().doc.nodes[id].style.labelMode ?? null), ids)
    expect(styles).toEqual([own, null])
    expect(errors).toEqual([])
  }
})

/** Opens the list of commands, types the words and presses Enter on the row that leads, which is the command's. */
async function pressRow(page: Page, words: string, id: string): Promise<void> {
  await page.keyboard.press('ControlOrMeta+K')
  await expect(page.getByRole('combobox', { name: 'Find a command' })).toBeFocused()
  await page.keyboard.type(words)
  const title = await page.evaluate((command) => window.__app.allCommands().find((one: { id: string }) => one.id === command).title as string, id)
  await expect(page.locator('.palette__row[aria-selected="true"]')).toContainText(title)
  await page.keyboard.press('Enter')
}

test('the list of commands lays the name of the selected shape flat among names on tags, the row Labels says that one shape keeps its own, and one row gives the whole drawing back', async ({ page }) => {
  const errors = await openApp(page, 'sample=tiny&mode=3d&theme=dark')
  await page.evaluate(() => window.__app.runCommand('file.new'))
  await expect.poll(() => nodeCount(page)).toBe(0)
  const ids = await page.evaluate((pair) => {
    const { useDoc, useUI, runCommand } = window.__app
    const layerId = useDoc.getState().doc.layers[0].id
    useDoc.getState().updateSettings({ labelMode: 'billboard' })
    const made = pair.map((each) => useDoc.getState().addNode({ kind: 'box', layerId, x: each.x, z: 0, label: each.label, size: { width: 130, depth: 70 }, style: { fontSize: 26 } }))
    runCommand('view.fit')
    useUI.getState().select({ nodeIds: [made[0]], edgeIds: [] })
    return made
  }, PAIR)
  const shapes = PAIR.map((each, at) => ({ id: ids[at], label: each.label }))
  const ownWords = () => page.evaluate((asked) => asked.map((id) => window.__app.useDoc.getState().doc.nodes[id].style.labelMode ?? null), ids)
  const steps = () => page.evaluate(() => window.__app.useDoc.getState().past.length)
  const keepsItsOwn = page.getByText('1 shape keeps its own.')
  const before = await steps()

  // With a shape selected the words "label flat" lead with the row that lays its name flat: one undo step.
  await pressRow(page, 'label flat', 'look.label.flat')
  expect(await ownWords()).toEqual(['flat', null])
  expect(await steps()).toBe(before + 1)
  await leftAlone(page)
  await expect.poll(() => onTags(page, shapes), { message: 'the name that was laid flat, beside one on its tag' }).toEqual([false, true])

  // The row Labels of the Design tab says it, only while a shape keeps a way of its own.
  await page.getByRole('tab', { name: 'Design' }).click()
  const fold = page.locator('[aria-expanded="false"]', { hasText: 'Look of the diagram' })
  if (await fold.count()) await fold.first().click()
  await expect(keepsItsOwn).toBeVisible()

  // The row of the whole drawing needs no selection: the name floats again, and the row Labels says no count.
  await pressRow(page, 'labels as the drawing has them', 'look.label.drawing.all')
  expect(await ownWords()).toEqual([null, null])
  expect(await steps()).toBe(before + 2)
  await expect.poll(() => onTags(page, shapes), { message: 'both names on their tags again' }).toEqual([true, true])
  await expect(keepsItsOwn).toHaveCount(0)
  expect(errors).toEqual([])
})
