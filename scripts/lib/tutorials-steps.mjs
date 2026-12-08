// The steps beside the lessons of the walk of the tutorials (../walk-tutorials.mjs): what holds that nothing of a
// tutorial stands in anybody's way, with the table of ALL the steps by the names `--only` takes (`STEP_TABLE`).
// The steps that hold that a tutorial costs nobody their work are ./tutorials-safe.mjs. Each step is a function
// of the `walk` of a pass (its names, its pages, the page's own table, the first tutorial of the list). A step
// never throws for what it finds: `guarded` makes of an exception one failed expectation of the step's name.
import { BOOT_TIMEOUT, FLAGS_OFF } from './harness.mjs'
import { byBars, closeMenus, keyboardOnButton, keysFor, pressCommand, sayWay, titleOf, toCardButton, toEndButton, toMenuRow } from './tutorials-keys.mjs'
import { alike, appIsUp, BEGINS, cardComes, cardDrawnAt, cardIsPlaced, cardsOnStage, cardText, COMMANDS, drawingOf, HOOKS, holds, KEPT, liesOver, LIMITS, look, offersOnStage, plural, rests, roomUnder, round, say, saysTheSame, storageOf, taskInHand, twoFrames, watchCardDrawn, welcomeCard, within } from './tutorials-page.mjs'
import { endsWithTheSession, leftAndTakenUp, ownDrawing, safeOwnTabAndBrowser } from './tutorials-safe.mjs'
import { cardBesideRing } from './tutorials-card-step.mjs'
import { doTask, endByKeys, openAt, toItsEnd } from './tutorials-task.mjs'

/** The first-run example, by the name of its drawing. */
const REFERENCE = 'Agent platform 2027'

/** The view Simulate, by its id: the one `small-window` opens beside the card. */
const SIMULATE = 'simulate'

/** `remembered-otherwise`: a browser that remembers the opposite of each default opens every tutorial as a fresh one does. */
async function rememberedOtherwise(walk) {
  const { named, guarded, newContext, closeAll, wanted, lessons, table, broken, brokenAt, noErrors } = walk
  const step = named('remembered-otherwise')
  /** A tutorial opened in a private browser that holds this: its page at its first task, or why it did not come there. Never thrown: the step goes on to the next tutorial. */
  const opened = (tutorial, holding) =>
    newContext({ holding })
      .then((context) => openAt(walk, step, context, tutorial))
      .then((page) => ({ page, why: null }), (error) => ({ page: null, why: error.message }))
  await guarded(step, async () => {
    for (const tutorial of wanted && lessons.length > 0 ? lessons : table) {
      // As a browser that remembers nothing opens it.
      const plain = await opened(tutorial, {})
      const start = plain.page ? await look(plain.page) : null
      await closeAll()
      if (!start) {
        step.expect(`${tutorial.id}: opens in a fresh browser`, plain.why ?? 'the page answers nothing', false)
        continue
      }
      // The opposite of each: the other interface, another view, every dock the other way, the signs off.
      const otherView = start.views.find((view) => view !== start.ui.view) ?? SIMULATE
      const docks = Object.fromEntries(Object.entries(start.ui.docks).map(([view, isOpen]) => [view, { open: !isOpen, height: 240 }]))
      const { page, why } = await opened(tutorial, { [KEPT.interface]: start.ui.app === 'basic' ? 'factory' : 'basic', [KEPT.view]: otherView, [KEPT.docks]: JSON.stringify(docks), [KEPT.signs]: start.ui.waits ? 'off' : 'on' })
      const seen = page ? await look(page) : null
      const same = !!seen && seen.ui.app === start.ui.app && seen.ui.view === start.ui.view && seen.ui.mode === start.ui.mode && seen.ui.waits === start.ui.waits && JSON.stringify(seen.ui.docks) === JSON.stringify(start.ui.docks)
      step.expect(`${tutorial.id}: opens as in a fresh browser (the interface, the view, flat or 3D, the docks, the signs)`, seen ? { interface: seen.ui.app, view: seen.ui.view, mode: seen.ui.mode, docks: seen.ui.docks, signs: seen.ui.waits } : why, same, { interface: start.ui.app, view: start.ui.view, mode: start.ui.mode, docks: start.ui.docks, signs: start.ui.waits })
      for (let index = 0; page && index < Math.min(2, tutorial.tasks.length); index++) {
        if (brokenAt.has(tutorial.id) && index >= brokenAt.get(tutorial.id)) {
          step.note(`${tutorial.id}/${tutorial.tasks[index].id}: not walked: ${broken.get(tutorial.id)} (it failed by its own name)`)
          break
        }
        const inHand = await taskInHand(page, tutorial.id, tutorial.tasks[index].id, LIMITS.opens)
        await rests(page)
        const now = await look(page)
        step.expect(`${tutorial.id}/${tutorial.tasks[index].id}: is not done before its keys`, now?.state ?? 'nothing', inHand && now?.state?.task === tutorial.tasks[index].id)
        const quiet = named('', true)
        const did = inHand && (await doTask(walk, page, tutorial, index, quiet, false))
        step.expect(`${tutorial.id}/${tutorial.tasks[index].id}: its keys do it`, quiet.rows[0]?.seen ?? 'not reached', did === true)
      }
      noErrors(step.expect, page)
      await closeAll()
    }
  })
  step.done('a browser that remembers other switches opens every tutorial as a fresh one does')
}

