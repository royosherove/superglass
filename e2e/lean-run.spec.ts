import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { AI_FACTORY, BASIC, PLACE_SAYS, runSays } from '../src/factory/words/leanLines.ts'
import { openApp, settled, viewAtRest } from './helpers.ts'
import { PLAY_KEY, pressChord } from './keys.ts'
import { win } from './phasesWindow.ts'

/*
 * WHAT A RUN SAYS IN THE SIMPLE UI: in Build and in Phases the sentence at the left of the place line says how a
 * run that a person has in hand stands, playing, paused or at the end, each with what the key of "Play" does
 * next, and in Story the state alone; with no run in hand it says what the place is for. In Observe, in Simulate and in Bottleneck, where a run
 * goes by the clock, it says so by the clock, and the state alone where less motion is asked. The run bar and the stepping card come and go as they did, and the
 * classic UI shows what it showed. On a plain diagram the sentence says so of the data flow: playing, or paused
 * with packets on their way, else no sentence. By a real pointer and real keys, at 1280 x 720; each state is read from the
 * line once the run's store says the fact. The sentences are read from their file, never typed here.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const LEAN = 'shell=lean&sample=ai-software-factory&mode=2d&view=build'
const PLACE = '[data-testid="lean-place"]'
const SAYS = `${PLACE} .lean-place__says`
const COUNTS = `${PLACE} .lean-place__counts`
const TOP = '[data-testid="lean-top"]'
const PLAY_BUTTON = '[data-testid="lean-tools"] button.lean-tools__play'
const RUN_BAR = '[data-testid="playback-bar"]'
const CARD = '[data-testid="run-debug-card"]'
/** The button that goes to the other interface, in both. */
const SWITCH = 'button.chrome-status__shell'
/** The classic UI's strip: its tabs, the scenario and what the run's chip says of the example's run. */
const STRIP = '.factory-strip'
const STRIP_SAYS = 'BuildStorySimulateObserveBottleneckMoviePhasesScenarioA chat message becomes a releaseDone in 52 min, $0.78It waited 6 min of its 52, longest for CI pipeline.'
const PLAY = 'run.toggle'
const NEXT_STEP = 'run.stepForward'
const BACK_TO_THE_START = 'run.restart'

async function opened(page: Page, query: string): Promise<string[]> {
  const errors = await openApp(page, query)
  await page.waitForFunction(() => {
    const ids = (window.__app.allCommands() as Array<{ id: string }>).map((command) => command.id)
    return ['build.', 'story.', 'simulate.', 'observe.', 'bottleneck.'].every((view) => ids.some((id) => id.startsWith(view)))
  })
  await viewAtRest(page)
  return errors
}

/** One press of the pointer on what the locator finds: it travels there, as a hand's does. */
async function press(page: Page, on: Locator): Promise<void> {
  const box = (await on.boundingBox())!
  const at = { x: box.x + box.width / 2, y: box.y + box.height / 2 }
  await page.mouse.move(at.x - 50, Math.max(4, at.y - 30), { steps: 3 })
  await page.mouse.move(at.x, at.y, { steps: 5 })
  await page.mouse.down()
  await page.mouse.up()
  await settled(page)
}

/** The first key of a command, as the registry holds it. */
const keyOf = (page: Page, id: string): Promise<string> => page.evaluate((wanted) => (window.__app.allCommands() as Array<{ id: string; keys?: string[] }>).find((command) => command.id === wanted)?.keys?.[0] ?? '', id)

interface RunNow {
  run: boolean
  playing: boolean
  beat: number
  beats: number
}
const runNow = (page: Page): Promise<RunNow> =>
  page.evaluate(() => {
    const { run, playing, beat, beats } = window.__app.factory.useRun.getState()
    return { run: run !== null, playing, beat, beats }
  })

/** Waits until the run's store says where the run stands: playing on a step before the last, paused there, at rest on the last step, or at its start. */
const stands = (page: Page, how: 'playing' | 'paused' | 'atEnd' | 'atStart') =>
  page.waitForFunction((wanted) => {
    const { run, playing, beat, beats } = window.__app.factory.useRun.getState()
    if (run === null) return false
    if (wanted === 'atStart') return !playing && beat < 0
    if (wanted === 'atEnd') return !playing && beat === beats - 1
    return playing === (wanted === 'playing') && beat >= 0 && beat < beats - 1
  }, how)

