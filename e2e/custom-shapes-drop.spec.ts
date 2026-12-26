import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { CAD_NOT_DRAWN, takenWords } from '../src/drop/words.ts'
import { FILE_LIMITS } from '../src/files/limits.ts'
import { drag, edgeCount, openApp, shapeOnPage } from './helpers.ts'

/**
 * A file let go on the page becomes a shape where it was let go: an SVG drawing or a 3D item dragged in from
 * the file system is accepted as a shape, and so are icons, pictures and other files; connectors then join
 * such a shape like any other. The first cut: an SVG, a picture, an
 * icon and a shape written as parts. The second: any other file as a file shape that holds it and gives it back,
 * and one sentence for what was taken, for a drop beside the stage and for one while an export runs (with no
 * server, as these cases run, a file is kept inside the drawing; the upload is unit-tested and was seen on a
 * server). The files are made here and let go as a browser hands them over (a
 * DataTransfer with File objects); everything after the drop is real keys and a real pointer.
 */

test.use({ viewport: { width: 1280, height: 720 } })

interface Dropped {
  name: string
  type?: string
  /** The file's text. */
  text?: string
  /** A picture drawn in the page: its width in pixels (and its height where it is no square). */
  png?: number
  height?: number
  /** Left see-through around its disc, as an icon is. */
  clear?: boolean
}

interface Shape {
  id: string
  kind: string
  label: string
  x: number
  z: number
  width: number
  depth: number
  height: number
  parts: number
  artSvg: string
  picture: boolean
}

const HOUSE =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect x="10" y="40" width="80" height="55" fill="#2f9e44"/><path d="M5 42 L50 5 L95 42 Z" fill="#e8590c"/></svg>'
const SKY =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 90" width="240" height="180"><defs><linearGradient id="g" x2="0" y2="1"><stop offset="0" stop-color="#1c7ed6"/><stop offset="1" stop-color="#ffd43b"/></linearGradient></defs><rect width="120" height="90" fill="url(#g)"/><path d="M0 90 L40 40 L70 70 L90 55 L120 90 Z" fill="#2b8a3e"/><text x="8" y="18" font-size="12">Sky</text></svg>'
/** A small SVG drawing: 437 bytes, a gradient and a text. */
const LOSING =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 120" width="200" height="120"><defs><linearGradient id="g"><stop offset="0" stop-color="#1e88e5"/><stop offset="1" stop-color="#43a047"/></linearGradient></defs><rect x="5" y="5" width="190" height="110" rx="16" fill="url(#g)" stroke="#0d47a1" stroke-width="4"/><text x="100" y="70" font-size="34" text-anchor="middle" fill="#ffffff" font-family="sans-serif">HELLO</text></svg>'
const HOSTILE =
  '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 120 120" onload="window.__hit=1"><script>window.__hit=2</script><rect x="10" y="60" width="100" height="40" fill="#c2255c"/><foreignObject width="10" height="10"><body xmlns="http://www.w3.org/1999/xhtml" onload="window.__hit=3">x</body></foreignObject><image href="http://192.0.2.1/x.png" width="10" height="10"/><a xlink:href="javascript:window.__hit=4"><rect x="50" y="30" width="20" height="20" fill="#0a0"/></a></svg>'
const LEGO = {
  superglass: 'shape/1',
  name: 'Lego person',
  size: { width: 76, depth: 30, height: 104 },
  parts: [
    { is: 'box', at: [-13, 16, 0], size: [24, 32, 28], colour: '#1f5fbf' },
    { is: 'box', at: [13, 16, 0], size: [24, 32, 28], colour: '#1f5fbf' },
    { is: 'box', at: [0, 52, 0], size: [52, 40, 28], colour: '#d01c1f' },
    { is: 'cylinder', at: [-32, 52, 0], size: [11, 38], turn: [0, 0, -12], colour: '#d01c1f' },
    { is: 'cylinder', at: [32, 52, 0], size: [11, 38], turn: [0, 0, 12], colour: '#d01c1f' },
    { is: 'cylinder', at: [0, 88, 0], size: [30, 26], colour: '#f5c518' },
  ],
}

/**
 * Lets files go at a point of the page, and answers what was said while they were held, whether the page took the
 * drop, and the point of the sheet that was under the pointer at that moment (in the flat view: the camera looks
 * straight down).
 */
const letGo = (page: Page, files: Dropped[], at: { x: number; y: number }, alt = false) =>
  page.evaluate(
    async ({ files, at, alt }) => {
      const carried = new DataTransfer()
      for (const file of files) {
        let body: BlobPart = file.text ?? ''
        if (file.png) {
          const canvas = document.createElement('canvas')
          canvas.width = file.png
          canvas.height = file.height ?? file.png
          const pen = canvas.getContext('2d')!
          if (!file.clear) {
            pen.fillStyle = '#1c7ed6'
            pen.fillRect(0, 0, canvas.width, canvas.height)
          }
          pen.fillStyle = '#f08c00'
          pen.beginPath()
          pen.arc(canvas.width / 2, canvas.height / 2, Math.min(canvas.width, canvas.height) * 0.4, 0, 7)
          pen.fill()
          body = await new Promise<Blob>((done) => canvas.toBlob((blob) => done(blob!), 'image/png'))
        }
        carried.items.add(new File([body], file.name, { type: file.type ?? '' }))
      }
      const under = document.elementFromPoint(at.x, at.y)!
      const event = (type: string) => new DragEvent(type, { bubbles: true, cancelable: true, clientX: at.x, clientY: at.y, dataTransfer: carried, altKey: alt })
      under.dispatchEvent(event('dragenter'))
      under.dispatchEvent(event('dragover'))
      await new Promise((done) => setTimeout(done, 120))
      const hint = document.querySelector('[data-testid="drop-hint"]')?.textContent ?? null
      const { root } = window.__app.bridge
      root.camera.updateMatrixWorld()
      const stage = root.gl.domElement.getBoundingClientRect()
      const aim = root.camera.position.clone().set(((at.x - stage.left) / stage.width) * 2 - 1, 1 - ((at.y - stage.top) / stage.height) * 2, 0).unproject(root.camera)
      const drop = event('drop')
      under.dispatchEvent(drop)
      return { hint, taken: drop.defaultPrevented, aim: { x: aim.x as number, z: aim.z as number } }
    },
    { files, at, alt },
  )

const shapes = (page: Page): Promise<Shape[]> =>
  page.evaluate(() => {
    const { nodes } = (window.__app.useDoc.getState() as { doc: { nodes: Record<string, any> } }).doc
    return Object.values(nodes).map((node) => ({
      id: node.id,
      kind: node.kind,
      label: node.label,
      x: node.position.x,
      z: node.position.z,
      width: node.size.width,
      depth: node.size.depth,
      height: node.size.height,
      parts: node.parts?.parts.length ?? 0,
      artSvg: node.artSvg ?? '',
      picture: typeof node.imageSrc === 'string' && node.imageSrc.startsWith('data:image/'),
    }))
  })

/** Runs a command from the list of commands by its title, as a person types it: the title is read from the command. */
async function runFromList(page: Page, id: string): Promise<void> {
  const title = await page.evaluate((command) => window.__app.allCommands().find((one: { id: string }) => one.id === command)!.title as string, id)
  await page.keyboard.press('ControlOrMeta+k')
  await page.keyboard.type(title)
  await page.keyboard.press('Enter')
}

const steps = (page: Page) => page.evaluate(() => (window.__app.useDoc.getState() as { past: unknown[] }).past.length)
const selected = (page: Page) => page.evaluate(() => (window.__app.useUI.getState() as { selection: { nodeIds: string[] } }).selection.nodeIds)
const messages = (page: Page) => page.evaluate(() => (window.__app.useUI.getState() as { toasts: Array<{ message: string }> }).toasts.map((toast) => toast.message))

/**
 * Waits until the view has stood still for a second, looking in every frame. In AI factory it slides a while after
 * the stage is emptied and after a new shape is selected, and a file let go meanwhile is aimed at a sheet that moves.
 */
