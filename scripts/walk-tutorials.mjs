#!/usr/bin/env node
// The walk of the tutorials: every task of every tutorial, carried out by real keys in the running app, and the
// proof that a tutorial costs nobody their work. A later change of the app cannot break a tutorial unseen.
//
//   node scripts/walk-tutorials.mjs                     both themes, pictures and tutorials.json → tmp/walk-tutorials/
//   node scripts/walk-tutorials.mjs --theme light       one theme
//   node scripts/walk-tutorials.mjs --only firstSteps   one tutorial of the list (its tasks and its end)
//   node scripts/walk-tutorials.mjs --only safe-own-tab,the-old-card   steps by their names (the table of ./lib/tutorials-steps.mjs)
//   node scripts/walk-tutorials.mjs --out tmp/w2        another folder
//   node scripts/walk-tutorials.mjs --fault '<lesson>:<text>=><other text>'   the fault trial (below)
//   node scripts/walk-tutorials.mjs --without <lesson>                        its second form (below)
//
// Exits 1 unless every expectation passed. `e2e/tutorials-walk.spec.ts` runs the same `walkTutorials` under
// `npm run e2e`, one test a theme.
//
// FIVE FILES BESIDE THIS ONE, under ./lib. This one keeps the rows of a pass, the list and the loop over the
// lessons. What the walk reads of a page and the states it waits for: tutorials-page.mjs. The keyboard's ways
// about a page: tutorials-keys.mjs. One task by its keys, and the one way a tutorial is brought to a task:
// tutorials-task.mjs. The steps beside the lessons, each a function in a table by its name: tutorials-steps.mjs,
// and the ones that hold that a tutorial costs nobody their work: tutorials-safe.mjs.
//
// THE TABLE IS THE PAGE'S. A tutorial is a table of tasks. This script holds no sentence, no key and no id of
// any lesson: it asks the running app (`await window.__arch3d.tutorials.ready()`, then `list()` and `doors()`),
// which answers the same table the person is led by. So a lesson that joins the list later is walked with no
// line here.
//
// WHAT IT DOES AT A TASK is what a person with a keyboard does. It reads the card (the sentence, the count, the
// key caps) and holds it to the table; it holds that the task is NOT done yet; then it carries out the task's
// `keys`: for `run` the key the page gives for that command at that moment, pressed as physical keys of a US
// keyboard (where the command has no key there: the palette's key, the command's title typed, Enter); for
// `select` the key of "Select the next shape" until the page says the selection is those shapes (for more than
// one, the key of "Add to the selection" first), as many presses as the drawing has shapes at the most; for
// `type` the text typed; for `press` the key. It never runs a command by its id and never writes a store. Then
// it waits, with a limit, for the engine to say that the next task is in hand: a state, never a time.
//
// WHERE A TASK POINTS is held against the page too: the ring's box against the box of the ONE control, place,
// part of the window or shape the task names. The names of places with their selectors are the page's own table
// (`places()` on the handle); finding the box and comparing it with the ring is done here.
//
// EVERY LINE OF ITS OUTPUT IS NAMED `<theme> <tutorial>/<task>: …` or by a step of STEPS, so the day a task can
// no longer be done it fails by name ("<tutorial>/<task>: its keys no longer do it"). It never throws in the
// middle: a tutorial or a step that cannot go on is one failed expectation, and the next one is walked. The last
// line is the count of tutorials and of tasks walked, beside the count the page's list gives.
//
// THE FAULT TRIAL (`--fault`) shows that the green means something. No file of the tree is changed: the page
// gets a copy of ONE lesson's module in which one text is replaced. It works on a dev server that sends each
// module by itself (5175), not on a built app: the script says so and exits 2 where the copy was never asked
// for, or where the text is not in the module as the server sends it (quotes are double there).
//   --fault '<lesson>:keys: [{ run: "<a command>" }]=>keys: [{ run: "<another>" }]'      (the first "=>" divides)
//   --without <lesson>      the other trial: that lesson's file never reaches the page ("no door is out for want
//                           of its file" fails by that name)
import { chromium } from '@playwright/test'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { variableDefault, variableValue } from '../src/api/variables.mjs'
import { BOOT_TIMEOUT, CHROMIUM_ARGS, keepFlagsOff, ROOT, startApp } from './lib/harness.mjs'
import { takeSlot } from './lib/slots.mjs'
import { keysFor, toEndButton } from './lib/tutorials-keys.mjs'
import { appIsUp, cardText, COMMANDS, drawingOf, flat, KEPT, LIMITS, look, plural, readTables, rests, say, saysTheSame, seedIn, taskInHand, TUTORIALS_VIEWPORT } from './lib/tutorials-page.mjs'
import { closeThisTab, STEPS, walkSteps } from './lib/tutorials-steps.mjs'
import { doTask, openAt, toItsEnd } from './lib/tutorials-task.mjs'

