// The steps of the walk of the tutorials (../walk-tutorials.mjs) that hold that a tutorial costs nobody their
// work: a person's own drawing, its undo steps and what the browser remembers come through a tutorial untouched
// (`safe-own-tab`, `safe-browser`), another diagram on the stage of the tutorial's tab ends the tutorial and
// loses nothing (`ends-with-the-session`), and a tutorial that was left is taken up again where it was
// (`left-and-taken-up`). Each is a function of the `walk` of a pass; ./tutorials-steps.mjs holds them in its
// table beside the other steps.
import fs from 'node:fs'
import path from 'node:path'
import { ROOT } from './harness.mjs'
import { byPalette, holdTutorialPages, keyboardOnButton, pressCommand, recentDiagrams, throughTheList, titleOf, toCardButton, toMenuRow } from './tutorials-keys.mjs'
import { alike, COMMANDS, differs, drawingOf, flat, HOOKS, holds, KEPT, LIMITS, look, plural, rests, say, storageOf } from './tutorials-page.mjs'
import { bringTo, whyNotStarted } from './tutorials-task.mjs'

/** A drawing of a person's own, as a browser keeps one. */
const OWN_DIAGRAM = path.join(ROOT, 'src/persistence/testing/old/dev-workflow.arch3d.json')

/** What the first page says when a tutorial has opened beside it. */
const NEW_TAB = 'opened in a new browser tab'

/**
 * How long the first page is given to say what it must not say while the page of a tutorial's tab is held back,
 * in milliseconds. The walk's one wait for a time: no state answers "nothing was said".
 */
const SILENCE = 1000

/** What a browser that holds a person's own drawing keeps: the autosave slot. */
export const ownDrawing = () => ({ [KEPT.autosave]: fs.readFileSync(OWN_DIAGRAM, 'utf8') })

/** A first page that holds a person's own drawing, in a browser that has seen the welcome card before. */
async function ownPage(walk) {
  const context = await walk.newContext({ holding: { ...ownDrawing(), [KEPT.welcome]: 'shown' } })
  const mine = await walk.open(context, '/')
  if (!mine) throw new Error('the page with a drawing of its own did not come up')
  return { context, mine }
}

/** That page with two changes made by real keys and kept by the browser: what a tutorial must leave as it is. */
async function ownPageWithTwoChanges(walk) {
  const { context, mine } = await ownPage(walk)
  // Two changes, by real keys: a shape marked, and copied twice.
  await pressCommand(mine, COMMANDS.next)
  await pressCommand(mine, COMMANDS.copy)
  await holds(mine, () => window.__arch3d.useDoc.getState().past.length === 1)
  await pressCommand(mine, COMMANDS.copy)
  await holds(mine, () => window.__arch3d.useDoc.getState().past.length === 2)
  // What the browser keeps of them is waited for, so that the three readings are of a browser at rest.
  await holds(mine, (slot) => {
    try {
      return Object.keys(JSON.parse(window.localStorage.getItem(slot) ?? '{}').nodes ?? {}).length === Object.keys(window.__arch3d.useDoc.getState().doc.nodes).length
    } catch {
      return false
    }
  }, KEPT.autosave, 15_000)
  const drawing = () => mine.evaluate(() => JSON.stringify(window.__arch3d.useDoc.getState().doc))
  return { context, mine, drawing, was: { look: await look(mine), drawing: await drawing(), storage: await storageOf(mine) } }
}

/**
 * From a first page: the list by its key, Enter on a tutorial's row, and that tutorial brought to its task
 * `number` in the page that opens. Answers that page; throws why it did not come there.
 */
async function byTheListTo(walk, step, { context, mine }, tutorial, number) {
  await pressCommand(mine, COMMANDS.list)
  const { opened, why } = await throughTheList(context, mine, tutorial.id, 'its key')
  if (!opened) throw new Error(why)
  return bringTo(walk, step, opened, tutorial, number)
}

/**
 * Leaves a tutorial by its card, as a person does: Escape until the keyboard is on "Leave", four presses at the
 * most, then Enter. Where Escape does not come there, the key of the list and Tab do, so that what follows is
 * still walked. Answers how Escape fared (`byEscape`: there or not, after how many presses, and what had the
 * keyboard then) and whether the keyboard came to "Leave" at all.
 */
