#!/usr/bin/env node
// The walk of "Ask the agent" on a tutorial's card: from the card's button to a question in the chat, a turn that
// is about the tutorial and no diagram, and the chat that follows the tasks, carried out by real keys and the
// real pointer in the running app, with a stand-in agent in a model's place. NO MODEL IS ASKED ANYTHING.
//
//   node scripts/walk-tutor-agent.mjs                 a private build, a server of its own → tmp/walk-tutor-agent/
//   node scripts/walk-tutor-agent.mjs --out tmp/w2    another folder
//   node scripts/walk-tutor-agent.mjs --built         walk on the build that folder holds from the run before
//   node scripts/walk-tutor-agent.mjs --only A15,A16  the steps whose names begin so, and no other (A2 to A7 are one sitting)
//
// Exits 1 unless every expectation passed, and 2 where the agent that answers is not the stand-in: nothing is
// sent to an agent then. On a machine with a graphics card: SUPERGLASS_ANGLE=gl-egl.
//
// WHAT IT STANDS ON. Its own build of the app and of the server, its own server on a free port with `timeout` in
// front where the machine has one, an EMPTY workspace folder of its own, and an agent config that names ONE
// harness: the stand-in (server/agent/fake-harness.mjs), which echoes what it was told ("fake:echo") or answers
// with the line the app marked as the task in hand ("fake:tutorial"). And a second address that serves the same
// build as plain files, with no Superglass server behind it: the page a person with no server has.
//
// WHAT IT HOLDS is the table STEPS, in the order a person would go: with no server the card's button copies the
// question; with an agent it puts the question in the chat and sends nothing; a turn tells the agent the
// tutorial and writes nothing anywhere; the chat says the next task itself; "Do it for me" leaves the chat in
// front; a task in the side panel puts the chat away and says how it comes back, and no ring stands round the chat;
// once that task is over the chat is in front again; the things to ask fill the box; "Back" is said by the chat
// too, and so are a tutorial's end and the first task of the next one; "I did it. What next?" is offered only
// where the person did the task, also where the app sees a task done only a moment after the card's keys; Enter
// held on the card's button or on the command's row sends nothing; the button says what a press will do; at a
// tutorial's end the agent is told the buttons the card has then; the mark of the task in hand stays with its task.
import { chromium } from '@playwright/test'
import { execFile, spawn } from 'node:child_process'
import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { addressSaid } from '../src/api/runningAt.mjs'
import { TASK_IN_HAND } from '../src/api/tutorialMark.mjs'
import { BOOT_TIMEOUT, CHROMIUM_ARGS, keepFlagsOff, ROOT } from './lib/harness.mjs'
import { takeSlot } from './lib/slots.mjs'
import { pressCommand } from './lib/tutorials-keys.mjs'

const NAME = 'walk-tutor-agent'
const VIEWPORT = { width: 1280, height: 720 }
/** The stand-in as the walk's agent config names it: the server must list exactly this as its default. */
const STAND_IN = { id: 'fake', name: 'Stand-in agent of the walk' }
/** How long the walk's own server may live at the most: it ends by itself where the walk is cut off. */
const SERVER_SECONDS = 1200
const WAIT = 30_000
const WHAT_NOW = 'What do I do now?'
const DID_IT = 'I did it. What next?'
const ASKS = [WHAT_NOW, 'Walk me through this tutorial, task by task.', 'What will I have learned at the end?']
const ASKS_FINISHED = ['What did I learn in this tutorial?', 'What should I try next?']
const COPIED = 'Copied the question. Paste it into any assistant.'
const ASK_DOES = 'Opens a chat about this tutorial with “What do I do now?” ready. Nothing is sent until you press Enter.'
const COPY_DOES = 'Copies “What do I do now?” with what this tutorial has shown so far, to paste into any assistant.'

const option = (name) => (process.argv.includes(name) ? process.argv[process.argv.indexOf(name) + 1] : undefined)
const OUT = path.resolve(ROOT, option('--out') ?? path.join('tmp', NAME))
const PLACES = { app: path.join(OUT, 'app'), bundle: path.join(OUT, 'bundle'), workspace: path.join(OUT, 'ws'), agent: path.join(OUT, 'agent.json') }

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
    say(`${step}: ${pass ? 'ok' : 'FAILED'}  ${expectation}${seen === '' ? '' : `  [${String(seen).replace(/\s+/g, ' ').slice(0, 400)}]`}`)
    return pass
  }
}

/* ------------------------------------------------------------ its own build, workspace, agent and servers */

function run(program, args, log) {
  return new Promise((resolve, reject) => {
    execFile(program, args, { cwd: ROOT, env: { ...process.env, SUPERGLASS_SERVER: '' }, timeout: 600_000, maxBuffer: 64 * 1024 * 1024 }, (error, stdout, stderr) => {
      fs.writeFileSync(log, `${stdout}\n${stderr}`)
      if (error) reject(new Error(`It did not build: see ${log}`))
      else resolve()
    })
  })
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

/** A server of the walk's own on a free port, on a workspace folder and an agent config. Answers its address and what ends it. */
function startServer(workspace = PLACES.workspace, agentConfig = PLACES.agent, logName = 'server.log') {
  const args = [path.join(PLACES.bundle, 'server.js'), '--port', '0', '--dir', workspace, '--app', PLACES.app, '--agent-config', agentConfig]
  const hasTimeout = ['/usr/bin/timeout', '/bin/timeout'].some((file) => fs.existsSync(file))
  const child = hasTimeout ? spawn('timeout', [String(SERVER_SECONDS), process.execPath, ...args], { cwd: ROOT }) : spawn(process.execPath, args, { cwd: ROOT })
  const log = fs.createWriteStream(path.join(OUT, logName))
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
    child.on('exit', (code) => reject(new Error(`The walk's server ended at its start (${code}): see ${path.join(OUT, logName)}`)))
  })
}

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.wasm': 'application/wasm' }

/** The same build as plain files, with no Superglass server behind it: every address under /api answers 404, as a static host does. */
function startPlainFiles() {
  const server = http.createServer((request, response) => {
    const asked = decodeURIComponent(new URL(request.url, 'http://x').pathname)
    const file = path.join(PLACES.app, asked === '/' ? 'index.html' : asked)
    if (asked.startsWith('/api/') || !file.startsWith(PLACES.app) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      response.writeHead(404, { 'Content-Type': 'text/plain' }).end('Not found')
      return
    }
    response.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] ?? 'application/octet-stream' }).end(fs.readFileSync(file))
  })
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve({ url: `http://127.0.0.1:${server.address().port}`, close: () => server.close() })))
}

/** Whether the agent that answers on this server is the stand-in, and why not where it is not. */
async function standInAnswers(base) {
  const listed = await (await fetch(`${base}/api/agent/harnesses`)).json()
  const first = (listed.harnesses ?? [])[0]
  if (listed.configError) return `its agent config was not read: ${listed.configError}`
  if (listed.default !== STAND_IN.id || first?.id !== STAND_IN.id || first?.name !== STAND_IN.name) return `its default agent is "${listed.default}" ("${first?.name}"), not the walk's stand-in`
  if (listed.tutorials !== true) return 'it does not say that it takes a turn about a tutorial'
  return first.installed === true ? null : 'the stand-in is listed as not installed'
}

const folder = () => fs.readdirSync(PLACES.workspace).filter((name) => !name.startsWith('.')).sort().join(', ') || '(empty)'

