// The step `card-beside-ring` of the walk of the tutorials (../walk-tutorials.mjs, ./tutorials-steps.mjs): where the
// tutorial's card stands once a task's ring has come to rest. Beside a ring round a control; on its own row for a
// ring round a shape; on nothing it must keep off; and its row kept at the top of the stage all the while, so
// that the stage frames the drawing as it did (src/ui/tutorials/placeByRing.ts, usePlace.ts).
import { cardIsPlaced, holds, HOOKS, LIMITS, look, overlaps, rests, roomUnder, round, standsStill, within } from './tutorials-page.mjs'
import { openAt } from './tutorials-task.mjs'

/** The card's own row: the empty box that keeps it for the stage's fit while the card stands beside a ring. */
const ROW = '[data-tutorial-row]'
/** A reach is the card's height, this many pixels at the most; this many reaches are one glance from the card to the ring (src/ui/tutorials/placeByRing.ts). */
const REACH_AT_MOST = 120
const GLANCE = 2
/** The picture of the task's film in the card: it has a box only in a card with room for the film (src/ui/tutorials/clip.css). */
const FILM = `${HOOKS.card} [data-tutorial-clip] .tutorial-clip__picture`

/** What stands in the window beside what a look answers: how far the ring's halo reaches, as its sheet says it, each open menu, and the card's row. Runs in the page. */
function ringMenusAndRowIn([ringHook, rowHook]) {
  const ring = document.querySelector(ringHook)
  const row = document.querySelector(rowHook)
  const boxOf = (el) => {
    const r = el.getBoundingClientRect()
    return { left: r.left, top: r.top, right: r.right, bottom: r.bottom }
  }
  return {
    halo: ring ? Number.parseFloat(getComputedStyle(ring).getPropertyValue('--tutorial-ring-halo')) || 0 : 0,
    menus: [...document.querySelectorAll('[role="menu"]')].map(boxOf).filter((box) => box.right > box.left && box.bottom > box.top),
    row: row ? boxOf(row) : null,
  }
}

/** Whether the card shows the task's film at rest. Runs in the page. */
const filmShownIn = (film) => [...document.querySelectorAll(film)].some((el) => el.getBoundingClientRect().width > 0)

/** How far apart two boxes are: along the window's width, and as the crow flies; 0 where they share a point. */
const apartAlong = (a, b) => Math.max(0, b.left - a.right, a.left - b.right)
const apart = (a, b) => Math.hypot(apartAlong(a, b), Math.max(0, b.top - a.bottom, a.top - b.bottom))

/**
 * The card stands beside what is ringed and on nothing it must keep off, at the first task of the table that
 * points at a button (one of the bar at the stage's foot: the card leaves its row for it), at a menu (closed,
 * then opened by a real pointer on what is ringed), at a shape (the card keeps its row) and at a part of the
 * window. "Beside" is what a person takes in at one glance: no further from the ring than two reaches (a reach is
 * the card's height, 120 px at the most: the card stands on no shape within two
 * reaches before it stands right beside the ring on one); or, for a ring outside the stage, at the end of the
 * stage on the ring's side; or flush beside the menu that is open. A CARD THAT SHOWS ITS FILM keeps the width the
 * film needs and lies on no shape of the drawing, however far from the ring that is: such a card may stand
 * further than one glance, with no shape under it. The order itself, shapes and all, with the place of a card that
 * has a film in it, is held by src/ui/tutorials/placeByRing.test.ts.
 */