async function leaveByKeys(page) {
  let presses = 0
  while (presses < 4 && !(await holds(page, keyboardOnButton, 'leave', 400))) {
    await page.keyboard.press('Escape')
    presses++
  }
  const byEscape = { there: await holds(page, keyboardOnButton, 'leave', 400), presses, keyboard: (await look(page))?.keyboard }
  const there = byEscape.there || (await toCardButton(page, 'leave')).there
  if (there) await page.keyboard.press('Enter')
  await holds(page, () => window.__arch3d.tutorials.state().phase === 'left')
  return { byEscape, there }
}

/** Opens the list in a page by its key and answers what the rows of these tutorials say. */
async function listSays(page, ids) {
  await pressCommand(page, COMMANDS.list)
  await holds(page, (list) => document.querySelector(list) !== null, HOOKS.list)
  return page.evaluate(([rows, wanted]) => wanted.map((id) => (document.querySelector(`${rows}[data-tutorial="${id}"]`)?.textContent ?? '').replace(/\s+/g, ' ').trim()), [HOOKS.rows, ids])
}

/* ------------------------------------------------ safe-own-tab and safe-browser */

/** In the first page, after a door: the document is what it was, its two changes can be taken back, the unsaved mark is on. */
async function untouched(tab, { mine, drawing, was }, door) {
  const now = await look(mine)
  const same = (await drawing()) === was.drawing
  tab.expect(`${door}: in the first page the document is what it was, two changes can be taken back, the unsaved mark is on`, { same, past: now?.doc.past, future: now?.doc.future, unsaved: now?.doc.dirty }, same && now?.doc.past === 2 && now.doc.future === 0 && now.doc.dirty === true)
}

/**
 * After a door: another page opened on the tutorial, with a task of it in hand (the first in a browser that
 * never left it, the one it was left at where it was). Answers whether it did.
 */
async function opensBeside(walk, tab, door, opened) {
  const { first } = walk
  const whyNot = opened === null ? 'no page opened' : await whyNotStarted(walk, tab, opened, first)
  const seen = opened ? await look(opened) : null
  tab.expect(`${door}: another page opens on the tutorial`, whyNot ?? { address: seen?.address, tutorial: seen?.state?.tutorial, task: seen?.state?.number, drawing: seen?.doc.name }, whyNot === null && seen?.address === `?tutorial=${first.id}`, `a second page at ?tutorial=${first.id}, a task of it in hand`)
  return whyNot === null
}

/** What the second and the third door hold once Enter is pressed: another page on the tutorial, and the first page untouched. That page is closed again. */
async function throughDoor(walk, tab, visit, door, { opened, why }) {
  const came = await opensBeside(walk, tab, door, opened)
  if (!came && why) tab.note(why)
  await untouched(tab, visit, door)
  await opened?.close().catch(() => {})
}

/**
 * Door 1: the key of the list, Enter. The page of the new tab is held back at the server's door UNTIL the first
 * page has been read: the tab is there, its page is not, and the first page must have said nothing. Answers the
 * tutorial's page (`practice`: null where none opened, with `why`) and whether the tutorial came into hand in it.
 */
