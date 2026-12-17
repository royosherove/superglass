import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { runSays } from '../src/factory/words/leanLines.ts'
import { chordOf, openApp, settled, shapeOnPage, viewAtRest } from './helpers.ts'
import { PLAY_KEY, pressChord } from './keys.ts'

/*
 * THE RUN BAR BY THE KEYBOARD ALONE, in Observe of the simple interface on the factory example at 1280 x 720.
 * A person presses the key that goes round the parts of the window until the keyboard is among the bars on the
 * drawing: it lands on Play of the run bar, with the ring drawn. Inside the bar Left and Right go from button to
 * button, Tab goes on to the time line and then to the controls after it, and Esc gives the keyboard back to the
 * drawing, where Space plays and pauses again. The road is walked with nothing selected, with a shape selected
 * (the bar over the shape is reached from Play by Tab), with the watch window open at a breakpoint (one more
 * press of the round goes into the window) and in 3D. Every key is read from the list of commands or is Tab, Esc,
 * Space or an arrow. With the keyboard on the time line Space pauses the run and plays it on, as it does on the
 * drawing: the keyboard stays on the time line and the arrows still move along the run. A screen reader is told
 * by the status region that the scenario plays, that it is paused, and that it is at the end when the run has
 * played out.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const observe = (mode: '2d' | '3d') => `shell=lean&sample=ai-software-factory&mode=${mode}&view=observe`
const PLACE = '[data-testid="lean-place"]'
const SAYS = `${PLACE} .lean-place__says`
/** The bars, cards and windows that lie on the drawing. */
const BARS = '.app__overlay'
const RUN_BAR = '[data-testid="playback-bar"]'
const TIME_LINE = `${RUN_BAR} [role="slider"]`
const WATCH_WINDOW = '.watch-window'
/** The bar over a selected shape. */
const SHAPE_BAR = '[data-testid="selection-toolbar"]'
const STOP_CHIP = `${PLACE} [data-testid="lean-chip-stop"]`
const REGION = '[data-testid="stage-status"]'
/** What the region tells a screen reader of a run: that it plays, that it was paused, that it has played out. */
const PLAYING = 'Scenario playing'
const PAUSED = 'Scenario paused'
const AT_THE_END = 'Scenario at the end'
/** The commands, by their ids: the round of the parts of the window and the same round backwards, Play, a faster run, a breakpoint, the watch window. */
const ROUND = 'focus.next'
const ROUND_BACK = 'focus.previous'
const PLAY = 'run.toggle'
const FASTER = 'run.faster'
const BREAKPOINT = 'debug.breakpoint'
const WATCH = 'debug.watch'
/** The toolbar of the run bar that holds Play, and its buttons. */
const PLAY_TOOLBAR = `${RUN_BAR} [role="toolbar"]:has([data-command="${PLAY}"])`
const SHAPE = 'Review agent'
/** The name of the place, as the line of the simple interface says it before how the run stands. */
const OBSERVE = 'Observe'
/** The most presses of the round until the keyboard is among the bars, and of Tab from there to the run bar. */
const MOST_ROUNDS = 12
const MOST_TABS = 40
/** Frames given to a thing that may not happen at all, before it is written down as it stands. */
const A_WHILE = 300

/** So many presses of a key, as a sentence says it. */
const pressesOf = (count: number, key: string) => `${count} ${count === 1 ? 'press' : 'presses'} of ${key}`
/** What is written down beside a case: one plain sentence each. */
const note = (sentence: string) => test.info().annotations.push({ type: 'what the keyboard met', description: sentence })

/** Observe of the simple interface on the example, its run whole and its view at rest. */
async function opened(page: Page, mode: '2d' | '3d'): Promise<string[]> {
  const errors = await openApp(page, observe(mode))
  await page.waitForFunction(() => {
    const ids = (window.__app.allCommands() as Array<{ id: string }>).map((command) => command.id)
    return ['build.', 'story.', 'simulate.', 'observe.', 'bottleneck.'].every((view) => ids.some((id) => id.startsWith(view)))
  })
  await page.waitForFunction(
    () => {
      const run = window.__app.factory.useRun.getState()
      return run.status === 'ready' && run.run !== null
    },
    null,
    { timeout: 100_000 },
  )
  await viewAtRest(page)
  await expect(page.locator(PLACE)).toBeVisible()
  return errors
}