const place = (page: Page, name: string) => page.locator(TOP).getByRole('tab', { name, exact: true })

/** Plays the example's run by a press on "Play" and pauses it by the key, on one of its first steps. */
async function playedAndPaused(page: Page): Promise<void> {
  await press(page, page.locator(PLAY_BUTTON))
  await stands(page, 'playing')
  await page.keyboard.press(PLAY_KEY)
  await stands(page, 'paused')
}

test('in Build of the simple UI the sentence at the top left says how the run stands: playing after Play, paused after Space, at the end once it has played out, playing again after Space, and what Build is for after Shift+P; the run bar and the stepping card come as they did', async ({ page }) => {
  const errors = await opened(page, LEAN)
  const says = page.locator(SAYS)
  const key = await keyOf(page, PLAY)
  expect(key, 'the key of “Play” in the registry').toBe(PLAY_KEY)
  const counts = await page.locator(COUNTS).innerText()
  const holds = async (sentence: string, where: string) => {
    await expect(says, where).toHaveText(sentence)
    await expect(page.locator(COUNTS), `${where}: the counts follow the sentence`).toHaveText(counts)
  }
  await holds(PLACE_SAYS.build, 'before the first Play')
  expect([await page.locator(RUN_BAR).count(), await page.locator(CARD).count()], 'before the first Play: no run bar and no stepping card').toEqual([0, 0])

  await press(page, page.locator(PLAY_BUTTON))
  await stands(page, 'playing')
  await holds(runSays('Build', 'playing', key), 'playing')
  await expect(page.locator(RUN_BAR)).toBeVisible()
  await expect(page.locator(CARD)).toBeVisible()
  await expect(page.locator(PLAY_BUTTON)).toHaveAttribute('aria-pressed', 'true')

  await page.keyboard.press(PLAY_KEY)
  await stands(page, 'paused')
  const paused = await runNow(page)
  expect([paused.beat >= 0, paused.beat < paused.beats - 1], `paused on step ${paused.beat + 1} of ${paused.beats}: past the start, before the end`).toEqual([true, true])
  await holds(runSays('Build', 'paused', key), 'paused')
  await expect(page.locator(PLAY_BUTTON)).toHaveAttribute('aria-pressed', 'false')

  // Near the end by the key of "Next step", then played out: the end is reached by playing.
  const next = await keyOf(page, NEXT_STEP)
  for (let beat = paused.beat; beat < paused.beats - 2; beat++) {
    await page.keyboard.press(next)
    await page.waitForFunction((after) => window.__app.factory.useRun.getState().beat > after, beat)
  }
  await holds(runSays('Build', 'paused', key), 'stepped to the step before the last')
  await page.keyboard.press(PLAY_KEY)
  await stands(page, 'atEnd')
  await holds(runSays('Build', 'atEnd', key), 'played out')
  await expect(page.locator(RUN_BAR)).toBeVisible()

  // At the end the key plays the run again, from its start.
  await page.keyboard.press(PLAY_KEY)
  await stands(page, 'playing')
  await holds(runSays('Build', 'playing', key), 'played again from the end')
  await page.keyboard.press(PLAY_KEY)
  await stands(page, 'paused')

  await pressChord(page, await keyOf(page, BACK_TO_THE_START), 'windows')
  await stands(page, 'atStart')
  await holds(PLACE_SAYS.build, 'after “Back to the start”')
  expect([await page.locator(RUN_BAR).count(), await page.locator(CARD).count()], 'after “Back to the start”: no run bar and no stepping card').toEqual([0, 0])
  expect(errors).toEqual([])
})

