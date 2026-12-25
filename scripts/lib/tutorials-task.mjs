// One task of a tutorial, carried out on a page where it is in hand as a person with a keyboard does (W2 to W4
// of the walk, ../walk-tutorials.mjs), and THE ONE WAY a tutorial is brought to a task (`bringTo`): it comes
// there, or the walk says why it did not, in the page's own words. Each takes the `walk` of the pass: its names
// (`named`), its pages (`open`, `newContext`, `errorsOf`), the page's own tables (`places`, `regions`) and what
// the pass has learnt of a tutorial (`broken`, `brokenAt`, `endsByKeys`).
import { BOOT_TIMEOUT } from './harness.mjs'
import { carryOut } from './tutorials-keys.mjs'
import { appIsUp, cardIsPlaced, cardText, drawingOf, HOOKS, lessonLoaded, liesOver, LIMITS, look, plural, rests, ringIsOf, ringRound, roomUnder, round, say, saysTheSame, someTaskInHand, taskInHand, tutorialAddress, within } from './tutorials-page.mjs'

/** The picture of the task's clip in the card: it has a box only in a card that has room for the clip. */
const CLIP_PICTURE = `${HOOKS.card} [data-tutorial-clip] .tutorial-clip__picture`

/**
 * Carries one task out on a page where it is in hand. `full`: with everything a task is held to; else only
 * that its keys do it. `beforeKeys`: called when the task has been read and before its keys are pressed.
 * Answers whether the next task (or the end) came.
 */
export async function doTask(walk, page, tutorial, index, name, full = true, beforeKeys = null) {
  const task = tutorial.tasks[index]
  const following = tutorial.tasks[index + 1] ?? null
  const { expect } = name
  if (full) {
    // The ring first (a shape comes to rest before it is ringed), then everything at rest.
    const ringed = await ringIsOf(page, task.id)
    await rests(page)
    // The card goes to the ring a moment after the ring has come to rest: it is read where it stands for this task.
    await cardIsPlaced(page)
    const seen = await look(page)
    const card = seen?.card ?? null
    expect("the card says the table's sentence", card ? cardText(card.say) : 'no card on the page', card !== null && saysTheSame(card.say, task.say), task.say)
    expect('the card counts the task', card?.count ?? 'no card on the page', card?.count === `${index + 1} of ${tutorial.tasks.length}`, `${index + 1} of ${tutorial.tasks.length}`)
    const before = index > 0 ? tutorial.tasks[index - 1].then : null
    if (before !== null) expect('the card keeps what the task before showed', card?.then ? cardText(card.then) : 'nothing', saysTheSame(card?.then ?? null, before), before)
    expect('is not done before its keys', seen?.state ?? 'the page answers no state', seen?.state?.phase === 'task' && seen.state.task === task.id, `task ${task.id} in hand`)
    const ring = seen?.ring ?? null
    const inWindow = ring !== null && ring.box.width > 0 && ring.box.height > 0 && within(ring.box, { left: 0, top: 0, right: seen.window.width, bottom: seen.window.height }, 4)
    expect('the ring is there', ring ? `${ringed ? '' : 'late: '}round ${round(ring.box)}, of ${ring.of}; the page says ring ${seen.state?.ring}` : 'no ring on the page', ring !== null && ring.of === task.id && inWindow && seen.state?.ring === true, 'one ring of this task, inside the window')
    const { target, roundIt } = await ringRound(page, task.point, walk)
    const what = target?.what ?? 'what the task points at'
    expect(
      `the ring is round ${what}`,
      target?.unknown ? `${'region' in task.point ? "the page's own table of the parts of the window (regions() on the handle) has none of that name" : "the page's own table of places (places() on the handle) has no place of that name"}: ${say(task.point)}` : `the ring ${round(target?.ring ?? null)}; ${what} ${target && target.boxes.length > 0 ? target.boxes.map(round).join(' or ') : 'is not on the page'}`,
      roundIt,
      `${what}, on the page, with the ring round it`,
    )
    const over = liesOver(seen)
    expect('the card lies inside the stage and over no bar', card ? `the card ${round(card.box)}; the stage ${round(seen.stage)}; over ${over.length > 0 ? over.join(', ') : 'nothing'}` : 'no card on the page', card !== null && seen.stage !== null && within(card.box, seen.stage) && over.length === 0)
    // A card that shows the task's clip lies on no shape: where the stage has no such place for it, it is narrower and shows no clip.
    const showsClip = await page.evaluate((picture) => [...document.querySelectorAll(picture)].some((el) => el.getBoundingClientRect().width > 0), CLIP_PICTURE).catch(() => false)
    const room = showsClip ? await roomUnder(page, HOOKS.card) : null
    expect('a card that shows its clip lies on no shape of the drawing', room ? `the card ${room.card} shows its clip; ${room.under} of ${plural(room.shapes, 'shape')} under it` : 'the card shows no clip', room === null || room.under === 0)
  }
  if (beforeKeys) await beforeKeys()
  const pressed = []
  for (const act of task.keys) {
    const how = await carryOut(page, act)
    pressed.push(how ?? `could not: ${say(act)}`)
    if (how === null) break
  }
  const came = pressed.every((how) => !how.startsWith('could not')) && (await taskInHand(page, tutorial.id, following ? following.id : null))
  const after = came ? null : await look(page)
  expect('its keys do it', came ? pressed.join(', ') : `${pressed.join(', ')}; then the page says ${say(after?.state ?? 'nothing')}${after?.card?.note ? `, and the card: ${after.card.note}` : ''}`, came, following ? `the task ${following.id} in hand` : 'the tutorial ended')
  return came
}