/** `escape-is-the-stage's`: Escape does what the stage has for it first, and leaves nothing by itself. */
async function escapeIsTheStages(walk) {
  const { named, guarded, newContext, first, noErrors } = walk
  const step = named("escape-is-the-stage's")
  await guarded(step, async () => {
    const page = await openAt(walk, step, await newContext(), first)
    await rests(page)
    await pressCommand(page, COMMANDS.box)
    const inHand = await holds(page, () => window.__arch3d.useUI.getState().tool !== 'select')
    await page.keyboard.press('Escape')
    const down = await holds(page, () => window.__arch3d.useUI.getState().tool === 'select')
    step.expect('with a box in hand, Escape puts the tool down', { inHand, tool: (await look(page))?.ui.tool }, inHand && down)
    await pressCommand(page, COMMANDS.next)
    const marked = await holds(page, () => window.__arch3d.useUI.getState().selection.nodeIds.length === 1)
    await page.keyboard.press('Escape')
    const cleared = await holds(page, () => window.__arch3d.useUI.getState().selection.nodeIds.length === 0)
    step.expect('with a selection, Escape clears it', { marked, selected: (await look(page))?.ui.selected }, marked && cleared)
    await page.keyboard.press('Escape')
    const onLeave = await holds(page, keyboardOnButton, 'leave', 1500)
    const seen = await look(page)
    step.expect('with nothing, Escape moves the keyboard to "Leave" and the card says so', { keyboard: seen?.keyboard, on: seen?.card?.keyboardOn, card: seen?.card?.text }, onLeave && /Enter leaves the tutorial/.test(seen?.card?.text ?? ''), 'the keyboard on "Leave"; "Enter leaves the tutorial. Esc goes back to the drawing."')
    await page.keyboard.press('Escape')
    const back = await holds(page, (card) => !document.querySelector(card)?.contains(document.activeElement), HOOKS.card, 1500)
    const after = await look(page)
    step.expect('Escape again: the keyboard is on the stage and the tutorial still runs', { keyboard: after?.keyboard, state: after?.state }, onLeave && back && after?.state?.phase === 'task')
    step.expect('the tutorial still runs after the four presses', after?.state ?? 'nothing', after?.state?.phase === 'task' && after.state.tutorial === first.id)
    noErrors(step.expect, page)
  })
  step.done('Escape stays the stage\'s, and leaves nothing by itself')
}

/**
 * "Do it for me" pressed at every task of a tutorial, on its page at its first task. At every task two things
 * are held, each by its own name: that the keyboard comes to the button by the key of the list, and what the
 * press then did. Answers whether it came to the end, and the drawing as each task begins and at the end.
 */
async function doneForMeAtEveryTask(step, page, tutorial) {
  const begins = []
  let going = true
  for (let index = 0; going && index < tutorial.tasks.length; index++) {
    const task = tutorial.tasks[index]
    const next = tutorial.tasks[index + 1] ?? null
    const label = `${tutorial.id}/${task.id}`
    if (!(await taskInHand(page, tutorial.id, task.id, LIMITS.opens))) {
      step.expect(`${label}: is in hand`, (await look(page))?.state ?? 'nothing', false, `task ${task.id} in hand`)
      going = false
      break
    }
    await rests(page)
    begins[index] = drawingOf(await look(page))
    const way = await toCardButton(page, 'doIt')
    step.expect(`${label}: the keyboard reaches "Do it for me" by the key of the list`, sayWay(way), way.there && way.byKey, 'the key moves the keyboard into the card, Tab moves it to the button')
    if (!way.there) {
      step.note(`${label}: "Do it for me" was not pressed: the keyboard did not come to it; the tasks after it are not walked`)
      going = false
      break
    }
    await page.keyboard.press('Enter')
    going = await taskInHand(page, tutorial.id, next ? next.id : null)
    const after = going ? null : await look(page)
    step.expect(`${label}: "Do it for me" does it`, going ? (next ? `the task ${next.id} is in hand` : 'the tutorial ended') : { state: after?.state ?? 'nothing', card: after?.card?.note ?? null, shapes: after?.doc.shapes }, going, next ? `the task ${next.id} in hand` : 'the tutorial ended')
  }
  if (going) await rests(page)
  const end = await look(page)
  begins[tutorial.tasks.length] = drawingOf(end)
  const ended = going && end?.state?.ended === true
  step.expect('"Do it for me" at every task comes to the end', end?.state ?? 'nothing', ended)
  return { ended, begins }
}

/**
 * The same end as by keys: a drawing at a tutorial's end held against the end its keys come to (as the
 * tutorial's own walk left it in this pass, else walked here). Where that walk failed by its own name, one line
 * says that the two are not held against each other.
 */
async function sameEndAsByKeys(walk, step, tutorial, drawing) {
  const text = 'the end is the same as by keys (the shapes, the connectors, what is marked, flat or 3D)'
  try {
    const byKeys = await endByKeys(walk, step, tutorial)
    step.expect(text, drawing, alike(drawing, byKeys), byKeys)
  } catch (error) {
    if (error.known) step.note(`the end is not held against the end by keys: ${error.known}`)
    else step.expect(text, error.message, false, 'the end by its keys, to hold this one against')
  }
}

