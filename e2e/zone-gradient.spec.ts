import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { GRADIENT_COMMAND } from '../src/commands/defs/gradientWords.ts'
import { openApp, pictureAtRest } from './helpers.ts'

/**
 * A zone that is given a gradient by the list of commands and turned to the right by the row Fill: its floor is
 * drawn running from the one colour into the other, in the flat view and in the 3D view, at a half opacity where
 * the zone is fainter than that, and the connector and the name inside it are seen as before.
 */

/** A paddock, white and as faint as a zone comes, with two sheds and a path between them inside it. */
const PADDOCK = { id: 'n_paddock', kind: 'zone', x: 0, z: 0, label: '', size: { width: 720, depth: 360, height: 2 }, style: { fill: '#ffffff' } }
/** An opacity over a half, which the floor that runs follows. */
const STRONG = 0.6
const NAME_INK = '#00d26a'
const PATH_INK = '#ff2fa8'
const SHEDS = [
  { id: 'n_hay', kind: 'box', x: -200, z: -80, label: 'Hay', style: { fill: '#3b2f2f', textColor: NAME_INK, bold: true, fontSize: 24 } },
  { id: 'n_oats', kind: 'box', x: 200, z: -80, label: 'Oats', style: { fill: '#3b2f2f', textColor: NAME_INK, bold: true, fontSize: 24 } },
]
const PATH = { id: 'e_path', source: 'n_hay', target: 'n_oats', style: { color: PATH_INK, width: 4 } }

const draw = (page: Page): Promise<void> =>
  page.evaluate(
    ({ paddock, sheds, path }) => {
      const store = window.__app.useDoc.getState()
      store.newDocument('Paddock')
      const layerId = window.__app.useDoc.getState().doc.layers[0].id
      for (const shape of [paddock, ...sheds]) store.addNode({ layerId, ...shape })
      store.addEdge(path)
      window.__app.useUI.getState().select({ nodeIds: [], edgeIds: [] })
      window.__app.bridge.camera.fit('all', { animate: false })
    },
    { paddock: PADDOCK, sheds: SHEDS, path: PATH },
  )

const setView = (page: Page, mode: '2d' | '3d'): Promise<void> => page.evaluate((to) => window.__app.useUI.getState().setViewMode(to), mode)
const select = (page: Page, nodeIds: string[]): Promise<void> => page.evaluate((ids) => window.__app.useUI.getState().select({ nodeIds: ids, edgeIds: [] }), nodeIds)
const fillWords = (page: Page) =>
  page.evaluate((id) => {
    const style = window.__app.useDoc.getState().doc.nodes[id].style as Record<string, unknown>
    return Object.fromEntries(Object.entries(style).filter(([word]) => word.startsWith('fill')))
  }, PADDOCK.id)

/** What a picture of the stage shows: the floor along its width, and how many pixels the path and the names inside take. */
interface Seen {
  /** How light the first and the last quarter of the floor are (0 to 255), and how many colours stand between. */
  start: number
  end: number
  colours: number
  /** Of 48 places along the floor, how many are lighter than the place across from them in the other half. */
  lighterAtStart: number
  path: number
  names: number
}

/** Reads a picture of the page taken at rest: the floor at 48 places clear of the sheds, and the pixels in the inks of the path and of the names. */
async function seen(page: Page): Promise<Seen> {
  const picture = await pictureAtRest(page)
  return page.evaluate(
    async ({ png, paddock, places, pathInk, nameInk }) => {
      const { bridge } = window.__app
      const group = bridge.root.scene.getObjectByName(`node:${paddock.id}`)
      const camera = bridge.root.camera
      camera.updateMatrixWorld()
      group.updateWorldMatrix(true, false)
      const rect = bridge.root.gl.domElement.getBoundingClientRect()
      const image = await createImageBitmap(new Blob([Uint8Array.from(atob(png), (letter) => letter.charCodeAt(0))], { type: 'image/png' }))
      const canvas = document.createElement('canvas')
      canvas.width = image.width
      canvas.height = image.height
      const context = canvas.getContext('2d')!
      context.drawImage(image, 0, 0)
      const reach = paddock.size.width * 0.42
      const floor: Array<{ light: number; colour: string }> = []
      for (let at = 0; at < places; at++) {
        const onFloor = group.localToWorld(group.position.clone().set(-reach + (2 * reach * at) / (places - 1), paddock.size.height, paddock.size.depth * 0.3)).project(camera)
        const x = Math.round(rect.left + ((onFloor.x + 1) / 2) * rect.width)
        const y = Math.round(rect.top + ((1 - onFloor.y) / 2) * rect.height)
        const [r, g, b] = context.getImageData(x, y, 1, 1).data
        floor.push({ light: (r + g + b) / 3, colour: `${r} ${g} ${b}` })
      }
      const ink = (hex: string) => [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16))
      const near = (data: Uint8ClampedArray, at: number, wanted: number[]) => Math.abs(data[at] - wanted[0]) + Math.abs(data[at + 1] - wanted[1]) + Math.abs(data[at + 2] - wanted[2]) < 90
      const all = context.getImageData(Math.round(rect.left), Math.round(rect.top), Math.round(rect.width), Math.round(rect.height)).data
      let path = 0
      let names = 0
      for (let at = 0; at < all.length; at += 4) {
        if (near(all, at, ink(pathInk))) path++
        else if (near(all, at, ink(nameInk))) names++
      }
      const quarter = places / 4
      const mean = (some: typeof floor) => some.reduce((sum, one) => sum + one.light, 0) / some.length
      const half = places / 2
      return {
        start: mean(floor.slice(0, quarter)),
        end: mean(floor.slice(-quarter)),
        colours: new Set(floor.map((one) => one.colour)).size,
        lighterAtStart: floor.slice(0, half).filter((one, at) => one.light > floor[places - 1 - at].light).length,
        path,
        names,
      }
    },
    { png: picture.toString('base64'), paddock: PADDOCK, places: 48, pathInk: PATH_INK, nameInk: NAME_INK },
  )
}

