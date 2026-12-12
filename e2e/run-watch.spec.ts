import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { drawnInSoftware, openApp, shapeOnPage, viewAtRest } from './helpers.ts'
import { PLAY_KEY } from './keys.ts'

/**
 * The hover of a paused breakpoint: once a run is paused at a breakpoint, hovering over the breakpoint shows
 * the values of the paused shape in a small window. By real keys and a real pointer that
 * travels: on "AI software factory", in Observe, a breakpoint on "Review agent", the second pause there (pull
 * request 10). The mark of the stop takes no pointer in the scene, so it
 * is read off the scene (`break:stopped`, its `userData.box`): each case on the card AND in software.
 */

const FACTORY = 'sample=ai-software-factory&view=observe'

/** The rows of that stop, to the letter of `watchRows` for that run (src/ui/runWatch/rows.test.ts holds them on the made run). */
const HEAD = ['Review agent', 'Pull request 10']
const NOW = '1 working, none in line, 1 inside. Last: done, 09:40.'
const SPENT = '14 min so far, $1.14, 96k tokens'
const NEXT = "Work goes inside: 'Inside an agent' runs in its place."
const AT_THE_DESK = [NOW, `First visit here. ${SPENT}`, `${NEXT} Then on to LLM gateway.`, '10 started, 8 done, 0 failed, 2 inside. $12.54 so far.']
const BEFORE_A_ROOM = [NOW, SPENT, NEXT]
/** The rows the hover says at the desk in each of its forms: where no place is free of the shape, its sign, its name and the stage's bars it takes a shorter form: the same rows, fewer. */
const rowsOfForm = (form: string | null, whole: readonly string[] = AT_THE_DESK) => whole.slice(0, form === 'whole' ? 4 : form === 'noRun' ? 3 : 1)
/** The day's three pauses at "Review agent": the piece of work that arrived and the hover's rows at the desk, to the letter. */
const PAUSES = [
  { piece: 'Pull request 3', rows: ['1 working, none in line, 1 inside. Nothing has ended here yet.', 'First visit here. 19 min so far, $1.98, 144k tokens', `${NEXT} Then on to LLM gateway.`, '3 started, 0 done, 0 failed, 3 inside. $3.18 so far.'] },
  { piece: 'Pull request 10', rows: AT_THE_DESK },
  { piece: 'Pull request 12', rows: ['1 working, none in line, 1 inside. Last: done, 13:34.', 'First visit here. 6.7 min so far, $0.72, 60k tokens', `${NEXT} Then on to LLM gateway.`, '13 started, 11 done, 0 failed, 2 inside. $14.94 so far.'] },
]
const FOUND_BY = 'Rest the pointer on the red stop sign to see what the run has here.'
/** What "to the next pause" says where the day has none (`NONE_AHEAD` of src/runDebug/words.ts, the breakpoints' own). */
const NONE_AHEAD = 'No work arrives at a breakpoint after this moment.'

interface Box {
  left: number
  top: number
  width: number
  height: number
}
const lieOn = (a: Box, b: Box): boolean => a.left < b.left + b.width && b.left < a.left + a.width && a.top < b.top + b.height && b.top < a.top + a.height

const runIsReady = (page: Page) =>
  page.waitForFunction(
    () => {
      // Where frames are slow the page is asked before the factory's stores are on it: not ready yet, never a fault.
      const run = window.__app?.factory?.useRun?.getState()
      return run?.status === 'ready' && run.run !== null
    },
    null,
    { timeout: 100_000 },
  )

const reviewAgent = (page: Page) =>
  page.evaluate(() => (Object.values(window.__app.useDoc.getState().doc.nodes) as Array<{ id: string; label: string }>).find((shape) => shape.label === 'Review agent')!.id)

