#!/usr/bin/env node
// The walk of "the app is extended by talking to its agent": the one path from a sentence in the chat to a new
// tab, carried out by real keys and the real pointer in the running app, with a stand-in agent in a model's
// place. A later change of the app cannot break that path unseen.
//
//   node scripts/walk-extend.mjs                 a private build, a server of its own, W1 to W10 → tmp/walk-extend/
//   node scripts/walk-extend.mjs --out tmp/w2    another folder
//   node scripts/walk-extend.mjs --built         walk on the build that folder holds from the run before
//
// Exits 1 unless every expectation passed, and 2 where the agent that answers is not the stand-in: nothing is
// sent to an agent then. On a machine with a graphics card: SUPERGLASS_ANGLE=gl-egl for the walk, and
// SUPERGLASS_PICTURES_ANGLE=vulkan for its two pairs of pictures (both pictures of a pair are drawn by one backend).
//
// WHAT IT STANDS ON. Its own build of the app and of the server (nothing another engineer serves), its own
// server on a free port with `timeout` in front where the machine has one, its own workspace folder with
// "Ticket to merged pull request" saved in it, and an agent config that names ONE harness: the stand-in
// (server/agent/fake-harness.mjs), which sends the shipped example "Costs" to the server's shelf under the
// agent's label, as the tool set_extension would. No model is asked.
//
// WHAT IT HOLDS is the table STEPS, W1 to W10, in the order a person would go: an offer shows a card and no tab;
// the person's button adds the tab; the tab shows the run; a change by the agent shows where the person looks
// and can be put back; a switch, a taking out and their ways back; a reload; the command line; a script that
// names the view the moment it is there; and, with all taken out, that Basic, Build, the drawing and the folder
// are what they were.
//
// A BOUND OF TIME ("the card stands within two seconds") is measured and said, and counts as a failure only where
// the thing never came: on a machine that is busy with other work a late card proves nothing against anybody.
import { chromium } from '@playwright/test'
import { execFile, spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { addressSaid } from '../src/api/runningAt.mjs'
import { variableValue } from '../src/api/variables.mjs'
import { BOOT_TIMEOUT, CHROMIUM_ARGS, keepFlagsOff, ROOT } from './lib/harness.mjs'
import { takeSlot } from './lib/slots.mjs'

const NAME = 'walk-extend'
const DIAGRAM = 'ticket-to-pull-request'
/** The shipped example the stand-in sends: its id and the name its tab wears. */
const COSTS = { id: 'x-costs', name: 'Costs' }
const BUILT_IN_TABS = ['Build', 'Story', 'Simulate', 'Observe', 'Bottleneck', 'Movie', 'Phases']
const VIEWPORT = { width: 1600, height: 1000 }
/** The stand-in as the walk's agent config names it: the server must list exactly this as its default. */
const STAND_IN = { id: 'fake', name: 'Stand-in agent of the walk' }
/** How long the walk's own server may live at the most: it ends by itself where the walk is cut off. */
const SERVER_SECONDS = 1500
const WAIT = 20_000

const option = (name) => (process.argv.includes(name) ? process.argv[process.argv.indexOf(name) + 1] : undefined)
const OUT = path.resolve(ROOT, option('--out') ?? path.join('tmp', NAME))
const PLACES = { app: path.join(OUT, 'app'), bundle: path.join(OUT, 'bundle'), workspace: path.join(OUT, 'ws'), agent: path.join(OUT, 'agent.json') }
const SHELF = path.join(PLACES.workspace, 'extensions')
const PICTURES_ANGLE = variableValue(process.env, 'PICTURES_ANGLE') || variableValue(process.env, 'ANGLE') || 'metal'

/* ------------------------------------------------------------ the rows of the walk */

const rows = []
const lines = []
function say(line) {
  lines.push(line)
  console.log(line)
}

/** One expectation of a step: a row, and a line where it failed. */
function expectAt(step) {
  return (expectation, ok, seen = '') => {
    const pass = ok === true
    rows.push({ step, expectation, result: pass ? 'pass' : 'fail', seen: String(seen) })
    say(`${step}: ${pass ? 'ok' : 'FAILED'}  ${expectation}${seen === '' ? '' : `  [${String(seen).replace(/\s+/g, ' ').slice(0, 300)}]`}`)
    return pass
  }
}

/** A bound of time: said with the machine's load, and no failure where the thing came late (the head of this file). */
function timeAt(step, what, ms, bound) {
  const load = fs.existsSync('/proc/loadavg') ? fs.readFileSync('/proc/loadavg', 'utf8').split(' ')[0] : 'unknown'
  say(`${step}: ${ms <= bound ? 'in time' : 'LATE, not counted'}  ${what}: ${ms} ms (the bound is ${bound} ms; the machine's load was ${load})`)
}

/* ------------------------------------------------------------ its own build, workspace, agent and server */

function run(program, args, log) {
  return new Promise((resolve, reject) => {
    execFile(program, args, { cwd: ROOT, env: { ...process.env, SUPERGLASS_SERVER: '' }, timeout: 600_000, maxBuffer: 64 * 1024 * 1024 }, (error, stdout, stderr) => {
      if (log) fs.writeFileSync(log, `${stdout}\n${stderr}`)
      if (error && log) reject(new Error(`It did not build (${log}): ${firstFault(`${stderr}\n${stdout}`) ?? error.message}`))
      else resolve({ exit: error ? (error.code ?? 1) : 0, out: stdout.trim(), err: stderr.trim() })
    })
  })
}

/** A terminal's colour codes, which a build's output is full of. */
const COLOURS = new RegExp(`${String.fromCharCode(27)}\\[[0-9;]*m`, 'g')

/** The line of a build's output that says what is wrong. */
function firstFault(output) {
  return output
    .replace(COLOURS, '')
    .split('\n')
    .find((line) => /^\[[A-Z_]+\]|\berror\b/i.test(line.trim()))
    ?.trim()
}

/** Whether the walk's folder holds a build of the app and of the server. */
const isBuilt = () => fs.existsSync(path.join(PLACES.app, 'index.html')) && fs.existsSync(path.join(PLACES.bundle, 'server.js'))

/** Builds into a folder beside `place` and puts it in its place when it is whole: a build that fails leaves the last one. */
async function buildInto(place, args, log) {
  const next = `${place}.next`
  await run(process.execPath, [path.join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js'), 'build', ...args, '--outDir', next], log)
  fs.rmSync(place, { recursive: true, force: true })
  fs.renameSync(next, place)
}

async function buildPrivately() {
  await buildInto(PLACES.app, [], path.join(OUT, 'build-app.log'))
  await buildInto(PLACES.bundle, ['--config', 'server/vite.config.ts'], path.join(OUT, 'build-server.log'))
}

function writeAgentConfig() {
  const standIn = path.join(ROOT, 'server', 'agent', 'fake-harness.mjs')
  const config = {
    default: STAND_IN.id,
    harnesses: [
      { ...STAND_IN, program: process.execPath, args: [standIn, '--system', '{systemPrompt}', '--session-id', '{session}'], resumeArgs: [standIn, '--resume', '{session}'], stdin: 'prompt', output: 'claude-stream-json' },
    ],
  }
  fs.writeFileSync(PLACES.agent, JSON.stringify(config, null, 2))
}

/** The walk's own server on a free port. Answers its address and what ends it. */
function startServer() {
  const args = [path.join(PLACES.bundle, 'server.js'), '--port', '0', '--dir', PLACES.workspace, '--app', PLACES.app, '--agent-config', PLACES.agent]
  const hasTimeout = ['/usr/bin/timeout', '/bin/timeout'].some((file) => fs.existsSync(file))
  const child = hasTimeout ? spawn('timeout', [String(SERVER_SECONDS), process.execPath, ...args], { cwd: ROOT }) : spawn(process.execPath, args, { cwd: ROOT })
  const log = fs.createWriteStream(path.join(OUT, 'server.log'))
  child.stderr.pipe(log)
  return new Promise((resolve, reject) => {
    let said = ''
    const gaveUp = setTimeout(() => reject(new Error(`The walk's server did not say its address within a minute: ${said.trim()}`)), 60_000)
    child.stdout.on('data', (chunk) => {
      said += chunk
      log.write(chunk)
      const url = addressSaid(said)
      if (!url) return
      clearTimeout(gaveUp)
      resolve({ url, close: () => child.kill() })
    })
    child.on('exit', (code) => reject(new Error(`The walk's server ended at its start (${code}): see ${path.join(OUT, 'server.log')}`)))
  })
}

/** Whether the agent that answers on this server is the stand-in, and why not where it is not. */
async function standInAnswers(base) {
  const listed = await (await fetch(`${base}/api/agent/harnesses`)).json()
  const first = (listed.harnesses ?? [])[0]
  if (listed.configError) return `its agent config was not read: ${listed.configError}`
  if (listed.default !== STAND_IN.id || first?.id !== STAND_IN.id || first?.name !== STAND_IN.name) return `its default agent is "${listed.default}" ("${first?.name}"), not the walk's stand-in`
  return first.installed === true ? null : 'the stand-in is listed as not installed'
}

/* ------------------------------------------------------------ the server, the folder, the command line */

async function ask(base, method, address, body) {
  const answer = await fetch(`${base}${address}`, { method, headers: { 'Content-Type': 'application/json', 'X-Superglass-Client': NAME }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) })
  return { status: answer.status, body: await answer.json().catch(() => null) }
}

/** The drawing as the server keeps it: what "the document is what it was" is held on. */
async function drawingKept(base) {
  const { body } = await ask(base, 'GET', `/api/diagrams/${DIAGRAM}`)
  return JSON.stringify({ revision: body?.revision, document: body?.document })
}

function kept() {
  try {
    return JSON.parse(fs.readFileSync(path.join(SHELF, `${COSTS.id}.superglass-ext.json`), 'utf8'))
  } catch {
    return null
  }
}

const stamps = () => {
  const file = kept()
  return file ? `by ${file.by}, accepted ${file.accepted}, on ${file.on}` : 'no file'
}

const folder = () => (fs.existsSync(SHELF) ? fs.readdirSync(SHELF).sort().join(', ') || '(empty)' : '(no folder)')

const arch3d = (...args) => run(process.execPath, [path.join(PLACES.bundle, 'cli.js'), ...args])

/* ------------------------------------------------------------ a page of the app */

async function openPage(context, base, query = '') {
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`))
  await page.goto(`${base}/?${query}`, { timeout: BOOT_TIMEOUT })
  await page.waitForFunction(() => !!window.__app?.bridge?.root, null, { timeout: BOOT_TIMEOUT })
  await page.evaluate(() => document.fonts.ready)
  return { page, errors }
}

/** A context as a person's browser that has seen the tutorials' offer, and that writes down every view its store holds. */
async function newContext(browser) {
  const context = await browser.newContext({ viewport: VIEWPORT })
  await keepFlagsOff(context)
  await context.addInitScript(() => {
    localStorage.setItem('superglass.tutorials', JSON.stringify({ v: 1, offered: true, done: [], left: {}, last: null }))
    window.__views = []
    const watch = () => {
      const store = window.__app?.useUI
      if (!store) return void setTimeout(watch, 2)
      window.__views.push(store.getState().factoryView)
      store.subscribe((state) => {
        if (window.__views.at(-1) !== state.factoryView) window.__views.push(state.factoryView)
      })
    }
    watch()
  })
  return context
}

const within = (promise) => promise.then(() => true, () => false)
const tabs = (page) => page.locator('.factory-tabs [role="tab"]').allTextContents()
const tabOf = (page, name) => page.locator('.factory-tabs [role="tab"]', { hasText: name })
const hasTab = (page, yes = true) =>
  within(page.waitForFunction(([name, want]) => [...document.querySelectorAll('.factory-tabs [role="tab"]')].some((tab) => tab.textContent.includes(name)) === want, [COSTS.name, yes], { timeout: WAIT }))
const inView = (page, id) => within(page.waitForFunction((want) => window.__app.useUI.getState().factoryView === want, id, { timeout: WAIT }))
const viewsHeld = (page) => page.evaluate(() => window.__views.join(' > '))
const forgetViews = (page) => page.evaluate(() => (window.__views = [window.__app.useUI.getState().factoryView]))
const card = (page) => page.locator(`[data-extend-offer="${COSTS.id}"]`)
const notice = (page) => page.locator('[data-extend-notice]')
const toasts = (page) => page.evaluate(() => window.__app.useUI.getState().toasts.map((toast) => toast.message))
const cardSays = (page) => page.evaluate(() => document.querySelector('[data-part="say"]')?.innerText?.replace(/\s+/g, ' ').trim() ?? null)
const plates = (page, owner) => page.evaluate((id) => (window.__app.factory.useRun.getState().callouts ?? []).filter((plate) => plate.owner === id).length, owner)
const hasColumn = (page, name, yes = true) =>
  within(page.waitForFunction(([head, want]) => (document.querySelector('[data-block-kind="table"] thead')?.innerText ?? '').includes(head) === want, [name, yes], { timeout: WAIT }))

/** The dock's table: its heads and each row's cells. */
const table = (page) =>
  page.evaluate(() => {
    const block = document.querySelector('[data-block-kind="table"]')
    const cells = (row) => [...row.children].map((cell) => cell.innerText.replace(/\s+/g, ' ').trim())
    return block ? { heads: cells(block.querySelector('thead tr')), rows: [...block.querySelectorAll('tbody tr')].map(cells) } : null
  })

/** Types a message into the chat with real keys, sends it with Enter, and waits for the turn to end. Answers the turn's words. */
async function send(page, message) {
  if ((await page.locator('[data-agent-panel] [data-agent-message]').count()) === 0) await page.locator('#side-tab-agent').click()
  await page.waitForSelector('[data-agent-panel] [data-agent-message]', { timeout: WAIT })
  const before = await page.locator('[data-agent-turn]').count()
  await page.click('[data-agent-panel] [data-agent-message]')
  await page.keyboard.type(message)
  await page.keyboard.press('Enter')
  await page.waitForFunction(
    (n) => {
      const turns = [...document.querySelectorAll('[data-agent-turn]')]
      return turns.length === n + 1 && turns.at(-1).getAttribute('data-agent-turn') === 'done'
    },
    before,
    { timeout: 120_000 },
  )
  return page.evaluate(() => [...document.querySelectorAll('[data-agent-turn]')].at(-1).innerText)
}

/** File, Extensions, opened as a person opens it: the menu, then its row. */
async function openDialog(page) {
  await page.getByRole('menuitem', { name: 'File', exact: true }).or(page.getByRole('button', { name: 'File', exact: true })).first().click()
  await page.getByRole('menuitem', { name: /^Extensions/ }).first().click()
  await page.waitForSelector('[data-extend-dialog]', { timeout: WAIT })
}

async function closeDialog(page) {
  await page.keyboard.press('Escape')
  await page.waitForSelector('[data-extend-dialog]', { state: 'detached', timeout: WAIT })
}

const dialogRow = (page) => page.locator(`[data-extend-dialog] [data-extend-row="${COSTS.id}"]`)
const isTakenOut = (page) => page.evaluate((id) => !!document.querySelector(`[data-extend-dialog] [data-extend-taken-out] [data-extend-row="${id}"]`), COSTS.id)

/* ------------------------------------------------------------ the pictures of W1 and W10 */

/**
 * Waits until the stage holds its words: a text that is laid out for every named shape and every labelled
 * connector of the drawing. The stage's text comes a moment after the page, with its font, and nothing is drawn
 * meanwhile: a picture taken before it would rest too, and show a drawing with no names.
 */
function stageHasItsWords(page) {
  return page.waitForFunction(
    () => {
      const doc = window.__app.useDoc.getState().doc
      const words = [...Object.values(doc.nodes), ...Object.values(doc.edges)].filter((item) => item.label.trim() !== '').length
      let texts = 0
      window.__app.bridge.root.scene.traverse((object) => {
        if (typeof object.sync === 'function' && typeof object.text === 'string' && object.text !== '' && object.textRenderInfo) texts += 1
      })
      return document.fonts.status === 'loaded' && texts >= words
    },
    null,
    { timeout: BOOT_TIMEOUT },
  )
}

/**
 * A picture of the whole window once it rests: the stage has its words, a frame is asked for before each
 * picture, and three in a row are the same (the page keeps a stream to its server open, so its network never
 * falls silent to wait for).
 */
async function pictureAtRest(page) {
  await stageHasItsWords(page)
  let last = null
  let same = 0
  for (let tries = 0; tries < 12 && same < 2; tries += 1) {
    await page.evaluate(() => new Promise((resolve) => (window.__app.bridge.root.invalidate(), requestAnimationFrame(() => requestAnimationFrame(() => resolve())))))
    const picture = await page.screenshot()
    same = last !== null && picture.equals(last) ? same + 1 : 0
    last = picture
  }
  return last
}

/**
 * Basic and Build of the walk's drawing, each in a fresh context of a browser of its own backend, on a page that
 * is loaded TWICE. At a first visit the line under a shape is painted before or after its font has come,
 * whichever is first, and one page gives several pictures (the app's own, a known difference;
 * measured here: three different pictures in six). At a second visit the font comes from the browser's cache
 * and the picture is one (six of six).
 */
async function takePictures(base, stage) {
  const browser = await chromium.launch({ headless: true, args: [`--use-angle=${PICTURES_ANGLE}`, ...CHROMIUM_ARGS.filter((arg) => !arg.startsWith('--use-angle='))] })
  try {
    const pictures = {}
    for (const [name, query] of [['basic', `doc=${DIAGRAM}&app=basic`], ['build', `doc=${DIAGRAM}&app=factory&view=build`]]) {
      const context = await newContext(browser)
      const { page } = await openPage(context, base, query)
      await stageHasItsWords(page)
      await page.reload({ timeout: BOOT_TIMEOUT })
      await page.waitForFunction(() => !!window.__app?.bridge?.root, null, { timeout: BOOT_TIMEOUT })
      pictures[name] = await pictureAtRest(page)
      fs.writeFileSync(path.join(OUT, `${stage}-${name}.png`), pictures[name])
      await context.close()
    }
    return pictures
  } finally {
    await browser.close()
  }
}

/** How many pixels of two pictures differ, counted in an empty page (the browser decodes them). */
async function pixelsApart(a, b) {
  if (a.equals(b)) return 0
  const browser = await chromium.launch({ headless: true })
  try {
    return await (await browser.newPage()).evaluate(countApart, [a.toString('base64'), b.toString('base64')])
  } finally {
    await browser.close()
  }
}

async function countApart([one, other]) {
  const pixels = async (png) => {
    const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${png}`)).blob())
    const canvas = new OffscreenCanvas(image.width, image.height)
    const pen = canvas.getContext('2d')
    pen.drawImage(image, 0, 0)
    return pen.getImageData(0, 0, image.width, image.height).data
  }
  const [x, y] = [await pixels(one), await pixels(other)]
  if (x.length !== y.length) return -1
  let apart = 0
  for (let i = 0; i < x.length; i += 4) if (x[i] !== y[i] || x[i + 1] !== y[i + 1] || x[i + 2] !== y[i + 2] || x[i + 3] !== y[i + 3]) apart += 1
  return apart
}

