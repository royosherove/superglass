import { createHash } from 'node:crypto'
import { mkdirSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import type { Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { build } from 'vite'
import { BLOCK_ATTRIBUTE, BLOCK_BOUND, BLOCK_CLASS } from '../src/embed/block/blockForm.ts'
import { SILENCE_BOUND } from '../src/embed/loader/blockLoader.ts'
import { LIVE_AT_ONCE } from '../src/embed/loader/frameTurns.ts'
import { FRAME_ATTRIBUTE, STATE_ATTRIBUTE, VIEWER_ATTRIBUTE } from '../src/embed/loader/loaderStates.ts'
import { SENTENCES } from '../src/embed/loader/viewerSentences.ts'
import { CATCH_PAGE, hastyStrangerPage, strangerPage } from './strangerPages.ts'
import type { Race } from './strangerPages.ts'

// The loader in pages of a person, as a browser runs it: small pages of this file's own, each with the loader
// built from the tree, a block of a made-up diagram and a stand-in for the stage in the frame. The app is not
// in them. Each page is opened by its file address and from a server of plain files on this machine.

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const VERSION = '0.0.0-stand-in'
const DREW = 'A stand-in for the stage drew: '

/** One classic script made of a source file and all that it imports. */
async function scriptOf(entry: string): Promise<string> {
  const made = await build({ root: ROOT, configFile: false, logLevel: 'silent', publicDir: false, build: { write: false, minify: true, lib: { entry, formats: ['iife'], name: 'made' } } })
  const [first] = Array.isArray(made) ? made : [made]
  if (!('output' in first)) throw new Error(`Nothing was built of ${entry}.`)
  return first.output[0].code
}

/** The viewer of these pages: the loader with the stand-in laid into it as the stage, and the hash of the stand-in as a policy names it. `buildViewer` lays `first` at the head of the stand-in's script. */
interface Viewer {
  code: string
  hash: string
}
let built: Promise<Viewer> | undefined

async function buildViewer(folder: string, first = ''): Promise<Viewer> {
  const script = first + (await scriptOf(join(ROOT, 'src/embed/loader/standInFrame.ts')))
  const hash = `sha256-${createHash('sha256').update(script).digest('base64')}`
  const entry = join(folder, 'viewer-entry.ts')
  mkdirSync(folder, { recursive: true })
  writeFileSync(entry, `import { loadBlocks } from ${JSON.stringify(join(ROOT, 'src/embed/loader/blockLoader.ts'))}\nloadBlocks(document, ${JSON.stringify({ script, hash, version: VERSION })})\n`)
  return { code: await scriptOf(entry), hash }
}

const SCRIPT_LINE = '<script src="viewer.js"></script>'

/**
 * The maker of blocks with its hostile texts. It is loaded while this file runs: the test kit of the block
 * imports its neighbours without their endings, which the type check of this folder does not follow.
 */
interface BlockKit {
  HOSTILE: readonly (readonly [what: string, text: string])[]
  blockOf: (diagram: object) => { div: string }
  diagramWith: (text: string) => object
}
let kit: BlockKit
test.beforeAll(async () => {
  kit = await import(pathToFileURL(join(ROOT, 'src/embed/block/blockTestkit.ts')).href)
})

/** The block of a made-up diagram of this name, without its script line. */
const blockNamed = (name: string): string => kit.blockOf({ format: 'made-up', name }).div

/** A block whose attribute holds this text as it stands, with a sentence inside. */
const blockHolding = (attribute: string, inside = 'A sentence.'): string => `<div class="${BLOCK_CLASS.written}" ${BLOCK_ATTRIBUTE.written}='${attribute}'>${inside}</div>`

interface Laid {
  body: string
  head?: string
  policy?: string
}
const pageOf = ({ body, head = '', policy }: Laid): string =>
  `<!doctype html><meta charset="utf-8">${policy === undefined ? '' : `<meta http-equiv="Content-Security-Policy" content="${policy}">`}<title>A report</title>${head}<body><p>Before.</p>${body}<p>After.</p>`

const servers: Server[] = []
test.afterEach(() => {
  for (const server of servers.splice(0)) {
    server.closeAllConnections()
    server.close()
  }
})

/** A server of these files and nothing else, on this machine alone: the address of its folder. What follows a question mark in an address is not read. */
async function served(files: Record<string, string>): Promise<string> {
  const server = createServer((request, answer) => {
    const [path] = (request.url ?? '').split('?')
    const text = files[path]
    if (text === undefined) answer.writeHead(404).end()
    else answer.writeHead(200, { 'content-type': path.endsWith('.js') ? 'text/javascript' : 'text/html; charset=utf-8' }).end(text)
  })
  servers.push(server)
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}/`
}

/** Every request of the page passes here: one for an address under these goes on, any other is stopped and kept. */
async function routed(page: Page, ...under: string[]): Promise<string[]> {
  const stopped: string[] = []
  await page.route('**/*', (route) => {
    const address = route.request().url()
    if (under.some((start) => address.startsWith(start))) return route.continue()
    stopped.push(address)
    return route.abort()
  })
  return stopped
}

/** Brings the page to a block until the block is shown: a block gets its frame when the seen part of the page comes near it, and a few frames stand at one time. */
async function walkedTo(block: Locator): Promise<void> {
  await expect(async () => {
    await block.scrollIntoViewIfNeeded()
    await expect(block).toHaveAttribute(STATE_ATTRIBUTE, 'shown', { timeout: 500 })
  }).toPass()
}

const blocks = (page: Page): Locator => page.locator(`div.${BLOCK_CLASS.written}`)
const framesIn = (within: Page | Locator): Locator => within.locator(`iframe[${FRAME_ATTRIBUTE}]`)
const drawnIn = (block: Locator): Locator => block.frameLocator('iframe').locator('body')

for (const from of ['file', 'host'] as const) {
  test.describe(`a page opened by its ${from} address`, () => {
    /** The page is open: what it asked for, the two addresses that it may ask, and the hash that a policy of its own would name. */
    async function opened(page: Page, laid: (viewer: Viewer) => Laid) {
      const folder = test.info().outputPath('site')
      const viewer = await (built ??= buildViewer(folder))
      const files = { '/page.html': pageOf(laid(viewer)), '/viewer.js': viewer.code }
      mkdirSync(folder, { recursive: true })
      for (const [name, text] of Object.entries(files)) writeFileSync(join(folder, name), text)
      const base = from === 'file' ? pathToFileURL(`${folder}/`).href : await served(files)
      const asked: string[] = []
      const dialogs: string[] = []
      const stopped = await routed(page, base)
      page.on('request', (request) => asked.push(request.url()))
      page.on('dialog', (dialog) => void dialogs.push(dialog.message()))
      await page.goto(`${base}page.html`)
      return { asked: () => [...new Set(asked)].sort(), may: [`${base}page.html`, `${base}viewer.js`], dialogs, stopped }
    }
    /** What a strict page lets its own script line through by. */
    const OWN_SCRIPT = from === 'file' ? 'file:' : `'self'`

    test('one block shows: its frame takes scripts alone, stands five eighths as tall as wide, and the sentence has left', async ({ page }) => {
      const { asked, may } = await opened(page, () => ({ body: `<section style="width: 640px">${blockNamed('Orders')}</section>${SCRIPT_LINE}` }))
      const block = blocks(page)
      await expect(block).toHaveAttribute(STATE_ATTRIBUTE, 'shown')
      await expect(block).toHaveAttribute(VIEWER_ATTRIBUTE, VERSION)
      await expect(drawnIn(block)).toHaveText(`${DREW}Orders`)
      await expect(framesIn(block)).toHaveAttribute('sandbox', 'allow-scripts')
      expect(await block.evaluate((element) => [element.childNodes.length, element.children[0].tagName])).toEqual([1, 'IFRAME'])
      expect(await framesIn(block).boundingBox()).toMatchObject({ width: 640, height: 400 })
      expect(asked()).toEqual(may)
    })

    test('three blocks show, each in a frame of its own', async ({ page }) => {
      const names = ['Orders', 'Billing', 'Stock']
      const { asked, may } = await opened(page, () => ({ body: `${names.map((name) => `<section style="width: 400px">${blockNamed(name)}</section>`).join('<p>Between.</p>')}${SCRIPT_LINE}` }))
      await expect(page.locator(`[${STATE_ATTRIBUTE}="shown"]`)).toHaveCount(3)
      await expect(framesIn(page)).toHaveCount(3)
      for (const [index, name] of names.entries()) await expect(drawnIn(blocks(page).nth(index))).toHaveText(`${DREW}${name}`)
      await page.screenshot({ path: test.info().outputPath('three-blocks.png') })
      expect(asked()).toEqual(may)
    })

    test('the script line in the head shows the blocks that stand after it', async ({ page }) => {
      await opened(page, () => ({ head: SCRIPT_LINE, body: blockNamed('Orders') + blockNamed('Billing') }))
      await expect(page.locator(`[${STATE_ATTRIBUTE}="shown"]`)).toHaveCount(2)
      await expect(framesIn(page)).toHaveCount(2)
    })

    test('the script line in the body, before a later block, shows both', async ({ page }) => {
      await opened(page, () => ({ body: blockNamed('Orders') + SCRIPT_LINE + blockNamed('Billing') }))
      await expect(page.locator(`[${STATE_ATTRIBUTE}="shown"]`)).toHaveCount(2)
      await expect(framesIn(page)).toHaveCount(2)
    })

    test('the script line three times lays one frame a block', async ({ page }) => {
      const { asked, may } = await opened(page, () => ({ head: SCRIPT_LINE, body: blockNamed('Orders') + SCRIPT_LINE + blockNamed('Billing') + SCRIPT_LINE }))
      await expect(page.locator(`[${STATE_ATTRIBUTE}="shown"]`)).toHaveCount(2)
      await page.waitForLoadState('load')
      await expect(framesIn(page)).toHaveCount(2)
      expect(await blocks(page).evaluateAll((all) => all.map((block) => block.childNodes.length))).toEqual([1, 1])
      expect(asked()).toEqual(may)
    })

    test('a block past the bound gets no frame, says so on itself and after its sentence', async ({ page }) => {
      await opened(page, () => ({ body: blockHolding('a'.repeat(BLOCK_BOUND + 1)) + SCRIPT_LINE }))
      await expect(blocks(page)).toHaveAttribute(STATE_ATTRIBUTE, 'too long')
      await expect(blocks(page)).toHaveText(`A sentence.${SENTENCES['too long']}`)
      await expect(framesIn(page)).toHaveCount(0)
    })

    test('a block that is no JSON and one that holds no diagram say so in the words of the frame and keep their sentences', async ({ page }) => {
      await opened(page, () => ({ body: blockHolding('not JSON') + blockHolding('{"other":1}') + SCRIPT_LINE }))
      await expect(blocks(page).nth(0)).toHaveAttribute(STATE_ATTRIBUTE, 'no JSON')
      await expect(blocks(page).nth(1)).toHaveAttribute(STATE_ATTRIBUTE, 'no diagram')
      expect(await blocks(page).evaluateAll((all) => all.map((block) => [block.textContent, block.querySelectorAll('iframe').length]))).toEqual([
        ['A sentence.', 1],
        ['A sentence.', 1],
      ])
    })

    test('diagrams of hostile texts are drawn as text: no script of theirs runs, nothing of theirs becomes an element, the page asks for nothing more', async ({ page }) => {
      const [less, greater] = [String.fromCodePoint(0x3c), String.fromCodePoint(0x3e)]
      const setsAMark = [`${less}img src=x onerror="top.document.title=1;document.title=1;alert(1)"${greater}`, `${less}script${greater}top.document.title=1;document.title=1;alert(1)${less}/script${greater}`]
      const texts = [...kit.HOSTILE.map(([, text]) => text), ...setsAMark]
      const { asked, may, dialogs } = await opened(page, () => ({ body: texts.map((text) => kit.blockOf(kit.diagramWith(text)).div).join('') + SCRIPT_LINE }))
      // The page shows a few frames at one time: each block is read when the page has come to it.
      const inFrames: unknown[] = []
      for (const [index, text] of texts.entries()) {
        const block = blocks(page).nth(index)
        await walkedTo(block)
        if (index >= kit.HOSTILE.length) await expect(drawnIn(block)).toHaveText(`${DREW}${text}`)
        inFrames.push(await drawnIn(block).evaluate(() => [document.title, document.scripts.length, document.images.length, document.body.children.length]))
      }
      expect(inFrames).toEqual(texts.map(() => ['Diagram', 1, 0, 0]))
      expect(await page.evaluate(() => [document.title, document.scripts.length, document.images.length, Array.from(document.body.children, (child) => child.tagName).join(' ')])).toEqual([
        'A report',
        1,
        0,
        ['P', ...texts.map(() => 'DIV'), 'SCRIPT', 'P'].join(' '),
      ])
      expect(dialogs).toEqual([])
      expect(asked()).toEqual(may)
    })

    test('a page with a strict policy of its own that names the hash of the frame shows its block', async ({ page }) => {
      const { asked, may } = await opened(page, ({ hash }) => ({ policy: `default-src 'none'; script-src ${OWN_SCRIPT} '${hash}'`, body: blockNamed('Orders') + SCRIPT_LINE }))
      await expect(blocks(page)).toHaveAttribute(STATE_ATTRIBUTE, 'shown')
      await expect(drawnIn(blocks(page))).toHaveText(`${DREW}Orders`)
      expect(asked()).toEqual(may)
    })

    test('a page with a strict policy of its own that does not name it says refused once its frames have stayed silent, and keeps the sentence and no frame', async ({ page }) => {
      await page.clock.install()
      await opened(page, () => ({ policy: `default-src 'none'; script-src ${OWN_SCRIPT}`, body: blockHolding('{"diagram":{}}') + SCRIPT_LINE }))
      await page.waitForLoadState('load')
      await expect(blocks(page)).toHaveAttribute(STATE_ATTRIBUTE, 'loading')
      // A silent frame goes and the block is laid anew, so many times: each laying is silent in its turn, through every tick of its silence.
      await expect(async () => {
        await page.clock.runFor(SILENCE_BOUND)
        await expect(blocks(page)).toHaveAttribute(STATE_ATTRIBUTE, 'refused', { timeout: 500 })
      }).toPass()
      await expect(blocks(page)).toHaveText('A sentence.')
      await expect(framesIn(page)).toHaveCount(0)
    })

    test('a frame that could not speak while a script of the page held the thread for longer than a frame may stay silent is not lost: one frame is made, and it shows', async ({ page }) => {
      // The page holds the thread once, at the first load of a frame, after the loader has heard that load.
      const holds = `<script>
        window.framesMade = 0
        new MutationObserver((records) => {
          for (const { addedNodes } of records) for (const frame of addedNodes) {
            if (frame.nodeName !== 'IFRAME') continue
            window.framesMade += 1
            if (window.framesMade === 1) frame.addEventListener('load', () => { for (const end = performance.now() + ${SILENCE_BOUND + 300}; performance.now() < end; ); }, { once: true })
          }
        }).observe(document, { subtree: true, childList: true })
      </script>`
      await opened(page, () => ({ head: holds, body: blockNamed('Orders') + SCRIPT_LINE }))
      await expect(drawnIn(blocks(page))).toHaveText(`${DREW}Orders`)
      expect(await page.evaluate(() => (window as unknown as { framesMade: number }).framesMade)).toBe(1)
    })

    test('a block that is moved in the page is shown again where it stands now', async ({ page }) => {
      await opened(page, () => ({ body: `<section id="later"></section>${blockNamed('Orders')}${SCRIPT_LINE}` }))
      const block = blocks(page)
      await expect(drawnIn(block)).toHaveText(`${DREW}Orders`)
      await block.evaluate((element) => document.getElementById('later')?.appendChild(element))
      await expect(drawnIn(page.locator('#later > div'))).toHaveText(`${DREW}Orders`)
      await expect(block).toHaveAttribute(STATE_ATTRIBUTE, 'shown')
      await expect(framesIn(page)).toHaveCount(1)
    })

    test('a page that takes markup of its own making alone: each block says refused and keeps its sentence', async ({ page }) => {
      await opened(page, () => ({ policy: `require-trusted-types-for 'script'`, body: blockHolding('{"diagram":{}}') + blockHolding('{"diagram":{}}') + SCRIPT_LINE }))
      await expect(page.locator(`[${STATE_ATTRIBUTE}="refused"]`)).toHaveCount(2)
      expect(await blocks(page).evaluateAll((all) => all.map((block) => block.textContent))).toEqual(['A sentence.', 'A sentence.'])
      await expect(framesIn(page)).toHaveCount(0)
    })

    test('a page whose own elements bear the names of what the loader asks of a document and of an element shows its blocks', async ({ page }) => {
      const named = ['querySelectorAll', 'createElement', 'readyState', 'addEventListener'].map((name, index) => (index % 2 === 0 ? `<form name="${name}"></form>` : `<img name="${name}" alt="">`)).join('')
      const withAForm = blockHolding('{"diagram":{"format":"made-up","name":"Billing"}}', 'A sentence.<form><input name="remove"><input name="hasAttribute"></form>')
      const { asked, may } = await opened(page, () => ({ head: SCRIPT_LINE, body: named + blockNamed('Orders') + withAForm }))
      expect(await page.evaluate(() => [typeof document.querySelectorAll, typeof document.createElement, typeof document.readyState, typeof document.addEventListener])).toEqual(['object', 'object', 'object', 'object'])
      // A locator asks the document as the loader did before: this page is read by the kind of a document instead.
      const said = (): Promise<(string | number | null)[][]> =>
        page.evaluate((state) => Array.from(Document.prototype.querySelectorAll.call(document, `[${state}]`), (block) => [block.getAttribute(state), block.childNodes.length]), STATE_ATTRIBUTE)
      await expect.poll(said).toEqual([
        ['shown', 1],
        ['shown', 1],
      ])
      const drawn = await Promise.all(
        page
          .frames()
          .filter((frame) => frame !== page.mainFrame())
          .map((frame) => frame.evaluate(() => document.body.textContent)),
      )
      expect(drawn.sort()).toEqual([`${DREW}Billing`, `${DREW}Orders`])
      expect(asked()).toEqual(may)
    })

    test('of a hundred blocks those near the seen part of the page get frames, four loading at a time, and the last is shown when the page comes to it', async ({ page }) => {
      await page.addInitScript((state) => {
        const tally = { most: 0 }
        Object.assign(window, { tally })
        new MutationObserver(() => {
          tally.most = Math.max(tally.most, document.querySelectorAll(`[${state}="loading"]`).length)
        }).observe(document, { subtree: true, attributes: true, attributeFilter: [state] })
      }, STATE_ATTRIBUTE)
      const names = Array.from({ length: 100 }, (_, index) => `Diagram ${index + 1}`)
      const { asked, may, stopped } = await opened(page, () => ({ body: `${names.map((name) => `<section style="width: 400px">${blockNamed(name)}</section>`).join('')}${SCRIPT_LINE}` }))
      const [waiting, loading, shown] = ['waiting', 'loading', 'shown'].map((state) => page.locator(`[${STATE_ATTRIBUTE}="${state}"]`))
      await expect(blocks(page).first()).toHaveAttribute(STATE_ATTRIBUTE, 'shown')
      await expect(loading).toHaveCount(0)
      const near = await shown.count()
      expect([near > 0, near < 30, await framesIn(page).count(), await waiting.count()]).toEqual([true, true, near, 100 - near])
      const last = blocks(page).last()
      expect(await last.evaluate((block) => [block.querySelectorAll('iframe').length, (block.textContent ?? '').length > 0])).toEqual([0, true])
      // The frames that are laid above the last block move it down the page: the page is brought to it until its own turn has come.
      await expect(async () => {
        await last.scrollIntoViewIfNeeded()
        await expect(last).toHaveAttribute(STATE_ATTRIBUTE, 'shown', { timeout: 500 })
      }).toPass()
      await expect(drawnIn(last)).toHaveText(`${DREW}Diagram 100`)
      const most = await page.evaluate(() => (window as unknown as { tally: { most: number } }).tally.most)
      expect([most > 0, most <= 4]).toEqual([true, true])
      expect([asked(), stopped]).toEqual([may, []])
    })

    test('a page that takes away the blocks whose frames stand shows its other blocks as it is walked', async ({ page }) => {
      const names = Array.from({ length: 20 }, (_, index) => `Diagram ${index + 1}`)
      await opened(page, () => ({ body: `${names.map((name) => `<section style="width: 400px">${blockNamed(name)}</section>`).join('')}${SCRIPT_LINE}` }))
      await expect(page.locator(`[${STATE_ATTRIBUTE}="shown"]`)).toHaveCount(LIVE_AT_ONCE)
      const gone = await page.evaluate((mark) => {
        const standing = [...document.querySelectorAll(`iframe[${mark}]`)].map((frame) => frame.parentElement)
        for (const block of standing) block?.remove()
        return standing.length
      }, FRAME_ATTRIBUTE)
      expect([LIVE_AT_ONCE, gone, await blocks(page).count()]).toEqual([6, 6, 14])
      for (const block of await blocks(page).all()) {
        await walkedTo(block)
        expect(await framesIn(page).count()).toBeLessThanOrEqual(LIVE_AT_ONCE)
      }
      await expect(drawnIn(blocks(page).last())).toHaveText(`${DREW}Diagram 20`)
    })

    test('a page that empties blocks whose frames stand before it takes them away, and takes the frame alone out of one more, throws nothing: that block is drawn anew and the other blocks show as the page is walked', async ({ page }) => {
      const thrown: string[] = []
      page.on('pageerror', (error) => void thrown.push(String(error)))
      const names = Array.from({ length: 20 }, (_, index) => `Diagram ${index + 1}`)
      await opened(page, () => ({ body: `${names.map((name) => `<section style="width: 400px">${blockNamed(name)}</section>`).join('')}${SCRIPT_LINE}` }))
      await expect(page.locator(`[${STATE_ATTRIBUTE}="shown"]`)).toHaveCount(LIVE_AT_ONCE)
      const emptied = await page.evaluate((mark) => {
        const [stays, ...leave] = [...document.querySelectorAll(`iframe[${mark}]`)].map((frame) => frame.parentElement)
        for (const block of leave) {
          block?.replaceChildren()
          block?.remove()
        }
        stays?.setAttribute('id', 'frame-taken-out')
        stays?.querySelector(`iframe[${mark}]`)?.remove()
        return leave.length
      }, FRAME_ATTRIBUTE)
      expect([LIVE_AT_ONCE, emptied, await blocks(page).count()]).toEqual([6, 5, 15])
      const anew = page.locator('#frame-taken-out')
      await walkedTo(anew)
      await expect(drawnIn(anew)).toContainText(DREW)
      for (const block of await blocks(page).all()) {
        await walkedTo(block)
        expect(await framesIn(page).count()).toBeLessThanOrEqual(LIVE_AT_ONCE)
      }
      await expect(drawnIn(blocks(page).last())).toHaveText(`${DREW}Diagram 20`)
      expect(thrown).toEqual([])
    })
  })
}

test.describe('a page of another origin that frames the page of a person', () => {
  test('is handed the ports of the frames that it steers and never the text of a diagram', async ({ page }) => {
    const viewer = await (built ??= buildViewer(test.info().outputPath('site')))
    const person = await served({ '/page.html': pageOf({ body: ['Orders', 'Billing', 'Stock'].map(blockNamed).join('') + SCRIPT_LINE }), '/viewer.js': viewer.code })
    const stranger = await served({ '/top.html': strangerPage(person, 12), '/catch.html': CATCH_PAGE })
    expect(new URL(person).origin).not.toBe(new URL(stranger).origin)
    const stopped = await routed(page, person, stranger)
    await page.goto(`${stranger}top.html`)
    const race = (): Promise<Race> => page.evaluate(() => (window as unknown as { race: Race }).race)
    await expect.poll(async () => (await race()).done, { timeout: 30_000 }).toBe(true)
    // The words that were on their way when the last try ended have arrived.
    await page.waitForTimeout(500)
    const { tries, steered, ports, texts } = await race()
    expect([tries, steered > 0, ports > 0, texts, stopped]).toEqual([12, true, true, [], []])
  })

  test('where it sends the frames on without waiting, the block is left no frame: it says refused and shows what its maker wrote', async ({ page }) => {
    const viewer = await (built ??= buildViewer(test.info().outputPath('site')))
    const person = await served({ '/page.html': pageOf({ body: blockNamed('Orders') + SCRIPT_LINE }), '/viewer.js': viewer.code })
    const stranger = await served({ '/top.html': hastyStrangerPage(person, 4000), '/catch.html': CATCH_PAGE })
    const stopped = await routed(page, person, stranger)
    await page.goto(`${stranger}top.html`)
    const block = page.frameLocator('#held').locator(`div.${BLOCK_CLASS.written}`)
    await expect(block).toHaveAttribute(STATE_ATTRIBUTE, 'refused', { timeout: 30_000 })
    await expect(block.locator('iframe')).toHaveCount(0)
    const race = (): Promise<Race> => page.evaluate(() => (window as unknown as { race: Race }).race)
    await expect.poll(async () => (await race()).done, { timeout: 30_000 }).toBe(true)
    const { steered, texts } = await race()
    expect([await block.locator('iframe').count(), await block.getAttribute(STATE_ATTRIBUTE), (await block.innerText()).trim() !== '', steered, texts, stopped]).toEqual([0, 'refused', true, 3, [], []])
  })
})

test.describe('a browser that gives the frames of a page a process of their own', () => {
  test('a frame is not lost while the reading of a stage holds the thread of the frames for longer than a frame may stay silent: one frame is made for each block, and both show', async ({ playwright, launchOptions }) => {
    const browser = await playwright.chromium.launch({ ...launchOptions, args: [...(launchOptions.args ?? []), '--site-per-process'] })
    try {
      const page = await browser.newPage()
      // The stand-in holds the thread of its frame while it is read. The thread of the page is free meanwhile.
      const viewer = await buildViewer(test.info().outputPath('site'), `for (const end = performance.now() + ${SILENCE_BOUND + 1000}; performance.now() < end; );`)
      const counts = `<script>
        window.framesMade = 0
        new MutationObserver((records) => {
          for (const { addedNodes } of records) for (const frame of addedNodes) if (frame.nodeName === 'IFRAME') window.framesMade += 1
        }).observe(document, { subtree: true, childList: true })
      </script>`
      const names = ['Orders', 'Billing']
      const person = await served({ '/page.html': pageOf({ head: counts, body: names.map(blockNamed).join('') + SCRIPT_LINE }), '/viewer.js': viewer.code })
      const stopped = await routed(page, person)
      await page.goto(`${person}page.html`)
      for (const [index, name] of names.entries()) await expect(drawnIn(blocks(page).nth(index))).toHaveText(`${DREW}${name}`, { timeout: 30_000 })
      const { targetInfos } = await (await browser.newBrowserCDPSession()).send('Target.getTargets')
      const apart = targetInfos.some(({ type }) => type === 'iframe')
      expect([apart, await page.evaluate(() => (window as unknown as { framesMade: number }).framesMade), stopped]).toEqual([true, 2, []])
    } finally {
      await browser.close()
    }
  })
})