export const TUTORIALS_THEMES = ['dark', 'light']

/** The tutorial a newcomer is offered first: it must be in the list, and the steps beside the lessons run on it. */
const FIRST = 'firstSteps'

/**
 * The app a walk of the tutorials is done on, with no live reload: the wave's one app server while a wave shares
 * the machine, else a dev server of the walk's own on a free port. Returns { url, close }.
 */
export function startTutorialsApp() {
  variableDefault(process.env, 'AGENT', 'walk-tutorials')
  return startApp()
}

/* ------------------------------------------------------------ what one pass is made of */

/** The rows and the lines of a pass: every expectation is a row of a name (`<tutorial>/<task>`, a step, the list). */
function rowsOf(theme, log) {
  const rows = []
  const lines = []
  const print = (name, text) => {
    const line = `${theme} ${name}: ${text}`
    lines.push(line)
    log(line)
  }

  /** The expectations of one name: each is a row; `done` prints its line. `quiet`: they are held, and said nowhere. */
  const named = (name, quiet = false) => {
    const own = []
    const expect = (expectation, seen, ok, expected = null) => {
      const row = { theme, name, expectation, result: ok === true ? 'pass' : 'fail', expected: expected === null ? expectation : say(expected), seen: say(seen) }
      own.push(row)
      if (!quiet) rows.push(row)
      return row.result === 'pass'
    }
    const note = (text) => {
      if (!quiet) print(name, text)
    }
    let printed = false
    let skipped = false
    /** Not walked, for a reason that failed by its own name elsewhere: one line, and no failure here. */
    const skip = (why) => {
      skipped = true
      note(`not walked: ${why}`)
    }
    const done = (summary, failed = 'failed') => {
      printed = true
      if (quiet) return
      const pass = own.filter((row) => row.result === 'pass').length
      // What was not walked is not summed up as if it had been: its one line said why. And a step that held
      // nothing (no tutorial to walk it on) says nothing: "0 of 0" would read as green.
      if ((skipped && pass === own.length) || own.length === 0) return
      print(name, `${pass < own.length ? failed : summary} (${pass} of ${own.length})`)
      for (const row of own) if (row.result === 'fail') print(name, `FAILED ${row.expectation}; expected: ${row.expected}; seen: ${row.seen}`)
    }
    return { expect, note, skip, done, rows: own, isPrinted: () => printed }
  }
  return { rows, lines, print, named }
}

/**
 * The fault trial's copy, laid in a private browser: one lesson's module with one text replaced (`fault`), or one
 * lesson's file kept from the page (`without`). `laid` counts how often the module was asked for and the copy sent.
 */
async function layFault(context, { fault, without }, laid) {
  if (fault) {
    await context.route(`**/src/tutorials/lessons/${fault.lesson}.ts*`, async (route) => {
      laid.asked++
      try {
        const answer = await route.fetch()
        const text = await answer.text()
        if (!text.includes(fault.find)) {
          laid.missing = true
          await route.fulfill({ response: answer, body: text })
          return
        }
        laid.done++
        await route.fulfill({ response: answer, body: text.replace(fault.find, fault.put) })
      } catch {
        await route.continue().catch(() => {})
      }
    })
  }
  if (without) await context.route(`**/src/tutorials/lessons/${without}.ts*`, (route) => route.fulfill({ status: 404, contentType: 'text/plain', body: 'kept from the page by the walk' }))
}

/**
 * The private browsers of a pass and the pages opened in them: what each page said in error, what the server
 * refused it, the pictures taken, and the fault trial's copy (`trial`: `{ fault, without }`) laid in every browser.
 */