interface RunNow {
  playing: boolean
  time: number
  ended: number
}
const runNow = (page: Page): Promise<RunNow> =>
  page.evaluate(() => {
    const { run, playing, time } = window.__app.factory.useRun.getState()
    return { playing, time: Math.round(time), ended: run?.ended ?? 0 }
  })
const runPlays = (page: Page, plays: boolean) => page.waitForFunction((wanted) => window.__app.factory.useRun.getState().playing === wanted, plays)
const selected = (page: Page): Promise<string[]> => page.evaluate(() => window.__app.useUI.getState().selection.nodeIds as string[])
const select = (page: Page, ids: string[]) => page.evaluate((nodeIds) => window.__app.useUI.getState().select({ nodeIds, edgeIds: [] }), ids)
const shapeCalled = (page: Page, label: string): Promise<string> =>
  page.evaluate((name) => (Object.values(window.__app.useDoc.getState().doc.nodes) as Array<{ id: string; label: string }>).find((shape) => shape.label === name)!.id, label)
const runs = (page: Page, command: string): Promise<boolean> => page.evaluate((id) => window.__app.runCommand(id) as boolean, command)

/** The run plays from its start after one press of the key of Play: Observe opens with the run at its end. */
async function played(page: Page): Promise<void> {
  await page.keyboard.press(PLAY_KEY)
  await runPlays(page, true)
}

/** Where the keyboard is: on the drawing, or on a control, with what the page says of it. */
interface Stop {
  drawing: boolean
  /** Which of the page's holders of bars the control stands in, or null outside them. */
  bars: string | null
  runBar: boolean
  command: string | null
  name: string
  /** The toolbar, card or window around the control, by its spoken name. */
  within: string
  ring: boolean
  role: string | null
}
const keyboardIsOn = (page: Page): Promise<Stop> =>
  page.evaluate(
    ([bars, runBar]) => {
      const active = document.activeElement
      if (!(active instanceof HTMLElement) || active === document.body) return { drawing: true, bars: null, runBar: false, command: null, name: 'the drawing', within: '', ring: false, role: null }
      const holders = [...document.querySelectorAll(bars)]
      const holder = active.closest(bars)
      const around = active.parentElement?.closest('[aria-label], [data-testid]')
      const words = active.getAttribute('aria-label') ?? (active as HTMLInputElement).labels?.[0]?.textContent ?? active.textContent ?? ''
      return {
        drawing: false,
        bars: holder === null ? null : `${holder.getAttribute('data-testid') === 'stage-overlay' ? 'the bars of the stage' : 'the bars of the window'} (${holders.indexOf(holder) + 1} of ${holders.length})`,
        runBar: active.closest(runBar) !== null,
        command: active.getAttribute('data-command'),
        name: words.trim().slice(0, 60),
        within: around?.getAttribute('aria-label') ?? around?.getAttribute('data-testid') ?? '',
        ring: active.matches(':focus-visible'),
        role: active.getAttribute('role'),
      }
    },
    [BARS, RUN_BAR] as const,
  )

/** One press of a key that moves the keyboard inside the window, and the page given its two frames. */
async function key(page: Page, name: string): Promise<Stop> {
  await page.keyboard.press(name)
  await settled(page)
  return keyboardIsOn(page)
}

interface Landing {
  presses: number
  /** Every control that the round stopped on, in order: the last is where it landed. */
  road: string[]
  at: Stop
}
/**
 * WHERE THE ROUND LANDS: from the drawing, the key that goes round the parts of the window is pressed until the
 * keyboard is among the bars on the drawing. Each press waits until the keyboard has moved.
 */
