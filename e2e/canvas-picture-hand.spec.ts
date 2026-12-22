import { deflateSync } from 'node:zlib'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp } from './helpers.ts'

/*
 * A person chooses the picture of the canvas: by a right click on the empty canvas (Canvas colour, A picture…) and
 * by the command "Choose a canvas picture…" of the list of commands. The file chooser takes one made PNG; the
 * canvas shows it as tiles, the Design tab shows the row "Canvas picture" with "Tile size" and "Remove", and one
 * Undo takes a chosen picture back whole. The page of these cases has no Superglass server: what the drawing keeps
 * is the page's own drawing of the file, inside the drawing, under the name of what that drawing is.
 */

/** The sum that closes a part of a PNG. */
function sumOf(bytes: Buffer): number {
  let sum = 0xffffffff
  for (const byte of bytes) {
    sum ^= byte
    for (let bit = 0; bit < 8; bit++) sum = sum & 1 ? (sum >>> 1) ^ 0xedb88320 : sum >>> 1
  }
  return (sum ^ 0xffffffff) >>> 0
}

/** One part of a PNG: its length, its name, what it holds and its sum. */
function part(name: string, holds: Buffer): Buffer {
  const length = Buffer.alloc(4)
  length.writeUInt32BE(holds.length)
  const named = Buffer.concat([Buffer.from(name, 'latin1'), holds])
  const sum = Buffer.alloc(4)
  sum.writeUInt32BE(sumOf(named))
  return Buffer.concat([length, named, sum])
}

/** What stands in a made file after its picture, as a camera writes where a photo was taken: the page must keep none of it. */
const PLACE = 'made-place 47.07N 15.44E'

/** An opaque PNG of one teal colour with a darker frame, `width` by `height`, with the words of a place after its picture. */
function madeTile(width: number, height: number): Buffer {
  const rows: Buffer[] = []
  for (let y = 0; y < height; y++) {
    const row = Buffer.alloc(1 + width * 4)
    for (let x = 0; x < width; x++) row.set(x < 2 || y < 2 ? [10, 70, 80, 255] : [40, 160, 170, 255], 1 + x * 4)
    rows.push(row)
  }
  const head = Buffer.alloc(13)
  head.writeUInt32BE(width, 0)
  head.writeUInt32BE(height, 4)
  head.set([8, 6, 0, 0, 0], 8)
  const sign = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
  return Buffer.concat([sign, part('IHDR', head), part('tEXt', Buffer.from(`Comment\0${PLACE}`, 'latin1')), part('IDAT', deflateSync(Buffer.concat(rows))), part('IEND', Buffer.alloc(0))])
}

/** What the open drawing says of its canvas picture: the two words of its settings, and the entries of its table of files. */
interface Kept {
  picture: string | null
  tile: number | null
  entries: Array<{ id: string; name: string; type: string; data: string | null }>
  steps: number
}

const kept = (page: Page): Promise<Kept> =>
  page.evaluate(() => {
    type Entry = { name: string; type: string; data?: string }
    const state = window.__app.useDoc.getState() as unknown as { doc: { settings: Record<string, unknown>; files?: Record<string, Entry> }; past: unknown[] }
    const { settings, files } = state.doc
    return {
      picture: (settings.backgroundPicture as string | undefined) ?? null,
      tile: (settings.backgroundPictureTile as number | undefined) ?? null,
      entries: Object.entries(files ?? {}).map(([id, file]) => ({ id, name: file.name, type: file.type, data: file.data ?? null })),
      steps: state.past.length,
    }
  })

/** The mesh of the canvas picture on the stage: whether it shows, and how many tiles lie across it. Null while there is none. */
const onStage = (page: Page): Promise<{ shows: boolean; across: number } | null> =>
  page.evaluate(() => {
    type Tiled = { visible: boolean; material: { map: { repeat: { x: number } } } }
    const mesh = window.__app.bridge.root!.scene.getObjectByName('ground-picture') as unknown as Tiled | undefined
    return mesh ? { shows: mesh.visible, across: mesh.material.map.repeat.x } : null
  })

const design = (page: Page) => page.locator('.insp')
const tileSize = (page: Page) => page.getByLabel('Tile size', { exact: true })
const removeButton = (page: Page) => page.getByRole('button', { name: 'Remove the canvas picture', exact: true })
const menuRow = (page: Page, name: string) => page.getByRole('menuitem', { name, exact: true })