/**
 * Once from a state begun otherwise: at the task `at`, which follows one whose keys mark ONE shape, another
 * shape is marked in the place of that one, and "Do it for me" must end as it does from the task's own
 * beginning. Then "Back" twice: the drawing is as the task two before begins. `begins`: the drawing as each
 * task begins, from "Do it for me" at every task.
 */
async function begunOtherwise(walk, step, tutorial, at, begins) {
  const { newContext, closeAll, noErrors } = walk
  await closeAll()
  const task = tutorial.tasks[at]
  const next = tutorial.tasks[at + 1] ?? null
  const label = `${tutorial.id}/${task.id}`
  const marked = String([tutorial.tasks[at - 1].keys[0].select].flat()[0])
  const other = await openAt(walk, step, await newContext(), tutorial, at + 1)
  await rests(other)
  const anotherIs = (name) => {
    const { useUI, useDoc } = window.__arch3d
    const { nodeIds, edgeIds } = useUI.getState().selection
    return edgeIds.length === 0 && nodeIds.length === 1 && (useDoc.getState().doc.nodes[nodeIds[0]]?.label ?? '').trim().toLowerCase() !== name.trim().toLowerCase()
  }
  for (let presses = 0; presses < (begins[at]?.shapes.length ?? 2) && !(await holds(other, anotherIs, marked, 400)); presses++) await pressCommand(other, COMMANDS.next)
  const otherwise = await look(other)
  const isOtherwise = (await holds(other, anotherIs, marked, 400)) && otherwise?.state?.task === task.id
  step.expect(`${label}: begun otherwise: another shape is marked in the place of ${marked}, and the task is still in hand`, { selected: otherwise?.ui.selected, task: otherwise?.state?.task }, isOtherwise, `one shape that is not ${marked} marked; the task ${task.id} in hand`)
  const way = await toCardButton(other, 'doIt')
  if (way.there) await other.keyboard.press('Enter')
  const came = way.there && (await taskInHand(other, tutorial.id, next ? next.id : null))
  if (came) await rests(other)
  const after = await look(other)
  step.expect(`${label}: begun otherwise, "Do it for me" ends as it does from the task's own beginning`, came ? drawingOf(after) : { keyboard: sayWay(way), state: after?.state ?? 'nothing', ...drawingOf(after) }, came && alike(drawingOf(after), begins[at + 1]), begins[at + 1])
  // Then "Back" twice: the task two before is in hand, and the drawing is as that task begins.
  if (came && next !== null && at >= 1) {
    const target = tutorial.tasks[at - 1]
    let backs = 0
    let stopped = null
    for (; backs < 2 && stopped === null; backs++) {
      const back = await toCardButton(other, 'taskBack')
      if (!back.there) stopped = `the keyboard did not come to "Back": ${sayWay(back)}`
      else {
        await other.keyboard.press('Enter')
        if (!(await taskInHand(other, tutorial.id, tutorial.tasks[at - backs].id))) stopped = `"Back" at ${tutorial.tasks[at + 1 - backs].id} did not bring the task ${tutorial.tasks[at - backs].id} into hand`
      }
    }
    if (stopped === null) await rests(other)
    const now = await look(other)
    step.expect(`${tutorial.id}/${target.id}: "Back" twice from ${next.id}: the drawing is as that task begins`, stopped ?? { task: now?.state?.task, ...drawingOf(now) }, stopped === null && now?.state?.task === target.id && alike(drawingOf(now), begins[at - 1]), { task: target.id, ...begins[at - 1] })
  }
  noErrors(step.expect, other)
}

/** `do-it-for-me`: the card's button at every task comes to the same end as the keys, also from a state begun otherwise. */
async function doItForMe(walk) {
  const { named, guarded, newContext, first, noErrors } = walk
  const step = named('do-it-for-me')
  await guarded(step, async () => {
    const page = await openAt(walk, step, await newContext(), first)
    await rests(page)
    const seen = await look(page)
    const offered = !!seen?.card?.buttons.some((button) => button.text === 'Do it for me')
    step.expect('the card offers "Do it for me"', seen?.card?.buttons.map((button) => button.text) ?? 'no card', offered)
    if (!offered) return
    const { ended, begins } = await doneForMeAtEveryTask(step, page, first)
    noErrors(step.expect, page)
    if (ended) await sameEndAsByKeys(walk, step, first, begins[first.tasks.length])
    // Once from a state begun otherwise, at the first task that follows one whose keys mark ONE shape (the table
    // says which; nothing of a lesson is written here).
    const marksOne = (task) => task.keys.length === 1 && 'select' in task.keys[0] && [task.keys[0].select].flat().length === 1
    const at = first.tasks.findIndex((task, index) => index > 0 && marksOne(first.tasks[index - 1]) && task.keys.length > 0)
    if (at < 0) step.note(`no task of ${first.id} follows one that marks a single shape: a state begun otherwise and "Back" twice are not walked`)
    else if (!ended || !begins[at + 1]) step.note('a state begun otherwise and "Back" twice are not walked: "Do it for me" did not come that far above')
    else await begunOtherwise(walk, step, first, at, begins)
  })
  step.done('"Do it for me" carries every task out')
}