/** A key that moves the playhead, and then the moment the run stands again somewhere else: looked for in every frame. */
async function toNextStop(page: Page, key: string): Promise<void> {
  const from = await page.evaluate(() => window.__app.factory.useRun.getState().time as number)
  await page.keyboard.press(key)
  await page.waitForFunction(
    (before) => {
      const state = window.__app.factory.useRun.getState()
      return !state.playing && state.time !== before
    },
    from,
    { timeout: 100_000 },
  )
}

/** The mark of the stop as the scene draws it, in pixels of the window; null while none is drawn. */
const stopMark = (page: Page) =>
  page.evaluate(() => {
    let found: { left: number; top: number; width: number; height: number; seat: number } | null = null
    const stage = window.__app.bridge.root.gl.domElement.getBoundingClientRect()
    window.__app.bridge.root.scene.traverse((object: { name: string; visible: boolean; userData: { box?: { x: number; y: number; width: number; height: number } | null; standing?: { seat: number } } }) => {
      const box = object.userData.box
      if (object.name === 'break:stopped' && object.visible && box) found = { left: stage.left + box.x, top: stage.top + box.y, width: box.width, height: box.height, seat: object.userData.standing?.seat ?? -1 }
    })
    return found as { left: number; top: number; width: number; height: number; seat: number } | null
  })

/** Opens the example, sets the one breakpoint by its key and plays to a pause at "Review agent": the second (pull request 10), or the first. */
async function toTheStop(page: Page, mode: '2d' | '3d', pauses: 1 | 2 = 2): Promise<string[]> {
  const errors = await openApp(page, `${FACTORY}&mode=${mode}`)
  await runIsReady(page)
  const id = await reviewAgent(page)
  await page.evaluate((node) => window.__app.useUI.getState().select({ nodeIds: [node], edgeIds: [] }), id)
  await page.keyboard.press('Alt+p')
  for (let pause = 0; pause < pauses; pause++) await toNextStop(page, PLAY_KEY)
  await expect(page.getByText(pauses === 2 ? 'Paused at Review agent: pull request 10.' : 'Paused at Review agent').first()).toBeVisible()
  // Nobody has seen the values in this visit of the page: the stop's own message ends with how they are found.
  // Where the card that steps a piece of work is on the stage its first line says the stop and no message is said.
  if (pauses === 2 && (await page.locator('.run-debug__card').count()) === 0) await expect(page.getByText(`Paused at Review agent: pull request 10. ${FOUND_BY}`)).toBeVisible()
  await expect.poll(() => stopMark(page)).not.toBeNull()
  // The shape comes into view by the least move; the mark beats three times as the run stops, and may leave its seat once in the stop's first drawings: it is rested on after that.
  await viewAtRest(page)
  await page.waitForTimeout(2200)
  return errors
}

const hover = (page: Page) => page.locator('.watch-hover:not([data-placing])')
const card = (page: Page) => page.locator('.whatis')
const rows = (page: Page) => hover(page).locator('.watch-row').allTextContents()
const head = (page: Page) => hover(page).locator('.watch-head > *').allTextContents()

/** The pointer travels to the middle of the stop's mark, as a hand's does, and is left there. */
async function ontoMark(page: Page): Promise<Box> {
  const mark = (await stopMark(page))!
  const x = mark.left + mark.width / 2
  const y = mark.top + mark.height / 2
  await page.mouse.move(x - 90, y + 70, { steps: 4 })
  await page.mouse.move(x, y, { steps: 8 })
  return mark
}

/**
 * How many of the hover's lines (its head and its rows) had something of the page over their middle, in the worst of `frames`
 * drawings of the page (0: every line is read whole), and whether the stop was said over the stage meanwhile: by its message, or
 * by the card that steps a piece of work where that is on the stage. Looked for in every frame, since the stop's message is said
 * anew, without how the values are found, the moment the hover has come once. The hover and the messages let the pointer through:
 * for the asking they are made to take it, so that what is on top at a point is what a person sees there.
 */