function pagesOf(browser, { where, theme, shots, trial }) {
  const pictures = []
  const laid = { asked: 0, done: 0, missing: false }
  if (shots) fs.mkdirSync(shots, { recursive: true })
  const contexts = new Set()
  const errors = new Map()
  /** The addresses the server refused a page of this pass, and those of them that are the file of a door that is out for want of it. */
  const refused = new Set()
  const lostFiles = new Set()
  /** A private browser: 1280 x 720 unless said, the theme chosen, and whatever else it is to hold before the app runs. */
  const newContext = async ({ viewport = TUTORIALS_VIEWPORT, holding = {}, lessMotion = false } = {}) => {
    const context = await browser.newContext({ viewport, deviceScaleFactor: 1, acceptDownloads: true, reducedMotion: lessMotion ? 'reduce' : 'no-preference' })
    await keepFlagsOff(context)
    await context.addInitScript(seedIn, { [KEPT.theme]: theme, ...holding })
    await layFault(context, trial, laid)
    context.on('page', (page) => watch(page))
    contexts.add(context)
    return context
  }
  const watch = (page) => {
    if (errors.has(page)) return
    const list = []
    errors.set(page, list)
    page.on('pageerror', (error) => list.push(`pageerror: ${flat(String(error?.message ?? error).split('\n')[0])}`))
    page.on('console', (message) => {
      if (message.type() !== 'error') return
      const from = String(message.location()?.url ?? '').split('?')[0]
      // The file a door is out for was said once, by the list's own name: its failed load is not said again at
      // every page (one cause, one line). Anything else that fails to load is an error of the page as always.
      if (from !== '' && lostFiles.has(from) && /Failed to load resource/.test(message.text())) return
      list.push(`console.error: ${flat(message.text().split('\n')[0])}`)
    })
    // What the server refused this page, by its address: read where the list is out for want of a file.
    page.on('response', (response) => {
      if (response.status() >= 400) refused.add(response.url().split('?')[0])
    })
  }
  const closeAll = async () => {
    for (const context of contexts) await context.close().catch(() => {})
    contexts.clear()
  }
  const errorsOf = (...pages) => pages.flatMap((page) => (page ? (errors.get(page) ?? []) : []))
  const noErrors = (expect, ...pages) => {
    const seen = errorsOf(...pages)
    expect('no error in the page', seen.length === 0 ? 'none' : `${seen.length}: ${seen.slice(0, 3).join(' | ')}`, seen.length === 0, 'no uncaught error and no console.error')
  }

  /** Opens a page of a browser at an address of the app and waits until the app is on it. Null where it never came up. */
  const open = async (context, address) => {
    const page = await context.newPage()
    watch(page)
    try {
      await page.goto(`${where}${address}`, { timeout: BOOT_TIMEOUT })
    } catch {
      return null
    }
    return (await appIsUp(page)) ? page : null
  }
  const picture = async (page, label) => {
    if (!shots || !page || page.isClosed()) return null
    const file = path.join(shots, `${label.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}.png`)
    try {
      // One a tutorial, at the window's own size (1280 x 720, one pixel a point): small enough to open.
      await page.screenshot({ path: file, timeout: 20_000, scale: 'css' })
      pictures.push(file)
      return file
    } catch {
      return null
    }
  }

  /** One step with a limit: what it throws is one failed expectation of its name, and the walk goes on. */
  const guarded = async ({ expect, skip }, run) => {
    let timer
    const limit = new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error(`it was not over after ${LIMITS.step / 60_000} minutes`)), LIMITS.step)
    })
    try {
      await Promise.race([run(), limit])
    } catch (error) {
      if (error?.known) skip(error.known)
      else expect('it runs to its end', flat(String(error?.message ?? error).split('\n')[0]), false, 'no exception')
    } finally {
      clearTimeout(timer)
      await closeAll()
    }
  }
  return { pictures, laid, refused, lostFiles, newContext, closeAll, errorsOf, noErrors, open, picture, guarded }
}

/* ---------------------------------------------------------------- the list (W1, W7) */

/**
 * Reads the page's own tables into the walk (`table`, `doors`, `places`, `regions`, and `answered`: whether the
 * page answered at all) and says what the list holds. Where it did not answer, that is said once, and nothing is
 * said of a list that was never read.
 */