test('there and back: with a run paused in Build the classic UI shows what it showed, and back in the simple UI the sentence still says paused', async ({ page }) => {
  const errors = await opened(page, LEAN)
  const key = await keyOf(page, PLAY)
  await playedAndPaused(page)
  await expect(page.locator(SAYS)).toHaveText(runSays('Build', 'paused', key))

  await press(page, page.locator(SWITCH))
  await expect(page.locator(PLACE)).toHaveCount(0)
  await expect(page.locator(STRIP)).toHaveText(STRIP_SAYS, { useInnerText: false })
  await expect(page.locator(RUN_BAR)).toBeVisible()
  await expect(page.locator(CARD)).toBeVisible()
  expect(await page.getByText(runSays('Build', 'paused', key)).count(), 'the classic UI does not say the sentence').toBe(0)

  await press(page, page.locator(SWITCH))
  await expect(page.locator(SAYS)).toHaveText(runSays('Build', 'paused', key))
  expect(errors).toEqual([])
})

test('a person who looks at Observe or at Bottleneck and goes back to Build without playing reads what Build is for', async ({ page }) => {
  const errors = await opened(page, LEAN)
  for (const view of ['Observe', 'Bottleneck']) {
    await press(page, place(page, view))
    // The place opens on a run by itself: the store has one, and nothing plays.
    await page.waitForFunction(() => window.__app.factory.useRun.getState().run !== null && !window.__app.factory.useRun.getState().playing && window.__app.factory.useRun.getState().status === 'ready')
    await viewAtRest(page)
    await press(page, place(page, 'Build'))
    await viewAtRest(page)
    // Build has the run that the place worked out, at its start: nobody played it.
    await stands(page, 'atStart')
    await expect(page.locator(SAYS), `back in Build from ${view}`).toHaveText(PLACE_SAYS.build)
    await expect(page.locator(CARD), `back in Build from ${view}: no stepping card`).toHaveCount(0)
  }
  expect(errors).toEqual([])
})

/* On a plain diagram: the data flow. */

const PLAIN = 'shell=lean&sample=tiny&mode=2d&app=basic'
const FLOW_BAR = '[data-testid="flow-bar"]'
/** What the flow bar says of the flow so far. */
const FLOW_SAYS = '[data-testid="flow-readout"]'
const PLAY_FLOW = 'flow.toggle'
const STOP_FLOW = 'flow.stop'

/** Opens the small example on a plain diagram, where the places of AI factory are not loaded yet. */
async function openedOnPlain(page: Page): Promise<string[]> {
  const errors = await openApp(page, PLAIN)
  await viewAtRest(page)
  return errors
}

/** Waits until the store of the flow says where the flow stands: at rest, playing, playing with a packet on its way, or paused with packets held on their way. */
const flows = (page: Page, how: 'atRest' | 'playing' | 'onItsWay' | 'held') =>
  page.waitForFunction((wanted) => {
    const { playing, stats } = window.__app.sim.useSim.getState()
    if (wanted === 'atRest') return !playing && stats.inFlight === 0 && stats.emitted === 0 && stats.delivered === 0
    if (wanted === 'held') return !playing && stats.moving === 0 && stats.inFlight > 0
    return playing && (wanted === 'playing' || stats.inFlight > 0)
  }, how)

/** Plays the data flow by the key and pauses it by the key once a packet has left: a flow that is paused before anything left is at rest. */
async function flowPlayedAndPaused(page: Page): Promise<void> {
  await page.keyboard.press(PLAY_KEY)
  await flows(page, 'onItsWay')
  await page.keyboard.press(PLAY_KEY)
  await flows(page, 'held')
}

/** One of the two interfaces, in the top line. */
const leads = (page: Page, name: string) => page.locator(TOP).getByRole('tab', { name, exact: true })