/* ------------------------------------------------------------ the steps */

const STEPS = {
  async W2({ page, expect, step }) {
    const sent = Date.now()
    const coming = within(card(page).waitFor({ state: 'visible', timeout: WAIT })).then((there) => (there ? Date.now() - sent : null))
    const words = await send(page, 'fake:extend')
    const ms = await coming
    expect('the stand-in answered: its turn says what the shelf answered', words.includes('The shelf answered 200'), words)
    expect('the chat\'s activity line says "Offered a view: Costs"', words.includes(`Offered a view: ${COSTS.name}`), words)
    if (expect('the card stands', ms !== null)) timeAt(step, 'the card after Enter', ms, 2000)
    expect('there is no tab after the built-in views', JSON.stringify(await tabs(page)) === JSON.stringify(BUILT_IN_TABS), await tabs(page))
    expect('the folder holds one file, and it says accepted false', folder() === `${COSTS.id}.superglass-ext.json` && kept()?.accepted === false && kept()?.by === 'agent', `${folder()}; ${stamps()}`)
  },

  async W3({ page, expect }) {
    await card(page).getByRole('button', { name: 'Add to my app' }).click()
    expect(`the tab "${COSTS.name}" is on the strip, after the built-in views`, (await hasTab(page)) && JSON.stringify(await tabs(page)) === JSON.stringify([...BUILT_IN_TABS, COSTS.name]), await tabs(page))
    expect('a toast says it is added', (await toasts(page)).some((message) => message.startsWith(`${COSTS.name} is added.`)), await toasts(page))
    expect('the file says accepted true', kept()?.accepted === true, stamps())
  },

  async W4({ page, base, expect }) {
    await tabOf(page, COSTS.name).click()
    expect('the tab opens the view', await inView(page, COSTS.id))
    await page.waitForFunction(() => !!document.querySelector('[data-part="say"]') && !!document.querySelector('[data-block-kind="table"] tbody tr'), null, { timeout: 60_000 })
    const tried = await ask(base, 'PUT', `/api/extensions/${COSTS.id}?try=1&diagram=${DIAGRAM}`, strangersCopy(kept()))
    const onTheServer = (tried.body?.shows ?? []).find((line) => line.startsWith('Card: '))?.slice('Card: '.length)
    const sentence = await cardSays(page)
    expect('the card\'s sentence holds the run\'s cost, as the server works the same run out', /^\$[\d,.]+ in all\./.test(sentence ?? '') && sentence === onTheServer, `${sentence} / ${onTheServer}`)
    const dock = await table(page)
    const costs = (dock?.rows ?? []).map((row) => Number(row[dock.heads.indexOf('Cost')]?.replace(/[$,]/g, '')))
    expect('the dock\'s table has the dearest shape first', costs.length > 1 && costs.every((cost) => cost <= costs[0]), `${dock?.rows?.[0]?.join(' | ')}; ${costs.length} rows`)
    expect('three plates stand on the stage', (await plates(page, COSTS.id)) === 3, await plates(page, COSTS.id))
  },

  async W5({ page, expect }) {
    await forgetViews(page)
    const words = await send(page, 'fake:extend change')
    expect('the chat\'s activity line says "Changed the view Costs"', words.includes(`Changed the view ${COSTS.name}`), words)
    expect('a column "Tokens" is there', await hasColumn(page, 'Tokens'))
    expect('with no reload, and Costs is still the open view: the store held no other view between', (await viewsHeld(page)) === COSTS.id, await viewsHeld(page))
    const back = notice(page).getByRole('button', { name: 'Put it back' })
    expect('the notice offers "Put it back"', await within(back.waitFor({ state: 'visible', timeout: WAIT })), await notice(page).allInnerTexts())
    await back.click()
    expect('"Put it back": the column is gone', await hasColumn(page, 'Tokens', false))
    expect('and Costs is still open', (await viewsHeld(page)) === COSTS.id, await viewsHeld(page))
  },

  async W5b({ page, expect }) {
    await openDialog(page)
    await dialogRow(page).getByRole('button', { name: /^Take out/ }).click()
    await closeDialog(page)
    expect('the person took Costs out: the tab is gone', await hasTab(page, false))
    const offered = await send(page, 'fake:extend')
    expect('"fake:extend" again: the card stands', (await within(card(page).waitFor({ state: 'visible', timeout: WAIT }))) && offered.includes(`Offered a view: ${COSTS.name}`), offered)
    await card(page).getByRole('button', { name: 'Not now' }).click()
    expect('"Not now": the card goes and nothing is added', (await within(card(page).waitFor({ state: 'detached', timeout: WAIT }))) && kept()?.accepted === false, stamps())
    const changed = await send(page, 'fake:extend change')
    expect('"fake:extend change": the activity line says "Changed the offer Costs"', changed.includes(`Changed the offer ${COSTS.name}`), changed)
    expect('and the card stands again', await within(card(page).waitFor({ state: 'visible', timeout: WAIT })))
    await card(page).getByRole('button', { name: 'Add to my app' }).click()
    expect('"Add to my app": the tab is there', (await hasTab(page)) && kept()?.accepted === true, stamps())
  },

  async W6({ page, expect }) {
    await tabOf(page, COSTS.name).click()
    await inView(page, COSTS.id)
    const words = await send(page, 'fake:extend off')
    expect('the chat\'s activity line says "Switched off Costs"', words.includes(`Switched off ${COSTS.name}`), words)
    expect('Build is open and the tab is gone', (await inView(page, 'build')) && (await hasTab(page, false)), await tabs(page))
    await openDialog(page)
    await page.getByRole('switch', { name: `${COSTS.name}: on` }).focus()
    await page.keyboard.press('Space')
    expect('File, Extensions: the switch brings the tab back', (await hasTab(page)) && kept()?.on === true, stamps())
    await closeDialog(page)
  },

  async W7({ page, expect }) {
    const words = await send(page, 'fake:extend remove')
    expect('the chat\'s activity line says "Took out Costs"', words.includes(`Took out ${COSTS.name}`), words)
    expect('it is gone from the strip and from the folder', (await hasTab(page, false)) && kept() === null, folder())
    await openDialog(page)
    expect('and from the list of what is added: the dialog has it as taken out', await isTakenOut(page))
    await dialogRow(page).getByRole('button', { name: /^Put back/ }).click()
    expect('"Put back" in the dialog: it is there again', (await hasTab(page)) && kept()?.accepted === true && !(await isTakenOut(page)), stamps())
    await closeDialog(page)
  },

  async W8({ page, base, browser, expect }) {
    await tabOf(page, COSTS.name).click()
    await inView(page, COSTS.id)
    await page.reload({ timeout: BOOT_TIMEOUT })
    await page.waitForFunction(() => !!window.__app?.bridge?.root, null, { timeout: BOOT_TIMEOUT })
    expect('after a reload the view is on the strip', await hasTab(page), await tabs(page))
    expect('and Costs is the open view, with Build never open between', (await inView(page, COSTS.id)) && (await viewsHeld(page)) === COSTS.id, await viewsHeld(page))
    const second = await newContext(browser)
    const other = await openPage(second, base, `doc=${DIAGRAM}`)
    expect('a second browser on the same diagram has the tab too', await hasTab(other.page), await tabs(other.page))
    await second.close()
  },

  async W9({ page, base, expect }) {
    const listed = await arch3d('extension', 'list', '--dir', PLACES.workspace)
    expect('"superglass extension list" on the folder names it', listed.exit === 0 && listed.out.includes(`"${COSTS.name}" (${COSTS.id})`), listed.out.split('\n').slice(-3).join(' / ') || listed.err)
    // A command with --dir writes the files under the running server, which tells no open page (the command's
    // help says so): a person with the app open asks the server, and so does the walk.
    const off = await arch3d('extension', 'off', COSTS.id, '--server', base)
    expect('"off" from the terminal, asked of the server, takes the tab from the open page', off.out === `Switched off ${COSTS.name}.` && (await hasTab(page, false)), off.out || off.err)
    const on = await arch3d('extension', 'on', COSTS.id, '--server', base)
    expect('and "on" brings it back', on.out === `Switched on ${COSTS.name}.` && (await hasTab(page)), on.out || on.err)
  },

  // The plan's step 8 with no time between: the action is on the tab's stream before the tab has taken the view
  // in, so the tab reads the shelf first, and "done in the tab" is true.
  async W9b({ page, base, expect }) {
    const state = `/api/extensions/${COSTS.id}/state`
    await ask(base, 'POST', state, { on: false })
    await hasTab(page, false)
    await ask(base, 'POST', state, { on: true })
    const sent = await ask(base, 'POST', `/api/diagrams/${DIAGRAM}/ui`, { actions: [{ type: 'factory', view: COSTS.id }] })
    expect('a script that names the view the moment it is switched on takes the tab there', sent.body?.tabs === 1 && (await inView(page, COSTS.id)), `${sent.status}, sent to ${sent.body?.tabs} tab(s); the tab is in ${await page.evaluate(() => window.__app.useUI.getState().factoryView)}`)
  },
}