/* ------------------------------------------------------------ a page of the app */

/** A page on a tutorial, its first task in hand, with every request it makes written down. */
async function openTutorial(browser, base, tutorial, { theme = 'dark', viewport = VIEWPORT } = {}) {
  const context = await browser.newContext({ viewport })
  await keepFlagsOff(context)
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  const page = await context.newPage()
  const errors = []
  const requests = []
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`))
  page.on('request', (request) => requests.push(`${request.method()} ${new URL(request.url()).pathname}`))
  await page.goto(`${base}/?tutorial=${tutorial}&theme=${theme}`, { timeout: BOOT_TIMEOUT })
  await page.waitForFunction(() => !!window.__arch3d?.bridge?.root && !!window.__arch3d?.tutorials, null, { timeout: BOOT_TIMEOUT })
  await page.evaluate(() => window.__arch3d.tutorials.ready())
  await page.waitForFunction(() => window.__arch3d.tutorials.state().phase === 'task', null, { timeout: BOOT_TIMEOUT })
  return { page, errors, requests, context }
}

const within = (promise) => promise.then(() => true, () => false)
const state = (page) => page.evaluate(() => window.__arch3d.tutorials.state())
const atTask = (page, number) => within(page.waitForFunction((n) => window.__arch3d.tutorials.state().phase === 'task' && window.__arch3d.tutorials.state().number === n, number, { timeout: WAIT }))
const told = (page) => page.evaluate(() => window.__arch3d.tutorials.told())
const askButton = (page) => page.locator('[data-tutorial-card] [data-tutorial-button="ask"]')
const askReads = (page, words) => within(page.waitForFunction((want) => document.querySelector('[data-tutorial-card] [data-tutorial-button="ask"]')?.textContent?.trim() === want, words, { timeout: WAIT }))
const box = (page) => page.locator('[data-agent-panel] [data-agent-message]')
const boxHolds = (page, text) => within(page.waitForFunction((want) => document.querySelector('[data-agent-panel] [data-agent-message]')?.value === want, text, { timeout: WAIT }))
const keyboardInBox = (page) => page.evaluate(() => document.activeElement?.matches('[data-agent-panel] [data-agent-message]') === true)
const sideTab = (page) => page.evaluate(() => window.__arch3d.useUI.getState().sidePanel)
const turnsSent = (requests) => requests.filter((line) => /^POST .*\/turns$/.test(line)).length
const toasts = (page) => page.evaluate(() => window.__arch3d.useUI.getState().toasts.map((toast) => toast.message))
const clipboard = (page) => page.evaluate(() => navigator.clipboard.readText())
const appLines = (page) => page.locator('[data-agent-app-line]').allInnerTexts()
const asks = (page) => page.locator('[data-agent-panel] [data-agent-ask]').allInnerTexts()
const linked = (page) => page.evaluate(() => new URLSearchParams(location.search).get('doc'))
const cardNote = async (page) => (await page.locator('[data-tutorial-card] [data-tutorial-note]').innerText().catch(() => '')).replace(/\s+/g, ' ')
/** The ring's box beside the side panel's, each as left, top, right, bottom; null where no ring is shown. */
const ringAndSide = (page) =>
  page.evaluate(() => {
    const ring = document.querySelector('.tutorial-ring[data-shown]')?.getBoundingClientRect()
    const side = document.querySelector('.app__side')?.getBoundingClientRect()
    return ring && side ? { ring: [ring.left, ring.top, ring.right, ring.bottom].map(Math.round), side: [side.left, side.top, side.right, side.bottom].map(Math.round) } : null
  })
/** The ring stands in the side panel, round the task's place there (the lessons point at a button or a list of the panel, not at the panel as a whole). */
const ringInSide = (found) => found !== null && found.ring[0] >= found.side[0] - 8 && found.ring[1] >= found.side[1] - 8 && found.ring[2] <= found.side[2] + 8 && found.ring[3] <= found.side[3] + 8
/** A task's place is in the side panel: the panel itself, or a place of it, which the page's table names `side.…` (src/ui/tutorials/places.ts). */
const pointsIntoSide = (point) => point.region === 'side' || String(point.place ?? '').startsWith('side.')
/** Waits until the chat's last line of the app's own reads so; answers whether it came. */
const appSaysLast = (page, pattern) =>
  within(page.waitForFunction((source) => new RegExp(source).test([...document.querySelectorAll('[data-agent-app-line]')].at(-1)?.textContent.replace(/^The app:\s*/, '') ?? ''), pattern.source, { timeout: WAIT }))
/** The key that does a task of a tutorial, as it works now. */
const keyOf = (page, tutorial, task) => page.evaluate(([id, at]) => window.__arch3d.tutorials.keysFor(window.__arch3d.tutorials.list().find((one) => one.id === id).tasks[at].keys[0].run)[0], [tutorial, task])

/** Waits until a tooltip on the page reads so; answers whether one came. */
const tipReads = (page, words) => within(page.waitForFunction((want) => [...document.querySelectorAll('[role="tooltip"]')].some((tip) => tip.textContent === want), words, { timeout: WAIT }))
const tips = (page) => page.locator('[role="tooltip"]').allInnerTexts()
/**
 * Rests the pointer on a control, once the control stands still: a card may still be on its way to its place as
 * the task begins, and a pointer that came too early would be left behind on the stage.
 */
async function restOn(page, control) {
  let box = await control.boundingBox()
  for (let looks = 0; looks < 40; looks++) {
    await page.waitForTimeout(150)
    const now = await control.boundingBox()
    const still = box !== null && now !== null && now.x === box.x && now.y === box.y
    box = now
    if (still) break
  }
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 4 })
}
/** The command a task of a tutorial is done by (0 is the first task). */
const commandOf = (page, tutorial, task) => page.evaluate(([id, at]) => window.__arch3d.tutorials.list().find((one) => one.id === id).tasks[at].keys[0].run, [tutorial, task])
/** One press of Enter held for a second, as a keyboard sends it: the key goes down, waits half a second, then repeats. */
async function holdEnter(page) {
  await page.keyboard.down('Enter')
  await page.waitForTimeout(500)
  for (let repeat = 0; repeat < 5; repeat++) {
    await page.keyboard.down('Enter')
    await page.waitForTimeout(100)
  }
  await page.keyboard.up('Enter')
}

/** Empties the message box with real keys. */
async function emptyBox(page) {
  await box(page).click()
  await page.keyboard.press('ControlOrMeta+A')
  await page.keyboard.press('Backspace')
}

/** Types a message into the chat with real keys, sends it with Enter, and waits for the turn to end. Answers the turn's words. */
async function send(page, message) {
  const before = await page.locator('[data-agent-turn]').count()
  await emptyBox(page)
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

/** The list of commands, asked for by its key and by what a person types; answers its first row. */
async function firstRowFor(page, typed) {
  await page.keyboard.press('ControlOrMeta+K')
  await page.waitForSelector('[role="listbox"][aria-label="Commands"]', { timeout: WAIT })
  await page.keyboard.type(typed)
  await page.waitForFunction(() => document.querySelector('[role="option"][aria-selected="true"]') !== null, null, { timeout: WAIT })
  return page.evaluate(() => {
    const row = document.querySelector('[role="option"][aria-selected="true"]')
    const about = document.getElementById(row.getAttribute('aria-describedby') ?? '')?.textContent ?? ''
    return { id: row.getAttribute('data-command'), title: row.querySelector('.palette__title')?.textContent ?? '', greyed: row.getAttribute('aria-disabled') === 'true', says: `${row.textContent} ${about}` }
  })
}

/** The card's box and each of its buttons: whether every button lies whole inside the card at this width. */
function cardAt(page, width) {
  return page.evaluate((px) => {
    const card = document.querySelector('[data-tutorial-card]')
    const was = card.style.width
    card.style.width = `${px}px`
    const box = card.getBoundingClientRect()
    const buttons = [...card.querySelectorAll('.tutorial-card__foot button')].map((button) => {
      const one = button.getBoundingClientRect()
      return { name: button.textContent.trim(), whole: one.left >= box.left && one.right <= box.right && one.top >= box.top && one.bottom <= box.bottom && button.scrollWidth <= button.clientWidth + 1 }
    })
    const rowsOfFoot = new Set([...card.querySelectorAll('.tutorial-card__foot button')].map((button) => Math.round(button.getBoundingClientRect().top))).size
    // The same card with the new button taken out of its foot: how much of the height is that button's.
    const ask = card.querySelector('[data-tutorial-button="ask"]')
    ask.style.display = 'none'
    const without = Math.round(card.getBoundingClientRect().height)
    ask.style.display = ''
    const out = { width: Math.round(box.width), height: Math.round(box.height), without, rows: rowsOfFoot, buttons }
    card.style.width = was
    return out
  }, width)
}

/* ------------------------------------------------------------ the steps */

const STEPS = {
  /** With no server behind the page: the button copies, and so does the command. */
  'A1 no server': async ({ browser, plain, expect }) => {
    const { page, errors, requests } = await openTutorial(browser, plain, 'firstSteps')
    expect('the card\'s button reads "Copy the question"', await askReads(page, 'Copy the question'), await askButton(page).innerText().catch(() => 'no button'))
    const buttons = await page.locator('[data-tutorial-card] .tutorial-card__foot button').allInnerTexts()
    expect('it stands after "Do it for me" and before "Leave"', JSON.stringify(buttons) === JSON.stringify(['Back', 'Do it for me', 'Copy the question', 'Leave']), buttons.join(' | '))
    // Read before the press: after it the lines also say the app's message that the question was copied.
    const linesNow = await told(page)
    await restOn(page, askButton(page))
    expect('a pointer that rests on the button is told what a press will do', await tipReads(page, COPY_DOES), (await tips(page)).join(' | ') || 'no tooltip')
    await page.screenshot({ path: path.join(OUT, 'a1-copy-tooltip-dark-1280.png') })
    await askButton(page).click()
    await page.waitForFunction((want) => window.__arch3d.useUI.getState().toasts.some((toast) => toast.message === want), COPIED, { timeout: WAIT }).catch(() => {})
    expect(`a press says "${COPIED}"`, (await toasts(page)).includes(COPIED), (await toasts(page)).join(' | '))
    const copied = await clipboard(page)
    expect('the clipboard holds the first line, what an agent would be told, and the question', copied === ['I am doing a tutorial of the app Superglass.', ...linesNow, `My question: ${WHAT_NOW}`].join('\n'), copied.slice(0, 200))
    expect('the tutorial is at its task', (await state(page)).number === 1 && (await sideTab(page)) !== 'agent', JSON.stringify(await state(page)))
    const row = await firstRowFor(page, 'ask the agent about')
    expect('the list of commands finds "Ask the agent about this tutorial" first', row.id === 'help.askAboutTutorial' && row.title === 'Ask the agent about this tutorial' && !row.greyed, JSON.stringify(row))
    await page.evaluate(() => navigator.clipboard.writeText('nothing yet'))
    await page.keyboard.press('Enter')
    await page.waitForFunction(() => navigator.clipboard.readText().then((text) => text.startsWith('I am doing a tutorial')), null, { timeout: WAIT }).catch(() => {})
    // The same but for what happened since: the list's own command ran, and the app's message of the first copy may still be up.
    const since = (text) => text.split('\n').filter((line) => !/^The (last command that ran|app's last message):/.test(line)).join('\n')
    expect('the command copies the same', since(await clipboard(page)) === since(copied), (await clipboard(page)).slice(0, 120))
    expect('the list of commands is not named as the last command that ran', !(await clipboard(page)).includes('The last command that ran: “Find a command”'), (await clipboard(page)).split('\n').filter((line) => line.startsWith('The last command')).join(' | '))
    expect('no turn was sent and nothing was posted', requests.every((line) => !line.startsWith('POST')), requests.filter((line) => line.startsWith('POST')).join(' | '))
    // The browser refuses the clipboard (a page that is not served securely): the question is on no screen to select.
    await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', { value: { writeText: () => Promise.reject(new Error('refused')) }, configurable: true }))
    await askButton(page).click()
    const notCopied = 'The browser did not let this page copy the question.'
    expect('where the browser refuses, a press says that the question was not copied, and tells nobody to select a text by hand', (await within(page.waitForFunction((want) => window.__arch3d.useUI.getState().toasts.some((toast) => toast.message === want), notCopied, { timeout: WAIT }))) && !(await toasts(page)).some((message) => message.includes('by hand')), (await toasts(page)).join(' | '))
    // Outside a tutorial: "Leave", then the command is greyed with its sentence.
    await page.locator('[data-tutorial-card] [data-tutorial-button="leave"]').click()
    await page.waitForFunction(() => window.__arch3d.tutorials.state().phase !== 'task', null, { timeout: WAIT }).catch(() => {})
    const after = await firstRowFor(page, 'ask the agent about')
    expect('with no task in hand the command is greyed and says "Start a tutorial first"', after.id === 'help.askAboutTutorial' && after.greyed && after.says.includes('Start a tutorial first'), JSON.stringify(after))
    await page.keyboard.press('Escape')
    expect('the page raised no error', errors.length === 0, errors.join(' | '))
    await page.context().close()
  },

  /** With the stand-in agent: the button puts the question in the chat and sends nothing. */
  'A2 ask': async ({ page, requests, expect }) => {
    expect('the card\'s button reads "Ask the agent"', await askReads(page, 'Ask the agent'), await askButton(page).innerText().catch(() => 'no button'))
    await restOn(page, askButton(page))
    expect('a pointer that rests on the button is told what a press will do, and that nothing is sent', await tipReads(page, ASK_DOES), (await tips(page)).join(' | ') || 'no tooltip')
    await page.screenshot({ path: path.join(OUT, 'a2-ask-tooltip-dark-1280.png') })
    await askButton(page).click()
    expect('the Agent tab is in front', (await within(page.waitForFunction(() => window.__arch3d.useUI.getState().sidePanel === 'agent', null, { timeout: WAIT }))) && (await box(page).count()) === 1, await sideTab(page))
    expect('the message box holds "What do I do now?"', await boxHolds(page, WHAT_NOW), await box(page).inputValue().catch(() => 'no box'))
    expect('the keyboard is in the box', await within(page.waitForFunction(() => document.activeElement?.matches('[data-agent-panel] [data-agent-message]') === true, null, { timeout: WAIT })))
    const head = await page.locator('[data-agent-panel] [data-agent-tutorial]').innerText().catch(() => '')
    expect('the chat says what it is about', head === 'About the tutorial “First steps”. The agent reads the card\'s words and what the app shows, not your drawing.', head)
    expect('three things to ask stand under the box', JSON.stringify(await asks(page)) === JSON.stringify(ASKS), (await asks(page)).join(' | '))
    const hint = (await page.locator('#agent-composer-hint').innerText().catch(() => '')).replace(/\s+/g, ' ')
    expect('the line under the box says how the keyboard gets back to the drawing', hint === 'Enter sends. Esc goes back to the drawing.', hint)
    expect('no turn was sent', turnsSent(requests) === 0, requests.filter((line) => line.startsWith('POST')).join(' | '))
    await page.screenshot({ path: path.join(OUT, 'a2-ask-dark-1280.png') })
  },

  /** A turn: the agent is told the tutorial, nothing is written, the tutorial stays at its task. */
  'A3 turn': async ({ page, requests, expect }) => {
    const linesNow = await told(page)
    const answer = await send(page, 'fake:echo')
    const quoted = linesNow.filter((line) => answer.includes(JSON.stringify(line)))
    expect('the answer holds every line of the tutorial, in quotes', quoted.length === linesNow.length && linesNow.length > 10, `${quoted.length} of ${linesNow.length} lines`)
    const first = linesNow.find((line) => line.startsWith('1. ')) ?? ''
    expect('the first task is the one in hand', first.endsWith(`${TASK_IN_HAND}.`) && linesNow.filter((line) => line.includes(TASK_IN_HAND)).length === 1 && answer.includes(JSON.stringify(first)), first)
    expect('the lines say what the app shows', ['The app shows AI factory, the Build view, flat.', 'Selected: nothing.'].every((line) => linesNow.includes(line)) && linesNow.some((line) => /^The practice drawing has \d+ shapes?, \d+ connectors? and \d+ layers?\.$/.test(line)), linesNow.filter((line) => /^(The app shows|Selected|The practice drawing)/.test(line)).join(' | '))
    expect('the agent is told that no diagram is on the stage', answer.includes('No diagram of the workspace is on the stage.'), answer.slice(0, 200))
    expect('one turn was sent', turnsSent(requests) === 1, String(turnsSent(requests)))
    expect('the workspace folder holds no new file', folder() === '(empty)', folder())
    expect('the tab is linked to no diagram and the tutorial is at its task', (await linked(page)) === null && (await state(page)).number === 1, `${await linked(page)} ${JSON.stringify(await state(page))}`)
  },

  /** Escape hands the keyboard to the stage; the task done by its key is said by the chat itself. */
  'A4 next task': async ({ page, expect }) => {
    await box(page).click()
    await page.keyboard.press('Escape')
    expect('Escape in the box hands the keyboard to the stage and the chat stays in front', !(await keyboardInBox(page)) && (await sideTab(page)) === 'agent' && (await state(page)).phase === 'task', `${await sideTab(page)} ${JSON.stringify(await state(page))}`)
    await page.keyboard.press(await keyOf(page, 'firstSteps', 0))
    expect('the card is at task 2', await atTask(page, 2), JSON.stringify(await state(page)))
    const second = (await told(page)).find((line) => line.startsWith('2. ')) ?? ''
    await page.waitForFunction(() => document.querySelectorAll('[data-agent-app-line]').length > 0, null, { timeout: WAIT }).catch(() => {})
    const said = await appLines(page)
    expect('the chat shows the app\'s own line "Task 2 of 9: …"', said.length === 1 && /^Task 2 of 9: \S/.test(said[0].replace(/^The app:\s*/, '')), said.join(' | '))
    expect('the first thing to ask reads "I did it. What next?"', (await asks(page))[0] === DID_IT, (await asks(page)).join(' | '))
    const answer = await send(page, 'fake:tutorial')
    // The chat draws a line that begins with a number as a row of a list: the number is its mark, not its text.
    expect('asked again, the agent is told that task 2 is the one in hand', second.endsWith(`${TASK_IN_HAND}.`) && answer.includes(second.replace(/^2\. /, '')), `${second} / ${answer.slice(0, 200)}`)
    expect('once the person has written, the first thing to ask reads "What do I do now?" again', (await asks(page))[0] === WHAT_NOW, (await asks(page)).join(' | '))
  },

  /** "Do it for me" with the chat in front: the task is done and the chat stays. */
  'A5 do it for me': async ({ page, requests, expect }) => {
    await page.locator('[data-tutorial-card] [data-tutorial-button="doIt"]').click()
    expect('the task is done: the card is at task 3', await atTask(page, 3), JSON.stringify(await state(page)))
    expect('the chat is still in front, with its conversation', (await sideTab(page)) === 'agent' && (await page.locator('[data-agent-turn]').count()) === 2, `${await sideTab(page)}, ${await page.locator('[data-agent-turn]').count()} turns`)
    expect('the chat says the task that came, and the first thing to ask reads "What do I do now?": the card did the task, not the person', (await appSaysLast(page, /^Task 3 of 9: \S/)) && (await asks(page))[0] === WHAT_NOW, `${(await appLines(page)).at(-1)} / ${(await asks(page)).join(' | ')}`)
    // The next two tasks open a name and type it ("Ship", then Enter). With the keyboard in the chat's message
    // box as the button is pressed, those keys must go to the stage: Enter in the box would send a message.
    const sent = turnsSent(requests)
    for (const next of [4, 5]) {
      await emptyBox(page)
      await page.keyboard.type('my own words')
      await page.locator('[data-tutorial-card] [data-tutorial-button="doIt"]').click()
      expect(`with the keyboard in the message box, "Do it for me" does the task: the card is at task ${next}`, await atTask(page, next), JSON.stringify(await state(page)))
    }
    const named = await page.evaluate(() => Object.values(window.__arch3d.useDoc.getState().doc.nodes).map((node) => node.label))
    expect('the new shape is named "Ship", the message box holds what the person typed, and nothing was sent', named.includes('Ship') && (await box(page).inputValue()) === 'my own words' && turnsSent(requests) === sent, `${named.join(', ')} / ${await box(page).inputValue()} / ${turnsSent(requests)} turns`)
  },

  /** The three things to ask each fill the box and send nothing; the chat's key puts the chat away. */
  'A6 things to ask': async ({ page, requests, expect }) => {
    const sent = turnsSent(requests)
    const offered = await asks(page)
    for (const [i, ask] of offered.entries()) {
      await emptyBox(page)
      await page.locator('[data-agent-panel] [data-agent-ask]').nth(i).click()
      expect(`"${ask}" fills the box`, await boxHolds(page, ask), await box(page).inputValue())
    }
    expect('none of them sent anything', turnsSent(requests) === sent, `${turnsSent(requests)} turns, ${sent} before`)
    await emptyBox(page)
    await page.keyboard.press('ControlOrMeta+J')
    expect('the chat\'s key, with the keyboard in the box, puts the chat away', await within(page.waitForFunction(() => window.__arch3d.useUI.getState().sidePanel === 'design', null, { timeout: WAIT })), await sideTab(page))
  },

  /** The card with five buttons in its foot, at three widths. */
  'A7 the card': async ({ page, requests, expect }) => {
    const seen = (at) => `${at.width} x ${at.height} px (${at.without} px without the new button), the foot in ${at.rows} row(s): ${at.buttons.map((button) => `${button.name}${button.whole ? '' : ' CUT'}`).join(' | ')}`
    for (const width of [520, 360, 240]) {
      const at = await cardAt(page, width)
      expect(`at ${width} px the card has its four buttons and none is cut`, at.buttons.length === 4 && at.buttons.every((button) => button.whole), seen(at))
    }
    await page.evaluate(() => window.__arch3d.useUI.getState().setAppMode('basic'))
    await page.waitForSelector('[data-tutorial-card] [data-tutorial-button="putBack"]', { timeout: WAIT })
    for (const width of [520, 360, 240]) {
      const at = await cardAt(page, width)
      expect(`at ${width} px the card has five buttons and none is cut`, at.buttons.length === 5 && at.buttons.every((button) => button.whole), seen(at))
    }
    // One small picture of the card at its narrowest, with its five buttons.
    const card = page.locator('[data-tutorial-card]')
    const was = await card.evaluate((el) => {
      const width = el.style.width
      el.style.width = '240px'
      return width
    })
    await card.screenshot({ path: path.join(OUT, 'a7-card-240-dark.png') })
    await card.evaluate((el, width) => {
      el.style.width = width
    }, was)
    // "Put it back" with the chat in front: the interface is the tutorial's again, and the chat stays.
    await askButton(page).click()
    await boxHolds(page, WHAT_NOW)
    const sent = turnsSent(requests)
    await page.locator('[data-tutorial-card] [data-tutorial-button="putBack"]').click()
    const putBack = await within(page.waitForFunction(() => window.__arch3d.tutorials.state().phase === 'task' && window.__arch3d.useUI.getState().appMode === 'factory' && document.querySelector('[data-tutorial-card] [data-tutorial-button="putBack"]') === null, null, { timeout: WAIT }))
    expect('"Put it back" with the chat in front: the task is in hand again in AI factory, the chat is still in front with the question in its box, and nothing was sent', putBack && (await sideTab(page)) === 'agent' && (await box(page).inputValue()) === WHAT_NOW && turnsSent(requests) === sent, `${JSON.stringify(await state(page))} ${await sideTab(page)} / ${await box(page).inputValue().catch(() => 'no box')}`)
  },

  /** A task whose place is the side panel: the chat is put away for it, and the card says how it comes back. */
  'A8 a task in the side panel': async ({ browser, base, expect }) => {
    const { page, errors } = await openTutorial(browser, base, 'layers')
    const tasks = await page.evaluate(() => window.__arch3d.tutorials.list().find((one) => one.id === 'layers').tasks.map((task) => task.point))
    const at = tasks.findIndex(pointsIntoSide)
    expect('the tutorial "Layers and 3D" has a task whose place is in the side panel', at > 0, JSON.stringify(tasks))
    // The tasks before it, each by "Do it for me", with the chat in front.
    expect('the card\'s button reads "Ask the agent"', await askReads(page, 'Ask the agent'))
    await askButton(page).click()
    await page.waitForFunction(() => window.__arch3d.useUI.getState().sidePanel === 'agent', null, { timeout: WAIT }).catch(() => {})
    for (let done = 0; done < at; done++) {
      await page.locator('[data-tutorial-card] [data-tutorial-button="doIt"]').click()
      if (!(await atTask(page, done + 2))) break
    }
    expect(`the card is at task ${at + 1}`, (await state(page)).number === at + 1, JSON.stringify(await state(page)))
    expect('that task\'s own tab is in front, not the chat', (await sideTab(page)) === 'design', await sideTab(page))
    const putAway = /^The chat was put away for this task: .+ brings it back\.$/
    expect('the card says how the chat comes back', putAway.test(await cardNote(page)), await cardNote(page))
    expect('the ring stands in the side panel, round the task\'s place', ringInSide(await ringAndSide(page)), JSON.stringify(await ringAndSide(page)))
    await page.screenshot({ path: path.join(OUT, 'a8-side-panel-dark-1280.png') })
    // The person brings the chat back by its key, as the card says: the chat is no place of the task.
    await page.keyboard.press('j')
    expect('the chat\'s key brings the chat back', await within(page.waitForFunction(() => window.__arch3d.useUI.getState().sidePanel === 'agent', null, { timeout: WAIT })), await sideTab(page))
    expect('no ring stands round the side panel while it shows the chat', await within(page.waitForFunction(() => document.querySelector('.tutorial-ring[data-shown]') === null, null, { timeout: WAIT })), JSON.stringify(await ringAndSide(page)))
    const designTab = page.getByRole('tab', { name: 'Design', exact: true })
    const tabName = (await designTab.innerText().catch(() => '')).trim()
    await within(page.waitForFunction(() => /press/.test(document.querySelector('[data-tutorial-card] [data-tutorial-note]')?.textContent ?? ''), null, { timeout: WAIT }))
    expect('the card names the tab that shows the task\'s place, by the name on its button', tabName !== '' && (await cardNote(page)) === `This task is in the ${tabName} tab: press “${tabName}”, above the chat.`, `${await cardNote(page)} / the tab reads “${tabName}”`)
    await page.screenshot({ path: path.join(OUT, 'a8-chat-back-dark-1280.png') })
    await designTab.click()
    expect('a press on that tab shows the task\'s place again, with the ring round it', (await within(page.waitForFunction(() => window.__arch3d.useUI.getState().sidePanel === 'design' && document.querySelector('.tutorial-ring[data-shown]') !== null, null, { timeout: WAIT }))) && ringInSide(await ringAndSide(page)), `${await sideTab(page)} ${JSON.stringify(await ringAndSide(page))}`)
    expect('and the card says again how the chat comes back', await within(page.waitForFunction((source) => new RegExp(source).test((document.querySelector('[data-tutorial-card] [data-tutorial-note]')?.textContent ?? '').replace(/\s+/g, ' ')), putAway.source, { timeout: WAIT })), await cardNote(page))
    expect('the tutorial is still at that task', (await state(page)).number === at + 1, JSON.stringify(await state(page)))
    expect('the page raised no error', errors.length === 0, errors.join(' | '))
    await page.context().close()
  },

  /** The chat was put away for THAT task: once it is over the chat is in front again, and it never comes unasked. */
  'A8b the chat comes back once that task is over': async ({ browser, base, expect }) => {
    const { page, errors } = await openTutorial(browser, base, 'layers')
    const putAway = /^The chat was put away for this task: .+ brings it back\.$/
    const press = async (button, next) => {
      await page.locator(`[data-tutorial-card] [data-tutorial-button="${button}"]`).click()
      return atTask(page, next)
    }
    const where = async () => `task ${(await state(page)).number}, the tab "${await sideTab(page)}", the card's line "${await cardNote(page)}", ${await page.locator('[data-agent-turn]').count()} turn(s)`
    // With the Design tab in front all along the chat is no part of it: no line on the card, and no chat afterwards.
    expect('with the Design tab in front, the task in the side panel has its ring in the panel and no line about the chat', (await press('doIt', 2)) && (await sideTab(page)) === 'design' && (await cardNote(page)) === '' && ringInSide(await ringAndSide(page)), `${await where()} ${JSON.stringify(await ringAndSide(page))}`)
    expect('and the task after it begins with the Design tab still in front: the chat never comes unasked', (await press('doIt', 3)) && (await sideTab(page)) === 'design', await where())
    // The person asks at task 3, and an answer stands in the chat: what they are reading from here on.
    expect('the card\'s button reads "Ask the agent"', await askReads(page, 'Ask the agent'))
    await askButton(page).click()
    await boxHolds(page, WHAT_NOW)
    await send(page, 'fake:tutorial')
    expect('"Back" to the task in the side panel, the chat in front: the chat is put away for it and the card says how it comes back', (await press('taskBack', 2)) && (await sideTab(page)) === 'design' && putAway.test(await cardNote(page)), await where())
    expect('"Back" from that task, the chat still away: the task before has the chat in front again', (await press('taskBack', 1)) && (await sideTab(page)) === 'agent', await where())
    expect('"Do it for me": the task in the side panel again, the chat put away again', (await press('doIt', 2)) && (await sideTab(page)) === 'design' && putAway.test(await cardNote(page)), await where())
    // The person brings the chat back by its key to read on, and presses "Do it for me" there.
    await page.keyboard.press('j')
    expect('the chat\'s key brings the chat back', await within(page.waitForFunction(() => window.__arch3d.useUI.getState().sidePanel === 'agent', null, { timeout: WAIT })), await where())
    expect('"Do it for me" at that task with the chat brought back: the next task is on the stage, and the chat is in front with its answer', (await press('doIt', 3)) && (await sideTab(page)) === 'agent' && (await page.locator('[data-agent-turn]').count()) === 1 && (await cardNote(page)) === '', await where())
    // The next task in the side panel, two tasks on: the chat is put away for it and comes back when it is over.
    // No two tasks in a row are in the side panel any more (task 6 is a row of the Layers menu): that the chat stays
    // away through two such tasks has no lesson left to be walked on.
    await press('doIt', 4)
    expect('task 5, in the side panel: the chat is put away', (await press('doIt', 5)) && (await sideTab(page)) === 'design' && putAway.test(await cardNote(page)), await where())
    expect('task 6, a row of a menu: the chat is in front again, with the answer the person was reading', (await press('doIt', 6)) && (await sideTab(page)) === 'agent' && (await page.locator('[data-agent-turn]').count()) === 1, await where())
    expect('task 7, at the top of the window: the chat stays in front', (await press('doIt', 7)) && (await sideTab(page)) === 'agent' && (await page.locator('[data-agent-turn]').count()) === 1, await where())
    expect('the page raised no error', errors.length === 0, errors.join(' | '))
    await page.context().close()
  },

  /** The light theme in a window of 1920 x 1080: the same button, the same chat. */
  'A9 light, 1920 x 1080': async ({ browser, base, expect }) => {
    const { page, errors, requests } = await openTutorial(browser, base, 'firstSteps', { theme: 'light', viewport: { width: 1920, height: 1080 } })
    expect('the card\'s button reads "Ask the agent"', await askReads(page, 'Ask the agent'))
    // By keys alone: the key of "Tutorials" takes the keyboard into the card, Tab walks its buttons, Enter presses.
    await page.keyboard.press('F1')
    for (let i = 0; i < 6 && !(await page.evaluate(() => document.activeElement?.getAttribute('data-tutorial-button') === 'ask')); i++) await page.keyboard.press('Tab')
    expect('F1 and Tab reach the button by keys alone', await page.evaluate(() => document.activeElement?.getAttribute('data-tutorial-button') === 'ask'), await page.evaluate(() => document.activeElement?.outerHTML.slice(0, 120)))
    await page.keyboard.press('Enter')
    expect('Enter on it brings the chat forward with the question in the box and the keyboard in it', (await boxHolds(page, WHAT_NOW)) && (await within(page.waitForFunction(() => document.activeElement?.matches('[data-agent-panel] [data-agent-message]') === true, null, { timeout: WAIT }))), await sideTab(page))
    expect('no turn was sent', turnsSent(requests) === 0)
    await page.screenshot({ path: path.join(OUT, 'a9-ask-light-1920.png') })
    expect('the page raised no error', errors.length === 0, errors.join(' | '))
    await page.context().close()
  },

  /** A server whose one agent is not on this computer: the button copies again, though the server takes a tutorial's turn. */
  'A10 an agent that cannot answer': async ({ browser, expect }) => {
    const workspace = path.join(OUT, 'ws-nobody')
    const config = path.join(OUT, 'agent-nobody.json')
    fs.rmSync(workspace, { recursive: true, force: true })
    fs.mkdirSync(workspace, { recursive: true })
    fs.writeFileSync(config, JSON.stringify({ default: STAND_IN.id, harnesses: [{ ...STAND_IN, program: path.join(OUT, 'no-such-agent'), args: ['{session}'], stdin: 'prompt', output: 'claude-stream-json' }] }, null, 2))
    const nobody = await startServer(workspace, config, 'server-nobody.log')
    try {
      const listed = await (await fetch(`${nobody.url}/api/agent/harnesses`)).json()
      expect('that server lists its one agent as not installed, and takes a tutorial\'s turn', listed.harnesses?.[0]?.installed === false && listed.tutorials === true, JSON.stringify(listed).slice(0, 300))
      const { page, errors, requests } = await openTutorial(browser, nobody.url, 'firstSteps')
      // The chat has looked (the card asks for it): the answer is no guess.
      await page.waitForFunction(() => document.querySelector('[data-tutorial-card] [data-tutorial-button="ask"]') !== null, null, { timeout: WAIT })
      await page.waitForResponse((response) => response.url().includes('/api/agent/harnesses'), { timeout: WAIT }).catch(() => {})
      expect('the card\'s button reads "Copy the question"', await askReads(page, 'Copy the question'), await askButton(page).innerText().catch(() => 'no button'))
      await askButton(page).click()
      expect('a press copies the question and says so', (await within(page.waitForFunction((want) => window.__arch3d.useUI.getState().toasts.some((toast) => toast.message === want), COPIED, { timeout: WAIT }))) && (await clipboard(page)).endsWith(`My question: ${WHAT_NOW}`), (await clipboard(page)).slice(-60))
      expect('nothing was sent and the tab in front is not the chat', turnsSent(requests) === 0 && (await sideTab(page)) !== 'agent', `${turnsSent(requests)} turns, ${await sideTab(page)}`)
      expect('the page raised no error', errors.length === 0, errors.join(' | '))
      await page.context().close()
    } finally {
      nobody.close()
    }
  },

  /** Inside the tutorial "Bottleneck" the view's own button hands its question to the tutorial's chat. */
  'A11 a control outside the chat': async ({ browser, base, expect }) => {
    const { page, errors, requests } = await openTutorial(browser, base, 'bottleneck')
    expect('the card\'s button reads "Ask the agent"', await askReads(page, 'Ask the agent'))
    const viewsButton = page.locator('.bn-card-ask[data-part="ask"]')
    // The view's card offers its button once a bottleneck is read: the tasks before that, each by "Do it for me".
    for (let done = 0; done < 3 && (await viewsButton.count()) === 0; done++) {
      await page.locator('[data-tutorial-card] [data-tutorial-button="doIt"]').click()
      if (!(await atTask(page, done + 2))) break
      await viewsButton.waitFor({ state: 'visible', timeout: 5000 }).catch(() => {})
    }
    const at = (await state(page)).number
    expect('the Bottleneck view\'s card has its own button for a question', (await viewsButton.count()) === 1, `at task ${at}`)
    await viewsButton.click()
    expect('a press brings the Agent tab forward as the tutorial\'s chat', (await within(page.waitForFunction(() => window.__arch3d.useUI.getState().sidePanel === 'agent' && document.querySelector('[data-agent-panel] [data-agent-tutorial]') !== null, null, { timeout: WAIT }))), await sideTab(page))
    const question = await box(page).inputValue().catch(() => '')
    expect('the view\'s question stands in the message box and nothing was sent', question.trim().length > 10 && turnsSent(requests) === 0, question)
    expect('the tutorial is at its task and the workspace folder is empty', (await state(page)).number === at && folder() === '(empty)', `${JSON.stringify(await state(page))} ${folder()}`)
    expect('the page raised no error', errors.length === 0, errors.join(' | '))
    await page.context().close()
  },

  /** "Back" with the chat in front: the drawing is put back in between, and the chat still says the task that came. */
  'A12 back, with the chat in front': async ({ browser, base, expect }) => {
    const { page, errors, requests } = await openTutorial(browser, base, 'firstSteps')
    expect('the card\'s button reads "Ask the agent"', await askReads(page, 'Ask the agent'))
    await askButton(page).click()
    await boxHolds(page, WHAT_NOW)
    await page.keyboard.press('Escape')
    await page.keyboard.press(await keyOf(page, 'firstSteps', 0))
    expect('the task done by its key: the card is at task 2 and the chat says so', (await atTask(page, 2)) && (await appSaysLast(page, /^Task 2 of 9: \S/)), (await appLines(page)).join(' | '))
    await page.locator('[data-tutorial-card] [data-tutorial-button="taskBack"]').click()
    expect('"Back" puts task 1 in hand again, with the chat still in front', (await atTask(page, 1)) && (await sideTab(page)) === 'agent', `${JSON.stringify(await state(page))} ${await sideTab(page)}`)
    expect('the chat\'s last line of the app\'s own reads "Task 1 of 9: …"', await appSaysLast(page, /^Task 1 of 9: \S/), (await appLines(page)).join(' | '))
    expect('after "Back" the first thing to ask reads "What do I do now?": the person did no task', (await asks(page))[0] === WHAT_NOW, (await asks(page)).join(' | '))
    expect('nothing was sent', turnsSent(requests) === 0, String(turnsSent(requests)))
    expect('the page raised no error', errors.length === 0, errors.join(' | '))
    await page.context().close()
  },

  /** The longest line of all: a task whose keys are read from the list of commands. Its mark is never broken in two. */
  'A13 the mark, with single-key shortcuts off': async ({ browser, base, expect }) => {
    const { page, errors } = await openTutorial(browser, base, 'story')
    for (let done = 1; done < 4; done++) {
      await page.locator('[data-tutorial-card] [data-tutorial-button="doIt"]').click()
      if (!(await atTask(page, done + 1))) break
    }
    expect('the tutorial "Story" is at task 4', (await state(page)).number === 4, JSON.stringify(await state(page)))
    const row = await firstRowFor(page, 'Use single-key shortcuts')
    await page.keyboard.press('Enter')
    expect('single-key shortcuts are switched off from the list of commands', row.id === 'help.singleKeys' && (await within(page.waitForFunction(() => window.__arch3d.tutorials.told().some((line) => /^(4\. |Keys of task 4: ).*from the list of commands/.test(line)), null, { timeout: WAIT }))), JSON.stringify(row))
    const linesNow = await told(page)
    const marked = linesNow.filter((line) => line.includes(TASK_IN_HAND))
    expect('one line holds the mark of the task in hand whole, and none is over 240 characters', marked.length === 1 && linesNow.every((line) => line.length <= 240), `${marked.length} line(s) hold it; the longest is ${Math.max(...linesNow.map((line) => line.length))} characters; about task 4: ${linesNow.filter((line, i) => /^4\. /.test(line) || /^4\. /.test(linesNow[i - 1] ?? '')).map((line) => JSON.stringify(line)).join(' , ')}`)
    expect('the line that holds the mark names its task: nobody has to guess which line it marks', /^(4\. |Keys of task 4: )/.test(marked[0] ?? ''), JSON.stringify(marked))
    await askButton(page).click()
    await boxHolds(page, WHAT_NOW)
    const answer = await send(page, 'fake:tutorial')
    expect('the stand-in, which finds the task in hand by the mark, finds it, and its answer names task 4', answer.includes(TASK_IN_HAND) && !answer.includes('names no task in hand') && /task 4/.test(answer), answer.replace(/\s+/g, ' ').slice(0, 300))
    expect('the page raised no error', errors.length === 0, errors.join(' | '))
    await page.context().close()
  },

  /** A whole tutorial by "Do it for me" with the chat in front, then the next one: the chat says its first task. */
  'A14 the next tutorial, with the chat in front': async ({ browser, base, expect }) => {
    const { page, errors, requests } = await openTutorial(browser, base, 'firstSteps')
    expect('the card\'s button reads "Ask the agent"', await askReads(page, 'Ask the agent'))
    await askButton(page).click()
    await boxHolds(page, WHAT_NOW)
    const { of } = await state(page)
    for (let done = 1; done < of; done++) {
      await page.locator('[data-tutorial-card] [data-tutorial-button="doIt"]').click()
      if (!(await atTask(page, done + 1))) break
    }
    await page.locator('[data-tutorial-card] [data-tutorial-button="doIt"]').click()
    expect('"First steps" has ended, with the chat in front', (await within(page.waitForFunction(() => window.__arch3d.tutorials.state().phase === 'ended', null, { timeout: WAIT }))) && (await sideTab(page)) === 'agent', `${JSON.stringify(await state(page))} ${await sideTab(page)}`)
    expect('the chat says that the tutorial is finished: that is its last line of the app\'s own', await appSaysLast(page, /^The tutorial “First steps” is finished\.$/), (await appLines(page)).at(-1) ?? 'no line')
    const saidAtEnd = (await appLines(page)).map((line) => line.replace(/^The app:\s*/, ''))
    expect(`the chat said each task that came: the line before it reads "Task ${of} of ${of}: …"`, new RegExp(`^Task ${of} of ${of}: \\S`).test(saidAtEnd.at(-2) ?? ''), saidAtEnd.slice(-2).join(' | '))
    expect('at the end the things to ask are a finished tutorial\'s: what was learned and what to try next', JSON.stringify(await asks(page)) === JSON.stringify(ASKS_FINISHED), (await asks(page)).join(' | '))
    const toldAtEnd = (await told(page)).join(' ')
    const onCardAtEnd = await page.locator('[data-tutorial-card] .tutorial-card__foot button').allInnerTexts()
    expect('what the agent is told names the buttons the card has now, and none of a task in hand', onCardAtEnd.length > 0 && onCardAtEnd.every((name) => toldAtEnd.includes(`“${name.trim()}”`)) && !toldAtEnd.includes('“Do it for me”') && !toldAtEnd.includes('“Leave”'), `${onCardAtEnd.join(' | ')} / ${toldAtEnd.slice(toldAtEnd.lastIndexOf('The tutorial is finished'))}`)
    const echoed = await send(page, 'fake:echo')
    expect('and the agent is told so: the stand-in echoes that last line', echoed.includes('The tutorial is finished: no task is in hand.') && !echoed.includes('“Leave” ends the tutorial'), echoed.replace(/\s+/g, ' ').slice(-300))
    await page.locator('[data-tutorial-card] [data-tutorial-button="next"]').click()
    expect('the next tutorial\'s first task is in hand', await within(page.waitForFunction(() => window.__arch3d.tutorials.state().tutorial !== 'firstSteps' && window.__arch3d.tutorials.state().phase === 'task' && window.__arch3d.tutorials.state().number === 1, null, { timeout: BOOT_TIMEOUT })), JSON.stringify(await state(page)))
    const next = await state(page)
    const head = await page.locator('[data-agent-panel] [data-agent-tutorial]').innerText().catch(() => '')
    expect('the chat is in front and its head names the next tutorial', (await sideTab(page)) === 'agent' && /^About the tutorial “.+”\./.test(head) && !head.includes('First steps'), `${await sideTab(page)} / ${head}`)
    expect(`the chat says the next tutorial's first task: "Task 1 of ${next.of}: …"`, await appSaysLast(page, new RegExp(`^Task 1 of ${next.of}: \\S`)), (await appLines(page)).at(-1) ?? 'no line')
    expect('nothing was sent in all of it but that one question', turnsSent(requests) === 1, String(turnsSent(requests)))
    expect('the page raised no error', errors.length === 0, errors.join(' | '))
    await page.context().close()
  },

  /**
   * "Do it for me" at a task the app sees done only a moment after the card's keys (a view that opens, a camera
   * that comes to rest): the card did it, so "I did it" is not offered; the same task by the person's own key: it is.
   */
  'A15 the card did the task, though the app saw it a moment later': async ({ browser, base, expect }) => {
    for (const [tutorial, number] of [['bottleneck', 1], ['firstSteps', 5], ['scenarios', 2]]) {
      const { page, errors, requests } = await openTutorial(browser, base, tutorial)
      const at = `"${tutorial}", task ${number}`
      const { of } = await state(page)
      const comes = (task) => new RegExp(`^Task ${task} of ${of}: \\S`)
      const doIt = async (next) => {
        await page.locator('[data-tutorial-card] [data-tutorial-button="doIt"]').click()
        return atTask(page, next)
      }
      await askReads(page, 'Ask the agent')
      await askButton(page).click()
      await boxHolds(page, WHAT_NOW)
      let done = 0
      while (done < number - 1 && (await doIt(done + 2))) done++
      expect(`${at}: the tasks before it were done by the card`, done === number - 1, JSON.stringify(await state(page)))
      expect(`${at}: after "Do it for me" the chat says the task that came, and the first thing to ask reads "What do I do now?": the card did it`, (await doIt(number + 1)) && (await appSaysLast(page, comes(number + 1))) && (await asks(page))[0] === WHAT_NOW, `${(await appLines(page)).at(-1)} / ${(await asks(page)).join(' | ')}`)
      await page.locator('[data-tutorial-card] [data-tutorial-button="taskBack"]').click()
      expect(`${at}: "Back" puts it in hand again, and the first thing to ask reads "What do I do now?"`, (await atTask(page, number)) && (await appSaysLast(page, comes(number))) && (await asks(page))[0] === WHAT_NOW, `${JSON.stringify(await state(page))} / ${(await asks(page)).join(' | ')}`)
      const pressed = await pressCommand(page, await commandOf(page, tutorial, number - 1))
      expect(`${at}: done by the person's own hand (${pressed}), the first thing to ask reads "I did it. What next?"`, (await atTask(page, number + 1)) && (await appSaysLast(page, comes(number + 1))) && (await asks(page))[0] === DID_IT, `${(await appLines(page)).at(-1)} / ${(await asks(page)).join(' | ')}`)
      expect(`${at}: nothing was sent and the page raised no error`, turnsSent(requests) === 0 && errors.length === 0, `${turnsSent(requests)} turns ${errors.join(' | ')}`)
      await page.context().close()
    }
  },

  /** Enter HELD on the card's button, and on the command's row: what the keyboard repeats lands in the message box, and nothing is sent. */
  'A16 Enter held': async ({ browser, base, expect }) => {
    const { page, errors, requests } = await openTutorial(browser, base, 'firstSteps')
    expect('the card\'s button reads "Ask the agent"', await askReads(page, 'Ask the agent'))
    // The key of "Tutorials" takes the keyboard into the card; one Tab is the button.
    await page.keyboard.press('F1')
    await page.keyboard.press('Tab')
    expect('F1, then Tab: the keyboard is on "Ask the agent", and the button says what Enter will do', (await page.evaluate(() => document.activeElement?.getAttribute('data-tutorial-button'))) === 'ask' && (await tipReads(page, ASK_DOES)), `${await page.evaluate(() => document.activeElement?.getAttribute('data-tutorial-button'))} / ${(await tips(page)).join(' | ') || 'no tooltip'}`)
    await holdEnter(page)
    expect('Enter held on the button for a second: the question stands in the box with the keyboard in it, and nothing was sent', (await boxHolds(page, WHAT_NOW)) && (await keyboardInBox(page)) && turnsSent(requests) === 0 && (await page.locator('[data-agent-turn]').count()) === 0, `${await box(page).inputValue().catch(() => 'no box')} / ${turnsSent(requests)} turn(s)`)
    await page.screenshot({ path: path.join(OUT, 'a16-enter-held-dark-1280.png') })
    await page.keyboard.press('Enter')
    expect('the next Enter a person presses in the box sends it: one turn', (await within(page.waitForFunction(() => [...document.querySelectorAll('[data-agent-turn]')].at(-1)?.getAttribute('data-agent-turn') === 'done', null, { timeout: 120_000 }))) && turnsSent(requests) === 1, `${turnsSent(requests)} turn(s)`)
    await page.keyboard.press('Escape')
    const row = await firstRowFor(page, 'stuck')
    await holdEnter(page)
    expect('Enter held on the command\'s row in the list of commands ("stuck"): the question stands in the box, and nothing more was sent', row.id === 'help.askAboutTutorial' && (await boxHolds(page, WHAT_NOW)) && (await keyboardInBox(page)) && turnsSent(requests) === 1, `${JSON.stringify(row)} / ${await box(page).inputValue().catch(() => 'no box')} / ${turnsSent(requests)} turn(s)`)
    expect('the page raised no error', errors.length === 0, errors.join(' | '))
    await page.context().close()
  },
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
  const files = await startPlainFiles()
  const release = await takeSlot('browser', NAME)
  let browser
  try {
    const base = server.url
    const notTheStandIn = await standInAnswers(base)
    if (notTheStandIn !== null) {
      say(`Stopped before anything was sent to an agent: on ${base} ${notTheStandIn}.`)
      return 2
    }
    say(`The walk's server: ${base}; the same build as plain files: ${files.url}. The agent that answers is the stand-in: no model is asked. Drawn with ${CHROMIUM_ARGS[0]}.`)
    browser = await chromium.launch({ headless: true, args: CHROMIUM_ARGS })
    let main = null
    const only = option('--only')?.split(',')
    for (const [step, carryOut] of Object.entries(STEPS).filter(([name]) => !only || only.some((begins) => name.startsWith(begins)))) {
      const expect = expectAt(step)
      try {
        // The steps A2 to A7 are one person's sitting on one page of "First steps".
        if (step === 'A2 ask') main = await openTutorial(browser, base, 'firstSteps')
        await carryOut({ ...(main ?? {}), browser, base, plain: files.url, expect })
      } catch (error) {
        expect('the step could be walked to its end', false, error.message)
      }
    }
    if (!only || main) expectAt('the end')('the page of "First steps" raised no error in the whole walk', (main?.errors ?? ['no page']).length === 0, (main?.errors ?? []).join(' | '))
    expectAt('the end')('the workspace folder is still empty', folder() === '(empty)', folder())
  } finally {
    await browser?.close()
    release()
    files.close()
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