test('on a plain diagram of the simple UI the sentence at the top left says how the data flow stands: playing after Space, paused after Space again, playing after a press on Play of the flow bar; before the first Play and after Shift+P the line holds no sentence and the counts lead it; the counts follow a sentence and the flow bar stands as it did', async ({ page }) => {
  const errors = await openedOnPlain(page)
  const key = await keyOf(page, PLAY_FLOW)
  expect(key, 'the key of “Play data flow” in the registry').toBe(PLAY_KEY)
  const counts = await page.locator(COUNTS).innerText()
  const holds = async (sentence: string, where: string) => {
    await expect(page.locator(SAYS), where).toHaveText(sentence)
    await expect(page.locator(COUNTS), `${where}: the counts follow the sentence`).toHaveText(counts)
    await expect(page.locator(FLOW_BAR), `${where}: the flow bar`).toBeVisible()
  }
  /** At rest the line holds no sentence: its first part is the counts. */
  const rests = async (where: string) => {
    await expect(page.locator(SAYS), where).toHaveCount(0)
    await expect(page.locator(`${PLACE} > .lean-place__row > :first-child`), `${where}: the counts lead the line`).toHaveText(counts)
    await expect(page.locator(FLOW_BAR), `${where}: the flow bar`).toBeVisible()
  }
  await flows(page, 'atRest')
  await rests('before the first Play')
  await expect(page.locator(FLOW_SAYS)).toHaveCount(0)

  await page.keyboard.press(PLAY_KEY)
  await flows(page, 'playing')
  await holds(runSays(BASIC, 'playing', key), 'playing')

  // The pause comes once a packet has left: the flow then holds it on its way.
  await flows(page, 'onItsWay')
  await page.keyboard.press(PLAY_KEY)
  await flows(page, 'held')
  await holds(runSays(BASIC, 'paused', key), 'paused')
  await expect(page.locator(FLOW_SAYS)).toHaveText(/^Paused with \d+ on the way, \d+ delivered$/)

  await press(page, page.locator(`${FLOW_BAR} button[aria-keyshortcuts="${PLAY_KEY}"]`))
  await flows(page, 'playing')
  await holds(runSays(BASIC, 'playing', key), 'playing again')

  await pressChord(page, await keyOf(page, STOP_FLOW), 'windows')
  await flows(page, 'atRest')
  await rests('after “Stop and reset data flow”')
  await expect(page.locator(FLOW_SAYS)).toHaveCount(0)
  expect(errors).toEqual([])
})

test('there and back: with the data flow paused the classic UI shows what it showed, AI factory says what its open place is for, and back on the plain diagram the sentence still says paused', async ({ page }) => {
  const errors = await openedOnPlain(page)
  const paused = runSays(BASIC, 'paused', await keyOf(page, PLAY_FLOW))
  await flowPlayedAndPaused(page)
  await expect(page.locator(SAYS)).toHaveText(paused)
  // The packets are held, so the bar's line stands still: the classic UI says it to the letter.
  const bar = await page.locator(FLOW_SAYS).innerText()
  expect(bar).toMatch(/^Paused with \d+ on the way, \d+ delivered$/)

  await press(page, page.locator(SWITCH))
  await expect(page.locator(PLACE)).toHaveCount(0)
  await expect(page.locator(FLOW_BAR)).toBeVisible()
  await expect(page.locator(FLOW_SAYS)).toHaveText(bar)
  expect(await page.getByText(paused).count(), 'the classic UI does not say the sentence').toBe(0)

  await press(page, page.locator(SWITCH))
  await expect(page.locator(SAYS)).toHaveText(paused)

  // AI factory says what its open place is for, never a sentence of the flow or of a run.
  await press(page, leads(page, AI_FACTORY))
  await page.waitForFunction(() => window.__app.useUI.getState().appMode === 'factory')
  const view = (await page.evaluate(() => window.__app.useUI.getState().factoryView)) as keyof typeof PLACE_SAYS
  await expect(page.locator(SAYS)).toHaveText(PLACE_SAYS[view])
  await expect(page.locator(FLOW_BAR)).toHaveCount(0)

  await press(page, leads(page, BASIC))
  await page.waitForFunction(() => window.__app.useUI.getState().appMode === 'basic')
  await flows(page, 'held')
  await expect(page.locator(SAYS)).toHaveText(paused)
  expect(errors).toEqual([])
})

/* In Story and in Phases: the run, as in Build. Story says the state alone, for its foot says its keys. */

const STORY = 'shell=lean&sample=ai-software-factory&mode=2d&view=story'
const PHASES = 'shell=lean&sample=ticket-in-three-phases&mode=2d&view=phases'
/** The sentence of the foot. */
const FOOT = '.chrome-status__hint'
/** The track of the run bar's scrubber: a press on it moves the playhead and runs no command of the run. */
const SCRUBBER = `${RUN_BAR} [role="slider"]`

/** Waits until a run stands whole in the store, worked out and not out of date. */
const runIsWhole = (page: Page) => page.waitForFunction(() => window.__app.factory.useRun.getState().run !== null && window.__app.factory.useRun.getState().status === 'ready')