async function readList(walk) {
  const { named, print, newContext, open, closeAll, where, refused, lostFiles, listed } = walk
  const list = named('the list')
  let read = null
  try {
    const page = await open(await newContext(), '/?sample=tiny')
    if (page) read = await readTables(page)
    list.expect('the app answers its table of tutorials', read ? `${plural(read.list.length, 'tutorial')} of ${plural(read.doors.length, 'row')}` : `no app came up at ${where || 'no address'}, or it has no handle for the tutorials`, read !== null && read.list.length > 0, 'window.__arch3d.tutorials, with list() and doors()')
  } catch (error) {
    list.expect('the app answers its table of tutorials', flat(String(error?.message ?? error).split('\n')[0]), false)
  } finally {
    await closeAll()
  }
  const answered = read !== null
  const table = read?.list ?? []
  const doors = read?.doors ?? []
  Object.assign(walk, { answered, table, doors, places: read?.places ?? {}, regions: read?.regions ?? {} })
  // What the list holds: every row that is offered (a row whose lesson did not load counts, and is not walked).
  listed.tutorials = Math.max(table.length, doors.filter((door) => door.listed).length)
  listed.tasks = table.reduce((sum, tutorial) => sum + tutorial.tasks.length, 0)
  // Out for want of its file: the row says so, or the row is offered and its lesson's file did not load.
  const noFile = doors.filter((door) => door.why === 'no file' || (door.listed && !table.some((tutorial) => tutorial.id === door.id))).map((door) => (door.why === 'no file' ? door.id : `${door.id} (its row is offered and its lesson did not load)`))
  const pass = (text, seen, ok) => {
    const result = list.expect(text, seen, ok)
    print(text, result ? 'yes' : `FAILED; seen: ${say(seen)}`)
  }
  if (list.rows.some((row) => row.result !== 'pass')) print('the list', `FAILED ${list.rows[0].expectation}; seen: ${list.rows[0].seen}${answered ? '' : '. Nothing was read, so nothing is said of what is listed'}`)
  if (answered) {
    pass(`${FIRST} is listed`, table.map((tutorial) => tutorial.id), table.some((tutorial) => tutorial.id === FIRST))
    pass('no door is out for want of its file', noFile.length === 0 ? 'none' : noFile, noFile.length === 0)
    // That failure is the one line of its cause: the load of that file, refused in every page from here on, is
    // left out of "no error in the page" (only the addresses the list's own page was refused, and only then).
    if (noFile.length > 0) {
      for (const address of refused) lostFiles.add(address)
      if (lostFiles.size > 0) print('the list', `the file that did not load (${[...lostFiles].map((address) => address.replace(/^https?:\/\/[^/]+/, '')).join(', ')}) is said by that one line: its failed load is left out of "no error in the page" from here on`)
    }
    for (const door of doors) if (door.why === 'view') print(door.id, 'not offered in this build')
    if (read.places === null) print('the list', 'the handle answers no places(): a task that points at a place fails by its own name')
    if (read.regions === null) print('the list', 'the handle answers no regions(): a task that points at a part of the window fails by its own name')
  }
}

/* ------------------------------------------------------------- every tutorial (W5) */

/** A held key of a chord as a card prints it: the word it has elsewhere, or the sign it has on a Mac. */
const HELD = { Mod: ['ctrl', '⌘'], Ctrl: ['ctrl', '⌃'], Alt: ['alt', '⌥'], Shift: ['shift', '⇧'] }

/**
 * Whether a card's caps are a chord as the registry has it ('Alt+Mod+/'). The registry names the held keys in its
 * own order and by its own words; a card prints them in the platform's order and by the platform's names
 * ("Ctrl", "Alt", "/" elsewhere; "⌥", "⌘", "/" on a Mac): the last key must be the same, and the held keys the
 * same ones, in whatever order.
 */
function capsAre(caps, chord) {
  const parts = chord.split('+')
  const key = parts.pop() ?? ''
  const held = caps.slice(0, -1).map((cap) => cap.toLowerCase())
  if (caps.length !== parts.length + 1 || caps.at(-1)?.toLowerCase() !== key.toLowerCase()) return false
  return parts.every((part) => (HELD[part] ?? [part.toLowerCase()]).some((name) => held.includes(name))) && new Set(held).size === held.length
}

/**
 * `<tutorial>/end`, on the page of a tutorial that was carried out to its end: what its card says and offers,
 * and, unless the step `close` is walked here, its button into the next tutorial (`chains`: and on to that one's end).
 */