const viewAtRest = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<void>((done) => {
        const { camera } = window.__app.bridge.root
        const view = (): string => [...camera.position.toArray(), ...camera.quaternion.toArray(), camera.zoom].join(' ')
        let last = view()
        let since = performance.now()
        const look = (): void => {
          const now = view()
          if (now !== last) {
            last = now
            since = performance.now()
          }
          if (performance.now() - since >= 1000) done()
          else requestAnimationFrame(look)
        }
        requestAnimationFrame(look)
      }),
  )

/** Opens the app on an empty diagram: every shape of the small example is selected and deleted with the keys. */
async function openEmpty(page: Page, query: string): Promise<string[]> {
  const errors = await openApp(page, query)
  await page.keyboard.press('Escape')
  await page.keyboard.press('ControlOrMeta+a')
  await page.keyboard.press('Delete')
  await expect.poll(async () => (await shapes(page)).length).toBe(0)
  return errors
}

/** A shape that a file became, and the point of the sheet that was under the pointer when the file was let go. */
type Landed = Shape & { aim: { x: number; z: number } }

/** Lets one file go and answers the one shape it became. */
async function dropOne(page: Page, file: Dropped, at: { x: number; y: number }, alt = false): Promise<Landed> {
  const before = (await shapes(page)).map((shape) => shape.id)
  await viewAtRest(page)
  const { aim } = await letGo(page, [file], at, alt)
  await expect.poll(async () => (await shapes(page)).length).toBe(before.length + 1)
  return { ...(await shapes(page)).find((shape) => !before.includes(shape.id))!, aim }
}

/** The shape stands where its file was let go: on the grid, so a cell from the pointer at the most. */
async function expectWhereLetGo(page: Page, shape: Landed): Promise<void> {
  const cell = await page.evaluate(() => (window.__app.useDoc.getState() as { doc: { settings: { gridSize: number } } }).doc.settings.gridSize)
  expect(Math.abs(shape.x - shape.aim.x), `${shape.label} across`).toBeLessThanOrEqual(cell)
  expect(Math.abs(shape.z - shape.aim.z), `${shape.label} down`).toBeLessThanOrEqual(cell)
}

for (const app of ['factory', 'basic'] as const) {
  test.describe(`files let go on the stage, in ${app === 'factory' ? 'AI factory' : 'Basic'}`, () => {
    test('an SVG, a picture and an icon become named shapes where they were let go, one undo step each, and connect like any shape', async ({ page }) => {
      const errors = await openEmpty(page, `sample=tiny&mode=2d&app=${app}`)
      const before = await steps(page)

      // The three stand far enough apart that none has to make way for another (a shape never lands on a shape).
      const house = await dropOne(page, { name: 'house.svg', type: 'image/svg+xml', text: HOUSE }, { x: 250, y: 240 })
      expect(house).toMatchObject({ kind: 'art', label: 'House' })
      expect(house.artSvg).toContain('<path')
      await expectWhereLetGo(page, house)
      expect(await selected(page)).toEqual([house.id])
      expect(await steps(page)).toBe(before + 1)

      const photo = await dropOne(page, { name: 'team-photo.png', type: 'image/png', png: 160, height: 100 }, { x: 760, y: 240 })
      expect(photo).toMatchObject({ kind: 'image', label: 'Team photo', picture: true, width: 160, depth: 100 })
      await expectWhereLetGo(page, photo)
      expect(await selected(page)).toEqual([photo.id])
      expect(await steps(page)).toBe(before + 2)

      // An icon keeps its own size, a unit a pixel: it is not grown to 96.
      const bell = await dropOne(page, { name: 'bell-icon.png', type: 'image/png', png: 64, clear: true }, { x: 520, y: 590 })
      expect(bell).toMatchObject({ kind: 'image', label: 'Bell icon', width: 64, depth: 64 })
      await expectWhereLetGo(page, bell)

      // The Connect tool, from the drawing to the picture.
      const edges = await edgeCount(page)
      await page.keyboard.press('c')
      await drag(page, await shapeOnPage(page, house.id), await shapeOnPage(page, photo.id))
      expect(await edgeCount(page)).toBe(edges + 1)
      const ends = await page.evaluate(() => {
        const all = Object.values((window.__app.useDoc.getState() as { doc: { edges: Record<string, any> } }).doc.edges)
        const last = all[all.length - 1]
        return [last.source.nodeId, last.target.nodeId]
      })
      expect(ends).toEqual([house.id, photo.id])
      await page.keyboard.press('Escape')
      await page.keyboard.press('v')

      // One undo a file: the connector, then the icon, the picture and the drawing, each by one step.
      for (const left of [3, 2, 1, 0]) {
        await page.keyboard.press('ControlOrMeta+z')
        if (left === 3) continue
        await expect.poll(async () => (await shapes(page)).length).toBe(left)
      }
      expect(errors).toEqual([])
    })

    test('a shape written as parts stands where its file was let go, and parts that cannot be used are refused with what is wrong', async ({ page }) => {
      const errors = await openEmpty(page, `sample=tiny&mode=2d&app=${app}`)
      const lego = await dropOne(page, { name: 'lego-person.shape.json', type: 'application/json', text: JSON.stringify(LEGO) }, { x: 560, y: 380 })
      // The base of the figure: as wide as it stands, as deep as it is tall, so that its front picture lies whole on it.
      expect(lego).toMatchObject({ kind: 'art', label: 'Lego person', parts: 6, width: 120, depth: 147, height: 147 })
      await expectWhereLetGo(page, lego)
      expect(await selected(page)).toEqual([lego.id])

      const wrong = { ...LEGO, parts: [...LEGO.parts, { is: 'pyramid', at: [0, 0, 0], size: [1, 1, 1] }] }
      await letGo(page, [{ name: 'broken.shape.json', type: 'application/json', text: JSON.stringify(wrong) }], { x: 800, y: 300 })
      await expect.poll(async () => (await messages(page)).join(' ')).toContain('“broken.shape.json” was not added. "parts" cannot be used:')
      expect((await messages(page)).join(' ')).toContain('part 7: "is" must be one of')
      expect(await shapes(page)).toHaveLength(1)
      expect(errors).toEqual([])
    })

    test('201 files let go at once: the first 200 stand as cards and one sentence says that 1 was left out; Esc ends a second drop at its next file, and one sentence says how many were added', async ({ page }) => {
      // 200 cards take a page more than half a minute: the bound is this case's own.
      test.setTimeout(420_000)
      const errors = await openEmpty(page, `sample=tiny&mode=2d&app=${app}`)
      const notes = (count: number, word: string): Dropped[] => Array.from({ length: count }, (_, at) => ({ name: `${word}-${at + 1}.txt`, type: 'text/plain', text: `${word} ${at + 1}` }))
      await viewAtRest(page)
      await letGo(page, notes(201, 'note'), { x: 420, y: 380 })
      await expect.poll(async () => await messages(page), { timeout: 300_000 }).toContain('Only the first 200 files are taken at once. 1 was left out: add it again.')
      expect(await shapes(page)).toHaveLength(200)

      await letGo(page, notes(60, 'memo'), { x: 420, y: 520 })
      await expect.poll(async () => (await shapes(page)).length, { timeout: 60_000 }).toBeGreaterThan(200)
      expect(await messages(page)).toContain('Adding 60 files. Esc stops.')
      await page.keyboard.press('Escape')
      let stopped = ''
      await expect.poll(async () => (stopped = (await messages(page)).find((message) => message.startsWith('Stopped')) ?? ''), { timeout: 60_000 }).not.toBe('')
      const cards = (await shapes(page)).length - 200
      expect(cards).toBeGreaterThan(0)
      expect(cards).toBeLessThan(60)
      expect(stopped).toBe(`Stopped: ${cards} of 60 files ${cards === 1 ? 'was' : 'were'} added.`)
      expect(await messages(page)).not.toContain('Adding 60 files. Esc stops.')
      expect(await selected(page)).toHaveLength(cards)
      expect(errors).toEqual([])
    })

    test('an Esc that closes the list of commands does not end a drop that is under way: every file stands as a card and no stop is said', async ({ page }) => {
      // 120 cards take a page about a quarter of a minute: the bound is this case's own.
      test.setTimeout(300_000)
      const errors = await openEmpty(page, `sample=tiny&mode=2d&app=${app}`)
      const memos: Dropped[] = Array.from({ length: 120 }, (_, at) => ({ name: `memo-${at + 1}.txt`, type: 'text/plain', text: `memo ${at + 1}` }))
      await viewAtRest(page)
      await letGo(page, memos, { x: 420, y: 380 })
      await expect.poll(async () => (await shapes(page)).length, { timeout: 60_000 }).toBeGreaterThan(0)
      await page.keyboard.press('ControlOrMeta+k')
      const field = page.locator('.palette__field input')
      await expect(field).toBeFocused()
      await page.keyboard.press('Escape')
      await expect(field).toHaveCount(0)
      // The drop was under way at the key, and goes on to its last file.
      expect((await shapes(page)).length).toBeLessThan(memos.length)
      await expect.poll(async () => (await shapes(page)).length, { timeout: 240_000 }).toBe(memos.length)
      expect((await messages(page)).filter((message) => message.startsWith('Stopped'))).toEqual([])
      expect(errors).toEqual([])
    })

    test('two drops whose files are added at the same time say one sentence that counts the files of both', async ({ page }) => {
      test.setTimeout(300_000)
      const errors = await openEmpty(page, `sample=tiny&mode=2d&app=${app}`)
      const memos = (word: string): Dropped[] => Array.from({ length: 30 }, (_, at) => ({ name: `${word}-${at + 1}.txt`, type: 'text/plain', text: `${word} ${at + 1}` }))
      await viewAtRest(page)
      await letGo(page, memos('first'), { x: 420, y: 300 })
      await letGo(page, memos('second'), { x: 420, y: 520 })
      await expect.poll(async () => (await shapes(page)).length, { timeout: 240_000 }).toBe(60)
      const counted = async (): Promise<string[]> => (await messages(page)).filter((message) => message.includes('were added as shapes'))
      await expect.poll(counted, { timeout: 30_000 }).toEqual(['60 files were added as shapes, kept inside this drawing.'])
      expect(errors).toEqual([])
    })

    test('an Esc that closes the right-click menu does not end a drop that is under way: every file stands as a card and no stop is said', async ({ page }) => {
      // 120 cards take a page about a quarter of a minute: the bound is this case's own.
      test.setTimeout(300_000)
      const errors = await openEmpty(page, `sample=tiny&mode=2d&app=${app}`)
      const memos: Dropped[] = Array.from({ length: 120 }, (_, at) => ({ name: `memo-${at + 1}.txt`, type: 'text/plain', text: `memo ${at + 1}` }))
      await viewAtRest(page)
      await letGo(page, memos, { x: 420, y: 380 })
      await expect.poll(async () => (await shapes(page)).length, { timeout: 60_000 }).toBeGreaterThan(0)
      await page.mouse.click(420, 640, { button: 'right' })
      const menu = page.getByRole('menu')
      await expect(menu).toBeVisible()
      await page.keyboard.press('Escape')
      await expect(menu).toHaveCount(0)
      // The drop was under way at the key, and goes on to its last file.
      expect((await shapes(page)).length).toBeLessThan(memos.length)
      await expect.poll(async () => (await shapes(page)).length, { timeout: 240_000 }).toBe(memos.length)
      expect((await messages(page)).filter((message) => message.startsWith('Stopped'))).toEqual([])
      expect(errors).toEqual([])
    })

    test('a JSON file that is no diagram becomes a file shape that holds it and that a line joins, and no longer takes down the picture that came with it; a diagram whose first bytes tell nothing still opens', async ({ page }) => {
      const errors = await openEmpty(page, `sample=tiny&mode=2d&app=${app}`)
      const text = '{\n  "name": "shop",\n  "version": "1.0.0"\n}'
      const card = await dropOne(page, { name: 'package.json', type: 'application/json', text }, { x: 420, y: 380 })
      expect(card).toMatchObject({ kind: 'image', label: 'Package', width: 96, depth: 120, picture: false })
      await expectWhereLetGo(page, card)
      await expect.poll(async () => await messages(page)).toContain('“package.json” was added as the file “Package”, kept inside this drawing. Superglass found no diagram to open: it is kept as a file.')
      const kept = await page.evaluate((id) => {
        const { doc } = window.__app.useDoc.getState() as { doc: { files?: Record<string, { name: string; bytes: number; data?: string }>; nodes: Record<string, { file?: string }> } }
        const file = doc.files?.[doc.nodes[id].file ?? '']
        return file && { name: file.name, bytes: file.bytes, inside: file.data !== undefined }
      }, card.id)
      expect(kept).toEqual({ name: 'package.json', bytes: text.length, inside: true })

      await letGo(page, [{ name: 'data.json', type: 'application/json', text: '[1, 2, 3]' }, { name: 'logo.png', type: 'image/png', png: 64 }], { x: 640, y: 380 })
      await expect.poll(async () => (await shapes(page)).map((shape) => shape.label)).toEqual(['Package', 'Data', 'Logo'])

      // The Connect tool, from one file shape to the other: a line joins them like any shapes.
      const data = (await shapes(page)).find((shape) => shape.label === 'Data')!
      await page.keyboard.press('c')
      await drag(page, await shapeOnPage(page, card.id), await shapeOnPage(page, data.id))
      expect(await edgeCount(page)).toBe(1)
      await page.keyboard.press('Escape')
      await page.keyboard.press('v')

      // The saved diagram behind so much white space that its first bytes tell nothing: only its name and its type call it a diagram.
      const saved = await page.evaluate(() => JSON.stringify((window.__app.useDoc.getState() as { doc: unknown }).doc))
      await page.keyboard.press('ControlOrMeta+a')
      await page.keyboard.press('Delete')
      await expect.poll(async () => (await shapes(page)).length).toBe(0)
      await letGo(page, [{ name: 'backup.json', type: 'application/json', text: `${' '.repeat(1024)}${saved}` }], { x: 560, y: 380 })
      await expect.poll(async () => (await shapes(page)).map((shape) => shape.label)).toEqual(['Package', 'Data', 'Logo'])
      expect(await edgeCount(page)).toBe(1)
      expect(errors).toEqual([])
    })
  })
}

