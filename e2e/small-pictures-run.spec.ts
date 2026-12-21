import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp } from './helpers.ts'

/**
 * A picture whose fill runs from one colour to the next shows that run in the small pictures: in the panel of
 * its shape and on its tile in "My shapes…". There it stands as an image, so that nothing of it is markup of
 * the page, at the place and the size of a picture with no run, and a press on it arms the shape as before.
 */

test.use({ viewport: { width: 1280, height: 720 } })

/** A pennant on a plate, 120 by 80: the plate runs from amber at its left edge to blue at its right edge. */
const PENNANT =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 80"><defs><linearGradient id="g1" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="120" y2="0"><stop offset="0" stop-color="#ffd43b"/><stop offset="1" stop-color="#1c7ed6"/></linearGradient></defs>' +
  '<rect x="4" y="4" width="112" height="72" rx="8" fill="url(#g1)" data-role="body"/><polygon points="60,20 100,40 60,60" fill="#ffffff"/></svg>'
/** The same pennant on a plate of one colour. */
const PLAIN_PENNANT =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 80"><rect x="4" y="4" width="112" height="72" rx="8" fill="#8ea989" data-role="body"/><polygon points="60,20 100,40 60,60" fill="#ffffff"/></svg>'

/** Adds a shape of a picture through the store and selects it; answers its id. */
const addPicture = (page: Page, label: string, artSvg: string, x: number): Promise<string> =>
  page.evaluate(
    ([name, text, at]) => {
      const { useDoc, useUI } = window.__app
      const id = useDoc.getState().addNode({ kind: 'art', artSvg: text, label: name, layerId: useDoc.getState().doc.layers[0].id, x: at, z: 260 }) as string
      useUI.getState().select({ nodeIds: [id], edgeIds: [] })
      return id
    },
    [label, artSvg, x] as const,
  )

const shapeCount = (page: Page) => page.evaluate(() => Object.keys(window.__app.useDoc.getState().doc.nodes).length)

/** The elements of the page that a picture could name a run by, or that say one: an id g with a number, a defs or a gradient in a small picture. */
const runsInPage = (page: Page) =>
  page.evaluate(() => [...document.querySelectorAll('[id]')].filter((element) => /^g[0-9]+$/.test(element.id)).length + document.querySelectorAll('.art-icon defs, .art-icon linearGradient, .art-icon radialGradient').length)

test('the panel shows the run of a picture: amber near one end of its image, blue near the other, and no id of the picture in the page', async ({ page }) => {
  await openApp(page, 'sample=tiny&mode=2d')
  await addPicture(page, 'Pennant', PENNANT, 300)
  // The panel shows the picture of the selected shape under its heading "Look", which starts folded.
  const side = page.getByRole('complementary', { name: 'Layers and properties' })
  await side.getByRole('button', { name: 'Look', exact: true }).click()
  const image = side.locator('img.insp-picture').first()
  await expect(image).toBeVisible()
  await expect.poll(() => image.evaluate((picture: HTMLImageElement) => picture.complete && picture.naturalWidth > 0)).toBe(true)
  const [left, right] = await image.evaluate((picture: HTMLImageElement) => {
    const canvas = document.createElement('canvas')
    canvas.width = 120
    canvas.height = 80
    const pen = canvas.getContext('2d')!
    pen.drawImage(picture, 0, 0, 120, 80)
    return [10, 110].map((x) => [...pen.getImageData(x, 12, 1, 1).data].slice(0, 3))
  })
  // Amber is 255, 212, 59 and blue 28, 126, 214: a twelfth of the way in from either end.
  expect(left[0]).toBeGreaterThan(200)
  expect(left[2]).toBeLessThan(110)
  expect(right[0]).toBeLessThan(90)
  expect(right[2]).toBeGreaterThan(170)
  expect(await runsInPage(page)).toBe(0)
})

test('kept in My shapes the picture is an image at the place and the size of a picture with no run, and a press on it arms the shape', async ({ page }) => {
  await openApp(page, 'sample=tiny&mode=2d')
  for (const [label, text, x] of [
    ['Plain pennant', PLAIN_PENNANT, 300],
    ['Pennant', PENNANT, 600],
  ] as const) {
    await addPicture(page, label, text, x)
    await page.evaluate(() => window.__app.runCommand('insert.keepShape'))
  }
  await page.evaluate(() => window.__app.runCommand('insert.myShapes'))
  const kept = page.getByRole('dialog', { name: 'My shapes' }).getByRole('region', { name: 'Kept in this browser' })
  const running = kept.getByRole('button', { name: 'Pennant', exact: true })
  const plain = kept.getByRole('button', { name: 'Plain pennant', exact: true })
  await expect(running.locator('.art-icon > img')).toBeVisible()
  await expect(plain.locator('.art-icon > svg')).toBeVisible()
  await expect(running.locator('.art-icon svg')).toHaveCount(0)

  // Read in one look at the page, until the list has opened: how far the image stands from where the markup of the
  // plain picture stands, each within its own tile, and how wide it is.
  const apart = () =>
    kept.evaluate((region) => {
      const within = (name: string, picture: string): number[] => {
        const tile = [...region.querySelectorAll('.my-shapes__add')].find((button) => button.querySelector('.my-shapes__name')?.textContent === name)!
        const [button, drawn] = [tile.getBoundingClientRect(), tile.querySelector(picture)!.getBoundingClientRect()]
        return [drawn.x - button.x, drawn.y - button.y, drawn.width, drawn.height]
      }
      const [image, markup] = [within('Pennant', '.art-icon > img'), within('Plain pennant', '.art-icon > svg')]
      return { apart: image.map((n, i) => Math.abs(n - markup[i])), size: [image[2], image[3]] }
    })
  await expect.poll(apart).toEqual({ apart: [0, 0, 0, 0], size: [72, 48] })
  expect(await runsInPage(page)).toBe(0)

  // A press that begins on the image arms the shape: the list closes, and the next press on the drawing places it.
  const before = await shapeCount(page)
  const box = (await running.locator('.art-icon > img').boundingBox())!
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
  await expect(page.getByRole('dialog', { name: 'My shapes' })).toHaveCount(0)
  expect(await shapeCount(page)).toBe(before)
  await page.mouse.click(560, 540)
  await expect.poll(() => shapeCount(page)).toBe(before + 1)
  const last = await page.evaluate(() => Object.values(window.__app.useDoc.getState().doc.nodes as Record<string, { label: string; artSvg?: string }>).at(-1)!)
  expect(last.label).toBe('Pennant')
  expect(last.artSvg).toContain('<linearGradient id="g1"')
})
