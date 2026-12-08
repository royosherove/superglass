import { inflateSync } from 'node:zlib'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp, shapeOnPage } from './helpers.ts'

/*
 * An SVG picture on the stage: a shape shows the picture that it holds at the picture's own size, or at the size a
 * browser gives a picture that says none, and the drawing keeps the picture's address as it came. Every case asks
 * the page alone and no file of the sources, so it holds for the built app as it does for the development server.
 */

/**
 * The address of an SVG picture with what the picture says of its own size: blue all over, with a half-clear red
 * band along its right edge, whatever size it is given.
 */
const address = (says: string): string =>
  `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" ${says}><rect width="100%" height="100%" fill="#1c7ed6"/><rect x="70%" width="30%" height="100%" fill="#e03131" fill-opacity="0.5"/></svg>`)}`

const SAYS_24_BY_24 = address('width="24" height="24"')
const SAYS_A_BOX_ALONE = address('viewBox="0 0 24 24"')
const SAYS_NO_SIZE = address('')

/** What the page said in red while a case ran: its errors, and the errors of its console. */
function saidInRed(page: Page): string[] {
  const said: string[] = []
  page.on('pageerror', (error) => said.push(error.message))
  page.on('console', (message) => {
    if (message.type() === 'error') said.push(message.text())
  })
  return said
}

/** Lays an image shape that holds the address on the open drawing; answers the shape's id. */
const lay = (page: Page, imageSrc: string): Promise<string> =>
  page.evaluate((src) => {
    const state = window.__arch3d.useDoc.getState() as { doc: { layers: Array<{ id: string }> }; addNode: (input: object) => string }
    return state.addNode({ kind: 'image', layerId: state.doc.layers[0].id, x: 0, z: 220, size: { width: 120, depth: 120 }, imageSrc: src, label: 'Mark' })
  }, imageSrc)

/** The red, green and blue of the page at the middle of a shape: a picture of that one pixel is taken, and its data read. */
async function colourOf(page: Page, id: string): Promise<{ red: number; green: number; blue: number }> {
  const { x, y } = await shapeOnPage(page, id)
  const png = await page.screenshot({ clip: { x: Math.round(x), y: Math.round(y), width: 1, height: 1 } })
  const data: Buffer[] = []
  // A PNG is its signature of 8 bytes, then parts: a length, a name of four letters, the part itself and 4 bytes of a sum.
  for (let at = 8; at < png.length; at += 12 + png.readUInt32BE(at)) {
    if (png.toString('latin1', at + 4, at + 8) === 'IDAT') data.push(png.subarray(at + 8, at + 8 + png.readUInt32BE(at)))
  }
  const [, red, green, blue] = inflateSync(Buffer.concat(data))
  return { red, green, blue }
}

/** True once the middle of a shape shows the blue of the picture, and not the slab under it. */
const showsThePicture = (page: Page, id: string) => async (): Promise<boolean> => {
  const { red, blue } = await colourOf(page, id)
  return blue > red + 60
}

/** The size of what the graphics card is handed for the picture that an image shape shows on the stage; null while it shows none. */
const onTheCard = (page: Page, id: string): Promise<{ width: number; height: number } | null> =>
  page.evaluate((nodeId) => {
    let handed: { width: number; height: number } | null = null
    window.__arch3d.bridge.root!.scene.getObjectByName(`node:${nodeId}`)?.traverse((part: object) => {
      const material = (part as { material?: { isMeshStandardMaterial?: boolean; map?: { image?: { width: number; height: number } } | null } }).material
      const picture = material?.isMeshStandardMaterial ? material.map?.image : undefined
      if (picture) handed = { width: picture.width, height: picture.height }
    })
    return handed
  }, id)

test('a shape that holds an SVG picture of 24 by 24 shows it at that size, and the drawing keeps the address as it came', async ({ page }) => {
  const said = saidInRed(page)
  await openApp(page)

  const shape = await lay(page, SAYS_24_BY_24)
  await expect.poll(() => onTheCard(page, shape)).toEqual({ width: 24, height: 24 })
  await expect.poll(showsThePicture(page, shape)).toBe(true)

  const written = await page.evaluate(async () => (await window.__arch3d.exportApi.exportDiagram('json', {})).blob.text())
  expect(written).toContain(JSON.stringify(SAYS_24_BY_24))
  expect(said).toEqual([])
})

test('a shape that holds an SVG picture which says a box and no size of its own shows the picture, 150 by 150', async ({ page }) => {
  const said = saidInRed(page)
  await openApp(page)

  const shape = await lay(page, SAYS_A_BOX_ALONE)
  await expect.poll(() => onTheCard(page, shape)).toEqual({ width: 150, height: 150 })
  await expect.poll(showsThePicture(page, shape)).toBe(true)
  expect(said).toEqual([])
})

test('a shape that holds an SVG picture which says nothing of its size shows the picture, 300 by 150', async ({ page }) => {
  const said = saidInRed(page)
  await openApp(page)

  const shape = await lay(page, SAYS_NO_SIZE)
  await expect.poll(() => onTheCard(page, shape)).toEqual({ width: 300, height: 150 })
  await expect.poll(showsThePicture(page, shape)).toBe(true)
  expect(said).toEqual([])
})