/**
 * How much lighter (of 255) the first quarter of the floor is than the last where the run is seen: the two colours
 * that the command lays are a shade apart, and at a half opacity the quarters stand 23 apart or more; drawn as
 * faint as a zone comes they stand 8 apart at the most, which reads as one colour.
 */
const SEEN = 16
/** The floor is lighter where the run starts than where it ends, at every pair of places but the two at its middle, which may be one colour, through many colours. */
const runs = (floor: Seen): boolean => floor.lighterAtStart >= 23 && floor.start - floor.end > SEEN && floor.colours >= 40
const oneColour = (floor: Seen): boolean => floor.lighterAtStart < 23 && Math.abs(floor.start - floor.end) < 4 && floor.colours <= 8
/** The path and the names take the pixels that they took: an edge pixel in a hundred may fall to either side of the ink. */
const insideAsBefore = (now: Seen, before: Seen): boolean => before.path > 200 && before.names > 100 && Math.abs(now.path - before.path) <= before.path / 50 && Math.abs(now.names - before.names) <= before.names / 50

/** Opens the list of commands, types the words and presses Enter on the row of the command, which leads. */
async function runByList(page: Page, words: string, command: string): Promise<void> {
  await page.keyboard.press('ControlOrMeta+K')
  await expect(page.getByRole('combobox', { name: 'Find a command' })).toBeFocused()
  await page.keyboard.type(words)
  await expect(page.locator(`.palette__row[data-command="${command}"]`)).toHaveAttribute('aria-selected', 'true')
  await page.keyboard.press('Enter')
}

test('a zone given a gradient by the list of commands and turned to the right by the row Fill runs on its floor in the flat view and in the 3D view, hides nothing inside it, and is one colour again after Undo', async ({ page }) => {
  const errors = await openApp(page, 'sample=tiny&mode=2d')
  await draw(page)
  await page.getByRole('tab', { name: 'Design' }).click()
  const flatBefore = await seen(page)
  expect(oneColour(flatBefore), JSON.stringify(flatBefore)).toBe(true)
  await setView(page, '3d')
  const solidBefore = await seen(page)
  expect(oneColour(solidBefore), JSON.stringify(solidBefore)).toBe(true)

  await select(page, [PADDOCK.id])
  await runByList(page, 'gradient', GRADIENT_COMMAND)
  await expect.poll(() => fillWords(page)).toMatchObject({ fillFrom: '#ffffff' })
  // The colours of a zone stand under the fold "Look" of the right bar.
  const bar = page.getByTestId('inspector')
  await bar.getByRole('button', { name: 'Look', exact: true }).first().click()
  const right = bar.getByRole('radio', { name: 'Left to right' })
  await expect(right).toBeVisible()
  await right.click()
  await expect.poll(() => fillWords(page)).toMatchObject({ fillFrom: '#ffffff', fillDirection: 'right' })
  await select(page, [])

  const solid = await seen(page)
  expect(runs(solid), JSON.stringify(solid)).toBe(true)
  expect(insideAsBefore(solid, solidBefore), JSON.stringify([solid, solidBefore])).toBe(true)
  await setView(page, '2d')
  const flat = await seen(page)
  expect(runs(flat), JSON.stringify(flat)).toBe(true)
  expect(insideAsBefore(flat, flatBefore), JSON.stringify([flat, flatBefore])).toBe(true)

  // Said stronger than a half, the floor is as strong as the zone says.
  await page.evaluate(({ id, opacity }) => window.__app.useDoc.getState().updateNode(id, { style: { opacity } }), { id: PADDOCK.id, opacity: STRONG })
  const strong = await seen(page)
  expect(runs(strong) && strong.start > flat.start, JSON.stringify([strong, flat])).toBe(true)

  // The same page, no load between: the opacity, the turn and the gradient are taken back.
  await page.evaluate(() => {
    for (let taken = 0; taken < 3; taken++) window.__app.runCommand('edit.undo')
  })
  expect(await fillWords(page)).toEqual({ fill: '#ffffff' })
  const flatAgain = await seen(page)
  expect(oneColour(flatAgain), JSON.stringify(flatAgain)).toBe(true)
  expect(flatAgain).toEqual(flatBefore)
  await setView(page, '3d')
  const solidAgain = await seen(page)
  expect(oneColour(solidAgain), JSON.stringify(solidAgain)).toBe(true)
  expect(errors).toEqual([])
})