test.describe('what a dropped file is, is told by what is in it', () => {
  test('a picture named as an SVG is a picture, and an SVG with no type and another ending is a drawing', async ({ page }) => {
    await openEmpty(page, 'sample=tiny&mode=2d')
    expect(await dropOne(page, { name: 'lies.svg', type: 'image/svg+xml', png: 80 }, { x: 420, y: 300 })).toMatchObject({ kind: 'image', label: 'Lies', picture: true })
    expect(await dropOne(page, { name: 'house.txt', text: HOUSE }, { x: 700, y: 300 })).toMatchObject({ kind: 'art', label: 'House' })
  })

  test('three pictures of unequal sizes let go at once stand in a row in the order they were given, all selected', async ({ page }) => {
    await openEmpty(page, 'sample=tiny&mode=2d')
    const names = ['one.png', 'two.png', 'three.png']
    const sides = [100, 120, 80]
    await letGo(page, names.map((name, index) => ({ name, type: 'image/png', png: sides[index] })), { x: 560, y: 380 })
    await expect.poll(async () => (await shapes(page)).length).toBe(3)
    const landed = await shapes(page)
    expect(landed.map((shape) => shape.label)).toEqual(['One', 'Two', 'Three'])
    for (const [index, shape] of landed.entries()) {
      if (index === 0) continue
      const last = landed[index - 1]
      expect(shape.x - last.x, `${shape.label} stands to the right of ${last.label}, clear of it`).toBeGreaterThanOrEqual((shape.width + last.width) / 2)
      expect(shape.z, `${shape.label} stands in the row of ${last.label}`).toBeCloseTo(last.z)
    }
    expect((await selected(page)).sort()).toEqual(landed.map((shape) => shape.id).sort())
  })

  test('a CAD file and any other file become file shapes that hold them, each named after its file and said in one sentence; an empty file is told it is empty; the page stays', async ({ page }) => {
    await openEmpty(page, 'sample=tiny&mode=2d')
    const address = page.url()
    const step = 'ISO-10303-21;\nHEADER;\nENDSEC;\nDATA;\nENDSEC;\nEND-ISO-10303-21;\n'
    const model = await dropOne(page, { name: 'part.step', text: step }, { x: 420, y: 380 })
    expect(model).toMatchObject({ kind: 'image', label: 'Part', width: 96, depth: 120, picture: false })
    await expect.poll(async () => await messages(page)).toContain(`“part.step” was added as the file “Part”, kept inside this drawing. ${CAD_NOT_DRAWN}: it is kept as a file.`)
    const before = await steps(page)
    await letGo(page, [{ name: 'spec.pdf', type: 'application/pdf', text: '%PDF-1.4 a page' }, { name: 'notes.txt', type: 'text/plain', text: 'a text' }], { x: 640, y: 380 })
    await expect.poll(async () => await messages(page)).toContain('2 files were added as shapes, kept inside this drawing.')
    expect((await shapes(page)).map((shape) => shape.label)).toEqual(['Part', 'Spec', 'Notes'])
    expect(await steps(page), 'one undo step a file').toBe(before + 2)
    const kept = await page.evaluate(() => {
      const { doc } = window.__app.useDoc.getState() as { doc: { files?: Record<string, { name: string; type: string; data?: string }>; nodes: Record<string, { file?: string }> } }
      return Object.values(doc.nodes).map((node) => {
        const file = doc.files?.[node.file ?? '']
        return file ? `${file.name} ${file.type} ${file.data ? 'inside the drawing' : 'in the store'}` : 'no file'
      })
    })
    expect(kept).toEqual(['part.step text/plain inside the drawing', 'spec.pdf application/pdf inside the drawing', 'notes.txt text/plain inside the drawing'])
    await letGo(page, [{ name: 'empty.txt', type: 'text/plain', text: '' }], { x: 560, y: 480 })
    await expect.poll(async () => await messages(page)).toContain('“empty.txt” is empty, so nothing was added.')
    expect(await shapes(page)).toHaveLength(3)
    expect(page.url()).toBe(address)
  })

  test('a file filled with the marks that may stand before an SVG is told at once: its sentence comes and a press on a shape still selects it', async ({ page }) => {
    await openEmpty(page, 'sample=tiny&mode=2d')
    const picture = await dropOne(page, { name: 'bell-icon.png', type: 'image/png', png: 64 }, { x: 420, y: 380 })
    // 1,024 bytes of the shortest thing that may stand before an SVG's element, and no element after them.
    const marks = await dropOne(page, { name: 'marks.xml', text: '<??>'.repeat(256) }, { x: 700, y: 380 })
    expect(marks).toMatchObject({ kind: 'image', label: 'Marks', picture: false })
    await expect.poll(async () => await messages(page)).toContain('“marks.xml” was added as the file “Marks”, kept inside this drawing.')
    expect(await selected(page)).toEqual([marks.id])
    const at = await shapeOnPage(page, picture.id)
    await page.mouse.click(at.x, at.y)
    await expect.poll(async () => await selected(page), { timeout: 2000 }).toEqual([picture.id])
  })

  test('a STEP or an IGES file is kept as a file, and the sentence says plainly that Superglass does not draw CAD files yet', async ({ page }) => {
    await openEmpty(page, 'sample=tiny&mode=2d')
    const step = await dropOne(page, { name: 'bracket.step', text: "ISO-10303-21;\nHEADER;\nFILE_DESCRIPTION(('a bracket'),'2;1');\nENDSEC;\n" }, { x: 420, y: 380 })
    expect(step).toMatchObject({ kind: 'image', label: 'Bracket', width: 96, depth: 120, picture: false })
    await expect.poll(async () => await messages(page)).toContain('“bracket.step” was added as the file “Bracket”, kept inside this drawing. Superglass does not draw CAD files (STEP, IGES) yet: it is kept as a file.')
    // An IGES file whose bytes say nothing is told by the ending of its name; while it is held, its type says what it is.
    const held = await letGo(page, [{ name: 'plate.igs', type: 'model/iges', text: 'a plate' }], { x: 640, y: 380 })
    expect(held.hint).toBe('Drop to add this CAD file as a file. Superglass does not draw CAD files (STEP, IGES) yet')
    await expect.poll(async () => await messages(page)).toContain('“plate.igs” was added as the file “Plate”, kept inside this drawing. Superglass does not draw CAD files (STEP, IGES) yet: it is kept as a file.')
    expect((await shapes(page)).map((shape) => shape.label)).toEqual(['Bracket', 'Plate'])
  })

  test('an FBX file is kept as a file and told what to export instead; a Blender file and a USD file let go together are told once', async ({ page }) => {
    await openEmpty(page, 'sample=tiny&mode=2d')
    const fbx = await dropOne(page, { name: 'crate.fbx', text: '; FBX 7.4.0 project file\nFBXHeaderExtension:  {\n}\n' }, { x: 420, y: 380 })
    expect(fbx).toMatchObject({ kind: 'image', label: 'Crate', width: 96, depth: 120, picture: false })
    await expect.poll(async () => await messages(page)).toContain('Superglass does not read FBX files: export an STL, an OBJ or a GLB instead. “crate.fbx” was added as the file “Crate”, kept inside this drawing.')
    await letGo(page, [{ name: 'lamp.blend', text: 'BLENDER-v293REND' }, { name: 'lamp.usda', text: '#usda 1.0\ndef Xform "Lamp"\n{\n}\n' }], { x: 640, y: 380 })
    await expect.poll(async () => await messages(page)).toContain('2 files were added as shapes, kept inside this drawing. Superglass does not read USD or Blender files: export an STL, an OBJ or a GLB instead.')
    expect((await shapes(page)).map((shape) => shape.label)).toEqual(['Crate', 'Lamp', 'Lamp'])
  })

  test('a held Collada file whose type names it says before it is let go that it is added as a file, and what to export instead', async ({ page }) => {
    await openEmpty(page, 'sample=tiny&mode=2d')
    const collada = '<?xml version="1.0" encoding="utf-8"?>\n<COLLADA version="1.4.1"><asset/></COLLADA>\n'
    const held = await letGo(page, [{ name: 'lamp.dae', type: 'model/vnd.collada+xml', text: collada }], { x: 420, y: 380 })
    expect(held.hint).toBe('Drop to add it as a file. Superglass does not read Collada files: export an STL, an OBJ or a GLB instead.')
    await expect.poll(async () => await messages(page)).toContain('Superglass does not read Collada files: export an STL, an OBJ or a GLB instead. “lamp.dae” was added as the file “Lamp”, kept inside this drawing.')
    expect(await shapes(page)).toMatchObject([{ kind: 'image', label: 'Lamp', width: 96, depth: 120, picture: false }])
  })

  test('a file let go beside the stage is refused before the browser can open it, and told where files go: nothing is added and the page stays', async ({ page }) => {
    await openEmpty(page, 'sample=tiny&mode=2d')
    const address = page.url()
    for (const file of [{ name: 'spec.pdf', type: 'application/pdf', text: '%PDF-1.4 a page' }, { name: 'logo.png', type: 'image/png', png: 64 }]) {
      expect((await letGo(page, [file], { x: 640, y: 14 })).taken).toBe(true)
    }
    await expect(page.getByText('Nothing was added. Let files go on the drawing itself, not on a panel or a bar.')).toBeVisible()
    await page.waitForTimeout(400)
    expect(await shapes(page)).toHaveLength(0)
    expect(page.url()).toBe(address)
  })

  test('a diagram file still opens, whatever it is named', async ({ page }) => {
    await openApp(page, 'sample=tiny&mode=2d')
    const saved = await page.evaluate(() => JSON.stringify((window.__app.useDoc.getState() as { doc: unknown }).doc))
    const count = (await shapes(page)).length
    await page.keyboard.press('ControlOrMeta+a')
    await page.keyboard.press('Delete')
    await expect.poll(async () => (await shapes(page)).length).toBe(0)
    await letGo(page, [{ name: 'backup.txt', type: 'text/plain', text: saved }], { x: 560, y: 380 })
    await expect.poll(async () => (await shapes(page)).length).toBe(count)
  })
})