const linesHidden = (page: Page, frames = 75) =>
  page.evaluate(
    (count) =>
      new Promise<{ hidden: number; under: string; said: number }>((done) => {
        const taking = document.createElement('style')
        taking.textContent = '.watch-hover, .watch-hover *, .chrome-toast, .chrome-toast * { pointer-events: auto !important; }'
        document.head.append(taking)
        let worst = { hidden: 0, under: '', said: 0 }
        let seen = 0
        const read = () => {
          const lines = [...document.querySelectorAll('.watch-hover:not([data-placing]) .watch-head, .watch-hover:not([data-placing]) .watch-row')]
          const over = lines
            .map((line) => {
              const box = line.getBoundingClientRect()
              return document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2)
            })
            .filter((top) => top?.closest('.watch-hover') == null)
          if (over.length > worst.hidden) worst = { ...worst, hidden: over.length, under: (over[0]?.textContent ?? '').slice(0, 48) }
          worst.said = Math.max(worst.said, document.querySelectorAll('.chrome-toast, .run-debug__card').length)
          if (++seen < count) requestAnimationFrame(read)
          else {
            taking.remove()
            done(worst)
          }
        }
        requestAnimationFrame(read)
      }),
    frames,
  )

/**
 * The hover is up and nothing of the page hides a line of it, from the drawing it came in until the message that said how the
 * values are found has left the page (the stop's own, shorter, has come in its place): where no place is clear of a message the
 * hover is drawn over it, never under it.
 */
async function readWhole(page: Page): Promise<void> {
  const asItCame = await linesHidden(page)
  await expect(page.getByText(FOUND_BY)).toHaveCount(0, { timeout: 30_000 })
  const after = await linesHidden(page, 30)
  expect(asItCame.said, 'the stop is said over the stage: by its message, or by the card that steps').toBeGreaterThan(0)
  for (const seen of [asItCame, after]) expect(`${seen.hidden} lines under "${seen.under}"`, 'lines of the hover with something of the page over them').toBe('0 lines under ""')
  await expect(hover(page)).toBeVisible()
}

/** Presents, with the run at a stop (the stops hold): the stage is bare and the view fits anew, so the sign is rested on where it stands once the view has come to rest. */
async function beforeARoom(page: Page): Promise<void> {
  await page.keyboard.press('Shift+5')
  await expect.poll(() => page.evaluate(() => window.__app.useUI.getState().presenting as boolean)).toBe(true)
  await expect.poll(() => stopMark(page)).not.toBeNull()
  await viewAtRest(page)
  await page.waitForTimeout(1500)
}

for (const mode of ['2d', '3d'] as const) {
  test(`${mode}: at the second pause a rest on the red sign brings the hover with no press: the shape, the piece of work and the four rows, on neither the sign nor the shape, and no card of what lies under`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 720 })
    const errors = await toTheStop(page, mode)
    await ontoMark(page)
    await expect(hover(page)).toBeVisible()
    // The values are seen for the first time: the message that said how they are found leaves, and the hover has the room it took.
    await readWhole(page)
    // The sign may take another of its places as the pointer comes (a name the pointer lit on its way): the hover is held against where the sign stands now.
    const mark = (await stopMark(page))!
    expect(await head(page)).toEqual(HEAD)
    // Where no place is free of the shape, its sign, its name and the stage's bars it takes a shorter form: the same rows, fewer.
    const form = await hover(page).getAttribute('data-form')
    expect(await rows(page), `the rows of the form "${form}"`).toEqual(rowsOfForm(form))
    if (mode === '2d') expect(form).toBe('whole')
    expect(await hover(page).textContent()).not.toContain('Paused')
    await expect(card(page)).toHaveCount(0)
    // Where it stands: whole on the stage, on neither the sign nor the middle of the shape.
    const stands = (await hover(page).boundingBox())!
    const stage = (await page.getByTestId('stage').boundingBox())!
    const box: Box = { left: stands.x, top: stands.y, width: stands.width, height: stands.height }
    expect(lieOn(box, mark), `the hover ${JSON.stringify(box)} on the sign ${JSON.stringify(mark)}`).toBe(false)
    expect(box.left >= stage.x && box.top >= stage.y && box.left + box.width <= stage.x + stage.width && box.top + box.height <= stage.y + stage.height, `the hover ${JSON.stringify(box)} inside the stage ${JSON.stringify(stage)}`).toBe(true)
    if (mode === '2d') {
      const middle = await shapeOnPage(page, await reviewAgent(page))
      expect(lieOn(box, { left: middle.x - 1, top: middle.y - 1, width: 2, height: 2 }), 'the hover on the middle of the stopped shape').toBe(false)
    }
    expect(errors).toEqual([])
  })
}