/**
 * The offer card of a first run, on a page at `?tutorial=offer`: one card over the first-run example, the
 * keyboard not in it, room under it, and offered once. Answers whether the one card is there.
 */
async function theOfferCard(step, page) {
  await holds(page, () => document.querySelector('.app__stage canvas') !== null)
  const seen = await look(page)
  step.expect('the reference in AI factory, Build, 3D, as a first run opens it', { drawing: seen?.doc.name, interface: seen?.ui.app, view: seen?.ui.view, mode: seen?.ui.mode }, seen?.doc.name === REFERENCE && seen.ui.app === 'factory' && seen.ui.view === 'build' && seen.ui.mode === '3d')
  // The card is a part of the app that loads when it is due: waited for, then counted.
  await cardComes(page, BEGINS.newcomer)
  const cards = await offersOnStage(page)
  step.expect('one offer card, "Tutorials" over the first tutorial', cards.length === 0 ? 'no such card on the stage' : cards, cards.length === 1 && BEGINS.newcomer.test(cards[0]))
  if (cards.length !== 1) return false
  // The keyboard is not in it: the key that plays the scenario plays at once.
  const before = await look(page)
  const inOffer = await page.evaluate((card) => !!document.activeElement?.closest(card), HOOKS.offer)
  const play = await pressCommand(page, COMMANDS.play)
  const plays = await holds(page, () => window.__arch3d.factory.useRun.getState().playing === true, null, LIMITS.small)
  step.expect('the keyboard is not in it: the key of "Play" plays at once', { keyboard: inOffer ? 'in the offer card' : (before?.keyboard ?? 'nothing'), pressed: play ?? 'no key', playing: plays }, !inOffer && play !== null && plays, 'the keyboard outside the card; the scenario plays')
  // The card makes room for itself over the first-run example: the view backs off a moment after the card is
  // there, and then no shape of the reference lies under it.
  const room = await roomUnder(page, HOOKS.offer)
  step.expect('the card lies over no shape of the reference, once the view has come to rest', room, room.card !== null && room.shapes > 0 && room.under === 0, 'the card on the stage, the reference on it, and no shape of it under the card')
  // As the card appeared the address stopped asking for it, and the browser remembers that it was offered:
  // that is why the way back and a reload bring no offer again, to a person as to a script.
  const kept = await page.evaluate((key) => window.localStorage.getItem(key), KEPT.tutorials)
  let offered = null
  try {
    offered = JSON.parse(kept ?? 'null')?.offered ?? null
  } catch {
    offered = null
  }
  const asks = await page.evaluate(() => new URLSearchParams(window.location.search).get('tutorial'))
  step.expect('as the card appears the address no longer asks for it, and the browser remembers that it was offered', { address: asks === null ? 'no tutorial in it' : `tutorial=${asks}`, [KEPT.tutorials]: kept ?? 'nothing' }, asks === null && offered === true)
  return true
}

/**
 * From the offer card: "Start First steps" moves THIS page to the tutorial; at its end "Back to where I was" brings
 * the first run back with no offer, and so does a reload.
 */
async function fromTheOfferAndBack(walk, step, context, page) {
  const { first, broken, brokenAt } = walk
  const from = await page.evaluate(() => window.location.href)
  if (!first) {
    step.note('the list has no tutorial: the button, the way back and the reload are not walked')
    return
  }
  // "Start First steps": the keyboard comes to it from bar to bar, Enter, and THIS page goes to the tutorial.
  const there = await byBars(page, HOOKS.offer, 'start')
  const tabs = context.pages().length
  if (there) await page.keyboard.press('Enter')
  const started = there && (await holds(page, (id) => new URLSearchParams(window.location.search).get('tutorial') === id, first.id, LIMITS.opens)) && (await appIsUp(page)) && (await taskInHand(page, first.id, first.tasks[0].id, LIMITS.opens))
  const moved = await look(page)
  step.expect('"Start First steps" moves this page', there ? { address: moved?.address, tutorial: moved?.state?.tutorial, task: moved?.state?.number, pages: context.pages().length } : `the keyboard did not come to the button: it is on ${moved?.keyboard}`, started === true && context.pages().length === tabs, `this page at ?tutorial=${first.id}, its first task in hand, and no other page`)
  if (started !== true) return
  // To its end by its keys, then "Back to where I was".
  if (brokenAt.has(first.id)) {
    step.note(`the way back and the reload are not walked: ${broken.get(first.id)} (it failed by its own name)`)
    return
  }
  const end = await toItsEnd(walk, page, first)
  const back = end.finished && (await byBars(page, HOOKS.card, 'back'))
  const atEnd = await look(page)
  step.expect('at its end the card offers "Back to where I was", and the keyboard reaches it', end.finished ? (atEnd?.card?.buttons.map((button) => button.text) ?? 'no card') : end.why, back === true, 'the button "Back to where I was", with the keyboard on it')
  if (back !== true) return
  /** The page as a first run has it, with no offer and nothing of a tutorial: read once the app is up again. */
  const firstRun = async (label, expected) => {
    const up = (await holds(page, (address) => window.location.href === address && !!window.__arch3d?.bridge?.root && typeof window.__arch3d.tutorials?.offer === 'function', expected, LIMITS.opens)) && (await appIsUp(page))
    // The drawing of a first run on the stage, and two frames more: an offer that were due would be decided by then.
    await holds(page, (name) => document.querySelector('.app__stage canvas') !== null && window.__arch3d.useDoc.getState().doc.name === name, REFERENCE)
    await twoFrames(page)
    const seen = await look(page)
    const due = up ? await page.evaluate(() => window.__arch3d.tutorials.offer()) : 'the page did not come up'
    const offers = up ? await offersOnStage(page) : []
    step.expect(label, { address: seen ? (seen.address || 'no option at all') : 'nothing', drawing: seen?.doc.name, interface: seen?.ui.app, view: seen?.ui.view, mode: seen?.ui.mode, offer: due, cards: offers, tutorial: seen?.state?.phase }, up && seen?.doc.name === REFERENCE && seen.ui.app === 'factory' && seen.ui.view === 'build' && seen.ui.mode === '3d' && !/tutorial/.test(seen.address) && due === null && offers.length === 0 && seen.card === null && seen.state?.phase === 'none', 'the reference in AI factory, Build, 3D; no tutorial in the address; offer() answers null; no offer card and no card of a tutorial')
  }
  await page.keyboard.press('Enter')
  await firstRun('"Back to where I was": the reference, and no offer', from)
  await page.reload({ timeout: BOOT_TIMEOUT }).catch(() => {})
  await firstRun('a reload: no offer', from)
}