async function byTheKeyOfTheList(walk, tab, visit) {
  const { context, mine } = visit
  // Every toast the first page says from now on, kept as it comes (a toast goes again after a few seconds). Read only.
  await mine.evaluate((words) => {
    const said = (window.__walkToasts = [])
    const times = (window.__walkTimes = { enter: null, toast: null })
    const known = new Set(window.__arch3d.useUI.getState().toasts.map((toast) => toast.id))
    window.addEventListener('keydown', (event) => event.key === 'Enter' && (times.enter = performance.now()), true)
    window.__arch3d.useUI.subscribe((state) => {
      for (const toast of state.toasts) {
        if (known.has(toast.id)) continue
        known.add(toast.id)
        said.push(toast.message)
        if (times.toast === null && toast.message.includes(words)) times.toast = performance.now()
      }
    })
  }, NEW_TAB)
  const toastOf = () => mine.evaluate((words) => window.__walkToasts.filter((message) => message.includes(words)), NEW_TAB)
  const held = await holdTutorialPages(context)
  let heldBack = false
  let early = []
  await pressCommand(mine, COMMANDS.list)
  const one = await throughTheList(context, mine, walk.first.id, 'its key', async () => {
    heldBack = await held.reached(LIMITS.small)
    if (heldBack) await new Promise((resolve) => setTimeout(resolve, SILENCE))
    early = await toastOf()
    held.letThrough()
  })
  // Whatever came of that door, the pages of the next ones are not held.
  const heldFor = held.letThrough()
  const silent = heldBack && early.length === 0
  tab.expect(`the toast "${NEW_TAB}" is not there before the new page is`, one.opened === null ? one.why : silent ? `no such toast while the new page was held back (${heldFor} ms)` : heldBack ? early : 'the page of the new tab was not held back: nothing is proved', one.opened !== null && silent)
  const came = await opensBeside(walk, tab, 'the key of the list, Enter', one.opened)
  const said = await holds(mine, (words) => window.__walkToasts.some((message) => message.includes(words)), NEW_TAB, LIMITS.small)
  const took = await mine.evaluate(() => (window.__walkTimes.toast !== null && window.__walkTimes.enter !== null ? Math.round(window.__walkTimes.toast - window.__walkTimes.enter) : null))
  tab.expect(`the toast "${NEW_TAB}" is there once the new page is`, said ? `${(await toastOf())[0]} (said ${took} ms after Enter; the new page was held back ${heldFor} ms, until the first page had been read)` : `no such toast: ${say(await mine.evaluate(() => window.__walkToasts))}`, said && came)
  await untouched(tab, visit, 'the key of the list, Enter')
  return { practice: one.opened, came, why: one.why }
}

/**
 * `safe-browser`: every key of the browser, read IN THE FIRST PAGE at three moments: before the tutorial (the
 * visit's own reading), after four tasks, and after the tutorial's page is closed; meanwhile the first page goes
 * to another view. At each the same but the tutorials' own key, and the view as the first page wrote it.
 */
async function threeReadings(walk, keys, { mine, was }, { practice, came, why }) {
  const { first, noErrors } = walk
  const but = [KEPT.tutorials]
  if (!came) keys.expect('the tutorial opened beside the first page', why ?? 'its first task never came', false)
  else {
    try {
      await bringTo(walk, keys, practice, first, Math.min(3, first.tasks.length))
      const before = await storageOf(mine)
      const quietSoFar = differs(was.storage, before, but)
      // Meanwhile the first page goes to another view.
      const other = (was.look?.views ?? []).find((view) => view !== was.look.ui.view) ?? null
      if (other) {
        await pressCommand(mine, COMMANDS.view(other))
        await holds(mine, ([key, view]) => window.__arch3d.useUI.getState().factoryView === view && window.localStorage.getItem(key) === view, [KEPT.view, other])
      }
      const moved = await storageOf(mine)
      keys.note(`the first page went to ${other ?? 'no other view'} and wrote ${differs(before, moved, but).join(', ') || 'nothing'}`)
      const at = Math.min(5, first.tasks.length)
      await bringTo(walk, keys, practice, first, at)
      const during = await storageOf(mine)
      const atTask = (await look(practice))?.state?.number
      keys.expect(`before the tutorial and after its first tasks: the same but ${KEPT.tutorials}`, quietSoFar.length === 0 ? 'no other key differs' : quietSoFar, quietSoFar.length === 0)
      keys.expect(`after four tasks (the tutorial is at ${atTask}): the same but ${KEPT.tutorials}, and ${KEPT.view} as the first page wrote it`, { differ: differs(moved, during, but), [KEPT.view]: during[KEPT.view] }, differs(moved, during, but).length === 0 && (other === null || during[KEPT.view] === other) && atTask === at)
      keys.expect(`the tutorial is noted in ${KEPT.tutorials}, and nowhere else`, during[KEPT.tutorials] ?? 'nothing', typeof during[KEPT.tutorials] === 'string' && during[KEPT.tutorials].includes(first.id))
      await practice.close()
      const after = await storageOf(mine)
      keys.expect(`after the tutorial's page is closed: the same but ${KEPT.tutorials}, and ${KEPT.view} as the first page wrote it`, { differ: differs(moved, after, but), [KEPT.view]: after[KEPT.view] }, differs(moved, after, but).length === 0 && (other === null || after[KEPT.view] === other))
    } catch (error) {
      // A tutorial that cannot be brought to its tasks failed by its own name where it was walked: the doors are still tried.
      if (error?.known) keys.skip(error.known)
      else keys.expect('it runs to its end', flat(String(error?.message ?? error).split('\n')[0]), false, 'no exception')
    }
  }
  await practice?.close().catch(() => {})
  noErrors(keys.expect, practice)
  keys.done('what this browser remembers came through a tutorial untouched')
}