for (const mode of ['2d', '3d'] as const) {
  test(`${mode}: THE STOP’S MESSAGE NEVER LIES ON THE HOVER: at 1280 x 720, at each of the day’s three pauses, the hover stands clear of what says the stop and its rows are that stop’s to the letter`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 720 })
    await toTheStop(page, mode, 1)
    // Three pauses of a played run, each rested on: the case's time is said by what draws, widened for software alone.
    if (await drawnInSoftware(page)) test.setTimeout(270_000)
    for (const [stop, { piece, rows: whole }] of PAUSES.entries()) {
      if (stop > 0) {
        // The usual road: Space plays on to the next pause; the sign is rested on anew where it then stands.
        await page.mouse.move(40, 300, { steps: 4 })
        await toNextStop(page, PLAY_KEY)
        await viewAtRest(page)
        await page.waitForTimeout(2200)
      }
      await ontoMark(page)
      await expect(hover(page).locator('.watch-head > *'), `the hover at the pause ${stop + 1}`).toHaveText(['Review agent', piece], { timeout: 30_000 })
      await readWhole(page)
      const form = await hover(page).getAttribute('data-form')
      // Never fewer rows for a message, nor for the stopped shape's own name: the flat drawing has
      // every row at the second and third pause. At the first, where the sign stands at the shape's left, a neighbour's name hangs
      // under the stopped shape and the playback bar stands 181 px under it: the four rows may have no place clear of both, and
      // the hover then says three: never its shortest form.
      if (mode === '2d') expect(stop === 0 ? ['whole', 'noRun'] : ['whole'], `the form at the pause ${stop + 1}`).toContain(form)
      expect(await rows(page), `the rows of the form "${form}" at the pause ${stop + 1}`).toEqual(rowsOfForm(form, whole))
    }
  })
}

test('THE MARK IN ONE PLACE: the stop’s sign keeps its box and its seat through 120 drawings before, while and after the hover, and the hover asks no drawing', async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1080 })
  await toTheStop(page, '2d')
  /** Where the mark stood in each of `drawings` frames of the page, and how many drawings the stage made meanwhile. */
  const watch = (drawings: number) =>
    page.evaluate(
      (count) =>
        new Promise<{ places: string[]; drawn: number }>((done) => {
          const root = window.__app.bridge.root
          const before = root.gl.info.render.frame as number
          const stood = new Set<string>()
          let seen = 0
          const read = () => {
            root.scene.traverse((object: { name: string; visible: boolean; userData: { box?: { x: number; y: number } | null; standing?: { seat: number } } }) => {
              if (object.name !== 'break:stopped' || !object.visible) return
              const box = object.userData.box
              stood.add(box ? `${Math.round(box.x)},${Math.round(box.y)} seat ${object.userData.standing?.seat}` : 'nowhere')
            })
            if (++seen < count) requestAnimationFrame(read)
            else done({ places: [...stood], drawn: (root.gl.info.render.frame as number) - before })
          }
          requestAnimationFrame(read)
        }),
      drawings,
    )
  const before = await watch(40)
  await ontoMark(page)
  await expect(hover(page)).toBeVisible()
  const during = await watch(40)
  await page.mouse.move(40, 300, { steps: 6 })
  await expect(hover(page)).toHaveCount(0, { timeout: 8000 })
  const after = await watch(40)
  const places = [...new Set([...before.places, ...during.places, ...after.places])]
  expect(places, `the places the mark stood in: ${places.join(' | ')}`).toHaveLength(1)
  expect(places[0]).not.toBe('nowhere')
  expect(during.drawn, `drawings of the stage in 40 frames with the hover up (${during.drawn}) against 40 frames before it (${before.drawn})`).toBeLessThanOrEqual(before.drawn)
})

