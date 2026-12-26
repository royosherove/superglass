import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { expect, test } from '@playwright/test'
import type { BrowserContext, Page } from '@playwright/test'
import { ROOT } from './embedKit.ts'

/**
 * The card of a tutorial of Basic with the box of a film in it: every task of every listed tutorial of Basic,
 * each opened on a page of its own by the tutorial's address, in the window the tutorials are walked and filmed
 * in. The page is answered the record of the clips as the recorder answers it, so the card bears the box of a
 * film whether or not the lesson was filmed. The card stands whole inside the stage, on no bar and no card of
 * the stage, and where it shows its film it lies on no shape of the drawing.
 *
 * The lessons and their tasks are read from the page, so a lesson of Basic that gains a task is held with no
 * line here. Where each card stood is written beside the case's other output, one line a task.
 */

// One page a task, each loaded anew and read once its card and its view rest: a bound of its own.
test.setTimeout(900_000)

/** The tasks at which the card finds no place wide enough for its film: there the film shows when it is asked for. */
const FILM_ON_REQUEST: string[] = []

/** The box of a film in the card, and the picture in it, which has a width only while the card shows the film. */
const FILM = '[data-tutorial-card] [data-tutorial-clip]'
const PICTURE = `${FILM} .tutorial-clip__picture`
/** The card's row on the stage, kept while the card stands beside a ring. */
const ROW = '[data-tutorial-row]'

interface Box {
  left: number
  top: number
  right: number
  bottom: number
}

/** What a look of the walk answers, as far as this case reads it. */
interface Seen {
  card: { box: Box } | null
  ring: { box: Box } | null
  stage: Box | null
  bars: Array<{ what: string; box: Box }>
  ui: { app: string; selected: string[] }
}

/** What this case reads of the walk's page (scripts/lib/tutorials-page.mjs). */
interface WalkPage {
  HOOKS: { card: string }
  TUTORIALS_VIEWPORT: { width: number; height: number }
  appIsUp: (page: Page) => Promise<boolean>
  taskInHand: (page: Page, tutorial: string, task: string) => Promise<boolean>
  cardIsPlaced: (page: Page) => Promise<boolean>
  rests: (page: Page) => Promise<boolean>
  look: (page: Page) => Promise<Seen | null>
  liesOver: (seen: Seen) => string[]
  within: (inner: Box, outer: Box) => boolean
  round: (box: Box | null) => string
  roomUnder: (page: Page, card: string) => Promise<{ card: string | null; shapes: number; under: number | null }>
  tutorialAddress: (id: string) => string
}

/** A tutorial as the page lists it, as far as this case reads it. */
interface Listed {
  id: string
  app: string
  tasks: Array<{ id: string }>
}

/** Where the card of one task stood: the line that says it, what is amiss with it, and whether it shows its film by itself. */
interface Placed {
  line: string
  amiss: string[]
  filmShown: boolean
}

/** The page of one task, once its card is placed and its view rests; false where that did not come. */
async function opened(page: Page, walk: WalkPage, lesson: Listed, number: number): Promise<boolean> {
  await page.setViewportSize(walk.TUTORIALS_VIEWPORT)
  await page.goto(`${walk.tutorialAddress(lesson.id)}&task=${number}`)
  return (await walk.appIsUp(page)) && (await walk.taskInHand(page, lesson.id, lesson.tasks[number - 1].id)) && (await walk.cardIsPlaced(page)) && (await walk.rests(page))
}

/** The film in the card as the page has it: whether its box is there, whether its picture has a width, and the card's row. */
const filmOf = (page: Page): Promise<{ box: boolean; shown: boolean; row: Box | null }> =>
  page.evaluate(
    ([film, picture, row]) => {
      const kept = document.querySelector(row)?.getBoundingClientRect()
      return {
        box: document.querySelector(film) !== null,
        shown: (document.querySelector(picture)?.getBoundingClientRect().width ?? 0) > 0,
        row: kept ? { left: kept.left, top: kept.top, right: kept.right, bottom: kept.bottom } : null,
      }
    },
    [FILM, PICTURE, ROW],
  )