/** Door 2: Help, Tutorials, Enter. */
async function byHelp(walk, tab, visit) {
  const { context, mine } = visit
  const helpRows = await toMenuRow(mine, 'Help', 'Tutorials')
  tab.expect('Help has "Tutorials"', helpRows ?? 'the Help menu did not open by the keyboard', helpRows !== null)
  if (helpRows === null) return
  await mine.keyboard.press('Enter')
  await throughDoor(walk, tab, visit, 'Help, Tutorials, Enter', await throughTheList(context, mine, walk.first.id, 'Help, Tutorials'))
}

/** Door 3: the palette's own row for the tutorial: the palette's key, the row's title typed, Enter. */
async function byThePalette(walk, tab, visit) {
  const { context, mine } = visit
  const row = COMMANDS.tutorial(walk.first.id)
  const title = await titleOf(mine, row)
  tab.expect('the palette has a row for the tutorial', title ?? `the page has no command ${row}`, title !== null)
  if (title === null) return
  const coming = context.waitForEvent('page', { timeout: LIMITS.page }).catch(() => null)
  const how = await byPalette(mine, row)
  if (how === null) tab.expect('the palette opens by its key', 'no key for it, or it did not open', false)
  else await throughDoor(walk, tab, visit, 'the palette, Enter', { opened: await coming, why: 'the row of the palette opened no page' })
}

/** At the end of the visit: File, Recent diagrams lists what it listed, and Mod+Z takes the last change back. */
async function recentAndUndo(tab, { mine, was }) {
  const lists = await recentDiagrams(mine)
  tab.expect('File, Recent diagrams lists what it listed', lists ?? 'the menu did not open by the keyboard', lists !== null && JSON.stringify(lists) === JSON.stringify(was.recent), was.recent)
  await mine.keyboard.press('Escape')
  await mine.keyboard.press('ControlOrMeta+KeyZ')
  const back = await holds(mine, () => window.__arch3d.useDoc.getState().past.length === 1 && window.__arch3d.useDoc.getState().future.length === 1)
  tab.expect('Mod+Z there takes the last change back', (await look(mine))?.doc ?? 'nothing', back, 'one change left to take back, one to bring again')
}

/**
 * `safe-own-tab` and `safe-browser`: one visit. A first page with a drawing of its own; the tutorial started from
 * three doors in turn; meanwhile every key of the browser, read in the first page at three moments.
 */
export async function safeOwnTabAndBrowser(walk) {
  const { named, asked, guarded, noErrors } = walk
  const tab = named('safe-own-tab', !asked('safe-own-tab'))
  const keys = named('safe-browser', !asked('safe-browser'))
  await guarded(tab, async () => {
    const visit = await ownPageWithTwoChanges(walk)
    const { mine, was } = visit
    was.recent = await recentDiagrams(mine)
    tab.expect('the first page holds a drawing of its own with two changes', { drawing: was.look?.doc.name, past: was.look?.doc.past, unsaved: was.look?.doc.dirty }, was.look?.doc.past === 2 && was.look.doc.dirty === true, 'two changes to take back, and unsaved')
    await threeReadings(walk, keys, visit, await byTheKeyOfTheList(walk, tab, visit))
    await byHelp(walk, tab, visit)
    await byThePalette(walk, tab, visit)
    await recentAndUndo(tab, visit)
    noErrors(tab.expect, mine)
  })
  tab.done('your own drawing came through a tutorial untouched')
  if (!keys.isPrinted()) {
    keys.skip('the first page and the tutorial beside it did not come that far')
    keys.done('')
  }
}