async function walkEnd(walk, tutorial, page, end, { reported, closes, chains }) {
  const { noErrors, asked, table, endsByKeys, walkedOn } = walk
  await rests(page)
  const seen = await look(page)
  // The drawing at this end, by keys: "Do it for me" at every task must come to the same.
  if (seen?.state?.ended === true) endsByKeys.set(tutorial.id, drawingOf(seen))
  const card = seen?.card ?? null
  if (tutorial.end !== null) end.expect("the card says the table's end", card?.end ? cardText(card.end) : 'nothing', saysTheSame(card?.end ?? null, tutorial.end), tutorial.end)
  const next = table.find((other) => other.id !== tutorial.id) ?? null
  const offered = card?.buttons.find((button) => button.name === 'next') ?? null
  end.expect(
    next ? 'the card offers the next tutorial of the list that is not finished' : 'the card offers no next tutorial: the list has no other',
    offered ? offered.text : 'no such button',
    next ? offered !== null && offered.text === `Next: ${next.title}` : offered === null,
    next ? `Next: ${next.title}` : 'no such button',
  )
  end.expect('the card offers the list, and a way out of the tab', card?.buttons.map((button) => button.text) ?? 'no card', !!card && card.buttons.some((button) => button.name === 'all') && card.buttons.some((button) => button.name === 'close' || button.name === 'back'), 'All tutorials, and Close this tab or Back to where I was')
  // The hands are on the drawing at an end: the card names the key that brings the keyboard to its buttons.
  const [listKey = null] = await keysFor(page, COMMANDS.list)
  const named = listKey !== null && (card?.keys ?? []).some((piece) => 'caps' in piece && capsAre(piece.caps, listKey))
  end.expect('the card names the key that brings the keyboard to its buttons', card?.keys ? cardText(card.keys) : 'no such line', named, listKey ?? 'the page gives no key for the list')
  noErrors(end.expect, page)
  if (closes && asked('close')) {
    end.done('the card says the end and what comes next')
    await closeThisTab(walk, page)
    return
  }
  if (next && offered) {
    const there = await toEndButton(page, 'next')
    if (there) await page.keyboard.press('Enter')
    const started = there && (await taskInHand(page, next.id, next.tasks[0].id, LIMITS.opens))
    const now = await look(page)
    end.expect('its button starts that one in this page', there ? { tutorial: now?.state?.tutorial, task: now?.state?.task, address: now?.address } : 'the keyboard did not reach the button', started === true && now?.address === `?tutorial=${next.id}`, `${next.id}, at its first task, in this page`)
    // At ONE end the walk goes on: that tutorial is finished here too, and its card must offer the first of
    // the list that is NEITHER. An engine that forgot what is finished would offer the one before again.
    if (chains && started === true) {
      const third = table.find((other) => other.id !== tutorial.id && other.id !== next.id) ?? null
      const went = await toItsEnd(walk, page, next)
      const then = await look(page)
      const again = then?.card?.buttons.find((button) => button.name === 'next') ?? null
      const text = third ? `with ${next.id} finished in this browser too, its card offers the first of the list that is neither` : `with ${next.id} finished in this browser too, its card offers no next tutorial: the list has no other`
      const expected = third ? `Next: ${third.title}` : 'no such button'
      if (went.finished) end.expect(text, again ? again.text : 'no such button', third ? again !== null && again.text === `Next: ${third.title}` : again === null, expected)
      // A task of that tutorial could not be done in this page. Its own walk comes later in this pass: where
      // the task fails there too it fails by ITS name and this end was only not walked; where it does not,
      // the failure is this end's. Judged once the lessons are walked (`walkedOn`).
      else walkedOn.push({ name: `${tutorial.id}/end`, quiet: !reported, text, expected, next, at: went.at, seen: went.why })
    }
  }
  end.done('the card says the end and what comes next')
}

/**
 * Walks one tutorial in a page of its own: every task by its keys, then its end. `reported`: its lines are said
 * and its tasks counted; `closes`: the step `close` is walked at its end; `chains`: its end is walked on into the
 * tutorial its card offers next.
 */
