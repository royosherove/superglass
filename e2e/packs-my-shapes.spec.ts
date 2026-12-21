import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { drag, edgeCount, inSimpleInterface, lastNodeIds, nodeCount, openApp, shapeOnPage, stageCentre, viewAtRest } from './helpers.ts'
import { pressOrRun } from './keys.ts'

/**
 * A pack of icons in "My shapes…": a person brings in icons and shapes of their own by copying files into
 * one folder. The server's mark on the page and its two routes are stood in by
 * the page's own routes, answering as the server does, so these cases run against a build with no server behind
 * it. Every picture of a pack is a stranger's, and one of these is hostile. Everything after the routes is real
 * keys and a real pointer, in the classic interface and in the simple one.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const ROUTER =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect x="10" y="30" width="80" height="40" rx="8" fill="#1c7ed6"/><circle cx="30" cy="50" r="6" fill="#ffffff"/></svg>'
/** The hostile drawing of e2e/custom-shapes-drop.spec.ts: a script, a handler, a page inside it, an outside picture and a javascript link. */
const HOSTILE =
  '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 120 120" onload="window.__hit=1"><script>window.__hit=2</script><rect x="10" y="60" width="100" height="40" fill="#c2255c"/><foreignObject width="10" height="10"><body xmlns="http://www.w3.org/1999/xhtml" onload="window.__hit=3">x</body></foreignObject><image href="http://192.0.2.1/x.png" width="10" height="10"/><a xlink:href="javascript:window.__hit=4"><rect x="50" y="30" width="20" height="20" fill="#0a0"/></a></svg>'
/** Nothing a shape could be made of. */
const WORDS_ONLY = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 40"><text x="4" y="20">Only words</text></svg>'

/** What the stand-in hands for a name, which is its file's without ".svg" as the server lists it: any other name's file is the router. */
const FILES: Record<string, string> = { 'trap': HOSTILE, 'only-words': WORDS_ONLY }

/** A shape's name and a pack's name of 40 letters each, the most either may have, and a hint of the most a hint may have: 120. */
const WIDE_SHAPE = 'Wide warehouse worker of the west wing 2'
const WIDE_PACK = 'Warehouse and workshop shapes of my team'
const LONG_HINT = `${Array.from({ length: 20 }, () => 'moves').join(' ')}.`

/** The files of a pack's shapes as the stand-in hands them, each as text: the router has a picture of its own, and one file calls its shape as a cloud calls a service. */
const SHAPE_FILES: Record<string, string> = {
  router: JSON.stringify({ name: 'Router', hint: 'Sends each request to the agent that can answer it', group: 'Agents', kind: 'hexagon', style: { fill: '#2f7de1' }, size: { width: 120, depth: 90, height: 24 }, words: 'dispatcher switchboard' }),
  crate: JSON.stringify({ name: 'Crate', hint: 'A box of work that travels as one', group: 'Work and code', kind: 'box', style: { fill: '#c98a2b' }, size: { width: 110, depth: 80, height: 40 }, run: { takes: 0.25 } }),
  lambda: JSON.stringify({ name: 'AWS Lambda', hint: 'Runs code', like: 'agent', onload: 'window.__hit=3' }),
  wordy: JSON.stringify({ name: WIDE_SHAPE, hint: LONG_HINT, group: 'Tools', kind: 'box' }),
}

const FOLDER = '/home/me/superglass-diagrams/packs'
const pack = (id: string, name: string, icons: string[], faults: string[] = [], left: string[] = []) => ({ id, name, about: '', release: '1.0.0', from: null, mark: '1', icons, shapes: [], left, faults })
const HELLO = pack('hello', 'Hello pack', ['router', 'trap', 'only-words'])
/** Where a pack was installed from, as the server says it of a row: a repository, a folder, a commit and a day of this file's own. */
const BUOYS_FROM = { host: 'github.com', owner: 'tidewater-yard', repo: 'signal-shapes', folder: 'sets/buoys', asked: 'v3', commit: '5eaf00d2'.repeat(5), at: '2026-10-19T16:45:00.000Z' }
/** The longest address that the server can say: 300 letters. */
const FAR_FROM = { ...BUOYS_FROM, owner: 't'.repeat(39), repo: 's'.repeat(100), folder: `${'b'.repeat(79)}/${'u'.repeat(79)}` }
const MANY = pack('many', 'Many', Array.from({ length: 30 }, (_, index) => `icon-${index + 1}`))
const BROKEN = pack('broken', '<b>Broken</b>', [], ['“superglass-pack.json” is not JSON: line 3.'])
/** What the server says of a kind of a pack that it leaves: of this pack it takes nothing else. */
const SOUNDS_LEFT = 'This pack brings "sounds", which this Superglass does not know: it was left. Update Superglass to take it.'
const SOUNDS = pack('sounds', 'Sounds', [], [], [SOUNDS_LEFT])
/** What the server says where "packs" is no folder of its own: why no pack is read, and what to do. */
const NO_FOLDER = '"packs" of this workspace is a link, not a folder of its own: no pack is read. Give it another name or take it away, then start Superglass again: it makes the folder.'
/** What the server says of pictures laid straight into the folder, with no folder of their own. */
const LOOSE = '2 pictures lie loose in "packs". Put them in a folder of their own: the folder\'s name is the pack\'s name.'
const READ_FROM = `Packs are read from ${FOLDER}: copy a folder of SVG pictures there and open this list again.`

const INTERFACES = [
  { where: 'the classic interface', query: 'sample=tiny&mode=2d' },
  { where: 'the simple interface', query: 'sample=tiny&mode=2d&shell=lean' },
]

/** The server's two routes stood in; answers what was asked of them, in order. `left` is what the server says of the folder itself, `unread` why it reads no pack. */
async function packRoutes(page: Page, packs: unknown[], left: string[] = [], unread: string | null = null): Promise<string[]> {
  const asked: string[] = []
  await page.route(
    (url) => url.pathname.startsWith('/api/packs'),
    async (route) => {
      const url = new URL(route.request().url())
      asked.push(`${url.pathname}${url.search}`)
      if (url.pathname === '/api/packs') return route.fulfill({ json: { folder: FOLDER, packs, left, unread } })
      if (url.pathname.endsWith('/shapes')) {
        const shapes = url.searchParams.getAll('name').flatMap((id) => (id in SHAPE_FILES ? [{ id, text: SHAPE_FILES[id], svg: id === 'router' ? HOSTILE : null }] : []))
        return route.fulfill({ json: { shapes }, headers: { 'X-Content-Type-Options': 'nosniff' } })
      }
      const icons = url.searchParams.getAll('name').map((name) => ({ name, svg: FILES[name] ?? ROUTER }))
      return route.fulfill({ json: { icons }, headers: { 'X-Content-Type-Options': 'nosniff' } })
    },
  )
  return asked
}