/** Steps by the key of "Next step" to the step before the last. */
async function steppedNearTheEnd(page: Page): Promise<void> {
  const next = await keyOf(page, NEXT_STEP)
  const { beat, beats } = await runNow(page)
  for (let at = beat; at < beats - 2; at++) {
    await page.keyboard.press(next)
    await page.waitForFunction((after) => window.__app.factory.useRun.getState().beat > after, at)
  }
}

test('in Story of the simple UI the sentence at the top left says how the run stands, the state alone, while the foot says the keys: paused after a step, playing after Space, at the end once it has played out, and what Story is for after Shift+P and where the playhead was moved with no run in hand', async ({ page }) => {
  const errors = await opened(page, STORY)
  const says = page.locator(SAYS)
  expect(await keyOf(page, PLAY), 'the key of “Play” in the registry').toBe(PLAY_KEY)
  await runIsWhole(page)
  await expect(says, 'as Story opens').toHaveText(PLACE_SAYS.story)
  await expect(page.locator(FOOT), 'the foot says the key of “Play”').toContainText(PLAY_KEY)

  // With no run in hand: a press on the scrubber moves the playhead off the start and runs no command of the run.
  const track = (await page.locator(SCRUBBER).boundingBox())!
  await page.mouse.move(track.x + track.width * 0.4 - 40, track.y - 30, { steps: 3 })
  await page.mouse.move(track.x + track.width * 0.4, track.y + track.height / 2, { steps: 5 })
  await page.mouse.down()
  await page.mouse.up()
  await stands(page, 'paused')
  await expect(says, 'the playhead moved by the scrubber, no run in hand').toHaveText(PLACE_SAYS.story)
  await expect(page.locator(CARD), 'no run in hand: no stepping card').toHaveCount(0)

  // A step by its key takes the run in hand. No sentence of Story holds the key: the name is handed in with none.
  const moved = await runNow(page)
  await page.keyboard.press(await keyOf(page, NEXT_STEP))
  await page.waitForFunction((after) => window.__app.factory.useRun.getState().beat > after, moved.beat)
  await stands(page, 'paused')
  await expect(says, 'after a step').toHaveText(runSays('Story', 'paused', undefined))

  await page.keyboard.press(PLAY_KEY)
  await stands(page, 'playing')
  await expect(says, 'playing').toHaveText(runSays('Story', 'playing', undefined))
  await expect(page.locator(FOOT), 'while it plays the foot still says the key').toContainText(PLAY_KEY)
  await page.keyboard.press(PLAY_KEY)
  await stands(page, 'paused')
  await expect(says, 'paused').toHaveText(runSays('Story', 'paused', undefined))

  await steppedNearTheEnd(page)
  await page.keyboard.press(PLAY_KEY)
  await stands(page, 'atEnd')
  await expect(says, 'played out').toHaveText(runSays('Story', 'atEnd', undefined))

  // At the end the key starts the story over.
  await page.keyboard.press(PLAY_KEY)
  await stands(page, 'playing')
  await expect(says, 'played again from the end').toHaveText(runSays('Story', 'playing', undefined))
  await page.keyboard.press(PLAY_KEY)
  await stands(page, 'paused')

  await pressChord(page, await keyOf(page, BACK_TO_THE_START), 'windows')
  await stands(page, 'atStart')
  await expect(says, 'after “Back to the start”').toHaveText(PLACE_SAYS.story)
  await expect(page.locator(RUN_BAR), 'Story keeps its run bar').toHaveCount(1)
  expect(errors).toEqual([])
})