/** `offer`: a browser that never ran the app is offered the first tutorial, once, over the first-run example. */
async function offer(walk) {
  const { named, guarded, newContext, open, noErrors } = walk
  const step = named('offer')
  await guarded(step, async () => {
    const context = await newContext()
    const page = await open(context, '/?tutorial=offer')
    if (!page) throw new Error('the page did not come up')
    if (await theOfferCard(step, page)) await fromTheOfferAndBack(walk, step, context, page)
    noErrors(step.expect, page)
  })
  step.done('a first run is offered the first tutorial')
}

/** `no-offer-for-scripts`: a script that opens a fresh browser meets no offer, no card and nothing of a tutorial. */
async function noOfferForScripts(walk) {
  const { named, guarded, newContext, open, closeAll, noErrors } = walk
  const step = named('no-offer-for-scripts')
  await guarded(step, async () => {
    for (const address of ['/', '/?sample=tiny']) {
      const context = await newContext()
      const page = await open(context, address)
      if (!page) throw new Error(`the page did not come up at ${address}`)
      await holds(page, () => document.querySelector('.app__stage canvas') !== null)
      const seen = await look(page)
      const words = await cardsOnStage(page, BEGINS.offerOrList, '[role="dialog"]')
      step.expect(`at ${address}: no offer, no card, nothing of a tutorial on the page`, { card: seen?.card !== null, rings: seen?.rings, phase: seen?.state?.phase, dialog: seen?.ui.dialog, offers: words }, seen?.card === null && seen.rings === 0 && seen.state?.phase === 'none' && seen.ui.dialog === null && words.length === 0)
      if (address.includes('sample=')) {
        // The walk's own: the theme it chose before the app ran, and the choice its harness keeps so that no flag
        // changes a stage, to the letter. Nothing else may be there: the flags' key with another value is the app's.
        const kept = Object.entries(await storageOf(page)).flatMap(([key, value]) => {
          if (key === KEPT.theme || (key === FLAGS_OFF.key && value === FLAGS_OFF.value)) return []
          return [key === FLAGS_OFF.key ? `${key}: ${value}` : key]
        })
        step.expect("under ?sample= nothing in the browser's storage but what the walk itself put there", kept.length === 0 ? 'nothing but the theme the walk chose and the flags it keeps off' : kept, kept.length === 0)
      }
      noErrors(step.expect, page)
      await closeAll()
    }
  })
  step.done('nothing new stands in the way of a script that opens a fresh browser')
}

/** `the-old-card`: the welcome card of a browser that holds a drawing stands alone, with the keyboard. */
async function theOldCard(walk) {
  const { named, guarded, newContext, open, noErrors } = walk
  const step = named('the-old-card')
  await guarded(step, async () => {
    const context = await newContext({ holding: ownDrawing() })
    const page = await open(context, '/')
    if (!page) throw new Error('the page did not come up')
    await cardComes(page, BEGINS.welcome)
    const cards = await welcomeCard(page)
    const offers = await offersOnStage(page)
    step.expect('exactly one card that begins "AI factory" over the sentence of the views', cards.count, cards.count === 1)
    step.expect(`the focus is on its first button, "Open ${REFERENCE}"`, cards.focus || 'nothing has the keyboard', cards.firstButton && cards.focus.startsWith(`Open ${REFERENCE}`))
    step.expect('no offer beside it', offers.length === 0 ? 'none' : offers, offers.length === 0)
    const seen = await look(page)
    step.expect('nothing of a tutorial on the page', { card: seen?.card !== null, rings: seen?.rings, dialog: seen?.ui.dialog }, seen?.card === null && seen.rings === 0 && seen.ui.dialog === null)
    noErrors(step.expect, page)
  })
  step.done('the welcome card stands alone, with the keyboard, as before')
}