/** What a page says of its tutorial and what it said in error, in one line: the word a failure carries. */
async function pageSays(walk, page) {
  const errors = walk.errorsOf(page)
  return `the page says ${say((await look(page))?.state ?? 'nothing')}, and said ${errors.length > 0 ? `in error: ${errors.slice(0, 2).join(' | ')}` : 'no error'}`
}

/**
 * Carries the tasks of a tutorial out one after another, quietly, from the task `from` (0 is the first) until
 * the task `until` is in hand (the count of its tasks: until it has ended). Answers how far it came (`at`),
 * whether it came there, and where it did not, why: the task it stopped at did not come into hand, or its keys
 * did not do it, or what the page says where neither is so.
 */
async function quietly(walk, page, tutorial, from, until) {
  const quiet = walk.named('', true)
  let at = from
  let why = null
  while (at < until && why === null) {
    if (!(await taskInHand(page, tutorial.id, tutorial.tasks[at].id, LIMITS.opens))) why = `it did not come into hand: ${await pageSays(walk, page)}`
    else {
      await rests(page)
      if (await doTask(walk, page, tutorial, at, quiet, false)) at++
      else why = `its keys did not do it: ${quiet.rows[quiet.rows.length - 1].seen}`
    }
  }
  const last = tutorial.tasks.length
  const came = why === null && at === until && (await taskInHand(page, tutorial.id, until < last ? tutorial.tasks[until].id : null, LIMITS.opens))
  return { at: Math.min(at, last - 1), came, why: came ? null : (why ?? (await pageSays(walk, page))) }
}

/**
 * Why a tutorial did not come where a step needs it, as an error. `known` on it where that tutorial's own walk
 * already failed by name in this pass: the step is then not walked (one fault, one name).
 */
function cannot(walk, tutorial, where, why) {
  const error = new Error(`${tutorial.id} did not come to ${where}: ${why}`)
  if (walk.broken.has(tutorial.id)) error.known = `${walk.broken.get(tutorial.id)} (it failed by its own name)`
  return error
}

/**
 * Waits until a tutorial has started on its page: the app is up there and a task of the tutorial is in hand.
 * Answers null when it has; else WHY NOT, with what the page said: its page did not come up; the lesson did not
 * load in it; no task of it came into hand.
 *
 * A page in which the lesson did not load is loaded ONCE more, and `step` says so in a line: a tree that is
 * saved under the walk sends one page half of a change (a lesson, and a file it reads that is saved a moment
 * later). A lesson that does not load the second time either is a failure.
 */