test('in Phases of the simple UI the sentence at the top left says how the run stands and what Space does next: playing, also after a press on another phase, paused, at the end, and what Phases is for after Shift+P', async ({ page }) => {
  const errors = await opened(page, PHASES)
  const says = page.locator(SAYS)
  const key = await keyOf(page, PLAY)
  expect(key, 'the key of “Play” in the registry').toBe(PLAY_KEY)
  const holds = async (sentence: string, where: string) => {
    await expect(says, where).toHaveText(sentence)
    await expect(page.locator(CARD), `${where}: Phases has no stepping card`).toHaveCount(0)
  }
  await holds(PLACE_SAYS.phases, 'as Phases opens')

  await page.keyboard.press(PLAY_KEY)
  await stands(page, 'playing')
  await holds(runSays('Phases', 'playing', key), 'playing')

  // Another phase: the run is worked out again for it and goes on playing.
  await press(page, win(page).locator('[role="radio"][aria-checked="false"]').first())
  await page.waitForFunction(() => window.__app.factory.useRun.getState().status === 'ready' && window.__app.factory.useRun.getState().playing)
  await holds(runSays('Phases', 'playing', key), 'playing, after a press on another phase')

  await page.keyboard.press(PLAY_KEY)
  await stands(page, 'paused')
  const paused = await runNow(page)
  expect([paused.beat >= 0, paused.beat < paused.beats - 1], `paused on step ${paused.beat + 1} of ${paused.beats}: past the start, before the end`).toEqual([true, true])
  await holds(runSays('Phases', 'paused', key), 'paused')

  await steppedNearTheEnd(page)
  await page.keyboard.press(PLAY_KEY)
  await stands(page, 'atEnd')
  await holds(runSays('Phases', 'atEnd', key), 'played out')

  await pressChord(page, await keyOf(page, BACK_TO_THE_START), 'windows')
  await stands(page, 'atStart')
  await holds(PLACE_SAYS.phases, 'after “Back to the start”')
  expect(errors).toEqual([])
})

/* In Observe, in Simulate and in Bottleneck: the run goes by the clock. */

const OBSERVE = 'shell=lean&sample=ai-software-factory&mode=2d&view=observe'
const FASTER = 'run.faster'
/** A second of the run: past its start, which is its first half second. */
const PAST_THE_START = 1

interface ClockNow {
  playing: boolean
  time: number
  ended: number
}
const clockNow = (page: Page): Promise<ClockNow> =>
  page.evaluate(() => {
    const { run, playing, time } = window.__app.factory.useRun.getState()
    return { playing, time, ended: run?.ended ?? 0 }
  })

/**
 * Waits until the run's store says where a whole run stands by the clock: playing, playing past its start or played
 * out, at rest between its start and its end, at rest at its end, or at rest at its start.
 */
const standsByClock = (page: Page, how: 'playing' | 'pastTheStart' | 'between' | 'atEnd' | 'atStart') =>
  page.waitForFunction(
    ([wanted, past]) => {
      const { run, status, playing, time } = window.__app.factory.useRun.getState()
      if (run === null || status !== 'ready') return false
      if (wanted === 'playing') return playing
      if (wanted === 'pastTheStart') return !playing || time >= past
      if (wanted === 'atStart') return !playing && time === 0
      if (wanted === 'atEnd') return !playing && time >= run.ended
      return !playing && time >= past && time < run.ended
    },
    [how, PAST_THE_START] as const,
  )