test.describe('an SVG that is not whole in its shape', () => {
  test('says what was lost, a gradient among it, and offers the flat picture in its place', async ({ page }) => {
    await openEmpty(page, 'sample=tiny&mode=2d')
    const held = await letGo(page, [{ name: 'evening-sky.svg', type: 'image/svg+xml', text: SKY }], { x: 560, y: 380 })
    expect(held.hint).toBe('Drop to make a shape from this SVG, or hold Alt for a flat picture')
    await expect.poll(async () => (await shapes(page)).length).toBe(1)
    const [drawing] = await shapes(page)
    expect(drawing).toMatchObject({ kind: 'art', label: 'Evening sky' })
    // What was lost is said; that the shape was added is said by the plate of the offer, and not a second time.
    expect((await messages(page)).join(' ')).toBe("Words were drawn in the app's monospace font. For the exact lettering, convert them to outlines in a drawing tool. Gradients and patterns became flat colours.")

    const offer = page.getByTestId('drop-offer')
    await expect(offer).toContainText('“Evening sky” is not exactly as it was drawn.')
    const stepsBefore = await steps(page)
    await offer.getByRole('button', { name: 'Add as a picture instead' }).click()
    await expect.poll(async () => (await shapes(page)).map((shape) => shape.kind)).toEqual(['image'])
    const [picture] = await shapes(page)
    expect(picture).toMatchObject({ label: 'Evening sky', picture: true, x: drawing.x, z: drawing.z })
    expect(await selected(page)).toEqual([picture.id])
    expect(await steps(page)).toBe(stepsBefore + 1)
    await expect(offer).toHaveCount(0)

    // One undo brings the drawing back in the picture's place.
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(async () => (await shapes(page)).map((shape) => shape.kind)).toEqual(['art'])
  })

  test('the flat picture of a small drawing is small: an SVG of 437 bytes with a gradient grows the diagram by under 20,000 characters', async ({ page }) => {
    await openEmpty(page, 'sample=tiny&mode=2d')
    const written = () => page.evaluate(() => JSON.stringify((window.__app.useDoc.getState() as { doc: unknown }).doc).length)
    const empty = await written()
    await dropOne(page, { name: 'losing.svg', type: 'image/svg+xml', text: LOSING }, { x: 560, y: 380 })
    await page.getByTestId('drop-as-picture').click()
    await expect.poll(async () => (await shapes(page)).map((shape) => shape.kind)).toEqual(['image'])
    const [picture] = await shapes(page)
    expect(picture).toMatchObject({ label: 'Losing', width: 200, depth: 120 })
    expect((await written()) - empty).toBeLessThan(20_000)
  })

  test('the offer is also a command of the list, and goes when its shape is no longer the one selected', async ({ page }) => {
    await openEmpty(page, 'sample=tiny&mode=2d')
    await letGo(page, [{ name: 'evening-sky.svg', type: 'image/svg+xml', text: SKY }], { x: 560, y: 380 })
    await expect(page.getByTestId('drop-offer')).toBeVisible()
    await runFromList(page, 'insert.asPicture')
    await expect.poll(async () => (await shapes(page)).map((shape) => shape.kind)).toEqual(['image'])

    await letGo(page, [{ name: 'evening-sky.svg', type: 'image/svg+xml', text: SKY }], { x: 800, y: 250 })
    await expect(page.getByTestId('drop-offer')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.getByTestId('drop-offer')).toHaveCount(0)
  })

  test('with Alt held an SVG is a flat picture, and a whole drawing is offered nothing', async ({ page }) => {
    await openEmpty(page, 'sample=tiny&mode=2d')
    expect(await dropOne(page, { name: 'evening-sky.svg', type: 'image/svg+xml', text: SKY }, { x: 420, y: 300 }, true)).toMatchObject({ kind: 'image', label: 'Evening sky' })
    expect(await dropOne(page, { name: 'house.svg', type: 'image/svg+xml', text: HOUSE }, { x: 700, y: 300 })).toMatchObject({ kind: 'art' })
    // Each is said to be added, and nothing is said to be lost.
    await expect.poll(async () => await messages(page)).toEqual(['“evening-sky.svg” was added as the picture “Evening sky”.', '“house.svg” was added as the shape “House”.'])
    await expect(page.getByTestId('drop-offer')).toHaveCount(0)
  })

  test('a script, a handler, an outside picture and a javascript link in an SVG: none runs, none is kept, nothing is asked of the network', async ({ page }) => {
    const outside: string[] = []
    page.on('request', (request) => {
      if (!/^(https?:\/\/(127\.0\.0\.1|localhost)[:/]|data:|blob:)/.test(request.url())) outside.push(request.url())
    })
    await openEmpty(page, 'sample=tiny&mode=2d')
    const shape = await dropOne(page, { name: 'hostile.svg', type: 'image/svg+xml', text: HOSTILE }, { x: 560, y: 380 })
    expect(shape.kind).toBe('art')
    expect(shape.artSvg).not.toMatch(/script|onload|href|<image|foreignObject|javascript/i)
    expect(await page.evaluate(() => (window as unknown as { __hit?: number }).__hit ?? null)).toBeNull()
    expect(outside).toEqual([])
  })
})