/* ------------------------------------------------------- ends-with-the-session */

/** `ends-with-the-session`: another diagram on the stage of the tutorial's tab ends the tutorial. */
export async function endsWithTheSession(walk) {
  const { named, guarded, first, noErrors } = walk
  const step = named('ends-with-the-session')
  await guarded(step, async () => {
    // From a first page with a drawing of its own: two changes there, by real keys,
    // and what the browser keeps of them waited for.
    const visit = await ownPageWithTwoChanges(walk)
    const { mine, drawing, was } = visit
    const page = await byTheListTo(walk, step, visit, first, Math.min(3, first.tasks.length))
    const how = await pressCommand(page, COMMANDS.fresh)
    const ended = await holds(page, () => window.__arch3d.tutorials.state().phase === 'none' && !new URLSearchParams(window.location.search).has('tutorial'), null, LIMITS.small)
    const seen = await look(page)
    step.note(`File, New by ${how ?? 'no key and no palette'}`)
    step.expect('the card and the ring are gone', { card: seen?.card !== null, rings: seen?.rings, phase: seen?.state?.phase }, ended && seen?.card === null && seen.rings === 0)
    step.expect('the address has no tutorial', seen?.address || 'no option at all', !/tutorial/.test(seen?.address ?? 'tutorial'))
    const answer = await page.evaluate(async (id) => {
      const { useDoc, tutorials } = window.__arch3d
      const was = useDoc.getState()
      const answered = await tutorials.start(id)
      const now = useDoc.getState()
      return { answered, doc: now.doc === was.doc, past: now.past === was.past, future: now.future === was.future, phase: tutorials.state().phase }
    }, first.id)
    step.expect('start() on the handle answers false, and the document, past and future are the same objects after it', answer, answer.answered === false && answer.doc && answer.past && answer.future && answer.phase === 'none')
    // That tab is an ordinary one now and takes this browser's one kept drawing, as any second tab does:
    // the state waited for is that the first page reads another drawing kept, and another list of recent
    // diagrams. The person's drawing is then still on the first page with its undo steps, and stands first
    // under File, Recent diagrams: it is never lost.
    const took = await holds(mine, ([slot, kept, recentKey, recent]) => window.localStorage.getItem(slot) !== kept && window.localStorage.getItem(recentKey) !== recent, [KEPT.autosave, was.storage[KEPT.autosave] ?? null, KEPT.recent, was.storage[KEPT.recent] ?? null], LIMITS.small)
    const now = await look(mine)
    const same = (await drawing()) === was.drawing
    step.expect("after File, New in the tutorial's tab the drawing is still on the first page with its undo steps", { same, past: now?.doc.past, future: now?.doc.future, unsaved: now?.doc.dirty, theTabTookTheKeptDrawing: took }, same && now?.doc.past === 2 && now.doc.future === 0 && now.doc.dirty === true, 'the same drawing, two changes to take back, unsaved')
    const recent = await recentDiagrams(mine)
    step.expect('and it stands first under File, Recent diagrams', recent ?? 'the menu did not open by the keyboard', took && recent !== null && (recent[0] ?? '').startsWith(was.look?.doc.name ?? '\u0000'), `${was.look?.doc.name}, first of the list`)
    noErrors(step.expect, page, mine)
  })
  step.done('another diagram on the stage ends the tutorial, and nothing starts one there')
}

/* ----------------------------------------------------------- left-and-taken-up */

/**
 * Once a second tutorial is in the list: that one is left at its task 2 beside the first page, and "Left at"
 * must stand on both rows of the list. Answers that tutorial's page (null where none opened).
 */
