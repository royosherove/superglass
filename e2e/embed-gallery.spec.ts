import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { expect, test } from '@playwright/test'
import { SCRIPT_LINE_BESIDE } from '../src/embed/block/besideNames.ts'
import { VIEWER_FILE } from '../src/embed/block/blockAddress.mjs'
import { BLOCK_CLASS } from '../src/embed/block/blockForm.ts'
import { STATE_ATTRIBUTE } from '../src/embed/loader/loaderStates.ts'
import { heardOf, ROOT } from './embedKit.ts'

// The page with several diagrams, as a person opens it from a folder with no network: every diagram comes to
// stand under its name, and the page asks for nothing but itself and the one viewer beside it.

const FOLDER = join(ROOT, 'test-results', 'embed-gallery')
const NAMES = ['Oven rota', 'Shop floor', 'Orders']

/** The makers of the page, loaded while this file runs: they import their neighbours without their endings, which the type check of this folder does not follow. */
interface Makers {
  blockOf: (diagram: object) => { div: string }
  pageOfMany: (title: string, diagrams: Array<{ name: string; element: string }>, scriptLine: string) => string
}

const source = (file: string): Promise<Partial<Makers>> => import(pathToFileURL(join(ROOT, file)).href)

test.beforeAll(async () => {
  test.setTimeout(300_000)
  mkdirSync(FOLDER, { recursive: true })
  const { buildViewer }: { buildViewer: (how: { folder: string; firstPageIn: string }) => Promise<unknown> } = await import(pathToFileURL(join(ROOT, 'scripts/build-viewer.mjs')).href)
  await buildViewer({ folder: FOLDER, firstPageIn: FOLDER })
  const { blockOf, pageOfMany } = { ...(await source('src/embed/block/blockTestkit.ts')), ...(await source('src/embed/block/pageOfMany.ts')) } as Makers
  const diagram: object = JSON.parse(readFileSync(join(ROOT, 'src/embed/build/firstPageDiagram.json'), 'utf8'))
  writeFileSync(join(FOLDER, 'gallery.html'), pageOfMany('A bakery', NAMES.map((name) => ({ name, element: blockOf({ ...diagram, name }).div })), SCRIPT_LINE_BESIDE))
})

test('a page of three diagrams opens from its file with no network, and each name leads to its diagram, live', async ({ page, context }) => {
  await context.setOffline(true)
  const asked = new Set<string>()
  page.on('request', (request) => asked.add(request.url()))
  const said = heardOf(page)
  const at = (name: string): string => pathToFileURL(join(FOLDER, name)).href
  await page.goto(at('gallery.html'))
  for (const name of NAMES) {
    await page.getByRole('navigation', { name: 'Diagrams' }).getByRole('link', { name }).click()
    const section = page.locator('section').filter({ has: page.getByRole('heading', { name }) })
    await expect(section).toBeInViewport()
    await expect(section.locator(`.${BLOCK_CLASS.written}`)).toHaveAttribute(STATE_ATTRIBUTE, 'shown', { timeout: 60_000 })
  }
  await expect(page.locator(`[${STATE_ATTRIBUTE}="shown"]`)).toHaveCount(NAMES.length)
  expect([...asked].filter((address) => address.startsWith('file:') || address.startsWith('http')).map((address) => address.split('#')[0]).sort()).toEqual([at('gallery.html'), at(VIEWER_FILE)].sort())
  expect(said).toEqual([])
})