test.describe('My shapes', () => {
  test('a dropped drawing is kept, is there in another diagram of this browser, is placed from the Insert menu with the keys, and is taken out again', async ({ page }) => {
    await openEmpty(page, 'sample=tiny&mode=2d')
    const house = await dropOne(page, { name: 'house.svg', type: 'image/svg+xml', text: HOUSE }, { x: 560, y: 380 })
    await runFromList(page, 'insert.keepShape')
    await expect.poll(async () => (await messages(page)).join(' ')).toContain('“House” is kept in my shapes, in this browser.')

    // Another diagram, in the same browser.
    await openApp(page, 'sample=dev-workflow&mode=2d')
    const before = (await shapes(page)).length
    await page.getByRole('menuitem', { name: 'Insert', exact: true }).or(page.getByRole('button', { name: 'Insert', exact: true })).first().click()
    await page.getByRole('menuitem', { name: /^My shapes…/ }).click()
    const dialog = page.getByRole('dialog', { name: 'My shapes' })
    await expect(dialog.getByRole('region', { name: 'In this diagram' })).toContainText('No shape of your own here yet.')
    const kept = dialog.getByRole('region', { name: 'Kept in this browser' })
    await expect(kept.getByRole('button', { name: 'House', exact: true })).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(dialog).toHaveCount(0)
    await expect.poll(async () => (await shapes(page)).length).toBe(before + 1)
    const placed = (await shapes(page)).at(-1)!
    expect(placed).toMatchObject({ kind: 'art', label: 'House', artSvg: house.artSvg, width: house.width, depth: house.depth })
    expect(await selected(page)).toEqual([placed.id])

    // The placed shape is one of the kept: it is taken out of them by the command, and the list says none is kept.
    await runFromList(page, 'insert.unkeepShape')
    await runFromList(page, 'insert.myShapes')
    await expect(dialog.getByRole('region', { name: 'Kept in this browser' })).toContainText('Nothing is kept yet.')
    await expect(dialog.getByRole('region', { name: 'In this diagram' }).getByRole('button', { name: 'House', exact: true })).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)
  })

  test('a figure and an icon are kept from the list itself, and a kept one is armed by a press and placed by a press on the stage; Esc lets go of an armed one', async ({ page }) => {
    await openEmpty(page, 'sample=tiny&mode=2d')
    await dropOne(page, { name: 'lego-person.shape.json', type: 'application/json', text: JSON.stringify(LEGO) }, { x: 420, y: 380 })
    await dropOne(page, { name: 'bell-icon.png', type: 'image/png', png: 64, clear: true }, { x: 760, y: 300 })
    await runFromList(page, 'insert.myShapes')
    const dialog = page.getByRole('dialog', { name: 'My shapes' })
    await dialog.getByRole('button', { name: 'Keep: Lego person' }).click()
    await dialog.getByRole('button', { name: 'Keep: Bell icon' }).click()
    // Said in the list's own line: a toast would lie over the list's title.
    await expect(dialog.locator('.my-shapes__said')).toContainText('“Bell icon” is kept in my shapes, in this browser.')
    expect((await messages(page)).join(' ')).not.toContain('is kept in my shapes')
    const kept = dialog.getByRole('region', { name: 'Kept in this browser' })
    await expect(kept.getByRole('button', { name: 'Lego person', exact: true })).toBeVisible()

    // The arrow keys walk the tiles, through both groups.
    await dialog.getByRole('region', { name: 'In this diagram' }).getByRole('button', { name: 'Lego person', exact: true }).focus()
    await page.keyboard.press('End')
    await expect(kept.getByRole('button', { name: 'Bell icon', exact: true })).toBeFocused()
    await page.keyboard.press('ArrowLeft')
    await expect(kept.getByRole('button', { name: 'Lego person', exact: true })).toBeFocused()
    // A press on a tile arms the shape, as a tile of the rail arms a concept: the list closes and nothing is added
    // until the stage is pressed.
    await kept.getByRole('button', { name: 'Bell icon', exact: true }).click()
    await expect(dialog).toHaveCount(0)
    expect(await shapes(page)).toHaveLength(2)
    await page.mouse.click(560, 540)
    await expect.poll(async () => (await shapes(page)).length).toBe(3)
    expect((await shapes(page)).at(-1)).toMatchObject({ kind: 'image', label: 'Bell icon', width: 64, depth: 64, picture: true })

    // Esc lets go of an armed shape: the next press on the stage places nothing.
    await runFromList(page, 'insert.myShapes')
    await page.getByRole('dialog', { name: 'My shapes' }).getByRole('region', { name: 'Kept in this browser' }).getByRole('button', { name: 'Lego person', exact: true }).click()
    await page.keyboard.press('Escape')
    await page.mouse.click(300, 560)
    await page.waitForTimeout(400)
    expect(await shapes(page)).toHaveLength(3)
  })
})