test('FROM THE FACE INTO THE REACH: the card "What … is" of the stopped shape has the rows at its head; as the pointer goes into the sign’s reach the card goes, and after the rest the hover alone is on the page', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  await toTheStop(page, '2d')
  const mark = (await stopMark(page))!
  const face = await shapeOnPage(page, await reviewAgent(page))
  // The face, clear of the sign's reach.
  const clear = lieOn({ left: face.x - 7, top: face.y - 7, width: 14, height: 14 }, mark) ? { x: face.x + 14, y: face.y + 14 } : face
  await page.mouse.move(clear.x - 80, clear.y + 90, { steps: 4 })
  await page.mouse.move(clear.x, clear.y, { steps: 8 })
  await expect(card(page)).toBeVisible()
  await expect(card(page).locator('.watch-stop .watch-at')).toHaveText('At this stop')
  expect(await card(page).locator('.watch-stop .watch-row').allTextContents()).toEqual(AT_THE_DESK)
  await expect(card(page).locator('.whatis__name')).toBeVisible()
  await expect(hover(page)).toHaveCount(0)
  const middle = { x: mark.left + mark.width / 2, y: mark.top + mark.height / 2 }
  await page.mouse.move(middle.x, middle.y, { steps: 8 })
  // Past the rest. Which of the two a person meets is said by WHAT THE POINTER IS ON, never by where the card stood: a card
  // that would lie on the sign has still gone where the hand's road met the sign's reach before it met the card.
  await page.waitForTimeout(900)
  const inTheCard = await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.closest('.whatis') != null, middle)
  if (inTheCard) {
    // The card lies on the sign and takes the pointer: the hand has gone INTO the card, which keeps saying the rows; no second card.
    expect(await card(page).locator('.watch-stop .watch-row').allTextContents()).toEqual(AT_THE_DESK)
    await expect(hover(page)).toHaveCount(0)
  } else {
    // The hand met the sign's reach: the card has gone, and the hover alone says the rows.
    await expect(card(page)).toHaveCount(0)
    await expect(hover(page)).toBeVisible()
    expect(await rows(page)).toEqual(rowsOfForm(await hover(page).getAttribute('data-form')))
    await expect(card(page)).toHaveCount(0)
  }
})

test('it stays while the pointer is left, a key takes it away at once, and after a pan it comes only where the sign then stands', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  await toTheStop(page, '2d')
  const mark = await ontoMark(page)
  await expect(hover(page)).toBeVisible()
  await page.waitForTimeout(1500)
  await expect(hover(page)).toBeVisible()
  await page.keyboard.press('Shift')
  await expect(hover(page)).toHaveCount(0)
  // A small move inside the reach: rested on again.
  await page.mouse.move(mark.left + mark.width / 2 + 2, mark.top + mark.height / 2, { steps: 2 })
  await expect(hover(page)).toBeVisible()
  // The wheel across pans the flat drawing: the sign leaves the pointer, which stays where the sign stood.
  await page.mouse.wheel(160, 0)
  await expect(hover(page)).toHaveCount(0)
  await expect.poll(async () => Math.round(((await stopMark(page))?.left ?? mark.left) - mark.left)).not.toBe(0)
  await page.waitForTimeout(1500)
  await expect(hover(page)).toHaveCount(0)
  await ontoMark(page)
  await expect(hover(page)).toBeVisible()
  // Where the sign now stands the hover may have less room: the same rows, as many as its form has.
  const form = await hover(page).getAttribute('data-form')
  expect(await rows(page), `the rows of the form "${form}"`).toEqual(rowsOfForm(form))
})