/** Right-clicks an empty place of the canvas of the small example, near the lower left corner of the stage: the menu of the canvas opens. */
async function canvasMenu(page: Page): Promise<void> {
  const box = (await page.getByTestId('stage').boundingBox())!
  await page.mouse.click(box.x + box.width * 0.2, box.y + box.height * 0.8, { button: 'right' })
  await expect(menuRow(page, 'Canvas colour')).toBeVisible()
}

/** Chooses "A picture…" under "Canvas colour" of the open menu and gives the file chooser one file. */
async function choosePictureByMenu(page: Page, name: string, picture: Buffer): Promise<void> {
  await menuRow(page, 'Canvas colour').click()
  const chooser = page.waitForEvent('filechooser')
  await menuRow(page, 'A picture…').click()
  const opened = await chooser
  expect(opened.isMultiple()).toBe(false)
  await opened.setFiles({ name, mimeType: 'image/png', buffer: picture })
}

test('a right click on the empty canvas, Canvas colour, A picture…: the chosen PNG tiles the canvas, the Design tab shows its row, Tile size moves the tiles and Remove takes them away', async ({ page }) => {
  await openApp(page)
  expect(await onStage(page)).toBeNull()
  await expect(tileSize(page)).toHaveCount(0)

  await test.step('the menu of the canvas ends "Canvas colour" with "More colours…" and "A picture…"', async () => {
    await canvasMenu(page)
    await menuRow(page, 'Canvas colour').click()
    await expect(menuRow(page, 'More colours…')).toBeVisible()
    await expect(menuRow(page, 'A picture…')).toBeVisible()
    await page.keyboard.press('Escape')
    await page.keyboard.press('Escape')
  })

  await test.step('a chosen file is one entry and the two words, in one step; the canvas shows its tiles', async () => {
    const before = await kept(page)
    await canvasMenu(page)
    await choosePictureByMenu(page, 'teal-weave.png', madeTile(48, 24))
    await expect.poll(async () => (await kept(page)).picture).not.toBeNull()
    const after = await kept(page)
    expect(after.entries).toHaveLength(before.entries.length + 1)
    // The page draws a picture with no see-through pixel as a JPEG, and its copy is named by what its bytes are.
    expect(after.entries.find((entry) => entry.id === after.picture)).toMatchObject({ name: 'teal-weave.jpg', type: 'image/jpeg' })
    expect(after.tile).toBe(40)
    expect(after.steps).toBe(before.steps + 1)
    await expect.poll(async () => (await onStage(page))?.shows).toBe(true)
  })

  await test.step('what the drawing keeps is the page\'s own drawing: the words that stood in the file after its picture are in no entry', async () => {
    const { entries } = await kept(page)
    const inside = Buffer.from(entries[0].data!.split(',')[1], 'base64')
    expect(inside.includes(Buffer.from(PLACE, 'latin1'))).toBe(false)
    expect([...inside.subarray(0, 2)]).toEqual([0xff, 0xd8])
  })

  await test.step('the Design tab, reached by "More canvas properties…" of the same menu, shows the name, "Tile size" at 40 and "Remove"', async () => {
    await canvasMenu(page)
    await menuRow(page, 'Canvas properties').click()
    await menuRow(page, 'More canvas properties…').click()
    await expect(design(page).getByText('Canvas picture', { exact: true })).toBeVisible()
    await expect(design(page).getByText('teal-weave.jpg', { exact: true })).toBeVisible()
    await expect(tileSize(page)).toHaveValue('40')
    await expect(removeButton(page)).toBeVisible()
    await expect(design(page).getByText('File not here')).toHaveCount(0)
  })

  await test.step('a tile twice as wide lays half as many tiles across the canvas', async () => {
    const before = (await onStage(page))!.across
    await tileSize(page).fill('80')
    await tileSize(page).press('Enter')
    await expect.poll(async () => (await kept(page)).tile).toBe(80)
    await expect.poll(async () => (await onStage(page))!.across).toBeCloseTo(before / 2, 5)
  })

  await test.step('"Remove" takes the tiles and the row away, and the drawing says neither word', async () => {
    await removeButton(page).click()
    await expect(tileSize(page)).toHaveCount(0)
    await expect.poll(async () => (await onStage(page))?.shows ?? false).toBe(false)
    expect(await kept(page)).toMatchObject({ picture: null, tile: null })
  })
})