export async function whyNotStarted(walk, step, page, tutorial, loadedAgain = false) {
  if (!page || !(await appIsUp(page))) return 'its page did not come up'
  if ((await lessonLoaded(page, tutorial.id)) === false) {
    if (loadedAgain) return `the page is up and the lesson ${tutorial.id} did not load in it, twice: ${await pageSays(walk, page)}`
    step.note(`the page is up and the lesson ${tutorial.id} did not load in it: the page is loaded once more (a tree that is saved under the walk sends one page half of a change)`)
    await page.reload({ timeout: BOOT_TIMEOUT }).catch(() => {})
    return whyNotStarted(walk, step, page, tutorial, true)
  }
  return (await someTaskInHand(page, tutorial.id)) ? null : `the page is up, the lesson loaded in it, and no task of it came into hand in ${LIMITS.opens / 1000} s: ${await pageSays(walk, page)}`
}

/**
 * THE ONE WAY a tutorial is brought to a task: on its page, quietly, by its keys, from the task that is in hand
 * there until its task `number` is (1 is the first). Answers the page. Else it THROWS WHY, with what the page
 * said: why the tutorial did not start there (`whyNotStarted`); a task did not come into hand; a task's keys
 * did not do it.
 */
export async function bringTo(walk, step, page, tutorial, number) {
  const stop = (why) => cannot(walk, tutorial, `its task ${number}`, why)
  // A task of it that failed by its own name in this pass stands in the way: known at once, not waited for again.
  if (walk.brokenAt.has(tutorial.id) && number - 1 > walk.brokenAt.get(tutorial.id)) throw stop(walk.broken.get(tutorial.id))
  const unstarted = await whyNotStarted(walk, step, page, tutorial)
  if (unstarted !== null) throw stop(unstarted)
  const from = (await look(page))?.state?.number ?? 1
  const { at, came, why } = await quietly(walk, page, tutorial, from - 1, number - 1)
  if (!came) throw stop(`${tutorial.id}/${tutorial.tasks[at].id}: ${why}`)
  return page
}

/**
 * Opens a tutorial in a page of its own in a private browser and brings it to its task `number` (the first
 * unless said). Answers the page; throws as `bringTo` does.
 */
export const openAt = async (walk, step, context, tutorial, number = 1) => bringTo(walk, step, await walk.open(context, tutorialAddress(tutorial.id)), tutorial, number)

/**
 * Carries a tutorial out quietly from its first task to its end, on a page where that task is in hand or on its
 * way. Answers whether it ended (`finished`) and, where it did not, the task it stopped at with why.
 */
export async function toItsEnd(walk, page, tutorial) {
  const { at, came, why } = await quietly(walk, page, tutorial, 0, tutorial.tasks.length)
  return { finished: came, at, why: `${tutorial.id}/${tutorial.tasks[at].id} could not be done in this page: ${why}` }
}

/**
 * The drawing at the end of a tutorial by its keys: as its own walk left it in this pass, else carried out
 * quietly in a page of its own. Throws why it did not come to its end, as `bringTo` does.
 */
export async function endByKeys(walk, step, tutorial) {
  if (walk.endsByKeys.has(tutorial.id)) return walk.endsByKeys.get(tutorial.id)
  if (walk.brokenAt.has(tutorial.id)) throw cannot(walk, tutorial, 'its end', walk.broken.get(tutorial.id))
  const page = await openAt(walk, step, await walk.newContext(), tutorial)
  const end = await toItsEnd(walk, page, tutorial)
  if (!end.finished) throw cannot(walk, tutorial, 'its end', end.why)
  await rests(page)
  walk.endsByKeys.set(tutorial.id, drawingOf(await look(page)))
  return walk.endsByKeys.get(tutorial.id)
}