/** The page as a server that reads packs hands it out: with its mark (server/static.ts). */
async function markedForPacks(page: Page): Promise<void> {
  await page.route(
    (url) => url.pathname === '/',
    async (route) => {
      const response = await route.fetch()
      await route.fulfill({ response, body: (await response.text()).replace('<head>', '<head><meta name="superglass-packs" content="1">') })
    },
  )
}

/** The ids of the copied packs' shapes that the list of commands holds, in the order they were laid. */
function laidShapes(page: Page): Promise<string[]> {
  return page.evaluate(() =>
    window.__app
      .allCommands()
      .map((one: { id: string }) => one.id)
      .filter((id: string) => id.startsWith('insert.concept.x-'))
      .map((id: string) => id.slice('insert.concept.'.length)),
  )
}

/** What the hand holds and what is open: the tool, how many shapes are selected, whether a name is being typed. */
function atHand(page: Page): Promise<{ tool: string; selected: number; naming: boolean }> {
  return page.evaluate(() => {
    const ui = window.__app.useUI.getState()
    return { tool: ui.tool, selected: ui.selection.nodeIds.length, naming: ui.editing !== null }
  })
}

/** Esc until no name is open, nothing is selected and no tool is in the hand: the next shape then lands on its own. */
async function letGo(page: Page): Promise<void> {
  for (let presses = 0; presses < 4; presses++) {
    const { tool, selected, naming } = await atHand(page)
    if (tool === 'select' && selected === 0 && !naming) return
    await page.keyboard.press('Escape')
  }
}

/**
 * A press on the row of a copied shape, and the shape laid: one shape more. In the classic interface the press puts
 * the shape in the hand once its file is read, and a press on the drawing lays it at the place. In the simple
 * interface the press on the row lands the shape by itself, where the app finds room.
 */
async function pressRowAndLay(page: Page, concept: string, at: { x: number; y: number }): Promise<void> {
  const before = await nodeCount(page)
  await page.locator(`[role="option"][data-command="insert.concept.${concept}"]`).click()
  if (!(await inSimpleInterface(page))) {
    await expect.poll(async () => (await atHand(page)).tool).toBe('place')
    await page.mouse.click(at.x, at.y)
  }
  await expect.poll(() => nodeCount(page)).toBe(before + 1)
}

/** Lays a copied shape by "/", its words and a press on its row, and in the classic interface a press on the drawing; answers the new shape's id once its name stands open. */
async function layCopied(page: Page, typed: string, concept: string, at: { x: number; y: number }): Promise<string> {
  await letGo(page)
  await page.keyboard.press('/')
  await page.keyboard.type(typed)
  await expect(page.locator(`[role="option"][data-command="insert.concept.${concept}"]`)).toBeVisible()
  await pressRowAndLay(page, concept, at)
  // The new shape's name opens a moment after the shape lands: it is waited for, so that the next Esc ends it.
  await expect.poll(async () => (await atHand(page)).naming).toBe(true)
  const [id] = await lastNodeIds(page, 1)
  return id
}

/** Where the connection dot of a box's north side is drawn: 14 px outside the middle of that side. */
function northDot(page: Page, id: string): Promise<{ x: number; y: number }> {
  return page.evaluate((nodeId) => {
    const { useDoc, bridge } = window.__app
    const node = useDoc.getState().doc.nodes[nodeId] as { position: { x: number; z: number }; size: { depth: number } }
    const camera = bridge.root!.camera
    camera.updateMatrixWorld()
    const rect = bridge.root!.gl.domElement.getBoundingClientRect()
    const side = camera.position.clone().set(node.position.x, 0, node.position.z - node.size.depth / 2).project(camera)
    return { x: rect.left + ((side.x + 1) / 2) * rect.width, y: rect.top + ((1 - side.y) / 2) * rect.height - 14 }
  }, id)
}

/** The connectors of the drawing, each as the two shapes it joins. */
function joined(page: Page): Promise<string[]> {
  return page.evaluate(() =>
    Object.values(window.__app.useDoc.getState().doc.edges).map((edge) => {
      const { source, target } = edge as { source: { nodeId: string }; target: { nodeId: string } }
      return `${source.nodeId}>${target.nodeId}`
    }),
  )
}

/** The shape of the drawing that was laid of a concept, as much as a file says of it. */
function shapeOfConcept(page: Page, concept: string): Promise<{ kind: string; label: string; size: unknown; fill: string; picture: boolean; artSvg: string }> {
  return page.evaluate((id) => {
    const node = Object.values(window.__app.useDoc.getState().doc.nodes).find((one) => (one as { concept?: string }).concept === id) as
      | { kind: string; label: string; size: unknown; style: { fill: string }; artSvg?: string }
      | undefined
    if (!node) throw new Error(`no shape of ${id} in the drawing`)
    return { kind: node.kind, label: node.label, size: node.size, fill: node.style.fill, picture: node.artSvg !== undefined, artSvg: node.artSvg ?? '' }
  }, concept)
}

async function openMyShapes(page: Page) {
  const title = await page.evaluate(() => window.__app.allCommands().find((one: { id: string }) => one.id === 'insert.myShapes')!.title as string)
  await page.keyboard.press('ControlOrMeta+k')
  await page.keyboard.type(title)
  await page.keyboard.press('Enter')
  const dialog = page.getByRole('dialog', { name: 'My shapes' })
  await expect(dialog).toBeVisible()
  return dialog
}

/** Brings the properties of what is pressed into sight by their command, picked in the list of commands: in the simple interface they are away until a person asks for them. */
async function showProperties(page: Page): Promise<void> {
  const title = await page.evaluate(() => window.__app.allCommands().find((one: { id: string }) => one.id === 'view.panel.inspector')!.title as string)
  await page.keyboard.press('ControlOrMeta+k')
  await page.keyboard.type(title)
  await page.locator('[role="option"][data-command="view.panel.inspector"]').click()
}

interface Placed {
  kind: string
  label: string
  artSvg: string
}

const lastShape = (page: Page): Promise<Placed> =>
  page.evaluate(() => {
    const { nodes } = (window.__app.useDoc.getState() as { doc: { nodes: Record<string, { kind: string; label: string; artSvg?: string }> } }).doc
    const node = Object.values(nodes).at(-1)!
    return { kind: node.kind, label: node.label, artSvg: node.artSvg ?? '' }
  })