test('THE NEXT STOP UNDER A POINTER AT REST: the pointer left on the sign at the first pause, Option+J twice (the day has three arrivals there): the rows of each stop in turn, with no move of the pointer; a third Option+J finds no later pause and the hover stays', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  await toTheStop(page, '2d', 1)
  await ontoMark(page)
  await expect(hover(page)).toBeVisible()
  const said = [(await rows(page)).join(' | ')]
  for (let stop = 0; stop < 2; stop++) {
    await toNextStop(page, 'Alt+j')
    await expect(hover(page)).toBeVisible()
    // The hover has come once: no message says how the values are found any more.
    await expect(page.getByText(FOUND_BY)).toHaveCount(0)
    expect((await head(page))[0]).toBe('Review agent')
    said.push((await rows(page)).join(' | '))
  }
  // The second pause is pull request 10's: its rows to the letter, as many as the form has that found a place where the sign then stands.
  expect(AT_THE_DESK.join(' | ').startsWith(said[1]), `the rows at the second pause: ${said[1]}`).toBe(true)
  expect(new Set(said).size, `what the hover said at the three stops: ${said.join(' || ')}`).toBe(3)
  // No work arrives at a breakpoint after the third: the key leaves the run where it stands and the app says so in a message. The
  // hover stays with that stop's values, with no move of the pointer, where it stood: the message that came lies under it where they meet.
  await page.keyboard.press('Alt+j')
  await expect(page.getByText(NONE_AHEAD)).toBeVisible()
  const seen = await linesHidden(page, 45)
  expect(`${seen.hidden} lines under "${seen.under}"`, 'lines of the hover with something of the page over them').toBe('0 lines under ""')
  await expect(hover(page)).toBeVisible()
  expect((await rows(page))[0], 'the shape now, at the last stop').toBe(said[2].split(' | ')[0])
})

test('before a room the hover has three rows in a caption’s sizes, a head and at most four lines high, on neither the sign nor the shape', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 820 })
  await toTheStop(page, '2d')
  await beforeARoom(page)
  const mark = await ontoMark(page)
  await expect(hover(page)).toBeVisible()
  expect(await head(page)).toEqual(HEAD)
  expect(await rows(page)).toEqual(BEFORE_A_ROOM)
  const sizes = await hover(page).evaluate((element) => ({
    name: getComputedStyle(element.querySelector('.watch-head__shape')!).fontSize,
    row: getComputedStyle(element.querySelector('.watch-row')!).fontSize,
    line: Number.parseFloat(getComputedStyle(element.querySelector('.watch-row')!).lineHeight),
    rowsHigh: [...element.querySelectorAll('.watch-row')].reduce((sum, row) => sum + row.getBoundingClientRect().height, 0),
  }))
  expect(Number.parseFloat(sizes.name)).toBeGreaterThanOrEqual(20)
  expect(Number.parseFloat(sizes.row)).toBeGreaterThanOrEqual(16)
  expect(Math.round(sizes.rowsHigh / sizes.line), `the rows are ${sizes.rowsHigh} px high at ${sizes.line} px a line`).toBeLessThanOrEqual(4)
  const stands = (await hover(page).boundingBox())!
  const box: Box = { left: stands.x, top: stands.y, width: stands.width, height: stands.height }
  expect(lieOn(box, mark), 'the hover on the sign').toBe(false)
  const middle = await shapeOnPage(page, await reviewAgent(page))
  expect(lieOn(box, { left: middle.x - 1, top: middle.y - 1, width: 2, height: 2 }), 'the hover on the middle of the stopped shape').toBe(false)
})