/** W1: the drawing saved to the walk's workspace, as the app itself gives the example; then a picture of Basic and one of Build. */
async function beforeAnything(base) {
  const expect = expectAt('W1')
  const browser = await chromium.launch({ headless: true, args: CHROMIUM_ARGS })
  let document
  try {
    const example = await openPage(await newContext(browser), base, `sample=${DIAGRAM}`)
    document = await example.page.evaluate(() => window.__app.useDoc.getState().doc)
  } finally {
    await browser.close()
  }
  const saved = await ask(base, 'POST', '/api/diagrams', { id: DIAGRAM, document })
  expect(`"${DIAGRAM}" is saved to the walk's workspace`, saved.status === 201, `${saved.status} ${JSON.stringify(saved.body?.error ?? saved.body?.id)}`)
  const drawing = await drawingKept(base)
  const pictures = await takePictures(base, 'w1')
  expect('a picture of Basic and one of Build are taken, with nothing added', pictures.basic.length > 0 && pictures.build.length > 0, `${pictures.basic.length} and ${pictures.build.length} bytes`)
  return { drawing, pictures }
}

/** W10, on the page: the person takes out what is left, in File, Extensions. */
async function takeAllOut(page, errors) {
  const expect = expectAt('W10')
  await openDialog(page)
  await dialogRow(page).getByRole('button', { name: /^Take out/ }).click()
  await closeDialog(page)
  expect('all is taken out: the strip is the built-in views', (await hasTab(page, false)) && JSON.stringify(await tabs(page)) === JSON.stringify(BUILT_IN_TABS), await tabs(page))
  expect('the page raised no error in the whole walk', errors.length === 0, errors.join(' | '))
  expect('the folder holds only .history/', folder() === '.history', folder())
}