/** Reads where the card of one task stands, on a page of its own. */
async function placedAt(context: BrowserContext, walk: WalkPage, lesson: Listed, number: number): Promise<Placed> {
  const name = `${lesson.id} ${number} ${lesson.tasks[number - 1].id}`
  const page = await context.newPage()
  try {
    const seen = (await opened(page, walk, lesson, number)) ? await walk.look(page) : null
    if (!seen?.card || !seen.stage) return { line: `${name}: no card came to rest`, amiss: ['no card came to rest'], filmShown: false }
    const film = await filmOf(page)
    const room = await walk.roomUnder(page, walk.HOOKS.card)
    const { box } = seen.card
    const whole = walk.within(box, seen.stage)
    const over = walk.liesOver(seen)
    const amiss = [
      ...(film.box ? [] : ['the card bears no box of a film']),
      ...(whole ? [] : ['the card is not whole inside the stage']),
      ...(over.length > 0 ? [`the card lies over ${over.join(', ')}`] : []),
      ...(film.shown && room.under !== 0 ? [`the card shows its film over ${room.under} of ${room.shapes} shapes`] : []),
    ]
    const says = [
      `${seen.ui.app}, the stage ${walk.round(seen.stage)}`,
      `the card ${walk.round(box)}, ${Math.round(box.right - box.left)} wide, ${film.row && walk.within(box, film.row) ? 'on its row' : film.row && Math.abs(box.top - film.row.top) <= 1 ? 'along its row' : 'off its row'}`,
      film.shown ? 'shows its film by itself' : film.box ? 'its film on request' : 'no box of a film',
      `${room.under} of ${room.shapes} shapes under the card`,
      `over ${over.length > 0 ? over.join(', ') : 'no bar'}`,
      whole ? 'whole inside the stage' : 'not whole inside the stage',
    ]
    return { line: `${name}: ${says.join('; ')}`, amiss: amiss.map((one) => `${name}: ${one}`), filmShown: film.shown }
  } finally {
    await page.close()
  }
}

test('the card of every task of a tutorial of Basic bears the box of a film, whole on the stage, on no bar, and on no shape where it shows the film', async ({ context, page }, testInfo) => {
  const walk: WalkPage = await import(pathToFileURL(join(ROOT, 'scripts/lib/tutorials-page.mjs')).href)
  const recorder: { cardAsFilmed: (context: BrowserContext) => Promise<void> } = await import(pathToFileURL(join(ROOT, 'scripts/lib/tutorials-clip.mjs')).href)
  await recorder.cardAsFilmed(context)

  await page.goto('/')
  expect(await walk.appIsUp(page), 'the app is up').toBe(true)
  const listed: Listed[] = await page.evaluate(() => window.__app.tutorials.list())
  const lessons = listed.filter((one) => one.app === 'basic')
  expect(lessons.length, 'the listed tutorials of Basic').toBeGreaterThan(0)

  const lines: string[] = []
  const amiss: string[] = []
  const onRequest: string[] = []
  for (const lesson of lessons) {
    for (const [at, task] of lesson.tasks.entries()) {
      const placed = await placedAt(context, walk, lesson, at + 1)
      lines.push(placed.line)
      amiss.push(...placed.amiss)
      if (!placed.filmShown) onRequest.push(`${lesson.id}/${task.id}`)
    }
  }
  const where = testInfo.outputPath('placed.txt')
  writeFileSync(where, `${lines.join('\n')}\n`)
  await testInfo.attach('placed.txt', { path: where, contentType: 'text/plain' })

  expect(amiss, lines.join('\n')).toEqual([])
  expect(onRequest, 'the tasks whose film shows only when it is asked for').toEqual(FILM_ON_REQUEST)
})
