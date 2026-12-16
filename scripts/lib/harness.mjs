// Shared harness for screenshots, e2e checks and ad-hoc browser experiments.
//
//   import { withApp } from './lib/harness.mjs'
//   await withApp(async ({ page, errors }) => { …drive the app with Playwright… }, { query: 'sample=tiny&mode=3d' })
//
// Starts a private Vite dev server on a free port, opens headless Chromium with real GPU WebGL,
// waits until the app's scene is ready, runs your callback, then shuts everything down.
//
// Set SUPERGLASS_AGENT=<name> to get a private dependency cache (safe when several of these run at once).
import { chromium } from '@playwright/test'
import fs from 'node:fs'
import net from 'node:net'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'
import { variableDefault, variableSet, variableValue } from '../../src/api/variables.mjs'
import { TECH } from '../../src/name.mjs'
import { takeSlot } from './slots.mjs'

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')

// No walk, and nothing that a walk starts, asks npm's registry for a newer version.
variableDefault(process.env, 'NO_UPDATE_CHECK', '1')

// The ANGLE backend that draws WebGL: "metal", what a Mac has, unless SUPERGLASS_ANGLE names another (the same rule as
// playwright.config.ts). Linux has no Metal, so with nothing set Chromium draws in software there, which is all a
// machine without a graphics card can do; on a Linux machine WITH one, SUPERGLASS_ANGLE=gl-egl draws on the card
// (`node scripts/probe-browser.mjs` prints the renderer each backend gives).
const renderer = variableSet(process.env, 'ANGLE')
const ANGLE = renderer?.value || 'metal'
if (!/^[a-z0-9-]+$/.test(ANGLE)) throw new Error(`${renderer?.setAs} is "${ANGLE}": name an ANGLE backend, such as metal, gl-egl or vulkan.`)

/** Chromium flags that give headless runs hardware WebGL (Metal via ANGLE on macOS; SUPERGLASS_ANGLE names another backend). */
export const CHROMIUM_ARGS = [`--use-angle=${ANGLE}`, '--enable-gpu', '--ignore-gpu-blocklist', '--hide-scrollbars']

function freePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer()
    srv.unref()
    srv.on('error', reject)
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address()
      srv.close(() => resolve(port))
    })
  })
}

/**
 * The app server a wave of engineers shares (scripts/shared-app.mjs keeps it running and writes its address to
 * tmp/.wave-app), when there is one and it answers: its address, else null.
 */
async function sharedApp() {
  let url
  try {
    url = fs.readFileSync(path.join(ROOT, 'tmp', '.wave-app'), 'utf8').trim()
  } catch {
    return null
  }
  if (!/^http:\/\/127\.0\.0\.1:\d+\/$/.test(url)) return null
  try {
    const answer = await fetch(url, { signal: AbortSignal.timeout(5000) })
    return answer.ok ? url : null
  } catch {
    return null
  }
}

/**
 * Starts a Vite dev server for the app. Returns { url, close }. While a wave shares the machine and its one
 * app server is up, that server is used and nothing is started (a dev server of one's own costs about a
 * gigabyte while it lives); asking for a `port` always starts one.
 */
export async function startApp({ port } = {}) {
  if (port === undefined) {
    const shared = await sharedApp()
    if (shared) return { url: shared, close: async () => {} }
  }
  const p = port ?? (await freePort())
  const agent = (variableValue(process.env, 'AGENT') ?? 'shared').replace(/[^a-z0-9_-]/gi, '_')
  const server = await createServer({
    root: ROOT,
    configFile: path.join(ROOT, 'vite.config.ts'),
    cacheDir: path.join(ROOT, 'node_modules', '.vite-harness', agent),
    logLevel: 'error',
    clearScreen: false,
    // A checkout whose node_modules is a link has it outside its own folder, and a dev server serves no file from
    // outside the folders it is allowed: the app's typefaces live there, and without them a page draws its words in another.
    server: { port: p, strictPort: true, host: '127.0.0.1', hmr: false, watch: null, fs: { allow: [ROOT, fs.realpathSync(path.join(ROOT, 'node_modules'))] } },
  })
  await server.listen()
  return { url: `http://127.0.0.1:${p}/`, close: () => server.close() }
}

const bootAsked = Number(variableValue(process.env, 'BOOT_TIMEOUT'))
/**
 * How long a fresh app may take to come up, in milliseconds. A private dev server compiles the app at its first
 * page, and when sixty of them start on one machine that takes far longer than on a quiet one: two minutes by
 * default, or SUPERGLASS_BOOT_TIMEOUT.
 */
export const BOOT_TIMEOUT = bootAsked > 0 ? bootAsked : 120_000

/** Waits until the scene has mounted, fonts are in, and a few frames have been drawn. */
export async function waitForApp(page, { settle = 600 } = {}) {
  // The app is ready when its scene has mounted; the UI kit gallery (?kit=1) when its root element exists.
  await page.waitForFunction(
    () => !!window.__app?.bridge?.root || !!document.querySelector('[data-kit-gallery]'),
    null,
    { timeout: BOOT_TIMEOUT },
  )
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(settle)
}