test('the plate of the offer stands at the top of the stage, and above the bottom bars while its shape is near the top', async ({ page }) => {
  await openEmpty(page, 'sample=tiny&mode=2d')
  const sky = { name: 'evening-sky.svg', type: 'image/svg+xml', text: SKY }
  const plate = page.getByTestId('drop-offer')
  await dropOne(page, sky, { x: 640, y: 440 })
  await expect(plate).toHaveAttribute('data-place', 'top')
  // Let go just under the plate: the shape that comes reaches up under it, and the plate goes to the stage's foot.
  await dropOne(page, sky, { x: 640, y: 180 })
  await expect(plate).toHaveAttribute('data-place', 'bottom')
  await viewAtRest(page)
  const [low, bars] = [await plate.boundingBox(), await page.getByRole('toolbar', { name: 'Zoom and grid' }).boundingBox()]
  expect(low!.y + low!.height, 'the plate is above the bottom bars').toBeLessThan(bars!.y)
  expect(low!.y, 'the plate is in the lower half of the page').toBeGreaterThan(360)
})

test('while a JSON file is held in AI factory the hint names all it may be: a diagram, a recorded run, a shape written as parts, any other JSON as a file', async ({ page }) => {
  await openEmpty(page, 'sample=tiny&mode=2d&app=factory')
  const held = await letGo(page, [{ name: 'lego-person.shape.json', type: 'application/json', text: JSON.stringify(LEGO) }], { x: 560, y: 380 })
  expect(held.hint).toBe('Drop to open this diagram, or a recorded run, or to add a shape written as parts, or any other JSON as a file')
  await expect.poll(async () => (await shapes(page)).map((shape) => shape.label)).toEqual(['Lego person'])
})

test('a held model and a held PDF say before they are let go what letting go adds', async ({ page }) => {
  await openEmpty(page, 'sample=tiny&mode=2d')
  const model = await letGo(page, [{ name: 'model.stl', type: 'model/stl', text: 'solid x\nendsolid x\n' }], { x: 560, y: 380 })
  expect(model.hint).toBe('Drop to add this 3D model')
  // A model is read off the page's thread, and a file that needs no reading stands at once: the model's shape is waited for before the next file is let go.
  await expect.poll(async () => (await shapes(page)).map((shape) => shape.label)).toEqual(['Model'])
  const paper = await letGo(page, [{ name: 'spec.pdf', type: 'application/pdf', text: '%PDF-1.4 a page' }], { x: 560, y: 380 })
  expect(paper.hint).toBe('Drop to add this file as a shape that holds it')
  await expect.poll(async () => (await shapes(page)).map((shape) => shape.label)).toEqual(['Model', 'Spec'])
})

/**
 * Holds a 3D model's file over the stage at each of these points in turn, as a browser tells a page of a held file
 * (its type and no byte), and answers for each where the square lies that marks its place, beside the point of the
 * sheet under the pointer, and how many frames it took to lie there. Then lets a binary STL of four triangles go
 * at the last point, and answers what was on the stage in the turn of the drop, in how many frames from then on
 * neither the square nor a shape was there, and in how many frames the model stood and the square went.
 */
const holdThenLetGo = (page: Page, points: Array<{ x: number; y: number }>) =>
  page.evaluate(async (points) => {
    const { root } = window.__app.bridge
    const stage = root.gl.domElement.getBoundingClientRect()
    const square = (): { x: number; z: number } | null => {
      const drawn = root.scene.getObjectByName('drop-spot')
      return drawn ? { x: drawn.position.x as number, z: drawn.position.z as number } : null
    }
    const tell = (type: string, at: { x: number; y: number }, carried: DataTransfer) =>
      document.elementFromPoint(at.x, at.y)!.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, clientX: at.x, clientY: at.y, dataTransfer: carried }))
    const held = new DataTransfer()
    held.items.add(new File([], 'part.stl', { type: 'model/stl' }))
    const seen: Array<{ square: { x: number; z: number } | null; aim: { x: number; z: number }; frames: number }> = []
    let last = JSON.stringify(square())
    for (const [index, at] of points.entries()) {
      if (index === 0) tell('dragenter', at, held)
      tell('dragover', at, held)
      // The place is shown with the next frame: looked for in every frame, 600 frames at the most.
      let frames = 0
      for (; frames < 600 && JSON.stringify(square()) === last; frames++) await new Promise(requestAnimationFrame)
      last = JSON.stringify(square())
      root.camera.updateMatrixWorld()
      const aim = root.camera.position.clone().set(((at.x - stage.left) / stage.width) * 2 - 1, 1 - ((at.y - stage.top) / stage.height) * 2, 0).unproject(root.camera)
      seen.push({ square: square(), aim: { x: aim.x as number, z: aim.z as number }, frames })
    }
    const corners = [
      [0, 0, 0],
      [10, 0, 0],
      [0, 10, 0],
      [0, 0, 10],
    ]
    const faces = [
      [0, 2, 1],
      [0, 1, 3],
      [0, 3, 2],
      [1, 2, 3],
    ]
    const stl = new DataView(new ArrayBuffer(84 + 50 * faces.length))
    stl.setUint32(80, faces.length, true)
    faces.forEach((face, f) => face.forEach((corner, c) => corners[corner].forEach((value, axis) => stl.setFloat32(84 + f * 50 + 12 + c * 12 + axis * 4, value, true))))
    const carried = new DataTransfer()
    carried.items.add(new File([stl.buffer], 'part.stl', { type: 'model/stl' }))
    tell('drop', points[points.length - 1], carried)
    const standing = (): number => Object.keys((window.__app.useDoc.getState() as { doc: { nodes: object } }).doc.nodes).length
    const atDrop = { square: square(), shapes: standing() }
    let empty = 0
    let framesToStand = 0
    for (; framesToStand < 600 && standing() === 0; framesToStand++) {
      if (square() === null) empty += 1
      await new Promise(requestAnimationFrame)
    }
    let framesToGo = 0
    for (; framesToGo < 600 && square() !== null; framesToGo++) await new Promise(requestAnimationFrame)
    return { seen, atDrop, empty, framesToStand, framesToGo, squareWent: square() === null }
  }, points)