async function land(page: Page): Promise<Landing> {
  const round = await chordOf(page, ROUND)
  const road: string[] = []
  let at = await keyboardIsOn(page)
  expect(at.drawing, 'the keyboard starts on the drawing: nothing has it').toBe(true)
  while (road.length < MOST_ROUNDS && at.bars === null) {
    const was = await page.evaluateHandle(() => document.activeElement)
    await pressChord(page, round, 'windows')
    await page.waitForFunction((before) => document.activeElement !== before, was)
    await settled(page)
    at = await keyboardIsOn(page)
    road.push(at.command ?? at.name)
  }
  expect(at.bars, `the key that goes round the parts of the window, pressed ${road.length} times, puts the keyboard among the bars on the drawing; it went by ${road.join(', ')}`).not.toBeNull()
  return { presses: road.length, road, at }
}

interface Tabbed {
  presses: number
  key: 'Tab' | 'Shift+Tab'
}
/** Whether the keyboard is on a control inside a place of the page. */
const keyboardIsIn = (page: Page, where: string): Promise<boolean> => page.evaluate((place) => document.querySelector(place)?.contains(document.activeElement) === true, where)

/** One press of the key of a command that goes round the parts of the window, and where the keyboard is after it. */
async function round(page: Page, command: string): Promise<Stop> {
  await pressChord(page, await chordOf(page, command), 'windows')
  await settled(page)
  return keyboardIsOn(page)
}

/** Tab, or Shift+Tab where the place stands earlier in the page, pressed until the keyboard is inside the place, and counted. */
async function byTab(page: Page, into: string, what: string): Promise<Tabbed> {
  const inside = () => keyboardIsIn(page, into)
  const key = await page.evaluate((place) => (document.querySelector(place)!.compareDocumentPosition(document.activeElement!) & Node.DOCUMENT_POSITION_FOLLOWING ? 'Shift+Tab' : 'Tab'), into)
  let presses = 0
  for (; presses < MOST_TABS && !(await inside()); presses++) {
    await page.keyboard.press(key)
    await settled(page)
  }
  expect(await inside(), `${key}, pressed ${presses} times, puts the keyboard ${what}; it is on ${(await keyboardIsOn(page)).name}`).toBe(true)
  return { presses, key }
}

/** The road of every state: the round until the keyboard is among the bars, where it lands on Play of the run bar with the ring drawn. What it met is written down. */
async function toTheRunBar(page: Page, state: string): Promise<Landing> {
  const landing = await land(page)
  const { at } = landing
  expect([at.command, at.runBar, at.ring], `${state}: the key that goes round the parts of the window lands on Play of the run bar, with the ring drawn; it went by ${landing.road.join(', ')}`).toEqual([PLAY, true, true])
  const tabbed = await byTab(page, RUN_BAR, 'in the run bar')
  const yes = (fact: boolean) => (fact ? 'yes' : 'no')
  note(
    `${state}: ${pressesOf(landing.presses, 'the key that goes round the parts of the window')} put the keyboard on “${at.name}”${at.command ? ` (${at.command})` : ''} in “${at.within}”, ${at.bars}; it went by ${landing.road.join(', ')}. ` +
      `Of the run bar: ${yes(at.runBar)}. Play: ${yes(at.command === PLAY)}. The ring is drawn: ${yes(at.ring)}. ` +
      `To the run bar from there: ${tabbed.presses === 0 ? 'no key more' : pressesOf(tabbed.presses, tabbed.key)}.`,
  )
  return landing
}

/** Esc, with the keyboard on a control of the run bar, gives the keyboard back to the drawing. */
async function givenBack(page: Page, state: string): Promise<void> {
  expect((await keyboardIsOn(page)).runBar, `${state}: the keyboard is on a control of the run bar`).toBe(true)
  expect((await key(page, 'Escape')).drawing, `${state}: Esc gives the keyboard back to the drawing`).toBe(true)
}