export async function cardBesideRing(walk) {
  const { named, guarded, newContext, closeAll, table, picture, noErrors } = walk
  const step = named('card-beside-ring')
  const KINDS = [
    ['a button', (point) => 'command' in point],
    ['a menu', (point) => 'menu' in point],
    ['a shape', (point) => 'shape' in point],
    ['a part of the window', (point) => 'region' in point],
  ]
  /** The first task of the table that points this way: its tutorial, and its number from 1. */
  const firstThat = (points) => table.flatMap((tutorial) => tutorial.tasks.map((task, at) => ({ tutorial, number: at + 1, task }))).find(({ task }) => points(task.point)) ?? null
  /**
   * Reads the page once the ring rests and the card has come to its place, and holds the card against what it keeps
   * off. Answers the card's row. `rowBefore` is that row as an earlier look had it, for a look with a menu open.
   */
  const measure = async (page, label, point, rowBefore = null) => {
    await rests(page)
    await cardIsPlaced(page)
    await standsStill(page, (hook) => [document.querySelector(hook)?.getBoundingClientRect()].map((box) => (box ? `${Math.round(box.left)},${Math.round(box.top)}` : '')).join(), HOOKS.card, 24, LIMITS.rests)
    const seen = await look(page)
    const { halo, menus, row } = await page.evaluate(ringMenusAndRowIn, [HOOKS.ring, ROW]).catch(() => ({ halo: 0, menus: [], row: null }))
    const card = seen?.card?.box ?? null
    const ring = seen?.ring?.box ?? null
    if (!card || !seen?.stage) {
      step.expect(`${label}: the card is on the stage`, 'no card on the page', false)
      return null
    }
    step.expect(`${label}: the card is whole on the stage`, { card: round(card), stage: round(seen.stage) }, within(card, seen.stage))
    const beside = !('region' in point)
    const reach = ring && beside ? { left: ring.left - halo - 4, top: ring.top - halo - 4, right: ring.right + halo + 4, bottom: ring.bottom + halo + 4 } : null
    const on = [...seen.bars.filter((bar) => overlaps(card, bar.box)).map((bar) => bar.what), ...(reach && overlaps(card, reach) ? ['the ring, its halo or the 4 px beside it'] : []), ...menus.filter((menu) => overlaps(card, menu)).map(() => 'an open menu')]
    step.expect(`${label}: the card is on nothing it keeps off: no bar, no card, not the ring with its halo, no open menu`, { card: round(card), ring: round(ring), halo, on }, on.length === 0)
    // The row stays the tutorial's for the stage's fit, wherever the card stands: along the stage's top, as wide as the
    // card. An open menu may leave the card no clear place of that width: the card is then made narrower
    // (src/ui/tutorials/placeByRing.ts) and its row stays as wide as it was, so that the stage's fit does not move.
    const wide = (box) => box.right - box.left
    const asWide = row === null ? false : rowBefore ? Math.abs(wide(row) - wide(rowBefore)) <= 1 && wide(card) <= wide(row) + 1 : Math.abs(wide(row) - wide(card)) <= 1
    const rowKept = row !== null && row.top - seen.stage.top <= 16 && asWide
    step.expect(`${label}: the card's row is kept at the top of the stage, ${rowBefore ? 'as wide as before the menu opened and no narrower than the card' : 'as wide as the card'}`, { row: round(row), ...(rowBefore ? { before: round(rowBefore) } : {}), card: round(card), stage: round(seen.stage) }, rowKept)
    if (!beside) return row
    if ('shape' in point) {
      step.expect(`${label}: round a shape the card keeps its row`, { card: round(card), row: round(row) }, row !== null && Math.abs(card.top - row.top) <= 1)
      return row
    }
    const next = ring !== null && apart(card, ring) <= GLANCE * Math.min(card.bottom - card.top, REACH_AT_MOST)
    const atStageEnd = ring !== null && ((ring.left >= card.right && seen.stage.right - card.right <= 21) || (ring.right <= card.left && card.left - seen.stage.left <= 21))
    const besideMenu = menus.some((menu) => apartAlong(card, menu) <= 13)
    // Further out only with its film shown, on no shape: read where the card is not beside the ring already.
    const film = next || atStageEnd || besideMenu || !(await page.evaluate(filmShownIn, FILM).catch(() => false)) ? null : await roomUnder(page, HOOKS.card)
    step.expect(
      `${label}: the card stands beside the ring: no further from it than two reaches, at the end of the stage on the ring's side, or flush beside the open menu; or it shows its film and lies on no shape`,
      { card: round(card), ring: round(ring), menus: menus.map(round), ...(film ? { film: `shown; ${film.under} of ${film.shapes} shapes under the card` } : {}) },
      next || atStageEnd || besideMenu || film?.under === 0,
    )
    return row
  }
  await guarded(step, async () => {
    for (const [kind, points] of KINDS) {
      const found = firstThat(points)
      if (!found) {
        step.expect(`${kind}: a task of the table points at one`, 'none does', false)
        continue
      }
      const label = `${kind} (${found.tutorial.id}/${found.task.id})`
      const page = await openAt(walk, step, await newContext(), found.tutorial, found.number)
      const rowBefore = await measure(page, label, found.task.point)
      if ('menu' in found.task.point) {
        // A real pointer on what is ringed, the menu's button: the menu opens, and the card goes out from under it.
        const ring = (await look(page))?.ring?.box ?? null
        if (ring) {
          await page.mouse.move((ring.left + ring.right) / 2, (ring.top + ring.bottom) / 2)
          await page.mouse.down()
          await page.mouse.up()
        }
        const opened = ring !== null && (await holds(page, () => document.querySelector('[role="menu"]') !== null, null, LIMITS.small))
        step.expect(`${label}: a press on what is ringed opens the menu`, opened ? 'the menu is open' : 'no menu came', opened)
        if (opened) {
          const row = await holds(page, (hook) => document.querySelector(hook)?.hasAttribute('data-over-menu') === true, HOOKS.ring, LIMITS.small)
          step.expect(`${label}: the ring goes to the menu's row, and stands over the menu`, row ? 'round a row, over the menu' : 'the ring did not go to a row', row)
          await measure(page, `${label}, the menu open`, found.task.point, rowBefore)
          await picture(page, 'card-beside-menu')
        }
      }
      noErrors(step.expect, page)
      await closeAll()
    }
  })
  step.done('the card stands beside what is ringed, on nothing it keeps off, and its row is kept')
}