/** `small-window`: at 1024 x 640 the card keeps its place, flat and in 3D, in Build and beside Simulate's card. */
async function smallWindow(walk) {
  const { named, guarded, newContext, first, picture, noErrors } = walk
  const step = named('small-window')
  await guarded(step, async () => {
    const page = await openAt(walk, step, await newContext({ viewport: { width: 1024, height: 640 } }), first, Math.min(3, first.tasks.length))
    const measure = async (label) => {
      await rests(page)
      await cardIsPlaced(page)
      const seen = await look(page)
      const card = seen?.card ?? null
      const over = liesOver(seen)
      step.expect(`${label}: the card inside the stage, over no bar, and over no card but the view's where a shape is in hand, 240 px wide or more, 230 px tall at the most`, card ? { card: round(card.box), wide: Math.round(card.box.width), tall: Math.round(card.box.height), stage: round(seen.stage), over } : 'no card on the page', !!card && within(card.box, seen.stage) && over.length === 0 && card.box.width >= 240 && card.box.height <= 230)
      if (seen?.legend) step.expect(`${label}: the legend 64 px or more, or all it has to say`, { tall: Math.round(seen.legend.height), whole: seen.legend.whole }, seen.legend.height >= 64 || seen.legend.whole)
      else step.note(`${label}: no legend on the stage`)
    }
    /** One more measure, of the page as a command leaves it. Where the command does not bring the page there, that fails by its name and the measure is not made. */
    const measureAfter = async (command, what, stands, label) => {
      const how = await pressCommand(page, command)
      const there = how !== null && (await holds(page, ([mode, view]) => (mode === null || window.__arch3d.useUI.getState().viewMode === mode) && (view === null || window.__arch3d.useUI.getState().factoryView === view), [stands.mode ?? null, stands.view ?? null]))
      const now = there ? null : (await look(page))?.ui
      step.expect(`${what}, by its command`, there ? how : `${how ?? 'the page gives no key for it and the palette has no row'}; the page is ${now?.mode ?? 'nowhere'}, in ${now?.view ?? 'no view'}`, there)
      if (there) await measure(label)
      return there
    }
    await measure('flat, in Build')
    await measureAfter(COMMANDS.spatial, 'the stage turns to 3D', { mode: '3d' }, 'in 3D, in Build')
    const inSimulate = await measureAfter(COMMANDS.view(SIMULATE), 'the view Simulate opens', { view: SIMULATE }, 'in 3D, with the view Simulate open')
    if (inSimulate) await measureAfter(COMMANDS.flat, 'the stage turns flat again', { mode: '2d' }, 'flat, with the view Simulate open')
    step.expect('the tutorial still runs', (await look(page))?.state ?? 'nothing', (await look(page))?.state?.tutorial === first.id)
    await picture(page, 'small-window')
    noErrors(step.expect, page)
  })
  step.done('the card keeps its place in a window of 1024 x 640')
}

/** How long the interface stays away in `hidden`, as a person leaves it: what a card does as it comes back shows only after a real stay. */
const STAYS_AWAY = 1500