/**
 * A key of the browser's storage as the app writes it into a new browser: the prefix that the name's declaration
 * writes, and the key's own part. A script cannot import the app's own maker (src/store/browserMemory.ts), and
 * code that is sent to a page cannot ask the declaration: such code is handed its key as an argument.
 */
export const browserKey = (rest) => `${TECH.browserPrefix.written}${rest}`

/**
 * What `keepFlagsOff` keeps, and under which key. A walk that holds what the app itself writes into a browser's
 * storage reads it here: this entry, to the letter, is the walk's own; the same key with another value is the app's.
 */
export const FLAGS_OFF = { key: browserKey('startEnd'), value: '{"shown":"never"}' }

/** What keeps the marker on what is selected (src/scene/hereMarker) off a script's stage, and under which key. */
export const MARKER_OFF = { key: browserKey('marker'), value: '{"shown":"never"}' }

/**
 * Keeps the start and end flags off the stage of every page of a browser context (src/scene/startEnd): the
 * examples wear flags by themselves, and a walk's, a shot's or a test's stage is not to change by them. The
 * choice "Shown: Never" is put under the key Settings keeps it under, before the page loads, where nothing is
 * kept there: a script that is about the flags keeps its own choice first, or asks `withApp` for `flags`.
 */
export async function keepFlagsOff(context) {
  await context.addInitScript(keptWhereNothingIs, FLAGS_OFF)
}

/** Runs in the page before the app does, at every load: keeps a value under a key where nothing is kept there. */
function keptWhereNothingIs({ key, value }) {
  try {
    if (window.localStorage.getItem(key) === null) window.localStorage.setItem(key, value)
  } catch {
    // A page with no storage is not the app's (the blank first document of a tab opened with `noopener`).
  }
}

/** What keeps a walk's page in the advanced UI, and under which key (src/store/shellChoice.ts). */
export const ADVANCED_UI = { key: browserKey('shell'), value: 'full' }

/**
 * Keeps the pages of a browser context, or one page, in the advanced UI. A browser that keeps nothing of the app
 * is at its first run, which starts in the simple UI (src/store/shellChoice.ts), and a walk that empties its
 * browser to begin anew is one. A walk that holds the advanced UI says so here: its person chose it, under the
 * key the app keeps the choice under, before the page loads and where no choice is kept (as e2e/lean-opens.spec.ts
 * does for its cases). A script about the simple UI names it in the address (shell=lean) or keeps its own choice.
 */
export async function keepAdvancedUI(pages) {
  await pages.addInitScript(keptWhereNothingIs, ADVANCED_UI)
}

/**
 * Runs `fn({ page, context, browser, url, errors })` against a fresh app instance.
 * `errors` collects uncaught page errors and console.error output; check it before trusting what you see.
 *
 * opts: { query, width, height, dpr, settle, port, headless, flags }; `flags`: the start and end flags show
 * as a person's browser shows them (off unless asked: `keepFlagsOff`).
 */
export async function withApp(fn, opts = {}) {
  const { query = '', width = 1600, height = 1000, dpr = 1, settle, port, headless = true, flags = false } = opts
  // A browser is a turn on a shared machine: six at a time (./slots.mjs); with no wave this answers at once.
  const release = await takeSlot('browser', variableValue(process.env, 'AGENT') ?? '')
  let app
  let browser
  try {
    app = await startApp({ port })
    browser = await chromium.launch({ headless, args: CHROMIUM_ARGS })
    const context = await browser.newContext({
      viewport: { width, height },
      deviceScaleFactor: dpr,
      acceptDownloads: true,
    })
    // The marker on what is selected (src/scene/hereMarker) is kept off, so that every other picture stays as it is,
    // unless the script kept a choice of its own under the key first.
    await context.addInitScript(({ key, value }) => {
      if (window.localStorage.getItem(key) === null) window.localStorage.setItem(key, value)
    }, MARKER_OFF)
    if (!flags) await keepFlagsOff(context)
    const page = await context.newPage()
    const errors = []
    page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(`console.error: ${m.text()}`)
    })
    await page.goto(app.url + (query ? `?${query}` : ''), { timeout: BOOT_TIMEOUT })
    await waitForApp(page, { settle })
    return await fn({ page, context, browser, url: app.url, errors })
  } finally {
    await browser?.close()
    await app?.close()
    release()
  }
}

/**
 * Registers a shape theme in the page from a folder of artwork files (<concept id>.svg), for trying artwork that
 * is not built in yet (one folder for each theme that is being tried). Returns how many files it
 * registered. Afterwards `window.__app.useDoc.getState().setShapeTheme(id)` draws the diagram in it.
 *
 *   await registerThemeFromFolder(page, 'my-themes/pictograms', { id: 'pictograms', name: 'Pictograms' })
 */
export async function registerThemeFromFolder(page, folder, theme) {
  const dir = path.resolve(ROOT, folder)
  const artworks = {}
  for (const file of fs.existsSync(dir) ? fs.readdirSync(dir) : []) {
    if (file.endsWith('.svg')) artworks[file.slice(0, -4)] = fs.readFileSync(path.join(dir, file), 'utf8')
  }
  await page.evaluate(
    ([t, a]) => window.__app.art.registerShapeTheme({ id: t.id, name: t.name ?? t.id, description: t.description ?? '' }, a),
    [theme, artworks],
  )
  return Object.keys(artworks).length
}