test('in Observe, Simulate and Bottleneck of the simple UI the sentence at the top left says how the run stands by the clock and what Space does next: what the place is for as it opens and after a press on the scrubber, playing after Space, paused after Space again, at the end once it has played out, what the place is for after Shift+P, and the state alone where less motion is asked', async ({ page }) => {
  const errors = await opened(page, OBSERVE)
  const says = page.locator(SAYS)
  const key = await keyOf(page, PLAY)
  expect(key, 'the key of “Play” in the registry').toBe(PLAY_KEY)
  const backToTheStart = await keyOf(page, BACK_TO_THE_START)

  // As Observe opens it reads the finished run from its end: nobody played, so it says what Observe is for.
  await runIsWhole(page)
  await viewAtRest(page)
  const asOpened = await clockNow(page)
  expect([asOpened.playing, asOpened.ended > 0, asOpened.time], 'as Observe opens: the playhead at the end of the run').toEqual([false, true, asOpened.ended])
  await expect(says, 'as Observe opens').toHaveText(PLACE_SAYS.observe)
  await expect(page.locator(CARD), 'as Observe opens: no stepping card').toHaveCount(0)

  // With no run in hand: a press on the scrubber moves the playhead between the start and the end and runs no command of the run.
  const track = (await page.locator(SCRUBBER).boundingBox())!
  await page.mouse.move(track.x + track.width * 0.4 - 40, track.y - 30, { steps: 3 })
  await page.mouse.move(track.x + track.width * 0.4, track.y + track.height / 2, { steps: 5 })
  await page.mouse.down()
  await page.mouse.up()
  await standsByClock(page, 'between')
  await expect(says, 'the playhead moved by the scrubber, no run in hand').toHaveText(PLACE_SAYS.observe)
  await expect(page.locator(CARD), 'no run in hand: no stepping card').toHaveCount(0)

  await page.keyboard.press(PLAY_KEY)
  await standsByClock(page, 'playing')
  await expect(says, 'playing').toHaveText(runSays('Observe', 'playing', key))
  await page.keyboard.press(PLAY_KEY)
  await standsByClock(page, 'between')
  await expect(says, 'paused').toHaveText(runSays('Observe', 'paused', key))

  // Played out, at a faster speed by its key: the run of the example is a whole day.
  const faster = await keyOf(page, FASTER)
  for (let press = 0; press < 4; press++) await page.keyboard.press(faster)
  await page.keyboard.press(PLAY_KEY)
  await standsByClock(page, 'atEnd')
  await expect(says, 'played out').toHaveText(runSays('Observe', 'atEnd', key))

  // At the end the key plays the run again, from its start.
  await page.keyboard.press(PLAY_KEY)
  await standsByClock(page, 'playing')
  await expect(says, 'played again from the end').toHaveText(runSays('Observe', 'playing', key))
  await page.keyboard.press(PLAY_KEY)
  await page.waitForFunction(() => !window.__app.factory.useRun.getState().playing)

  await pressChord(page, backToTheStart, 'windows')
  await standsByClock(page, 'atStart')
  await expect(says, 'after “Back to the start”').toHaveText(PLACE_SAYS.observe)
  await expect(page.locator(RUN_BAR), 'Observe keeps its run bar').toHaveCount(1)

  // Simulate and Bottleneck, each by its tab with no run in hand: its own sentence, then the run under its own name.
  for (const [name, view] of [['Simulate', 'simulate'], ['Bottleneck', 'bottleneck']] as const) {
    await press(page, place(page, name))
    await runIsWhole(page)
    await viewAtRest(page)
    await expect(says, `as ${name} opens`).toHaveText(PLACE_SAYS[view])
    await page.keyboard.press(PLAY_KEY)
    await standsByClock(page, 'playing')
    await expect(says, `${name}, playing`).toHaveText(runSays(name, 'playing', key))
    await standsByClock(page, 'pastTheStart')
    await page.keyboard.press(PLAY_KEY)
    await page.waitForFunction(() => !window.__app.factory.useRun.getState().playing)
    const rests = await clockNow(page)
    await expect(says, `${name}, at rest ${Math.round(rests.time)} s into ${Math.round(rests.ended)}`).toHaveText(runSays(name, rests.time >= rests.ended ? 'atEnd' : 'paused', key))
    await pressChord(page, backToTheStart, 'windows')
    await standsByClock(page, 'atStart')
    await expect(says, `${name}, after “Back to the start”`).toHaveText(PLACE_SAYS[view])
  }

  // Where less motion is asked nothing plays by itself: Space leaves the place's own sentence, and a step says the state alone.
  await press(page, place(page, 'Observe'))
  await runIsWhole(page)
  await viewAtRest(page)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.keyboard.press(PLAY_KEY)
  await settled(page)
  expect((await clockNow(page)).playing, 'less motion asked: Space plays nothing').toBe(false)
  await expect(says, 'less motion asked, after Space').toHaveText(PLACE_SAYS.observe)
  const next = await keyOf(page, NEXT_STEP)
  for (let step = 0; step < 8; step++) {
    const { time, ended } = await clockNow(page)
    if (time >= PAST_THE_START && time < ended) break
    await page.keyboard.press(next)
    await page.waitForFunction((before) => window.__app.factory.useRun.getState().time !== before, time)
  }
  await standsByClock(page, 'between')
  await expect(says, 'less motion asked, after a step: no key').toHaveText(runSays('Observe', 'paused', undefined))
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await expect(says, 'the setting given back: the key again').toHaveText(runSays('Observe', 'paused', key))
  expect(errors).toEqual([])
})