test('before a room, at a run’s first pause: the pointer that comes across the shapes beside the sign and is left on it brings the hover, and each stop in turn after it, with no move of the pointer', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 820 })
  await toTheStop(page, '2d', 1)
  await beforeARoom(page)
  // The names the pointer lights on its way go home a moment after it has arrived, and the sign may take its leave then (the
  // breakpoints' rule; no selection's name is in hand before a room): the person who rested on it has not moved, and is answered.
  await ontoMark(page)
  for (const [stop, piece] of ['Pull request 3', 'Pull request 10', 'Pull request 12'].entries()) {
    if (stop > 0) await toNextStop(page, 'Alt+j')
    // Where frames are slow the sign leaves with the hover up: the hover goes at once and is back after one more rest.
    await expect(hover(page).locator('.watch-head > *')).toHaveText(['Review agent', piece])
    // The stop's message stands at the top of the bare stage: the hover came after it and keeps the place it took; a message that moves then lies under it where they meet.
    if (stop === 0) await readWhole(page)
  }
})

test('Basic has no hover: its data flow stops at a breakpoint, the pointer rests on the stop’s sign, and nothing comes; the message is Basic’s own', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  const errors = await openApp(page, 'sample=ai-software-factory&mode=2d&app=basic')
  const id = await reviewAgent(page)
  await page.evaluate((node) => window.__app.useUI.getState().select({ nodeIds: [node], edgeIds: [] }), id)
  await page.keyboard.press('Alt+p')
  await page.mouse.move(30, 300, { steps: 2 })
  await page.keyboard.press(PLAY_KEY)
  await expect(page.getByText('Paused at Review agent: a packet arrived.')).toBeVisible({ timeout: 60_000 })
  await expect.poll(() => stopMark(page)).not.toBeNull()
  await viewAtRest(page)
  await page.waitForTimeout(1200)
  await ontoMark(page)
  await page.waitForTimeout(1500)
  await expect(page.locator('.watch-hover')).toHaveCount(0)
  await expect(page.getByText(FOUND_BY)).toHaveCount(0)
  expect(errors).toEqual([])
})

/** What a watch of the hover saw: for each coming of the hover, every box it stood in and every form it had, as first seen. */
interface HoverSeen {
  comings: Array<{ boxes: string[]; forms: string[] }>
  up: boolean
}

/**
 * Watches the hover IN THE PAGE, in every drawing from now on. A hover that is up keeps its place:
 * within a coming it is one box in one form, whatever message comes, moves or goes meanwhile. From one coming to the next it
 * may stand elsewhere: it is placed anew when it comes.
 */
const watchTheHover = (page: Page) =>
  page.evaluate(() => {
    const seen: HoverSeen = { comings: [], up: false }
    ;(window as unknown as { hoverSeen: HoverSeen }).hoverSeen = seen
    const look = () => {
      const hover = document.querySelector('.watch-hover:not([data-placing])')
      if (hover) {
        if (!seen.up) seen.comings.push({ boxes: [], forms: [] })
        const coming = seen.comings[seen.comings.length - 1]
        const box = hover.getBoundingClientRect()
        const stands = [box.x, box.y, box.width, box.height].map((px) => Math.round(px * 10) / 10).join(', ')
        const form = hover.getAttribute('data-form') ?? ''
        if (!coming.boxes.includes(stands)) coming.boxes.push(stands)
        if (!coming.forms.includes(form)) coming.forms.push(form)
      }
      seen.up = hover !== null
      requestAnimationFrame(look)
    }
    requestAnimationFrame(look)
  })
const comingsSeen = (page: Page) => page.evaluate(() => (window as unknown as { hoverSeen: HoverSeen }).hoverSeen.comings)
const placesAndForms = (comings: HoverSeen['comings']) => comings.map((coming) => `${coming.boxes.length} box, ${coming.forms.length} form`)

/** A hand that is not still: ten moves of 2 px inside the sign's reach, the pointer back at the sign's middle at the end. */
async function tremble(page: Page, mark: Box): Promise<void> {
  const x = mark.left + mark.width / 2
  const y = mark.top + mark.height / 2
  for (let move = 0; move < 10; move++) {
    await page.mouse.move(x + (move % 2 === 0 ? 2 : 0), y)
    await page.waitForTimeout(300)
  }
}