test('while a 3D model is held over the drawing a square marks where it will stand and follows the pointer; let go, the square stays until the model stands in it', async ({ page }) => {
  await openEmpty(page, 'sample=tiny&mode=2d')
  await viewAtRest(page)
  const cell = await page.evaluate(() => (window.__app.useDoc.getState() as { doc: { settings: { gridSize: number } } }).doc.settings.gridSize)
  const { seen, atDrop, empty, framesToStand, framesToGo, squareWent } = await holdThenLetGo(page, [
    { x: 560, y: 380 },
    { x: 760, y: 300 },
    { x: 420, y: 260 },
  ])
  // What a run measured, for whoever reads many runs: the frames until the square lay at each point, until the model stood and until the square went (600 at the most).
  test.info().annotations.push({ type: 'frames', description: JSON.stringify({ toShow: seen.map(({ frames }) => frames), toStand: framesToStand, toGo: framesToGo }) })
  // At each of the three points the square lies under the pointer, on the grid: half a cell from it at the most.
  for (const [index, { square, aim }] of seen.entries()) {
    expect(square, `the square at point ${index + 1}`).not.toBeNull()
    expect(Math.abs(square!.x - aim.x), `point ${index + 1} across`).toBeLessThanOrEqual(cell / 2)
    expect(Math.abs(square!.z - aim.z), `point ${index + 1} down`).toBeLessThanOrEqual(cell / 2)
  }
  expect(new Set(seen.map(({ square }) => JSON.stringify(square))).size).toBe(3)
  // In the turn of the drop the square lies at the drop's point and nothing stands yet; from then on the place is never empty.
  expect(atDrop).toEqual({ square: seen[2].square, shapes: 0 })
  expect(empty, 'frames with neither the square nor the model').toBe(0)
  // The model stands with its middle on the square's point, and the square goes.
  expect(squareWent).toBe(true)
  await expect.poll(async () => (await shapes(page)).map((shape) => shape.label)).toEqual(['Part'])
  const [model] = await shapes(page)
  expect({ x: model.x, z: model.z }).toEqual(seen[2].square)
  expect(await page.evaluate(() => window.__app.bridge.root.scene.getObjectByName('drop-spot') !== undefined)).toBe(false)
})

test('a file let go while presenting is not added, and one sentence says to leave presenting', async ({ page }) => {
  await openEmpty(page, 'sample=tiny&mode=2d')
  await page.evaluate(() => window.__app.useUI.setState({ presenting: true }))
  const held = await letGo(page, [{ name: 'bell-icon.png', type: 'image/png', png: 64 }], { x: 560, y: 380 })
  expect(held.taken).toBe(true)
  await expect.poll(async () => await messages(page)).toContain('Leave presenting to add files.')
  expect(await shapes(page)).toHaveLength(0)
})

test('a file that is taken gets its sentence in sight: the file and the shape it became, by their names', async ({ page }) => {
  await openEmpty(page, 'sample=tiny&mode=2d')
  await dropOne(page, { name: 'house.svg', type: 'image/svg+xml', text: HOUSE }, { x: 480, y: 380 })
  await expect(page.getByText('“house.svg” was added as the shape “House”.')).toBeVisible()
  await dropOne(page, { name: 'bell-icon.png', type: 'image/png', png: 64 }, { x: 700, y: 380 })
  await expect(page.getByText('“bell-icon.png” was added as the picture “Bell icon”.')).toBeVisible()
})

test('a file let go while an export runs is not added, and one sentence says why', async ({ page }) => {
  await openEmpty(page, 'sample=tiny&mode=2d')
  await page.evaluate(() => window.__app.useUI.setState({ exporting: true }))
  const held = await letGo(page, [{ name: 'bell-icon.png', type: 'image/png', png: 64 }], { x: 560, y: 380 })
  expect(held.taken).toBe(true)
  await expect.poll(async () => await messages(page)).toContain('Nothing was added: an export is running. Drop the files again when it is done.')
  expect(await shapes(page)).toHaveLength(0)
})

test('an SVG let go with Alt held is kept light: its flat picture is under 40,000 characters of the diagram', async ({ page }) => {
  await openEmpty(page, 'sample=tiny&mode=2d')
  const flat = await dropOne(page, { name: 'evening-sky.svg', type: 'image/svg+xml', text: SKY }, { x: 560, y: 380 }, true)
  expect(flat).toMatchObject({ kind: 'image', label: 'Evening sky', picture: true })
  const characters = await page.evaluate((id) => (window.__app.useDoc.getState() as { doc: { nodes: Record<string, { imageSrc: string }> } }).doc.nodes[id].imageSrc.length, flat.id)
  expect(characters).toBeLessThan(40_000)
})

test('a file shape gives its file back: the panel names the file, its kind and its size, and "Download the file" saves the same bytes under the file\'s name', async ({ page }) => {
  await openEmpty(page, 'sample=tiny&mode=2d')
  const body = '%PDF-1.4 a page of a specification'
  const paper = await dropOne(page, { name: 'spec.pdf', type: 'application/pdf', text: body }, { x: 560, y: 380 })
  expect(await selected(page)).toEqual([paper.id])
  await expect(page.getByTestId('file-facts')).toHaveText(`“spec.pdf” (PDF), ${body.length} bytes`)
  const button = page.getByTestId('file-download')
  await expect(button).toHaveText('Download the file')
  await button.focus()
  const [download] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('Enter')])
  expect(download.suggestedFilename()).toBe('spec.pdf')
  const path = await download.path()
  expect(readFileSync(path, 'utf8')).toBe(body)
  // The button is in the window without a scroll of the panel: its section stands first.
  const box = await button.boundingBox()
  expect(box!.y + box!.height, 'the button\'s lower edge at 1280 x 720').toBeLessThan(720)
  // A double press on the shape gives the file back as well, and does not open its name for editing.
  const [again] = await Promise.all([page.waitForEvent('download'), page.mouse.dblclick(560, 380)])
  expect(again.suggestedFilename()).toBe('spec.pdf')
  expect(readFileSync(await again.path(), 'utf8')).toBe(body)
  expect(await page.evaluate(() => document.activeElement?.tagName)).not.toBe('TEXTAREA')
})

test('a file chosen with the keys goes the road of a drop: the command of Insert, From a file, Any file… adds it as a shape', async ({ page }) => {
  await openEmpty(page, 'sample=tiny&mode=2d')
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.evaluate(() => window.__app.runCommand('insert.file'))])
  await chooser.setFiles([{ name: 'meeting-notes.txt', mimeType: 'text/plain', buffer: Buffer.from('what was said') }])
  await expect.poll(async () => await messages(page)).toContain('“meeting-notes.txt” was added as the file “Meeting notes”, kept inside this drawing.')
  expect((await shapes(page)).map((shape) => shape.label)).toEqual(['Meeting notes'])
})

/**
 * Fills the drawing's table of files to its bound in one step of the page's own store: beside the entries that
 * stand, each further one is named by a shape of a diagram inside the drawing that no shape opens (as the
 * diagram of a shape that was cut stays), so nothing of them is drawn and the stage keeps the cards it has.
 */
const fillTable = (page: Page, bound: number) =>
  page.evaluate((bound) => {
    const { doc, apply } = window.__app.useDoc.getState() as { doc: Record<string, any>; apply: (recipe: (draft: Record<string, any>) => void) => void }
    const card = Object.values(doc.nodes)[0] as Record<string, unknown>
    const nodes: Record<string, unknown> = {}
    const files: Record<string, unknown> = { ...doc.files }
    for (let at = Object.keys(files).length + 1; at <= bound; at += 1) {
      files[`f${at}`] = { name: `kept ${at}.txt`, type: 'text/plain', bytes: 1, hash: at.toString(16).padStart(64, '0') }
      nodes[`names-f${at}`] = { ...card, id: `names-f${at}`, file: `f${at}` }
    }
    apply((draft) => {
      draft.files = files
      draft.diagrams = { ...draft.diagrams, names: { id: 'names', name: 'Names the files', layers: doc.layers, groundLayerId: doc.groundLayerId, nodes, edges: {}, views: [] } }
    })
  }, bound)

/** Of the drawing's table of files: how many entries it has, and of these ids what stands under each: the file's name, and whether its bytes are inside. */
const tableSays = (page: Page, ids: string[]) =>
  page.evaluate((ids) => {
    const files = ((window.__app.useDoc.getState() as { doc: { files?: Record<string, { name: string; data?: string }> } }).doc.files ?? {}) as Record<string, { name: string; data?: string }>
    const under = (id: string): string => (files[id] === undefined ? 'nothing' : `${files[id].name}${files[id].data === undefined ? '' : ', its bytes inside'}`)
    return { entries: Object.keys(files).length, under: ids.map(under) }
  }, ids)