test('the command "Choose a canvas picture…" of the list of commands does the same, a picture wider than 1,600 px is kept as the page drew it, and one Undo takes the choice back whole', async ({ page }) => {
  await openApp(page)
  const before = await kept(page)

  // The wait for the chooser starts before the list is opened. A headless browser closes at once a chooser that the
  // test tool is not yet set to catch, and a key pressed right after the wait began can reach the page before that
  // setting does; once a later look at the page has answered, the setting stands.
  const chooser = page.waitForEvent('filechooser')
  await page.keyboard.press('ControlOrMeta+K')
  await page.keyboard.type('canvas picture')
  await expect(page.getByRole('option', { name: /Choose a canvas picture…/ }).first()).toBeVisible()
  await page.keyboard.press('Enter')
  await (await chooser).setFiles({ name: 'wide-weave.png', mimeType: 'image/png', buffer: madeTile(2000, 20) })

  await expect.poll(async () => (await kept(page)).picture).not.toBeNull()
  await expect.poll(async () => (await onStage(page))?.shows).toBe(true)
  const after = await kept(page)
  expect(after.steps).toBe(before.steps + 1)
  const width = await page.evaluate(async (address) => (await createImageBitmap(await (await fetch(address)).blob())).width, after.entries.find((entry) => entry.id === after.picture)!.data!)
  expect(width).toBe(1600)

  await page.evaluate(() => window.__app.runCommand('edit.undo'))
  await expect.poll(async () => (await onStage(page))?.shows ?? false).toBe(false)
  expect(await kept(page)).toEqual(before)
  await expect(tileSize(page)).toHaveCount(0)
})

test('the same file chosen twice is one entry, and a file that is no picture is said in one sentence and lays nothing', async ({ page }) => {
  await openApp(page)
  const choose = async (name: string, buffer: Buffer): Promise<void> => {
    const chooser = page.waitForEvent('filechooser')
    await page.evaluate(() => window.__app.runCommand('view.background.picture'))
    await (await chooser).setFiles({ name, mimeType: 'image/png', buffer })
  }
  const tile = madeTile(48, 24)

  await choose('teal-weave.png', tile)
  await expect.poll(async () => (await kept(page)).picture).not.toBeNull()
  const once = await kept(page)
  await choose('teal-weave.png', tile)
  await expect.poll(async () => (await onStage(page))?.shows).toBe(true)
  const twice = await kept(page)
  expect(twice.entries).toEqual(once.entries)
  expect(twice.picture).toBe(once.picture)

  // A page under the name of a PNG: "<html><body>no picture</body></html>", by the numbers of its marks.
  const page60 = String.fromCharCode(60)
  const page62 = String.fromCharCode(62)
  await choose('claimed.png', Buffer.from(`${page60}html${page62}${page60}body${page62}no picture${page60}/body${page62}${page60}/html${page62}`))
  await expect(page.getByText('could not be read', { exact: false }).first()).toBeVisible()
  expect(await kept(page)).toEqual(twice)
})

test('a drawing file that holds a script is kept as the page drew it: a picture without the words of the script, and the script never ran', async ({ page }) => {
  await openApp(page)
  await page.evaluate(() => void ((window as unknown as { tileRan: boolean }).tileRan = false))
  // "<svg … onload="…"><script>…</script><rect …/></svg>", by the numbers of its marks.
  const lt = String.fromCharCode(60)
  const gt = String.fromCharCode(62)
  const drawing = `${lt}svg xmlns="http://www.w3.org/2000/svg" width="40" height="40" onload="window.tileRan = true"${gt}${lt}script${gt}window.tileRan = true${lt}/script${gt}${lt}rect width="40" height="40" fill="#2aa0aa"/${gt}${lt}/svg${gt}`
  const chooser = page.waitForEvent('filechooser')
  await page.evaluate(() => window.__app.runCommand('view.background.picture'))
  await (await chooser).setFiles({ name: 'tile-plan.svg', mimeType: 'image/svg+xml', buffer: Buffer.from(drawing) })

  await expect.poll(async () => (await kept(page)).picture).not.toBeNull()
  await expect.poll(async () => (await onStage(page))?.shows).toBe(true)
  const { entries, picture } = await kept(page)
  const stored = entries.find((entry) => entry.id === picture)!
  expect(stored.type).toMatch(/^image\/(png|jpeg|webp)$/)
  expect(Buffer.from(stored.data!.split(',')[1], 'base64').includes(Buffer.from('tileRan'))).toBe(false)
  expect(await page.evaluate(() => (window as unknown as { tileRan: boolean }).tileRan)).toBe(false)
})