async function walkTutorial(walk, tutorial, { reported, closes, chains = false }) {
  const { named, guarded, newContext, picture, broken, brokenAt, walked } = walk
  const context = await newContext()
  let current = named(`${tutorial.id}/${tutorial.tasks[0].id}`, !reported)
  await guarded({ expect: (...args) => current.expect(...args), skip: (why) => current.skip(why) }, async () => {
    /** Why its page did not come to its first task, in the page's own words. */
    let unopened = null
    const page = await openAt(walk, current, context, tutorial).catch((error) => {
      unopened = error.message
      return null
    })
    /** Why the rest of the tutorial is not walked: a task that cannot be done fails by ITS name, the ones after it do not. */
    let stuck = null
    for (let index = 0; index < tutorial.tasks.length; index++) {
      const task = tutorial.tasks[index]
      const name = index === 0 ? current : named(`${tutorial.id}/${task.id}`, !reported)
      current = name
      if (stuck !== null) {
        name.skip(stuck)
        name.done('')
        continue
      }
      const inHand = page !== null && (await taskInHand(page, tutorial.id, task.id, index === 0 ? LIMITS.opens : LIMITS.small))
      if (!inHand) {
        const seen = page ? await look(page) : null
        name.expect(index === 0 ? 'the tutorial opens at its first task' : 'is in hand once the task before it is done', page ? (seen?.state ?? 'the page answers no state') : unopened, false, `task ${task.id} in hand`)
        name.done('', index === 0 ? 'the tutorial did not open' : 'failed')
        stuck = `${tutorial.id}/${task.id} is not in hand`
        broken.set(tutorial.id, stuck)
        brokenAt.set(tutorial.id, index)
        continue
      }
      if (index === 0) {
        const seen = await look(page)
        name.expect('the tutorial opens on a practice drawing, in its own interface', { address: seen?.address, interface: seen?.ui.app, drawing: seen?.doc.name }, seen?.address === `?tutorial=${tutorial.id}` && seen.ui.app === tutorial.app && /^Practice/.test(seen.doc.name), `?tutorial=${tutorial.id}, ${tutorial.app}, a drawing named "Practice: …"`)
      }
      // The picture of a tutorial: its last task as the person meets it, the card on the stage and the ring round what it names.
      const last = index === tutorial.tasks.length - 1 && reported
      const did = await doTask(walk, page, tutorial, index, name, true, last ? () => picture(page, `${tutorial.id}-${task.id}`) : null)
      if (did && reported) walked.tasks++
      if (!did) {
        stuck = `${tutorial.id}/${task.id} could not be done`
        broken.set(tutorial.id, stuck)
        brokenAt.set(tutorial.id, index)
      }
      name.done('done by its keys', did ? 'failed' : 'its keys no longer do it')
    }
    if (stuck === null && reported) walked.tutorials++
    const end = named(`${tutorial.id}/end`, !reported)
    current = end
    if (stuck === null) await walkEnd(walk, tutorial, page, end, { reported, closes, chains })
    else {
      end.skip(stuck)
      end.done('')
    }
  })
  if (!current.isPrinted()) current.done('', 'failed')
}

/** Walks every tutorial that is asked for, each in a page of its own, then judges the end that was walked on. */
async function walkLessons(walk) {
  const { named, asked, wanted, table, first, lessons, broken, brokenAt, walkedOn } = walk
  const closesAt = lessons.length > 0 ? lessons[lessons.length - 1] : asked('close') && wanted ? first : null
  // The end that is walked on into a second tutorial: the first of the list, else the second (from any other the
  // next is the first of the list whatever is finished, and nothing would be told).
  const chainsAt = lessons.find((tutorial) => tutorial !== closesAt && (tutorial === table[0] || tutorial === table[1])) ?? null
  for (const tutorial of lessons) await walkTutorial(walk, tutorial, { reported: true, closes: tutorial === closesAt, chains: tutorial === chainsAt })
  if (lessons.length === 0 && closesAt) await walkTutorial(walk, closesAt, { reported: false, closes: true })
  // The end that was walked on into a second tutorial and stopped at a task of it, judged now that every lesson
  // has had its own walk: one fault is one name.
  for (const one of walkedOn) {
    const late = named(one.name, one.quiet)
    if (brokenAt.has(one.next.id) && brokenAt.get(one.next.id) <= one.at) late.skip(`${one.text}: ${broken.get(one.next.id)} (it failed by its own name)`)
    else late.expect(one.text, one.seen, false, one.expected)
    late.done('')
  }
}

/**
 * The table once more, at the end of the pass. A lesson that is saved anew while it is walked (a tree someone
 * else is working in: the server sends the next page the new file) makes every line about it doubtful. Said by a
 * name of its own, so that nobody hunts a task that was only overtaken: the pass is walked again.
 */
async function tableOnceMore(walk) {
  const { named, print, newContext, open, closeAll, table } = walk
  let now = null
  try {
    const page = await open(await newContext(), '/?sample=tiny')
    if (page) now = (await readTables(page)).list
  } catch {
    now = null
  } finally {
    await closeAll()
  }
  const ids = [...new Set([...table, ...(now ?? [])].map((tutorial) => tutorial.id))]
  const changed = now === null ? ['the table could not be read again'] : ids.filter((id) => JSON.stringify(table.find((tutorial) => tutorial.id === id) ?? null) !== JSON.stringify(now.find((tutorial) => tutorial.id === id) ?? null))
  const text = 'the table of tutorials is at the end of the pass what it was at its start'
  const same = named('the list').expect(text, changed.length === 0 ? 'the same' : `changed while it was walked: ${changed.join(', ')}`, changed.length === 0)
  print(text, same ? 'yes' : `FAILED; changed while it was walked: ${changed.join(', ')}: what this pass says of ${changed.length === 1 ? 'it' : 'them'} and of the steps that use ${FIRST} cannot be trusted; walk it again`)
}