test('in Observe of the simple interface the keyboard reaches the run bar without a pointer: the key that goes round the parts of the window, then Left, Right and Tab inside the bar; Esc gives the keyboard back to the drawing and Space pauses the run', async ({ page }) => {
  const errors = await opened(page, '2d')
  await played(page)
  await toTheRunBar(page, 'Nothing selected')

  /** A key pressed inside the bar: the run goes on playing and nothing is selected, as it would be had the key fallen through to the drawing. */
  const inTheBar = async (name: string): Promise<Stop> => {
    const at = await key(page, name)
    expect([(await runNow(page)).playing, await selected(page)], `after ${name} in the run bar the run goes on playing and nothing is selected`).toEqual([true, []])
    return at
  }

  // To Play: by Tab into its toolbar where the keyboard stands elsewhere in the bar, then by the arrows. The buttons of the toolbar are read as they stand.
  const order = await page.locator(`${PLAY_TOOLBAR} [data-command]`).evaluateAll((buttons) => buttons.map((button) => button.getAttribute('data-command')!))
  const play = order.indexOf(PLAY)
  expect([play > 0, play < order.length - 1], `Play has a button before it and one after it in its toolbar: ${order.join(', ')}`).toEqual([true, true])
  const tabbed = await byTab(page, PLAY_TOOLBAR, 'in the toolbar of Play')
  let at = await keyboardIsOn(page)
  const arrow = order.indexOf(at.command ?? '') < play ? 'ArrowRight' : 'ArrowLeft'
  let arrows = 0
  for (; arrows < order.length && at.command !== PLAY; arrows++) at = await inTheBar(arrow)
  expect(at.command, `${pressesOf(arrows, arrow)} put the keyboard on Play`).toBe(PLAY)
  note(`Nothing selected: from where the keyboard came into the run bar, Play is ${tabbed.presses === 0 ? '' : `${pressesOf(tabbed.presses, tabbed.key)} and `}${pressesOf(arrows, arrow)} away. The ring is drawn on Play: ${at.ring ? 'yes' : 'no'}.`)

  expect((await inTheBar('ArrowLeft')).command, 'Left on Play goes to the button before it').toBe(order[play - 1])
  expect((await inTheBar('ArrowRight')).command, 'Right goes back to Play').toBe(PLAY)
  expect((await inTheBar('ArrowRight')).command, 'Right on Play goes to the button after it').toBe(order[play + 1])
  expect((await inTheBar('ArrowLeft')).command, 'Left goes back to Play').toBe(PLAY)

  at = await inTheBar('Tab')
  expect([at.runBar, at.role], 'Tab on Play goes to the time line').toEqual([true, 'slider'])
  at = await inTheBar('Tab')
  const afterTheTimeLine = await page.locator(TIME_LINE).evaluate((line) => !line.contains(document.activeElement) && (line.compareDocumentPosition(document.activeElement!) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0)
  expect([at.runBar, afterTheTimeLine], `Tab on the time line goes to a control of the run bar after it: ${at.name}`).toEqual([true, true])

  await givenBack(page, 'Nothing selected')
  expect((await runNow(page)).playing, 'the run plays on after Esc').toBe(true)
  await page.keyboard.press(PLAY_KEY)
  await runPlays(page, false)
  const paused = await runNow(page)
  expect(paused.time < paused.ended, `with the keyboard back on the drawing one press of ${PLAY_KEY} pauses the run before its end`).toBe(true)
  expect(await selected(page)).toEqual([])

  // The toolbar of Play hands a keyboard that comes into it to the button that was used last: after a press of the pointer on the button after Play the round lands on Play all the same.
  await page.locator(`${PLAY_TOOLBAR} [data-command="${order[play + 1]}"]`).click()
  await settled(page)
  if (!(await keyboardIsOn(page)).drawing) await key(page, 'Escape')
  await toTheRunBar(page, 'After a press of the pointer on the button after Play')
  expect(errors).toEqual([])
})

test('the run bar is reached by the keyboard with a shape selected, with the watch window open and in 3D, and Esc gives the keyboard back each time', async ({ page }) => {
  // The app is opened three times.
  test.slow()

  // A shape selected by a press of the pointer on it, the run playing.
  const errors = await opened(page, '2d')
  const shape = await shapeCalled(page, SHAPE)
  const on = await shapeOnPage(page, shape)
  await page.mouse.move(on.x - 40, on.y - 30, { steps: 3 })
  await page.mouse.move(on.x, on.y, { steps: 5 })
  await page.mouse.down()
  await page.mouse.up()
  await expect.poll(() => selected(page), `a press of the pointer on ${SHAPE} selects it`).toEqual([shape])
  await played(page)
  await toTheRunBar(page, 'A shape selected')
  // The bar over the shape stands before the run bar in the page: Tab reaches it from Play, and comes back.
  const toTheShapeBar = await byTab(page, SHAPE_BAR, 'in the bar over the shape')
  const backToTheRunBar = await byTab(page, RUN_BAR, 'in the run bar')
  note(`A shape selected: from Play the bar over the shape is ${pressesOf(toTheShapeBar.presses, toTheShapeBar.key)} away, and the run bar ${pressesOf(backToTheRunBar.presses, backToTheRunBar.key)} from there.`)
  await givenBack(page, 'A shape selected')
  expect(await selected(page), 'the shape is still selected after Esc').toEqual([shape])

  // The watch window open where the run stopped at a breakpoint on the shape.
  errors.push(...(await opened(page, '2d')))
  await select(page, [await shapeCalled(page, SHAPE)])
  expect(await runs(page, BREAKPOINT), 'the command that sets a breakpoint on the selected shape ran').toBe(true)
  await select(page, [])
  const from = (await runNow(page)).time
  await page.keyboard.press(PLAY_KEY)
  await page.waitForFunction(
    (was) => {
      const run = window.__app.factory.useRun.getState()
      return !run.playing && Math.round(run.time) !== was
    },
    from,
    { timeout: 100_000 },
  )
  await viewAtRest(page)
  await expect(page.locator(STOP_CHIP), 'the run stands at the breakpoint').toBeVisible()
  await runs(page, WATCH)
  await expect(page.locator(WATCH_WINDOW), 'the watch window is open').toBeVisible()
  await settled(page)
  await toTheRunBar(page, 'The watch window open at a breakpoint')
  // The window is the stop after Play: one more press of the round goes into it, and the round backwards comes back to Play.
  const inTheWindow = await round(page, ROUND)
  expect([await keyboardIsIn(page, WATCH_WINDOW), inTheWindow.ring], `from Play one more press of the round puts the keyboard in the watch window, with the ring drawn: it is on ${inTheWindow.name}`).toEqual([true, true])
  const backOnPlay = await round(page, ROUND_BACK)
  expect([backOnPlay.command, backOnPlay.runBar], 'from the watch window the round backwards goes to Play of the run bar').toEqual([PLAY, true])
  await givenBack(page, 'The watch window open at a breakpoint')
  await expect(page.locator(WATCH_WINDOW), 'the watch window still stands after Esc').toBeVisible()

  // Nothing selected in 3D, the run playing.
  errors.push(...(await opened(page, '3d')))
  await played(page)
  await toTheRunBar(page, 'Nothing selected, in 3D')
  await givenBack(page, 'Nothing selected, in 3D')
  expect((await runNow(page)).playing, 'the run plays on after Esc').toBe(true)
  expect(errors).toEqual([])
})

/** Keeps every sentence that the stage's status region is told from here on, in order. */
const watchRegion = (page: Page) =>
  page.evaluate((selector) => {
    const told: string[] = []
    ;(window as unknown as { __told: string[] }).__told = told
    const region = document.querySelector(selector)!
    new MutationObserver(() => told.push(region.textContent ?? '')).observe(region, { childList: true, characterData: true, subtree: true })
  }, REGION)
/** What the region was told since the watch was laid. It ends a sentence that it says twice in a row with a no-break space: the words are trimmed. */
const told = (page: Page): Promise<string[]> => page.evaluate(() => (window as unknown as { __told: string[] }).__told.map((sentence) => sentence.trim()))

/** What the region is told after so many sentences: it is given a while to say one, and may say none. */
async function heardAfter(page: Page, count: number): Promise<string[]> {
  await page.evaluate(
    ([sentences, frames]) =>
      new Promise<void>((done) => {
        let left = frames
        const turn = () => ((window as unknown as { __told: string[] }).__told.length > sentences || --left <= 0 ? done() : requestAnimationFrame(turn))
        requestAnimationFrame(turn)
      }),
    [count, A_WHILE] as const,
  )
  await settled(page)
  return (await told(page)).slice(count)
}

test('with the keyboard on the time line Space pauses the run and plays it on; a screen reader is told that the scenario plays, that it is paused, and that it is at the end when the run has played out', async ({ page }) => {
  const errors = await opened(page, '2d')
  await watchRegion(page)
  const playKey = await chordOf(page, PLAY)
  expect(playKey, 'the key of Play in the list of commands').toBe(PLAY_KEY)

  await played(page)
  expect(await heardAfter(page, 0), 'as the run begins to play').toEqual([PLAYING])

  // The keyboard goes to the time line by the round and Tab while the run plays.
  await land(page)
  const tabbed = await byTab(page, TIME_LINE, 'on the time line')
  expect((await runNow(page)).playing, 'the run plays while the keyboard goes to the time line').toBe(true)
  note(`The time line is ${pressesOf(tabbed.presses, tabbed.key)} from where the round landed.`)

  // One press of the key of Play there pauses the run, and the keyboard stays on the time line.
  await page.keyboard.press(PLAY_KEY)
  await runPlays(page, false)
  await settled(page)
  const paused = await runNow(page)
  let at = await keyboardIsOn(page)
  expect(paused.time < paused.ended, `with the keyboard on the time line one press of ${PLAY_KEY} pauses the run before its end`).toBe(true)
  expect([at.runBar, at.role, at.ring], 'the keyboard is still on the time line, with the ring drawn').toEqual([true, 'slider', true])
  expect(await selected(page), 'nothing is selected').toEqual([])
  await expect(page.locator(SAYS), 'the line says that the run is paused and what the key does next').toHaveText(runSays(OBSERVE, 'paused', playKey))
  expect(await heardAfter(page, 1), 'at the pause').toEqual([PAUSED])

  // The arrows are still the time line's: Right moves the playhead on and the run stays paused.
  at = await key(page, 'ArrowRight')
  const moved = await runNow(page)
  expect([moved.playing, moved.time > paused.time], `one press of Right moves the playhead on, from ${paused.time} to ${moved.time}, and the run stays paused`).toEqual([false, true])
  expect([at.runBar, at.role], 'the keyboard stays on the time line after Right').toEqual([true, 'slider'])

  // The key of Play again plays the run on, and Esc gives the keyboard back to the drawing.
  await page.keyboard.press(PLAY_KEY)
  await runPlays(page, true)
  expect((await keyboardIsOn(page)).role, 'the keyboard is on the time line as the run plays on').toBe('slider')
  expect(await heardAfter(page, 2), 'as the run plays on').toEqual([PLAYING])
  expect((await key(page, 'Escape')).drawing, 'Esc gives the keyboard back to the drawing').toBe(true)
  expect((await runNow(page)).playing, 'the run plays on after Esc').toBe(true)

  // The run is played out at a faster speed, by the key of that command.
  const faster = await chordOf(page, FASTER)
  for (let press = 0; press < 4; press++) await page.keyboard.press(faster)
  await page.waitForFunction(() => {
    const { run, playing, time } = window.__app.factory.useRun.getState()
    return run !== null && !playing && time >= run.ended
  })
  expect(await heardAfter(page, 3), 'when the run has played out').toEqual([AT_THE_END])
  expect(await told(page), 'all that the region was told, in order').toEqual([PLAYING, PAUSED, PLAYING, AT_THE_END])
  await expect(page.locator(SAYS), 'the line says that the run is at its end and what the key does next').toHaveText(runSays(OBSERVE, 'atEnd', playKey))
  expect((await runNow(page)).playing, 'the run has played out').toBe(false)
  expect(errors).toEqual([])
})