test('A HOVER THAT IS UP KEEPS ITS PLACE, at the desk, flat, at 1440 x 820: one box in one form in every drawing of a rest of four seconds, of a hand that is not still and of each stop in turn; the third Option+J finds no later pause, its message comes and goes, and the hover stands where it stood, every line read whole', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 820 })
  await toTheStop(page, '2d', 1)
  // Three stops, each rested on for seconds: the case's time is said by what draws, widened for software alone.
  if (await drawnInSoftware(page)) test.setTimeout(270_000)
  await watchTheHover(page)
  const mark = await ontoMark(page)
  await expect(hover(page)).toBeVisible()
  // The values are seen for the first time: the stop's message is said anew, shorter, a moment after the hover has come.
  await readWhole(page)
  await page.waitForTimeout(4000)
  await tremble(page, mark)
  for (const piece of ['Pull request 10', 'Pull request 12']) {
    await toNextStop(page, 'Alt+j')
    await expect(hover(page).locator('.watch-head > *')).toHaveText(['Review agent', piece], { timeout: 30_000 })
    await page.waitForTimeout(1500)
  }
  const before = await comingsSeen(page)
  // No work arrives at a breakpoint after the third: the key takes the hover off the page, its command gives it back, and the app says so in a message.
  await page.keyboard.press('Alt+j')
  await expect(page.getByText(NONE_AHEAD)).toBeVisible()
  const under = await linesHidden(page, 45)
  await expect(page.getByText(NONE_AHEAD)).toHaveCount(0, { timeout: 30_000 })
  await page.waitForTimeout(1500)
  await expect(hover(page)).toBeVisible()
  const comings = await comingsSeen(page)
  expect(placesAndForms(comings), `where the hover stood at each of its comings: ${JSON.stringify(comings)}`).toEqual(comings.map(() => '1 box, 1 form'))
  expect(before.length, 'the comings of the hover at the three stops').toBeGreaterThanOrEqual(3)
  // The hover the command gave back: where the last one stood before the key, in its form.
  const stood = before[before.length - 1]
  expect(comings.slice(before.length - 1), 'the hover after the third Option+J, beside the one before it').toEqual(comings.slice(before.length - 1).map(() => stood))
  expect(`${under.hidden} lines under "${under.under}"`, 'lines of the hover with something of the page over them').toBe('0 lines under ""')
})

/** In 3D, presenting begins and THEN the run is played to its first pause at "Review agent": the stop comes before a room, on the bare stage as it was fitted for the room. */
async function playedToAStopBeforeARoom(page: Page): Promise<void> {
  await openApp(page, `${FACTORY}&mode=3d`)
  await runIsReady(page)
  const id = await reviewAgent(page)
  await page.evaluate((node) => window.__app.useUI.getState().select({ nodeIds: [node], edgeIds: [] }), id)
  await page.keyboard.press('Alt+p')
  await page.keyboard.press('Shift+5')
  await expect.poll(() => page.evaluate(() => window.__app.useUI.getState().presenting as boolean)).toBe(true)
  await viewAtRest(page)
  await toNextStop(page, PLAY_KEY)
  await expect.poll(() => stopMark(page)).not.toBeNull()
  await viewAtRest(page)
  await page.waitForTimeout(2200)
}

test('A HOVER THAT IS UP KEEPS ITS PLACE BEFORE A ROOM IN 3D, at 1280 x 720, the run played to its stop while presenting: one box in one form in every drawing of a rest of four seconds, of a hand that is not still (each move brings the presenting bar, which pushes the stop’s message down) and of four seconds after the hand is still', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  await playedToAStopBeforeARoom(page)
  await watchTheHover(page)
  const mark = await ontoMark(page)
  await expect(hover(page)).toBeVisible()
  await page.waitForTimeout(4000)
  await tremble(page, mark)
  await page.waitForTimeout(4000)
  await expect(hover(page)).toBeVisible()
  const comings = await comingsSeen(page)
  expect(placesAndForms(comings), `where the hover stood at each of its comings: ${JSON.stringify(comings)}`).toEqual(comings.map(() => '1 box, 1 form'))
})