const drawingAsText = (page: Page) => page.evaluate(() => JSON.stringify((window.__app.useDoc.getState() as { doc: unknown }).doc))

/** Deletes a card as a person does: a click on it, then the key. */
async function clickAndDelete(page: Page, id: string): Promise<void> {
  await viewAtRest(page)
  const at = await shapeOnPage(page, id)
  await page.mouse.click(at.x, at.y)
  await expect.poll(async () => await selected(page)).toEqual([id])
  await page.keyboard.press('Delete')
  await expect.poll(async () => (await shapes(page)).map((shape) => shape.id)).not.toContain(id)
}

test('a drawing whose table of files is full takes a dropped file once its cards were deleted, and one Undo brings the drawing back as it was, the deleted cards\' files with their bytes', async ({ page }) => {
  await openEmpty(page, 'sample=tiny&mode=2d')
  const notes = await dropOne(page, { name: 'notes.txt', text: 'a note to self' }, { x: 480, y: 380 })
  const spec = await dropOne(page, { name: 'spec.pdf', type: 'application/pdf', text: '%PDF-1.4 a page of a specification' }, { x: 760, y: 380 })
  await fillTable(page, FILE_LIMITS.entries)
  const last = `f${FILE_LIMITS.entries}`
  const next = `f${FILE_LIMITS.entries + 1}`
  const full = { entries: FILE_LIMITS.entries, under: ['notes.txt, its bytes inside', 'spec.pdf, its bytes inside', `kept ${FILE_LIMITS.entries}.txt`, 'nothing'] }
  expect(await tableSays(page, ['f1', 'f2', last, next])).toEqual(full)

  await clickAndDelete(page, notes.id)
  await clickAndDelete(page, spec.id)
  expect(await tableSays(page, ['f1', 'f2', last, next]), 'a deleted card leaves its entry').toEqual(full)
  const before = await drawingAsText(page)

  const plan = await dropOne(page, { name: 'plan.md', text: '# A plan' }, { x: 620, y: 300 })
  expect(plan).toMatchObject({ kind: 'image', label: 'Plan' })
  expect(await tableSays(page, ['f1', 'f2', last, next]), 'the two entries that nothing names are let go in the step that adds the file').toEqual({
    entries: FILE_LIMITS.entries - 1,
    under: ['nothing', 'nothing', `kept ${FILE_LIMITS.entries}.txt`, 'plan.md, its bytes inside'],
  })

  await page.keyboard.press('ControlOrMeta+z')
  await expect.poll(async () => (await shapes(page)).length).toBe(0)
  expect(await tableSays(page, ['f1', 'f2', last, next])).toEqual(full)
  expect(await drawingAsText(page), 'the drawing is as it was before the file was let go').toBe(before)
})

test('a file that the drawing keeps inside is not sent again where a server is: its second shape names the same entry, and the sentence still says kept inside this drawing', async ({ page }) => {
  // The server is stood in by the page's own routes: every request under /api is answered here, none leaves the machine, and an upload is written down.
  const uploads: string[] = []
  await page.route(
    (url) => url.pathname.startsWith('/api/'),
    (route) => {
      const url = new URL(route.request().url())
      if (route.request().method() === 'POST' && url.pathname === '/api/files') uploads.push(url.searchParams.get('name') ?? '')
      return route.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ error: 'No server stands here.' }) })
    },
  )
  await openEmpty(page, 'sample=tiny&mode=2d')
  const spec: Dropped = { name: 'spec.txt', type: 'text/plain', text: 'the same bytes of a specification' }
  const kept = '“spec.txt” was added as the file “Spec”, kept inside this drawing.'
  await dropOne(page, spec, { x: 480, y: 380 })
  await expect.poll(async () => await messages(page)).toEqual([kept])
  // From here the page has a server, and the same file is let go again.
  await page.evaluate(() => {
    ;(window.__app.useUI as unknown as { setState(state: { toasts: never[] }): void }).setState({ toasts: [] })
    window.__app.remote.useRemote.setState({ connected: true })
  })
  await dropOne(page, spec, { x: 700, y: 380 })
  await expect.poll(async () => await messages(page)).toEqual([kept])
  expect(uploads).toEqual([])
  const files = await page.evaluate(() => {
    const { doc } = window.__app.useDoc.getState() as { doc: { nodes: Record<string, { file?: string }>; files?: Record<string, { data?: string }> } }
    return { named: Object.values(doc.nodes).map((node) => node.file), inside: Object.values(doc.files ?? {}).map((file) => file.data !== undefined) }
  })
  expect(files.named).toHaveLength(2)
  expect(new Set(files.named).size).toBe(1)
  expect(files.inside).toEqual([true])
  // The stand-in does see an upload: a file that the drawing does not hold is sent.
  await letGo(page, [{ name: 'other.txt', type: 'text/plain', text: 'bytes that the drawing does not hold' }], { x: 600, y: 520 })
  await expect.poll(() => uploads).toEqual(['other.txt'])
})

test('a drawing that came with more bytes inside one entry than a drawing lays inside itself, under the hash of another file: that file, let go where a server is, is sent and is an entry of its own, and its shape gives back the bytes that were let go', async ({ page }) => {
  const size = FILE_LIMITS.inside + 10
  const head = '%PDF-1.4\n'
  const mine = head + 'A'.repeat(size - head.length)
  const theirs = head + 'Z'.repeat(size - head.length)
  const hashOf = (bytes: string | Buffer): string => createHash('sha256').update(bytes).digest('hex')
  // The server is stood in by the page's own routes, as a store: an upload is answered with the card of the bytes that came, and those bytes are given back by their hash. Nothing leaves the machine.
  const stored = new Map<string, Buffer>()
  await page.route(
    (url) => url.pathname.startsWith('/api/'),
    (route) => {
      const request = route.request()
      const url = new URL(request.url())
      const sent = request.method() === 'POST' && url.pathname === '/api/files' ? request.postDataBuffer() : null
      if (sent) {
        stored.set(hashOf(sent), sent)
        return route.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify({ hash: hashOf(sent), bytes: sent.length, type: 'application/pdf', name: url.searchParams.get('name') ?? '', known: false }) })
      }
      const kept = stored.get(url.pathname.slice('/api/files/'.length))
      return kept ? route.fulfill({ status: 200, contentType: 'application/pdf', body: kept }) : route.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ error: 'No server stands here.' }) })
    },
  )
  await openEmpty(page, 'sample=tiny&mode=2d')
  // The drawing from another hand: the open drawing's own text under another id and name, with the one entry in its table.
  const entry = { name: 'report.pdf', type: 'application/pdf', bytes: size, hash: hashOf(mine), data: `data:application/pdf;base64,${Buffer.from(theirs).toString('base64')}` }
  const drawing = { ...(JSON.parse(await drawingAsText(page)) as object), id: 'from-another-hand', name: 'From another hand', files: { f1: entry } }
  await letGo(page, [{ name: 'From another hand.superglass.json', type: 'application/json', text: JSON.stringify(drawing) }], { x: 640, y: 380 })
  await expect.poll(async () => await tableSays(page, ['f1']), { timeout: 30_000 }).toEqual({ entries: 1, under: ['report.pdf, its bytes inside'] })
  // From here the page has a server, and the file of that hash is let go.
  await page.evaluate(() => {
    ;(window.__app.useUI as unknown as { setState(state: { toasts: never[] }): void }).setState({ toasts: [] })
    window.__app.remote.useRemote.setState({ connected: true })
  })
  const report = await dropOne(page, { name: 'report.pdf', type: 'application/pdf', text: mine }, { x: 700, y: 380 })
  await expect.poll(async () => await messages(page)).toEqual([takenWords([{ file: 'report.pdf', shape: report.label, as: 'file', kept: 'server' }])])
  expect([...stored.keys()]).toEqual([hashOf(mine)])
  expect(await tableSays(page, ['f1', 'f2'])).toEqual({ entries: 2, under: ['report.pdf, its bytes inside', 'report.pdf'] })
  // What the shape gives back are the bytes that were let go.
  expect(await selected(page)).toEqual([report.id])
  await page.getByTestId('file-download').focus()
  const [download] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('Enter')])
  expect(hashOf(readFileSync(await download.path()))).toBe(hashOf(mine))
})
