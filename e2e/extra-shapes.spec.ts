import { existsSync, readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { lastNodeIds, nodeCount, openApp, stageCentre } from './helpers.ts'

/**
 * The pack of entity relationship shapes (examples/extra-shapes/er) in a workspace. The server's mark on the
 * page and its routes under /api/packs are stood in by the page's own routes, which hand the files of the
 * folder as they lie on the disk, so these cases run against a build with no server behind it. Everything
 * after the routes is real keys and a real pointer, in the classic interface and in the simple one.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const PACK = 'er'
const FOLDER = path.resolve(import.meta.dirname, '../examples/extra-shapes', PACK)
const fileOf = (name: string): string => readFileSync(path.join(FOLDER, name), 'utf8')
/** The names of a folder's files that end as said, without the ending. */
const namesIn = (folder: string, ending: string): string[] =>
  readdirSync(path.join(FOLDER, folder))
    .filter((name) => name.endsWith(ending))
    .map((name) => name.slice(0, -ending.length))

interface ShapeFile {
  name: string
  label?: string
  kind: string
  style?: { fill?: string }
  size: { width: number; depth: number; height?: number }
  order: number
}

const SMALL = JSON.parse(fileOf('superglass-pack.json')) as { name: string; about: string; release: string }
const ICONS = namesIn('icons', '.svg')
const SHAPES = namesIn('shapes', '.json')
  .map((id) => ({ id, text: fileOf(`shapes/${id}.json`), svg: existsSync(path.join(FOLDER, 'shapes', `${id}.svg`)) ? fileOf(`shapes/${id}.svg`) : null }))
  .map((shape) => ({ ...shape, says: JSON.parse(shape.text) as ShapeFile }))
  .sort((a, b) => a.says.order - b.says.order)

const INTERFACES = [
  { where: 'the classic interface', query: 'sample=tiny&mode=2d' },
  { where: 'the simple interface', query: 'sample=tiny&mode=2d&shell=lean' },
]

/** The page as a server that reads packs hands it out, and the server's three routes, answering with the folder's files. */
async function packInWorkspace(page: Page): Promise<void> {
  await page.route(
    (url) => url.pathname === '/',
    async (route) => {
      const response = await route.fetch()
      await route.fulfill({ response, body: (await response.text()).replace('<head>', '<head><meta name="superglass-packs" content="1">') })
    },
  )
  await page.route(
    (url) => url.pathname.startsWith('/api/packs'),
    async (route) => {
      const url = new URL(route.request().url())
      const asked = url.searchParams.getAll('name')
      const headers = { 'X-Content-Type-Options': 'nosniff' }
      if (url.pathname === '/api/packs') {
        const row = { id: PACK, name: SMALL.name, about: SMALL.about, release: SMALL.release, from: null, mark: '1', icons: ICONS, shapes: SHAPES.map((shape) => shape.id), left: [], faults: [] }
        return route.fulfill({ json: { folder: '/home/me/superglass-diagrams/packs', packs: [row], left: [], unread: null } })
      }
      if (url.pathname.endsWith('/shapes')) return route.fulfill({ json: { shapes: SHAPES.filter((shape) => asked.includes(shape.id)).map(({ id, text, svg }) => ({ id, text, svg })) }, headers })
      return route.fulfill({ json: { icons: asked.filter((name) => ICONS.includes(name)).map((name) => ({ name, svg: fileOf(`icons/${name}.svg`) })) }, headers })
    },
  )
}

/** Esc until no name is open, nothing is selected and no tool is in the hand: the next shape then lands on its own. */
async function letGo(page: Page): Promise<void> {
  for (let presses = 0; presses < 4; presses++) {
    const free = await page.evaluate(() => {
      const ui = window.__app.useUI.getState()
      return ui.tool === 'select' && ui.selection.nodeIds.length === 0 && ui.editing === null
    })
    if (free) return
    await page.keyboard.press('Escape')
  }
}

/** The last shape of the drawing, as much as a file says of a shape. */
function lastShape(page: Page): Promise<{ concept?: string; kind: string; label: string; size: { width: number; depth: number; height: number }; fill: string; picture: boolean }> {
  return page.evaluate(() => {
    const node = Object.values(window.__app.useDoc.getState().doc.nodes).at(-1) as { concept?: string; kind: string; label: string; size: { width: number; depth: number; height: number }; style: { fill: string }; artSvg?: string }
    return { concept: node.concept, kind: node.kind, label: node.label, size: node.size, fill: node.style.fill, picture: node.artSvg !== undefined }
  })
}

/** The places of a grid of four columns on the stage, row by row: under the card that an empty drawing shows, with room for the widest shape. */
function placeOf(index: number, centre: { x: number; y: number }): { x: number; y: number } {
  return { x: centre.x - 255 + (index % 4) * 170, y: centre.y - 60 + Math.floor(index / 4) * 110 }
}

for (const { where, query } of INTERFACES) {
  test(`the ER pack in a workspace: each of its eleven shapes lands by / as its file says; the five marks stand in My shapes, in ${where}`, async ({ page }) => {
    await packInWorkspace(page)
    const errors = await openApp(page, query)
    expect(SHAPES).toHaveLength(11)
    await expect.poll(() => page.evaluate(() => window.__app.allCommands().filter((one: { id: string }) => one.id.startsWith('insert.concept.x-er.')).length)).toBe(SHAPES.length)

    // The example's own shapes go, so that every place of the grid is free.
    await page.keyboard.press('ControlOrMeta+a')
    await page.keyboard.press('Delete')
    await expect.poll(() => nodeCount(page)).toBe(0)
    const centre = await stageCentre(page)

    for (const [index, { id, says, svg }] of SHAPES.entries()) {
      await letGo(page)
      await page.keyboard.press('/')
      await page.keyboard.type(says.name)
      const row = page.locator(`[role="option"][data-command="insert.concept.x-${PACK}.${id}"]`)
      await expect(row).toBeVisible()
      // The box inside a box leads the list once its whole name is typed: Enter would lay it.
      if (id === 'weak-entity') await expect(page.locator('[role="option"]').first()).toHaveAttribute('data-command', `insert.concept.x-${PACK}.${id}`)
      await row.click()
      await expect.poll(() => page.evaluate(() => window.__app.useUI.getState().tool)).toBe('place')
      const place = placeOf(index, centre)
      await page.mouse.click(place.x, place.y)
      await expect.poll(() => nodeCount(page)).toBe(index + 1)
      // The new shape's name opens a moment after the shape lands: it is waited for, so that the next Esc ends it.
      await expect.poll(() => page.evaluate(() => window.__app.useUI.getState().editing !== null)).toBe(true)

      const laid = await lastShape(page)
      expect(laid, id).toMatchObject({ concept: `x-${PACK}.${id}`, kind: svg === null ? says.kind : 'art', label: says.label ?? says.name, size: says.size, picture: svg !== null })
      if (says.style?.fill) expect(laid.fill, id).toBe(says.style.fill)
    }

    await letGo(page)
    const title = await page.evaluate(() => window.__app.allCommands().find((one: { id: string }) => one.id === 'insert.myShapes')!.title as string)
    await page.keyboard.press('ControlOrMeta+k')
    await page.keyboard.type(title)
    await page.keyboard.press('Enter')
    const dialog = page.getByRole('dialog', { name: 'My shapes' })
    const group = dialog.getByRole('region', { name: `${SMALL.name} · copied by hand` })
    const packRow = group.getByRole('button', { name: new RegExp(`^${SMALL.name}`) })
    await expect(packRow).toContainText('5 icons, 11 shapes')
    await packRow.click()
    for (const mark of ['One', 'Many', 'Zero or one', 'One or many', 'Zero or many']) await expect(group.getByRole('button', { name: mark, exact: true })).toBeVisible()
    await expect(group).not.toContainText('left out')

    // A press arms a mark and closes the list; the press on the drawing lays it as a picture.
    await group.getByRole('button', { name: 'Zero or many', exact: true }).click()
    await expect(dialog).toHaveCount(0)
    const free = placeOf(SHAPES.length, centre)
    await page.mouse.click(free.x, free.y)
    await expect.poll(() => nodeCount(page)).toBe(SHAPES.length + 1)
    expect(await lastShape(page)).toMatchObject({ kind: 'art', label: 'Zero or many', picture: true })
    expect((await lastNodeIds(page, 1))[0]).toBeTruthy()
    expect(errors).toEqual([])
  })
}
