#!/usr/bin/env node
// Makes the clips of the tutorials: for every task a small film of that task being done in the real app, in each
// theme, as src/tutorials/clips/<tutorial>/<task>.<theme>.<digest>.webm. It films the app of the checkout it
// stands in, and it holds no id, sentence or key of any lesson: the page's own tables are its table, so the
// author of a new lesson runs this script and does nothing else.
//
//   node scripts/record-tutorial-clips.mjs [flags]
//
// With no flag it makes every clip that is missing or whose digest has moved, in both themes. `--only` keeps to
// one tutorial or one task of it, `--theme` to one theme. `--check` films nothing and exits 1 with the list.
// `--force` makes every clip anew (the app's look changed, which no digest sees). `--keep` keeps the scratch
// folder: three pictures of each clip, and what was not laid. How each is written stands once, in FLAGS.
//
// A tutorial's clips are laid together or not at all: its files are moved into its folder only when every task
// of it then has its clip in each theme, so the test that keeps the clips true (src/tutorials/clipFiles.test.ts)
// is never red while a run is under way. A clip is true or it is not written: after the hand the engine must say
// that the next task is in hand, and no film is made of an app whose own typefaces did not load or whose card
// came without the film's box (the drawing would not stand where a person sees it beside a film). Exit code 1
// where a clip was not true or something could not be laid; what the recorder refuses it says in one sentence.
import { chromium } from '@playwright/test'
import fs from 'node:fs'
import path from 'node:path'
import { BOOT_TIMEOUT, CHROMIUM_ARGS, keepFlagsOff, MARKER_OFF, ROOT, startApp } from './lib/harness.mjs'
import { takeSlot } from './lib/slots.mjs'
import { filmShows } from './lib/tutorials-clip-film.mjs'
import { cardAsFilmed, ffmpegPath, film, filmBoxComes, hand, overlay, OVERLAY_HOOKS, rehearse, setFor, showing } from './lib/tutorials-clip.mjs'
import { appIsUp, KEPT, plural, readTables, rests, ringIsOf, seedIn, taskInHand, TUTORIALS_VIEWPORT as VIEWPORT } from './lib/tutorials-page.mjs'

const CLIPS = path.join(ROOT, 'src/tutorials/clips')
/** The record of the clips: touched when a file was laid or removed, so that a running dev server reads the folder anew. */
const RECORD = path.join(ROOT, 'src/tutorials/clipFiles.ts')

/** The recorder's flags: what each needs after it, as a person writes it; null for a flag that stands alone. */
const FLAGS = { '--only': '<tutorial>[/<task>]', '--theme': 'dark|light', '--force': null, '--check': null, '--keep': '<folder>' }

/** Flags as a person writes them, in one line: those `which` picks, each with what it needs after it. */
const written = (which = () => true) =>
  Object.entries(FLAGS)
    .filter(([, needs]) => which(needs))
    .map(([flag, needs]) => (needs === null ? flag : `${flag} ${needs}`))
    .join(', ')

/** What the recorder refuses to do: said to the person in its one sentence. A fault of the recorder's own keeps its trace. */
class Refusal extends Error {}

/** What was asked for, by each flag's name without its dashes: a flag that stands alone is true or false, one that needs a value holds it or null. */
function flags(argv) {
  const out = Object.fromEntries(Object.entries(FLAGS).map(([flag, needs]) => [flag.slice(2), needs === null ? false : null]))
  for (let i = 0; i < argv.length; i++) {
    const flag = argv[i]
    if (!Object.hasOwn(FLAGS, flag)) throw new Refusal(`The recorder knows no flag ${flag}. Its flags: ${written()}.`)
    if (FLAGS[flag] === null) out[flag.slice(2)] = true
    else {
      // Read as "no flag", a flag without its value would film every clip there is.
      const value = argv[++i]
      if (value === undefined || value.startsWith('--')) throw new Refusal(`The flag ${flag} needs what it is for after it: ${written((needs) => needs !== null)}.`)
      out[flag.slice(2)] = value
    }
  }
  return out
}

const say = (line) => console.log(line)

/** The files of a folder of clips that are on the disk, by their names from the clips' folder. */
function onDisk(tutorial) {
  const folder = path.join(CLIPS, tutorial)
  return fs.existsSync(folder) ? fs.readdirSync(folder).map((name) => `${tutorial}/${name}`) : []
}