/* -------------------------------------------------------------------- the walk */

/**
 * Walks the tutorials in `browser`, in one theme. `base`: the address of the app ('http://127.0.0.1:5175').
 * `shots`: the folder for this theme's pictures (null: none are kept). `log`: where each line goes. `only`: the
 * ids of tutorials of the list and the names of steps to walk (null: everything). `fault`: `{ lesson, find, put }`
 * for the fault trial; `without`: the id of a lesson whose file is kept from the page (a dev server only).
 *
 * Returns { theme, rows, lines, counts, walked, listed, pictures, unknown, faultLaid, ok }.
 */
export async function walkTutorials(browser, { base, theme = 'dark', shots = null, log = () => {}, only = null, fault = null, without = null } = {}) {
  const where = String(base ?? '').replace(/\/+$/, '')
  const walk = {
    where,
    ...rowsOf(theme, log),
    ...pagesOf(browser, { where, theme, shots, trial: { fault, without } }),
    walked: { tutorials: 0, tasks: 0 },
    listed: { tutorials: 0, tasks: 0 },
    /** The tutorials of which a task could not be done in this pass (each failed by its own name where it was walked), and at which of its tasks (0 is the first). */
    broken: new Map(),
    brokenAt: new Map(),
    /** The ends that were walked on into a second tutorial and stopped at a task of it: judged after the lessons. */
    walkedOn: [],
    /** The drawing at the end of a tutorial carried out by its keys, kept for the step that comes to that end another way. */
    endsByKeys: new Map(),
  }
  await readList(walk)
  const { rows, print, table, answered } = walk

  const wanted = only && only.length > 0 ? only.map((word) => word.trim()).filter(Boolean) : null
  // A word that names no step is judged against the list only where the list was read.
  const unknown = wanted && answered ? wanted.filter((word) => !STEPS.includes(word) && !table.some((tutorial) => tutorial.id === word)) : []
  for (const word of unknown) print(word, `FAILED no tutorial of the list and no step has this name; the list has ${table.map((tutorial) => tutorial.id).join(', ') || 'nothing'}; the steps are ${STEPS.join(', ')}`)
  // Where the table was never read (no app at the address) that was said once, by the list's own name: no
  // tutorial and no step is walked, so that one cause is one line.
  walk.wanted = wanted
  walk.asked = (name) => answered && (!wanted || wanted.includes(name))
  walk.first = table.find((tutorial) => tutorial.id === FIRST) ?? table[0] ?? null
  walk.lessons = table.filter((tutorial) => walk.asked(tutorial.id))

  await walkLessons(walk)
  await walkSteps(walk)
  // A table that was never read was said so at the start.
  if (answered) await tableOnceMore(walk)
  await walk.closeAll()

  const counts = { pass: 0, fail: 0 }
  for (const row of rows) counts[row.result]++
  const ok = rows.length > 0 && counts.fail === 0 && unknown.length === 0
  return { theme, rows, lines: walk.lines, counts, walked: walk.walked, listed: walk.listed, pictures: walk.pictures, unknown, faultLaid: walk.laid, ok }
}

/** The last line of a pass: the count of tutorials and of tasks walked, beside the list's. */
export function sayCounts(result) {
  const { pass, fail } = result.counts
  return `${result.theme}: walked ${plural(result.walked.tutorials, 'tutorial')} and ${plural(result.walked.tasks, 'task')} (the list has ${plural(result.listed.tutorials, 'tutorial')} and ${plural(result.listed.tasks, 'task')}); ${plural(result.rows.length, 'expectation')}: ${pass} passed, ${fail} failed`
}

/* ------------------------------------------------------------------------- the CLI */

/** What the command line asks for: `{ out, themes, only, fault, without }`. Exits 2, with the usage, where it cannot be read. */
function optionsOf(args) {
  const options = { out: 'tmp/walk-tutorials', themes: TUTORIALS_THEMES, only: null, fault: null, without: null }
  const usage = "Usage: node scripts/walk-tutorials.mjs [--theme dark|light] [--only <tutorial ids and step names>] [--out tmp/walk-tutorials] [--fault '<lesson>:<text>=><other text>'] [--without <lesson>]"
  const misused = (why) => {
    console.error(`${why} ${usage}`)
    process.exit(2)
  }
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--out') options.out = args[++i]
    else if (args[i] === '--theme') options.themes = [args[++i]].filter((theme) => TUTORIALS_THEMES.includes(theme))
    else if (args[i] === '--only') options.only = String(args[++i] ?? '').split(',')
    else if (args[i] === '--without') options.without = String(args[++i] ?? '')
    else if (args[i] === '--fault') {
      const found = /^([A-Za-z0-9]+):([\s\S]+?)=>([\s\S]*)$/.exec(String(args[++i] ?? ''))
      if (!found) misused("--fault takes '<lesson>:<text>=><other text>'.")
      options.fault = { lesson: found[1], find: found[2], put: found[3] }
    } else misused(`Unknown option ${args[i]}.`)
  }
  if (options.themes.length === 0) misused('--theme takes dark or light.')
  return options
}