/** `hidden`: nothing of the tutorial shows while the interface is away, and the card comes back where it was, drawn once; with less motion asked for too. */
async function hidden(walk) {
  const { named, guarded, newContext, first, noErrors } = walk
  const step = named('hidden')
  await guarded(step, async () => {
    const running = (now) => now?.state?.tutorial === first.id && now.state.phase === 'task'
    /** On a page at the first task the interface goes away and comes back, both ways. `asked`: what is said before each expectation's name. */
    const awayAndBack = async (page, asked = '') => {
      /** While the interface is away: no card, no ring, and the engine still answers. */
      const gone = async (label, away) => {
        const none = await holds(page, ([card, ring]) => document.querySelector(card) === null && document.querySelector(ring) === null, [HOOKS.card, HOOKS.ring], LIMITS.small)
        const now = await look(page)
        step.expect(`${label}: nothing of the tutorial is on the page, and state() still answers`, { away, card: now?.card !== null, ring: now?.ring !== null, state: now?.state ?? 'nothing' }, away && none && running(now) && now.state.ring === false, 'no card and no ring; state() says the tutorial at a task, with no ring drawn')
      }
      await rests(page)
      await cardIsPlaced(page)
      const was = await look(page)
      if (!was?.card) throw new Error(`${asked}no card on the page at the first task`)
      /** And once it is back: the card where it was, with a ring; and drawn nowhere else on its way there, at any frame since the watch began. */
      const back = async (label) => {
        const there = await holds(page, ([card, ring]) => document.querySelector(card) !== null && document.querySelector(ring) !== null, [HOOKS.placedCard, HOOKS.ring], LIMITS.small)
        await rests(page)
        // And the card, as before the step's first look: one that came back off its place glides to it a moment later.
        await cardIsPlaced(page)
        const now = await look(page)
        const same = !!now?.card && Math.abs(now.card.box.left - was.card.box.left) <= 1 && Math.abs(now.card.box.top - was.card.box.top) <= 1 && Math.abs(now.card.box.width - was.card.box.width) <= 1
        const drawn = await cardDrawnAt(page)
        const stood = `${Math.round(was.card.box.left)},${Math.round(was.card.box.top)}`
        step.expect(`${asked}${label}: the card is drawn once, where it was, and nowhere else on its way`, drawn.length > 0 ? `drawn at ${drawn.join(', then at ')}` : 'drawn nowhere', drawn.length === 1 && drawn[0] === stood, `drawn at ${stood}`)
        step.expect(`${asked}${label}: the card is back where it was, and the ring with it`, now?.card ? `the card ${round(now.card.box)}; it was ${round(was.card.box)}; the page says ring ${now.state?.ring}` : 'no card on the page', there && same && running(now) && now.state.ring === true, `the card ${round(was.card.box)}, a ring, the tutorial at a task`)
      }
      // Present, then Escape.
      const present = await pressCommand(page, COMMANDS.present)
      await gone(`${asked}presenting (${present ?? 'no key and no palette'})`, await holds(page, () => window.__arch3d.useUI.getState().presenting === true))
      await page.waitForTimeout(STAYS_AWAY)
      await watchCardDrawn(page)
      await page.keyboard.press('Escape')
      await holds(page, () => window.__arch3d.useUI.getState().presenting === false)
      await back('after Escape')
      // The interface hidden, then shown again, by the same key.
      const hide = await pressCommand(page, COMMANDS.chrome)
      await gone(`${asked}the interface hidden (${hide ?? 'no key and no palette'})`, await holds(page, () => window.__arch3d.useUI.getState().showUI === false))
      await page.waitForTimeout(STAYS_AWAY)
      await watchCardDrawn(page)
      await pressCommand(page, COMMANDS.chrome)
      await holds(page, () => window.__arch3d.useUI.getState().showUI === true)
      await back('the interface shown again')
    }
    const page = await openAt(walk, step, await newContext(), first)
    await awayAndBack(page)
    // With less motion the app's sheet lets every change of the page land two frames late (a transition of a
    // hundredth of a millisecond still begins where the thing stood): the card waits for the page all the same.
    const still = await openAt(walk, step, await newContext({ lessMotion: true }), first)
    await awayAndBack(still, 'with less motion asked for, ')
    step.note('the export of a picture is not walked yet: nothing here holds that the picture has no card and no ring in it')
    noErrors(step.expect, page, still)
  })
  step.done('nothing of the tutorial shows while the interface is away, and the card comes back where it was, drawn once, with less motion asked for too')
}

/** `single-keys-off`: with single-key shortcuts off the card prints what works, and pressing it finishes the tutorial. */
async function singleKeysOff(walk) {
  const { named, guarded, newContext, first, noErrors } = walk
  const step = named('single-keys-off')
  await guarded(step, async () => {
    // A person's own choice, kept by the browser, and a practice session keeps to it.
    const page = await openAt(walk, step, await newContext({ holding: { [KEPT.singleKeys]: 'off' } }), first)
    // The table as THIS page prints it: with single keys off a sentence names another key, or the palette's way.
    const off = (await page.evaluate(() => window.__arch3d.tutorials.list())).find((tutorial) => tutorial.id === first.id)
    // What the switch took away, read from the page: of the commands the tasks run, the keys that no longer work.
    const runs = [...new Set(off.tasks.flatMap((task) => task.keys.filter((act) => 'run' in act).map((act) => act.run)))]
    const keys = await page.evaluate((ids) => ids.map((id) => ({ id, all: window.__arch3d.allCommands().find((one) => one.id === id)?.keys ?? [], work: window.__arch3d.tutorials.keysFor(id) })), runs)
    const lost = keys.filter((one) => one.work.length < one.all.length)
    const single = keys.flatMap((one) => one.work).filter((chord) => chord.length === 1)
    step.expect('single-key shortcuts are off in the tutorial\'s page', lost.length > 0 ? `${plural(lost.length, 'command')} of its tasks lost a key: ${lost.map((one) => `${one.id} (${one.all.join(', ')} → ${one.work.join(', ') || 'no key'})`).join('; ')}` : { keys, kept: await page.evaluate((key) => window.localStorage.getItem(key), KEPT.singleKeys) }, lost.length > 0 && single.length === 0, 'a key of one character works for no command of its tasks')
    let going = true
    for (let index = 0; going && index < off.tasks.length; index++) {
      const task = off.tasks[index]
      const label = `${off.id}/${task.id}`
      if (!(await taskInHand(page, off.id, task.id, index === 0 ? LIMITS.opens : LIMITS.small))) {
        step.expect(`${label}: is in hand`, (await look(page))?.state ?? 'nothing', false, `task ${task.id} in hand`)
        going = false
        break
      }
      await rests(page)
      const card = (await look(page))?.card ?? null
      const printed = card ? cardText(card.say) : ''
      // For each command the task runs: a key that works now, or the palette's way (the command's title, in quotes).
      const ways = []
      let prints = card !== null && saysTheSame(card.say, task.say)
      for (const command of task.keys.filter((act) => 'run' in act).map((act) => act.run)) {
        const work = await keysFor(page, command)
        if (work.length > 0) {
          ways.push(`${command}: the key ${work[0]}`)
          continue
        }
        const title = await titleOf(page, command)
        const says = title !== null && printed.includes(`“${title}”`)
        ways.push(`${command}: no key works; the card ${says ? 'says' : 'does not say'} the palette's way, “${title}”`)
        prints &&= says
      }
      step.expect(`${label}: the card prints a key that works, or the palette's way`, { card: printed || 'no card on the page', ways }, prints, task.say)
      const quiet = named('', true)
      going = await doTask(walk, page, off, index, quiet, false)
      step.expect(`${label}: pressing what the card prints does it`, quiet.rows[0]?.seen ?? 'not reached', going)
    }
    const end = await look(page)
    step.expect('pressing what the card prints, the tutorial is finished', end?.state ?? 'nothing', going && end?.state?.ended === true)
    noErrors(step.expect, page)
  })
  step.done('with single-key shortcuts off the card prints what works, and pressing it finishes the tutorial')
}