for (const { where, query } of INTERFACES) {
  test.describe(`A pack in My shapes, in ${where}`, () => {
    test('one pack is a closed row under its name, and none of its pictures is asked for before a press on it; a press on an icon and a press on the drawing lays a shape that holds its picture; a hostile picture runs nothing, keeps nothing and asks nothing of the network', async ({ page }) => {
      const outside: string[] = []
      page.on('request', (request) => {
        if (!/^(https?:\/\/(127\.0\.0\.1|localhost)[:/]|data:|blob:)/.test(request.url())) outside.push(request.url())
      })
      await markedForPacks(page)
      const asked = await packRoutes(page, [HELLO])
      const errors = await openApp(page, query)
      const before = await nodeCount(page)
      // The list of packs is asked once when the page starts, for their shapes; no picture until the list opens.
      await expect.poll(() => asked).toEqual(['/api/packs'])

      const dialog = await openMyShapes(page)
      const group = dialog.getByRole('region', { name: 'Hello pack', exact: true })
      const row = group.getByRole('button', { name: /^Hello pack/ })
      await expect(row).toContainText('3 pictures')
      await expect(row).toHaveAttribute('aria-expanded', 'false')
      // The only pack is closed like any other: the list was asked again at this opening, and no picture.
      expect(asked).toEqual(['/api/packs', '/api/packs'])
      await row.click()
      await expect(group.getByRole('button', { name: 'Router', exact: true })).toBeVisible()
      await expect(group.getByRole('button', { name: 'Trap', exact: true })).toBeVisible()
      await expect(group).toContainText('3 pictures')
      await expect(group).toContainText('1 picture of this pack is left out: no shape could be made of it.')
      expect(asked).toEqual(['/api/packs', '/api/packs', '/api/packs/hello/icons?name=router&name=trap&name=only-words'])
      // Nothing of the pack stands in the page as a picture's address, or as markup that could run or lead away.
      await expect(group.locator('img, image, script, foreignObject, a, [onload], [href]')).toHaveCount(0)

      // A press arms the icon and closes the list; the press on the drawing lays it.
      await group.getByRole('button', { name: 'Trap', exact: true }).click()
      await expect(dialog).toHaveCount(0)
      expect(await nodeCount(page)).toBe(before)
      const centre = await stageCentre(page)
      await page.mouse.click(centre.x, centre.y)
      await expect.poll(() => nodeCount(page)).toBe(before + 1)
      const placed = await lastShape(page)
      expect(placed).toMatchObject({ kind: 'art', label: 'Trap' })
      expect(placed.artSvg).toContain('<svg')
      expect(placed.artSvg).not.toMatch(/script|onload|href|<image|foreignObject|javascript/i)
      expect(await page.evaluate(() => (window as unknown as { __hit?: number }).__hit ?? null)).toBeNull()
      expect(outside).toEqual([])

      // The drawing holds the picture and names no pack: it opens the same with the pack gone.
      const drawing = await page.evaluate(() => JSON.stringify(window.__app.useDoc.getState().doc))
      expect(drawing).toContain(JSON.stringify(placed.artSvg))
      expect(drawing).not.toMatch(/api\/packs|Hello pack/)
      expect(errors).toEqual([])
    })

    test('several packs are rows with their counts that open on a press, by the keys too; "Show more" reads the next icons; Enter on an icon adds it; a pack that brings nothing says why, its name as text', async ({ page }) => {
      await markedForPacks(page)
      const asked = await packRoutes(page, [MANY, HELLO, BROKEN])
      const errors = await openApp(page, query)
      const before = await nodeCount(page)
      const dialog = await openMyShapes(page)
      const many = dialog.getByRole('region', { name: 'Many', exact: true })
      const manyRow = many.getByRole('button', { name: /^Many/ })
      await expect(manyRow).toHaveAttribute('aria-expanded', 'false')
      await expect(manyRow).toContainText('30 pictures')
      await expect(dialog.getByRole('region', { name: 'Hello pack', exact: true })).toContainText('3 pictures')
      // No picture is asked for while every row is closed: the list alone, when the page started and when this list opened.
      expect(asked).toEqual(['/api/packs', '/api/packs'])
      // Where the next pack goes stays in sight under the rows.
      await expect(dialog).toContainText(READ_FROM)

      await manyRow.focus()
      await page.keyboard.press('Enter')
      await expect(manyRow).toHaveAttribute('aria-expanded', 'true')
      await expect(many.locator('.my-shapes__add')).toHaveCount(24)
      await many.getByRole('button', { name: 'Show more' }).click()
      await expect(many.locator('.my-shapes__add')).toHaveCount(30)
      await expect(many.getByRole('button', { name: 'Show more' })).toHaveCount(0)
      expect(asked.slice(2).map((address) => new URL(address, 'http://127.0.0.1').searchParams.getAll('name').length)).toEqual([24, 6])

      // A name that holds markup is words. The closed row says in one clause why the pack is not read; open, the server's sentence says it whole.
      const broken = dialog.getByRole('region', { name: '<b>Broken</b>', exact: true })
      const brokenRow = broken.getByRole('button', { name: /Broken/ })
      await expect(brokenRow).toHaveAttribute('aria-expanded', 'false')
      await expect(brokenRow).toContainText('not read: “superglass-pack.json” is not JSON')
      await expect(brokenRow).not.toContainText('line 3')
      await brokenRow.click()
      await expect(broken).toContainText('“superglass-pack.json” is not JSON: line 3.')
      await expect(broken.locator('b')).toHaveCount(0)

      // The keys alone: Enter on an icon adds it in the middle and closes the list.
      await many.getByRole('button', { name: 'Icon 30', exact: true }).focus()
      await page.keyboard.press('Enter')
      await expect(dialog).toHaveCount(0)
      await expect.poll(() => nodeCount(page)).toBe(before + 1)
      expect(await lastShape(page)).toMatchObject({ kind: 'art', label: 'Icon 30' })
      expect(errors).toEqual([])
    })

    test('the open group of a pack that was installed from an address says where it is from in one line with one chip that is cut inside itself, at the usual text and at the largest; a closed group and a part that looks like markup say nothing of it', async ({ page }) => {
      const [less, greater] = [String.fromCodePoint(0x3c), String.fromCodePoint(0x3e)]
      const picture = `${less}img src=x onerror=window.__hit=7${greater}`
      const far = `${FAR_FROM.owner}/${FAR_FROM.repo}/${FAR_FROM.folder}`
      await markedForPacks(page)
      await packRoutes(page, [{ ...pack('buoys', 'Buoys pack', ['router']), from: BUOYS_FROM }, { ...pack('far', 'Far pack', ['router']), from: FAR_FROM }, { ...pack('odd', 'Odd pack', ['router']), from: { ...BUOYS_FROM, folder: picture } }])
      const looked = async (): Promise<void> => {
        const dialog = await openMyShapes(page)
        const lines = dialog.locator('[data-pack-from]')
        // Closed, no group says where its pack is from.
        await expect(dialog.getByRole('button', { name: /^Buoys pack/ })).toHaveAttribute('aria-expanded', 'false')
        await expect(lines).toHaveCount(0)
        for (const name of [/^Buoys pack/, /^Far pack/, /^Odd pack/]) await dialog.getByRole('button', { name }).click()
        await expect(dialog.getByRole('region', { name: 'Odd pack', exact: true }).getByRole('button', { name: 'Router', exact: true })).toBeVisible()
        await expect(lines).toHaveCount(2)
        expect(await lines.allTextContents()).toEqual(['From “tidewater-yard/signal-shapes/sets/buoys”, commit 5eaf00d, installed on 2026-10-19.', `From “${far}”, commit 5eaf00d, installed on 2026-10-19.`])
        expect(await dialog.locator('.k-namechip').allTextContents()).toEqual(['tidewater-yard/signal-shapes/sets/buoys', far])
        await expect(dialog.getByRole('region', { name: 'Odd pack', exact: true }).locator('[data-pack-from]')).toHaveCount(0)
        // The long address is cut inside its chip and widens nothing: each line stands inside its group.
        expect(await dialog.locator('.k-namechip').evaluateAll((chips) => chips.map((chip) => chip.scrollWidth > chip.clientWidth))).toEqual([false, true])
        for (const line of await lines.all()) {
          const [box, group] = [(await line.boundingBox())!, (await line.locator('xpath=ancestor::section[1]').boundingBox())!]
          expect(box.x >= group.x && box.x + box.width <= group.x + group.width).toBe(true)
        }
        expect(await dialog.evaluate((box) => box.scrollWidth <= box.clientWidth)).toBe(true)
        await expect(lines.locator('a, button, [tabindex], [title], [aria-label], [href]')).toHaveCount(0)
        await expect(dialog.locator('img, script, [onerror]')).toHaveCount(0)
      }
      await openApp(page, query)
      await looked()

      await page.evaluate(() => window.localStorage.setItem('superglass.textSize', JSON.stringify({ step: '150' })))
      await openApp(page, query)
      await looked()
      expect(await page.evaluate(() => (window as unknown as { __hit?: number }).__hit)).toBeUndefined()
    })

    test('a page whose server reads no packs asks nothing; one that reads them and has none says where to copy a pack', async ({ page }) => {
      const asked = await packRoutes(page, [])
      await openApp(page, query)
      const unmarked = await openMyShapes(page)
      await expect(unmarked.getByRole('region', { name: 'Kept in this browser' })).toBeVisible()
      await expect(unmarked).not.toContainText('pack')
      expect(asked).toEqual([])
      await page.keyboard.press('Escape')

      await markedForPacks(page)
      await openApp(page, query)
      const marked = await openMyShapes(page)
      await expect(marked).toContainText(`No pack here yet. Copy a folder of SVG pictures into ${FOLDER} and open this list again: its pictures stand here.`)
      expect(asked).toEqual(['/api/packs', '/api/packs'])
    })

    test('pictures that lie loose in the folder are counted with what to do, beside a pack and alone', async ({ page }) => {
      await markedForPacks(page)
      await packRoutes(page, [HELLO], [LOOSE])
      const errors = await openApp(page, query)
      const beside = await openMyShapes(page)
      await expect(beside.getByRole('region', { name: 'Hello pack', exact: true })).toContainText('3 pictures')
      await expect(beside).toContainText(READ_FROM)
      await expect(beside).toContainText(LOOSE)
      await page.keyboard.press('Escape')
      await expect(beside).toHaveCount(0)

      // The list is asked for at every opening: the routes laid last answer now.
      await packRoutes(page, [], [LOOSE])
      const alone = await openMyShapes(page)
      await expect(alone).toContainText(`No pack here yet. Copy a folder of SVG pictures into ${FOLDER}`)
      await expect(alone).toContainText(LOOSE)
      expect(errors).toEqual([])
    })

    test('a pack that brings nothing says why on its row and when it is opened; where the folder itself is not read, that is said in place of where to copy a pack', async ({ page }) => {
      await markedForPacks(page)
      await packRoutes(page, [HELLO, SOUNDS])
      const errors = await openApp(page, query)
      const dialog = await openMyShapes(page)
      const sounds = dialog.getByRole('region', { name: 'Sounds', exact: true })
      const row = sounds.getByRole('button', { name: /Sounds/ })
      await expect(row).toContainText('nothing taken: This pack brings "sounds"')
      await expect(row).not.toContainText('0 pictures')
      await row.click()
      await expect(sounds).toContainText(SOUNDS_LEFT)
      await expect(sounds).not.toContainText('This pack has no pictures to place.')
      await page.keyboard.press('Escape')
      await expect(dialog).toHaveCount(0)

      // The list is asked for at every opening: the routes laid last answer now.
      await packRoutes(page, [], [], NO_FOLDER)
      const unread = await openMyShapes(page)
      await expect(unread).toContainText(NO_FOLDER)
      await expect(unread).not.toContainText('Copy a folder')
      await expect(unread).not.toContainText(FOLDER)
      expect(errors).toEqual([])
    })

    test('a pack that brings shapes beside its icons says how many on its row, and once it is opened where they are found', async ({ page }) => {
      await markedForPacks(page)
      await packRoutes(page, [{ ...HELLO, shapes: ['router', 'crate'] }])
      const errors = await openApp(page, query)
      const dialog = await openMyShapes(page)
      const hello = dialog.getByRole('region', { name: 'Hello pack', exact: true })
      const row = hello.getByRole('button', { name: /Hello pack/ })
      await expect(row).toContainText('3 pictures, 2 shapes')
      await row.click()
      await expect(hello).toContainText('The 2 shapes of this pack are in the list of commands: press / and type a shape\'s name.')
      expect(errors).toEqual([])
    })

    test(`a copied pack's shape is a row after “/”, behind the list's own; ${where === 'the simple interface' ? 'a press on its row lays it' : 'a press on its row and a press on the drawing lay it'} as its file says, its picture as the importer rebuilt it`, async ({ page }) => {
      await markedForPacks(page)
      const asked = await packRoutes(page, [{ ...HELLO, shapes: ['router', 'crate', 'lambda'] }])
      const errors = await openApp(page, query)
      await expect.poll(() => laidShapes(page)).toEqual(['x-hello.router', 'x-hello.crate', 'x-hello.lambda'])
      expect(asked).toEqual(['/api/packs', '/api/packs/hello/shapes?name=router&name=crate&name=lambda'])

      // "router" finds shapes of the app's own first; the pack's stands behind them, with CloudFormation's types
      // of that name alone after it, and says whose it is in the app's words.
      await page.keyboard.press('/')
      await page.keyboard.type('router')
      const row = page.locator('[role="option"][data-command="insert.concept.x-hello.router"]')
      await expect(row).toContainText('Router · Hello pack')
      await expect(row).toContainText('Copied pack')
      const listed = await page.locator('[role="option"]').evaluateAll((rows) => rows.map((one) => one.getAttribute('data-command') ?? ''))
      expect(listed.slice(listed.indexOf('insert.concept.x-hello.router') + 1).filter((id) => !id.startsWith('insert.concept.AWS::'))).toEqual([])
      await expect(page.locator('[role="option"]').first()).not.toHaveAttribute('data-command', /x-hello/)
      // A file may call its shape as the app calls one of its own: the row says the pack beside it.
      await page.keyboard.press('ControlOrMeta+a')
      await page.keyboard.type('aws lambda')
      await expect(page.locator('[role="option"][data-command="insert.concept.x-hello.lambda"]')).toContainText('AWS Lambda · Hello pack')
      await expect(page.locator('[role="option"]').first()).not.toHaveAttribute('data-command', /x-hello/)

      // A press on its row arms it, and a press on a free place of the drawing lays it; in the simple interface the press on its row lays it.
      await page.keyboard.press('ControlOrMeta+a')
      await page.keyboard.type('router hello')
      const centre = await stageCentre(page)
      await pressRowAndLay(page, 'x-hello.router', { x: centre.x - 140, y: centre.y + 190 })
      // The pick asked for the router's one file and read its picture.
      expect(asked.slice(2)).toEqual(['/api/packs/hello/shapes?name=router&svg=1'])
      const router = await shapeOfConcept(page, 'x-hello.router')
      expect(router).toMatchObject({ label: 'Router', size: { width: 120, depth: 90, height: 24 }, picture: true })
      // The picture in the drawing is what the importer wrote: nothing of the hostile file's script, handler or link.
      expect(router.artSvg).not.toMatch(/script|onload|foreignObject|javascript:|href/i)
      expect(await page.evaluate(() => (window as unknown as { __hit?: number }).__hit)).toBeUndefined()
      expect(errors).toEqual([])
    })

    test('a copied shape picked by “/” while a shape is selected lands joined to it with its own picture, which is read at that pick and at no later one', async ({ page }) => {
      await markedForPacks(page)
      const asked = await packRoutes(page, [{ ...HELLO, shapes: ['router', 'crate'] }])
      const errors = await openApp(page, query)
      await expect.poll(() => laidShapes(page)).toEqual(['x-hello.router', 'x-hello.crate'])
      const centre = await stageCentre(page)
      const crate = await layCopied(page, 'crate hello', 'x-hello.crate', { x: centre.x - 140, y: centre.y + 190 })
      // One Esc ends the crate's name and leaves the crate selected.
      await page.keyboard.press('Escape')
      await expect.poll(() => atHand(page)).toEqual({ tool: 'select', selected: 1, naming: false })
      const before = { shapes: await nodeCount(page), arrows: await edgeCount(page), asked: asked.length }

      await page.keyboard.press('/')
      await page.keyboard.type('router hello')
      await expect(page.locator('[role="option"]').first()).toHaveAttribute('data-command', 'insert.concept.x-hello.router')
      await expect(page.locator('.palette__joins-says')).toHaveText('Connects from Crate')
      await page.keyboard.press('Enter')
      await expect.poll(() => nodeCount(page)).toBe(before.shapes + 1)
      const [router] = await lastNodeIds(page, 1)
      expect(await joined(page)).toContain(`${crate}>${router}`)
      expect(await edgeCount(page)).toBe(before.arrows + 1)
      const laid = await shapeOfConcept(page, 'x-hello.router')
      expect(laid).toMatchObject({ label: 'Router', size: { width: 120, depth: 90, height: 24 }, picture: true })
      expect(laid.artSvg).not.toMatch(/script|onload|foreignObject|javascript:|href/i)
      await expect.poll(async () => (await atHand(page)).naming).toBe(true)
      // The pick asked for the router's one file.
      expect(asked.slice(before.asked)).toEqual(['/api/packs/hello/shapes?name=router&svg=1'])

      // Picked again with the router selected, a second router lands joined to the first, and nothing is asked.
      await page.keyboard.press('Escape')
      await expect.poll(() => atHand(page)).toEqual({ tool: 'select', selected: 1, naming: false })
      await page.keyboard.press('/')
      await page.keyboard.type('router hello')
      await expect(page.locator('.palette__joins-says')).toHaveText('Connects from Router')
      await page.keyboard.press('Enter')
      await expect.poll(() => nodeCount(page)).toBe(before.shapes + 2)
      const [second] = await lastNodeIds(page, 1)
      expect(await joined(page)).toContain(`${router}>${second}`)
      expect(asked.slice(before.asked)).toHaveLength(1)
      expect(await page.evaluate(() => (window as unknown as { __hit?: number }).__hit)).toBeUndefined()
      expect(errors).toEqual([])
    })

    test('keys pressed while a picked shape\'s picture is on its way change nothing of the drawing: Backspace removes no shape, the app says that it reads, and the shape arrives joined', async ({ page }) => {
      await markedForPacks(page)
      await packRoutes(page, [{ ...HELLO, shapes: ['router', 'crate'] }])
      // The server keeps the answer to the pick's one request until the case lets it go.
      let handOver = (): void => undefined
      await page.route(
        (url) => url.pathname === '/api/packs/hello/shapes' && url.search === '?name=router&svg=1',
        async (route) => {
          await new Promise<void>((go) => (handOver = go))
          await route.fallback()
        },
      )
      const errors = await openApp(page, query)
      await expect.poll(() => laidShapes(page)).toEqual(['x-hello.router', 'x-hello.crate'])
      const centre = await stageCentre(page)
      const crate = await layCopied(page, 'crate hello', 'x-hello.crate', { x: centre.x - 140, y: centre.y + 190 })
      await page.keyboard.press('Escape')
      await expect.poll(() => atHand(page)).toEqual({ tool: 'select', selected: 1, naming: false })
      const before = { shapes: await nodeCount(page), arrows: await edgeCount(page), hand: await atHand(page) }

      await page.keyboard.press('/')
      await page.keyboard.type('router hello')
      await expect(page.locator('.palette__joins-says')).toHaveText('Connects from Crate')
      await page.keyboard.press('Enter')
      // A name typed at once and a letter taken back, before the picture is in.
      await page.keyboard.press('r')
      await page.keyboard.press('Backspace')
      await expect(page.getByText('Reading the picture of "Router · Hello pack"…').first()).toBeVisible()
      expect({ shapes: await nodeCount(page), arrows: await edgeCount(page), hand: await atHand(page) }).toEqual(before)

      handOver()
      await expect.poll(() => nodeCount(page)).toBe(before.shapes + 1)
      const [router] = await lastNodeIds(page, 1)
      expect(await joined(page)).toContain(`${crate}>${router}`)
      expect(await shapeOfConcept(page, 'x-hello.router')).toMatchObject({ label: 'Router', picture: true })
      // The word is taken back with the reading, and the simple interface's line no longer shows it then (the last case of this file holds the line).
      await expect.poll(() => page.evaluate(() => window.__app.useUI.getState().toasts.map((one: { message: string }) => one.message))).not.toContain('Reading the picture of "Router · Hello pack"…')
      expect(errors).toEqual([])
    })

    test('a page that starts with a pack of twenty shapes asks for the list and for the files once, and reads and keeps no picture: a pick lays the picture that is handed then', async ({ page }) => {
      const parts = Array.from({ length: 20 }, (_, index) => `part-${index + 1}`)
      const pictureIn = (fill: string): string => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect x="10" y="30" width="80" height="40" rx="8" fill="${fill}"/></svg>`
      const BLUE = '#1c7ed6'
      const RED = '#c2255c'
      let fill = BLUE
      const asked: string[] = []
      await markedForPacks(page)
      await page.route(
        (url) => url.pathname.startsWith('/api/packs'),
        async (route) => {
          const url = new URL(route.request().url())
          asked.push(`${url.pathname}${url.search}`)
          if (url.pathname === '/api/packs') return route.fulfill({ json: { folder: FOLDER, packs: [{ ...pack('parts', 'Parts', []), shapes: parts }], left: [], unread: null } })
          const shapes = url.searchParams.getAll('name').map((id) => ({ id, text: JSON.stringify({ name: `Part ${id.slice('part-'.length)}`, hint: 'A part with a picture of its own', group: 'Tools', kind: 'box' }), svg: pictureIn(fill) }))
          return route.fulfill({ json: { shapes }, headers: { 'X-Content-Type-Options': 'nosniff' } })
        },
      )
      // Every text the page parses is kept: a picture is read by parsing it.
      await page.addInitScript(() => {
        const parse = DOMParser.prototype.parseFromString
        const parsed: string[] = []
        ;(window as unknown as { __parsed: string[] }).__parsed = parsed
        DOMParser.prototype.parseFromString = function (this: DOMParser, text: string, type: DOMParserSupportedType) {
          parsed.push(text)
          return parse.call(this, text, type)
        }
      })
      const picturesRead = (): Promise<string[]> => page.evaluate(() => (window as unknown as { __parsed: string[] }).__parsed.filter((text) => text.includes('width="80" height="40"')))

      const errors = await openApp(page, query)
      await expect.poll(async () => (await laidShapes(page)).length).toBe(20)
      expect(asked).toEqual(['/api/packs', `/api/packs/parts/shapes?${parts.map((id) => `name=${id}`).join('&')}`])
      expect(await picturesRead()).toEqual([])

      // "My shapes…" asks for the list again, and nothing of a pack that did not change.
      await openMyShapes(page)
      await expect.poll(() => asked.length).toBe(3)
      await page.keyboard.press('Escape')
      await expect(page.getByRole('dialog', { name: 'My shapes' })).toHaveCount(0)
      expect(asked.slice(2)).toEqual(['/api/packs'])
      expect(await picturesRead()).toEqual([])

      // The pack's pictures are red by now. The picked shape wears the red one: nothing of the blue was kept.
      fill = RED
      await page.keyboard.press('/')
      await page.keyboard.type('part 20 parts')
      const centre = await stageCentre(page)
      await pressRowAndLay(page, 'x-parts.part-20', { x: centre.x - 140, y: centre.y + 190 })
      const part = await shapeOfConcept(page, 'x-parts.part-20')
      expect(part).toMatchObject({ label: 'Part 20', picture: true })
      expect(part.artSvg.toLowerCase()).toContain(RED)
      expect(part.artSvg.toLowerCase()).not.toContain(BLUE)
      expect(asked.slice(3)).toEqual(['/api/packs/parts/shapes?name=part-20&svg=1'])
      const read = await picturesRead()
      expect(read.length).toBeGreaterThan(0)
      expect(read.filter((text) => !text.includes(RED))).toEqual([])
      expect(errors).toEqual([])
    })

    test('“Copied pack” stands whole on the row of a copied shape whose title has 83 letters and whose hint has 120', async ({ page }) => {
      await markedForPacks(page)
      await packRoutes(page, [{ ...pack('wide', WIDE_PACK, []), shapes: ['wordy'] }])
      const errors = await openApp(page, query)
      await expect.poll(() => laidShapes(page)).toEqual(['x-wide.wordy'])
      await page.keyboard.press('/')
      await page.keyboard.type('warehouse')
      const row = page.locator('[role="option"][data-command="insert.concept.x-wide.wordy"]')
      await expect(row).toContainText(LONG_HINT)
      expect(LONG_HINT).toHaveLength(120)
      expect(await row.locator('.palette__title').textContent()).toHaveLength(83)
      const word = row.locator('.palette__whose')
      await expect(word).toHaveText('Copied pack')
      await expect(word).toBeInViewport({ ratio: 1 })
      // Whole: as wide as its words are, inside its row.
      const [box, around] = [await word.boundingBox(), await row.boundingBox()]
      const words = await word.evaluate((el) => {
        const range = document.createRange()
        range.selectNodeContents(el)
        return range.getBoundingClientRect().width
      })
      expect(box!.width).toBeGreaterThanOrEqual(words - 0.5)
      expect(box!.x).toBeGreaterThanOrEqual(around!.x)
      expect(box!.x + box!.width).toBeLessThanOrEqual(around!.x + around!.width)
      expect(errors).toEqual([])
    })

    test('where the server does not answer the list of packs, “My shapes…” says so in one sentence', async ({ page }) => {
      await markedForPacks(page)
      await page.route(
        (url) => url.pathname === '/api/packs',
        (route) => route.fulfill({ status: 500, json: { error: 'Something went wrong on the server.' } }),
      )
      const errors = await openApp(page, query)
      const dialog = await openMyShapes(page)
      await expect(dialog).toContainText('The packs of this workspace could not be read: the server did not answer. Close this list and open it again.')
      expect(errors.filter((error) => !error.includes('500'))).toEqual([])
    })

    test('an arrow joins two shapes of a copied pack: drawn with the Connect tool, and pulled out of a dot', async ({ page }) => {
      await markedForPacks(page)
      await packRoutes(page, [{ ...HELLO, shapes: ['router', 'crate'] }])
      const errors = await openApp(page, query)
      await expect.poll(() => laidShapes(page)).toEqual(['x-hello.router', 'x-hello.crate'])
      const centre = await stageCentre(page)
      const router = await layCopied(page, 'router hello', 'x-hello.router', { x: centre.x - 140, y: centre.y + 190 })
      const crate = await layCopied(page, 'crate hello', 'x-hello.crate', { x: centre.x + 140, y: centre.y + 190 })
      await letGo(page)
      // In the simple interface the crate lands where the app finds room, out of sight at first: the view glides to
      // show it, and the two places are read once it rests.
      if (await inSimpleInterface(page)) await viewAtRest(page)
      const before = await edgeCount(page)

      // The Connect tool: a press on the crate, a drag onto the router.
      await pressOrRun(page, 'tool.connect')
      await drag(page, await shapeOnPage(page, crate), await shapeOnPage(page, router))
      await expect.poll(() => edgeCount(page)).toBe(before + 1)
      expect(await joined(page)).toContain(`${crate}>${router}`)

      // That arrow taken back, and the same one pulled out of the dot at the crate's north side.
      await letGo(page)
      await page.keyboard.press('ControlOrMeta+z')
      await expect.poll(() => edgeCount(page)).toBe(before)
      const onCrate = await shapeOnPage(page, crate)
      await page.mouse.move(onCrate.x, onCrate.y, { steps: 6 })
      await page.waitForTimeout(400)
      const dot = await northDot(page, crate)
      await page.mouse.move(dot.x, dot.y, { steps: 8 })
      await drag(page, dot, await shapeOnPage(page, router))
      await expect.poll(() => edgeCount(page)).toBe(before + 1)
      expect(await joined(page)).toContain(`${crate}>${router}`)
      expect(errors).toEqual([])
    })

    test('two packs of one name are told apart: after “/” each of their shapes says its folder after the pack\'s name, and so does each pack\'s row in “My shapes…”; once one of the two is gone, the other says its name alone', async ({ page }) => {
      await markedForPacks(page)
      const twins = ['twin-a', 'twin-b'].map((folder) => ({ ...pack(folder, 'Twin pack', ['router']), shapes: ['crate'] }))
      await packRoutes(page, twins)
      const errors = await openApp(page, query)
      await expect.poll(() => laidShapes(page)).toEqual(['x-twin-a.crate', 'x-twin-b.crate'])
      const titleOf = (concept: string) => page.locator(`[role="option"][data-command="insert.concept.${concept}"] .palette__title`)
      await page.keyboard.press('/')
      await page.keyboard.type('crate twin')
      await expect(titleOf('x-twin-a.crate')).toHaveText('Crate · Twin pack (twin-a)')
      await expect(titleOf('x-twin-b.crate')).toHaveText('Crate · Twin pack (twin-b)')
      await page.keyboard.press('Escape')
      await expect(page.getByRole('listbox', { name: 'Commands' })).toHaveCount(0)

      const dialog = await openMyShapes(page)
      for (const folder of ['twin-a', 'twin-b']) await expect(dialog.getByRole('region', { name: `Twin pack (${folder})`, exact: true })).toContainText('1 picture, 1 shape')
      await page.keyboard.press('Escape')
      await expect(page.getByRole('dialog', { name: 'My shapes' })).toHaveCount(0)

      // The second folder is taken out of "packs": the list is asked again when "My shapes…" opens, and the pack that stays says its name alone.
      await page.unroute((url) => url.pathname.startsWith('/api/packs'))
      await packRoutes(page, twins.slice(0, 1))
      const again = await openMyShapes(page)
      await expect(again.getByRole('region', { name: 'Twin pack', exact: true })).toContainText('1 picture, 1 shape')
      await expect.poll(() => laidShapes(page)).toEqual(['x-twin-a.crate'])
      await page.keyboard.press('Escape')
      await expect(page.getByRole('dialog', { name: 'My shapes' })).toHaveCount(0)
      await page.keyboard.press('/')
      await page.keyboard.type('crate twin')
      await expect(titleOf('x-twin-a.crate')).toHaveText('Crate · Twin pack')
      expect(errors).toEqual([])
    })

    test('two packs of one name in folders with long names that begin alike are told apart in “My shapes…”: each row shows the beginning and the end of its folder', async ({ page }) => {
      await markedForPacks(page)
      // 45 letters each, alike in their first 40.
      const folders = ['east', 'west'].map((end) => `icons-of-my-team-for-the-warehouse-floor-${end}`)
      await packRoutes(page, folders.map((folder) => pack(folder, 'Twin pack', ['router'])))
      const errors = await openApp(page, query)
      const dialog = await openMyShapes(page)
      for (const end of ['east', 'west']) await expect(dialog.getByRole('region', { name: `Twin pack (icons-of-my-team-fo…warehouse-floor-${end})`, exact: true })).toContainText('1 picture')
      expect(errors).toEqual([])
    })

    test('with its pack away a drawing keeps the shape, its look and its id, and says so in one sentence', async ({ page }) => {
      await markedForPacks(page)
      await packRoutes(page, [{ ...HELLO, shapes: ['crate'] }])
      const errors = await openApp(page, query)
      await expect.poll(() => laidShapes(page)).toEqual(['x-hello.crate'])
      await page.keyboard.press('/')
      await page.keyboard.type('crate hello')
      // The pick asks for the crate's file; then the crate is laid.
      const centre = await stageCentre(page)
      await pressRowAndLay(page, 'x-hello.crate', { x: centre.x - 140, y: centre.y + 190 })
      await expect.poll(() => shapeOfConcept(page, 'x-hello.crate').catch(() => null)).toMatchObject({ kind: 'box' })
      const laid = await shapeOfConcept(page, 'x-hello.crate')
      await page.keyboard.press('Escape')

      // The folder is taken out of "packs": the list is asked again when "My shapes…" opens, and holds no pack.
      await page.unroute((url) => url.pathname.startsWith('/api/packs'))
      await packRoutes(page, [])
      await openMyShapes(page)
      await expect(page.getByText('1 shape of this drawing comes from the copied pack "hello", which is not read in this workspace: it keeps its look and runs as a plain shape until that pack is in "packs/hello".')).toBeVisible()
      expect(await laidShapes(page)).toEqual([])
      expect(await shapeOfConcept(page, 'x-hello.crate')).toEqual(laid)
      await page.keyboard.press('Escape')
      await expect(page.getByRole('dialog', { name: 'My shapes' })).toHaveCount(0)
      await page.keyboard.press('/')
      await expect(page.getByRole('listbox', { name: 'Commands' })).toBeVisible()
      await page.keyboard.type('crate hello')
      await expect(page.locator('[role="option"]').first()).toBeVisible()
      await expect(page.locator('[role="option"][data-command="insert.concept.x-hello.crate"]')).toHaveCount(0)
      expect(errors).toEqual([])
    })

    test('where a newer copy of its pack no longer has a shape, a drawing keeps the shape and its look and says that the pack has no such shape now; the side panel names the shape', async ({ page }) => {
      await markedForPacks(page)
      await packRoutes(page, [{ ...HELLO, shapes: ['router', 'crate'] }])
      const errors = await openApp(page, query)
      await expect.poll(() => laidShapes(page)).toEqual(['x-hello.router', 'x-hello.crate'])
      const centre = await stageCentre(page)
      const crate = await layCopied(page, 'crate hello', 'x-hello.crate', { x: centre.x - 140, y: centre.y + 190 })
      await letGo(page)
      const laid = await shapeOfConcept(page, 'x-hello.crate')

      // A newer copy of the pack lies in the same folder and has no crate: the list is asked again when "My shapes…" opens.
      await page.unroute((url) => url.pathname.startsWith('/api/packs'))
      await packRoutes(page, [{ ...HELLO, mark: '2', shapes: ['router'] }])
      await openMyShapes(page)
      await expect(page.getByText('1 shape of this drawing comes from the copied pack "hello", which has no such shape now: it keeps its look and runs as a plain shape.')).toBeVisible()
      expect(await laidShapes(page)).toEqual(['x-hello.router'])
      expect(await shapeOfConcept(page, 'x-hello.crate')).toEqual(laid)
      await page.keyboard.press('Escape')
      await expect(page.getByRole('dialog', { name: 'My shapes' })).toHaveCount(0)

      // The crate, pressed: the side panel says which shape the pack has no more, in sight under the panel's header.
      const onCrate = await shapeOnPage(page, crate)
      await page.mouse.click(onCrate.x, onCrate.y)
      if (where === 'the simple interface') await showProperties(page)
      const line = page.getByTestId('inspector-pack')
      await expect(line).toBeVisible()
      await expect(line).toHaveText('From the copied pack "hello", which has no shape "crate" now.')
      expect(errors).toEqual([])
    })

    test('the list of commands leads with My shapes for “icons” and “my icons”, has it right under “Packs…” for “pack”, “packs” and “icon pack”, and finds it by “import”', async ({ page }) => {
      await openApp(page, query)
      for (const typed of ['pack', 'packs', 'icon pack', 'my icons', 'icons', 'import']) {
        await page.keyboard.press('ControlOrMeta+k')
        await page.keyboard.type(typed)
        await expect(page.locator('[role="option"][data-command="insert.myShapes"]'), typed).toBeVisible()
        const underTheTab = typed.includes('pack')
        if (underTheTab) await expect(page.locator('[role="option"]').first(), typed).toHaveAttribute('data-command', 'settings.iconPacks')
        if (typed !== 'import') await expect(page.locator('[role="option"]').nth(underTheTab ? 1 : 0), typed).toHaveAttribute('data-command', 'insert.myShapes')
        await page.keyboard.press('Escape')
        await expect(page.getByRole('listbox', { name: 'Commands' }), typed).toHaveCount(0)
      }
    })
  })
}

/** The words that stand at the right of the simple interface's line: what a person reads there of what was said last. */
const LINE_SAID = '[data-testid="lean-place"] [data-testid="lean-said"] .lean-said__words'
/** The line's region that a screen reader reads out and nobody sees: what it holds, a person who walks the page with a reader meets. */
const LINE_READ_OUT = '[data-testid="lean-said-status"]'

test('in the simple interface the line shows that the app reads a picked shape’s picture while the picture is on its way, and shows those words no longer once the shape has arrived', async ({ page }) => {
  const reading = 'Reading the picture of "Router · Hello pack"…'
  await markedForPacks(page)
  await packRoutes(page, [{ ...HELLO, shapes: ['router', 'crate'] }])
  // The server keeps the answer to the pick's one request until the case lets it go.
  let handOver = (): void => undefined
  await page.route(
    (url) => url.pathname === '/api/packs/hello/shapes' && url.search === '?name=router&svg=1',
    async (route) => {
      await new Promise<void>((go) => (handOver = go))
      await route.fallback()
    },
  )
  const errors = await openApp(page, INTERFACES.find(({ where }) => where === 'the simple interface')!.query)
  await expect.poll(() => laidShapes(page)).toEqual(['x-hello.router', 'x-hello.crate'])
  const centre = await stageCentre(page)
  await layCopied(page, 'crate hello', 'x-hello.crate', { x: centre.x - 140, y: centre.y + 190 })
  await page.keyboard.press('Escape')
  await expect.poll(() => atHand(page)).toEqual({ tool: 'select', selected: 1, naming: false })
  const shapes = await nodeCount(page)

  await page.keyboard.press('/')
  await page.keyboard.type('router hello')
  await expect(page.locator('.palette__joins-says')).toHaveText('Connects from Crate')
  await page.keyboard.press('Enter')
  await expect(page.locator(LINE_SAID)).toHaveText(reading)
  await expect(page.locator(LINE_READ_OUT)).toHaveText(reading)

  handOver()
  await expect.poll(() => nodeCount(page)).toBe(shapes + 1)
  await expect.poll(() => page.locator(LINE_SAID).allInnerTexts()).not.toContain(reading)
  await expect(page.locator(LINE_READ_OUT)).not.toContainText(reading)
  expect(errors).toEqual([])
})