/** A page of the app at one task of a tutorial, in a private context with a theme seeded and the card as a person has it beside a film; null where the task did not come into hand. */
async function pageAt(browser, base, tutorial, number, theme, drawn) {
  const context = await browser.newContext({ viewport: VIEWPORT, deviceScaleFactor: 2 })
  await keepFlagsOff(context)
  await context.addInitScript(seedIn, { [KEPT.theme]: theme, [MARKER_OFF.key]: MARKER_OFF.value })
  if (drawn) await context.addInitScript(overlay, OVERLAY_HOOKS)
  await cardAsFilmed(context)
  const page = await context.newPage()
  await page.goto(`${base}/?tutorial=${tutorial.id}&task=${number}`, { timeout: BOOT_TIMEOUT })
  const task = tutorial.tasks[number - 1]
  const there = (await appIsUp(page)) && (await taskInHand(page, tutorial.id, task.id)) && (await ringIsOf(page, task.id))
  if (!there) {
    await context.close()
    return null
  }
  // Beside a card of another height the stage puts the drawing elsewhere: such a film is not made.
  if (!(await filmBoxComes(page))) throw new Refusal(`The card of ${tutorial.id} came without the film’s box, so the drawing does not stand where a person sees it beside a film: no film is made. The recorder answers the page’s request for src/tutorials/clipFiles.ts itself, and this page asked no dev server for that file.`)
  await rests(page)
  return { context, page }
}

/** The page's tables, with every clip the listed tutorials are due. Loaded once more where a lesson did not load. */
async function tablesOf(browser, base) {
  const context = await browser.newContext({ viewport: VIEWPORT })
  await keepFlagsOff(context)
  const page = await context.newPage()
  let tables = null
  for (let loads = 0; loads < 2; loads++) {
    await page.goto(`${base}/`, { timeout: BOOT_TIMEOUT })
    if (!(await appIsUp(page))) continue
    tables = { ...(await readTables(page)), clips: await page.evaluate(() => window.__app.tutorials.clips()) }
    if (tables.list.length === tables.doors.filter((door) => door.listed).length) break
  }
  const lost = tables ? await typefacesLost(page) : []
  await context.close()
  if (!tables) throw new Refusal('The app did not come up.')
  // A film shows the app as a person sees it, or it is not made: with a typeface missing every word is drawn in another.
  if (lost.length > 0) throw new Refusal(`The app’s own typefaces did not load (${lost.join(', ')}): a film would show the app’s words in another, so none is made. A dev server serves no file from outside its checkout: where node_modules is a link, give the checkout a node_modules of its own.`)
  return { ...tables, whole: tables.list.length === tables.doors.length }
}

/** The typefaces the page asked for and did not get, by their names; none where all came. */
const typefacesLost = (page) => page.evaluate(() => document.fonts.ready.then(() => [...new Set([...document.fonts].filter((face) => face.status === 'error').map((face) => face.family))]))