async function main() {
  const { out, themes, only, fault, without } = optionsOf(process.argv.slice(2))
  const outDir = path.resolve(ROOT, out)
  fs.mkdirSync(outDir, { recursive: true })
  const logFile = path.join(outDir, 'tutorials.log')
  fs.writeFileSync(logFile, '')
  const print = (line) => {
    console.log(line)
    fs.appendFileSync(logFile, `${line}\n`)
  }

  const release = await takeSlot('browser', 'the walk of the tutorials')
  const results = []
  const began = Date.now()
  let app = null
  let browser = null
  try {
    app = await startTutorialsApp()
    browser = await chromium.launch({ headless: true, args: CHROMIUM_ARGS })
    if (fault) print(`THE FAULT TRIAL: in the copy of ${fault.lesson} the page gets, ${JSON.stringify(fault.find)} reads ${JSON.stringify(fault.put)}`)
    if (without) print(`THE FAULT TRIAL: the file of the lesson ${without} is kept from the page`)
    for (const theme of themes) {
      const from = Date.now()
      const result = await walkTutorials(browser, { base: app.url, theme, shots: path.join(outDir, theme), log: print, only, fault, without })
      result.seconds = Math.round((Date.now() - from) / 100) / 10
      results.push(result)
    }
  } finally {
    await browser?.close()
    await app?.close()
    release()
  }

  const rows = results.flatMap((result) => result.rows)
  const counts = { pass: 0, fail: 0 }
  for (const result of results) for (const key of Object.keys(counts)) counts[key] += result.counts[key]
  const ok = results.length === themes.length && results.every((result) => result.ok)
  fs.writeFileSync(
    path.join(outDir, 'tutorials.json'),
    `${JSON.stringify({ when: new Date().toISOString(), renderer: variableValue(process.env, 'ANGLE') || 'nothing set (software on Linux)', viewport: TUTORIALS_VIEWPORT, themes, only, fault, ok, counts, seconds: Math.round((Date.now() - began) / 1000), passes: results.map((result) => ({ theme: result.theme, seconds: result.seconds, walked: result.walked, listed: result.listed, counts: result.counts, pictures: result.pictures.map((file) => path.relative(ROOT, file)) })), expectations: rows }, null, 2)}\n`,
  )
  if (fault) {
    const laid = results.reduce((sum, result) => sum + result.faultLaid.done, 0)
    if (laid === 0) {
      const asked = results.some((result) => result.faultLaid.asked > 0)
      print(`THE FAULT WAS NOT LAID: ${asked ? `the module of ${fault.lesson}, as the server sends it, does not hold ${JSON.stringify(fault.find)}` : `no page asked for src/tutorials/lessons/${fault.lesson}.ts (a built app has no such file: the trial is for a dev server)`}. Nothing is proved.`)
      process.exit(2)
    }
  }
  for (const result of results) print(sayCounts(result))
  // The last line: what was walked beside what the list holds. One count where the themes agree; else each theme's
  // own (a list that grew between two passes is walked as it stood in each).
  const count = (result) => `${plural(result.walked.tutorials, 'tutorial')} and ${plural(result.walked.tasks, 'task')}`
  const holds = (result) => `${plural(result.listed.tutorials, 'tutorial')} and ${plural(result.listed.tasks, 'task')}`
  const alike = results.every((result) => count(result) === count(results[0]) && holds(result) === holds(results[0]))
  const walkedAll = results.length === 0 ? 'Walked nothing' : alike ? `Walked ${count(results[0])} in ${themes.join(' and ')}; the list has ${holds(results[0])}` : `Walked ${results.map((result) => `${count(result)} in ${result.theme} (the list had ${holds(result)})`).join(', ')}`
  print(`${walkedAll}. ${plural(rows.length, 'expectation')}: ${counts.pass} passed, ${counts.fail} failed.`)
  process.exit(ok ? 0 : 1)
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main()