/** `basic-untouched`: Basic shows the two doors of the tutorials and nothing else of them. */
async function basicUntouched(walk) {
  const { named, guarded, newContext, open, noErrors } = walk
  const step = named('basic-untouched')
  await guarded(step, async () => {
    const context = await newContext()
    const page = await open(context, '/?app=basic&sample=tiny')
    if (!page) throw new Error('the page did not come up')
    await holds(page, () => document.querySelector('.app__stage canvas') !== null)
    const seen = await look(page)
    const offers = await offersOnStage(page)
    step.expect('Basic: no card, no ring, no offer', { interface: seen?.ui.app, card: seen?.card !== null, rings: seen?.rings, offers }, seen?.ui.app === 'basic' && seen.card === null && seen.rings === 0 && offers.length === 0)
    const button = await page.evaluate((id) => [...document.querySelectorAll(`.app__top button[data-command="${id}"]`)].filter((el) => el.getBoundingClientRect().width > 0).length, COMMANDS.list)
    step.expect("the top bar has the tutorials' button", button, button === 1)
    const help = await toMenuRow(page, 'Help', null)
    step.expect('Help has "Tutorials" first', help ?? 'the Help menu did not open by the keyboard', help !== null && (help[0] ?? '').startsWith('Tutorials'))
    await closeMenus(page)
    step.note("the menus' other rows are not held against a list: this step holds none yet")
    noErrors(step.expect, page)
  })
  step.done('Basic shows the two doors and nothing else of a tutorial')
}

/**
 * `close`: "Close this tab", at ONE end. It has no page of its own: the lessons' walk hands it the page of the
 * last tutorial it carried out, at that tutorial's end.
 */
export async function closeThisTab(walk, page) {
  const { named } = walk
  const close = named('close')
  const there = await toEndButton(page, 'close')
  close.expect('the keyboard reaches "Close this tab"', there ? 'the keyboard is on it' : say((await look(page))?.card?.buttons ?? 'no card'), there)
  if (there) {
    const closing = page.waitForEvent('close', { timeout: LIMITS.small }).then(() => true, () => false)
    await page.keyboard.press('Enter')
    const closed = await closing
    const says = closed ? '' : ((await look(page))?.card?.text ?? '')
    close.expect('the page closes, or the card says that the tab can be closed', closed ? 'the page closed' : says, closed || says.includes('You can close this tab.'))
  }
  close.done('the tab is closed at the end')
}

/** A step that is walked on the first tutorial of the list: where the list has none there is nothing to walk. */
const onTheFirst = (step) => (walk) => (walk.first ? step(walk) : Promise.resolve())
const tabAndBrowser = onTheFirst(safeOwnTabAndBrowser)

/**
 * The steps beside the lessons that have a visit of their own, by their names, in the order they are walked.
 * Two names that are one visit of the app share one function, which is walked once.
 */
const STEP_TABLE = {
  'safe-own-tab': tabAndBrowser,
  'safe-browser': tabAndBrowser,
  'ends-with-the-session': onTheFirst(endsWithTheSession),
  'remembered-otherwise': rememberedOtherwise,
  'left-and-taken-up': onTheFirst(leftAndTakenUp),
  "escape-is-the-stage's": onTheFirst(escapeIsTheStages),
  'do-it-for-me': onTheFirst(doItForMe),
  offer,
  'no-offer-for-scripts': noOfferForScripts,
  'the-old-card': theOldCard,
  'small-window': onTheFirst(smallWindow),
  'card-beside-ring': cardBesideRing,
  hidden: onTheFirst(hidden),
  'single-keys-off': onTheFirst(singleKeysOff),
  'basic-untouched': basicUntouched,
}

/** The names of the steps, which `--only` takes beside the ids of tutorials: the table's, and `close`, which the lessons' walk carries out at an end. */
export const STEPS = [...Object.keys(STEP_TABLE), 'close']

/** Walks the steps of the table that are asked for, each function once, in the table's order. */
export async function walkSteps(walk) {
  const walked = new Set()
  for (const [name, step] of Object.entries(STEP_TABLE)) {
    if (!walk.asked(name) || walked.has(step)) continue
    walked.add(step)
    await step(walk)
  }
}