/** W10, after it: the drawing and the two pictures are those of W1. */
async function asItWas(base, start) {
  const expect = expectAt('W10')
  expect('the document is what it was', (await drawingKept(base)) === start.drawing)
  const pictures = await takePictures(base, 'w10')
  for (const [name, said] of [['basic', 'Basic'], ['build', 'Build']]) {
    const apart = await pixelsApart(start.pictures[name], pictures[name])
    expect(`${said} is the picture of W1`, apart === 0, `${apart} pixels apart (w1-${name}.png, w10-${name}.png)`)
  }
}

/** An extension as a caller sends it: what is kept, without the server's stamps. */
function strangersCopy(file) {
  const { format, version, id, kind, contract, name, about, content } = file ?? {}
  return { format, version, id, kind, contract, name, about, content }
}

/* ------------------------------------------------------------ the walk */

async function walk() {
  fs.mkdirSync(OUT, { recursive: true })
  if (!process.argv.includes('--built')) await buildPrivately()
  if (!isBuilt()) throw new Error(`There is no build in ${OUT}: run the walk once without --built.`)
  fs.rmSync(PLACES.workspace, { recursive: true, force: true })
  fs.mkdirSync(PLACES.workspace, { recursive: true })
  writeAgentConfig()
  const server = await startServer()
  const release = await takeSlot('browser', NAME)
  let browser
  try {
    const base = server.url
    const notTheStandIn = await standInAnswers(base)
    if (notTheStandIn !== null) {
      say(`Stopped before anything was sent to an agent: on ${base} ${notTheStandIn}.`)
      return 2
    }
    say(`The walk's server: ${base}. The agent that answers is the stand-in. The walk is drawn with ${CHROMIUM_ARGS[0]}, its pictures with --use-angle=${PICTURES_ANGLE}.`)

    const start = await beforeAnything(base)
    browser = await chromium.launch({ headless: true, args: CHROMIUM_ARGS })
    const { page, errors } = await openPage(await newContext(browser), base, `doc=${DIAGRAM}`)
    for (const [step, carryOut] of Object.entries(STEPS)) {
      const expect = expectAt(step)
      try {
        await carryOut({ page, base, browser, expect, step })
      } catch (error) {
        expect('the step could be walked to its end', false, error.message)
      }
    }
    await takeAllOut(page, errors)
    await browser.close()
    browser = undefined
    await asItWas(base, start)
  } finally {
    await browser?.close()
    release()
    server.close()
  }
  const failed = rows.filter((row) => row.result === 'fail')
  say(`${rows.length - failed.length} of ${rows.length} expectations passed in ${new Set(rows.map((row) => row.step)).size} steps.`)
  return failed.length === 0 ? 0 : 1
}

let exit = 1
try {
  exit = await walk()
} catch (error) {
  say(`The walk broke: ${error.stack ?? error.message}`)
} finally {
  fs.writeFileSync(path.join(OUT, 'walk.txt'), `${lines.join('\n')}\n`)
  fs.writeFileSync(path.join(OUT, 'walk.json'), JSON.stringify({ rows }, null, 1))
}
process.exit(exit)