let slot = null
let browser = null
let failed = false
try {
  const asked = flags(process.argv.slice(2))
  const [onlyTutorial, onlyTask] = (asked.only ?? '').split('/')
  const scratch = asked.keep ? path.resolve(asked.keep) : path.join(ROOT, 'tmp/record-tutorial-clips', String(process.pid))
  const ffmpeg = ffmpegPath()
  if (!ffmpeg && !asked.check) throw new Refusal('Playwright’s ffmpeg was not found under its browsers’ folder (npx playwright install ffmpeg).')
  slot = await takeSlot('browser', 'record-tutorial-clips')
  const app = await startApp()
  const base = app.url.replace(/\/+$/, '')
  browser = await chromium.launch({ headless: true, args: CHROMIUM_ARGS })
  const tables = await tablesOf(browser, base)
  const due = tables.clips.filter((clip) => !onlyTutorial || (clip.tutorial === onlyTutorial && (!onlyTask || clip.task === onlyTask)))
  if (due.length === 0) throw new Refusal(asked.only ? `No tutorial that is shown with clips has ${asked.only}.` : 'No tutorial is shown with clips.')
  const themes = Object.keys(due[0].files).filter((theme) => !asked.theme || theme === asked.theme)
  if (themes.length === 0) throw new Refusal(`There is no theme ${asked.theme}.`)
  const tutorials = [...new Set(due.map((clip) => clip.tutorial))]

  /** The clips to make: those whose file is not there, or all of them when forced. */
  const toMake = due.flatMap((clip) => themes.filter((theme) => asked.force || !fs.existsSync(path.join(CLIPS, clip.files[theme]))).map((theme) => ({ clip, theme })))
  /** The files no task names, in the folders this run may clear. */
  const named = new Set(tables.clips.flatMap((clip) => Object.values(clip.files)))
  const folders = onlyTutorial ? [onlyTutorial] : fs.existsSync(CLIPS) ? fs.readdirSync(CLIPS) : []
  const stale = folders.flatMap(onDisk).filter((file) => !named.has(file))

  if (asked.check) {
    for (const { clip, theme } of toMake) say(`missing or old: ${clip.files[theme]}`)
    for (const file of stale) say(`no task names it: ${file}`)
    failed = toMake.length > 0 || stale.length > 0
    say(failed ? `\n${toMake.length} to make, ${stale.length} to remove: node scripts/record-tutorial-clips.mjs` : `Every clip is there: ${plural(due.length * themes.length, 'file')}.`)
  } else {
    const untrue = []
    for (const id of tutorials) {
      const tutorial = tables.list.find((one) => one.id === id)
      const mine = toMake.filter(({ clip }) => clip.tutorial === id)
      if (mine.length === 0) continue
      fs.mkdirSync(path.join(scratch, id), { recursive: true })
      for (const clip of due.filter((one) => one.tutorial === id && mine.some((made) => made.clip === one))) {
        const number = tutorial.tasks.findIndex((task) => task.id === clip.task) + 1
        const task = tutorial.tasks[number - 1]
        const next = tutorial.tasks[number]?.id ?? null
        // One rehearsal a task, in a page with nothing drawn over it: the boxes are the same in both themes.
        const tried = await pageAt(browser, base, tutorial, number, themes[0], false)
        const seen = tried ? await rehearse(tried.page, task, tables, () => taskInHand(tried.page, id, next)) : null
        await tried?.context.close()
        if (!seen) {
          untrue.push(`${id}/${clip.task}: the rehearsal did not do the task`)
          continue
        }
        const parts = filmShows(seen)
        for (const { theme } of mine.filter((made) => made.clip === clip)) {
          const at = await pageAt(browser, base, tutorial, number, theme, true)
          if (!at) {
            untrue.push(`${clip.files[theme]}: the task did not come into hand`)
            continue
          }
          const shown = showing(at.page, parts)
          const still = await setFor(at.page, shown.part(), task.keys.some((one) => 'select' in one))
          const file = path.join(scratch, clip.files[theme])
          const made = await film(at.page, shown.part, file, ffmpeg, () => hand(at.page, task, shown, tables))
          // A clip is true or it is not written: the engine has the next task in hand, or the tutorial has ended.
          const isTrue = made.did && made.ok && (await taskInHand(at.page, id, next, 4000))
          await at.context.close()
          if (!isTrue) {
            fs.rmSync(file, { force: true })
            untrue.push(`${clip.files[theme]}: after the hand the engine did not have ${next ?? 'the end'} in hand`)
            continue
          }
          if (asked.keep) made.pictures.forEach((picture, i) => fs.writeFileSync(file.replace(/\.webm$/, `.${i}.jpg`), picture))
          say(`${clip.files[theme]}: ${made.seconds} s, ${fs.statSync(file).size} bytes, ${parts.map((part) => `${part.width} x ${part.height} of the window at ${part.x},${part.y}`).join(', then ')}${still ? '' : '; THE STAGE HAD NOT COME TO REST as the film began'}`)
        }
      }
      // Between two tutorials the turn is given back: a run of everything is longer than a turn may be held.
      slot()
      slot = await takeSlot('browser', 'record-tutorial-clips')
    }

    // Laid together or not at all: every task of the tutorial then has its clip in every theme there is.
    let laid = 0
    const every = Object.keys(due[0].files)
    for (const id of tutorials) {
      const files = tables.clips.filter((clip) => clip.tutorial === id).flatMap((clip) => every.map((theme) => clip.files[theme]))
      const fresh = files.filter((file) => fs.existsSync(path.join(scratch, file)))
      const lacking = files.filter((file) => !fs.existsSync(path.join(scratch, file)) && (asked.force || !fs.existsSync(path.join(CLIPS, file))))
      if (fresh.length === 0) continue
      if (lacking.length > 0) {
        say(`${id}: NOT LAID: ${plural(lacking.length, 'clip')} of its ${files.length} ${lacking.length === 1 ? 'is' : 'are'} not made (${lacking.slice(0, 3).join(', ')}${lacking.length > 3 ? ', …' : ''}).`)
        failed = failed || !asked.theme
        continue
      }
      fs.mkdirSync(path.join(CLIPS, id), { recursive: true })
      for (const file of fresh) fs.copyFileSync(path.join(scratch, file), path.join(CLIPS, file))
      laid += fresh.length
      say(`${id}: laid ${plural(fresh.length, 'clip')}.`)
    }
    // A file no task names is removed only when the page listed every tutorial there is: a lesson that did not
    // load is listed by nothing, and its clips would go.
    if (stale.length > 0 && !tables.whole) {
      say(`NOT REMOVED: ${plural(stale.length, 'file')} no task names (${stale.slice(0, 3).join(', ')}). The page listed ${tables.list.length} of ${tables.doors.length} tutorials: run again.`)
      failed = true
    } else for (const file of stale) fs.rmSync(path.join(CLIPS, file))
    if (laid > 0 || (stale.length > 0 && tables.whole)) fs.utimesSync(RECORD, new Date(), new Date())
    for (const line of untrue) say(`NOT TRUE, not written: ${line}`)
    failed = failed || untrue.length > 0
    if (toMake.length === 0 && stale.length === 0) say('Every clip is there: nothing to make.')
    if (!asked.keep) fs.rmSync(scratch, { recursive: true, force: true })
  }
} catch (error) {
  if (!(error instanceof Refusal)) throw error
  console.error(error.message)
  failed = true
} finally {
  await browser?.close()
  slot?.()
}
process.exit(failed ? 1 : 0)