async function leftOnBothRows(walk, step, { context, mine }, second, words) {
  const { first } = walk
  await pressCommand(mine, COMMANDS.list)
  const through = await throughTheList(context, mine, second.id, 'its key')
  const two = through.opened
  const notThere = two === null ? through.why : await bringTo(walk, step, two, second, 2).then(() => null, (error) => error.message)
  if (notThere === null) {
    await rests(two)
    await leaveByKeys(two)
  }
  const leftTwo = two ? await look(two) : null
  await two?.close().catch(() => {})
  const both = await listSays(mine, [first.id, second.id])
  const wordsTwo = `Left at 2 of ${second.tasks.length}`
  step.expect(
    `with ${second.id} left at its task 2, "Left at" stands on both rows of the list`,
    notThere === null ? both.map((text) => (text.match(/Left at \d+ of \d+/) ?? ['no "Left at"'])[0]) : `beside the first page, ${notThere}`,
    notThere === null && leftTwo?.state?.phase === 'left' && both[0].includes(words) && both[1].includes(wordsTwo),
    [words, wordsTwo],
  )
  await mine.keyboard.press('Escape')
  return two
}

/** `left-and-taken-up`: a tutorial that was left says where in the list, and is taken up again there. */
export async function leftAndTakenUp(walk) {
  const { named, guarded, first, table, broken, brokenAt, noErrors } = walk
  const step = named('left-and-taken-up')
  await guarded(step, async () => {
    const visit = await ownPage(walk)
    const { context, mine } = visit
    const at = Math.min(4, first.tasks.length)
    const page = await byTheListTo(walk, step, visit, first, at)
    await rests(page)
    const began = await look(page)
    const { byEscape, there } = await leaveByKeys(page)
    step.expect('Escape, until the stage has no use for it, moves the keyboard to "Leave"', byEscape.there ? `after ${plural(byEscape.presses, 'press', 'presses')}` : `after four presses the keyboard is on ${byEscape.keyboard}`, byEscape.there)
    if (!byEscape.there) step.note(`the key of the list and Tab ${there ? 'moved the keyboard to "Leave": left by them, and Enter' : 'did not move the keyboard to "Leave" either: nothing was pressed there'}`)
    const left = await look(page)
    const words = `Left at ${at} of ${first.tasks.length}`
    step.expect('Enter on "Leave" leaves: the card says where', left?.card?.count ?? 'no card', left?.state?.phase === 'left' && left.card?.count === words, words)
    await page.close()
    const [row] = await listSays(mine, [first.id])
    step.expect(`the list in the first page says "${words}"`, row || 'no row for it', row.includes(words))
    const again = await throughTheList(context, mine, first.id, 'its key')
    const notUp = again.opened === null ? again.why : await whyNotStarted(walk, step, again.opened, first)
    if (notUp === null) await rests(again.opened)
    const now = notUp === null ? await look(again.opened) : null
    const sameTask = now?.state?.number === at
    step.expect(`Enter takes it up again at task ${at}`, now?.state ?? notUp, sameTask, `task ${at} of ${first.tasks.length} in hand`)
    const sameDrawing = sameTask && alike(drawingOf(now), drawingOf(began))
    step.expect('the practice drawing is as that task begins', now ? { shapes: now.doc.shapes, connectors: now.doc.connectors, selected: now.ui.selected } : 'nothing', sameDrawing, { shapes: began?.doc.shapes, connectors: began?.doc.connectors, selected: began?.ui.selected })
    const second = table.find((tutorial) => tutorial.id !== first.id && tutorial.tasks.length >= 2) ?? null
    let two = null
    if (second === null) step.note('the list has one tutorial: "Left at" on two rows is walked once a second one is listed')
    else if (!sameTask) step.note(`"Left at" on two rows is not walked: ${first.id} was not taken up again at its task ${at}`)
    else if (brokenAt.has(second.id) && brokenAt.get(second.id) < 1) step.note(`"Left at" on two rows is not walked: ${broken.get(second.id)} (it failed by its own name)`)
    else {
      await again.opened.close().catch(() => {})
      two = await leftOnBothRows(walk, step, visit, second, words)
    }
    noErrors(step.expect, page, again.opened, two, mine)
  })
  step.done('a tutorial that was left is taken up again where it was')
}
